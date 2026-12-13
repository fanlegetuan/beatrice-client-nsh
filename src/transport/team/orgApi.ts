import type { RefreshTokenFn } from "../nodeClient";
import { reportSilentError } from "../../state/diagnosticsStore";
import type {
  AwbSessionCredentials,
  TeamAutopilotItem,
  TeamAutopilotRun,
  TeamGoalComment,
  TeamGoalItem,
  TeamGoalRun,
  TeamProjectActivity,
  TeamProjectDetail,
  TeamProjectProgress,
  TeamSkillFile,
  TeamSkillItem,
  TeamSkillVersion,
  TeamSquadDetail,
} from "../types";
import { extractList, teamRequest } from "./core";

export async function fetchSpaceGoals(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamGoalItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/goals`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "goals").map((g) => {
    const evalObj =
      g.evaluated && typeof g.evaluated === "object"
        ? {
            met: Number((g.evaluated as Record<string, unknown>).met ?? 0),
            total: Number((g.evaluated as Record<string, unknown>).total ?? 0),
          }
        : null;
    const progress =
      typeof g.progress === "number"
        ? g.progress
        : evalObj && evalObj.total > 0
          ? Math.round((evalObj.met / evalObj.total) * 100)
          : 0;
    return {
      id: String(g.id ?? ""),
      title: String(g.objective ?? g.title ?? ""),
      status: (g.status as TeamGoalItem["status"]) ?? "running",
      progress,
      owner_name: String(g.owner_name ?? "Team"),
      owner_type: g.owner_type as TeamGoalItem["owner_type"],
      owner_id: g.owner_id ? String(g.owner_id) : undefined,
      summary: String(g.done_when ?? g.description ?? g.summary ?? ""),
      paused: Boolean(g.paused),
      situation: (g.situation as TeamGoalItem["situation"]) ?? null,
      evaluated: evalObj,
      due_date: typeof g.due_date === "string" ? g.due_date : null,
      created_at: typeof g.created_at === "string" ? g.created_at : undefined,
      updated_at: typeof g.updated_at === "string" ? g.updated_at : undefined,
    };
  });
}

export async function triggerGoalAction(
  creds: AwbSessionCredentials,
  goalId: string,
  action: "pause" | "resume" | "reopen" | "cancel",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/goals/${encodeURIComponent(goalId)}/${action}`, {}, refreshToken);
}

