/**
 * Dual-source workflow progress tree merge model (M4 Batch 3).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/background-tasks/workflowProgressModel.ts`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/background-tasks/WorkflowProgressTree.tsx:33-70`
 */
import type { IconName } from "../../../components/Icon";
import type { BackgroundTaskItem } from "../../../state/rightSidebarExtrasStore";

export interface WorkflowProgressEventEntry {
  type: "workflow_phase" | "workflow_agent";
  title?: string;
  index?: number;
  agentId?: string;
  label?: string;
  phaseTitle?: string;
  phaseIndex?: number;
  state?: string;
  model?: string;
  attempt?: number;
  lastToolName?: string;
  lastToolSummary?: string;
  resultPreview?: string;
  durationMs?: number;
  error?: string;
}

export interface WorkflowFileAgentSnapshot {
  agentId?: string;
  label?: string;
  phaseTitle?: string;
  phaseIndex?: number;
  state?: string;
  model?: string;
  attempt?: number;
  lastToolName?: string;
  lastToolSummary?: string;
  resultPreview?: string;
  durationMs?: number;
  error?: string;
}

export interface WorkflowFileSnapshot {
  status?: string;
  agentCount?: number;
  totalTokens?: number;
  totalToolCalls?: number;
  durationMs?: number;
  logs?: string[];
  phases?: Array<{ title: string; index?: number; detail?: string }>;
  agents?: WorkflowFileAgentSnapshot[];
}

export interface WorkflowTreeAgentRow {
  key: string;
  label: string;
  state: string;
  model?: string;
  attempt?: number;
  lastToolName?: string;
  lastToolSummary?: string;
  resultPreview?: string;
  durationMs?: number;
  error?: string;
}

export interface WorkflowTreeGroup {
  title: string | null;
  detail?: string;
  agents: WorkflowTreeAgentRow[];
}

export interface WorkflowTreeModel {
  aggregate: {
    agentCount?: number;
    status: string;
    totalTokens?: number;
    totalToolCalls?: number;
    durationMs?: number;
  };
  logs: string[];
  groups: WorkflowTreeGroup[];
}

const TERMINAL_TASK_STATUSES = new Set(["completed", "failed", "stopped"]);
const CORRECTABLE_AGENT_STATES = new Set([
  "start",
  "progress",
  "running",
  "in_progress",
  "queued",
  "pending",
]);
const TERMINAL_FILE_STATUSES = new Set([
  "completed",
  "failed",
  "stopped",
  "killed",
  "done",
  "error",
]);

/** Upstream `workflowProgressModel.ts:97-99`. */
export function isTerminalWorkflowFileStatus(status: string | undefined): boolean {
  return status !== undefined && TERMINAL_FILE_STATUSES.has(status);
}

/** Upstream `workflowProgressModel.ts:106-113`. */
export function fileStatusToTaskStatus(
  status: string | undefined,
): "completed" | "failed" | "stopped" | null {
  if (status === "done" || status === "completed") return "completed";
  if (status === "failed" || status === "error") return "failed";
  if (status === "stopped" || status === "killed") return "stopped";
  return null;
}

/** Upstream `WorkflowProgressTree.tsx:33-51`. */
export function workflowAgentRowIconName(state: string): IconName {
  switch (state) {
    case "done":
    case "completed":
      return "check-circle-2";
    case "failed":
    case "error":
      return "circle-alert";
    case "stopped":
    case "killed":
      return "circle-stop";
    case "queued":
    case "pending":
    case "start":
      return "circle-dashed";
    default:
      return "loader-circle";
  }
}

/** Upstream `WorkflowProgressTree.tsx:55-70`: `'start'` is queued (not spinning) to match strip cell. */
export function isWorkflowAgentRowSpinning(state: string): boolean {
  switch (state) {
    case "done":
    case "completed":
    case "failed":
    case "error":
    case "stopped":
    case "killed":
    case "queued":
    case "pending":
    case "start":
      return false;
    default:
      return true;
  }
}

function collectFilePhaseTitlesByIndex(file: WorkflowFileSnapshot | null): Map<number, string> {
  const map = new Map<number, string>();
  if (!file?.phases) return map;
  file.phases.forEach((phase, idx) => {
    const key = typeof phase.index === "number" ? phase.index : idx;
    if (phase.title && !map.has(key)) map.set(key, phase.title);
  });
  return map;
}

function resolveFilePhaseTitle(
  agent: WorkflowFileAgentSnapshot,
  titleByIndex: ReadonlyMap<number, string>,
): string | undefined {
  return (
    agent.phaseTitle ??
    (typeof agent.phaseIndex === "number" ? titleByIndex.get(agent.phaseIndex) : undefined)
  );
}

function fileAgentKey(label: string, phaseTitle: string | undefined): string {
  return `${label}\u0000${phaseTitle ?? ""}`;
}

interface FileAgentIndex {
  byAgentId: Map<string, WorkflowFileAgentSnapshot>;
  byLabelPhase: Map<string, WorkflowFileAgentSnapshot>;
}

