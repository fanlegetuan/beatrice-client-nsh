/**
 * sidebarPeekModel — pure 4-state sidebar hover-peek state machine.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/hooks/useSidebarPeek.ts`
 *
 * States:
 *   - `idle`: normal in-flow sidebar (hidden / rail / expanded)
 *   - `peeking`: fixed floating overlay drawer slid in over content
 *   - `peekClosing`: drawer sliding out (`200ms` -> `idle`)
 *   - `pinning`: drawer pinned open while in-flow sidebar expands (`300ms` -> `idle`)
 *
 * Key invariants:
 *   - Hover intent delay `120ms` before opening.
 *   - Close grace delay `160ms` on trigger/drawer leave (cancelled on re-enter).
 *   - Any collapse (`isCollapsed: false -> true`) engages `hoverLocked` so a pointer resting on
 *     the toggle button never bounces peek right back open until the pointer leaves the trigger.
 *   - Disabling (`enabled: false`, e.g. Settings overlay) immediately clears timers and resets.
 */

export type SidebarPeekState = "idle" | "peeking" | "peekClosing" | "pinning";

/** Upstream `useSidebarPeek.ts:34`: hover intent delay before opening peek drawer. */
export const PEEK_OPEN_DELAY_MS = 120;
/** Upstream `useSidebarPeek.ts:36`: leave grace before sliding drawer out. */
export const PEEK_CLOSE_GRACE_MS = 160;
/** Upstream `useSidebarPeek.ts:38`: slide-out animation duration. */
export const PEEK_CLOSE_ANIM_MS = 200;
/** Upstream `useSidebarPeek.ts:40`: freeze duration when pinning a peeking drawer open. */
export const PEEK_PIN_FREEZE_MS = 300;

