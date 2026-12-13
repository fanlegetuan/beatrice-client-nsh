import { seedSeenTeamInboxItems } from "../../app/notificationsController";
import { currentLocale } from "../../i18n";
import { resolveActorName } from "../../team/spaceCatalog";
import {
  activeChatId,
  createGoalAction,
  createIssueAction,
  createProjectAction,
  createAutopilotAction,
  createSquadAction,
  createTeamSkillAction,
  loadIssueRunsAction,
  loadRealTeamDomain,
  myIssues,
  patchIssueAction,
  resetTeamDomainState,
  runAutopilotAction,
  selectOrStartEmployeeChat,
  sendChatMessageAction,
  spaceEmployees,
  spaceIssues,
  teamChats,
  toggleAutopilotAction,
  triggerGoalActionInStore,
} from "../teamStore";
import { loadIssueP1DetailsAction, loadSavedViewsAction, loadSpaceSettingsP1Action, loadSpaceUsageOverviewAction, resetSpaceNotificationPrefsLoadState } from "../teamP1Store";
import {
  archivedInboxCursor,
  archivedInboxItems,
  issueReactionsByIssue,
  loadChatP2StateAction,
  loadIssueP2ExtrasAction,
  manageInboxP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  snoozedInboxItems,
} from "../teamP2Store";
import { reportSilentError } from "../diagnosticsStore";
import {
  archiveEmployee,
  archiveTeamInboxItem,
  copyEmployee,
  createSpaceEmployee,
  createSpaceShareLink,
  createTeamSpace,
  deleteTeamIssue,
  fetchTeamInbox,
  fetchTeamIssueDetail,
  markTeamInboxRead,
  patchTeamEmployee,
  patchTeamIssue,
  pinTeamSpace,
  postTeamCommentRich,
  renameTeamChat,
  resolveIssueStatusFields,
  restoreEmployee,
  teamRequest,
  updateTeamChatProject,
  updateTeamSpace,
  type IssuePatchInput,
  type TeamEmployeePatchInput,
} from "../../transport/teamClient";
import {
  saveIssueTextField,
  type EditableIssueTextField,
} from "../../features/team/issueDetailModel";
import { rememberChatEmployee } from "../../features/team/employeesChatModel";
import {
  deriveSpaceSlug,
  loadRealTeamSpaceSettings,
  normalizeSpacePrefix,
  resetTeamSpaceSettingsState,
  spaceDetailSnapshot,
  spaceInviteUrl,
  spaceStatuses,
  validateEmployeeCreateInput,
} from "../teamSpaceSettingsStore";
import { loadIssueWaveCExtras } from "../teamWaveCStore";
import type {
  AgentEngine,
  TeamCommentEntry,
  TeamEmployeeDetail,
  TeamIssueDetail,
  TeamIssueSummary,
  TeamSpaceItem,
} from "../../transport/types";
import {
  credentials,
  connectionMode,
  spaces,
  activeSpaceId,
  activeTeamNav,
  teamInbox,
  activeIssueId,
  issuesById,
  teamError,
  activeSpace,
  activeIssue,
  refreshCurrentCredentials,
  loadSpaceDictionary,
  resolveTargetSpaceId,
} from "./coreSignals";

