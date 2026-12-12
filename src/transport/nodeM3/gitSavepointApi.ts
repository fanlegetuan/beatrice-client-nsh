import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import { isSavepointSupportedForWorkdir, isWorktreeSupportedForWorkdir } from "../../protocol/capabilityGates";
import { nodeRpc, type RefreshTokenFn } from "../nodeClient";
import type { AwbSessionCredentials, SavepointChangedPaths, SavepointEntry, WorktreeDetectResult } from "../types";

function assertAwbWorkspaceName(rootUri: string, gateFn: (u: string) => { supported: boolean; reason?: string }): string {
  const check = gateFn(rootUri);
  if (!check.supported) {
    throw new Error(check.reason ?? "Unsupported workspace URI");
  }
  return parseAwbWorkdir(rootUri).workspace;
}

// --- Managed Worktrees (awb:// only, explicitly gated on ssh://) ---

export async function worktreeDetect(
  creds: AwbSessionCredentials,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<WorktreeDetectResult> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const raw = await nodeRpc<Record<string, unknown>>(creds, "worktree_detect", { workspace }, refreshToken);
  return {
    gitInstalled: Boolean(raw.gitInstalled ?? raw.git_installed ?? true),
    isGitRepo: Boolean(raw.isGitRepo ?? raw.is_git_repo),
    isInsideWorktree: Boolean(raw.isInsideWorktree ?? raw.is_inside_worktree),
    repoRel: typeof raw.repo_rel === "string" ? raw.repo_rel : undefined,
  };
}

export async function worktreeBranches(
  creds: AwbSessionCredentials,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ current: string; branches: string[] }> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const raw = await nodeRpc<{ current?: string; branches?: string[] }>(
    creds,
    "worktree_branches",
    { workspace },
    refreshToken,
  );
  const branches = Array.isArray(raw.branches) ? raw.branches : ["main"];
  return { current: raw.current || branches[0] || "main", branches };
}

export async function worktreeCreate(
  creds: AwbSessionCredentials,
  workdir: string,
  sourceBranch: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ name: string; branch: string; rel: string }> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const suggested = await nodeRpc<{ name?: string }>(
    creds,
    "worktree_suggest_name",
    { workspace },
    refreshToken,
  ).catch(() => ({ name: `wt-${Date.now()}` }));
  const name = suggested.name || `wt-${Date.now()}`;
  const res = await nodeRpc<{ branch?: string; rel?: string }>(
    creds,
    "worktree_create",
    { workspace, name, source_branch: sourceBranch },
    refreshToken,
  );
  return {
    name,
    branch: res.branch || `beatrice/${name}`,
    rel: res.rel || `.beatrice-worktrees/${name}`,
  };
}

// --- Savepoints / Rewind (awb:// only, explicitly gated on ssh://) ---

export async function savepointList(
  creds: AwbSessionCredentials,
  workdir: string,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<SavepointEntry[]> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  const raw = await nodeRpc<{ entries?: SavepointEntry[] }>(
    creds,
    "savepoint_list",
    { workspace, session_id: sessionId },
    refreshToken,
  );
  return Array.isArray(raw.entries) ? raw.entries : [];
}

export async function savepointCapture(
  creds: AwbSessionCredentials,
  workdir: string,
  sessionId: string,
  label: string,
  refreshToken?: RefreshTokenFn,
): Promise<SavepointEntry> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  return nodeRpc<SavepointEntry>(
    creds,
    "savepoint_capture",
    { workspace, session_id: sessionId, kind: "manual", label },
    refreshToken,
  );
}

export async function savepointChangedPaths(
  creds: AwbSessionCredentials,
  workdir: string,
  targetCommit: string,
  refreshToken?: RefreshTokenFn,
): Promise<SavepointChangedPaths> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  return nodeRpc<SavepointChangedPaths>(
    creds,
    "savepoint_changed_paths",
    { workspace, target_commit: targetCommit },
    refreshToken,
  );
}

export async function savepointRestore(
  creds: AwbSessionCredentials,
  workdir: string,
  sessionId: string,
  targetCommit: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  await nodeRpc(
    creds,
    "savepoint_restore",
    { workspace, session_id: sessionId, target_commit: targetCommit },
    refreshToken,
  );
}

