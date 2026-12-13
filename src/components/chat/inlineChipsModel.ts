/**
 * Pure models & parsers for M2 Batch 6b inline chips & user message links:
 * - `deepLinkSchemes` + `deepLink.ts` (`beatrice://`, `cindy://`, `xdt-maker://`)
 * - `SessionLinkChip` (240-char message label compaction, session/message anchor parsing)
 * - `ProjectLinkChip` (`projectDisplayName`, strict RFC 3986 encoding)
 * - `SettingsLinkChip` (`beatrice://settings/<tab>` & `/settings?tab=...`)
 * - `SentAgentReferenceChip` (`AgentInputReference` union + `sentAgentReferenceDisplayLabel`)
 * - `UserMessageUrlLink` & `UserMessageImageLink` (`findLinkifyMatches` + prose/markdown boundary clipping)
 *
 * Upstream sources (read-only reference):
 * - apps/desktop/src/shared/deepLinkSchemes.ts
 * - apps/desktop/src/renderer/lib/deepLink.ts
 * - apps/desktop/src/renderer/components/chat/userMessageLinkify.ts
 * - apps/desktop/src/renderer/components/chat/SessionLinkChip.tsx
 * - apps/desktop/src/renderer/components/chat/ProjectLinkChip.tsx
 * - apps/desktop/src/renderer/components/chat/SettingsLinkChip.tsx
 * - apps/desktop/src/renderer/components/chat/SentAgentReferenceChip.tsx
 * - packages/maker-shared/src/agentInputProjection.ts
 */

import { findAutolinkProseBoundary } from "./errorRedactionModel";

// ---------------------------------------------------------------------------
// 1. Deep Link Schemes (upstream shared/deepLinkSchemes.ts)
// ---------------------------------------------------------------------------

export const DEEP_LINK_PRIMARY_SCHEME = "beatrice";
export const DEEP_LINK_SCHEMES: readonly string[] = ["beatrice", "cindy", "xdt-maker"];
export const DEEP_LINK_URL_PREFIX = `${DEEP_LINK_PRIMARY_SCHEME}://`;
export const DEEP_LINK_URL_PREFIXES: readonly string[] = DEEP_LINK_SCHEMES.map(
  (scheme) => `${scheme}://`,
);
export const DEEP_LINK_SCHEME_RE_GROUP = `(?:${DEEP_LINK_SCHEMES.join("|")})`;

/** Upstream `SessionLinkChip.tsx:42` & `SentAgentReferenceChip.tsx:12`. */
export const MESSAGE_LINK_LABEL_MAX = 240;

export function matchDeepLinkPrefix(url: string): string | null {
  if (typeof url !== "string") return null;
  for (const prefix of DEEP_LINK_URL_PREFIXES) {
    if (url.startsWith(prefix)) return prefix;
  }
  return null;
}

export function stripDeepLinkPathPrefix(url: string, pathPrefix: string): string | null {
  const schemePrefix = matchDeepLinkPrefix(url);
  if (schemePrefix === null) return null;
  const rest = url.slice(schemePrefix.length);
  return rest.startsWith(pathPrefix) ? rest.slice(pathPrefix.length) : null;
}

