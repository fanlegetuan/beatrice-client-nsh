/**
 * Scroll-follow decisions for the Solo message stream — port of upstream
 * `components/chat/autoFollowIntent.ts` (`resolveNearBottomOnScroll`) and the jump-to-bottom chip
 * rules in `components/chat/MessageStream.tsx` (`handleScroll`). Pure: no timers, no UI.
 */

/** Upstream `MessageStream` `threshold` for "near bottom". */
export const NEAR_BOTTOM_THRESHOLD_PX = 100;
/** Upstream `REPIN_AT_BOTTOM_PX`: this close counts as at the bottom. */
export const AT_BOTTOM_PX = 8;
/** Upstream `SCROLL_DIRECTION_DEAD_ZONE_PX`. */
export const SCROLL_DIRECTION_DEAD_ZONE_PX = 1;
/** Upstream `JUMP_DOWN_IDLE_MS`: the chip hides after this long without scrolling down. */
export const JUMP_DOWN_IDLE_MS = 2000;

export function distanceFromBottom(e: {
  offset: { y: number };
  contentSize: { height: number };
  size: { height: number };
}): number {
  return Math.max(0, e.contentSize.height - e.offset.y - e.size.height);
}

/**
 * Hysteresis of upstream `resolveNearBottomOnScroll`: leaving the bottom needs an upward scroll
 * past the threshold; re-pinning needs reaching the bottom (or scrolling down within threshold).
 */
export function resolveNearBottomOnScroll(args: {
  wasNearBottom: boolean;
  distanceFromBottom: number;
  scrollDelta: number;
  thresholdPx?: number;
  directionDeadZonePx?: number;
  atBottomPx?: number;
}): boolean {
  const threshold = args.thresholdPx ?? NEAR_BOTTOM_THRESHOLD_PX;
  const deadZone = args.directionDeadZonePx ?? SCROLL_DIRECTION_DEAD_ZONE_PX;
  const atBottom = args.atBottomPx ?? AT_BOTTOM_PX;
  if (args.distanceFromBottom >= threshold) {
    if (!args.wasNearBottom) return false;
    return args.scrollDelta >= -deadZone;
  }
  if (args.wasNearBottom) return true;
  if (args.distanceFromBottom <= atBottom && args.scrollDelta >= 0) return true;
  return args.scrollDelta > deadZone;
}

export type JumpChipAction = "hide" | "show-and-arm-idle" | "keep";

/**
 * Upstream chip rule: at the bottom → hide; scrolling down while away from it → show (and restart
 * the 2s idle timer); scrolling up → hide at once (the jump-down intent is gone).
 */
export function jumpChipActionOnScroll(nearBottom: boolean, scrollDelta: number): JumpChipAction {
  if (nearBottom) return "hide";
  if (scrollDelta > SCROLL_DIRECTION_DEAD_ZONE_PX) return "show-and-arm-idle";
  if (scrollDelta < -SCROLL_DIRECTION_DEAD_ZONE_PX) return "hide";
  return "keep";
}

/** Scroll offset that shows the end of the content (exact, instead of relying on clamping). */
export function bottomScrollOffset(contentHeight: number, viewportHeight: number): number {
  return Math.max(0, contentHeight - viewportHeight);
}
