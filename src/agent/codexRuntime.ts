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

interface PendingRpc {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
}

interface PendingCodexApproval {
  rpcId: number | string;
  method: string;
  requestedPermissions?: unknown;
}

function mapCodexApprovalPolicy(mode: PermissionMode): string {
  if (mode === "bypassPermissions" || mode === "auto") return "never";
  if (mode === "acceptEdits") return "on-failure";
  return "on-request";
}

function isTighteningMode(prev: PermissionMode, next: PermissionMode): boolean {
  const permissive = (m: PermissionMode) => m === "auto" || m === "bypassPermissions";
  return permissive(prev) && !permissive(next);
}

/** Pure translator for Codex `/codex-app-server` NDJSON notifications (without `"jsonrpc": "2.0"`). */
export function translateCodexNotification(method: string, rawParams: unknown): AgentEvent[] {
  const params = (rawParams && typeof rawParams === "object" ? rawParams : {}) as Record<
    string,
    unknown
  >;

  if (method === "item/agentMessage/delta" && typeof params.delta === "string") {
    return [{ type: "text_delta", text: params.delta }];
  }

  if (
    (method === "item/reasoning/summaryTextDelta" || method === "item/reasoning/textDelta") &&
    typeof params.delta === "string"
  ) {
    return [{ type: "thinking_delta", text: params.delta }];
  }

  if (method === "item/started" && params.item && typeof params.item === "object") {
    const item = params.item as Record<string, unknown>;
    const t = String(item.type ?? "");
    if (
      t === "commandExecution" ||
      t === "mcpToolCall" ||
      t === "dynamicToolCall" ||
      t === "fileChange" ||
      t === "webSearch"
    ) {
      const summary = String(item.command ?? item.tool ?? item.query ?? item.path ?? t);
      return [
        {
          type: "tool_start",
          id: String(item.id ?? `cx-${Date.now()}`),
          name: t,
          summary,
        },
      ];
    }
    return [];
  }

  if (method === "item/completed" && params.item && typeof params.item === "object") {
    const item = params.item as Record<string, unknown>;
    const t = String(item.type ?? "");
    if (
      t === "commandExecution" ||
      t === "mcpToolCall" ||
      t === "dynamicToolCall" ||
      t === "fileChange" ||
      t === "webSearch"
    ) {
      const output = String(
        item.aggregatedOutput ?? item.output ?? item.result ?? item.status ?? "completed",
      );
      return [{ type: "tool_result", id: String(item.id ?? ""), output }];
    }
    return [];
  }

  if (method === "turn/completed" && params.turn && typeof params.turn === "object") {
    const turn = params.turn as Record<string, unknown>;
    if (turn.status === "failed") {
      const err = (turn.error && typeof turn.error === "object" ? turn.error : {}) as Record<
        string,
        unknown
      >;
      return [{ type: "error", message: String(err.message ?? "Codex turn failed") }];
    }
    return [{ type: "turn_complete" }];
  }

  if (method === "error") {
    const err = (params.error && typeof params.error === "object" ? params.error : {}) as Record<
      string,
      unknown
    >;
    if (!params.willRetry) {
      return [{ type: "error", message: String(err.message ?? "Codex transport error") }];
    }
  }

  return [];
}

