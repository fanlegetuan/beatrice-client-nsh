import { platform } from "nsh";
import { Protocol } from "beatrice-native";
import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import type {
  AgentCapabilitiesSummary,
  AgentEngine,
  AwbSessionCredentials,
  PermissionMode,
  QuotaStatusInfo,
  ReviewEvidenceResult,
  ServerModelInfo,
  SoloWorkspaceItem,
  SshHostItem,
  WorkspaceFsEntry,
} from "./types";
import {
  openBeatriceSocket,
  UnauthorizedNodeSocketError,
  type BeatriceSocketHandle,
} from "./wsAdapter";

export function buildNodeFetchTarget(
  nodeUrl: string,
  path: string,
): { url: string; extraHeaders: Record<string, string> } {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (platform.os === "web") {
    return {
      url: `/_node${cleanPath}`,
      extraHeaders: { "X-Target-Node": nodeUrl },
    };
  }
  return {
    url: `${nodeUrl.replace(/\/+$/, "")}${cleanPath}`,
    extraHeaders: {},
  };
}

export async function nodeRpc<T = unknown>(
  creds: AwbSessionCredentials,
  method: string,
  params: Record<string, unknown> = {},
  refreshToken?: () => Promise<AwbSessionCredentials>,
): Promise<T> {
  const { url, extraHeaders } = buildNodeFetchTarget(creds.nodeUrl, "/rpc");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${creds.nodeAccessToken}`,
      ...extraHeaders,
    },
    body: JSON.stringify({ method, params }),
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return nodeRpc<T>(next, method, params);
  }
  const text = await res.text();
  const json = text ? (JSON.parse(text) as { result?: T; error?: string; code?: string }) : {};
  if (!res.ok || json.error) {
    const err = new Error(json.error || `Node RPC HTTP ${res.status}`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = json.code;
    err.status = res.status;
    throw err;
  }
  return (json.result ?? json) as T;
}

export type RefreshTokenFn = () => Promise<AwbSessionCredentials>;

export async function fetchWhoami(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<{ operator_id: string; name: string; display_name: string; personal_root: string }> {
  return nodeRpc(creds, "whoami", {}, refreshToken);
}

function normalizeServerModel(raw: unknown, engine: AgentEngine, defaultId?: string): ServerModelInfo | null {
  if (typeof raw === "string" && raw.trim()) {
    const id = raw.trim();
    return { id, label: id, engine, isDefault: id === defaultId };
  }
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = String(obj.id ?? obj.model ?? obj.value ?? "").trim();
  if (!id) return null;
  const label = String(obj.displayName ?? obj.display_name ?? obj.label ?? obj.name ?? id).trim();
  const rawEfforts = Array.isArray(obj.effortLevels)
    ? obj.effortLevels
    : Array.isArray(obj.efforts)
      ? obj.efforts
      : null;
  const rawCtx = Number(obj.contextWindow ?? obj.context_window);
  const defaultEffortRaw = obj.defaultEffort ?? obj.default_effort;
  return {
    id,
    label,
    engine,
    isDefault: Boolean(obj.isDefault ?? obj.is_default ?? id === defaultId),
    supportsFastMode: Boolean(obj.supportsFastMode ?? obj.supports_fast_mode ?? obj.has_fast_mode),
    effortLevels: rawEfforts ? rawEfforts.map((v) => String(v)) : undefined,
    defaultEffort:
      typeof defaultEffortRaw === "string" && defaultEffortRaw.trim()
        ? defaultEffortRaw.trim()
        : undefined,
    description: typeof obj.description === "string" ? obj.description : undefined,
    contextWindow: Number.isFinite(rawCtx) && rawCtx > 0 ? rawCtx : undefined,
    icon: typeof obj.icon === "string" && obj.icon.trim() ? obj.icon.trim() : undefined,
    providerId:
      typeof obj.providerId === "string"
        ? obj.providerId
        : typeof obj.provider_id === "string"
          ? obj.provider_id
          : undefined,
    providerName:
      typeof obj.providerName === "string"
        ? obj.providerName
        : typeof obj.provider_name === "string"
          ? obj.provider_name
          : undefined,
  };
}

export async function fetchAgentCapabilities(
  creds: AwbSessionCredentials,
  engine: AgentEngine,
  refreshToken?: RefreshTokenFn,
): Promise<AgentCapabilitiesSummary> {
  const wire = await nodeRpc<Record<string, unknown>>(
    creds,
    "agent_capabilities",
    { agent: engine },
    refreshToken,
  );
  const defaultModel = String(
    wire.defaultModel ?? wire.default_model ?? (engine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6"),
  );
  const rawModels = Array.isArray(wire.availableModels)
    ? wire.availableModels
    : Array.isArray(wire.models)
      ? wire.models
      : [];
  const availableModels = rawModels
    .map((m) => normalizeServerModel(m, engine, defaultModel))
    .filter((m): m is ServerModelInfo => Boolean(m));

  const extractWireId = (item: unknown): string => {
    if (typeof item === "string") return item.trim();
    if (item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") {
      return ((item as { id: string }).id).trim();
    }
    return "";
  };

  const VALID_PERM_MODES = new Set<PermissionMode>([
    "default",
    "acceptEdits",
    "plan",
    "auto",
    "bypassPermissions",
  ]);
  const rawPerms = Array.isArray(wire.permissionModes)
    ? wire.permissionModes
    : Array.isArray(wire.permission_modes)
      ? wire.permission_modes
      : ["default", "acceptEdits", "plan"];

  const permissionModes: PermissionMode[] = [];
  for (const item of rawPerms) {
    const rawId = extractWireId(item);
    const normalized = rawId === "ask" ? "default" : rawId;
    if (VALID_PERM_MODES.has(normalized as PermissionMode) && !permissionModes.includes(normalized as PermissionMode)) {
      permissionModes.push(normalized as PermissionMode);
    }
  }

  const rawEfforts = Array.isArray(wire.effortLevels)
    ? wire.effortLevels
    : Array.isArray(wire.effort_levels)
      ? wire.effort_levels
      : [];
  const effortLevels: string[] = [];
  for (const item of rawEfforts) {
    const id = extractWireId(item);
    if (id && !effortLevels.includes(id)) effortLevels.push(id);
  }

  return {
    engine,
    availableModels,
    defaultModel,
    permissionModes: permissionModes.length ? permissionModes : ["default", "acceptEdits", "plan"],
    hasFastMode: Boolean(wire.hasFastMode ?? wire.has_fast_mode),
    effortLevels,
    authMode:
      typeof wire.authMode === "string"
        ? wire.authMode
        : typeof wire.auth_mode === "string"
          ? wire.auth_mode
          : undefined,
    error: typeof wire.error === "string" ? wire.error : null,
  };
}

export async function fetchModelList(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<{ models: ServerModelInfo[]; defaultModel: string }> {
  const wire = await nodeRpc<Record<string, unknown>>(creds, "model_list", {}, refreshToken);
  const defaultModel = String(wire.default_model ?? wire.defaultModel ?? "");
  const list = Array.isArray(wire.models) ? wire.models : [];
  const models: ServerModelInfo[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawEngine = String(obj.engine ?? obj.vendor ?? "claude-code");
    const engine: AgentEngine = rawEngine === "codex" ? "codex" : "claude-code";
    const parsed = normalizeServerModel(obj, engine, defaultModel);
    if (parsed) models.push(parsed);
  }
  return { models, defaultModel };
}

export async function fetchQuotaStatus(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<QuotaStatusInfo> {
  const wire = await nodeRpc<Record<string, unknown>>(creds, "quota_status", {}, refreshToken);
  return {
    limit: typeof wire.limit === "number" ? wire.limit : null,
    used: typeof wire.used === "number" ? wire.used : 0,
    resetsAt: typeof wire.resetsAt === "number" ? wire.resetsAt : null,
    exceeded: Boolean(wire.exceeded),
  };
}

export async function listNodeWorkspaces(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<SoloWorkspaceItem[]> {
  const res = await nodeRpc<{ workspaces?: Array<{ id?: string; name?: string; path?: string }> }>(
    creds,
    "workspace_list",
    {},
    refreshToken,
  );
  const now = Date.now();
  return (res.workspaces ?? [])
    .filter((w) => typeof w.name === "string" && w.name.trim().length > 0)
    .map((w) => ({
      id: w.name!.trim(),
      name: w.name!.trim(),
      kind: "awb" as const,
      rootUri: `awb://${w.name!.trim()}`,
      updatedAt: now,
    }));
}

