import { Storage } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import type { BeatriceStore } from "beatrice-native";
import type {
  AgentEngine,
  AwbSessionCredentials,
  PermissionMode,
  SoloMessage,
  SoloSessionItem,
  SoloWorkspaceItem,
} from "../transport/types";

interface StoredSessionRow {
  id: string;
  workspace_id: string;
  title: string;
  engine: string;
  model: string;
  permission_mode: string;
  updated_at: number;
}

interface StoredMessageRow {
  id: string;
  session_id: string;
  role: string;
  content: string;
  created_at: number;
}

interface SessionExtendedMeta {
  owner: string;
  serverSessionId?: string | null;
  resumeId?: string | null;
  pinned?: boolean;
  archived?: boolean;
  worktreeBranch?: string | null;
  worktreePath?: string | null;
  effort?: string;
  fastMode?: boolean;
  goal?: SoloSessionItem["goal"];
  /** Authoritative ordered message IDs so deleted/rewound rows never resurrect from SQLite. */
  messageIds?: string[];
}

interface MessageExtendedMeta {
  thinking?: string;
  toolCalls?: SoloMessage["toolCalls"];
  completedAt?: number;
  quotesEncoded?: boolean;
  usage?: SoloMessage["usage"];
  systemCard?: SoloMessage["systemCard"];
  handoff?: SoloMessage["handoff"];
  generatedFiles?: SoloMessage["generatedFiles"];
  agentTasks?: SoloMessage["agentTasks"];
  inlinePlanTodos?: SoloMessage["inlinePlanTodos"];
  errorRecord?: SoloMessage["errorRecord"];
  mediaItems?: SoloMessage["mediaItems"];
  agentReferences?: SoloMessage["agentReferences"];
}

interface PersistedAccountBundle {
  version: 1;
  owner: string;
  sessions: SoloSessionItem[];
  messagesBySession: Record<string, SoloMessage[]>;
}

const ACCT_META_PREF_PREFIX = "acct.meta.";
const ACCT_MSG_META_PREF_PREFIX = "acct.msgmeta.";
const ACCT_STORAGE_PREFIX = "beatrice.acct.v1.";

let activePersistenceOwnerValue: string | null = null;

/** Sets the current Real-mode account persistence namespace (`null` in Demo / signed-out mode). */
export function setActivePersistenceOwner(owner: string | null): void {
  activePersistenceOwnerValue = owner && owner !== "anonymous" ? owner : null;
}

export function getActivePersistenceOwner(): string | null {
  return activePersistenceOwnerValue;
}

/** Returns an account-isolated Storage key in Real mode, or `null` in Demo/signed-out mode. */
export function scopedStorageKey(suffix: string, explicitOwner?: string | null): string | null {
  const owner = explicitOwner !== undefined ? explicitOwner : activePersistenceOwnerValue;
  if (!owner || owner === "anonymous") return null;
  return `${ACCT_STORAGE_PREFIX}${owner}.${suffix}`;
}

/** Stable per-account namespace isolating Control Plane URL + operator identity. */
export function accountNamespace(
  creds: Pick<AwbSessionCredentials, "controlPlaneUrl" | "username"> | { controlPlaneUrl: string; username?: string; userId?: string } | null,
): string {
  if (!creds) return "anonymous";
  const base = creds.controlPlaneUrl.trim().replace(/\/+$/, "").toLowerCase();
  const op = (creds.username || ("userId" in creds ? creds.userId : "") || "operator").trim().toLowerCase();
  return `${base}::${op}`;
}

/** Persists account-scoped SSH Solo workspaces so cold restart retains SSH projects & sessions. */
export function persistSshWorkspaces(owner: string, wsList: readonly SoloWorkspaceItem[]): void {
  const key = scopedStorageKey("sshWorkspaces", owner);
  if (!key) return;
  const sshOnly = wsList.filter((w) => w.kind === "ssh");
  void Storage.setItem(key, JSON.stringify(sshOnly)).catch((err) => reportSilentError("state.persistence", err));
}

