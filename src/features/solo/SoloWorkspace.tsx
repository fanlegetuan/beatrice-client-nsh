import { Image, Scroll, Text, View, signal } from "nsh";
import { Button, Input, Select, TextView, type SelectItem } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeModelsForSession,
  activeSession,
  activeSessionId,
  activeWorkspace,
  activeWorkspaceId,
  composerComposing,
  composerDraft,
  createSoloSession,
  createWorkspace,
  isStreaming,
  leftSidebarCollapsed,
  resolveApproval,
  selectWorkspace,
  sendSoloMessage,
  setSessionEngine,
  setSessionModel,
  setSessionPermissionMode,
  stopStreaming,
  togglePinSession,
  toggleThinking,
  toggleToolCall,
  workspaceSessions,
  workspaces,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { AgentEngine, PermissionMode } from "../../transport/types";

const ENGINE_ITEMS: SelectItem[] = [
  { value: "claude-code", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

export function SoloWorkspace() {
  const tokens = () => activeTheme().tokens;
  const newWsDraft = signal("");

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
    borderRadius: 8,
    padding: 4,
  });

  const itemStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    fontSize: 12,
    color: tokens().textPrimary,
  });

  function renderSelectTrigger(label: string) {
    return (
      <View
        style={{
          height: 30,
          paddingHorizontal: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceCard,
        }}
      >
        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{label}</Text>
        <Text style={{ fontSize: 10, color: tokens().textTertiary }}>▾</Text>
      </View>
    );
  }

  function renderMermaidCustom(code: string) {
    try {
      const uri = Mermaid.renderDataUri(code);
      return (
        <View
          testID="mermaid-diagram-card"
          style={{
            padding: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("solo.mermaidTitle")}
          </Text>
          <Image src={uri} style={{ width: "100%", height: 200, objectFit: "contain" }} />
        </View>
      );
    } catch {
      return (
        <View style={{ padding: 8, borderRadius: 6, backgroundColor: tokens().surfaceCard }}>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>Mermaid diagram…</Text>
        </View>
      );
    }
  }

  async function handleCreateWorkspace(): Promise<void> {
    const name = newWsDraft().trim();
    if (!name) return;
    newWsDraft.set("");
    await createWorkspace(name);
  }

  return (
    <View testID="solo-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      <If when={!leftSidebarCollapsed()}>
        <View
          testID="solo-left-sidebar"
          style={{
            width: 260,
            minHeight: 0,
            borderRightWidth: 1,
            borderColor: tokens().sidebarBorder,
            backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "e0"),
            padding: 12,
            gap: 14,
          }}
        >
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary }}>
              {tr("solo.workspaces")}
            </Text>
            <Each of={workspaces()} key={(ws) => ws.id}>
              {(ws) => (
                <Button
                  testID={`solo-ws-${ws().id}`}
                  onPress={() => selectWorkspace(ws().id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 7,
                    backgroundColor:
                      activeWorkspaceId() === ws().id ? tokens().sidebarItemActive : tokens().surfaceCard,
                    alignItems: "flex-start",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: activeWorkspaceId() === ws().id ? "600" : "400",
                      color:
                        activeWorkspaceId() === ws().id
                          ? tokens().sidebarItemActiveFg
                          : tokens().textPrimary,
                    }}
                  >
                    {ws().name}
                  </Text>
                </Button>
              )}
            </Each>

            <View style={{ flexDirection: "row", gap: 4, alignItems: "center", marginTop: 2 }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="solo-new-ws-input"
                  value={newWsDraft()}
                  placeholder={tr("solo.createWsPlaceholder")}
                  onChange={({ value }) => newWsDraft.set(value)}
                  onSubmit={() => {
                    void handleCreateWorkspace();
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 11,
                    color: tokens().textPrimary,
                    placeholderColor: tokens().textTertiary,
                  }}
                />
              </View>
              <Button
                testID="solo-new-ws-btn"
                onPress={() => {
                  void handleCreateWorkspace();
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>+</Text>
              </Button>
            </View>
          </View>

          <View style={{ flex: 1, minHeight: 0, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary }}>
                {tr("solo.sessions")}
              </Text>
              <Button
                testID="solo-new-session-btn"
                onPress={() => createSoloSession()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().accentSoft,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                  {tr("solo.newSession")}
                </Text>
              </Button>
            </View>

            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ gap: 4 }}>
                <Each of={workspaceSessions()} key={(sess) => sess.id}>
                  {(sess) => (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        borderRadius: 7,
                        backgroundColor:
                          activeSession()?.id === sess().id ? tokens().sidebarItemActive : "transparent",
                        paddingRight: 4,
                      }}
                    >
                      <Button
                        testID={`solo-session-${sess().id}`}
                        onPress={() => activeSessionId.set(sess().id)}
                        style={{
                          flex: 1,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 7,
                          alignItems: "flex-start",
                        }}
                      >
                        <View style={{ gap: 2 }}>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: activeSession()?.id === sess().id ? "600" : "400",
                              color:
                                activeSession()?.id === sess().id
                                  ? tokens().sidebarItemActiveFg
                                  : tokens().textPrimary,
                            }}
                          >
                            {sess().pinned ? `[★] ${sess().title}` : sess().title}
                          </Text>
                          <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                            {`${sess().engine} · ${sess().model}`}
                          </Text>
                        </View>
                      </Button>
                      <Button
                        testID={`solo-pin-${sess().id}`}
                        onPress={() => togglePinSession(sess().id)}
                        style={{ paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5 }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            color: sess().pinned ? tokens().warning : tokens().textTertiary,
                          }}
                        >
                          {sess().pinned ? "★" : "☆"}
                        </Text>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        </View>
      </If>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderColor: tokens().borderSubtle,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
          }}
        >
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {activeSession()?.title ?? tr("app.mode.solo")}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
              {activeWorkspace()?.rootUri ?? ""}
            </Text>
          </View>

          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Select
              testID="solo-engine-select"
              items={ENGINE_ITEMS}
              value={activeSession()?.engine ?? "claude-code"}
              onChange={({ value }) => {
                if (value === "claude-code" || value === "codex") {
                  setSessionEngine(value as AgentEngine);
                }
              }}
              offset={4}
              popupStyle={popupStyle()}
              itemStyle={itemStyle()}
              trigger={renderSelectTrigger(
                ENGINE_ITEMS.find((it) => it.value === (activeSession()?.engine ?? "claude-code"))?.title ??
                  "Claude Code",
              )}
            />
            <Select
              testID="solo-model-select"
              items={modelItems()}
              value={activeSession()?.model ?? "claude-sonnet-4-6"}
              onChange={({ value }) => {
                if (value) setSessionModel(value);
              }}
              offset={4}
              popupStyle={popupStyle()}
              itemStyle={itemStyle()}
              trigger={renderSelectTrigger(
                modelItems().find((it) => it.value === activeSession()?.model)?.title ??
                  activeSession()?.model ??
                  "claude-sonnet-4-6",
              )}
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
              offset={4}
              popupStyle={popupStyle()}
              itemStyle={itemStyle()}
              trigger={renderSelectTrigger(
                permissionItems().find((it) => it.value === (activeSession()?.permissionMode ?? "default"))
                  ?.title ?? tr("solo.permDefault"),
              )}
            />
          </View>
        </View>

        <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
          <View style={{ gap: 14, maxWidth: 880 }}>
            <Each of={activeMessages()} key={(msg) => msg.id}>
              {(msg) => (
                <View
                  testID={`solo-msg-${msg().role}`}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor:
                      msg().role === "user" ? tokens().borderDefault : tokens().borderSubtle,
                    backgroundColor:
                      msg().role === "user"
                        ? withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb")
                        : withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                    gap: 10,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary }}>
                      {msg().role === "user" ? "Operator" : "Beatrice"}
                    </Text>
                    <If when={Boolean(msg().streaming)}>
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                        {tr("solo.streaming")}
                      </Text>
                    </If>
                  </View>

                  <If when={msg().thinking}>
                    {(think) => (
                      <View
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          gap: 6,
                        }}
                      >
                        <Button
                          testID={`thinking-toggle-${msg().id}`}
                          onPress={() => toggleThinking(msg().id)}
                          style={{ alignItems: "flex-start" }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                            {`${tr("solo.thinking")} ${msg().thinkingExpanded ? "▾" : "▸"}`}
                          </Text>
                        </Button>
                        <If when={Boolean(msg().thinkingExpanded)}>
                          <Text
                            testID={`thinking-body-${msg().id}`}
                            style={{ fontSize: 11, color: tokens().textTertiary }}
                          >
                            {think()}
                          </Text>
                        </If>
                      </View>
                    )}
                  </If>

                  <TextView
                    testID={`solo-textview-${msg().id}`}
                    markdown={msg().content}
                    options={{ streaming: Boolean(msg().streaming), math: true, alerts: true }}
                    extensions={[{ name: "mermaid", language: "mermaid" }]}
                    renderCustom={(node) => renderMermaidCustom(node.text ?? "")}
                    selectable
                    codeBlockActions={[{ id: "copy" }]}
                  />

                  <If when={Boolean(msg().toolCalls?.length)}>
                    <View style={{ gap: 6 }}>
                      <Each of={msg().toolCalls ?? []} key={(tc) => tc.id}>
                        {(tc) => (
                          <View
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: tokens().borderSubtle,
                              backgroundColor: tokens().surfaceCard,
                              gap: 6,
                            }}
                          >
                            <Button
                              testID={`tool-toggle-${tc().id}`}
                              onPress={() => toggleToolCall(msg().id, tc().id)}
                              style={{ alignItems: "flex-start" }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                                {`${tr("solo.toolCall")}: ${tc().name} — ${tc().summary}`}
                              </Text>
                            </Button>
                            <If when={tc().expanded}>
                              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                                {tc().output}
                              </Text>
                            </If>
                          </View>
                        )}
                      </Each>
                    </View>
                  </If>

                  <If when={msg().approval}>
                    {(apr) => (
                      <View
                        testID="solo-approval-card"
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().warning,
                          backgroundColor: tokens().surfaceCard,
                          gap: 8,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().warning }}>
                          {tr("solo.approvalTitle")}
                        </Text>
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {apr().commandOrPath}
                        </Text>
                        <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                          {apr().reason}
                        </Text>
                        <If
                          when={apr().status === "pending"}
                          else={
                            <Text
                              testID="solo-approval-status"
                              style={{
                                fontSize: 12,
                                fontWeight: "600",
                                color:
                                  apr().status === "denied"
                                    ? tokens().destructive
                                    : tokens().success,
                              }}
                            >
                              {apr().status === "approved_session"
                                ? tr("solo.approvedSession")
                                : apr().status === "approved"
                                  ? tr("solo.approved")
                                  : tr("solo.denied")}
                            </Text>
                          }
                        >
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Button
                              testID="solo-approve-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "approved");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 6,
                                backgroundColor: tokens().success,
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                                {tr("solo.approve")}
                              </Text>
                            </Button>
                            <Button
                              testID="solo-approve-session-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "approved_session");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: tokens().success,
                                backgroundColor: tokens().surfaceElevated,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().success }}>
                                {tr("solo.approveSession")}
                              </Text>
                            </Button>
                            <Button
                              testID="solo-deny-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "denied");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: tokens().destructive,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().destructive }}>
                                {tr("solo.deny")}
                              </Text>
                            </Button>
                          </View>
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </Each>
          </View>
        </Scroll>

        <View
          style={{
            padding: 14,
            borderTopWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e6"),
            gap: 8,
          }}
        >
          <If when={composerComposing()}>
            <Text testID="solo-ime-indicator" style={{ fontSize: 11, color: tokens().info }}>
              {tr("solo.imeComposing")}
            </Text>
          </If>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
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
                  minHeight: 42,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 13,
                  color: tokens().textPrimary,
                  placeholderColor: tokens().textTertiary,
                  caretColor: tokens().accentBg,
                }}
              />
            </View>
            <If
              when={isStreaming()}
              else={
                <Button
                  testID="solo-send-btn"
                  onPress={() => {
                    void sendSoloMessage();
                  }}
                  style={{
                    height: 40,
                    paddingHorizontal: 16,
                    borderRadius: 8,
                    backgroundColor: tokens().accentBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("solo.send")}
                  </Text>
                </Button>
              }
            >
              <Button
                testID="solo-stop-btn"
                onPress={() => stopStreaming()}
                style={{
                  height: 40,
                  paddingHorizontal: 16,
                  borderRadius: 8,
                  backgroundColor: tokens().destructive,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#ffffff" }}>
                  {tr("solo.stop")}
                </Text>
              </Button>
            </If>
          </View>
        </View>
      </View>
    </View>
  );
}
