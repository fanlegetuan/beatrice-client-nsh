/**
 * Pure Mermaid deterministic auto-repair and streaming Markdown temporary repair models.
 *
 * Upstream source of truth (read-only reference `beatrice/client`):
 *   - packages/maker-shared/src/mermaidAutofix.ts (repairMermaidSource)
 *   - apps/desktop/src/renderer/components/chat/repairStreamingMarkdown.ts
 *     (findUnterminatedFenceBody, repairStreamingMarkdown)
 */

// ---------------------------------------------------------------------------
// Mermaid deterministic auto-repair (upstream mermaidAutofix.ts)
// ---------------------------------------------------------------------------

/** Guard against pathological lines that could trigger O(n^2) regex backtracking (mermaidAutofix.ts:34). */
export const MAX_REPAIR_LINE_LENGTH = 2_000;

/** Guard against huge non-diagram payloads inside ```mermaid fences (mermaidAutofix.ts:37). */
export const MAX_REPAIR_SOURCE_LENGTH = 100_000;

const UNICODE_ARROW_RE = /[→⟶➔➜⇒⟹]/g;
const NODE_LABEL_DANGER_RE = /[:;=&#<>(){}[\]\\/→⟶➔➜⇒⟹]/;
const SHAPE_MODIFIER_HEAD = new Set(["(", "{", "[", "/", "\\"]);

function mapOutsideQuotes(line: string, fn: (segment: string) => string): string {
  const parts = line.split('"');
  return parts.map((p, i) => (i % 2 === 0 ? fn(p) : p)).join('"');
}

function isFlowchartSource(lines: readonly string[]): boolean {
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (close > 0) start = close + 1;
  }
  for (let i = start; i < lines.length; i += 1) {
    const t = lines[i].trim();
    if (!t || t.startsWith("%%")) continue;
    return /^(flowchart|graph)\b/.test(t);
  }
  return false;
}

