/**
 * PlanActionCard — Approve + inline Feedback action card under PlanViewerCard.
 *
 * Ported from upstream `components/new-chat/PlanActionCard.tsx`:
 *   - Shared card frame (`maxWidth: 914`, `RADIUS.xl`, `plan-card-border`, `plan-card-bg`).
 *   - Approve Row (`px-[16px] py-[14px]`, `gap-[10px]`, `plan-action-row-divider`, hover
 *     `plan-action-row-hover-bg`): 20×20 brand-orange circle (`plan-action-approve-icon-bg`) with
 *     white check (`plan-action-approve-icon-fg`) + 14px label (`plan-action-approve-text`) +
 *     16px `CornerDownLeft` hint (`plan-action-approve-enter`, hidden while feedback editor is active).
 *   - Feedback Row: collapsed pencil row (`plan-action-fb-icon` / `plan-action-fb-placeholder`)
 *     expands into an inline bordered composer (`p-3`, `chat-input-bg`, `plan-card-border`,
 *     focus-within `chat-input-border-focus`) with multiline `<Input>` (`minHeight: 44`, IME-safe
 *     Enter submit, Esc collapses & clears, blur collapses only when empty) + `<SendButton>`.
 *   - Double-submit freeze (`submitted` resets when `requestId` changes) prevents duplicate IPC calls.
 */
