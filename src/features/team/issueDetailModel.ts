/**
 * Pure models & account-isolated persistence for M6 Batch 3:
 *   - `M6:team/IssueDetailPage` (RevisionConflict, SidebarLayout, Details, SubIssues, Timeline merge, Find, Minimap)
 *   - `M6:team/CommentEditor` (Mentions, Slash detection, Paragraphize, ComposerPrefs, CommentDrafts)
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/IssueDetailPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/RevisionConflict.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/IssueDescription.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/IssueSidebarLayout.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/Reactions.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/Timeline.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/detail/ThreadMinimap.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/mentions.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/comments/CommentEditor.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/comments/composerPrefs.ts`
 *   - `client/apps/desktop/src/renderer/features/team/comments/drafts.ts`
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { TeamCommentEntry, TeamIssueDetail, TeamIssueSummary } from "../../transport/types";
import type { IssueTimelineEntry } from "../../transport/teamP1Client";

// ---------------------------------------------------------------------------
// Upstream Constants
// ---------------------------------------------------------------------------

/** Upstream `IssueDescription.tsx:33` */
export const DESCRIPTION_AUTOSAVE_MS = 1500;
/** Upstream `CommentEditor.tsx:280` */
export const EDITOR_DEBOUNCE_MS = 100;
/** Upstream `CommentComposer.tsx:386` */
export const TRIGGER_PREVIEW_DEBOUNCE_MS = 350;
/** Upstream `drafts.ts:64`: 30 days */
export const COMMENT_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Upstream `ThreadMinimap.tsx:23` */
export const MAX_RAIL_TICKS = 80;
/** Upstream `Timeline.tsx:93`: 10s coalescing window for workflow_handoff */
export const HANDOFF_WINDOW_MS = 10_000;
/** Upstream `IssueDetailPage.tsx:164,166` */
export const DETAIL_MIN_WIDTH = 480;
export const HEADER_TIGHT_WIDTH = 720;

/** Upstream `Reactions.tsx:14`: 8 quick emojis shared by issue & comments. */
export const QUICK_EMOJI = ["👍", "👌", "❤️", "✅", "🎉", "😕", "🚀", "👀"] as const;

/**
 * Upstream `IssueDetailPage.tsx:541-570`: right-aside section order.
 * Strictly omits `svn` (AWB Hide List / ADR-0039).
 */
export const ISSUE_SIDEBAR_SECTION_IDS = [
  "properties",
  "quickActions",
  "wakeups",
  "waiting",
  "parent",
  "duplicates",
  "pullRequests",
  "deliverables",
  "execution",
  "details",
] as const;

export type IssueSidebarSectionId = (typeof ISSUE_SIDEBAR_SECTION_IDS)[number];

// ---------------------------------------------------------------------------
// Structured Mentions, Slash Detection & Paragraphize
// ---------------------------------------------------------------------------

export type TeamMentionKind =
  | "member"
  | "employee"
  | "squad"
  | "issue"
  | "project"
  | "goal"
  | "autopilot"
  | "all"
  | "skill";

/** Upstream `mentions.tsx:27` */
export const TEAM_MENTION_RE =
  /\[@?(.+?)\]\(mention:\/\/(member|employee|squad|issue|project|goal|autopilot|all)\/([0-9A-Za-z_-]+)\)/g;

/** Upstream `mentions.tsx:45` */
export const TEAM_SLASH_SKILL_RE = /\[\/((?:[^\]\\]|\\.)+)\]\(slash:\/\/skill\/([0-9A-Za-z_-]+)\)/g;

export function isThingMention(kind: string): boolean {
  return kind === "issue" || kind === "project" || kind === "goal" || kind === "autopilot";
}

export function mentionText(kind: string, label: string): string {
  if (kind === "skill") return `/${label.replace(/^\//, "")}`;
  return isThingMention(kind) ? label : `@${label.replace(/^@/, "")}`;
}

