/**
 * Pure state, catalog, filtering, timing, and geometry model for M4 Batch 1 Right Sidebar chrome:
 *   - `TabBar` (`features/right-sidebar/TabBar.tsx`)
 *   - `AddTabDropdown` (`features/right-sidebar/AddTabDropdown.tsx`)
 *   - `TabOverview` (`features/right-sidebar/TabOverview.tsx`)
 *   - `EmptyState` (`features/right-sidebar/EmptyState.tsx`)
 *   - `CenteredState` (`features/right-sidebar/CenteredState.tsx`)
 *   - `TabBodyErrorBoundary` (`features/right-sidebar/TabBodyErrorBoundary.tsx`)
 */
import { Storage, signal } from "nsh";
import type { IconName } from "../../components/Icon";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { RightSidebarTab } from "../../transport/types";

/** Upstream `TabOverview.tsx:23-25`: popover width, viewport padding, and anchor gap (px). */
export const TAB_OVERVIEW_WIDTH = 260;
export const TAB_OVERVIEW_VIEWPORT_PADDING = 8;
export const TAB_OVERVIEW_ANCHOR_GAP = 4;

/** Upstream `TabBar.tsx:175` (`TAB_SLOT_CLASS`): ZCode-aligned slot width rules (px). */
export const TAB_SLOT_MIN_WIDTH = 60;
export const TAB_SLOT_MAX_WIDTH = 156;
export const TAB_PILL_HEIGHT = 30;

export type TabPillVariant = "flush" | "chip";

export interface AddTabMenuItemMeta {
  tabId: RightSidebarTab;
  labelKey: string;
  icon: IconName;
  order: number;
  enabled: boolean;
  singleton?: boolean;
}

/**
 * Upstream `AddTabDropdown.tsx:52-105` exact order and singleton flags, plus NSH-hosted
 * Savepoints and Orca collaboration tabs.
 */
export const ADD_TAB_MENU_ITEMS: readonly AddTabMenuItemMeta[] = [
  {
    tabId: "files",
    labelKey: "rightSidebar.tabs.kinds.fileBrowser",
    icon: "folder-tree",
    order: 10,
    enabled: true,
  },
  {
    tabId: "sidechat",
    labelKey: "rightSidebar.tabs.kinds.sideChat",
    icon: "messages-square",
    order: 12,
    enabled: true,
  },
  {
    tabId: "diff",
    labelKey: "rightSidebar.tabs.kinds.review",
    icon: "file-diff",
    order: 15,
    enabled: true,
    singleton: true,
  },
  {
    tabId: "subagents",
    labelKey: "rightSidebar.tabs.kinds.subagents",
    icon: "bot",
    order: 16,
    enabled: true,
    singleton: true,
  },
  {
    tabId: "tasks",
    labelKey: "rightSidebar.tabs.kinds.backgroundTasks",
    icon: "list-todo",
    order: 17,
    enabled: true,
    singleton: true,
  },
  {
    tabId: "webview",
    labelKey: "rightSidebar.tabs.kinds.browser",
    icon: "globe",
    order: 20,
    enabled: true,
  },
  {
    tabId: "savepoints",
    labelKey: "rsb.tab.savepoints",
    icon: "history",
    order: 25,
    enabled: true,
    singleton: true,
  },
  {
    tabId: "orca",
    labelKey: "rightSidebar.tabs.kinds.collaboration",
    icon: "users-round",
    order: 28,
    enabled: true,
    singleton: true,
  },
  {
    tabId: "terminal",
    labelKey: "rightSidebar.tabs.kinds.terminal",
    icon: "terminal",
    order: 30,
    enabled: true,
  },
];

export const DEFAULT_OPEN_RSB_TABS: readonly RightSidebarTab[] = [
  "terminal",
  "diff",
  "files",
  "savepoints",
  "webview",
  "subagents",
  "tasks",
  "sidechat",
  "orca",
];

const VALID_RSB_TAB_SET = new Set<string>([...DEFAULT_OPEN_RSB_TABS, "resource-usage"]);
const STORAGE_OPEN_TABS_SUFFIX = "rsbOpenTabs";

/** Account-scoped open right-sidebar tab list (empty array renders upstream `EmptyState`). */
export const openRightSidebarTabs = signal<RightSidebarTab[]>([...DEFAULT_OPEN_RSB_TABS]);

/**
 * Epoch ms timestamps ONLY for tabs opened explicitly during the session (`null` when unknown —
 * matches upstream `TabOverview.tsx:45-48`: never fabricate fake timestamps).
 */
export const openRightSidebarTabOpenedAt = signal<Partial<Record<RightSidebarTab, number>>>({});

let openTabsHydrationEpoch = 0;

function persistOpenTabsForActiveAccount(tabs: readonly RightSidebarTab[]): void {
  const key = scopedStorageKey(STORAGE_OPEN_TABS_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(tabs)).catch((err) =>
    reportSilentError("rsbChrome.persistOpenTabs", err),
  );
}

