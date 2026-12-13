/**
 * Pure Review Diff & Preview model (M4 Batch 2).
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/shared/reviewImageExts.ts`
 *   - `client/apps/desktop/src/shared/reviewMarkdownExts.ts`
 *   - `client/apps/desktop/src/shared/gitReviewWire.ts`
 *   - `client/apps/desktop/src/main/git-review/imageReader.ts:25`
 *   - `client/apps/desktop/src/main/git-review/markdownReader.ts:26`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/review/markdownPreview.ts`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/review/DiffViewer/diffRows.ts`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/review/DiffViewer/inlineDiff.ts`
 */

/** Upstream `main/git-review/imageReader.ts:25` (4 MB). */
export const IMAGE_PREVIEW_MAX_BYTES = 4 * 1024 * 1024;
/** Upstream `main/git-review/markdownReader.ts:26` (4.4 MB). */
export const MARKDOWN_PREVIEW_MAX_BYTES = Math.floor(4.4 * 1024 * 1024);

/** Upstream `diffRows.ts:49-53`. */
export const DIFF_ROW_VIRTUAL_THRESHOLD = 200;
export const DIFF_ROW_MAX_MIN_WIDTH_CH = 240;

/** Upstream `inlineDiff.ts:24-28` & `highlight.ts:4`. */
export const INLINE_DIFF_MIN_COMMON_RATIO = 0.3;
export const INLINE_DIFF_MAX_PAIR_COUNT = 150;
export const INLINE_DIFF_MAX_TOTAL_CHARS = 200_000;
export const INLINE_DIFF_MAX_LINE_LENGTH = 1000;

/**
 * Upstream `shared/reviewImageExts.ts:11-22`: supported raster extensions -> MIME.
 * SVG is intentionally excluded because it is a text format requiring separate sanitization.
 */
