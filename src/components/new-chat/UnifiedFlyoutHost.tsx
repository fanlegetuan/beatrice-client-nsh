/**
 * UnifiedFlyoutHost — Elevated 264px side-attached container for ModelConfigFlyout.
 *
 * Ported from upstream `components/new-chat/UnifiedFlyoutHost.tsx`:
 *   - Width: `FLYOUT_WIDTH` (`264px`), separated from main panel by `UNIFIED_FLYOUT_GAP` (`4px`).
 *   - Surface: `RADIUS.xl` (`12px`), `padding: 14px` (`SPACE["3.5"]`), `paddingBottom: 12px` (`SPACE["3"]`),
 *     1px `cmd-palette-border`, `cmd-palette-bg`, `themeShadow("menu")`.
 *   - Escape handling: intercepts Escape first to dismiss the flyout before dismissing the outer ModelSelector popover.
 *
 * NSH Platform Deviation:
 *   Instead of `ReactDOM.createPortal(document.body)` + DOM `getBoundingClientRect` fixed positioning
 *   (unavailable in NSH), `UnifiedFlyoutHost` renders inside the outer `ModelSelector` NSH `Popover`
 *   transparent flex row on the left edge of the panel card. This preserves the exact 264px width,
 *   4px gap, non-clipping surface, and layered Escape dismissal while preventing outside-press races
 *   with the parent popover.
 */
import { effect, keymap, View, type JSX } from "nsh";
import { themeShadow } from "../../theme/elevation";
import { RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FLYOUT_WIDTH } from "./unifiedModelSelectionModel";

export interface UnifiedFlyoutHostProps {
  onDismiss: () => void;
  children?: JSX.Element;
  testID?: string;
}

export function UnifiedFlyoutHost(props: UnifiedFlyoutHostProps) {
  const tokens = () => activeTheme().tokens;

  effect(() => {
    const unbind = keymap.bind("escape", () => {
      props.onDismiss();
    });
    return () => unbind();
  });

  return (
    <View
      testID={props.testID ?? "unified-model-config-flyout"}
      role="dialog"
      style={{
        width: FLYOUT_WIDTH,
        flexShrink: 0,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
        backgroundColor: themeColor("cmd-palette-bg", tokens().surfaceElevated),
        padding: SPACE["3.5"],
        paddingBottom: SPACE["3"],
        boxShadow: themeShadow("menu"),
      }}
    >
      {props.children}
    </View>
  );
}
