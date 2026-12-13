import { expect, test } from "nsh/test";
import {
  __resetCredentialStoreBannerDismissForTest,
  awbOfflineBannerDismissed,
  credentialStoreDismissedInProcess,
  isStorageErrorLikelyCredentialFailure,
  MAC_LOCAL_NETWORK_SETTINGS_URL,
  resetShellBannersTransientState,
  resolveCredentialStoreStepKeys,
  shouldResetOfflineBannerDismiss,
  shouldShowAwbOfflineBanner,
  shouldShowCredentialStoreBanner,
} from "../components/layout/shellBannersModel";
import {
  applyRightSidebarDetachedPref,
  applyRightSidebarLastOpenPref,
  closeAllPopoutTabs,
  closeWholeSidebarWindowOnly,
  detachSingleRightSidebarTab,
  detachWholeRightSidebar,
  filterInlineRightSidebarTabs,
  mergeBackSingleRightSidebarTab,
  mergeBackWholeRightSidebar,
  openDetachedWholeSidebarWindow,
  popoutActiveTabId,
  popoutTabIds,
  resetSidebarWindowState,
  resolveEffectiveTabFromList,
  resolveRightSidebarInlineVisible,
  resolveRightSidebarToggleState,
  resolveSidebarWindowLeftInset,
  restoreDetachedSidebarWindowIfNeeded,
  rightSidebarDetached,
  rightSidebarLastOpenPref,
  rightSidebarWindowOpen,
  SIDEBAR_WINDOW_DEFAULT_LEFT_INSET,
  SIDEBAR_WINDOW_MAC_LEFT_INSET,
} from "../components/layout/sidebarWindowModel";
import { MAC_RIGHT_THREE_TOGGLES_WIDTH } from "../components/layout/chromeLayoutModel";
import { setAppLocale, tr, trVars } from "../i18n";

test("CredentialStoreBanner model enforces platform steps, {appTitle} interpolation, and in-process dismiss recovery", () => {
  __resetCredentialStoreBannerDismissForTest();

  // macOS prepends Keychain Access inspection; non-macOS has Restart -> Relogin
  expect(resolveCredentialStoreStepKeys(true)).toEqual([
    "credentialStore.dialog.stepMacKeychain",
    "credentialStore.dialog.stepRestart",
    "credentialStore.dialog.stepRelogin",
  ]);
  expect(resolveCredentialStoreStepKeys(false)).toEqual([
    "credentialStore.dialog.stepRestart",
    "credentialStore.dialog.stepRelogin",
  ]);

  // Verify i18n interpolation uses {appTitle} cleanly in both locales
  const prevLocale = tr("app.title");
  setAppLocale("en-US");
  expect(trVars("credentialStore.dialog.stepRestart", { appTitle: tr("app.title") })).toContain(
    prevLocale,
  );
  setAppLocale("zh-CN");
  expect(trVars("credentialStore.dialog.stepRestart", { appTitle: tr("app.title") })).toContain(
    tr("app.title"),
  );

  // Process-level dismiss lifecycle
  expect(shouldShowCredentialStoreBanner(false, false)).toBe(false);
  expect(shouldShowCredentialStoreBanner(true, false)).toBe(true);
  credentialStoreDismissedInProcess.set(true);
  expect(shouldShowCredentialStoreBanner(true, credentialStoreDismissedInProcess())).toBe(false);
  __resetCredentialStoreBannerDismissForTest();
  expect(credentialStoreDismissedInProcess()).toBe(false);

  // Storage failure classifier ignores JSON SyntaxError
  expect(isStorageErrorLikelyCredentialFailure(new SyntaxError("bad json"))).toBe(false);
  expect(isStorageErrorLikelyCredentialFailure(new Error("Keychain access denied"))).toBe(true);
  expect(isStorageErrorLikelyCredentialFailure(null)).toBe(false);
});

