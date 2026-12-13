import { signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { hydrateSpaceWakeupFromSettings } from "./teamP1/spaceSettingsP1Store";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  addEmployeeSshHost,
  addSpaceMember,
  assignEmployeeMcpServer,
  createSpaceLabel,
  createSpaceMcpServer,
  createSpaceQuickAction,
  createSpaceStatus,
  createSpaceWorkflow,
  deleteSpaceLabel,
  deleteSpaceMcpServer,
  deleteSpaceQuickAction,
  deleteSpaceStatus,
  deleteSpaceWorkflow,
  fetchEmployeeEnv,
  fetchEmployeeMcpServers,
  fetchEmployeeSshHosts,
  fetchSpaceDetail,
  fetchSpaceLabels,
  fetchSpaceMcpServers,
  fetchSpaceMembers,
  fetchSpaceQuickActions,
  fetchSpaceStatuses,
  fetchSpaceWorkflows,
  putEmployeeEnv,
  removeEmployeeSshHost,
  removeSpaceMember,
  reorderSpaceStatuses,
  unassignEmployeeMcpServer,
  updateSpaceLabel,
  updateSpaceMcpServer,
  updateSpaceMemberRole,
  updateSpaceQuickAction,
  updateSpaceStatus,
} from "../transport/teamClient";
import type {
  AgentEngine,
  AwbSessionCredentials,
  ConnectionMode,
  QuickActionTargetType,
  QuickActionVisibility,
  SshHostItem,
  TeamLabelEntry,
  TeamMcpServerItem,
  TeamQuickActionItem,
  TeamSpaceItem,
  TeamSpaceMember,
  TeamStatusEntry,
  TeamWorkflowItem,
} from "../transport/types";

export type TeamSpaceSettingsTab =
  | "general"
  | "members"
  | "templates"
  | "workflows"
  | "wakeups"
  | "labels"
  | "properties"
  | "quick-actions"
  | "preferences"
  | "notifications"
  | "code"
  | "mcp";

export const SPACE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Derives a Control Plane compliant kebab-case slug (`[a-z0-9-]`, max 64 chars) from any space name. */
export function deriveSpaceSlug(rawName: string): string {
  const ascii = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  if (ascii && SPACE_SLUG_RE.test(ascii)) return ascii;
  let hash = 0;
  for (let i = 0; i < rawName.length; i++) {
    hash = ((hash * 31) + rawName.charCodeAt(i)) >>> 0;
  }
  const suffix = hash ? hash.toString(36) : "team";
  return `space-${suffix}`;
}

/** Normalizes issue prefix to uppercase ASCII alphanumerics (max 10 chars), deriving from slug if blank. */
export function normalizeSpacePrefix(raw: string, fallbackSlug = "team"): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  if (cleaned) return cleaned;
  const fromSlug = fallbackSlug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  return fromSlug || "TEAM";
}

/** Validates required fields for creating a Team Digital Employee per `awb_cp/team/employees.py`. */
export function validateEmployeeCreateInput(input: {
  name: string;
  engine: AgentEngine;
  model: string;
}): { ok: true } | { ok: false; error: string } {
  const name = input.name.trim();
  const model = input.model.trim();
  if (!name) return { ok: false, error: "员工名称不能为空" };
  if (name.length > 128) return { ok: false, error: "员工名称不能超过 128 字符" };
  if (input.engine !== "claude-code" && input.engine !== "codex") {
    return { ok: false, error: "仅支持 claude-code 或 codex 引擎" };
  }
  if (!model) return { ok: false, error: "模型 ID 不能为空" };
  return { ok: true };
}

export const spaceSettingsTab = signal<TeamSpaceSettingsTab>("general");
export const spaceDetailSnapshot = signal<TeamSpaceItem | null>(null);
export const spaceMembers = signal<TeamSpaceMember[]>([]);
export const spaceLabels = signal<TeamLabelEntry[]>([]);
export const spaceStatuses = signal<TeamStatusEntry[]>([]);
export const spaceWorkflows = signal<TeamWorkflowItem[]>([]);
export const spaceQuickActions = signal<TeamQuickActionItem[]>([]);
export const spaceMcpServers = signal<TeamMcpServerItem[]>([]);
export const spaceInviteUrl = signal<string>("");

