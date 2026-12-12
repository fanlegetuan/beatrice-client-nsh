import { buildCpFetchTarget } from "./controlPlane";
import type { RefreshTokenFn } from "./nodeClient";
import { teamRequest } from "./teamClient";
import type { AwbSessionCredentials } from "./types";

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

// ---------------------------------------------------------------------------
// Group 2 — Comments, Issues, Inbox, Runs, Blobs & Feedback Updates
// ---------------------------------------------------------------------------

export interface IssuePullRequestDiff {
  files: Array<{
    old_path: string;
    new_path: string;
    status: "added" | "deleted" | "renamed" | "modified";
    diff: string;
    too_large: boolean;
  }>;
  truncated: boolean;
  web_url: string;
}

export interface IssueChildDoneState {
  id: string | null;
  revision: number;
  enabled: boolean;
  space_enabled: boolean;
  instruction: string;
  default_instruction: string;
  customized: boolean;
  paused_reason: string | null;
  blocked: string;
  issue_closed: boolean;
}

export interface WorkflowHandoffPreview {
  handoff: boolean;
  workflow_name?: string;
  from_status: string;
  to_status: string;
  handler_type?: string;
  handler_id?: string;
  brief?: string;
}

export interface TeamRunMessageEntry {
  run_id: string;
  seq: number;
  type: string;
  tool: string | null;
  call_id: string | null;
  content: string | null;
  input: unknown;
  output: string | null;
  created_at?: string;
  output_truncated?: boolean;
}

export interface FeedbackUpdateEvent {
  id: string;
  number: number;
  kind: "reply" | "closed" | "reopened";
  noteId: number | null;
  occurredAt: string;
}

export async function updateTeamComment(
  creds: AwbSessionCredentials,
  commentId: string,
  body: {
    content: string;
    expected_revision: number;
    attachment_ids?: string[];
    inline_attachment_ids?: string[];
    suppress_employee_ids?: string[];
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "PATCH",
    `/team/v1/comments/${encodeURIComponent(commentId)}`,
    {
      content: body.content,
      expected_revision: body.expected_revision,
      attachment_ids: body.attachment_ids ?? [],
      inline_attachment_ids: body.inline_attachment_ids ?? [],
      suppress_employee_ids: body.suppress_employee_ids ?? [],
    },
    refreshToken,
  );
}

export async function deleteTeamComment(
  creds: AwbSessionCredentials,
  commentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/comments/${encodeURIComponent(commentId)}`, undefined, refreshToken);
}

export async function fetchCommentSubIssuePreview(
  creds: AwbSessionCredentials,
  anchorCommentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ anchor_comment_id: string; capture_token: string; source_issue?: Record<string, unknown> }> {
  return teamRequest<{ anchor_comment_id: string; capture_token: string; source_issue?: Record<string, unknown> }>(
    creds,
    "GET",
    `/team/v1/comments/${encodeURIComponent(anchorCommentId)}/sub-issue-preview`,
    undefined,
    refreshToken,
  );
}

export async function createSubIssueFromComment(
  creds: AwbSessionCredentials,
  anchorCommentId: string,
  body:
    | {
        mode: "agent";
        capture_token?: string;
        quick_create: { employee_id?: string; squad_id?: string; prompt: string; project_id?: string; priority?: string };
      }
    | {
        mode: "manual";
        capture_token?: string;
        issue: {
          title: string;
          description: string;
          status: string;
          priority: string;
          assignee_type: string | null;
          assignee_id: string | null;
          project_id: string | null;
          parent_id: string | null;
          stage: number | null;
          start_date: string | null;
          due_date: string | null;
          label_ids: string[];
          attachment_ids: string[];
          inline_attachment_ids: string[];
        };
      },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "POST",
    `/team/v1/comments/${encodeURIComponent(anchorCommentId)}/sub-issues`,
    body,
    refreshToken,
  );
}

export async function fetchIssueChildren(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ issues: Array<Record<string, unknown>>; groups: Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }> }> {
  const res = await teamRequest<{
    issues?: Array<Record<string, unknown>>;
    groups?: Array<{ stage: number | null; issue_ids: string[]; total: number; closed: number }>;
  }>(creds, "GET", `/team/v1/issues/${encodeURIComponent(issueId)}/children`, undefined, refreshToken);
  return {
    issues: Array.isArray(res?.issues) ? res.issues : [],
    groups: Array.isArray(res?.groups) ? res.groups : [],
  };
}

export async function toggleIssueReaction(
  creds: AwbSessionCredentials,
  issueId: string,
  emoji: string,
  remove = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    remove ? "DELETE" : "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/reactions`,
    { emoji },
    refreshToken,
  );
}

