import { signal } from "nsh";
import { reportSilentError } from "../diagnosticsStore";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  bulkTeamInboxAction,
  createSubIssueFromComment,
  deleteTeamAttachment,
  deleteTeamComment,
  fetchArchivedInboxPage,
  fetchBlobMetadata,
  fetchBlobThumbnailBytes,
  fetchCommentSubIssuePreview,
  fetchFeedbackUpdates,
  fetchInboxUnreadSummary,
  fetchIssueChildDoneWakeup,
  fetchIssueChildren,
  fetchIssueInboxSnooze,
  fetchIssuePullRequestDiff,
  fetchRunDetail,
  fetchRunMessages,
  fetchRunsBatch,
  fetchSnoozedInbox,
  fetchSpaceIssueFacets,
  fetchSpaceRuns,
  markFeedbackUpdatesRead,
  markInboxUnread,
  markIssueInboxRead,
  markIssueUnreadRead,
  previewCommentTriggers,
  previewIssueWorkflowHandoff,
  previewSpaceIssueTriggers,
  quickCreateSpaceIssue,
  retryRunSourceContext,
  setIssueInboxSnooze,
  toggleIssueReaction,
  unarchiveInboxItem,
  undoUnsubscribeArchiveInboxItem,
  unsubscribeArchiveInboxItem,
  updateIssueChildDoneWakeup,
  updateTeamComment,
  type FeedbackUpdateEvent,
  type IssueChildDoneState,
  type IssuePullRequestDiff,
  type TeamRunMessageEntry,
  type WorkflowHandoffPreview,
} from "../../transport/teamP2Client";
import type { AwbSessionCredentials, ConnectionMode } from "../../transport/types";

// ---------------------------------------------------------------------------
// Signals — Issues, Comments, Inbox, Runs, Blobs & Feedback
// ---------------------------------------------------------------------------

export const issueReactionsByIssue = signal<Record<string, Record<string, number>>>({});
export const issueSnoozeByIssue = signal<Record<string, { eligible: boolean; until: string | null }>>({});
export const activePrDiffPreview = signal<{ prId: string; diff: IssuePullRequestDiff } | null>(null);
export const issueChildDoneByIssue = signal<Record<string, IssueChildDoneState>>({});
export const issueChildrenGroups = signal<Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }>>([]);
export const activeHandoffPreview = signal<WorkflowHandoffPreview | null>(null);
export const lastTriggerPreviewHint = signal<string>("");
export const inboxUnreadBySpace = signal<Record<string, number>>({});
export const archivedInboxItems = signal<Array<Record<string, unknown>>>([]);
export const archivedInboxCursor = signal<string | null>(null);
export const snoozedInboxItems = signal<Array<Record<string, unknown>>>([]);
export const activeRunTranscript = signal<{
  runId: string;
  detail?: Record<string, unknown>;
  messages: TeamRunMessageEntry[];
} | null>(null);
export const spaceRunsFeed = signal<Array<Record<string, unknown>>>([]);
export const spaceRunUsageById = signal<Record<string, Record<string, unknown>>>({});
export const activeBlobPreviewMeta = signal<{
  blob_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  hasThumbnail: boolean;
} | null>(null);
export const feedbackUpdatesList = signal<FeedbackUpdateEvent[]>([]);


export function resetIssuesInboxP2State(): void {
  issueReactionsByIssue.set({});
  issueSnoozeByIssue.set({});
  activePrDiffPreview.set(null);
  issueChildDoneByIssue.set({});
  issueChildrenGroups.set([]);
  activeHandoffPreview.set(null);
  lastTriggerPreviewHint.set("");
  inboxUnreadBySpace.set({});
  archivedInboxItems.set([]);
  archivedInboxCursor.set(null);
  snoozedInboxItems.set([]);
  activeRunTranscript.set(null);
  spaceRunsFeed.set([]);
  spaceRunUsageById.set({});
  activeBlobPreviewMeta.set(null);
  feedbackUpdatesList.set([]);
}

export function seedDemoIssuesInboxP2State(): void {
  issueReactionsByIssue.set({
    "iss-101": { "👍": 2, "🚀": 1 },
  });
  inboxUnreadBySpace.set({ "space-eng": 3 });
  feedbackUpdatesList.set([
    { id: "fb-1", number: 42, kind: "reply", noteId: 101, occurredAt: "2026-12-12T03:00:00Z" },
  ]);
}

// ---------------------------------------------------------------------------
// Actions — Issues, Comments, Inbox, Runs, Blobs & Feedback
// ---------------------------------------------------------------------------

