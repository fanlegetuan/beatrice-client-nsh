import { Image, Scroll, Text, View } from "nsh";
import { Button, Input, Select, TextView, type SelectItem } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  activeSessionId,
  activeWorkspace,
  activeWorkspaceId,
  composerComposing,
  composerDraft,
  createSoloSession,
  isStreaming,
  leftSidebarCollapsed,
  resolveApproval,
  selectWorkspace,
  sendSoloMessage,
  setSessionEngine,
  setSessionPermissionMode,
  stopStreaming,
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
  const permissionItems = (): SelectItem[] => [
    { value: "default", title: tr("solo.permDefault") },
    { value: "acceptEdits", title: tr("solo.permAcceptEdits") },
    { value: "plan", title: tr("solo.permPlan") },
  ];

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
            backgroundColor: tokens().surfaceElevated,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("solo.mermaidTitle")}
          </Text>
          <Image src={uri} style={{ width: "100%", height: 180 }} />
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

  return (
    <View testID="solo-workspace" style={{ flex: 1, flexDirection: "row" }}>
      <If when={!leftSidebarCollapsed()}>
        <View
          testID="solo-left-sidebar"
          style={{
            width: 248,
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
          </View>

          <View style={{ flex: 1, gap: 6 }}>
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
                  backgroundColor: tokens().accentSoft,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                  {tr("solo.newSession")}
                </Text>
              </Button>
            </View>

            <Scroll style={{ flex: 1 }}>
              <View style={{ gap: 4 }}>
                <Each of={workspaceSessions()} key={(sess) => sess.id}>
                  {(sess) => (
                    <Button
                      testID={`solo-session-${sess().id}`}
                      onPress={() => activeSessionId.set(sess().id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 7,
                        backgroundColor:
                          activeSession()?.id === sess().id ? tokens().sidebarItemActive : "transparent",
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
                          {sess().title}
                        </Text>
                        <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                          {`${sess().engine} · ${sess().model}`}
                        </Text>
                      </View>
                    </Button>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        </View>
      </If>

      <View style={{ flex: 1 }}>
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
            />
            <Select
              testID="solo-permission-select"
              items={permissionItems()}
              value={activeSession()?.permissionMode ?? "default"}
              onChange={({ value }) => {
                if (value === "default" || value === "acceptEdits" || value === "plan") {
                  setSessionPermissionMode(value as PermissionMode);
                }
              }}
            />
          </View>
        </View>

        <Scroll style={{ flex: 1, padding: 16 }}>
          <View style={{ gap: 14, maxWidth: 860 }}>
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
                                  apr().status === "approved"
                                    ? tokens().success
                                    : tokens().destructive,
                              }}
                            >
                              {apr().status === "approved" ? tr("solo.approved") : tr("solo.denied")}
                            </Text>
                          }
                        >
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Button
                              testID="solo-approve-btn"
                              onPress={() => resolveApproval(msg().id, "approved")}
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
                              testID="solo-deny-btn"
                              onPress={() => resolveApproval(msg().id, "denied")}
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
                style={{ minHeight: 44 }}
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
