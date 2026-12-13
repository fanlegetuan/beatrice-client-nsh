import { Storage, signal } from "nsh";
import {
  loadTeamSpaceUiPrefsForAccount,
  resetTeamSpaceUiPrefs,
} from "../../features/team/spaceSettingsModel";
import { listWorkspaceDir, readWorkspaceFile, type RefreshTokenFn } from "../../transport/nodeClient";
import {
  patchVcsConnectionNamespace,
  updateSpaceProperty,
} from "../../transport/team/spaceSettingsGuestApi";
import {
  acceptShareLinkJoin,
  archiveSpaceProperty,
  auditEmployeeWorkspaceEvent,
  bindEmployeeSkills,
  completeTeamOnboarding,
  createSpaceProperty,
  createSpaceVcsConnection,
  deleteSpaceProperty,
  deleteSpaceVcsConnection,
  fetchEmployeeBoundSkills,
  fetchEmployeeLocalSkills,
  fetchSpaceNotificationPrefs,
  fetchSpaceProperties,
  fetchSpaceSystemWakeupConfig,
  fetchSpaceUsageOverview,
  fetchSpaceVcsConnections,
  patchTeamMeSettings,
  previewShareLinkJoin,
  requestEmployeeWorkspaceAccess,
  saveSpaceNotificationPrefs,
  saveSpaceSystemWakeupConfig,
  setEmployeeBoundSkillEnabled,
  setEmployeeLocalSkillEnabled,
  unbindEmployeeSkill,
  updateSpaceGuestProjects,
  type EmployeeBoundSkill,
  type EmployeeLocalSkill,
  type EmployeeWorkspaceAccessTicket,
  type SpaceCustomProperty,
  type SpaceVcsConnection,
  type SpaceWakeupChildDoneConfig,
  type SpaceUsageOverviewPayload,
} from "../../transport/teamP1Client";
import { reportSilentError } from "../diagnosticsStore";
import { scopedStorageKey } from "../persistence";
import type { AwbSessionCredentials, ConnectionMode, WorkspaceFsEntry } from "../../transport/types";

const TEAM_DEVICE_PREFS_SUFFIX = "team.devicePrefs.v1";

export interface TeamDevicePreferences {
  runningReply: "steer" | "after_run";
  imageLayout: "thumbnails" | "full";
  issueOpenMode: "page" | "peek";
  teamQuotaAutoRetry: boolean;
}

const DEFAULT_TEAM_DEVICE_PREFS: TeamDevicePreferences = {
  runningReply: "steer",
  imageLayout: "thumbnails",
  issueOpenMode: "page",
  teamQuotaAutoRetry: true,
};

const EMPTY_USAGE_OVERVIEW: SpaceUsageOverviewPayload = {
  daily: [],
  by_employee: [],
  failures_daily: [],
  failures_by_employee: [],
  failed_runs: { runs: [], hidden: [] },
};

// Item 10 Signals

export const spaceWakeupConfig = signal<SpaceWakeupChildDoneConfig>({
  builtin_instruction: "Notify parent issue owner when all sub-issues finish.",
  customized: 0,
  instruction_max_bytes: 4000,
});
export const spaceWakeupInstruction = signal("");
export const spaceWakeupEnabled = signal(true);
export const spaceCustomProperties = signal<SpaceCustomProperty[]>([]);
export const spaceNotificationPrefs = signal<Record<string, "all" | "muted" | "key_updates">>({});
export const spaceNotificationPrefsLoaded = signal(false);
export const spaceNotificationPrefsError = signal<string | null>(null);
export const spacePropertiesError = signal<string | null>(null);
export const spaceVcsConnections = signal<SpaceVcsConnection[]>([]);
export const teamDevicePrefs = signal<TeamDevicePreferences>({ ...DEFAULT_TEAM_DEVICE_PREFS });
export const shareLinkPreviewResult = signal<{
  code: string;
  space_name: string;
  role: string;
  creator_name?: string;
  already_member?: boolean;
  space_id?: string;
} | null>(null);

