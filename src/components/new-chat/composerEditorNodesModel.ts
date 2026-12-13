/**
 * Pure model for M3 Batch 5 composer editor nodes & list-aware inputs:
 *   - MentionChipNode (`mentionChip`) attrs, display label, icon mapping, `@"..."` quoting
 *   - PastedTextChipNode (`pastedTextChip`) long-paste thresholds (24 lines / 4000 chars / 2M cap)
 *   - ComposerQuoteNode (`composerQuote`) ProseMirror JSON transforms & round-trip serialization
 *   - Paste transformation pipeline (own-chip guard, long paste, deep links, single workspace path)
 *   - List continuation & empty-item backspace for both RichEditor and ListComposerTextarea
 *
 * Upstream sources of truth:
 *   - `components/new-chat/MentionChipNode.tsx`
 *   - `components/new-chat/PastedTextChipNode.tsx`
 *   - `components/new-chat/ComposerQuoteNode.tsx`
 *   - `components/new-chat/ListComposerTextarea.tsx`
 *   - `components/new-chat/pastePipeline.ts`
 *   - `components/new-chat/sessionLinkPaste.ts`
 *   - `components/new-chat/composerDocState.ts`
 *   - `components/new-chat/composerContentSerialization.ts`
 *   - `lib/composerQuoteDocument.ts`
 *   - `lib/composerListContinuation.ts`
 *   - `lib/composerListTextarea.ts`
 *   - `lib/mentionRefFormat.ts`
 *   - `shared/visibleText.ts`
 */
import type { RichNodeJSON } from "nsh/base";
import type { IconName } from "../Icon";
import {
  formatQuoteForSend,
  hasExplicitQuoteMarkers,
  parseChatQuoteSegments,
  type ChatQuote,
  type ChatQuoteSegment,
} from "../chat/chatQuotesModel";
import {
  parseProjectDeepLinkHref,
  parseSessionDeepLinkHref,
  projectDisplayName,
  type AgentInputReference,
} from "../chat/inlineChipsModel";
import {
  serializeProjectChipText,
  serializeSessionChipText,
} from "./composerPasteListModel";

export * from "./composerPasteListModel";

// ---------------------------------------------------------------------------
// Constants (copied verbatim from upstream)
// ---------------------------------------------------------------------------

export const MENTION_CHIP_NODE_TYPE = "mentionChip";
export const PASTED_TEXT_CHIP_NODE_TYPE = "pastedTextChip";
export const COMPOSER_QUOTE_NODE_TYPE = "composerQuote";

/** Upstream `composerDocState.ts:13`: atomic inline chip types with no textContent projection. */
export const ATOM_CHIP_TYPES: ReadonlySet<string> = new Set([
  MENTION_CHIP_NODE_TYPE,
  PASTED_TEXT_CHIP_NODE_TYPE,
  COMPOSER_QUOTE_NODE_TYPE,
]);

// ---------------------------------------------------------------------------
// MentionChipNode & mentionRefFormat (upstream MentionChipNode.tsx + mentionRefFormat.ts)
// ---------------------------------------------------------------------------

export type MentionChipKind =
  | "file"
  | "dir"
  | "agent"
  | "slash"
  | "session"
  | "project"
  | "browser-tab"
  | "desktop-window"
  | "plugin-resource";

export interface MentionChipAttrs {
  kind: MentionChipKind;
  label: string;
  path: string;
  titled?: boolean;
  agentText?: string;
  agentTextTruncated?: boolean;
  sourceLabel?: string;
  sourceDescription?: string;
}

export interface PastedTextChipAttrs {
  text: string;
  display: string;
}

export interface ComposerQuoteAttrs {
  text: string;
  sourcePath: string | null;
  startLine: number | null;
  endLine: number | null;
}

/** Upstream `lib/mentionRefFormat.ts:18-20`. */
export function mentionRefNeedsQuoting(path: string): boolean {
  return /\s/.test(path) || path.includes('"');
}

