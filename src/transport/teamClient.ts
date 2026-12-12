import { buildCpFetchTarget } from "./controlPlane";
import type { RefreshTokenFn } from "./nodeClient";
import type {
  AgentEngine,
  AwbSessionCredentials,
  QuickActionTargetType,
  QuickActionVisibility,
  SshHostItem,
  TeamActorEntry,
  TeamAutopilotItem,
  TeamAutopilotRun,
  TeamChatMessage,
  TeamChatSession,
  TeamCommentEntry,
  TeamEmployeeDetail,
  TeamGoalComment,
  TeamGoalItem,
  TeamGoalRun,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamIssuePullRequest,
  TeamIssueRunItem,
  TeamIssueSummary,
  TeamIssueWakeup,
  TeamLabelEntry,
  TeamMcpServerItem,
  TeamPinRecord,
  TeamProjectActivity,
  TeamProjectDetail,
  TeamProjectEntry,
  TeamProjectProgress,
  TeamQuickActionItem,
  TeamSkillFile,
  TeamSkillItem,
  TeamSkillVersion,
  TeamSpaceItem,
  TeamSpaceMember,
  TeamSquadDetail,
  TeamSquadEntry,
  TeamStatusEntry,
  TeamTemplateItem,
  TeamTemplatePreview,
  TeamUsageOverview,
  TeamWorkflowItem,
} from "./types";

export type TeamEventFrame =
  | { type: "connection"; state: "open" | "closed" }
  | { type: "reset" }
  | { type: string; space_id?: string; payload?: Record<string, unknown>; [key: string]: unknown };

/** Pure SSE text stream frame parser matching server/control-plane `/team/v1/events`. */
export function parseSseChunk(
  buffer: string,
  onFrame: (frame: TeamEventFrame) => void,
): string {
  let rest = buffer;
  for (;;) {
    const idx = rest.indexOf("\n\n");
    if (idx < 0) return rest;
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (!dataLines.length) continue;
    try {
      const parsed = JSON.parse(dataLines.join("\n")) as TeamEventFrame;
      onFrame(parsed);
    } catch {
      // Ignore malformed SSE payload
    }
  }
}