export const REVIEW_IMAGE_RASTER_MIME_BY_EXT: ReadonlyMap<string, string> = new Map([
  [".png", "image/png"],
  [".apng", "image/apng"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".jfif", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
  [".bmp", "image/bmp"],
  [".ico", "image/x-icon"],
]);

/** Upstream `shared/reviewMarkdownExts.ts:8-14`. */
export const REVIEW_MARKDOWN_EXTS: ReadonlySet<string> = new Set([
  ".md",
  ".mdx",
  ".markdown",
  ".mkd",
  ".mdown",
]);

export type DiffFileKind =
  | "text"
  | "binary"
  | "large-text"
  | "too-large"
  | "submodule"
  | "unrenderable";

export type DiffChangeKind =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "typechange"
  | "untracked"
  | "unknown";

export type ReviewDiffViewMode = "unified" | "split";

export interface ReviewDiffLine {
  index: number;
  type: "context" | "add" | "delete";
  content: string;
  raw: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  originalLineNumber: number | null;
  selectable: boolean;
  noTrailingNewLine: boolean;
}

export interface ReviewDiffHunk {
  index: number;
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  section: string;
  lines: ReviewDiffLine[];
  selectableLines: number[];
  raw: string;
}

export interface ReviewFileDiff {
  id: string;
  source: "staged" | "unstaged" | "commit" | "branch" | "turn";
  path: string;
  oldPath: string | null;
  status: DiffChangeKind;
  kind: DiffFileKind;
  size: number | null;
  additions: number;
  deletions: number;
  isBinary: boolean;
  isSubmodule: boolean;
  isTooLarge: boolean;
  modeOld?: string | null;
  modeNew?: string | null;
  rawHeader: string;
  rawPatch: string;
  hunks: ReviewDiffHunk[];
  error: string | null;
}

export interface ReviewImagePreviewSide {
  present: boolean;
  oid: string | null;
  mime: string | null;
  size: number | null;
  dataUrl?: string;
  tooLarge?: boolean;
  error?: string | null;
}

export interface ReviewImagePreviewData {
  diffId: string;
  old: ReviewImagePreviewSide | null;
  new: ReviewImagePreviewSide | null;
  maxBytes: number;
}

export type ReviewMarkdownPreviewReason =
  | "not-markdown"
  | "deleted"
  | "unsupported-kind"
  | "too-large"
  | "missing"
  | "unsafe-path"
  | "source-missing"
  | "read-error";

export interface ReviewMarkdownPreviewData {
  diffId: string;
  content: string | null;
  size: number | null;
  baseDir: string | null;
  maxBytes: number;
  reason: ReviewMarkdownPreviewReason | null;
  error: string | null;
}

export type RichMarkdownPreviewBlockReason =
  | "disabled"
  | "not-markdown"
  | "deleted"
  | "unsupported-kind"
  | "too-large";

export interface RichMarkdownPreviewEligibility {
  canPreview: boolean;
  reason: RichMarkdownPreviewBlockReason | null;
}

export interface HunkActionAnchor {
  hunk: ReviewDiffHunk;
}

export type HunkRenderRow =
  | { type: "separator"; key: string; count: number }
  | { type: "hunk"; key: string; hunk: ReviewDiffHunk };

export type UnifiedDiffRow =
  | { type: "separator"; key: string; count: number }
  | {
      type: "line";
      key: string;
      hunk: ReviewDiffHunk;
      line: ReviewDiffLine;
      originalLineIndex: number;
      hunkActionAnchor?: HunkActionAnchor;
    };

export interface SplitDiffCell {
  line: ReviewDiffLine;
  originalLineIndex: number;
}

export type SplitDiffRow =
  | { type: "separator"; key: string; count: number }
  | {
      type: "split-line";
      key: string;
      hunk: ReviewDiffHunk;
      left: SplitDiffCell | null;
      right: SplitDiffCell | null;
      hunkActionAnchor?: HunkActionAnchor;
    };

export type DiffRenderRow = UnifiedDiffRow | SplitDiffRow;

export interface PairedChangedLines {
  deleteLine: ReviewDiffLine | null;
  addLine: ReviewDiffLine | null;
}

export interface InlineDiffRange {
  start: number;
  end: number;
}

export interface InlineDiffPair {
  deleteRanges: InlineDiffRange[];
  addRanges: InlineDiffRange[];
}

export interface InlineDiffSegment {
  text: string;
  highlighted: boolean;
}

export function reviewPathExtensionOf(gitPath: string | null | undefined): string {
  const name = gitPath?.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function getRasterMimeForPath(gitPath: string | null | undefined): string | null {
  return REVIEW_IMAGE_RASTER_MIME_BY_EXT.get(reviewPathExtensionOf(gitPath)) ?? null;
}

/** Upstream `ImageDiffPreview.tsx:33-36`. */
export function isPreviewableRasterPath(gitPath: string | null | undefined): boolean {
  return REVIEW_IMAGE_RASTER_MIME_BY_EXT.has(reviewPathExtensionOf(gitPath));
}

/** Upstream `ImageDiffPreview.tsx:38-40`. */
export function isPreviewableImageDiff(
  diff: Pick<ReviewFileDiff, "kind" | "path" | "oldPath">,
): boolean {
  return (
    diff.kind !== "text" &&
    (isPreviewableRasterPath(diff.path) || isPreviewableRasterPath(diff.oldPath))
  );
}

/** Upstream `reviewMarkdownExts.ts:22-24`. */
export function isReviewMarkdownPath(gitPath: string | null | undefined): boolean {
  return REVIEW_MARKDOWN_EXTS.has(reviewPathExtensionOf(gitPath));
}

/** Upstream `markdownPreview.ts:16-28`. */
export function getRichMarkdownPreviewEligibility(
  diff: Pick<ReviewFileDiff, "kind" | "path" | "status" | "isBinary" | "isTooLarge">,
  enabled: boolean,
): RichMarkdownPreviewEligibility {
  if (!enabled) return { canPreview: false, reason: "disabled" };
  if (!isReviewMarkdownPath(diff.path)) return { canPreview: false, reason: "not-markdown" };
  if (diff.status === "deleted") return { canPreview: false, reason: "deleted" };
  if (diff.kind === "large-text" || diff.kind === "too-large" || diff.isTooLarge) {
    return { canPreview: false, reason: "too-large" };
  }
  if (diff.kind !== "text" || diff.isBinary) {
    return { canPreview: false, reason: "unsupported-kind" };
  }
  return { canPreview: true, reason: null };
}

/** Upstream `ImageDiffPreview.tsx:42-49` & `MarkdownDiffPreview.tsx:15-22`. */
export function formatPreviewBytes(bytes: number | null | undefined): string | null {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 10 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export function diffLineKey(hunkIndex: number, lineIndex: number): string {
  return `${hunkIndex}:${lineIndex}`;
}

function oldEndLine(hunk: ReviewDiffHunk): number {
  return hunk.oldLines > 0 ? hunk.oldStart + hunk.oldLines - 1 : hunk.oldStart;
}

function hiddenLineCountBeforeHunk(hunks: readonly ReviewDiffHunk[], index: number): number {
  const hunk = hunks[index];
  return index === 0
    ? hunk.oldStart > 1
      ? hunk.oldStart - 1
      : 0
    : hunk.oldStart - oldEndLine(hunks[index - 1]) - 1;
}

function lastChangedLineIndex(hunk: ReviewDiffHunk): number {
  for (let i = hunk.lines.length - 1; i >= 0; i -= 1) {
    if (hunk.lines[i].type !== "context") return i;
  }
  return hunk.lines.length - 1;
}

function isChangedCell(cell: SplitDiffCell | null): boolean {
  return cell !== null && cell.line.type !== "context";
}

function lastChangedSplitRowIndex(rows: readonly SplitDiffRow[]): number {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row.type === "split-line" && (isChangedCell(row.left) || isChangedCell(row.right))) {
      return i;
    }
  }
  return rows.length - 1;
}

export function buildHunkRows(hunks: readonly ReviewDiffHunk[]): HunkRenderRow[] {
  const rows: HunkRenderRow[] = [];
  for (let i = 0; i < hunks.length; i += 1) {
    const hunk = hunks[i];
    const hiddenCount = hiddenLineCountBeforeHunk(hunks, i);
    if (hiddenCount > 0) {
      rows.push({ type: "separator", key: `sep-${hunk.index}`, count: hiddenCount });
    }
    rows.push({ type: "hunk", key: `hunk-${hunk.index}`, hunk });
  }
  return rows;
}

export function buildUnifiedRows(hunks: readonly ReviewDiffHunk[]): UnifiedDiffRow[] {
  const rows: UnifiedDiffRow[] = [];
  for (const row of buildHunkRows(hunks)) {
    if (row.type === "separator") {
      rows.push(row);
      continue;
    }
    const anchorLineIndex = lastChangedLineIndex(row.hunk);
    for (let i = 0; i < row.hunk.lines.length; i += 1) {
      const line = row.hunk.lines[i];
      rows.push({
        type: "line",
        key: `line-${row.hunk.index}-${line.index}`,
        hunk: row.hunk,
        line,
        originalLineIndex: line.index,
        hunkActionAnchor: i === anchorLineIndex ? { hunk: row.hunk } : undefined,
      });
    }
  }
  return rows;
}

function collectChangedRun(
  hunk: ReviewDiffHunk,
  startIndex: number,
): { pairs: PairedChangedLines[]; nextIndex: number } {
  const deletes: ReviewDiffLine[] = [];
  const adds: ReviewDiffLine[] = [];
  let i = startIndex;
  while (i < hunk.lines.length && hunk.lines[i].type !== "context") {
    const changed = hunk.lines[i];
    if (changed.type === "delete") deletes.push(changed);
    else adds.push(changed);
    i += 1;
  }
  const count = Math.max(deletes.length, adds.length);
  const pairs: PairedChangedLines[] = [];
  for (let j = 0; j < count; j += 1) {
    pairs.push({
      deleteLine: deletes[j] ?? null,
      addLine: adds[j] ?? null,
    });
  }
  return { pairs, nextIndex: i };
}

export function buildPairedChangedLinesForHunk(hunk: ReviewDiffHunk): PairedChangedLines[] {
  const pairs: PairedChangedLines[] = [];
  let i = 0;
  while (i < hunk.lines.length) {
    if (hunk.lines[i].type === "context") {
      i += 1;
      continue;
    }
    const run = collectChangedRun(hunk, i);
    pairs.push(...run.pairs);
    i = run.nextIndex;
  }
  return pairs;
}

function buildSplitRowsForHunk(hunk: ReviewDiffHunk): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;
  while (i < hunk.lines.length) {
    const line = hunk.lines[i];
    if (line.type === "context") {
      const cell: SplitDiffCell = { line, originalLineIndex: line.index };
      rows.push({
        type: "split-line",
        key: `split-context-${hunk.index}-${line.index}`,
        hunk,
        left: cell,
        right: cell,
      });
      i += 1;
      continue;
    }
    const run = collectChangedRun(hunk, i);
    i = run.nextIndex;
    for (let j = 0; j < run.pairs.length; j += 1) {
      const pair = run.pairs[j];
      const left = pair.deleteLine
        ? { line: pair.deleteLine, originalLineIndex: pair.deleteLine.index }
        : null;
      const right = pair.addLine
        ? { line: pair.addLine, originalLineIndex: pair.addLine.index }
        : null;
      rows.push({
        type: "split-line",
        key: `split-change-${hunk.index}-${left?.originalLineIndex ?? "x"}-${right?.originalLineIndex ?? "x"}-${j}`,
        hunk,
        left,
        right,
      });
    }
  }
  return rows;
}

