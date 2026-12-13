/**
 * Font family dropdown with live preview box, presets list, custom CSS font-family input,
 * and 32x32 Reset-to-default icon button (M5 Batch 2).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/FontFamilyPicker.tsx`
 */
import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  buildPreviewFontFamily,
  resolveSelectedFontLabel,
  type FontPreset,
} from "./settingsAppearanceSoloModel";

export interface FontFamilyPickerProps {
  testIDPrefix: string;
  label: string;
  description: string;
  ariaLabel: string;
  value: string;
  presets: readonly FontPreset[];
  previewSample: string;
  previewFallbackFamily: string;
  onChange: (family: string) => void;
  onReset: () => void;
}

export function FontFamilyPicker(props: FontFamilyPickerProps) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const customValue = signal(props.value);
  const previewFamily = signal<string | null>(null);

  effect(() => {
    customValue.set(props.value);
  });

  effect(() => {
    if (!open()) {
      previewFamily.set(null);
    }
  });

  const presetOptions = () =>
    props.presets.map((preset) => ({
      id: preset.id,
      label: tr(preset.labelKey),
      family: preset.family,
    }));

  const selectedLabel = () =>
    resolveSelectedFontLabel(
      props.value,
      presetOptions(),
      tr("settings.appearance.font.defaultPreset"),
    );

  const activePreviewFamily = () =>
    buildPreviewFontFamily(previewFamily() ?? props.value, props.previewFallbackFamily);

  const customPreview = () => customValue().trim() || props.value.trim();
  const isDefault = () => !props.value.trim();

  const handleSelect = (family: string) => {
    props.onChange(family);
    open.set(false);
  };

  return (
    <View testID={`${props.testIDPrefix}-picker`} style={{ gap: SPACE["2"] }}>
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
          style={{
            width: SPACE["8"],
            height: SPACE["8"],
            borderRadius: RADIUS.xl,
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

      <AppPopover
        testID={`${props.testIDPrefix}-popover`}
        open={open()}
        placement="bottom"
        align="start"
        offset={SPACE["1.5"]}
        onOpenChange={({ open: next }) => open.set(next)}
        popupStyle={{
          minWidth: 280,
          maxWidth: 440,
          padding: SPACE["2"],
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("settings-input-border", tokens().borderDefault),
          backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceElevated),
        }}
        trigger={
          <Button
            testID={`${props.testIDPrefix}-trigger`}
            accessibilityLabel={props.ariaLabel}
            hoverStyle={{
              backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover),
            }}
            activeStyle={{
              backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover),
            }}
            style={{
              height: SPACE["10"],
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("settings-input-border", tokens().borderDefault),
              backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
              gap: SPACE["2"],
            }}
          >
            <Text
              testID={`${props.testIDPrefix}-selected-label`}
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT["13"],
                color: themeColor("settings-input-text", tokens().textPrimary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {selectedLabel()}
            </Text>
            <Icon
              name="chevron-down"
              size={14}
              color={themeColor("settings-eye-icon", tokens().textSecondary)}
            />
          </Button>
        }
      >
        <View
          onMouseLeave={() => previewFamily.set(null)}
          style={{ gap: SPACE["2"] }}
        >
          {/* Live sample preview box (`FontFamilyPicker.tsx:168-186`) */}
          <View
            testID={`${props.testIDPrefix}-preview`}
            style={{
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("settings-input-border", tokens().borderDefault),
              backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2"],
            }}
          >
            <Text
              style={{
                fontSize: FONT["13"],
                lineHeight: 19,
                fontFamily: activePreviewFamily(),
                color: themeColor("settings-input-text", tokens().textPrimary),
              }}
            >
              {props.previewSample}
            </Text>
          </View>

          {/* Presets list (`FontFamilyPicker.tsx:188-228`) */}
          <View style={{ gap: SPACE["0.5"] }}>
            <Text
              style={{
                paddingHorizontal: SPACE["2"],
                paddingBottom: SPACE["1"],
                fontSize: FONT["11"],
                fontWeight: WEIGHT.medium,
                letterSpacing: 0.88,
                textTransform: "uppercase",
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("settings.appearance.font.presets")}
            </Text>
            <View
              role="listbox"
              accessibilityLabel={props.ariaLabel}
              style={{ gap: SPACE["0.5"] }}
            >
              <Each of={presetOptions()} key={(opt) => opt.id}>
                {(opt) => {
                  const isSelected = () => opt().family === props.value.trim();
                  return (
                    <View
                      onMouseEnter={() => previewFamily.set(opt().family)}
                      onMouseLeave={() => previewFamily.set(null)}
                    >
                      <Button
                        testID={`${props.testIDPrefix}-preset-${opt().id}`}
                        role="option"
                        accessibilityState={{ selected: isSelected() }}
                        onPress={() => handleSelect(opt().family)}
                        hoverStyle={{
                          backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover),
                        }}
                        activeStyle={{
                          backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover),
                        }}
                        style={{
                          height: 34,
                          width: "100%",
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingHorizontal: SPACE["3"],
                          borderRadius: RADIUS.lg,
                          backgroundColor: isSelected()
                            ? themeColor("settings-menu-bg-hover", tokens().surfaceHover)
                            : "transparent",
                          gap: SPACE["2"],
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: FONT["13"],
                            fontFamily: buildPreviewFontFamily(
                              opt().family,
                              props.previewFallbackFamily,
                            ),
                            color: themeColor("settings-input-text", tokens().textPrimary),
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {opt().label}
                        </Text>
                        <If when={isSelected()}>
                          <Icon
                            name="check"
                            size={16}
                            color={themeColor("settings-theme-icon-active", tokens().accentBg)}
                          />
                        </If>
                      </Button>
                    </View>
                  );
                }}
              </Each>
            </View>
          </View>

          {/* Custom CSS font-family input (`FontFamilyPicker.tsx:230-257`) */}
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: themeColor("settings-input-border", tokens().borderDefault),
              paddingTop: SPACE["2"],
              gap: SPACE["1"],
            }}
          >
            <Text
              style={{
                paddingHorizontal: SPACE["2"],
                fontSize: FONT["11"],
                fontWeight: WEIGHT.medium,
                letterSpacing: 0.88,
                textTransform: "uppercase",
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("settings.appearance.font.custom")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
              <Input
                testID={`${props.testIDPrefix}-custom-input`}
                value={customValue()}
                placeholder={tr("settings.appearance.font.customPlaceholder")}
                focusStyle={{
                  borderColor: themeColor("settings-input-border-focus", tokens().accentBg),
                }}
                onChange={({ value }) => customValue.set(value)}
                onSubmit={() => {
                  const candidate = customPreview();
                  if (candidate) handleSelect(candidate);
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: SPACE["9"],
                  borderRadius: RADIUS.xl,
                  borderWidth: 1,
                  borderColor: themeColor("settings-input-border", tokens().borderDefault),
                  backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
                  paddingHorizontal: SPACE["3"],
                  fontSize: FONT["13"],
                  fontFamily: FONT_CODE,
                  color: themeColor("settings-input-text", tokens().textPrimary),
                  placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
                }}
              />
              <Button
                testID={`${props.testIDPrefix}-custom-apply`}
                disabled={!customPreview()}
                onPress={() => {
                  const candidate = customPreview();
                  if (candidate) handleSelect(candidate);
                }}
                hoverStyle={
                  !customPreview()
                    ? undefined
                    : { backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover) }
                }
                activeStyle={
                  !customPreview()
                    ? undefined
                    : { backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover) }
                }
                style={{
                  height: SPACE["9"],
                  paddingHorizontal: SPACE["3.5"],
                  borderRadius: RADIUS.full,
                  borderWidth: 1,
                  borderColor: themeColor("settings-input-border", tokens().borderDefault),
                  backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: customPreview() ? 1 : 0.4,
                  flexShrink: 0,
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: WEIGHT.medium,
                    color: themeColor("settings-input-text", tokens().textPrimary),
                  }}
                >
                  {tr("settings.appearance.font.applyCustom")}
                </Text>
              </Button>
            </View>
          </View>
        </View>
      </AppPopover>
    </View>
  );
}