export async function teamRequest<T>(
  creds: AwbSessionCredentials,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  refreshToken?: RefreshTokenFn,
): Promise<T> {
  const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, path);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${creds.nodeAccessToken}`,
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return teamRequest<T>(next, method, path, body);
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(json?.detail?.error || json?.error || `Team HTTP ${res.status}`);
  }
  if (json && typeof json === "object" && !Array.isArray(json) && "result" in json) {
    return (json as { result: T }).result;
  }
  return json as T;
}

export async function fetchTeamSpaces(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem[]> {
  const raw = await teamRequest<{ spaces?: TeamSpaceItem[] } | TeamSpaceItem[]>(
    creds,
    "GET",
    "/team/v1/spaces",
    undefined,
    refreshToken,
  );
  return Array.isArray(raw) ? raw : (raw.spaces ?? []);
}

function extractList<T>(raw: unknown, key: string): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object") {
    const val = (raw as Record<string, unknown>)[key];
    if (Array.isArray(val)) return val as T[];
  }
  return [];
}

export async function fetchSpaceCatalog(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  members: TeamActorEntry[];
  employees: TeamActorEntry[];
  squads: TeamSquadEntry[];
  statuses: TeamStatusEntry[];
  labels: TeamLabelEntry[];
  projects: TeamProjectEntry[];
}> {
  const id = encodeURIComponent(spaceId);
  const [membersRaw, empRaw, squadsRaw, statusesRaw, labelsRaw, projectsRaw] = await Promise.all([
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/members`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/employees`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/squads`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/statuses`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/labels`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/projects`, undefined, refreshToken).catch(() => []),
  ]);

  return {
    members: extractList<TeamActorEntry>(membersRaw, "members"),
    employees: extractList<TeamActorEntry>(empRaw, "employees"),
    squads: extractList<TeamSquadEntry>(squadsRaw, "squads"),
    statuses: extractList<TeamStatusEntry>(statusesRaw, "statuses"),
    labels: extractList<TeamLabelEntry>(labelsRaw, "labels"),
    projects: extractList<TeamProjectEntry>(projectsRaw, "projects"),
  };
}

export async function fetchTeamInbox(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamInboxEntry[]> {
  const raw = await teamRequest<
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
  >(creds, "GET", `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox`, undefined, refreshToken);
  const list = Array.isArray(raw) ? raw : (raw.items ?? []);
  return list.map((item) => {
    const issue = (item.issue && typeof item.issue === "object"
      ? item.issue
      : item) as Record<string, unknown>;
    return {
      id: String(item.id ?? issue.id ?? ""),
      issue_id: String(item.issue_id ?? issue.id ?? ""),
      title: String(issue.title ?? item.title ?? "Untitled Issue"),
      identifier: String(issue.identifier ?? item.identifier ?? "TEAM"),
      status_name: String(issue.status_name ?? "Open"),
      priority: (issue.priority as TeamInboxEntry["priority"]) ?? "medium",
      unread: Boolean(item.unread ?? true),
      summary: String(item.summary ?? issue.description ?? "").slice(0, 120),
      updated_at: String(item.updated_at ?? issue.updated_at ?? ""),
    };
  });
}

export async function fetchTeamIssueDetail(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueDetail> {
  const [issue, commentsRaw] = await Promise.all([
    teamRequest<Record<string, unknown>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}`,
      undefined,
      refreshToken,
    ),
    teamRequest<{ comments?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}/comments`,
      undefined,
      refreshToken,
    ),
  ]);
  const commentsList = Array.isArray(commentsRaw) ? commentsRaw : (commentsRaw.comments ?? []);
  const comments: TeamCommentEntry[] = commentsList.map((c) => ({
    id: String(c.id ?? ""),
    issue_id: String(c.issue_id ?? issueId),
    author_id: c.author_id ? String(c.author_id) : undefined,
    author_name: String(c.author_name ?? c.author_id ?? "Member"),
    author_type: (c.author_type as TeamCommentEntry["author_type"]) ?? "member",
    content: String(c.content ?? ""),
    revision: typeof c.revision === "number" ? c.revision : undefined,
    created_at: String(c.created_at ?? ""),
  }));
  const attachments = Array.isArray(issue.attachments)
    ? (issue.attachments as Array<Record<string, unknown>>)
        .filter((a) => a && typeof a === "object")
        .map((a) => ({
          id: String(a.id ?? ""),
          blob_id: a.blob_id ? String(a.blob_id) : undefined,
          filename: String(a.filename ?? "attachment"),
          content_type: a.content_type ? String(a.content_type) : undefined,
          size_bytes: typeof a.size_bytes === "number" ? a.size_bytes : undefined,
        }))
    : undefined;
  let reactions: Record<string, number> | undefined;
  if (Array.isArray(issue.reactions)) {
    const counts: Record<string, number> = {};
    for (const r of issue.reactions as Array<Record<string, unknown>>) {
      const emoji = String(r?.emoji ?? "").trim();
      if (emoji) counts[emoji] = (counts[emoji] ?? 0) + 1;
    }
    reactions = counts;
  } else if (issue.reactions && typeof issue.reactions === "object") {
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(issue.reactions as Record<string, unknown>)) {
      if (typeof v === "number") counts[k] = v;
    }
    reactions = counts;
  }
  return {
    id: String(issue.id ?? issueId),
    space_id: String(issue.space_id ?? ""),
    identifier: String(issue.identifier ?? "TEAM"),
    title: String(issue.title ?? ""),
    description: String(issue.description ?? ""),
    status_id: issue.status_id ? String(issue.status_id) : undefined,
    status_name: String(issue.status_name ?? "Open"),
    priority: (issue.priority as TeamIssueDetail["priority"]) ?? "medium",
    assignee_id: issue.assignee_id ? String(issue.assignee_id) : undefined,
    assignee_type: issue.assignee_type as TeamIssueDetail["assignee_type"],
    assignee_name: String(issue.assignee_name ?? issue.assignee_id ?? "Unassigned"),
    revision: typeof issue.revision === "number" ? issue.revision : undefined,
    attachments,
    reactions,
    updated_at: String(issue.updated_at ?? ""),
    comments,
  };
}

export async function fetchPersonalUsageHistory(
  creds: AwbSessionCredentials,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  try {
    return await teamRequest<Record<string, unknown>>(
      creds,
      "POST",
      "/me/usage-history",
      { days },
      refreshToken,
    );
  } catch {
    return null;
  }
}

export async function fetchSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  mineOnly = false,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueSummary[]> {
  const sp = encodeURIComponent(spaceId);
  const path = mineOnly ? `/team/v1/spaces/${sp}/my-issues` : `/team/v1/spaces/${sp}/issues`;
  const raw = await teamRequest<unknown>(creds, "GET", path, undefined, refreshToken);
  return extractList<Record<string, unknown>>(raw, "issues").map((it) => ({
    id: String(it.id ?? ""),
    space_id: String(it.space_id ?? spaceId),
    identifier: String(it.identifier ?? "TEAM"),
    title: String(it.title ?? "Untitled"),
    status_id: it.status_id ? String(it.status_id) : undefined,
    status_name: String(it.status_name ?? "Open"),
    priority: (it.priority as TeamIssueSummary["priority"]) ?? "medium",
    assignee_id: it.assignee_id ? String(it.assignee_id) : undefined,
    assignee_type: it.assignee_type as TeamIssueSummary["assignee_type"],
    assignee_name: String(it.assignee_name ?? "Unassigned"),
    project_id: it.project_id ? String(it.project_id) : undefined,
    updated_at: String(it.updated_at ?? ""),
  }));
}

export async function createSpaceIssue(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    title: string;
    description?: string;
    priority?: string;
    status_id?: string;
    parent_issue_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueSummary> {
  const it = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues`,
    body,
    refreshToken,
  );
  return {
    id: String(it.id ?? `iss-${Date.now()}`),
    space_id: String(it.space_id ?? spaceId),
    identifier: String(it.identifier ?? "TEAM"),
    title: String(it.title ?? body.title),
    status_id: it.status_id ? String(it.status_id) : body.status_id,
    status_name: String(it.status_name ?? "Open"),
    priority: (it.priority as TeamIssueSummary["priority"]) ?? "medium",
    assignee_name: String(it.assignee_name ?? "Unassigned"),
    parent_issue_id: it.parent_issue_id ? String(it.parent_issue_id) : body.parent_issue_id ?? null,
    updated_at: String(it.updated_at ?? "just now"),
  };
}