test("AwbOfflineBanner model gates Demo mode, resets dismiss on reconnect, and preserves exact macOS Local Network URI", () => {
  resetShellBannersTransientState();

  expect(MAC_LOCAL_NETWORK_SETTINGS_URL).toBe(
    "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?privacy-localnetwork",
  );

  expect(
    shouldShowAwbOfflineBanner({ mode: "demo", connectionState: "offline", dismissed: false }),
  ).toBe(false);
  expect(
    shouldShowAwbOfflineBanner({ mode: "real", connectionState: "connected", dismissed: false }),
  ).toBe(false);
  expect(
    shouldShowAwbOfflineBanner({ mode: "real", connectionState: "offline", dismissed: false }),
  ).toBe(true);
  expect(
    shouldShowAwbOfflineBanner({ mode: "real", connectionState: "reconnecting", dismissed: false }),
  ).toBe(true);
  expect(
    shouldShowAwbOfflineBanner({ mode: "real", connectionState: "offline", dismissed: true }),
  ).toBe(false);

  expect(shouldResetOfflineBannerDismiss("connected")).toBe(true);
  expect(shouldResetOfflineBannerDismiss("offline")).toBe(false);
  expect(shouldResetOfflineBannerDismiss("reconnecting")).toBe(false);

  awbOfflineBannerDismissed.set(true);
  resetShellBannersTransientState();
  expect(awbOfflineBannerDismissed()).toBe(false);
});

test("sidebarWindowModel manages whole-sidebar detach, OS close vs merge-back, cold-restart restore, and logout cleanup", () => {
  resetSidebarWindowState({ clearDetachedPref: true });

  expect(MAC_RIGHT_THREE_TOGGLES_WIDTH).toBe(100);
  expect(resolveSidebarWindowLeftInset({ isMac: true, isFullscreen: false })).toBe(
    SIDEBAR_WINDOW_MAC_LEFT_INSET,
  );
  expect(resolveSidebarWindowLeftInset({ isMac: true, isFullscreen: true })).toBe(
    SIDEBAR_WINDOW_DEFAULT_LEFT_INSET,
  );
  expect(resolveSidebarWindowLeftInset({ isMac: false, isFullscreen: false })).toBe(
    SIDEBAR_WINDOW_DEFAULT_LEFT_INSET,
  );

  // Off-desktop gracefully rejects detach
  expect(detachWholeRightSidebar({ desktopAvailable: false })).toBe(false);
  expect(rightSidebarDetached()).toBe(false);

  // Detach on desktop exits maximize, persists (true, true), hides inline sidebar
  let exitedMaximize = false;
  const persisted: Array<{ detached?: boolean; lastOpen?: boolean }> = [];
  expect(
    detachWholeRightSidebar({
      desktopAvailable: true,
      onExitMaximize: () => {
        exitedMaximize = true;
      },
      onPersist: (detached, lastOpen) => persisted.push({ detached, lastOpen }),
    }),
  ).toBe(true);
  expect(exitedMaximize).toBe(true);
  expect(rightSidebarDetached()).toBe(true);
  expect(rightSidebarWindowOpen()).toBe(true);
  expect(persisted[0]).toEqual({ detached: true, lastOpen: true });
  expect(
    resolveRightSidebarInlineVisible({
      rightSidebarOpen: true,
      rightSidebarDetached: rightSidebarDetached(),
      appMode: "solo",
      soloView: "chat",
    }),
  ).toBe(false);
  expect(
    resolveRightSidebarToggleState({
      rightSidebarOpen: true,
      rightSidebarDetached: rightSidebarDetached(),
      rightSidebarWindowOpen: rightSidebarWindowOpen(),
    }),
  ).toEqual({ collapsed: false, mode: "detached-window" });

  // OS close X closes window without clearing detached pref; toggle re-opens detached window
  closeWholeSidebarWindowOnly({
    onPersistLastOpen: (lastOpen) => persisted.push({ lastOpen }),
  });
  expect(rightSidebarDetached()).toBe(true);
  expect(rightSidebarWindowOpen()).toBe(false);
  expect(
    resolveRightSidebarToggleState({
      rightSidebarOpen: true,
      rightSidebarDetached: rightSidebarDetached(),
      rightSidebarWindowOpen: rightSidebarWindowOpen(),
    }),
  ).toEqual({ collapsed: true, mode: "detached-window" });

  expect(
    openDetachedWholeSidebarWindow({
      desktopAvailable: true,
      onPersistLastOpen: (lastOpen) => persisted.push({ lastOpen }),
    }),
  ).toBe(true);
  expect(rightSidebarWindowOpen()).toBe(true);

  // Logout closes open secondary windows immediately without leaving orphans
  resetSidebarWindowState();
  expect(rightSidebarWindowOpen()).toBe(false);
  expect(rightSidebarDetached()).toBe(true);

  // Cold-restart hydration restores window regardless of preference hydration order
  resetSidebarWindowState({ clearDetachedPref: true });
  applyRightSidebarLastOpenPref(true);
  expect(rightSidebarWindowOpen()).toBe(false);
  applyRightSidebarDetachedPref(true);
  expect(rightSidebarWindowOpen()).toBe(true);

  resetSidebarWindowState({ clearDetachedPref: true });
  applyRightSidebarDetachedPref(true);
  applyRightSidebarLastOpenPref(false);
  restoreDetachedSidebarWindowIfNeeded(true);
  expect(rightSidebarWindowOpen()).toBe(false);
  expect(rightSidebarLastOpenPref()).toBe(false);

  // Merge back restores inline right sidebar and clears prefs
  let inlineOpened = false;
  mergeBackWholeRightSidebar({
    onPersist: (detached, lastOpen) => persisted.push({ detached, lastOpen }),
    onEnsureInlineOpen: () => {
      inlineOpened = true;
    },
  });
  expect(inlineOpened).toBe(true);
  expect(rightSidebarDetached()).toBe(false);
  expect(rightSidebarWindowOpen()).toBe(false);
});

