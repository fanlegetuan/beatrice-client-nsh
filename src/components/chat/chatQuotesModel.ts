/**
 * chatQuotesModel — pure logic for chat/file text quotes and SelectionQuoteButton geometry.
 *
 * Upstream source of truth:
 *   - client/packages/maker-shared/src/chatQuotes.ts
 *   - client/apps/desktop/src/renderer/components/chat/SelectionQuoteButton.tsx
 */

/** A single selected-text quote. `sourcePath` is set only for file-browser quotes (workdir-relative). */
export interface ChatQuote {
  text: string;
  sourcePath?: string;
  startLine?: number;
  endLine?: number;
}

/** Ordered sequence of quote chips and user prose segments inside a user message. */
export type ChatQuoteSegment =
  | { kind: "text"; text: string }
  | { kind: "quote"; quote: ChatQuote };

/** Upstream `SelectionQuoteButton.tsx:50`: cap single quote length to prevent blowing up prompts. */
export const QUOTE_MAX_CHARS = 4000;

/** Upstream `chatQuotes.ts:38`: trailing source attribution line prefix inside a blockquote. */
export const QUOTE_SOURCE_LINE_PREFIX = "— source: ";

/** Upstream `chatQuotes.ts:45-46`: invisible Markdown comment distinguishing composer quotes from hand-typed blockquotes. */
export const QUOTE_BLOCK_MARKER = "<!-- cindy-composer-quote -->";
export const QUOTE_BLOCK_MARKER_LINE = `> ${QUOTE_BLOCK_MARKER}`;

/** Upstream `SelectionQuoteButton.tsx:60-67`: floating selection-quote toolbar geometry constants. */
export const SELECTION_QUOTE_BUTTON_GAP_PX = 8;
export const SELECTION_QUOTE_BUTTON_HEIGHT_ESTIMATE_PX = 28;
export const SELECTION_QUOTE_BUTTON_MIN_TOP_PX = 44;
export const SELECTION_QUOTE_BUTTON_MIN_X_PX = 100;
export const SELECTION_QUOTE_BUTTON_RIGHT_MARGIN_PX = 100;

/** Returns true when `content` carries the private composer quote block marker line. */
export function hasExplicitQuoteMarkers(content: string): boolean {
  return content.includes(QUOTE_BLOCK_MARKER_LINE);
}

/**
 * Remove the private product marker from user-facing plain text while keeping
 * the readable Markdown blockquote, source line, and every other line intact.
 * Callers must gate this to messages with `quotesEncoded === true` (or explicit markers).
 */
export function stripChatQuoteMarkerLines(content: string): string {
  return content
    .split("\n")
    .filter((line) => line.trimStart() !== QUOTE_BLOCK_MARKER_LINE)
    .join("\n");
}

function isValidLine(line: number | undefined): line is number {
  return typeof line === "number" && Number.isInteger(line) && line > 0;
}

function formatSourceLine(q: ChatQuote): string | null {
  if (!q.sourcePath) return null;
  if (!isValidLine(q.startLine)) return q.sourcePath;
  const endLine = isValidLine(q.endLine) && q.endLine >= q.startLine ? q.endLine : q.startLine;
  return endLine === q.startLine
    ? `${q.sourcePath}#L${q.startLine}`
    : `${q.sourcePath}#L${q.startLine}-L${endLine}`;
}

