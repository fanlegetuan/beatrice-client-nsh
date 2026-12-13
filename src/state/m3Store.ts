import { Picker, Storage, signal } from "nsh";
import { resetComposerEditorBus } from "../components/new-chat/composerEditorBus";
import type { WorktreeDetectSnapshot } from "../components/new-chat/worktreeQueueModel";
import { reportSilentError } from "./diagnosticsStore";
import { validateAutomationConfig } from "../protocol/capabilityGates";
import {
  DEMO_PERSONAL_SKILLS,
  DEMO_PLUGINS_BY_ENGINE,
  DEMO_SAVEPOINTS,
  DEMO_SOLO_AUTOMATIONS,
} from "../transport/mockScenario";
import type { RefreshTokenFn } from "../transport/nodeClient";
import {
  fetchSubagentSettings,
  fetchSubscriptionUsageWindows,
  installNodeSkill,
  listNodePlugins,
  listNodeSkills,
  saveSubagentSettings,
  savepointCapture,
  savepointChangedPaths,
  savepointDelete,
  savepointList,
  savepointRestore,
  setNodePluginEnabled,
  setNodeSkillEnabled,
  uninstallNodePlugin,
  uninstallNodeSkill,
  uploadWorkspaceFile,
  worktreeBranches,
  worktreeCreate,
  worktreeDetect,
} from "../transport/nodeM3Client";
import type {
  AgentEngine,
  AwbPluginItem,
  AwbSessionCredentials,
  AwbSkillItem,
  ComposerAttachment,
  ConnectionMode,
  SavepointChangedPaths,
  SavepointEntry,
  SoloAutomationItem,
  SoloViewMode,
  SubscriptionUsageWindow,
} from "../transport/types";

export const soloView = signal<SoloViewMode>("chat");
export const showArchivedSessions = signal(false);

// --- Composer Attachments, Slash, Extra Dirs & Remote Project Modal ---
export const composerAttachments = signal<ComposerAttachment[]>([]);
export const composerSlashOpen = signal(false);
export const composerMentionOpen = signal(false);
export const composerExtraDirsOpen = signal(false);
export const composerPaletteFocusIndex = signal(0);
export const addRemoteProjectModalOpen = signal(false);
export const addRemoteProjectBusy = signal(false);
export const referenceDirsByWorkspace = signal<Record<string, string[]>>({});

export const worktreeEnabled = signal(false);
export const worktreeBranch = signal("main");
export const worktreeBranchesList = signal<string[]>(["main"]);
export const worktreeBranchesCurrent = signal<string | null>("main");
export const worktreeBranchesLoading = signal(false);
export const worktreeBranchesFailed = signal(false);
export const worktreeDetectLoading = signal(false);
export const worktreeDetectData = signal<WorktreeDetectSnapshot | null>(null);
export const worktreeCreatingBranch = signal<string | null>(null);
export const worktreeEligible = signal(true);
export const worktreeEligibilityHint = signal<string | null>(null);

// --- Savepoints ---
export const savepointsBySession = signal<Record<string, SavepointEntry[]>>({});
export const savepointPreview = signal<{ commit: string; diff: SavepointChangedPaths } | null>(null);
export const savepointStatusMessage = signal<string | null>(null);

// --- Plugins & Personal Skills ---
export const pluginsByEngine = signal<Record<AgentEngine, AwbPluginItem[]>>({
  "claude-code": [],
  codex: [],
});
export const personalSkills = signal<AwbSkillItem[]>([]);

// --- Solo Automations ---
export const soloAutomations = signal<SoloAutomationItem[]>([]);

// --- Subscription Usage & Personalization ---
export const subscriptionWindowsByEngine = signal<Record<AgentEngine, SubscriptionUsageWindow[]>>({
  "claude-code": [],
  codex: [],
});
export const subagentModel = signal("claude-sonnet-4-6");
export const userSystemPrompt = signal("");
export const memoryEnabled = signal(true);
export const composerSendKey = signal<"enter" | "mod+enter">("enter");
export const notificationsEnabled = signal(true);
export const streamFadeEnabled = signal(true);
/** Upstream useMessageNavRailPreference.ts:20 — defaults to enabled; only non-default override is stored. */
export const messageNavRailEnabled = signal(true);
export const messageNavRailCustomized = signal(false);
/** Upstream HomeUsageDashboard.tsx:44 (`homeUsageDashboard.collapsed`) & useHomeUsageDashboardPreference.ts:17 (`home.usageDashboard.enabled`). */
export const homeUsageDashboardCollapsed = signal(false);
export const homeUsageDashboardEnabled = signal(true);
export const homeUsageDashboardRefreshing = signal(false);

