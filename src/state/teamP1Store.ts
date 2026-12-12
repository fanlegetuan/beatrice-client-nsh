import { Storage, signal } from "nsh";
import { listWorkspaceDir, readWorkspaceFile, type RefreshTokenFn } from "../transport/nodeClient";
import {
  acceptShareLinkJoin,
  archiveSpaceProperty,
  auditEmployeeWorkspaceEvent,
  bindEmployeeSkills,
  buildBlockedOnPatchBody,
  completeTeamOnboarding,
  createProjectResource,
  createProjectResourceFolder,
  createSavedIssueView,
  createSpaceProperty,
  createSpaceVcsConnection,
  deleteProjectResource,
  deleteProjectResourceFile,
  deleteSavedIssueView,
  deleteSpaceProperty,
  deleteSpaceVcsConnection,
  fetchEmployeeBoundSkills,
  fetchEmployeeLocalSkills,
  fetchIssueDeliverables,
  fetchIssueDuplicates,
  fetchIssueTimeline,
  fetchProjectDeletedFiles,
  fetchProjectFileHistory,
  fetchProjectResources,
  fetchSavedIssueViews,
  fetchSpaceNotificationPrefs,
  fetchSpaceProperties,
  fetchSpaceSystemWakeupConfig,
  fetchSpaceUsageOverview,
  fetchSpaceVcsConnections,
  listProjectResourceFiles,
  markIssueDuplicate,
  moveProjectResourceFile,
  patchIssueBlockedOn,
  patchTeamMeSettings,
  previewShareLinkJoin,
  requestEmployeeWorkspaceAccess,
  resolveCommentThread,
  restoreProjectFileVersion,
  saveSpaceNotificationPrefs,
  saveSpaceSystemWakeupConfig,
  searchIssueTimeline,
  setEmployeeBoundSkillEnabled,
  setEmployeeLocalSkillEnabled,
  toggleCommentReaction,
  unbindEmployeeSkill,
  updateSavedIssueView,
  updateSpaceGuestProjects,
  type EmployeeBoundSkill,
  type EmployeeLocalSkill,
  type EmployeeWorkspaceAccessTicket,
  type IssueDeliverableFile,
  type IssueTimelineEntry,
  type ProjectCloudFileEntry,
  type ProjectFileVersionItem,
  type SavedIssueViewRecord,
  type SpaceCustomProperty,
  type SpaceVcsConnection,
  type SpaceWakeupChildDoneConfig,
  type SpaceUsageOverviewPayload,
  type TeamProjectResource,
} from "../transport/teamP1Client";
import { scopedStorageKey } from "./persistence";
import type { AwbSessionCredentials, ConnectionMode, WorkspaceFsEntry } from "../transport/types";

const TEAM_DEVICE_PREFS_SUFFIX = "team.devicePrefs.v1";

export interface TeamDevicePreferences {
  runningReply: "steer" | "after_run";
  imageLayout: "thumbnails" | "full";
  issueOpenMode: "page" | "peek";
  teamQuotaAutoRetry: boolean;
}

const DEFAULT_TEAM_DEVICE_PREFS: TeamDevicePreferences = {
  runningReply: "steer",
  imageLayout: "thumbnails",
  issueOpenMode: "page",
  teamQuotaAutoRetry: true,
};

const EMPTY_USAGE_OVERVIEW: SpaceUsageOverviewPayload = {
  daily: [],
  by_employee: [],
  failures_daily: [],
  failures_by_employee: [],
  failed_runs: { runs: [], hidden: [] },
};

// Item 10 Signals
export const issueTimelineByIssue = signal<Record<string, IssueTimelineEntry[]>>({});
export const issueDeliverablesByIssue = signal<Record<string, IssueDeliverableFile[]>>({});
export const issueDuplicatesByIssue = signal<
  Record<
    string,
    {
      duplicate_of: { id: string; identifier: string; title: string } | null;
      duplicates: Array<{ id: string; identifier: string; title: string }>;
    }
  >
>({});
export const savedIssueViews = signal<SavedIssueViewRecord[]>([]);
export const ganttZoomLevel = signal<"day" | "week" | "month">("week");

