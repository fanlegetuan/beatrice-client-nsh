import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  buildAddTabMenuEntries,
  closeAllRightSidebarTabs,
  closeOtherRightSidebarTabs,
  closeRightSidebarTab,
  cycleRightSidebarTab,
  DEFAULT_OPEN_RSB_TABS,
  filterTabOverviewItems,
  formatOpenedAgo,
  hydrateOpenRightSidebarTabsForAccount,
  openOrFocusRightSidebarTab,
  openRightSidebarTabOpenedAt,
  openRightSidebarTabs,
  resetRightSidebarChromeState,
  resolveNextActiveTabAfterClose,
  resolveTabPillPresentation,
  resolveVisibleRightSidebarTabIds,
  TAB_OVERVIEW_ANCHOR_GAP,
  TAB_OVERVIEW_VIEWPORT_PADDING,
  TAB_OVERVIEW_WIDTH,
  TAB_PILL_HEIGHT,
  TAB_SLOT_MAX_WIDTH,
  TAB_SLOT_MIN_WIDTH,
} from "../features/right-sidebar/rightSidebarChromeModel";
import { setActivePersistenceOwner } from "../state/persistence";
import type { RightSidebarTab } from "../transport/types";

test("rightSidebarChromeModel AddTabDropdown order, singleton alreadyOpen, and hiddenTabs", () => {
  const entries = buildAddTabMenuEntries({
    existingTabs: new Set<RightSidebarTab>(["files", "diff", "subagents"]),
    hiddenTabs: new Set<RightSidebarTab>(["terminal"]),
  });

  // Upstream order: files (10) -> sidechat (12) -> diff (15) -> subagents (16) -> tasks (17) -> webview (20) -> savepoints (25) -> orca (28); terminal hidden
  expect(entries.map((e) => e.tabId)).toEqual([
    "files",
    "sidechat",
    "diff",
    "subagents",
    "tasks",
    "webview",
    "savepoints",
    "orca",
  ]);

  // Only singleton tabs (diff, subagents) report alreadyOpen=true; multi-instance kinds (files) stay false
  expect(entries.find((e) => e.tabId === "diff")?.alreadyOpen).toBe(true);
  expect(entries.find((e) => e.tabId === "subagents")?.alreadyOpen).toBe(true);
  expect(entries.find((e) => e.tabId === "tasks")?.alreadyOpen).toBe(false);
  expect(entries.find((e) => e.tabId === "files")?.alreadyOpen).toBe(false);

  // Without hiddenTabs (default main sidebar even in bottom-dock mode), terminal remains available
  const mainEntries = buildAddTabMenuEntries({
    existingTabs: new Set<RightSidebarTab>(["files"]),
  });
  expect(mainEntries.map((e) => e.tabId)).toContain("terminal");
});

test("rightSidebarChromeModel TabOverview filtering, OpenedAgo formatting, and TabPill presentation constants", () => {
  expect(TAB_OVERVIEW_WIDTH).toBe(260);
  expect(TAB_OVERVIEW_VIEWPORT_PADDING).toBe(8);
  expect(TAB_OVERVIEW_ANCHOR_GAP).toBe(4);
  expect(TAB_SLOT_MIN_WIDTH).toBe(60);
  expect(TAB_SLOT_MAX_WIDTH).toBe(156);
  expect(TAB_PILL_HEIGHT).toBe(30);

  const items = [
    { id: "files", searchText: "File browser" },
    { id: "diff", searchText: "Review changes" },
    { id: "tasks", searchText: "Background tasks" },
  ];
  expect(filterTabOverviewItems(items, "").length).toBe(3);
  expect(filterTabOverviewItems(items, "  REVIEW ").map((i) => i.id)).toEqual(["diff"]);
  expect(filterTabOverviewItems(items, "nonexistent")).toEqual([]);

  const base = 1_700_000_000_000;
  expect(formatOpenedAgo(base, base + 10_000)).toEqual({ key: "rightSidebar.terminal.openedJustNow" });
  expect(formatOpenedAgo(base + 5_000, base)).toEqual({ key: "rightSidebar.terminal.openedJustNow" });
  expect(formatOpenedAgo(base, base + 5 * 60_000)).toEqual({
    key: "rightSidebar.terminal.openedMinutesAgo",
    count: 5,
  });
  expect(formatOpenedAgo(base, base + 59 * 60_000)).toEqual({
    key: "rightSidebar.terminal.openedMinutesAgo",
    count: 59,
  });
  expect(formatOpenedAgo(base, base + 125 * 60_000)).toEqual({
    key: "rightSidebar.terminal.openedHoursAgo",
    count: 2,
  });

  expect(resolveTabPillPresentation("flush")).toEqual({
    height: 30,
    closeVisibility: "hover",
    roundedTopOnly: true,
    fourSideBorderWhenActive: false,
  });
  expect(resolveTabPillPresentation("chip")).toEqual({
    height: 30,
    closeVisibility: "always",
    roundedTopOnly: false,
    fourSideBorderWhenActive: true,
  });
});

