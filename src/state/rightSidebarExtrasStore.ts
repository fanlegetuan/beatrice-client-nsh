import { signal } from "nsh";
import { stopLiveAgentTask } from "../agent/agentManager";
import type { AgentTaskUpdatePayload } from "../agent/types";
import { tr } from "../i18n";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  fetchTaskOutput,
  fetchWorkflowProgress,
  runModelOneshot,
} from "../transport/nodeM3Client";
import type { AgentEngine, AwbSessionCredentials, ConnectionMode } from "../transport/types";

export interface SubagentToolCallRecord {
  id: string;
  toolName: string;
  summary: string;
  inputJson?: string;
  result?: string;
  isError?: boolean;
  done: boolean;
}

export interface SubagentRunItem {
  id: string;
  name: string;
  engine: AgentEngine;
  model: string;
  status: "running" | "completed" | "failed";
  summary: string;
  output: string;
  startedAt: string;
  expanded?: boolean;
  toolCalls?: SubagentToolCallRecord[];
  transcript?: Array<{
    id: string;
    role: "parent" | "subagent" | "tool" | "system";
    content: string;
    occurredAt: number;
    controlAction?: "steer" | "follow_up" | "resume" | "stop";
    toolCallId?: string;
    toolName?: string;
    toolPhase?: "start" | "end";
    toolInputJson?: string;
    isError?: boolean;
  }>;
}

export interface BackgroundTaskItem {
  id: string;
  title: string;
  kind: "command" | "workflow" | "agent";
  status: "running" | "completed" | "stopped";
  command?: string;
  output?: string;
  outputFile?: string;
  workflowSteps?: Array<{ step: string; status: string }>;
  startedAt: string;
}

export interface SideChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

const DEFAULT_SUBAGENT_RUNS: SubagentRunItem[] = [
  {
    id: "sub-cc-research",
    name: "Claude Code 研究员",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    status: "completed",
    summary: "已梳理工作区协议约束、双引擎状态机与右侧栏面板路由。",
    output:
      "Checked `awbProfile.ts`, `capabilityGates.ts`, and `RightSidebarPane.tsx`.\nVerified `ssh://` gating and `awb://` workspace URI normalization.",
    startedAt: "3 分钟前",
    expanded: false,
    toolCalls: [
      {
        id: "tc-1",
        toolName: "read",
        summary: "read(src/protocol/capabilityGates.ts)",
        inputJson: "{\"path\":\"src/protocol/capabilityGates.ts\",\"lines\":\"1-80\"}",
        result: "export function isWorktreeSupportedForWorkdir(workdir: string) { ... }",
        isError: false,
        done: true,
      },
    ],
  },
  {
    id: "sub-cx-review",
    name: "Codex 审查员",
    engine: "codex",
    model: "gpt-5.4",
    status: "running",
    summary: "正在复核 JSON-RPC 线协议字段与单测边界覆盖率…",
    output:
      "Scanning protocol.test.ts and nodeM3Client.ts for agent parameter invariants.\n0 schema regressions found so far.",
    startedAt: "刚刚",
    expanded: false,
    toolCalls: [
      {
        id: "tc-2",
        toolName: "grep",
        summary: "grep(git_exec, src/transport/)",
        inputJson: "{\"pattern\":\"git_exec\",\"path\":\"src/transport/\"}",
        done: false,
      },
    ],
  },
];

const DEFAULT_BACKGROUND_TASKS: BackgroundTaskItem[] = [
  {
    id: "bg-cmd-check",
    title: "nsh check 增量类型检查",
    kind: "command",
    status: "running",
    command: "nsh check",
    output: "Checking TSX bindings and native module exports…",
    outputFile: "/tmp/bg-cmd-check.output",
    startedAt: "1 分钟前",
  },
  {
    id: "bg-wf-parity",
    title: "工作区协议回归流水线",
    kind: "workflow",
    status: "completed",
    command: "workflow:protocol-parity",
    output: "All protocol gate checks passed (0 warnings).",
    workflowSteps: [
      { step: "Validate wire contracts", status: "completed" },
      { step: "Run cargo & nsh test", status: "completed" },
    ],
    startedAt: "8 分钟前",
  },
  {
    // Sample subagent entry used to enforce AWB-隐藏清单.md filtering in visibleBackgroundTasks().
    id: "bg-agent-hidden",
    title: "内部子代理采样条目（必须在后台任务中隐藏）",
    kind: "agent",
    status: "running",
    command: "subagent:internal",
    output: "Subagents belong exclusively in the Subagents tab.",
    startedAt: "刚刚",
  },
];

