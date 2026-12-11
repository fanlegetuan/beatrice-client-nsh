import { Storage, computed, signal } from "nsh";
import { BeatriceStore, Protocol } from "beatrice-native";
import {
  BUILTIN_THEMES,
  themeId,
  wallpaperId,
  wallpaperMode,
  customThemeJson,
  applyThemeById,
  applyCustomThemeJson,
  initThemeSystem,
  type WallpaperId,
  type WallpaperMode,
} from "../theme/themeStore";
import {
  currentLocale,
  initI18n,
  setAppLocale,
  tr,
  type AppLocale,
} from "../i18n";
import {
  ControlPlaneError,
  loginAwb,
  logoutAwbSession,
  normalizeUrl,
  refreshAwbSession,
} from "../transport/controlPlane";
import {
  DEMO_CREDENTIALS,
  DEMO_DIFF_NEW,
  DEMO_DIFF_OLD,
  DEMO_FILES,
  DEMO_INITIAL_MESSAGES,
  DEMO_SESSIONS,
  DEMO_STREAM_REPLY,
  DEMO_TEAM_INBOX,
  DEMO_TEAM_ISSUES,
  DEMO_TEAM_SPACES,
  DEMO_WORKSPACES,
} from "../transport/mockScenario";
import { listNodeWorkspaces, nodeRpc } from "../transport/nodeClient";
import {
  fetchTeamInbox,
  fetchTeamIssueDetail,
  fetchTeamSpaces,
  startTeamEventStream,
  teamRequest,
} from "../transport/teamClient";
import type {
  AgentEngine,
  AppMode,
  AwbSessionCredentials,
  AwbSignedOutReason,
  ConnectionMode,
  PermissionMode,
  RightSidebarTab,
  SoloMessage,
  SoloSessionItem,
  SoloWorkspaceItem,
  TeamCommentEntry,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamNavPage,
  TeamSpaceItem,
} from "../transport/types";

const STORAGE_CREDS_KEY = "beatrice.awb.credentials";
const STORAGE_CP_URL_KEY = "beatrice.awb.cpUrl";

let nativeStore: BeatriceStore | null = null;
function getNativeStore(): BeatriceStore | null {
  if (nativeStore) return nativeStore;
  try {
    nativeStore = BeatriceStore.openDefault();
    return nativeStore;
  } catch {
    return null;
  }
}

// --- Auth & connection signals ---
export const credentials = signal<AwbSessionCredentials | null>(null);
export const connectionMode = signal<ConnectionMode>("real");
export const authBusy = signal(false);
export const authError = signal<string | null>(null);
export const signedOutReason = signal<AwbSignedOutReason | null>(null);

export const loginCpUrl = signal("http://127.0.0.1:8000");
export const loginUsername = signal("");
export const loginPassword = signal("");

// --- Shell navigation & UI signals ---
export const appMode = signal<AppMode>("solo");
export const leftSidebarCollapsed = signal(false);
export const rightSidebarOpen = signal(true);
export const rightSidebarTab = signal<RightSidebarTab>("terminal");
export const settingsOpen = signal(false);
export const settingsTab = signal<"appearance" | "language" | "account">("appearance");
export const hasOpenModal = computed(() => settingsOpen());

// --- Solo state ---
export const workspaces = signal<SoloWorkspaceItem[]>([]);
export const activeWorkspaceId = signal<string>("");
export const sessions = signal<SoloSessionItem[]>([]);
export const activeSessionId = signal<string>("");
export const messagesBySession = signal<Record<string, SoloMessage[]>>({});
export const composerDraft = signal("");
export const composerComposing = signal(false);
export const isStreaming = signal(false);

export const activeWorkspace = computed<SoloWorkspaceItem | null>(() => {
  const id = activeWorkspaceId();
  return workspaces().find((w) => w.id === id) ?? workspaces()[0] ?? null;
});

export const workspaceSessions = computed<SoloSessionItem[]>(() => {
  const wsId = activeWorkspace()?.id;
  if (!wsId) return sessions();
  const filtered = sessions().filter((s) => s.workspaceId === wsId);
  return filtered.length ? filtered : sessions();
});

