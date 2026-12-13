/**
 * FastModeToggle — Reusable lightning + "Fast" + 28x16 pill toggle shared by Composer & Automations.
 *
 * Ported from upstream `components/new-chat/FastModeToggle.tsx`:
 *   - `h-7` (28px), `RADIUS.full`, `px-2`, `gap-1.5`, transparent idle + hover `model-trigger-hover`.
 *   - Optional `14px` `Zap` icon + `13px` "Fast" label colored with `accentColorKey`
 *     (default `status-bar-accent`) when enabled or `fast-toggle-off` when disabled.
 *   - `28x16` track (`accentColorKey` when on, `fast-toggle-track` when off) with `12x12`
 *     circular thumb (`2px` inset, white via `plan-action-approve-icon-fg` or custom `thumbColorKey`).
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";

export interface FastModeToggleProps {
  enabled: boolean;
  onToggle: () => void;
  hideIcon?: boolean;
  accentColorKey?: BeatriceColorKey;
  thumbColorKey?: BeatriceColorKey;
  disabled?: boolean;
  testID?: string;
}

const TRACK_W = 28;
const TRACK_H = 16;
const THUMB_SIZE = 12;
const THUMB_INSET = 2;

export function FastModeToggle(props: FastModeToggleProps) {
  const tokens = () => activeTheme().tokens;
  const accentColor = () =>
    themeColor(props.accentColorKey ?? "status-bar-accent", tokens().accentBg);
  const offColor = () => themeColor("fast-toggle-off", tokens().textSecondary);
  const trackColor = () =>
    props.enabled
      ? accentColor()
      : themeColor("fast-toggle-track", tokens().surfaceChip);
  const thumbColor = () =>
    themeColor(props.thumbColorKey ?? "plan-action-approve-icon-fg", tokens().accentFg);
  const labelColor = () => (props.enabled ? accentColor() : offColor());

  return (
    <Button
      testID={props.testID ?? "fast-mode-toggle"}
      disabled={props.disabled}
      role="switch"
      accessibilityLabel={tr("newChat.fastMode.aria")}
      accessibilityState={{ checked: props.enabled, disabled: Boolean(props.disabled) }}
      onPress={props.onToggle}
      hoverStyle={{
        backgroundColor: themeColor("model-trigger-hover", tokens().surfaceHover),
      }}
      style={{
        height: SPACE["7"],
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["1.5"],
        borderRadius: RADIUS.full,
        paddingHorizontal: SPACE["2"],
        backgroundColor: "transparent",
        opacity: props.disabled ? 0.5 : 1,
      }}
    >
      <If when={!props.hideIcon}>
        <View style={{ marginBottom: 1, flexShrink: 0 }}>
          <Icon name="zap" size={14} color={labelColor()} />
        </View>
      </If>
      <Text
        style={{
          fontSize: FONT["13"],
          fontWeight: WEIGHT.normal,
          lineHeight: 14,
          color: labelColor(),
        }}
      >
        {tr("newChat.fastMode.label")}
      </Text>
      <View
        style={{
          width: TRACK_W,
          height: TRACK_H,
          borderRadius: RADIUS.full,
          backgroundColor: trackColor(),
          padding: THUMB_INSET,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: props.enabled ? "flex-end" : "flex-start",
          flexShrink: 0,
        }}
      >
        <View
          style={{
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            borderRadius: RADIUS.full,
            backgroundColor: thumbColor(),
          }}
        />
      </View>
    </Button>
  );
}