const BUILTIN_STATUS_KEY_MAP: Record<string, string> = {
  open: "todo",
  todo: "todo",
  backlog: "backlog",
  "in progress": "in_progress",
  in_progress: "in_progress",
  "in review": "in_review",
  in_review: "in_review",
  done: "done",
  completed: "done",
  cancelled: "cancelled",
  canceled: "cancelled",
};

/** Resolve a status display label or key to its Control Plane wire status key (e.g. "In Progress" -> "in_progress"). */
export function statusNameToWireKey(
  nameOrKey: string,
  statuses?: Array<{ key?: string; name: string }>,
): string {
  const clean = nameOrKey.trim();
  if (!clean) return "todo";
  const lower = clean.toLowerCase();
  if (statuses && statuses.length > 0) {
    const matched = statuses.find(
      (s) => (s.key && s.key.toLowerCase() === lower) || s.name.toLowerCase() === lower,
    );
    if (matched) {
      return matched.key || matched.name.toLowerCase().replace(/\s+/g, "_");
    }
  }
  return BUILTIN_STATUS_KEY_MAP[lower] ?? lower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Build Control Plane PATCH /team/v1/issues/{id} wire body matching Beatrice IssueProperties.tsx. */
export function buildIssuePatchWireBody(
  patch: {
    status?: string;
    status_name?: string;
    status_id?: string;
    priority?: string;
    title?: string;
    description?: string;
    assignee_type?: string;
    assignee_id?: string | null;
    project_id?: string | null;
    parent_issue_id?: string | null;
    due_date?: string | null;
    properties?: Record<string, unknown>;
    meta?: Record<string, string>;
    revision?: number;
  },
  statuses?: Array<{ key?: string; name: string }>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const statusVal = patch.status ?? (patch.status_name ? statusNameToWireKey(patch.status_name, statuses) : undefined);
  if (statusVal) body.status = statusVal;
  if (patch.status_id) body.status_id = patch.status_id;
  if (patch.priority !== undefined) body.priority = patch.priority;
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.assignee_type !== undefined) body.assignee_type = patch.assignee_type;
  if (patch.assignee_id !== undefined) body.assignee_id = patch.assignee_id;
  if (patch.project_id !== undefined) body.project_id = patch.project_id;
  if (patch.parent_issue_id !== undefined) body.parent_issue_id = patch.parent_issue_id;
  if (patch.due_date !== undefined) body.due_date = patch.due_date;
  if (patch.properties !== undefined) body.properties = patch.properties;
  if (patch.meta !== undefined) body.meta = patch.meta;
  if (patch.revision !== undefined) body.revision = patch.revision;
  return body;
}

