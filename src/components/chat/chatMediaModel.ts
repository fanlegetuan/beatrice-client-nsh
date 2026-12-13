/**
 * Pure models & utilities for M2 Batch 6a:
 * - ChatImageView & ImageMissingPlaceholder
 * - ChatVideoView & VideoSitePreview (YouTube URL parser)
 * - ChatAudioCard
 * - ToolPayloadLightbox (diff / json / text)
 * - TextLightbox (formatBytes, pickSourceLineAnchor, renderable detection, safety)
 *
 * Upstream sources (read-only reference):
 * - packages/maker-shared/src/youtubeVideo.ts
 * - apps/desktop/src/renderer/components/chat/ChatImageView.tsx
 * - apps/desktop/src/renderer/components/chat/ChatVideoView.tsx
 * - apps/desktop/src/renderer/components/chat/VideoSitePreview.tsx
 * - apps/desktop/src/renderer/components/chat/ChatAudioCard.tsx
 * - apps/desktop/src/renderer/components/chat/ToolPayloadLightbox.tsx
 * - apps/desktop/src/renderer/components/chat/TextLightbox.tsx
 */

// ---------------------------------------------------------------------------
// 1. Upstream Geometry & Threshold Constants
// ---------------------------------------------------------------------------

/** Upstream `ChatImageView.tsx:91`: user-attached image bounding box. */
export const USER_ATTACHED_MAX_WIDTH = 280;
export const USER_ATTACHED_MAX_HEIGHT = 180;
/** Upstream `ChatImageView.tsx:135`: height/width > 3 activates 240x240 top-crop preview + pill badge. */
export const LONG_IMAGE_ASPECT_RATIO = 3;
export const LONG_IMAGE_THUMB_SIZE = 240;

/** Upstream `ChatImageView.tsx:104` & `ChatVideoView.tsx:60`: tool-output preview bounds. */
export const TOOL_OUTPUT_MEDIA_MAX_WIDTH = 480;
export const TOOL_OUTPUT_MEDIA_MAX_HEIGHT = 420;

/** Upstream `ChatAudioCard.tsx:192,203`: audio card max width and cover thumbnail size. */
export const AUDIO_CARD_MAX_WIDTH = 640;
export const AUDIO_COVER_SIZE = 96;

/** Upstream `ImageMissingPlaceholder.tsx:36,50` & `ChatVideoView.tsx:226`. */
export const MISSING_MEDIA_MAX_WIDTH = 280;
export const MISSING_MEDIA_MIN_HEIGHT = 140;

/** Upstream `TextLightbox.tsx:66-67,226`: oversize file cap (10 MB) and spinner grace period (1000 ms). */
export const OVERSIZE_LIMIT_MB = 10;
export const OVERSIZE_LIMIT_BYTES = OVERSIZE_LIMIT_MB * 1024 * 1024;
export const TEXT_LIGHTBOX_SPINNER_GRACE_MS = 1000;

// ---------------------------------------------------------------------------
// 2. Shared Media & Lightbox Types
// ---------------------------------------------------------------------------

export type ChatImageVariant = "user-attached" | "tool-output";
export type ChatVideoVariant = "tool-output";

export interface ToolAudioTrack {
  audioUrl: string;
  title?: string;
  tags?: string;
  coverUrl?: string;
  durationSeconds?: number;
}

export type ChatMediaAttachment =
  | {
      id: string;
      kind: "image";
      src: string;
      filename: string;
      variant?: ChatImageVariant;
      workspaceRelPath?: string;
    }
  | {
      id: string;
      kind: "video";
      src: string;
      filename: string;
      poster?: string;
      variant?: ChatVideoVariant;
    }
  | {
      id: string;
      kind: "audio";
      track: ToolAudioTrack;
    }
  | {
      id: string;
      kind: "video-site";
      src: string;
      title: string;
    };

export type ToolDiffSegment =
  | {
      key: string;
      oldString: string;
      newString: string;
      label?: string;
    }
  | {
      key: string;
      rawDiff: string;
      label?: string;
    };

export interface ToolDiffFile {
  key: string;
  filePath: string;
  diffs: ToolDiffSegment[];
  copyDiffs?: ToolDiffSegment[];
  omittedDiffCount?: number;
}

