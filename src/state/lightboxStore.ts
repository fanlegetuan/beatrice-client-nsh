import { signal } from "nsh";

export interface LightboxImageItem {
  src: string;
  title?: string;
}

export interface MediaLightboxState {
  kind: "image" | "mermaid";
  title: string;
  src: string;
  mermaidSource?: string;
  gallery?: LightboxImageItem[];
  galleryIndex: number;
  scale: number;
}

export const mediaLightboxState = signal<MediaLightboxState | null>(null);

export const LIGHTBOX_MIN_IMAGE_SCALE = 1;
export const LIGHTBOX_MIN_MERMAID_SCALE = 0.2;
export const LIGHTBOX_MAX_SCALE = 8;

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

export function openMermaidLightbox(renderedDataUri: string, mermaidSource: string, title = "Mermaid Diagram"): void {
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
  if (!cur) return;
  const min = cur.kind === "mermaid" ? LIGHTBOX_MIN_MERMAID_SCALE : LIGHTBOX_MIN_IMAGE_SCALE;
  const next = Math.round(Math.min(LIGHTBOX_MAX_SCALE, Math.max(min, cur.scale * factor)) * 100) / 100;
  mediaLightboxState.set({ ...cur, scale: next });
}

export function resetMediaLightboxZoom(): void {
  const cur = mediaLightboxState();
  if (!cur) return;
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
