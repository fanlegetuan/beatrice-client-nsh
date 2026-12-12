import type { JSX, StyleProp, ViewStyle } from "nsh";
import { Popover, type Align, type OpenChangeReason, type Placement } from "nsh/base";
import { activeTheme } from "../../theme/themeStore";
import { themeShadow } from "../../theme/elevation";

export interface AppPopoverProps {
  testID?: string;
  open?: boolean | null;
  defaultOpen?: boolean;
  placement?: Placement;
  align?: Align;
  offset?: number;
  trigger: JSX.Element;
  children?: JSX.Element;
  popupStyle?: StyleProp<ViewStyle>;
  onOpenChange?: (event: { open: boolean; reason: OpenChangeReason }) => void;
}

/** Beatrice-themed Popover wrapper over `nsh/base` Popover using synced surface tokens. */
export function AppPopover(props: AppPopoverProps) {
  const tokens = () => activeTheme().tokens;
  return (
    <Popover
      testID={props.testID}
      open={props.open}
      defaultOpen={props.defaultOpen}
      placement={props.placement ?? "bottom"}
      align={props.align ?? "end"}
      offset={props.offset ?? 6}
      trigger={props.trigger}
      onOpenChange={props.onOpenChange}
      popupStyle={{
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tokens().borderDefault,
        backgroundColor: tokens().surfaceElevated,
        boxShadow: themeShadow("menu"),
        ...(typeof props.popupStyle === "object" && props.popupStyle && !Array.isArray(props.popupStyle)
          ? (props.popupStyle as Record<string, unknown>)
          : {}),
      }}
    >
      {props.children}
    </Popover>
  );
}
