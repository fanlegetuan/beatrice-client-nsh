/**
 * UserMessageEditBox — inline edit state for the last user message (Codex/Beatrice parity).
 *
 * Replaces the user text bubble and action bar in place with a borderless multiline editor
 * pre-filled with the message text, an optional rollback hint on the left, and pill
 * [Cancel][Send] buttons on the right.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/UserMessageEditBox.tsx
 *   - Geometry: `w-full rounded-[12px] border-[var(--msg-user-border)] bg-[var(--msg-user-bg)]
 *     px-4 pt-3 pb-2.5`, editor `text-15 font-normal leading-[1.6] max-h-[40vh]`,
 *     buttons `h-7 rounded-full px-3 text-12 font-medium`.
 *   - Keyboard: Enter submits (`submitBehavior="submit"`), Shift+Enter inserts newline,
 *     Escape cancels via `src/app/shortcuts.ts` (blocked while submitting).
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { compositeHexOver } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { ListComposerTextarea } from "../new-chat/ListComposerTextarea";
import { showToast } from "../ui";

export type EditRollbackHint =
  | { kind: "files"; count: number }
  | { kind: "conversation-only" }
  | null;

export interface UserMessageEditSubmission {
  text: string;
  quotesEncoded?: boolean;
  allowFileRestore?: boolean;
}

export interface UserMessageEditBoxProps {
  /** Visible text pre-filled in editor (with private quote markers stripped when `quotesEncoded`). */
  initialText: string;
  /** Original raw text submitted unchanged when user commits without altering visible text. */
  initialSubmitText?: string;
  /** True when the original message used composer quote encoding. */
  quotesEncoded?: boolean;
  /** Reactive draft value owned by parent store (`editingMessageDraft`). */
  value: () => string;
  onChange: (next: string) => void;
  hasAttachments?: boolean;
  rollbackHint?: () => EditRollbackHint;
  onCancel: () => void;
  onCommit: (submission: UserMessageEditSubmission) => Promise<void>;
  onSubmittingChange?: (submitting: boolean) => void;
}

const MIN_EDITOR_HEIGHT = 24;
const MAX_EDITOR_HEIGHT = 280;