export async function patchTeamIssue(
  creds: AwbSessionCredentials,
  issueId: string,
  patch: {
    status?: string;
    status_name?: string;
    status_id?: string;
    priority?: string;
    title?: string;
    description?: string;
    assignee_type?: string;
    assignee_id?: string | null;
    project_id?: string | null;
    parent_issue_id?: string | null;
    due_date?: string | null;
    properties?: Record<string, unknown>;
    meta?: Record<string, string>;
    revision?: number;
  },
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<void> {
  const wireBody = buildIssuePatchWireBody(patch, statuses);
  await teamRequest(creds, "PATCH", `/team/v1/issues/${encodeURIComponent(issueId)}`, wireBody, refreshToken);
}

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

export const TEAM_SSE_KEEPALIVE_TIMEOUT_MS = 45_000;

export function startTeamEventStream(
  getCreds: () => AwbSessionCredentials | null,
  refreshToken: RefreshTokenFn,
  onFrame: (frame: TeamEventFrame) => void,
  idleTimeoutMs = TEAM_SSE_KEEPALIVE_TIMEOUT_MS,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffResolve: (() => void) | null = null;
  let backoffMs = 500;
  let needsReset = false;

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const clearBackoffTimer = () => {
    if (backoffTimer !== null) {
      clearTimeout(backoffTimer);
      backoffTimer = null;
    }
    if (backoffResolve) {
      const fn = backoffResolve;
      backoffResolve = null;
      fn();
    }
  };

  const armIdleTimer = (activeController: AbortController) => {
    clearIdleTimer();
    if (idleTimeoutMs <= 0) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      activeController.abort();
    }, idleTimeoutMs);
  };

  const connect = async () => {
    while (!stopped) {
      const creds = getCreds();
      if (!creds) return;
      const activeController = new AbortController();
      controller = activeController;
      try {
        const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, "/team/v1/events");
        armIdleTimer(activeController);
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${creds.nodeAccessToken}`,
            ...extraHeaders,
          },
          signal: activeController.signal,
        });
        if (res.status === 401) {
          clearIdleTimer();
          await refreshToken();
          continue;
        }
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        backoffMs = 500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          armIdleTimer(activeController);
          const { value, done } = await reader.read();
          if (done || stopped) break;
          armIdleTimer(activeController);
          buffer = parseSseChunk(buffer + decoder.decode(value, { stream: true }), (frame) => {
            if (frame.type === "ready") {
              onFrame({ type: "connection", state: "open" });
              if (needsReset) {
                needsReset = false;
                onFrame({ type: "reset" });
              }
            } else {
              onFrame(frame);
            }
          });
        }
      } catch {
        // Reconnect with exponential backoff below (including 45s keepalive timeout abort)
      } finally {
        clearIdleTimer();
      }
      if (stopped) break;
      needsReset = true;
      onFrame({ type: "connection", state: "closed" });
      await new Promise<void>((resolve) => {
        backoffResolve = resolve;
        backoffTimer = setTimeout(() => {
          backoffTimer = null;
          backoffResolve = null;
          resolve();
        }, backoffMs);
      });
      backoffMs = Math.min(backoffMs * 2, 10_000);
    }
  };

  void connect();
  return () => {
    stopped = true;
    clearIdleTimer();
    clearBackoffTimer();
    controller?.abort();
  };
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

export async function fetchSpaceUsageOverview(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamUsageOverview | null> {
  try {
    const raw = await teamRequest<Record<string, unknown>>(
      creds,
      "GET",
      `/team/v1/spaces/${encodeURIComponent(spaceId)}/usage/overview`,
      undefined,
      refreshToken,
    );
    const activity = Array.isArray(raw.employee_activity) ? raw.employee_activity : [];
    return {
      totalRuns: Number(raw.total_runs ?? 0),
      completedRuns: Number(raw.completed_runs ?? 0),
      activeEmployees: Number(raw.active_employees ?? activity.length),
      avgDurationSec: Number(raw.avg_duration_sec ?? 0),
      employeeActivity: activity.map((item) => {
        const obj = item as Record<string, unknown>;
        return {
          employeeId: String(obj.employee_id ?? ""),
          employeeName: String(obj.employee_name ?? obj.employee_id ?? "Employee"),
          runs: Number(obj.runs ?? 0),
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function archiveTeamInboxItem(
  creds: AwbSessionCredentials,
  _spaceId: string,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/archive`,
    {},
    refreshToken,
  );
}

