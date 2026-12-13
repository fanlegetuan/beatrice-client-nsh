/**
 * ChromeActions — persistent top-left floating button cluster (Sidebar Toggle + Menu).
 * Pinned to the window's top-left corner (`left: 78` on macOS non-fullscreen, `left: 8`
 * otherwise) so collapsing/expanding/peeking the sidebar never unmounts or shifts it.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/ChromeActions.tsx`
 */
import { View, platform, reduceMotion, type JSX } from "nsh";
import { Button } from "nsh/base";
import { currentWindow, type WindowRef } from "nsh/desktop";
import { tr } from "../../i18n";
import { MOTION, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  CHROME_SLIDE_DURATION_MS,
  TITLE_BAR_HEIGHT,
  resolveChromeActionsLeft,
} from "./chromeLayoutModel";
import { MenuButton } from "./MenuButton";
import { WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

export interface ChromeActionsProps {
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  /** Hover hook for M1 Batch 2 sidebar peek drawer (attached only to toggle button, never Menu). */
  onToggleHoverChange?: (hovering: boolean) => void;
  /** Optional trailing chrome element (e.g. compact 28x28 ModeSwitcher when sidebar is collapsed). */
  trailing?: JSX.Element;
}

export function ChromeActions(props: ChromeActionsProps) {
  const tokens = () => activeTheme().tokens;
  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  const isMac = () => platform.os === "macos";
  const isFullscreen = () => winRef?.state()?.mode === "fullScreen";
  const leftX = () =>
    resolveChromeActionsLeft({ isMac: isMac(), isFullscreen: isFullscreen() });
  const animated = () => !reduceMotion();

  return (
    <View
      testID="chrome-actions"
      desktop={WINDOW_NO_DRAG_DESKTOP}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        transform: [{ translateX: leftX() }],
        zIndex: 20,
        height: TITLE_BAR_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["1"],
        transitionProperty: animated() ? "transform" : undefined,
        transitionDuration: animated() ? CHROME_SLIDE_DURATION_MS : 0,
        transitionTimingFunction: MOTION.easeMove,
      }}
    >
      <View
        onMouseEnter={props.onToggleHoverChange ? () => props.onToggleHoverChange?.(true) : undefined}
        onMouseLeave={props.onToggleHoverChange ? () => props.onToggleHoverChange?.(false) : undefined}
      >
        <Button
          testID="toggle-left-sidebar-btn"
          desktop={WINDOW_NO_DRAG_DESKTOP}
          tooltip={beatriceTooltip(
            props.isSidebarCollapsed ? tr("tooltip.expandSidebar") : tr("tooltip.collapseSidebar"),
            "Mod+B",
            "bottom",
          )}
          accessibilityLabel={tr("contentHeader.toggleSidebar")}
          accessibilityState={{ expanded: !props.isSidebarCollapsed }}
          onPress={props.onToggleSidebar}
          hoverStyle={{
            backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover),
          }}
          style={{
            width: 28,
            height: 28,
            borderRadius: RADIUS.md,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="panel-left"
            size={15}
            color={themeColor("titlebar-icon", tokens().textSecondary)}
          />
        </Button>
      </View>

      <MenuButton />
      <If when={Boolean(props.trailing)}>{props.trailing}</If>
    </View>
  );
}
