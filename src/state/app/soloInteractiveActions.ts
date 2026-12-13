import { closeLiveAgent, resolveLiveApproval, rewindLiveAgentFiles } from "../../agent/agentManager";
import { tr, trVars } from "../../i18n";
import { parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import {
  execWorkspaceGitBatch,
  savepointCapture,
  savepointChangedPaths,
  savepointList,
  savepointMarker,
  savepointRestore,
} from "../../transport/nodeM3Client";
import {
  redactSensitiveText,
  type ErrorDiagnosisSource,
} from "../../components/chat/chatErrorsModel";
import { reportSilentError } from "../diagnosticsStore";
import {
  buildBatchedGitApplyCommands,
  editingMessageDraft,
  editingMessageId,
  errorRetryTextBySession,
  markTurnChangesUndone,
  pendingAskBySession,
  pendingPlanBySession,
  recordSessionLineage,
  rewindPreviewModal,
  setErrorRetryText,
  setPendingAsk,
  setPendingPlan,
  turnChangesByMessageId,
  updatePendingPlan,
  userUuidByMessageId,
} from "../soloInteractionStore";
import { liveErrorBySession, setLiveSessionError } from "../chatBannersStore";
import { stopAllMediaPlayback } from "../lightboxStore";
import type { SoloSessionItem } from "../../transport/types";
import {
  credentials,
  connectionMode,
  workspaces,
  sessions,
  activeSessionId,
  messagesBySession,
  composerDraft,
  isStreaming,
  activeWorkspace,
  activeSession,
  syncRealPersistence,
  refreshCurrentCredentials,
} from "./coreSignals";
import { createSoloSession, refreshReviewEvidence } from "./workspaceActions";
import { appendMessage, patchMessage, sendSoloMessage, stopStreaming } from "./soloTurnActions";

// ---------------------------------------------------------------------------
// P1-Wave 1 Interactive Solo Actions: AskUserQuestion, Plan Review, Fork, Edit, Retry, Rewind, Turn Undo
// ---------------------------------------------------------------------------

export async function submitPendingAskWizard(sessionId: string): Promise<void> {
  const state = pendingAskBySession()[sessionId];
  if (!state) return;
  const answers = { ...state.answers };
  setPendingAsk(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      answers,
    });
    return;
  }
  const summary = Object.entries(answers)
    .map(([k, v]) => `- **${k}**: ${v || "(skipped)"}`)
    .join("\n");
  appendMessage(sessionId, {
    id: `msg-ask-ans-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `已提交问答向导答复：\n${summary || "- (全部跳过)"}`,
    createdAt: Date.now(),
  });
}

export async function skipPendingAskWizard(sessionId: string): Promise<void> {
  const state = pendingAskBySession()[sessionId];
  if (!state) return;
  setPendingAsk(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      answers: {},
    });
    return;
  }
  appendMessage(sessionId, {
    id: `msg-ask-skip-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: "已跳过本次问答向导。",
    createdAt: Date.now(),
  });
}

export async function approvePendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  const edited = state.editedPlan;
  const restoreMode = state.previousPermissionMode;
  const applyLocalRestoreMode = () => {
    sessions.set(
      sessions().map((item) =>
        item.id === sessionId ? { ...item, permissionMode: restoreMode, updatedAt: Date.now() } : item,
      ),
    );
    syncRealPersistence(sessionId);
  };
  updatePendingPlan(sessionId, (p) => ({ ...p, status: "approved", viewerState: "minimized" }));
  if (connectionMode() === "real" && !state.isDemo) {
    const sess = sessions().find((s) => s.id === sessionId);
    if (sess?.engine === "codex") {
      applyLocalRestoreMode();
      setPendingPlan(sessionId, undefined);
      const changed = edited.trim() !== state.plan.trim();
      await sendSoloMessage(
        changed
          ? `Implement the plan.\n\nRevised plan:\n${edited}`
          : "Implement the plan.",
      );
      return;
    }
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "allow",
      editedPlan: edited,
      restorePermissionMode: restoreMode,
    });
    applyLocalRestoreMode();
    setPendingPlan(sessionId, undefined);
    return;
  }
  applyLocalRestoreMode();
  setPendingPlan(sessionId, undefined);
  appendMessage(sessionId, {
    id: `msg-plan-ok-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `计划已批准并恢复权限模式为 \`${restoreMode}\`，开始按计划执行。`,
    createdAt: Date.now(),
  });
}