import { scopedStorageKey } from "./persistence";

const AUTOMATIONS_SUFFIX = "automations.v1";
const REF_DIRS_SUFFIX = "refDirs.v1";
const MAX_REF_DIRS_PER_WORKSPACE = 10;

export function addReferenceDirForWorkspace(workspaceRootUri: string, dirPath: string): void {
  const cleanRoot = workspaceRootUri.trim();
  const cleanDir = dirPath.trim();
  if (!cleanRoot || !cleanDir) return;
  const map = referenceDirsByWorkspace();
  const prev = map[cleanRoot] ?? [];
  if (prev.includes(cleanDir) || prev.length >= MAX_REF_DIRS_PER_WORKSPACE) return;
  const nextMap = { ...map, [cleanRoot]: [...prev, cleanDir] };
  referenceDirsByWorkspace.set(nextMap);
  const key = scopedStorageKey(REF_DIRS_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(nextMap)).catch((err) =>
      reportSilentError("state.m3Store.refDirs", err),
    );
  }
}

export function removeReferenceDirForWorkspace(workspaceRootUri: string, dirPath: string): void {
  const cleanRoot = workspaceRootUri.trim();
  if (!cleanRoot) return;
  const map = referenceDirsByWorkspace();
  const prev = map[cleanRoot] ?? [];
  const filtered = prev.filter((p) => p !== dirPath);
  const nextMap = { ...map, [cleanRoot]: filtered };
  referenceDirsByWorkspace.set(nextMap);
  const key = scopedStorageKey(REF_DIRS_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(nextMap)).catch((err) =>
      reportSilentError("state.m3Store.refDirsRemove", err),
    );
  }
}

export function persistSoloAutomations(): void {
  const key = scopedStorageKey(AUTOMATIONS_SUFFIX);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(soloAutomations())).catch((err) => reportSilentError("state.m3Store", err));
}

export async function hydrateAutomationsForAccount(owner: string): Promise<void> {
  const key = scopedStorageKey(AUTOMATIONS_SUFFIX, owner);
  if (!key) {
    soloAutomations.set([]);
    return;
  }
  try {
    const raw = await Storage.getItem(key);
    if (!raw) {
      soloAutomations.set([]);
      return;
    }
    const parsed = JSON.parse(raw) as SoloAutomationItem[];
    soloAutomations.set(Array.isArray(parsed) ? parsed : []);
  } catch {
    soloAutomations.set([]);
  }
}

let personalPrefGeneration = 0;

export function resetM3AccountState(): void {
  personalPrefGeneration += 1;
  worktreeDetectSeq += 1;
  worktreeBranchesSeq += 1;
  soloView.set("chat");
  composerAttachments.set([]);
  resetComposerEditorBus();
  composerSlashOpen.set(false);
  composerMentionOpen.set(false);
  composerExtraDirsOpen.set(false);
  composerPaletteFocusIndex.set(0);
  addRemoteProjectModalOpen.set(false);
  addRemoteProjectBusy.set(false);
  referenceDirsByWorkspace.set({});
  worktreeEnabled.set(false);
  worktreeBranch.set("");
  worktreeBranchesList.set([]);
  worktreeBranchesCurrent.set(null);
  worktreeBranchesLoading.set(false);
  worktreeBranchesFailed.set(false);
  worktreeDetectLoading.set(false);
  worktreeDetectData.set(null);
  worktreeCreatingBranch.set(null);
  worktreeEligible.set(false);
  worktreeEligibilityHint.set(null);
  savepointsBySession.set({});
  savepointPreview.set(null);
  savepointStatusMessage.set(null);
  pluginsByEngine.set({ "claude-code": [], codex: [] });
  personalSkills.set([]);
  soloAutomations.set([]);
  subscriptionWindowsByEngine.set({ "claude-code": [], codex: [] });
  userSystemPrompt.set("");
  memoryEnabled.set(true);
  composerSendKey.set("enter");
  notificationsEnabled.set(true);
  streamFadeEnabled.set(true);
  messageNavRailEnabled.set(true);
  messageNavRailCustomized.set(false);
  homeUsageDashboardCollapsed.set(false);
  homeUsageDashboardEnabled.set(true);
  homeUsageDashboardRefreshing.set(false);
}

