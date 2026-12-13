/**
 * Account-scoped persistence store for Unified Model Selector preferences:
 *   1. `modelFavorites` (upstream `state/modelFavorites.ts`): config-copy favorites with monotonic `fav-N` uids
 *   2. `modelEngineOverrides` (upstream `state/modelEnginePrefs.ts`): override-only `(providerId, modelId) -> engine`
 *   3. `providerModelMemory` (upstream `state/providerModelMemory.ts`): global `${agent}:*` effort/fast presets + per-provider `lastModel`
 *   4. `sessionFavoriteAnchorBySession`: in-memory per-session active favorite anchor uid
 *
 * Isolated per Real-mode account via `scopedStorageKey`, merged safely during cold-restart hydration,
 * and cleared completely on sign-out via `resetModelPrefsState()`.
 */
import { Storage, signal } from "nsh";
import type { AgentEngine } from "../transport/types";
import {
  isCanonicalEffort,
  isSelectableEngine,
  type Effort,
  type ModelFavoriteConfig,
  type ModelFavoriteItem,
  type ModelFavoritePatch,
  type UnifiedEngine,
} from "../components/new-chat/unifiedModelSelectionModel";
import { reportSilentError } from "./diagnosticsStore";
import { scopedStorageKey } from "./persistence";

const FAVORITES_STORAGE_SUFFIX = "modelPrefs.favorites.v1";
const ENGINE_OVERRIDES_STORAGE_SUFFIX = "modelPrefs.engineOverrides.v1";
const PROVIDER_MEMORY_STORAGE_SUFFIX = "modelPrefs.providerMemory.v2";
const SESSION_ANCHORS_STORAGE_SUFFIX = "modelPrefs.sessionFavAnchors.v1";
const PREV_NON_PLAN_PERM_STORAGE_SUFFIX = "modelPrefs.prevNonPlanPerm.v1";

export const MODEL_PRESET_SLOT_ID = "*";
const UID_PREFIX = "fav-";

export interface FavoritesState {
  uidSeq: number;
  items: ModelFavoriteItem[];
  seeded?: true;
}

export interface ModelEngineOverride {
  agent: UnifiedEngine;
}

export type EngineOverridesMap = Record<string, ModelEngineOverride>;

export interface ProviderMemorySlot {
  lastModel: string;
  effortByModel: Record<string, Effort>;
  fastByModel: Record<string, boolean>;
}

export type ProviderMemoryMap = Record<string, ProviderMemorySlot>;

export interface ModelMemoryAccessors {
  getEffort: (agent: AgentEngine, providerId: string, modelId: string) => Effort | undefined;
  setEffort: (agent: AgentEngine, providerId: string, modelId: string, effort: Effort) => void;
  setChoice?: (agent: AgentEngine, providerId: string, modelId: string, effort: Effort) => void;
  getFast: (agent: AgentEngine, providerId: string, modelId: string) => boolean | undefined;
  setFast: (agent: AgentEngine, providerId: string, modelId: string, enabled: boolean) => void;
  clearEffort?: (agent: AgentEngine, providerId: string, modelId: string) => void;
  clearFast?: (agent: AgentEngine, providerId: string, modelId: string) => void;
}

function emptyFavoritesState(): FavoritesState {
  return { uidSeq: 1, items: [] };
}

export const modelFavoritesState = signal<FavoritesState>(emptyFavoritesState());
export const modelEngineOverridesState = signal<EngineOverridesMap>({});
export const providerModelMemoryState = signal<ProviderMemoryMap>({});
export const sessionFavoriteAnchorBySession = signal<Record<string, string | null>>({});
export const previousNonPlanPermissionBySession = signal<Record<string, string>>({});

let hydrationInFlight = false;
let dirtyFavorites = false;
let dirtyOverrides = false;
let dirtyMemory = false;
let dirtyAnchors = false;
let dirtyPrevPerms = false;

// Recorded mutation closures replayed onto hydrated disk state so removals/clears performed while
// async Storage hydration is in flight are never resurrected by a stale union merge.
let pendingFavoriteOps: Array<() => void> = [];
let pendingOverrideOps: Array<() => void> = [];
let pendingMemoryOps: Array<() => void> = [];
let pendingAnchorOps: Array<() => void> = [];
let pendingPrevPermOps: Array<() => void> = [];

