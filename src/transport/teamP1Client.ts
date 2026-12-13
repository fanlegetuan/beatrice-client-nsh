import type { RefreshTokenFn } from "./nodeClient";
import { reportSilentError } from "../state/diagnosticsStore";
import { teamRequest as rawTeamRequest } from "./teamClient";
import type { AwbSessionCredentials } from "./types";

function teamRequest<T>(
  creds: AwbSessionCredentials,
  path: string,
  opts?: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown },
  refreshToken?: RefreshTokenFn,
): Promise<T> {
  return rawTeamRequest<T>(creds, opts?.method ?? "GET", path, opts?.body, refreshToken);
}

// ---------------------------------------------------------------------------
// Item 10: Issue Timeline, Deliverables, Blocked-On, Duplicates, Saved Views
// ---------------------------------------------------------------------------

export interface IssueTimelineEntry {
  type: "activity" | "comment";
  id: string;
  actor_type?: string;
  actor_id?: string;
  action?: string;
  content?: string;
  author_type?: string;
  author_id?: string;
  comment_type?: string;
  thread_root_id?: string | null;
  deleted_at?: string | null;
  resolved_at?: string | null;
  reactions?: Array<{ emoji: string; count: number; reacted?: boolean }>;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface IssueDeliverableFile {
  key: string;
  latest: {
    id: string;
    blob_id?: string;
    filename: string;
    content_type?: string;
    size_bytes?: number;
    comment_id?: string;
    created_at?: string;
  };
  versions: Array<{ id: string; created_at?: string }>;
  has_thumbnail: boolean;
}

export interface IssueUnblockPatch {
  status?: "blocked";
  unblock:
    | { owner_type: "member" | "employee"; owner_id: string; ask: string }
    | { issue_ids: string[] }
    | null;
  expected_revision: number;
}

export interface SavedIssueViewRecord {
  id: string;
  space_id: string;
  user_id?: string;
  name: string;
  shared: boolean;
  config: Record<string, unknown>;
  position: number;
  revision: number;
}

/** Builds verified Beatrice `PATCH /team/v1/issues/{id}` payload for Blocked-On dependencies or owner ask. */
export function buildBlockedOnPatchBody(input: {
  expectedRevision: number;
  mode: "actor" | "issues" | "clear";
  ownerType?: "member" | "employee";
  ownerId?: string;
  ask?: string;
  issueIds?: string[];
}): IssueUnblockPatch {
  if (input.mode === "clear") {
    return { unblock: null, expected_revision: input.expectedRevision };
  }
  if (input.mode === "issues") {
    const ids = (input.issueIds ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 50);
    return {
      status: "blocked",
      unblock: ids.length > 0 ? { issue_ids: ids } : null,
      expected_revision: input.expectedRevision,
    };
  }
  return {
    status: "blocked",
    unblock: {
      owner_type: input.ownerType ?? "member",
      owner_id: (input.ownerId ?? "").trim(),
      ask: (input.ask ?? "").trim(),
    },
    expected_revision: input.expectedRevision,
  };
}

export async function fetchIssueTimeline(
  creds: AwbSessionCredentials,
  issueId: string,
  cursor?: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ entries: IssueTimelineEntry[]; next_cursor: string | null }> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const data = await teamRequest<{ entries?: IssueTimelineEntry[]; next_cursor?: string | null }>(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}/timeline${qs}`,
    {},
    refreshToken,
  );
  return {
    entries: Array.isArray(data?.entries) ? data.entries : [],
    next_cursor: data?.next_cursor ?? null,
  };
}

export async function searchIssueTimeline(
  creds: AwbSessionCredentials,
  issueId: string,
  query: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; content: string }>> {
  const data = await teamRequest<Array<{ id: string; content: string }>>(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}/timeline/search?q=${encodeURIComponent(query)}`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function resolveCommentThread(
  creds: AwbSessionCredentials,
  commentId: string,
  reopen = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/comments/${encodeURIComponent(commentId)}/resolve`,
    { method: reopen ? "DELETE" : "POST", ...(reopen ? {} : { body: {} }) },
    refreshToken,
  );
}

export async function toggleCommentReaction(
  creds: AwbSessionCredentials,
  commentId: string,
  emoji: string,
  remove = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/comments/${encodeURIComponent(commentId)}/reactions`,
    { method: remove ? "DELETE" : "POST", body: { emoji } },
    refreshToken,
  );
}