/** User-owned worktree toggle preference (upstream WorktreeChipsRow.tsx:9-13). */
export function setWorktreeEnabledPref(next: boolean): void {
  worktreeEnabled.set(next);
  const storageKey = scopedStorageKey("pref.worktreeEnabled");
  if (storageKey) {
    void Storage.setItem(storageKey, next ? "true" : "false").catch((err) =>
      reportSilentError("state.m3Store.worktreeEnabled", err),
    );
  }
}

/** Upstream HomeUsageDashboard.tsx:44,112-118: per-account persisted collapse flag. */
export function setHomeUsageDashboardCollapsed(next: boolean): void {
  homeUsageDashboardCollapsed.set(next);
  const storageKey = scopedStorageKey("pref.homeUsageDashboard.collapsed");
  if (storageKey) {
    void Storage.setItem(storageKey, next ? "1" : "0").catch((err) =>
      reportSilentError("state.m3Store.homeUsageDashboardCollapsed", err),
    );
  }
}

/** Upstream useHomeUsageDashboardPreference.ts:17,39-47: programmatic per-account enabled toggle (defaults true). */
export function setHomeUsageDashboardEnabled(next: boolean): void {
  homeUsageDashboardEnabled.set(next);
  const storageKey = scopedStorageKey("pref.homeUsageDashboard.enabled");
  if (storageKey) {
    void Storage.setItem(storageKey, next ? "true" : "false").catch((err) =>
      reportSilentError("state.m3Store.homeUsageDashboardEnabled", err),
    );
  }
}

export function loadPersonalPrefsFromStorage(explicitOwner?: string): void {
  const gen = ++personalPrefGeneration;
  const readKey = (k: string) => scopedStorageKey(`pref.${k}`, explicitOwner) ?? `beatrice.pref.${k}`;
  const refDirsKey = scopedStorageKey(REF_DIRS_SUFFIX, explicitOwner);
  if (refDirsKey) {
    void Storage.getItem(refDirsKey).then((raw) => {
      if (gen !== personalPrefGeneration) return;
      if (!raw) {
        referenceDirsByWorkspace.set({});
        return;
      }
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const sanitized: Record<string, string[]> = {};
        if (parsed && typeof parsed === "object") {
          for (const [ws, list] of Object.entries(parsed)) {
            if (Array.isArray(list)) {
              sanitized[ws] = list
                .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
                .slice(0, MAX_REF_DIRS_PER_WORKSPACE);
            }
          }
        }
        referenceDirsByWorkspace.set(sanitized);
      } catch {
        referenceDirsByWorkspace.set({});
      }
    });
  } else {
    referenceDirsByWorkspace.set({});
  }
  void Storage.getItem(readKey("worktreeEnabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    worktreeEnabled.set(v === "true");
  });
  void Storage.getItem(readKey("homeUsageDashboard.collapsed")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    homeUsageDashboardCollapsed.set(v === "1");
  });
  void Storage.getItem(readKey("homeUsageDashboard.enabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    homeUsageDashboardEnabled.set(v === "false" ? false : true);
  });
  void Storage.getItem(readKey("userPrompt")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    userSystemPrompt.set(typeof v === "string" ? v : "");
  });
  void Storage.getItem(readKey("memoryEnabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    memoryEnabled.set(v === "false" ? false : true);
  });
  void Storage.getItem(readKey("composerSendKey")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    composerSendKey.set(v === "mod+enter" ? "mod+enter" : "enter");
  });
  void Storage.getItem(readKey("notificationsEnabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    notificationsEnabled.set(v === "false" ? false : true);
  });
  void Storage.getItem(readKey("streamFadeEnabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    streamFadeEnabled.set(v === "false" ? false : true);
  });
  void Storage.getItem(readKey("messageNavRailEnabled")).then((v) => {
    if (gen !== personalPrefGeneration) return;
    if (v === "false") {
      messageNavRailEnabled.set(false);
      messageNavRailCustomized.set(true);
    } else if (v === "true") {
      messageNavRailEnabled.set(true);
      messageNavRailCustomized.set(true);
    } else {
      messageNavRailEnabled.set(true);
      messageNavRailCustomized.set(false);
    }
  });
}

