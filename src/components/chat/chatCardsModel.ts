/**
 * chatCardsModel — pure, UI-independent data models, formatting helpers, and state
 * reducers for M2 Batch 4 chat cards:
 *   - TodoListCard / InlinePlanCard (upstream components/chat/TodoListCard.tsx)
 *   - GeneratedFilesCard (upstream components/chat/GeneratedFilesCard.tsx & lib/generatedFiles.ts)
 *   - AgentTaskCard / WorkflowAgentStrip (upstream components/chat/AgentTaskCard.tsx,
 *     lib/modelShortLabel.ts, workflowProgressModel.ts)
 *   - SessionHandoffCard (upstream components/chat/SessionHandoffCard.tsx & lib/sessionId.ts)
 *   - SystemCard (upstream components/chat/SystemCard.tsx & lib/autoResumePresentation.ts)
 *   - McpAppCard (upstream components/chat/McpAppCard.tsx)
 *
 * AWB red-line compliance:
 *   - Never emits or labels the excluded "pi" engine.
 *   - Excludes IM bot HookTaskCard completely.
 */
import type { SoloTodoItem } from "../../agent/types";
import type { AgentEngine, SoloMessage, SoloToolCall } from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. TodoListCard / InlinePlanCard (upstream TodoListCard.tsx:180-184, 333-345)
// ---------------------------------------------------------------------------

export interface TodoProgressSummary {
  completed: number;
  total: number;
  allDone: boolean;
  currentIndex: number;
  currentStep: number;
  stepProgress: number;
  percent: number;
  summary: string;
}

export function computeTodoProgress(todos: readonly SoloTodoItem[]): TodoProgressSummary {
  const total = todos.length;
  if (total === 0) {
    return {
      completed: 0,
      total: 0,
      allDone: false,
      currentIndex: 0,
      currentStep: 0,
      stepProgress: 0,
      percent: 0,
      summary: "",
    };
  }
  const completed = todos.filter((todo) => todo.status === "completed").length;
  const allDone = completed >= total;
  const activeIndex = todos.findIndex((todo) => todo.status === "in_progress");
  const pendingIndex = todos.findIndex((todo) => todo.status === "pending");
  const currentIndex =
    activeIndex >= 0
      ? activeIndex
      : pendingIndex >= 0
        ? pendingIndex
        : Math.min(completed, total - 1);
  const currentStep = allDone ? total : currentIndex + 1;
  const stepProgress = total > 0 ? currentStep / total : 0;
  const percent = total > 0 ? (completed / total) * 100 : 0;
  const activeItem = activeIndex >= 0 ? todos[activeIndex] : undefined;
  const summary = activeItem?.content ?? todos[total - 1]?.content ?? "";
  return {
    completed,
    total,
    allDone,
    currentIndex,
    currentStep,
    stepProgress,
    percent,
    summary,
  };
}

/** Stable signature for a todo list snapshot so dismissing a pill hides only that snapshot. */
export function todoSnapshotSignature(todos: readonly SoloTodoItem[]): string {
  return todos.map((t) => `${t.id}:${t.status}:${t.content}`).join("\u001f");
}

/**
 * Static vector ProgressRing SVG data URI matching upstream TodoListCard.tsx:54-104.
 * No continuous spin animation — conveys step position, not loading.
 */
