import type { RefreshTokenFn } from "../nodeClient";
import type {
  AwbSessionCredentials,
  QuickActionTargetType,
  QuickActionVisibility,
  TeamActorEntry,
  TeamInboxEntry,
  TeamLabelEntry,
  TeamMcpServerItem,
  TeamPinRecord,
  TeamProjectEntry,
  TeamQuickActionItem,
  TeamSpaceItem,
  TeamSpaceMember,
  TeamSquadEntry,
  TeamStatusEntry,
  TeamTemplateItem,
  TeamTemplatePreview,
  TeamUsageOverview,
  TeamWorkflowItem,
} from "../types";
import { extractList, teamRequest } from "./core";

function normalizeTeamSpace(raw: Record<string, unknown>): TeamSpaceItem {
  return {
    id: String(raw.id ?? ""),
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

export async function fetchTeamSpaces(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem[]> {
  const raw = await teamRequest<
    { spaces?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>
  >(
    creds,
    "GET",
    "/team/v1/spaces",
    undefined,
    refreshToken,
  );
  const list = Array.isArray(raw) ? raw : (raw.spaces ?? []);
  return list.map(normalizeTeamSpace);
}

export async function fetchSpaceCatalog(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  members: TeamActorEntry[];
  employees: TeamActorEntry[];
  squads: TeamSquadEntry[];
  statuses: TeamStatusEntry[];
  labels: TeamLabelEntry[];
  projects: TeamProjectEntry[];
}> {
  const id = encodeURIComponent(spaceId);
  const [membersRaw, empRaw, squadsRaw, statusesRaw, labelsRaw, projectsRaw] = await Promise.all([
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/members`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/employees`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/squads`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/statuses`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/labels`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/projects`, undefined, refreshToken).catch(() => []),
  ]);

  return {
    members: extractList<TeamActorEntry>(membersRaw, "members"),
    employees: extractList<TeamActorEntry>(empRaw, "employees"),
    squads: extractList<TeamSquadEntry>(squadsRaw, "squads"),
    statuses: extractList<TeamStatusEntry>(statusesRaw, "statuses"),
    labels: extractList<TeamLabelEntry>(labelsRaw, "labels"),
    projects: extractList<TeamProjectEntry>(projectsRaw, "projects"),
  };
}

export async function fetchTeamInbox(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamInboxEntry[]> {
  const raw = await teamRequest<
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
  >(creds, "GET", `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox`, undefined, refreshToken);
  const list = Array.isArray(raw) ? raw : (raw.items ?? []);
  return list.map((item) => {
    const issue = (item.issue && typeof item.issue === "object"
      ? item.issue
      : item) as Record<string, unknown>;
    const readField = typeof item.read === "boolean" ? !item.read : undefined;
    const unreadVal =
      typeof item.unread === "boolean" ? item.unread : readField !== undefined ? readField : true;
    return {
      id: String(item.id ?? issue.id ?? ""),
      issue_id: String(item.issue_id ?? issue.id ?? ""),
      title: String(item.issue_title ?? issue.title ?? item.goal_title ?? item.title ?? "Untitled Issue"),
      identifier: String(item.issue_identifier ?? issue.identifier ?? item.identifier ?? "TEAM"),
      status_name: String(issue.status_name ?? item.issue_status ?? "Open"),
      status_key: typeof item.issue_status === "string" ? item.issue_status : typeof issue.status === "string" ? issue.status : undefined,
      status_category: typeof item.issue_status_category === "string" ? item.issue_status_category : null,
      priority: ((item.issue_priority ?? issue.priority) as TeamInboxEntry["priority"]) ?? "medium",
      unread: unreadVal,
      summary: String(item.summary ?? item.body ?? issue.description ?? "").slice(0, 120),
      updated_at: String(item.created_at ?? item.updated_at ?? issue.updated_at ?? ""),
      created_at: typeof item.created_at === "string" ? item.created_at : undefined,
      type: typeof item.type === "string" ? item.type : undefined,
      actor_type: typeof item.actor_type === "string" ? item.actor_type : null,
      actor_id: typeof item.actor_id === "string" ? item.actor_id : null,
      actor_name: typeof item.actor_name === "string" ? item.actor_name : undefined,
      failed: Boolean(item.failed),
      failure_text: typeof item.failure_text === "string" ? item.failure_text : undefined,
      snoozed_until: typeof item.snoozed_until === "string" ? item.snoozed_until : null,
      can_unsubscribe_archive: Boolean(item.can_unsubscribe_archive),
      goal_id: typeof item.goal_id === "string" ? item.goal_id : null,
      goal_title: typeof item.goal_title === "string" ? item.goal_title : null,
    };
  });
}

export async function fetchPersonalUsageHistory(
  creds: AwbSessionCredentials,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  try {
    return await teamRequest<Record<string, unknown>>(
      creds,
      "POST",
      "/me/usage-history",
      { days },
      refreshToken,
    );
  } catch {
    return null;
  }
}

export async function fetchSpaceUsageOverview(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamUsageOverview | null> {
  try {
    const raw = await teamRequest<Record<string, unknown>>(
      creds,
      "GET",
      `/team/v1/spaces/${encodeURIComponent(spaceId)}/usage/overview`,
      undefined,
      refreshToken,
    );
    const activity = Array.isArray(raw.employee_activity) ? raw.employee_activity : [];
    return {
      totalRuns: Number(raw.total_runs ?? 0),
      completedRuns: Number(raw.completed_runs ?? 0),
      activeEmployees: Number(raw.active_employees ?? activity.length),
      avgDurationSec: Number(raw.avg_duration_sec ?? 0),
      employeeActivity: activity.map((item) => {
        const obj = item as Record<string, unknown>;
        return {
          employeeId: String(obj.employee_id ?? ""),
          employeeName: String(obj.employee_name ?? obj.employee_id ?? "Employee"),
          runs: Number(obj.runs ?? 0),
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function archiveTeamInboxItem(
  creds: AwbSessionCredentials,
  _spaceId: string,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/archive`,
    {},
    refreshToken,
  );
}

export async function markTeamInboxRead(
  creds: AwbSessionCredentials,
  _spaceId: string,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/read`,
    {},
    refreshToken,
  );
}

export async function createTeamSpace(
  creds: AwbSessionCredentials,
  payload: { name: string; slug: string; issue_prefix?: string; description?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    "/team/v1/spaces",
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `space-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    slug: String(raw.slug ?? payload.slug),
    role: String(raw.role ?? "owner"),
    issue_prefix: String(raw.issue_prefix ?? payload.issue_prefix ?? "TEAM"),
    description: String(raw.description ?? payload.description ?? ""),
    pinned: Boolean(raw.pinned ?? raw.pinned_at ?? false),
  };
}

export async function updateTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  patch: {
    icon?: string;
    name?: string;
    description?: string;
    issue_prefix?: string;
    context?: string;
    settings?: Record<string, unknown>;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}`,
    patch,
    refreshToken,
  );
  return {
    id: String(raw.id ?? spaceId),
    name: String(raw.name ?? patch.name ?? ""),
    slug: String(raw.slug ?? ""),
    role: String(raw.role ?? "owner"),
    issue_prefix: String(raw.issue_prefix ?? patch.issue_prefix ?? ""),
    icon: typeof raw.icon === "string" ? raw.icon : patch.icon,
    description: String(raw.description ?? patch.description ?? ""),
    context: typeof raw.context === "string" ? raw.context : patch.context,
    settings:
      raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
        ? (raw.settings as Record<string, unknown>)
        : patch.settings,
    pinned: Boolean(raw.pinned ?? raw.pinned_at ?? false),
  };
}

export async function pinTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  pinned: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; pinned: boolean; pinned_at: string | null }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pin`,
    { pinned },
    refreshToken,
  );
  const pinnedAt = typeof raw?.pinned_at === "string" && raw.pinned_at ? raw.pinned_at : null;
  const resolved =
    raw && (Object.prototype.hasOwnProperty.call(raw, "pinned_at") || Object.prototype.hasOwnProperty.call(raw, "pinned"))
      ? Boolean(raw.pinned ?? pinnedAt)
      : pinned;
  return { id: String(raw?.id ?? spaceId), pinned: resolved, pinned_at: pinnedAt };
}

export async function createSpaceShareLink(
  creds: AwbSessionCredentials,
  spaceId: string,
  role: "member" | "admin" = "member",
  expiresInHours: number | null = 168,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; code: string; url: string; role?: string; use_count?: number; expires_at?: string | null }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links`,
    { role, expires_in: expiresInHours },
    refreshToken,
  );
  const code = String(raw.code ?? "");
  const base = creds.controlPlaneUrl.replace(/\/+$/, "");
  return {
    id: String(raw.id ?? ""),
    code,
    url: String(raw.url ?? (code ? `${base}/team/join/${code}` : `${base}/team/spaces/${spaceId}`)),
    role: typeof raw.role === "string" ? raw.role : role,
    use_count: typeof raw.use_count === "number" ? raw.use_count : 0,
    expires_at: typeof raw.expires_at === "string" ? raw.expires_at : null,
  };
}

export async function fetchSpaceMembers(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceMember[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "members").map((m) => ({
    user_id: String(m.user_id ?? m.id ?? ""),
    username: String(m.username ?? m.name ?? ""),
    display_name: String(m.display_name ?? m.name ?? m.username ?? ""),
    role: (m.role === "owner" || m.role === "admin" || m.role === "guest"
      ? m.role
      : "member") as TeamSpaceMember["role"],
    kind: m.kind === "ai" ? "ai" : "human",
    avatar: typeof m.avatar === "string" ? m.avatar : null,
    created_at: typeof m.created_at === "string" ? m.created_at : undefined,
  }));
}

export async function addSpaceMember(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { user_id: string; role: "admin" | "member" },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members`,
    payload,
    refreshToken,
  );
}

export async function updateSpaceMemberRole(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  role: "owner" | "admin" | "member",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
    { role },
    refreshToken,
  );
}

export async function removeSpaceMember(
  creds: AwbSessionCredentials,
  spaceId: string,
  userId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceLabels(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
  resourceType?: "issue" | "skill",
): Promise<TeamLabelEntry[]> {
  const qs = resourceType ? `?resource_type=${resourceType}` : "";
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/labels${qs}`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "labels").map((l) => ({
    id: String(l.id ?? ""),
    name: String(l.name ?? ""),
    color: String(l.color ?? "#3b82f6"),
    description: l.description ? String(l.description) : "",
    resource_type: l.resource_type === "skill" ? "skill" : (resourceType ?? "issue"),
    usage_count: typeof l.usage_count === "number" ? l.usage_count : undefined,
    updated_at: typeof l.updated_at === "string" ? l.updated_at : undefined,
  }));
}

export async function createSpaceLabel(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; color: string; description?: string; resource_type?: "issue" | "skill" },
  refreshToken?: RefreshTokenFn,
): Promise<TeamLabelEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/labels`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `lbl-${Date.now()}`),
    name: String(raw.name ?? payload.name),
    color: String(raw.color ?? payload.color),
    description: String(raw.description ?? payload.description ?? ""),
    resource_type: payload.resource_type ?? "issue",
  };
}

export async function deleteSpaceLabel(
  creds: AwbSessionCredentials,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/labels/${encodeURIComponent(labelId)}`, undefined, refreshToken);
}

export async function fetchSpaceStatuses(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamStatusEntry[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "statuses").map((s, idx) => ({
    id: String(s.id ?? ""),
    key: s.key ? String(s.key) : undefined,
    name: String(s.name ?? ""),
    description: typeof s.description === "string" ? s.description : "",
    category: String(s.category ?? "started"),
    color: String(s.color ?? "#64748b"),
    is_system: Boolean(s.is_system ?? false),
    position: Number(s.position ?? idx),
  }));
}

export async function createSpaceStatus(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; category: "unstarted" | "started" | "done" | "closed"; color?: string; description?: string },
  refreshToken?: RefreshTokenFn,
): Promise<TeamStatusEntry> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `st-${Date.now()}`),
    key: raw.key ? String(raw.key) : undefined,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    category: String(raw.category ?? payload.category),
    color: String(raw.color ?? payload.color ?? "#3b82f6"),
    is_system: Boolean(raw.is_system ?? false),
    position: typeof raw.position === "number" ? raw.position : undefined,
  };
}

