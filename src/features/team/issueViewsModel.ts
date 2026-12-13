/**
 * Pure models and account-isolated persistence for M6 Batch 2 (`MyIssuesPage` & `IssuesPage` 5 views):
 *   - `features/team/issue-views/viewConfig.ts`
 *   - `features/team/issues/IssueViews.tsx`
 *   - `features/team/issue-views/IssueTableView.tsx`
 *   - `features/team/issue-views/IssueSwimlaneView.tsx`
 *   - `features/team/issue-views/IssueGanttView.tsx`
 *   - `features/team/issue-views/BatchToolbar.tsx`
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import { statusNameToWireKey } from "../../transport/teamClient";
import type { TeamIssueSummary, TeamIssueViewMode, TeamStatusEntry } from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. Upstream Constants & Types
// ---------------------------------------------------------------------------

/** Upstream `IssueViews.tsx:1029,1036`: board column bounds and collapsed empty strip width. */
export const BOARD_COL_MIN_WIDTH = 220;
export const BOARD_COL_MAX_WIDTH = 300;
export const BOARD_COLLAPSED_STRIP_WIDTH = 44;

/** Upstream `IssueViews.tsx:501,778` & `IssueTableView.tsx:278-279`. */
export const LIST_GROUP_HEADER_HEIGHT = 40; // h-10
export const LIST_ROW_HEIGHT = 36; // h-9
export const TABLE_GROUP_ROW_HEIGHT = 32; // h-8
export const TABLE_ROW_HEIGHT = 36; // h-9

/** Upstream `IssueGanttView.tsx:20-26,155-157`. */
export const GANTT_DAY_MS = 86_400_000;
export const GANTT_DAY_WIDTH = { day: 32, week: 12, month: 4 } as const;
export const GANTT_PAD_DAYS = { day: 3, week: 7, month: 15 } as const;
export const GANTT_MIN_DAY = -25567; // 1900-01-01
export const GANTT_MAX_DAY = 84370; // 2200-12-31
export const GANTT_LABEL_COL_WIDTH = 260;

/** Upstream `IssueTableView.tsx:37-49`. */
export const TABLE_DEFAULT_COLUMN_WIDTHS: Readonly<Record<string, number>> = {
  title: 360,
  status: 150,
  priority: 130,
  assignee: 180,
  due_date: 140,
  labels: 220,
  identifier: 96,
  project: 150,
  start_date: 130,
  created_at: 130,
  updated_at: 130,
  child_progress: 110,
};

export type IssueScopeTab = "all" | "members" | "employees";
export type MyIssuesScope = "all" | "assigned" | "created" | "involved";
export type BoardGrouping = "status" | "assignee" | "project";
export type TableGrouping = "none" | "status" | "assignee" | "project";
export type SwimlaneGrouping = "assignee" | "project" | "parent";
export type GanttZoom = "day" | "week" | "month";
export type IssueSortField =
  | "position"
  | "priority"
  | "status"
  | "created_at"
  | "updated_at"
  | "due_date"
  | "start_date"
  | "title";
export type IssueCardProp =
  | "priority"
  | "description"
  | "assignee"
  | "startDate"
  | "dueDate"
  | "project"
  | "labels"
  | "childProgress";
export type IssueTableColumn =
  | "title"
  | "identifier"
  | "status"
  | "priority"
  | "assignee"
  | "labels"
  | "project"
  | "start_date"
  | "due_date"
  | "created_at"
  | "updated_at"
  | "child_progress";

export const ISSUE_VIEW_MODES: readonly TeamIssueViewMode[] = ["board", "list", "table", "swimlanes", "gantt"];
export const ISSUE_SCOPE_TABS: readonly IssueScopeTab[] = ["all", "members", "employees"];
export const MY_ISSUES_SCOPES: readonly MyIssuesScope[] = ["all", "assigned", "created", "involved"];
export const BOARD_GROUPINGS: readonly BoardGrouping[] = ["status", "assignee", "project"];
export const TABLE_GROUPINGS: readonly TableGrouping[] = ["none", "status", "assignee", "project"];
export const SWIMLANE_GROUPINGS: readonly SwimlaneGrouping[] = ["assignee", "project", "parent"];
export const GANTT_ZOOMS: readonly GanttZoom[] = ["day", "week", "month"];
export const ISSUE_SORTS: readonly IssueSortField[] = [
  "position",
  "priority",
  "status",
  "created_at",
  "updated_at",
  "due_date",
  "start_date",
  "title",
];
export const ISSUE_CARD_PROPS: readonly IssueCardProp[] = [
  "priority",
  "description",
  "assignee",
  "startDate",
  "dueDate",
  "project",
  "labels",
  "childProgress",
];
export const ISSUE_TABLE_COLUMNS: readonly IssueTableColumn[] = [
  "title",
  "identifier",
  "status",
  "priority",
  "assignee",
  "labels",
  "project",
  "start_date",
  "due_date",
  "created_at",
  "updated_at",
  "child_progress",
];

