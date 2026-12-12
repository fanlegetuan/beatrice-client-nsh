import { Text, View, type JSX } from "nsh";
import { Menu, MenuItem, MenuSeparator, type Align, type OpenChangeReason, type Placement } from "nsh/base";
import { activeTheme } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { themeShadow } from "../../theme/elevation";

export interface AppMenuProps {
  testID?: string;
  open?: boolean | null;
  placement?: Placement;
  align?: Align;
  offset?: number;
  trigger: JSX.Element;
  children?: JSX.Element;
  onOpenChange?: (event: { open: boolean; reason: OpenChangeReason }) => void;
}

/** Beatrice-themed dropdown Menu over `nsh/base` Menu. */
export function AppMenu(props: AppMenuProps) {
  const tokens = () => activeTheme().tokens;
  return (
    <Menu
      testID={props.testID}
      open={props.open}
      placement={props.placement ?? "bottom"}
      align={props.align ?? "end"}
      offset={props.offset ?? 6}
      trigger={props.trigger}
      onOpenChange={props.onOpenChange}
      popupStyle={{
        minWidth: 176,
        padding: 4,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: tokens().borderDefault,
        backgroundColor: tokens().surfaceElevated,
        gap: 2,
        boxShadow: themeShadow("menu"),
      }}
    >
      {props.children}
    </Menu>
  );
}

/** Menu action row with optional icon and destructive styling. */
export function AppMenuItem(props: {
  testID?: string;
  icon?: IconName;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const fg = () =>
    props.disabled
      ? tokens().textTertiary
      : props.destructive
        ? tokens().destructive
        : tokens().textPrimary;

  return (
    <MenuItem
      testID={props.testID}
      destructive={props.destructive}
      disabled={props.disabled}
      onSelect={props.onSelect}
      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
      style={{
        height: 30,
        paddingHorizontal: 10,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      <If when={props.icon ?? null}>
        {(name) => <Icon name={name()} size={13} color={fg()} />}
      </If>
      <Text style={{ fontSize: 12, fontWeight: "500", color: fg() }}>{props.label}</Text>
    </MenuItem>
  );
}

/** Divider line inside `AppMenu`. */
export function AppMenuSeparator() {
  return (
    <MenuSeparator
      style={{
        height: 1,
        marginVertical: 3,
        marginHorizontal: 6,
        backgroundColor: activeTheme().tokens.borderSubtle,
      }}
    />
  );
}
