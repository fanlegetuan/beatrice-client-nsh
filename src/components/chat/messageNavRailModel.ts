/**
 * Pure navigation model for chat message stream overlays:
 *   - MessageNavRail (left-edge prompt tick rail: entry derivation, active turn & visible range
 *     binary search, sliding hysteresis window, tick progression, room check)
 *   - PrevMessageJumpChip (previous prompt geometry, 4-state visibility gate, firstNonEmptyLine)
 *   - NewMessageIndicator (unread count & JumpToBottomChip mutual-exclusion rules)
 *
 * Upstream source of truth (read-only reference `beatrice/client`):
 *   - apps/desktop/src/renderer/components/chat/messageNavRailModel.ts
 *   - apps/desktop/src/renderer/components/chat/MessageNavRail.tsx
 *   - apps/desktop/src/renderer/components/chat/PrevMessageJumpChip.tsx
 *   - apps/desktop/src/renderer/components/chat/usePrevUserMessageInView.ts
 *   - apps/desktop/src/renderer/components/chat/MessageStream.tsx
 */

export interface NavRailMessageInput {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number };
  completedAt?: number;
  delivery?: "send" | "steer" | "queue";
  isSyntheticTrigger?: boolean;
  systemCardType?: string;
  automationOrigin?: string;
  attachmentNames?: readonly string[];
  attachmentCount?: number;
  turnCompleted?: boolean;
}

export interface NavRailEntry {
  /** User message id (scroll anchor key). */
  id: string;
  /** Automation-injected turn; rendered with subtle metadata flag. */
  isAutomation?: boolean;
  /** Single-line prompt preview (composer quote markers stripped; own text preferred). */
  preview: string;
  /** Count of unnamed attachments when preview is empty; rendered via i18n fallback. */
  attachmentsOnly?: number;
  /** Normalized single-line excerpt of this turn's assistant answer (max 200 chars). */
  answerExcerpt?: string;
}

/** Upstream messageNavRailModel.ts:52 — minimum prompt turns required to show the rail. */
export const NAV_RAIL_MIN_ENTRIES = 4;

/** Upstream messageNavRailModel.ts:60 — top offset when jumping to a turn so prior tail stays hidden. */
export const NAV_RAIL_JUMP_TOP_OFFSET_PX = 12;

/** Upstream messageNavRailModel.ts:66 — active turn threshold below container top (> jump offset). */
export const NAV_RAIL_ACTIVE_FUDGE_PX = 40;

/** Upstream messageNavRailModel.ts:69 — max excerpt characters (UI additionally clamps to 3 lines). */
export const NAV_RAIL_EXCERPT_MAX_CHARS = 200;

/** Upstream messageNavRailModel.ts:76 — idle history backfill target turn count. */
export const NAV_RAIL_BACKFILL_TARGET_ENTRIES = 8;

/** Upstream messageNavRailModel.ts:84 — max automatic backfill rounds per session. */
export const NAV_RAIL_BACKFILL_MAX_ROUNDS = 3;

/** Upstream messageNavRailModel.ts:106 — minimum left gutter: 8px margin + 24px rail + 12px safety gap. */
export const NAV_RAIL_MIN_GUTTER_PX = 44;

/** Upstream messageNavRailModel.ts:111 — vertical pitch per tick (2px bar + 7px gap). */
export const NAV_RAIL_TICK_PITCH_PX = 9;

/** Upstream messageNavRailModel.ts:115 — max ticks shown in a single sliding window. */
export const NAV_RAIL_MAX_TICKS = 50;

/** Upstream messageNavRailModel.ts:122 — minimum vertical rail height (`MIN_ENTRIES * TICK_PITCH`). */
export const NAV_RAIL_MIN_AVAIL_HEIGHT_PX = NAV_RAIL_MIN_ENTRIES * NAV_RAIL_TICK_PITCH_PX;

/** Upstream messageNavRailModel.ts:342 — bottom tolerance for visible range intersection. */
export const NAV_RAIL_RANGE_BOTTOM_EDGE_PX = 8;