export async function fetchSpaceProjects(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
  archived = false,
): Promise<TeamProjectDetail[]> {
  const qs = archived ? "?archived=true" : "";
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects${qs}`,
    undefined,
    refreshToken,
  );
  // ADR-0039: SVN resources are intentionally omitted.
  return extractList<Record<string, unknown>>(raw, "projects").map((p) => {
    const issueCount = Number(p.issue_count ?? p.open_issues ?? 0);
    const doneCount = Number(p.done_count ?? 0);
    const cancelledCount = Number(p.cancelled_count ?? 0);
    return {
      id: String(p.id ?? ""),
      name: String(p.title ?? p.name ?? ""),
      status: String(p.status ?? "planned"),
      priority: (p.priority as TeamProjectDetail["priority"]) ?? "none",
      lead_name: String(p.lead_name ?? "Team"),
      lead_type: (p.lead_type as TeamProjectDetail["lead_type"]) ?? null,
      lead_id: typeof p.lead_id === "string" ? p.lead_id : null,
      visibility: p.visibility === "private" ? "private" : "workspace",
      open_issues: typeof p.open_issues === "number" ? p.open_issues : Math.max(0, issueCount - doneCount - cancelledCount),
      issue_count: issueCount,
      done_count: doneCount,
      cancelled_count: cancelledCount,
      resource_count: typeof p.resource_count === "number" ? p.resource_count : 0,
      start_date: typeof p.start_date === "string" ? p.start_date : null,
      due_date: typeof p.due_date === "string" ? p.due_date : null,
      created_at: typeof p.created_at === "string" ? p.created_at : undefined,
      last_activity_at: typeof p.last_activity_at === "string" ? p.last_activity_at : undefined,
      archived_at: typeof p.archived_at === "string" ? p.archived_at : null,
      summary: String(p.description ?? p.summary ?? ""),
    };
  });
}

export async function fetchSpaceAutopilots(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamAutopilotItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/autopilots`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "autopilots").map((a) => {
    const triggers = Array.isArray(a.triggers) ? (a.triggers as Array<Record<string, unknown>>) : [];
    const firstCron = triggers.find((t) => typeof t.cron_expression === "string")?.cron_expression as string | undefined;
    const triggerKinds = [
      ...new Set(
        triggers
          .map((t) => (t.kind === "webhook" ? "webhook" : t.kind === "schedule" ? "schedule" : null))
          .filter((x): x is "schedule" | "webhook" => x !== null),
      ),
    ];
    const statusStr =
      a.status === "paused" || a.status === "archived" || a.status === "active"
        ? a.status
        : a.enabled === false
          ? "paused"
          : "active";
    return {
      id: String(a.id ?? ""),
      name: String(a.title ?? a.name ?? "Autopilot"),
      schedule: String(firstCron ?? a.cron ?? a.schedule ?? "manual"),
      enabled: statusStr === "active",
      status: statusStr,
      execution_mode: a.execution_mode === "run_only" ? "run_only" : "create_issue",
      assignee_type: (a.assignee_type as TeamAutopilotItem["assignee_type"]) ?? "employee",
      assignee_id: typeof a.assignee_id === "string" ? a.assignee_id : undefined,
      creator_id: typeof a.created_by === "string" ? a.created_by : undefined,
      creator_name: typeof a.creator_name === "string" ? a.creator_name : undefined,
      trigger_kinds: triggerKinds.length > 0 ? triggerKinds : ["schedule"],
      last_run_at: typeof a.last_run_at === "string" ? a.last_run_at : null,
      next_run_at: typeof a.next_run_at === "string" ? a.next_run_at : null,
      last_run_status: String(a.last_run_status ?? "idle"),
      last_run_issue_id: typeof a.last_run_issue_id === "string" ? a.last_run_issue_id : null,
      last_run_failure_reason: typeof a.last_run_failure_reason === "string" ? a.last_run_failure_reason : null,
      last_run_active: Boolean(a.last_run_active),
      created_at: typeof a.created_at === "string" ? a.created_at : undefined,
      can_write: a.can_write !== false,
      employee_name: String(a.assignee_name ?? a.employee_name ?? "Employee"),
    };
  });
}

/** Upstream `AutopilotsPage.tsx:238`: PATCH /team/v1/autopilots/{id} with `{ status: "active" | "paused" }`. */
export async function patchAutopilot(
  creds: AwbSessionCredentials,
  autopilotId: string,
  patch: { enabled?: boolean; status?: "active" | "paused" },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const status = patch.status ?? (patch.enabled ? "active" : "paused");
  await teamRequest(creds, "PATCH", `/team/v1/autopilots/${encodeURIComponent(autopilotId)}`, { status }, refreshToken);
}