export function buildSplitRows(hunks: readonly ReviewDiffHunk[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  for (const row of buildHunkRows(hunks)) {
    if (row.type === "separator") {
      rows.push(row);
      continue;
    }
    const hunkRows = buildSplitRowsForHunk(row.hunk);
    const targetIdx = lastChangedSplitRowIndex(hunkRows);
    if (hunkRows[targetIdx]?.type === "split-line") {
      hunkRows[targetIdx] = {
        ...hunkRows[targetIdx],
        hunkActionAnchor: { hunk: row.hunk },
      };
    }
    rows.push(...hunkRows);
  }
  return rows;
}

export function buildDiffRows(
  hunks: readonly ReviewDiffHunk[],
  mode: ReviewDiffViewMode,
): DiffRenderRow[] {
  return mode === "split" ? buildSplitRows(hunks) : buildUnifiedRows(hunks);
}

export function shouldVirtualizeDiffRows(rowCount: number): boolean {
  return rowCount > DIFF_ROW_VIRTUAL_THRESHOLD;
}

export function estimateDiffRowsMinWidthCh(
  rows: readonly DiffRenderRow[],
  mode: ReviewDiffViewMode,
): number {
  let max = mode === "split" ? 88 : 40;
  for (const row of rows) {
    if (row.type === "line") {
      max = Math.max(max, row.line.content.length + 18);
    } else if (row.type === "split-line") {
      const left = row.left?.line.content.length ?? 0;
      const right = row.right?.line.content.length ?? 0;
      max = Math.max(max, left + right + 32);
    }
  }
  return Math.min(max, DIFF_ROW_MAX_MIN_WIDTH_CH);
}

function tokenizeWordsWithSpace(text: string): string[] {
  return text.match(/[A-Za-z0-9_]+|\s+|[^\sA-Za-z0-9_]/g) ?? [];
}

export function mergeInlineDiffRanges(
  ranges: readonly InlineDiffRange[],
  contentLength = Number.POSITIVE_INFINITY,
): InlineDiffRange[] {
  const normalized = ranges
    .map((r) => ({
      start: Math.max(0, Math.min(r.start, contentLength)),
      end: Math.max(0, Math.min(r.end, contentLength)),
    }))
    .filter((r) => r.start < r.end)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: InlineDiffRange[] = [];
  for (const r of normalized) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

/**
 * Pure word-with-space inline diff range computation matching upstream `inlineDiff.ts:53-96`
 * thresholds (`minCommonRatio = 0.3`, `maxLineLength = 2000`).
 */
export function computeInlineDiffRanges(
  oldText: string,
  newText: string,
  opts?: { maxLineLength?: number; minCommonRatio?: number },
): InlineDiffPair | null {
  const maxLineLength = opts?.maxLineLength ?? INLINE_DIFF_MAX_LINE_LENGTH;
  const minCommonRatio = opts?.minCommonRatio ?? INLINE_DIFF_MIN_COMMON_RATIO;
  if (oldText.length === 0 || newText.length === 0) return null;
  if (oldText.length > maxLineLength || newText.length > maxLineLength) return null;
  if (oldText === newText) return null;

  const a = tokenizeWordsWithSpace(oldText);
  const b = tokenizeWordsWithSpace(newText);
  // Bounded prefix/suffix trim + LCS over middle tokens (keeps complexity tight on long code lines)
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  const deleteFlags = new Array<boolean>(a.length).fill(false);
  const addFlags = new Array<boolean>(b.length).fill(false);

  if (midA.length * midB.length > 40_000) {
    for (let i = prefix; i < a.length - suffix; i += 1) deleteFlags[i] = true;
    for (let j = prefix; j < b.length - suffix; j += 1) addFlags[j] = true;
  } else {
    const m = midA.length;
    const n = midB.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        dp[i][j] =
          midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        deleteFlags[prefix + i] = true;
        i += 1;
      } else {
        addFlags[prefix + j] = true;
        j += 1;
      }
    }
    while (i < m) {
      deleteFlags[prefix + i] = true;
      i += 1;
    }
    while (j < n) {
      addFlags[prefix + j] = true;
      j += 1;
    }
  }

  const deleteRanges: InlineDiffRange[] = [];
  const addRanges: InlineDiffRange[] = [];
  let commonLen = 0;
  let oldOff = 0;
  for (let i = 0; i < a.length; i += 1) {
    const len = a[i].length;
    if (deleteFlags[i]) deleteRanges.push({ start: oldOff, end: oldOff + len });
    else commonLen += len;
    oldOff += len;
  }
  let newOff = 0;
  for (let j = 0; j < b.length; j += 1) {
    const len = b[j].length;
    if (addFlags[j]) addRanges.push({ start: newOff, end: newOff + len });
    newOff += len;
  }

  const commonRatio = commonLen / Math.max(oldText.length, newText.length);
  if (commonRatio < minCommonRatio) return null;

  const mergedDel = mergeInlineDiffRanges(deleteRanges, oldText.length);
  const mergedAdd = mergeInlineDiffRanges(addRanges, newText.length);
  if (mergedDel.length === 0 && mergedAdd.length === 0) return null;
  return { deleteRanges: mergedDel, addRanges: mergedAdd };
}

