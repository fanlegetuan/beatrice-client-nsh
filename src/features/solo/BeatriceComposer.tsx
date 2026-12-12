import { Image, Text, View } from "nsh";
import { Button, Input, Select, type SelectItem } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeModelsForSession,
  activeSession,
  activeWorkspace,
  attachFilesToComposer,
  composerComposing,
  composerDraft,
  isStreaming,
  sendSoloMessage,
  setSessionEffort,
  setSessionEngine,
  setSessionModel,
  setSessionPermissionMode,
  stopStreaming,
  streamingTokenCount,
  streamingTokensPerSec,
  toggleSessionFastMode,
} from "../../state/appStore";
import {
  composerAttachments,
  composerMentionOpen,
  composerSendKey,
  composerSlashOpen,
  worktreeBranch,
  worktreeBranchesList,
  worktreeEligibilityHint,
  worktreeEligible,
  worktreeEnabled,
} from "../../state/m3Store";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { AgentEngine, PermissionMode } from "../../transport/types";
import { ComposerPalettes } from "./ComposerPalettes";
import { themeShadow } from "../../theme/elevation";

const ENGINE_ITEMS: SelectItem[] = [
  { value: "claude-code", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

const EFFORT_ITEMS: SelectItem[] = [
  { value: "low", title: "Low" },
  { value: "medium", title: "Medium" },
  { value: "high", title: "High" },
];

/** Beatrice floating rounded ChatInput card with attachments, slash/@, worktree chip, and model/permission pills. */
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

  const branchItems = (): SelectItem[] =>
    worktreeBranchesList().map((b) => ({ value: b, title: b }));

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
    fontSize: 13,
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

  function handleDraftChange(value: string): void {
    composerDraft.set(value);
    const trimmed = value.trimStart();
    composerSlashOpen.set(trimmed.startsWith("/") && !trimmed.includes(" "));
    composerMentionOpen.set(/(?:^|\s)@[^\s@]*$/.test(value));
  }

  return (
    <View
      style={{
        width: "100%",
        maxWidth: maxWidth(),
        alignSelf: "center",
        gap: 8,
      }}
    >
      <ComposerPalettes />

      <View
        style={{
          borderRadius: 16,
          borderWidth: 1,
          borderColor: tokens().chatInputBorder,
          backgroundColor: withBackdropAlpha(tokens().chatInputBg, wallpaperMode(), "f2"),
          paddingHorizontal: 14,
          paddingTop: 12,
          paddingBottom: 10,
          gap: 8,
          boxShadow: themeShadow("softPanel"),
        }}
      >
        <If when={composerAttachments().length > 0}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Each of={composerAttachments()} key={(a) => a.id}>
              {(att) => (
                <View
                  testID={`composer-att-${att().id}`}
                  style={{
                    height: 26,
                    paddingHorizontal: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Icon name="file-code" size={12} color={tokens().textSecondary} />
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{att().name}</Text>
                  <Button
                    onPress={() =>
                      composerAttachments.update((list) => list.filter((x) => x.id !== att().id))
                    }
                    style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}
                  >
                    <Icon name="x" size={11} color={tokens().textTertiary} />
                  </Button>
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={composerComposing()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text testID="solo-ime-indicator" style={{ fontSize: 12, color: tokens().info }}>
              {tr("solo.imeComposing")}
            </Text>
          </View>
        </If>

        <Input
          testID="solo-composer-input"
          value={composerDraft()}
          multiline
          placeholder={tr("solo.composerPlaceholder")}
          onChange={({ value }) => handleDraftChange(value)}
          onCompositionChange={({ composing }) => composerComposing.set(composing)}
          onSubmit={({ text }) => {
            if (!composerComposing() && composerSendKey() === "enter") {
              composerSlashOpen.set(false);
              composerMentionOpen.set(false);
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
            <Button
              testID="composer-attach-btn"
              tooltip={beatriceTooltip(tr("tooltip.attachFiles"), undefined, "top")}
              onPress={() => {
                void attachFilesToComposer();
              }}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="paperclip" size={13} color={tokens().textSecondary} />
            </Button>

            <Button
              testID="composer-slash-btn"
              tooltip={beatriceTooltip(tr("tooltip.slashCommands"), undefined, "top")}
              onPress={() => {
                composerMentionOpen.set(false);
                composerSlashOpen.set(!composerSlashOpen());
              }}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: composerSlashOpen() ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: composerSlashOpen() ? tokens().accentSoft : tokens().surfaceCard,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="command" size={12} color={tokens().textSecondary} />
            </Button>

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
                    maxWidth: 160,
                  }}
                >
                  <Icon
                    name={ws().kind === "ssh" ? "server" : "folder"}
                    size={12}
                    color={tokens().textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "500",
                      color: tokens().textPrimary,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ws().name}
                  </Text>
                </View>
              )}
            </If>

            <If
              when={worktreeEligible()}
              else={
                <If when={Boolean(worktreeEligibilityHint())}>
                  <View
                    testID="composer-worktree-disabled"
                    style={{
                      height: 28,
                      paddingHorizontal: 8,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="git-branch" size={11} color={tokens().textTertiary} />
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {worktreeEligibilityHint()}
                    </Text>
                  </View>
                </If>
              }
            >
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 6,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: worktreeEnabled() ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor: worktreeEnabled() ? tokens().accentSoft : tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Select
                  items={branchItems()}
                  value={worktreeBranch()}
                  onChange={({ value }) => {
                    if (value) worktreeBranch.set(value);
                  }}
                  offset={6}
                  popupStyle={popupStyle()}
                  itemStyle={itemStyle()}
                  trigger={
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4 }}>
                      <Icon name="git-branch" size={11} color={tokens().textSecondary} />
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{worktreeBranch()}</Text>
                    </View>
                  }
                />
                <View style={{ width: 1, height: 14, backgroundColor: tokens().borderSubtle }} />
                <Button
                  testID="composer-worktree-toggle"
                  onPress={() => worktreeEnabled.set(!worktreeEnabled())}
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10 }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: worktreeEnabled() ? "600" : "400",
                      color: worktreeEnabled() ? tokens().accentBg : tokens().textSecondary,
                    }}
                  >
                    {worktreeEnabled() ? "☑ worktree" : "☐ worktree"}
                  </Text>
                </Button>
              </View>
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
                  <View style={{ width: 14, height: 14, borderRadius: 8, overflow: "hidden" }}>
                    <Image
                      src={
                        (activeSession()?.engine ?? "claude-code") === "codex"
                          ? BRAND_ASSETS.codexAvatar
                          : BRAND_ASSETS.claudeAvatar
                      }
                      style={{ width: 14, height: 14, objectFit: "cover" }}
                    />
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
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
                  <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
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
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{permLabel()}</Text>
                  <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
                </View>
              }
            />

            <Select
              testID="composer-effort-select"
              items={EFFORT_ITEMS}
              value={activeSession()?.effort ?? "medium"}
              onChange={({ value }) => {
                if (value) setSessionEffort(value);
              }}
              offset={6}
              popupStyle={popupStyle()}
              itemStyle={itemStyle()}
              trigger={
                <View
                  style={{
                    height: 28,
                    paddingHorizontal: 8,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {`推理:${activeSession()?.effort ?? "medium"}`}
                  </Text>
                </View>
              }
            />

            <If when={(activeSession()?.engine ?? "claude-code") === "claude-code"}>
              <Button
                testID="composer-fast-toggle"
                onPress={() => toggleSessionFastMode()}
                style={{
                  height: 28,
                  paddingHorizontal: 8,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: activeSession()?.fastMode ? tokens().warning : tokens().borderSubtle,
                  backgroundColor: activeSession()?.fastMode ? tokens().accentSoft : tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Icon
                  name="zap"
                  size={11}
                  color={activeSession()?.fastMode ? tokens().warning : tokens().textTertiary}
                />
                <Text
                  style={{
                    fontSize: 12,
                    color: activeSession()?.fastMode ? tokens().warning : tokens().textSecondary,
                  }}
                >
                  Fast
                </Text>
              </Button>
            </If>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <If when={isStreaming() || streamingTokenCount() > 0}>
              <View
                testID="solo-running-token-pill"
                style={{
                  height: 24,
                  paddingHorizontal: 8,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: isStreaming() ? tokens().info : tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Icon name="gauge" size={11} color={isStreaming() ? tokens().info : tokens().textTertiary} />
                <Text style={{ fontSize: 11, fontWeight: "600", color: isStreaming() ? tokens().info : tokens().textSecondary }}>
                  {isStreaming()
                    ? `${streamingTokenCount()} tok · ${streamingTokensPerSec()} t/s`
                    : `${streamingTokenCount()} tok`}
                </Text>
              </View>
            </If>

            <If when={isStreaming() && composerDraft().trim().length > 0}>
              <Button
                testID="solo-queue-send-btn"
                onPress={() => {
                  composerSlashOpen.set(false);
                  composerMentionOpen.set(false);
                  void sendSoloMessage();
                }}
                style={{
                  height: 30,
                  paddingHorizontal: 10,
                  borderRadius: 15,
                  backgroundColor: themeColor("send-btn-bg", tokens().accentBg),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Icon name="arrow-up" size={13} color={themeColor("send-btn-icon", tokens().accentFg)} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: themeColor("send-btn-icon", tokens().accentFg) }}>
                  {tr("solo.queue.sendBtn")}
                </Text>
              </Button>
            </If>

            <If
              when={isStreaming()}
              else={
                <Button
                  testID="solo-send-btn"
                  tooltip={beatriceTooltip(tr("solo.send"), undefined, "top")}
                  accessibilityLabel={tr("solo.send")}
                  onPress={() => {
                    composerSlashOpen.set(false);
                    composerMentionOpen.set(false);
                    void sendSoloMessage();
                  }}
                  hoverStyle={{ backgroundColor: themeColor("send-btn-hover-bg", tokens().accentHover) }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    // Upstream SendButton: `opacity-40` while there is nothing to send.
                    opacity: composerDraft().trim().length > 0 || composerAttachments().length > 0 ? 1 : 0.4,
                    backgroundColor: themeColor("send-btn-bg", tokens().accentBg),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="arrow-up" size={16} color={themeColor("send-btn-icon", tokens().accentFg)} />
                </Button>
              }
            >
              <Button
                testID="solo-stop-btn"
                tooltip={beatriceTooltip(tr("solo.stop"), undefined, "top")}
                accessibilityLabel={tr("solo.stop")}
                onPress={() => stopStreaming()}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: themeColor("send-btn-bg", tokens().accentBg),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {/* Upstream SendButton stop glyph: 10px square, 1.5px radius, send-btn-icon. */}
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 1.5,
                    backgroundColor: themeColor("send-btn-icon", tokens().accentFg),
                  }}
                />
              </Button>
            </If>
          </View>
        </View>
      </View>
    </View>
  );
}