// Item 13 Signals
export const employeeWorkspaceAccessById = signal<Record<string, EmployeeWorkspaceAccessTicket>>({});
export const employeeWorkspaceFiles = signal<WorkspaceFsEntry[]>([]);
export const employeeWorkspacePreview = signal<{ path: string; content: string } | null>(null);
export const employeeBoundSkillsById = signal<Record<string, EmployeeBoundSkill[]>>({});
export const employeeLocalSkillsById = signal<Record<string, EmployeeLocalSkill[]>>({});
export const spaceUsageOverview = signal<SpaceUsageOverviewPayload>({ ...EMPTY_USAGE_OVERVIEW });
export const spaceUsageLoading = signal(false);
export const spaceUsageError = signal<string | null>(null);
export const spaceUsageUpdatedAt = signal<number | null>(null);

export function resetSpaceSettingsP1State(): void {
  spaceWakeupConfig.set({
    builtin_instruction: "Notify parent issue owner when all sub-issues finish.",
    customized: 0,
    instruction_max_bytes: 4000,
  });
  spaceWakeupInstruction.set("");
  spaceWakeupEnabled.set(true);
  spaceCustomProperties.set([]);
  spaceNotificationPrefs.set({});
  spaceNotificationPrefsLoaded.set(false);
  spaceNotificationPrefsError.set(null);
  spacePropertiesError.set(null);
  spaceVcsConnections.set([]);
  teamDevicePrefs.set({ ...DEFAULT_TEAM_DEVICE_PREFS });
  resetTeamSpaceUiPrefs();
  shareLinkPreviewResult.set(null);
  employeeWorkspaceAccessById.set({});
  employeeWorkspaceFiles.set([]);
  employeeWorkspacePreview.set(null);
  employeeBoundSkillsById.set({});
  employeeLocalSkillsById.set({});
  spaceUsageOverview.set({ ...EMPTY_USAGE_OVERVIEW });
  spaceUsageLoading.set(false);
  spaceUsageError.set(null);
  spaceUsageUpdatedAt.set(null);
}

export function hydrateSpaceWakeupFromSettings(settings?: Record<string, unknown> | null): void {
  const s = settings ?? {};
  spaceWakeupEnabled.set(s.system_wakeup_child_done !== false);
  const instr = s.system_wakeup_child_done_instruction;
  spaceWakeupInstruction.set(typeof instr === "string" ? instr : "");
}

export function resetSpaceNotificationPrefsLoadState(): void {
  spaceNotificationPrefsLoaded.set(false);
  spaceNotificationPrefsError.set(null);
  spaceNotificationPrefs.set({});
}

export async function hydrateTeamDevicePrefsForAccount(owner: string): Promise<void> {
  await loadTeamSpaceUiPrefsForAccount(owner);
  const key = scopedStorageKey(TEAM_DEVICE_PREFS_SUFFIX, owner);
  if (!key) return;
  try {
    const raw = await Storage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<TeamDevicePreferences>;
    teamDevicePrefs.set({ ...DEFAULT_TEAM_DEVICE_PREFS, ...parsed });
  } catch {
    // Ignore parse error
  }
}

