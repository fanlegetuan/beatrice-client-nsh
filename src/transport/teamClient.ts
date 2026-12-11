import { buildCpFetchTarget } from "./controlPlane";
import type { RefreshTokenFn } from "./nodeClient";
import type {
  AwbSessionCredentials,
  TeamActorEntry,
  TeamAutopilotItem,
  TeamChatMessage,
  TeamChatSession,
  TeamCommentEntry,
  TeamEmployeeDetail,
  TeamGoalItem,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamIssueSummary,
  TeamLabelEntry,
  TeamProjectDetail,
  TeamProjectEntry,
  TeamSkillItem,
  TeamSpaceItem,
  TeamSquadDetail,
  TeamSquadEntry,
  TeamStatusEntry,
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
    created_at: String(c.created_at ?? ""),
  }));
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
  body: { title: string; description?: string; priority?: string; status_id?: string },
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
    updated_at: String(it.updated_at ?? "just now"),
  };
}

export async function patchTeamIssue(
  creds: AwbSessionCredentials,
  issueId: string,
  patch: { status_name?: string; status_id?: string; priority?: string; title?: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/issues/${encodeURIComponent(issueId)}`, patch, refreshToken);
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
    title: String(g.title ?? ""),
    status: (g.status as TeamGoalItem["status"]) ?? "active",
    progress: Number(g.progress ?? 0),
    owner_name: String(g.owner_name ?? "Team"),
    summary: String(g.description ?? g.summary ?? ""),
  }));
}

export async function triggerGoalAction(
  creds: AwbSessionCredentials,
  goalId: string,
  action: "pause" | "resume",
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
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "employees").map((e) => ({
    id: String(e.id ?? ""),
    name: String(e.name ?? ""),
    display_name: String(e.display_name ?? e.name ?? ""),
    engine: e.engine === "codex" ? "codex" : "claude-code",
    model: String(e.model ?? "claude-sonnet-4-6"),
    role: String(e.role ?? "employee"),
    status: (e.status as TeamEmployeeDetail["status"]) ?? "online",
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

export function startTeamEventStream(
  getCreds: () => AwbSessionCredentials | null,
  refreshToken: RefreshTokenFn,
  onFrame: (frame: TeamEventFrame) => void,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let backoffMs = 500;
  let needsReset = false;

  const connect = async () => {
    while (!stopped) {
      const creds = getCreds();
      if (!creds) return;
      controller = new AbortController();
      try {
        const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, "/team/v1/events");
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${creds.nodeAccessToken}`,
            ...extraHeaders,
          },
          signal: controller.signal,
        });
        if (res.status === 401) {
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
          const { value, done } = await reader.read();
          if (done || stopped) break;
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
        // Reconnect with exponential backoff below
      }
      if (stopped) break;
      needsReset = true;
      onFrame({ type: "connection", state: "closed" });
      await new Promise((r) => setTimeout(r, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 10_000);
    }
  };

  void connect();
  return () => {
    stopped = true;
    controller?.abort();
  };
}
