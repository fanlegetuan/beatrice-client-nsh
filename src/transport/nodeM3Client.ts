import {
  assertRequiredAgentEngine,
  isSavepointSupportedForWorkdir,
  isWorktreeSupportedForWorkdir,
} from "../protocol/capabilityGates";
import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import { buildNodeFetchTarget, nodeRpc, type RefreshTokenFn } from "./nodeClient";
import type {
  AgentEngine,
  AwbPluginItem,
  AwbSessionCredentials,
  AwbSkillItem,
  ComposerAttachment,
  SavepointChangedPaths,
  SavepointEntry,
  SubagentSettings,
  SubscriptionUsageWindow,
  WorktreeDetectResult,
} from "./types";

function assertAwbWorkspaceName(rootUri: string, gateFn: (u: string) => { supported: boolean; reason?: string }): string {
  const check = gateFn(rootUri);
  if (!check.supported) {
    throw new Error(check.reason ?? "Unsupported workspace URI");
  }
  return parseAwbWorkdir(rootUri).workspace;
}

// --- Workspace Uploads, Archives & Directory Mutations ---

function joinPosixPath(baseDir: string, relPath: string): string {
  const normalizedBase = baseDir.replace(/\\/g, "/").replace(/\/+$/, "");
  const cleanRel = relPath
    .replace(/\\/g, "/")
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join("/");
  if (!cleanRel) return normalizedBase || "/";
  return normalizedBase ? `${normalizedBase}/${cleanRel}` : `/${cleanRel}`;
}

function joinAwbRelPath(baseRel: string, childRel: string): string {
  const a = baseRel.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const b = childRel.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return [a, b].filter(Boolean).join("/");
}