export function seedDemoSpaceSettingsP1State(): void {
  spaceCustomProperties.set([
    {
      id: "prop-demo-1",
      name: "Release Wave",
      type: "select",
      description: "Target delivery wave",
      config: { options: [{ id: "opt-1", name: "P1-Wave 4", color: "#3b82f6" }] },
    },
  ]);
  spaceNotificationPrefs.set({
    others_issues: "key_updates",
    assignments: "all",
    status_changes: "muted",
    comments: "all",
    mentions: "all",
    updates: "all",
    agent_activity: "all",
    reactions: "all",
    new_issues: "all",
    squad_handoffs: "all",
    auto_archive_completed: "all",
    auto_archive_agent_trigger: "muted",
    system_notifications: "all",
    chat_replies: "all",
  });
  spaceNotificationPrefsLoaded.set(true);
  spaceNotificationPrefsError.set(null);
  spacePropertiesError.set(null);
  spaceVcsConnections.set([
    { id: "vcs-demo-1", instance_url: "https://gitlab.internal", repo_namespace: "eng", webhook_url: "https://cp.demo.local/team/hooks/vcs/vcs-demo-1" },
  ]);
  spaceUsageOverview.set({
    daily: [
      { date: "2026-12-09", run_count: 14, input_tokens: 82000, output_tokens: 18400, cost_usd: 1.42, total_seconds: 1260, failed_count: 0, cancelled_count: 1, issue_count: 5 },
      { date: "2026-12-10", run_count: 19, input_tokens: 112000, output_tokens: 26800, cost_usd: 2.11, total_seconds: 1840, failed_count: 2, cancelled_count: 0, issue_count: 7 },
      { date: "2026-12-11", run_count: 23, input_tokens: 139000, output_tokens: 31200, cost_usd: 2.68, total_seconds: 2150, failed_count: 1, cancelled_count: 1, issue_count: 9 },
    ],
    by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus (数字员工)", run_count: 34, input_tokens: 210000, output_tokens: 48200, cost_usd: 3.85, total_seconds: 3120, failed_count: 2, cancelled_count: 1, issue_count: 12, archived: false },
      { employee_id: "emp-codex", name: "Codex Worker", run_count: 22, input_tokens: 123000, output_tokens: 28200, cost_usd: 2.36, total_seconds: 2130, failed_count: 1, cancelled_count: 1, issue_count: 9, archived: false },
    ],
    by_squad: [
      {
        squad_id: "sq-core",
        run_count: 56,
        input_tokens: 333000,
        output_tokens: 76400,
        cost_usd: 6.21,
        total_seconds: 5250,
        failed_count: 3,
        cancelled_count: 2,
        issue_count: 16,
        members: [
          { employee_id: "emp-amadeus", run_count: 34, input_tokens: 210000, output_tokens: 48200, cost_usd: 3.85, total_seconds: 3120 },
          { employee_id: "emp-codex", run_count: 22, input_tokens: 123000, output_tokens: 28200, cost_usd: 2.36, total_seconds: 2130 },
        ],
      },
    ],
    failures_daily: [
      { date: "2026-12-10", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { date: "2026-12-11", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failures_by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus (数字员工)", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { employee_id: "emp-codex", name: "Codex Worker", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failed_runs: {
      runs: [
        {
          id: "frun-1",
          employee_id: "emp-amadeus",
          status: "failed",
          reason: "quota_exceeded",
          issue_id: "iss-101",
          issue_identifier: "BEA-101",
          issue_title: "Migrate Solo P1 interactive components",
          created_at: "2026-12-11T08:15:00Z",
        },
        {
          id: "frun-2",
          employee_id: "emp-codex",
          status: "failed",
          reason: "tool_timeout",
          issue_id: "iss-102",
          issue_identifier: "BEA-102",
          issue_title: "Verify Team Control Plane wire contracts",
          created_at: "2026-12-11T10:42:00Z",
        },
      ],
      hidden: [],
    },
  });
  spaceUsageUpdatedAt.set(Date.now());
}

// Actions — Item 12 (Remaining Space Settings & Guest Onboarding)
// ---------------------------------------------------------------------------

export async function loadSpaceSettingsP1Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    spaceNotificationPrefsLoaded.set(true);
    spaceNotificationPrefsError.set(null);
    spacePropertiesError.set(null);
    return;
  }
  resetSpaceNotificationPrefsLoadState();
  spacePropertiesError.set(null);
  const [wakeupRes, propsRes, notifRes, vcsRes] = await Promise.allSettled([
    fetchSpaceSystemWakeupConfig(creds, spaceId, refreshToken),
    fetchSpaceProperties(creds, spaceId, refreshToken),
    fetchSpaceNotificationPrefs(creds, spaceId, refreshToken),
    fetchSpaceVcsConnections(creds, spaceId, refreshToken),
  ]);
  if (wakeupRes.status === "fulfilled") {
    spaceWakeupConfig.set(wakeupRes.value);
  }
  if (propsRes.status === "fulfilled") {
    spaceCustomProperties.set(propsRes.value);
  } else {
    spacePropertiesError.set(propsRes.reason instanceof Error ? propsRes.reason.message : String(propsRes.reason));
  }
  if (notifRes.status === "fulfilled") {
    spaceNotificationPrefs.set(notifRes.value);
    spaceNotificationPrefsLoaded.set(true);
  } else {
    spaceNotificationPrefsLoaded.set(false);
    spaceNotificationPrefsError.set(
      notifRes.reason instanceof Error ? notifRes.reason.message : String(notifRes.reason),
    );
  }
  if (vcsRes.status === "fulfilled") {
    spaceVcsConnections.set(vcsRes.value);
  }
}