export async function mutateCommentP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "edit"; commentId: string; content: string; expectedRevision: number }
    | { kind: "delete"; commentId: string }
    | { kind: "convert-sub-issue"; commentId: string; title: string; parentId: string | null },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  if (mode === "demo" || !creds) {
    return op.kind === "convert-sub-issue"
      ? `Created sub-issue "${op.title}" from comment`
      : `Comment ${op.kind}d`;
  }
  if (op.kind === "edit") {
    await updateTeamComment(creds, op.commentId, { content: op.content, expected_revision: op.expectedRevision }, refreshToken);
    return "Comment updated";
  }
  if (op.kind === "delete") {
    await deleteTeamComment(creds, op.commentId, refreshToken);
    return "Comment deleted";
  }
  const preview = await fetchCommentSubIssuePreview(creds, op.commentId, refreshToken);
  await createSubIssueFromComment(
    creds,
    op.commentId,
    {
      mode: "manual",
      capture_token: preview.capture_token,
      issue: {
        title: op.title,
        description: "",
        status: "todo",
        priority: "medium",
        assignee_type: null,
        assignee_id: null,
        project_id: null,
        parent_id: op.parentId,
        stage: null,
        start_date: null,
        due_date: null,
        label_ids: [],
        attachment_ids: [],
        inline_attachment_ids: [],
      },
    },
    refreshToken,
  );
  return `Created sub-issue "${op.title}"`;
}

export async function loadIssueP2ExtrasAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    issueChildDoneByIssue.set({
      ...issueChildDoneByIssue(),
      [issueId]: {
        id: "cd-demo",
        revision: 1,
        enabled: true,
        space_enabled: true,
        instruction: "Summarize all child issue results and review diffs.",
        default_instruction: "Notify parent issue when all child issues complete.",
        customized: true,
        paused_reason: null,
        blocked: "",
        issue_closed: false,
      },
    });
    return;
  }
  const [children, snooze, childDone] = await Promise.all([
    fetchIssueChildren(creds, issueId, refreshToken).catch(() => ({ issues: [], groups: [] })),
    fetchIssueInboxSnooze(creds, issueId, refreshToken).catch(() => ({ eligible: false, until: null })),
    fetchIssueChildDoneWakeup(creds, issueId, refreshToken).catch(() => null),
  ]);
  issueChildrenGroups.set(children.groups);
  issueSnoozeByIssue.set({ ...issueSnoozeByIssue(), [issueId]: snooze });
  if (childDone) {
    issueChildDoneByIssue.set({ ...issueChildDoneByIssue(), [issueId]: childDone });
  }
  void markIssueInboxRead(creds, issueId, refreshToken).catch((err) => reportSilentError("state.teamP2.issuesInboxP2Store", err));
  void markIssueUnreadRead(creds, issueId, refreshToken).catch((err) => reportSilentError("state.teamP2.issuesInboxP2Store#2", err));
}

export async function toggleIssueReactionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  emoji: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const map = issueReactionsByIssue()[issueId] ?? {};
  const active = (map[emoji] ?? 0) > 0;
  if (mode === "real" && creds) {
    await toggleIssueReaction(creds, issueId, emoji, active, refreshToken);
  }
  const nextCount = active ? Math.max(0, (map[emoji] ?? 1) - 1) : (map[emoji] ?? 0) + 1;
  issueReactionsByIssue.set({
    ...issueReactionsByIssue(),
    [issueId]: { ...map, [emoji]: nextCount },
  });
}

export async function snoozeIssueInboxAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  until: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await setIssueInboxSnooze(creds, issueId, until, refreshToken);
  }
  issueSnoozeByIssue.set({
    ...issueSnoozeByIssue(),
    [issueId]: { eligible: true, until },
  });
}

export async function loadPrDiffAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    activePrDiffPreview.set({
      prId,
      diff: {
        files: [
          {
            old_path: "src/transport/teamP2Client.ts",
            new_path: "src/transport/teamP2Client.ts",
            status: "modified",
            diff: "@@ -1,3 +1,5 @@\n+export async function fetchIssuePullRequestDiff() {}\n",
            too_large: false,
          },
        ],
        truncated: false,
        web_url: `https://gitlab.internal/eng/beatrice/-/merge_requests/${prId}`,
      },
    });
    return;
  }
  const diff = await fetchIssuePullRequestDiff(creds, issueId, prId, refreshToken);
  activePrDiffPreview.set({ prId, diff });
}

