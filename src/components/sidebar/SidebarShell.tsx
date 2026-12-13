import { View, type JSX } from "nsh";
import { leftSidebarRail } from "../../state/appStore";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { SPACE } from "../../theme/scale";
import { TITLE_BAR_HEIGHT } from "../layout/chromeLayoutModel";
import { WINDOW_DRAG_DESKTOP } from "../layout/windowDrag";
import { ModeSwitcher } from "./ModeSwitcher";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarRailFooter, SidebarRailNav } from "./SidebarRail";

/** Full-height Beatrice left rail chrome shared across Solo and Team modes. */
export function SidebarShell(props: {
  testID?: string;
  /** Force expanded chrome (used by collapsed hover-peek overlay drawer). */
  forceExpanded?: boolean;
  children?: JSX.Element;
}) {
  return (
    <If
      when={Boolean(props.forceExpanded) || !leftSidebarRail()}
      else={<SidebarShellRail testID={props.testID} />}
    >
      <SidebarShellExpanded testID={props.testID}>{props.children}</SidebarShellExpanded>
    </If>
  );
}

/**
 * Rail (78px) variant — upstream `Sidebar` with `isRail`: the 46px chrome drag row stays
 * (floating ChromeActions sits above the top-left corner), followed by rail nav and footer.
 */
function SidebarShellRail(props: { testID?: string }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID={props.testID ?? "beatrice-sidebar"}
      style={{
        flex: 1,
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(
          themeColor("sidebar", tokens().sidebarBg),
          wallpaperMode(),
          "e6",
        ),
      }}
    >
      <View
        testID="sidebar-rail"
        desktop={WINDOW_DRAG_DESKTOP}
        style={{ height: TITLE_BAR_HEIGHT, width: "100%", flexShrink: 0 }}
      />
      <SidebarRailNav />
      <SidebarRailFooter />
    </View>
  );
}

function SidebarShellExpanded(props: { testID?: string; children?: JSX.Element }) {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID={props.testID ?? "beatrice-sidebar"}
      style={{
        flex: 1,
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(
          themeColor("sidebar", tokens().sidebarBg),
          wallpaperMode(),
          "e6",
        ),
      }}
    >
      {/* Top 46px draggable chrome row (upstream Sidebar.tsx): kept clear of brand text so
          floating ChromeActions never collides even at 180px minimum width on macOS. */}
      <View
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          height: TITLE_BAR_HEIGHT,
          width: "100%",
          flexShrink: 0,
        }}
      />

      <View style={{ paddingHorizontal: SPACE["3"], paddingBottom: SPACE["2.5"] }}>
        <ModeSwitcher />
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{props.children}</View>

      <SidebarFooter />
    </View>
  );
}
