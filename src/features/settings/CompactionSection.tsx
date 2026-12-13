/**
 * Claude Code auto-compaction trigger threshold section on Personalization tab (M5 Batch 3).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/CompactionSection.tsx`
 *   - `client/apps/desktop/src/renderer/hooks/useCompactionSettings.ts`
 */
import { Text, View, cleanup } from "nsh";
import { Slider } from "nsh/base";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  COMPACTION_MAX_PCT,
  COMPACTION_MIN_PCT,
  compactionCustomized,
  compactionPct,
  flushCompactionPctPersist,
  resetCompactionPctPref,
  setCompactionPctPref,
} from "./settingsAdvancedBatchModel";
import {
  DefaultOverrideControls,
  SETTINGS_ROW_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsSectionHeading,
} from "./settingsRowStyles";

export function CompactionSection(props: { highlighted?: boolean }) {
  const tokens = () => activeTheme().tokens;

  // Upstream `useCompactionSettings.ts:90-101`: flush pending debounced write on unmount.
  cleanup(() => {
    void flushCompactionPctPersist();
  });

  const handleReset = () => {
    void resetCompactionPctPref()
      .then(() => {
        showToast({ title: tr("settings.defaults.restored"), tone: "success" });
      })
      .catch((err) => {
        showToast({
          title: err instanceof Error ? err.message : tr("settings.defaults.restoreFailed"),
          tone: "error",
        });
      });
  };

  return (
    <View testID="settings-compaction-section" style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading
        title={tr("settings.compaction.title")}
        description={tr("settings.compaction.description")}
      />

      <SettingsCardContainer
        testID="settings-compaction-card"
        highlighted={props.highlighted}
        padding={SETTINGS_ROW_PAD}
      >
        <View style={{ gap: SETTINGS_SECTION_GAP }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["3"],
              flexWrap: "wrap",
            }}
          >
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("settings.compaction.card.label")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
              <View
                testID="settings-compaction-claude-badge"
                style={{
                  borderRadius: RADIUS.full,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1"],
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["11"],
                    fontWeight: WEIGHT.medium,
                    lineHeight: 12,
                    color: themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr("settings.compaction.card.badge")}
                </Text>
              </View>
              <DefaultOverrideControls
                isCustomized={compactionCustomized()}
                onReset={handleReset}
                badgeTestID="settings-compaction-customized-badge"
                resetTestID="settings-compaction-reset-btn"
              />
            </View>
          </View>

          <Text
            style={{
              fontSize: FONT.xs,
              lineHeight: 18,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("settings.compaction.card.description")}
          </Text>

          <View style={{ flexDirection: "row", alignItems: "center", gap: SETTINGS_SECTION_GAP }}>
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["1.5"] }}>
              <Slider
                testID="settings-compaction-slider"
                min={COMPACTION_MIN_PCT}
                max={COMPACTION_MAX_PCT}
                step={1}
                value={compactionPct()}
                accessibilityLabel={tr("settings.compaction.card.sliderAria")}
                onChange={({ value }) => {
                  if (typeof value === "number") setCompactionPctPref(value);
                }}
                trackStyle={{ height: SPACE["9"], justifyContent: "center" }}
                indicatorStyle={{
                  height: SPACE["1.5"],
                  borderRadius: RADIUS.full,
                  backgroundColor: themeColor("slider-track", tokens().borderDefault),
                }}
                rangeStyle={{
                  borderRadius: RADIUS.full,
                  backgroundColor: themeColor("slider-fill", tokens().accentBg),
                }}
                thumbStyle={{
                  width: SPACE["4"],
                  height: SPACE["4"],
                  borderRadius: RADIUS.full,
                  backgroundColor: themeColor("slider-thumb", tokens().textPrimary),
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  boxShadow: themeShadow("chipRaised"),
                }}
              />
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text
                  style={{
                    fontSize: FONT["11"],
                    color: themeColor("text-tertiary", tokens().textTertiary),
                  }}
                >
                  {`${COMPACTION_MIN_PCT}%`}
                </Text>
                <Text
                  style={{
                    fontSize: FONT["11"],
                    color: themeColor("text-tertiary", tokens().textTertiary),
                  }}
                >
                  {`${COMPACTION_MAX_PCT}%`}
                </Text>
              </View>
            </View>

            <View
              testID="settings-compaction-pct-pill"
              style={{
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                flexShrink: 0,
              }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {`${compactionPct()}%`}
              </Text>
            </View>
          </View>

          <Text
            style={{
              fontSize: FONT.xs,
              lineHeight: 18,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("settings.compaction.card.hint")}
          </Text>
        </View>
      </SettingsCardContainer>
    </View>
  );
}