export async function markTeamInboxRead(
  creds: AwbSessionCredentials,
  _spaceId: string,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/read`,
    {},
    refreshToken,
  );
}

/** Control Plane `/team/v1/spaces/{id}/employees` uses `"claude" | "codex"` on the wire. */
export function toTeamEmployeeWireEngine(engine: AgentEngine): "claude" | "codex" {
  return engine === "codex" ? "codex" : "claude";
}

export function fromTeamEmployeeWireEngine(raw: unknown): AgentEngine {
  return raw === "codex" ? "codex" : "claude-code";
}

export async function createTeamSpace(
  creds: AwbSessionCredentials,
  payload: { name: string; slug: string; issue_prefix?: string; description?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    "/team/v1/spaces",
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `space-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    slug: String(raw.slug ?? payload.slug),
    role: String(raw.role ?? "owner"),
    issue_prefix: String(raw.issue_prefix ?? payload.issue_prefix ?? "TEAM"),
    description: String(raw.description ?? payload.description ?? ""),
    pinned: Boolean(raw.pinned ?? false),
  };
}

export async function updateTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  patch: { name?: string; description?: string; issue_prefix?: string; context?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}`,
    patch,
    refreshToken,
  );
  return {
    id: String(raw.id ?? spaceId),
    name: String(raw.name ?? patch.name ?? ""),
    slug: String(raw.slug ?? ""),
    role: String(raw.role ?? "owner"),
    issue_prefix: String(raw.issue_prefix ?? patch.issue_prefix ?? ""),
    description: String(raw.description ?? patch.description ?? ""),
    pinned: Boolean(raw.pinned ?? false),
  };
}

export async function pinTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  pinned: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pin`,
    { pinned },
    refreshToken,
  );
}

export async function createSpaceShareLink(
  creds: AwbSessionCredentials,
  spaceId: string,
  role: "member" | "admin" = "member",
  expiresInHours = 168,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; code: string; url: string }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links`,
    { role, expires_in: expiresInHours },
    refreshToken,
  );
  const code = String(raw.code ?? "");
  const base = creds.controlPlaneUrl.replace(/\/+$/, "");
  return {
    id: String(raw.id ?? ""),
    code,
    url: String(raw.url ?? (code ? `${base}/team/join/${code}` : `${base}/team/spaces/${spaceId}`)),
  };
}

export async function fetchSpaceMembers(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceMember[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "members").map((m) => ({
    user_id: String(m.user_id ?? m.id ?? ""),
    username: String(m.username ?? m.name ?? ""),
    display_name: String(m.display_name ?? m.name ?? m.username ?? ""),
    role: (m.role === "owner" || m.role === "admin" ? m.role : "member") as TeamSpaceMember["role"],
    kind: m.kind === "ai" ? "ai" : "human",
  }));
}

export async function addSpaceMember(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { user_id: string; role: "admin" | "member" },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members`,
    payload,
    refreshToken,
  );
}