/** Upstream `lib/mentionRefFormat.ts:27-29`. */
export function formatMentionRef(path: string): string {
  return mentionRefNeedsQuoting(path) ? `"${path.replace(/"/g, '\\"')}"` : path;
}

/** Upstream `lib/mentionRefFormat.ts:37`. */
export const MENTION_TOKEN_SPLIT = /(@"(?:\\.|[^"\\])*"|@\S+)/;

/** Upstream `lib/mentionRefFormat.ts:48-53`. */
export function parseMentionToken(token: string): { ref: string; quoted: boolean } {
  if (token.startsWith('@"') && token.endsWith('"') && token.length >= 3) {
    return { ref: token.slice(2, -1).replace(/\\"/g, '"'), quoted: true };
  }
  return { ref: token.slice(1), quoted: false };
}

/** Upstream `MentionChipNode.tsx:55-59`. */
export function mentionChipDisplayLabel(attrs: MentionChipAttrs): string {
  if (attrs.kind === "dir") return `${attrs.label}/`;
  if (attrs.kind === "slash") return `/${attrs.label}`;
  return attrs.label;
}

function fileExtensionIconName(filePath: string): IconName {
  const lower = filePath.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)$/.test(lower)) return "file-image";
  if (/\.(mp3|wav|ogg|m4a|flac|aac)$/.test(lower)) return "file-audio";
  if (/\.(mp4|mov|webm|mkv|avi)$/.test(lower)) return "file-video";
  if (/\.(zip|tar|gz|tgz|bz2|xz|7z|rar)$/.test(lower)) return "file-archive";
  if (/\.(csv|tsv|xlsx?|ods)$/.test(lower)) return "file-spreadsheet";
  if (/\.(md|txt|log|rtf|pdf|docx?)$/.test(lower)) return "file-text";
  if (/\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|java|kt|c|cc|cpp|h|hpp|cs|rb|php|sh|bash|zsh|json|yaml|yml|toml|xml|html|css|scss|sql)$/.test(lower)) {
    return "file-code";
  }
  return "file";
}

/** Maps upstream `MentionChipNode.tsx:61-75` icon semantics to our `IconName` table. */
export function mentionChipIconName(attrs: MentionChipAttrs): IconName | null {
  if (attrs.kind === "slash") return null;
  if (attrs.kind === "file") return fileExtensionIconName(attrs.path || attrs.label);
  if (attrs.kind === "dir") return "folder";
  if (attrs.kind === "agent") return "sparkles";
  if (attrs.kind === "project") return "folder-open";
  if (attrs.kind === "browser-tab") return "globe";
  if (attrs.kind === "desktop-window") return "monitor";
  if (attrs.kind === "plugin-resource") return "plug";
  return parseSessionDeepLinkHref(attrs.path)?.messageClientId
    ? "message-square-quote"
    : "corner-down-right";
}

