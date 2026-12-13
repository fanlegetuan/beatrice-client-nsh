import { Storage, computed, signal } from "nsh";
import { isAvailable as isDesktopWindowAvailable, Window } from "nsh/desktop";
import {
  credentialStoreHelpOpen,
  isStorageErrorLikelyCredentialFailure,
  resetShellBannersTransientState,
} from "../../components/layout/shellBannersModel";
import {
  applyRightSidebarDetachedPref,
  applyRightSidebarLastOpenPref,
  closeWholeSidebarWindowOnly,
  openDetachedWholeSidebarWindow,
  popoutActiveTabId,
  popoutTabIds,
  resetSidebarWindowState,
  rightSidebarDetached,
  rightSidebarWindowOpen,
  TAB_SIDEBAR_WINDOW_ID,
  WHOLE_SIDEBAR_WINDOW_ID,
} from "../../components/layout/sidebarWindowModel";
import {
  openOrFocusRightSidebarTab,
  resetRightSidebarChromeState,
} from "../../features/right-sidebar/rightSidebarChromeModel";
import { LEFT_SIDEBAR_MAX_WIDTH, LEFT_SIDEBAR_MIN_WIDTH, resolveLeftSidebarDrag } from "../../components/sidebar/railModel";
import { resetRailPanelStore } from "../../components/sidebar/railPanelStore";
import { BeatriceStore } from "beatrice-native";
import { closeAllLiveAgents } from "../../agent/agentManager";
import { setAppLocale, tr, type AppLocale } from "../../i18n";
import { hasPendingConfirm } from "../../components/ui/ConfirmDialog";
import { clearDisplayRefreshTimers, setSpaceCatalog } from "../../team/spaceCatalog";
import { clearNotificationsOnSignOut } from "../../app/notificationsController";
import { windowsCloseBehaviorDialogOpen } from "../../app/trayController";
import { resetTeamOnboardingState, teamOnboardingOpen } from "../../features/team/teamOnboardingModel";
import { resetTeamDomainState } from "../teamStore";
import { resetTeamP1State } from "../teamP1Store";
import { resetTeamP2State } from "../teamP2Store";
import type { TeamSseDispatcher } from "../teamSseDispatcher";
import { resetSettingsP1State } from "../settingsP1Store";
import { resetP2NodeState } from "../p2NodeStore";
import { resetOrcaState } from "../orcaStore";
import { resetSchedulerHostState } from "../schedulerHostStore";
import { clearAllWorkspaceTerminals } from "../terminalDockStore";
import { clearBrowserCommentDrafts } from "../browserCommentStore";
import {
  BUILTIN_THEMES,
  applyCustomThemeJson,
  applyThemeById,
  customThemeJson,
  themeId,
  wallpaperId,
  wallpaperMode,
  type WallpaperId,
  type WallpaperMode,
} from "../../theme/themeStore";
import { ControlPlaneError, refreshAwbSession } from "../../transport/controlPlane";
import { DEMO_CAPABILITIES } from "../../transport/mockScenario";
import { fetchQuotaStatus } from "../../transport/nodeClient";
import { commandPaletteOpen } from "../commandPaletteStore";
import { reportSilentError } from "../diagnosticsStore";
import { clearExtrasForRealMode, learnSkillModalOpen } from "../rightSidebarExtrasStore";
import {
  closeAllLightboxes,
  mediaLightboxState,
  textLightboxState,
  toolPayloadLightboxState,
} from "../lightboxStore";
import { activeMarkdownTableModal, closeMarkdownTableModal } from "../markdownTableModalStore";
import {
  branchTreeModalOpen,
  editGoalDialogModal,
  newGoalDialogModal,
  resetSoloInteractionState,
  rewindPreviewModal,
} from "../soloInteractionStore";
import { resetTaskTagsState } from "../taskTagsStore";
import { addRemoteProjectModalOpen, resetM3AccountState } from "../m3Store";
import { resetChatBannersStore } from "../chatBannersStore";
import { resetRichAnswerState } from "../richAnswerStore";
import { resetModelPrefsState } from "../modelPrefsStore";
import { fetchSpaceCatalog } from "../../transport/teamClient";
import { resetTeamSpaceSettingsState } from "../teamSpaceSettingsStore";
import { resetTeamWaveCState } from "../teamWaveCStore";
import { resetWaveDState } from "../settingsWaveDStore";
import {
  awbSshBrowseDialogState,
  closeAwbSshBrowseDialog,
} from "../../features/settings/awbSshBrowseModel";
import { accountNamespace, createDebouncedAccountPersister, setActivePersistenceOwner, type PersistedUiPrefKey } from "../persistence";
import type {
  AgentCapabilitiesSummary,
  AgentEngine,
  AppMode,
  AwbSessionCredentials,
  AwbSignedOutReason,
  ConnectionMode,
  InterruptedResumeCandidate,
  QuotaStatusInfo,
  ReviewEvidenceResult,
  RightSidebarTab,
  ServerModelInfo,
  SoloMessage,
  SoloSessionItem,
  SoloWorkspaceItem,
  SshHostItem,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamNavPage,
  TeamSpaceItem,
  WorkspaceFsEntry,
  WorkspaceGitStatusFile,
} from "../../transport/types";

