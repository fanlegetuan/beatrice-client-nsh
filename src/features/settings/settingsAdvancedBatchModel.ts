/**
 * Pure models, account-isolated persistence, and wire actions for M5 Batch 3 Settings:
 *   - `CompactionSection` (`compaction-settings-store.ts`, `hooks/useCompactionSettings.ts`)
 *   - `QuotaRetrySection` (`QuotaRetrySection.tsx`, `features/team/useTeamMe.ts`: `GET/PATCH /team/v1/me`)
 *   - `TipsSection` (`TipsSection.tsx`, `SilentEncryptedRetryCell.tsx`, `usePromptRecommendationPreference.ts`)
 *
 * AWB compliance:
 *   - `TipsSection` strictly omits `ChatEmbeddingCell` per upstream `TipsSection.tsx:91-93`
 *     (AWB operator mode has no Beatrice cloud embedding gateway key).
 */
import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import { fetchTeamMeSettings, patchTeamMeSettings } from "../../transport/teamP1Client";
import { teamMeOnboardedAt } from "../team/teamOnboardingModel";
import type { AwbSessionCredentials, ConnectionMode } from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. Claude Code Context Compaction (`compaction-settings-store.ts` & `useCompactionSettings.ts`)
// ---------------------------------------------------------------------------

/** Upstream `compaction-settings-store.ts:25-27` & `useCompactionSettings.ts:10-11`. */
export const COMPACTION_MIN_PCT = 50;
export const COMPACTION_MAX_PCT = 95;
export const COMPACTION_DEFAULT_PCT = 75;
export const COMPACTION_WRITE_DEBOUNCE_MS = 300;

const COMPACTION_PCT_SUFFIX = "pref.compaction.claudeAutoCompactPct";

export const compactionPct = signal<number>(COMPACTION_DEFAULT_PCT);
export const compactionCustomized = signal<boolean>(false);

/** Upstream `compaction-settings-store.ts:37-40`. */
export function clampCompactionPct(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return COMPACTION_DEFAULT_PCT;
  return Math.min(COMPACTION_MAX_PCT, Math.max(COMPACTION_MIN_PCT, Math.round(value)));
}

function compactionStorageKey(explicitOwner?: string): string {
  return scopedStorageKey(COMPACTION_PCT_SUFFIX, explicitOwner) ?? `beatrice.${COMPACTION_PCT_SUFFIX}`;
}

let compactionDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let compactionPendingOwner: string | undefined;
let compactionWriteQueue: Promise<void> = Promise.resolve();

function enqueueCompactionWrite(
  gen: number,
  explicitOwner: string | undefined,
  action: () => Promise<void>,
): Promise<void> {
  const next = compactionWriteQueue.then(async () => {
    if (gen !== batch3PrefGen) return;
    await action();
  });
  compactionWriteQueue = next.catch((err) => reportSilentError("settings.compaction.save", err));
  void explicitOwner;
  return compactionWriteQueue;
}

/** Updates reactive compaction threshold immediately and debounces Storage persistence (300ms). */
export function setCompactionPctPref(
  nextPct: number,
  explicitOwner?: string,
  debounceMs = COMPACTION_WRITE_DEBOUNCE_MS,
): number {
  const clamped = clampCompactionPct(nextPct);
  compactionPct.set(clamped);
  compactionCustomized.set(clamped !== COMPACTION_DEFAULT_PCT);
  const gen = batch3PrefGen;
  if (compactionDebounceTimer !== null) {
    clearTimeout(compactionDebounceTimer);
    compactionDebounceTimer = null;
  }
  compactionPendingOwner = explicitOwner;
  const persist = () => {
    compactionDebounceTimer = null;
    compactionPendingOwner = undefined;
    const key = compactionStorageKey(explicitOwner);
    void enqueueCompactionWrite(gen, explicitOwner, async () => {
      if (compactionPct() === COMPACTION_DEFAULT_PCT) {
        await Storage.removeItem(key);
      } else {
        await Storage.setItem(key, String(compactionPct()));
      }
    });
  };
  if (debounceMs <= 0) {
    persist();
  } else {
    compactionDebounceTimer = setTimeout(persist, debounceMs);
  }
  return clamped;
}

