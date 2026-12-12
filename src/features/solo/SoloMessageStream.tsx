import { Clipboard, Image, Scroll, Text, View, effect, signal, type ScrollEvent, type ScrollRef } from "nsh";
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
  toggleWorkGroup,
  undoOrReapplyTurnChanges,
} from "../../state/appStore";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { FONT } from "../../theme/scale";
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
import { WorkGroupBlock, hasWorkContent } from "./WorkGroupBlock";
import {
  JUMP_DOWN_IDLE_MS,
  bottomScrollOffset,
  distanceFromBottom,
  jumpChipActionOnScroll,
  resolveNearBottomOnScroll,
} from "./scrollFollowModel";
import { themeShadow } from "../../theme/elevation";

const INITIAL_MESSAGE_WINDOW = 60;

/** Renders the centered Solo conversation stream with specialized ToolCallCard, windowing, Edit & Resend, Fork, Rewind, and TurnChangesCard. */
export function SoloMessageStream() {
  const tokens = () => activeTheme().tokens;
  const dark = () => activeTheme().type === "dark";
  const compact = () => chatDensity() === "compact";
  const sessionId = () => activeSession()?.id ?? "";
  const messageWindowLimit = signal(INITIAL_MESSAGE_WINDOW);
  // Scroll-follow state (declared before the effects below that reset it).
  const scrollRef = signal<ScrollRef | null>(null);
  const nearBottom = signal(true);
  const showJumpDown = signal(false);
  let lastSessionId = "";

  effect(() => {
    const sid = sessionId();
    if (sid !== lastSessionId) {
      lastSessionId = sid;
      messageWindowLimit.set(INITIAL_MESSAGE_WINDOW);
      // Opening a session lands on its latest message (upstream pins new routes to the tail).
      nearBottom.set(true);
      showJumpDown.set(false);
    }
  });

  // Sending re-pins to the bottom so the new turn (and its streaming reply) stays in view.
  let lastTailId = "";
  effect(() => {
    const msgs = activeMessages();
    const tail = msgs[msgs.length - 1];
    if (!tail || tail.id === lastTailId) return;
    const isNewUserTurn = lastTailId !== "" && tail.role === "user";
    lastTailId = tail.id;
    if (isNewUserTurn) nearBottom.set(true);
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
              {tr("solo.mermaidTitle")}
            </Text>
            <Button
              testID="mermaid-open-lightbox-btn"
              onPress={() => openMermaidLightbox(uri, code, tr("solo.mermaidTitle"))}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceElevated, flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Icon name="maximize-2" size={11} color={tokens().textSecondary} />
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("lightbox.expand")}</Text>
            </Button>
          </View>
          <Image src={uri} style={{ width: "100%", height: 200, objectFit: "contain" }} />
        </View>
      );
    } catch {
      return (
        <View style={{ padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceCard }}>
          <Text style={{ fontSize: 13, color: tokens().textTertiary }}>Mermaid diagram…</Text>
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

  // Jump-to-bottom chip (upstream JumpToBottomChip + MessageStream.handleScroll rules).
  let lastOffsetY = 0;
  // Geometry for exact bottom offsets: inner content height + vertical padding vs viewport height.
  let innerHeight = 0;
  let viewportHeight = 0;
  const verticalPadding = () => (compact() ? 10 + 10 : 18 + 16);
  const bottomY = () => bottomScrollOffset(innerHeight + verticalPadding(), viewportHeight);
  /** Upstream auto-follow: while pinned near the bottom, growing content keeps the tail in view. */
  const followTail = () => {
    if (nearBottom()) scrollRef()?.scrollTo({ y: bottomY(), animated: false });
  };
  let jumpIdleTimer: ReturnType<typeof setTimeout> | null = null;
  const clearJumpIdle = () => {
    if (jumpIdleTimer !== null) clearTimeout(jumpIdleTimer);
    jumpIdleTimer = null;
  };
  effect(() => () => clearJumpIdle());

  function handleScroll(e: ScrollEvent): void {
    const delta = e.offset.y - lastOffsetY;
    lastOffsetY = e.offset.y;
    const near = resolveNearBottomOnScroll({
      wasNearBottom: nearBottom(),
      distanceFromBottom: distanceFromBottom(e),
      scrollDelta: delta,
    });
    if (near !== nearBottom()) nearBottom.set(near);
    const action = jumpChipActionOnScroll(near, delta);
    if (action === "hide") {
      clearJumpIdle();
      if (showJumpDown()) showJumpDown.set(false);
    } else if (action === "show-and-arm-idle") {
      if (!showJumpDown()) showJumpDown.set(true);
      clearJumpIdle();
      jumpIdleTimer = setTimeout(() => {
        jumpIdleTimer = null;
        showJumpDown.set(false);
      }, JUMP_DOWN_IDLE_MS);
    }
  }

  function jumpToBottom(): void {
    clearJumpIdle();
    showJumpDown.set(false);
    nearBottom.set(true);
    scrollRef()?.scrollTo({ y: bottomY(), animated: true });
  }

  return (
    <View style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative" }}>
      <Scroll
        testID="solo-message-scroll"
        ref={(node) => scrollRef.set(node)}
        onScroll={handleScroll}
        onLayout={({ bounds }) => {
          viewportHeight = bounds.size.height;
          followTail();
        }}
        scrollEventThrottle={16}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        contentStyle={{
          paddingHorizontal: compact() ? 18 : 24,
          paddingTop: compact() ? 10 : 18,
          paddingBottom: compact() ? 10 : 16,
        }}
      >
        <View
          testID={compact() ? "solo-stream-compact" : "solo-stream-comfortable"}
          onLayout={({ bounds }) => {
            innerHeight = bounds.size.height;
            followTail();
          }}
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
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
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
                        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textSecondary }}>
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
                                fontSize: 11,
                                fontWeight: "600",
                                color: isCurrentTarget() ? tokens().accentFg : tokens().textPrimary,
                              }}
                            >
                              {`${msgMatches()} ${tr("find.matchBadge")}`}
                            </Text>
                          </View>
                        </If>
                        <If when={Boolean(msg().streaming)}>
                          <Text style={{ fontSize: 12, color: tokens().info }}>
                            {tr("solo.streaming")}
                          </Text>
                        </If>
                      </View>

                      {/* Upstream order: the turn's work (thinking + tools) folds into one group above the reply. */}
                      <If when={hasWorkContent(msg())}>
                        <WorkGroupBlock
                          message={msg()}
                          onToggleGroup={() => toggleWorkGroup(msg().id)}
                          onToggleThinking={() => toggleThinking(msg().id)}
                          onToggleTool={(toolCallId) => toggleToolCall(msg().id, toolCallId)}
                        />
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

                      <If when={turnChanges() && turnChanges()!.files.length > 0}>
                        <View
                          testID={`solo-turn-changes-${msg().id}`}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: tokens().borderSubtle,
                            backgroundColor: tokens().surfaceCard,
                            gap: 6,
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Icon name="file-diff" size={12} color={tokens().accentBg} />
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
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
                                borderRadius: 6,
                                backgroundColor: tokens().surfaceElevated,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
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
                                      fontSize: 12,
                                      color: tokens().textSecondary,
                                      numberOfLines: 1,
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    {f().path}
                                  </Text>
                                  <Text style={{ fontSize: 11, color: tokens().success }}>{`+${f().insertions}`}</Text>
                                  <Text style={{ fontSize: 11, color: tokens().destructive }}>{`-${f().deletions}`}</Text>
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
                              <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().warning }}>
                                {tr("solo.approvalTitle")}
                              </Text>
                            </View>
                            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                              {apr().commandOrPath}
                            </Text>
                            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                              {apr().reason}
                            </Text>
                            <If
                              when={apr().status === "pending"}
                              else={
                                <Text
                                  testID="solo-approval-status"
                                  style={{
                                    fontSize: 13,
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
                                    borderRadius: 8,
                                    backgroundColor: tokens().success,
                                  }}
                                >
                                  <Text style={{ fontSize: 13, fontWeight: "600", color: "#ffffff" }}>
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
                                    borderRadius: 8,
                                    borderWidth: 1,
                                    borderColor: tokens().success,
                                    backgroundColor: tokens().surfaceElevated,
                                  }}
                                >
                                  <Text style={{ fontSize: 13, color: tokens().success }}>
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
                                    borderRadius: 8,
                                    borderWidth: 1,
                                    borderColor: tokens().destructive,
                                  }}
                                >
                                  <Text style={{ fontSize: 13, color: tokens().destructive }}>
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
                            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 4 }}
                          >
                            <Icon name="copy" size={11} color={tokens().textTertiary} />
                            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.copy")}</Text>
                          </Button>
                          <Button
                            testID={`solo-msg-fork-${msg().id}`}
                            onPress={() => handleFork(msg().id)}
                            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 4 }}
                          >
                            <Icon name="git-branch" size={11} color={tokens().textTertiary} />
                            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.fork")}</Text>
                          </Button>
                          <If when={Boolean(msg().usage?.outputTokens)}>
                            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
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
                              fontSize: 11,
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
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: tokens().accentBg,
                              backgroundColor: tokens().chatInputBg,
                              fontSize: 13,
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
                              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("dialog.cancel")}</Text>
                            </Button>
                            <Button
                              testID="solo-edit-msg-submit"
                              onPress={() => {
                                void editLastUserMessageAndResend(sessionId(), msg().id, editingMessageDraft(), false);
                              }}
                              style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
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
                        style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 3 }}
                      >
                        <Icon name="copy" size={10} color={tokens().textTertiary} />
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.copy")}</Text>
                      </Button>
                      <Button
                        testID={`solo-msg-fork-${msg().id}`}
                        onPress={() => handleFork(msg().id)}
                        hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                        style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 3 }}
                      >
                        <Icon name="git-branch" size={10} color={tokens().textTertiary} />
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.fork")}</Text>
                      </Button>
                      <If when={isLastUser()}>
                        <Button
                          testID={`solo-msg-edit-${msg().id}`}
                          onPress={() => {
                            editingMessageId.set(msg().id);
                            editingMessageDraft.set(msg().content);
                          }}
                          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                          style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 3 }}
                        >
                          <Icon name="pencil" size={10} color={tokens().textTertiary} />
                          <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.edit")}</Text>
                        </Button>
                      </If>
                      <Button
                        testID={`solo-msg-rewind-${msg().id}`}
                        onPress={() => {
                          void openRewindPreview(sessionId(), msg().id);
                        }}
                        hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                        style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 3 }}
                      >
                        <Icon name="rotate-ccw" size={10} color={tokens().textTertiary} />
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("solo.msg.rewind")}</Text>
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
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().destructive,
                backgroundColor: tokens().surfaceCard,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ flex: 1, fontSize: 13, color: tokens().destructive }}>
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
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("solo.msg.retry")}
                </Text>
              </Button>
            </View>
          </If>
        </View>
      </Scroll>

      <If when={showJumpDown() && !nearBottom()}>
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 12,
            alignItems: "center",
          }}
        >
          <Button
            testID="solo-jump-to-bottom-chip"
            accessibilityLabel={tr("solo.jumpToBottom")}
            onPress={jumpToBottom}
            hoverStyle={{ backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover) }}
            style={{
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: themeColor("msg-tool-card-border", tokens().borderSubtle),
              backgroundColor: themeColor("content-area", tokens().surface),
              boxShadow: themeShadow("menu"),
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Icon name="arrow-down" size={14} color={themeColor("msg-tool-text", tokens().textSecondary)} />
            <Text style={{ fontSize: FONT.xs, fontWeight: "500", color: themeColor("msg-tool-text", tokens().textSecondary) }}>
              {tr("solo.jumpToBottom")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}
