import { effect, View } from "nsh";
import { SidebarShell } from "../components/sidebar/SidebarShell";
import { RightSidebarPane } from "../features/right-sidebar/RightSidebarPane";
import { SettingsView } from "../features/settings/SettingsView";
import { SoloSidebarContent } from "../features/solo/SoloSidebarContent";
import { SoloWorkspace } from "../features/solo/SoloWorkspace";
import { TeamSidebarContent } from "../features/team/TeamSidebarContent";
import { TeamWorkspace } from "../features/team/TeamWorkspace";
import {
  appMode,
  leftSidebarCollapsed,
  rightSidebarOpen,
  settingsOpen,
} from "../state/appStore";
import { registerAppShortcuts } from "./shortcuts";

/** Full-height Beatrice Desktop Shell: left SidebarShell + main Workspace + RightSidebar + full-page SettingsView overlay. */
export function AppShell() {
  effect(() => registerAppShortcuts());

  return (
    <View
      testID="app-shell"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        flexDirection: "row",
        position: "relative",
      }}
    >
      <If when={!leftSidebarCollapsed()}>
        <SidebarShell>
          <If when={appMode() === "solo"} else={<TeamSidebarContent />}>
            <SoloSidebarContent />
          </If>
        </SidebarShell>
      </If>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If when={appMode() === "solo"} else={<TeamWorkspace />}>
          <SoloWorkspace />
        </If>
      </View>

      <If when={rightSidebarOpen()}>
        <RightSidebarPane />
      </If>

      <If when={settingsOpen()}>
        <SettingsView />
      </If>
    </View>
  );
}
