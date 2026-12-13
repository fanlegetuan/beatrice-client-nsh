/**
 * railPanelStore — cross-component bridge for collapsed rail hover secondary/L3 panels,
 * section lamp aggregation, and account-scoped manual pinned session ordering.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/cc-agent/sidebar/railPanelStore.ts`
 *   - `client/apps/desktop/src/renderer/features/cc-agent/sidebar/RailNav.tsx`
 *   - `client/apps/desktop/src/renderer/features/cc-agent/CCAgentSidebarUpper.tsx` (`RailPanels`)
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { SoloSessionItem } from "../../transport/types";
import { aggregateAttentionTone, type DotTone } from "./AttentionDot";

export type RailPanelSection = "projects" | "dialogues";

export interface RailPanelAnchor {
  right: number;
  top: number;
}

export interface RailLampScope {
  projectSessionIds: readonly string[];
  dialogueSessionIds: readonly string[];
}

export interface RailPreviewState {
  sessionId: string;
  anchorTop: number;
}

export interface RailPanelState {
  openSection: RailPanelSection | null;
  anchor: RailPanelAnchor | null;
  /** Opened explicitly via keyboard/click: hover close grace yields to explicit close (Esc / toggle / action). */
  openedViaKeyboard: boolean;
  openProjectKey: string | null;
  projectOpenedViaKeyboard: boolean;
  projectAnchor: RailPanelAnchor | null;
  lampScope: RailLampScope | null;
}

/** Upstream `railPanelStore.ts:47`: hover bridge grace delay when leaving tile or panel. */
export const RAIL_PANEL_CLOSE_GRACE_MS = 120;
/** Upstream `CCAgentSidebarUpper.tsx:4241`: fixed width of L1 and L2 floating rail panels. */
export const RAIL_PANEL_WIDTH = 264;
/** Upstream `CCAgentSidebarUpper.tsx:4248`: horizontal gap from rail right edge to L1 / L1 to L2. */
export const RAIL_PANEL_L1_GAP = 12;
export const RAIL_PANEL_L2_GAP = 8;
/** Upstream `CCAgentSidebarUpper.tsx:4711`: max scrollable list height inside rail panels. */
export const RAIL_PANEL_MAX_LIST_HEIGHT = 420;
/** Upstream `RailNav.tsx:44`: pinned tile hover preview card width. */
export const RAIL_PREVIEW_WIDTH = 208;
/** Upstream `CCAgentSidebarUpper.tsx:4303-4305`: default collapse limits inside rail panels. */
export const RAIL_PROJECT_COLLAPSE_LIMIT = 20;
export const RAIL_PROJECT_SESSION_COLLAPSE_LIMIT = 5;
export const RAIL_DIALOGUE_COLLAPSE_LIMIT = 10;

const CLOSED_FIELDS: Omit<RailPanelState, "lampScope"> = {
  openSection: null,
  anchor: null,
  openedViaKeyboard: false,
  openProjectKey: null,
  projectOpenedViaKeyboard: false,
  projectAnchor: null,
};

const INITIAL_STATE: RailPanelState = {
  ...CLOSED_FIELDS,
  lampScope: null,
};

export const railPanelState = signal<RailPanelState>(INITIAL_STATE);

/** Active pinned-tile hover preview card (rendered at AppShell overlay level so 78px rail never clips it). */
export const railPreviewState = signal<RailPreviewState | null>(null);

/** Account-scoped manual order of pinned session IDs (hydrated per account namespace on login). */
export const manualPinnedOrder = signal<string[]>([]);

/** Sessions with unread completed results (applies to both pinned and unpinned sessions; cleared on select/logout). */
export const unreadDoneSessionIds = signal<ReadonlySet<string>>(new Set());

export function markSessionUnreadDone(sessionId: string): void {
  if (!sessionId) return;
  const cur = unreadDoneSessionIds();
  if (cur.has(sessionId)) return;
  const next = new Set(cur);
  next.add(sessionId);
  unreadDoneSessionIds.set(next);
}

export function clearSessionUnreadDone(sessionId: string): void {
  const cur = unreadDoneSessionIds();
  if (!cur.has(sessionId)) return;
  const next = new Set(cur);
  next.delete(sessionId);
  unreadDoneSessionIds.set(next);
}

let closeTimer: ReturnType<typeof setTimeout> | null = null;
let projectCloseTimer: ReturnType<typeof setTimeout> | null = null;
let hydrationGen = 0;