export async function fetchIssueDeliverables(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<IssueDeliverableFile[]> {
  const data = await teamRequest<{ files?: IssueDeliverableFile[] }>(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}/deliverables`,
    {},
    refreshToken,
  );
  return Array.isArray(data?.files) ? data.files : [];
}

export async function patchIssueBlockedOn(
  creds: AwbSessionCredentials,
  issueId: string,
  body: IssueUnblockPatch,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}`,
    { method: "PATCH", body },
    refreshToken,
  );
}

export async function fetchIssueDuplicates(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ duplicate_of: { id: string; identifier: string; title: string } | null; duplicates: Array<{ id: string; identifier: string; title: string }> }> {
  const data = await teamRequest<{
    duplicate_of?: { id: string; identifier: string; title: string } | null;
    duplicates?: Array<{ id: string; identifier: string; title: string }>;
  }>(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}/duplicates`,
    {},
    refreshToken,
  );
  return {
    duplicate_of: data?.duplicate_of ?? null,
    duplicates: Array.isArray(data?.duplicates) ? data.duplicates : [],
  };
}

export async function markIssueDuplicate(
  creds: AwbSessionCredentials,
  issueId: string,
  duplicateOfIssueId: string | null,
  expectedRevision: number,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/issues/${encodeURIComponent(issueId)}`,
    {
      method: "PATCH",
      body: duplicateOfIssueId
        ? { duplicate_of_issue_id: duplicateOfIssueId, expected_revision: expectedRevision }
        : { status: "todo", expected_revision: expectedRevision },
    },
    refreshToken,
  );
}

export async function fetchSavedIssueViews(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SavedIssueViewRecord[]> {
  const data = await teamRequest<SavedIssueViewRecord[]>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issue-views`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function createSavedIssueView(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; shared: boolean; config: Record<string, unknown> },
  refreshToken?: RefreshTokenFn,
): Promise<SavedIssueViewRecord> {
  return teamRequest<SavedIssueViewRecord>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issue-views`,
    { method: "POST", body: payload },
    refreshToken,
  );
}

export async function updateSavedIssueView(
  creds: AwbSessionCredentials,
  viewId: string,
  payload: { name?: string; shared?: boolean; config?: Record<string, unknown>; expected_revision: number },
  refreshToken?: RefreshTokenFn,
): Promise<SavedIssueViewRecord> {
  return teamRequest<SavedIssueViewRecord>(
    creds,
    `/team/v1/issue-views/${encodeURIComponent(viewId)}`,
    { method: "PATCH", body: payload },
    refreshToken,
  );
}

