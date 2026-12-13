import { signal } from "nsh";
import type {
  ToolPayloadMode,
  ToolPayloadTextEditConfig,
} from "../components/chat/chatMediaModel";

export interface LightboxImageItem {
  src: string;
  title?: string;
}

export interface MediaLightboxState {
  kind: "image" | "mermaid" | "video";
  title: string;
  src: string;
  mermaidSource?: string;
  gallery?: LightboxImageItem[];
  galleryIndex: number;
  scale: number;
}

export interface ToolPayloadLightboxState {
  payload: ToolPayloadMode;
  textEdit?: ToolPayloadTextEditConfig;
  allowRevealFile?: boolean;
  onRevealFile?: (filePath: string) => void;
}

export interface TextLightboxState {
  filePath: string;
  fileName?: string;
  initialLine?: number;
  initialHeadingId?: string;
  /** Optional pre-loaded inline content (bypasses RPC fetch for in-memory or demo buffers). */
  inlineContent?: string;
  /** Optional size override in bytes (for oversize preview testing or remote stat). */
  sizeOverride?: number;
  /** True when showing a cached remote copy (renders upstream `staleBadge`). */
  stale?: boolean;
  onRevealInFiles?: (filePath: string) => void;
}

export const mediaLightboxState = signal<MediaLightboxState | null>(null);
export const toolPayloadLightboxState = signal<ToolPayloadLightboxState | null>(null);
export const textLightboxState = signal<TextLightboxState | null>(null);

export const LIGHTBOX_MIN_IMAGE_SCALE = 1;
export const LIGHTBOX_MIN_MERMAID_SCALE = 0.2;
export const LIGHTBOX_MAX_SCALE = 8;

// ---------------------------------------------------------------------------
// Global media mutual-exclusion bus (upstream `lib/mediaPlaybackBus.ts`)
// ---------------------------------------------------------------------------

let nextMediaRegistrationId = 1;
const activeMediaStoppers = new Map<number, () => void>();

/** Registers an active audio/video controller so starting another item or switching sessions pauses it. */
export function registerMediaPlayback(stop: () => void): {
  id: number;
  notifyStarted: () => void;
  dispose: () => void;
} {
  const id = nextMediaRegistrationId++;
  activeMediaStoppers.set(id, stop);
  return {
    id,
    notifyStarted: () => {
      for (const [otherId, stopOther] of activeMediaStoppers.entries()) {
        if (otherId !== id) {
          try {
            stopOther();
          } catch {
            // Ignore disposed host controller errors.
          }
        }
      }
    },
    dispose: () => {
      activeMediaStoppers.delete(id);
    },
  };
}

/** Stops every registered chat audio/video player (called on session switch, logout, or video lightbox open). */
export function stopAllMediaPlayback(): void {
  for (const stop of activeMediaStoppers.values()) {
    try {
      stop();
    } catch {
      // Ignore disposed host controller errors.
    }
  }
}

// ---------------------------------------------------------------------------
// Media / Video / Mermaid Lightbox Actions
// ---------------------------------------------------------------------------

export function openImageLightbox(
  src: string,
  title = "Image Preview",
  gallery?: LightboxImageItem[],
  startIndex = 0,
): void {
  mediaLightboxState.set({
    kind: "image",
    title,
    src,
    gallery: gallery && gallery.length > 0 ? gallery : [{ src, title }],
    galleryIndex: Math.max(0, startIndex),
    scale: 1,
  });
}

export function openVideoLightbox(src: string, title = "Video Preview"): void {
  stopAllMediaPlayback();
  mediaLightboxState.set({
    kind: "video",
    title,
    src,
    galleryIndex: 0,
    scale: 1,
  });
}

export function openMermaidLightbox(
  renderedDataUri: string,
  mermaidSource: string,
  title = "Mermaid Diagram",
): void {
  mediaLightboxState.set({
    kind: "mermaid",
    title,
    src: renderedDataUri,
    mermaidSource,
    galleryIndex: 0,
    scale: 1,
  });
}

export function closeMediaLightbox(): void {
  mediaLightboxState.set(null);
}

export function zoomMediaLightbox(factor: number): void {
  const cur = mediaLightboxState();
  if (!cur || cur.kind === "video") return;
  const min = cur.kind === "mermaid" ? LIGHTBOX_MIN_MERMAID_SCALE : LIGHTBOX_MIN_IMAGE_SCALE;
  const next =
    Math.round(Math.min(LIGHTBOX_MAX_SCALE, Math.max(min, cur.scale * factor)) * 100) / 100;
  mediaLightboxState.set({ ...cur, scale: next });
}

export function resetMediaLightboxZoom(): void {
  const cur = mediaLightboxState();
  if (!cur || cur.kind === "video") return;
  mediaLightboxState.set({ ...cur, scale: 1 });
}

export function stepLightboxGallery(delta: -1 | 1): void {
  const cur = mediaLightboxState();
  if (!cur || !cur.gallery || cur.gallery.length <= 1) return;
  const nextIdx = (cur.galleryIndex + delta + cur.gallery.length) % cur.gallery.length;
  const nextItem = cur.gallery[nextIdx];
  mediaLightboxState.set({
    ...cur,
    galleryIndex: nextIdx,
    src: nextItem.src,
    title: nextItem.title ?? cur.title,
    scale: 1,
  });
}

// ---------------------------------------------------------------------------
// ToolPayloadLightbox & TextLightbox Actions
// ---------------------------------------------------------------------------

export function openToolPayloadLightbox(state: ToolPayloadLightboxState): void {
  toolPayloadLightboxState.set(state);
}

export function closeToolPayloadLightbox(): void {
  toolPayloadLightboxState.set(null);
}

export function openTextLightbox(state: TextLightboxState): void {
  textLightboxState.set(state);
}

export function closeTextLightbox(): void {
  textLightboxState.set(null);
}

export function closeAllLightboxes(): void {
  mediaLightboxState.set(null);
  toolPayloadLightboxState.set(null);
  textLightboxState.set(null);
  stopAllMediaPlayback();
}