function isUsableProviderId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value !== MODEL_PRESET_SLOT_ID;
}

function seqOfUid(uid: string): number | null {
  if (!uid.startsWith(UID_PREFIX)) return null;
  const rest = uid.slice(UID_PREFIX.length);
  if (!/^\d+$/.test(rest)) return null;
  const n = Number(rest);
  return Number.isSafeInteger(n) ? n : null;
}

function normalizeFavoriteConfig(raw: {
  providerId?: unknown;
  modelId?: unknown;
  agent?: unknown;
  effort?: unknown;
  fast?: unknown;
}): ModelFavoriteConfig | null {
  const providerId = typeof raw.providerId === "string" ? raw.providerId.trim() : "";
  const modelId = typeof raw.modelId === "string" ? raw.modelId.trim() : "";
  if (!isUsableProviderId(providerId) || !modelId) return null;
  if (!isSelectableEngine(raw.agent)) return null;
  const config: ModelFavoriteConfig = { providerId, modelId, agent: raw.agent };
  if (isCanonicalEffort(raw.effort)) config.effort = raw.effort;
  if (raw.fast === true) config.fast = true;
  return config;
}

function favoriteIdentityOf(config: ModelFavoriteConfig): string {
  return [
    config.providerId,
    config.modelId,
    config.agent,
    config.effort ?? "",
    config.fast === true ? "1" : "0",
  ].join(" ");
}

export function sanitizeFavoritesState(raw: unknown): FavoritesState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyFavoritesState();
  const r = raw as { uidSeq?: unknown; items?: unknown; seeded?: unknown };
  const rawItems = Array.isArray(r.items) ? r.items : [];
  let uidSeq =
    typeof r.uidSeq === "number" && Number.isSafeInteger(r.uidSeq) && r.uidSeq > 0 ? r.uidSeq : 1;

  const seenUids = new Set<string>();
  const parsed: Array<{ config: ModelFavoriteConfig; uid: string | null }> = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const config = normalizeFavoriteConfig(entry as Record<string, unknown>);
    if (!config) continue;
    const rawUid = (entry as { uid?: unknown }).uid;
    const uid =
      typeof rawUid === "string" && rawUid.length > 0 && !seenUids.has(rawUid) ? rawUid : null;
    if (uid) {
      seenUids.add(uid);
      const seq = seqOfUid(uid);
      if (seq !== null && seq >= uidSeq) uidSeq = seq + 1;
    }
    parsed.push({ config, uid });
  }

  const items: ModelFavoriteItem[] = parsed.map(({ config, uid }) => {
    if (uid) return { uid, ...config };
    let next = `${UID_PREFIX}${uidSeq}`;
    while (seenUids.has(next)) {
      uidSeq += 1;
      next = `${UID_PREFIX}${uidSeq}`;
    }
    uidSeq += 1;
    seenUids.add(next);
    return { uid: next, ...config };
  });

  return { uidSeq, items, ...(r.seeded === true ? { seeded: true as const } : {}) };
}

export function sanitizeEngineOverrides(raw: unknown): EngineOverridesMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: EngineOverridesMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || !v || typeof v !== "object" || Array.isArray(v)) continue;
    const agent = (v as { agent?: unknown }).agent;
    if (!isSelectableEngine(agent)) continue;
    out[k] = { agent };
  }
  return out;
}

export function sanitizeProviderMemory(raw: unknown): ProviderMemoryMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: ProviderMemoryMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || !v || typeof v !== "object" || Array.isArray(v)) continue;
    const rec = v as { lastModel?: unknown; effortByModel?: unknown; fastByModel?: unknown };
    const effortByModel: Record<string, Effort> = {};
    if (rec.effortByModel && typeof rec.effortByModel === "object" && !Array.isArray(rec.effortByModel)) {
      for (const [mid, eff] of Object.entries(rec.effortByModel as Record<string, unknown>)) {
        if (mid && isCanonicalEffort(eff)) effortByModel[mid] = eff;
      }
    }
    const fastByModel: Record<string, boolean> = {};
    if (rec.fastByModel && typeof rec.fastByModel === "object" && !Array.isArray(rec.fastByModel)) {
      for (const [mid, fb] of Object.entries(rec.fastByModel as Record<string, unknown>)) {
        if (mid && typeof fb === "boolean") fastByModel[mid] = fb;
      }
    }
    const lastModel = typeof rec.lastModel === "string" ? rec.lastModel : "";
    if (!lastModel && Object.keys(effortByModel).length === 0 && Object.keys(fastByModel).length === 0) {
      continue;
    }
    out[k] = { lastModel, effortByModel, fastByModel };
  }
  return out;
}

