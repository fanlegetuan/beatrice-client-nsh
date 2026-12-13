/**
 * Pure models & classifiers for M2 Batch 5: ErrorNotice, ErrorMessageCard,
 * ProviderErrorExplanation, ErrorBanner, ContextUsageNoticeBanner,
 * CredentialSwitchWaitBanner, InterruptedTurnBanner, and WorktreeRestoreBanner.
 *
 * Upstream sources (read-only reference):
 * - packages/maker-shared/src/errorRedaction.ts
 * - packages/maker-shared/src/urlTextBoundary.ts
 * - apps/desktop/src/renderer/components/chat/errorReasonI18n.ts
 * - apps/desktop/src/renderer/components/chat/ErrorMessageCard.tsx
 * - apps/desktop/src/renderer/components/chat/ProviderErrorExplanation.tsx
 * - apps/desktop/src/renderer/components/chat/ErrorBanner.tsx
 * - apps/desktop/src/renderer/components/chat/ContextUsageNoticeBanner.tsx
 * - apps/desktop/src/renderer/components/chat/CredentialSwitchWaitBanner.tsx
 * - apps/desktop/src/renderer/components/chat/InterruptedTurnBanner.tsx
 * - apps/desktop/src/renderer/components/chat/WorktreeRestoreBanner.tsx
 * - apps/desktop/src/renderer/lib/contextUsage.ts
 * - apps/desktop/src/renderer/state/contextUsageNotice.ts
 * - apps/desktop/src/renderer/lib/worktreeRestoreBannerDismissal.ts
 * - apps/desktop/src/renderer/utils/{networkError,overloadError,quotaError,rateLimitRetry,streamInterruptError}.ts
 * - apps/desktop/src/shared/{awbQuotaError,claudeGatewayError,modelUnavailableError}.ts
 *
 * AWB / ADR-0039 deviations:
 * - Every session in beatrice-client-nsh runs on Beatrice Server (`awb://` or `ssh://`),
 *   so Codex 401 always takes the AWB platform-credential branch (`codexAuthMissingAwb`)
 *   with zero local `codex login` instructions and zero `syncAuth` button.
 * - Cloud billing (`viewBalance` / `gatewayQuotaExhausted`), `device-link`, and `Pi`
 *   engine error codes are intentionally excluded per AWB hide list.
 */

import type { SoloMessage } from "../../transport/types";
import { buildLocalContextUsageEstimate } from "./chatCardsModel";

// ---------------------------------------------------------------------------
// 1. Persisted & live error payload types
// ---------------------------------------------------------------------------

export type ErrorCardKind = "reply-error" | "blocked-input";

export interface SoloErrorRecord {
  /** Raw wire error message (kept un-translated so classifiers & details toggle stay accurate). */
  rawMessage: string;
  /** Stable maker-core / AWB reason key (e.g. `app-exit-interrupted`, `awb_quota_exceeded`, `model-unavailable`). */
  reason?: string | null;
  /** `blocked-input` has not reached the agent; its message is already user-facing. */
  kind?: ErrorCardKind;
  /** True once the user dismissed this tail error banner (persisted so reload won't re-pop it). */
  dismissed?: boolean;
  /** Optional AWB quota reset timestamp (epoch ms, or `0` = resume when recovered). */
  quotaResumeAt?: number | null;
}

export interface LiveSessionErrorState {
  message: string;
  reason?: string | null;
  recoverable?: boolean;
  retryText?: string | null;
  queuedSendRecovery?: boolean;
  awbQuotaResumeAt?: number | null;
}

export interface ErrorDiagnosisSource {
  message: string;
  details: string;
  reason?: string | null;
}

import {
  ACCOUNT_ACCESS_DENIED_REASON,
  KNOWN_REMOTE_ERROR_CODES,
  decodeRemoteErrorMessage,
  isAccountUsageLimitReachedText,
  isQuotaExhaustedErrorMessage,
  matchesDeterministicUsageExhaustionText,
  parseAgentErrorCode,
  parseQuotaRejection,
  readProviderAccountAccessDenial,
  readProviderErrorExplanation,
  redactSensitiveText,
  remoteErrorI18nKey,
  requiresAgentErrorConfigurationChange,
  splitProviderExplanationLinks,
  type ProviderExplanationSegment,
} from "./errorRedactionModel";