test("rightSidebarChromeModel preserves open order, scopes close neighbors to visible tabs, and cycles right-tab-prev/next", () => {
  resetRightSidebarChromeState();
  setActivePersistenceOwner(null);

  // User open order is strictly preserved even when different from default RIGHT_TABS order
  const customOpen: RightSidebarTab[] = ["terminal", "webview", "files", "diff"];
  expect(
    resolveVisibleRightSidebarTabIds(customOpen, {
      excludeTerminal: true,
      excludePopoutIds: ["files"],
    }),
  ).toEqual(["webview", "diff"]);

  // Wraparound cycling (upstream RightSidebarShell.tsx:690-697)
  expect(cycleRightSidebarTab("next", ["webview", "diff", "tasks"], "webview")).toBe("diff");
  expect(cycleRightSidebarTab("next", ["webview", "diff", "tasks"], "tasks")).toBe("webview");
  expect(cycleRightSidebarTab("prev", ["webview", "diff", "tasks"], "webview")).toBe("tasks");
  expect(cycleRightSidebarTab("next", ["webview"], "webview")).toBe(null);
  expect(cycleRightSidebarTab("prev", [], null)).toBe(null);

  // Closing the only visible tab when terminal is bottom-docked returns null (never focuses invisible terminal)
  openRightSidebarTabs.set(["terminal", "diff"]);
  const visibleBottom = resolveVisibleRightSidebarTabIds(openRightSidebarTabs(), { excludeTerminal: true });
  expect(visibleBottom).toEqual(["diff"]);
  expect(closeRightSidebarTab("diff", "diff", visibleBottom)).toBe(null);

  // Closing others/all scoped to visible inline tabs leaves popped-out tabs intact
  openRightSidebarTabs.set(["webview", "files", "diff"]);
  closeOtherRightSidebarTabs("webview", ["webview", "diff"]);
  expect(openRightSidebarTabs()).toEqual(["webview", "files"]);
  closeAllRightSidebarTabs(["webview"]);
  expect(openRightSidebarTabs()).toEqual(["files"]);

  resetRightSidebarChromeState();
});

