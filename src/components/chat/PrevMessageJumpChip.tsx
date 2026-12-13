/**
 * PrevMessageJumpChip — 28×28 circular icon button placed inside TopRightChipStack
 * to jump back to the previous user prompt scrolled above the viewport.
 *
 * Suppressed automatically when MessageNavRail is covering navigation (deduplication).
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/PrevMessageJumpChip.tsx
 */
import { Button } from "nsh/base";
import { trVars } from "../../i18n";
import { compositeHexOver, themeShadow } from "../../theme/elevation";
import { RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";

export interface PrevMessageJumpChipProps {
  /** Single-line preview of the target prompt (processed via `firstNonEmptyLine`). */
  preview: string;
  onPress: () => void;
}

export function PrevMessageJumpChip(props: PrevMessageJumpChipProps) {
  const tokens = () => activeTheme().tokens;
  const ariaLabel = () => trVars("chat.prevMessageJump", { preview: props.preview });
  const baseBg = () => themeColor("popover", tokens().surfaceElevated);
  const hoverBg = () =>
    compositeHexOver(baseBg(), themeColor("cmd-palette-item-hover", tokens().surfaceHover));

  return (
    <Button
      testID="solo-prev-msg-jump-chip"
      accessibilityLabel={ariaLabel()}
      tooltip={props.preview ? beatriceTooltip(props.preview) : undefined}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: hoverBg() }}
      activeStyle={{ opacity: 0.9 }}
      focusVisibleStyle={{ borderColor: themeColor("ring", tokens().accentBg) }}
      style={{
        width: SPACE["7"],
        height: SPACE["7"],
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: themeColor("border", tokens().borderDefault),
        backgroundColor: baseBg(),
        boxShadow: themeShadow("chipRaised"),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name="arrow-up"
        size={15}
        color={themeColor("popover-foreground", tokens().textPrimary)}
      />
    </Button>
  );
}
