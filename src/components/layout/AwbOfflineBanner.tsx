/**
 * AwbOfflineBanner — global server reachability warning bar.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/AwbOfflineBanner.tsx`
 *   - `client/apps/desktop/src/shared/macLocalNetwork.ts`
 *
 * Behavior contract:
 *   - Connectivity loss does NOT sign out or wipe credentials; user stays signed in and can retry.
 *   - Dismiss (X) hides the banner locally and resets automatically once connectivity recovers.
 *   - macOS renders the underlined "Open Local Network settings" button opening System Settings.
 */
import { createMotion, effect, openUrl, platform, reduceMotion, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import {
  connectionMode,
  nodeConnectionState,
  retryNodeConnection,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, MOTION, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  awbOfflineBannerDismissed,
  MAC_LOCAL_NETWORK_SETTINGS_URL,
  shouldResetOfflineBannerDismiss,
  shouldShowAwbOfflineBanner,
} from "./shellBannersModel";

export function AwbOfflineBanner() {
  const tokens = () => activeTheme().tokens;
  const localRetrying = signal(false);
  const spinMotion = createMotion();

  const retrying = () => localRetrying() || nodeConnectionState() === "reconnecting";

  // Upstream AwbOfflineBanner.tsx:34: reset dismissed state when server becomes reachable again.
  effect(() => {
    if (shouldResetOfflineBannerDismiss(nodeConnectionState())) {
      awbOfflineBannerDismissed.set(false);
    }
  });

  // Upstream AwbOfflineBanner.tsx:91: animate-spin on RefreshCcw while retrying (respect reduceMotion).
  effect(() => {
    if (retrying() && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  const visible = () =>
    shouldShowAwbOfflineBanner({
      mode: connectionMode(),
      connectionState: nodeConnectionState(),
      dismissed: awbOfflineBannerDismissed(),
    });

  async function handleRetry(): Promise<void> {
    if (retrying()) return;
    localRetrying.set(true);
    try {
      await retryNodeConnection();
    } finally {
      localRetrying.set(false);
    }
  }

  return (
    <If when={visible()}>
      <View
        testID="awb-offline-banner"
        accessibilityLabel={trVars("awbOffline.banner", { appTitle: tr("app.title") })}
        style={{
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("warning-bg-soft", tokens().surfaceCard),
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["2"],
        }}
      >
        <Icon
          name="triangle-alert"
          size={16}
          strokeWidth={2}
          color={themeColor("warning-fg", tokens().warning)}
        />

        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            color: themeColor("text-primary", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {trVars("awbOffline.banner", { appTitle: tr("app.title") })}
        </Text>

        <Button
          testID="awb-offline-retry-btn"
          disabled={retrying()}
          onPress={() => {
            void handleRetry();
          }}
          hoverStyle={{
            backgroundColor: themeColor("surface-hover-soft", tokens().surfaceHover),
          }}
          style={{
            height: 24,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["1"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            paddingHorizontal: SPACE["2.5"],
            opacity: retrying() ? 0.5 : 1,
          }}
        >
          <View
            style={{
              width: 11,
              height: 11,
              alignItems: "center",
              justifyContent: "center",
              ...spinMotion.style,
            }}
          >
            <Icon
              name="refresh-ccw"
              size={11}
              color={themeColor("text-primary", tokens().textPrimary)}
            />
          </View>
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: "500",
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {tr("awbOffline.retry")}
          </Text>
        </Button>

        <If when={platform.os === "macos"}>
          <Button
            testID="awb-offline-local-network-btn"
            onPress={() => {
              void openUrl(MAC_LOCAL_NETWORK_SETTINGS_URL).catch((err) =>
                reportSilentError("AwbOfflineBanner.openLocalNetworkSettings", err),
              );
            }}
            style={{
              flexShrink: 0,
              paddingHorizontal: SPACE["0.5"],
            }}
          >
            <Text
              style={{
                fontSize: FONT["11"],
                textDecorationLine: "underline",
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("login.awb.localNetworkSettings")}
            </Text>
          </Button>
        </If>

        <Button
          testID="awb-offline-dismiss-btn"
          accessibilityLabel={tr("common.close")}
          tooltip={beatriceTooltip(tr("common.close"), undefined, "bottom")}
          onPress={() => awbOfflineBannerDismissed.set(true)}
          hoverStyle={{
            backgroundColor: themeColor("surface-hover-soft", tokens().surfaceHover),
          }}
          style={{
            width: 24,
            height: 24,
            flexShrink: 0,
            borderRadius: RADIUS.full,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="x"
            size={13}
            color={themeColor("text-secondary", tokens().textSecondary)}
          />
        </Button>
      </View>
    </If>
  );
}