export async function markIssueInboxRead(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/read`, {}, refreshToken);
}

export async function fetchIssueInboxSnooze(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ eligible: boolean; until: string | null }> {
  return teamRequest<{ eligible: boolean; until: string | null }>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/snooze`,
    undefined,
    refreshToken,
  );
}

export async function setIssueInboxSnooze(
  creds: AwbSessionCredentials,
  issueId: string,
  until: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<{ previous_until: string | null }> {
  return teamRequest<{ previous_until: string | null }>(
    creds,
    "PUT",
    `/team/v1/issues/${encodeURIComponent(issueId)}/inbox/snooze`,
    { until },
    refreshToken,
  );
}

export async function markIssueUnreadRead(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/issues/${encodeURIComponent(issueId)}/unread/read`, {}, refreshToken);
}

export async function fetchIssuePullRequestDiff(
  creds: AwbSessionCredentials,
  issueId: string,
  prId: string,
  refreshToken?: RefreshTokenFn,
): Promise<IssuePullRequestDiff> {
  const res = await teamRequest<IssuePullRequestDiff>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/pull-requests/${encodeURIComponent(prId)}/diff`,
    undefined,
    refreshToken,
  );
  return {
    files: Array.isArray(res?.files) ? res.files : [],
    truncated: Boolean(res?.truncated),
    web_url: String(res?.web_url ?? ""),
  };
}

export async function previewCommentTriggers(
  creds: AwbSessionCredentials,
  issueId: string,
  body: { content: string; parent_id: string | null; editing_comment_id?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ employees: Array<{ id: string; name: string; source: string; reason: string }>; blocked: Array<{ target_type: string; target_id: string; reason_code: string }> }> {
  const res = await teamRequest<{
    employees?: Array<{ id: string; name: string; source: string; reason: string }>;
    blocked?: Array<{ target_type: string; target_id: string; reason_code: string }>;
  }>(
    creds,
    "POST",
    `/team/v1/issues/${encodeURIComponent(issueId)}/comments/trigger-preview`,
    body,
    refreshToken,
  );
  return {
    employees: Array.isArray(res?.employees) ? res.employees : [],
    blocked: Array.isArray(res?.blocked) ? res.blocked : [],
  };
}

export async function fetchIssueChildDoneWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<IssueChildDoneState> {
  return teamRequest<IssueChildDoneState>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/system-wakeups/child_done`,
    undefined,
    refreshToken,
  );
}

export async function updateIssueChildDoneWakeup(
  creds: AwbSessionCredentials,
  issueId: string,
  body: { enabled: boolean } | { instruction: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `/team/v1/issues/${encodeURIComponent(issueId)}/system-wakeups/child_done`,
    body,
    refreshToken,
  );
}

export async function previewIssueWorkflowHandoff(
  creds: AwbSessionCredentials,
  issueId: string,
  toStatusKey: string,
  refreshToken?: RefreshTokenFn,
): Promise<WorkflowHandoffPreview> {
  return teamRequest<WorkflowHandoffPreview>(
    creds,
    "GET",
    `/team/v1/issues/${encodeURIComponent(issueId)}/workflow-handoff?status=${encodeURIComponent(toStatusKey)}`,
    undefined,
    refreshToken,
  );
}

export async function quickCreateSpaceIssue(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    employee_id?: string;
    squad_id?: string;
    prompt: string;
    project_id?: string;
    priority?: string;
    due_date?: string;
    parent_issue_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/quick-create`,
    body,
    refreshToken,
  );
}

export async function previewSpaceIssueTriggers(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    is_create: true;
    status: string;
    assignee_type: string | null;
    assignee_id: string | null;
    project_id: string | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ total_count: number }> {
  const res = await teamRequest<{ total_count?: number }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/trigger-preview`,
    body,
    refreshToken,
  );
  return { total_count: Number(res?.total_count ?? 0) };
}

export async function unarchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/inbox/${encodeURIComponent(inboxId)}/unarchive`, {}, refreshToken);
}

export async function markInboxUnread(
  creds: AwbSessionCredentials,
  inboxId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/inbox/${encodeURIComponent(inboxId)}/unread`, {}, refreshToken);
}

export async function unsubscribeArchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  scope: "issue" | "subtree" = "issue",
  refreshToken?: RefreshTokenFn,
): Promise<{ unsubscribed_at: string | null }> {
  return teamRequest<{ unsubscribed_at: string | null }>(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/unsubscribe-archive`,
    { scope },
    refreshToken,
  );
}