export function buildProgressRingSvgDataUri(params: {
  progress: number;
  strokeColor: string;
  trackColor: string;
  size?: number;
  strokeWidth?: number;
}): string {
  const size = params.size ?? 16;
  const strokeWidth = params.strokeWidth ?? 2;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(params.progress) ? params.progress : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);
  const half = size / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${half}" cy="${half}" r="${radius.toFixed(3)}" fill="none" stroke="${params.trackColor}" stroke-width="${strokeWidth}" opacity="0.45"/>` +
    `<circle cx="${half}" cy="${half}" r="${radius.toFixed(3)}" fill="none" stroke="${params.strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-dasharray="${circumference.toFixed(3)}" stroke-dashoffset="${dashOffset.toFixed(3)}" transform="rotate(-90 ${half} ${half})"/>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// ---------------------------------------------------------------------------
// 2. GeneratedFilesCard (upstream GeneratedFilesCard.tsx & lib/generatedFiles.ts)
// ---------------------------------------------------------------------------

/** Upstream GeneratedFilesCard.tsx:576 collapse threshold (~2 rows of chips). */
export const MAX_VISIBLE_FILES = 6;
/** Upstream GeneratedFilesCard.tsx:380 clock jitter slack for command-derived mtimes. */
export const TURN_START_SLACK_MS = 120_000;

export type DocumentArtifactFormat = "pdf" | "docx" | "pptx" | "xlsx";

export interface DocumentArtifactSummary {
  kind: "pages" | "slides" | "sheets" | "rows" | "bytes";
  value: number;
}

export type DocumentArtifactPreview =
  | {
      kind: "sheet";
      rows: string[][];
      hasHeader: boolean;
    }
  | {
      kind: "slide";
      title?: string;
      subtitle?: string;
    };

export interface DocumentArtifactMetadata {
  format: DocumentArtifactFormat;
  title?: string;
  subtitle?: string;
  theme?: "light" | "dark" | "navy";
  cover?: boolean;
  summary?: DocumentArtifactSummary;
  preview?: DocumentArtifactPreview;
}

export interface GeneratedFileRef {
  path: string;
  name: string;
  source: "tool" | "command";
  ready?: boolean;
  artifact?: DocumentArtifactMetadata;
  artifactConfirmed?: boolean;
}

export interface GeneratedFileStat {
  kind: "dir" | "file" | "missing";
  birthtimeMs?: number;
  mtimeMs?: number;
}

/** Exact port of upstream GeneratedFilesCard.tsx:60-71. */
export function formatArtifactSummaryValue(
  summary: DocumentArtifactSummary | undefined,
): number | string {
  if (!summary || summary.kind !== "bytes") return summary?.value ?? "";
  const units = ["B", "KB", "MB", "GB"];
  let value = summary.value;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

/** Exact port of upstream GeneratedFilesCard.tsx:394-413. */
export function isLocalGeneratedFileInTurn(
  file: GeneratedFileRef,
  stat: GeneratedFileStat,
  turnStartMs: number | null,
  turnEndMs: number | null,
): boolean {
  if (stat.kind !== "file" || turnStartMs === null) return false;
  const birthtimeMs =
    typeof stat.birthtimeMs === "number" && stat.birthtimeMs > 0 ? stat.birthtimeMs : null;
  const confirmedArtifactOverwrite = file.artifactConfirmed === true;
  const ts = confirmedArtifactOverwrite
    ? stat.mtimeMs
    : file.source === "tool"
      ? birthtimeMs
      : (birthtimeMs ?? stat.mtimeMs);
  const lowerBound = file.source === "tool" ? turnStartMs : turnStartMs - TURN_START_SLACK_MS;
  return typeof ts === "number" && ts >= lowerBound && (turnEndMs === null || ts < turnEndMs);
}

function artifactVisibleSignature(artifact: DocumentArtifactMetadata | undefined): string {
  if (!artifact) return "";
  const preview = artifact.preview ? JSON.stringify(artifact.preview) : "";
  return [
    artifact.format,
    artifact.title ?? "",
    artifact.subtitle ?? "",
    artifact.theme ?? "",
    artifact.cover === undefined ? "" : artifact.cover ? "1" : "0",
    artifact.summary?.kind ?? "",
    String(artifact.summary?.value ?? ""),
    preview,
  ].join("\t");
}

export function generatedFileVisibleSignature(file: GeneratedFileRef): string {
  return [
    file.path,
    file.source,
    file.artifactConfirmed ? "1" : "0",
    artifactVisibleSignature(file.artifact),
  ].join("\t");
}

export function isGeneratedFileStatable(
  file: GeneratedFileRef,
  turnEndMs: number | null,
  turnSealed = false,
): boolean {
  return file.ready !== false || turnEndMs !== null || turnSealed;
}

export function generatedFilesCheckKey(
  files: readonly GeneratedFileRef[],
  turnStartMs: number | null,
  turnEndMs: number | null,
  turnSealed = false,
): string {
  return [
    String(turnStartMs ?? ""),
    String(turnEndMs ?? ""),
    turnSealed ? "1" : "0",
    ...files
      .filter((file) => isGeneratedFileStatable(file, turnEndMs, turnSealed))
      .map((file) => generatedFileVisibleSignature(file)),
  ].join("\0");
}

export function retainVisibleGeneratedFiles(
  previous: GeneratedFileRef[] | null,
  nextCandidates: readonly GeneratedFileRef[],
  options?: { dropMissing?: boolean },
): GeneratedFileRef[] | null {
  if (!previous || previous.length === 0) return previous;
  const dropMissing = options?.dropMissing === true;
  const nextByPath = new Map(nextCandidates.map((file) => [file.path, file]));
  const kept: GeneratedFileRef[] = [];
  let changed = false;
  for (const file of previous) {
    const next = nextByPath.get(file.path);
    if (!next) {
      if (dropMissing) {
        changed = true;
        continue;
      }
      kept.push(file);
      continue;
    }
    if (generatedFileVisibleSignature(next) !== generatedFileVisibleSignature(file)) {
      changed = true;
      kept.push(next);
    } else {
      kept.push(file);
    }
  }
  if (kept.length !== previous.length) changed = true;
  return changed ? kept : previous;
}

export function planGeneratedFilesVisibility(input: {
  previousVisible: GeneratedFileRef[] | null;
  candidates: readonly GeneratedFileRef[];
  turnEndMs: number | null;
  envChanged: boolean;
  turnWindowChanged: boolean;
  forceRestat?: boolean;
  turnSealed?: boolean;
}): { visible: GeneratedFileRef[] | null; toStat: GeneratedFileRef[] } {
  const turnSealed = input.turnSealed === true;
  const statable = input.candidates.filter((file) =>
    isGeneratedFileStatable(file, input.turnEndMs, turnSealed),
  );
  if (input.envChanged) {
    return { visible: null, toStat: statable };
  }
  const previousPaths = new Set((input.previousVisible ?? []).map((file) => file.path));
  const hasIncomingReplacement = statable.some((file) => !previousPaths.has(file.path));
  const visible = retainVisibleGeneratedFiles(input.previousVisible, input.candidates, {
    dropMissing: input.turnEndMs !== null || turnSealed || !hasIncomingReplacement,
  });
  if (input.turnWindowChanged || input.forceRestat) {
    return { visible, toStat: statable };
  }
  const confirmedPaths = new Set((input.previousVisible ?? []).map((file) => file.path));
  return {
    visible,
    toStat: statable.filter((file) => !confirmedPaths.has(file.path)),
  };
}

export function fileBasename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}

/** Exact port of upstream lib/generatedFiles.ts:103-111. */
export function isExplicitFailedToolResult(content: string | undefined): boolean {
  if (!content) return false;
  if (content.includes("<tool_use_error>")) return true;
  if (!/^\s*\{/.test(content)) return false;
  try {
    const parsed = JSON.parse(content) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    const rec = parsed as Record<string, unknown>;
    if (rec.ok === false || rec.success === false) return true;
    const status = typeof rec.status === "string" ? rec.status.toLowerCase() : "";
    return status === "error" || status === "failed" || status === "failure";
  } catch {
    return false;
  }
}

function normalizedDocToolLeaf(toolName: string): string | null {
  const normalized = toolName.trim().toLowerCase().replace(/^mcp__/, "mcp:").replace(/__/g, ":");
  const leaf = normalized.split(":").pop() ?? normalized;
  return /^(make_docx|make_pptx|make_xlsx|render_pdf)$/.test(leaf) ? leaf : null;
}

/**
 * Derive created/generated file chips from file-creating SoloToolCalls when the message
 * does not already carry an explicit `generatedFiles` list.
 * Follows upstream generatedFiles.ts semantics: Write / create / document-maker tools count;
 * Read / Edit / Grep / Glob and explicitly failed tool results do not.
 */
export function deriveGeneratedFilesFromToolCalls(
  toolCalls: readonly SoloToolCall[] | undefined,
): GeneratedFileRef[] {
  if (!toolCalls || toolCalls.length === 0) return [];
  const seen = new Set<string>();
  const out: GeneratedFileRef[] = [];
  for (const tc of toolCalls) {
    const lower = tc.name.trim().toLowerCase();
    const docLeaf = normalizedDocToolLeaf(tc.name);
    const isCreateTool =
      lower === "write" ||
      lower === "create_file" ||
      lower === "write_file" ||
      docLeaf !== null;
    if (!isCreateTool) continue;
    if (isExplicitFailedToolResult(tc.output)) continue;
    const rawPath = tc.summary.trim().replace(/^["'`]|["'`]$/g, "");
    if (!rawPath || rawPath.includes("\n")) continue;
    const dedupKey = /^[a-zA-Z]:[\\/]|\\/.test(rawPath) ? rawPath.toLowerCase() : rawPath;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const name = fileBasename(rawPath);
    const artifact = docLeaf ? inferDocumentArtifactFromToolName(docLeaf, name) : undefined;
    out.push({
      path: rawPath,
      name,
      source: "tool",
      ready: true,
      ...(artifact ? { artifact } : {}),
    });
  }
  return out;
}

