import { signal } from "nsh";
import { tr } from "../i18n";
import { spaceAutopilots, spaceEmployees, spaceSkills, spaceSquads } from "./teamStore";
import { spaceLabels, spaceQuickActions, spaceWorkflows } from "./teamSpaceSettingsStore";
import { savedIssueViews } from "./teamP1Store";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  addTeamSkillLabel,
  archiveTeamProject,
  assignProjectWorkflow,
  browseProjectSshDirectories,
  cancelChatQueued,
  cancelChatWakeup,
  cancelEmployeeDraftTurn,
  cancelEmployeeTasks,
  createSubIssueFromComment,
  deleteChatDraftRestore,
  deleteEmployeeDraftSession,
  deleteTeamAttachment,
  deleteTeamComment,
  deleteTeamEmployee,
  deleteTeamProject,
  deleteTeamSkill,
  deleteTeamSquad,
  dismissChatMessageFailure,
  ensureBeatriceEmployee,
  fetchArchivedInboxPage,
  fetchAutopilotRunDetail,
  fetchBlobMetadata,
  fetchBlobThumbnailBytes,
  fetchChatDraftRestores,
  fetchChatInteractions,
  fetchChatPending,
  fetchChatUnreadSummary,
  fetchChatWakeups,
  fetchCommentSubIssuePreview,
  fetchEmployeeDetailById,
  fetchEmployeeDiskUsage,
  fetchEmployeeDraftSession,
  fetchEmployeeRevisions,
  fetchEmployeeUsage,
  fetchFeedbackUpdates,
  fetchGoalDetailById,
  fetchGoalMergeProtection,
  fetchGuestSpaceSnapshot,
  fetchInboxUnreadSummary,
  fetchIssueChildDoneWakeup,
  fetchIssueChildren,
  fetchIssueInboxSnooze,
  fetchIssuePullRequestDiff,
  fetchMyServerLocalSkills,
  fetchMyServerProfile,
  fetchOwnerPrivateProjects,
  fetchPinnedChatEmployees,
  fetchProjectDetailById,
  fetchProjectResourceFileContent,
  fetchProjectResourceGitSizes,
  fetchProjectSubscription,
  fetchRunDetail,
  fetchRunMessages,
  fetchRunsBatch,
  fetchSkillArchiveFromUrl,
  fetchSpaceGuestProjectsCatalog,
  fetchSpaceIssueFacets,
  fetchSpacePendingChats,
  fetchSpaceProjectPreferences,
  fetchSpaceRuns,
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
  markAllSpaceChatsRead,
  markFeedbackUpdatesRead,
  markInboxUnread,
  markIssueInboxRead,
  markIssueUnreadRead,
  patchTeamGoal,
  patchTeamProject,
  patchTeamSquad,
  pinChatEmployee,
  pollChatCommand,
  previewCommentTriggers,
  previewIssueWorkflowHandoff,
  previewSpaceIssueTriggers,
  previewWorkflowBrief,
  prioritizeChatQueued,
  publishSpaceTemplate,
  publishTemplateNewVersion,
  quickCreateSpaceIssue,
  refreshTeamSkillFromSource,
  regenerateChatQuickActions,
  removeTeamSkillLabel,
  reorderSpacePins,
  requestChatFileAccess,
  retryChatWakeup,
  retryRunSourceContext,
  revokeSpaceShareLink,
  rotateVcsConnectionWebhook,
  saveEmployeeDraftSession,
  saveSpaceProjectPreferences,
  saveWorkflowColumnHandoff,
  sendEmployeeDraftTurn,
  setIssueInboxSnooze,
  setProjectSubscription,
  extractChatForkAnchors,
  fetchChatConversationEvents,
  isForkableChatAnchor,
  submitChatCommand,
  toggleIssueReaction,
  transferEmployeeOwnership,
  unarchiveInboxItem,
  undoUnsubscribeArchiveInboxItem,
  unpinChatEmployee,
  unsubscribeArchiveInboxItem,
  updateIssueChildDoneWakeup,
  updateMyServerProfile,
  updateTeamComment,
  updateTeamSkill,
  uploadProjectResourceFileContent,
  withdrawPublishedTemplate,
  type ChatDraftRestoreItem,
  type ChatInteractionItem,
  type ChatPendingRun,
  type ChatWakeupItem,
  type EmployeeDraftSessionSummary,
  type FeedbackUpdateEvent,
  type GoalMergeProtectionEntry,
  type IssueChildDoneState,
  type IssuePullRequestDiff,
  type MyServerLocalSkill,
  type ServerProfileInfo,
  type SquadMemberStatusEntry,
  type TeamChatForkAnchor,
  type TeamRunMessageEntry,
  type WorkflowHandoffPreview,
} from "../transport/teamP2Client";
import type { AwbSessionCredentials, ConnectionMode } from "../transport/types";

