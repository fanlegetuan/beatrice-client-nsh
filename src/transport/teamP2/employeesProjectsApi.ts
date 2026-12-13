import { buildCpFetchTarget } from "../controlPlane";
import type { RefreshTokenFn } from "../nodeClient";
import { teamRequest } from "../team/core";
import type { AwbSessionCredentials } from "../types";

export interface EmployeeDraftSessionSummary {
  id: string;
  engine: "claude" | "codex";
  name: string;
  last_message: string;
  updated_at: string;
}

export interface GoalMergeProtectionEntry {
  project_id: string;
  project_name: string;
  state: "protected" | "unprotected" | "unknown" | "no_connection" | "not_git";
  detail: string;
}

// --- Employees ---

export async function fetchEmployeeDetailById(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/employees/${encodeURIComponent(employeeId)}`, undefined, refreshToken);
}

export async function deleteTeamEmployee(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; deleted: boolean }> {
  return teamRequest(creds, "DELETE", `/team/v1/employees/${encodeURIComponent(employeeId)}`, undefined, refreshToken);
}

export async function cancelEmployeeTasks(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ cancelled: number }> {
  return teamRequest(creds, "POST", `/team/v1/employees/${encodeURIComponent(employeeId)}/cancel-tasks`, {}, refreshToken);
}

export async function fetchEmployeeDiskUsage(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ bytes: number | null }> {
  return teamRequest(creds, "GET", `/team/v1/employees/${encodeURIComponent(employeeId)}/disk-usage`, undefined, refreshToken);
}

export async function fetchEmployeeRevisions(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; created_at?: string; summary?: string }>> {
  const res = await teamRequest<
    | Array<{ id: string; created_at?: string; summary?: string }>
    | { revisions?: Array<{ id: string; created_at?: string; summary?: string }>; has_more?: boolean; next_cursor?: string | null }
  >(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/revisions?limit=50`,
    undefined,
    refreshToken,
  );
  if (Array.isArray(res)) return res;
  return Array.isArray(res?.revisions) ? res.revisions : [];
}

export async function fetchEmployeeUsage(
  creds: AwbSessionCredentials,
  employeeId: string,
  days = 30,
  refreshToken?: RefreshTokenFn,
  tz?: string,
): Promise<{ total_runs?: number; total_cost_usd?: number; daily?: Array<{ date: string; run_count: number }> }> {
  let viewerTz = tz;
  if (!viewerTz && typeof Intl !== "undefined") {
    try {
      viewerTz = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      viewerTz = undefined;
    }
  }
  const qs = new URLSearchParams({ days: String(days) });
  if (viewerTz) qs.set("tz", viewerTz);
  return teamRequest(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/usage?${qs.toString()}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceIssueFacets(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ total: number; facets: Record<string, Record<string, number>> }> {
  const res = await teamRequest<{ total?: number; facets?: Record<string, Record<string, number>> }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/facets`,
    undefined,
    refreshToken,
  );
  return {
    total: Number(res?.total ?? 0),
    facets: res?.facets && typeof res.facets === "object" ? res.facets : {},
  };
}

export async function transferEmployeeOwnership(
  creds: AwbSessionCredentials,
  employeeId: string,
  ownerId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/transfer`,
    { owner_id: ownerId },
    refreshToken,
  );
}

export async function ensureBeatriceEmployee(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: { engine: "claude" | "codex"; language: "zh" | "en"; model?: string; effort?: string },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> & { created: boolean }> {
  const wireBody: Record<string, unknown> = { engine: body.engine, language: body.language };
  const cleanModel = body.model?.trim();
  if (cleanModel) {
    wireBody.model = cleanModel;
    wireBody.effort = body.effort ?? "";
  }
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/beatrice`,
    wireBody,
    refreshToken,
  );
}

export async function sendEmployeeDraftTurn(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    message: string;
    engine: "claude" | "codex";
    model: string;
    session_id?: string;
    draft?: Record<string, unknown>;
    turn_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ session_id: string; reply: string; patch: Record<string, unknown>; messages: Array<Record<string, unknown>> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft`,
    body,
    refreshToken,
  );
}

export async function cancelEmployeeDraftTurn(
  creds: AwbSessionCredentials,
  spaceId: string,
  turnId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ cancelled: boolean }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft/cancel`,
    { turn_id: turnId },
    refreshToken,
  );
}

export async function listEmployeeDraftSessions(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeDraftSessionSummary[]> {
  const res = await teamRequest<EmployeeDraftSessionSummary[]>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft-sessions`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; space_id: string; engine: "claude" | "codex"; messages: Array<Record<string, unknown>>; draft: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

export async function saveEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  draft: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<{ saved: boolean }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}/draft`,
    { draft },
    refreshToken,
  );
}

export async function deleteEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ deleted: boolean }> {
  return teamRequest(
    creds,
    "DELETE",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

// --- Goals & Projects ---

export async function fetchGoalDetailById(
  creds: AwbSessionCredentials,
  goalId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/goals/${encodeURIComponent(goalId)}`, undefined, refreshToken);
}

