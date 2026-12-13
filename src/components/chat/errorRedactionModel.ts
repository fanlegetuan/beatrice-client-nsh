/**
 * Pure error redaction, remote bracket-code parsing, quota envelope extraction,
 * and structured provider error explanation link segmentation.
 *
 * Upstream sources (read-only reference):
 * - packages/maker-shared/src/errorRedaction.ts
 * - packages/maker-shared/src/urlTextBoundary.ts
 * - apps/desktop/src/renderer/components/chat/ProviderErrorExplanation.tsx
 */

function matchHeaderField(
  input: string,
  start: number,
  names: readonly string[],
): number | null {
  const quote = input[start];
  const quoted = quote === '"' || quote === "'";
  const nameStart = quoted ? start + 1 : start;
  const maxNameLength = names.reduce((max, candidate) => Math.max(max, candidate.length), 0);
  const lower = input.slice(nameStart, nameStart + maxNameLength).toLowerCase();
  const name = names.find((candidate) => lower.startsWith(candidate)) ?? null;
  if (!name) return null;

  let cursor = nameStart + name.length;
  if (quoted) {
    if (input[cursor] !== quote) return null;
    cursor += 1;
  }
  while (/\s/.test(input[cursor] ?? "")) cursor += 1;

  if (input[cursor] === "(") {
    let closing = -1;
    for (let offset = 1; offset <= 256 && cursor + offset < input.length; offset += 1) {
      if (input[cursor + offset] === ")") {
        closing = cursor + offset;
        break;
      }
    }
    if (closing < 0) return null;
    cursor = closing + 1;
    while (/\s/.test(input[cursor] ?? "")) cursor += 1;
  }

  if (input[cursor] !== "=" && input[cursor] !== ":") return null;
  cursor += 1;
  while (/\s/.test(input[cursor] ?? "")) cursor += 1;
  return cursor;
}

function redactHeaderFields(
  input: string,
  names: readonly string[],
  stopAtSemicolon: boolean,
): string {
  let output = "";
  let copyFrom = 0;
  let cursor = 0;

  while (cursor < input.length) {
    const valueStart = matchHeaderField(input, cursor, names);
    if (valueStart === null) {
      cursor += 1;
      continue;
    }

    let boundary = valueStart;
    while (
      boundary < input.length &&
      (!stopAtSemicolon || input[boundary] !== ";") &&
      input[boundary] !== "\r" &&
      input[boundary] !== "\n"
    ) {
      boundary += 1;
    }
    output += input.slice(copyFrom, valueStart);
    output += "[REDACTED]";
    copyFrom = boundary;
    cursor = boundary;
  }

  return copyFrom === 0 ? input : output + input.slice(copyFrom);
}