export function sanitizeSessionFavoriteAnchors(raw: unknown): Record<string, string | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string | null> = {};
  for (const [sessionId, uid] of Object.entries(raw as Record<string, unknown>)) {
    if (!sessionId) continue;
    if (typeof uid === "string" && uid.length > 0) {
      out[sessionId] = uid;
    }
  }
  return out;
}

const VALID_NON_PLAN_PERMS = new Set(["default", "acceptEdits", "auto", "bypassPermissions"]);

export function sanitizePreviousNonPlanPermissions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [sessionId, mode] of Object.entries(raw as Record<string, unknown>)) {
    if (!sessionId) continue;
    if (typeof mode === "string" && VALID_NON_PLAN_PERMS.has(mode)) {
      out[sessionId] = mode;
    }
  }
  return out;
}

function persistKey(suffix: string, value: unknown): void {
  const key = scopedStorageKey(suffix);
  if (!key) return;
  void Storage.setItem(key, JSON.stringify(value)).catch((err) =>
    reportSilentError(`modelPrefs.persist.${suffix}`, err),
  );
}

function flushFavorites(): void {
  if (hydrationInFlight) {
    dirtyFavorites = true;
    return;
  }
  persistKey(FAVORITES_STORAGE_SUFFIX, modelFavoritesState());
}

function flushOverrides(): void {
  if (hydrationInFlight) {
    dirtyOverrides = true;
    return;
  }
  persistKey(ENGINE_OVERRIDES_STORAGE_SUFFIX, modelEngineOverridesState());
}

function flushMemory(): void {
  if (hydrationInFlight) {
    dirtyMemory = true;
    return;
  }
  persistKey(PROVIDER_MEMORY_STORAGE_SUFFIX, providerModelMemoryState());
}

function flushAnchors(): void {
  if (hydrationInFlight) {
    dirtyAnchors = true;
    return;
  }
  persistKey(SESSION_ANCHORS_STORAGE_SUFFIX, sessionFavoriteAnchorBySession());
}

function flushPrevPerms(): void {
  if (hydrationInFlight) {
    dirtyPrevPerms = true;
    return;
  }
  persistKey(PREV_NON_PLAN_PERM_STORAGE_SUFFIX, previousNonPlanPermissionBySession());
}

