/**
 * UserMessageBubble — right-aligned user chat bubble with QuoteChip parsing,
 * long-message auto-collapse (>14 visual lines → 10-line clamp), inline
 * UserMessageEditBox, and hover-revealed MessageActionBar.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/UserMessage.tsx
 *   - Bubble geometry: max-w-[520px], rounded-xl (12px), border-[var(--msg-user-border)],
 *     bg-[var(--msg-user-bg)], px-4 py-3 (16px × 12px), CHAT_BODY_CLASS (15px / 24px).
 */
import { Text, View, computed, signal, type Bounds } from "nsh";
import { Button, type TextViewSelectionEvent } from "nsh/base";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { SoloMessage } from "../../transport/types";
import { Icon } from "../Icon";
import { openImageLightbox } from "../../state/lightboxStore";
import { ChatImageView } from "./ChatMediaViews";
import {
  ProjectLinkChip,
  SentAgentReferenceChip,
  SessionLinkChip,
  SettingsLinkChip,
  UserMessageImageLink,
  UserMessageUrlLink,
  handleChatDeepLinkPress,
} from "./InlineLinkChips";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { MessageActionBar } from "./MessageActionBar";
import { QuoteChip } from "./QuoteChip";
import { UserMessageEditBox, type EditRollbackHint, type UserMessageEditSubmission } from "./UserMessageEditBox";
import {
  hasExplicitQuoteMarkers,
  joinChatQuoteTextSegments,
  parseChatQuoteSegments,
  stripChatQuoteMarkerLines,
} from "./chatQuotesModel";
import {
  findLinkifyMatches,
  splitUserMessageInlineSegments,
  stripAgentReferenceSpans,
} from "./inlineChipsModel";
import {
  LONG_USER_MESSAGE_COLLAPSED_LINES,
  buildMessageDeepLink,
  shouldAutoCollapseUserMessageContent,
} from "./messageActionBarModel";

/** Upstream `UserMessage.tsx:1447-1448`: view bubble max-w-[488px], inline edit box max-w-[720px]. */
const USER_BUBBLE_MAX_WIDTH = 488;
const USER_EDIT_MAX_WIDTH = 720;
/** 10 lines × 24px line height (`line-clamp-10` with `CHAT_BODY_CLASS` 15px / 1.6). */
const COLLAPSED_BODY_MAX_HEIGHT = LONG_USER_MESSAGE_COLLAPSED_LINES * 24;

export interface UserMessageBubbleProps {
  message: () => SoloMessage;
  sessionId: () => string;
  isFirstUser: () => boolean;
  isLastUser: () => boolean;
  isEditing: () => boolean;
  sessionRunning: () => boolean;
  matchCount: () => number;
  isCurrentMatch: () => boolean;
  editDraft: () => string;
  onEditDraftChange: (value: string) => void;
  onEditSubmittingChange?: (submitting: boolean) => void;
  rollbackHint?: () => EditRollbackHint;
  onStartEdit: (initialVisibleText: string) => void;
  onCancelEdit: () => void;
  onCommitEdit: (submission: UserMessageEditSubmission) => Promise<void>;
  onFork: () => void;
  onAddToChat: (deepLink: string) => void;
  onRewind: () => void;
  onDelete: () => Promise<void>;
  rewindInFlight?: () => boolean;
  onSelectionChange?: (event: TextViewSelectionEvent) => void;
  onLayout?: (event: { bounds: Bounds }) => void;
}

