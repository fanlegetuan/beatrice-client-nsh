/**
 * GoalIndicator — Active session /goal status chip above the composer + EditGoalDialog modal.
 *
 * Ported from upstream `components/new-chat/GoalIndicator.tsx`:
 *   - Renders nothing when session has no goal.
 *   - Compact `RADIUS.lg` chip (`surface-chip`, `border-default` or `error-border` on attention states)
 *     showing Target icon (13px), status label (separating capacity backoff vs usage limit),
 *     conditional reset/retry time, truncated objective, turn counter (`N turns` / `N / M turns`),
 *     1s live elapsed timer (only while `active`), Edit (`SquarePen`), Pause (`Pause`), Resume (`Play`
 *     in `accent-cta-bg`), and Clear (`Trash2`).
 *   - When `status === "blocked"`, mounts `<ErrorNotice>` underneath with classified/redacted reason,
 *     next-step guidance, and expandable failed-turn raw details.
 *   - `EditGoalDialog` shares exact visual grammar with `NewGoalDialog` + `<GoalAdvancedLimits />`.
 */
import { effect, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { currentLocale, tr, trVars } from "../../i18n";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SoloGoalInfo } from "../../transport/types";
import { ErrorNotice } from "../chat/ErrorNotice";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { GoalAdvancedLimits } from "./GoalAdvancedLimits";
import { ListComposerTextarea } from "./ListComposerTextarea";
import {
  canResumeGoalStatus,
  formatGoalElapsed,
  formatGoalResetTime,
  isGoalAttentionStatus,
  isGoalCapacityBackoff,
  limitsOfGoal,
  normalizeGoalStatus,
  resolveGoalBlockedDisplay,
  type GoalLimitValues,
} from "./goalPlanModel";

export interface GoalIndicatorProps {
  sessionId: () => string;
  goal: () => SoloGoalInfo | null | undefined;
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
  onClear: () => void;
}