/** Hydrates all 5 model preference namespaces for the active Real-mode account with op-log replay. */
export async function hydrateModelPrefsForAccount(owner: string): Promise<void> {
  const favKey = scopedStorageKey(FAVORITES_STORAGE_SUFFIX, owner);
  const ovKey = scopedStorageKey(ENGINE_OVERRIDES_STORAGE_SUFFIX, owner);
  const memKey = scopedStorageKey(PROVIDER_MEMORY_STORAGE_SUFFIX, owner);
  const anchorKey = scopedStorageKey(SESSION_ANCHORS_STORAGE_SUFFIX, owner);
  const prevPermKey = scopedStorageKey(PREV_NON_PLAN_PERM_STORAGE_SUFFIX, owner);
  if (!favKey || !ovKey || !memKey || !anchorKey || !prevPermKey) return;

  hydrationInFlight = true;
  dirtyFavorites = false;
  dirtyOverrides = false;
  dirtyMemory = false;
  dirtyAnchors = false;
  dirtyPrevPerms = false;
  pendingFavoriteOps = [];
  pendingOverrideOps = [];
  pendingMemoryOps = [];
  pendingAnchorOps = [];
  pendingPrevPermOps = [];

  try {
    const [rawFav, rawOv, rawMem, rawAnchors, rawPrevPerms] = await Promise.all([
      Storage.getItem(favKey),
      Storage.getItem(ovKey),
      Storage.getItem(memKey),
      Storage.getItem(anchorKey),
      Storage.getItem(prevPermKey),
    ]);

    replayingOps = true;
    try {
      if (rawFav) {
        const hydrated = sanitizeFavoritesState(JSON.parse(rawFav));
        modelFavoritesState.set(hydrated);
        const ops = pendingFavoriteOps;
        pendingFavoriteOps = [];
        for (const op of ops) op();
      }

      if (rawOv) {
        const hydratedOv = sanitizeEngineOverrides(JSON.parse(rawOv));
        modelEngineOverridesState.set(hydratedOv);
        const ops = pendingOverrideOps;
        pendingOverrideOps = [];
        for (const op of ops) op();
      }

      if (rawMem) {
        const hydratedMem = sanitizeProviderMemory(JSON.parse(rawMem));
        providerModelMemoryState.set(hydratedMem);
        const ops = pendingMemoryOps;
        pendingMemoryOps = [];
        for (const op of ops) op();
      }

      if (rawAnchors) {
        const hydratedAnchors = sanitizeSessionFavoriteAnchors(JSON.parse(rawAnchors));
        sessionFavoriteAnchorBySession.set(hydratedAnchors);
        const ops = pendingAnchorOps;
        pendingAnchorOps = [];
        for (const op of ops) op();
      }

      if (rawPrevPerms) {
        const hydratedPrevPerms = sanitizePreviousNonPlanPermissions(JSON.parse(rawPrevPerms));
        previousNonPlanPermissionBySession.set(hydratedPrevPerms);
        const ops = pendingPrevPermOps;
        pendingPrevPermOps = [];
        for (const op of ops) op();
      }
    } finally {
      replayingOps = false;
    }
  } catch (err) {
    reportSilentError("modelPrefs.hydrate", err);
  } finally {
    hydrationInFlight = false;
    pendingFavoriteOps = [];
    pendingOverrideOps = [];
    pendingMemoryOps = [];
    pendingAnchorOps = [];
    pendingPrevPermOps = [];
    if (dirtyFavorites) {
      dirtyFavorites = false;
      persistKey(FAVORITES_STORAGE_SUFFIX, modelFavoritesState());
    }
    if (dirtyOverrides) {
      dirtyOverrides = false;
      persistKey(ENGINE_OVERRIDES_STORAGE_SUFFIX, modelEngineOverridesState());
    }
    if (dirtyMemory) {
      dirtyMemory = false;
      persistKey(PROVIDER_MEMORY_STORAGE_SUFFIX, providerModelMemoryState());
    }
    if (dirtyAnchors) {
      dirtyAnchors = false;
      persistKey(SESSION_ANCHORS_STORAGE_SUFFIX, sessionFavoriteAnchorBySession());
    }
    if (dirtyPrevPerms) {
      dirtyPrevPerms = false;
      persistKey(PREV_NON_PLAN_PERM_STORAGE_SUFFIX, previousNonPlanPermissionBySession());
    }
  }
}

/** Clears all account-scoped model preferences on logout / account switch. */
export function resetModelPrefsState(): void {
  hydrationInFlight = false;
  dirtyFavorites = false;
  dirtyOverrides = false;
  dirtyMemory = false;
  dirtyAnchors = false;
  dirtyPrevPerms = false;
  pendingFavoriteOps = [];
  pendingOverrideOps = [];
  pendingMemoryOps = [];
  pendingAnchorOps = [];
  pendingPrevPermOps = [];
  modelFavoritesState.set(emptyFavoritesState());
  modelEngineOverridesState.set({});
  providerModelMemoryState.set({});
  sessionFavoriteAnchorBySession.set({});
  clearPreviousNonPlanPermissionModes();
}

// ── Favorites API ───────────────────────────────────────────────────────────

let replayingOps = false;

function recordOp(queue: Array<() => void>, fn: () => void): void {
  if (hydrationInFlight && !replayingOps) {
    queue.push(fn);
  }
}

export function getModelFavorites(): readonly ModelFavoriteItem[] {
  return modelFavoritesState().items;
}

export function getModelFavorite(uid: string): ModelFavoriteItem | undefined {
  return modelFavoritesState().items.find((item) => item.uid === uid);
}

