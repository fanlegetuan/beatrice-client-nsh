import { signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { resolveActorName, setSpaceCatalog } from "../team/spaceCatalog";
import {
  DEMO_SPACE_ISSUES,
  DEMO_TEAM_AUTOPILOTS,
  DEMO_TEAM_CATALOG,
  DEMO_TEAM_CHATS,
  DEMO_TEAM_CHAT_MESSAGES,
  DEMO_TEAM_EMPLOYEES,
  DEMO_TEAM_GOALS,
  DEMO_TEAM_PROJECTS,
  DEMO_TEAM_SKILLS,
  DEMO_TEAM_SQUADS,
  DEMO_TEAM_USAGE_OVERVIEW,
} from "../transport/mockScenario";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  cancelIssueRun,
  createSpaceAutopilot,
  createSpaceGoal,
  createSpaceIssue,
  createSpaceProject,
  createSpaceSkill,
  createSpaceSquad,
  createTeamChat,
  fetchEmployeeRunCounts,
  fetchIssueRuns,
  fetchSpaceActiveRuns,
  fetchSpaceAutopilots,
  fetchSpaceEmployees,
  fetchSpaceGoals,
  fetchSpaceIssues,
  fetchSpacePins,
  fetchSpaceProjects,
  fetchSpaceSkills,
  fetchSpaceSquads,
  fetchSpaceUsageOverview,
  fetchTeamChatMessages,
  fetchTeamChats,
  patchAutopilot,
  patchTeamIssue,
  pinSpaceItem,
  resolveIssueStatusFields,
  retryIssueRun,
  sendTeamChatMessage,
  triggerGoalAction,
  triggerSpaceAutopilot,
  unpinSpaceItem,
} from "../transport/teamClient";
import { employeeRunCounts } from "./settingsWaveDStore";
import { myIssuesActiveScope } from "../features/team/issueViewsModel";
import type {
  AwbSessionCredentials,
  ConnectionMode,
  TeamAutopilotItem,
  TeamChatMessage,
  TeamChatSession,
  TeamEmployeeDetail,
  TeamGoalItem,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamIssueRunItem,
  TeamIssueSummary,
  TeamIssueViewMode,
  TeamPinRecord,
  TeamProjectDetail,
  TeamSkillItem,
  TeamSquadDetail,
  TeamStatusEntry,
  TeamUsageOverview,
} from "../transport/types";

export const spaceIssues = signal<TeamIssueSummary[]>([]);
export const myIssues = signal<TeamIssueSummary[]>([]);
export const teamIssuesLoading = signal(false);
export const teamIssuesError = signal<string | null>(null);
export const issueViewMode = signal<TeamIssueViewMode>("board");
export const issueFilterPriority = signal<string>("all");
export const issueSearchQuery = signal("");

export const spaceGoals = signal<TeamGoalItem[]>([]);
export const teamGoalsError = signal<string | null>(null);
export const spaceProjects = signal<TeamProjectDetail[]>([]);
export const teamProjectsError = signal<string | null>(null);
export const spaceAutopilots = signal<TeamAutopilotItem[]>([]);
export const teamAutopilotsError = signal<string | null>(null);
export const spaceEmployees = signal<TeamEmployeeDetail[]>([]);
export const spaceActiveRuns = signal<Array<{ id: string; employee_id: string; status: string }>>([]);
export const spaceSquads = signal<TeamSquadDetail[]>([]);
export const teamSquadsError = signal<string | null>(null);
export const spaceSkills = signal<TeamSkillItem[]>([]);
export const teamSkillsError = signal<string | null>(null);
export const selectedSkillId = signal<string>("");

export const teamChats = signal<TeamChatSession[]>([]);
export const activeChatId = signal<string>("");
export const chatMessagesById = signal<Record<string, TeamChatMessage[]>>({});
export const spaceUsageOverview = signal<TeamUsageOverview | null>(null);
export const inboxFilter = signal<"all" | "unread">("all");
export const pinnedTeamItems = signal<TeamPinRecord[]>([]);
export const runsByIssue = signal<Record<string, TeamIssueRunItem[]>>({});

