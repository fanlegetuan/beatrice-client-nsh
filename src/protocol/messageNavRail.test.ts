/**
 * M2 Batch 2 unit tests: MessageNavRail pure model, PrevMessageJumpChip geometry & 4-state gate,
 * NewMessageIndicator mutual exclusion, and messageNavRailEnabled Rule-20 override persistence.
 */
import { Storage } from "nsh";
import { expect, test } from "nsh/test";
import {
  NAV_RAIL_ACTIVE_FUDGE_PX,
  NAV_RAIL_EXCERPT_MAX_CHARS,
  NAV_RAIL_JUMP_TOP_OFFSET_PX,
  NAV_RAIL_MAX_TICKS,
  NAV_RAIL_MIN_AVAIL_HEIGHT_PX,
  NAV_RAIL_MIN_ENTRIES,
  NAV_RAIL_MIN_GUTTER_PX,
  NAV_RAIL_TICK_PITCH_PX,
  collectUnreadKeys,
  computeNavRailJumpOffset,
  computeNavRailPreviewTopPx,
  computeNavRailTickWidthPx,
  deriveNavRailEntries,
  firstNonEmptyLine,
  hasNavRailRoom,
  normalizeExcerpt,
  pickActiveNavId,
  pickPrevUserMessageId,
  pickScrubEdgeDirection,
  pickVisibleNavRange,
  planNavRailTickProgress,
  planNavRailWindow,
  promptPreviewLine,
  resolvePrevChipDisplayId,
  shouldBackfillForNavRail,
  stepNavRailWindow,
  type NavRailMessageInput,
} from "../components/chat/messageNavRailModel";
import {
  loadPersonalPrefsFromStorage,
  messageNavRailCustomized,
  messageNavRailEnabled,
  resetM3AccountState,
  setPersonalPref,
} from "../state/m3Store";
import { scopedStorageKey, setActivePersistenceOwner } from "../state/persistence";
import { compositeHexOver } from "../theme/elevation";

test("deriveNavRailEntries filters steer/synthetic/system rows, strips quote markers, and pairs sealed/live answer excerpts", () => {
  const messages: NavRailMessageInput[] = [
    {
      id: "u1",
      role: "user",
      content: "> <!-- cindy-composer-quote -->\n> Quoted context\n\nImplement **MarkdownTable** modal",
    },
    {
      id: "a1",
      role: "assistant",
      content: "## Done\nAdded [table](https://example.com) with `sort` and **filter**.",
      completedAt: 1000,
    },
    { id: "u-steer", role: "user", content: "Steer mid-turn note", delivery: "steer" },
    { id: "a1-live", role: "assistant", content: "Unsealed follow-up after seal", streaming: true },
    { id: "u-synth", role: "user", content: "Synthetic trigger", isSyntheticTrigger: true },
    { id: "a-synth", role: "assistant", content: "Should not attach to u1" },
    { id: "u2", role: "user", content: "   ", attachmentNames: ["spec.md", "shot.png"] },
    { id: "a2", role: "assistant", content: "Streaming live answer...", streaming: true },
    { id: "u3", role: "user", content: "", attachmentCount: 2, automationOrigin: "cron" },
    { id: "u-empty", role: "user", content: "   " },
  ];

  const entries = deriveNavRailEntries(messages);
  expect(entries.length).toBe(3);
  expect(entries[0]).toEqual({
    id: "u1",
    preview: "Implement **MarkdownTable** modal",
    isAutomation: false,
    answerExcerpt: "Done Added table with sort and filter.",
  });
  expect(entries[1]).toEqual({
    id: "u2",
    preview: "spec.md · shot.png",
    isAutomation: false,
    answerExcerpt: "Streaming live answer...",
  });
  expect(entries[2]).toEqual({
    id: "u3",
    preview: "",
    attachmentsOnly: 2,
    isAutomation: true,
  });

  // Full-quote user message falls back to stripped quote line
  expect(promptPreviewLine("> <!-- beatrice-composer-quote -->\n> Only quoted line")).toBe("Only quoted line");
  expect(normalizeExcerpt("A".repeat(300)).length).toBe(NAV_RAIL_EXCERPT_MAX_CHARS);
});

