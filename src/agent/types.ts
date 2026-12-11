import type { RefreshTokenFn } from "../transport/nodeClient";
import type {
  AgentEngine,
  AwbSessionCredentials,
  PermissionMode,
  SoloMessageUsage,
} from "../transport/types";
import {
  openBeatriceSocket,
  UnauthorizedNodeSocketError,
  type BeatriceSocketHandle,
} from "../transport/wsAdapter";

export type AgentEvent =
  | { type: "session_ready"; serverSessionId: string; resumeId?: string | null }
  | { type: "text_delta"; text: string }
  | { type: "thinking_delta"; text: string }
  | { type: "tool_start"; id: string; name: string; summary: string }
  | { type: "tool_result"; id: string; output: string }
  | {
      type: "approval_request";
      requestId: string;
      kind: "permission" | "ask_user_question" | "plan_review";
      toolName: string;
      commandOrPath: string;
      reason: string;
    }
  | { type: "turn_complete"; usage?: SoloMessageUsage }
  | { type: "quota_exceeded"; message: string; resetAt?: number | null }
  | { type: "error"; message: string }
  | { type: "closed"; reason: string };

export interface AgentApprovalResolution {
  behavior: "allow" | "allow_session" | "deny";
  reason?: string;
}

export interface AgentRuntimeHandle {
  readonly engine: AgentEngine;
  readonly appliedModel: string;
  send(text: string): Promise<void>;
  interrupt(): Promise<void>;
  setPermissionMode(mode: PermissionMode): Promise<void>;
  resolveApproval(requestId: string, resolution: AgentApprovalResolution): Promise<void>;
  close(): Promise<void>;
}

/** Incremental newline-delimited JSON parser handling partial frames safely. */
export class NdjsonParser {
  private buffer = "";

  push(chunk: string): unknown[] {
    this.buffer += chunk;
    const out: unknown[] = [];
    for (;;) {
      const idx = this.buffer.indexOf("\n");
      if (idx < 0) break;
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        out.push(JSON.parse(line));
      } catch {
        // Skip malformed partial JSON line
      }
    }
    return out;
  }

  flush(): unknown[] {
    const rest = this.buffer.trim();
    this.buffer = "";
    if (!rest) return [];
    try {
      return [JSON.parse(rest)];
    } catch {
      return [];
    }
  }
}

export async function connectNodeSocketWithRefresh(params: {
  creds: AwbSessionCredentials;
  path: string;
  refreshToken?: RefreshTokenFn;
  onText: (chunk: string) => void;
  onClose: (code: number, reason: string) => void;
  onError: (err: Error) => void;
}): Promise<BeatriceSocketHandle> {
  const attempt = (active: AwbSessionCredentials) =>
    openBeatriceSocket({
      nodeUrl: active.nodeUrl,
      path: params.path,
      token: active.nodeAccessToken,
      onText: params.onText,
      onClose: params.onClose,
      onError: params.onError,
    });

  try {
    return await attempt(params.creds);
  } catch (err) {
    if (err instanceof UnauthorizedNodeSocketError && params.refreshToken) {
      const refreshed = await params.refreshToken();
      return await attempt(refreshed);
    }
    throw err;
  }
}
