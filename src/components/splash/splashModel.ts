/**
 * Startup Splash state machine (`M7` platform parity).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/hooks/useSplash.ts`
 *   - `client/apps/desktop/src/renderer/components/splash/SplashScreen.tsx`
 *
 * Exact upstream constants:
 *   - `FIRST_LAUNCH_MIN_DISPLAY_MS = 3000`
 *   - `RETURNING_SESSION_MIN_DISPLAY_MS = 2000`
 *   - `FADE_FALLBACK_MS = 500`
 *   - `RETURNING_SESSION_FADE_FALLBACK_MS = 350`
 *   - `AUTO_RELAUNCH_DELAY_MS = 1500`
 */
import { signal } from "nsh";

export type SplashPhase =
  | "init"
  | "splash_checking_update"
  | "splash_updating"
  | "splash_update_done"
  | "splash_manifest_failed"
  | "splash_download_failed"
  | "splash_spawn_failed"
  | "splash_checking"
  | "splash_passed"
  | "splash_failed"
  | "fading_out"
  | "splash_done"
  | "splash_skipped";

/** Upstream `useSplash.ts:41-51`. */
export const SPLASH_PHASE_FIXTURE_VALUES = [
  "checking_update",
  "updating",
  "update_done",
  "checking",
  "downloading",
  "failed",
  "manifest_failed",
  "download_failed",
  "spawn_failed",
] as const;

export type SplashPhaseFixtureValue = (typeof SPLASH_PHASE_FIXTURE_VALUES)[number];

/** Upstream `useSplash.ts:83-89`. */
export const FIRST_LAUNCH_MIN_DISPLAY_MS = 3000;
export const RETURNING_SESSION_MIN_DISPLAY_MS = 2000;
export const FADE_FALLBACK_MS = 500;
export const RETURNING_SESSION_FADE_FALLBACK_MS = 350;
export const AUTO_RELAUNCH_DELAY_MS = 1500;

/** Global startup hydration readiness signals written by `authLifecycle.ts`. */
export const appBootstrapHydrated = signal(false);
export const appHasPersistedSessionHint = signal(false);

/** Optional dev/test fixture override (always `null` in production). */
export const splashPhaseFixture = signal<SplashPhaseFixtureValue | null>(null);

export function splashPhaseForFixture(value: SplashPhaseFixtureValue): SplashPhase {
  if (value === "failed") return "splash_failed";
  if (value === "downloading") return "splash_updating";
  return `splash_${value}` as SplashPhase;
}

export function resolveSplashMinDisplayMs(isReturningSession: boolean, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return isReturningSession ? RETURNING_SESSION_MIN_DISPLAY_MS : FIRST_LAUNCH_MIN_DISPLAY_MS;
}

export function resolveSplashFadeMs(isReturningSession: boolean, reducedMotion: boolean): number {
  if (reducedMotion) return 10;
  return isReturningSession ? RETURNING_SESSION_FADE_FALLBACK_MS : FADE_FALLBACK_MS;
}

export function splashTitleKeyFor(phase: SplashPhase): string | null {
  switch (phase) {
    case "splash_checking_update":
      return "splash.tips.checkingUpdate";
    case "splash_updating":
      return "splash.tips.updating";
    case "splash_update_done":
      return "splash.tips.updateDone";
    case "splash_checking":
      return "splash.tips.checkingEnv";
    case "splash_passed":
    case "fading_out":
      return "splash.tips.waking";
    case "splash_failed":
      return "splash.envFailed.title";
    case "splash_manifest_failed":
      return "splash.manifestFailed.title";
    case "splash_download_failed":
      return "splash.downloadFailed.title";
    case "splash_spawn_failed":
      return "splash.spawnFailed.title";
    default:
      return null;
  }
}

export function splashSubtitleKeyFor(phase: SplashPhase): string | null {
  switch (phase) {
    case "splash_manifest_failed":
      return "splash.manifestFailed.description";
    case "splash_download_failed":
      return "splash.downloadFailed.description";
    case "splash_spawn_failed":
      return "splash.spawnFailed.description";
    default:
      return null;
  }
}

export function isSplashFailurePhase(phase: SplashPhase): boolean {
  return (
    phase === "splash_failed" ||
    phase === "splash_manifest_failed" ||
    phase === "splash_download_failed" ||
    phase === "splash_spawn_failed"
  );
}

export function shouldSplashShowSpinner(phase: SplashPhase): boolean {
  return !isSplashFailurePhase(phase) && phase !== "splash_done" && phase !== "splash_skipped";
}

export function shouldSplashUnmount(phase: SplashPhase, fixture: SplashPhaseFixtureValue | null): boolean {
  if (fixture) return false;
  return phase === "splash_done" || phase === "splash_skipped";
}
