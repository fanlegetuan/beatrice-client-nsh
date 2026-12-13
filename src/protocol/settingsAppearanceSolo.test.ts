import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  DEFAULT_LEFT_SIDEBAR_WIDTH,
  DEFAULT_RIGHT_SIDEBAR_WIDTH,
  resetPanelLayoutAction,
} from "../features/settings/LayoutResetControl";
import {
  CODE_FONT_PRESETS,
  DEFAULT_CODE_FONT_SIZE,
  DEFAULT_TERMINAL_FONT_SIZE,
  DEFAULT_UI_FONT_SIZE,
  IDLE_ARCHIVE_DAYS,
  UI_FONT_PRESETS,
  buildFontOverridesSnapshot,
  buildPreviewFontFamily,
  clampCodeFontSize,
  clampTerminalFontSize,
  clampUiFontSize,
  codeFontFamily,
  codeFontSize,
  findIdleSoloSessionIdsToArchive,
  flushFontWritesForTests,
  loadSettingsAppearanceSoloPrefs,
  normalizeFontFamily,
  parseCommittedFontSizeInput,
  parseIdleArchiveDays,
  resetCodeFontFamilyPref,
  resetCodeFontSizePref,
  resetSettingsAppearanceSoloPrefs,
  resetTerminalFontFamilyPref,
  resetTerminalFontSizePref,
  resetUiFontFamilyPref,
  resetUiFontSizePref,
  resolveDefaultWorkspaceIdForNewSoloSession,
  resolveSelectedFontLabel,
  setCodeFontFamilyPref,
  setCodeFontSizePref,
  setSoloDefaultProjectPref,
  setSoloIdleArchiveDaysPref,
  setTerminalFontFamilyPref,
  setTerminalFontSizePref,
  setUiFontFamilyPref,
  setUiFontSizePref,
  soloDefaultProject,
  soloIdleArchiveDays,
  startIdleArchiveSweepScheduler,
  stopIdleArchiveSweepScheduler,
  terminalFontFamily,
  terminalFontSize,
  uiFontFamily,
  uiFontSize,
  unquoteFontFamily,
} from "../features/settings/settingsAppearanceSoloModel";
import {
  DEFAULT_OPEN_RSB_TABS,
  openRightSidebarTabs,
} from "../features/right-sidebar/rightSidebarChromeModel";
import {
  popoutTabIds,
  rightSidebarDetached,
  rightSidebarWindowOpen,
} from "../components/layout/sidebarWindowModel";
import {
  activeSessionId,
  activeWorkspaceId,
  collapsedWorkspaceIds,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  messagesBySession,
  rightSidebarMaximized,
  rightSidebarOpen,
  rightSidebarWidth,
  sessions,
  workspaces,
} from "../state/app/coreSignals";
import { sweepIdleSoloSessionsAction } from "../state/app/soloIdleArchiveAction";
import { createSoloSession } from "../state/app/workspaceActions";
import { queuedMessagesBySession } from "../state/soloInteractionStore";
import { scopedStorageKey, setActivePersistenceOwner } from "../state/persistence";
import { searchSettingsSections } from "../state/settingsWaveDStore";
import {
  TERMINAL_DOCK_DEFAULT,
  TERMINAL_DOCK_DEFAULT_HEIGHT,
  setTerminalDockMode,
  terminalBottomHeight,
  terminalBottomOpen,
  terminalDockMode,
} from "../state/terminalDockStore";