// Item 11 Signals
export const projectResourcesByProject = signal<Record<string, TeamProjectResource[]>>({});
export const projectFilesByResource = signal<Record<string, ProjectCloudFileEntry[]>>({});
export const projectFileHistory = signal<ProjectFileVersionItem[]>([]);
export const projectDeletedFiles = signal<ProjectFileVersionItem[]>([]);

// Item 12 Signals
export const spaceWakeupConfig = signal<SpaceWakeupChildDoneConfig>({
  builtin_instruction: "Notify parent issue owner when all sub-issues finish.",
  customized: 0,
  instruction_max_bytes: 2000,
});
export const spaceWakeupInstruction = signal("");
export const spaceWakeupEnabled = signal(true);
export const spaceCustomProperties = signal<SpaceCustomProperty[]>([]);
export const spaceNotificationPrefs = signal<Record<string, "all" | "muted" | "key_updates">>({});
export const spaceVcsConnections = signal<SpaceVcsConnection[]>([]);
export const teamDevicePrefs = signal<TeamDevicePreferences>({ ...DEFAULT_TEAM_DEVICE_PREFS });
export const shareLinkPreviewResult = signal<{
  code: string;
  space_name: string;
  role: string;
  creator_name?: string;
  already_member?: boolean;
} | null>(null);

// Item 13 Signals
export const employeeWorkspaceAccessById = signal<Record<string, EmployeeWorkspaceAccessTicket>>({});
export const employeeWorkspaceFiles = signal<WorkspaceFsEntry[]>([]);
export const employeeWorkspacePreview = signal<{ path: string; content: string } | null>(null);
export const employeeBoundSkillsById = signal<Record<string, EmployeeBoundSkill[]>>({});
export const employeeLocalSkillsById = signal<Record<string, EmployeeLocalSkill[]>>({});
export const spaceUsageOverview = signal<SpaceUsageOverviewPayload>({ ...EMPTY_USAGE_OVERVIEW });

export function resetTeamP1State(): void {
  issueTimelineByIssue.set({});
  issueDeliverablesByIssue.set({});
  issueDuplicatesByIssue.set({});
  savedIssueViews.set([]);
  ganttZoomLevel.set("week");
  projectResourcesByProject.set({});
  projectFilesByResource.set({});
  projectFileHistory.set([]);
  projectDeletedFiles.set([]);
  spaceWakeupConfig.set({
    builtin_instruction: "Notify parent issue owner when all sub-issues finish.",
    customized: 0,
    instruction_max_bytes: 2000,
  });
  spaceWakeupInstruction.set("");
  spaceWakeupEnabled.set(true);
  spaceCustomProperties.set([]);
  spaceNotificationPrefs.set({});
  spaceVcsConnections.set([]);
  teamDevicePrefs.set({ ...DEFAULT_TEAM_DEVICE_PREFS });
  shareLinkPreviewResult.set(null);
  employeeWorkspaceAccessById.set({});
  employeeWorkspaceFiles.set([]);
  employeeWorkspacePreview.set(null);
  employeeBoundSkillsById.set({});
  employeeLocalSkillsById.set({});
  spaceUsageOverview.set({ ...EMPTY_USAGE_OVERVIEW });
}

export async function hydrateTeamDevicePrefsForAccount(owner: string): Promise<void> {
  const key = scopedStorageKey(TEAM_DEVICE_PREFS_SUFFIX, owner);
  if (!key) return;
  try {
    const raw = await Storage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<TeamDevicePreferences>;
    teamDevicePrefs.set({ ...DEFAULT_TEAM_DEVICE_PREFS, ...parsed });
  } catch {
    // Ignore parse error
  }
}

