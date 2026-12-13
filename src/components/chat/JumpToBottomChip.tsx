/**
 * JumpToBottomChip — bottom-centered floating pill ("↓ Back to bottom") shown when scrolling
 * downward while away from the bottom and no unread messages are pending (mutually exclusive
 * with NewMessageIndicator).
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/JumpToBottomChip.tsx
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { compositeHexOver, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";

export interface JumpToBottomChipProps {
  visible: boolean;
  onPress: () => void;
  bottomOffset?: number;
}

export function JumpToBottomChip(props: JumpToBottomChipProps) {
  const tokens = () => activeTheme().tokens;
  const baseBg = () => themeColor("content-area", tokens().surface);
  const hoverBg = () =>
    compositeHexOver(baseBg(), themeColor("cmd-palette-item-hover", tokens().surfaceHover));

  return (
    <If when={props.visible}>
      <View
        style={{
          pointerEvents: "box-none",
          position: "absolute",
          left: 0,
          right: 0,
          bottom: props.bottomOffset ?? SPACE["3"],
          alignItems: "center",
          zIndex: 40,
        }}
      >
        <Button
          testID="solo-jump-to-bottom-chip"
          accessibilityLabel={tr("solo.jumpToBottom")}
          onPress={props.onPress}
          hoverStyle={{ backgroundColor: hoverBg() }}
          activeStyle={{ opacity: 0.9 }}
          focusVisibleStyle={{ borderColor: themeColor("ring", tokens().accentBg) }}
          style={{
            height: SPACE["8"],
            paddingHorizontal: SPACE["3"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("msg-tool-card-border", tokens().borderSubtle),
            backgroundColor: baseBg(),
            boxShadow: themeShadow("menu"),
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
          }}
        >
          <Icon
            name="arrow-down"
            size={14}
            color={themeColor("msg-tool-text", tokens().textSecondary)}
          />
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.medium,
              color: themeColor("msg-tool-text", tokens().textSecondary),
            }}
          >
            {tr("solo.jumpToBottom")}
          </Text>
        </Button>
      </View>
    </If>
  );
}