function bytesToBase64Chunk(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

const SSH_UPLOAD_CHUNK_BYTES = 1_048_576;

export async function uploadWorkspaceFile(
  creds: AwbSessionCredentials,
  workdir: string,
  fileName: string,
  bytes: Uint8Array,
  mimeType = "application/octet-stream",
  refreshToken?: RefreshTokenFn,
): Promise<ComposerAttachment> {
  const cleanName = fileName.replace(/[^a-zA-Z0-9._-\u4e00-\u9fa5]/g, "_");
  const relPath = `uploads/${Date.now()}-${cleanName}`;
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const absPath = joinPosixPath(ssh.dir, relPath);
    if (bytes.byteLength === 0) {
      await nodeRpc(
        creds,
        "ssh_fs_write_chunk",
        { host: ssh.host, path: absPath, offset: 0, data_b64: "", last: true },
        refreshToken,
      );
    } else {
      for (let offset = 0; offset < bytes.byteLength; offset += SSH_UPLOAD_CHUNK_BYTES) {
        const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + SSH_UPLOAD_CHUNK_BYTES));
        const last = offset + slice.byteLength >= bytes.byteLength;
        await nodeRpc(
          creds,
          "ssh_fs_write_chunk",
          {
            host: ssh.host,
            path: absPath,
            offset,
            data_b64: bytesToBase64Chunk(slice),
            last,
          },
          refreshToken,
        );
      }
    }
    return {
      id: `att-${Date.now()}-${cleanName}`,
      name: fileName,
      remotePath: relPath,
      size: bytes.byteLength,
      mimeType,
    };
  }

  const { workspace, rel } = parseAwbWorkdir(workdir);
  const effectiveRel = joinAwbRelPath(rel, relPath);
  const qs = new URLSearchParams({ workspace, path: effectiveRel }).toString();
  const { url, extraHeaders } = buildNodeFetchTarget(creds.nodeUrl, `/fs/upload?${qs}`);
  const bodyCopy = new Uint8Array(bytes.byteLength);
  bodyCopy.set(bytes);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.nodeAccessToken}`,
      "Content-Type": "application/octet-stream",
      ...extraHeaders,
    },
    body: bodyCopy,
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return uploadWorkspaceFile(next, workdir, fileName, bytes, mimeType);
  }
  const text = await res.text();
  const json = text ? (JSON.parse(text) as { error?: string }) : {};
  if (!res.ok || json.error) {
    throw new Error(json.error || `Upload failed HTTP ${res.status}`);
  }
  return {
    id: `att-${Date.now()}-${cleanName}`,
    name: fileName,
    remotePath: effectiveRel,
    size: bytes.byteLength,
    mimeType,
  };
}

export async function createWorkspaceDir(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    await nodeRpc(
      creds,
      "ssh_fs_mkdir",
      { host: ssh.host, path: joinPosixPath(ssh.dir, relPath) },
      refreshToken,
    );
    return;
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  await nodeRpc(creds, "fs_mkdir", { workspace, path: joinAwbRelPath(rel, relPath) }, refreshToken);
}

export async function deleteWorkspacePath(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    await nodeRpc(
      creds,
      "ssh_fs_delete",
      { host: ssh.host, path: joinPosixPath(ssh.dir, relPath) },
      refreshToken,
    );
    return;
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  await nodeRpc(creds, "fs_delete", { workspace, path: joinAwbRelPath(rel, relPath) }, refreshToken);
}

export async function extractWorkspaceArchive(
  creds: AwbSessionCredentials,
  workdir: string,
  archiveRelPath: string,
  destPrefix = "",
  refreshToken?: RefreshTokenFn,
): Promise<{ files_extracted?: number }> {
  const workspace = assertAwbWorkspaceName(workdir, isSavepointSupportedForWorkdir);
  return nodeRpc(
    creds,
    "fs_extract_archive",
    { workspace, path: archiveRelPath, dest_prefix: destPrefix, delete_archive: false },
    refreshToken,
  );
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

// --- Dual-Engine Plugins & Personal Skills (agent is always required) ---

export async function listNodePlugins(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  refreshToken?: RefreshTokenFn,
): Promise<AwbPluginItem[]> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  const raw = await nodeRpc<{ plugins?: Array<Record<string, unknown>> }>(
    creds,
    "plugin_list",
    { agent: checked.engine },
    refreshToken,
  );
  return (raw.plugins ?? []).map((p) => ({
    name: String(p.name ?? ""),
    marketplace: typeof p.marketplace === "string" ? p.marketplace : undefined,
    description: typeof p.description === "string" ? p.description : undefined,
    version: typeof p.version === "string" ? p.version : undefined,
    enabled: p.enabled !== false,
    sourceUrl: typeof p.sourceUrl === "string" ? p.sourceUrl : undefined,
  }));
}

export async function setNodePluginEnabled(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  name: string,
  enabled: boolean,
  marketplace?: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  await nodeRpc(
    creds,
    "plugin_set_enabled",
    { agent: checked.engine, name, enabled, marketplace },
    refreshToken,
  );
}

export async function uninstallNodePlugin(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  name: string,
  marketplace?: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  await nodeRpc(
    creds,
    "plugin_uninstall",
    { agent: checked.engine, name, marketplace },
    refreshToken,
  );
}

export async function listNodeSkills(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  workspace?: string,
  refreshToken?: RefreshTokenFn,
): Promise<AwbSkillItem[]> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  const raw = await nodeRpc<{ skills?: Array<Record<string, unknown>> }>(
    creds,
    "skill_list",
    { agent: checked.engine, workspace },
    refreshToken,
  );
  return (raw.skills ?? []).map((s) => ({
    name: String(s.name ?? ""),
    scope: s.scope === "project" ? "project" : "user",
    path: typeof s.path === "string" && s.path.trim() ? s.path.trim() : undefined,
    description: typeof s.description === "string" ? s.description : undefined,
    enabled: s.enabled !== false,
  }));
}

export async function installNodeSkill(
  creds: AwbSessionCredentials,
  name: string,
  skillMd: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "skill_install", { name, skill_md: skillMd, scope: "user", overwrite: true }, refreshToken);
}

export async function setNodeSkillEnabled(
  creds: AwbSessionCredentials,
  name: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "skill_set_enabled", { name, enabled }, refreshToken);
}

export async function uninstallNodeSkill(
  creds: AwbSessionCredentials,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "skill_uninstall", { name }, refreshToken);
}

export async function testSshHost(
  creds: AwbSessionCredentials,
  hostId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ ok: boolean; latencyMs?: number; message?: string }> {
  return nodeRpc(creds, "ssh_host_test", { id: hostId }, refreshToken);
}

export async function fetchSubscriptionUsageWindows(
  creds: AwbSessionCredentials,
  engine: AgentEngine,
  refreshToken?: RefreshTokenFn,
): Promise<SubscriptionUsageWindow[]> {
  const checked = assertRequiredAgentEngine(engine);
  if (!checked.ok) throw new Error(checked.error);
  const method = checked.engine === "codex" ? "codex_subscription_usage" : "claude_subscription_usage";
  const raw = await nodeRpc<{ windows?: SubscriptionUsageWindow[] }>(creds, method, {}, refreshToken).catch(
    () => ({ windows: [] }),
  );
  return Array.isArray(raw.windows) ? raw.windows : [];
}

export async function fetchSubagentSettings(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<SubagentSettings> {
  return nodeRpc<SubagentSettings>(creds, "subagent_settings_get", {}, refreshToken).catch(() => ({}));
}

export async function saveSubagentSettings(
  creds: AwbSessionCredentials,
  settings: SubagentSettings,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "subagent_settings_set", settings as Record<string, unknown>, refreshToken);
}

/** Sanitizes a user-supplied workspace or archive folder name into a valid AWB workspace slug. */
export function sanitizeWorkspaceName(rawName: string): string {
  const collapsed = rawName
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 64);
  return collapsed || "imported-workspace";
}

/** Allocates a collision-free workspace name against existing workspaces. */
export function allocateUniqueWorkspaceName(
  rawBaseName: string,
  existingNames: ReadonlyArray<string>,
): string {
  const base = sanitizeWorkspaceName(rawBaseName);
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let idx = 2;
  while (taken.has(`${base}-${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${base}-${idx}`;
}

export interface ImportedFilePayload {
  name: string;
  bytes: Uint8Array;
  mimeType?: string;
}

/** Creates an AWB workspace, uploads selected files/archives, and extracts `.zip` archives into its root. */
export async function importFilesIntoNewWorkspace(
  creds: AwbSessionCredentials,
  workspaceName: string,
  files: ReadonlyArray<ImportedFilePayload>,
  createWorkspaceFn: (name: string) => Promise<void>,
  refreshToken?: RefreshTokenFn,
): Promise<{ workspace: string; uploadedCount: number; extractedCount: number }> {
  const safeName = sanitizeWorkspaceName(workspaceName);
  await createWorkspaceFn(safeName);
  const rootUri = `awb://${safeName}`;
  let uploadedCount = 0;
  let extractedCount = 0;
  for (const file of files) {
    const uploaded = await uploadWorkspaceFile(
      creds,
      rootUri,
      file.name,
      file.bytes,
      file.mimeType ?? "application/octet-stream",
      refreshToken,
    );
    uploadedCount += 1;
    if (file.name.toLowerCase().endsWith(".zip")) {
      const res = await extractWorkspaceArchive(creds, rootUri, uploaded.remotePath, "", refreshToken);
      extractedCount += Number(res.files_extracted ?? 0);
    }
  }
  return { workspace: safeName, uploadedCount, extractedCount };
}