/** Parses a positive integer line number from number or DOM-stringified attr (`ComposerQuoteNode.tsx:17-22`). */
export function parsePositiveLineAttr(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function normalizeMentionChipAttrs(raw: Record<string, unknown>): MentionChipAttrs {
  const kind = (typeof raw.kind === "string" && raw.kind ? raw.kind : "file") as MentionChipKind;
  const titled = raw.titled === true || raw.titled === "true";
  const agentTextTruncated =
    raw.agentTextTruncated === true || raw.agentTextTruncated === "true";
  return {
    kind,
    label: typeof raw.label === "string" ? raw.label : "",
    path: typeof raw.path === "string" ? raw.path : "",
    ...(titled ? { titled: true } : {}),
    ...(typeof raw.agentText === "string" && raw.agentText ? { agentText: raw.agentText } : {}),
    ...(agentTextTruncated ? { agentTextTruncated: true } : {}),
    ...(typeof raw.sourceLabel === "string" && raw.sourceLabel
      ? { sourceLabel: raw.sourceLabel }
      : {}),
    ...(typeof raw.sourceDescription === "string" && raw.sourceDescription
      ? { sourceDescription: raw.sourceDescription }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// ComposerQuoteNode ProseMirror JSON helpers (upstream lib/composerQuoteDocument.ts)
// ---------------------------------------------------------------------------

export function composerQuoteAttrsToChatQuote(attrs: ComposerQuoteAttrs): ChatQuote {
  return {
    text: attrs.text,
    ...(attrs.sourcePath ? { sourcePath: attrs.sourcePath } : {}),
    ...(typeof attrs.startLine === "number" ? { startLine: attrs.startLine } : {}),
    ...(typeof attrs.endLine === "number" ? { endLine: attrs.endLine } : {}),
  };
}

export function chatQuoteToComposerQuoteNode(quote: ChatQuote): RichNodeJSON {
  return {
    type: COMPOSER_QUOTE_NODE_TYPE,
    attrs: {
      text: quote.text,
      sourcePath: quote.sourcePath ?? null,
      startLine: typeof quote.startLine === "number" ? quote.startLine : null,
      endLine: typeof quote.endLine === "number" ? quote.endLine : null,
    },
  };
}

function paragraphJson(content: RichNodeJSON[] = []): RichNodeJSON {
  return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
}

function isPureLineBreakText(text: string): boolean {
  if (!text) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) !== 10) return false;
  }
  return true;
}

function appendQuoteToLastListParagraph(node: RichNodeJSON, quote: ChatQuote): RichNodeJSON | null {
  if (node.type === "paragraph") {
    return paragraphJson([...(node.content ?? []), chatQuoteToComposerQuoteNode(quote)]);
  }
  if (node.type !== "bulletList" && node.type !== "orderedList" && node.type !== "listItem") {
    return null;
  }
  const children = node.content ?? [];
  const lastChild = children[children.length - 1];
  if (!lastChild) {
    if (node.type !== "listItem") return null;
    return { ...node, content: [paragraphJson([chatQuoteToComposerQuoteNode(quote)])] };
  }
  const updatedLastChild = appendQuoteToLastListParagraph(lastChild, quote);
  if (!updatedLastChild) return null;
  return {
    ...node,
    content: [...children.slice(0, -1), updatedLastChild],
  };
}

/** Upstream `lib/composerQuoteDocument.ts:149-168`: append inline quote chip to final paragraph/list item. */
export function appendQuoteToComposerDocJson(
  document: RichNodeJSON | null | undefined,
  quote: ChatQuote,
): RichNodeJSON {
  const source =
    document?.type === "doc" && Array.isArray(document.content) ? [...document.content] : [];
  const last = source[source.length - 1];
  if (last?.type === "paragraph") {
    source[source.length - 1] = paragraphJson([
      ...(last.content ?? []),
      chatQuoteToComposerQuoteNode(quote),
    ]);
  } else if (last) {
    const updated = appendQuoteToLastListParagraph(last, quote);
    if (updated) {
      source[source.length - 1] = updated;
    } else {
      source.push(paragraphJson([chatQuoteToComposerQuoteNode(quote)]));
    }
  } else {
    source.push(paragraphJson([chatQuoteToComposerQuoteNode(quote)]));
  }
  return { type: "doc", content: source };
}

/** Upstream `lib/composerQuoteDocument.ts:193-250`: restore parsed quote segments into inline doc JSON. */
export function quoteSegmentsToComposerDocJson(
  segments: readonly ChatQuoteSegment[],
): RichNodeJSON {
  const blocks: RichNodeJSON[] = [];
  let inlineContent: RichNodeJSON[] = [];
  let hasContent = false;

  const flushParagraph = () => {
    blocks.push(paragraphJson(inlineContent));
    inlineContent = [];
  };

  for (const seg of segments) {
    if (seg.kind === "quote") {
      inlineContent.push(chatQuoteToComposerQuoteNode(seg.quote));
      hasContent = true;
      continue;
    }
    if (!seg.text) continue;
    hasContent = true;
    if (isPureLineBreakText(seg.text)) {
      for (let i = 0; i < seg.text.length; i += 1) {
        inlineContent.push({ type: "hardBreak" });
      }
      continue;
    }
    const lines = seg.text.split("\n");
    lines.forEach((line, idx) => {
      if (idx > 0) {
        flushParagraph();
      }
      if (line) {
        inlineContent.push({ type: "text", text: line });
      }
    });
  }

  if (!hasContent) return { type: "doc", content: [paragraphJson()] };
  if (inlineContent.length > 0 || blocks.length === 0) {
    flushParagraph();
  }
  return { type: "doc", content: blocks };
}

/** Converts external plain-text (or quote-encoded) draft string into valid ProseMirror RichNodeJSON. */
export function plainTextToComposerDocJson(text: string): RichNodeJSON {
  if (!text) return { type: "doc", content: [paragraphJson()] };
  if (hasExplicitQuoteMarkers(text)) {
    return quoteSegmentsToComposerDocJson(parseChatQuoteSegments(text));
  }
  const lines = text.split("\n");
  return {
    type: "doc",
    content: lines.map((line) => (line ? paragraphJson([{ type: "text", text: line }]) : paragraphJson())),
  };
}

// ---------------------------------------------------------------------------
// Document state & wire serialization (upstream composerDocState.ts + composerContentSerialization.ts)
// ---------------------------------------------------------------------------

function walkDocJson(node: RichNodeJSON | null | undefined, visit: (n: RichNodeJSON) => boolean | void): void {
  if (!node) return;
  if (visit(node) === false) return;
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      walkDocJson(child, visit);
    }
  }
}

