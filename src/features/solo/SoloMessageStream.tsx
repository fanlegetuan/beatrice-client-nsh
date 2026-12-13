import { Scroll, Text, View, computed, effect, signal, type ScrollEvent, type ScrollRef } from "nsh";
import { Button, type TextViewSelectionEvent } from "nsh/base";
import { AssistantMessageRow } from "../../components/chat/AssistantMessageRow";
import { ErrorMessageCard } from "../../components/chat/ErrorMessageCard";
import { JumpToBottomChip } from "../../components/chat/JumpToBottomChip";
import { MessageNavRail } from "../../components/chat/MessageNavRail";
import { NewMessageIndicator } from "../../components/chat/NewMessageIndicator";
import { PrevMessageJumpChip } from "../../components/chat/PrevMessageJumpChip";
import { SelectionQuoteButton, type SelectionQuoteAnchor } from "../../components/chat/SelectionQuoteButton";
import { SessionHandoffCard } from "../../components/chat/SessionHandoffCard";
import { SystemCard } from "../../components/chat/SystemCard";
import { TopRightChipStack } from "../../components/chat/TopRightChipStack";
import { UserMessageBubble } from "../../components/chat/UserMessageBubble";
import type { EditRollbackHint } from "../../components/chat/UserMessageEditBox";
import {
  resolvePromotedTailErrorMessage,
  shouldSuppressInlineErrorCard,
} from "../../components/chat/chatErrorsModel";
import { appendQuoteToTextDraft, type ChatQuote } from "../../components/chat/chatQuotesModel";
import {
  NAV_RAIL_ACTIVE_FUDGE_PX,
  NAV_RAIL_RANGE_BOTTOM_EDGE_PX,
  PREV_MSG_DIRECTION_DEAD_ZONE_PX,
  PREV_MSG_IDLE_HIDE_MS,
  collectUnreadKeys,
  computeNavRailJumpOffset,
  deriveNavRailEntries,
  firstNonEmptyLine,
  pickActiveNavId,
  pickPrevUserMessageId,
  pickVisibleNavRange,
  resolvePrevChipDisplayId,
} from "../../components/chat/messageNavRailModel";
import { Icon } from "../../components/Icon";
import {
  appendComposerQuoteChip,
  insertComposerMentionChip,
} from "../../components/new-chat/composerEditorCommands";
import { pastedSessionChipAttrs } from "../../components/new-chat/composerEditorNodesModel";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  LEFT_SIDEBAR_RAIL_WIDTH,
  activeMessages,
  activeSession,
  activeWorkspace,
  credentialSwitchWaitBySession,
  deleteSoloMessage,
  editLastUserMessageAndResend,
  ensureRightSidebarVisible,
  forkSessionAtMessage,
  isStreaming,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  liveErrorBySession,
  openRewindPreview,
  openWorkspaceFile,
  patchMessage,
  resolveApproval,
  selectSoloSession,
  toggleThinking,
  toggleToolCall,
  toggleWorkGroup,
  undoOrReapplyTurnChanges,
} from "../../state/appStore";
import { messageNavRailEnabled } from "../../state/m3Store";
import {
  focusRightSidebarTask,
  sideChatDraft,
  stopBackgroundTask,
  stopSubagentRunAction,
} from "../../state/rightSidebarExtrasStore";
import { CHROME } from "../../theme/scale";
import { activeTheme } from "../../theme/themeStore";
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
  editingMessageSubmitting,
  rewindPreviewModal,
  setSessionTodoExpanded,
  turnChangesByMessageId,
} from "../../state/soloInteractionStore";
import { stopAllMediaPlayback } from "../../state/lightboxStore";
import { sliceTailWindow } from "../../utils/windowSlice";
import {
  JUMP_DOWN_IDLE_MS,
  bottomScrollOffset,
  distanceFromBottom,
  jumpChipActionOnScroll,
  resolveNearBottomOnScroll,
} from "./scrollFollowModel";