export async function updateIssueChildDoneAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  patch: { enabled: boolean } | { instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await updateIssueChildDoneWakeup(creds, issueId, patch, refreshToken);
  }
  const prev = issueChildDoneByIssue()[issueId];
  if (prev) {
    issueChildDoneByIssue.set({
      ...issueChildDoneByIssue(),
      [issueId]: { ...prev, ...patch, customized: true },
    });
  }
}

export async function previewHandoffAndTriggersAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "handoff"; issueId: string; toStatusKey: string }
    | { kind: "comment-triggers"; issueId: string; content: string }
    | { kind: "create-triggers"; spaceId: string; status: string; assigneeId: string | null }
    | { kind: "quick-create"; spaceId: string; employeeId: string; prompt: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "handoff") {
      activeHandoffPreview.set({
        handoff: true,
        workflow_name: "Engineering Delivery",
        from_status: "in_progress",
        to_status: op.toStatusKey,
        handler_type: "employee",
        brief: `Handing off to QA Reviewer on transition to ${op.toStatusKey}`,
      });
    } else if (op.kind === "quick-create") {
      lastTriggerPreviewHint.set(`Quick-created agent task for ${op.employeeId}: ${op.prompt.slice(0, 40)}`);
    } else {
      lastTriggerPreviewHint.set("Trigger preview: 1 employee will wake automatically.");
    }
    return;
  }
  if (op.kind === "handoff") {
    activeHandoffPreview.set(await previewIssueWorkflowHandoff(creds, op.issueId, op.toStatusKey, refreshToken));
  } else if (op.kind === "comment-triggers") {
    const res = await previewCommentTriggers(creds, op.issueId, { content: op.content, parent_id: null }, refreshToken);
    lastTriggerPreviewHint.set(`Will notify ${res.employees.length} employee(s)`);
  } else if (op.kind === "create-triggers") {
    const [res, facets] = await Promise.all([
      previewSpaceIssueTriggers(
        creds,
        op.spaceId,
        { is_create: true, status: op.status, assignee_type: op.assigneeId ? "employee" : null, assignee_id: op.assigneeId, project_id: null },
        refreshToken,
      ),
      fetchSpaceIssueFacets(creds, op.spaceId, refreshToken).catch(() => ({ total: 0, facets: {} })),
    ]);
    lastTriggerPreviewHint.set(`Will trigger ${res.total_count} run(s) · ${facets.total} matching space issues`);
  } else {
    await quickCreateSpaceIssue(creds, op.spaceId, { employee_id: op.employeeId, prompt: op.prompt }, refreshToken);
    lastTriggerPreviewHint.set("Quick-create issue dispatched.");
  }
}

export async function manageInboxP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "unarchive"; inboxId: string }
    | { kind: "unread"; inboxId: string }
    | { kind: "unsubscribe-archive"; inboxId: string; scope?: "issue" | "subtree" }
    | { kind: "undo-unsubscribe"; inboxId: string; unsubscribedAt: string | null }
    | { kind: "load-archived"; spaceId: string; cursor?: string }
    | { kind: "load-snoozed"; spaceId: string }
    | { kind: "bulk"; spaceId: string; action: "mark-all-read" | "archive-all" | "archive-all-read" | "archive-completed" }
    | { kind: "refresh-summary" },
  refreshToken?: RefreshTokenFn,
): Promise<{ unsubscribed_at?: string | null }> {
  if (mode === "demo" || !creds) {
    if (op.kind === "load-archived") {
      archivedInboxItems.set([
        { id: "arch-1", title: "Archived: Wave 4 parity sign-off", issue_identifier: "BEA-101", archived_at: "1d ago" },
      ]);
      archivedInboxCursor.set(null);
    } else if (op.kind === "unarchive") {
      archivedInboxItems.set(archivedInboxItems().filter((i) => String(i.id) !== op.inboxId));
    }
    return {};
  }
  if (op.kind === "unarchive") {
    await unarchiveInboxItem(creds, op.inboxId, refreshToken);
    archivedInboxItems.set(archivedInboxItems().filter((i) => String(i.id) !== op.inboxId));
  } else if (op.kind === "unread") {
    await markInboxUnread(creds, op.inboxId, refreshToken);
  } else if (op.kind === "unsubscribe-archive") {
    return unsubscribeArchiveInboxItem(creds, op.inboxId, op.scope ?? "issue", refreshToken);
  } else if (op.kind === "undo-unsubscribe") {
    await undoUnsubscribeArchiveInboxItem(creds, op.inboxId, op.unsubscribedAt, refreshToken);
  } else if (op.kind === "load-archived") {
    const page = await fetchArchivedInboxPage(creds, op.spaceId, { cursor: op.cursor }, refreshToken);
    archivedInboxItems.set(op.cursor ? [...archivedInboxItems(), ...page.items] : page.items);
    archivedInboxCursor.set(page.next_cursor);
  } else if (op.kind === "load-snoozed") {
    const rows = await fetchSnoozedInbox(creds, op.spaceId, refreshToken);
    snoozedInboxItems.set(rows);
  } else if (op.kind === "bulk") {
    await bulkTeamInboxAction(creds, op.spaceId, op.action, refreshToken);
  } else {
    inboxUnreadBySpace.set(await fetchInboxUnreadSummary(creds, refreshToken).catch(() => ({})));
  }
  return {};
}