export async function deleteSavedIssueView(
  creds: AwbSessionCredentials,
  viewId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/issue-views/${encodeURIComponent(viewId)}`,
    { method: "DELETE" },
    refreshToken,
  );
}

// ---------------------------------------------------------------------------
// Item 11: Team Project Cloud Files & Resources (Strictly NO SVN per ADR-0039)
// ---------------------------------------------------------------------------

export interface TeamProjectResource {
  id: string;
  project_id: string;
  position: number;
  kind: "awb" | "ssh";
  ref: Record<string, unknown>;
  label?: string;
  has_secret?: boolean;
}

export interface ProjectCloudFileEntry {
  path: string;
  name: string;
  kind: "file" | "dir";
  size_bytes?: number;
  blob_oid?: string;
  item_count?: number;
  conflict_of?: string;
  updated_by_type?: string;
  updated_by_id?: string;
  issue_id?: string | null;
  updated_at?: string;
}

export interface ProjectFileVersionItem {
  id: string;
  path: string;
  action: string;
  size_bytes?: number;
  created_at: string;
  deleted_at?: string;
}

export async function fetchProjectResources(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectResource[]> {
  const data = await teamRequest<TeamProjectResource[]>(
    creds,
    `/team/v1/projects/${encodeURIComponent(projectId)}/resources`,
    {},
    refreshToken,
  );
  // ADR-0039 red line: filter out any legacy read-only non-awb/ssh entries defensively.
  return (Array.isArray(data) ? data : []).filter((r) => r.kind === "awb" || r.kind === "ssh");
}

export async function createProjectResource(
  creds: AwbSessionCredentials,
  projectId: string,
  payload:
    | { kind: "awb"; ref: { source: "shared" | "git" | "new"; git_url?: string; ref?: string; name?: string }; label?: string }
    | { kind: "ssh"; ref: { host?: string; port?: number; user?: string; auth?: "key" | "password"; dir?: string }; source_host_id?: string; secret?: string; label?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamProjectResource> {
  return teamRequest<TeamProjectResource>(
    creds,
    `/team/v1/projects/${encodeURIComponent(projectId)}/resources`,
    { method: "POST", body: payload },
    refreshToken,
  );
}

export async function deleteProjectResource(
  creds: AwbSessionCredentials,
  resourceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}`,
    { method: "DELETE" },
    refreshToken,
  );
}

export async function listProjectResourceFiles(
  creds: AwbSessionCredentials,
  resourceId: string,
  sourceKind: "shared" | "git" | "ssh",
  relPath = "",
  refreshToken?: RefreshTokenFn,
): Promise<ProjectCloudFileEntry[]> {
  const seg = sourceKind === "git" ? "git/tree" : sourceKind === "ssh" ? "ssh/tree" : "files";
  const qs = relPath ? `?path=${encodeURIComponent(relPath)}` : "";
  const data = await teamRequest<{ entries?: ProjectCloudFileEntry[] }>(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/${seg}${qs}`,
    {},
    refreshToken,
  );
  return Array.isArray(data?.entries) ? data.entries : [];
}

export async function createProjectResourceFolder(
  creds: AwbSessionCredentials,
  resourceId: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/folders`,
    { method: "POST", body: { path } },
    refreshToken,
  );
}

export async function moveProjectResourceFile(
  creds: AwbSessionCredentials,
  resourceId: string,
  from: string,
  to: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/move`,
    { method: "POST", body: { from, to } },
    refreshToken,
  );
}

export async function deleteProjectResourceFile(
  creds: AwbSessionCredentials,
  resourceId: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files?path=${encodeURIComponent(path)}`,
    { method: "DELETE" },
    refreshToken,
  );
}