export async function updateSpaceMemberRole(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  role: "admin" | "member",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
    { role },
    refreshToken,
  );
}

export async function removeSpaceMember(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceLabels(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamLabelEntry[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/labels`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "labels").map((l) => ({
    id: String(l.id ?? ""),
    name: String(l.name ?? ""),
    color: String(l.color ?? "#3b82f6"),
    description: l.description ? String(l.description) : "",
    resource_type: l.resource_type === "skill" ? "skill" : "issue",
  }));
}

export async function createSpaceLabel(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; color: string; description?: string; resource_type?: "issue" | "skill" },
  refreshToken?: RefreshTokenFn,
): Promise<TeamLabelEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/labels`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `lbl-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    color: String(raw.color ?? payload.color),
    description: String(raw.description ?? payload.description ?? ""),
    resource_type: payload.resource_type ?? "issue",
  };
}

export async function deleteSpaceLabel(
  creds: AwbSessionCredentials,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/labels/${encodeURIComponent(labelId)}`, undefined, refreshToken);
}

export async function fetchSpaceStatuses(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamStatusEntry[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "statuses").map((s, idx) => ({
    id: String(s.id ?? ""),
    key: s.key ? String(s.key) : undefined,
    name: String(s.name ?? ""),
    category: String(s.category ?? "started"),
    color: String(s.color ?? "#64748b"),
    is_system: Boolean(s.is_system ?? false),
    position: Number(s.position ?? idx),
  }));
}

export async function createSpaceStatus(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; category: "unstarted" | "started" | "done" | "closed"; color?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamStatusEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `st-${Date.now()}`),
    key: raw.key ? String(raw.key) : undefined,
    name: String(raw.name ?? payload.name),
    category: String(raw.category ?? payload.category),
    color: String(raw.color ?? payload.color ?? "#3b82f6"),
  };
}

export async function reorderSpaceStatuses(
  creds: AwbSessionCredentials,
  spaceId: string,
  category: string,
  ids: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses/reorder`,
    { category, ids, include_system: true },
    refreshToken,
  );
}

export async function deleteSpaceStatus(
  creds: AwbSessionCredentials,
  statusId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/statuses/${encodeURIComponent(statusId)}`, undefined, refreshToken);
}

export async function fetchSpaceWorkflows(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamWorkflowItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/workflows`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "workflows").map((w) => ({
    id: String(w.id ?? ""),
    space_id: String(w.space_id ?? spaceId),
    name: String(w.name ?? ""),
    description: String(w.description ?? ""),
    is_default: Boolean(w.is_default ?? false),
    steps: Array.isArray(w.steps)
      ? (w.steps as Array<Record<string, unknown>>).map((st) => ({
          status_key: String(st.status_key ?? ""),
          handler_type:
            st.handler && typeof st.handler === "object"
              ? String((st.handler as Record<string, unknown>).type ?? "none")
              : "none",
        }))
      : [],
  }));
}

export async function createSpaceWorkflow(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; description?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamWorkflowItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/workflows`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `wf-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    is_default: false,
    steps: [],
  };
}

export async function deleteSpaceWorkflow(
  creds: AwbSessionCredentials,
  workflowId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/workflows/${encodeURIComponent(workflowId)}`, undefined, refreshToken);
}