export async function openIssue(issueId: string): Promise<void> {
  activeIssueId.set(issueId);
  const unreadInbox = teamInbox().find((item) => item.issue_id === issueId && item.unread);
  teamInbox.set(teamInbox().map((item) => (item.issue_id === issueId ? { ...item, unread: false } : item)));
  if (connectionMode() === "demo") {
    void loadIssueP1DetailsAction("demo", null, issueId);
    return;
  }
  const creds = credentials();
  if (!creds) return;
  try {
    const spId = resolveTargetSpaceId();
    if (unreadInbox && spId) {
      void markTeamInboxRead(creds, spId, unreadInbox.id, refreshCurrentCredentials).catch(
        (err) => reportSilentError("team.markInboxRead", err),
      );
    }
    void loadIssueWaveCExtras("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueRunsAction("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueP1DetailsAction("real", creds, issueId, refreshCurrentCredentials);
    void loadIssueP2ExtrasAction("real", creds, issueId, refreshCurrentCredentials);
    const detail = await fetchTeamIssueDetail(creds, issueId, refreshCurrentCredentials);
    // ADR-0030: resolve display names against live space catalog by actor ID
    const sp = detail.space_id || activeSpaceId();
    const enriched: TeamIssueDetail = {
      ...detail,
      assignee_name: resolveActorName(
        sp,
        detail.assignee_type ?? "member",
        detail.assignee_id,
        detail.assignee_name,
      ),
      comments: detail.comments.map((c) => ({
        ...c,
        author_name: resolveActorName(sp, c.author_type, c.author_id, c.author_name),
      })),
    };
    issuesById.set({ ...issuesById(), [issueId]: enriched });
    if (enriched.reactions) {
      issueReactionsByIssue.set({ ...issueReactionsByIssue(), [issueId]: enriched.reactions });
    }
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function postTeamComment(
  markdownText: string,
  opts?: {
    parent_id?: string | null;
    suppress_employee_ids?: string[];
    steer_run_ids?: string[];
    request_id?: string;
  },
): Promise<boolean> {
  const content = markdownText.trim();
  const issue = activeIssue();
  if (!content || !issue) return false;

  if (connectionMode() === "demo") {
    const parentId = opts?.parent_id ?? null;
    const parentComment = parentId ? issue.comments.find((c) => c.id === parentId) : null;
    const threadRootId = parentComment?.thread_root_id ?? parentId ?? null;
    const nextComment: TeamCommentEntry = {
      id: `c-${Date.now()}`,
      issue_id: issue.id,
      author_name: credentials()?.displayName ?? "Allen",
      author_type: "member",
      content,
      parent_id: parentId,
      thread_root_id: threadRootId,
      created_at: currentLocale() === "zh-CN" ? "刚刚" : "just now",
    };
    issuesById.set({
      ...issuesById(),
      [issue.id]: { ...issue, comments: [...issue.comments, nextComment] },
    });
    return true;
  }

  const creds = credentials();
  if (!creds) return false;
  try {
    await postTeamCommentRich(
      creds,
      issue.id,
      {
        content,
        ...(opts?.parent_id ? { parent_id: opts.parent_id } : {}),
        ...(opts?.suppress_employee_ids?.length ? { suppress_employee_ids: opts.suppress_employee_ids } : {}),
        ...(opts?.steer_run_ids?.length ? { steer_run_ids: opts.steer_run_ids } : {}),
        ...(opts?.request_id ? { request_id: opts.request_id } : {}),
      },
      refreshCurrentCredentials,
    );
    await openIssue(issue.id);
    return true;
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function createIssueInActiveSpace(
  title: string,
  priority?: TeamIssueSummary["priority"],
): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  const created = await createIssueAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    title,
    priority,
    refreshToken: refreshCurrentCredentials,
    onDetailCreated: (detail) => {
      issuesById.set({ ...issuesById(), [detail.id]: detail });
      activeIssueId.set(detail.id);
    },
  });
  if (created) {
    teamInbox.set([
      {
        id: `inb-${created.id}`,
        issue_id: created.id,
        title: created.title,
        identifier: created.identifier,
        status_name: created.status_name,
        priority: created.priority,
        unread: false,
        summary: created.title,
        updated_at: created.updated_at,
      },
      ...teamInbox(),
    ]);
  }
}

function applyDetailPatchLocally(
  issue: TeamIssueDetail,
  patch: IssuePatchInput & { status_name?: string; priority?: TeamIssueSummary["priority"] },
): TeamIssueDetail {
  const statusInput = patch.status ?? patch.status_name;
  const statusPatch = statusInput ? resolveIssueStatusFields(statusInput, spaceStatuses()) : null;
  const archivedAt =
    patch.archived === true
      ? new Date().toISOString()
      : patch.archived === false
        ? null
        : issue.archived_at;
  const parentIssueId =
    patch.parent_id !== undefined
      ? patch.parent_id
      : patch.parent_issue_id !== undefined
        ? patch.parent_issue_id
        : issue.parent_issue_id;
  const next: TeamIssueDetail = {
    ...issue,
    ...(statusPatch ?? {}),
    ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.project_id !== undefined ? { project_id: patch.project_id } : {}),
    ...(patch.goal_id !== undefined ? { goal_id: patch.goal_id } : {}),
    ...(patch.start_date !== undefined ? { start_date: patch.start_date } : {}),
    ...(patch.due_date !== undefined ? { due_date: patch.due_date } : {}),
    ...(patch.label_ids !== undefined ? { label_ids: patch.label_ids } : {}),
    ...(patch.archived !== undefined ? { archived_at: archivedAt } : {}),
    ...(parentIssueId !== issue.parent_issue_id ? { parent_issue_id: parentIssueId } : {}),
    revision: typeof patch.revision === "number" ? patch.revision : (issue.revision ?? 1) + 1,
    updated_at: currentLocale() === "zh-CN" ? "刚刚" : "just now",
  };
  issuesById.set({ ...issuesById(), [issue.id]: next });
  const applySummary = (it: TeamIssueSummary): TeamIssueSummary =>
    it.id === issue.id
      ? {
          ...it,
          ...(statusPatch ?? {}),
          ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.project_id !== undefined ? { project_id: patch.project_id ?? undefined } : {}),
          ...(patch.start_date !== undefined ? { start_date: patch.start_date } : {}),
          ...(patch.due_date !== undefined ? { due_date: patch.due_date } : {}),
          ...(patch.archived !== undefined ? { archived_at: archivedAt } : {}),
          ...(parentIssueId !== issue.parent_issue_id ? { parent_issue_id: parentIssueId } : {}),
          updated_at: next.updated_at,
        }
      : it;
  spaceIssues.set(spaceIssues().map(applySummary));
  myIssues.set(myIssues().map(applySummary));
  teamInbox.set(
    teamInbox().map((entry) =>
      entry.issue_id === issue.id
        ? {
            ...entry,
            ...(statusPatch ? { status_name: statusPatch.status_name } : {}),
            ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
            ...(patch.title !== undefined ? { title: patch.title } : {}),
          }
        : entry,
    ),
  );
  return next;
}

