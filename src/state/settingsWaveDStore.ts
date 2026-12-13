import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  attachNodeTeamSolo,
  detachNodeTeamSolo,
  exportServerMemory,
  fetchOperatorUsage,
  fetchPersonalStorageStat,
  importServerMemoryEntry,
  listServerTranscripts,
  readServerTranscript,
  resetServerMemory,
  updateNodeSshHost,
  type MemoryExportRecord,
  type OperatorUsageRecord,
} from "../transport/nodeM3Client";
import {
  fetchEmployeeRunCounts,
  requestTeamSoloToken,
  revokeTeamSoloToken,
} from "../transport/teamClient";
import type { AgentEngine, AwbSessionCredentials, ConnectionMode, SshHostItem } from "../transport/types";

export type ChatLayoutDensity = "comfortable" | "compact";

export interface SettingsSearchEntry {
  id: string;
  tab:
    | "general"
    | "appearance"
    | "personalization"
    | "providers"
    | "usage"
    | "shortcuts"
    | "remote-control"
    | "builtin-tools"
    | "language"
    | "account"
    | "about";
  titleZh: string;
  titleEn: string;
  keywords: string;
}

/**
 * Deep settings section index strictly aligned to the 11 visible AWB Settings tabs.
 * Intentionally excludes ALL AWB-隐藏清单.md hidden items (no im-bot, voice, billing,
 * keep-awake, experimental/LSP, contacts, terminal shell, desktop ~/.ssh, tapdb, device-link,
 * Feishu/WeChat/Slack, plugin market/ghost, ja/ko, .cshare, or SVN).
 */
