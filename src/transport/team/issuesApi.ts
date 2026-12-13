import type { RefreshTokenFn } from "../nodeClient";
import type {
  AwbSessionCredentials,
  TeamCommentEntry,
  TeamIssueDetail,
  TeamIssuePullRequest,
  TeamIssueRunItem,
  TeamIssueSummary,
  TeamIssueWakeup,
  TeamStatusEntry,
} from "../types";
import { extractList, teamRequest } from "./core";

export async function fetchTeamIssueDetail(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueDetail> {
  const [issue, commentsRaw] = await Promise.all([
    teamRequest<Record<string, unknown>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}`,
      undefined,
      refreshToken,
    ),
    teamRequest<{ comments?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}/comments`,
      undefined,
      refreshToken,
    ),
  ]);
  const commentsList = Array.isArray(commentsRaw) ? commentsRaw : (commentsRaw.comments ?? []);
  const comments: TeamCommentEntry[] = commentsList.map((c) => {
    let commentReactions: Record<string, number> | undefined;
    let reactedEmojis: string[] | undefined;
    if (Array.isArray(c.reactions)) {
      const counts: Record<string, number> = {};
      const mine: string[] = [];
      for (const r of c.reactions as Array<Record<string, unknown>>) {
        const emoji = String(r?.emoji ?? "").trim();
        if (!emoji) continue;
        counts[emoji] = typeof r.count === "number" ? r.count : (counts[emoji] ?? 0) + 1;
        if (r.mine === true || r.reacted === true) mine.push(emoji);
      }
      if (Object.keys(counts).length > 0) commentReactions = counts;
      if (mine.length > 0) reactedEmojis = [...new Set(mine)];
    } else if (c.reactions && typeof c.reactions === "object") {
      commentReactions = c.reactions as Record<string, number>;
    }
    return {
      id: String(c.id ?? ""),
      issue_id: String(c.issue_id ?? issueId),
      author_id: c.author_id ? String(c.author_id) : undefined,
      author_name: String(c.author_name ?? c.author_id ?? "Member"),
      author_type: (c.author_type as TeamCommentEntry["author_type"]) ?? "member",
      content: String(c.content ?? ""),
      revision: typeof c.revision === "number" ? c.revision : undefined,
      parent_id: c.parent_id ? String(c.parent_id) : null,
      thread_root_id: c.thread_root_id ? String(c.thread_root_id) : null,
      resolved_at: typeof c.resolved_at === "string" ? c.resolved_at : null,
      deleted_at: typeof c.deleted_at === "string" ? c.deleted_at : null,
      reactions: commentReactions,
      reacted_emojis: reactedEmojis,
      created_at: String(c.created_at ?? ""),
    };
  });
  const attachments = Array.isArray(issue.attachments)
    ? (issue.attachments as Array<Record<string, unknown>>)
        .filter((a) => a && typeof a === "object")
        .map((a) => ({
          id: String(a.id ?? ""),
          blob_id: a.blob_id ? String(a.blob_id) : undefined,
          filename: String(a.filename ?? "attachment"),
          content_type: a.content_type ? String(a.content_type) : undefined,
          size_bytes: typeof a.size_bytes === "number" ? a.size_bytes : undefined,
        }))
    : undefined;
  let reactions: Record<string, number> | undefined;
  if (Array.isArray(issue.reactions)) {
    const counts: Record<string, number> = {};
    for (const r of issue.reactions as Array<Record<string, unknown>>) {
      const emoji = String(r?.emoji ?? "").trim();
      if (emoji) counts[emoji] = (counts[emoji] ?? 0) + 1;
    }
    reactions = counts;
  } else if (issue.reactions && typeof issue.reactions === "object") {
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(issue.reactions as Record<string, unknown>)) {
      if (typeof v === "number") counts[k] = v;
    }
    reactions = counts;
  }
  const rawLabels = Array.isArray(issue.label_ids)
    ? issue.label_ids.map(String)
    : Array.isArray(issue.labels)
      ? (issue.labels as Array<Record<string, unknown>>).map((l) => String(l?.id ?? "")).filter(Boolean)
      : undefined;
  return {
    id: String(issue.id ?? issueId),
    space_id: String(issue.space_id ?? ""),
    identifier: String(issue.identifier ?? "TEAM"),
    title: String(issue.title ?? ""),
    description: String(issue.description ?? ""),
    status_id: issue.status_id ? String(issue.status_id) : undefined,
    status_key: typeof issue.status === "string" ? issue.status : undefined,
    status_name: String(issue.status_name ?? issue.status ?? "Open"),
    status_category: typeof issue.status_category === "string" ? issue.status_category : null,
    priority: (issue.priority as TeamIssueDetail["priority"]) ?? "medium",
    assignee_id: issue.assignee_id ? String(issue.assignee_id) : undefined,
    assignee_type: issue.assignee_type as TeamIssueDetail["assignee_type"],
    assignee_name: String(issue.assignee_name ?? issue.assignee_id ?? "Unassigned"),
    creator_id: issue.creator_id ? String(issue.creator_id) : undefined,
    creator_type: issue.creator_type as TeamIssueDetail["creator_type"],
    project_id: issue.project_id ? String(issue.project_id) : null,
    goal_id: issue.goal_id ? String(issue.goal_id) : null,
    parent_issue_id: issue.parent_id ? String(issue.parent_id) : issue.parent_issue_id ? String(issue.parent_issue_id) : null,
    start_date: typeof issue.start_date === "string" ? issue.start_date : null,
    due_date: typeof issue.due_date === "string" ? issue.due_date : null,
    label_ids: rawLabels,
    revision: typeof issue.revision === "number" ? issue.revision : undefined,
    attachments,
    reactions,
    archived_at: typeof issue.archived_at === "string" ? issue.archived_at : null,
    unblock:
      issue.unblock && typeof issue.unblock === "object"
        ? (issue.unblock as TeamIssueDetail["unblock"])
        : null,
    created_at: typeof issue.created_at === "string" ? issue.created_at : undefined,
    updated_at: String(issue.updated_at ?? ""),
    comments,
  };
}

