import { signal } from "nsh";
import { PendingQueuePanel } from "../../components/new-chat/PendingQueuePanel";
import {
  activeSession,
  isStreaming,
  resumeQueuedDrain,
  steerQueuedMessageAction,
} from "../../state/appStore";
import {
  moveQueuedMessage,
  queueEditingIdBySession,
  queuePausedBySession,
  queuedMessagesBySession,
  removeQueuedMessage,
  steeringQueuedIdsBySession,
  updateQueuedMessageText,
} from "../../state/soloInteractionStore";

/** FIFO pending follow-up queue mounted above Solo Composer, delegating to PendingQueuePanel. */
export function PendingQueueBar() {
  const sessionId = () => activeSession()?.id ?? "";
  const items = () => (sessionId() ? queuedMessagesBySession()[sessionId()] ?? [] : []);
  const paused = () => Boolean(sessionId() && queuePausedBySession()[sessionId()]);
  const editingId = () => (sessionId() ? queueEditingIdBySession()[sessionId()] ?? null : null);
  const steeringIds = () => (sessionId() ? steeringQueuedIdsBySession()[sessionId()] ?? [] : []);
  const expanded = signal(false);

  return (
    <PendingQueuePanel
      items={items}
      paused={paused}
      turnRunning={isStreaming}
      editingId={editingId}
      steeringIds={steeringIds}
      expanded={expanded}
      onToggleExpanded={() => expanded.set(!expanded())}
      onBeginEdit={(item) => {
        const sid = sessionId();
        if (!sid) return;
        queueEditingIdBySession.set({
          ...queueEditingIdBySession(),
          [sid]: item.id,
        });
      }}
      onSaveEdit={(itemId, nextText) => {
        const sid = sessionId();
        if (!sid) return;
        updateQueuedMessageText(sid, itemId, nextText);
      }}
      onCancelEdit={() => {
        const sid = sessionId();
        if (!sid) return;
        queueEditingIdBySession.set({
          ...queueEditingIdBySession(),
          [sid]: null,
        });
      }}
      onSteer={(itemId) => {
        const sid = sessionId();
        if (!sid) return;
        void steerQueuedMessageAction(sid, itemId);
      }}
      onRemove={(itemId) => {
        const sid = sessionId();
        if (!sid) return;
        removeQueuedMessage(sid, itemId);
      }}
      onMove={(itemId, delta) => {
        const sid = sessionId();
        if (!sid) return;
        moveQueuedMessage(sid, itemId, delta);
      }}
      onResume={() => {
        const sid = sessionId();
        if (!sid) return;
        resumeQueuedDrain(sid);
      }}
    />
  );
}
