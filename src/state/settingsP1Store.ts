import { Storage, signal } from "nsh";
import type { RefreshTokenFn } from "../transport/nodeClient";
import { runModelOneshot } from "../transport/nodeM3Client";
import { patchTeamMeSettings } from "../transport/teamP1Client";
import { reportSilentError } from "./diagnosticsStore";
import { scopedStorageKey } from "./persistence";
import type { AgentEngine, AwbSessionCredentials, ConnectionMode } from "../transport/types";

const CUSTOM_MCP_SUFFIX = "customMcpServers.v1";
const BUILTIN_TOOLS_SUFFIX = "builtinTools.v1";
const SHORTCUT_OVERRIDES_SUFFIX = "appShortcuts.v1";
const HELP_THREAD_SUFFIX = "helpThread.v1";

// ---------------------------------------------------------------------------
// 14.1 Personal Custom MCP Servers (local per account + Claude/Codex wire builders)
// ---------------------------------------------------------------------------

export interface CustomMcpServerConfig {
  id: string;
  name: string;
  transport: "http" | "sse" | "stdio";
  url?: string;
  headers?: Record<string, string>;
  bearerToken?: string;
  command?: string;
  args?: string[];
  enabled: boolean;
}

const FORBIDDEN_MCP_IDS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "beatrice_orca",
  "beatrice_ssh",
  "beatrice_docs",
  "beatrice_browser",
  "beatrice_computer",
  "beatrice_team",
]);

export function sanitizeCustomMcpId(rawName: string): string {
  const slug = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  const candidate = slug.startsWith("custom_") ? slug : `custom_${slug || "server"}`;
  if (FORBIDDEN_MCP_IDS.has(candidate)) return `custom_${Date.now().toString(36)}`;
  return candidate.slice(0, 40);
}

/** Builds Claude `/cc-mgr` `query/start` `mcpServers` map from enabled Personal Custom MCP servers. */
export function buildClaudeCustomMcpWire(
  servers: readonly CustomMcpServerConfig[],
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const s of servers) {
    if (!s.enabled) continue;
    if (s.transport === "http" || s.transport === "sse") {
      if (!s.url?.trim()) continue;
      const headers: Record<string, string> = { ...(s.headers ?? {}) };
      if (s.bearerToken?.trim() && !Object.keys(headers).some((k) => k.toLowerCase() === "authorization")) {
        headers.Authorization = `Bearer ${s.bearerToken.trim()}`;
      }
      out[s.id] = {
        type: s.transport,
        url: s.url.trim(),
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      };
    } else if (s.transport === "stdio" && s.command?.trim()) {
      out[s.id] = {
        type: "stdio",
        command: s.command.trim(),
        ...(s.args?.length ? { args: [...s.args] } : {}),
      };
    }
  }
  return out;
}

/** Builds Codex `/codex-app-server` HTTP-only `mcp_servers.<id>.*` config overrides (skips `sse`/`stdio`). */
export function buildCodexCustomMcpConfigOverrides(
  servers: readonly CustomMcpServerConfig[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of servers) {
    if (!s.enabled || s.transport !== "http" || !s.url?.trim()) continue;
    const httpHeaders: Record<string, string> = { ...(s.headers ?? {}) };
    if (s.bearerToken?.trim() && !Object.keys(httpHeaders).some((k) => k.toLowerCase() === "authorization")) {
      httpHeaders.Authorization = `Bearer ${s.bearerToken.trim()}`;
    }
    out[`mcp_servers.${s.id}.url`] = s.url.trim();
    if (Object.keys(httpHeaders).length > 0) {
      out[`mcp_servers.${s.id}.http_headers`] = httpHeaders;
    }
    out[`mcp_servers.${s.id}.startup_timeout_sec`] = 600;
    out[`mcp_servers.${s.id}.tool_timeout_sec`] = 600;
  }
  return out;
}

export const customMcpServers = signal<CustomMcpServerConfig[]>([]);