export async function revisePendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  const feedback = state.feedbackDraft.trim();
  if (!feedback) return;
  updatePendingPlan(sessionId, (p) => ({ ...p, status: "revised", feedbackDraft: "" }));
  if (connectionMode() === "real" && !state.isDemo) {
    const sess = sessions().find((s) => s.id === sessionId);
    if (sess?.engine === "codex") {
      setPendingPlan(sessionId, undefined);
      await sendSoloMessage(feedback);
      return;
    }
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "deny",
      reason: feedback,
    });
    setPendingPlan(sessionId, undefined);
    return;
  }
  setPendingPlan(sessionId, undefined);
  appendMessage(sessionId, {
    id: `msg-plan-rev-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: `已提交计划修改意见：${feedback}`,
    createdAt: Date.now(),
  });
}

export async function cancelPendingPlanAction(sessionId: string): Promise<void> {
  const state = pendingPlanBySession()[sessionId];
  if (!state) return;
  setPendingPlan(sessionId, undefined);
  if (connectionMode() === "real" && !state.isDemo) {
    await resolveLiveApproval(sessionId, state.requestId, {
      behavior: "deny",
      dismissed: true,
      reason: "Plan review dismissed by user",
    });
    return;
  }
  appendMessage(sessionId, {
    id: `msg-plan-cancel-${Date.now()}`,
    sessionId,
    role: "assistant",
    content: "已取消本次计划审查。",
    createdAt: Date.now(),
  });
}

/** Forks a Solo session at a user or assistant message matching Beatrice useForkAtMessage.ts boundary rules. */
export function forkSessionAtMessage(sessionId: string, messageId: string): SoloSessionItem | null {
  const source = sessions().find((s) => s.id === sessionId);
  if (!source) return null;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return null;
  const target = list[idx];

  // User message: copy strictly BEFORE target and pre-fill target text into composer draft.
  // Assistant message: copy THROUGH target (end of assistant turn).
  const copied = (target.role === "user" ? list.slice(0, idx) : list.slice(0, idx + 1)).map(
    (m, i) => ({
      ...m,
      id: `msg-fork-${Date.now()}-${i}`,
      streaming: false,
    }),
  );

  const newId = `sess-fork-${Date.now()}`;
  const cleanTitle = source.title.startsWith("[Fork]") ? source.title : `[Fork] ${source.title}`;
  const forked: SoloSessionItem = {
    ...source,
    id: newId,
    title: cleanTitle,
    pinned: false,
    archived: false,
    serverSessionId: null,
    resumeId: null,
    updatedAt: Date.now(),
  };

  sessions.set([forked, ...sessions()]);
  messagesBySession.set({
    ...messagesBySession(),
    [newId]: copied.map((m) => ({ ...m, sessionId: newId })),
  });
  recordSessionLineage(newId, {
    parentSessionId: source.id,
    forkedAtMessageId: messageId,
    forkedFromResumeId: source.resumeId ?? null,
    pendingNativeFork: Boolean(source.resumeId),
  });
  stopAllMediaPlayback();
  activeSessionId.set(newId);
  if (target.role === "user") {
    composerDraft.set(target.content);
  }
  syncRealPersistence(newId);
  return forked;
}

export async function editLastUserMessageAndResend(
  sessionId: string,
  messageId: string,
  newText: string,
  allowFileRestore = true,
  opts?: { quotesEncoded?: boolean },
): Promise<void> {
  const clean = newText.trim();
  if (!clean) {
    throw new Error("EDIT_EMPTY_TEXT");
  }
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId && m.role === "user");
  if (idx < 0) {
    throw new Error("EDIT_NOT_LAST_MESSAGE");
  }
  let lastUserIdx = -1;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  if (idx !== lastUserIdx) {
    throw new Error("EDIT_NOT_LAST_MESSAGE");
  }

  if (isStreaming()) {
    stopStreaming();
  }

  if (allowFileRestore) {
    const sess = sessions().find((s) => s.id === sessionId);
    const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
    const isSsh = Boolean(ws && parseSshProjectWorkingDir(ws.rootUri));
    const userUuid = userUuidByMessageId()[messageId];
    let baselineCommit: string | undefined;
    if (
      connectionMode() === "real" &&
      !isSsh &&
      sess &&
      ws &&
      !userUuid &&
      sess.serverSessionId &&
      credentials()
    ) {
      try {
        const entries = await savepointList(
          credentials()!,
          ws.rootUri,
          sess.serverSessionId,
          refreshCurrentCredentials,
        );
        baselineCommit = entries[0]?.commit;
      } catch (err) {
        reportSilentError("solo.editBaselineLookup", err);
      }
    }
    await executeRewind(sessionId, messageId, true, baselineCommit, userUuid);
  } else {
    messagesBySession.set({
      ...messagesBySession(),
      [sessionId]: list.slice(0, idx),
    });
    syncRealPersistence(sessionId);
  }

  await sendSoloMessage(clean, opts);
  editingMessageId.set(null);
  editingMessageDraft.set("");
}

/**
 * Single-message local deletion matching upstream `useDeleteMessage.ts` rules:
 * - Blocked while a turn is actively streaming (returns false).
 * - User message: removes only that message.
 * - Assistant message: removes the assistant turn following the preceding user message.
 */
export function deleteSoloMessage(sessionId: string, messageId: string): boolean {
  if (isStreaming()) return false;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return false;

  const target = list[idx];
  let next: typeof list;
  if (target.role === "user") {
    next = [...list.slice(0, idx), ...list.slice(idx + 1)];
  } else {
    let start = idx;
    while (start > 0 && list[start - 1].role !== "user") start -= 1;
    let end = idx + 1;
    while (end < list.length && list[end].role !== "user") end += 1;
    next = [...list.slice(0, start), ...list.slice(end)];
  }

  messagesBySession.set({
    ...messagesBySession(),
    [sessionId]: next,
  });
  if (editingMessageId() === messageId) {
    editingMessageId.set(null);
    editingMessageDraft.set("");
  }
  syncRealPersistence(sessionId);
  return true;
}

export async function retryLastFailedTurn(sessionId: string): Promise<void> {
  const prompt = errorRetryTextBySession()[sessionId] ?? liveErrorBySession()[sessionId]?.retryText;
  if (!prompt) return;
  setErrorRetryText(sessionId, undefined);
  setLiveSessionError(sessionId, null);
  await sendSoloMessage(prompt);
}

/** Dismisses the active live error banner and marks any matching undismissed trailing error row dismissed in SQLite. */
export function dismissLiveSessionError(sessionId: string): void {
  setLiveSessionError(sessionId, null);
  setErrorRetryText(sessionId, undefined);
  const msgs = messagesBySession()[sessionId] ?? [];
  const last = msgs[msgs.length - 1];
  if (last?.errorRecord && !last.errorRecord.dismissed) {
    patchMessage(sessionId, last.id, (m) =>
      m.errorRecord
        ? {
            ...m,
            errorRecord: { ...m.errorRecord, dismissed: true },
          }
        : m,
    );
    syncRealPersistence(sessionId);
  }
}

/** Marks a persisted trailing error message as dismissed in SQLite so it demotes to a static ErrorMessageCard. */
export function dismissTailErrorMessage(sessionId: string, messageId: string): void {
  patchMessage(sessionId, messageId, (m) =>
    m.errorRecord
      ? {
          ...m,
          errorRecord: { ...m.errorRecord, dismissed: true },
        }
      : m,
  );
  syncRealPersistence(sessionId);
}

/** Sends a continuation turn after an interrupted or failed trailing error row. */
export async function continueAfterTailError(
  sessionId: string,
  messageId?: string,
): Promise<void> {
  if (messageId) {
    dismissTailErrorMessage(sessionId, messageId);
  }
  setLiveSessionError(sessionId, null);
  setErrorRetryText(sessionId, undefined);
  await sendSoloMessage("Please continue from where the previous turn stopped without repeating already completed steps.");
}

/** Cancels scheduled AWB quota auto-continue on the active session's live/tail error state. */
export function cancelAwbQuotaAutoResume(sessionId: string, messageId?: string): void {
  const live = liveErrorBySession()[sessionId];
  if (live && live.awbQuotaResumeAt != null) {
    setLiveSessionError(sessionId, { ...live, awbQuotaResumeAt: null });
  }
  if (messageId) {
    patchMessage(sessionId, messageId, (m) =>
      m.errorRecord ? { ...m, errorRecord: { ...m.errorRecord, quotaResumeAt: null } } : m,
    );
    syncRealPersistence(sessionId);
  }
}

/** Opens a new Solo session in the same workspace pre-seeded with the localized diagnose error prompt. */
export function diagnoseSessionError(sessionId: string, source: ErrorDiagnosisSource): void {
  const sess = sessions().find((s) => s.id === sessionId);
  const wsId = sess?.workspaceId ?? activeWorkspace()?.id;
  createSoloSession(wsId);
  const redactedDetails = redactSensitiveText(source.details).trim();
  const detailsWithReason = source.reason
    ? `${redactedDetails}\nreason: ${redactSensitiveText(source.reason).trim()}`
    : redactedDetails;
  const prompt = trVars("chat.errorBanner.diagnosePrompt", {
    sessionUrl: `beatrice://session/${sessionId}`,
    message: redactSensitiveText(source.message).trim(),
    details: detailsWithReason,
  });
  composerDraft.set(prompt);
}

