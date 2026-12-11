import { Scroll, Text, View, signal } from "nsh";
import { Button, Dialog, Input, Tab, Tabs } from "nsh/base";
import { currentLocale, tr } from "../../i18n";
import {
  connectionMode,
  credentials,
  saveCustomTheme,
  selectTheme,
  setWallpaper,
  setWallpaperModePref,
  settingsOpen,
  settingsTab,
  signOut,
  switchLocale,
} from "../../state/appStore";
import {
  BUILTIN_THEMES,
  WALLPAPERS,
  activeTheme,
  customThemeError,
  customThemeJson,
  themeId,
  wallpaperId,
  wallpaperMode,
} from "../../theme/themeStore";

const SETTINGS_TABS = ["appearance", "language", "account"] as const;
const WALLPAPER_MODES = ["off", "static", "video"] as const;

export function SettingsDialog() {
  const tokens = () => activeTheme().tokens;
  const customDraft = signal(customThemeJson());

  return (
    <Dialog
      testID="settings-dialog"
      open={settingsOpen()}
      onOpenChange={({ open }) => settingsOpen.set(open)}
      closeOnEscape
      closeOnBackdropPress
    >
      <View
        style={{
          width: 640,
          maxWidth: "92%",
          maxHeight: 560,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceElevated,
          padding: 18,
          gap: 14,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("settings.title")}
          </Text>
          <Button
            testID="settings-close-btn"
            onPress={() => settingsOpen.set(false)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 6,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("settings.close")}</Text>
          </Button>
        </View>

        <Tabs orientation="horizontal" style={{ flexDirection: "row", gap: 6 }}>
          <Each of={SETTINGS_TABS} key={(tab) => tab}>
            {(tab) => (
              <Tab
                testID={`settings-tab-${tab()}`}
                selected={settingsTab() === tab()}
                onPress={() => settingsTab.set(tab())}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 6,
                  backgroundColor:
                    settingsTab() === tab() ? tokens().accentSoft : tokens().surfaceCard,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: settingsTab() === tab() ? "600" : "400",
                    color: settingsTab() === tab() ? tokens().textPrimary : tokens().textSecondary,
                  }}
                >
                  {tr(`settings.tab.${tab()}`)}
                </Text>
              </Tab>
            )}
          </Each>
        </Tabs>

        <Scroll style={{ flex: 1 }}>
          <If when={settingsTab() === "appearance"}>
            <View style={{ gap: 16 }}>
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {tr("settings.themeLabel")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Each of={BUILTIN_THEMES} key={(item) => item.id}>
                    {(item) => (
                      <Button
                        testID={`theme-option-${item().id}`}
                        onPress={() => selectTheme(item().id)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor:
                            themeId() === item().id ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor:
                            themeId() === item().id ? tokens().accentSoft : tokens().surfaceCard,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <View
                            style={{
                              width: 12,
                              height: 12,
                              borderRadius: 6,
                              backgroundColor: item().tokens.accentBg,
                              borderWidth: 1,
                              borderColor: item().tokens.surface,
                            }}
                          />
                          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{item().name}</Text>
                        </View>
                      </Button>
                    )}
                  </Each>
                </View>
              </View>

              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {tr("settings.wallpaperLabel")}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Each of={WALLPAPER_MODES} key={(mode) => mode}>
                    {(mode) => (
                      <Button
                        testID={`wallpaper-mode-${mode()}`}
                        onPress={() => setWallpaperModePref(mode())}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 7,
                          borderWidth: 1,
                          borderColor:
                            wallpaperMode() === mode() ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor:
                            wallpaperMode() === mode() ? tokens().accentSoft : tokens().surfaceCard,
                        }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {tr(`settings.wallpaperMode.${mode()}`)}
                        </Text>
                      </Button>
                    )}
                  </Each>
                </View>

                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Each of={WALLPAPERS} key={(wp) => wp.id}>
                    {(wp) => (
                      <Button
                        testID={`wallpaper-pick-${wp().id}`}
                        onPress={() =>
                          setWallpaper(
                            wp().id,
                            wallpaperMode() === "off" ? "static" : undefined,
                          )
                        }
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 7,
                          borderWidth: 1,
                          borderColor:
                            wallpaperId() === wp().id ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor:
                            wallpaperId() === wp().id ? tokens().accentSoft : tokens().surfaceCard,
                        }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {currentLocale() === "zh-CN" ? wp().labelZh : wp().labelEn}
                        </Text>
                      </Button>
                    )}
                  </Each>
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {tr("settings.customThemeLabel")}
                </Text>
                <Input
                  testID="settings-custom-theme-input"
                  multiline
                  value={customDraft()}
                  placeholder={'{"accentBg":"#d97706"}'}
                  onChange={({ value }) => customDraft.set(value)}
                  style={{
                    minHeight: 58,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
                    color: tokens().textPrimary,
                    placeholderColor: tokens().textTertiary,
                    caretColor: tokens().accentBg,
                  }}
                />
                <If when={customThemeError()}>
                  {(err) => (
                    <Text style={{ fontSize: 11, color: tokens().destructive }}>
                      {`${tr("settings.customThemeError")}: ${err()}`}
                    </Text>
                  )}
                </If>
                <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                  <Button
                    testID="settings-apply-custom-theme"
                    onPress={() => {
                      saveCustomTheme(customDraft());
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 7,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                      {tr("settings.applyCustomTheme")}
                    </Text>
                  </Button>
                </View>
              </View>
            </View>
          </If>

          <If when={settingsTab() === "language"}>
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("settings.languageLabel")}
              </Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button
                  testID="locale-zh-btn"
                  onPress={() => switchLocale("zh-CN")}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor:
                      currentLocale() === "zh-CN" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor:
                      currentLocale() === "zh-CN" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>简体中文</Text>
                </Button>
                <Button
                  testID="locale-en-btn"
                  onPress={() => switchLocale("en-US")}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor:
                      currentLocale() === "en-US" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor:
                      currentLocale() === "en-US" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>English</Text>
                </Button>
              </View>
            </View>
          </If>

          <If when={settingsTab() === "account"}>
            <View style={{ gap: 12 }}>
              <View
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  gap: 6,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${tr("settings.accountUser")}: ${credentials()?.displayName ?? "-"}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${tr("settings.accountCp")}: ${credentials()?.controlPlaneUrl ?? "-"}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${tr("settings.accountNode")}: ${credentials()?.nodeUrl ?? "-"}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${tr("settings.accountMode")}: ${
                    connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")
                  }`}
                </Text>
              </View>

              <View style={{ flexDirection: "row" }}>
                <Button
                  testID="settings-logout-btn"
                  onPress={() => {
                    void signOut();
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor: tokens().destructive,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                    {tr("settings.logout")}
                  </Text>
                </Button>
              </View>
            </View>
          </If>
        </Scroll>
      </View>
    </Dialog>
  );
}