function parseSourceLine(raw: string): Omit<ChatQuote, "text"> {
  const match = raw.match(/^(.*)#L(\d+)(?:-L(\d+))?$/);
  if (!match) return { sourcePath: raw };
  const sourcePath = match[1];
  const startLine = Number(match[2]);
  const endLine = match[3] ? Number(match[3]) : startLine;
  if (!sourcePath || !isValidLine(startLine) || !isValidLine(endLine)) return { sourcePath: raw };
  return { sourcePath, startLine, endLine: Math.max(startLine, endLine) };
}

/** Linear scan stripping leading and trailing `\n` characters (avoids polynomial regex backtracking). */
function stripOuterNewlines(text: string): string {
  let start = 0;
  while (start < text.length && text[start] === "\n") start += 1;
  let end = text.length;
  while (end > start && text[end - 1] === "\n") end -= 1;
  return text.slice(start, end);
}

/** Normalize raw selected text per upstream `SelectionQuoteButton.tsx:308-311,358` (preserves indentation spaces, strips outer CR/LF, caps length). */
export function normalizeSelectionQuoteText(raw: string): string {
  if (!raw.trim()) return "";
  let start = 0;
  while (start < raw.length && (raw[start] === "\r" || raw[start] === "\n")) start += 1;
  let end = raw.length;
  while (end > start && (raw[end - 1] === "\r" || raw[end - 1] === "\n")) end -= 1;
  const trimmedOuterNewlines = raw.slice(start, end);
  if (trimmedOuterNewlines.length > QUOTE_MAX_CHARS) {
    return `${trimmedOuterNewlines.slice(0, QUOTE_MAX_CHARS)}…`;
  }
  return trimmedOuterNewlines;
}

/** Format a single quote as a marked Markdown blockquote ready to insert anywhere in a message. */
export function formatQuoteForSend(quote: ChatQuote): string {
  const lines = stripOuterNewlines(quote.text).split("\n");
  const sourceLine = formatSourceLine(quote);
  if (sourceLine) lines.push(`${QUOTE_SOURCE_LINE_PREFIX}${sourceLine}`);
  return [
    QUOTE_BLOCK_MARKER_LINE,
    ...lines.map((line) => (line ? `> ${line}` : ">")),
  ].join("\n");
}

/** Format leading quotes followed by body text (dual of `parseLeadingBlockquotes`). */
export function formatQuotesForSend(quotes: readonly ChatQuote[], body: string): string {
  if (quotes.length === 0) return body;
  const block = quotes.map(formatQuoteForSend).join("\n\n");
  return `${block}\n\n${body}`.trimEnd();
}

/** Appends a quote block onto a plain-text composer/side-chat draft cleanly separated by a blank line. */
export function appendQuoteToTextDraft(existing: string, quote: ChatQuote): string {
  const block = formatQuoteForSend(quote);
  if (!existing.trim()) {
    return `${block}\n\n`;
  }
  const base = existing.replace(/\n+$/, "");
  return `${base}\n\n${block}\n\n`;
}

function quoteFromLines(lines: string[]): ChatQuote {
  const last = lines[lines.length - 1];
  if (last?.startsWith(QUOTE_SOURCE_LINE_PREFIX) && lines.length > 1) {
    return {
      text: lines.slice(0, -1).join("\n"),
      ...parseSourceLine(last.slice(QUOTE_SOURCE_LINE_PREFIX.length)),
    };
  }
  return { text: lines.join("\n") };
}

/**
 * Parse all quote blocks inside a `quotesEncoded` message while preserving interleaved prose order.
 * Callers must gate this to messages with `quotesEncoded` (or explicit markers).
 */
export function parseChatQuoteSegments(content: string): ChatQuoteSegment[] {
  if (!content.includes("> ")) {
    return content ? [{ kind: "text", text: content }] : [];
  }

  const lines = content.split("\n");
  const segments: ChatQuoteSegment[] = [];
  let textLines: string[] = [];

  const flushText = ({ beforeQuote }: { beforeQuote: boolean }) => {
    const followsQuote = segments[segments.length - 1]?.kind === "quote";
    const pending = textLines;
    textLines = [];
    if (pending.length === 0) return;

    if (pending.every((line) => line === "")) {
      const structuralEmptyLineCount = followsQuote || beforeQuote ? 1 : 0;
      const preservedLineBreakCount = Math.max(0, pending.length - structuralEmptyLineCount);
      if (preservedLineBreakCount > 0) {
        segments.push({ kind: "text", text: "\n".repeat(preservedLineBreakCount) });
      }
      return;
    }

    let start = 0;
    let end = pending.length;
    if (followsQuote && pending[start] === "") start += 1;
    if (beforeQuote && end > start && pending[end - 1] === "") end -= 1;
    const text = pending.slice(start, end).join("\n");
    if (text) {
      segments.push({ kind: "text", text });
    }
  };

  const hasExplicitMarkers = content.includes(QUOTE_BLOCK_MARKER_LINE);
  let allowLegacyLeadingQuotes = !hasExplicitMarkers;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const markerIndent =
      line.trimStart() === QUOTE_BLOCK_MARKER_LINE
        ? line.slice(0, line.length - line.trimStart().length)
        : null;
    const marked = markerIndent !== null;
    const legacyLeading = allowLegacyLeadingQuotes && line.startsWith("> ");
    if (!marked && !legacyLeading) {
      textLines.push(line);
      if (line !== "") allowLegacyLeadingQuotes = false;
      index += 1;
      continue;
    }

    flushText({ beforeQuote: true });
    if (marked) {
      allowLegacyLeadingQuotes = false;
      index += 1;
    }
    const quoteLines: string[] = [];
    while (index < lines.length) {
      const quoteLine = lines[index];
      const quotePrefix = `${markerIndent ?? ""}>`;
      if (quoteLine.startsWith(`${quotePrefix} `)) {
        quoteLines.push(quoteLine.slice(quotePrefix.length + 1));
        index += 1;
        continue;
      }
      if (quoteLine === quotePrefix) {
        quoteLines.push("");
        index += 1;
        continue;
      }
      break;
    }
    segments.push({ kind: "quote", quote: quoteFromLines(quoteLines) });
  }

  flushText({ beforeQuote: false });
  return segments;
}