export {
  ACCOUNT_ACCESS_DENIED_REASON,
  KNOWN_REMOTE_ERROR_CODES,
  decodeRemoteErrorMessage,
  isAccountUsageLimitReachedText,
  isQuotaExhaustedErrorMessage,
  matchesDeterministicUsageExhaustionText,
  parseAgentErrorCode,
  parseQuotaRejection,
  readProviderAccountAccessDenial,
  readProviderErrorExplanation,
  redactSensitiveText,
  remoteErrorI18nKey,
  requiresAgentErrorConfigurationChange,
  splitProviderExplanationLinks,
  type ProviderExplanationSegment,
};

// ---------------------------------------------------------------------------
// 2. Error reason & pattern classifiers (upstream errorReasonI18n & utils/*)
// ---------------------------------------------------------------------------

export const MODEL_UNAVAILABLE_REASON = "model-unavailable";
export const UPSTREAM_OVERLOAD_REASON = "upstream-overload";
export const UPSTREAM_STREAM_INTERRUPTED_REASON = "upstream-stream-interrupted";
export const TERMINAL_RATE_LIMIT_RETRY_REASON = "terminal-rate-limit-retry";
export const AWB_QUOTA_EXCEEDED_REASON = "awb_quota_exceeded";
export const AWB_QUOTA_RESUME_WHEN_RECOVERED = 0;
export const CLAUDE_GATEWAY_OPUS_PLAN_MISMATCH_REASON = "claude-gateway-opus-plan-mismatch";
export const CLAUDE_SUBSCRIPTION_OPUS_PLAN_MISMATCH_REASON = "claude-subscription-opus-plan-mismatch";
export const APP_EXIT_INTERRUPTED_REASON = "app-exit-interrupted";
export const ERROR_TAIL_RETRY_TOKEN = "__xdt_error_tail_continue__";

const MODEL_UNAVAILABLE_RE = /no available channel for model|model_not_found/i;
const MODEL_UNAVAILABLE_MODEL_RE = /no available channel for model\s+([^\s,;)]+)/i;

export function isModelUnavailableErrorMessage(message: string | null | undefined): boolean {
  return typeof message === "string" && MODEL_UNAVAILABLE_RE.test(message);
}

export function extractModelUnavailableModelId(message: string | null | undefined): string | null {
  if (typeof message !== "string") return null;
  const matched = MODEL_UNAVAILABLE_MODEL_RE.exec(message);
  return matched ? matched[1] : null;
}

export function resolveModelUnavailableReason(
  message: string | null | undefined,
  existingReason?: string | null,
): string | null {
  if (existingReason && existingReason.trim().length > 0) return existingReason;
  return isModelUnavailableErrorMessage(message) ? MODEL_UNAVAILABLE_REASON : null;
}

export function isStreamInterruptedErrorMessage(
  message: string,
  reason?: string | null,
): boolean {
  if (reason === UPSTREAM_STREAM_INTERRUPTED_REASON) return true;
  return /Response API in-stream error/i.test(message);
}

export function parseOverloadError(
  message: string,
  errorStatus?: number,
  reason?: string | null,
): { kind: "capacity" | "overloaded" } | null {
  if (reason === UPSTREAM_OVERLOAD_REASON) return { kind: "capacity" };
  if (errorStatus === 529) return { kind: "overloaded" };
  if (/\bat capacity\b/i.test(message) || /\bcurrently overloaded\b/i.test(message)) {
    return { kind: "capacity" };
  }
  if (/\boverloaded_error\b|\b529\b/.test(message)) return { kind: "overloaded" };
  return null;
}

export function isOverloadErrorMessage(
  message: string,
  errorStatus?: number,
  reason?: string | null,
): boolean {
  return parseOverloadError(message, errorStatus, reason) !== null;
}

export function parseOverloadRetryProgress(
  message: string,
): { attempt: number; maxAttempts: number } | null {
  const match = /\(auto-retry\s+(\d+)\s*\/\s*(\d+)\)\s*$/.exec(message);
  if (!match) return null;
  const attempt = Number(match[1]);
  const maxAttempts = Number(match[2]);
  if (
    !Number.isSafeInteger(attempt) ||
    !Number.isSafeInteger(maxAttempts) ||
    attempt < 1 ||
    maxAttempts < attempt
  ) {
    return null;
  }
  return { attempt, maxAttempts };
}