export function setPersonalPref(
  key:
    | "userPrompt"
    | "memoryEnabled"
    | "composerSendKey"
    | "notificationsEnabled"
    | "streamFadeEnabled"
    | "messageNavRailEnabled",
  value: string,
): void {
  if (key === "userPrompt") userSystemPrompt.set(value);
  else if (key === "memoryEnabled") memoryEnabled.set(value === "true");
  else if (key === "composerSendKey" && (value === "enter" || value === "mod+enter")) {
    composerSendKey.set(value);
  } else if (key === "notificationsEnabled") notificationsEnabled.set(value === "true");
  else if (key === "streamFadeEnabled") streamFadeEnabled.set(value === "true");
  else if (key === "messageNavRailEnabled") {
    const enabled = value !== "false";
    messageNavRailEnabled.set(enabled);
    messageNavRailCustomized.set(!enabled);
    const storageKey = scopedStorageKey(`pref.${key}`) ?? `beatrice.pref.${key}`;
    if (enabled) {
      // Upstream Rule 20 (useMessageNavRailPreference.ts:69): resetting to system default removes override key.
      void Storage.removeItem(storageKey).catch((err) => reportSilentError("state.m3Store#3", err));
    } else {
      void Storage.setItem(storageKey, "false").catch((err) => reportSilentError("state.m3Store#4", err));
    }
    return;
  }
  const storageKey = scopedStorageKey(`pref.${key}`) ?? (key === "composerSendKey" || key === "notificationsEnabled" || key === "streamFadeEnabled" ? `beatrice.pref.${key}` : null);
  if (storageKey) {
    void Storage.setItem(storageKey, value).catch((err) => reportSilentError("state.m3Store#2", err));
  }
}

export function seedDemoM3State(): void {
  soloView.set("chat");
  composerAttachments.set([]);
  worktreeEnabled.set(false);
  worktreeBranch.set("main");
  worktreeBranchesList.set(["main", "feat/nsh-parity", "release/v0.2"]);
  worktreeBranchesCurrent.set("main");
  worktreeBranchesLoading.set(false);
  worktreeBranchesFailed.set(false);
  worktreeDetectLoading.set(false);
  worktreeDetectData.set({
    gitInstalled: true,
    isGitRepo: true,
    isInsideWorktree: false,
    currentBranch: "main",
    repoRoot: "awb://beatrice-client-nsh",
  });
  worktreeCreatingBranch.set(null);
  worktreeEligible.set(true);
  worktreeEligibilityHint.set(null);
  savepointsBySession.set({ ...DEMO_SAVEPOINTS });
  savepointPreview.set(null);
  pluginsByEngine.set({
    "claude-code": [...DEMO_PLUGINS_BY_ENGINE["claude-code"]],
    codex: [...DEMO_PLUGINS_BY_ENGINE.codex],
  });
  personalSkills.set([...DEMO_PERSONAL_SKILLS]);
  soloAutomations.set([...DEMO_SOLO_AUTOMATIONS]);
  subscriptionWindowsByEngine.set({
    "claude-code": [
      { label: "5 小时窗口", utilization: 24, resetsAt: "2 小时后重置" },
      { label: "7 天窗口", utilization: 18, resetsAt: "5 天后重置" },
    ],
    codex: [{ label: "Codex 5 小时窗口", utilization: 12, resetsAt: "3 小时后重置" }],
  });
}

