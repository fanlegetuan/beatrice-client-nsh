import { Text, View, type JSX } from "nsh";
import { Tooltip, type Placement } from "nsh/base";
import { activeTheme } from "../../theme/themeStore";
import { themeShadow } from "../../theme/elevation";

/** Builds a styled NSH Tooltip element for passing to an element's `tooltip` prop. */
export function beatriceTooltip(
  label: string,
  shortcut?: string,
  placement: Placement = "bottom",
): JSX.Element {
  const tokens = () => activeTheme().tokens;
  return (
    <Tooltip
      delay={350}
      offset={6}
      placement={placement}
      style={{
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tokens().borderDefault,
        backgroundColor: tokens().surfaceElevated,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        boxShadow: themeShadow("menu"),
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: "500", color: tokens().textPrimary }}>
        {label}
      </Text>
      <If when={shortcut ?? null}>
        {(keyHint) => (
          <View
            style={{
              paddingHorizontal: 4,
              paddingVertical: 1,
              borderRadius: 4,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{keyHint()}</Text>
          </View>
        )}
      </If>
    </Tooltip>
  );
}