export function parseTerminalRateLimitRetryProgress(
  message: string,
  reason?: string | null,
): { attempt: number; maxAttempts: number } | null {
  if (reason !== TERMINAL_RATE_LIMIT_RETRY_REASON) return null;
  const match = /\(rate-limit-retry\s+(\d+)\s*\/\s*(\d+)\)\s*$/.exec(message);
  if (!match) return null;
  const attempt = Number(match[1]);
  const maxAttempts = Number(match[2]);
  if (
    !Number.isSafeInteger(attempt) ||
    !Number.isSafeInteger(maxAttempts) ||
    attempt < 1 ||
    maxAttempts < attempt
  ) {
    return null;
  }
  return { attempt, maxAttempts };
}

export function parseReconnectAttemptMessage(
  message: string,
): { attempt: number; maxAttempts: number } | null {
  const match = /\bReconnecting(?:\.{3}|…)\s*(\d+)\s*\/\s*(\d+)\b/i.exec(message);
  if (!match) return null;
  const attempt = Number(match[1]);
  const maxAttempts = Number(match[2]);
  if (
    !Number.isSafeInteger(attempt) ||
    !Number.isSafeInteger(maxAttempts) ||
    attempt < 1 ||
    maxAttempts < attempt
  ) {
    return null;
  }
  return { attempt, maxAttempts };
}

export function isNetworkishErrorMessage(message: string): boolean {
  return (
    parseReconnectAttemptMessage(message) !== null ||
    /\b50[234]\b|Bad Gateway|\bService(?:\s+is)?(?:\s+temporarily)?\s+Unavailable\b|\bmodel(?:'s)?\s+availability\s+is\s+(?:currently\s+)?degraded\b|Gateway Time-?out|upstream unreachable|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|EPIPE|EAI_AGAIN|fetch failed|network error|socket hang up|AggregateError|Request timed out|^API Error:\s*The operation timed out|Connection error|upstream stream error/i.test(
      message,
    )
  );
}

export function isAwbQuotaError(
  message: string | null | undefined,
  reason?: string | null,
): boolean {
  if (reason === AWB_QUOTA_EXCEEDED_REASON) return true;
  if (typeof message !== "string") return false;
  return /\bQUOTA_EXCEEDED\b/.test(message) || message.includes("token 额度已用完");
}

export const ERROR_REASON_I18N_KEYS: Record<string, string> = {
  [ACCOUNT_ACCESS_DENIED_REASON]: "chat.errorBanner.accountAccessDenied",
  user_model_access_denied: "chat.errorBanner.modelAccessDenied",
  "empty-response": "logic.errors.emptyResponse",
  "turn-failed": "logic.errors.turnFailed",
  "silent-stop-exhausted": "logic.errors.silentStopExhausted",
  "yield-continuation-incomplete": "logic.errors.executionResultUnavailable",
  "output-limit": "logic.errors.outputLimit",
  "permission-tighten-interrupt-failed": "logic.errors.permissionTightenInterruptFailed",
  "codex-auto-review-unavailable": "logic.errors.codexAutoReviewUnavailable",
  "host-shell-command-blocked": "logic.errors.hostShellCommandBlocked",
  upstream_response_idle_timeout: "logic.errors.upstreamResponseIdleTimeout",
  codex_reconnect_stalled: "logic.errors.upstreamResponseIdleTimeout",
  wake_contract_unfulfilled: "logic.errors.wakeContractUnfulfilled",
  "app-server-force-retired": "chat.errorBanner.codexAppServerRetired",
  codex_compaction_not_converging: "logic.errors.codexCompactionNotConverging",
  codex_compaction_not_converging_model_switch:
    "logic.errors.codexCompactionNotConvergingModelSwitch",
  session_event_loop_crashed: "logic.errors.turnFailed",
  turn_no_event_timeout: "logic.errors.turnNoEventTimeout",
  [UPSTREAM_OVERLOAD_REASON]: "chat.errorBanner.overloadBusyNoRetry",
  [UPSTREAM_STREAM_INTERRUPTED_REASON]: "chat.errorBanner.streamInterruptedNoRetry",
  [CLAUDE_GATEWAY_OPUS_PLAN_MISMATCH_REASON]: "chat.errorBanner.claudeGatewayOpusPlanMismatch",
  [CLAUDE_SUBSCRIPTION_OPUS_PLAN_MISMATCH_REASON]:
    "chat.errorBanner.claudeSubscriptionOpusPlanMismatch",
  [MODEL_UNAVAILABLE_REASON]: "chat.errorBanner.modelUnavailableNoModel",
};

