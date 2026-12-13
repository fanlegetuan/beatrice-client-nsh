/**
 * Pure models and account-isolated persistence for M6 Batch 1 Team Shell:
 *   - `TeamLayout` (`features/team/TeamLayout.tsx`, `NavBits.tsx`)
 *   - `ModeSwitcher` (`features/team/ModeSwitcher.tsx`)
 *   - `PinnedNav` (`features/team/PinnedNav.tsx`)
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { TeamPinRecord, TeamSpaceItem } from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. Upstream Layout Constants (`TeamLayout.tsx`, `NavBits.tsx`, `PinnedNav.tsx`)
// ---------------------------------------------------------------------------

/** Upstream `NavBits.tsx:10-13`: pill row 32px (`h-8`), 12px horizontal padding (`px-3`), 10px gap (`gap-2.5`). */
export const TEAM_NAV_ROW_HEIGHT = 32;
export const TEAM_NAV_ROW_PX = 12;
export const TEAM_NAV_ROW_GAP = 10;
export const TEAM_NAV_ICON_SIZE = 15;

/** Upstream `TeamLayout.tsx:229,476`: collapsible group header 24px (`h-6`), section gap 20px (`gap-5`). */
export const TEAM_NAV_GROUP_HEADER_HEIGHT = 24;
export const TEAM_NAV_SECTION_GAP = 20;

/** Upstream `NavBits.tsx:35-58`: 18px pill unread badge, capped at `99+`. */
export const TEAM_UNREAD_BADGE_SIZE = 18;
export const TEAM_UNREAD_BADGE_MAX = 99;

/** Upstream `TeamLayout.tsx:145-147`: narrow nav clamp & compact avatar switcher clearance. */
export const TEAM_NARROW_NAV_WIDTH = 240;
export const TEAM_COMPACT_SWITCHER_WIDTH = 32; // 28px button + 4px gap

/** Upstream `PinnedNav.tsx:56`: collapse pinned nav beyond 5 items. */
export const PINNED_PREVIEW_LIMIT = 5;

const CLOSED_GROUPS_SUFFIX = "team.nav.closedGroups.v1";
const SPACE_ORDER_SUFFIX = "team.spaceOrder";

// ---------------------------------------------------------------------------
// 2. Pure Helpers
// ---------------------------------------------------------------------------

/** Upstream `NavBits.tsx:57`: returns empty string when count <= 0, `max+` above max. */
export function formatUnreadCount(count: number, max = TEAM_UNREAD_BADGE_MAX): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  const whole = Math.floor(count);
  return whole > max ? `${max}+` : String(whole);
}

/**
 * Upstream `ModeSwitcher.tsx:86-91`:
 * Pinned spaces sort first; within the same pinned bucket, local order ranks items.
 */
export function sortTeamSpaces(
  spaces: readonly TeamSpaceItem[],
  order: readonly string[],
): TeamSpaceItem[] {
  const rank = new Map(order.map((id, idx) => [id, idx]));
  return [...spaces].sort((a, b) => {
    const pinnedDelta = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinnedDelta !== 0) return pinnedDelta;
    return (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length);
  });
}

/**
 * Upstream `ModeSwitcher.tsx:92-97`:
 * Reorder only within the same pinned/unpinned partition; cross-partition reorder is ignored.
 */
export function reorderTeamSpacesWithinGroup(
  spaces: readonly TeamSpaceItem[],
  order: readonly string[],
  fromId: string,
  toId: string,
): string[] | null {
  const sorted = sortTeamSpaces(spaces, order);
  const from = sorted.findIndex((s) => s.id === fromId);
  const to = sorted.findIndex((s) => s.id === toId);
  if (from < 0 || to < 0 || from === to) return null;
  if (Boolean(sorted[from].pinned) !== Boolean(sorted[to].pinned)) return null;
  const ids = sorted.map((s) => s.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  return ids;
}

/**
 * Upstream `ModeSwitcher.tsx:123-125`:
 * Sums unread counts across all *other* spaces (in Solo mode, currentSpaceId is null so all spaces count;
 * in Team mode, excludes the active space whose count is already shown on the Inbox row).
 */
export function computeOtherSpacesUnread(
  spaces: readonly TeamSpaceItem[],
  currentSpaceId: string | null,
  unreadBySpace: Readonly<Record<string, number>>,
): { total: number; breakdown: Array<{ id: string; name: string; count: number }> } {
  const breakdown: Array<{ id: string; name: string; count: number }> = [];
  let total = 0;
  for (const space of spaces) {
    if (currentSpaceId && space.id === currentSpaceId) continue;
    const count = Math.max(0, Math.floor(Number(unreadBySpace[space.id] ?? 0)));
    if (count > 0) {
      total += count;
      breakdown.push({ id: space.id, name: space.name, count });
    }
  }
  return { total, breakdown };
}

/** Upstream `PinnedNav.tsx:246-247`: slices visible vs hidden pinned items. */
export function sliceVisiblePins(
  pins: readonly TeamPinRecord[],
  expanded: boolean,
): { shown: TeamPinRecord[]; hidden: TeamPinRecord[]; hiddenCount: number } {
  const shown = expanded ? [...pins] : pins.slice(0, PINNED_PREVIEW_LIMIT);
  const hidden = pins.slice(shown.length);
  return { shown, hidden, hiddenCount: hidden.length };
}

/** Upstream `PinnedNav.tsx:255`: reorders the visible slice while preserving hidden pins at the tail. */
export function reorderVisiblePins(
  pins: readonly TeamPinRecord[],
  shownNextIds: readonly string[],
  expanded: boolean,
): TeamPinRecord[] {
  const { shown, hidden } = sliceVisiblePins(pins, expanded);
  const byId = new Map(shown.map((p) => [p.id, p]));
  const reorderedShown: TeamPinRecord[] = [];
  for (const id of shownNextIds) {
    const match = byId.get(id);
    if (match) {
      reorderedShown.push(match);
      byId.delete(id);
    }
  }
  for (const leftover of byId.values()) reorderedShown.push(leftover);
  return [...reorderedShown, ...hidden];
}

/** Moves a pinned item up (`delta = -1`) or down (`delta = +1`) within the visible slice. */
export function movePinByDelta(
  pins: readonly TeamPinRecord[],
  itemId: string,
  delta: -1 | 1,
  expanded: boolean,
): TeamPinRecord[] | null {
  const { shown } = sliceVisiblePins(pins, expanded);
  const idx = shown.findIndex((p) => p.id === itemId);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= shown.length) return null;
  const ids = shown.map((p) => p.id);
  const [moved] = ids.splice(idx, 1);
  ids.splice(target, 0, moved);
  return reorderVisiblePins(pins, ids, expanded);
}