export async function createNodeWorkspace(
  creds: AwbSessionCredentials,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<SoloWorkspaceItem> {
  const res = await nodeRpc<{ id?: string; name?: string }>(
    creds,
    "workspace_create",
    { name: name.trim() },
    refreshToken,
  );
  const cleanName = String(res.name ?? name).trim();
  return {
    id: cleanName,
    name: cleanName,
    kind: "awb",
    rootUri: `awb://${cleanName}`,
    updatedAt: Date.now(),
  };
}

export async function getNodeWorkspace(
  creds: AwbSessionCredentials,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; name: string; path: string }> {
  return nodeRpc(creds, "workspace_get", { name }, refreshToken);
}

export async function deleteNodeWorkspace(
  creds: AwbSessionCredentials,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ deleted: boolean }> {
  return nodeRpc(creds, "workspace_delete", { name, confirm_name: name }, refreshToken);
}

function wireEngineName(engine: AgentEngine): "claude" | "codex" {
  return engine === "codex" ? "codex" : "claude";
}

export async function createNodeSession(
  creds: AwbSessionCredentials,
  params: { workspace: string; title: string; engine: AgentEngine },
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string }> {
  return nodeRpc(
    creds,
    "session_create",
    { workspace: params.workspace, title: params.title, engine: wireEngineName(params.engine) },
    refreshToken,
  );
}

export async function getNodeSession(
  creds: AwbSessionCredentials,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ id: string; workspace_name: string; engine: string; resume_id: string | null }> {
  return nodeRpc(creds, "session_get", { session_id: sessionId }, refreshToken);
}

export async function setNodeSessionResume(
  creds: AwbSessionCredentials,
  sessionId: string,
  resumeId: string | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "session_set_resume", { session_id: sessionId, resume_id: resumeId }, refreshToken);
}