export const selectedEmployeeId = signal<string | null>(null);
export const employeeEnvById = signal<Record<string, Record<string, string>>>({});
export const employeeSshById = signal<Record<string, SshHostItem[]>>({});
export const employeeMcpById = signal<Record<string, string[]>>({});

export function resetTeamSpaceSettingsState(): void {
  spaceSettingsTab.set("general");
  spaceDetailSnapshot.set(null);
  spaceInviteUrl.set("");
  spaceMembers.set([]);
  spaceLabels.set([]);
  spaceStatuses.set([]);
  spaceWorkflows.set([]);
  spaceQuickActions.set([]);
  spaceMcpServers.set([]);
  selectedEmployeeId.set(null);
  employeeEnvById.set({});
  employeeSshById.set({});
  employeeMcpById.set({});
}

export function seedDemoTeamSpaceSettings(spaceId: string): void {
  spaceSettingsTab.set("general");
  spaceDetailSnapshot.set(null);
  spaceInviteUrl.set(`https://demo.local/team/join/${spaceId}-invite`);
  spaceMembers.set([
    { user_id: "usr-demo-1", username: "allengl", display_name: "Allen (Local Demo)", role: "owner", kind: "human" },
    { user_id: "usr-demo-2", username: "linus-qa", display_name: "Linus QA", role: "admin", kind: "human" },
  ]);
  spaceLabels.set([
    { id: "lbl-nsh", name: "NSH", color: "#3b82f6", description: "Native Shell client parity", resource_type: "issue" },
    { id: "lbl-ime", name: "Windows-IME", color: "#f59e0b", description: "CJK composition focus", resource_type: "issue" },
    { id: "lbl-p0", name: "P0-Blocker", color: "#ef4444", description: "Release gate blocker", resource_type: "issue" },
  ]);
  spaceStatuses.set([
    { id: "st-open", key: "open", name: "Open", category: "unstarted", color: "#64748b", is_system: true, position: 0 },
    { id: "st-prog", key: "in_progress", name: "In Progress", category: "started", color: "#3b82f6", is_system: true, position: 1 },
    { id: "st-rev", key: "in_review", name: "In Review", category: "started", color: "#a855f7", is_system: false, position: 2 },
    { id: "st-done", key: "done", name: "Done", category: "done", color: "#22c55e", is_system: true, position: 3 },
  ]);
  spaceWorkflows.set([
    {
      id: "wf-default",
      space_id: spaceId,
      name: "Default Delivery",
      description: "标准研发交付流转（Open -> In Progress -> In Review -> Done）",
      is_default: true,
      steps: [
        { status_key: "open", handler_type: "none" },
        { status_key: "in_progress", handler_type: "employee" },
        { status_key: "in_review", handler_type: "project_lead" },
        { status_key: "done", handler_type: "none" },
      ],
    },
  ]);
  spaceQuickActions.set([
    {
      id: "qa-review",
      space_id: spaceId,
      name: "触发架构复核",
      description: "指派 Amadeus 核对 diff 与协议契约",
      visibility: "public",
      target_type: "employee",
      target_id: "emp-amadeus",
      target_name: "Amadeus (数字员工)",
      prompt: "请检查本任务涉及的协议契约与单元测试覆盖率，并给出验收建议。",
      status: "active",
    },
  ]);
  spaceMcpServers.set([
    {
      id: "mcp-docs",
      space_id: spaceId,
      name: "team-docs-mcp",
      transport: "http",
      config: { type: "http", url: "https://mcp.internal/docs" },
      enabled: true,
      employee_count: 1,
    },
    {
      id: "mcp-ci",
      space_id: spaceId,
      name: "ci-runner-mcp",
      transport: "stdio",
      config: { command: "npx", args: ["-y", "@team/ci-mcp"] },
      enabled: true,
      employee_count: 0,
    },
  ]);
  employeeEnvById.set({
    "emp-amadeus": { RUST_LOG: "info", NODE_ENV: "production" },
    "emp-codex": { CODEX_TRACE: "1" },
  });
  employeeSshById.set({
    "emp-amadeus": [{ id: "emp-build-01", host: "10.0.0.42", port: 22, user: "ci", auth: "key" }],
    "emp-codex": [],
  });
  employeeMcpById.set({
    "emp-amadeus": ["mcp-docs"],
    "emp-codex": [],
  });
}

