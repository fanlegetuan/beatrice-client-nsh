import { Image, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { BRAND_ASSETS, BrandLockup } from "../../components/BrandLockup";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import {
  activeSession,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  saveCustomTheme,
  selectTheme,
  setWallpaper,
  setWallpaperModePref,
  switchLocale,
  sweepIdleSoloSessionsAction,
} from "../../state/appStore";
import { AppearanceFontsSection } from "./AppearanceFontsSection";
import { CompactionSection } from "./CompactionSection";
import { LayoutResetControl } from "./LayoutResetControl";
import { LinkOpenSection } from "./LinkOpenSection";
import { NotificationSection } from "./NotificationSection";
import { QuotaRetrySection } from "./QuotaRetrySection";
import { SoloTaskPreferencesSection } from "./SoloTaskPreferencesSection";
import { TipsSection } from "./TipsSection";
import { WindowBehaviorSection } from "./WindowBehaviorSection";
import {
  composerSendKey,
  memoryEnabled,
  setPersonalPref,
  streamFadeEnabled,
  userSystemPrompt,
} from "../../state/m3Store";
import {
  chatDensity,
  highlightedSettingsSection,
  memoryRecords,
  resetMemoryAction,
  saveMemoryEntryAction,
  setChatDensityPref,
  teamSoloAttached,
  toggleTeamSoloAttachAction,
} from "../../state/settingsWaveDStore";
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
  const highlightBorder = (id: string) =>
    highlightedSettingsSection() === id ? { borderColor: tokens().accentBg } : {};

  return (
    <View testID="settings-general-panel" style={{ gap: 14 }}>
      <View style={props.cardStyle()}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 40, height: 40, borderRadius: 20 }} />
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {credentials()?.displayName ?? credentials()?.username ?? "Operator"}
            </Text>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
              {connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ ...props.cardStyle(), ...highlightBorder("send-key") }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("settings.sendKey.enter")}</Text>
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
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("settings.sendKey.modEnter")}</Text>
          </Button>
        </View>
      </View>

      <NotificationSection highlighted={highlightedSettingsSection() === "notifications"} />

      <WindowBehaviorSection highlighted={highlightedSettingsSection() === "window-behavior"} />

      <QuotaRetrySection mode="solo" highlighted={highlightedSettingsSection() === "quota-retry"} />

      <SoloTaskPreferencesSection
        highlighted={highlightedSettingsSection() === "solo-tasks"}
        onIdleArchiveDaysChanged={() => {
          sweepIdleSoloSessionsAction();
        }}
      />

      <View
        testID="settings-team-solo-card"
        style={{
          ...props.cardStyle(),
          ...highlightBorder("team-solo"),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.teamSoloLabel")}
          </Text>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.teamSoloDesc")}
          </Text>
        </View>
        <AppSwitch
          testID="settings-team-solo-switch"
          checked={teamSoloAttached()}
          accessibilityLabel={tr("settings.teamSoloLabel")}
          onChange={(checked) => {
            const sess = activeSession();
            if (connectionMode() === "real" && !sess?.serverSessionId) {
              showToast({
                title: tr("settings.teamSoloNeedSession"),
                tone: "error",
              });
              return;
            }
            const sid = sess?.serverSessionId ?? sess?.id ?? "sess-demo-1";
            void toggleTeamSoloAttachAction({
              mode: connectionMode(),
              creds: credentials(),
              sessionId: sid,
              nextAttached: checked,
              refreshToken: refreshCurrentCredentials,
            }).then((attached) => {
              showToast({
                title: attached ? tr("settings.teamSoloAttached") : tr("settings.teamSoloDetached"),
                tone: "info",
              });
            });
          }}
        />
      </View>

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>简体中文</Text>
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
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>English</Text>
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
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
                    showToast({ id: "theme-applied", title: tr("toast.themeApplied"), description: item().name, tone: "success" });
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
                  <Text style={{ fontSize: 13, fontWeight: selected() ? "600" : "500", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {item().name}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </View>

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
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
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                  {currentLocale() === "zh-CN" ? wp().labelZh : wp().labelEn}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </View>

      <View style={props.cardStyle()}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
            <Text style={{ fontSize: 12, color: tokens().destructive }}>
              {`${tr("settings.customThemeError")}: ${err()}`}
            </Text>
          )}
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
          <Button
            testID="settings-apply-custom-theme"
            onPress={() => {
              if (saveCustomTheme(customDraft())) {
                showToast({ id: "theme-applied", title: tr("toast.themeApplied"), tone: "success" });
              }
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
              {tr("settings.applyCustomTheme")}
            </Text>
          </Button>
        </View>
      </View>

      <AppearanceFontsSection highlighted={highlightedSettingsSection() === "fonts"} />

      <LayoutResetControl highlighted={highlightedSettingsSection() === "layout-reset"} />
    </View>
  );
}

export function SettingsPersonalizationPanel(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const memTitleDraft = signal("");
  const memBodyDraft = signal("");
  const highlightBorder = (id: string) =>
    highlightedSettingsSection() === id ? { borderColor: tokens().accentBg } : {};

  async function handleSaveMemory(): Promise<void> {
    if (!memTitleDraft().trim() || !memBodyDraft().trim()) return;
    await saveMemoryEntryAction({
      mode: connectionMode(),
      creds: credentials(),
      title: memTitleDraft(),
      body: memBodyDraft(),
      refreshToken: refreshCurrentCredentials,
    });
    memTitleDraft.set("");
    memBodyDraft.set("");
    showToast({ title: tr("settings.memorySaved"), tone: "success" });
  }

  async function handleResetMemory(): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("settings.memoryResetTitle"),
      description: tr("settings.memoryResetDesc"),
      destructive: true,
    });
    if (!ok) return;
    await resetMemoryAction({
      mode: connectionMode(),
      creds: credentials(),
      refreshToken: refreshCurrentCredentials,
    });
    showToast({ title: tr("settings.memoryResetDone"), tone: "warning" });
  }

  return (
    <View testID="settings-personalization-panel" style={{ gap: 14 }}>
      <View style={{ ...props.cardStyle(), ...highlightBorder("system-prompt") }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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

      <View style={{ ...props.cardStyle(), ...highlightBorder("chat-density") }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
          {tr("settings.densityLabel")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            testID="settings-density-comfortable"
            onPress={() => setChatDensityPref("comfortable")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: chatDensity() === "comfortable" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: chatDensity() === "comfortable" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
              {tr("settings.densityComfortable")}
            </Text>
          </Button>
          <Button
            testID="settings-density-compact"
            onPress={() => setChatDensityPref("compact")}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: chatDensity() === "compact" ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: chatDensity() === "compact" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
              {tr("settings.densityCompact")}
            </Text>
          </Button>
        </View>
      </View>

      <View style={{ ...props.cardStyle(), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.memoryLabel")}
          </Text>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.memoryDesc")}
          </Text>
        </View>
        <AppSwitch
          testID="settings-memory-switch"
          checked={memoryEnabled()}
          accessibilityLabel={tr("settings.memoryLabel")}
          onChange={(checked) => setPersonalPref("memoryEnabled", String(checked))}
        />
      </View>

      <View testID="settings-memory-rpc-card" style={{ ...props.cardStyle(), ...highlightBorder("memory-rpc"), gap: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {`${tr("settings.memoryRecordsTitle")} (${memoryRecords().length})`}
          </Text>
          <Button
            testID="settings-memory-reset-btn"
            onPress={() => {
              void handleResetMemory();
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().destructive,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("settings.memoryResetBtn")}</Text>
          </Button>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <View style={{ width: 150 }}>
            <Input
              testID="settings-memory-title"
              value={memTitleDraft()}
              placeholder={tr("settings.memoryTitlePlaceholder")}
              onChange={({ value }) => memTitleDraft.set(value)}
              style={props.inputStyle()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              testID="settings-memory-body"
              value={memBodyDraft()}
              placeholder={tr("settings.memoryBodyPlaceholder")}
              onChange={({ value }) => memBodyDraft.set(value)}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="settings-memory-save-btn"
            onPress={() => {
              void handleSaveMemory();
            }}
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("settings.memorySaveBtn")}
            </Text>
          </Button>
        </View>
        <Each of={memoryRecords()} key={(m) => `${m.scope}-${m.filename}`}>
          {(rec) => (
            <View
              style={{
                padding: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceElevated,
                gap: 2,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {`${rec().title} · ${rec().scope}`}
              </Text>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{rec().body}</Text>
            </View>
          )}
        </Each>
      </View>

      <View style={{ ...props.cardStyle(), ...highlightBorder("stream-fade"), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.streamFadeLabel")}
          </Text>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.streamFadeDesc")}
          </Text>
        </View>
        <AppSwitch
          testID="settings-streamfade-switch"
          checked={streamFadeEnabled()}
          accessibilityLabel={tr("settings.streamFadeLabel")}
          onChange={(checked) => setPersonalPref("streamFadeEnabled", String(checked))}
        />
      </View>

      <CompactionSection highlighted={highlightedSettingsSection() === "compaction"} />

      <LinkOpenSection highlighted={highlightedSettingsSection() === "link-open"} />

      <TipsSection
        highlighted={highlightedSettingsSection() === "tips"}
        highlightNavRail={highlightedSettingsSection() === "message-nav-rail"}
      />
    </View>
  );
}
