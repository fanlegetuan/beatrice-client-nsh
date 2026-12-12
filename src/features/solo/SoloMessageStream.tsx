import { Clipboard, Image, Scroll, Text, View, effect, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button, Input, TextView } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  editLastUserMessageAndResend,
  forkSessionAtMessage,
  openRewindPreview,
  resolveApproval,
  retryLastFailedTurn,
  toggleThinking,
  toggleToolCall,
  undoOrReapplyTurnChanges,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import {
  findBarOpen,
  findCaseSensitive,
  findMatchIndex,
  findQuery,
  findSessionMatches,
} from "../../state/findInPageStore";
import { chatDensity } from "../../state/settingsWaveDStore";
import {
  editingMessageDraft,
  editingMessageId,
  errorRetryTextBySession,
  turnChangesByMessageId,
} from "../../state/soloInteractionStore";
import { openMermaidLightbox } from "../../state/lightboxStore";
import { sliceTailWindow } from "../../utils/windowSlice";
import { ToolCallCard } from "./ToolCallCard";

const INITIAL_MESSAGE_WINDOW = 60;

/** Renders the centered Solo conversation stream with specialized ToolCallCard, windowing, Edit & Resend, Fork, Rewind, and TurnChangesCard. */
export function SoloMessageStream() {
  const tokens = () => activeTheme().tokens;
  const dark = () => activeTheme().type === "dark";
  const compact = () => chatDensity() === "compact";
  const sessionId = () => activeSession()?.id ?? "";
  const messageWindowLimit = signal(INITIAL_MESSAGE_WINDOW);
  let lastSessionId = "";

  effect(() => {
    const sid = sessionId();
    if (sid !== lastSessionId) {
      lastSessionId = sid;
      messageWindowLimit.set(INITIAL_MESSAGE_WINDOW);
    }
  });

  const windowedMessages = () => {
    const all = activeMessages();
    if (findBarOpen() && findQuery().trim()) {
      return { visible: all, hiddenCount: 0 };
    }
    return sliceTailWindow(all, messageWindowLimit());
  };

  const lastUserMsgId = () => {
    const msgs = activeMessages();
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === "user") return msgs[i].id;
    }
    return null;
  };
  const activeMatches = () =>
    findBarOpen()
      ? findSessionMatches(
          activeMessages().map((m) => ({ id: m.id, text: m.content })),
          findQuery(),
          findCaseSensitive(),
        )
      : [];
  const currentMatchMsgId = () => activeMatches()[findMatchIndex()]?.messageId ?? null;
  const matchCountFor = (msgId: string) =>
    activeMatches().filter((item) => item.messageId === msgId).length;

  function renderMermaidCustom(code: string) {
    try {
      const uri = Mermaid.renderDataUri(code);
      return (
        <View
          testID="mermaid-diagram-card"
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
              {tr("solo.mermaidTitle")}
            </Text>
            <Button
              testID="mermaid-open-lightbox-btn"
              onPress={() => openMermaidLightbox(uri, code, tr("solo.mermaidTitle"))}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().surfaceElevated, flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Icon name="maximize-2" size={11} color={tokens().textSecondary} />
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("lightbox.expand")}</Text>
            </Button>
          </View>
          <Image src={uri} style={{ width: "100%", height: 200, objectFit: "contain" }} />
        </View>
      );
    } catch {
      return (
        <View style={{ padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceCard }}>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>Mermaid diagram…</Text>
        </View>
      );
    }
  }

  function handleCopyMessage(content: string): void {
    void Clipboard.writeText(content).catch((err) => reportSilentError("features.solo.SoloMessageStream", err));
    showToast({ title: tr("solo.msg.copied"), tone: "success" });
  }

  function handleFork(msgId: string): void {
    const sid = sessionId();
    if (!sid) return;
    const created = forkSessionAtMessage(sid, msgId);
    if (created) {
      showToast({ title: `${tr("solo.msg.forked")}: ${created.title}`, tone: "success" });
    }
  }

  return (
    <Scroll
      style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      contentStyle={{
        paddingHorizontal: compact() ? 18 : 24,
        paddingTop: compact() ? 10 : 18,
        paddingBottom: compact() ? 10 : 16,
      }}
    >
      <View
        testID={compact() ? "solo-stream-compact" : "solo-stream-comfortable"}
        style={{
          width: "100%",
          maxWidth: 860,
          minWidth: 0,
          alignSelf: "center",
          gap: compact() ? 10 : 20,
        }}
      >
        <If when={windowedMessages().hiddenCount > 0}>
          <Button
            testID="solo-load-earlier-messages-btn"
            onPress={() => messageWindowLimit.set(messageWindowLimit() + INITIAL_MESSAGE_WINDOW)}
            style={{
              alignSelf: "center",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: tokens().borderDefault,
              backgroundColor: tokens().surfaceCard,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Icon name="chevron-up" size={12} color={tokens().textSecondary} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
              {`${tr("solo.stream.loadEarlier")} (${windowedMessages().hiddenCount})`}
            </Text>
          </Button>
        </If>

        <Each of={windowedMessages().visible} key={(msg) => msg.id}>
          {(msg) => {
            const msgMatches = () => matchCountFor(msg().id);
            const isCurrentTarget = () => currentMatchMsgId() === msg().id && msgMatches() > 0;
            const turnChanges = () => turnChangesByMessageId()[msg().id];
            const isLastUser = () => msg().role === "user" && msg().id === lastUserMsgId();
            const isEditing = () => editingMessageId() === msg().id;

            return (
              <If
                when={msg().role === "user"}
                else={
                  <View
                    testID="solo-msg-assistant"
                    style={{
                      width: "100%",
                      minWidth: 0,
                      gap: 10,
                      ...(msgMatches() > 0
                        ? {
                            padding: 10,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: isCurrentTarget() ? tokens().accentBg : tokens().borderDefault,
                            backgroundColor: tokens().surfaceCard,
                          }
                        : {}),
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 10,
                          overflow: "hidden",
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                        }}
                      >
                        <Image
                          src={dark() ? BRAND_ASSETS.headDark : BRAND_ASSETS.headLight}
                          style={{ width: 20, height: 20, objectFit: "cover" }}
                        />
                      </View>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
                        {tr("app.title")}
                      </Text>
                      <If when={msgMatches() > 0}>
                        <View
                          testID={`find-match-badge-${msg().id}`}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 6,
                            backgroundColor: isCurrentTarget() ? tokens().accentBg : tokens().accentSoft,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "600",
                              color: isCurrentTarget() ? tokens().accentFg : tokens().textPrimary,
                            }}
                          >
                            {`${msgMatches()} ${tr("find.matchBadge")}`}
                          </Text>
                        </View>
                      </If>
                      <If when={Boolean(msg().streaming)}>
                        <Text style={{ fontSize: 11, color: tokens().info }}>
                          {tr("solo.streaming")}
                        </Text>
                      </If>
                    </View>

                    <If when={msg().thinking}>
                      {(think) => (
                        <View
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: tokens().borderSubtle,
                            backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "d8"),
                            gap: 6,
                          }}
                        >
                          <Button
                            testID={`thinking-toggle-${msg().id}`}
                            onPress={() => toggleThinking(msg().id)}
                            style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                          >
                            <Icon name="brain" size={13} color={tokens().textSecondary} />
                            <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textSecondary }}>
                              {tr("solo.thinking")}
                            </Text>
                            <Icon
                              name={msg().thinkingExpanded ? "chevron-down" : "chevron-right"}
                              size={13}
                              color={tokens().textTertiary}
                            />
                          </Button>
                          <If when={Boolean(msg().thinkingExpanded)}>
                            <Text
                              testID={`thinking-body-${msg().id}`}
                              style={{ fontSize: 12, color: tokens().textTertiary, lineHeight: 18 }}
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
                      codeBlockScrollbar
                      codeBlockActions={[{ id: "copy" }]}
                      style={{ width: "100%", minWidth: 0 }}
                    />

                    <If when={Boolean(msg().toolCalls?.length)}>
                      <View style={{ gap: 6 }}>
                        <Each of={msg().toolCalls ?? []} key={(tc) => tc.id}>
                          {(tc) => (
                            <ToolCallCard
                              toolCall={tc()}
                              onToggle={() => toggleToolCall(msg().id, tc().id)}
                            />
                          )}
                        </Each>
                      </View>
                    </If>

                    <If when={turnChanges() && turnChanges()!.files.length > 0}>
                      <View
                        testID={`solo-turn-changes-${msg().id}`}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 9,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          gap: 6,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Icon name="file-diff" size={12} color={tokens().accentBg} />
                            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                              {`${tr("solo.turnChanges.title")} (${turnChanges()!.files.length})`}
                            </Text>
                          </View>
                          <Button
                            testID={`solo-turn-changes-undo-${msg().id}`}
                            onPress={() => {
                              void undoOrReapplyTurnChanges(sessionId(), msg().id, !turnChanges()!.undone).then((res) => {
                                showToast({ title: res.message, tone: res.ok ? "success" : "error" });
                              });
                            }}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 5,
                              backgroundColor: tokens().surfaceElevated,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
                              {turnChanges()!.undone ? tr("solo.turnChanges.reapply") : tr("solo.turnChanges.undo")}
                            </Text>
                          </Button>
                        </View>
                        <View style={{ gap: 2 }}>
                          <Each of={turnChanges()!.files} key={(f) => f.path}>
                            {(f) => (
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                <Text
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    fontSize: 11,
                                    color: tokens().textSecondary,
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {f().path}
                                </Text>
                                <Text style={{ fontSize: 10, color: tokens().success }}>{`+${f().insertions}`}</Text>
                                <Text style={{ fontSize: 10, color: tokens().destructive }}>{`-${f().deletions}`}</Text>
                              </View>
                            )}
                          </Each>
                        </View>
                      </View>
                    </If>

                    <If when={msg().approval}>
                      {(apr) => (
                        <View
                          testID="solo-approval-card"
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: tokens().warning,
                            backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb"),
                            gap: 8,
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Icon name="shield" size={14} color={tokens().warning} />
                            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().warning }}>
                              {tr("solo.approvalTitle")}
                            </Text>
                          </View>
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
                                  borderRadius: 7,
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
                                  borderRadius: 7,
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
                                  borderRadius: 7,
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

                    <If when={!msg().streaming}>
                      <View
                        testID={`solo-msg-actions-${msg().id}`}
                        style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}
                      >
                        <Button
                          testID={`solo-msg-copy-${msg().id}`}
                          onPress={() => handleCopyMessage(msg().content)}
                          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                          style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 4 }}
                        >
                          <Icon name="copy" size={11} color={tokens().textTertiary} />
                          <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.copy")}</Text>
                        </Button>
                        <Button
                          testID={`solo-msg-fork-${msg().id}`}
                          onPress={() => handleFork(msg().id)}
                          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                          style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 4 }}
                        >
                          <Icon name="git-branch" size={11} color={tokens().textTertiary} />
                          <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.fork")}</Text>
                        </Button>
                        <If when={Boolean(msg().usage?.outputTokens)}>
                          <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                            {`${msg().usage?.inputTokens ?? 0} in · ${msg().usage?.outputTokens ?? 0} out`}
                          </Text>
                        </If>
                      </View>
                    </If>
                  </View>
                }
              >
                <View style={{ alignSelf: "flex-end", maxWidth: "82%", gap: 4 }}>
                  <View
                    testID="solo-msg-user"
                    style={{
                      paddingHorizontal: 15,
                      paddingVertical: 10,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor:
                        msgMatches() > 0
                          ? isCurrentTarget()
                            ? tokens().accentBg
                            : tokens().borderDefault
                          : tokens().borderSubtle,
                      backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "f0"),
                      gap: 6,
                    }}
                  >
                    <If when={msgMatches() > 0}>
                      <View
                        testID={`find-match-badge-${msg().id}`}
                        style={{
                          alignSelf: "flex-end",
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 6,
                          backgroundColor: isCurrentTarget() ? tokens().accentBg : tokens().accentSoft,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "600",
                            color: isCurrentTarget() ? tokens().accentFg : tokens().textPrimary,
                          }}
                        >
                          {`${msgMatches()} ${tr("find.matchBadge")}`}
                        </Text>
                      </View>
                    </If>
                    <If
                      when={isEditing()}
                      else={
                        <TextView
                          testID={`solo-textview-${msg().id}`}
                          markdown={msg().content}
                          options={{ math: true, alerts: true }}
                          selectable
                        />
                      }
                    >
                      <View style={{ gap: 6, minWidth: 260 }}>
                        <Input
                          testID="solo-edit-msg-input"
                          value={editingMessageDraft()}
                          onChange={({ value }) => editingMessageDraft.set(value)}
                          onSubmit={() => {
                            void editLastUserMessageAndResend(sessionId(), msg().id, editingMessageDraft(), false);
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 6,
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: tokens().accentBg,
                            backgroundColor: tokens().chatInputBg,
                            fontSize: 12,
                            color: tokens().textPrimary,
                          }}
                        />
                        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
                          <Button
                            testID="solo-edit-msg-cancel"
                            onPress={() => {
                              editingMessageId.set(null);
                              editingMessageDraft.set("");
                            }}
                            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderDefault }}
                          >
                            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("dialog.cancel")}</Text>
                          </Button>
                          <Button
                            testID="solo-edit-msg-submit"
                            onPress={() => {
                              void editLastUserMessageAndResend(sessionId(), msg().id, editingMessageDraft(), false);
                            }}
                            style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                              {tr("solo.msg.resend")}
                            </Text>
                          </Button>
                        </View>
                      </View>
                    </If>
                  </View>

                  <View
                    testID={`solo-user-actions-${msg().id}`}
                    style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 5 }}
                  >
                    <Button
                      testID={`solo-msg-copy-${msg().id}`}
                      onPress={() => handleCopyMessage(msg().content)}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 3 }}
                    >
                      <Icon name="copy" size={10} color={tokens().textTertiary} />
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.copy")}</Text>
                    </Button>
                    <Button
                      testID={`solo-msg-fork-${msg().id}`}
                      onPress={() => handleFork(msg().id)}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 3 }}
                    >
                      <Icon name="git-branch" size={10} color={tokens().textTertiary} />
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.fork")}</Text>
                    </Button>
                    <If when={isLastUser()}>
                      <Button
                        testID={`solo-msg-edit-${msg().id}`}
                        onPress={() => {
                          editingMessageId.set(msg().id);
                          editingMessageDraft.set(msg().content);
                        }}
                        hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                        style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 3 }}
                      >
                        <Icon name="pencil" size={10} color={tokens().textTertiary} />
                        <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.edit")}</Text>
                      </Button>
                    </If>
                    <Button
                      testID={`solo-msg-rewind-${msg().id}`}
                      onPress={() => {
                        void openRewindPreview(sessionId(), msg().id);
                      }}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 3 }}
                    >
                      <Icon name="rotate-ccw" size={10} color={tokens().textTertiary} />
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("solo.msg.rewind")}</Text>
                    </Button>
                  </View>
                </View>
              </If>
            );
          }}
        </Each>

        <If when={Boolean(sessionId() && errorRetryTextBySession()[sessionId()])}>
          <View
            testID="solo-error-retry-banner"
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 9,
              borderWidth: 1,
              borderColor: tokens().destructive,
              backgroundColor: tokens().surfaceCard,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text style={{ flex: 1, fontSize: 12, color: tokens().destructive }}>
              {tr("solo.msg.retryPrompt")}
            </Text>
            <Button
              testID="solo-error-retry-btn"
              onPress={() => {
                void retryLastFailedTurn(sessionId());
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: tokens().accentBg,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                {tr("solo.msg.retry")}
              </Text>
            </Button>
          </View>
        </If>
      </View>
    </Scroll>
  );
}