export function shouldSkipInlineDiffCollection(hunks: readonly ReviewDiffHunk[]): boolean {
  let pairCount = 0;
  let totalChars = 0;
  for (const hunk of hunks) {
    for (const pair of buildPairedChangedLinesForHunk(hunk)) {
      if (!pair.deleteLine || !pair.addLine) continue;
      pairCount += 1;
      totalChars += pair.deleteLine.content.length + pair.addLine.content.length;
      if (pairCount > INLINE_DIFF_MAX_PAIR_COUNT || totalChars > INLINE_DIFF_MAX_TOTAL_CHARS) {
        return true;
      }
    }
  }
  return false;
}

export function collectInlineDiffRanges(
  hunks: readonly ReviewDiffHunk[],
): Map<string, InlineDiffRange[]> {
  const out = new Map<string, InlineDiffRange[]>();
  if (shouldSkipInlineDiffCollection(hunks)) return out;
  for (const hunk of hunks) {
    for (const pair of buildPairedChangedLinesForHunk(hunk)) {
      if (!pair.deleteLine || !pair.addLine) continue;
      const diff = computeInlineDiffRanges(pair.deleteLine.content, pair.addLine.content);
      if (!diff) continue;
      if (diff.deleteRanges.length > 0) {
        out.set(diffLineKey(hunk.index, pair.deleteLine.index), diff.deleteRanges);
      }
      if (diff.addRanges.length > 0) {
        out.set(diffLineKey(hunk.index, pair.addLine.index), diff.addRanges);
      }
    }
  }
  return out;
}

