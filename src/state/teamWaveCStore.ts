import { signal } from "nsh";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  addIssueLabel,
  addProjectMember,
  addSquadMember,
  archiveTeamChat,
  batchDeleteSpaceIssues,
  batchUpdateSpaceIssues,
  copySquad,
  createIssueWakeup,
  createSpaceIssue,
  deleteIssueWakeup,
  deleteTeamChat,
  fetchAutopilotRuns,
  fetchGoalRuns,
  fetchIssuePullRequests,
  fetchIssueWakeups,
  fetchProjectActivity,
  fetchProjectMembers,
  fetchProjectProgress,
  fetchSkillFiles,
  fetchSkillVersions,
  fetchTeamTemplates,
  installTeamTemplate,
  linkIssuePullRequest,
  markTeamChatRead,
  patchTeamIssue,
  pinTeamChat,
  postGoalComment,
  previewAutopilotCron,
  previewTeamTemplate,
  regenerateTeamChatTitle,
  renameTeamChat,
  removeIssueLabel,
  removeProjectMember,
  removeSquadMember,
  replayAutopilotRun,
  resolveIssueStatusFields,
  restoreSkillVersion,
  runIssueQuickAction,
  stopAutopilotRun,
  triggerGoalAction,
  undoTeamTemplateInstall,
  unlinkIssuePullRequest,
} from "../transport/teamClient";
import { currentLocale } from "../i18n";
import type {
  AwbSessionCredentials,
  ConnectionMode,
  TeamAutopilotRun,
  TeamGoalComment,
  TeamGoalItem,
  TeamGoalRun,
  TeamIssueDetail,
  TeamIssuePullRequest,
  TeamIssueSummary,
  TeamIssueWakeup,
  TeamProjectActivity,
  TeamProjectProgress,
  TeamSkillFile,
  TeamSkillVersion,
  TeamTemplateInstallRecord,
  TeamTemplateItem,
  TeamTemplatePreview,
} from "../transport/types";
import { spaceStatuses } from "./teamSpaceSettingsStore";
import {
  activeChatId,
  myIssues,
  spaceAutopilots,
  spaceGoals,
  spaceIssues,
  spaceSkills,
  spaceSquads,
  teamChats,
} from "./teamStore";

