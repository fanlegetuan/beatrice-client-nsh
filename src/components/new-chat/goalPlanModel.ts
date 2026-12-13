/**
 * Pure logic model for M3 Batch 3 (Goals & Plans):
 *   - GoalAdvancedLimits presets, default limits, token formatting, and custom value preservation
 *   - GoalIndicator status classification, elapsed duration & reset-time formatting, blocked reason parser
 *   - PinnedPlanPanel 2s completion retirement, monotonic deadline floor, and user-turn ownership rules
 *   - PlanViewerCard h1-h3 outline extraction (skipping fenced code blocks, rehype-slug dedup) & mode transitions
 */
import type { SoloTodoItem } from "../../agent/types";
import type { SoloGoalInfo, SoloGoalStatus, SoloMessage } from "../../transport/types";
import { redactSensitiveText } from "../chat/chatErrorsModel";
import type { PlanViewerState, SessionTodoState } from "../../state/soloInteractionStore";

// ── GoalAdvancedLimits (upstream components/new-chat/GoalAdvancedLimits.tsx) ──

export const GOAL_UNLIMITED_VALUE = "__unlimited__";

/** Recommended safety limit presets (upstream GoalAdvancedLimits.tsx:17-19). */
export const MAX_TURNS_PRESETS: readonly number[] = [10, 20, 50, 100];
export const BUDGET_PRESETS: readonly number[] = [500_000, 1_000_000, 2_000_000, 5_000_000];
export const NO_PROGRESS_PRESETS: readonly number[] = [2, 3, 5];

export interface GoalLimitValues {
  maxTurns: number | null;
  budgetTokens: number | null;
  noProgressLimit: number | null;
}

/** System defaults (upstream GoalAdvancedLimits.tsx:28-32). */
export const DEFAULT_GOAL_LIMITS: GoalLimitValues = {
  maxTurns: null,
  budgetTokens: null,
  noProgressLimit: 3,
};

/** Compact token preset formatter: 500000 -> 500K, 1000000 -> 1M (upstream GoalAdvancedLimits.tsx:35-39). */
export function formatGoalTokens(n: number): string {
  if (n % 1_000_000 === 0) return `${n / 1_000_000}M`;
  if (n % 1_000 === 0) return `${n / 1_000}K`;
  return String(n);
}

/** Prepends historical custom values outside presets so editing never drops them (GoalAdvancedLimits.tsx:70). */
export function limitOptionsWithCustom(
  presets: readonly number[],
  current: number | null,
): number[] {
  if (current != null && !presets.includes(current)) {
    return [current, ...presets];
  }
  return [...presets];
}

// ── GoalIndicator (upstream components/new-chat/GoalIndicator.tsx & overloadError.ts) ──

/** Upstream `utils/overloadError.ts:101`. */
export const GOAL_OVERLOAD_LAST_REASON = "model service at capacity";

export type CanonicalGoalStatus =
  | "active"
  | "paused"
  | "blocked"
  | "complete"
  | "budgetLimited"
  | "usageLimited";

/** Maps legacy persisted `"achieved"` to upstream `"complete"`. */
export function normalizeGoalStatus(status: SoloGoalStatus): CanonicalGoalStatus {
  return status === "achieved" ? "complete" : status;
}

/** Upstream `overloadError.ts:110-114`: separates capacity retry backoff from account quota limit. */
export function isGoalCapacityBackoff(
  status: SoloGoalStatus | null | undefined,
  lastReason: string | null | undefined,
): boolean {
  return status === "usageLimited" && lastReason === GOAL_OVERLOAD_LAST_REASON;
}

/** Upstream `GoalIndicator.tsx:33-35`: statuses needing user attention render with error tokens. */
export function isGoalAttentionStatus(status: SoloGoalStatus): boolean {
  return status === "blocked" || status === "budgetLimited" || status === "usageLimited";
}

/** Upstream `GoalIndicator.tsx:314`: statuses where Resume button is shown. */
export function canResumeGoalStatus(status: SoloGoalStatus): boolean {
  return status === "paused" || status === "blocked" || status === "usageLimited";
}

/** Extracts normalized `GoalLimitValues` from a persisted `SoloGoalInfo`. */
export function limitsOfGoal(goal: SoloGoalInfo | null | undefined): GoalLimitValues {
  if (!goal) return { ...DEFAULT_GOAL_LIMITS };
  return {
    maxTurns: goal.maxTurns === undefined ? DEFAULT_GOAL_LIMITS.maxTurns : goal.maxTurns,
    budgetTokens: goal.budgetTokens === undefined ? DEFAULT_GOAL_LIMITS.budgetTokens : goal.budgetTokens,
    noProgressLimit:
      goal.noProgressLimit === undefined ? DEFAULT_GOAL_LIMITS.noProgressLimit : goal.noProgressLimit,
  };
}

