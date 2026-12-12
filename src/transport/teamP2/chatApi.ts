import type { RefreshTokenFn } from "../nodeClient";
import { teamRequest } from "../team/core";
import type { AwbSessionCredentials } from "../types";

// ---------------------------------------------------------------------------
// Group 1 — Team 1:1 Employee Chat Depth
// ---------------------------------------------------------------------------

export interface ChatPendingRun {
  run_id: string | null;
  status: string | null;
  created_at?: string;
  started_at?: string | null;
  wait_reason?: string | null;
  queued: Array<{
    run_id: string;
    status: string;
    created_at: string;
    message_id: string | null;
    wakeup_id?: string | null;
    content: string;
  }>;
  can_supplement?: boolean;
}

export interface ChatWakeupItem {
  id: string;
  title: string;
  kind: "time" | "condition" | "check";
  status: "active" | "fired" | "expired" | "cancelled" | "failed";
  source_message_id: string | null;
  last_run_id: string | null;
  last_run_status: string | null;
  next_eval_at: string;
  expires_at: string;
  end_reason: string | null;
}

export interface ChatInteractionItem {
  id: string;
  run_id: string;
  generation: string;
  request_id: string | number;
  kind: string;
  request: Record<string, unknown>;
  status: "pending" | "replied";
}

export interface ChatDraftRestoreItem {
  id: string;
  content: string;
  attachments: Array<{ id: string; filename: string; size_bytes: number; content_type: string }>;
}

export interface ConversationCommandResult {
  command_id: string;
  status: string;
  revision: number;
  generation: string;
  result?: { target_chat_id?: string };
  error?: unknown;
}