export async function reorderSpaceStatuses(
  creds: AwbSessionCredentials,
  spaceId: string,
  category: string,
  ids: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PATCH",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/statuses/reorder`,
    { category, ids, include_system: true },
    refreshToken,
  );
}

export async function deleteSpaceStatus(
  creds: AwbSessionCredentials,
  statusId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/statuses/${encodeURIComponent(statusId)}`, undefined, refreshToken);
}

export async function fetchSpaceWorkflows(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamWorkflowItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/workflows`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "workflows").map((w) => ({
    id: String(w.id ?? ""),
    space_id: String(w.space_id ?? spaceId),
    name: String(w.name ?? ""),
    description: String(w.description ?? ""),
    is_default: Boolean(w.is_default ?? false),
    owner_id: typeof w.owner_id === "string" ? w.owner_id : null,
    project_ids: Array.isArray(w.project_ids) ? (w.project_ids as unknown[]).map(String) : [],
    steps: Array.isArray(w.steps)
      ? (w.steps as Array<Record<string, unknown>>).map((st) => {
          const h = st.handler && typeof st.handler === "object" ? (st.handler as Record<string, unknown>) : null;
          const hType = String(h?.type ?? "none") as "none" | "employee" | "member" | "squad" | "project_lead";
          return {
            status_key: String(st.status_key ?? ""),
            handler_type: hType,
            handler: { type: hType, ...(typeof h?.id === "string" ? { id: h.id } : {}) },
            instructions: typeof st.instructions === "string" ? st.instructions : "",
            next_status_key: typeof st.next_status_key === "string" ? st.next_status_key : undefined,
            back_status_key: typeof st.back_status_key === "string" ? st.back_status_key : undefined,
          };
        })
      : [],
  }));
}

