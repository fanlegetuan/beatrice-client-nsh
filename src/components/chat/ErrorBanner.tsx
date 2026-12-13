import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FONT, SPACE } from "../../theme/scale";
import { currentLocale, tr, trVars } from "../../i18n";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import { ErrorNotice, ds8CompactButtonAppearance } from "./ErrorNotice";
import { ProviderErrorExplanation } from "./ProviderErrorExplanation";
import {
  readProviderErrorExplanation,
  requiresAgentErrorConfigurationChange,
  resolveLiveErrorBannerView,
  type ErrorDiagnosisSource,
} from "./chatErrorsModel";
import type { AgentEngine } from "../../transport/types";

/**
 * Live / error-tail actionable error banner — AWB-compliant port of upstream
 * `components/chat/ErrorBanner.tsx`.
 *
 * AWB / ADR-0039 rules enforced:
 * - All sessions run on Beatrice Server (`awb://` / `ssh://`): Codex 401 always shows
 *   `chat.errorBanner.codexAuthMissingAwb` with Retry hidden (zero `codex login` or `syncAuth`).
 * - Never renders billing (`viewBalance`), `device-link`, or `Pi` branches.
 */
export function ErrorBanner(props: {
  testID?: string;
  retryBtnTestID?: string;
  error: string;
  errorReason?: string | null;
  retryText?: string | null;
  queuedSendRecovery?: boolean;
  isRecoverable?: boolean;
  engine?: AgentEngine;
  modelId?: string;
  awbQuotaResumeAt?: number | null;
  onRetry: (text: string) => void | Promise<void>;
  onContinueAfterError?: () => void | Promise<void>;
  onReconnectTurn?: () => void | Promise<void>;
  onSilentStopContinue?: () => void;
  onAwbQuotaContinueNow?: () => void;
  onAwbQuotaCancelAutoResume?: () => void;
  onOpenAutoReviewModelSettings?: () => void;
  onDiagnose?: (source: ErrorDiagnosisSource) => void;
  onCancel?: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const retrying = signal(false);

  const preResolve = () =>
    resolveLiveErrorBannerView({
      error: props.error,
      errorReason: props.errorReason,
      engine: props.engine,
      modelId: props.modelId,
      isRecoverable: props.isRecoverable,
      hasRetryAction: Boolean(props.retryText || props.onContinueAfterError || props.onReconnectTurn),
    });

  const safeRetryText = () => {
    const r = preResolve();
    if (r.isReconnectingTurn || r.isReconnectRequired || r.hideRetry) return null;
    return props.retryText || null;
  };

  const retryAction = () => {
    const r = preResolve();
    if (r.isReconnectRequired) return props.onReconnectTurn;
    const text = safeRetryText();
    if (text) return () => props.onRetry(text);
    if (
      !r.isReconnectingTurn &&
      !r.hideRetry &&
      !props.isRecoverable &&
      !requiresAgentErrorConfigurationChange(props.error)
    ) {
      return props.onContinueAfterError;
    }
    return undefined;
  };

  const resolved = () =>
    resolveLiveErrorBannerView({
      error: props.error,
      errorReason: props.errorReason,
      engine: props.engine,
      modelId: props.modelId,
      isRecoverable: props.isRecoverable,
      hasRetryAction: Boolean(retryAction()),
    });

  const displayError = () => {
    const r = resolved();
    if (r.literalText !== undefined) return r.literalText;
    if (r.i18nKey) {
      return r.i18nVars ? trVars(r.i18nKey, r.i18nVars) : tr(r.i18nKey);
    }
    return tr("chat.errorBanner.replyFailed");
  };

  const awbQuotaAutoResumeLine = (): string | null => {
    const r = resolved();
    if (!r.isAwbQuotaStop || props.awbQuotaResumeAt == null) return null;
    if (props.awbQuotaResumeAt > 0) {
      try {
        const formatted = new Intl.DateTimeFormat(currentLocale(), {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date(props.awbQuotaResumeAt));
        return trVars("chat.errorBanner.awbQuotaAutoResumeAt", { resetAt: formatted });
      } catch {
        return tr("chat.errorBanner.awbQuotaAutoResumeOnRecovery");
      }
    }
    return tr("chat.errorBanner.awbQuotaAutoResumeOnRecovery");
  };

  const handleAwbQuotaContinueNow = () => {
    const r = resolved();
    if (r.isAwbQuotaMidRunStop) {
      props.onAwbQuotaContinueNow?.();
      return;
    }
    if (props.retryText) {
      props.onAwbQuotaCancelAutoResume?.();
      void props.onRetry(props.retryText);
    }
  };

  const canAwbQuotaContinueNow = () => {
    const r = resolved();
    if (!r.isAwbQuotaStop) return false;
    return r.isAwbQuotaMidRunStop
      ? Boolean(props.onAwbQuotaContinueNow)
      : Boolean(props.retryText);
  };

  const handleRetry = async () => {
    const action = retryAction();
    if (!action || retrying()) return;
    const text = safeRetryText();
    if (text) {
      await props.onRetry(text);
      return;
    }
    retrying.set(true);
    try {
      await action();
    } catch (err) {
      showToast({
        title: err instanceof Error ? err.message : String(err),
        tone: "error",
      });
    } finally {
      retrying.set(false);
    }
  };

  const hasDescription = () => {
    if (awbQuotaAutoResumeLine()) return true;
    if (props.queuedSendRecovery && safeRetryText() && !props.isRecoverable) return true;
    const explanation = readProviderErrorExplanation(props.error);
    return Boolean(explanation && explanation !== displayError());
  };

  const hasActions = () => {
    const r = resolved();
    return (
      (r.remoteErrorCode === "AUTO_REVIEW_NO_AVAILABLE_MODEL" &&
        Boolean(props.onOpenAutoReviewModelSettings)) ||
      (r.isSilentStopExhausted && Boolean(props.onSilentStopContinue)) ||
      canAwbQuotaContinueNow() ||
      (r.isAwbQuotaStop &&
        props.awbQuotaResumeAt != null &&
        Boolean(props.onAwbQuotaCancelAutoResume)) ||
      Boolean(retryAction())
    );
  };

  const primaryBtn = () => ds8CompactButtonAppearance("primary");
  const secondaryBtn = () => ds8CompactButtonAppearance("secondary");

  return (
    <ErrorNotice
      testID={props.testID ?? "solo-error-retry-banner"}
      message={displayError}
      hasDescription={hasDescription}
      description={() => {
        const quotaLine = awbQuotaAutoResumeLine();
        if (quotaLine) {
          return (
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {quotaLine}
            </Text>
          );
        }
        if (props.queuedSendRecovery && safeRetryText() && !props.isRecoverable) {
          return (
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("chat.errorBanner.queuedSendRecovery")}
            </Text>
          );
        }
        return <ProviderErrorExplanation error={props.error} summary={displayError()} />;
      }}
      details={() => (resolved().canShowErrorDetails ? props.error : undefined)}
      onDiagnose={
        props.onDiagnose
          ? () =>
              props.onDiagnose?.({
                message: displayError(),
                details: props.error,
                reason: props.errorReason,
              })
          : undefined
      }
      onDismiss={props.onCancel}
      hasActions={hasActions}
      actions={() => (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"] }}>
          <If
            when={
              resolved().remoteErrorCode === "AUTO_REVIEW_NO_AVAILABLE_MODEL" &&
              Boolean(props.onOpenAutoReviewModelSettings)
            }
          >
            <Button
              testID="error-banner-choose-model-btn"
              onPress={() => props.onOpenAutoReviewModelSettings?.()}
              hoverStyle={primaryBtn().hoverStyle}
              activeStyle={primaryBtn().activeStyle}
              style={primaryBtn().style}
            >
              <Text style={primaryBtn().textStyle}>
                {tr("chat.errorBanner.chooseAvailableModel")}
              </Text>
            </Button>
          </If>

          <If when={resolved().isSilentStopExhausted && Boolean(props.onSilentStopContinue)}>
            <Button
              testID="error-banner-silent-stop-continue-btn"
              tooltip={beatriceTooltip(tr("chat.errorBanner.silentStopContinueTitle"))}
              onPress={() => props.onSilentStopContinue?.()}
              hoverStyle={primaryBtn().hoverStyle}
              activeStyle={primaryBtn().activeStyle}
              style={primaryBtn().style}
            >
              <Icon name="play" size={12} color={primaryBtn().fg} />
              <Text style={primaryBtn().textStyle}>
                {tr("chat.errorBanner.silentStopContinue")}
              </Text>
            </Button>
          </If>

          <If when={canAwbQuotaContinueNow()}>
            <Button
              testID="error-banner-quota-continue-btn"
              tooltip={beatriceTooltip(tr("chat.errorBanner.awbQuotaContinueNowTitle"))}
              onPress={handleAwbQuotaContinueNow}
              hoverStyle={primaryBtn().hoverStyle}
              activeStyle={primaryBtn().activeStyle}
              style={primaryBtn().style}
            >
              <Icon name="play" size={12} color={primaryBtn().fg} />
              <Text style={primaryBtn().textStyle}>
                {tr("chat.errorBanner.awbQuotaContinueNow")}
              </Text>
            </Button>
          </If>

          <If
            when={
              resolved().isAwbQuotaStop &&
              props.awbQuotaResumeAt != null &&
              Boolean(props.onAwbQuotaCancelAutoResume)
            }
          >
            <Button
              testID="error-banner-quota-cancel-auto-btn"
              tooltip={beatriceTooltip(tr("chat.errorBanner.awbQuotaCancelAutoResumeTitle"))}
              onPress={() => props.onAwbQuotaCancelAutoResume?.()}
              hoverStyle={secondaryBtn().hoverStyle}
              activeStyle={secondaryBtn().activeStyle}
              style={secondaryBtn().style}
            >
              <Icon name="timer-off" size={12} color={secondaryBtn().fg} />
              <Text style={secondaryBtn().textStyle}>
                {tr("chat.errorBanner.awbQuotaCancelAutoResume")}
              </Text>
            </Button>
          </If>

          <If when={Boolean(retryAction())}>
            <Button
              testID={props.retryBtnTestID ?? "solo-error-retry-btn"}
              disabled={retrying()}
              tooltip={beatriceTooltip(
                resolved().isReconnectRequired
                  ? tr("chat.errorBanner.reconnectTurn")
                  : tr("chat.errorBanner.retryTitle"),
              )}
              onPress={() => void handleRetry()}
              hoverStyle={primaryBtn().hoverStyle}
              activeStyle={primaryBtn().activeStyle}
              style={{
                ...primaryBtn().style,
                opacity: retrying() ? 0.65 : 1,
              }}
            >
              <Icon name="rotate-ccw" size={12} color={primaryBtn().fg} />
              <Text style={primaryBtn().textStyle}>
                {resolved().isReconnectRequired
                  ? tr("chat.errorBanner.reconnectTurn")
                  : tr("chat.errorBanner.retry")}
              </Text>
            </Button>
          </If>
        </View>
      )}
    />
  );
}