export interface PeekTimerAdapter {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

const DEFAULT_TIMERS: PeekTimerAdapter = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

export interface SidebarPeekSnapshot {
  peekState: SidebarPeekState;
  hoverLocked: boolean;
  isPeekVisible: boolean;
}

export interface SidebarPeekController {
  getSnapshot: () => SidebarPeekSnapshot;
  sync: (next: { isCollapsed: boolean; enabled: boolean }) => void;
  onTriggerEnter: () => void;
  onTriggerLeave: () => void;
  onDrawerEnter: () => void;
  onDrawerLeave: () => void;
  onPointerOutsideTrigger: () => void;
  onWindowBlur: () => void;
  closeNow: () => void;
  dispose: () => void;
}

export function createSidebarPeekController(
  initial: { isCollapsed: boolean; enabled: boolean },
  onChange: (snap: SidebarPeekSnapshot) => void,
  timers: PeekTimerAdapter = DEFAULT_TIMERS,
): SidebarPeekController {
  let peekState: SidebarPeekState = "idle";
  let hoverLocked = false;
  let isCollapsed = initial.isCollapsed;
  let enabled = initial.enabled;
  let triggerHovered = false;
  let drawerHovered = false;

  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let closeAnimTimer: ReturnType<typeof setTimeout> | null = null;
  let pinTimer: ReturnType<typeof setTimeout> | null = null;

  function emit(): void {
    onChange({
      peekState,
      hoverLocked,
      isPeekVisible: peekState !== "idle",
    });
  }

  function setState(next: SidebarPeekState): void {
    if (peekState === next) return;
    peekState = next;
    emit();
  }

  function setHoverLocked(next: boolean): void {
    if (hoverLocked === next) return;
    hoverLocked = next;
    emit();
  }

  function clearOpenTimer(): void {
    if (openTimer !== null) {
      timers.clearTimeout(openTimer);
      openTimer = null;
    }
  }
  function clearCloseGraceTimer(): void {
    if (closeGraceTimer !== null) {
      timers.clearTimeout(closeGraceTimer);
      closeGraceTimer = null;
    }
  }
  function clearCloseAnimTimer(): void {
    if (closeAnimTimer !== null) {
      timers.clearTimeout(closeAnimTimer);
      closeAnimTimer = null;
    }
  }
  function clearPinTimer(): void {
    if (pinTimer !== null) {
      timers.clearTimeout(pinTimer);
      pinTimer = null;
    }
  }
  function clearAllTimers(): void {
    clearOpenTimer();
    clearCloseGraceTimer();
    clearCloseAnimTimer();
    clearPinTimer();
  }

  function beginClose(): void {
    if (peekState !== "peeking") return;
    clearCloseGraceTimer();
    setState("peekClosing");
    clearCloseAnimTimer();
    closeAnimTimer = timers.setTimeout(() => {
      closeAnimTimer = null;
      setState("idle");
    }, PEEK_CLOSE_ANIM_MS);
  }

  function scheduleClose(): void {
    if (peekState !== "peeking") return;
    if (triggerHovered || drawerHovered) return;
    if (closeGraceTimer !== null) return;
    closeGraceTimer = timers.setTimeout(() => {
      closeGraceTimer = null;
      if (triggerHovered || drawerHovered) return;
      beginClose();
    }, PEEK_CLOSE_GRACE_MS);
  }

  function sync(next: { isCollapsed: boolean; enabled: boolean }): void {
    const prevCollapsed = isCollapsed;
    isCollapsed = next.isCollapsed;
    enabled = next.enabled;

    if (!enabled) {
      clearAllTimers();
      triggerHovered = false;
      drawerHovered = false;
      const changed = peekState !== "idle" || hoverLocked;
      peekState = "idle";
      hoverLocked = false;
      if (changed) emit();
      return;
    }

    if (prevCollapsed !== isCollapsed) {
      if (isCollapsed) {
        // Any collapse (toggle button / Mod+B) locks hover until pointer leaves trigger.
        clearOpenTimer();
        hoverLocked = true;
        if (peekState === "pinning") {
          clearPinTimer();
          peekState = "idle";
        }
        emit();
      } else {
        hoverLocked = false;
        if (peekState === "peeking" || peekState === "peekClosing") {
          clearAllTimers();
          peekState = "pinning";
          emit();
          pinTimer = timers.setTimeout(() => {
            pinTimer = null;
            setState("idle");
          }, PEEK_PIN_FREEZE_MS);
        } else {
          emit();
        }
      }
    }
  }

  function onTriggerEnter(): void {
    triggerHovered = true;
    if (!enabled || !isCollapsed || hoverLocked) return;
    if (peekState === "peeking") {
      clearCloseGraceTimer();
      return;
    }
    if (peekState === "pinning") return;
    if (openTimer !== null) return;
    openTimer = timers.setTimeout(() => {
      openTimer = null;
      if (!enabled || !isCollapsed || hoverLocked) return;
      if (peekState !== "idle" && peekState !== "peekClosing") return;
      clearCloseAnimTimer();
      setState("peeking");
    }, PEEK_OPEN_DELAY_MS);
  }

  function onTriggerLeave(): void {
    triggerHovered = false;
    setHoverLocked(false);
    clearOpenTimer();
    scheduleClose();
  }

  function onDrawerEnter(): void {
    drawerHovered = true;
    clearCloseGraceTimer();
    if (peekState === "peekClosing") {
      clearCloseAnimTimer();
      setState("peeking");
    }
  }

  function onDrawerLeave(): void {
    drawerHovered = false;
    scheduleClose();
  }

  function onPointerOutsideTrigger(): void {
    triggerHovered = false;
    if (hoverLocked) {
      setHoverLocked(false);
    }
  }

  function onWindowBlur(): void {
    triggerHovered = false;
    drawerHovered = false;
    clearOpenTimer();
    beginClose();
  }

  function closeNow(): void {
    triggerHovered = false;
    drawerHovered = false;
    clearAllTimers();
    setState("idle");
  }

  return {
    getSnapshot: () => ({
      peekState,
      hoverLocked,
      isPeekVisible: peekState !== "idle",
    }),
    sync,
    onTriggerEnter,
    onTriggerLeave,
    onDrawerEnter,
    onDrawerLeave,
    onPointerOutsideTrigger,
    onWindowBlur,
    closeNow,
    dispose: () => {
      clearAllTimers();
    },
  };
}
