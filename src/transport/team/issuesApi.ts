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
  const comments: TeamCommentEntry[] = commentsList.map((c) => ({
    id: String(c.id ?? ""),
    issue_id: String(c.issue_id ?? issueId),
    author_id: c.author_id ? String(c.author_id) : undefined,
    author_name: String(c.author_name ?? c.author_id ?? "Member"),
    author_type: (c.author_type as TeamCommentEntry["author_type"]) ?? "member",
    content: String(c.content ?? ""),
    revision: typeof c.revision === "number" ? c.revision : undefined,
    created_at: String(c.created_at ?? ""),
  }));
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
  return {
    id: String(issue.id ?? issueId),
    space_id: String(issue.space_id ?? ""),
    identifier: String(issue.identifier ?? "TEAM"),
    title: String(issue.title ?? ""),
    description: String(issue.description ?? ""),
    status_id: issue.status_id ? String(issue.status_id) : undefined,
    status_name: String(issue.status_name ?? "Open"),
    priority: (issue.priority as TeamIssueDetail["priority"]) ?? "medium",
    assignee_id: issue.assignee_id ? String(issue.assignee_id) : undefined,
    assignee_type: issue.assignee_type as TeamIssueDetail["assignee_type"],
    assignee_name: String(issue.assignee_name ?? issue.assignee_id ?? "Unassigned"),
    revision: typeof issue.revision === "number" ? issue.revision : undefined,
    attachments,
    reactions,
    updated_at: String(issue.updated_at ?? ""),
    comments,
  };
}

export async function fetchSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  mineOnly = false,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueSummary[]> {
  const sp = encodeURIComponent(spaceId);
  const path = mineOnly ? `/team/v1/spaces/${sp}/my-issues` : `/team/v1/spaces/${sp}/issues`;
  const raw = await teamRequest<unknown>(creds, "GET", path, undefined, refreshToken);
  return extractList<Record<string, unknown>>(raw, "issues").map((it) => ({
    id: String(it.id ?? ""),
    space_id: String(it.space_id ?? spaceId),
    identifier: String(it.identifier ?? "TEAM"),
    title: String(it.title ?? "Untitled"),
    status_id: it.status_id ? String(it.status_id) : undefined,
    status_name: String(it.status_name ?? "Open"),
    priority: (it.priority as TeamIssueSummary["priority"]) ?? "medium",
    assignee_id: it.assignee_id ? String(it.assignee_id) : undefined,
    assignee_type: it.assignee_type as TeamIssueSummary["assignee_type"],
    assignee_name: String(it.assignee_name ?? "Unassigned"),
    project_id: it.project_id ? String(it.project_id) : undefined,
    updated_at: String(it.updated_at ?? ""),
  }));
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

/** Build Control Plane PATCH /team/v1/issues/{id} wire body matching Beatrice IssueProperties.tsx. */
export function buildIssuePatchWireBody(
  patch: {
    status?: string;
    status_name?: string;
    status_id?: string;
    priority?: string;
    title?: string;
    description?: string;
    assignee_type?: string;
    assignee_id?: string | null;
    project_id?: string | null;
    parent_issue_id?: string | null;
    due_date?: string | null;
    properties?: Record<string, unknown>;
    meta?: Record<string, string>;
    revision?: number;
  },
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
  if (patch.parent_issue_id !== undefined) body.parent_issue_id = patch.parent_issue_id;
  if (patch.due_date !== undefined) body.due_date = patch.due_date;
  if (patch.properties !== undefined) body.properties = patch.properties;
  if (patch.meta !== undefined) body.meta = patch.meta;
  if (patch.revision !== undefined) body.revision = patch.revision;
  return body;
}

export async function patchTeamIssue(
  creds: AwbSessionCredentials,
  issueId: string,
  patch: {
    status?: string;
    status_name?: string;
    status_id?: string;
    priority?: string;
    title?: string;
    description?: string;
    assignee_type?: string;
    assignee_id?: string | null;
    project_id?: string | null;
    parent_issue_id?: string | null;
    due_date?: string | null;
    properties?: Record<string, unknown>;
    meta?: Record<string, string>;
    revision?: number;
  },
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<void> {
  const wireBody = buildIssuePatchWireBody(patch, statuses);
  await teamRequest(creds, "PATCH", `/team/v1/issues/${encodeURIComponent(issueId)}`, wireBody, refreshToken);
}

// --- Wave C: Issues batch, labels, wakeups, PRs, Quick Action run ---

export async function batchUpdateSpaceIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueIds: string[],
  fields: { status?: string; priority?: string },
  refreshToken?: RefreshTokenFn,
  statuses?: Array<{ key?: string; name: string }>,
): Promise<void> {
  const wireFields: { status?: string; priority?: string } = {
    ...(fields.status ? { status: statusNameToWireKey(fields.status, statuses) } : {}),
    ...(fields.priority ? { priority: fields.priority } : {}),
  };
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/batch`,
    { issue_ids: issueIds, fields: wireFields },
    refreshToken,
  );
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


