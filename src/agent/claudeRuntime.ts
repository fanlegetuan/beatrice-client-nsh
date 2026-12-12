import type { RefreshTokenFn } from "../transport/nodeClient";
import { reportSilentError } from "../state/diagnosticsStore";
import type { AwbSessionCredentials, PermissionMode } from "../transport/types";
import type { BeatriceSocketHandle } from "../transport/wsAdapter";
import {
  NdjsonParser,
  connectNodeSocketWithRefresh,
  type AgentApprovalResolution,
  type AgentEvent,
  type AgentRuntimeHandle,
  type AskUserQuestionItem,
  type RewindFilesResult,
  type SoloTodoItem,
} from "./types";

const PROTOCOL_VERSION = 6;

interface PendingRpc {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
}

interface PendingApprovalMeta {
  rpcId: number | string;
  kind: "permission" | "ask_user_question" | "plan_review";
}

function summarizeInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const obj = input as Record<string, unknown>;
  if (typeof obj.command === "string") return obj.command;
  if (typeof obj.file_path === "string") return obj.file_path;
  if (typeof obj.path === "string") return obj.path;
  if (typeof obj.pattern === "string") return obj.pattern;
  return JSON.stringify(obj).slice(0, 120);
}

function normalizeTodoStatus(raw: unknown): SoloTodoItem["status"] {
  const s = String(raw ?? "pending").toLowerCase();
  if (s === "completed" || s === "done") return "completed";
  if (s === "in_progress" || s === "inprogress" || s === "running") return "in_progress";
  return "pending";
}

export function normalizeAskQuestions(raw: unknown): AskUserQuestionItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AskUserQuestionItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const question = String(obj.question ?? "").trim();
    if (!question) continue;
    const opts = Array.isArray(obj.options)
      ? obj.options
          .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === "object"))
          .map((o) => ({
            label: String(o.label ?? ""),
            description: o.description ? String(o.description) : undefined,
          }))
          .filter((o) => o.label.length > 0)
      : [];
    out.push({
      id: String(obj.id ?? question),
      header: obj.header ? String(obj.header) : undefined,
      question,
      options: opts,
      multiSelect: Boolean(obj.multiSelect),
      isSecret: Boolean(obj.isSecret),
    });
  }
  return out;
}

function extractTodosFromToolUse(name: string, input: unknown): AgentEvent | null {
  if (!input || typeof input !== "object") return null;
  const obj = input as Record<string, unknown>;
  if (name === "TodoWrite" && Array.isArray(obj.todos)) {
    const items: SoloTodoItem[] = obj.todos
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
      .map((t, idx) => ({
        id: String(t.id ?? `todo-${idx}`),
        content: String(t.content ?? t.subject ?? "").trim(),
        status: normalizeTodoStatus(t.status),
        activeForm: t.activeForm ? String(t.activeForm) : undefined,
      }))
      .filter((t) => t.content.length > 0);
    return { type: "todo_update", items, source: "todo_write", clear: obj.todos.length === 0 };
  }
  if (name === "TaskCreate" || name === "TaskUpdate") {
    const id = String(obj.taskId ?? obj.task_id ?? obj.id ?? `task-${Date.now()}`);
    const statusRaw = String(obj.status ?? "pending").toLowerCase();
    const label = String(
      obj.subject ?? obj.content ?? obj.description ?? obj.activeForm ?? obj.title ?? obj.text ?? "",
    ).trim();
    if (!label && statusRaw !== "deleted") return null;
    return {
      type: "todo_update",
      source: "task_tools",
      items:
        statusRaw === "deleted"
          ? []
          : [
              {
                id,
                content: label,
                status: normalizeTodoStatus(statusRaw),
                activeForm: obj.activeForm ? String(obj.activeForm) : undefined,
              },
            ],
      clear: statusRaw === "deleted",
    };
  }
  return null;
}

