import { expect, test } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  canApprovePendingPlanNow,
  handleGlobalEscape,
  handleGlobalPlanApproveEnter,
} from "../app/shortcuts";
import {
  BUDGET_PRESETS,
  canResumeGoalStatus,
  COMPLETED_PLAN_VISIBLE_MS,
  DEFAULT_GOAL_LIMITS,
  extractPlanOutlineEntries,
  formatGoalElapsed,
  formatGoalResetTime,
  formatGoalTokens,
  GOAL_OVERLOAD_LAST_REASON,
  isGoalAttentionStatus,
  isGoalCapacityBackoff,
  limitOptionsWithCustom,
  limitsOfGoal,
  MAX_TURNS_PRESETS,
  nextPlanEditToggleState,
  nextPlanHeightToggleState,
  NO_PROGRESS_PRESETS,
  normalizeGoalStatus,
  resolveGoalBlockedDisplay,
  resolvePinnedPlanVisibility,
} from "../components/new-chat/goalPlanModel";
import {
  activeSessionId,
  appMode,
  connectionMode,
  sessions,
  settingsOpen,
} from "../state/appStore";
import { soloView } from "../state/m3Store";
import { hydrateRealAccountState, persistRealAccountState } from "../state/persistence";
import {
  editGoalDialogModal,
  newGoalDialogModal,
  openEditGoalDialog,
  openNewGoalDialog,
  pendingPlanBySession,
  planFeedbackEditing,
  resetSoloInteractionState,
  setPendingPlan,
  setPlanViewerMode,
} from "../state/soloInteractionStore";
import type { SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("goalPlanModel: GoalAdvancedLimits presets, defaults, token formatting, and custom value retention", () => {
  expect(DEFAULT_GOAL_LIMITS).toEqual({
    maxTurns: null,
    budgetTokens: null,
    noProgressLimit: 3,
  });
  expect(MAX_TURNS_PRESETS).toEqual([10, 20, 50, 100]);
  expect(BUDGET_PRESETS).toEqual([500_000, 1_000_000, 2_000_000, 5_000_000]);
  expect(NO_PROGRESS_PRESETS).toEqual([2, 3, 5]);

  expect(formatGoalTokens(500_000)).toBe("500K");
  expect(formatGoalTokens(1_000_000)).toBe("1M");
  expect(formatGoalTokens(2_000_000)).toBe("2M");
  expect(formatGoalTokens(12_345)).toBe("12345");

  // Historical custom value outside presets is prepended without losing presets
  expect(limitOptionsWithCustom(MAX_TURNS_PRESETS, 35)).toEqual([35, 10, 20, 50, 100]);
  expect(limitOptionsWithCustom(MAX_TURNS_PRESETS, 20)).toEqual([10, 20, 50, 100]);
  expect(limitOptionsWithCustom(MAX_TURNS_PRESETS, null)).toEqual([10, 20, 50, 100]);

  expect(limitsOfGoal(null)).toEqual(DEFAULT_GOAL_LIMITS);
  expect(
    limitsOfGoal({
      objective: "Ship",
      status: "active",
      updatedAt: 100,
      maxTurns: 20,
      budgetTokens: 1_000_000,
      noProgressLimit: null,
    }),
  ).toEqual({ maxTurns: 20, budgetTokens: 1_000_000, noProgressLimit: null });
});

test("goalPlanModel: GoalIndicator status classification, elapsed/reset formatting, and blocked redaction", () => {
  expect(normalizeGoalStatus("achieved")).toBe("complete");
  expect(normalizeGoalStatus("usageLimited")).toBe("usageLimited");

  expect(isGoalAttentionStatus("active")).toBe(false);
  expect(isGoalAttentionStatus("paused")).toBe(false);
  expect(isGoalAttentionStatus("complete")).toBe(false);
  expect(isGoalAttentionStatus("blocked")).toBe(true);
  expect(isGoalAttentionStatus("budgetLimited")).toBe(true);
  expect(isGoalAttentionStatus("usageLimited")).toBe(true);

  expect(isGoalCapacityBackoff("usageLimited", GOAL_OVERLOAD_LAST_REASON)).toBe(true);
  expect(isGoalCapacityBackoff("usageLimited", "account quota exceeded")).toBe(false);
  expect(isGoalCapacityBackoff("blocked", GOAL_OVERLOAD_LAST_REASON)).toBe(false);

  expect(canResumeGoalStatus("paused")).toBe(true);
  expect(canResumeGoalStatus("blocked")).toBe(true);
  expect(canResumeGoalStatus("usageLimited")).toBe(true);
  expect(canResumeGoalStatus("active")).toBe(false);
  expect(canResumeGoalStatus("budgetLimited")).toBe(false);

  expect(formatGoalElapsed(0, "en-US")).toBe("0s");
  expect(formatGoalElapsed(65_000, "en-US")).toBe("1m 05s");
  expect(formatGoalElapsed(3_660_000, "en-US")).toBe("1h 01m");
  expect(formatGoalElapsed(3_660_000, "zh-CN")).toBe("1 小时 01 分");
  expect(formatGoalElapsed(90_060_000, "zh-CN")).toBe("1 天 01 小时 01 分");
  expect(formatGoalElapsed(90_060_000, "en-US")).toBe("1d 01h 01m");

  const baseNow = new Date(2026, 6, 15, 10, 0, 0).getTime();
  const sameDay = new Date(2026, 6, 15, 14, 5, 0).getTime();
  const nextDay = new Date(2026, 6, 16, 8, 30, 0).getTime();
  expect(formatGoalResetTime(sameDay, baseNow)).toBe("14:05");
  expect(formatGoalResetTime(nextDay, baseNow)).toBe("7/16 08:30");
  expect(formatGoalResetTime(null, baseNow)).toBe("");

  expect(resolveGoalBlockedDisplay("")).toEqual({ kind: "unknown" });
  expect(resolveGoalBlockedDisplay("agent reported blocked")).toEqual({ kind: "unknown" });
  expect(resolveGoalBlockedDisplay("tool_use_loop_detected")).toEqual({ kind: "loop" });
  expect(resolveGoalBlockedDisplay(GOAL_OVERLOAD_LAST_REASON)).toEqual({ kind: "capacity" });

  const failed = resolveGoalBlockedDisplay(
    "turn dispatch failed: 401 Bearer sk-secret-9988776655443322",
  );
  expect(failed.kind).toBe("failedTurn");
  expect(failed.details).not.toContain("sk-secret-9988776655443322");

  const custom = resolveGoalBlockedDisplay("Need API key sk-live-1122334455667788");
  expect(custom.kind).toBe("custom");
  expect(custom.customText).not.toContain("sk-live-1122334455667788");
});

test("goalPlanModel: PinnedPlanPanel 2s retirement, clock-skew floor, Codex keep-alive, and user-turn boundary", () => {
  const twoActive = [
    { id: "1", content: "Step 1", status: "completed" as const },
    { id: "2", content: "Step 2", status: "in_progress" as const },
  ];
  const twoDone = [
    { id: "1", content: "Step 1", status: "completed" as const },
    { id: "2", content: "Step 2", status: "completed" as const },
  ];
  const msgs: SoloMessage[] = [
    { id: "m0", sessionId: "s1", role: "user", content: "Start", createdAt: 1000 },
    { id: "m1", sessionId: "s1", role: "assistant", content: "Working", createdAt: 2000 },
  ];

  // Fewer than 2 items never render
  expect(
    resolvePinnedPlanVisibility({
      sessionId: "s1",
      todoState: { items: [twoActive[0]], source: "todo_write", sealed: false, expanded: false },
      messages: msgs,
      streaming: true,
      nowMs: 5000,
    }).visible,
  ).toBe(false);

  // Active 2+ items render unless hidden by host or inline plan
  expect(
    resolvePinnedPlanVisibility({
      sessionId: "s1",
      todoState: { items: twoActive, source: "todo_write", sealed: false, expanded: false, messageIndex: 1 },
      messages: msgs,
      streaming: true,
      nowMs: 5000,
    }).visible,
  ).toBe(true);
  expect(
    resolvePinnedPlanVisibility({
      sessionId: "s1",
      todoState: { items: twoActive, source: "todo_write", sealed: false, expanded: false, messageIndex: 1 },
      messages: msgs,
      streaming: true,
      visible: false,
      nowMs: 5000,
    }).visible,
  ).toBe(false);

  // Mid-turn `[Steer]` user row does NOT supersede the current turn's pinned plan
  const withSteer = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoActive, source: "todo_write", sealed: false, expanded: false, messageIndex: 1 },
    messages: [
      ...msgs,
      { id: "m-steer", sessionId: "s1", role: "user", content: "[Steer] Also verify edge cases", createdAt: 2500 },
    ],
    streaming: true,
    nowMs: 5000,
  });
  expect(withSteer.retired).toBe(false);
  expect(withSteer.visible).toBe(true);

  // Sealed plan stays visible during 2s grace, then retires
  const withinGrace = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "todo_write", sealed: true, sealedAtMs: 10_000, expanded: false },
    messages: msgs,
    streaming: false,
    nowMs: 10_000 + COMPLETED_PLAN_VISIBLE_MS - 100,
  });
  expect(withinGrace.retired).toBe(true);
  expect(withinGrace.visible).toBe(true);

  const afterGrace = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "todo_write", sealed: true, sealedAtMs: 10_000, expanded: false },
    messages: msgs,
    streaming: false,
    nowMs: 10_000 + COMPLETED_PLAN_VISIBLE_MS,
  });
  expect(afterGrace.visible).toBe(false);

  // Future clock skew falls back cleanly and monotonic floor protects in-flight grace
  const futureSeal = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "todo_write", sealed: true, sealedAtMs: 99_999, expanded: false },
    messages: msgs,
    streaming: false,
    nowMs: 10_000,
  });
  expect(futureSeal.needsFallbackDeadline).toBe(true);

  const floorProtected = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "todo_write", sealed: true, sealedAtMs: 5_000, expanded: false },
    messages: msgs,
    streaming: false,
    nowMs: 11_000,
    deadlineFloor: { identity: "s1:todo_write", deadlineMs: 12_500 },
  });
  expect(floorProtected.completionDeadlineMs).toBe(12_500);
  expect(floorProtected.visible).toBe(true);

  // Codex plan stays alive while streaming or failed (not retired on allDone) until a new user turn arrives
  const codexStreaming = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "codex_plan", sealed: false, expanded: false, messageIndex: 1 },
    messages: msgs,
    streaming: true,
    nowMs: 10_000,
  });
  expect(codexStreaming.retired).toBe(false);
  expect(codexStreaming.visible).toBe(true);

  const superseded = resolvePinnedPlanVisibility({
    sessionId: "s1",
    todoState: { items: twoDone, source: "codex_plan", sealed: false, turnFailed: true, expanded: false, messageIndex: 1 },
    messages: [
      ...msgs,
      { id: "m2", sessionId: "s1", role: "user", content: "New turn", createdAt: 3000 },
    ],
    streaming: false,
    nowMs: 10_000,
  });
  expect(superseded.retired).toBe(true);
});