/** Pure swimlane grouping helper by assignee name, ordering each lane by priority weight. */
export function groupIssuesBySwimlane(
  issues: ReadonlyArray<TeamIssueSummary>,
): Array<{ lane: string; items: TeamIssueSummary[] }> {
  const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
  const map = new Map<string, TeamIssueSummary[]>();
  for (const item of issues) {
    const key = item.assignee_name || "Unassigned";
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return [...map.entries()].map(([lane, list]) => ({
    lane,
    items: [...list].sort((a, b) => (rank[a.priority] ?? 4) - (rank[b.priority] ?? 4)),
  }));
}

/** Validates basic 5-field cron expression and produces deterministic local preview timestamps. */
export function previewCronLocal(cronExpr: string, count = 3): { valid: boolean; runs: string[] } {
  const parts = cronExpr.trim().split(/\s+/);
  if (parts.length !== 5) return { valid: false, runs: [] };
  const min = Number.isFinite(Number(parts[0])) ? Math.max(0, Math.min(59, Number(parts[0]))) : 0;
  const hour = Number.isFinite(Number(parts[1])) ? Math.max(0, Math.min(23, Number(parts[1]))) : 9;
  const runs: string[] = [];
  const base = new Date();
  for (let i = 1; i <= count; i++) {
    const d = new Date(base.getTime() + i * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    runs.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(hour)}:${pad(min)} UTC`);
  }
  return { valid: true, runs };
}

// --- Issues batch, labels, meta, wakeups, PRs ---
export const selectedIssueIds = signal<string[]>([]);
export const wakeupsByIssue = signal<Record<string, TeamIssueWakeup[]>>({});
export const prsByIssue = signal<Record<string, TeamIssuePullRequest[]>>({});

// --- Goal / Project / Autopilot / Skill detail state ---
export const selectedGoalDetailId = signal<string | null>(null);
export const goalRunsById = signal<Record<string, TeamGoalRun[]>>({});
export const goalCommentsById = signal<Record<string, TeamGoalComment[]>>({});

export const selectedProjectDetailId = signal<string | null>(null);
export const projectProgressById = signal<Record<string, TeamProjectProgress>>({});
export const projectActivityById = signal<Record<string, TeamProjectActivity[]>>({});
export const projectMembersById = signal<Record<string, string[]>>({});

export const selectedAutopilotDetailId = signal<string | null>(null);
export const autopilotRunsById = signal<Record<string, TeamAutopilotRun[]>>({});
export const cronPreviewList = signal<string[]>([]);

export const skillFilesById = signal<Record<string, TeamSkillFile[]>>({});
export const skillVersionsById = signal<Record<string, TeamSkillVersion[]>>({});

export const showArchivedChats = signal(false);

// --- Space Templates ---
export const teamTemplates = signal<TeamTemplateItem[]>([]);
export const templatePreviewById = signal<Record<string, TeamTemplatePreview>>({});
export const templateInstalls = signal<TeamTemplateInstallRecord[]>([]);

export function resetTeamWaveCState(): void {
  selectedIssueIds.set([]);
  wakeupsByIssue.set({});
  prsByIssue.set({});
  selectedGoalDetailId.set(null);
  goalRunsById.set({});
  goalCommentsById.set({});
  selectedProjectDetailId.set(null);
  projectProgressById.set({});
  projectActivityById.set({});
  projectMembersById.set({});
  selectedAutopilotDetailId.set(null);
  autopilotRunsById.set({});
  cronPreviewList.set([]);
  skillFilesById.set({});
  skillVersionsById.set({});
  showArchivedChats.set(false);
  teamTemplates.set([]);
  templatePreviewById.set({});
  templateInstalls.set([]);
}

export function seedDemoTeamWaveC(): void {
  selectedIssueIds.set([]);
  wakeupsByIssue.set({
    "iss-101": [
      {
        id: "wk-1",
        issue_id: "iss-101",
        schedule: "0 10 * * 1-5",
        instruction: "每日 10:00 检查 Windows IME 与 WebView2 回归结果并同步评论。",
        enabled: true,
      },
    ],
  });
  prsByIssue.set({
    "iss-101": [
      {
        id: "pr-42",
        title: "feat(nsh): modal WebView2 z-order guard & CJK IME polish",
        url: "https://github.com/fanlegetuan/beatrice-client-nsh/pull/42",
        state: "open",
      },
    ],
  });
  selectedGoalDetailId.set(null);
  goalRunsById.set({
    "goal-1": [
      { id: "gr-1", status: "succeeded", summary: "完成 Wave A & B 全量协议对齐与单测验证", created_at: "15 分钟前" },
    ],
  });
  goalCommentsById.set({
    "goal-1": [
      { id: "gc-1", author_name: "Amadeus (数字员工)", content: "核心 6 项构建门禁保持全绿。", created_at: "10 分钟前" },
    ],
  });
  selectedProjectDetailId.set(null);
  projectProgressById.set({
    "proj-nsh": { total: 12, completed: 9, in_progress: 3, percent: 75 },
  });
  projectActivityById.set({
    "proj-nsh": [
      { id: "pa-1", actor_name: "Allen (Local Demo)", summary: "合入 Wave A 右侧栏 8 页签扩展", created_at: "30 分钟前" },
      { id: "pa-2", actor_name: "Amadeus (数字员工)", summary: "通过 24 项协议与端到端回归测试", created_at: "5 分钟前" },
    ],
  });
  projectMembersById.set({
    "proj-nsh": ["Allen (Local Demo)", "Linus QA"],
  });
  selectedAutopilotDetailId.set(null);
  autopilotRunsById.set({
    "ap-1": [
      { id: "apr-run-1", status: "running", started_at: "2 分钟前", summary: "正在执行协议单测与回归检查" },
      { id: "apr-run-0", status: "succeeded", started_at: "昨天 09:00", summary: "全部 24 项检查通过" },
    ],
  });
  cronPreviewList.set([]);
  skillFilesById.set({
    "sk-1": [
      { path: "SKILL.md", size: 1280 },
      { path: "references/checklist.md", size: 840 },
    ],
  });
  skillVersionsById.set({
    "sk-1": [
      {
        version: 2,
        summary: "补充无头 nsh test 断言与模态避让校验",
        created_at: "今天",
        content: "## beatrice-desktop-drive (v2)\n\n使用 Playwright / 无头 `nsh test` 验证端到端交互、键盘焦点与遮挡保护。",
      },
      {
        version: 1,
        summary: "初始桌面走查规范",
        created_at: "3 天前",
        content: "## beatrice-desktop-drive (v1)\n\n基础 UI 截图走查流程与控制台零报错检查。",
      },
    ],
  });
  showArchivedChats.set(false);
  teamTemplates.set([
    {
      id: "tpl-eng-core",
      name: "全栈研发协作套件",
      description: "预置代码审查员工、QA 自动化员工与标准交付 Skill 集合。",
      category: "engineering",
      employees_count: 2,
      skills_count: 3,
    },
    {
      id: "tpl-release-ops",
      name: "发布与巡检值班模板",
      description: "包含发版前门禁巡检员与定时回归 Autopilot 模板。",
      category: "operations",
      employees_count: 1,
      skills_count: 2,
    },
  ]);
  templatePreviewById.set({});
  templateInstalls.set([]);
}

export function toggleIssueSelected(issueId: string): void {
  selectedIssueIds.update((ids) =>
    ids.includes(issueId) ? ids.filter((id) => id !== issueId) : [...ids, issueId],
  );
}

export function setIssuesSelected(issueIds: readonly string[], on: boolean): void {
  selectedIssueIds.update((prev) => {
    const next = new Set(prev);
    for (const id of issueIds) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return [...next];
  });
}

export function clearIssueSelection(): void {
  selectedIssueIds.set([]);
}

export type BatchIssuePatchFields = {
  status?: string;
  priority?: TeamIssueSummary["priority"];
  assignee_type?: "member" | "employee" | "squad" | null;
  assignee_id?: string | null;
  assignee_name?: string;
  project_id?: string | null;
};

export async function batchUpdateSelectedIssuesAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  fields: BatchIssuePatchFields;
  refreshToken: RefreshTokenFn;
  updateDetailMap: (ids: string[], fields: BatchIssuePatchFields & { status_key?: string; status_category?: string }) => void;
}): Promise<{ updated: number; unchanged: number; skipped: number }> {
  const ids = [...selectedIssueIds()];
  if (!ids.length) return { updated: 0, unchanged: 0, skipped: 0 };
  const statuses = spaceStatuses();
  let result = { updated: ids.length, unchanged: 0, skippedIds: [] as string[] };
  if (params.mode === "real" && params.creds) {
    result = await batchUpdateSpaceIssues(params.creds, params.spaceId, ids, params.fields, params.refreshToken, statuses);
  }
  const skippedSet = new Set(result.skippedIds);
  const appliedIds = ids.filter((id) => !skippedSet.has(id));
  const idSet = new Set(appliedIds);
  const statusPatch = params.fields.status ? resolveIssueStatusFields(params.fields.status, statuses) : null;
  const patchList = (list: TeamIssueSummary[]) =>
    list.map((it) =>
      idSet.has(it.id)
        ? {
            ...it,
            ...(statusPatch ?? {}),
            ...(params.fields.priority ? { priority: params.fields.priority } : {}),
            ...(params.fields.assignee_type !== undefined
              ? { assignee_type: params.fields.assignee_type ?? undefined }
              : {}),
            ...(params.fields.assignee_id !== undefined
              ? { assignee_id: params.fields.assignee_id ?? undefined }
              : {}),
            ...(params.fields.assignee_name !== undefined ? { assignee_name: params.fields.assignee_name } : {}),
            ...(params.fields.project_id !== undefined ? { project_id: params.fields.project_id ?? undefined } : {}),
          }
        : it,
    );
  if (appliedIds.length > 0) {
    spaceIssues.update(patchList);
    myIssues.update(patchList);
    params.updateDetailMap(appliedIds, {
      ...params.fields,
      ...(statusPatch ? { status: statusPatch.status_name, status_key: statusPatch.status_key, status_category: statusPatch.status_category } : {}),
    });
  }
  selectedIssueIds.set(result.skippedIds);
  return { updated: result.updated, unchanged: result.unchanged, skipped: result.skippedIds.length };
}

export async function batchDeleteSelectedIssuesAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  refreshToken: RefreshTokenFn;
  onDeleted: (ids: string[]) => void;
}): Promise<number> {
  const ids = [...selectedIssueIds()];
  if (!ids.length) return 0;
  if (params.mode === "real" && params.creds) {
    await batchDeleteSpaceIssues(params.creds, params.spaceId, ids, params.refreshToken);
  }
  const idSet = new Set(ids);
  spaceIssues.update((list) => list.filter((it) => !idSet.has(it.id)));
  myIssues.update((list) => list.filter((it) => !idSet.has(it.id)));
  params.onDeleted(ids);
  selectedIssueIds.set([]);
  return ids.length;
}

export async function toggleIssueLabelAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issue: TeamIssueDetail;
  labelId: string;
  refreshToken: RefreshTokenFn;
  patchLocalDetail: (nextLabels: string[]) => void;
}): Promise<void> {
  const current = params.issue.label_ids ?? [];
  const exists = current.includes(params.labelId);
  if (params.mode === "real" && params.creds) {
    if (exists) {
      await removeIssueLabel(params.creds, params.issue.id, params.labelId, params.refreshToken);
    } else {
      await addIssueLabel(params.creds, params.issue.id, params.labelId, params.refreshToken);
    }
  }
  const next = exists ? current.filter((id) => id !== params.labelId) : [...current, params.labelId];
  params.patchLocalDetail(next);
  spaceIssues.update((list) =>
    list.map((it) => (it.id === params.issue.id ? { ...it, label_ids: next } : it)),
  );
}

export async function setIssueMetaFieldAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issue: TeamIssueDetail;
  key: string;
  value: string | null;
  refreshToken: RefreshTokenFn;
  patchLocalMeta: (nextMeta: Record<string, string>) => void;
}): Promise<void> {
  const cleanKey = params.key.trim();
  if (!cleanKey) return;
  const nextMeta = { ...(params.issue.meta ?? {}) };
  if (params.value === null) {
    delete nextMeta[cleanKey];
  } else {
    nextMeta[cleanKey] = params.value;
  }
  if (params.mode === "real" && params.creds) {
    await patchTeamIssue(params.creds, params.issue.id, { meta: nextMeta }, params.refreshToken);
  }
  params.patchLocalMeta(nextMeta);
}

export async function createSubIssueAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  parentIssueId: string;
  title: string;
  refreshToken: RefreshTokenFn;
}): Promise<TeamIssueSummary | null> {
  const title = params.title.trim();
  if (!title) return null;
  const created =
    params.mode === "real" && params.creds
      ? await createSpaceIssue(
          params.creds,
          params.spaceId,
          { title, parent_issue_id: params.parentIssueId, priority: "medium" },
          params.refreshToken,
        )
      : {
          id: `iss-sub-${Date.now()}`,
          space_id: params.spaceId,
          identifier: `BEA-${100 + spaceIssues().length + 1}`,
          title,
          status_name: "Open",
          priority: "medium" as const,
          assignee_name: params.creds?.displayName ?? "Allen",
          parent_issue_id: params.parentIssueId,
          updated_at: "刚刚",
        };
  spaceIssues.update((list) => [...list, created]);
  return created;
}

export async function loadIssueWaveCExtras(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [wakeups, prs] = await Promise.all([
    fetchIssueWakeups(creds, issueId, refreshToken).catch(() => []),
    fetchIssuePullRequests(creds, issueId, refreshToken).catch(() => []),
  ]);
  wakeupsByIssue.update((m) => ({ ...m, [issueId]: wakeups }));
  prsByIssue.update((m) => ({ ...m, [issueId]: prs }));
}

export async function createIssueWakeupAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  schedule: string;
  instruction: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const instruction = params.instruction.trim();
  if (!instruction) return;
  const schedule = params.schedule.trim() || "0 9 * * *";
  const created =
    params.mode === "real" && params.creds
      ? await createIssueWakeup(params.creds, params.issueId, { schedule, instruction }, params.refreshToken)
      : { id: `wk-${Date.now()}`, issue_id: params.issueId, schedule, instruction, enabled: true };
  wakeupsByIssue.update((m) => ({ ...m, [params.issueId]: [...(m[params.issueId] ?? []), created] }));
}

export async function deleteIssueWakeupAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  wakeupId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteIssueWakeup(params.creds, params.issueId, params.wakeupId, params.refreshToken);
  }
  wakeupsByIssue.update((m) => ({
    ...m,
    [params.issueId]: (m[params.issueId] ?? []).filter((w) => w.id !== params.wakeupId),
  }));
}

export async function linkIssuePrAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  url: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const url = params.url.trim();
  if (!url) return;
  const created =
    params.mode === "real" && params.creds
      ? await linkIssuePullRequest(params.creds, params.issueId, url, params.refreshToken)
      : {
          id: `pr-${Date.now()}`,
          title: url.split("/").slice(-2).join("/") || url,
          url,
          state: "open",
        };
  prsByIssue.update((m) => ({ ...m, [params.issueId]: [...(m[params.issueId] ?? []), created] }));
}

export async function unlinkIssuePrAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  prId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await unlinkIssuePullRequest(params.creds, params.issueId, params.prId, params.refreshToken);
  }
  prsByIssue.update((m) => ({
    ...m,
    [params.issueId]: (m[params.issueId] ?? []).filter((p) => p.id !== params.prId),
  }));
}

export async function runQuickActionOnIssueAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  issueId: string;
  quickActionId: string;
  quickActionName: string;
  refreshToken: RefreshTokenFn;
  onDemoComment: (text: string) => void;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await runIssueQuickAction(params.creds, params.issueId, params.quickActionId, params.refreshToken);
    return;
  }
  params.onDemoComment(`⚡ 已触发快捷操作「${params.quickActionName}」并排队派发执行。`);
}

// --- Goals / Projects / Autopilots details ---

export async function openGoalDetailAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  goalId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const next = selectedGoalDetailId() === goalId ? null : goalId;
  selectedGoalDetailId.set(next);
  if (next && mode === "real" && creds) {
    const runs = await fetchGoalRuns(creds, next, refreshToken).catch(() => []);
    goalRunsById.update((m) => ({ ...m, [next]: runs }));
  }
}

export async function runGoalLifecycleAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  goalId: string;
  action: "pause" | "resume" | "reopen" | "cancel";
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await triggerGoalAction(params.creds, params.goalId, params.action, params.refreshToken);
  }
  const statusMap: Record<string, TeamGoalItem["status"]> = {
    pause: "paused",
    resume: "active",
    reopen: "active",
    cancel: "cancelled",
  };
  spaceGoals.update((list) =>
    list.map((g) => (g.id === params.goalId ? { ...g, status: statusMap[params.action] ?? g.status } : g)),
  );
}

export async function postGoalCommentAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  goalId: string;
  content: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const content = params.content.trim();
  if (!content) return;
  const entry =
    params.mode === "real" && params.creds
      ? await postGoalComment(params.creds, params.goalId, content, params.refreshToken)
      : {
          id: `gc-${Date.now()}`,
          author_name: params.creds?.displayName ?? "Allen (Local Demo)",
          content,
          created_at: "刚刚",
        };
  goalCommentsById.update((m) => ({ ...m, [params.goalId]: [...(m[params.goalId] ?? []), entry] }));
}

export async function openProjectDetailAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const next = selectedProjectDetailId() === projectId ? null : projectId;
  selectedProjectDetailId.set(next);
  if (next && mode === "real" && creds) {
    const [progress, activity, members] = await Promise.all([
      fetchProjectProgress(creds, next, refreshToken).catch(() => ({ total: 0, completed: 0, in_progress: 0, percent: 0 })),
      fetchProjectActivity(creds, next, refreshToken).catch(() => []),
      fetchProjectMembers(creds, next, refreshToken).catch(() => []),
    ]);
    projectProgressById.update((m) => ({ ...m, [next]: progress }));
    projectActivityById.update((m) => ({ ...m, [next]: activity }));
    projectMembersById.update((m) => ({ ...m, [next]: members }));
  }
}

export async function addProjectMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  projectId: string;
  userId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const clean = params.userId.trim();
  if (!clean) return;
  if (params.mode === "real" && params.creds) {
    await addProjectMember(params.creds, params.projectId, clean, params.refreshToken);
  }
  projectMembersById.update((m) => {
    const cur = m[params.projectId] ?? [];
    return { ...m, [params.projectId]: cur.includes(clean) ? cur : [...cur, clean] };
  });
}

export async function removeProjectMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  projectId: string;
  userId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await removeProjectMember(params.creds, params.projectId, params.userId, params.refreshToken);
  }
  projectMembersById.update((m) => ({
    ...m,
    [params.projectId]: (m[params.projectId] ?? []).filter((u) => u !== params.userId),
  }));
}

export async function openAutopilotDetailAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  autopilotId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const next = selectedAutopilotDetailId() === autopilotId ? null : autopilotId;
  selectedAutopilotDetailId.set(next);
  if (next && mode === "real" && creds) {
    const runs = await fetchAutopilotRuns(creds, next, refreshToken).catch(() => []);
    autopilotRunsById.update((m) => ({ ...m, [next]: runs }));
  }
}

export async function stopAutopilotRunAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  autopilotId: string;
  runId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await stopAutopilotRun(params.creds, params.autopilotId, params.runId, params.refreshToken);
  }
  autopilotRunsById.update((m) => ({
    ...m,
    [params.autopilotId]: (m[params.autopilotId] ?? []).map((r) =>
      r.id === params.runId ? { ...r, status: "stopped" } : r,
    ),
  }));
}

export async function replayAutopilotRunAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  autopilotId: string;
  runId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await replayAutopilotRun(params.creds, params.autopilotId, params.runId, params.refreshToken);
  }
  autopilotRunsById.update((m) => ({
    ...m,
    [params.autopilotId]: [
      { id: `apr-replay-${Date.now()}`, status: "running", started_at: "刚刚", summary: `重放任务 ${params.runId}` },
      ...(m[params.autopilotId] ?? []),
    ],
  }));
  spaceAutopilots.update((list) =>
    list.map((ap) => (ap.id === params.autopilotId ? { ...ap, last_run_status: "running" } : ap)),
  );
}

export async function runCronPreviewAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  spaceId: string;
  cron: string;
  refreshToken: RefreshTokenFn;
}): Promise<string[]> {
  if (params.mode === "real" && params.creds) {
    const runs = await previewAutopilotCron(params.creds, params.spaceId, params.cron, 3, params.refreshToken).catch(
      () => previewCronLocal(params.cron, 3).runs,
    );
    cronPreviewList.set(runs);
    return runs;
  }
  const res = previewCronLocal(params.cron, 3);
  cronPreviewList.set(res.valid ? res.runs : ["无效 Cron 表达式（需 5 段）"]);
  return cronPreviewList();
}

// --- Squads & Skills Wave C ---

export async function addSquadMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  squadId: string;
  employeeId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (!params.employeeId) return;
  if (params.mode === "real" && params.creds) {
    await addSquadMember(params.creds, params.squadId, "employee", params.employeeId, "", params.refreshToken);
  }
  spaceSquads.update((list) =>
    list.map((sq) =>
      sq.id === params.squadId && !sq.member_ids.includes(params.employeeId)
        ? { ...sq, member_ids: [...sq.member_ids, params.employeeId] }
        : sq,
    ),
  );
}

export async function removeSquadMemberAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  squadId: string;
  employeeId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await removeSquadMember(params.creds, params.squadId, "employee", params.employeeId, params.refreshToken);
  }
  spaceSquads.update((list) =>
    list.map((sq) =>
      sq.id === params.squadId
        ? { ...sq, member_ids: sq.member_ids.filter((id) => id !== params.employeeId) }
        : sq,
    ),
  );
}

export async function copySquadAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  squadId: string;
  targetSpaceId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await copySquad(params.creds, params.squadId, params.targetSpaceId, params.refreshToken);
  }
  const src = spaceSquads().find((s) => s.id === params.squadId);
  if (src) {
    spaceSquads.update((list) => [
      { ...src, id: `sq-${Date.now()}`, name: `${src.name} (Copy)` },
      ...list,
    ]);
  }
}

export async function loadSkillFilesAndVersions(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  skillId: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [files, versions] = await Promise.all([
    fetchSkillFiles(creds, skillId, refreshToken).catch(() => []),
    fetchSkillVersions(creds, skillId, refreshToken).catch(() => []),
  ]);
  skillFilesById.update((m) => ({ ...m, [skillId]: files }));
  skillVersionsById.update((m) => ({ ...m, [skillId]: versions }));
}

export async function restoreSkillVersionAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  skillId: string;
  version: number;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const versions = skillVersionsById()[params.skillId] ?? [];
  const latest = versions[0]?.version;
  const target = versions.find((v) => v.version === params.version);
  if (params.mode === "real" && params.creds) {
    await restoreSkillVersion(params.creds, params.skillId, params.version, latest, params.refreshToken);
  }
  if (target) {
    spaceSkills.update((list) =>
      list.map((sk) =>
        sk.id === params.skillId
          ? { ...sk, content: target.content, updated_at: `已回滚至 v${params.version}` }
          : sk,
      ),
    );
  }
}

// --- Team Chat management ---

export async function togglePinTeamChatAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  chatId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const target = teamChats().find((c) => c.id === params.chatId);
  if (!target) return;
  const pinned = !Boolean(target.pinned);
  if (params.mode === "real" && params.creds) {
    await pinTeamChat(params.creds, params.chatId, pinned, params.refreshToken);
  }
  const pinnedAt = pinned ? new Date().toISOString() : null;
  teamChats.update((list) =>
    list
      .map((c) => (c.id === params.chatId ? { ...c, pinned, pinned_at: pinnedAt } : c))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))),
  );
}

export async function toggleArchiveTeamChatAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  chatId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const target = teamChats().find((c) => c.id === params.chatId);
  if (!target) return;
  const archived = !(Boolean(target.archived) || target.status === "archived");
  if (params.mode === "real" && params.creds) {
    await archiveTeamChat(params.creds, params.chatId, archived, params.refreshToken);
  }
  teamChats.update((list) =>
    list.map((c) =>
      c.id === params.chatId
        ? { ...c, archived, status: archived ? "archived" : "active" }
        : c,
    ),
  );
}

export async function deleteTeamChatAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  chatId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await deleteTeamChat(params.creds, params.chatId, params.refreshToken);
  }
  const remaining = teamChats().filter((c) => c.id !== params.chatId);
  teamChats.set(remaining);
  if (activeChatId() === params.chatId) {
    activeChatId.set(remaining[0]?.id ?? "");
  }
}

export async function markTeamChatReadAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  chatId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await markTeamChatRead(params.creds, params.chatId, params.refreshToken);
  }
  teamChats.update((list) =>
    list.map((c) => (c.id === params.chatId ? { ...c, unread_count: 0, has_unread: false } : c)),
  );
}

export async function regenerateTeamChatTitleAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  chatId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  let nextTitle = "";
  if (params.mode === "real" && params.creds) {
    nextTitle = await regenerateTeamChatTitle(
      params.creds,
      params.chatId,
      params.refreshToken,
      currentLocale(),
    );
    if (nextTitle.trim()) {
      await renameTeamChat(params.creds, params.chatId, nextTitle.trim(), params.refreshToken);
    }
  } else {
    const cur = teamChats().find((c) => c.id === params.chatId);
    nextTitle = `${cur?.employee_name ?? "员工"} · 智能主题摘要`;
  }
  if (nextTitle.trim()) {
    teamChats.update((list) =>
      list.map((c) => (c.id === params.chatId ? { ...c, title: nextTitle.trim() } : c)),
    );
  }
}

// --- Space Templates ---

export async function loadTeamTemplatesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const list = await fetchTeamTemplates(creds, refreshToken).catch(() => []);
  if (list.length > 0) teamTemplates.set(list);
}

export async function previewTemplateAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  templateId: string;
  spaceId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const preview =
    params.mode === "real" && params.creds
      ? await previewTeamTemplate(params.creds, params.templateId, params.spaceId, params.refreshToken)
      : {
          template_id: params.templateId,
          items: [
            { kind: "employee", name: "QA 回归巡检员", conflict: false },
            { kind: "skill", name: "release-gate-checklist", conflict: false },
          ],
        };
  templatePreviewById.update((m) => ({ ...m, [params.templateId]: preview }));
}

export async function installTemplateAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  template: TeamTemplateItem;
  spaceId: string;
  refreshToken: RefreshTokenFn;
  items?: Record<string, Record<string, unknown>>;
}): Promise<TeamTemplateInstallRecord> {
  const res =
    params.mode === "real" && params.creds
      ? await installTeamTemplate(params.creds, params.template.id, params.spaceId, params.refreshToken, params.items)
      : { installId: `inst-${Date.now().toString(36)}` };
  const record: TeamTemplateInstallRecord = {
    id: res.installId,
    template_id: params.template.id,
    template_name: params.template.name,
    installed_at: "刚刚",
    undone: false,
  };
  templateInstalls.update((list) => [record, ...list]);
  return record;
}

export async function undoTemplateInstallAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  installId: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await undoTeamTemplateInstall(params.creds, params.installId, params.refreshToken);
  }
  templateInstalls.update((list) =>
    list.map((rec) => (rec.id === params.installId ? { ...rec, undone: true } : rec)),
  );
}
