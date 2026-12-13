import { signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { homeUsageDashboardCollapsed, homeUsageDashboardRefreshing } from "./m3Store";
import { operatorUsageRecords } from "./settingsWaveDStore";
import { DEMO_FIXED_TS } from "../transport/mockScenario";
import type { RefreshTokenFn } from "../transport/nodeClient";
import { fetchOperatorUsage } from "../transport/nodeM3Client";
import {
  addSshProjectRpc,
  checkGitIgnoredPaths,
  checkNodeUsageAccess,
  fetchClaudeSubscriptionUsage,
  fetchCodexSubscriptionUsage,
  fetchFeedbackIssueDetail,
  fetchNodeUsage,
  fetchPersonalUsageHistory,
  fetchPersonalUsageTaskRanking,
  fetchPersonalUsageTaskTotals,
  fetchSshHostSecret,
  installPluginPackage,
  installSkillPackage,
  listSkillFiles,
  readSkillFile,
  readSshFileChunked,
  removeSshProjectRpc,
  worktreeRemove,
  worktreeRestore,
  writeSkillFile,
  writeSshFileChunked,
  writeWorkspaceBytes,
  type ClaudeSubscriptionUsageResult,
  type CodexSubscriptionUsageResult,
  type FeedbackIssueDetail,
  type NodeUsageHistoryResult,
  type NodeUsageQuotaResult,
  type PersonalUsageTaskRow,
  type SkillDirEntry,
  type UsageHistoryRow,
} from "../transport/nodeP2Client";
import type { AgentEngine, AwbSessionCredentials, ConnectionMode } from "../transport/types";

const HOME_USAGE_HEATMAP_DAYS = 140;
const HOME_USAGE_DEBOUNCE_MS = 2000;

function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultUsageRange(days = 30): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { startDate: formatYmd(start), endDate: formatYmd(end) };
}

// ---------------------------------------------------------------------------
// Reactive State — Usage, Subscriptions, Skills Editor, Worktree, Git Ignore, Feedback
// ---------------------------------------------------------------------------

export const claudeSubUsage = signal<ClaudeSubscriptionUsageResult | null>(null);
export const codexSubUsage = signal<CodexSubscriptionUsageResult | null>(null);
export const personalUsageHistoryRows = signal<UsageHistoryRow[]>([]);
export const personalUsageTaskRanking = signal<PersonalUsageTaskRow[]>([]);
export const sessionTokenTotalsById = signal<Record<string, number>>({});
export const homeUsageDashboardLoaded = signal(false);

let homeUsageSeq = 0;
let homeUsageDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export const nodeUsageScope = signal<"personal" | "node">("personal");
export const nodeUsageAllowed = signal(false);
export const nodeUsageQuotas = signal<NodeUsageQuotaResult | null>(null);
export const nodeUsageHistory = signal<NodeUsageHistoryResult | null>(null);

// Skill file browser/editor state
export const inspectedSkillFiles = signal<SkillDirEntry[]>([]);
export const inspectedSkillFilePath = signal<string>("");
export const inspectedSkillFileContent = signal<string>("");
export const inspectedSkillFileDirty = signal(false);

// Git ignored paths cache for FilesTab dimming
export const gitIgnoredPathsByWorkspace = signal<Record<string, string[]>>({});

// Worktree restore status notice
export const worktreeRestoreProbeStatus = signal<{
  name: string;
  state: "present" | "restorable" | "gone";
  branch?: string;
} | null>(null);

// AWB Feedback tracker issue detail
export const activeFeedbackIssueDetail = signal<FeedbackIssueDetail | null>(null);