function inferDocumentArtifactFromToolName(
  docLeaf: string,
  fileName: string,
): DocumentArtifactMetadata | undefined {
  if (docLeaf === "make_docx") return { format: "docx", title: fileName };
  if (docLeaf === "make_pptx") return { format: "pptx", title: fileName };
  if (docLeaf === "make_xlsx") return { format: "xlsx", title: fileName };
  if (docLeaf === "render_pdf") return { format: "pdf", title: fileName };
  return undefined;
}

export type FileTypeIconName =
  | "file-spreadsheet"
  | "presentation"
  | "file-image"
  | "file-video"
  | "file-audio"
  | "file-archive"
  | "file-code"
  | "file-text"
  | "file";

export function classifyFileTypeIcon(fileName: string): FileTypeIconName {
  const lower = fileName.toLowerCase();
  if (/\.(xlsx|xls|csv|tsv)$/.test(lower)) return "file-spreadsheet";
  if (/\.(pptx|ppt|key)$/.test(lower)) return "presentation";
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/.test(lower)) return "file-image";
  if (/\.(mp4|mov|webm|mkv|avi)$/.test(lower)) return "file-video";
  if (/\.(mp3|wav|ogg|m4a|flac|aac)$/.test(lower)) return "file-audio";
  if (/\.(zip|tar|gz|tgz|bz2|7z|rar)$/.test(lower)) return "file-archive";
  if (
    /\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|java|kt|c|cpp|h|hpp|cs|rb|php|sh|bash|zsh|json|yaml|yml|toml|html|css|scss|sql|xml)$/.test(
      lower,
    )
  ) {
    return "file-code";
  }
  if (/\.(md|mdx|txt|pdf|docx?|rtf|log)$/.test(lower)) return "file-text";
  return "file";
}