/** Flushes any pending debounced compaction write immediately (used on unmount & tests). */
export async function flushCompactionPctPersist(): Promise<void> {
  if (compactionDebounceTimer !== null) {
    clearTimeout(compactionDebounceTimer);
    compactionDebounceTimer = null;
    const owner = compactionPendingOwner;
    compactionPendingOwner = undefined;
    const gen = batch3PrefGen;
    const key = compactionStorageKey(owner);
    await enqueueCompactionWrite(gen, owner, async () => {
      if (compactionPct() === COMPACTION_DEFAULT_PCT) {
        await Storage.removeItem(key);
      } else {
        await Storage.setItem(key, String(compactionPct()));
      }
    });
    return;
  }
  await compactionWriteQueue;
}

/** Resets compaction pct back to default (75%), removing the override key serially via compactionWriteQueue (Rule 20). */
export async function resetCompactionPctPref(explicitOwner?: string): Promise<number> {
  if (compactionDebounceTimer !== null) {
    clearTimeout(compactionDebounceTimer);
    compactionDebounceTimer = null;
    compactionPendingOwner = undefined;
  }
  const gen = batch3PrefGen;
  const key = compactionStorageKey(explicitOwner);
  let writeError: unknown = null;
  await enqueueCompactionWrite(gen, explicitOwner, async () => {
    try {
      await Storage.removeItem(key);
    } catch (err) {
      writeError = err;
      throw err;
    }
  });
  if (writeError) throw writeError;
  if (gen !== batch3PrefGen) return COMPACTION_DEFAULT_PCT;
  compactionPct.set(COMPACTION_DEFAULT_PCT);
  compactionCustomized.set(false);
  return COMPACTION_DEFAULT_PCT;
}

// ---------------------------------------------------------------------------
// 2. Quota Auto-Resume / Auto-Retry (`QuotaRetrySection.tsx` & `/team/v1/me`)
// ---------------------------------------------------------------------------

export type QuotaRetryMode = "solo" | "team";
export type QuotaRetryWireKey = "solo_quota_auto_resume" | "team_quota_auto_retry";

const QUOTA_SOLO_SUFFIX = "pref.quotaRetry.soloAutoResume";
const QUOTA_TEAM_SUFFIX = "pref.quotaRetry.teamAutoRetry";

export const soloQuotaAutoResume = signal<boolean>(true);
export const teamQuotaAutoRetry = signal<boolean>(true);

const quotaSaveEpoch: Record<QuotaRetryMode, number> = { solo: 0, team: 0 };

export function quotaRetryWireKey(mode: QuotaRetryMode): QuotaRetryWireKey {
  return mode === "solo" ? "solo_quota_auto_resume" : "team_quota_auto_retry";
}

function quotaRetryStorageKey(mode: QuotaRetryMode, explicitOwner?: string): string {
  const suffix = mode === "solo" ? QUOTA_SOLO_SUFFIX : QUOTA_TEAM_SUFFIX;
  return scopedStorageKey(suffix, explicitOwner) ?? `beatrice.${suffix}`;
}

export async function hydrateQuotaRetryFromServer(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  refreshToken?: RefreshTokenFn;
  explicitOwner?: string;
}): Promise<void> {
  if (params.mode !== "real" || !params.creds) return;
  const gen = batch3PrefGen;
  const soloEpoch = quotaSaveEpoch.solo;
  const teamEpoch = quotaSaveEpoch.team;
  const soloKey = quotaRetryStorageKey("solo", params.explicitOwner);
  const teamKey = quotaRetryStorageKey("team", params.explicitOwner);
  try {
    const me = await fetchTeamMeSettings(params.creds, params.refreshToken);
    if (gen !== batch3PrefGen) return;
    teamMeOnboardedAt.set(me.onboarded_at ?? null);
    const writes: Promise<void>[] = [];
    if (soloEpoch === quotaSaveEpoch.solo) {
      const soloVal = me.solo_quota_auto_resume !== false;
      soloQuotaAutoResume.set(soloVal);
      writes.push(Storage.setItem(soloKey, soloVal ? "true" : "false"));
    }
    if (teamEpoch === quotaSaveEpoch.team) {
      const teamVal = me.team_quota_auto_retry !== false;
      teamQuotaAutoRetry.set(teamVal);
      writes.push(Storage.setItem(teamKey, teamVal ? "true" : "false"));
    }
    if (writes.length > 0) await Promise.all(writes);
  } catch (err) {
    reportSilentError("settings.quotaRetry.hydrate", err);
  }
}