/** Upstream `AutopilotsPage.tsx:265,281`: DELETE /team/v1/autopilots/{id}. */
export async function deleteSpaceAutopilot(
  creds: AwbSessionCredentials,
  autopilotId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/autopilots/${encodeURIComponent(autopilotId)}`, undefined, refreshToken);
}

export type TeamWakeupScope = "active" | "paused" | "ended";

export interface TeamSpaceWakeupRow {
  id: string;
  issue_id: string;
  issue_identifier?: string;
  issue_title?: string;
  employee_id?: string | null;
  employee_name?: string;
  kind?: string;
  source?: string;
  /** Upstream `wakeups/model.ts:81`: `group` is `"active" | "paused" | "ended"`. */
  group: TeamWakeupScope;
  run_status?: string | null;
  enabled?: boolean;
  next_fire_at?: string | null;
  instruction?: string;
}

/** Upstream `pageQueries.ts:646-664` & `wakeups.py:2238`: GET /team/v1/spaces/{spaceId}/wakeups?scope=active|paused|ended. */
export async function fetchSpaceWakeups(
  creds: AwbSessionCredentials,
  spaceId: string,
  opts?: { scope?: TeamWakeupScope; offset?: number; limit?: number; search?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ items: TeamSpaceWakeupRow[]; total: number; counts: Record<TeamWakeupScope, number> }> {
  const p = new URLSearchParams();
  if (opts?.scope) p.set("scope", opts.scope);
  if (opts?.offset !== undefined) p.set("offset", String(opts.offset));
  if (opts?.limit !== undefined) p.set("limit", String(opts.limit));
  if (opts?.search?.trim()) p.set("search", opts.search.trim());
  const qs = p.toString() ? `?${p.toString()}` : "";
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/wakeups${qs}`,
    undefined,
    refreshToken,
  );
  const rows = extractList<Record<string, unknown>>(raw, "wakeups").length > 0
    ? extractList<Record<string, unknown>>(raw, "wakeups")
    : extractList<Record<string, unknown>>(raw, "items");
  const parseGroup = (v: unknown, enabled: unknown): TeamWakeupScope => {
    if (v === "active" || v === "paused" || v === "ended") return v;
    return enabled === false ? "paused" : "active";
  };
  const items: TeamSpaceWakeupRow[] = rows.map((w) => ({
    id: String(w.id ?? ""),
    issue_id: String(w.issue_id ?? ""),
    issue_identifier: typeof w.issue_identifier === "string" ? w.issue_identifier : undefined,
    issue_title: typeof w.issue_title === "string" ? w.issue_title : undefined,
    employee_id: typeof w.employee_id === "string" ? w.employee_id : null,
    employee_name: typeof w.employee_name === "string" ? w.employee_name : undefined,
    kind: typeof w.kind === "string" ? w.kind : undefined,
    source: typeof w.source === "string" ? w.source : undefined,
    group: parseGroup(w.group, w.enabled),
    run_status: typeof w.run_status === "string" ? w.run_status : null,
    enabled: w.enabled !== false,
    next_fire_at: typeof w.next_fire_at === "string" ? w.next_fire_at : null,
    instruction: typeof w.instruction === "string" ? w.instruction : undefined,
  }));
  const rawCounts = raw?.counts && typeof raw.counts === "object" ? (raw.counts as Record<string, unknown>) : null;
  const counts: Record<TeamWakeupScope, number> = {
    active: Number(rawCounts?.active ?? items.filter((x) => x.group === "active").length),
    paused: Number(rawCounts?.paused ?? items.filter((x) => x.group === "paused").length),
    ended: Number(rawCounts?.ended ?? items.filter((x) => x.group === "ended").length),
  };
  const total = typeof raw?.total === "number" ? raw.total : items.length;
  return { items, total, counts };
}