// ---------------------------------------------------------------------------
// 3. AgentTaskCard & WorkflowAgentStrip (upstream AgentTaskCard.tsx, modelShortLabel.ts)
// ---------------------------------------------------------------------------

/** Upstream AgentTaskCard.tsx:53 effort badge whitelist. */
export const EFFORT_BADGE_LEVELS: ReadonlySet<string> = new Set([
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
]);

/** Upstream AgentTaskCard.tsx:437 compact card strip cap. */
export const WORKFLOW_STRIP_MAX_VISIBLE = 40;

export type AgentTaskCardStatus = "running" | "completed" | "failed" | "stopped";
export type WorkflowAgentVisualState = "done" | "running" | "failed" | "queued";

export interface WorkflowAgentProgressEntry {
  type: "workflow_agent" | "phase" | "log";
  state?: string;
  label?: string;
  phaseTitle?: string;
}

export interface AgentTaskCardData {
  taskId: string;
  provider: AgentEngine;
  taskType?: "local_agent" | "remote_agent" | "local_bash" | "local_workflow";
  status: AgentTaskCardStatus;
  title?: string;
  workflowName?: string;
  model?: string | null;
  reasoningEffort?: string;
  usage?: {
    totalTokens?: number;
    toolUses?: number;
    durationMs?: number;
  };
  workflowProgress?: WorkflowAgentProgressEntry[];
}

function capAscii(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1).toLowerCase();
}