// ---------------------------------------------------------------------------
// Signals — Chat 1:1 Depth
// ---------------------------------------------------------------------------

export const chatUnreadBySpace = signal<Record<string, number>>({});
export const pinnedChatEmployeeIds = signal<string[]>([]);
export const spacePendingChats = signal<Array<{ run_id: string; status: string; chat_id: string; awaiting: boolean }>>([]);
export const activeChatPending = signal<ChatPendingRun | null>({
  run_id: null,
  status: null,
  queued: [],
});
export const activeChatWakeups = signal<ChatWakeupItem[]>([]);
export const activeChatInteractions = signal<{
  interactions: ChatInteractionItem[];
  generation: string;
  revision: number;
}>({ interactions: [], generation: "", revision: 0 });
export const activeChatDraftRestores = signal<ChatDraftRestoreItem[]>([]);
export const activeChatForkAnchors = signal<TeamChatForkAnchor[]>([]);
export const activeChatEventsRevision = signal<number>(0);

// ---------------------------------------------------------------------------
// Signals — Issues, Comments, Inbox, Runs, Blobs & Feedback
// ---------------------------------------------------------------------------

export const issueReactionsByIssue = signal<Record<string, Record<string, number>>>({});
export const issueSnoozeByIssue = signal<Record<string, { eligible: boolean; until: string | null }>>({});
export const activePrDiffPreview = signal<{ prId: string; diff: IssuePullRequestDiff } | null>(null);
export const issueChildDoneByIssue = signal<Record<string, IssueChildDoneState>>({});
export const issueChildrenGroups = signal<Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }>>([]);
export const activeHandoffPreview = signal<WorkflowHandoffPreview | null>(null);
export const lastTriggerPreviewHint = signal<string>("");
export const inboxUnreadBySpace = signal<Record<string, number>>({});
export const archivedInboxItems = signal<Array<Record<string, unknown>>>([]);
export const archivedInboxCursor = signal<string | null>(null);
export const activeRunTranscript = signal<{
  runId: string;
  detail?: Record<string, unknown>;
  messages: TeamRunMessageEntry[];
} | null>(null);
export const spaceRunsFeed = signal<Array<Record<string, unknown>>>([]);
export const spaceRunUsageById = signal<Record<string, Record<string, unknown>>>({});
export const activeBlobPreviewMeta = signal<{
  blob_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  hasThumbnail: boolean;
} | null>(null);
export const feedbackUpdatesList = signal<FeedbackUpdateEvent[]>([]);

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
export const spaceShareLinks = signal<Array<{ id: string; code: string; role: string; created_at?: string; expires_at?: string | null }>>([]);

export function resetTeamP2State(): void {
  chatUnreadBySpace.set({});
  pinnedChatEmployeeIds.set([]);
  spacePendingChats.set([]);
  activeChatPending.set({ run_id: null, status: null, queued: [] });
  activeChatWakeups.set([]);
  activeChatInteractions.set({ interactions: [], generation: "", revision: 0 });
  activeChatDraftRestores.set([]);
  activeChatForkAnchors.set([]);
  activeChatEventsRevision.set(0);
  issueReactionsByIssue.set({});
  issueSnoozeByIssue.set({});
  activePrDiffPreview.set(null);
  issueChildDoneByIssue.set({});
  issueChildrenGroups.set([]);
  activeHandoffPreview.set(null);
  lastTriggerPreviewHint.set("");
  inboxUnreadBySpace.set({});
  archivedInboxItems.set([]);
  archivedInboxCursor.set(null);
  activeRunTranscript.set(null);
  spaceRunsFeed.set([]);
  spaceRunUsageById.set({});
  activeBlobPreviewMeta.set(null);
  feedbackUpdatesList.set([]);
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
}