export const STORAGE_CREDS_KEY = "beatrice.awb.credentials";

export const STORAGE_CP_URL_KEY = "beatrice.awb.cpUrl";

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

export function getNativeStore(): BeatriceStore | null {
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

export {
  LEFT_SIDEBAR_MAX_WIDTH,
  LEFT_SIDEBAR_MIN_WIDTH,
  LEFT_SIDEBAR_RAIL_THRESHOLD,
  LEFT_SIDEBAR_RAIL_WIDTH,
} from "../../components/sidebar/railModel";

/**
 * Rail mode (upstream MainLayout `isRailMode`, persisted as `sidebar-rail`): entered only by dragging
 * the left sidebar edge below 120px, left by dragging back past it. Independent of collapse (Mod+B).
 */
export const leftSidebarRail = signal(false);

export const rightSidebarOpen = signal(true);

export const rightSidebarWidth = signal<number>(380);

/**
 * Right sidebar maximized over the chat area (upstream MainLayout `isRightSidebarMaximized`):
 * view state only, exits on Escape, collapse, session switch or leaving the chat view.
 */
export const rightSidebarMaximized = signal(false);

// Not "terminal": upstream starts with the terminal hidden (`useTerminalDock` showing=false).
export const rightSidebarTab = signal<RightSidebarTab>("diff");

export const settingsOpen = signal(false);

export const settingsTab = signal<SettingsTabId>("appearance");

export const hasOpenModal = computed(
  () =>
    settingsOpen() ||
    teamOnboardingOpen() ||
    windowsCloseBehaviorDialogOpen() ||
    hasPendingConfirm() ||
    credentialStoreHelpOpen() ||
    commandPaletteOpen() ||
    learnSkillModalOpen() ||
    branchTreeModalOpen() ||
    Boolean(rewindPreviewModal()?.open) ||
    newGoalDialogModal().open ||
    editGoalDialogModal().open ||
    addRemoteProjectModalOpen() ||
    awbSshBrowseDialogState().open ||
    Boolean(mediaLightboxState()) ||
    Boolean(toolPayloadLightboxState()) ||
    Boolean(textLightboxState()) ||
    Boolean(activeMarkdownTableModal()),
);

export function setLeftSidebarRail(on: boolean): void {
  if (leftSidebarRail() === on) return;
  leftSidebarRail.set(on);
  savePreference("leftSidebarRail", on ? "1" : "0");
}

/**
 * Upstream `useHorizontalResize` rail rule: a raw width under the threshold enters rail mode (the
 * expanded width is kept for when it is dragged back out), at/above it leaves rail and the width
 * is clamped to 180–480.
 */
export function setLeftSidebarWidth(width: number): void {
  const next = resolveLeftSidebarDrag(width);
  if (!next) return;
  setLeftSidebarRail(next.rail);
  if (next.width === null) return;
  leftSidebarWidth.set(next.width);
  savePreference("leftSidebarWidth", String(next.width));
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

export const EMPTY_REVIEW_EVIDENCE: ReviewEvidenceResult = {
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

export function clearTimers(): void {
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

export const realPersister = createDebouncedAccountPersister({
  getOwner: () => (connectionMode() === "real" && credentials() ? accountNamespace(credentials()!) : null),
  getStore: getNativeStore,
  getSessions: () => sessions(),
  getMessagesBySession: () => messagesBySession(),
  getWorkspaces: () => workspaces(),
});

export function resetAccountScopedStores(): void {
  realPersister.cancel();
  setActivePersistenceOwner(null);
  resetSettingsP1State();
  resetOrcaState();
  resetTaskTagsState();
  resetSchedulerHostState();
  resetM3AccountState();
  resetChatBannersStore();
  resetRichAnswerState();
  resetModelPrefsState();
  resetWaveDState();
  resetSoloInteractionState();
  resetTeamDomainState();
  resetTeamSpaceSettingsState();
  resetTeamOnboardingState();
  clearNotificationsOnSignOut();
  resetTeamWaveCState();
  resetTeamP1State();
  resetTeamP2State();
  resetP2NodeState();
  clearExtrasForRealMode();
  clearAllWorkspaceTerminals();
  clearBrowserCommentDrafts();
  closeMarkdownTableModal();
  closeAllLightboxes();
  closeAwbSshBrowseDialog(true);
  resetRailPanelStore();
  resetSidebarWindowState();
  resetRightSidebarChromeState();
  resetShellBannersTransientState();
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

/**
 * Upstream `AuthState.credentialStoreUnavailable` (#1687):
 * Flips true when persistent credential Storage read/write fails; auto-clears on the next
 * successful credential storage round-trip or sign-out / demo reset.
 */
export const credentialStoreUnavailable = signal(false);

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

export function syncRealPersistence(dirtySessionId?: string, immediate = false): void {
  if (connectionMode() !== "real") return;
  if (!credentials()) return;
  realPersister.schedule(dirtySessionId);
  if (immediate) {
    realPersister.flush();
  }
}

export function applyUiPreference(key: PersistedUiPrefKey, value: string): void {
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
    if (Number.isFinite(w) && w >= LEFT_SIDEBAR_MIN_WIDTH && w <= LEFT_SIDEBAR_MAX_WIDTH) leftSidebarWidth.set(w);
  } else if (key === "leftSidebarRail") {
    leftSidebarRail.set(value === "1");
  } else if (key === "rightSidebarWidth") {
    const w = Number(value);
    if (Number.isFinite(w) && w >= 300 && w <= 640) rightSidebarWidth.set(w);
  } else if (key === "rightSidebarDetached") {
    applyRightSidebarDetachedPref(value === "1");
  } else if (key === "rightSidebarWindowLastOpen") {
    applyRightSidebarLastOpenPref(value === "1");
  }
}

export function persistRightSidebarWindowPrefs(opts: {
  detached?: boolean;
  lastOpen?: boolean;
}): void {
  if (opts.detached !== undefined) {
    savePreference("rightSidebarDetached", opts.detached ? "1" : "0");
  }
  if (opts.lastOpen !== undefined) {
    savePreference("rightSidebarWindowLastOpen", opts.lastOpen ? "1" : "0");
  }
}

/** True when the right sidebar (inline or detached whole-sidebar window) is currently visible on screen. */
export function isRightSidebarCurrentlyVisible(): boolean {
  return rightSidebarDetached() ? rightSidebarWindowOpen() : rightSidebarOpen();
}

/**
 * Ensures the right sidebar (or the popout tab window hosting `tab`) is visible and switches to `tab`.
 * Automatically re-adds `tab` to `openRightSidebarTabs` if the user had closed it earlier.
 */
export function ensureRightSidebarVisible(
  tab?: RightSidebarTab,
  opts?: { desktopAvailable?: boolean },
): boolean {
  if (tab && popoutTabIds().includes(tab)) {
    popoutActiveTabId.set(tab);
    try {
      Window.get(TAB_SIDEBAR_WINDOW_ID)?.focus();
    } catch {
      // Ignore off-desktop or headless focus errors.
    }
    return true;
  }
  if (tab) {
    openOrFocusRightSidebarTab(tab);
    rightSidebarTab.set(tab);
  }
  if (rightSidebarDetached()) {
    const ok = openDetachedWholeSidebarWindow({
      desktopAvailable: opts?.desktopAvailable ?? isDesktopWindowAvailable,
      onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
    });
    if (ok) {
      try {
        Window.get(WHOLE_SIDEBAR_WINDOW_ID)?.focus();
      } catch {
        // Ignore off-desktop or headless focus errors.
      }
    }
    return ok;
  }
  rightSidebarOpen.set(true);
  return true;
}

/** Toggles inline right sidebar visibility, or opens/closes the detached whole-sidebar window when detached. */
export function toggleRightSidebarOrDetachedWindow(opts?: { desktopAvailable?: boolean }): boolean {
  if (rightSidebarDetached()) {
    if (rightSidebarWindowOpen()) {
      closeWholeSidebarWindowOnly({
        onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
      });
      return true;
    }
    return openDetachedWholeSidebarWindow({
      desktopAvailable: opts?.desktopAvailable ?? isDesktopWindowAvailable,
      onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
    });
  }
  rightSidebarOpen.set(!rightSidebarOpen());
  return true;
}

export function savePreference(key: string, value: string): void {
  try {
    getNativeStore()?.setPreference(key, value);
  } catch {
    // Ignore
  }
  void Storage.setItem(`beatrice.pref.${key}`, value).catch((err) => reportSilentError("prefs.save", err));
}

export function loadPreference(key: string): string | null {
  try {
    const val = getNativeStore()?.getPreference(key);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Ignore
  }
  return null;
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

export function handleAuthExpired(reason: AwbSignedOutReason): void {
  realPersister.flush();
  clearTimers();
  resetAccountScopedStores();
  credentialStoreUnavailable.set(false);
  credentials.set(null);
  signedOutReason.set(reason);
  void Storage.removeItem(STORAGE_CREDS_KEY).catch((err) => reportSilentError("auth.clearCreds", err));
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
      void Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(next))
        .then(() => {
          credentialStoreUnavailable.set(false);
        })
        .catch((err) => {
          if (isStorageErrorLikelyCredentialFailure(err)) {
            credentialStoreUnavailable.set(true);
          }
          reportSilentError("auth.saveCreds", err);
        });
    },
    handleAuthExpired,
  );
}

export async function loadSpaceDictionary(creds: AwbSessionCredentials, spaceId: string): Promise<void> {
  const cat = await fetchSpaceCatalog(creds, spaceId, refreshCurrentCredentials);
  setSpaceCatalog(spaceId, cat);
}

export function resolveActiveSpaceId(): string {
  return activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
}

export function resolveTargetSpaceId(): string | null {
  return resolveActiveSpaceId() || null;
}

export function setStreamTimer(timer: ReturnType<typeof setInterval>): void {
  if (streamTimer) clearInterval(streamTimer);
  streamTimer = timer;
}

export function clearStreamTimer(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
}

export function setTeamSseRuntime(dispatcher: TeamSseDispatcher, stopFn: () => void): void {
  sseDispatcher = dispatcher;
  stopTeamSse = stopFn;
}