export async function togglePinTeamItem(
  item: { id: string; identifier: string; title: string; item_type?: "issue" | "project" | "view" },
  opts?: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    spaceId: string;
    refreshToken?: RefreshTokenFn;
  },
): Promise<void> {
  const existing = pinnedTeamItems().find((p) => p.id === item.id);
  if (existing) {
    pinnedTeamItems.set(pinnedTeamItems().filter((p) => p.id !== item.id));
    if (opts?.mode === "real" && opts.creds && existing.pin_id) {
      await unpinSpaceItem(opts.creds, existing.pin_id, opts.refreshToken).catch((err) => reportSilentError("state.teamStore", err));
    }
    return;
  }
  let pinId: string | undefined;
  if (opts?.mode === "real" && opts.creds && opts.spaceId) {
    const res = await pinSpaceItem(
      opts.creds,
      opts.spaceId,
      { item_type: item.item_type ?? "issue", item_id: item.id },
      opts.refreshToken,
    ).catch(() => null);
    pinId = res?.pin_id;
  }
  pinnedTeamItems.set([
    {
      id: item.id,
      pin_id: pinId,
      item_type: item.item_type ?? "issue",
      identifier: item.identifier,
      title: item.title,
    },
    ...pinnedTeamItems(),
  ]);
}

export async function loadIssueRunsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode !== "real" || !creds) return;
  const runs = await fetchIssueRuns(creds, issueId, refreshToken).catch(() => []);
  runsByIssue.update((m) => ({ ...m, [issueId]: runs }));
}

export async function cancelIssueRunAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  runId: string;
  refreshToken?: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await cancelIssueRun(params.creds, params.runId, params.refreshToken);
  }
  runsByIssue.update((m) => ({
    ...m,
    [params.issueId]: (m[params.issueId] ?? []).map((r) =>
      r.id === params.runId ? { ...r, status: "cancelled" } : r,
    ),
  }));
}

export async function retryIssueRunAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  runId: string;
  fresh?: boolean;
  refreshToken?: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await retryIssueRun(params.creds, params.runId, Boolean(params.fresh), params.refreshToken);
    await loadIssueRunsAction("real", params.creds, params.issueId, params.refreshToken);
    return;
  }
  const existing = (runsByIssue()[params.issueId] ?? []).find((r) => r.id === params.runId);
  const retried: TeamIssueRunItem = {
    id: `run-${Date.now().toString(36)}`,
    issue_id: params.issueId,
    employee_name: existing?.employee_name ?? "Amadeus (数字员工)",
    status: "running",
    started_at: "刚刚",
    summary: params.fresh ? "全新上下文重试中…" : "延续上下文重试中…",
  };
  runsByIssue.update((m) => ({
    ...m,
    [params.issueId]: [retried, ...(m[params.issueId] ?? [])],
  }));
}

export async function refreshActiveChatMessages(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (!chatId) return;
  const msgs = await fetchTeamChatMessages(creds, chatId, refreshToken).catch(() => null);
  if (msgs) {
    chatMessagesById.update((m) => ({ ...m, [chatId]: msgs }));
  }
}

export function resetTeamDomainState(): void {
  spaceIssues.set([]);
  myIssues.set([]);
  teamIssuesLoading.set(false);
  teamIssuesError.set(null);
  teamGoalsError.set(null);
  teamProjectsError.set(null);
  teamAutopilotsError.set(null);
  teamSquadsError.set(null);
  teamSkillsError.set(null);
  issueViewMode.set("board");
  issueFilterPriority.set("all");
  issueSearchQuery.set("");
  spaceGoals.set([]);
  spaceProjects.set([]);
  spaceAutopilots.set([]);
  spaceEmployees.set([]);
  spaceActiveRuns.set([]);
  spaceSquads.set([]);
  spaceSkills.set([]);
  selectedSkillId.set("");
  teamChats.set([]);
  activeChatId.set("");
  chatMessagesById.set({});
  spaceUsageOverview.set(null);
  inboxFilter.set("all");
  pinnedTeamItems.set([]);
  runsByIssue.set({});
}

