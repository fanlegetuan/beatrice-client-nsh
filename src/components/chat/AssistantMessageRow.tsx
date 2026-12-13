/**
 * AssistantMessageRow — assistant message row inside SoloMessageStream combining
 * avatar header, WorkGroupBlock, MarkdownRenderer, TurnChangesCard, approval card,
 * and hover-revealed MessageActionBar (`align="left"`).
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/AssistantMessage.tsx
 *   - client/apps/desktop/src/renderer/components/chat/MessageActionBar.tsx
 */
import { Image, Text, View, computed, signal } from "nsh";
import { Button, type TextViewSelectionEvent } from "nsh/base";
import { tr } from "../../i18n";
import { sendSoloMessage } from "../../state/appStore";
import type { TurnChangesRecord } from "../../state/soloInteractionStore";
import { SPACE } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { SoloMessage } from "../../transport/types";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";
import { showToast } from "../ui";
import { WorkGroupBlock, hasWorkContent } from "../../features/solo/WorkGroupBlock";
import { openImageLightbox } from "../../state/lightboxStore";
import { AgentTaskCard } from "./AgentTaskCard";
import { ChatAudioCard } from "./ChatAudioCard";
import { ChatImageView, ChatVideoView, VideoSitePreview } from "./ChatMediaViews";
import { GeneratedFilesCard } from "./GeneratedFilesCard";
import {
  ProjectLinkChip,
  SessionLinkChip,
  SettingsLinkChip,
  handleChatDeepLinkPress,
} from "./InlineLinkChips";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { MessageActionBar } from "./MessageActionBar";
import { RichAnswer } from "./RichAnswer";
import { InlinePlanCard } from "./TodoListCard";
import { deriveGeneratedFilesFromToolCalls } from "./chatCardsModel";
import { findLinkifyMatches, stripMarkdownCodeSpansAndFences } from "./inlineChipsModel";
import { buildMessageDeepLink } from "./messageActionBarModel";
import { hasRichAnswer, richAnswerText, splitRichAnswer } from "./richAnswerModel";

export interface AssistantMessageRowProps {
  message: () => SoloMessage;
  sessionId: () => string;
  matchCount: () => number;
  isCurrentMatch: () => boolean;
  turnChanges: () => TurnChangesRecord | undefined;
  onToggleWorkGroup: () => void;
  onToggleThinking: () => void;
  onToggleTool: (toolCallId: string) => void;
  onUndoOrReapplyTurnChanges: (reverse: boolean) => Promise<{ ok: boolean; message: string }>;
  onResolveApproval: (decision: "approved" | "approved_session" | "denied") => Promise<void>;
  onFork: () => void;
  onAddToChat: (deepLink: string) => void;
  onDelete: () => Promise<void>;
  onOpenGeneratedFile?: (path: string) => void;
  onOpenAgentTaskPanel?: (tab: "subagents" | "tasks", taskId: string) => void;
  onStopAgentTask?: (taskId: string, isSubagent: boolean) => Promise<void> | void;
  onSelectionChange?: (event: TextViewSelectionEvent) => void;
}

