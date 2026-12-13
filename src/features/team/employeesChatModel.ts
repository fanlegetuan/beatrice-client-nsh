/**
 * Pure models & account-isolated persistence for M6 Batch 4:
 *   - `M6:team/EmployeesPage` (`features/team/pages/EmployeesPage.tsx`, `employees/activity.ts`, `employees/types.ts`)
 *   - `M6:team/EmployeeDetailPage` (`features/team/pages/EmployeeDetailPage.tsx`, `employees/EmployeeTabs.tsx`)
 *   - `M6:team/ChatPage` & `M6:team/ChatWindow` (`features/team/pages/ChatPage.tsx`, `chat/ChatThreadList.tsx`, `chat/ChatWindow.tsx`, `chat/model.ts`, `chat/useChatData.ts`)
 *
 * AWB Hide List / ADR-0039 red lines strictly enforced:
 *   - Employee Detail `capabilities` sub-views NEVER include `integrations` (IM channels/bots).
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type {
  AgentEngine,
  TeamChatSession,
  TeamEmployeeDetail,
} from "../../transport/types";
import {
  TEAM_MENTION_RE,
  TEAM_SLASH_SKILL_RE,
  mentionMarkdown,
} from "./issueDetailModel";

// ---------------------------------------------------------------------------
// 1. Upstream Constants
// ---------------------------------------------------------------------------

/** Upstream `employees/types.ts:10-15` (matches `awb_cp/team/employees.py`). */
export const EMP_MAX_STARTERS = 3;
export const EMP_MIN_CONCURRENT = 1;
export const EMP_MAX_CONCURRENT = 50;
export const EMP_NAME_MAX = 128;
export const EMP_DESC_MAX = 255;

/** Upstream `EmployeesPage.tsx:56-62`. */
export const EMP_WIDE_TABLE = 760;
export const EMP_ROW_HEIGHT = 56;
export const EMP_COLUMN_KEYS = [
  "workload",
  "owner",
  "engine",
  "access",
  "lastActive",
  "runs",
  "activity",
  "created",
] as const;
export type EmployeeColumnKey = (typeof EMP_COLUMN_KEYS)[number];

export const EMP_COLUMN_PX: Record<EmployeeColumnKey, number> = {
  workload: 104,
  owner: 120,
  engine: 140,
  access: 100,
  lastActive: 88,
  runs: 64,
  activity: 72,
  created: 96,
};
export const EMP_NARROW_COLUMNS: readonly EmployeeColumnKey[] = ["workload", "engine"];

export type EmployeeListScope = "mine" | "all" | "archived";
export type EmployeeSortField = "lastActive" | "name" | "runs" | "created";
export type EmployeeSortDirection = "asc" | "desc";

/** Upstream `employees/activity.ts:120-122`. */
export const EMP_SORT_FIELDS: readonly EmployeeSortField[] = [
  "lastActive",
  "name",
  "runs",
  "created",
];
export const EMP_SORT_DEFAULT: Record<EmployeeSortField, EmployeeSortDirection> = {
  lastActive: "desc",
  name: "asc",
  runs: "desc",
  created: "desc",
};

export interface EmployeeListFilters {
  engine: AgentEngine | "";
  access: "private" | "members" | "space" | "";
  owners: string[];
  models: string[];
}

export const EMP_EMPTY_FILTERS: EmployeeListFilters = {
  engine: "",
  access: "",
  owners: [],
  models: [],
};

export interface EmployeeListViewPrefs {
  sortField: EmployeeSortField;
  sortDirection: EmployeeSortDirection;
  hidden: EmployeeColumnKey[];
}

/** Upstream `employees/activity.ts:142`: `created` column hidden by default. */
export const DEFAULT_EMP_LIST_VIEW: EmployeeListViewPrefs = {
  sortField: "lastActive",
  sortDirection: "desc",
  hidden: ["created"],
};

/** Upstream `chat/model.ts:75,273` & `ChatPage.tsx:5`. */
export const MAX_PINNED_EMPLOYEES = 5;
export const CHAT_NARROW_WIDTH = 1100;
export const FALLBACK_STARTERS = ["capabilities", "firstTask", "recommend"] as const;
export const CHAT_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CHAT_COMPOSER_OUTSET = 10;

// ---------------------------------------------------------------------------
// 2. Employee Pure Helpers (`employees/types.ts`, `employees/activity.ts`)
// ---------------------------------------------------------------------------

