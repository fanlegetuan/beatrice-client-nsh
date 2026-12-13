/**
 * Pure models & account-isolated persistence for M6 Batch 5 (Team Org Directory Pages):
 *   - `M6:team/GoalsPage` (`features/team/pages/GoalsPage.tsx`, `goals/model.ts`)
 *   - `M6:team/ProjectsPage` (`features/team/pages/ProjectsPage.tsx`, `projects/model.ts`)
 *   - `M6:team/ProjectFilesPage` (`features/team/pages/ProjectFilesPage.tsx`) — strictly ZERO SVN per ADR-0039
 *   - `M6:team/AutopilotsPage` (`features/team/pages/AutopilotsPage.tsx`, `autopilots/autopilotData.ts`)
 *   - `M6:team/SquadsPage` (`features/team/pages/SquadsPage.tsx`, `squads/squadData.ts`)
 *   - `M6:team/SkillsPage` (`features/team/pages/SkillsPage.tsx`, `skills/skills.ts`)
 *   - `M6:team/UsagePage` (`features/team/pages/UsagePage.tsx`, `usage/model.ts`)
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { ProjectCloudFileEntry, ProjectFileVersionItem, SpaceUsageTotalsFields, TeamProjectResource } from "../../transport/teamP1Client";
import type {
  TeamAutopilotItem,
  TeamGoalItem,
  TeamProjectDetail,
  TeamSkillItem,
  TeamSquadDetail,
} from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. Goals (`goals/model.ts`, `GoalsPage.tsx`)
// ---------------------------------------------------------------------------

export const GOAL_GROUP_ORDER = ["paused", "running", "achieved", "cancelled"] as const;
export type GoalGroupKey = (typeof GOAL_GROUP_ORDER)[number];

/** Upstream `goals/model.ts:322-323`: paused/waiting or running+halted => "paused" group first. */
export function isGoalHalted(goal: Pick<TeamGoalItem, "status" | "paused" | "situation">): boolean {
  if (goal.status === "paused" || goal.status === "waiting") return true;
  if (goal.status === "running" || goal.status === "active") {
    return Boolean(goal.paused) || Boolean(goal.situation);
  }
  return false;
}

export function goalGroupOf(goal: Pick<TeamGoalItem, "status" | "paused" | "situation">): GoalGroupKey {
  if (isGoalHalted(goal)) return "paused";
  if (goal.status === "achieved") return "achieved";
  if (goal.status === "cancelled") return "cancelled";
  return "running";
}

/** Upstream `goals/model.ts:327-337`: paused first -> running -> achieved -> cancelled; non-empty groups only; updated_at desc within group. */
export function groupGoals(goals: ReadonlyArray<TeamGoalItem>): Array<{ group: GoalGroupKey; goals: TeamGoalItem[] }> {
  const buckets: Record<GoalGroupKey, TeamGoalItem[]> = {
    paused: [],
    running: [],
    achieved: [],
    cancelled: [],
  };
  for (const g of goals) buckets[goalGroupOf(g)].push(g);
  return GOAL_GROUP_ORDER
    .map((group) => ({
      group,
      goals: buckets[group].sort(
        (a, b) => (Date.parse(b.updated_at ?? "") || 0) - (Date.parse(a.updated_at ?? "") || 0),
      ),
    }))
    .filter((entry) => entry.goals.length > 0);
}