export async function loadRealTeamSpaceSettings(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const [detail, members, issueLabels, skillLabels, statuses, workflows, quickActions, mcpServers] = await Promise.all([
    fetchSpaceDetail(creds, spaceId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceDetail", e);
      return null;
    }),
    fetchSpaceMembers(creds, spaceId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceMembers", e);
      return [];
    }),
    fetchSpaceLabels(creds, spaceId, refreshToken, "issue").catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceLabels.issue", e);
      return [];
    }),
    fetchSpaceLabels(creds, spaceId, refreshToken, "skill").catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceLabels.skill", e);
      return [];
    }),
    fetchSpaceStatuses(creds, spaceId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceStatuses", e);
      return [];
    }),
    fetchSpaceWorkflows(creds, spaceId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceWorkflows", e);
      return [];
    }),
    fetchSpaceQuickActions(creds, spaceId, refreshToken, true).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceQuickActions", e);
      return [];
    }),
    fetchSpaceMcpServers(creds, spaceId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchSpaceMcpServers", e);
      return [];
    }),
  ]);
  spaceDetailSnapshot.set(detail);
  if (detail) hydrateSpaceWakeupFromSettings(detail.settings);
  spaceMembers.set(members);
  spaceLabels.set([...issueLabels, ...skillLabels]);
  spaceStatuses.set(statuses);
  spaceWorkflows.set(workflows);
  spaceQuickActions.set(quickActions);
  spaceMcpServers.set(mcpServers);
}

export async function loadEmployeeDetailResources(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [env, hosts, assignedMcp] = await Promise.all([
    fetchEmployeeEnv(creds, employeeId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchEmployeeEnv", e);
      return {};
    }),
    fetchEmployeeSshHosts(creds, employeeId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchEmployeeSshHosts", e);
      return [];
    }),
    fetchEmployeeMcpServers(creds, employeeId, refreshToken).catch((e) => {
      reportSilentError("teamSpaceSettings.fetchEmployeeMcpServers", e);
      return [];
    }),
  ]);
  employeeEnvById.update((prev) => ({ ...prev, [employeeId]: env }));
  employeeSshById.update((prev) => ({ ...prev, [employeeId]: hosts }));
  employeeMcpById.update((prev) => ({
    ...prev,
    [employeeId]: assignedMcp.map((s) => s.id),
  }));
}

export async function addSpaceMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  userIdOrName: string;
  role: "admin" | "member";
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const clean = params.userIdOrName.trim();
  if (!clean) return;
  if (params.mode === "real" && params.creds) {
    await addSpaceMember(params.creds, params.spaceId, { user_id: clean, role: params.role }, params.refreshToken);
    const refreshed = await fetchSpaceMembers(params.creds, params.spaceId, params.refreshToken).catch(() => null);
    if (refreshed) {
      spaceMembers.set(refreshed);
      return;
    }
  }
  const entry: TeamSpaceMember = {
    user_id: clean.startsWith("usr-") ? clean : `usr-${Date.now()}`,
    username: clean,
    display_name: clean,
    role: params.role,
    kind: "human",
    created_at: new Date().toISOString(),
  };
  spaceMembers.update((list) => [...list.filter((m) => m.user_id !== entry.user_id), entry]);
}

export async function changeSpaceMemberRoleAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await updateSpaceMemberRole(params.creds, params.spaceId, params.userId, params.role, params.refreshToken);
  }
  spaceMembers.update((list) =>
    list.map((m) => (m.user_id === params.userId ? { ...m, role: params.role } : m)),
  );
}

export async function removeSpaceMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  userId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await removeSpaceMember(params.creds, params.spaceId, params.userId, params.refreshToken);
  }
  spaceMembers.update((list) => list.filter((m) => m.user_id !== params.userId));
}