export function seedDemoTeamP1State(): void {
  resetTeamP1State();
  savedIssueViews.set([
    {
      id: "sv-demo-1",
      space_id: "space-eng",
      name: "高优进行中",
      shared: true,
      config: { scope: "issues", mode: "board", filters: { priority: ["urgent", "high"] } },
      position: 0,
      revision: 1,
    },
  ]);
  projectResourcesByProject.set({
    "proj-nsh": [
      {
        id: "res-demo-shared",
        project_id: "proj-nsh",
        position: 0,
        kind: "awb",
        ref: { source: "shared" },
        label: "共享设计文档库 (Shared Cloud)",
      },
      {
        id: "res-demo-git",
        project_id: "proj-nsh",
        position: 1,
        kind: "awb",
        ref: { source: "git", git_url: "https://gitlab.internal/eng/beatrice-client-nsh.git", ref: "master" },
        label: "beatrice-client-nsh (Git)",
      },
    ],
  });
  projectFilesByResource.set({
    "res-demo-shared": [
      { path: "specs", name: "specs", kind: "dir" },
      { path: "specs/parity-matrix.md", name: "parity-matrix.md", kind: "file", size_bytes: 4120, updated_at: "10m ago" },
      { path: "release-checklist.md", name: "release-checklist.md", kind: "file", size_bytes: 1840, updated_at: "1h ago" },
    ],
    "res-demo-git": [
      { path: "src", name: "src", kind: "dir" },
      { path: "README.md", name: "README.md", kind: "file", size_bytes: 2940, updated_at: "2h ago" },
    ],
  });
  spaceCustomProperties.set([
    { id: "prop-demo-1", name: "Release Wave", type: "select", description: "Target delivery wave", config: { options: [{ name: "P1-Wave 4" }] } },
  ]);
  spaceNotificationPrefs.set({
    others_issues: "key_updates",
    assignments: "all",
    status_changes: "muted",
    comments: "all",
    mentions: "all",
    agent_activity: "all",
    chat_replies: "all",
  });
  spaceVcsConnections.set([
    { id: "vcs-demo-1", instance_url: "https://gitlab.internal", repo_namespace: "eng" },
  ]);
  spaceUsageOverview.set({
    daily: [
      { date: "2026-12-09", run_count: 14, input_tokens: 82000, output_tokens: 18400, cost_usd: 1.42 },
      { date: "2026-12-10", run_count: 19, input_tokens: 112000, output_tokens: 26800, cost_usd: 2.11 },
      { date: "2026-12-11", run_count: 23, input_tokens: 139000, output_tokens: 31200, cost_usd: 2.68 },
    ],
    by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus", run_count: 34, input_tokens: 210000, output_tokens: 48200 },
      { employee_id: "emp-codex", name: "Codex Ops", run_count: 22, input_tokens: 123000, output_tokens: 28200 },
    ],
    failures_daily: [
      { date: "2026-12-10", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { date: "2026-12-11", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failures_by_employee: [
      { employee_id: "emp-amadeus", name: "Amadeus", status: "failed", failure_reason: "quota_exceeded", run_count: 2 },
      { employee_id: "emp-codex", name: "Codex Ops", status: "failed", failure_reason: "tool_timeout", run_count: 1 },
    ],
    failed_runs: {
      runs: [
        {
          id: "frun-1",
          employee_id: "emp-amadeus",
          status: "failed",
          reason: "quota_exceeded",
          issue_identifier: "BEA-101",
          issue_title: "Migrate Solo P1 interactive components",
          created_at: "2026-12-11T08:15:00Z",
        },
        {
          id: "frun-2",
          employee_id: "emp-codex",
          status: "failed",
          reason: "tool_timeout",
          issue_identifier: "BEA-102",
          issue_title: "Verify Team Control Plane wire contracts",
          created_at: "2026-12-11T10:42:00Z",
        },
      ],
      hidden: [],
    },
  });
}

// ---------------------------------------------------------------------------
// Actions — Item 10
// ---------------------------------------------------------------------------

export async function loadIssueP1DetailsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    if (!issueTimelineByIssue()[issueId]) {
      issueTimelineByIssue.set({
        ...issueTimelineByIssue(),
        [issueId]: [
          {
            type: "activity",
            id: `act-${issueId}-1`,
            actor_type: "member",
            actor_id: "user-1",
            action: "created",
            created_at: "2h ago",
          },
          {
            type: "activity",
            id: `act-${issueId}-2`,
            actor_type: "employee",
            actor_id: "emp-1",
            action: "workflow_handoff",
            details: { to_status: "in_progress" },
            created_at: "1h ago",
          },
          {
            type: "comment",
            id: `cmt-tl-${issueId}-1`,
            author_type: "employee",
            author_id: "emp-1",
            content: "Completed wire-contract verification and attached updated deliverable bundle.",
            reactions: [{ emoji: "👍", count: 2, reacted: true }],
            created_at: "25m ago",
          },
        ],
      });
    }
    if (!issueDeliverablesByIssue()[issueId]) {
      issueDeliverablesByIssue.set({
        ...issueDeliverablesByIssue(),
        [issueId]: [
          {
            key: "parity-report.md",
            latest: {
              id: `att-${issueId}-1`,
              filename: "parity-report.md",
              content_type: "text/markdown",
              size_bytes: 5420,
              created_at: "25m ago",
            },
            versions: [{ id: "v1" }, { id: "v2" }],
            has_thumbnail: false,
          },
        ],
      });
    }
    if (!issueDuplicatesByIssue()[issueId]) {
      issueDuplicatesByIssue.set({
        ...issueDuplicatesByIssue(),
        [issueId]: { duplicate_of: null, duplicates: [] },
      });
    }
    return;
  }
  if (!creds) return;
  const [timelineRes, deliverables, duplicates] = await Promise.all([
    fetchIssueTimeline(creds, issueId, undefined, refreshToken).catch(() => ({ entries: [], next_cursor: null })),
    fetchIssueDeliverables(creds, issueId, refreshToken).catch(() => []),
    fetchIssueDuplicates(creds, issueId, refreshToken).catch(() => ({ duplicate_of: null, duplicates: [] })),
  ]);
  issueTimelineByIssue.set({ ...issueTimelineByIssue(), [issueId]: timelineRes.entries });
  issueDeliverablesByIssue.set({ ...issueDeliverablesByIssue(), [issueId]: deliverables });
  issueDuplicatesByIssue.set({ ...issueDuplicatesByIssue(), [issueId]: duplicates });
}

