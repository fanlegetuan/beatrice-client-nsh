import { Image, Text, View, signal } from "nsh";
import { Button, Input, Switch } from "nsh/base";
import { BRAND_ASSETS, BrandLockup } from "../../components/BrandLockup";
import { showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import { connectionMode, credentials, saveCustomTheme, selectTheme, setWallpaper, setWallpaperModePref, switchLocale } from "../../state/appStore";
import {
  composerSendKey,
  memoryEnabled,
  notificationsEnabled,
  setPersonalPref,
  streamFadeEnabled,
  userSystemPrompt,
} from "../../state/m3Store";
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

/** General, Appearance, and Personalization panels (obeys AWB-隐藏清单.md). */
export function SettingsGeneralPanel(props: { cardStyle: () => Record<string, unknown> }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View testID="settings-general-panel" style={{ gap: 14 }}>
      <View style={props.cardStyle()}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 40, height: 40, borderRadius: 20 }} />
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {credentials()?.displayName ?? credentials()?.username ?? "Operator"}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")}
            </Text>
          </View>
        </View>
      </View>

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
          {tr("settings.sendKeyLabel")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            testID="settings-sendkey-enter"
            onPress={() => setPersonalPref("composerSendKey", "enter")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: composerSendKey() === "enter" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: composerSendKey() === "enter" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>Enter 发送 / Shift+Enter 换行</Text>
          </Button>
          <Button
            testID="settings-sendkey-mod"
            onPress={() => setPersonalPref("composerSendKey", "mod+enter")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: composerSendKey() === "mod+enter" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: composerSendKey() === "mod+enter" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>Ctrl/Cmd + Enter 发送</Text>
          </Button>
        </View>
      </View>

      <View style={{ ...props.cardStyle(), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.notificationsLabel")}
          </Text>
          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
            {tr("settings.notificationsDesc")}
          </Text>
        </View>
        <Switch
          testID="settings-notifications-switch"
          checked={notificationsEnabled()}
          accessibilityLabel={tr("settings.notificationsLabel")}
          onChange={({ checked }) => setPersonalPref("notificationsEnabled", String(checked))}
          trackStyle={{
            width: 40,
            height: 22,
            borderRadius: 11,
            padding: 2,
            backgroundColor: notificationsEnabled() ? tokens().success : tokens().surfaceChip,
            justifyContent: "center",
            alignItems: notificationsEnabled() ? "flex-end" : "flex-start",
          }}
          thumbStyle={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#ffffff" }}
        />
      </View>

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
          {tr("settings.languageLabel")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            onPress={() => switchLocale("zh-CN")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: currentLocale() === "zh-CN" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: currentLocale() === "zh-CN" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>简体中文</Text>
          </Button>
          <Button
            onPress={() => switchLocale("en-US")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: currentLocale() === "en-US" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: currentLocale() === "en-US" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>English</Text>
          </Button>
        </View>
      </View>
    </View>
  );
}

export function SettingsAppearancePanel(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const customDraft = signal(customThemeJson());

  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          ...props.cardStyle(),
          alignItems: "center",
          paddingVertical: 20,
          backgroundColor: tokens().surfaceElevated,
        }}
      >
        <BrandLockup size="sm" />
      </View>

      <View style={props.cardStyle()}>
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
                  onPress={() => {
                    selectTheme(item().id);
                    showToast({ title: tr("toast.themeApplied"), description: item().name, tone: "success" });
                  }}
                  hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                  style={{
                    width: 176,
                    paddingHorizontal: 10,
                    paddingVertical: 9,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: selected() ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: selected() ? tokens().accentSoft : tokens().surfaceElevated,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: item().tokens.surface, borderWidth: 1, borderColor: item().tokens.borderDefault }} />
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: item().tokens.sidebarBg, borderWidth: 1, borderColor: item().tokens.borderDefault }} />
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: item().tokens.accentBg, borderWidth: 1, borderColor: item().tokens.borderDefault }} />
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: selected() ? "600" : "500", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {item().name}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </View>

      <View style={props.cardStyle()}>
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
                  borderColor: wallpaperMode() === mode() ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor: wallpaperMode() === mode() ? tokens().accentSoft : tokens().surfaceElevated,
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
                onPress={() => setWallpaper(wp().id, wallpaperMode() === "off" ? "static" : undefined)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: wallpaperId() === wp().id ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor: wallpaperId() === wp().id ? tokens().accentSoft : tokens().surfaceElevated,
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

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
          {tr("settings.customThemeLabel")}
        </Text>
        <Input
          testID="settings-custom-theme-input"
          multiline
          value={customDraft()}
          placeholder={'{"accentBg":"#d97706"}'}
          onChange={({ value }) => customDraft.set(value)}
          style={{ ...props.inputStyle(), minHeight: 62 }}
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
              if (saveCustomTheme(customDraft())) {
                showToast({ title: tr("toast.themeApplied"), tone: "success" });
              }
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("settings.applyCustomTheme")}
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}

export function SettingsPersonalizationPanel(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View testID="settings-personalization-panel" style={{ gap: 14 }}>
      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
          {tr("settings.userPromptLabel")}
        </Text>
        <Input
          testID="settings-user-prompt-input"
          multiline
          value={userSystemPrompt()}
          placeholder="例如：回复使用简洁中文工程术语，修改前先运行核心单测。"
          onChange={({ value }) => setPersonalPref("userPrompt", value)}
          style={{ ...props.inputStyle(), minHeight: 74 }}
        />
      </View>

      <View style={{ ...props.cardStyle(), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.memoryLabel")}
          </Text>
          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
            {tr("settings.memoryDesc")}
          </Text>
        </View>
        <Switch
          testID="settings-memory-switch"
          checked={memoryEnabled()}
          accessibilityLabel={tr("settings.memoryLabel")}
          onChange={({ checked }) => setPersonalPref("memoryEnabled", String(checked))}
          trackStyle={{
            width: 40,
            height: 22,
            borderRadius: 11,
            padding: 2,
            backgroundColor: memoryEnabled() ? tokens().success : tokens().surfaceChip,
            justifyContent: "center",
            alignItems: memoryEnabled() ? "flex-end" : "flex-start",
          }}
          thumbStyle={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#ffffff" }}
        />
      </View>

      <View style={{ ...props.cardStyle(), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.streamFadeLabel")}
          </Text>
          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
            {tr("settings.streamFadeDesc")}
          </Text>
        </View>
        <Switch
          testID="settings-streamfade-switch"
          checked={streamFadeEnabled()}
          accessibilityLabel={tr("settings.streamFadeLabel")}
          onChange={({ checked }) => setPersonalPref("streamFadeEnabled", String(checked))}
          trackStyle={{
            width: 40,
            height: 22,
            borderRadius: 11,
            padding: 2,
            backgroundColor: streamFadeEnabled() ? tokens().success : tokens().surfaceChip,
            justifyContent: "center",
            alignItems: streamFadeEnabled() ? "flex-end" : "flex-start",
          }}
          thumbStyle={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#ffffff" }}
        />
      </View>
    </View>
  );
}