test("M5 Batch 2 pure model: unquoteFontFamily, size clamps, preview builder, and selected label", () => {
  expect(unquoteFontFamily('"HarmonyOS Sans SC"')).toBe("HarmonyOS Sans SC");
  expect(unquoteFontFamily("'Fira Code'")).toBe("Fira Code");
  expect(unquoteFontFamily('"Foo \\"Bar\\" \\\\Baz"')).toBe('Foo "Bar" \\Baz');
  expect(unquoteFontFamily("Inter, sans-serif")).toBe("Inter, sans-serif");
  expect(unquoteFontFamily('"mismatched\'')).toBe('"mismatched\'');
  expect(unquoteFontFamily("   ")).toBe("");

  expect(normalizeFontFamily("  JetBrains Mono  ")).toBe("JetBrains Mono");
  expect(normalizeFontFamily("a".repeat(300)).length).toBe(256);
  expect(normalizeFontFamily(null)).toBe("");

  expect(DEFAULT_UI_FONT_SIZE).toBe(14);
  expect(DEFAULT_CODE_FONT_SIZE).toBe(14);
  expect(DEFAULT_TERMINAL_FONT_SIZE).toBe(13);

  expect(clampUiFontSize(8)).toBe(12);
  expect(clampUiFontSize(32)).toBe(24);
  expect(clampUiFontSize(15.6)).toBe(16);
  expect(clampUiFontSize(Number.NaN)).toBe(14);

  expect(clampCodeFontSize(6)).toBe(10);
  expect(clampCodeFontSize(99)).toBe(24);
  expect(clampCodeFontSize(Number.POSITIVE_INFINITY)).toBe(14);

  expect(clampTerminalFontSize(9)).toBe(10);
  expect(clampTerminalFontSize(25)).toBe(24);
  expect(clampTerminalFontSize(Number.NaN)).toBe(13);

  expect(parseCommittedFontSizeInput("18", 14, clampUiFontSize)).toBe(18);
  expect(parseCommittedFontSizeInput("99", 14, clampUiFontSize)).toBe(24);
  expect(parseCommittedFontSizeInput("   ", 16, clampUiFontSize)).toBe(16);
  expect(parseCommittedFontSizeInput("abc", 16, clampUiFontSize)).toBe(16);

  expect(buildPreviewFontFamily("", "sans-serif")).toBe("sans-serif");
  expect(buildPreviewFontFamily('"Inter"', "sans-serif")).toBe('"Inter", sans-serif');

  const uiOpts = UI_FONT_PRESETS.map((p) => ({ family: p.family, label: p.id }));
  expect(resolveSelectedFontLabel("", uiOpts, "Default")).toBe("default");
  expect(resolveSelectedFontLabel('"HarmonyOS Sans SC"', uiOpts, "Default")).toBe("harmonyOS");
  expect(resolveSelectedFontLabel('"Custom Sans"', uiOpts, "Default")).toBe("Custom Sans");
  expect(resolveSelectedFontLabel("", [], "Default")).toBe("Default");
  expect(CODE_FONT_PRESETS.length).toBe(2);
});