export async function inspectTeamRunAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "open"; runId: string }
    | { kind: "retry-source-context"; runId: string }
    | { kind: "space-runs"; spaceId: string; employeeId?: string }
    | { kind: "batch-usage"; runIds: string[] },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "open") {
      activeRunTranscript.set({
        runId: op.runId,
        detail: { id: op.runId, status: "completed", model: "claude-sonnet-4-6" },
        messages: [
          { run_id: op.runId, seq: 1, type: "assistant", tool: null, call_id: null, content: "Verified all wire contracts and ran test suite.", input: null, output: null },
        ],
      });
    } else if (op.kind === "space-runs") {
      spaceRunsFeed.set([
        { id: "run-demo-1", status: "completed", issue_identifier: "BEA-101", model: "claude-sonnet-4-6" },
      ]);
    } else if (op.kind === "batch-usage") {
      const nextMap = { ...spaceRunUsageById() };
      for (const id of op.runIds) {
        nextMap[id] = { id, status: "completed", model: "claude-sonnet-4-6", usage: { input_tokens: 14200, output_tokens: 3100, cost_usd: 0.09 } };
      }
      spaceRunUsageById.set(nextMap);
    }
    return;
  }
  if (op.kind === "open") {
    const [detail, messages] = await Promise.all([
      fetchRunDetail(creds, op.runId, refreshToken).catch(() => ({})),
      fetchRunMessages(creds, op.runId, 0, refreshToken).catch(() => []),
    ]);
    activeRunTranscript.set({ runId: op.runId, detail, messages });
  } else if (op.kind === "retry-source-context") {
    await retryRunSourceContext(creds, op.runId, refreshToken);
  } else if (op.kind === "space-runs") {
    spaceRunsFeed.set(await fetchSpaceRuns(creds, op.spaceId, { employeeId: op.employeeId, includeChats: true }, refreshToken).catch(() => []));
  } else {
    const rows = await fetchRunsBatch(creds, op.runIds, refreshToken).catch(() => []);
    if (rows.length > 0) {
      const nextMap = { ...spaceRunUsageById() };
      for (const row of rows) {
        if (row.id) nextMap[row.id] = row as unknown as Record<string, unknown>;
      }
      spaceRunUsageById.set(nextMap);
    }
  }
}

export async function inspectOrDeleteAttachmentAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op: { kind: "preview"; blobId: string } | { kind: "delete"; attachmentId: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "preview") {
      activeBlobPreviewMeta.set({
        blob_id: op.blobId,
        filename: `${op.blobId}.png`,
        content_type: "image/png",
        size_bytes: 24576,
        hasThumbnail: true,
      });
    }
    return;
  }
  if (op.kind === "preview") {
    const [meta, thumb] = await Promise.all([
      fetchBlobMetadata(creds, op.blobId, refreshToken),
      fetchBlobThumbnailBytes(creds, op.blobId, refreshToken).catch(() => null),
    ]);
    activeBlobPreviewMeta.set({ ...meta, hasThumbnail: Boolean(thumb && thumb.length > 0) });
  } else {
    await deleteTeamAttachment(creds, op.attachmentId, refreshToken);
  }
}

export async function loadAndAckFeedbackUpdatesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  ackIds?: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (ackIds?.length) {
      feedbackUpdatesList.set(feedbackUpdatesList().filter((e) => !ackIds.includes(e.id)));
    }
    return;
  }
  if (ackIds?.length) {
    await markFeedbackUpdatesRead(creds, ackIds, refreshToken);
    feedbackUpdatesList.set(feedbackUpdatesList().filter((e) => !ackIds.includes(e.id)));
    return;
  }
  const res = await fetchFeedbackUpdates(creds, refreshToken).catch(() => ({ projectUrl: "", events: [] }));
  feedbackUpdatesList.set(res.events);
}