export async function patchTeamGoal(
  creds: AwbSessionCredentials,
  goalId: string,
  patch: {
    title?: string;
    description?: string;
    scope?: string;
    constraints?: string;
    done_when?: string;
    stop_if?: string;
    token_budget?: number | null;
    due_date?: string | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/goals/${encodeURIComponent(goalId)}`, patch, refreshToken);
}

export async function fetchGoalMergeProtection(
  creds: AwbSessionCredentials,
  goalId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GoalMergeProtectionEntry[]> {
  const res = await teamRequest<GoalMergeProtectionEntry[]>(
    creds,
    "GET",
    `/team/v1/goals/${encodeURIComponent(goalId)}/merge-protection`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchProjectDetailById(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/projects/${encodeURIComponent(projectId)}`, undefined, refreshToken);
}

export async function patchTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  patch: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "PATCH", `/team/v1/projects/${encodeURIComponent(projectId)}`, patch, refreshToken);
}

export async function deleteTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/projects/${encodeURIComponent(projectId)}`, undefined, refreshToken);
}

export async function archiveTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  archived: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ paused_autopilot_ids?: string[] }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/projects/${encodeURIComponent(projectId)}/archive`,
    { archived },
    refreshToken,
  );
}

export async function fetchProjectSubscription(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ subscribed: boolean }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/projects/${encodeURIComponent(projectId)}/subscription`,
    undefined,
    refreshToken,
  );
}

export async function setProjectSubscription(
  creds: AwbSessionCredentials,
  projectId: string,
  subscribed: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ subscribed: boolean }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/projects/${encodeURIComponent(projectId)}/subscription`,
    { subscribed },
    refreshToken,
  );
}

export async function assignProjectWorkflow(
  creds: AwbSessionCredentials,
  projectId: string,
  body: { workflow_id: string | null; dry_run?: true; status_mapping?: Record<string, string> },
  refreshToken?: RefreshTokenFn,
): Promise<{ plan?: Record<string, unknown>; updated_issues?: number }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/projects/${encodeURIComponent(projectId)}/workflow`,
    body,
    refreshToken,
  );
}

export async function fetchProjectResourceFileContent(
  creds: AwbSessionCredentials,
  resourceId: string,
  query: { path?: string; versionId?: string },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const qs = query.versionId
    ? `version_id=${encodeURIComponent(query.versionId)}`
    : `path=${encodeURIComponent(query.path ?? "")}`;
  const path = `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/content?${qs}`;
  const run = async (c: AwbSessionCredentials) => {
    const { url, extraHeaders } = buildCpFetchTarget(c.controlPlaneUrl, path);
    return fetch(url, { headers: { Authorization: `Bearer ${c.nodeAccessToken}`, ...extraHeaders } });
  };
  let res = await run(creds);
  if (res.status === 401 && refreshToken) {
    res = await run(await refreshToken());
  }
  if (!res.ok) throw new Error(`Download resource content failed: HTTP ${res.status}`);
  return res.text();
}

export async function uploadProjectResourceFileContent(
  creds: AwbSessionCredentials,
  resourceId: string,
  relPath: string,
  bytes: Uint8Array,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const path = `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/content?path=${encodeURIComponent(relPath)}`;
  const run = async (c: AwbSessionCredentials) => {
    const { url, extraHeaders } = buildCpFetchTarget(c.controlPlaneUrl, path);
    return fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${c.nodeAccessToken}`,
        "Content-Type": "application/octet-stream",
        ...extraHeaders,
      },
      body: bytes as unknown as BodyInit,
    });
  };
  let res = await run(creds);
  if (res.status === 401 && refreshToken) {
    res = await run(await refreshToken());
  }
  if (!res.ok) throw new Error(`Upload resource content failed: HTTP ${res.status}`);
}

export async function fetchProjectResourceGitSizes(
  creds: AwbSessionCredentials,
  resourceId: string,
  paths: string[],
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < paths.length; i += 50) {
    const res = await teamRequest<{ sizes?: Record<string, number> }>(
      creds,
      "POST",
      `/team/v1/project-resources/${encodeURIComponent(resourceId)}/git/sizes`,
      { paths: paths.slice(i, i + 50) },
      refreshToken,
    );
    if (res?.sizes) Object.assign(out, res.sizes);
  }
  return out;
}

export async function fetchOwnerPrivateProjects(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; title: string; icon: string; member_ids: string[]; is_member: boolean }>> {
  const res = await teamRequest<Array<{ id: string; title: string; icon: string; member_ids: string[]; is_member: boolean }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/private-projects`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function joinOwnerPrivateProject(
  creds: AwbSessionCredentials,
  spaceId: string,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/private-projects/${encodeURIComponent(projectId)}/join`,
    {},
    refreshToken,
  );
}

export async function fetchSpaceProjectPreferences(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects/preferences`,
    undefined,
    refreshToken,
  );
}

export async function saveSpaceProjectPreferences(
  creds: AwbSessionCredentials,
  spaceId: string,
  prefs: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects/preferences`,
    prefs,
    refreshToken,
  );
}

export async function browseProjectSshDirectories(
  creds: AwbSessionCredentials,
  spaceId: string,
  body:
    | { project_id?: string; resource_id?: string; path: string; source_host_id: string }
    | {
        project_id?: string;
        resource_id?: string;
        path: string;
        ref: { host: string; port: number; user: string; auth: "password" | "key" };
        secret?: string;
      },
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; entries: Array<{ name?: string; type?: string }> }> {
  const res = await teamRequest<{ path?: string; entries?: Array<{ name?: string; type?: string }> }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/project-ssh-directories`,
    body,
    refreshToken,
  );
  return {
    path: String(res?.path ?? body.path),
    entries: Array.isArray(res?.entries) ? res.entries : [],
  };
}