export async function patchActiveIssue(
  patch: IssuePatchInput & { status_name?: string; priority?: TeamIssueSummary["priority"] },
): Promise<TeamIssueDetail | null> {
  const issue = activeIssue();
  if (!issue) return null;
  const needsFullPatch =
    patch.description !== undefined ||
    patch.project_id !== undefined ||
    patch.goal_id !== undefined ||
    patch.parent_id !== undefined ||
    patch.parent_issue_id !== undefined ||
    patch.start_date !== undefined ||
    patch.due_date !== undefined ||
    patch.archived !== undefined ||
    patch.expected_revision !== undefined;

  if (needsFullPatch) {
    const creds = credentials();
    if (connectionMode() === "real" && creds) {
      const serverRaw = await patchTeamIssue(creds, issue.id, patch, refreshCurrentCredentials, spaceStatuses());
      const serverRev = typeof serverRaw?.revision === "number" ? serverRaw.revision : undefined;
      return applyDetailPatchLocally(issue, { ...patch, ...(serverRev !== undefined ? { revision: serverRev } : {}) });
    }
    return applyDetailPatchLocally(issue, patch);
  }

  const next = applyDetailPatchLocally(issue, patch);
  await patchIssueAction({
    creds: credentials(),
    mode: connectionMode(),
    issueId: issue.id,
    patch: {
      status: patch.status,
      status_name: patch.status_name,
      priority: patch.priority,
      title: patch.title,
    },
    statuses: spaceStatuses(),
    refreshToken: refreshCurrentCredentials,
    syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
  });
  return next;
}

/**
 * Upstream `RevisionConflict.tsx` `saveTextField`: optimistic concurrency save for issue title/description.
 * Returns `{ issue, conflict: true }` when server value diverged from `base` so UI opens `RevisionConflictCompare`.
 */