/** Upstream `employees/types.ts:18`: integer in [1, 50]. */
export function concurrencyValid(n: number): boolean {
  return Number.isInteger(n) && n >= EMP_MIN_CONCURRENT && n <= EMP_MAX_CONCURRENT;
}

/** Upstream `employees/types.ts:21-22`. */
export function identityTooLong(v: { name: string; description: string }): boolean {
  return v.name.length > EMP_NAME_MAX || v.description.length > EMP_DESC_MAX;
}

export function engineDisplayLabel(engine: AgentEngine): string {
  return engine === "codex" ? "Codex" : "Claude Code";
}

export type EmployeeWorkloadState = "working" | "queued" | "idle";

const RUNNING_RUN_STATUSES = new Set(["dispatched", "running", "waiting_local_directory"]);
const QUEUED_RUN_STATUSES = new Set(["queued", "deferred"]);

/** Upstream `employees/types.ts:105-114`. */
export function workloadOf(
  runs: ReadonlyArray<{ employee_id?: string; status: string }>,
  employeeId: string,
): { state: EmployeeWorkloadState; running: number; queued: number } {
  let running = 0;
  let queued = 0;
  for (const run of runs) {
    if (run.employee_id !== employeeId) continue;
    if (RUNNING_RUN_STATUSES.has(run.status)) running += 1;
    else if (QUEUED_RUN_STATUSES.has(run.status)) queued += 1;
  }
  return {
    state: running ? "working" : queued ? "queued" : "idle",
    running,
    queued,
  };
}

export interface EmployeeDayBucket {
  total: number;
  failed: number;
  completed: number;
  cancelled: number;
}

export interface EmployeeActivityWindow {
  buckets: EmployeeDayBucket[];
}

/** Upstream `employees/activity.ts:85-88`: cancelled runs excluded; null when 0 outcomes. */
export function successRate(completed: number, failed: number): number | null {
  const outcomes = completed + failed;
  return outcomes > 0 ? Math.round((completed / outcomes) * 100) : null;
}

/** Upstream `employees/activity.ts:72-82`. */
export function windowSummary(
  activity: EmployeeActivityWindow | undefined,
  days: number,
): { runs: number; rate: number | null } {
  let runs = 0;
  let completed = 0;
  let failed = 0;
  for (const b of activity?.buckets.slice(-days) ?? []) {
    runs += b.total;
    completed += b.completed;
    failed += b.failed;
  }
  return { runs, rate: successRate(completed, failed) };
}

/** Upstream `employees/activity.ts:63-69`: days since latest run (0 = today), null if none in window. */
export function lastActiveDays(activity: EmployeeActivityWindow | undefined): number | null {
  if (!activity) return null;
  for (let i = activity.buckets.length - 1; i >= 0; i--) {
    if (activity.buckets[i].total > 0) return activity.buckets.length - 1 - i;
  }
  return null;
}

export function isEmployeeArchived(emp: Pick<TeamEmployeeDetail, "status" | "archived_at">): boolean {
  return Boolean(emp.archived_at) || emp.status === "archived";
}

export function isEmployeeOwner(emp: TeamEmployeeDetail, currentUserId?: string | null): boolean {
  if (typeof emp.is_owner === "boolean") return emp.is_owner;
  if (currentUserId && emp.owner_id) return emp.owner_id === currentUserId;
  return true;
}

/** Upstream `EmployeesPage.tsx:127-137`. */
export function employeeScopeCounts(
  employees: ReadonlyArray<TeamEmployeeDetail>,
  currentUserId?: string | null,
): { mine: number; all: number; archived: number } {
  const counts = { mine: 0, all: 0, archived: 0 };
  for (const emp of employees) {
    if (isEmployeeArchived(emp)) {
      counts.archived += 1;
    } else {
      counts.all += 1;
      if (isEmployeeOwner(emp, currentUserId)) counts.mine += 1;
    }
  }
  return counts;
}

/** Upstream `employees/activity.ts:110-114` (case-insensitive substring across name/display_name/description/owner_name/model). */
export function matchesEmployeeSearch(
  emp: Pick<TeamEmployeeDetail, "name" | "display_name" | "description" | "owner_name" | "role">,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [emp.display_name, emp.name, emp.description, emp.role, emp.owner_name].some(
    (field) => Boolean(field) && field!.toLowerCase().includes(q),
  );
}

