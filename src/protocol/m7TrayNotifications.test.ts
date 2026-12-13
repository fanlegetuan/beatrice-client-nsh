import type { NotificationPermission, NotificationPress, ShowNotificationOptions } from "nsh";
import type { TrayOptions, WindowMode, WindowRef, WindowState } from "nsh/desktop";
import { expect, open, test } from "nsh/test";
import {
  attachNotificationPressListener,
  clearNotificationsOnSignOut,
  decodeNotificationTarget,
  encodeNotificationTarget,
  notificationPermissionState,
  notifySoloSessionEvent,
  notifyTeamInboxItems,
  pendingNotificationDeepLink,
  requestNotificationPermissionAction,
  resetNotificationsControllerForTesting,
  seedSeenTeamInboxItems,
  sendTestNotificationAction,
  setNotificationsHostBridgeForTesting,
  shouldDispatchOsNotification,
  syncAppNotificationBadge,
  type NotificationDeepLinkTarget,
  type NotificationsHostBridge,
} from "../app/notificationsController";
import {
  attachSystemTray,
  buildSystemTrayMenu,
  commitWindowsCloseBehaviorChoice,
  computeQuitModeForPlatform,
  dismissWindowsCloseBehaviorPrompt,
  hideMainWindowToTray,
  isMainWindowHiddenToTray,
  openWindowsCloseBehaviorPrompt,
  performMainWindowAppQuit,
  requestTrayQuit,
  resetTrayControllerState,
  restoreMainWindowFromTray,
  setTrayHostBridgeForTesting,
  systemTrayActive,
  systemTrayError,
  windowsCloseBehaviorDialogOpen,
  type TrayHostBridge,
} from "../app/trayController";
import { resolveWindowCloseAction } from "../components/layout/chromeLayoutModel";
import {
  chibiNotifyMode,
  resetSettingsGeneralPrefs,
  setChibiNotifyMode,
  setWindowsCloseBehaviorPref,
  windowsCloseBehavior,
} from "../features/settings/settingsGeneralModel";
import { initI18n } from "../i18n";
import { isStreaming } from "../state/app/coreSignals";
import type { TeamInboxEntry } from "../transport/types";

initI18n();

function createMockWindow(initialMode: WindowMode = "normal"): {
  win: WindowRef;
  calls: string[];
  emitMode: (mode: WindowMode) => void;
} {
  let mode: WindowMode = initialMode;
  let minimized = false;
  let visible = true;
  let focused = true;
  const calls: string[] = [];
  const modeListeners = new Set<(e: { mode: WindowMode; minimized: boolean }) => void>();

  const state = (): WindowState => ({
    mode,
    minimized,
    visible,
    focused,
    bounds: { origin: { x: 80, y: 80 }, size: { width: 1200, height: 800 } },
    contentBounds: { origin: { x: 80, y: 80 }, size: { width: 1200, height: 800 } },
    placement: { mode, bounds: { origin: { x: 80, y: 80 }, size: { width: 1200, height: 800 } } },
    display: null,
    scaleFactor: 1,
  });

  const win = {
    id: "main",
    main: true,
    parent: null,
    state,
    titleBar: () => ({ height: 0, left: 0, right: 0 }),
    set: () => {},
    show: () => {
      visible = true;
      calls.push("show");
    },
    hide: () => {
      visible = false;
      focused = false;
      calls.push("hide");
    },
    focus: () => {
      focused = true;
      calls.push("focus");
    },
    close: () => {
      calls.push("close");
    },
    minimize: () => {
      minimized = true;
      calls.push("minimize");
    },
    restore: () => {
      minimized = false;
      calls.push("restore");
    },
    setMode: (next: WindowMode) => {
      mode = next;
      calls.push(`setMode:${next}`);
      for (const fn of modeListeners) fn({ mode, minimized });
    },
    setBounds: () => {},
    setPlacement: () => {},
    center: () => {},
    requestAttention: () => {},
    on: (event: string, listener: (e: { mode: WindowMode; minimized: boolean }) => void) => {
      if (event === "modeChange") {
        modeListeners.add(listener);
        return () => modeListeners.delete(listener);
      }
      return () => {};
    },
  } as unknown as WindowRef;

  return {
    win,
    calls,
    emitMode: (next) => {
      mode = next;
      for (const fn of modeListeners) fn({ mode, minimized });
    },
  };
}

