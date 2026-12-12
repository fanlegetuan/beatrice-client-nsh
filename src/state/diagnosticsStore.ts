import { signal } from "nsh";

export type ClientLogLevel = "info" | "warn" | "error";

export interface ClientLogRecord {
  ts: string;
  level: ClientLogLevel;
  scope: string;
  message: string;
}

const MAX_LOG_RECORDS = 200;

export const clientLogs = signal<ClientLogRecord[]>([
  {
    ts: "2026-01-01T00:00:00.000Z",
    level: "info",
    scope: "app",
    message: "Client runtime initialized",
  },
]);
export const lastUploadCode = signal<string | null>(null);
export const uploadDiagnosticsBusy = signal(false);

/** Redacts bearer tokens, secrets, and credential key-value assignments before storing or exporting logs. */
export function sanitizeLogText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(
      /(["']?\b(?:password|passwd|secret|token|access_token|refresh_token|api_key|apikey)\b["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,&;}]+)/gi,
      "$1[REDACTED]",
    );
}

/** Appends a sanitized client diagnostic event into the bounded in-memory ring buffer. */
export function recordClientLog(level: ClientLogLevel, scope: string, message: string): void {
  const entry: ClientLogRecord = {
    ts: new Date().toISOString(),
    level,
    scope,
    message: sanitizeLogText(message),
  };
  const next = [...clientLogs(), entry];
  clientLogs.set(next.length > MAX_LOG_RECORDS ? next.slice(next.length - MAX_LOG_RECORDS) : next);
}

/**
 * Records a non-fatal background error into the sanitized diagnostics ring buffer
 * instead of silently swallowing it with `.catch(() => undefined)`.
 * Ignores benign AbortError cancellations.
 */
export function reportSilentError(scope: string, err?: unknown): void {
  if (!err) return;
  if (typeof err === "object" && err !== null && "name" in err && (err as { name?: unknown }).name === "AbortError") {
    return;
  }
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
  if (!msg || msg === "aborted") return;
  recordClientLog("warn", scope, msg);
}

/** Builds formatted JSON diagnostics bundle containing runtime metadata and buffered client logs. */
export function buildDiagnosticsJson(
  meta: Record<string, string | number | boolean | null | undefined>,
): string {
  const sanitizedMeta: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (typeof v === "string") {
      sanitizedMeta[k] = sanitizeLogText(v);
    } else if (v === undefined) {
      sanitizedMeta[k] = null;
    } else {
      sanitizedMeta[k] = v;
    }
  }
  const logs = clientLogs();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      meta: sanitizedMeta,
      logCount: logs.length,
      logs,
    },
    null,
    2,
  );
}
