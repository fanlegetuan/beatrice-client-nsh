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
  type SoloTodoItem,
} from "./types";

const STEER_ACK_TIMEOUT_MS = 10_000;

interface PendingRpc {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
}

interface PendingCodexApproval {
  rpcId: number | string;
  method: string;
  requestedPermissions?: unknown;
  questions?: AskUserQuestionItem[];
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

function parseCodexQuestions(raw: unknown): AskUserQuestionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: String(item.id ?? item.question ?? ""),
      header: item.header ? String(item.header) : undefined,
      question: String(item.question ?? ""),
      options: Array.isArray(item.options)
        ? item.options
            .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === "object"))
            .map((o) => ({
              label: String(o.label ?? ""),
              description: o.description ? String(o.description) : undefined,
            }))
            .filter((o) => o.label.length > 0)
        : [],
      // Codex requestUserInput is always single-select in reference interaction-broker.ts.
      multiSelect: false,
      isSecret: Boolean(item.isSecret),
    }))
    .filter((q) => q.question.length > 0);
}

/** Build verified Codex `item/tool/requestUserInput` response (refuses isSecret questions with empty answers). */
export function buildCodexUserInputResponse(
  questions: readonly AskUserQuestionItem[],
  answers: Record<string, string>,
): { answers: Record<string, { answers: string[] }> } {
  const mapped: Record<string, { answers: string[] }> = {};
  for (const q of questions) {
    if (q.isSecret) {
      mapped[q.id] = { answers: [] };
      continue;
    }
    const raw = (answers[q.id] ?? answers[q.question] ?? "").trim();
    if (!raw) {
      mapped[q.id] = { answers: [] };
      continue;
    }
    if (raw.startsWith("[")) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          mapped[q.id] = { answers: parsed.map(String).filter(Boolean) };
          continue;
        }
      } catch {
        // Fallback to plain string below
      }
    }
    mapped[q.id] = { answers: [raw] };
  }
  return { answers: mapped };
}