/** Pure translator for Claude Code `/cc-mgr` `query/event.message` wire frames. */
export function translateClaudeEvent(rawMsg: unknown): AgentEvent[] {
  if (!rawMsg || typeof rawMsg !== "object") return [];
  const msg = rawMsg as Record<string, unknown>;
  const type = msg.type;

  if (type === "x-beatrice-file-preimage" && typeof msg.path === "string") {
    return [
      {
        type: "turn_diff_update",
        diff: "",
        files: [{ path: msg.path, insertions: 0, deletions: 0 }],
      },
    ];
  }

  if (type === "system" && typeof msg.subtype === "string") {
    const sub = msg.subtype;
    if (
      sub === "task_started" ||
      sub === "task_progress" ||
      sub === "task_notification" ||
      sub === "task_updated"
    ) {
      const taskId = String(msg.task_id ?? msg.taskId ?? "");
      if (!taskId) return [];
      const patch =
        sub === "task_updated" && msg.patch && typeof msg.patch === "object"
          ? (msg.patch as Record<string, unknown>)
          : undefined;
      if (sub === "task_updated" && patch && patch.status === undefined && patch.error === undefined) {
        return [];
      }
      const rawStatus = String(
        patch?.status ??
          (patch?.error ? "failed" : undefined) ??
          msg.status ??
          (sub === "task_started" || sub === "task_progress" ? "running" : "completed"),
      ).toLowerCase();
      const status: "running" | "completed" | "failed" | "stopped" =
        rawStatus === "failed" || rawStatus === "error"
          ? "failed"
          : rawStatus === "stopped" || rawStatus === "cancelled" || rawStatus === "aborted" || rawStatus === "killed"
            ? "stopped"
            : rawStatus === "completed" || rawStatus === "done" || rawStatus === "success"
              ? "completed"
              : "running";
      const usageObj =
        msg.usage && typeof msg.usage === "object"
          ? (msg.usage as Record<string, unknown>)
          : undefined;
      const desc = patch?.description ?? patch?.error ?? msg.description;
      return [
        {
          type: "agent_task_update",
          update: {
            provider: "claude-code",
            taskId,
            parentToolUseId:
              msg.tool_use_id || msg.parent_tool_use_id
                ? String(msg.tool_use_id ?? msg.parent_tool_use_id)
                : undefined,
            status,
            // Only task_started.description establishes title; task_progress.description is live activity.
            ...(sub === "task_started" && desc ? { title: String(desc) } : {}),
            ...(desc ? { description: String(desc) } : {}),
            ...(msg.summary ? { summary: String(msg.summary) } : {}),
            ...(msg.output_file || msg.outputFile
              ? { outputFile: String(msg.output_file ?? msg.outputFile) }
              : {}),
            ...(msg.last_tool_name || msg.lastToolName
              ? { lastToolName: String(msg.last_tool_name ?? msg.lastToolName) }
              : {}),
            ...(msg.task_type || msg.taskType
              ? {
                  taskType: String(msg.task_type ?? msg.taskType) as
                    | "local_agent"
                    | "remote_agent"
                    | "local_bash"
                    | "local_workflow",
                }
              : {}),
            ...(usageObj
              ? {
                  usage: {
                    totalTokens:
                      typeof usageObj.total_tokens === "number"
                        ? usageObj.total_tokens
                        : typeof usageObj.totalTokens === "number"
                          ? usageObj.totalTokens
                          : undefined,
                    toolUses:
                      typeof usageObj.tool_uses === "number"
                        ? usageObj.tool_uses
                        : typeof usageObj.toolUses === "number"
                          ? usageObj.toolUses
                          : undefined,
                    durationMs:
                      typeof usageObj.duration_ms === "number"
                        ? usageObj.duration_ms
                        : typeof usageObj.durationMs === "number"
                          ? usageObj.durationMs
                          : undefined,
                  },
                }
              : {}),
          },
        },
      ];
    }
  }

  if (type === "stream_event" && msg.event && typeof msg.event === "object") {
    const ev = msg.event as Record<string, unknown>;
    if (ev.type === "content_block_delta" && ev.delta && typeof ev.delta === "object") {
      const delta = ev.delta as Record<string, unknown>;
      if (delta.type === "text_delta" && typeof delta.text === "string") {
        return [{ type: "text_delta", text: delta.text }];
      }
      if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
        return [{ type: "thinking_delta", text: delta.thinking }];
      }
    }
    if (ev.type === "content_block_start" && ev.content_block && typeof ev.content_block === "object") {
      const block = ev.content_block as Record<string, unknown>;
      if (block.type === "tool_use") {
        const name = String(block.name ?? "Tool");
        const out: AgentEvent[] = [
          {
            type: "tool_start",
            id: String(block.id ?? `tc-${Date.now()}`),
            name,
            summary: summarizeInput(block.input),
          },
        ];
        const todoEv = extractTodosFromToolUse(name, block.input);
        if (todoEv) out.push(todoEv);
        return out;
      }
    }
    return [];
  }

  if (type === "assistant") {
    if (msg.error === "awb_quota_exceeded") {
      const quota = (msg.awb_quota && typeof msg.awb_quota === "object"
        ? msg.awb_quota
        : {}) as Record<string, unknown>;
      return [
        {
          type: "quota_exceeded",
          message: "Operator quota exceeded",
          resetAt: typeof quota.resetAt === "number" ? quota.resetAt : null,
        },
      ];
    }
    const inner = msg.message as Record<string, unknown> | undefined;
    const blocks = Array.isArray(inner?.content) ? inner!.content : [];
    const out: AgentEvent[] = [];
    for (const item of blocks) {
      if (!item || typeof item !== "object") continue;
      const b = item as Record<string, unknown>;
      if (b.type === "tool_use") {
        const name = String(b.name ?? "Tool");
        out.push({
          type: "tool_start",
          id: String(b.id ?? `tc-${Date.now()}`),
          name,
          summary: summarizeInput(b.input),
        });
        const todoEv = extractTodosFromToolUse(name, b.input);
        if (todoEv) out.push(todoEv);
      }
    }
    return out;
  }

  if (type === "user" && msg.message && typeof msg.message === "object") {
    const inner = msg.message as Record<string, unknown>;
    const blocks = Array.isArray(inner.content) ? inner.content : [];
    const out: AgentEvent[] = [];
    if (typeof msg.uuid === "string" && msg.uuid) {
      out.push({ type: "user_uuid", uuid: msg.uuid });
    }
    for (const item of blocks) {
      if (!item || typeof item !== "object") continue;
      const b = item as Record<string, unknown>;
      if (b.type === "tool_result") {
        const rawContent = b.content;
        const text =
          typeof rawContent === "string"
            ? rawContent
            : Array.isArray(rawContent)
              ? rawContent
                  .map((part) =>
                    part && typeof part === "object" && "text" in part
                      ? String((part as Record<string, unknown>).text ?? "")
                      : JSON.stringify(part),
                  )
                  .join("\n")
              : JSON.stringify(rawContent ?? "");
        out.push({
          type: "tool_result",
          id: String(b.tool_use_id ?? msg.parent_tool_use_id ?? ""),
          output: text,
        });
      }
    }
    return out;
  }

  if (type === "tool_use_summary") {
    const ids = Array.isArray(msg.preceding_tool_use_ids) ? msg.preceding_tool_use_ids : [];
    return [
      {
        type: "tool_result",
        id: ids[0] ? String(ids[0]) : "",
        output: String(msg.summary ?? ""),
      },
    ];
  }

  if (type === "result") {
    const usageObj = (msg.usage && typeof msg.usage === "object" ? msg.usage : {}) as Record<
      string,
      unknown
    >;
    if (msg.is_error) {
      const errs = Array.isArray(msg.errors) ? msg.errors.map(String).join("; ") : String(msg.result ?? "Turn failed");
      return [{ type: "error", message: errs }];
    }
    return [
      {
        type: "turn_complete",
        usage: {
          inputTokens: typeof usageObj.input_tokens === "number" ? usageObj.input_tokens : undefined,
          outputTokens: typeof usageObj.output_tokens === "number" ? usageObj.output_tokens : undefined,
          costUsd: typeof msg.total_cost_usd === "number" ? msg.total_cost_usd : undefined,
        },
      },
    ];
  }

  return [];
}