export function seedDemoTeamDomain(spaceId: string): void {
  setSpaceCatalog(spaceId, DEMO_TEAM_CATALOG);
  teamIssuesLoading.set(false);
  teamIssuesError.set(null);
  teamGoalsError.set(null);
  teamProjectsError.set(null);
  teamAutopilotsError.set(null);
  teamSquadsError.set(null);
  teamSkillsError.set(null);
  spaceIssues.set([...DEMO_SPACE_ISSUES]);
  // In Demo mode all 3 seeded issues involve usr-demo-1 (assigned or created/assigned to demo digital employee).
  myIssues.set([...DEMO_SPACE_ISSUES]);
  spaceGoals.set([...DEMO_TEAM_GOALS]);
  spaceProjects.set([...DEMO_TEAM_PROJECTS]);
  spaceAutopilots.set([...DEMO_TEAM_AUTOPILOTS]);
  spaceEmployees.set([...DEMO_TEAM_EMPLOYEES]);
  spaceSquads.set([...DEMO_TEAM_SQUADS]);
  spaceSkills.set([...DEMO_TEAM_SKILLS]);
  selectedSkillId.set(DEMO_TEAM_SKILLS[0]?.id ?? "");
  teamChats.set([...DEMO_TEAM_CHATS]);
  activeChatId.set(DEMO_TEAM_CHATS[0]?.id ?? "");
  chatMessagesById.set({ ...DEMO_TEAM_CHAT_MESSAGES });
  spaceUsageOverview.set({ ...DEMO_TEAM_USAGE_OVERVIEW });
  runsByIssue.set({
    "iss-101": [
      {
        id: "irun-101-1",
        issue_id: "iss-101",
        employee_name: "Amadeus (数字员工)",
        status: "running",
        started_at: "2 分钟前",
        duration_ms: 48_200,
        tokens: 14_320,
        summary: "正在校验 NSH 弹窗 WebView2 层级避让与 IME 焦点回归",
      },
      {
        id: "irun-101-0",
        issue_id: "iss-101",
        employee_name: "Codex Worker",
        status: "completed",
        started_at: "1 小时前",
        duration_ms: 92_100,
        tokens: 21_400,
        summary: "已完成协议边界单测并上传校验报告",
      },
    ],
  });
}

function enrichTeamIssue(spaceId: string, it: TeamIssueSummary): TeamIssueSummary {
  return {
    ...it,
    assignee_name: resolveActorName(spaceId, it.assignee_type ?? "member", it.assignee_id, it.assignee_name),
  };
}

export async function reloadSpaceIssuesAction(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken: RefreshTokenFn,
  mineOnly = false,
): Promise<boolean> {
  teamIssuesLoading.set(true);
  teamIssuesError.set(null);
  try {
    const scope = myIssuesActiveScope();
    if (mineOnly) {
      const mine = await fetchSpaceIssues(creds, spaceId, { mineOnly: true, scope }, refreshToken);
      myIssues.set(mine.map((it) => enrichTeamIssue(spaceId, it)));
    } else {
      const [issues, mine] = await Promise.all([
        fetchSpaceIssues(creds, spaceId, false, refreshToken),
        fetchSpaceIssues(creds, spaceId, { mineOnly: true, scope }, refreshToken),
      ]);
      spaceIssues.set(issues.map((it) => enrichTeamIssue(spaceId, it)));
      myIssues.set(mine.map((it) => enrichTeamIssue(spaceId, it)));
    }
    return true;
  } catch (err) {
    reportSilentError("state.teamStore.reloadSpaceIssues", err);
    teamIssuesError.set(err instanceof Error ? err.message : String(err));
    return false;
  } finally {
    teamIssuesLoading.set(false);
  }
}

export async function loadArchivedTeamChatsAction(
  creds: AwbSessionCredentials | null,
  mode: ConnectionMode,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode !== "real" || !creds || !spaceId) return;
  const archived = await fetchTeamChats(creds, spaceId, refreshToken, "archived");
  teamChats.update((existing) => {
    const byId = new Map(existing.map((c) => [c.id, c]));
    for (const c of archived) {
      byId.set(c.id, { ...c, archived: true, status: "archived" });
    }
    return [...byId.values()];
  });
}

