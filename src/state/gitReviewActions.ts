import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { parseSshProjectWorkingDir } from "../protocol/awbProfile";
import type { RefreshTokenFn } from "../transport/nodeClient";
import { execWorkspaceGit, execWorkspaceGitBatch, runModelOneshot } from "../transport/nodeM3Client";
import type { AgentEngine, AwbSessionCredentials, ConnectionMode } from "../transport/types";

const DIFF_VIEW_MODE_KEY = "beatrice.review.diffViewMode";

export type DiffViewMode = "unified" | "split";

export const diffViewMode = signal<DiffViewMode>("unified");
export const diffIgnoreWhitespace = signal(false);
export const diffWordWrap = signal(false);
/** Upstream `ReviewTabBody.tsx:578`: `wordDiff = state.wordDiff ?? false`. */
export const diffWordDiff = signal(false);

void Storage.getItem(DIFF_VIEW_MODE_KEY)
  .then((saved) => {
    if (saved === "split" || saved === "unified") diffViewMode.set(saved);
  })
  .catch((err) => reportSilentError("state.gitReviewActions", err));

export function setDiffViewMode(mode: DiffViewMode): void {
  diffViewMode.set(mode);
  void Storage.setItem(DIFF_VIEW_MODE_KEY, mode).catch((err) => reportSilentError("state.gitReviewActions#2", err));
}

/** Verified Beatrice `stageOps.ts:378-381` argv for single-hunk stage / unstage / discard via `git apply`. */
export function buildGitApplyHunkArgv(action: "stage" | "unstage" | "discard"): string[] {
  const args = ["apply"];
  if (action !== "discard") args.push("--cached");
  if (action === "unstage" || action === "discard") args.push("-R");
  args.push("--unidiff-zero", "--whitespace=nowarn", "-");
  return args;
}

/** Applies a single-hunk unified patch (`git_exec` RPC, strictly gated off on `ssh://`). */
export async function applyReviewHunkAction(
  action: "stage" | "unstage" | "discard",
  patch: string,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; message: string }> {
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git write actions are disabled on ssh:// workspaces" };
  }
  if (!patch.trim()) return { ok: false, message: "Empty hunk patch" };
  if (opts.mode === "real" && opts.creds) {
    const res = await execWorkspaceGit(
      opts.creds,
      opts.workdir,
      buildGitApplyHunkArgv(action),
      opts.refreshToken,
      { stdin: patch, timeoutSec: 120 },
    );
    if (res.exitCode !== 0) {
      return { ok: false, message: res.stderr || `git apply exited ${res.exitCode}` };
    }
  }
  return { ok: true, message: `Hunk ${action} succeeded` };
}

/** Verified Beatrice `stageOps.ts` argv for staging a single file via `git_exec`. */
export function buildGitStageArgv(relPath: string): string[] {
  return ["add", "--", `:(top,literal)${relPath}`];
}

/** Verified Beatrice `stageOps.ts` argv for unstaging a single file via `git_exec`. */
export function buildGitUnstageArgv(relPath: string): string[] {
  return ["restore", "--staged", "--", `:(top,literal)${relPath}`];
}

/** Verified Beatrice `stageOps.ts` argv for discarding a file (clean for untracked, restore for tracked). */
export function buildGitDiscardArgv(relPath: string, untracked: boolean): string[] {
  return untracked
    ? ["clean", "-fdq", "--", `:(literal)${relPath}`]
    : ["restore", "--", `:(top,literal)${relPath}`];
}

/** Verified Beatrice `commitOps.ts` batched `git_exec` commands (`add -A` optional + `commit -F -` + `rev-parse HEAD`). */
export function buildGitCommitCommands(
  message: string,
  includeUnstaged: boolean,
): Array<{ argv: string[]; stdin?: string; timeout_sec: number }> {
  const cmds: Array<{ argv: string[]; stdin?: string; timeout_sec: number }> = [];
  if (includeUnstaged) {
    cmds.push({ argv: ["add", "-A", "--", ":/"], timeout_sec: 120 });
  }
  cmds.push({ argv: ["commit", "-F", "-"], stdin: message, timeout_sec: 120 });
  cmds.push({ argv: ["rev-parse", "HEAD"], timeout_sec: 30 });
  return cmds;
}

/** Verified Beatrice `pushOps.ts` argv for pushing current branch via `git_exec`. */
export function buildGitPushArgv(
  remote: string,
  branch: string,
  hasUpstream: boolean,
  forceLeaseRefAndOid?: { remoteRef: string; expectedOid: string },
): string[] {
  const refspec = `refs/heads/${branch}:refs/heads/${branch}`;
  if (forceLeaseRefAndOid) {
    return [
      "push",
      "--porcelain",
      `--force-with-lease=${forceLeaseRefAndOid.remoteRef}:${forceLeaseRefAndOid.expectedOid}`,
      remote,
      refspec,
    ];
  }
  return hasUpstream
    ? ["push", "--porcelain", remote, refspec]
    : ["push", "--porcelain", "--set-upstream", remote, refspec];
}