const SILENT_STOP_CAUSE_KEYS: Record<string, string> = {
  budget: "logic.errors.silentStopBudget",
  "rate-limit": "logic.errors.silentStopRateLimit",
  "session-breaker": "logic.errors.silentStopBreaker",
  "dispatch-not-accepted": "logic.errors.silentStopDispatchRejected",
  "dispatch-error": "logic.errors.silentStopDispatchError",
};

export function errorReasonI18nKeyFor(
  reason: string | null | undefined,
  message: string,
): string | undefined {
  if (reason === "silent-stop-exhausted") {
    const cause = /\nsilentStopFailureCause=([a-z-]+)$/.exec(message)?.[1];
    if (cause && Object.prototype.hasOwnProperty.call(SILENT_STOP_CAUSE_KEYS, cause)) {
      return SILENT_STOP_CAUSE_KEYS[cause];
    }
  }
  return reason ? ERROR_REASON_I18N_KEYS[reason] : undefined;
}

export interface ErrorMessageCardResolution {
  /** Either a raw literal text (for `blocked-input` / `quotaHint`) or an i18n key + vars. */
  literalText?: string;
  i18nKey?: string;
  i18nVars?: Record<string, string | number>;
  showProviderExplanation: boolean;
  showRawToggle: boolean;
}

/** Pure resolver mirroring upstream `ErrorMessageCard.tsx:42-83`. */
export function resolveErrorMessageCardView(input: {
  message: string;
  reason?: string | null;
  kind?: ErrorCardKind;
}): ErrorMessageCardResolution {
  const kind = input.kind ?? "reply-error";
  const decoded = decodeRemoteErrorMessage(input.message);
  const quotaHint = parseQuotaRejection(input.message);
  const remoteKey = remoteErrorI18nKey(input.message);
  const reasonKey = errorReasonI18nKeyFor(input.reason, input.message);
  const isStreamInterrupted = isStreamInterruptedErrorMessage(input.message, input.reason);
  const unavailableModel =
    input.reason === MODEL_UNAVAILABLE_REASON ? extractModelUnavailableModelId(decoded) : null;

  const showRawToggle = kind === "reply-error" && Boolean(decoded) && !quotaHint;
  const showProviderExplanation = kind === "reply-error" && !quotaHint;

  if (kind === "blocked-input") {
    return {
      literalText: redactSensitiveText(decoded),
      showProviderExplanation: false,
      showRawToggle: false,
    };
  }
  if (quotaHint) {
    return {
      literalText: quotaHint,
      showProviderExplanation: false,
      showRawToggle: false,
    };
  }
  if (isStreamInterrupted) {
    return {
      i18nKey: "chat.errorBanner.streamInterruptedNoRetry",
      showProviderExplanation,
      showRawToggle,
    };
  }
  if (input.reason === MODEL_UNAVAILABLE_REASON) {
    return {
      i18nKey: unavailableModel
        ? "chat.errorBanner.modelUnavailable"
        : "chat.errorBanner.modelUnavailableNoModel",
      i18nVars: unavailableModel ? { model: unavailableModel } : undefined,
      showProviderExplanation,
      showRawToggle,
    };
  }
  if (reasonKey) {
    return { i18nKey: reasonKey, showProviderExplanation, showRawToggle };
  }
  if (remoteKey) {
    return { i18nKey: remoteKey, showProviderExplanation, showRawToggle };
  }
  return {
    i18nKey: isAccountUsageLimitReachedText(decoded)
      ? "chat.errorBanner.accountUsageReached"
      : "chat.errorBanner.replyFailed",
    showProviderExplanation,
    showRawToggle,
  };
}

export interface LiveErrorBannerResolution {
  literalText?: string;
  i18nKey?: string;
  i18nVars?: Record<string, string | number>;
  hideRetry: boolean;
  canShowErrorDetails: boolean;
  isAwbQuotaStop: boolean;
  isAwbQuotaMidRunStop: boolean;
  isSilentStopExhausted: boolean;
  isReconnectingTurn: boolean;
  isReconnectRequired: boolean;
  remoteErrorCode?: string;
}

