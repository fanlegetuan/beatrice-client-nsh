/**
 * LinkOpenSection — Settings → Personalization "Link open behavior" card.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/LinkOpenSection.tsx`
 *
 * Controls left-click link destination in message streams via two independent Rule-20
 * override-only rows (`web`: external default; `local`: sidebar default) with
 * `DefaultOverrideControls` ("Custom" pill + 30x30 RotateCcw restore button + toast).
 */
import { Text, View } from "nsh";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  getLinkOpenPreference,
  isLinkOpenCustomized,
  restoreLinkOpenDefault,
  setLinkOpenPreference,
  type LinkOpenKind,
  type LinkOpenPreference,
} from "./settingsGeneralModel";
import {
  DefaultOverrideControls,
  SETTINGS_ROW_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsRowDivider,
  SettingsSectionHeading,
  SettingsSegmentedControl,
} from "./settingsRowStyles";

const LINK_OPEN_OPTIONS: ReadonlyArray<{ value: LinkOpenPreference; labelKey: string }> = [
  { value: "sidebar", labelKey: "settings.linkOpen.options.sidebar" },
  { value: "external", labelKey: "settings.linkOpen.options.external" },
];

function LinkOpenPreferenceRow(props: { kind: LinkOpenKind }) {
  const tokens = () => activeTheme().tokens;
  const preference = () => getLinkOpenPreference(props.kind);
  const customized = () => isLinkOpenCustomized(props.kind);

  const handleReset = () => {
    restoreLinkOpenDefault(props.kind);
    showToast({ title: tr("settings.defaults.restored"), tone: "success" });
  };

  return (
    <View
      testID={`settings-link-open-row-${props.kind}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: SPACE["3"],
        padding: SETTINGS_ROW_PAD,
      }}
    >
      <View style={{ flex: 1, minWidth: 180, gap: SPACE["1"] }}>
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.medium,
            letterSpacing: 0.12,
            color: themeColor("settings-section-sublabel", tokens().textPrimary),
          }}
        >
          {tr(`settings.linkOpen.${props.kind}.label`)}
        </Text>
        <Text
          style={{
            fontSize: FONT.xs,
            lineHeight: 17,
            color: themeColor("text-secondary", tokens().textSecondary),
          }}
        >
          {tr(`settings.linkOpen.${props.kind}.description`)}
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
        <DefaultOverrideControls
          isCustomized={customized()}
          onReset={handleReset}
          badgeTestID={`settings-link-open-badge-${props.kind}`}
          resetTestID={`settings-link-open-reset-${props.kind}`}
        />
        <SettingsSegmentedControl
          testID={`settings-link-open-control-${props.kind}`}
          ariaLabel={tr(`settings.linkOpen.${props.kind}.ariaLabel`)}
          value={preference()}
          onValueChange={(next) => setLinkOpenPreference(props.kind, next)}
          options={LINK_OPEN_OPTIONS.map((opt) => ({
            value: opt.value,
            label: tr(opt.labelKey),
            testID: `settings-link-open-${props.kind}-${opt.value}`,
          }))}
        />
      </View>
    </View>
  );
}

export function LinkOpenSection(props: { highlighted?: boolean; testID?: string }) {
  return (
    <View testID={props.testID ?? "settings-link-open-section"} style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading
        title={tr("settings.linkOpen.title")}
        description={tr("settings.linkOpen.description")}
      />
      <SettingsCardContainer highlighted={props.highlighted}>
        <LinkOpenPreferenceRow kind="web" />
        <SettingsRowDivider />
        <LinkOpenPreferenceRow kind="local" />
      </SettingsCardContainer>
    </View>
  );
}