/**
 * Formats elapsed active goal duration with zero-padded remainders for stable tabular width
 * (upstream `GoalIndicator.tsx:38-44` -> `formatDuration({ minimumSeconds: 0, alwaysShowRemainder: true, padRemainder: true })`).
 */
export function formatGoalElapsed(ms: number, locale: "zh-CN" | "en-US" = "zh-CN"): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) {
    return `${totalMin}m ${String(remSec).padStart(2, "0")}s`;
  }
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return locale === "zh-CN"
      ? `${totalHours} 小时 ${String(remMin).padStart(2, "0")} 分`
      : `${totalHours}h ${String(remMin).padStart(2, "0")}m`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return locale === "zh-CN"
    ? `${days} 天 ${String(remHours).padStart(2, "0")} 小时 ${String(remMin).padStart(2, "0")} 分`
    : `${days}d ${String(remHours).padStart(2, "0")}h ${String(remMin).padStart(2, "0")}m`;
}

/**
 * Formats usage/capacity reset timestamp as local `HH:MM` (same day) or localized date + `HH:MM`
 * (cross-day), matching upstream `GoalIndicator.tsx:47-54`.
 */
export function formatGoalResetTime(resetAtMs: number | null | undefined, nowMs = Date.now()): string {
  if (resetAtMs == null || !Number.isFinite(resetAtMs)) return "";
  const d = new Date(resetAtMs);
  const now = new Date(nowMs);
  const sameDay =
    now.getFullYear() === d.getFullYear() &&
    now.getMonth() === d.getMonth() &&
    now.getDate() === d.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `${hh}:${mm}`;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return `${month}/${day} ${hh}:${mm}`;
}

export interface GoalBlockedDisplay {
  kind: "unknown" | "loop" | "capacity" | "failedTurn" | "custom";
  customText?: string;
  details?: string;
}

const UNKNOWN_BLOCKED_REASONS = new Set([
  "agent reported blocked",
  "turn failed: unknown error",
  "unknown error",
]);

/** Classifies `goal.lastReason` for the blocked ErrorNotice (upstream `GoalIndicator.tsx:234-242`). */
export function resolveGoalBlockedDisplay(lastReason: string | null | undefined): GoalBlockedDisplay {
  const reason = lastReason?.trim() ?? "";
  const failedTurn = /^turn (dispatch )?failed:/i.test(reason);
  const unknownReason = !reason || UNKNOWN_BLOCKED_REASONS.has(reason);
  if (unknownReason) return { kind: "unknown" };
  if (reason === "tool_use_loop_detected") return { kind: "loop" };
  if (reason === GOAL_OVERLOAD_LAST_REASON) return { kind: "capacity" };
  if (failedTurn) {
    return { kind: "failedTurn", details: redactSensitiveText(reason) };
  }
  return { kind: "custom", customText: redactSensitiveText(reason) };
}

// ── PinnedPlanPanel (upstream components/new-chat/PinnedPlanPanel.tsx) ──

/** Grace period after a plan snapshot is sealed/retired before auto-hiding (PinnedPlanPanel.tsx:33). */
export const COMPLETED_PLAN_VISIBLE_MS = 2_000;

export interface PinnedPlanResolution {
  visible: boolean;
  retired: boolean;
  completionDeadlineMs: number | null;
  snapshotIdentity: string | null;
  needsFallbackDeadline: boolean;
}

/**
 * Evaluates PinnedPlanPanel visibility, turn-ownership superseding, and 2s retirement deadline
 * with monotonic floor protection against clock skew (upstream `PinnedPlanPanel.tsx:71-212`).
 */
