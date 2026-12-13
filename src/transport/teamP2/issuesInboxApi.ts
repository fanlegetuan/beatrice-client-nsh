import { buildCpFetchTarget } from "../controlPlane";
import type { RefreshTokenFn } from "../nodeClient";
import { teamRequest } from "../team/core";
import type { AwbSessionCredentials } from "../types";

// ---------------------------------------------------------------------------
// Group 2 — Comments, Issues, Inbox, Runs, Blobs & Feedback Updates
// ---------------------------------------------------------------------------

export interface IssuePullRequestDiff {
  files: Array<{
    old_path: string;
    new_path: string;
    status: "added" | "deleted" | "renamed" | "modified";
    diff: string;
    too_large: boolean;
  }>;
  truncated: boolean;
  web_url: string;
}

export interface IssueChildDoneState {
  id: string | null;
  revision: number;
  enabled: boolean;
  space_enabled: boolean;
  instruction: string;
  default_instruction: string;
  customized: boolean;
  paused_reason: string | null;
  blocked: string;
  issue_closed: boolean;
}

export interface WorkflowHandoffPreview {
  handoff: boolean;
  workflow_name?: string;
  from_status: string;
  to_status: string;
  handler_type?: string;
  handler_id?: string;
  brief?: string;
}

export interface TeamRunMessageEntry {
  run_id: string;
  seq: number;
  type: string;
  tool: string | null;
  call_id: string | null;
  content: string | null;
  input: unknown;
  output: string | null;
  created_at?: string;
  output_truncated?: boolean;
}

export interface FeedbackUpdateEvent {
  id: string;
  number: number;
  kind: "reply" | "closed" | "reopened";
  noteId: number | null;
  occurredAt: string;
}

export async function updateTeamComment(
  creds: AwbSessionCredentials,
  commentId: string,
  body: {
    content: string;
    expected_revision: number;
    attachment_ids?: string[];
    inline_attachment_ids?: string[];
    suppress_employee_ids?: string[];
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/comments/${encodeURIComponent(commentId)}`,
    {
      content: body.content,
      expected_revision: body.expected_revision,
      attachment_ids: body.attachment_ids ?? [],
      inline_attachment_ids: body.inline_attachment_ids ?? [],
      suppress_employee_ids: body.suppress_employee_ids ?? [],
    },
    refreshToken,
  );
}

export async function deleteTeamComment(
  creds: AwbSessionCredentials,
  commentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/comments/${encodeURIComponent(commentId)}`, undefined, refreshToken);
}

export async function fetchCommentSubIssuePreview(
  creds: AwbSessionCredentials,
  anchorCommentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ anchor_comment_id: string; capture_token: string; source_issue?: Record<string, unknown> }> {
  return teamRequest<{ anchor_comment_id: string; capture_token: string; source_issue?: Record<string, unknown> }>(
    creds,
    "GET",
    `/team/v1/comments/${encodeURIComponent(anchorCommentId)}/sub-issue-preview`,
    undefined,
    refreshToken,
  );
}

export async function createSubIssueFromComment(
  creds: AwbSessionCredentials,
  anchorCommentId: string,
  body:
    | {
        mode: "agent";
        capture_token?: string;
        quick_create: { employee_id?: string; squad_id?: string; prompt: string; project_id?: string; priority?: string };
      }
    | {
        mode: "manual";
        capture_token?: string;
        issue: {
          title: string;
          description: string;
          status: string;
          priority: string;
          assignee_type: string | null;
          assignee_id: string | null;
          project_id: string | null;
          parent_id: string | null;
          stage: number | null;
          start_date: string | null;
          due_date: string | null;
          label_ids: string[];
          attachment_ids: string[];
          inline_attachment_ids: string[];
        };
      },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/comments/${encodeURIComponent(anchorCommentId)}/sub-issues`,
    body,
    refreshToken,
  );
}

export async function fetchIssueChildren(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ issues: Array<Record<string, unknown>>; groups: Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }> }> {
  const res = await teamRequest<{
    issues?: Array<Record<string, unknown>>;
    groups?: Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }>;
  }>(creds, "GET", `/team/v1/issues/${encodeURIComponent(issueId)}/children`, undefined, refreshToken);
  return {
    issues: Array.isArray(res?.issues) ? res.issues : [],
    groups: Array.isArray(res?.groups) ? res.groups : [],
  };
}

export async function toggleIssueReaction(
  creds: AwbSessionCredentials,
  issueId: string,
  emoji: string,
  remove = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    remove ? "DELETE" : "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/reactions`,
    { emoji },
    refreshToken,
  );
}

export async function markIssueInboxRead(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/read`, {}, refreshToken);
}

export async function fetchIssueInboxSnooze(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ eligible: boolean; until: string | null }> {
  return teamRequest<{ eligible: boolean; until: string | null }>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/snooze`,
    undefined,
    refreshToken,
  );
}