/** Exact port of upstream lib/modelShortLabel.ts:49-78. */
export function formatModelShortLabel(modelId: string | undefined | null): string {
  if (typeof modelId !== "string") return "";
  let id = modelId.trim();
  if (!id) return "";

  id = id.replace(/\[1m\]$/i, "");
  id = id.replace(/-\d{8}$/, "");
  id = id
    .replace(/^us\.anthropic\./i, "")
    .replace(/^anthropic\./i, "")
    .replace(/^codex\//i, "");

  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/i.exec(id);
  if (claude) {
    return claude[3]
      ? `${capAscii(claude[1])} ${claude[2]}.${claude[3]}`
      : `${capAscii(claude[1])} ${claude[2]}`;
  }

  const gpt = /^gpt-([\d.]+)(?:-(mini|nano))?$/i.exec(id);
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${capAscii(gpt[2])}` : ""}`;

  return id
    .split("-")
    .filter(Boolean)
    .map((seg) => capAscii(seg))
    .join(" ");
}

/** Exact port of upstream workflowProgressModel.ts:106-113. */
export function fileStatusToTaskStatus(
  status: string | undefined,
): "completed" | "failed" | "stopped" | null {
  if (status === "done" || status === "completed") return "completed";
  if (status === "failed" || status === "error") return "failed";
  if (status === "stopped" || status === "killed") return "stopped";
  return null;
}

/** Exact port of upstream workflowProgressModel.ts:391-407. */
export function workflowAgentVisualState(state: string | undefined): WorkflowAgentVisualState {
  switch (state) {
    case "done":
    case "completed":
      return "done";
    case "running":
    case "progress":
    case "in_progress":
      return "running";
    case "error":
    case "failed":
    case "stopped":
    case "killed":
      return "failed";
    default:
      return "queued";
  }
}

export interface WorkflowProgressSummary {
  phase?: string;
  done: number;
  total: number;
}

/** Exact port of upstream AgentTaskCard.tsx:338-356. */
export function summarizeWorkflowProgress(
  entries: readonly WorkflowAgentProgressEntry[] | undefined,
): WorkflowProgressSummary | null {
  if (!entries || entries.length === 0) return null;
  let total = 0;
  let done = 0;
  let phase: string | undefined;
  for (const entry of entries) {
    if (entry.type !== "workflow_agent") continue;
    total += 1;
    const visual = workflowAgentVisualState(entry.state);
    if (visual === "done" || visual === "failed") {
      done += 1;
    } else if (visual === "running" && entry.phaseTitle) {
      phase = entry.phaseTitle;
    }
  }
  return total > 0 ? { phase, done, total } : null;
}

export function compactCardText(text: string | undefined, max = 96): string | undefined {
  if (!text) return undefined;
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (!oneLine) return undefined;
  if (oneLine.length <= max) return oneLine;
  return `${oneLine.slice(0, max - 1)}…`;
}

/** Formats duration matching upstream sessionDurationFormat.ts & AgentTaskCard.tsx:100-104. */
export function formatTaskDuration(
  ms: number | undefined,
  opts?: {
    minimumSeconds?: number;
    formatLong?: (parts: { days: number; hours: number; minutes: number }) => string;
  },
): string | undefined {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return undefined;
  if (ms < 1000 && opts?.minimumSeconds === undefined) return `${Math.round(ms)}ms`;
  const totalSeconds = Math.max(opts?.minimumSeconds ?? 0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) return seconds > 0 ? `${totalMinutes}m ${seconds}s` : `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (opts?.formatLong) {
    return opts.formatLong({ days, hours, minutes });
  }
  return days > 0 ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m`;
}

export function formatShellDuration(
  ms: number,
  formatLong?: (parts: { days: number; hours: number; minutes: number }) => string,
): string {
  if (!Number.isFinite(ms) || ms < 0) return "0ms";
  return ms >= 3_600_000
    ? (formatTaskDuration(ms, { formatLong }) ?? `${Math.round(ms)}ms`)
    : `${Math.round(ms)}ms`;
}

export function formatCompactionDuration(
  ms: number,
  formatLong?: (parts: { days: number; hours: number; minutes: number }) => string,
): string {
  if (!Number.isFinite(ms) || ms < 0) return "0.0s";
  return ms >= 3_600_000
    ? (formatTaskDuration(ms, { formatLong }) ?? `${(ms / 1000).toFixed(1)}s`)
    : `${(ms / 1000).toFixed(1)}s`;
}

// ---------------------------------------------------------------------------
// 4. SessionHandoffCard (upstream SessionHandoffCard.tsx & lib/sessionId.ts)
// ---------------------------------------------------------------------------

export interface SessionHandoffCardData {
  sessionId: string;
  title: string | null;
  wake: "resumed" | "already-active" | "created";
  lastActive: string | null;
  dispatcherSessionId?: string;
  dispatcherTitle?: string | null;
}

const MS_MINUTE = 60_000;
const MS_HOUR = 60 * MS_MINUTE;
const MS_DAY = 24 * MS_HOUR;

/** Exact port of upstream lib/sessionId.ts:8-11. */
export function shortSessionId(sessionId: string): string {
  if (sessionId.length <= 13) return sessionId;
  return `${sessionId.slice(0, 8)}…${sessionId.slice(-4)}`;
}

export type HandoffLastActiveResult =
  | { key: "justNow" | "recently" }
  | { key: "minutesOne" | "minutesOther" | "hoursOne" | "hoursOther" | "daysOne" | "daysOther"; count: number };

/** Exact port of upstream SessionHandoffCard.tsx:57-75. */
export function classifyHandoffLastActive(
  lastActiveIso: string,
  nowMs = Date.now(),
): HandoffLastActiveResult {
  const ms = new Date(lastActiveIso).getTime();
  if (Number.isNaN(ms)) return { key: "recently" };
  const delta = Math.max(0, nowMs - ms);
  if (delta < MS_MINUTE) return { key: "justNow" };
  if (delta < MS_HOUR) {
    const count = Math.floor(delta / MS_MINUTE);
    return { key: count === 1 ? "minutesOne" : "minutesOther", count };
  }
  if (delta < MS_DAY) {
    const count = Math.floor(delta / MS_HOUR);
    return { key: count === 1 ? "hoursOne" : "hoursOther", count };
  }
  const count = Math.floor(delta / MS_DAY);
  return { key: count === 1 ? "daysOne" : "daysOther", count };
}

// ---------------------------------------------------------------------------
// 5. SystemCard (upstream SystemCard.tsx & lib/autoResumePresentation.ts)
// ---------------------------------------------------------------------------

export type SystemCardType =
  | "mcp-app"
  | "help"
  | "cost"
  | "context"
  | "pwd"
  | "status"
  | "compact"
  | "cmd"
  | "goal-complete"
  | "goal-resumed"
  | "review"
  | "auto-resume"
  | "auto-resume-pending"
  | "agent-switch";

export interface SystemCardPayload {
  cardType: SystemCardType;
  data?: Record<string, unknown>;
}

export interface HelpCommandItem {
  name: string;
  description?: string;
  source: "desktop" | "agent-builtin" | "user" | "skill";
}

export interface AutoResumeCardInfo {
  error?: string;
  attempt?: number;
  maxAttempts?: number;
  sessionTotal?: number;
  outcome?: "succeeded" | "failed";
}

export interface ContextUsageData {
  categories: Array<{ name: string; tokens: number; color?: string; isDeferred?: boolean }>;
  totalTokens: number;
  maxTokens: number;
  rawMaxTokens: number;
  percentage: number;
  model: string;
  memoryFiles: Array<{ path: string; type: string; tokens: number }>;
  mcpTools: Array<{ name: string; serverName: string; tokens: number; isLoaded?: boolean }>;
  agents: Array<{ agentType: string; source: string; tokens: number }>;
  slashCommands?: { totalCommands: number; includedCommands: number; tokens: number };
  skills?: {
    totalSkills: number;
    includedSkills: number;
    tokens: number;
    skillFrontmatter: Array<{ name: string; source: string; tokens: number }>;
  };
  messageBreakdown?: {
    toolCallTokens: number;
    toolResultTokens: number;
    attachmentTokens: number;
    assistantMessageTokens: number;
    userMessageTokens: number;
  };
  apiUsage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens: number;
    cache_read_input_tokens: number;
  } | null;
}