test("goalPlanModel: PlanViewerCard outline extraction skips fenced code blocks, deduplicates slugs, and tracks lineRatio", () => {
  const md = [
    "# Main Plan",
    "```bash",
    "# Not a heading inside fence",
    "## Also not a heading",
    "```",
    "## Setup",
    "### Sub Step",
    "## Setup",
    "#### Ignored H4",
  ].join("\n");

  const entries = extractPlanOutlineEntries(md);
  expect(entries.map(({ id, label, level }) => ({ id, label, level }))).toEqual([
    { id: "main-plan", label: "Main Plan", level: 1 },
    { id: "setup", label: "Setup", level: 2 },
    { id: "sub-step", label: "Sub Step", level: 3 },
    { id: "setup-1", label: "Setup", level: 2 },
  ]);
  expect(entries[0].lineRatio).toBe(0);
  expect(entries[3].lineRatio).toBeGreaterThan(entries[1].lineRatio);

  expect(nextPlanHeightToggleState("half")).toBe("expanded");
  expect(nextPlanHeightToggleState("expanded")).toBe("half");
  expect(nextPlanHeightToggleState("edit")).toBe("half");
  expect(nextPlanEditToggleState("expanded")).toBe("edit");
  expect(nextPlanEditToggleState("edit")).toBe("expanded");
});