/** Hydrates account-scoped SSH Solo workspaces before session restoration. */
export async function hydrateSshWorkspaces(owner: string): Promise<SoloWorkspaceItem[]> {
  const key = scopedStorageKey("sshWorkspaces", owner);
  if (!key) return [];
  try {
    const raw = await Storage.getItem(key);
    const parsed = parseJsonSafe<SoloWorkspaceItem[]>(raw, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (w): w is SoloWorkspaceItem =>
        Boolean(w) && typeof w.id === "string" && typeof w.rootUri === "string" && w.rootUri.startsWith("ssh://"),
    );
  } catch {
    return [];
  }
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toSafeEngine(v: string): AgentEngine {
  return v === "codex" ? "codex" : "claude-code";
}

function toSafePermissionMode(v: string): PermissionMode {
  if (v === "acceptEdits" || v === "plan" || v === "auto" || v === "bypassPermissions") return v;
  return "default";
}

/** Persist a single workspace row to NativeStore SQLite. */
export function persistWorkspaceRow(store: BeatriceStore | null, ws: SoloWorkspaceItem): void {
  if (!store) return;
  try {
    store.upsertWorkspaceJson(
      JSON.stringify({
        id: ws.id,
        name: ws.name,
        kind: ws.kind,
        root_uri: ws.rootUri,
        updated_at: ws.updatedAt,
      }),
    );
  } catch {
    // Ignore native store errors
  }
}

/**
 * Persist Real-mode sessions & messages into NativeStore SQLite + Web Storage per account namespace.
 * When `dirtySessionIds` is provided, only dirty sessions are upserted into SQLite rows (avoiding
 * O(N*M) full-table SQLite rewrites on single-session mutations).
 */
export function persistRealAccountState(
  owner: string,
  store: BeatriceStore | null,
  sessionList: SoloSessionItem[],
  msgMap: Record<string, SoloMessage[]>,
  dirtySessionIds?: ReadonlySet<string> | null,
): void {
  const sessionMetaMap: Record<string, SessionExtendedMeta> = {};
  const msgMetaMap: Record<string, MessageExtendedMeta> = {};

  if (store) {
    for (const s of sessionList) {
      const msgs = msgMap[s.id] ?? [];
      sessionMetaMap[s.id] = {
        owner,
        serverSessionId: s.serverSessionId,
        resumeId: s.resumeId,
        pinned: s.pinned,
        archived: s.archived,
        worktreeBranch: s.worktreeBranch,
        worktreePath: s.worktreePath,
        effort: s.effort,
        fastMode: s.fastMode,
        goal: s.goal,
        messageIds: msgs.map((m) => m.id),
      };
      const isDirty = !dirtySessionIds || dirtySessionIds.has(s.id);
      if (isDirty) {
        try {
          // Clear stale deleted/rewound rows for this session before rewriting authoritative messages.
          if (typeof store.deleteSession === "function") {
            store.deleteSession(s.id);
          }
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
        } catch {
          // Ignore row failure
        }
      }
      for (const m of msgs) {
        if (
          m.thinking ||
          (m.toolCalls && m.toolCalls.length > 0) ||
          m.completedAt !== undefined ||
          m.quotesEncoded ||
          m.usage ||
          m.systemCard ||
          m.handoff ||
          (m.generatedFiles && m.generatedFiles.length > 0) ||
          (m.agentTasks && m.agentTasks.length > 0) ||
          (m.inlinePlanTodos && m.inlinePlanTodos.length > 0) ||
          m.errorRecord ||
          (m.mediaItems && m.mediaItems.length > 0) ||
          (m.agentReferences && m.agentReferences.length > 0)
        ) {
          msgMetaMap[m.id] = {
            thinking: m.thinking,
            toolCalls: m.toolCalls,
            completedAt: m.completedAt,
            ...(m.quotesEncoded ? { quotesEncoded: true } : {}),
            ...(m.usage ? { usage: m.usage } : {}),
            ...(m.systemCard ? { systemCard: m.systemCard } : {}),
            ...(m.handoff ? { handoff: m.handoff } : {}),
            ...(m.generatedFiles && m.generatedFiles.length > 0
              ? { generatedFiles: m.generatedFiles }
              : {}),
            ...(m.agentTasks && m.agentTasks.length > 0 ? { agentTasks: m.agentTasks } : {}),
            ...(m.inlinePlanTodos && m.inlinePlanTodos.length > 0
              ? { inlinePlanTodos: m.inlinePlanTodos }
              : {}),
            ...(m.errorRecord ? { errorRecord: m.errorRecord } : {}),
            ...(m.mediaItems && m.mediaItems.length > 0 ? { mediaItems: m.mediaItems } : {}),
            ...(m.agentReferences && m.agentReferences.length > 0
              ? { agentReferences: m.agentReferences }
              : {}),
          };
        }
        if (isDirty) {
          try {
            store.appendMessageJson(
              JSON.stringify({
                id: m.id,
                session_id: m.sessionId,
                role: m.role,
                content: m.content,
                created_at: m.createdAt,
              }),
            );
          } catch {
            // Ignore row failure
          }
        }
      }
    }
    try {
      store.setPreference(`${ACCT_META_PREF_PREFIX}${owner}`, JSON.stringify(sessionMetaMap));
      store.setPreference(`${ACCT_MSG_META_PREF_PREFIX}${owner}`, JSON.stringify(msgMetaMap));
    } catch {
      // Ignore pref failure
    }
  }

  const sanitizedMsgs: Record<string, SoloMessage[]> = {};
  for (const s of sessionList) {
    sanitizedMsgs[s.id] = (msgMap[s.id] ?? []).map((m) => ({
      ...m,
      streaming: false,
    }));
  }
  const bundle: PersistedAccountBundle = {
    version: 1,
    owner,
    sessions: sessionList,
    messagesBySession: sanitizedMsgs,
  };
  void Storage.setItem(`${ACCT_STORAGE_PREFIX}${owner}`, JSON.stringify(bundle)).catch((err) => reportSilentError("state.persistence#2", err));
}

export interface DebouncedAccountPersisterDeps {
  getOwner: () => string | null;
  getStore: () => BeatriceStore | null;
  getSessions: () => SoloSessionItem[];
  getMessagesBySession: () => Record<string, SoloMessage[]>;
  getWorkspaces: () => SoloWorkspaceItem[];
}

export interface DebouncedAccountPersister {
  schedule: (dirtySessionId?: string) => void;
  flush: () => void;
  cancel: () => void;
  hasPending: () => boolean;
}

/**
 * Coalesces rapid Real-mode persistence requests over a short debounce window (default 250ms),
 * accumulating dirty session IDs so SQLite upserts stay incremental and Storage writes coalesce.
 * Automatically refuses to flush if the active account owner changed since scheduling.
 */
export function createDebouncedAccountPersister(
  deps: DebouncedAccountPersisterDeps,
  delayMs = 250,
): DebouncedAccountPersister {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingOwner: string | null = null;
  let dirtyAll = false;
  const dirtyIds = new Set<string>();

  const resetPending = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingOwner = null;
    dirtyAll = false;
    dirtyIds.clear();
  };

  const flush = () => {
    const targetOwner = pendingOwner;
    if (!targetOwner) {
      resetPending();
      return;
    }
    const snapshotDirtyAll = dirtyAll;
    const snapshotDirtyIds = new Set(dirtyIds);
    resetPending();

    const currentOwner = deps.getOwner();
    if (!currentOwner || currentOwner !== targetOwner) return;

    persistRealAccountState(
      targetOwner,
      deps.getStore(),
      deps.getSessions(),
      deps.getMessagesBySession(),
      snapshotDirtyAll ? null : snapshotDirtyIds,
    );
    persistSshWorkspaces(targetOwner, deps.getWorkspaces());
  };

  const schedule = (dirtySessionId?: string) => {
    const owner = deps.getOwner();
    if (!owner) return;
    if (pendingOwner && pendingOwner !== owner) {
      resetPending();
    }
    pendingOwner = owner;
    if (dirtySessionId) {
      dirtyIds.add(dirtySessionId);
    } else {
      dirtyAll = true;
    }
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(flush, delayMs);
  };

  return {
    schedule,
    flush,
    cancel: resetPending,
    hasPending: () => pendingOwner !== null,
  };
}

