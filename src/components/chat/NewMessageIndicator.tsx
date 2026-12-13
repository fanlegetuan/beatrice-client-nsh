/**
 * NewMessageIndicator — bottom-centered floating pill ("↓ N new messages") shown when
 * new assistant messages arrive while scrolled away from the bottom.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/NewMessageIndicator.tsx
 *   - Mutually exclusive with JumpToBottomChip (NewMessageIndicator takes priority when unread > 0).
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { trVars } from "../../i18n";
import { compositeHexOver, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";

export interface NewMessageIndicatorProps {
  visible: boolean;
  count: number;
  onPress: () => void;
  /** Offset from bottom of scroll wrapper (default 12px). */
  bottomOffset?: number;
}

export function NewMessageIndicator(props: NewMessageIndicatorProps) {
  const tokens = () => activeTheme().tokens;
  const labelText = () =>
    trVars(
      props.count === 1 ? "chat.newMessageIndicator.labelOne" : "chat.newMessageIndicator.labelOther",
      { count: props.count },
    );
  const ariaLabel = () => trVars("chat.newMessageIndicator.aria", { count: props.count });
  const baseBg = () => themeColor("content-area", tokens().surface);
  const hoverBg = () =>
    compositeHexOver(baseBg(), themeColor("cmd-palette-item-hover", tokens().surfaceHover));

  return (
    <If when={props.visible && props.count > 0}>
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
          testID="solo-new-message-indicator"
          accessibilityLabel={ariaLabel()}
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
            {labelText()}
          </Text>
        </Button>
      </View>
    </If>
  );
}