/** Upstream `goals/model.ts:307-310`: calendar days until due date (0 = today, negative = overdue). */
export function goalDaysUntil(due: string, now = new Date()): number | null {
  const parts = due.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  return Math.round(
    (Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000,
  );
}

// ---------------------------------------------------------------------------
// 2. Projects (`ProjectsPage.tsx`, `projects/model.ts`)
// ---------------------------------------------------------------------------

export const PROJECT_STATUSES = ["planned", "in_progress", "paused", "completed", "cancelled"] as const;
export const PROJECT_PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export const PROJECT_SORTS = [
  "name",
  "priority",
  "status",
  "progress",
  "start_date",
  "due_date",
  "created_at",
  "last_activity_at",
] as const;
export const PROJECT_COLUMNS = [
  "priority",
  "progress",
  "lead",
  "issues",
  "start_date",
  "due_date",
  "created_at",
  "last_activity_at",
] as const;
export const PROJECT_GROUPS = ["none", "status", "priority", "lead"] as const;

export type ProjectSortField = (typeof PROJECT_SORTS)[number];
export type ProjectColumnKey = (typeof PROJECT_COLUMNS)[number];
export type ProjectGroupKey = (typeof PROJECT_GROUPS)[number];
export type ProjectViewMode = "table" | "board";

export const PROJECT_SORT_DEFAULT_DIR: Record<ProjectSortField, "asc" | "desc"> = {
  name: "asc",
  priority: "desc",
  status: "asc",
  progress: "desc",
  created_at: "desc",
  start_date: "asc",
  due_date: "asc",
  last_activity_at: "desc",
};

export interface ProjectListViewPrefs {
  sort: ProjectSortField;
  dir: "asc" | "desc";
  hidden: ProjectColumnKey[];
  mode: ProjectViewMode;
  group: ProjectGroupKey;
  statusFilter: string;
  priorityFilter: string;
}

/** Upstream `ProjectsPage.tsx:116-117`. */
export const DEFAULT_PROJECT_LIST_VIEW: ProjectListViewPrefs = {
  sort: "created_at",
  dir: "desc",
  hidden: ["start_date", "due_date", "last_activity_at"],
  mode: "table",
  group: "none",
  statusFilter: "",
  priorityFilter: "",
};

const PROJECT_PRIORITY_ORDER: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 };
const PROJECT_STATUS_ORDER: Record<string, number> = {
  planned: 0,
  in_progress: 1,
  active: 1,
  paused: 2,
  completed: 3,
  cancelled: 4,
};

export function normalizeProjectStatus(status: string): string {
  return status === "active" ? "in_progress" : status;
}

export function projectProgressRatio(p: TeamProjectDetail): number {
  const total = Math.max(0, (p.issue_count ?? p.open_issues) - (p.cancelled_count ?? 0));
  if (total <= 0) return -1;
  return (p.done_count ?? 0) / total;
}

export function filterAndSortProjects(
  projects: ReadonlyArray<TeamProjectDetail>,
  query: string,
  view: ProjectListViewPrefs,
  showArchived: boolean,
): TeamProjectDetail[] {
  const q = query.trim().toLowerCase();
  const filtered = projects.filter((p) => {
    const isArch = Boolean(p.archived_at);
    if (showArchived !== isArch) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.summary.toLowerCase().includes(q)) return false;
    if (view.statusFilter && normalizeProjectStatus(p.status) !== view.statusFilter) return false;
    if (view.priorityFilter && (p.priority ?? "none") !== view.priorityFilter) return false;
    return true;
  });
  const mul = view.dir === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const val = (p: TeamProjectDetail): string | number | null => {
      switch (view.sort) {
        case "priority":
          return PROJECT_PRIORITY_ORDER[p.priority ?? "none"] ?? 0;
        case "status":
          return PROJECT_STATUS_ORDER[p.status] ?? 99;
        case "progress":
          return projectProgressRatio(p);
        case "created_at":
          return Date.parse(p.created_at ?? "") || 0;
        case "last_activity_at":
          return Date.parse(p.last_activity_at ?? p.created_at ?? "") || 0;
        case "start_date":
          return p.start_date ?? null;
        case "due_date":
          return p.due_date ?? null;
        default:
          return p.name;
      }
    };
    const av = val(a);
    const bv = val(b);
    if (av === null && bv === null) return a.name.localeCompare(b.name);
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
    return cmp !== 0 ? cmp * mul : a.name.localeCompare(b.name);
  });
}

export function groupProjects(
  projects: ReadonlyArray<TeamProjectDetail>,
  grouping: ProjectGroupKey,
): Array<{ key: string; rows: TeamProjectDetail[] }> {
  if (grouping === "none") return [{ key: "", rows: [...projects] }];
  const keyOf = (p: TeamProjectDetail) =>
    grouping === "status"
      ? normalizeProjectStatus(p.status)
      : grouping === "priority"
        ? (p.priority ?? "none")
        : p.lead_name || "unassigned";
  const keys =
    grouping === "status"
      ? [...PROJECT_STATUSES]
      : grouping === "priority"
        ? [...PROJECT_PRIORITIES]
        : [...new Set(projects.map(keyOf))];
  return keys.map((key) => ({ key, rows: projects.filter((p) => keyOf(p) === key) }));
}