export async function loadRealTeamDomain(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  teamIssuesLoading.set(true);
  teamIssuesError.set(null);
  teamGoalsError.set(null);
  teamProjectsError.set(null);
  teamAutopilotsError.set(null);
  teamSquadsError.set(null);
  teamSkillsError.set(null);
  const scope = myIssuesActiveScope();
  const wrap = <T,>(p: Promise<T>) =>
    p.then((items) => ({ ok: true as const, items })).catch((err) => ({ ok: false as const, err }));
  try {
    const [
      issuesRes,
      mineRes,
      goalsRes,
      projectsRes,
      autopilotsRes,
      employees,
      squadsRes,
      skillsRes,
      chats,
      usage,
      pins,
      activeRuns,
      runCounts,
    ] = await Promise.all([
      wrap(fetchSpaceIssues(creds, spaceId, false, refreshToken)),
      wrap(fetchSpaceIssues(creds, spaceId, { mineOnly: true, scope }, refreshToken)),
      wrap(fetchSpaceGoals(creds, spaceId, refreshToken)),
      wrap(fetchSpaceProjects(creds, spaceId, refreshToken)),
      wrap(fetchSpaceAutopilots(creds, spaceId, refreshToken)),
      fetchSpaceEmployees(creds, spaceId, refreshToken).catch(() => []),
      wrap(fetchSpaceSquads(creds, spaceId, refreshToken)),
      wrap(fetchSpaceSkills(creds, spaceId, refreshToken)),
      fetchTeamChats(creds, spaceId, refreshToken, "active").catch(() => []),
      fetchSpaceUsageOverview(creds, spaceId, refreshToken),
      fetchSpacePins(creds, spaceId, refreshToken).catch(() => []),
      fetchSpaceActiveRuns(creds, spaceId, refreshToken).catch(() => []),
      fetchEmployeeRunCounts(creds, spaceId, refreshToken).catch(() => []),
    ]);
    spaceUsageOverview.set(usage);
    spaceActiveRuns.set(activeRuns);
    employeeRunCounts.set(runCounts);

    if (issuesRes.ok) {
      spaceIssues.set(issuesRes.items.map((it) => enrichTeamIssue(spaceId, it)));
    } else {
      reportSilentError("state.teamStore.fetchSpaceIssues", issuesRes.err);
      teamIssuesError.set(issuesRes.err instanceof Error ? issuesRes.err.message : String(issuesRes.err));
    }
    if (mineRes.ok) {
      myIssues.set(mineRes.items.map((it) => enrichTeamIssue(spaceId, it)));
    } else if (!teamIssuesError()) {
      reportSilentError("state.teamStore.fetchMyIssues", mineRes.err);
      teamIssuesError.set(mineRes.err instanceof Error ? mineRes.err.message : String(mineRes.err));
    }
    if (goalsRes.ok) spaceGoals.set(goalsRes.items);
    else {
      reportSilentError("state.teamStore.fetchSpaceGoals", goalsRes.err);
      teamGoalsError.set(goalsRes.err instanceof Error ? goalsRes.err.message : String(goalsRes.err));
    }
    if (projectsRes.ok) spaceProjects.set(projectsRes.items);
    else {
      reportSilentError("state.teamStore.fetchSpaceProjects", projectsRes.err);
      teamProjectsError.set(projectsRes.err instanceof Error ? projectsRes.err.message : String(projectsRes.err));
    }
    if (autopilotsRes.ok) spaceAutopilots.set(autopilotsRes.items);
    else {
      reportSilentError("state.teamStore.fetchSpaceAutopilots", autopilotsRes.err);
      teamAutopilotsError.set(autopilotsRes.err instanceof Error ? autopilotsRes.err.message : String(autopilotsRes.err));
    }
    if (squadsRes.ok) spaceSquads.set(squadsRes.items);
    else {
      reportSilentError("state.teamStore.fetchSpaceSquads", squadsRes.err);
      teamSquadsError.set(squadsRes.err instanceof Error ? squadsRes.err.message : String(squadsRes.err));
    }
    if (skillsRes.ok) {
      spaceSkills.set(skillsRes.items);
      selectedSkillId.set(skillsRes.items[0]?.id ?? "");
    } else {
      reportSilentError("state.teamStore.fetchSpaceSkills", skillsRes.err);
      teamSkillsError.set(skillsRes.err instanceof Error ? skillsRes.err.message : String(skillsRes.err));
    }
    pinnedTeamItems.set(pins);
    spaceEmployees.set(employees);
    teamChats.set(chats);
    const targetChatId = activeChatId() && chats.some((c) => c.id === activeChatId()) ? activeChatId() : chats[0]?.id ?? "";
    if (targetChatId) {
      activeChatId.set(targetChatId);
      await refreshActiveChatMessages(creds, targetChatId, refreshToken);
    }
  } finally {
    teamIssuesLoading.set(false);
  }
}