/**
 * Pure AWB-compliant resolver mirroring upstream `ErrorBanner.tsx:249-641`.
 * Always treats sessions as AWB sessions (`isAwbSession = true`):
 * - Codex 401 -> `chat.errorBanner.codexAuthMissingAwb` + `hideRetry: true` (never `codex login` or `syncAuth`)
 * - Never shows billing `viewBalance` or `device-link` or `pi` branches.
 */
export function resolveLiveErrorBannerView(input: {
  error: string;
  errorReason?: string | null;
  engine?: "claude-code" | "codex";
  modelId?: string;
  isRecoverable?: boolean;
  hasRetryAction?: boolean;
}): LiveErrorBannerResolution {
  const { error, errorReason, engine, modelId, isRecoverable = false } = input;
  const isCredentialSwitchBusy = error.startsWith("CREDENTIAL_SWITCH_BUSY:");
  const isCodexThreadStale = /thread not found/i.test(error);
  const isCodexAppServerForceRetired =
    errorReason === "app-server-force-retired" ||
    (engine === "codex" && /app-server force-retired:/i.test(error));
  const isAwbQuotaStop = isAwbQuotaError(error, errorReason);
  const isAwbQuotaMidRunStop = errorReason === AWB_QUOTA_EXCEEDED_REASON;
  const isQuotaExhausted = isQuotaExhaustedErrorMessage(error);
  const isCodexAwbAuthMissing = engine === "codex" && /\b401\b|Missing bearer/i.test(error);
  const reconnectAttempt = parseReconnectAttemptMessage(error);
  const isNetworkishError = reconnectAttempt !== null || isNetworkishErrorMessage(error);
  const isOverloadError = isOverloadErrorMessage(error, undefined, errorReason);
  const isStreamInterrupted = isStreamInterruptedErrorMessage(error, errorReason);
  const overloadRetryProgress = parseOverloadRetryProgress(error);
  const errorReasonI18nKey = errorReasonI18nKeyFor(errorReason, error);
  const remoteErrorCode = parseAgentErrorCode(error)?.code;
  const remoteKey = remoteErrorI18nKey(error);
  const quotaRejectionHint = parseQuotaRejection(error);
  const terminalRateLimitRetryProgress = parseTerminalRateLimitRetryProgress(error, errorReason);
  const isSilentStopExhausted = errorReason === "silent-stop-exhausted";
  const isClaudeGatewayOpusPlanMismatch = errorReason === CLAUDE_GATEWAY_OPUS_PLAN_MISMATCH_REASON;
  const isClaudeSubscriptionOpusPlanMismatch =
    errorReason === CLAUDE_SUBSCRIPTION_OPUS_PLAN_MISMATCH_REASON;
  const isModelUnavailable = errorReason === MODEL_UNAVAILABLE_REASON;
  const isAccountAccessDenied = errorReason === ACCOUNT_ACCESS_DENIED_REASON;
  const isReconnectingTurn = errorReason === "codex-turn-reconnecting";
  const isReconnectRequired = errorReason === "codex-turn-reconnect-required";

  const hideRetry =
    (isRecoverable && errorReason === "codex_rate_limit_retry") ||
    isAwbQuotaStop ||
    isSilentStopExhausted ||
    isClaudeGatewayOpusPlanMismatch ||
    isModelUnavailable ||
    isAccountAccessDenied ||
    isCodexThreadStale ||
    isCodexAwbAuthMissing;

  const hasAction = Boolean(input.hasRetryAction) && !hideRetry && !isReconnectingTurn;

  let literalText: string | undefined;
  let i18nKey: string | undefined;
  let i18nVars: Record<string, string | number> | undefined;
  let hasSpecialGuidance = true;

  if (isRecoverable && errorReason === "codex_rate_limit_retry") {
    // Upstream `codexRateLimitNotice.ts:5-8`: wire payload passes bare seconds string (e.g. "90").
    const bareSeconds = Number(error.trim());
    const secMatch = /(\d+)\s*s\b/i.exec(error);
    const totalSec =
      Number.isSafeInteger(bareSeconds) && bareSeconds > 0
        ? bareSeconds
        : secMatch
          ? Math.max(1, Number(secMatch[1]))
          : 0;
    if (totalSec > 0) {
      i18nKey = "chat.errorBanner.codexRateLimitWait";
      i18nVars = { minutes: Math.floor(totalSec / 60), seconds: totalSec % 60 };
    } else {
      i18nKey = "chat.errorBanner.codexRateLimitRetry";
    }
  } else if (isReconnectingTurn) {
    i18nKey = "chat.errorBanner.codexTurnReconnecting";
  } else if (isReconnectRequired) {
    i18nKey = "chat.errorBanner.codexTurnReconnectRequired";
  } else if (isAwbQuotaStop) {
    literalText = quotaRejectionHint ?? error;
  } else if (quotaRejectionHint) {
    literalText = quotaRejectionHint;
  } else if (isAccountAccessDenied) {
    i18nKey = "chat.errorBanner.accountAccessDenied";
    hasSpecialGuidance = false;
  } else if (isAccountUsageLimitReachedText(error)) {
    i18nKey = "chat.errorBanner.accountUsageReached";
  } else if (remoteKey) {
    i18nKey = remoteKey;
    hasSpecialGuidance = false;
  } else if (isCredentialSwitchBusy) {
    i18nKey = "chat.errorBanner.credentialSwitchBusy";
  } else if (isCodexAppServerForceRetired) {
    i18nKey = "chat.errorBanner.codexAppServerRetired";
  } else if (isCodexThreadStale) {
    i18nKey = "chat.errorBanner.codexThreadStale";
  } else if (isCodexAwbAuthMissing) {
    i18nKey = "chat.errorBanner.codexAuthMissingAwb";
  } else if (isClaudeGatewayOpusPlanMismatch) {
    i18nKey = "chat.errorBanner.claudeGatewayOpusPlanMismatch";
  } else if (isClaudeSubscriptionOpusPlanMismatch) {
    i18nKey = "chat.errorBanner.claudeSubscriptionOpusPlanMismatch";
  } else if (isModelUnavailable) {
    const effectiveModel = modelId || extractModelUnavailableModelId(error);
    i18nKey = effectiveModel
      ? "chat.errorBanner.modelUnavailable"
      : "chat.errorBanner.modelUnavailableNoModel";
    i18nVars = effectiveModel ? { model: effectiveModel } : undefined;
  } else if (isQuotaExhausted) {
    i18nKey = "providerError.QUOTA_EXCEEDED";
  } else if (terminalRateLimitRetryProgress) {
    i18nKey = "chat.errorBanner.rateLimitRetrying";
    i18nVars = terminalRateLimitRetryProgress;
  } else if (isOverloadError) {
    if (overloadRetryProgress) {
      i18nKey = "chat.errorBanner.overloadRetrying";
      i18nVars = overloadRetryProgress;
    } else {
      i18nKey = hasAction ? "chat.errorBanner.overloadBusy" : "chat.errorBanner.overloadBusyNoRetry";
    }
  } else if (isStreamInterrupted) {
    i18nKey = hasAction
      ? "chat.errorBanner.streamInterrupted"
      : "chat.errorBanner.streamInterruptedNoRetry";
  } else if (isNetworkishError) {
    if (isRecoverable) {
      if (reconnectAttempt) {
        i18nKey = "chat.errorBanner.networkReconnecting";
        i18nVars = reconnectAttempt;
      } else {
        i18nKey = "chat.errorBanner.networkAutoRetrying";
      }
    } else {
      i18nKey = hasAction
        ? "chat.errorBanner.networkUnreachable"
        : "chat.errorBanner.networkUnreachableNoRetry";
    }
  } else {
    i18nKey = errorReasonI18nKey ?? "chat.errorBanner.replyFailed";
    hasSpecialGuidance = false;
  }

  const canShowErrorDetails =
    isNetworkishError ||
    isOverloadError ||
    isStreamInterrupted ||
    !hasSpecialGuidance ||
    Boolean(terminalRateLimitRetryProgress) ||
    isClaudeGatewayOpusPlanMismatch ||
    isClaudeSubscriptionOpusPlanMismatch ||
    isQuotaExhausted;

  return {
    literalText,
    i18nKey,
    i18nVars,
    hideRetry,
    canShowErrorDetails,
    isAwbQuotaStop,
    isAwbQuotaMidRunStop,
    isSilentStopExhausted,
    isReconnectingTurn,
    isReconnectRequired,
    remoteErrorCode,
  };
}