export function mentionMarkdown(kind: TeamMentionKind, id: string, label: string): string {
  const safe = label.replace(/[[\]]/g, "");
  if (kind === "skill") return `[/${safe.replace(/^\//, "").replace(/\\/g, "")}](slash://skill/${id})`;
  return isThingMention(kind) ? `[${safe}](mention://${kind}/${id})` : `[@${safe}](mention://${kind}/${id})`;
}

export function parseMentions(content: string): Array<{ kind: TeamMentionKind; id: string; label: string }> {
  const seen = new Set<string>();
  const out: Array<{ kind: TeamMentionKind; id: string; label: string }> = [];
  for (const m of content.matchAll(new RegExp(TEAM_MENTION_RE.source, "g"))) {
    const key = `${m[2]}:${m[3]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: m[2] as TeamMentionKind, id: m[3], label: m[1] });
  }
  return out;
}

export function displayMentions(content: string): string {
  return content
    .replace(new RegExp(TEAM_MENTION_RE.source, "g"), (_all, label: string, kind: string) => `**${mentionText(kind, label)}**`)
    .replace(new RegExp(TEAM_SLASH_SKILL_RE.source, "g"), (_all, label: string) => `\`/${label}\``);
}

export function isCommentNote(content: string): boolean {
  return /^\s*\/note(\s|$)/i.test(content);
}

/** Upstream `CommentEditor.tsx:180-183`: triggers on `@` preceded by start/whitespace/CJK/punctuation, not email/URL/chip. */
export function mentionQueryAt(text: string, caret: number): [number, string] | null {
  const m = /(^|[^\w./:@\ufffc-])@([^\s@\]]*)$/.exec(text.slice(0, caret));
  return m ? [caret - m[2].length - 1, m[2]] : null;
}

/** Upstream `useQuickActionSlash.ts`: detects `/query` at start of line or after whitespace. */
export function slashQueryAt(text: string, caret: number): { from: number; query: string } | null {
  const m = /(^|\s)\/([^\s/]*)$/.exec(text.slice(0, caret));
  if (!m) return null;
  return { from: caret - m[2].length - 1, query: m[2] };
}

const LIST_LINE = /^\s*([-+*]|\d+[.)])\s/;
const FENCE_RUN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const MATH_FENCE = /^ {0,3}\$\$\s*$/;
const TABLE_LINE = /^\s*\|/;
const QUOTE_LINE = /^\s*>/;

/** Upstream `CommentEditor.tsx:211-238`: inserts blank lines between plain lines while preserving fences, math, lists, tables, and quotes. */
export function paragraphizeCommentText(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let code: string | null = null;
  let math = false;
  lines.forEach((line, i) => {
    out.push(line);
    const run = FENCE_RUN.exec(line);
    if (code) {
      if (run && run[1][0] === code[0] && run[1].length >= code.length && !run[2].trim()) code = null;
    } else if (math) {
      if (MATH_FENCE.test(line)) math = false;
    } else if (run) {
      code = run[1];
    } else if (MATH_FENCE.test(line)) {
      math = true;
    }
    const fenced = code !== null || math;
    const next = lines[i + 1];
    if (fenced || next === undefined || !line.trim() || !next.trim()) return;
    if (LIST_LINE.test(next) || /^\s/.test(next)) return;
    if ((TABLE_LINE.test(line) && TABLE_LINE.test(next)) || (QUOTE_LINE.test(line) && QUOTE_LINE.test(next))) return;
    out.push("");
  });
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Revision Conflict Diff & 409 Retry (`RevisionConflict.tsx`)
// ---------------------------------------------------------------------------

export interface DiffCell {
  text: string;
  changed: boolean;
}

export interface RevisionConflictRow {
  server?: DiffCell;
  local?: DiffCell;
}

type LineDiffOp = { kind: "eq" | "del" | "add"; text: string };

/** Minimal LCS line diff matching upstream `employees/revisions.ts` `lineDiff`. */
export function computeLineDiff(before: string, after: string): LineDiffOp[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const m = a.length;
  const n = b.length;
  // Cap DP table for very large inputs to stay fast & bounded in memory.
  if (m * n > 40_000) {
    return [
      ...a.map((text) => ({ kind: "del" as const, text })),
      ...b.map((text) => ({ kind: "add" as const, text })),
    ];
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: LineDiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: "eq", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "del", text: a[i] });
      i++;
    } else {
      out.push({ kind: "add", text: b[j] });
      j++;
    }
  }
  while (i < m) out.push({ kind: "del", text: a[i++] });
  while (j < n) out.push({ kind: "add", text: b[j++] });
  return out;
}