export const TABLE_SORTABLE_COLUMNS: Readonly<Partial<Record<IssueTableColumn, IssueSortField>>> = {
  title: "title",
  status: "status",
  priority: "priority",
  start_date: "start_date",
  due_date: "due_date",
  created_at: "created_at",
  updated_at: "updated_at",
};

export interface IssueViewFilters {
  status?: string[];
  priority?: string[];
  assignee?: string[];
  project?: string[];
  label?: string[];
  working?: boolean;
  idle?: boolean;
}

export interface IssueViewConfig {
  mode: TeamIssueViewMode;
  tab: IssueScopeTab;
  filters: IssueViewFilters;
  sort: IssueSortField;
  direction: "asc" | "desc";
  grouping: BoardGrouping;
  swimlane: SwimlaneGrouping;
  swimlane_order?: Partial<Record<SwimlaneGrouping, string[]>>;
  columns: IssueTableColumn[];
  column_widths: Record<string, number>;
  table_grouping: TableGrouping;
  table_hierarchy: boolean;
  card: Record<IssueCardProp, boolean>;
  card_version: number;
  show_sub_issues: boolean;
  hidden_statuses: string[];
  collapse_empty: boolean;
  gantt_zoom: GanttZoom;
}

export const DEFAULT_ISSUE_VIEW_CONFIG: IssueViewConfig = {
  mode: "board",
  tab: "all",
  filters: {},
  sort: "position",
  direction: "asc",
  grouping: "status",
  swimlane: "assignee",
  columns: ["title", "status", "priority", "assignee", "due_date", "labels"],
  column_widths: {},
  table_grouping: "none",
  table_hierarchy: true,
  card: {
    priority: true,
    description: false,
    assignee: true,
    startDate: false,
    dueDate: true,
    project: false,
    labels: false,
    childProgress: true,
  },
  card_version: 4,
  show_sub_issues: true,
  hidden_statuses: ["cancelled"],
  collapse_empty: false,
  gantt_zoom: "week",
};

// ---------------------------------------------------------------------------
// 2. Normalization, Sort & Filtering Helpers
// ---------------------------------------------------------------------------

/** Upstream `viewConfig.ts:183-190`: manual sort only applies to status-grouped list/board. */
export function isManualSortIgnored(
  c: Pick<IssueViewConfig, "mode" | "grouping" | "sort">,
): boolean {
  return c.sort === "position" && c.grouping !== "status" && (c.mode === "list" || c.mode === "board");
}

export function effectiveIssueSort(
  c: Pick<IssueViewConfig, "mode" | "grouping" | "sort" | "direction">,
): { sort: IssueSortField; direction: "asc" | "desc" } {
  return isManualSortIgnored(c)
    ? { sort: "created_at", direction: "desc" }
    : { sort: c.sort, direction: c.direction };
}

export function toggleStringIn(list: readonly string[] | undefined, value: string): string[] {
  const cur = list ?? [];
  return cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
}