export async function createIssueAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  title: string;
  priority?: TeamIssueSummary["priority"];
  refreshToken: RefreshTokenFn;
  onDetailCreated: (detail: TeamIssueDetail) => void;
}): Promise<TeamIssueSummary | null> {
  const cleanTitle = params.title.trim();
  if (!cleanTitle) return null;
  const priority = params.priority ?? "medium";

  let summary: TeamIssueSummary;
  if (params.mode === "demo" || !params.creds) {
    const nextNum = 100 + spaceIssues().length + 1;
    summary = {
      id: `iss-${Date.now()}`,
      space_id: params.spaceId,
      identifier: `BEA-${nextNum}`,
      title: cleanTitle,
      status_key: "todo",
      status_name: "Open",
      status_category: "unstarted",
      priority,
      assignee_id: params.creds?.userId ?? "usr-demo-1",
      assignee_type: "member",
      assignee_name: params.creds?.displayName ?? "Allen",
      creator_id: params.creds?.userId ?? "usr-demo-1",
      creator_type: "member",
      updated_at: "刚刚",
    };
  } else {
    summary = await createSpaceIssue(
      params.creds,
      params.spaceId,
      { title: cleanTitle, priority },
      params.refreshToken,
    );
  }

  spaceIssues.set([summary, ...spaceIssues()]);
  myIssues.set([summary, ...myIssues()]);
  params.onDetailCreated({
    id: summary.id,
    space_id: summary.space_id,
    identifier: summary.identifier,
    title: summary.title,
    description: "新建任务说明",
    status_name: summary.status_name,
    priority: summary.priority,
    assignee_id: summary.assignee_id,
    assignee_type: summary.assignee_type,
    assignee_name: summary.assignee_name,
    updated_at: summary.updated_at,
    comments: [],
  });
  return summary;
}

export async function patchIssueAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  issueId: string;
  patch: { status?: string; status_name?: string; priority?: TeamIssueSummary["priority"]; title?: string };
  statuses?: TeamStatusEntry[];
  refreshToken: RefreshTokenFn;
  syncInboxAndDetail: (updater: (inbox: TeamInboxEntry[]) => TeamInboxEntry[]) => void;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await patchTeamIssue(params.creds, params.issueId, params.patch, params.refreshToken, params.statuses);
  }
  const statusInput = params.patch.status ?? params.patch.status_name;
  const statusPatch = statusInput ? resolveIssueStatusFields(statusInput, params.statuses) : null;
  const applyLocal = (it: TeamIssueSummary): TeamIssueSummary =>
    it.id === params.issueId
      ? {
          ...it,
          ...(statusPatch ?? {}),
          ...(params.patch.priority ? { priority: params.patch.priority } : {}),
          ...(params.patch.title ? { title: params.patch.title } : {}),
        }
      : it;
  spaceIssues.set(spaceIssues().map(applyLocal));
  myIssues.set(myIssues().map(applyLocal));
  params.syncInboxAndDetail((list) =>
    list.map((entry) =>
      entry.issue_id === params.issueId
        ? {
            ...entry,
            ...(statusPatch ? { status_name: statusPatch.status_name } : {}),
            ...(params.patch.priority ? { priority: params.patch.priority } : {}),
            ...(params.patch.title ? { title: params.patch.title } : {}),
          }
        : entry,
    ),
  );
}

export async function toggleAutopilotAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  autopilotId: string;
  enabled: boolean;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const prev = spaceAutopilots();
  const nextStatus = params.enabled ? "active" : "paused";
  spaceAutopilots.set(
    prev.map((ap) =>
      ap.id === params.autopilotId ? { ...ap, enabled: params.enabled, status: nextStatus } : ap,
    ),
  );
  if (params.mode === "real" && params.creds) {
    try {
      await patchAutopilot(params.creds, params.autopilotId, { status: nextStatus }, params.refreshToken);
    } catch (err) {
      spaceAutopilots.set(prev);
      throw err;
    }
  }
}

export async function triggerGoalActionInStore(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  goalId: string;
  action: "pause" | "resume";
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const prev = spaceGoals();
  spaceGoals.set(
    prev.map((g) =>
      g.id === params.goalId
        ? {
            ...g,
            status: params.action === "pause" ? "paused" : "active",
            paused: params.action === "pause",
          }
        : g,
    ),
  );
  if (params.mode === "real" && params.creds) {
    try {
      await triggerGoalAction(params.creds, params.goalId, params.action, params.refreshToken);
    } catch (err) {
      spaceGoals.set(prev);
      throw err;
    }
  }
}