export async function openRewindPreview(sessionId: string, messageId: string): Promise<void> {
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!sess || !ws) return;

  const isSsh = Boolean(parseSshProjectWorkingDir(ws.rootUri));
  const userUuid = userUuidByMessageId()[messageId];

  rewindPreviewModal.set({
    open: true,
    sessionId,
    messageId,
    status: "loading",
    files: [],
    insertions: 0,
    deletions: 0,
    conversationOnly: isSsh,
    userUuid,
    allowFileRestore: !isSsh,
  });

  if (isSsh) {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "empty",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      allowFileRestore: false,
    });
    return;
  }

  if (connectionMode() === "demo") {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "default",
      files: ["src/state/appStore.ts", "src/features/solo/SoloMessageStream.tsx"],
      insertions: 14,
      deletions: 3,
      conversationOnly: false,
      allowFileRestore: true,
    });
    return;
  }

  const creds = credentials();
  if (!creds) return;

  try {
    if (sess.engine === "claude-code" && userUuid) {
      const res = await rewindLiveAgentFiles(sessionId, userUuid, true);
      rewindPreviewModal.set({
        open: true,
        sessionId,
        messageId,
        status: res.canRewind && (res.filesChanged?.length ?? 0) > 0 ? "default" : "empty",
        files: res.filesChanged ?? [],
        insertions: res.insertions ?? 0,
        deletions: res.deletions ?? 0,
        conversationOnly: !res.canRewind,
        error: res.error,
        userUuid,
        allowFileRestore: res.canRewind,
      });
      return;
    }

    if (sess.serverSessionId) {
      const entries = await savepointList(creds, ws.rootUri, sess.serverSessionId, refreshCurrentCredentials);
      const baseline = entries[0]?.commit;
      if (baseline) {
        const diff = await savepointChangedPaths(
          creds,
          ws.rootUri,
          baseline,
          refreshCurrentCredentials,
        );
        rewindPreviewModal.set({
          open: true,
          sessionId,
          messageId,
          status: diff.paths.length > 0 ? "default" : "empty",
          files: diff.paths,
          insertions: diff.insertions,
          deletions: diff.deletions,
          conversationOnly: false,
          baselineCommit: baseline,
          allowFileRestore: true,
        });
        return;
      }
    }

    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "empty",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      allowFileRestore: false,
    });
  } catch (err) {
    rewindPreviewModal.set({
      open: true,
      sessionId,
      messageId,
      status: "error",
      files: [],
      insertions: 0,
      deletions: 0,
      conversationOnly: true,
      error: err instanceof Error ? err.message : String(err),
      allowFileRestore: false,
    });
  }
}

