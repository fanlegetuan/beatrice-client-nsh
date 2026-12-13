/**
 * PlanModeIndicator — Centered active Plan Mode banner chip mounted above the Composer.
 *
 * Ported from upstream `components/new-chat/PlanModeIndicator.tsx`:
 *   - Centered `RADIUS.lg` (`8px`), `px-2.5 py-1.5`, `gap-2`, `surface-chip` bg + `border-default`.
 *   - `13px` `ClipboardList` (`text-secondary`), `12px medium` title (`text-secondary`),
 *     single-line truncated `12px` hint (`text-tertiary`), and `16x16` `X` exit button
 *     (`12px` icon, hover `surface-elevated`, hidden when `disabled`).
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";

export interface PlanModeIndicatorProps {
  onExit: () => void;
  disabled?: boolean;
  testID?: string;
}

export function PlanModeIndicator(props: PlanModeIndicatorProps) {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID={props.testID ?? "plan-mode-indicator"}
      style={{
        alignSelf: "center",
        maxWidth: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["2"],
        borderRadius: RADIUS.lg,
        paddingHorizontal: SPACE["2.5"],
        paddingVertical: SPACE["1.5"],
        backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
      }}
    >
      <Icon
        name="clipboard-list"
        size={13}
        color={themeColor("text-secondary", tokens().textSecondary)}
      />
      <Text
        style={{
          fontSize: FONT.xs,
          fontWeight: WEIGHT.medium,
          color: themeColor("text-secondary", tokens().textSecondary),
          flexShrink: 0,
        }}
      >
        {tr("planMode.indicator.title")}
      </Text>
      <Text
        style={{
          fontSize: FONT.xs,
          color: themeColor("text-tertiary", tokens().textTertiary),
          flexShrink: 1,
          minWidth: 0,
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {tr("planMode.indicator.hint")}
      </Text>
      <If when={!props.disabled}>
        <Button
          testID="plan-mode-exit-btn"
          accessibilityLabel={tr("planMode.exit")}
          tooltip={beatriceTooltip(tr("planMode.exit"), undefined, "top")}
          onPress={props.onExit}
          hoverStyle={{
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          }}
          style={{
            width: SPACE["4"],
            height: SPACE["4"],
            flexShrink: 0,
            borderRadius: RADIUS.sm,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "transparent",
          }}
        >
          <Icon name="x" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
        </Button>
      </If>
    </View>
  );
}
