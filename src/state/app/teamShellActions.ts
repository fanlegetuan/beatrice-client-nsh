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
  patchIssueAction,
  resetTeamDomainState,
  runAutopilotAction,
  selectOrStartEmployeeChat,
  sendChatMessageAction,
  spaceEmployees,
  spaceIssues,
  toggleAutopilotAction,
  triggerGoalActionInStore,
} from "../teamStore";
import { loadIssueP1DetailsAction, loadSavedViewsAction, loadSpaceSettingsP1Action, loadSpaceUsageOverviewAction } from "../teamP1Store";
import { issueReactionsByIssue, loadChatP2StateAction, loadIssueP2ExtrasAction, manageSquadSkillTemplateSpaceP2Action } from "../teamP2Store";
import { reportSilentError } from "../diagnosticsStore";
import {
  archiveEmployee,
  archiveTeamInboxItem,
  copyEmployee,
  createSpaceEmployee,
  createSpaceShareLink,
  createTeamSpace,
  fetchTeamInbox,
  fetchTeamIssueDetail,
  markTeamInboxRead,
  pinTeamSpace,
  restoreEmployee,
  teamRequest,
  updateTeamSpace,
} from "../../transport/teamClient";
import {
  deriveSpaceSlug,
  loadRealTeamSpaceSettings,
  normalizeSpacePrefix,
  resetTeamSpaceSettingsState,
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

export async function postTeamComment(markdownText: string): Promise<void> {
  const content = markdownText.trim();
  const issue = activeIssue();
  if (!content || !issue) return;

  if (connectionMode() === "demo") {
    const nextComment: TeamCommentEntry = {
      id: `c-${Date.now()}`,
      issue_id: issue.id,
      author_name: credentials()?.displayName ?? "Allen",
      author_type: "member",
      content,
      created_at: currentLocale() === "zh-CN" ? "刚刚" : "just now",
    };
    issuesById.set({
      ...issuesById(),
      [issue.id]: { ...issue, comments: [...issue.comments, nextComment] },
    });
    return;
  }

  const creds = credentials();
  if (!creds) return;
  try {
    await teamRequest(
      creds,
      "POST",
      `/team/v1/issues/${encodeURIComponent(issue.id)}/comments`,
      { content },
      refreshCurrentCredentials,
    );
    await openIssue(issue.id);
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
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

export async function patchActiveIssue(
  patch: { status_name?: string; priority?: TeamIssueSummary["priority"] },
): Promise<void> {
  const issue = activeIssue();
  if (!issue) return;
  issuesById.set({ ...issuesById(), [issue.id]: { ...issue, ...patch } });
  await patchIssueAction({
    creds: credentials(),
    mode: connectionMode(),
    issueId: issue.id,
    patch,
    statuses: spaceStatuses(),
    refreshToken: refreshCurrentCredentials,
    syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
  });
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

export async function sendActiveTeamChatMessage(chatId: string, content: string): Promise<void> {
  await sendChatMessageAction({
    creds: credentials(),
    mode: connectionMode(),
    chatId,
    content,
    refreshToken: refreshCurrentCredentials,
  });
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
  name: string;
  description?: string;
  issue_prefix?: string;
}): Promise<boolean> {
  const sp = activeSpace();
  const name = patch.name.trim();
  if (!sp || !name) return false;
  const issue_prefix = normalizeSpacePrefix(patch.issue_prefix ?? sp.issue_prefix, sp.slug);
  const description = patch.description?.trim() ?? "";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await updateTeamSpace(
      creds,
      sp.id,
      { name, description, issue_prefix },
      refreshCurrentCredentials,
    );
  }
  spaces.update((list) =>
    list.map((s) => (s.id === sp.id ? { ...s, name, description, issue_prefix } : s)),
  );
  return true;
}

export async function togglePinActiveSpace(): Promise<boolean> {
  const sp = activeSpace();
  if (!sp) return false;
  const nextPinned = !Boolean(sp.pinned);
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    await pinTeamSpace(creds, sp.id, nextPinned, refreshCurrentCredentials);
  }
  spaces.update((list) => {
    const updated = list.map((s) => (s.id === sp.id ? { ...s, pinned: nextPinned } : s));
    return updated.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  });
  return nextPinned;
}

export async function generateActiveSpaceInviteLink(): Promise<string> {
  const sp = activeSpace();
  if (!sp) return "";
  const creds = credentials();
  if (connectionMode() === "real" && creds) {
    const res = await createSpaceShareLink(creds, sp.id, "member", 168, refreshCurrentCredentials);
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
}): Promise<{ ok: true; employee: TeamEmployeeDetail } | { ok: false; error: string }> {
  const validation = validateEmployeeCreateInput(input);
  if (!validation.ok) return validation;
  const spId = resolveTargetSpaceId();
  if (!spId) return { ok: false, error: "No active space selected" };
  const creds = credentials();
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
          description: input.description?.trim() ?? "",
          instructions: input.instructions?.trim() ?? "",
          effort: "medium",
          access: input.access ?? "space",
          archived_at: null,
        };
  spaceEmployees.update((list) => [created, ...list]);
  return { ok: true, employee: created };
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
    };
    spaceEmployees.update((list) => [clone, ...list]);
  }
}