// ---------------------------------------------------------------------------
// 5. ContextUsageNoticeBanner model (upstream contextUsage.ts + contextUsageNotice.ts)
// ---------------------------------------------------------------------------

/** Upstream `lib/contextUsage.ts:10`: strictly `percentage > 60` triggers the notice. */
export const CONTEXT_USAGE_NOTICE_THRESHOLD_PCT = 60;
/** Upstream `state/contextUsageNotice.ts:20`: keep the 100 most recently acknowledged sessions. */
export const CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED = 100;

export function encodeContextNoticeKey(sessionId: string): string {
  return encodeURIComponent(sessionId);
}

export function parseAcknowledgedNoticeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || seen.has(item)) continue;
    seen.add(item);
    ordered.push(item);
  }
  return ordered.slice(-CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED);
}

export function appendAcknowledgedNotice(
  existing: readonly string[],
  sessionId: string,
): string[] {
  const key = encodeContextNoticeKey(sessionId);
  const next = new Set(existing);
  next.delete(key);
  next.add(key);
  return [...next].slice(-CONTEXT_USAGE_NOTICE_MAX_ACKNOWLEDGED);
}

export function isContextNoticeAcknowledgedInList(
  list: readonly string[],
  sessionId: string,
): boolean {
  if (!sessionId || list.length === 0) return false;
  return list.includes(encodeContextNoticeKey(sessionId));
}

