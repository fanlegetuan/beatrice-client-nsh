import { Storage } from "nsh";
import { dispatchRealAgentTurn, interruptLiveAgent, steerLiveAgent } from "../../agent/agentManager";
import type { AgentEvent } from "../../agent/types";
import { customMcpServers } from "../settingsP1Store";
import { DEMO_STREAM_REPLY } from "../../transport/mockScenario";
import { applyLiveAgentTaskUpdate } from "../rightSidebarExtrasStore";
import {
  applySessionTodoUpdate,
  clearPendingNativeFork,
  enqueueFollowUpMessage,
  followUpBehavior,
  popNextQueuedMessage,
  queueSteerUncertainBySession,
  queuedMessagesBySession,
  recordTurnChanges,
  recordUserMessageUuid,
  removeQueuedMessage,
  sealSessionTodos,
  sessionLineageMap,
  setErrorRetryText,
  setPendingAsk,
  setPendingPlan,
  setQueuePaused,
} from "../soloInteractionStore";
import {
  composerAttachments,
  createManagedWorktreeForSession,
  soloView,
  userSystemPrompt,
  worktreeEnabled,
} from "../m3Store";
import type { AgentEngine, SoloMessage } from "../../transport/types";
import {
  getNativeStore,
  credentials,
  connectionMode,
  workspaces,
  activeWorkspaceId,
  sessions,
  activeSessionId,
  messagesBySession,
  composerDraft,
  isStreaming,
  streamingTokenCount,
  streamingTokensPerSec,
  interruptedCandidates,
  activeWorkspace,
  activeSession,
  activeModelsForSession,
  nodeConnectionState,
  syncRealPersistence,
  refreshCurrentCredentials,
  setStreamTimer,
  clearStreamTimer,
} from "./coreSignals";
import {
  selectSoloSession,
  createSoloSession,
  setSessionGoal,
  captureActiveSavepoint,
  setSessionPermissionMode,
  refreshReviewEvidence,
} from "./workspaceActions";

let streamingStartedAtMs = 0;

export async function resumeInterruptedCandidate(sessionId: string): Promise<void> {
  const candidate = interruptedCandidates().find((c) => c.sessionId === sessionId);
  interruptedCandidates.update((list) => list.filter((c) => c.sessionId !== sessionId));
  if (!candidate) return;
  selectSoloSession(candidate.sessionId);
  await sendSoloMessage("请继续上次中断的任务，核对进度并汇报当前状态。");
}

export async function runAutomationInSolo(auto: {
  name: string;
  workspaceUri: string;
  engine: AgentEngine;
  prompt: string;
}): Promise<void> {
  const targetWs = workspaces().find((w) => w.rootUri === auto.workspaceUri) ?? activeWorkspace();
  const wsId = targetWs?.id ?? activeWorkspaceId();
  createSoloSession(wsId);
  const sess = activeSession();
  if (sess) {
    sessions.set(
      sessions().map((s) =>
        s.id === sess.id ? { ...s, title: auto.name, engine: auto.engine } : s,
      ),
    );
  }
  soloView.set("chat");
  await sendSoloMessage(auto.prompt);
}

export function appendMessage(sessionId: string, msg: SoloMessage): void {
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
        created_at: msg.createdAt,
      }),
    );
  } catch {
    // Ignore local store failure
  }
  syncRealPersistence(sessionId);
}

export function patchMessage(
  sessionId: string,
  messageId: string,
  updater: (prev: SoloMessage) => SoloMessage,
): void {
  const map = messagesBySession();
  const list = map[sessionId] ?? [];
  messagesBySession.set({
    ...map,
    [sessionId]: list.map((m) => (m.id === messageId ? stampCompletion(m, updater(m)) : m)),
  });
}

/**
 * Record when an assistant turn stops streaming (normal completion, error, close) so the work
 * group can show "Worked Xs" like upstream. Never overwrites an existing stamp.
 */
export function stampCompletion(prev: SoloMessage, next: SoloMessage): SoloMessage {
  if (prev.streaming && !next.streaming && next.completedAt === undefined && next.role === "assistant") {
    return { ...next, completedAt: Date.now() };
  }
  return next;
}

