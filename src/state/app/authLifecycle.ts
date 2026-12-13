import { Storage } from "nsh";
import { notifyTeamInboxItems, seedSeenTeamInboxItems } from "../../app/notificationsController";
import { initI18n, tr } from "../../i18n";
import {
  activeChatId,
  loadIssueRunsAction,
  loadRealTeamDomain,
  refreshActiveChatMessages,
  seedDemoTeamDomain,
} from "../teamStore";
import {
  hydrateTeamDevicePrefsForAccount,
  loadIssueP1DetailsAction,
  loadProjectResourceFilesAction,
  loadSavedViewsAction,
  loadSpaceSettingsP1Action,
  loadSpaceUsageOverviewAction,
  projectResourcesByProject,
  seedDemoTeamP1State,
} from "../teamP1Store";
import {
  activeRunTranscript,
  chatUnreadBySpace,
  loadAndAckFeedbackUpdatesAction,
  loadChatP2StateAction,
  manageEmployeeP2Action,
  manageInboxP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  seedDemoTeamP2State,
} from "../teamP2Store";
import { createTeamSseDispatcher, mergeRunMessagesBySeq } from "../teamSseDispatcher";
import { fetchChatUnreadSummary } from "../../transport/teamP2Client";
import { hydrateSettingsP1ForAccount } from "../settingsP1Store";
import { hydrateSessionTokenTotalsAction, refreshPersonalAndNodeUsageAction, refreshSubscriptionQuotasAction, seedDemoP2NodeState } from "../p2NodeStore";
import { hydrateOrcaForAccount } from "../orcaStore";
import { hydrateSchedulerHost } from "../schedulerHostStore";
import {
  customThemeJson,
  initThemeSystem,
  themeId,
  wallpaperId,
  wallpaperMode,
} from "../../theme/themeStore";
import { loginAwb, logoutAwbSession, normalizeUrl } from "../../transport/controlPlane";
import {
  DEMO_CAPABILITIES,
  DEMO_CREDENTIALS,
  DEMO_ERROR_RETRY_TEXT,
  DEMO_FILE_CONTENTS,
  DEMO_FS_TREE,
  DEMO_INITIAL_MESSAGES,
  DEMO_PENDING_PLAN_TEXT,
  DEMO_PLAN_TODOS,
  DEMO_QUOTA,
  DEMO_REVIEW_EVIDENCE,
  DEMO_SESSIONS,
  DEMO_SSH_HOSTS,
  DEMO_TEAM_INBOX,
  DEMO_TEAM_ISSUES,
  DEMO_TEAM_SPACES,
  DEMO_WORKSPACES,
} from "../../transport/mockScenario";
import { fetchAgentCapabilities, fetchQuotaStatus, listNodeWorkspaces, listSshHosts } from "../../transport/nodeClient";
import { fetchInterruptedResumeCandidates } from "../../transport/nodeM3Client";
import { recordClientLog, reportSilentError } from "../diagnosticsStore";
import { clearExtrasForRealMode, resetRightSidebarExtrasDemo } from "../rightSidebarExtrasStore";
import {
  errorRetryTextBySession,
  hydrateFollowUpBehaviorForAccount,
  pendingPlanBySession,
  todosBySession,
} from "../soloInteractionStore";
import { hydrateTaskTags, seedDemoTaskTags } from "../taskTagsStore";
import {
  hydrateAutomationsForAccount,
  loadPersonalPrefsFromStorage,
  loadSavepointsAction,
  refreshM3RealState,
  seedDemoM3State,
} from "../m3Store";
import { fetchTeamInbox, fetchTeamSpaces, startTeamEventStream } from "../../transport/teamClient";
import { loadRealTeamSpaceSettings, seedDemoTeamSpaceSettings } from "../teamSpaceSettingsStore";
import { loadTeamTemplatesAction, seedDemoTeamWaveC } from "../teamWaveCStore";
import { loadRealWaveDData, loadWaveDPrefsFromStorage, seedDemoWaveDState } from "../settingsWaveDStore";
import { startIdleArchiveSweepScheduler } from "../../features/settings/settingsAppearanceSoloModel";
import { hydrateQuotaRetryFromServer } from "../../features/settings/settingsAdvancedBatchModel";
import {
  accountNamespace,
  hydrateMissingUiPreferences,
  hydrateRealAccountState,
  hydrateSshWorkspaces,
  persistRealAccountState,
  persistWorkspaceRow,
  setActivePersistenceOwner,
  type PersistedUiPrefKey,
} from "../persistence";
import { hydrateChatBannerPrefs, setLiveSessionError } from "../chatBannersStore";
import { hydrateRichAnswerState } from "../richAnswerStore";
import { hydrateModelPrefsForAccount } from "../modelPrefsStore";
import { hydrateManualPinnedOrderForAccount } from "../../components/sidebar/railPanelStore";
import { hydrateOpenRightSidebarTabsForAccount } from "../../features/right-sidebar/rightSidebarChromeModel";
import { isStorageErrorLikelyCredentialFailure } from "../../components/layout/shellBannersModel";
import { restoreDetachedSidebarWindowIfNeeded } from "../../components/layout/sidebarWindowModel";
import { appBootstrapHydrated, appHasPersistedSessionHint } from "../../components/splash/splashModel";
import { isAvailable as isDesktopWindowAvailable } from "nsh/desktop";
import type { AwbSessionCredentials, SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../../transport/types";
import {
  STORAGE_CREDS_KEY,
  STORAGE_CP_URL_KEY,
  getNativeStore,
  credentials,
  credentialStoreUnavailable,
  connectionMode,
  authBusy,
  authError,
  signedOutReason,
  loginCpUrl,
  loginUsername,
  loginPassword,
  leftSidebarWidth,
  rightSidebarWidth,
  settingsOpen,
  capabilitiesByEngine,
  quotaStatus,
  sshHosts,
  workspaces,
  activeWorkspaceId,
  sessions,
  activeSessionId,
  messagesBySession,
  interruptedCandidates,
  activeWorkspace,
  activeSession,
  reviewEvidence,
  gitStatusFiles,
  filesDirPath,
  filesEntries,
  selectedFilePath,
  selectedFileContent,
  spaces,
  activeSpaceId,
  teamInbox,
  activeIssueId,
  issuesById,
  sseState,
  teamError,
  activeSpace,
  clearTimers,
  realPersister,
  resetAccountScopedStores,
  nodeConnectionState,
  applyUiPreference,
  loadPreference,
  refreshCurrentCredentials,
  loadSpaceDictionary,
  setTeamSseRuntime,
} from "./coreSignals";
import { navigateFilesDir, refreshReviewEvidence } from "./workspaceActions";
import { sweepIdleSoloSessionsAction } from "./soloIdleArchiveAction";
import { openIssue, switchActiveSpace } from "./teamShellActions";

let initialized = false;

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
    "leftSidebarRail",
    "rightSidebarWidth",
    "rightSidebarDetached",
    "rightSidebarWindowLastOpen",
  ];
  for (const key of keys) {
    const val = loadPreference(key);
    if (val) applyUiPreference(key, val);
  }
  loadPersonalPrefsFromStorage();
  loadWaveDPrefsFromStorage();

  const hostEvents = globalThis as unknown as {
    addEventListener?: (event: string, listener: () => void) => void;
  };
  if (typeof hostEvents.addEventListener === "function") {
    const flushPending = () => realPersister.flush();
    hostEvents.addEventListener("pagehide", flushPending);
    hostEvents.addEventListener("beforeunload", flushPending);
  }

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
    let rawCreds: string | null = null;
    try {
      rawCreds = await Storage.getItem(STORAGE_CREDS_KEY);
      credentialStoreUnavailable.set(false);
    } catch (err) {
      if (isStorageErrorLikelyCredentialFailure(err)) {
        credentialStoreUnavailable.set(true);
      }
      reportSilentError("auth.readCreds", err);
    }
    if (rawCreds) {
      appHasPersistedSessionHint.set(true);
      const parsed = JSON.parse(rawCreds) as AwbSessionCredentials;
      if (parsed?.nodeAccessToken && parsed.controlPlaneUrl) {
        credentials.set(parsed);
        connectionMode.set("real");
        await loadRealWorkspaceAndTeam(parsed);
      }
    } else {
      appHasPersistedSessionHint.set(false);
    }
  } catch {
    // Keep clean login state
  } finally {
    appBootstrapHydrated.set(true);
  }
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
    await Storage.setItem(STORAGE_CP_URL_KEY, normalizedCp).catch((err) =>
      reportSilentError("auth.saveCpUrl", err),
    );
    try {
      await Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(creds));
      credentialStoreUnavailable.set(false);
    } catch (err) {
      if (isStorageErrorLikelyCredentialFailure(err)) {
        credentialStoreUnavailable.set(true);
      }
      reportSilentError("auth.saveCreds", err);
    }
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
  credentialStoreUnavailable.set(false);
  authError.set(null);
  signedOutReason.set(null);
  connectionMode.set("demo");
  credentials.set({ ...DEMO_CREDENTIALS });
  restoreDetachedSidebarWindowIfNeeded(isDesktopWindowAvailable);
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
  pendingPlanBySession.set({
    "sess-demo-plan": {
      requestId: "req-demo-plan-1",
      sessionId: "sess-demo-plan",
      plan: DEMO_PENDING_PLAN_TEXT,
      editedPlan: DEMO_PENDING_PLAN_TEXT,
      planFilePath: ".beatrice/plan-m2.md",
      viewerState: "half",
      lastExpandedState: "half",
      feedbackDraft: "",
      previousPermissionMode: "default",
      status: "pending",
      isDemo: true,
    },
  });
  todosBySession.set({
    "sess-demo-plan": {
      items: DEMO_PLAN_TODOS.map((item) => ({ ...item })),
      source: "todo_write",
      sealed: false,
      expanded: false,
    },
  });
  errorRetryTextBySession.set({
    "sess-demo-error": DEMO_ERROR_RETRY_TEXT,
  });
  setLiveSessionError("sess-demo-error", {
    message:
      'API Error: 504 Gateway Timeout {"error":{"message":"Execution node gateway timed out while syncing snapshot. Check status at https://status.example.com/incident/42 (token=sk-live-secret-99887766)."}}',
    retryText: DEMO_ERROR_RETRY_TEXT,
    queuedSendRecovery: false,
  });
}