export function shouldShowContextUsageNotice(
  sessionId: string | null | undefined,
  percentage: number,
  acknowledgedList: readonly string[],
): boolean {
  if (!sessionId) return false;
  // Upstream `ContextUsageNoticeBanner.tsx:50`: strictly greater than threshold (`60` does NOT show).
  if (!(percentage > CONTEXT_USAGE_NOTICE_THRESHOLD_PCT)) return false;
  return !isContextNoticeAcknowledgedInList(acknowledgedList, sessionId);
}

/** Resolves current session context percentage sharing the exact window rules of `/context`. */
export function computeSessionContextUsagePct(
  messages: readonly SoloMessage[],
  model: string,
  catalogContextWindow?: number | null,
): number {
  if (messages.length === 0) return 0;
  const estimate = buildLocalContextUsageEstimate(messages, model);
  const windowSize =
    catalogContextWindow && catalogContextWindow > 0 ? catalogContextWindow : estimate.maxTokens;
  if (windowSize <= 0) return 0;
  // Prefer the latest turn's reported input token watermark when present (upstream `resolveSessionContextUsage`).
  let latestInputTokens = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const inp = messages[i].usage?.inputTokens;
    if (typeof inp === "number" && Number.isFinite(inp) && inp > 0) {
      latestInputTokens = inp;
      break;
    }
  }
  const effectiveTokens = Math.max(latestInputTokens, estimate.totalTokens);
  return Math.min(100, (effectiveTokens / windowSize) * 100);
}

// ---------------------------------------------------------------------------
// 6. CredentialSwitchWaitBanner model (upstream CredentialSwitchWaitBanner.tsx)
// ---------------------------------------------------------------------------

const DRAFT_TITLE_SENTINELS = new Set(["new maker", "new session", "新对话", "未命名任务"]);

/** Projects internal draft sentinel titles to the localized unnamed-session label at render time. */
export function projectDraftSessionTitle(
  rawTitle: string | null | undefined,
  unnamedLabel: string,
): string {
  const trimmed = rawTitle?.trim() ?? "";
  if (!trimmed) return unnamedLabel;
  if (DRAFT_TITLE_SENTINELS.has(trimmed.toLowerCase())) return unnamedLabel;
  return trimmed;
}

/** Joins blocker titles using locale-aware `Intl.ListFormat` (narrow/unit) with `, ` fallback. */
export function formatBlockerTitlesList(titles: readonly string[], locale: string): string {
  if (titles.length === 0) return "";
  try {
    const IntlWithList = Intl as typeof Intl & {
      ListFormat?: new (
        locales?: string | string[],
        options?: { style?: "long" | "short" | "narrow"; type?: "conjunction" | "disjunction" | "unit" },
      ) => { format: (list: readonly string[]) => string };
    };
    if (typeof IntlWithList.ListFormat === "function") {
      return new IntlWithList.ListFormat(locale || "en", {
        style: "narrow",
        type: "unit",
      }).format(titles);
    }
  } catch {
    // Fallback below
  }
  return titles.join(", ");
}

// ---------------------------------------------------------------------------
// 7. WorktreeRestoreBanner model (upstream worktreeRestoreBannerDismissal.ts)
// ---------------------------------------------------------------------------