/** Upstream `composerDocState.ts:16-24`. */
export function docJsonContainsAtomChip(doc: RichNodeJSON | null | undefined): boolean {
  let found = false;
  walkDocJson(doc, (n) => {
    if (found) return false;
    if (ATOM_CHIP_TYPES.has(n.type)) {
      found = true;
      return false;
    }
  });
  return found;
}

/** Upstream `composerDocState.ts:27-37`. */
export function docJsonContainsStructuredList(doc: RichNodeJSON | null | undefined): boolean {
  let found = false;
  walkDocJson(doc, (n) => {
    if (found) return false;
    if (n.type === "bulletList" || n.type === "orderedList") {
      found = true;
      return false;
    }
  });
  return found;
}

export function extractDocJsonPlainText(doc: RichNodeJSON | null | undefined): string {
  if (!doc) return "";
  const lines: string[] = [];
  const collectBlock = (block: RichNodeJSON): void => {
    if (block.type === "paragraph") {
      let line = "";
      for (const child of block.content ?? []) {
        if (child.type === "text" && typeof child.text === "string") {
          line += child.text;
        } else if (child.type === "hardBreak") {
          line += "\n";
        }
      }
      lines.push(line);
      return;
    }
    for (const child of block.content ?? []) {
      collectBlock(child);
    }
  };
  for (const child of doc.content ?? []) {
    collectBlock(child);
  }
  return lines.join("\n");
}

/** Upstream `composerDocState.ts:40-46`. */
export function composerDocJsonIsEmpty(doc: RichNodeJSON | null | undefined): boolean {
  return (
    !docJsonContainsAtomChip(doc) &&
    !docJsonContainsStructuredList(doc) &&
    extractDocJsonPlainText(doc).trim().length === 0
  );
}

export interface SerializedComposerMention {
  type: "file" | "dir" | "agent";
  name: string;
  path: string;
}

export interface SerializedComposerDoc {
  text: string;
  mentions: SerializedComposerMention[];
  hasQuotes: boolean;
  agentReferences: AgentInputReference[];
}

interface SerializedBlock {
  kind: "text" | "quote";
  text: string;
  agentReferences?: AgentInputReference[];
}

