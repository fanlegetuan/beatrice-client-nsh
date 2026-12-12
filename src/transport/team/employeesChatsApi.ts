import type { RefreshTokenFn } from "../nodeClient";
import type {
  AgentEngine,
  AwbSessionCredentials,
  SshHostItem,
  TeamChatMessage,
  TeamChatSession,
  TeamEmployeeDetail,
  TeamMcpServerItem,
} from "../types";
import { extractList, fromTeamEmployeeWireEngine, teamRequest, toTeamEmployeeWireEngine } from "./core";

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