test("M5 Batch 2 persistence: fonts Rule-20 override-only & Solo task prefs account isolation across reload", async () => {
  const ownerA = "cp.test|acct-m5b2-a";
  const ownerB = "cp.test|acct-m5b2-b";
  const fontKeyA = scopedStorageKey("pref.appearance.fonts", ownerA)!;
  const fontKeyB = scopedStorageKey("pref.appearance.fonts", ownerB)!;
  const projKeyA = scopedStorageKey("pref.soloTasks.defaultProject", ownerA)!;
  const archKeyA = scopedStorageKey("pref.soloTasks.idleArchiveDays", ownerA)!;
  const projKeyB = scopedStorageKey("pref.soloTasks.defaultProject", ownerB)!;

  await Storage.removeItem(fontKeyA);
  await Storage.removeItem(fontKeyB);
  await Storage.removeItem(projKeyA);
  await Storage.removeItem(archKeyA);
  await Storage.removeItem(projKeyB);

  setActivePersistenceOwner(ownerA);
  resetSettingsAppearanceSoloPrefs();

  // Setting non-default font overrides persists compact JSON under ownerA
  setUiFontFamilyPref('"HarmonyOS Sans SC"', ownerA);
  setUiFontSizePref(17, ownerA);
  setCodeFontFamilyPref('"JetBrains Mono"', ownerA);
  setCodeFontSizePref(15, ownerA);
  setTerminalFontFamilyPref("Fira Code", ownerA);
  setTerminalFontSizePref(16, ownerA);
  await setSoloDefaultProjectPref("awb://alpha-project", ownerA);
  await setSoloIdleArchiveDaysPref("30", ownerA);

  expect(buildFontOverridesSnapshot()).toEqual({
    uiFamily: '"HarmonyOS Sans SC"',
    codeFamily: '"JetBrains Mono"',
    terminalFamily: "Fira Code",
    uiSize: 17,
    codeSize: 15,
    terminalSize: 16,
  });

  // Allow fire-and-forget font write to flush
  await new Promise((r) => setTimeout(r, 20));
  expect(await Storage.getItem(fontKeyA)).toBeTruthy();
  expect(await Storage.getItem(projKeyA)).toBe("awb://alpha-project");
  expect(await Storage.getItem(archKeyA)).toBe("30");

  // Account B stays cleanly isolated at defaults
  resetSettingsAppearanceSoloPrefs();
  setActivePersistenceOwner(ownerB);
  await loadSettingsAppearanceSoloPrefs(ownerB);
  expect(uiFontFamily()).toBe("");
  expect(uiFontSize()).toBe(14);
  expect(codeFontSize()).toBe(14);
  expect(terminalFontSize()).toBe(13);
  expect(soloDefaultProject()).toBe("");
  expect(soloIdleArchiveDays()).toBeNull();

  // Reload Account A restores every persisted font & Solo task pref
  resetSettingsAppearanceSoloPrefs();
  setActivePersistenceOwner(ownerA);
  await loadSettingsAppearanceSoloPrefs(ownerA);
  expect(uiFontFamily()).toBe('"HarmonyOS Sans SC"');
  expect(uiFontSize()).toBe(17);
  expect(codeFontFamily()).toBe('"JetBrains Mono"');
  expect(codeFontSize()).toBe(15);
  expect(terminalFontFamily()).toBe("Fira Code");
  expect(terminalFontSize()).toBe(16);
  expect(soloDefaultProject()).toBe("awb://alpha-project");
  expect(soloIdleArchiveDays()).toBe(30);

  // Rule 20: restoring all font prefs back to defaults removes the storage key completely
  resetUiFontFamilyPref(ownerA);
  resetCodeFontFamilyPref(ownerA);
  resetTerminalFontFamilyPref(ownerA);
  resetUiFontSizePref(ownerA);
  resetCodeFontSizePref(ownerA);
  resetTerminalFontSizePref(ownerA);
  await setSoloDefaultProjectPref("", ownerA);
  await setSoloIdleArchiveDaysPref("", ownerA);
  await new Promise((r) => setTimeout(r, 20));

  expect(await Storage.getItem(fontKeyA)).toBeNull();
  expect(await Storage.getItem(projKeyA)).toBeNull();
  expect(await Storage.getItem(archKeyA)).toBeNull();

  // Invalid idle archive days ignored
  expect(IDLE_ARCHIVE_DAYS).toEqual([7, 14, 30, 90, 180]);
  expect(parseIdleArchiveDays("15")).toBeNull();
  expect(parseIdleArchiveDays("90")).toBe(90);

  setActivePersistenceOwner(null);
  resetSettingsAppearanceSoloPrefs();
});