function quoteEdgeLabels(segment: string): string {
  return segment.replace(/\|([^|"]+)\|/g, (full, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return full;
    return `|"${trimmed}"|`;
  });
}

function makeNodeLabelQuoter(re: RegExp, open: string, close: string) {
  return (segment: string): string =>
    segment.replace(re, (full, id: string, label: string) => {
      if (SHAPE_MODIFIER_HEAD.has(label[0])) return full;
      if (!NODE_LABEL_DANGER_RE.test(label)) return full;
      return `${id}${open}"${label}"${close}`;
    });
}

const quoteSquareLabels = makeNodeLabelQuoter(/([A-Za-z0-9_-]+)\[([^[\]"|]+)\]/g, "[", "]");
const quoteRoundLabels = makeNodeLabelQuoter(/([A-Za-z0-9_-]+)\(([^()"|]+)\)/g, "(", ")");
const quoteCurlyLabels = makeNodeLabelQuoter(/([A-Za-z0-9_-]+)\{([^{}"|]+)\}/g, "{", "}");

/**
 * Repair common LLM Mermaid syntax mistakes only AFTER initial parse fails.
 * Preserves valid sources unchanged; quoting passes run before unicode arrow replacement
 * so arrow characters inside node labels remain protected (upstream mermaidAutofix.ts:104-126).
 */
export function repairMermaidSource(source: string): string {
  if (source.length > MAX_REPAIR_SOURCE_LENGTH) return source;
  const lines = source.split("\n");
  if (lines.some((l) => l.length > MAX_REPAIR_LINE_LENGTH)) return source;
  const flowchart = isFlowchartSource(lines);
  return lines
    .map((line) => {
      if (/^\s*\/\//.test(line)) return line.replace(/^(\s*)\/\//, "$1%%");
      if (!flowchart) return line;
      const t = line.trim();
      if (!t || t.startsWith("%%")) return line;
      let fixed = line.replace(/^(\s*subgraph\s+[A-Za-z0-9_-]+)\[/, "$1 [");
      fixed = mapOutsideQuotes(fixed, quoteEdgeLabels);
      fixed = mapOutsideQuotes(fixed, quoteSquareLabels);
      fixed = mapOutsideQuotes(fixed, quoteRoundLabels);
      fixed = mapOutsideQuotes(fixed, quoteCurlyLabels);
      fixed = mapOutsideQuotes(fixed, (s) => s.replace(UNICODE_ARROW_RE, "-->"));
      return fixed;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------
// Streaming Markdown temporary repair & unterminated fence detector
// (upstream repairStreamingMarkdown.ts)
// ---------------------------------------------------------------------------

const FENCE_LINE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

function scanFences(md: string): {
  open: boolean;
  outside: string;
  fenceMarker: string;
  openBody: string | null;
} {
  let open = false;
  let fenceMarker = "";
  let openStart = -1;
  const outside: string[] = [];
  const lines = md.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const m = FENCE_LINE.exec(line);
    if (m) {
      const marker = m[1][0];
      if (!open) {
        open = true;
        fenceMarker = m[1];
        openStart = index;
        continue;
      }
      if (
        marker === fenceMarker[0] &&
        m[1].length >= fenceMarker.length &&
        /^[ \t]*$/.test(m[2])
      ) {
        open = false;
        fenceMarker = "";
        openStart = -1;
        continue;
      }
      continue;
    }
    if (!open) outside.push(line);
  }
  return {
    open,
    outside: outside.join("\n"),
    fenceMarker,
    openBody: open && openStart >= 0 ? lines.slice(openStart + 1).join("\n") : null,
  };
}

/**
 * Returns the body of a trailing unclosed code fence, or null if all fences are closed.
 * Used during streaming to keep half-typed ```mermaid diagrams in quiet source placeholder mode
 * until the closing fence arrives (upstream repairStreamingMarkdown.ts:82-85).
 */
export function findUnterminatedFenceBody(md: string): string | null {
  if (md.length === 0) return null;
  return scanFences(md).openBody;
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) backslashes += 1;
  return backslashes % 2 === 1;
}

function isBulletMarker(text: string, index: number): boolean {
  const next = text[index + 1];
  if (next !== " " && next !== "\t") return false;
  for (let i = index - 1; i >= 0; i -= 1) {
    const c = text[i];
    if (c === "\n") return true;
    if (c !== " " && c !== "\t") return false;
  }
  return true;
}

function scanDelim(
  text: string,
  delim: "**" | "*",
): { count: number; last: number; mixed: boolean } {
  let count = 0;
  let last = -1;
  let mixed = false;
  for (let i = 0; i < text.length; ) {
    if (text[i] !== "*" || isEscaped(text, i)) {
      i += 1;
      continue;
    }
    let runEnd = i;
    while (runEnd < text.length && text[runEnd] === "*") runEnd += 1;
    const runLen = runEnd - i;
    if (runLen >= 3) mixed = true;
    else if (delim === "**" && runLen === 2) {
      count += 1;
      last = i;
    } else if (delim === "*" && runLen === 1 && !isBulletMarker(text, i)) {
      count += 1;
      last = i;
    }
    i = runEnd;
  }
  return { count, last, mixed };
}

function balanceEmphasis(md: string, delim: "**" | "*"): string {
  if (!md.includes(delim)) return md;
  const { count, last, mixed } = scanDelim(md, delim);
  if (mixed || count % 2 === 0 || last < 0) return md;
  const rest = md.slice(last + delim.length);
  if (rest.length === 0) return md;
  if (!rest.trim()) return md;
  if (rest.includes("\n")) return md;
  if (rest.includes("`")) return md;
  if (/^\s/.test(rest)) return md;
  return md + delim;
}

function repairTrailingImage(md: string): string {
  return md
    .replace(/!\[([^\]\n]*)\]\([^)\n]*$/, "$1")
    .replace(/!\[([^\]\n]*)$/, "$1");
}

function repairTrailingLink(md: string): string {
  return md.replace(/(^|[^!\\])\[([^\]\n]*)\]\([^)\n]*$/, "$1$2");
}

/**
 * Temporarily closes incomplete trailing Markdown syntax during streaming so bold/italic/links/fences
 * do not flip structure on token arrival (upstream repairStreamingMarkdown.ts:163-182).
 * Never mutates persisted content; final settled render always uses the raw string.
 */
export function repairStreamingMarkdown(md: string): string {
  if (md.length === 0) return md;
  const { open, outside, fenceMarker } = scanFences(md);
  if (open) {
    return md.endsWith("\n") ? `${md}${fenceMarker}` : `${md}\n${fenceMarker}`;
  }
  let backticks = 0;
  for (let i = 0; i < outside.length; i += 1) {
    if (outside[i] === "`" && !isEscaped(outside, i)) backticks += 1;
  }
  if (backticks % 2 === 1) return md;
  let t = md;
  if (t.includes("![")) t = repairTrailingImage(t);
  if (t.includes("](")) t = repairTrailingLink(t);
  t = balanceEmphasis(t, "**");
  t = balanceEmphasis(t, "*");
  return t;
}
