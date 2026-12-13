/**
 * ContentHeader — 46px main content area top chrome shell.
 * Handles OS window drag, macOS traffic-light inset & empty-header auto-hide,
 * collapsible left spacer for floating ChromeActions, rail/narrow hit-hole carving,
 * and right spacer for hoisted top-right toggles / WindowControls.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/ContentHeader.tsx`
 */
import { View, platform, type JSX } from "nsh";
import { currentWindow, type WindowRef } from "nsh/desktop";
import { SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  TITLE_BAR_HEIGHT,
  resolveContentHeaderGeometry,
} from "./chromeLayoutModel";
import { WINDOW_DRAG_DESKTOP, WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

export interface ContentHeaderProps {
  testID?: string;
  /** True when the expanded left sidebar is visible in layout (false when collapsed, rail, or settings). */
  sidebarVisible: boolean;
  /** True when collapsed or rail sidebar requires reserving left room for floating ChromeActions. */
  showCollapsedActions: boolean;
  /** True when left sidebar is in 78px rail mode. */
  isSidebarRail: boolean;
  /** Current expanded sidebar width (px), used to compute macOS narrow-sidebar hit-hole overflow. */
  sidebarWidth?: number;
  /** True when this header has injected route content (controls macOS empty-header auto-hide). */
  hasHeaderContent: boolean;
  /** True when right sidebar controls are available on this route (Solo chat). */
  rightSidebarAvailable: boolean;
  /** True when ContentHeader sits at the window's right edge (right sidebar closed) and must reserve right chrome width. */
  reserveRightChrome: boolean;
  /** Number of extra top-right toggle buttons hosted above this header (0, 1, or 2). */
  topRightToggleCount?: 0 | 1 | 2;
  /** Draw the hairline bottom border (defaults to true unless invisible chrome). */
  showBorder?: boolean;
  children?: JSX.Element;
}

export function ContentHeader(props: ContentHeaderProps) {
  const tokens = () => activeTheme().tokens;
  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  const geo = () =>
    resolveContentHeaderGeometry({
      isMac: platform.os === "macos",
      isFullscreen: winRef?.state()?.mode === "fullScreen",
      sidebarVisible: props.sidebarVisible,
      showCollapsedActions: props.showCollapsedActions,
      isSidebarRail: props.isSidebarRail,
      sidebarWidth: props.sidebarWidth,
      hasHeaderContent: props.hasHeaderContent,
      rightSidebarAvailable: props.rightSidebarAvailable,
      reserveRightChrome: props.reserveRightChrome,
      topRightToggleCount: props.topRightToggleCount,
    });

  return (
    <If when={!geo().hidden}>
      {/* Deviation (NSH): native transitionProperty supports visual properties (opacity/transform/colors/filter/clip-path/mask-image)
          rather than layout box properties (padding-left/width), so inset & spacer widths update directly on toggle. */}
      <View
        testID={props.testID ?? "content-header"}
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          position: "relative",
          height: TITLE_BAR_HEIGHT,
          width: "100%",
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: geo().paddingLeft,
          borderBottomWidth:
            !geo().isInvisibleChrome && (props.showBorder ?? true) ? 1 : 0,
          borderColor: themeColor("titlebar-border", tokens().borderSubtle),
        }}
      >
        <If when={geo().chromeActionsHitHole > 0}>
          <View
            testID="content-header-rail-chrome-actions-hit-hole"
            desktop={WINDOW_NO_DRAG_DESKTOP}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              height: "100%",
              width: geo().chromeActionsHitHole,
            }}
          />
        </If>

        {/* Left spacer matching ChromeActions cluster width + 8px breathing gap when sidebar is collapsed/rail */}
        <View
          testID="content-header-collapsed-spacer"
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{
            height: "100%",
            flexShrink: 0,
            overflow: "hidden",
            width: geo().collapsedSpacerWidth,
          }}
        />

        {/* Middle route slot: container remains draggable; interactive children opt into no-drag */}
        <View
          style={{
            flex: 1,
            minWidth: 0,
            height: "100%",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["2"],
          }}
        >
          {props.children}
        </View>

        {/* Right spacer reserving room for hoisted WindowControls / top-right toggles */}
        <If when={geo().rightSpacerWidth > 0}>
          <View
            testID="content-header-right-spacer"
            style={{
              height: "100%",
              flexShrink: 0,
              width: geo().rightSpacerWidth,
            }}
          />
        </If>
      </View>
    </If>
  );
}
