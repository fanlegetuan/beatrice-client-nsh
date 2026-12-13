/**
 * Pure model for M4 Batch 2 File Browser views:
 *   - `DirectoryContents` (`features/right-sidebar/plugins/file-browser/DirectoryContents.tsx`)
 *   - `InlineHtmlPreview` (`features/right-sidebar/plugins/file-browser/InlineHtmlPreview.tsx`)
 */
import type { IconName } from "../../../components/Icon";

/** Upstream `DirectoryContents.tsx:93-94` exact layout constants (px). */
export const DIRECTORY_GRID_MIN_COL_WIDTH = 148;
export const DIRECTORY_GRID_ROW_HEIGHT = 144;
export const DIRECTORY_LIST_ROW_HEIGHT = 52;

/** Cap inline HTML `data:` URI payload at 2 MB so large generated HTML pages never stall WebView. */
export const INLINE_HTML_MAX_BYTES = 2 * 1024 * 1024;

export interface DirectoryContentEntry {
  name: string;
  path: string;
  type: "file" | "dir" | "symlink";
  size: number;
  mtimeMs?: number;
}

/** Upstream `useOpenWithMenu.tsx:59`: detects HTML files eligible for inline preview. */
export function isHtmlFilePath(filePath: string | null | undefined): boolean {
  if (!filePath) return false;
  return /\.(html?|xhtml)$/i.test(filePath.trim());
}

/** Upstream `DirectoryContents.tsx:93`: grid column count from container width. */
export function computeDirectoryGridColumns(width: number, grid: boolean): number {
  if (!grid) return 1;
  if (!Number.isFinite(width) || width <= 0) return 2;
  return Math.max(1, Math.floor(width / DIRECTORY_GRID_MIN_COL_WIDTH));
}

/**
 * Upstream `DirectoryContents.tsx:77-92`:
 * Sort directories first, then `mtimeMs` descending (when present), then `name.localeCompare`,
 * then apply case-insensitive substring filter on `name`.
 */
export function sortAndFilterDirectoryEntries<T extends DirectoryContentEntry>(
  entries: readonly T[],
  filter: string,
): T[] {
  const ordered = [...entries].sort(
    (a, b) =>
      Number(b.type === "dir") - Number(a.type === "dir") ||
      (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) ||
      a.name.localeCompare(b.name),
  );
  const query = filter.trim().toLocaleLowerCase();
  if (!query) return ordered;
  return ordered.filter((entry) => entry.name.toLocaleLowerCase().includes(query));
}

/** Chunks a flat entry list into visual grid rows of `columns` width. */
export function chunkDirectoryEntries<T>(entries: readonly T[], columns: number): T[][] {
  const cols = Math.max(1, Math.floor(columns));
  const rows: T[][] = [];
  for (let i = 0; i < entries.length; i += cols) {
    rows.push(entries.slice(i, i + cols));
  }
  return rows;
}

/** Formats directory entry sizes cleanly matching upstream `fileMeta.ts:formatBytes`. */
export function formatDirectoryBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 10 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

/** Maps a workspace filename to an existing registered Lucide `IconName`. */
export function pickFileTypeIconName(name: string, type: "file" | "dir" | "symlink"): IconName {
  if (type === "dir") return "folder";
  if (type === "symlink") return "external-link";
  const lower = name.toLowerCase();
  if (/\.(png|apng|jpe?g|jfif|gif|webp|avif|bmp|ico|svg)$/.test(lower)) return "file-image";
  if (/\.(zip|tar|gz|tgz|bz2|xz|7z|rar)$/.test(lower)) return "file-archive";
  if (/\.(json|jsonc|json5)$/.test(lower)) return "file-json";
  if (/\.(csv|tsv|xlsx?|ods)$/.test(lower)) return "file-spreadsheet";
  if (/\.(mp4|mov|webm|mkv|avi)$/.test(lower)) return "file-video";
  if (/\.(mp3|wav|ogg|m4a|flac|aac)$/.test(lower)) return "file-audio";
  if (/\.(html?|xhtml)$/.test(lower)) return "globe";
  if (/\.(md|markdown|mdx|txt|pdf|log)$/.test(lower)) return "file-text";
  return "file-code";
}

/** Extracts directory basename (or `/` for root) matching upstream `DirectoryContents.tsx:116`. */
export function directoryDisplayName(dirPath: string): string {
  const trimmed = dirPath.replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "/";
  const parts = trimmed.split("/");
  return parts[parts.length - 1] || "/";
}

export type InlineHtmlBuildResult =
  | { ok: true; dataUrl: string; byteLength: number }
  | { ok: false; reason: "too-large" | "empty"; byteLength: number };

/**
 * Encodes workspace HTML source into an inline `data:text/html;charset=utf-8,...` URL for NSH
 * `<WebView>` rendering, appending a comment nonce on manual reload so WebView re-navigates.
 */
export function buildInlineHtmlDataUrl(html: string, reloadNonce = 0): InlineHtmlBuildResult {
  const bytes = new TextEncoder().encode(html).byteLength;
  if (bytes > INLINE_HTML_MAX_BYTES) {
    return { ok: false, reason: "too-large", byteLength: bytes };
  }
  const source = reloadNonce > 0 ? `${html}\n<!-- nsh-reload:${reloadNonce} -->` : html;
  return {
    ok: true,
    dataUrl: `data:text/html;charset=utf-8,${encodeURIComponent(source)}`,
    byteLength: bytes,
  };
}