/** Upstream `RevisionConflict.tsx:49-73`: aligns deleted server lines with added local lines side-by-side. */
export function revisionConflictRows(server: string, local: string): RevisionConflictRow[] {
  const rows: RevisionConflictRow[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push({
        server: removed[i] === undefined ? undefined : { text: removed[i], changed: true },
        local: added[i] === undefined ? undefined : { text: added[i], changed: true },
      });
    }
    removed = [];
    added = [];
  };
  for (const line of computeLineDiff(server, local)) {
    if (line.kind === "del") removed.push(line.text);
    else if (line.kind === "add") added.push(line.text);
    else {
      flush();
      rows.push({
        server: { text: line.text, changed: false },
        local: { text: line.text, changed: false },
      });
    }
  }
  flush();
  return rows;
}

export type EditableIssueTextField = "title" | "description";

/**
 * Upstream `RevisionConflict.tsx:22-41`: only reports a conflict when *this* field changed on the
 * server since `base`. If another field bumped `revision` (HTTP 409 `team_issue_revision_conflict`),
 * fetches latest and retries silently up to 2 times.
 */
export async function saveIssueTextField(
  issue: TeamIssueDetail,
  field: EditableIssueTextField,
  value: string,
  base: string,
  io: {
    patch: (issueId: string, body: Record<string, unknown>) => Promise<TeamIssueDetail>;
    fetchLatest: (issueId: string) => Promise<TeamIssueDetail>;
  },
): Promise<{ issue: TeamIssueDetail; conflict: boolean }> {
  let cur = issue;
  for (let attempt = 0; ; attempt++) {
    const server = cur[field] ?? "";
    if (server === value) return { issue: cur, conflict: false };
    if (server !== base) return { issue: cur, conflict: true };
    try {
      const saved = await io.patch(cur.id, {
        [field]: value,
        ...(typeof cur.revision === "number" ? { expected_revision: cur.revision } : {}),
      });
      return { issue: saved, conflict: false };
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string } | null;
      const isConflict =
        e?.status === 409 ||
        e?.code === "team_issue_revision_conflict" ||
        (typeof e?.message === "string" && /team_issue_revision_conflict|409/i.test(e.message));
      if (attempt >= 2 || !isConflict) throw err;
      cur = await io.fetchLatest(cur.id);
    }
  }
}

// ---------------------------------------------------------------------------
// Timeline Handoff / Run-Error Coalescing, Issue Find & Minimap
// ---------------------------------------------------------------------------

/** Upstream `IssueDetailPage.tsx` / `IssueActionsMenu`: only terminal (`done`/`closed`/`cancelled`) or already-archived issues can toggle archive. */
export function canArchiveIssue(
  issue: Pick<TeamIssueDetail, "archived_at" | "status_category" | "status_key" | "status_name">,
): boolean {
  if (issue.archived_at) return true;
  const cat = (issue.status_category ?? "").toLowerCase();
  if (cat === "done" || cat === "closed" || cat === "completed" || cat === "cancelled" || cat === "canceled") {
    return true;
  }
  const key = (issue.status_key ?? "").toLowerCase();
  if (key === "done" || key === "closed" || key === "cancelled" || key === "canceled") return true;
  return /\b(done|closed|cancelled|canceled)\b|完成|取消/i.test(issue.status_name);
}