export function AssistantMessageRow(props: AssistantMessageRowProps) {
  const tokens = () => activeTheme().tokens;
  const dark = () => activeTheme().type === "dark";
  const hovered = signal(false);

  const deepLink = () => {
    const sid = props.sessionId();
    return sid ? buildMessageDeepLink(sid, props.message().id) : undefined;
  };

  const imageGallery = () =>
    (props.message().mediaItems ?? [])
      .filter((item): item is Extract<typeof item, { kind: "image" }> => item.kind === "image")
      .map((item) => ({ src: item.src, title: item.filename }));

  const contentParts = computed(() => splitRichAnswer(props.message().content));
  const hasRichBlock = computed(() => contentParts().some((part) => part.kind === "rich"));
  const deepLinkChips = computed(() =>
    findLinkifyMatches(stripMarkdownCodeSpansAndFences(props.message().content)).filter(
      (m): m is Extract<typeof m, { kind: "session" | "project" | "settings" }> =>
        m.kind === "session" || m.kind === "project" || m.kind === "settings",
    ),
  );
  const copyPlainText = computed(() => {
    const raw = props.message().content;
    return hasRichAnswer(raw) ? richAnswerText(raw) : raw;
  });

  return (
    <View
      testID="solo-msg-assistant"
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        width: "100%",
        minWidth: 0,
        gap: 10,
        ...(props.matchCount() > 0
          ? {
              padding: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: props.isCurrentMatch() ? tokens().accentBg : tokens().borderDefault,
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
        <If when={props.matchCount() > 0}>
          <View
            testID={`find-match-badge-${props.message().id}`}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: 6,
              backgroundColor: props.isCurrentMatch() ? tokens().accentBg : tokens().accentSoft,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: props.isCurrentMatch() ? tokens().accentFg : tokens().textPrimary,
              }}
            >
              {`${props.matchCount()} ${tr("find.matchBadge")}`}
            </Text>
          </View>
        </If>
        <If when={Boolean(props.message().streaming)}>
          <Text style={{ fontSize: 12, color: tokens().info }}>{tr("solo.streaming")}</Text>
        </If>
      </View>

      {/* Upstream order: the turn's work (thinking + tools) folds into one group above the reply. */}
      <If when={hasWorkContent(props.message())}>
        <WorkGroupBlock
          message={props.message()}
          onToggleGroup={props.onToggleWorkGroup}
          onToggleThinking={props.onToggleThinking}
          onToggleTool={props.onToggleTool}
        />
      </If>

      <If when={(props.message().inlinePlanTodos?.length ?? 0) > 0}>
        <InlinePlanCard
          testID={`solo-inline-plan-${props.message().id}`}
          todos={props.message().inlinePlanTodos ?? []}
          animated={Boolean(props.message().streaming)}
        />
      </If>

      <If when={(props.message().agentTasks?.length ?? 0) > 0}>
        <View style={{ width: "100%", gap: 6 }}>
          <Each of={props.message().agentTasks ?? []} key={(t) => t.taskId}>
            {(task) => {
              const isSub = () =>
                task().taskType !== "local_workflow" && task().taskType !== "local_bash";
              return (
                <AgentTaskCard
                  task={task()}
                  onOpenPanel={props.onOpenAgentTaskPanel}
                  onStop={
                    props.onStopAgentTask
                      ? (taskId) => props.onStopAgentTask!(taskId, isSub())
                      : undefined
                  }
                />
              );
            }}
          </Each>
        </View>
      </If>

      <If when={props.message().content.length > 0 || Boolean(props.message().streaming)}>
        <If
          when={hasRichBlock()}
          else={
            <MarkdownRenderer
              testID={`solo-textview-${props.message().id}`}
              content={props.message().content}
              isStreaming={Boolean(props.message().streaming)}
              onLinkPress={({ url }) => handleChatDeepLinkPress(url)}
              onImagePress={({ image }) => openImageLightbox(image.src, image.alt || "Image")}
              onSelectionChange={props.onSelectionChange}
            />
          }
        >
          <View style={{ width: "100%", minWidth: 0, gap: SPACE["3"] }}>
            <Each
              of={contentParts().map((part, idx) => ({ part, idx }))}
              key={(entry) => entry.part.key}
            >
              {(entry) => (
                <If
                  when={entry().part.kind === "rich"}
                  else={
                    <MarkdownRenderer
                      testID={entry().idx === 0 ? `solo-textview-${props.message().id}` : undefined}
                      content={entry().part.source}
                      isStreaming={Boolean(props.message().streaming)}
                      onLinkPress={({ url }) => handleChatDeepLinkPress(url)}
                      onImagePress={({ image }) => openImageLightbox(image.src, image.alt || "Image")}
                      onSelectionChange={props.onSelectionChange}
                    />
                  }
                >
                  <RichAnswer
                    testID={`solo-rich-answer-${props.message().id}-${entry().part.key}`}
                    source={entry().part.source}
                    complete={entry().part.complete || !props.message().streaming}
                    stateKey={`${props.sessionId()}:${props.message().id}:${entry().part.key}`}
                    onSendMessage={(text) =>
                      sendSoloMessage(text, { literalText: true, independent: true }).then(
                        () => true,
                        () => false,
                      )
                    }
                  />
                </If>
              )}
            </Each>
          </View>
        </If>
      </If>

      <If when={deepLinkChips().length > 0}>
        <View
          testID={`solo-assistant-deeplinks-${props.message().id}`}
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}
        >
          <Each
            of={deepLinkChips().map((m, idx) => ({ m, idx }))}
            key={(e) => `${e.idx}-${e.m.href}`}
          >
            {(entry) => (
              <View>
                <If when={entry().m.kind === "session"}>
                  <SessionLinkChip href={entry().m.href} label={entry().m.label} />
                </If>
                <If when={entry().m.kind === "project"}>
                  <ProjectLinkChip href={entry().m.href} label={entry().m.label} />
                </If>
                <If when={entry().m.kind === "settings"}>
                  <SettingsLinkChip href={entry().m.href} label={entry().m.label} />
                </If>
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={(props.message().mediaItems?.length ?? 0) > 0}>
        <View testID={`solo-media-list-${props.message().id}`} style={{ width: "100%", gap: SPACE["2.5"] }}>
          <Each of={props.message().mediaItems ?? []} key={(item) => item.id}>
            {(item) => {
              const cur = () => item();
              const imgIndex = () => {
                const target = cur();
                if (target.kind !== "image") return 0;
                return Math.max(0, imageGallery().findIndex((g) => g.src === target.src));
              };
              return (
                <View style={{ width: "100%", minWidth: 0 }}>
                  <If when={cur().kind === "image"}>
                    <ChatImageView
                      testID={`solo-media-image-${cur().id}`}
                      src={cur().kind === "image" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "image" }>).src : ""}
                      filename={cur().kind === "image" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "image" }>).filename : ""}
                      variant={
                        cur().kind === "image"
                          ? ((cur() as Extract<ReturnType<typeof cur>, { kind: "image" }>).variant ?? "tool-output")
                          : "tool-output"
                      }
                      workspaceRelPath={
                        cur().kind === "image"
                          ? (cur() as Extract<ReturnType<typeof cur>, { kind: "image" }>).workspaceRelPath
                          : undefined
                      }
                      gallery={imageGallery()}
                      galleryIndex={imgIndex()}
                      onRevealInFiles={props.onOpenGeneratedFile}
                    />
                  </If>
                  <If when={cur().kind === "video"}>
                    <ChatVideoView
                      testID={`solo-media-video-${cur().id}`}
                      src={cur().kind === "video" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "video" }>).src : ""}
                      filename={cur().kind === "video" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "video" }>).filename : ""}
                      poster={cur().kind === "video" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "video" }>).poster : undefined}
                    />
                  </If>
                  <If when={cur().kind === "audio"}>
                    <ChatAudioCard
                      testID={`solo-media-audio-${cur().id}`}
                      track={
                        cur().kind === "audio"
                          ? (cur() as Extract<ReturnType<typeof cur>, { kind: "audio" }>).track
                          : { audioUrl: "" }
                      }
                    />
                  </If>
                  <If when={cur().kind === "video-site"}>
                    <VideoSitePreview
                      testID={`solo-media-site-${cur().id}`}
                      src={cur().kind === "video-site" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "video-site" }>).src : ""}
                      title={cur().kind === "video-site" ? (cur() as Extract<ReturnType<typeof cur>, { kind: "video-site" }>).title : ""}
                    />
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </If>

      <If
        when={
          ((props.message().generatedFiles?.length ?? 0) > 0
            ? props.message().generatedFiles!
            : deriveGeneratedFilesFromToolCalls(props.message().toolCalls)
          ).length > 0
        }
      >
        <GeneratedFilesCard
          testID={`solo-generated-files-${props.message().id}`}
          files={
            (props.message().generatedFiles?.length ?? 0) > 0
              ? props.message().generatedFiles!
              : deriveGeneratedFilesFromToolCalls(props.message().toolCalls)
          }
          onOpenFile={props.onOpenGeneratedFile}
        />
      </If>

      <If when={props.turnChanges() && props.turnChanges()!.files.length > 0}>
        <View
          testID={`solo-turn-changes-${props.message().id}`}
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
                {`${tr("solo.turnChanges.title")} (${props.turnChanges()!.files.length})`}
              </Text>
            </View>
            <Button
              testID={`solo-turn-changes-undo-${props.message().id}`}
              onPress={() => {
                void props.onUndoOrReapplyTurnChanges(!props.turnChanges()!.undone).then((res) => {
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
                {props.turnChanges()!.undone ? tr("solo.turnChanges.reapply") : tr("solo.turnChanges.undo")}
              </Text>
            </Button>
          </View>
          <View style={{ gap: 2 }}>
            <Each of={props.turnChanges()!.files} key={(f) => f.path}>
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

      <If when={props.message().approval}>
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
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{apr().commandOrPath}</Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{apr().reason}</Text>
            <If
              when={apr().status === "pending"}
              else={
                <Text
                  testID="solo-approval-status"
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: apr().status === "denied" ? tokens().destructive : tokens().success,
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
                    void props.onResolveApproval("approved");
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: tokens().success,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                    }}
                  >
                    {tr("solo.approve")}
                  </Text>
                </Button>
                <Button
                  testID="solo-approve-session-btn"
                  onPress={() => {
                    void props.onResolveApproval("approved_session");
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
                    void props.onResolveApproval("denied");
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

      {/* Upstream AssistantMessage.tsx:441: preserve min-h-6 (24px) during streaming without mounting controls. */}
      <View style={{ minHeight: SPACE["6"], justifyContent: "center" }}>
        <If when={!props.message().streaming}>
          <MessageActionBar
            testID={`solo-msg-actions-${props.message().id}`}
            createdAt={props.message().createdAt}
            copyText={copyPlainText()}
            copyLinkText={deepLink()}
            align="left"
            hovered={hovered}
            onFork={props.onFork}
            onAddToChat={
              deepLink()
                ? () => {
                    const link = deepLink();
                    if (link) props.onAddToChat(link);
                  }
                : undefined
            }
            onDelete={props.onDelete}
            usage={props.message().usage}
            copyTestID={`solo-msg-copy-${props.message().id}`}
            forkTestID={`solo-msg-fork-${props.message().id}`}
            moreTestID={`solo-msg-more-${props.message().id}`}
            addToChatTestID={`solo-msg-add-to-chat-${props.message().id}`}
            copyLinkTestID={`solo-msg-copy-link-${props.message().id}`}
            deleteTestID={`solo-msg-delete-${props.message().id}`}
          />
        </If>
      </View>
    </View>
  );
}
