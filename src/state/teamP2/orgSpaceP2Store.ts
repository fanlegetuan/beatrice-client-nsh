import { signal } from "nsh";
import { tr } from "../../i18n";
import { spaceAutopilots, spaceEmployees, spaceSkills, spaceSquads } from "../teamStore";
import { spaceLabels, spaceQuickActions, spaceWorkflows } from "../teamSpaceSettingsStore";
import { savedIssueViews } from "../teamP1Store";
import { templateInstalls } from "../teamWaveCStore";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  addTeamSkillLabel,
  archiveTeamProject,
  assignProjectWorkflow,
  browseProjectSshDirectories,
  cancelEmployeeDraftTurn,
  cancelEmployeeTasks,
  deleteEmployeeDraftSession,
  deleteTeamEmployee,
  deleteTeamProject,
  deleteTeamSkill,
  deleteTeamSquad,
  ensureBeatriceEmployee,
  fetchAutopilotRunDetail,
  fetchEmployeeDetailById,
  fetchEmployeeDiskUsage,
  fetchEmployeeDraftSession,
  fetchEmployeeRevisions,
  fetchEmployeeUsage,
  fetchGoalDetailById,
  fetchGoalMergeProtection,
  fetchGuestSpaceSnapshot,
  fetchMyServerLocalSkills,
  fetchMyServerProfile,
  fetchOwnerPrivateProjects,
  fetchProjectDetailById,
  fetchProjectResourceFileContent,
  fetchProjectResourceGitSizes,
  fetchProjectSubscription,
  fetchSkillArchiveFromUrl,
  fetchSpaceGuestProjectsCatalog,
  fetchSpaceProjectPreferences,
  fetchSpaceShareLinks,
  fetchSpaceTemplateInstalls,
  fetchSquadDetailById,
  fetchSquadMembersStatus,
  fetchTeamSkillDetailById,
  fetchTeamSkillVersionDetail,
  fetchTemplateDetailById,
  importSpaceLocalSkill,
  importSpaceSkill,
  joinOwnerPrivateProject,
  leaveTeamSpace,
  listEmployeeDraftSessions,
  patchTeamGoal,
  patchTeamProject,
  patchTeamSquad,
  previewWorkflowBrief,
  publishSpaceTemplate,
  publishTemplateNewVersion,
  refreshTeamSkillFromSource,
  removeTeamSkillLabel,
  reorderSpacePins,
  revokeSpaceShareLink,
  rotateVcsConnectionWebhook,
  saveEmployeeDraftSession,
  saveSpaceProjectPreferences,
  saveWorkflowColumnHandoff,
  sendEmployeeDraftTurn,
  setProjectSubscription,
  transferEmployeeOwnership,
  updateMyServerProfile,
  updateTeamSkill,
  uploadProjectResourceFileContent,
  withdrawPublishedTemplate,
  type EmployeeDraftSessionSummary,
  type GoalMergeProtectionEntry,
  type MyServerLocalSkill,
  type ServerProfileInfo,
  type SquadMemberStatusEntry,
} from "../../transport/teamP2Client";
import type { AwbSessionCredentials, ConnectionMode, TeamTemplateInstallRecord } from "../../transport/types";

// ---------------------------------------------------------------------------
// Signals — Employees, Goals, Projects, Squads, Skills, Templates, Space & Profile
// ---------------------------------------------------------------------------

