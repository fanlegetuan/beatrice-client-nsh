import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  openSettingsAt,
  settingsOpen,
  settingsTab,
  type SettingsTabId,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { SettingsPanels } from "./SettingsPanels";

// Follows AWB-隐藏清单.md: excludes im-bot, voice-input, billing, ja/ko.
const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; icon: IconName }> = [
  { id: "appearance", icon: "palette" },
  { id: "providers", icon: "boxes" },
  { id: "remote-control", icon: "monitor-smartphone" },
  { id: "usage", icon: "chart-column" },
  { id: "language", icon: "languages" },
  { id: "account", icon: "circle-user" },
];

/** Full-page 2-column Beatrice SettingsView (260px left nav + centered right content). */
export function SettingsView() {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID="settings-dialog"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: "row",
        backgroundColor: withBackdropAlpha(tokens().surface, wallpaperMode(), "f6"),
      }}
    >
      <View
        style={{
          width: 260,
          minHeight: 0,
          paddingTop: 22,
          paddingHorizontal: 14,
          paddingBottom: 18,
          borderRightWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "ec"),
          gap: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 }}>
          <Button
            testID="settings-close-btn"
            accessibilityLabel={tr("settings.back")}
            onPress={() => settingsOpen.set(false)}
            hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="arrow-left" size={18} color={tokens().textPrimary} />
          </Button>
          <Text style={{ fontSize: 20, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.title")}
          </Text>
        </View>

        <View style={{ gap: 3 }}>
          <Each of={SETTINGS_TABS} key={(item) => item.id}>
            {(item) => {
              const selected = () => settingsTab() === item().id;
              return (
                <Button
                  testID={`settings-tab-${item().id}`}
                  onPress={() => openSettingsAt(item().id)}
                  hoverStyle={
                    selected() ? undefined : { backgroundColor: tokens().sidebarItemHover }
                  }
                  style={{
                    height: 36,
                    paddingHorizontal: 12,
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: selected() ? tokens().borderDefault : "transparent",
                    backgroundColor: selected() ? tokens().sidebarItemActive : "transparent",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <Icon
                    name={item().icon}
                    size={15}
                    color={selected() ? tokens().sidebarItemActiveFg : tokens().textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: selected() ? "600" : "400",
                      color: selected() ? tokens().sidebarItemActiveFg : tokens().textPrimary,
                    }}
                  >
                    {tr(`settings.tab.${item().id}`)}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </View>

      <Scroll
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        contentStyle={{
          paddingHorizontal: 36,
          paddingVertical: 28,
          alignItems: "center",
        }}
      >
        <SettingsPanels />
      </Scroll>
    </View>
  );
}