import { effect, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { ListComposerTextarea } from "./ListComposerTextarea";
import { SendButton } from "./SendButton";

export interface PlanActionCardProps {
  requestId: () => string;
  feedbackDraft?: () => string;
  onFeedbackDraftChange?: (next: string) => void;
  onRespond: (requestId: string, approved: boolean, feedback?: string) => void;
  editing?: () => boolean;
  onEditingChange?: (editing: boolean) => void;
}

export function PlanActionCard(props: PlanActionCardProps) {
  const tokens = () => activeTheme().tokens;
  const localFeedback = signal("");
  const isEditing = signal(false);
  const submitted = signal(false);
  const imeComposing = signal(false);
  let lastRequestId = "";

  // Reset local submission/edit state whenever a new plan review request arrives.
  effect(() => {
    const rid = props.requestId();
    if (rid !== lastRequestId) {
      lastRequestId = rid;
      submitted.set(false);
      isEditing.set(false);
      localFeedback.set(props.feedbackDraft?.() ?? "");
      props.onEditingChange?.(false);
    }
  });

  // Sync external Escape cancellation (from global keymap) into local editing state.
  effect(() => {
    if (props.editing && props.editing() !== isEditing()) {
      isEditing.set(props.editing());
    }
  });

  const feedback = () =>
    props.feedbackDraft ? props.feedbackDraft() : localFeedback();

  function setFeedback(next: string): void {
    localFeedback.set(next);
    props.onFeedbackDraftChange?.(next);
  }

  function setEditing(next: boolean): void {
    if (isEditing() === next) return;
    isEditing.set(next);
    props.onEditingChange?.(next);
  }

  const hasFeedbackText = () => feedback().trim().length > 0;

  function handleApprove(): void {
    if (submitted()) return;
    submitted.set(true);
    props.onRespond(props.requestId(), true);
  }

  function handleSubmitFeedback(): void {
    if (submitted()) return;
    const trimmed = feedback().trim();
    if (!trimmed) return;
    submitted.set(true);
    setEditing(false);
    props.onRespond(props.requestId(), false, trimmed);
  }

  return (
    <View
      testID="solo-plan-action-card"
      style={{
        width: "100%",
        maxWidth: 914,
        alignSelf: "center",
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("plan-card-border", tokens().borderDefault),
        backgroundColor: themeColor("plan-card-bg", tokens().surfaceCard),
        overflow: "hidden",
      }}
    >
      {/* Approve Row */}
      <Button
        testID="solo-plan-approve-btn"
        disabled={submitted()}
        onPress={handleApprove}
        hoverStyle={
          submitted()
            ? undefined
            : {
                backgroundColor: themeColor("plan-action-row-hover-bg", tokens().surfaceHover),
              }
        }
        style={{
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2.5"],
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["3.5"],
          borderBottomWidth: 1,
          borderBottomColor: themeColor("plan-action-row-divider", tokens().borderSubtle),
          backgroundColor: "transparent",
          opacity: submitted() ? 0.6 : 1,
        }}
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: RADIUS.full,
            backgroundColor: themeColor("plan-action-approve-icon-bg", tokens().accentBg),
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon
            name="check"
            size={12}
            strokeWidth={2.8}
            color={themeColor("plan-action-approve-icon-fg", tokens().accentFg)}
          />
        </View>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.sm,
            fontWeight: WEIGHT.normal,
            color: themeColor("plan-action-approve-text", tokens().textPrimary),
          }}
        >
          {tr("newChat.planReview.approve")}
        </Text>
        {/* Hide ⏎ affordance while feedback editor owns Enter (upstream issue #475). */}
        <If when={!isEditing()}>
          <View testID="solo-plan-approve-enter-hint" style={{ flexShrink: 0 }}>
            <Icon
              name="corner-down-left"
              size={16}
              color={themeColor("plan-action-approve-enter", tokens().textTertiary)}
            />
          </View>
        </If>
      </Button>

      {/* Feedback Row */}
      <If
        when={isEditing()}
        else={
          <Button
            testID="solo-plan-feedback-toggle"
            disabled={submitted()}
            onPress={() => {
              if (!submitted()) setEditing(true);
            }}
            hoverStyle={
              submitted()
                ? undefined
                : {
                    backgroundColor: themeColor(
                      "plan-action-row-hover-bg",
                      tokens().surfaceHover,
                    ),
                  }
            }
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2.5"],
              paddingHorizontal: SPACE["4"],
              paddingVertical: SPACE["3.5"],
              backgroundColor: "transparent",
              opacity: submitted() ? 0.6 : 1,
            }}
          >
            <Icon
              name="pencil"
              size={16}
              color={themeColor("plan-action-fb-icon", tokens().textSecondary)}
            />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: WEIGHT.normal,
                color: themeColor("plan-action-fb-placeholder", tokens().textTertiary),
              }}
            >
              {tr("newChat.planReview.feedbackPlaceholder")}
            </Text>
          </Button>
        }
      >
        <View style={{ padding: SPACE["3"] }}>
          <View
            testID="interaction-answer-composer"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setEditing(false);
                setFeedback("");
              }
            }}
            focusWithinStyle={{
              borderColor: themeColor("chat-input-border-focus", tokens().accentBg),
            }}
            style={{
              width: "100%",
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("plan-card-border", tokens().borderDefault),
              backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
              padding: SPACE["3"],
              gap: SPACE["2"],
            }}
          >
            <ListComposerTextarea
              testID="solo-plan-feedback-input"
              submitBehavior="submit"
              autoFocus
              disabled={submitted()}
              value={feedback()}
              placeholder={tr("newChat.planReview.feedbackPlaceholder")}
              onChange={({ value }) => setFeedback(value)}
              onCompositionChange={({ composing }) => imeComposing.set(composing)}
              onSubmit={() => {
                if (imeComposing()) return;
                handleSubmitFeedback();
              }}
              onBlur={() => {
                // Keep editor open when user already typed draft text (upstream PlanActionCard.tsx:210-212).
                if (!feedback()) setEditing(false);
              }}
              style={{
                minHeight: 44,
                width: "100%",
                fontSize: FONT.sm,
                lineHeight: 22,
                color: themeColor("plan-action-fb-text", tokens().textPrimary),
                placeholderColor: themeColor("plan-action-fb-placeholder", tokens().textTertiary),
                caretColor: themeColor("plan-action-fb-text", tokens().accentBg),
                opacity: submitted() ? 0.6 : 1,
              }}
            />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
              <SendButton
                testID="solo-plan-feedback-send"
                disabled={submitted() || !hasFeedbackText()}
                ariaLabel={tr("newChat.planReview.submitFeedbackAria")}
                onPress={handleSubmitFeedback}
              />
            </View>
          </View>
        </View>
      </If>
    </View>
  );
}
