import { Image, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import {
  connectionMode,
  credentials,
  openSettingsAt,
  quotaStatus,
  settingsTab,
} from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";

/** Bottom sidebar quota progress bar and UserInfoSettings capsule. */
export function SidebarFooter() {
  const tokens = () => activeTheme().tokens;
  const operatorName = () => credentials()?.displayName || credentials()?.username || "Operator";
  const subtitle = () =>
    connectionMode() === "demo"
      ? `v0.1.0 (${tr("settings.modeDemo")})`
      : `v0.1.0 (${tr("settings.modeReal")})`;

  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 12, gap: 8 }}>
      <If when={quotaStatus()}>
        {(q) => {
          const pct = () => {
            const limit = q().limit;
            if (!limit || limit <= 0) return 0;
            return Math.min(100, Math.max(0, (q().used / limit) * 100));
          };
          const barColor = () =>
            q().exceeded
              ? tokens().destructive
              : pct() >= 80
                ? tokens().warning
                : tokens().accentBg;
          return (
            <Button
              testID="shell-quota-badge"
              onPress={() => openSettingsAt("usage")}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 10,
                gap: 5,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon
                    name="gauge"
                    size={13}
                    color={q().exceeded ? tokens().destructive : tokens().textSecondary}
                  />
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {tr("sidebar.quota")}
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: q().exceeded ? tokens().destructive : tokens().textPrimary,
                  }}
                >
                  {q().limit !== null
                    ? `${q().used.toFixed(1)} / ${q().limit}`
                    : `${q().used.toFixed(1)} used`}
                </Text>
              </View>
              <If when={q().limit !== null}>
                <View
                  style={{
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: tokens().borderSubtle,
                    overflow: "hidden",
                    flexDirection: "row",
                  }}
                >
                  <View
                    style={{
                      flexGrow: Math.max(0.01, pct()),
                      height: 3,
                      borderRadius: 2,
                      backgroundColor: barColor(),
                    }}
                  />
                  <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 3 }} />
                </View>
              </If>
            </Button>
          );
        }}
      </If>

      <View
        style={{
          height: 44,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: tokens().surfaceCard,
          paddingHorizontal: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Button
          onPress={() => openSettingsAt("account")}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: tokens().borderDefault,
            }}
          >
            <Image
              src={BRAND_ASSETS.accountAvatar}
              style={{ width: 26, height: 26, objectFit: "cover" }}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text
              style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}
            >
              {operatorName()}
            </Text>
            <Text
              style={{ fontSize: 10, color: tokens().textTertiary, numberOfLines: 1, textOverflow: "ellipsis" }}
            >
              {subtitle()}
            </Text>
          </View>
        </Button>

        <Button
          testID="open-settings-btn"
          tooltip={beatriceTooltip(tr("settings.title"), "Mod+,")}
          accessibilityLabel={tr("settings.title")}
          onPress={() => openSettingsAt(settingsTab())}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceElevated,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="settings" size={13} color={tokens().textSecondary} />
        </Button>
      </View>
    </View>
  );
}