export async function refreshM3RealState(
  creds: AwbSessionCredentials,
  workspaceRootUri: string,
  refreshToken: RefreshTokenFn,
): Promise<void> {
  const [ccPlugins, cxPlugins, skills, ccWin, cxWin, subCfg] = await Promise.all([
    listNodePlugins(creds, "claude-code", refreshToken).catch(() => []),
    listNodePlugins(creds, "codex", refreshToken).catch(() => []),
    listNodeSkills(creds, "claude-code", workspaceRootUri, refreshToken).catch(() => []),
    fetchSubscriptionUsageWindows(creds, "claude-code", refreshToken),
    fetchSubscriptionUsageWindows(creds, "codex", refreshToken),
    fetchSubagentSettings(creds, refreshToken),
  ]);
  pluginsByEngine.set({ "claude-code": ccPlugins, codex: cxPlugins });
  personalSkills.set(skills);
  subscriptionWindowsByEngine.set({ "claude-code": ccWin, codex: cxWin });
  if (subCfg.defaultModel) subagentModel.set(subCfg.defaultModel);
  await refreshWorktreeForWorkspace("real", creds, workspaceRootUri, refreshToken);
}

let worktreeDetectSeq = 0;
let worktreeBranchesSeq = 0;

export async function refreshWorktreeBranchesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const bSeq = ++worktreeBranchesSeq;
  if (!workdir || workdir.startsWith("ssh://") || workdir === "awb://default") return;
  if (mode === "demo" || !creds) {
    worktreeBranchesLoading.set(false);
    worktreeBranchesFailed.set(false);
    worktreeBranchesList.set(["main", "feat/nsh-parity", "release/v0.2"]);
    worktreeBranchesCurrent.set("main");
    if (!worktreeBranch()) worktreeBranch.set("main");
    return;
  }
  worktreeBranchesLoading.set(true);
  worktreeBranchesFailed.set(false);
  try {
    const br = await worktreeBranches(creds, workdir, refreshToken);
    if (bSeq !== worktreeBranchesSeq) return;
    worktreeBranchesList.set(br.branches);
    worktreeBranchesCurrent.set(br.current || null);
    if (!worktreeBranch() && br.current) worktreeBranch.set(br.current);
    worktreeBranchesFailed.set(false);
  } catch (err) {
    if (bSeq !== worktreeBranchesSeq) return;
    reportSilentError("m3Store.worktreeBranches", err);
    worktreeBranchesFailed.set(true);
  } finally {
    if (bSeq === worktreeBranchesSeq) {
      worktreeBranchesLoading.set(false);
    }
  }
}

export async function refreshWorktreeForWorkspace(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  // Render fence (upstream WorktreeChipsRow / useWorktreeQueries): clear previous workspace snapshot
  // before probing the newly selected directory so stale branches/detectData never leak across repos.
  const seq = ++worktreeDetectSeq;
  worktreeBranchesSeq += 1;
  worktreeDetectData.set(null);
  worktreeBranch.set("");
  worktreeBranchesList.set([]);
  worktreeBranchesCurrent.set(null);
  worktreeBranchesFailed.set(false);
  worktreeBranchesLoading.set(false);

  if (!workdir || workdir.startsWith("ssh://") || workdir === "awb://default") {
    worktreeDetectLoading.set(false);
    worktreeEligible.set(false);
    worktreeEligibilityHint.set(
      workdir.startsWith("ssh://") ? "SSH 远端工作区不支持托管 Worktree" : "默认对话不支持 Worktree",
    );
    return;
  }
  if (mode === "demo" || !creds) {
    worktreeDetectLoading.set(false);
    worktreeDetectData.set({
      gitInstalled: true,
      isGitRepo: true,
      isInsideWorktree: false,
      currentBranch: "main",
      repoRoot: workdir,
    });
    worktreeEligible.set(true);
    worktreeEligibilityHint.set(null);
    worktreeBranchesList.set(["main", "feat/nsh-parity", "release/v0.2"]);
    worktreeBranchesCurrent.set("main");
    worktreeBranch.set("main");
    worktreeBranchesFailed.set(false);
    return;
  }
  worktreeDetectLoading.set(true);
  try {
    const det = await worktreeDetect(creds, workdir, refreshToken);
    if (seq !== worktreeDetectSeq) return;
    const ok = det.gitInstalled && det.isGitRepo && !det.isInsideWorktree;
    worktreeDetectData.set({
      gitInstalled: det.gitInstalled,
      isGitRepo: det.isGitRepo,
      isInsideWorktree: det.isInsideWorktree,
      currentBranch: null,
      repoRoot: det.repoRel ? `${workdir}/${det.repoRel}` : ok ? workdir : null,
    });
    worktreeEligible.set(ok);
    worktreeEligibilityHint.set(ok ? null : "当前目录不是可新建 Worktree 的 Git 仓库");
    if (ok) {
      await refreshWorktreeBranchesAction(mode, creds, workdir, refreshToken);
      if (seq !== worktreeDetectSeq) return;
      const curBranch = worktreeBranchesCurrent();
      if (curBranch) {
        worktreeDetectData.set({
          gitInstalled: det.gitInstalled,
          isGitRepo: det.isGitRepo,
          isInsideWorktree: det.isInsideWorktree,
          currentBranch: curBranch,
          repoRoot: det.repoRel ? `${workdir}/${det.repoRel}` : workdir,
        });
      }
    }
  } catch (err) {
    if (seq !== worktreeDetectSeq) return;
    worktreeDetectData.set(null);
    worktreeEligible.set(false);
    worktreeEligibilityHint.set(err instanceof Error ? err.message : "Worktree detect failed");
  } finally {
    if (seq === worktreeDetectSeq) {
      worktreeDetectLoading.set(false);
    }
  }
}