export async function searchIssueTimelineAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  query: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; content: string }>> {
  const clean = query.trim();
  if (!clean) return [];
  if (mode === "demo") {
    return (issueTimelineByIssue()[issueId] ?? [])
      .filter((e) => (e.content ?? e.action ?? "").toLowerCase().includes(clean.toLowerCase()))
      .map((e) => ({ id: e.id, content: e.content ?? e.action ?? "" }));
  }
  if (!creds) return [];
  return searchIssueTimeline(creds, issueId, clean, refreshToken);
}

export async function resolveOrReactTimelineComment(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  commentId: string,
  action: { kind: "resolve"; reopen: boolean } | { kind: "react"; emoji: string; remove: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    if (action.kind === "resolve") {
      await resolveCommentThread(creds, commentId, action.reopen, refreshToken);
    } else {
      await toggleCommentReaction(creds, commentId, action.emoji, action.remove, refreshToken);
    }
  }
  const current = issueTimelineByIssue()[issueId] ?? [];
  issueTimelineByIssue.set({
    ...issueTimelineByIssue(),
    [issueId]: current.map((e) => {
      if (e.id !== commentId) return e;
      if (action.kind === "resolve") {
        return { ...e, resolved_at: action.reopen ? null : new Date().toISOString() };
      }
      const list = [...(e.reactions ?? [])];
      const hit = list.find((r) => r.emoji === action.emoji);
      if (hit) {
        hit.count = Math.max(0, hit.count + (action.remove ? -1 : 1));
        hit.reacted = !action.remove;
      } else if (!action.remove) {
        list.push({ emoji: action.emoji, count: 1, reacted: true });
      }
      return { ...e, reactions: list.filter((r) => r.count > 0) };
    }),
  });
}

export async function setIssueBlockedOnAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  input: Parameters<typeof buildBlockedOnPatchBody>[0],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const body = buildBlockedOnPatchBody(input);
  if (mode === "real" && creds) {
    await patchIssueBlockedOn(creds, issueId, body, refreshToken);
  }
}

export async function markIssueDuplicateAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  targetId: string | null,
  expectedRevision: number,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await markIssueDuplicate(creds, issueId, targetId, expectedRevision, refreshToken);
  }
  const cur = issueDuplicatesByIssue()[issueId] ?? { duplicate_of: null, duplicates: [] };
  issueDuplicatesByIssue.set({
    ...issueDuplicatesByIssue(),
    [issueId]: {
      ...cur,
      duplicate_of: targetId ? { id: targetId, identifier: targetId, title: `Duplicate of ${targetId}` } : null,
    },
  });
}

export async function loadSavedViewsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const views = await fetchSavedIssueViews(creds, spaceId, refreshToken).catch(() => []);
  savedIssueViews.set(views);
}