/** Upstream SystemCard.tsx:1016 English handoff terminator anchor. */
export const ENGLISH_HANDOFF_TERMINATOR_TAIL = "; the user's new message follows ==";

export function isEnglishSourceHandoff(handoff: string): boolean {
  return handoff.trimEnd().endsWith(ENGLISH_HANDOFF_TERMINATOR_TAIL);
}

/** Exact port of upstream SystemCard.tsx:803-812. */
export function summarizeInterruption(detail?: string): string | undefined {
  if (!detail) return undefined;
  const compact = detail
    .replace(/^\s*API Error:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (compact.length === 0) return undefined;
  const firstSentence = compact.split(/(?<=[.。!?！？])\s/)[0] ?? compact;
  return firstSentence.length > 72 ? `${firstSentence.slice(0, 71)}…` : firstSentence;
}

/** Exact port of upstream autoResumePresentation.ts:12-34. */
export function hasInterruptionContext(info: AutoResumeCardInfo): boolean {
  return (
    info.error !== undefined ||
    info.attempt !== undefined ||
    info.maxAttempts !== undefined ||
    info.sessionTotal !== undefined ||
    info.outcome !== undefined
  );
}

export function readAutoResumeInfo(data?: Record<string, unknown>): AutoResumeCardInfo {
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
  return {
    ...(typeof data?.error === "string" && data.error.length > 0 ? { error: data.error } : {}),
    ...(num(data?.attempt) !== undefined ? { attempt: num(data?.attempt) } : {}),
    ...(num(data?.maxAttempts) !== undefined ? { maxAttempts: num(data?.maxAttempts) } : {}),
    ...(num(data?.sessionTotal) !== undefined ? { sessionTotal: num(data?.sessionTotal) } : {}),
    ...(data?.outcome === "succeeded" || data?.outcome === "failed"
      ? { outcome: data.outcome }
      : {}),
  };
}

/** Exact port of upstream SystemCard.tsx:619-634. */
export function fmtPercent(tokens: number, total: number): string {
  if (total <= 0) return "0.0%";
  return `${((tokens / total) * 100).toFixed(1)}%`;
}

export function fmtContextTokens(n: number): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  return String(Math.max(0, Math.round(n)));
}