export async function fetchSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  mineOnlyOrOpts: boolean | { mineOnly?: boolean; scope?: "all" | "assigned" | "created" | "involved" } = false,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueSummary[]> {
  const sp = encodeURIComponent(spaceId);
  const mineOnly = typeof mineOnlyOrOpts === "boolean" ? mineOnlyOrOpts : Boolean(mineOnlyOrOpts.mineOnly);
  const scope = typeof mineOnlyOrOpts === "object" ? mineOnlyOrOpts.scope : undefined;
  const qs = mineOnly && scope ? `?scope=${encodeURIComponent(scope)}` : "";
  const path = mineOnly ? `/team/v1/spaces/${sp}/my-issues${qs}` : `/team/v1/spaces/${sp}/issues`;
  const raw = await teamRequest<unknown>(creds, "GET", path, undefined, refreshToken);
  return extractList<Record<string, unknown>>(raw, "issues").map((it) => {
    const rawLabels = Array.isArray(it.label_ids)
      ? it.label_ids.map(String)
      : Array.isArray(it.labels)
        ? (it.labels as Array<Record<string, unknown>>).map((l) => String(l?.id ?? "")).filter(Boolean)
        : undefined;
    const rawChildProg =
      it.child_progress && typeof it.child_progress === "object"
        ? {
            done: Number((it.child_progress as Record<string, unknown>).done ?? 0),
            total: Number((it.child_progress as Record<string, unknown>).total ?? 0),
          }
        : null;
    return {
      id: String(it.id ?? ""),
      space_id: String(it.space_id ?? spaceId),
      identifier: String(it.identifier ?? "TEAM"),
      title: String(it.title ?? "Untitled"),
      description: typeof it.description === "string" ? it.description : undefined,
      status_id: it.status_id ? String(it.status_id) : undefined,
      status_key: typeof it.status === "string" ? it.status : undefined,
      status_name: String(it.status_name ?? it.status ?? "Open"),
      status_category: typeof it.status_category === "string" ? it.status_category : null,
      priority: (it.priority as TeamIssueSummary["priority"]) ?? "medium",
      assignee_id: it.assignee_id ? String(it.assignee_id) : undefined,
      assignee_type: it.assignee_type as TeamIssueSummary["assignee_type"],
      assignee_name: String(it.assignee_name ?? "Unassigned"),
      creator_id: it.creator_id ? String(it.creator_id) : undefined,
      creator_type: it.creator_type as TeamIssueSummary["creator_type"],
      project_id: it.project_id ? String(it.project_id) : undefined,
      parent_issue_id: it.parent_id ? String(it.parent_id) : it.parent_issue_id ? String(it.parent_issue_id) : null,
      label_ids: rawLabels,
      start_date: typeof it.start_date === "string" ? it.start_date : null,
      due_date: typeof it.due_date === "string" ? it.due_date : null,
      created_at: typeof it.created_at === "string" ? it.created_at : undefined,
      updated_at: String(it.updated_at ?? ""),
      position: typeof it.position === "number" ? it.position : undefined,
      child_progress: rawChildProg,
      archived_at: typeof it.archived_at === "string" ? it.archived_at : null,
    };
  });
}

