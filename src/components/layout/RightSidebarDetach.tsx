/**
 * RightSidebarDetach — "Open sidebar in a new window" chrome button.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/RightSidebarDetach.tsx`
 *
 * Visual spec:
 *   - 28×28 (`h-7 w-7`), borderless, hover `titlebar-button-hover`, icon `titlebar-icon`.
 *   - `size="toolbar"` (macOS top-right chrome cluster): `RADIUS.md` (6px).
 *   - `size="chip"` (Windows/Linux TabBar right controls): `RADIUS.full` (9999px).
 *   - `PictureInPicture2` 14px glyph.
 */
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

export interface RightSidebarDetachProps {
  onDetach: () => void;
  /** Matches upstream RightSidebarToggle / RightSidebarDetach size variants. */
  size?: "chip" | "toolbar";
  testID?: string;
}

export function RightSidebarDetach(props: RightSidebarDetachProps) {
  const tokens = () => activeTheme().tokens;
  const isToolbar = () => (props.size ?? "toolbar") === "toolbar";

  return (
    <Button
      testID={props.testID ?? "rsb-detach-btn"}
      desktop={WINDOW_NO_DRAG_DESKTOP}
      accessibilityLabel={tr("rightSidebar.tabs.controls.detachAria")}
      tooltip={beatriceTooltip(tr("rightSidebar.tabs.controls.detachAria"), undefined, "bottom")}
      onPress={props.onDetach}
      hoverStyle={{
        backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover),
      }}
      style={{
        width: 28,
        height: 28,
        flexShrink: 0,
        borderRadius: isToolbar() ? RADIUS.md : RADIUS.full,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name="picture-in-picture-2"
        size={14}
        color={themeColor("titlebar-icon", tokens().textSecondary)}
      />
    </Button>
  );
}
