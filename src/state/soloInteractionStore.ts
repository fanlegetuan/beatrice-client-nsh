import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import type {
  AskUserQuestionItem,
  AskUserQuestionOption,
  SoloTodoItem,
  TurnChangedFile,
} from "../agent/types";
import type { PermissionMode, SoloSessionItem } from "../transport/types";

const FOLLOW_UP_BEHAVIOR_KEY = "chat.followUpBehavior";

export type FollowUpBehavior = "queue" | "steer";
export type PlanViewerState = "expanded" | "half" | "minimized" | "edit";

export interface PendingAskState {
  requestId: string;
  sessionId: string;
  questions: AskUserQuestionItem[];
  currentIndex: number;
  answers: Record<string, string>;
  customDrafts: Record<string, string>;
  viewerState: "expanded" | "minimized";
  isDemo?: boolean;
}

export interface PendingPlanState {
  requestId: string;
  sessionId: string;
  plan: string;
  editedPlan: string;
  planFilePath?: string;
  viewerState: PlanViewerState;
  lastExpandedState: "expanded" | "half" | "edit";
  feedbackDraft: string;
  previousPermissionMode: PermissionMode;
  status: "pending" | "approved" | "revised" | "cancelled";
  isDemo?: boolean;
}

export interface SessionTodoState {
  items: SoloTodoItem[];
  source: "todo_write" | "task_tools" | "codex_plan";
  sealed: boolean;
  expanded: boolean;
  /** Epoch ms when the plan snapshot was sealed (drives 2s retirement in PinnedPlanPanel). */
  sealedAtMs?: number;
  /** Epoch ms of the latest todo/plan update. */
  updatedAtMs?: number;
  /** True when a codex turn ended in failure/interruption without sealing the plan. */
  turnFailed?: boolean;
  /** Message count snapshot at the last todo update to detect subsequent real user-turn superseding. */
  messageIndex?: number;
}

export interface QueuedFollowUpItem {
  id: string;
  text: string;
  createdAt: number;
  origin?: {
    kind: "user" | "orca" | "scheduler";
    label?: string;
  };
}

export interface SessionLineageRecord {
  parentSessionId: string;
  forkedAtMessageId: string;
  forkedFromResumeId?: string | null;
  forkedAtTurnId?: string | null;
  pendingNativeFork?: boolean;
}

export interface SessionBranchNode {
  session: SoloSessionItem;
  depth: number;
  children: SessionBranchNode[];
}

export interface TurnChangesRecord {
  diff: string;
  files: TurnChangedFile[];
  undone: boolean;
}

export interface RewindPreviewModalState {
  open: boolean;
  sessionId: string;
  messageId: string;
  status: "loading" | "default" | "empty" | "error";
  files: string[];
  insertions: number;
  deletions: number;
  conversationOnly: boolean;
  error?: string;
  baselineCommit?: string;
  userUuid?: string;
  allowFileRestore: boolean;
}

export interface PlanHeadingItem {
  level: 1 | 2 | 3;
  text: string;
  slug: string;
}

/** Matches model-emitted "Other"/"其他" options so the pinned custom free-text input is never duplicated. */
export function isFreeTextAskOptionLabel(label: string): boolean {
  const normalized = label.trim().toLowerCase().replace(/[.:：…]+$/g, "");
  return (
    normalized === "other" ||
    normalized === "others" ||
    normalized === "custom" ||
    normalized === "其他" ||
    normalized === "其它" ||
    normalized === "自定义" ||
    normalized.startsWith("other (") ||
    normalized.startsWith("其他（")
  );
}

export function visibleAskOptions(options: readonly AskUserQuestionOption[]): AskUserQuestionOption[] {
  return options.filter((o) => !isFreeTextAskOptionLabel(o.label));
}

export function askAnswerKey(q: Pick<AskUserQuestionItem, "id" | "question">): string {
  return q.id || q.question;
}

