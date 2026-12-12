import type { RefreshTokenFn } from "../nodeClient";
import { teamRequest } from "../team/core";
import type { AwbSessionCredentials } from "../types";

export interface SquadMemberStatusEntry {
  member_type: "employee" | "member";
  member_id: string;
  status: "working" | "idle" | "archived" | null;
  active_issues: Array<{ issue_id: string; identifier: string; title: string; issue_status: string }>;
  last_active_at: string | null;
}

export interface MyServerLocalSkill {
  name: string;
  description: string;
  provider: string;
  path: string;
  disabled: boolean;
}

export interface ServerProfileInfo {
  display_name: string;
  avatar: string;
  avatar_missing: boolean;
}

// --- Squads, Skills & Templates ---

export async function fetchSquadDetailById(
  creds: AwbSessionCredentials,
  squadId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/squads/${encodeURIComponent(squadId)}`, undefined, refreshToken);
}

export async function patchTeamSquad(
  creds: AwbSessionCredentials,
  squadId: string,
  patch: {
    name?: string;
    description?: string;
    avatar?: string;
    collaboration_mode?: "leader" | "direct";
    instructions?: string;
    leader_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/squads/${encodeURIComponent(squadId)}`, patch, refreshToken);
}

export async function deleteTeamSquad(
  creds: AwbSessionCredentials,
  squadId: string,
  permanent = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const qs = permanent ? "?permanent=true" : "";
  await teamRequest(creds, "DELETE", `/team/v1/squads/${encodeURIComponent(squadId)}${qs}`, undefined, refreshToken);
}

export async function fetchSquadMembersStatus(
  creds: AwbSessionCredentials,
  squadId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SquadMemberStatusEntry[]> {
  const res = await teamRequest<SquadMemberStatusEntry[]>(
    creds,
    "GET",
    `/team/v1/squads/${encodeURIComponent(squadId)}/members/status`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchTeamSkillDetailById(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/skills/${encodeURIComponent(skillId)}`, undefined, refreshToken);
}

/** Updates a Team Skill via verified `PUT /team/v1/skills/:id` (NOT PATCH). */
export async function updateTeamSkill(
  creds: AwbSessionCredentials,
  skillId: string,
  body: { content: string; expected_version: number } | { name: string; description: string; expected_version: number },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "PUT", `/team/v1/skills/${encodeURIComponent(skillId)}`, body, refreshToken);
}

export async function deleteTeamSkill(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/skills/${encodeURIComponent(skillId)}`, undefined, refreshToken);
}

export async function addTeamSkillLabel(
  creds: AwbSessionCredentials,
  skillId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/skills/${encodeURIComponent(skillId)}/labels`,
    { label_id: labelId },
    refreshToken,
  );
}

export async function removeTeamSkillLabel(
  creds: AwbSessionCredentials,
  skillId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/skills/${encodeURIComponent(skillId)}/labels/${encodeURIComponent(labelId)}`,
    undefined,
    refreshToken,
  );
}

export async function refreshTeamSkillFromSource(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "POST", `/team/v1/skills/${encodeURIComponent(skillId)}/refresh`, {}, refreshToken);
}

export async function fetchTeamSkillVersionDetail(
  creds: AwbSessionCredentials,
  skillId: string,
  versionId: number | string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  const normalizedVersion =
    typeof versionId === "number"
      ? String(Math.max(1, Math.trunc(versionId)))
      : String(versionId).replace(/^v/i, "") || "1";
  return teamRequest(
    creds,
    "GET",
    `/team/v1/skills/${encodeURIComponent(skillId)}/versions/${encodeURIComponent(normalizedVersion)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSkillArchiveFromUrl(
  creds: AwbSessionCredentials,
  url: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ name: string; archive_base64: string }> {
  return teamRequest(
    creds,
    "POST",
    "/team/v1/skills/fetch-url",
    { url, kind: "skill" },
    refreshToken,
  );
}

export async function importSpaceSkill(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: ({ url: string } | { blob_id: string }) & { on_conflict: "fail" | "overwrite" | "rename" | "skip" },
  refreshToken?: RefreshTokenFn,
): Promise<{ status: "created" | "updated" | "skipped"; skill?: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills/import`,
    body,
    refreshToken,
  );
}

export async function importSpaceLocalSkill(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: ({ mine: true } | { employee_id: string }) & { path: string; on_conflict: "fail" | "overwrite" | "rename" | "skip" },
  refreshToken?: RefreshTokenFn,
): Promise<{ status: "created" | "updated" | "skipped"; skill?: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills/import-local`,
    body,
    refreshToken,
  );
}

export async function fetchMyServerLocalSkills(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<MyServerLocalSkill[]> {
  const res = await teamRequest<MyServerLocalSkill[]>(creds, "GET", "/team/v1/me/local-skills", undefined, refreshToken);
  return Array.isArray(res) ? res : [];
}

export async function publishSpaceTemplate(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    name: string;
    description: string;
    employee_ids: string[];
    skill_ids: string[];
    squad_ids: string[];
    workflow_ids: string[];
    quick_action_ids: string[];
    label_ids: string[];
    skill_label_ids: string[];
    view_ids: string[];
    autopilot_ids: string[];
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/templates`,
    body,
    refreshToken,
  );
}