export async function stageReviewFileAction(
  relPath: string,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; message: string }> {
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git write actions are disabled on ssh:// workspaces" };
  }
  if (opts.mode === "real" && opts.creds) {
    const res = await execWorkspaceGit(
      opts.creds,
      opts.workdir,
      buildGitStageArgv(relPath),
      opts.refreshToken,
      { timeoutSec: 120 },
    );
    if (res.exitCode !== 0) return { ok: false, message: res.stderr || `git add exited ${res.exitCode}` };
  }
  return { ok: true, message: `Staged ${relPath}` };
}

export async function unstageReviewFileAction(
  relPath: string,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; message: string }> {
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git write actions are disabled on ssh:// workspaces" };
  }
  if (opts.mode === "real" && opts.creds) {
    let res = await execWorkspaceGit(
      opts.creds,
      opts.workdir,
      buildGitUnstageArgv(relPath),
      opts.refreshToken,
      { timeoutSec: 120 },
    );
    if (res.exitCode !== 0) {
      res = await execWorkspaceGit(
        opts.creds,
        opts.workdir,
        ["reset", "-q", "HEAD", "--", `:(top,literal)${relPath}`],
        opts.refreshToken,
        { timeoutSec: 120 },
      );
    }
    if (res.exitCode !== 0) return { ok: false, message: res.stderr || `git unstage exited ${res.exitCode}` };
  }
  return { ok: true, message: `Unstaged ${relPath}` };
}

export async function discardReviewFileAction(
  relPath: string,
  untracked: boolean,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; message: string }> {
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git write actions are disabled on ssh:// workspaces" };
  }
  if (opts.mode === "real" && opts.creds) {
    const res = await execWorkspaceGit(
      opts.creds,
      opts.workdir,
      buildGitDiscardArgv(relPath, untracked),
      opts.refreshToken,
      { timeoutSec: 120 },
    );
    if (res.exitCode !== 0) return { ok: false, message: res.stderr || `git discard exited ${res.exitCode}` };
  }
  return { ok: true, message: `Discarded ${relPath}` };
}

export async function commitReviewChangesAction(
  message: string,
  includeUnstaged: boolean,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; oid?: string; message: string }> {
  const clean = message.trim();
  if (!clean) return { ok: false, message: "Commit message is required" };
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git commit is disabled on ssh:// workspaces" };
  }
  if (opts.mode === "real" && opts.creds) {
    const results = await execWorkspaceGitBatch(
      opts.creds,
      opts.workdir,
      buildGitCommitCommands(clean, includeUnstaged),
      opts.refreshToken,
    );
    const failed = results.find((r) => r.exitCode !== 0);
    if (failed) {
      return { ok: false, message: failed.stderr || `git commit exited ${failed.exitCode}` };
    }
    const oid = results[results.length - 1]?.stdout.trim().slice(0, 8);
    return { ok: true, oid, message: oid ? `Committed ${oid}` : "Committed changes" };
  }
  return { ok: true, oid: "demo8f2c", message: "Committed changes (demo8f2c)" };
}

export async function pushReviewBranchAction(
  branch: string,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; workdir: string; refreshToken?: RefreshTokenFn },
): Promise<{ ok: boolean; message: string }> {
  if (parseSshProjectWorkingDir(opts.workdir)) {
    return { ok: false, message: "Git push is disabled on ssh:// workspaces" };
  }
  const cleanBranch = branch.trim() || "main";
  if (opts.mode === "real" && opts.creds) {
    const res = await execWorkspaceGit(
      opts.creds,
      opts.workdir,
      buildGitPushArgv("origin", cleanBranch, true),
      opts.refreshToken,
      { timeoutSec: 120 },
    );
    if (res.exitCode !== 0) {
      return { ok: false, message: res.stderr || `git push exited ${res.exitCode}` };
    }
    return { ok: true, message: `Pushed origin/${cleanBranch}` };
  }
  return { ok: true, message: `Pushed origin/${cleanBranch} (Demo)` };
}

export async function suggestCommitMessageAction(
  diffSummary: string,
  opts: {
    mode: ConnectionMode;
    creds: AwbSessionCredentials | null;
    engine: AgentEngine;
    model?: string;
    refreshToken?: RefreshTokenFn;
  },
): Promise<string> {
  if (opts.mode === "real" && opts.creds) {
    const prompt = `Write a concise Conventional Commit message (type(scope): summary <= 72 chars, optional short bullet body) for this diff:\n\n${diffSummary.slice(0, 6000)}`;
    const res = await runModelOneshot(
      opts.creds,
      prompt,
      opts.engine,
      { model: opts.model },
      opts.refreshToken,
    );
    return (res.text || "").trim().slice(0, 1000) || "chore: update workspace changes";
  }
  return "feat(review): refine workspace diff & staging controls";
}