test("pickActiveNavId, pickVisibleNavRange, and hasNavRailRoom match upstream thresholds", () => {
  const ids = ["u1", "u2", "u3", "u4", "u5"];
  const tops: Array<number | null> = [null, 100, 420, 900, 1400];

  // Unmounted prefix (null = -Infinity) is treated as above threshold
  expect(pickActiveNavId(ids, 50 + NAV_RAIL_ACTIVE_FUDGE_PX, (i) => tops[i])).toBe("u1");
  expect(pickActiveNavId(ids, 420, (i) => tops[i])).toBe("u3");
  expect(pickActiveNavId(ids, 1500, (i) => tops[i])).toBe("u5");

  // Visible range intersects [viewTop, viewBottom)
  expect(pickVisibleNavRange(ids, 120, 920, (i) => tops[i])).toEqual({
    startIndex: 1,
    endIndex: 3,
  });
  // Before any turn begins -> null
  expect(pickVisibleNavRange(["u1", "u2"], 0, 50, (i) => [100, 300][i])).toBeNull();

  // Room check: (container - content) / 2 >= 44px
  expect(NAV_RAIL_MIN_GUTTER_PX).toBe(44);
  expect(hasNavRailRoom(860 + 88, 860)).toBe(true);
  expect(hasNavRailRoom(860 + 86, 860)).toBe(false);
  expect(hasNavRailRoom(600, 860)).toBe(false);
  expect(computeNavRailJumpOffset(200, 18)).toBe(200 + 18 - NAV_RAIL_JUMP_TOP_OFFSET_PX);
});

test("planNavRailWindow, stepNavRailWindow, pickScrubEdgeDirection, and ripple tick widths match upstream", () => {
  expect(NAV_RAIL_MIN_ENTRIES).toBe(4);
  expect(NAV_RAIL_TICK_PITCH_PX).toBe(9);
  expect(NAV_RAIL_MIN_AVAIL_HEIGHT_PX).toBe(36);

  // Small thread fits without hiddenBefore
  const small = planNavRailWindow({ entryCount: 6, availableHeightPx: 200, activeIndex: 2 });
  expect(small).toEqual({ startIndex: 0, slotCount: 6, capacity: 22, pitchPx: 9, hiddenBefore: 0 });

  // Huge thread caps capacity at NAV_RAIL_MAX_TICKS (50) and accounts for ⋯ placeholder slot
  const huge = planNavRailWindow({ entryCount: 120, availableHeightPx: 2000, activeIndex: 119 });
  expect(huge.capacity).toBe(NAV_RAIL_MAX_TICKS);
  expect(huge.slotCount).toBe(NAV_RAIL_MAX_TICKS - 1);
  expect(huge.startIndex + huge.slotCount).toBe(120);
  expect(huge.hiddenBefore).toBe(huge.startIndex);

  // Hysteresis keeps anchorStart stable when active stays inside margin
  const anchored = planNavRailWindow({
    entryCount: 40,
    availableHeightPx: 180, // capacity 20
    activeIndex: 15,
    anchorStart: 10,
  });
  expect(anchored.startIndex).toBe(10);

  // Step forward from 0 introduces ⋯ placeholder and targets the new tail slot
  const stepped = stepNavRailWindow({ start: 0, dir: 1, entryCount: 20, capacity: 10 });
  expect(stepped).toEqual({ start: 1, targetIndex: 9 });
  expect(stepNavRailWindow({ start: 0, dir: -1, entryCount: 20, capacity: 10 })).toBeNull();

  // Scrub edge direction stops if pointer escapes horizontally
  expect(
    pickScrubEdgeDirection({
      clientX: 100,
      clientY: 10,
      railLeft: 8,
      railRight: 32,
      bandTop: 0,
      bandBottom: 200,
      startIndex: 2,
      slotCount: 10,
      entryCount: 30,
    }),
  ).toBe(0);
  expect(
    pickScrubEdgeDirection({
      clientX: 20,
      clientY: 195,
      railLeft: 8,
      railRight: 32,
      bandTop: 0,
      bandBottom: 200,
      startIndex: 2,
      slotCount: 10,
      entryCount: 30,
    }),
  ).toBe(1);

  // Ripple progress & unified resting tick widths (upstream scaleX(0.2308 + 0.7692 * p) on 26px)
  expect(planNavRailTickProgress(0)).toBe(1);
  expect(planNavRailTickProgress(1)).toBe(0.7);
  expect(planNavRailTickProgress(2)).toBe(0.4);
  expect(planNavRailTickProgress(3)).toBe(0.2);
  expect(planNavRailTickProgress(4)).toBe(0);
  expect(computeNavRailTickWidthPx(1)).toBe(26);
  expect(computeNavRailTickWidthPx(0)).toBe(6);

  // Preview card dynamic vertical tracking stays clamped and tracks first vs last tick
  const topFirst = computeNavRailPreviewTopPx({
    containerHeight: 700,
    bottomOffset: 0,
    shownCount: 20,
    hasHiddenBefore: false,
    hoveredSlotIndex: 0,
    pitchPx: 9,
  });
  const topLast = computeNavRailPreviewTopPx({
    containerHeight: 700,
    bottomOffset: 0,
    shownCount: 20,
    hasHiddenBefore: false,
    hoveredSlotIndex: 19,
    pitchPx: 9,
  });
  expect(topLast).toBeGreaterThan(topFirst);

  // Backfill budget
  expect(shouldBackfillForNavRail({ entryCount: 3, hasMoreMessages: true, isLoadingMore: false, rounds: 0 })).toBe(true);
  expect(shouldBackfillForNavRail({ entryCount: 8, hasMoreMessages: true, isLoadingMore: false, rounds: 0 })).toBe(false);
  expect(shouldBackfillForNavRail({ entryCount: 3, hasMoreMessages: true, isLoadingMore: false, rounds: 3 })).toBe(false);
});