/** Encodes AskUserQuestion answer matching Beatrice interaction.ts (plain string single-select, JSON array multi-select). */
export function encodeAskAnswer(
  selectedLabels: readonly string[],
  customText: string,
  multiSelect?: boolean,
): string {
  const cleanCustom = customText.trim();
  if (multiSelect) {
    const combined = [...selectedLabels.map((s) => s.trim()).filter(Boolean)];
    if (cleanCustom && !combined.includes(cleanCustom)) {
      combined.push(cleanCustom);
    }
    return combined.length > 0 ? JSON.stringify(combined) : "";
  }
  if (cleanCustom) return cleanCustom;
  return selectedLabels[0]?.trim() ?? "";
}

/** Extracts h1–h3 outline headings from Markdown for the expanded Plan Viewer sidebar. */
export function extractPlanOutline(markdown: string): PlanHeadingItem[] {
  const lines = markdown.split(/\r?\n/);
  const out: PlanHeadingItem[] = [];
  for (const line of lines) {
    const m = /^(#{1,3})\s+(.+?)\s*#*$/.exec(line.trim());
    if (!m) continue;
    const level = m[1].length as 1 | 2 | 3;
    const text = m[2].trim();
    const slug = text
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-+|-+$/g, "");
    out.push({ level, text, slug: slug || `h-${out.length}` });
  }
  return out;
}

/** Parses unified diff text into per-file insertion/deletion summaries. */
export function parseUnifiedDiffFiles(diff: string): TurnChangedFile[] {
  if (!diff.trim()) return [];
  const files: TurnChangedFile[] = [];
  let current: TurnChangedFile | null = null;
  let chunkLines: string[] = [];

  const flush = () => {
    if (current) {
      current.patch = chunkLines.join("\n");
      files.push(current);
    }
  };

  for (const line of diff.split(/\r?\n/)) {
    const header = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (header) {
      flush();
      current = { path: header[2], insertions: 0, deletions: 0 };
      chunkLines = [line];
      continue;
    }
    if (!current) {
      const plusFile = /^\+\+\+ b\/(.+)$/.exec(line);
      if (plusFile) {
        current = { path: plusFile[1], insertions: 0, deletions: 0 };
        chunkLines = [line];
      }
      continue;
    }
    chunkLines.push(line);
    if (line.startsWith("+") && !line.startsWith("+++")) {
      current.insertions += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      current.deletions += 1;
    }
  }
  flush();
  return files;
}

/** Builds batched `git_exec` commands matching Beatrice TurnChangesCard.tsx (`apply --check` + `apply`). */
export function buildBatchedGitApplyCommands(
  patch: string,
  reverse: boolean,
): Array<{ argv: string[]; stdin: string; timeout_sec: number }> {
  const flags = reverse ? ["apply", "-R", "--whitespace=nowarn"] : ["apply", "--whitespace=nowarn"];
  return [
    { argv: [...flags, "--check", "-"], stdin: patch, timeout_sec: 30 },
    { argv: [...flags, "-"], stdin: patch, timeout_sec: 30 },
  ];
}

/** Builds recursive session branch tree rooted at the top-most ancestor of `currentSessionId`. */
export function buildSessionBranchTree(
  allSessions: readonly SoloSessionItem[],
  lineageMap: Readonly<Record<string, SessionLineageRecord>>,
  currentSessionId: string,
): SessionBranchNode | null {
  const byId = new Map<string, SoloSessionItem>();
  for (const s of allSessions) byId.set(s.id, s);
  if (!byId.has(currentSessionId)) return null;

  // Walk upward to root ancestor (guarding against cycles)
  let rootId = currentSessionId;
  const visited = new Set<string>([rootId]);
  while (lineageMap[rootId]?.parentSessionId && byId.has(lineageMap[rootId].parentSessionId)) {
    const parentId = lineageMap[rootId].parentSessionId;
    if (visited.has(parentId)) break;
    visited.add(parentId);
    rootId = parentId;
  }

  const childrenByParent = new Map<string, SoloSessionItem[]>();
  for (const s of allSessions) {
    const pid = lineageMap[s.id]?.parentSessionId;
    if (pid && byId.has(pid)) {
      const list = childrenByParent.get(pid) ?? [];
      list.push(s);
      childrenByParent.set(pid, list);
    }
  }

  const buildNode = (id: string, depth: number, seen: Set<string>): SessionBranchNode => {
    const sess = byId.get(id)!;
    const kids = (childrenByParent.get(id) ?? [])
      .filter((child) => !seen.has(child.id))
      .map((child) => {
        const nextSeen = new Set(seen);
        nextSeen.add(child.id);
        return buildNode(child.id, depth + 1, nextSeen);
      });
    return { session: sess, depth, children: kids };
  };

  return buildNode(rootId, 0, new Set([rootId]));
}