export async function createSpaceIssue(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    title: string;
    description?: string;
    priority?: string;
    status_id?: string;
    parent_issue_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueSummary> {
  const it = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues`,
    body,
    refreshToken,
  );
  return {
    id: String(it.id ?? `iss-${Date.now()}`),
    space_id: String(it.space_id ?? spaceId),
    identifier: String(it.identifier ?? "TEAM"),
    title: String(it.title ?? body.title),
    status_id: it.status_id ? String(it.status_id) : body.status_id,
    status_name: String(it.status_name ?? "Open"),
    priority: (it.priority as TeamIssueSummary["priority"]) ?? "medium",
    assignee_name: String(it.assignee_name ?? "Unassigned"),
    parent_issue_id: it.parent_issue_id ? String(it.parent_issue_id) : body.parent_issue_id ?? null,
    updated_at: String(it.updated_at ?? "just now"),
  };
}

const BUILTIN_STATUS_KEY_MAP: Record<string, string> = {
  open: "todo",
  todo: "todo",
  backlog: "backlog",
  "in progress": "in_progress",
  in_progress: "in_progress",
  "in review": "in_review",
  in_review: "in_review",
  done: "done",
  completed: "done",
  cancelled: "cancelled",
  canceled: "cancelled",
};

/** Resolve a status display label or key to its Control Plane wire status key (e.g. "In Progress" -> "in_progress"). */
export function statusNameToWireKey(
  nameOrKey: string,
  statuses?: Array<{ key?: string; name: string }>,
): string {
  const clean = nameOrKey.trim();
  if (!clean) return "todo";
  const lower = clean.toLowerCase();
  if (statuses && statuses.length > 0) {
    const matched = statuses.find(
      (s) => (s.key && s.key.toLowerCase() === lower) || s.name.toLowerCase() === lower,
    );
    if (matched) {
      return matched.key || matched.name.toLowerCase().replace(/\s+/g, "_");
    }
  }
  return BUILTIN_STATUS_KEY_MAP[lower] ?? lower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Build Control Plane PATCH /team/v1/issues/{id} wire body matching Beatrice IssueProperties.tsx & RevisionConflict.tsx. */
export interface IssuePatchInput {
  status?: string;
  status_name?: string;
  status_id?: string;
  priority?: string;
  title?: string;
  description?: string;
  assignee_type?: string | null;
  assignee_id?: string | null;
  project_id?: string | null;
  goal_id?: string | null;
  parent_id?: string | null;
  parent_issue_id?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  label_ids?: string[];
  archived?: boolean;
  unblock?: Record<string, unknown> | null;
  properties?: Record<string, unknown>;
  meta?: Record<string, string>;
  expected_revision?: number;
  revision?: number;
}

export function buildIssuePatchWireBody(
  patch: IssuePatchInput,
  statuses?: Array<{ key?: string; name: string }>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const statusVal = patch.status ?? (patch.status_name ? statusNameToWireKey(patch.status_name, statuses) : undefined);
  if (statusVal) body.status = statusVal;
  if (patch.status_id) body.status_id = patch.status_id;
  if (patch.priority !== undefined) body.priority = patch.priority;
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.assignee_type !== undefined) body.assignee_type = patch.assignee_type;
  if (patch.assignee_id !== undefined) body.assignee_id = patch.assignee_id;
  if (patch.project_id !== undefined) body.project_id = patch.project_id;
  if (patch.goal_id !== undefined) body.goal_id = patch.goal_id;
  if (patch.parent_id !== undefined) body.parent_id = patch.parent_id;
  if (patch.parent_issue_id !== undefined) body.parent_issue_id = patch.parent_issue_id;
  if (patch.start_date !== undefined) body.start_date = patch.start_date;
  if (patch.due_date !== undefined) body.due_date = patch.due_date;
  if (patch.label_ids !== undefined) body.label_ids = patch.label_ids;
  if (patch.archived !== undefined) body.archived = patch.archived;
  if (patch.unblock !== undefined) body.unblock = patch.unblock;
  if (patch.properties !== undefined) body.properties = patch.properties;
  if (patch.meta !== undefined) body.meta = patch.meta;
  if (patch.expected_revision !== undefined) body.expected_revision = patch.expected_revision;
  if (patch.revision !== undefined) body.revision = patch.revision;
  return body;
}

export async function patchTeamIssue(
  creds: AwbSessionCredentials,
  issueId: string,
  patch: IssuePatchInput,
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<Record<string, unknown> | null> {
  const wireBody = buildIssuePatchWireBody(patch, statuses);
  return teamRequest<Record<string, unknown> | null>(
    creds,
    "PATCH",
    `/team/v1/issues/${encodeURIComponent(issueId)}`,
    wireBody,
    refreshToken,
  );
}

/** Upstream `IssueActionsMenu.tsx`: DELETE /team/v1/issues/{id} */
export async function deleteTeamIssue(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}`,
    undefined,
    refreshToken,
  );
}

