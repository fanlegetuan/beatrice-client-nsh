import type { RefreshTokenFn } from "../nodeClient";
import type {
  AgentEngine,
  AwbSessionCredentials,
  SshHostItem,
  TeamAutopilotItem,
  TeamAutopilotRun,
  TeamChatMessage,
  TeamChatSession,
  TeamEmployeeDetail,
  TeamGoalComment,
  TeamGoalItem,
  TeamGoalRun,
  TeamMcpServerItem,
  TeamProjectActivity,
  TeamProjectDetail,
  TeamProjectEntry,
  TeamProjectProgress,
  TeamSkillFile,
  TeamSkillItem,
  TeamSkillVersion,
  TeamSquadDetail,
  TeamSquadEntry,
} from "../types";
import { extractList, fromTeamEmployeeWireEngine, teamRequest, toTeamEmployeeWireEngine } from "./core";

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
  return extractList<Record<string, unknown>>(raw, "goals").map((g) => ({
    id: String(g.id ?? ""),
    title: String(g.objective ?? g.title ?? ""),
    status: (g.status as TeamGoalItem["status"]) ?? "active",
    progress: Number(g.progress ?? 0),
    owner_name: String(g.owner_name ?? "Team"),
    summary: String(g.done_when ?? g.description ?? g.summary ?? ""),
  }));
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
): Promise<TeamProjectDetail[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects`,
    undefined,
    refreshToken,
  );
  // ADR-0039: SVN resources are intentionally omitted.
  return extractList<Record<string, unknown>>(raw, "projects").map((p) => ({
    id: String(p.id ?? ""),
    name: String(p.name ?? p.title ?? ""),
    status: String(p.status ?? "active"),
    lead_name: String(p.lead_name ?? "Team"),
    open_issues: Number(p.open_issues ?? 0),
    summary: String(p.description ?? p.summary ?? ""),
  }));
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
  return extractList<Record<string, unknown>>(raw, "autopilots").map((a) => ({
    id: String(a.id ?? ""),
    name: String(a.name ?? a.title ?? "Autopilot"),
    schedule: String(a.cron ?? a.schedule ?? "manual"),
    enabled: Boolean(a.enabled ?? true),
    last_run_status: String(a.last_run_status ?? "idle"),
    employee_name: String(a.employee_name ?? "Employee"),
  }));
}

export async function patchAutopilot(
  creds: AwbSessionCredentials,
  autopilotId: string,
  patch: { enabled: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/autopilots/${encodeURIComponent(autopilotId)}`, patch, refreshToken);
}

export async function fetchSpaceEmployees(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamEmployeeDetail[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees?include_archived=true`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "employees").map((e) => ({
    id: String(e.id ?? ""),
    name: String(e.name ?? ""),
    display_name: String(e.display_name ?? e.name ?? ""),
    engine: fromTeamEmployeeWireEngine(e.engine),
    model: String(e.model ?? "claude-sonnet-4-6"),
    role: String(e.role ?? e.description ?? "employee"),
    status: e.archived_at ? "archived" : ((e.status as TeamEmployeeDetail["status"]) ?? "online"),
    description: e.description ? String(e.description) : "",
    instructions: e.instructions ? String(e.instructions) : "",
    effort: e.effort ? String(e.effort) : "medium",
    access: (e.access as TeamEmployeeDetail["access"]) ?? "space",
    archived_at: e.archived_at ? String(e.archived_at) : null,
  }));
}

export async function fetchSpaceSquads(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSquadDetail[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/squads`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "squads").map((s) => ({
    id: String(s.id ?? ""),
    name: String(s.name ?? ""),
    description: String(s.description ?? ""),
    member_ids: Array.isArray(s.member_ids) ? s.member_ids.map(String) : [],
    leader_id: s.leader_id ? String(s.leader_id) : undefined,
  }));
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
  return extractList<Record<string, unknown>>(raw, "skills").map((sk) => ({
    id: String(sk.id ?? ""),
    name: String(sk.name ?? ""),
    description: String(sk.description ?? ""),
    content: String(sk.content ?? sk.skill_md ?? ""),
    version: typeof sk.version === "number" ? sk.version : undefined,
    updated_at: String(sk.updated_at ?? ""),
  }));
}

