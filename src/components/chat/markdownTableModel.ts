/**
 * Pure table sorting, filtering, and Markdown/CSV serialization model for MarkdownTable.
 *
 * Upstream source of truth (read-only reference `beatrice/client`):
 *   - apps/desktop/src/renderer/components/chat/MarkdownTable.tsx
 *   - apps/desktop/src/renderer/lib/compareCells.ts
 */
import type { TextViewInline, TextViewTable } from "nsh/base";

export type TableSortState = { column: number; dir: "asc" | "desc" } | null;

export interface NormalizedMarkdownTable {
  headerText: string[];
  rowText: string[][];
  align: ("none" | "left" | "center" | "right")[];
}

function toNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

let cachedCollator: Intl.Collator | null | undefined;
function getCollator(): Intl.Collator | null {
  if (cachedCollator !== undefined) return cachedCollator;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.Collator === "function") {
      cachedCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      return cachedCollator;
    }
  } catch {
    // QuickJS runtime without full Intl.Collator
  }
  cachedCollator = null;
  return null;
}

const NATURAL_TOKEN_RE = /(\d+|\D+)/g;

function compareNaturalFallback(a: string, b: string): number {
  const partsA = a.toLowerCase().match(NATURAL_TOKEN_RE) ?? [];
  const partsB = b.toLowerCase().match(NATURAL_TOKEN_RE) ?? [];
  const len = Math.min(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const pa = partsA[i];
    const pb = partsB[i];
    if (pa === pb) continue;
    const na = /^\d+$/.test(pa) ? Number(pa) : NaN;
    const nb = /^\d+$/.test(pb) ? Number(pb) : NaN;
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
      return na - nb;
    }
    return pa < pb ? -1 : 1;
  }
  return partsA.length - partsB.length;
}

/**
 * Numeric-aware cell comparator (upstream compareCells.ts:11-18).
 * Numbers sort numerically (`9 < 10`) and precede strings in mixed columns.
 */
export function compareCells(a: string, b: string): number {
  const x = toNumber(a);
  const y = toNumber(b);
  if (x !== null && y !== null) return x - y;
  if (x !== null) return -1;
  if (y !== null) return 1;
  const col = getCollator();
  return col ? col.compare(a, b) : compareNaturalFallback(a, b);
}

/** Flatten NSH `TextViewInline[]` cell nodes into clean single-line plain text. */
export function inlineNodesToText(nodes: readonly TextViewInline[] | undefined): string {
  if (!nodes || nodes.length === 0) return "";
  let out = "";
  for (const node of nodes) {
    switch (node.type) {
      case "text":
      case "keyboard":
        out += node.text;
        break;
      case "code":
        out += node.code;
        break;
      case "math":
        out += node.tex;
        break;
      case "break":
        out += " ";
        break;
      case "image":
        out += node.alt ?? "";
        break;
      case "footnoteReference":
        out += `[${node.label}]`;
        break;
      case "custom":
        out += node.text ?? inlineNodesToText(node.content);
        break;
      case "strong":
      case "emphasis":
      case "strikethrough":
      case "underline":
      case "superscript":
      case "subscript":
      case "small":
      case "highlight":
      case "textStyle":
      case "link":
        out += inlineNodesToText(node.content);
        break;
    }
  }
  return out.replace(/\s*\n\s*/g, " ").trim();
}

/** Convert an NSH `TextViewTable` into normalized header/row plain-text arrays. */
export function normalizeTextViewTable(table: TextViewTable): NormalizedMarkdownTable {
  const headerText = (table.head ?? []).map((cell) => inlineNodesToText(cell.content));
  const rowText = (table.rows ?? []).map((row) => row.map((cell) => inlineNodesToText(cell.content)));
  const colCount = Math.max(
    headerText.length,
    ...rowText.map((r) => r.length),
  );
  while (headerText.length < colCount) headerText.push("");
  const align = Array.from({ length: colCount }, (_, i) => table.align?.[i] ?? "none");
  return { headerText, rowText, align };
}

/** Cycle sort state for a clicked column: none -> asc -> desc -> none (upstream MarkdownTable.tsx:123-126). */
export function nextTableSort(current: TableSortState, column: number): TableSortState {
  if (!current || current.column !== column) return { column, dir: "asc" };
  return current.dir === "asc" ? { column, dir: "desc" } : null;
}

/**
 * Sort row indices by column; empty cells ALWAYS sort last regardless of direction,
 * with stable tie-breaking by original index (upstream MarkdownTable.tsx:76-86).
 */
export function sortRowIndexes(rowText: readonly (readonly string[])[], sort: TableSortState): number[] {
  const order = rowText.map((_, i) => i);
  if (!sort) return order;
  const sign = sort.dir === "asc" ? 1 : -1;
  return order.sort((a, b) => {
    const x = rowText[a][sort.column] ?? "";
    const y = rowText[b][sort.column] ?? "";
    if (x === "" || y === "") return x === y ? a - b : x === "" ? 1 : -1;
    return sign * compareCells(x, y) || a - b;
  });
}

/** Apply column sort and case-insensitive substring row filter (upstream MarkdownTable.tsx:105-110). */
export function filterAndSortRowIndexes(
  rowText: readonly (readonly string[])[],
  sort: TableSortState,
  filterQuery: string,
): number[] {
  const needle = filterQuery.trim().toLocaleLowerCase();
  const sorted = sortRowIndexes(rowText, sort);
  if (!needle) return sorted;
  return sorted.filter((i) => rowText[i].some((v) => v.toLocaleLowerCase().includes(needle)));
}

function csvField(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** RFC-4180 CSV serialization matching upstream `tableToCsv` (MarkdownTable.tsx:62-64). */
export function tableToCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  return [header, ...rows].map((row) => row.map((v) => csvField(v ?? "")).join(",")).join("\n");
}

/** GFM Markdown table serialization matching upstream `tableToMarkdown` (MarkdownTable.tsx:67-71). */
export function tableToMarkdown(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const cell = (v: string) => v.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
  const line = (row: readonly string[]) => `| ${header.map((_, i) => cell(row[i] ?? "")).join(" | ")} |`;
  return [line(header), `| ${header.map(() => "---").join(" | ")} |`, ...rows.map(line)].join("\n");
}
