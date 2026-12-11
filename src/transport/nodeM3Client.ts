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
    const decoder = new TextDecoder();
    const content = decoder.decode(bytes);
    await nodeRpc(
      creds,
      "ssh_fs_write",
      { host: ssh.host, cwd: ssh.dir, path: relPath, content },
      refreshToken,
    );
    return {
      id: `att-${Date.now()}-${cleanName}`,
      name: fileName,
      remotePath: relPath,
      size: bytes.byteLength,
      mimeType,
    };
  }

  const { workspace } = parseAwbWorkdir(workdir);
  const qs = new URLSearchParams({ workspace, path: relPath }).toString();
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
    remotePath: relPath,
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
    await nodeRpc(creds, "ssh_fs_mkdir", { host: ssh.host, cwd: ssh.dir, path: relPath }, refreshToken);
    return;
  }
  const { workspace } = parseAwbWorkdir(workdir);
  await nodeRpc(creds, "fs_mkdir", { workspace, path: relPath }, refreshToken);
}

export async function deleteWorkspacePath(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    await nodeRpc(creds, "ssh_fs_delete", { host: ssh.host, cwd: ssh.dir, path: relPath }, refreshToken);
    return;
  }
  const { workspace } = parseAwbWorkdir(workdir);
  await nodeRpc(creds, "fs_delete", { workspace, path: relPath }, refreshToken);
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

/** Downloads a file from an `awb://` workspace via `GET /fs/download?workspace=...&path=...`. */
export async function downloadWorkspaceFile(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ filename: string; content: string; size: number }> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    throw new Error("SSH 远端文件下载请通过文件预览或终端传输");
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
  const content = await res.text();
  const parts = fullRel.split("/");
  return {
    filename: parts[parts.length - 1] || "download.txt",
    content,
    size: content.length,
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
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const workspace = assertAwbWorkspaceName(workdir, isWorktreeSupportedForWorkdir);
  const { rel } = parseAwbWorkdir(workdir);
  const res = await nodeRpc<{ exitCode?: number; stdoutBase64?: string; stderr?: string }>(
    creds,
    "git_exec",
    { workspace, ...(rel ? { cwd: rel } : {}), argv: [...argv] },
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