export async function saveActiveIssueTextField(
  field: EditableIssueTextField,
  value: string,
  base: string,
  explicitIssueId?: string,
): Promise<{ issue: TeamIssueDetail; conflict: boolean } | null> {
  const issue = explicitIssueId ? issuesById()[explicitIssueId] : activeIssue();
  if (!issue) return null;
  const creds = credentials();
  const isReal = connectionMode() === "real" && Boolean(creds);
  return saveIssueTextField(issue, field, value, base, {
    patch: async (issueId, body) => {
      const target = issuesById()[issueId] ?? issue;
      if (isReal && creds) {
        const raw = await patchTeamIssue(
          creds,
          issueId,
          body as IssuePatchInput,
          refreshCurrentCredentials,
          spaceStatuses(),
        );
        const rev = typeof raw?.revision === "number" ? raw.revision : (target.revision ?? 1) + 1;
        return applyDetailPatchLocally(target, { [field]: value, revision: rev });
      }
      return applyDetailPatchLocally(target, { [field]: value });
    },
    fetchLatest: async (issueId) => {
      if (isReal && creds) {
        const latest = await fetchTeamIssueDetail(creds, issueId, refreshCurrentCredentials);
        issuesById.set({ ...issuesById(), [issueId]: latest });
        return latest;
      }
      return issuesById()[issueId] ?? issue;
    },
  });
}

/** Upstream `IssueActionsMenu.tsx`: DELETE /team/v1/issues/{id} + prune local stores. */
export async function deleteActiveIssueAction(issueId?: string): Promise<boolean> {
  const targetId = issueId || activeIssueId();
  if (!targetId) return false;
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    try {
      await deleteTeamIssue(creds, targetId, refreshCurrentCredentials);
    } catch (err) {
      teamError.set(err instanceof Error ? err.message : String(err));
      return false;
    }
  }
  const nextMap = { ...issuesById() };
  delete nextMap[targetId];
  issuesById.set(nextMap);
  spaceIssues.set(spaceIssues().filter((it) => it.id !== targetId));
  myIssues.set(myIssues().filter((it) => it.id !== targetId));
  teamInbox.set(teamInbox().filter((it) => it.issue_id !== targetId));
  if (activeIssueId() === targetId) {
    activeIssueId.set("");
  }
  return true;
}