async function loadRealWorkspaceAndTeam(creds: AwbSessionCredentials): Promise<void> {
  clearTimers();
  resetAccountScopedStores();
  restoreDetachedSidebarWindowIfNeeded(isDesktopWindowAvailable);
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
    hydrateChatBannerPrefs(ownerNs),
    hydrateRichAnswerState(ownerNs),
    hydrateModelPrefsForAccount(ownerNs),
    hydrateManualPinnedOrderForAccount(ownerNs),
    hydrateOpenRightSidebarTabsForAccount(ownerNs),
  ]).catch((err) => reportSilentError("hydrate.accountPrefs", err));
  loadPersonalPrefsFromStorage(ownerNs);
  await loadWaveDPrefsFromStorage(ownerNs);
  void hydrateQuotaRetryFromServer({
    mode: "real",
    creds,
    refreshToken: refreshCurrentCredentials,
    explicitOwner: ownerNs,
  });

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
      sweepIdleSoloSessionsAction();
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
    startIdleArchiveSweepScheduler(() => {
      sweepIdleSoloSessionsAction();
    });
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
        .catch((err) => reportSilentError("solo.interruptedCandidates", err));
    }
  } catch (err) {
    nodeConnectionState.set("offline");
    teamError.set(err instanceof Error ? err.message : String(err));
  }

  try {
    const loadedSpaces = await fetchTeamSpaces(creds, refreshCurrentCredentials);
    spaces.set(loadedSpaces);
    void manageInboxP2Action("real", creds, { kind: "refresh-summary" }, refreshCurrentCredentials).catch((err) =>
      reportSilentError("team.loadUnreadSummary", err),
    );
    if (loadedSpaces[0]) {
      const spId = loadedSpaces[0].id;
      activeSpaceId.set(spId);
      if (loadedSpaces[0].role === "guest") {
        void manageSquadSkillTemplateSpaceP2Action(
          "real",
          creds,
          { kind: "guest-portal-load", spaceId: spId },
          refreshCurrentCredentials,
        ).catch((err) => reportSilentError("team.guestPortalLoad", err));
      } else {
        const [, inbox] = await Promise.all([
          loadSpaceDictionary(creds, spId).catch((err) => reportSilentError("team.loadCatalog", err)),
          fetchTeamInbox(creds, spId, refreshCurrentCredentials),
          loadRealTeamDomain(creds, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadDomain", err),
          ),
          loadRealTeamSpaceSettings(creds, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadSpaceSettings", err),
          ),
          loadSavedViewsAction("real", creds, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadSavedViews", err),
          ),
          loadSpaceSettingsP1Action("real", creds, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadSpaceSettingsP1", err),
          ),
          loadSpaceUsageOverviewAction("real", creds, spId, 30, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadUsageOverview", err),
          ),
          loadTeamTemplatesAction("real", creds, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadTemplates", err),
          ),
          loadRealWaveDData(creds, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("team.loadWaveD", err),
          ),
        ]);
        teamInbox.set(inbox);
        seedSeenTeamInboxItems(spId, inbox);
        if (inbox[0]) {
          await openIssue(inbox[0].issue_id);
        }
      }
    } else {
      void loadRealWaveDData(creds, undefined, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.loadWaveD", err),
      );
    }

    sseState.set("closed");
    const dispatcher = createTeamSseDispatcher({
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
        void refreshCurrentCredentials().catch((err) => reportSilentError("sse.sessionRevokedRefresh", err));
      },
      refreshQuotaAndSubscriptions: () => {
        const cur = credentials();
        if (!cur) return;
        void fetchQuotaStatus(cur, refreshCurrentCredentials)
          .then((q) => quotaStatus.set(q))
          .catch((err) => reportSilentError("sse.refreshQuota", err));
        void refreshSubscriptionQuotasAction("real", cur, false, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshSubscriptions", err),
        );
      },
      refreshPersonalUsage: () => {
        const cur = credentials();
        if (!cur) return;
        void refreshPersonalAndNodeUsageAction("real", cur, 30, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshPersonalUsage", err),
        );
      },
      refreshNodeUsage: () => {
        const cur = credentials();
        if (!cur) return;
        void refreshPersonalAndNodeUsageAction("real", cur, 30, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshNodeUsage", err),
        );
      },
      refreshFeedbackUpdates: () => {
        const cur = credentials();
        if (!cur) return;
        void loadAndAckFeedbackUpdatesAction("real", cur, undefined, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshFeedback", err),
        );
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
          .catch((err) => reportSilentError("sse.refreshSpaces", err));
      },
      refreshCatalog: (spId) => {
        const cur = credentials();
        if (cur && spId) {
          void loadSpaceDictionary(cur, spId).catch((err) => reportSilentError("sse.refreshCatalog", err));
        }
      },
      refreshInbox: (spId) => {
        const cur = credentials();
        if (!cur || !spId || spId !== activeSpaceId()) return;
        void fetchTeamInbox(cur, spId, refreshCurrentCredentials)
          .then((items) => {
            if (spId !== activeSpaceId()) return;
            const prev = teamInbox();
            teamInbox.set(items);
            const spName = spaces().find((s) => s.id === spId)?.name ?? tr("app.title");
            void notifyTeamInboxItems({
              spaceId: spId,
              spaceName: spName,
              prevItems: prev,
              nextItems: items,
            });
          })
          .catch((err) => reportSilentError("sse.refreshInbox", err));
      },
      refreshInboxUnreadSummary: () => {
        const cur = credentials();
        if (!cur) return;
        void manageInboxP2Action("real", cur, { kind: "refresh-summary" }, refreshCurrentCredentials).catch(
          (err) => reportSilentError("sse.refreshInboxUnread", err),
        );
      },
      refreshChatUnreadSummary: () => {
        const cur = credentials();
        if (!cur) return;
        void fetchChatUnreadSummary(cur, refreshCurrentCredentials)
          .then((summary) => chatUnreadBySpace.set(summary))
          .catch((err) => reportSilentError("sse.refreshChatUnread", err));
      },
      refreshTeamDomain: (spId) => {
        const cur = credentials();
        if (cur && spId) {
          void loadRealTeamDomain(cur, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshTeamDomain", err),
          );
        }
      },
      refreshSpaceSettings: (spId) => {
        const cur = credentials();
        if (!cur || !spId) return;
        void loadRealTeamSpaceSettings(cur, spId, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshSpaceSettings", err),
        );
        void loadSpaceSettingsP1Action("real", cur, spId, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshSpaceSettingsP1", err),
        );
      },
      refreshSavedViews: (spId) => {
        const cur = credentials();
        if (cur && spId) {
          void loadSavedViewsAction("real", cur, spId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshSavedViews", err),
          );
        }
      },
      refreshUsageOverview: (spId) => {
        const cur = credentials();
        if (cur && spId) {
          void loadSpaceUsageOverviewAction("real", cur, spId, 30, refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshUsageOverview", err),
          );
        }
      },
      refreshTemplates: (spId) => {
        const cur = credentials();
        if (!cur) return;
        void loadTeamTemplatesAction("real", cur, refreshCurrentCredentials).catch((err) =>
          reportSilentError("sse.refreshTemplates", err),
        );
        if (spId) {
          void manageSquadSkillTemplateSpaceP2Action(
            "real",
            cur,
            { kind: "template-installs", spaceId: spId },
            refreshCurrentCredentials,
          ).catch((err) => reportSilentError("sse.refreshTemplateInstalls", err));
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
        ).catch((err) => reportSilentError("sse.refreshShareLinks", err));
      },
      refreshIssueDetail: (issueId) => {
        if (issueId) void openIssue(issueId);
      },
      refreshIssueRuns: (issueId) => {
        const cur = credentials();
        if (cur && issueId) {
          void loadIssueRunsAction("real", cur, issueId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshIssueRuns", err),
          );
        }
      },
      refreshChat: (spId, chatId, includeP2) => {
        const cur = credentials();
        if (!cur || !chatId) return;
        void refreshActiveChatMessages(cur, chatId, refreshCurrentCredentials);
        if (includeP2 && spId) {
          void loadChatP2StateAction("real", cur, spId, chatId, refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshChatP2", err),
          );
        }
      },
      refreshProjectResourceFiles: (resId) => {
        const cur = credentials();
        if (!cur || !resId) return;
        const allRes = Object.values(projectResourcesByProject()).flat();
        const match = allRes.find((r) => r.id === resId);
        if (match) {
          void loadProjectResourceFilesAction("real", cur, match, "", refreshCurrentCredentials).catch((err) =>
            reportSilentError("sse.refreshProjectFiles", err),
          );
        }
      },
      refreshEmployeeRevisions: (empId) => {
        const cur = credentials();
        if (!cur || !empId) return;
        void manageEmployeeP2Action("real", cur, { kind: "detail", employeeId: empId }, refreshCurrentCredentials).catch(
          (err) => reportSilentError("sse.refreshEmployeeRevisions", err),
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
        ).catch((err) => reportSilentError("sse.refreshGuestPortal", err));
      },
    });
    const stopFn = startTeamEventStream(
      () => credentials(),
      refreshCurrentCredentials,
      (frame) => dispatcher.handle(frame),
    );
    setTeamSseRuntime(dispatcher, stopFn);
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function signOut(): Promise<void> {
  const cur = credentials();
  const mode = connectionMode();
  realPersister.flush();
  clearTimers();
  resetAccountScopedStores();
  credentialStoreUnavailable.set(false);
  settingsOpen.set(false);
  credentials.set(null);
  signedOutReason.set(null);
  authError.set(null);
  await Storage.removeItem(STORAGE_CREDS_KEY).catch((err) => reportSilentError("auth.signOutClearCreds", err));
  if (cur && mode === "real") {
    await logoutAwbSession(cur);
  }
}