export interface CommentTriggerPreviewResult {
  employees: Array<{ id: string; name: string; source: string; reason: string }>;
  blocked: Array<{ target_type: string; target_id: string; reason_code: string }>;
}

/** Upstream `CommentComposer.tsx:377`: POST /team/v1/issues/{id}/comments/trigger-preview */
export async function fetchCommentTriggerPreview(
  creds: AwbSessionCredentials,
  issueId: string,
  body: { content: string; parent_id?: string | null; editing_comment_id?: string },
  refreshToken?: RefreshTokenFn,
): Promise<CommentTriggerPreviewResult> {
  const raw = await teamRequest<Record<string, unknown> | null>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/comments/trigger-preview`,
    body,
    refreshToken,
  );
  return {
    employees: Array.isArray(raw?.employees) ? (raw.employees as CommentTriggerPreviewResult["employees"]) : [],
    blocked: Array.isArray(raw?.blocked) ? (raw.blocked as CommentTriggerPreviewResult["blocked"]) : [],
  };
}

/** Upstream `CommentComposer.tsx:545`: POST /team/v1/issues/{id}/comments */
export async function postTeamCommentRich(
  creds: AwbSessionCredentials,
  issueId: string,
  body: {
    content: string;
    parent_id?: string | null;
    suppress_employee_ids?: string[];
    steer_run_ids?: string[];
    request_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  return teamRequest<Record<string, unknown> | null>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/comments`,
    body,
    refreshToken,
  );
}

// --- Wave C: Issues batch, labels, wakeups, PRs, Quick Action run ---

export function resolveIssueStatusFields(
  statusInput: string,
  statuses?: ReadonlyArray<{ key?: string; name: string; category?: string }>,
): { status_key: string; status_name: string; status_category?: string } {
  const wireKey = statusNameToWireKey(statusInput, statuses ? [...statuses] : undefined);
  const low = statusInput.trim().toLowerCase();
  const matched = statuses?.find(
    (s) =>
      (s.key && (s.key === statusInput || s.key.toLowerCase() === wireKey)) ||
      s.name.trim().toLowerCase() === low,
  );
  return {
    status_key: matched?.key ?? wireKey,
    status_name: matched?.name ?? statusInput,
    ...(matched?.category ? { status_category: matched.category } : {}),
  };
}

export interface BatchUpdateIssuesResult {
  updated: number;
  unchanged: number;
  skippedIds: string[];
}

