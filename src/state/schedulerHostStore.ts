import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { parseSshProjectWorkingDir } from "../protocol/awbProfile";
import type { RefreshTokenFn } from "../transport/nodeClient";
import { execWorkspaceShell, execWorkspaceShellSyntax } from "../transport/nodeM3Client";
import { scopedStorageKey } from "./persistence";
import type { AwbSessionCredentials, ConnectionMode, SoloAutomationItem } from "../transport/types";

const SCHEDULER_RUNS_SUFFIX = "scheduler.runs.v1";
const SCHEDULER_HOOKS_SUFFIX = "scheduler.hooks.v1";

export const DEFAULT_MAX_CONCURRENT_RUNS = 8;

export type SchedulerRunStatus = "running" | "success" | "failed" | "aborted" | "interrupted" | "skipped";

export interface SchedulerRunRecord {
  id: string;
  scheduleId: string;
  scheduleName: string;
  mode: "agent" | "script";
  workspaceUri: string;
  status: SchedulerRunStatus;
  startedAt: number;
  finishedAt?: number;
  exitCode?: number;
  preCheckResult?: "passed" | "skipped" | "failed";
  output: string;
}

export const schedulerRuns = signal<SchedulerRunRecord[]>([]);
export const schedulerPreRunHooks = signal<Record<string, string>>({});
export const schedulerHostRunning = signal(false);

function persistRuns(): void {
  const key = scopedStorageKey(SCHEDULER_RUNS_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(schedulerRuns().slice(0, 80))).catch((err) => reportSilentError("state.schedulerHostStore", err));
}

function persistHooks(): void {
  const key = scopedStorageKey(SCHEDULER_HOOKS_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(schedulerPreRunHooks())).catch((err) => reportSilentError("state.schedulerHostStore#2", err));
}

export function resetSchedulerHostState(): void {
  schedulerRuns.set([]);
  schedulerPreRunHooks.set({});
}

/** Cold-start hydration: marks any stale `"running"` rows as `"interrupted"` matching Beatrice scheduler.ts. */
export async function hydrateSchedulerHost(explicitOwner?: string): Promise<void> {
  resetSchedulerHostState();
  const runsKey = scopedStorageKey(SCHEDULER_RUNS_SUFFIX, explicitOwner);
  const hooksKey = scopedStorageKey(SCHEDULER_HOOKS_SUFFIX, explicitOwner);
  if (!runsKey || !hooksKey) return;
  try {
    const rawRuns = await Storage.getItem(runsKey);
    if (rawRuns) {
      const parsed = JSON.parse(rawRuns) as SchedulerRunRecord[];
      if (Array.isArray(parsed)) {
        const recovered = parsed.map((row) =>
          row.status === "running"
            ? {
                ...row,
                status: "interrupted" as const,
                finishedAt: row.finishedAt ?? Date.now(),
                output: `${row.output}\n[Recovered on cold start: marked interrupted]`.trim(),
              }
            : row,
        );
        schedulerRuns.set(recovered);
        if (recovered.some((r, i) => r.status !== parsed[i]?.status)) {
          persistRuns();
        }
      }
    }
    const rawHooks = await Storage.getItem(hooksKey);
    if (rawHooks) {
      const parsedHooks = JSON.parse(rawHooks) as Record<string, string>;
      if (parsedHooks && typeof parsedHooks === "object") {
        schedulerPreRunHooks.set(parsedHooks);
      }
    }
  } catch {
    // Ignore storage parse failure
  }
}

export function setSchedulePreRunHook(scheduleId: string, cmd: string): void {
  const clean = cmd.trim();
  const next = { ...schedulerPreRunHooks() };
  if (clean) next[scheduleId] = clean;
  else delete next[scheduleId];
  schedulerPreRunHooks.set(next);
  persistHooks();
}

/** Evaluates Beatrice pre-run hook semantics: exit 0 -> passed, exit 2 -> skipped, else fail-closed. */
export function classifyPreRunHookExit(exitCode: number, timedOut: boolean, error?: string): "passed" | "skipped" | "failed" {
  if (timedOut || error) return "failed";
  if (exitCode === 0) return "passed";
  if (exitCode === 2) return "skipped";
  return "failed";
}