export type ToolPayloadMode =
  | {
      kind: "diff";
      files: ToolDiffFile[];
    }
  | {
      kind: "json";
      title: string;
      toolInput: unknown;
      toolResult?: string;
    }
  | {
      kind: "text";
      title: string;
      text: string;
    };

export interface ToolPayloadTextEditConfig {
  cancelLabel: string;
  saveLabel: string;
  onSave: (text: string) => void;
}

export type TextPreviewRenderable =
  | { kind: "markdown" }
  | { kind: "code"; lang: string }
  | { kind: "text" };

// ---------------------------------------------------------------------------
// 3. ChatImageView & ChatAudioCard Pure Helpers
// ---------------------------------------------------------------------------

/** Upstream `ChatImageView.tsx:132-135`: only user-attached images with H/W > 3 use the 240x240 top crop. */
export function isLongAttachedImage(
  variant: ChatImageVariant,
  width: number,
  height: number,
): boolean {
  if (variant !== "user-attached") return false;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
  return height / width > LONG_IMAGE_ASPECT_RATIO;
}

/**
 * Computes aspect-preserving display box fitted within `(maxWidth, maxHeight)` without upscaling.
 * Falls back cleanly before natural dimensions arrive.
 */
export function computeBoundedImageBox(
  naturalWidth: number | undefined,
  naturalHeight: number | undefined,
  maxWidth: number,
  maxHeight: number,
  fallbackWidth: number,
  fallbackHeight: number,
): { width: number; height: number } {
  if (!naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: fallbackWidth, height: fallbackHeight };
  }
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

/** Upstream `ChatAudioCard.tsx:58-64`: formats seconds as `m:ss`; invalid/non-positive -> `0:00`. */
export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function isHttpOrHttpsUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

// ---------------------------------------------------------------------------
// 4. YouTube Video Parser (verbatim port of packages/maker-shared/src/youtubeVideo.ts)
// ---------------------------------------------------------------------------

export interface YoutubeVideoInfo {
  id: string;
  embed: string;
  watch: string;
  poster: string;
}