export const subagentRuns = signal<SubagentRunItem[]>([]);
export const backgroundTasks = signal<BackgroundTaskItem[]>([]);
export const sideChatByWorkspace = signal<Record<string, SideChatMessage[]>>({});
export const sideChatBusy = signal(false);
export const sideChatDraft = signal("");

export const learnSkillModalOpen = signal(false);
export const learnSkillNameDraft = signal("");
export const learnSkillBodyDraft = signal("");

/** Strictly filters out `kind === "agent"` subagent rows per AWB-隐藏清单.md line 44. */
export function visibleBackgroundTasks(
  items: ReadonlyArray<BackgroundTaskItem> = backgroundTasks(),
): BackgroundTaskItem[] {
  return items.filter((item) => item.kind !== "agent");
}

/** Routes live Claude/Codex `agent_task_update` events into Subagents or Background Tasks cleanly. */
export function applyLiveAgentTaskUpdate(update: AgentTaskUpdatePayload): void {
  const existingSubagent = subagentRuns().some((r) => r.id === update.taskId);
  const isSubagent =
    existingSubagent ||
    update.taskType === "local_agent" ||
    update.taskType === "remote_agent";
  if (isSubagent) {
    const mappedStatus: SubagentRunItem["status"] =
      update.status === "failed"
        ? "failed"
        : update.status === "completed" || update.status === "stopped"
          ? "completed"
          : "running";
    subagentRuns.update((list) => {
      const idx = list.findIndex((r) => r.id === update.taskId);
      const nextSummary = update.summary ?? update.description ?? update.lastToolName ?? "Running…";
      if (idx >= 0) {
        const cur = list[idx];
        const updated: SubagentRunItem = {
          ...cur,
          name: update.title || cur.name,
          status: mappedStatus,
          summary: nextSummary,
          output: update.description
            ? `${cur.output}\n${update.description}`.trim()
            : cur.output,
        };
        return list.map((r, i) => (i === idx ? updated : r));
      }
      return [
        {
          id: update.taskId,
          name: update.title || `Subagent ${update.taskId.slice(0, 6)}`,
          engine: update.provider,
          model: update.provider === "codex" ? "codex" : "claude-code",
          status: mappedStatus,
          summary: nextSummary,
          output: update.description ?? "",
          startedAt: "刚刚",
          expanded: false,
        },
        ...list,
      ];
    });
    return;
  }

  const kind: BackgroundTaskItem["kind"] =
    update.taskType === "local_workflow" ? "workflow" : "command";
  const mappedStatus: BackgroundTaskItem["status"] =
    update.status === "stopped" || update.status === "failed"
      ? "stopped"
      : update.status === "completed"
        ? "completed"
        : "running";
  backgroundTasks.update((list) => {
    const idx = list.findIndex((t) => t.id === update.taskId);
    if (idx >= 0) {
      const cur = list[idx];
      const updated: BackgroundTaskItem = {
        ...cur,
        title: update.title || cur.title,
        status: mappedStatus,
        outputFile: update.outputFile || cur.outputFile,
        output: update.summary ?? update.description ?? cur.output,
      };
      return list.map((t, i) => (i === idx ? updated : t));
    }
    return [
      {
        id: update.taskId,
        title: update.title || `Task ${update.taskId.slice(0, 6)}`,
        kind,
        status: mappedStatus,
        command: update.lastToolName ?? update.taskType,
        outputFile: update.outputFile,
        output: update.description ?? update.summary ?? "",
        startedAt: "刚刚",
      },
      ...list,
    ];
  });
}

export function toggleSubagentRunExpanded(id: string): void {
  subagentRuns.update((list) =>
    list.map((item) => (item.id === id ? { ...item, expanded: !item.expanded } : item)),
  );
}

export async function stopSubagentRunAction(sessionId: string | undefined, taskId: string): Promise<void> {
  if (sessionId) {
    await stopLiveAgentTask(sessionId, taskId);
  }
  subagentRuns.update((list) =>
    list.map((item) =>
      item.id === taskId && item.status === "running"
        ? { ...item, status: "completed", output: `${item.output}\n[Stopped by operator]`.trim() }
        : item,
    ),
  );
}