export const employeeDiskUsageById = signal<Record<string, number | null>>({});
export const employeeRevisionsById = signal<Record<string, Array<Record<string, unknown>>>>({});
export const employeeUsageById = signal<Record<string, Record<string, unknown>>>({});
export const employeeDraftSessions = signal<EmployeeDraftSessionSummary[]>([]);
export const activeDraftSession = signal<{
  id: string;
  turnId?: string;
  reply: string;
  draft: Record<string, unknown>;
} | null>(null);
export const goalMergeProtectionByGoal = signal<Record<string, GoalMergeProtectionEntry[]>>({});
export const projectSubscribedById = signal<Record<string, boolean>>({});
export const projectFileContentPreview = signal<{ path: string; content: string } | null>(null);
export const projectGitSizesByResource = signal<Record<string, Record<string, number>>>({});
export const ownerPrivateProjects = signal<Array<{ id: string; title: string; icon: string; member_ids: string[]; is_member: boolean }>>([]);
export const projectViewPrefs = signal<Record<string, unknown>>({ sort: "name", dir: "asc", mode: "table", group: "none" });
export const projectSshBrowseEntries = signal<{ path: string; entries: Array<{ name?: string; type?: string }> } | null>(null);
export const squadMembersStatusById = signal<Record<string, SquadMemberStatusEntry[]>>({});
export const myServerLocalSkills = signal<MyServerLocalSkill[]>([]);
export const spaceTemplateInstalls = signal<Array<Record<string, unknown>>>([]);
export const activeTemplateDetail = signal<Record<string, unknown> | null>(null);
export const serverProfile = signal<ServerProfileInfo>({
  display_name: "",
  avatar: "",
  avatar_missing: false,
});
export const spaceGuestProjectsCatalog = signal<Array<{ id: string; title: string }>>([]);
export const guestSpacePreview = signal<{
  projects: Array<{ id: string; title: string; description: string }>;
  issues: Array<{ id: string; identifier: string; title: string; status: string }>;
  notices: Array<{ id: string; issue_id: string; title: string; read: boolean }>;
} | null>(null);
export const activeWorkflowBriefPreview = signal<string>("");
export const activeAutopilotRunDetail = signal<Record<string, unknown> | null>(null);
export const spaceShareLinks = signal<Array<{ id: string; code: string; role: string; url?: string; use_count?: number; created_at?: string; expires_at?: string | null }>>([]);
export const lastRotatedVcsSecret = signal<{ connId: string; webhook_secret: string } | null>(null);

function normalizeTemplateInstalls(rows: Array<Record<string, unknown>>): TeamTemplateInstallRecord[] {
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    template_id: String(r.template_id ?? ""),
    template_name: String(r.template_name ?? ""),
    template_version: typeof r.template_version === "number" ? r.template_version : undefined,
    latest_version: typeof r.latest_version === "number" ? r.latest_version : undefined,
    installed_by_name: typeof r.installed_by_name === "string" ? r.installed_by_name : undefined,
    installed_at: String(r.installed_at ?? ""),
    undone: Boolean(r.undone ?? r.undone_at),
    items: Array.isArray(r.items)
      ? (r.items as Array<Record<string, unknown>>).map((it) => ({
          kind: String(it.kind ?? ""),
          id: String(it.id ?? ""),
          name: String(it.name ?? ""),
          present: it.present !== false,
        }))
      : undefined,
  }));
}

export function resetOrgSpaceP2State(): void {
  employeeDiskUsageById.set({});
  employeeRevisionsById.set({});
  employeeUsageById.set({});
  employeeDraftSessions.set([]);
  activeDraftSession.set(null);
  goalMergeProtectionByGoal.set({});
  projectSubscribedById.set({});
  projectFileContentPreview.set(null);
  projectGitSizesByResource.set({});
  ownerPrivateProjects.set([]);
  projectViewPrefs.set({ sort: "name", dir: "asc", mode: "table", group: "none" });
  projectSshBrowseEntries.set(null);
  squadMembersStatusById.set({});
  myServerLocalSkills.set([]);
  spaceTemplateInstalls.set([]);
  activeTemplateDetail.set(null);
  serverProfile.set({ display_name: "", avatar: "", avatar_missing: false });
  spaceGuestProjectsCatalog.set([]);
  guestSpacePreview.set(null);
  activeWorkflowBriefPreview.set("");
  activeAutopilotRunDetail.set(null);
  spaceShareLinks.set([]);
  lastRotatedVcsSecret.set(null);
}

export function seedDemoOrgSpaceP2State(): void {
  myServerLocalSkills.set([
    { name: "parity-migration", description: "Dual-repo wire audit helper", provider: "claude-code", path: "/demo/skills/parity-migration", disabled: false },
  ]);
  serverProfile.set({ display_name: "Demo Operator", avatar: "", avatar_missing: false });
  spaceShareLinks.set([
    { id: "sl-demo-1", code: "demo-invite-2026", role: "member", created_at: "2026-12-10T00:00:00Z", expires_at: null },
  ]);
}