export async function fetchTeamChats(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamChatSession[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chats`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "chats").map((c) => ({
    id: String(c.id ?? ""),
    employee_id: String(c.employee_id ?? ""),
    employee_name: String(c.employee_name ?? "Employee"),
    title: String(c.title ?? c.employee_name ?? "Chat"),
    unread_count: Number(c.unread_count ?? 0),
    updated_at: String(c.updated_at ?? ""),
  }));
}

export async function createTeamChat(
  creds: AwbSessionCredentials,
  spaceId: string,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamChatSession> {
  const c = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chats`,
    { employee_id: employeeId },
    refreshToken,
  );
  return {
    id: String(c.id ?? `chat-${Date.now()}`),
    employee_id: String(c.employee_id ?? employeeId),
    employee_name: String(c.employee_name ?? "Employee"),
    title: String(c.title ?? "New Chat"),
    unread_count: 0,
    updated_at: "just now",
  };
}

export async function fetchTeamChatMessages(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamChatMessage[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/messages`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "messages").map((m) => ({
    id: String(m.id ?? ""),
    chat_id: chatId,
    role: m.role === "user" ? "user" : "assistant",
    author_name: String(m.author_name ?? (m.role === "user" ? "Operator" : "Employee")),
    content: String(m.content ?? ""),
    run_id: typeof m.run_id === "string" ? m.run_id : null,
    failure_reason: typeof m.failure_reason === "string" ? m.failure_reason : null,
    created_at: String(m.created_at ?? ""),
  }));
}

export async function sendTeamChatMessage(
  creds: AwbSessionCredentials,
  chatId: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/chats/${encodeURIComponent(chatId)}/messages`, { content }, refreshToken);
}

/** Build Control Plane POST /team/v1/spaces/{id}/goals wire body matching Beatrice CreateGoalDialog.tsx. */
export function buildGoalCreateWireBody(
  payload: {
    title: string;
    summary?: string;
    objective?: string;
    done_when?: string;
    scope?: string;
    constraints?: string;
    stop_conditions?: string;
    owner_type?: "member" | "employee" | "squad";
    owner_id?: string;
    due_date?: string | null;
    token_budget?: number | null;
  },
  defaultOwnerId: string,
): Record<string, unknown> {
  const objective = (payload.objective ?? payload.title).trim();
  const doneWhen = (payload.done_when ?? payload.summary ?? objective).trim();
  return {
    objective,
    done_when: doneWhen,
    ...(payload.scope ? { scope: payload.scope.trim() } : {}),
    ...(payload.constraints ? { constraints: payload.constraints.trim() } : {}),
    ...(payload.stop_conditions ? { stop_conditions: payload.stop_conditions.trim() } : {}),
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
    objective?: string;
    done_when?: string;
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
    title: String(raw.objective ?? raw.title ?? payload.title),
    status: (raw.status as TeamGoalItem["status"]) ?? "active",
    progress: Number(raw.progress ?? 0),
    owner_name: String(raw.owner_name ?? creds.displayName),
    summary: String(raw.done_when ?? raw.summary ?? payload.summary ?? ""),
  };
}

export async function createSpaceProject(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; summary?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectDetail> {
  // Per ADR-0039: zero SVN resource fields
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `proj-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    status: String(raw.status ?? "active"),
    lead_name: String(raw.lead_name ?? creds.displayName),
    open_issues: Number(raw.open_issues ?? 0),
    summary: String(raw.summary ?? payload.summary ?? ""),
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
    ).catch(() => undefined);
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

export async function createSpaceEmployee(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    name: string;
    engine: AgentEngine;
    model: string;
    description?: string;
    instructions?: string;
    effort?: string;
    access?: "private" | "space" | "members";
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamEmployeeDetail> {
  const wireBody = {
    name: payload.name.trim(),
    engine: toTeamEmployeeWireEngine(payload.engine),
    model: payload.model.trim(),
    description: payload.description?.trim() ?? "",
    instructions: payload.instructions?.trim() ?? "",
    effort: payload.effort ?? "medium",
    access: payload.access ?? "space",
  };
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees`,
    wireBody,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `emp-${Date.now()}`),
    name: String(raw.name ?? wireBody.name),
    display_name: String(raw.name ?? wireBody.name),
    engine: fromTeamEmployeeWireEngine(raw.engine ?? wireBody.engine),
    model: String(raw.model ?? wireBody.model),
    role: String(raw.description ?? wireBody.description ?? "Digital Employee"),
    status: raw.archived_at ? "archived" : "online",
    description: String(raw.description ?? wireBody.description),
    instructions: String(raw.instructions ?? wireBody.instructions),
    effort: String(raw.effort ?? wireBody.effort),
    access: (raw.access as TeamEmployeeDetail["access"]) ?? wireBody.access,
    archived_at: raw.archived_at ? String(raw.archived_at) : null,
  };
}

