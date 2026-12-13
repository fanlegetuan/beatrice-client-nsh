import { expect, test } from "nsh/test";
import {
  alternateFollowUpMode,
  filterWorktreeBranches,
  isWorktreeDisallowedWorkdir,
  nextBranchOptionIndex,
  PENDING_QUEUE_COLLAPSE_THRESHOLD_ROWS,
  PENDING_QUEUE_COLLAPSED_VISIBLE_ROWS,
  resolvePendingQueueRowMeta,
  resolvePendingQueueSlice,
  resolveSendDeliveryActiveRow,
  resolveSendDeliveryKeyCaps,
  resolveSoleSteerableQueuedMessage,
  resolveSteerRowTipKey,
  resolveWorktreeChipsState,
  resolveWorktreeSendGate,
  SEND_DELIVERY_HOVER_CLOSE_MS,
  SEND_DELIVERY_HOVER_OPEN_MS,
  SEND_DELIVERY_NOW_DEFAULT_NOTE_MS,
  UI_ACTION_TRIGGER_PREFIX,
} from "../components/new-chat/worktreeQueueModel";
import { handleGlobalEscape, handleModEnterShortcut } from "../app/shortcuts";
import {
  activeSessionId,
  activeWorkspaceId,
  appMode,
  composerDraft,
  connectionMode,
  isStreaming,
  liveErrorBySession,
  messagesBySession,
  sendSoloMessage,
  sessions,
  settingsOpen,
  workspaces,
} from "../state/appStore";
import {
  composerSendKey,
  loadPersonalPrefsFromStorage,
  refreshWorktreeForWorkspace,
  resetM3AccountState,
  setWorktreeEnabledPref,
  soloView,
  worktreeBranch,
  worktreeCreatingBranch,
  worktreeDetectData,
  worktreeDetectLoading,
  worktreeEnabled,
} from "../state/m3Store";
import { setActivePersistenceOwner } from "../state/persistence";
import {
  enqueueFollowUpMessage,
  followUpBehavior,
  queueEditingIdBySession,
  queuedMessagesBySession,
  resetSoloInteractionState,
  steeringQueuedIdsBySession,
  type QueuedFollowUpItem,
} from "../state/soloInteractionStore";

test("worktreeQueueModel: WorktreeChipsRow visibility, confirmed-ineligible hide, fail-closed error, and branch filter", () => {
  // Capability gate: empty, awb://default, ssh:// are strictly disallowed
  expect(isWorktreeDisallowedWorkdir(null)).toBe(true);
  expect(isWorktreeDisallowedWorkdir("awb://default")).toBe(true);
  expect(isWorktreeDisallowedWorkdir("ssh://prod-host/srv/app")).toBe(true);
  expect(isWorktreeDisallowedWorkdir("awb://my-repo")).toBe(false);

  const sshState = resolveWorktreeChipsState({
    cwd: "ssh://prod-host/srv/app",
    detectData: { gitInstalled: true, isGitRepo: true, isInsideWorktree: false, currentBranch: "main" },
    enabled: true,
  });
  expect(sshState.advancedHidden).toBe(true);
  expect(sshState.showControl).toBe(false);

  // Confirmed ineligible (non-git repo) hides control even if user toggle memory is ON
  const nonGit = resolveWorktreeChipsState({
    cwd: "awb://plain-dir",
    detectData: { gitInstalled: true, isGitRepo: false, isInsideWorktree: false },
    enabled: true,
  });
  expect(nonGit.confirmedIneligible).toBe(true);
  expect(nonGit.cantUseReasonKey).toBe("notGitRepo");
  expect(nonGit.showControl).toBe(false);

  // Probe failure (detectData === null) is NOT confirmed ineligible -> keeps enabled pill visible so user can turn OFF
  const probeFailedOn = resolveWorktreeChipsState({
    cwd: "awb://my-repo",
    detectData: null,
    enabled: true,
    sourceBranch: "feat/x",
  });
  expect(probeFailedOn.confirmedIneligible).toBe(null);
  expect(probeFailedOn.cantUseReasonKey).toBe("detectFailed");
  expect(probeFailedOn.showControl).toBe(true);
  expect(probeFailedOn.switchDisabled).toBe(false);
  expect(probeFailedOn.branchInteractive).toBe(false);
  expect(probeFailedOn.branchLabel).toBe("feat/x");

  // Eligible Git repo exposes interactive branch dropdown and checkbox
  const eligible = resolveWorktreeChipsState({
    cwd: "awb://my-repo",
    detectData: { gitInstalled: true, isGitRepo: true, isInsideWorktree: false, currentBranch: "main" },
    enabled: false,
    branchesCurrent: "develop",
  });
  expect(eligible.gitEligible).toBe(true);
  expect(eligible.showControl).toBe(true);
  expect(eligible.branchInteractive).toBe(true);
  expect(eligible.switchDisabled).toBe(false);
  expect(eligible.branchLabel).toBe("develop");

  // Fail-closed send gate: confirmed ineligible skips; probing/failed blocks; eligible creates
  expect(
    resolveWorktreeSendGate({
      cwd: "awb://plain-dir",
      worktreeEnabled: true,
      hasSessionWorktree: false,
      detectLoading: false,
      detectData: { gitInstalled: true, isGitRepo: false, isInsideWorktree: false },
    }),
  ).toBe("skip");
  expect(
    resolveWorktreeSendGate({
      cwd: "awb://my-repo",
      worktreeEnabled: true,
      hasSessionWorktree: false,
      detectLoading: true,
      detectData: null,
    }),
  ).toBe("block");
  expect(
    resolveWorktreeSendGate({
      cwd: "awb://my-repo",
      worktreeEnabled: true,
      hasSessionWorktree: false,
      detectLoading: false,
      detectData: null,
    }),
  ).toBe("block");
  expect(
    resolveWorktreeSendGate({
      cwd: "awb://my-repo",
      worktreeEnabled: true,
      hasSessionWorktree: false,
      detectLoading: false,
      detectData: { gitInstalled: true, isGitRepo: true, isInsideWorktree: false, currentBranch: "main" },
    }),
  ).toBe("create");

  // Branch filter and circular keyboard navigation
  const branches = ["main", "feat/nsh-parity", "release/v0.2"];
  expect(filterWorktreeBranches(branches, "FEAT")).toEqual(["feat/nsh-parity"]);
  expect(filterWorktreeBranches(branches, "   ")).toEqual(branches);
  expect(nextBranchOptionIndex(0, -1, 3)).toBe(2);
  expect(nextBranchOptionIndex(2, 1, 3)).toBe(0);
  expect(nextBranchOptionIndex(0, 1, 0)).toBe(-1);
});

