import { Text, View } from "nsh";
import { tr } from "../../i18n";
import { settingsTab } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import {
  SettingsAppearancePanel,
  SettingsGeneralPanel,
  SettingsPersonalizationPanel,
} from "./SettingsGeneralPanels";
import {
  SettingsProvidersUsagePanels,
  SettingsRemoteAndToolsPanels,
} from "./SettingsAdvancedPanels";

/** Categorized settings panels router rendered on the right column of SettingsView. */
export function SettingsPanels() {
  const tokens = () => activeTheme().tokens;

  const inputStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 13,
    color: tokens().textPrimary,
    placeholderColor: tokens().textTertiary,
    caretColor: tokens().accentBg,
  });

  const cardStyle = () => ({
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 12,
  });

  return (
    <View style={{ width: "100%", maxWidth: 820, gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 20, fontWeight: "600", color: tokens().textPrimary }}>
          {tr(`settings.tab.${settingsTab()}`)}
        </Text>
        <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
          {tr(`settings.subtitle.${settingsTab()}`)}
        </Text>
      </View>

      <If when={settingsTab() === "general"}>
        <SettingsGeneralPanel cardStyle={cardStyle} />
      </If>

      <If when={settingsTab() === "appearance"}>
        <SettingsAppearancePanel cardStyle={cardStyle} inputStyle={inputStyle} />
      </If>

      <If when={settingsTab() === "personalization"}>
        <SettingsPersonalizationPanel cardStyle={cardStyle} inputStyle={inputStyle} />
      </If>

      <If when={settingsTab() === "providers" || settingsTab() === "usage"}>
        <SettingsProvidersUsagePanels
          tab={settingsTab() === "usage" ? "usage" : "providers"}
          cardStyle={cardStyle}
        />
      </If>

      <If
        when={
          settingsTab() === "remote-control" ||
          settingsTab() === "shortcuts" ||
          settingsTab() === "builtin-tools" ||
          settingsTab() === "language" ||
          settingsTab() === "account" ||
          settingsTab() === "about"
        }
      >
        <SettingsRemoteAndToolsPanels
          tab={
            settingsTab() as
              | "remote-control"
              | "shortcuts"
              | "builtin-tools"
              | "language"
              | "account"
              | "about"
          }
          cardStyle={cardStyle}
          inputStyle={inputStyle}
        />
      </If>
    </View>
  );
}