export async function archiveEmployee(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/employees/${encodeURIComponent(employeeId)}/archive`, {}, refreshToken);
}

export async function restoreEmployee(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/employees/${encodeURIComponent(employeeId)}/restore`, {}, refreshToken);
}

export async function copyEmployee(
  creds: AwbSessionCredentials,
  employeeId: string,
  targetSpaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/copy`,
    { target_space_id: targetSpaceId },
    refreshToken,
  );
}

export async function fetchEmployeeEnv(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, string>> {
  const raw = await teamRequest<{ env?: Record<string, string> }>(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/env`,
    undefined,
    refreshToken,
  );
  return raw?.env ?? {};
}

export async function putEmployeeEnv(
  creds: AwbSessionCredentials,
  employeeId: string,
  env: Record<string, string>,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, string>> {
  const raw = await teamRequest<{ env?: Record<string, string> }>(
    creds,
    "PUT",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/env`,
    { env },
    refreshToken,
  );
  return raw?.env ?? env;
}

export async function fetchEmployeeSshHosts(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SshHostItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/ssh-hosts`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "hosts").map((h) => ({
    id: String(h.id ?? ""),
    host: String(h.host ?? ""),
    port: Number(h.port ?? 22),
    user: String(h.user ?? "root"),
    auth: h.auth === "password" ? "password" : "key",
  }));
}

export async function addEmployeeSshHost(
  creds: AwbSessionCredentials,
  employeeId: string,
  payload: SshHostItem & { secret?: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/ssh-hosts`,
    payload,
    refreshToken,
  );
}

export async function removeEmployeeSshHost(
  creds: AwbSessionCredentials,
  employeeId: string,
  hostId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/ssh-hosts/${encodeURIComponent(hostId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchEmployeeMcpServers(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/mcp-servers`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "mcp_servers").map((s) => ({
    id: String(s.id ?? ""),
    space_id: String(s.space_id ?? ""),
    name: String(s.name ?? ""),
    transport: String(s.transport ?? "http"),
    enabled: s.enabled !== false,
  }));
}

export async function assignEmployeeMcpServer(
  creds: AwbSessionCredentials,
  employeeId: string,
  serverId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/mcp-servers`,
    { server_id: serverId },
    refreshToken,
  );
}

export async function unassignEmployeeMcpServer(
  creds: AwbSessionCredentials,
  employeeId: string,
  serverId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/mcp-servers/${encodeURIComponent(serverId)}`,
    undefined,
    refreshToken,
  );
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

export async function previewAutopilotCron(
  creds: AwbSessionCredentials,
  spaceId: string,
  cron: string,
  count = 3,
  refreshToken?: RefreshTokenFn,
): Promise<string[]> {
  const raw = await teamRequest<{ next_runs?: string[] }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/autopilots/cron-preview`,
    { cron, count },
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

// --- Wave C: Team Chat management & Space Templates ---

export async function pinTeamChat(
  creds: AwbSessionCredentials,
  chatId: string,
  pinned: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/chats/${encodeURIComponent(chatId)}/pin`,
    { pinned },
    refreshToken,
  );
}

export async function archiveTeamChat(
  creds: AwbSessionCredentials,
  chatId: string,
  archived: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/chats/${encodeURIComponent(chatId)}/archive`,
    { archived },
    refreshToken,
  );
}

export async function deleteTeamChat(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/chats/${encodeURIComponent(chatId)}`, undefined, refreshToken);
}

export async function markTeamChatRead(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/chats/${encodeURIComponent(chatId)}/read`, {}, refreshToken);
}

export async function regenerateTeamChatTitle(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const raw = await teamRequest<{ title?: string }>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/title/regenerate`,
    {},
    refreshToken,
  );
  return String(raw?.title ?? "");
}

export async function fetchEmployeeRunCounts(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ employee_id: string; run_count: number }>> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/usage/employee-run-counts`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "counts").map((r) => ({
    employee_id: String(r.employee_id ?? ""),
    run_count: Number(r.run_count ?? r.runs ?? 0),
  }));
}