/** Determines whether the sticky Todo progress pill should be displayed above the Solo composer. */
export function shouldShowStickyTodoBar(
  state: SessionTodoState | undefined,
  streaming: boolean,
): boolean {
  if (!state || state.sealed || state.items.length < 2) return false;
  const allDone = state.items.every((it) => it.status === "completed");
  if (allDone && !streaming && state.source !== "codex_plan") return false;
  return true;
}

// ---------------------------------------------------------------------------
// Reactive signals
// ---------------------------------------------------------------------------

export const pendingAskBySession = signal<Record<string, PendingAskState | undefined>>({});
export const pendingPlanBySession = signal<Record<string, PendingPlanState | undefined>>({});
export const todosBySession = signal<Record<string, SessionTodoState | undefined>>({});
/** Per-session dismissed todo snapshot signature so dismissing hides only the current snapshot. */
export const dismissedTodoSignatureBySession = signal<Record<string, string | undefined>>({});

export const followUpBehavior = signal<FollowUpBehavior>("queue");
export const queuedMessagesBySession = signal<Record<string, QueuedFollowUpItem[]>>({});
export const queuePausedBySession = signal<Record<string, boolean>>({});
export const queueEditingIdBySession = signal<Record<string, string | null>>({});
export const queueSteerUncertainBySession = signal<Record<string, boolean>>({});

export const sessionLineageMap = signal<Record<string, SessionLineageRecord>>({});
export const userUuidByMessageId = signal<Record<string, string>>({});
export const turnChangesByMessageId = signal<Record<string, TurnChangesRecord>>({});
export const errorRetryTextBySession = signal<Record<string, string | undefined>>({});

export interface NewGoalDialogModalState {
  open: boolean;
  sessionId?: string;
  initialObjective: string;
  saving: boolean;
}

export interface EditGoalDialogModalState {
  open: boolean;
  sessionId: string;
  saving: boolean;
}

export const editingMessageId = signal<string | null>(null);
export const editingMessageDraft = signal("");
export const editingMessageSubmitting = signal(false);
export const branchTreeModalOpen = signal(false);
export const rewindPreviewModal = signal<RewindPreviewModalState | null>(null);
export const newGoalDialogModal = signal<NewGoalDialogModalState>({
  open: false,
  initialObjective: "",
  saving: false,
});
export const editGoalDialogModal = signal<EditGoalDialogModalState>({
  open: false,
  sessionId: "",
  saving: false,
});
export const planFeedbackEditing = signal(false);

/** Collapses PlanActionCard's inline feedback editor and clears any draft (upstream PlanActionCard.tsx:222-227). */
export function cancelPlanFeedbackEdit(sessionId?: string): void {
  planFeedbackEditing.set(false);
  if (sessionId && pendingPlanBySession()[sessionId]) {
    updatePendingPlan(sessionId, (prev) => ({ ...prev, feedbackDraft: "" }));
  }
}

export function openNewGoalDialog(args?: { sessionId?: string; initialObjective?: string }): void {
  newGoalDialogModal.set({
    open: true,
    sessionId: args?.sessionId,
    initialObjective: args?.initialObjective ?? "",
    saving: false,
  });
}

export function closeNewGoalDialog(force = false): void {
  const cur = newGoalDialogModal();
  if (!force && cur.saving) return;
  newGoalDialogModal.set({ open: false, initialObjective: "", saving: false });
}

export function openEditGoalDialog(sessionId: string): void {
  if (!sessionId) return;
  editGoalDialogModal.set({ open: true, sessionId, saving: false });
}