export function fmtCompactTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.max(0, Math.round(n)));
}

const CONTEXT_CATEGORY_KEY_MAP: Record<string, string> = {
  "System prompt": "systemPrompt",
  "System tools": "systemTools",
  "[ANT-ONLY] System tools": "systemTools",
  "MCP tools": "mcpTools",
  "MCP tools (deferred)": "mcpToolsDeferred",
  "System tools (deferred)": "systemToolsDeferred",
  "Custom agents": "customAgents",
  "Memory files": "memoryFiles",
  Skills: "skills",
  Messages: "messages",
  "Autocompact buffer": "autocompactBuffer",
  "Compact buffer": "compactBuffer",
  "Free space": "freeSpace",
};

export function contextCategoryI18nSuffix(name: string): string | null {
  return CONTEXT_CATEGORY_KEY_MAP[name] ?? null;
}

/**
 * Computes a deterministic local context-usage breakdown for `/context` from active session
 * messages when the node does not push a server-side snapshot.
 */
export function buildLocalContextUsageEstimate(
  messages: readonly SoloMessage[],
  model: string,
  maxTokens = 200_000,
): ContextUsageData {
  let userTokens = 0;
  let assistantTokens = 0;
  let toolCallTokens = 0;
  let toolResultTokens = 0;
  let inputApi = 0;
  let outputApi = 0;

  for (const m of messages) {
    if (m.systemCard) continue;
    const textEst = Math.max(1, Math.round(m.content.length / 3.5));
    if (m.role === "user") {
      userTokens += textEst;
    } else {
      assistantTokens += textEst + Math.round((m.thinking?.length ?? 0) / 3.5);
      for (const tc of m.toolCalls ?? []) {
        toolCallTokens += Math.max(1, Math.round((tc.name.length + tc.summary.length) / 3.5));
        toolResultTokens += Math.round((tc.output?.length ?? 0) / 3.5);
      }
    }
    if (m.usage) {
      inputApi += m.usage.inputTokens ?? 0;
      outputApi += m.usage.outputTokens ?? 0;
    }
  }

  const systemPromptTokens = 2_400;
  const systemToolsTokens = 4_800;
  const messagesTotal = userTokens + assistantTokens + toolCallTokens + toolResultTokens;
  const totalTokens = Math.min(maxTokens, systemPromptTokens + systemToolsTokens + messagesTotal);
  const freeSpace = Math.max(0, maxTokens - totalTokens);
  const percentage = maxTokens > 0 ? Math.min(100, (totalTokens / maxTokens) * 100) : 0;

  return {
    model,
    totalTokens,
    maxTokens,
    rawMaxTokens: maxTokens,
    percentage,
    categories: [
      { name: "System prompt", tokens: systemPromptTokens },
      { name: "System tools", tokens: systemToolsTokens },
      { name: "Messages", tokens: messagesTotal },
      { name: "Free space", tokens: freeSpace },
    ],
    memoryFiles: [],
    mcpTools: [],
    agents: [],
    messageBreakdown: {
      userMessageTokens: userTokens,
      assistantMessageTokens: assistantTokens,
      toolCallTokens,
      toolResultTokens,
      attachmentTokens: 0,
    },
    apiUsage:
      inputApi > 0 || outputApi > 0
        ? {
            input_tokens: inputApi,
            output_tokens: outputApi,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
          }
        : null,
  };
}