/** Upstream `Timeline.tsx:96-107`: removes status/assignee activity rows covered by a workflow_handoff within 10s with matching target. */
export function mergeTimelineHandoffs(entries: readonly IssueTimelineEntry[]): IssueTimelineEntry[] {
  const handoffs = entries.filter((e) => e.type === "activity" && e.action === "workflow_handoff");
  if (!handoffs.length) return [...entries];
  const covered = (e: IssueTimelineEntry): boolean =>
    handoffs.some((h) => {
      if (h.actor_type !== e.actor_type || h.actor_id !== e.actor_id) return false;
      const ht = Date.parse(h.created_at);
      const et = Date.parse(e.created_at);
      if (Number.isNaN(ht) || Number.isNaN(et) || Math.abs(ht - et) > HANDOFF_WINDOW_MS) return false;
      const ed = e.details ?? {};
      const hd = h.details ?? {};
      if (e.action === "status_changed") {
        const hStatus = hd.status ?? hd.to_status;
        return hStatus !== undefined && ed.to === hStatus;
      }
      if (e.action === "assignee_changed") {
        return hd.to_id !== undefined && ed.to_id === hd.to_id;
      }
      return false;
    });
  return entries.filter((e) => e.type !== "activity" || !covered(e));
}

/** Upstream `Timeline.tsx:113-130`: collapses identical system run-error root comments (without replies) to latest + repeat count. */
export function mergeRepeatedRunErrors(entries: readonly IssueTimelineEntry[]): {
  entries: IssueTimelineEntry[];
  repeats: Map<string, number>;
} {
  const replied = new Set(
    entries
      .filter((e) => e.type === "comment" && Boolean(e.thread_root_id) && e.id !== e.thread_root_id)
      .map((e) => e.thread_root_id as string),
  );
  const isRunError = (e: IssueTimelineEntry): boolean => {
    if (e.type !== "comment") return false;
    if (e.comment_type !== "system" || e.author_type === "system") return false;
    const rootId = e.thread_root_id ?? e.id;
    if (e.id !== rootId || e.deleted_at || replied.has(e.id)) return false;
    return Boolean((e.content ?? "").trim());
  };
  const latest = new Map<string, IssueTimelineEntry>();
  const count = new Map<string, number>();
  for (const e of entries) {
    if (!isRunError(e)) continue;
    const key = (e.content ?? "").trim();
    latest.set(key, e);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const repeats = new Map<string, number>();
  for (const [key, entry] of latest) {
    const n = count.get(key) ?? 0;
    if (n > 1) repeats.set(entry.id, n);
  }
  if (!repeats.size) return { entries: [...entries], repeats };
  return {
    entries: entries.filter((e) => !isRunError(e) || latest.get((e.content ?? "").trim()) === e),
    repeats,
  };
}

/** Upstream `ThreadMinimap.tsx:52-67`: compresses comment Markdown into a single 200-char preview line. */
export function commentTitle(markdown: string): string {
  const line = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "")
        .replace(/[#*`>~]/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .find(Boolean);
  return (line ?? "").slice(0, 200);
}

export interface IssueMinimapItem {
  kind: "overview" | "subIssues" | "thread" | "reply";
  id: string;
  label: string;
  resolved?: boolean;
}

/** Upstream `ThreadMinimap.tsx:69-112`: builds outline items and hides replies on the rail when total exceeds MAX_RAIL_TICKS (80). */
export function buildIssueMinimapItems(params: {
  issueTitle: string;
  subIssuesDone: number;
  subIssuesTotal: number;
  comments: readonly TeamCommentEntry[];
}): { items: IssueMinimapItem[]; railIndices: number[] } {
  const items: IssueMinimapItem[] = [{ kind: "overview", id: "overview", label: params.issueTitle }];
  if (params.subIssuesTotal > 0) {
    items.push({
      kind: "subIssues",
      id: "sub-issues",
      label: `${params.subIssuesDone}/${params.subIssuesTotal}`,
    });
  }
  const activeComments = params.comments.filter((c) => !c.deleted_at);
  for (const c of activeComments) {
    const isReply = Boolean(c.parent_id && c.parent_id !== c.id);
    items.push({
      kind: isReply ? "reply" : "thread",
      id: c.id,
      label: commentTitle(c.content) || c.author_name,
      resolved: Boolean(c.resolved_at),
    });
  }
  const railIndices =
    items.length <= MAX_RAIL_TICKS
      ? items.map((_, i) => i)
      : items.flatMap((it, i) => (it.kind === "reply" ? [] : [i]));
  return { items, railIndices };
}

export interface IssueFindHit {
  section: "title" | "description" | "subIssue" | "comment";
  id: string;
  label: string;
  snippet: string;
}

/** Upstream `IssueFind.tsx`: case-insensitive search across title, description, sub-issues, and comments. */
export function findMatchesInIssue(
  issue: TeamIssueDetail,
  subIssues: readonly TeamIssueSummary[],
  query: string,
): IssueFindHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: IssueFindHit[] = [];
  const collect = (section: IssueFindHit["section"], id: string, label: string, text: string) => {
    const low = text.toLowerCase();
    let pos = low.indexOf(needle);
    while (pos !== -1) {
      const start = Math.max(0, pos - 20);
      const end = Math.min(text.length, pos + needle.length + 30);
      hits.push({ section, id, label, snippet: text.slice(start, end).replace(/\s+/g, " ").trim() });
      pos = low.indexOf(needle, pos + needle.length);
    }
  };
  collect("title", issue.id, issue.identifier, issue.title);
  collect("description", issue.id, issue.identifier, issue.description);
  for (const sub of subIssues) collect("subIssue", sub.id, sub.identifier, `${sub.identifier} ${sub.title}`);
  for (const c of issue.comments) {
    if (!c.deleted_at) collect("comment", c.id, c.author_name, c.content);
  }
  return hits;
}

// ---------------------------------------------------------------------------
// Account-Isolated Persistence: Sidebar Layout, Composer Prefs, Comment Drafts
// ---------------------------------------------------------------------------

export interface IssueSidebarLayoutPref {
  order: IssueSidebarSectionId[];
  hidden: IssueSidebarSectionId[];
}

export const DEFAULT_SIDEBAR_LAYOUT: IssueSidebarLayoutPref = {
  order: [...ISSUE_SIDEBAR_SECTION_IDS],
  hidden: [],
};

export type RunningReplyMode = "steer" | "after_run";
export type CommentImageLayout = "thumbnails" | "full";

export interface TeamComposerPrefs {
  sticky: boolean;
  runningReply: RunningReplyMode;
  imageLayout: CommentImageLayout;
}

export const DEFAULT_COMPOSER_PREFS: TeamComposerPrefs = {
  sticky: true,
  runningReply: "steer",
  imageLayout: "thumbnails",
};

export interface TeamCommentDraft {
  content: string;
  updatedAt: number;
  pendingRequestId?: string;
  pendingSignature?: string;
}

export const commentDraftKeys = {
  new: (spaceId: string, issueId: string) => `${spaceId}:new:${issueId}`,
  reply: (spaceId: string, issueId: string, rootId: string) => `${spaceId}:reply:${issueId}:${rootId}`,
  edit: (spaceId: string, issueId: string, commentId: string) => `${spaceId}:edit:${issueId}:${commentId}`,
};

const STORAGE_SIDEBAR_LAYOUT = "team.issueSidebar.v1";
const STORAGE_COMPOSER_PREFS = "team.commentComposer.v1";
const STORAGE_COMMENT_DRAFTS = "team.commentDrafts.v1";

export const issueSidebarLayout = signal<IssueSidebarLayoutPref>({ ...DEFAULT_SIDEBAR_LAYOUT });
export const teamComposerPrefs = signal<TeamComposerPrefs>({ ...DEFAULT_COMPOSER_PREFS });
export const teamCommentDrafts = signal<Record<string, TeamCommentDraft>>({});

let detailPrefLoadGen = 0;

function normalizeSidebarLayout(raw: unknown): IssueSidebarLayoutPref {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const validSet = new Set<string>(ISSUE_SIDEBAR_SECTION_IDS);
  const rawOrder = Array.isArray(obj.order)
    ? obj.order.filter((id): id is IssueSidebarSectionId => typeof id === "string" && validSet.has(id))
    : [];
  const order = [...new Set([...rawOrder, ...ISSUE_SIDEBAR_SECTION_IDS])];
  const hidden = Array.isArray(obj.hidden)
    ? obj.hidden.filter(
        (id): id is IssueSidebarSectionId => typeof id === "string" && validSet.has(id) && id !== "properties",
      )
    : [];
  return { order, hidden };
}

function normalizeComposerPrefs(raw: unknown): TeamComposerPrefs {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sticky: obj.sticky !== false,
    runningReply: obj.runningReply === "after_run" ? "after_run" : "steer",
    imageLayout: obj.imageLayout === "full" ? "full" : "thumbnails",
  };
}