export function UserMessageBubble(props: UserMessageBubbleProps) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);
  const longMessageExpanded = signal(false);

  const quotesEnabled = computed(
    () => Boolean(props.message().quotesEncoded) || hasExplicitQuoteMarkers(props.message().content),
  );
  const quoteSegments = computed(() =>
    quotesEnabled() ? parseChatQuoteSegments(props.message().content) : [],
  );
  const inlineQuoteCount = computed(() =>
    quoteSegments().filter((seg) => seg.kind === "quote").length,
  );
  const visibleCopyText = computed(() =>
    quotesEnabled() ? stripChatQuoteMarkerLines(props.message().content) : props.message().content,
  );
  // Upstream UserMessage.tsx: quoted snippets collapse into 1-line QuoteChips, so measure only non-quote prose.
  const collapseMeasureBody = computed(() =>
    inlineQuoteCount() > 0 ? joinChatQuoteTextSegments(quoteSegments()) : visibleCopyText(),
  );
  const shouldCollapse = computed(() =>
    shouldAutoCollapseUserMessageContent(collapseMeasureBody()),
  );
  const isCollapsed = () => shouldCollapse() && !longMessageExpanded();

  const attachedImages = computed(() =>
    (props.message().mediaItems ?? []).filter(
      (item): item is Extract<typeof item, { kind: "image" }> => item.kind === "image",
    ),
  );
  const attachedGallery = computed(() =>
    attachedImages().map((img) => ({ src: img.src, title: img.filename })),
  );

  const deepLink = () => {
    const sid = props.sessionId();
    const mid = props.message().id;
    return sid && mid ? buildMessageDeepLink(sid, mid) : undefined;
  };

  const bubbleBg = () =>
    withBackdropAlpha(themeColor("msg-user-bg", tokens().surfaceCard), wallpaperMode(), "f0");
  const bubbleBorder = () =>
    props.matchCount() > 0
      ? props.isCurrentMatch()
        ? tokens().accentBg
        : themeColor("border-default", tokens().borderDefault)
      : themeColor("msg-user-border", tokens().borderSubtle);

  return (
    <View
      testID={`solo-user-row-${props.message().id}`}
      onLayout={props.onLayout}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        alignSelf: "flex-end",
        width: props.isEditing() ? "100%" : undefined,
        maxWidth: props.isEditing() ? USER_EDIT_MAX_WIDTH : USER_BUBBLE_MAX_WIDTH,
        minWidth: 0,
        gap: SPACE["2"],
      }}
    >
      <If
        when={props.isEditing()}
        else={
          <>
            <If when={attachedImages().length > 0}>
              <View
                testID={`solo-user-images-${props.message().id}`}
                style={{
                  alignSelf: "flex-end",
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "flex-end",
                  gap: SPACE["2"],
                }}
              >
                <Each
                  of={attachedImages().map((img, idx) => ({ img, idx }))}
                  key={(entry) => entry.img.id}
                >
                  {(entry) => (
                    <ChatImageView
                      testID={`solo-user-image-${entry().img.id}`}
                      src={entry().img.src}
                      filename={entry().img.filename}
                      variant={entry().img.variant ?? "user-attached"}
                      workspaceRelPath={entry().img.workspaceRelPath}
                      gallery={attachedGallery()}
                      galleryIndex={entry().idx}
                    />
                  )}
                </Each>
              </View>
            </If>

            <View
              testID="solo-msg-user"
              style={{
                minWidth: 0,
                maxWidth: "100%",
                paddingHorizontal: SPACE["4"],
                paddingVertical: SPACE["3"],
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: bubbleBorder(),
                backgroundColor: bubbleBg(),
                gap: SPACE["1.5"],
              }}
            >
              <If when={props.matchCount() > 0}>
                <View
                  testID={`find-match-badge-${props.message().id}`}
                  style={{
                    alignSelf: "flex-end",
                    paddingHorizontal: SPACE["1.5"],
                    paddingVertical: 1,
                    borderRadius: RADIUS.md,
                    backgroundColor: props.isCurrentMatch() ? tokens().accentBg : tokens().accentSoft,
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      fontWeight: WEIGHT.semibold,
                      color: props.isCurrentMatch() ? tokens().accentFg : tokens().textPrimary,
                    }}
                  >
                    {`${props.matchCount()} ${tr("find.matchBadge")}`}
                  </Text>
                </View>
              </If>

              <If when={(props.message().agentReferences?.length ?? 0) > 0}>
                <View
                  testID={`solo-user-refs-${props.message().id}`}
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: SPACE["1.5"],
                  }}
                >
                  <Each
                    of={(props.message().agentReferences ?? []).map((ref, idx) => ({ ref, idx }))}
                    key={(e) => `${e.idx}-${e.ref.kind}-${e.ref.href}`}
                  >
                    {(entry) => (
                      <SentAgentReferenceChip
                        testID={`solo-user-ref-${props.message().id}-${entry().idx}`}
                        reference={entry().ref}
                      />
                    )}
                  </Each>
                </View>
              </If>

              <View
                style={
                  isCollapsed()
                    ? { maxHeight: COLLAPSED_BODY_MAX_HEIGHT, overflow: "hidden", minWidth: 0 }
                    : { minWidth: 0 }
                }
              >
                {(() => {
                  const renderUserTextSegment = (
                    rawText: () => string,
                    segPrefix: string,
                    testID?: string,
                  ) => (
                    <If
                      when={findLinkifyMatches(rawText()).length > 0}
                      else={
                        <MarkdownRenderer
                          testID={testID}
                          content={rawText()}
                          onLinkPress={({ url }) => handleChatDeepLinkPress(url)}
                          onImagePress={({ image }) => openImageLightbox(image.src, image.alt || "Image")}
                          onSelectionChange={props.onSelectionChange}
                        />
                      }
                    >
                      <View
                        testID={testID}
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: SPACE["1"],
                          minWidth: 0,
                        }}
                      >
                        <Each
                          of={splitUserMessageInlineSegments(rawText()).map((seg, idx) => ({
                            seg,
                            idx,
                          }))}
                          key={(e) => `${segPrefix}-${e.idx}-${e.seg.kind}`}
                        >
                          {(entry) => {
                            const s = () => entry().seg;
                            return (
                              <View style={{ maxWidth: "100%" }}>
                                <If when={s().kind === "text"}>
                                  <Text
                                    style={{
                                      fontSize: FONT["15"],
                                      lineHeight: 24,
                                      color: themeColor("msg-user-text", tokens().textPrimary),
                                    }}
                                  >
                                    {s().kind === "text"
                                      ? (s() as Extract<ReturnType<typeof s>, { kind: "text" }>).text
                                      : ""}
                                  </Text>
                                </If>
                                <If when={s().kind === "url"}>
                                  <UserMessageUrlLink
                                    testID={`user-url-${segPrefix}-${entry().idx}`}
                                    url={
                                      s().kind === "url"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "url" }>).url
                                        : ""
                                    }
                                  />
                                </If>
                                <If when={s().kind === "img"}>
                                  <UserMessageImageLink
                                    testID={`user-img-link-${segPrefix}-${entry().idx}`}
                                    path={
                                      s().kind === "img"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "img" }>).path
                                        : ""
                                    }
                                  />
                                </If>
                                <If when={s().kind === "session"}>
                                  <SessionLinkChip
                                    testID={`user-session-chip-${segPrefix}-${entry().idx}`}
                                    href={
                                      s().kind === "session"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "session" }>).href
                                        : ""
                                    }
                                    label={
                                      s().kind === "session"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "session" }>).label
                                        : undefined
                                    }
                                  />
                                </If>
                                <If when={s().kind === "project"}>
                                  <ProjectLinkChip
                                    testID={`user-project-chip-${segPrefix}-${entry().idx}`}
                                    href={
                                      s().kind === "project"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "project" }>).href
                                        : ""
                                    }
                                    label={
                                      s().kind === "project"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "project" }>).label
                                        : undefined
                                    }
                                  />
                                </If>
                                <If when={s().kind === "settings"}>
                                  <SettingsLinkChip
                                    testID={`user-settings-chip-${segPrefix}-${entry().idx}`}
                                    href={
                                      s().kind === "settings"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "settings" }>).href
                                        : undefined
                                    }
                                    label={
                                      s().kind === "settings"
                                        ? (s() as Extract<ReturnType<typeof s>, { kind: "settings" }>).label
                                        : undefined
                                    }
                                  />
                                </If>
                              </View>
                            );
                          }}
                        </Each>
                      </View>
                    </If>
                  );

                  const bodyContent = () =>
                    stripAgentReferenceSpans(
                      props.message().content,
                      props.message().agentReferences,
                    );

                  return (
                    <If
                      when={inlineQuoteCount() > 0}
                      else={renderUserTextSegment(
                        bodyContent,
                        props.message().id,
                        `solo-textview-${props.message().id}`,
                      )}
                    >
                      <View style={{ gap: SPACE["1.5"], minWidth: 0 }}>
                        <Each
                          of={quoteSegments().map((segment, index) => ({ segment, index }))}
                          key={(entry) => `${entry.index}-${entry.segment.kind}`}
                        >
                          {(entry) => {
                            const textOf = () => {
                              const s = entry().segment;
                              return s.kind === "text"
                                ? stripAgentReferenceSpans(s.text, props.message().agentReferences)
                                : "";
                            };
                            const quoteOf = () => {
                              const s = entry().segment;
                              return s.kind === "quote" ? s.quote : { text: "" };
                            };
                            return (
                              <If
                                when={entry().segment.kind === "quote"}
                                else={renderUserTextSegment(
                                  textOf,
                                  `${props.message().id}-q${entry().index}`,
                                )}
                              >
                                <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
                                  <QuoteChip quote={quoteOf()} />
                                </View>
                              </If>
                            );
                          }}
                        </Each>
                      </View>
                    </If>
                  );
                })()}
              </View>

              <If when={shouldCollapse()}>
                <Button
                  testID={`solo-user-collapse-${props.message().id}`}
                  onPress={() => longMessageExpanded.set(!longMessageExpanded())}
                  hoverStyle={{ opacity: 0.9 }}
                  focusVisibleStyle={{ borderWidth: 1, borderColor: themeColor("focus-ring", tokens().accentBg) }}
                  style={{
                    alignSelf: "flex-start",
                    marginTop: SPACE["1"],
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1"],
                    borderRadius: RADIUS.full,
                    paddingHorizontal: SPACE["1"],
                    paddingVertical: SPACE["0.5"],
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: WEIGHT.medium,
                      lineHeight: 20,
                      color: themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {longMessageExpanded()
                      ? tr("chat.userMessage.collapseLongMessage")
                      : tr("chat.userMessage.expandLongMessage")}
                  </Text>
                  <Icon
                    name={longMessageExpanded() ? "chevron-up" : "chevron-down"}
                    size={13}
                    color={themeColor("text-secondary", tokens().textSecondary)}
                  />
                </Button>
              </If>
            </View>

            <MessageActionBar
              testID={`solo-user-actions-${props.message().id}`}
              createdAt={props.message().createdAt}
              copyText={visibleCopyText()}
              copyLinkText={deepLink()}
              align="right"
              hovered={hovered}
              onFork={!props.isFirstUser() ? props.onFork : undefined}
              onAddToChat={
                deepLink()
                  ? () => {
                      const link = deepLink();
                      if (link) props.onAddToChat(link);
                    }
                  : undefined
              }
              onEdit={
                props.isLastUser()
                  ? () => props.onStartEdit(visibleCopyText())
                  : undefined
              }
              editInMenu={props.sessionRunning()}
              onRewind={!props.isFirstUser() ? props.onRewind : undefined}
              rewindInFlight={props.rewindInFlight?.() ?? false}
              onDelete={props.onDelete}
              copyTestID={`solo-msg-copy-${props.message().id}`}
              forkTestID={`solo-msg-fork-${props.message().id}`}
              editTestID={`solo-msg-edit-${props.message().id}`}
              moreTestID={`solo-msg-more-${props.message().id}`}
              addToChatTestID={`solo-msg-add-to-chat-${props.message().id}`}
              copyLinkTestID={`solo-msg-copy-link-${props.message().id}`}
              rewindTestID={`solo-msg-rewind-${props.message().id}`}
              deleteTestID={`solo-msg-delete-${props.message().id}`}
            />
          </>
        }
      >
        <UserMessageEditBox
          initialText={visibleCopyText()}
          initialSubmitText={quotesEnabled() ? props.message().content : undefined}
          quotesEncoded={quotesEnabled()}
          value={props.editDraft}
          onChange={props.onEditDraftChange}
          rollbackHint={props.rollbackHint}
          onCancel={props.onCancelEdit}
          onCommit={props.onCommitEdit}
          onSubmittingChange={props.onEditSubmittingChange}
        />
      </If>
    </View>
  );
}