export function addModelFavorite(rawConfig: ModelFavoriteConfig): ModelFavoriteItem | null {
  const config = normalizeFavoriteConfig(rawConfig);
  if (!config) return null;
  recordOp(pendingFavoriteOps, () => {
    addModelFavorite(config);
  });
  const cur = modelFavoritesState();
  const id = favoriteIdentityOf(config);
  const existing = cur.items.find((item) => favoriteIdentityOf(item) === id);
  if (existing) return existing;
  const created: ModelFavoriteItem = { uid: `${UID_PREFIX}${cur.uidSeq}`, ...config };
  modelFavoritesState.set({
    ...cur,
    uidSeq: cur.uidSeq + 1,
    items: [...cur.items, created],
  });
  flushFavorites();
  return created;
}

export function updateModelFavorite(uid: string, patch: ModelFavoritePatch): ModelFavoriteItem | null {
  recordOp(pendingFavoriteOps, () => {
    updateModelFavorite(uid, patch);
  });
  const cur = modelFavoritesState();
  const index = cur.items.findIndex((item) => item.uid === uid);
  if (index === -1) return null;
  const prev = cur.items[index];
  const candidate = normalizeFavoriteConfig({
    providerId: prev.providerId,
    modelId: prev.modelId,
    agent: patch.agent !== undefined ? patch.agent : prev.agent,
    effort: patch.effort === null ? undefined : patch.effort !== undefined ? patch.effort : prev.effort,
    fast: patch.fast !== undefined ? (patch.fast ? true : undefined) : prev.fast,
  });
  if (!candidate) return null;
  const nextItem: ModelFavoriteItem = { uid: prev.uid, ...candidate };
  if (favoriteIdentityOf(nextItem) === favoriteIdentityOf(prev)) return prev;
  const nextItems = [...cur.items];
  nextItems[index] = nextItem;
  modelFavoritesState.set({ ...cur, items: nextItems });
  flushFavorites();
  return nextItem;
}

export function removeModelFavorite(uid: string): boolean {
  recordOp(pendingFavoriteOps, () => {
    removeModelFavorite(uid);
  });
  const cur = modelFavoritesState();
  const nextItems = cur.items.filter((item) => item.uid !== uid);
  if (nextItems.length === cur.items.length) {
    if (hydrationInFlight && !replayingOps) {
      dirtyFavorites = true;
    }
    return false;
  }
  modelFavoritesState.set({ ...cur, items: nextItems });
  flushFavorites();
  return true;
}

export function seedDefaultFavorite(rawConfig: ModelFavoriteConfig): ModelFavoriteItem | null {
  recordOp(pendingFavoriteOps, () => {
    seedDefaultFavorite(rawConfig);
  });
  const cur = modelFavoritesState();
  if (cur.seeded) return null;
  if (cur.items.length > 0) {
    modelFavoritesState.set({ ...cur, seeded: true });
    flushFavorites();
    return null;
  }
  const config = normalizeFavoriteConfig({
    providerId: rawConfig.providerId,
    modelId: rawConfig.modelId,
    agent: rawConfig.agent,
  });
  if (!config) return null;
  const created: ModelFavoriteItem = { uid: `${UID_PREFIX}${cur.uidSeq}`, ...config };
  modelFavoritesState.set({
    uidSeq: cur.uidSeq + 1,
    items: [created],
    seeded: true,
  });
  flushFavorites();
  return created;
}

// ── Engine Override API ─────────────────────────────────────────────────────

function engineOverrideKey(providerId: string, modelId: string): string {
  return `${providerId}:${modelId}`;
}

export function getModelEngineOverride(
  providerId: string,
  modelId: string,
): UnifiedEngine | undefined {
  if (!isUsableProviderId(providerId) || !modelId) return undefined;
  return modelEngineOverridesState()[engineOverrideKey(providerId, modelId)]?.agent;
}

export function setModelEngineOverride(
  providerId: string,
  modelId: string,
  agent: UnifiedEngine,
): void {
  if (!isUsableProviderId(providerId) || !modelId || !isSelectableEngine(agent)) return;
  recordOp(pendingOverrideOps, () => {
    setModelEngineOverride(providerId, modelId, agent);
  });
  const k = engineOverrideKey(providerId, modelId);
  const cur = modelEngineOverridesState();
  if (cur[k]?.agent === agent) return;
  modelEngineOverridesState.set({ ...cur, [k]: { agent } });
  flushOverrides();
}