export async function startCodexRuntime(params: {
  creds: AwbSessionCredentials;
  awbSessionId: string;
  cwd: string;
  model: string;
  permissionMode: PermissionMode;
  resumeId?: string | null;
  refreshToken?: RefreshTokenFn;
  onEvent: (event: AgentEvent) => void;
}): Promise<AgentRuntimeHandle> {
  const parser = new NdjsonParser();
  const pendingRpcs = new Map<number, PendingRpc>();
  const pendingApprovals = new Map<string, PendingCodexApproval>();
  let nextRpcId = 1;
  let socket: BeatriceSocketHandle | null = null;
  let closed = false;
  let threadId = "";
  let activeTurnId: string | null = null;
  let currentPermissionMode = params.permissionMode;

  const sendLine = async (payload: unknown): Promise<void> => {
    if (!socket || closed) throw new Error("Codex socket closed");
    await socket.sendText(`${JSON.stringify(payload)}\n`);
  };

  // Codex /codex-app-server explicitly omits `"jsonrpc": "2.0"`.
  const rpcCall = <T = unknown>(method: string, rpcParams: Record<string, unknown>): Promise<T> => {
    const id = nextRpcId++;
    return new Promise<T>((resolve, reject) => {
      pendingRpcs.set(id, {
        resolve: (res) => resolve(res as T),
        reject,
      });
      sendLine({ id, method, params: rpcParams }).catch((err) => {
        pendingRpcs.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  };

  const handleIncoming = (frame: unknown) => {
    if (!frame || typeof frame !== "object") return;
    const obj = frame as Record<string, unknown>;

    if (typeof obj.id === "number" && !obj.method) {
      const pending = pendingRpcs.get(obj.id);
      if (!pending) return;
      pendingRpcs.delete(obj.id);
      if (obj.error && typeof obj.error === "object") {
        const err = obj.error as Record<string, unknown>;
        pending.reject(new Error(String(err.message ?? "Codex RPC error")));
      } else {
        pending.resolve(obj.result);
      }
      return;
    }

    if (typeof obj.method === "string" && obj.id !== undefined) {
      const rp = (obj.params && typeof obj.params === "object" ? obj.params : {}) as Record<
        string,
        unknown
      >;
      if (
        obj.method === "item/commandExecution/requestApproval" ||
        obj.method === "item/fileChange/requestApproval" ||
        obj.method === "item/permissions/requestApproval"
      ) {
        const requestId = String(rp.approvalId ?? rp.itemId ?? obj.id);
        pendingApprovals.set(requestId, {
          rpcId: obj.id as number | string,
          method: obj.method,
          requestedPermissions: rp.permissions,
        });
        params.onEvent({
          type: "approval_request",
          requestId,
          kind: "permission",
          toolName: obj.method.includes("fileChange") ? "FileChange" : "CommandExecution",
          commandOrPath: String(rp.command ?? rp.grantRoot ?? rp.cwd ?? ""),
          reason: String(rp.reason ?? "Codex execution permission required"),
        });
      }
      return;
    }

    if (typeof obj.method === "string") {
      if (obj.method === "turn/completed") {
        activeTurnId = null;
      }
      for (const ev of translateCodexNotification(obj.method, obj.params)) {
        params.onEvent(ev);
      }
    }
  };

  socket = await connectNodeSocketWithRefresh({
    creds: params.creds,
    path: "/codex-app-server",
    refreshToken: params.refreshToken,
    onText: (chunk) => {
      for (const frame of parser.push(chunk)) handleIncoming(frame);
    },
    onClose: (_code, reason) => {
      closed = true;
      for (const frame of parser.flush()) handleIncoming(frame);
      for (const p of pendingRpcs.values()) p.reject(new Error("Codex WebSocket closed"));
      pendingRpcs.clear();
      params.onEvent({ type: "closed", reason: reason || "closed" });
    },
    onError: (err) => params.onEvent({ type: "error", message: err.message }),
  });

  await rpcCall("initialize", {
    clientInfo: { name: "beatrice-nsh", title: "Beatrice", version: "0.1.0" },
    capabilities: { experimentalApi: true },
  });

  if (params.resumeId) {
    const res = await rpcCall<{ thread?: { id?: string } }>("thread/resume", {
      threadId: params.resumeId,
      model: params.model,
      cwd: params.cwd,
      approvalPolicy: mapCodexApprovalPolicy(currentPermissionMode),
      awbSessionId: params.awbSessionId,
    });
    threadId = String(res.thread?.id ?? params.resumeId);
  } else {
    const res = await rpcCall<{ thread?: { id?: string } }>("thread/start", {
      model: params.model,
      cwd: params.cwd,
      approvalPolicy: mapCodexApprovalPolicy(currentPermissionMode),
      awbSessionId: params.awbSessionId,
    });
    threadId = String(res.thread?.id ?? "");
  }

  params.onEvent({
    type: "session_ready",
    serverSessionId: params.awbSessionId,
    resumeId: threadId || params.resumeId || null,
  });

  return {
    engine: "codex",
    appliedModel: params.model,
    async send(text: string): Promise<void> {
      const res = await rpcCall<{ turn?: { id?: string } }>("turn/start", {
        threadId,
        input: [{ type: "text", text }],
        cwd: params.cwd,
        model: params.model,
        summary: "auto",
        approvalPolicy: mapCodexApprovalPolicy(currentPermissionMode),
      });
      activeTurnId = res.turn?.id ? String(res.turn.id) : null;
    },
    async interrupt(): Promise<void> {
      if (!activeTurnId) return;
      await rpcCall("turn/interrupt", { threadId, turnId: activeTurnId });
    },
    async setPermissionMode(mode: PermissionMode): Promise<void> {
      const tightening = isTighteningMode(currentPermissionMode, mode);
      currentPermissionMode = mode;
      if (tightening && activeTurnId) {
        await rpcCall("turn/interrupt", { threadId, turnId: activeTurnId }).catch(() => undefined);
      }
    },
    async resolveApproval(requestId: string, resolution: AgentApprovalResolution): Promise<void> {
      const meta = pendingApprovals.get(requestId);
      if (!meta) return;
      pendingApprovals.delete(requestId);

      if (meta.method === "item/permissions/requestApproval") {
        await sendLine({
          id: meta.rpcId,
          result: {
            permissions:
              resolution.behavior === "deny" ? [] : (meta.requestedPermissions ?? []),
            scope: resolution.behavior === "allow_session" ? "session" : "turn",
          },
        });
        return;
      }

      const decision =
        resolution.behavior === "allow_session"
          ? "acceptForSession"
          : resolution.behavior === "allow"
            ? "accept"
            : "decline";
      await sendLine({ id: meta.rpcId, result: { decision } });
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await socket?.close().catch(() => undefined);
    },
  };
}