test("worktreeQueueModel: SendDeliveryTip timing constants, active row resolution, and platform keycaps", () => {
  expect(SEND_DELIVERY_HOVER_OPEN_MS).toBe(500);
  expect(SEND_DELIVERY_HOVER_CLOSE_MS).toBe(150);
  expect(SEND_DELIVERY_NOW_DEFAULT_NOTE_MS).toBe(1600);

  expect(alternateFollowUpMode("queue")).toBe("steer");
  expect(alternateFollowUpMode("steer")).toBe("queue");

  expect(
    resolveSendDeliveryActiveRow({
      pointerRow: null,
      focusRow: null,
      modifierHeld: true,
      modifierSendsAlternate: true,
    }),
  ).toBe("alternate");
  expect(
    resolveSendDeliveryActiveRow({
      pointerRow: "default",
      focusRow: null,
      modifierHeld: true,
      modifierSendsAlternate: true,
    }),
  ).toBe("default");

  expect(resolveSendDeliveryKeyCaps("default", true, "darwin")).toEqual({
    caps: ["↵"],
    aria: "Enter",
  });
  expect(resolveSendDeliveryKeyCaps("alternate", true, "macos")).toEqual({
    caps: ["⌘", "↵"],
    aria: "Meta+Enter",
  });
  expect(resolveSendDeliveryKeyCaps("alternate", true, "windows")).toEqual({
    caps: ["Ctrl", "↵"],
    aria: "Control+Enter",
  });
  expect(resolveSendDeliveryKeyCaps("default", false, "windows")).toEqual({
    caps: ["Ctrl", "↵"],
    aria: "Control+Enter",
  });
  expect(resolveSendDeliveryKeyCaps("alternate", false, "windows")).toBeNull();
});