export async function saveSpaceWakeupAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  enabled: boolean | undefined,
  customInstruction: string | undefined,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = customInstruction !== undefined ? customInstruction.trim() : undefined;
  if (enabled !== undefined) spaceWakeupEnabled.set(enabled);
  if (clean !== undefined) spaceWakeupInstruction.set(clean);
  if (mode === "real" && creds) {
    await saveSpaceSystemWakeupConfig(
      creds,
      spaceId,
      enabled,
      clean !== undefined ? clean || null : undefined,
      refreshToken,
    );
  }
}

export async function createSpacePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  name: string,
  type: SpaceCustomProperty["type"],
  description: string,
  refreshToken?: RefreshTokenFn,
  options?: Array<{ id?: string; name: string; color?: string }>,
): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  const config = options && options.length > 0 ? { options } : undefined;
  if (mode === "real" && creds) {
    const created = await createSpaceProperty(
      creds,
      spaceId,
      { name: clean, type, description, ...(config ? { config } : {}) },
      refreshToken,
    );
    spaceCustomProperties.set([...spaceCustomProperties(), created]);
    return;
  }
  spaceCustomProperties.set([
    ...spaceCustomProperties(),
    { id: `prop-${Date.now()}`, name: clean, type, description, archived: false, ...(config ? { config } : {}) },
  ]);
}

export async function updateSpacePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  propertyId: string,
  patch: { name: string; description: string; options?: Array<{ id?: string; name: string; color?: string }> },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = patch.name.trim();
  if (!clean) return;
  const body = {
    name: clean,
    description: patch.description.trim(),
    ...(patch.options ? { config: { options: patch.options } } : {}),
  };
  if (mode === "real" && creds) {
    await updateSpaceProperty(creds, propertyId, body, refreshToken);
  }
  spaceCustomProperties.set(
    spaceCustomProperties().map((p) =>
      p.id === propertyId
        ? {
            ...p,
            name: body.name,
            description: body.description,
            ...(body.config ? { config: body.config } : {}),
          }
        : p,
    ),
  );
}

export async function toggleArchivePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  prop: SpaceCustomProperty,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const nextArchived = !prop.archived;
  if (mode === "real" && creds) {
    await archiveSpaceProperty(creds, prop.id, nextArchived, refreshToken);
  }
  spaceCustomProperties.set(
    spaceCustomProperties().map((p) => (p.id === prop.id ? { ...p, archived: nextArchived } : p)),
  );
}

export async function deletePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  propertyId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSpaceProperty(creds, propertyId, refreshToken);
  }
  spaceCustomProperties.set(spaceCustomProperties().filter((p) => p.id !== propertyId));
}

export async function updateNotificationPrefAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  key: string,
  value: "all" | "muted" | "key_updates" | undefined,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && !spaceNotificationPrefsLoaded()) return;
  const prev = spaceNotificationPrefs();
  const next = { ...prev };
  if (value === undefined) delete next[key];
  else next[key] = value;
  spaceNotificationPrefs.set(next);
  if (mode === "real" && creds) {
    try {
      await saveSpaceNotificationPrefs(creds, spaceId, next, refreshToken);
    } catch (err) {
      spaceNotificationPrefs.set(prev);
      throw err;
    }
  }
}

export async function saveTeamDevicePrefsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  patch: Partial<TeamDevicePreferences>,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const next = { ...teamDevicePrefs(), ...patch };
  teamDevicePrefs.set(next);
  const key = scopedStorageKey(TEAM_DEVICE_PREFS_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(next)).catch((err) => reportSilentError("state.teamP1Store", err));
  }
  if (mode === "real" && creds && patch.teamQuotaAutoRetry !== undefined) {
    await patchTeamMeSettings(creds, { team_quota_auto_retry: patch.teamQuotaAutoRetry }, refreshToken);
  }
}

export async function addVcsConnectionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  instanceUrl: string,
  accessToken: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceVcsConnection | null> {
  const url = instanceUrl.trim();
  const tok = accessToken.trim();
  if (!url || !tok) return null;
  if (mode === "real" && creds) {
    const created = await createSpaceVcsConnection(creds, spaceId, { instance_url: url, access_token: tok }, refreshToken);
    spaceVcsConnections.set([...spaceVcsConnections(), created]);
    return created;
  }
  const demo: SpaceVcsConnection = {
    id: `vcs-${Date.now()}`,
    instance_url: url,
    repo_namespace: "",
    webhook_url: `${url.replace(/\/+$/, "")}/hooks/vcs-demo`,
    webhook_secret: `whsec_demo_${Date.now().toString(36)}`,
  };
  spaceVcsConnections.set([...spaceVcsConnections(), demo]);
  return demo;
}