export function closeEditGoalDialog(force = false): void {
  const cur = editGoalDialogModal();
  if (!force && cur.saving) return;
  editGoalDialogModal.set({ open: false, sessionId: "", saving: false });
}

import { scopedStorageKey } from "./persistence";

export const steeringQueuedIdsBySession = signal<Record<string, string[]>>({});

export function markQueuedSteering(sessionId: string, itemId: string, steering: boolean): void {
  const prev = steeringQueuedIdsBySession()[sessionId] ?? [];
  const next = steering
    ? prev.includes(itemId)
      ? prev
      : [...prev, itemId]
    : prev.filter((id) => id !== itemId);
  steeringQueuedIdsBySession.set({
    ...steeringQueuedIdsBySession(),
    [sessionId]: next,
  });
}

export function resetSoloInteractionState(): void {
  pendingAskBySession.set({});
  pendingPlanBySession.set({});
  todosBySession.set({});
  dismissedTodoSignatureBySession.set({});
  followUpBehavior.set("queue");
  queuedMessagesBySession.set({});
  queuePausedBySession.set({});
  queueEditingIdBySession.set({});
  queueSteerUncertainBySession.set({});
  steeringQueuedIdsBySession.set({});
  sessionLineageMap.set({});
  userUuidByMessageId.set({});
  turnChangesByMessageId.set({});
  errorRetryTextBySession.set({});
  editingMessageId.set(null);
  editingMessageDraft.set("");
  editingMessageSubmitting.set(false);
  branchTreeModalOpen.set(false);
  rewindPreviewModal.set(null);
  newGoalDialogModal.set({ open: false, initialObjective: "", saving: false });
  editGoalDialogModal.set({ open: false, sessionId: "", saving: false });
  planFeedbackEditing.set(false);
}

export async function hydrateFollowUpBehaviorForAccount(owner?: string): Promise<void> {
  const key = scopedStorageKey(FOLLOW_UP_BEHAVIOR_KEY, owner) ?? FOLLOW_UP_BEHAVIOR_KEY;
  try {
    const saved = await Storage.getItem(key);
    followUpBehavior.set(saved === "steer" ? "steer" : "queue");
  } catch {
    followUpBehavior.set("queue");
  }
}

export function setFollowUpBehavior(mode: FollowUpBehavior): void {
  followUpBehavior.set(mode);
  const key = scopedStorageKey(FOLLOW_UP_BEHAVIOR_KEY) ?? FOLLOW_UP_BEHAVIOR_KEY;
  void Storage.setItem(key, mode).catch((err) => reportSilentError("state.soloInteractionStore", err));
}

// ---------------------------------------------------------------------------
// AskUserQuestion helpers
// ---------------------------------------------------------------------------

export function setPendingAsk(sessionId: string, state: PendingAskState | undefined): void {
  pendingAskBySession.set({ ...pendingAskBySession(), [sessionId]: state });
}

export function updatePendingAsk(
  sessionId: string,
  updater: (prev: PendingAskState) => PendingAskState,
): void {
  const prev = pendingAskBySession()[sessionId];
  if (!prev) return;
  pendingAskBySession.set({ ...pendingAskBySession(), [sessionId]: updater(prev) });
}

// ---------------------------------------------------------------------------
// Plan Viewer helpers
// ---------------------------------------------------------------------------

export function setPendingPlan(sessionId: string, state: PendingPlanState | undefined): void {
  pendingPlanBySession.set({ ...pendingPlanBySession(), [sessionId]: state });
}

export function updatePendingPlan(
  sessionId: string,
  updater: (prev: PendingPlanState) => PendingPlanState,
): void {
  const prev = pendingPlanBySession()[sessionId];
  if (!prev) return;
  pendingPlanBySession.set({ ...pendingPlanBySession(), [sessionId]: updater(prev) });
}

export function setPlanViewerMode(sessionId: string, nextMode: PlanViewerState): void {
  updatePendingPlan(sessionId, (prev) => ({
    ...prev,
    viewerState: nextMode,
    lastExpandedState: nextMode === "minimized" ? prev.lastExpandedState : nextMode,
  }));
}