export function resetP2NodeState(): void {
  homeUsageSeq += 1;
  if (homeUsageDebounceTimer !== null) {
    clearTimeout(homeUsageDebounceTimer);
    homeUsageDebounceTimer = null;
  }
  homeUsageDashboardLoaded.set(false);
  homeUsageDashboardRefreshing.set(false);
  claudeSubUsage.set(null);
  codexSubUsage.set(null);
  personalUsageHistoryRows.set([]);
  personalUsageTaskRanking.set([]);
  sessionTokenTotalsById.set({});
  nodeUsageScope.set("personal");
  nodeUsageAllowed.set(false);
  nodeUsageQuotas.set(null);
  nodeUsageHistory.set(null);
  inspectedSkillFiles.set([]);
  inspectedSkillFilePath.set("");
  inspectedSkillFileContent.set("");
  inspectedSkillFileDirty.set(false);
  gitIgnoredPathsByWorkspace.set({});
  worktreeRestoreProbeStatus.set(null);
  activeFeedbackIssueDetail.set(null);
}

export function seedDemoP2NodeState(): void {
  const fixedSec = Math.floor(DEMO_FIXED_TS / 1000);
  homeUsageDashboardLoaded.set(true);
  claudeSubUsage.set({
    available: true,
    planDisplayName: "Claude Max",
    fiveHour: { utilization: 34, resetsAt: fixedSec + 7200 },
    sevenDay: { utilization: 21, resetsAt: fixedSec + 259200 },
    updatedAt: DEMO_FIXED_TS,
  });
  codexSubUsage.set({
    available: true,
    plan_type: "chatgpt_pro",
    rate_limit: {
      limit_reached: false,
      primary_window: { limit_window_seconds: 18000, used_percent: 18 },
      secondary_window: { limit_window_seconds: 604800, used_percent: 12 },
    },
  });
  personalUsageHistoryRows.set([
    { day: "2026-12-09", engine: "claude-code", model: "claude-sonnet-4-6", input_tokens: 94200, output_tokens: 21300 },
    { day: "2026-12-10", engine: "codex", model: "gpt-5.4", input_tokens: 68100, output_tokens: 15400 },
    { day: "2026-12-11", engine: "claude-code", model: "claude-sonnet-4-6", input_tokens: 128500, output_tokens: 30400 },
  ]);
  personalUsageTaskRanking.set([
    { session_id: "sess-1", title: "P2 Wire Contract Parity", total_tokens: 148200, model: "claude-sonnet-4-6", engine: "claude-code", auth_mode: "claude_subscription" },
    { session_id: "sess-2", title: "Right Sidebar Diff & Editor", total_tokens: 83500, model: "gpt-5.4", engine: "codex", auth_mode: "gateway" },
  ]);
  sessionTokenTotalsById.set({
    "sess-1": 148200,
    "sess-2": 83500,
  });
  nodeUsageScope.set("personal");
  nodeUsageAllowed.set(true);
  nodeUsageQuotas.set({
    node: { id: "node-demo-1", name: "awb-node-sh-01" },
    updated_at: "2026-12-12T04:00:00Z",
    members: [
      { user_id: "u-1", name: "Allen", username: "allen", available: true, token_quota_used: 420000, token_quota_limit: 2000000, token_quota_used_percent: 21, token_quota_resets_at: null },
      { user_id: "u-2", name: "Lin", username: "lin", available: true, token_quota_used: 690000, token_quota_limit: 2000000, token_quota_used_percent: 34.5, token_quota_resets_at: null },
    ],
  });
  nodeUsageHistory.set(null);
  activeFeedbackIssueDetail.set(null);
}

// ---------------------------------------------------------------------------
// Actions — Usage & Subscriptions
// ---------------------------------------------------------------------------

const NO_SUBSCRIPTION_REASONS = new Set([
  "gateway",
  "unconfigured",
  "missing_credentials",
  "unauthorized",
  "empty",
]);

export const inspectedSkillDirPath = signal<string>("");

export async function refreshSubscriptionQuotasAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  force = false,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const [claudeRes, codexRes] = await Promise.all([
    fetchClaudeSubscriptionUsage(creds, force, refreshToken).catch(() => null),
    fetchCodexSubscriptionUsage(creds, refreshToken).catch(() => null),
  ]);
  if (claudeRes) {
    if (
      claudeRes.available === false &&
      claudeRes.reason &&
      !NO_SUBSCRIPTION_REASONS.has(claudeRes.reason) &&
      claudeSubUsage()?.available
    ) {
      // Preserve last valid snapshot on transient fetch/rate-limit errors per useAwbClaudeSubscriptionUsage.ts
    } else {
      claudeSubUsage.set(claudeRes);
    }
  }
  if (codexRes) {
    if (codexRes.available === false && codexRes.reason === "gateway_mode_no_subscription") {
      codexSubUsage.set(null);
    } else {
      codexSubUsage.set(codexRes);
    }
  }
}

export async function refreshPersonalAndNodeUsageAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const { startDate, endDate } = defaultUsageRange(days);
  const [hist, ranking, access] = await Promise.all([
    fetchPersonalUsageHistory(creds, days, refreshToken).catch(() => ({ daily_by_engine_model: [] })),
    fetchPersonalUsageTaskRanking(creds, startDate, endDate, refreshToken).catch(() => ({ tasks: [] })),
    checkNodeUsageAccess(creds, refreshToken).catch(() => ({ allowed: false })),
  ]);
  personalUsageHistoryRows.set(hist.daily_by_engine_model);
  personalUsageTaskRanking.set(ranking.tasks);
  nodeUsageAllowed.set(access.allowed);

  if (access.allowed && nodeUsageScope() === "node") {
    const [quotas, nHist] = await Promise.all([
      fetchNodeUsage<NodeUsageQuotaResult>(creds, { view: "quota" }, refreshToken).catch(() => null),
      fetchNodeUsage<NodeUsageHistoryResult>(
        creds,
        { view: "history", start_date: startDate, end_date: endDate },
        refreshToken,
      ).catch(() => null),
    ]);
    if (quotas) nodeUsageQuotas.set(quotas);
    if (nHist) nodeUsageHistory.set(nHist);
  }
}

/**
 * Fetches the full 140-day (20-week) window for HomeUsageDashboard from both Execution Node
 * `operator_usage` and Control Plane `POST /me/usage-history` (upstream `useUsageHistory.ts:101`).
 */
export async function refreshHomeUsageDashboardAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    homeUsageDashboardLoaded.set(true);
    return;
  }
  if (!creds) return;
  const mySeq = ++homeUsageSeq;
  homeUsageDashboardRefreshing.set(true);
  try {
    const [opRows, hist] = await Promise.all([
      fetchOperatorUsage(creds, HOME_USAGE_HEATMAP_DAYS, refreshToken).catch((err) => {
        reportSilentError("p2NodeStore.homeUsage.operator", err);
        return null;
      }),
      fetchPersonalUsageHistory(creds, HOME_USAGE_HEATMAP_DAYS, refreshToken).catch((err) => {
        reportSilentError("p2NodeStore.homeUsage.history", err);
        return null;
      }),
    ]);
    if (mySeq !== homeUsageSeq) return;
    if (opRows) operatorUsageRecords.set(opRows);
    if (hist) personalUsageHistoryRows.set(hist.daily_by_engine_model);
    if (opRows !== null || hist !== null) {
      homeUsageDashboardLoaded.set(true);
    }
  } finally {
    if (mySeq === homeUsageSeq) {
      homeUsageDashboardRefreshing.set(false);
    }
  }
}

/** Upstream `useUsageHistory.ts:14-17,102`: 2s debounced refresh after turn completion; no-op while collapsed. */
export function scheduleHomeUsageDashboardRefresh(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  refreshToken?: RefreshTokenFn,
): void {
  if (mode !== "real" || !creds || homeUsageDashboardCollapsed()) return;
  if (homeUsageDebounceTimer !== null) {
    clearTimeout(homeUsageDebounceTimer);
  }
  homeUsageDebounceTimer = setTimeout(() => {
    homeUsageDebounceTimer = null;
    if (homeUsageDashboardCollapsed()) return;
    void refreshHomeUsageDashboardAction(mode, creds, refreshToken);
  }, HOME_USAGE_DEBOUNCE_MS);
}

export async function hydrateSessionTokenTotalsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  serverSessionIds: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds || !serverSessionIds.length) return;
  const { startDate, endDate } = defaultUsageRange(30);
  const res = await fetchPersonalUsageTaskTotals(creds, serverSessionIds, startDate, endDate, refreshToken).catch(
    () => ({ totals: {}, errors: [] }),
  );
  if (Object.keys(res.totals).length > 0) {
    sessionTokenTotalsById.set({ ...sessionTokenTotalsById(), ...res.totals });
  }
}