export async function undoUnsubscribeArchiveInboxItem(
  creds: AwbSessionCredentials,
  inboxId: string,
  unsubscribedAt: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/inbox/${encodeURIComponent(inboxId)}/unsubscribe-archive/undo`,
    { unsubscribed_at: unsubscribedAt },
    refreshToken,
  );
}

export async function fetchInboxUnreadSummary(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, number>> {
  const res = await teamRequest<Record<string, number>>(
    creds,
    "GET",
    "/team/v1/inbox/unread-summary",
    undefined,
    refreshToken,
  );
  return res && typeof res === "object" ? res : {};
}

export async function fetchArchivedInboxPage(
  creds: AwbSessionCredentials,
  spaceId: string,
  opts?: { cursor?: string; limit?: number },
  refreshToken?: RefreshTokenFn,
): Promise<{ items: Array<Record<string, unknown>>; next_cursor: string | null; has_more: boolean }> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 50));
  if (opts?.cursor) params.set("cursor", opts.cursor);
  const res = await teamRequest<{
    items?: Array<Record<string, unknown>>;
    next_cursor?: string | null;
    has_more?: boolean;
  }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox/archived/page?${params.toString()}`,
    undefined,
    refreshToken,
  );
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    next_cursor: res?.next_cursor ?? null,
    has_more: Boolean(res?.has_more),
  };
}