test("M5 Batch 2 layout reset, default project new-session routing, idle archive sweep, and settings search", async () => {
  const owner = "cp.test|acct-m5b2-layout";
  setActivePersistenceOwner(owner);
  const rsbKey = scopedStorageKey("rsbOpenTabs", owner)!;
  await Storage.setItem(rsbKey, JSON.stringify(["files"]));

  // Dirty all panel layout dimensions & modes
  leftSidebarCollapsed.set(true);
  leftSidebarRail.set(true);
  leftSidebarWidth.set(340);
  rightSidebarWidth.set(520);
  rightSidebarMaximized.set(true);
  rightSidebarOpen.set(false);
  rightSidebarDetached.set(true);
  rightSidebarWindowOpen.set(true);
  popoutTabIds.set(["files"]);
  openRightSidebarTabs.set(["files"]);
  setTerminalDockMode("sidebar");
  terminalBottomOpen.set(true);
  terminalBottomHeight.set(420);

  const result = await resetPanelLayoutAction(owner);
  expect(result).toEqual({ persisted: true });
  expect(leftSidebarCollapsed()).toBe(false);
  expect(leftSidebarRail()).toBe(false);
  expect(leftSidebarWidth()).toBe(DEFAULT_LEFT_SIDEBAR_WIDTH);
  expect(rightSidebarWidth()).toBe(DEFAULT_RIGHT_SIDEBAR_WIDTH);
  expect(rightSidebarMaximized()).toBe(false);
  expect(rightSidebarOpen()).toBe(true);
  expect(rightSidebarDetached()).toBe(false);
  expect(rightSidebarWindowOpen()).toBe(false);
  expect(popoutTabIds()).toEqual([]);
  expect(openRightSidebarTabs()).toEqual([...DEFAULT_OPEN_RSB_TABS]);
  expect(terminalDockMode()).toBe(TERMINAL_DOCK_DEFAULT);
  expect(terminalBottomOpen()).toBe(false);
  expect(terminalBottomHeight()).toBe(TERMINAL_DOCK_DEFAULT_HEIGHT);
  expect(await Storage.getItem(rsbKey)).toBeNull();

  // Resetting layout reports persisted: false whenever any Storage write rejects
  const failedPersist = await resetPanelLayoutAction(owner, {
    setItem: async (key) => {
      if (key === "beatrice.terminal.dockMode") throw new Error("disk full");
    },
    removeItem: async () => undefined,
  });
  expect(failedPersist).toEqual({ persisted: false });

  // Solo default project routing on blank createSoloSession() uncollapses target workspace
  const now = 1_800_000_000_000;
  workspaces.set([
    { id: "ws-1", name: "one", kind: "awb", rootUri: "awb://one", updatedAt: now },
    { id: "ws-2", name: "two", kind: "ssh", rootUri: "ssh://box/srv/two", updatedAt: now },
  ]);
  activeWorkspaceId.set("ws-1");
  collapsedWorkspaceIds.set({ "ws-2": true });
  expect(resolveDefaultWorkspaceIdForNewSoloSession(workspaces(), "ssh://box/srv/two")).toBe("ws-2");
  expect(resolveDefaultWorkspaceIdForNewSoloSession(workspaces(), "awb://deleted")).toBeNull();

  await setSoloDefaultProjectPref("ssh://box/srv/two", owner);
  sessions.set([]);
  createSoloSession();
  expect(sessions()[0]?.workspaceId).toBe("ws-2");
  expect(activeWorkspaceId()).toBe("ws-2");
  expect(collapsedWorkspaceIds()["ws-2"]).toBe(false);

  // Explicit workspaceId still overrides defaultProject
  createSoloSession("ws-1");
  expect(sessions()[0]?.workspaceId).toBe("ws-1");

  // Full upstream idle-archive protection set (active, pinned, already-archived, fresh,
  // streaming, queued input, incomplete goal, worktree, and zero-user-message sessions)
  const dayMs = 24 * 60 * 60 * 1000;
  const candidateIds = findIdleSoloSessionIdsToArchive(
    [
      { id: "s-active", archived: false, pinned: false, updatedAt: now - 40 * dayMs },
      { id: "s-pinned", archived: false, pinned: true, updatedAt: now - 40 * dayMs },
      { id: "s-already", archived: true, pinned: false, updatedAt: now - 40 * dayMs },
      { id: "s-fresh", archived: false, pinned: false, updatedAt: now - 3 * dayMs },
      {
        id: "s-goal-open",
        archived: false,
        pinned: false,
        updatedAt: now - 40 * dayMs,
        goal: { objective: "Finish migration", status: "active", updatedAt: now - 40 * dayMs },
      },
      {
        id: "s-worktree",
        archived: false,
        pinned: false,
        updatedAt: now - 40 * dayMs,
        worktreeBranch: "feat/x",
      },
      { id: "s-queued", archived: false, pinned: false, updatedAt: now - 40 * dayMs },
      { id: "s-empty", archived: false, pinned: false, updatedAt: now - 40 * dayMs },
      {
        id: "s-stale",
        archived: false,
        pinned: false,
        updatedAt: now - 15 * dayMs,
        goal: { objective: "Done", status: "complete", updatedAt: now - 15 * dayMs },
      },
    ],
    14,
    {
      protectedIds: new Set(["s-active"]),
      queuedSessionIds: new Set(["s-queued"]),
      sessionsWithUserMessage: new Set([
        "s-active",
        "s-pinned",
        "s-already",
        "s-fresh",
        "s-goal-open",
        "s-worktree",
        "s-queued",
        "s-stale",
      ]),
    },
    now,
  );
  expect(candidateIds).toEqual(["s-stale"]);

  // Sweep action respects streaming message, queued input, blank session, and active session
  sessions.set([
    {
      id: "s-act",
      workspaceId: "ws-1",
      title: "Active",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      pinned: false,
      archived: false,
      updatedAt: now - 40 * dayMs,
    },
    {
      id: "s-stream",
      workspaceId: "ws-1",
      title: "Streaming",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      pinned: false,
      archived: false,
      updatedAt: now - 40 * dayMs,
    },
    {
      id: "s-queue",
      workspaceId: "ws-1",
      title: "Queued",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      pinned: false,
      archived: false,
      updatedAt: now - 40 * dayMs,
    },
    {
      id: "s-blank",
      workspaceId: "ws-1",
      title: "Blank",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      pinned: false,
      archived: false,
      updatedAt: now - 40 * dayMs,
    },
    {
      id: "s-old",
      workspaceId: "ws-1",
      title: "Old",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      pinned: false,
      archived: false,
      updatedAt: now - 40 * dayMs,
    },
  ]);
  messagesBySession.set({
    "s-act": [{ id: "m1", sessionId: "s-act", role: "user", content: "hi", createdAt: now - 40 * dayMs }],
    "s-stream": [
      { id: "m2", sessionId: "s-stream", role: "user", content: "run", createdAt: now - 40 * dayMs },
      { id: "m3", sessionId: "s-stream", role: "assistant", content: "...", streaming: true, createdAt: now - 40 * dayMs },
    ],
    "s-queue": [{ id: "m4", sessionId: "s-queue", role: "user", content: "q", createdAt: now - 40 * dayMs }],
    "s-blank": [],
    "s-old": [{ id: "m5", sessionId: "s-old", role: "user", content: "done", createdAt: now - 40 * dayMs }],
  });
  queuedMessagesBySession.set({
    "s-queue": [{ id: "q1", text: "next", createdAt: now - 40 * dayMs }],
  });
  activeSessionId.set("s-act");
  await setSoloIdleArchiveDaysPref("30", owner);
  const swept = sweepIdleSoloSessionsAction(now);
  expect(swept).toEqual(["s-old"]);
  expect(sessions().find((s) => s.id === "s-old")?.archived).toBe(true);
  expect(sessions().find((s) => s.id === "s-act")?.archived).toBe(false);
  expect(sessions().find((s) => s.id === "s-stream")?.archived).toBe(false);
  expect(sessions().find((s) => s.id === "s-queue")?.archived).toBe(false);
  expect(sessions().find((s) => s.id === "s-blank")?.archived).toBe(false);
  queuedMessagesBySession.set({});

  // Serialized font write queue preserves final Rule-20 removal under rapid burst writes
  setUiFontSizePref(15, owner);
  setUiFontSizePref(18, owner);
  setUiFontSizePref(DEFAULT_UI_FONT_SIZE, owner);
  await flushFontWritesForTests();
  expect(await Storage.getItem(scopedStorageKey("pref.appearance.fonts", owner)!)).toBeNull();

  // Idle sweep scheduler runs periodically while enabled and cleans up on stop/reset
  let tickCount = 0;
  startIdleArchiveSweepScheduler(() => {
    tickCount += 1;
  }, 15);
  await new Promise((r) => setTimeout(r, 40));
  stopIdleArchiveSweepScheduler();
  expect(tickCount).toBeGreaterThanOrEqual(1);

  // Settings deep search indexes M5 Batch 2 sections
  expect(searchSettingsSections("字体").some((e) => e.id === "fonts")).toBe(true);
  expect(searchSettingsSections("恢复默认布局").some((e) => e.id === "layout-reset")).toBe(true);
  expect(searchSettingsSections("自动归档").some((e) => e.id === "solo-tasks")).toBe(true);

  await setSoloDefaultProjectPref("", owner);
  await setSoloIdleArchiveDaysPref("", owner);
  setActivePersistenceOwner(null);
  resetSettingsAppearanceSoloPrefs();
});