/** Upstream messageNavRailModel.ts:498 — scrub auto-advance band near window edges. */
export const NAV_RAIL_SCRUB_EDGE_PX = 12;

/** Upstream messageNavRailModel.ts:500 — horizontal escape distance cancelling scrub advance. */
export const NAV_RAIL_SCRUB_ESCAPE_PX = 24;

/** Upstream MessageNavRail.tsx:72 — safety timeout clearing optimistic pending highlight. */
export const NAV_RAIL_PENDING_SAFETY_MS = 3000;

/** Upstream MessageNavRail.tsx:75 — idle dim timeout (dims to 0.4 opacity, never hides completely). */
export const NAV_RAIL_IDLE_HIDE_MS = 2000;

/** Upstream MessageNavRail.tsx:78 — idle opacity (`opacity-40`). */
export const NAV_RAIL_IDLE_OPACITY = 0.4;

/** Upstream MessageNavRail.tsx:83-84 — vertical padding reservations around rail band. */
export const NAV_RAIL_TOP_PX = 28;
export const NAV_RAIL_BOTTOM_EXTRA_PX = 16;

/** Upstream MessageNavRail.tsx:790 — full track width for tick bar (`w-[26px]`). */
export const NAV_RAIL_TICK_TRACK_WIDTH_PX = 26;

/** Upstream usePrevUserMessageInView.ts:40 — message bottom must pass above top + 8px. */
export const PREV_MSG_TOP_FUDGE_PX = 8;

/** Upstream usePrevUserMessageInView.ts:44 — idle auto-hide timeout for PrevMessageJumpChip. */
export const PREV_MSG_IDLE_HIDE_MS = 3000;

/** Upstream usePrevUserMessageInView.ts:47 — scroll direction dead zone (px). */
export const PREV_MSG_DIRECTION_DEAD_ZONE_PX = 1;

/** Strip internal composer quote HTML marker lines (upstream lib/chatQuotes.ts). */
export function stripChatQuoteMarkerLines(raw: string): string {
  return raw
    .split("\n")
    .filter((line) => !/^\s*>\s*<!--\s*(?:cindy|beatrice)-composer-quote\s*-->\s*$/i.test(line))
    .join("\n");
}

/**
 * Extract the first non-empty line (upstream PrevMessageJumpChip.tsx:32).
 */
export function firstNonEmptyLine(raw: string): string {
  return raw.split("\n").find((line) => line.trim().length > 0)?.trim() ?? "";
}

/**
 * Derive single-line prompt preview from user message visible text (upstream messageNavRailModel.ts:260).
 * Prefers the user's own text outside blockquote lines; falls back to stripped quote text.
 */
export function promptPreviewLine(visibleText: string): string {
  const lines = stripChatQuoteMarkerLines(visibleText).split("\n");
  const own = lines.find((line) => line.trim() && !line.trimStart().startsWith(">"));
  const anyLine = lines.find((line) => line.trim()) ?? "";
  return (own ?? anyLine).replace(/^\s*>\s?/, "").trim();
}

/**
 * Strip common Markdown noise into a readable single-line excerpt (upstream messageNavRailModel.ts:275).
 */
export function normalizeExcerpt(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-+]\s+/gm, "")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAV_RAIL_EXCERPT_MAX_CHARS);
}

function isSealedAssistantAnswer(message: NavRailMessageInput): boolean {
  if (message.turnCompleted === false) return false;
  if (message.turnCompleted === true) return true;
  if (message.streaming === true) return false;
  return (
    typeof message.completedAt === "number" ||
    (typeof message.usage?.costUsd === "number" && message.usage.costUsd > 0) ||
    (typeof message.usage?.outputTokens === "number" && message.usage.outputTokens > 0)
  );
}

/**
 * Derive navigation rail entries (one tick per real user prompt) from loaded messages.
 * Matches upstream messageNavRailModel.ts:141-234.
 */
