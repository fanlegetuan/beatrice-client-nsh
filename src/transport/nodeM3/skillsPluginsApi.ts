import { assertRequiredAgentEngine } from "../../protocol/capabilityGates";
import { nodeRpc, type RefreshTokenFn } from "../nodeClient";
import type {
  AgentEngine,
  AwbPluginItem,
  AwbSessionCredentials,
  AwbSkillItem,
  SubagentSettings,
  SubscriptionUsageWindow,
} from "../types";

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
