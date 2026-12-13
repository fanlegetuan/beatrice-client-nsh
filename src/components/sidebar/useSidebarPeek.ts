/**
 * useSidebarPeek — reactive NSH hook driving the collapsed left-sidebar hover-peek drawer.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/hooks/useSidebarPeek.ts`
 *
 * Deviation note:
 *   - Global DOM `window.addEventListener('pointermove')` keepalive fallback is replaced by
 *     component-scoped `onMouseEnter`/`onMouseLeave` on trigger + drawer plus `Escape` and
 *     window blur close (NSH has no global DOM `pointermove` event target inspection).
 */
import { cleanup, effect, signal } from "nsh";
import { currentWindow, type WindowRef } from "nsh/desktop";
import {
  createSidebarPeekController,
  type SidebarPeekSnapshot,
  type SidebarPeekState,
} from "./sidebarPeekModel";

export type { SidebarPeekState };

/** Shared handle so Escape shortcut (`src/app/shortcuts.ts`) can dismiss an open peek drawer. */
let activePeekDismiss: (() => boolean) | null = null;

export function dismissActiveSidebarPeek(): boolean {
  return activePeekDismiss ? activePeekDismiss() : false;
}

export interface UseSidebarPeekOptions {
  isCollapsed: () => boolean;
  enabled: () => boolean;
}

export interface UseSidebarPeekResult {
  peekState: () => SidebarPeekState;
  isPeekVisible: () => boolean;
  hoverLocked: () => boolean;
  onTriggerHoverChange: (hovering: boolean) => void;
  onDrawerEnter: () => void;
  onDrawerLeave: () => void;
  onPointerOutsideTrigger: () => void;
  onWindowBlur: () => void;
  closeNow: () => void;
}

export function useSidebarPeek(options: UseSidebarPeekOptions): UseSidebarPeekResult {
  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  const snap = signal<SidebarPeekSnapshot>({
    peekState: "idle",
    hoverLocked: false,
    isPeekVisible: false,
  });

  const controller = createSidebarPeekController(
    { isCollapsed: options.isCollapsed(), enabled: options.enabled() },
    (next) => snap.set(next),
  );

  effect(() => {
    controller.sync({
      isCollapsed: options.isCollapsed(),
      enabled: options.enabled(),
    });
  });

  // Upstream useSidebarPeek.ts:240-246: window blur (Alt+Tab / Cmd+Tab) immediately slides drawer out.
  let unsubFocus: (() => void) | null = null;
  if (winRef) {
    try {
      unsubFocus = winRef.on("focusChange", ({ focused }) => {
        if (!focused) {
          controller.onWindowBlur();
        }
      });
    } catch {
      unsubFocus = null;
    }
  }

  const dismissFn = (): boolean => {
    if (!snap().isPeekVisible) return false;
    controller.closeNow();
    return true;
  };
  activePeekDismiss = dismissFn;

  cleanup(() => {
    if (unsubFocus) {
      unsubFocus();
      unsubFocus = null;
    }
    if (activePeekDismiss === dismissFn) {
      activePeekDismiss = null;
    }
    controller.dispose();
  });

  return {
    peekState: () => snap().peekState,
    isPeekVisible: () => snap().isPeekVisible,
    hoverLocked: () => snap().hoverLocked,
    onTriggerHoverChange: (hovering: boolean) => {
      if (hovering) {
        controller.onTriggerEnter();
      } else {
        controller.onTriggerLeave();
      }
    },
    onDrawerEnter: () => controller.onDrawerEnter(),
    onDrawerLeave: () => controller.onDrawerLeave(),
    onPointerOutsideTrigger: () => controller.onPointerOutsideTrigger(),
    onWindowBlur: () => controller.onWindowBlur(),
    closeNow: () => controller.closeNow(),
  };
}