function normalizeDrafts(raw: unknown, now = Date.now()): Record<string, TeamCommentDraft> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cutoff = now - COMMENT_DRAFT_TTL_MS;
  const out: Record<string, TeamCommentDraft> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const rec = v as Record<string, unknown>;
    const content = typeof rec.content === "string" ? rec.content : "";
    const updatedAt = typeof rec.updatedAt === "number" ? rec.updatedAt : 0;
    if (!content.trim() || updatedAt < cutoff) continue;
    out[k] = {
      content,
      updatedAt,
      ...(typeof rec.pendingRequestId === "string" ? { pendingRequestId: rec.pendingRequestId } : {}),
      ...(typeof rec.pendingSignature === "string" ? { pendingSignature: rec.pendingSignature } : {}),
    };
  }
  return out;
}

export function resetIssueDetailPrefs(): void {
  detailPrefLoadGen++;
  issueSidebarLayout.set({ order: [...ISSUE_SIDEBAR_SECTION_IDS], hidden: [] });
  teamComposerPrefs.set({ ...DEFAULT_COMPOSER_PREFS });
  teamCommentDrafts.set({});
}

export async function loadIssueDetailPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++detailPrefLoadGen;
  const sidebarKey = scopedStorageKey(STORAGE_SIDEBAR_LAYOUT, explicitOwner);
  const composerKey = scopedStorageKey(STORAGE_COMPOSER_PREFS, explicitOwner);
  const draftsKey = scopedStorageKey(STORAGE_COMMENT_DRAFTS, explicitOwner);
  const [rawSidebar, rawComposer, rawDrafts] = await Promise.all([
    sidebarKey ? Storage.getItem(sidebarKey).catch(() => null) : Promise.resolve(null),
    composerKey ? Storage.getItem(composerKey).catch(() => null) : Promise.resolve(null),
    draftsKey ? Storage.getItem(draftsKey).catch(() => null) : Promise.resolve(null),
  ]);
  if (gen !== detailPrefLoadGen) return;
  try {
    issueSidebarLayout.set(rawSidebar ? normalizeSidebarLayout(JSON.parse(rawSidebar)) : { ...DEFAULT_SIDEBAR_LAYOUT });
  } catch {
    issueSidebarLayout.set({ ...DEFAULT_SIDEBAR_LAYOUT });
  }
  try {
    teamComposerPrefs.set(rawComposer ? normalizeComposerPrefs(JSON.parse(rawComposer)) : { ...DEFAULT_COMPOSER_PREFS });
  } catch {
    teamComposerPrefs.set({ ...DEFAULT_COMPOSER_PREFS });
  }
  try {
    teamCommentDrafts.set(rawDrafts ? normalizeDrafts(JSON.parse(rawDrafts)) : {});
  } catch {
    teamCommentDrafts.set({});
  }
}