export function stopBackgroundTask(id: string, sessionId?: string): void {
  if (sessionId) {
    void stopLiveAgentTask(sessionId, id);
  }
  backgroundTasks.update((list) =>
    list.map((item) =>
      item.id === id && item.status === "running"
        ? { ...item, status: "stopped", output: `${item.output ?? ""}\n[Stopped by operator]`.trim() }
        : item,
    ),
  );
}

export async function refreshBackgroundTaskOutputAction(
  task: BackgroundTaskItem,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; refreshToken?: RefreshTokenFn },
): Promise<void> {
  if (opts.mode === "real") {
    if (!opts.creds || !task.outputFile) return;
    try {
      const res = await fetchTaskOutput(opts.creds, task.id, task.outputFile, 65536, opts.refreshToken);
      if (res) {
        backgroundTasks.update((list) =>
          list.map((item) =>
            item.id === task.id
              ? {
                  ...item,
                  output: `${res.content}${res.truncated ? "\n…(truncated to 64 KiB tail)" : ""}`,
                }
              : item,
          ),
        );
      }
    } catch {
      // keep existing output on transient error
    }
    return;
  }
  backgroundTasks.update((list) =>
    list.map((item) =>
      item.id === task.id
        ? {
            ...item,
            output: `${item.output ?? ""}\n[Tail refreshed @ ${new Date().toLocaleTimeString()}]`.trim(),
          }
        : item,
    ),
  );
}

export async function refreshWorkflowProgressAction(
  task: BackgroundTaskItem,
  opts: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    serverSessionId?: string | null;
    refreshToken?: RefreshTokenFn;
  },
): Promise<void> {
  if (opts.mode === "real") {
    if (!opts.creds || !opts.serverSessionId) return;
    try {
      const steps = await fetchWorkflowProgress(
        opts.creds,
        opts.serverSessionId,
        task.id,
        undefined,
        opts.refreshToken,
      );
      backgroundTasks.update((list) =>
        list.map((item) => (item.id === task.id ? { ...item, workflowSteps: steps } : item)),
      );
    } catch {
      // keep existing steps on transient error
    }
    return;
  }
  backgroundTasks.update((list) =>
    list.map((item) =>
      item.id === task.id
        ? {
            ...item,
            workflowSteps: item.workflowSteps ?? [
              { step: "Setup workspace context", status: "completed" },
              { step: "Execute workflow checks", status: item.status === "running" ? "running" : "completed" },
            ],
          }
        : item,
    ),
  );
}