/**
 * Persists `solo_quota_auto_resume` or `team_quota_auto_retry` to Control Plane `PATCH /team/v1/me`
 * (Real mode) and account-scoped Storage cache. Locks storage key & generation before `await` so
 * account switching can never pollute another account's Storage, and increments per-mode save epoch
 * so slower `GET /team/v1/me` responses never clobber a newer `PATCH`.
 */
export async function saveQuotaRetryPrefAction(params: {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  quotaMode: QuotaRetryMode;
  enabled: boolean;
  refreshToken?: RefreshTokenFn;
  explicitOwner?: string;
}): Promise<boolean> {
  const gen = batch3PrefGen;
  const key = quotaRetryStorageKey(params.quotaMode, params.explicitOwner);
  const wireKey = quotaRetryWireKey(params.quotaMode);
  const saveEpoch = ++quotaSaveEpoch[params.quotaMode];
  if (params.mode === "real" && params.creds) {
    await patchTeamMeSettings(
      params.creds,
      { [wireKey]: params.enabled },
      params.refreshToken,
    );
  }
  if (gen !== batch3PrefGen || saveEpoch !== quotaSaveEpoch[params.quotaMode]) {
    return params.enabled;
  }
  await Storage.setItem(key, params.enabled ? "true" : "false");
  if (gen !== batch3PrefGen || saveEpoch !== quotaSaveEpoch[params.quotaMode]) {
    return params.enabled;
  }
  if (params.quotaMode === "solo") soloQuotaAutoResume.set(params.enabled);
  else teamQuotaAutoRetry.set(params.enabled);
  return params.enabled;
}

// ---------------------------------------------------------------------------
// 3. TipsSection: Prompt Recommendation & Silent Encrypted Retry
// ---------------------------------------------------------------------------

/** Upstream `silent-encrypted-retry-store.ts:25-27` & `usePromptRecommendationPreference.ts:26`. */
export const DEFAULT_PROMPT_RECOMMENDATION_ENABLED = true;
export const DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED = true;

const PROMPT_REC_SUFFIX = "pref.tips.promptRecommendation";
const SILENT_RETRY_SUFFIX = "pref.tips.silentEncryptedRetry";

export const promptRecommendationEnabled = signal<boolean>(DEFAULT_PROMPT_RECOMMENDATION_ENABLED);
export const silentEncryptedRetryEnabled = signal<boolean>(DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED);
export const silentEncryptedRetryCustomized = signal<boolean>(false);

function promptRecKey(explicitOwner?: string): string {
  return scopedStorageKey(PROMPT_REC_SUFFIX, explicitOwner) ?? `beatrice.${PROMPT_REC_SUFFIX}`;
}

function silentRetryKey(explicitOwner?: string): string {
  return scopedStorageKey(SILENT_RETRY_SUFFIX, explicitOwner) ?? `beatrice.${SILENT_RETRY_SUFFIX}`;
}

/** Upstream `usePromptRecommendationPreference.ts:53-66`: persists explicit user choice. */
export async function setPromptRecommendationPref(
  enabled: boolean,
  explicitOwner?: string,
): Promise<boolean> {
  const gen = batch3PrefGen;
  promptRecommendationEnabled.set(enabled);
  const key = promptRecKey(explicitOwner);
  try {
    await Storage.setItem(key, enabled ? "true" : "false");
  } catch (err) {
    reportSilentError("settings.promptRec.save", err);
  }
  if (gen !== batch3PrefGen) return DEFAULT_PROMPT_RECOMMENDATION_ENABLED;
  return enabled;
}