export function deriveNavRailEntries(messages: ReadonlyArray<NavRailMessageInput>): NavRailEntry[] {
  const entries: NavRailEntry[] = [];
  let lastOwnsAnswers = false;
  let lastExcerptSealed = false;
  let pendingAnswers: NavRailMessageInput[] = [];
  let committedExcerpt: string | null = null;

  const excerptFromPending = (): string | null => {
    for (let i = pendingAnswers.length - 1; i >= 0; i -= 1) {
      const excerpt = normalizeExcerpt(pendingAnswers[i].content);
      if (excerpt) return excerpt;
    }
    return null;
  };

  const commitPendingIfAny = (): void => {
    const excerpt = excerptFromPending();
    if (excerpt) committedExcerpt = excerpt;
    pendingAnswers = [];
  };

  const applyToLastEntry = (): void => {
    const last = entries[entries.length - 1];
    if (last) {
      const live = lastExcerptSealed ? null : excerptFromPending();
      const excerpt = live ?? committedExcerpt;
      if (excerpt) last.answerExcerpt = excerpt;
    }
    pendingAnswers = [];
    committedExcerpt = null;
  };

  const closeAnswerTurn = (): void => {
    applyToLastEntry();
    lastOwnsAnswers = false;
    lastExcerptSealed = false;
  };

  for (const m of messages) {
    if (m.role === "user") {
      if (m.delivery === "steer") continue;
      if (m.isSyntheticTrigger || m.systemCardType) {
        closeAnswerTurn();
        continue;
      }
      let preview = promptPreviewLine(m.content);
      const attachmentNames = (m.attachmentNames ?? []).filter((n) => Boolean(n));
      if (!preview && attachmentNames.length > 0) {
        preview = attachmentNames.join(" · ");
      }
      const attachmentCount = m.attachmentCount ?? attachmentNames.length;
      if (preview) {
        closeAnswerTurn();
        entries.push({
          id: m.id,
          preview,
          isAutomation: Boolean(m.automationOrigin),
        });
        lastOwnsAnswers = true;
      } else if (attachmentCount > 0) {
        closeAnswerTurn();
        entries.push({
          id: m.id,
          preview: "",
          attachmentsOnly: attachmentCount,
          isAutomation: Boolean(m.automationOrigin),
        });
        lastOwnsAnswers = true;
      } else {
        closeAnswerTurn();
      }
      continue;
    }
    if (!lastOwnsAnswers) continue;
    if (m.role !== "assistant" || m.systemCardType) continue;
    const sealed = isSealedAssistantAnswer(m);
    if (m.content.trim().length > 0) pendingAnswers.push(m);
    if (sealed) {
      commitPendingIfAny();
      lastExcerptSealed = true;
    }
  }
  applyToLastEntry();
  return entries;
}

/** Idle history backfill predicate (upstream messageNavRailModel.ts:90). */
export function shouldBackfillForNavRail(input: {
  entryCount: number;
  hasMoreMessages: boolean;
  isLoadingMore: boolean;
  rounds: number;
}): boolean {
  if (!input.hasMoreMessages || input.isLoadingMore) return false;
  if (input.rounds >= NAV_RAIL_BACKFILL_MAX_ROUNDS) return false;
  return input.entryCount < NAV_RAIL_BACKFILL_TARGET_ENTRIES;
}

