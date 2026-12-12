import { Storage, computed, signal } from "nsh";
import { BeatriceStore } from "beatrice-native";
import {
  closeAllLiveAgents,
  dispatchRealAgentTurn,
  interruptLiveAgent,
  resolveLiveApproval,
  setLivePermissionMode,
} from "../agent/agentManager";
import type { AgentEvent } from "../agent/types";
import { currentLocale, initI18n, setAppLocale, tr, type AppLocale } from "../i18n";
import { buildSshProjectWorkingDir } from "../protocol/awbProfile";
import { hasPendingConfirm } from "../components/ui/ConfirmDialog";
import {
  clearDisplayRefreshTimers,
  resolveActorName,
  scheduleDisplayRefresh,
  setSpaceCatalog,
} from "../team/spaceCatalog";
import {
  activeChatId,
  createGoalAction,
  createIssueAction,
  createProjectAction,
  createAutopilotAction,
  createSquadAction,
  createTeamSkillAction,
  loadIssueRunsAction,
  loadRealTeamDomain,
  patchIssueAction,
  refreshActiveChatMessages,
  runAutopilotAction,
  seedDemoTeamDomain,
  selectOrStartEmployeeChat,
  sendChatMessageAction,
  spaceEmployees,
  spaceIssues,
  toggleAutopilotAction,
  triggerGoalActionInStore,
} from "./teamStore";
import {
  BUILTIN_THEMES,
  applyCustomThemeJson,
  applyThemeById,
  customThemeJson,
  initThemeSystem,
  themeId,
  wallpaperId,
  wallpaperMode,
  type WallpaperId,
  type WallpaperMode,
} from "../theme/themeStore";
import {
  ControlPlaneError,
  loginAwb,
  logoutAwbSession,
  normalizeUrl,
  refreshAwbSession,
} from "../transport/controlPlane";
import {
  DEMO_CAPABILITIES,
  DEMO_CREDENTIALS,
  DEMO_FILE_CONTENTS,
  DEMO_FS_TREE,
  DEMO_INITIAL_MESSAGES,
  DEMO_QUOTA,
  DEMO_REVIEW_EVIDENCE,
  DEMO_SESSIONS,
  DEMO_SSH_HOSTS,
  DEMO_STREAM_REPLY,
  DEMO_TEAM_INBOX,
  DEMO_TEAM_ISSUES,
  DEMO_TEAM_SPACES,
  DEMO_WORKSPACES,
} from "../transport/mockScenario";
import {
  addSshHost,
  createNodeWorkspace,
  deleteNodeWorkspace,
  fetchAgentCapabilities,
  fetchQuotaStatus,
  fetchReviewEvidence,
  listNodeWorkspaces,
  listSshHosts,
  listWorkspaceDir,
  readWorkspaceFile,
  removeSshHost,
  setNodeSessionEngine,
} from "../transport/nodeClient";
import {
  allocateUniqueWorkspaceName,
  execWorkspaceGit,
  fetchInterruptedResumeCandidates,
  fetchWorkspaceGitStatus,
  importFilesIntoNewWorkspace,
  testSshHost,
  uploadClientLogs,
  type ImportedFilePayload,
} from "../transport/nodeM3Client";
import { commandPaletteOpen } from "./commandPaletteStore";
import {
  clientLogs,
  lastUploadCode,
  recordClientLog,
  uploadDiagnosticsBusy,
} from "./diagnosticsStore";
import { learnSkillModalOpen, resetRightSidebarExtrasDemo } from "./rightSidebarExtrasStore";
import { hydrateTaskTags } from "./taskTagsStore";
import {
  attachLocalFilesAction,
  captureSavepointAction,
  composerAttachments,
  createManagedWorktreeForSession,
  deleteSavepointAction,
  loadPersonalPrefsFromStorage,
  loadSavepointsAction,
  previewSavepointAction,
  refreshM3RealState,
  refreshWorktreeForWorkspace,
  restoreSavepointAction,
  seedDemoM3State,
  showArchivedSessions,
  soloView,
  userSystemPrompt,
  worktreeEnabled,
} from "./m3Store";
import {
  archiveEmployee,
  archiveTeamInboxItem,
  copyEmployee,
  createSpaceEmployee,
  createSpaceShareLink,
  createTeamSpace,
  fetchPersonalUsageHistory,
  fetchSpaceCatalog,
  fetchTeamInbox,
  fetchTeamIssueDetail,
  fetchTeamSpaces,
  markTeamInboxRead,
  pinTeamSpace,
  restoreEmployee,
  startTeamEventStream,
  teamRequest,
  updateTeamSpace,
} from "../transport/teamClient";
import {
  deriveSpaceSlug,
  loadRealTeamSpaceSettings,
  normalizeSpacePrefix,
  seedDemoTeamSpaceSettings,
  spaceInviteUrl,
  spaceStatuses,
  validateEmployeeCreateInput,
} from "./teamSpaceSettingsStore";
import {
  loadIssueWaveCExtras,
  loadTeamTemplatesAction,
  seedDemoTeamWaveC,
} from "./teamWaveCStore";
import {
  loadRealWaveDData,
  loadWaveDPrefsFromStorage,
  seedDemoWaveDState,
} from "./settingsWaveDStore";
import {
  accountNamespace,
  deletePersistedRealSession,
  hydrateMissingUiPreferences,
  hydrateRealAccountState,
  persistRealAccountState,
  persistWorkspaceRow,
  type PersistedUiPrefKey,
} from "./persistence";
import type {
  AgentCapabilitiesSummary,
  AgentEngine,
  AppMode,
  AwbSessionCredentials,
  AwbSignedOutReason,
  ConnectionMode,
  InterruptedResumeCandidate,
  PermissionMode,
  QuotaStatusInfo,
  ReviewEvidenceResult,
  RightSidebarTab,
  ServerModelInfo,
  SoloMessage,
  SoloSessionItem,
  SoloWorkspaceItem,
  SshHostItem,
  TeamCommentEntry,
  TeamEmployeeDetail,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamIssueSummary,
  TeamNavPage,
  TeamSpaceItem,
  WorkspaceFsEntry,
  WorkspaceGitStatusFile,
} from "../transport/types";

const STORAGE_CREDS_KEY = "beatrice.awb.credentials";
const STORAGE_CP_URL_KEY = "beatrice.awb.cpUrl";

export type SettingsTabId =
  | "general"
  | "appearance"
  | "personalization"
  | "providers"
  | "usage"
  | "shortcuts"
  | "remote-control"
  | "builtin-tools"
  | "language"
  | "account"
  | "about";

let nativeStore: BeatriceStore | null = null;
function getNativeStore(): BeatriceStore | null {
  if (nativeStore) return nativeStore;
  try {
    nativeStore = BeatriceStore.openDefault();
    return nativeStore;
  } catch {
    return null;
  }
}

// --- Auth & connection signals ---
export const credentials = signal<AwbSessionCredentials | null>(null);
export const connectionMode = signal<ConnectionMode>("real");
export const authBusy = signal(false);
export const authError = signal<string | null>(null);
export const signedOutReason = signal<AwbSignedOutReason | null>(null);

export const loginCpUrl = signal("http://127.0.0.1:8000");
export const loginUsername = signal("");
export const loginPassword = signal("");

// --- Shell navigation & UI signals ---
export const appMode = signal<AppMode>("solo");
export const leftSidebarCollapsed = signal(false);
export const leftSidebarWidth = signal<number>(260);
export const rightSidebarOpen = signal(true);
export const rightSidebarWidth = signal<number>(380);
export const rightSidebarTab = signal<RightSidebarTab>("terminal");
export const settingsOpen = signal(false);
export const settingsTab = signal<SettingsTabId>("appearance");
export const hasOpenModal = computed(
  () => settingsOpen() || hasPendingConfirm() || commandPaletteOpen() || learnSkillModalOpen(),
);

export function setLeftSidebarWidth(width: number): void {
  const clamped = Math.round(Math.min(380, Math.max(200, width)));
  leftSidebarWidth.set(clamped);
  savePreference("leftSidebarWidth", String(clamped));
}

export function setRightSidebarWidth(width: number): void {
  const clamped = Math.round(Math.min(640, Math.max(300, width)));
  rightSidebarWidth.set(clamped);
  savePreference("rightSidebarWidth", String(clamped));
}
export const sidebarSearchQuery = signal("");
export const collapsedWorkspaceIds = signal<Record<string, boolean>>({});

export function toggleWorkspaceCollapsed(workspaceId: string): void {
  collapsedWorkspaceIds.update((prev) => ({
    ...prev,
    [workspaceId]: !prev[workspaceId],
  }));
}

export function openSettingsAt(tab: SettingsTabId): void {
  settingsTab.set(tab);
  if (tab === "usage") {
    void loadUsageSummary();
  }
  settingsOpen.set(true);
}

// --- Capabilities, quota & SSH hosts ---
export const capabilitiesByEngine = signal<Record<AgentEngine, AgentCapabilitiesSummary>>({
  "claude-code": DEMO_CAPABILITIES["claude-code"],
  codex: DEMO_CAPABILITIES.codex,
});
export const quotaStatus = signal<QuotaStatusInfo | null>(null);
export const usageHistorySummary = signal<Record<string, unknown> | null>(null);
export const sshHosts = signal<SshHostItem[]>([]);