export const SETTINGS_SEARCH_SECTIONS: ReadonlyArray<SettingsSearchEntry> = [
  { id: "send-key", tab: "general", titleZh: "发送快捷键 (Enter / Mod+Enter)", titleEn: "Composer Send Key", keywords: "general send enter mod key 快捷键 发送" },
  { id: "notifications", tab: "general", titleZh: "通知与角落角色提示", titleEn: "Notifications & Corner Character", keywords: "general notify alert toast chibi 通知 提醒 角落角色 始终弹出 仅失焦" },
  { id: "window-behavior", tab: "general", titleZh: "应用行为（登录自启 / 关闭到托盘 / 首次点击）", titleEn: "App Behavior (Login Item / Close to Tray / Activation Click)", keywords: "window behavior login startup tray quit swallow activation click 应用行为 自启 托盘 关闭 后台点击" },
  { id: "quota-retry", tab: "general", titleZh: "额度恢复后自动继续", titleEn: "Auto-Resume After Quota Resets", keywords: "quota retry auto resume solo limit 额度 恢复 自动继续 重试" },
  { id: "solo-tasks", tab: "general", titleZh: "Solo 任务（默认项目 / 自动归档闲置任务）", titleEn: "Solo Tasks (Default Project / Archive Idle Tasks)", keywords: "solo tasks default project idle archive 7 14 30 90 180 默认项目 自动归档 闲置" },
  { id: "team-solo", tab: "general", titleZh: "Solo 团队协同附加 (team_solo)", titleEn: "Solo Team Collaboration Attach", keywords: "team_solo attach detach solo collaboration 协同 团队" },
  { id: "theme", tab: "appearance", titleZh: "内置 11 套主题与自定义 Token", titleEn: "11 Builtin Themes & Custom JSON", keywords: "theme dark light solarized custom json 主题 配色 外观" },
  { id: "wallpaper", tab: "appearance", titleZh: "静态 / 动态背景壁纸", titleEn: "Static & Video Wallpapers", keywords: "wallpaper background video static 壁纸 背景" },
  { id: "fonts", tab: "appearance", titleZh: "字体与字号（界面 / 代码 / 终端）", titleEn: "Fonts & Sizes (UI / Code / Terminal)", keywords: "font family size ui code terminal inter jetbrains harmonyos 字体 字号 终端 代码 界面" },
  { id: "layout-reset", tab: "appearance", titleZh: "面板布局与恢复默认布局", titleEn: "Panel Layout & Restore Default Layout", keywords: "layout reset sidebar panel restore default 面板 布局 恢复默认 侧栏" },
  { id: "system-prompt", tab: "personalization", titleZh: "个人全局系统提示词", titleEn: "Personal System Prompt", keywords: "prompt instruction personalization 提示词 个性化" },
  { id: "memory-rpc", tab: "personalization", titleZh: "服务端记忆库查看与清理 (memory)", titleEn: "Server Memory Viewer & Reset", keywords: "memory export reset import 记忆 记忆库 清除" },
  { id: "compaction", tab: "personalization", titleZh: "上下文压缩（Claude Code 触发阈值）", titleEn: "Context Compaction (Claude Code Threshold)", keywords: "compaction compact threshold claude context 50 75 95 上下文 压缩 阈值" },
  { id: "chat-density", tab: "personalization", titleZh: "对话排版密度 (舒适 / 紧凑)", titleEn: "Chat Layout Density", keywords: "density compact comfortable layout bubble 密度 紧凑 舒适 排版" },
  { id: "stream-fade", tab: "personalization", titleZh: "流式输出平滑过渡", titleEn: "Stream Fade Transition", keywords: "stream fade animation 流式 过渡" },
  { id: "link-open", tab: "personalization", titleZh: "链接打开方式（外部网页 / 内部网页）", titleEn: "Link Open Behavior (Web / Local Pages)", keywords: "link open browser sidebar external web local localhost 链接 打开方式 浏览器 外部网页 内部网页" },
  { id: "tips", tab: "personalization", titleZh: "小技巧（推荐提示词 / 静默加密重试 / 提问导航条）", titleEn: "Tips (Prompt Recommendations / Silent Encrypted Retry / Nav Rail)", keywords: "tips compat prompt recommendation silent encrypted retry 小技巧 推荐提示词 静默 重试" },
  { id: "message-nav-rail", tab: "personalization", titleZh: "显示提问导航条", titleEn: "Show Question Navigation Rail", keywords: "nav rail message jump prompt tick 提问 导航条 刻度 跳转" },
  { id: "providers-catalog", tab: "providers", titleZh: "Claude Code & Codex 服务端模型目录", titleEn: "Claude Code & Codex Catalog", keywords: "claude codex model provider catalog 模型 目录" },
  { id: "subagent-model", tab: "providers", titleZh: "子代理默认模型", titleEn: "Subagent Default Model", keywords: "subagent haiku sonnet gpt 子代理 模型" },
  { id: "quota-usage", tab: "usage", titleZh: "个人额度与订阅时间窗", titleEn: "Quota & Subscription Windows", keywords: "quota limit reset window subscription 额度 用量 订阅" },
  { id: "operator-usage", tab: "usage", titleZh: "调用明细与分组柱状图 (operator_usage)", titleEn: "Operator Usage Breakdown Charts", keywords: "operator_usage tokens cost chart breakdown 明细 柱状图 消耗" },
  { id: "shortcuts", tab: "shortcuts", titleZh: "全局快捷键列表", titleEn: "Keyboard Shortcuts", keywords: "keymap hotkeys mod+k mod+f mod+b 快捷键" },
  { id: "ssh-hosts", tab: "remote-control", titleZh: "Server 托管 SSH 主机增删改测", titleEn: "Server SSH Hosts Management", keywords: "ssh host remote update pubkey 远程 主机 编辑 公钥" },
  { id: "builtin-tools", tab: "builtin-tools", titleZh: "内置工具清单 (AWB 可见项)", titleEn: "Builtin Tools (AWB Visible)", keywords: "mcp builtin ssh helper workspace_fs 内置工具" },
  { id: "locale", tab: "language", titleZh: "显示语言 (简体中文 / English)", titleEn: "Display Language (zh-CN / en-US)", keywords: "language locale zh en chinese english 语言 中文 英文" },
  { id: "account", tab: "account", titleZh: "账号与控制面连接状态", titleEn: "Account & Control Plane", keywords: "account profile control plane node logout 账号 退出 登录" },
  { id: "diagnostics", tab: "about", titleZh: "脱敏诊断 JSON 与日志上传", titleEn: "Sanitized Diagnostics & Upload", keywords: "diagnostics logs client_log_upload 诊断 日志" },
  { id: "transcripts", tab: "about", titleZh: "只读会话转录检查器与存储统计", titleEn: "Transcript Inspector & Storage Stat", keywords: "transcript_list transcript_read personal_stat 转录 存储 运维" },
];