function lastIndexAtOrBelow(
  count: number,
  limit: number,
  topAt: (index: number) => number | null,
  inclusive: boolean,
): number {
  let lo = 0;
  let hi = count - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const top = topAt(mid) ?? Number.NEGATIVE_INFINITY;
    if (inclusive ? top <= limit : top < limit) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Pick active turn id via binary search (upstream messageNavRailModel.ts:300). */
export function pickActiveNavId(
  ids: ReadonlyArray<string>,
  thresholdTop: number,
  topAt: (index: number) => number | null,
): string | null {
  if (ids.length === 0) return null;
  const idx = lastIndexAtOrBelow(ids.length, thresholdTop, topAt, true);
  return idx >= 0 ? ids[idx] : ids[0];
}

export interface NavRailVisibleRange {
  startIndex: number;
  endIndex: number;
}

/** Pick visible turn range intersecting [viewTop, viewBottom) (upstream messageNavRailModel.ts:368). */
export function pickVisibleNavRange(
  ids: ReadonlyArray<string>,
  viewTop: number,
  viewBottom: number,
  topAt: (index: number) => number | null,
): NavRailVisibleRange | null {
  const n = ids.length;
  if (n === 0) return null;
  const endIndex = lastIndexAtOrBelow(n, viewBottom, topAt, false);
  if (endIndex < 0) return null;
  const startIndex = Math.min(endIndex, Math.max(0, lastIndexAtOrBelow(n, viewTop, topAt, true)));
  return { startIndex, endIndex };
}

export interface NavRailWindowPlan {
  startIndex: number;
  slotCount: number;
  capacity: number;
  pitchPx: number;
  hiddenBefore: number;
}

/** Sliding window planner with hysteresis & `⋯` placeholder slot accounting (upstream messageNavRailModel.ts:407). */
export function planNavRailWindow(input: {
  entryCount: number;
  availableHeightPx: number;
  activeIndex: number | null;
  anchorStart?: number | null;
  frozenStart?: number | null;
}): NavRailWindowPlan {
  const capacity = Math.min(
    NAV_RAIL_MAX_TICKS,
    Math.max(
      NAV_RAIL_MIN_ENTRIES,
      Math.floor(Math.max(0, input.availableHeightPx) / NAV_RAIL_TICK_PITCH_PX),
    ),
  );
  const pitchPx = NAV_RAIL_TICK_PITCH_PX;
  const entryCount = input.entryCount;
  if (entryCount <= capacity) {
    return { startIndex: 0, slotCount: Math.max(0, entryCount), capacity, pitchPx, hiddenBefore: 0 };
  }
  const active =
    input.activeIndex === null
      ? null
      : Math.min(Math.max(0, Math.round(input.activeIndex)), entryCount - 1);

  const place = (guess: number): NavRailWindowPlan => {
    let start = Math.max(0, Math.round(guess));
    for (let pass = 0; pass < 2; pass += 1) {
      const ticks = capacity - (start > 0 ? 1 : 0);
      const maxStart = Math.max(0, entryCount - ticks);
      if (input.frozenStart == null && active !== null && active > start + ticks - 1) {
        start = active - ticks + 1;
      }
      start = Math.min(Math.max(0, start), maxStart);
    }
    const slotCount = Math.max(1, capacity - (start > 0 ? 1 : 0));
    return { startIndex: start, slotCount, capacity, pitchPx, hiddenBefore: start };
  };

  if (input.frozenStart != null) return place(input.frozenStart);
  if (active === null) return place(entryCount);
  const margin = Math.max(1, Math.min(8, Math.floor(capacity / 8)));
  const half = Math.floor((capacity - 1) / 2);
  if (input.anchorStart != null) {
    const raw = Math.max(0, Math.round(input.anchorStart));
    const anchor = Math.min(raw, Math.max(0, entryCount - (capacity - (raw > 0 ? 1 : 0))));
    const ticks = capacity - (anchor > 0 ? 1 : 0);
    if (active >= anchor + margin && active <= anchor + ticks - 1 - margin) return place(anchor);
  }
  return place(active - half);
}

/** Step sliding window by ±1 during edge advance (upstream messageNavRailModel.ts:476). */
export function stepNavRailWindow(input: {
  start: number;
  dir: number;
  entryCount: number;
  capacity: number;
}): { start: number; targetIndex: number } | null {
  const dir = input.dir < 0 ? -1 : 1;
  const ticksAt = (start: number) => Math.max(1, input.capacity - (start > 0 ? 1 : 0));
  const maxStart = Math.max(
    0,
    input.entryCount - (input.entryCount > input.capacity ? ticksAt(1) : ticksAt(0)),
  );
  const next = Math.min(Math.max(0, input.start + dir), maxStart);
  if (next === input.start) return null;
  const targetIndex = Math.min(
    Math.max(0, input.entryCount - 1),
    dir > 0 ? next + ticksAt(next) - 1 : next,
  );
  return { start: next, targetIndex };
}

/** Scrub edge auto-advance direction (upstream messageNavRailModel.ts:509). */
export function pickScrubEdgeDirection(input: {
  clientX: number;
  clientY: number;
  railLeft: number;
  railRight: number;
  bandTop: number;
  bandBottom: number;
  startIndex: number;
  slotCount: number;
  entryCount: number;
}): -1 | 0 | 1 {
  if (
    input.clientX < input.railLeft - NAV_RAIL_SCRUB_ESCAPE_PX ||
    input.clientX > input.railRight + NAV_RAIL_SCRUB_ESCAPE_PX
  ) {
    return 0;
  }
  if (input.clientY <= input.bandTop + NAV_RAIL_SCRUB_EDGE_PX) {
    return input.startIndex > 0 ? -1 : 0;
  }
  if (input.clientY >= input.bandBottom - NAV_RAIL_SCRUB_EDGE_PX) {
    return input.startIndex + input.slotCount < input.entryCount ? 1 : 0;
  }
  return 0;
}

/** Ripple progression weight for tick at `distance` from hovered/scrubbed tick (upstream messageNavRailModel.ts:551). */
export function planNavRailTickProgress(distance: number | null): number {
  if (distance === null) return 0;
  if (distance === 0) return 1;
  if (distance === 1) return 0.7;
  if (distance === 2) return 0.4;
  if (distance === 3) return 0.2;
  return 0;
}

/**
 * Convert upstream `scaleX(0.2308 + 0.7692 * progress)` on `w-[26px]` to exact pixel width
 * (6px resting, 10px/14px/20px ripple, 26px hovered — matches upstream MessageNavRail.tsx:799-801
 * where active/inView differentiate via `text-primary` color and `0.9`/`0.65` opacity).
 */
export function computeNavRailTickWidthPx(progress: number): number {
  return Math.round(NAV_RAIL_TICK_TRACK_WIDTH_PX * (0.2308 + 0.7692 * Math.max(0, Math.min(1, progress))));
}

/**
 * Compute top offset (px) inside the rail container for the hovered tick preview card so it tracks
 * the hovered tick vertically while staying clamped inside the visible viewport.
 */
export function computeNavRailPreviewTopPx(input: {
  containerHeight: number;
  bottomOffset: number;
  shownCount: number;
  hasHiddenBefore: boolean;
  hoveredSlotIndex: number;
  pitchPx: number;
}): number {
  const padTop = NAV_RAIL_TOP_PX;
  const padBottom = input.bottomOffset + NAV_RAIL_BOTTOM_EXTRA_PX;
  const innerHeight = Math.max(0, input.containerHeight - padTop - padBottom);
  const totalSlots = input.shownCount + (input.hasHiddenBefore ? 1 : 0);
  const bandHeight = totalSlots * input.pitchPx;
  const bandTop = padTop + Math.max(0, (innerHeight - bandHeight) / 2);
  const slotRow = input.hoveredSlotIndex + (input.hasHiddenBefore ? 1 : 0);
  const tickCenterY = bandTop + slotRow * input.pitchPx + input.pitchPx / 2;
  const estimatedHalfCard = 28;
  const minTop = 8;
  const maxTop = Math.max(minTop, input.containerHeight - padBottom - 84);
  return Math.round(Math.min(maxTop, Math.max(minTop, tickCenterY - estimatedHalfCard)));
}

/** Check if left gutter beside centered content column fits the nav rail (upstream messageNavRailModel.ts:564). */
export function hasNavRailRoom(containerWidthPx: number, contentMaxWidthPx: number): boolean {
  if (containerWidthPx <= 0) return false;
  const contentWidth = Math.min(containerWidthPx, contentMaxWidthPx);
  return (containerWidthPx - contentWidth) / 2 >= NAV_RAIL_MIN_GUTTER_PX;
}

/** Compute scroll offset for jumping to a turn with `NAV_RAIL_JUMP_TOP_OFFSET_PX` top breathing room. */
export function computeNavRailJumpOffset(messageTopY: number, contentPaddingTop: number): number {
  return Math.max(0, Math.round(contentPaddingTop + messageTopY - NAV_RAIL_JUMP_TOP_OFFSET_PX));
}

/**
 * Pick the nearest user message completely scrolled above viewport top (upstream usePrevUserMessageInView.ts:97-111).
 * `bottomAt(index)` returns the message's bottom edge in scroll-content coordinates.
 */
export function pickPrevUserMessageId(
  ids: ReadonlyArray<string>,
  scrollTop: number,
  bottomAt: (index: number) => number | null,
): string | null {
  if (ids.length === 0) return null;
  const threshold = scrollTop + PREV_MSG_TOP_FUDGE_PX;
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const bottom = bottomAt(i);
    if (bottom === null) continue;
    if (bottom < threshold) return ids[i];
  }
  return null;
}

