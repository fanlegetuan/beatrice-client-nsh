import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { showToast } from "../../components/ui";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  activeBlobPreviewMeta,
  activeHandoffPreview,
  activePrDiffPreview,
  activeRunTranscript,
  archivedInboxItems,
  inboxUnreadBySpace,
  inspectOrDeleteAttachmentAction,
  inspectTeamRunAction,
  issueChildDoneByIssue,
  issueReactionsByIssue,
  issueSnoozeByIssue,
  lastTriggerPreviewHint,
  loadIssueP2ExtrasAction,
  loadPrDiffAction,
  manageInboxP2Action,
  mutateCommentP2Action,
  previewHandoffAndTriggersAction,
  snoozeIssueInboxAction,
  spaceRunsFeed,
  toggleIssueReactionAction,
  updateIssueChildDoneAction,
} from "../../state/teamP2Store";
import { activeTheme } from "../../theme/themeStore";

/** Issue Detail P2 controls: Reactions, Snooze, PR Diff, Child-Done Override, Handoff Preview, Comment->Sub-issue, Run Transcript & Attachment Meta. */
export function IssueDetailP2Controls(props: { issueId: string; firstCommentId?: string; firstPrId?: string; firstRunId?: string }) {
  const tokens = () => activeTheme().tokens;
  const subIssueTitleDraft = signal("");
  const childDoneInstrDraft = signal("");
  const reactions = () => issueReactionsByIssue()[props.issueId] ?? {};
  const snooze = () => issueSnoozeByIssue()[props.issueId];
  const childDone = () => issueChildDoneByIssue()[props.issueId];

  return (
    <View
      testID="team-issue-p2-controls"
      style={{
        padding: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
        {(["👍", "🚀", "👀"] as const).map((emoji) => (
          <Button
            testID={`issue-react-${emoji}`}
            onPress={() =>
              void toggleIssueReactionAction(
                connectionMode(),
                credentials(),
                props.issueId,
                emoji,
                refreshCurrentCredentials,
              )
            }
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 12,
              backgroundColor: (reactions()[emoji] ?? 0) > 0 ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${emoji} ${reactions()[emoji] ?? 0}`}
            </Text>
          </Button>
        ))}

        <Button
          testID="issue-snooze-btn"
          onPress={async () => {
            const nextUntil = snooze()?.until ? null : new Date(Date.now() + 86_400_000).toISOString();
            await snoozeIssueInboxAction(connectionMode(), credentials(), props.issueId, nextUntil, refreshCurrentCredentials);
            showToast({ title: nextUntil ? "Snoozed for 24h" : "Unsnoozed", tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
            {snooze()?.until ? "Unsnooze" : "Snooze 24h"}
          </Text>
        </Button>

        <Button
          testID="issue-p2-pr-diff-btn"
          onPress={() =>
            void loadPrDiffAction(
              connectionMode(),
              credentials(),
              props.issueId,
              props.firstPrId || "pr-1",
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>PR Diff</Text>
        </Button>

        <Button
          testID="issue-p2-handoff-preview-btn"
          onPress={() =>
            void previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              { kind: "handoff", issueId: props.issueId, toStatusKey: "in_review" },
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Handoff Preview</Text>
        </Button>

        <Button
          testID="issue-p2-run-transcript-btn"
          onPress={() =>
            void inspectTeamRunAction(
              connectionMode(),
              credentials(),
              { kind: "open", runId: props.firstRunId || "run-1" },
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Run Transcript</Text>
        </Button>

        <Button
          testID="issue-p2-load-extras-btn"
          onPress={() => void loadIssueP2ExtrasAction(connectionMode(), credentials(), props.issueId, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
        >
          <Text style={{ fontSize: 10, color: tokens().accentBg }}>Sync P2</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Input
            testID="issue-p2-subissue-title"
            value={subIssueTitleDraft()}
            placeholder="Promote comment to sub-issue title…"
            onChange={({ value }) => subIssueTitleDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 10,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="issue-p2-comment-to-subissue-btn"
          onPress={async () => {
            const title = subIssueTitleDraft().trim() || "Follow-up Sub-issue";
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "convert-sub-issue", commentId: props.firstCommentId || "cmt-1", title, parentId: props.issueId },
              refreshCurrentCredentials,
            );
            subIssueTitleDraft.set("");
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>To Sub-Issue</Text>
        </Button>
        <Button
          testID="issue-p2-comment-edit-btn"
          onPress={async () => {
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "edit", commentId: props.firstCommentId || "cmt-1", content: subIssueTitleDraft().trim() || "Edited comment", expectedRevision: 1 },
              refreshCurrentCredentials,
            );
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Edit Cmt</Text>
        </Button>
        <Button
          testID="issue-p2-comment-del-btn"
          onPress={async () => {
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "delete", commentId: props.firstCommentId || "cmt-1" },
              refreshCurrentCredentials,
            );
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().destructive }}>Del Cmt</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Input
            testID="issue-p2-childdone-input"
            value={childDoneInstrDraft()}
            placeholder={childDone()?.instruction || "Per-issue child_done wakeup override…"}
            onChange={({ value }) => childDoneInstrDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 10,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="issue-p2-childdone-save-btn"
          onPress={async () => {
            const text = childDoneInstrDraft().trim();
            await updateIssueChildDoneAction(
              connectionMode(),
              credentials(),
              props.issueId,
              text ? { instruction: text } : { enabled: !(childDone()?.enabled ?? true) },
              refreshCurrentCredentials,
            );
            showToast({ title: "Updated per-issue wakeup", tone: "success" });
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Save Wakeup</Text>
        </Button>
        <Button
          testID="issue-p2-blob-meta-btn"
          onPress={() =>
            void inspectOrDeleteAttachmentAction(
              connectionMode(),
              credentials(),
              { kind: "preview", blobId: "blob-demo-1" },
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Blob Meta</Text>
        </Button>
        <Button
          testID="issue-p2-att-del-btn"
          onPress={async () => {
            await inspectOrDeleteAttachmentAction(
              connectionMode(),
              credentials(),
              { kind: "delete", attachmentId: "att-demo-1" },
              refreshCurrentCredentials,
            );
            showToast({ title: "Detached attachment", tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().destructive }}>Detach</Text>
        </Button>
      </View>

      <If when={activePrDiffPreview()}>
        {(pr) => (
          <View testID="issue-p2-pr-diff-card" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 4 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textPrimary }}>
              {`PR #${pr().prId} Diff (${pr().diff.files.length} files)`}
            </Text>
            <Each of={pr().diff.files.slice(0, 4)} key={(f) => f.new_path}>
              {(f) => (
                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                  {`[${f().status}] ${f().new_path}`}
                </Text>
              )}
            </Each>
          </View>
        )}
      </If>

      <If when={activeHandoffPreview()}>
        {(hp) => (
          <View testID="issue-p2-handoff-card" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
            <Text style={{ fontSize: 10, color: tokens().info }}>
              {`Handoff (${hp().from_status} -> ${hp().to_status}): ${hp().brief || "No handoff"}`}
            </Text>
          </View>
        )}
      </If>

      <If when={activeRunTranscript()}>
        {(rt) => (
          <View testID="issue-p2-run-transcript-card" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textPrimary }}>
                {`Run ${rt().runId} (${rt().messages.length} events)`}
              </Text>
              <Button
                testID="issue-p2-retry-src-ctx-btn"
                onPress={async () => {
                  await inspectTeamRunAction(
                    connectionMode(),
                    credentials(),
                    { kind: "retry-source-context", runId: rt().runId },
                    refreshCurrentCredentials,
                  );
                  showToast({ title: "Retried source context", tone: "info" });
                }}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 9, color: tokens().accentBg }}>Retry Source Context</Text>
              </Button>
            </View>
            <Each of={rt().messages.slice(0, 5)} key={(m) => String(m.seq)}>
              {(m) => (
                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                  {`#${m().seq} [${m().type}] ${m().content || m().tool || ""}`}
                </Text>
              )}
            </Each>
          </View>
        )}
      </If>

      <If when={activeBlobPreviewMeta()}>
        {(meta) => (
          <Text testID="issue-p2-blob-meta-label" style={{ fontSize: 10, color: tokens().textTertiary }}>
            {`Blob: ${meta().filename} (${meta().content_type}, ${meta().size_bytes} B${meta().hasThumbnail ? ", thumb OK" : ""})`}
          </Text>
        )}
      </If>
    </View>
  );
}