export async function fetchSpaceSquads(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSquadDetail[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/squads?include_archived=true`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "squads").map((s) => {
    const memberIds = Array.isArray(s.member_ids)
      ? s.member_ids.map(String)
      : Array.isArray(s.member_preview)
        ? (s.member_preview as Array<Record<string, unknown>>).map((m) => String(m.member_id ?? "")).filter(Boolean)
        : [];
    return {
      id: String(s.id ?? ""),
      name: String(s.name ?? ""),
      description: String(s.description ?? ""),
      member_ids: memberIds,
      leader_id: s.leader_id ? String(s.leader_id) : undefined,
      leader_name: typeof s.leader_name === "string" ? s.leader_name : undefined,
      creator_id: typeof s.creator_id === "string" ? s.creator_id : undefined,
      creator_name: typeof s.creator_name === "string" ? s.creator_name : undefined,
      member_count: typeof s.member_count === "number" ? s.member_count : memberIds.length,
      archived_at: typeof s.archived_at === "string" ? s.archived_at : null,
      created_at: typeof s.created_at === "string" ? s.created_at : undefined,
    };
  });
}

export async function fetchSpaceSkills(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSkillItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "skills").map((sk) => {
    const rawOrigin = sk.origin && typeof sk.origin === "object" ? (sk.origin as Record<string, unknown>) : null;
    return {
      id: String(sk.id ?? ""),
      name: String(sk.name ?? ""),
      description: String(sk.description ?? ""),
      content: String(sk.content ?? sk.skill_md ?? ""),
      version: typeof sk.version === "number" ? sk.version : undefined,
      origin: rawOrigin?.type
        ? {
            type: String(rawOrigin.type) as NonNullable<TeamSkillItem["origin"]>["type"],
            source_url: typeof rawOrigin.source_url === "string" ? rawOrigin.source_url : undefined,
          }
        : null,
      created_by: typeof sk.created_by === "string" ? sk.created_by : undefined,
      created_by_name: typeof sk.created_by_name === "string" ? sk.created_by_name : undefined,
      created_at: typeof sk.created_at === "string" ? sk.created_at : undefined,
      employee_count: typeof sk.employee_count === "number" ? sk.employee_count : 0,
      can_manage: sk.can_manage !== false,
      labels: Array.isArray(sk.labels)
        ? (sk.labels as Array<Record<string, unknown>>).map((l) => ({
            id: String(l.id ?? ""),
            name: String(l.name ?? ""),
            color: typeof l.color === "string" ? l.color : undefined,
          }))
        : [],
      updated_at: String(sk.updated_at ?? ""),
    };
  });
}

/**
 * Build Control Plane POST /team/v1/spaces/{id}/goals wire body.
 * Upstream source of truth: `GoalSections.tsx:21` & `awb_cp/team/goals.py:78,86`:
 * accepted keys are `title`, `description`, `scope`, `constraints`, `done_when`, `stop_if`,
 * `owner_type`, `owner_id`, `due_date`, `token_budget`.
 */
export function buildGoalCreateWireBody(
  payload: {
    title: string;
    summary?: string;
    description?: string;
    objective?: string;
    done_when?: string;
    scope?: string;
    constraints?: string;
    stop_if?: string;
    stop_conditions?: string;
    owner_type?: "member" | "employee" | "squad";
    owner_id?: string;
    due_date?: string | null;
    token_budget?: number | null;
  },
  defaultOwnerId: string,
): Record<string, unknown> {
  const title = (payload.title || payload.objective || "").trim();
  const doneWhen = (payload.done_when ?? payload.summary ?? title).trim();
  const stopIf = (payload.stop_if ?? payload.stop_conditions ?? "").trim();
  return {
    title,
    ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
    done_when: doneWhen,
    ...(payload.scope?.trim() ? { scope: payload.scope.trim() } : {}),
    ...(payload.constraints?.trim() ? { constraints: payload.constraints.trim() } : {}),
    ...(stopIf ? { stop_if: stopIf } : {}),
    owner_type: payload.owner_type ?? "member",
    owner_id: payload.owner_id || defaultOwnerId,
    due_date: payload.due_date ?? null,
    token_budget: payload.token_budget ?? null,
  };
}

export async function createSpaceGoal(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    title: string;
    summary?: string;
    description?: string;
    objective?: string;
    done_when?: string;
    scope?: string;
    constraints?: string;
    stop_if?: string;
    owner_type?: "member" | "employee" | "squad";
    owner_id?: string;
    due_date?: string | null;
    token_budget?: number | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamGoalItem> {
  const wireBody = buildGoalCreateWireBody(payload, creds.userId || creds.username);
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/goals`,
    wireBody,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `goal-${Date.now()}`),
    title: String(raw.title ?? raw.objective ?? payload.title),
    status: (raw.status as TeamGoalItem["status"]) ?? "running",
    progress: Number(raw.progress ?? 0),
    owner_name: String(raw.owner_name ?? creds.displayName),
    summary: String(raw.done_when ?? raw.description ?? raw.summary ?? payload.summary ?? ""),
    due_date: typeof raw.due_date === "string" ? raw.due_date : (payload.due_date ?? null),
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : new Date().toISOString(),
  };
}