let lastUserMessageIdBySession: Record<string, string> = {};

let lastSentPromptBySession: Record<string, string> = {};

let agentTaskUpdateListener: ((sessionId: string, ev: Extract<AgentEvent, { type: "agent_task_update" }>["update"]) => void) | null = null;

/** Registers a listener invoked whenever Claude/Codex emits live `agent_task_update` frames. */
export function registerAgentTaskUpdateListener(
  fn: ((sessionId: string, update: Extract<AgentEvent, { type: "agent_task_update" }>["update"]) => void) | null,
): void {
  agentTaskUpdateListener = fn;
}

export function stopStreaming(): void {
  clearStreamTimer();
  const sess = activeSession();
  if (sess) {
    // Beatrice reference contract: Stop with queued items pauses queue rather than dropping items.
    if ((queuedMessagesBySession()[sess.id]?.length ?? 0) > 0) {
      setQueuePaused(sess.id, true);
    }
    if (connectionMode() === "real") {
      void interruptLiveAgent(sess.id);
    }
    const map = messagesBySession();
    const list = map[sess.id] ?? [];
    messagesBySession.set({
      ...map,
      [sess.id]: list.map((m) => (m.streaming ? stampCompletion(m, { ...m, streaming: false }) : m)),
    });
  }
  isStreaming.set(false);
}

function updateStreamingMetrics(contentLength: number): void {
  const tokens = Math.max(1, Math.round(contentLength / 3));
  streamingTokenCount.set(tokens);
  const elapsedSec = Math.max(0.25, (Date.now() - streamingStartedAtMs) / 1000);
  streamingTokensPerSec.set(Math.round((tokens / elapsedSec) * 10) / 10);
}

function drainNextQueuedTurn(sessionId: string): void {
  if (isStreaming() || activeSessionId() !== sessionId) return;
  const next = popNextQueuedMessage(sessionId);
  if (!next) return;
  void sendSoloMessage(next.text);
}