export async function fetchProjectFileHistory(
  creds: AwbSessionCredentials,
  resourceId: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<ProjectFileVersionItem[]> {
  const data = await teamRequest<ProjectFileVersionItem[]>(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/history?path=${encodeURIComponent(path)}`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function fetchProjectDeletedFiles(
  creds: AwbSessionCredentials,
  resourceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ProjectFileVersionItem[]> {
  const data = await teamRequest<ProjectFileVersionItem[]>(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/deleted`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function restoreProjectFileVersion(
  creds: AwbSessionCredentials,
  resourceId: string,
  versionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/restore`,
    { method: "POST", body: { version_id: versionId } },
    refreshToken,
  );
}

// ---------------------------------------------------------------------------
// Item 12: Remaining Space Settings Tabs & Guest / Share-Link Onboarding
// ---------------------------------------------------------------------------

export interface SpaceCustomProperty {
  id: string;
  name: string;
  description?: string;
  type:
    | "text"
    | "number"
    | "select"
    | "multi_select"
    | "date"
    | "checkbox"
    | "url"
    | "actor"
    | "multi_actor"
    | "multi_text"
    | "multi_url";
  archived?: boolean;
  archived_at?: string | null;
  config?: { options?: Array<{ id?: string; name: string; color?: string }> };
}

export interface SpaceVcsConnection {
  id: string;
  instance_url: string;
  repo_namespace?: string;
  webhook_url?: string;
  webhook_secret?: string;
}

export interface SpaceWakeupChildDoneConfig {
  builtin_instruction: string;
  /** Number of in-progress issues currently overriding the space default wakeup instruction. */
  customized: number;
  instruction_max_bytes: number;
}

export async function fetchSpaceSystemWakeupConfig(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceWakeupChildDoneConfig> {
  const data = await teamRequest<Partial<SpaceWakeupChildDoneConfig>>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/system-wakeups/child_done`,
    {},
    refreshToken,
  );
  return {
    builtin_instruction: String(data?.builtin_instruction ?? "Notify parent issue when all child issues complete."),
    customized: typeof data?.customized === "number" ? data.customized : Number(data?.customized ?? 0) || 0,
    instruction_max_bytes: typeof data?.instruction_max_bytes === "number" ? data.instruction_max_bytes : 4000,
  };
}

export async function saveSpaceSystemWakeupConfig(
  creds: AwbSessionCredentials,
  spaceId: string,
  enabled: boolean | undefined,
  customInstruction: string | null | undefined,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const settings: Record<string, unknown> = {};
  if (enabled !== undefined) settings.system_wakeup_child_done = enabled ? null : false;
  if (customInstruction !== undefined) settings.system_wakeup_child_done_instruction = customInstruction?.trim() || null;
  await teamRequest(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}`,
    { method: "PATCH", body: { settings } },
    refreshToken,
  );
}

export async function fetchSpaceProperties(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceCustomProperty[]> {
  const data = await teamRequest<Array<SpaceCustomProperty & { archived_at?: string | null }>>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/properties?include_archived=true`,
    {},
    refreshToken,
  );
  if (!Array.isArray(data)) return [];
  return data.map((p) => ({
    ...p,
    archived: Boolean(p.archived_at ?? p.archived),
  }));
}

export async function createSpaceProperty(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; description?: string; type: SpaceCustomProperty["type"]; config?: SpaceCustomProperty["config"] },
  refreshToken?: RefreshTokenFn,
): Promise<SpaceCustomProperty> {
  return teamRequest<SpaceCustomProperty>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/properties`,
    { method: "POST", body: payload },
    refreshToken,
  );
}

export async function archiveSpaceProperty(
  creds: AwbSessionCredentials,
  propertyId: string,
  archived: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/properties/${encodeURIComponent(propertyId)}`,
    { method: "PATCH", body: { archived } },
    refreshToken,
  );
}

export async function deleteSpaceProperty(
  creds: AwbSessionCredentials,
  propertyId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/properties/${encodeURIComponent(propertyId)}`,
    { method: "DELETE" },
    refreshToken,
  );
}

export async function fetchSpaceNotificationPrefs(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, "all" | "muted" | "key_updates">> {
  const data = await teamRequest<{ preferences?: Record<string, "all" | "muted" | "key_updates"> }>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/notification-preferences`,
    {},
    refreshToken,
  );
  return data?.preferences ?? {};
}

export async function saveSpaceNotificationPrefs(
  creds: AwbSessionCredentials,
  spaceId: string,
  preferences: Record<string, "all" | "muted" | "key_updates">,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/notification-preferences`,
    { method: "PUT", body: { preferences } },
    refreshToken,
  );
}

export async function fetchSpaceVcsConnections(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceVcsConnection[]> {
  const data = await teamRequest<SpaceVcsConnection[]>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/vcs/connections`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function createSpaceVcsConnection(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { instance_url: string; access_token: string },
  refreshToken?: RefreshTokenFn,
): Promise<SpaceVcsConnection> {
  return teamRequest<SpaceVcsConnection>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/vcs/connections`,
    { method: "POST", body: payload },
    refreshToken,
  );
}

export async function deleteSpaceVcsConnection(
  creds: AwbSessionCredentials,
  connId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/vcs/connections/${encodeURIComponent(connId)}`,
    { method: "DELETE" },
    refreshToken,
  );
}