test("sidebarWindowModel enforces single-owner tab exclusion for SidebarTabWindowLayout popouts", () => {
  resetSidebarWindowState({ clearDetachedPref: true });

  const allTabs = [
    { id: "terminal" as const },
    { id: "diff" as const },
    { id: "files" as const },
  ];

  expect(detachSingleRightSidebarTab("files", { desktopAvailable: false })).toBe(false);
  expect(detachSingleRightSidebarTab("files", { desktopAvailable: true })).toBe(true);
  expect(popoutTabIds()).toEqual(["files"]);
  expect(popoutActiveTabId()).toBe("files");

  // Inline sidebar excludes popped-out tab so it is never double-mounted
  const remainingInline = filterInlineRightSidebarTabs(allTabs, popoutTabIds());
  expect(remainingInline.map((t) => t.id)).toEqual(["terminal", "diff"]);
  expect(resolveEffectiveTabFromList("files", remainingInline.map((t) => t.id))).toBe("terminal");

  // Detaching second tab focuses it; merging back restores and focuses in main
  expect(detachSingleRightSidebarTab("diff", { desktopAvailable: true })).toBe(true);
  expect(popoutTabIds()).toEqual(["files", "diff"]);
  expect(popoutActiveTabId()).toBe("diff");

  let focusedMain: string | null = null;
  mergeBackSingleRightSidebarTab("diff", {
    onFocusInMain: (id) => {
      focusedMain = id;
    },
  });
  expect(focusedMain).toBe("diff");
  expect(popoutTabIds()).toEqual(["files"]);
  expect(popoutActiveTabId()).toBe("files");

  closeAllPopoutTabs();
  expect(popoutTabIds()).toEqual([]);
  expect(popoutActiveTabId()).toBe(null);
});

