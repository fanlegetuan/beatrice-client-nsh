/**
 * WindowBehaviorSection — General settings "App Behavior" section (AWB mode).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/WindowBehaviorSection.tsx`
 *
 * AWB red-line compliance:
 *   - Strictly omits `keepAwake` (device-link disabled in AWB per `AWB-隐藏清单.md`).
 *   - Hides the entire section on Linux via `showsWindowBehaviorSection(platform)`.
 *   - Renders `loginItem` (macOS/Windows), `windowsCloseBehavior` (Windows only),
 *     and `swallowActivationClick` (macOS/Windows, with macOS restart note).
 */
import { Text, View, type JSX } from "nsh";
import { AppSwitch } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  loginItemEnabled,
  resolveDesktopPlatform,
  setLoginItemEnabled,
  setSwallowActivationClickPref,
  setWindowsCloseBehaviorPref,
  showsWindowBehaviorSection,
  swallowActivationClick,
  windowsCloseBehavior,
  type SettingsDesktopPlatform,
  type WindowsCloseBehavior,
} from "./settingsGeneralModel";
import {
  SETTINGS_BEHAVIOR_CARD_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsSectionHeading,
  SettingsSegmentedControl,
} from "./settingsRowStyles";

function BehaviorSwitchCard(props: {
  testID: string;
  switchTestID: string;
  label: string;
  hint: string;
  note?: JSX.Element;
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  highlighted?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <SettingsCardContainer
      testID={props.testID}
      highlighted={props.highlighted}
      padding={SETTINGS_BEHAVIOR_CARD_PAD}
    >
      <View
        style={{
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
            {props.label}
          </Text>
          <Text
            style={{
              fontSize: FONT.xs,
              lineHeight: 17,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {props.hint}
          </Text>
          {props.note}
        </View>
        <AppSwitch
          testID={props.switchTestID}
          checked={props.checked}
          accessibilityLabel={props.ariaLabel}
          onChange={props.onChange}
        />
      </View>
    </SettingsCardContainer>
  );
}

const CLOSE_BEHAVIOR_VALUES: readonly WindowsCloseBehavior[] = ["tray", "quit"];

export function WindowBehaviorSection(props: {
  platform?: SettingsDesktopPlatform;
  highlighted?: boolean;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const platform = () => resolveDesktopPlatform(props.platform);
  const isMac = () => platform() === "macos";
  const isWindows = () => platform() === "windows";
  const visible = () => showsWindowBehaviorSection(platform());

  return (
    <If when={visible()}>
      <View testID={props.testID ?? "settings-window-behavior-section"} style={{ gap: SETTINGS_SECTION_GAP }}>
        <SettingsSectionHeading title={tr("settings.windowBehavior.title")} />

        {/* 1. Start at login (macOS & Windows) */}
        <BehaviorSwitchCard
          testID="settings-window-behavior-login-item"
          switchTestID="settings-login-item-switch"
          highlighted={props.highlighted}
          label={tr("settings.windowBehavior.loginItem.label")}
          hint={tr("settings.windowBehavior.loginItem.hint")}
          checked={loginItemEnabled()}
          onChange={(next) => setLoginItemEnabled(next)}
          ariaLabel={tr("settings.windowBehavior.loginItem.label")}
        />

        {/* 2. Close main window behavior (Windows only: minimize to tray vs quit) */}
        <If when={isWindows()}>
          <SettingsCardContainer
            testID="settings-window-behavior-close-card"
            highlighted={props.highlighted}
            padding={SETTINGS_BEHAVIOR_CARD_PAD}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: SPACE["3"],
              }}
            >
              <View style={{ flex: 1, minWidth: 200, gap: SPACE["1"] }}>
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: WEIGHT.medium,
                    letterSpacing: 0.12,
                    color: themeColor("settings-section-sublabel", tokens().textPrimary),
                  }}
                >
                  {tr("settings.windowBehavior.closeBehavior.label")}
                </Text>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    lineHeight: 17,
                    color: themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr("settings.windowBehavior.closeBehavior.hint")}
                </Text>
              </View>

              <SettingsSegmentedControl
                testID="settings-close-behavior-control"
                ariaLabel={tr("settings.windowBehavior.closeBehavior.aria")}
                value={windowsCloseBehavior()}
                onValueChange={(next) => setWindowsCloseBehaviorPref(next)}
                options={CLOSE_BEHAVIOR_VALUES.map((behavior) => ({
                  value: behavior,
                  label: tr(`settings.windowBehavior.closeBehavior.${behavior}`),
                  testID: `settings-close-behavior-${behavior}`,
                }))}
              />
            </View>
          </SettingsCardContainer>
        </If>

        {/* 3. First left-click on background window only activates (macOS & Windows) */}
        <BehaviorSwitchCard
          testID="settings-window-behavior-swallow-click"
          switchTestID="settings-swallow-click-switch"
          highlighted={props.highlighted}
          label={tr("settings.windowBehavior.swallowActivationClickLabel")}
          hint={tr("settings.windowBehavior.swallowActivationClickHint")}
          note={
            <If when={isMac()}>
              <Text
                testID="settings-window-behavior-mac-restart-note"
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {tr("settings.windowBehavior.macRestartNote")}
              </Text>
            </If>
          }
          checked={swallowActivationClick()}
          onChange={(next) => setSwallowActivationClickPref(next)}
          ariaLabel={tr("settings.windowBehavior.swallowActivationClickAria")}
        />
      </View>
    </If>
  );
}
