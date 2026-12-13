import { tr, trVars } from "../../i18n";
import { ErrorNotice } from "./ErrorNotice";
import { ProviderErrorExplanation } from "./ProviderErrorExplanation";
import {
  readProviderErrorExplanation,
  resolveErrorMessageCardView,
  type ErrorCardKind,
} from "./chatErrorsModel";

/**
 * Persisted historical error row card inside the message stream — 1:1 port of
 * upstream `components/chat/ErrorMessageCard.tsx`.
 *
 * Uses `ErrorNotice` with compact padding (`p-2` = 8px), no Retry button (historical turn),
 * structured `ProviderErrorExplanation`, and redacted raw details toggle.
 */
export function ErrorMessageCard(props: {
  testID?: string;
  message: string;
  reason?: string | null;
  kind?: ErrorCardKind;
}) {
  const resolved = () =>
    resolveErrorMessageCardView({
      message: props.message,
      reason: props.reason,
      kind: props.kind,
    });

  const displayText = () => {
    const r = resolved();
    if (r.literalText !== undefined) return r.literalText;
    if (r.i18nKey) {
      return r.i18nVars ? trVars(r.i18nKey, r.i18nVars) : tr(r.i18nKey);
    }
    return "";
  };

  const hasExplanation = () => {
    if (!resolved().showProviderExplanation) return false;
    const text = readProviderErrorExplanation(props.message);
    return Boolean(text && text !== displayText());
  };

  return (
    <If when={Boolean(displayText())}>
      <ErrorNotice
        testID={props.testID ?? "error-message-card"}
        compactPadding
        message={displayText}
        hasDescription={hasExplanation}
        description={() => <ProviderErrorExplanation error={props.message} summary={displayText()} />}
        details={() => (resolved().showRawToggle ? props.message : undefined)}
      />
    </If>
  );
}