export async function batchUpdateSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueIds: string[],
  fields: {
    status?: string;
    priority?: string;
    assignee_type?: string | null;
    assignee_id?: string | null;
    project_id?: string | null;
  },
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<BatchUpdateIssuesResult> {
  const wireFields: Record<string, unknown> = {
    ...(fields.status ? { status: statusNameToWireKey(fields.status, statuses) } : {}),
    ...(fields.priority ? { priority: fields.priority } : {}),
    ...(fields.assignee_type !== undefined ? { assignee_type: fields.assignee_type } : {}),
    ...(fields.assignee_id !== undefined ? { assignee_id: fields.assignee_id } : {}),
    ...(fields.project_id !== undefined ? { project_id: fields.project_id } : {}),
  };
  const raw = await teamRequest<Record<string, unknown> | null>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/batch`,
    { issue_ids: issueIds, fields: wireFields },
    refreshToken,
  );
  const rows = Array.isArray(raw?.results) ? (raw.results as Array<Record<string, unknown>>) : [];
  const skippedIds = rows
    .filter((r) => r?.outcome === "skipped" && typeof r.issue_id === "string")
    .map((r) => String(r.issue_id));
  const updated = typeof raw?.updated === "number" ? raw.updated : Math.max(0, issueIds.length - skippedIds.length);
  const unchanged = typeof raw?.unchanged === "number" ? raw.unchanged : 0;
  return { updated, unchanged, skippedIds };
}

export async function batchDeleteSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/batch-delete`,
    { issue_ids: issueIds },
    refreshToken,
  );
}

export async function addIssueLabel(
  creds: AwbSessionCredentials,
  issueId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/labels`,
    { label_id: labelId },
    refreshToken,
  );
}

export async function removeIssueLabel(
  creds: AwbSessionCredentials,
  issueId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/labels/${encodeURIComponent(labelId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchIssueWakeups(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueWakeup[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "wakeups").map((w) => ({
    id: String(w.id ?? ""),
    issue_id: issueId,
    schedule: String(w.schedule ?? w.cron ?? w.trigger_at ?? "0 9 * * *"),
    instruction: String(w.instruction ?? ""),
    enabled: w.enabled !== false,
  }));
}

export async function createIssueWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  payload: { schedule: string; instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueWakeup> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `wk-${Date.now()}`),
    issue_id: issueId,
    schedule: String(raw.schedule ?? payload.schedule),
    instruction: String(raw.instruction ?? payload.instruction),
    enabled: true,
  };
}

export async function deleteIssueWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  wakeupId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/wakeups/${encodeURIComponent(wakeupId)}`,
    undefined,
    refreshToken,
  );
}

export async function runIssueQuickAction(
  creds: AwbSessionCredentials,
  issueId: string,
  quickActionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/quick-actions/${encodeURIComponent(quickActionId)}/run`,
    {},
    refreshToken,
  );
}

/** Pull requests linked to an issue (strictly Git/MR only; zero SVN per ADR-0039). */
export async function fetchIssuePullRequests(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssuePullRequest[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "pull_requests").map((pr) => ({
    id: String(pr.id ?? ""),
    title: String(pr.title ?? pr.url ?? "Pull Request"),
    url: String(pr.url ?? ""),
    state: String(pr.state ?? "open"),
  }));
}

export async function linkIssuePullRequest(
  creds: AwbSessionCredentials,
  issueId: string,
  url: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssuePullRequest> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests`,
    { url },
    refreshToken,
  );
  return {
    id: String(raw.id ?? `pr-${Date.now()}`),
    title: String(raw.title ?? url),
    url: String(raw.url ?? url),
    state: String(raw.state ?? "open"),
  };
}

export async function unlinkIssuePullRequest(
  creds: AwbSessionCredentials,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests/${encodeURIComponent(prId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchIssueRuns(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueRunItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/runs`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "runs").map((r) => ({
    id: String(r.id ?? ""),
    issue_id: String(r.issue_id ?? issueId),
    employee_id: r.employee_id ? String(r.employee_id) : undefined,
    employee_name: String(r.employee_name ?? r.actor_name ?? "Digital Employee"),
    status: String(r.status ?? "completed"),
    started_at: String(r.started_at ?? r.created_at ?? "刚刚"),
    duration_ms: typeof r.duration_ms === "number" ? r.duration_ms : undefined,
    tokens: typeof r.total_tokens === "number" ? r.total_tokens : typeof r.tokens === "number" ? r.tokens : undefined,
    summary: r.summary ? String(r.summary) : r.error ? String(r.error) : undefined,
  }));
}

export async function cancelIssueRun(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/runs/${encodeURIComponent(runId)}/cancel`,
    {},
    refreshToken,
  );
}

export async function retryIssueRun(
  creds: AwbSessionCredentials,
  runId: string,
  fresh = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/runs/${encodeURIComponent(runId)}/retry`,
    { fresh },
    refreshToken,
  );
}


