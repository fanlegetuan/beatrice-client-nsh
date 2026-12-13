import type { RefreshTokenFn } from "../nodeClient";
import type { AwbSessionCredentials, TeamLabelEntry, TeamMcpServerItem, TeamQuickActionItem, TeamSpaceItem, TeamStatusEntry } from "../types";
import { teamRequest } from "./core";

/**
 * Verified Control Plane REST calls for Space Settings mutations and Guest Space Portal (`/team/v1/spaces/{id}/guest/*`).
 * Every method and path is verified against `awb_cp/team/{spaces,guests,issues,workflows,quick_actions,mcp,vcs}.py`.
 * Strictly zero IM bot / `/channels/*` or SVN endpoints (AWB Hide List / ADR-0039).
 */

export async function fetchSpaceDetail(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}`,
    undefined,
    refreshToken,
  );
  return {
    id: String(raw.id ?? spaceId),
    name: String(raw.name ?? ""),
    slug: String(raw.slug ?? ""),
    role: String(raw.role ?? "member"),
    issue_prefix: String(raw.issue_prefix ?? "TEAM"),
    icon: typeof raw.icon === "string" ? raw.icon : undefined,
    description: typeof raw.description === "string" ? raw.description : undefined,
    context: typeof raw.context === "string" ? raw.context : undefined,
    settings:
      raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
        ? (raw.settings as Record<string, unknown>)
        : undefined,
    pinned: Boolean(raw.pinned ?? raw.pinned_at),
  };
}

/** Owner-only space deletion (`spaces.py:661`). */
export async function deleteTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/spaces/${encodeURIComponent(spaceId)}`, undefined, refreshToken);
}

/** Updates an existing label (`issues.py:2698`, `LabelsSettings.tsx:190`). */
export async function updateSpaceLabel(
  creds: AwbSessionCredentials,
  labelId: string,
  patch: { name: string; description: string; color: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamLabelEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/labels/${encodeURIComponent(labelId)}`,
    patch,
    refreshToken,
  );
  return {
    id: String(raw?.id ?? labelId),
    name: String(raw?.name ?? patch.name),
    color: String(raw?.color ?? patch.color),
    description: String(raw?.description ?? patch.description),
    resource_type: raw?.resource_type === "skill" ? "skill" : "issue",
    usage_count: typeof raw?.usage_count === "number" ? raw.usage_count : undefined,
    updated_at: typeof raw?.updated_at === "string" ? raw.updated_at : undefined,
  };
}

/** Updates a custom issue status (`workflows.py:1458`, `StatusLibrary.tsx:76`). */
export async function updateSpaceStatus(
  creds: AwbSessionCredentials,
  statusId: string,
  patch: { name: string; color: string; description: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamStatusEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/statuses/${encodeURIComponent(statusId)}`,
    patch,
    refreshToken,
  );
  return {
    id: String(raw?.id ?? statusId),
    key: typeof raw?.key === "string" ? raw.key : undefined,
    name: String(raw?.name ?? patch.name),
    color: String(raw?.color ?? patch.color),
    description: String(raw?.description ?? patch.description),
    category: typeof raw?.category === "string" ? raw.category : undefined,
    is_system: Boolean(raw?.is_system),
    position: typeof raw?.position === "number" ? raw.position : undefined,
  };
}

