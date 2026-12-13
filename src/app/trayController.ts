/**
 * Native System Tray & Windows Close-to-Tray controller (`M7 Batch 2`).
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/main/windowsTrayLifecycle.ts`
 *   - `client/apps/desktop/src/renderer/components/title-bar/WindowControls.tsx`
 *
 * AWB policy:
 *   - Explicitly approved for AWB desktop client: native system tray with Open / Quit menu,
 *     Windows first-close prompt ("Minimize to tray" vs "Quit"), fullscreen-safe hide-to-tray,
 *     and active-turn confirmation before quitting from the tray menu.
 *   - Strictly omits IM bots and Keep-Awake (AWB red lines).
 */
import { platform, signal, untracked } from "nsh";
import {
  Application,
  Tray,
  Window,
  isAvailable as isDesktopWindowAvailable,
  type MenuItem,
  type TrayOptions,
  type WindowRef,
} from "nsh/desktop";
import trayIconAsset from "../../assets/brand/cindy-avatar-account.png";
import { requestConfirm, showToast } from "../components/ui";
import {
  setWindowsCloseBehaviorPref,
  windowsCloseBehavior,
  type WindowsCloseBehavior,
} from "../features/settings/settingsGeneralModel";
import { currentLocale, tr } from "../i18n";
import { isStreaming } from "../state/app/coreSignals";
import { reportSilentError } from "../state/diagnosticsStore";
import { flushMainWindowPersistence } from "./windowStateModel";

export interface TrayHostBridge {
  isAvailable: boolean;
  platformOs: string;
  setTray(options: TrayOptions | null): void;
  setQuitMode(mode: "platform" | "lastWindowClosed" | "explicit"): void;
  quitApp(): void;
  getMainWindow(): WindowRef | null;
  onReopen(listener: () => void): () => void;
}

function createNativeTrayBridge(): TrayHostBridge {
  return {
    get isAvailable() {
      return isDesktopWindowAvailable;
    },
    get platformOs() {
      return platform.os;
    },
    setTray: (opts) => Tray.set(opts),
    setQuitMode: (mode) => Application.setQuitMode(mode),
    quitApp: () => Application.quit(),
    getMainWindow: () => Window.get("main"),
    onReopen: (listener) => Application.on("reopen", listener),
  };
}

let trayBridge: TrayHostBridge = createNativeTrayBridge();
let pendingCloseWindow: WindowRef | null = null;
let trayQuitPromptInFlight = false;

export const systemTrayActive = signal(false);
export const systemTrayError = signal(false);
export const isMainWindowHiddenToTray = signal(false);
export const windowsCloseBehaviorDialogOpen = signal(false);
export const windowsCloseBehaviorSaving = signal(false);

export function setTrayHostBridgeForTesting(bridge: TrayHostBridge | null): void {
  trayBridge = bridge ?? createNativeTrayBridge();
}

export function resetTrayControllerState(): void {
  pendingCloseWindow = null;
  trayQuitPromptInFlight = false;
  systemTrayActive.set(false);
  systemTrayError.set(false);
  isMainWindowHiddenToTray.set(false);
  windowsCloseBehaviorDialogOpen.set(false);
  windowsCloseBehaviorSaving.set(false);
}

/**
 * Restores and focuses the main window from the system tray (or minimized state).
 * Safe no-op when no main window handle is open.
 */
export function restoreMainWindowFromTray(explicitWin?: WindowRef | null): boolean {
  const win = explicitWin ?? trayBridge.getMainWindow();
  if (!win) return false;
  isMainWindowHiddenToTray.set(false);
  try {
    const st = win.state();
    if (st?.minimized) {
      win.restore();
    }
    win.show();
    win.focus();
    return true;
  } catch (err) {
    reportSilentError("tray.restoreWindow", err);
    return false;
  }
}

/**
 * Upstream `windowsTrayLifecycle.ts:89-99` (`hideWindowToWindowsTray`):
 * Flushes persisted geometry, exits fullscreen first if needed (waiting for `modeChange`
 * with a 600ms safety timeout), and hides the main window to the system tray.
 * Refuses to hide when tray creation failed so the app is never orphaned without a tray icon.
 */