export function normalizeIssueViewConfig(raw: unknown): IssueViewConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  // Upstream wire uses "swimlane" while local TeamIssueViewMode uses "swimlanes".
  const rawMode = obj.mode === "swimlane" ? "swimlanes" : obj.mode;
  const mode = ISSUE_VIEW_MODES.includes(rawMode as TeamIssueViewMode)
    ? (rawMode as TeamIssueViewMode)
    : DEFAULT_ISSUE_VIEW_CONFIG.mode;
  const tab = ISSUE_SCOPE_TABS.includes(obj.tab as IssueScopeTab)
    ? (obj.tab as IssueScopeTab)
    : "all";
  const grouping = BOARD_GROUPINGS.includes(obj.grouping as BoardGrouping)
    ? (obj.grouping as BoardGrouping)
    : "status";
  const tableGrouping = TABLE_GROUPINGS.includes(obj.table_grouping as TableGrouping)
    ? (obj.table_grouping as TableGrouping)
    : "none";
  const swimlane = SWIMLANE_GROUPINGS.includes(obj.swimlane as SwimlaneGrouping)
    ? (obj.swimlane as SwimlaneGrouping)
    : "assignee";
  const sort = ISSUE_SORTS.includes(obj.sort as IssueSortField)
    ? (obj.sort as IssueSortField)
    : DEFAULT_ISSUE_VIEW_CONFIG.sort;
  const direction = obj.direction === "desc" ? "desc" : "asc";
  const ganttZoom = GANTT_ZOOMS.includes(obj.gantt_zoom as GanttZoom)
    ? (obj.gantt_zoom as GanttZoom)
    : DEFAULT_ISSUE_VIEW_CONFIG.gantt_zoom;

  const rawCols = Array.isArray(obj.columns)
    ? obj.columns.filter((c): c is IssueTableColumn => ISSUE_TABLE_COLUMNS.includes(c as IssueTableColumn))
    : DEFAULT_ISSUE_VIEW_CONFIG.columns;
  const columns: IssueTableColumn[] = ["title", ...rawCols.filter((c) => c !== "title")];

  const rawWidths = obj.column_widths && typeof obj.column_widths === "object"
    ? (obj.column_widths as Record<string, unknown>)
    : {};
  const column_widths: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawWidths)) {
    if (typeof v === "number" && Number.isFinite(v)) column_widths[k] = v;
  }

  const rawCard = obj.card && typeof obj.card === "object" ? (obj.card as Partial<Record<IssueCardProp, boolean>>) : {};
  const cardVersion = typeof obj.card_version === "number" ? obj.card_version : 1;
  const card: Record<IssueCardProp, boolean> = {
    ...DEFAULT_ISSUE_VIEW_CONFIG.card,
    ...rawCard,
    ...(cardVersion < 2 ? { project: false } : {}),
    ...(cardVersion < 4 ? { description: false } : {}),
  };

  const rawFilters = obj.filters && typeof obj.filters === "object" ? (obj.filters as IssueViewFilters) : {};
  const filters: IssueViewFilters = {
    ...(Array.isArray(rawFilters.status) && rawFilters.status.length ? { status: rawFilters.status.map(String) } : {}),
    ...(Array.isArray(rawFilters.priority) && rawFilters.priority.length ? { priority: rawFilters.priority.map(String) } : {}),
    ...(Array.isArray(rawFilters.assignee) && rawFilters.assignee.length ? { assignee: rawFilters.assignee.map(String) } : {}),
    ...(Array.isArray(rawFilters.project) && rawFilters.project.length ? { project: rawFilters.project.map(String) } : {}),
    ...(Array.isArray(rawFilters.label) && rawFilters.label.length ? { label: rawFilters.label.map(String) } : {}),
    ...(rawFilters.working ? { working: true } : {}),
    ...(!rawFilters.working && rawFilters.idle ? { idle: true } : {}),
  };

  let swimlane_order: Partial<Record<SwimlaneGrouping, string[]>> | undefined;
  if (obj.swimlane_order && typeof obj.swimlane_order === "object") {
    const rawOrder = obj.swimlane_order as Record<string, unknown>;
    const parsed: Partial<Record<SwimlaneGrouping, string[]>> = {};
    for (const g of SWIMLANE_GROUPINGS) {
      if (Array.isArray(rawOrder[g]) && (rawOrder[g] as unknown[]).every((k) => typeof k === "string")) {
        parsed[g] = rawOrder[g] as string[];
      }
    }
    if (Object.keys(parsed).length > 0) swimlane_order = parsed;
  }

  return {
    mode,
    tab,
    filters,
    sort,
    direction,
    grouping,
    swimlane,
    ...(swimlane_order ? { swimlane_order } : {}),
    columns,
    column_widths,
    table_grouping: tableGrouping,
    table_hierarchy: obj.table_hierarchy !== false,
    card,
    card_version: 4,
    show_sub_issues: obj.show_sub_issues !== false,
    hidden_statuses: Array.isArray(obj.hidden_statuses)
      ? obj.hidden_statuses.map(String)
      : [...DEFAULT_ISSUE_VIEW_CONFIG.hidden_statuses],
    collapse_empty: Boolean(obj.collapse_empty),
    gantt_zoom: ganttZoom,
  };
}

/** Converts normalized view config to upstream wire format (`swimlane` instead of `swimlanes`) for Saved Views. */
export function toWireSavedViewConfig(
  config: IssueViewConfig,
  extra?: { scope?: "issues" | "my"; my_scope?: MyIssuesScope },
): Record<string, unknown> {
  return {
    ...config,
    mode: config.mode === "swimlanes" ? "swimlane" : config.mode,
    ...(extra?.scope ? { scope: extra.scope } : {}),
    ...(extra?.my_scope ? { my_scope: extra.my_scope } : {}),
  };
}

export function sameIssueViewConfig(a: IssueViewConfig, b: IssueViewConfig): boolean {
  return JSON.stringify(normalizeIssueViewConfig(a)) === JSON.stringify(normalizeIssueViewConfig(b));
}

export function countActiveIssueFilters(filters: IssueViewFilters): number {
  return (
    (filters.status?.length ? 1 : 0) +
    (filters.priority?.length ? 1 : 0) +
    (filters.assignee?.length ? 1 : 0) +
    (filters.project?.length ? 1 : 0) +
    (filters.label?.length ? 1 : 0) +
    (filters.working || filters.idle ? 1 : 0)
  );
}