export function clearModelEngineOverride(providerId: string, modelId: string): void {
  if (!isUsableProviderId(providerId) || !modelId) return;
  recordOp(pendingOverrideOps, () => {
    clearModelEngineOverride(providerId, modelId);
  });
  const k = engineOverrideKey(providerId, modelId);
  const cur = modelEngineOverridesState();
  if (!(k in cur)) {
    if (hydrationInFlight && !replayingOps) dirtyOverrides = true;
    return;
  }
  const next = { ...cur };
  delete next[k];
  modelEngineOverridesState.set(next);
  flushOverrides();
}

// ── Provider Model Memory API ───────────────────────────────────────────────

function memorySlotKey(agent: AgentEngine, providerId: string): string {
  return `${agent}:${providerId}`;
}

function presetSlotKey(agent: AgentEngine): string {
  return memorySlotKey(agent, MODEL_PRESET_SLOT_ID);
}

export function getProviderModelEffort(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
): Effort | undefined {
  if (!providerId || !modelId) return undefined;
  const map = providerModelMemoryState();
  return (
    map[presetSlotKey(agent)]?.effortByModel[modelId] ??
    map[memorySlotKey(agent, providerId)]?.effortByModel[modelId]
  );
}

function writeModelEffort(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
  effort: Effort,
  updateLastModel: boolean,
): void {
  if (!isUsableProviderId(providerId) || !modelId || !isCanonicalEffort(effort)) return;
  recordOp(pendingMemoryOps, () => {
    writeModelEffort(agent, providerId, modelId, effort, updateLastModel);
  });
  const map = providerModelMemoryState();
  const pKey = memorySlotKey(agent, providerId);
  const gKey = presetSlotKey(agent);
  const provider = map[pKey];
  const preset = map[gKey];
  const lastModel = updateLastModel ? modelId : (provider?.lastModel ?? "");
  if (
    provider?.lastModel === lastModel &&
    provider.effortByModel[modelId] === effort &&
    preset?.effortByModel[modelId] === effort
  ) {
    return;
  }
  providerModelMemoryState.set({
    ...map,
    [pKey]: {
      lastModel,
      effortByModel: { ...(provider?.effortByModel ?? {}), [modelId]: effort },
      fastByModel: provider?.fastByModel ?? {},
    },
    [gKey]: {
      lastModel: "",
      effortByModel: { ...(preset?.effortByModel ?? {}), [modelId]: effort },
      fastByModel: preset?.fastByModel ?? {},
    },
  });
  flushMemory();
}

export function setProviderModelEffort(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
  effort: Effort,
): void {
  writeModelEffort(agent, providerId, modelId, effort, false);
}

export function setProviderModelChoice(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
  effort: Effort,
): void {
  writeModelEffort(agent, providerId, modelId, effort, true);
}

export function clearProviderModelEffort(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
): void {
  if (!isUsableProviderId(providerId) || !modelId) return;
  recordOp(pendingMemoryOps, () => {
    clearProviderModelEffort(agent, providerId, modelId);
  });
  const map = providerModelMemoryState();
  const pKey = memorySlotKey(agent, providerId);
  const gKey = presetSlotKey(agent);
  const provider = map[pKey];
  const preset = map[gKey];
  if (!provider?.effortByModel[modelId] && !preset?.effortByModel[modelId]) {
    if (hydrationInFlight && !replayingOps) dirtyMemory = true;
    return;
  }
  const next = { ...map };
  for (const key of [pKey, gKey]) {
    const slot = next[key];
    if (!slot || !(modelId in slot.effortByModel)) continue;
    const nextEfforts = { ...slot.effortByModel };
    delete nextEfforts[modelId];
    if (!slot.lastModel && Object.keys(nextEfforts).length === 0 && Object.keys(slot.fastByModel).length === 0) {
      delete next[key];
    } else {
      next[key] = { ...slot, effortByModel: nextEfforts };
    }
  }
  providerModelMemoryState.set(next);
  flushMemory();
}

export function getProviderModelFast(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
): boolean | undefined {
  if (!providerId || !modelId) return undefined;
  const map = providerModelMemoryState();
  return (
    map[presetSlotKey(agent)]?.fastByModel[modelId] ??
    map[memorySlotKey(agent, providerId)]?.fastByModel[modelId]
  );
}