/** Issues Board Quick-Create Agent Issue + Trigger Preview + Space Runs bar. */
export function IssuesBoardQuickCreateP2Bar() {
  const tokens = () => activeTheme().tokens;
  const promptDraft = signal("");
  const spaceId = () => activeSpaceId() || "space-eng";

  return (
    <View
      testID="team-issues-quick-create-bar"
      style={{
        padding: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Input
            testID="team-quick-create-prompt"
            value={promptDraft()}
            placeholder="Quick-create agent issue prompt…"
            onChange={({ value }) => promptDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="team-quick-create-preview-btn"
          onPress={() =>
            void previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              { kind: "create-triggers", spaceId: spaceId(), status: "todo", assigneeId: "emp-1" },
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Trigger Preview</Text>
        </Button>
        <Button
          testID="team-quick-create-submit-btn"
          onPress={async () => {
            if (!promptDraft().trim()) return;
            await previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              { kind: "quick-create", spaceId: spaceId(), employeeId: "emp-1", prompt: promptDraft().trim() },
              refreshCurrentCredentials,
            );
            promptDraft.set("");
            showToast({ title: "Quick-create issue dispatched", tone: "success" });
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>Quick Create</Text>
        </Button>
        <Button
          testID="team-space-runs-btn"
          onPress={() => {
            void inspectTeamRunAction(connectionMode(), credentials(), { kind: "space-runs", spaceId: spaceId() }, refreshCurrentCredentials);
            void inspectTeamRunAction(connectionMode(), credentials(), { kind: "batch-usage", runIds: ["run-1"] }, refreshCurrentCredentials);
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{`Runs (${spaceRunsFeed().length})`}</Text>
        </Button>
      </View>
      <If when={Boolean(lastTriggerPreviewHint())}>
        <Text testID="team-trigger-preview-hint" style={{ fontSize: 10, color: tokens().info }}>
          {lastTriggerPreviewHint()}
        </Text>
      </If>
    </View>
  );
}

/** Team Inbox P2 Archived Page, Unarchive, Mark Unread & Unsubscribe-Archive controls. */
export function InboxArchivedP2Panel() {
  const tokens = () => activeTheme().tokens;
  const spaceId = () => activeSpaceId() || "space-eng";
  const lastUnsubAt = signal<string | null>(null);
  const unreadSummaryTotal = () => Object.values(inboxUnreadBySpace()).reduce((a, b) => a + b, 0);

  return (
    <View
      testID="team-inbox-p2-panel"
      style={{
        padding: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
          {`Cross-Space Inbox Unread: ${unreadSummaryTotal()}  |  Archived Loaded: ${archivedInboxItems().length}`}
        </Text>
        <View style={{ flexDirection: "row", gap: 5 }}>
          <Button
            testID="inbox-p2-summary-btn"
            onPress={() => void manageInboxP2Action(connectionMode(), credentials(), { kind: "refresh-summary" }, refreshCurrentCredentials)}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Sync Summary</Text>
          </Button>
          <Button
            testID="inbox-p2-load-archived-btn"
            onPress={() =>
              void manageInboxP2Action(
                connectionMode(),
                credentials(),
                { kind: "load-archived", spaceId: spaceId() },
                refreshCurrentCredentials,
              )
            }
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 10, color: tokens().accentBg }}>Load Archived</Text>
          </Button>
        </View>
      </View>

      <If when={archivedInboxItems().length > 0}>
        <View style={{ gap: 4 }}>
          <Each of={archivedInboxItems()} key={(item) => String(item.id)}>
            {(item) => (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
                <Text style={{ fontSize: 11, color: tokens().textPrimary, flex: 1 }}>
                  {String(item().title ?? item().id)}
                </Text>
                <Button
                  testID={`inbox-unarchive-${String(item().id)}`}
                  onPress={() =>
                    void manageInboxP2Action(
                      connectionMode(),
                      credentials(),
                      { kind: "unarchive", inboxId: String(item().id) },
                      refreshCurrentCredentials,
                    )
                  }
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 9, color: tokens().accentBg }}>Restore</Text>
                </Button>
                <Button
                  onPress={() =>
                    void manageInboxP2Action(
                      connectionMode(),
                      credentials(),
                      { kind: "unread", inboxId: String(item().id) },
                      refreshCurrentCredentials,
                    )
                  }
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 9, color: tokens().textSecondary }}>Unread</Text>
                </Button>
                <Button
                  onPress={async () => {
                    const res = await manageInboxP2Action(
                      connectionMode(),
                      credentials(),
                      { kind: "unsubscribe-archive", inboxId: String(item().id), scope: "issue" },
                      refreshCurrentCredentials,
                    );
                    lastUnsubAt.set(res.unsubscribed_at ?? null);
                    showToast({ title: "Unsubscribed & archived", tone: "info" });
                  }}
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 9, color: tokens().warning }}>Mute</Text>
                </Button>
                <If when={lastUnsubAt() !== null}>
                  <Button
                    onPress={() =>
                      void manageInboxP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "undo-unsubscribe", inboxId: String(item().id), unsubscribedAt: lastUnsubAt() },
                        refreshCurrentCredentials,
                      )
                    }
                    style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                  >
                    <Text style={{ fontSize: 9, color: tokens().accentBg }}>Undo</Text>
                  </Button>
                </If>
              </View>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