// ---------------------------------------------------------------------------
// Sticky Todo helpers
// ---------------------------------------------------------------------------

export function applySessionTodoUpdate(
  sessionId: string,
  items: SoloTodoItem[],
  source: "todo_write" | "task_tools" | "codex_plan",
  clear?: boolean,
  messageIndex?: number,
): void {
  const prev = todosBySession()[sessionId];
  const now = Date.now();
  if (source === "task_tools") {
    const existing = [...(prev?.items ?? [])];
    if (clear && items.length === 0) {
      todosBySession.set({ ...todosBySession(), [sessionId]: undefined });
      return;
    }
    for (const incoming of items) {
      const idx = existing.findIndex((it) => it.id === incoming.id);
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], ...incoming };
      } else {
        existing.push(incoming);
      }
    }
    todosBySession.set({
      ...todosBySession(),
      [sessionId]: {
        items: existing,
        source,
        sealed: false,
        sealedAtMs: undefined,
        turnFailed: false,
        updatedAtMs: now,
        messageIndex: messageIndex ?? prev?.messageIndex,
        expanded: prev?.expanded ?? false,
      },
    });
    return;
  }

  if (clear || items.length === 0) {
    todosBySession.set({ ...todosBySession(), [sessionId]: undefined });
    return;
  }
  todosBySession.set({
    ...todosBySession(),
    [sessionId]: {
      items,
      source,
      sealed: false,
      sealedAtMs: undefined,
      turnFailed: false,
      updatedAtMs: now,
      messageIndex: messageIndex ?? prev?.messageIndex,
      expanded: prev?.expanded ?? false,
    },
  });
}

export function toggleSessionTodoExpanded(sessionId: string): void {
  const prev = todosBySession()[sessionId];
  if (!prev) return;
  todosBySession.set({
    ...todosBySession(),
    [sessionId]: { ...prev, expanded: !prev.expanded },
  });
}

export function setSessionTodoExpanded(sessionId: string, expanded: boolean): void {
  const prev = todosBySession()[sessionId];
  if (!prev || prev.expanded === expanded) return;
  todosBySession.set({
    ...todosBySession(),
    [sessionId]: { ...prev, expanded },
  });
}

export function dismissSessionTodoPill(sessionId: string, signature: string): void {
  if (!sessionId) return;
  dismissedTodoSignatureBySession.set({
    ...dismissedTodoSignatureBySession(),
    [sessionId]: signature,
  });
  setSessionTodoExpanded(sessionId, false);
}

export function sealSessionTodos(sessionId: string, options?: { turnFailed?: boolean }): void {
  const prev = todosBySession()[sessionId];
  if (!prev) return;
  if (options?.turnFailed && prev.source === "codex_plan") {
    todosBySession.set({
      ...todosBySession(),
      [sessionId]: { ...prev, turnFailed: true, expanded: false },
    });
    return;
  }
  todosBySession.set({
    ...todosBySession(),
    [sessionId]: { ...prev, sealed: true, sealedAtMs: Date.now(), expanded: false },
  });
}

// ---------------------------------------------------------------------------
// Pending Queue helpers
// ---------------------------------------------------------------------------