/** Upstream `workflowProgressModel.ts:331-343`: dual O(1) index (`agentId` primary, `label\0phaseTitle` fallback). */
function indexFileAgents(file: WorkflowFileSnapshot): FileAgentIndex {
  const byAgentId = new Map<string, WorkflowFileAgentSnapshot>();
  const byLabelPhase = new Map<string, WorkflowFileAgentSnapshot>();
  const titleByIndex = collectFilePhaseTitlesByIndex(file);
  for (const agent of file.agents ?? []) {
    if (agent.agentId && !byAgentId.has(agent.agentId)) byAgentId.set(agent.agentId, agent);
    const label = agent.label ?? agent.agentId ?? "";
    const key = fileAgentKey(label, resolveFilePhaseTitle(agent, titleByIndex));
    if (label && !byLabelPhase.has(key)) byLabelPhase.set(key, agent);
  }
  return { byAgentId, byLabelPhase };
}

/**
 * Upstream `workflowProgressModel.ts:350-379`:
 * Terminal backfill adopts file's terminal state when the live stream stopped on a non-terminal state,
 * preventing actually-completed agents from being falsely marked red `error`.
 */
function backfillRowFromFile(
  row: WorkflowTreeAgentRow,
  agentId: string | undefined,
  phaseTitle: string | undefined,
  fileIndex: FileAgentIndex,
): void {
  const match =
    (agentId ? fileIndex.byAgentId.get(agentId) : undefined) ??
    fileIndex.byLabelPhase.get(fileAgentKey(row.label, phaseTitle));
  if (!match) return;
  if (
    CORRECTABLE_AGENT_STATES.has(row.state) &&
    typeof match.state === "string" &&
    match.state.length > 0 &&
    !CORRECTABLE_AGENT_STATES.has(match.state)
  ) {
    row.state = match.state;
  }
  if (row.model === undefined && match.model !== undefined) row.model = match.model;
  if (row.attempt === undefined && match.attempt !== undefined) row.attempt = match.attempt;
  if (row.lastToolName === undefined && match.lastToolName !== undefined) {
    row.lastToolName = match.lastToolName;
  }
  if (row.lastToolSummary === undefined && match.lastToolSummary !== undefined) {
    row.lastToolSummary = match.lastToolSummary;
  }
  if (row.resultPreview === undefined && match.resultPreview !== undefined) {
    row.resultPreview = match.resultPreview;
  }
  if (row.durationMs === undefined && match.durationMs !== undefined) {
    row.durationMs = match.durationMs;
  }
  if (row.error === undefined && match.error !== undefined) row.error = match.error;
}

/**
 * Upstream `workflowProgressModel.ts:115-169`:
 * Merges live `entries` stream + persisted `fileProgress` snapshot with terminal-state backfill &
 * correction so ended workflows adopt file conclusions and never leave queued/running rows spinning forever.
 */