// --- Solo state ---
export const workspaces = signal<SoloWorkspaceItem[]>([]);
export const activeWorkspaceId = signal<string>("");
export const sessions = signal<SoloSessionItem[]>([]);
export const activeSessionId = signal<string>("");
export const messagesBySession = signal<Record<string, SoloMessage[]>>({});
export const composerDraft = signal("");
export const composerComposing = signal(false);
export const isStreaming = signal(false);
export const streamingTokenCount = signal(0);
export const streamingTokensPerSec = signal(0);
export const interruptedCandidates = signal<InterruptedResumeCandidate[]>([]);

let streamingStartedAtMs = 0;

export const activeWorkspace = computed<SoloWorkspaceItem | null>(() => {
  const id = activeWorkspaceId();
  return workspaces().find((w) => w.id === id) ?? workspaces()[0] ?? null;
});

export const workspaceSessions = computed<SoloSessionItem[]>(() => {
  const wsId = activeWorkspace()?.id;
  const base = wsId ? sessions().filter((s) => s.workspaceId === wsId) : sessions();
  const list = base.length ? [...base] : [...sessions()];
  list.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
  return list;
});

export const activeSession = computed<SoloSessionItem | null>(() => {
  const id = activeSessionId();
  return sessions().find((s) => s.id === id) ?? sessions()[0] ?? null;
});

export const activeModelsForSession = computed<ServerModelInfo[]>(() => {
  const engine = activeSession()?.engine ?? "claude-code";
  return capabilitiesByEngine()[engine]?.availableModels ?? [];
});

export const activeMessages = computed<SoloMessage[]>(() => {
  const sess = activeSession();
  if (!sess) return [];
  return messagesBySession()[sess.id] ?? [];
});

// --- Right sidebar content signals ---
export const reviewEvidence = signal<ReviewEvidenceResult>(DEMO_REVIEW_EVIDENCE);
export const reviewDiffScope = signal<"unstaged" | "staged">("unstaged");
export const gitStatusFiles = signal<WorkspaceGitStatusFile[]>([]);
export const filesDirPath = signal("");
export const filesEntries = signal<WorkspaceFsEntry[]>(DEMO_FS_TREE[""]);
export const selectedFilePath = signal("nsh.json");
export const selectedFileContent = signal(DEMO_FILE_CONTENTS["nsh.json"]);
export const webviewUrl = signal("https://nsh.dev");
export const webviewUrlDraft = signal("https://nsh.dev");
export const webviewLastMessage = signal<string | null>(null);

// --- Team state ---
export const spaces = signal<TeamSpaceItem[]>([]);
export const activeSpaceId = signal<string>("");
export const activeTeamNav = signal<TeamNavPage>("inbox");
export const teamInbox = signal<TeamInboxEntry[]>([]);
export const activeIssueId = signal<string>("");
export const issuesById = signal<Record<string, TeamIssueDetail>>({});
export const sseState = signal<"open" | "closed" | "demo">("demo");
export const teamError = signal<string | null>(null);
export const teamCommentComposing = signal(false);

export const activeSpace = computed<TeamSpaceItem | null>(() => {
  const id = activeSpaceId();
  return spaces().find((s) => s.id === id) ?? spaces()[0] ?? null;
});

export const activeIssue = computed<TeamIssueDetail | null>(() => {
  const id = activeIssueId();
  return issuesById()[id] ?? null;
});

let stopTeamSse: (() => void) | null = null;
let streamTimer: ReturnType<typeof setInterval> | null = null;
let initialized = false;

function clearTimers(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
  isStreaming.set(false);
  if (stopTeamSse) {
    stopTeamSse();
    stopTeamSse = null;
  }
  clearDisplayRefreshTimers();
  void closeAllLiveAgents();
}

export const nodeConnectionState = signal<"connected" | "reconnecting" | "offline">("connected");

export async function retryNodeConnection(): Promise<void> {
  const creds = credentials();
  if (connectionMode() !== "real" || !creds) {
    nodeConnectionState.set("connected");
    return;
  }
  nodeConnectionState.set("reconnecting");
  try {
    const q = await fetchQuotaStatus(creds, refreshCurrentCredentials);
    quotaStatus.set(q);
    nodeConnectionState.set("connected");
  } catch {
    nodeConnectionState.set("offline");
  }
}

function syncRealPersistence(): void {
  if (connectionMode() !== "real") return;
  const creds = credentials();
  if (!creds) return;
  persistRealAccountState(accountNamespace(creds), getNativeStore(), sessions(), messagesBySession());
}

function applyUiPreference(key: PersistedUiPrefKey, value: string): void {
  if (key === "themeId" && BUILTIN_THEMES.some((item) => item.id === value)) {
    applyThemeById(value);
  } else if (key === "customThemeJson") {
    applyCustomThemeJson(value);
  } else if (key === "wallpaperId" && (value === "dream" || value === "studio" || value === "window")) {
    wallpaperId.set(value);
  } else if (key === "wallpaperMode" && (value === "off" || value === "static" || value === "video")) {
    wallpaperMode.set(value);
  } else if (key === "locale" && (value === "zh-CN" || value === "en-US")) {
    setAppLocale(value);
  } else if (key === "leftSidebarWidth") {
    const w = Number(value);
    if (Number.isFinite(w) && w >= 200 && w <= 380) leftSidebarWidth.set(w);
  } else if (key === "rightSidebarWidth") {
    const w = Number(value);
    if (Number.isFinite(w) && w >= 300 && w <= 640) rightSidebarWidth.set(w);
  }
}

function savePreference(key: string, value: string): void {
  try {
    getNativeStore()?.setPreference(key, value);
  } catch {
    // Ignore
  }
  void Storage.setItem(`beatrice.pref.${key}`, value).catch(() => undefined);
}

function loadPreference(key: string): string | null {
  try {
    const val = getNativeStore()?.getPreference(key);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Ignore
  }
  return null;
}

export function bootstrapApp(): void {
  if (initialized) return;
  initialized = true;

  initI18n();
  initThemeSystem();
  void hydrateTaskTags();
  recordClientLog("info", "bootstrap", "Application bootstrapped");

  const keys: PersistedUiPrefKey[] = [
    "themeId",
    "customThemeJson",
    "wallpaperId",
    "wallpaperMode",
    "locale",
    "leftSidebarWidth",
    "rightSidebarWidth",
  ];
  for (const key of keys) {
    const val = loadPreference(key);
    if (val) applyUiPreference(key, val);
  }
  loadPersonalPrefsFromStorage();
  loadWaveDPrefsFromStorage();

  void hydrateAsyncPreferences();
}

async function hydrateAsyncPreferences(): Promise<void> {
  try {
    await hydrateMissingUiPreferences(
      (key) => loadPreference(key) !== null,
      (key, value) => applyUiPreference(key, value),
    );
    const savedUrl = await Storage.getItem(STORAGE_CP_URL_KEY);
    if (savedUrl && savedUrl.trim()) {
      loginCpUrl.set(savedUrl.trim());
    }
    const rawCreds = await Storage.getItem(STORAGE_CREDS_KEY);
    if (rawCreds) {
      const parsed = JSON.parse(rawCreds) as AwbSessionCredentials;
      if (parsed?.nodeAccessToken && parsed.controlPlaneUrl) {
        credentials.set(parsed);
        connectionMode.set("real");
        await loadRealWorkspaceAndTeam(parsed);
      }
    }
  } catch {
    // Keep clean login state
  }
}

export function selectTheme(id: string): void {
  applyThemeById(id);
  savePreference("themeId", themeId());
}

export function saveCustomTheme(raw: string): boolean {
  const ok = applyCustomThemeJson(raw);
  if (ok) {
    savePreference("customThemeJson", customThemeJson());
  }
  return ok;
}

export function setWallpaper(id: WallpaperId, mode?: WallpaperMode): void {
  wallpaperId.set(id);
  savePreference("wallpaperId", id);
  if (mode) {
    wallpaperMode.set(mode);
    savePreference("wallpaperMode", mode);
  }
}

export function setWallpaperModePref(mode: WallpaperMode): void {
  wallpaperMode.set(mode);
  savePreference("wallpaperMode", mode);
}

export function switchLocale(locale: AppLocale): void {
  setAppLocale(locale);
  savePreference("locale", locale);
}

export function signedOutMessage(reason: AwbSignedOutReason | null): string | null {
  if (!reason) return null;
  if (reason === "account-unavailable") return tr("login.accountUnavailable");
  if (reason === "session-revoked") return tr("login.sessionRevoked");
  return tr("login.sessionExpired");
}

function handleAuthExpired(reason: AwbSignedOutReason): void {
  clearTimers();
  credentials.set(null);
  signedOutReason.set(reason);
  void Storage.removeItem(STORAGE_CREDS_KEY).catch(() => undefined);
}

export async function refreshCurrentCredentials(): Promise<AwbSessionCredentials> {
  const cur = credentials();
  if (!cur) {
    throw new ControlPlaneError("Not signed in", "not_signed_in", 401);
  }
  return refreshAwbSession(
    cur,
    (next) => {
      credentials.set(next);
      void Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(next)).catch(() => undefined);
    },
    handleAuthExpired,
  );
}

