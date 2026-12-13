/**
 * Appearance Fonts card: UI / Code / Terminal font family pickers paired with
 * Slider + numeric Input font size rows and per-row reset buttons (M5 Batch 2).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/AppearanceSection.tsx:851-1110`
 *   - `client/apps/desktop/src/renderer/components/ui/slider.css`
 */
import { Text, View, effect, signal } from "nsh";
import { Button, Input, Slider } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, FONT_CODE, FONT_UI, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FontFamilyPicker } from "./FontFamilyPicker";
import {
  APPEARANCE_FONT_LIMITS,
  CODE_FONT_PRESETS,
  CODE_FONT_PREVIEW_SAMPLE,
  DEFAULT_CODE_FONT_SIZE,
  DEFAULT_TERMINAL_FONT_FAMILY,
  DEFAULT_TERMINAL_FONT_SIZE,
  DEFAULT_UI_FONT_SIZE,
  TERMINAL_FONT_PRESETS,
  UI_FONT_PRESETS,
  clampCodeFontSize,
  clampTerminalFontSize,
  clampUiFontSize,
  codeFontFamily,
  codeFontSize,
  parseCommittedFontSizeInput,
  resetCodeFontFamilyPref,
  resetCodeFontSizePref,
  resetTerminalFontFamilyPref,
  resetTerminalFontSizePref,
  resetUiFontFamilyPref,
  resetUiFontSizePref,
  setCodeFontFamilyPref,
  setCodeFontSizePref,
  setTerminalFontFamilyPref,
  setTerminalFontSizePref,
  setUiFontFamilyPref,
  setUiFontSizePref,
  terminalFontFamily,
  terminalFontSize,
  uiFontFamily,
  uiFontSize,
} from "./settingsAppearanceSoloModel";
import {
  SETTINGS_ROW_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsRowDivider,
  SettingsSectionHeading,
} from "./settingsRowStyles";

