import { Storage, signal } from "nsh";
import { listWorkspaceDir, readWorkspaceFile, type RefreshTokenFn } from "../../transport/nodeClient";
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
  instruction_max_bytes: 2000,
});
export const spaceWakeupInstruction = signal("");
export const spaceWakeupEnabled = signal(true);
export const spaceCustomProperties = signal<SpaceCustomProperty[]>([]);
export const spaceNotificationPrefs = signal<Record<string, "all" | "muted" | "key_updates">>({});
export const spaceVcsConnections = signal<SpaceVcsConnection[]>([]);
export const teamDevicePrefs = signal<TeamDevicePreferences>({ ...DEFAULT_TEAM_DEVICE_PREFS });
export const shareLinkPreviewResult = signal<{
  code: string;
  space_name: string;
  role: string;
  creator_name?: string;
  already_member?: boolean;
} | null>(null);

// Item 13 Signals
export const employeeWorkspaceAccessById = signal<Record<string, EmployeeWorkspaceAccessTicket>>({});
export const employeeWorkspaceFiles = signal<WorkspaceFsEntry[]>([]);
export const employeeWorkspacePreview = signal<{ path: string; content: string } | null>(null);
export const employeeBoundSkillsById = signal<Record<string, EmployeeBoundSkill[]>>({});
export const employeeLocalSkillsById = signal<Record<string, EmployeeLocalSkill[]>>({});
export const spaceUsageOverview = signal<SpaceUsageOverviewPayload>({ ...EMPTY_USAGE_OVERVIEW });

export function resetSpaceSettingsP1State(): void {
  spaceWakeupConfig.set({
    builtin_instruction: "Notify parent issue owner when all sub-issues finish.",
    customized: 0,
    instruction_max_bytes: 2000,
  });
  spaceWakeupInstruction.set("");
  spaceWakeupEnabled.set(true);
  spaceCustomProperties.set([]);
  spaceNotificationPrefs.set({});
  spaceVcsConnections.set([]);
  teamDevicePrefs.set({ ...DEFAULT_TEAM_DEVICE_PREFS });
  shareLinkPreviewResult.set(null);
  employeeWorkspaceAccessById.set({});
  employeeWorkspaceFiles.set([]);
  employeeWorkspacePreview.set(null);
  employeeBoundSkillsById.set({});
  employeeLocalSkillsById.set({});
  spaceUsageOverview.set({ ...EMPTY_USAGE_OVERVIEW });
}