// ---------------------------------------------------------------------------
// Actions — Skills File Editor & Package Installers
// ---------------------------------------------------------------------------

export async function loadSkillFilesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  skillName: string,
  skillDirPath?: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const resolvedDir = skillDirPath?.trim() || (mode === "demo" ? `/demo/skills/${skillName}` : "");
  inspectedSkillDirPath.set(resolvedDir);
  if (mode === "demo" || !creds) {
    inspectedSkillFiles.set([
      { name: "SKILL.md", kind: "file" },
      { name: "references", kind: "dir" },
    ]);
    inspectedSkillFilePath.set(`${resolvedDir}/SKILL.md`);
    inspectedSkillFileContent.set(`---\nname: ${skillName}\n---\n\n# ${skillName}\nDemo skill instructions.`);
    inspectedSkillFileDirty.set(false);
    return;
  }
  if (!resolvedDir) {
    inspectedSkillFiles.set([]);
    inspectedSkillFilePath.set("");
    inspectedSkillFileContent.set("");
    return;
  }
  const entries = await listSkillFiles(creds, resolvedDir, refreshToken).catch(() => []);
  inspectedSkillFiles.set(entries);
  const firstFile = entries.find((e) => e.name === "SKILL.md") ?? entries.find((e) => e.kind === "file");
  if (firstFile) {
    const filePath = `${resolvedDir.replace(/\/+$/, "")}/${firstFile.name}`;
    const read = await readSkillFile(creds, filePath, false, refreshToken).catch(() => ({ content: "", path: filePath }));
    inspectedSkillFilePath.set(read.path);
    inspectedSkillFileContent.set(read.content);
    inspectedSkillFileDirty.set(false);
  }
}

export async function openSkillFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  fullPath: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    inspectedSkillFilePath.set(fullPath);
    inspectedSkillFileContent.set(`# ${fullPath}\n(Editable skill content in Demo mode)`);
    inspectedSkillFileDirty.set(false);
    return;
  }
  const res = await readSkillFile(creds, fullPath, false, refreshToken);
  inspectedSkillFilePath.set(res.path);
  inspectedSkillFileContent.set(res.content);
  inspectedSkillFileDirty.set(false);
}

export async function saveSkillFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  refreshToken?: RefreshTokenFn,
): Promise<boolean> {
  const path = inspectedSkillFilePath();
  if (!path) return false;
  if (mode === "real" && creds) {
    await writeSkillFile(creds, path, inspectedSkillFileContent(), refreshToken);
  }
  inspectedSkillFileDirty.set(false);
  return true;
}

export async function installSkillPackageAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  input: { archiveBytes: Uint8Array; overwrite: boolean; name?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ ok: boolean; name?: string }> {
  if (mode === "demo" || !creds) {
    return { ok: true, name: input.name || "imported-skill" };
  }
  const res = await installSkillPackage(creds, input, refreshToken);
  return { ok: Boolean(res.installed ?? true), name: res.name ?? input.name };
}

export async function installPluginPackageAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  input: { agent: AgentEngine; archiveBase64: string; overwrite: boolean; name?: string },
  refreshToken?: RefreshTokenFn,
): Promise<{ ok: boolean; name?: string }> {
  if (mode === "demo" || !creds) {
    return { ok: true, name: input.name || "imported-plugin" };
  }
  const res = await installPluginPackage(creds, input, refreshToken);
  return { ok: Boolean(res.installed ?? true), name: res.name ?? input.name };
}

// ---------------------------------------------------------------------------
// Actions — Worktree Restore/Remove, SSH Projects/Secret/Chunks, Git Ignore, Binary Write, Feedback
// ---------------------------------------------------------------------------

export async function probeOrRestoreWorktreeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  name: string,
  apply: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<{ state: "present" | "restorable" | "gone"; branch?: string }> {
  if (mode === "demo" || !creds) {
    const res = { state: apply ? ("present" as const) : ("restorable" as const), branch: `beatrice/${name}` };
    worktreeRestoreProbeStatus.set({ name, ...res });
    return res;
  }
  const res = await worktreeRestore(creds, workdir, name, apply, undefined, refreshToken);
  worktreeRestoreProbeStatus.set({ name, ...res });
  return res;
}

export async function removeManagedWorktreeAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<boolean> {
  if (mode === "demo" || !creds) {
    worktreeRestoreProbeStatus.set(null);
    return true;
  }
  const res = await worktreeRemove(creds, workdir, name, undefined, refreshToken);
  if (res.removed) worktreeRestoreProbeStatus.set(null);
  return res.removed;
}

export async function registerSshProjectAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  host: string,
  dir: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await addSshProjectRpc(creds, host, dir, refreshToken);
  }
}

export async function unregisterSshProjectAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  host: string,
  dir: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await removeSshProjectRpc(creds, host, dir, refreshToken);
  }
}

export async function loadSshHostSecretAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  hostId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ auth?: string; secret?: string }> {
  if (mode === "demo" || !creds) {
    return { auth: "key", secret: "-----BEGIN DEMO KEY-----" };
  }
  return fetchSshHostSecret(creds, hostId, refreshToken);
}

export async function transferSshFileChunkedAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  op:
    | { kind: "read"; host: string; remotePath: string }
    | { kind: "write"; host: string; remotePath: string; bytes: Uint8Array },
  refreshToken?: RefreshTokenFn,
): Promise<{ bytes?: Uint8Array; size?: number }> {
  if (mode === "demo" || !creds) {
    if (op.kind === "read") {
      const sample = new TextEncoder().encode(`# SSH chunk preview: ${op.remotePath}\n`);
      return { bytes: sample, size: sample.length };
    }
    return { size: op.bytes.length };
  }
  if (op.kind === "read") {
    return readSshFileChunked(creds, op.host, op.remotePath, refreshToken);
  }
  await writeSshFileChunked(creds, op.host, op.remotePath, op.bytes, refreshToken);
  return { size: op.bytes.length };
}

export async function writeBinaryWorkspaceFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  relPath: string,
  contentBase64: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ path: string; size: number; written: boolean }> {
  if (mode === "demo" || !creds) {
    return { path: relPath, size: Math.floor((contentBase64.length * 3) / 4), written: true };
  }
  return writeWorkspaceBytes(creds, workdir, relPath, contentBase64, refreshToken);
}

export async function refreshGitIgnoredForWorkspaceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  paths: string[],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (!paths.length) return;
  if (mode === "demo" || !creds) {
    const ignored = paths.filter((p) => p.includes("node_modules") || p.startsWith(".") || p.endsWith(".log"));
    gitIgnoredPathsByWorkspace.set({ ...gitIgnoredPathsByWorkspace(), [workdir]: ignored });
    return;
  }
  const res = await checkGitIgnoredPaths(creds, workdir, paths, undefined, refreshToken).catch(() => ({
    paths: [],
    truncated: false,
  }));
  gitIgnoredPathsByWorkspace.set({ ...gitIgnoredPathsByWorkspace(), [workdir]: res.paths });
}

export async function loadFeedbackIssueDetailAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueNumber: number,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    activeFeedbackIssueDetail.set({
      item: {
        number: issueNumber,
        url: `https://gitlab.internal/beatrice/feedback/-/issues/${issueNumber}`,
        title: `Feedback #${issueNumber}: NSH Web Parity Verification`,
        type: "feature",
        state: "open",
        createdAt: "2026-12-10T09:00:00Z",
        updatedAt: "2026-12-12T03:00:00Z",
        commentCount: 1,
        sources: ["awb-bot"],
        description: "In-app AWB feedback issue detail retrieved via `issue_get` RPC.",
      },
      comments: [
        { id: 1, author: "awb-bot", createdAt: "2026-12-12T03:00:00Z", body: "Verified parity build passed." },
      ],
    });
    return;
  }
  const detail = await fetchFeedbackIssueDetail(creds, issueNumber, refreshToken);
  activeFeedbackIssueDetail.set(detail);
}
