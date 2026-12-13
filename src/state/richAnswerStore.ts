/**
 * Account-scoped interactive view-state & send-receipt store for `RichAnswer` (`cindy-ui`).
 *
 * Isolated per Real-mode account via `scopedStorageKey`, validated against upstream bounds
 * (2048 keys/entry, 64KB/entry, 512KB total bundle, `ID_RE` + primitive `RichValue` whitelist),
 * merged field-by-field on cold-restart hydration, and cleared on logout via `resetRichAnswerState()`.
 */
import { Storage, signal } from "nsh";
import type { RichValue } from "../components/chat/richAnswerModel";
import { reportSilentError } from "./diagnosticsStore";
import { scopedStorageKey } from "./persistence";

const VIEW_STATE_STORAGE_SUFFIX = "richAnswer.viewState.v1";
const MAX_STATE_ENTRIES = 256;
const MAX_KEYS_PER_ENTRY = 2048;
const MAX_ENTRY_BYTES = 65_536;
const MAX_STORAGE_BYTES = 524_288;
const SAFE_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export const richAnswerStateMap = signal<Record<string, Record<string, RichValue>>>({});
export const richSendPendingMap = signal<Record<string, boolean>>({});
export const richSendFailedMap = signal<Record<string, boolean>>({});

function isValidRichValue(v: unknown): v is RichValue {
  if (typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= 16_000;
  return false;
}

function sanitizeEntryRecord(raw: unknown): Record<string, RichValue> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, RichValue> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_KEYS_PER_ENTRY) break;
    if (!SAFE_KEY_RE.test(k) || !isValidRichValue(v)) continue;
    Object.defineProperty(out, k, { value: v, enumerable: true, configurable: true, writable: true });
    count += 1;
  }
  if (count === 0) return null;
  const serialized = JSON.stringify(out);
  if (serialized.length > MAX_ENTRY_BYTES) return null;
  return out;
}

function serializeBoundedEntries(
  map: Record<string, Record<string, RichValue>>,
): string {
  const entries = Object.entries(map).slice(-MAX_STATE_ENTRIES);
  // Drop oldest entries if total serialized bundle exceeds 512KB so hydration never rejects the whole bundle.
  let start = 0;
  while (start < entries.length) {
    const json = JSON.stringify({ version: 1, entries: entries.slice(start) });
    if (json.length <= MAX_STORAGE_BYTES) return json;
    start += Math.max(1, Math.ceil((entries.length - start) / 4));
  }
  return JSON.stringify({ version: 1, entries: [] });
}

let hydrationInFlight = false;
let pendingFlushAfterHydrate = false;

function persistRichAnswerState(): void {
  if (hydrationInFlight) {
    pendingFlushAfterHydrate = true;
    return;
  }
  const key = scopedStorageKey(VIEW_STATE_STORAGE_SUFFIX);
  if (!key) return;
  const payload = serializeBoundedEntries(richAnswerStateMap());
  void Storage.setItem(key, payload).catch((err) =>
    reportSilentError("RichAnswer.persistState", err),
  );
}

export async function hydrateRichAnswerState(owner: string): Promise<void> {
  const key = scopedStorageKey(VIEW_STATE_STORAGE_SUFFIX, owner);
  if (!key) return;
  hydrationInFlight = true;
  pendingFlushAfterHydrate = false;
  try {
    const raw = await Storage.getItem(key);
    if (!raw || raw.length > MAX_STORAGE_BYTES) return;
    const parsed = JSON.parse(raw) as { version?: number; entries?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return;
    const hydrated: Record<string, Record<string, RichValue>> = {};
    for (const pair of parsed.entries.slice(-MAX_STATE_ENTRIES)) {
      if (!Array.isArray(pair) || typeof pair[0] !== "string" || pair[0].length > 256) {
        continue;
      }
      const clean = sanitizeEntryRecord(pair[1]);
      if (!clean) continue;
      hydrated[pair[0]] = clean;
    }
    const current = richAnswerStateMap();
    const merged: Record<string, Record<string, RichValue>> = { ...hydrated };
    // Merge per-field inside each stateKey so live edits win without clobbering sibling hydrated fields.
    for (const [sk, liveRec] of Object.entries(current)) {
      merged[sk] = { ...(hydrated[sk] ?? {}), ...liveRec };
    }
    richAnswerStateMap.set(merged);
  } catch (err) {
    reportSilentError("RichAnswer.hydrateState", err);
  } finally {
    hydrationInFlight = false;
    if (pendingFlushAfterHydrate) {
      pendingFlushAfterHydrate = false;
      persistRichAnswerState();
    }
  }
}

export function resetRichAnswerState(): void {
  hydrationInFlight = false;
  pendingFlushAfterHydrate = false;
  richAnswerStateMap.set({});
  richSendPendingMap.set({});
  richSendFailedMap.set({});
}

export function patchRichAnswerValues(
  stateKey: string,
  patch: Record<string, RichValue>,
): void {
  const validPatch: Record<string, RichValue> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (SAFE_KEY_RE.test(k) && isValidRichValue(v)) {
      Object.defineProperty(validPatch, k, {
        value: v,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  if (Object.keys(validPatch).length === 0) return;
  const prev = richAnswerStateMap();
  const merged = sanitizeEntryRecord({ ...(prev[stateKey] ?? {}), ...validPatch });
  if (!merged) return;
  const keys = Object.keys(prev).filter((k) => k !== stateKey);
  const next: Record<string, Record<string, RichValue>> = {};
  for (const k of keys.slice(-(MAX_STATE_ENTRIES - 1))) {
    next[k] = prev[k];
  }
  next[stateKey] = merged;
  richAnswerStateMap.set(next);
  persistRichAnswerState();
}