const INITIAL_MESSAGE_WINDOW = 60;
/** Upstream MessageStream.tsx:66 DEFAULT_CONTENT_MAX_WIDTH = 880. */
const STREAM_CONTENT_MAX_WIDTH = 880;
/** Smooth programmatic jump settling window so synthetic scroll frames do not prematurely un-suppress PrevMessageJumpChip. */
const PROGRAMMATIC_JUMP_GUARD_MS = 650;

export interface SoloMessageStreamProps {
  /** Measured top Y offset of the chat container inside SoloWorkspace (header + top banners). */
  pageOffsetY?: () => number;
}

/** Renders the centered Solo conversation stream with specialized ToolCallCard, windowing, Edit & Resend, Fork, Rewind, TurnChangesCard, MessageNavRail, NewMessageIndicator, and PrevMessageJumpChip. */
export function SoloMessageStream(props: SoloMessageStreamProps = {}) {
  const tokens = () => activeTheme().tokens;
  const compact = () => chatDensity() === "compact";
  const sessionId = () => activeSession()?.id ?? "";
  const messageWindowLimit = signal(INITIAL_MESSAGE_WINDOW);
  // Scroll-follow & navigation state (declared before effects that reset it).
  const scrollRef = signal<ScrollRef | null>(null);
  const nearBottom = signal(true);
  const showJumpDown = signal(false);
  const unreadCount = signal(0);
  const viewportWidth = signal(0);
  const viewportHeight = signal(0);
  const scrollTop = signal(0);
  const scrollActivityTick = signal(0);
  const layoutVersion = signal(0);
  const navRailCoversNav = signal(false);
  const prevSuppressed = signal(false);
  const prevIdleHidden = signal(false);
  const scrollingDown = signal(false);
  const selectionQuoteAnchor = signal<SelectionQuoteAnchor | null>(null);

  const userMsgGeom = new Map<string, { top: number; bottom: number }>();
  let pendingJumpTargetId: string | null = null;
  let programmaticJumpUntilMs = 0;
  let lastSessionId = "";
  let prevSeenMsgIds = new Set<string>();
  let unreadKeys = new Set<string>();
  let lastOffsetY = 0;
  let streamLocalY = 0;

  let prevIdleTimer: ReturnType<typeof setTimeout> | null = null;
  const clearPrevIdle = () => {
    if (prevIdleTimer !== null) clearTimeout(prevIdleTimer);
    prevIdleTimer = null;
  };
  const armPrevIdle = () => {
    clearPrevIdle();
    if (prevIdleHidden()) prevIdleHidden.set(false);
    prevIdleTimer = setTimeout(() => {
      prevIdleTimer = null;
      prevIdleHidden.set(true);
    }, PREV_MSG_IDLE_HIDE_MS);
  };

  effect(() => {
    const sid = sessionId();
    if (sid !== lastSessionId) {
      if (lastSessionId) {
        setSessionTodoExpanded(lastSessionId, false);
        stopAllMediaPlayback();
      }
      lastSessionId = sid;
      prevSeenMsgIds = new Set(activeMessages().map((m) => m.id));
      unreadKeys = new Set<string>();
      userMsgGeom.clear();
      pendingJumpTargetId = null;
      programmaticJumpUntilMs = 0;
      lastOffsetY = 0;
      messageWindowLimit.set(INITIAL_MESSAGE_WINDOW);
      // Opening a session lands on its latest message (upstream pins new routes to the tail).
      nearBottom.set(true);
      showJumpDown.set(false);
      unreadCount.set(0);
      prevSuppressed.set(false);
      prevIdleHidden.set(false);
      scrollingDown.set(false);
      scrollTop.set(0);
      selectionQuoteAnchor.set(null);
      if (editingMessageId() && !editingMessageSubmitting()) {
        editingMessageId.set(null);
        editingMessageDraft.set("");
      }
      clearPrevIdle();
      layoutVersion.set(layoutVersion() + 1);
    }
  });

  effect(() => () => {
    stopAllMediaPlayback();
  });

  // Track new turns & turn-deduplicated unread assistant replies via upstream collectUnreadKeys.
  let lastTailId = "";
  effect(() => {
    const msgs = activeMessages();
    const tail = msgs[msgs.length - 1];
    const currentIds = new Set(msgs.map((m) => m.id));
    if (!tail) {
      prevSeenMsgIds = currentIds;
      unreadKeys.clear();
      if (unreadCount() !== 0) unreadCount.set(0);
      lastTailId = "";
      return;
    }

    const isNewUserTurn = lastTailId !== "" && tail.id !== lastTailId && tail.role === "user";
    if (isNewUserTurn) {
      nearBottom.set(true);
      unreadKeys.clear();
      if (unreadCount() !== 0) unreadCount.set(0);
    } else if (lastSessionId === sessionId()) {
      const { keys: addedKeys, supersedes } = collectUnreadKeys({
        prevIds: prevSeenMsgIds,
        messages: msgs,
        nearBottom: nearBottom(),
      });
      if (addedKeys.length > 0 || supersedes.length > 0) {
        for (const oldKey of supersedes) unreadKeys.delete(oldKey);
        for (const k of addedKeys) unreadKeys.add(k);
        if (unreadCount() !== unreadKeys.size) unreadCount.set(unreadKeys.size);
      }
    }
    prevSeenMsgIds = currentIds;
    lastTailId = tail.id;
  });

  // Clear unread indicator whenever user returns to the bottom.
  effect(() => {
    if (nearBottom() && unreadCount() > 0) {
      unreadKeys.clear();
      unreadCount.set(0);
    }
  });

  // When MessageNavRail preference is turned off, clear coverage flag so PrevMessageJumpChip resumes.
  effect(() => {
    if (!messageNavRailEnabled() && navRailCoversNav()) navRailCoversNav.set(false);
  });

  const windowedMessages = computed(() => {
    const all = activeMessages();
    if (findBarOpen() && findQuery().trim()) {
      return { visible: all, hiddenCount: 0 };
    }
    return sliceTailWindow(all, messageWindowLimit());
  });

  const navRailEntries = computed(() => deriveNavRailEntries(activeMessages()));
  const navRailEntryIds = computed(() => navRailEntries().map((entry) => entry.id));

  const contentPaddingTop = () => (compact() ? 10 : 18);
  const contentPaddingBottom = () => (compact() ? 10 : 16);

  const navRailActiveId = computed(() => {
    void layoutVersion();
    const ids = navRailEntryIds();
    const padTop = contentPaddingTop();
    return pickActiveNavId(ids, scrollTop() + NAV_RAIL_ACTIVE_FUDGE_PX, (index) => {
      const g = userMsgGeom.get(ids[index]);
      return g ? padTop + g.top : null;
    });
  });

  const navRailVisibleRange = computed(() => {
    void layoutVersion();
    const ids = navRailEntryIds();
    const vh = viewportHeight();
    if (vh <= 0) return null;
    const padTop = contentPaddingTop();
    return pickVisibleNavRange(
      ids,
      scrollTop() + NAV_RAIL_ACTIVE_FUDGE_PX,
      scrollTop() + vh - NAV_RAIL_RANGE_BOTTOM_EDGE_PX,
      (index) => {
        const g = userMsgGeom.get(ids[index]);
        return g ? padTop + g.top : null;
      },
    );
  });

  const visibleUserMessages = computed(() =>
    windowedMessages().visible.filter((m) => m.role === "user"),
  );

  const computedPrevUserMsgId = computed(() => {
    void layoutVersion();
    const list = visibleUserMessages();
    const ids = list.map((m) => m.id);
    const padTop = contentPaddingTop();
    return pickPrevUserMessageId(ids, scrollTop(), (index) => {
      const g = userMsgGeom.get(ids[index]);
      return g ? padTop + g.bottom : null;
    });
  });

  const prevDisplayId = computed(() =>
    resolvePrevChipDisplayId({
      computedId: computedPrevUserMsgId(),
      suppressed: prevSuppressed(),
      idleHidden: prevIdleHidden(),
      scrollingDown: scrollingDown(),
      navRailCoversNav: messageNavRailEnabled() && navRailCoversNav(),
    }),
  );

  const prevPreview = computed(() => {
    const id = prevDisplayId();
    if (!id) return "";
    const msg = visibleUserMessages().find((m) => m.id === id);
    return msg ? firstNonEmptyLine(msg.content) : "";
  });

  const firstUserMsgId = () => {
    const msgs = activeMessages();
    for (let i = 0; i < msgs.length; i += 1) {
      if (msgs[i].role === "user") return msgs[i].id;
    }
    return null;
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

  function handleFork(msgId: string): void {
    const sid = sessionId();
    if (!sid) return;
    const created = forkSessionAtMessage(sid, msgId);
    if (created) {
      showToast({ title: `${tr("solo.msg.forked")}: ${created.title}`, tone: "success" });
    }
  }

  function handleAddLinkToChat(deepLink: string): void {
    insertComposerMentionChip(pastedSessionChipAttrs({ href: deepLink, label: null }));
  }

  function handleAddQuoteToChat(quote: ChatQuote): void {
    appendComposerQuoteChip(quote);
  }

  function handleAskQuoteInSideChat(quote: ChatQuote): void {
    sideChatDraft.set(appendQuoteToTextDraft(sideChatDraft(), quote));
    ensureRightSidebarVisible("sidechat");
  }

  async function handleDeleteMessage(msgId: string): Promise<void> {
    const sid = sessionId();
    if (!sid) return;
    if (isStreaming()) {
      showToast({ title: tr("chat.messageActionBar.deleteBusy"), tone: "warning" });
      return;
    }
    const ok = await requestConfirm({
      testID: "confirm-delete-message-dialog",
      title: tr("chat.messageActionBar.deleteConfirmTitle"),
      description: tr("chat.messageActionBar.deleteConfirmDescription"),
      confirmLabel: tr("chat.messageActionBar.deleteConfirm"),
      cancelLabel: tr("chat.messageActionBar.deleteCancel"),
      destructive: true,
    });
    if (!ok) return;
    deleteSoloMessage(sid, msgId);
  }

  function rollbackHintForUserMessage(userMsgId: string): EditRollbackHint {
    const ws = activeWorkspace();
    if (ws && (ws.kind === "ssh" || ws.rootUri.startsWith("ssh://"))) {
      return { kind: "conversation-only" };
    }
    const msgs = activeMessages();
    const idx = msgs.findIndex((m) => m.id === userMsgId);
    if (idx < 0) return null;
    const next = msgs[idx + 1];
    if (next && next.role === "assistant") {
      const files = turnChangesByMessageId()[next.id]?.files ?? [];
      if (files.length > 0) return { kind: "files", count: files.length };
    }
    return null;
  }

  // Exit inline edit automatically if a newer user message arrives so hidden edit state never swallows Escape.
  effect(() => {
    const editId = editingMessageId();
    const lastId = lastUserMsgId();
    if (editId && !editingMessageSubmitting() && editId !== lastId) {
      editingMessageId.set(null);
      editingMessageDraft.set("");
    }
  });

  function handleSelectionChange(e: TextViewSelectionEvent): void {
    if (e.dragging) return;
    if (!e.text || !e.text.trim()) {
      if (selectionQuoteAnchor() !== null) selectionQuoteAnchor.set(null);
      return;
    }
    const streamPageX = leftSidebarCollapsed()
      ? 0
      : leftSidebarRail()
        ? LEFT_SIDEBAR_RAIL_WIDTH
        : leftSidebarWidth();
    const streamPageY = (props.pageOffsetY?.() ?? CHROME.headerHeight) + streamLocalY;
    const rect = e.pageBounds
      ? {
          x: e.pageBounds.origin.x - streamPageX,
          y: e.pageBounds.origin.y - streamPageY,
          width: e.pageBounds.size.width,
          height: e.pageBounds.size.height,
        }
      : null;
    selectionQuoteAnchor.set({ rawText: e.text, rect });
  }

  // Jump-to-bottom chip (upstream JumpToBottomChip + MessageStream.handleScroll rules).
  let innerHeight = 0;
  const verticalPadding = () => contentPaddingTop() + contentPaddingBottom();
  const bottomY = () => bottomScrollOffset(innerHeight + verticalPadding(), viewportHeight());
  /** Upstream auto-follow: while pinned near the bottom, growing content keeps the tail in view. */
  const followTail = () => {
    if (nearBottom()) scrollRef()?.scrollTo({ y: bottomY(), animated: false });
  };
  let jumpIdleTimer: ReturnType<typeof setTimeout> | null = null;
  const clearJumpIdle = () => {
    if (jumpIdleTimer !== null) clearTimeout(jumpIdleTimer);
    jumpIdleTimer = null;
  };
  effect(() => () => {
    clearJumpIdle();
    clearPrevIdle();
  });

  function scrollToUserMessage(messageId: string, withRailTopOffset: boolean): void {
    const geom = userMsgGeom.get(messageId);
    if (geom) {
      pendingJumpTargetId = null;
      programmaticJumpUntilMs = Date.now() + PROGRAMMATIC_JUMP_GUARD_MS;
      nearBottom.set(false);
      showJumpDown.set(false);
      clearJumpIdle();
      const targetY = withRailTopOffset
        ? computeNavRailJumpOffset(geom.top, contentPaddingTop())
        : Math.max(0, Math.round(contentPaddingTop() + geom.top));
      scrollRef()?.scrollTo({ y: targetY, animated: true });
      return;
    }
    // Target is outside current tail window: expand window to mount it, then scroll on layout.
    const all = activeMessages();
    const idx = all.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    pendingJumpTargetId = messageId;
    const needed = all.length - idx;
    if (needed > messageWindowLimit()) {
      messageWindowLimit.set(needed);
    }
  }

  function handleJumpToPrevUserMsg(): void {
    const id = prevDisplayId();
    if (!id) return;
    prevSuppressed.set(true);
    scrollToUserMessage(id, false);
  }

  function handleScroll(e: ScrollEvent): void {
    if (selectionQuoteAnchor() !== null) selectionQuoteAnchor.set(null);
    const curY = e.offset.y;
    const delta = curY - lastOffsetY;
    lastOffsetY = curY;
    scrollTop.set(curY);
    scrollActivityTick.set(scrollActivityTick() + 1);

    const inProgrammaticJump = Date.now() < programmaticJumpUntilMs;
    if (delta > PREV_MSG_DIRECTION_DEAD_ZONE_PX) {
      if (!scrollingDown()) scrollingDown.set(true);
      if (!inProgrammaticJump && prevSuppressed()) prevSuppressed.set(false);
    } else if (delta < -PREV_MSG_DIRECTION_DEAD_ZONE_PX) {
      if (scrollingDown()) scrollingDown.set(false);
      if (!inProgrammaticJump && prevSuppressed()) prevSuppressed.set(false);
    }
    armPrevIdle();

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
    unreadKeys.clear();
    unreadCount.set(0);
    nearBottom.set(true);
    scrollRef()?.scrollTo({ y: bottomY(), animated: true });
  }

  return (
    <View
      onLayout={({ bounds }) => {
        streamLocalY = bounds.origin.y;
      }}
      style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative" }}
    >
      <Scroll
        testID="solo-message-scroll"
        ref={(node) => scrollRef.set(node)}
        onScroll={handleScroll}
        onLayout={({ bounds }) => {
          let resized = false;
          if (Math.round(bounds.size.width) !== Math.round(viewportWidth())) {
            viewportWidth.set(bounds.size.width);
            resized = true;
          }
          if (Math.round(bounds.size.height) !== Math.round(viewportHeight())) {
            viewportHeight.set(bounds.size.height);
            resized = true;
          }
          if (resized && selectionQuoteAnchor() !== null) {
            selectionQuoteAnchor.set(null);
          }
          followTail();
        }}
        scrollEventThrottle={16}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        contentStyle={{
          paddingHorizontal: compact() ? 18 : 24,
          paddingTop: contentPaddingTop(),
          paddingBottom: contentPaddingBottom(),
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
            maxWidth: STREAM_CONTENT_MAX_WIDTH,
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
              const isFirstUser = () => msg().role === "user" && msg().id === firstUserMsgId();
              const isLastUser = () => msg().role === "user" && msg().id === lastUserMsgId();
              const isEditing = () => editingMessageId() === msg().id;

              const openGeneratedFile = (filePath: string) => {
                const ws = activeWorkspace();
                let rel = filePath.trim();
                if (ws?.rootUri && rel.startsWith(ws.rootUri)) {
                  rel = rel.slice(ws.rootUri.length).replace(/^\/+/, "");
                } else {
                  rel = rel.replace(/^\/+/, "");
                }
                ensureRightSidebarVisible("files");
                void openWorkspaceFile(rel || filePath);
              };

              const openAgentTaskPanel = (tab: "subagents" | "tasks", taskId: string) => {
                focusRightSidebarTask(tab, taskId);
                ensureRightSidebarVisible(tab);
              };

              const stopAgentTask = async (taskId: string, isSubagent: boolean) => {
                const sid = sessionId();
                if (isSubagent) {
                  await stopSubagentRunAction(sid, taskId);
                } else {
                  stopBackgroundTask(taskId, sid);
                }
                patchMessage(sid, msg().id, (prev) => ({
                  ...prev,
                  agentTasks: (prev.agentTasks ?? []).map((t) =>
                    t.taskId === taskId && t.status === "running" ? { ...t, status: "stopped" } : t,
                  ),
                }));
              };

              const promotedTailId = () =>
                resolvePromotedTailErrorMessage({
                  messages: activeMessages(),
                  hasLiveError: Boolean(liveErrorBySession()[sessionId()]),
                  hasCredentialSwitchWait: Boolean(credentialSwitchWaitBySession()[sessionId()]),
                  isStreaming: isStreaming(),
                })?.id ?? null;

              return (
                <If
                  when={msg().errorRecord}
                  else={
                    <If
                      when={msg().systemCard}
                      else={
                        <If
                          when={msg().handoff}
                          else={
                            <If
                              when={msg().role === "user"}
                              else={
                                <AssistantMessageRow
                                  message={msg}
                                  sessionId={sessionId}
                                  matchCount={msgMatches}
                                  isCurrentMatch={isCurrentTarget}
                                  turnChanges={turnChanges}
                                  onToggleWorkGroup={() => toggleWorkGroup(msg().id)}
                                  onToggleThinking={() => toggleThinking(msg().id)}
                                  onToggleTool={(toolCallId) => toggleToolCall(msg().id, toolCallId)}
                                  onUndoOrReapplyTurnChanges={(reverse) =>
                                    undoOrReapplyTurnChanges(sessionId(), msg().id, reverse)
                                  }
                                  onResolveApproval={(decision) => resolveApproval(msg().id, decision)}
                                  onFork={() => handleFork(msg().id)}
                                  onAddToChat={handleAddLinkToChat}
                                  onDelete={() => handleDeleteMessage(msg().id)}
                                  onOpenGeneratedFile={openGeneratedFile}
                                  onOpenAgentTaskPanel={openAgentTaskPanel}
                                  onStopAgentTask={stopAgentTask}
                                  onSelectionChange={handleSelectionChange}
                                />
                              }
                            >
                              <UserMessageBubble
                                message={msg}
                                sessionId={sessionId}
                                isFirstUser={isFirstUser}
                                isLastUser={isLastUser}
                                isEditing={isEditing}
                                sessionRunning={isStreaming}
                                matchCount={msgMatches}
                                isCurrentMatch={isCurrentTarget}
                                editDraft={editingMessageDraft}
                                onEditDraftChange={(val) => editingMessageDraft.set(val)}
                                onEditSubmittingChange={(busy) => editingMessageSubmitting.set(busy)}
                                rollbackHint={() => rollbackHintForUserMessage(msg().id)}
                                onStartEdit={(initialVisible) => {
                                  editingMessageId.set(msg().id);
                                  editingMessageDraft.set(initialVisible);
                                }}
                                onCancelEdit={() => {
                                  editingMessageId.set(null);
                                  editingMessageDraft.set("");
                                }}
                                onCommitEdit={async (submission) => {
                                  await editLastUserMessageAndResend(
                                    sessionId(),
                                    msg().id,
                                    submission.text,
                                    submission.allowFileRestore ?? true,
                                    submission.quotesEncoded ? { quotesEncoded: true } : undefined,
                                  );
                                }}
                                onFork={() => handleFork(msg().id)}
                                onAddToChat={handleAddLinkToChat}
                                onRewind={() => {
                                  void openRewindPreview(sessionId(), msg().id);
                                }}
                                onDelete={() => handleDeleteMessage(msg().id)}
                                rewindInFlight={() => rewindPreviewModal()?.messageId === msg().id}
                                onSelectionChange={handleSelectionChange}
                                onLayout={({ bounds }) => {
                                  const id = msg().id;
                                  const top = Math.round(bounds.origin.y);
                                  const bottom = Math.round(bounds.origin.y + bounds.size.height);
                                  const prev = userMsgGeom.get(id);
                                  if (!prev || prev.top !== top || prev.bottom !== bottom) {
                                    userMsgGeom.set(id, { top, bottom });
                                    layoutVersion.set(layoutVersion() + 1);
                                  }
                                  if (pendingJumpTargetId === id) {
                                    pendingJumpTargetId = null;
                                    scrollToUserMessage(id, true);
                                  }
                                }}
                              />
                            </If>
                          }
                        >
                          {(handoff) => (
                            <SessionHandoffCard
                              testID={`solo-handoff-card-${msg().id}`}
                              handoff={handoff()}
                              onNavigate={(targetSessionId) => selectSoloSession(targetSessionId)}
                            />
                          )}
                        </If>
                      }
                    >
                      {(sysCard) => (
                        <SystemCard
                          testID={`solo-system-card-${msg().id}`}
                          cardType={sysCard().cardType}
                          data={sysCard().data}
                          sessionId={sessionId()}
                          onOpenSession={(targetSessionId) => selectSoloSession(targetSessionId)}
                        />
                      )}
                    </If>
                  }
                >
                  {(errRec) => (
                    <If
                      when={
                        !shouldSuppressInlineErrorCard({
                          msg: msg(),
                          isLastMessage:
                            activeMessages()[activeMessages().length - 1]?.id === msg().id,
                          hasLiveError: Boolean(liveErrorBySession()[sessionId()]),
                          promotedTailId: promotedTailId(),
                        })
                      }
                    >
                      <ErrorMessageCard
                        testID="error-message-card"
                        message={errRec().rawMessage}
                        reason={errRec().reason}
                        kind={errRec().kind}
                      />
                    </If>
                  )}
                </If>
              );
            }}
          </Each>
        </View>
      </Scroll>

      {/* Floating quote toolbar anchored to selected message text */}
      <SelectionQuoteButton
        anchor={selectionQuoteAnchor}
        viewportWidth={viewportWidth}
        viewportHeight={viewportHeight}
        onAddToChat={handleAddQuoteToChat}
        onAskInSideChat={handleAskQuoteInSideChat}
        onDismiss={() => selectionQuoteAnchor.set(null)}
      />

      {/* Mutually exclusive bottom pills: NewMessageIndicator has priority when unread > 0 */}
      <NewMessageIndicator
        visible={!nearBottom() && unreadCount() > 0}
        count={unreadCount()}
        onPress={jumpToBottom}
      />

      <JumpToBottomChip
        visible={showJumpDown() && unreadCount() === 0 && !nearBottom()}
        onPress={jumpToBottom}
      />

      {/* Left-edge prompt navigation rail (deduplicates PrevMessageJumpChip when eligible) */}
      <If when={messageNavRailEnabled()}>
        <MessageNavRail
          entries={navRailEntries}
          containerWidth={viewportWidth}
          containerHeight={viewportHeight}
          contentMaxWidth={STREAM_CONTENT_MAX_WIDTH}
          activeId={navRailActiveId}
          visibleRange={navRailVisibleRange}
          scrollActivityTick={scrollActivityTick}
          resetKey={sessionId}
          onJump={(messageId) => scrollToUserMessage(messageId, true)}
          onNavCoverageChange={(covers) => {
            if (navRailCoversNav() !== covers) navRailCoversNav.set(covers);
          }}
        />
      </If>

      {/* Top-right floating chip stack: hosts PrevMessageJumpChip when nav rail is absent */}
      <If when={prevDisplayId() !== null}>
        <TopRightChipStack>
          <PrevMessageJumpChip preview={prevPreview()} onPress={handleJumpToPrevUserMsg} />
        </TopRightChipStack>
      </If>
    </View>
  );
}
