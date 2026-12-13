import { buildCpFetchTarget } from "../controlPlane";
import type { RefreshTokenFn } from "../nodeClient";
import type { AgentEngine, AwbSessionCredentials } from "../types";

export type TeamEventFrame =
  | { type: "connection"; state: "open" | "closed" }
  | { type: "reset" }
  | { type: string; space_id?: string; payload?: Record<string, unknown>; [key: string]: unknown };

/** Pure SSE text stream frame parser matching server/control-plane `/team/v1/events`. */
export function parseSseChunk(
  buffer: string,
  onFrame: (frame: TeamEventFrame) => void,
): string {
  let rest = buffer;
  for (;;) {
    const idx = rest.indexOf("\n\n");
    if (idx < 0) return rest;
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (!dataLines.length) continue;
    try {
      const parsed = JSON.parse(dataLines.join("\n")) as TeamEventFrame;
      onFrame(parsed);
    } catch {
      // Ignore malformed SSE payload
    }
  }
}

export async function teamRequest<T>(
  creds: AwbSessionCredentials,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  refreshToken?: RefreshTokenFn,
): Promise<T> {
  const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, path);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${creds.nodeAccessToken}`,
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return teamRequest<T>(next, method, path, body);
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(json?.detail?.error || json?.error || `Team HTTP ${res.status}`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    const code = json?.detail?.code ?? json?.code;
    if (typeof code === "string") err.code = code;
    throw err;
  }
  if (json && typeof json === "object" && !Array.isArray(json) && "result" in json) {
    return (json as { result: T }).result;
  }
  return json as T;
}

export function extractList<T>(raw: unknown, key: string): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object") {
    const val = (raw as Record<string, unknown>)[key];
    if (Array.isArray(val)) return val as T[];
  }
  return [];
}

export const TEAM_SSE_KEEPALIVE_TIMEOUT_MS = 45_000;

export function startTeamEventStream(
  getCreds: () => AwbSessionCredentials | null,
  refreshToken: RefreshTokenFn,
  onFrame: (frame: TeamEventFrame) => void,
  idleTimeoutMs = TEAM_SSE_KEEPALIVE_TIMEOUT_MS,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffResolve: (() => void) | null = null;
  let backoffMs = 500;
  let needsReset = false;

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const clearBackoffTimer = () => {
    if (backoffTimer !== null) {
      clearTimeout(backoffTimer);
      backoffTimer = null;
    }
    if (backoffResolve) {
      const fn = backoffResolve;
      backoffResolve = null;
      fn();
    }
  };

  const armIdleTimer = (activeController: AbortController) => {
    clearIdleTimer();
    if (idleTimeoutMs <= 0) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      activeController.abort();
    }, idleTimeoutMs);
  };

  const connect = async () => {
    while (!stopped) {
      const creds = getCreds();
      if (!creds) return;
      const activeController = new AbortController();
      controller = activeController;
      try {
        const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, "/team/v1/events");
        armIdleTimer(activeController);
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${creds.nodeAccessToken}`,
            ...extraHeaders,
          },
          signal: activeController.signal,
        });
        if (res.status === 401) {
          clearIdleTimer();
          await refreshToken();
          continue;
        }
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        backoffMs = 500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          armIdleTimer(activeController);
          const { value, done } = await reader.read();
          if (done || stopped) break;
          armIdleTimer(activeController);
          buffer = parseSseChunk(buffer + decoder.decode(value, { stream: true }), (frame) => {
            if (frame.type === "ready") {
              onFrame({ type: "connection", state: "open" });
              if (needsReset) {
                needsReset = false;
                onFrame({ type: "reset" });
              }
            } else {
              onFrame(frame);
            }
          });
        }
      } catch {
        // Reconnect with exponential backoff below (including 45s keepalive timeout abort)
      } finally {
        clearIdleTimer();
      }
      if (stopped) break;
      needsReset = true;
      onFrame({ type: "connection", state: "closed" });
      await new Promise<void>((resolve) => {
        backoffResolve = resolve;
        backoffTimer = setTimeout(() => {
          backoffTimer = null;
          backoffResolve = null;
          resolve();
        }, backoffMs);
      });
      backoffMs = Math.min(backoffMs * 2, 10_000);
    }
  };

  void connect();
  return () => {
    stopped = true;
    clearIdleTimer();
    clearBackoffTimer();
    controller?.abort();
  };
}

/** Control Plane `/team/v1/spaces/{id}/employees` uses `"claude" | "codex"` on the wire. */
export function toTeamEmployeeWireEngine(engine: AgentEngine): "claude" | "codex" {
  return engine === "codex" ? "codex" : "claude";
}

export function fromTeamEmployeeWireEngine(raw: unknown): AgentEngine {
  return raw === "codex" ? "codex" : "claude-code";
}