export async function selectOrStartEmployeeChat(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  employee: TeamEmployeeDetail;
  refreshToken: RefreshTokenFn;
  forceNew?: boolean;
  projectId?: string | null;
}): Promise<TeamChatSession> {
  if (!params.forceNew) {
    const existing = teamChats().find(
      (c) => c.employee_id === params.employee.id && c.status !== "archived" && !c.archived,
    );
    if (existing) {
      activeChatId.set(existing.id);
      if (params.mode === "real" && params.creds && !chatMessagesById()[existing.id]) {
        const msgs = await fetchTeamChatMessages(params.creds, existing.id, params.refreshToken).catch(() => []);
        chatMessagesById.set({ ...chatMessagesById(), [existing.id]: msgs });
      }
      return existing;
    }
  }

  let created: TeamChatSession;
  if (params.mode === "real" && params.creds) {
    created = await createTeamChat(
      params.creds,
      params.spaceId,
      params.employee.id,
      params.refreshToken,
      params.projectId,
    );
  } else {
    const nowIso = new Date().toISOString();
    created = {
      id: params.forceNew ? `chat-${params.employee.id}-${Date.now().toString(36)}` : `chat-${params.employee.id}`,
      employee_id: params.employee.id,
      employee_name: params.employee.display_name,
      employee_archived: Boolean(params.employee.archived_at) || params.employee.status === "archived",
      can_invoke: params.employee.can_invoke !== false,
      title: `与 ${params.employee.display_name} 对话`,
      project_id: params.projectId ?? null,
      issue_id: null,
      status: "active",
      archived: false,
      pinned: false,
      pinned_at: null,
      unread_count: 0,
      has_unread: false,
      last_message: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
  }
  teamChats.set([created, ...teamChats().filter((c) => c.id !== created.id)]);
  activeChatId.set(created.id);
  chatMessagesById.set({ ...chatMessagesById(), [created.id]: [] });
  return created;
}

export async function sendChatMessageAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  chatId: string;
  content: string;
  refreshToken: RefreshTokenFn;
  locale?: string;
  requestId?: string;
  steer?: boolean;
}): Promise<void> {
  const text = params.content.trim();
  if (!text) return;
  const nowIso = new Date().toISOString();
  const userMsg: TeamChatMessage = {
    id: `cm-u-${Date.now()}`,
    chat_id: params.chatId,
    role: "user",
    author_name: params.creds?.displayName ?? "Operator",
    content: text,
    created_at: nowIso,
  };
  const prevMessages = chatMessagesById()[params.chatId] ?? [];
  const prevChat = teamChats().find((c) => c.id === params.chatId);
  const prevLastMessage = prevChat?.last_message ?? null;
  const prevUpdatedAt = prevChat?.updated_at ?? "";

  chatMessagesById.set({ ...chatMessagesById(), [params.chatId]: [...prevMessages, userMsg] });
  teamChats.update((list) =>
    list.map((c) =>
      c.id === params.chatId
        ? {
            ...c,
            updated_at: nowIso,
            last_message: { role: "user", content: text, failure_reason: null, created_at: nowIso },
          }
        : c,
    ),
  );

  if (params.mode === "real" && params.creds) {
    try {
      await sendTeamChatMessage(params.creds, params.chatId, text, params.refreshToken, {
        locale: params.locale,
        requestId: params.requestId,
        steer: params.steer ?? true,
      });
    } catch (err) {
      // Roll back optimistic bubble & thread preview so failed sends never leave ghost messages.
      chatMessagesById.update((map) => ({
        ...map,
        [params.chatId]: (map[params.chatId] ?? []).filter((m) => m.id !== userMsg.id),
      }));
      teamChats.update((list) =>
        list.map((c) =>
          c.id === params.chatId
            ? { ...c, last_message: prevLastMessage, updated_at: prevUpdatedAt }
            : c,
        ),
      );
      throw err;
    }
    const synced = await fetchTeamChatMessages(params.creds, params.chatId, params.refreshToken).catch(() => null);
    if (synced) {
      chatMessagesById.set({ ...chatMessagesById(), [params.chatId]: synced });
    }
    return;
  }

  const chat = teamChats().find((c) => c.id === params.chatId);
  const replyIso = new Date().toISOString();
  const reply: TeamChatMessage = {
    id: `cm-a-${Date.now() + 1}`,
    chat_id: params.chatId,
    role: "assistant",
    author_name: chat?.employee_name ?? "Amadeus (数字员工)",
    content: `已收到指令：「${text}」。正在基于团队空间上下文协调处理并回写任务状态。`,
    created_at: replyIso,
  };
  chatMessagesById.set({
    ...chatMessagesById(),
    [params.chatId]: [...(chatMessagesById()[params.chatId] ?? []), reply],
  });
  teamChats.update((list) =>
    list.map((c) =>
      c.id === params.chatId
        ? {
            ...c,
            updated_at: replyIso,
            last_message: { role: "assistant", content: reply.content, failure_reason: null, created_at: replyIso },
          }
        : c,
    ),
  );
}