export type WorktreeRestoreVariant = "missing" | "pending";
export type WorktreeRestoreFailureReason = "gone" | "no-worktree" | "git-error" | "unknown";

/** Upstream `lib/worktreeRestoreBannerDismissal.ts:15`. */
export const WORKTREE_RESTORE_DISMISSAL_MAX_ENTRIES = 200;

export type WorktreeDismissalEntry = [string, string];

export function worktreeRestoreBannerSignature(
  variant: WorktreeRestoreVariant,
  worktreePath: string,
): string {
  return `${variant}\n${worktreePath}`;
}

export function worktreeNameFromPath(worktreePath: string): string {
  return worktreePath.split(/[\\/]/).filter(Boolean).pop() ?? "";
}

export function restoreFailureI18nKey(
  reason: WorktreeRestoreFailureReason | undefined,
): string {
  switch (reason) {
    case "gone":
      return "chat.worktreeRestoreBanner.failures.gone";
    case "no-worktree":
      return "chat.worktreeRestoreBanner.failures.noWorktree";
    case "git-error":
      return "chat.worktreeRestoreBanner.failures.gitError";
    default:
      return "chat.worktreeRestoreBanner.failures.unknown";
  }
}

export function parseWorktreeDismissalEntries(raw: unknown): WorktreeDismissalEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (entry): entry is WorktreeDismissalEntry =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        typeof entry[0] === "string" &&
        typeof entry[1] === "string",
    )
    .slice(-WORKTREE_RESTORE_DISMISSAL_MAX_ENTRIES);
}

export function isWorktreeDismissedInList(
  entries: readonly WorktreeDismissalEntry[],
  sessionId: string,
  signature: string,
): boolean {
  return entries.some(([id, sig]) => id === sessionId && sig === signature);
}

export function upsertWorktreeDismissalEntry(
  entries: readonly WorktreeDismissalEntry[],
  sessionId: string,
  signature: string,
): WorktreeDismissalEntry[] {
  const filtered = entries.filter(([id]) => id !== sessionId);
  filtered.push([sessionId, signature]);
  return filtered.slice(-WORKTREE_RESTORE_DISMISSAL_MAX_ENTRIES);
}

export function removeWorktreeDismissalEntry(
  entries: readonly WorktreeDismissalEntry[],
  sessionId: string,
): WorktreeDismissalEntry[] {
  return entries.filter(([id]) => id !== sessionId);
}

// ---------------------------------------------------------------------------
// 8. Tail-error promotion & deduplication (upstream CCAgentSessionView.tsx:4800)
// ---------------------------------------------------------------------------

/**
 * Returns the trailing undismissed error message eligible for bottom-banner promotion
 * (mutually exclusive with live errors, credential wait, and active streaming).
 * When non-null, `SoloMessageStream` suppresses the duplicate inline `ErrorMessageCard`.
 */
export function resolvePromotedTailErrorMessage(input: {
  messages: readonly SoloMessage[];
  hasLiveError: boolean;
  hasCredentialSwitchWait: boolean;
  isStreaming: boolean;
}): SoloMessage | null {
  if (input.hasLiveError || input.hasCredentialSwitchWait || input.isStreaming) return null;
  const last = input.messages[input.messages.length - 1];
  if (!last?.errorRecord || last.errorRecord.dismissed) return null;
  if (last.errorRecord.kind === "blocked-input") return null;
  return last;
}

/**
 * Upstream `MessageStream.tsx:6517-6524`: suppresses rendering an inline `ErrorMessageCard` when:
 * 1. The row is an `app-exit-interrupted` marker (exclusively rendered by `InterruptedTurnBanner`);
 * 2. The row is actively promoted to the bottom `ErrorTailErrorBanner` slot; or
 * 3. The row is the trailing undismissed failure already carried by the live `ErrorBanner`.
 */
export function shouldSuppressInlineErrorCard(input: {
  msg: SoloMessage;
  isLastMessage: boolean;
  hasLiveError: boolean;
  promotedTailId: string | null;
}): boolean {
  const rec = input.msg.errorRecord;
  if (!rec) return true;
  if (rec.reason === APP_EXIT_INTERRUPTED_REASON) return true;
  if (input.promotedTailId === input.msg.id) return true;
  if (input.isLastMessage && input.hasLiveError && !rec.dismissed) return true;
  return false;
}