/** Upstream `IssueViews.tsx:873-882`: compresses Markdown description into a clean one-line card summary. */
export function descriptionPreview(md?: string): string {
  if (!md) return "";
  return md
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, "")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/^\s*(?:[>#]+|[-+]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function issueStatusKeyOf(issue: Pick<TeamIssueSummary, "status_key" | "status_name">, statuses?: readonly TeamStatusEntry[]): string {
  if (issue.status_key) return issue.status_key;
  return statusNameToWireKey(issue.status_name, statuses ? [...statuses] : undefined);
}

export function isIssueOverdue(dueDate: string | null | undefined, statusCategory?: string | null, todayIso?: string): boolean {
  if (!dueDate) return false;
  const cat = (statusCategory ?? "").toLowerCase();
  if (cat === "done" || cat === "closed" || cat === "completed") return false;
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  return dueDate.slice(0, 10) < today;
}

const PRIORITY_WEIGHT: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
};

export function filterIssuesForView(
  issues: readonly TeamIssueSummary[],
  config: IssueViewConfig,
  opts: {
    query?: string;
    statuses?: readonly TeamStatusEntry[];
    activeRunIssueIds?: ReadonlySet<string>;
    failedRunIssueIds?: ReadonlySet<string>;
    failedOnly?: boolean;
    myScope?: MyIssuesScope;
    viewerUserId?: string | null;
    myEmployeeIds?: ReadonlySet<string>;
    mySquadIds?: ReadonlySet<string>;
  } = {},
): { visible: TeamIssueSummary[]; hiddenCount: number; hiddenStatusKeys: string[] } {
  const q = (opts.query ?? "").trim().toLowerCase();
  const f = config.filters;
  const statusFilter = f.status ?? [];

  const matched = issues.filter((it) => {
    if (!config.show_sub_issues && it.parent_issue_id) return false;

    // My Issues scope client-side filtering (in Demo or when local store holds combined issues)
    if (opts.myScope && opts.myScope !== "all") {
      if (opts.myScope === "assigned") {
        if (opts.viewerUserId && it.assignee_id && it.assignee_type === "member" && it.assignee_id !== opts.viewerUserId) {
          return false;
        }
        if (!it.assignee_id || it.assignee_type !== "member") return false;
      } else if (opts.myScope === "created") {
        if (opts.viewerUserId && it.creator_id && it.creator_id !== opts.viewerUserId) return false;
      } else if (opts.myScope === "involved") {
        const isEmp = it.assignee_type === "employee" && (!opts.myEmployeeIds || opts.myEmployeeIds.size === 0 || (it.assignee_id ? opts.myEmployeeIds.has(it.assignee_id) : false));
        const isSquad = it.assignee_type === "squad" && (!opts.mySquadIds || opts.mySquadIds.size === 0 || (it.assignee_id ? opts.mySquadIds.has(it.assignee_id) : false));
        if (!isEmp && !isSquad) return false;
      }
    }

    // Scope tab (All / Members / Digital employees)
    if (!opts.myScope) {
      if (config.tab === "members" && it.assignee_type !== "member") return false;
      if (config.tab === "employees" && it.assignee_type !== "employee" && it.assignee_type !== "squad") return false;
    }

    if (q && !it.title.toLowerCase().includes(q) && !it.identifier.toLowerCase().includes(q)) return false;

    const stKey = issueStatusKeyOf(it, opts.statuses);
    if (statusFilter.length > 0 && !statusFilter.includes(stKey) && !statusFilter.includes(it.status_name)) {
      return false;
    }

    if (f.priority?.length && !f.priority.includes(it.priority)) return false;

    if (f.assignee?.length) {
      const token = it.assignee_type && it.assignee_id ? `${it.assignee_type}:${it.assignee_id}` : "none";
      const hit = f.assignee.includes(token) || (it.assignee_id ? f.assignee.includes(it.assignee_id) : false);
      if (!hit) return false;
    }

    if (f.project?.length) {
      const pToken = it.project_id ?? "none";
      if (!f.project.includes(pToken)) return false;
    }

    if (f.label?.length) {
      const labels = it.label_ids ?? [];
      const hit = labels.length === 0 ? f.label.includes("none") : labels.some((id) => f.label!.includes(id));
      if (!hit) return false;
    }

    if (f.working && !opts.activeRunIssueIds?.has(it.id)) return false;
    if (!f.working && f.idle && opts.activeRunIssueIds?.has(it.id)) return false;
    if (opts.failedOnly && !opts.failedRunIssueIds?.has(it.id)) return false;

    return true;
  });

  // Upstream `IssuesView.tsx:564-582`: hide statuses unless Gantt or explicitly filtered by status
  const hidesStatuses = config.mode !== "gantt" && statusFilter.length === 0 && config.hidden_statuses.length > 0;
  const hiddenSet = new Set(config.hidden_statuses);
  const visible: TeamIssueSummary[] = [];
  const hiddenKeys = new Set<string>();
  let hiddenCount = 0;

  for (const it of matched) {
    const stKey = issueStatusKeyOf(it, opts.statuses);
    if (hidesStatuses && (hiddenSet.has(stKey) || hiddenSet.has(it.status_name))) {
      hiddenCount += 1;
      hiddenKeys.add(stKey);
    } else {
      visible.push(it);
    }
  }

  return {
    visible: sortIssuesByViewConfig(visible, config, opts.statuses),
    hiddenCount,
    hiddenStatusKeys: [...hiddenKeys],
  };
}