export function setProviderModelFast(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
  enabled: boolean,
): void {
  if (!isUsableProviderId(providerId) || !modelId) return;
  recordOp(pendingMemoryOps, () => {
    setProviderModelFast(agent, providerId, modelId, enabled);
  });
  const map = providerModelMemoryState();
  const pKey = memorySlotKey(agent, providerId);
  const gKey = presetSlotKey(agent);
  const provider = map[pKey];
  const preset = map[gKey];
  if (provider?.fastByModel[modelId] === enabled && preset?.fastByModel[modelId] === enabled) return;
  providerModelMemoryState.set({
    ...map,
    [pKey]: {
      lastModel: provider?.lastModel ?? "",
      effortByModel: provider?.effortByModel ?? {},
      fastByModel: { ...(provider?.fastByModel ?? {}), [modelId]: enabled },
    },
    [gKey]: {
      lastModel: "",
      effortByModel: preset?.effortByModel ?? {},
      fastByModel: { ...(preset?.fastByModel ?? {}), [modelId]: enabled },
    },
  });
  flushMemory();
}

export function clearProviderModelFast(
  agent: AgentEngine,
  providerId: string,
  modelId: string,
): void {
  if (!isUsableProviderId(providerId) || !modelId) return;
  recordOp(pendingMemoryOps, () => {
    clearProviderModelFast(agent, providerId, modelId);
  });
  const map = providerModelMemoryState();
  const pKey = memorySlotKey(agent, providerId);
  const gKey = presetSlotKey(agent);
  const provider = map[pKey];
  const preset = map[gKey];
  if (provider?.fastByModel[modelId] === undefined && preset?.fastByModel[modelId] === undefined) {
    if (hydrationInFlight && !replayingOps) dirtyMemory = true;
    return;
  }
  const next = { ...map };
  for (const key of [pKey, gKey]) {
    const slot = next[key];
    if (!slot || !(modelId in slot.fastByModel)) continue;
    const nextFast = { ...slot.fastByModel };
    delete nextFast[modelId];
    if (!slot.lastModel && Object.keys(slot.effortByModel).length === 0 && Object.keys(nextFast).length === 0) {
      delete next[key];
    } else {
      next[key] = { ...slot, fastByModel: nextFast };
    }
  }
  providerModelMemoryState.set(next);
  flushMemory();
}

export function setSessionFavoriteAnchor(sessionId: string, uid: string | null): void {
  if (!sessionId) return;
  recordOp(pendingAnchorOps, () => {
    setSessionFavoriteAnchor(sessionId, uid);
  });
  sessionFavoriteAnchorBySession.update((prev) => {
    const next = { ...prev };
    if (uid) {
      next[sessionId] = uid;
    } else {
      delete next[sessionId];
    }
    return next;
  });
  flushAnchors();
}

export function getSessionFavoriteAnchor(sessionId: string | null | undefined): string | null {
  if (!sessionId) return null;
  return sessionFavoriteAnchorBySession()[sessionId] ?? null;
}

export function rememberNonPlanPermissionMode(sessionId: string, mode: string): void {
  if (!sessionId || !VALID_NON_PLAN_PERMS.has(mode)) return;
  recordOp(pendingPrevPermOps, () => {
    rememberNonPlanPermissionMode(sessionId, mode);
  });
  if (previousNonPlanPermissionBySession()[sessionId] === mode) return;
  previousNonPlanPermissionBySession.update((prev) => ({ ...prev, [sessionId]: mode }));
  flushPrevPerms();
}

export function getPreviousNonPlanPermissionMode(sessionId: string | null | undefined): string | null {
  if (!sessionId) return null;
  return previousNonPlanPermissionBySession()[sessionId] ?? null;
}

export function clearPreviousNonPlanPermissionModes(): void {
  previousNonPlanPermissionBySession.set({});
}

export function createModelMemoryAccessors(): ModelMemoryAccessors {
  return {
    getEffort: getProviderModelEffort,
    setEffort: setProviderModelEffort,
    setChoice: setProviderModelChoice,
    getFast: getProviderModelFast,
    setFast: setProviderModelFast,
    clearEffort: clearProviderModelEffort,
    clearFast: clearProviderModelFast,
  };
}