async function executeRewind(
  sessionId: string,
  messageId: string,
  allowFileRestore: boolean,
  baselineCommit?: string,
  userUuid?: string,
): Promise<void> {
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!sess || !ws) return;
  const list = messagesBySession()[sessionId] ?? [];
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return;

  if (isStreaming()) stopStreaming();

  const isSsh = Boolean(parseSshProjectWorkingDir(ws.rootUri));
  if (connectionMode() === "real" && allowFileRestore && !isSsh) {
    const creds = credentials();
    if (sess.engine === "claude-code" && userUuid) {
      await rewindLiveAgentFiles(sessionId, userUuid, false);
      await closeLiveAgent(sessionId);
    } else if (creds && sess.serverSessionId && baselineCommit) {
      await savepointCapture(creds, ws.rootUri, sess.serverSessionId, "pre-rollback", refreshCurrentCredentials).catch(
        (err) => reportSilentError("solo.rewindPreCapture", err),
      );
      await savepointRestore(creds, ws.rootUri, sess.serverSessionId, baselineCommit, refreshCurrentCredentials);
      await savepointMarker(creds, ws.rootUri, sess.serverSessionId, "rollback", "rewind", refreshCurrentCredentials).catch(
        (err) => reportSilentError("solo.rewindMarker", err),
      );
      await closeLiveAgent(sessionId);
    }
  }

  messagesBySession.set({
    ...messagesBySession(),
    [sessionId]: list.slice(0, idx),
  });
  syncRealPersistence(sessionId);
  void refreshReviewEvidence();
}