/** 4-state visibility gate for PrevMessageJumpChip (upstream usePrevUserMessageInView.ts:203). */
export function resolvePrevChipDisplayId(state: {
  computedId: string | null;
  suppressed: boolean;
  idleHidden: boolean;
  scrollingDown: boolean;
  navRailCoversNav: boolean;
}): string | null {
  if (
    state.navRailCoversNav ||
    state.suppressed ||
    state.idleHidden ||
    state.scrollingDown
  ) {
    return null;
  }
  return state.computedId;
}

/**
 * Turn-deduplicated unread message key collector — exact port of upstream
 * `components/chat/unreadCount.ts` (`collectUnreadKeys`).
 *
 * Counts tail-appended turns only (immune to prepended history pages & full resets), deduplicates
 * multiple assistant messages within one turn into a single `turn:<userId>` key, and records
 * `supersedes` when a previously unknown turn start arrives later.
 */
export interface UnreadCountMessage {
  id: string;
  role: string;
  isSyntheticTrigger?: boolean;
  delivery?: string;
}

export interface UnreadKeyUpdate {
  keys: string[];
  supersedes: string[];
}

const UNKNOWN_TURN_KEY = "turn:";

function isUnreadTurnBoundary(m: UnreadCountMessage): boolean {
  return m.role === "user" && m.delivery !== "steer";
}