function mapSdkPermissionMode(mode: PermissionMode): string {
  return mode;
}

export interface ClaudeQueryStartInput {
  awbSessionId: string;
  cwd: string;
  model: string;
  permissionMode: PermissionMode;
  resumeId?: string | null;
  forkSession?: boolean;
  resumeSessionAt?: string | null;
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
  mcpServers?: Record<string, Record<string, unknown>>;
}

/** Build verified `/cc-mgr` `query/start` payload matching maker-cc-manager QueryStartParams & flag-settings.ts. */
export function buildClaudeQueryStartParams(input: ClaudeQueryStartInput): Record<string, unknown> {
  const promptAppend = input.userSystemPrompt?.trim();
  const extraOptions: Record<string, unknown> = {
    includePartialMessages: true,
  };
  if (input.effort && input.effort.trim()) {
    extraOptions.effort = input.effort.trim();
  }
  if (input.fastMode === true) {
    extraOptions.settings = { fastMode: true };
  }
  const hasMcp = Boolean(input.mcpServers && Object.keys(input.mcpServers).length > 0);
  return {
    sessionId: input.awbSessionId,
    awbSessionId: input.awbSessionId,
    ...(input.resumeId ? { resumeSdkSessionId: input.resumeId } : {}),
    ...(input.forkSession ? { forkSession: true } : {}),
    ...(input.resumeSessionAt ? { resumeSessionAt: input.resumeSessionAt } : {}),
    cwd: input.cwd,
    env: {},
    model: input.model,
    permissionMode: mapSdkPermissionMode(input.permissionMode),
    hostPermissionMode: input.permissionMode,
    interactive: true,
    enableFileCheckpointing: true,
    captureFileChanges: true,
    ...(hasMcp ? { mcpServers: input.mcpServers } : {}),
    ...(promptAppend
      ? { systemPrompt: { type: "preset", preset: "claude_code", append: promptAppend } }
      : {}),
    extraOptions,
  };
}