test("shortcuts & logout cleanup: Escape layer precedence, plan feedback cancel, global Enter approval, and resetSoloInteractionState", () => {
  const prevMode = connectionMode();
  const prevAppMode = appMode();
  const prevSoloView = soloView();
  const prevSettings = settingsOpen();
  const prevSessions = sessions();
  const prevActiveId = activeSessionId();

  try {
    resetSoloInteractionState();
    connectionMode.set("demo");
    appMode.set("solo");
    soloView.set("chat");
    settingsOpen.set(false);
    const s1: SoloSessionItem = {
      id: "sess-shortcut-plan",
      workspaceId: "ws-1",
      title: "Shortcut Test",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "plan",
      updatedAt: Date.now(),
    };
    sessions.set([s1]);
    activeSessionId.set(s1.id);
    setPendingPlan(s1.id, {
      sessionId: s1.id,
      requestId: "req-sc-1",
      plan: "# Plan",
      editedPlan: "# Plan",
      viewerState: "half",
      lastExpandedState: "half",
      feedbackDraft: "draft",
      previousPermissionMode: "default",
      status: "pending",
      isDemo: true,
    });

    // 1. Settings open takes precedence over background pending plan on Escape
    settingsOpen.set(true);
    expect(canApprovePendingPlanNow()).toBe(false);
    expect(handleGlobalEscape()).toBe("settings");
    expect(settingsOpen()).toBe(false);
    expect(Boolean(pendingPlanBySession()[s1.id])).toBe(true);

    // 2. Plan feedback editing: Escape collapses & clears draft without cancelling plan; Enter approval blocked
    planFeedbackEditing.set(true);
    expect(canApprovePendingPlanNow()).toBe(false);
    expect(handleGlobalEscape()).toBe("plan-feedback-edit");
    expect(planFeedbackEditing()).toBe(false);
    expect(pendingPlanBySession()[s1.id]?.feedbackDraft).toBe("");
    expect(Boolean(pendingPlanBySession()[s1.id])).toBe(true);

    // 3. Edit mode blocks both Escape cancel and Enter approve
    setPlanViewerMode(s1.id, "edit");
    expect(canApprovePendingPlanNow()).toBe(false);
    expect(handleGlobalEscape()).toBe(null);
    expect(Boolean(pendingPlanBySession()[s1.id])).toBe(true);

    // 4. Non-solo view (Team) blocks Escape cancel and Enter approve
    setPlanViewerMode(s1.id, "expanded");
    appMode.set("team");
    expect(canApprovePendingPlanNow()).toBe(false);
    expect(handleGlobalEscape()).toBe(null);
    appMode.set("solo");

    // 5. Global Enter approves pending plan in solo/chat non-edit non-feedback state
    expect(canApprovePendingPlanNow()).toBe(true);
    expect(handleGlobalPlanApproveEnter()).toBe(true);
    expect(pendingPlanBySession()[s1.id]).toBeUndefined();

    // 6. Logout cleanup clears goal dialogs and plan feedback state
    openNewGoalDialog({ sessionId: s1.id, initialObjective: "obj" });
    openEditGoalDialog(s1.id);
    planFeedbackEditing.set(true);
    resetSoloInteractionState();
    expect(newGoalDialogModal().open).toBe(false);
    expect(editGoalDialogModal().open).toBe(false);
    expect(planFeedbackEditing()).toBe(false);
  } finally {
    resetSoloInteractionState();
    connectionMode.set(prevMode);
    appMode.set(prevAppMode);
    soloView.set(prevSoloView);
    settingsOpen.set(prevSettings);
    sessions.set(prevSessions);
    activeSessionId.set(prevActiveId);
  }
});

