/**
 * Pure logic model for M3 Batch 4a-1 (Worktree, SendDeliveryTip, PendingQueuePanel):
 *   - WorktreeChipsRow eligibility, confirmed-ineligible hiding vs fail-closed probe error,
 *     user-owned toggle invariant, and branch search/keyboard navigation
 *   - SendDeliveryTip timing constants, active row resolution, and platform keycaps
 *   - PendingQueuePanel collapse threshold (>4 -> 3 + Show N more), row presentation (Orca/Scheduler/Synthetic),
 *     and steer tooltip selection
 */
import type { FollowUpBehavior, QueuedFollowUpItem } from "../../state/soloInteractionStore";

// ── WorktreeChipsRow (upstream components/new-chat/WorktreeChipsRow.tsx) ──

export interface WorktreeDetectSnapshot {
  gitInstalled: boolean;
  isGitRepo: boolean;
  isInsideWorktree: boolean;
  currentBranch?: string | null;
  repoRoot?: string | null;
}

export type WorktreeReasonKey =
  | "detecting"
  | "detectFailed"
  | "gitMissing"
  | "notGitRepo"
  | "alreadyInWorktree"
  | null;

export interface WorktreeChipsResolution {
  /** Hidden on ssh://, empty cwd, or awb://default dialogue context. */
  advancedHidden: boolean;
  /** True only when probe succeeded and gitInstalled && isGitRepo && !isInsideWorktree. */
  gitEligible: boolean | null;
  /** True only when probe succeeded and proved directory ineligible; null while probing or failed. */
  confirmedIneligible: boolean | null;
  /** Localized reason key explaining why worktree checkbox cannot be enabled. */
  cantUseReasonKey: WorktreeReasonKey;
  /** Whether the joined [Branch | ☑ worktree] pill should render at all. */
  showControl: boolean;
  /** Whether the branch selector segment opens the dropdown. */
  branchInteractive: boolean;
  /** Whether the worktree checkbox segment is disabled (user can always turn OFF an enabled toggle). */
  switchDisabled: boolean;
  /** Displayed branch label: user pick -> branchesCurrent -> detect currentBranch -> "HEAD". */
  branchLabel: string;
}

/** Strict AWB/SSH capability gate: no managed worktrees on empty, default dialogue, or ssh://. */
export function isWorktreeDisallowedWorkdir(cwd: string | null | undefined): boolean {
  if (!cwd) return true;
  return cwd === "awb://default" || cwd.startsWith("ssh://");
}

/**
 * Resolves upstream WorktreeChipsRow visibility and interactivity invariants
 * (upstream `WorktreeChipsRow.tsx:149-258`):
 * - Confirmed ineligible (non-git / no git / already in worktree) hides the entire pill
 *   while preserving the user's persisted toggle preference untouched.
 * - Loading / probe failure (`confirmedIneligible === null`) keeps an already-ON toggle
 *   visible & interactive to turn off (fail-closed, never silently downgrades).
 */
export function resolveWorktreeChipsState(input: {
  cwd: string | null | undefined;
  worktreeDisabled?: boolean;
  disabled?: boolean;
  branchDisabled?: boolean;
  checkboxDisabled?: boolean;
  loading?: boolean;
  detectData: WorktreeDetectSnapshot | null;
  enabled: boolean;
  sourceBranch?: string;
  branchesCurrent?: string | null;
}): WorktreeChipsResolution {
  const advancedHidden = isWorktreeDisallowedWorkdir(input.cwd) || Boolean(input.worktreeDisabled);
  const loading = Boolean(input.loading);
  const d = advancedHidden ? null : input.detectData;

  const gitEligible: boolean | null = d
    ? d.gitInstalled && d.isGitRepo && !d.isInsideWorktree
    : null;
  const confirmedIneligible: boolean | null = d ? !gitEligible : null;

  let cantUseReasonKey: WorktreeReasonKey = null;
  if (!advancedHidden) {
    if (loading) {
      cantUseReasonKey = "detecting";
    } else if (!d) {
      cantUseReasonKey = "detectFailed";
    } else if (!d.gitInstalled) {
      cantUseReasonKey = "gitMissing";
    } else if (!d.isGitRepo) {
      cantUseReasonKey = "notGitRepo";
    } else if (d.isInsideWorktree) {
      cantUseReasonKey = "alreadyInWorktree";
    }
  }

  const environmentDisabled = advancedHidden || cantUseReasonKey !== null || loading || gitEligible !== true;
  const switchDisabled =
    Boolean(input.disabled) ||
    Boolean(input.checkboxDisabled) ||
    (environmentDisabled && !input.enabled);
  const branchInteractive =
    !Boolean(input.disabled) &&
    !Boolean(input.branchDisabled) &&
    !environmentDisabled &&
    gitEligible === true;
  const showControl =
    !advancedHidden &&
    confirmedIneligible !== true &&
    (input.enabled || Boolean(d?.isGitRepo));
  const branchLabel =
    (input.sourceBranch && input.sourceBranch.trim()) ||
    (input.branchesCurrent && input.branchesCurrent.trim()) ||
    (d?.currentBranch && d.currentBranch.trim()) ||
    "HEAD";

  return {
    advancedHidden,
    gitEligible,
    confirmedIneligible,
    cantUseReasonKey,
    showControl,
    branchInteractive,
    switchDisabled,
    branchLabel,
  };
}