export const activeSession = computed<SoloSessionItem | null>(() => {
  const id = activeSessionId();
  return sessions().find((s) => s.id === id) ?? sessions()[0] ?? null;
});

export const activeMessages = computed<SoloMessage[]>(() => {
  const sess = activeSession();
  if (!sess) return [];
  return messagesBySession()[sess.id] ?? [];
});

// --- Right sidebar content signals ---
export const diffOldText = signal(DEMO_DIFF_OLD);
export const diffNewText = signal(DEMO_DIFF_NEW);
export const workspaceFiles = signal(DEMO_FILES);
export const selectedFilePath = signal(DEMO_FILES[0].path);
export const webviewUrl = signal("https://nsh.dev");
export const webviewUrlDraft = signal("https://nsh.dev");
export const webviewLastMessage = signal<string | null>(null);

// --- Team state ---
export const spaces = signal<TeamSpaceItem[]>([]);
export const activeSpaceId = signal<string>("");
export const activeTeamNav = signal<TeamNavPage>("inbox");
export const teamInbox = signal<TeamInboxEntry[]>([]);
export const activeIssueId = signal<string>("");
export const issuesById = signal<Record<string, TeamIssueDetail>>({});
export const sseState = signal<"open" | "closed" | "demo">("demo");
export const teamError = signal<string | null>(null);
export const teamCommentComposing = signal(false);

export const activeSpace = computed<TeamSpaceItem | null>(() => {
  const id = activeSpaceId();
  return spaces().find((s) => s.id === id) ?? spaces()[0] ?? null;
});

export const activeIssue = computed<TeamIssueDetail | null>(() => {
  const id = activeIssueId();
  return issuesById()[id] ?? null;
});

let stopTeamSse: (() => void) | null = null;
let streamTimer: ReturnType<typeof setInterval> | null = null;
let initialized = false;

function clearTimers(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
  isStreaming.set(false);
  if (stopTeamSse) {
    stopTeamSse();
    stopTeamSse = null;
  }
}

function savePreference(key: string, value: string): void {
  try {
    getNativeStore()?.setPreference(key, value);
  } catch {
    // Ignore native store errors
  }
  void Storage.setItem(`beatrice.pref.${key}`, value).catch(() => undefined);
}

function loadPreference(key: string): string | null {
  try {
    const val = getNativeStore()?.getPreference(key);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Ignore
  }
  return null;
}

export function bootstrapApp(): void {
  if (initialized) return;
  initialized = true;

  initI18n();
  initThemeSystem();

  const savedTheme = loadPreference("themeId");
  if (savedTheme && BUILTIN_THEMES.some((item) => item.id === savedTheme)) {
    applyThemeById(savedTheme);
  }
  const savedCustom = loadPreference("customThemeJson");
  if (savedCustom) {
    applyCustomThemeJson(savedCustom);
  }
  const savedWpId = loadPreference("wallpaperId") as WallpaperId | null;
  if (savedWpId && (savedWpId === "dream" || savedWpId === "studio" || savedWpId === "window")) {
    wallpaperId.set(savedWpId);
  }
  const savedWpMode = loadPreference("wallpaperMode") as WallpaperMode | null;
  if (savedWpMode && (savedWpMode === "off" || savedWpMode === "static" || savedWpMode === "video")) {
    wallpaperMode.set(savedWpMode);
  }
  const savedLocale = loadPreference("locale") as AppLocale | null;
  if (savedLocale === "zh-CN" || savedLocale === "en-US") {
    setAppLocale(savedLocale);
  }

  void hydrateAsyncPreferences();
}