/** Builds 1-based `{ id, position }` wire payload for `PUT /team/v1/spaces/{spaceId}/pins/reorder`. */
export function buildPinReorderWirePayload(
  pins: readonly TeamPinRecord[],
): Array<{ id: string; position: number }> {
  return pins
    .map((p) => p.pin_id || p.id)
    .filter((id) => id.trim().length > 0)
    .map((id, idx) => ({ id, position: idx + 1 }));
}

// ---------------------------------------------------------------------------
// 3. Account-Scoped Persistence (Generation-Guarded)
// ---------------------------------------------------------------------------

export const closedTeamNavGroups = signal<string[]>([]);
export const teamSpaceOrder = signal<string[]>([]);

let shellPrefGen = 0;

function closedGroupsKey(explicitOwner?: string): string {
  return scopedStorageKey(CLOSED_GROUPS_SUFFIX, explicitOwner) ?? `beatrice.${CLOSED_GROUPS_SUFFIX}`;
}

function spaceOrderKey(explicitOwner?: string): string {
  return scopedStorageKey(SPACE_ORDER_SUFFIX, explicitOwner) ?? `beatrice.${SPACE_ORDER_SUFFIX}`;
}

export function isTeamNavGroupClosed(group: string): boolean {
  return closedTeamNavGroups().includes(group);
}

export async function toggleTeamNavGroup(group: string, explicitOwner?: string): Promise<string[]> {
  const gen = shellPrefGen;
  const key = closedGroupsKey(explicitOwner);
  const prev = closedTeamNavGroups();
  const next = prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group];
  closedTeamNavGroups.set(next);
  try {
    await Storage.setItem(key, JSON.stringify(next));
  } catch (err) {
    reportSilentError("team.shell.closedGroups.save", err);
  }
  return gen === shellPrefGen ? next : closedTeamNavGroups();
}

export async function saveTeamSpaceOrder(ids: readonly string[], explicitOwner?: string): Promise<string[]> {
  const gen = shellPrefGen;
  const key = spaceOrderKey(explicitOwner);
  const cleaned = ids.filter((id) => typeof id === "string" && id.trim().length > 0);
  teamSpaceOrder.set(cleaned);
  try {
    await Storage.setItem(key, JSON.stringify(cleaned));
  } catch (err) {
    reportSilentError("team.shell.spaceOrder.save", err);
  }
  return gen === shellPrefGen ? cleaned : teamSpaceOrder();
}

export function resetTeamShellPrefs(): void {
  shellPrefGen += 1;
  closedTeamNavGroups.set([]);
  teamSpaceOrder.set([]);
}

export async function loadTeamShellPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++shellPrefGen;
  const gKey = closedGroupsKey(explicitOwner);
  const oKey = spaceOrderKey(explicitOwner);
  try {
    const [rawGroups, rawOrder] = await Promise.all([Storage.getItem(gKey), Storage.getItem(oKey)]);
    if (gen !== shellPrefGen) return;
    let groups: string[] = [];
    if (rawGroups) {
      try {
        const parsed: unknown = JSON.parse(rawGroups);
        if (Array.isArray(parsed)) groups = parsed.filter((x): x is string => typeof x === "string");
      } catch {
        groups = [];
      }
    }
    let order: string[] = [];
    if (rawOrder) {
      try {
        const parsed: unknown = JSON.parse(rawOrder);
        if (Array.isArray(parsed)) order = parsed.filter((x): x is string => typeof x === "string");
      } catch {
        order = [];
      }
    }
    closedTeamNavGroups.set(groups);
    teamSpaceOrder.set(order);
  } catch (err) {
    reportSilentError("team.shell.prefs.load", err);
  }
}