/** Case-insensitive branch search filter (upstream `WorktreeChipsRow.tsx:464-468`). */
export function filterWorktreeBranches(branches: readonly string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...branches];
  return branches.filter((b) => b.toLowerCase().includes(q));
}

/** Circular ArrowUp/ArrowDown branch option index navigation. */
export function nextBranchOptionIndex(current: number, delta: 1 | -1, total: number): number {
  if (total <= 0) return -1;
  const clamped = current < 0 ? 0 : Math.min(current, total - 1);
  return (clamped + delta + total) % total;
}

// ── SendDeliveryTip (upstream components/new-chat/SendDeliveryTip.tsx) ──

export const SEND_DELIVERY_HOVER_OPEN_MS = 500;
export const SEND_DELIVERY_HOVER_CLOSE_MS = 150;
export const SEND_DELIVERY_LONG_PRESS_MS = 450;
export const SEND_DELIVERY_NOW_DEFAULT_NOTE_MS = 1600;

export type SendDeliveryRow = "default" | "alternate";

export function alternateFollowUpMode(mode: FollowUpBehavior): FollowUpBehavior {
  return mode === "steer" ? "queue" : "steer";
}

/** Resolves highlighted row inside SendDeliveryTip (upstream `SendDeliveryTip.tsx:116`). */
export function resolveSendDeliveryActiveRow(args: {
  pointerRow: SendDeliveryRow | null;
  focusRow: SendDeliveryRow | null;
  modifierHeld: boolean;
  modifierSendsAlternate: boolean;
}): SendDeliveryRow {
  return (
    args.pointerRow ??
    args.focusRow ??
    (args.modifierHeld && args.modifierSendsAlternate ? "alternate" : "default")
  );
}

/**
 * Pure fail-closed worktree creation gate at send time (upstream NewChatComposer / WorktreeChipsRow).
 * - `"skip"`: worktree disabled, session already has a worktree, disallowed scheme (`ssh://`/`awb://default`),
 *   or confirmed ineligible repo (e.g. non-git dir / already inside a worktree).
 * - `"create"`: confirmed eligible Git repo — safe to create managed worktree before starting turn.
 * - `"block"`: toggle is ON and repo is NOT confirmed ineligible, yet detection is still loading or failed
 *   (`detectData === null`) — must fail-closed so the session never silently runs in the main repo.
 */
export function resolveWorktreeSendGate(args: {
  cwd: string | null | undefined;
  worktreeEnabled: boolean;
  hasSessionWorktree: boolean;
  detectLoading: boolean;
  detectData: WorktreeDetectSnapshot | null;
}): "skip" | "create" | "block" {
  if (!args.worktreeEnabled || args.hasSessionWorktree) return "skip";
  const chips = resolveWorktreeChipsState({
    cwd: args.cwd,
    enabled: true,
    loading: args.detectLoading,
    detectData: args.detectData,
  });
  if (chips.advancedHidden || chips.confirmedIneligible === true) return "skip";
  if (!args.detectLoading && chips.gitEligible === true) return "create";
  return "block";
}

/** Resolves keycap badges per row (upstream `SendDeliveryTip.tsx:347-354`). */
export function resolveSendDeliveryKeyCaps(
  row: SendDeliveryRow,
  modifierSendsAlternate: boolean,
  platform?: string,
): { caps: string[]; aria: string } | null {
  const isMac = platform === "darwin" || platform === "macos";
  const modCap = isMac ? "⌘" : "Ctrl";
  const modAria = isMac ? "Meta+Enter" : "Control+Enter";
  const sendsWithEnter = row === "default" ? modifierSendsAlternate : false;
  if (sendsWithEnter) return { caps: ["↵"], aria: "Enter" };
  if (row === "default" || modifierSendsAlternate) {
    return { caps: [modCap, "↵"], aria: modAria };
  }
  return null;
}