// ---------------------------------------------------------------------------
// Actions — Employees, Goals, Projects, Squads, Skills, Templates, Space & Profile
// ---------------------------------------------------------------------------

export async function manageEmployeeP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "detail"; employeeId: string }
    | { kind: "delete"; employeeId: string }
    | { kind: "cancel-tasks"; employeeId: string }
    | { kind: "disk-usage"; employeeId: string }
    | { kind: "transfer"; employeeId: string; ownerId: string }
    | { kind: "ensure-beatrice"; spaceId: string; engine: "claude" | "codex"; language: "zh" | "en" }
    | { kind: "draft-send"; spaceId: string; message: string; engine: "claude" | "codex"; model: string; sessionId?: string }
    | { kind: "draft-cancel"; spaceId: string; turnId: string }
    | { kind: "draft-list"; spaceId: string }
    | { kind: "draft-open"; sessionId: string }
    | { kind: "draft-save"; sessionId: string; draft: Record<string, unknown> }
    | { kind: "draft-delete"; sessionId: string },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  if (mode === "demo" || !creds) {
    if (op.kind === "detail") {
      employeeRevisionsById.set({
        ...employeeRevisionsById(),
        [op.employeeId]: [{ revision: 3, summary: "Updated parity checklist", created_at: "2h ago" }],
      });
      employeeUsageById.set({
        ...employeeUsageById(),
        [op.employeeId]: { total_tokens: 184_200, runs: 14, days: 30 },
      });
      return "Loaded employee detail · 1 rev · 184k tok";
    }
    if (op.kind === "disk-usage") {
      employeeDiskUsageById.set({ ...employeeDiskUsageById(), [op.employeeId]: 48_234_496 });
      return "46.0 MB";
    }
    if (op.kind === "draft-send") {
      activeDraftSession.set({
        id: op.sessionId || `draft-${Date.now()}`,
        turnId: `turn-${Date.now()}`,
        reply: `Drafted role & instructions for: ${op.message}`,
        draft: { name: "Parity Specialist", instructions: op.message },
      });
      return "Draft updated";
    }
    if (op.kind === "draft-list") {
      employeeDraftSessions.set([
        { id: "draft-demo-1", engine: "claude", name: "QA Specialist", last_message: "Focus on wire contract checks", updated_at: "10m ago" },
      ]);
    }
    return `Completed ${op.kind}`;
  }
  switch (op.kind) {
    case "detail": {
      const [, revisions, usage] = await Promise.all([
        fetchEmployeeDetailById(creds, op.employeeId, refreshToken),
        fetchEmployeeRevisions(creds, op.employeeId, refreshToken).catch(() => []),
        fetchEmployeeUsage(creds, op.employeeId, 30, refreshToken).catch(() => ({})),
      ]);
      employeeRevisionsById.set({ ...employeeRevisionsById(), [op.employeeId]: revisions });
      employeeUsageById.set({ ...employeeUsageById(), [op.employeeId]: usage });
      return `Loaded employee detail · ${revisions.length} rev(s)`;
    }
    case "delete":
      await deleteTeamEmployee(creds, op.employeeId, refreshToken);
      return "Employee deleted";
    case "cancel-tasks": {
      const res = await cancelEmployeeTasks(creds, op.employeeId, refreshToken);
      return `Cancelled ${res.cancelled} task(s)`;
    }
    case "disk-usage": {
      const res = await fetchEmployeeDiskUsage(creds, op.employeeId, refreshToken);
      employeeDiskUsageById.set({ ...employeeDiskUsageById(), [op.employeeId]: res.bytes });
      return res.bytes != null ? `${(res.bytes / 1_048_576).toFixed(1)} MB` : "N/A";
    }
    case "transfer":
      await transferEmployeeOwnership(creds, op.employeeId, op.ownerId, refreshToken);
      return "Ownership transferred";
    case "ensure-beatrice":
      await ensureBeatriceEmployee(creds, op.spaceId, { engine: op.engine, language: op.language }, refreshToken);
      return "Default digital employee ready";
    case "draft-send": {
      const turnId = `turn-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
      const res = await sendEmployeeDraftTurn(
        creds,
        op.spaceId,
        { message: op.message, engine: op.engine, model: op.model, session_id: op.sessionId, turn_id: turnId },
        refreshToken,
      );
      activeDraftSession.set({ id: res.session_id, turnId, reply: res.reply, draft: res.patch });
      return res.reply;
    }
    case "draft-cancel":
      await cancelEmployeeDraftTurn(creds, op.spaceId, op.turnId, refreshToken);
      return "Draft cancelled";
    case "draft-list":
      employeeDraftSessions.set(await listEmployeeDraftSessions(creds, op.spaceId, refreshToken));
      return "Loaded draft sessions";
    case "draft-open": {
      const s = await fetchEmployeeDraftSession(creds, op.sessionId, refreshToken);
      activeDraftSession.set({ id: s.id, reply: "", draft: s.draft });
      return "Opened draft session";
    }
    case "draft-save":
      await saveEmployeeDraftSession(creds, op.sessionId, op.draft, refreshToken);
      return "Draft saved";
    case "draft-delete":
      await deleteEmployeeDraftSession(creds, op.sessionId, refreshToken);
      employeeDraftSessions.set(employeeDraftSessions().filter((s) => s.id !== op.sessionId));
      return "Draft deleted";
  }
}

export async function manageGoalAndProjectP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "goal-detail"; goalId: string }
    | { kind: "goal-patch"; goalId: string; patch: Parameters<typeof patchTeamGoal>[2] }
    | { kind: "goal-merge-protection"; goalId: string }
    | { kind: "project-detail"; projectId: string }
    | { kind: "project-patch"; projectId: string; patch: Record<string, unknown> }
    | { kind: "project-delete"; projectId: string }
    | { kind: "project-archive"; projectId: string; archived: boolean }
    | { kind: "project-subscription-get"; projectId: string }
    | { kind: "project-subscription-set"; projectId: string; subscribed: boolean }
    | { kind: "project-workflow"; projectId: string; workflowId: string | null; dryRun?: true }
    | { kind: "resource-content-get"; resourceId: string; path: string }
    | { kind: "resource-content-put"; resourceId: string; path: string; text: string }
    | { kind: "resource-git-sizes"; resourceId: string; paths: string[] }
    | { kind: "private-projects-list"; spaceId: string }
    | { kind: "private-projects-join"; spaceId: string; projectId: string }
    | { kind: "project-prefs-load"; spaceId: string }
    | { kind: "project-prefs-save"; spaceId: string; prefs: Record<string, unknown> }
    | { kind: "project-ssh-browse"; spaceId: string; path: string; sourceHostId: string },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  if (mode === "demo" || !creds) {
    if (op.kind === "goal-merge-protection") {
      goalMergeProtectionByGoal.set({
        ...goalMergeProtectionByGoal(),
        [op.goalId]: [{ project_id: "proj-1", project_name: `${tr("app.title")} NSH Desktop`, state: "protected", detail: "master requires PR review" }],
      });
    } else if (op.kind === "project-subscription-set") {
      projectSubscribedById.set({ ...projectSubscribedById(), [op.projectId]: op.subscribed });
    } else if (op.kind === "resource-content-get") {
      projectFileContentPreview.set({ path: op.path, content: `# ${op.path}\n(Demo cloud file content)` });
    } else if (op.kind === "resource-git-sizes") {
      projectGitSizesByResource.set({ ...projectGitSizesByResource(), [op.resourceId]: { "README.md": 2940 } });
    } else if (op.kind === "private-projects-list") {
      ownerPrivateProjects.set([{ id: "priv-1", title: "Security Audits (Private)", icon: "🔒", member_ids: ["u-1"], is_member: false }]);
    } else if (op.kind === "project-prefs-save") {
      projectViewPrefs.set(op.prefs);
    } else if (op.kind === "project-ssh-browse") {
      projectSshBrowseEntries.set({ path: op.path || "/", entries: [{ name: "srv", type: "dir" }, { name: "app", type: "dir" }] });
    }
    return `Completed ${op.kind}`;
  }
  switch (op.kind) {
    case "goal-detail":
      await fetchGoalDetailById(creds, op.goalId, refreshToken);
      return "Loaded goal detail";
    case "goal-patch":
      await patchTeamGoal(creds, op.goalId, op.patch, refreshToken);
      return "Goal updated";
    case "goal-merge-protection":
      goalMergeProtectionByGoal.set({
        ...goalMergeProtectionByGoal(),
        [op.goalId]: await fetchGoalMergeProtection(creds, op.goalId, refreshToken),
      });
      return "Merge protection checked";
    case "project-detail":
      await fetchProjectDetailById(creds, op.projectId, refreshToken);
      return "Loaded project detail";
    case "project-patch":
      await patchTeamProject(creds, op.projectId, op.patch, refreshToken);
      return "Project updated";
    case "project-delete":
      await deleteTeamProject(creds, op.projectId, refreshToken);
      return "Project deleted";
    case "project-archive":
      await archiveTeamProject(creds, op.projectId, op.archived, refreshToken);
      return op.archived ? "Project archived" : "Project restored";
    case "project-subscription-get": {
      const res = await fetchProjectSubscription(creds, op.projectId, refreshToken);
      projectSubscribedById.set({ ...projectSubscribedById(), [op.projectId]: res.subscribed });
      return res.subscribed ? "Subscribed" : "Unsubscribed";
    }
    case "project-subscription-set": {
      const res = await setProjectSubscription(creds, op.projectId, op.subscribed, refreshToken);
      projectSubscribedById.set({ ...projectSubscribedById(), [op.projectId]: res.subscribed });
      return res.subscribed ? "Subscribed to project" : "Unsubscribed";
    }
    case "project-workflow": {
      const res = await assignProjectWorkflow(creds, op.projectId, { workflow_id: op.workflowId, ...(op.dryRun ? { dry_run: true } : {}) }, refreshToken);
      return op.dryRun ? "Workflow dry-run ready" : `Updated ${res.updated_issues ?? 0} issue(s)`;
    }
    case "resource-content-get": {
      const content = await fetchProjectResourceFileContent(creds, op.resourceId, { path: op.path }, refreshToken);
      projectFileContentPreview.set({ path: op.path, content });
      return "Loaded file content";
    }
    case "resource-content-put":
      await uploadProjectResourceFileContent(creds, op.resourceId, op.path, new TextEncoder().encode(op.text), refreshToken);
      return "Uploaded file content";
    case "resource-git-sizes": {
      const sizes = await fetchProjectResourceGitSizes(creds, op.resourceId, op.paths, refreshToken);
      projectGitSizesByResource.set({ ...projectGitSizesByResource(), [op.resourceId]: sizes });
      return "Loaded Git object sizes";
    }
    case "private-projects-list":
      ownerPrivateProjects.set(await fetchOwnerPrivateProjects(creds, op.spaceId, refreshToken));
      return "Loaded private projects";
    case "private-projects-join":
      await joinOwnerPrivateProject(creds, op.spaceId, op.projectId, refreshToken);
      ownerPrivateProjects.set(ownerPrivateProjects().map((p) => (p.id === op.projectId ? { ...p, is_member: true } : p)));
      return "Joined private project";
    case "project-prefs-load": {
      const prefs = await fetchSpaceProjectPreferences(creds, op.spaceId, refreshToken);
      if (prefs) projectViewPrefs.set(prefs);
      return "Loaded preferences";
    }
    case "project-prefs-save":
      projectViewPrefs.set(await saveSpaceProjectPreferences(creds, op.spaceId, op.prefs, refreshToken));
      return "Saved preferences";
    case "project-ssh-browse":
      projectSshBrowseEntries.set(
        await browseProjectSshDirectories(creds, op.spaceId, { path: op.path, source_host_id: op.sourceHostId }, refreshToken),
      );
      return "Browsed SSH directories";
  }
}