async function hydrateAsyncPreferences(): Promise<void> {
  try {
    const savedUrl = await Storage.getItem(STORAGE_CP_URL_KEY);
    if (savedUrl && savedUrl.trim()) {
      loginCpUrl.set(savedUrl.trim());
    }
    const rawCreds = await Storage.getItem(STORAGE_CREDS_KEY);
    if (rawCreds) {
      const parsed = JSON.parse(rawCreds) as AwbSessionCredentials;
      if (parsed?.nodeAccessToken && parsed.controlPlaneUrl) {
        credentials.set(parsed);
        connectionMode.set("real");
        await loadRealWorkspaceAndTeam(parsed);
      }
    }
  } catch {
    // Keep clean login state
  }
}

export function selectTheme(id: string): void {
  applyThemeById(id);
  savePreference("themeId", themeId());
}

export function saveCustomTheme(raw: string): boolean {
  const ok = applyCustomThemeJson(raw);
  if (ok) {
    savePreference("customThemeJson", customThemeJson());
  }
  return ok;
}

export function setWallpaper(id: WallpaperId, mode?: WallpaperMode): void {
  wallpaperId.set(id);
  savePreference("wallpaperId", id);
  if (mode) {
    wallpaperMode.set(mode);
    savePreference("wallpaperMode", mode);
  }
}

export function setWallpaperModePref(mode: WallpaperMode): void {
  wallpaperMode.set(mode);
  savePreference("wallpaperMode", mode);
}

export function switchLocale(locale: AppLocale): void {
  setAppLocale(locale);
  savePreference("locale", locale);
}

export function signedOutMessage(reason: AwbSignedOutReason | null): string | null {
  if (!reason) return null;
  if (reason === "account-unavailable") return tr("login.accountUnavailable");
  if (reason === "session-revoked") return tr("login.sessionRevoked");
  return tr("login.sessionExpired");
}

function handleAuthExpired(reason: AwbSignedOutReason): void {
  clearTimers();
  credentials.set(null);
  signedOutReason.set(reason);
  void Storage.removeItem(STORAGE_CREDS_KEY).catch(() => undefined);
}

async function refreshCurrentCredentials(): Promise<AwbSessionCredentials> {
  const cur = credentials();
  if (!cur) {
    throw new ControlPlaneError("Not signed in", "not_signed_in", 401);
  }
  return refreshAwbSession(
    cur,
    (next) => {
      credentials.set(next);
      void Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(next)).catch(() => undefined);
    },
    handleAuthExpired,
  );
}

export async function signInReal(): Promise<boolean> {
  authError.set(null);
  signedOutReason.set(null);

  let normalizedCp: string;
  try {
    normalizedCp = normalizeUrl(loginCpUrl());
  } catch {
    authError.set(tr("login.errMissingUrl"));
    return false;
  }

  const username = loginUsername().trim();
  const password = loginPassword();
  if (!username || !password) {
    authError.set(tr("login.errMissingCreds"));
    return false;
  }

  authBusy.set(true);
  try {
    const creds = await loginAwb(username, password, normalizedCp);
    credentials.set(creds);
    connectionMode.set("real");
    loginPassword.set("");
    await Storage.setItem(STORAGE_CP_URL_KEY, normalizedCp);
    await Storage.setItem(STORAGE_CREDS_KEY, JSON.stringify(creds));
    await loadRealWorkspaceAndTeam(creds);
    return true;
  } catch (err) {
    authError.set(err instanceof Error ? err.message : String(err));
    return false;
  } finally {
    authBusy.set(false);
  }
}