/** Uploads sanitized client runtime diagnostics logs to the Execution Node (`client_log_upload` RPC). */
export async function uploadClientLogs(
  creds: AwbSessionCredentials,
  payload: {
    meta: Record<string, string | number>;
    logs: Array<Record<string, string>>;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{ uploadCode: string; records: number; day: string }> {
  return nodeRpc<{ uploadCode: string; records: number; day: string }>(
    creds,
    "client_log_upload",
    payload,
    refreshToken,
  );
}

// --- Wave A: Side Chat one-shot, FS grep/rename/download, Git status/exec, Savepoint delete, Interrupted resume ---

/** Executes an assistive one-shot model query on the Execution Node (`model_oneshot` RPC). */
export async function runModelOneshot(
  creds: AwbSessionCredentials,
  prompt: string,
  agent: AgentEngine,
  opts?: { model?: string; maxTokens?: number; workspace?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ text: string }> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  const res = await nodeRpc<{ text?: string; reply?: string }>(
    creds,
    "model_oneshot",
    {
      prompt,
      agent: checked.engine,
      ...(opts?.model ? { model: opts.model } : {}),
      ...(opts?.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      ...(opts?.workspace ? { workspace: opts.workspace } : {}),
    },
    refreshToken,
  );
  return { text: String(res.text ?? res.reply ?? "").trim() };
}

/** Searches file contents inside an `awb://` workspace via `fs_grep` RPC. */
export async function grepWorkspaceFiles(
  creds: AwbSessionCredentials,
  workdir: string,
  pattern: string,
  opts?: { caseSensitive?: boolean; maxMatches?: number },
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ path: string; line: number; text: string }>> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    throw new Error("SSH 远端工作区暂不支持服务端 fs_grep，请改用终端或 awb:// 工作区");
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const raw = await nodeRpc<{
    matches?: Array<{ path?: string; line?: number; line_number?: number; text?: string; preview?: string }>;
  }>(
    creds,
    "fs_grep",
    {
      workspace,
      path: rel,
      pattern,
      case_sensitive: Boolean(opts?.caseSensitive),
      max_matches: opts?.maxMatches ?? 50,
    },
    refreshToken,
  );
  return (raw.matches ?? [])
    .filter((m) => typeof m.path === "string" && m.path)
    .map((m) => ({
      path: String(m.path),
      line: Number(m.line ?? m.line_number ?? 1),
      text: String(m.text ?? m.preview ?? ""),
    }));
}

/** Renames a file or folder inside an `awb://` or `ssh://` workspace. */
export async function renameWorkspacePath(
  creds: AwbSessionCredentials,
  workdir: string,
  fromRelPath: string,
  toRelPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const joinAbs = (base: string, rel: string) => {
      const cleanRel = rel.replace(/^\/+/, "");
      return base.endsWith("/") ? `${base}${cleanRel}` : `${base}/${cleanRel}`;
    };
    await nodeRpc(
      creds,
      "ssh_fs_rename",
      { host: ssh.host, path: joinAbs(ssh.dir, fromRelPath), to: joinAbs(ssh.dir, toRelPath) },
      refreshToken,
    );
    return;
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const prefix = (p: string) => [rel, p.replace(/^\/+/, "")].filter(Boolean).join("/");
  await nodeRpc(
    creds,
    "fs_rename",
    { workspace, from_path: prefix(fromRelPath), to_path: prefix(toRelPath) },
    refreshToken,
  );
}

/** Downloads a file from an `awb://` workspace (`GET /fs/download`) or `ssh://` workspace (`ssh_fs_read_chunk`). */
export async function downloadWorkspaceFile(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ filename: string; bytes: Uint8Array; contentType: string; content: string; size: number }> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const absPath = joinPosixPath(ssh.dir, relPath);
    const chunks: Uint8Array[] = [];
    let offset = 0;
    const maxBytes = 16 * 1024 * 1024;
    while (offset < maxBytes) {
      const chunkRes = await nodeRpc<{ data_b64?: string; eof?: boolean; size?: number }>(
        creds,
        "ssh_fs_read_chunk",
        { host: ssh.host, path: absPath, offset, length: SSH_UPLOAD_CHUNK_BYTES },
        refreshToken,
      );
      if (!chunkRes?.data_b64) break;
      const bin = atob(chunkRes.data_b64);
      const part = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) part[i] = bin.charCodeAt(i);
      if (part.length === 0) break;
      chunks.push(part);
      offset += part.length;
      if (chunkRes.eof) break;
    }
    const bytes = new Uint8Array(offset);
    let pos = 0;
    for (const part of chunks) {
      bytes.set(part, pos);
      pos += part.length;
    }
    const parts = absPath.split("/");
    return {
      filename: parts[parts.length - 1] || "download.bin",
      bytes,
      contentType: "application/octet-stream",
      content: new TextDecoder().decode(bytes),
      size: bytes.byteLength,
    };
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const fullRel = [rel, relPath.replace(/^\/+/, "")].filter(Boolean).join("/");
  const qs = new URLSearchParams({ workspace, path: fullRel }).toString();
  const { url, extraHeaders } = buildNodeFetchTarget(creds.nodeUrl, `/fs/download?${qs}`);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${creds.nodeAccessToken}`,
      ...extraHeaders,
    },
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return downloadWorkspaceFile(next, workdir, relPath);
  }
  if (!res.ok) {
    throw new Error(`Download failed HTTP ${res.status}`);
  }
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  const bytes = new Uint8Array(await res.arrayBuffer());
  const content = new TextDecoder().decode(bytes);
  const parts = fullRel.split("/");
  return {
    filename: parts[parts.length - 1] || "download.bin",
    bytes,
    contentType,
    content,
    size: bytes.byteLength,
  };
}

/** Queries Git working-tree file status (`git_status` RPC, gated on `awb://`). */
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
export async function fetchInterruptedResumeCandidates(
  creds: AwbSessionCredentials,
  sessionIds: ReadonlyArray<string>,
  refreshToken?: RefreshTokenFn,
): Promise<string[]> {
  if (sessionIds.length === 0) return [];
  const res = await nodeRpc<{ session_ids?: string[] }>(
    creds,
    "session_interrupted_resume_candidates",
    { session_ids: [...sessionIds] },
    refreshToken,
  );
  return Array.isArray(res.session_ids) ? res.session_ids.map(String) : [];
}

// --- Wave D: Memory RPC, Operator Usage, Transcripts, Personal Stat, SSH Update, team_solo ---

export interface MemoryExportRecord {
  scope: string;
  filename: string;
  title: string;
  body: string;
  updatedAt: string;
}

export async function exportServerMemory(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<MemoryExportRecord[]> {
  const res = await nodeRpc<{
    partitions?: Array<{
      scope?: string;
      records?: Array<{
        filename?: string;
        frontmatter?: { title?: string; updatedAt?: string };
        body?: string;
      }>;
    }>;
  }>(creds, "memory", { op: "export" }, refreshToken);
  const out: MemoryExportRecord[] = [];
  for (const part of res.partitions ?? []) {
    const scope = String(part.scope ?? "global");
    for (const rec of part.records ?? []) {
      const filename = String(rec.filename ?? "note.md");
      out.push({
        scope,
        filename,
        title: String(rec.frontmatter?.title ?? filename.replace(/\.md$/i, "")),
        body: String(rec.body ?? ""),
        updatedAt: String(rec.frontmatter?.updatedAt ?? ""),
      });
    }
  }
  return out;
}

export async function importServerMemoryEntry(
  creds: AwbSessionCredentials,
  scope: string,
  filename: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(
    creds,
    "memory",
    { op: "import", partitions: [{ scope, files: [{ filename, content }] }] },
    refreshToken,
  );
}

export async function resetServerMemory(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<{ removedCount: number }> {
  const res = await nodeRpc<{ removedCount?: number }>(
    creds,
    "memory",
    { op: "reset" },
    refreshToken,
  );
  return { removedCount: Number(res.removedCount ?? 0) };
}

export interface OperatorUsageRecord {
  id: string;
  date: string;
  engine: AgentEngine;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export async function fetchOperatorUsage(
  creds: AwbSessionCredentials,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<OperatorUsageRecord[]> {
  const res = await nodeRpc<{
    records?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
  }>(creds, "operator_usage", { days }, refreshToken);
  const list = Array.isArray(res.records) ? res.records : Array.isArray(res.items) ? res.items : [];
  return list.map((r, idx) => ({
    id: String(r.id ?? `ou-${idx}`),
    date: String(r.date ?? r.day ?? ""),
    engine: r.engine === "codex" || r.agent === "codex" ? "codex" : "claude-code",
    model: String(r.model ?? "unknown"),
    inputTokens: Number(r.input_tokens ?? r.inputTokens ?? 0),
    outputTokens: Number(r.output_tokens ?? r.outputTokens ?? 0),
    costUsd: Number(r.cost_usd ?? r.costUsd ?? 0),
  }));
}

export async function listServerTranscripts(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ agent: AgentEngine; path: string; size: number }>> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  const res = await nodeRpc<{ files?: Array<Record<string, unknown> | string> }>(
    creds,
    "transcript_list",
    { agent: checked.engine },
    refreshToken,
  );
  return (res.files ?? []).map((item) => {
    if (typeof item === "string") {
      return { agent: checked.engine, path: item, size: 0 };
    }
    return {
      agent: checked.engine,
      path: String(item.path ?? item.name ?? ""),
      size: Number(item.size ?? 0),
    };
  });
}

export async function readServerTranscript(
  creds: AwbSessionCredentials,
  agent: AgentEngine,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const checked = assertRequiredAgentEngine(agent);
  if (!checked.ok) throw new Error(checked.error);
  const res = await nodeRpc<{ transcript?: unknown }>(
    creds,
    "transcript_read",
    { agent: checked.engine, path },
    refreshToken,
  );
  if (typeof res.transcript === "string") return res.transcript;
  return JSON.stringify(res.transcript ?? {}, null, 2);
}

export async function fetchPersonalStorageStat(
  creds: AwbSessionCredentials,
  path = "",
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; type: string; size: number; mtime: string }> {
  const res = await nodeRpc<{ type?: string; size?: number; mtime?: string | number }>(
    creds,
    "personal_stat",
    { path },
    refreshToken,
  );
  return {
    path: path || "~",
    type: String(res.type ?? "dir"),
    size: Number(res.size ?? 0),
    mtime: String(res.mtime ?? ""),
  };
}

export async function updateNodeSshHost(
  creds: AwbSessionCredentials,
  payload: {
    id: string;
    new_id?: string;
    host: string;
    port: number;
    user: string;
    auth: "key" | "password";
    secret?: string;
  },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "ssh_host_update", payload, refreshToken);
}

export async function attachNodeTeamSolo(
  creds: AwbSessionCredentials,
  sessionId: string,
  token: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "team_solo_attach", { session_id: sessionId, token }, refreshToken);
}

export async function detachNodeTeamSolo(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "team_solo_detach", { session_id: sessionId }, refreshToken);
}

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

export interface WorkspaceTreeItem {
  type: "dir" | "file";
  name: string;
  relPath: string;
}

/** Walks workspace file tree via `fs_tree` (`awb://`) or `ssh_fs_tree` (`ssh://`). */
export async function fetchWorkspaceTree(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath = "",
  cap = 400,
  refreshToken?: RefreshTokenFn,
): Promise<{ items: WorkspaceTreeItem[]; truncated: boolean }> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const cleanRel = relPath.replace(/^\/+|\/+$/g, "");
    const targetPath = cleanRel ? `${ssh.dir.replace(/\/+$/, "")}/${cleanRel}` : ssh.dir;
    const res = await nodeRpc<{
      items?: Array<{ type?: string; name?: string; relPath?: string }>;
      truncated?: boolean;
    }>(
      creds,
      "ssh_fs_tree",
      { host: ssh.host, path: targetPath, cap },
      refreshToken,
    );
    return {
      items: (res.items ?? []).map((it) => ({
        type: it.type === "dir" || it.type === "directory" ? "dir" : "file",
        name: String(it.name ?? ""),
        relPath: String(it.relPath ?? it.name ?? ""),
      })),
      truncated: Boolean(res.truncated),
    };
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const cleanRel = relPath.replace(/^\/+|\/+$/g, "");
  const scopedPath = [rel, cleanRel].filter(Boolean).join("/");
  const res = await nodeRpc<{
    items?: Array<{ type?: string; name?: string; relPath?: string }>;
    truncated?: boolean;
  }>(
    creds,
    "fs_tree",
    { workspace, path: scopedPath, cap, max_depth: 12, max_bytes: 16711680 },
    refreshToken,
  );
  return {
    items: (res.items ?? []).map((it) => ({
      type: it.type === "dir" || it.type === "directory" ? "dir" : "file",
      name: String(it.name ?? ""),
      relPath: String(it.relPath ?? it.name ?? ""),
    })),
    truncated: Boolean(res.truncated),
  };
}