export function seedDemoTeamP2State(): void {
  resetTeamP2State();
  chatUnreadBySpace.set({ "space-eng": 2 });
  pinnedChatEmployeeIds.set(["emp-amadeus"]);
  activeChatForkAnchors.set([
    {
      kind: "assistant",
      runId: "run-demo-1",
      seq: 4,
      generation: "gen-demo-1",
      engine: "claude",
      sessionId: "sdk-sess-demo-1",
      userUuid: "u-uuid-demo-1",
      assistantUuid: "a-uuid-demo-1",
      turnId: "u-uuid-demo-1",
      threadStart: false,
    },
  ]);
  activeChatEventsRevision.set(2);
  activeChatWakeups.set([
    {
      id: "cw-demo-1",
      title: "Check nightly parity build status",
      kind: "time",
      status: "active",
      source_message_id: null,
      last_run_id: null,
      last_run_status: null,
      next_eval_at: "2026-12-13T09:00:00Z",
      expires_at: "2026-12-20T09:00:00Z",
      end_reason: null,
    },
  ]);
  issueReactionsByIssue.set({
    "iss-101": { "👍": 2, "🚀": 1 },
  });
  inboxUnreadBySpace.set({ "space-eng": 3 });
  feedbackUpdatesList.set([
    { id: "fb-1", number: 42, kind: "reply", noteId: 101, occurredAt: "2026-12-12T03:00:00Z" },
  ]);
  myServerLocalSkills.set([
    { name: "parity-migration", description: "Dual-repo wire audit helper", provider: "claude-code", path: "/demo/skills/parity-migration", disabled: false },
  ]);
  serverProfile.set({ display_name: "Demo Operator", avatar: "", avatar_missing: false });
  spaceShareLinks.set([
    { id: "sl-demo-1", code: "demo-invite-2026", role: "member", created_at: "2026-12-10T00:00:00Z", expires_at: null },
  ]);
}

// ---------------------------------------------------------------------------
// Actions — Chat 1:1 Depth
// ---------------------------------------------------------------------------

export async function loadChatP2StateAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [unread, pinned, spPending, pending, wakeups, interactions, restores, rawEventsPage] = await Promise.all([
    fetchChatUnreadSummary(creds, refreshToken).catch(() => ({})),
    fetchPinnedChatEmployees(creds, spaceId, refreshToken).catch(() => []),
    fetchSpacePendingChats(creds, spaceId, refreshToken).catch(() => []),
    fetchChatPending(creds, chatId, refreshToken).catch(() => ({ run_id: null, status: null, queued: [] })),
    fetchChatWakeups(creds, chatId, refreshToken).catch(() => []),
    fetchChatInteractions(creds, chatId, refreshToken).catch(() => ({ interactions: [], generation: "", revision: 0 })),
    fetchChatDraftRestores(creds, chatId, refreshToken).catch(() => []),
    fetchChatConversationEvents(creds, chatId, 0, refreshToken).catch(() => null),
  ]);
  chatUnreadBySpace.set(unread);
  pinnedChatEmployeeIds.set(pinned.map((p) => p.employee_id));
  spacePendingChats.set(spPending);
  activeChatPending.set(pending);
  activeChatWakeups.set(wakeups);
  activeChatInteractions.set(interactions);
  activeChatDraftRestores.set(restores);
  if (rawEventsPage) {
    const extracted = extractChatForkAnchors(rawEventsPage);
    activeChatForkAnchors.set(extracted.anchors);
    activeChatEventsRevision.set(extracted.revision);
  } else {
    activeChatForkAnchors.set([]);
    activeChatEventsRevision.set(interactions.revision ?? 0);
  }
}

/** Resolves the latest fork-eligible engine anchor for a Team 1:1 chat (fetching raw events on demand in Real mode). */
export async function resolveChatForkAnchorAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  preferredRunId?: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ revision: number; anchor: TeamChatForkAnchor } | null> {
  let anchors = activeChatForkAnchors();
  let revision = activeChatEventsRevision() || activeChatInteractions().revision;

  if (mode === "real" && creds) {
    const hasMatch =
      anchors.length > 0 &&
      (!preferredRunId || anchors.some((a) => a.runId === preferredRunId && isForkableChatAnchor(a)));
    if (!hasMatch) {
      const page = await fetchChatConversationEvents(creds, chatId, 0, refreshToken).catch(() => null);
      if (page) {
        const extracted = extractChatForkAnchors(page);
        anchors = extracted.anchors;
        revision = extracted.revision;
        activeChatForkAnchors.set(anchors);
        activeChatEventsRevision.set(revision);
      }
    }
  }

  const forkable = anchors.filter((a) => isForkableChatAnchor(a));
  const preferred = preferredRunId
    ? [...forkable].reverse().find((a) => a.runId === preferredRunId && a.kind === "assistant") ??
      [...forkable].reverse().find((a) => a.runId === preferredRunId)
    : undefined;
  const chosen =
    preferred ??
    [...forkable].reverse().find((a) => a.kind === "assistant") ??
    forkable[forkable.length - 1];
  if (!chosen) return null;
  return { revision, anchor: chosen };
}

export async function markAllSpaceChatsReadAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await markAllSpaceChatsRead(creds, spaceId, refreshToken);
  }
  chatUnreadBySpace.set({ ...chatUnreadBySpace(), [spaceId]: 0 });
}

export async function togglePinChatEmployeeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const isPinned = pinnedChatEmployeeIds().includes(employeeId);
  if (mode === "real" && creds) {
    if (isPinned) await unpinChatEmployee(creds, spaceId, employeeId, refreshToken);
    else await pinChatEmployee(creds, spaceId, employeeId, refreshToken);
  }
  pinnedChatEmployeeIds.set(
    isPinned
      ? pinnedChatEmployeeIds().filter((id) => id !== employeeId)
      : [...pinnedChatEmployeeIds(), employeeId],
  );
}

export async function manageChatQueueAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  op: { kind: "cancel"; runId?: string } | { kind: "prioritize"; runId: string } | { kind: "dismiss-failure"; messageId: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    if (op.kind === "cancel") await cancelChatQueued(creds, chatId, op.runId, refreshToken);
    else if (op.kind === "prioritize") await prioritizeChatQueued(creds, chatId, op.runId, refreshToken);
    else await dismissChatMessageFailure(creds, chatId, op.messageId, refreshToken);
  }
  const cur = activeChatPending();
  if (cur && op.kind === "cancel") {
    activeChatPending.set({
      ...cur,
      queued: op.runId ? cur.queued.filter((q) => q.run_id !== op.runId) : [],
    });
  }
}

export async function mutateChatWakeupAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  wakeupId: string,
  action: "cancel" | "retry",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const updated =
      action === "cancel"
        ? await cancelChatWakeup(creds, chatId, wakeupId, refreshToken)
        : await retryChatWakeup(creds, chatId, wakeupId, refreshToken);
    activeChatWakeups.set(activeChatWakeups().map((w) => (w.id === wakeupId ? updated : w)));
    return;
  }
  activeChatWakeups.set(
    activeChatWakeups().map((w) =>
      w.id === wakeupId ? { ...w, status: action === "cancel" ? "cancelled" : "active" } : w,
    ),
  );
}

export async function runChatCommandAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  body: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<{ status: string; targetChatId?: string }> {
  if (mode === "demo" || !creds) {
    return { status: "completed" };
  }
  const submitted = await submitChatCommand(creds, chatId, body, refreshToken);
  if (submitted.status === "pending" || submitted.status === "running") {
    const polled = await pollChatCommand(creds, chatId, submitted.command_id, refreshToken).catch(() => submitted);
    return { status: polled.status, targetChatId: polled.result?.target_chat_id };
  }
  return { status: submitted.status, targetChatId: submitted.result?.target_chat_id };
}

export async function regenerateChatQuickActionsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  messageId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await regenerateChatQuickActions(creds, chatId, messageId, refreshToken);
  }
}

export async function requestChatFileTicketAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  filePath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; url: string }> {
  if (mode === "demo" || !creds) {
    return { path: filePath, url: `https://node.demo.local/fs/download?path=${encodeURIComponent(filePath)}` };
  }
  const ticket = await requestChatFileAccess(creds, chatId, filePath, refreshToken);
  return { path: ticket.path, url: `${ticket.node.url}/fs/download?path=${encodeURIComponent(ticket.path)}` };
}

export async function dismissChatDraftRestoreAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  chatId: string,
  restoreId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteChatDraftRestore(creds, chatId, restoreId, refreshToken);
  }
  activeChatDraftRestores.set(activeChatDraftRestores().filter((r) => r.id !== restoreId));
}

// ---------------------------------------------------------------------------
// Actions — Issues, Comments, Inbox, Runs, Blobs & Feedback
// ---------------------------------------------------------------------------