async function persistSidebarLayout(next: IssueSidebarLayoutPref, explicitOwner?: string): Promise<void> {
  issueSidebarLayout.set(next);
  const key = scopedStorageKey(STORAGE_SIDEBAR_LAYOUT, explicitOwner);
  if (key) {
    await Storage.setItem(key, JSON.stringify(next)).catch((err: unknown) => reportSilentError("team.issueSidebar.save", err));
  }
}

export async function moveIssueSidebarSection(
  id: IssueSidebarSectionId,
  delta: -1 | 1,
  explicitOwner?: string,
): Promise<void> {
  const cur = issueSidebarLayout();
  const idx = cur.order.indexOf(id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= cur.order.length) return;
  const order = [...cur.order];
  const [moved] = order.splice(idx, 1);
  order.splice(target, 0, moved);
  await persistSidebarLayout({ ...cur, order }, explicitOwner);
}

export async function toggleIssueSidebarSection(
  id: IssueSidebarSectionId,
  shown: boolean,
  explicitOwner?: string,
): Promise<void> {
  if (id === "properties") return;
  const cur = issueSidebarLayout();
  const hidden = shown
    ? cur.hidden.filter((h) => h !== id)
    : [...new Set([...cur.hidden, id])];
  await persistSidebarLayout({ ...cur, hidden }, explicitOwner);
}

