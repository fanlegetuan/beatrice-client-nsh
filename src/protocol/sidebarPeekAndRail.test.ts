import { expect, test } from "nsh/test";
import {
  ATTENTION_TONE_COLOR_KEY,
  ATTENTION_TONE_RANK,
  aggregateAttentionTone,
} from "../components/sidebar/AttentionDot";
import {
  PEEK_CLOSE_ANIM_MS,
  PEEK_CLOSE_GRACE_MS,
  PEEK_OPEN_DELAY_MS,
  PEEK_PIN_FREEZE_MS,
  createSidebarPeekController,
  type PeekTimerAdapter,
  type SidebarPeekSnapshot,
} from "../components/sidebar/sidebarPeekModel";
import {
  RAIL_PANEL_CLOSE_GRACE_MS,
  aggregateSessionLamps,
  formatRailPreviewTime,
  hydrateManualPinnedOrderForAccount,
  manualPinnedOrder,
  railPanelState,
  railPanelStore,
  reorderPinnedSessionStep,
  resetRailPanelStore,
  resolveSessionLamp,
  setManualPinnedOrder,
  sortPinnedByManualOrder,
} from "../components/sidebar/railPanelStore";
import { setActivePersistenceOwner } from "../state/persistence";
import type { SoloSessionItem } from "../transport/types";

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map<number, { at: number; fn: () => void }>();

  const adapter: PeekTimerAdapter = {
    setTimeout(fn, ms) {
      const id = nextId++;
      tasks.set(id, { at: now + ms, fn });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout(id) {
      tasks.delete(id as unknown as number);
    },
  };

  function advance(ms: number) {
    const target = now + ms;
    while (true) {
      let earliestId: number | null = null;
      let earliestAt = Infinity;
      for (const [id, task] of tasks.entries()) {
        if (task.at <= target && task.at < earliestAt) {
          earliestAt = task.at;
          earliestId = id;
        }
      }
      if (earliestId === null) break;
      const task = tasks.get(earliestId)!;
      tasks.delete(earliestId);
      now = task.at;
      task.fn();
    }
    now = target;
  }

  return { adapter, advance };
}

test("AttentionDot: semantic tone tokens and priority aggregation (error > awaiting > done)", () => {
  expect(ATTENTION_TONE_COLOR_KEY).toEqual({
    done: "card-status-done",
    awaiting: "card-status-awaiting",
    error: "card-status-error",
  });
  expect(ATTENTION_TONE_RANK.error).toBeGreaterThan(ATTENTION_TONE_RANK.awaiting);
  expect(ATTENTION_TONE_RANK.awaiting).toBeGreaterThan(ATTENTION_TONE_RANK.done);

  expect(aggregateAttentionTone([null, undefined])).toBeNull();
  expect(aggregateAttentionTone(["done", null])).toBe("done");
  expect(aggregateAttentionTone(["done", "awaiting"])).toBe("awaiting");
  expect(aggregateAttentionTone(["done", "awaiting", "error"])).toBe("error");
});