export function sortIssuesByViewConfig(
  issues: readonly TeamIssueSummary[],
  config: Pick<IssueViewConfig, "mode" | "grouping" | "sort" | "direction">,
  statuses?: readonly TeamStatusEntry[],
): TeamIssueSummary[] {
  const { sort, direction } = effectiveIssueSort(config);
  const dir = direction === "desc" ? -1 : 1;
  const statusRank = new Map((statuses ?? []).map((s, idx) => [s.key ?? statusNameToWireKey(s.name), idx]));

  return [...issues].sort((a, b) => {
    let cmp = 0;
    switch (sort) {
      case "position":
        cmp = (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER);
        break;
      case "priority":
        cmp = (PRIORITY_WEIGHT[a.priority] ?? 9) - (PRIORITY_WEIGHT[b.priority] ?? 9);
        break;
      case "status": {
        const ra = statusRank.get(issueStatusKeyOf(a, statuses)) ?? 999;
        const rb = statusRank.get(issueStatusKeyOf(b, statuses)) ?? 999;
        cmp = ra - rb;
        break;
      }
      case "title":
        cmp = a.title.localeCompare(b.title);
        break;
      case "due_date":
        cmp = (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99");
        break;
      case "start_date":
        cmp = (a.start_date ?? "9999-99-99").localeCompare(b.start_date ?? "9999-99-99");
        break;
      case "created_at":
        cmp = (a.created_at ?? "").localeCompare(b.created_at ?? "");
        break;
      case "updated_at":
      default:
        cmp = (a.updated_at ?? "").localeCompare(b.updated_at ?? "");
        break;
    }
    return cmp !== 0 ? cmp * dir : a.identifier.localeCompare(b.identifier);
  });
}

// ---------------------------------------------------------------------------
// 3. Board / List / Table / Swimlane / Gantt Pure Builders
// ---------------------------------------------------------------------------

const ASSIGNEE_GROUP_ORDER: Record<string, number> = { member: 0, employee: 1, squad: 2 };

export interface IssueGroupBucket {
  key: string;
  label: string;
  statusKey?: string;
  statusCategory?: string | null;
  statusColor?: string;
  issues: TeamIssueSummary[];
}

export function buildIssueGroups(
  issues: readonly TeamIssueSummary[],
  grouping: BoardGrouping,
  ctx: {
    statuses: readonly TeamStatusEntry[];
    projectTitle: (id: string) => string;
    actorName: (issue: TeamIssueSummary) => string;
    labels: { noAssignee: string; noProject: string };
    hiddenStatuses?: readonly string[];
    explicitStatusFilter?: readonly string[];
  },
): IssueGroupBucket[] {
  if (grouping === "status") {
    const hiddenSet = new Set(ctx.hiddenStatuses ?? []);
    const explicit = ctx.explicitStatusFilter ?? [];
    const cols: IssueGroupBucket[] = [];
    const seen = new Set<string>();
    const statusList =
      ctx.statuses.length > 0
        ? ctx.statuses
        : [
            { id: "todo", key: "todo", name: "Open", category: "unstarted" },
            { id: "in_progress", key: "in_progress", name: "In Progress", category: "started" },
            { id: "in_review", key: "in_review", name: "In Review", category: "started" },
            { id: "done", key: "done", name: "Done", category: "done" },
          ];
    for (const st of statusList) {
      const k = st.key ?? statusNameToWireKey(st.name);
      if (explicit.length > 0) {
        if (!explicit.includes(k) && !explicit.includes(st.name)) continue;
      } else if (hiddenSet.has(k) || hiddenSet.has(st.name)) {
        continue;
      }
      if (seen.has(k)) continue;
      seen.add(k);
      cols.push({
        key: k,
        label: st.name,
        statusKey: k,
        statusCategory: st.category ?? null,
        statusColor: st.color,
        issues: [],
      });
    }
    for (const it of issues) {
      const k = issueStatusKeyOf(it, ctx.statuses);
      let col = cols.find((c) => c.key === k || c.label === it.status_name);
      if (!col) {
        col = {
          key: k,
          label: it.status_name,
          statusKey: k,
          statusCategory: it.status_category ?? null,
          issues: [],
        };
        cols.push(col);
      }
      col.issues.push(it);
    }
    return cols;
  }

  if (grouping === "assignee") {
    const map = new Map<string, IssueGroupBucket & { order: number }>();
    for (const it of issues) {
      const hasActor = Boolean(it.assignee_id && it.assignee_type);
      const key = hasActor ? `${it.assignee_type}:${it.assignee_id}` : "none";
      const existing = map.get(key);
      if (existing) {
        existing.issues.push(it);
      } else {
        const label = hasActor ? ctx.actorName(it) : ctx.labels.noAssignee;
        map.set(key, {
          key,
          label,
          order: hasActor ? (ASSIGNEE_GROUP_ORDER[it.assignee_type!] ?? 3) : 3,
          issues: [it],
        });
      }
    }
    return [...map.values()]
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map(({ key, label, issues: list }) => ({ key, label, issues: list }));
  }

  // grouping === "project": upstream places "No project" first, then alphabetical
  const byProj = new Map<string, IssueGroupBucket>();
  for (const it of issues) {
    const key = it.project_id ?? "none";
    const existing = byProj.get(key);
    if (existing) {
      existing.issues.push(it);
    } else {
      byProj.set(key, {
        key,
        label: key === "none" ? ctx.labels.noProject : ctx.projectTitle(key),
        issues: [it],
      });
    }
  }
  const rest = [...byProj.values()]
    .filter((b) => b.key !== "none")
    .sort((a, b) => a.label.localeCompare(b.label));
  const noneBucket = byProj.get("none");
  return noneBucket ? [noneBucket, ...rest] : rest;
}

/** Upstream `IssueTableView.tsx:46-61`: clamp width & reorder columns (title stays pinned at index 0). */
export function clampTableColumnWidth(col: IssueTableColumn, width: number): number {
  return Math.round(Math.min(640, Math.max(col === "title" ? 260 : 96, width)));
}

export function getTableColumnWidth(config: IssueViewConfig, col: IssueTableColumn): number {
  return config.column_widths[col] ?? TABLE_DEFAULT_COLUMN_WIDTHS[col] ?? 150;
}

export function moveTableColumn(
  cols: readonly IssueTableColumn[],
  from: IssueTableColumn,
  to: IssueTableColumn,
): IssueTableColumn[] {
  if (from === "title" || to === "title" || from === to) return [...cols];
  const i = cols.indexOf(from);
  const j = cols.indexOf(to);
  if (i < 0 || j < 0) return [...cols];
  const next = [...cols];
  next.splice(i, 1);
  next.splice(j, 0, from);
  return next;
}

export interface IssueHierarchyRow {
  issue: TeamIssueSummary;
  depth: number;
  hasChildren: boolean;
}

/** Upstream `IssueTableView.tsx:141-161`: indents children under visible parents, hiding collapsed subtrees. */
export function buildHierarchyRows(
  issues: readonly TeamIssueSummary[],
  collapsedParents: ReadonlySet<string>,
): IssueHierarchyRow[] {
  const ids = new Set(issues.map((i) => i.id));
  const kids = new Map<string, TeamIssueSummary[]>();
  for (const i of issues) {
    if (i.parent_issue_id && ids.has(i.parent_issue_id)) {
      const list = kids.get(i.parent_issue_id);
      if (list) list.push(i);
      else kids.set(i.parent_issue_id, [i]);
    }
  }
  const out: IssueHierarchyRow[] = [];
  const seen = new Set<string>();
  const walk = (issue: TeamIssueSummary, depth: number) => {
    if (seen.has(issue.id)) return;
    seen.add(issue.id);
    const children = kids.get(issue.id) ?? [];
    out.push({ issue, depth, hasChildren: children.length > 0 });
    if (!collapsedParents.has(issue.id)) {
      for (const c of children) walk(c, depth + 1);
    }
  };
  for (const i of issues) {
    if (!i.parent_issue_id || !ids.has(i.parent_issue_id)) walk(i, 0);
  }
  return out;
}

/** Upstream `IssueSwimlaneView.tsx:41-83`: lane keys, pinned-last "none" lane, and visibility-preserving order merge. */
export function swimlaneKeyOf(issue: TeamIssueSummary, by: SwimlaneGrouping): string {
  if (by === "assignee") {
    return issue.assignee_type && issue.assignee_id ? `${issue.assignee_type}:${issue.assignee_id}` : "none";
  }
  if (by === "project") return issue.project_id ?? "none";
  return issue.parent_issue_id ?? "none";
}

export function buildSwimlanes(
  issues: readonly TeamIssueSummary[],
  by: SwimlaneGrouping,
  order: readonly string[] = [],
): Array<{ key: string; issues: TeamIssueSummary[] }> {
  const map = new Map<string, TeamIssueSummary[]>();
  for (const it of issues) {
    const k = swimlaneKeyOf(it, by);
    const list = map.get(k);
    if (list) list.push(it);
    else map.set(k, [it]);
  }
  const out = [...map.entries()]
    .filter(([k]) => k !== "none")
    .map(([key, list]) => ({ key, issues: list }));
  if (order.length > 0) {
    const at = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    out.sort((a, b) => at(a.key) - at(b.key));
  }
  if (map.has("none")) out.push({ key: "none", issues: map.get("none") ?? [] });
  return out;
}

export function mergeLaneOrder(
  visible: readonly string[],
  stored: readonly string[],
  from: string,
  to: string,
): string[] | null {
  const a = visible.indexOf(from);
  const b = visible.indexOf(to);
  if (a < 0 || b < 0 || a === b) return null;
  const next = [...visible];
  const [moved] = next.splice(a, 1);
  next.splice(b, 0, moved);
  const seen = new Set(visible);
  let cursor = 0;
  const merged = stored.map((k) => (seen.has(k) ? next[cursor++] : k));
  return [...merged, ...next.slice(cursor)];
}

/** Upstream `IssueGanttView.tsx:28-80`: 1900–2200 day clamping, bar range normalization, and zoom ticks. */
export function clampGanttDay(day: number): number {
  return Math.min(GANTT_MAX_DAY, Math.max(GANTT_MIN_DAY, day));
}

export function ganttDayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return Number.NaN;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return Math.floor(dt.getTime() / GANTT_DAY_MS);
}

