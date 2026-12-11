import { signal } from "nsh";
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
  createSpaceAutopilot,
  createSpaceGoal,
  createSpaceIssue,
  createSpaceProject,
  createSpaceSkill,
  createSpaceSquad,
  createTeamChat,
  fetchSpaceAutopilots,
  fetchSpaceEmployees,
  fetchSpaceGoals,
  fetchSpaceIssues,
  fetchSpaceProjects,
  fetchSpaceSkills,
  fetchSpaceSquads,
  fetchSpaceUsageOverview,
  fetchTeamChatMessages,
  fetchTeamChats,
  patchAutopilot,
  patchTeamIssue,
  sendTeamChatMessage,
  triggerGoalAction,
  triggerSpaceAutopilot,
} from "../transport/teamClient";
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
  TeamIssueSummary,
  TeamIssueViewMode,
  TeamProjectDetail,
  TeamSkillItem,
  TeamSquadDetail,
  TeamUsageOverview,
} from "../transport/types";

export const spaceIssues = signal<TeamIssueSummary[]>([]);
export const issueViewMode = signal<TeamIssueViewMode>("board");
export const issueFilterPriority = signal<string>("all");
export const issueSearchQuery = signal("");

export const spaceGoals = signal<TeamGoalItem[]>([]);
export const spaceProjects = signal<TeamProjectDetail[]>([]);
export const spaceAutopilots = signal<TeamAutopilotItem[]>([]);
export const spaceEmployees = signal<TeamEmployeeDetail[]>([]);
export const spaceSquads = signal<TeamSquadDetail[]>([]);
export const spaceSkills = signal<TeamSkillItem[]>([]);
export const selectedSkillId = signal<string>("");

export const teamChats = signal<TeamChatSession[]>([]);
export const activeChatId = signal<string>("");
export const chatMessagesById = signal<Record<string, TeamChatMessage[]>>({});
export const spaceUsageOverview = signal<TeamUsageOverview | null>(null);
export const inboxFilter = signal<"all" | "unread">("all");
export const pinnedTeamItems = signal<Array<{ id: string; identifier: string; title: string }>>([]);

export function togglePinTeamItem(item: { id: string; identifier: string; title: string }): void {
  const exists = pinnedTeamItems().some((p) => p.id === item.id);
  if (exists) {
    pinnedTeamItems.set(pinnedTeamItems().filter((p) => p.id !== item.id));
  } else {
    pinnedTeamItems.set([item, ...pinnedTeamItems()]);
  }
}

export function seedDemoTeamDomain(spaceId: string): void {
  setSpaceCatalog(spaceId, DEMO_TEAM_CATALOG);
  spaceIssues.set([...DEMO_SPACE_ISSUES]);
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
}

