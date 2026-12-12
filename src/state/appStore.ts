import { Storage, computed, signal } from "nsh";
import { BeatriceStore } from "beatrice-native";
import {
  closeAllLiveAgents,
  closeLiveAgent,
  dispatchRealAgentTurn,
  ensureServerCwd,
  interruptLiveAgent,
  resolveLiveApproval,
  rewindLiveAgentFiles,
  setLivePermissionMode,
  steerLiveAgent,
} from "../agent/agentManager";
import type { AgentEvent } from "../agent/types";
import { currentLocale, initI18n, setAppLocale, tr, type AppLocale } from "../i18n";
import { awbServerWorkdir, buildSshProjectWorkingDir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import { hasPendingConfirm } from "../components/ui/ConfirmDialog";
import {
  clearDisplayRefreshTimers,
  resolveActorName,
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
  resetTeamDomainState,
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
  hydrateTeamDevicePrefsForAccount,
  loadIssueP1DetailsAction,
  loadProjectResourceFilesAction,
  loadSavedViewsAction,
  loadSpaceSettingsP1Action,
  loadSpaceUsageOverviewAction,
  projectResourcesByProject,
  resetTeamP1State,
  seedDemoTeamP1State,
} from "./teamP1Store";
import {
  activeRunTranscript,
  chatUnreadBySpace,
  issueReactionsByIssue,
  loadAndAckFeedbackUpdatesAction,
  loadChatP2StateAction,
  loadIssueP2ExtrasAction,
  manageEmployeeP2Action,
  manageInboxP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  resetTeamP2State,
  seedDemoTeamP2State,
} from "./teamP2Store";
import {
  createTeamSseDispatcher,
  mergeRunMessagesBySeq,
  type TeamSseDispatcher,
} from "./teamSseDispatcher";
import { fetchChatUnreadSummary } from "../transport/teamP2Client";
import {
  customMcpServers,
  hydrateSettingsP1ForAccount,
  resetSettingsP1State,
} from "./settingsP1Store";
import {
  hydrateSessionTokenTotalsAction,
  refreshPersonalAndNodeUsageAction,
  refreshSubscriptionQuotasAction,
  resetP2NodeState,
  seedDemoP2NodeState,
} from "./p2NodeStore";
import { hydrateOrcaForAccount, resetOrcaState } from "./orcaStore";
import { hydrateSchedulerHost, resetSchedulerHostState } from "./schedulerHostStore";
import { clearAllWorkspaceTerminals } from "./terminalDockStore";
import { clearBrowserCommentDrafts } from "./browserCommentStore";
import { removeSshProjectRpc } from "../transport/nodeP2Client";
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
  execWorkspaceGitBatch,
  fetchInterruptedResumeCandidates,
  fetchWorkspaceGitStatus,
  importFilesIntoNewWorkspace,
  savepointCapture,
  savepointChangedPaths,
  savepointList,
  savepointMarker,
  savepointRestore,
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
import {
  applyLiveAgentTaskUpdate,
  clearExtrasForRealMode,
  learnSkillModalOpen,
  resetRightSidebarExtrasDemo,
} from "./rightSidebarExtrasStore";
import { mediaLightboxState } from "./lightboxStore";
import {
  applySessionTodoUpdate,
  branchTreeModalOpen,
  buildBatchedGitApplyCommands,
  clearPendingNativeFork,
  editingMessageDraft,
  editingMessageId,
  enqueueFollowUpMessage,
  errorRetryTextBySession,
  followUpBehavior,
  hydrateFollowUpBehaviorForAccount,
  markTurnChangesUndone,
  pendingAskBySession,
  pendingPlanBySession,
  popNextQueuedMessage,
  queuePausedBySession,
  queueSteerUncertainBySession,
  queuedMessagesBySession,
  recordSessionLineage,
  recordTurnChanges,
  recordUserMessageUuid,
  removeQueuedMessage,
  resetSoloInteractionState,
  rewindPreviewModal,
  sealSessionTodos,
  sessionLineageMap,
  setErrorRetryText,
  setPendingAsk,
  setPendingPlan,
  setQueuePaused,
  turnChangesByMessageId,
  updatePendingPlan,
  userUuidByMessageId,
} from "./soloInteractionStore";
import { hydrateTaskTags, resetTaskTagsState, seedDemoTaskTags } from "./taskTagsStore";
import {
  attachLocalFilesAction,
  captureSavepointAction,
  composerAttachments,
  createManagedWorktreeForSession,
  deleteSavepointAction,
  hydrateAutomationsForAccount,
  loadPersonalPrefsFromStorage,
  loadSavepointsAction,
  previewSavepointAction,
  refreshM3RealState,
  refreshWorktreeForWorkspace,
  resetM3AccountState,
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
  resetTeamSpaceSettingsState,
  seedDemoTeamSpaceSettings,
  spaceInviteUrl,
  spaceStatuses,
  validateEmployeeCreateInput,
} from "./teamSpaceSettingsStore";
import {
  loadIssueWaveCExtras,
  loadTeamTemplatesAction,
  resetTeamWaveCState,
  seedDemoTeamWaveC,
} from "./teamWaveCStore";
import {
  loadRealWaveDData,
  loadWaveDPrefsFromStorage,
  resetWaveDState,
  seedDemoWaveDState,
} from "./settingsWaveDStore";
import {
  accountNamespace,
  deletePersistedRealSession,
  hydrateMissingUiPreferences,
  hydrateRealAccountState,
  hydrateSshWorkspaces,
  persistRealAccountState,
  persistSshWorkspaces,
  persistWorkspaceRow,
  setActivePersistenceOwner,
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
  () =>
    settingsOpen() ||
    hasPendingConfirm() ||
    commandPaletteOpen() ||
    learnSkillModalOpen() ||
    branchTreeModalOpen() ||
    Boolean(rewindPreviewModal()?.open) ||
    Boolean(mediaLightboxState()),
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
  const mode = connectionMode();
  const creds = credentials();
  if (tab === "usage") {
    void loadUsageSummary();
    void refreshSubscriptionQuotasAction(mode, creds, false, refreshCurrentCredentials);
    void refreshPersonalAndNodeUsageAction(mode, creds, 30, refreshCurrentCredentials);
  } else if (tab === "account") {
    void manageSquadSkillTemplateSpaceP2Action(
      mode,
      creds,
      { kind: "profile-load" },
      refreshCurrentCredentials,
    ).catch(() => undefined);
  } else if (tab === "about") {
    void loadAndAckFeedbackUpdatesAction(mode, creds, undefined, refreshCurrentCredentials).catch(
      () => undefined,
    );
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

const EMPTY_REVIEW_EVIDENCE: ReviewEvidenceResult = {
  isGitRepo: false,
  dirty: false,
  branch: "",
  stagedFiles: [],
  unstagedFiles: [],
  untrackedFiles: [],
  stagedDiff: "",
  unstagedDiff: "",
};

// --- Right sidebar content signals ---
export const reviewEvidence = signal<ReviewEvidenceResult>({ ...EMPTY_REVIEW_EVIDENCE });
export const reviewDiffScope = signal<"unstaged" | "staged">("unstaged");
export const gitStatusFiles = signal<WorkspaceGitStatusFile[]>([]);
export const filesDirPath = signal("");
export const filesEntries = signal<WorkspaceFsEntry[]>([]);
export const selectedFilePath = signal("");
export const selectedFileContent = signal("");
export const webviewUrl = signal("https://nsh.dev");
export const webviewUrlDraft = signal("https://nsh.dev");
export const webviewLastMessage = signal<string | null>(null);

// --- Team state ---
export const spaces = signal<TeamSpaceItem[]>([]);
export const activeSpaceId = signal<string>("");
export const activeTeamNav = signal<TeamNavPage>("inbox");
export const teamNewIssueFocusNonce = signal(0);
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

/** Navigates to Team Issues and requests focus on the new-issue title input (skipped for read-only guests). */
export function triggerTeamNewIssue(): void {
  if (activeSpace()?.role === "guest") return;
  activeTeamNav.set("issues");
  teamNewIssueFocusNonce.set(teamNewIssueFocusNonce() + 1);
}

export const activeIssue = computed<TeamIssueDetail | null>(() => {
  const id = activeIssueId();
  return issuesById()[id] ?? null;
});

let stopTeamSse: (() => void) | null = null;
let sseDispatcher: TeamSseDispatcher | null = null;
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
  if (sseDispatcher) {
    sseDispatcher.dispose();
    sseDispatcher = null;
  }
  clearDisplayRefreshTimers();
  void closeAllLiveAgents();
}

export function resetAccountScopedStores(): void {
  setActivePersistenceOwner(null);
  resetSettingsP1State();
  resetOrcaState();
  resetTaskTagsState();
  resetSchedulerHostState();
  resetM3AccountState();
  resetWaveDState();
  resetSoloInteractionState();
  resetTeamDomainState();
  resetTeamSpaceSettingsState();
  resetTeamWaveCState();
  resetTeamP1State();
  resetTeamP2State();
  resetP2NodeState();
  clearExtrasForRealMode();
  clearAllWorkspaceTerminals();
  clearBrowserCommentDrafts();
  composerDraft.set("");
  sessions.set([]);
  activeSessionId.set("");
  messagesBySession.set({});
  workspaces.set([]);
  activeWorkspaceId.set("");
  sshHosts.set([]);
  quotaStatus.set(null);
  usageHistorySummary.set(null);
  interruptedCandidates.set([]);
  spaces.set([]);
  activeSpaceId.set("");
  teamInbox.set([]);
  activeIssueId.set("");
  issuesById.set({});
  teamError.set(null);
  reviewEvidence.set({ ...EMPTY_REVIEW_EVIDENCE });
  gitStatusFiles.set([]);
  filesDirPath.set("");
  filesEntries.set([]);
  selectedFilePath.set("");
  selectedFileContent.set("");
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
  const owner = accountNamespace(creds);
  persistRealAccountState(owner, getNativeStore(), sessions(), messagesBySession());
  persistSshWorkspaces(owner, workspaces());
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
  resetAccountScopedStores();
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
  resetAccountScopedStores();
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
  seedDemoTeamP1State();
  seedDemoTeamP2State();
  seedDemoP2NodeState();
  seedDemoTaskTags();
  seedDemoWaveDState();
  teamInbox.set([...DEMO_TEAM_INBOX]);
  issuesById.set({ ...DEMO_TEAM_ISSUES });
  activeIssueId.set(DEMO_TEAM_INBOX[0].issue_id);
  void loadIssueP1DetailsAction("demo", null, DEMO_TEAM_INBOX[0].issue_id);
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
  resetAccountScopedStores();
  const ownerNs = accountNamespace(creds);
  setActivePersistenceOwner(ownerNs);
  await Promise.all([
    hydrateSettingsP1ForAccount(ownerNs),
    hydrateOrcaForAccount(ownerNs),
    hydrateTaskTags(ownerNs),
    hydrateSchedulerHost(ownerNs),
    hydrateAutomationsForAccount(ownerNs),
    hydrateFollowUpBehaviorForAccount(ownerNs),
    hydrateTeamDevicePrefsForAccount(ownerNs),
  ]).catch(() => undefined);
  loadPersonalPrefsFromStorage(ownerNs);
  loadWaveDPrefsFromStorage(ownerNs);

  try {
    const [wsList, savedSshList, ccCap, cxCap, quota, hosts] = await Promise.all([
      listNodeWorkspaces(creds, refreshCurrentCredentials),
      hydrateSshWorkspaces(ownerNs),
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

    const baseList: SoloWorkspaceItem[] = wsList.length
      ? [...wsList]
      : [
          {
            id: "default",
            name: "default",
            kind: "awb" as const,
            rootUri: "awb://default",
            updatedAt: Date.now(),
          },
        ];
    const seenUris = new Set(baseList.map((w) => w.rootUri));
    for (const sshWs of savedSshList) {
      if (!seenUris.has(sshWs.rootUri)) {
        seenUris.add(sshWs.rootUri);
        baseList.push(sshWs);
      }
    }
    const activeList = baseList;
    workspaces.set(activeList);
    const nativeStore = getNativeStore();
    for (const ws of activeList) {
      persistWorkspaceRow(nativeStore, ws);
    }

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
    clearExtrasForRealMode();
    nodeConnectionState.set("connected");
    const boundIds = sessions()
      .map((s) => s.serverSessionId)
      .filter((id): id is string => Boolean(id));
    if (boundIds.length > 0) {
      void hydrateSessionTokenTotalsAction("real", creds, boundIds, refreshCurrentCredentials);
    }

    const curWs = activeWorkspace() ?? activeList[0];
    const curSess = activeSession();
    void navigateFilesDir("");
    void refreshReviewEvidence();
    void refreshM3RealState(creds, curWs.rootUri, refreshCurrentCredentials);
    if (curSess) {
      void loadSavepointsAction(
        "real",
        creds,
        curWs.rootUri,
        curSess.serverSessionId || curSess.id,
        refreshCurrentCredentials,
      );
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
      if (loadedSpaces[0].role === "guest") {
        void manageSquadSkillTemplateSpaceP2Action(
          "real",
          creds,
          { kind: "guest-portal-load", spaceId: spId },
          refreshCurrentCredentials,
        ).catch(() => undefined);
      } else {
        const [, inbox] = await Promise.all([
          loadSpaceDictionary(creds, spId).catch(() => undefined),
          fetchTeamInbox(creds, spId, refreshCurrentCredentials),
          loadRealTeamDomain(creds, spId, refreshCurrentCredentials).catch(() => undefined),
          loadRealTeamSpaceSettings(creds, spId, refreshCurrentCredentials).catch(() => undefined),
          loadSavedViewsAction("real", creds, spId, refreshCurrentCredentials).catch(() => undefined),
          loadSpaceSettingsP1Action("real", creds, spId, refreshCurrentCredentials).catch(() => undefined),
          loadSpaceUsageOverviewAction("real", creds, spId, 30, refreshCurrentCredentials).catch(() => undefined),
          loadTeamTemplatesAction("real", creds, refreshCurrentCredentials).catch(() => undefined),
          loadRealWaveDData(creds, spId, refreshCurrentCredentials).catch(() => undefined),
        ]);
        teamInbox.set(inbox);
        if (inbox[0]) {
          await openIssue(inbox[0].issue_id);
        }
      }
    } else {
      void loadRealWaveDData(creds, undefined, refreshCurrentCredentials).catch(() => undefined);
    }
    sseState.set("closed");
    sseDispatcher = createTeamSseDispatcher({
      getActiveSpaceId: () => activeSpaceId(),
      getActiveIssueId: () => activeIssueId(),
      getActiveChatId: () => activeChatId(),
      getActiveRunId: () => activeRunTranscript()?.runId ?? null,
      isActiveSpaceGuest: () => activeSpace()?.role === "guest",
      appendRunMessages: (runId, batch) => {
        const cur = activeRunTranscript();
        if (!cur || cur.runId !== runId) return;
        activeRunTranscript.set({
          ...cur,
          messages: mergeRunMessagesBySeq(cur.messages, batch),
        });
      },
      setSseConnectionState: (state) => sseState.set(state),
      onSessionRevoked: () => {
        void refreshCurrentCredentials().catch(() => undefined);
      },
      refreshQuotaAndSubscriptions: () => {
        const cur = credentials();
        if (!cur) return;
        void fetchQuotaStatus(cur, refreshCurrentCredentials)
          .then((q) => quotaStatus.set(q))
          .catch(() => undefined);
        void refreshSubscriptionQuotasAction("real", cur, false, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshPersonalUsage: () => {
        const cur = credentials();
        if (!cur) return;
        void refreshPersonalAndNodeUsageAction("real", cur, 30, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshNodeUsage: () => {
        const cur = credentials();
        if (!cur) return;
        void refreshPersonalAndNodeUsageAction("real", cur, 30, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshFeedbackUpdates: () => {
        const cur = credentials();
        if (!cur) return;
        void loadAndAckFeedbackUpdatesAction("real", cur, undefined, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshModelCatalog: () => {
        const cur = credentials();
        if (!cur) return;
        void Promise.all([
          fetchAgentCapabilities(cur, "claude-code", refreshCurrentCredentials).catch(
            () => capabilitiesByEngine()["claude-code"],
          ),
          fetchAgentCapabilities(cur, "codex", refreshCurrentCredentials).catch(
            () => capabilitiesByEngine().codex,
          ),
        ]).then(([ccCap, cxCap]) => {
          capabilitiesByEngine.set({ "claude-code": ccCap, codex: cxCap });
        });
      },
      refreshSpaces: () => {
        const cur = credentials();
        if (!cur) return;
        void fetchTeamSpaces(cur, refreshCurrentCredentials)
          .then((list) => {
            spaces.set(list);
            if (activeSpaceId() && !list.some((s) => s.id === activeSpaceId())) {
              const fallback = list[0];
              if (fallback) void switchActiveSpace(fallback.id);
              else activeSpaceId.set("");
            }
          })
          .catch(() => undefined);
      },
      refreshCatalog: (spId) => {
        const cur = credentials();
        if (cur && spId) void loadSpaceDictionary(cur, spId).catch(() => undefined);
      },
      refreshInbox: (spId) => {
        const cur = credentials();
        if (!cur || !spId) return;
        void fetchTeamInbox(cur, spId, refreshCurrentCredentials)
          .then((items) => teamInbox.set(items))
          .catch(() => undefined);
      },
      refreshInboxUnreadSummary: () => {
        const cur = credentials();
        if (!cur) return;
        void manageInboxP2Action("real", cur, { kind: "refresh-summary" }, refreshCurrentCredentials).catch(
          () => undefined,
        );
      },
      refreshChatUnreadSummary: () => {
        const cur = credentials();
        if (!cur) return;
        void fetchChatUnreadSummary(cur, refreshCurrentCredentials)
          .then((summary) => chatUnreadBySpace.set(summary))
          .catch(() => undefined);
      },
      refreshTeamDomain: (spId) => {
        const cur = credentials();
        if (cur && spId) void loadRealTeamDomain(cur, spId, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshSpaceSettings: (spId) => {
        const cur = credentials();
        if (!cur || !spId) return;
        void loadRealTeamSpaceSettings(cur, spId, refreshCurrentCredentials).catch(() => undefined);
        void loadSpaceSettingsP1Action("real", cur, spId, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshSavedViews: (spId) => {
        const cur = credentials();
        if (cur && spId) void loadSavedViewsAction("real", cur, spId, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshUsageOverview: (spId) => {
        const cur = credentials();
        if (cur && spId) {
          void loadSpaceUsageOverviewAction("real", cur, spId, 30, refreshCurrentCredentials).catch(() => undefined);
        }
      },
      refreshTemplates: (spId) => {
        const cur = credentials();
        if (!cur) return;
        void loadTeamTemplatesAction("real", cur, refreshCurrentCredentials).catch(() => undefined);
        if (spId) {
          void manageSquadSkillTemplateSpaceP2Action(
            "real",
            cur,
            { kind: "template-installs", spaceId: spId },
            refreshCurrentCredentials,
          ).catch(() => undefined);
        }
      },
      refreshShareLinks: (spId) => {
        const cur = credentials();
        if (!cur || !spId) return;
        void manageSquadSkillTemplateSpaceP2Action(
          "real",
          cur,
          { kind: "share-links-load", spaceId: spId },
          refreshCurrentCredentials,
        ).catch(() => undefined);
      },
      refreshIssueDetail: (issueId) => {
        if (issueId) void openIssue(issueId);
      },
      refreshIssueRuns: (issueId) => {
        const cur = credentials();
        if (cur && issueId) void loadIssueRunsAction("real", cur, issueId, refreshCurrentCredentials).catch(() => undefined);
      },
      refreshChat: (spId, chatId, includeP2) => {
        const cur = credentials();
        if (!cur || !chatId) return;
        void refreshActiveChatMessages(cur, chatId, refreshCurrentCredentials);
        if (includeP2 && spId) {
          void loadChatP2StateAction("real", cur, spId, chatId, refreshCurrentCredentials).catch(() => undefined);
        }
      },
      refreshProjectResourceFiles: (resId) => {
        const cur = credentials();
        if (!cur || !resId) return;
        const allRes = Object.values(projectResourcesByProject()).flat();
        const match = allRes.find((r) => r.id === resId);
        if (match) {
          void loadProjectResourceFilesAction("real", cur, match, "", refreshCurrentCredentials).catch(() => undefined);
        }
      },
      refreshEmployeeRevisions: (empId) => {
        const cur = credentials();
        if (!cur || !empId) return;
        void manageEmployeeP2Action("real", cur, { kind: "detail", employeeId: empId }, refreshCurrentCredentials).catch(
          () => undefined,
        );
      },
      refreshGuestPortal: (spId) => {
        const cur = credentials();
        if (!cur || !spId) return;
        void manageSquadSkillTemplateSpaceP2Action(
          "real",
          cur,
          { kind: "guest-portal-load", spaceId: spId },
          refreshCurrentCredentials,
        ).catch(() => undefined);
      },
    });
    const dispatcher = sseDispatcher;
    stopTeamSse = startTeamEventStream(
      () => credentials(),
      refreshCurrentCredentials,
      (frame) => dispatcher.handle(frame),
    );
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function signOut(): Promise<void> {
  const cur = credentials();
  const mode = connectionMode();
  clearTimers();
  resetAccountScopedStores();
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
    void loadSavepointsAction(
      connectionMode(),
      credentials(),
      ws.rootUri,
      sess.serverSessionId || sess.id,
      refreshCurrentCredentials,
    );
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
    void loadSavepointsAction(
      connectionMode(),
      credentials(),
      ws.rootUri,
      target.serverSessionId || target.id,
      refreshCurrentCredentials,
    );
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
  syncRealPersistence();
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
  const targetUri = awbServerWorkdir(ws.rootUri);
  if (connectionMode() === "real" && credentials() && ws.kind === "ssh") {
    await ensureServerCwd(credentials()!, ws.rootUri, "", refreshCurrentCredentials).catch(() => undefined);
  }
  await attachLocalFilesAction(connectionMode(), credentials(), targetUri, refreshCurrentCredentials);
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
  await captureSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.serverSessionId || sess.id,
    label,
    refreshCurrentCredentials,
  );
}

export async function previewActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await previewSavepointAction(connectionMode(), credentials(), ws.rootUri, commit, refreshCurrentCredentials);
}

export async function deleteWorkspaceAction(workspaceId: string): Promise<void> {
  const target = workspaces().find((w) => w.id === workspaceId);
  if (!target) return;
  if (connectionMode() === "real" && credentials()) {
    if (target.kind === "awb") {
      await deleteNodeWorkspace(credentials()!, target.name, refreshCurrentCredentials);
    } else if (target.kind === "ssh") {
      const parsed = parseSshProjectWorkingDir(target.rootUri);
      if (parsed) {
        await removeSshProjectRpc(credentials()!, parsed.host, parsed.dir, refreshCurrentCredentials).catch(
          () => undefined,
        );
      }
    }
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
  syncRealPersistence();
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
    sess.serverSessionId || sess.id,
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
  await restoreSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.serverSessionId || sess.id,
    commit,
    refreshCurrentCredentials,
  );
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
  if (!sess || sess.engine === engine) return;
  const model =
    capabilitiesByEngine()[engine]?.defaultModel ??
    (engine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6");
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id
        ? { ...item, engine, model, resumeId: undefined, updatedAt: Date.now() }
        : item,
    ),
  );
  syncRealPersistence();
  void closeLiveAgent(sess.id);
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

let lastUserMessageIdBySession: Record<string, string> = {};
let lastSentPromptBySession: Record<string, string> = {};
let agentTaskUpdateListener: ((sessionId: string, ev: Extract<AgentEvent, { type: "agent_task_update" }>["update"]) => void) | null = null;

/** Registers a listener invoked whenever Claude/Codex emits live `agent_task_update` frames. */
export function registerAgentTaskUpdateListener(
  fn: ((sessionId: string, update: Extract<AgentEvent, { type: "agent_task_update" }>["update"]) => void) | null,
): void {
  agentTaskUpdateListener = fn;
}

export function stopStreaming(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
  const sess = activeSession();
  if (sess) {
    // Beatrice reference contract: Stop with queued items pauses queue rather than dropping items.
    if ((queuedMessagesBySession()[sess.id]?.length ?? 0) > 0) {
      setQueuePaused(sess.id, true);
    }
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

function drainNextQueuedTurn(sessionId: string): void {
  if (isStreaming() || activeSessionId() !== sessionId) return;
  const next = popNextQueuedMessage(sessionId);
  if (!next) return;
  void sendSoloMessage(next.text);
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
  } else if (ev.type === "todo_update") {
    applySessionTodoUpdate(sessionId, ev.items, ev.source, ev.clear);
  } else if (ev.type === "turn_diff_update") {
    recordTurnChanges(assistantId, ev.diff, ev.files);
  } else if (ev.type === "agent_task_update") {
    applyLiveAgentTaskUpdate(ev.update);
    agentTaskUpdateListener?.(sessionId, ev.update);
  } else if (ev.type === "user_uuid") {
    const uid = lastUserMessageIdBySession[sessionId];
    if (uid) recordUserMessageUuid(uid, ev.uuid);
  } else if (ev.type === "approval_request") {
    if (ev.kind === "ask_user_question" && ev.questions?.length) {
      setPendingAsk(sessionId, {
        requestId: ev.requestId,
        sessionId,
        questions: ev.questions,
        currentIndex: 0,
        answers: {},
        customDrafts: {},
        viewerState: "expanded",
      });
      return;
    }
    if (ev.kind === "plan_review") {
      const sess = sessions().find((s) => s.id === sessionId);
      const prevMode = sess?.permissionMode === "plan" ? "acceptEdits" : (sess?.permissionMode ?? "default");
      const planText = ev.plan || ev.commandOrPath || "# Execution Plan\n\n(No plan details returned)";
      setPendingPlan(sessionId, {
        requestId: ev.requestId,
        sessionId,
        plan: planText,
        editedPlan: planText,
        planFilePath: ev.planFilePath,
        viewerState: "expanded",
        lastExpandedState: "expanded",
        feedbackDraft: "",
        previousPermissionMode: prevMode,
        status: "pending",
      });
      return;
    }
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
    setErrorRetryText(sessionId, undefined);
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      streaming: false,
      ...(ev.usage ? { usage: ev.usage } : {}),
    }));
    isStreaming.set(false);
    syncRealPersistence();
    void refreshReviewEvidence();
    setTimeout(() => drainNextQueuedTurn(sessionId), 0);
  } else if (ev.type === "quota_exceeded" || ev.type === "error") {
    const failedPrompt = lastSentPromptBySession[sessionId];
    if (failedPrompt) setErrorRetryText(sessionId, failedPrompt);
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

export async function steerActiveTurn(text: string): Promise<boolean> {
  const clean = text.trim();
  const sess = activeSession();
  if (!clean || !sess) return false;
  if (connectionMode() === "real") {
    try {
      await steerLiveAgent(sess.id, clean);
      appendMessage(sess.id, {
        id: `msg-u-steer-${Date.now()}`,
        sessionId: sess.id,
        role: "user",
        content: `[Steer] ${clean}`,
        createdAt: Date.now(),
      });
      syncRealPersistence();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("STEER_UNCERTAIN")) {
        // Unretractable Codex turn/steer timeout: pause queue instead of double-delivering.
        queueSteerUncertainBySession.set({ ...queueSteerUncertainBySession(), [sess.id]: true });
        setQueuePaused(sess.id, true);
        return false;
      }
      if (/No active .* turn to steer/i.test(msg)) {
        // Turn already finished — fall back to regular turn send
        void sendSoloMessage(clean);
        return true;
      }
      throw err;
    }
  }
  // Demo mode: inject mid-turn steered note without interrupting stream
  appendMessage(sess.id, {
    id: `msg-u-steer-${Date.now()}`,
    sessionId: sess.id,
    role: "user",
    content: `[Steer] ${clean}`,
    createdAt: Date.now(),
  });
  return true;
}

export async function steerQueuedMessageAction(sessionId: string, itemId: string): Promise<void> {
  const item = (queuedMessagesBySession()[sessionId] ?? []).find((q) => q.id === itemId);
  if (!item) return;
  removeQueuedMessage(sessionId, itemId);
  const ok = await steerActiveTurn(item.text);
  if (!ok) {
    // Re-queue at front if steer was uncertain
    const rest = queuedMessagesBySession()[sessionId] ?? [];
    queuedMessagesBySession.set({
      ...queuedMessagesBySession(),
      [sessionId]: [item, ...rest],
    });
  }
}

export function resumeQueuedDrain(sessionId: string): void {
  setQueuePaused(sessionId, false);
  drainNextQueuedTurn(sessionId);
}

export async function sendSoloMessage(overrideText?: string): Promise<void> {
  const rawText = (overrideText ?? composerDraft()).trim();
  let sess = activeSession();
  const ws = activeWorkspace();
  if (!rawText || !sess || !ws) return;

  // Mid-turn follow-up handling: Queue vs Steer while active turn is streaming
  if (isStreaming()) {
    composerDraft.set("");
    if (followUpBehavior() === "steer") {
      await steerActiveTurn(rawText);
    } else {
      enqueueFollowUpMessage(sess.id, rawText, { kind: "user" });
    }
    return;
  }

  // Client-side slash command interception before dispatching raw text to the model.
  if (rawText === "/clear") {
    composerDraft.set("");
    messagesBySession.set({ ...messagesBySession(), [sess.id]: [] });
    sealSessionTodos(sess.id);
    setPendingAsk(sess.id, undefined);
    setPendingPlan(sess.id, undefined);
    syncRealPersistence();
    return;
  }
  if (rawText === "/ask" && connectionMode() === "demo") {
    composerDraft.set("");
    setPendingAsk(sess.id, {
      requestId: `ask-demo-${Date.now()}`,
      sessionId: sess.id,
      questions: [
        {
          id: "scope",
          header: "Scope",
          question: "Which target should this migration batch prioritize?",
          options: [
            { label: "Solo & Right Sidebar", description: "Interactive cards, diff staging, multi-tab terminal" },
            { label: "Team & Settings", description: "Timeline, saved views, project cloud files, keybinding recorder" },
            { label: "Other", description: "Model-emitted Other should be deduplicated automatically" },
          ],
          multiSelect: false,
        },
        {
          id: "checks",
          header: "Verification",
          question: "Select required verification gates (multi-select):",
          options: [
            { label: "Wire contract tests", description: "Verify outgoing REST/RPC/WS payloads" },
            { label: "Cold-restart hydration", description: "Verify per-account SQLite/Storage reload" },
            { label: "Headless browser QA", description: "Verify zero console errors and layout integrity" },
          ],
          multiSelect: true,
        },
      ],
      currentIndex: 0,
      answers: {},
      customDrafts: {},
      viewerState: "expanded",
      isDemo: true,
    });
    return;
  }
  if (rawText === "/todos" && connectionMode() === "demo") {
    composerDraft.set("");
    applySessionTodoUpdate(
      sess.id,
      [
        { id: "t1", content: "Inspect reference wire contracts in beatrice/client", status: "completed" },
        { id: "t2", content: "Implement P1 Solo interactive cards & steering queue", status: "in_progress", activeForm: "Implementing P1 Solo cards" },
        { id: "t3", content: "Run parity-audit --strict-guards & 31+ nsh tests", status: "pending" },
      ],
      "todo_write",
    );
    return;
  }
  if (rawText === "/plan" || rawText.startsWith("/plan ")) {
    const rest = rawText.slice(5).trim();
    const prevMode = sess.permissionMode === "plan" ? "acceptEdits" : sess.permissionMode;
    setSessionPermissionMode("plan");
    if (!rest) {
      composerDraft.set("");
      if (connectionMode() === "demo") {
        const demoPlan = `# Implementation Plan\n\n## 1. Protocol Alignment\n- Align Claude \`approval/request\` & Codex \`item/tool/requestUserInput\`\n- Support mid-turn \`query/send\` & \`turn/steer\` without interrupt\n\n## 2. UI Verification\n- Verify 4-state Plan Viewer (\`expanded\`, \`half\`, \`minimized\`, \`edit\`)\n- Confirm permission mode restoration before approval\n\n### Risks & Mitigations\n- Always call \`query/setPermissionMode\` before replying \`allow\` to \`plan_review\`.`;
        setPendingPlan(sess.id, {
          requestId: `plan-demo-${Date.now()}`,
          sessionId: sess.id,
          plan: demoPlan,
          editedPlan: demoPlan,
          planFilePath: "docs/plan-p1.md",
          viewerState: "expanded",
          lastExpandedState: "expanded",
          feedbackDraft: "",
          previousPermissionMode: prevMode,
          status: "pending",
          isDemo: true,
        });
      } else {
        appendMessage(sess.id, {
          id: `msg-sys-${Date.now()}`,
          sessionId: sess.id,
          role: "assistant",
          content: "已切换至 Plan 计划模式（仅规划与审查，写入前会请求确认）。",
          createdAt: Date.now(),
        });
      }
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
  lastSentPromptBySession[sess.id] = outgoingText;
  setErrorRetryText(sess.id, undefined);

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
  const userMsgId = `msg-u-${Date.now()}`;
  lastUserMessageIdBySession[sess.id] = userMsgId;
  appendMessage(sess.id, {
    id: userMsgId,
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
    const lineage = sessionLineageMap()[sess.id];
    const forkSession = Boolean(lineage?.pendingNativeFork && lineage.forkedFromResumeId);
    const effectiveSession = forkSession
      ? { ...sess, resumeId: lineage!.forkedFromResumeId ?? sess.resumeId }
      : sess;
    if (forkSession) clearPendingNativeFork(sess.id);

    const effectiveRootUri =
      sess.worktreePath && ws.kind === "awb"
        ? `${ws.rootUri.replace(/\/+$/, "")}/${sess.worktreePath.replace(/^\/+/, "")}`
        : ws.rootUri;

    try {
      await dispatchRealAgentTurn({
        creds,
        session: effectiveSession,
        workspaceRootUri: effectiveRootUri,
        catalogIds,
        text: outgoingText,
        userSystemPrompt: userSystemPrompt(),
        customMcpServers: customMcpServers(),
        forkSession,
        resumeSessionAt: lineage?.forkedAtTurnId ?? null,
        refreshToken: refreshCurrentCredentials,
        onConnectionState: (st) => nodeConnectionState.set(st),
        onSessionBound: (patch) => {
          sessions.set(
            sessions().map((item) =>
              item.id === sess.id
                ? {
                    ...item,
                    serverSessionId: patch.serverSessionId,
                    resumeId: patch.resumeId,
                    ...(patch.model ? { model: patch.model } : {}),
                  }
                : item,
            ),
          );
          syncRealPersistence();
        },
        onEvent: (ev) => applyRealAgentEvent(sess.id, assistantId, ev),
      });
    } catch (err) {
      setErrorRetryText(sess.id, outgoingText);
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
      recordTurnChanges(
        assistantId,
        `diff --git a/src/state/appStore.ts b/src/state/appStore.ts\n--- a/src/state/appStore.ts\n+++ b/src/state/appStore.ts\n@@ -1,2 +1,3 @@\n // updated turn\n+export const verified = true;\n`,
      );
      setTimeout(() => drainNextQueuedTurn(sess.id), 0);
    }
  }, 24);
}

// ---------------------------------------------------------------------------
// P1-Wave 1 Interactive Solo Actions: AskUserQuestion, Plan Review, Fork, Edit, Retry, Rewind, Turn Undo
// ---------------------------------------------------------------------------

export async function submitPendingAskWizard(sessionId: string): Promise<void> {
  const state = pendingAskBySession()[sessionId];
  if (!state) return;
  const answers = { ...state.answers };
  setPendingAsk(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      answers,
    });
    return;
  }
  const summary = Object.entries(answers)
    .map(([k, v]) => `- **${k}**: ${v || "(skipped)"}`)
    .join("\n");
  appendMessage(sessionId, {
    id: `msg-ask-ans-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `已提交问答向导答复：\n${summary || "- (全部跳过)"}`,
    createdAt: Date.now(),
  });
}

export async function skipPendingAskWizard(sessionId: string): Promise<void> {
  const state = pendingAskBySession()[sessionId];
  if (!state) return;
  setPendingAsk(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      answers: {},
    });
    return;
  }
  appendMessage(sessionId, {
    id: `msg-ask-skip-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: "已跳过本次问答向导。",
    createdAt: Date.now(),
  });
}

export async function approvePendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  const edited = state.editedPlan;
  const restoreMode = state.previousPermissionMode;
  const applyLocalRestoreMode = () => {
    sessions.set(
      sessions().map((item) =>
        item.id === sessionId ? { ...item, permissionMode: restoreMode, updatedAt: Date.now() } : item,
      ),
    );
    syncRealPersistence();
  };
  updatePendingPlan(sessionId, (p) => ({ ...p, status: "approved", viewerState: "minimized" }));
  if (connectionMode() === "real" && !state.isDemo) {
    const sess = sessions().find((s) => s.id === sessionId);
    if (sess?.engine === "codex") {
      applyLocalRestoreMode();
      setPendingPlan(sessionId, undefined);
      const changed = edited.trim() !== state.plan.trim();
      await sendSoloMessage(
        changed
          ? `Implement the plan.\n\nRevised plan:\n${edited}`
          : "Implement the plan.",
      );
      return;
    }
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      editedPlan: edited,
      restorePermissionMode: restoreMode,
    });
    applyLocalRestoreMode();
    setPendingPlan(sessionId, undefined);
    return;
  }
  applyLocalRestoreMode();
  setPendingPlan(sessionId, undefined);
  appendMessage(sessionId, {
    id: `msg-plan-ok-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `计划已批准并恢复权限模式为 \`${restoreMode}\`，开始按计划执行。`,
    createdAt: Date.now(),
  });
}

export async function revisePendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  const feedback = state.feedbackDraft.trim();
  if (!feedback) return;
  updatePendingPlan(sessionId, (p) => ({ ...p, status: "revised", feedbackDraft: "" }));
  if (connectionMode() === "real" && !state.isDemo) {
    const sess = sessions().find((s) => s.id === sessionId);
    if (sess?.engine === "codex") {
      setPendingPlan(sessionId, undefined);
      await sendSoloMessage(feedback);
      return;
    }
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "deny",
      reason: feedback,
    });
    setPendingPlan(sessionId, undefined);
    return;
  }
  setPendingPlan(sessionId, undefined);
  appendMessage(sessionId, {
    id: `msg-plan-rev-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `已提交计划修改意见：${feedback}`,
    createdAt: Date.now(),
  });
}

export async function cancelPendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  setPendingPlan(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "deny",
      dismissed: true,
      reason: "Plan review dismissed by user",
    });
    return;
  }
  appendMessage(sessionId, {
    id: `msg-plan-cancel-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: "已取消本次计划审查。",
    createdAt: Date.now(),
  });
}

/** Forks a Solo session at a user or assistant message matching Beatrice useForkAtMessage.ts boundary rules. */
export function forkSessionAtMessage(sessionId: string, messageId: string): SoloSessionItem | null {
  const source = sessions().find((s) => s.id === sessionId);
  if (!source) return null;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return null;
  const target = list[idx];

  // User message: copy strictly BEFORE target and pre-fill target text into composer draft.
  // Assistant message: copy THROUGH target (end of assistant turn).
  const copied = (target.role === "user" ? list.slice(0, idx) : list.slice(0, idx + 1)).map(
    (m, i) => ({
      ...m,
      id: `msg-fork-${Date.now()}-${i}`,
      streaming: false,
    }),
  );

  const newId = `sess-fork-${Date.now()}`;
  const cleanTitle = source.title.startsWith("[Fork]") ? source.title : `[Fork] ${source.title}`;
  const forked: SoloSessionItem = {
    ...source,
    id: newId,
    title: cleanTitle,
    pinned: false,
    archived: false,
    serverSessionId: null,
    resumeId: null,
    updatedAt: Date.now(),
  };

  sessions.set([forked, ...sessions()]);
  messagesBySession.set({
    ...messagesBySession(),
    [newId]: copied.map((m) => ({ ...m, sessionId: newId })),
  });
  recordSessionLineage(newId, {
    parentSessionId: source.id,
    forkedAtMessageId: messageId,
    forkedFromResumeId: source.resumeId ?? null,
    pendingNativeFork: Boolean(source.resumeId),
  });
  activeSessionId.set(newId);
  if (target.role === "user") {
    composerDraft.set(target.content);
  }
  syncRealPersistence();
  return forked;
}

export async function editLastUserMessageAndResend(
  sessionId: string,
  messageId: string,
  newText: string,
  allowFileRestore = false,
): Promise<void> {
  const clean = newText.trim();
  if (!clean) return;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId && m.role === "user");
  if (idx < 0) return;

  if (isStreaming()) {
    stopStreaming();
  }
  editingMessageId.set(null);
  editingMessageDraft.set("");

  if (allowFileRestore) {
    await executeRewind(sessionId, messageId, true);
  } else {
    messagesBySession.set({
      ...messagesBySession(),
      [sessionId]: list.slice(0, idx),
    });
    syncRealPersistence();
  }

  try {
    await sendSoloMessage(clean);
  } catch {
    composerDraft.set(clean);
  }
}

export async function retryLastFailedTurn(sessionId: string): Promise<void> {
  const prompt = errorRetryTextBySession()[sessionId];
  if (!prompt) return;
  setErrorRetryText(sessionId, undefined);
  await sendSoloMessage(prompt);
}

export async function openRewindPreview(sessionId: string, messageId: string): Promise<void> {
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!sess || !ws) return;

  const isSsh = Boolean(parseSshProjectWorkingDir(ws.rootUri));
  const userUuid = userUuidByMessageId()[messageId];

  rewindPreviewModal.set({
    open: true,
    sessionId,
    messageId,
    status: "loading",
    files: [],
    insertions: 0,
    deletions: 0,
    conversationOnly: isSsh,
    userUuid,
    allowFileRestore: !isSsh,
  });

  if (isSsh) {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "empty",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      allowFileRestore: false,
    });
    return;
  }

  if (connectionMode() === "demo") {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "default",
      files: ["src/state/appStore.ts", "src/features/solo/SoloMessageStream.tsx"],
      insertions: 14,
      deletions: 3,
      conversationOnly: false,
      allowFileRestore: true,
    });
    return;
  }

  const creds = credentials();
  if (!creds) return;

  try {
    if (sess.engine === "claude-code" && userUuid) {
      const res = await rewindLiveAgentFiles(sessionId, userUuid, true);
      rewindPreviewModal.set({
        open: true,
        sessionId,
        messageId,
        status: res.canRewind && (res.filesChanged?.length ?? 0) > 0 ? "default" : "empty",
        files: res.filesChanged ?? [],
        insertions: res.insertions ?? 0,
        deletions: res.deletions ?? 0,
        conversationOnly: !res.canRewind,
        error: res.error,
        userUuid,
        allowFileRestore: res.canRewind,
      });
      return;
    }

    if (sess.serverSessionId) {
      const entries = await savepointList(creds, ws.rootUri, sess.serverSessionId, refreshCurrentCredentials);
      const baseline = entries[0]?.commit;
      if (baseline) {
        const diff = await savepointChangedPaths(
          creds,
          ws.rootUri,
          baseline,
          refreshCurrentCredentials,
        );
        rewindPreviewModal.set({
          open: true,
          sessionId,
          messageId,
          status: diff.paths.length > 0 ? "default" : "empty",
          files: diff.paths,
          insertions: diff.insertions,
          deletions: diff.deletions,
          conversationOnly: false,
          baselineCommit: baseline,
          allowFileRestore: true,
        });
        return;
      }
    }

    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "empty",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      allowFileRestore: false,
    });
  } catch (err) {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "error",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      error: err instanceof Error ? err.message : String(err),
      allowFileRestore: false,
    });
  }
}

async function executeRewind(
  sessionId: string,
  messageId: string,
  allowFileRestore: boolean,
  baselineCommit?: string,
  userUuid?: string,
): Promise<void> {
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!sess || !ws) return;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return;

  if (isStreaming()) stopStreaming();

  const isSsh = Boolean(parseSshProjectWorkingDir(ws.rootUri));
  if (connectionMode() === "real" && allowFileRestore && !isSsh) {
    const creds = credentials();
    if (sess.engine === "claude-code" && userUuid) {
      await rewindLiveAgentFiles(sessionId, userUuid, false);
      await closeLiveAgent(sessionId);
    } else if (creds && sess.serverSessionId && baselineCommit) {
      await savepointCapture(creds, ws.rootUri, sess.serverSessionId, "pre-rollback", refreshCurrentCredentials).catch(
        () => undefined,
      );
      await savepointRestore(creds, ws.rootUri, sess.serverSessionId, baselineCommit, refreshCurrentCredentials);
      await savepointMarker(creds, ws.rootUri, sess.serverSessionId, "rollback", "rewind", refreshCurrentCredentials).catch(
        () => undefined,
      );
      await closeLiveAgent(sessionId);
    }
  }

  messagesBySession.set({
    ...messagesBySession(),
    [sessionId]: list.slice(0, idx),
  });
  syncRealPersistence();
  void refreshReviewEvidence();
}