export function enterDemoMode(): void {
  clearTimers();
  authError.set(null);
  signedOutReason.set(null);
  connectionMode.set("demo");
  credentials.set({ ...DEMO_CREDENTIALS });

  const store = getNativeStore();
  let nextWorkspaces = [...DEMO_WORKSPACES];
  let nextSessions = [...DEMO_SESSIONS];
  const initialMap: Record<string, SoloMessage[]> = {};

  if (store) {
    for (const ws of nextWorkspaces) {
      store.upsertWorkspaceJson(
        JSON.stringify({ id: ws.id, name: ws.name, kind: ws.kind, root_uri: ws.rootUri, updated_at: ws.updatedAt }),
      );
    }
    for (const s of nextSessions) {
      store.upsertSessionJson(
        JSON.stringify({
          id: s.id,
          workspace_id: s.workspaceId,
          title: s.title,
          engine: s.engine,
          model: s.model,
          permission_mode: s.permissionMode,
          updated_at: s.updatedAt,
        }),
      );
    }
    for (const m of DEMO_INITIAL_MESSAGES) {
      store.appendMessageJson(
        JSON.stringify({
          id: m.id,
          session_id: m.sessionId,
          role: m.role,
          content: m.content,
          tool_calls_json: JSON.stringify(m.toolCalls ?? []),
          approval_json: m.approval ? JSON.stringify(m.approval) : "",
          created_at: m.createdAt,
        }),
      );
    }
  }

  for (const s of nextSessions) {
    initialMap[s.id] = DEMO_INITIAL_MESSAGES.filter((m) => m.sessionId === s.id);
  }

  workspaces.set(nextWorkspaces);
  activeWorkspaceId.set(nextWorkspaces[0].id);
  sessions.set(nextSessions);
  activeSessionId.set(nextSessions[0].id);
  messagesBySession.set(initialMap);

  spaces.set([...DEMO_TEAM_SPACES]);
  activeSpaceId.set(DEMO_TEAM_SPACES[0].id);
  teamInbox.set([...DEMO_TEAM_INBOX]);
  issuesById.set({ ...DEMO_TEAM_ISSUES });
  activeIssueId.set(DEMO_TEAM_INBOX[0].issue_id);
  sseState.set("demo");
  teamError.set(null);
}