export async function hydrateTeamDevicePrefsForAccount(owner: string): Promise<void> {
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
    { id: "prop-demo-1", name: "Release Wave", type: "select", description: "Target delivery wave", config: { options: [{ name: "P1-Wave 4" }] } },
  ]);
  spaceNotificationPrefs.set({
    others_issues: "key_updates",
    assignments: "all",
    status_changes: "muted",
    comments: "all",
    mentions: "all",
    agent_activity: "all",
    chat_replies: "all",
  });
  spaceVcsConnections.set([
    { id: "vcs-demo-1", instance_url: "https://gitlab.internal", repo_namespace: "eng" },
  ]);
  spaceUsageOverview.set({
    daily: [
      { date: "2026-12-09", run_count: 14, input_tokens: 82000, output_tokens: 18400, cost_usd: 1.42 },
      { date: "2026-12-10", run_count: 19, input_tokens: 112000, output_tokens: 26800, cost_usd: 2.11 },
      { date: "2026-12-11", run_count: 23, input_tokens: 139000, output_tokens: 31200, cost_usd: 2.68 },
    ],
    by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus", run_count: 34, input_tokens: 210000, output_tokens: 48200 },
      { employee_id: "emp-codex", name: "Codex Ops", run_count: 22, input_tokens: 123000, output_tokens: 28200 },
    ],
    failures_daily: [
      { date: "2026-12-10", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { date: "2026-12-11", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failures_by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { employee_id: "emp-codex", name: "Codex Ops", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failed_runs: {
      runs: [
        {
          id: "frun-1",
          employee_id: "emp-amadeus",
          status: "failed",
          reason: "quota_exceeded",
          issue_identifier: "BEA-101",
          issue_title: "Migrate Solo P1 interactive components",
          created_at: "2026-12-11T08:15:00Z",
        },
        {
          id: "frun-2",
          employee_id: "emp-codex",
          status: "failed",
          reason: "tool_timeout",
          issue_identifier: "BEA-102",
          issue_title: "Verify Team Control Plane wire contracts",
          created_at: "2026-12-11T10:42:00Z",
        },
      ],
      hidden: [],
    },
  });
}

// Actions — Item 12 (Remaining Space Settings & Guest Onboarding)
// ---------------------------------------------------------------------------

export async function loadSpaceSettingsP1Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [wakeup, props, notif, vcs] = await Promise.all([
    fetchSpaceSystemWakeupConfig(creds, spaceId, refreshToken).catch(() => spaceWakeupConfig()),
    fetchSpaceProperties(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceNotificationPrefs(creds, spaceId, refreshToken).catch(() => spaceNotificationPrefs()),
    fetchSpaceVcsConnections(creds, spaceId, refreshToken).catch(() => []),
  ]);
  spaceWakeupConfig.set(wakeup);
  const wRec = wakeup as unknown as Record<string, unknown>;
  if (typeof wRec.enabled === "boolean") spaceWakeupEnabled.set(wRec.enabled);
  if (typeof wRec.custom_instruction === "string") spaceWakeupInstruction.set(wRec.custom_instruction);
  else if (wRec.custom_instruction === null) spaceWakeupInstruction.set("");
  spaceCustomProperties.set(props);
  spaceNotificationPrefs.set({ ...spaceNotificationPrefs(), ...notif });
  spaceVcsConnections.set(vcs);
}

export async function saveSpaceWakeupAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  enabled: boolean,
  customInstruction: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = customInstruction.trim();
  spaceWakeupEnabled.set(enabled);
  spaceWakeupInstruction.set(clean);
  if (mode === "real" && creds) {
    await saveSpaceSystemWakeupConfig(creds, spaceId, enabled, clean || null, refreshToken);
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
): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (mode === "real" && creds) {
    const created = await createSpaceProperty(creds, spaceId, { name: clean, type, description }, refreshToken);
    spaceCustomProperties.set([...spaceCustomProperties(), created]);
    return;
  }
  spaceCustomProperties.set([
    ...spaceCustomProperties(),
    { id: `prop-${Date.now()}`, name: clean, type, description, archived: false },
  ]);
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
  value: "all" | "muted" | "key_updates",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const next = { ...spaceNotificationPrefs(), [key]: value };
  spaceNotificationPrefs.set(next);
  if (mode === "real" && creds) {
    await saveSpaceNotificationPrefs(creds, spaceId, next, refreshToken);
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
): Promise<void> {
  const url = instanceUrl.trim();
  const tok = accessToken.trim();
  if (!url || !tok) return;
  if (mode === "real" && creds) {
    const created = await createSpaceVcsConnection(creds, spaceId, { instance_url: url, access_token: tok }, refreshToken);
    spaceVcsConnections.set([...spaceVcsConnections(), created]);
    return;
  }
  spaceVcsConnections.set([
    ...spaceVcsConnections(),
    { id: `vcs-${Date.now()}`, instance_url: url, repo_namespace: "eng", webhook_url: `${url}/hooks/demo` },
  ]);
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
      shareLinkPreviewResult.set({ code: clean, space_name: "Beatrice Partner Space", role: "member", creator_name: "Admin" });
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
          { name: `emp-${employeeId}-main`, kind: "project", title: "Beatrice Core", identifier: "ENG-101", running: true, ssh: null, scratch: false },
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
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const overview = await fetchSpaceUsageOverview(creds, spaceId, days, undefined, refreshToken).catch(
    () => spaceUsageOverview(),
  );
  spaceUsageOverview.set(overview);
}
