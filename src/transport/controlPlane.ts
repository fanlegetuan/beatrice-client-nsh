import { platform } from "nsh";
import type { AwbSessionCredentials, AwbSignedOutReason } from "./types";

export class ControlPlaneError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "control_plane_error", status = 0) {
    super(message);
    this.name = "ControlPlaneError";
    this.code = code;
    this.status = status;
  }
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    throw new ControlPlaneError("Invalid Control Plane URL", "invalid_url", 0);
  }
  return trimmed;
}

export function signedOutReasonForCode(code: string | undefined): AwbSignedOutReason {
  if (code === "auth_user_disabled") return "account-unavailable";
  if (code === "auth_session_revoked") return "session-revoked";
  return "expired";
}

function asObject(val: unknown, label: string): Record<string, unknown> {
  if (!val || typeof val !== "object" || Array.isArray(val)) {
    throw new ControlPlaneError(`invalid control plane response: ${label}`, "bad_response");
  }
  return val as Record<string, unknown>;
}

function reqString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (typeof val !== "string" || !val.trim()) {
    throw new ControlPlaneError(`invalid control plane response: ${key}`, "bad_response");
  }
  return val.trim();
}

function reqExpiry(obj: Record<string, unknown>, key: string): number {
  const val = obj[key];
  const parsed =
    typeof val === "number"
      ? val
      : typeof val === "string" && val.trim()
        ? Date.parse(val)
        : Number.NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new ControlPlaneError(`invalid control plane response: ${key}`, "bad_response");
  }
  return parsed;
}

export function parseControlSession(raw: unknown, controlPlaneUrl: string): AwbSessionCredentials {
  const root = asObject(raw, "envelope");
  const result = asObject(root.result, "result");
  const user = asObject(result.user, "user");
  const node = asObject(result.node, "node");
  return {
    controlPlaneUrl,
    userId: reqString(user, "id"),
    username: reqString(user, "username"),
    displayName: reqString(user, "display_name"),
    nodeId: reqString(node, "id"),
    nodeUrl: reqString(node, "url").replace(/\/+$/, ""),
    nodeAccessToken: reqString(result, "node_token"),
    nodeExpiresAt: reqExpiry(result, "node_token_expires_at"),
  };
}

export function buildCpFetchTarget(
  controlPlaneUrl: string,
  path: string,
): { url: string; extraHeaders: Record<string, string> } {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (platform.os === "web") {
    return {
      url: `/_cp${normalizedPath}`,
      extraHeaders: { "X-Target-Control-Plane": controlPlaneUrl },
    };
  }
  return {
    url: `${controlPlaneUrl.replace(/\/+$/, "")}${normalizedPath}`,
    extraHeaders: {},
  };
}

async function controlJsonRequest(
  controlPlaneUrl: string,
  path: string,
  token: string | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  const { url, extraHeaders } = buildCpFetchTarget(controlPlaneUrl, path);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...extraHeaders,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const detail = (json?.detail && typeof json.detail === "object"
      ? (json.detail as Record<string, unknown>)
      : json) as Record<string, unknown> | null;
    const code = typeof detail?.code === "string" ? detail.code : `http_${res.status}`;
    const msg =
      typeof detail?.error === "string"
        ? detail.error
        : typeof detail?.message === "string"
          ? detail.message
          : `Control plane HTTP ${res.status}`;
    throw new ControlPlaneError(msg, code, res.status);
  }
  return json;
}

export async function loginAwb(
  username: string,
  password: string,
  controlPlaneUrlRaw: string,
): Promise<AwbSessionCredentials> {
  const controlPlaneUrl = normalizeUrl(controlPlaneUrlRaw);
  const raw = await controlJsonRequest(controlPlaneUrl, "/auth/login", null, {
    username: username.trim(),
    password,
  });
  return parseControlSession(raw, controlPlaneUrl);
}

let inflightRefresh: { token: string; promise: Promise<AwbSessionCredentials> } | null = null;

export async function refreshAwbSession(
  current: AwbSessionCredentials,
  onSave: (next: AwbSessionCredentials) => void,
  onExpired: (reason: AwbSignedOutReason) => void,
): Promise<AwbSessionCredentials> {
  if (inflightRefresh?.token === current.nodeAccessToken) {
    return inflightRefresh.promise;
  }
  let promise!: Promise<AwbSessionCredentials>;
  promise = (async () => {
    try {
      const raw = await controlJsonRequest(
        current.controlPlaneUrl,
        "/auth/node-token",
        current.nodeAccessToken,
        {},
      );
      const next = parseControlSession(raw, current.controlPlaneUrl);
      onSave(next);
      return next;
    } catch (err) {
      if (err instanceof ControlPlaneError && err.status === 401) {
        onExpired(signedOutReasonForCode(err.code));
      }
      throw err;
    } finally {
      if (inflightRefresh?.promise === promise) {
        inflightRefresh = null;
      }
    }
  })();
  inflightRefresh = { token: current.nodeAccessToken, promise };
  return promise;
}

export async function logoutAwbSession(credentials: AwbSessionCredentials): Promise<void> {
  try {
    await controlJsonRequest(
      credentials.controlPlaneUrl,
      "/auth/logout",
      credentials.nodeAccessToken,
      {},
    );
  } catch {
    // Best-effort server revocation on sign out
  }
}