test("worktreeQueueModel: PendingQueuePanel 4/3 collapse threshold, Orca/Scheduler/Synthetic row meta, sole-steer, and steer tips", () => {
  expect(PENDING_QUEUE_COLLAPSE_THRESHOLD_ROWS).toBe(4);
  expect(PENDING_QUEUE_COLLAPSED_VISIBLE_ROWS).toBe(3);

  const mk = (id: string, text: string, origin?: QueuedFollowUpItem["origin"]): QueuedFollowUpItem => ({
    id,
    text,
    createdAt: 1000,
    origin,
  });

  const four = [mk("1", "a"), mk("2", "b"), mk("3", "c"), mk("4", "d")];
  const fourSlice = resolvePendingQueueSlice(four, false, false);
  expect(fourSlice.visibleItems.length).toBe(4);
  expect(fourSlice.hasCollapsibleTail).toBe(false);
  expect(fourSlice.showFooter).toBe(false);

  const five = [...four, mk("5", "e")];
  const fiveCollapsed = resolvePendingQueueSlice(five, false, false);
  expect(fiveCollapsed.visibleItems.length).toBe(3);
  expect(fiveCollapsed.hiddenCount).toBe(2);
  expect(fiveCollapsed.hasCollapsibleTail).toBe(true);
  expect(fiveCollapsed.showFooter).toBe(true);

  const fiveExpanded = resolvePendingQueueSlice(five, true, false);
  expect(fiveExpanded.visibleItems.length).toBe(5);
  expect(fiveExpanded.hiddenCount).toBe(0);

  const pausedEmpty = resolvePendingQueueSlice([], false, true);
  expect(pausedEmpty.showFooter).toBe(true);

  const orcaMeta = resolvePendingQueueRowMeta(
    mk("o1", "Run check", { kind: "orca", label: "Worker #1" }),
  );
  expect(orcaMeta.isOrca).toBe(true);
  expect(orcaMeta.senderLabel).toBe("Worker #1");
  expect(orcaMeta.canEdit).toBe(false);
  expect(orcaMeta.canSteer).toBe(true);

  // Scheduler & [UI_ACTION_TRIGGER] rows must never be editable or steerable (upstream pendingQueueRowPresentation.ts:70-72)
  const schedMeta = resolvePendingQueueRowMeta(
    mk("s1", "Nightly sweep", { kind: "scheduler", label: "Nightly" }),
  );
  expect(schedMeta.isScheduler).toBe(true);
  expect(schedMeta.senderLabel).toBe("Nightly");
  expect(schedMeta.canEdit).toBe(false);
  expect(schedMeta.canSteer).toBe(false);

  const synthContinue = resolvePendingQueueRowMeta(mk("c1", "[Continue]", { kind: "user" }));
  expect(synthContinue.isSyntheticTrigger).toBe(true);
  expect(synthContinue.syntheticKind).toBe("continue");
  expect(synthContinue.canEdit).toBe(false);
  expect(synthContinue.canSteer).toBe(false);

  const synthGeneric = resolvePendingQueueRowMeta(
    mk("t1", `${UI_ACTION_TRIGGER_PREFIX} image_edit`, { kind: "user" }),
  );
  expect(synthGeneric.isSyntheticTrigger).toBe(true);
  expect(synthGeneric.syntheticKind).toBe("trigger");
  expect(synthGeneric.canEdit).toBe(false);
  expect(synthGeneric.canSteer).toBe(false);

  // Sole steerable queued message helper
  expect(
    resolveSoleSteerableQueuedMessage([mk("q1", "User note")], { editingItemId: null, steeringIds: [] }),
  ).toBe("q1");
  expect(
    resolveSoleSteerableQueuedMessage([mk("s1", "Cron", { kind: "scheduler" })], {
      editingItemId: null,
      steeringIds: [],
    }),
  ).toBeNull();
  expect(
    resolveSoleSteerableQueuedMessage([mk("q1", "User note")], {
      editingItemId: null,
      steeringIds: ["q1"],
    }),
  ).toBeNull();
  expect(
    resolveSoleSteerableQueuedMessage([mk("q1", "A"), mk("q2", "B")], {
      editingItemId: null,
      steeringIds: [],
    }),
  ).toBeNull();

  expect(resolveSteerRowTipKey({ isSteering: true, turnRunning: true })).toBe("steeringAction");
  expect(resolveSteerRowTipKey({ isSteering: false, turnRunning: true })).toBe("steerRunningTip");
  expect(resolveSteerRowTipKey({ isSteering: false, turnRunning: false })).toBe("steerPausedTip");
});

