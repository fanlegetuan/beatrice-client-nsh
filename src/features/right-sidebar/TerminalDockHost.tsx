import { View } from "nsh";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { WorkspaceTerminalView } from "./TerminalTab";

/**
 * Bottom terminal strip host — port of upstream `features/workspace-terminal/TerminalDockHost.tsx`.
 *
 * Mounted by `AppShell` inside a vertical `ResizablePanelGroup` under the chat + right sidebar row
 * (upstream places it below both, spanning the whole non-left-sidebar width). The group's handle is
 * the strip's 1px top border and its drag target; height bounds are `TERMINAL_DOCK_MIN_HEIGHT` and
 * the default `TERMINAL_DOCK_DEFAULT_HEIGHT` (280px), not persisted across collapse — like upstream.
 *
 * Visibility is decided by the parent (`dock === "bottom"`, expanded, active workspace has a
 * terminal, chat view on screen) so exactly one host renders the workspace terminal at a time.
 */
export function TerminalDockHost() {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="terminal-dock-bottom"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(
          themeColor("panel-bg", tokens().surfaceElevated),
          wallpaperMode(),
          "e0",
        ),
      }}
    >
      <WorkspaceTerminalView host="bottom" />
    </View>
  );
}
