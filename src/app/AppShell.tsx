import { effect, signal, Text, View } from "nsh";
import { Button, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { CommandPalette } from "../components/CommandPalette";
import { SidebarShell } from "../components/sidebar/SidebarShell";
import { ConfirmDialogHost } from "../components/ui";
import { RightSidebarPane } from "../features/right-sidebar/RightSidebarPane";
import { TerminalDockHost } from "../features/right-sidebar/TerminalDockHost";
import { SettingsView } from "../features/settings/SettingsView";
import { LearnSkillModal } from "../features/solo/LearnSkillModal";
import { SoloSidebarContent } from "../features/solo/SoloSidebarContent";
import { SoloWorkspace } from "../features/solo/SoloWorkspace";
import { TeamSidebarContent } from "../features/team/TeamSidebarContent";
import { TeamWorkspace } from "../features/team/TeamWorkspace";
import {
  appMode,
  connectionMode,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  LEFT_SIDEBAR_MAX_WIDTH,
  LEFT_SIDEBAR_RAIL_WIDTH,
  nodeConnectionState,
  retryNodeConnection,
  activeSession,
  rightSidebarMaximized,
  rightSidebarOpen,
  rightSidebarWidth,
  setLeftSidebarWidth,
  setRightSidebarWidth,
  settingsOpen,
  terminalPanelVisible,
} from "../state/appStore";
import { soloView } from "../state/m3Store";
import {
  TERMINAL_DOCK_MIN_HEIGHT,
  terminalBottomHeight,
  terminalDockMode,
} from "../state/terminalDockStore";
import { activeTheme, themeColor } from "../theme/themeStore";
import { tr } from "../i18n";
import { registerAppShortcuts } from "./shortcuts";

/** Full-height Desktop Shell: resizable SidebarShell + main Workspace + RightSidebar + global Settings/Modals/Confirm hosts. */
export function AppShell() {
  // The panel keeps the user's dragged width until `size` changes. A drag that resolves to the
  // state already held (79–119 in rail → 78, 121–179 expanded at the minimum → 180) leaves `size`
  // unchanged, so push the raw width, then the resolved one, to snap it back.
  const resolvedLeftPanelSize = () => (leftSidebarRail() ? LEFT_SIDEBAR_RAIL_WIDTH : leftSidebarWidth());
  const leftPanelSize = signal(resolvedLeftPanelSize());
  effect(() => {
    leftPanelSize.set(resolvedLeftPanelSize());
  });
  function handleLeftPanelResize(size: number): void {
    leftPanelSize.set(size);
    setLeftSidebarWidth(size);
    const target = resolvedLeftPanelSize();
    if (target !== size) setTimeout(() => leftPanelSize.set(target), 0);
  }

  const tokens = () => activeTheme().tokens;
  // Upstream mounts the bottom terminal strip only while the session view is on screen
  // (`rightSidebarAvailable`); settings / automations / plugins pages never show it.
  const bottomDockVisible = () =>
    appMode() === "solo" &&
    soloView() === "chat" &&
    !settingsOpen() &&
    terminalDockMode() === "bottom" &&
    terminalPanelVisible();
  effect(() => registerAppShortcuts());

  // Upstream MainLayout: collapsing the right sidebar, switching session or leaving the session
  // view exits maximize (the chat area must never stay hidden behind a closed panel).
  let maximizedForSession = "";
  effect(() => {
    if (!rightSidebarMaximized()) {
      maximizedForSession = activeSession()?.id ?? "";
      return;
    }
    const sid = activeSession()?.id ?? "";
    if (
      !rightSidebarOpen() ||
      appMode() !== "solo" ||
      soloView() !== "chat" ||
      settingsOpen() ||
      sid !== maximizedForSession
    ) {
      rightSidebarMaximized.set(false);
    }
  });

  return (
    <View
      testID="app-shell"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        position: "relative",
      }}
    >
      <If when={connectionMode() === "real" && nodeConnectionState() !== "connected"}>
        <View
          testID="awb-offline-banner"
          style={{
            paddingHorizontal: 14,
            paddingVertical: 6,
            backgroundColor: tokens().surfaceCard,
            borderBottomWidth: 1,
            borderColor: tokens().warning,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 12, color: tokens().warning }}>
            {nodeConnectionState() === "reconnecting"
              ? tr("shell.nodeReconnecting")
              : tr("shell.nodeOffline")}
          </Text>
          <Button
            testID="awb-offline-retry-btn"
            onPress={() => {
              void retryNodeConnection();
            }}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: tokens().accentBg,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
              {tr("shell.retryConnection")}
            </Text>
          </Button>
        </View>
      </If>

      <ResizablePanelGroup
        testID="app-resizable-layout"
        axis="horizontal"
        handleAccessibilityLabel="Resize panels"
        handleStyle={{
          width: 1,
          backgroundColor: tokens().borderSubtle,
        }}
        handleThumbStyle={{
          width: 3,
          height: 28,
          borderRadius: 2,
          backgroundColor: tokens().textTertiary,
        }}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      >
        <ResizablePanel
          testID="left-resizable-panel"
          fixed
          size={leftPanelSize()}
          minSize={LEFT_SIDEBAR_RAIL_WIDTH}
          maxSize={LEFT_SIDEBAR_MAX_WIDTH}
          visible={!leftSidebarCollapsed()}
          onResize={({ size }) => handleLeftPanelResize(size)}
          style={{ minHeight: 0, minWidth: 0 }}
        >
          <If when={!leftSidebarCollapsed()}>
            <SidebarShell>
              <If when={appMode() === "solo"} else={<TeamSidebarContent />}>
                <SoloSidebarContent />
              </If>
            </SidebarShell>
          </If>
        </ResizablePanel>

        <ResizablePanel
          testID="workspace-column-panel"
          minSize={380}
          style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        >
          {/* Chat + right sidebar row on top, bottom terminal strip below spanning both (upstream MainLayout). */}
          <ResizablePanelGroup
            testID="workspace-vertical-layout"
            axis="vertical"
            handleAccessibilityLabel="Resize terminal panel"
            handleStyle={{
              height: 1,
              backgroundColor: themeColor("border-default", tokens().borderSubtle),
            }}
            style={{ flex: 1, minHeight: 0, minWidth: 0 }}
          >
            <ResizablePanel testID="workspace-top-panel" minSize={200} style={{ minHeight: 0, minWidth: 0 }}>
              <ResizablePanelGroup
                testID="workspace-row-layout"
                axis="horizontal"
                handleAccessibilityLabel="Resize panels"
                handleStyle={{
                  width: 1,
                  backgroundColor: tokens().borderSubtle,
                }}
                handleThumbStyle={{
                  width: 3,
                  height: 28,
                  borderRadius: 2,
                  backgroundColor: tokens().textTertiary,
                }}
                style={{ flex: 1, minHeight: 0, minWidth: 0 }}
              >
                <ResizablePanel
                  testID="main-resizable-panel"
                  minSize={380}
                  visible={!rightSidebarMaximized()}
                  style={{ flex: 1, minHeight: 0, minWidth: 0 }}
                >
                  <If when={appMode() === "solo"} else={<TeamWorkspace />}>
                    <SoloWorkspace />
                  </If>
                </ResizablePanel>

                <ResizablePanel
                  testID="right-resizable-panel"
                  fixed={!rightSidebarMaximized()}
                  size={rightSidebarMaximized() ? null : rightSidebarWidth()}
                  minSize={300}
                  maxSize={rightSidebarMaximized() ? null : 640}
                  visible={rightSidebarOpen()}
                  onResize={({ size }) => {
                    // Maximized fills the row; never store that as the preferred width.
                    if (!rightSidebarMaximized()) setRightSidebarWidth(size);
                  }}
                  style={{ minHeight: 0, minWidth: 0 }}
                >
                  <If when={rightSidebarOpen()}>
                    <RightSidebarPane />
                  </If>
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizablePanel
              testID="terminal-dock-resizable-panel"
              fixed
              size={terminalBottomHeight()}
              minSize={TERMINAL_DOCK_MIN_HEIGHT}
              visible={bottomDockVisible()}
              onResize={({ size }) => {
                // Only a visible strip reports a meaningful height (hidden panels may report 0).
                if (bottomDockVisible() && size >= TERMINAL_DOCK_MIN_HEIGHT) terminalBottomHeight.set(size);
              }}
              style={{ minHeight: 0, minWidth: 0 }}
            >
              <If when={bottomDockVisible()}>
                <TerminalDockHost />
              </If>
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>

      <If when={settingsOpen()}>
        <SettingsView />
      </If>

      <CommandPalette />
      <LearnSkillModal />
      <ConfirmDialogHost />
    </View>
  );
}