test("PrevMessageJumpChip geometry, firstNonEmptyLine, and 4-state + navRail deduplication gate", () => {
  expect(firstNonEmptyLine("\n  \n  First real prompt \nSecond line")).toBe("First real prompt");
  expect(firstNonEmptyLine("   \n")).toBe("");

  const ids = ["u1", "u2", "u3"];
  const bottoms = [120, 480, 900];
  // scrollTop 500 -> threshold 508 -> u2 (480 < 508) is nearest scrolled past
  expect(pickPrevUserMessageId(ids, 500, (i) => bottoms[i])).toBe("u2");
  // scrollTop 80 -> threshold 88 -> none scrolled past yet
  expect(pickPrevUserMessageId(ids, 80, (i) => bottoms[i])).toBeNull();

  // Deduplication & 4-state gate
  expect(
    resolvePrevChipDisplayId({
      computedId: "u2",
      suppressed: false,
      idleHidden: false,
      scrollingDown: false,
      navRailCoversNav: false,
    }),
  ).toBe("u2");
  expect(
    resolvePrevChipDisplayId({
      computedId: "u2",
      suppressed: false,
      idleHidden: false,
      scrollingDown: false,
      navRailCoversNav: true,
    }),
  ).toBeNull();
  expect(
    resolvePrevChipDisplayId({
      computedId: "u2",
      suppressed: true,
      idleHidden: false,
      scrollingDown: false,
      navRailCoversNav: false,
    }),
  ).toBeNull();
  expect(
    resolvePrevChipDisplayId({
      computedId: "u2",
      suppressed: false,
      idleHidden: false,
      scrollingDown: true,
      navRailCoversNav: false,
    }),
  ).toBeNull();
});