/** Updates a custom property definition (`issues.py:2734`, `PropertiesSettings.tsx:225`). */
export async function updateSpaceProperty(
  creds: AwbSessionCredentials,
  propertyId: string,
  patch: { name?: string; description?: string; config?: { options?: Array<{ id?: string; name: string; color?: string }> } },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/properties/${encodeURIComponent(propertyId)}`,
    patch,
    refreshToken,
  );
}

/** Updates or archives/restores a quick action (`quick_actions.py:384`, `QuickActionsSettings.tsx:133,141`). */
export async function updateSpaceQuickAction(
  creds: AwbSessionCredentials,
  quickActionId: string,
  patch: Partial<{
    name: string;
    description: string;
    visibility: "private" | "public";
    target_type: "" | "employee" | "squad";
    target_id: string;
    prompt: string;
    status: "active" | "archived";
  }>,
  refreshToken?: RefreshTokenFn,
): Promise<Partial<TeamQuickActionItem>> {
  return teamRequest<Partial<TeamQuickActionItem>>(
    creds,
    "PATCH",
    `/team/v1/quick-actions/${encodeURIComponent(quickActionId)}`,
    patch,
    refreshToken,
  );
}

/** Renames or replaces config of a space MCP server (`mcp.py:341`, `mcp.ts:118-119`: MUST use PUT). */
export async function updateSpaceMcpServer(
  creds: AwbSessionCredentials,
  spaceId: string,
  serverId: string,
  body: { name?: string; config?: Record<string, unknown> },
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers/${encodeURIComponent(serverId)}`,
    body,
    refreshToken,
  );
  return {
    id: String(raw?.id ?? serverId),
    space_id: String(raw?.space_id ?? spaceId),
    name: String(raw?.name ?? body.name ?? ""),
    transport: String(raw?.transport ?? (body.config?.command ? "stdio" : "http")),
    enabled: raw?.enabled !== false,
    employee_count: Number(raw?.employee_count ?? 0),
  };
}

/** Updates GitLab default repository group namespace (`vcs.py:1213`, `CodeSettings.tsx:503`). */
export async function patchVcsConnectionNamespace(
  creds: AwbSessionCredentials,
  connId: string,
  repoNamespace: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/vcs/connections/${encodeURIComponent(connId)}`,
    { repo_namespace: repoNamespace },
    refreshToken,
  );
}

/** Fetches granted project IDs for a guest user (`guests.py:334`, `MembersSettings.tsx:181`). */
export async function fetchSpaceGuestGrants(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ project_ids: string[] }> {
  const raw = await teamRequest<{ project_ids?: string[] }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/guests/${encodeURIComponent(userId)}`,
    undefined,
    refreshToken,
  );
  return { project_ids: Array.isArray(raw?.project_ids) ? raw.project_ids : [] };
}

// ---------------------------------------------------------------------------
// Guest Space Portal APIs (Upstream `guests/GuestSpace.tsx` & `awb_cp/team/guests.py:347-450`)
// ---------------------------------------------------------------------------

export interface GuestProjectItem {
  id: string;
  title: string;
  description: string;
}

export interface GuestIssueSummary {
  id: string;
  identifier: string;
  title: string;
  status: string;
}

export interface GuestCommentItem {
  id: string;
  content: string;
  author: string;
  mine: boolean;
  deleted: boolean;
  revision: number;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  attachments: Array<{ id: string; blob_id: string; filename: string }>;
}

export interface GuestIssueDetail extends GuestIssueSummary {
  description: string;
  subscribed: boolean;
  can_undo_unsubscribe: boolean;
  active_employee: { name: string; started_at: string | null } | null;
  mention_candidates: Array<{ id: string; name: string }>;
  comments: GuestCommentItem[];
}

export interface GuestNoticeItem {
  id: string;
  issue_id: string;
  title: string;
  read: boolean;
}

export interface GuestProjectProgress {
  total: number;
  completed?: number;
  done?: number;
  in_progress?: number;
  percent?: number;
  by_category?: Record<string, number>;
}

export interface GuestProjectActivityEntry {
  id: string;
  action: string;
  author: string;
  created_at: string;
  issue: { id: string; identifier: string; title: string };
}

export interface GuestProjectActivityPage {
  entries: GuestProjectActivityEntry[];
  next_cursor: string | null;
}

function guestBase(spaceId: string): string {
  return `/team/v1/spaces/${encodeURIComponent(spaceId)}/guest`;
}