export async function manageSquadSkillTemplateSpaceP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "squad-detail"; squadId: string }
    | { kind: "squad-patch"; squadId: string; patch: Parameters<typeof patchTeamSquad>[2] }
    | { kind: "squad-delete"; squadId: string; permanent?: boolean }
    | { kind: "squad-status"; squadId: string }
    | { kind: "skill-detail"; skillId: string }
    | { kind: "skill-update"; skillId: string; content: string; expectedVersion: number }
    | { kind: "skill-delete"; skillId: string }
    | { kind: "skill-label"; skillId: string; labelId: string; remove?: boolean }
    | { kind: "skill-refresh"; skillId: string }
    | { kind: "skill-version"; skillId: string; versionId: number | string }
    | { kind: "skill-fetch-url"; url: string }
    | { kind: "skill-import-url"; spaceId: string; url: string }
    | { kind: "skill-import-local"; spaceId: string; path: string }
    | { kind: "my-local-skills" }
    | { kind: "template-publish"; spaceId: string; name: string; description: string }
    | { kind: "template-installs"; spaceId: string }
    | { kind: "template-detail"; templateId: string }
    | { kind: "template-version"; templateId: string; name: string; description: string }
    | { kind: "template-withdraw"; templateId: string }
    | { kind: "profile-load" }
    | { kind: "profile-save"; displayName: string; avatar?: string }
    | { kind: "space-leave"; spaceId: string }
    | { kind: "pins-reorder"; spaceId: string; items: Array<{ id: string; position: number }> }
    | { kind: "share-links-load"; spaceId: string }
    | { kind: "share-link-revoke"; spaceId: string; linkId: string }
    | { kind: "guest-projects-catalog"; spaceId: string }
    | { kind: "guest-portal-load"; spaceId: string }
    | { kind: "vcs-rotate-webhook"; connId: string }
    | {
        kind: "workflow-brief";
        workflowId: string;
        statusKey: string;
        instructions: string;
        handler?: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
      }
    | {
        kind: "workflow-handoff-save";
        workflowId: string;
        statusKey: string;
        instructions: string;
        handler?: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
      }
    | { kind: "autopilot-run-detail"; autopilotId: string; runId: string },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  if (mode === "demo" || !creds) {
    if (op.kind === "squad-status") {
      squadMembersStatusById.set({
        ...squadMembersStatusById(),
        [op.squadId]: [{ member_type: "employee", member_id: "emp-amadeus", status: "working", active_issues: [], last_active_at: "just now" }],
      });
    } else if (op.kind === "profile-save") {
      serverProfile.set({ display_name: op.displayName, avatar: op.avatar ?? "", avatar_missing: false });
    } else if (op.kind === "guest-projects-catalog") {
      spaceGuestProjectsCatalog.set([{ id: "proj-nsh", title: `${tr("app.title")} NSH Desktop` }]);
    } else if (op.kind === "guest-portal-load") {
      guestSpacePreview.set({
        projects: [{ id: "proj-nsh", title: `${tr("app.title")} NSH Desktop`, description: "Guest visible project" }],
        issues: [{ id: "iss-101", identifier: "BEA-101", title: "Verify Guest Portal", status: "in_progress" }],
        notices: [{ id: "gn-1", issue_id: "iss-101", title: "New comment on BEA-101", read: false }],
      });
    } else if (op.kind === "workflow-brief") {
      activeWorkflowBriefPreview.set(`Brief (${op.statusKey}): ${op.instructions || "Standard handoff checklist"}`);
    } else if (op.kind === "autopilot-run-detail") {
      activeAutopilotRunDetail.set({ id: op.runId, status: "completed", raw_body: "{\"event\":\"push\"}", response_body: "{\"ok\":true}" });
    } else if (op.kind === "template-installs") {
      const demoRows = [{ id: "inst-demo-1", template_id: "tpl-eng", template_name: "Engineering Delivery Kit", installed_at: "2h ago" }];
      spaceTemplateInstalls.set(demoRows);
      if (templateInstalls().length === 0) templateInstalls.set(normalizeTemplateInstalls(demoRows));
    } else if (op.kind === "vcs-rotate-webhook") {
      lastRotatedVcsSecret.set({ connId: op.connId, webhook_secret: `whsec_demo_${Date.now().toString(36)}` });
    } else if (op.kind === "share-links-load") {
      if (spaceShareLinks().length === 0) {
        spaceShareLinks.set([
          { id: "sl-demo-1", code: "demo-invite-2026", role: "member", created_at: "2026-12-10T00:00:00Z", expires_at: null },
        ]);
      }
    } else if (op.kind === "share-link-revoke") {
      spaceShareLinks.set(spaceShareLinks().filter((l) => l.id !== op.linkId));
    }
    return `Completed ${op.kind}`;
  }
  switch (op.kind) {
    case "squad-detail":
      await fetchSquadDetailById(creds, op.squadId, refreshToken);
      return "Loaded squad detail";
    case "squad-patch":
      await patchTeamSquad(creds, op.squadId, op.patch, refreshToken);
      return "Squad updated";
    case "squad-delete":
      await deleteTeamSquad(creds, op.squadId, op.permanent, refreshToken);
      return "Squad removed";
    case "squad-status":
      squadMembersStatusById.set({
        ...squadMembersStatusById(),
        [op.squadId]: await fetchSquadMembersStatus(creds, op.squadId, refreshToken),
      });
      return "Loaded squad status";
    case "skill-detail": {
      const detail = await fetchTeamSkillDetailById(creds, op.skillId, refreshToken);
      if (detail && typeof detail === "object") {
        const rec = detail as Record<string, unknown>;
        const nextVer = typeof rec.version === "number" ? rec.version : undefined;
        const nextContent = typeof rec.content === "string" ? rec.content : typeof rec.skill_md === "string" ? rec.skill_md : undefined;
        spaceSkills.update((list) =>
          list.map((s) =>
            s.id === op.skillId
              ? {
                  ...s,
                  ...(nextVer !== undefined ? { version: nextVer } : {}),
                  ...(nextContent !== undefined ? { content: nextContent } : {}),
                }
              : s,
          ),
        );
      }
      return "Loaded skill detail";
    }
    case "skill-update": {
      const updated = await updateTeamSkill(
        creds,
        op.skillId,
        { content: op.content, expected_version: op.expectedVersion },
        refreshToken,
      );
      const nextVer =
        updated && typeof updated === "object" && typeof (updated as Record<string, unknown>).version === "number"
          ? ((updated as Record<string, unknown>).version as number)
          : op.expectedVersion + 1;
      spaceSkills.update((list) =>
        list.map((s) => (s.id === op.skillId ? { ...s, content: op.content, version: nextVer } : s)),
      );
      return "Skill updated";
    }
    case "skill-delete":
      await deleteTeamSkill(creds, op.skillId, refreshToken);
      return "Skill deleted";
    case "skill-label":
      if (op.remove) await removeTeamSkillLabel(creds, op.skillId, op.labelId, refreshToken);
      else await addTeamSkillLabel(creds, op.skillId, op.labelId, refreshToken);
      return "Skill labels updated";
    case "skill-refresh":
      await refreshTeamSkillFromSource(creds, op.skillId, refreshToken);
      return "Skill refreshed from source";
    case "skill-version":
      await fetchTeamSkillVersionDetail(creds, op.skillId, op.versionId, refreshToken);
      return "Loaded skill version";
    case "skill-fetch-url": {
      const pkg = await fetchSkillArchiveFromUrl(creds, op.url, refreshToken);
      return `Fetched ${pkg.name}`;
    }
    case "skill-import-url": {
      const res = await importSpaceSkill(creds, op.spaceId, { url: op.url, on_conflict: "rename" }, refreshToken);
      return `Import status: ${res.status}`;
    }
    case "skill-import-local": {
      const res = await importSpaceLocalSkill(creds, op.spaceId, { mine: true, path: op.path, on_conflict: "rename" }, refreshToken);
      return `Import status: ${res.status}`;
    }
    case "my-local-skills":
      myServerLocalSkills.set(await fetchMyServerLocalSkills(creds, refreshToken));
      return "Loaded server local skills";
    case "template-publish":
      await publishSpaceTemplate(
        creds,
        op.spaceId,
        {
          name: op.name,
          description: op.description,
          employee_ids: spaceEmployees().map((e) => e.id),
          skill_ids: spaceSkills().map((s) => s.id),
          squad_ids: spaceSquads().map((sq) => sq.id),
          workflow_ids: spaceWorkflows().map((wf) => wf.id),
          quick_action_ids: spaceQuickActions().map((qa) => qa.id),
          label_ids: spaceLabels().filter((l) => l.resource_type !== "skill").map((l) => l.id),
          skill_label_ids: spaceLabels().filter((l) => l.resource_type === "skill").map((l) => l.id),
          view_ids: savedIssueViews().map((v) => v.id),
          autopilot_ids: spaceAutopilots().map((a) => a.id),
        },
        refreshToken,
      );
      return "Template published";
    case "template-installs": {
      const installs = await fetchSpaceTemplateInstalls(creds, op.spaceId, refreshToken);
      spaceTemplateInstalls.set(installs);
      templateInstalls.set(normalizeTemplateInstalls(installs));
      return "Loaded install history";
    }
    case "template-detail":
      activeTemplateDetail.set(await fetchTemplateDetailById(creds, op.templateId, refreshToken));
      return "Loaded template detail";
    case "template-version":
      await publishTemplateNewVersion(
        creds,
        op.templateId,
        {
          name: op.name,
          description: op.description,
          employee_ids: spaceEmployees().map((e) => e.id),
          skill_ids: spaceSkills().map((s) => s.id),
          squad_ids: spaceSquads().map((sq) => sq.id),
          workflow_ids: spaceWorkflows().map((wf) => wf.id),
          quick_action_ids: spaceQuickActions().map((qa) => qa.id),
          label_ids: spaceLabels().filter((l) => l.resource_type !== "skill").map((l) => l.id),
          skill_label_ids: spaceLabels().filter((l) => l.resource_type === "skill").map((l) => l.id),
          view_ids: savedIssueViews().map((v) => v.id),
          autopilot_ids: spaceAutopilots().map((a) => a.id),
        },
        refreshToken,
      );
      return "Template version published";
    case "template-withdraw":
      await withdrawPublishedTemplate(creds, op.templateId, refreshToken);
      return "Template withdrawn";
    case "profile-load":
      serverProfile.set(await fetchMyServerProfile(creds, refreshToken));
      return "Profile loaded";
    case "profile-save":
      serverProfile.set(await updateMyServerProfile(creds, { display_name: op.displayName, ...(op.avatar !== undefined ? { avatar: op.avatar } : {}) }, refreshToken));
      return "Profile updated";
    case "space-leave":
      await leaveTeamSpace(creds, op.spaceId, refreshToken);
      return "Left space";
    case "pins-reorder":
      await reorderSpacePins(creds, op.spaceId, op.items, refreshToken);
      return "Pins reordered";
    case "share-links-load":
      spaceShareLinks.set(await fetchSpaceShareLinks(creds, op.spaceId, refreshToken));
      return "Loaded share links";
    case "share-link-revoke":
      await revokeSpaceShareLink(creds, op.spaceId, op.linkId, refreshToken);
      spaceShareLinks.set(spaceShareLinks().filter((l) => l.id !== op.linkId));
      return "Share link revoked";
    case "guest-projects-catalog":
      spaceGuestProjectsCatalog.set(await fetchSpaceGuestProjectsCatalog(creds, op.spaceId, refreshToken));
      return "Loaded guest projects catalog";
    case "guest-portal-load":
      guestSpacePreview.set(await fetchGuestSpaceSnapshot(creds, op.spaceId, refreshToken));
      return "Loaded guest portal";
    case "vcs-rotate-webhook": {
      const res = await rotateVcsConnectionWebhook(creds, op.connId, refreshToken);
      if (res.webhook_secret) {
        lastRotatedVcsSecret.set({ connId: op.connId, webhook_secret: res.webhook_secret });
      }
      return res.webhook_secret ? "Webhook secret rotated" : "Webhook rotated";
    }
    case "workflow-brief": {
      const res = await previewWorkflowBrief(
        creds,
        op.workflowId,
        { status_key: op.statusKey, handler: op.handler ?? { type: "none" }, instructions: op.instructions },
        refreshToken,
      );
      activeWorkflowBriefPreview.set(res.brief);
      return "Brief generated";
    }
    case "workflow-handoff-save":
      await saveWorkflowColumnHandoff(
        creds,
        op.workflowId,
        op.statusKey,
        { handler: op.handler ?? { type: "none" }, instructions: op.instructions },
        refreshToken,
      );
      return "Column handoff saved";
    case "autopilot-run-detail":
      activeAutopilotRunDetail.set(await fetchAutopilotRunDetail(creds, op.autopilotId, op.runId, refreshToken));
      return "Loaded delivery detail";
  }
}