/** Join text segments outside quote chips, ensuring at least one blank line without amplifying existing breaks. */
export function joinChatQuoteTextSegments(segments: readonly ChatQuoteSegment[]): string {
  let body = "";
  let hasTextSegment = false;
  for (const segment of segments) {
    if (segment.kind !== "text") continue;
    if (!hasTextSegment) {
      body = segment.text;
      hasTextSegment = true;
      continue;
    }

    let trailingNewlines = 0;
    for (let index = body.length - 1; index >= 0 && trailingNewlines < 2; index -= 1) {
      if (body[index] !== "\n") break;
      trailingNewlines += 1;
    }
    let leadingNewlines = 0;
    for (let index = 0; index < segment.text.length && leadingNewlines < 2; index += 1) {
      if (segment.text[index] !== "\n") break;
      leadingNewlines += 1;
    }
    body += "\n".repeat(Math.max(0, 2 - trailingNewlines - leadingNewlines));
    body += segment.text;
  }
  return body;
}

/** Parse leading blockquotes from legacy `quotesEncoded` messages. */
export function parseLeadingBlockquotes(content: string): {
  quotes: ChatQuote[];
  body: string;
} {
  if (!content.startsWith("> ")) {
    return { quotes: [], body: content };
  }
  const lines = content.split("\n");
  const quotes: ChatQuote[] = [];
  let current: string[] = [];
  let markerConsumedForCurrent = false;

  const flush = () => {
    if (current.length === 0) return;
    quotes.push(quoteFromLines(current));
    current = [];
    markerConsumedForCurrent = false;
  };

  let i = 0;
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    if (
      line === QUOTE_BLOCK_MARKER_LINE &&
      current.length === 0 &&
      !markerConsumedForCurrent
    ) {
      markerConsumedForCurrent = true;
      continue;
    }
    if (line.startsWith("> ")) {
      current.push(line.slice(2));
      continue;
    }
    if (line === ">") {
      current.push("");
      continue;
    }
    if (line === "" && current.length > 0 && lines[i + 1]?.startsWith("> ")) {
      flush();
      continue;
    }
    break;
  }
  flush();
  const body = lines.slice(i).join("\n").replace(/^\n+/, "");
  return { quotes, body };
}

/** Extract basename from a quote source path. */
export function quoteSourceBasename(sourcePath: string): string {
  return sourcePath.split(/[\\/]/).filter(Boolean).pop() ?? sourcePath;
}

