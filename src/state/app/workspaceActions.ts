import { closeLiveAgent, ensureServerCwd, setLivePermissionMode } from "../../agent/agentManager";
import { currentLocale } from "../../i18n";
import { awbServerWorkdir, buildSshProjectWorkingDir, parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import { loadAndAckFeedbackUpdatesAction, manageSquadSkillTemplateSpaceP2Action } from "../teamP2Store";
import { refreshPersonalAndNodeUsageAction, refreshSubscriptionQuotasAction } from "../p2NodeStore";
import { removeSshProjectRpc } from "../../transport/nodeP2Client";
import { DEMO_FILE_CONTENTS, DEMO_FS_TREE, DEMO_QUOTA, DEMO_REVIEW_EVIDENCE } from "../../transport/mockScenario";
import {
  addSshHost,
  createNodeWorkspace,
  deleteNodeWorkspace,
  fetchQuotaStatus,
  fetchReviewEvidence,
  listSshHosts,
  listWorkspaceDir,
  readWorkspaceFile,
  removeSshHost,
  setNodeSessionEngine,
} from "../../transport/nodeClient";
import {
  allocateUniqueWorkspaceName,
  execWorkspaceGit,
  fetchWorkspaceGitStatus,
  importFilesIntoNewWorkspace,
  testSshHost,
  uploadClientLogs,
  type ImportedFilePayload,
} from "../../transport/nodeM3Client";
import {
  clientLogs,
  lastUploadCode,
  recordClientLog,
  reportSilentError,
  uploadDiagnosticsBusy,
} from "../diagnosticsStore";
import {
  attachLocalFilesAction,
  captureSavepointAction,
  deleteSavepointAction,
  loadSavepointsAction,
  previewSavepointAction,
  refreshWorktreeForWorkspace,
  restoreSavepointAction,
  showArchivedSessions,
  soloView,
} from "../m3Store";
import { fetchPersonalUsageHistory } from "../../transport/teamClient";
import { accountNamespace, deletePersistedRealSession, persistSshWorkspaces } from "../persistence";
import type { AgentEngine, PermissionMode, SoloSessionItem, SoloWorkspaceItem } from "../../transport/types";
import {
  type SettingsTabId,
  getNativeStore,
  credentials,
  connectionMode,
  settingsOpen,
  settingsTab,
  sidebarSearchQuery,
  collapsedWorkspaceIds,
  capabilitiesByEngine,
  quotaStatus,
  usageHistorySummary,
  sshHosts,
  workspaces,
  activeWorkspaceId,
  sessions,
  activeSessionId,
  messagesBySession,
  interruptedCandidates,
  activeWorkspace,
  activeSession,
  reviewEvidence,
  gitStatusFiles,
  filesDirPath,
  filesEntries,
  selectedFilePath,
  selectedFileContent,
  realPersister,
  syncRealPersistence,
  refreshCurrentCredentials,
} from "./coreSignals";

export function openSettingsAt(tab: SettingsTabId): void {
  settingsTab.set(tab);
  const mode = connectionMode();
  const creds = credentials();
  if (tab === "usage") {
    void loadUsageSummary();
    void refreshSubscriptionQuotasAction(mode, creds, false, refreshCurrentCredentials);
    void refreshPersonalAndNodeUsageAction(mode, creds, 30, refreshCurrentCredentials);
  } else if (tab === "account") {
    void manageSquadSkillTemplateSpaceP2Action(
      mode,
      creds,
      { kind: "profile-load" },
      refreshCurrentCredentials,
    ).catch((err) => reportSilentError("settings.profileLoad", err));
  } else if (tab === "about") {
    void loadAndAckFeedbackUpdatesAction(mode, creds, undefined, refreshCurrentCredentials).catch(
      (err) => reportSilentError("settings.feedbackLoad", err),
    );
  }
  settingsOpen.set(true);
}

export function selectWorkspace(id: string): void {
  soloView.set("chat");
  activeWorkspaceId.set(id);
  collapsedWorkspaceIds.update((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
  const matching = sessions().find((s) => s.workspaceId === id && !s.archived);
  if (matching) {
    activeSessionId.set(matching.id);
  } else {
    createSoloSession(id);
  }
  void navigateFilesDir("");
  void refreshReviewEvidence();
  void refreshActiveWorktreeInfo();
  const ws = workspaces().find((w) => w.id === id);
  const sess = activeSession();
  if (ws && sess) {
    void loadSavepointsAction(
      connectionMode(),
      credentials(),
      ws.rootUri,
      sess.serverSessionId || sess.id,
      refreshCurrentCredentials,
    );
  }
}

export function selectSoloSession(sessionId: string): void {
  const target = sessions().find((s) => s.id === sessionId);
  if (!target) return;
  soloView.set("chat");
  const changedWorkspace = target.workspaceId !== activeWorkspaceId();
  activeSessionId.set(target.id);
  if (changedWorkspace) {
    activeWorkspaceId.set(target.workspaceId);
    collapsedWorkspaceIds.update((prev) =>
      prev[target.workspaceId] ? { ...prev, [target.workspaceId]: false } : prev,
    );
    void navigateFilesDir("");
    void refreshReviewEvidence();
    void refreshActiveWorktreeInfo();
  }
  const ws = workspaces().find((w) => w.id === target.workspaceId);
  if (ws) {
    void loadSavepointsAction(
      connectionMode(),
      credentials(),
      ws.rootUri,
      target.serverSessionId || target.id,
      refreshCurrentCredentials,
    );
  }
}

export function sessionsForWorkspace(workspaceId: string): SoloSessionItem[] {
  const q = sidebarSearchQuery().trim().toLowerCase();
  const includeArchived = showArchivedSessions();
  return sessions()
    .filter((s) => s.workspaceId === workspaceId)
    .filter((s) => includeArchived || !s.archived)
    .filter((s) => !q || s.title.toLowerCase().includes(q) || s.model.toLowerCase().includes(q))
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
}

export function pinnedSessionsList(): SoloSessionItem[] {
  const q = sidebarSearchQuery().trim().toLowerCase();
  const includeArchived = showArchivedSessions();
  return sessions()
    .filter((s) => s.pinned && (includeArchived || !s.archived))
    .filter((s) => !q || s.title.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function createSoloSessionInWorkspace(workspaceId: string): void {
  soloView.set("chat");
  activeWorkspaceId.set(workspaceId);
  collapsedWorkspaceIds.update((prev) =>
    prev[workspaceId] ? { ...prev, [workspaceId]: false } : prev,
  );
  createSoloSession(workspaceId);
}

export async function createWorkspace(name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds) return;
    const item = await createNodeWorkspace(creds, clean, refreshCurrentCredentials);
    workspaces.set([item, ...workspaces().filter((w) => w.id !== item.id)]);
    selectWorkspace(item.id);
    return;
  }
  const item: SoloWorkspaceItem = {
    id: clean,
    name: clean,
    kind: "awb",
    rootUri: `awb://${clean}`,
    updatedAt: Date.now(),
  };
  workspaces.set([item, ...workspaces().filter((w) => w.id !== item.id)]);
  selectWorkspace(item.id);
}

/** Creates a uniquely named workspace from selected archive/files (extracting `.zip` on Execution Node). */
export async function importWorkspaceFromFilesAction(
  rawName: string,
  files: ReadonlyArray<ImportedFilePayload>,
): Promise<{ workspace: string; uploadedCount: number; extractedCount: number }> {
  const existing = workspaces().map((w) => w.name);
  const uniqueName = allocateUniqueWorkspaceName(rawName, existing);
  const creds = credentials();

  if (connectionMode() === "real" && creds) {
    const res = await importFilesIntoNewWorkspace(
      creds,
      uniqueName,
      files,
      createWorkspace,
      refreshCurrentCredentials,
    );
    createSoloSessionInWorkspace(res.workspace);
    recordClientLog(
      "info",
      "workspace-import",
      `Imported workspace=${res.workspace} files=${res.uploadedCount} extracted=${res.extractedCount}`,
    );
    return res;
  }

  await createWorkspace(uniqueName);
  createSoloSessionInWorkspace(uniqueName);
  const extractedCount = files.some((f) => f.name.toLowerCase().endsWith(".zip")) ? Math.max(files.length, 3) : files.length;
  recordClientLog(
    "info",
    "workspace-import",
    `Demo imported workspace=${uniqueName} files=${files.length}`,
  );
  return {
    workspace: uniqueName,
    uploadedCount: files.length,
    extractedCount,
  };
}

/** Uploads sanitized client diagnostics logs and returns the tracking code. */
export async function uploadDiagnosticsLogsAction(): Promise<{
  uploadCode: string;
  records: number;
  day: string;
}> {
  uploadDiagnosticsBusy.set(true);
  try {
    recordClientLog("info", "diagnostics", "Uploading sanitized diagnostics bundle");
    const logs = clientLogs().map((entry) => ({
      ts: entry.ts,
      level: entry.level,
      scope: entry.scope,
      message: entry.message,
    }));
    const meta: Record<string, string | number> = {
      app: "beatrice-nsh",
      mode: connectionMode(),
      locale: currentLocale(),
      workspaceCount: workspaces().length,
      sessionCount: sessions().length,
    };
    const creds = credentials();
    if (connectionMode() === "real" && creds) {
      const res = await uploadClientLogs(creds, { meta, logs }, refreshCurrentCredentials);
      lastUploadCode.set(res.uploadCode);
      return res;
    }
    const day = new Date().toISOString().slice(0, 10);
    const code = `DEMO-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    lastUploadCode.set(code);
    return { uploadCode: code, records: logs.length, day };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordClientLog("error", "diagnostics", `Upload failed: ${msg}`);
    throw err;
  } finally {
    uploadDiagnosticsBusy.set(false);
  }
}

export function addSshProject(host: string, dir: string): void {
  const rootUri = buildSshProjectWorkingDir(host, dir);
  const id = `ssh-${host}-${Date.now()}`;
  const item: SoloWorkspaceItem = {
    id,
    name: rootUri,
    kind: "ssh",
    rootUri,
    updatedAt: Date.now(),
  };
  workspaces.set([item, ...workspaces()]);
  selectWorkspace(item.id);
  syncRealPersistence();
}

export function createSoloSession(workspaceId?: string): void {
  soloView.set("chat");
  const wsId = workspaceId ?? activeWorkspace()?.id ?? "ws-beatrice";
  const defaultModel = capabilitiesByEngine()["claude-code"]?.defaultModel || "claude-sonnet-4-6";
  const next: SoloSessionItem = {
    id: `sess-${Date.now()}`,
    workspaceId: wsId,
    title: currentLocale() === "zh-CN" ? `新会话 ${sessions().length + 1}` : `Session ${sessions().length + 1}`,
    engine: "claude-code",
    model: defaultModel,
    permissionMode: "default",
    pinned: false,
    updatedAt: Date.now(),
  };
  sessions.set([next, ...sessions()]);
  activeSessionId.set(next.id);
  messagesBySession.set({ ...messagesBySession(), [next.id]: [] });
  syncRealPersistence(next.id);
}

export function togglePinSession(sessionId: string): void {
  sessions.set(
    sessions().map((s) => (s.id === sessionId ? { ...s, pinned: !s.pinned } : s)),
  );
  syncRealPersistence(sessionId);
}

export function archiveSoloSession(sessionId: string, archived = true): void {
  sessions.set(
    sessions().map((s) => (s.id === sessionId ? { ...s, archived, updatedAt: Date.now() } : s)),
  );
  if (archived && activeSessionId() === sessionId) {
    const next = sessions().find((s) => s.id !== sessionId && !s.archived);
    if (next) activeSessionId.set(next.id);
  }
  syncRealPersistence(sessionId);
}

export function deleteSoloSession(sessionId: string): void {
  const remaining = sessions().filter((s) => s.id !== sessionId);
  const nextMsgs = { ...messagesBySession() };
  delete nextMsgs[sessionId];
  sessions.set(remaining);
  messagesBySession.set(nextMsgs);
  if (connectionMode() === "real" && credentials()) {
    const owner = accountNamespace(credentials()!);
    realPersister.cancel();
    deletePersistedRealSession(owner, getNativeStore(), sessionId, remaining, nextMsgs);
    persistSshWorkspaces(owner, workspaces());
  }
  if (activeSessionId() === sessionId) {
    const next = sessions().find((s) => !s.archived);
    if (next) activeSessionId.set(next.id);
    else createSoloSession(activeWorkspaceId() || "ws-beatrice");
  }
}

export function setSessionGoal(
  sessionId: string,
  objective: string | null,
  status: "active" | "achieved" | "paused" = "active",
): void {
  sessions.set(
    sessions().map((s) =>
      s.id === sessionId
        ? {
            ...s,
            goal: objective && objective.trim() ? { objective: objective.trim(), status, updatedAt: Date.now() } : null,
          }
        : s,
    ),
  );
  syncRealPersistence(sessionId);
}

export function setSessionEffort(effort: string): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(sessions().map((s) => (s.id === sess.id ? { ...s, effort } : s)));
  syncRealPersistence(sess.id);
}

export function toggleSessionFastMode(): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(sessions().map((s) => (s.id === sess.id ? { ...s, fastMode: !s.fastMode } : s)));
  syncRealPersistence(sess.id);
}

export async function attachFilesToComposer(): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  const targetUri = awbServerWorkdir(ws.rootUri);
  if (connectionMode() === "real" && credentials() && ws.kind === "ssh") {
    await ensureServerCwd(credentials()!, ws.rootUri, "", refreshCurrentCredentials).catch((err) =>
      reportSilentError("solo.ensureServerCwd", err),
    );
  }
  await attachLocalFilesAction(connectionMode(), credentials(), targetUri, refreshCurrentCredentials);
}

export async function refreshActiveWorktreeInfo(): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await refreshWorktreeForWorkspace(connectionMode(), credentials(), ws.rootUri, refreshCurrentCredentials);
}

export async function captureActiveSavepoint(label: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await captureSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.serverSessionId || sess.id,
    label,
    refreshCurrentCredentials,
  );
}

export async function previewActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  if (!ws) return;
  await previewSavepointAction(connectionMode(), credentials(), ws.rootUri, commit, refreshCurrentCredentials);
}

export async function deleteWorkspaceAction(workspaceId: string): Promise<void> {
  const target = workspaces().find((w) => w.id === workspaceId);
  if (!target) return;
  if (connectionMode() === "real" && credentials()) {
    if (target.kind === "awb") {
      await deleteNodeWorkspace(credentials()!, target.name, refreshCurrentCredentials);
    } else if (target.kind === "ssh") {
      const parsed = parseSshProjectWorkingDir(target.rootUri);
      if (parsed) {
        await removeSshProjectRpc(credentials()!, parsed.host, parsed.dir, refreshCurrentCredentials).catch(
          (err) => reportSilentError("workspace.removeSshProject", err),
        );
      }
    }
  }
  const remaining = workspaces().filter((w) => w.id !== workspaceId);
  workspaces.set(remaining);
  sessions.set(sessions().filter((s) => s.workspaceId !== workspaceId));
  if (activeWorkspaceId() === workspaceId) {
    const nextWs = remaining[0];
    if (nextWs) {
      selectWorkspace(nextWs.id);
    } else {
      activeWorkspaceId.set("");
    }
  }
  syncRealPersistence();
  recordClientLog("info", "workspace", `Deleted workspace=${target.name}`);
}

export async function deleteActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await deleteSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.serverSessionId || sess.id,
    commit,
    refreshCurrentCredentials,
  );
}

export async function switchWorkspaceGitBranch(branch: string): Promise<{ ok: boolean; message: string }> {
  const clean = branch.trim();
  const ws = activeWorkspace();
  if (!clean || !ws) return { ok: false, message: "无效分支名" };
  if (ws.kind === "ssh" || ws.rootUri.startsWith("ssh://")) {
    return { ok: false, message: "SSH 远端工作区不支持本地 Git 分支切换" };
  }
  if (connectionMode() === "demo" || !credentials()) {
    reviewEvidence.update((ev) => ({ ...ev, branch: clean }));
    return { ok: true, message: `已切换分支至 ${clean}` };
  }
  const res = await execWorkspaceGit(
    credentials()!,
    ws.rootUri,
    ["checkout", clean],
    refreshCurrentCredentials,
  );
  if (res.exitCode !== 0) {
    return { ok: false, message: res.stderr || `git checkout ${clean} 失败 (${res.exitCode})` };
  }
  await refreshReviewEvidence();
  return { ok: true, message: `已切换分支至 ${clean}` };
}

export function dismissInterruptedCandidate(sessionId: string): void {
  interruptedCandidates.update((list) => list.filter((c) => c.sessionId !== sessionId));
}

export function dismissAllInterruptedCandidates(): void {
  interruptedCandidates.set([]);
}

export async function restoreActiveSavepoint(commit: string): Promise<void> {
  const ws = activeWorkspace();
  const sess = activeSession();
  if (!ws || !sess) return;
  await restoreSavepointAction(
    connectionMode(),
    credentials(),
    ws.rootUri,
    sess.serverSessionId || sess.id,
    commit,
    refreshCurrentCredentials,
  );
}

export async function testSshHostConnection(hostId: string): Promise<{ ok: boolean; message: string }> {
  if (connectionMode() === "demo" || !credentials()) {
    return { ok: true, message: `SSH 主机 ${hostId} 连通性验证通过（18ms）` };
  }
  try {
    const res = await testSshHost(credentials()!, hostId, refreshCurrentCredentials);
    return { ok: res.ok, message: res.message || (res.ok ? `连接成功 (${res.latencyMs ?? 0}ms)` : "连接失败") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export function renameSession(sessionId: string, title: string): void {
  const clean = title.trim();
  if (!clean) return;
  sessions.set(sessions().map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
  syncRealPersistence(sessionId);
}

export function setSessionEngine(engine: AgentEngine): void {
  const sess = activeSession();
  if (!sess || sess.engine === engine) return;
  const model =
    capabilitiesByEngine()[engine]?.defaultModel ??
    (engine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6");
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id
        ? { ...item, engine, model, resumeId: undefined, updatedAt: Date.now() }
        : item,
    ),
  );
  syncRealPersistence(sess.id);
  void closeLiveAgent(sess.id);
  if (connectionMode() === "real" && sess.serverSessionId && credentials()) {
    void setNodeSessionEngine(
      credentials()!,
      sess.serverSessionId,
      engine,
      refreshCurrentCredentials,
    ).catch((err) => reportSilentError("solo.setSessionEngine", err));
  }
}

export function setSessionModel(model: string): void {
  const sess = activeSession();
  if (!sess || !model.trim()) return;
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id ? { ...item, model: model.trim(), updatedAt: Date.now() } : item,
    ),
  );
  syncRealPersistence(sess.id);
}

export function setSessionPermissionMode(permissionMode: PermissionMode): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(
    sessions().map((item) =>
      item.id === sess.id ? { ...item, permissionMode, updatedAt: Date.now() } : item,
    ),
  );
  syncRealPersistence(sess.id);
  if (connectionMode() === "real") {
    void setLivePermissionMode(sess.id, permissionMode);
  }
}

export async function navigateFilesDir(relPath: string): Promise<void> {
  const clean = relPath.replace(/^\/+|\/+$/g, "");
  filesDirPath.set(clean);
  if (connectionMode() === "demo") {
    filesEntries.set([...(DEMO_FS_TREE[clean] ?? [])]);
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const entries = await listWorkspaceDir(creds, ws.rootUri, clean, refreshCurrentCredentials);
    filesEntries.set(entries);
  } catch {
    filesEntries.set([]);
  }
}

export async function openWorkspaceFile(relPath: string): Promise<void> {
  selectedFilePath.set(relPath);
  if (connectionMode() === "demo") {
    selectedFileContent.set(
      DEMO_FILE_CONTENTS[relPath] ?? `// Preview of ${relPath}\n(Simulated workspace file in Demo mode)`,
    );
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const file = await readWorkspaceFile(creds, ws.rootUri, relPath, refreshCurrentCredentials);
    selectedFileContent.set(file.content);
  } catch (err) {
    selectedFileContent.set(`Failed to read ${relPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function refreshReviewEvidence(): Promise<void> {
  if (connectionMode() === "demo") {
    reviewEvidence.set({ ...DEMO_REVIEW_EVIDENCE });
    gitStatusFiles.set([
      { path: "src/agent/codexRuntime.ts", kind: "added" },
      { path: "src/transport/wsAdapter.ts", kind: "modified" },
    ]);
    return;
  }
  const creds = credentials();
  const ws = activeWorkspace();
  if (!creds || !ws) return;
  try {
    const [res, gitSt] = await Promise.all([
      fetchReviewEvidence(creds, ws.rootUri, refreshCurrentCredentials),
      fetchWorkspaceGitStatus(creds, ws.rootUri, refreshCurrentCredentials).catch(() => ({
        isGitRepo: false,
        files: [],
        truncated: false,
      })),
    ]);
    reviewEvidence.set(res);
    gitStatusFiles.set(gitSt.files);
  } catch (err) {
    gitStatusFiles.set([]);
    reviewEvidence.set({
      isGitRepo: false,
      dirty: false,
      branch: "",
      stagedFiles: [],
      unstagedFiles: [],
      untrackedFiles: [],
      stagedDiff: "",
      unstagedDiff: "",
      disabledReason: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function createSshHost(host: {
  id: string;
  host: string;
  port: number;
  user: string;
  auth: "key" | "password";
  secret: string;
}): Promise<void> {
  if (connectionMode() === "demo") {
    sshHosts.set([...sshHosts().filter((h) => h.id !== host.id), { id: host.id, host: host.host, port: host.port, user: host.user, auth: host.auth }]);
    return;
  }
  const creds = credentials();
  if (!creds) return;
  await addSshHost(creds, host, refreshCurrentCredentials);
  sshHosts.set(await listSshHosts(creds, refreshCurrentCredentials));
}

export async function deleteSshHost(id: string): Promise<void> {
  if (connectionMode() === "demo") {
    sshHosts.set(sshHosts().filter((h) => h.id !== id));
    return;
  }
  const creds = credentials();
  if (!creds) return;
  await removeSshHost(creds, id, refreshCurrentCredentials);
  sshHosts.set(await listSshHosts(creds, refreshCurrentCredentials));
}

export async function loadUsageSummary(): Promise<void> {
  if (connectionMode() === "demo") {
    quotaStatus.set({ ...DEMO_QUOTA });
    usageHistorySummary.set({ total_tokens: 184_200, active_days: 7 });
    return;
  }
  const creds = credentials();
  if (!creds) return;
  const [q, hist] = await Promise.all([
    fetchQuotaStatus(creds, refreshCurrentCredentials).catch(() => null),
    fetchPersonalUsageHistory(creds, 30, refreshCurrentCredentials),
  ]);
  if (q) quotaStatus.set(q);
  usageHistorySummary.set(hist);
}