export function resolvePinnedPlanVisibility(args: {
  sessionId: string | null | undefined;
  todoState: SessionTodoState | undefined;
  messages: readonly SoloMessage[];
  streaming: boolean;
  visible?: boolean;
  inlinePlanVisible?: boolean;
  dismissedSignature?: string | null;
  nowMs?: number;
  fallbackDeadline?: { identity: string; deadlineMs: number } | null;
  deadlineFloor?: { identity: string; deadlineMs: number } | null;
}): PinnedPlanResolution {
  const nowMs = args.nowMs ?? Date.now();
  const state = args.todoState;
  const items: readonly SoloTodoItem[] = state?.items ?? [];
  if (!state || items.length < 2) {
    return {
      visible: false,
      retired: false,
      completionDeadlineMs: null,
      snapshotIdentity: null,
      needsFallbackDeadline: false,
    };
  }

  // Ownership boundary: if a real user message arrived AFTER the todo snapshot's recorded
  // messageIndex, the old plan is superseded until the agent updates the plan again.
  // Exclude mid-turn `[Steer]` injections since they belong to the same in-flight turn.
  let latestUserIndex = -1;
  for (let i = args.messages.length - 1; i >= 0; i -= 1) {
    const msg = args.messages[i];
    if (msg.role === "user" && !msg.content.startsWith("[Steer]")) {
      latestUserIndex = i;
      break;
    }
  }
  const planBelongsToLatestTurn =
    state.messageIndex === undefined || latestUserIndex <= state.messageIndex;

  const allDone = items.every((t) => t.status === "completed");
  const codexPlanAlive =
    state.source === "codex_plan" &&
    !state.sealed &&
    planBelongsToLatestTurn &&
    (args.streaming || state.turnFailed === true);
  const supersededPlan = !planBelongsToLatestTurn;
  const retired = Boolean(state.sealed || supersededPlan || (allDone && !codexPlanAlive));

  const completionIdentity = `${args.sessionId ?? "unknown"}:${state.source}`;
  const completedAtMs = state.sealedAtMs ?? state.updatedAtMs;
  const persistedDeadlineMs =
    retired && completedAtMs != null && Number.isFinite(completedAtMs) && completedAtMs <= nowMs
      ? completedAtMs + COMPLETED_PLAN_VISIBLE_MS
      : null;
  const fallbackDeadlineMs =
    retired && args.fallbackDeadline?.identity === completionIdentity
      ? args.fallbackDeadline.deadlineMs
      : null;
  const rawDeadlineMs =
    persistedDeadlineMs !== null && fallbackDeadlineMs !== null
      ? Math.max(persistedDeadlineMs, fallbackDeadlineMs)
      : (persistedDeadlineMs ?? fallbackDeadlineMs);
  const completionDeadlineMs =
    rawDeadlineMs !== null &&
    args.deadlineFloor &&
    args.deadlineFloor.identity === completionIdentity
      ? Math.max(rawDeadlineMs, args.deadlineFloor.deadlineMs)
      : rawDeadlineMs;

  const snapshotIdentity = JSON.stringify([
    args.sessionId ?? "unknown",
    state.source,
    items.map((t) => [t.status, t.content]),
  ]);

  const expired = completionDeadlineMs !== null && completionDeadlineMs <= nowMs;
  const dismissed = Boolean(args.dismissedSignature && args.dismissedSignature === snapshotIdentity);
  const hiddenByHost = args.visible === false || args.inlinePlanVisible === true;

  return {
    visible: !hiddenByHost && !expired && !dismissed,
    retired,
    completionDeadlineMs,
    snapshotIdentity,
    needsFallbackDeadline: retired && completionDeadlineMs === null,
  };
}

// ── PlanViewerCard (upstream components/new-chat/PlanViewerCard.tsx) ──

export interface PlanOutlineEntry {
  id: string;
  label: string;
  level: 1 | 2 | 3;
  /** Fractional line position in the source Markdown (`0..1`) for native `<Scroll>` jumping. */
  lineRatio: number;
}

/**
 * Extracts h1-h3 headings from plan Markdown for PlanViewerCard's 180px Outline column,
 * skipping fenced code blocks and deduplicating slugs (`heading`, `heading-1`, `heading-2`).
 */
export function extractPlanOutlineEntries(markdown: string): PlanOutlineEntry[] {
  const lines = markdown.split(/\r?\n/);
  const totalLines = Math.max(1, lines.length);
  const out: PlanOutlineEntry[] = [];
  const seen = new Map<string, number>();
  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const trimmed = lines[lineIndex].trim();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const ch = fenceMatch[1][0] as "`" | "~";
      const len = fenceMatch[1].length;
      if (!fenceChar) {
        fenceChar = ch;
        fenceLen = len;
      } else if (fenceChar === ch && len >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    if (fenceChar) continue;

    const headingMatch = /^(#{1,3})\s+(.+?)\s*#*$/.exec(trimmed);
    if (!headingMatch) continue;
    const level = headingMatch[1].length as 1 | 2 | 3;
    const label = headingMatch[2].trim();
    if (!label) continue;
    const baseSlug =
      label
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
        .replace(/^-+|-+$/g, "") || `section-${out.length + 1}`;
    const count = seen.get(baseSlug) ?? 0;
    seen.set(baseSlug, count + 1);
    const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
    out.push({ id, label, level, lineRatio: lineIndex / totalLines });
  }
  return out;
}

/** Computes target state for the Expand / Collapse-to-half button (`PlanViewerCard.tsx:279`). */
export function nextPlanHeightToggleState(current: PlanViewerState): "expanded" | "half" {
  return current === "half" ? "expanded" : "half";
}

/** Computes target state for the Edit / Exit-edit button (`PlanViewerCard.tsx:261`). */
export function nextPlanEditToggleState(current: PlanViewerState): "expanded" | "edit" {
  return current === "edit" ? "expanded" : "edit";
}