// ── PendingQueuePanel (upstream components/new-chat/PendingQueuePanel.tsx) ──

/** Upstream `PendingQueuePanel.tsx:98-99`: queues of <=4 stay fully visible; >=5 collapse to 3. */
export const PENDING_QUEUE_COLLAPSED_VISIBLE_ROWS = 3;
export const PENDING_QUEUE_COLLAPSE_THRESHOLD_ROWS = 4;

/** Upstream `lib/makerChatStore.ts`: prefix marking machine-synthesized UI trigger rows. */
export const UI_ACTION_TRIGGER_PREFIX = "[UI_ACTION_TRIGGER]";

export interface PendingQueueSliceResult<T> {
  visibleItems: T[];
  hiddenCount: number;
  hasCollapsibleTail: boolean;
  showFooter: boolean;
}

export function resolvePendingQueueSlice<T>(
  items: readonly T[],
  expanded: boolean,
  paused: boolean,
): PendingQueueSliceResult<T> {
  const hasCollapsibleTail = items.length > PENDING_QUEUE_COLLAPSE_THRESHOLD_ROWS;
  const visibleItems =
    expanded || !hasCollapsibleTail
      ? [...items]
      : items.slice(0, PENDING_QUEUE_COLLAPSED_VISIBLE_ROWS);
  const hiddenCount = Math.max(0, items.length - visibleItems.length);
  return {
    visibleItems,
    hiddenCount,
    hasCollapsibleTail,
    showFooter: hasCollapsibleTail || paused,
  };
}

export interface PendingQueueRowMeta {
  isOrca: boolean;
  isScheduler: boolean;
  isSyntheticTrigger: boolean;
  syntheticKind: "continue" | "trigger" | null;
  senderLabel: string;
  displayText: string;
  canEdit: boolean;
  canSteer: boolean;
}

/** Derives Orca / Scheduler / Synthetic / User row presentation (upstream `pendingQueueRowPresentation.ts:46-76`). */
export function resolvePendingQueueRowMeta(item: QueuedFollowUpItem): PendingQueueRowMeta {
  const kind = item.origin?.kind ?? "user";
  const label = item.origin?.label?.trim() ?? "";
  const isOrca = kind === "orca";
  const isScheduler = kind === "scheduler";
  const trimmed = item.text.trim();
  const isContinue =
    trimmed === "[Continue]" ||
    trimmed === "__continue__" ||
    trimmed === `${UI_ACTION_TRIGGER_PREFIX} continue`;
  const isSyntheticTrigger = trimmed.startsWith(UI_ACTION_TRIGGER_PREFIX) || isContinue;
  const syntheticKind = isSyntheticTrigger ? (isContinue ? "continue" : "trigger") : null;
  const displayText = trimmed.replace(/\s+/g, " ");
  return {
    isOrca,
    isScheduler,
    isSyntheticTrigger,
    syntheticKind,
    senderLabel: label || (isOrca ? "Orca" : isScheduler ? "Automation" : ""),
    displayText,
    canEdit: !isSyntheticTrigger && !isOrca && !isScheduler,
    // Upstream pendingQueueRowPresentation.ts:71-72: Orca rows can steer; scheduler & synthetic triggers cannot.
    canSteer: !isScheduler && !isSyntheticTrigger,
  };
}

/**
 * Upstream `pendingQueueRowPresentation.ts:83-92`:
 * When composer is empty and Mod+Enter is pressed, steer the sole queued item iff queue length is 1,
 * no row is being edited, the item is steerable, and it is not already steering.
 */
export function resolveSoleSteerableQueuedMessage(
  queue: readonly QueuedFollowUpItem[],
  state: { editingItemId: string | null; steeringIds: readonly string[] },
): string | null {
  if (queue.length !== 1 || state.editingItemId !== null) return null;
  const [entry] = queue;
  if (!entry || !resolvePendingQueueRowMeta(entry).canSteer) return null;
  if (state.steeringIds.includes(entry.id)) return null;
  return entry.id;
}

/** Selects upstream ⬆️ Steer action tooltip key (`PendingQueuePanel.tsx:353-361`). */
export function resolveSteerRowTipKey(args: {
  isSteering: boolean;
  turnRunning: boolean;
}): "steeringAction" | "steerRunningTip" | "steerPausedTip" {
  if (args.isSteering) return "steeringAction";
  return args.turnRunning ? "steerRunningTip" : "steerPausedTip";
}