export interface TeamMeSettings {
  id: string;
  username?: string;
  display_name?: string;
  profile_description?: string;
  timezone?: string;
  onboarded_at?: string | null;
  solo_team_tools?: boolean;
  solo_quota_auto_resume?: boolean;
  team_quota_auto_retry?: boolean;
}

export async function fetchTeamMeSettings(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamMeSettings> {
  return teamRequest<TeamMeSettings>(creds, "/team/v1/me", { method: "GET" }, refreshToken);
}

export async function patchTeamMeSettings(
  creds: AwbSessionCredentials,
  patch: {
    solo_team_tools?: boolean;
    solo_quota_auto_resume?: boolean;
    team_quota_auto_retry?: boolean;
    profile_description?: string;
    timezone?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamMeSettings | undefined> {
  return teamRequest<TeamMeSettings | undefined>(
    creds,
    "/team/v1/me",
    { method: "PATCH", body: patch },
    refreshToken,
  );
}

export async function previewShareLinkJoin(
  creds: AwbSessionCredentials,
  code: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ space_name: string; role: string; creator_name?: string; already_member?: boolean; space_id?: string }> {
  return teamRequest(
    creds,
    `/team/v1/share-links/${encodeURIComponent(code)}`,
    {},
    refreshToken,
  );
}

export async function acceptShareLinkJoin(
  creds: AwbSessionCredentials,
  code: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ space?: { id: string; name: string } }> {
  return teamRequest(
    creds,
    "/team/v1/share-links/join",
    { method: "POST", body: { code } },
    refreshToken,
  );
}

export async function updateSpaceGuestProjects(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  projectIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/guests/${encodeURIComponent(userId)}`,
    { method: "PUT", body: { project_ids: projectIds.slice(0, 100) } },
    refreshToken,
  );
}

export async function completeTeamOnboarding(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "/team/v1/me/onboarding/complete", { method: "POST", body: {} }, refreshToken);
}

// ---------------------------------------------------------------------------
// Item 13: Employee Workspace Access, Skills Binding, Usage Overview & Errors
// ---------------------------------------------------------------------------

export interface EmployeeWorkspaceAccessTicket {
  node: { id: string; url: string };
  token: string;
  workspaces: Array<{
    name: string;
    kind: "issue" | "goal" | "project" | "other";
    title: string | null;
    identifier: string | null;
    running: boolean;
    ssh: { host: string; dir: string } | null;
    scratch: boolean;
  }>;
  ssh_hosts: Array<{ id: string; user: string; host: string }>;
}

export interface EmployeeBoundSkill {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  origin?: string;
}

export interface EmployeeLocalSkill {
  name: string;
  description?: string;
  provider?: string;
  path?: string;
  disabled: boolean;
}

export interface SpaceUsageTotalsFields {
  run_count: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_creation_tokens?: number;
  cost_usd?: number;
  total_seconds?: number;
  duration_count?: number;
  failed_count?: number;
  cancelled_count?: number;
  issue_count?: number;
}

export interface SpaceUsageOverviewPayload {
  daily: Array<SpaceUsageTotalsFields & { date: string }>;
  by_employee: Array<SpaceUsageTotalsFields & { employee_id: string; name: string; archived?: boolean }>;
  by_squad?: Array<
    SpaceUsageTotalsFields & {
      squad_id: string;
      members?: Array<SpaceUsageTotalsFields & { employee_id: string }>;
    }
  >;
  failures_daily: Array<{ date: string; status: string; failure_reason: string; run_count: number }>;
  failures_by_employee: Array<{ employee_id: string; name: string; status: string; failure_reason: string; run_count: number }>;
  failed_runs: {
    runs: Array<{
      id: string;
      employee_id?: string;
      status: string;
      reason: string;
      issue_id?: string | null;
      issue_identifier: string | null;
      issue_title: string | null;
      issue_deleted?: boolean;
      chat_id?: string | null;
      chat_title?: string | null;
      completed_at?: string | null;
      created_at?: string;
    }>;
    hidden: Array<{ employee_id: string; reason: string; cause: string; run_count: number }>;
  };
}

export async function requestEmployeeWorkspaceAccess(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeWorkspaceAccessTicket> {
  return teamRequest<EmployeeWorkspaceAccessTicket>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/workspace-access`,
    { method: "POST", body: {} },
    refreshToken,
  );
}

export async function auditEmployeeWorkspaceEvent(
  creds: AwbSessionCredentials,
  employeeId: string,
  payload: { action: "dir" | "terminal"; workspace?: string; ssh?: { host: string; dir: string } },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/workspace-events`,
    { method: "POST", body: payload },
    refreshToken,
  ).catch((err) => reportSilentError("transport.teamP1Client", err));
}

export async function fetchEmployeeBoundSkills(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeBoundSkill[]> {
  const data = await teamRequest<EmployeeBoundSkill[]>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/skills`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function fetchEmployeeLocalSkills(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeLocalSkill[]> {
  const data = await teamRequest<EmployeeLocalSkill[]>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/local-skills`,
    {},
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function bindEmployeeSkills(
  creds: AwbSessionCredentials,
  employeeId: string,
  skillIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeBoundSkill[]> {
  const data = await teamRequest<EmployeeBoundSkill[]>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/skills/add`,
    { method: "POST", body: { skill_ids: skillIds } },
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function setEmployeeBoundSkillEnabled(
  creds: AwbSessionCredentials,
  employeeId: string,
  skillId: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeBoundSkill[]> {
  const data = await teamRequest<EmployeeBoundSkill[]>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/skills/${encodeURIComponent(skillId)}/enabled`,
    { method: "PUT", body: { enabled } },
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function unbindEmployeeSkill(
  creds: AwbSessionCredentials,
  employeeId: string,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeBoundSkill[]> {
  const data = await teamRequest<EmployeeBoundSkill[]>(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/skills/${encodeURIComponent(skillId)}`,
    { method: "DELETE" },
    refreshToken,
  );
  return Array.isArray(data) ? data : [];
}

export async function setEmployeeLocalSkillEnabled(
  creds: AwbSessionCredentials,
  employeeId: string,
  name: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    `/team/v1/employees/${encodeURIComponent(employeeId)}/runtime-skills/enabled`,
    { method: "PUT", body: { name, enabled } },
    refreshToken,
  );
}

export async function fetchSpaceUsageOverview(
  creds: AwbSessionCredentials,
  spaceId: string,
  days = 30,
  tz?: string,
  refreshToken?: RefreshTokenFn,
  projectId?: string,
): Promise<SpaceUsageOverviewPayload> {
  let viewerTz = tz;
  if (!viewerTz) {
    try {
      viewerTz = new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      viewerTz = "UTC";
    }
  }
  const params = new URLSearchParams({ days: String(days), tz: viewerTz });
  if (projectId?.trim()) params.set("project_id", projectId.trim());
  const data = await teamRequest<Partial<SpaceUsageOverviewPayload>>(
    creds,
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/usage/overview?${params.toString()}`,
    {},
    refreshToken,
  );
  return {
    daily: Array.isArray(data?.daily) ? data.daily : [],
    by_employee: Array.isArray(data?.by_employee) ? data.by_employee : [],
    by_squad: Array.isArray(data?.by_squad) ? data.by_squad : [],
    failures_daily: Array.isArray(data?.failures_daily) ? data.failures_daily : [],
    failures_by_employee: Array.isArray(data?.failures_by_employee) ? data.failures_by_employee : [],
    failed_runs: {
      runs: Array.isArray(data?.failed_runs?.runs) ? data.failed_runs.runs : [],
      hidden: Array.isArray(data?.failed_runs?.hidden) ? data.failed_runs.hidden : [],
    },
  };
}