export function splitInlineDiffSegments(
  content: string,
  ranges?: readonly InlineDiffRange[],
): InlineDiffSegment[] {
  if (!ranges || ranges.length === 0) {
    return [{ text: content, highlighted: false }];
  }
  const merged = mergeInlineDiffRanges(ranges, content.length);
  if (merged.length === 0) return [{ text: content, highlighted: false }];
  const out: InlineDiffSegment[] = [];
  let offset = 0;
  for (const range of merged) {
    if (range.start > offset) {
      out.push({ text: content.slice(offset, range.start), highlighted: false });
    }
    out.push({ text: content.slice(range.start, range.end), highlighted: true });
    offset = range.end;
  }
  if (offset < content.length) {
    out.push({ text: content.slice(offset), highlighted: false });
  }
  return out;
}

function stripDiffPrefixPath(raw: string): string {
  const clean = raw.trim().replace(/^"(.*)"$/, "$1");
  if (clean.startsWith("a/") || clean.startsWith("b/")) return clean.slice(2);
  return clean;
}

/**
 * Parses a unified git patch (single or multi-file) into upstream-shaped `ReviewFileDiff[]`
 * preserving binary markers, file status, hunks, line numbers, and `\ No newline at end of file`.
 */
export function parseUnifiedPatchToFileDiffs(
  patch: string,
  source: ReviewFileDiff["source"] = "unstaged",
): ReviewFileDiff[] {
  const trimmed = patch.trim();
  if (!trimmed) return [];
  const rawLines = patch.replace(/\r\n/g, "\n").split("\n");

  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of rawLines) {
    if (line.startsWith("diff --git ")) {
      if (current.length > 0) sections.push(current);
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) sections.push(current);

  const diffs: ReviewFileDiff[] = [];
  sections.forEach((secLines, secIdx) => {
    let oldPath: string | null = null;
    let newPath: string | null = null;
    let status: DiffChangeKind = "modified";
    let isBinary = false;
    let isSubmodule = false;
    let modeOld: string | null = null;
    let modeNew: string | null = null;
    const headerLines: string[] = [];
    const hunks: ReviewDiffHunk[] = [];
    let activeHunk: ReviewDiffHunk | null = null;
    let oldLineNo = 0;
    let newLineNo = 0;
    let additions = 0;
    let deletions = 0;

    for (const line of secLines) {
      if (line.startsWith("diff --git ")) {
        headerLines.push(line);
        const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
        if (match) {
          oldPath = match[1];
          newPath = match[2];
        }
        continue;
      }
      if (line.startsWith("old mode ")) {
        headerLines.push(line);
        modeOld = line.slice("old mode ".length).trim();
        continue;
      }
      if (line.startsWith("new mode ")) {
        headerLines.push(line);
        modeNew = line.slice("new mode ".length).trim();
        continue;
      }
      if (line.startsWith("new file mode ")) {
        headerLines.push(line);
        status = "added";
        modeNew = line.slice("new file mode ".length).trim();
        if (line.includes("160000")) isSubmodule = true;
        continue;
      }
      if (line.startsWith("deleted file mode ")) {
        headerLines.push(line);
        status = "deleted";
        modeOld = line.slice("deleted file mode ".length).trim();
        if (line.includes("160000")) isSubmodule = true;
        continue;
      }
      if (line.startsWith("rename from ")) {
        headerLines.push(line);
        status = "renamed";
        oldPath = line.slice("rename from ".length).trim();
        continue;
      }
      if (line.startsWith("rename to ")) {
        headerLines.push(line);
        status = "renamed";
        newPath = line.slice("rename to ".length).trim();
        continue;
      }
      if (line.startsWith("copy from ")) {
        headerLines.push(line);
        status = "copied";
        oldPath = line.slice("copy from ".length).trim();
        continue;
      }
      if (line.startsWith("copy to ")) {
        headerLines.push(line);
        status = "copied";
        newPath = line.slice("copy to ".length).trim();
        continue;
      }
      if (line.startsWith("Binary files ") || line === "GIT binary patch") {
        headerLines.push(line);
        isBinary = true;
        continue;
      }
      if (line.startsWith("--- ")) {
        headerLines.push(line);
        const p = line.slice(4).trim();
        if (p === "/dev/null") {
          status = "added";
        } else {
          oldPath = stripDiffPrefixPath(p);
        }
        continue;
      }
      if (line.startsWith("+++ ")) {
        headerLines.push(line);
        const p = line.slice(4).trim();
        if (p === "/dev/null") {
          status = "deleted";
        } else {
          newPath = stripDiffPrefixPath(p);
        }
        continue;
      }

      const hunkMatch = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
      if (hunkMatch) {
        const oldStart = Number(hunkMatch[1]);
        const oldLines = hunkMatch[2] !== undefined ? Number(hunkMatch[2]) : 1;
        const newStart = Number(hunkMatch[3]);
        const newLines = hunkMatch[4] !== undefined ? Number(hunkMatch[4]) : 1;
        activeHunk = {
          index: hunks.length,
          header: line,
          oldStart,
          oldLines,
          newStart,
          newLines,
          section: (hunkMatch[5] ?? "").trim(),
          lines: [],
          selectableLines: [],
          raw: line,
        };
        hunks.push(activeHunk);
        oldLineNo = oldStart;
        newLineNo = newStart;
        continue;
      }

      if (!activeHunk) {
        if (line.trim()) headerLines.push(line);
        continue;
      }

      if (line.startsWith("\\ No newline at end of file")) {
        const prev = activeHunk.lines[activeHunk.lines.length - 1];
        if (prev) prev.noTrailingNewLine = true;
        activeHunk.raw += `\n${line}`;
        continue;
      }

      const marker = line[0];
      if (marker === "+" || marker === "-" || marker === " ") {
        const type: ReviewDiffLine["type"] =
          marker === "+" ? "add" : marker === "-" ? "delete" : "context";
        const idx = activeHunk.lines.length;
        const diffLine: ReviewDiffLine = {
          index: idx,
          type,
          content: line.slice(1),
          raw: line,
          oldLineNumber: type === "add" ? null : oldLineNo,
          newLineNumber: type === "delete" ? null : newLineNo,
          originalLineNumber: type === "add" ? newLineNo : oldLineNo,
          selectable: type !== "context",
          noTrailingNewLine: false,
        };
        if (type === "add") {
          newLineNo += 1;
          additions += 1;
          activeHunk.selectableLines.push(idx);
        } else if (type === "delete") {
          oldLineNo += 1;
          deletions += 1;
          activeHunk.selectableLines.push(idx);
        } else {
          oldLineNo += 1;
          newLineNo += 1;
        }
        activeHunk.lines.push(diffLine);
        activeHunk.raw += `\n${line}`;
      }
    }

    const resolvedPath = newPath ?? oldPath ?? `patch-${secIdx + 1}`;
    const kind: DiffFileKind = isSubmodule ? "submodule" : isBinary ? "binary" : "text";
    diffs.push({
      id: `${source}:${resolvedPath}:${secIdx}`,
      source,
      path: resolvedPath,
      oldPath: status === "added" ? null : oldPath,
      status,
      kind,
      size: null,
      additions,
      deletions,
      isBinary,
      isSubmodule,
      isTooLarge: false,
      modeOld,
      modeNew,
      rawHeader: headerLines.join("\n"),
      rawPatch: secLines.join("\n"),
      hunks,
      error: null,
    });
  });

  return diffs;
}