function clearCloseTimer(): void {
  if (closeTimer !== null) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function clearProjectCloseTimer(): void {
  if (projectCloseTimer !== null) {
    clearTimeout(projectCloseTimer);
    projectCloseTimer = null;
  }
}

export const railPanelStore = {
  getSnapshot(): RailPanelState {
    return railPanelState();
  },

  openSection(
    section: RailPanelSection,
    anchor: RailPanelAnchor,
    viaKeyboard = false,
  ): void {
    clearCloseTimer();
    clearProjectCloseTimer();
    railPreviewState.set(null);
    const cur = railPanelState();
    railPanelState.set({
      ...cur,
      openSection: section,
      anchor,
      openedViaKeyboard: viaKeyboard,
      openProjectKey: null,
      projectAnchor: null,
      projectOpenedViaKeyboard: false,
    });
  },

  openProject(
    projectKey: string,
    anchor: RailPanelAnchor,
    viaKeyboard = false,
  ): void {
    clearCloseTimer();
    clearProjectCloseTimer();
    const cur = railPanelState();
    if (cur.openSection !== "projects") return;
    railPanelState.set({
      ...cur,
      openProjectKey: projectKey,
      projectAnchor: anchor,
      projectOpenedViaKeyboard: viaKeyboard,
    });
  },

  setLampScope(scope: RailLampScope | null): void {
    const cur = railPanelState();
    const prev = cur.lampScope;
    const same =
      (prev === null && scope === null) ||
      (prev !== null &&
        scope !== null &&
        prev.projectSessionIds.length === scope.projectSessionIds.length &&
        prev.dialogueSessionIds.length === scope.dialogueSessionIds.length &&
        prev.projectSessionIds.every((id, idx) => id === scope.projectSessionIds[idx]) &&
        prev.dialogueSessionIds.every((id, idx) => id === scope.dialogueSessionIds[idx]));
    if (same) return;
    railPanelState.set({ ...cur, lampScope: scope });
  },

  cancelClose(): void {
    clearCloseTimer();
  },

  scheduleClose(delayMs = RAIL_PANEL_CLOSE_GRACE_MS): void {
    const cur = railPanelState();
    if (cur.openedViaKeyboard || cur.openSection === null) return;
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (railPanelState().openedViaKeyboard) return;
      railPanelStore.closeAll();
    }, delayMs);
  },

  cancelProjectClose(): void {
    clearProjectCloseTimer();
  },

  scheduleProjectClose(delayMs = RAIL_PANEL_CLOSE_GRACE_MS): void {
    const cur = railPanelState();
    if (cur.openedViaKeyboard || cur.projectOpenedViaKeyboard || !cur.openProjectKey) return;
    clearProjectCloseTimer();
    projectCloseTimer = setTimeout(() => {
      projectCloseTimer = null;
      const latest = railPanelState();
      if (latest.openedViaKeyboard || latest.projectOpenedViaKeyboard) return;
      if (latest.openProjectKey) {
        railPanelState.set({
          ...latest,
          openProjectKey: null,
          projectAnchor: null,
          projectOpenedViaKeyboard: false,
        });
      }
    }, delayMs);
  },

  closeProject(): void {
    clearProjectCloseTimer();
    const cur = railPanelState();
    if (cur.openProjectKey === null) return;
    railPanelState.set({
      ...cur,
      openProjectKey: null,
      projectAnchor: null,
      projectOpenedViaKeyboard: false,
    });
  },

  closeAll(): void {
    clearCloseTimer();
    clearProjectCloseTimer();
    railPreviewState.set(null);
    const cur = railPanelState();
    if (cur.openSection !== null || cur.openProjectKey !== null) {
      railPanelState.set({ ...cur, ...CLOSED_FIELDS });
    }
  },
};

export function resetRailPanelStore(): void {
  hydrationGen += 1;
  clearCloseTimer();
  clearProjectCloseTimer();
  railPreviewState.set(null);
  railPanelState.set(INITIAL_STATE);
  manualPinnedOrder.set([]);
  unreadDoneSessionIds.set(new Set());
}

function parseManualPinnedOrder(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean = parsed.filter(
      (item): item is string => typeof item === "string" && item.length > 0,
    );
    return Array.from(new Set(clean));
  } catch {
    return [];
  }
}

/** Hydrate manual pinned session order for the active account namespace (generation-guarded against logout/account-switch races). */
export async function hydrateManualPinnedOrderForAccount(owner: string): Promise<void> {
  const gen = ++hydrationGen;
  const key = scopedStorageKey("manualPinnedOrder", owner);
  if (!key) {
    manualPinnedOrder.set([]);
    return;
  }
  try {
    const raw = await Storage.getItem(key);
    if (gen !== hydrationGen) return;
    manualPinnedOrder.set(parseManualPinnedOrder(raw));
  } catch (err) {
    reportSilentError("rail.hydratePinnedOrder", err);
  }
}

export function setManualPinnedOrder(order: readonly string[]): void {
  const unique = Array.from(new Set(order.filter((id) => typeof id === "string" && id.length > 0)));
  manualPinnedOrder.set(unique);
  const key = scopedStorageKey("manualPinnedOrder");
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(unique)).catch((err) =>
    reportSilentError("rail.savePinnedOrder", err),
  );
}

/** Sort pinned sessions by explicit manualPinnedOrder, falling back to updatedAt descending. */
export function sortPinnedByManualOrder(
  pinned: readonly SoloSessionItem[],
  order: readonly string[],
): SoloSessionItem[] {
  const rank = new Map<string, number>();
  order.forEach((id, idx) => rank.set(id, idx));
  return [...pinned].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return b.updatedAt - a.updatedAt;
  });
}