export async function fetchRunsBatch(
  creds: AwbSessionCredentials,
  runIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; model: string; status: string; usage?: { input_tokens: number; output_tokens: number; cost_usd: number } }>> {
  const batch = runIds.slice(0, 100);
  if (!batch.length) return [];
  const res = await teamRequest<Array<{ id: string; model: string; status: string; usage?: { input_tokens: number; output_tokens: number; cost_usd: number } }>>(
    creds,
    "GET",
    `/team/v1/runs?ids=${encodeURIComponent(batch.join(","))}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchRunDetail(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest<Record<string, unknown>>(
    creds,
    "GET",
    `/team/v1/runs/${encodeURIComponent(runId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchRunMessages(
  creds: AwbSessionCredentials,
  runId: string,
  after = 0,
  refreshToken?: RefreshTokenFn,
): Promise<TeamRunMessageEntry[]> {
  const res = await teamRequest<TeamRunMessageEntry[]>(
    creds,
    "GET",
    `/team/v1/runs/${encodeURIComponent(runId)}/messages?after=${after}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function retryRunSourceContext(
  creds: AwbSessionCredentials,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/runs/${encodeURIComponent(runId)}/retry-source-context`, {}, refreshToken);
}

export async function fetchSpaceRuns(
  creds: AwbSessionCredentials,
  spaceId: string,
  opts?: { status?: string; employeeId?: string; limit?: number; includeChats?: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<Array<Record<string, unknown>>> {
  const qs = new URLSearchParams();
  if (opts?.status) qs.set("status", opts.status);
  if (opts?.employeeId) qs.set("employee_id", opts.employeeId);
  if (opts?.includeChats) qs.set("include_chats", "true");
  qs.set("limit", String(opts?.limit ?? 100));
  const res = await teamRequest<Array<Record<string, unknown>>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/runs?${qs.toString()}`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchBlobMetadata(
  creds: AwbSessionCredentials,
  blobId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ blob_id: string; filename: string; content_type: string; size_bytes: number; image_width?: number | null; image_height?: number | null }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/blobs/${encodeURIComponent(blobId)}/metadata`,
    undefined,
    refreshToken,
  );
}

export async function fetchBlobThumbnailBytes(
  creds: AwbSessionCredentials,
  blobId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Uint8Array | null> {
  const tryUrl = async (path: string, currentCreds: AwbSessionCredentials): Promise<Response> => {
    const { url, extraHeaders } = buildCpFetchTarget(currentCreds.controlPlaneUrl, path);
    return fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${currentCreds.nodeAccessToken}`, ...extraHeaders },
    });
  };
  let activeCreds = creds;
  let res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}/thumbnail`, activeCreds);
  if (res.status === 401 && refreshToken) {
    activeCreds = await refreshToken();
    res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}/thumbnail`, activeCreds);
  }
  if (!res.ok) {
    res = await tryUrl(`/team/v1/blobs/${encodeURIComponent(blobId)}`, activeCreds);
  }
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteTeamAttachment(
  creds: AwbSessionCredentials,
  attachmentId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/attachments/${encodeURIComponent(attachmentId)}`, undefined, refreshToken);
}

export async function fetchFeedbackUpdates(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<{ projectUrl: string; events: FeedbackUpdateEvent[] }> {
  const res = await teamRequest<{ projectUrl?: string; events?: FeedbackUpdateEvent[] }>(
    creds,
    "GET",
    "/team/v1/feedback-updates",
    undefined,
    refreshToken,
  );
  return {
    projectUrl: String(res?.projectUrl ?? ""),
    events: Array.isArray(res?.events) ? res.events : [],
  };
}

export async function markFeedbackUpdatesRead(
  creds: AwbSessionCredentials,
  ids: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    await teamRequest(
      creds,
      "POST",
      "/team/v1/feedback-updates/read",
      { ids: ids.slice(i, i + 100) },
      refreshToken,
    );
  }
}

// ---------------------------------------------------------------------------
// Group 3 — Employees, Goals, Projects, Squads, Skills, Templates, Space & Profile
// ---------------------------------------------------------------------------

export interface EmployeeDraftSessionSummary {
  id: string;
  engine: "claude" | "codex";
  name: string;
  last_message: string;
  updated_at: string;
}

export interface GoalMergeProtectionEntry {
  project_id: string;
  project_name: string;
  state: "protected" | "unprotected" | "unknown" | "no_connection" | "not_git";
  detail: string;
}

export interface SquadMemberStatusEntry {
  member_type: "employee" | "member";
  member_id: string;
  status: "working" | "idle" | "archived" | null;
  active_issues: Array<{ issue_id: string; identifier: string; title: string; issue_status: string }>;
  last_active_at: string | null;
}

export interface MyServerLocalSkill {
  name: string;
  description: string;
  provider: string;
  path: string;
  disabled: boolean;
}

export interface ServerProfileInfo {
  display_name: string;
  avatar: string;
  avatar_missing: boolean;
}

// --- Employees ---

export async function fetchEmployeeDetailById(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/employees/${encodeURIComponent(employeeId)}`, undefined, refreshToken);
}

export async function deleteTeamEmployee(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; deleted: boolean }> {
  return teamRequest(creds, "DELETE", `/team/v1/employees/${encodeURIComponent(employeeId)}`, undefined, refreshToken);
}

export async function cancelEmployeeTasks(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ cancelled: number }> {
  return teamRequest(creds, "POST", `/team/v1/employees/${encodeURIComponent(employeeId)}/cancel-tasks`, {}, refreshToken);
}

export async function fetchEmployeeDiskUsage(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ bytes: number | null }> {
  return teamRequest(creds, "GET", `/team/v1/employees/${encodeURIComponent(employeeId)}/disk-usage`, undefined, refreshToken);
}

export async function fetchEmployeeRevisions(
  creds: AwbSessionCredentials,
  employeeId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; created_at?: string; summary?: string }>> {
  const res = await teamRequest<
    | Array<{ id: string; created_at?: string; summary?: string }>
    | { revisions?: Array<{ id: string; created_at?: string; summary?: string }>; has_more?: boolean; next_cursor?: string | null }
  >(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/revisions?limit=50`,
    undefined,
    refreshToken,
  );
  if (Array.isArray(res)) return res;
  return Array.isArray(res?.revisions) ? res.revisions : [];
}

export async function fetchEmployeeUsage(
  creds: AwbSessionCredentials,
  employeeId: string,
  days = 30,
  refreshToken?: RefreshTokenFn,
  tz?: string,
): Promise<{ total_runs?: number; total_cost_usd?: number; daily?: Array<{ date: string; run_count: number }> }> {
  const viewerTz =
    tz ??
    (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
  const qs = new URLSearchParams({ days: String(days) });
  if (viewerTz) qs.set("tz", viewerTz);
  return teamRequest(
    creds,
    "GET",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/usage?${qs.toString()}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceIssueFacets(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ total: number; facets: Record<string, Record<string, number>> }> {
  const res = await teamRequest<{ total?: number; facets?: Record<string, Record<string, number>> }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/issues/facets`,
    undefined,
    refreshToken,
  );
  return {
    total: Number(res?.total ?? 0),
    facets: res?.facets && typeof res.facets === "object" ? res.facets : {},
  };
}

export async function transferEmployeeOwnership(
  creds: AwbSessionCredentials,
  employeeId: string,
  ownerId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/employees/${encodeURIComponent(employeeId)}/transfer`,
    { owner_id: ownerId },
    refreshToken,
  );
}

export async function ensureBeatriceEmployee(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: { engine: "claude" | "codex"; language: "zh" | "en"; model?: string; effort?: string },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> & { created: boolean }> {
  const wireBody: Record<string, unknown> = { engine: body.engine, language: body.language };
  if (body.model && body.effort) {
    wireBody.model = body.model;
    wireBody.effort = body.effort;
  }
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/beatrice`,
    wireBody,
    refreshToken,
  );
}

export async function sendEmployeeDraftTurn(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    message: string;
    engine: "claude" | "codex";
    model: string;
    session_id?: string;
    draft?: Record<string, unknown>;
    turn_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ session_id: string; reply: string; patch: Record<string, unknown>; messages: Array<Record<string, unknown>> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft`,
    body,
    refreshToken,
  );
}

export async function cancelEmployeeDraftTurn(
  creds: AwbSessionCredentials,
  spaceId: string,
  turnId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ cancelled: boolean }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft/cancel`,
    { turn_id: turnId },
    refreshToken,
  );
}

export async function listEmployeeDraftSessions(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<EmployeeDraftSessionSummary[]> {
  const res = await teamRequest<EmployeeDraftSessionSummary[]>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/employees/draft-sessions`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; space_id: string; engine: "claude" | "codex"; messages: Array<Record<string, unknown>>; draft: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

export async function saveEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  draft: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<{ saved: boolean }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}/draft`,
    { draft },
    refreshToken,
  );
}

export async function deleteEmployeeDraftSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ deleted: boolean }> {
  return teamRequest(
    creds,
    "DELETE",
    `/team/v1/employee-draft-sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    refreshToken,
  );
}

// --- Goals & Projects ---

export async function fetchGoalDetailById(
  creds: AwbSessionCredentials,
  goalId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/goals/${encodeURIComponent(goalId)}`, undefined, refreshToken);
}

export async function patchTeamGoal(
  creds: AwbSessionCredentials,
  goalId: string,
  patch: {
    title?: string;
    description?: string;
    scope?: string;
    constraints?: string;
    done_when?: string;
    stop_if?: string;
    token_budget?: number | null;
    due_date?: string | null;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/goals/${encodeURIComponent(goalId)}`, patch, refreshToken);
}

export async function fetchGoalMergeProtection(
  creds: AwbSessionCredentials,
  goalId: string,
  refreshToken?: RefreshTokenFn,
): Promise<GoalMergeProtectionEntry[]> {
  const res = await teamRequest<GoalMergeProtectionEntry[]>(
    creds,
    "GET",
    `/team/v1/goals/${encodeURIComponent(goalId)}/merge-protection`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchProjectDetailById(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/projects/${encodeURIComponent(projectId)}`, undefined, refreshToken);
}

export async function patchTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  patch: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "PATCH", `/team/v1/projects/${encodeURIComponent(projectId)}`, patch, refreshToken);
}

export async function deleteTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/projects/${encodeURIComponent(projectId)}`, undefined, refreshToken);
}

export async function archiveTeamProject(
  creds: AwbSessionCredentials,
  projectId: string,
  archived: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ paused_autopilot_ids?: string[] }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/projects/${encodeURIComponent(projectId)}/archive`,
    { archived },
    refreshToken,
  );
}

export async function fetchProjectSubscription(
  creds: AwbSessionCredentials,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ subscribed: boolean }> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/projects/${encodeURIComponent(projectId)}/subscription`,
    undefined,
    refreshToken,
  );
}

export async function setProjectSubscription(
  creds: AwbSessionCredentials,
  projectId: string,
  subscribed: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ subscribed: boolean }> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/projects/${encodeURIComponent(projectId)}/subscription`,
    { subscribed },
    refreshToken,
  );
}

export async function assignProjectWorkflow(
  creds: AwbSessionCredentials,
  projectId: string,
  body: { workflow_id: string | null; dry_run?: true; status_mapping?: Record<string, string> },
  refreshToken?: RefreshTokenFn,
): Promise<{ plan?: Record<string, unknown>; updated_issues?: number }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/projects/${encodeURIComponent(projectId)}/workflow`,
    body,
    refreshToken,
  );
}