export interface EmployeeListRow {
  employee: TeamEmployeeDetail;
  activity: EmployeeActivityWindow | undefined;
  runCount: number;
  lastActive: number | null;
}

export function filterEmployeeRows(
  employees: ReadonlyArray<TeamEmployeeDetail>,
  scope: EmployeeListScope,
  filters: EmployeeListFilters,
  search: string,
  currentUserId?: string | null,
): TeamEmployeeDetail[] {
  return employees.filter((e) => {
    const archived = isEmployeeArchived(e);
    if (scope === "archived") {
      if (!archived) return false;
    } else {
      if (archived) return false;
      if (scope === "mine" && !isEmployeeOwner(e, currentUserId)) return false;
    }
    if (filters.engine && e.engine !== filters.engine) return false;
    if (filters.access && (e.access ?? "space") !== filters.access) return false;
    if (filters.owners.length > 0 && (!e.owner_id || !filters.owners.includes(e.owner_id))) return false;
    if (filters.models.length > 0 && !filters.models.includes(e.model)) return false;
    return matchesEmployeeSearch(e, search);
  });
}

/** Upstream `employees/activity.ts:176-188`. */
export function sortEmployeeRows(
  rows: ReadonlyArray<EmployeeListRow>,
  field: EmployeeSortField,
  direction: EmployeeSortDirection,
): EmployeeListRow[] {
  const dir = direction === "asc" ? 1 : -1;
  const byName = (a: EmployeeListRow, b: EmployeeListRow) =>
    (a.employee.display_name || a.employee.name).localeCompare(b.employee.display_name || b.employee.name);
  return [...rows].sort((a, b) => {
    if (field === "name") return byName(a, b) * dir;
    if (field === "runs") return (a.runCount - b.runCount) * dir || byName(a, b);
    if (field === "created") {
      const at = Date.parse(a.employee.created_at ?? "") || 0;
      const bt = Date.parse(b.employee.created_at ?? "") || 0;
      return (at - bt) * dir || byName(a, b);
    }
    const av = a.lastActive ?? Number.POSITIVE_INFINITY;
    const bv = b.lastActive ?? Number.POSITIVE_INFINITY;
    const byDays = direction === "desc" ? av - bv : bv - av;
    return (Number.isNaN(byDays) ? 0 : byDays) || b.runCount - a.runCount || byName(a, b);
  });
}

// ---------------------------------------------------------------------------
// 3. Employee Detail Navigation (`EmployeeDetailPage.tsx:105-119`, NO `integrations`)
// ---------------------------------------------------------------------------

export type EmployeeDetailSection = "overview" | "work" | "capabilities" | "workspace" | "settings";
export type EmployeeDetailTab =
  | "overview"
  | "work"
  | "instructions"
  | "skills"
  | "mcp"
  | "tools"
  | "workspace"
  | "general"
  | "access"
  | "env"
  | "ssh"
  | "history";

/**
 * Upstream `EmployeeDetailPage.tsx:109-113` with AWB Hide List / ADR-0039 enforcement:
 * `integrations` (IM channels/bots) is strictly excluded.
 */
export function employeeSectionViews(
  section: EmployeeDetailSection,
  canManage: boolean,
): EmployeeDetailTab[] {
  if (section === "capabilities") return ["instructions", "skills", "mcp", "tools"];
  if (section === "settings") {
    return canManage ? ["general", "access", "env", "ssh", "history"] : ["general", "access", "history"];
  }
  return [section];
}

export function employeeSectionOf(tab: EmployeeDetailTab): EmployeeDetailSection {
  if (tab === "instructions" || tab === "skills" || tab === "mcp" || tab === "tools") {
    return "capabilities";
  }
  if (tab === "general" || tab === "access" || tab === "env" || tab === "ssh" || tab === "history") {
    return "settings";
  }
  return tab;
}

export function employeeVisibleSections(canManage: boolean): EmployeeDetailSection[] {
  return canManage
    ? ["overview", "work", "capabilities", "workspace", "settings"]
    : ["overview", "work", "capabilities", "settings"];
}

// ---------------------------------------------------------------------------
// 4. Team Chat Pure Helpers (`chat/model.ts`, `chat/useChatData.ts`, `ChatPage.tsx`)
// ---------------------------------------------------------------------------

/** Upstream `chat/useChatData.ts:17`: non-archived employees user can invoke. */
export function usableChatEmployees(employees: ReadonlyArray<TeamEmployeeDetail>): TeamEmployeeDetail[] {
  return employees.filter((e) => !isEmployeeArchived(e) && e.can_invoke !== false);
}

