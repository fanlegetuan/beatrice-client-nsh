import { Clipboard, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { MarkdownRenderer } from "../../components/chat/MarkdownRenderer";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  issuesById,
  openIssue,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { resolveOrReactTimelineComment } from "../../state/teamP1Store";
import { mutateCommentP2Action } from "../../state/teamP2Store";
import { spaceIssues } from "../../state/teamStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamCommentEntry, TeamIssueDetail } from "../../transport/types";
import { IssueCommentComposer, type ReplyTargetInfo } from "./IssueCommentComposer";
import {
  QUICK_EMOJI,
  buildIssueMinimapItems,
  displayMentions,
} from "./issueDetailModel";

export { IssueCommentComposer, type ReplyTargetInfo };

/**
 * Upstream `ThreadMinimap.tsx` + Threaded Comment list (Reply, Copy, Edit, Convert-to-sub-issue, Delete, Reactions).
 */
export function IssueCommentsThread(props: {
  issue: () => TeamIssueDetail;
  onReply: (target: ReplyTargetInfo) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const editingCommentId = signal<string | null>(null);
  const editingCommentDraft = signal("");
  const activeJumpId = signal<string>("overview");

  const subIssues = () => spaceIssues().filter((it) => it.parent_issue_id === props.issue().id);
  const subIssuesDone = () =>
    subIssues().filter((s) => s.status_category === "completed" || /done|closed|完成/i.test(s.status_name)).length;

  const visibleComments = () => props.issue().comments.filter((c) => !c.deleted_at);
  const minimap = () =>
    buildIssueMinimapItems({
      issueTitle: props.issue().title,
      subIssuesDone: subIssuesDone(),
      subIssuesTotal: subIssues().length,
      comments: visibleComments(),
    });

  const threadedRows = () => {
    const all = visibleComments();
    const byId = new Map(all.map((c) => [c.id, c]));
    const repliesByRoot = new Map<string, TeamCommentEntry[]>();
    const roots: TeamCommentEntry[] = [];
    for (const c of all) {
      const rootId =
        c.thread_root_id && byId.has(c.thread_root_id)
          ? c.thread_root_id
          : c.parent_id && byId.has(c.parent_id)
            ? c.parent_id
            : null;
      if (rootId && rootId !== c.id) {
        const list = repliesByRoot.get(rootId) ?? [];
        list.push(c);
        repliesByRoot.set(rootId, list);
      } else {
        roots.push(c);
      }
    }
    return roots.map((root) => ({ root, replies: repliesByRoot.get(root.id) ?? [] }));
  };

  const miniInputStyle = () => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["1.5"],
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
    backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
    fontSize: FONT["13"],
    color: themeColor("text-primary", tokens().textPrimary),
  });

  function renderCommentCard(comment: () => TeamCommentEntry, isReply = false) {
    const isEditingThis = () => editingCommentId() === comment().id;
    const authorLabel = () =>
      resolveActorName(
        props.issue().space_id || activeSpaceId(),
        comment().author_type === "system" ? "member" : comment().author_type,
        comment().author_id,
        comment().author_name,
      );
    const isHighlighted = () => activeJumpId() === comment().id;

    return (
      <View
        testID={`team-comment-${comment().id}`}
        style={{
          padding: isReply ? SPACE["2.5"] : SPACE["3"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: isHighlighted() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border", tokens().borderSubtle),
          backgroundColor: withBackdropAlpha(themeColor("surface-elevated", tokens().surfaceElevated), wallpaperMode(), "eb"),
          gap: SPACE["1.5"],
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: SPACE["1.5"] }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], minWidth: 0 }}>
            <Icon
              name={comment().author_type === "employee" ? "bot" : comment().author_type === "squad" ? "users" : "circle-user"}
              size={13}
              color={themeColor("accent-cta-bg", tokens().accentBg)}
            />
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {authorLabel()}
            </Text>
            <If when={Boolean(comment().resolved_at)}>
              <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE.px, borderRadius: RADIUS.full, backgroundColor: themeColor("accent", tokens().accentSoft) }}>
                <Text style={{ fontSize: FONT["10"], color: themeColor("text-secondary", tokens().textSecondary) }}>✓</Text>
              </View>
            </If>
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {comment().created_at}
            </Text>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1"] }}>
            <Button
              testID={`team-comment-reply-${comment().id}`}
              onPress={() => props.onReply({ id: comment().thread_root_id || comment().id, authorName: authorLabel() })}
              style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.comment.reply")}</Text>
            </Button>
            <Button
              testID={`team-comment-copy-${comment().id}`}
              onPress={() => {
                void Clipboard.writeText(comment().content).catch((err) => reportSilentError("team.comment.copy", err));
                showToast({ title: tr("team.comment.copied"), tone: "info" });
              }}
              style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.comment.copy")}</Text>
            </Button>
            <Button
              testID={`team-comment-edit-${comment().id}`}
              onPress={() => {
                editingCommentId.set(comment().id);
                editingCommentDraft.set(comment().content);
              }}
              style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.p2.edit")}</Text>
            </Button>
            <Button
              testID={`team-comment-subissue-${comment().id}`}
              onPress={async () => {
                const title = comment().content.replace(/\s+/g, " ").trim().slice(0, 72) || props.issue().title;
                const msg = await mutateCommentP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "convert-sub-issue", commentId: comment().id, title, parentId: props.issue().id },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("accent-cta-bg", tokens().accentBg) }}>{tr("team.p2.toSubIssue")}</Text>
            </Button>
            <Button
              testID={`team-comment-del-${comment().id}`}
              onPress={async () => {
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.deleteCommentConfirm"),
                  description: comment().content.slice(0, 60),
                  destructive: true,
                });
                if (!ok) return;
                const msg = await mutateCommentP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "delete", commentId: comment().id },
                  refreshCurrentCredentials,
                );
                await openIssue(props.issue().id);
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("destructive", tokens().destructive) }}>{tr("team.p2.delete")}</Text>
            </Button>
          </View>
        </View>

        <If when={isEditingThis()}>
          <View style={{ gap: SPACE["1.5"] }}>
            <Input value={editingCommentDraft()} multiline onChange={({ value }) => editingCommentDraft.set(value)} style={miniInputStyle()} />
            <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
              <Button
                onPress={async () => {
                  const text = editingCommentDraft().trim();
                  if (!text) return;
                  await mutateCommentP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "edit", commentId: comment().id, content: text, expectedRevision: comment().revision ?? 1 },
                    refreshCurrentCredentials,
                  );
                  editingCommentId.set(null);
                  editingCommentDraft.set("");
                  await openIssue(props.issue().id);
                }}
                style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
              </Button>
              <Button
                onPress={() => {
                  editingCommentId.set(null);
                  editingCommentDraft.set("");
                }}
                style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
              </Button>
            </View>
          </View>
        </If>

        <If when={!isEditingThis()}>
          <MarkdownRenderer content={displayMentions(comment().content)} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"], alignItems: "center" }}>
            <Each of={[...QUICK_EMOJI.slice(0, 4)]} key={(e) => e}>
              {(emoji) => {
                const count = () => comment().reactions?.[emoji()] ?? 0;
                const reacted = () => Boolean(comment().reacted_emojis?.includes(emoji()));
                return (
                  <Button
                    testID={`team-comment-react-${comment().id}-${emoji()}`}
                    onPress={async () => {
                      const em = emoji();
                      const removing = reacted();
                      const issId = props.issue().id;
                      const cmtId = comment().id;
                      await resolveOrReactTimelineComment(
                        connectionMode(),
                        credentials(),
                        issId,
                        cmtId,
                        { kind: "react", emoji: em, remove: removing },
                        refreshCurrentCredentials,
                      );
                      const curIssue = issuesById()[issId];
                      if (!curIssue) return;
                      issuesById.set({
                        ...issuesById(),
                        [issId]: {
                          ...curIssue,
                          comments: curIssue.comments.map((c) => {
                            if (c.id !== cmtId) return c;
                            const nextCounts = { ...(c.reactions ?? {}) };
                            const nextVal = Math.max(0, (nextCounts[em] ?? 0) + (removing ? -1 : 1));
                            if (nextVal > 0) nextCounts[em] = nextVal;
                            else delete nextCounts[em];
                            const prevMine = c.reacted_emojis ?? [];
                            const nextMine = removing
                              ? prevMine.filter((x) => x !== em)
                              : [...new Set([...prevMine, em])];
                            return { ...c, reactions: nextCounts, reacted_emojis: nextMine };
                          }),
                        },
                      });
                    }}
                    style={{
                      paddingHorizontal: SPACE["1.5"],
                      paddingVertical: SPACE.px,
                      borderRadius: RADIUS.full,
                      backgroundColor: reacted() || count() > 0 ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
                    }}
                  >
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {count() > 0 ? `${emoji()} ${count()}` : emoji()}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </If>
      </View>
    );
  }

  return (
    <View style={{ gap: SPACE["2.5"] }}>
      <If when={minimap().items.length > 1}>
        <View
          testID="team-issue-minimap"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: SPACE["1"],
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("team.detail.minimapLabel")}
          </Text>
          <Each of={minimap().railIndices.slice(0, 8)} key={(i) => String(i)}>
            {(itemIdx) => {
              const item = () => minimap().items[itemIdx()];
              const active = () => item() && activeJumpId() === item()!.id;
              return (
                <If when={item()}>
                  {(it) => (
                    <Button
                      testID={`team-minimap-item-${it().id}`}
                      onPress={() => activeJumpId.set(it().id)}
                      style={{
                        paddingHorizontal: SPACE["1.5"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.full,
                        backgroundColor: active() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text
                        style={{
                          fontSize: FONT["11"],
                          color: active() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("text-secondary", tokens().textSecondary),
                          maxWidth: 120,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {it().kind === "overview"
                          ? tr("team.detail.minimapOverview")
                          : it().kind === "subIssues"
                            ? `${tr("team.detail.minimapSubIssues")} ${it().label}`
                            : `${it().resolved ? "✓ " : ""}${it().label}`}
                      </Text>
                    </Button>
                  )}
                </If>
              );
            }}
          </Each>
        </View>
      </If>

      <View style={{ gap: SPACE["2"] }}>
        <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {`${tr("team.comments")} (${visibleComments().length})`}
        </Text>
        <Each of={threadedRows()} key={(row) => row.root.id}>
          {(row) => (
            <View style={{ gap: SPACE["1.5"] }}>
              {renderCommentCard(() => row().root, false)}
              <If when={row().replies.length > 0}>
                <View
                  testID={`team-comment-thread-${row().root.id}`}
                  style={{
                    marginLeft: SPACE["4"],
                    paddingLeft: SPACE["2.5"],
                    borderLeftWidth: 2,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    gap: SPACE["1.5"],
                  }}
                >
                  <Each of={row().replies} key={(rep) => rep.id}>
                    {(rep) => renderCommentCard(rep, true)}
                  </Each>
                </View>
              </If>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}

/** Combined Issue comments thread + rich composer (convenience wrapper for inline mode & harnesses). */
export function IssueCommentsSection(props: { issue: () => TeamIssueDetail }) {
  const replyTarget = signal<ReplyTargetInfo | null>(null);
  return (
    <View style={{ gap: SPACE["3.5"] }}>
      <IssueCommentsThread issue={props.issue} onReply={(t) => replyTarget.set(t)} />
      <IssueCommentComposer issue={props.issue} replyTarget={replyTarget} onClearReply={() => replyTarget.set(null)} />
    </View>
  );
}