export function ganttIsoOfDay(day: number): string {
  return new Date(day * GANTT_DAY_MS).toISOString().slice(0, 10);
}

export interface IssueGanttBar {
  issue: TeamIssueSummary;
  start: number;
  end: number;
}

export function buildGanttBars(
  issues: readonly TeamIssueSummary[],
): { bars: IssueGanttBar[]; undated: TeamIssueSummary[] } {
  const bars: IssueGanttBar[] = [];
  const undated: TeamIssueSummary[] = [];
  for (const issue of issues) {
    const a = issue.start_date ?? issue.due_date;
    const b = issue.due_date ?? issue.start_date;
    if (!a || !b) {
      undated.push(issue);
      continue;
    }
    const da = ganttDayNumber(a);
    const db = ganttDayNumber(b);
    if (!Number.isFinite(da) || !Number.isFinite(db)) {
      undated.push(issue);
      continue;
    }
    const [start, end] = [clampGanttDay(da), clampGanttDay(db)].sort((x, y) => x - y);
    bars.push({ issue, start, end });
  }
  return { bars, undated };
}

export function buildGanttTicks(
  from: number,
  to: number,
  zoom: GanttZoom,
): Array<{ day: number; label: string }> {
  const out: Array<{ day: number; label: string }> = [];
  const span = Math.max(0, to - from);
  const step = zoom === "day" ? (span > 120 ? Math.ceil(span / 100) : 1) : 1;
  const monthStride = zoom === "month" && span > 3650 ? Math.ceil(span / 3650) : 1;
  let monthIdx = 0;
  for (let d = from; d <= to; d += step) {
    const iso = ganttIsoOfDay(d);
    const weekday = new Date(d * GANTT_DAY_MS).getUTCDay();
    if (zoom === "day") {
      out.push({ day: d, label: iso.slice(8) === "01" || d === from ? iso.slice(5) : iso.slice(8) });
    } else if (zoom === "week" && (weekday === 1 || d === from)) {
      if (span <= 730 || out.length === 0 || d - out[out.length - 1].day >= Math.ceil(span / 100)) {
        out.push({ day: d, label: iso.slice(5) });
      }
    } else if (zoom === "month" && (iso.slice(8) === "01" || d === from)) {
      if (monthIdx++ % monthStride === 0) out.push({ day: d, label: iso.slice(0, 7) });
    }
  }
  return out;
}