/** Fetches remote entry stat (`ssh_fs_stat` for `ssh://`; `fs_list` parent lookup for `awb://`). */
export async function fetchWorkspaceStat(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ type: "dir" | "file"; size: number; mtime: number } | null> {
  const ssh = parseSshProjectWorkingDir(workdir);
  const cleanRel = relPath.replace(/^\/+|\/+$/g, "");
  if (ssh) {
    const absPath = cleanRel ? `${ssh.dir.replace(/\/+$/, "")}/${cleanRel}` : ssh.dir;
    const res = await nodeRpc<{ type?: string; size?: number; mtime?: number }>(
      creds,
      "ssh_fs_stat",
      { host: ssh.host, path: absPath },
      refreshToken,
    );
    return {
      type: res.type === "dir" || res.type === "directory" ? "dir" : "file",
      size: typeof res.size === "number" ? res.size : 0,
      mtime: typeof res.mtime === "number" ? res.mtime : 0,
    };
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const parts = cleanRel.split("/").filter(Boolean);
  const targetName = parts.pop() ?? "";
  const parentRel = [rel, parts.join("/")].filter(Boolean).join("/");
  const res = await nodeRpc<{ entries?: Array<{ name?: string; type?: string; size?: number; mtime?: number }> }>(
    creds,
    "fs_list",
    { workspace, path: parentRel },
    refreshToken,
  );
  const hit = (res.entries ?? []).find((e) => e.name === targetName);
  if (!hit) return null;
  return {
    type: hit.type === "dir" || hit.type === "directory" ? "dir" : "file",
    size: typeof hit.size === "number" ? hit.size : 0,
    mtime: typeof hit.mtime === "number" ? hit.mtime : 0,
  };
}