test("worktree persistence, fail-closed send guard, workspace render fence, logout cleanup, and Mod+Enter/Esc shortcuts", async () => {
  const prevAppMode = appMode();
  const prevSoloView = soloView();
  const prevSettings = settingsOpen();
  const prevSessions = sessions();
  const prevActiveId = activeSessionId();
  const prevWorkspaces = workspaces();
  const prevActiveWs = activeWorkspaceId();
  const prevConn = connectionMode();
  const prevStreaming = isStreaming();
  const prevDraft = composerDraft();
  const prevMessages = messagesBySession();

  try {
    setActivePersistenceOwner("acct-wt-a");
    setWorktreeEnabledPref(true);
    expect(worktreeEnabled()).toBe(true);

    // Account isolation: switching to account B resets and does not leak account A's worktree toggle
    resetM3AccountState();
    worktreeCreatingBranch.set("feat/temp");
    resetM3AccountState();
    expect(worktreeEnabled()).toBe(false);
    expect(worktreeCreatingBranch()).toBe(null);

    setActivePersistenceOwner("acct-wt-b");
    loadPersonalPrefsFromStorage("acct-wt-b");
    await new Promise((r) => setTimeout(r, 20));
    expect(worktreeEnabled()).toBe(false);

    // Returning to account A hydrates persisted worktree preference
    setActivePersistenceOwner("acct-wt-a");
    loadPersonalPrefsFromStorage("acct-wt-a");
    await new Promise((r) => setTimeout(r, 20));
    expect(worktreeEnabled()).toBe(true);

    // Workspace render fence clears stale detectData/branch immediately when switching to ssh://
    worktreeBranch.set("feat/stale");
    worktreeDetectData.set({
      gitInstalled: true,
      isGitRepo: true,
      isInsideWorktree: false,
      currentBranch: "feat/stale",
      repoRoot: "awb://repo-a",
    });
    await refreshWorktreeForWorkspace("demo", null, "ssh://dev-227/srv/app");
    expect(worktreeDetectData()).toBeNull();
    expect(worktreeBranch()).toBe("");

    // Fail-closed send: worktreeEnabled=true with detectData=null blocks turn and preserves draft
    connectionMode.set("demo");
    appMode.set("solo");
    soloView.set("chat");
    settingsOpen.set(false);
    isStreaming.set(false);
    workspaces.set([
      {
        id: "ws-wt-test",
        name: "wt-test",
        rootUri: "awb://wt-test",
        kind: "awb",
        updatedAt: Date.now(),
      },
    ]);
    activeWorkspaceId.set("ws-wt-test");
    sessions.set([
      {
        id: "sess-q-esc",
        workspaceId: "ws-wt-test",
        title: "Queue Esc",
        engine: "claude-code",
        model: "claude-sonnet-4-6",
        permissionMode: "default",
        updatedAt: Date.now(),
      },
    ]);
    activeSessionId.set("sess-q-esc");
    messagesBySession.set({ "sess-q-esc": [] });
    worktreeEnabled.set(true);
    worktreeDetectLoading.set(false);
    worktreeDetectData.set(null);
    composerDraft.set("must not run in main repo");
    await sendSoloMessage();
    expect(composerDraft()).toBe("must not run in main repo");
    expect((messagesBySession()["sess-q-esc"] ?? []).length).toBe(0);
    expect(liveErrorBySession()["sess-q-esc"]?.reason).toBe("worktree_not_ready");

    // Mod+Enter in default "enter" mode during streaming dispatches alternate delivery ("steer" when default is "queue")
    worktreeEnabled.set(false);
    composerSendKey.set("enter");
    followUpBehavior.set("queue");
    isStreaming.set(true);
    composerDraft.set("urgent mid-turn redirect");
    expect(handleModEnterShortcut()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(composerDraft()).toBe("");
    const msgsAfterModEnter = messagesBySession()["sess-q-esc"] ?? [];
    expect(msgsAfterModEnter.some((m) => m.content.includes("[Steer] urgent mid-turn redirect"))).toBe(true);

    // Mod+Enter with empty draft & sole steerable queued item steers that row
    const sole = enqueueFollowUpMessage("sess-q-esc", "sole queued redirect", { kind: "user" });
    expect(handleModEnterShortcut()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect((queuedMessagesBySession()["sess-q-esc"] ?? []).some((q) => q.id === sole.id)).toBe(false);
    expect(
      (messagesBySession()["sess-q-esc"] ?? []).some((m) => m.content.includes("[Steer] sole queued redirect")),
    ).toBe(true);

    // Escape cancels inline queue row edit cleanly
    queueEditingIdBySession.set({ "sess-q-esc": "q-1" });
    expect(handleGlobalEscape()).toBe("queue-edit");
    expect(queueEditingIdBySession()["sess-q-esc"]).toBe(null);

    // Logout resets steeringIds as well
    steeringQueuedIdsBySession.set({ "sess-q-esc": ["q-inflight"] });
    resetSoloInteractionState();
    expect(steeringQueuedIdsBySession()).toEqual({});
  } finally {
    resetM3AccountState();
    resetSoloInteractionState();
    setActivePersistenceOwner(null);
    appMode.set(prevAppMode);
    soloView.set(prevSoloView);
    settingsOpen.set(prevSettings);
    sessions.set(prevSessions);
    activeSessionId.set(prevActiveId);
    workspaces.set(prevWorkspaces);
    activeWorkspaceId.set(prevActiveWs);
    connectionMode.set(prevConn);
    isStreaming.set(prevStreaming);
    composerDraft.set(prevDraft);
    messagesBySession.set(prevMessages);
  }
});