export async function createManagedWorktreeForSession(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<{ branch: string; rel: string }> {
  const source = worktreeBranch() || "main";
  if (mode === "demo" || !creds) {
    const slug = `${source}-${String(Date.now()).slice(-4)}`;
    return { branch: `beatrice/${slug}`, rel: `.beatrice-worktrees/${slug}` };
  }
  const created = await worktreeCreate(creds, workdir, source, refreshToken);
  return { branch: created.branch, rel: created.rel };
}

export async function attachLocalFilesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const picked = await Picker.pickFiles({ multiple: true }).catch(() => []);
  if (!picked.length) return;
  for (const item of picked) {
    if (!item.file || item.status === "tooLarge") continue;
    const buf = new Uint8Array(await item.file.arrayBuffer());
    if (mode === "demo" || !creds) {
      composerAttachments.update((list) => [
        ...list,
        {
          id: `att-${Date.now()}-${item.name}`,
          name: item.name,
          remotePath: `uploads/${item.name}`,
          size: item.size,
          mimeType: item.type,
        },
      ]);
    } else {
      const uploaded = await uploadWorkspaceFile(
        creds,
        workdir,
        item.name,
        buf,
        item.type,
        refreshToken,
      );
      composerAttachments.update((list) => [...list, uploaded]);
    }
  }
}

export async function togglePluginAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  engine: AgentEngine,
  name: string,
  enabled: boolean,
  marketplace?: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  pluginsByEngine.update((prev) => ({
    ...prev,
    [engine]: prev[engine].map((p) => (p.name === name ? { ...p, enabled } : p)),
  }));
  if (mode === "real" && creds) {
    await setNodePluginEnabled(creds, engine, name, enabled, marketplace, refreshToken);
  }
}

export async function uninstallPluginAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  engine: AgentEngine,
  name: string,
  marketplace?: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  pluginsByEngine.update((prev) => ({
    ...prev,
    [engine]: prev[engine].filter((p) => p.name !== name),
  }));
  if (mode === "real" && creds) {
    await uninstallNodePlugin(creds, engine, name, marketplace, refreshToken);
  }
}

export async function installSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  name: string,
  content: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const cleanName = name.trim();
  if (!cleanName || !content.trim()) return;
  if (mode === "real" && creds) {
    await installNodeSkill(creds, cleanName, content, refreshToken);
  }
  const next: AwbSkillItem = {
    name: cleanName,
    scope: "user",
    description: content.split("\n").find((l) => l.trim() && !l.startsWith("#")) ?? "Custom Skill",
    content,
    enabled: true,
  };
  personalSkills.update((prev) => [next, ...prev.filter((s) => s.name !== cleanName)]);
}