export async function hideMainWindowToTray(explicitWin?: WindowRef | null): Promise<boolean> {
  if (systemTrayError() || (trayBridge.isAvailable && !systemTrayActive())) {
    showToast({
      title: tr("settings.windowBehavior.trayError.title"),
      description: tr("settings.windowBehavior.trayError.message"),
      tone: "error",
    });
    return false;
  }
  const win = explicitWin ?? trayBridge.getMainWindow();
  if (!win) return false;

  await flushMainWindowPersistence();

  try {
    const st = win.state();
    if (st?.mode === "fullScreen") {
      await new Promise<void>((resolve) => {
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const finish = (): void => {
          if (settled) return;
          settled = true;
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          unsub();
          resolve();
        };
        const unsub = win.on("modeChange", ({ mode }) => {
          if (mode !== "fullScreen") finish();
        });
        timer = setTimeout(finish, 600);
        try {
          win.setMode("normal");
        } catch {
          finish();
        }
      });
    }
    win.hide();
    isMainWindowHiddenToTray.set(true);
    return true;
  } catch (err) {
    reportSilentError("tray.hideWindow", err);
    return false;
  }
}

/**
 * Cleanly terminates the app from a main-window close on Windows/Linux (so neither an
 * explicit quit mode nor detached Right Sidebar windows leave the tray/process orphaned),
 * while preserving standard macOS main-window close semantics.
 */
export function performMainWindowAppQuit(
  winRef: WindowRef | null,
  onWindowClose?: () => void,
): void {
  if (onWindowClose) {
    onWindowClose();
    return;
  }
  const isWinOrLinux = trayBridge.platformOs === "windows" || trayBridge.platformOs === "linux";
  if (isWinOrLinux && trayBridge.isAvailable) {
    try {
      trayBridge.setTray(null);
      trayBridge.setQuitMode("platform");
    } catch (err) {
      reportSilentError("tray.clearBeforeWindowQuit", err);
    }
    try {
      winRef?.close();
    } catch {
      // Headless or already-closing window handle.
    }
    trayBridge.quitApp();
    return;
  }
  try {
    winRef?.close();
  } catch {
    // Non-desktop or headless surface without OS window handle.
  }
}

/**
 * Upstream `windowsTrayLifecycle.ts:102-105` (`requestWindowsTrayQuit`):
 * Quits directly while idle, or brings the window forward and confirms when an active
 * Solo turn is streaming so the user never silently aborts work in flight.
 */
export async function requestTrayQuit(options?: {
  confirmQuit?: () => Promise<boolean>;
}): Promise<boolean> {
  if (trayQuitPromptInFlight) return false;
  if (isStreaming()) {
    trayQuitPromptInFlight = true;
    try {
      restoreMainWindowFromTray();
      const confirmed = options?.confirmQuit
        ? await options.confirmQuit()
        : await requestConfirm({
            testID: "tray-quit-confirm-dialog",
            title: tr("titleBar.closeConfirm.title"),
            description: tr("titleBar.closeConfirm.description"),
            confirmLabel: tr("titleBar.closeConfirm.confirm"),
            cancelLabel: tr("titleBar.closeConfirm.cancel"),
            destructive: true,
          });
      if (!confirmed) return false;
    } finally {
      trayQuitPromptInFlight = false;
    }
  }
  await flushMainWindowPersistence();
  try {
    trayBridge.setTray(null);
    trayBridge.setQuitMode("platform");
  } catch (err) {
    reportSilentError("tray.clearBeforeQuit", err);
  }
  trayBridge.quitApp();
  return true;
}

/** Opens the Windows first-close behavior selection dialog (without persisting a default). */
export function openWindowsCloseBehaviorPrompt(winRef: WindowRef | null): void {
  pendingCloseWindow = winRef;
  windowsCloseBehaviorDialogOpen.set(true);
}