function FontSizeRow(props: {
  testIDPrefix: string;
  label: string;
  description: string;
  ariaLabel: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  clamp: (n: number) => number;
  onChange: (next: number) => void;
  onReset: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const draft = signal(String(props.value));
  const isDefault = () => props.value === props.defaultValue;

  effect(() => {
    draft.set(String(props.value));
  });

  const commit = () => {
    const normalized = parseCommittedFontSizeInput(draft(), props.value, props.clamp);
    if (normalized !== props.value) {
      props.onChange(normalized);
    }
    draft.set(String(normalized));
  };

  return (
    <View
      testID={`${props.testIDPrefix}-row`}
      style={{ padding: SETTINGS_ROW_PAD, gap: SPACE["3"] }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: SPACE["3"],
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              fontSize: FONT["13"],
              fontWeight: WEIGHT.medium,
              letterSpacing: 0.12,
              color: themeColor("settings-section-sublabel", tokens().textPrimary),
            }}
          >
            {props.label}
          </Text>
          <Text
            style={{
              marginTop: SPACE["1"],
              fontSize: FONT.xs,
              lineHeight: 17,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {props.description}
          </Text>
        </View>
        <Button
          testID={`${props.testIDPrefix}-reset`}
          disabled={isDefault()}
          accessibilityLabel={tr("settings.appearance.font.reset")}
          tooltip={beatriceTooltip(tr("settings.appearance.font.reset"), undefined, "top")}
          onPress={() => props.onReset()}
          hoverStyle={
            isDefault()
              ? undefined
              : { backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover) }
          }
          activeStyle={
            isDefault()
              ? undefined
              : { backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover) }
          }
          style={{
            width: SPACE["8"],
            height: SPACE["8"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("settings-input-border", tokens().borderDefault),
            backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            opacity: isDefault() ? 0.4 : 1,
          }}
        >
          <Icon
            name="rotate-ccw"
            size={14}
            color={themeColor("settings-input-text", tokens().textPrimary)}
          />
        </Button>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Slider
            testID={`${props.testIDPrefix}-slider`}
            min={props.min}
            max={props.max}
            step={1}
            value={props.value}
            accessibilityLabel={props.ariaLabel}
            onChange={({ value }) => {
              if (typeof value === "number") props.onChange(value);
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
            }}
          />
        </View>
        <Input
          testID={`${props.testIDPrefix}-input`}
          accessibilityLabel={props.label}
          value={draft()}
          focusStyle={{
            borderColor: themeColor("settings-input-border-focus", tokens().accentBg),
          }}
          onChange={({ value }) => draft.set(value)}
          onBlur={commit}
          onSubmit={commit}
          style={{
            width: 72,
            height: SPACE["9"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("settings-input-border", tokens().borderDefault),
            backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
            paddingHorizontal: SPACE["3"],
            textAlign: "right",
            fontSize: FONT["13"],
            fontFamily: FONT_CODE,
            color: themeColor("settings-input-text", tokens().textPrimary),
            placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
          }}
        />
      </View>
    </View>
  );
}

export function AppearanceFontsSection(props: { highlighted?: boolean }) {
  return (
    <View testID="settings-appearance-fonts-section" style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading title={tr("settings.appearance.font.title")} />

      <SettingsCardContainer highlighted={props.highlighted}>
        <View style={{ padding: SETTINGS_ROW_PAD }}>
          <FontFamilyPicker
            testIDPrefix="settings-font-ui-family"
            label={tr("settings.appearance.font.uiFamily.label")}
            description={tr("settings.appearance.font.uiFamily.description")}
            ariaLabel={tr("settings.appearance.font.uiFamily.aria")}
            value={uiFontFamily()}
            presets={UI_FONT_PRESETS}
            previewSample={tr("settings.appearance.font.previewSamples.ui")}
            previewFallbackFamily={FONT_UI}
            onChange={(family) => setUiFontFamilyPref(family)}
            onReset={() => resetUiFontFamilyPref()}
          />
        </View>

        <SettingsRowDivider />

        <FontSizeRow
          testIDPrefix="settings-font-ui-size"
          label={tr("settings.appearance.font.uiSize.label")}
          description={tr("settings.appearance.font.uiSize.description")}
          ariaLabel={tr("settings.appearance.font.uiSize.aria")}
          value={uiFontSize()}
          defaultValue={DEFAULT_UI_FONT_SIZE}
          min={APPEARANCE_FONT_LIMITS.uiSize.min}
          max={APPEARANCE_FONT_LIMITS.uiSize.max}
          clamp={clampUiFontSize}
          onChange={(n) => setUiFontSizePref(n)}
          onReset={() => resetUiFontSizePref()}
        />

        <SettingsRowDivider />

        <View style={{ padding: SETTINGS_ROW_PAD }}>
          <FontFamilyPicker
            testIDPrefix="settings-font-code-family"
            label={tr("settings.appearance.font.codeFamily.label")}
            description={tr("settings.appearance.font.codeFamily.description")}
            ariaLabel={tr("settings.appearance.font.codeFamily.aria")}
            value={codeFontFamily()}
            presets={CODE_FONT_PRESETS}
            previewSample={CODE_FONT_PREVIEW_SAMPLE}
            previewFallbackFamily={FONT_CODE}
            onChange={(family) => setCodeFontFamilyPref(family)}
            onReset={() => resetCodeFontFamilyPref()}
          />
        </View>

        <SettingsRowDivider />

        <FontSizeRow
          testIDPrefix="settings-font-code-size"
          label={tr("settings.appearance.font.codeSize.label")}
          description={tr("settings.appearance.font.codeSize.description")}
          ariaLabel={tr("settings.appearance.font.codeSize.aria")}
          value={codeFontSize()}
          defaultValue={DEFAULT_CODE_FONT_SIZE}
          min={APPEARANCE_FONT_LIMITS.codeSize.min}
          max={APPEARANCE_FONT_LIMITS.codeSize.max}
          clamp={clampCodeFontSize}
          onChange={(n) => setCodeFontSizePref(n)}
          onReset={() => resetCodeFontSizePref()}
        />

        <SettingsRowDivider />

        <View style={{ padding: SETTINGS_ROW_PAD }}>
          <FontFamilyPicker
            testIDPrefix="settings-font-terminal-family"
            label={tr("settings.appearance.font.terminalFamily.label")}
            description={tr("settings.appearance.font.terminalFamily.description")}
            ariaLabel={tr("settings.appearance.font.terminalFamily.aria")}
            value={terminalFontFamily()}
            presets={TERMINAL_FONT_PRESETS}
            previewSample={tr("settings.appearance.font.previewSamples.terminal")}
            previewFallbackFamily={DEFAULT_TERMINAL_FONT_FAMILY}
            onChange={(family) => setTerminalFontFamilyPref(family)}
            onReset={() => resetTerminalFontFamilyPref()}
          />
        </View>

        <SettingsRowDivider />

        <FontSizeRow
          testIDPrefix="settings-font-terminal-size"
          label={tr("settings.appearance.font.terminalSize.label")}
          description={tr("settings.appearance.font.terminalSize.description")}
          ariaLabel={tr("settings.appearance.font.terminalSize.aria")}
          value={terminalFontSize()}
          defaultValue={DEFAULT_TERMINAL_FONT_SIZE}
          min={APPEARANCE_FONT_LIMITS.terminalSize.min}
          max={APPEARANCE_FONT_LIMITS.terminalSize.max}
          clamp={clampTerminalFontSize}
          onChange={(n) => setTerminalFontSizePref(n)}
          onReset={() => resetTerminalFontSizePref()}
        />
      </SettingsCardContainer>
    </View>
  );
}