/** Exact port of upstream `packages/maker-shared/src/errorRedaction.ts:redactSensitiveText`. */
export function redactSensitiveText(input: string): string {
  if (!input) return input;
  let output = redactHeaderFields(
    redactHeaderFields(input, ["www-authenticate", "authorization", "proxy-authorization"], true),
    ["set-cookie", "cookie"],
    false,
  );
  output = output.replace(
    /((?:["']?)key(?:["']?)\s*(?:\([^)\r\n]{0,256}\)\s*)?(?:=|:)\s*)(?:sk|pk|rk)-[A-Za-z0-9][A-Za-z0-9._-]{6,}\b/gi,
    "$1[REDACTED_KEY]",
  );
  output = output.replace(
    /((?:["']?)(?:x-api-key|api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|id[-_ ]?token|proxy[-_ ]?token|client[-_ ]?secret|received\s+api\s+key|key\s+hash|key|secret|password|passwd|token)(?:["']?)\s*(?:\([^)\r\n]{0,256}\)\s*)?(?:=|:)\s*)(?!\[REDACTED(?:_KEY)?\])(?:"[^"]*"|'[^']*'|<[^>]*>|Bearer\s+[A-Za-z0-9._~+/=-]+|[^\s,;}\]]+)/gi,
    "$1[REDACTED]",
  );
  output = output.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  output = output.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9][A-Za-z0-9._-]{6,}\b/g, "[REDACTED_KEY]");
  output = output.replace(/(https?:\/\/)[^/\s?@"#]+@/gi, "$1[REDACTED]@");
  output = output.replace(
    /([?&](?:api[-_]?key|access[-_]?token|refresh[-_]?token|token|(?:x-amz-|x-goog-)?signature|sig)=)[^&#\s"']+/gi,
    "$1[REDACTED]",
  );
  output = output.replace(/\baigw:(?!\[REDACTED\])[^\s"'`,;)\]}]+/gi, "aigw:[REDACTED]");
  return output;
}

const DETERMINISTIC_USAGE_EXHAUSTION_PATTERNS = [
  /\binsufficient_balance_error\b/i,
  /\binsufficient[-_ ]?quota\b/i,
  /\binsufficient.{0,12}\b(?:balance|credit|funds)\b/i,
  /\bquota\b.{0,24}\b(?:exhausted|exceeded)\b/i,
  /\b(?:exhausted|exceeded)\b.{0,24}\bquota\b/i,
  /\busage\s+limit\b/i,
  /\b(?:exceeded[-_]?budget|budget[-_]?exceeded)\b/i,
  /\b(?:account|session|usage)\s+budget\b.{0,16}\b(?:exhausted|exceeded)\b/i,
  /\b(?:exhausted|exceeded)\b.{0,16}\b(?:account|session|usage)\s+budget\b/i,
  /\bspend(?:ing)?[-_ ]?cap\b/i,
  /余额不足|欠费/i,
];

export function isAccountUsageLimitReachedText(input: string): boolean {
  if (/\binsufficient|budget|\bspend(?:ing)?[-_ ]?cap\b|\bbilling|余额不足|欠费/i.test(input)) {
    return false;
  }
  return (
    /\byou(?:(?:'|’)ve|\s+have)\s+hit\s+your\s+(?:(?:claude session|session|chatgpt usage|usage|daily|weekly|monthly|\d+-hour)\s+)?limit\b/i.test(
      input,
    ) || /\busage[\s_-]?limit[\s_-]?(?:reached|exceeded)\b/i.test(input)
  );
}

export function matchesDeterministicUsageExhaustionText(input: string): boolean {
  return DETERMINISTIC_USAGE_EXHAUSTION_PATTERNS.some((pattern) => pattern.test(input));
}

const HTTP_402_RE =
  /(?:\b(?:http|status|code|error)\b[^0-9a-z]{0,10}402\b|\(\s*402\s*\)|\b402\s+payment\s+required\b)/i;

export function isQuotaExhaustedErrorMessage(message: string): boolean {
  return matchesDeterministicUsageExhaustionText(message) || HTTP_402_RE.test(message);
}

/** AWB-safe agent chat error codes (excludes DEVICE_LINK_* per AWB hide list). */
const AGENT_CHAT_ERROR_CODES: ReadonlySet<string> = new Set([
  "SSH_HARNESS_SWITCH_UNSUPPORTED",
  "MODEL_SELECTION_UNAVAILABLE",
  "HARNESS_SWITCH_NOT_READY",
  "AUTO_REVIEW_UNAVAILABLE",
  "AUTO_REVIEW_NO_AVAILABLE_MODEL",
  "AUTO_REVIEW_CONFIRM_UNDELIVERED",
  "MCP_APPROVAL_AUTO_BLOCKED",
  "MCP_APPROVAL_CONFIRMATION_TIMEOUT",
  "MCP_APPROVAL_CONFIRMATION_UNAVAILABLE",
]);

/** Remote error codes backed by i18n keys in `chat.remoteError.*`. */
export const KNOWN_REMOTE_ERROR_CODES: ReadonlySet<string> = new Set([
  "SSH_HARNESS_SWITCH_UNSUPPORTED",
  "MODEL_SELECTION_UNAVAILABLE",
  "HARNESS_SWITCH_NOT_READY",
  "REMOTE_DAEMON_CLOSED",
  "REMOTE_LOCAL_ATTACHMENT_UNSUPPORTED",
  "AUTO_REVIEW_NO_AVAILABLE_MODEL",
  "MCP_APPROVAL_AUTO_BLOCKED_MISSING_EVIDENCE",
  "MCP_APPROVAL_AUTO_BLOCKED_AUTHORIZATION_CHANGED",
  "MCP_APPROVAL_AUTO_BLOCKED_NO_AUTHORIZATION",
  "MCP_APPROVAL_AUTO_BLOCKED_PLAN_NOT_CURRENT",
  "AUTO_REVIEW_UNAVAILABLE_QUOTA",
  "AUTO_REVIEW_UNAVAILABLE",
  "AUTO_REVIEW_CONFIRM_UNDELIVERED",
  "REMOTE_COMPAT_MODE_UNSUPPORTED",
  "REMOTE_GATEWAY_ENDPOINT_UNAVAILABLE",
  "REMOTE_HOST_PROXY_FORWARD_UNAVAILABLE",
  "REMOTE_MODEL_SWITCH_ROUTE_CHANGE",
  "REMOTE_NATIVE_OAUTH_UNAVAILABLE",
  "REMOTE_PROVIDER_UNSUPPORTED",
  "REMOTE_PROVIDER_UPDATING",
  "REMOTE_WORKDIR_UNAVAILABLE",
  "REMOTE_OPTIMISTIC_SESSION_STATE_UNAVAILABLE",
]);

const MCP_REVIEW_BLOCK_PREFIX =
  "Automatic approval review blocked this tool call. No user rejection was received. ";
const MCP_REVIEW_BLOCK_REASON_CODES = new Map<string, string>([
  ["File-write review needs a concrete destination path.", "MISSING_EVIDENCE"],
  ["Command review needs concrete command text.", "MISSING_EVIDENCE"],
  ["Network review needs a concrete destination or query.", "MISSING_EVIDENCE"],
  ["Unknown actions cannot be reviewed without concrete action details.", "MISSING_EVIDENCE"],
  ["File-change review needs concrete paths.", "MISSING_EVIDENCE"],
  ["User instructions changed; retry against the current request.", "AUTHORIZATION_CHANGED"],
  ["User instructions changed; retry against the latest authorization.", "AUTHORIZATION_CHANGED"],
  [
    "Current user instructions are not synchronized with task history; automatic authorization is blocked.",
    "AUTHORIZATION_CHANGED",
  ],
  ["Directory permissions changed; retry with the current scope.", "AUTHORIZATION_CHANGED"],
  ["Delegated authorization changed; retry against the current scope.", "AUTHORIZATION_CHANGED"],
  ["Plugin or task Auto authorization is no longer active.", "AUTHORIZATION_CHANGED"],
  ["No user request authorizes this action; only reads may run without one.", "NO_AUTHORIZATION"],
  ["Team plan exceeds the supported size; automatic authorization is blocked.", "PLAN_NOT_CURRENT"],
  ["Coordinator does not match its registered route.", "PLAN_NOT_CURRENT"],
  ["Worker does not match the active registered plan.", "PLAN_NOT_CURRENT"],
  ["Task working directory changed.", "AUTHORIZATION_CHANGED"],
  ["Host-registered delegated task scope is missing or invalid.", "NO_AUTHORIZATION"],
]);

export function parseAgentErrorCode(message: string): { code: string; fallback: string } | null {
  const match =
    /(?:^|: Error: )(?:\[IPC_ERROR\]\s*)?(?:LAZY_CREATE_FAILED:\s*)?\[([A-Z0-9_]+)\]\s*([\s\S]*)$/.exec(
      message,
    );
  if (
    !match ||
    (!/^REMOTE_[A-Z_]+$/.test(match[1]) && !AGENT_CHAT_ERROR_CODES.has(match[1]))
  ) {
    return null;
  }
  let code = match[1];
  if (code === "MCP_APPROVAL_AUTO_BLOCKED" && match[2].startsWith(MCP_REVIEW_BLOCK_PREFIX)) {
    const alias = MCP_REVIEW_BLOCK_REASON_CODES.get(
      match[2].slice(MCP_REVIEW_BLOCK_PREFIX.length).trim(),
    );
    if (alias) code = `${code}_${alias}`;
  }
  return { code, fallback: match[2] || message };
}

export function decodeRemoteErrorMessage(message: string): string {
  const parsed = parseAgentErrorCode(message);
  return parsed ? parsed.fallback : message;
}

export function remoteErrorI18nKey(message: string): string | undefined {
  const code = parseAgentErrorCode(message)?.code;
  if (!code || !KNOWN_REMOTE_ERROR_CODES.has(code)) return undefined;
  return `chat.remoteError.${code}`;
}

const QUOTA_REJECTION_ENVELOPE = "[QUOTA_EXCEEDED] ";

export function parseQuotaRejection(message: string): string | null {
  const index = message.indexOf(QUOTA_REJECTION_ENVELOPE);
  if (index < 0) return null;
  return message.slice(index + QUOTA_REJECTION_ENVELOPE.length).trim() || null;
}

export const ACCOUNT_ACCESS_DENIED_REASON = "account_access_denied";
const ACCOUNT_ACCESS_DENIED_CODE = "ACCOUNT_SHARING_ACCESS_DENIED";
const PROVIDER_MESSAGE_FIELDS = ["user_message", "detail", "message", "error"] as const;
const MAX_PROVIDER_ERROR_CHARS = 8192;
const MAX_PROVIDER_EXPLANATION_CHARS = 1500;
const ERROR_ENVELOPE_PREFIX =
  /^(?:(?:Azure )?OpenAI API error \(\d{3}\):|API Error\s*:?\s*\d{3}\s*:?|(?:HTTP(?:\/\d(?:\.\d)?)?(?:\s+status)?|unexpected\s+status(?:\s+code)?|last\s+status(?:\s+code)?)\s*:?\s*\d{3}(?:\s+[\w -]+)?\s*:?|\d{3}:|[\w.]*(?:Error|Exception)\s*(?:-|:))$/i;

function providerErrorRecords(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 8) return [];
  if (typeof value === "string") {
    if (value.length > MAX_PROVIDER_ERROR_CHARS) return [];
    const start = value.indexOf("{");
    const end = value.lastIndexOf("}");
    if (start < 0 || end <= start) return [];
    const prefix = value.slice(0, start).trim();
    if (prefix && !ERROR_ENVELOPE_PREFIX.test(prefix)) return [];
    try {
      return providerErrorRecords(JSON.parse(value.slice(start, end + 1)), depth + 1);
    } catch {
      return [];
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  return [
    ...providerErrorRecords(record.error, depth + 1),
    ...providerErrorRecords(record.message, depth + 1),
    record,
  ];
}

function providerGuidanceFromRecord(record: Record<string, unknown>): string | null {
  for (const field of PROVIDER_MESSAGE_FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || value.length > MAX_PROVIDER_EXPLANATION_CHARS) continue;
    const text = value.trim();
    if (
      !text ||
      /^[\[{]/.test(text) ||
      /\b(?:HTTP\s*\d{3}|litellm\.[\w.]+Error)\b/i.test(text) ||
      /^\w*(?:Error|Exception)\s*[-:]|\n\s+at\s+\S/m.test(text) ||
      /^[A-Za-z0-9_.:-]+$/.test(text)
    ) {
      continue;
    }
    return redactSensitiveText(text);
  }
  return null;
}

export function readProviderErrorExplanation(message: string): string | null {
  for (const record of providerErrorRecords(message)) {
    const guidance = providerGuidanceFromRecord(record);
    if (guidance !== null) return guidance;
  }
  return null;
}

export function readProviderAccountAccessDenial(message: string): string | null {
  const denial = providerErrorRecords(message).find(
    (record) => record.code === ACCOUNT_ACCESS_DENIED_CODE,
  );
  if (!denial) return null;
  return JSON.stringify({
    error: {
      code: ACCOUNT_ACCESS_DENIED_CODE,
      message: providerGuidanceFromRecord(denial) ?? undefined,
    },
  });
}

export function requiresAgentErrorConfigurationChange(message: string): boolean {
  const code = parseAgentErrorCode(message)?.code;
  return (
    code === "REMOTE_LOCAL_ATTACHMENT_UNSUPPORTED" ||
    code === "REMOTE_COMPAT_MODE_UNSUPPORTED" ||
    code === "REMOTE_LOCAL_ONLY_PROVIDER" ||
    readProviderAccountAccessDenial(message) !== null
  );
}

export type ProviderExplanationSegment =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string };

/** Matches upstream `packages/maker-shared/src/urlTextBoundary.ts:BARE_HTTP_URL_RE_SOURCE`. */
const BARE_HTTP_URL_RE =
  /https?:\/\/[^\s<>"\u2013-\u2015\u2018-\u201F\u2022\u2026\u3000-\u3001\u3003\u3008-\u3011\u3014-\u301F\u3030\u303D\u30FB\uFE10-\uFE19\uFF01-\uFF0D\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF60\uFF62-\uFF65]+/g;

const TRAILING_PROSE_PUNCT = new Set(["?", "!", ".", ",", ":", ";"]);

function isAutolinkPunctuationBoundary(ch: string): boolean {
  const code = ch.codePointAt(0);
  if (code == null) return false;
  if (ch === '"' || ch === "`") return true;
  if (code < 0x80) return false;
  return /^\p{P}$/u.test(ch) || /^\p{Z}$/u.test(ch);
}

function isIdnDomainDot(ch: string | undefined): boolean {
  const code = ch?.codePointAt(0);
  return code === 0x3002 || code === 0xff0e || code === 0xff61;
}

function hostnameRange(raw: string): { start: number; end: number } {
  const scheme = raw.match(/^https?:\/\//i);
  let start = scheme ? scheme[0].length : 0;
  let authEnd = raw.length;
  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "/" || ch === "?" || ch === "#") {
      authEnd = i;
      break;
    }
  }
  const at = raw.lastIndexOf("@", authEnd - 1);
  if (at >= start) start = at + 1;
  if (raw[start] === "[") {
    const close = raw.indexOf("]", start + 1);
    return { start, end: close >= 0 && close < authEnd ? close + 1 : authEnd };
  }
  for (let i = start; i < authEnd; i += 1) {
    if (raw[i] === ":") return { start, end: i };
  }
  return { start, end: authEnd };
}

function isHostLabelChar(ch: string | undefined): boolean {
  if (ch == null || isIdnDomainDot(ch)) return false;
  if (ch === "/" || ch === "?" || ch === "#" || ch === ":" || ch === "@") return false;
  return !isAutolinkPunctuationBoundary(ch);
}

function isCjkLetter(ch: string): boolean {
  return /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/u.test(ch);
}

function isIdnDotInHostname(
  raw: string,
  index: number,
  hostStart: number,
  hostEnd: number,
): boolean {
  if (index < hostStart || index >= hostEnd) return false;
  if (!isIdnDomainDot(raw[index]) || !isHostLabelChar(raw[index + 1])) return false;
  let labelEnd = index + 1;
  while (labelEnd < hostEnd) {
    const code = raw.codePointAt(labelEnd);
    if (code == null) break;
    const ch = String.fromCodePoint(code);
    if (isIdnDomainDot(ch) || ch === "." || !isHostLabelChar(ch)) break;
    labelEnd += ch.length;
  }
  const chars = [...raw.slice(index + 1, labelEnd)];
  if (chars.length === 0) return false;
  if (chars.some((ch) => /^\p{L}$/u.test(ch) && !isCjkLetter(ch))) return true;
  if (chars.some((ch) => /[A-Za-z0-9]/.test(ch))) return true;
  const after = raw[labelEnd];
  if (after === "." || isIdnDomainDot(after) || hostEnd < raw.length) return true;
  return chars.length <= 3;
}

/** Exact port of upstream `packages/maker-shared/src/urlTextBoundary.ts:findAutolinkProseBoundary`. */
export function findAutolinkProseBoundary(raw: string): number {
  const { start: hostStart, end: hostEnd } = hostnameRange(raw);
  for (let index = 0; index < raw.length; ) {
    const code = raw.codePointAt(index);
    if (code == null) break;
    const ch = String.fromCodePoint(code);
    if (isAutolinkPunctuationBoundary(ch) && !isIdnDotInHostname(raw, index, hostStart, hostEnd)) {
      return index;
    }
    index += ch.length;
  }
  return raw.length;
}

function clipBareExplanationUrl(raw: string): string {
  let end = findAutolinkProseBoundary(raw);
  while (end > 0) {
    const ch = raw[end - 1];
    if (TRAILING_PROSE_PUNCT.has(ch)) {
      end -= 1;
      continue;
    }
    if (ch === ")") {
      const seg = raw.slice(0, end);
      const opens = (seg.match(/\(/g) ?? []).length;
      const closes = (seg.match(/\)/g) ?? []).length;
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }
    if (ch === "]") {
      const seg = raw.slice(0, end);
      const opens = (seg.match(/\[/g) ?? []).length;
      const closes = (seg.match(/\]/g) ?? []).length;
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return raw.slice(0, end);
}

/**
 * Splits structured provider guidance into plain text and safe clickable `http(s)` links,
 * rejecting URLs with credentials or `[REDACTED` placeholders (upstream `ProviderErrorExplanation.tsx:14-42`).
 */
export function splitProviderExplanationLinks(text: string): ProviderExplanationSegment[] {
  const out: ProviderExplanationSegment[] = [];
  let cursor = 0;
  BARE_HTTP_URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BARE_HTTP_URL_RE.exec(text)) !== null) {
    const candidate = clipBareExplanationUrl(match[0]);
    if (!candidate || !/^https?:\/\//i.test(candidate)) continue;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }
    const end = match.index + candidate.length;
    if (
      parsed.username ||
      parsed.password ||
      candidate.includes("REDACTED") ||
      text.slice(end).startsWith("[REDACTED")
    ) {
      continue;
    }
    if (match.index > cursor) {
      out.push({ kind: "text", text: text.slice(cursor, match.index) });
    }
    out.push({ kind: "link", text: candidate, href: parsed.href });
    cursor = end;
    if (candidate.length < match[0].length) {
      BARE_HTTP_URL_RE.lastIndex = end;
    }
  }
  if (cursor < text.length) {
    out.push({ kind: "text", text: text.slice(cursor) });
  }
  return out;
}
