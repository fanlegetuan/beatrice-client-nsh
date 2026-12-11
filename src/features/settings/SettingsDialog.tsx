import { Scroll, Text, View, signal } from "nsh";
import { Button, Dialog, Input, Tab, Tabs } from "nsh/base";
import { currentLocale, tr } from "../../i18n";
import {
  capabilitiesByEngine,
  connectionMode,
  createSshHost,
  credentials,
  deleteSshHost,
  loadUsageSummary,
  quotaStatus,
  saveCustomTheme,
  selectTheme,
  setWallpaper,
  setWallpaperModePref,
  settingsOpen,
  settingsTab,
  signOut,
  sshHosts,
  switchLocale,
  usageHistorySummary,
  type SettingsTabId,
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

// Follows AWB-隐藏清单.md: excludes im-bot, voice-input, billing, ja/ko.
const SETTINGS_TABS: readonly SettingsTabId[] = [
  "appearance",
  "providers",
  "remote-control",
  "usage",
  "language",
  "account",
];
const WALLPAPER_MODES = ["off", "static", "video"] as const;

export function SettingsDialog() {
  const tokens = () => activeTheme().tokens;
  const customDraft = signal(customThemeJson());
  const sshIdDraft = signal("");
  const sshHostDraft = signal("");
  const sshUserDraft = signal("deploy");
  const sshSecretDraft = signal("");

  const inputStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 12,
    color: tokens().textPrimary,
    placeholderColor: tokens().textTertiary,
    caretColor: tokens().accentBg,
  });

  async function handleAddSshHost(): Promise<void> {
    const id = sshIdDraft().trim();
    const host = sshHostDraft().trim();
    const user = sshUserDraft().trim() || "root";
    if (!id || !host) return;
    await createSshHost({
      id,
      host,
      port: 22,
      user,
      auth: "key",
      secret: sshSecretDraft(),
    });
    sshIdDraft.set("");
    sshHostDraft.set("");
    sshSecretDraft.set("");
  }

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
          width: 720,
          maxWidth: "94%",
          maxHeight: 600,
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

        <Tabs orientation="horizontal" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={SETTINGS_TABS} key={(tab) => tab}>
            {(tab) => (
              <Tab
                testID={`settings-tab-${tab()}`}
                selected={settingsTab() === tab()}
                onPress={() => {
                  settingsTab.set(tab());
                  if (tab() === "usage") {
                    void loadUsageSummary();
                  }
                }}
                style={{
                  paddingHorizontal: 10,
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

        <Scroll style={{ flex: 1, minHeight: 0 }}>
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
                  style={{ ...inputStyle(), minHeight: 58 }}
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

          <If when={settingsTab() === "providers"}>
            <View testID="settings-providers-panel" style={{ gap: 12 }}>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {tr("settings.providersDesc")}
              </Text>
              {(["claude-code", "codex"] as const).map((engine) => {
                const cap = () => capabilitiesByEngine()[engine];
                return (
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
                    <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
                      {engine === "claude-code" ? "Claude Code" : "Codex"}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`Default: ${cap()?.defaultModel ?? "-"} · Auth: ${cap()?.authMode ?? "server"}`}
                    </Text>
                    <View style={{ gap: 4 }}>
                      <Each of={cap()?.availableModels ?? []} key={(m) => m.id}>
                        {(m) => (
                          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                            {`• ${m().label} (${m().id})`}
                          </Text>
                        )}
                      </Each>
                    </View>
                  </View>
                );
              })}
            </View>
          </If>

          <If when={settingsTab() === "remote-control"}>
            <View testID="settings-ssh-panel" style={{ gap: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("settings.sshTitle")}
              </Text>
              <If
                when={sshHosts().length > 0}
                else={<Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("settings.sshEmpty")}</Text>}
              >
                <View style={{ gap: 6 }}>
                  <Each of={sshHosts()} key={(h) => h.id}>
                    {(h) => (
                      <View
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {`${h().id} — ${h().user}@${h().host}:${h().port} (${h().auth})`}
                        </Text>
                        <Button
                          testID={`ssh-remove-${h().id}`}
                          onPress={() => {
                            void deleteSshHost(h().id);
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: tokens().destructive,
                          }}
                        >
                          <Text style={{ fontSize: 11, color: tokens().destructive }}>删除</Text>
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>
              </If>

              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <View style={{ width: 110 }}>
                  <Input
                    testID="ssh-add-id"
                    value={sshIdDraft()}
                    placeholder="alias"
                    onChange={({ value }) => sshIdDraft.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="ssh-add-host"
                    value={sshHostDraft()}
                    placeholder="192.168.1.10"
                    onChange={({ value }) => sshHostDraft.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <View style={{ width: 90 }}>
                  <Input
                    testID="ssh-add-user"
                    value={sshUserDraft()}
                    placeholder="user"
                    onChange={({ value }) => sshUserDraft.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="ssh-add-submit"
                  onPress={() => {
                    void handleAddSshHost();
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 7,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("settings.sshAdd")}
                  </Text>
                </Button>
              </View>
            </View>
          </If>

          <If when={settingsTab() === "usage"}>
            <View testID="settings-usage-panel" style={{ gap: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("settings.usageTitle")}
              </Text>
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
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                  {quotaStatus()
                    ? `Quota: ${quotaStatus()!.used} / ${quotaStatus()!.limit ?? "Unlimited"} (exceeded: ${quotaStatus()!.exceeded})`
                    : "Quota telemetry unavailable"}
                </Text>
                <If when={usageHistorySummary()}>
                  {(hist) => (
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                      {JSON.stringify(hist())}
                    </Text>
                  )}
                </If>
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