/** Upstream `BatchToolbar.tsx:45-60`: computes fields shared identically across all selected issues. */
export interface CommonBatchIssueFields {
  status: string | null;
  priority: TeamIssueSummary["priority"] | null;
  assignee: { type: "member" | "employee" | "squad"; id: string } | "none" | null;
  projectId: string | null;
}

export function computeCommonIssueFields(
  selectedIds: readonly string[],
  issues: readonly TeamIssueSummary[],
): CommonBatchIssueFields {
  const byId = new Map(issues.map((i) => [i.id, i]));
  const rows = selectedIds.map((id) => byId.get(id));
  if (rows.length === 0 || rows.some((r) => !r)) {
    return { status: null, priority: null, assignee: null, projectId: null };
  }
  const all = rows as TeamIssueSummary[];
  const same = <T,>(pick: (i: TeamIssueSummary) => T): T | null =>
    all.every((i) => pick(i) === pick(all[0])) ? pick(all[0]) : null;
  const who = (i: TeamIssueSummary) => (i.assignee_type && i.assignee_id ? `${i.assignee_type}:${i.assignee_id}` : "");
  const a = same(who);
  return {
    status: same((i) => i.status_name),
    priority: same((i) => i.priority),
    assignee:
      a === null
        ? null
        : a === ""
          ? "none"
          : { type: all[0].assignee_type!, id: all[0].assignee_id! },
    projectId: same((i) => i.project_id ?? ""),
  };
}