export async function commitRewindAction(): Promise<void> {
  const modal = rewindPreviewModal();
  if (!modal) return;
  rewindPreviewModal.set(null);
  await executeRewind(
    modal.sessionId,
    modal.messageId,
    modal.allowFileRestore && !modal.conversationOnly,
    modal.baselineCommit,
    modal.userUuid,
  );
}

export async function undoOrReapplyTurnChanges(
  sessionId: string,
  messageId: string,
  reverse: boolean,
): Promise<{ ok: boolean; message: string }> {
  const record = turnChangesByMessageId()[messageId];
  const sess = sessions().find((s) => s.id === sessionId);
  const ws = workspaces().find((w) => w.id === sess?.workspaceId) ?? activeWorkspace();
  if (!record || !ws) return { ok: false, message: "No turn changes found" };
  if (parseSshProjectWorkingDir(ws.rootUri)) {
    return { ok: false, message: "SSH workspaces do not support git_exec patch apply" };
  }
  if (connectionMode() === "real") {
    const creds = credentials();
    if (!creds || !record.diff.trim()) {
      return { ok: false, message: "No patch available for git apply" };
    }
    try {
      const results = await execWorkspaceGitBatch(
        creds,
        ws.rootUri,
        buildBatchedGitApplyCommands(record.diff, reverse),
        refreshCurrentCredentials,
      );
      const failed = results.find((r) => r.exitCode !== 0);
      if (failed) {
        return { ok: false, message: failed.stderr || `git apply exited ${failed.exitCode}` };
      }
      markTurnChangesUndone(messageId, reverse);
      void refreshReviewEvidence();
      return { ok: true, message: reverse ? tr("solo.turnChanges.undone") : tr("solo.turnChanges.reapplied") };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }
  markTurnChangesUndone(messageId, reverse);
  return { ok: true, message: reverse ? tr("solo.turnChanges.undone") : tr("solo.turnChanges.reapplied") };
}

export function toggleThinking(messageId: string): void {
  const sess = activeSession();
  if (!sess) return;
  patchMessage(sess.id, messageId, (m) => ({ ...m, thinkingExpanded: !m.thinkingExpanded }));
}

/** Expand / collapse the completed "Worked Xs" group of an assistant turn (upstream WorkGroupBlock). */
export function toggleWorkGroup(messageId: string): void {
  const sess = activeSession();
  if (!sess) return;
  patchMessage(sess.id, messageId, (m) => ({ ...m, workExpanded: !m.workExpanded }));
}

export function toggleToolCall(messageId: string, toolCallId: string): void {
  const sess = activeSession();
  if (!sess) return;
  patchMessage(sess.id, messageId, (m) =>
    m.toolCalls
      ? {
          ...m,
          toolCalls: m.toolCalls.map((tc) =>
            tc.id === toolCallId ? { ...tc, expanded: !tc.expanded } : tc,
          ),
        }
      : m,
  );
}

export async function resolveApproval(
  messageId: string,
  decision: "approved" | "approved_session" | "denied",
): Promise<void> {
  const sess = activeSession();
  if (!sess) return;
  const target = (messagesBySession()[sess.id] ?? []).find((m) => m.id === messageId);
  patchMessage(sess.id, messageId, (m) =>
    m.approval ? { ...m, approval: { ...m.approval, status: decision } } : m,
  );
  if (connectionMode() === "real" && target?.approval?.requestId) {
    await resolveLiveApproval(sess.id, target.approval.requestId, {
      behavior:
        decision === "approved_session"
          ? "allow_session"
          : decision === "approved"
            ? "allow"
            : "deny",
    });
  }
}
