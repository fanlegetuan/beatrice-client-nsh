import type { RefreshTokenFn } from "../transport/nodeClient";
import type { AwbSessionCredentials, PermissionMode } from "../transport/types";
import type { BeatriceSocketHandle } from "../transport/wsAdapter";
import {
  NdjsonParser,
  connectNodeSocketWithRefresh,
  type AgentApprovalResolution,
  type AgentEvent,
  type AgentRuntimeHandle,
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

/** Pure translator for Claude Code `/cc-mgr` `query/event.message` wire frames. */
export function translateClaudeEvent(rawMsg: unknown): AgentEvent[] {
  if (!rawMsg || typeof rawMsg !== "object") return [];
  const msg = rawMsg as Record<string, unknown>;
  const type = msg.type;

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
        return [
          {
            type: "tool_start",
            id: String(block.id ?? `tc-${Date.now()}`),
            name: String(block.name ?? "Tool"),
            summary: summarizeInput(block.input),
          },
        ];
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
        out.push({
          type: "tool_start",
          id: String(b.id ?? `tc-${Date.now()}`),
          name: String(b.name ?? "Tool"),
          summary: summarizeInput(b.input),
        });
      }
    }
    return out;
  }

  if (type === "user" && msg.message && typeof msg.message === "object") {
    const inner = msg.message as Record<string, unknown>;
    const blocks = Array.isArray(inner.content) ? inner.content : [];
    const out: AgentEvent[] = [];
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
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
}

/** Build verified `/cc-mgr` `query/start` payload matching maker-cc-manager QueryStartParams & flag-settings.ts. */
export function buildClaudeQueryStartParams(input: ClaudeQueryStartInput): Record<string, unknown> {
  const promptAppend = input.userSystemPrompt?.trim();
  const extraOptions: Record<string, unknown> = {};
  if (input.effort && input.effort.trim()) {
    extraOptions.effort = input.effort.trim();
  }
  if (input.fastMode === true) {
    extraOptions.settings = { fastMode: true };
  }
  return {
    sessionId: input.awbSessionId,
    awbSessionId: input.awbSessionId,
    ...(input.resumeId ? { resumeSdkSessionId: input.resumeId } : {}),
    cwd: input.cwd,
    model: input.model,
    permissionMode: mapSdkPermissionMode(input.permissionMode),
    hostPermissionMode: input.permissionMode,
    interactive: true,
    ...(promptAppend
      ? { systemPrompt: { type: "preset", preset: "claude_code", append: promptAppend } }
      : {}),
    ...(Object.keys(extraOptions).length > 0 ? { extraOptions } : {}),
  };
}

export async function startClaudeRuntime(params: {
  creds: AwbSessionCredentials;
  awbSessionId: string;
  cwd: string;
  model: string;
  permissionMode: PermissionMode;
  resumeId?: string | null;
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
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
        effort: params.effort,
        fastMode: params.fastMode,
        userSystemPrompt: params.userSystemPrompt,
      }),
    );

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
      await rpcCall("query/send", {
        sessionId: params.awbSessionId,
        message: {
          type: "user",
          uuid: `u-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          message: { role: "user", content: text },
        },
      });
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
      const allow = resolution.behavior === "allow" || resolution.behavior === "allow_session";
      await sendLine({
        type: "response",
        id: meta.rpcId,
        result: {
          kind: meta.kind,
          behavior: allow ? "allow" : "deny",
          ...(resolution.reason ? { reason: resolution.reason } : {}),
        },
      });
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await rpcCall("query/close", { sessionId: params.awbSessionId }).catch(() => undefined);
      await socket?.close().catch(() => undefined);
    },
  };
}