test("M7 Batch 2 System Tray: close-behavior routing, fullscreen-safe hide-to-tray, reopen, and active-turn quit confirmation", async () => {
  resetTrayControllerState();
  resetSettingsGeneralPrefs();
  isStreaming.set(false);

  // 1. resolveWindowCloseAction Windows & non-Windows matrix
  expect(
    resolveWindowCloseAction({
      isSecondaryWindow: false,
      hasInFlightTurn: false,
      closing: false,
      platformOs: "windows",
      windowsCloseBehavior: null,
    }),
  ).toBe("prompt-close-behavior");
  expect(
    resolveWindowCloseAction({
      isSecondaryWindow: false,
      hasInFlightTurn: true,
      closing: false,
      platformOs: "windows",
      windowsCloseBehavior: "tray",
    }),
  ).toBe("hide-to-tray");
  expect(
    resolveWindowCloseAction({
      isSecondaryWindow: false,
      hasInFlightTurn: true,
      closing: false,
      platformOs: "windows",
      windowsCloseBehavior: "quit",
    }),
  ).toBe("confirm-in-flight");
  expect(
    resolveWindowCloseAction({
      isSecondaryWindow: true,
      hasInFlightTurn: true,
      closing: false,
      platformOs: "windows",
      windowsCloseBehavior: "tray",
    }),
  ).toBe("close-immediate");
  expect(computeQuitModeForPlatform("windows", null, true)).toBe("explicit");
  expect(computeQuitModeForPlatform("windows", "tray", true)).toBe("explicit");
  expect(computeQuitModeForPlatform("windows", "quit", true)).toBe("platform");
  expect(computeQuitModeForPlatform("macos", "tray", true)).toBe("platform");

  // 2. Attach tray, test menu copy, hide from fullscreen, restore on reopen, and active-turn quit confirmation
  const mockWin = createMockWindow("fullScreen");
  const traySnapshots: Array<TrayOptions | null> = [];
  const quitModes: string[] = [];
  let quitCalled = 0;
  const reopenHook: { fn: (() => void) | null } = { fn: null };

  const bridge: TrayHostBridge = {
    isAvailable: true,
    platformOs: "windows",
    setTray: (opts) => {
      traySnapshots.push(opts);
    },
    setQuitMode: (m) => {
      quitModes.push(m);
    },
    quitApp: () => {
      quitCalled += 1;
    },
    getMainWindow: () => mockWin.win,
    onReopen: (fn) => {
      reopenHook.fn = fn;
      return () => {
        reopenHook.fn = null;
      };
    },
  };

  setTrayHostBridgeForTesting(bridge);
  try {
    const dispose = attachSystemTray();
    expect(systemTrayActive()).toBe(true);
    expect(traySnapshots[0]?.tooltip).toBeTruthy();
    expect(buildSystemTrayMenu().length).toBe(3); // Show + separator + Quit
    expect(quitModes[quitModes.length - 1]).toBe("explicit");

    // Fullscreen window must exit fullscreen BEFORE hiding (upstream windowsTrayLifecycle.ts:89-99)
    const hidden = await hideMainWindowToTray(mockWin.win);
    expect(hidden).toBe(true);
    expect(isMainWindowHiddenToTray()).toBe(true);
    expect(mockWin.calls).toEqual(["setMode:normal", "hide"]);

    // OS reopen restores hidden window
    reopenHook.fn?.();
    expect(isMainWindowHiddenToTray()).toBe(false);
    expect(mockWin.calls).toEqual(["setMode:normal", "hide", "show", "focus"]);

    // Tray creation error refuses to hide (prevents orphaning app without tray icon)
    systemTrayError.set(true);
    expect(await hideMainWindowToTray(mockWin.win)).toBe(false);
    systemTrayError.set(false);

    // First-close prompt dismiss does NOT persist a default
    openWindowsCloseBehaviorPrompt(mockWin.win);
    expect(windowsCloseBehaviorDialogOpen()).toBe(true);
    dismissWindowsCloseBehaviorPrompt();
    expect(windowsCloseBehaviorDialogOpen()).toBe(false);
    expect(windowsCloseBehavior()).toBe(null);

    // Explicit choice persists & synchronously updates quitMode
    openWindowsCloseBehaviorPrompt(mockWin.win);
    const chosenTarget = commitWindowsCloseBehaviorChoice("tray");
    expect(chosenTarget).toBe(mockWin.win);
    expect(windowsCloseBehavior()).toBe("tray");

    // Switching choice to "quit" synchronously flips quitMode back to "platform" and performMainWindowAppQuit quits app on Windows
    openWindowsCloseBehaviorPrompt(mockWin.win);
    commitWindowsCloseBehaviorChoice("quit");
    expect(quitModes[quitModes.length - 1]).toBe("platform");
    performMainWindowAppQuit(mockWin.win);
    expect(quitCalled).toBe(1);

    // Active turn blocks tray quit when user cancels confirmation
    isStreaming.set(true);
    let confirmCalls = 0;
    const aborted = await requestTrayQuit({
      confirmQuit: async () => {
        confirmCalls += 1;
        return false;
      },
    });
    expect(confirmCalls).toBe(1);
    expect(aborted).toBe(false);
    expect(quitCalled).toBe(1);

    // Confirming quit clears tray and calls Application.quit()
    const confirmed = await requestTrayQuit({ confirmQuit: async () => true });
    expect(confirmed).toBe(true);
    expect(quitCalled).toBe(2);
    expect(traySnapshots[traySnapshots.length - 1]).toBe(null);

    // Restore from minimized state
    mockWin.win.minimize();
    expect(restoreMainWindowFromTray(mockWin.win)).toBe(true);
    expect(mockWin.calls).toContain("restore");

    dispose();
    expect(systemTrayActive()).toBe(false);
  } finally {
    isStreaming.set(false);
    setTrayHostBridgeForTesting(null);
    resetTrayControllerState();
    resetSettingsGeneralPrefs();
  }
});