function persistCustomMcp(): void {
  const key = scopedStorageKey(CUSTOM_MCP_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(customMcpServers())).catch((err) =>
    reportSilentError("settings.saveCustomMcp", err),
  );
}

export function addCustomMcpServer(input: {
  name: string;
  transport: "http" | "sse" | "stdio";
  url?: string;
  bearerToken?: string;
  command?: string;
}): { ok: true; item: CustomMcpServerConfig } | { ok: false; error: string } {
  const name = input.name.trim().slice(0, 60);
  if (!name) return { ok: false, error: "Server name is required" };
  if ((input.transport === "http" || input.transport === "sse") && !/^https?:\/\//i.test(input.url?.trim() ?? "")) {
    return { ok: false, error: "Valid http:// or https:// URL is required" };
  }
  if (input.transport === "stdio" && !input.command?.trim()) {
    return { ok: false, error: "Command is required for stdio transport" };
  }
  const id = sanitizeCustomMcpId(name);
  const item: CustomMcpServerConfig = {
    id,
    name,
    transport: input.transport,
    url: input.url?.trim() || undefined,
    bearerToken: input.bearerToken?.trim() || undefined,
    command: input.command?.trim() || undefined,
    enabled: true,
  };
  customMcpServers.set([...customMcpServers().filter((s) => s.id !== id), item]);
  persistCustomMcp();
  return { ok: true, item };
}

export function toggleCustomMcpServer(id: string, enabled: boolean): void {
  customMcpServers.set(customMcpServers().map((s) => (s.id === id ? { ...s, enabled } : s)));
  persistCustomMcp();
}

export function removeCustomMcpServer(id: string): void {
  customMcpServers.set(customMcpServers().filter((s) => s.id !== id));
  persistCustomMcp();
}

// ---------------------------------------------------------------------------
// 14.2 Built-in Tools & Computer Use (strictly obeying AWB Hide List)
// ---------------------------------------------------------------------------

export interface BuiltinToolsState {
  browser: boolean;
  browserBackend: "external" | "rsb-webview";
  ssh: boolean;
  docs: boolean;
  collab: boolean;
  computer: boolean; // opt-in default false per Beatrice DEFAULT_DISABLED_PLUGIN_IDS
  soloTeamTools: boolean; // backed by PATCH /team/v1/me { solo_team_tools }
}

const DEFAULT_BUILTIN_TOOLS_STATE: BuiltinToolsState = {
  browser: true,
  browserBackend: "rsb-webview",
  ssh: true,
  docs: true,
  collab: true,
  computer: false,
  soloTeamTools: true,
};

export const builtinToolsState = signal<BuiltinToolsState>({ ...DEFAULT_BUILTIN_TOOLS_STATE });

function persistBuiltinTools(): void {
  const key = scopedStorageKey(BUILTIN_TOOLS_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(builtinToolsState())).catch((err) =>
    reportSilentError("settings.saveBuiltinTools", err),
  );
}

export async function updateBuiltinToolsAction(
  patch: Partial<BuiltinToolsState>,
  opts?: { mode: ConnectionMode; creds: AwbSessionCredentials | null; refreshToken?: RefreshTokenFn },
): Promise<void> {
  builtinToolsState.set({ ...builtinToolsState(), ...patch });
  persistBuiltinTools();
  if (patch.soloTeamTools !== undefined && opts?.mode === "real" && opts.creds) {
    await patchTeamMeSettings(opts.creds, { solo_team_tools: patch.soloTeamTools }, opts.refreshToken);
  }
}

// ---------------------------------------------------------------------------
// 14.3 Help Assistant (`model_oneshot`) & Release Notes
// ---------------------------------------------------------------------------

export interface HelpMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export const helpThreadMessages = signal<HelpMessageItem[]>([]);
export const helpAssistantBusy = signal(false);