export async function fetchSpaceTemplateInstalls(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<Record<string, unknown>>> {
  const res = await teamRequest<Array<Record<string, unknown>>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/template-installs`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchTemplateDetailById(
  creds: AwbSessionCredentials,
  templateId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/templates/${encodeURIComponent(templateId)}`, undefined, refreshToken);
}

export async function publishTemplateNewVersion(
  creds: AwbSessionCredentials,
  templateId: string,
  body: Parameters<typeof publishSpaceTemplate>[2],
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/versions`,
    body,
    refreshToken,
  );
}

export async function withdrawPublishedTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/templates/${encodeURIComponent(templateId)}/withdraw`, {}, refreshToken);
}

// --- Space, Profile, Guest Portal, VCS, Workflows, Autopilots ---

export async function fetchMyServerProfile(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<ServerProfileInfo> {
  const res = await teamRequest<Partial<ServerProfileInfo>>(creds, "GET", "/team/v1/me/profile", undefined, refreshToken);
  return {
    display_name: String(res?.display_name ?? ""),
    avatar: String(res?.avatar ?? ""),
    avatar_missing: Boolean(res?.avatar_missing),
  };
}

export async function updateMyServerProfile(
  creds: AwbSessionCredentials,
  patch: { display_name?: string; avatar?: string },
  refreshToken?: RefreshTokenFn,
): Promise<ServerProfileInfo> {
  const res = await teamRequest<Partial<ServerProfileInfo>>(creds, "PATCH", "/team/v1/me/profile", patch, refreshToken);
  return {
    display_name: String(res?.display_name ?? ""),
    avatar: String(res?.avatar ?? ""),
    avatar_missing: Boolean(res?.avatar_missing),
  };
}

export async function leaveTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/spaces/${encodeURIComponent(spaceId)}/leave`, {}, refreshToken);
}

export async function reorderSpacePins(
  creds: AwbSessionCredentials,
  spaceId: string,
  items: Array<{ id: string; position: number }>,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins/reorder`,
    { items },
    refreshToken,
  );
}

export interface SpaceShareLinkItem {
  id: string;
  code: string;
  role: string;
  url?: string;
  use_count?: number;
  created_at?: string;
  expires_at?: string | null;
}

export async function fetchSpaceShareLinks(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceShareLinkItem[]> {
  const res = await teamRequest<SpaceShareLinkItem[] | { share_links?: SpaceShareLinkItem[]; items?: SpaceShareLinkItem[] }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links`,
    undefined,
    refreshToken,
  );
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.share_links)) return res.share_links;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

export async function revokeSpaceShareLink(
  creds: AwbSessionCredentials,
  spaceId: string,
  linkId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links/${encodeURIComponent(linkId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceGuestProjectsCatalog(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; title: string }>> {
  const res = await teamRequest<Array<{ id: string; title: string }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/guest-projects`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchGuestSpaceSnapshot(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  projects: Array<{ id: string; title: string; description: string }>;
  issues: Array<{ id: string; identifier: string; title: string; status: string }>;
  notices: Array<{ id: string; issue_id: string; title: string; read: boolean }>;
}> {
  const base = `/team/v1/spaces/${encodeURIComponent(spaceId)}/guest`;
  const [projects, issues, notices] = await Promise.all([
    teamRequest<Array<{ id: string; title: string; description: string }>>(creds, "GET", `${base}/projects`, undefined, refreshToken).catch(() => []),
    teamRequest<Array<{ id: string; identifier: string; title: string; status: string }>>(creds, "GET", `${base}/issues`, undefined, refreshToken).catch(() => []),
    teamRequest<Array<{ id: string; issue_id: string; title: string; read: boolean }>>(creds, "GET", `${base}/notices`, undefined, refreshToken).catch(() => []),
  ]);
  return {
    projects: Array.isArray(projects) ? projects : [],
    issues: Array.isArray(issues) ? issues : [],
    notices: Array.isArray(notices) ? notices : [],
  };
}

export async function rotateVcsConnectionWebhook(
  creds: AwbSessionCredentials,
  connId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; webhook_url?: string; webhook_secret?: string }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/vcs/connections/${encodeURIComponent(connId)}/rotate-webhook`,
    {},
    refreshToken,
  );
}

export async function previewWorkflowBrief(
  creds: AwbSessionCredentials,
  workflowId: string,
  body: {
    status_key: string;
    handler: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
    instructions: string;
    next_status_key?: string;
    back_status_key?: string;
    project_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ brief: string }> {
  return teamRequest<{ brief: string }>(
    creds,
    "POST",
    `/team/v1/workflows/${encodeURIComponent(workflowId)}/brief`,
    body,
    refreshToken,
  );
}

export async function saveWorkflowColumnHandoff(
  creds: AwbSessionCredentials,
  workflowId: string,
  statusKey: string,
  body: {
    handler: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
    instructions: string;
    next_status_key?: string;
    back_status_key?: string;
    copy_for_project_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/workflows/${encodeURIComponent(workflowId)}/handoffs/${encodeURIComponent(statusKey)}`,
    body,
    refreshToken,
  );
}

export async function fetchAutopilotRunDetail(
  creds: AwbSessionCredentials,
  autopilotId: string,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/runs/${encodeURIComponent(runId)}`,
    undefined,
    refreshToken,
  );
}