/** Format `L10` or `L10-L20` line range label when valid positive integer line numbers exist. */
export function quoteSourceLineRangeLabel(quote: ChatQuote): string | null {
  if (!isValidLine(quote.startLine)) return null;
  const endLine =
    isValidLine(quote.endLine) && quote.endLine >= quote.startLine
      ? quote.endLine
      : quote.startLine;
  return endLine === quote.startLine ? `L${quote.startLine}` : `L${quote.startLine}-L${endLine}`;
}

/** UI display label for quote source: `basename` + optional `:Lstart-Lend`. */
export function quoteSourceDisplayLabel(quote: ChatQuote): string | null {
  if (!quote.sourcePath) return null;
  const lineLabel = quoteSourceLineRangeLabel(quote);
  return `${quoteSourceBasename(quote.sourcePath)}${lineLabel ? `:${lineLabel}` : ""}`;
}

export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloatingQuotePlacement {
  left: number;
  top: number;
  placement: "above" | "below";
}

/**
 * Compute clamped floating toolbar coordinates inside the stream container.
 * Mirrors upstream `SelectionQuoteButton.tsx:142-153,413-424`, adapting to container-relative coordinates
 * (where `left` is the clamped pill left edge assuming estimated bar width so it never clips off-screen).
 */
export function computeSelectionQuotePosition(
  selectionRect: SelectionRect | null,
  viewport: { width: number; height: number },
  estimatedBarWidth = 260,
): FloatingQuotePlacement {
  const vw = Math.max(240, viewport.width);
  const vh = Math.max(160, viewport.height);
  if (!selectionRect) {
    return {
      left: Math.max(12, Math.round((vw - estimatedBarWidth) / 2)),
      top: SELECTION_QUOTE_BUTTON_MIN_TOP_PX,
      placement: "below",
    };
  }

  const anchorCenterX = selectionRect.x + selectionRect.width / 2;
  const minCenterX = Math.min(SELECTION_QUOTE_BUTTON_MIN_X_PX, vw / 2);
  const maxCenterX = Math.max(minCenterX, vw - SELECTION_QUOTE_BUTTON_RIGHT_MARGIN_PX);
  const clampedCenterX = Math.min(Math.max(anchorCenterX, minCenterX), maxCenterX);
  const maxLeft = Math.max(8, vw - estimatedBarWidth - 8);
  const left = Math.round(Math.min(Math.max(clampedCenterX - estimatedBarWidth / 2, 8), maxLeft));

  const canPlaceAbove =
    selectionRect.y - SELECTION_QUOTE_BUTTON_GAP_PX - SELECTION_QUOTE_BUTTON_HEIGHT_ESTIMATE_PX >=
    SELECTION_QUOTE_BUTTON_MIN_TOP_PX;
  const canPlaceBelow =
    selectionRect.y +
      selectionRect.height +
      SELECTION_QUOTE_BUTTON_GAP_PX +
      SELECTION_QUOTE_BUTTON_HEIGHT_ESTIMATE_PX <=
    vh;

  const placement: "above" | "below" = canPlaceAbove ? "above" : canPlaceBelow ? "below" : "above";
  const top =
    placement === "above"
      ? Math.round(
          Math.max(
            SELECTION_QUOTE_BUTTON_MIN_TOP_PX,
            selectionRect.y - SELECTION_QUOTE_BUTTON_GAP_PX - SELECTION_QUOTE_BUTTON_HEIGHT_ESTIMATE_PX,
          ),
        )
      : Math.round(
          Math.min(
            selectionRect.y + selectionRect.height + SELECTION_QUOTE_BUTTON_GAP_PX,
            Math.max(
              SELECTION_QUOTE_BUTTON_MIN_TOP_PX,
              vh - SELECTION_QUOTE_BUTTON_HEIGHT_ESTIMATE_PX - SELECTION_QUOTE_BUTTON_GAP_PX,
            ),
          ),
        );

  return { left, top, placement };
}
