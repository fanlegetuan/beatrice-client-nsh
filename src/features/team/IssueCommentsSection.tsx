import { Text, View, signal } from "nsh";
import {
  Button,
  Input,
  RichEditor,
  StarterKit,
  TextView,
  createRichEditor,
  markdown,
  toggleList,
  toggleMark,
} from "nsh/base";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  openIssue,
  postTeamComment,
  refreshCurrentCredentials,
  teamCommentComposing,
} from "../../state/appStore";
import { mutateCommentP2Action } from "../../state/teamP2Store";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueDetail } from "../../transport/types";
import { TeamMentionPalette } from "./TeamMentionPalette";

/** Issue comments thread (with inline edit, convert-to-sub-issue, delete) + RichEditor composer & searchable @ mention popover. */
export function IssueCommentsSection(props: { issue: () => TeamIssueDetail }) {
  const tokens = () => activeTheme().tokens;
  const editingCommentId = signal<string | null>(null);
  const editingCommentDraft = signal("");
  const mentionPopoverOpen = signal(false);
  const mentionQuery = signal("");

  const commentEditor = createRichEditor({
    extensions: [StarterKit],
    plugins: [markdown()],
  });

  const miniInputStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 13,
    color: tokens().textPrimary,
  });

  const mentionCandidates = () => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => e.display_name || e.name),
      ...Object.values(cat.members).map((m) => m.display_name || m.name),
    ].slice(0, 4);
  };

  async function handlePostComment(): Promise<void> {
    const md = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    if (!md) return;
    await postTeamComment(md);
    commentEditor.setContent("", "markdown");
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textSecondary }}>
          {tr("team.comments")}
        </Text>
        <Each of={props.issue().comments} key={(c) => c.id}>
          {(comment) => {
            const isEditingThis = () => editingCommentId() === comment().id;
            return (
              <View
                testID={`team-comment-${comment().id}`}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                    {resolveActorName(
                      props.issue().space_id || activeSpaceId(),
                      comment().author_type,
                      comment().author_id,
                      comment().author_name,
                    )}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                      {comment().created_at}
                    </Text>
                    <Button
                      testID={`team-comment-edit-${comment().id}`}
                      onPress={() => {
                        editingCommentId.set(comment().id);
                        editingCommentDraft.set(comment().content);
                      }}
                      style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("team.p2.edit")}</Text>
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
                      style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.toSubIssue")}</Text>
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
                      style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
                    </Button>
                  </View>
                </View>
                <If when={isEditingThis()}>
                  <View style={{ gap: 6 }}>
                    <Input
                      value={editingCommentDraft()}
                      multiline
                      onChange={({ value }) => editingCommentDraft.set(value)}
                      style={miniInputStyle()}
                    />
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <Button
                        onPress={async () => {
                          const text = editingCommentDraft().trim();
                          if (!text) return;
                          await mutateCommentP2Action(
                            connectionMode(),
                            credentials(),
                            {
                              kind: "edit",
                              commentId: comment().id,
                              content: text,
                              expectedRevision: comment().revision ?? 1,
                            },
                            refreshCurrentCredentials,
                          );
                          editingCommentId.set(null);
                          editingCommentDraft.set("");
                          await openIssue(props.issue().id);
                        }}
                        style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentBg }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("team.settings.save")}</Text>
                      </Button>
                      <Button
                        onPress={() => {
                          editingCommentId.set(null);
                          editingCommentDraft.set("");
                        }}
                        style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("common.cancel")}</Text>
                      </Button>
                    </View>
                  </View>
                </If>
                <If when={!isEditingThis()}>
                  <TextView markdown={comment().content} selectable />
                </If>
              </View>
            );
          }}
        </Each>
      </View>

      <View
        style={{
          padding: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "f0"),
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("team.richEditor")}
          </Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Button
              testID="team-rich-bold"
              onPress={() => commentEditor.run(toggleMark("bold"))}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>B</Text>
            </Button>
            <Button
              testID="team-rich-italic"
              onPress={() => commentEditor.run(toggleMark("italic"))}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>I</Text>
            </Button>
            <Button
              testID="team-rich-code"
              onPress={() => commentEditor.run(toggleMark("code"))}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{"</>"}</Text>
            </Button>
            <Button
              testID="team-rich-list"
              onPress={() => commentEditor.run(toggleList("bulletList", "listItem"))}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>List</Text>
            </Button>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={mentionCandidates()} key="index">
            {(name, idx) => (
              <Button
                testID={`team-mention-chip-${idx()}`}
                onPress={() => {
                  commentEditor.insertContent(`@${name()} `, "markdown");
                }}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().accentBg }}>{`@${name()}`}</Text>
              </Button>
            )}
          </Each>
          <Button
            testID="team-mention-popover-btn"
            onPress={() => {
              mentionPopoverOpen.set(!mentionPopoverOpen());
              mentionQuery.set("");
            }}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: mentionPopoverOpen() ? tokens().accentBg : tokens().borderSubtle,
              backgroundColor: mentionPopoverOpen() ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().accentBg }}>@…</Text>
          </Button>
          <Button
            testID="team-slash-done-btn"
            onPress={() => {
              commentEditor.insertContent("/done ", "markdown");
            }}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>/done</Text>
          </Button>
        </View>

        <If when={mentionPopoverOpen()}>
          <View style={{ gap: 6 }}>
            <Input
              testID="team-mention-filter-input"
              value={mentionQuery()}
              placeholder={tr("team.mention.heading")}
              onChange={({ value }) => mentionQuery.set(value)}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                backgroundColor: tokens().chatInputBg,
                fontSize: 13,
                color: tokens().textPrimary,
                placeholderColor: tokens().textTertiary,
              }}
            />
            <TeamMentionPalette
              open={mentionPopoverOpen()}
              query={mentionQuery()}
              testIDPrefix="team-comment-mention"
              onSelect={(handle) => {
                commentEditor.insertContent(`@${handle} `, "markdown");
                mentionPopoverOpen.set(false);
                mentionQuery.set("");
              }}
            />
          </View>
        </If>

        <If when={teamCommentComposing()}>
          <Text testID="team-ime-indicator" style={{ fontSize: 13, color: tokens().info }}>
            {tr("solo.imeComposing")}
          </Text>
        </If>

        <View
          style={{
            minHeight: 88,
            padding: 8,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
          }}
        >
          <RichEditor
            testID="team-comment-editor"
            editor={commentEditor}
            placeholder={tr("team.commentPlaceholder")}
            onCompositionChange={({ composing }) => teamCommentComposing.set(composing)}
            style={{ minHeight: 72 }}
          />
        </View>

        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <If when={connectionMode() === "demo"}>
            <Button
              testID="team-comment-seed-btn"
              onPress={() => {
                commentEditor.insertContent("确认 Windows IME 与 RichEditor 验证通过", "markdown");
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 14, color: tokens().textSecondary }}>插入示例文案</Text>
            </Button>
          </If>
          <Button
            testID="team-comment-submit-btn"
            onPress={() => {
              void handlePostComment();
            }}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: tokens().accentBg,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.submitComment")}
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
