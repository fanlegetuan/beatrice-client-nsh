import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";
import { scopedStorageKey } from "./persistence";
import {
  appendAcknowledgedNotice,
  isContextNoticeAcknowledgedInList,
  isWorktreeDismissedInList,
  parseAcknowledgedNoticeList,
  parseWorktreeDismissalEntries,
  removeWorktreeDismissalEntry,
  upsertWorktreeDismissalEntry,
  type LiveSessionErrorState,
  type WorktreeDismissalEntry,
} from "../components/chat/chatErrorsModel";

const CONTEXT_NOTICE_SUFFIX = "contextUsageNotice.v1";
const WORKTREE_DISMISSAL_SUFFIX = "worktreeRestoreBanner.dismissed.v1";

export interface CredentialSwitchWaitState {
  blockedBySessionIds: string[];
  clientId?: string;
}

export interface WorktreeRestoreProbeResult {
  state: "present" | "restorable" | "gone" | "no-worktree";
  hasSnapshot?: boolean;
  worktreePath?: string;
}

/** Per-session live error state (paired with `errorRetryTextBySession` for retry compatibility). */
export const liveErrorBySession = signal<Record<string, LiveSessionErrorState>>({});

/** Per-session Codex credential-switch wait state (mutually exclusive with live error). */
export const credentialSwitchWaitBySession = signal<Record<string, CredentialSwitchWaitState>>({});

/** Demo-mode worktree restore probe overrides (never used in Real mode). */
export const demoWorktreeRestoreProbeBySession = signal<Record<string, WorktreeRestoreProbeResult>>(
  {},
);

/** Account-scoped acknowledged session IDs for `ContextUsageNoticeBanner` (max 100 FIFO). */
export const acknowledgedContextUsageNotices = signal<string[]>([]);

/** Account-scoped dismissed `[sessionId, signature]` pairs for `WorktreeRestoreBanner` (max 200 FIFO). */
export const dismissedWorktreeRestoreBanners = signal<WorktreeDismissalEntry[]>([]);

export function setLiveSessionError(
  sessionId: string,
  state: LiveSessionErrorState | null,
): void {
  const next = { ...liveErrorBySession() };
  if (state) {
    next[sessionId] = state;
  } else {
    delete next[sessionId];
  }
  liveErrorBySession.set(next);
}

export function setCredentialSwitchWait(
  sessionId: string,
  state: CredentialSwitchWaitState | null,
): void {
  const next = { ...credentialSwitchWaitBySession() };
  if (state) {
    next[sessionId] = state;
  } else {
    delete next[sessionId];
  }
  credentialSwitchWaitBySession.set(next);
}

export function setDemoWorktreeRestoreProbe(
  sessionId: string,
  probe: WorktreeRestoreProbeResult | null,
): void {
  const next = { ...demoWorktreeRestoreProbeBySession() };
  if (probe) {
    next[sessionId] = probe;
  } else {
    delete next[sessionId];
  }
  demoWorktreeRestoreProbeBySession.set(next);
}

export function isContextUsageNoticeAcknowledged(sessionId: string): boolean {
  return isContextNoticeAcknowledgedInList(acknowledgedContextUsageNotices(), sessionId);
}

export function acknowledgeContextUsageNotice(sessionId: string): void {
  if (!sessionId) return;
  const merged = appendAcknowledgedNotice(acknowledgedContextUsageNotices(), sessionId);
  acknowledgedContextUsageNotices.set(merged);
  const key = scopedStorageKey(CONTEXT_NOTICE_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(merged)).catch((err) =>
      reportSilentError("chatBanners.contextNotice.save", err),
    );
  }
}

export function isWorktreeRestoreBannerDismissed(
  sessionId: string,
  signature: string,
): boolean {
  return isWorktreeDismissedInList(dismissedWorktreeRestoreBanners(), sessionId, signature);
}

export function dismissWorktreeRestoreBanner(sessionId: string, signature: string): void {
  if (!sessionId) return;
  const next = upsertWorktreeDismissalEntry(
    dismissedWorktreeRestoreBanners(),
    sessionId,
    signature,
  );
  dismissedWorktreeRestoreBanners.set(next);
  const key = scopedStorageKey(WORKTREE_DISMISSAL_SUFFIX);
  if (key) {
    void Storage.setItem(key, JSON.stringify(next)).catch((err) =>
      reportSilentError("chatBanners.worktreeDismissal.save", err),
    );
  }
}

export function clearWorktreeRestoreBannerDismissal(sessionId: string): void {
  if (!sessionId) return;
  const current = dismissedWorktreeRestoreBanners();
  const next = removeWorktreeDismissalEntry(current, sessionId);
  if (next.length === current.length) return;
  dismissedWorktreeRestoreBanners.set(next);
  const key = scopedStorageKey(WORKTREE_DISMISSAL_SUFFIX);
  if (key) {
    if (next.length === 0) {
      void Storage.removeItem(key).catch((err) =>
        reportSilentError("chatBanners.worktreeDismissal.remove", err),
      );
    } else {
      void Storage.setItem(key, JSON.stringify(next)).catch((err) =>
        reportSilentError("chatBanners.worktreeDismissal.save", err),
      );
    }
  }
}

/** Hydrates account-scoped banner dismissals on Real login (isolated per account namespace). */
export async function hydrateChatBannerPrefs(owner: string): Promise<void> {
  const ctxKey = scopedStorageKey(CONTEXT_NOTICE_SUFFIX, owner);
  const wtKey = scopedStorageKey(WORKTREE_DISMISSAL_SUFFIX, owner);
  if (!ctxKey || !wtKey) {
    acknowledgedContextUsageNotices.set([]);
    dismissedWorktreeRestoreBanners.set([]);
    return;
  }
  try {
    const rawCtx = await Storage.getItem(ctxKey);
    acknowledgedContextUsageNotices.set(
      rawCtx ? parseAcknowledgedNoticeList(JSON.parse(rawCtx)) : [],
    );
  } catch {
    acknowledgedContextUsageNotices.set([]);
  }
  try {
    const rawWt = await Storage.getItem(wtKey);
    dismissedWorktreeRestoreBanners.set(
      rawWt ? parseWorktreeDismissalEntries(JSON.parse(rawWt)) : [],
    );
  } catch {
    dismissedWorktreeRestoreBanners.set([]);
  }
}

/** Resets all transient & account-scoped banner states on logout / account switch. */
export function resetChatBannersStore(): void {
  liveErrorBySession.set({});
  credentialSwitchWaitBySession.set({});
  demoWorktreeRestoreProbeBySession.set({});
  acknowledgedContextUsageNotices.set([]);
  dismissedWorktreeRestoreBanners.set([]);
}