/** Pure deep search across all 11 visible AWB Settings tabs and sub-sections (platform-filtered). */
export function searchSettingsSections(
  query: string,
  platformOverride?: SettingsDesktopPlatform,
): SettingsSearchEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const showWindowBehavior = showsWindowBehaviorSection(platformOverride);
  return SETTINGS_SEARCH_SECTIONS.filter((entry) => {
    if (entry.id === "window-behavior" && !showWindowBehavior) return false;
    return (
      entry.titleZh.toLowerCase().includes(q) ||
      entry.titleEn.toLowerCase().includes(q) ||
      entry.keywords.toLowerCase().includes(q) ||
      entry.tab.includes(q)
    );
  });
}

export interface UsageModelBreakdown {
  model: string;
  engine: AgentEngine;
  tokens: number;
  costUsd: number;
  percent: number;
}

/** Pure aggregation helper for operator_usage breakdown charts. */
export function aggregateOperatorUsage(
  records: ReadonlyArray<OperatorUsageRecord>,
  engineFilter: "all" | AgentEngine,
): {
  totalTokens: number;
  totalCostUsd: number;
  filtered: OperatorUsageRecord[];
  byModel: UsageModelBreakdown[];
} {
  const filtered =
    engineFilter === "all" ? [...records] : records.filter((r) => r.engine === engineFilter);
  const map = new Map<string, { engine: AgentEngine; tokens: number; costUsd: number }>();
  let totalTokens = 0;
  let totalCostUsd = 0;
  for (const r of filtered) {
    const toks = Math.max(0, r.inputTokens + r.outputTokens);
    totalTokens += toks;
    totalCostUsd += Math.max(0, r.costUsd);
    const cur = map.get(r.model) ?? { engine: r.engine, tokens: 0, costUsd: 0 };
    cur.tokens += toks;
    cur.costUsd += Math.max(0, r.costUsd);
    map.set(r.model, cur);
  }
  const byModel: UsageModelBreakdown[] = [...map.entries()]
    .map(([model, info]) => ({
      model,
      engine: info.engine,
      tokens: info.tokens,
      costUsd: Number(info.costUsd.toFixed(4)),
      percent: totalTokens > 0 ? Math.round((info.tokens / totalTokens) * 100) : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens);
  return {
    totalTokens,
    totalCostUsd: Number(totalCostUsd.toFixed(4)),
    filtered,
    byModel,
  };
}

import { scopedStorageKey } from "./persistence";
import {
  loadSettingsGeneralPrefs,
  resetSettingsGeneralPrefs,
  showsWindowBehaviorSection,
  type SettingsDesktopPlatform,
} from "../features/settings/settingsGeneralModel";
import {
  loadSettingsAppearanceSoloPrefs,
  resetSettingsAppearanceSoloPrefs,
} from "../features/settings/settingsAppearanceSoloModel";
import {
  loadSettingsAdvancedBatchPrefs,
  resetSettingsAdvancedBatchPrefs,
} from "../features/settings/settingsAdvancedBatchModel";
import { loadTeamShellPrefs, resetTeamShellPrefs } from "../features/team/teamShellModel";
import { loadTeamInboxPrefs, resetTeamInboxPrefs } from "../features/team/inboxModel";
import { loadIssueViewsPrefs, resetIssueViewsPrefs } from "../features/team/issueViewsModel";
import { loadIssueDetailPrefs, resetIssueDetailPrefs } from "../features/team/issueDetailModel";
import { loadEmployeesChatPrefs, resetEmployeesChatPrefs } from "../features/team/employeesChatModel";
import { loadOrgPagesPrefs, resetOrgPagesPrefs } from "../features/team/orgPagesModel";

const STORAGE_DENSITY_SUFFIX = "pref.chatDensity";

export const highlightedSettingsSection = signal<string | null>(null);
export const chatDensity = signal<ChatLayoutDensity>("comfortable");
export const teamSoloAttached = signal<boolean>(false);

export const memoryRecords = signal<MemoryExportRecord[]>([]);
export const operatorUsageRecords = signal<OperatorUsageRecord[]>([]);
export const operatorUsageEngineFilter = signal<"all" | AgentEngine>("all");
export const employeeRunCounts = signal<Array<{ employee_id: string; run_count: number }>>([]);

export const transcriptFiles = signal<Array<{ agent: AgentEngine; path: string; size: number }>>([]);
export const selectedTranscriptPath = signal<string>("");
export const selectedTranscriptContent = signal<string>("");
export const personalStorageStat = signal<{ path: string; type: string; size: number; mtime: string } | null>(null);

let waveDPrefGeneration = 0;

export function resetWaveDState(): void {
  waveDPrefGeneration += 1;
  highlightedSettingsSection.set(null);
  teamSoloAttached.set(false);
  memoryRecords.set([]);
  operatorUsageRecords.set([]);
  operatorUsageEngineFilter.set("all");
  employeeRunCounts.set([]);
  transcriptFiles.set([]);
  selectedTranscriptPath.set("");
  selectedTranscriptContent.set("");
  personalStorageStat.set(null);
  resetSettingsGeneralPrefs();
  resetSettingsAppearanceSoloPrefs();
  resetSettingsAdvancedBatchPrefs();
  resetTeamShellPrefs();
  resetTeamInboxPrefs();
  resetIssueViewsPrefs();
  resetIssueDetailPrefs();
  resetEmployeesChatPrefs();
  resetOrgPagesPrefs();
}

export async function loadWaveDPrefsFromStorage(explicitOwner?: string): Promise<void> {
  const gen = ++waveDPrefGeneration;
  const key = scopedStorageKey(STORAGE_DENSITY_SUFFIX, explicitOwner) ?? "beatrice.pref.chatDensity";
  await Promise.all([
    Storage.getItem(key)
      .then((val) => {
        if (gen !== waveDPrefGeneration) return;
        chatDensity.set(val === "compact" ? "compact" : "comfortable");
      })
      .catch((err) => reportSilentError("state.settingsWaveDStore", err)),
    loadSettingsGeneralPrefs(explicitOwner),
    loadSettingsAppearanceSoloPrefs(explicitOwner),
    loadSettingsAdvancedBatchPrefs(explicitOwner),
    loadTeamShellPrefs(explicitOwner),
    loadTeamInboxPrefs(explicitOwner),
    loadIssueViewsPrefs(explicitOwner),
    loadIssueDetailPrefs(explicitOwner),
    loadEmployeesChatPrefs(explicitOwner),
    loadOrgPagesPrefs(explicitOwner),
  ]);
}

export function setChatDensityPref(density: ChatLayoutDensity): void {
  chatDensity.set(density);
  const key = scopedStorageKey(STORAGE_DENSITY_SUFFIX) ?? "beatrice.pref.chatDensity";
  void Storage.setItem(key, density).catch((err) => reportSilentError("state.settingsWaveDStore#2", err));
}

export function seedDemoWaveDState(): void {
  highlightedSettingsSection.set(null);
  teamSoloAttached.set(false);
  memoryRecords.set([
    {
      scope: "global",
      filename: "pref_engineering_style.md",
      title: "工程代码规范偏好",
      body: "修改前优先确认协议单测与双引擎门禁，保持最小精准改动。",
      updatedAt: "今天",
    },
    {
      scope: "awb://beatrice-client-nsh",
      filename: "nsh_layout_rules.md",
      title: "NSH 布局避坑记录",
      body: "AppPopover 触发器不写冗余 onPress；所有弹窗纳入 hasOpenModal。",
      updatedAt: "昨天",
    },
  ]);
  operatorUsageRecords.set([
    { id: "ou-1", date: "2026-12-11", engine: "claude-code", model: "claude-sonnet-4-6", inputTokens: 82_400, outputTokens: 21_600, costUsd: 0.57 },
    { id: "ou-2", date: "2026-12-10", engine: "codex", model: "gpt-5.4", inputTokens: 48_200, outputTokens: 14_800, costUsd: 0.34 },
    { id: "ou-3", date: "2026-12-09", engine: "claude-code", model: "claude-haiku-4-5", inputTokens: 19_500, outputTokens: 6_100, costUsd: 0.06 },
  ]);
  operatorUsageEngineFilter.set("all");
  employeeRunCounts.set([
    { employee_id: "emp-amadeus", run_count: 31 },
    { employee_id: "emp-codex", run_count: 17 },
  ]);
  transcriptFiles.set([
    { agent: "claude-code", path: "claude/2026-12-11-sess-demo-1.jsonl", size: 18_420 },
    { agent: "codex", path: "codex/2026-12-10-sess-demo-2.jsonl", size: 9_840 },
  ]);
  selectedTranscriptPath.set("claude/2026-12-11-sess-demo-1.jsonl");
  selectedTranscriptContent.set(
    '{"type":"assistant","model":"claude-sonnet-4-6","summary":"Verified dual-engine NSH parity gates (26/26 passed)."}',
  );
  personalStorageStat.set({
    path: "~",
    type: "dir",
    size: 48_234_496,
    mtime: "2026-12-11 16:00",
  });
}

export async function loadRealWaveDData(
  creds: AwbSessionCredentials,
  spaceId: string | undefined,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const [mem, usage, ccTrans, cxTrans, stat] = await Promise.all([
    exportServerMemory(creds, refreshToken).catch(() => []),
    fetchOperatorUsage(creds, 30, refreshToken).catch(() => []),
    listServerTranscripts(creds, "claude-code", refreshToken).catch(() => []),
    listServerTranscripts(creds, "codex", refreshToken).catch(() => []),
    fetchPersonalStorageStat(creds, "", refreshToken).catch(() => null),
  ]);
  memoryRecords.set(mem);
  operatorUsageRecords.set(usage);
  transcriptFiles.set([...ccTrans, ...cxTrans]);
  personalStorageStat.set(stat);
  if (spaceId) {
    const counts = await fetchEmployeeRunCounts(creds, spaceId, refreshToken).catch(() => []);
    employeeRunCounts.set(counts);
  } else {
    employeeRunCounts.set([]);
  }
}

export async function saveMemoryEntryAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  title: string;
  body: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  const title = params.title.trim();
  const body = params.body.trim();
  if (!title || !body) return;
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || `note_${Date.now().toString(36)}`;
  const filename = `${slug}.md`;
  const markdown = `---\ntitle: ${title}\ntype: user\n---\n\n${body}\n`;
  if (params.mode === "real" && params.creds) {
    await importServerMemoryEntry(params.creds, "global", filename, markdown, params.refreshToken);
  }
  const rec: MemoryExportRecord = {
    scope: "global",
    filename,
    title,
    body,
    updatedAt: "刚刚",
  };
  memoryRecords.update((list) => [rec, ...list.filter((r) => r.filename !== filename)]);
}

export async function resetMemoryAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  refreshToken: RefreshTokenFn;
}): Promise<number> {
  const count = memoryRecords().length;
  if (params.mode === "real" && params.creds) {
    const res = await resetServerMemory(params.creds, params.refreshToken);
    memoryRecords.set([]);
    return res.removedCount;
  }
  memoryRecords.set([]);
  return count;
}