async function loadRealWorkspaceAndTeam(creds: AwbSessionCredentials): Promise<void> {
  clearTimers();
  try {
    const wsList = await listNodeWorkspaces(creds, refreshCurrentCredentials);
    const activeList = wsList.length
      ? wsList
      : [
          {
            id: "default",
            name: "default",
            kind: "awb" as const,
            rootUri: "awb://default",
            updatedAt: Date.now(),
          },
        ];
    workspaces.set(activeList);
    activeWorkspaceId.set(activeList[0].id);

    const firstSess: SoloSessionItem = {
      id: `sess-${activeList[0].id}`,
      workspaceId: activeList[0].id,
      title: `${activeList[0].name} 会话`,
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: Date.now(),
    };
    sessions.set([firstSess]);
    activeSessionId.set(firstSess.id);
    messagesBySession.set({ [firstSess.id]: [] });
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }

  try {
    const loadedSpaces = await fetchTeamSpaces(creds, refreshCurrentCredentials);
    spaces.set(loadedSpaces);
    if (loadedSpaces[0]) {
      activeSpaceId.set(loadedSpaces[0].id);
      const inbox = await fetchTeamInbox(creds, loadedSpaces[0].id, refreshCurrentCredentials);
      teamInbox.set(inbox);
      if (inbox[0]) {
        await openIssue(inbox[0].issue_id);
      }
    }
    sseState.set("closed");
    stopTeamSse = startTeamEventStream(
      () => credentials(),
      refreshCurrentCredentials,
      (frame) => {
        if (frame.type === "connection") {
          sseState.set(frame.state as "open" | "closed");
        } else if (frame.type === "reset") {
          const sp = activeSpaceId();
          const cur = credentials();
          if (sp && cur) {
            void fetchTeamInbox(cur, sp, refreshCurrentCredentials).then((items) => teamInbox.set(items));
          }
        }
      },
    );
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function signOut(): Promise<void> {
  const cur = credentials();
  const mode = connectionMode();
  clearTimers();
  settingsOpen.set(false);
  credentials.set(null);
  signedOutReason.set(null);
  authError.set(null);
  await Storage.removeItem(STORAGE_CREDS_KEY).catch(() => undefined);
  if (cur && mode === "real") {
    await logoutAwbSession(cur);
  }
}

export function selectWorkspace(id: string): void {
  activeWorkspaceId.set(id);
  const matching = sessions().find((s) => s.workspaceId === id);
  if (matching) {
    activeSessionId.set(matching.id);
  } else {
    createSoloSession(id);
  }
}

export function createSoloSession(workspaceId?: string): void {
  const wsId = workspaceId ?? activeWorkspace()?.id ?? "ws-beatrice";
  const next: SoloSessionItem = {
    id: `sess-${Date.now()}`,
    workspaceId: wsId,
    title: currentLocale() === "zh-CN" ? `新会话 ${sessions().length + 1}` : `Session ${sessions().length + 1}`,
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    updatedAt: Date.now(),
  };
  sessions.set([next, ...sessions()]);
  activeSessionId.set(next.id);
  messagesBySession.set({ ...messagesBySession(), [next.id]: [] });
}

export function setSessionEngine(engine: AgentEngine): void {
  const sess = activeSession();
  if (!sess) return;
  const model = engine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6";
  sessions.set(
    sessions().map((item) => (item.id === sess.id ? { ...item, engine, model, updatedAt: Date.now() } : item)),
  );
}

export function setSessionPermissionMode(permissionMode: PermissionMode): void {
  const sess = activeSession();
  if (!sess) return;
  sessions.set(
    sessions().map((item) => (item.id === sess.id ? { ...item, permissionMode, updatedAt: Date.now() } : item)),
  );
}

function appendMessage(sessionId: string, msg: SoloMessage): void {
  const map = messagesBySession();
  const list = map[sessionId] ?? [];
  messagesBySession.set({ ...map, [sessionId]: [...list, msg] });
  try {
    getNativeStore()?.appendMessageJson(
      JSON.stringify({
        id: msg.id,
        session_id: msg.sessionId,
        role: msg.role,
        content: msg.content,
        tool_calls_json: JSON.stringify(msg.toolCalls ?? []),
        approval_json: msg.approval ? JSON.stringify(msg.approval) : "",
        created_at: msg.createdAt,
      }),
    );
  } catch {
    // Ignore local store failure in headless mode
  }
}

function updateMessageContent(sessionId: string, messageId: string, content: string, streaming: boolean): void {
  const map = messagesBySession();
  const list = map[sessionId] ?? [];
  messagesBySession.set({
    ...map,
    [sessionId]: list.map((m) => (m.id === messageId ? { ...m, content, streaming } : m)),
  });
}

export function stopStreaming(): void {
  if (streamTimer) {
    clearInterval(streamTimer);
    streamTimer = null;
  }
  const sess = activeSession();
  if (sess) {
    const map = messagesBySession();
    const list = map[sess.id] ?? [];
    messagesBySession.set({
      ...map,
      [sess.id]: list.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    });
  }
  isStreaming.set(false);
}

export async function sendSoloMessage(overrideText?: string): Promise<void> {
  const text = (overrideText ?? composerDraft()).trim();
  const sess = activeSession();
  const ws = activeWorkspace();
  if (!text || !sess || !ws || isStreaming()) return;

  composerDraft.set("");
  const userMsg: SoloMessage = {
    id: `msg-u-${Date.now()}`,
    sessionId: sess.id,
    role: "user",
    content: text,
    createdAt: Date.now(),
  };
  appendMessage(sess.id, userMsg);

  const assistantId = `msg-a-${Date.now() + 1}`;
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds) return;
    const translatedCwd = Protocol.translateCodexCwd(ws.rootUri, `/data/operators/${creds.username}/workspaces`);
    isStreaming.set(true);
    appendMessage(sess.id, {
      id: assistantId,
      sessionId: sess.id,
      role: "assistant",
      content: `> 已向执行节点 \`${creds.nodeId}\` 发起 \`${sess.engine}\` (${sess.model}) 请求\n> 工作目录: \`${translatedCwd}\``,
      streaming: false,
      createdAt: Date.now(),
    });
    try {
      const rpcRes = await nodeRpc<Record<string, unknown>>(
        creds,
        "session_list",
        { workspace: ws.name },
        refreshCurrentCredentials,
      );
      updateMessageContent(
        sess.id,
        assistantId,
        `已连接执行节点 \`${creds.nodeUrl}\`，引擎 \`${sess.engine}\` 工作目录 \`${translatedCwd}\`。\n\n节点响应预览：\n\`\`\`json\n${JSON.stringify(rpcRes, null, 2)}\n\`\`\``,
        false,
      );
    } catch (err) {
      updateMessageContent(
        sess.id,
        assistantId,
        `**控制面/执行节点请求失败**：${err instanceof Error ? err.message : String(err)}`,
        false,
      );
    } finally {
      isStreaming.set(false);
    }
    return;
  }

  // Demo mode: true character-slice streaming via timer into <TextView options={{ streaming: true }}>
  const fullText = `${DEMO_STREAM_REPLY}\n\n> 你的输入：\`${text}\`（工作区 \`${ws.rootUri}\` · 引擎 \`${sess.engine}\`）`;
  appendMessage(sess.id, {
    id: assistantId,
    sessionId: sess.id,
    role: "assistant",
    content: "",
    streaming: true,
    createdAt: Date.now(),
  });
  isStreaming.set(true);

  let cursor = 0;
  const step = 18;
  streamTimer = setInterval(() => {
    cursor = Math.min(fullText.length, cursor + step);
    const done = cursor >= fullText.length;
    updateMessageContent(sess.id, assistantId, fullText.slice(0, cursor), !done);
    if (done) {
      if (streamTimer) clearInterval(streamTimer);
      streamTimer = null;
      isStreaming.set(false);
    }
  }, 24);
}

