import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { TITLE_BAR_HEIGHT } from "../../components/layout/chromeLayoutModel";
import { WINDOW_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { currentLocale, tr } from "../../i18n";
import {
  openSettingsAt,
  settingsOpen,
  settingsTab,
  type SettingsTabId,
} from "../../state/appStore";
import {
  highlightedSettingsSection,
  searchSettingsSections,
} from "../../state/settingsWaveDStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { SettingsPanels } from "./SettingsPanels";

// Follows AWB-隐藏清单.md: excludes im-bot, voice-input, billing, ja/ko, AgentResource, GitSafety, Experimental, Contacts, TerminalShell, TapDB.
const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; icon: IconName; keywords: string }> = [
  { id: "general", icon: "sliders", keywords: "general send enter notifications team_solo language" },
  { id: "appearance", icon: "palette", keywords: "theme wallpaper color dark light" },
  { id: "personalization", icon: "sparkles", keywords: "prompt memory density compact stream fade" },
  { id: "providers", icon: "boxes", keywords: "claude codex models subagent" },
  { id: "usage", icon: "chart-column", keywords: "quota subscription history operator_usage chart" },
  { id: "shortcuts", icon: "keyboard", keywords: "keymap hotkeys" },
  { id: "remote-control", icon: "monitor-smartphone", keywords: "ssh host remote pubkey update" },
  { id: "builtin-tools", icon: "wrench", keywords: "mcp builtin ssh helper" },
  { id: "language", icon: "languages", keywords: "zh en locale" },
  { id: "account", icon: "circle-user", keywords: "profile control plane node logout" },
  { id: "about", icon: "info", keywords: "version runtime nsh diagnostics transcript personal_stat" },
];

/** Full-page 2-column SettingsView (260px left nav + deep section search + centered right content). */
export function SettingsView() {
  const tokens = () => activeTheme().tokens;
  const searchQuery = signal("");

  const sectionHits = () => searchSettingsSections(searchQuery());

  const filteredTabs = () => {
    const q = searchQuery().trim().toLowerCase();
    if (!q) return SETTINGS_TABS;
    const hitTabs = new Set(sectionHits().map((s) => s.tab));
    return SETTINGS_TABS.filter(
      (item) =>
        hitTabs.has(item.id) ||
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
        flexDirection: "column",
        backgroundColor: withBackdropAlpha(tokens().surface, wallpaperMode(), "f6"),
      }}
    >
      {/* Invisible 46px window drag chrome strip matching upstream ContentHeader invisible-chrome
          so macOS traffic lights (y=0..46) never overlap the back button and Win/Linux can drag
          with hoisted WindowControls sitting cleanly at top-right. */}
      <View
        testID="settings-drag-bar"
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          height: TITLE_BAR_HEIGHT,
          width: "100%",
          flexShrink: 0,
        }}
      />

      <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      <View
        style={{
          width: 260,
          minHeight: 0,
          paddingTop: 4,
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
                fontSize: 13,
                color: tokens().textPrimary,
                placeholderColor: tokens().textTertiary,
                caretColor: tokens().accentBg,
              }}
            />
          </View>
        </View>

        <If when={sectionHits().length > 0}>
          <View testID="settings-deep-search-results" style={{ gap: 4 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
              {tr("settings.deepSearchHits")}
            </Text>
            <Each of={sectionHits().slice(0, 5)} key={(s) => s.id}>
              {(sec) => (
                <Button
                  testID={`settings-search-hit-${sec().id}`}
                  onPress={() => {
                    highlightedSettingsSection.set(sec().id);
                    openSettingsAt(sec().tab);
                  }}
                  hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    alignItems: "flex-start",
                    gap: 1,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color: tokens().textPrimary,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {currentLocale() === "zh-CN" ? sec().titleZh : sec().titleEn}
                  </Text>
                  <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                    {tr(`settings.tab.${sec().tab}`)}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </If>

        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 3 }}>
          <Each of={filteredTabs()} key={(item) => item.id}>
            {(item) => {
              const selected = () => settingsTab() === item().id;
              return (
                <Button
                  testID={`settings-tab-${item().id}`}
                  onPress={() => {
                    highlightedSettingsSection.set(null);
                    openSettingsAt(item().id);
                  }}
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
                      fontSize: 14,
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
    </View>
  );
}
