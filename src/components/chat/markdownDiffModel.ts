/**
 * Pure diff-parsing model for fenced ```diff markdown blocks.
 *
 * Upstream source of truth (read-only reference `beatrice/client`):
 *   - apps/desktop/src/renderer/components/chat/MarkdownDiffBlock.tsx (parseDiffText, gutterWidth)
 *   - apps/desktop/src/renderer/lib/agent-actions/diffStats.ts (DIFF_MAX_PREVIEW_ROWS, DIFF_VIRTUALIZE_THRESHOLD)
 */

/** Cap rows parsed/rendered while a message is actively streaming (upstream diffStats.ts:59). */
export const DIFF_MAX_PREVIEW_ROWS = 600;

/** Threshold above which a settled diff block scrolls in a bounded viewport (upstream diffStats.ts:65). */
export const DIFF_VIRTUALIZE_THRESHOLD = 200;

/** Minimum row height matching upstream DiffLineRow (`min-h-[20px]`). */
export const DIFF_ROW_MIN_HEIGHT_PX = 20;

export interface MarkdownDiffLine {
  type: "add" | "del" | "ctx";
  text: string;
  lineNum: number;
}

export interface ParsedMarkdownDiff {
  lines: MarkdownDiffLine[];
  totalLines: number;
  truncated: boolean;
  gutterDigits: number;
  maxTextLen: number;
}

/**
 * Parse pre-prefixed ```diff text into typed rows.
 * Matches upstream MarkdownDiffBlock.tsx:68-93:
 * - Strips leading/trailing blank lines.
 * - `+++` / `---` / `@@` headers remain `ctx` (no red/green bleed).
 * - `+` / `-` strip the leading sign and optional single space after it.
 * - `maxLines` caps parsing itself during streaming so growing tails stay O(maxLines).
 */
export function parseDiffText(raw: string, maxLines?: number): MarkdownDiffLine[] {
  const trimmed = raw.replace(/^\n+|\n+$/g, "");
  if (!trimmed) return [];
  const allLines = trimmed.split("\n");
  const lines =
    maxLines != null && allLines.length > maxLines ? allLines.slice(0, maxLines) : allLines;
  let lineNum = 1;
  return lines.map((line) => {
    let type: MarkdownDiffLine["type"] = "ctx";
    let text = line;
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("@@")) {
      type = "ctx";
    } else if (line.startsWith("+")) {
      type = "add";
      text = line.slice(1).replace(/^ /, "");
    } else if (line.startsWith("-")) {
      type = "del";
      text = line.slice(1).replace(/^ /, "");
    }
    return { type, text, lineNum: lineNum++ };
  });
}

/** Parse fenced diff text with streaming preview cap and layout metrics. */
export function buildMarkdownDiffView(raw: string, streaming = false): ParsedMarkdownDiff {
  const trimmed = raw.replace(/^\n+|\n+$/g, "");
  const totalLines = trimmed ? trimmed.split("\n").length : 0;
  const maxLines = streaming ? DIFF_MAX_PREVIEW_ROWS : undefined;
  const lines = parseDiffText(raw, maxLines);
  const maxLineNum = lines.length > 0 ? lines[lines.length - 1].lineNum : 0;
  const gutterDigits = Math.max(1, String(maxLineNum).length);
  let maxTextLen = 0;
  for (const line of lines) {
    if (line.text.length > maxTextLen) maxTextLen = line.text.length;
  }
  return {
    lines,
    totalLines,
    truncated: totalLines > lines.length,
    gutterDigits,
    maxTextLen,
  };
}
