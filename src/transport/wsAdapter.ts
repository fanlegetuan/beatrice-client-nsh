import { platform } from "nsh";
import { reportSilentError } from "../state/diagnosticsStore";
import websocket from "websocket";
import { Protocol, Utf8FrameDecoder } from "beatrice-native";

export const BRIDGE_AUTH_SETTLE_MS = 100;

export interface BeatriceSocketHandle {
  sendText(data: string): Promise<void>;
  close(code?: number, reason?: string): Promise<void>;
}

export interface OpenBeatriceSocketOptions {
  nodeUrl: string;
  path: string;
  token: string;
  settleMs?: number;
  onText?: (text: string) => void;
  onClose?: (code: number, reason: string) => void;
  onError?: (err: Error) => void;
}

export interface WebProxyOriginEnv {
  location?: { protocol?: string; host?: string } | null;
  parentLocation?: { protocol?: string; host?: string } | null;
  realmBase?: string | null;
  realmEntry?: string | null;
  moduleUrl?: string | null;
}

function originFromLocationLike(
  loc: { protocol?: string; host?: string } | null | undefined,
): { proto: "ws:" | "wss:"; host: string } | null {
  if (!loc) return null;
  const host = typeof loc.host === "string" ? loc.host.trim() : "";
  if (!host) return null;
  if (loc.protocol === "https:") return { proto: "wss:", host };
  if (loc.protocol === "http:") return { proto: "ws:", host };
  return null;
}

function originFromUrlString(raw: string | null | undefined): { proto: "ws:" | "wss:"; host: string } | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return originFromLocationLike(new URL(raw.trim()));
  } catch {
    return null;
  }
}

/**
 * Resolves the browser origin hosting the Web app. NSH executes `app.*.js`
 * inside an isolated `about:blank` iframe realm (`__nsh_browser_realm`), so
 * `globalThis.location` is `about:blank` with an empty host; fall back to
 * `parent.location`, `__nsh_browser_realm.{base,entry}`, and `import.meta.url`
 * before defaulting to `127.0.0.1:8780`.
 */
export function resolveWebProxyOrigin(
  envOverride?: WebProxyOriginEnv,
): { proto: "ws:" | "wss:"; host: string } {
  if (envOverride) {
    return (
      originFromLocationLike(envOverride.location) ??
      originFromLocationLike(envOverride.parentLocation) ??
      originFromUrlString(envOverride.realmBase) ??
      originFromUrlString(envOverride.realmEntry) ??
      originFromUrlString(envOverride.moduleUrl) ??
      { proto: "ws:", host: "127.0.0.1:8780" }
    );
  }

  const g = globalThis as {
    location?: { protocol?: string; host?: string };
    parent?: { location?: { protocol?: string; host?: string } };
    __nsh_browser_realm?: { base?: string; entry?: string };
  };

  let parentLocation: { protocol?: string; host?: string } | null = null;
  try {
    parentLocation = g.parent?.location ?? null;
  } catch {
    parentLocation = null;
  }

  let moduleUrl: string | null = null;
  try {
    moduleUrl = import.meta.url;
  } catch {
    moduleUrl = null;
  }

  return (
    originFromLocationLike(g.location) ??
    originFromLocationLike(parentLocation) ??
    originFromUrlString(g.__nsh_browser_realm?.base) ??
    originFromUrlString(g.__nsh_browser_realm?.entry) ??
    originFromUrlString(moduleUrl) ??
    { proto: "ws:", host: "127.0.0.1:8780" }
  );
}

export function buildWebProxyWsUrl(
  nodeUrl: string,
  path: string,
  token: string,
  envOverride?: WebProxyOriginEnv,
): string {
  const { proto, host } = resolveWebProxyOrigin(envOverride);
  const sep = path.includes("?") ? "&" : "?";
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${proto}//${host}/_node${cleanPath}${sep}_node=${encodeURIComponent(nodeUrl)}&token=${encodeURIComponent(token)}`;
}