/**
 * Upstream `ReviewTabBody.tsx:3054-3065`: whether patch-based hunk stage/unstage/discard actions
 * are supported for this diff. Disables renames, copies, deletions, typechange, and mode changes.
 */
export function partialAllowed(diff: ReviewFileDiff): boolean {
  const hasModeChange = Boolean(diff.modeOld && diff.modeNew && diff.modeOld !== diff.modeNew);
  return (
    diff.kind === "text" &&
    !diff.isBinary &&
    !diff.isSubmodule &&
    diff.status !== "renamed" &&
    diff.status !== "copied" &&
    diff.status !== "deleted" &&
    diff.status !== "typechange" &&
    !hasModeChange
  );
}

/**
 * Synthesizes a minimal single-hunk unified patch usable with `git apply --cached` / `-R`.
 * Matches upstream `stageOps.ts:367-369`: partial unstage of an added file formats headers as
 * a modified file (`--- a/<path>` / `+++ b/<path>`) so `git apply --cached -R` applies cleanly.
 */
export function buildSingleHunkPatch(
  diff: ReviewFileDiff,
  hunkIndex: number,
  action: "stage" | "unstage" | "discard" = "stage",
): string | null {
  const hunk = diff.hunks.find((h) => h.index === hunkIndex);
  if (!hunk) return null;
  const treatAddedAsModified = action === "unstage" && diff.status === "added";
  const oldHeaderPath =
    diff.status === "added" && !treatAddedAsModified
      ? "/dev/null"
      : `a/${diff.oldPath ?? diff.path}`;
  const newHeaderPath = diff.status === "deleted" ? "/dev/null" : `b/${diff.path}`;
  const headerLines = [`diff --git a/${diff.oldPath ?? diff.path} b/${diff.path}`];
  if (diff.status === "added" && !treatAddedAsModified) {
    headerLines.push(`new file mode ${diff.modeNew ?? "100644"}`);
  }
  headerLines.push(`--- ${oldHeaderPath}`, `+++ ${newHeaderPath}`, hunk.raw, "");
  return headerLines.join("\n");
}