// ---------------------------------------------------------------------------
// 6. McpAppCard constants & types (upstream McpAppCard.tsx:8, 19-20, 62-68)
// ---------------------------------------------------------------------------

export const MCP_APP_DEFAULT_HEIGHT = 320;
export const MCP_APP_MAX_HEIGHT = 800;
export const MCP_APP_LOADING_DELAY_MS = 400;

export interface McpAppCardData {
  sessionId: string;
  clientId: string;
  title: string;
  customMcpName?: string;
  fallbackText?: string;
  /** Optional HTTPS/local preview URL when host provides an embeddable WebView target. */
  htmlUrl?: string;
  prefersBorder?: boolean;
}

// ---------------------------------------------------------------------------
// 7. ReviewCard failureCode classification (upstream shared/reviewRun.ts & SystemCard.tsx:1110)
// ---------------------------------------------------------------------------

export const REVIEW_FAILURE_CODES = [
  "no-visible-result",
  "reviewer-closed",
  "cancelled-before-start",
  "interrupted",
  "source-workspace-changed",
  "source-conversation-changed",
  "source-files-changed",
  "artifact-changed",
  "artifact-unavailable",
  "provider-failed",
] as const;

export type ReviewFailureCode = (typeof REVIEW_FAILURE_CODES)[number];

const REVIEW_FAILURE_CODE_SET = new Set<string>(REVIEW_FAILURE_CODES);
const STALE_REVIEW_FAILURE_SET = new Set<ReviewFailureCode>([
  "source-workspace-changed",
  "source-conversation-changed",
  "source-files-changed",
  "artifact-changed",
]);

export const REVIEW_FAILURE_I18N_KEY: Record<ReviewFailureCode, string> = {
  "no-visible-result": "chat.systemCard.review.noResult",
  "reviewer-closed": "chat.systemCard.review.failure.reviewerClosed",
  "cancelled-before-start": "chat.systemCard.review.failure.cancelledBeforeStart",
  interrupted: "chat.systemCard.review.failure.interrupted",
  "source-workspace-changed": "chat.systemCard.review.failure.sourceWorkspaceChanged",
  "source-conversation-changed": "chat.systemCard.review.failure.sourceConversationChanged",
  "source-files-changed": "chat.systemCard.review.failure.sourceFilesChanged",
  "artifact-changed": "chat.systemCard.review.failure.artifactChanged",
  "artifact-unavailable": "chat.systemCard.review.failure.artifactUnavailable",
  "provider-failed": "chat.systemCard.review.failure.providerFailed",
};

const LEGACY_REVIEW_FAILURE_BY_ERROR: Record<string, ReviewFailureCode> = {
  "Reviewer returned no visible conclusion": "no-visible-result",
  "Reviewer task was closed before it finished": "reviewer-closed",
  "Reviewer was cancelled before it started": "cancelled-before-start",
  "Review was interrupted when Beatrice closed. Run /review again.": "interrupted",
  "The source task workspace changed while Review was running. Run /review again in the current workspace.": "source-workspace-changed",
  "The task conversation changed before Review started. Run /review again for the current context.": "source-conversation-changed",
  "The task conversation changed while Review was running. Run /review again for the current context.": "source-conversation-changed",
  "The task files changed before Review started. Run /review again for the current result.": "source-files-changed",
  "The task files changed while Review was running. Run /review again for the current result.": "source-files-changed",
  "A review artifact changed before Review started. Run /review again for the current result.": "artifact-changed",
  "A review artifact changed while Review was running. Run /review again for the current result.": "artifact-changed",
  "Review refused a multiply linked file in its artifact workspace": "artifact-unavailable",
  "Reviewer task failed": "provider-failed",
};

export function readReviewFailureCode(value: unknown): ReviewFailureCode | null {
  return typeof value === "string" && REVIEW_FAILURE_CODE_SET.has(value)
    ? (value as ReviewFailureCode)
    : null;
}

export function isStaleReviewFailureCode(
  value: ReviewFailureCode | null,
): value is ReviewFailureCode {
  return value !== null && STALE_REVIEW_FAILURE_SET.has(value);
}

export function reviewFailureCodeFromLegacyError(value: unknown): ReviewFailureCode | null {
  return typeof value === "string" ? (LEGACY_REVIEW_FAILURE_BY_ERROR[value] ?? null) : null;
}

