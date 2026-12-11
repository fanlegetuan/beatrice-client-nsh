import { Image, Text, View } from "nsh";
import { Button, Input, Select, type SelectItem } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeModelsForSession,
  activeSession,
  activeWorkspace,
  composerComposing,
  composerDraft,
  isStreaming,
  sendSoloMessage,
  setSessionEngine,
  setSessionModel,
  setSessionPermissionMode,
  stopStreaming,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { AgentEngine, PermissionMode } from "../../transport/types";

const ENGINE_ITEMS: SelectItem[] = [
  { value: "claude-code", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

/** Beatrice floating rounded ChatInput card with embedded workspace/engine/model/permission controls. */
export function BeatriceComposer(props: { variant: "home" | "chat" }) {
  const tokens = () => activeTheme().tokens;
  const maxWidth = () => (props.variant === "home" ? 780 : 860);

  const permissionItems = (): SelectItem[] => [
    { value: "default", title: tr("solo.permDefault") },
    { value: "acceptEdits", title: tr("solo.permAcceptEdits") },
    { value: "plan", title: tr("solo.permPlan") },
    { value: "auto", title: tr("solo.permAuto") },
    { value: "bypassPermissions", title: tr("solo.permBypass") },
  ];

  const modelItems = (): SelectItem[] => {
    const models = activeModelsForSession();
    if (models.length) {
      return models.map((m) => ({ value: m.id, title: m.label }));
    }
    const cur = activeSession()?.model || "claude-sonnet-4-6";
    return [{ value: cur, title: cur }];
  };

  const popupStyle = () => ({
    backgroundColor: tokens().surfaceElevated,
    borderWidth: 1,
    borderColor: tokens().borderDefault,
    borderRadius: 10,
    padding: 4,
  });

  const itemStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    fontSize: 12,
    color: tokens().textPrimary,
  });

  const engineLabel = () =>
    ENGINE_ITEMS.find((it) => it.value === (activeSession()?.engine ?? "claude-code"))?.title ??
    "Claude Code";
  const modelLabel = () =>
    modelItems().find((it) => it.value === activeSession()?.model)?.title ??
    activeSession()?.model ??
    "claude-sonnet-4-6";
  const permLabel = () =>
    permissionItems().find((it) => it.value === (activeSession()?.permissionMode ?? "default"))
      ?.title ?? tr("solo.permDefault");

  return (
    <View
      style={{
        width: "100%",
        maxWidth: maxWidth(),
        alignSelf: "center",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: tokens().chatInputBorder,
        backgroundColor: withBackdropAlpha(tokens().chatInputBg, wallpaperMode(), "f2"),
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 10,
        gap: 8,
        boxShadow: [{ x: 0, y: 4, blur: 16, color: "#00000024" }],
      }}
    >
      <If when={composerComposing()}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text testID="solo-ime-indicator" style={{ fontSize: 11, color: tokens().info }}>
            {tr("solo.imeComposing")}
          </Text>
        </View>
      </If>

      <Input
        testID="solo-composer-input"
        value={composerDraft()}
        multiline
        placeholder={tr("solo.composerPlaceholder")}
        onChange={({ value }) => composerDraft.set(value)}
        onCompositionChange={({ composing }) => composerComposing.set(composing)}
        onSubmit={({ text }) => {
          if (!composerComposing()) {
            void sendSoloMessage(text);
          }
        }}
        style={{
          minHeight: props.variant === "home" ? 76 : 44,
          backgroundColor: "transparent",
          borderWidth: 0,
          paddingHorizontal: 2,
          paddingVertical: 4,
          fontSize: 14,
          color: tokens().textPrimary,
          placeholderColor: tokens().textTertiary,
          caretColor: tokens().accentBg,
        }}
      />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <If when={activeWorkspace()}>
            {(ws) => (
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 9,
                  borderRadius: 14,
                  backgroundColor: tokens().surfaceChip,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  maxWidth: 180,
                }}
              >
                <Icon
                  name={ws().kind === "ssh" ? "server" : "folder"}
                  size={12}
                  color={tokens().textSecondary}
                />
                <Text
                  style={{ fontSize: 11, fontWeight: "500", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}
                >
                  {ws().name}
                </Text>
              </View>
            )}
          </If>

          <Select
            testID="solo-engine-select"
            items={ENGINE_ITEMS}
            value={activeSession()?.engine ?? "claude-code"}
            onChange={({ value }) => {
              if (value === "claude-code" || value === "codex") {
                setSessionEngine(value as AgentEngine);
              }
            }}
            offset={6}
            popupStyle={popupStyle()}
            itemStyle={itemStyle()}
            trigger={
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 9,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <View style={{ width: 14, height: 14, borderRadius: 7, overflow: "hidden" }}>
                  <Image
                    src={
                      (activeSession()?.engine ?? "claude-code") === "codex"
                        ? BRAND_ASSETS.codexAvatar
                        : BRAND_ASSETS.claudeAvatar
                    }
                    style={{ width: 14, height: 14, objectFit: "cover" }}
                  />
                </View>
                <Text style={{ fontSize: 11, fontWeight: "500", color: tokens().textPrimary }}>
                  {engineLabel()}
                </Text>
                <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
              </View>
            }
          />

          <Select
            testID="solo-model-select"
            items={modelItems()}
            value={activeSession()?.model ?? "claude-sonnet-4-6"}
            onChange={({ value }) => {
              if (value) setSessionModel(value);
            }}
            offset={6}
            popupStyle={popupStyle()}
            itemStyle={itemStyle()}
            trigger={
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 9,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "500", color: tokens().textPrimary }}>
                  {modelLabel()}
                </Text>
                <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
              </View>
            }
          />

          <Select
            testID="solo-permission-select"
            items={permissionItems()}
            value={activeSession()?.permissionMode ?? "default"}
            onChange={({ value }) => {
              if (
                value === "default" ||
                value === "acceptEdits" ||
                value === "plan" ||
                value === "auto" ||
                value === "bypassPermissions"
              ) {
                setSessionPermissionMode(value as PermissionMode);
              }
            }}
            offset={6}
            popupStyle={popupStyle()}
            itemStyle={itemStyle()}
            trigger={
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 9,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Icon name="shield" size={12} color={tokens().textSecondary} />
                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{permLabel()}</Text>
                <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
              </View>
            }
          />
        </View>

        <If
          when={isStreaming()}
          else={
            <Button
              testID="solo-send-btn"
              accessibilityLabel={tr("solo.send")}
              onPress={() => {
                void sendSoloMessage();
              }}
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: tokens().accentBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="arrow-up" size={16} color={tokens().accentFg} />
            </Button>
          }
        >
          <Button
            testID="solo-stop-btn"
            accessibilityLabel={tr("solo.stop")}
            onPress={() => stopStreaming()}
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: tokens().destructive,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="square" size={12} color="#ffffff" />
          </Button>
        </If>
      </View>
    </View>
  );
}