export function enqueueFollowUpMessage(
  sessionId: string,
  text: string,
  origin?: QueuedFollowUpItem["origin"],
): QueuedFollowUpItem {
  const item: QueuedFollowUpItem = {
    id: `q-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    text,
    createdAt: Date.now(),
    origin: origin ?? { kind: "user" },
  };
  const current = queuedMessagesBySession()[sessionId] ?? [];
  queuedMessagesBySession.set({
    ...queuedMessagesBySession(),
    [sessionId]: [...current, item],
  });
  return item;
}

export function removeQueuedMessage(sessionId: string, itemId: string): void {
  const current = queuedMessagesBySession()[sessionId] ?? [];
  queuedMessagesBySession.set({
    ...queuedMessagesBySession(),
    [sessionId]: current.filter((it) => it.id !== itemId),
  });
  if (queueEditingIdBySession()[sessionId] === itemId) {
    queueEditingIdBySession.set({ ...queueEditingIdBySession(), [sessionId]: null });
  }
}

export function moveQueuedMessage(sessionId: string, itemId: string, delta: -1 | 1): void {
  const current = [...(queuedMessagesBySession()[sessionId] ?? [])];
  const idx = current.findIndex((it) => it.id === itemId);
  if (idx < 0) return;
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= current.length) return;
  const [moved] = current.splice(idx, 1);
  current.splice(nextIdx, 0, moved);
  queuedMessagesBySession.set({
    ...queuedMessagesBySession(),
    [sessionId]: current,
  });
}

export function updateQueuedMessageText(sessionId: string, itemId: string, text: string): void {
  const clean = text.trim();
  if (!clean) {
    removeQueuedMessage(sessionId, itemId);
    return;
  }
  const current = queuedMessagesBySession()[sessionId] ?? [];
  queuedMessagesBySession.set({
    ...queuedMessagesBySession(),
    [sessionId]: current.map((it) => (it.id === itemId ? { ...it, text: clean } : it)),
  });
  queueEditingIdBySession.set({ ...queueEditingIdBySession(), [sessionId]: null });
}

export function setQueuePaused(sessionId: string, paused: boolean): void {
  queuePausedBySession.set({ ...queuePausedBySession(), [sessionId]: paused });
  if (!paused) {
    queueSteerUncertainBySession.set({ ...queueSteerUncertainBySession(), [sessionId]: false });
  }
}

export function popNextQueuedMessage(sessionId: string): QueuedFollowUpItem | null {
  if (queuePausedBySession()[sessionId]) return null;
  const current = queuedMessagesBySession()[sessionId] ?? [];
  if (current.length === 0) return null;
  const editingId = queueEditingIdBySession()[sessionId];
  if (editingId && current[0].id === editingId) return null;
  const [first, ...rest] = current;
  queuedMessagesBySession.set({
    ...queuedMessagesBySession(),
    [sessionId]: rest,
  });
  return first;
}

// ---------------------------------------------------------------------------
// Lineage, Turn Changes & Error Retry helpers
// ---------------------------------------------------------------------------

export function recordSessionLineage(sessionId: string, record: SessionLineageRecord): void {
  sessionLineageMap.set({ ...sessionLineageMap(), [sessionId]: record });
}

export function clearPendingNativeFork(sessionId: string): void {
  const cur = sessionLineageMap()[sessionId];
  if (!cur?.pendingNativeFork) return;
  sessionLineageMap.set({
    ...sessionLineageMap(),
    [sessionId]: { ...cur, pendingNativeFork: false },
  });
}

export function recordUserMessageUuid(messageId: string, uuid: string): void {
  userUuidByMessageId.set({ ...userUuidByMessageId(), [messageId]: uuid });
}

export function recordTurnChanges(
  messageId: string,
  diff: string,
  explicitFiles?: TurnChangedFile[],
): void {
  const prev = turnChangesByMessageId()[messageId];
  const parsedFiles = explicitFiles?.length ? explicitFiles : parseUnifiedDiffFiles(diff);
  const mergedFiles = [...(prev?.files ?? [])];
  for (const f of parsedFiles) {
    const idx = mergedFiles.findIndex((m) => m.path === f.path);
    if (idx >= 0) mergedFiles[idx] = f;
    else mergedFiles.push(f);
  }
  turnChangesByMessageId.set({
    ...turnChangesByMessageId(),
    [messageId]: {
      diff: diff || prev?.diff || "",
      files: mergedFiles,
      undone: false,
    },
  });
}

export function markTurnChangesUndone(messageId: string, undone: boolean): void {
  const prev = turnChangesByMessageId()[messageId];
  if (!prev) return;
  turnChangesByMessageId.set({
    ...turnChangesByMessageId(),
    [messageId]: { ...prev, undone },
  });
}

export function setErrorRetryText(sessionId: string, text: string | undefined): void {
  errorRetryTextBySession.set({ ...errorRetryTextBySession(), [sessionId]: text });
}