export async function resetIssueSidebarLayoutPref(explicitOwner?: string): Promise<void> {
  await persistSidebarLayout({ order: [...ISSUE_SIDEBAR_SECTION_IDS], hidden: [] }, explicitOwner);
}

export async function setTeamComposerPrefs(
  patch: Partial<TeamComposerPrefs>,
  explicitOwner?: string,
): Promise<void> {
  const next = normalizeComposerPrefs({ ...teamComposerPrefs(), ...patch });
  teamComposerPrefs.set(next);
  const key = scopedStorageKey(STORAGE_COMPOSER_PREFS, explicitOwner);
  if (key) {
    await Storage.setItem(key, JSON.stringify(next)).catch((err: unknown) => reportSilentError("team.composerPrefs.save", err));
  }
}

export function getCommentDraft(draftKey: string): string {
  return teamCommentDrafts()[draftKey]?.content ?? "";
}

async function persistDraftsMap(next: Record<string, TeamCommentDraft>, explicitOwner?: string): Promise<void> {
  teamCommentDrafts.set(next);
  const key = scopedStorageKey(STORAGE_COMMENT_DRAFTS, explicitOwner);
  if (key) {
    await Storage.setItem(key, JSON.stringify(next)).catch((err: unknown) => reportSilentError("team.commentDrafts.save", err));
  }
}

export async function setCommentDraft(
  draftKey: string,
  content: string,
  explicitOwner?: string,
  now = Date.now(),
): Promise<void> {
  const next = { ...teamCommentDrafts() };
  if (!content.trim()) {
    delete next[draftKey];
  } else {
    const prev = next[draftKey];
    const unchanged = prev?.content === content;
    next[draftKey] = {
      content,
      updatedAt: now,
      ...(unchanged && prev?.pendingRequestId ? { pendingRequestId: prev.pendingRequestId } : {}),
      ...(unchanged && prev?.pendingSignature ? { pendingSignature: prev.pendingSignature } : {}),
    };
  }
  await persistDraftsMap(next, explicitOwner);
}

/**
 * Upstream `drafts.ts` `setCommentSubmission`: persists a stable `request_id` per draft signature
 * so retrying after a transient network error never creates a duplicate comment on the Control Plane.
 */
export async function getOrCreateCommentRequestId(
  draftKey: string,
  signature: string,
  content: string,
  explicitOwner?: string,
  now = Date.now(),
): Promise<string> {
  const cur = teamCommentDrafts()[draftKey];
  if (cur?.pendingSignature === signature && cur.pendingRequestId) {
    return cur.pendingRequestId;
  }
  const requestId = `req-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const next = {
    ...teamCommentDrafts(),
    [draftKey]: {
      content,
      updatedAt: now,
      pendingRequestId: requestId,
      pendingSignature: signature,
    },
  };
  await persistDraftsMap(next, explicitOwner);
  return requestId;
}

export async function clearCommentRequestId(draftKey: string, explicitOwner?: string): Promise<void> {
  const cur = teamCommentDrafts()[draftKey];
  if (!cur?.pendingRequestId) return;
  const next = {
    ...teamCommentDrafts(),
    [draftKey]: { content: cur.content, updatedAt: cur.updatedAt },
  };
  await persistDraftsMap(next, explicitOwner);
}