// ---------------------------------------------------------------------------
// 3. Project Files (`ProjectFilesPage.tsx`, strictly ZERO SVN per ADR-0039)
// ---------------------------------------------------------------------------

/** ADR-0039 red line: ONLY `awb` (shared/git) and `ssh` are browsable; `svn` is strictly forbidden. */
export function isBrowsableProjectResource(res: Pick<TeamProjectResource, "kind" | "ref"> | null | undefined): boolean {
  if (!res) return false;
  if ((res.kind as string) === "svn") return false;
  if (res.kind === "ssh") return true;
  if (res.kind === "awb") {
    const src = res.ref?.source;
    return src === "shared" || src === "git" || src === "new";
  }
  return false;
}

export function projectResourceKind(res: Pick<TeamProjectResource, "kind" | "ref">): "shared" | "git" | "ssh" {
  if (res.kind === "ssh") return "ssh";
  return res.ref?.source === "shared" ? "shared" : "git";
}

/** Upstream `ProjectFilesPage.tsx:532`. */
export function isValidProjectFileName(name: string): boolean {
  return Boolean(name.trim()) && !/[\\/]/.test(name);
}

export function projectFileBreadcrumbs(relPath: string): string[] {
  return relPath
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Folders first sorted alphabetically, then files sorted alphabetically. */
export function sortProjectFileEntries(entries: ReadonlyArray<ProjectCloudFileEntry>): ProjectCloudFileEntry[] {
  return [...entries].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/** Filter flat Demo entries to direct children of `relPath`, or pass through Real per-dir entries cleanly. */
export function filterEntriesForDirectory(
  entries: ReadonlyArray<ProjectCloudFileEntry>,
  relPath: string,
  flatDemoMode: boolean,
): ProjectCloudFileEntry[] {
  if (!flatDemoMode) return sortProjectFileEntries(entries);
  const prefix = relPath ? `${relPath}/` : "";
  const direct = entries.filter((e) => {
    if (!prefix) return !e.path.includes("/");
    if (!e.path.startsWith(prefix)) return false;
    const rest = e.path.slice(prefix.length);
    return rest.length > 0 && !rest.includes("/");
  });
  return sortProjectFileEntries(direct);
}

/** Upstream `ProjectFilesPage.tsx:581`: exclude `delete` and `moved` history records. */
export function visibleFileVersions(versions: ReadonlyArray<ProjectFileVersionItem>): ProjectFileVersionItem[] {
  return versions.filter((v) => v.action !== "delete" && v.action !== "moved");
}

/** Upstream `skills/skills.ts` formatBytes. */
export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// ---------------------------------------------------------------------------
// 4. Autopilots (`AutopilotsPage.tsx`)
// ---------------------------------------------------------------------------

export const AUTOPILOT_SCOPES = ["all", "active", "paused"] as const;
export const AUTOPILOT_SORTS = ["name", "lastRun", "nextRun", "created"] as const;
export const AUTOPILOT_HIDEABLE_COLS = ["assignee", "trigger", "lastRun", "nextRun", "mode", "creator", "created"] as const;

export type AutopilotScope = (typeof AUTOPILOT_SCOPES)[number];
export type AutopilotSortField = (typeof AUTOPILOT_SORTS)[number];
export type AutopilotColumnKey = (typeof AUTOPILOT_HIDEABLE_COLS)[number];

export const AUTOPILOT_SORT_DEFAULT_DIR: Record<AutopilotSortField, "asc" | "desc"> = {
  name: "asc",
  lastRun: "desc",
  nextRun: "asc",
  created: "desc",
};

export interface AutopilotListViewPrefs {
  scope: AutopilotScope;
  sort: AutopilotSortField;
  dir: "asc" | "desc";
  hidden: AutopilotColumnKey[];
  modeFilter: "" | "create_issue" | "run_only";
  triggerFilter: "" | "schedule" | "webhook";
}

export const DEFAULT_AUTOPILOT_LIST_VIEW: AutopilotListViewPrefs = {
  scope: "all",
  sort: "lastRun",
  dir: "desc",
  hidden: [],
  modeFilter: "",
  triggerFilter: "",
};

export function autopilotStatusOf(a: Pick<TeamAutopilotItem, "status" | "enabled">): "active" | "paused" | "archived" {
  if (a.status === "archived" || a.status === "paused" || a.status === "active") return a.status;
  return a.enabled ? "active" : "paused";
}

export function autopilotScopeCounts(items: ReadonlyArray<TeamAutopilotItem>): Record<AutopilotScope, number> {
  const c = { all: 0, active: 0, paused: 0 };
  for (const a of items) {
    c.all += 1;
    const st = autopilotStatusOf(a);
    if (st === "active") c.active += 1;
    else if (st === "paused") c.paused += 1;
  }
  return c;
}

/** Upstream `AutopilotsPage.tsx:99-101`: missing next_run_at ALWAYS sorts last regardless of direction; missing last_run_at = 0. */
export function filterAndSortAutopilots(
  items: ReadonlyArray<TeamAutopilotItem>,
  view: AutopilotListViewPrefs,
): TeamAutopilotItem[] {
  const kept = items.filter((a) => {
    const st = autopilotStatusOf(a);
    if (view.scope !== "all" && st !== view.scope) return false;
    if (view.modeFilter && (a.execution_mode ?? "create_issue") !== view.modeFilter) return false;
    if (view.triggerFilter && !(a.trigger_kinds ?? ["schedule"]).includes(view.triggerFilter)) return false;
    return true;
  });
  const mul = view.dir === "asc" ? 1 : -1;
  return [...kept].sort((a, b) => {
    if (view.sort === "nextRun") {
      const at = a.next_run_at ? Date.parse(a.next_run_at) : null;
      const bt = b.next_run_at ? Date.parse(b.next_run_at) : null;
      if (at === null && bt === null) return a.name.localeCompare(b.name);
      if (at === null) return 1;
      if (bt === null) return -1;
      return at !== bt ? (at - bt) * mul : a.name.localeCompare(b.name);
    }
    if (view.sort === "lastRun") {
      const at = a.last_run_at ? Date.parse(a.last_run_at) : 0;
      const bt = b.last_run_at ? Date.parse(b.last_run_at) : 0;
      return at !== bt ? (at - bt) * mul : a.name.localeCompare(b.name);
    }
    if (view.sort === "created") {
      const at = a.created_at ? Date.parse(a.created_at) : 0;
      const bt = b.created_at ? Date.parse(b.created_at) : 0;
      return at !== bt ? (at - bt) * mul : a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name) * mul;
  });
}

// ---------------------------------------------------------------------------
// 5. Squads (`SquadsPage.tsx`)
// ---------------------------------------------------------------------------

export const SQUAD_SCOPES = ["mine", "all", "archived"] as const;
export const SQUAD_SORTS = ["name", "members", "created"] as const;
export const SQUAD_COLUMNS = ["members", "creator", "created"] as const;

export type SquadScope = (typeof SQUAD_SCOPES)[number];
export type SquadSortField = (typeof SQUAD_SORTS)[number];
export type SquadColumnKey = (typeof SQUAD_COLUMNS)[number];

export const SQUAD_SORT_DEFAULT_DIR: Record<SquadSortField, "asc" | "desc"> = {
  name: "asc",
  members: "desc",
  created: "desc",
};

export interface SquadListViewPrefs {
  sort: SquadSortField;
  dir: "asc" | "desc";
  hidden: SquadColumnKey[];
  leaderFilter: string;
}

export const DEFAULT_SQUAD_LIST_VIEW: SquadListViewPrefs = {
  sort: "name",
  dir: "asc",
  hidden: [],
  leaderFilter: "",
};

export function squadScopeCounts(
  squads: ReadonlyArray<TeamSquadDetail>,
  myUserId?: string | null,
): Record<SquadScope, number> {
  const c = { mine: 0, all: 0, archived: 0 };
  for (const s of squads) {
    if (s.archived_at) c.archived += 1;
    else {
      c.all += 1;
      if (myUserId && s.creator_id === myUserId) c.mine += 1;
    }
  }
  return c;
}

export function filterAndSortSquads(
  squads: ReadonlyArray<TeamSquadDetail>,
  scope: SquadScope,
  view: SquadListViewPrefs,
  myUserId?: string | null,
): TeamSquadDetail[] {
  const kept = squads.filter((s) => {
    const arch = Boolean(s.archived_at);
    if (scope === "archived") {
      if (!arch) return false;
    } else {
      if (arch) return false;
      if (scope === "mine" && (!myUserId || s.creator_id !== myUserId)) return false;
    }
    if (view.leaderFilter && s.leader_id !== view.leaderFilter) return false;
    return true;
  });
  const mul = view.dir === "asc" ? 1 : -1;
  return [...kept].sort((a, b) => {
    if (view.sort === "members") {
      const diff = (a.member_count ?? a.member_ids.length) - (b.member_count ?? b.member_ids.length);
      return diff !== 0 ? diff * mul : a.name.localeCompare(b.name);
    }
    if (view.sort === "created") {
      const diff = (Date.parse(a.created_at ?? "") || 0) - (Date.parse(b.created_at ?? "") || 0);
      return diff !== 0 ? diff * mul : a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name) * mul;
  });
}

// ---------------------------------------------------------------------------
// 6. Skills (`SkillsPage.tsx`, `skills/skills.ts`)
// ---------------------------------------------------------------------------

export const SKILL_SORTS = ["name", "usedBy", "updated", "created"] as const;
export const SKILL_COLUMNS = ["usedBy", "source", "createdBy", "updated", "created"] as const;
export const SKILL_REFRESHABLE_ORIGINS = ["github", "skills_sh", "clawhub"] as const;

export type SkillSortField = (typeof SKILL_SORTS)[number];
export type SkillColumnKey = (typeof SKILL_COLUMNS)[number];

export const SKILL_SORT_DEFAULT_DIR: Record<SkillSortField, "asc" | "desc"> = {
  name: "asc",
  usedBy: "desc",
  updated: "desc",
  created: "desc",
};

export interface SkillListViewPrefs {
  sort: SkillSortField;
  dir: "asc" | "desc";
  hidden: SkillColumnKey[];
  usageFilter: "" | "used" | "unused";
  originFilter: string;
}

/** Upstream `SkillsPage.tsx:77`: `created` column hidden by default. */
export const DEFAULT_SKILL_LIST_VIEW: SkillListViewPrefs = {
  sort: "updated",
  dir: "desc",
  hidden: ["created"],
  usageFilter: "",
  originFilter: "",
};

/** Upstream `SkillsPage.tsx:115`: only github / skills_sh / clawhub with can_manage are refreshable. */
export function isSkillUpdatable(s: Pick<TeamSkillItem, "can_manage" | "origin">): boolean {
  if (s.can_manage === false || !s.origin?.type) return false;
  return (SKILL_REFRESHABLE_ORIGINS as readonly string[]).includes(s.origin.type);
}

export function filterAndSortSkills(
  skills: ReadonlyArray<TeamSkillItem>,
  query: string,
  view: SkillListViewPrefs,
): TeamSkillItem[] {
  const q = query.trim().toLowerCase();
  const kept = skills.filter((s) => {
    if (q && !s.name.toLowerCase().includes(q) && !s.description.toLowerCase().includes(q)) return false;
    const count = s.employee_count ?? 0;
    if (view.usageFilter === "used" && count <= 0) return false;
    if (view.usageFilter === "unused" && count > 0) return false;
    if (view.originFilter && (s.origin?.type ?? "manual") !== view.originFilter) return false;
    return true;
  });
  const mul = view.dir === "asc" ? 1 : -1;
  return [...kept].sort((a, b) => {
    if (view.sort === "usedBy") {
      const diff = (a.employee_count ?? 0) - (b.employee_count ?? 0);
      return diff !== 0 ? diff * mul : a.name.localeCompare(b.name);
    }
    if (view.sort === "updated") {
      const diff = (Date.parse(a.updated_at) || 0) - (Date.parse(b.updated_at) || 0);
      return diff !== 0 ? diff * mul : a.name.localeCompare(b.name);
    }
    if (view.sort === "created") {
      const diff = (Date.parse(a.created_at ?? "") || 0) - (Date.parse(b.created_at ?? "") || 0);
      return diff !== 0 ? diff * mul : a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name) * mul;
  });
}

// ---------------------------------------------------------------------------
// 7. Usage (`UsagePage.tsx`, `usage/model.ts`)
// ---------------------------------------------------------------------------

export const USAGE_TIME_RANGES = [1, 7, 30, 90, 180] as const;
export type UsageTimeRange = (typeof USAGE_TIME_RANGES)[number];
export type UsageMetric = "cost" | "tokens" | "time" | "runs";
export type UsageGrain = "daily" | "weekly";

export const USAGE_MIN_RATE_SAMPLE = 10;
export const USAGE_RESTRICTED_ID = "__restricted__";
export const USAGE_HIDDEN_CAUSES = ["restricted_employee", "private_chat", "deleted_chat", "limit"] as const;
export type UsageHiddenCause = (typeof USAGE_HIDDEN_CAUSES)[number];

/** Upstream `UsagePage.tsx:74-78`. */
export function grainsForDays(days: number): readonly UsageGrain[] {
  if (days <= 7) return ["daily"];
  if (days >= 180) return ["weekly"];
  return ["daily", "weekly"];
}

export function totalUsageTokens(u: Pick<SpaceUsageTotalsFields, "input_tokens" | "output_tokens" | "cache_read_tokens" | "cache_creation_tokens">): number {
  return (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_tokens ?? 0) + (u.cache_creation_tokens ?? 0);
}

export interface NormalizedUsageTotals {
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  total_seconds: number;
  run_count: number;
  failed_count: number;
  cancelled_count: number;
  issue_count: number;
}

export function sumUsageTotals(rows: ReadonlyArray<SpaceUsageTotalsFields>): NormalizedUsageTotals {
  const out: NormalizedUsageTotals = {
    cost_usd: 0,
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_seconds: 0,
    run_count: 0,
    failed_count: 0,
    cancelled_count: 0,
    issue_count: 0,
  };
  for (const r of rows) {
    out.cost_usd += r.cost_usd ?? 0;
    out.input_tokens += r.input_tokens ?? 0;
    out.output_tokens += r.output_tokens ?? 0;
    out.cache_read_tokens += r.cache_read_tokens ?? 0;
    out.cache_creation_tokens += r.cache_creation_tokens ?? 0;
    out.total_seconds += r.total_seconds ?? 0;
    out.run_count += r.run_count ?? 0;
    out.failed_count += r.failed_count ?? 0;
    out.cancelled_count += r.cancelled_count ?? 0;
    out.issue_count += r.issue_count ?? 0;
  }
  return out;
}

export function usageMetricValue(metric: UsageMetric, u: SpaceUsageTotalsFields | undefined): number {
  if (!u) return 0;
  if (metric === "cost") return u.cost_usd ?? 0;
  if (metric === "tokens") return totalUsageTokens(u);
  if (metric === "time") return u.total_seconds ?? 0;
  return u.run_count ?? 0;
}

/** Upstream `UsagePage.tsx:261,289`: tokens -> cost -> time -> runs. */
export function defaultUsageMetric(totals: NormalizedUsageTotals): UsageMetric {
  const order: UsageMetric[] = ["tokens", "cost", "time", "runs"];
  return order.find((m) => usageMetricValue(m, totals) > 0) ?? "tokens";
}

export function runBreakdownParts(u: SpaceUsageTotalsFields | undefined): [number, number, number] {
  if (!u) return [0, 0, 0];
  const failed = u.failed_count ?? 0;
  const cancelled = u.cancelled_count ?? 0;
  const completed = Math.max(0, (u.run_count ?? 0) - failed - cancelled);
  return [completed, failed, cancelled];
}

export interface UsageBucket {
  key: string;
  label: string;
  value: number;
  parts?: [number, number, number];
}

const FALLBACK_TZ_OFFSET_MINUTES: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  "Asia/Shanghai": 8 * 60,
  "Asia/Hong_Kong": 8 * 60,
  "Asia/Taipei": 8 * 60,
  "Asia/Singapore": 8 * 60,
  "Asia/Tokyo": 9 * 60,
  "Asia/Seoul": 9 * 60,
};

/** Upstream `usage/model.ts:139-144`: calendar day keys in viewer timezone (ascending). */
export function dayKeysWindow(days: number, today = new Date(), tz?: string): string[] {
  let y = today.getFullYear();
  let m = today.getMonth() + 1;
  let d = today.getDate();
  let resolved = false;
  let viewerTz = tz;
  if (!viewerTz && typeof Intl !== "undefined") {
    try {
      viewerTz = new Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
      viewerTz = undefined;
    }
  }
  if (viewerTz && typeof Intl !== "undefined") {
    try {
      const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: viewerTz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const resolvedTz = fmt.resolvedOptions?.().timeZone;
      if (!tz || !resolvedTz || resolvedTz === viewerTz || (viewerTz === "UTC" && resolvedTz === "UTC")) {
        const parts = fmt.formatToParts(today);
        const py = Number(parts.find((p) => p.type === "year")?.value);
        const pm = Number(parts.find((p) => p.type === "month")?.value);
        const pd = Number(parts.find((p) => p.type === "day")?.value);
        if (Number.isFinite(py) && Number.isFinite(pm) && Number.isFinite(pd)) {
          y = py;
          m = pm;
          d = pd;
          resolved = true;
        }
      }
    } catch {
      // Fall through to deterministic fallback below
    }
  }
  if (!resolved && tz && Object.prototype.hasOwnProperty.call(FALLBACK_TZ_OFFSET_MINUTES, tz)) {
    const shifted = new Date(today.getTime() + FALLBACK_TZ_OFFSET_MINUTES[tz] * 60_000);
    y = shifted.getUTCFullYear();
    m = shifted.getUTCMonth() + 1;
    d = shifted.getUTCDate();
  }
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    keys.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  return keys;
}

export function bucketizeUsage(
  keys: ReadonlyArray<string>,
  valueOf: (date: string) => number,
  grain: UsageGrain,
  partsOf?: (date: string) => [number, number, number],
): UsageBucket[] {
  const chunks =
    grain === "daily"
      ? keys.map((k) => [k])
      : Array.from({ length: Math.ceil(keys.length / 7) }, (_, i) => keys.slice(i * 7, i * 7 + 7));
  return chunks.map((chunk) => {
    const value = chunk.reduce((sum, k) => sum + valueOf(k), 0);
    if (!partsOf) return { key: chunk[0], label: chunk[0].slice(5), value };
    const parts: [number, number, number] = [0, 0, 0];
    for (const k of chunk) {
      const p = partsOf(k);
      parts[0] += p[0];
      parts[1] += p[1];
      parts[2] += p[2];
    }
    return { key: chunk[0], label: chunk[0].slice(5), value, parts };
  });
}

/** Upstream `usage/model.ts:181-186`: sort by failed count or failure rate (MIN_RATE_SAMPLE = 10 sinks low-sample rows). */
export function sortFailureOffenders<T extends { failed: number; total: number }>(
  rows: ReadonlyArray<T>,
  by: "failed" | "rate",
): T[] {
  const rate = (r: T) => (r.total > 0 ? r.failed / r.total : 0);
  if (by === "failed") return [...rows].sort((a, b) => b.failed - a.failed || rate(b) - rate(a));
  const sample = (r: T) => (r.total >= USAGE_MIN_RATE_SAMPLE ? 0 : 1);
  return [...rows].sort((a, b) => sample(a) - sample(b) || rate(b) - rate(a) || b.failed - a.failed);
}

/** Upstream `usage/model.ts:198-218`. */
export function niceUsageScale(max: number, integer = false): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 0, ticks: [] };
  const raw = max / 3;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const steps = (integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * pow);
  let step = steps.find((v) => v >= raw) ?? 10 * pow;
  if (integer) step = Math.max(1, Math.round(step));
  const n = Math.max(2, Math.ceil(max / step - 1e-9));
  const ticks = Array.from({ length: n }, (_, i) => Number(((i + 1) * step).toPrecision(12)));
  return { top: ticks[n - 1], ticks };
}