export function collectUnreadKeys(args: {
  prevIds: ReadonlySet<string>;
  messages: ReadonlyArray<UnreadCountMessage>;
  nearBottom: boolean;
  isLocalUserSend?: (id: string) => boolean;
}): UnreadKeyUpdate {
  const none: UnreadKeyUpdate = { keys: [], supersedes: [] };
  if (args.nearBottom || args.prevIds.size === 0) return none;

  let lastSeenIdx = -1;
  for (let i = args.messages.length - 1; i >= 0; i -= 1) {
    if (args.prevIds.has(args.messages[i].id)) {
      lastSeenIdx = i;
      break;
    }
  }
  if (lastSeenIdx === -1) return none;

  const start = lastSeenIdx + 1;
  let turnKey = UNKNOWN_TURN_KEY;
  let boundaryBeforeStart = false;
  for (let i = start - 1; i >= 0; i -= 1) {
    if (isUnreadTurnBoundary(args.messages[i])) {
      turnKey = `turn:${args.messages[i].id}`;
      boundaryBeforeStart = !args.prevIds.has(args.messages[i].id);
      break;
    }
  }

  const keys = new Set<string>();
  const supersedes: string[] = [];
  for (let i = start; i < args.messages.length; i += 1) {
    const m = args.messages[i];
    if (isUnreadTurnBoundary(m)) {
      turnKey = `turn:${m.id}`;
      boundaryBeforeStart = false;
    }
    if (args.prevIds.has(m.id)) continue;
    if (m.isSyntheticTrigger) continue;
    if (m.role === "assistant") {
      keys.add(turnKey);
      if (boundaryBeforeStart && !supersedes.includes(UNKNOWN_TURN_KEY)) {
        supersedes.push(UNKNOWN_TURN_KEY);
      }
    } else if (m.role === "ask_user" || m.role === "plan_review") {
      keys.add(m.id);
    } else if (m.role === "user" && args.isLocalUserSend?.(m.id) === false) {
      keys.add(m.id);
    }
  }
  return { keys: [...keys], supersedes };
}

