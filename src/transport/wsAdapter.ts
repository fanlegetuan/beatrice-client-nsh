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

function buildWebProxyWsUrl(nodeUrl: string, path: string, token: string): string {
  const loc = (globalThis as { location?: { protocol?: string; host?: string } }).location;
  const proto = loc?.protocol === "https:" ? "wss:" : "ws:";
  const host = loc?.host || "127.0.0.1:8780";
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
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: number | undefined;
      const cleanupHandshake = () => {
        if (timer !== undefined) clearTimeout(timer);
      };
      ws.addEventListener("open", () => {
        timer = setTimeout(() => {
          if (!settled) {
            settled = true;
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
            reject(new Error(`WebSocket closed (${code}): ${reason || "closed"}`));
          }
          return;
        }
        const tail = decoder.flush();
        if (tail) opts.onText?.(tail);
        opts.onClose?.(code, reason);
      });
      ws.addEventListener("error", () => {
        if (!settled) {
          settled = true;
          cleanupHandshake();
          reject(new Error("WebSocket connection error"));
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