export async function createSpaceWorkflow(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; description?: string; steps?: Array<Record<string, unknown>> },
  refreshToken?: RefreshTokenFn,
): Promise<TeamWorkflowItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/workflows`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `wf-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    is_default: false,
    owner_id: typeof raw.owner_id === "string" ? raw.owner_id : null,
    project_ids: Array.isArray(raw.project_ids) ? (raw.project_ids as unknown[]).map(String) : [],
    steps: Array.isArray(raw.steps)
      ? (raw.steps as Array<Record<string, unknown>>).map((st) => {
          const h = st.handler && typeof st.handler === "object" ? (st.handler as Record<string, unknown>) : null;
          const hType = String(h?.type ?? "none") as "none" | "employee" | "member" | "squad" | "project_lead";
          return {
            status_key: String(st.status_key ?? ""),
            handler_type: hType,
            handler: { type: hType, ...(typeof h?.id === "string" ? { id: h.id } : {}) },
            instructions: typeof st.instructions === "string" ? st.instructions : "",
          };
        })
      : [],
  };
}

export async function deleteSpaceWorkflow(
  creds: AwbSessionCredentials,
  workflowId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/workflows/${encodeURIComponent(workflowId)}`, undefined, refreshToken);
}

export async function fetchSpaceQuickActions(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
  includeArchived = true,
): Promise<TeamQuickActionItem[]> {
  const qs = includeArchived ? "?include_archived=true" : "";
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/quick-actions${qs}`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "quick_actions").map((qa) => ({
    id: String(qa.id ?? ""),
    space_id: String(qa.space_id ?? spaceId),
    name: String(qa.name ?? ""),
    description: String(qa.description ?? ""),
    visibility: (qa.visibility === "private" ? "private" : "public") as QuickActionVisibility,
    target_type: (
      qa.target_type === "employee" || qa.target_type === "squad" ? qa.target_type : ""
    ) as QuickActionTargetType,
    target_id: String(qa.target_id ?? ""),
    target_name: qa.target_name ? String(qa.target_name) : undefined,
    target_missing: Boolean(qa.target_missing),
    target_public: typeof qa.target_public === "boolean" ? qa.target_public : true,
    created_by: typeof qa.created_by === "string" ? qa.created_by : undefined,
    use_count: typeof qa.use_count === "number" ? qa.use_count : 0,
    updated_at: typeof qa.updated_at === "string" ? qa.updated_at : undefined,
    prompt: String(qa.prompt ?? ""),
    status: qa.status === "archived" ? "archived" : "active",
  }));
}