export async function fetchProjectResourceFileContent(
  creds: AwbSessionCredentials,
  resourceId: string,
  query: { path?: string; versionId?: string },
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const qs = query.versionId
    ? `version_id=${encodeURIComponent(query.versionId)}`
    : `path=${encodeURIComponent(query.path ?? "")}`;
  const path = `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/content?${qs}`;
  const run = async (c: AwbSessionCredentials) => {
    const { url, extraHeaders } = buildCpFetchTarget(c.controlPlaneUrl, path);
    return fetch(url, { headers: { Authorization: `Bearer ${c.nodeAccessToken}`, ...extraHeaders } });
  };
  let res = await run(creds);
  if (res.status === 401 && refreshToken) {
    res = await run(await refreshToken());
  }
  if (!res.ok) throw new Error(`Download resource content failed: HTTP ${res.status}`);
  return res.text();
}

export async function uploadProjectResourceFileContent(
  creds: AwbSessionCredentials,
  resourceId: string,
  relPath: string,
  bytes: Uint8Array,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const path = `/team/v1/project-resources/${encodeURIComponent(resourceId)}/files/content?path=${encodeURIComponent(relPath)}`;
  const run = async (c: AwbSessionCredentials) => {
    const { url, extraHeaders } = buildCpFetchTarget(c.controlPlaneUrl, path);
    return fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${c.nodeAccessToken}`,
        "Content-Type": "application/octet-stream",
        ...extraHeaders,
      },
      body: bytes as unknown as BodyInit,
    });
  };
  let res = await run(creds);
  if (res.status === 401 && refreshToken) {
    res = await run(await refreshToken());
  }
  if (!res.ok) throw new Error(`Upload resource content failed: HTTP ${res.status}`);
}

export async function fetchProjectResourceGitSizes(
  creds: AwbSessionCredentials,
  resourceId: string,
  paths: string[],
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < paths.length; i += 50) {
    const res = await teamRequest<{ sizes?: Record<string, number> }>(
      creds,
      "POST",
      `/team/v1/project-resources/${encodeURIComponent(resourceId)}/git/sizes`,
      { paths: paths.slice(i, i + 50) },
      refreshToken,
    );
    if (res?.sizes) Object.assign(out, res.sizes);
  }
  return out;
}

export async function fetchOwnerPrivateProjects(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; title: string; icon: string; member_ids: string[]; is_member: boolean }>> {
  const res = await teamRequest<Array<{ id: string; title: string; icon: string; member_ids: string[]; is_member: boolean }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/private-projects`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function joinOwnerPrivateProject(
  creds: AwbSessionCredentials,
  spaceId: string,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/private-projects/${encodeURIComponent(projectId)}/join`,
    {},
    refreshToken,
  );
}

export async function fetchSpaceProjectPreferences(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects/preferences`,
    undefined,
    refreshToken,
  );
}

export async function saveSpaceProjectPreferences(
  creds: AwbSessionCredentials,
  spaceId: string,
  prefs: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/projects/preferences`,
    prefs,
    refreshToken,
  );
}

export async function browseProjectSshDirectories(
  creds: AwbSessionCredentials,
  spaceId: string,
  body:
    | { project_id?: string; resource_id?: string; path: string; source_host_id: string }
    | {
        project_id?: string;
        resource_id?: string;
        path: string;
        ref: { host: string; port: number; user: string; auth: "password" | "key" };
        secret?: string;
      },
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; entries: Array<{ name?: string; type?: string }> }> {
  const res = await teamRequest<{ path?: string; entries?: Array<{ name?: string; type?: string }> }>(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/project-ssh-directories`,
    body,
    refreshToken,
  );
  return {
    path: String(res?.path ?? body.path),
    entries: Array.isArray(res?.entries) ? res.entries : [],
  };
}