/** Delete a session from NativeStore SQLite and rewrite the account bundle snapshot. */
export function deletePersistedRealSession(
  owner: string,
  store: BeatriceStore | null,
  sessionId: string,
  remainingSessions: SoloSessionItem[],
  remainingMessages: Record<string, SoloMessage[]>,
): void {
  try {
    store?.deleteSession(sessionId);
  } catch {
    // Ignore native store failure
  }
  persistRealAccountState(owner, store, remainingSessions, remainingMessages);
}

/**
 * Hydrate persisted Real-mode sessions & messages for the active account namespace.
 * Reads NativeStore SQLite first (desktop), then falls back to `Storage` (Web / wasm32)
 * so both native and browser reloads preserve history without cross-account leakage.
 */
export async function hydrateRealAccountState(
  owner: string,
  store: BeatriceStore | null,
  availableWorkspaces: SoloWorkspaceItem[],
): Promise<{ sessions: SoloSessionItem[]; messagesBySession: Record<string, SoloMessage[]> } | null> {
  const validWsIds = new Set(availableWorkspaces.map((w) => w.id));

  // 1. Try NativeStore SQLite (desktop) scoped strictly to `owner` metadata table.
  if (store) {
    try {
      const metaRaw = store.getPreference(`${ACCT_META_PREF_PREFIX}${owner}`);
      const metaMap = parseJsonSafe<Record<string, SessionExtendedMeta>>(metaRaw, {});
      const msgMetaRaw = store.getPreference(`${ACCT_MSG_META_PREF_PREFIX}${owner}`);
      const msgMetaMap = parseJsonSafe<Record<string, MessageExtendedMeta>>(msgMetaRaw, {});
      const rawSessions = parseJsonSafe<StoredSessionRow[]>(store.listSessionsJson(), []);

      const ownedRows = rawSessions.filter(
        (row) => metaMap[row.id]?.owner === owner && validWsIds.has(row.workspace_id),
      );
      if (ownedRows.length > 0) {
        const hydratedSessions: SoloSessionItem[] = [];
        const hydratedMessages: Record<string, SoloMessage[]> = {};
        for (const row of ownedRows) {
          const ext = metaMap[row.id] ?? { owner };
          hydratedSessions.push({
            id: row.id,
            workspaceId: row.workspace_id,
            title: row.title,
            engine: toSafeEngine(row.engine),
            model: row.model,
            permissionMode: toSafePermissionMode(row.permission_mode),
            pinned: Boolean(ext.pinned),
            archived: Boolean(ext.archived),
            serverSessionId: ext.serverSessionId,
            resumeId: ext.resumeId,
            worktreeBranch: ext.worktreeBranch,
            worktreePath: ext.worktreePath,
            effort: ext.effort,
            fastMode: ext.fastMode,
            goal: ext.goal,
            updatedAt: row.updated_at,
          });
          const rawMsgs = parseJsonSafe<StoredMessageRow[]>(store.listMessagesJson(row.id), []);
          const idOrder = Array.isArray(ext.messageIds)
            ? new Map(ext.messageIds.map((id, idx) => [id, idx]))
            : null;
          const filteredMsgs = idOrder
            ? rawMsgs
                .filter((m) => idOrder.has(m.id))
                .sort((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0))
            : rawMsgs;
          hydratedMessages[row.id] = filteredMsgs.map((m) => {
            const mExt = msgMetaMap[m.id];
            return {
              id: m.id,
              sessionId: m.session_id,
              role: m.role === "user" ? "user" : "assistant",
              content: m.content,
              ...(mExt?.quotesEncoded ? { quotesEncoded: true } : {}),
              thinking: mExt?.thinking,
              toolCalls: mExt?.toolCalls,
              ...(mExt?.usage ? { usage: mExt.usage } : {}),
              ...(mExt?.systemCard ? { systemCard: mExt.systemCard } : {}),
              ...(mExt?.handoff ? { handoff: mExt.handoff } : {}),
              ...(mExt?.generatedFiles ? { generatedFiles: mExt.generatedFiles } : {}),
              ...(mExt?.agentTasks ? { agentTasks: mExt.agentTasks } : {}),
              ...(mExt?.inlinePlanTodos ? { inlinePlanTodos: mExt.inlinePlanTodos } : {}),
              ...(mExt?.errorRecord ? { errorRecord: mExt.errorRecord } : {}),
              ...(mExt?.mediaItems ? { mediaItems: mExt.mediaItems } : {}),
              ...(mExt?.agentReferences ? { agentReferences: mExt.agentReferences } : {}),
              createdAt: m.created_at,
              completedAt: mExt?.completedAt,
              streaming: false,
            };
          });
        }
        return { sessions: hydratedSessions, messagesBySession: hydratedMessages };
      }
    } catch {
      // Fall through to Storage bundle
    }
  }

  // 2. Fallback to Storage bundle (Web wasm32 reload persistence).
  try {
    const raw = await Storage.getItem(`${ACCT_STORAGE_PREFIX}${owner}`);
    if (!raw) return null;
    const bundle = parseJsonSafe<PersistedAccountBundle | null>(raw, null);
    if (!bundle || bundle.owner !== owner || !Array.isArray(bundle.sessions)) return null;
    const filtered = bundle.sessions.filter((s) => validWsIds.has(s.workspaceId));
    if (filtered.length === 0) return null;
    const msgMap: Record<string, SoloMessage[]> = {};
    for (const s of filtered) {
      msgMap[s.id] = (bundle.messagesBySession[s.id] ?? []).map((m) => ({
        ...m,
        streaming: false,
      }));
    }
    return { sessions: filtered, messagesBySession: msgMap };
  } catch {
    return null;
  }
}

export const PERSISTED_UI_PREF_KEYS = [
  "themeId",
  "customThemeJson",
  "wallpaperId",
  "wallpaperMode",
  "locale",
  "leftSidebarWidth",
  "leftSidebarRail",
  "rightSidebarWidth",
  "rightSidebarDetached",
  "rightSidebarWindowLastOpen",
] as const;

export type PersistedUiPrefKey = (typeof PERSISTED_UI_PREF_KEYS)[number];

/** Read persisted UI preferences asynchronously from `Storage` when NativeStore has no value (Web reload). */
export async function hydrateMissingUiPreferences(
  hasNativeValue: (key: PersistedUiPrefKey) => boolean,
  applyPref: (key: PersistedUiPrefKey, value: string) => void,
): Promise<void> {
  await Promise.all(
    PERSISTED_UI_PREF_KEYS.map(async (key) => {
      if (hasNativeValue(key)) return;
      try {
        const val = await Storage.getItem(`beatrice.pref.${key}`);
        if (val !== null && val !== undefined && val !== "") {
          applyPref(key, val);
        }
      } catch {
        // Ignore storage errors
      }
    }),
  );
}