export async function askHelpAssistantAction(
  question: string,
  opts: { mode: ConnectionMode; creds: AwbSessionCredentials | null; engine: AgentEngine; model?: string; refreshToken?: RefreshTokenFn },
): Promise<void> {
  const clean = question.trim();
  if (!clean || helpAssistantBusy()) return;
  const userItem: HelpMessageItem = { id: `hu-${Date.now()}`, role: "user", content: clean };
  helpThreadMessages.set([...helpThreadMessages(), userItem]);
  helpAssistantBusy.set(true);
  try {
    let answer = "";
    if (opts.mode === "real" && opts.creds) {
      const res = await runModelOneshot(
        opts.creds,
        `You are the built-in product help assistant. Answer concisely in the user's language:\n${clean}`,
        opts.engine,
        { model: opts.model },
        opts.refreshToken,
      );
      answer = res.text || "No response received from model_oneshot.";
    } else {
      answer = `帮助指引：可通过快捷键 Mod+K 打开命令面板、Mod+F 页内查找、Mod+B 折叠左侧栏；在设置 → 快捷键中可直接录制自定义按键组合并自动检测作用域冲突。`;
    }
    const next = [...helpThreadMessages(), { id: `ha-${Date.now() + 1}`, role: "assistant" as const, content: answer }];
    helpThreadMessages.set(next);
    const helpKey = scopedStorageKey(HELP_THREAD_SUFFIX);
    if (helpKey) {
      void Storage.setItem(helpKey, JSON.stringify(next.slice(-30))).catch((err) =>
        reportSilentError("settings.saveHelpThread", err),
      );
    }
  } finally {
    helpAssistantBusy.set(false);
  }
}

// ---------------------------------------------------------------------------
// 14.4 Interactive Keybinding Recorder (delta-only overrides + conflict check)
// ---------------------------------------------------------------------------

export type ShortcutScope = "app" | "workdir-doc" | "browser" | "composer" | "team";

export interface AppShortcutDef {
  id: string;
  group: "general" | "team";
  scope: ShortcutScope;
  labelZh: string;
  labelEn: string;
  defaultCombo: string;
  rebindable: boolean;
  allowBareKey?: boolean;
  yieldsToUserBindings?: boolean;
}

export const REGISTERED_APP_SHORTCUTS: ReadonlyArray<AppShortcutDef> = [
  { id: "command-palette", group: "general", scope: "app", labelZh: "打开全局命令面板", labelEn: "Command Palette", defaultCombo: "Mod+K", rebindable: true },
  { id: "toggle-sidebar", group: "general", scope: "app", labelZh: "切换左侧栏", labelEn: "Toggle Sidebar", defaultCombo: "Mod+B", rebindable: true },
  { id: "find-in-page", group: "general", scope: "app", labelZh: "页内查找", labelEn: "Find in Page", defaultCombo: "Mod+F", rebindable: true },
  { id: "new-maker", group: "general", scope: "app", labelZh: "新建 Solo 会话", labelEn: "New Solo Session", defaultCombo: "Mod+N", rebindable: true },
  { id: "open-terminal", group: "general", scope: "app", labelZh: "打开终端面板", labelEn: "Open Terminal", defaultCombo: "Ctrl+`", rebindable: true },
  { id: "right-tab-prev", group: "general", scope: "app", labelZh: "上一个右侧栏标签页", labelEn: "Previous Right Sidebar Tab", defaultCombo: "Mod+Shift+[", rebindable: true },
  { id: "right-tab-next", group: "general", scope: "app", labelZh: "下一个右侧栏标签页", labelEn: "Next Right Sidebar Tab", defaultCombo: "Mod+Shift+]", rebindable: true },
  { id: "cycle-permission-mode", group: "general", scope: "composer", labelZh: "循环切换权限模式", labelEn: "Cycle Permission Mode", defaultCombo: "Shift+Tab", rebindable: true },
  { id: "browser-focus-url", group: "general", scope: "browser", labelZh: "聚焦预览地址栏", labelEn: "Focus Preview URL", defaultCombo: "Mod+L", rebindable: true },
  { id: "search-in-project", group: "general", scope: "workdir-doc", labelZh: "工作区全文检索", labelEn: "Search in Project", defaultCombo: "Mod+Shift+F", rebindable: true },
  { id: "team-new-issue", group: "team", scope: "team", labelZh: "新建团队任务", labelEn: "New Team Issue", defaultCombo: "C", rebindable: true, allowBareKey: true, yieldsToUserBindings: true },
  { id: "team-archive-inbox", group: "team", scope: "team", labelZh: "归档当前收件箱项", labelEn: "Archive Inbox Item", defaultCombo: "E", rebindable: true, allowBareKey: true, yieldsToUserBindings: true },
  { id: "team-toggle-chat", group: "team", scope: "team", labelZh: "切换数字员工私聊", labelEn: "Toggle Employee Chat", defaultCombo: "Mod+J", rebindable: true, yieldsToUserBindings: true },
];

