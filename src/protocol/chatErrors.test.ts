import { test, expect } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  APP_EXIT_INTERRUPTED_REASON,
  AWB_QUOTA_EXCEEDED_REASON,
  CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED,
  CONTEXT_USAGE_NOTICE_THRESHOLD_PCT,
  MODEL_UNAVAILABLE_REASON,
  TERMINAL_RATE_LIMIT_RETRY_REASON,
  UPSTREAM_OVERLOAD_REASON,
  WORKTREE_RESTORE_DISMISSAL_MAX_ENTRIES,
  appendAcknowledgedNotice,
  computeSessionContextUsagePct,
  errorReasonI18nKeyFor,
  extractModelUnavailableModelId,
  formatBlockerTitlesList,
  parseAgentErrorCode,
  parseOverloadRetryProgress,
  parseQuotaRejection,
  parseReconnectAttemptMessage,
  parseTerminalRateLimitRetryProgress,
  projectDraftSessionTitle,
  readProviderErrorExplanation,
  redactSensitiveText,
  resolveErrorMessageCardView,
  resolveLiveErrorBannerView,
  resolvePromotedTailErrorMessage,
  restoreFailureI18nKey,
  shouldShowContextUsageNotice,
  shouldSuppressInlineErrorCard,
  splitProviderExplanationLinks,
  worktreeNameFromPath,
  worktreeRestoreBannerSignature,
} from "../components/chat/chatErrorsModel";
import { isWorktreeSupportedForWorkdir } from "./capabilityGates";
import {
  acknowledgeContextUsageNotice,
  clearWorktreeRestoreBannerDismissal,
  dismissWorktreeRestoreBanner,
  hydrateChatBannerPrefs,
  isContextUsageNoticeAcknowledged,
  isWorktreeRestoreBannerDismissed,
  liveErrorBySession,
  resetChatBannersStore,
  setLiveSessionError,
} from "../state/chatBannersStore";
import {
  composerDraft,
  diagnoseSessionError,
  dismissLiveSessionError,
  messagesBySession,
  sessions,
} from "../state/appStore";
import {
  hydrateRealAccountState,
  persistRealAccountState,
  setActivePersistenceOwner,
} from "../state/persistence";
import type { SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("redactSensitiveText strips credentials, headers, query secrets, and aigw principals idempotently", () => {
  const raw =
    'Authorization: Bearer sk-abc123456789; x-api-key: "tok_999"; https://alice:pw123@api.example.com/v1?sig=xyz&ok=1; aigw:user_42';
  const once = redactSensitiveText(raw);
  expect(once.includes("sk-abc123456789")).toBe(false);
  expect(once.includes("tok_999")).toBe(false);
  expect(once.includes("alice:pw123")).toBe(false);
  expect(once.includes("sig=xyz")).toBe(false);
  expect(once.includes("user_42")).toBe(false);
  expect(once.includes("aigw:[REDACTED]")).toBe(true);
  expect(once.includes("https://[REDACTED]@api.example.com/v1?sig=[REDACTED]&ok=1")).toBe(true);
  // Idempotent on second pass
  expect(redactSensitiveText(once)).toBe(once);
});

test("readProviderErrorExplanation and splitProviderExplanationLinks extract safe links and skip credentialed/redacted URLs", () => {
  const err =
    'API Error: 503 {"error":{"message":"Service degraded (see https://status.example.com/inc/42). Ignore https://user:pw@secret.example.com/a and https://example.com/k=[REDACTED]."}}';
  const explanation = readProviderErrorExplanation(err);
  expect(explanation).not.toBeNull();
  const segments = splitProviderExplanationLinks(explanation!);
  const links = segments.filter((s) => s.kind === "link");
  expect(links.length).toBe(1);
  expect(links[0].kind === "link" ? links[0].href : "").toBe("https://status.example.com/inc/42");
});

test("resolveErrorMessageCardView and resolveLiveErrorBannerView enforce AWB rules and error priorities", () => {
  // 1. AWB Codex 401 -> codexAuthMissingAwb + hideRetry (never codex login / syncAuth)
  const codex401 = resolveLiveErrorBannerView({
    error: "HTTP 401 Unauthorized: Missing bearer token",
    engine: "codex",
    hasRetryAction: true,
  });
  expect(codex401.i18nKey).toBe("chat.errorBanner.codexAuthMissingAwb");
  expect(codex401.hideRetry).toBe(true);

  // 2. model-unavailable extracts model ID & hides retry
  const unavailable = resolveLiveErrorBannerView({
    error: "503 No available channel for model claude-opus-4-6 under group default",
    errorReason: MODEL_UNAVAILABLE_REASON,
    hasRetryAction: true,
  });
  expect(unavailable.i18nKey).toBe("chat.errorBanner.modelUnavailable");
  expect(unavailable.i18nVars?.model).toBe("claude-opus-4-6");
  expect(unavailable.hideRetry).toBe(true);
  expect(extractModelUnavailableModelId("No available channel for model gpt-5.4 under group g")).toBe(
    "gpt-5.4",
  );

  // 3. AWB quota rejection strips envelope & hides retry
  const quotaErr = "[QUOTA_EXCEEDED] 本周期 token 额度已用完，预计 18:00 重置";
  expect(parseQuotaRejection(quotaErr)).toBe("本周期 token 额度已用完，预计 18:00 重置");
  const quotaView = resolveLiveErrorBannerView({
    error: quotaErr,
    errorReason: AWB_QUOTA_EXCEEDED_REASON,
    hasRetryAction: true,
  });
  expect(quotaView.literalText).toBe("本周期 token 额度已用完，预计 18:00 重置");
  expect(quotaView.hideRetry).toBe(true);
  expect(quotaView.isAwbQuotaStop).toBe(true);
  expect(quotaView.isAwbQuotaMidRunStop).toBe(true);

  // 4. silent-stop-exhausted sub-cause parsing
  expect(
    errorReasonI18nKeyFor("silent-stop-exhausted", "stopped\nsilentStopFailureCause=budget"),
  ).toBe("logic.errors.silentStopBudget");

  // 5. MCP_APPROVAL_AUTO_BLOCKED alias & retry progress parsers
  const mcpBlocked = parseAgentErrorCode(
    "[MCP_APPROVAL_AUTO_BLOCKED] Automatic approval review blocked this tool call. No user rejection was received. Command review needs concrete command text.",
  );
  expect(mcpBlocked?.code).toBe("MCP_APPROVAL_AUTO_BLOCKED_MISSING_EVIDENCE");
  expect(parseOverloadRetryProgress("model at capacity (auto-retry 2/3)")).toEqual({
    attempt: 2,
    maxAttempts: 3,
  });
  expect(parseReconnectAttemptMessage("Reconnecting... 3/5")).toEqual({
    attempt: 3,
    maxAttempts: 5,
  });
  expect(
    parseTerminalRateLimitRetryProgress(
      "429 Too Many Requests (rate-limit-retry 1/2)",
      TERMINAL_RATE_LIMIT_RETRY_REASON,
    ),
  ).toEqual({ attempt: 1, maxAttempts: 2 });

  // 6. Overload & stream interrupt & blocked-input card resolution
  const overloadCard = resolveErrorMessageCardView({
    message: "Selected model is at capacity",
    reason: UPSTREAM_OVERLOAD_REASON,
  });
  expect(overloadCard.i18nKey).toBe("chat.errorBanner.overloadBusyNoRetry");
  expect(overloadCard.showRawToggle).toBe(true);

  const blocked = resolveErrorMessageCardView({
    message: "Cannot send sk-secret12345678 in blocked mode",
    kind: "blocked-input",
  });
  expect(blocked.literalText).toBe("Cannot send [REDACTED_KEY] in blocked mode");
  expect(blocked.showRawToggle).toBe(false);
  expect(blocked.showProviderExplanation).toBe(false);
});

test("ContextUsageNoticeBanner enforces strictly > 60% threshold, 100-entry FIFO, and account-isolated persistence", async () => {
  expect(CONTEXT_USAGE_NOTICE_THRESHOLD_PCT).toBe(60);
  // Strictly > 60: 60 itself does NOT trigger
  expect(shouldShowContextUsageNotice("s1", 60, [])).toBe(false);
  expect(shouldShowContextUsageNotice("s1", 60.1, [])).toBe(true);
  expect(shouldShowContextUsageNotice(null, 95, [])).toBe(false);

  // FIFO eviction at CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED (100)
  let list: string[] = [];
  for (let i = 0; i < CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED + 5; i += 1) {
    list = appendAcknowledgedNotice(list, `sess-${i}`);
  }
  expect(list.length).toBe(CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED);
  expect(shouldShowContextUsageNotice("sess-0", 85, list)).toBe(true); // evicted oldest
  expect(shouldShowContextUsageNotice("sess-104", 85, list)).toBe(false); // newest kept

  // Percentage calculation with catalog window
  const msgs: SoloMessage[] = [
    {
      id: "m1",
      sessionId: "s1",
      role: "assistant",
      content: "ok",
      usage: { inputTokens: 130_000, outputTokens: 1_000 },
      createdAt: 1,
    },
  ];
  expect(Math.round(computeSessionContextUsagePct(msgs, "claude-sonnet-4-6", 200_000))).toBe(65);

  // Account-isolated persistence + cold-restart hydration + logout reset
  const acctA = "https://cp.test::acct-err-a";
  const acctB = "https://cp.test::acct-err-b";
  resetChatBannersStore();
  setActivePersistenceOwner(acctA);
  acknowledgeContextUsageNotice("sess-ctx-1");
  expect(isContextUsageNoticeAcknowledged("sess-ctx-1")).toBe(true);

  resetChatBannersStore();
  expect(isContextUsageNoticeAcknowledged("sess-ctx-1")).toBe(false);

  await hydrateChatBannerPrefs(acctB);
  expect(isContextUsageNoticeAcknowledged("sess-ctx-1")).toBe(false);

  await hydrateChatBannerPrefs(acctA);
  expect(isContextUsageNoticeAcknowledged("sess-ctx-1")).toBe(true);

  resetChatBannersStore();
  setActivePersistenceOwner(null);
});

test("CredentialSwitchWaitBanner projects draft titles and formats locale-aware lists", () => {
  expect(projectDraftSessionTitle("New Maker", "未命名任务")).toBe("未命名任务");
  expect(projectDraftSessionTitle("  ", "Untitled session")).toBe("Untitled session");
  expect(projectDraftSessionTitle("修复构建", "未命名任务")).toBe("修复构建");

  const enJoined = formatBlockerTitlesList(["Task A", "Task B"], "en-US");
  expect(enJoined.includes("Task A") && enJoined.includes("Task B")).toBe(true);
});

test("WorktreeRestoreBanner respects ssh:// gate, signature changes, failure keys, and account-scoped dismissal", async () => {
  expect(WORKTREE_RESTORE_DISMISSAL_MAX_ENTRIES).toBe(200);
  expect(isWorktreeSupportedForWorkdir("ssh://host-1/srv/repo").supported).toBe(false);
  expect(isWorktreeSupportedForWorkdir("awb://repo-main").supported).toBe(true);
  expect(worktreeNameFromPath(".beatrice-worktrees/fix-bug-42")).toBe("fix-bug-42");
  expect(restoreFailureI18nKey("gone")).toBe("chat.worktreeRestoreBanner.failures.gone");
  expect(restoreFailureI18nKey("git-error")).toBe("chat.worktreeRestoreBanner.failures.gitError");
  expect(restoreFailureI18nKey(undefined)).toBe("chat.worktreeRestoreBanner.failures.unknown");

  const acct = "https://cp.test::acct-wt-1";
  resetChatBannersStore();
  setActivePersistenceOwner(acct);
  const sigMissing = worktreeRestoreBannerSignature("missing", ".beatrice-worktrees/feat-x");
  const sigPending = worktreeRestoreBannerSignature("pending", ".beatrice-worktrees/feat-x");
  dismissWorktreeRestoreBanner("sess-wt-1", sigMissing);
  expect(isWorktreeRestoreBannerDismissed("sess-wt-1", sigMissing)).toBe(true);
  // Variant change counts as a new prompt
  expect(isWorktreeRestoreBannerDismissed("sess-wt-1", sigPending)).toBe(false);

  resetChatBannersStore();
  await hydrateChatBannerPrefs(acct);
  expect(isWorktreeRestoreBannerDismissed("sess-wt-1", sigMissing)).toBe(true);

  clearWorktreeRestoreBannerDismissal("sess-wt-1");
  expect(isWorktreeRestoreBannerDismissed("sess-wt-1", sigMissing)).toBe(false);
  resetChatBannersStore();
  setActivePersistenceOwner(null);
});

test("resolvePromotedTailErrorMessage deduplicates tail errors and SQLite cold-restart preserves errorRecord", async () => {
  const tailMsg: SoloMessage = {
    id: "msg-tail-err",
    sessionId: "sess-tail",
    role: "assistant",
    content: "",
    errorRecord: {
      rawMessage: "App exited mid-turn",
      reason: APP_EXIT_INTERRUPTED_REASON,
      kind: "reply-error",
      dismissed: false,
      quotaResumeAt: null,
    },
    createdAt: 1000,
  };
  expect(
    resolvePromotedTailErrorMessage({
      messages: [tailMsg],
      hasLiveError: false,
      hasCredentialSwitchWait: false,
      isStreaming: false,
    })?.id,
  ).toBe("msg-tail-err");
  // Suppressed when live error or streaming active
  expect(
    resolvePromotedTailErrorMessage({
      messages: [tailMsg],
      hasLiveError: true,
      hasCredentialSwitchWait: false,
      isStreaming: false,
    }),
  ).toBeNull();
  expect(
    resolvePromotedTailErrorMessage({
      messages: [tailMsg],
      hasLiveError: false,
      hasCredentialSwitchWait: false,
      isStreaming: true,
    }),
  ).toBeNull();

  // Persist dismissed errorRecord into SQLite and re-hydrate cold
  const store = BeatriceStore.openPath(":memory:");
  const owner = "https://cp.test::acct-err-persist";
  const ws: SoloWorkspaceItem[] = [
    { id: "ws-1", name: "repo", kind: "awb", rootUri: "awb://repo", updatedAt: 1 },
  ];
  const sessList: SoloSessionItem[] = [
    {
      id: "sess-tail",
      workspaceId: "ws-1",
      title: "Err Persist",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 1000,
    },
  ];
  const dismissedMsg: SoloMessage = {
    ...tailMsg,
    errorRecord: { ...tailMsg.errorRecord!, dismissed: true },
  };
  persistRealAccountState(owner, store, sessList, { "sess-tail": [dismissedMsg] });
  const hydrated = await hydrateRealAccountState(owner, store, ws);
  expect(hydrated).not.toBeNull();
  const loaded = hydrated!.messagesBySession["sess-tail"][0];
  expect(loaded.errorRecord?.reason).toBe(APP_EXIT_INTERRUPTED_REASON);
  expect(loaded.errorRecord?.dismissed).toBe(true);
  // Dismissed tail error is NOT re-promoted after reload
  expect(
    resolvePromotedTailErrorMessage({
      messages: hydrated!.messagesBySession["sess-tail"],
      hasLiveError: false,
      hasCredentialSwitchWait: false,
      isStreaming: false,
    }),
  ).toBeNull();
});

test("audit regressions: inline suppression, dismissLiveSessionError sync, codex bare seconds, CJK autolink boundary, diagnose redaction", () => {
  // 1. shouldSuppressInlineErrorCard hides app-exit-interrupted, promoted tail, and live-shadowed tail
  const interruptedMsg: SoloMessage = {
    id: "m-int",
    sessionId: "s-reg",
    role: "assistant",
    content: "",
    errorRecord: {
      rawMessage: "Interrupted",
      reason: APP_EXIT_INTERRUPTED_REASON,
      kind: "reply-error",
      dismissed: true,
    },
    createdAt: 1,
  };
  expect(
    shouldSuppressInlineErrorCard({
      msg: interruptedMsg,
      isLastMessage: false,
      hasLiveError: false,
      promotedTailId: null,
    }),
  ).toBe(true);

  const failedTailMsg: SoloMessage = {
    id: "m-fail",
    sessionId: "s-reg",
    role: "assistant",
    content: "",
    errorRecord: {
      rawMessage: "HTTP 502 Bad Gateway",
      reason: "upstream-error",
      kind: "reply-error",
      dismissed: false,
    },
    createdAt: 2,
  };
  expect(
    shouldSuppressInlineErrorCard({
      msg: failedTailMsg,
      isLastMessage: true,
      hasLiveError: true,
      promotedTailId: null,
    }),
  ).toBe(true);
  expect(
    shouldSuppressInlineErrorCard({
      msg: failedTailMsg,
      isLastMessage: false,
      hasLiveError: true,
      promotedTailId: null,
    }),
  ).toBe(false);

  // 2. codex_rate_limit_retry parses bare integer seconds wire payload ("90" -> 1m 30s)
  const codexRetry = resolveLiveErrorBannerView({
    error: "90",
    errorReason: "codex_rate_limit_retry",
    isRecoverable: true,
    hasRetryAction: true,
  });
  expect(codexRetry.i18nKey).toBe("chat.errorBanner.codexRateLimitWait");
  expect(codexRetry.i18nVars).toEqual({ minutes: 1, seconds: 30 });
  expect(codexRetry.hideRetry).toBe(true);

  // 3. CJK prose punctuation terminates autolink while IDN hostname dots are preserved
  const cjkSegments = splitProviderExplanationLinks("详情见 https://status.example.com/inc/42。请稍后重试");
  const cjkLinks = cjkSegments.filter((s) => s.kind === "link");
  expect(cjkLinks.length).toBe(1);
  expect(cjkLinks[0].kind === "link" ? cjkLinks[0].href : "").toBe("https://status.example.com/inc/42");
  const idnSegments = splitProviderExplanationLinks("访问 https://例え.jp/path。完毕");
  const idnLinks = idnSegments.filter((s) => s.kind === "link");
  expect(idnLinks.length).toBe(1);
  expect(idnLinks[0].kind === "link" ? idnLinks[0].text : "").toBe("https://例え.jp/path");
  expect(idnLinks[0].kind === "link" ? idnLinks[0].href : "").toBe("https://xn--r8jz45g.jp/path");

  // 4. dismissLiveSessionError clears live banner AND marks undismissed tail errorRecord dismissed,
  //    and diagnoseSessionError redacts message/details + appends reason.
  const prevSessions = sessions();
  const prevMsgs = messagesBySession();
  const prevDraft = composerDraft();
  try {
    sessions.set([
      {
        id: "s-reg",
        workspaceId: "ws-1",
        title: "Reg",
        engine: "claude-code",
        model: "claude-sonnet-4-6",
        permissionMode: "default",
        updatedAt: 10,
      },
    ]);
    messagesBySession.set({ "s-reg": [failedTailMsg] });
    setLiveSessionError("s-reg", { message: "HTTP 502 Bad Gateway", retryText: "retry me" });
    dismissLiveSessionError("s-reg");
    expect(liveErrorBySession()["s-reg"]).toBeUndefined();
    expect(messagesBySession()["s-reg"]?.[0]?.errorRecord?.dismissed).toBe(true);

    diagnoseSessionError("s-reg", {
      message: "Auth failed Bearer sk-secret9999999999",
      details: "x-api-key: tok_secret_888",
      reason: "upstream-overload",
    });
    const draft = composerDraft();
    expect(draft.includes("sk-secret9999999999")).toBe(false);
    expect(draft.includes("tok_secret_888")).toBe(false);
    expect(draft.includes("reason: upstream-overload")).toBe(true);
  } finally {
    sessions.set(prevSessions);
    messagesBySession.set(prevMsgs);
    composerDraft.set(prevDraft);
    resetChatBannersStore();
  }
});