// ---------------------------------------------------------------------------
// 4. Account-Scoped Persistence (Generation-Guarded)
// ---------------------------------------------------------------------------

const VIEW_CONFIGS_SUFFIX = "team.issues.viewConfigs.v1";
const LIST_OPEN_SUFFIX = "team.issues.listOpen.v1";
const MY_SCOPE_SUFFIX = "team.issues.myScope.v1";

export const issueViewConfigsByKey = signal<Record<string, IssueViewConfig>>({});
export const issueListGroupOpenByKey = signal<Record<string, Record<string, boolean>>>({});
export const myIssuesActiveScope = signal<MyIssuesScope>("assigned");

let issueViewsPrefGen = 0;

function viewConfigsKey(explicitOwner?: string): string {
  return scopedStorageKey(VIEW_CONFIGS_SUFFIX, explicitOwner) ?? `beatrice.${VIEW_CONFIGS_SUFFIX}`;
}

function listOpenKey(explicitOwner?: string): string {
  return scopedStorageKey(LIST_OPEN_SUFFIX, explicitOwner) ?? `beatrice.${LIST_OPEN_SUFFIX}`;
}

function myScopeKey(explicitOwner?: string): string {
  return scopedStorageKey(MY_SCOPE_SUFFIX, explicitOwner) ?? `beatrice.${MY_SCOPE_SUFFIX}`;
}

export function getIssueViewConfig(viewKey: string): IssueViewConfig {
  return issueViewConfigsByKey()[viewKey] ?? DEFAULT_ISSUE_VIEW_CONFIG;
}

export async function saveIssueViewConfigPref(
  viewKey: string,
  config: IssueViewConfig,
  explicitOwner?: string,
): Promise<void> {
  const gen = issueViewsPrefGen;
  const normalized = normalizeIssueViewConfig(config);
  const next = { ...issueViewConfigsByKey(), [viewKey]: normalized };
  issueViewConfigsByKey.set(next);
  try {
    await Storage.setItem(viewConfigsKey(explicitOwner), JSON.stringify(next));
  } catch (err) {
    reportSilentError("team.issues.viewConfig.save", err);
  }
  if (gen !== issueViewsPrefGen) return;
}

export async function setIssueListGroupOpenPref(
  viewKey: string,
  groupKey: string,
  open: boolean,
  explicitOwner?: string,
): Promise<void> {
  const prevMap = issueListGroupOpenByKey();
  const next = { ...prevMap, [viewKey]: { ...(prevMap[viewKey] ?? {}), [groupKey]: open } };
  issueListGroupOpenByKey.set(next);
  try {
    await Storage.setItem(listOpenKey(explicitOwner), JSON.stringify(next));
  } catch (err) {
    reportSilentError("team.issues.listOpen.save", err);
  }
}

export async function setMyIssuesScopePref(scope: MyIssuesScope, explicitOwner?: string): Promise<void> {
  myIssuesActiveScope.set(scope);
  try {
    await Storage.setItem(myScopeKey(explicitOwner), scope);
  } catch (err) {
    reportSilentError("team.issues.myScope.save", err);
  }
}

export function resetIssueViewsPrefs(): void {
  issueViewsPrefGen += 1;
  issueViewConfigsByKey.set({});
  issueListGroupOpenByKey.set({});
  myIssuesActiveScope.set("assigned");
}

export async function loadIssueViewsPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++issueViewsPrefGen;
  try {
    const [rawConfigs, rawOpen, rawScope] = await Promise.all([
      Storage.getItem(viewConfigsKey(explicitOwner)),
      Storage.getItem(listOpenKey(explicitOwner)),
      Storage.getItem(myScopeKey(explicitOwner)),
    ]);
    if (gen !== issueViewsPrefGen) return;
    if (rawConfigs) {
      const parsed = JSON.parse(rawConfigs) as Record<string, unknown>;
      const hydrated: Record<string, IssueViewConfig> = {};
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          hydrated[k] = normalizeIssueViewConfig(v);
        }
      }
      issueViewConfigsByKey.set(hydrated);
    } else {
      issueViewConfigsByKey.set({});
    }
    if (rawOpen) {
      const parsed = JSON.parse(rawOpen) as Record<string, Record<string, boolean>>;
      issueListGroupOpenByKey.set(parsed && typeof parsed === "object" ? parsed : {});
    } else {
      issueListGroupOpenByKey.set({});
    }
    myIssuesActiveScope.set(
      MY_ISSUES_SCOPES.includes(rawScope as MyIssuesScope) ? (rawScope as MyIssuesScope) : "assigned",
    );
  } catch (err) {
    reportSilentError("team.issues.prefs.load", err);
  }
}