function toNodeWsUrl(nodeUrl: string, path: string): string {
  const wsBase = nodeUrl.trim().replace(/^http/i, "ws").replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${wsBase}${cleanPath}`;
}

export class UnauthorizedNodeSocketError extends Error {
  constructor(message = "node_unauthorized") {
    super(message);
    this.name = "UnauthorizedNodeSocketError";
  }
}

/**
 * Opens a WebSocket to an Execution Node endpoint with Bearer auth and a 100ms
 * post-open auth-settle window (detecting post-accept 4401 / auth_required kicks).
 */
export async function openBeatriceSocket(
  opts: OpenBeatriceSocketOptions,
): Promise<BeatriceSocketHandle> {
  const settleMs = opts.settleMs ?? BRIDGE_AUTH_SETTLE_MS;
  const decoder = new Utf8FrameDecoder();

  if (platform.os === "web") {
    const url = buildWebProxyWsUrl(opts.nodeUrl, opts.path, opts.token);
    const endpointLabel = opts.path.split("?")[0] || opts.path;
    let safeNodeOrigin = opts.nodeUrl;
    try {
      safeNodeOrigin = new URL(opts.nodeUrl).origin;
    } catch {
      // Keep nodeUrl fallback if non-standard
    }
    let targetHint = `${endpointLabel} -> ${safeNodeOrigin}`;
    try {
      const parsed = new URL(url);
      targetHint = `${parsed.protocol}//${parsed.host}${parsed.pathname} -> ${safeNodeOrigin}`;
    } catch {
      // Fallback already formatted cleanly
    }

    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let sawError = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let errorTimer: ReturnType<typeof setTimeout> | undefined;
      const cleanupHandshake = () => {
        if (timer !== undefined) clearTimeout(timer);
        if (errorTimer !== undefined) clearTimeout(errorTimer);
      };
      ws.addEventListener("open", () => {
        timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanupHandshake();
            resolve();
          }
        }, settleMs);
      });
      ws.addEventListener("message", (rawEv) => {
        const ev = rawEv as unknown as { data?: unknown };
        if (typeof ev.data === "string" && Protocol.isUnauthorizedWsPayload(ev.data)) {
          if (!settled) {
            settled = true;
            cleanupHandshake();
            ws.close();
            reject(new UnauthorizedNodeSocketError(ev.data));
          }
          return;
        }
        if (typeof ev.data === "string") {
          opts.onText?.(ev.data);
        } else if (ev.data instanceof ArrayBuffer) {
          const text = decoder.push(new Uint8Array(ev.data));
          if (text) opts.onText?.(text);
        }
      });
      ws.addEventListener("close", (rawEv) => {
        const ev = rawEv as unknown as { code?: number; reason?: string };
        const code = ev.code ?? 1006;
        const reason = ev.reason ?? "";
        if (!settled) {
          settled = true;
          cleanupHandshake();
          if (code === 4401) {
            reject(new UnauthorizedNodeSocketError(reason || "close 4401"));
          } else {
            reject(
              new Error(
                `WebSocket closed (${code}): ${reason || (sawError ? "connection error" : "closed")} [${targetHint}]`,
              ),
            );
          }
          return;
        }
        const tail = decoder.flush();
        if (tail) opts.onText?.(tail);
        opts.onClose?.(code, reason);
      });
      ws.addEventListener("error", () => {
        if (!settled) {
          sawError = true;
          if (errorTimer === undefined) {
            errorTimer = setTimeout(() => {
              if (!settled) {
                settled = true;
                cleanupHandshake();
                reject(new Error(`WebSocket connection error [${targetHint}]`));
              }
            }, 150);
          }
          return;
        }
        opts.onError?.(new Error("WebSocket error"));
      });
    });

    return {
      async sendText(data: string) {
        ws.send(data);
      },
      async close(code = 1000, reason = "") {
        ws.close(code, reason);
      },
    };
  }

  // Native desktop host: direct connection using NSH's built-in websocket module with Bearer header
  const wsUrl = toNodeWsUrl(opts.nodeUrl, opts.path);
  const conn = await websocket.connect(wsUrl, {
    headers: { Authorization: `Bearer ${opts.token}` },
  });

  const bufferedInitial: string[] = [];
  let closed = false;
  let pendingRead: Promise<string | Uint8Array | null> | null = conn.read();

  const firstFrame = await Promise.race([
    (async () => {
      const readPromise = pendingRead!;
      const msg = await readPromise;
      if (pendingRead === readPromise) pendingRead = null;
      if (msg === null) {
        const code = conn.closeCode ?? 1006;
        if (code === 4401) {
          throw new UnauthorizedNodeSocketError(conn.closeReason || "close 4401");
        }
        throw new Error(`WebSocket closed (${code})`);
      }
      const text = typeof msg === "string" ? msg : decoder.push(msg);
      if (Protocol.isUnauthorizedWsPayload(text)) {
        await conn.close().catch((err) => reportSilentError("transport.wsAdapter", err));
        throw new UnauthorizedNodeSocketError(text);
      }
      if (text) bufferedInitial.push(text);
      return "frame" as const;
    })(),
    new Promise<"settled">((resolve) => setTimeout(() => resolve("settled"), settleMs)),
  ]);

  if (firstFrame === "frame") {
    for (const chunk of bufferedInitial) opts.onText?.(chunk);
  }

  void (async () => {
    try {
      while (!closed) {
        const nextPromise = pendingRead ?? conn.read();
        pendingRead = null;
        const next = await nextPromise;
        if (next === null) {
          const tail = decoder.flush();
          if (tail) opts.onText?.(tail);
          opts.onClose?.(conn.closeCode ?? 1000, conn.closeReason ?? "");
          break;
        }
        const text = typeof next === "string" ? next : decoder.push(next);
        if (text) opts.onText?.(text);
      }
    } catch (err) {
      if (!closed) {
        opts.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  })();

  return {
    async sendText(data: string) {
      await conn.write(data);
    },
    async close(code = 1000, reason = "") {
      closed = true;
      await conn.close(code, reason);
    },
  };
}
