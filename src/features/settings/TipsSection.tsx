/**
 * Tips ("小技巧") multi-cell shared container on Personalization tab (M5 Batch 3):
 *   1. Prompt recommendations toggle (`usePromptRecommendationPreference`)
 *   2. Silent encrypted-content retry cell (`SilentEncryptedRetryCell`, Rule-20 + toast)
 *   3. Message navigation rail cell (`MessageNavRailCell`, Rule-20)
 *
 * AWB compliance (`TipsSection.tsx:91-93`):
 *   - Strictly omits `ChatEmbeddingCell` (AWB operator mode has no Beatrice cloud embedding key).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/TipsSection.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/SilentEncryptedRetryCell.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/MessageNavRailCell.tsx`
 */
import { Text, View, signal } from "nsh";
import { Icon, type IconName } from "../../components/Icon";
import { AppSwitch, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  messageNavRailCustomized,
  messageNavRailEnabled,
  setPersonalPref,
} from "../../state/m3Store";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  promptRecommendationEnabled,
  resetSilentEncryptedRetryPref,
  setPromptRecommendationPref,
  setSilentEncryptedRetryPref,
  silentEncryptedRetryCustomized,
  silentEncryptedRetryEnabled,
} from "./settingsAdvancedBatchModel";
import {
  DefaultOverrideControls,
  SETTINGS_ROW_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsSectionHeading,
} from "./settingsRowStyles";

function FullBleedCellDivider() {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      style={{
        height: SPACE.px,
        backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
      }}
    />
  );
}

function TipCellIcon(props: { name: IconName }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      style={{
        width: SPACE["9"],
        height: SPACE["9"],
        borderRadius: RADIUS.lg,
        backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Icon
        name={props.name}
        size={18}
        color={themeColor("settings-section-title", tokens().textPrimary)}
      />
    </View>
  );
}

export function TipsSection(props: { highlighted?: boolean; highlightNavRail?: boolean }) {
  const tokens = () => activeTheme().tokens;
  const silentPending = signal(false);

  const handleSilentToggle = async (next: boolean): Promise<void> => {
    if (silentPending()) return;
    silentPending.set(true);
    try {
      await setSilentEncryptedRetryPref(next);
      showToast({
        title: tr(
          next
            ? "settings.silentEncryptedRetry.toast.enabled"
            : "settings.silentEncryptedRetry.toast.disabled",
        ),
        tone: "success",
      });
    } catch (err) {
      reportSilentError("settings.silentEncryptedRetry.toggle", err);
      showToast({
        title:
          err instanceof Error
            ? err.message
            : tr("settings.silentEncryptedRetry.toast.toggleFailed"),
        tone: "error",
      });
    } finally {
      silentPending.set(false);
    }
  };

  const handleSilentReset = async (): Promise<void> => {
    if (silentPending()) return;
    silentPending.set(true);
    try {
      await resetSilentEncryptedRetryPref();
      showToast({ title: tr("settings.defaults.restored"), tone: "success" });
    } catch (err) {
      reportSilentError("settings.silentEncryptedRetry.reset", err);
      showToast({
        title: err instanceof Error ? err.message : tr("settings.defaults.restoreFailed"),
        tone: "error",
      });
    } finally {
      silentPending.set(false);
    }
  };

  return (
    <View testID="settings-tips-section" style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading
        title={tr("settings.compatMode.title")}
        description={tr("settings.compatMode.description")}
      />

      <SettingsCardContainer
        testID="settings-tips-card"
        highlighted={props.highlighted || props.highlightNavRail}
      >
        {/* Cell 1: Prompt recommendations (`TipsSection.tsx:65-89`) */}
        <View
          testID="settings-tips-prompt-rec-row"
          style={{
            paddingHorizontal: SETTINGS_ROW_PAD,
            paddingVertical: SPACE["3.5"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"], flex: 1, minWidth: 0 }}>
            <TipCellIcon name="sparkles" />
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["2"] }}>
              <Text
                style={{
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("settings-section-title", tokens().textPrimary),
                }}
              >
                {tr("settings.promptRecommendation.label")}
              </Text>
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: themeColor("settings-section-desc", tokens().textSecondary),
                }}
              >
                {tr("settings.promptRecommendation.description")}
              </Text>
            </View>
          </View>
          <AppSwitch
            testID="settings-prompt-rec-switch"
            checked={promptRecommendationEnabled()}
            accessibilityLabel={tr("settings.promptRecommendation.toggleAria")}
            onChange={(checked) => void setPromptRecommendationPref(checked)}
          />
        </View>

        <FullBleedCellDivider />

        {/* Cell 2: Silent encrypted-content retry (`SilentEncryptedRetryCell.tsx:63-97`) */}
        <View
          testID="settings-tips-silent-retry-row"
          style={{
            paddingHorizontal: SETTINGS_ROW_PAD,
            paddingVertical: SPACE["3.5"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"], flex: 1, minWidth: 0 }}>
            <TipCellIcon name="shield-alert" />
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["2"] }}>
              <Text
                style={{
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("settings-section-title", tokens().textPrimary),
                }}
              >
                {tr("settings.silentEncryptedRetry.cell.label")}
              </Text>
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: themeColor("settings-section-desc", tokens().textSecondary),
                }}
              >
                {tr("settings.silentEncryptedRetry.cell.description")}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
            <DefaultOverrideControls
              isCustomized={silentEncryptedRetryCustomized()}
              disabled={silentPending()}
              onReset={() => void handleSilentReset()}
              badgeTestID="settings-silent-retry-customized-badge"
              resetTestID="settings-silent-retry-reset-btn"
            />
            <AppSwitch
              testID="settings-silent-retry-switch"
              checked={silentEncryptedRetryEnabled()}
              disabled={silentPending()}
              accessibilityLabel={tr("settings.silentEncryptedRetry.toggleAria")}
              onChange={(checked) => void handleSilentToggle(checked)}
            />
          </View>
        </View>

        <FullBleedCellDivider />

        {/* Cell 3: MessageNavRailCell (`MessageNavRailCell.tsx` — preserves existing testIDs) */}
        <View
          testID="settings-navrail-row"
          style={{
            paddingHorizontal: SETTINGS_ROW_PAD,
            paddingVertical: SPACE["3.5"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"], flex: 1, minWidth: 0 }}>
            <TipCellIcon name="list-ordered" />
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["2"] }}>
              <Text
                style={{
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("settings-section-title", tokens().textPrimary),
                }}
              >
                {tr("settings.messageNavRail.label")}
              </Text>
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: themeColor("settings-section-desc", tokens().textSecondary),
                }}
              >
                {tr("settings.messageNavRail.description")}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
            <DefaultOverrideControls
              isCustomized={messageNavRailCustomized()}
              onReset={() => setPersonalPref("messageNavRailEnabled", "true")}
              badgeTestID="settings-navrail-customized-badge"
              resetTestID="settings-navrail-reset-btn"
            />
            <AppSwitch
              testID="settings-navrail-switch"
              checked={messageNavRailEnabled()}
              accessibilityLabel={tr("settings.messageNavRail.toggleAria")}
              onChange={(checked) => setPersonalPref("messageNavRailEnabled", String(checked))}
            />
          </View>
        </View>
      </SettingsCardContainer>
    </View>
  );
}