test("collectUnreadKeys deduplicates multi-message assistant turns, ignores prepended history, and handles supersedes", () => {
  const prev = new Set(["u1", "a1"]);
  // 1. Multiple assistant messages in the same turn share a single turn:u1 key
  const sameTurn = collectUnreadKeys({
    prevIds: prev,
    messages: [
      { id: "u1", role: "user" },
      { id: "a1", role: "assistant" },
      { id: "a2", role: "assistant" },
      { id: "a3", role: "assistant" },
    ],
    nearBottom: false,
  });
  expect(sameTurn).toEqual({ keys: ["turn:u1"], supersedes: [] });

  // 2. Prepended older history rows are NOT counted as unread
  const prepended = collectUnreadKeys({
    prevIds: prev,
    messages: [
      { id: "u0", role: "user" },
      { id: "a0", role: "assistant" },
      { id: "u1", role: "user" },
      { id: "a1", role: "assistant" },
    ],
    nearBottom: false,
  });
  expect(prepended).toEqual({ keys: [], supersedes: [] });

  // 3. Near bottom does not accumulate unread keys
  const atBottom = collectUnreadKeys({
    prevIds: prev,
    messages: [
      { id: "u1", role: "user" },
      { id: "a1", role: "assistant" },
      { id: "a2", role: "assistant" },
    ],
    nearBottom: true,
  });
  expect(atBottom).toEqual({ keys: [], supersedes: [] });

  // 4. Supersedes unknown turn key when turn start is backfilled before tail continuation
  const backfilled = collectUnreadKeys({
    prevIds: new Set(["a1"]),
    messages: [
      { id: "u1", role: "user" },
      { id: "a1", role: "assistant" },
      { id: "a2", role: "assistant" },
    ],
    nearBottom: false,
  });
  expect(backfilled).toEqual({ keys: ["turn:u1"], supersedes: ["turn:"] });
});

test("compositeHexOver produces opaque blended colors for translucent hover tokens", () => {
  // Translucent white #ffffff0f (~5.88% alpha) over #000000 -> #0f0f0f (opaque 6-digit hex)
  expect(compositeHexOver("#000000", "#ffffff0f")).toBe("#0f0f0f");
  // Fully opaque overlay replaces base
  expect(compositeHexOver("#112233", "#aabbcc")).toBe("#aabbcc");
  // Zero-alpha overlay leaves base unchanged
  expect(compositeHexOver("#112233", "#ffffff00")).toBe("#112233");
});

test("messageNavRailEnabled follows upstream Rule-20 override storage and isolates accounts across cold reload", async () => {
  setActivePersistenceOwner("nav-acct-1");
  resetM3AccountState();
  expect(messageNavRailEnabled()).toBe(true);
  expect(messageNavRailCustomized()).toBe(false);

  const realKey = scopedStorageKey("pref.messageNavRailEnabled");
  expect(realKey).toBe("beatrice.acct.v1.nav-acct-1.pref.messageNavRailEnabled");

  // Disabling writes override "false" under the real versioned account key
  setPersonalPref("messageNavRailEnabled", "false");
  expect(messageNavRailEnabled()).toBe(false);
  expect(messageNavRailCustomized()).toBe(true);
  expect(await Storage.getItem(realKey!)).toBe("false");

  // Another account stays at default true
  setActivePersistenceOwner("nav-acct-2");
  loadPersonalPrefsFromStorage();
  await new Promise((r) => setTimeout(r, 15));
  expect(messageNavRailEnabled()).toBe(true);
  expect(messageNavRailCustomized()).toBe(false);

  // Cold reload back into nav-acct-1 restores override false
  setActivePersistenceOwner("nav-acct-1");
  loadPersonalPrefsFromStorage();
  await new Promise((r) => setTimeout(r, 15));
  expect(messageNavRailEnabled()).toBe(false);
  expect(messageNavRailCustomized()).toBe(true);

  // Resetting to default removes the real storage key and clears customized flag
  setPersonalPref("messageNavRailEnabled", "true");
  expect(messageNavRailEnabled()).toBe(true);
  expect(messageNavRailCustomized()).toBe(false);
  expect(await Storage.getItem(realKey!)).toBeNull();

  setActivePersistenceOwner(null);
  resetM3AccountState();
});