export async function createSpaceLabelAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  name: string;
  color: string;
  description?: string;
  resource_type?: "issue" | "skill";
  refreshToken: RefreshTokenFn;
}): Promise<TeamLabelEntry | null> {
  const name = params.name.trim();
  if (!name) return null;
  const resourceType = params.resource_type ?? "issue";
  const color = /^#[0-9a-fA-F]{6}$/.test(params.color.trim()) ? params.color.trim() : "#3b82f6";
  const created =
    params.mode === "real" && params.creds
      ? await createSpaceLabel(
          params.creds,
          params.spaceId,
          { name, color, description: params.description?.trim(), resource_type: resourceType },
          params.refreshToken,
        )
      : {
          id: `lbl-${Date.now()}`,
          name,
          color,
          description: params.description?.trim() ?? "",
          resource_type: resourceType,
          usage_count: 0,
          updated_at: new Date().toISOString(),
        };
  spaceLabels.update((list) => [...list, created]);
  return created;
}

export async function updateSpaceLabelAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  labelId: string;
  name: string;
  description: string;
  color: string;
  refreshToken: RefreshTokenFn;
}): Promise<boolean> {
  const name = params.name.trim();
  if (!name) return false;
  const color = /^#[0-9a-fA-F]{6}$/.test(params.color.trim()) ? params.color.trim() : "#3b82f6";
  const description = params.description.trim();
  if (params.mode === "real" && params.creds) {
    await updateSpaceLabel(params.creds, params.labelId, { name, description, color }, params.refreshToken);
  }
  spaceLabels.update((list) =>
    list.map((l) =>
      l.id === params.labelId ? { ...l, name, description, color, updated_at: new Date().toISOString() } : l,
    ),
  );
  return true;
}

export async function deleteSpaceLabelAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  labelId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteSpaceLabel(params.creds, params.labelId, params.refreshToken);
  }
  spaceLabels.update((list) => list.filter((l) => l.id !== params.labelId));
}

export async function createSpaceStatusAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  name: string;
  category: "unstarted" | "started" | "done" | "closed";
  color?: string;
  description?: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  if (!name) return;
  const created =
    params.mode === "real" && params.creds
      ? await createSpaceStatus(
          params.creds,
          params.spaceId,
          { name, category: params.category, color: params.color ?? "#0ea5e9", description: params.description?.trim() ?? "" },
          params.refreshToken,
        )
      : {
          id: `st-${Date.now()}`,
          key: deriveSpaceSlug(name).replace(/-/g, "_"),
          name,
          description: params.description?.trim() ?? "",
          category: params.category,
          color: params.color ?? "#0ea5e9",
          is_system: false,
          position: spaceStatuses().length,
        };
  spaceStatuses.update((list) => [...list, created]);
}

export async function updateSpaceStatusAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  statusId: string;
  name: string;
  color: string;
  description: string;
  refreshToken: RefreshTokenFn;
}): Promise<boolean> {
  const name = params.name.trim();
  if (!name || !/^#[0-9a-fA-F]{6}$/.test(params.color.trim())) return false;
  if (params.mode === "real" && params.creds) {
    await updateSpaceStatus(
      params.creds,
      params.statusId,
      { name, color: params.color.trim(), description: params.description.trim() },
      params.refreshToken,
    );
  }
  spaceStatuses.update((list) =>
    list.map((s) =>
      s.id === params.statusId
        ? { ...s, name, color: params.color.trim(), description: params.description.trim() }
        : s,
    ),
  );
  return true;
}

export async function moveSpaceStatusAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  statusId: string;
  direction: -1 | 1;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const list = [...spaceStatuses()];
  const target = list.find((s) => s.id === params.statusId);
  if (!target) return;
  const category = target.category ?? "started";
  const sameCatIndices = list.map((s, i) => ((s.category ?? "started") === category ? i : -1)).filter((i) => i >= 0);
  const posInCat = sameCatIndices.indexOf(list.findIndex((s) => s.id === params.statusId));
  const nextPosInCat = posInCat + params.direction;
  if (posInCat < 0 || nextPosInCat < 0 || nextPosInCat >= sameCatIndices.length) return;
  const fromIdx = sameCatIndices[posInCat];
  const toIdx = sameCatIndices[nextPosInCat];
  const [moved] = list.splice(fromIdx, 1);
  list.splice(toIdx, 0, moved);
  spaceStatuses.set(list.map((s, i) => ({ ...s, position: i })));
  if (params.mode === "real" && params.creds) {
    const categoryIds = list.filter((s) => (s.category ?? "started") === category).map((s) => s.id);
    await reorderSpaceStatuses(params.creds, params.spaceId, category, categoryIds, params.refreshToken).catch((err) =>
      reportSilentError("state.teamSpaceSettingsStore", err),
    );
  }
}