// --- Squads, Skills & Templates ---

export async function fetchSquadDetailById(
  creds: AwbSessionCredentials,
  squadId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/squads/${encodeURIComponent(squadId)}`, undefined, refreshToken);
}

export async function patchTeamSquad(
  creds: AwbSessionCredentials,
  squadId: string,
  patch: {
    name?: string;
    description?: string;
    avatar?: string;
    collaboration_mode?: "leader" | "direct";
    instructions?: string;
    leader_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "PATCH", `/team/v1/squads/${encodeURIComponent(squadId)}`, patch, refreshToken);
}

export async function deleteTeamSquad(
  creds: AwbSessionCredentials,
  squadId: string,
  permanent = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const qs = permanent ? "?permanent=true" : "";
  await teamRequest(creds, "DELETE", `/team/v1/squads/${encodeURIComponent(squadId)}${qs}`, undefined, refreshToken);
}

export async function fetchSquadMembersStatus(
  creds: AwbSessionCredentials,
  squadId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SquadMemberStatusEntry[]> {
  const res = await teamRequest<SquadMemberStatusEntry[]>(
    creds,
    "GET",
    `/team/v1/squads/${encodeURIComponent(squadId)}/members/status`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchTeamSkillDetailById(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/skills/${encodeURIComponent(skillId)}`, undefined, refreshToken);
}

/** Updates a Team Skill via verified `PUT /team/v1/skills/:id` (NOT PATCH). */
export async function updateTeamSkill(
  creds: AwbSessionCredentials,
  skillId: string,
  body: { content: string; expected_version: number } | { name: string; description: string; expected_version: number },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "PUT", `/team/v1/skills/${encodeURIComponent(skillId)}`, body, refreshToken);
}

