/**
 * Pure geometry, state machine, and reactive signals for detachable Right Sidebar windows:
 *   - `RightSidebarDetach` (`components/layout/RightSidebarDetach.tsx`)
 *   - `SidebarWindowLayout` (`components/layout/SidebarWindowLayout.tsx`)
 *   - `SidebarTabWindowLayout` (`components/layout/SidebarTabWindowLayout.tsx`)
 *
 * Deviation (NSH):
 *   - Upstream Electron spawns separate renderer processes coordinated over IPC (`rightSidebarWindow`
 *     / `sidebarTabWindow`) with tab snapshot handoff. NSH desktop `<Window>` scenes share a single
 *     reactive signal graph & theme engine, so whole-sidebar and per-tab windows bind directly to
 *     shared signals while preserving the upstream single-owner invariant (a tab or sidebar hosted
 *     in a secondary window is never simultaneously mounted in the main window).
 */
import { signal } from "nsh";
import type { AppMode, RightSidebarTab } from "../../transport/types";

export const WHOLE_SIDEBAR_WINDOW_ID = "right-sidebar-window";
export const TAB_SIDEBAR_WINDOW_ID = "right-sidebar-tab-window";

export const SIDEBAR_WINDOW_DEFAULT_SIZE = { width: 520, height: 760 } as const;
export const SIDEBAR_WINDOW_MIN_SIZE = { width: 320, height: 420 } as const;

/** Upstream `SidebarWindowLayout.tsx:176` / `SidebarTabWindowLayout.tsx:310`: w-20 (80px) vs w-3 (12px). */
export const SIDEBAR_WINDOW_MAC_LEFT_INSET = 80;
export const SIDEBAR_WINDOW_DEFAULT_LEFT_INSET = 12;

/** Persistent user preference: whole right sidebar lives in its own secondary desktop window. */
export const rightSidebarDetached = signal(false);

/** Whether the detached whole-sidebar secondary window is currently open. */
export const rightSidebarWindowOpen = signal(false);

/** Individual tabs popped out into `SidebarTabWindowLayout` (`right-sidebar-tab-window`). */
export const popoutTabIds = signal<RightSidebarTab[]>([]);

/** Active tab focused inside `right-sidebar-tab-window`. */
export const popoutActiveTabId = signal<RightSidebarTab | null>(null);

/** Upstream `SidebarWindowLayout.tsx:176`: macOS non-fullscreen clears traffic lights (80px); else 12px. */
export function resolveSidebarWindowLeftInset(opts: {
  isMac: boolean;
  isFullscreen: boolean;
}): number {
  return opts.isMac && !opts.isFullscreen
    ? SIDEBAR_WINDOW_MAC_LEFT_INSET
    : SIDEBAR_WINDOW_DEFAULT_LEFT_INSET;
}

/**
 * Upstream `MainLayout.tsx:1580-1588`:
 * Inline right sidebar stays hidden while detached into a secondary window (never double-mounts
 * Terminal/WebView hosts) and hides on non-chat Solo views (Automations / Plugins / WorkdirBrowse).
 */
export function resolveRightSidebarInlineVisible(opts: {
  rightSidebarOpen: boolean;
  rightSidebarDetached: boolean;
  appMode: AppMode;
  soloView: string;
}): boolean {
  if (opts.rightSidebarDetached) return false;
  if (!opts.rightSidebarOpen) return false;
  return opts.appMode === "team" || opts.soloView === "chat";
}

/**
 * Upstream `MainLayout.tsx:1694, 1750`:
 * In detached mode the main window's right-sidebar toggle reflects and controls the detached
 * window's open/closed state instead of inline layout collapse.
 */
export function resolveRightSidebarToggleState(opts: {
  rightSidebarOpen: boolean;
  rightSidebarDetached: boolean;
  rightSidebarWindowOpen: boolean;
}): { collapsed: boolean; mode: "inline" | "detached-window" } {
  if (opts.rightSidebarDetached) {
    return {
      collapsed: !opts.rightSidebarWindowOpen,
      mode: "detached-window",
    };
  }
  return {
    collapsed: !opts.rightSidebarOpen,
    mode: "inline",
  };
}

/** Filters tabs for the inline main right sidebar, excluding tabs currently hosted in the popout window. */
export function filterInlineRightSidebarTabs<T extends { id: RightSidebarTab }>(
  tabs: readonly T[],
  popoutIds: readonly RightSidebarTab[],
): T[] {
  if (popoutIds.length === 0) return [...tabs];
  const hosted = new Set(popoutIds);
  return tabs.filter((tab) => !hosted.has(tab.id));
}

/** Resolves the effective active tab from a filtered visible tab list. */
export function resolveEffectiveTabFromList(
  requested: RightSidebarTab | null,
  visibleTabIds: readonly RightSidebarTab[],
): RightSidebarTab | null {
  if (visibleTabIds.length === 0) return null;
  if (requested && visibleTabIds.includes(requested)) return requested;
  return visibleTabIds[0];
}

/** Persistent preference: whether the detached whole-sidebar window was open before exit. */
export const rightSidebarLastOpenPref = signal(false);