export async function deleteSpaceStatusAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  statusId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteSpaceStatus(params.creds, params.statusId, params.refreshToken);
  }
  spaceStatuses.update((list) => list.filter((s) => s.id !== params.statusId));
}

export async function createSpaceWorkflowAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  name: string;
  description?: string;
  steps?: Array<Record<string, unknown>>;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  if (!name) return;
  const created =
    params.mode === "real" && params.creds
      ? await createSpaceWorkflow(
          params.creds,
          params.spaceId,
          { name, description: params.description?.trim(), ...(params.steps ? { steps: params.steps } : {}) },
          params.refreshToken,
        )
      : {
          id: `wf-${Date.now()}`,
          space_id: params.spaceId,
          name,
          description: params.description?.trim() ?? "",
          is_default: false,
          owner_id: "usr-demo-1",
          project_ids: [],
          steps: params.steps?.length
            ? params.steps.map((st) => {
                const ns = st.new_status && typeof st.new_status === "object" ? (st.new_status as { name?: string }) : null;
                return {
                  status_key: String(st.status_key ?? st.status ?? ns?.name?.toLowerCase().replace(/\s+/g, "_") ?? st.name ?? "in_progress"),
                  handler_type: "none",
                };
              })
            : [
                { status_key: "open", handler_type: "none" },
                { status_key: "in_progress", handler_type: "employee" },
                { status_key: "done", handler_type: "none" },
              ],
        };
  spaceWorkflows.update((list) => [...list, created]);
}

export async function deleteSpaceWorkflowAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  workflowId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteSpaceWorkflow(params.creds, params.workflowId, params.refreshToken);
  }
  spaceWorkflows.update((list) => list.filter((w) => w.id !== params.workflowId));
}

export async function createSpaceQuickActionItem(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  name: string;
  visibility: QuickActionVisibility;
  target_type: QuickActionTargetType;
  target_id: string;
  prompt: string;
  description?: string;
  refreshToken: RefreshTokenFn;
}): Promise<TeamQuickActionItem | null> {
  const name = params.name.trim();
  const prompt = params.prompt.trim();
  if (!name || !prompt) return null;
  const payload = {
    name,
    visibility: params.visibility,
    target_type: params.target_type,
    target_id: params.target_id,
    prompt,
    description: params.description?.trim() ?? "",
  };
  const created =
    params.mode === "real" && params.creds
      ? await createSpaceQuickAction(params.creds, params.spaceId, payload, params.refreshToken)
      : {
          id: `qa-${Date.now()}`,
          space_id: params.spaceId,
          ...payload,
          created_by: "usr-demo-1",
          use_count: 0,
          target_public: true,
          updated_at: new Date().toISOString(),
          status: "active" as const,
        };
  spaceQuickActions.update((list) => [created, ...list]);
  return created;
}

export async function updateSpaceQuickActionItem(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  quickActionId: string;
  patch: Parameters<typeof updateSpaceQuickAction>[2];
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await updateSpaceQuickAction(params.creds, params.quickActionId, params.patch, params.refreshToken);
  }
  spaceQuickActions.update((list) =>
    list.map((qa) =>
      qa.id === params.quickActionId
        ? { ...qa, ...params.patch, updated_at: new Date().toISOString() }
        : qa,
    ),
  );
}

export async function deleteSpaceQuickActionItem(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  quickActionId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteSpaceQuickAction(params.creds, params.quickActionId, params.refreshToken);
  }
  spaceQuickActions.update((list) => list.filter((qa) => qa.id !== params.quickActionId));
}