/** Hydrates account-isolated open right-sidebar tabs across cold restart (Real mode). */
export async function hydrateOpenRightSidebarTabsForAccount(owner: string): Promise<void> {
  const epoch = ++openTabsHydrationEpoch;
  const key = scopedStorageKey(STORAGE_OPEN_TABS_SUFFIX, owner);
  if (!key) {
    openRightSidebarTabs.set([...DEFAULT_OPEN_RSB_TABS]);
    return;
  }
  try {
    const raw = await Storage.getItem(key);
    if (epoch !== openTabsHydrationEpoch) return;
    if (!raw) {
      openRightSidebarTabs.set([...DEFAULT_OPEN_RSB_TABS]);
      return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      openRightSidebarTabs.set([...DEFAULT_OPEN_RSB_TABS]);
      return;
    }
    const valid: RightSidebarTab[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && VALID_RSB_TAB_SET.has(item)) {
        const tab = item as RightSidebarTab;
        if (!valid.includes(tab)) valid.push(tab);
      }
    }
    openRightSidebarTabs.set(valid);
  } catch (err) {
    if (epoch !== openTabsHydrationEpoch) return;
    reportSilentError("rsbChrome.hydrateOpenTabs", err);
    openRightSidebarTabs.set([...DEFAULT_OPEN_RSB_TABS]);
  }
}

/** Resets right-sidebar open tabs state on logout / account switch / tests. */
export function resetRightSidebarChromeState(): void {
  openTabsHydrationEpoch += 1;
  openRightSidebarTabs.set([...DEFAULT_OPEN_RSB_TABS]);
  openRightSidebarTabOpenedAt.set({});
}

/** Ensures `tabId` is present in `openRightSidebarTabs` (recording `openedAt` if newly opened). */
export function openOrFocusRightSidebarTab(tabId: RightSidebarTab, now = Date.now()): void {
  const cur = openRightSidebarTabs();
  if (!cur.includes(tabId)) {
    const next = [...cur, tabId];
    openRightSidebarTabs.set(next);
    openRightSidebarTabOpenedAt.set({ ...openRightSidebarTabOpenedAt(), [tabId]: now });
    persistOpenTabsForActiveAccount(next);
  }
}

/**
 * Pure neighbor selection when closing a tab: prefers the same index (right neighbor),
 * then previous (left neighbor), or `null` when empty.
 */
export function resolveNextActiveTabAfterClose(
  tabs: readonly RightSidebarTab[],
  closingId: RightSidebarTab,
  currentActiveId: RightSidebarTab | null,
): RightSidebarTab | null {
  const idx = tabs.indexOf(closingId);
  if (idx === -1) return currentActiveId;
  const remaining = tabs.filter((t) => t !== closingId);
  if (remaining.length === 0) return null;
  if (currentActiveId !== closingId && currentActiveId && remaining.includes(currentActiveId)) {
    return currentActiveId;
  }
  return remaining[Math.min(idx, remaining.length - 1)] ?? null;
}

/**
 * Resolves the visible tab IDs in exact user open order (`openTabs` for main/whole, or
 * `hostedTabIds` for popout tab windows), applying terminal bottom-dock exclusion and
 * inline popout exclusion without reordering tabs.
 */