/** Upstream `chat/useChatData.ts:42-51`: last used -> built-in Beatrice -> first usable. */
export function defaultChatEmployee(
  spaceId: string,
  employees: ReadonlyArray<TeamEmployeeDetail>,
  rememberedOverride?: string | null,
): string | null {
  const usable = usableChatEmployees(employees);
  const remembered = rememberedOverride !== undefined ? rememberedOverride : getLastChatEmployee(spaceId);
  return (
    usable.find((e) => e.id === remembered)?.id ??
    usable.find((e) => e.system_key === "beatrice")?.id ??
    usable[0]?.id ??
    null
  );
}

/** Upstream `chat/model.ts:187-195`: Pinned by pinned_at desc, Recent & Archived by updated_at desc. */
export function groupTeamChats(chats: ReadonlyArray<TeamChatSession>): {
  pinned: TeamChatSession[];
  recent: TeamChatSession[];
  archived: TeamChatSession[];
} {
  const isArchived = (c: TeamChatSession) => c.status === "archived" || Boolean(c.archived);
  const byRecent = (a: TeamChatSession, b: TeamChatSession) =>
    (b.updated_at ?? "").localeCompare(a.updated_at ?? "");
  const active = chats.filter((c) => !isArchived(c));
  return {
    pinned: active
      .filter((c) => Boolean(c.pinned))
      .sort((a, b) => (b.pinned_at ?? b.updated_at ?? "").localeCompare(a.pinned_at ?? a.updated_at ?? "")),
    recent: active.filter((c) => !c.pinned).sort(byRecent),
    archived: chats.filter(isArchived).sort(byRecent),
  };
}

/** Upstream `ChatPage.tsx:68-75`: next non-archived neighbor after archiving the active chat. */
export function nextChatAfterArchive(
  chats: ReadonlyArray<TeamChatSession>,
  archivedChatId: string,
): TeamChatSession | null {
  const groups = groupTeamChats(
    chats.map((c) => (c.id === archivedChatId ? { ...c, archived: false, status: "active" } : c)),
  );
  const list = [...groups.pinned, ...groups.recent];
  const idx = list.findIndex((c) => c.id === archivedChatId);
  if (idx < 0) return list[0] ?? null;
  return list[idx + 1] ?? list[idx - 1] ?? null;
}

/** Upstream `chat/useChatData.ts:54-62`: active run per chat wins over queued/deferred. */
export function headChatRuns(
  list: ReadonlyArray<{ run_id: string; status: string; chat_id: string }>,
): Map<string, string> {
  const out = new Map<string, { runId: string; active: boolean }>();
  for (const r of list) {
    const active = r.status !== "queued" && r.status !== "deferred";
    const cur = out.get(r.chat_id);
    if (!cur || (active && !cur.active)) {
      out.set(r.chat_id, { runId: r.run_id, active });
    }
  }
  return new Map([...out].map(([chatId, v]) => [chatId, v.runId]));
}

/** Upstream `chat/model.ts:260-271`. */
export type ChatRunStage = "retrying" | "queued" | "waiting" | "starting" | "agent";

export function pickChatStage(
  status: string | null | undefined,
  agentStatus: string | null,
): ChatRunStage {
  if (status === "deferred") return "retrying";
  if (status === "waiting_local_directory") return "waiting";
  if (status === "queued") return "queued";
  return agentStatus ? "agent" : "starting";
}

/** Upstream `chat/model.ts:226-236`. */
export function toChatPreview(content: string): string {
  return content
    .replace(new RegExp(TEAM_MENTION_RE.source, "g"), "$1")
    .replace(new RegExp(TEAM_SLASH_SKILL_RE.source, "g"), "/$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*`>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ChatIssueRef {
  id: string;
  identifier: string;
  title: string;
}

/** Upstream `chat/model.ts:207-209`. */
export function withChatIssueRef(ref: ChatIssueRef, text: string): string {
  return `${mentionMarkdown("issue", ref.id, `${ref.identifier} ${ref.title}`)}\n\n${text}`;
}

const LEADING_ISSUE_REF_RE = /^\[([^\]]+)\]\(mention:\/\/issue\/([0-9A-Za-z_-]+)\)\s*/;