test("sidebarPeekModel: 4-state lifecycle, exact upstream timers, hoverLock, pinning, blur & disable reset", () => {
  expect(PEEK_OPEN_DELAY_MS).toBe(120);
  expect(PEEK_CLOSE_GRACE_MS).toBe(160);
  expect(PEEK_CLOSE_ANIM_MS).toBe(200);
  expect(PEEK_PIN_FREEZE_MS).toBe(300);

  const fake = createFakeTimers();
  let latest: SidebarPeekSnapshot = { peekState: "idle", hoverLocked: false, isPeekVisible: false };
  const ctrl = createSidebarPeekController(
    { isCollapsed: true, enabled: true },
    (s) => {
      latest = s;
    },
    fake.adapter,
  );

  // 1. Hover intent delay (120ms) before peeking
  ctrl.onTriggerEnter();
  fake.advance(119);
  expect(latest.peekState).toBe("idle");
  fake.advance(1);
  expect(latest.peekState).toBe("peeking");
  expect(latest.isPeekVisible).toBe(true);

  // 2. Moving from trigger into drawer within 160ms keeps peeking open
  ctrl.onTriggerLeave();
  fake.advance(100);
  ctrl.onDrawerEnter();
  fake.advance(300);
  expect(latest.peekState).toBe("peeking");

  // 3. Leaving drawer starts 160ms grace -> peekClosing (200ms) -> re-enter revives peeking
  ctrl.onDrawerLeave();
  fake.advance(159);
  expect(latest.peekState).toBe("peeking");
  fake.advance(1);
  expect(latest.peekState).toBe("peekClosing");
  fake.advance(100);
  ctrl.onDrawerEnter();
  expect(latest.peekState).toBe("peeking");

  // 4. Window blur immediately slides drawer out (peekClosing -> 200ms -> idle)
  ctrl.onWindowBlur();
  expect(latest.peekState).toBe("peekClosing");
  fake.advance(200);
  expect(latest.peekState).toBe("idle");

  // 5. Pinning while peeking freezes drawer for 300ms then transitions to idle
  ctrl.onTriggerEnter();
  fake.advance(120);
  expect(latest.peekState).toBe("peeking");
  ctrl.sync({ isCollapsed: false, enabled: true });
  expect(latest.peekState).toBe("pinning");
  fake.advance(299);
  expect(latest.peekState).toBe("pinning");
  fake.advance(1);
  expect(latest.peekState).toBe("idle");

  // 6. Collapse (false -> true) engages hoverLock so resting pointer doesn't bounce peek open
  ctrl.sync({ isCollapsed: true, enabled: true });
  expect(latest.hoverLocked).toBe(true);
  ctrl.onTriggerEnter();
  fake.advance(200);
  expect(latest.peekState).toBe("idle");
  // Leaving trigger unlocks hoverLock
  ctrl.onTriggerLeave();
  expect(latest.hoverLocked).toBe(false);
  ctrl.onTriggerEnter();
  fake.advance(120);
  expect(latest.peekState).toBe("peeking");

  // 7. Re-collapsing during pinning immediately drops to idle
  ctrl.sync({ isCollapsed: false, enabled: true });
  expect(latest.peekState).toBe("pinning");
  ctrl.sync({ isCollapsed: true, enabled: true });
  expect(latest.peekState).toBe("idle");
  expect(latest.hoverLocked).toBe(true);
  ctrl.onPointerOutsideTrigger();
  expect(latest.hoverLocked).toBe(false);

  // 8. Disabling (Settings) clears timers and resets immediately
  ctrl.onTriggerEnter();
  fake.advance(120);
  expect(latest.peekState).toBe("peeking");
  ctrl.sync({ isCollapsed: true, enabled: false });
  expect(latest.peekState).toBe("idle");
  expect(latest.isPeekVisible).toBe(false);
  ctrl.dispose();
});