export async function createSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  name: string,
  shared: boolean,
  config: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = name.trim().slice(0, 80);
  if (!clean) return;
  if (mode === "real" && creds) {
    const created = await createSavedIssueView(creds, spaceId, { name: clean, shared, config }, refreshToken);
    savedIssueViews.set([...savedIssueViews(), created]);
    return;
  }
  savedIssueViews.set([
    ...savedIssueViews(),
    {
      id: `sv-${Date.now()}`,
      space_id: spaceId,
      name: clean,
      shared,
      config,
      position: savedIssueViews().length,
      revision: 1,
    },
  ]);
}

export async function renameSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  view: SavedIssueViewRecord,
  newName: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = newName.trim().slice(0, 80);
  if (!clean) return;
  if (mode === "real" && creds) {
    const updated = await updateSavedIssueView(
      creds,
      view.id,
      { name: clean, expected_revision: view.revision },
      refreshToken,
    );
    savedIssueViews.set(savedIssueViews().map((v) => (v.id === view.id ? updated : v)));
    return;
  }
  savedIssueViews.set(
    savedIssueViews().map((v) => (v.id === view.id ? { ...v, name: clean, revision: v.revision + 1 } : v)),
  );
}

export async function deleteSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  viewId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSavedIssueView(creds, viewId, refreshToken);
  }
  savedIssueViews.set(savedIssueViews().filter((v) => v.id !== viewId));
}

// ---------------------------------------------------------------------------
// Actions — Item 11 (Project Cloud Files & Resources)
// ---------------------------------------------------------------------------

export async function loadProjectResourcesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const list = await fetchProjectResources(creds, projectId, refreshToken).catch(() => []);
  projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: list });
}

export async function addProjectResourceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  payload: Parameters<typeof createProjectResource>[2],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const created = await createProjectResource(creds, projectId, payload, refreshToken);
    const cur = projectResourcesByProject()[projectId] ?? [];
    projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: [...cur, created] });
    return;
  }
  const cur = projectResourcesByProject()[projectId] ?? [];
  const next: TeamProjectResource = {
    id: `res-${Date.now()}`,
    project_id: projectId,
    position: cur.length,
    kind: payload.kind,
    ref: payload.ref as Record<string, unknown>,
    label: payload.label || (payload.kind === "ssh" ? "SSH Machine" : "Cloud Resource"),
  };
  projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: [...cur, next] });
}

export async function removeProjectResourceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  resourceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteProjectResource(creds, resourceId, refreshToken);
  }
  const cur = projectResourcesByProject()[projectId] ?? [];
  projectResourcesByProject.set({
    ...projectResourcesByProject(),
    [projectId]: cur.filter((r) => r.id !== resourceId),
  });
}

export async function loadProjectResourceFilesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  resource: TeamProjectResource,
  relPath = "",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const sourceKind =
    resource.kind === "ssh"
      ? "ssh"
      : resource.ref?.source === "git" || resource.ref?.source === "new"
        ? "git"
        : "shared";
  const entries = await listProjectResourceFiles(creds, resource.id, sourceKind, relPath, refreshToken).catch(
    () => [],
  );
  projectFilesByResource.set({ ...projectFilesByResource(), [resource.id]: entries });
}

export async function mutateProjectSharedFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  resourceId: string,
  op:
    | { kind: "mkdir"; path: string }
    | { kind: "move"; from: string; to: string }
    | { kind: "delete"; path: string }
    | { kind: "history"; path: string }
    | { kind: "deleted" }
    | { kind: "restore"; versionId: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (op.kind === "mkdir") {
    if (mode === "real" && creds) await createProjectResourceFolder(creds, resourceId, op.path, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: [{ path: op.path, name: op.path.split("/").pop() || op.path, kind: "dir" }, ...cur],
    });
  } else if (op.kind === "move") {
    if (mode === "real" && creds) await moveProjectResourceFile(creds, resourceId, op.from, op.to, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: cur.map((e) =>
        e.path === op.from ? { ...e, path: op.to, name: op.to.split("/").pop() || op.to } : e,
      ),
    });
  } else if (op.kind === "delete") {
    if (mode === "real" && creds) await deleteProjectResourceFile(creds, resourceId, op.path, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: cur.filter((e) => e.path !== op.path),
    });
  } else if (op.kind === "history") {
    if (mode === "real" && creds) {
      projectFileHistory.set(await fetchProjectFileHistory(creds, resourceId, op.path, refreshToken).catch(() => []));
    } else {
      projectFileHistory.set([
        { id: "ver-demo-2", path: op.path, action: "updated", size_bytes: 2048, created_at: "10m ago" },
        { id: "ver-demo-1", path: op.path, action: "created", size_bytes: 1024, created_at: "2h ago" },
      ]);
    }
  } else if (op.kind === "deleted") {
    if (mode === "real" && creds) {
      projectDeletedFiles.set(await fetchProjectDeletedFiles(creds, resourceId, refreshToken).catch(() => []));
    } else {
      projectDeletedFiles.set([
        { id: "del-demo-1", path: "archive/old-draft.md", action: "deleted", deleted_at: "1d ago", created_at: "3d ago" },
      ]);
    }
  } else if (op.kind === "restore") {
    if (mode === "real" && creds) await restoreProjectFileVersion(creds, resourceId, op.versionId, refreshToken);
    projectDeletedFiles.set(projectDeletedFiles().filter((d) => d.id !== op.versionId));
  }
}