export async function fetchSpaceQuickActions(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamQuickActionItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/quick-actions`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "quick_actions").map((qa) => ({
    id: String(qa.id ?? ""),
    space_id: String(qa.space_id ?? spaceId),
    name: String(qa.name ?? ""),
    description: String(qa.description ?? ""),
    visibility: (qa.visibility === "private" ? "private" : "public") as QuickActionVisibility,
    target_type: (
      qa.target_type === "employee" || qa.target_type === "squad" ? qa.target_type : ""
    ) as QuickActionTargetType,
    target_id: String(qa.target_id ?? ""),
    target_name: qa.target_name ? String(qa.target_name) : undefined,
    prompt: String(qa.prompt ?? ""),
    status: qa.status === "archived" ? "archived" : "active",
  }));
}

export async function createSpaceQuickAction(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    name: string;
    visibility: QuickActionVisibility;
    target_type: QuickActionTargetType;
    target_id: string;
    prompt: string;
    description?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamQuickActionItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/quick-actions`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `qa-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    visibility: payload.visibility,
    target_type: payload.target_type,
    target_id: payload.target_id,
    prompt: String(raw.prompt ?? payload.prompt),
    status: "active",
  };
}

export async function deleteSpaceQuickAction(
  creds: AwbSessionCredentials,
  quickActionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/quick-actions/${encodeURIComponent(quickActionId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceMcpServers(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "mcp_servers").map((s) => ({
    id: String(s.id ?? ""),
    space_id: String(s.space_id ?? spaceId),
    name: String(s.name ?? ""),
    transport: String(s.transport ?? "http"),
    enabled: s.enabled !== false,
    employee_count: Number(s.employee_count ?? 0),
  }));
}

export async function createSpaceMcpServer(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; config: Record<string, unknown> },
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `mcp-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    transport: String(raw.transport ?? (payload.config.command ? "stdio" : "http")),
    config: payload.config,
    enabled: true,
    employee_count: 0,
  };
}

export async function deleteSpaceMcpServer(
  creds: AwbSessionCredentials,
  spaceId: string,
  serverId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers/${encodeURIComponent(serverId)}`,
    undefined,
    refreshToken,
  );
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

// --- Wave C: Issues batch, labels, wakeups, PRs, Quick Action run ---

export async function batchUpdateSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueIds: string[],
  fields: { status?: string; priority?: string },
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<void> {
  const wireFields: { status?: string; priority?: string } = {
    ...(fields.status ? { status: statusNameToWireKey(fields.status, statuses) } : {}),
    ...(fields.priority ? { priority: fields.priority } : {}),
  };
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/batch`,
    { issue_ids: issueIds, fields: wireFields },
    refreshToken,
  );
}

export async function batchDeleteSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/batch-delete`,
    { issue_ids: issueIds },
    refreshToken,
  );
}

export async function addIssueLabel(
  creds: AwbSessionCredentials,
  issueId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/labels`,
    { label_id: labelId },
    refreshToken,
  );
}

export async function removeIssueLabel(
  creds: AwbSessionCredentials,
  issueId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/labels/${encodeURIComponent(labelId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchIssueWakeups(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueWakeup[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "wakeups").map((w) => ({
    id: String(w.id ?? ""),
    issue_id: issueId,
    schedule: String(w.schedule ?? w.cron ?? w.trigger_at ?? "0 9 * * *"),
    instruction: String(w.instruction ?? ""),
    enabled: w.enabled !== false,
  }));
}

export async function createIssueWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  payload: { schedule: string; instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueWakeup> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `wk-${Date.now()}`),
    issue_id: issueId,
    schedule: String(raw.schedule ?? payload.schedule),
    instruction: String(raw.instruction ?? payload.instruction),
    enabled: true,
  };
}

export async function deleteIssueWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  wakeupId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups/${encodeURIComponent(wakeupId)}`,
    undefined,
    refreshToken,
  );
}

export async function runIssueQuickAction(
  creds: AwbSessionCredentials,
  issueId: string,
  quickActionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/quick-actions/${encodeURIComponent(quickActionId)}/run`,
    {},
    refreshToken,
  );
}

/** Pull requests linked to an issue (strictly Git/MR only; zero SVN per ADR-0039). */
export async function fetchIssuePullRequests(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssuePullRequest[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "pull_requests").map((pr) => ({
    id: String(pr.id ?? ""),
    title: String(pr.title ?? pr.url ?? "Pull Request"),
    url: String(pr.url ?? ""),
    state: String(pr.state ?? "open"),
  }));
}