export function formatCompactTokens(n: number): string {
  if (!(n > 0)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatUsageUsd(n: number): string {
  if (!(n > 0)) return "—";
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}

export function formatUsageDuration(seconds: number, isZh: boolean): string {
  if (!(seconds > 0)) return "—";
  if (seconds < 60) return isZh ? "<1 分钟" : "<1m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return isZh ? `${h} 小时 ${m} 分钟` : `${h}h ${m}m`;
  return isZh ? `${m} 分钟` : `${m}m`;
}

// ---------------------------------------------------------------------------
// 8. Account-Isolated Persistence (`projects / autopilots / squads / skills`)
// ---------------------------------------------------------------------------

const STORAGE_PROJECTS_VIEW = "team.org.projectsViewBySpace.v1";
const STORAGE_AUTOPILOTS_VIEW = "team.org.autopilotsViewBySpace.v1";
const STORAGE_SQUADS_VIEW = "team.org.squadsViewBySpace.v1";
const STORAGE_SKILLS_VIEW = "team.org.skillsViewBySpace.v1";

export const projectViewBySpace = signal<Record<string, ProjectListViewPrefs>>({});
export const autopilotViewBySpace = signal<Record<string, AutopilotListViewPrefs>>({});
export const squadViewBySpace = signal<Record<string, SquadListViewPrefs>>({});
export const skillViewBySpace = signal<Record<string, SkillListViewPrefs>>({});
let orgPrefsLoadGen = 0;

export function getProjectListView(spaceId: string): ProjectListViewPrefs {
  return projectViewBySpace()[spaceId] ?? DEFAULT_PROJECT_LIST_VIEW;
}
export function getAutopilotListView(spaceId: string): AutopilotListViewPrefs {
  return autopilotViewBySpace()[spaceId] ?? DEFAULT_AUTOPILOT_LIST_VIEW;
}
export function getSquadListView(spaceId: string): SquadListViewPrefs {
  return squadViewBySpace()[spaceId] ?? DEFAULT_SQUAD_LIST_VIEW;
}
export function getSkillListView(spaceId: string): SkillListViewPrefs {
  return skillViewBySpace()[spaceId] ?? DEFAULT_SKILL_LIST_VIEW;
}

async function persistMap(suffix: string, map: Record<string, unknown>, ownerOverride?: string): Promise<void> {
  const key = scopedStorageKey(suffix, ownerOverride);
  if (!key) return;
  try {
    await Storage.setItem(key, JSON.stringify(map));
  } catch (err) {
    reportSilentError("features.team.orgPagesModel.persist", err);
  }
}

export async function saveProjectListView(spaceId: string, view: ProjectListViewPrefs, ownerOverride?: string): Promise<void> {
  if (!spaceId) return;
  const next = { ...projectViewBySpace(), [spaceId]: view };
  projectViewBySpace.set(next);
  await persistMap(STORAGE_PROJECTS_VIEW, next, ownerOverride);
}

export async function saveAutopilotListView(spaceId: string, view: AutopilotListViewPrefs, ownerOverride?: string): Promise<void> {
  if (!spaceId) return;
  const next = { ...autopilotViewBySpace(), [spaceId]: view };
  autopilotViewBySpace.set(next);
  await persistMap(STORAGE_AUTOPILOTS_VIEW, next, ownerOverride);
}

export async function saveSquadListView(spaceId: string, view: SquadListViewPrefs, ownerOverride?: string): Promise<void> {
  if (!spaceId) return;
  const next = { ...squadViewBySpace(), [spaceId]: view };
  squadViewBySpace.set(next);
  await persistMap(STORAGE_SQUADS_VIEW, next, ownerOverride);
}

export async function saveSkillListView(spaceId: string, view: SkillListViewPrefs, ownerOverride?: string): Promise<void> {
  if (!spaceId) return;
  const next = { ...skillViewBySpace(), [spaceId]: view };
  skillViewBySpace.set(next);
  await persistMap(STORAGE_SKILLS_VIEW, next, ownerOverride);
}

export async function loadOrgPagesPrefs(ownerOverride?: string): Promise<void> {
  const gen = ++orgPrefsLoadGen;
  const readObj = async <T,>(suffix: string): Promise<Record<string, T>> => {
    const key = scopedStorageKey(suffix, ownerOverride);
    if (!key) return {};
    try {
      const raw = await Storage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, T>)
        : {};
    } catch (err) {
      reportSilentError("features.team.orgPagesModel.load", err);
      return {};
    }
  };
  const [pv, av, sqv, skv] = await Promise.all([
    readObj<ProjectListViewPrefs>(STORAGE_PROJECTS_VIEW),
    readObj<AutopilotListViewPrefs>(STORAGE_AUTOPILOTS_VIEW),
    readObj<SquadListViewPrefs>(STORAGE_SQUADS_VIEW),
    readObj<SkillListViewPrefs>(STORAGE_SKILLS_VIEW),
  ]);
  if (gen !== orgPrefsLoadGen) return;
  projectViewBySpace.set(pv);
  autopilotViewBySpace.set(av);
  squadViewBySpace.set(sqv);
  skillViewBySpace.set(skv);
}

export function resetOrgPagesPrefs(): void {
  orgPrefsLoadGen += 1;
  projectViewBySpace.set({});
  autopilotViewBySpace.set({});
  squadViewBySpace.set({});
  skillViewBySpace.set({});
}