/** Build verified Codex `turn/steer` mid-turn steering params (omits jsonrpc, uses expectedTurnId). */
export function buildCodexTurnSteerParams(
  threadId: string,
  expectedTurnId: string,
  text: string,
): Record<string, unknown> {
  return {
    threadId,
    input: [{ type: "text", text }],
    expectedTurnId,
  };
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

  if (method === "turn/plan/updated") {
    const planArr = Array.isArray(params.plan) ? params.plan : [];
    const items: SoloTodoItem[] = planArr
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
      .map((entry, idx) => {
        const st = String(entry.status ?? "pending").toLowerCase();
        const status: SoloTodoItem["status"] =
          st === "completed" || st === "done"
            ? "completed"
            : st === "in_progress" || st === "inprogress"
              ? "in_progress"
              : "pending";
        return {
          id: `codex-plan-${idx}`,
          content: String(entry.step ?? entry.content ?? "").trim(),
          status,
        };
      })
      .filter((it) => it.content.length > 0);
    return [{ type: "todo_update", items, source: "codex_plan", clear: items.length === 0 }];
  }

  if (method === "turn/diff/updated" && typeof params.diff === "string") {
    return [{ type: "turn_diff_update", diff: params.diff }];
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

/** Build verified Codex `thread/start` / `thread/resume` params matching maker-core codex/index.ts. */
export function buildCodexThreadParams(input: {
  threadId?: string | null;
  model: string;
  cwd: string;
  permissionMode: PermissionMode;
  awbSessionId: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
  configOverrides?: Record<string, unknown>;
}): Record<string, unknown> {
  const instructions = input.userSystemPrompt?.trim();
  const hasConfig = Boolean(input.configOverrides && Object.keys(input.configOverrides).length > 0);
  return {
    ...(input.threadId ? { threadId: input.threadId } : {}),
    ...(input.model && input.model !== "gpt-5" ? { model: input.model } : {}),
    cwd: input.cwd,
    approvalPolicy: mapCodexApprovalPolicy(input.permissionMode),
    awbSessionId: input.awbSessionId,
    ...(input.fastMode === true ? { serviceTier: "fast" } : {}),
    ...(instructions ? { developerInstructions: instructions } : {}),
    ...(hasConfig ? { config: input.configOverrides } : {}),
  };
}

/** Build verified Codex `turn/start` params forwarding effort, serviceTier, and sticky collaborationMode. */
export function buildCodexTurnStartParams(input: {
  threadId: string;
  text: string;
  cwd: string;
  model: string;
  permissionMode: PermissionMode;
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
  hadPlanMode?: boolean;
}): Record<string, unknown> {
  const isPlan = input.permissionMode === "plan";
  const includeCollaborationMode = isPlan || Boolean(input.hadPlanMode);
  return {
    threadId: input.threadId,
    input: [{ type: "text", text: input.text }],
    cwd: input.cwd,
    ...(input.model && input.model !== "gpt-5" ? { model: input.model } : {}),
    summary: "auto",
    approvalPolicy: mapCodexApprovalPolicy(input.permissionMode),
    ...(input.effort && input.effort.trim() ? { effort: input.effort.trim() } : {}),
    ...(input.fastMode === true ? { serviceTier: "fast" } : {}),
    ...(includeCollaborationMode
      ? {
          collaborationMode: {
            mode: isPlan ? "plan" : "default",
            settings: {
              model: input.model || "gpt-5.4",
              reasoning_effort: input.effort && input.effort.trim() ? input.effort.trim() : null,
              // null instructs Codex app-server to preserve built-in Plan/Default developer instructions.
              developer_instructions: null,
            },
          },
        }
      : {}),
  };
}

export async function startCodexRuntime(params: {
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
  configOverrides?: Record<string, unknown>;
  refreshToken?: RefreshTokenFn;
  onConnectionState?: (state: "connected" | "reconnecting" | "offline") => void;
  onEvent: (event: AgentEvent) => void;
}): Promise<AgentRuntimeHandle> {
  let parser = new NdjsonParser();
  const pendingRpcs = new Map<number, PendingRpc>();
  const pendingApprovals = new Map<string, PendingCodexApproval>();
  let nextRpcId = 1;
  let socket: BeatriceSocketHandle | null = null;
  let closed = false;
  let reconnecting = false;
  let threadId = params.resumeId ?? "";
  let pendingFork = Boolean(params.forkSession);
  let activeTurnId: string | null = null;
  let currentPermissionMode = params.permissionMode;
  let hadPlanMode = params.permissionMode === "plan";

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
      if (obj.method === "item/tool/requestUserInput") {
        const requestId = String(rp.itemId ?? obj.id);
        const questions = parseCodexQuestions(rp.questions);
        // Security guardrail: auto-refuse any requestUserInput containing isSecret without surfacing UI.
        if (questions.some((q) => q.isSecret)) {
          void sendLine({
            id: obj.id,
            result: buildCodexUserInputResponse(questions, {}),
          }).catch((err) => reportSilentError("agent.codexRuntime", err));
          return;
        }
        pendingApprovals.set(requestId, {
          rpcId: obj.id as number | string,
          method: obj.method,
          questions,
        });
        params.onEvent({
          type: "approval_request",
          requestId,
          kind: "ask_user_question",
          toolName: "AskUserQuestion",
          commandOrPath: questions[0]?.question ?? "User input requested",
          reason: questions[0]?.header ?? "Codex requested user input",
          questions,
        });
        return;
      }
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

  const openAndHandshake = async (): Promise<void> => {
    parser = new NdjsonParser();
    socket = await connectNodeSocketWithRefresh({
      creds: params.creds,
      path: "/codex-app-server",
      refreshToken: params.refreshToken,
      onText: (chunk) => {
        for (const frame of parser.push(chunk)) handleIncoming(frame);
      },
      onClose: (_code, reason) => {
        for (const frame of parser.flush()) handleIncoming(frame);
        for (const p of pendingRpcs.values()) p.reject(new Error("Codex WebSocket closed"));
        pendingRpcs.clear();
        if (closed || reconnecting) {
          if (closed) params.onEvent({ type: "closed", reason: reason || "closed" });
          return;
        }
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

    await rpcCall("initialize", {
      clientInfo: { name: "beatrice-nsh", title: "Beatrice", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });

    if (threadId && pendingFork) {
      pendingFork = false;
      const baseParams = buildCodexThreadParams({
        threadId,
        model: params.model,
        cwd: params.cwd,
        permissionMode: currentPermissionMode,
        awbSessionId: params.awbSessionId,
        fastMode: params.fastMode,
        userSystemPrompt: params.userSystemPrompt,
        configOverrides: params.configOverrides,
      });
      const res = await rpcCall<{ thread?: { id?: string } }>("thread/fork", {
        ...baseParams,
        ...(params.resumeSessionAt
          ? { lastTurnId: params.resumeSessionAt, excludeTurns: true }
          : { persistExtendedHistory: true }),
      });
      threadId = String(res.thread?.id ?? threadId);
      hadPlanMode = true;
    } else if (threadId) {
      const res = await rpcCall<{ thread?: { id?: string } }>(
        "thread/resume",
        buildCodexThreadParams({
          threadId,
          model: params.model,
          cwd: params.cwd,
          permissionMode: currentPermissionMode,
          awbSessionId: params.awbSessionId,
          fastMode: params.fastMode,
          userSystemPrompt: params.userSystemPrompt,
          configOverrides: params.configOverrides,
        }),
      );
      threadId = String(res.thread?.id ?? threadId);
      // Resumed thread may have ended in sticky Plan mode; ensure next turn resets collaborationMode cleanly.
      hadPlanMode = true;
    } else {
      const res = await rpcCall<{ thread?: { id?: string } }>(
        "thread/start",
        buildCodexThreadParams({
          model: params.model,
          cwd: params.cwd,
          permissionMode: currentPermissionMode,
          awbSessionId: params.awbSessionId,
          fastMode: params.fastMode,
          userSystemPrompt: params.userSystemPrompt,
          configOverrides: params.configOverrides,
        }),
      );
      threadId = String(res.thread?.id ?? "");
    }

    params.onConnectionState?.("connected");
    params.onEvent({
      type: "session_ready",
      serverSessionId: params.awbSessionId,
      resumeId: threadId || params.resumeId || null,
    });
  };

  await openAndHandshake();

  return {
    engine: "codex",
    appliedModel: params.model,
    async send(text: string): Promise<void> {
      if (currentPermissionMode === "plan") hadPlanMode = true;
      const res = await rpcCall<{ turn?: { id?: string } }>(
        "turn/start",
        buildCodexTurnStartParams({
          threadId,
          text,
          cwd: params.cwd,
          model: params.model,
          permissionMode: currentPermissionMode,
          effort: params.effort,
          fastMode: params.fastMode,
          userSystemPrompt: params.userSystemPrompt,
          hadPlanMode,
        }),
      );
      activeTurnId = res.turn?.id ? String(res.turn.id) : null;
    },
    async steer(text: string): Promise<void> {
      if (closed || !socket || !activeTurnId) {
        throw new Error("No active Codex turn to steer");
      }
      const expectedTurnId = activeTurnId;
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        await Promise.race([
          rpcCall("turn/steer", buildCodexTurnSteerParams(threadId, expectedTurnId, text)),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("STEER_UNCERTAIN: Codex turn/steer timed out")), STEER_ACK_TIMEOUT_MS);
          }),
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/expectedTurnId|no active turn|turn.*not.*active/i.test(msg)) {
          throw new Error("No active Codex turn to steer");
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    async interrupt(): Promise<void> {
      if (!activeTurnId) return;
      await rpcCall("turn/interrupt", { threadId, turnId: activeTurnId });
    },
    async setPermissionMode(mode: PermissionMode): Promise<void> {
      const tightening = isTighteningMode(currentPermissionMode, mode);
      currentPermissionMode = mode;
      if (mode === "plan") hadPlanMode = true;
      if (tightening && activeTurnId) {
        await rpcCall("turn/interrupt", { threadId, turnId: activeTurnId }).catch((err) => reportSilentError("agent.codexRuntime#2", err));
      }
    },
    async resolveApproval(requestId: string, resolution: AgentApprovalResolution): Promise<void> {
      const meta = pendingApprovals.get(requestId);
      if (!meta) return;
      pendingApprovals.delete(requestId);

      if (meta.method === "item/tool/requestUserInput") {
        await sendLine({
          id: meta.rpcId,
          result: buildCodexUserInputResponse(meta.questions ?? [], resolution.answers ?? {}),
        });
        return;
      }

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
      await socket?.close().catch((err) => reportSilentError("agent.codexRuntime#3", err));
    },
  };
}