export function toggleToolCall(messageId: string, toolCallId: string): void {
  const sess = activeSession();
  if (!sess) return;
  const map = messagesBySession();
  const list = map[sess.id] ?? [];
  messagesBySession.set({
    ...map,
    [sess.id]: list.map((msg) =>
      msg.id === messageId && msg.toolCalls
        ? {
            ...msg,
            toolCalls: msg.toolCalls.map((tc) =>
              tc.id === toolCallId ? { ...tc, expanded: !tc.expanded } : tc,
            ),
          }
        : msg,
    ),
  });
}

export function resolveApproval(messageId: string, decision: "approved" | "denied"): void {
  const sess = activeSession();
  if (!sess) return;
  const map = messagesBySession();
  const list = map[sess.id] ?? [];
  messagesBySession.set({
    ...map,
    [sess.id]: list.map((msg) =>
      msg.id === messageId && msg.approval
        ? { ...msg, approval: { ...msg.approval, status: decision } }
        : msg,
    ),
  });
}

export async function openIssue(issueId: string): Promise<void> {
  activeIssueId.set(issueId);
  teamInbox.set(teamInbox().map((item) => (item.issue_id === issueId ? { ...item, unread: false } : item)));
  if (connectionMode() === "demo") return;
  const creds = credentials();
  if (!creds) return;
  try {
    const detail = await fetchTeamIssueDetail(creds, issueId, refreshCurrentCredentials);
    issuesById.set({ ...issuesById(), [issueId]: detail });
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}

export async function postTeamComment(markdownText: string): Promise<void> {
  const content = markdownText.trim();
  const issue = activeIssue();
  if (!content || !issue) return;

  if (connectionMode() === "demo") {
    const nextComment: TeamCommentEntry = {
      id: `c-${Date.now()}`,
      issue_id: issue.id,
      author_name: credentials()?.displayName ?? "Allen",
      author_type: "member",
      content,
      created_at: currentLocale() === "zh-CN" ? "刚刚" : "just now",
    };
    issuesById.set({
      ...issuesById(),
      [issue.id]: { ...issue, comments: [...issue.comments, nextComment] },
    });
    return;
  }

  const creds = credentials();
  if (!creds) return;
  try {
    await teamRequest(
      creds,
      "POST",
      `/team/v1/issues/${encodeURIComponent(issue.id)}/comments`,
      { content },
      refreshCurrentCredentials,
    );
    await openIssue(issue.id);
  } catch (err) {
    teamError.set(err instanceof Error ? err.message : String(err));
  }
}
