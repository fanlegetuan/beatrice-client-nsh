import { effect, Text, View } from "nsh";
import { Button, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { CommandPalette } from "../components/CommandPalette";
import { SidebarShell } from "../components/sidebar/SidebarShell";
import { ConfirmDialogHost } from "../components/ui";
import { RightSidebarPane } from "../features/right-sidebar/RightSidebarPane";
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
  leftSidebarWidth,
  nodeConnectionState,
  retryNodeConnection,
  rightSidebarOpen,
  rightSidebarWidth,
  setLeftSidebarWidth,
  setRightSidebarWidth,
  settingsOpen,
} from "../state/appStore";
import { activeTheme } from "../theme/themeStore";
import { tr } from "../i18n";
import { registerAppShortcuts } from "./shortcuts";

/** Full-height Desktop Shell: resizable SidebarShell + main Workspace + RightSidebar + global Settings/Modals/Confirm hosts. */
export function AppShell() {
  const tokens = () => activeTheme().tokens;
  effect(() => registerAppShortcuts());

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
          size={leftSidebarWidth()}
          minSize={200}
          maxSize={380}
          visible={!leftSidebarCollapsed()}
          onResize={({ size }) => setLeftSidebarWidth(size)}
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
          testID="main-resizable-panel"
          minSize={380}
          style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        >
          <If when={appMode() === "solo"} else={<TeamWorkspace />}>
            <SoloWorkspace />
          </If>
        </ResizablePanel>

        <ResizablePanel
          testID="right-resizable-panel"
          fixed
          size={rightSidebarWidth()}
          minSize={300}
          maxSize={640}
          visible={rightSidebarOpen()}
          onResize={({ size }) => setRightSidebarWidth(size)}
          style={{ minHeight: 0, minWidth: 0 }}
        >
          <If when={rightSidebarOpen()}>
            <RightSidebarPane />
          </If>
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