export async function runScheduleInHost(
  item: SoloAutomationItem,
  opts: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    refreshToken?: RefreshTokenFn;
    enqueueAgentPrompt?: (prompt: string, scheduleName: string) => void;
  },
): Promise<SchedulerRunRecord> {
  const activeCount = schedulerRuns().filter((r) => r.status === "running").length;
  const now = Date.now();
  const runId = `srun-${now}-${Math.random().toString(16).slice(2, 6)}`;

  if (activeCount >= DEFAULT_MAX_CONCURRENT_RUNS) {
    const blocked: SchedulerRunRecord = {
      id: runId,
      scheduleId: item.id,
      scheduleName: item.name,
      mode: item.mode,
      workspaceUri: item.workspaceUri,
      status: "failed",
      startedAt: now,
      finishedAt: now,
      output: `Max concurrent schedule runs (${DEFAULT_MAX_CONCURRENT_RUNS}) reached.`,
    };
    schedulerRuns.set([blocked, ...schedulerRuns()]);
    persistRuns();
    return blocked;
  }

  const isSsh = Boolean(parseSshProjectWorkingDir(item.workspaceUri));
  const preHook = schedulerPreRunHooks()[item.id]?.trim();

  // Strict Beatrice SSH red line: script mode and preRunHook are rejected on ssh://.
  if (isSsh && item.mode === "script") {
    const failed: SchedulerRunRecord = {
      id: runId,
      scheduleId: item.id,
      scheduleName: item.name,
      mode: item.mode,
      workspaceUri: item.workspaceUri,
      status: "failed",
      startedAt: now,
      finishedAt: now,
      output: "script execution is not supported for SSH projects yet",
    };
    schedulerRuns.set([failed, ...schedulerRuns()]);
    persistRuns();
    return failed;
  }
  if (isSsh && preHook) {
    const failed: SchedulerRunRecord = {
      id: runId,
      scheduleId: item.id,
      scheduleName: item.name,
      mode: item.mode,
      workspaceUri: item.workspaceUri,
      status: "failed",
      startedAt: now,
      finishedAt: now,
      preCheckResult: "failed",
      output: "pre-run hook is not supported for SSH projects yet",
    };
    schedulerRuns.set([failed, ...schedulerRuns()]);
    persistRuns();
    return failed;
  }

  const runningRow: SchedulerRunRecord = {
    id: runId,
    scheduleId: item.id,
    scheduleName: item.name,
    mode: item.mode,
    workspaceUri: item.workspaceUri,
    status: "running",
    startedAt: now,
    output: "Starting scheduled run…",
  };
  schedulerRuns.set([runningRow, ...schedulerRuns()]);
  persistRuns();

  const finalize = (patch: Partial<SchedulerRunRecord>): SchedulerRunRecord => {
    const updated: SchedulerRunRecord = { ...runningRow, ...patch, finishedAt: Date.now() };
    schedulerRuns.set(schedulerRuns().map((r) => (r.id === runId ? updated : r)));
    persistRuns();
    return updated;
  };

  try {
    // 1. Pre-run hook (awb:// only)
    if (preHook) {
      if (opts.mode === "real" && opts.creds) {
        const syntax = await execWorkspaceShellSyntax(
          opts.creds,
          item.workspaceUri,
          preHook,
          opts.refreshToken,
        );
        if (syntax.exitCode !== 0 || syntax.timedOut) {
          return finalize({
            status: "failed",
            exitCode: syntax.exitCode,
            preCheckResult: "failed",
            output: `Pre-run hook syntax check failed: ${syntax.stderr || "invalid shell syntax"}`,
          });
        }
        const hookRes = await execWorkspaceShell(
          opts.creds,
          item.workspaceUri,
          preHook,
          opts.refreshToken,
        );
        const verdict = classifyPreRunHookExit(hookRes.exitCode, hookRes.timedOut, hookRes.error);
        if (verdict === "skipped") {
          return finalize({
            status: "skipped",
            exitCode: 2,
            preCheckResult: "skipped",
            output: hookRes.stdout || "Pre-run hook exited with 2 (skipped).",
          });
        }
        if (verdict === "failed") {
          return finalize({
            status: "failed",
            exitCode: hookRes.exitCode,
            preCheckResult: "failed",
            output: hookRes.stderrTail || hookRes.error || "Pre-run hook blocked execution.",
          });
        }
      }
    }

    // 2. Main execution
    if (item.mode === "script") {
      if (opts.mode === "real" && opts.creds) {
        const execRes = await execWorkspaceShell(
          opts.creds,
          item.workspaceUri,
          item.prompt,
          opts.refreshToken,
        );
        const ok = execRes.exitCode === 0 && !execRes.timedOut && !execRes.error;
        return finalize({
          status: ok ? "success" : "failed",
          exitCode: execRes.exitCode,
          preCheckResult: preHook ? "passed" : undefined,
          output: (execRes.stdout || execRes.stderrTail || execRes.error || "(no output)").trim(),
        });
      }
      return finalize({
        status: "success",
        exitCode: 0,
        preCheckResult: preHook ? "passed" : undefined,
        output: `[Demo workspace_exec] $ ${item.prompt}\nExit 0 (OK)`,
      });
    }

    // Agent mode
    opts.enqueueAgentPrompt?.(item.prompt, item.name);
    return finalize({
      status: "success",
      preCheckResult: preHook ? "passed" : undefined,
      output: `Dispatched scheduled agent task to active session: ${item.prompt}`,
    });
  } catch (err) {
    return finalize({
      status: "failed",
      output: err instanceof Error ? err.message : String(err),
    });
  }
}

let hostTimer: ReturnType<typeof setInterval> | null = null;

export function toggleSchedulerHostLoop(onTick?: () => void): boolean {
  if (hostTimer) {
    clearInterval(hostTimer);
    hostTimer = null;
    schedulerHostRunning.set(false);
    return false;
  }
  schedulerHostRunning.set(true);
  hostTimer = setInterval(() => {
    onTick?.();
  }, 30_000);
  return true;
}