export async function createGoalAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  title: string;
  summary?: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const title = params.title.trim();
  if (!title) return;
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceGoal(params.creds, params.spaceId, { title, summary: params.summary }, params.refreshToken)
      : {
          id: `goal-${Date.now()}`,
          title,
          status: "active" as const,
          progress: 0,
          owner_name: params.creds?.displayName ?? "Allen (Local Demo)",
          summary: params.summary ?? "团队目标推进中",
        };
  spaceGoals.set([item, ...spaceGoals()]);
}

export async function createProjectAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  name: string;
  summary?: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  if (!name) return;
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceProject(params.creds, params.spaceId, { name, summary: params.summary }, params.refreshToken)
      : {
          id: `proj-${Date.now()}`,
          name,
          status: "active",
          lead_name: params.creds?.displayName ?? "Allen (Local Demo)",
          open_issues: 0,
          summary: params.summary ?? "团队研发项目（支持 Git / 工件，按 ADR-0039 不含 SVN）",
        };
  spaceProjects.set([item, ...spaceProjects()]);
}

export async function createAutopilotAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  name: string;
  schedule: string;
  prompt?: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  const schedule = params.schedule.trim() || "0 9 * * *";
  if (!name) return;
  const defaultEmployeeId = spaceEmployees()[0]?.id;
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceAutopilot(
          params.creds,
          params.spaceId,
          {
            name,
            schedule,
            prompt: params.prompt,
            assignee_type: defaultEmployeeId ? "employee" : "member",
            assignee_id: defaultEmployeeId || params.creds.userId || params.creds.username,
          },
          params.refreshToken,
        )
      : {
          id: `ap-${Date.now()}`,
          name,
          schedule,
          enabled: true,
          last_run_status: "ready",
          employee_name: spaceEmployees()[0]?.display_name ?? "Amadeus (数字员工)",
        };
  spaceAutopilots.set([item, ...spaceAutopilots()]);
}

export async function runAutopilotAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  autopilotId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await triggerSpaceAutopilot(params.creds, params.autopilotId, params.refreshToken);
  }
  spaceAutopilots.set(
    spaceAutopilots().map((ap) =>
      ap.id === params.autopilotId ? { ...ap, last_run_status: "running" } : ap,
    ),
  );
}

export async function createSquadAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  name: string;
  description?: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  if (!name) return;
  const memberIds = spaceEmployees()
    .slice(0, 2)
    .map((e) => e.id);
  const leaderId = memberIds[0] || params.creds?.userId || params.creds?.username;
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceSquad(
          params.creds,
          params.spaceId,
          { name, description: params.description, member_ids: memberIds, leader_id: leaderId },
          params.refreshToken,
        )
      : {
          id: `sq-${Date.now()}`,
          name,
          description: params.description ?? "协作小队",
          member_ids: memberIds,
          leader_id: leaderId,
        };
  spaceSquads.set([item, ...spaceSquads()]);
}

export async function createTeamSkillAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  name: string;
  description: string;
  content: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const name = params.name.trim();
  if (!name) return;
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceSkill(
          params.creds,
          params.spaceId,
          { name, description: params.description, content: params.content },
          params.refreshToken,
        )
      : {
          id: `sk-${Date.now()}`,
          name,
          description: params.description || "团队共享技能",
          content: params.content || `# ${name}`,
          updated_at: "刚刚",
        };
  spaceSkills.set([item, ...spaceSkills()]);
  selectedSkillId.set(item.id);
}