export function strictEncodeURIComponent(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function buildSessionDeepLink(sessionId: string): string {
  return `${DEEP_LINK_URL_PREFIX}session/${encodeURIComponent(sessionId)}`;
}

export function buildSessionMessageDeepLink(sessionId: string, messageClientId: string): string {
  return `${DEEP_LINK_URL_PREFIX}session/${encodeURIComponent(sessionId)}?message=${encodeURIComponent(messageClientId)}`;
}

export function buildProjectDeepLink(workingDir: string): string {
  return `${DEEP_LINK_URL_PREFIX}project/${strictEncodeURIComponent(workingDir)}`;
}

export function buildSettingsDeepLink(tab: string): string {
  return `${DEEP_LINK_URL_PREFIX}settings/${encodeURIComponent(tab)}`;
}

// ---------------------------------------------------------------------------
// 2. Deep Link Parsers (upstream renderer/lib/deepLink.ts)
// ---------------------------------------------------------------------------

export interface SessionDeepLinkTarget {
  sessionId: string;
  messageClientId: string | null;
}

export function parseSessionDeepLinkHref(href: string): SessionDeepLinkTarget | null {
  const rest = stripDeepLinkPathPrefix(href, "session/");
  if (rest === null) return null;
  const hashIdx = rest.indexOf("#");
  const noHash = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest;
  const queryIdx = noHash.indexOf("?");
  const rawId = (queryIdx >= 0 ? noHash.slice(0, queryIdx) : noHash).replace(/\/+$/, "");
  if (!rawId) return null;
  let sessionId: string;
  try {
    sessionId = decodeURIComponent(rawId);
  } catch {
    return null;
  }
  if (!sessionId) return null;
  let messageClientId: string | null = null;
  if (queryIdx >= 0) {
    const query = noHash.slice(queryIdx + 1);
    for (const pair of query.split("&")) {
      const eqIdx = pair.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = pair.slice(0, eqIdx);
      if (key !== "message" || messageClientId !== null) continue;
      const rawValue = pair.slice(eqIdx + 1);
      if (!rawValue) continue;
      try {
        const decoded = decodeURIComponent(rawValue);
        if (decoded) messageClientId = decoded;
      } catch {
        // Malformed parameter value: preserve session target without message anchor.
      }
    }
  }
  return { sessionId, messageClientId };
}

export function parseProjectDeepLinkHref(href: string): { workingDir: string } | null {
  const rest = stripDeepLinkPathPrefix(href, "project/");
  if (rest === null) return null;
  const hashIdx = rest.indexOf("#");
  const noHash = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest;
  const queryIdx = noHash.indexOf("?");
  const raw = (queryIdx >= 0 ? noHash.slice(0, queryIdx) : noHash).replace(/\/+$/, "");
  if (!raw) return null;
  let workingDir: string;
  try {
    workingDir = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return workingDir ? { workingDir } : null;
}

function safeDecodeURIComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function parseSettingsDeepLinkHref(href: string): { tab: string; section?: string } | null {
  const hashIdx = href.indexOf("#");
  const withoutHash = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  const fromSettingsLink = stripDeepLinkPathPrefix(withoutHash, "settings-link/");
  const fromScheme =
    fromSettingsLink !== null
      ? fromSettingsLink
      : stripDeepLinkPathPrefix(withoutHash, "settings/") ??
        (stripDeepLinkPathPrefix(withoutHash, "settings?") !== null
          ? `?${stripDeepLinkPathPrefix(withoutHash, "settings?")}`
          : stripDeepLinkPathPrefix(withoutHash, "settings") === ""
            ? ""
            : null);
  if (fromScheme !== null) {
    const clean = fromScheme.replace(/^\/+/, "");
    const qIdx = clean.indexOf("?");
    const pathPart = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
    const query = qIdx >= 0 ? clean.slice(qIdx + 1) : "";
    let tab = "";
    if (pathPart) {
      const seg = safeDecodeURIComponent(pathPart.split("/")[0] ?? "");
      if (seg === null) return null;
      tab = seg;
    }
    let section: string | undefined;
    if (query) {
      for (const pair of query.split("&")) {
        const eqIdx = pair.indexOf("=");
        if (eqIdx <= 0) continue;
        const k = pair.slice(0, eqIdx);
        const v = pair.slice(eqIdx + 1);
        if (k === "tab" && v && !tab) {
          const decoded = safeDecodeURIComponent(v);
          if (decoded === null) return null;
          tab = decoded;
        }
        if (k === "section" && v) {
          const decoded = safeDecodeURIComponent(v);
          if (decoded !== null) section = decoded;
        }
      }
    }
    return { tab: tab || "builtin-tools", section };
  }
  if (/^\/settings(?:$|[/?])/.test(withoutHash)) {
    const qIdx = withoutHash.indexOf("?");
    const query = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : "";
    let tab = "builtin-tools";
    let section: string | undefined;
    if (query) {
      for (const pair of query.split("&")) {
        const eqIdx = pair.indexOf("=");
        if (eqIdx <= 0) continue;
        const k = pair.slice(0, eqIdx);
        const v = pair.slice(eqIdx + 1);
        if (k === "tab" && v) {
          const decoded = safeDecodeURIComponent(v);
          if (decoded === null) return null;
          tab = decoded;
        }
        if (k === "section" && v) {
          const decoded = safeDecodeURIComponent(v);
          if (decoded !== null) section = decoded;
        }
      }
    }
    return { tab, section };
  }
  return null;
}

/** Upstream `deepLink.ts:231-236`: returns trailing directory segment for POSIX/Windows/AWB URIs. */
export function projectDisplayName(workingDir: string): string {
  const trimmed = workingDir.replace(/[\\/]+$/, "");
  const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  const base = idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
  return base || workingDir;
}

export function compactMessageLinkLabel(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= MESSAGE_LINK_LABEL_MAX) return compact;
  return `${compact.slice(0, MESSAGE_LINK_LABEL_MAX - 1)}…`;
}

// ---------------------------------------------------------------------------
// 3. SentAgentReferenceChip types & display projection
// ---------------------------------------------------------------------------

interface AgentInputReferenceBase {
  start: number;
  end: number;
  href: string;
}

export type AgentInputReference =
  | (AgentInputReferenceBase & {
      kind: "message";
      sessionId: string;
      messageClientId: string;
      text?: string;
      truncated?: boolean;
    })
  | (AgentInputReferenceBase & {
      kind: "session";
      sessionId: string;
      title?: string;
    })
  | (AgentInputReferenceBase & {
      kind: "project";
      name: string;
      workingDir: string;
    })
  | (AgentInputReferenceBase & {
      kind: "browser-tab";
      tabId: string;
      title?: string;
      url: string;
    })
  | (AgentInputReferenceBase & {
      kind: "desktop-window";
      windowId: number;
      pid: number;
      appName: string;
      title?: string;
    })
  | (AgentInputReferenceBase & {
      kind: "plugin-resource";
      tool: string;
      resourceId: string;
      pluginName: string;
      label: string;
      description?: string;
    });

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function sentAgentReferenceDisplayLabel(
  reference: AgentInputReference,
  fallbacks: { messageFallback: string; sessionFallback: string },
): string {
  if (reference.kind === "message") {
    const text = oneLine(reference.text ?? "") || fallbacks.messageFallback;
    return text.length <= MESSAGE_LINK_LABEL_MAX
      ? text
      : `${text.slice(0, MESSAGE_LINK_LABEL_MAX - 1)}…`;
  }
  if (reference.kind === "session") {
    return oneLine(reference.title ?? "") || fallbacks.sessionFallback;
  }
  if (reference.kind === "project") return oneLine(reference.name) || reference.workingDir;
  if (reference.kind === "browser-tab") return oneLine(reference.title ?? "") || reference.url;
  if (reference.kind === "desktop-window") {
    return oneLine(reference.title ?? "") || oneLine(reference.appName);
  }
  return oneLine(reference.label) || reference.resourceId;
}

// ---------------------------------------------------------------------------
// 4. UserMessage Linkify Scanner (upstream userMessageLinkify.ts)
// ---------------------------------------------------------------------------

export const SESSION_DEEP_LINK_RE_SOURCE = `${DEEP_LINK_SCHEME_RE_GROUP}:\\/\\/session\\/[A-Za-z0-9%~_-]+(?:\\?[A-Za-z0-9%&=~._-]*)?`;
export const PROJECT_DEEP_LINK_RE_SOURCE = `${DEEP_LINK_SCHEME_RE_GROUP}:\\/\\/project\\/[A-Za-z0-9%~._!*-]+(?![A-Za-z0-9%~._!*('-])`;
export const SETTINGS_DEEP_LINK_RE_SOURCE = `${DEEP_LINK_SCHEME_RE_GROUP}:\\/\\/settings(?:-link)?(?:\\/[A-Za-z0-9._-]+)?(?:\\?[A-Za-z0-9%&=~._-]*)?`;

const BARE_HTTP_URL_RE_SOURCE = "https?:\\/\\/[^\\s<>\"`]+";
const IMG_PATH_RE_SOURCE =
  "([A-Za-z]:[\\\\/][^\\s<>\"']*?\\.(?:png|jpe?g|gif|webp|svg|bmp|ico)|\\/[^\\s<>\"']*?\\.(?:png|jpe?g|gif|webp|svg|bmp|ico))";

function isMarkdownEscaped(text: string, idx: number): boolean {
  let backslashes = 0;
  for (let i = idx - 1; i >= 0 && text.charCodeAt(i) === 92; i -= 1) backslashes += 1;
  return backslashes % 2 === 1;
}

/** Upstream `deepLink.ts:126-141`: balanced CommonMark `[label](href)` backward bracket scan. */
export function findMarkdownLabelStart(text: string, closeBracketIdx: number): number {
  if (isMarkdownEscaped(text, closeBracketIdx)) return -1;
  let depth = 1;
  for (let i = closeBracketIdx - 1; i >= 0; i -= 1) {
    const ch = text.charCodeAt(i);
    if (ch === 10) return -1;
    if (ch !== 93 && ch !== 91) continue;
    if (isMarkdownEscaped(text, i)) continue;
    if (ch === 93) depth += 1;
    else {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function unescapeMarkdownLabelBrackets(label: string): string {
  return label.replace(/\\([[\]])/g, "$1");
}

function detectMarkdownWrapOpener(prefix: string): string | null {
  for (const marker of ["**", "__", "~~", "*", "_", "~"]) {
    if (!prefix.endsWith(marker)) continue;
    const beforeIdx = prefix.length - marker.length - 1;
    if (beforeIdx < 0) return marker;
    const beforeCh = prefix[beforeIdx];
    if (!/[A-Za-z0-9]/.test(beforeCh)) return marker;
  }
  return null;
}

/** Clips bare `http(s)://` URL respecting prose punctuation, wrapping quotes/markdown markers, and balanced parens/brackets. */
export function clipBareHttpAutolink(raw: string, opts?: { prefix?: string }): number {
  const prefix = opts?.prefix ?? "";
  let end = findAutolinkProseBoundary(raw);
  if (end <= 0) return 0;

  // Clip at matching closing markdown wrap delimiter if prefix immediately opens one,
  // ignoring intra-word delimiters (e.g. `_https://x/a_b_` must not clip at `_b`).
  const wrapMarker = detectMarkdownWrapOpener(prefix);
  if (wrapMarker) {
    let searchFrom = 8;
    while (searchFrom < end) {
      const closeIdx = raw.indexOf(wrapMarker, searchFrom);
      if (closeIdx < 0 || closeIdx >= end) break;
      const afterCh = raw[closeIdx + wrapMarker.length];
      if (!afterCh || !/[A-Za-z0-9]/.test(afterCh)) {
        end = closeIdx;
        break;
      }
      searchFrom = closeIdx + wrapMarker.length;
    }
  }

  // Strip wrapping apostrophe if immediately preceded by `'`.
  if (prefix.endsWith("'") && end > 0 && raw[end - 1] === "'") {
    end -= 1;
  }

  // Cut unmatched path-level closing or dangling opening brackets and trailing prose punctuation.
  let candidate = raw.slice(0, end);
  while (candidate.length > 0) {
    const last = candidate[candidate.length - 1];
    if (",.;:!?".includes(last)) {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (last === "(" || last === "[" || last === "{") {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (last === ")") {
      const opens = (candidate.match(/\(/g) ?? []).length;
      const closes = (candidate.match(/\)/g) ?? []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        continue;
      }
    }
    if (last === "]") {
      const opens = (candidate.match(/\[/g) ?? []).length;
      const closes = (candidate.match(/\]/g) ?? []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        continue;
      }
    }
    if (last === "}") {
      const opens = (candidate.match(/\{/g) ?? []).length;
      const closes = (candidate.match(/\}/g) ?? []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        continue;
      }
    }
    break;
  }

  // Strip unclosed parenthetical prose attached to a URL inside markdown wrap (`**https://x/283(base,OPEN)**`).
  if (wrapMarker) {
    const parenIdx = candidate.indexOf("(");
    if (parenIdx > 8) {
      const opens = (candidate.match(/\(/g) ?? []).length;
      const closes = (candidate.match(/\)/g) ?? []).length;
      if (opens === closes && candidate.endsWith(")")) {
        const inner = candidate.slice(parenIdx + 1, -1);
        if (inner.includes(",")) {
          candidate = candidate.slice(0, parenIdx);
        }
      }
    }
  }

  return candidate.length;
}

/** Strips fenced code blocks and inline backtick spans before scanning Markdown for live deep links. */
export function stripMarkdownCodeSpansAndFences(markdown: string): string {
  // Remove fenced code blocks (``` or ~~~) first, then inline backtick spans.
  const withoutFences = markdown.replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, "$1");
  return withoutFences.replace(/(`+)[^`\n]*?\1/g, "");
}

/** Removes persisted `agentReferences` character spans (`end > start`) from visible body text to prevent duplication. */
export function stripAgentReferenceSpans(
  text: string,
  references?: readonly AgentInputReference[],
): string {
  if (!references || references.length === 0) return text;
  const spans = references
    .filter((r) => Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.end > r.start && r.end <= text.length)
    .sort((a, b) => a.start - b.start);
  if (spans.length === 0) return text;
  let out = "";
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start < cursor) continue;
    out += text.slice(cursor, sp.start);
    cursor = sp.end;
  }
  out += text.slice(cursor);
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

export type LinkifyMatch =
  | { kind: "url"; index: number; length: number; text: string }
  | { kind: "img"; index: number; length: number; text: string }
  | { kind: "session"; index: number; length: number; text: string; href: string; label?: string }
  | { kind: "project"; index: number; length: number; text: string; href: string; label?: string }
  | { kind: "settings"; index: number; length: number; text: string; href: string; label?: string };

export function findLinkifyMatches(text: string): LinkifyMatch[] {
  const matches: LinkifyMatch[] = [];
  const urlRe = new RegExp(`(${BARE_HTTP_URL_RE_SOURCE})`, "g");
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(text)) !== null) {
    const len = clipBareHttpAutolink(m[0], { prefix: text.slice(0, m.index) });
    if (len > 0) {
      matches.push({ kind: "url", index: m.index, length: len, text: m[0].slice(0, len) });
      if (len < m[0].length) {
        urlRe.lastIndex = m.index + len;
      }
    }
  }

  const imgRe = new RegExp(IMG_PATH_RE_SOURCE, "gi");
  while ((m = imgRe.exec(text)) !== null) {
    matches.push({ kind: "img", index: m.index, length: m[0].length, text: m[0] });
  }

  const scanDeepLinks = (
    kind: "session" | "project" | "settings",
    reSource: string,
    validate: (href: string) => boolean,
  ) => {
    const mdRe = new RegExp(`\\]\\((${reSource})\\)`, "g");
    while ((m = mdRe.exec(text)) !== null) {
      const href = m[1];
      if (!validate(href)) continue;
      const open = findMarkdownLabelStart(text, m.index);
      if (open < 0) continue;
      const label = unescapeMarkdownLabelBrackets(text.slice(open + 1, m.index)).trim();
      const end = m.index + m[0].length;
      matches.push({
        kind,
        index: open,
        length: end - open,
        text: text.slice(open, end),
        href,
        ...(label && label !== href ? { label } : {}),
      });
    }
    const bareRe = new RegExp(reSource, "g");
    while ((m = bareRe.exec(text)) !== null) {
      const trimmed = m[0].replace(/[.,;:!?]+$/, "");
      if (!validate(trimmed)) continue;
      matches.push({
        kind,
        index: m.index,
        length: trimmed.length,
        text: trimmed,
        href: trimmed,
      });
    }
  };

  scanDeepLinks("session", SESSION_DEEP_LINK_RE_SOURCE, (h) => Boolean(parseSessionDeepLinkHref(h)));
  scanDeepLinks("project", PROJECT_DEEP_LINK_RE_SOURCE, (h) => Boolean(parseProjectDeepLinkHref(h)));
  scanDeepLinks("settings", SETTINGS_DEEP_LINK_RE_SOURCE, (h) => Boolean(parseSettingsDeepLinkHref(h)));

  matches.sort((a, b) => a.index - b.index || (a.kind === "url" ? -1 : 1));
  const accepted: LinkifyMatch[] = [];
  let cursor = 0;
  for (const candidate of matches) {
    if (candidate.index < cursor) continue;
    accepted.push(candidate);
    cursor = candidate.index + candidate.length;
  }
  return accepted;
}

export type UserMessageInlineSegment =
  | { kind: "text"; text: string }
  | { kind: "url"; url: string }
  | { kind: "img"; path: string }
  | { kind: "session"; href: string; label?: string }
  | { kind: "project"; href: string; label?: string }
  | { kind: "settings"; href: string; label?: string };

/** Splits plain user message text into ordered text / URL / image-path / deep-link chip segments. */
export function splitUserMessageInlineSegments(text: string): UserMessageInlineSegment[] {
  const matches = findLinkifyMatches(text);
  if (matches.length === 0) return [{ kind: "text", text }];
  const out: UserMessageInlineSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.index > cursor) {
      out.push({ kind: "text", text: text.slice(cursor, m.index) });
    }
    if (m.kind === "url") out.push({ kind: "url", url: m.text });
    else if (m.kind === "img") out.push({ kind: "img", path: m.text });
    else if (m.kind === "session") out.push({ kind: "session", href: m.href, label: m.label });
    else if (m.kind === "project") out.push({ kind: "project", href: m.href, label: m.label });
    else out.push({ kind: "settings", href: m.href, label: m.label });
    cursor = m.index + m.length;
  }
  if (cursor < text.length) {
    out.push({ kind: "text", text: text.slice(cursor) });
  }
  return out;
}