/** Upstream `CreateProjectDialog.tsx:113-125`: POST /team/v1/spaces/{id}/projects with `{ title, description, status, priority, visibility }` (zero SVN). */
export async function createSpaceProject(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    name: string;
    summary?: string;
    status?: string;
    priority?: TeamProjectDetail["priority"];
    visibility?: "workspace" | "private";
    start_date?: string | null;
    due_date?: string | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectDetail> {
  // Per ADR-0039: zero SVN resource fields
  const wireBody: Record<string, unknown> = {
    title: payload.name.trim(),
    description: (payload.summary ?? "").trim(),
    status: payload.status ?? "planned",
    priority: payload.priority ?? "none",
    visibility: payload.visibility ?? "workspace",
    ...(payload.start_date !== undefined ? { start_date: payload.start_date } : {}),
    ...(payload.due_date !== undefined ? { due_date: payload.due_date } : {}),
  };
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects`,
    wireBody,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `proj-${Date.now()}`),
    name: String(raw.title ?? raw.name ?? payload.name.trim()),
    status: String(raw.status ?? payload.status ?? "planned"),
    priority: (raw.priority as TeamProjectDetail["priority"]) ?? payload.priority ?? "none",
    lead_name: String(raw.lead_name ?? creds.displayName),
    visibility: raw.visibility === "private" ? "private" : "workspace",
    open_issues: Number(raw.open_issues ?? 0),
    issue_count: Number(raw.issue_count ?? 0),
    done_count: Number(raw.done_count ?? 0),
    cancelled_count: Number(raw.cancelled_count ?? 0),
    created_at: typeof raw.created_at === "string" ? raw.created_at : new Date().toISOString(),
    summary: String(raw.description ?? raw.summary ?? payload.summary ?? ""),
  };
}

/** Build Control Plane POST /team/v1/spaces/{id}/autopilots wire body matching Beatrice AutopilotDialog.tsx. */
export function buildAutopilotCreateWireBody(
  payload: {
    name: string;
    schedule: string;
    prompt?: string;
    timezone?: string;
    assignee_type?: "employee" | "squad" | "member";
    assignee_id?: string;
    project_id?: string | null;
    execution_mode?: "create_issue" | "run_only";
    issue_title_template?: string;
  },
  defaultAssigneeId: string,
): Record<string, unknown> {
  const title = payload.name.trim();
  const cron = payload.schedule.trim() || "0 9 * * *";
  const timezone = payload.timezone?.trim() || "Asia/Shanghai";
  return {
    title,
    description: (payload.prompt ?? "").trim(),
    assignee_type: payload.assignee_type ?? "employee",
    assignee_id: payload.assignee_id || defaultAssigneeId,
    project_id: payload.project_id ?? null,
    execution_mode: payload.execution_mode ?? "create_issue",
    issue_title_template: payload.issue_title_template ?? `${title} - {{date}}`,
    triggers: [
      {
        kind: "schedule",
        cron_expression: cron,
        timezone,
      },
    ],
  };
}

export async function createSpaceAutopilot(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    name: string;
    schedule: string;
    prompt?: string;
    timezone?: string;
    assignee_type?: "employee" | "squad" | "member";
    assignee_id?: string;
    project_id?: string | null;
    execution_mode?: "create_issue" | "run_only";
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamAutopilotItem> {
  const wireBody = buildAutopilotCreateWireBody(payload, creds.userId || creds.username);
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/autopilots`,
    wireBody,
    refreshToken,
  );
  const triggers = Array.isArray(raw.triggers) ? (raw.triggers as Array<Record<string, unknown>>) : [];
  const firstCron = triggers.find((t) => t.cron_expression)?.cron_expression;
  return {
    id: String(raw.id ?? `ap-${Date.now()}`),
    name: String(raw.title ?? raw.name ?? payload.name),
    schedule: String(firstCron ?? raw.schedule ?? payload.schedule),
    enabled: Boolean(raw.enabled ?? true),
    last_run_status: String(raw.last_run_status ?? "pending"),
    employee_name: String(raw.employee_name ?? "Amadeus"),
  };
}

