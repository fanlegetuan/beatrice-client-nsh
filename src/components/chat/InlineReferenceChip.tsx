/**
 * InlineReferenceChip — shared 12px theme-aware pill shell for atomic references
 * in composer drafts and sent messages (QuoteChip, file/session/project chips).
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/InlineReferenceChip.tsx
 *   - Geometry: `inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border
 *     px-2 py-0.5 text-12 font-normal leading-5 bg-[var(--surface-chip)] text-[var(--text-primary)]`
 *   - Border: `selected ? var(--focus-ring) : var(--border-default)`
 *   - Interactive chips add underline + hover `var(--surface-hover)` (composited opaque).
 */
import { Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { compositeHexOver } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";

export interface InlineReferenceChipProps {
  testID?: string;
  label: string;
  icon?: JSX.Element;
  /** Plain tooltip string (rendered via `beatriceTooltip`) or custom `<Tooltip>` element. */
  tooltip?: string | JSX.Element;
  selected?: boolean;
  maxWidth?: number;
  textColor?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
}

export function InlineReferenceChip(props: InlineReferenceChipProps) {
  const tokens = () => activeTheme().tokens;
  const surfaceBg = () => themeColor("background", tokens().surface);
  const chipBg = () =>
    compositeHexOver(surfaceBg(), themeColor("surface-chip", tokens().surfaceElevated));
  const chipFg = () => props.textColor ?? themeColor("text-primary", tokens().textPrimary);
  const borderColor = () =>
    props.selected
      ? themeColor("focus-ring", tokens().accentBg)
      : themeColor("border-default", tokens().borderDefault);
  const hoverBg = () =>
    compositeHexOver(chipBg(), themeColor("surface-hover", tokens().surfaceHover));

  const tooltipNode = (): JSX.Element | undefined => {
    if (props.tooltip === undefined) {
      return beatriceTooltip(props.label, undefined, "top");
    }
    if (typeof props.tooltip === "string") {
      return beatriceTooltip(props.tooltip, undefined, "top");
    }
    return props.tooltip;
  };

  const sharedStyle = () => ({
    flexDirection: "row" as const,
    alignItems: "center" as const,
    minWidth: 0,
    maxWidth: props.maxWidth ?? ("100%" as const),
    gap: SPACE["1.5"],
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: borderColor(),
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["0.5"],
    backgroundColor: chipBg(),
  });

  const renderContent = (interactive: boolean) => (
    <>
      <If when={props.icon ?? null}>
        {(iconEl) => (
          <View
            style={{
              width: SPACE["3.5"],
              height: SPACE["3.5"],
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {iconEl()}
          </View>
        )}
      </If>
      <Text
        style={{
          minWidth: 0,
          flexShrink: 1,
          fontSize: FONT.xs,
          fontWeight: WEIGHT.normal,
          lineHeight: 20,
          color: chipFg(),
          numberOfLines: 1,
          textOverflow: "ellipsis",
          ...(interactive ? { textDecorationLine: "underline" as const } : {}),
        }}
      >
        {props.label}
      </Text>
    </>
  );

  return (
    <If
      when={Boolean(props.onPress)}
      else={
        <View
          testID={props.testID}
          accessibilityLabel={props.accessibilityLabel ?? props.label}
          tooltip={tooltipNode()}
          style={sharedStyle()}
        >
          {renderContent(false)}
        </View>
      }
    >
      <Button
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        tooltip={tooltipNode()}
        onPress={() => props.onPress?.()}
        hoverStyle={{ backgroundColor: hoverBg() }}
        activeStyle={{ opacity: 0.9 }}
        focusVisibleStyle={{ borderColor: themeColor("focus-ring", tokens().accentBg) }}
        style={sharedStyle()}
      >
        {renderContent(true)}
      </Button>
    </If>
  );
}
