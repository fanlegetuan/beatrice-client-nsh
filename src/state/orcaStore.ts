import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import {
  dispatchRealAgentTurn,
  interruptLiveAgent,
  steerLiveAgent,
} from "../agent/agentManager";
import { isWorktreeSupportedForWorkdir } from "../protocol/capabilityGates";
import type { RefreshTokenFn } from "../transport/nodeClient";
import { worktreeCreate } from "../transport/nodeM3Client";
import { scopedStorageKey } from "./persistence";
import type {
  AgentEngine,
  AwbSessionCredentials,
  ConnectionMode,
  SoloSessionItem,
} from "../transport/types";

const ORCA_STORAGE_SUFFIX = "orca.teams.v1";

export const ORCA_SOFT_LIMIT = 5;
export const ORCA_HARD_LIMIT = 8;

export type OrcaWorkerStatus = "idle" | "running" | "done" | "error";

export interface OrcaWorkerMessage {
  id: string;
  from: "lead" | "worker" | "user";
  delivery?: "queue" | "steer";
  text: string;
  createdAt: number;
}

export interface OrcaWorker {
  id: string;
  teamId: string;
  sessionId: string;
  serverSessionId?: string;
  resumeId?: string | null;
  label: string;
  role: string;
  engine: AgentEngine;
  model: string;
  status: OrcaWorkerStatus;
  worktreeBranch?: string;
  worktreePath?: string;
  focused: boolean;
  archived: boolean;
  queue: string[];
  messages: OrcaWorkerMessage[];
  idleSince?: number;
}

