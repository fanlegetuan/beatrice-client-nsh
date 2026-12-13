/**
 * Quota auto-resume (Solo) / auto-retry (Team) switch card backed by `PATCH /team/v1/me` (M5 Batch 3).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/QuotaRetrySection.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/SettingsView.tsx:421-423`
 */
import { Text, View, signal } from "nsh";
import { AppSwitch, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/app/coreSignals";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  saveQuotaRetryPrefAction,
  soloQuotaAutoResume,
  teamQuotaAutoRetry,
  type QuotaRetryMode,
} from "./settingsAdvancedBatchModel";
import { SETTINGS_ROW_PAD, SettingsCardContainer } from "./settingsRowStyles";

export function QuotaRetrySection(props: {
  mode: QuotaRetryMode;
  highlighted?: boolean;
  switchTestID?: string;
  onSaveOverride?: (next: boolean) => Promise<void>;
}) {
  const tokens = () => activeTheme().tokens;
  const saving = signal(false);

  const label = () =>
    props.mode === "solo"
      ? tr("settings.quotaRetry.soloLabel")
      : tr("settings.quotaRetry.teamLabel");

  const hint = () =>
    props.mode === "solo"
      ? tr("settings.quotaRetry.soloHint")
      : tr("settings.quotaRetry.teamHint");

  const checked = () =>
    props.mode === "solo" ? soloQuotaAutoResume() : teamQuotaAutoRetry();

  const handleToggle = async (next: boolean): Promise<void> => {
    if (saving()) return;
    saving.set(true);
    try {
      if (props.onSaveOverride) {
        await props.onSaveOverride(next);
      } else {
        await saveQuotaRetryPrefAction({
          mode: connectionMode(),
          creds: credentials(),
          quotaMode: props.mode,
          enabled: next,
          refreshToken: refreshCurrentCredentials,
        });
      }
    } catch (err) {
      reportSilentError("settings.quotaRetry.save", err);
      const msg = err instanceof Error && err.message.trim()
        ? err.message
        : tr("settings.quotaRetry.saveFailed");
      showToast({ title: msg, tone: "error" });
    } finally {
      saving.set(false);
    }
  };

  return (
    <View testID={`settings-quota-retry-${props.mode}`}>
      <SettingsCardContainer highlighted={props.highlighted}>
        <View
          style={{
            padding: SETTINGS_ROW_PAD,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
            <Text
              style={{
                fontSize: FONT["13"],
                fontWeight: WEIGHT.medium,
                letterSpacing: 0.12,
                color: themeColor("settings-section-sublabel", tokens().textPrimary),
              }}
            >
              {label()}
            </Text>
            <Text
              style={{
                fontSize: FONT.xs,
                lineHeight: 17,
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {hint()}
            </Text>
          </View>

          <AppSwitch
            testID={props.switchTestID ?? `settings-quota-retry-${props.mode}-switch`}
            checked={checked()}
            disabled={saving()}
            accessibilityLabel={label()}
            onChange={(value) => void handleToggle(value)}
          />
        </View>
      </SettingsCardContainer>
    </View>
  );
}