export async function mutateCommentP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "edit"; commentId: string; content: string; expectedRevision: number }
    | { kind: "delete"; commentId: string }
    | { kind: "convert-sub-issue"; commentId: string; title: string; parentId: string | null },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  if (mode === "demo" || !creds) {
    return op.kind === "convert-sub-issue"
      ? `Created sub-issue "${op.title}" from comment`
      : `Comment ${op.kind}d`;
  }
  if (op.kind === "edit") {
    await updateTeamComment(creds, op.commentId, { content: op.content, expected_revision: op.expectedRevision }, refreshToken);
    return "Comment updated";
  }
  if (op.kind === "delete") {
    await deleteTeamComment(creds, op.commentId, refreshToken);
    return "Comment deleted";
  }
  const preview = await fetchCommentSubIssuePreview(creds, op.commentId, refreshToken);
  await createSubIssueFromComment(
    creds,
    op.commentId,
    {
      mode: "manual",
      capture_token: preview.capture_token,
      issue: {
        title: op.title,
        description: "",
        status: "todo",
        priority: "medium",
        assignee_type: null,
        assignee_id: null,
        project_id: null,
        parent_id: op.parentId,
        stage: null,
        start_date: null,
        due_date: null,
        label_ids: [],
        attachment_ids: [],
        inline_attachment_ids: [],
      },
    },
    refreshToken,
  );
  return `Created sub-issue "${op.title}"`;
}

export async function loadIssueP2ExtrasAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    issueChildDoneByIssue.set({
      ...issueChildDoneByIssue(),
      [issueId]: {
        id: "cd-demo",
        revision: 1,
        enabled: true,
        space_enabled: true,
        instruction: "Summarize all child issue results and review diffs.",
        default_instruction: "Notify parent issue when all child issues complete.",
        customized: true,
        paused_reason: null,
        blocked: "",
        issue_closed: false,
      },
    });
    return;
  }
  const [children, snooze, childDone] = await Promise.all([
    fetchIssueChildren(creds, issueId, refreshToken).catch(() => ({ issues: [], groups: [] })),
    fetchIssueInboxSnooze(creds, issueId, refreshToken).catch(() => ({ eligible: false, until: null })),
    fetchIssueChildDoneWakeup(creds, issueId, refreshToken).catch(() => null),
  ]);
  issueChildrenGroups.set(children.groups);
  issueSnoozeByIssue.set({ ...issueSnoozeByIssue(), [issueId]: snooze });
  if (childDone) {
    issueChildDoneByIssue.set({ ...issueChildDoneByIssue(), [issueId]: childDone });
  }
  void markIssueInboxRead(creds, issueId, refreshToken).catch(() => undefined);
  void markIssueUnreadRead(creds, issueId, refreshToken).catch(() => undefined);
}

export async function toggleIssueReactionAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  emoji: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const map = issueReactionsByIssue()[issueId] ?? {};
  const active = (map[emoji] ?? 0) > 0;
  if (mode === "real" && creds) {
    await toggleIssueReaction(creds, issueId, emoji, active, refreshToken);
  }
  const nextCount = active ? Math.max(0, (map[emoji] ?? 1) - 1) : (map[emoji] ?? 0) + 1;
  issueReactionsByIssue.set({
    ...issueReactionsByIssue(),
    [issueId]: { ...map, [emoji]: nextCount },
  });
}

export async function snoozeIssueInboxAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  until: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await setIssueInboxSnooze(creds, issueId, until, refreshToken);
  }
  issueSnoozeByIssue.set({
    ...issueSnoozeByIssue(),
    [issueId]: { eligible: true, until },
  });
}

export async function loadPrDiffAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    activePrDiffPreview.set({
      prId,
      diff: {
        files: [
          {
            old_path: "src/transport/teamP2Client.ts",
            new_path: "src/transport/teamP2Client.ts",
            status: "modified",
            diff: "@@ -1,3 +1,5 @@\n+export async function fetchIssuePullRequestDiff() {}\n",
            too_large: false,
          },
        ],
        truncated: false,
        web_url: `https://gitlab.internal/eng/beatrice/-/merge_requests/${prId}`,
      },
    });
    return;
  }
  const diff = await fetchIssuePullRequestDiff(creds, issueId, prId, refreshToken);
  activePrDiffPreview.set({ prId, diff });
}

