import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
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

// Follows AWB-隐藏清单.md: excludes im-bot, voice-input, billing, ja/ko, AgentResource, GitSafety, Experimental, Contacts, TerminalShell, TapDB.
const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; icon: IconName; keywords: string }> = [
  { id: "general", icon: "sliders", keywords: "general send enter notifications language" },
  { id: "appearance", icon: "palette", keywords: "theme wallpaper color dark light" },
  { id: "personalization", icon: "sparkles", keywords: "prompt memory stream fade" },
  { id: "providers", icon: "boxes", keywords: "claude codex models subagent" },
  { id: "usage", icon: "chart-column", keywords: "quota subscription history" },
  { id: "shortcuts", icon: "keyboard", keywords: "keymap hotkeys" },
  { id: "remote-control", icon: "monitor-smartphone", keywords: "ssh host remote" },
  { id: "builtin-tools", icon: "wrench", keywords: "mcp builtin ssh helper" },
  { id: "language", icon: "languages", keywords: "zh en locale" },
  { id: "account", icon: "circle-user", keywords: "profile control plane node logout" },
  { id: "about", icon: "info", keywords: "version runtime nsh" },
];

/** Full-page 2-column Beatrice SettingsView (260px left nav + search + centered right content). */
export function SettingsView() {
  const tokens = () => activeTheme().tokens;
  const searchQuery = signal("");

  const filteredTabs = () => {
    const q = searchQuery().trim().toLowerCase();
    if (!q) return SETTINGS_TABS;
    return SETTINGS_TABS.filter(
      (item) =>
        tr(`settings.tab.${item.id}`).toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.id.includes(q),
    );
  };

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
          gap: 12,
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

        <View
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Icon name="search" size={13} color={tokens().textTertiary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input
              testID="settings-search-input"
              value={searchQuery()}
              placeholder={tr("settings.searchPlaceholder")}
              onChange={({ value }) => searchQuery.set(value)}
              style={{
                backgroundColor: "transparent",
                borderWidth: 0,
                paddingVertical: 2,
                fontSize: 12,
                color: tokens().textPrimary,
                placeholderColor: tokens().textTertiary,
                caretColor: tokens().accentBg,
              }}
            />
          </View>
        </View>

        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 3 }}>
          <Each of={filteredTabs()} key={(item) => item.id}>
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
                    height: 35,
                    paddingHorizontal: 12,
                    borderRadius: 17,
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
        </Scroll>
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