test("persistence: SQLite cold-restart preserves full SoloGoalInfo limits, counters, and status", async () => {
  const store = BeatriceStore.openPath(":memory:");
  const owner = "acct-goal-persist-test";
  const ws: SoloWorkspaceItem = {
    id: "ws-g",
    name: "ws-g",
    kind: "awb",
    rootUri: "awb://ws-g",
    updatedAt: 1_700_000_000_000,
  };
  const sess: SoloSessionItem = {
    id: "sess-goal-1",
    workspaceId: "ws-g",
    title: "Goal Persist Test",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    goal: {
      objective: "Ship M3 Batch 3 cleanly",
      status: "paused",
      updatedAt: 1_700_000_005_000,
      startedAt: 1_700_000_000_000,
      turnsUsed: 4,
      tokensUsed: 120_000,
      maxTurns: 50,
      budgetTokens: 1_000_000,
      noProgressLimit: 5,
      usageResetAt: null,
      lastReason: null,
    },
    updatedAt: 1_700_000_005_000,
  };

  persistRealAccountState(owner, store, [sess], { "sess-goal-1": [] });
  const hydrated = await hydrateRealAccountState(owner, store, [ws]);
  expect(hydrated).not.toBeNull();
  expect(hydrated!.sessions.find((s) => s.id === "sess-goal-1")?.goal).toEqual(sess.goal);
});