export async function fetchWorkspaceGitStatus(
  creds: AwbSessionCredentials,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  isGitRepo: boolean;
  files: Array<{ path: string; kind: "untracked" | "added" | "modified" | "deleted" | "renamed" }>;
  truncated: boolean;
}> {
  const check = isWorktreeSupportedForWorkdir(workdir);
  if (!check.supported) {
    return { isGitRepo: false, files: [], truncated: false };
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const raw = await nodeRpc<{
    is_git_repo?: boolean;
    files?: Array<{ path?: string; kind?: string }>;
    truncated?: boolean;
  }>(creds, "git_status", { workspace, ...(rel ? { cwd: rel } : {}) }, refreshToken);
  const validKinds = new Set(["untracked", "added", "modified", "deleted", "renamed"]);
  const files = (raw.files ?? [])
    .filter((f) => typeof f.path === "string" && f.path && validKinds.has(String(f.kind)))
    .map((f) => ({
      path: String(f.path),
      kind: f.kind as "untracked" | "added" | "modified" | "deleted" | "renamed",
    }));
  return {
    isGitRepo: Boolean(raw.is_git_repo),
    files,
    truncated: Boolean(raw.truncated),
  };
}

/** Runs a positional `git` command on the Execution Node (`git_exec` RPC, gated on `awb://`). */
export async function execWorkspaceGit(
  creds: AwbSessionCredentials,
  workdir: string,
  argv: ReadonlyArray<string>,
  refreshToken?: RefreshTokenFn,
  options?: { stdin?: string; timeoutSec?: number },
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const { rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<{ exitCode?: number; stdoutBase64?: string; stderr?: string }>(
    creds,
    "git_exec",
    {
      workspace,
      ...(rel ? { cwd: rel } : {}),
      argv: [...argv],
      ...(options?.stdin !== undefined ? { stdin: options.stdin } : {}),
      ...(options?.timeoutSec ? { timeout_sec: options.timeoutSec } : {}),
    },
    refreshToken,
  );
  let stdout = "";
  if (typeof res.stdoutBase64 === "string" && res.stdoutBase64.trim()) {
    try {
      stdout = atob(res.stdoutBase64.trim());
    } catch {
      stdout = res.stdoutBase64;
    }
  }
  return {
    exitCode: typeof res.exitCode === "number" ? res.exitCode : 0,
    stdout,
    stderr: String(res.stderr ?? ""),
  };
}

/** Runs batched `git` commands on the Execution Node (`git_exec` RPC `commands[]`, gated on `awb://`). */
export async function execWorkspaceGitBatch(
  creds: AwbSessionCredentials,
  workdir: string,
  commands: ReadonlyArray<{ argv: ReadonlyArray<string>; stdin?: string; timeout_sec?: number }>,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ exitCode: number; stdout: string; stderr: string }>> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const { rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<{
    results?: Array<{ exitCode?: number; stdoutBase64?: string; stderr?: string }>;
  }>(
    creds,
    "git_exec",
    {
      workspace,
      commands: commands.map((cmd) => ({
        ...(rel ? { cwd: rel } : {}),
        argv: [...cmd.argv],
        ...(cmd.stdin !== undefined ? { stdin: cmd.stdin } : {}),
        ...(cmd.timeout_sec ? { timeout_sec: cmd.timeout_sec } : {}),
      })),
    },
    refreshToken,
  );
  return (res.results ?? []).map((item) => {
    let stdout = "";
    if (typeof item.stdoutBase64 === "string" && item.stdoutBase64.trim()) {
      try {
        const bin = atob(item.stdoutBase64.trim());
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        stdout = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      } catch {
        stdout = item.stdoutBase64;
      }
    }
    return {
      exitCode: typeof item.exitCode === "number" ? item.exitCode : 0,
      stdout,
      stderr: String(item.stderr ?? ""),
    };
  });
}

/** Records a savepoint marker (`rollback` / `rollback-undo`) in the session chain (`savepoint_marker` RPC, gated on `awb://`). */
export async function savepointMarker(
  creds: AwbSessionCredentials,
  workdir: string,
  sessionId: string,
  kind: "rollback" | "rollback-undo" | "manual",
  label?: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  const { rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<{ commit?: string }>(
    creds,
    "savepoint_marker",
    {
      workspace,
      ...(rel ? { cwd: rel } : {}),
      session_id: sessionId,
      kind,
      ...(label ? { label } : {}),
    },
    refreshToken,
  );
  return String(res.commit ?? "");
}

/** Deletes a savepoint entry from the session chain (`savepoint_delete` RPC, gated on `awb://`). */
export async function savepointDelete(
  creds: AwbSessionCredentials,
  workdir: string,
  sessionId: string,
  targetCommit: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  await nodeRpc(
    creds,
    "savepoint_delete",
    { workspace, session_id: sessionId, target_commit: targetCommit },
    refreshToken,
  );
}

/** Fetches interrupted session IDs eligible for one-click resume (`session_interrupted_resume_candidates` RPC). */

// --- P1-Wave 2 & 3 Node RPCs (Scheduler Host, Task Output, Workflow Progress, FS Tree/Stat) ---

/** Checks shell syntax (`shell -n`) on an `awb://` workspace (`workspace_exec_syntax` RPC; strictly rejects `ssh://`). */
export async function execWorkspaceShellSyntax(
  creds: AwbSessionCredentials,
  workdir: string,
  cmd: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ exitCode: number; stderr: string; timedOut: boolean }> {
  if (parseSshProjectWorkingDir(workdir)) {
    throw new Error("pre-run hook is not supported for SSH projects yet");
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<{ exitCode?: number; stderr?: string; timedOut?: boolean }>(
    creds,
    "workspace_exec_syntax",
    { workspace, cmd, ...(rel ? { cwd: rel } : {}) },
    refreshToken,
  );
  return {
    exitCode: typeof res.exitCode === "number" ? res.exitCode : 0,
    stderr: String(res.stderr ?? ""),
    timedOut: Boolean(res.timedOut),
  };
}

/** Runs a single-shot shell script or pre-run hook on an `awb://` workspace (`workspace_exec` RPC; strictly rejects `ssh://`). */
export async function execWorkspaceShell(
  creds: AwbSessionCredentials,
  workdir: string,
  cmd: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ exitCode: number; stdout: string; stderr: string; stderrTail: string; timedOut: boolean; error?: string }> {
  if (parseSshProjectWorkingDir(workdir)) {
    throw new Error("script execution is not supported for SSH projects yet");
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<Record<string, unknown>>(
    creds,
    "workspace_exec",
    { workspace, cmd, ...(rel ? { cwd: rel } : {}), stderr_tail_bytes: 4096 },
    refreshToken,
  );
  const spawnError = res.spawnError ? String(res.spawnError) : undefined;
  return {
    exitCode: typeof res.exitCode === "number" ? res.exitCode : spawnError ? 1 : 0,
    stdout: String(res.stdout ?? ""),
    stderr: String(res.stderr ?? ""),
    stderrTail: String(res.stderrTail ?? res.stderr ?? spawnError ?? ""),
    timedOut: Boolean(res.timedOut),
    error: spawnError ?? (res.error ? String(res.error) : undefined),
  };
}

/** Fetches live background bash output tail (`task_output_get` RPC, default 64 KiB). */
export async function fetchTaskOutput(
  creds: AwbSessionCredentials,
  taskId: string,
  path: string,
  tailBytes = 65536,
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; size: number; truncated: boolean; content: string } | null> {
  const res = await nodeRpc<{
    output?: { path?: string; size?: number; truncated?: boolean; content?: string } | null;
  }>(
    creds,
    "task_output_get",
    { task_id: taskId, path, tail_bytes: tailBytes },
    refreshToken,
  );
  if (!res.output) return null;
  return {
    path: String(res.output.path ?? path),
    size: typeof res.output.size === "number" ? res.output.size : 0,
    truncated: Boolean(res.output.truncated),
    content: String(res.output.content ?? ""),
  };
}

/** Fetches structured workflow progress (`workflow_progress_get` RPC matching `shared/workflow-progress.ts`). */
interface WorkflowProgressRpcResponse {
  progress?:
    | {
        phases?: Array<{ id?: string; title?: string; status?: string }>;
        agents?: Array<{
          id?: string;
          label?: string;
          phaseTitle?: string;
          lastToolName?: string;
          state?: string;
          status?: string;
        }>;
        steps?: Array<{ step?: string; name?: string; status?: string }>;
      }
    | Array<{ step?: string; name?: string; status?: string }>
    | null;
}

export async function fetchWorkflowProgress(
  creds: AwbSessionCredentials,
  sessionId: string,
  taskId: string,
  sdkSessionId?: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ step: string; status: string }>> {
  const res = await nodeRpc<WorkflowProgressRpcResponse>(
    creds,
    "workflow_progress_get",
    {
      session_id: sessionId,
      task_id: taskId,
      ...(sdkSessionId ? { sdk_session_id: sdkSessionId } : {}),
    },
    refreshToken,
  );
  if (!res.progress) return [];
  if (Array.isArray(res.progress)) {
    return res.progress.map((s) => ({
      step: String(s.step ?? s.name ?? ""),
      status: String(s.status ?? "pending"),
    }));
  }
  if (Array.isArray(res.progress.agents) && res.progress.agents.length > 0) {
    return res.progress.agents.map((a) => ({
      step: [a.phaseTitle, a.label, a.lastToolName].filter(Boolean).join(" · ") || String(a.id ?? "agent"),
      status: String(a.state ?? a.status ?? "running"),
    }));
  }
  if (Array.isArray(res.progress.phases) && res.progress.phases.length > 0) {
    return res.progress.phases.map((p) => ({
      step: String(p.title ?? p.id ?? "phase"),
      status: String(p.status ?? "pending"),
    }));
  }
  if (Array.isArray(res.progress.steps)) {
    return res.progress.steps.map((s) => ({
      step: String(s.step ?? s.name ?? ""),
      status: String(s.status ?? "pending"),
    }));
  }
  return [];
}