export function GoalIndicator(props: GoalIndicatorProps) {
  const tokens = () => activeTheme().tokens;
  const nowMs = signal(Date.now());

  // Live 1s elapsed timer strictly while status === "active" (upstream GoalIndicator.tsx:212-218).
  effect(() => {
    const g = props.goal();
    if (!g || normalizeGoalStatus(g.status) !== "active") return;
    nowMs.set(Date.now());
    const id = setInterval(() => {
      nowMs.set(Date.now());
    }, 1000);
    return () => clearInterval(id);
  });

  return (
    <If when={Boolean(props.sessionId() && props.goal())}>
      {() => {
        const g = () => props.goal()!;
        const status = () => normalizeGoalStatus(g().status);
        const isActive = () => status() === "active";
        const attention = () => isGoalAttentionStatus(status());
        const isCapacityBackoff = () => isGoalCapacityBackoff(status(), g().lastReason);
        const statusLabel = () =>
          isCapacityBackoff()
            ? tr("goal.status.capacityLimited")
            : tr(`goal.status.${status()}`);
        const resetTimeText = () => formatGoalResetTime(g().usageResetAt, nowMs());
        const turnsText = () => {
          const used = g().turnsUsed ?? 0;
          const maxTurns = g().maxTurns;
          return maxTurns == null
            ? trVars("goal.turns", { used })
            : trVars("goal.turnsWithMax", { used, max: maxTurns });
        };
        const elapsedText = () => {
          const startedAt = g().startedAt ?? g().updatedAt;
          const elapsedMs = Math.max(0, nowMs() - startedAt);
          return formatGoalElapsed(elapsedMs, currentLocale());
        };
        const blocked = () => resolveGoalBlockedDisplay(g().lastReason);
        const blockedMessage = () => {
          const b = blocked();
          if (b.kind === "unknown") return tr("goal.blockedReasonUnknown");
          if (b.kind === "loop") return tr("goal.toolUseLoopDetected");
          if (b.kind === "capacity") return tr("goal.status.capacityLimited");
          if (b.kind === "failedTurn") return tr("goal.blockedTurnFailed");
          return b.customText ?? tr("goal.blockedReasonUnknown");
        };

        return (
          <View
            testID="solo-goal-banner"
            style={{ width: "100%", maxWidth: 880, alignSelf: "center", gap: SPACE["1.5"] }}
          >
            <View
              style={{
                width: "100%",
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["2"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: attention()
                  ? themeColor("error-border", tokens().destructive)
                  : themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
              }}
            >
              <Icon
                name="target"
                size={13}
                color={
                  attention()
                    ? themeColor("error-fg", tokens().destructive)
                    : themeColor("text-secondary", tokens().textSecondary)
                }
              />

              <Text
                testID="solo-goal-status-label"
                style={{
                  flexShrink: 0,
                  fontSize: FONT.xs,
                  fontWeight: WEIGHT.medium,
                  color: attention()
                    ? themeColor("error-fg", tokens().destructive)
                    : themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {statusLabel()}
              </Text>

              <If when={status() === "usageLimited" && Boolean(resetTimeText())}>
                <Text
                  testID="solo-goal-reset-time"
                  style={{
                    flexShrink: 0,
                    fontSize: FONT.xs,
                    color: themeColor("error-fg", tokens().destructive),
                  }}
                >
                  {trVars(
                    isCapacityBackoff() ? "goal.capacityRetryAt" : "goal.usageLimitedUntil",
                    { time: resetTimeText() },
                  )}
                </Text>
              </If>

              <Text
                testID="solo-goal-objective-text"
                tooltip={beatriceTooltip(g().objective)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.xs,
                  color: themeColor("text-primary", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {g().objective}
              </Text>

              <Text
                testID="solo-goal-turns"
                style={{
                  flexShrink: 0,
                  fontSize: FONT.xs,
                  color: themeColor("text-tertiary", tokens().textTertiary),
                }}
              >
                {turnsText()}
              </Text>

              <If when={isActive()}>
                <Text
                  testID="solo-goal-elapsed"
                  tooltip={beatriceTooltip(tr("goal.elapsedTooltip"))}
                  style={{
                    flexShrink: 0,
                    fontSize: FONT.xs,
                    color: themeColor("text-tertiary", tokens().textTertiary),
                  }}
                >
                  {elapsedText()}
                </Text>
              </If>

              <Button
                testID="solo-goal-edit-btn"
                accessibilityLabel={tr("goal.editGoal.trigger")}
                tooltip={beatriceTooltip(tr("goal.editGoal.trigger"))}
                onPress={props.onEdit}
                hoverStyle={{
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceHover),
                }}
                style={{
                  width: SPACE["4"],
                  height: SPACE["4"],
                  borderRadius: RADIUS.sm,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon
                  name="square-pen"
                  size={12}
                  color={
                    attention()
                      ? themeColor("error-fg", tokens().destructive)
                      : themeColor("text-tertiary", tokens().textTertiary)
                  }
                />
              </Button>

              <If when={isActive()}>
                <Button
                  testID="solo-goal-pause-btn"
                  accessibilityLabel={tr("goal.pause")}
                  tooltip={beatriceTooltip(tr("goal.pause"))}
                  onPress={props.onPause}
                  hoverStyle={{
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceHover),
                  }}
                  style={{
                    width: SPACE["4"],
                    height: SPACE["4"],
                    borderRadius: RADIUS.sm,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon
                    name="pause"
                    size={12}
                    color={themeColor("text-tertiary", tokens().textTertiary)}
                  />
                </Button>
              </If>

              <If when={canResumeGoalStatus(status())}>
                <Button
                  testID="solo-goal-resume-btn"
                  accessibilityLabel={tr("goal.resume")}
                  tooltip={beatriceTooltip(tr("goal.resume"))}
                  onPress={props.onResume}
                  hoverStyle={{ opacity: 0.8 }}
                  style={{
                    width: SPACE["4"],
                    height: SPACE["4"],
                    borderRadius: RADIUS.sm,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon
                    name="play"
                    size={12}
                    color={themeColor("accent-cta-bg", tokens().accentBg)}
                  />
                </Button>
              </If>

              <Button
                testID="solo-goal-clear-btn"
                accessibilityLabel={tr("goal.clear")}
                tooltip={beatriceTooltip(tr("goal.clear"))}
                onPress={props.onClear}
                hoverStyle={{
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceHover),
                }}
                style={{
                  width: SPACE["4"],
                  height: SPACE["4"],
                  borderRadius: RADIUS.sm,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon
                  name="trash-2"
                  size={12}
                  color={themeColor("text-tertiary", tokens().textTertiary)}
                />
              </Button>
            </View>

            <If when={status() === "blocked"}>
              <ErrorNotice
                testID="solo-goal-blocked-notice"
                message={blockedMessage()}
                description={trVars("goal.blockedNextStep", { action: tr("goal.resume") })}
                details={blocked().details}
              />
            </If>
          </View>
        );
      }}
    </If>
  );
}

export interface EditGoalDialogProps {
  open: () => boolean;
  goal: () => SoloGoalInfo | null | undefined;
  onOpenChange: (open: boolean) => void;
  onSavingChange?: (saving: boolean) => void;
  onSave: (patch: { objective: string } & GoalLimitValues) => Promise<void> | void;
}

/** Edit-mode modal matching upstream `GoalEditor` inside `GoalIndicator.tsx:56-206`. */
export function EditGoalDialog(props: EditGoalDialogProps) {
  const tokens = () => activeTheme().tokens;
  const objective = signal("");
  const limits = signal<GoalLimitValues>(limitsOfGoal(null));
  const saving = signal(false);
  const error = signal<string | null>(null);
  const imeComposing = signal(false);
  let wasOpen = false;

  effect(() => {
    const isOpen = props.open();
    const g = props.goal();
    if (isOpen && !g) {
      // Prevent stuck modal state locking hasOpenModal() if the session goal is cleared externally.
      saving.set(false);
      error.set(null);
      props.onSavingChange?.(false);
      props.onOpenChange(false);
      wasOpen = false;
      return;
    }
    if (isOpen && !wasOpen && g) {
      objective.set(g.objective);
      limits.set(limitsOfGoal(g));
      error.set(null);
      saving.set(false);
      props.onSavingChange?.(false);
    } else if (!isOpen && wasOpen) {
      error.set(null);
      saving.set(false);
      props.onSavingChange?.(false);
    }
    wasOpen = isOpen;
  });

  const trimmed = () => objective().trim();

  async function handleSave(): Promise<void> {
    if (!trimmed()) {
      error.set(tr("goal.editGoal.invalid"));
      return;
    }
    if (saving()) return;
    saving.set(true);
    props.onSavingChange?.(true);
    error.set(null);
    try {
      await props.onSave({ objective: trimmed(), ...limits() });
      saving.set(false);
      props.onSavingChange?.(false);
      props.onOpenChange(false);
    } catch (err) {
      error.set(err instanceof Error ? err.message : tr("goal.editGoal.failed"));
      saving.set(false);
      props.onSavingChange?.(false);
    }
  }

  return (
    <If when={props.open() && Boolean(props.goal())}>
      <View
        testID="solo-edit-goal-dialog"
        role="alertdialog"
        accessibilityLabel={tr("goal.editGoal.title")}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 80,
          backgroundColor: modalOverlayColor(),
          alignItems: "center",
          justifyContent: "center",
          padding: SPACE["4"],
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 460,
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("confirm-bg", tokens().surfaceElevated),
            boxShadow: themeShadow("menu"),
            padding: SPACE["4"],
            gap: SPACE["4"],
          }}
        >
          <Text
            style={{
              fontSize: FONT["15"],
              fontWeight: WEIGHT.medium,
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {tr("goal.editGoal.title")}
          </Text>

          <View style={{ gap: SPACE["1.5"] }}>
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("goal.editGoal.objectiveLabel")}
            </Text>
            <ListComposerTextarea
              testID="solo-edit-goal-input"
              submitBehavior="submit"
              autoFocus
              value={objective()}
              placeholder={tr("goal.editGoal.objectivePlaceholder")}
              disabled={saving()}
              onChange={({ value }) => objective.set(value)}
              onCompositionChange={({ composing }) => imeComposing.set(composing)}
              onSubmit={() => {
                if (imeComposing()) return;
                void handleSave();
              }}
              style={{
                minHeight: 112,
                width: "100%",
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
                backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
                padding: SPACE["2.5"],
                fontSize: FONT["13"],
                lineHeight: LINE_HEIGHT.sm,
                color: themeColor("settings-input-text", tokens().textPrimary),
                placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                caretColor: themeColor("text-primary", tokens().accentBg),
              }}
            />
          </View>

          <GoalAdvancedLimits
            testIDPrefix="edit-goal-limits"
            value={limits}
            onChange={(next) => limits.set(next)}
          />

          <If when={Boolean(error())}>
            <Text
              testID="solo-edit-goal-error"
              style={{
                fontSize: FONT.xs,
                color: themeColor("error-fg", tokens().destructive),
              }}
            >
              {error()}
            </Text>
          </If>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
            <Button
              testID="solo-edit-goal-cancel-btn"
              disabled={saving()}
              onPress={() => {
                if (!saving()) props.onOpenChange(false);
              }}
              hoverStyle={{
                backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
              }}
              style={{
                height: SPACE["8"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                paddingHorizontal: SPACE["3"],
                alignItems: "center",
                justifyContent: "center",
                opacity: saving() ? 0.5 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("goal.editGoal.cancel")}
              </Text>
            </Button>

            <Button
              testID="solo-edit-goal-save-btn"
              disabled={saving() || !trimmed()}
              onPress={() => {
                void handleSave();
              }}
              hoverStyle={saving() || !trimmed() ? undefined : { opacity: 0.85 }}
              activeStyle={saving() || !trimmed() ? undefined : { opacity: 0.75 }}
              style={{
                height: SPACE["8"],
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                paddingHorizontal: SPACE["4"],
                alignItems: "center",
                justifyContent: "center",
                opacity: saving() || !trimmed() ? 0.45 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                }}
              >
                {saving() ? tr("goal.editGoal.saving") : tr("goal.editGoal.save")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