export async function setNodeSessionEngine(
  creds: AwbSessionCredentials,
  sessionId: string,
  engine: AgentEngine,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(
    creds,
    "session_set_engine",
    { session_id: sessionId, engine: wireEngineName(engine) },
    refreshToken,
  );
}

export async function listSshHosts(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<SshHostItem[]> {
  const res = await nodeRpc<{ hosts?: SshHostItem[] }>(creds, "ssh_host_list", {}, refreshToken);
  return res.hosts ?? [];
}

export async function addSshHost(
  creds: AwbSessionCredentials,
  host: { id: string; host: string; port: number; user: string; auth: "key" | "password"; secret: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "ssh_host_add", host, refreshToken);
}

export async function removeSshHost(
  creds: AwbSessionCredentials,
  id: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "ssh_host_remove", { id }, refreshToken);
}

export async function testSshHost(
  creds: AwbSessionCredentials,
  id: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(creds, "ssh_host_test", { id }, refreshToken);
}

export async function setSshTarget(
  creds: AwbSessionCredentials,
  params: { sessionId: string; host: string; cwd: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  await nodeRpc(
    creds,
    "ssh_target_set",
    { session_id: params.sessionId, host: params.host, cwd: params.cwd },
    refreshToken,
  );
}

function normalizeJoin(base: string, rel: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  if (!cleanRel) return base;
  return base.endsWith("/") ? `${base}${cleanRel}` : `${base}/${cleanRel}`;
}

export async function listWorkspaceDir(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath = "",
  refreshToken?: RefreshTokenFn,
): Promise<WorkspaceFsEntry[]> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const targetPath = normalizeJoin(ssh.dir, relPath);
    const res = await nodeRpc<{ entries?: Array<Record<string, unknown>> }>(
      creds,
      "ssh_fs_list",
      { host: ssh.host, path: targetPath },
      refreshToken,
    );
    return (res.entries ?? []).map((e) => {
      const name = String(e.name ?? "");
      return {
        name,
        path: relPath ? `${relPath.replace(/\/+$/, "")}/${name}` : name,
        type: e.type === "dir" ? "dir" : e.type === "symlink" ? "symlink" : "file",
        size: Number(e.size ?? 0),
        mtime: e.mtime as string | number | undefined,
      };
    });
  }

  const { workspace, rel } = parseAwbWorkdir(workdir);
  const effectiveRel = [rel, relPath].filter(Boolean).join("/");
  const res = await nodeRpc<{ entries?: Array<Record<string, unknown>> }>(
    creds,
    "fs_list",
    { workspace, path: effectiveRel },
    refreshToken,
  );
  return (res.entries ?? []).map((e) => {
    const name = String(e.name ?? "");
    return {
      name,
      path: relPath ? `${relPath.replace(/\/+$/, "")}/${name}` : name,
      type: e.type === "dir" ? "dir" : e.type === "symlink" ? "symlink" : "file",
      size: Number(e.size ?? 0),
      mtime: e.mtime as string | number | undefined,
    };
  });
}

export async function readWorkspaceFile(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; content: string; size: number }> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    const targetPath = normalizeJoin(ssh.dir, relPath);
    const res = await nodeRpc<{ content?: string; size?: number }>(
      creds,
      "ssh_fs_read",
      { host: ssh.host, path: targetPath, editor_target: true },
      refreshToken,
    );
    return {
      path: relPath,
      content: String(res.content ?? ""),
      size: Number(res.size ?? 0),
    };
  }

  const { workspace, rel } = parseAwbWorkdir(workdir);
  const effectiveRel = [rel, relPath].filter(Boolean).join("/");
  const res = await nodeRpc<{ path?: string; content?: string; size?: number }>(
    creds,
    "fs_read",
    { workspace, path: effectiveRel },
    refreshToken,
  );
  return {
    path: String(res.path ?? relPath),
    content: String(res.content ?? ""),
    size: Number(res.size ?? 0),
  };
}