export function resolveVisibleRightSidebarTabIds(
  openTabs: readonly RightSidebarTab[],
  opts: {
    excludeTerminal: boolean;
    excludePopoutIds?: readonly RightSidebarTab[];
    hostedTabIds?: readonly RightSidebarTab[];
  },
): RightSidebarTab[] {
  const source = opts.hostedTabIds ? opts.hostedTabIds : openTabs;
  const popoutSet =
    !opts.hostedTabIds && opts.excludePopoutIds?.length ? new Set(opts.excludePopoutIds) : null;
  const out: RightSidebarTab[] = [];
  for (const id of source) {
    if (opts.excludeTerminal && id === "terminal") continue;
    if (popoutSet?.has(id)) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Upstream `RightSidebarShell.tsx:690-697`: wraparound previous/next tab cycling over the
 * active host's visible tab list. Returns `null` when cycling is a no-op (0 or 1 tab).
 */
export function cycleRightSidebarTab(
  direction: "prev" | "next",
  visibleIds: readonly RightSidebarTab[],
  currentActiveId: RightSidebarTab | null,
): RightSidebarTab | null {
  if (visibleIds.length <= 1) return null;
  const activeIndex = currentActiveId ? visibleIds.indexOf(currentActiveId) : -1;
  const nextIndex =
    activeIndex < 0
      ? direction === "next"
        ? 0
        : visibleIds.length - 1
      : (activeIndex + (direction === "next" ? 1 : -1) + visibleIds.length) % visibleIds.length;
  const nextTabId = visibleIds[nextIndex] ?? null;
  if (!nextTabId || nextTabId === currentActiveId) return null;
  return nextTabId;
}

/**
 * Closes one tab and returns the next active tab computed from `visibleOrder` (or all open tabs
 * when omitted) so invisible/popout/bottom-docked tabs never hijack neighbor focus.
 */
export function closeRightSidebarTab(
  tabId: RightSidebarTab,
  currentActiveId: RightSidebarTab | null,
  visibleOrder?: readonly RightSidebarTab[],
): RightSidebarTab | null {
  const cur = openRightSidebarTabs();
  const neighborSource = visibleOrder ?? cur;
  const nextActive = resolveNextActiveTabAfterClose(neighborSource, tabId, currentActiveId);
  const next = cur.filter((id) => id !== tabId);
  openRightSidebarTabs.set(next);
  if (tabId in openRightSidebarTabOpenedAt()) {
    const copy = { ...openRightSidebarTabOpenedAt() };
    delete copy[tabId];
    openRightSidebarTabOpenedAt.set(copy);
  }
  persistOpenTabsForActiveAccount(next);
  return nextActive;
}

/** Closes a specific subset of tabs without clobbering tabs hosted in another window. */
export function closeRightSidebarTabs(tabIds: readonly RightSidebarTab[]): void {
  if (tabIds.length === 0) return;
  const removeSet = new Set(tabIds);
  const next = openRightSidebarTabs().filter((id) => !removeSet.has(id));
  openRightSidebarTabs.set(next);
  const prevTs = openRightSidebarTabOpenedAt();
  const nextTs: Partial<Record<RightSidebarTab, number>> = {};
  for (const [key, val] of Object.entries(prevTs)) {
    if (!removeSet.has(key as RightSidebarTab) && val !== undefined) {
      nextTs[key as RightSidebarTab] = val;
    }
  }
  openRightSidebarTabOpenedAt.set(nextTs);
  persistOpenTabsForActiveAccount(next);
}

/**
 * Closes every tab in `visibleOrder` (or all open tabs when omitted) except `keepTabId`
 * (upstream context menu "Close others").
 */
export function closeOtherRightSidebarTabs(
  keepTabId: RightSidebarTab,
  visibleOrder?: readonly RightSidebarTab[],
): void {
  const cur = openRightSidebarTabs();
  if (!cur.includes(keepTabId)) return;
  if (visibleOrder) {
    const toClose = visibleOrder.filter((id) => id !== keepTabId);
    closeRightSidebarTabs(toClose);
    return;
  }
  const next: RightSidebarTab[] = [keepTabId];
  openRightSidebarTabs.set(next);
  const prevTs = openRightSidebarTabOpenedAt()[keepTabId];
  openRightSidebarTabOpenedAt.set(prevTs !== undefined ? { [keepTabId]: prevTs } : {});
  persistOpenTabsForActiveAccount(next);
}

/** Closes all visible tabs (or every open tab when omitted), revealing upstream `EmptyState`. */
export function closeAllRightSidebarTabs(visibleOrder?: readonly RightSidebarTab[]): void {
  if (visibleOrder) {
    closeRightSidebarTabs(visibleOrder);
    return;
  }
  openRightSidebarTabs.set([]);
  openRightSidebarTabOpenedAt.set({});
  persistOpenTabsForActiveAccount([]);
}

/** Builds ordered AddTabDropdown entries marking already-open singleton kinds. */
export function buildAddTabMenuEntries(opts: {
  existingTabs: ReadonlySet<RightSidebarTab>;
  hiddenTabs?: ReadonlySet<RightSidebarTab>;
}): Array<AddTabMenuItemMeta & { alreadyOpen: boolean }> {
  return ADD_TAB_MENU_ITEMS.filter((item) => item.enabled && !opts.hiddenTabs?.has(item.tabId))
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((item) => ({
      ...item,
      alreadyOpen: Boolean(item.singleton && opts.existingTabs.has(item.tabId)),
    }));
}

export interface TabOverviewFilterable {
  id: string;
  searchText: string;
}

/** Upstream `TabOverview.tsx:114-118`: case-insensitive substring match against `searchText`. */
export function filterTabOverviewItems<T extends TabOverviewFilterable>(
  items: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => item.searchText.toLowerCase().includes(q));
}

export interface OpenedAgoLabel {
  key:
    | "rightSidebar.terminal.openedJustNow"
    | "rightSidebar.terminal.openedMinutesAgo"
    | "rightSidebar.terminal.openedHoursAgo";
  count?: number;
}

/** Upstream `TabOverview.tsx:263-266`: minute/hour granularity relative open time. */
export function formatOpenedAgo(openedAt: number, now: number): OpenedAgoLabel {
  const minutes = Math.max(0, Math.floor((now - openedAt) / 60_000));
  if (minutes < 1) return { key: "rightSidebar.terminal.openedJustNow" };
  if (minutes < 60) return { key: "rightSidebar.terminal.openedMinutesAgo", count: minutes };
  return { key: "rightSidebar.terminal.openedHoursAgo", count: Math.floor(minutes / 60) };
}

/** Upstream `TabBar.tsx:747, 853-861`: flush (Win 36px TabBar) vs chip (Mac 46px unified topbar). */
export function resolveTabPillPresentation(variant: TabPillVariant): {
  height: number;
  closeVisibility: "hover" | "always";
  roundedTopOnly: boolean;
  fourSideBorderWhenActive: boolean;
} {
  return {
    height: TAB_PILL_HEIGHT,
    closeVisibility: variant === "flush" ? "hover" : "always",
    roundedTopOnly: variant === "flush",
    fourSideBorderWhenActive: variant === "chip",
  };
}