function serializeBlocksWithRanges(blocks: readonly SerializedBlock[]): {
  text: string;
  agentReferences: AgentInputReference[];
} {
  let serialized = "";
  const agentReferences: AgentInputReference[] = [];
  let previousKind: SerializedBlock["kind"] | null = null;
  let suppressNextSeparator = false;

  blocks.forEach((block, index) => {
    const previous = blocks[index - 1];
    const next = blocks[index + 1];
    // Upstream `lib/composerQuoteDocument.ts:280-290`: pure newline island between two quotes
    // shares a single structural blank-line boundary instead of inflating blank lines on both sides.
    const pureLineBreakIsland =
      block.kind === "text" &&
      isPureLineBreakText(block.text) &&
      previous?.kind === "quote" &&
      next?.kind === "quote";
    if (pureLineBreakIsland) {
      serialized += `\n\n${block.text}`;
      suppressNextSeparator = true;
      previousKind = block.kind;
      return;
    }

    const separator =
      previousKind === null || suppressNextSeparator
        ? ""
        : previousKind === "quote" || block.kind === "quote"
          ? "\n\n"
          : "\n";
    serialized += separator;
    const blockStart = serialized.length;
    serialized += block.text;
    for (const ref of block.agentReferences ?? []) {
      agentReferences.push({
        ...ref,
        start: blockStart + ref.start,
        end: blockStart + ref.end,
      });
    }
    suppressNextSeparator = false;
    previousKind = block.kind;
  });

  return { text: serialized, agentReferences };
}

/**
 * Serializes a RichEditor ProseMirror JSON document into wire text, mentions, and quote metadata
 * matching upstream `composerContentSerialization.ts:99-365` and `lib/composerQuoteDocument.ts:261-345`.
 */
