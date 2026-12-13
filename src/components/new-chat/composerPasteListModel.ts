/**
 * Pure list-continuation and paste-pipeline logic for composer editors & textareas.
 *
 * Upstream sources of truth:
 *   - `lib/composerListContinuation.ts`
 *   - `lib/composerListTextarea.ts`
 *   - `components/new-chat/ListComposerTextarea.tsx`
 *   - `components/new-chat/pastePipeline.ts`
 *   - `components/new-chat/sessionLinkPaste.ts`
 *   - `shared/visibleText.ts`
 */
import { shortSessionId } from "../chat/chatCardsModel";
import {
  DEEP_LINK_URL_PREFIXES,
  PROJECT_DEEP_LINK_RE_SOURCE,
  SESSION_DEEP_LINK_RE_SOURCE,
  findMarkdownLabelStart,
  parseProjectDeepLinkHref,
  parseSessionDeepLinkHref,
  projectDisplayName,
  unescapeMarkdownLabelBrackets,
} from "../chat/inlineChipsModel";
import type { MentionChipAttrs } from "./composerEditorNodesModel";

/** Upstream `pastePipeline.ts:39-41`: collapse thresholds for PastedTextChipNode. */
export const LONG_PASTE_LINE_THRESHOLD = 24;
export const LONG_PASTE_CHAR_THRESHOLD = 4_000;
export const LONG_PASTE_MAX_CHARS = 2_000_000;

/** Upstream `sessionLinkPaste.ts:35`: visible chip label cap. */
export const SESSION_MESSAGE_CHIP_LABEL_MAX_CHARS = 240;

/** Upstream `shared/visibleText.ts:22`: excludes whitespace, Unicode Cf (zero-width), and Cc control chars. */
const VISIBLE_PATTERN = /[^\s\p{Cf}\p{Cc}]/u;

export function hasUserVisibleText(text: unknown): boolean {
  if (typeof text !== "string" || text.length === 0) return false;
  return VISIBLE_PATTERN.test(text);
}

// ---------------------------------------------------------------------------
// List continuation & textarea adapter (upstream composerListContinuation.ts + composerListTextarea.ts)
// ---------------------------------------------------------------------------

export type ListContinuation = { action: "continue"; insert: string } | { action: "exit" };

export interface ListPrefixMatch {
  prefixLength: number;
  nextPrefix: string;
}

export interface TextareaListEdit {
  value: string;
  caret: number;
}

// Order-sensitive: checkbox must match before bullet (upstream composerListContinuation.ts:23-31).
const CHECKBOX_RE = /^(\s*)([-+*])(\s+)\[[ xX]\](\s+|$)/;
const BULLET_RE = /^(\s*)([-+*•])(\s+)/;
const ORDERED_RE = /^(\s*)(\d{1,9})([.)])(\s+)/;
const ORDERED_CJK_RE = /^(\s*)(\d{1,2})(、)(\s*)/;
const QUOTE_RE = /^(\s*)(>)(\s+)/;

/** Upstream `lib/composerListContinuation.ts:37-65`. */
export function matchListPrefix(line: string): ListPrefixMatch | null {
  let m = line.match(CHECKBOX_RE);
  if (m) {
    return {
      prefixLength: m[0].length,
      nextPrefix: `${m[1]}${m[2]}${m[3]}[ ]${m[4] || " "}`,
    };
  }
  m = line.match(BULLET_RE);
  if (m) return { prefixLength: m[0].length, nextPrefix: m[0] };
  m = line.match(ORDERED_RE);
  if (m) {
    return {
      prefixLength: m[0].length,
      nextPrefix: `${m[1]}${Number(m[2]) + 1}${m[3]}${m[4]}`,
    };
  }
  m = line.match(ORDERED_CJK_RE);
  if (m) {
    return {
      prefixLength: m[0].length,
      nextPrefix: `${m[1]}${Number(m[2]) + 1}${m[3]}${m[4]}`,
    };
  }
  m = line.match(QUOTE_RE);
  if (m) return { prefixLength: m[0].length, nextPrefix: m[0] };
  return null;
}