test("M1 Batch 3 audit regressions: CredentialStore help modal Escape/hasOpenModal, logout reset, detached wake-up, and terminal single-host invariant", async () => {
  const { handleGlobalEscape } = await import("../app/shortcuts");
  const {
    credentialStoreUnavailable,
    ensureRightSidebarVisible,
    hasOpenModal,
    isRightSidebarCurrentlyVisible,
    resetAccountScopedStores,
    rightSidebarOpen,
    rightSidebarTab,
    toggleRightSidebarOrDetachedWindow,
  } = await import("../state/appStore");
  const {
    credentialStoreHelpOpen,
    closeCredentialStoreHelpDialog,
  } = await import("../components/layout/shellBannersModel");
  const {
    moveTerminalDock,
    terminalPanelVisible,
  } = await import("../state/app/terminalDockActions");
  const {
    clearAllWorkspaceTerminals,
    ensureWorkspaceTerminalTab,
    setTerminalDockMode,
  } = await import("../state/terminalDockStore");

  // 1) CredentialStoreBanner help dialog integrates into hasOpenModal and Escape precedence
  resetAccountScopedStores();
  credentialStoreUnavailable.set(true);
  credentialStoreHelpOpen.set(true);
  expect(hasOpenModal()).toBe(true);
  expect(handleGlobalEscape()).toBe("credential-store-help");
  expect(credentialStoreHelpOpen()).toBe(false);
  expect(hasOpenModal()).toBe(false);

  // 2) Account reset / logout clears process-level credentialStoreDismissedInProcess & helpOpen
  credentialStoreDismissedInProcess.set(true);
  credentialStoreHelpOpen.set(true);
  resetAccountScopedStores();
  expect(credentialStoreDismissedInProcess()).toBe(false);
  expect(credentialStoreHelpOpen()).toBe(false);
  closeCredentialStoreHelpDialog();
  credentialStoreUnavailable.set(false);

  // 3) Detached sidebar wake-up (ensureRightSidebarVisible) & toggleRightSidebarOrDetachedWindow
  resetSidebarWindowState({ clearDetachedPref: true });
  rightSidebarOpen.set(true);
  detachWholeRightSidebar({ desktopAvailable: true });
  closeWholeSidebarWindowOnly();
  expect(isRightSidebarCurrentlyVisible()).toBe(false);
  expect(ensureRightSidebarVisible("savepoints", { desktopAvailable: false })).toBe(false);
  expect(ensureRightSidebarVisible("savepoints", { desktopAvailable: true })).toBe(true);
  expect(rightSidebarTab()).toBe("savepoints");
  expect(rightSidebarWindowOpen()).toBe(true);
  expect(isRightSidebarCurrentlyVisible()).toBe(true);

  expect(toggleRightSidebarOrDetachedWindow({ desktopAvailable: true })).toBe(true);
  expect(rightSidebarWindowOpen()).toBe(false);
  expect(toggleRightSidebarOrDetachedWindow({ desktopAvailable: true })).toBe(true);
  expect(rightSidebarWindowOpen()).toBe(true);

  // 4) Terminal single-host invariant: right-docked terminalPanelVisible follows detached window;
  //    switching to bottom dock closes any popped-out terminal tab so it never double-mounts.
  clearAllWorkspaceTerminals();
  setTerminalDockMode("sidebar");
  ensureWorkspaceTerminalTab("awb://default");
  rightSidebarTab.set("terminal");
  expect(terminalPanelVisible()).toBe(true);
  closeWholeSidebarWindowOnly();
  expect(terminalPanelVisible()).toBe(false);

  mergeBackWholeRightSidebar({ onEnsureInlineOpen: () => rightSidebarOpen.set(true) });
  detachSingleRightSidebarTab("terminal", { desktopAvailable: true });
  expect(popoutTabIds()).toEqual(["terminal"]);
  expect(terminalPanelVisible()).toBe(true);
  moveTerminalDock("bottom");
  expect(popoutTabIds()).toEqual([]);
  clearAllWorkspaceTerminals();
  resetSidebarWindowState({ clearDetachedPref: true });
});