export async function commitRewindAction(): Promise<void> {
  const modal = rewindPreviewModal();
  if (!modal) return;
  rewindPreviewModal.set(null);
  await executeRewind(
    modal.sessionId,
    modal.messageId,
    modal.allowFileRestore && !modal.conversationOnly,
    modal.baselineCommit,
    modal.userUuid,
  );
}

export async function undoOrReapplyTurnChanges(
  sessionId: string,
  messageId: string,
  reverse: boolean,
): Promise<{ ok: boolean; message: string }> {
  const record = turnChangesByMessageId()[messageId];
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!record || !ws) return { ok: false, message: "No turn changes found" };
  if (parseSshProjectWorkingDir(ws.rootUri)) {
    return { ok: false, message: "SSH workspaces do not support git_exec patch apply" };
  }
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds || !record.diff.trim()) {
      return { ok: false, message: "No patch available for git apply" };
    }
    try {
      const results = await execWorkspaceGitBatch(
        creds,
        ws.rootUri,
        buildBatchedGitApplyCommands(record.diff, reverse),
        refreshCurrentCredentials,
      );
      const failed = results.find((r) => r.exitCode !== 0);
      if (failed) {
        return { ok: false, message: failed.stderr || `git apply exited ${failed.exitCode}` };
      }
      markTurnChangesUndone(messageId, reverse);
      void refreshReviewEvidence();
      return { ok: true, message: reverse ? tr("solo.turnChanges.undone") : tr("solo.turnChanges.reapplied") };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }
  markTurnChangesUndone(messageId, reverse);
  return { ok: true, message: reverse ? tr("solo.turnChanges.undone") : tr("solo.turnChanges.reapplied") };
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