// ---------------------------------------------------------------------------
// Actions — Item 12 (Remaining Space Settings & Guest Onboarding)
// ---------------------------------------------------------------------------

export async function loadSpaceSettingsP1Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [wakeup, props, notif, vcs] = await Promise.all([
    fetchSpaceSystemWakeupConfig(creds, spaceId, refreshToken).catch(() => spaceWakeupConfig()),
    fetchSpaceProperties(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceNotificationPrefs(creds, spaceId, refreshToken).catch(() => spaceNotificationPrefs()),
    fetchSpaceVcsConnections(creds, spaceId, refreshToken).catch(() => []),
  ]);
  spaceWakeupConfig.set(wakeup);
  const wRec = wakeup as unknown as Record<string, unknown>;
  if (typeof wRec.enabled === "boolean") spaceWakeupEnabled.set(wRec.enabled);
  if (typeof wRec.custom_instruction === "string") spaceWakeupInstruction.set(wRec.custom_instruction);
  else if (wRec.custom_instruction === null) spaceWakeupInstruction.set("");
  spaceCustomProperties.set(props);
  spaceNotificationPrefs.set({ ...spaceNotificationPrefs(), ...notif });
  spaceVcsConnections.set(vcs);
}

export async function saveSpaceWakeupAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  enabled: boolean,
  customInstruction: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = customInstruction.trim();
  spaceWakeupEnabled.set(enabled);
  spaceWakeupInstruction.set(clean);
  if (mode === "real" && creds) {
    await saveSpaceSystemWakeupConfig(creds, spaceId, enabled, clean || null, refreshToken);
  }
}

export async function createSpacePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  name: string,
  type: SpaceCustomProperty["type"],
  description: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (mode === "real" && creds) {
    const created = await createSpaceProperty(creds, spaceId, { name: clean, type, description }, refreshToken);
    spaceCustomProperties.set([...spaceCustomProperties(), created]);
    return;
  }
  spaceCustomProperties.set([
    ...spaceCustomProperties(),
    { id: `prop-${Date.now()}`, name: clean, type, description, archived: false },
  ]);
}

export async function toggleArchivePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  prop: SpaceCustomProperty,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const nextArchived = !prop.archived;
  if (mode === "real" && creds) {
    await archiveSpaceProperty(creds, prop.id, nextArchived, refreshToken);
  }
  spaceCustomProperties.set(
    spaceCustomProperties().map((p) => (p.id === prop.id ? { ...p, archived: nextArchived } : p)),
  );
}

export async function deletePropertyAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  propertyId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSpaceProperty(creds, propertyId, refreshToken);
  }
  spaceCustomProperties.set(spaceCustomProperties().filter((p) => p.id !== propertyId));
}

export async function updateNotificationPrefAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  key: string,
  value: "all" | "muted" | "key_updates",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const next = { ...spaceNotificationPrefs(), [key]: value };
  spaceNotificationPrefs.set(next);
  if (mode === "real" && creds) {
    await saveSpaceNotificationPrefs(creds, spaceId, next, refreshToken);
  }
}

