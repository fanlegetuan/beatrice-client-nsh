/**
 * FadeSwitcher — F4 220ms opacity-only route transition wrapper with reduced-motion bypass.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/FadeSwitcher.tsx`
 */
import { View, cleanup, effect, reduceMotion, signal, type JSX } from "nsh";
import { FADE_SWITCHER_DURATION_MS, FADE_SWITCHER_EASING } from "./chromeLayoutModel";

export interface FadeSwitcherProps {
  /** Changing this key triggers a 220ms opacity 0 -> 1 fade (interrupting any in-flight fade). */
  routeKey: string;
  testID?: string;
  children?: JSX.Element;
}

export function FadeSwitcher(props: FadeSwitcherProps) {
  const opacity = signal(1);
  const snapping = signal(false);
  let lastKey: string | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  function clearPending(): void {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  effect(() => {
    const key = props.routeKey;
    const reduced = reduceMotion();
    if (lastKey === null) {
      lastKey = key;
      snapping.set(false);
      opacity.set(1);
      return;
    }
    if (key === lastKey) return;
    lastKey = key;
    clearPending();
    if (reduced) {
      snapping.set(false);
      opacity.set(1);
      return;
    }
    // Snap directly to opacity=0 with duration=0, then re-enable the 220ms transition
    // on the next tick so the container fades strictly 0 -> 1 without downward flicker.
    snapping.set(true);
    opacity.set(0);
    timerId = setTimeout(() => {
      timerId = null;
      snapping.set(false);
      opacity.set(1);
    }, 0);
  });

  cleanup(() => {
    clearPending();
  });

  const animated = () => !reduceMotion() && !snapping();

  return (
    <View
      testID={props.testID ?? "fade-switcher"}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        overflow: "hidden",
        opacity: opacity(),
        transitionProperty: animated() ? "opacity" : undefined,
        transitionDuration: animated() ? FADE_SWITCHER_DURATION_MS : 0,
        transitionTimingFunction: FADE_SWITCHER_EASING,
      }}
    >
      {props.children}
    </View>
  );
}