export async function deleteTeamSkill(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "DELETE", `/team/v1/skills/${encodeURIComponent(skillId)}`, undefined, refreshToken);
}

export async function addTeamSkillLabel(
  creds: AwbSessionCredentials,
  skillId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "POST",
    `/team/v1/skills/${encodeURIComponent(skillId)}/labels`,
    { label_id: labelId },
    refreshToken,
  );
}

export async function removeTeamSkillLabel(
  creds: AwbSessionCredentials,
  skillId: string,
  labelId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/skills/${encodeURIComponent(skillId)}/labels/${encodeURIComponent(labelId)}`,
    undefined,
    refreshToken,
  );
}

export async function refreshTeamSkillFromSource(
  creds: AwbSessionCredentials,
  skillId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "POST", `/team/v1/skills/${encodeURIComponent(skillId)}/refresh`, {}, refreshToken);
}

export async function fetchTeamSkillVersionDetail(
  creds: AwbSessionCredentials,
  skillId: string,
  versionId: number | string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  const normalizedVersion =
    typeof versionId === "number"
      ? String(Math.max(1, Math.trunc(versionId)))
      : String(versionId).replace(/^v/i, "") || "1";
  return teamRequest(
    creds,
    "GET",
    `/team/v1/skills/${encodeURIComponent(skillId)}/versions/${encodeURIComponent(normalizedVersion)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSkillArchiveFromUrl(
  creds: AwbSessionCredentials,
  url: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ name: string; archive_base64: string }> {
  return teamRequest(
    creds,
    "POST",
    "/team/v1/skills/fetch-url",
    { url, kind: "skill" },
    refreshToken,
  );
}

export async function importSpaceSkill(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: ({ url: string } | { blob_id: string }) & { on_conflict: "fail" | "overwrite" | "rename" | "skip" },
  refreshToken?: RefreshTokenFn,
): Promise<{ status: "created" | "updated" | "skipped"; skill?: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills/import`,
    body,
    refreshToken,
  );
}

export async function importSpaceLocalSkill(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: ({ mine: true } | { employee_id: string }) & { path: string; on_conflict: "fail" | "overwrite" | "rename" | "skip" },
  refreshToken?: RefreshTokenFn,
): Promise<{ status: "created" | "updated" | "skipped"; skill?: Record<string, unknown> }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/skills/import-local`,
    body,
    refreshToken,
  );
}

export async function fetchMyServerLocalSkills(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<MyServerLocalSkill[]> {
  const res = await teamRequest<MyServerLocalSkill[]>(creds, "GET", "/team/v1/me/local-skills", undefined, refreshToken);
  return Array.isArray(res) ? res : [];
}

export async function publishSpaceTemplate(
  creds: AwbSessionCredentials,
  spaceId: string,
  body: {
    name: string;
    description: string;
    employee_ids: string[];
    skill_ids: string[];
    squad_ids: string[];
    workflow_ids: string[];
    quick_action_ids: string[];
    label_ids: string[];
    skill_label_ids: string[];
    view_ids: string[];
    autopilot_ids: string[];
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/templates`,
    body,
    refreshToken,
  );
}

export async function fetchSpaceTemplateInstalls(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<Record<string, unknown>>> {
  const res = await teamRequest<Array<Record<string, unknown>>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/template-installs`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchTemplateDetailById(
  creds: AwbSessionCredentials,
  templateId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(creds, "GET", `/team/v1/templates/${encodeURIComponent(templateId)}`, undefined, refreshToken);
}

export async function publishTemplateNewVersion(
  creds: AwbSessionCredentials,
  templateId: string,
  body: Parameters<typeof publishSpaceTemplate>[2],
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/templates/${encodeURIComponent(templateId)}/versions`,
    body,
    refreshToken,
  );
}

export async function withdrawPublishedTemplate(
  creds: AwbSessionCredentials,
  templateId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/templates/${encodeURIComponent(templateId)}/withdraw`, {}, refreshToken);
}

// --- Space, Profile, Guest Portal, VCS, Workflows, Autopilots ---

export async function fetchMyServerProfile(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<ServerProfileInfo> {
  const res = await teamRequest<Partial<ServerProfileInfo>>(creds, "GET", "/team/v1/me/profile", undefined, refreshToken);
  return {
    display_name: String(res?.display_name ?? ""),
    avatar: String(res?.avatar ?? ""),
    avatar_missing: Boolean(res?.avatar_missing),
  };
}

export async function updateMyServerProfile(
  creds: AwbSessionCredentials,
  patch: { display_name?: string; avatar?: string },
  refreshToken?: RefreshTokenFn,
): Promise<ServerProfileInfo> {
  const res = await teamRequest<Partial<ServerProfileInfo>>(creds, "PATCH", "/team/v1/me/profile", patch, refreshToken);
  return {
    display_name: String(res?.display_name ?? ""),
    avatar: String(res?.avatar ?? ""),
    avatar_missing: Boolean(res?.avatar_missing),
  };
}

export async function leaveTeamSpace(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(creds, "POST", `/team/v1/spaces/${encodeURIComponent(spaceId)}/leave`, {}, refreshToken);
}

export async function reorderSpacePins(
  creds: AwbSessionCredentials,
  spaceId: string,
  items: Array<{ id: string; position: number }>,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "PUT",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/pins/reorder`,
    { items },
    refreshToken,
  );
}

export interface SpaceShareLinkItem {
  id: string;
  code: string;
  role: string;
  url?: string;
  use_count?: number;
  created_at?: string;
  expires_at?: string | null;
}

export async function fetchSpaceShareLinks(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SpaceShareLinkItem[]> {
  const res = await teamRequest<SpaceShareLinkItem[] | { share_links?: SpaceShareLinkItem[]; items?: SpaceShareLinkItem[] }>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links`,
    undefined,
    refreshToken,
  );
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.share_links)) return res.share_links;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

export async function revokeSpaceShareLink(
  creds: AwbSessionCredentials,
  spaceId: string,
  linkId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await teamRequest(
    creds,
    "DELETE",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/share-links/${encodeURIComponent(linkId)}`,
    undefined,
    refreshToken,
  );
}

export async function fetchSpaceGuestProjectsCatalog(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; title: string }>> {
  const res = await teamRequest<Array<{ id: string; title: string }>>(
    creds,
    "GET",
    `/team/v1/spaces/${encodeURIComponent(spaceId)}/guest-projects`,
    undefined,
    refreshToken,
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchGuestSpaceSnapshot(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  projects: Array<{ id: string; title: string; description: string }>;
  issues: Array<{ id: string; identifier: string; title: string; status: string }>;
  notices: Array<{ id: string; issue_id: string; title: string; read: boolean }>;
}> {
  const base = `/team/v1/spaces/${encodeURIComponent(spaceId)}/guest`;
  const [projects, issues, notices] = await Promise.all([
    teamRequest<Array<{ id: string; title: string; description: string }>>(creds, "GET", `${base}/projects`, undefined, refreshToken).catch(() => []),
    teamRequest<Array<{ id: string; identifier: string; title: string; status: string }>>(creds, "GET", `${base}/issues`, undefined, refreshToken).catch(() => []),
    teamRequest<Array<{ id: string; issue_id: string; title: string; read: boolean }>>(creds, "GET", `${base}/notices`, undefined, refreshToken).catch(() => []),
  ]);
  return {
    projects: Array.isArray(projects) ? projects : [],
    issues: Array.isArray(issues) ? issues : [],
    notices: Array.isArray(notices) ? notices : [],
  };
}

export async function rotateVcsConnectionWebhook(
  creds: AwbSessionCredentials,
  connId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; webhook_url?: string; webhook_secret?: string }> {
  return teamRequest(
    creds,
    "POST",
    `/team/v1/vcs/connections/${encodeURIComponent(connId)}/rotate-webhook`,
    {},
    refreshToken,
  );
}

export async function previewWorkflowBrief(
  creds: AwbSessionCredentials,
  workflowId: string,
  body: {
    status_key: string;
    handler: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
    instructions: string;
    next_status_key?: string;
    back_status_key?: string;
    project_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ brief: string }> {
  return teamRequest<{ brief: string }>(
    creds,
    "POST",
    `/team/v1/workflows/${encodeURIComponent(workflowId)}/brief`,
    body,
    refreshToken,
  );
}

export async function saveWorkflowColumnHandoff(
  creds: AwbSessionCredentials,
  workflowId: string,
  statusKey: string,
  body: {
    handler: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
    instructions: string;
    next_status_key?: string;
    back_status_key?: string;
    copy_for_project_id?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "PUT",
    `/team/v1/workflows/${encodeURIComponent(workflowId)}/handoffs/${encodeURIComponent(statusKey)}`,
    body,
    refreshToken,
  );
}

export async function fetchAutopilotRunDetail(
  creds: AwbSessionCredentials,
  autopilotId: string,
  runId: string,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown>> {
  return teamRequest(
    creds,
    "GET",
    `/team/v1/autopilots/${encodeURIComponent(autopilotId)}/runs/${encodeURIComponent(runId)}`,
    undefined,
    refreshToken,
  );
}