function applyRealAgentEvent(sessionId: string, assistantId: string, ev: AgentEvent): void {
  if (ev.type === "text_delta") {
    patchMessage(sessionId, assistantId, (m) => {
      const nextContent = m.content + ev.text;
      updateStreamingMetrics(nextContent.length + (m.thinking?.length ?? 0));
      return { ...m, content: nextContent };
    });
  } else if (ev.type === "thinking_delta") {
    patchMessage(sessionId, assistantId, (m) => {
      const nextThinking = (m.thinking ?? "") + ev.text;
      updateStreamingMetrics(m.content.length + nextThinking.length);
      return {
        ...m,
        thinking: nextThinking,
      };
    });
  } else if (ev.type === "tool_start") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      toolCalls: [
        ...(m.toolCalls ?? []),
        { id: ev.id, name: ev.name, summary: ev.summary, output: "", expanded: false },
      ],
    }));
  } else if (ev.type === "tool_result") {
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      toolCalls: (m.toolCalls ?? []).map((tc) =>
        tc.id === ev.id || (!ev.id && tc.output === "") ? { ...tc, output: ev.output } : tc,
      ),
    }));
  } else if (ev.type === "todo_update") {
    applySessionTodoUpdate(sessionId, ev.items, ev.source, ev.clear);
  } else if (ev.type === "turn_diff_update") {
    recordTurnChanges(assistantId, ev.diff, ev.files);
  } else if (ev.type === "agent_task_update") {
    applyLiveAgentTaskUpdate(ev.update);
    agentTaskUpdateListener?.(sessionId, ev.update);
  } else if (ev.type === "user_uuid") {
    const uid = lastUserMessageIdBySession[sessionId];
    if (uid) recordUserMessageUuid(uid, ev.uuid);
  } else if (ev.type === "approval_request") {
    if (ev.kind === "ask_user_question" && ev.questions?.length) {
      setPendingAsk(sessionId, {
        requestId: ev.requestId,
        sessionId,
        questions: ev.questions,
        currentIndex: 0,
        answers: {},
        customDrafts: {},
        viewerState: "expanded",
      });
      return;
    }
    if (ev.kind === "plan_review") {
      const sess = sessions().find((s) => s.id === sessionId);
      const prevMode = sess?.permissionMode === "plan" ? "acceptEdits" : (sess?.permissionMode ?? "default");
      const planText = ev.plan || ev.commandOrPath || "# Execution Plan\n\n(No plan details returned)";
      setPendingPlan(sessionId, {
        requestId: ev.requestId,
        sessionId,
        plan: planText,
        editedPlan: planText,
        planFilePath: ev.planFilePath,
        viewerState: "expanded",
        lastExpandedState: "expanded",
        feedbackDraft: "",
        previousPermissionMode: prevMode,
        status: "pending",
      });
      return;
    }
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      approval: {
        id: ev.requestId,
        requestId: ev.requestId,
        kind: ev.kind,
        toolName: ev.toolName,
        commandOrPath: ev.commandOrPath,
        reason: ev.reason,
        status: "pending",
      },
    }));
  } else if (ev.type === "turn_complete") {
    if (ev.usage?.outputTokens) {
      streamingTokenCount.set(ev.usage.outputTokens);
    }
    setErrorRetryText(sessionId, undefined);
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      streaming: false,
      ...(ev.usage ? { usage: ev.usage } : {}),
    }));
    isStreaming.set(false);
    syncRealPersistence(sessionId);
    void refreshReviewEvidence();
    setTimeout(() => drainNextQueuedTurn(sessionId), 0);
  } else if (ev.type === "quota_exceeded" || ev.type === "error") {
    const failedPrompt = lastSentPromptBySession[sessionId];
    if (failedPrompt) setErrorRetryText(sessionId, failedPrompt);
    patchMessage(sessionId, assistantId, (m) => ({
      ...m,
      streaming: false,
      content: `${m.content}\n\n> **${ev.type === "quota_exceeded" ? "额度受限" : "错误"}**：${ev.message}`,
    }));
    isStreaming.set(false);
    syncRealPersistence(sessionId);
  } else if (ev.type === "closed") {
    patchMessage(sessionId, assistantId, (m) => (m.streaming ? { ...m, streaming: false } : m));
    isStreaming.set(false);
  }
}

export async function steerActiveTurn(text: string): Promise<boolean> {
  const clean = text.trim();
  const sess = activeSession();
  if (!clean || !sess) return false;
  if (connectionMode() === "real") {
    try {
      await steerLiveAgent(sess.id, clean);
      appendMessage(sess.id, {
        id: `msg-u-steer-${Date.now()}`,
        sessionId: sess.id,
        role: "user",
        content: `[Steer] ${clean}`,
        createdAt: Date.now(),
      });
      syncRealPersistence(sess.id);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("STEER_UNCERTAIN")) {
        // Unretractable Codex turn/steer timeout: pause queue instead of double-delivering.
        queueSteerUncertainBySession.set({ ...queueSteerUncertainBySession(), [sess.id]: true });
        setQueuePaused(sess.id, true);
        return false;
      }
      if (/No active .* turn to steer/i.test(msg)) {
        // Turn already finished — fall back to regular turn send
        void sendSoloMessage(clean);
        return true;
      }
      throw err;
    }
  }
  // Demo mode: inject mid-turn steered note without interrupting stream
  appendMessage(sess.id, {
    id: `msg-u-steer-${Date.now()}`,
    sessionId: sess.id,
    role: "user",
    content: `[Steer] ${clean}`,
    createdAt: Date.now(),
  });
  return true;
}

export async function steerQueuedMessageAction(sessionId: string, itemId: string): Promise<void> {
  const item = (queuedMessagesBySession()[sessionId] ?? []).find((q) => q.id === itemId);
  if (!item) return;
  removeQueuedMessage(sessionId, itemId);
  const ok = await steerActiveTurn(item.text);
  if (!ok) {
    // Re-queue at front if steer was uncertain
    const rest = queuedMessagesBySession()[sessionId] ?? [];
    queuedMessagesBySession.set({
      ...queuedMessagesBySession(),
      [sessionId]: [item, ...rest],
    });
  }
}