export async function toggleSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  name: string,
  enabled: boolean,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  personalSkills.update((prev) => prev.map((s) => (s.name === name ? { ...s, enabled } : s)));
  if (mode === "real" && creds) {
    await setNodeSkillEnabled(creds, name, enabled, refreshToken);
  }
}

export async function uninstallSkillAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  name: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  personalSkills.update((prev) => prev.filter((s) => s.name !== name));
  if (mode === "real" && creds) {
    await uninstallNodeSkill(creds, name, refreshToken);
  }
}

export function createAutomationAction(input: {
  name: string;
  workspaceUri: string;
  engine: AgentEngine;
  mode: "agent" | "script";
  fastMode?: boolean;
  cron: string;
  prompt: string;
}): { ok: true } | { ok: false; error: string } {
  const check = validateAutomationConfig(input);
  if (!check.ok) return check;
  const item: SoloAutomationItem = {
    id: `auto-${Date.now()}`,
    name: input.name.trim(),
    workspaceUri: input.workspaceUri,
    engine: check.engine,
    mode: input.mode,
    ...(input.mode === "agent" && input.fastMode === true ? { fastMode: true } : {}),
    cron: input.cron.trim(),
    prompt: input.prompt.trim(),
    enabled: true,
    lastRunAt: "未执行",
  };
  soloAutomations.update((prev) => [item, ...prev]);
  persistSoloAutomations();
  return { ok: true };
}

export async function loadSavepointsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  sessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode !== "real" || !creds || !workdir || workdir.startsWith("ssh://")) return;
  try {
    const list = await savepointList(creds, workdir, sessionId, refreshToken);
    savepointsBySession.update((map) => ({ ...map, [sessionId]: list }));
  } catch {
    // Best effort on session switch
  }
}

export async function captureSavepointAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  sessionId: string,
  label: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const cleanLabel = label.trim() || `手动快照 ${new Date().toLocaleTimeString()}`;
  if (mode === "demo" || !creds) {
    const entry: SavepointEntry = {
      commit: `sp-${Math.random().toString(16).slice(2, 9)}`,
      kind: "manual",
      label: cleanLabel,
      created_at: "刚刚",
    };
    savepointsBySession.update((map) => ({
      ...map,
      [sessionId]: [entry, ...(map[sessionId] ?? [])],
    }));
    savepointStatusMessage.set(`已创建快照：${cleanLabel}`);
    return;
  }
  const entry = await savepointCapture(creds, workdir, sessionId, cleanLabel, refreshToken);
  const refreshed = await savepointList(creds, workdir, sessionId, refreshToken);
  savepointsBySession.update((map) => ({ ...map, [sessionId]: refreshed.length ? refreshed : [entry] }));
  savepointStatusMessage.set(`已创建快照：${cleanLabel}`);
}

export async function previewSavepointAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  commit: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) {
    savepointPreview.set({
      commit,
      diff: { paths: ["src/features/solo/SoloWorkspace.tsx", "src/state/m3Store.ts"], insertions: 18, deletions: 4 },
    });
    return;
  }
  const diff = await savepointChangedPaths(creds, workdir, commit, refreshToken);
  savepointPreview.set({ commit, diff });
}

export async function restoreSavepointAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  sessionId: string,
  commit: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await savepointRestore(creds, workdir, sessionId, commit, refreshToken);
  }
  savepointPreview.set(null);
  savepointStatusMessage.set(`工作区已回退至快照 ${commit}`);
}

export async function deleteSavepointAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  workdir: string,
  sessionId: string,
  commit: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await savepointDelete(creds, workdir, sessionId, commit, refreshToken);
  }
  savepointsBySession.update((map) => ({
    ...map,
    [sessionId]: (map[sessionId] ?? []).filter((sp) => sp.commit !== commit),
  }));
  if (savepointPreview()?.commit === commit) {
    savepointPreview.set(null);
  }
  savepointStatusMessage.set(`已删除快照 ${commit}`);
}

export async function updateSubagentModelAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  model: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  subagentModel.set(model);
  if (mode === "real" && creds) {
    await saveSubagentSettings(creds, { defaultModel: model }, refreshToken).catch((err) => reportSilentError("state.m3Store#3", err));
  }
}