export async function fetchGuestProjects(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GuestProjectItem[]> {
  const res = await teamRequest<GuestProjectItem[]>(creds, "GET", `${guestBase(spaceId)}/projects`, undefined, refreshToken);
  return Array.isArray(res) ? res : [];
}

export async function fetchGuestIssues(
  creds: AwbSessionCredentials,
  spaceId: string,
  params?: { project_id?: string; q?: string; participating?: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<GuestIssueSummary[]> {
  const qsParts: string[] = [];
  if (params?.project_id) qsParts.push(`project_id=${encodeURIComponent(params.project_id)}`);
  if (params?.q?.trim()) qsParts.push(`q=${encodeURIComponent(params.q.trim())}`);
  if (params?.participating) qsParts.push("participating=true");
  const qs = qsParts.length ? `?${qsParts.join("&")}` : "";
  const res = await teamRequest<GuestIssueSummary[]>(creds, "GET", `${guestBase(spaceId)}/issues${qs}`, undefined, refreshToken);
  return Array.isArray(res) ? res : [];
}

export async function fetchGuestIssueDetail(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GuestIssueDetail> {
  return teamRequest<GuestIssueDetail>(
    creds,
    "GET",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchGuestNotices(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GuestNoticeItem[]> {
  const res = await teamRequest<GuestNoticeItem[]>(creds, "GET", `${guestBase(spaceId)}/notices`, undefined, refreshToken);
  return Array.isArray(res) ? res : [];
}

export async function markGuestNoticeRead(
  creds: AwbSessionCredentials,
  spaceId: string,
  noticeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `${guestBase(spaceId)}/notices/${encodeURIComponent(noticeId)}/read`,
    {},
    refreshToken,
  );
}

export async function fetchGuestNotificationPrefs(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ archive_on_comment: boolean }> {
  const res = await teamRequest<{ archive_on_comment?: boolean }>(
    creds,
    "GET",
    `${guestBase(spaceId)}/notification-preferences`,
    undefined,
    refreshToken,
  );
  return { archive_on_comment: Boolean(res?.archive_on_comment) };
}

export async function saveGuestNotificationPrefs(
  creds: AwbSessionCredentials,
  spaceId: string,
  archiveOnComment: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `${guestBase(spaceId)}/notification-preferences`,
    { archive_on_comment: archiveOnComment },
    refreshToken,
  );
}

export async function fetchGuestProjectProgress(
  creds: AwbSessionCredentials,
  spaceId: string,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GuestProjectProgress> {
  return teamRequest<GuestProjectProgress>(
    creds,
    "GET",
    `${guestBase(spaceId)}/projects/${encodeURIComponent(projectId)}/progress`,
    undefined,
    refreshToken,
  );
}

export async function fetchGuestProjectActivity(
  creds: AwbSessionCredentials,
  spaceId: string,
  projectId: string,
  before?: string,
  refreshToken?: RefreshTokenFn,
): Promise<GuestProjectActivityPage> {
  const qs = before ? `?before=${encodeURIComponent(before)}` : "";
  const res = await teamRequest<Partial<GuestProjectActivityPage>>(
    creds,
    "GET",
    `${guestBase(spaceId)}/projects/${encodeURIComponent(projectId)}/activity${qs}`,
    undefined,
    refreshToken,
  );
  return {
    entries: Array.isArray(res?.entries) ? res.entries : [],
    next_cursor: typeof res?.next_cursor === "string" ? res.next_cursor : null,
  };
}

export async function postGuestIssueComment(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}/comments`,
    { content },
    refreshToken,
  );
}

export async function patchGuestIssueComment(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  commentId: string,
  content: string,
  expectedRevision: number,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}/comments/${encodeURIComponent(commentId)}`,
    { content, expected_revision: expectedRevision },
    refreshToken,
  );
}

export async function deleteGuestIssueComment(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  commentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}/comments/${encodeURIComponent(commentId)}`,
    undefined,
    refreshToken,
  );
}

export async function toggleGuestCommentReaction(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  commentId: string,
  emoji: string,
  active: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}/comments/${encodeURIComponent(commentId)}/reaction`,
    { emoji, active },
    refreshToken,
  );
}

export async function updateGuestIssueSubscription(
  creds: AwbSessionCredentials,
  spaceId: string,
  issueId: string,
  action: "subscribe" | "unsubscribe" | "subtree" | "undo",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `${guestBase(spaceId)}/issues/${encodeURIComponent(issueId)}/subscription`,
    { action },
    refreshToken,
  );
}