export async function inspectTranscriptAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  agent: AgentEngine;
  path: string;
  refreshToken: RefreshTokenFn;
}): Promise<void> {
  selectedTranscriptPath.set(params.path);
  if (params.mode === "real" && params.creds) {
    const content = await readServerTranscript(params.creds, params.agent, params.path, params.refreshToken).catch(
      (err) => `读取转录失败: ${err instanceof Error ? err.message : String(err)}`,
    );
    selectedTranscriptContent.set(content);
    return;
  }
  selectedTranscriptContent.set(
    JSON.stringify(
      {
        agent: params.agent,
        path: params.path,
        readonly: true,
        preview: "Offline interactive demo transcript frame verified.",
      },
      null,
      2,
    ),
  );
}

export async function updateSshHostInStore(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  host: SshHostItem & { secret?: string };
  refreshToken: RefreshTokenFn;
  updateList: (updater: (list: SshHostItem[]) => SshHostItem[]) => void;
}): Promise<void> {
  if (params.mode === "real" && params.creds) {
    await updateNodeSshHost(params.creds, params.host, params.refreshToken);
  }
  const clean: SshHostItem = {
    id: params.host.id,
    host: params.host.host,
    port: params.host.port,
    user: params.host.user,
    auth: params.host.auth,
  };
  params.updateList((list) => list.map((item) => (item.id === clean.id ? clean : item)));
}

export async function toggleTeamSoloAttachAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  sessionId: string;
  nextAttached: boolean;
  refreshToken: RefreshTokenFn;
}): Promise<boolean> {
  if (params.mode === "real" && params.creds) {
    if (params.nextAttached) {
      const token = await requestTeamSoloToken(params.creds, params.sessionId, params.refreshToken);
      await attachNodeTeamSolo(params.creds, params.sessionId, token, params.refreshToken);
    } else {
      await revokeTeamSoloToken(params.creds, params.sessionId, params.refreshToken).catch((err) => reportSilentError("state.settingsWaveDStore#3", err));
      await detachNodeTeamSolo(params.creds, params.sessionId, params.refreshToken);
    }
  }
  teamSoloAttached.set(params.nextAttached);
  return params.nextAttached;
}