/** Upstream `lib/composerListContinuation.ts:76-88`. */
export function computeListContinuation(
  lineBeforeCaret: string,
  lineAfterCaret = "",
): ListContinuation | null {
  const match = matchListPrefix(lineBeforeCaret);
  if (!match) return null;
  const rest = lineBeforeCaret.slice(match.prefixLength);
  if (!hasUserVisibleText(rest) && !hasUserVisibleText(lineAfterCaret)) {
    return { action: "exit" };
  }
  return { action: "continue", insert: match.nextPrefix };
}

function lineStartOffset(value: string, caret: number): number {
  return value.lastIndexOf("\n", caret - 1) + 1;
}

/** Upstream `lib/composerListTextarea.ts:39-68`. */
export function computeTextareaContinuation(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextareaListEdit | null {
  if (selectionStart !== selectionEnd) return null;
  const caret = Math.max(0, Math.min(selectionStart, value.length));
  const lineStart = lineStartOffset(value, caret);
  const lineBeforeCaret = value.slice(lineStart, caret);
  const lineEnd = value.indexOf("\n", caret);
  const lineAfterCaret = value.slice(caret, lineEnd === -1 ? value.length : lineEnd);

  const continuation = computeListContinuation(lineBeforeCaret, lineAfterCaret);
  if (!continuation) return null;

  if (continuation.action === "exit") {
    return {
      value: value.slice(0, lineStart) + value.slice(caret),
      caret: lineStart,
    };
  }

  const insert = `\n${continuation.insert}`;
  return {
    value: value.slice(0, caret) + insert + value.slice(caret),
    caret: caret + insert.length,
  };
}

/** Upstream `lib/composerListTextarea.ts:77-97`. */
export function computeTextareaBackspace(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextareaListEdit | null {
  if (selectionStart !== selectionEnd) return null;
  const caret = Math.max(0, Math.min(selectionStart, value.length));
  const nextChar = value[caret];
  if (nextChar !== undefined && nextChar !== "\n") return null;

  const lineStart = lineStartOffset(value, caret);
  const line = value.slice(lineStart, caret);
  if (computeListContinuation(line)?.action !== "exit") return null;

  return {
    value: value.slice(0, lineStart) + value.slice(caret),
    caret: lineStart,
  };
}

/** Upstream `ListComposerTextarea.tsx:34-41`. */
export function withinMaxLength(maxLength: number | undefined, next: string): boolean {
  return maxLength === undefined || maxLength < 0 || next.length <= maxLength;
}

export function plainNewlineEdit(
  value: string,
  selStart: number,
  selEnd: number,
): TextareaListEdit {
  const s = Math.max(0, Math.min(selStart, value.length));
  const e = Math.max(s, Math.min(selEnd, value.length));
  return { value: value.slice(0, s) + "\n" + value.slice(e), caret: s + 1 };
}

// ---------------------------------------------------------------------------
// Paste pipeline (upstream pastePipeline.ts + sessionLinkPaste.ts)
// ---------------------------------------------------------------------------

/** Upstream `pastePipeline.ts:44-52`. */
export function isLongPasteText(text: string): boolean {
  if (text.length > LONG_PASTE_MAX_CHARS) return false;
  if (text.length >= LONG_PASTE_CHAR_THRESHOLD) return true;
  let lines = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10 && ++lines >= LONG_PASTE_LINE_THRESHOLD) return true;
  }
  return false;
}

/** Upstream `pastePipeline.ts:64-66`. */
export function htmlCarriesOwnChipMarkup(html: string): boolean {
  return /data-(?:mention-chip|pasted-text-chip|composer-quote|quick-start-pill)/.test(html);
}

/** Upstream `pastePipeline.ts:69-75`. */
export function countPasteLines(text: string): number {
  let lines = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

export type PastedContentSegment =
  | { kind: "text"; text: string }
  | { kind: "session"; href: string; label: string | null }
  | { kind: "project"; href: string; label: string | null }
  | { kind: "path"; path: string };

const TRAILING_PUNCT_RE = /[.,;:!?]+$/;
const PATH_CANDIDATE_RE =
  /(?:[A-Za-z]:[\\/]|\/)[^\s"'`<>|\u2000-\u206F\u3000-\u303F\uFE30-\uFE4F\uFF00-\uFFEF]+/g;

/** Upstream `pastePipeline.ts:111-122`. */
export function trimPathCandidate(raw: string): string {
  let out = raw;
  for (;;) {
    const next = out
      .replace(TRAILING_PUNCT_RE, "")
      .replace(/[)\]}]+$/, "")
      .replace(/(?::\d+){1,2}$/, "")
      .replace(/[\\/]+$/, "");
    if (next === out) return out;
    out = next;
  }
}