export function spawnDemoBackgroundTask(title?: string): BackgroundTaskItem {
  const cleanTitle = (title ?? "").trim() || `工作区后台检查 #${backgroundTasks().length + 1}`;
  const item: BackgroundTaskItem = {
    id: `bg-cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    kind: "command",
    status: "running",
    command: "cargo test --manifest-path ext/beatrice-native/Cargo.toml",
    output: "Queued background verification command…",
    outputFile: "/tmp/demo-bg-task.output",
    startedAt: "刚刚",
  };
  backgroundTasks.update((list) => [item, ...list]);
  return item;
}

export function clearSideChat(workspaceKey: string): void {
  sideChatByWorkspace.update((map) => ({ ...map, [workspaceKey]: [] }));
}

export async function sendSideChatQuestion(
  workspaceKey: string,
  text: string,
  opts?: {
    mode?: ConnectionMode;
    creds?: AwbSessionCredentials | null;
    engine?: AgentEngine;
    model?: string;
    refreshToken?: RefreshTokenFn;
  },
): Promise<void> {
  const clean = text.trim();
  if (!clean || sideChatBusy()) return;
  const key = workspaceKey || "default";
  const userMsg: SideChatMessage = {
    id: `sc-u-${Date.now()}`,
    role: "user",
    content: clean,
    createdAt: "刚刚",
  };
  sideChatByWorkspace.update((map) => ({
    ...map,
    [key]: [...(map[key] ?? []), userMsg],
  }));

  sideChatBusy.set(true);
  try {
    let replyText = "";
    if (opts?.mode === "real" && opts.creds) {
      try {
        const engine: AgentEngine = opts.engine === "codex" ? "codex" : "claude-code";
        const res = await runModelOneshot(
          opts.creds,
          `[Workspace: ${key}]\n${clean}`,
          engine,
          { model: opts.model, workspace: key },
          opts.refreshToken,
        );
        replyText = res.text || tr("rsb.sidechat.emptyReply");
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        replyText = `${tr("rsb.sidechat.fallbackPrefix")}: ${reason}`;
      }
    } else {
      replyText = `[${tr("app.title")} Side Chat · ${key}] 已收到旁白提问：「${clean}」。当前分析独立于主会话上下文，可直接继续主任务而不会污染对话历史。`;
    }
    const assistantMsg: SideChatMessage = {
      id: `sc-a-${Date.now() + 1}`,
      role: "assistant",
      content: replyText,
      createdAt: "刚刚",
    };
    sideChatByWorkspace.update((map) => ({
      ...map,
      [key]: [...(map[key] ?? []), assistantMsg],
    }));
  } finally {
    sideChatBusy.set(false);
  }
}

/** Pure helper generating a kebab-case slug and structured SKILL.md draft from a Solo session. */
export function buildSkillDraftFromSession(
  sessionTitle: string,
  goal: string | null | undefined,
  messages: ReadonlyArray<{ role: string; content: string }>,
): { name: string; content: string } {
  const asciiSlug = sessionTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")
    .slice(0, 48);
  const name = asciiSlug || "learned-session-skill";
  const cleanTitle = sessionTitle.trim() || "Session Workflow";
  const cleanGoal = (goal ?? "").trim();

  const highlights = messages
    .filter((m) => m.content && m.content.trim())
    .slice(-4)
    .map((m, idx) => {
      const firstLine = m.content
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.length > 0 && !l.startsWith("```")) ?? "";
      const clipped = firstLine.length > 140 ? `${firstLine.slice(0, 140)}…` : firstLine;
      const roleTag = m.role === "user" ? "Operator" : "Assistant";
      return `${idx + 1}. **${roleTag}**: ${clipped}`;
    });

  const description = cleanGoal || `Reusable workflow distilled from "${cleanTitle}"`;
  const lines = [
    "---",
    `name: ${name}`,
    `description: ${description.replace(/\n/g, " ")}`,
    "---",
    "",
    `# ${cleanTitle}`,
    "",
    "## When to Use",
    cleanGoal
      ? `- Apply when working on: ${cleanGoal}`
      : "- Apply when repeating the engineering workflow verified in this session.",
    "",
    "## Distilled Steps",
    ...(highlights.length
      ? highlights
      : ["1. Inspect workspace constraints and verify protocol invariants.", "2. Run automated checks before completing."]),
    "",
    "## Verification",
    "- Confirm type-checking and automated tests pass cleanly before finishing.",
  ];

  return { name, content: lines.join("\n") };
}

export function openLearnSkillModal(
  sessionTitle: string,
  goal: string | null | undefined,
  messages: ReadonlyArray<{ role: string; content: string }>,
): void {
  const draft = buildSkillDraftFromSession(sessionTitle, goal, messages);
  learnSkillNameDraft.set(draft.name);
  learnSkillBodyDraft.set(draft.content);
  learnSkillModalOpen.set(true);
}

export function closeLearnSkillModal(): void {
  learnSkillModalOpen.set(false);
}

export const focusedBackgroundTaskId = signal<string | null>(null);

/** Focuses a specific subagent run (expanding it) or background task in the Right Sidebar. */
export function focusRightSidebarTask(tab: "subagents" | "tasks", taskId: string): void {
  if (!taskId) return;
  if (tab === "subagents") {
    subagentRuns.update((list) =>
      list.map((item) => (item.id === taskId ? { ...item, expanded: true } : item)),
    );
  } else {
    focusedBackgroundTaskId.set(taskId);
  }
}

export function resetRightSidebarExtrasDemo(): void {
  subagentRuns.set(DEFAULT_SUBAGENT_RUNS.map((r) => ({ ...r })));
  backgroundTasks.set(DEFAULT_BACKGROUND_TASKS.map((t) => ({ ...t })));
  focusedBackgroundTaskId.set(null);
  sideChatByWorkspace.set({});
  sideChatDraft.set("");
  learnSkillModalOpen.set(false);
}

/** Clears demo seed entries when signing in to a live Control Plane session. */
export function clearExtrasForRealMode(): void {
  subagentRuns.set([]);
  backgroundTasks.set([]);
  focusedBackgroundTaskId.set(null);
  sideChatByWorkspace.set({});
  sideChatDraft.set("");
  learnSkillModalOpen.set(false);
  learnSkillNameDraft.set("");
  learnSkillBodyDraft.set("");
}