export async function createSpaceMcpServerAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  name: string;
  configJson: string;
  refreshToken: RefreshTokenFn;
}): Promise<{ ok: true; item: TeamMcpServerItem } | { ok: false; error: string }> {
  const name = params.name.trim();
  if (!name) return { ok: false, error: "MCP 服务名称不能为空" };
  let config: Record<string, unknown>;
  try {
    const parsed = JSON.parse(params.configJson.trim() || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "MCP config 必须是 JSON 对象" };
    }
    config = parsed as Record<string, unknown>;
  } catch {
    return { ok: false, error: "MCP config 不是合法 JSON" };
  }
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceMcpServer(params.creds, params.spaceId, { name, config }, params.refreshToken)
      : {
          id: `mcp-${Date.now()}`,
          space_id: params.spaceId,
          name,
          transport: config.command ? "stdio" : "http",
          config,
          enabled: true,
          employee_count: 0,
        };
  spaceMcpServers.update((list) => [...list, item]);
  return { ok: true, item };
}

export async function updateSpaceMcpServerAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  serverId: string;
  name?: string;
  configJson?: string;
  refreshToken: RefreshTokenFn;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const body: { name?: string; config?: Record<string, unknown> } = {};
  if (params.name !== undefined) {
    const clean = params.name.trim();
    if (!clean) return { ok: false, error: "MCP 服务名称不能为空" };
    body.name = clean;
  }
  if (params.configJson !== undefined) {
    try {
      const parsed = JSON.parse(params.configJson.trim() || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, error: "MCP config 必须是 JSON 对象" };
      }
      body.config = parsed as Record<string, unknown>;
    } catch {
      return { ok: false, error: "MCP config 不是合法 JSON" };
    }
  }
  if (params.mode === "real" && params.creds) {
    const updated = await updateSpaceMcpServer(params.creds, params.spaceId, params.serverId, body, params.refreshToken);
    spaceMcpServers.update((list) => list.map((s) => (s.id === params.serverId ? { ...s, ...updated } : s)));
    return { ok: true };
  }
  spaceMcpServers.update((list) =>
    list.map((s) =>
      s.id === params.serverId
        ? {
            ...s,
            ...(body.name ? { name: body.name } : {}),
            ...(body.config
              ? { config: body.config, transport: body.config.command ? "stdio" : "http" }
              : {}),
          }
        : s,
    ),
  );
  return { ok: true };
}

export async function deleteSpaceMcpServerAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  serverId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteSpaceMcpServer(params.creds, params.spaceId, params.serverId, params.refreshToken);
  }
  spaceMcpServers.update((list) => list.filter((s) => s.id !== params.serverId));
}

export async function saveEmployeeEnvAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  employeeId: string;
  env: Record<string, string>;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await putEmployeeEnv(params.creds, params.employeeId, params.env, params.refreshToken);
  }
  employeeEnvById.update((prev) => ({ ...prev, [params.employeeId]: { ...params.env } }));
}

export async function addEmployeeSshHostAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  employeeId: string;
  host: SshHostItem & { secret?: string };
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await addEmployeeSshHost(params.creds, params.employeeId, params.host, params.refreshToken);
  }
  employeeSshById.update((prev) => {
    const cur = prev[params.employeeId] ?? [];
    const nextItem: SshHostItem = {
      id: params.host.id,
      host: params.host.host,
      port: params.host.port,
      user: params.host.user,
      auth: params.host.auth,
    };
    return {
      ...prev,
      [params.employeeId]: [...cur.filter((h) => h.id !== nextItem.id), nextItem],
    };
  });
}

export async function removeEmployeeSshHostAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  employeeId: string;
  hostId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await removeEmployeeSshHost(params.creds, params.employeeId, params.hostId, params.refreshToken);
  }
  employeeSshById.update((prev) => ({
    ...prev,
    [params.employeeId]: (prev[params.employeeId] ?? []).filter((h) => h.id !== params.hostId),
  }));
}

export async function toggleEmployeeMcpAssignmentAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  employeeId: string;
  serverId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const cur = employeeMcpById()[params.employeeId] ?? [];
  const assigned = cur.includes(params.serverId);
  if (params.mode === "real" && params.creds) {
    if (assigned) {
      await unassignEmployeeMcpServer(params.creds, params.employeeId, params.serverId, params.refreshToken);
    } else {
      await assignEmployeeMcpServer(params.creds, params.employeeId, params.serverId, params.refreshToken);
    }
  }
  const next = assigned ? cur.filter((id) => id !== params.serverId) : [...cur, params.serverId];
  employeeMcpById.update((prev) => ({ ...prev, [params.employeeId]: next }));
}