export async function writeWorkspaceFile(
  creds: AwbSessionCredentials,
  workdir: string,
  relPath: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    await nodeRpc(
      creds,
      "ssh_fs_write",
      { host: ssh.host, path: normalizeJoin(ssh.dir, relPath), content },
      refreshToken,
    );
    return;
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  await nodeRpc(
    creds,
    "fs_write",
    { workspace, path: [rel, relPath].filter(Boolean).join("/"), content },
    refreshToken,
  );
}

export async function fetchReviewEvidence(
  creds: AwbSessionCredentials,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<ReviewEvidenceResult> {
  const ssh = parseSshProjectWorkingDir(workdir);
  if (ssh) {
    return {
      isGitRepo: false,
      dirty: false,
      branch: "",
      stagedFiles: [],
      unstagedFiles: [],
      untrackedFiles: [],
      stagedDiff: "",
      unstagedDiff: "",
      disabledReason: "SSH remote projects inspect diffs via ssh_fs_read or beatrice_ssh.",
    };
  }
  const { workspace, rel } = parseAwbWorkdir(workdir);
  const wire = await nodeRpc<Record<string, unknown>>(
    creds,
    "review_evidence",
    { workspace, ...(rel ? { cwd: rel } : {}) },
    refreshToken,
  );
  const diffs = (wire.diffs && typeof wire.diffs === "object" ? wire.diffs : {}) as Record<
    string,
    unknown
  >;
  return {
    isGitRepo: Boolean(wire.is_git_repo ?? true),
    dirty: Boolean(wire.dirty),
    branch: String(wire.branch_name ?? wire.branch ?? ""),
    stagedFiles: Array.isArray(wire.staged_files) ? wire.staged_files.map(String) : [],
    unstagedFiles: Array.isArray(wire.unstaged_files) ? wire.unstaged_files.map(String) : [],
    untrackedFiles: Array.isArray(wire.untracked_files) ? wire.untracked_files.map(String) : [],
    stagedDiff: String(diffs.staged ?? ""),
    unstagedDiff: String(diffs.unstaged ?? ""),
    disabledReason: typeof wire.disabled_reason === "string" ? wire.disabled_reason : null,
  };
}

export async function openNodeTermSession(
  creds: AwbSessionCredentials,
  opts: {
    workdir: string;
    cols: number;
    rows: number;
    onData: (chunk: string) => void;
    onReady?: (pid: number) => void;
    onExit?: (code: number, reason?: string) => void;
    onError?: (err: Error) => void;
  },
  refreshToken?: RefreshTokenFn,
): Promise<{
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  close(): Promise<void>;
}> {
  const ssh = parseSshProjectWorkingDir(opts.workdir);
  let path: string;
  if (ssh) {
    const qs = new URLSearchParams({
      host: ssh.host,
      cwd: ssh.dir,
      cols: String(Math.max(1, opts.cols)),
      rows: String(Math.max(1, opts.rows)),
    });
    path = `/ssh-term?${qs.toString()}`;
  } else {
    const { workspace } = parseAwbWorkdir(opts.workdir);
    const qs = new URLSearchParams({
      workspace,
      cols: String(Math.max(1, opts.cols)),
      rows: String(Math.max(1, opts.rows)),
    });
    path = `/term?${qs.toString()}`;
  }

  const connectWith = async (active: AwbSessionCredentials): Promise<BeatriceSocketHandle> => {
    return openBeatriceSocket({
      nodeUrl: active.nodeUrl,
      path,
      token: active.nodeAccessToken,
      onText: (chunk) => {
        const parsed = Protocol.parseTermControlFrame(chunk);
        if (parsed) {
          const frame = JSON.parse(parsed) as
            | { kind: "ready"; pid: number }
            | { kind: "exit"; code: number; reason?: string | null }
            | { kind: "error"; code: string; message: string };
          if (frame.kind === "ready") opts.onReady?.(frame.pid);
          else if (frame.kind === "exit") opts.onExit?.(frame.code, frame.reason ?? undefined);
          else opts.onError?.(new Error(`${frame.code}: ${frame.message}`));
          return;
        }
        opts.onData(chunk);
      },
      onClose: (code, reason) => opts.onExit?.(code, reason),
      onError: opts.onError,
    });
  };

  let socket: BeatriceSocketHandle;
  try {
    socket = await connectWith(creds);
  } catch (err) {
    if (err instanceof UnauthorizedNodeSocketError && refreshToken) {
      const next = await refreshToken();
      socket = await connectWith(next);
    } else {
      throw err;
    }
  }

  return {
    write: (data) => socket.sendText(data),
    resize: (cols, rows) => socket.sendText(Protocol.buildTermResizeFrame(cols, rows)),
    close: () => socket.close(),
  };
}