export async function linkIssuePullRequest(
  creds: AwbSessionCredentials,
  issueId: string,
  url: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssuePullRequest> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests`,
    { url },
    refreshToken,
  );
  return {
    id: String(raw.id ?? `pr-${Date.now()}`),
    title: String(raw.title ?? url),
    url: String(raw.url ?? url),
    state: String(raw.state ?? "open"),
  };
}

export async function unlinkIssuePullRequest(
  creds: AwbSessionCredentials,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests/${encodeURIComponent(prId)}`,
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

export async function fetchTeamTemplates(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamTemplateItem[]> {
  const raw = await teamRequest<unknown>(creds, "GET", "/team/v1/templates", undefined, refreshToken);
  return extractList<Record<string, unknown>>(raw, "templates").map((tpl) => ({
    id: String(tpl.id ?? ""),
    name: String(tpl.name ?? ""),
    description: String(tpl.description ?? ""),
    category: String(tpl.category ?? "engineering"),
    employees_count: Number(tpl.employees_count ?? 1),
    skills_count: Number(tpl.skills_count ?? 1),
  }));
}

export async function previewTeamTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamTemplatePreview> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/preview`,
    { space_id: spaceId },
    refreshToken,
  );
  const rawItems = Array.isArray(raw?.items) ? (raw.items as Array<Record<string, unknown>>) : [];
  return {
    template_id: templateId,
    items: rawItems.map((it) => ({
      kind: String(it.kind ?? "employee"),
      name: String(it.name ?? it.new_name ?? ""),
      conflict: Boolean(it.conflict),
    })),
  };
}

export async function installTeamTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ installId: string }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/install`,
    { space_id: spaceId },
    refreshToken,
  );
  return { installId: String(raw?.install_id ?? raw?.id ?? `inst-${Date.now()}`) };
}

export async function undoTeamTemplateInstall(
  creds: AwbSessionCredentials,
  installId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/template-installs/${encodeURIComponent(installId)}/undo`,
    {},
    refreshToken,
  );
}

// --- Wave D: Employee 30-day run counts & Solo-Team collaboration token ---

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

export async function requestTeamSoloToken(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const raw = await teamRequest<{ token?: string }>(
    creds,
    "POST",
    "/team/v1/me/solo-token",
    { session_id: sessionId },
    refreshToken,
  );
  return String(raw?.token ?? "");
}

export async function revokeTeamSoloToken(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/me/solo-token/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

// --- P0 Real Integration: Space Pins & Issue Runs ---

export async function fetchSpacePins(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamPinRecord[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "pins").map((p) => ({
    id: String(p.item_id ?? p.issue_id ?? p.id ?? ""),
    pin_id: String(p.id ?? p.pin_id ?? ""),
    item_type: (p.item_type as TeamPinRecord["item_type"]) ?? "issue",
    identifier: String(p.identifier ?? p.item_identifier ?? "PIN"),
    title: String(p.title ?? p.name ?? ""),
  }));
}

export async function pinSpaceItem(
  creds: AwbSessionCredentials,
  spaceId: string,
  item: { item_type: "issue" | "project" | "view"; item_id: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ pin_id: string }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins`,
    item,
    refreshToken,
  );
  return { pin_id: String(raw?.id ?? `pin-${Date.now()}`) };
}

export async function unpinSpaceItem(
  creds: AwbSessionCredentials,
  pinId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/pins/${encodeURIComponent(pinId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchIssueRuns(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueRunItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/runs`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "runs").map((r) => ({
    id: String(r.id ?? ""),
    issue_id: String(r.issue_id ?? issueId),
    employee_name: String(r.employee_name ?? r.actor_name ?? "Digital Employee"),
    status: String(r.status ?? "completed"),
    started_at: String(r.started_at ?? r.created_at ?? "刚刚"),
    duration_ms: typeof r.duration_ms === "number" ? r.duration_ms : undefined,
    tokens: typeof r.total_tokens === "number" ? r.total_tokens : typeof r.tokens === "number" ? r.tokens : undefined,
    summary: r.summary ? String(r.summary) : r.error ? String(r.error) : undefined,
  }));
}

export async function cancelIssueRun(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/runs/${encodeURIComponent(runId)}/cancel`,
    {},
    refreshToken,
  );
}

export async function retryIssueRun(
  creds: AwbSessionCredentials,
  runId: string,
  fresh = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/runs/${encodeURIComponent(runId)}/retry`,
    { fresh },
    refreshToken,
  );
}