export async function triggerSpaceAutopilot(
  creds: AwbSessionCredentials,
  autopilotId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/trigger`,
    {},
    refreshToken,
  );
}

/** Build Control Plane POST /team/v1/spaces/{id}/squads wire body matching Beatrice CreateSquadDialog.tsx. */
export function buildSquadCreateWireBody(
  payload: { name: string; description?: string; leader_id?: string; avatar?: string },
  defaultLeaderId: string,
): Record<string, unknown> {
  return {
    name: payload.name.trim(),
    description: (payload.description ?? "").trim(),
    leader_id: payload.leader_id || defaultLeaderId,
    avatar: payload.avatar ?? "",
  };
}

export async function createSpaceSquad(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; description?: string; member_ids?: string[]; leader_id?: string; avatar?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSquadDetail> {
  const leaderId = payload.leader_id || payload.member_ids?.[0] || creds.userId || creds.username;
  const wireBody = buildSquadCreateWireBody({ ...payload, leader_id: leaderId }, leaderId);
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/squads`,
    wireBody,
    refreshToken,
  );
  const squadId = String(raw.id ?? `sq-${Date.now()}`);
  for (const memberId of payload.member_ids ?? []) {
    if (!memberId) continue;
    await teamRequest(
      creds,
      "POST",
      `/team/v1/squads/${encodeURIComponent(squadId)}/members`,
      { member_type: "employee", member_id: memberId, role: "" },
      refreshToken,
    ).catch((err) => reportSilentError("transport.team.orgApi", err));
  }
  return {
    id: squadId,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    member_ids: Array.isArray(raw.member_ids) ? raw.member_ids.map(String) : (payload.member_ids ?? []),
    leader_id: raw.leader_id ? String(raw.leader_id) : leaderId,
  };
}

export async function createSpaceSkill(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; description: string; content: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSkillItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `sk-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description),
    content: String(raw.content ?? payload.content),
    updated_at: String(raw.updated_at ?? "刚刚"),
  };
}

// --- Wave C: Goals, Projects, Autopilots, Squads, Skills details ---

export async function fetchGoalRuns(
  creds: AwbSessionCredentials,
  goalId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamGoalRun[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/goals/${encodeURIComponent(goalId)}/runs`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "runs").map((r) => ({
    id: String(r.id ?? ""),
    status: String(r.status ?? "completed"),
    summary: String(r.summary ?? r.output ?? "Goal execution"),
    created_at: String(r.created_at ?? ""),
  }));
}

export async function postGoalComment(
  creds: AwbSessionCredentials,
  goalId: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamGoalComment> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/goals/${encodeURIComponent(goalId)}/comments`,
    { content },
    refreshToken,
  );
  return {
    id: String(raw.id ?? `gc-${Date.now()}`),
    author_name: String(raw.author_name ?? creds.displayName),
    content: String(raw.content ?? content),
    created_at: String(raw.created_at ?? "刚刚"),
  };
}

export async function fetchProjectProgress(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectProgress> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "GET",
    `/team/v1/projects/${encodeURIComponent(projectId)}/progress`,
    undefined,
    refreshToken,
  );
  const total = Number(raw.total ?? raw.total_issues ?? 0);
  const completed = Number(raw.completed ?? raw.done_issues ?? 0);
  const in_progress = Number(raw.in_progress ?? 0);
  return {
    total,
    completed,
    in_progress,
    percent: total > 0 ? Math.round((completed / total) * 100) : Number(raw.percent ?? 0),
  };
}

export async function fetchProjectActivity(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectActivity[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/projects/${encodeURIComponent(projectId)}/activity`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "entries").map((a) => ({
    id: String(a.id ?? ""),
    actor_name: String(a.actor_name ?? "Member"),
    summary: String(a.summary ?? a.message ?? ""),
    created_at: String(a.created_at ?? ""),
  }));
}

