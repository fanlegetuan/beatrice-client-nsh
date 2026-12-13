/**
 * Startup Splash Screen (`M7` platform parity).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/splash/SplashScreen.tsx`
 *   - `client/apps/desktop/src/renderer/hooks/useSplash.ts`
 *
 * Behavior:
 *   - On non-desktop/headless environments (when `isDesktopWindowAvailable === false` and no fixture
 *     override is active), resolves immediately to `"splash_skipped"` so Web & headless tests are
 *     interactive at t=0.
 *   - On desktop launches (or when a fixture / `forceDesktopActive` prop is active):
 *     1) Runs startup update check (`nsh/updater`, no-op when dev build returns null)
 *     2) If an installable update is available, downloads with progress bar & stats, then waits
 *        `AUTO_RELAUNCH_DELAY_MS` (1500ms) before `installAndRestart` (or shows `splash_spawn_failed`)
 *     3) Waits for `appBootstrapHydrated()` AND minimum brand display floor (`3000ms` first launch,
 *        `2000ms` returning session, `0ms` reduced motion) before fading out (`500ms` / `350ms`)
 *     4) Provides non-blocking Retry / Go to Download / Continue Offline actions on failure phases.
 */
import { appInfo, effect, openUrl, platform, reduceMotion, signal, Text, untracked, View } from "nsh";
import { Button } from "nsh/base";
import { isAvailable as isDesktopWindowAvailable } from "nsh/desktop";
import {
  applyAppUpdateAction,
  availableAppUpdate,
  checkAppUpdateAction,
  downloadAppUpdateAction,
  formatBytesMb,
  getAppVersionSummary,
  updateDownloadProgress,
  updaterError,
} from "../../app/updaterModel";
import { currentLocale, tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, MOTION, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { BrandLockup } from "../BrandLockup";
import { Spinner } from "../Spinner";
import { TITLE_BAR_HEIGHT } from "../layout/chromeLayoutModel";
import { WindowControls } from "../layout/WindowControls";
import { WINDOW_DRAG_DESKTOP, WINDOW_NO_DRAG_DESKTOP } from "../layout/windowDrag";
import {
  AUTO_RELAUNCH_DELAY_MS,
  appBootstrapHydrated,
  appHasPersistedSessionHint,
  isSplashFailurePhase,
  resolveSplashFadeMs,
  resolveSplashMinDisplayMs,
  shouldSplashShowSpinner,
  shouldSplashUnmount,
  splashPhaseFixture,
  splashPhaseForFixture,
  splashSubtitleKeyFor,
  splashTitleKeyFor,
  type SplashPhase,
  type SplashPhaseFixtureValue,
} from "./splashModel";

export interface SplashScreenProps {
  /** Test/preview hook: run splash lifecycle even on dev/headless runner. */
  forceActive?: boolean;
  /** Test/preview hook: override displayed phase directly. */
  fixtureOverride?: SplashPhaseFixtureValue | null;
  /** Test/preview hook: override minimum display ms to keep tests fast. */
  minDisplayMsOverride?: number;
  /** Test/preview hook: override fade ms. */
  fadeMsOverride?: number;
}

function isPackagedDesktopLaunch(): boolean {
  if (!isDesktopWindowAvailable) return false;
  try {
    return !appInfo().development;
  } catch {
    return false;
  }
}

export function SplashScreen(props: SplashScreenProps = {}) {
  const tokens = () => activeTheme().tokens;
  const activeFixture = () => props.fixtureOverride ?? splashPhaseFixture();
  const desktopActive = () => Boolean(props.forceActive || isPackagedDesktopLaunch());

  const initialSkip = !desktopActive() && !untracked(activeFixture);
  const realPhase = signal<SplashPhase>(initialSkip ? "splash_skipped" : "splash_checking_update");
  const minTimeElapsed = signal(false);
  const isReturning = () => appHasPersistedSessionHint();

  let minTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let relaunchTimer: ReturnType<typeof setTimeout> | null = null;
  let lifecycleStarted = false;

  const clearAllTimers = (): void => {
    if (minTimer !== null) {
      clearTimeout(minTimer);
      minTimer = null;
    }
    if (fadeTimer !== null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    if (relaunchTimer !== null) {
      clearTimeout(relaunchTimer);
      relaunchTimer = null;
    }
  };

  async function runStartupCheck(): Promise<void> {
    if (!desktopActive()) {
      realPhase.set("splash_skipped");
      return;
    }
    const summary = getAppVersionSummary();
    if (summary.packaged || props.forceActive) {
      realPhase.set("splash_checking_update");
      const found = await checkAppUpdateAction({ locale: untracked(currentLocale), quiet: false });
      const err = untracked(updaterError);
      if (err?.kind === "manifest") {
        realPhase.set("splash_manifest_failed");
        return;
      }
      if (found && found.canInstall) {
        realPhase.set("splash_updating");
        const ok = await downloadAppUpdateAction();
        if (!ok) {
          realPhase.set("splash_download_failed");
          return;
        }
        realPhase.set("splash_update_done");
        relaunchTimer = setTimeout(() => {
          relaunchTimer = null;
          void applyAppUpdateAction("restart").then((launched) => {
            if (!launched) realPhase.set("splash_spawn_failed");
          });
        }, AUTO_RELAUNCH_DELAY_MS);
        return;
      }
    }
    realPhase.set("splash_checking");
  }

  // Mount-once lifecycle effect: every signal read is wrapped in `untracked()` so later
  // hydration updates (`appHasPersistedSessionHint`, `reduceMotion`, `currentLocale`) NEVER
  // re-run the effect and clear `minTimer`. Cleanup runs strictly on component unmount.
  effect(() => {
    untracked(() => {
      if (lifecycleStarted) return;
      if (!desktopActive() && !activeFixture()) {
        realPhase.set("splash_skipped");
        return;
      }
      lifecycleStarted = true;
      const minMs =
        props.minDisplayMsOverride !== undefined
          ? props.minDisplayMsOverride
          : resolveSplashMinDisplayMs(isReturning(), reduceMotion());
      if (minMs <= 0) {
        minTimeElapsed.set(true);
      } else {
        minTimer = setTimeout(() => {
          minTimer = null;
          minTimeElapsed.set(true);
        }, minMs);
      }
      if (desktopActive()) {
        void runStartupCheck();
      }
    });
    return () => clearAllTimers();
  });

  // Transition splash_checking -> splash_passed once bootstrap hydration finishes
  effect(() => {
    if (realPhase() === "splash_checking" && appBootstrapHydrated()) {
      realPhase.set("splash_passed");
    }
  });

  // Transition splash_passed -> fading_out -> splash_done once BOTH hydrated and min floor elapsed
  effect(() => {
    if (realPhase() === "splash_passed" && minTimeElapsed() && appBootstrapHydrated()) {
      realPhase.set("fading_out");
      const fadeMs =
        props.fadeMsOverride !== undefined
          ? props.fadeMsOverride
          : resolveSplashFadeMs(isReturning(), reduceMotion());
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        realPhase.set("splash_done");
      }, fadeMs);
    }
  });

  const displayPhase = (): SplashPhase => {
    const fix = activeFixture();
    return fix ? splashPhaseForFixture(fix) : realPhase();
  };

  const unmounted = () => shouldSplashUnmount(realPhase(), activeFixture());
  const isMac = () => platform.os === "macos";

  const titleText = () => {
    const key = splashTitleKeyFor(displayPhase());
    if (!key) return "";
    return trVars(key, { app: tr("app.title") });
  };

  const subtitleText = () => {
    const key = splashSubtitleKeyFor(displayPhase());
    return key ? tr(key) : "";
  };

  const isDownloading = () => displayPhase() === "splash_updating";
  const progress = () => {
    if (activeFixture() === "updating" || activeFixture() === "downloading") {
      return { percent: 31, received: 29.7 * 1024 * 1024, total: 97.1 * 1024 * 1024, speedLabel: "11.5 MB/s" };
    }
    return updateDownloadProgress();
  };

  function handlePrimaryFailureAction(): void {
    const ph = displayPhase();
    if (ph === "splash_spawn_failed") {
      const url = availableAppUpdate()?.url;
      if (url) {
        void openUrl(url).catch((err) => reportSilentError("splash.openDownload", err));
      }
      return;
    }
    void runStartupCheck();
  }

  function handleContinueOffline(): void {
    minTimeElapsed.set(true);
    realPhase.set("splash_done");
  }

  return (
    <If when={!unmounted()}>
      <View
        testID="splash-root"
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 999,
          backgroundColor: themeColor("surface", tokens().surface),
          opacity: realPhase() === "fading_out" && !activeFixture() ? 0 : 1,
          transitionProperty: !reduceMotion() ? "opacity" : undefined,
          transitionDuration: reduceMotion() ? 0 : resolveSplashFadeMs(isReturning(), false),
          transitionTimingFunction: MOTION.easeMove,
        }}
      >
        {/* Top 46px drag chrome bar + Windows/Linux native WindowControls (upstream SplashScreen.tsx:367) */}
        <View
          style={{
            height: TITLE_BAR_HEIGHT,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingHorizontal: SPACE["2"],
          }}
        >
          <If when={!isMac()}>
            <View desktop={WINDOW_NO_DRAG_DESKTOP}>
              <WindowControls />
            </View>
          </If>
        </View>

        {/* Centered brand + status card */}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: SPACE["6"] }}>
          <View
            testID="splash-panel"
            desktop={WINDOW_NO_DRAG_DESKTOP}
            style={{
              width: "100%",
              maxWidth: 440,
              borderRadius: RADIUS["2xl"],
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
              boxShadow: themeShadow("softPanel"),
              paddingHorizontal: SPACE["7"],
              paddingVertical: SPACE["7"],
              alignItems: "center",
              gap: SPACE["4"],
            }}
          >
            <BrandLockup size="default" />

            <If when={Boolean(titleText())}>
              <Text
                testID="splash-title"
                style={{
                  fontSize: FONT.lg,
                  fontWeight: WEIGHT.semibold,
                  color: themeColor("text-primary", tokens().textPrimary),
                  textAlign: "center",
                }}
              >
                {titleText()}
              </Text>
            </If>

            <If when={Boolean(subtitleText())}>
              <Text
                testID="splash-subtitle"
                style={{
                  fontSize: FONT["13"],
                  lineHeight: 19,
                  color: themeColor("text-secondary", tokens().textSecondary),
                  textAlign: "center",
                }}
              >
                {subtitleText()}
              </Text>
            </If>

            <If when={shouldSplashShowSpinner(displayPhase())}>
              <View testID="splash-loading-ring" style={{ paddingVertical: SPACE["2"] }}>
                <Spinner size={28} color={themeColor("text-secondary", tokens().textSecondary)} />
              </View>
            </If>

            <If when={isDownloading()}>
              <View style={{ width: "100%", gap: SPACE["2"] }}>
                <View
                  testID="splash-progress-track"
                  style={{
                    width: "100%",
                    height: 10,
                    borderRadius: RADIUS.full,
                    backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                    overflow: "hidden",
                  }}
                >
                  <View
                    testID="splash-progress-fill"
                    style={{
                      width: `${progress().percent}%`,
                      height: "100%",
                      borderRadius: RADIUS.full,
                      backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                    }}
                  />
                </View>
                <Text
                  testID="splash-progress-stats"
                  style={{
                    fontSize: FONT.xs,
                    color: themeColor("text-secondary", tokens().textSecondary),
                    textAlign: "center",
                  }}
                >
                  {[
                    `${progress().percent}%`,
                    progress().speedLabel,
                    progress().total
                      ? `${formatBytesMb(progress().received)} / ${formatBytesMb(progress().total ?? 0)}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            </If>

            <If when={isSplashFailurePhase(displayPhase())}>
              <View style={{ width: "100%", gap: SPACE["2"], paddingTop: SPACE["1"] }}>
                <Button
                  testID="splash-primary-action-btn"
                  onPress={handlePrimaryFailureAction}
                  style={{
                    height: 38,
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.sm,
                      fontWeight: WEIGHT.semibold,
                      color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                    }}
                  >
                    {displayPhase() === "splash_spawn_failed"
                      ? tr("splash.spawnFailed.confirm")
                      : displayPhase() === "splash_download_failed"
                        ? tr("splash.downloadFailed.confirm")
                        : displayPhase() === "splash_manifest_failed"
                          ? tr("splash.manifestFailed.confirm")
                          : tr("splash.envFailed.retry")}
                  </Text>
                </Button>
                <Button
                  testID="splash-continue-offline-btn"
                  onPress={handleContinueOffline}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    height: 34,
                    borderRadius: RADIUS.lg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("splash.continueOffline")}
                  </Text>
                </Button>
              </View>
            </If>
          </View>
        </View>
      </View>
    </If>
  );
}