/** Build verified `/cc-mgr` mid-turn steering `query/send` payload (no interrupt, parent_tool_use_id: null). */
export function buildClaudeSteerParams(sessionId: string, text: string, uuid?: string): Record<string, unknown> {
  return {
    sessionId,
    message: {
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      uuid: uuid ?? `u-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    },
  };
}

/** Build verified `/cc-mgr` `approval/request` response matching maker-cc-manager ApprovalRequestResult. */
export function buildClaudeApprovalResponse(
  kind: "permission" | "ask_user_question" | "plan_review",
  resolution: AgentApprovalResolution,
): Record<string, unknown> {
  if (kind === "ask_user_question") {
    return {
      kind: "ask_user_question",
      answers: resolution.answers ?? {},
    };
  }
  const allow = resolution.behavior === "allow" || resolution.behavior === "allow_session";
  if (kind === "plan_review") {
    return {
      kind: "plan_review",
      behavior: allow ? "allow" : "deny",
      ...(resolution.editedPlan !== undefined ? { editedPlan: resolution.editedPlan } : {}),
      ...(resolution.reason ? { reason: resolution.reason } : {}),
      ...(resolution.dismissed ? { dismissed: true } : {}),
    };
  }
  return {
    kind: "permission",
    behavior: allow ? "allow" : "deny",
    ...(resolution.reason ? { reason: resolution.reason } : {}),
  };
}

/** Build verified `/cc-mgr` `query/rewindFiles` params. */
export function buildClaudeRewindParams(
  sessionId: string,
  userUuid: string,
  dryRun: boolean,
): Record<string, unknown> {
  return { sessionId, userUuid, dryRun };
}

export async function startClaudeRuntime(params: {
  creds: AwbSessionCredentials;
  awbSessionId: string;
  cwd: string;
  model: string;
  permissionMode: PermissionMode;
  resumeId?: string | null;
  forkSession?: boolean;
  resumeSessionAt?: string | null;
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
  mcpServers?: Record<string, Record<string, unknown>>;
  refreshToken?: RefreshTokenFn;
  onConnectionState?: (state: "connected" | "reconnecting" | "offline") => void;
  onEvent: (event: AgentEvent) => void;
}): Promise<AgentRuntimeHandle> {
  let parser = new NdjsonParser();
  const pendingRpcs = new Map<number, PendingRpc>();
  const pendingApprovals = new Map<string, PendingApprovalMeta>();
  let nextRpcId = 1;
  let socket: BeatriceSocketHandle | null = null;
  let closed = false;
  let latestResumeId: string | null = params.resumeId ?? null;
  let pendingFork = Boolean(params.forkSession);
  let currentPermissionMode = params.permissionMode;
  let reconnecting = false;

  const sendLine = async (payload: unknown): Promise<void> => {
    if (!socket || closed) throw new Error("Claude socket closed");
    await socket.sendText(`${JSON.stringify(payload)}\n`);
  };

  const rpcCall = <T = unknown>(method: string, rpcParams: Record<string, unknown>): Promise<T> => {
    const id = nextRpcId++;
    return new Promise<T>((resolve, reject) => {
      pendingRpcs.set(id, {
        resolve: (res) => resolve(res as T),
        reject,
      });
      sendLine({ type: "request", id, method, params: rpcParams }).catch((err) => {
        pendingRpcs.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  };

  const handleIncoming = (frame: unknown) => {
    if (!frame || typeof frame !== "object") return;
    const obj = frame as Record<string, unknown>;

    if (obj.type === "response" && typeof obj.id === "number") {
      const pending = pendingRpcs.get(obj.id);
      if (!pending) return;
      pendingRpcs.delete(obj.id);
      if (obj.error && typeof obj.error === "object") {
        const errObj = obj.error as Record<string, unknown>;
        const msg = String(errObj.message ?? errObj.code ?? "RPC error");
        if (errObj.code === "QUOTA_EXCEEDED") {
          params.onEvent({ type: "quota_exceeded", message: msg });
        }
        pending.reject(new Error(msg));
      } else {
        pending.resolve(obj.result);
      }
      return;
    }

    if (obj.type === "notification" && typeof obj.method === "string") {
      const np = (obj.params && typeof obj.params === "object" ? obj.params : {}) as Record<
        string,
        unknown
      >;
      if (obj.method === "query/event") {
        for (const ev of translateClaudeEvent(np.message)) {
          params.onEvent(ev);
        }
      } else if (obj.method === "session/closed") {
        closed = true;
        params.onEvent({ type: "closed", reason: String(np.detail ?? np.reason ?? "closed") });
      }
      return;
    }

    if (obj.type === "request" && typeof obj.method === "string" && obj.id !== undefined) {
      const rp = (obj.params && typeof obj.params === "object" ? obj.params : {}) as Record<
        string,
        unknown
      >;
      if (obj.method === "approval/request") {
        const requestId = String(rp.requestId ?? obj.id);
        const kind = (rp.kind as PendingApprovalMeta["kind"]) ?? "permission";
        pendingApprovals.set(requestId, { rpcId: obj.id as number | string, kind });
        params.onEvent({
          type: "approval_request",
          requestId,
          kind,
          toolName: String(rp.toolName ?? rp.title ?? "Tool"),
          commandOrPath: summarizeInput(rp.input) || String(rp.description ?? ""),
          reason: String(rp.description ?? rp.title ?? "Tool confirmation required"),
          ...(kind === "ask_user_question"
            ? { questions: normalizeAskQuestions(rp.questions ?? (rp.input as Record<string, unknown> | undefined)?.questions) }
            : {}),
          ...(kind === "plan_review"
            ? {
                plan: String(rp.plan ?? (rp.input as Record<string, unknown> | undefined)?.plan ?? ""),
                planFilePath: rp.planFilePath ? String(rp.planFilePath) : undefined,
              }
            : {}),
        });
      }
    }
  };

  const openAndHandshake = async (): Promise<void> => {
    parser = new NdjsonParser();
    socket = await connectNodeSocketWithRefresh({
      creds: params.creds,
      path: `/cc-mgr?session_id=${encodeURIComponent(params.awbSessionId)}`,
      refreshToken: params.refreshToken,
      onText: (chunk) => {
        for (const frame of parser.push(chunk)) handleIncoming(frame);
      },
      onClose: (_code, reason) => {
        for (const frame of parser.flush()) handleIncoming(frame);
        for (const p of pendingRpcs.values()) p.reject(new Error("Claude WebSocket closed"));
        pendingRpcs.clear();
        if (closed || reconnecting) {
          if (closed) params.onEvent({ type: "closed", reason: reason || "closed" });
          return;
        }
        // Unexpected drop: attempt bounded automatic reconnect with backoff
        reconnecting = true;
        params.onConnectionState?.("reconnecting");
        void (async () => {
          for (let attempt = 1; attempt <= 3 && !closed; attempt += 1) {
            await new Promise((r) => setTimeout(r, attempt * 600));
            if (closed) break;
            try {
              await openAndHandshake();
              reconnecting = false;
              params.onConnectionState?.("connected");
              return;
            } catch {
              // Retry until exhausted
            }
          }
          reconnecting = false;
          closed = true;
          params.onConnectionState?.("offline");
          params.onEvent({ type: "closed", reason: reason || "disconnected" });
        })();
      },
      onError: (err) => {
        if (!reconnecting) params.onEvent({ type: "error", message: err.message });
      },
    });

    await rpcCall("protocol/hello", {
      protocolVersion: PROTOCOL_VERSION,
      clientId: "beatrice-nsh",
    });

    const started = await rpcCall<{ sessionId?: string; sdkSessionId?: string }>(
      "query/start",
      buildClaudeQueryStartParams({
        awbSessionId: params.awbSessionId,
        cwd: params.cwd,
        model: params.model,
        permissionMode: currentPermissionMode,
        resumeId: latestResumeId,
        forkSession: pendingFork,
        resumeSessionAt: pendingFork ? params.resumeSessionAt : null,
        effort: params.effort,
        fastMode: params.fastMode,
        userSystemPrompt: params.userSystemPrompt,
        mcpServers: params.mcpServers,
      }),
    );

    pendingFork = false;
    latestResumeId = started.sdkSessionId ?? latestResumeId;
    params.onConnectionState?.("connected");
    params.onEvent({
      type: "session_ready",
      serverSessionId: String(started.sessionId ?? params.awbSessionId),
      resumeId: latestResumeId,
    });
  };

  await openAndHandshake();

  return {
    engine: "claude-code",
    appliedModel: params.model,
    async send(text: string): Promise<void> {
      const uuid = `u-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
      params.onEvent({ type: "user_uuid", uuid });
      await rpcCall("query/send", buildClaudeSteerParams(params.awbSessionId, text, uuid));
    },
    async steer(text: string): Promise<void> {
      if (closed || !socket) throw new Error("No active Claude turn to steer");
      const uuid = `u-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
      params.onEvent({ type: "user_uuid", uuid });
      await rpcCall("query/send", buildClaudeSteerParams(params.awbSessionId, text, uuid));
    },
    async interrupt(): Promise<void> {
      await rpcCall("query/interrupt", { sessionId: params.awbSessionId });
    },
    async setPermissionMode(mode: PermissionMode): Promise<void> {
      currentPermissionMode = mode;
      await rpcCall("query/setPermissionMode", {
        sessionId: params.awbSessionId,
        mode: mapSdkPermissionMode(mode),
        hostPermissionMode: mode,
      });
    },
    async resolveApproval(requestId: string, resolution: AgentApprovalResolution): Promise<void> {
      const meta = pendingApprovals.get(requestId);
      if (!meta) return;
      pendingApprovals.delete(requestId);
      let effectiveResolution = resolution;
      // Critical safety ordering from Beatrice reference: restore permission mode BEFORE allowing ExitPlanMode.
      if (
        meta.kind === "plan_review" &&
        (resolution.behavior === "allow" || resolution.behavior === "allow_session") &&
        resolution.restorePermissionMode
      ) {
        try {
          currentPermissionMode = resolution.restorePermissionMode;
          await rpcCall("query/setPermissionMode", {
            sessionId: params.awbSessionId,
            mode: mapSdkPermissionMode(resolution.restorePermissionMode),
            hostPermissionMode: resolution.restorePermissionMode,
          });
        } catch (err) {
          effectiveResolution = {
            behavior: "deny",
            reason: `Failed to restore permission mode before approving plan: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }
      await sendLine({
        type: "response",
        id: meta.rpcId,
        result: buildClaudeApprovalResponse(meta.kind, effectiveResolution),
      });
    },
    async rewindFiles(userUuid: string, dryRun: boolean): Promise<RewindFilesResult> {
      const res = await rpcCall<Record<string, unknown>>(
        "query/rewindFiles",
        buildClaudeRewindParams(params.awbSessionId, userUuid, dryRun),
      );
      return {
        canRewind: Boolean(res?.canRewind),
        error: res?.error ? String(res.error) : undefined,
        filesChanged: Array.isArray(res?.filesChanged) ? res.filesChanged.map(String) : undefined,
        insertions: typeof res?.insertions === "number" ? res.insertions : undefined,
        deletions: typeof res?.deletions === "number" ? res.deletions : undefined,
      };
    },
    async stopTask(taskId: string): Promise<void> {
      await rpcCall("query/stopTask", { sessionId: params.awbSessionId, taskId });
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await rpcCall("query/close", { sessionId: params.awbSessionId }).catch((err) => reportSilentError("agent.claudeRuntime", err));
      await socket?.close().catch((err) => reportSilentError("agent.claudeRuntime#2", err));
    },
  };
}