export async function fetchProjectMembers(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<string[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/projects/${encodeURIComponent(projectId)}/members`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "members").map((m) => String(m.user_id ?? m.id ?? ""));
}

export async function addProjectMember(
  creds: AwbSessionCredentials,
  projectId: string,
  userId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/projects/${encodeURIComponent(projectId)}/members`,
    { user_id: userId },
    refreshToken,
  );
}

export async function removeProjectMember(
  creds: AwbSessionCredentials,
  projectId: string,
  userId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchAutopilotRuns(
  creds: AwbSessionCredentials,
  autopilotId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamAutopilotRun[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/runs`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "runs").map((r) => ({
    id: String(r.id ?? ""),
    status: String(r.status ?? "succeeded"),
    started_at: String(r.started_at ?? r.created_at ?? ""),
    summary: String(r.summary ?? r.output ?? ""),
  }));
}

export async function stopAutopilotRun(
  creds: AwbSessionCredentials,
  autopilotId: string,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/runs/${encodeURIComponent(runId)}/stop`,
    {},
    refreshToken,
  );
}

export async function replayAutopilotRun(
  creds: AwbSessionCredentials,
  autopilotId: string,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/runs/${encodeURIComponent(runId)}/replay`,
    {},
    refreshToken,
  );
}

/** Upstream `ScheduleEditor.tsx:269`: POST /team/v1/spaces/{id}/autopilots/cron-preview `{ cron_expression, timezone, count }`. */
export async function previewAutopilotCron(
  creds: AwbSessionCredentials,
  spaceId: string,
  cron: string,
  count = 3,
  refreshToken?: RefreshTokenFn,
  timezone?: string,
): Promise<string[]> {
  let tz = timezone;
  if (!tz) {
    try {
      tz = new Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
    } catch {
      tz = "Asia/Shanghai";
    }
  }
  const raw = await teamRequest<{ next_runs?: string[] }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/autopilots/cron-preview`,
    { cron_expression: cron, timezone: tz, count },
    refreshToken,
  );
  return Array.isArray(raw?.next_runs) ? raw.next_runs : [];
}

export async function addSquadMember(
  creds: AwbSessionCredentials,
  squadId: string,
  memberType: "employee" | "member",
  memberId: string,
  role = "",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/squads/${encodeURIComponent(squadId)}/members`,
    { member_type: memberType, member_id: memberId, role },
    refreshToken,
  );
}

export async function removeSquadMember(
  creds: AwbSessionCredentials,
  squadId: string,
  memberType: "employee" | "member",
  memberId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/squads/${encodeURIComponent(squadId)}/members/${encodeURIComponent(memberType)}/${encodeURIComponent(memberId)}`,
    undefined,
    refreshToken,
  );
}

export async function copySquad(
  creds: AwbSessionCredentials,
  squadId: string,
  targetSpaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/squads/${encodeURIComponent(squadId)}/copy`,
    { target_space_id: targetSpaceId },
    refreshToken,
  );
}

export async function fetchSkillFiles(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSkillFile[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/skills/${encodeURIComponent(skillId)}/files`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "files").map((f) => ({
    path: String(f.path ?? f.name ?? ""),
    size: Number(f.size ?? 0),
  }));
}

export async function fetchSkillVersions(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSkillVersion[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/skills/${encodeURIComponent(skillId)}/versions`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "versions").map((v, i) => ({
    version: Number(v.version ?? i + 1),
    summary: String(v.summary ?? v.note ?? `v${Number(v.version ?? i + 1)}`),
    created_at: String(v.created_at ?? ""),
    content: String(v.content ?? ""),
  }));
}

export async function restoreSkillVersion(
  creds: AwbSessionCredentials,
  skillId: string,
  version: number,
  expectedVersion?: number,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/skills/${encodeURIComponent(skillId)}/versions/${version}/restore`,
    expectedVersion !== undefined ? { expected_version: expectedVersion } : {},
    refreshToken,
  );
}