/** Upstream `chat/model.ts:214-217`. */
export function splitChatIssueRef(content: string): {
  ref: { id: string; label: string } | null;
  text: string;
} {
  const m = LEADING_ISSUE_REF_RE.exec(content);
  return m
    ? { ref: { id: m[2], label: m[1] }, text: content.slice(m[0].length) }
    : { ref: null, text: content };
}

/** Upstream `chat/model.ts:239-245`. */
export function formatChatListTime(iso: string, locale: string, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString(locale, { month: "numeric", day: "numeric" });
  }
  return d.toLocaleDateString(locale);
}

export type ChatBlockedReason = "archived" | "employeeArchived" | "noAccess" | "noEmployee" | null;

/** Upstream `ChatWindow.tsx:380-394`. */
export function chatBlockedReason(
  chat: TeamChatSession | null,
  employee: TeamEmployeeDetail | undefined,
): ChatBlockedReason {
  if (chat) {
    if (chat.status === "archived" || chat.archived) return "archived";
    if (chat.employee_archived || (employee && isEmployeeArchived(employee))) return "employeeArchived";
    if (chat.can_invoke === false || employee?.can_invoke === false) return "noAccess";
    return null;
  }
  if (!employee) return "noEmployee";
  if (isEmployeeArchived(employee)) return "employeeArchived";
  if (employee.can_invoke === false) return "noAccess";
  return null;
}

// ---------------------------------------------------------------------------
// 5. Account-Scoped Persistence (Generation-Guarded)
// ---------------------------------------------------------------------------

const EMP_VIEW_STORAGE_SUFFIX = "team.employees.views";
const CHAT_LAST_EMP_STORAGE_SUFFIX = "team.chat.lastEmployee";
const CHAT_DRAFTS_STORAGE_SUFFIX = "team.chat.drafts";

export interface TeamChatDraftEntry {
  content: string;
  updatedAt: number;
  pendingRequestId?: string;
  pendingSignature?: string;
}

export const employeeListViewBySpace = signal<Record<string, EmployeeListViewPrefs>>({});
export const lastChatEmployeeBySpace = signal<Record<string, string>>({});
export const teamChatDrafts = signal<Record<string, TeamChatDraftEntry>>({});

let batch4PrefGen = 0;

function keyFor(suffix: string, explicitOwner?: string): string {
  return scopedStorageKey(suffix, explicitOwner) ?? `beatrice.${suffix}`;
}

export function getEmployeeListView(spaceId: string): EmployeeListViewPrefs {
  const saved = employeeListViewBySpace()[spaceId];
  if (!saved) return DEFAULT_EMP_LIST_VIEW;
  return {
    sortField: EMP_SORT_FIELDS.includes(saved.sortField) ? saved.sortField : DEFAULT_EMP_LIST_VIEW.sortField,
    sortDirection: saved.sortDirection === "asc" ? "asc" : "desc",
    hidden: Array.isArray(saved.hidden)
      ? saved.hidden.filter((k): k is EmployeeColumnKey => (EMP_COLUMN_KEYS as readonly string[]).includes(k))
      : DEFAULT_EMP_LIST_VIEW.hidden,
  };
}

export async function saveEmployeeListView(
  spaceId: string,
  view: EmployeeListViewPrefs,
  explicitOwner?: string,
): Promise<void> {
  if (!spaceId) return;
  const next = { ...employeeListViewBySpace(), [spaceId]: view };
  employeeListViewBySpace.set(next);
  try {
    await Storage.setItem(keyFor(EMP_VIEW_STORAGE_SUFFIX, explicitOwner), JSON.stringify(next));
  } catch (err) {
    reportSilentError("team.employees.view.save", err);
  }
}

export function getLastChatEmployee(spaceId: string): string | null {
  if (!spaceId) return null;
  return lastChatEmployeeBySpace()[spaceId] ?? null;
}

export async function rememberChatEmployee(
  spaceId: string,
  employeeId: string,
  explicitOwner?: string,
): Promise<void> {
  if (!spaceId || !employeeId) return;
  const next = { ...lastChatEmployeeBySpace(), [spaceId]: employeeId };
  lastChatEmployeeBySpace.set(next);
  try {
    await Storage.setItem(keyFor(CHAT_LAST_EMP_STORAGE_SUFFIX, explicitOwner), JSON.stringify(next));
  } catch (err) {
    reportSilentError("team.chat.lastEmployee.save", err);
  }
}

export function teamChatDraftKey(spaceId: string, chatId: string | null): string {
  return `${spaceId}:${chatId || "new"}`;
}