export async function setIssueInboxSnooze(
  creds: AwbSessionCredentials,
  issueId: string,
  until: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<{ previous_until: string | null }> {
  return teamRequest<{ previous_until: string | null }>(
    creds,
    "PUT",
    `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/snooze`,
    { until },
    refreshToken,
  );
}

export async function markIssueUnreadRead(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/issues/${encodeURIComponent(issueId)}/unread/read`, {}, refreshToken);
}

export async function fetchIssuePullRequestDiff(
  creds: AwbSessionCredentials,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<IssuePullRequestDiff> {
  const res = await teamRequest<IssuePullRequestDiff>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests/${encodeURIComponent(prId)}/diff`,
    undefined,
    refreshToken,
  );
  return {
    files: Array.isArray(res?.files) ? res.files : [],
    truncated: Boolean(res?.truncated),
    web_url: String(res?.web_url ?? ""),
  };
}

export async function previewCommentTriggers(
  creds: AwbSessionCredentials,
  issueId: string,
  body: { content: string; parent_id: string | null; editing_comment_id?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ employees: Array<{ id: string; name: string; source: string; reason: string }>; blocked: Array<{ target_type: string; target_id: string; reason_code: string }> }> {
  const res = await teamRequest<{
    employees?: Array<{ id: string; name: string; source: string; reason: string }>;
    blocked?: Array<{ target_type: string; target_id: string; reason_code: string }>;
  }>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/comments/trigger-preview`,
    body,
    refreshToken,
  );
  return {
    employees: Array.isArray(res?.employees) ? res.employees : [],
    blocked: Array.isArray(res?.blocked) ? res.blocked : [],
  };
}

export async function fetchIssueChildDoneWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<IssueChildDoneState> {
  return teamRequest<IssueChildDoneState>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/system-wakeups/child_done`,
    undefined,
    refreshToken,
  );
}

export async function updateIssueChildDoneWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  body: { enabled: boolean } | { instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `/team/v1/issues/${encodeURIComponent(issueId)}/system-wakeups/child_done`,
    body,
    refreshToken,
  );
}

export async function previewIssueWorkflowHandoff(
  creds: AwbSessionCredentials,
  issueId: string,
  toStatusKey: string,
  refreshToken?: RefreshTokenFn,
): Promise<WorkflowHandoffPreview> {
  return teamRequest<WorkflowHandoffPreview>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/workflow-handoff?status=${encodeURIComponent(toStatusKey)}`,
    undefined,
    refreshToken,
  );
}

export async function quickCreateSpaceIssue(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    employee_id?: string;
    squad_id?: string;
    prompt: string;
    project_id?: string;
    priority?: string;
    due_date?: string;
    parent_issue_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/quick-create`,
    body,
    refreshToken,
  );
}

export async function previewSpaceIssueTriggers(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    is_create: true;
    status: string;
    assignee_type: string | null;
    assignee_id: string | null;
    project_id: string | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ total_count: number }> {
  const res = await teamRequest<{ total_count?: number }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/trigger-preview`,
    body,
    refreshToken,
  );
  return { total_count: Number(res?.total_count ?? 0) };
}

export async function unarchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/inbox/${encodeURIComponent(inboxId)}/unarchive`, {}, refreshToken);
}

export async function markInboxUnread(
  creds: AwbSessionCredentials,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/inbox/${encodeURIComponent(inboxId)}/unread`, {}, refreshToken);
}

export async function unsubscribeArchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  scope: "issue" | "subtree" = "issue",
  refreshToken?: RefreshTokenFn,
): Promise<{ unsubscribed_at: string | null }> {
  return teamRequest<{ unsubscribed_at: string | null }>(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/unsubscribe-archive`,
    { scope },
    refreshToken,
  );
}

export async function undoUnsubscribeArchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  unsubscribedAt: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/unsubscribe-archive/undo`,
    { unsubscribed_at: unsubscribedAt },
    refreshToken,
  );
}

export async function fetchInboxUnreadSummary(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, number>> {
  const res = await teamRequest<Record<string, number>>(
    creds,
    "GET",
    "/team/v1/inbox/unread-summary",
    undefined,
    refreshToken,
  );
  return res && typeof res === "object" ? res : {};
}

export async function fetchArchivedInboxPage(
  creds: AwbSessionCredentials,
  spaceId: string,
  opts?: { cursor?: string; limit?: number },
  refreshToken?: RefreshTokenFn,
): Promise<{ items: Array<Record<string, unknown>>; next_cursor: string | null; has_more: boolean }> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 50));
  if (opts?.cursor) params.set("cursor", opts.cursor);
  const res = await teamRequest<{
    items?: Array<Record<string, unknown>>;
    next_cursor?: string | null;
    has_more?: boolean;
  }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox/archived/page?${params.toString()}`,
    undefined,
    refreshToken,
  );
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    next_cursor: res?.next_cursor ?? null,
    has_more: Boolean(res?.has_more),
  };
}

