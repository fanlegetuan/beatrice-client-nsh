import { signal } from "nsh";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  cancelChatQueued,
  cancelChatWakeup,
  deleteChatDraftRestore,
  dismissChatMessageFailure,
  fetchChatDraftRestores,
  fetchChatInteractions,
  fetchChatPending,
  fetchChatUnreadSummary,
  fetchChatWakeups,
  fetchPinnedChatEmployees,
  fetchSpacePendingChats,
  markAllSpaceChatsRead,
  pinChatEmployee,
  pollChatCommand,
  prioritizeChatQueued,
  regenerateChatQuickActions,
  requestChatFileAccess,
  retryChatWakeup,
  extractChatForkAnchors,
  fetchChatConversationEvents,
  isForkableChatAnchor,
  submitChatCommand,
  unpinChatEmployee,
  type ChatDraftRestoreItem,
  type ChatInteractionItem,
  type ChatPendingRun,
  type ChatWakeupItem,
  type TeamChatForkAnchor,
} from "../../transport/teamP2Client";
import type { AwbSessionCredentials, ConnectionMode } from "../../transport/types";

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


export function resetChatP2State(): void {
  chatUnreadBySpace.set({});
  pinnedChatEmployeeIds.set([]);
  spacePendingChats.set([]);
  activeChatPending.set({ run_id: null, status: null, queued: [] });
  activeChatWakeups.set([]);
  activeChatInteractions.set({ interactions: [], generation: "", revision: 0 });
  activeChatDraftRestores.set([]);
  activeChatForkAnchors.set([]);
  activeChatEventsRevision.set(0);
}

export function seedDemoChatP2State(): void {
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