export async function updateIssueChildDoneAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  patch: { enabled: boolean } | { instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await updateIssueChildDoneWakeup(creds, issueId, patch, refreshToken);
  }
  const prev = issueChildDoneByIssue()[issueId];
  if (prev) {
    issueChildDoneByIssue.set({
      ...issueChildDoneByIssue(),
      [issueId]: { ...prev, ...patch, customized: true },
    });
  }
}

export async function previewHandoffAndTriggersAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "handoff"; issueId: string; toStatusKey: string }
    | { kind: "comment-triggers"; issueId: string; content: string }
    | { kind: "create-triggers"; spaceId: string; status: string; assigneeId: string | null }
    | { kind: "quick-create"; spaceId: string; employeeId: string; prompt: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "handoff") {
      activeHandoffPreview.set({
        handoff: true,
        workflow_name: "Engineering Delivery",
        from_status: "in_progress",
        to_status: op.toStatusKey,
        handler_type: "employee",
        brief: `Handing off to QA Reviewer on transition to ${op.toStatusKey}`,
      });
    } else if (op.kind === "quick-create") {
      lastTriggerPreviewHint.set(`Quick-created agent task for ${op.employeeId}: ${op.prompt.slice(0, 40)}`);
    } else {
      lastTriggerPreviewHint.set("Trigger preview: 1 employee will wake automatically.");
    }
    return;
  }
  if (op.kind === "handoff") {
    activeHandoffPreview.set(await previewIssueWorkflowHandoff(creds, op.issueId, op.toStatusKey, refreshToken));
  } else if (op.kind === "comment-triggers") {
    const res = await previewCommentTriggers(creds, op.issueId, { content: op.content, parent_id: null }, refreshToken);
    lastTriggerPreviewHint.set(`Will notify ${res.employees.length} employee(s)`);
  } else if (op.kind === "create-triggers") {
    const [res, facets] = await Promise.all([
      previewSpaceIssueTriggers(
        creds,
        op.spaceId,
        { is_create: true, status: op.status, assignee_type: op.assigneeId ? "employee" : null, assignee_id: op.assigneeId, project_id: null },
        refreshToken,
      ),
      fetchSpaceIssueFacets(creds, op.spaceId, refreshToken).catch(() => ({ total: 0, facets: {} })),
    ]);
    lastTriggerPreviewHint.set(`Will trigger ${res.total_count} run(s) · ${facets.total} matching space issues`);
  } else {
    await quickCreateSpaceIssue(creds, op.spaceId, { employee_id: op.employeeId, prompt: op.prompt }, refreshToken);
    lastTriggerPreviewHint.set("Quick-create issue dispatched.");
  }
}

export async function manageInboxP2Action(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "unarchive"; inboxId: string }
    | { kind: "unread"; inboxId: string }
    | { kind: "unsubscribe-archive"; inboxId: string; scope?: "issue" | "subtree" }
    | { kind: "undo-unsubscribe"; inboxId: string; unsubscribedAt: string | null }
    | { kind: "load-archived"; spaceId: string; cursor?: string }
    | { kind: "refresh-summary" },
  refreshToken?: RefreshTokenFn,
): Promise<{ unsubscribed_at?: string | null }> {
  if (mode === "demo" || !creds) {
    if (op.kind === "load-archived") {
      archivedInboxItems.set([
        { id: "arch-1", title: "Archived: Wave 4 parity sign-off", issue_identifier: "BEA-101", archived_at: "1d ago" },
      ]);
      archivedInboxCursor.set(null);
    }
    return {};
  }
  if (op.kind === "unarchive") {
    await unarchiveInboxItem(creds, op.inboxId, refreshToken);
    archivedInboxItems.set(archivedInboxItems().filter((i) => String(i.id) !== op.inboxId));
  } else if (op.kind === "unread") {
    await markInboxUnread(creds, op.inboxId, refreshToken);
  } else if (op.kind === "unsubscribe-archive") {
    return unsubscribeArchiveInboxItem(creds, op.inboxId, op.scope ?? "issue", refreshToken);
  } else if (op.kind === "undo-unsubscribe") {
    await undoUnsubscribeArchiveInboxItem(creds, op.inboxId, op.unsubscribedAt, refreshToken);
  } else if (op.kind === "load-archived") {
    const page = await fetchArchivedInboxPage(creds, op.spaceId, { cursor: op.cursor }, refreshToken);
    archivedInboxItems.set(op.cursor ? [...archivedInboxItems(), ...page.items] : page.items);
    archivedInboxCursor.set(page.next_cursor);
  } else {
    inboxUnreadBySpace.set(await fetchInboxUnreadSummary(creds, refreshToken).catch(() => ({})));
  }
  return {};
}

