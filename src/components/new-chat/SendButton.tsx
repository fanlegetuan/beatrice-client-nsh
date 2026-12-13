/**
 * SendButton — Circular Send / Stop / Save / Steer / Queue composer action button.
 *
 * Ported from upstream `components/new-chat/SendButton.tsx`:
 *   - Default `28x28` circle (`create-agent` variant `30x30`), `send-btn-bg` / `send-btn-hover-bg` /
 *     `send-btn-pressed-bg` / `send-btn-icon`.
 *   - Idle `action="send"`: upstream paper-plane SVG (`CreateAgentSendIcon`, `14x14`).
 *   - Queue edit `action="save"`: `16px` `Check`.
 *   - Running-turn delivery preview `alternateGlyph="steer" | "queue"`: `16px` `ArrowUp` or `Clock`.
 *   - Streaming `isStreaming`: `10x10` square (`1.5px` radius, `send-btn-icon`).
 *   - Press-owner action guard: remembers action at press-down so a turn starting/ending mid-click
 *     never triggers the wrong action.
 */
import { Image, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  resolveSendButtonState,
  shouldFireSendButtonPress,
  type SendButtonAction,
  type SendButtonAlternateGlyph,
  type SendButtonEffectiveAction,
} from "./composerControlsModel";

export interface SendButtonProps {
  disabled: boolean;
  onPress: () => void;
  isStreaming?: boolean;
  highlighted?: boolean;
  ariaLabel?: string;
  tooltipText?: string;
  /** Suppresses native hover tooltip when an interactive delivery popover (SendDeliveryTip) owns hover. */
  suppressTooltip?: boolean;
  action?: SendButtonAction;
  alternateGlyph?: SendButtonAlternateGlyph;
  visualVariant?: "default" | "create-agent";
  testID?: string;
}

const SEND_PLANE_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">` +
  `<path d="M2.6 3.35a1 1 0 0 1 1.08-.13l17.2 8a.88.88 0 0 1 0 1.56l-17.2 8A1 1 0 0 1 2.3 19.6l2.04-6.44L13 12 4.34 10.84 2.3 4.4a1 1 0 0 1 .3-1.05Z"/>` +
  `</svg>`;

function sendPlaneDataUri(color: string): string {
  const tinted = SEND_PLANE_SVG.replace(/currentColor/g, color);
  return `data:image/svg+xml;utf8,${encodeURIComponent(tinted)}`;
}

export function SendButton(props: SendButtonProps) {
  const tokens = () => activeTheme().tokens;
  let pressedAction: SendButtonEffectiveAction | null = null;
  let pressSeq = 0;

  const state = () =>
    resolveSendButtonState({
      disabled: props.disabled,
      isStreaming: props.isStreaming,
      highlighted: props.highlighted,
      action: props.action,
      alternateGlyph: props.alternateGlyph,
      visualVariant: props.visualVariant,
    });

  const label = () => {
    if (props.ariaLabel) return props.ariaLabel;
    const g = state().glyph;
    if (g === "stop") return tr("newChat.sendButton.stop");
    if (g === "save") return tr("newChat.sendButton.save");
    if (g === "steer") return tr("newChat.sendButton.steer");
    if (g === "queue") return tr("newChat.sendButton.queue");
    return tr("newChat.sendButton.send");
  };

  const iconColor = () => themeColor("send-btn-icon", tokens().accentFg);

  return (
    <Button
      testID={props.testID ?? (props.isStreaming ? "solo-stop-btn" : "solo-send-btn")}
      disabled={props.disabled && !props.isStreaming}
      accessibilityLabel={label()}
      tooltip={props.suppressTooltip ? undefined : beatriceTooltip(props.tooltipText ?? label(), undefined, "top")}
      onPressDown={() => {
        pressSeq += 1;
        pressedAction = state().currentAction;
      }}
      onPressUp={() => {
        // Clear stale press-owner state when pointer is released outside (drag-cancel);
        // microtask defers past synchronous onPress when release lands inside the button.
        const seq = pressSeq;
        queueMicrotask(() => {
          if (pressSeq === seq) {
            pressedAction = null;
          }
        });
      }}
      onPress={() => {
        const initial = pressedAction;
        pressedAction = null;
        if (shouldFireSendButtonPress(initial, state().currentAction)) {
          props.onPress();
        }
      }}
      hoverStyle={
        props.disabled && !props.isStreaming
          ? undefined
          : { backgroundColor: themeColor("send-btn-hover-bg", tokens().accentHover) }
      }
      activeStyle={
        props.disabled && !props.isStreaming
          ? undefined
          : { backgroundColor: themeColor("send-btn-pressed-bg", tokens().accentHover) }
      }
      style={{
        width: state().sizePx,
        height: state().sizePx,
        flexShrink: 0,
        borderRadius: RADIUS.full,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: themeColor("send-btn-bg", tokens().accentBg),
        opacity: state().dimmed ? 0.4 : state().highlighted ? 0.85 : 1,
      }}
    >
      <If when={state().glyph === "stop"}>
        <View
          testID="send-btn-stop-square"
          style={{
            width: 10,
            height: 10,
            borderRadius: 1.5,
            backgroundColor: iconColor(),
          }}
        />
      </If>
      <If when={state().glyph === "save"}>
        <Icon name="check" size={16} color={iconColor()} />
      </If>
      <If when={state().glyph === "queue"}>
        <Icon name="clock" size={16} color={iconColor()} />
      </If>
      <If when={state().glyph === "steer"}>
        <Icon name="arrow-up" size={16} color={iconColor()} />
      </If>
      <If when={state().glyph === "send"}>
        <Image
          src={sendPlaneDataUri(iconColor())}
          style={{ width: 14, height: 14, objectFit: "contain" }}
        />
      </If>
    </Button>
  );
}