export async function signInReal(): Promise<boolean> {
  authError.set(null);
  signedOutReason.set(null);

  let normalizedCp: string;
  try {
    normalizedCp = normalizeUrl(loginCpUrl());
  } catch {
    authError.set(tr("login.errMissingUrl"));
    return false;
  }

  const username = loginUsername().trim();
  const password = loginPassword();
  if (!username || !password) {
    authError.set(tr("login.errMissingCreds"));
    return false;
  }

  authBusy.set(true);
  try {
    const creds = await loginAwb(username, password, normalizedCp);
    credentials.set(creds);
    connectionMode.set("real");
    loginPassword.set("");
    await Storage.setItem(STORAGE_CP_URL_KEY, normalizedCp);
    await Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(creds));
    await loadRealWorkspaceAndTeam(creds);
    recordClientLog("info", "auth", `Signed in user=${username}`);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordClientLog("error", "auth", `Sign-in failed: ${msg}`);
    authError.set(msg);
    return false;
  } finally {
    authBusy.set(false);
  }
}

export function enterDemoMode(): void {
  clearTimers();
  authError.set(null);
  signedOutReason.set(null);
  connectionMode.set("demo");
  credentials.set({ ...DEMO_CREDENTIALS });
  recordClientLog("info", "auth", "Entered local interactive demo mode");
  capabilitiesByEngine.set({
    "claude-code": DEMO_CAPABILITIES["claude-code"],
    codex: DEMO_CAPABILITIES.codex,
  });
  quotaStatus.set({ ...DEMO_QUOTA });
  sshHosts.set([...DEMO_SSH_HOSTS]);
  reviewEvidence.set({ ...DEMO_REVIEW_EVIDENCE });
  filesDirPath.set("");
  filesEntries.set([...DEMO_FS_TREE[""]]);
  selectedFilePath.set("nsh.json");
  selectedFileContent.set(DEMO_FILE_CONTENTS["nsh.json"]);

  const store = getNativeStore();
  const nextWorkspaces = [...DEMO_WORKSPACES];
  const nextSessions = [...DEMO_SESSIONS];
  const initialMap: Record<string, SoloMessage[]> = {};

  if (store) {
    for (const ws of nextWorkspaces) {
      store.upsertWorkspaceJson(
        JSON.stringify({ id: ws.id, name: ws.name, kind: ws.kind, root_uri: ws.rootUri, updated_at: ws.updatedAt }),
      );
    }
    for (const s of nextSessions) {
      store.upsertSessionJson(
        JSON.stringify({
          id: s.id,
          workspace_id: s.workspaceId,
          title: s.title,
          engine: s.engine,
          model: s.model,
          permission_mode: s.permissionMode,
          updated_at: s.updatedAt,
        }),
      );
    }
    for (const m of DEMO_INITIAL_MESSAGES) {
      store.appendMessageJson(
        JSON.stringify({
          id: m.id,
          session_id: m.sessionId,
          role: m.role,
          content: m.content,
          tool_calls_json: JSON.stringify(m.toolCalls ?? []),
          approval_json: m.approval ? JSON.stringify(m.approval) : "",
          created_at: m.createdAt,
        }),
      );
    }
  }

  for (const s of nextSessions) {
    initialMap[s.id] = DEMO_INITIAL_MESSAGES.filter((m) => m.sessionId === s.id);
  }

  workspaces.set(nextWorkspaces);
  activeWorkspaceId.set(nextWorkspaces[0].id);
  sessions.set(nextSessions);
  activeSessionId.set(nextSessions[0].id);
  messagesBySession.set(initialMap);

  spaces.set([...DEMO_TEAM_SPACES]);
  activeSpaceId.set(DEMO_TEAM_SPACES[0].id);
  seedDemoTeamDomain(DEMO_TEAM_SPACES[0].id);
  seedDemoTeamSpaceSettings(DEMO_TEAM_SPACES[0].id);
  seedDemoTeamWaveC();
  seedDemoWaveDState();
  teamInbox.set([...DEMO_TEAM_INBOX]);
  issuesById.set({ ...DEMO_TEAM_ISSUES });
  activeIssueId.set(DEMO_TEAM_INBOX[0].issue_id);
  sseState.set("demo");
  teamError.set(null);
  seedDemoM3State();
  resetRightSidebarExtrasDemo();
  gitStatusFiles.set([
    { path: "src/agent/codexRuntime.ts", kind: "added" },
    { path: "src/transport/wsAdapter.ts", kind: "modified" },
  ]);
  interruptedCandidates.set([
    {
      sessionId: "sess-demo-1",
      title: DEMO_SESSIONS[0].title,
      workspaceName: DEMO_WORKSPACES[0].name,
      engine: DEMO_SESSIONS[0].engine,
      updatedAt: "2 分钟前",
    },
  ]);
}

async function loadSpaceDictionary(creds: AwbSessionCredentials, spaceId: string): Promise<void> {
  const cat = await fetchSpaceCatalog(creds, spaceId, refreshCurrentCredentials);
  setSpaceCatalog(spaceId, cat);
}