/**
 * Pure in-place merge reorder: swaps `sessionId` with its visible neighbor inside `visibleIds`
 * while preserving every filtered-out/hidden pinned ID in `allPinnedIds` at its original slot.
 */
export function mergeReorderedPinnedIds(
  allPinnedIds: readonly string[],
  visibleIds: readonly string[],
  sessionId: string,
  direction: "up" | "down",
): string[] {
  const visIdx = visibleIds.indexOf(sessionId);
  if (visIdx < 0) return [...allPinnedIds];
  const targetVisIdx = direction === "up" ? visIdx - 1 : visIdx + 1;
  if (targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return [...allPinnedIds];
  const reorderedVisible = [...visibleIds];
  const [moved] = reorderedVisible.splice(visIdx, 1);
  reorderedVisible.splice(targetVisIdx, 0, moved);

  const visibleSet = new Set(visibleIds);
  const mergedBase = [...allPinnedIds];
  for (const id of visibleIds) {
    if (!mergedBase.includes(id)) mergedBase.push(id);
  }
  let cursor = 0;
  return mergedBase.map((id) => (visibleSet.has(id) ? reorderedVisible[cursor++] ?? id : id));
}

/** Move a pinned session one slot up or down and persist the merged full pinned order. */
export function reorderPinnedSessionStep(
  visiblePinned: readonly SoloSessionItem[],
  sessionId: string,
  direction: "up" | "down",
  allPinned?: readonly SoloSessionItem[],
): string[] {
  const visibleIds = visiblePinned.map((s) => s.id);
  const fullIds = allPinned
    ? sortPinnedByManualOrder(allPinned, manualPinnedOrder()).map((s) => s.id)
    : Array.from(new Set([...manualPinnedOrder(), ...visibleIds]));
  const next = mergeReorderedPinnedIds(fullIds, visibleIds, sessionId, direction);
  setManualPinnedOrder(next);
  return next;
}

/**
 * Upstream `getSessionListCollapseView` parity: always renders the first `limit` entries plus
 * any entry beyond `limit` that is currently active or carries a running/attention lamp.
 */
export function selectCollapsedEntries<T>(
  entries: readonly T[],
  limit: number,
  showAll: boolean,
  isExempt: (entry: T) => boolean,
): { visibleEntries: T[]; isOverflowing: boolean; totalCount: number } {
  const totalCount = entries.length;
  if (showAll || totalCount <= limit) {
    return { visibleEntries: [...entries], isOverflowing: false, totalCount };
  }
  const visibleEntries: T[] = [];
  for (let i = 0; i < totalCount; i += 1) {
    if (i < limit || isExempt(entries[i])) {
      visibleEntries.push(entries[i]);
    }
  }
  return {
    visibleEntries,
    isOverflowing: visibleEntries.length < totalCount,
    totalCount,
  };
}

/** Clamp a floating rail overlay's vertical top coordinate within the viewport height. */
export function clampRailOverlayTop(
  desiredTop: number,
  overlayHeight: number,
  viewportHeight: number,
  minTop = 8,
  bottomMargin = 8,
): number {
  const maxTop = Math.max(minTop, viewportHeight - overlayHeight - bottomMargin);
  return Math.max(minTop, Math.min(desiredTop, maxTop));
}

export interface SessionLampSignals {
  runningSessionIds: ReadonlySet<string>;
  errorSessionIds: ReadonlySet<string>;
  awaitingSessionIds: ReadonlySet<string>;
  unreadDoneSessionIds: ReadonlySet<string>;
}

/** Derive a single session's running + attention dot tone (upstream RailNav.tsx:77-88). */
export function resolveSessionLamp(
  sessionId: string,
  signals: SessionLampSignals,
): { running: boolean; dotTone: DotTone | null } {
  const running = signals.runningSessionIds.has(sessionId);
  if (signals.errorSessionIds.has(sessionId)) return { running, dotTone: "error" };
  if (signals.awaitingSessionIds.has(sessionId)) return { running, dotTone: "awaiting" };
  if (signals.unreadDoneSessionIds.has(sessionId)) return { running, dotTone: "done" };
  return { running, dotTone: null };
}

/** Aggregate running + highest-priority attention dot (error > awaiting > done) across a group of sessions. */
export function aggregateSessionLamps(
  sessionIds: readonly string[],
  signals: SessionLampSignals,
): { running: boolean; dotTone: DotTone | null } {
  let running = false;
  const tones: Array<DotTone | null> = [];
  for (const id of sessionIds) {
    const lamp = resolveSessionLamp(id, signals);
    if (lamp.running) running = true;
    tones.push(lamp.dotTone);
  }
  return { running, dotTone: aggregateAttentionTone(tones) };
}

/** Format a compact relative timestamp for pinned tile hover preview cards. */
export function formatRailPreviewTime(updatedAt: number, now = Date.now(), isZh = true): string {
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 60) return isZh ? "刚刚" : "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isZh ? `${diffMin} 分钟前` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isZh ? `${diffHr} 小时前` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return isZh ? `${diffDay} 天前` : `${diffDay}d ago`;
}