export function serializeComposerDocJson(doc: RichNodeJSON | null | undefined): SerializedComposerDoc {
  if (!doc || !Array.isArray(doc.content)) {
    return { text: "", mentions: [], hasQuotes: false, agentReferences: [] };
  }

  const blocks: SerializedBlock[] = [];
  const mentions: SerializedComposerMention[] = [];
  const seenMentions = new Set<string>();
  let hasQuotes = false;

  const recordMention = (attrs: MentionChipAttrs) => {
    if (attrs.kind !== "file" && attrs.kind !== "dir" && attrs.kind !== "agent") return;
    const key = `${attrs.kind}:${attrs.path}`;
    if (seenMentions.has(key)) return;
    seenMentions.add(key);
    mentions.push({ type: attrs.kind, name: attrs.label, path: attrs.path });
  };

  const serializeParagraphNode = (para: RichNodeJSON, prefix = "") => {
    let buffer = prefix;
    let bufferAgentReferences: AgentInputReference[] = [];
    let emittedAny = false;

    const flushText = (force = false) => {
      if (!force && !buffer) return;
      blocks.push({
        kind: "text",
        text: buffer,
        ...(bufferAgentReferences.length > 0 ? { agentReferences: bufferAgentReferences } : {}),
      });
      buffer = "";
      bufferAgentReferences = [];
      emittedAny = true;
    };

    const children = para.content ?? [];
    for (let idx = 0; idx < children.length; idx += 1) {
      const child = children[idx];
      if (child.type === COMPOSER_QUOTE_NODE_TYPE) {
        hasQuotes = true;
        const raw = (child.attrs ?? {}) as Record<string, unknown>;
        const quote = composerQuoteAttrsToChatQuote({
          text: typeof raw.text === "string" ? raw.text : "",
          sourcePath: typeof raw.sourcePath === "string" && raw.sourcePath ? raw.sourcePath : null,
          startLine: parsePositiveLineAttr(raw.startLine),
          endLine: parsePositiveLineAttr(raw.endLine),
        });
        const quoteWire = formatQuoteForSend(quote);
        if (prefix) {
          buffer += (buffer ? "\n" : "") + quoteWire;
        } else {
          flushText();
          blocks.push({ kind: "quote", text: quoteWire });
          emittedAny = true;
        }
        continue;
      }

      if (child.type === MENTION_CHIP_NODE_TYPE) {
        const attrs = normalizeMentionChipAttrs((child.attrs ?? {}) as Record<string, unknown>);
        recordMention(attrs);
        if (attrs.kind === "slash") {
          // Upstream `composerContentSerialization.ts:232-234`: always emit trailing space after `/cmd`.
          buffer += `/${attrs.path} `;
        } else if (attrs.kind === "session") {
          const wire = serializeSessionChipText(attrs);
          const start = buffer.length;
          buffer += wire;
          const target = parseSessionDeepLinkHref(attrs.path);
          if (target?.messageClientId) {
            bufferAgentReferences.push({
              kind: "message",
              start,
              end: buffer.length,
              href: attrs.path,
              sessionId: target.sessionId,
              messageClientId: target.messageClientId,
              ...(attrs.agentText ? { text: attrs.agentText } : {}),
              ...(attrs.agentTextTruncated ? { truncated: true } : {}),
            });
          } else if (target) {
            bufferAgentReferences.push({
              kind: "session",
              start,
              end: buffer.length,
              href: attrs.path,
              sessionId: target.sessionId,
              ...(attrs.titled && attrs.label ? { title: attrs.label } : {}),
            });
          }
        } else if (attrs.kind === "project") {
          const wire = serializeProjectChipText(attrs);
          const start = buffer.length;
          buffer += wire;
          const target = parseProjectDeepLinkHref(attrs.path);
          if (target) {
            bufferAgentReferences.push({
              kind: "project",
              start,
              end: buffer.length,
              href: attrs.path,
              name: attrs.label || projectDisplayName(target.workingDir),
              workingDir: target.workingDir,
            });
          }
        } else if (
          attrs.kind === "browser-tab" ||
          attrs.kind === "desktop-window" ||
          attrs.kind === "plugin-resource"
        ) {
          const fallbackLabel =
            attrs.kind === "browser-tab"
              ? "Browser tab"
              : attrs.kind === "desktop-window"
                ? "Desktop window"
                : "Plugin resource";
          const safeLabel = attrs.label
            .replace(/\s+/g, " ")
            .trim()
            .replace(/([[\]\\])/g, "\\$1");
          buffer += `[${safeLabel || fallbackLabel}](${attrs.path})`;
        } else if (attrs.kind === "dir") {
          // Upstream `composerContentSerialization.ts:349-351`: dir chips serialize with trailing `/`.
          const cleanDir = attrs.path.replace(/\/+$/, "");
          buffer += `@${formatMentionRef(`${cleanDir}/`)}`;
        } else if (attrs.kind === "agent") {
          // Upstream `composerContentSerialization.ts:353-358`: strip `.md` on bare agent filenames.
          const p = attrs.path;
          buffer += p.includes("/")
            ? `@${formatMentionRef(p)}`
            : `@${formatMentionRef(p.replace(/\.md$/, ""))}`;
        } else {
          buffer += `@${formatMentionRef(attrs.path)}`;
        }
        continue;
      }

      if (child.type === PASTED_TEXT_CHIP_NODE_TYPE) {
        const raw = (child.attrs ?? {}) as Record<string, unknown>;
        buffer += typeof raw.text === "string" ? raw.text : "";
        continue;
      }

      if (child.type === "hardBreak") {
        buffer += "\n";
        continue;
      }

      if (child.type === "text" && typeof child.text === "string") {
        buffer += child.text;
      }
    }

    if (buffer || !emittedAny) {
      flushText(true);
    }
  };

  const serializeListNode = (listNode: RichNodeJSON, depth: number) => {
    const indent = "  ".repeat(depth);
    const isOrdered = listNode.type === "orderedList";
    const startNum =
      typeof listNode.attrs?.start === "number" && Number.isFinite(listNode.attrs.start)
        ? listNode.attrs.start
        : 1;
    (listNode.content ?? []).forEach((item, idx) => {
      if (item.type !== "listItem") return;
      const marker = isOrdered ? `${indent}${startNum + idx}. ` : `${indent}- `;
      let usedMarker = false;
      for (const itemChild of item.content ?? []) {
        if (itemChild.type === "paragraph") {
          serializeParagraphNode(itemChild, usedMarker ? `${indent}  ` : marker);
          usedMarker = true;
        } else if (itemChild.type === "bulletList" || itemChild.type === "orderedList") {
          serializeListNode(itemChild, depth + 1);
        }
      }
      if (!usedMarker) {
        blocks.push({ kind: "text", text: marker });
      }
    });
  };

  for (const top of doc.content) {
    if (top.type === "paragraph") {
      serializeParagraphNode(top);
    } else if (top.type === "bulletList" || top.type === "orderedList") {
      serializeListNode(top, 0);
    }
  }

  const { text, agentReferences } = serializeBlocksWithRanges(blocks);
  return {
    text,
    mentions,
    hasQuotes,
    agentReferences,
  };
}

