import { Image, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { BRAND_ASSETS, BrandLockup } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { currentLocale, tr } from "../../i18n";
import {
  capabilitiesByEngine,
  connectionMode,
  createSshHost,
  credentials,
  deleteSshHost,
  quotaStatus,
  saveCustomTheme,
  selectTheme,
  setWallpaper,
  setWallpaperModePref,
  settingsTab,
  signOut,
  sshHosts,
  switchLocale,
  usageHistorySummary,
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

const WALLPAPER_MODES = ["off", "static", "video"] as const;

/** Categorized settings panels rendered on the right column of SettingsView. */
export function SettingsPanels() {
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

  const cardStyle = () => ({
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 12,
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
    <View style={{ width: "100%", maxWidth: 820, gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 20, fontWeight: "600", color: tokens().textPrimary }}>
          {tr(`settings.tab.${settingsTab()}`)}
        </Text>
        <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
          {tr(`settings.subtitle.${settingsTab()}`)}
        </Text>
      </View>

      <If when={settingsTab() === "appearance"}>
        <View style={{ gap: 16 }}>
          <View
            style={{
              ...cardStyle(),
              alignItems: "center",
              paddingVertical: 20,
              backgroundColor: tokens().surfaceElevated,
            }}
          >
            <BrandLockup size="sm" />
          </View>

          <View style={cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.themeLabel")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Each of={BUILTIN_THEMES} key={(item) => item.id}>
                {(item) => {
                  const selected = () => themeId() === item().id;
                  return (
                    <Button
                      testID={`theme-option-${item().id}`}
                      onPress={() => selectTheme(item().id)}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{
                        width: 176,
                        paddingHorizontal: 10,
                        paddingVertical: 9,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: selected() ? tokens().accentBg : tokens().borderSubtle,
                        backgroundColor: selected()
                          ? tokens().accentSoft
                          : tokens().surfaceElevated,
                        gap: 6,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: item().tokens.surface,
                            borderWidth: 1,
                            borderColor: item().tokens.borderDefault,
                          }}
                        />
                        <View
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: item().tokens.sidebarBg,
                            borderWidth: 1,
                            borderColor: item().tokens.borderDefault,
                          }}
                        />
                        <View
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: item().tokens.accentBg,
                            borderWidth: 1,
                            borderColor: item().tokens.borderDefault,
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: selected() ? "600" : "500",
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item().name}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </View>

          <View style={cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.wallpaperLabel")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Each of={WALLPAPER_MODES} key={(mode) => mode}>
                {(mode) => (
                  <Button
                    testID={`wallpaper-mode-${mode()}`}
                    onPress={() => setWallpaperModePref(mode())}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor:
                        wallpaperMode() === mode() ? tokens().accentBg : tokens().borderSubtle,
                      backgroundColor:
                        wallpaperMode() === mode() ? tokens().accentSoft : tokens().surfaceElevated,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {tr(`settings.wallpaperMode.${mode()}`)}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Each of={WALLPAPERS} key={(wp) => wp.id}>
                {(wp) => (
                  <Button
                    testID={`wallpaper-pick-${wp().id}`}
                    onPress={() =>
                      setWallpaper(wp().id, wallpaperMode() === "off" ? "static" : undefined)
                    }
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor:
                        wallpaperId() === wp().id ? tokens().accentBg : tokens().borderSubtle,
                      backgroundColor:
                        wallpaperId() === wp().id ? tokens().accentSoft : tokens().surfaceElevated,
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

          <View style={cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.customThemeLabel")}
            </Text>
            <Input
              testID="settings-custom-theme-input"
              multiline
              value={customDraft()}
              placeholder={'{"accentBg":"#d97706"}'}
              onChange={({ value }) => customDraft.set(value)}
              style={{ ...inputStyle(), minHeight: 62 }}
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
                onPress={() => saveCustomTheme(customDraft())}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 8,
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
        <View testID="settings-providers-panel" style={{ gap: 14 }}>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.providersDesc")}
          </Text>
          {(["claude-code", "codex"] as const).map((engine) => {
            const cap = () => capabilitiesByEngine()[engine];
            return (
              <View style={cardStyle()}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, overflow: "hidden" }}>
                      <Image
                        src={engine === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.claudeAvatar}
                        style={{ width: 22, height: 22, objectFit: "cover" }}
                      />
                    </View>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {engine === "claude-code" ? "Claude Code" : "Codex"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                    {`Default: ${cap()?.defaultModel ?? "-"}  |  Auth: ${cap()?.authMode ?? "server"}`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={cap()?.availableModels ?? []} key={(m) => m.id}>
                    {(m) => (
                      <View
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceElevated,
                        }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {`${m().label} (${m().id})`}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </View>
            );
          })}
        </View>
      </If>

      <If when={settingsTab() === "remote-control"}>
        <View testID="settings-ssh-panel" style={cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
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
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Icon name="server" size={14} color={tokens().textSecondary} />
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                        {`${h().id} — ${h().user}@${h().host}:${h().port} (${h().auth})`}
                      </Text>
                    </View>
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
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 8,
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
        <View testID="settings-usage-panel" style={cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.usageTitle")}
          </Text>
          <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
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
      </If>

      <If when={settingsTab() === "language"}>
        <View style={cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.languageLabel")}
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              testID="locale-zh-btn"
              onPress={() => switchLocale("zh-CN")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 9,
                borderWidth: 1,
                borderColor:
                  currentLocale() === "zh-CN" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor:
                  currentLocale() === "zh-CN" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>
                简体中文
              </Text>
            </Button>
            <Button
              testID="locale-en-btn"
              onPress={() => switchLocale("en-US")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 9,
                borderWidth: 1,
                borderColor:
                  currentLocale() === "en-US" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor:
                  currentLocale() === "en-US" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>
                English
              </Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={settingsTab() === "account"}>
        <View style={cardStyle()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: tokens().borderDefault,
              }}
            >
              <Image
                src={BRAND_ASSETS.accountAvatar}
                style={{ width: 44, height: 44, objectFit: "cover" }}
              />
            </View>
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: tokens().textPrimary }}>
                {credentials()?.displayName ?? credentials()?.username ?? "-"}
              </Text>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")}
              </Text>
            </View>
          </View>

          <View style={{ gap: 6, paddingTop: 4 }}>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {`${tr("settings.accountCp")}: ${credentials()?.controlPlaneUrl ?? "-"}`}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {`${tr("settings.accountNode")}: ${credentials()?.nodeUrl ?? "-"}`}
            </Text>
          </View>

          <View style={{ flexDirection: "row", paddingTop: 4 }}>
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
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Icon name="log-out" size={14} color="#ffffff" />
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                {tr("settings.logout")}
              </Text>
            </Button>
          </View>
        </View>
      </If>
    </View>
  );
}