test("rightSidebarChromeModel tab lifecycle (open/close/closeOthers/closeAll) and account-isolated cold-restart persistence", async () => {
  resetRightSidebarChromeState();
  setActivePersistenceOwner(null);

  // Neighbor selection rules
  expect(resolveNextActiveTabAfterClose(["diff", "files", "webview"], "files", "files")).toBe("webview");
  expect(resolveNextActiveTabAfterClose(["diff", "files", "webview"], "webview", "webview")).toBe("files");
  expect(resolveNextActiveTabAfterClose(["diff", "files", "webview"], "diff", "webview")).toBe("webview");
  expect(resolveNextActiveTabAfterClose(["diff"], "diff", "diff")).toBe(null);

  // Account A persists custom open tab subset (including empty list) isolated from Account B
  const ownerA = "https://cp.test::alice";
  const ownerB = "https://cp.test::bob";
  setActivePersistenceOwner(ownerA);
  await Storage.removeItem(`beatrice.acct.v1.${ownerA}.rsbOpenTabs`);
  await Storage.removeItem(`beatrice.acct.v1.${ownerB}.rsbOpenTabs`);

  closeAllRightSidebarTabs();
  expect(openRightSidebarTabs()).toEqual([]);
  expect(openRightSidebarTabOpenedAt()).toEqual({});

  openOrFocusRightSidebarTab("files", 123456);
  openOrFocusRightSidebarTab("diff", 123999);
  expect(openRightSidebarTabs()).toEqual(["files", "diff"]);
  expect(openRightSidebarTabOpenedAt().files).toBe(123456);

  closeOtherRightSidebarTabs("diff");
  expect(openRightSidebarTabs()).toEqual(["diff"]);
  expect(openRightSidebarTabOpenedAt().files).toBe(undefined);
  expect(openRightSidebarTabOpenedAt().diff).toBe(123999);

  // Wait a microtask tick for async Storage.setItem to flush
  await new Promise((r) => setTimeout(r, 15));

  // Logout resets in-memory state back to default
  resetRightSidebarChromeState();
  expect(openRightSidebarTabs()).toEqual([...DEFAULT_OPEN_RSB_TABS]);

  // Cold restart as Account B gets clean defaults (no leakage from Account A)
  setActivePersistenceOwner(ownerB);
  await hydrateOpenRightSidebarTabsForAccount(ownerB);
  expect(openRightSidebarTabs()).toEqual([...DEFAULT_OPEN_RSB_TABS]);

  // Cold restart back as Account A hydrates ["diff"]
  setActivePersistenceOwner(ownerA);
  await hydrateOpenRightSidebarTabsForAccount(ownerA);
  expect(openRightSidebarTabs()).toEqual(["diff"]);

  // Closing last tab yields null & persists [] cleanly
  expect(closeRightSidebarTab("diff", "diff")).toBe(null);
  expect(openRightSidebarTabs()).toEqual([]);
  await new Promise((r) => setTimeout(r, 15));

  resetRightSidebarChromeState();
  await hydrateOpenRightSidebarTabsForAccount(ownerA);
  expect(openRightSidebarTabs()).toEqual([]);

  // Clean up
  await Storage.removeItem(`beatrice.acct.v1.${ownerA}.rsbOpenTabs`);
  setActivePersistenceOwner(null);
  resetRightSidebarChromeState();
});

test("TabBodyErrorBoundary isolates render crashes, recovers via Reload, auto-resets on tab change, and CenteredState fires action", async () => {
  const app = await open("./fixtures/rightSidebarChromeHarness.tsx", {
    width: 640,
    height: 480,
  });
  await app.waitFor("id:harness-body-diff");
  expect(app.shows("id:rsb-tab-error-boundary")).toBe(false);

  // 1) Render crash shows isolated fallback without tearing down outer shell or CenteredState
  await app.press("id:harness-trigger-crash");
  await app.waitFor("id:rsb-tab-error-boundary");
  expect(app.shows("id:harness-centered-state")).toBe(true);

  // 2) Disarm and press Reload pill -> recovers child
  await app.press("id:harness-disarm-crash");
  await app.press("id:rsb-tab-error-reload-btn");
  await app.waitFor("id:harness-body-diff");
  expect(app.shows("id:rsb-tab-error-boundary")).toBe(false);

  // 3) Crash again and switch tabId -> auto-resets without pressing Reload
  await app.press("id:harness-trigger-crash");
  await app.waitFor("id:rsb-tab-error-boundary");
  await app.press("id:harness-switch-tab");
  await app.waitFor("id:harness-body-files");
  expect(app.shows("id:rsb-tab-error-boundary")).toBe(false);

  // 4) CenteredState renders detail and triggers action pill callback
  expect(app.texts()).toContain("CenteredState detail copy");
  expect(app.texts()).toContain("Retry (0)");
  await app.press("id:rsb-centered-state-action");
  await app.waitUntil(() => app.texts().includes("Retry (1)"));
});