export async function toggleAutopilotInSpace(autopilotId: string, enabled: boolean): Promise<void> {
  await toggleAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    autopilotId,
    enabled,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function toggleGoalInSpace(goalId: string, action: "pause" | "resume"): Promise<void> {
  await triggerGoalActionInStore({
    creds: credentials(),
    mode: connectionMode(),
    goalId,
    action,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function startChatWithEmployee(employee: TeamEmployeeDetail): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await selectOrStartEmployeeChat({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    employee,
    refreshToken: refreshCurrentCredentials,
  });
  const cid = activeChatId();
  if (cid) {
    void loadChatP2StateAction(
      connectionMode(),
      credentials(),
      spId,
      cid,
      refreshCurrentCredentials,
    );
  }
  activeTeamNav.set("chat");
}

/** Upstream `ChatPage.tsx:79-82,145`: start a brand new 1:1 thread with a digital employee. */
export async function startFreshChatWithEmployee(
  employee: TeamEmployeeDetail,
  projectId?: string | null,
): Promise<string> {
  const spId = resolveTargetSpaceId();
  if (!spId) return "";
  const created = await selectOrStartEmployeeChat({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    employee,
    refreshToken: refreshCurrentCredentials,
    forceNew: true,
    projectId,
  });
  void loadChatP2StateAction(
    connectionMode(),
    credentials(),
    spId,
    created.id,
    refreshCurrentCredentials,
  );
  activeTeamNav.set("chat");
  return created.id;
}

export async function sendActiveTeamChatMessage(
  chatId: string,
  content: string,
  opts?: { requestId?: string; steer?: boolean },
): Promise<void> {
  const spId = resolveTargetSpaceId();
  const chat = teamChats().find((c) => c.id === chatId);
  await sendChatMessageAction({
    creds: credentials(),
    mode: connectionMode(),
    chatId,
    content,
    refreshToken: refreshCurrentCredentials,
    locale: currentLocale(),
    requestId: opts?.requestId,
    steer: opts?.steer ?? true,
  });
  if (spId && chat?.employee_id) {
    void rememberChatEmployee(spId, chat.employee_id);
  }
}

/** Upstream `chat/model.ts:131-132`: PATCH /team/v1/chats/{id} `{ title }`. */
export async function renameTeamChatInSpace(chatId: string, title: string): Promise<boolean> {
  const clean = title.trim();
  if (!chatId || !clean) return false;
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    try {
      await renameTeamChat(creds, chatId, clean, refreshCurrentCredentials);
    } catch (err) {
      teamError.set(err instanceof Error ? err.message : String(err));
      return false;
    }
  }
  teamChats.update((list) =>
    list.map((c) => (c.id === chatId ? { ...c, title: clean } : c)),
  );
  return true;
}

/** Upstream `chat/model.ts:131-132`: PATCH /team/v1/chats/{id} `{ project_id }`. */
export async function setTeamChatProjectInSpace(
  chatId: string,
  projectId: string | null,
): Promise<boolean> {
  if (!chatId) return false;
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    try {
      await updateTeamChatProject(creds, chatId, projectId, refreshCurrentCredentials);
    } catch (err) {
      teamError.set(err instanceof Error ? err.message : String(err));
      return false;
    }
  }
  teamChats.update((list) =>
    list.map((c) => (c.id === chatId ? { ...c, project_id: projectId } : c)),
  );
  return true;
}

export async function assignActiveIssue(
  assigneeId: string,
  assigneeType: "member" | "employee" | "squad",
  assigneeName: string,
): Promise<void> {
  const issue = activeIssue();
  if (!issue) return;
  const updated = {
    ...issue,
    assignee_id: assigneeId,
    assignee_type: assigneeType,
    assignee_name: assigneeName,
  };
  issuesById.set({ ...issuesById(), [issue.id]: updated });
  spaceIssues.set(
    spaceIssues().map((it) =>
      it.id === issue.id
        ? { ...it, assignee_id: assigneeId, assignee_type: assigneeType, assignee_name: assigneeName }
        : it,
    ),
  );
  if (connectionMode() === "real" && credentials()) {
    await teamRequest(
      credentials()!,
      "PATCH",
      `/team/v1/issues/${encodeURIComponent(issue.id)}`,
      { assignee_id: assigneeId, assignee_type: assigneeType },
      refreshCurrentCredentials,
    ).catch((err) => reportSilentError("team.assignIssue", err));
  }
}

export async function createGoalInSpace(title: string, summary?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createGoalAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    title,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createProjectInSpace(name: string, summary?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createProjectAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    summary,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createAutopilotInSpace(name: string, schedule: string, prompt?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    schedule,
    prompt,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function triggerAutopilotInSpace(autopilotId: string): Promise<void> {
  await runAutopilotAction({
    creds: credentials(),
    mode: connectionMode(),
    autopilotId,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createSquadInSpace(name: string, description?: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createSquadAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    description,
    refreshToken: refreshCurrentCredentials,
  });
}

export async function createSkillInSpace(name: string, description: string, content: string): Promise<void> {
  const spId = resolveTargetSpaceId();
  if (!spId) return;
  await createTeamSkillAction({
    creds: credentials(),
    mode: connectionMode(),
    spaceId: spId,
    name,
    description,
    content,
    refreshToken: refreshCurrentCredentials,
  });
}

export function archiveTeamInbox(inboxId: string): void {
  teamInbox.set(teamInbox().filter((item) => item.id !== inboxId));
  const creds = credentials();
  const spId = resolveTargetSpaceId();
  if (connectionMode() === "real" && creds && spId) {
    void archiveTeamInboxItem(creds, spId, inboxId, refreshCurrentCredentials).catch(
      (err) => reportSilentError("team.archiveInbox", err),
    );
  }
}

export async function switchActiveSpace(spaceId: string): Promise<void> {
  if (!spaceId || activeSpaceId() === spaceId) return;
  activeSpaceId.set(spaceId);
  spaceDetailSnapshot.set(null);
  resetSpaceNotificationPrefsLoadState();
  archivedInboxItems.set([]);
  archivedInboxCursor.set(null);
  snoozedInboxItems.set([]);
  const creds = credentials();
  const targetSpace = spaces().find((s) => s.id === spaceId);
  if (targetSpace?.role === "guest") {
    teamInbox.set([]);
    activeIssueId.set("");
    issuesById.set({});
    resetTeamDomainState();
    resetTeamSpaceSettingsState();
    void manageSquadSkillTemplateSpaceP2Action(
      connectionMode(),
      creds,
      { kind: "guest-portal-load", spaceId },
      refreshCurrentCredentials,
    ).catch((err) => reportSilentError("team.switchGuestPortal", err));
    return;
  }
  if (connectionMode() === "real" && creds) {
    const [, inbox] = await Promise.all([
      loadSpaceDictionary(creds, spaceId).catch((err) => reportSilentError("team.switchCatalog", err)),
      fetchTeamInbox(creds, spaceId, refreshCurrentCredentials).catch(() => []),
      manageInboxP2Action("real", creds, { kind: "refresh-summary" }, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchUnreadSummary", err),
      ),
      loadRealTeamDomain(creds, spaceId, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchDomain", err),
      ),
      loadRealTeamSpaceSettings(creds, spaceId, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchSpaceSettings", err),
      ),
      loadSavedViewsAction("real", creds, spaceId, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchSavedViews", err),
      ),
      loadSpaceSettingsP1Action("real", creds, spaceId, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchSpaceSettingsP1", err),
      ),
      loadSpaceUsageOverviewAction("real", creds, spaceId, 30, refreshCurrentCredentials).catch((err) =>
        reportSilentError("team.switchUsageOverview", err),
      ),
    ]);
    teamInbox.set(inbox);
    seedSeenTeamInboxItems(spaceId, inbox);
    activeIssueId.set("");
    issuesById.set({});
    if (inbox[0]) {
      await openIssue(inbox[0].issue_id);
    }
  }
}

export async function createNewTeamSpace(input: {
  name: string;
  slug?: string;
  issue_prefix?: string;
  description?: string;
}): Promise<{ ok: true; space: TeamSpaceItem } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "空间名称不能为空" };
  const slug = input.slug?.trim() ? deriveSpaceSlug(input.slug) : deriveSpaceSlug(name);
  const issue_prefix = normalizeSpacePrefix(input.issue_prefix ?? "", slug);
  const description = input.description?.trim() ?? "";

  const creds = credentials();
  const created =
    connectionMode() === "real" && creds
      ? await createTeamSpace(
          creds,
          { name, slug, issue_prefix, description },
          refreshCurrentCredentials,
        )
      : {
          id: `space-${slug}-${Date.now().toString(36)}`,
          name,
          slug,
          role: "owner",
          issue_prefix,
          description,
          pinned: false,
        };
  spaces.update((list) => [created, ...list.filter((s) => s.id !== created.id)]);
  await switchActiveSpace(created.id);
  return { ok: true, space: created };
}

export async function saveActiveSpaceGeneral(patch: {
  icon?: string;
  name?: string;
  description?: string;
  context?: string;
  issue_prefix?: string;
  settings?: Record<string, unknown>;
}): Promise<boolean> {
  const sp = activeSpace();
  if (!sp) return false;
  const nextName = patch.name !== undefined ? patch.name.trim() : sp.name;
  if (!nextName) return false;
  const wirePatch: typeof patch = {};
  if (patch.icon !== undefined) wirePatch.icon = patch.icon;
  if (patch.name !== undefined) wirePatch.name = nextName;
  if (patch.description !== undefined) wirePatch.description = patch.description.trim();
  if (patch.context !== undefined) wirePatch.context = patch.context;
  if (patch.issue_prefix !== undefined) wirePatch.issue_prefix = normalizeSpacePrefix(patch.issue_prefix, sp.slug);
  if (patch.settings !== undefined) wirePatch.settings = patch.settings;
  const creds = credentials();
  const mergeSpace = (s: TeamSpaceItem): TeamSpaceItem => ({
    ...s,
    ...wirePatch,
    ...(wirePatch.settings ? { settings: { ...(s.settings ?? {}), ...wirePatch.settings } } : {}),
  });
  if (connectionMode() === "real" && creds) {
    await updateTeamSpace(creds, sp.id, wirePatch, refreshCurrentCredentials);
  }
  spaces.update((list) => list.map((s) => (s.id === sp.id ? mergeSpace(s) : s)));
  const snap = spaceDetailSnapshot();
  if (snap && snap.id === sp.id) spaceDetailSnapshot.set(mergeSpace(snap));
  return true;
}

export async function deleteActiveSpaceAction(): Promise<boolean> {
  const sp = activeSpace();
  if (!sp || sp.role !== "owner") return false;
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    const { deleteTeamSpace } = await import("../../transport/team/spaceSettingsGuestApi");
    await deleteTeamSpace(creds, sp.id, refreshCurrentCredentials);
  }
  const remaining = spaces().filter((s) => s.id !== sp.id);
  spaces.set(remaining);
  if (remaining[0]) await switchActiveSpace(remaining[0].id);
  else activeSpaceId.set("");
  return true;
}

export async function togglePinSpaceById(spaceId: string): Promise<boolean> {
  const sp = spaces().find((s) => s.id === spaceId);
  if (!sp) return false;
  const desired = !Boolean(sp.pinned);
  const creds = credentials();
  let nextPinned = desired;
  if (connectionMode() === "real" && creds) {
    const res = await pinTeamSpace(creds, sp.id, desired, refreshCurrentCredentials);
    nextPinned = res.pinned;
  }
  spaces.update((list) => {
    const updated = list.map((s) => (s.id === sp.id ? { ...s, pinned: nextPinned } : s));
    return updated.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  });
  return nextPinned;
}

export async function togglePinActiveSpace(): Promise<boolean> {
  const sp = activeSpace();
  if (!sp) return false;
  return togglePinSpaceById(sp.id);
}

export async function generateActiveSpaceInviteLink(
  role: "member" | "admin" = "member",
  expiresInHours: number | null = 168,
): Promise<string> {
  const sp = activeSpace();
  if (!sp) return "";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    const res = await createSpaceShareLink(creds, sp.id, role, expiresInHours, refreshCurrentCredentials);
    spaceInviteUrl.set(res.url);
    return res.url;
  }
  const url = `https://demo.local/team/join/${sp.slug}-${Date.now().toString(36).slice(-4)}`;
  spaceInviteUrl.set(url);
  return url;
}

export async function createEmployeeInSpace(input: {
  name: string;
  engine: AgentEngine;
  model: string;
  description?: string;
  instructions?: string;
  access?: "private" | "space" | "members";
  max_concurrent?: number;
}): Promise<{ ok: true; employee: TeamEmployeeDetail } | { ok: false; error: string }> {
  const validation = validateEmployeeCreateInput(input);
  if (!validation.ok) return validation;
  const spId = resolveTargetSpaceId();
  if (!spId) return { ok: false, error: "No active space selected" };
  const creds = credentials();
  const nowIso = new Date().toISOString();
  const created =
    connectionMode() === "real" && creds
      ? await createSpaceEmployee(creds, spId, input, refreshCurrentCredentials)
      : {
          id: `emp-${Date.now().toString(36)}`,
          name: deriveSpaceSlug(input.name),
          display_name: input.name.trim(),
          engine: input.engine,
          model: input.model.trim(),
          role: input.description?.trim() || "数字员工",
          status: "online" as const,
          number: spaceEmployees().length + 1,
          owner_id: creds?.userId ?? "usr-demo-1",
          owner_name: creds?.displayName ?? "Allen (Local Demo)",
          is_owner: true,
          can_manage: true,
          can_invoke: true,
          is_space_admin: true,
          description: input.description?.trim() ?? "",
          instructions: input.instructions?.trim() ?? "",
          effort: "medium",
          access: input.access ?? "space",
          max_concurrent: input.max_concurrent ?? 6,
          memory_enabled: true,
          ssh_enabled: true,
          docs_enabled: true,
          host_enabled: false,
          allow_manage_employees: false,
          starters: [],
          archived_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
  spaceEmployees.update((list) => [created, ...list]);
  return { ok: true, employee: created };
}

/** Upstream `EmployeeTabs.tsx`: PATCH /team/v1/employees/{id} for general/instructions/access/tools/starters. */
export async function patchEmployeeInSpace(
  employeeId: string,
  patch: TeamEmployeePatchInput,
): Promise<{ ok: true; employee: TeamEmployeeDetail } | { ok: false; error: string }> {
  const existing = spaceEmployees().find((e) => e.id === employeeId);
  if (!existing) return { ok: false, error: "Employee not found" };
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    try {
      const updated = await patchTeamEmployee(creds, employeeId, patch, refreshCurrentCredentials);
      const merged: TeamEmployeeDetail = { ...existing, ...updated };
      spaceEmployees.update((list) => list.map((e) => (e.id === employeeId ? merged : e)));
      return { ok: true, employee: merged };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      teamError.set(msg);
      return { ok: false, error: msg };
    }
  }
  const merged: TeamEmployeeDetail = {
    ...existing,
    ...(patch.name !== undefined ? { display_name: patch.name.trim(), name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim(), role: patch.description.trim() || existing.role } : {}),
    ...(patch.instructions !== undefined ? { instructions: patch.instructions.trim() } : {}),
    ...(patch.engine !== undefined ? { engine: patch.engine } : {}),
    ...(patch.model !== undefined ? { model: patch.model.trim() } : {}),
    ...(patch.effort !== undefined ? { effort: patch.effort } : {}),
    ...(patch.access !== undefined
      ? { access: patch.access, access_members: patch.access === "members" ? (patch.access_members ?? existing.access_members ?? []) : [] }
      : {}),
    ...(patch.max_concurrent !== undefined ? { max_concurrent: patch.max_concurrent } : {}),
    ...(patch.memory_enabled !== undefined ? { memory_enabled: patch.memory_enabled } : {}),
    ...(patch.ssh_enabled !== undefined ? { ssh_enabled: patch.ssh_enabled } : {}),
    ...(patch.docs_enabled !== undefined ? { docs_enabled: patch.docs_enabled } : {}),
    ...(patch.host_enabled !== undefined ? { host_enabled: patch.host_enabled } : {}),
    ...(patch.allow_manage_employees !== undefined ? { allow_manage_employees: patch.allow_manage_employees } : {}),
    ...(patch.starters !== undefined ? { starters: patch.starters } : {}),
    updated_at: new Date().toISOString(),
  };
  spaceEmployees.update((list) => list.map((e) => (e.id === employeeId ? merged : e)));
  return { ok: true, employee: merged };
}

export async function archiveEmployeeInSpace(employeeId: string): Promise<void> {
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await archiveEmployee(creds, employeeId, refreshCurrentCredentials);
  }
  spaceEmployees.update((list) =>
    list.map((e) =>
      e.id === employeeId ? { ...e, status: "archived", archived_at: new Date().toISOString() } : e,
    ),
  );
}

export async function restoreEmployeeInSpace(employeeId: string): Promise<void> {
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await restoreEmployee(creds, employeeId, refreshCurrentCredentials);
  }
  spaceEmployees.update((list) =>
    list.map((e) => (e.id === employeeId ? { ...e, status: "online", archived_at: null } : e)),
  );
}

export async function copyEmployeeInSpace(employeeId: string, targetSpaceId?: string): Promise<void> {
  const target = targetSpaceId || resolveTargetSpaceId();
  if (!target) return;
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await copyEmployee(creds, employeeId, target, refreshCurrentCredentials);
  }
  const src = spaceEmployees().find((e) => e.id === employeeId);
  if (src && target === activeSpaceId()) {
    const clone: TeamEmployeeDetail = {
      ...src,
      id: `emp-${Date.now().toString(36)}`,
      display_name: `${src.display_name} (Copy)`,
      name: `${src.name}-copy`,
      status: "online",
      archived_at: null,
      created_at: new Date().toISOString(),
    };
    spaceEmployees.update((list) => [clone, ...list]);
  }
}