export async function inspectTeamRunAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "open"; runId: string }
    | { kind: "retry-source-context"; runId: string }
    | { kind: "space-runs"; spaceId: string; employeeId?: string }
    | { kind: "batch-usage"; runIds: string[] },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "open") {
      activeRunTranscript.set({
        runId: op.runId,
        detail: { id: op.runId, status: "completed", model: "claude-sonnet-4-6" },
        messages: [
          { run_id: op.runId, seq: 1, type: "assistant", tool: null, call_id: null, content: "Verified all wire contracts and ran test suite.", input: null, output: null },
        ],
      });
    } else if (op.kind === "space-runs") {
      spaceRunsFeed.set([
        { id: "run-demo-1", status: "completed", issue_identifier: "BEA-101", model: "claude-sonnet-4-6" },
      ]);
    } else if (op.kind === "batch-usage") {
      const nextMap = { ...spaceRunUsageById() };
      for (const id of op.runIds) {
        nextMap[id] = { id, status: "completed", model: "claude-sonnet-4-6", usage: { input_tokens: 14200, output_tokens: 3100, cost_usd: 0.09 } };
      }
      spaceRunUsageById.set(nextMap);
    }
    return;
  }
  if (op.kind === "open") {
    const [detail, messages] = await Promise.all([
      fetchRunDetail(creds, op.runId, refreshToken).catch(() => ({})),
      fetchRunMessages(creds, op.runId, 0, refreshToken).catch(() => []),
    ]);
    activeRunTranscript.set({ runId: op.runId, detail, messages });
  } else if (op.kind === "retry-source-context") {
    await retryRunSourceContext(creds, op.runId, refreshToken);
  } else if (op.kind === "space-runs") {
    spaceRunsFeed.set(await fetchSpaceRuns(creds, op.spaceId, { employeeId: op.employeeId, includeChats: true }, refreshToken).catch(() => []));
  } else {
    const rows = await fetchRunsBatch(creds, op.runIds, refreshToken).catch(() => []);
    if (rows.length > 0) {
      const nextMap = { ...spaceRunUsageById() };
      for (const row of rows) {
        if (row.id) nextMap[row.id] = row as unknown as Record<string, unknown>;
      }
      spaceRunUsageById.set(nextMap);
    }
  }
}

export async function inspectOrDeleteAttachmentAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op: { kind: "preview"; blobId: string } | { kind: "delete"; attachmentId: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (op.kind === "preview") {
      activeBlobPreviewMeta.set({
        blob_id: op.blobId,
        filename: `${op.blobId}.png`,
        content_type: "image/png",
        size_bytes: 24576,
        hasThumbnail: true,
      });
    }
    return;
  }
  if (op.kind === "preview") {
    const [meta, thumb] = await Promise.all([
      fetchBlobMetadata(creds, op.blobId, refreshToken),
      fetchBlobThumbnailBytes(creds, op.blobId, refreshToken).catch(() => null),
    ]);
    activeBlobPreviewMeta.set({ ...meta, hasThumbnail: Boolean(thumb && thumb.length > 0) });
  } else {
    await deleteTeamAttachment(creds, op.attachmentId, refreshToken);
  }
}

export async function loadAndAckFeedbackUpdatesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  ackIds?: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    if (ackIds?.length) {
      feedbackUpdatesList.set(feedbackUpdatesList().filter((e) => !ackIds.includes(e.id)));
    }
    return;
  }
  if (ackIds?.length) {
    await markFeedbackUpdatesRead(creds, ackIds, refreshToken);
    feedbackUpdatesList.set(feedbackUpdatesList().filter((e) => !ackIds.includes(e.id)));
    return;
  }
  const res = await fetchFeedbackUpdates(creds, refreshToken).catch(() => ({ projectUrl: "", events: [] }));
  feedbackUpdatesList.set(res.events);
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
      spaceTemplateInstalls.set([{ id: "inst-demo-1", template_name: "Engineering Delivery Kit", installed_at: "2h ago" }]);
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
    case "template-installs":
      spaceTemplateInstalls.set(await fetchSpaceTemplateInstalls(creds, op.spaceId, refreshToken));
      return "Loaded install history";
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