function normalizeWinCompare(p: string): string {
  return p.toLowerCase().replace(/\\/g, "/");
}

function isWithinWorkingDir(candidate: string, workingDir: string): boolean {
  const winLike = /^[A-Za-z]:[\\/]/.test(workingDir);
  const a = winLike ? normalizeWinCompare(candidate) : candidate;
  const b = winLike ? normalizeWinCompare(workingDir) : workingDir;
  const base = b.replace(/[\\/]+$/, "");
  if (!a.startsWith(base)) return false;
  const next = a.charAt(base.length);
  return next === "/" || next === "\\";
}

/** Upstream `pastePipeline.ts:152-155`. */
export function toWorkdirRelativePath(candidate: string, workingDir: string): string {
  const base = workingDir.replace(/[\\/]+$/, "");
  return candidate.slice(base.length + 1).replace(/\\/g, "/");
}

function textContainsDeepLink(text: string): boolean {
  const lower = text.toLowerCase();
  return DEEP_LINK_URL_PREFIXES.some((prefix) => lower.includes(prefix));
}

function segmentDeepLinks(text: string): PastedContentSegment[] | null {
  if (!textContainsDeepLink(text)) return null;
  interface Candidate {
    start: number;
    end: number;
    seg: PastedContentSegment;
  }
  const candidates: Candidate[] = [];

  const mdClose = new RegExp(
    `\\]\\((?:(${SESSION_DEEP_LINK_RE_SOURCE})|(${PROJECT_DEEP_LINK_RE_SOURCE}))\\)`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = mdClose.exec(text)) !== null) {
    const kind = m[1] !== undefined ? ("session" as const) : ("project" as const);
    const href = m[1] ?? m[2];
    const valid =
      kind === "session" ? parseSessionDeepLinkHref(href) : parseProjectDeepLinkHref(href);
    if (!valid) continue;
    const open = findMarkdownLabelStart(text, m.index);
    if (open < 0) continue;
    const raw = unescapeMarkdownLabelBrackets(text.slice(open + 1, m.index)).trim();
    candidates.push({
      start: open,
      end: m.index + m[0].length,
      seg: { kind, href, label: raw && raw !== href ? raw : null },
    });
  }

  const bareRe = new RegExp(
    `(${SESSION_DEEP_LINK_RE_SOURCE})|(${PROJECT_DEEP_LINK_RE_SOURCE})`,
    "g",
  );
  while ((m = bareRe.exec(text)) !== null) {
    const kind = m[1] !== undefined ? ("session" as const) : ("project" as const);
    const bare = m[0].replace(TRAILING_PUNCT_RE, "");
    const valid =
      kind === "session" ? parseSessionDeepLinkHref(bare) : parseProjectDeepLinkHref(bare);
    if (!valid) continue;
    candidates.push({
      start: m.index,
      end: m.index + bare.length,
      seg: { kind, href: bare, label: null },
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.start - b.start || b.end - a.end);
  const segments: PastedContentSegment[] = [];
  let cursor = 0;
  for (const c of candidates) {
    if (c.start < cursor) continue;
    if (c.start > cursor) {
      segments.push({ kind: "text", text: text.slice(cursor, c.start) });
    }
    segments.push(c.seg);
    cursor = c.end;
  }
  if (cursor < text.length) {
    segments.push({ kind: "text", text: text.slice(cursor) });
  }
  return segments;
}

function segmentPathCandidates(text: string, workingDir: string): PastedContentSegment[] | null {
  const re = new RegExp(PATH_CANDIDATE_RE.source, "g");
  const segments: PastedContentSegment[] = [];
  let cursor = 0;
  let found = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const cleaned = trimPathCandidate(m[0]);
    if (!cleaned || !isWithinWorkingDir(cleaned, workingDir)) continue;
    found = true;
    if (m.index > cursor) {
      segments.push({ kind: "text", text: text.slice(cursor, m.index) });
    }
    segments.push({ kind: "path", path: cleaned });
    cursor = m.index + cleaned.length;
    cursor += /^[\\/]+/.exec(text.slice(cursor))?.[0].length ?? 0;
    re.lastIndex = cursor;
  }
  if (!found) return null;
  if (cursor < text.length) {
    segments.push({ kind: "text", text: text.slice(cursor) });
  }
  return segments;
}

