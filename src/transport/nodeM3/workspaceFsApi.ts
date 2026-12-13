import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import { isSavepointSupportedForWorkdir } from "../../protocol/capabilityGates";
import { bytesToBase64 } from "../../utils/base64";
import { buildNodeFetchTarget, nodeRpc, type RefreshTokenFn } from "../nodeClient";
import type { AwbSessionCredentials, ComposerAttachment } from "../types";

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
            data_b64: bytesToBase64(slice),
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

export interface SshBrowseEntry {
  name: string;
  kind: "dir" | "symlink";
  childPath: string;
}

/**
 * Lists directory children on a Server-managed SSH host (`ssh_fs_list`), returning the expanded
 * `resolvedPath` (e.g. `~` -> `/home/user`) and directory/symlink entries for `AddRemoteProjectDialog`.
 */
export async function browseSshRemoteDir(
  creds: AwbSessionCredentials,
  host: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ resolvedPath: string; entries: SshBrowseEntry[] }> {
  const res = await nodeRpc<{
    path?: string;
    entries?: Array<{ name?: string; type?: string }>;
  }>(creds, "ssh_fs_list", { host, path }, refreshToken);
  const resolvedPath =
    typeof res.path === "string" && res.path.trim() ? res.path.trim() : path.trim() || "/";
  const base = resolvedPath.replace(/\/+$/, "");
  const entries: SshBrowseEntry[] = [];
  for (const row of res.entries ?? []) {
    const name = String(row?.name ?? "").trim();
    if (!name || name === "." || name === "..") continue;
    const isLink = row?.type === "link" || row?.type === "symlink";
    const isDir = row?.type === "dir" || row?.type === "directory";
    if (!isDir && !isLink) continue;
    entries.push({
      name,
      kind: isLink ? "symlink" : "dir",
      childPath: base === "" ? `/${name}` : `${base}/${name}`,
    });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  return { resolvedPath, entries };
}

/** Stats an arbitrary path on a Server-managed SSH host (`ssh_fs_stat`), classifying ENOENT as `missing`. */
export async function statSshRemotePath(
  creds: AwbSessionCredentials,
  host: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ kind: "dir" | "file" | "missing"; resolvedPath: string }> {
  try {
    const res = await nodeRpc<{ type?: string; path?: string }>(
      creds,
      "ssh_fs_stat",
      { host, path },
      refreshToken,
    );
    const resolvedPath =
      typeof res.path === "string" && res.path.trim() ? res.path.trim() : path.trim();
    return {
      kind: res.type === "dir" || res.type === "directory" ? "dir" : "file",
      resolvedPath,
    };
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
    if (
      msg.includes("enoent") ||
      msg.includes("no such file") ||
      msg.includes("not found") ||
      msg.includes("does not exist")
    ) {
      return { kind: "missing", resolvedPath: path.trim() };
    }
    throw err;
  }
}

/** Creates a remote directory (`mkdir -p`) on a Server-managed SSH host (`ssh_fs_mkdir`). */
export async function mkdirSshRemotePath(
  creds: AwbSessionCredentials,
  host: string,
  path: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ resolvedPath: string }> {
  const res = await nodeRpc<{ path?: string }>(creds, "ssh_fs_mkdir", { host, path }, refreshToken);
  return {
    resolvedPath: typeof res?.path === "string" && res.path.trim() ? res.path.trim() : path.trim(),
  };
}