export async function createSpaceQuickAction(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: {
    name: string;
    visibility: QuickActionVisibility;
    target_type: QuickActionTargetType;
    target_id: string;
    prompt: string;
    description?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<TeamQuickActionItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/quick-actions`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `qa-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    description: String(raw.description ?? payload.description ?? ""),
    visibility: payload.visibility,
    target_type: payload.target_type,
    target_id: payload.target_id,
    target_name: typeof raw.target_name === "string" ? raw.target_name : undefined,
    target_missing: Boolean(raw.target_missing),
    target_public: typeof raw.target_public === "boolean" ? raw.target_public : true,
    created_by: typeof raw.created_by === "string" ? raw.created_by : undefined,
    use_count: typeof raw.use_count === "number" ? raw.use_count : 0,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : undefined,
    prompt: String(raw.prompt ?? payload.prompt),
    status: "active",
  };
}

export async function deleteSpaceQuickAction(
  creds: AwbSessionCredentials,
  quickActionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/quick-actions/${encodeURIComponent(quickActionId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceMcpServers(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "mcp_servers").map((s) => ({
    id: String(s.id ?? ""),
    space_id: String(s.space_id ?? spaceId),
    name: String(s.name ?? ""),
    transport: String(s.transport ?? "http"),
    enabled: s.enabled !== false,
    employee_count: Number(s.employee_count ?? 0),
  }));
}

export async function createSpaceMcpServer(
  creds: AwbSessionCredentials,
  spaceId: string,
  payload: { name: string; config: Record<string, unknown> },
  refreshToken?: RefreshTokenFn,
): Promise<TeamMcpServerItem> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers`,
    payload,
    refreshToken,
  );
  return {
    id: String(raw.id ?? `mcp-${Date.now()}`),
    space_id: spaceId,
    name: String(raw.name ?? payload.name),
    transport: String(raw.transport ?? (payload.config.command ? "stdio" : "http")),
    config: payload.config,
    enabled: true,
    employee_count: 0,
  };
}

export async function deleteSpaceMcpServer(
  creds: AwbSessionCredentials,
  spaceId: string,
  serverId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/mcp-servers/${encodeURIComponent(serverId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchTeamTemplates(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamTemplateItem[]> {
  const raw = await teamRequest<unknown>(creds, "GET", "/team/v1/templates", undefined, refreshToken);
  return extractList<Record<string, unknown>>(raw, "templates").map((tpl) => {
    const summary =
      tpl.summary && typeof tpl.summary === "object" && !Array.isArray(tpl.summary)
        ? (tpl.summary as Partial<Record<string, number>>)
        : undefined;
    return {
      id: String(tpl.id ?? ""),
      name: String(tpl.name ?? ""),
      description: String(tpl.description ?? ""),
      category: String(tpl.category ?? "engineering"),
      employees_count: Number(tpl.employees_count ?? summary?.employees ?? 0),
      skills_count: Number(tpl.skills_count ?? summary?.skills ?? 0),
      version: typeof tpl.version === "number" ? tpl.version : 1,
      source_space_id: typeof tpl.source_space_id === "string" ? tpl.source_space_id : undefined,
      source_space_name: typeof tpl.source_space_name === "string" ? tpl.source_space_name : undefined,
      published_by: typeof tpl.published_by === "string" ? tpl.published_by : undefined,
      published_by_name: typeof tpl.published_by_name === "string" ? tpl.published_by_name : undefined,
      can_withdraw: typeof tpl.can_withdraw === "boolean" ? tpl.can_withdraw : undefined,
      install_count: typeof tpl.install_count === "number" ? tpl.install_count : undefined,
      summary,
    };
  });
}

export async function previewTeamTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamTemplatePreview> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/preview`,
    { space_id: spaceId },
    refreshToken,
  );
  const rawItems = Array.isArray(raw?.items) ? (raw.items as Array<Record<string, unknown>>) : [];
  return {
    template_id: templateId,
    version: typeof raw?.version === "number" ? raw.version : undefined,
    items: rawItems.map((it) => ({
      kind: String(it.kind ?? "employee"),
      key: typeof it.key === "string" ? it.key : undefined,
      name: String(it.name ?? it.new_name ?? ""),
      new_name: typeof it.new_name === "string" ? it.new_name : undefined,
      conflict: Boolean(it.conflict),
    })),
  };
}