export async function updateVcsNamespaceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  connId: string,
  repoNamespace: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = repoNamespace.trim();
  if (mode === "real" && creds) {
    await patchVcsConnectionNamespace(creds, connId, clean, refreshToken);
  }
  spaceVcsConnections.set(
    spaceVcsConnections().map((c) => (c.id === connId ? { ...c, repo_namespace: clean } : c)),
  );
}

export async function removeVcsConnectionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  connId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSpaceVcsConnection(creds, connId, refreshToken);
  }
  spaceVcsConnections.set(spaceVcsConnections().filter((c) => c.id !== connId));
}

export async function previewAndJoinShareLinkAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  code: string,
  confirmJoin: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ ok: boolean; message: string }> {
  const clean = code.trim();
  if (!clean) return { ok: false, message: "Share code is required" };
  if (mode === "demo") {
    if (!confirmJoin) {
      shareLinkPreviewResult.set({ code: clean, space_name: "Partner Demo Space", role: "member", creator_name: "Admin" });
      return { ok: true, message: "Share link verified" };
    }
    shareLinkPreviewResult.set(null);
    return { ok: true, message: `Joined space via code ${clean}` };
  }
  if (!creds) return { ok: false, message: "Not authenticated" };
  if (!confirmJoin) {
    const preview = await previewShareLinkJoin(creds, clean, refreshToken);
    shareLinkPreviewResult.set({ code: clean, ...preview });
    return { ok: true, message: `Found space: ${preview.space_name}` };
  }
  const joined = await acceptShareLinkJoin(creds, clean, refreshToken);
  await completeTeamOnboarding(creds, refreshToken).catch((err) => reportSilentError("state.teamP1Store#2", err));
  shareLinkPreviewResult.set(null);
  return { ok: true, message: `Joined ${joined.space?.name ?? "space"}` };
}

export async function saveGuestProjectAccessAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  userId: string,
  projectIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await updateSpaceGuestProjects(creds, spaceId, userId, projectIds, refreshToken);
  }
}

// ---------------------------------------------------------------------------
// Actions — Item 13 (Employee Workspace, Skills Binding, Space Usage Errors)
// ---------------------------------------------------------------------------

function makeEmployeeTicketRefresher(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): RefreshTokenFn {
  return async () => {
    const nextTicket = await requestEmployeeWorkspaceAccess(creds, employeeId, refreshToken);
    employeeWorkspaceAccessById.set({ ...employeeWorkspaceAccessById(), [employeeId]: nextTicket });
    return {
      ...creds,
      nodeUrl: nextTicket.node.url,
      nodeAccessToken: nextTicket.token,
    };
  };
}

export async function openEmployeeWorkspaceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    employeeWorkspaceAccessById.set({
      ...employeeWorkspaceAccessById(),
      [employeeId]: {
        node: { id: "node-emp", url: "https://node.demo.local" },
        token: "demo-ticket",
        workspaces: [
          { name: `emp-${employeeId}-main`, kind: "project", title: "Workspace Core", identifier: "ENG-101", running: true, ssh: null, scratch: false },
        ],
        ssh_hosts: [],
      },
    });
    employeeWorkspaceFiles.set([
      { name: "README.md", path: "README.md", type: "file", size: 1280 },
      { name: "src", path: "src", type: "dir", size: 0 },
    ]);
    return;
  }
  if (!creds) return;
  const ticket = await requestEmployeeWorkspaceAccess(creds, employeeId, refreshToken);
  employeeWorkspaceAccessById.set({ ...employeeWorkspaceAccessById(), [employeeId]: ticket });
  const firstWs = ticket.workspaces[0];
  if (firstWs) {
    await auditEmployeeWorkspaceEvent(creds, employeeId, { action: "dir", workspace: firstWs.name }, refreshToken);
    const scopedCreds: AwbSessionCredentials = {
      ...creds,
      nodeUrl: ticket.node.url,
      nodeAccessToken: ticket.token,
    };
    const ticketRefresher = makeEmployeeTicketRefresher(creds, employeeId, refreshToken);
    const entries = await listWorkspaceDir(scopedCreds, `awb://${firstWs.name}`, "", ticketRefresher).catch(() => []);
    employeeWorkspaceFiles.set(entries);
  }
}

export async function readEmployeeWorkspaceFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  workspaceName: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    employeeWorkspacePreview.set({ path: relPath, content: `# ${relPath}\n(Employee workspace preview in Demo mode)` });
    return;
  }
  const ticket = employeeWorkspaceAccessById()[employeeId];
  if (!creds || !ticket) return;
  const scopedCreds: AwbSessionCredentials = {
    ...creds,
    nodeUrl: ticket.node.url,
    nodeAccessToken: ticket.token,
  };
  const ticketRefresher = makeEmployeeTicketRefresher(creds, employeeId, refreshToken);
  const file = await readWorkspaceFile(scopedCreds, `awb://${workspaceName}`, relPath, ticketRefresher);
  employeeWorkspacePreview.set({ path: relPath, content: file.content });
}

export async function loadEmployeeSkillsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    if (!employeeBoundSkillsById()[employeeId]) {
      employeeBoundSkillsById.set({
        ...employeeBoundSkillsById(),
        [employeeId]: [
          { id: "sk-team-1", name: "parity-migration", description: "Dual-repo contract verification", enabled: true, origin: "team" },
        ],
      });
    }
    if (!employeeLocalSkillsById()[employeeId]) {
      employeeLocalSkillsById.set({
        ...employeeLocalSkillsById(),
        [employeeId]: [
          { name: "git-bisect-helper", description: "Workstation local skill", provider: "claude-code", disabled: false },
        ],
      });
    }
    return;
  }
  if (!creds) return;
  const [bound, local] = await Promise.all([
    fetchEmployeeBoundSkills(creds, employeeId, refreshToken).catch(() => []),
    fetchEmployeeLocalSkills(creds, employeeId, refreshToken).catch(() => []),
  ]);
  employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: bound });
  employeeLocalSkillsById.set({ ...employeeLocalSkillsById(), [employeeId]: local });
}

export async function bindSkillToEmployeeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  skillName: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await bindEmployeeSkills(creds, employeeId, [skillId], refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  if (!cur.some((s) => s.id === skillId)) {
    employeeBoundSkillsById.set({
      ...employeeBoundSkillsById(),
      [employeeId]: [...cur, { id: skillId, name: skillName, enabled: true, origin: "team" }],
    });
  }
}

export async function toggleEmployeeBoundSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await setEmployeeBoundSkillEnabled(creds, employeeId, skillId, enabled, refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  employeeBoundSkillsById.set({
    ...employeeBoundSkillsById(),
    [employeeId]: cur.map((s) => (s.id === skillId ? { ...s, enabled } : s)),
  });
}

export async function unbindSkillFromEmployeeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await unbindEmployeeSkill(creds, employeeId, skillId, refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  employeeBoundSkillsById.set({
    ...employeeBoundSkillsById(),
    [employeeId]: cur.filter((s) => s.id !== skillId),
  });
}

export async function toggleEmployeeLocalSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillName: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await setEmployeeLocalSkillEnabled(creds, employeeId, skillName, enabled, refreshToken);
  }
  const cur = employeeLocalSkillsById()[employeeId] ?? [];
  employeeLocalSkillsById.set({
    ...employeeLocalSkillsById(),
    [employeeId]: cur.map((s) => (s.name === skillName ? { ...s, disabled: !enabled } : s)),
  });
}

export async function loadSpaceUsageOverviewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  days = 30,
  refreshToken?: RefreshTokenFn,
  projectId?: string,
): Promise<void> {
  if (mode === "demo" || !creds) {
    spaceUsageUpdatedAt.set(Date.now());
    return;
  }
  spaceUsageLoading.set(true);
  spaceUsageError.set(null);
  try {
    const overview = await fetchSpaceUsageOverview(
      creds,
      spaceId,
      days,
      undefined,
      refreshToken,
      projectId,
    );
    spaceUsageOverview.set(overview);
    spaceUsageUpdatedAt.set(Date.now());
  } catch (err) {
    reportSilentError("state.teamP1Store.usageOverview", err);
    spaceUsageError.set(err instanceof Error ? err.message : String(err));
  } finally {
    spaceUsageLoading.set(false);
  }
}