export function buildWorkflowTreeModel(input: {
  entries?: readonly WorkflowProgressEventEntry[];
  fileProgress?: WorkflowFileSnapshot | null;
  taskStatus: "running" | "completed" | "failed" | "stopped";
  usage?: { totalTokens?: number; toolUses?: number; durationMs?: number };
}): WorkflowTreeModel | null {
  const { entries, fileProgress, taskStatus, usage } = input;
  const hasEntries = Array.isArray(entries) && entries.length > 0;
  const file = fileProgress ?? null;
  if (!hasEntries && !file) return null;

  const isTerminal =
    TERMINAL_TASK_STATUSES.has(taskStatus) || isTerminalWorkflowFileStatus(file?.status);
  const detailByTitle = new Map<string, string>();
  for (const phase of file?.phases ?? []) {
    if (phase.title && phase.detail && !detailByTitle.has(phase.title)) {
      detailByTitle.set(phase.title, phase.detail);
    }
  }

  let groups: WorkflowTreeGroup[];
  if (hasEntries) {
    const byPhase = new Map<string, WorkflowTreeAgentRow[]>();
    const titleByPhaseIndex = new Map<number, string>();
    for (const entry of entries) {
      if (entry.type !== "workflow_phase" || !entry.title) continue;
      if (!byPhase.has(entry.title)) byPhase.set(entry.title, []);
      if (typeof entry.index === "number" && !titleByPhaseIndex.has(entry.index)) {
        titleByPhaseIndex.set(entry.index, entry.title);
      }
    }
    const fileIndex = isTerminal && file ? indexFileAgents(file) : null;
    const orphans: WorkflowTreeAgentRow[] = [];
    let ordinal = 0;
    for (const entry of entries) {
      if (entry.type !== "workflow_agent") continue;
      const key = entry.agentId ?? `entry-${ordinal}`;
      ordinal += 1;
      const row: WorkflowTreeAgentRow = {
        key,
        label: entry.label ?? entry.agentId ?? key,
        state: entry.state ?? "queued",
        ...(entry.model !== undefined ? { model: entry.model } : {}),
        ...(entry.attempt !== undefined ? { attempt: entry.attempt } : {}),
        ...(entry.lastToolName !== undefined ? { lastToolName: entry.lastToolName } : {}),
        ...(entry.lastToolSummary !== undefined ? { lastToolSummary: entry.lastToolSummary } : {}),
        ...(entry.resultPreview !== undefined ? { resultPreview: entry.resultPreview } : {}),
        ...(entry.durationMs !== undefined ? { durationMs: entry.durationMs } : {}),
        ...(entry.error !== undefined ? { error: entry.error } : {}),
      };
      const resolvedPhase =
        entry.phaseTitle ??
        (typeof entry.phaseIndex === "number" ? titleByPhaseIndex.get(entry.phaseIndex) : undefined);
      if (fileIndex) {
        backfillRowFromFile(row, entry.agentId, resolvedPhase, fileIndex);
      }
      if (resolvedPhase && byPhase.has(resolvedPhase)) {
        byPhase.get(resolvedPhase)!.push(row);
      } else if (resolvedPhase) {
        byPhase.set(resolvedPhase, [row]);
      } else {
        orphans.push(row);
      }
    }
    groups = [];
    for (const [title, agents] of byPhase.entries()) {
      if (agents.length > 0) {
        groups.push({ title, detail: detailByTitle.get(title), agents });
      }
    }
    if (orphans.length > 0) {
      groups.push({ title: null, agents: orphans });
    }
  } else {
    const byPhase = new Map<string, WorkflowTreeAgentRow[]>();
    const titleByIndex = collectFilePhaseTitlesByIndex(file);
    for (const phase of file?.phases ?? []) {
      if (phase.title && !byPhase.has(phase.title)) byPhase.set(phase.title, []);
    }
    const orphans: WorkflowTreeAgentRow[] = [];
    (file?.agents ?? []).forEach((agent, idx) => {
      const key = agent.agentId ?? `file-${idx}`;
      const row: WorkflowTreeAgentRow = {
        key,
        label: agent.label ?? agent.agentId ?? key,
        state: agent.state ?? "queued",
        ...(agent.model !== undefined ? { model: agent.model } : {}),
        ...(agent.attempt !== undefined ? { attempt: agent.attempt } : {}),
        ...(agent.lastToolName !== undefined ? { lastToolName: agent.lastToolName } : {}),
        ...(agent.lastToolSummary !== undefined ? { lastToolSummary: agent.lastToolSummary } : {}),
        ...(agent.resultPreview !== undefined ? { resultPreview: agent.resultPreview } : {}),
        ...(agent.durationMs !== undefined ? { durationMs: agent.durationMs } : {}),
        ...(agent.error !== undefined ? { error: agent.error } : {}),
      };
      const resolvedPhase = resolveFilePhaseTitle(agent, titleByIndex);
      if (resolvedPhase && byPhase.has(resolvedPhase)) {
        byPhase.get(resolvedPhase)!.push(row);
      } else if (resolvedPhase) {
        byPhase.set(resolvedPhase, [row]);
      } else {
        orphans.push(row);
      }
    });
    groups = [];
    for (const [title, agents] of byPhase.entries()) {
      if (agents.length > 0) {
        groups.push({ title, detail: detailByTitle.get(title), agents });
      }
    }
    if (orphans.length > 0) {
      groups.push({ title: null, agents: orphans });
    }
  }

  if (isTerminal) {
    for (const group of groups) {
      for (const row of group.agents) {
        if (CORRECTABLE_AGENT_STATES.has(row.state)) {
          row.state = "error";
        }
      }
    }
  }

  const agentRowCount = groups.reduce((acc, g) => acc + g.agents.length, 0);
  const fileStatus = file?.status;
  return {
    aggregate: {
      agentCount:
        file?.agentCount !== undefined ? Math.max(file.agentCount, agentRowCount) : agentRowCount,
      status:
        fileStatus !== undefined && TERMINAL_FILE_STATUSES.has(fileStatus)
          ? fileStatus
          : taskStatus,
      totalTokens: file?.totalTokens ?? usage?.totalTokens,
      totalToolCalls: file?.totalToolCalls ?? usage?.toolUses,
      durationMs: file?.durationMs ?? usage?.durationMs,
    },
    logs: file?.logs ?? [],
    groups,
  };
}

/** Projects a `BackgroundTaskItem`'s `workflowSteps` into a `WorkflowTreeModel` for `WorkflowProgressTree`. */
export function buildWorkflowTreeFromBackgroundTask(
  task: BackgroundTaskItem,
): WorkflowTreeModel | null {
  if (task.kind !== "workflow" || !task.workflowSteps || task.workflowSteps.length === 0) {
    return null;
  }
  const agents: WorkflowFileAgentSnapshot[] = task.workflowSteps.map((s, idx) => ({
    agentId: `${task.id}:step:${idx}`,
    label: s.step,
    state: s.status,
  }));
  return buildWorkflowTreeModel({
    fileProgress: {
      status: task.status,
      agentCount: agents.length,
      agents,
    },
    taskStatus: task.status,
  });
}