const RESERVED_COMBOS = new Set([
  "mod+q",
  "mod+w",
  "mod+c",
  "mod+v",
  "mod+x",
  "mod+a",
  "mod+z",
  "alt+f4",
  "ctrl+alt+delete",
]);

export function normalizeShortcutCombo(raw: string): string {
  const parts = raw
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";
  const mods: string[] = [];
  let key = "";
  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === "mod" || low === "cmd" || low === "meta" || low === "command") {
      if (!mods.includes("Mod")) mods.push("Mod");
    } else if (low === "ctrl" || low === "control") {
      if (!mods.includes("Ctrl")) mods.push("Ctrl");
    } else if (low === "alt" || low === "option") {
      if (!mods.includes("Alt")) mods.push("Alt");
    } else if (low === "shift") {
      if (!mods.includes("Shift")) mods.push("Shift");
    } else {
      key = part.length === 1 ? part.toUpperCase() : part;
    }
  }
  return key ? [...mods, key].join("+") : "";
}

export function isSystemReservedShortcut(combo: string): boolean {
  return RESERVED_COMBOS.has(normalizeShortcutCombo(combo).toLowerCase());
}

function scopesOverlap(a: ShortcutScope, b: ShortcutScope): boolean {
  if (a === "app" || b === "app") return true;
  if (a === b) return true;
  if (a === "workdir-doc" && (b === "browser" || b === "composer")) return true;
  if (b === "workdir-doc" && (a === "browser" || a === "composer")) return true;
  return false;
}

export function findShortcutConflict(
  targetId: string,
  combo: string,
  overrides: Readonly<Record<string, string | null>>,
): AppShortcutDef | null {
  const normalized = normalizeShortcutCombo(combo).toLowerCase();
  const target = REGISTERED_APP_SHORTCUTS.find((s) => s.id === targetId);
  if (!target || !normalized) return null;
  for (const other of REGISTERED_APP_SHORTCUTS) {
    if (other.id === targetId) continue;
    if (!scopesOverlap(target.scope, other.scope)) continue;
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, other.id);
    if (!hasOverride && other.yieldsToUserBindings) continue;
    const effective = hasOverride ? overrides[other.id] : other.defaultCombo;
    if (effective && normalizeShortcutCombo(effective).toLowerCase() === normalized) {
      return other;
    }
  }
  return null;
}

export const shortcutOverrides = signal<Record<string, string | null>>({});

function persistShortcutOverrides(): void {
  const key = scopedStorageKey(SHORTCUT_OVERRIDES_SUFFIX);
  if (!key) return;
  void Storage.setItem(
    key,
    JSON.stringify({ version: 1, overrides: shortcutOverrides() }),
  ).catch((err) => reportSilentError("settings.saveShortcuts", err));
}

export function effectiveShortcutCombo(id: string): string | null {
  const overrides = shortcutOverrides();
  if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
  return REGISTERED_APP_SHORTCUTS.find((s) => s.id === id)?.defaultCombo ?? null;
}