/** Public watch URLs are pages, not media bytes. Only known YouTube hosts become embeds. */
export function youtubeVideo(source: string): YoutubeVideoInfo | null {
  try {
    const url = new URL(source);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    if (host === "youtu.be") {
      id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
    } else if (
      ["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(host)
    ) {
      id =
        url.pathname === "/watch"
          ? url.searchParams.get("v")
          : /^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const value = url.searchParams.get("start") ?? url.searchParams.get("t") ?? "";
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
    const seconds = match
      ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0)
      : 0;
    const start = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
    return {
      id,
      embed: `https://www.youtube.com/embed/${id}?playsinline=1&autoplay=0${start ? `&start=${start}` : ""}`,
      watch: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}` : ""}`,
      poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 5. TextLightbox & ToolPayloadLightbox Pure Helpers
// ---------------------------------------------------------------------------

/** Upstream `TextLightbox.tsx:77-86`: `73 B`, `8.5 KB`, `812 KB`, `3.4 MB`, `1.2 GB`. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

/**
 * Upstream `TextLightbox.tsx:100-110`: pick the block marker whose 1-based `line` is the
 * largest finite value `<= targetLine`.
 */
export function pickSourceLineAnchor<T extends { line: number }>(
  entries: readonly T[],
  targetLine: number,
): T | null {
  let best: T | null = null;
  for (const entry of entries) {
    if (!Number.isFinite(entry.line) || entry.line > targetLine) continue;
    if (best === null || entry.line > best.line) best = entry;
  }
  return best;
}

export function fileBasename(filePath: string): string {
  const trimmed = filePath.trim().replace(/[\\/]+$/, "");
  const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

/** Upstream `TextLightbox.tsx:141-148`: preserves POSIX root `/` for `/x.md`. */
export function fileParentDir(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  if (idx < 0) return filePath;
  if (idx === 0) return filePath.startsWith("/") ? "/" : filePath.slice(0, 1);
  return filePath.slice(0, idx);
}

const CODE_EXT_LANG: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  rs: "rust",
  go: "go",
  java: "java",
  kt: "kotlin",
  c: "c",
  h: "c",
  cpp: "cpp",
  hpp: "cpp",
  cs: "csharp",
  rb: "ruby",
  php: "php",
  swift: "swift",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  xml: "xml",
  html: "html",
  css: "css",
  scss: "scss",
  sql: "sql",
  diff: "diff",
  patch: "diff",
};

export function detectTextPreviewRenderable(filePath: string): TextPreviewRenderable {
  const name = fileBasename(filePath).toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1) : "";
  if (ext === "md" || ext === "mdx" || ext === "markdown") {
    return { kind: "markdown" };
  }
  const lang = CODE_EXT_LANG[ext];
  if (lang) return { kind: "code", lang };
  return { kind: "text" };
}

/**
 * Upstream `shared/attachmentSafety.ts`: scripts/executables/installers that should never
 * be directly executed by OS default open.
 */
const DANGEROUS_EXTENSIONS = new Set([
  "app",
  "bat",
  "cmd",
  "com",
  "command",
  "csh",
  "deb",
  "dmg",
  "exe",
  "hta",
  "jar",
  "jse",
  "lnk",
  "msi",
  "msp",
  "pkg",
  "ps1",
  "psm1",
  "reg",
  "rpm",
  "scr",
  "sh",
  "vb",
  "vbe",
  "vbs",
  "wsf",
  "wsh",
]);

export function isDangerousAttachmentName(filePath: string): boolean {
  const base = fileBasename(filePath).toLowerCase();
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) return false;
  return DANGEROUS_EXTENSIONS.has(base.slice(dot + 1));
}

/** Upstream `ToolPayloadLightbox.tsx:227-253`: formats diff/json/text payload for Copy Content. */
export function formatToolPayloadCopyText(payload: ToolPayloadMode, editedText?: string): string {
  if (payload.kind === "diff") {
    return payload.files
      .map((file) => {
        const fileHead = payload.files.length > 1 ? `--- ${file.filePath} ---\n` : "";
        const copiedDiffs = file.copyDiffs ?? file.diffs;
        const body = copiedDiffs
          .map((diff, index) => {
            const diffHead =
              copiedDiffs.length > 1
                ? `--- ${diff.label ?? `Edit ${index + 1}/${copiedDiffs.length}`} ---\n`
                : "";
            if ("rawDiff" in diff) return `${diffHead}${diff.rawDiff}`;
            return `${diffHead}--- old\n${diff.oldString}\n+++ new\n${diff.newString}`;
          })
          .join("\n\n");
        return `${fileHead}${body}`;
      })
      .join("\n\n");
  }
  if (payload.kind === "text") {
    return editedText !== undefined ? editedText : payload.text;
  }
  let inp: string;
  try {
    inp = JSON.stringify(payload.toolInput, null, 2) ?? String(payload.toolInput);
  } catch {
    inp = String(payload.toolInput);
  }
  return payload.toolResult ? `Input:\n${inp}\n\nResult:\n${payload.toolResult}` : inp;
}

/** Synthesizes a clean unified diff string from an oldString/newString edit pair for `MarkdownDiffBlock`. */
export function buildUnifiedDiffFromStrings(oldString: string, newString: string): string {
  const oldLines = oldString ? oldString.split(/\r?\n/) : [];
  const newLines = newString ? newString.split(/\r?\n/) : [];
  // Trim common prefix and suffix for compact readability while preserving up to 2 context lines.
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const ctxBefore = Math.min(2, prefix);
  const ctxAfter = Math.min(2, suffix);
  const oldStart = prefix - ctxBefore;
  const newStart = prefix - ctxBefore;
  const removed = oldLines.slice(prefix, oldLines.length - suffix);
  const added = newLines.slice(prefix, newLines.length - suffix);
  const out: string[] = [
    `@@ -${oldStart + 1},${ctxBefore + removed.length + ctxAfter} +${newStart + 1},${ctxBefore + added.length + ctxAfter} @@`,
  ];
  for (let i = oldStart; i < prefix; i += 1) out.push(` ${oldLines[i]}`);
  for (const line of removed) out.push(`-${line}`);
  for (const line of added) out.push(`+${line}`);
  for (let i = oldLines.length - suffix; i < oldLines.length - suffix + ctxAfter; i += 1) {
    out.push(` ${oldLines[i]}`);
  }
  return out.join("\n");
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}
