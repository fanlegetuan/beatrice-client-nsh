/**
 * Solo idle-task auto-archive sweep action (M5 Batch 2).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/hooks/useSoloIdleArchive.ts`
 *   - `client/apps/desktop/src/main/localDb/soloIdleArchive.ts`
 */
import { unreadDoneSessionIds } from "../../components/sidebar/railPanelStore";
import {
  findIdleSoloSessionIdsToArchive,
  soloIdleArchiveDays,
} from "../../features/settings/settingsAppearanceSoloModel";
import { queuedMessagesBySession } from "../soloInteractionStore";
import {
  activeSessionId,
  isStreaming,
  messagesBySession,
  sessions,
  syncRealPersistence,
} from "./coreSignals";

/**
 * Archives eligible Solo sessions idle longer than `soloIdleArchiveDays`.
 * Strictly protects: active/viewed, streaming, unread-done, pinned, worktree,
 * incomplete-goal, queued-input, and zero-user-message sessions.
 */
export function sweepIdleSoloSessionsAction(nowMs = Date.now()): string[] {
  const days = soloIdleArchiveDays();
  if (!days) return [];
  const protectedIds = new Set<string>(unreadDoneSessionIds());
  const activeId = activeSessionId();
  if (activeId) protectedIds.add(activeId);
  if (isStreaming() && activeId) protectedIds.add(activeId);

  const queuedSessionIds = new Set<string>();
  for (const [sid, list] of Object.entries(queuedMessagesBySession())) {
    if (list.length > 0) queuedSessionIds.add(sid);
  }

  const sessionsWithUserMessage = new Set<string>();
  for (const [sid, list] of Object.entries(messagesBySession())) {
    if (list.some((m) => m.role === "user")) sessionsWithUserMessage.add(sid);
    if (list.some((m) => m.streaming)) protectedIds.add(sid);
  }

  const idsToArchive = findIdleSoloSessionIdsToArchive(
    sessions(),
    days,
    { protectedIds, queuedSessionIds, sessionsWithUserMessage },
    nowMs,
  );
  if (idsToArchive.length === 0) return [];
  const archiveSet = new Set(idsToArchive);
  sessions.set(
    sessions().map((s) => (archiveSet.has(s.id) ? { ...s, archived: true } : s)),
  );
  syncRealPersistence();
  return idsToArchive;
}