test("M7 Batch 2 OS Notifications: mode gating, baseline seeding, space mute, FIFO dedupe, press deep-link, badge sync, and sign-out clear", async () => {
  resetNotificationsControllerForTesting();
  resetSettingsGeneralPrefs();
  resetTrayControllerState();

  // 1. Target ID roundtrip & mode matrix
  const soloId = encodeNotificationTarget({ kind: "solo", sessionId: "sess/a:1", eventKind: "needs-reply" });
  expect(decodeNotificationTarget(soloId)).toEqual({
    kind: "solo",
    sessionId: "sess/a:1",
    eventKind: "needs-reply",
  });
  const teamId = encodeNotificationTarget({
    kind: "team-inbox",
    spaceId: "sp-1",
    issueId: "iss-9",
    itemId: "inb-77",
  });
  expect(decodeNotificationTarget(teamId)).toEqual({
    kind: "team-inbox",
    spaceId: "sp-1",
    issueId: "iss-9",
    itemId: "inb-77",
  });

  expect(shouldDispatchOsNotification("off", false, false)).toBe(false);
  expect(shouldDispatchOsNotification("always", true, true)).toBe(false);
  expect(shouldDispatchOsNotification("always", true, false)).toBe(true);
  expect(shouldDispatchOsNotification("unfocused", true, false)).toBe(false);
  expect(shouldDispatchOsNotification("unfocused", false, true)).toBe(true);

  // 2. Mock native Notifications host
  const shown: ShowNotificationOptions[] = [];
  const badges: number[] = [];
  let closeAllCount = 0;
  let permState: NotificationPermission = "default";
  let focused = false;
  const pressHook: { fn: ((p: NotificationPress) => void) | null } = { fn: null };

  const bridge: NotificationsHostBridge = {
    permission: async () => permState,
    requestPermission: async () => {
      permState = "granted";
      return permState;
    },
    show: async (opts) => {
      shown.push(opts);
      return true;
    },
    close: async () => {},
    closeAll: async () => {
      closeAllCount += 1;
    },
    setBadge: async (count) => {
      badges.push(count);
    },
    onPress: (fn) => {
      pressHook.fn = fn;
      return () => {
        pressHook.fn = null;
      };
    },
    isAppFocused: () => focused,
  };

  setNotificationsHostBridgeForTesting(bridge);
  try {
    expect(await requestNotificationPermissionAction()).toBe("granted");
    expect(notificationPermissionState()).toBe("granted");
    expect(await sendTestNotificationAction()).toBe(true);
    expect(shown.length).toBe(1);

    // Solo event dispatch + mute + eventId dedupe
    setChibiNotifyMode("always");
    expect(
      await notifySoloSessionEvent({
        sessionId: "sess-1",
        title: "Build Windows MSI",
        kind: "done",
        projectName: "beatrice-client-nsh",
        eventId: "ev-1",
        viewingSameTarget: false,
      }),
    ).toBe(true);
    expect(shown[shown.length - 1]?.title).toContain("beatrice-client-nsh");
    // Duplicate eventId suppressed
    expect(
      await notifySoloSessionEvent({
        sessionId: "sess-1",
        title: "Build Windows MSI",
        kind: "done",
        projectName: "beatrice-client-nsh",
        eventId: "ev-1",
        viewingSameTarget: false,
      }),
    ).toBe(false);
    // Muted session suppressed
    expect(
      await notifySoloSessionEvent({
        sessionId: "sess-muted",
        title: "Muted",
        kind: "error",
        muted: true,
        viewingSameTarget: false,
      }),
    ).toBe(false);

    // Unfocused mode suppresses while app is focused
    setChibiNotifyMode("unfocused");
    focused = true;
    expect(
      await notifySoloSessionEvent({
        sessionId: "sess-2",
        title: "Focused",
        kind: "needs-reply",
        viewingSameTarget: false,
      }),
    ).toBe(false);
    focused = false;

    // Team Inbox: first observation of unseeded space NEVER bursts old unreads (0)
    const prev: TeamInboxEntry[] = [
      {
        id: "inb-1",
        issue_id: "iss-1",
        identifier: "ENG-1",
        title: "Old",
        status_name: "Todo",
        priority: "medium",
        unread: true,
        summary: "Old summary",
        updated_at: "2026-12-13T00:00:00Z",
      },
    ];
    expect(await notifyTeamInboxItems({ spaceId: "sp-1", spaceName: "Core", prevItems: [], nextItems: prev })).toBe(0);

    // After baseline is seeded, only genuinely NEW unread items fire (inb-2 fires; inb-3 is already read)
    const next: TeamInboxEntry[] = [
      ...prev,
      {
        id: "inb-2",
        issue_id: "iss-2",
        identifier: "ENG-2",
        title: "New PR review",
        status_name: "In Review",
        priority: "high",
        unread: true,
        summary: "Please approve",
        updated_at: "2026-12-13T00:05:00Z",
      },
      {
        id: "inb-3",
        issue_id: "iss-3",
        identifier: "ENG-3",
        title: "Already read",
        status_name: "Done",
        priority: "low",
        unread: false,
        summary: "Done",
        updated_at: "2026-12-13T00:06:00Z",
      },
    ];
    expect(await notifyTeamInboxItems({ spaceId: "sp-1", spaceName: "Core", prevItems: prev, nextItems: next })).toBe(1);
    // SSE reconnect replay (even with empty prevItems) fires 0 notifications because baseline & seen IDs are recorded
    expect(await notifyTeamInboxItems({ spaceId: "sp-1", spaceName: "Core", prevItems: [], nextItems: next })).toBe(0);

    // Muted space suppresses new unread items (and records them so unmuting doesn't burst)
    const mutedArrival: TeamInboxEntry[] = [
      ...next,
      {
        id: "inb-4",
        issue_id: "iss-4",
        identifier: "ENG-4",
        title: "Muted update",
        status_name: "Todo",
        priority: "low",
        unread: true,
        summary: "Muted",
        updated_at: "2026-12-13T00:07:00Z",
      },
    ];
    expect(
      await notifyTeamInboxItems({
        spaceId: "sp-1",
        spaceName: "Core",
        prevItems: next,
        nextItems: mutedArrival,
        spaceMuted: true,
      }),
    ).toBe(0);

    // Space switch seeding prevents bursting existing unreads in another space
    seedSeenTeamInboxItems("sp-2", [
      {
        id: "inb-sp2-old",
        issue_id: "iss-20",
        identifier: "OPS-1",
        title: "Existing sp2",
        status_name: "Todo",
        priority: "medium",
        unread: true,
        summary: "Existing",
        updated_at: "2026-12-13T00:00:00Z",
      },
    ]);
    expect(
      await notifyTeamInboxItems({
        spaceId: "sp-2",
        spaceName: "Ops",
        prevItems: [],
        nextItems: [
          {
            id: "inb-sp2-old",
            issue_id: "iss-20",
            identifier: "OPS-1",
            title: "Existing sp2",
            status_name: "Todo",
            priority: "medium",
            unread: true,
            summary: "Existing",
            updated_at: "2026-12-13T00:00:00Z",
          },
        ],
      }),
    ).toBe(0);

    // Press listener decodes target & deep-links
    const navigated: NotificationDeepLinkTarget[] = [];
    const unsub = attachNotificationPressListener((t) => navigated.push(t));
    pressHook.fn?.({ id: teamId });
    expect(navigated).toEqual([
      { kind: "team-inbox", spaceId: "sp-1", issueId: "iss-9", itemId: "inb-77" },
    ]);
    unsub();

    // Badge dedupe & sign-out clear (closeAll + badge 0 + dedupe generation bump + pending deep-link clear)
    pendingNotificationDeepLink.set({ kind: "solo", sessionId: "sess-cold", eventKind: "done" });
    await syncAppNotificationBadge(3);
    await syncAppNotificationBadge(3);
    expect(badges).toEqual([3]);
    clearNotificationsOnSignOut();
    expect(pendingNotificationDeepLink()).toBe(null);
    await new Promise((r) => setTimeout(r, 15));
    expect(closeAllCount).toBe(1);
    expect(badges[badges.length - 1]).toBe(0);
    // After sign-out, same eventId can notify again for the next account
    expect(
      await notifySoloSessionEvent({
        sessionId: "sess-1",
        title: "Next account",
        kind: "done",
        eventId: "ev-1",
        viewingSameTarget: false,
      }),
    ).toBe(true);
  } finally {
    setNotificationsHostBridgeForTesting(null);
    resetNotificationsControllerForTesting();
    resetSettingsGeneralPrefs();
  }
});