export async function fetchChatUnreadSummary(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, number>> {
  const res = await teamRequest<Record<string, number>>(
    creds,
    "GET",
    "/team/v1/chats/unread-summary",
    undefined,
    refreshToken,
  );
  return res && typeof res === "object" ? res : {};
}

export async function markAllSpaceChatsRead(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ chat_ids: string[]; read_at: string }> {
  return teamRequest<{ chat_ids: string[]; read_at: string }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chats/read-all`,
    {},
    refreshToken,
  );
}

export async function fetchSpacePendingChats(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ run_id: string; status: string; chat_id: string; awaiting: boolean }>> {
  const res = await teamRequest<Array<{ run_id: string; status: string; chat_id: string; awaiting: boolean }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chats/pending`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchPinnedChatEmployees(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ employee_id: string; position: number }>> {
  const res = await teamRequest<Array<{ employee_id: string; position: number }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chat-pinned-employees`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function pinChatEmployee(
  creds: AwbSessionCredentials,
  spaceId: string,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ employee_id: string; position: number }> {
  return teamRequest<{ employee_id: string; position: number }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chat-pinned-employees`,
    { employee_id: employeeId },
    refreshToken,
  );
}

export async function unpinChatEmployee(
  creds: AwbSessionCredentials,
  spaceId: string,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/chat-pinned-employees/${encodeURIComponent(employeeId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchChatPending(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ChatPendingRun> {
  const res = await teamRequest<ChatPendingRun>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/pending`,
    undefined,
    refreshToken,
  );
  return {
    run_id: res?.run_id ?? null,
    status: res?.status ?? null,
    created_at: res?.created_at,
    started_at: res?.started_at,
    wait_reason: res?.wait_reason,
    queued: Array.isArray(res?.queued) ? res.queued : [],
    can_supplement: res?.can_supplement,
  };
}

export async function cancelChatQueued(
  creds: AwbSessionCredentials,
  chatId: string,
  runId?: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ cancelled: Array<{ run_id: string; content: string }> }> {
  const qs = runId ? `?run_id=${encodeURIComponent(runId)}` : "";
  return teamRequest<{ cancelled: Array<{ run_id: string; content: string }> }>(
    creds,
    "DELETE",
    `/team/v1/chats/${encodeURIComponent(chatId)}/queued${qs}`,
    undefined,
    refreshToken,
  );
}

export async function prioritizeChatQueued(
  creds: AwbSessionCredentials,
  chatId: string,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ run_id: string; active_run_id: string }> {
  return teamRequest<{ run_id: string; active_run_id: string }>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/queued/${encodeURIComponent(runId)}/prioritize`,
    {},
    refreshToken,
  );
}

export async function dismissChatMessageFailure(
  creds: AwbSessionCredentials,
  chatId: string,
  messageId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/dismiss-failure`,
    {},
    refreshToken,
  );
}

export async function fetchChatWakeups(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ChatWakeupItem[]> {
  const res = await teamRequest<ChatWakeupItem[]>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/wakeups`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function cancelChatWakeup(
  creds: AwbSessionCredentials,
  chatId: string,
  wakeupId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ChatWakeupItem> {
  return teamRequest<ChatWakeupItem>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/wakeups/${encodeURIComponent(wakeupId)}/cancel`,
    {},
    refreshToken,
  );
}

export async function retryChatWakeup(
  creds: AwbSessionCredentials,
  chatId: string,
  wakeupId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ChatWakeupItem> {
  return teamRequest<ChatWakeupItem>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/wakeups/${encodeURIComponent(wakeupId)}/retry`,
    {},
    refreshToken,
  );
}

export interface TeamRawConversationEvent {
  chat_id: string;
  run_id: string;
  engine: "claude" | "codex";
  seq: number;
  run_seq?: number;
  generation: string;
  direction: "inbound" | "outbound";
  event: Record<string, unknown>;
  created_at?: string;
}

export interface TeamRawConversationPage {
  events: TeamRawConversationEvent[];
  next_cursor: number;
  high_watermark: number;
  generation: string;
  revision: number;
}

export interface TeamChatForkAnchor {
  kind: "user" | "assistant";
  runId: string;
  seq: number;
  generation: string;
  engine: "claude" | "codex";
  sessionId?: string;
  userUuid?: string;
  assistantUuid?: string;
  turnId?: string;
  threadStart?: boolean;
}

export async function fetchChatConversationEvents(
  creds: AwbSessionCredentials,
  chatId: string,
  afterSeq = 0,
  refreshToken?: RefreshTokenFn,
): Promise<TeamRawConversationPage> {
  const res = await teamRequest<Partial<TeamRawConversationPage>>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/events?after_seq=${Math.max(0, Math.floor(afterSeq))}&limit=2000`,
    undefined,
    refreshToken,
  );
  return {
    events: Array.isArray(res?.events) ? res.events : [],
    next_cursor: typeof res?.next_cursor === "number" ? res.next_cursor : 0,
    high_watermark: typeof res?.high_watermark === "number" ? res.high_watermark : 0,
    generation: typeof res?.generation === "string" ? res.generation : "",
    revision: typeof res?.revision === "number" ? res.revision : 0,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Matches Beatrice `TeamConversationActions.tsx:40` restore/fork eligibility rule. */
export function isForkableChatAnchor(anchor: TeamChatForkAnchor | null | undefined): boolean {
  if (!anchor?.sessionId) return false;
  return anchor.engine === "claude"
    ? Boolean(anchor.assistantUuid)
    : Boolean(anchor.turnId || anchor.threadStart);
}

/**
 * Extracts engine-native fork anchors from Control Plane `/team/v1/chats/:id/events`,
 * aligned with Beatrice `main/team/teamConversation.ts:588-715`.
 */
export function extractChatForkAnchors(page: TeamRawConversationPage): {
  revision: number;
  anchors: TeamChatForkAnchor[];
} {
  const runAnchors = new Map<string, TeamChatForkAnchor>();
  const codexTrackers = new Map<
    string,
    { rootThreadId?: string; completedTurnId?: string; pendingThreads: Map<string | number, string>; children: Set<string> }
  >();
  const anchors: TeamChatForkAnchor[] = [];

  const upsert = (anchor: TeamChatForkAnchor) => {
    const idx = anchors.findIndex(
      (existing) =>
        existing.runId === anchor.runId &&
        existing.generation === anchor.generation &&
        existing.kind === anchor.kind &&
        existing.seq === anchor.seq,
    );
    if (idx >= 0) anchors[idx] = anchor;
    else anchors.push(anchor);
  };

  for (const raw of page.events) {
    const event = asRecord(raw.event);
    const key = JSON.stringify([raw.generation, raw.run_id]);

    if (event.type === "team_native_turn_completed" && typeof event.native_turn_id === "string") {
      const current = runAnchors.get(key);
      if (current) {
        const updated: TeamChatForkAnchor = {
          ...current,
          kind: "assistant",
          seq: raw.seq,
          ...(raw.engine === "codex" ? { turnId: event.native_turn_id, threadStart: false } : {}),
        };
        runAnchors.set(key, updated);
        upsert(updated);
      }
      continue;
    }

    const fresh = event.type === "team_run_started" && event.fresh_execution === true;
    const previous = fresh
      ? undefined
      : runAnchors.get(key) ??
        [...runAnchors.values()]
          .reverse()
          .find((a) => a.generation === raw.generation && a.engine === raw.engine);
    const anchor: TeamChatForkAnchor = {
      ...previous,
      kind: "assistant",
      runId: raw.run_id,
      seq: raw.seq,
      generation: raw.generation,
      engine: raw.engine,
    };
    if (fresh || previous) runAnchors.set(key, anchor);
    let observed = false;

    if (raw.engine === "claude") {
      if (
        ["system", "user", "assistant"].includes(String(event.type)) &&
        typeof event.session_id === "string" &&
        event.session_id
      ) {
        if (anchor.sessionId && anchor.sessionId !== event.session_id) {
          delete anchor.assistantUuid;
          delete anchor.userUuid;
          delete anchor.turnId;
          anchor.threadStart = true;
        }
        anchor.sessionId = event.session_id;
        observed = true;
      }
      const message = asRecord(event.message);
      const toolReply =
        Array.isArray(message.content) &&
        message.content.some((block) => asRecord(block).type === "tool_result");
      if (
        (event.type === "user" || event.type === "assistant") &&
        !toolReply &&
        typeof event.uuid === "string" &&
        event.uuid &&
        !event.parent_tool_use_id
      ) {
        if (event.type === "user") {
          anchor.userUuid = event.uuid;
          anchor.turnId = event.uuid;
          anchor.threadStart = !anchor.assistantUuid;
          if (raw.direction === "outbound") {
            upsert({ ...anchor, kind: "user" });
          }
        } else {
          anchor.assistantUuid = event.uuid;
          anchor.threadStart = false;
        }
        observed = true;
      }
    } else {
      const params = asRecord(event.params);
      const result = asRecord(event.result);
      const thread = Object.keys(asRecord(params.thread)).length ? asRecord(params.thread) : asRecord(result.thread);
      const turn = Object.keys(asRecord(params.turn)).length ? asRecord(params.turn) : asRecord(result.turn);
      let tracking = codexTrackers.get(key);
      if (!tracking || fresh) {
        const priorCompleted = fresh
          ? undefined
          : [...codexTrackers.values()]
              .reverse()
              .find((v) => v.rootThreadId === previous?.sessionId)?.completedTurnId;
        tracking = {
          rootThreadId: previous?.sessionId,
          completedTurnId: priorCompleted,
          pendingThreads: new Map(),
          children: new Set(),
        };
        codexTrackers.set(key, tracking);
      }
      if (raw.direction === "outbound" && event.method === "turn/start") {
        upsert({
          kind: "user",
          runId: raw.run_id,
          seq: raw.seq,
          generation: raw.generation,
          engine: raw.engine,
          sessionId: tracking.rootThreadId,
          threadStart: !tracking.completedTurnId,
          ...(tracking.completedTurnId ? { turnId: tracking.completedTurnId } : {}),
        });
      }
      const rpcId = event.id;
      if (raw.direction === "outbound" && (typeof rpcId === "string" || typeof rpcId === "number")) {
        tracking.pendingThreads.delete(rpcId);
        if (event.method === "thread/start" || event.method === "thread/resume") {
          tracking.pendingThreads.set(rpcId, String(event.method));
        }
        continue;
      }
      let rootResponse = false;
      if (raw.direction === "inbound" && event.method === undefined && (typeof rpcId === "string" || typeof rpcId === "number")) {
        rootResponse = tracking.pendingThreads.has(rpcId);
        tracking.pendingThreads.delete(rpcId);
      }
      if (raw.direction !== "inbound") continue;
      const source = asRecord(thread.source);
      const child =
        Object.prototype.hasOwnProperty.call(source, "subAgent") ||
        Object.prototype.hasOwnProperty.call(source, "sub_agent") ||
        (typeof thread.source === "string" && /sub.?agent/i.test(thread.source));
      const sessionId =
        typeof params.threadId === "string"
          ? params.threadId
          : typeof thread.id === "string"
            ? thread.id
            : undefined;
      if (sessionId && child) tracking.children.add(sessionId);
      if (sessionId && !child && (rootResponse || (!tracking.rootThreadId && event.method === "thread/started"))) {
        tracking.rootThreadId = sessionId;
        if (anchor.sessionId !== sessionId) {
          delete anchor.turnId;
          anchor.threadStart = true;
        }
        anchor.sessionId = sessionId;
        observed = true;
      }
      if (!sessionId || sessionId !== tracking.rootThreadId || tracking.children.has(sessionId)) continue;
      if (typeof turn.id === "string" && turn.id && (event.method === "turn/started" || event.method === "turn/completed")) {
        anchor.turnId = turn.id;
        anchor.threadStart = false;
        if (event.method === "turn/completed") tracking.completedTurnId = turn.id;
        observed = true;
      } else if (event.method === "thread/started" && !anchor.turnId) {
        anchor.threadStart = true;
        observed = true;
      }
    }

    if (observed) {
      runAnchors.set(key, anchor);
      if (anchor.userUuid && raw.engine === "claude" && event.type === "user" && raw.direction === "outbound") {
        continue;
      }
      upsert(anchor);
    }
  }

  return { revision: page.revision, anchors };
}

/** Builds exact `POST /team/v1/chats/:id/commands` fork payload matching `TeamConversationActions.tsx:28-32`. */
export function buildChatForkCommandBody(
  revision: number,
  anchor: TeamChatForkAnchor,
): Record<string, unknown> {
  return {
    expected_revision: revision,
    type: "fork",
    anchor: {
      kind: anchor.kind,
      session_id: anchor.sessionId,
      user_uuid: anchor.userUuid,
      assistant_uuid: anchor.assistantUuid,
      turn_id: anchor.turnId,
      thread_start: anchor.threadStart,
      seq: anchor.seq,
      run_id: anchor.runId,
    },
  };
}

export async function submitChatCommand(
  creds: AwbSessionCredentials,
  chatId: string,
  body: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<ConversationCommandResult> {
  const requestId =
    typeof body.request_id === "string" && body.request_id
      ? body.request_id
      : `cmd-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  return teamRequest<ConversationCommandResult>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/commands`,
    { ...body, request_id: requestId },
    refreshToken,
  );
}

export async function pollChatCommand(
  creds: AwbSessionCredentials,
  chatId: string,
  commandId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ConversationCommandResult> {
  return teamRequest<ConversationCommandResult>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/commands/${encodeURIComponent(commandId)}`,
    undefined,
    refreshToken,
  );
}

export async function regenerateChatQuickActions(
  creds: AwbSessionCredentials,
  chatId: string,
  messageId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ message_id: string }> {
  return teamRequest<{ message_id: string }>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/quick-actions/regenerate`,
    { message_id: messageId },
    refreshToken,
  );
}

export async function fetchChatInteractions(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ interactions: ChatInteractionItem[]; generation: string; revision: number }> {
  const res = await teamRequest<{ interactions?: ChatInteractionItem[]; generation?: string; revision?: number }>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/interactions`,
    undefined,
    refreshToken,
  );
  return {
    interactions: Array.isArray(res?.interactions) ? res.interactions : [],
    generation: String(res?.generation ?? ""),
    revision: Number(res?.revision ?? 0),
  };
}

export async function requestChatFileAccess(
  creds: AwbSessionCredentials,
  chatId: string,
  filePath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ node: { url: string }; token: string; root: string; path: string }> {
  return teamRequest<{ node: { url: string }; token: string; root: string; path: string }>(
    creds,
    "POST",
    `/team/v1/chats/${encodeURIComponent(chatId)}/file-access`,
    { path: filePath },
    refreshToken,
  );
}

export async function fetchChatDraftRestores(
  creds: AwbSessionCredentials,
  chatId: string,
  refreshToken?: RefreshTokenFn,
): Promise<ChatDraftRestoreItem[]> {
  const res = await teamRequest<{ restores?: ChatDraftRestoreItem[] }>(
    creds,
    "GET",
    `/team/v1/chats/${encodeURIComponent(chatId)}/draft-restores`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res?.restores) ? res.restores : [];
}

export async function deleteChatDraftRestore(
  creds: AwbSessionCredentials,
  chatId: string,
  restoreId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/chats/${encodeURIComponent(chatId)}/draft-restores/${encodeURIComponent(restoreId)}`,
    undefined,
    refreshToken,
  );
}

