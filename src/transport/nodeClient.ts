import { platform } from "nsh";
import { Protocol } from "beatrice-native";
import type { AwbSessionCredentials, SoloWorkspaceItem } from "./types";
import {
  openBeatriceSocket,
  UnauthorizedNodeSocketError,
  type BeatriceSocketHandle,
} from "./wsAdapter";

function buildNodeFetchTarget(
  nodeUrl: string,
  path: string,
): { url: string; extraHeaders: Record<string, string> } {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (platform.os === "web") {
    return {
      url: `/_node${cleanPath}`,
      extraHeaders: { "X-Target-Node": nodeUrl },
    };
  }
  return {
    url: `${nodeUrl.replace(/\/+$/, "")}${cleanPath}`,
    extraHeaders: {},
  };
}

export async function nodeRpc<T = unknown>(
  creds: AwbSessionCredentials,
  method: string,
  params: Record<string, unknown> = {},
  refreshToken?: () => Promise<AwbSessionCredentials>,
): Promise<T> {
  const exec = async (active: AwbSessionCredentials) => {
    const { url, extraHeaders } = buildNodeFetchTarget(active.nodeUrl, "/rpc");
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${active.nodeAccessToken}`,
        ...extraHeaders,
      },
      body: JSON.stringify({ method, params }),
    });
    if (res.status === 401 && refreshToken) {
      const next = await refreshToken();
      return nodeRpc<T>(next, method, params);
    }
    const text = await res.text();
    const json = text ? (JSON.parse(text) as { result?: T; error?: string }) : {};
    if (!res.ok) {
      throw new Error(json.error || `Node RPC HTTP ${res.status}`);
    }
    return (json.result ?? json) as T;
  };
  return exec(creds);
}

export async function listNodeWorkspaces(
  creds: AwbSessionCredentials,
  refreshToken?: () => Promise<AwbSessionCredentials>,
): Promise<SoloWorkspaceItem[]> {
  const res = await nodeRpc<{ workspaces?: Array<{ name?: string; path?: string }> }>(
    creds,
    "workspace_list",
    {},
    refreshToken,
  );
  const now = Date.now();
  return (res.workspaces ?? [])
    .filter((w) => typeof w.name === "string" && w.name.trim().length > 0)
    .map((w) => ({
      id: w.name!.trim(),
      name: w.name!.trim(),
      kind: "awb" as const,
      rootUri: `awb://${w.name!.trim()}`,
      updatedAt: now,
    }));
}

export async function openNodeTermSession(
  creds: AwbSessionCredentials,
  opts: {
    workspace: string;
    cols: number;
    rows: number;
    onData: (chunk: string) => void;
    onReady?: (pid: number) => void;
    onExit?: (code: number, reason?: string) => void;
    onError?: (err: Error) => void;
  },
  refreshToken?: () => Promise<AwbSessionCredentials>,
): Promise<{
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  close(): Promise<void>;
}> {
  const qs = new URLSearchParams({
    workspace: opts.workspace,
    cols: String(Math.max(1, opts.cols)),
    rows: String(Math.max(1, opts.rows)),
  });
  const path = `/term?${qs.toString()}`;

  const connectWith = async (active: AwbSessionCredentials): Promise<BeatriceSocketHandle> => {
    return openBeatriceSocket({
      nodeUrl: active.nodeUrl,
      path,
      token: active.nodeAccessToken,
      onText: (chunk) => {
        const parsed = Protocol.parseTermControlFrame(chunk);
        if (parsed) {
          const frame = JSON.parse(parsed) as
            | { kind: "ready"; pid: number }
            | { kind: "exit"; code: number; reason?: string | null }
            | { kind: "error"; code: string; message: string };
          if (frame.kind === "ready") opts.onReady?.(frame.pid);
          else if (frame.kind === "exit") opts.onExit?.(frame.code, frame.reason ?? undefined);
          else opts.onError?.(new Error(`${frame.code}: ${frame.message}`));
          return;
        }
        opts.onData(chunk);
      },
      onClose: (code, reason) => opts.onExit?.(code, reason),
      onError: opts.onError,
    });
  };

  let socket: BeatriceSocketHandle;
  try {
    socket = await connectWith(creds);
  } catch (err) {
    if (err instanceof UnauthorizedNodeSocketError && refreshToken) {
      const next = await refreshToken();
      socket = await connectWith(next);
    } else {
      throw err;
    }
  }

  return {
    write: (data) => socket.sendText(data),
    resize: (cols, rows) => socket.sendText(Protocol.buildTermResizeFrame(cols, rows)),
    close: () => socket.close(),
  };
}