/** Upstream `SilentEncryptedRetryCell.tsx:19-46` + Rule 20 override storage. */
export async function setSilentEncryptedRetryPref(
  enabled: boolean,
  explicitOwner?: string,
): Promise<{ enabled: boolean; isCustomized: boolean }> {
  const gen = batch3PrefGen;
  const key = silentRetryKey(explicitOwner);
  if (enabled === DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED) {
    await Storage.removeItem(key);
  } else {
    await Storage.setItem(key, "false");
  }
  if (gen !== batch3PrefGen) {
    return { enabled: DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED, isCustomized: false };
  }
  const isCustomized = enabled !== DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED;
  silentEncryptedRetryEnabled.set(enabled);
  silentEncryptedRetryCustomized.set(isCustomized);
  return { enabled, isCustomized };
}

export async function resetSilentEncryptedRetryPref(
  explicitOwner?: string,
): Promise<{ enabled: boolean; isCustomized: boolean }> {
  return setSilentEncryptedRetryPref(DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED, explicitOwner);
}

// ---------------------------------------------------------------------------
// 4. Account-Scoped Hydration & Reset Lifecycle (Generation-Guarded)
// ---------------------------------------------------------------------------

let batch3PrefGen = 0;

export function resetSettingsAdvancedBatchPrefs(): void {
  batch3PrefGen += 1;
  if (compactionDebounceTimer !== null) {
    clearTimeout(compactionDebounceTimer);
    compactionDebounceTimer = null;
    compactionPendingOwner = undefined;
  }
  compactionPct.set(COMPACTION_DEFAULT_PCT);
  compactionCustomized.set(false);
  soloQuotaAutoResume.set(true);
  teamQuotaAutoRetry.set(true);
  promptRecommendationEnabled.set(DEFAULT_PROMPT_RECOMMENDATION_ENABLED);
  silentEncryptedRetryEnabled.set(DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED);
  silentEncryptedRetryCustomized.set(false);
}

export async function loadSettingsAdvancedBatchPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++batch3PrefGen;
  if (compactionDebounceTimer !== null) {
    clearTimeout(compactionDebounceTimer);
    compactionDebounceTimer = null;
    compactionPendingOwner = undefined;
  }
  const cKey = compactionStorageKey(explicitOwner);
  const qSoloKey = quotaRetryStorageKey("solo", explicitOwner);
  const qTeamKey = quotaRetryStorageKey("team", explicitOwner);
  const pKey = promptRecKey(explicitOwner);
  const sKey = silentRetryKey(explicitOwner);
  try {
    const [rawComp, rawQSolo, rawQTeam, rawPrompt, rawSilent] = await Promise.all([
      Storage.getItem(cKey),
      Storage.getItem(qSoloKey),
      Storage.getItem(qTeamKey),
      Storage.getItem(pKey),
      Storage.getItem(sKey),
    ]);
    if (gen !== batch3PrefGen) return;

    if (rawComp !== null && rawComp.trim() !== "") {
      const parsed = clampCompactionPct(Number(rawComp));
      compactionPct.set(parsed);
      compactionCustomized.set(parsed !== COMPACTION_DEFAULT_PCT);
      if (parsed === COMPACTION_DEFAULT_PCT) {
        await Storage.removeItem(cKey);
      }
    } else {
      compactionPct.set(COMPACTION_DEFAULT_PCT);
      compactionCustomized.set(false);
    }

    soloQuotaAutoResume.set(rawQSolo !== "false");
    teamQuotaAutoRetry.set(rawQTeam !== "false");
    promptRecommendationEnabled.set(rawPrompt !== "false");

    if (rawSilent === "false") {
      silentEncryptedRetryEnabled.set(false);
      silentEncryptedRetryCustomized.set(true);
    } else {
      silentEncryptedRetryEnabled.set(DEFAULT_SILENT_ENCRYPTED_RETRY_ENABLED);
      silentEncryptedRetryCustomized.set(false);
      if (rawSilent !== null) {
        await Storage.removeItem(sKey);
      }
    }
  } catch (err) {
    reportSilentError("settings.advancedBatch.load", err);
  }
}