export function resumeQueuedDrain(sessionId: string): void {
  setQueuePaused(sessionId, false);
  drainNextQueuedTurn(sessionId);
}

export async function sendSoloMessage(overrideText?: string): Promise<void> {
  const rawText = (overrideText ?? composerDraft()).trim();
  let sess = activeSession();
  const ws = activeWorkspace();
  if (!rawText || !sess || !ws) return;

  // Mid-turn follow-up handling: Queue vs Steer while active turn is streaming
  if (isStreaming()) {
    composerDraft.set("");
    if (followUpBehavior() === "steer") {
      await steerActiveTurn(rawText);
    } else {
      enqueueFollowUpMessage(sess.id, rawText, { kind: "user" });
    }
    return;
  }

  // Client-side slash command interception before dispatching raw text to the model.
  if (rawText === "/clear") {
    composerDraft.set("");
    messagesBySession.set({ ...messagesBySession(), [sess.id]: [] });
    sealSessionTodos(sess.id);
    setPendingAsk(sess.id, undefined);
    setPendingPlan(sess.id, undefined);
    syncRealPersistence(sess.id);
    return;
  }
  if (rawText === "/ask" && connectionMode() === "demo") {
    composerDraft.set("");
    setPendingAsk(sess.id, {
      requestId: `ask-demo-${Date.now()}`,
      sessionId: sess.id,
      questions: [
        {
          id: "scope",
          header: "Scope",
          question: "Which target should this migration batch prioritize?",
          options: [
            { label: "Solo & Right Sidebar", description: "Interactive cards, diff staging, multi-tab terminal" },
            { label: "Team & Settings", description: "Timeline, saved views, project cloud files, keybinding recorder" },
            { label: "Other", description: "Model-emitted Other should be deduplicated automatically" },
          ],
          multiSelect: false,
        },
        {
          id: "checks",
          header: "Verification",
          question: "Select required verification gates (multi-select):",
          options: [
            { label: "Wire contract tests", description: "Verify outgoing REST/RPC/WS payloads" },
            { label: "Cold-restart hydration", description: "Verify per-account SQLite/Storage reload" },
            { label: "Headless browser QA", description: "Verify zero console errors and layout integrity" },
          ],
          multiSelect: true,
        },
      ],
      currentIndex: 0,
      answers: {},
      customDrafts: {},
      viewerState: "expanded",
      isDemo: true,
    });
    return;
  }
  if (rawText === "/todos" && connectionMode() === "demo") {
    composerDraft.set("");
    applySessionTodoUpdate(
      sess.id,
      [
        { id: "t1", content: "Inspect reference wire contracts in beatrice/client", status: "completed" },
        { id: "t2", content: "Implement P1 Solo interactive cards & steering queue", status: "in_progress", activeForm: "Implementing P1 Solo cards" },
        { id: "t3", content: "Run parity-audit --strict-guards & 31+ nsh tests", status: "pending" },
      ],
      "todo_write",
    );
    return;
  }
  if (rawText === "/plan" || rawText.startsWith("/plan ")) {
    const rest = rawText.slice(5).trim();
    const prevMode = sess.permissionMode === "plan" ? "acceptEdits" : sess.permissionMode;
    setSessionPermissionMode("plan");
    if (!rest) {
      composerDraft.set("");
      if (connectionMode() === "demo") {
        const demoPlan = `# Implementation Plan\n\n## 1. Protocol Alignment\n- Align Claude \`approval/request\` & Codex \`item/tool/requestUserInput\`\n- Support mid-turn \`query/send\` & \`turn/steer\` without interrupt\n\n## 2. UI Verification\n- Verify 4-state Plan Viewer (\`expanded\`, \`half\`, \`minimized\`, \`edit\`)\n- Confirm permission mode restoration before approval\n\n### Risks & Mitigations\n- Always call \`query/setPermissionMode\` before replying \`allow\` to \`plan_review\`.`;
        setPendingPlan(sess.id, {
          requestId: `plan-demo-${Date.now()}`,
          sessionId: sess.id,
          plan: demoPlan,
          editedPlan: demoPlan,
          planFilePath: "docs/plan-p1.md",
          viewerState: "expanded",
          lastExpandedState: "expanded",
          feedbackDraft: "",
          previousPermissionMode: prevMode,
          status: "pending",
          isDemo: true,
        });
      } else {
        appendMessage(sess.id, {
          id: `msg-sys-${Date.now()}`,
          sessionId: sess.id,
          role: "assistant",
          content: "已切换至 Plan 计划模式（仅规划与审查，写入前会请求确认）。",
          createdAt: Date.now(),
        });
      }
      return;
    }
    return sendSoloMessage(rest);
  }
  if (rawText === "/savepoint" || rawText.startsWith("/savepoint ")) {
    const label = rawText.slice("/savepoint".length).trim() || `快捷快照 ${new Date().toLocaleTimeString()}`;
    composerDraft.set("");
    if (ws.kind === "ssh" || ws.rootUri.startsWith("ssh://")) {
      appendMessage(sess.id, {
        id: `msg-sys-${Date.now()}`,
        sessionId: sess.id,
        role: "assistant",
        content: "SSH 远端工作区不支持本地 Git Savepoint 快照。",
        createdAt: Date.now(),
      });
      return;
    }
    await captureActiveSavepoint(label);
    appendMessage(sess.id, {
      id: `msg-sys-${Date.now()}`,
      sessionId: sess.id,
      role: "assistant",
      content: `已创建工作区快照：${label}`,
      createdAt: Date.now(),
    });
    return;
  }
  if (rawText.startsWith("/goal ")) {
    const objective = rawText.slice("/goal ".length).trim();
    if (objective) {
      composerDraft.set("");
      setSessionGoal(sess.id, objective, "active");
      appendMessage(sess.id, {
        id: `msg-sys-${Date.now()}`,
        sessionId: sess.id,
        role: "assistant",
        content: `已设置当前会话目标：${objective}`,
        createdAt: Date.now(),
      });
      return;
    }
  }
  if (rawText === "/compact") {
    composerDraft.set("");
    const existing = messagesBySession()[sess.id] ?? [];
    if (existing.length > 6) {
      const kept = existing.slice(-4);
      messagesBySession.set({
        ...messagesBySession(),
        [sess.id]: [
          {
            id: `msg-sys-compact-${Date.now()}`,
            sessionId: sess.id,
            role: "assistant",
            content: `已压缩更早的 ${existing.length - 4} 条消息以节省上下文窗口。`,
            createdAt: Date.now(),
          },
          ...kept,
        ],
      });
      syncRealPersistence(sess.id);
      return;
    }
  }

  const atts = composerAttachments();
  const attPrefix = atts.length
    ? `${atts.map((a) => `[附件: ${a.remotePath} (${a.size} B)]`).join(" ")}\n\n`
    : "";
  const outgoingText = `${attPrefix}${rawText}`;
  lastSentPromptBySession[sess.id] = outgoingText;
  setErrorRetryText(sess.id, undefined);

  if (worktreeEnabled() && !sess.worktreeBranch && ws.kind === "awb" && ws.rootUri !== "awb://default") {
    try {
      const wt = await createManagedWorktreeForSession(
        connectionMode(),
        credentials(),
        ws.rootUri,
        refreshCurrentCredentials,
      );
      sessions.set(
        sessions().map((item) =>
          item.id === sess!.id
            ? { ...item, worktreeBranch: wt.branch, worktreePath: wt.rel }
            : item,
        ),
      );
      sess = activeSession()!;
      syncRealPersistence(sess.id);
    } catch {
      // Keep running in workspace root if worktree creation fails gracefully
    }
  }

  composerDraft.set("");
  composerAttachments.set([]);
  const userMsgId = `msg-u-${Date.now()}`;
  lastUserMessageIdBySession[sess.id] = userMsgId;
  appendMessage(sess.id, {
    id: userMsgId,
    sessionId: sess.id,
    role: "user",
    content: outgoingText,
    createdAt: Date.now(),
  });

  const assistantId = `msg-a-${Date.now() + 1}`;
  streamingStartedAtMs = Date.now();
  streamingTokenCount.set(0);
  streamingTokensPerSec.set(0);
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds) return;
    isStreaming.set(true);
    appendMessage(sess.id, {
      id: assistantId,
      sessionId: sess.id,
      role: "assistant",
      content: "",
      streaming: true,
      createdAt: Date.now(),
    });
    const catalogIds = activeModelsForSession().map((m) => m.id);
    const lineage = sessionLineageMap()[sess.id];
    const forkSession = Boolean(lineage?.pendingNativeFork && lineage.forkedFromResumeId);
    const effectiveSession = forkSession
      ? { ...sess, resumeId: lineage!.forkedFromResumeId ?? sess.resumeId }
      : sess;
    if (forkSession) clearPendingNativeFork(sess.id);

    const effectiveRootUri =
      sess.worktreePath && ws.kind === "awb"
        ? `${ws.rootUri.replace(/\/+$/, "")}/${sess.worktreePath.replace(/^\/+/, "")}`
        : ws.rootUri;

    try {
      await dispatchRealAgentTurn({
        creds,
        session: effectiveSession,
        workspaceRootUri: effectiveRootUri,
        catalogIds,
        text: outgoingText,
        userSystemPrompt: userSystemPrompt(),
        customMcpServers: customMcpServers(),
        forkSession,
        resumeSessionAt: lineage?.forkedAtTurnId ?? null,
        refreshToken: refreshCurrentCredentials,
        onConnectionState: (st) => nodeConnectionState.set(st),
        onSessionBound: (patch) => {
          sessions.set(
            sessions().map((item) =>
              item.id === sess.id
                ? {
                    ...item,
                    serverSessionId: patch.serverSessionId,
                    resumeId: patch.resumeId,
                    ...(patch.model ? { model: patch.model } : {}),
                  }
                : item,
            ),
          );
          syncRealPersistence(sess.id);
        },
        onEvent: (ev) => applyRealAgentEvent(sess.id, assistantId, ev),
      });
    } catch (err) {
      setErrorRetryText(sess.id, outgoingText);
      patchMessage(sess.id, assistantId, (m) => ({
        ...m,
        streaming: false,
        content: `**运行错误**：${err instanceof Error ? err.message : String(err)}`,
      }));
      isStreaming.set(false);
      syncRealPersistence(sess.id);
    }
    return;
  }

  // Demo mode: true character-slice streaming via timer into <TextView options={{ streaming: true }}>
  const fullText = `${DEMO_STREAM_REPLY}\n\n> 你的输入：\`${outgoingText}\`（工作区 \`${ws.rootUri}\` · 引擎 \`${sess.engine}\` · 模型 \`${sess.model}\`）`;
  appendMessage(sess.id, {
    id: assistantId,
    sessionId: sess.id,
    role: "assistant",
    thinking: `正在规划响应：工作区 ${ws.rootUri}，引擎 ${sess.engine}，模型 ${sess.model}。`,
    thinkingExpanded: false,
    content: "",
    streaming: true,
    createdAt: Date.now(),
  });
  isStreaming.set(true);

  let cursor = 0;
  const step = 18;
  setStreamTimer(setInterval(() => {
    cursor = Math.min(fullText.length, cursor + step);
    const done = cursor >= fullText.length;
    updateStreamingMetrics(cursor);
    patchMessage(sess.id, assistantId, (m) => ({
      ...m,
      content: fullText.slice(0, cursor),
      streaming: !done,
      ...(done ? { usage: { inputTokens: Math.max(12, Math.round(outgoingText.length / 2)), outputTokens: streamingTokenCount() } } : {}),
    }));
    if (done) {
      clearStreamTimer();
      isStreaming.set(false);
      recordTurnChanges(
        assistantId,
        `diff --git a/src/state/appStore.ts b/src/state/appStore.ts\n--- a/src/state/appStore.ts\n+++ b/src/state/appStore.ts\n@@ -1,2 +1,3 @@\n // updated turn\n+export const verified = true;\n`,
      );
      setTimeout(() => drainNextQueuedTurn(sess.id), 0);
    }
  }, 24));
}