export async function saveTeamDevicePrefsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  patch: Partial<TeamDevicePreferences>,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const next = { ...teamDevicePrefs(), ...patch };
  teamDevicePrefs.set(next);
  const key = scopedStorageKey(TEAM_DEVICE_PREFS_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(next)).catch(() => undefined);
  }
  if (mode === "real" && creds && patch.teamQuotaAutoRetry !== undefined) {
    await patchTeamMeSettings(creds, { team_quota_auto_retry: patch.teamQuotaAutoRetry }, refreshToken);
  }
}

export async function addVcsConnectionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  instanceUrl: string,
  accessToken: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const url = instanceUrl.trim();
  const tok = accessToken.trim();
  if (!url || !tok) return;
  if (mode === "real" && creds) {
    const created = await createSpaceVcsConnection(creds, spaceId, { instance_url: url, access_token: tok }, refreshToken);
    spaceVcsConnections.set([...spaceVcsConnections(), created]);
    return;
  }
  spaceVcsConnections.set([
    ...spaceVcsConnections(),
    { id: `vcs-${Date.now()}`, instance_url: url, repo_namespace: "eng", webhook_url: `${url}/hooks/demo` },
  ]);
}

export async function removeVcsConnectionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  connId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSpaceVcsConnection(creds, connId, refreshToken);
  }
  spaceVcsConnections.set(spaceVcsConnections().filter((c) => c.id !== connId));
}

export async function previewAndJoinShareLinkAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  code: string,
  confirmJoin: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ ok: boolean; message: string }> {
  const clean = code.trim();
  if (!clean) return { ok: false, message: "Share code is required" };
  if (mode === "demo") {
    if (!confirmJoin) {
      shareLinkPreviewResult.set({ code: clean, space_name: "Beatrice Partner Space", role: "member", creator_name: "Admin" });
      return { ok: true, message: "Share link verified" };
    }
    shareLinkPreviewResult.set(null);
    return { ok: true, message: `Joined space via code ${clean}` };
  }
  if (!creds) return { ok: false, message: "Not authenticated" };
  if (!confirmJoin) {
    const preview = await previewShareLinkJoin(creds, clean, refreshToken);
    shareLinkPreviewResult.set({ code: clean, ...preview });
    return { ok: true, message: `Found space: ${preview.space_name}` };
  }
  const joined = await acceptShareLinkJoin(creds, clean, refreshToken);
  await completeTeamOnboarding(creds, refreshToken).catch(() => undefined);
  shareLinkPreviewResult.set(null);
  return { ok: true, message: `Joined ${joined.space?.name ?? "space"}` };
}

export async function saveGuestProjectAccessAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  userId: string,
  projectIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await updateSpaceGuestProjects(creds, spaceId, userId, projectIds, refreshToken);
  }
}

// ---------------------------------------------------------------------------
// Actions — Item 13 (Employee Workspace, Skills Binding, Space Usage Errors)
// ---------------------------------------------------------------------------

function makeEmployeeTicketRefresher(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): RefreshTokenFn {
  return async () => {
    const nextTicket = await requestEmployeeWorkspaceAccess(creds, employeeId, refreshToken);
    employeeWorkspaceAccessById.set({ ...employeeWorkspaceAccessById(), [employeeId]: nextTicket });
    return {
      ...creds,
      nodeUrl: nextTicket.node.url,
      nodeAccessToken: nextTicket.token,
    };
  };
}

export async function openEmployeeWorkspaceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    employeeWorkspaceAccessById.set({
      ...employeeWorkspaceAccessById(),
      [employeeId]: {
        node: { id: "node-emp", url: "https://node.demo.local" },
        token: "demo-ticket",
        workspaces: [
          { name: `emp-${employeeId}-main`, kind: "project", title: "Beatrice Core", identifier: "ENG-101", running: true, ssh: null, scratch: false },
        ],
        ssh_hosts: [],
      },
    });
    employeeWorkspaceFiles.set([
      { name: "README.md", path: "README.md", type: "file", size: 1280 },
      { name: "src", path: "src", type: "dir", size: 0 },
    ]);
    return;
  }
  if (!creds) return;
  const ticket = await requestEmployeeWorkspaceAccess(creds, employeeId, refreshToken);
  employeeWorkspaceAccessById.set({ ...employeeWorkspaceAccessById(), [employeeId]: ticket });
  const firstWs = ticket.workspaces[0];
  if (firstWs) {
    await auditEmployeeWorkspaceEvent(creds, employeeId, { action: "dir", workspace: firstWs.name }, refreshToken);
    const scopedCreds: AwbSessionCredentials = {
      ...creds,
      nodeUrl: ticket.node.url,
      nodeAccessToken: ticket.token,
    };
    const ticketRefresher = makeEmployeeTicketRefresher(creds, employeeId, refreshToken);
    const entries = await listWorkspaceDir(scopedCreds, `awb://${firstWs.name}`, "", ticketRefresher).catch(() => []);
    employeeWorkspaceFiles.set(entries);
  }
}

export async function readEmployeeWorkspaceFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  workspaceName: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    employeeWorkspacePreview.set({ path: relPath, content: `# ${relPath}\n(Employee workspace preview in Demo mode)` });
    return;
  }
  const ticket = employeeWorkspaceAccessById()[employeeId];
  if (!creds || !ticket) return;
  const scopedCreds: AwbSessionCredentials = {
    ...creds,
    nodeUrl: ticket.node.url,
    nodeAccessToken: ticket.token,
  };
  const ticketRefresher = makeEmployeeTicketRefresher(creds, employeeId, refreshToken);
  const file = await readWorkspaceFile(scopedCreds, `awb://${workspaceName}`, relPath, ticketRefresher);
  employeeWorkspacePreview.set({ path: relPath, content: file.content });
}

export async function loadEmployeeSkillsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    if (!employeeBoundSkillsById()[employeeId]) {
      employeeBoundSkillsById.set({
        ...employeeBoundSkillsById(),
        [employeeId]: [
          { id: "sk-team-1", name: "parity-migration", description: "Dual-repo contract verification", enabled: true, origin: "team" },
        ],
      });
    }
    if (!employeeLocalSkillsById()[employeeId]) {
      employeeLocalSkillsById.set({
        ...employeeLocalSkillsById(),
        [employeeId]: [
          { name: "git-bisect-helper", description: "Workstation local skill", provider: "claude-code", disabled: false },
        ],
      });
    }
    return;
  }
  if (!creds) return;
  const [bound, local] = await Promise.all([
    fetchEmployeeBoundSkills(creds, employeeId, refreshToken).catch(() => []),
    fetchEmployeeLocalSkills(creds, employeeId, refreshToken).catch(() => []),
  ]);
  employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: bound });
  employeeLocalSkillsById.set({ ...employeeLocalSkillsById(), [employeeId]: local });
}

export async function bindSkillToEmployeeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  skillName: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await bindEmployeeSkills(creds, employeeId, [skillId], refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  if (!cur.some((s) => s.id === skillId)) {
    employeeBoundSkillsById.set({
      ...employeeBoundSkillsById(),
      [employeeId]: [...cur, { id: skillId, name: skillName, enabled: true, origin: "team" }],
    });
  }
}

export async function toggleEmployeeBoundSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await setEmployeeBoundSkillEnabled(creds, employeeId, skillId, enabled, refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  employeeBoundSkillsById.set({
    ...employeeBoundSkillsById(),
    [employeeId]: cur.map((s) => (s.id === skillId ? { ...s, enabled } : s)),
  });
}

export async function unbindSkillFromEmployeeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated = await unbindEmployeeSkill(creds, employeeId, skillId, refreshToken);
    employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
    return;
  }
  const cur = employeeBoundSkillsById()[employeeId] ?? [];
  employeeBoundSkillsById.set({
    ...employeeBoundSkillsById(),
    [employeeId]: cur.filter((s) => s.id !== skillId),
  });
}

export async function toggleEmployeeLocalSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  employeeId: string,
  skillName: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await setEmployeeLocalSkillEnabled(creds, employeeId, skillName, enabled, refreshToken);
  }
  const cur = employeeLocalSkillsById()[employeeId] ?? [];
  employeeLocalSkillsById.set({
    ...employeeLocalSkillsById(),
    [employeeId]: cur.map((s) => (s.name === skillName ? { ...s, disabled: !enabled } : s)),
  });
}

export async function loadSpaceUsageOverviewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const overview = await fetchSpaceUsageOverview(creds, spaceId, days, undefined, refreshToken).catch(
    () => spaceUsageOverview(),
  );
  spaceUsageOverview.set(overview);
}