/** Upstream `pastePipeline.ts:164-191`. */
export function segmentPastedContent(
  text: string,
  options: { workingDir?: string | null } = {},
): PastedContentSegment[] | null {
  const deepLinkSegments = segmentDeepLinks(text);
  if (deepLinkSegments) return deepLinkSegments;

  const workingDir = options.workingDir?.trim() || null;
  if (!workingDir) return null;
  const winLike = /^[A-Za-z]:[\\/]/.test(workingDir);
  const normText = winLike ? text.toLowerCase().replace(/\\/g, "/") : text;
  const normDir = (winLike ? workingDir.toLowerCase().replace(/\\/g, "/") : workingDir).replace(
    /[\\/]+$/,
    "",
  );
  if (!normText.includes(normDir)) return null;

  const pathSegments = segmentPathCandidates(text, workingDir);
  if (!pathSegments) return null;
  const paths = pathSegments.filter((seg) => seg.kind === "path");
  const hasOnlySurroundingWhitespace = pathSegments.every(
    (seg) => seg.kind === "path" || (seg.kind === "text" && seg.text.trim().length === 0),
  );
  return paths.length === 1 && hasOnlySurroundingWhitespace ? pathSegments : null;
}

/** Upstream `sessionLinkPaste.ts:37-52`. */
export function summarizeSessionMessageChipLabel(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= SESSION_MESSAGE_CHIP_LABEL_MAX_CHARS) return collapsed;
  return `${collapsed.slice(0, SESSION_MESSAGE_CHIP_LABEL_MAX_CHARS - 1)}…`;
}

export function sanitizeSessionChipTitle(title: string): string {
  return title.replace(/[[\]]/g, " ").replace(/@/g, "＠").replace(/\s+/g, " ").trim();
}

/** Upstream `sessionLinkPaste.ts:55-79`. */
export function pastedSessionChipAttrs(seg: {
  href: string;
  label: string | null;
}): MentionChipAttrs {
  const target = parseSessionDeepLinkHref(seg.href);
  const sessionId = target?.sessionId ?? seg.href;
  if (target?.messageClientId) {
    return {
      kind: "session",
      label: shortSessionId(target.messageClientId),
      path: seg.href,
      titled: false,
    };
  }
  const label = seg.label ? sanitizeSessionChipTitle(seg.label) : "";
  return label
    ? { kind: "session", label, path: seg.href, titled: true }
    : { kind: "session", label: shortSessionId(sessionId), path: seg.href, titled: false };
}

export function serializeSessionChipText(attrs: MentionChipAttrs): string {
  if (parseSessionDeepLinkHref(attrs.path)?.messageClientId) return attrs.path;
  return attrs.titled && attrs.label ? `[${attrs.label}](${attrs.path})` : attrs.path;
}

/** Upstream `pastePipeline.ts` project chip attrs & serialization. */
export function pastedProjectChipAttrs(seg: {
  href: string;
  label: string | null;
}): MentionChipAttrs {
  const parsed = parseProjectDeepLinkHref(seg.href);
  const rawLabel = seg.label ? sanitizeSessionChipTitle(seg.label) : "";
  if (rawLabel) {
    return { kind: "project", label: rawLabel, path: seg.href, titled: true };
  }
  const fallback = parsed ? projectDisplayName(parsed.workingDir) : seg.href;
  return { kind: "project", label: fallback, path: seg.href, titled: false };
}

export function serializeProjectChipText(attrs: MentionChipAttrs): string {
  return attrs.titled && attrs.label ? `[${attrs.label}](${attrs.path})` : attrs.path;
}