test("railPanelStore: hover L1/L2 grace, keyboard explicit-close contract, lamps & account-isolated pinned order", async () => {
  expect(RAIL_PANEL_CLOSE_GRACE_MS).toBe(120);
  resetRailPanelStore();

  // Hover open -> project L2 -> scheduleClose respects 120ms grace and cancelClose aborts it
  railPanelStore.openSection("projects", { right: 78, top: 160 }, false);
  expect(railPanelState().openSection).toBe("projects");
  railPanelStore.openProject("ws-1", { right: 354, top: 160 }, false);
  expect(railPanelState().openProjectKey).toBe("ws-1");

  railPanelStore.scheduleClose(20);
  railPanelStore.cancelClose();
  await new Promise((r) => setTimeout(r, 35));
  expect(railPanelState().openSection).toBe("projects");

  railPanelStore.scheduleProjectClose(15);
  await new Promise((r) => setTimeout(r, 30));
  expect(railPanelState().openProjectKey).toBeNull();
  expect(railPanelState().openSection).toBe("projects");

  railPanelStore.scheduleClose(15);
  await new Promise((r) => setTimeout(r, 30));
  expect(railPanelState().openSection).toBeNull();

  // Keyboard-opened panel yields hover auto-close to explicit closeAll()
  railPanelStore.openSection("dialogues", { right: 78, top: 200 }, true);
  railPanelStore.scheduleClose(10);
  await new Promise((r) => setTimeout(r, 25));
  expect(railPanelState().openSection).toBe("dialogues");
  railPanelStore.closeAll();
  expect(railPanelState().openSection).toBeNull();

  // Lamp derivation & aggregation
  const signals = {
    runningSessionIds: new Set(["s-run"]),
    errorSessionIds: new Set(["s-err"]),
    awaitingSessionIds: new Set(["s-await"]),
    unreadDoneSessionIds: new Set(["s-done", "s-err"]),
  };
  expect(resolveSessionLamp("s-err", signals)).toEqual({ running: false, dotTone: "error" });
  expect(resolveSessionLamp("s-await", signals)).toEqual({ running: false, dotTone: "awaiting" });
  expect(resolveSessionLamp("s-done", signals)).toEqual({ running: false, dotTone: "done" });
  expect(aggregateSessionLamps(["s-done", "s-await", "s-run"], signals)).toEqual({
    running: true,
    dotTone: "awaiting",
  });
  expect(aggregateSessionLamps(["s-done", "s-err"], signals)).toEqual({
    running: false,
    dotTone: "error",
  });

  // Relative preview time formatting
  const now = 1_700_000_000_000;
  expect(formatRailPreviewTime(now - 10_000, now, true)).toBe("刚刚");
  expect(formatRailPreviewTime(now - 5 * 60_000, now, false)).toBe("5m ago");
  expect(formatRailPreviewTime(now - 3 * 3600_000, now, true)).toBe("3 小时前");

  // Manual pinned order sorting, step reorder, and account-isolated cold-restart persistence
  const makeSession = (id: string, updatedAt: number): SoloSessionItem => ({
    id,
    workspaceId: "ws-1",
    title: id,
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    pinned: true,
    updatedAt,
  });
  const list = [makeSession("s1", 100), makeSession("s2", 200), makeSession("s3", 300)];
  expect(sortPinnedByManualOrder(list, []).map((s) => s.id)).toEqual(["s3", "s2", "s1"]);

  setActivePersistenceOwner("https://cp.test::alice");
  setManualPinnedOrder(["s1", "s3", "s2"]);
  const ordered = sortPinnedByManualOrder(list, manualPinnedOrder());
  expect(ordered.map((s) => s.id)).toEqual(["s1", "s3", "s2"]);

  const moved = reorderPinnedSessionStep(ordered, "s3", "up");
  expect(moved).toEqual(["s3", "s1", "s2"]);

  // Cold restart & account isolation: bob sees empty, alice restores ["s3", "s1", "s2"]
  resetRailPanelStore();
  expect(manualPinnedOrder()).toEqual([]);

  setActivePersistenceOwner("https://cp.test::bob");
  await hydrateManualPinnedOrderForAccount("https://cp.test::bob");
  expect(manualPinnedOrder()).toEqual([]);

  setActivePersistenceOwner("https://cp.test::alice");
  await hydrateManualPinnedOrderForAccount("https://cp.test::alice");
  expect(manualPinnedOrder()).toEqual(["s3", "s1", "s2"]);

  setActivePersistenceOwner(null);
  resetRailPanelStore();
});

test("railPanelStore audit regressions: filtered reorder preserves hidden pinned IDs, collapse exemptions, and viewport clamp", async () => {
  const {
    clampRailOverlayTop,
    mergeReorderedPinnedIds,
    selectCollapsedEntries,
  } = await import("../components/sidebar/railPanelStore");

  // Filtered view shows [s1, s3] while s2 and s4 are hidden -> moving s3 up swaps s1/s3 in place without losing s2/s4
  expect(mergeReorderedPinnedIds(["s1", "s2", "s3", "s4"], ["s1", "s3"], "s3", "up")).toEqual([
    "s3",
    "s2",
    "s1",
    "s4",
  ]);

  // Collapse limit=2 normally hides indices 2..4, except exempt active/lamp entry at index 4 stays visible
  const items = ["a", "b", "c", "d", "e"];
  const collapsed = selectCollapsedEntries(items, 2, false, (id) => id === "e");
  expect(collapsed.visibleEntries).toEqual(["a", "b", "e"]);
  expect(collapsed.isOverflowing).toBe(true);
  expect(collapsed.totalCount).toBe(5);

  // Viewport clamping prevents tall panels or bottom tiles from overflowing a 600px window
  expect(clampRailOverlayTop(550, 140, 600, 8, 8)).toBe(452);
  expect(clampRailOverlayTop(10, 140, 600, 54, 8)).toBe(54);
  expect(clampRailOverlayTop(200, 700, 600, 54, 8)).toBe(54);
});