export interface OrcaTeam {
  id: string;
  leadSessionId: string;
  status: "active" | "completed" | "cancelled" | "failed";
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

interface OrcaSnapshot {
  teams: Record<string, OrcaTeam>;
  workers: OrcaWorker[];
}

export const orcaTeamsByLead = signal<Record<string, OrcaTeam>>({});
export const orcaWorkers = signal<OrcaWorker[]>([]);

function persistOrcaState(): void {
  const key = scopedStorageKey(ORCA_STORAGE_SUFFIX);
  if (!key) return;
  const payload: OrcaSnapshot = {
    teams: orcaTeamsByLead(),
    workers: orcaWorkers(),
  };
  void Storage.setItem(key, JSON.stringify(payload)).catch((err) => reportSilentError("state.orcaStore", err));
}

export function resetOrcaState(): void {
  orcaTeamsByLead.set({});
  orcaWorkers.set([]);
}

export async function hydrateOrcaForAccount(owner: string): Promise<void> {
  resetOrcaState();
  const key = scopedStorageKey(ORCA_STORAGE_SUFFIX, owner);
  if (!key) return;
  try {
    const raw = await Storage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<OrcaSnapshot>;
    if (parsed.teams && typeof parsed.teams === "object") {
      orcaTeamsByLead.set(parsed.teams);
    }
    if (Array.isArray(parsed.workers)) {
      orcaWorkers.set(parsed.workers);
    }
  } catch {
    // Ignore corrupt or unavailable storage
  }
}

export function isOrcaWorkerSession(sessionId: string): boolean {
  return orcaWorkers().some((w) => w.sessionId === sessionId && !w.archived);
}

export function workersForLead(leadSessionId: string): OrcaWorker[] {
  const team = orcaTeamsByLead()[leadSessionId];
  if (!team) return [];
  return orcaWorkers().filter((w) => w.teamId === team.id && !w.archived);
}

export function startOrcaTeam(leadSessionId: string): { ok: true; team: OrcaTeam } | { ok: false; error: string } {
  if (isOrcaWorkerSession(leadSessionId)) {
    return { ok: false, error: "WORKER_CANNOT_NEST: Worker sessions cannot spawn nested Orca teams." };
  }
  const existing = orcaTeamsByLead()[leadSessionId];
  if (existing && existing.status === "active") {
    return { ok: true, team: existing };
  }
  const now = Date.now();
  const team: OrcaTeam = {
    id: `orca-${now}-${Math.random().toString(16).slice(2, 6)}`,
    leadSessionId,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  orcaTeamsByLead.set({ ...orcaTeamsByLead(), [leadSessionId]: team });
  persistOrcaState();
  return { ok: true, team };
}

export function createOrcaWorker(
  leadSessionId: string,
  input: {
    label: string;
    role: string;
    engine: AgentEngine;
    model: string;
    worktreeBranch?: string;
    worktreePath?: string;
  },
): { ok: true; worker: OrcaWorker; softWarning?: string } | { ok: false; error: string } {
  const teamRes = startOrcaTeam(leadSessionId);
  if (!teamRes.ok) return teamRes;
  const activeCount = workersForLead(leadSessionId).length;
  if (activeCount >= ORCA_HARD_LIMIT) {
    return {
      ok: false,
      error: `Worker hard limit reached (${ORCA_HARD_LIMIT}). Archive a completed worker first.`,
    };
  }
  const now = Date.now();
  const workerId = `ow-${now}-${Math.random().toString(16).slice(2, 6)}`;
  const worker: OrcaWorker = {
    id: workerId,
    teamId: teamRes.team.id,
    sessionId: `sess-orca-${workerId}`,
    label: input.label.trim() || `Worker ${activeCount + 1}`,
    role: input.role.trim() || "Implementation Worker",
    engine: input.engine,
    model: input.model,
    status: "idle",
    worktreeBranch: input.worktreeBranch?.trim() || undefined,
    worktreePath: input.worktreePath?.trim() || undefined,
    focused: true,
    archived: false,
    queue: [],
    messages: [
      {
        id: `om-${now}`,
        from: "lead",
        text: `Assigned role: ${input.role.trim() || "Implementation Worker"} (${input.engine} · ${input.model})`,
        createdAt: now,
      },
    ],
    idleSince: now,
  };
  orcaWorkers.set([
    ...orcaWorkers().map((w) => (w.teamId === teamRes.team.id ? { ...w, focused: false } : w)),
    worker,
  ]);
  persistOrcaState();
  return {
    ok: true,
    worker,
    softWarning:
      activeCount + 1 > ORCA_SOFT_LIMIT
        ? `Exceeding recommended soft limit (${ORCA_SOFT_LIMIT} active workers).`
        : undefined,
  };
}

/** Creates an Orca worker and, on supported awb:// workspaces in Real mode, provisions a Git worktree when requested. */
export async function createOrcaWorkerWithRuntime(
  leadSessionId: string,
  input: {
    label: string;
    role: string;
    engine: AgentEngine;
    model: string;
    worktreeBranch?: string;
  },
  runtime?: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    workspaceRootUri: string;
    refreshToken?: RefreshTokenFn;
  },
): Promise<{ ok: true; worker: OrcaWorker; softWarning?: string } | { ok: false; error: string }> {
  let resolvedBranch = input.worktreeBranch?.trim() || undefined;
  let resolvedPath: string | undefined;

  if (resolvedBranch && runtime) {
    const gate = isWorktreeSupportedForWorkdir(runtime.workspaceRootUri);
    if (!gate.supported) {
      return { ok: false, error: gate.reason || "Worktree is not supported for this workspace" };
    }
    if (runtime.mode === "real" && runtime.creds) {
      try {
        const createdWt = await worktreeCreate(
          runtime.creds,
          runtime.workspaceRootUri,
          resolvedBranch,
          runtime.refreshToken,
        );
        resolvedBranch = createdWt.branch;
        resolvedPath = createdWt.rel;
      } catch (err) {
        return {
          ok: false,
          error: `Worktree creation failed: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  }

  return createOrcaWorker(leadSessionId, {
    ...input,
    worktreeBranch: resolvedBranch,
    worktreePath: resolvedPath,
  });
}

export function focusOrcaWorker(leadSessionId: string, workerId: string): void {
  const team = orcaTeamsByLead()[leadSessionId];
  if (!team) return;
  orcaWorkers.set(
    orcaWorkers().map((w) => (w.teamId === team.id ? { ...w, focused: w.id === workerId } : w)),
  );
  persistOrcaState();
}

function updateWorkerById(workerId: string, updater: (w: OrcaWorker) => OrcaWorker): void {
  orcaWorkers.set(orcaWorkers().map((w) => (w.id === workerId ? updater(w) : w)));
  persistOrcaState();
}

export function sendToOrcaWorker(
  workerId: string,
  text: string,
  delivery: "queue" | "steer" = "queue",
): void {
  const clean = text.trim();
  if (!clean) return;
  const now = Date.now();
  updateWorkerById(workerId, (w) => {
    if (w.status === "running" && delivery === "queue") {
      return {
        ...w,
        queue: [...w.queue, clean],
        messages: [
          ...w.messages,
          { id: `om-${now}`, from: "user", delivery: "queue", text: `[Queued] ${clean}`, createdAt: now },
        ],
      };
    }
    return {
      ...w,
      status: "running",
      idleSince: undefined,
      messages: [
        ...w.messages,
        { id: `om-${now}`, from: "user", delivery, text: delivery === "steer" ? `[Steer] ${clean}` : clean, createdAt: now },
        {
          id: `om-${now + 1}`,
          from: "worker",
          text: `[${w.label}] Executing task on ${w.engine} (${w.model}): ${clean}`,
          createdAt: now + 1,
        },
      ],
    };
  });
}

/** Dispatches a worker prompt via real Claude/Codex runtime in Real mode, or Demo simulation in Demo mode. */
export async function sendToOrcaWorkerWithRuntime(
  workerId: string,
  text: string,
  delivery: "queue" | "steer",
  runtime: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    workspaceId: string;
    workspaceRootUri: string;
    catalogIds: readonly string[];
    refreshToken?: RefreshTokenFn;
  },
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  if (runtime.mode === "demo") {
    sendToOrcaWorker(workerId, clean, delivery);
    return;
  }
  const worker = orcaWorkers().find((w) => w.id === workerId);
  if (!worker || !runtime.creds) return;

  const now = Date.now();
  if (worker.status === "running" && delivery === "queue") {
    updateWorkerById(workerId, (w) => ({
      ...w,
      queue: [...w.queue, clean],
      messages: [
        ...w.messages,
        { id: `om-${now}`, from: "user", delivery: "queue", text: `[Queued] ${clean}`, createdAt: now },
      ],
    }));
    return;
  }

  if (worker.status === "running" && delivery === "steer") {
    updateWorkerById(workerId, (w) => ({
      ...w,
      messages: [
        ...w.messages,
        { id: `om-${now}`, from: "user", delivery: "steer", text: `[Steer] ${clean}`, createdAt: now },
      ],
    }));
    try {
      await steerLiveAgent(worker.sessionId, clean);
    } catch (err) {
      updateWorkerById(workerId, (w) => ({
        ...w,
        messages: [
          ...w.messages,
          {
            id: `om-err-${Date.now()}`,
            from: "lead",
            text: `Steer failed: ${err instanceof Error ? err.message : String(err)}`,
            createdAt: Date.now(),
          },
        ],
      }));
    }
    return;
  }

  const replyId = `om-a-${now + 1}`;
  updateWorkerById(workerId, (w) => ({
    ...w,
    status: "running",
    idleSince: undefined,
    messages: [
      ...w.messages,
      { id: `om-${now}`, from: "user", delivery, text: clean, createdAt: now },
      { id: replyId, from: "worker", text: "", createdAt: now + 1 },
    ],
  }));

  const targetRootUri =
    worker.worktreePath && runtime.workspaceRootUri.startsWith("awb://")
      ? `${runtime.workspaceRootUri.replace(/\/+$/, "")}/${worker.worktreePath.replace(/^\/+/, "")}`
      : runtime.workspaceRootUri;

  const workerSession: SoloSessionItem = {
    id: worker.sessionId,
    workspaceId: runtime.workspaceId,
    title: `Orca: ${worker.label}`,
    engine: worker.engine,
    model: worker.model,
    permissionMode: "acceptEdits",
    updatedAt: now,
    serverSessionId: worker.serverSessionId,
    resumeId: worker.resumeId ?? null,
    worktreeBranch: worker.worktreeBranch,
    worktreePath: worker.worktreePath,
  };

  try {
    await dispatchRealAgentTurn({
      creds: runtime.creds,
      session: workerSession,
      workspaceRootUri: targetRootUri,
      catalogIds: runtime.catalogIds,
      text: clean,
      userSystemPrompt: `You are Orca worker "${worker.label}" with role: ${worker.role}. Focus strictly on the assigned task.`,
      refreshToken: runtime.refreshToken,
      onSessionBound: (patch) => {
        updateWorkerById(workerId, (w) => ({
          ...w,
          serverSessionId: patch.serverSessionId,
          resumeId: patch.resumeId ?? w.resumeId ?? null,
        }));
      },
      onEvent: (ev) => {
        if (ev.type === "text_delta") {
          updateWorkerById(workerId, (w) => ({
            ...w,
            messages: w.messages.map((m) =>
              m.id === replyId ? { ...m, text: `${m.text}${ev.text}` } : m,
            ),
          }));
        } else if (ev.type === "turn_complete") {
          let nextQueued: string | undefined;
          updateWorkerById(workerId, (w) => {
            nextQueued = w.queue[0];
            return {
              ...w,
              status: "idle",
              idleSince: Date.now(),
              queue: nextQueued ? w.queue.slice(1) : w.queue,
            };
          });
          if (nextQueued) {
            void sendToOrcaWorkerWithRuntime(workerId, nextQueued, "queue", runtime);
          }
        } else if (ev.type === "error") {
          updateWorkerById(workerId, (w) => ({
            ...w,
            status: "error",
            messages: [
              ...w.messages,
              { id: `om-err-${Date.now()}`, from: "lead", text: `Error: ${ev.message}`, createdAt: Date.now() },
            ],
          }));
        }
      },
    });
  } catch (err) {
    updateWorkerById(workerId, (w) => ({
      ...w,
      status: "error",
      messages: [
        ...w.messages,
        {
          id: `om-err-${Date.now()}`,
          from: "lead",
          text: `Dispatch failed: ${err instanceof Error ? err.message : String(err)}`,
          createdAt: Date.now(),
        },
      ],
    }));
  }
}

export function interruptOrcaWorker(workerId: string): void {
  const now = Date.now();
  updateWorkerById(workerId, (w) => ({
    ...w,
    status: "idle",
    idleSince: now,
    messages: [
      ...w.messages,
      { id: `om-${now}`, from: "lead", text: "Worker turn interrupted; queued items preserved.", createdAt: now },
    ],
  }));
}

export async function interruptOrcaWorkerWithRuntime(mode: ConnectionMode, workerId: string): Promise<void> {
  const worker = orcaWorkers().find((w) => w.id === workerId);
  if (mode === "real" && worker) {
    await interruptLiveAgent(worker.sessionId);
  }
  interruptOrcaWorker(workerId);
}

export function markOrcaWorkerDone(workerId: string): void {
  const now = Date.now();
  updateWorkerById(workerId, (w) => ({
    ...w,
    status: "done",
    messages: [
      ...w.messages,
      { id: `om-${now}`, from: "worker", text: `[${w.label}] Reported completion to Lead.`, createdAt: now },
    ],
  }));
}

export function archiveOrcaWorker(workerId: string): void {
  updateWorkerById(workerId, (w) => ({ ...w, archived: true, focused: false }));
}

export function endOrcaTeam(leadSessionId: string): { ok: true } | { ok: false; error: string } {
  if (isOrcaWorkerSession(leadSessionId)) {
    return { ok: false, error: "WORKER_CANNOT_DISABLE: Workers cannot end their parent Orca team." };
  }
  const team = orcaTeamsByLead()[leadSessionId];
  if (!team) return { ok: true };
  const now = Date.now();
  orcaTeamsByLead.set({
    ...orcaTeamsByLead(),
    [leadSessionId]: { ...team, status: "completed", completedAt: now, updatedAt: now },
  });
  orcaWorkers.set(
    orcaWorkers().map((w) => (w.teamId === team.id ? { ...w, status: "done", archived: true } : w)),
  );
  persistOrcaState();
  return { ok: true };
}

export function seedDemoOrcaTeam(leadSessionId: string): void {
  if (workersForLead(leadSessionId).length > 0) return;
  const res = createOrcaWorker(leadSessionId, {
    label: "worker-protocol",
    role: "Wire Contract Verifier",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    worktreeBranch: "orca/wire-verify",
  });
  if (res.ok) {
    createOrcaWorker(leadSessionId, {
      label: "worker-ui",
      role: "UI Component Migrator",
      engine: "codex",
      model: "gpt-5.4",
      worktreeBranch: "orca/ui-migrate",
    });
  }
}
