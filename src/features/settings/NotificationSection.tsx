/**
 * NotificationSection — General settings notifications block (3-way OS system notification mode).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/NotificationSection.tsx`
 *
 * AWB red-line compliance:
 *   - Strictly omits Feishu / WeCom IM bot notification rows (IM bots disabled in AWB mode).
 */
import { Text, View, effect } from "nsh";
import { Button } from "nsh/base";
import {
  notificationPermissionState,
  refreshNotificationPermission,
  requestNotificationPermissionAction,
  sendTestNotificationAction,
} from "../../app/notificationsController";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  CHIBI_NOTIFY_MODES,
  chibiNotifyMode,
  setChibiNotifyMode,
} from "./settingsGeneralModel";
import {
  SETTINGS_BEHAVIOR_CARD_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsSectionHeading,
  SettingsSegmentedControl,
} from "./settingsRowStyles";

export function NotificationSection(props: { highlighted?: boolean; testID?: string }) {
  const tokens = () => activeTheme().tokens;
  const activeHint = () => tr(`settings.notifications.chibiHints.${chibiNotifyMode()}`);
  const perm = () => notificationPermissionState();

  effect(() => {
    void refreshNotificationPermission();
  });

  return (
    <View testID={props.testID ?? "settings-notifications-section"} style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading title={tr("settings.notifications.title")} />

      <SettingsCardContainer highlighted={props.highlighted} padding={SETTINGS_BEHAVIOR_CARD_PAD}>
        <View style={{ gap: SPACE["3"] }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: SPACE["3"],
            }}
          >
            <View style={{ flex: 1, minWidth: 220, gap: SPACE["1"] }}>
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  letterSpacing: 0.12,
                  color: themeColor("settings-section-sublabel", tokens().textPrimary),
                }}
              >
                {tr("settings.notifications.chibiLabel")}
              </Text>
              <Text
                testID="settings-notifications-hint"
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {activeHint()}
              </Text>
            </View>

            <SettingsSegmentedControl
              testID="settings-notifications-radiogroup"
              variant="outline"
              ariaLabel={tr("settings.notifications.chibiAria")}
              value={chibiNotifyMode()}
              onValueChange={(next) => {
                const prev = chibiNotifyMode();
                setChibiNotifyMode(next);
                if (prev === "off" && next !== "off") {
                  void requestNotificationPermissionAction();
                }
              }}
              options={CHIBI_NOTIFY_MODES.map((mode) => ({
                value: mode,
                label: tr(`settings.notifications.chibiModes.${mode}`),
                testID: `settings-notifications-mode-${mode}`,
              }))}
            />
          </View>

          <If when={chibiNotifyMode() !== "off"}>
            <View
              testID="settings-notifications-permission-row"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: SPACE["2"],
                paddingTop: SPACE["2.5"],
                borderTopWidth: 1,
                borderTopColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
              }}
            >
              <Text
                testID="settings-notifications-permission-status"
                style={{
                  fontSize: FONT.xs,
                  color:
                    perm() === "denied"
                      ? themeColor("error-fg", tokens().destructive)
                      : themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {tr(`settings.notifications.permission.${perm()}`)}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
                <If when={perm() === "default"}>
                  <Button
                    testID="settings-notifications-request-btn"
                    onPress={() => void requestNotificationPermissionAction()}
                    style={{
                      height: 28,
                      paddingHorizontal: SPACE["2.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.semibold,
                        color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                      }}
                    >
                      {tr("settings.notifications.permission.requestBtn")}
                    </Text>
                  </Button>
                </If>
                <If when={perm() !== "denied" && perm() !== "unavailable"}>
                  <Button
                    testID="settings-notifications-test-btn"
                    onPress={() => void sendTestNotificationAction()}
                    style={{
                      height: 28,
                      paddingHorizontal: SPACE["2.5"],
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderSubtle),
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("settings.notifications.permission.testBtn")}
                    </Text>
                  </Button>
                </If>
              </View>
            </View>
          </If>
        </View>
      </SettingsCardContainer>
    </View>
  );
}