function resolveTargetSpaceId(): string | null {
  const sp = activeSpaceId();
  if (sp) return sp;
  return connectionMode() === "demo" ? "space-eng" : null;
}

export async function openIssue(issueId: string): Promise<void> {
  activeIssueId.set(issueId);
  const unreadInbox = teamInbox().find((item) => item.issue_id === issueId && item.unread);
  teamInbox.set(teamInbox().map((item) => (item.issue_id === issueId ? { ...item, unread: false } : item)));
  if (connectionMode() === "demo") {
    void loadIssueP1DetailsAction("demo", null, issueId);
    return;
  }
  const creds = credentials();
  if (!creds) return;
  try {
    const spId = resolveTargetSpaceId();
    if (unreadInbox && spId) {
      void markTeamInboxRead(creds, spId, unreadInbox.id, refreshCurrentCredentials).catch(
        () => undefined,
      );
    }
    void loadIssueWaveCExtras("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueRunsAction("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueP1DetailsAction("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueP2ExtrasAction("real", creds, issueId, refreshCurrentCredentials);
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
    if (enriched.reactions) {
      issueReactionsByIssue.set({ ...issueReactionsByIssue(), [issueId]: enriched.reactions });
    }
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
  const spId = resolveTargetSpaceId();
  if (!spId) return;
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
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await selectOrStartEmployeeChat({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    employee,
    refreshToken: refreshCurrentCredentials,
  });
  const cid = activeChatId();
  if (cid) {
    void loadChatP2StateAction(
      connectionMode(),
      credentials(),
      spId,
      cid,
      refreshCurrentCredentials,
    );
  }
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
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createGoalAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    title,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createProjectInSpace(name: string, summary?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createProjectAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createAutopilotInSpace(name: string, schedule: string, prompt?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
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
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createSquadAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    description,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createSkillInSpace(name: string, description: string, content: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createTeamSkillAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    description,
    content,
    refreshToken: refreshCurrentCredentials,
  });
}

export function archiveTeamInbox(inboxId: string): void {
  teamInbox.set(teamInbox().filter((item) => item.id !== inboxId));
  const creds = credentials();
  const spId = resolveTargetSpaceId();
  if (connectionMode() === "real" && creds && spId) {
    void archiveTeamInboxItem(creds, spId, inboxId, refreshCurrentCredentials).catch(
      () => undefined,
    );
  }
}

export async function switchActiveSpace(spaceId: string): Promise<void> {
  if (!spaceId || activeSpaceId() === spaceId) return;
  activeSpaceId.set(spaceId);
  const creds = credentials();
  const targetSpace = spaces().find((s) => s.id === spaceId);
  if (targetSpace?.role === "guest") {
    teamInbox.set([]);
    activeIssueId.set("");
    issuesById.set({});
    resetTeamDomainState();
    resetTeamSpaceSettingsState();
    void manageSquadSkillTemplateSpaceP2Action(
      connectionMode(),
      creds,
      { kind: "guest-portal-load", spaceId },
      refreshCurrentCredentials,
    ).catch(() => undefined);
    return;
  }
  if (connectionMode() === "real" && creds) {
    const [, inbox] = await Promise.all([
      loadSpaceDictionary(creds, spaceId).catch(() => undefined),
      fetchTeamInbox(creds, spaceId, refreshCurrentCredentials).catch(() => []),
      loadRealTeamDomain(creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
      loadRealTeamSpaceSettings(creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
      loadSavedViewsAction("real", creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
      loadSpaceSettingsP1Action("real", creds, spaceId, refreshCurrentCredentials).catch(() => undefined),
      loadSpaceUsageOverviewAction("real", creds, spaceId, 30, refreshCurrentCredentials).catch(() => undefined),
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
  const spId = resolveTargetSpaceId();
  if (!spId) return { ok: false, error: "No active space selected" };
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
  const target = targetSpaceId || resolveTargetSpaceId();
  if (!target) return;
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