/** Cold-restart preference hydration for `rightSidebarDetached`. */
export function applyRightSidebarDetachedPref(detached: boolean): void {
  rightSidebarDetached.set(detached);
  if (!detached) {
    rightSidebarWindowOpen.set(false);
  } else if (rightSidebarLastOpenPref()) {
    rightSidebarWindowOpen.set(true);
  }
}

/** Cold-restart preference hydration for `rightSidebarWindowLastOpen`. */
export function applyRightSidebarLastOpenPref(lastOpen: boolean): void {
  rightSidebarLastOpenPref.set(lastOpen);
  if (rightSidebarDetached()) {
    rightSidebarWindowOpen.set(lastOpen);
  }
}

/** Re-opens the detached sidebar window after sign-in when `detached && lastOpen` was persisted. */
export function restoreDetachedSidebarWindowIfNeeded(desktopAvailable = true): void {
  if (!desktopAvailable) return;
  if (rightSidebarDetached() && rightSidebarLastOpenPref()) {
    rightSidebarWindowOpen.set(true);
  }
}

/**
 * Detaches the whole right sidebar into its dedicated secondary window (`right-sidebar-window`).
 * Returns false when secondary desktop windows are unavailable on the current platform.
 */
export function detachWholeRightSidebar(opts?: {
  desktopAvailable?: boolean;
  onExitMaximize?: () => void;
  onPersist?: (detached: boolean, lastOpen: boolean) => void;
}): boolean {
  if (opts?.desktopAvailable === false) return false;
  opts?.onExitMaximize?.();
  popoutTabIds.set([]);
  popoutActiveTabId.set(null);
  rightSidebarDetached.set(true);
  rightSidebarLastOpenPref.set(true);
  rightSidebarWindowOpen.set(true);
  opts?.onPersist?.(true, true);
  return true;
}

/**
 * Merges the detached whole right sidebar back into the main window (inverse of `RightSidebarDetach`).
 */
export function mergeBackWholeRightSidebar(opts?: {
  onPersist?: (detached: boolean, lastOpen: boolean) => void;
  onEnsureInlineOpen?: () => void;
}): void {
  rightSidebarDetached.set(false);
  rightSidebarLastOpenPref.set(false);
  rightSidebarWindowOpen.set(false);
  opts?.onPersist?.(false, false);
  opts?.onEnsureInlineOpen?.();
}

/**
 * Closes the detached whole-sidebar window without turning off the detached preference (matches
 * upstream OS close X behavior: clicking the main window toggle re-opens the detached window).
 */
export function closeWholeSidebarWindowOnly(opts?: {
  onPersistLastOpen?: (lastOpen: boolean) => void;
}): void {
  rightSidebarLastOpenPref.set(false);
  rightSidebarWindowOpen.set(false);
  opts?.onPersistLastOpen?.(false);
}

/** Opens/re-opens the detached whole-sidebar window when `rightSidebarDetached` is already true. */
export function openDetachedWholeSidebarWindow(opts?: {
  desktopAvailable?: boolean;
  onPersistLastOpen?: (lastOpen: boolean) => void;
}): boolean {
  if (opts?.desktopAvailable === false) return false;
  rightSidebarLastOpenPref.set(true);
  rightSidebarWindowOpen.set(true);
  opts?.onPersistLastOpen?.(true);
  return true;
}

/**
 * Pops a single tab out into `SidebarTabWindowLayout` (`right-sidebar-tab-window`).
 * The main inline sidebar remains mounted and excludes the popped-out tab.
 */
export function detachSingleRightSidebarTab(
  tabId: RightSidebarTab,
  opts?: { desktopAvailable?: boolean },
): boolean {
  if (opts?.desktopAvailable === false) return false;
  const current = popoutTabIds();
  if (!current.includes(tabId)) {
    popoutTabIds.set([...current, tabId]);
  }
  popoutActiveTabId.set(tabId);
  return true;
}

/**
 * Merges a single popped-out tab back into the inline right sidebar and focuses it.
 * When the last tab leaves the popout window, `popoutTabIds` becomes empty and the window closes.
 */
export function mergeBackSingleRightSidebarTab(
  tabId: RightSidebarTab,
  opts?: { onFocusInMain?: (tabId: RightSidebarTab) => void },
): void {
  const next = popoutTabIds().filter((id) => id !== tabId);
  popoutTabIds.set(next);
  if (popoutActiveTabId() === tabId) {
    popoutActiveTabId.set(next[0] ?? null);
  }
  opts?.onFocusInMain?.(tabId);
}

/** Closes all tabs in the single-tab popout window (triggered by OS close X on the tab window). */
export function closeAllPopoutTabs(): void {
  popoutTabIds.set([]);
  popoutActiveTabId.set(null);
}

/**
 * Resets secondary sidebar windows on logout / account switch / tests.
 * Keeps no orphaned secondary windows open after sign-out.
 */
export function resetSidebarWindowState(opts?: { clearDetachedPref?: boolean }): void {
  rightSidebarWindowOpen.set(false);
  popoutTabIds.set([]);
  popoutActiveTabId.set(null);
  if (opts?.clearDetachedPref) {
    rightSidebarDetached.set(false);
    rightSidebarLastOpenPref.set(false);
  }
}