export async function loadRealTeamDomain(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const [issues, goals, projects, autopilots, employees, squads, skills, chats, usage] = await Promise.all([
    fetchSpaceIssues(creds, spaceId, false, refreshToken).catch(() => []),
    fetchSpaceGoals(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceProjects(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceAutopilots(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceEmployees(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceSquads(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceSkills(creds, spaceId, refreshToken).catch(() => []),
    fetchTeamChats(creds, spaceId, refreshToken).catch(() => []),
    fetchSpaceUsageOverview(creds, spaceId, refreshToken),
  ]);
  spaceUsageOverview.set(usage);

  spaceIssues.set(
    issues.map((it) => ({
      ...it,
      assignee_name: resolveActorName(spaceId, it.assignee_type ?? "member", it.assignee_id, it.assignee_name),
    })),
  );
  spaceGoals.set(goals);
  spaceProjects.set(projects);
  spaceAutopilots.set(autopilots);
  spaceEmployees.set(employees);
  spaceSquads.set(squads);
  spaceSkills.set(skills);
  selectedSkillId.set(skills[0]?.id ?? "");
  teamChats.set(chats);
  if (chats[0]) {
    activeChatId.set(chats[0].id);
    const msgs = await fetchTeamChatMessages(creds, chats[0].id, refreshToken).catch(() => []);
    chatMessagesById.set({ ...chatMessagesById(), [chats[0].id]: msgs });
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
      status_name: "Open",
      priority,
      assignee_id: params.creds?.userId ?? "usr-demo-1",
      assignee_type: "member",
      assignee_name: params.creds?.displayName ?? "Allen",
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
  patch: { status_name?: string; priority?: TeamIssueSummary["priority"] };
  refreshToken: RefreshTokenFn;
  syncInboxAndDetail: (updater: (inbox: TeamInboxEntry[]) => TeamInboxEntry[]) => void;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await patchTeamIssue(params.creds, params.issueId, params.patch, params.refreshToken);
  }
  spaceIssues.set(
    spaceIssues().map((it) => (it.id === params.issueId ? { ...it, ...params.patch } : it)),
  );
  params.syncInboxAndDetail((list) =>
    list.map((entry) =>
      entry.issue_id === params.issueId
        ? {
            ...entry,
            ...(params.patch.status_name ? { status_name: params.patch.status_name } : {}),
            ...(params.patch.priority ? { priority: params.patch.priority } : {}),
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
  spaceAutopilots.set(
    spaceAutopilots().map((ap) =>
      ap.id === params.autopilotId ? { ...ap, enabled: params.enabled } : ap,
    ),
  );
  if (params.mode === "real" && params.creds) {
    await patchAutopilot(params.creds, params.autopilotId, { enabled: params.enabled }, params.refreshToken);
  }
}

export async function triggerGoalActionInStore(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  goalId: string;
  action: "pause" | "resume";
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  spaceGoals.set(
    spaceGoals().map((g) =>
      g.id === params.goalId ? { ...g, status: params.action === "pause" ? "paused" : "active" } : g,
    ),
  );
  if (params.mode === "real" && params.creds) {
    await triggerGoalAction(params.creds, params.goalId, params.action, params.refreshToken);
  }
}

export async function selectOrStartEmployeeChat(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  spaceId: string;
  employee: TeamEmployeeDetail;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const existing = teamChats().find((c) => c.employee_id === params.employee.id);
  if (existing) {
    activeChatId.set(existing.id);
    if (params.mode === "real" && params.creds && !chatMessagesById()[existing.id]) {
      const msgs = await fetchTeamChatMessages(params.creds, existing.id, params.refreshToken).catch(() => []);
      chatMessagesById.set({ ...chatMessagesById(), [existing.id]: msgs });
    }
    return;
  }

  let created: TeamChatSession;
  if (params.mode === "real" && params.creds) {
    created = await createTeamChat(params.creds, params.spaceId, params.employee.id, params.refreshToken);
  } else {
    created = {
      id: `chat-${params.employee.id}`,
      employee_id: params.employee.id,
      employee_name: params.employee.display_name,
      title: `与 ${params.employee.display_name} 对话`,
      unread_count: 0,
      updated_at: "刚刚",
    };
  }
  teamChats.set([created, ...teamChats()]);
  activeChatId.set(created.id);
  chatMessagesById.set({ ...chatMessagesById(), [created.id]: [] });
}

export async function sendChatMessageAction(params: {
  creds: AwbSessionCredentials | null;
  mode: ConnectionMode;
  chatId: string;
  content: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const text = params.content.trim();
  if (!text) return;
  const userMsg: TeamChatMessage = {
    id: `cm-u-${Date.now()}`,
    chat_id: params.chatId,
    role: "user",
    author_name: params.creds?.displayName ?? "Operator",
    content: text,
    created_at: "刚刚",
  };
  const current = chatMessagesById()[params.chatId] ?? [];
  chatMessagesById.set({ ...chatMessagesById(), [params.chatId]: [...current, userMsg] });

  if (params.mode === "real" && params.creds) {
    await sendTeamChatMessage(params.creds, params.chatId, text, params.refreshToken);
    const synced = await fetchTeamChatMessages(params.creds, params.chatId, params.refreshToken).catch(() => null);
    if (synced) {
      chatMessagesById.set({ ...chatMessagesById(), [params.chatId]: synced });
    }
    return;
  }

  const chat = teamChats().find((c) => c.id === params.chatId);
  const reply: TeamChatMessage = {
    id: `cm-a-${Date.now() + 1}`,
    chat_id: params.chatId,
    role: "assistant",
    author_name: chat?.employee_name ?? "Amadeus (数字员工)",
    content: `已收到指令：「${text}」。正在基于团队空间上下文协调处理并回写任务状态。`,
    created_at: "刚刚",
  };
  chatMessagesById.set({
    ...chatMessagesById(),
    [params.chatId]: [...(chatMessagesById()[params.chatId] ?? []), reply],
  });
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

export function stepGoalProgressAction(goalId: string, delta = 10): void {
  spaceGoals.set(
    spaceGoals().map((g) =>
      g.id === goalId
        ? {
            ...g,
            progress: Math.min(100, Math.max(0, g.progress + delta)),
            status: g.progress + delta >= 100 ? "achieved" : g.status,
          }
        : g,
    ),
  );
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
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceAutopilot(
          params.creds,
          params.spaceId,
          { name, schedule, prompt: params.prompt },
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
  const item =
    params.mode === "real" && params.creds
      ? await createSpaceSquad(
          params.creds,
          params.spaceId,
          { name, description: params.description, member_ids: memberIds },
          params.refreshToken,
        )
      : {
          id: `sq-${Date.now()}`,
          name,
          description: params.description ?? "协作小队",
          member_ids: memberIds,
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