export function setShortcutOverrideAction(
  id: string,
  combo: string | null,
): { ok: true } | { ok: false; error: string } {
  const def = REGISTERED_APP_SHORTCUTS.find((s) => s.id === id);
  if (!def || !def.rebindable) return { ok: false, error: "Shortcut is not rebindable" };
  if (combo === null) {
    shortcutOverrides.set({ ...shortcutOverrides(), [id]: null });
    persistShortcutOverrides();
    return { ok: true };
  }
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return { ok: false, error: "Invalid key combination" };
  if (!def.allowBareKey && !normalized.includes("+") && !/^F([1-9]|1[0-9]|2[0-4])$/i.test(normalized)) {
    return { ok: false, error: "Modifier key (Mod/Ctrl/Alt/Shift) required" };
  }
  if (isSystemReservedShortcut(normalized)) {
    return { ok: false, error: `Reserved system shortcut: ${normalized}` };
  }
  const conflict = findShortcutConflict(id, normalized, shortcutOverrides());
  if (conflict) {
    return { ok: false, error: `Conflicts with "${conflict.labelEn}" (${normalized})` };
  }
  const next = { ...shortcutOverrides() };
  if (normalized.toLowerCase() === def.defaultCombo.toLowerCase()) {
    delete next[id];
  } else {
    next[id] = normalized;
  }
  shortcutOverrides.set(next);
  persistShortcutOverrides();
  return { ok: true };
}

export function resetSingleShortcutOverride(id: string): void {
  const next = { ...shortcutOverrides() };
  delete next[id];
  shortcutOverrides.set(next);
  persistShortcutOverrides();
}

export function resetAllShortcutOverrides(): void {
  shortcutOverrides.set({});
  persistShortcutOverrides();
}

export function resetSettingsP1State(): void {
  customMcpServers.set([]);
  builtinToolsState.set({ ...DEFAULT_BUILTIN_TOOLS_STATE });
  shortcutOverrides.set({});
  helpThreadMessages.set([]);
  helpAssistantBusy.set(false);
}

export async function hydrateSettingsP1ForAccount(owner: string): Promise<void> {
  resetSettingsP1State();
  const mcpKey = scopedStorageKey(CUSTOM_MCP_SUFFIX, owner);
  const toolsKey = scopedStorageKey(BUILTIN_TOOLS_SUFFIX, owner);
  const shortcutsKey = scopedStorageKey(SHORTCUT_OVERRIDES_SUFFIX, owner);
  const helpKey = scopedStorageKey(HELP_THREAD_SUFFIX, owner);
  await Promise.all([
    mcpKey
      ? Storage.getItem(mcpKey)
          .then((raw) => {
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) customMcpServers.set(parsed);
          })
          .catch((err) => reportSilentError("settings.hydrateMcp", err))
      : Promise.resolve(),
    toolsKey
      ? Storage.getItem(toolsKey)
          .then((raw) => {
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") {
              builtinToolsState.set({ ...DEFAULT_BUILTIN_TOOLS_STATE, ...parsed });
            }
          })
          .catch((err) => reportSilentError("settings.hydrateBuiltinTools", err))
      : Promise.resolve(),
    shortcutsKey
      ? Storage.getItem(shortcutsKey)
          .then((raw) => {
            if (!raw) return;
            const parsed = JSON.parse(raw) as { overrides?: Record<string, string | null> };
            if (parsed?.overrides && typeof parsed.overrides === "object") {
              shortcutOverrides.set(parsed.overrides);
            }
          })
          .catch((err) => reportSilentError("settings.hydrateShortcuts", err))
      : Promise.resolve(),
    helpKey
      ? Storage.getItem(helpKey)
          .then((raw) => {
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) helpThreadMessages.set(parsed);
          })
          .catch((err) => reportSilentError("settings.hydrateHelpThread", err))
      : Promise.resolve(),
  ]);
}
