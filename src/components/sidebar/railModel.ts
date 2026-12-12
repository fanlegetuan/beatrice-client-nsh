/**
 * Pure helpers for the left sidebar rail (port of upstream `features/cc-agent/sidebar/RailNav.tsx`).
 */

/** Upstream `pinnedTileLabel`: a Latin first word (≥2 chars) up to 7 chars, else the first 4 chars. */
export function pinnedTileLabel(title: string): string {
  const trimmed = title.trim();
  const latinWord = /^[A-Za-z0-9][A-Za-z0-9.-]*/.exec(trimmed)?.[0];
  if (latinWord && latinWord.length >= 2) return latinWord.slice(0, 7);
  return trimmed.slice(0, 4);
}

/** Upstream `useSidebarResize` constants. */
export const LEFT_SIDEBAR_MIN_WIDTH = 180;
export const LEFT_SIDEBAR_MAX_WIDTH = 480;
export const LEFT_SIDEBAR_RAIL_THRESHOLD = 120;
export const LEFT_SIDEBAR_RAIL_WIDTH = 78;

/**
 * Upstream `useHorizontalResize` rail rule for a raw dragged width: under the threshold → rail
 * (expanded width untouched, `width: null`); otherwise leave rail and clamp to 180–480.
 * Non-finite input → `null` (ignore).
 */
export function resolveLeftSidebarDrag(raw: number): { rail: boolean; width: number | null } | null {
  if (!Number.isFinite(raw)) return null;
  if (raw < LEFT_SIDEBAR_RAIL_THRESHOLD) return { rail: true, width: null };
  return {
    rail: false,
    width: Math.round(Math.min(LEFT_SIDEBAR_MAX_WIDTH, Math.max(LEFT_SIDEBAR_MIN_WIDTH, raw))),
  };
}
