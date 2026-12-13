import { Text, View, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssue,
  connectionMode,
  credentials,
  openIssue,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
  teamInbox,
} from "../../state/appStore";
import { issueDeliverablesByIssue } from "../../state/teamP1Store";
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
  spaceRunUsageById,
  toggleIssueReactionAction,
  updateIssueChildDoneAction,
} from "../../state/teamP2Store";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { runsByIssue, spaceEmployees } from "../../state/teamStore";
import { prsByIssue } from "../../state/teamWaveCStore";
import { activeTheme } from "../../theme/themeStore";
import { fetchTeamInbox } from "../../transport/teamClient";

const resolveSpaceId = resolveActiveSpaceId;

/** Issue Detail P2 controls: Reactions, Snooze, PR Diff, Child-Done Override, Handoff Preview, Comment->Sub-issue, Run Transcript & Attachment Meta. */
export function IssueDetailP2Controls(props: {
  issueId: string;
  firstCommentId?: string;
  firstCommentRevision?: number;
  firstPrId?: string;
  firstRunId?: string;
  hideReactions?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const subIssueTitleDraft = signal("");
  const childDoneInstrDraft = signal("");
  const handoffTargetKey = signal("");
  const reactions = () => issueReactionsByIssue()[props.issueId] ?? {};
  const snooze = () => issueSnoozeByIssue()[props.issueId];
  const childDone = () => issueChildDoneByIssue()[props.issueId];

  const resolvedPrId = () => props.firstPrId || prsByIssue()[props.issueId]?.[0]?.id || "";
  const resolvedRunId = () => props.firstRunId || runsByIssue()[props.issueId]?.[0]?.id || "";
  const resolvedComment = () => {
    const issue = activeIssue();
    if (issue?.id === props.issueId && issue.comments?.length) {
      return issue.comments[0];
    }
    return props.firstCommentId
      ? { id: props.firstCommentId, revision: props.firstCommentRevision ?? 1 }
      : null;
  };
  const resolvedAttachment = () => {
    const issue = activeIssue();
    if (issue?.id === props.issueId && issue.attachments?.length) {
      return issue.attachments[0];
    }
    const deliv = issueDeliverablesByIssue()[props.issueId]?.[0];
    if (deliv?.latest) {
      return { id: deliv.latest.id, blob_id: deliv.latest.blob_id, filename: deliv.latest.filename };
    }
    return null;
  };
  const effectiveHandoffStatus = () => {
    if (handoffTargetKey()) return handoffTargetKey();
    const list = spaceStatuses();
    const curName = activeIssue()?.status_name ?? "";
    const curIdx = list.findIndex((s) => s.name === curName || s.key === curName);
    const next = curIdx >= 0 && curIdx + 1 < list.length ? list[curIdx + 1] : list[0];
    return next?.key ?? "in_review";
  };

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
        <If when={!props.hideReactions}>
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
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                {`${emoji} ${reactions()[emoji] ?? 0}`}
              </Text>
            </Button>
          ))}
        </If>

        <Button
          testID="issue-snooze-btn"
          onPress={async () => {
            const nextUntil = snooze()?.until ? null : new Date(Date.now() + 86_400_000).toISOString();
            await snoozeIssueInboxAction(connectionMode(), credentials(), props.issueId, nextUntil, refreshCurrentCredentials);
            showToast({
              title: nextUntil ? tr("team.p2.snoozed24h") : tr("team.p2.unsnoozed"),
              tone: "info",
            });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
            {snooze()?.until ? tr("team.p2.unsnooze") : tr("team.p2.snooze24h")}
          </Text>
        </Button>

        <Button
          testID="issue-p2-pr-diff-btn"
          onPress={() => {
            const prId = resolvedPrId();
            if (!prId) {
              showToast({ title: tr("team.p2.noPrLinked"), tone: "info" });
              return;
            }
            void loadPrDiffAction(
              connectionMode(),
              credentials(),
              props.issueId,
              prId,
              refreshCurrentCredentials,
            );
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.prDiff")}</Text>
        </Button>

        <Button
          testID="issue-p2-handoff-preview-btn"
          onPress={() =>
            void previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              { kind: "handoff", issueId: props.issueId, toStatusKey: effectiveHandoffStatus() },
              refreshCurrentCredentials,
            )
          }
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
            {`${tr("team.p2.handoffPreview")} (${effectiveHandoffStatus()})`}
          </Text>
        </Button>

        <Button
          testID="issue-p2-run-transcript-btn"
          onPress={() => {
            const runId = resolvedRunId();
            if (!runId) {
              showToast({ title: tr("team.p2.noRunFound"), tone: "info" });
              return;
            }
            void inspectTeamRunAction(
              connectionMode(),
              credentials(),
              { kind: "open", runId },
              refreshCurrentCredentials,
            );
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.runTranscript")}</Text>
        </Button>

        <Button
          testID="issue-p2-load-extras-btn"
          onPress={() => void loadIssueP2ExtrasAction(connectionMode(), credentials(), props.issueId, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
        >
          <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.syncExtras")}</Text>
        </Button>
      </View>

      <If when={spaceStatuses().length > 0}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("team.p2.handoffTarget")}</Text>
          <Each of={spaceStatuses()} key={(s) => s.id}>
            {(st) => {
              const keyVal = () => st().key || st().name;
              return (
                <Button
                  onPress={() => handoffTargetKey.set(keyVal())}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                    backgroundColor:
                      effectiveHandoffStatus() === keyVal() ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{st().name}</Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Input
            testID="issue-p2-subissue-title"
            value={subIssueTitleDraft()}
            placeholder={tr("team.p2.subIssueTitlePlaceholder")}
            onChange={({ value }) => subIssueTitleDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="issue-p2-comment-to-subissue-btn"
          onPress={async () => {
            const cmt = resolvedComment();
            if (!cmt) {
              showToast({ title: tr("team.p2.noCommentSelected"), tone: "info" });
              return;
            }
            const title = subIssueTitleDraft().trim();
            if (!title) {
              showToast({ title: tr("team.p2.enterSubIssueTitle"), tone: "info" });
              return;
            }
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "convert-sub-issue", commentId: cmt.id, title, parentId: props.issueId },
              refreshCurrentCredentials,
            );
            subIssueTitleDraft.set("");
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.p2.toSubIssue")}
          </Text>
        </Button>
        <Button
          testID="issue-p2-comment-edit-btn"
          onPress={async () => {
            const cmt = resolvedComment();
            const text = subIssueTitleDraft().trim();
            if (!cmt) {
              showToast({ title: tr("team.p2.noCommentSelected"), tone: "info" });
              return;
            }
            if (!text) {
              showToast({ title: tr("team.p2.enterCommentContent"), tone: "info" });
              return;
            }
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "edit", commentId: cmt.id, content: text, expectedRevision: cmt.revision ?? 1 },
              refreshCurrentCredentials,
            );
            subIssueTitleDraft.set("");
            await openIssue(props.issueId);
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.editComment")}</Text>
        </Button>
        <Button
          testID="issue-p2-comment-del-btn"
          onPress={async () => {
            const cmt = resolvedComment();
            if (!cmt) {
              showToast({ title: tr("team.p2.noCommentSelected"), tone: "info" });
              return;
            }
            const ok = await requestConfirm({
              testID: "confirm-dialog",
              title: tr("team.p2.deleteCommentConfirm"),
              description: cmt.id,
              destructive: true,
            });
            if (!ok) return;
            const msg = await mutateCommentP2Action(
              connectionMode(),
              credentials(),
              { kind: "delete", commentId: cmt.id },
              refreshCurrentCredentials,
            );
            await openIssue(props.issueId);
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.deleteComment")}</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Input
            testID="issue-p2-childdone-input"
            value={childDoneInstrDraft()}
            placeholder={childDone()?.instruction || tr("team.p2.childDonePlaceholder")}
            onChange={({ value }) => childDoneInstrDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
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
            showToast({ title: tr("team.p2.childDoneUpdated"), tone: "success" });
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.saveWakeup")}</Text>
        </Button>
        <Button
          testID="issue-p2-blob-meta-btn"
          onPress={() => {
            const att = resolvedAttachment();
            const blobId = att?.blob_id || (connectionMode() === "demo" ? "blob-demo-1" : "");
            if (!blobId) {
              showToast({ title: tr("team.p2.noAttachment"), tone: "info" });
              return;
            }
            void inspectOrDeleteAttachmentAction(
              connectionMode(),
              credentials(),
              { kind: "preview", blobId },
              refreshCurrentCredentials,
            );
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.blobMeta")}</Text>
        </Button>
        <Button
          testID="issue-p2-att-del-btn"
          onPress={async () => {
            const att = resolvedAttachment();
            if (!att?.id) {
              showToast({ title: tr("team.p2.noAttachment"), tone: "info" });
              return;
            }
            const ok = await requestConfirm({
              testID: "confirm-dialog",
              title: tr("team.p2.detachConfirm"),
              description: att.filename || att.id,
              destructive: true,
            });
            if (!ok) return;
            await inspectOrDeleteAttachmentAction(
              connectionMode(),
              credentials(),
              { kind: "delete", attachmentId: att.id },
              refreshCurrentCredentials,
            );
            await openIssue(props.issueId);
            showToast({ title: tr("team.p2.detached"), tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.detach")}</Text>
        </Button>
      </View>

      <If when={activePrDiffPreview()}>
        {(pr) => (
          <View testID="issue-p2-pr-diff-card" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
              {`PR #${pr().prId} (${pr().diff.files.length})`}
            </Text>
            <Each of={pr().diff.files.slice(0, 4)} key={(f) => f.new_path}>
              {(f) => (
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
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
            <Text style={{ fontSize: 12, color: tokens().info }}>
              {`${tr("team.p2.handoffPreview")} (${hp().from_status} -> ${hp().to_status}): ${hp().brief || tr("team.p2.noHandoff")}`}
            </Text>
          </View>
        )}
      </If>

      <If when={activeRunTranscript()}>
        {(rt) => (
          <View testID="issue-p2-run-transcript-card" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
                {`${tr("team.p2.runPrefix")} ${rt().runId} (${rt().messages.length})`}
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
                  showToast({ title: tr("team.p2.retriedSourceContext"), tone: "info" });
                }}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.retrySourceContext")}</Text>
              </Button>
            </View>
            <Each of={rt().messages.slice(0, 5)} key={(m) => String(m.seq)}>
              {(m) => (
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`#${m().seq} [${m().type}] ${m().content || m().tool || ""}`}
                </Text>
              )}
            </Each>
          </View>
        )}
      </If>

      <If when={activeBlobPreviewMeta()}>
        {(meta) => (
          <Text testID="issue-p2-blob-meta-label" style={{ fontSize: 12, color: tokens().textTertiary }}>
            {`${meta().filename} (${meta().content_type}, ${meta().size_bytes} B${meta().hasThumbnail ? ", thumb" : ""})`}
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
  const selectedEmpId = signal("");
  const effectiveEmpId = () => selectedEmpId() || spaceEmployees()[0]?.id || "";
  const defaultStatusKey = () => spaceStatuses()[0]?.key || "open";
  const usageLoadedCount = () => Object.keys(spaceRunUsageById()).length;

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
      <If when={spaceEmployees().length > 0}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("team.p2.assigneeEmployee")}</Text>
          <Each of={spaceEmployees().slice(0, 5)} key={(emp) => emp.id}>
            {(emp) => (
              <Button
                onPress={() => selectedEmpId.set(emp().id)}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 4,
                  backgroundColor:
                    effectiveEmpId() === emp().id ? tokens().accentSoft : tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{emp().display_name}</Text>
              </Button>
            )}
          </Each>
        </View>
      </If>
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Input
            testID="team-quick-create-prompt"
            value={promptDraft()}
            placeholder={tr("team.p2.quickCreatePlaceholder")}
            onChange={({ value }) => promptDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 13,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="team-quick-create-preview-btn"
          onPress={() => {
            const sp = resolveSpaceId();
            if (!sp) return;
            void previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              {
                kind: "create-triggers",
                spaceId: sp,
                status: defaultStatusKey(),
                assigneeId: effectiveEmpId() || null,
              },
              refreshCurrentCredentials,
            );
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.triggerPreview")}</Text>
        </Button>
        <Button
          testID="team-quick-create-submit-btn"
          onPress={async () => {
            const sp = resolveSpaceId();
            const empId = effectiveEmpId();
            if (!sp || !promptDraft().trim()) return;
            if (!empId) {
              showToast({ title: tr("team.p2.selectEmployeeFirst"), tone: "info" });
              return;
            }
            await previewHandoffAndTriggersAction(
              connectionMode(),
              credentials(),
              { kind: "quick-create", spaceId: sp, employeeId: empId, prompt: promptDraft().trim() },
              refreshCurrentCredentials,
            );
            promptDraft.set("");
            showToast({ title: tr("team.p2.quickCreateDispatched"), tone: "success" });
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.p2.quickCreate")}
          </Text>
        </Button>
        <Button
          testID="team-space-runs-btn"
          onPress={async () => {
            const sp = resolveSpaceId();
            if (!sp) return;
            await inspectTeamRunAction(
              connectionMode(),
              credentials(),
              { kind: "space-runs", spaceId: sp },
              refreshCurrentCredentials,
            );
            const runIds = spaceRunsFeed()
              .map((r) => String(r.id ?? ""))
              .filter(Boolean);
            if (runIds.length > 0) {
              await inspectTeamRunAction(
                connectionMode(),
                credentials(),
                { kind: "batch-usage", runIds },
                refreshCurrentCredentials,
              );
            }
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
            {`${tr("team.runs")} (${spaceRunsFeed().length}${usageLoadedCount() > 0 ? ` · ${usageLoadedCount()}` : ""})`}
          </Text>
        </Button>
      </View>
      <If when={Boolean(lastTriggerPreviewHint())}>
        <Text testID="team-trigger-preview-hint" style={{ fontSize: 12, color: tokens().info }}>
          {lastTriggerPreviewHint()}
        </Text>
      </If>
    </View>
  );
}

/** Team Inbox P2 Archived Page, Unarchive, Mark Unread & Unsubscribe-Archive controls. */
export function InboxArchivedP2Panel() {
  const tokens = () => activeTheme().tokens;
  const lastUnsubByInboxId = signal<Record<string, string | null | undefined>>({});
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
        <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textSecondary }}>
          {`${tr("team.p2.crossSpaceUnread")}: ${unreadSummaryTotal()}  |  ${tr("team.p2.archivedLoaded")}: ${archivedInboxItems().length}`}
        </Text>
        <View style={{ flexDirection: "row", gap: 5 }}>
          <Button
            testID="inbox-p2-summary-btn"
            onPress={() => void manageInboxP2Action(connectionMode(), credentials(), { kind: "refresh-summary" }, refreshCurrentCredentials)}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.syncSummary")}</Text>
          </Button>
          <Button
            testID="inbox-p2-load-archived-btn"
            onPress={() => {
              const sp = resolveSpaceId();
              if (!sp) return;
              void manageInboxP2Action(
                connectionMode(),
                credentials(),
                { kind: "load-archived", spaceId: sp },
                refreshCurrentCredentials,
              );
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.loadArchived")}</Text>
          </Button>
        </View>
      </View>

      <If when={archivedInboxItems().length > 0}>
        <View style={{ gap: 4 }}>
          <Each of={archivedInboxItems()} key={(item) => String(item.id)}>
            {(item) => {
              const rowId = () => String(item().id);
              const hasUndo = () => Object.prototype.hasOwnProperty.call(lastUnsubByInboxId(), rowId());
              return (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
                  <Text style={{ fontSize: 13, color: tokens().textPrimary, flex: 1 }}>
                    {String(item().title ?? item().id)}
                  </Text>
                  <Button
                    testID={`inbox-unarchive-${String(item().id)}`}
                    onPress={async () => {
                      await manageInboxP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "unarchive", inboxId: rowId() },
                        refreshCurrentCredentials,
                      );
                      const sp = resolveSpaceId();
                      if (connectionMode() === "real" && credentials() && sp) {
                        void fetchTeamInbox(credentials()!, sp, refreshCurrentCredentials)
                          .then((rows) => teamInbox.set(rows))
                          .catch((err) => reportSilentError("features.team.IssueP2Panels", err));
                      }
                    }}
                    style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.restore")}</Text>
                  </Button>
                  <Button
                    onPress={() =>
                      void manageInboxP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "unread", inboxId: rowId() },
                        refreshCurrentCredentials,
                      )
                    }
                    style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("team.p2.unread")}</Text>
                  </Button>
                  <Button
                    onPress={async () => {
                      const res = await manageInboxP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "unsubscribe-archive", inboxId: rowId(), scope: "issue" },
                        refreshCurrentCredentials,
                      );
                      lastUnsubByInboxId.set({
                        ...lastUnsubByInboxId(),
                        [rowId()]: res.unsubscribed_at ?? null,
                      });
                      showToast({ title: tr("team.p2.mutedArchived"), tone: "info" });
                    }}
                    style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().warning }}>{tr("team.p2.mute")}</Text>
                  </Button>
                  <If when={hasUndo()}>
                    <Button
                      onPress={async () => {
                        const ts = lastUnsubByInboxId()[rowId()] ?? null;
                        await manageInboxP2Action(
                          connectionMode(),
                          credentials(),
                          { kind: "undo-unsubscribe", inboxId: rowId(), unsubscribedAt: ts },
                          refreshCurrentCredentials,
                        );
                        const next = { ...lastUnsubByInboxId() };
                        delete next[rowId()];
                        lastUnsubByInboxId.set(next);
                      }}
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.undo")}</Text>
                    </Button>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
    </View>
  );
}