/** Upstream `InboxPage.tsx:807-812,1383`: bulk inbox actions on space inbox. */
export async function bulkTeamInboxAction(
  creds: AwbSessionCredentials,
  spaceId: string,
  action: "mark-all-read" | "archive-all" | "archive-all-read" | "archive-completed",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox/${action}`,
    {},
    refreshToken,
  );
}

/** Upstream `useInboxList.ts:96`: loads snoozed notifications for a team space. */
export async function fetchSnoozedInbox(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<Record<string, unknown>>> {
  const res = await teamRequest<
    Array<Record<string, unknown>> | { items?: Array<Record<string, unknown>> }
  >(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox/snoozed`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function fetchRunsBatch(
  creds: AwbSessionCredentials,
  runIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; model: string; status: string; usage?: { input_tokens: number; output_tokens: number; cost_usd: number } }>> {
  const batch = runIds.slice(0, 100);
  if (!batch.length) return [];
  const res = await teamRequest<Array<{ id: string; model: string; status: string; usage?: { input_tokens: number; output_tokens: number; cost_usd: number } }>>(
    creds,
    "GET",
    `/team/v1/runs?ids=${encodeURIComponent(batch.join(","))}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchRunDetail(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "GET",
    `/team/v1/runs/${encodeURIComponent(runId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchRunMessages(
  creds: AwbSessionCredentials,
  runId: string,
  after = 0,
  refreshToken?: RefreshTokenFn,
): Promise<TeamRunMessageEntry[]> {
  const res = await teamRequest<TeamRunMessageEntry[]>(
    creds,
    "GET",
    `/team/v1/runs/${encodeURIComponent(runId)}/messages?after=${after}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function retryRunSourceContext(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/runs/${encodeURIComponent(runId)}/retry-source-context`, {}, refreshToken);
}

export async function fetchSpaceRuns(
  creds: AwbSessionCredentials,
  spaceId: string,
  opts?: { status?: string; employeeId?: string; limit?: number; includeChats?: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<Array<Record<string, unknown>>> {
  const qs = new URLSearchParams();
  if (opts?.status) qs.set("status", opts.status);
  if (opts?.employeeId) qs.set("employee_id", opts.employeeId);
  if (opts?.includeChats) qs.set("include_chats", "true");
  qs.set("limit", String(opts?.limit ?? 100));
  const res = await teamRequest<Array<Record<string, unknown>>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/runs?${qs.toString()}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchBlobMetadata(
  creds: AwbSessionCredentials,
  blobId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ blob_id: string; filename: string; content_type: string; size_bytes: number; image_width?: number | null; image_height?: number | null }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/blobs/${encodeURIComponent(blobId)}/metadata`,
    undefined,
    refreshToken,
  );
}

export async function fetchBlobThumbnailBytes(
  creds: AwbSessionCredentials,
  blobId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Uint8Array | null> {
  const tryUrl = async (path: string, currentCreds: AwbSessionCredentials): Promise<Response> => {
    const { url, extraHeaders } = buildCpFetchTarget(currentCreds.controlPlaneUrl, path);
    return fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${currentCreds.nodeAccessToken}`, ...extraHeaders },
    });
  };
  let activeCreds = creds;
  let res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}/thumbnail`, activeCreds);
  if (res.status === 401 && refreshToken) {
    activeCreds = await refreshToken();
    res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}/thumbnail`, activeCreds);
  }
  if (!res.ok) {
    res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}`, activeCreds);
  }
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteTeamAttachment(
  creds: AwbSessionCredentials,
  attachmentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/attachments/${encodeURIComponent(attachmentId)}`, undefined, refreshToken);
}

export async function fetchFeedbackUpdates(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<{ projectUrl: string; events: FeedbackUpdateEvent[] }> {
  const res = await teamRequest<{ projectUrl?: string; events?: FeedbackUpdateEvent[] }>(
    creds,
    "GET",
    "/team/v1/feedback-updates",
    undefined,
    refreshToken,
  );
  return {
    projectUrl: String(res?.projectUrl ?? ""),
    events: Array.isArray(res?.events) ? res.events : [],
  };
}

export async function markFeedbackUpdatesRead(
  creds: AwbSessionCredentials,
  ids: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    await teamRequest(
      creds,
      "POST",
      "/team/v1/feedback-updates/read",
      { ids: ids.slice(i, i + 100) },
      refreshToken,
    );
  }
}