export function UserMessageEditBox(props: UserMessageEditBoxProps) {
  const tokens = () => activeTheme().tokens;
  const submitting = signal(false);
  const composing = signal(false);
  const editorHeight = signal(MIN_EDITOR_HEIGHT);
  // Synchronous re-entrancy guard matching upstream `submittingRef` (UserMessageEditBox.tsx:115).
  let submittingGuard = false;

  const userBg = () => themeColor("msg-user-bg", tokens().surfaceCard);
  const userBorder = () => themeColor("msg-user-border", tokens().borderDefault);
  const userText = () => themeColor("msg-user-text", tokens().textPrimary);
  const cancelHoverBg = () =>
    compositeHexOver(userBg(), themeColor("cmd-palette-item-hover", tokens().surfaceHover));

  const canSend = () =>
    (props.value().trim().length > 0 || Boolean(props.hasAttachments)) && !submitting();

  async function commit(): Promise<void> {
    if (!canSend() || submittingGuard) return;
    submittingGuard = true;
    submitting.set(true);
    props.onSubmittingChange?.(true);
    try {
      const current = props.value();
      const visibleTextUnchanged = current === props.initialText;
      const submitText = visibleTextUnchanged ? (props.initialSubmitText ?? current) : current;
      const preserveQuoteMetadata = Boolean(props.quotesEncoded) && visibleTextUnchanged;
      const hint = props.rollbackHint?.() ?? null;
      await props.onCommit({
        text: submitText,
        ...(preserveQuoteMetadata ? { quotesEncoded: true } : {}),
        ...(hint?.kind === "conversation-only" ? { allowFileRestore: false } : {}),
      });
    } catch {
      showToast({ title: tr("chat.userMessage.editFailed"), tone: "error" });
    } finally {
      submittingGuard = false;
      submitting.set(false);
      props.onSubmittingChange?.(false);
    }
  }

  return (
    <View
      testID="user-message-edit-box"
      style={{
        width: "100%",
        minWidth: 0,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: userBorder(),
        backgroundColor: userBg(),
        paddingHorizontal: SPACE["4"],
        paddingTop: SPACE["3"],
        paddingBottom: SPACE["2.5"],
      }}
    >
      <ListComposerTextarea
        testID="solo-edit-msg-input"
        value={props.value()}
        submitBehavior="submit"
        autoFocus
        disabled={submitting()}
        onChange={({ value }) => props.onChange(value)}
        onCompositionChange={({ composing: active }) => composing.set(active)}
        onSubmit={() => {
          if (!composing()) void commit();
        }}
        onContentSizeChange={({ size }) => {
          const next = Math.max(MIN_EDITOR_HEIGHT, Math.min(MAX_EDITOR_HEIGHT, Math.ceil(size.height)));
          if (next !== editorHeight()) editorHeight.set(next);
        }}
        style={{
          width: "100%",
          height: editorHeight(),
          borderWidth: 0,
          backgroundColor: "transparent",
          padding: 0,
          fontSize: FONT["15"],
          lineHeight: 24,
          fontWeight: WEIGHT.normal,
          color: userText(),
          caretColor: themeColor("accent-cta-bg", tokens().accentBg),
          opacity: submitting() ? 0.6 : 1,
        }}
      />

      <View
        style={{
          marginTop: SPACE["2"],
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: SPACE["2"],
        }}
      >
        <If when={(props.rollbackHint?.() ?? null)?.kind === "files"}>
          <Text
            testID="user-edit-rollback-hint"
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {trVars("chat.userMessage.editRollbackHint", {
              count: (props.rollbackHint?.() as { kind: "files"; count: number } | null)?.count ?? 0,
            })}
          </Text>
        </If>
        <If when={(props.rollbackHint?.() ?? null)?.kind === "conversation-only"}>
          <Text
            testID="user-edit-rollback-hint"
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {tr("chat.userMessage.editConversationOnlyHint")}
          </Text>
        </If>

        <Button
          testID="solo-edit-msg-cancel"
          disabled={submitting()}
          onPress={() => {
            if (!submitting()) props.onCancel();
          }}
          hoverStyle={{ backgroundColor: cancelHoverBg() }}
          activeStyle={{ opacity: 0.9 }}
          focusVisibleStyle={{ borderColor: themeColor("focus-ring", tokens().accentBg) }}
          disabledStyle={{ opacity: 0.4 }}
          style={{
            height: SPACE["7"],
            flexShrink: 0,
            borderRadius: RADIUS.full,
            paddingHorizontal: SPACE["3"],
            borderWidth: 1,
            borderColor: userBorder(),
            backgroundColor: "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.medium,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("chat.userMessage.editCancel")}
          </Text>
        </Button>

        <Button
          testID="solo-edit-msg-submit"
          disabled={!canSend()}
          onPress={() => {
            void commit();
          }}
          hoverStyle={{ opacity: 0.9 }}
          activeStyle={{ opacity: 0.85 }}
          focusVisibleStyle={{ borderWidth: 1, borderColor: themeColor("focus-ring", tokens().accentBg) }}
          disabledStyle={{ opacity: 0.4 }}
          style={{
            height: SPACE["7"],
            flexShrink: 0,
            borderRadius: RADIUS.full,
            paddingHorizontal: SPACE["3"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["1.5"],
            backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
          }}
        >
          <If when={submitting()}>
            <Icon
              name="loader"
              size={12}
              color={themeColor("accent-pure-cta-fg", tokens().accentFg)}
            />
          </If>
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.medium,
              color: themeColor("accent-pure-cta-fg", tokens().accentFg),
            }}
          >
            {tr("chat.userMessage.editSend")}
          </Text>
        </Button>
      </View>
    </View>
  );
}