test("M5 Batch 2 UI harness: FontFamilyPicker presets/custom/reset, font size input, LayoutResetControl, and SoloTaskPreferencesSection", async () => {
  const app = await open("./fixtures/settingsAppearanceSoloHarness.tsx", {
    width: 960,
    height: 920,
    platform: "macos",
  });
  await app.waitFor("id:m5-batch2-harness");

  // 1) FontFamilyPicker: select preset, apply quoted custom value (unquoted on trigger), then reset
  await app.press("id:settings-font-ui-family-trigger");
  await app.waitFor("id:settings-font-ui-family-preset-harmonyOS");
  await app.press("id:settings-font-ui-family-preset-harmonyOS");
  expect(app.texts().join("\n")).toContain("鸿蒙字体");

  await app.press("id:settings-font-ui-family-trigger");
  await app.waitFor("id:settings-font-ui-family-custom-input");
  await app.clear("id:settings-font-ui-family-custom-input");
  await app.type("id:settings-font-ui-family-custom-input", '"My Custom Font"');
  await app.press("id:settings-font-ui-family-custom-apply");
  expect(app.texts().join("\n")).toContain("My Custom Font");

  await app.press("id:settings-font-ui-family-reset");
  expect(app.texts().join("\n")).toContain("Inter（默认）");

  // 2) Code font size numeric input + reset button
  await app.clear("id:settings-font-code-size-input");
  await app.type("id:settings-font-code-size-input", "18");
  await app.submit("id:settings-font-code-size-input");
  expect(app.value("id:settings-font-code-size-input")).toBe("18");
  await app.press("id:settings-font-code-size-reset");
  expect(app.value("id:settings-font-code-size-input")).toBe("14");

  // 3) LayoutResetControl: success toast and failure toast branch
  await app.press("id:settings-layout-reset-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("已恢复默认面板布局"), { timeout: 2000 });

  await app.press("id:harness-toggle-reset-fail");
  await app.press("id:settings-layout-reset-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("无法恢复默认面板布局"), { timeout: 2000 });

  // 4) SoloTaskPreferencesSection: select default project & idle archive days (triggers sweep)
  await app.press("id:settings-solo-default-project-trigger");
  await app.waitFor("id:settings-solo-default-project-opt-awb___alpha-project");
  await app.press("id:settings-solo-default-project-opt-awb___alpha-project");
  expect(app.texts().join("\n")).toContain("alpha-project");

  await app.press("id:settings-solo-idle-archive-trigger");
  await app.waitFor("id:settings-solo-idle-archive-opt-30");
  await app.press("id:settings-solo-idle-archive-opt-30");
  await app.waitUntil(() => app.texts().join("\n").includes("sweeps:1"), { timeout: 2000 });
  expect(app.texts().join("\n")).toContain("闲置 30 天");

  // Clean up persisted harness selections
  await app.press("id:settings-solo-default-project-trigger");
  await app.waitFor("id:settings-solo-default-project-opt-default");
  await app.press("id:settings-solo-default-project-opt-default");
  await app.press("id:settings-solo-idle-archive-trigger");
  await app.waitFor("id:settings-solo-idle-archive-opt-default");
  await app.press("id:settings-solo-idle-archive-opt-default");
});