export function getTeamChatDraft(draftKey: string): TeamChatDraftEntry | null {
  const entry = teamChatDrafts()[draftKey];
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > CHAT_DRAFT_TTL_MS) return null;
  return entry;
}

export async function saveTeamChatDraft(
  draftKey: string,
  content: string,
  explicitOwner?: string,
): Promise<void> {
  const cur = { ...teamChatDrafts() };
  const prev = cur[draftKey];
  if (!content.trim()) {
    delete cur[draftKey];
  } else {
    cur[draftKey] = {
      content,
      updatedAt: Date.now(),
      pendingRequestId: prev?.pendingRequestId,
      pendingSignature: prev?.pendingSignature,
    };
  }
  teamChatDrafts.set(cur);
  try {
    await Storage.setItem(keyFor(CHAT_DRAFTS_STORAGE_SUFFIX, explicitOwner), JSON.stringify(cur));
  } catch (err) {
    reportSilentError("team.chat.drafts.save", err);
  }
}

export async function getOrCreateChatRequestId(
  draftKey: string,
  signature: string,
  explicitOwner?: string,
): Promise<string> {
  const cur = { ...teamChatDrafts() };
  const prev = cur[draftKey];
  if (prev?.pendingRequestId && prev.pendingSignature === signature) {
    return prev.pendingRequestId;
  }
  const reqId = `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  cur[draftKey] = {
    content: prev?.content ?? "",
    updatedAt: Date.now(),
    pendingRequestId: reqId,
    pendingSignature: signature,
  };
  teamChatDrafts.set(cur);
  try {
    await Storage.setItem(keyFor(CHAT_DRAFTS_STORAGE_SUFFIX, explicitOwner), JSON.stringify(cur));
  } catch (err) {
    reportSilentError("team.chat.drafts.requestId", err);
  }
  return reqId;
}

export async function clearTeamChatDraft(draftKey: string, explicitOwner?: string): Promise<void> {
  const cur = { ...teamChatDrafts() };
  if (!(draftKey in cur)) return;
  delete cur[draftKey];
  teamChatDrafts.set(cur);
  try {
    await Storage.setItem(keyFor(CHAT_DRAFTS_STORAGE_SUFFIX, explicitOwner), JSON.stringify(cur));
  } catch (err) {
    reportSilentError("team.chat.drafts.clear", err);
  }
}

export function resetEmployeesChatPrefs(): void {
  batch4PrefGen += 1;
  employeeListViewBySpace.set({});
  lastChatEmployeeBySpace.set({});
  teamChatDrafts.set({});
}

export async function loadEmployeesChatPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++batch4PrefGen;
  const vKey = keyFor(EMP_VIEW_STORAGE_SUFFIX, explicitOwner);
  const eKey = keyFor(CHAT_LAST_EMP_STORAGE_SUFFIX, explicitOwner);
  const dKey = keyFor(CHAT_DRAFTS_STORAGE_SUFFIX, explicitOwner);
  try {
    const [rawViews, rawLastEmp, rawDrafts] = await Promise.all([
      Storage.getItem(vKey),
      Storage.getItem(eKey),
      Storage.getItem(dKey),
    ]);
    if (gen !== batch4PrefGen) return;
    if (rawViews) {
      const parsed = JSON.parse(rawViews) as Record<string, EmployeeListViewPrefs>;
      if (parsed && typeof parsed === "object") employeeListViewBySpace.set(parsed);
    } else {
      employeeListViewBySpace.set({});
    }
    if (rawLastEmp) {
      const parsed = JSON.parse(rawLastEmp) as Record<string, string>;
      if (parsed && typeof parsed === "object") lastChatEmployeeBySpace.set(parsed);
    } else {
      lastChatEmployeeBySpace.set({});
    }
    if (rawDrafts) {
      const parsed = JSON.parse(rawDrafts) as Record<string, TeamChatDraftEntry>;
      if (parsed && typeof parsed === "object") {
        const now = Date.now();
        const fresh: Record<string, TeamChatDraftEntry> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v.content === "string" && typeof v.updatedAt === "number" && now - v.updatedAt <= CHAT_DRAFT_TTL_MS) {
            fresh[k] = v;
          }
        }
        teamChatDrafts.set(fresh);
      }
    } else {
      teamChatDrafts.set({});
    }
  } catch (err) {
    reportSilentError("team.employeesChat.prefs.load", err);
  }
}