test("M7 Batch 2 Headless UI E2E: WindowsCloseBehaviorDialog explicit choice vs dismiss & NotificationSection permission row", async () => {
  await using app = await open("./fixtures/m7PlatformHarness.tsx", {
    width: 1280,
    height: 860,
  });

  // 1. Windows first-close dialog: dismiss does NOT persist; explicit choice closes cleanly
  await app.press("id:m7-open-close-prompt");
  await app.waitFor("id:windows-close-behavior-dialog");
  expect(app.shows("id:windows-close-behavior-tray-btn")).toBe(true);
  expect(app.shows("id:windows-close-behavior-quit-btn")).toBe(true);
  await app.press("id:windows-close-behavior-dismiss");
  await new Promise((r) => setTimeout(r, 50));
  expect(app.shows("id:windows-close-behavior-dialog")).toBe(false);

  await app.press("id:m7-open-close-prompt");
  await app.waitFor("id:windows-close-behavior-dialog");
  await app.press("id:windows-close-behavior-tray-btn");
  await new Promise((r) => setTimeout(r, 50));
  expect(app.shows("id:windows-close-behavior-dialog")).toBe(false);

  // 2. NotificationSection permission status row toggles with mode (off hides permission row)
  await app.press("id:m7-tab-notifications");
  await app.waitFor("id:settings-notifications-section");
  expect(app.shows("id:settings-notifications-permission-row")).toBe(true);
  await app.press("id:settings-notifications-mode-off");
  await new Promise((r) => setTimeout(r, 50));
  expect(app.shows("id:settings-notifications-permission-row")).toBe(false);
  await app.press("id:settings-notifications-mode-always");
  await app.waitFor("id:settings-notifications-permission-row");
});
