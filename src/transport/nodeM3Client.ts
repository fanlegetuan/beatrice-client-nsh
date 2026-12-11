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