/** Dismisses the first-close dialog without saving a preference or closing the window. */
export function dismissWindowsCloseBehaviorPrompt(): void {
  if (windowsCloseBehaviorSaving()) return;
  pendingCloseWindow = null;
  windowsCloseBehaviorDialogOpen.set(false);
}

/**
 * Persists the user's explicit Windows close behavior choice (`"tray"` or `"quit"`),
 * immediately syncs OS quitMode without waiting for a reactive microtask, and returns
 * the target window so the caller can immediately execute the chosen action.
 */
export function commitWindowsCloseBehaviorChoice(choice: WindowsCloseBehavior): WindowRef | null {
  if (windowsCloseBehaviorSaving()) return null;
  windowsCloseBehaviorSaving.set(true);
  try {
    setWindowsCloseBehaviorPref(choice);
    if (trayBridge.isAvailable) {
      try {
        trayBridge.setQuitMode(
          computeQuitModeForPlatform(trayBridge.platformOs, choice, systemTrayActive()),
        );
      } catch (err) {
        reportSilentError("tray.syncQuitMode", err);
      }
    }
    const target = pendingCloseWindow ?? trayBridge.getMainWindow();
    pendingCloseWindow = null;
    windowsCloseBehaviorDialogOpen.set(false);
    return target;
  } finally {
    windowsCloseBehaviorSaving.set(false);
  }
}

export function buildSystemTrayMenu(): MenuItem[] {
  return [
    {
      label: tr("settings.windowBehavior.trayMenu.show"),
      onSelect: () => {
        restoreMainWindowFromTray();
      },
    },
    { type: "separator" },
    {
      label: tr("settings.windowBehavior.trayMenu.quit"),
      onSelect: () => {
        void requestTrayQuit();
      },
    },
  ];
}

export function computeQuitModeForPlatform(
  platformOs: string,
  closeBehavior: WindowsCloseBehavior | null,
  trayReady: boolean,
): "platform" | "explicit" {
  // On Windows, keep the app alive while the main window is hidden to the tray
  // (or while tray is enabled as default before first-close choice).
  if (platformOs === "windows" && trayReady && closeBehavior !== "quit") {
    return "explicit";
  }
  return "platform";
}

/**
 * Synchronously updates the OS tray icon/menu/tooltip and quit mode.
 * Intended to be called directly inside a top-level `effect()` (avoids nested effects).
 */
export function syncSystemTraySnapshot(): void {
  if (!trayBridge.isAvailable) {
    systemTrayActive.set(false);
    return;
  }
  // Read reactive signals so a top-level `effect(() => syncSystemTraySnapshot())` stays synced.
  void currentLocale();
  const closePref = windowsCloseBehavior();
  try {
    trayBridge.setTray({
      icon: trayIconAsset,
      tooltip: tr("app.title"),
      menu: buildSystemTrayMenu(),
      onClick: () => {
        restoreMainWindowFromTray();
      },
    });
    systemTrayActive.set(true);
    systemTrayError.set(false);
    trayBridge.setQuitMode(computeQuitModeForPlatform(trayBridge.platformOs, closePref, true));
  } catch (err) {
    systemTrayActive.set(false);
    systemTrayError.set(true);
    trayBridge.setQuitMode("platform");
    reportSilentError("tray.set", err);
  }
}

/**
 * Attaches the OS `reopen` listener and performs initial tray sync WITHOUT spawning a
 * nested `effect()`. Returns a clean unmount disposer that clears the tray & restores quitMode.
 */
export function attachSystemTray(): () => void {
  if (!trayBridge.isAvailable) {
    systemTrayActive.set(false);
    return () => {};
  }
  const unsubReopen = trayBridge.onReopen(() => {
    restoreMainWindowFromTray();
  });
  untracked(() => syncSystemTraySnapshot());
  return () => {
    unsubReopen();
    systemTrayActive.set(false);
    try {
      trayBridge.setTray(null);
      trayBridge.setQuitMode("platform");
    } catch (err) {
      reportSilentError("tray.dispose", err);
    }
  };
}