/** Converts plain text with `\n` into ProseMirror inline nodes (`text` + `hardBreak`). */
export function buildPlainTextInlineNodes(text: string): RichNodeJSON[] {
  const nodes: RichNodeJSON[] = [];
  const lines = text.split("\n");
  lines.forEach((line, idx) => {
    if (idx > 0) nodes.push({ type: "hardBreak" });
    if (line) nodes.push({ type: "text", text: line });
  });
  return nodes;
}

export interface BlockCaretLineScan {
  lineBeforeCaret: string;
  lineAfterCaret: string;
  /** Offset of the current hardBreak-delimited line inside the parent block's content. */
  lineStartOffset: number;
  /** Absolute document position of the start of the current line. */
  lineStartAbsPos: number;
  /** True when the caret is at the end of the line (end of block or immediately before a hardBreak). */
  atLineEnd: boolean;
}

/**
 * Pure mirror of upstream `lib/composerListContinuation.ts:95-130` (`scanCaretLine`):
 * scans a paragraph block's inline JSON children around `parentOffset` to locate the
 * hardBreak-delimited line before/after the caret (atomic inline nodes represented as `\uFFFC`).
 */
export function scanBlockCaretLine(
  blockNode: RichNodeJSON | null | undefined,
  parentOffset: number,
  blockContentStartPos: number,
): BlockCaretLineScan {
  let lineBeforeCaret = "";
  let lineAfterCaret = "";
  let lineStartOffset = 0;
  let offset = 0;
  let afterStopped = false;
  let atLineEnd = true;

  for (const child of blockNode?.content ?? []) {
    const isText = child.type === "text";
    const text = isText && typeof child.text === "string" ? child.text : "";
    const size = isText ? text.length : 1;
    const childEnd = offset + size;

    if (childEnd <= parentOffset) {
      if (child.type === "hardBreak") {
        lineBeforeCaret = "";
        lineStartOffset = childEnd;
      } else if (isText) {
        lineBeforeCaret += text;
      } else {
        lineBeforeCaret += "\uFFFC";
      }
    } else if (offset < parentOffset && parentOffset < childEnd && isText) {
      const split = parentOffset - offset;
      lineBeforeCaret += text.slice(0, split);
      const rest = text.slice(split);
      if (rest.length > 0) {
        atLineEnd = false;
        if (!afterStopped) lineAfterCaret += rest;
      }
    } else if (!afterStopped) {
      if (child.type === "hardBreak") {
        afterStopped = true;
      } else {
        atLineEnd = false;
        lineAfterCaret += isText ? text : "\uFFFC";
      }
    }

    offset = childEnd;
  }

  return {
    lineBeforeCaret,
    lineAfterCaret,
    lineStartOffset,
    lineStartAbsPos: blockContentStartPos + lineStartOffset,
    atLineEnd,
  };
}

/**
 * Extracts active slash (`/cmd`) or mention (`@query`) trigger state from the current RichEditor doc,
 * ignoring atomic chips so typing `@query` after an existing chip still triggers `@` search.
 */