async function loadRealWorkspaceAndTeam(creds: AwbSessionCredentials): Promise<void> {
  clearTimers();
  try {
    const [wsList, ccCap, cxCap, quota, hosts] = await Promise.all([
      listNodeWorkspaces(creds, refreshCurrentCredentials),
      fetchAgentCapabilities(creds, "claude-code", refreshCurrentCredentials).catch(
        () => DEMO_CAPABILITIES["claude-code"],
      ),
      fetchAgentCapabilities(creds, "codex", refreshCurrentCredentials).catch(
        () => DEMO_CAPABILITIES.codex,
      ),
      fetchQuotaStatus(creds, refreshCurrentCredentials).catch(() => null),
      listSshHosts(creds, refreshCurrentCredentials).catch(() => []),
    ]);

    capabilitiesByEngine.set({ "claude-code": ccCap, codex: cxCap });
    quotaStatus.set(quota);
    sshHosts.set(hosts);

    const activeList = wsList.length
      ? wsList
      : [
          {
            id: "default",
            name: "default",
            kind: "awb" as const,
            rootUri: "awb://default",
            updatedAt: Date.now(),
          },
        ];
    workspaces.set(activeList);
    const nativeStore = getNativeStore();
    for (const ws of activeList) {
      persistWorkspaceRow(nativeStore, ws);
    }

    const ownerNs = accountNamespace(creds);
    const hydrated = await hydrateRealAccountState(ownerNs, nativeStore, activeList);
    if (hydrated && hydrated.sessions.length > 0) {
      sessions.set(hydrated.sessions);
      messagesBySession.set(hydrated.messagesBySession);
      const firstActive = hydrated.sessions.find((s) => !s.archived) ?? hydrated.sessions[0];
      activeSessionId.set(firstActive.id);
      activeWorkspaceId.set(firstActive.workspaceId);
    } else {
      activeWorkspaceId.set(activeList[0].id);
      const defaultModel = ccCap.defaultModel || "claude-sonnet-4-6";
      const firstSess: SoloSessionItem = {
        id: `sess-${activeList[0].id}`,
        workspaceId: activeList[0].id,
        title: `${activeList[0].name} 会话`,
        engine: "claude-code",
        model: defaultModel,
        permissionMode: "default",
        pinned: false,
        updatedAt: Date.now(),
      };
      sessions.set([firstSess]);
      activeSessionId.set(firstSess.id);
      messagesBySession.set({ [firstSess.id]: [] });
      persistRealAccountState(ownerNs, nativeStore, [firstSess], { [firstSess.id]: [] });
    }
    interruptedCandidates.set([]);
    nodeConnectionState.set("connected");

    const curWs = activeWorkspace() ?? activeList[0];
    const curSess = activeSession();
    void navigateFilesDir("");
    void refreshReviewEvidence();
    void refreshM3RealState(creds, curWs.rootUri, refreshCurrentCredentials);
    if (curSess) {
      void loadSavepointsAction("real", creds, curWs.rootUri, curSess.id, refreshCurrentCredentials);
    }
    const serverIds = sessions()
      .map((s) => s.serverSessionId)
      .filter((id): id is string => Boolean(id));
    if (serverIds.length > 0) {
      void fetchInterruptedResumeCandidates(creds, serverIds, refreshCurrentCredentials)
        .then((ids) => {
          const idSet = new Set(ids);
          interruptedCandidates.set(
            sessions()
              .filter((s) => s.serverSessionId && idSet.has(s.serverSessionId))
              .map((s) => ({
                sessionId: s.id,
                title: s.title,
                workspaceName: workspaces().find((w) => w.id === s.workspaceId)?.name ?? s.workspaceId,
                engine: s.engine,
                updatedAt: "中断待恢复",
              })),
          );
        })
        .catch(() => undefined);
    }
  } catch (err) {
    nodeConnectionState.set("offline");
    teamError.set(err instanceof Error ? err.message : String(err));
  }

  try {
    const loadedSpaces = await fetchTeamSpaces(creds, refreshCurrentCredentials);
    spaces.set(loadedSpaces);
    if (loadedSpaces[0]) {
      const spId = loadedSpaces[0].id;
      activeSpaceId.set(spId);
      const [, inbox] = await Promise.all([
        loadSpaceDictionary(creds, spId).catch(() => undefined),
        fetchTeamInbox(creds, spId, refreshCurrentCredentials),
        loadRealTeamDomain(creds, spId, refreshCurrentCredentials).catch(() => undefined),
        loadRealTeamSpaceSettings(creds, spId, refreshCurrentCredentials).catch(() => undefined),
        loadTeamTemplatesAction("real", creds, refreshCurrentCredentials).catch(() => undefined),
        loadRealWaveDData(creds, spId, refreshCurrentCredentials).catch(() => undefined),
      ]);
      teamInbox.set(inbox);
      if (inbox[0]) {
        await openIssue(inbox[0].issue_id);
      }
    } else {
      void loadRealWaveDData(creds, undefined, refreshCurrentCredentials).catch(() => undefined);
    }
    sseState.set("closed");
    stopTeamSse = startTeamEventStream(
      () => credentials(),
      refreshCurrentCredentials,
      (frame) => {
        const sp = activeSpaceId();
        const cur = credentials();
        if (frame.type === "connection") {
          sseState.set(frame.state as "open" | "closed");
        } else if (frame.type === "session:revoked") {
          void refreshCurrentCredentials().catch(() => undefined);
        } else if (frame.type === "personal_quota:changed" && cur) {
          void fetchQuotaStatus(cur, refreshCurrentCredentials)
            .then((q) => quotaStatus.set(q))
            .catch(() => undefined);
        } else if (frame.type === "display:changed" && sp && cur) {
          scheduleDisplayRefresh(sp, async () => {
            const latest = credentials();
            if (latest) await loadSpaceDictionary(latest, sp);
          });
        } else if (
          (frame.type === "reset" ||
            frame.type === "space:updated" ||
            frame.type.startsWith("goal:") ||
            frame.type.startsWith("goal_") ||
            frame.type.startsWith("project:") ||
            frame.type.startsWith("project_") ||
            frame.type.startsWith("autopilot:") ||
            frame.type.startsWith("employee:") ||
            frame.type.startsWith("squad:") ||
            frame.type.startsWith("skill:") ||
            frame.type.startsWith("chat:") ||
            frame.type.startsWith("run:") ||
            frame.type.startsWith("wakeup:") ||
            frame.type.startsWith("pull_request:") ||
            frame.type.startsWith("issue:") ||
            frame.type.startsWith("comment:") ||
            frame.type.startsWith("inbox:")) &&
          sp &&
          cur
        ) {
          void fetchTeamInbox(cur, sp, refreshCurrentCredentials)
            .then((items) => teamInbox.set(items))
            .catch(() => undefined);

          if (frame.type.startsWith("chat:")) {
            const rawPayload = "payload" in frame ? frame.payload : undefined;
            const payload = (rawPayload && typeof rawPayload === "object"
              ? rawPayload
              : {}) as Record<string, unknown>;
            const chatId = String(payload.chat_id ?? activeChatId() ?? "");
            if (chatId) {
              void refreshActiveChatMessages(cur, chatId, refreshCurrentCredentials);
            }
          }

          if (
            frame.type === "reset" ||
            frame.type === "space:updated" ||
            frame.type.startsWith("issue:") ||
            frame.type.startsWith("goal:") ||
            frame.type.startsWith("goal_") ||
            frame.type.startsWith("project:") ||
            frame.type.startsWith("project_") ||
            frame.type.startsWith("autopilot:") ||
            frame.type.startsWith("employee:") ||
            frame.type.startsWith("squad:") ||
            frame.type.startsWith("skill:") ||
            frame.type.startsWith("chat:")
          ) {
            void loadRealTeamDomain(cur, sp, refreshCurrentCredentials).catch(() => undefined);
          }

          const openId = activeIssueId();
          if (
            openId &&
            (frame.type === "reset" ||
              frame.type.startsWith("issue:") ||
              frame.type.startsWith("comment:") ||
              frame.type.startsWith("run:") ||
              frame.type.startsWith("wakeup:") ||
              frame.type.startsWith("pull_request:"))
          ) {
            if (frame.type.startsWith("run:")) {
              void loadIssueRunsAction("real", cur, openId, refreshCurrentCredentials);
            }
            void openIssue(openId);
          }
        }
      },
    );
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function signOut(): Promise<void> {
  const cur = credentials();
  const mode = connectionMode();
  clearTimers();
  settingsOpen.set(false);
  credentials.set(null);
  signedOutReason.set(null);
  authError.set(null);
  await Storage.removeItem(STORAGE_CREDS_KEY).catch(() => undefined);
  if (cur && mode === "real") {
    await logoutAwbSession(cur);
  }
}

export function selectWorkspace(id: string): void {
  soloView.set("chat");
  activeWorkspaceId.set(id);
  collapsedWorkspaceIds.update((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
  const matching = sessions().find((s) => s.workspaceId === id && !s.archived);
  if (matching) {
    activeSessionId.set(matching.id);
  } else {
    createSoloSession(id);
  }
  void navigateFilesDir("");
  void refreshReviewEvidence();
  void refreshActiveWorktreeInfo();
  const ws = workspaces().find((w) => w.id === id);
  const sess = activeSession();
  if (ws && sess) {
    void loadSavepointsAction(connectionMode(), credentials(), ws.rootUri, sess.id, refreshCurrentCredentials);
  }
}

export function selectSoloSession(sessionId: string): void {
  const target = sessions().find((s) => s.id === sessionId);
  if (!target) return;
  soloView.set("chat");
  const changedWorkspace = target.workspaceId !== activeWorkspaceId();
  activeSessionId.set(target.id);
  if (changedWorkspace) {
    activeWorkspaceId.set(target.workspaceId);
    collapsedWorkspaceIds.update((prev) =>
      prev[target.workspaceId] ? { ...prev, [target.workspaceId]: false } : prev,
    );
    void navigateFilesDir("");
    void refreshReviewEvidence();
    void refreshActiveWorktreeInfo();
  }
  const ws = workspaces().find((w) => w.id === target.workspaceId);
  if (ws) {
    void loadSavepointsAction(connectionMode(), credentials(), ws.rootUri, target.id, refreshCurrentCredentials);
  }
}

export function sessionsForWorkspace(workspaceId: string): SoloSessionItem[] {
  const q = sidebarSearchQuery().trim().toLowerCase();
  const includeArchived = showArchivedSessions();
  return sessions()
    .filter((s) => s.workspaceId === workspaceId)
    .filter((s) => includeArchived || !s.archived)
    .filter((s) => !q || s.title.toLowerCase().includes(q) || s.model.toLowerCase().includes(q))
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
}

export function pinnedSessionsList(): SoloSessionItem[] {
  const q = sidebarSearchQuery().trim().toLowerCase();
  const includeArchived = showArchivedSessions();
  return sessions()
    .filter((s) => s.pinned && (includeArchived || !s.archived))
    .filter((s) => !q || s.title.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function createSoloSessionInWorkspace(workspaceId: string): void {
  soloView.set("chat");
  activeWorkspaceId.set(workspaceId);
  collapsedWorkspaceIds.update((prev) =>
    prev[workspaceId] ? { ...prev, [workspaceId]: false } : prev,
  );
  createSoloSession(workspaceId);
}

export async function createWorkspace(name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds) return;
    const item = await createNodeWorkspace(creds, clean, refreshCurrentCredentials);
    workspaces.set([item, ...workspaces().filter((w) => w.id !== item.id)]);
    selectWorkspace(item.id);
    return;
  }
  const item: SoloWorkspaceItem = {
    id: clean,
    name: clean,
    kind: "awb",
    rootUri: `awb://${clean}`,
    updatedAt: Date.now(),
  };
  workspaces.set([item, ...workspaces().filter((w) => w.id !== item.id)]);
  selectWorkspace(item.id);
}

/** Creates a uniquely named workspace from selected archive/files (extracting `.zip` on Execution Node). */
export async function importWorkspaceFromFilesAction(
  rawName: string,
  files: ReadonlyArray<ImportedFilePayload>,
): Promise<{ workspace: string; uploadedCount: number; extractedCount: number }> {
  const existing = workspaces().map((w) => w.name);
  const uniqueName = allocateUniqueWorkspaceName(rawName, existing);
  const creds = credentials();

  if (connectionMode() === "real" && creds) {
    const res = await importFilesIntoNewWorkspace(
      creds,
      uniqueName,
      files,
      createWorkspace,
      refreshCurrentCredentials,
    );
    createSoloSessionInWorkspace(res.workspace);
    recordClientLog(
      "info",
      "workspace-import",
      `Imported workspace=${res.workspace} files=${res.uploadedCount} extracted=${res.extractedCount}`,
    );
    return res;
  }

  await createWorkspace(uniqueName);
  createSoloSessionInWorkspace(uniqueName);
  const extractedCount = files.some((f) => f.name.toLowerCase().endsWith(".zip")) ? Math.max(files.length, 3) : files.length;
  recordClientLog(
    "info",
    "workspace-import",
    `Demo imported workspace=${uniqueName} files=${files.length}`,
  );
  return {
    workspace: uniqueName,
    uploadedCount: files.length,
    extractedCount,
  };
}

/** Uploads sanitized client diagnostics logs and returns the tracking code. */
export async function uploadDiagnosticsLogsAction(): Promise<{
  uploadCode: string;
  records: number;
  day: string;
}> {
  uploadDiagnosticsBusy.set(true);
  try {
    recordClientLog("info", "diagnostics", "Uploading sanitized diagnostics bundle");
    const logs = clientLogs().map((entry) => ({
      ts: entry.ts,
      level: entry.level,
      scope: entry.scope,
      message: entry.message,
    }));
    const meta: Record<string, string | number> = {
      app: "beatrice-nsh",
      mode: connectionMode(),
      locale: currentLocale(),
      workspaceCount: workspaces().length,
      sessionCount: sessions().length,
    };
    const creds = credentials();
    if (connectionMode() === "real" && creds) {
      const res = await uploadClientLogs(creds, { meta, logs }, refreshCurrentCredentials);
      lastUploadCode.set(res.uploadCode);
      return res;
    }
    const day = new Date().toISOString().slice(0, 10);
    const code = `DEMO-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    lastUploadCode.set(code);
    return { uploadCode: code, records: logs.length, day };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordClientLog("error", "diagnostics", `Upload failed: ${msg}`);
    throw err;
  } finally {
    uploadDiagnosticsBusy.set(false);
  }
}

export function addSshProject(host: string, dir: string): void {
  const rootUri = buildSshProjectWorkingDir(host, dir);
  const id = `ssh-${host}-${Date.now()}`;
  const item: SoloWorkspaceItem = {
    id,
    name: rootUri,
    kind: "ssh",
    rootUri,
    updatedAt: Date.now(),
  };
  workspaces.set([item, ...workspaces()]);
  selectWorkspace(item.id);
}

export function createSoloSession(workspaceId?: string): void {
  soloView.set("chat");
  const wsId = workspaceId ?? activeWorkspace()?.id ?? "ws-beatrice";
  const defaultModel = capabilitiesByEngine()["claude-code"]?.defaultModel || "claude-sonnet-4-6";
  const next: SoloSessionItem = {
    id: `sess-${Date.now()}`,
    workspaceId: wsId,
    title: currentLocale() === "zh-CN" ? `新会话 ${sessions().length + 1}` : `Session ${sessions().length + 1}`,
    engine: "claude-code",
    model: defaultModel,
    permissionMode: "default",
    pinned: false,
    updatedAt: Date.now(),
  };
  sessions.set([next, ...sessions()]);
  activeSessionId.set(next.id);
  messagesBySession.set({ ...messagesBySession(), [next.id]: [] });
  syncRealPersistence();
}

export function togglePinSession(sessionId: string): void {
  sessions.set(
    sessions().map((s) => (s.id === sessionId ? { ...s, pinned: !s.pinned } : s)),
  );
  syncRealPersistence();
}

export function archiveSoloSession(sessionId: string, archived = true): void {
  sessions.set(
    sessions().map((s) => (s.id === sessionId ? { ...s, archived, updatedAt: Date.now() } : s)),
  );
  if (archived && activeSessionId() === sessionId) {
    const next = sessions().find((s) => s.id !== sessionId && !s.archived);
    if (next) activeSessionId.set(next.id);
  }
  syncRealPersistence();
}

export function deleteSoloSession(sessionId: string): void {
  const remaining = sessions().filter((s) => s.id !== sessionId);
  const nextMsgs = { ...messagesBySession() };
  delete nextMsgs[sessionId];
  sessions.set(remaining);
  messagesBySession.set(nextMsgs);
  if (connectionMode() === "real" && credentials()) {
    deletePersistedRealSession(
      accountNamespace(credentials()!),
      getNativeStore(),
      sessionId,
      remaining,
      nextMsgs,
    );
  }
  if (activeSessionId() === sessionId) {
    const next = sessions().find((s) => !s.archived);
    if (next) activeSessionId.set(next.id);
    else createSoloSession(activeWorkspaceId() || "ws-beatrice");
  }
}

export function setSessionGoal(
  sessionId: string,
  objective: string | null,
  status: "active" | "achieved" | "paused" = "active",
): void {
  sessions.set(
    sessions().map((s) =>
      s.id === sessionId
        ? {
            ...s,
            goal: objective && objective.trim() ? { objective: objective.trim(), status, updatedAt: Date.now() } : null,
          }
        : s,
    ),
  );
  syncRealPersistence();
}

export function setSessionEffort(effort: string): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(sessions().map((s) => (s.id === sess.id ? { ...s, effort } : s)));
  syncRealPersistence();
}

export function toggleSessionFastMode(): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(sessions().map((s) => (s.id === sess.id ? { ...s, fastMode: !s.fastMode } : s)));
  syncRealPersistence();
}

export async function attachFilesToComposer(): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await attachLocalFilesAction(connectionMode(), credentials(), ws.rootUri, refreshCurrentCredentials);
}

export async function refreshActiveWorktreeInfo(): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await refreshWorktreeForWorkspace(connectionMode(), credentials(), ws.rootUri, refreshCurrentCredentials);
}

export async function captureActiveSavepoint(label: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await captureSavepointAction(connectionMode(), credentials(), ws.rootUri, sess.id, label, refreshCurrentCredentials);
}

export async function previewActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await previewSavepointAction(connectionMode(), credentials(), ws.rootUri, commit, refreshCurrentCredentials);
}

export async function deleteWorkspaceAction(workspaceId: string): Promise<void> {
  const target = workspaces().find((w) => w.id === workspaceId);
  if (!target) return;
  if (connectionMode() === "real" && target.kind === "awb" && credentials()) {
    await deleteNodeWorkspace(credentials()!, target.name, refreshCurrentCredentials);
  }
  const remaining = workspaces().filter((w) => w.id !== workspaceId);
  workspaces.set(remaining);
  sessions.set(sessions().filter((s) => s.workspaceId !== workspaceId));
  if (activeWorkspaceId() === workspaceId) {
    const nextWs = remaining[0];
    if (nextWs) {
      selectWorkspace(nextWs.id);
    } else {
      activeWorkspaceId.set("");
    }
  }
  recordClientLog("info", "workspace", `Deleted workspace=${target.name}`);
}

export async function deleteActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await deleteSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.id,
    commit,
    refreshCurrentCredentials,
  );
}

export async function switchWorkspaceGitBranch(branch: string): Promise<{ ok: boolean; message: string }> {
  const clean = branch.trim();
  const ws = activeWorkspace();
  if (!clean || !ws) return { ok: false, message: "无效分支名" };
  if (ws.kind === "ssh" || ws.rootUri.startsWith("ssh://")) {
    return { ok: false, message: "SSH 远端工作区不支持本地 Git 分支切换" };
  }
  if (connectionMode() === "demo" || !credentials()) {
    reviewEvidence.update((ev) => ({ ...ev, branch: clean }));
    return { ok: true, message: `已切换分支至 ${clean}` };
  }
  const res = await execWorkspaceGit(
    credentials()!,
    ws.rootUri,
    ["checkout", clean],
    refreshCurrentCredentials,
  );
  if (res.exitCode !== 0) {
    return { ok: false, message: res.stderr || `git checkout ${clean} 失败 (${res.exitCode})` };
  }
  await refreshReviewEvidence();
  return { ok: true, message: `已切换分支至 ${clean}` };
}

export function dismissInterruptedCandidate(sessionId: string): void {
  interruptedCandidates.update((list) => list.filter((c) => c.sessionId !== sessionId));
}

export function dismissAllInterruptedCandidates(): void {
  interruptedCandidates.set([]);
}

export async function resumeInterruptedCandidate(sessionId: string): Promise<void> {
  const candidate = interruptedCandidates().find((c) => c.sessionId === sessionId);
  interruptedCandidates.update((list) => list.filter((c) => c.sessionId !== sessionId));
  if (!candidate) return;
  selectSoloSession(candidate.sessionId);
  await sendSoloMessage("请继续上次中断的任务，核对进度并汇报当前状态。");
}

export async function restoreActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await restoreSavepointAction(connectionMode(), credentials(), ws.rootUri, sess.id, commit, refreshCurrentCredentials);
}

export async function testSshHostConnection(hostId: string): Promise<{ ok: boolean; message: string }> {
  if (connectionMode() === "demo" || !credentials()) {
    return { ok: true, message: `SSH 主机 ${hostId} 连通性验证通过（18ms）` };
  }
  try {
    const res = await testSshHost(credentials()!, hostId, refreshCurrentCredentials);
    return { ok: res.ok, message: res.message || (res.ok ? `连接成功 (${res.latencyMs ?? 0}ms)` : "连接失败") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function runAutomationInSolo(auto: {
  name: string;
  workspaceUri: string;
  engine: AgentEngine;
  prompt: string;
}): Promise<void> {
  const targetWs = workspaces().find((w) => w.rootUri === auto.workspaceUri) ?? activeWorkspace();
  const wsId = targetWs?.id ?? activeWorkspaceId();
  createSoloSession(wsId);
  const sess = activeSession();
  if (sess) {
    sessions.set(
      sessions().map((s) =>
        s.id === sess.id ? { ...s, title: auto.name, engine: auto.engine } : s,
      ),
    );
  }
  soloView.set("chat");
  await sendSoloMessage(auto.prompt);
}

export function renameSession(sessionId: string, title: string): void {
  const clean = title.trim();
  if (!clean) return;
  sessions.set(sessions().map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
  syncRealPersistence();
}

export function setSessionEngine(engine: AgentEngine): void {
  const sess = activeSession();
  if (!sess) return;
  const model =
    capabilitiesByEngine()[engine]?.defaultModel ??
    (engine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6");
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id ? { ...item, engine, model, updatedAt: Date.now() } : item,
    ),
  );
  syncRealPersistence();
  if (connectionMode() === "real" && sess.serverSessionId && credentials()) {
    void setNodeSessionEngine(
      credentials()!,
      sess.serverSessionId,
      engine,
      refreshCurrentCredentials,
    ).catch(() => undefined);
  }
}

export function setSessionModel(model: string): void {
  const sess = activeSession();
  if (!sess || !model.trim()) return;
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id ? { ...item, model: model.trim(), updatedAt: Date.now() } : item,
    ),
  );
  syncRealPersistence();
}

export function setSessionPermissionMode(permissionMode: PermissionMode): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id ? { ...item, permissionMode, updatedAt: Date.now() } : item,
    ),
  );
  syncRealPersistence();
  if (connectionMode() === "real") {
    void setLivePermissionMode(sess.id, permissionMode);
  }
}

function appendMessage(sessionId: string, msg: SoloMessage): void {
  const map = messagesBySession();
  const list = map[sessionId] ?? [];
  messagesBySession.set({ ...map, [sessionId]: [...list, msg] });
  try {
    getNativeStore()?.appendMessageJson(
      JSON.stringify({
        id: msg.id,
        session_id: msg.sessionId,
        role: msg.role,
        content: msg.content,
        created_at: msg.createdAt,
      }),
    );
  } catch {
    // Ignore local store failure
  }
  syncRealPersistence();
}

function patchMessage(
  sessionId: string,
  messageId: string,
  updater: (prev: SoloMessage) => SoloMessage,
): void {
  const map = messagesBySession();
  const list = map[sessionId] ?? [];
  messagesBySession.set({
    ...map,
    [sessionId]: list.map((m) => (m.id === messageId ? updater(m) : m)),
  });
}

export function stopStreaming(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
  const sess = activeSession();
  if (sess) {
    if (connectionMode() === "real") {
      void interruptLiveAgent(sess.id);
    }
    const map = messagesBySession();
    const list = map[sess.id] ?? [];
    messagesBySession.set({
      ...map,
      [sess.id]: list.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    });
  }
  isStreaming.set(false);
}

function updateStreamingMetrics(contentLength: number): void {
  const tokens = Math.max(1, Math.round(contentLength / 3));
  streamingTokenCount.set(tokens);
  const elapsedSec = Math.max(0.25, (Date.now() - streamingStartedAtMs) / 1000);
  streamingTokensPerSec.set(Math.round((tokens / elapsedSec) * 10) / 10);
}

function applyRealAgentEvent(sessionId: string, assistantId: string, ev: AgentEvent): void {
  if (ev.type === "text_delta") {
    patchMessage(sessionId, assistantId, (m) => {
      const nextContent = m.content + ev.text;
      updateStreamingMetrics(nextContent.length + (m.thinking?.length ?? 0));
      return { ...m, content: nextContent };
    });
  } else if (ev.type === "thinking_delta") {
    patchMessage(sessionId, assistantId, (m) => {
      const nextThinking = (m.thinking ?? "") + ev.text;
      updateStreamingMetrics(m.content.length + nextThinking.length);
      return {
        ...m,
        thinking: nextThinking,
      };
    });
  } else if (ev.type === "tool_start") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      toolCalls: [
        ...(m.toolCalls ?? []),
        { id: ev.id, name: ev.name, summary: ev.summary, output: "", expanded: false },
      ],
    }));
  } else if (ev.type === "tool_result") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      toolCalls: (m.toolCalls ?? []).map((tc) =>
        tc.id === ev.id || (!ev.id && tc.output === "") ? { ...tc, output: ev.output } : tc,
      ),
    }));
  } else if (ev.type === "approval_request") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      approval: {
        id: ev.requestId,
        requestId: ev.requestId,
        kind: ev.kind,
        toolName: ev.toolName,
        commandOrPath: ev.commandOrPath,
        reason: ev.reason,
        status: "pending",
      },
    }));
  } else if (ev.type === "turn_complete") {
    if (ev.usage?.outputTokens) {
      streamingTokenCount.set(ev.usage.outputTokens);
    }
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      streaming: false,
      ...(ev.usage ? { usage: ev.usage } : {}),
    }));
    isStreaming.set(false);
    syncRealPersistence();
    void refreshReviewEvidence();
  } else if (ev.type === "quota_exceeded" || ev.type === "error") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      streaming: false,
      content: `${m.content}\n\n> **${ev.type === "quota_exceeded" ? "额度受限" : "错误"}**：${ev.message}`,
    }));
    isStreaming.set(false);
    syncRealPersistence();
  } else if (ev.type === "closed") {
    patchMessage(sessionId, assistantId, (m) => (m.streaming ? { ...m, streaming: false } : m));
    isStreaming.set(false);
  }
}

export async function sendSoloMessage(overrideText?: string): Promise<void> {
  const rawText = (overrideText ?? composerDraft()).trim();
  let sess = activeSession();
  const ws = activeWorkspace();
  if (!rawText || !sess || !ws || isStreaming()) return;

  // Client-side slash command interception before dispatching raw text to the model.
  if (rawText === "/clear") {
    composerDraft.set("");
    messagesBySession.set({ ...messagesBySession(), [sess.id]: [] });
    syncRealPersistence();
    return;
  }
  if (rawText === "/plan" || rawText.startsWith("/plan ")) {
    const rest = rawText.slice(5).trim();
    setSessionPermissionMode("plan");
    if (!rest) {
      composerDraft.set("");
      appendMessage(sess.id, {
        id: `msg-sys-${Date.now()}`,
        sessionId: sess.id,
        role: "assistant",
        content: "已切换至 Plan 计划模式（仅规划与审查，写入前会请求确认）。",
        createdAt: Date.now(),
      });
      return;
    }
    return sendSoloMessage(rest);
  }
  if (rawText === "/savepoint" || rawText.startsWith("/savepoint ")) {
    const label = rawText.slice("/savepoint".length).trim() || `快捷快照 ${new Date().toLocaleTimeString()}`;
    composerDraft.set("");
    if (ws.kind === "ssh" || ws.rootUri.startsWith("ssh://")) {
      appendMessage(sess.id, {
        id: `msg-sys-${Date.now()}`,
        sessionId: sess.id,
        role: "assistant",
        content: "SSH 远端工作区不支持本地 Git Savepoint 快照。",
        createdAt: Date.now(),
      });
      return;
    }
    await captureActiveSavepoint(label);
    appendMessage(sess.id, {
      id: `msg-sys-${Date.now()}`,
      sessionId: sess.id,
      role: "assistant",
      content: `已创建工作区快照：${label}`,
      createdAt: Date.now(),
    });
    return;
  }
  if (rawText.startsWith("/goal ")) {
    const objective = rawText.slice("/goal ".length).trim();
    if (objective) {
      composerDraft.set("");
      setSessionGoal(sess.id, objective, "active");
      appendMessage(sess.id, {
        id: `msg-sys-${Date.now()}`,
        sessionId: sess.id,
        role: "assistant",
        content: `已设置当前会话目标：${objective}`,
        createdAt: Date.now(),
      });
      return;
    }
  }
  if (rawText === "/compact") {
    composerDraft.set("");
    const existing = messagesBySession()[sess.id] ?? [];
    if (existing.length > 6) {
      const kept = existing.slice(-4);
      messagesBySession.set({
        ...messagesBySession(),
        [sess.id]: [
          {
            id: `msg-sys-compact-${Date.now()}`,
            sessionId: sess.id,
            role: "assistant",
            content: `已压缩更早的 ${existing.length - 4} 条消息以节省上下文窗口。`,
            createdAt: Date.now(),
          },
          ...kept,
        ],
      });
      syncRealPersistence();
      return;
    }
  }

  const atts = composerAttachments();
  const attPrefix = atts.length
    ? `${atts.map((a) => `[附件: ${a.remotePath} (${a.size} B)]`).join(" ")}\n\n`
    : "";
  const outgoingText = `${attPrefix}${rawText}`;

  if (worktreeEnabled() && !sess.worktreeBranch && ws.kind === "awb" && ws.rootUri !== "awb://default") {
    try {
      const wt = await createManagedWorktreeForSession(
        connectionMode(),
        credentials(),
        ws.rootUri,
        refreshCurrentCredentials,
      );
      sessions.set(
        sessions().map((item) =>
          item.id === sess!.id
            ? { ...item, worktreeBranch: wt.branch, worktreePath: wt.rel }
            : item,
        ),
      );
      sess = activeSession()!;
      syncRealPersistence();
    } catch {
      // Keep running in workspace root if worktree creation fails gracefully
    }
  }

  composerDraft.set("");
  composerAttachments.set([]);
  appendMessage(sess.id, {
    id: `msg-u-${Date.now()}`,
    sessionId: sess.id,
    role: "user",
    content: outgoingText,
    createdAt: Date.now(),
  });

  const assistantId = `msg-a-${Date.now() + 1}`;
  streamingStartedAtMs = Date.now();
  streamingTokenCount.set(0);
  streamingTokensPerSec.set(0);
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds) return;
    isStreaming.set(true);
    appendMessage(sess.id, {
      id: assistantId,
      sessionId: sess.id,
      role: "assistant",
      content: "",
      streaming: true,
      createdAt: Date.now(),
    });
    const catalogIds = activeModelsForSession().map((m) => m.id);
    try {
      await dispatchRealAgentTurn({
        creds,
        session: sess,
        workspaceRootUri: ws.rootUri,
        catalogIds,
        text: outgoingText,
        userSystemPrompt: userSystemPrompt(),
        refreshToken: refreshCurrentCredentials,
        onConnectionState: (st) => nodeConnectionState.set(st),
        onSessionBound: (patch) => {
          sessions.set(
            sessions().map((item) =>
              item.id === sess.id
                ? { ...item, serverSessionId: patch.serverSessionId, resumeId: patch.resumeId }
                : item,
            ),
          );
          syncRealPersistence();
        },
        onEvent: (ev) => applyRealAgentEvent(sess.id, assistantId, ev),
      });
    } catch (err) {
      patchMessage(sess.id, assistantId, (m) => ({
        ...m,
        streaming: false,
        content: `**运行错误**：${err instanceof Error ? err.message : String(err)}`,
      }));
      isStreaming.set(false);
      syncRealPersistence();
    }
    return;
  }

  // Demo mode: true character-slice streaming via timer into <TextView options={{ streaming: true }}>
  const fullText = `${DEMO_STREAM_REPLY}\n\n> 你的输入：\`${outgoingText}\`（工作区 \`${ws.rootUri}\` · 引擎 \`${sess.engine}\` · 模型 \`${sess.model}\`）`;
  appendMessage(sess.id, {
    id: assistantId,
    sessionId: sess.id,
    role: "assistant",
    thinking: `正在规划响应：工作区 ${ws.rootUri}，引擎 ${sess.engine}，模型 ${sess.model}。`,
    thinkingExpanded: false,
    content: "",
    streaming: true,
    createdAt: Date.now(),
  });
  isStreaming.set(true);

  let cursor = 0;
  const step = 18;
  streamTimer = setInterval(() => {
    cursor = Math.min(fullText.length, cursor + step);
    const done = cursor >= fullText.length;
    updateStreamingMetrics(cursor);
    patchMessage(sess.id, assistantId, (m) => ({
      ...m,
      content: fullText.slice(0, cursor),
      streaming: !done,
      ...(done ? { usage: { inputTokens: Math.max(12, Math.round(outgoingText.length / 2)), outputTokens: streamingTokenCount() } } : {}),
    }));
    if (done) {
      if (streamTimer) clearInterval(streamTimer);
      streamTimer = null;
      isStreaming.set(false);
    }
  }, 24);
}

export function toggleThinking(messageId: string): void {
  const sess = activeSession();
  if (!sess) return;
  patchMessage(sess.id, messageId, (m) => ({ ...m, thinkingExpanded: !m.thinkingExpanded }));
}

export function toggleToolCall(messageId: string, toolCallId: string): void {
  const sess = activeSession();
  if (!sess) return;
  patchMessage(sess.id, messageId, (m) =>
    m.toolCalls
      ? {
          ...m,
          toolCalls: m.toolCalls.map((tc) =>
            tc.id === toolCallId ? { ...tc, expanded: !tc.expanded } : tc,
          ),
        }
      : m,
  );
}

export async function resolveApproval(
  messageId: string,
  decision: "approved" | "approved_session" | "denied",
): Promise<void> {
  const sess = activeSession();
  if (!sess) return;
  const target = (messagesBySession()[sess.id] ?? []).find((m) => m.id === messageId);
  patchMessage(sess.id, messageId, (m) =>
    m.approval ? { ...m, approval: { ...m.approval, status: decision } } : m,
  );
  if (connectionMode() === "real" && target?.approval?.requestId) {
    await resolveLiveApproval(sess.id, target.approval.requestId, {
      behavior:
        decision === "approved_session"
          ? "allow_session"
          : decision === "approved"
            ? "allow"
            : "deny",
    });
  }
}

export async function navigateFilesDir(relPath: string): Promise<void> {
  const clean = relPath.replace(/^\/+|\/+$/g, "");
  filesDirPath.set(clean);
  if (connectionMode() === "demo") {
    filesEntries.set([...(DEMO_FS_TREE[clean] ?? [])]);
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const entries = await listWorkspaceDir(creds, ws.rootUri, clean, refreshCurrentCredentials);
    filesEntries.set(entries);
  } catch {
    filesEntries.set([]);
  }
}

export async function openWorkspaceFile(relPath: string): Promise<void> {
  selectedFilePath.set(relPath);
  if (connectionMode() === "demo") {
    selectedFileContent.set(
      DEMO_FILE_CONTENTS[relPath] ?? `// Preview of ${relPath}\n(Simulated workspace file in Demo mode)`,
    );
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const file = await readWorkspaceFile(creds, ws.rootUri, relPath, refreshCurrentCredentials);
    selectedFileContent.set(file.content);
  } catch (err) {
    selectedFileContent.set(`Failed to read ${relPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function refreshReviewEvidence(): Promise<void> {
  if (connectionMode() === "demo") {
    reviewEvidence.set({ ...DEMO_REVIEW_EVIDENCE });
    gitStatusFiles.set([
      { path: "src/agent/codexRuntime.ts", kind: "added" },
      { path: "src/transport/wsAdapter.ts", kind: "modified" },
    ]);
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const [res, gitSt] = await Promise.all([
      fetchReviewEvidence(creds, ws.rootUri, refreshCurrentCredentials),
      fetchWorkspaceGitStatus(creds, ws.rootUri, refreshCurrentCredentials).catch(() => ({
        isGitRepo: false,
        files: [],
        truncated: false,
      })),
    ]);
    reviewEvidence.set(res);
    gitStatusFiles.set(gitSt.files);
  } catch (err) {
    gitStatusFiles.set([]);
    reviewEvidence.set({
      isGitRepo: false,
      dirty: false,
      branch: "",
      stagedFiles: [],
      unstagedFiles: [],
      untrackedFiles: [],
      stagedDiff: "",
      unstagedDiff: "",
      disabledReason: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function createSshHost(host: {
  id: string;
  host: string;
  port: number;
  user: string;
  auth: "key" | "password";
  secret: string;
}): Promise<void> {
  if (connectionMode() === "demo") {
    sshHosts.set([...sshHosts().filter((h) => h.id !== host.id), { id: host.id, host: host.host, port: host.port, user: host.user, auth: host.auth }]);
    return;
  }
  const creds = credentials();
  if (!creds) return;
  await addSshHost(creds, host, refreshCurrentCredentials);
  sshHosts.set(await listSshHosts(creds, refreshCurrentCredentials));
}

export async function deleteSshHost(id: string): Promise<void> {
  if (connectionMode() === "demo") {
    sshHosts.set(sshHosts().filter((h) => h.id !== id));
    return;
  }
  const creds = credentials();
  if (!creds) return;
  await removeSshHost(creds, id, refreshCurrentCredentials);
  sshHosts.set(await listSshHosts(creds, refreshCurrentCredentials));
}

export async function loadUsageSummary(): Promise<void> {
  if (connectionMode() === "demo") {
    quotaStatus.set({ ...DEMO_QUOTA });
    usageHistorySummary.set({ total_tokens: 184_200, active_days: 7 });
    return;
  }
  const creds = credentials();
  if (!creds) return;
  const [q, hist] = await Promise.all([
    fetchQuotaStatus(creds, refreshCurrentCredentials).catch(() => null),
    fetchPersonalUsageHistory(creds, 30, refreshCurrentCredentials),
  ]);
  if (q) quotaStatus.set(q);
  usageHistorySummary.set(hist);
}

export async function openIssue(issueId: string): Promise<void> {
  activeIssueId.set(issueId);
  const unreadInbox = teamInbox().find((item) => item.issue_id === issueId && item.unread);
  teamInbox.set(teamInbox().map((item) => (item.issue_id === issueId ? { ...item, unread: false } : item)));
  if (connectionMode() === "demo") return;
  const creds = credentials();
  if (!creds) return;
  try {
    if (unreadInbox) {
      void markTeamInboxRead(creds, activeSpaceId() || "space-eng", unreadInbox.id, refreshCurrentCredentials).catch(
        () => undefined,
      );
    }
    void loadIssueWaveCExtras("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueRunsAction("real", creds, issueId, refreshCurrentCredentials);
    const detail = await fetchTeamIssueDetail(creds, issueId, refreshCurrentCredentials);
    // ADR-0030: resolve display names against live space catalog by actor ID
    const sp = detail.space_id || activeSpaceId();
    const enriched: TeamIssueDetail = {
      ...detail,
      assignee_name: resolveActorName(
        sp,
        detail.assignee_type ?? "member",
        detail.assignee_id,
        detail.assignee_name,
      ),
      comments: detail.comments.map((c) => ({
        ...c,
        author_name: resolveActorName(sp, c.author_type, c.author_id, c.author_name),
      })),
    };
    issuesById.set({ ...issuesById(), [issueId]: enriched });
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function postTeamComment(markdownText: string): Promise<void> {
  const content = markdownText.trim();
  const issue = activeIssue();
  if (!content || !issue) return;

  if (connectionMode() === "demo") {
    const nextComment: TeamCommentEntry = {
      id: `c-${Date.now()}`,
      issue_id: issue.id,
      author_name: credentials()?.displayName ?? "Allen",
      author_type: "member",
      content,
      created_at: currentLocale() === "zh-CN" ? "刚刚" : "just now",
    };
    issuesById.set({
      ...issuesById(),
      [issue.id]: { ...issue, comments: [...issue.comments, nextComment] },
    });
    return;
  }

  const creds = credentials();
  if (!creds) return;
  try {
    await teamRequest(
      creds,
      "POST",
      `/team/v1/issues/${encodeURIComponent(issue.id)}/comments`,
      { content },
      refreshCurrentCredentials,
    );
    await openIssue(issue.id);
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function createIssueInActiveSpace(
  title: string,
  priority?: TeamIssueSummary["priority"],
): Promise<void> {
  const spId = activeSpaceId() || "space-eng";
  const created = await createIssueAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    title,
    priority,
    refreshToken: refreshCurrentCredentials,
    onDetailCreated: (detail) => {
      issuesById.set({ ...issuesById(), [detail.id]: detail });
      activeIssueId.set(detail.id);
    },
  });
  if (created) {
    teamInbox.set([
      {
        id: `inb-${created.id}`,
        issue_id: created.id,
        title: created.title,
        identifier: created.identifier,
        status_name: created.status_name,
        priority: created.priority,
        unread: false,
        summary: created.title,
        updated_at: created.updated_at,
      },
      ...teamInbox(),
    ]);
  }
}

export async function patchActiveIssue(
  patch: { status_name?: string; priority?: TeamIssueSummary["priority"] },
): Promise<void> {
  const issue = activeIssue();
  if (!issue) return;
  issuesById.set({ ...issuesById(), [issue.id]: { ...issue, ...patch } });
  await patchIssueAction({
    creds: credentials(),
    mode: connectionMode(),
    issueId: issue.id,
    patch,
    statuses: spaceStatuses(),
    refreshToken: refreshCurrentCredentials,
    syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
  });
}

export async function toggleAutopilotInSpace(autopilotId: string, enabled: boolean): Promise<void> {
  await toggleAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    autopilotId,
    enabled,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function toggleGoalInSpace(goalId: string, action: "pause" | "resume"): Promise<void> {
  await triggerGoalActionInStore({
    creds: credentials(),
    mode: connectionMode(),
    goalId,
    action,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function startChatWithEmployee(employee: TeamEmployeeDetail): Promise<void> {
  const spId = activeSpaceId() || "space-eng";
  await selectOrStartEmployeeChat({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    employee,
    refreshToken: refreshCurrentCredentials,
  });
  activeTeamNav.set("chat");
}

export async function sendActiveTeamChatMessage(chatId: string, content: string): Promise<void> {
  await sendChatMessageAction({
    creds: credentials(),
    mode: connectionMode(),
    chatId,
    content,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function assignActiveIssue(
  assigneeId: string,
  assigneeType: "member" | "employee" | "squad",
  assigneeName: string,
): Promise<void> {
  const issue = activeIssue();
  if (!issue) return;
  const updated = {
    ...issue,
    assignee_id: assigneeId,
    assignee_type: assigneeType,
    assignee_name: assigneeName,
  };
  issuesById.set({ ...issuesById(), [issue.id]: updated });
  spaceIssues.set(
    spaceIssues().map((it) =>
      it.id === issue.id
        ? { ...it, assignee_id: assigneeId, assignee_type: assigneeType, assignee_name: assigneeName }
        : it,
    ),
  );
  if (connectionMode() === "real" && credentials()) {
    await teamRequest(
      credentials()!,
      "PATCH",
      `/team/v1/issues/${encodeURIComponent(issue.id)}`,
      { assignee_id: assigneeId, assignee_type: assigneeType },
      refreshCurrentCredentials,
    ).catch(() => undefined);
  }
}

export async function createGoalInSpace(title: string, summary?: string): Promise<void> {
  await createGoalAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: activeSpaceId() || "space-eng",
    title,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createProjectInSpace(name: string, summary?: string): Promise<void> {
  await createProjectAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: activeSpaceId() || "space-eng",
    name,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createAutopilotInSpace(name: string, schedule: string, prompt?: string): Promise<void> {
  await createAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: activeSpaceId() || "space-eng",
    name,
    schedule,
    prompt,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function triggerAutopilotInSpace(autopilotId: string): Promise<void> {
  await runAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    autopilotId,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createSquadInSpace(name: string, description?: string): Promise<void> {
  await createSquadAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: activeSpaceId() || "space-eng",
    name,
    description,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createSkillInSpace(name: string, description: string, content: string): Promise<void> {
  await createTeamSkillAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: activeSpaceId() || "space-eng",
    name,
    description,
    content,
    refreshToken: refreshCurrentCredentials,
  });
}

export function archiveTeamInbox(inboxId: string): void {
  teamInbox.set(teamInbox().filter((item) => item.id !== inboxId));
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    void archiveTeamInboxItem(creds, activeSpaceId() || "space-eng", inboxId, refreshCurrentCredentials).catch(
      () => undefined,
    );
  }
}

export async function switchActiveSpace(spaceId: string): Promise<void> {
  if (!spaceId || activeSpaceId() === spaceId) return;
  activeSpaceId.set(spaceId);
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    const [, inbox] = await Promise.all([
      loadSpaceDictionary(creds, spaceId).catch(() => undefined),
      fetchTeamInbox(creds, spaceId, refreshCurrentCredentials).catch(() => []),
      loadRealTeamDomain(creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
      loadRealTeamSpaceSettings(creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
    ]);
    teamInbox.set(inbox);
    if (inbox[0]) {
      await openIssue(inbox[0].issue_id);
    }
  }
}

export async function createNewTeamSpace(input: {
  name: string;
  slug?: string;
  issue_prefix?: string;
  description?: string;
}): Promise<{ ok: true; space: TeamSpaceItem } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "空间名称不能为空" };
  const slug = input.slug?.trim() ? deriveSpaceSlug(input.slug) : deriveSpaceSlug(name);
  const issue_prefix = normalizeSpacePrefix(input.issue_prefix ?? "", slug);
  const description = input.description?.trim() ?? "";

  const creds = credentials();
  const created =
    connectionMode() === "real" && creds
      ? await createTeamSpace(
          creds,
          { name, slug, issue_prefix, description },
          refreshCurrentCredentials,
        )
      : {
          id: `space-${slug}-${Date.now().toString(36)}`,
          name,
          slug,
          role: "owner",
          issue_prefix,
          description,
          pinned: false,
        };
  spaces.update((list) => [created, ...list.filter((s) => s.id !== created.id)]);
  await switchActiveSpace(created.id);
  return { ok: true, space: created };
}

export async function saveActiveSpaceGeneral(patch: {
  name: string;
  description?: string;
  issue_prefix?: string;
}): Promise<boolean> {
  const sp = activeSpace();
  const name = patch.name.trim();
  if (!sp || !name) return false;
  const issue_prefix = normalizeSpacePrefix(patch.issue_prefix ?? sp.issue_prefix, sp.slug);
  const description = patch.description?.trim() ?? "";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await updateTeamSpace(
      creds,
      sp.id,
      { name, description, issue_prefix },
      refreshCurrentCredentials,
    );
  }
  spaces.update((list) =>
    list.map((s) => (s.id === sp.id ? { ...s, name, description, issue_prefix } : s)),
  );
  return true;
}

export async function togglePinActiveSpace(): Promise<boolean> {
  const sp = activeSpace();
  if (!sp) return false;
  const nextPinned = !Boolean(sp.pinned);
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await pinTeamSpace(creds, sp.id, nextPinned, refreshCurrentCredentials);
  }
  spaces.update((list) => {
    const updated = list.map((s) => (s.id === sp.id ? { ...s, pinned: nextPinned } : s));
    return updated.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  });
  return nextPinned;
}

export async function generateActiveSpaceInviteLink(): Promise<string> {
  const sp = activeSpace();
  if (!sp) return "";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    const res = await createSpaceShareLink(creds, sp.id, "member", 168, refreshCurrentCredentials);
    spaceInviteUrl.set(res.url);
    return res.url;
  }
  const url = `https://demo.local/team/join/${sp.slug}-${Date.now().toString(36).slice(-4)}`;
  spaceInviteUrl.set(url);
  return url;
}

export async function createEmployeeInSpace(input: {
  name: string;
  engine: AgentEngine;
  model: string;
  description?: string;
  instructions?: string;
  access?: "private" | "space" | "members";
}): Promise<{ ok: true; employee: TeamEmployeeDetail } | { ok: false; error: string }> {
  const validation = validateEmployeeCreateInput(input);
  if (!validation.ok) return validation;
  const spId = activeSpaceId() || "space-eng";
  const creds = credentials();
  const created =
    connectionMode() === "real" && creds
      ? await createSpaceEmployee(creds, spId, input, refreshCurrentCredentials)
      : {
          id: `emp-${Date.now().toString(36)}`,
          name: deriveSpaceSlug(input.name),
          display_name: input.name.trim(),
          engine: input.engine,
          model: input.model.trim(),
          role: input.description?.trim() || "数字员工",
          status: "online" as const,
          description: input.description?.trim() ?? "",
          instructions: input.instructions?.trim() ?? "",
          effort: "medium",
          access: input.access ?? "space",
          archived_at: null,
        };
  spaceEmployees.update((list) => [created, ...list]);
  return { ok: true, employee: created };
}

export async function archiveEmployeeInSpace(employeeId: string): Promise<void> {
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await archiveEmployee(creds, employeeId, refreshCurrentCredentials);
  }
  spaceEmployees.update((list) =>
    list.map((e) =>
      e.id === employeeId ? { ...e, status: "archived", archived_at: new Date().toISOString() } : e,
    ),
  );
}

export async function restoreEmployeeInSpace(employeeId: string): Promise<void> {
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await restoreEmployee(creds, employeeId, refreshCurrentCredentials);
  }
  spaceEmployees.update((list) =>
    list.map((e) => (e.id === employeeId ? { ...e, status: "online", archived_at: null } : e)),
  );
}

export async function copyEmployeeInSpace(employeeId: string, targetSpaceId?: string): Promise<void> {
  const target = targetSpaceId || activeSpaceId() || "space-eng";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await copyEmployee(creds, employeeId, target, refreshCurrentCredentials);
  }
  const src = spaceEmployees().find((e) => e.id === employeeId);
  if (src && target === activeSpaceId()) {
    const clone: TeamEmployeeDetail = {
      ...src,
      id: `emp-${Date.now().toString(36)}`,
      display_name: `${src.display_name} (Copy)`,
      name: `${src.name}-copy`,
      status: "online",
      archived_at: null,
    };
    spaceEmployees.update((list) => [clone, ...list]);
  }
}
