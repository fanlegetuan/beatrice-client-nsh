/**
 * GoalAdvancedLimits — Collapsible safety limits section shared by NewGoalDialog & EditGoalDialog.
 *
 * Ported from upstream `components/new-chat/GoalAdvancedLimits.tsx`:
 *   - Collapsed by default; toggles via `ChevronRight` / `ChevronDown` (14px) + `Advanced settings`.
 *   - Hint in `11px` `text-tertiary`, followed by 3 rows (`Max turns`, `Token budget`,
 *     `No-progress turns`) each with a `140px × 32px` full-pill `settings-input-*` trigger
 *     and a `140px` `model-dropdown-*` popover (`RADIUS.xl`, `p-1`) preserving historical custom values.
 */
import { signal, Text, View } from "nsh";
import { Button, Popover } from "nsh/base";
import { tr } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import {
  BUDGET_PRESETS,
  formatGoalTokens,
  GOAL_UNLIMITED_VALUE,
  limitOptionsWithCustom,
  MAX_TURNS_PRESETS,
  NO_PROGRESS_PRESETS,
  type GoalLimitValues,
} from "./goalPlanModel";

export interface GoalAdvancedLimitsProps {
  value: () => GoalLimitValues;
  onChange: (next: GoalLimitValues) => void;
  testIDPrefix?: string;
}

function LimitDropdown(props: {
  testID: string;
  value: () => number | null;
  onChange: (next: number | null) => void;
  presets: readonly number[];
  format: (n: number) => string;
  noLimitLabel: () => string;
}) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);

  const items = () => {
    const nums = limitOptionsWithCustom(props.presets, props.value());
    return [
      ...nums.map((n) => ({ value: String(n), label: props.format(n) })),
      { value: GOAL_UNLIMITED_VALUE, label: props.noLimitLabel() },
    ];
  };

  const currentValue = () =>
    props.value() == null ? GOAL_UNLIMITED_VALUE : String(props.value());

  const currentLabel = () => {
    const v = props.value();
    return v == null ? props.noLimitLabel() : props.format(v);
  };

  return (
    <Popover
      open={open()}
      placement="bottom"
      align="end"
      offset={SPACE["1"]}
      margin={SPACE["2"]}
      onOpenChange={({ open: next }) => open.set(next)}
      trigger={
        <Button
          testID={props.testID}
          role="combobox"
          accessibilityLabel={currentLabel()}
          style={{
            height: SPACE["8"],
            width: 140,
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("settings-input-border", tokens().borderDefault),
            backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
            paddingHorizontal: SPACE["3"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["1"],
          }}
        >
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT.xs,
              color: themeColor("settings-input-text", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {currentLabel()}
          </Text>
          <View style={{ opacity: 0.6, flexShrink: 0 }}>
            <Icon
              name="chevron-down"
              size={13}
              color={themeColor("settings-input-text", tokens().textSecondary)}
            />
          </View>
        </Button>
      }
      popupStyle={{
        width: 140,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("model-dropdown-border", tokens().borderDefault),
        backgroundColor: themeColor("model-dropdown-bg", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        padding: SPACE["1"],
      }}
    >
      <View role="listbox" style={{ gap: SPACE["0.5"] }}>
        <Each of={items()} key={(it) => it.value}>
          {(it) => {
            const selected = () => currentValue() === it().value;
            return (
              <Button
                testID={`${props.testID}-opt-${it().value}`}
                role="option"
                onPress={() => {
                  open.set(false);
                  props.onChange(
                    it().value === GOAL_UNLIMITED_VALUE ? null : Number(it().value),
                  );
                }}
                hoverStyle={{
                  backgroundColor: themeColor("model-item-hover", tokens().surfaceHover),
                }}
                style={{
                  width: "100%",
                  borderRadius: RADIUS.lg,
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: SPACE["3"],
                  backgroundColor: "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: selected() ? WEIGHT.medium : WEIGHT.normal,
                    color: themeColor("model-item-text", tokens().textPrimary),
                  }}
                >
                  {it().label}
                </Text>
                <If when={selected()}>
                  <Icon
                    name="check"
                    size={13}
                    color={themeColor("model-item-check", tokens().accentBg)}
                  />
                </If>
              </Button>
            );
          }}
        </Each>
      </View>
    </Popover>
  );
}

export function GoalAdvancedLimits(props: GoalAdvancedLimitsProps) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const prefix = () => props.testIDPrefix ?? "goal-limits";

  return (
    <View testID={`${prefix()}-section`} style={{ gap: SPACE["3"] }}>
      <Button
        testID={`${prefix()}-toggle`}
        onPress={() => open.set(!open())}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
          alignSelf: "flex-start",
          backgroundColor: "transparent",
        }}
      >
        <Icon
          name={open() ? "chevron-down" : "chevron-right"}
          size={14}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
        <Text
          style={{
            fontSize: FONT.xs,
            color: themeColor("text-secondary", tokens().textSecondary),
          }}
        >
          {tr("goal.editGoal.advanced")}
        </Text>
      </Button>

      <If when={open()}>
        <View testID={`${prefix()}-body`} style={{ gap: SPACE["3"] }}>
          <Text
            style={{
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {tr("goal.editGoal.advancedHint")}
          </Text>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("goal.editGoal.maxTurns")}
            </Text>
            <LimitDropdown
              testID={`${prefix()}-max-turns`}
              value={() => props.value().maxTurns}
              onChange={(v) => props.onChange({ ...props.value(), maxTurns: v })}
              presets={MAX_TURNS_PRESETS}
              format={(n) => String(n)}
              noLimitLabel={() => tr("goal.editGoal.noLimit")}
            />
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("goal.editGoal.budgetTokens")}
            </Text>
            <LimitDropdown
              testID={`${prefix()}-budget-tokens`}
              value={() => props.value().budgetTokens}
              onChange={(v) => props.onChange({ ...props.value(), budgetTokens: v })}
              presets={BUDGET_PRESETS}
              format={formatGoalTokens}
              noLimitLabel={() => tr("goal.editGoal.noLimit")}
            />
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("goal.editGoal.noProgressLimit")}
            </Text>
            <LimitDropdown
              testID={`${prefix()}-no-progress`}
              value={() => props.value().noProgressLimit}
              onChange={(v) => props.onChange({ ...props.value(), noProgressLimit: v })}
              presets={NO_PROGRESS_PRESETS}
              format={(n) => String(n)}
              noLimitLabel={() => tr("goal.editGoal.noLimit")}
            />
          </View>
        </View>
      </If>
    </View>
  );
}