export function detectComposerTriggers(doc: RichNodeJSON | null | undefined): {
  slashOpen: boolean;
  slashQuery: string;
  mentionOpen: boolean;
  mentionQuery: string;
} {
  if (!doc || !Array.isArray(doc.content) || doc.content.length === 0) {
    return { slashOpen: false, slashQuery: "", mentionOpen: false, mentionQuery: "" };
  }
  const plain = extractDocJsonPlainText(doc);
  const trimmedStart = plain.trimStart();
  const hasChip = docJsonContainsAtomChip(doc);
  const slashMatch = !hasChip && trimmedStart.startsWith("/") && !trimmedStart.includes(" ") && !trimmedStart.includes("\n")
    ? trimmedStart.match(/^\/([^\s]*)$/)
    : null;

  // Check trailing text node of last paragraph for `@query`
  const lastBlock = doc.content[doc.content.length - 1];
  let trailingText = "";
  if (lastBlock?.type === "paragraph" && Array.isArray(lastBlock.content)) {
    const lastInline = lastBlock.content[lastBlock.content.length - 1];
    if (lastInline?.type === "text" && typeof lastInline.text === "string") {
      trailingText = lastInline.text;
    }
  }
  const mentionMatch = trailingText.match(/(?:^|\s)@([^\s@]*)$/);

  return {
    slashOpen: Boolean(slashMatch),
    slashQuery: slashMatch?.[1] ?? "",
    mentionOpen: Boolean(mentionMatch),
    mentionQuery: mentionMatch?.[1] ?? "",
  };
}

/**
 * Removes trailing `@query` or leading `/query` text from a doc JSON and appends a MentionChipNode
 * with proper surrounding whitespace (mirroring upstream `mentionChipInsertion.ts:45-52`).
 */
export function insertMentionChipInDocJson(
  doc: RichNodeJSON | null | undefined,
  attrs: MentionChipAttrs,
  replaceTrigger?: "@" | "/",
): RichNodeJSON {
  const base: RichNodeJSON =
    doc?.type === "doc" && Array.isArray(doc.content) && doc.content.length > 0
      ? (JSON.parse(JSON.stringify(doc)) as RichNodeJSON)
      : { type: "doc", content: [paragraphJson()] };

  const blocks = base.content ?? [paragraphJson()];
  let targetPara = blocks[blocks.length - 1];
  if (targetPara.type !== "paragraph") {
    targetPara = paragraphJson();
    blocks.push(targetPara);
  }
  const inlines = [...(targetPara.content ?? [])];

  if (replaceTrigger === "@") {
    const last = inlines[inlines.length - 1];
    if (last?.type === "text" && typeof last.text === "string") {
      const cleaned = last.text.replace(/@[^\s@]*$/, "");
      if (cleaned) {
        inlines[inlines.length - 1] = { ...last, text: cleaned };
      } else {
        inlines.pop();
      }
    }
  } else if (replaceTrigger === "/") {
    const first = inlines[0];
    if (first?.type === "text" && typeof first.text === "string") {
      const cleaned = first.text.replace(/^\s*\/[^\s]*\s*/, "");
      if (cleaned) {
        inlines[0] = { ...first, text: cleaned };
      } else {
        inlines.shift();
      }
    }
  }

  const chipNode: RichNodeJSON = {
    type: MENTION_CHIP_NODE_TYPE,
    attrs: { ...attrs },
  };

  if (replaceTrigger === "/") {
    // `serializeComposerDocJson` emits `/${attrs.path} ` (upstream composerContentSerialization.ts:232-234),
    // so avoid inserting an extra trailing space text node right after a slash chip.
    inlines.unshift(chipNode);
  } else {
    const prev = inlines[inlines.length - 1];
    const needsLeadingSpace =
      prev?.type === "text" && typeof prev.text === "string" && prev.text.length > 0 && !/\s$/.test(prev.text);
    if (needsLeadingSpace) {
      inlines.push({ type: "text", text: " " });
    }
    inlines.push(chipNode, { type: "text", text: " " });
  }

  blocks[blocks.length - 1] = paragraphJson(inlines);
  return { type: "doc", content: blocks };
}