export async function installTeamTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
  items?: Record<string, Record<string, unknown>>,
): Promise<{ installId: string }> {
  const body: Record<string, unknown> = {
    space_id: spaceId,
    items: items ?? {},
  };
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/install`,
    body,
    refreshToken,
  );
  return { installId: String(raw?.install_id ?? raw?.id ?? `inst-${Date.now()}`) };
}

export async function undoTeamTemplateInstall(
  creds: AwbSessionCredentials,
  installId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/template-installs/${encodeURIComponent(installId)}/undo`,
    {},
    refreshToken,
  );
}

export async function requestTeamSoloToken(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const raw = await teamRequest<{ token?: string }>(
    creds,
    "POST",
    "/team/v1/me/solo-token",
    { session_id: sessionId },
    refreshToken,
  );
  return String(raw?.token ?? "");
}

export async function revokeTeamSoloToken(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/me/solo-token/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpacePins(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamPinRecord[]> {
  const raw = await teamRequest<unknown>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins`,
    undefined,
    refreshToken,
  );
  return extractList<Record<string, unknown>>(raw, "pins").map((p) => ({
    id: String(p.item_id ?? p.issue_id ?? p.id ?? ""),
    pin_id: String(p.id ?? p.pin_id ?? ""),
    item_type: (p.item_type as TeamPinRecord["item_type"]) ?? "issue",
    identifier: String(p.identifier ?? p.item_identifier ?? "PIN"),
    title: String(p.title ?? p.name ?? ""),
    unread: Boolean(p.unread),
    status: typeof p.status === "string" ? p.status : undefined,
    status_category: typeof p.status_category === "string" ? p.status_category : null,
    status_color: typeof p.status_color === "string" ? p.status_color : undefined,
    icon: typeof p.icon === "string" ? p.icon : undefined,
    visibility: p.visibility === "private" ? "private" : p.visibility === "workspace" ? "workspace" : undefined,
    view_scope: p.view_scope === "my" ? "my" : p.view_scope === "issues" ? "issues" : undefined,
  }));
}

export async function pinSpaceItem(
  creds: AwbSessionCredentials,
  spaceId: string,
  item: { item_type: "issue" | "project" | "view"; item_id: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ pin_id: string }> {
  const raw = await teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins`,
    item,
    refreshToken,
  );
  return { pin_id: String(raw?.id ?? `pin-${Date.now()}`) };
}

export async function unpinSpaceItem(
  creds: AwbSessionCredentials,
  pinId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/pins/${encodeURIComponent(pinId)}`,
    undefined,
    refreshToken,
  );
}
