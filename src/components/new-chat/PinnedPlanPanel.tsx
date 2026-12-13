/**
 * PinnedPlanPanel — Floating Step N/M plan capsule above the composer.
 *
 * Ported from upstream `components/new-chat/PinnedPlanPanel.tsx`:
 *   - Wraps shared `<TodoListCard>` centered above the composer.
 *   - Enforces upstream's 2-second grace retirement (`COMPLETED_PLAN_VISIBLE_MS = 2_000`) once a
 *     plan is sealed, superseded by a subsequent user turn, or completed (excluding live/failed
 *     Codex plans awaiting a terminal seal).
 *   - Guards against remote/host clock skew with a monotonic deadline floor (`deadlineFloor`) so
 *     in-flight 2s grace windows never truncate prematurely and reloads never restart the 2s timer.
 *   - Hides when `visible === false` (e.g. an interaction card owns the bottom area) or when
 *     dismissed for the current snapshot identity.
 */
import { effect, signal, View } from "nsh";
import type { SoloMessage } from "../../transport/types";
import type { SessionTodoState } from "../../state/soloInteractionStore";
import { SPACE } from "../../theme/scale";
import { TodoListCard } from "../chat/TodoListCard";
import {
  COMPLETED_PLAN_VISIBLE_MS,
  resolvePinnedPlanVisibility,
} from "./goalPlanModel";

export interface PinnedPlanPanelProps {
  sessionId: () => string;
  todoState: () => SessionTodoState | undefined;
  messages: () => readonly SoloMessage[];
  animated: () => boolean;
  streaming: () => boolean;
  visible?: () => boolean;
  inlinePlanVisible?: () => boolean;
  pinned?: () => boolean;
  onPinnedChange?: (next: boolean) => void;
  dismissedSignature?: () => string | undefined;
  onDismiss?: (signature: string) => void;
  maxWidth?: number;
  testID?: string;
  toggleTestID?: string;
  listTestID?: string;
}

export function PinnedPlanPanel(props: PinnedPlanPanelProps) {
  const nowTick = signal(Date.now());
  const fallbackDeadline = signal<{ identity: string; deadlineMs: number } | null>(null);
  let deadlineFloor: { identity: string; deadlineMs: number } | null = null;
  let lastSessionId = "";

  const resolution = () =>
    resolvePinnedPlanVisibility({
      sessionId: props.sessionId(),
      todoState: props.todoState(),
      messages: props.messages(),
      streaming: props.streaming(),
      visible: props.visible ? props.visible() : true,
      inlinePlanVisible: props.inlinePlanVisible ? props.inlinePlanVisible() : false,
      dismissedSignature: props.dismissedSignature ? props.dismissedSignature() : undefined,
      nowMs: Math.max(nowTick(), Date.now()),
      fallbackDeadline: fallbackDeadline(),
      deadlineFloor,
    });

  // Reset per-session floor & fallback when switching sessions.
  effect(() => {
    const sid = props.sessionId();
    if (sid !== lastSessionId) {
      lastSessionId = sid;
      deadlineFloor = null;
      fallbackDeadline.set(null);
      nowTick.set(Date.now());
    }
  });

  // Schedule 2s retirement timer & maintain monotonic deadline floor (PinnedPlanPanel.tsx:147-196).
  effect(() => {
    const sid = props.sessionId();
    const state = props.todoState();
    const res = resolution();
    if (!state || !res.retired) {
      if (fallbackDeadline() !== null) fallbackDeadline.set(null);
      return;
    }

    const identity = `${sid || "unknown"}:${state.source}`;
    if (res.needsFallbackDeadline) {
      const now = Date.now();
      const nextDeadline = now + COMPLETED_PLAN_VISIBLE_MS;
      fallbackDeadline.set({ identity, deadlineMs: nextDeadline });
      deadlineFloor = { identity, deadlineMs: nextDeadline };
      const timer = setTimeout(() => nowTick.set(Date.now()), COMPLETED_PLAN_VISIBLE_MS + 16);
      return () => clearTimeout(timer);
    }

    if (res.completionDeadlineMs !== null) {
      if (!deadlineFloor || deadlineFloor.identity !== identity || res.completionDeadlineMs > deadlineFloor.deadlineMs) {
        deadlineFloor = { identity, deadlineMs: res.completionDeadlineMs };
      }
      const remaining = Math.max(0, res.completionDeadlineMs - Date.now());
      if (remaining === 0) return;
      const timer = setTimeout(() => nowTick.set(Date.now()), remaining + 16);
      return () => clearTimeout(timer);
    }
  });

  return (
    <If when={resolution().visible && Boolean(props.todoState())}>
      <View
        style={{
          width: "100%",
          maxWidth: props.maxWidth,
          alignSelf: "center",
          alignItems: "center",
          marginBottom: SPACE["1.5"],
        }}
      >
        <TodoListCard
          todos={props.todoState()!.items}
          animated={props.animated()}
          pinned={props.pinned}
          onPinnedChange={props.onPinnedChange}
          onDismiss={() => {
            const sig = resolution().snapshotIdentity;
            if (sig && props.onDismiss) props.onDismiss(sig);
          }}
          testID={props.testID ?? "solo-sticky-todo-bar"}
          toggleTestID={props.toggleTestID ?? "solo-sticky-todo-toggle"}
          listTestID={props.listTestID ?? "solo-sticky-todo-list"}
        />
      </View>
    </If>
  );
}
