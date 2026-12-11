import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../i18n";
import { RightSidebarPane } from "../features/right-sidebar/RightSidebarPane";
import { SettingsDialog } from "../features/settings/SettingsDialog";
import { SoloWorkspace } from "../features/solo/SoloWorkspace";
import { TeamWorkspace } from "../features/team/TeamWorkspace";
import {
  appMode,
  connectionMode,
  leftSidebarCollapsed,
  rightSidebarOpen,
  settingsOpen,
} from "../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../theme/themeStore";

export function AppShell() {
  const tokens = () => activeTheme().tokens;

  return (
    <View testID="app-shell" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View
        style={{
          height: 46,
          paddingHorizontal: 14,
          borderBottomWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e6"),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Button
            testID="toggle-left-sidebar-btn"
            onPress={() => leftSidebarCollapsed.set(!leftSidebarCollapsed())}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>☰</Text>
          </Button>
          <Text style={{ fontSize: 15, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("app.title")}
          </Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().accentSoft,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textPrimary }}>
              {connectionMode() === "demo" ? tr("settings.modeDemo") : tr("settings.modeReal")}
            </Text>
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            padding: 3,
            borderRadius: 8,
            backgroundColor: tokens().surfaceCard,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            gap: 4,
          }}
        >
          <Button
            testID="mode-switch-solo"
            onPress={() => appMode.set("solo")}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: appMode() === "solo" ? tokens().accentBg : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: appMode() === "solo" ? tokens().accentFg : tokens().textSecondary,
              }}
            >
              {tr("app.mode.solo")}
            </Text>
          </Button>
          <Button
            testID="mode-switch-team"
            onPress={() => appMode.set("team")}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: appMode() === "team" ? tokens().accentBg : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: appMode() === "team" ? tokens().accentFg : tokens().textSecondary,
              }}
            >
              {tr("app.mode.team")}
            </Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Button
            testID="toggle-right-sidebar-btn"
            onPress={() => rightSidebarOpen.set(!rightSidebarOpen())}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {rightSidebarOpen() ? tr("rsb.toggleHide") : tr("rsb.toggleShow")}
            </Text>
          </Button>

          <Button
            testID="open-settings-btn"
            onPress={() => settingsOpen.set(true)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().borderDefault,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.title")}
            </Text>
          </Button>
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <If when={appMode() === "solo"} else={<TeamWorkspace />}>
            <SoloWorkspace />
          </If>
        </View>
        <If when={rightSidebarOpen()}>
          <RightSidebarPane />
        </If>
      </View>

      <SettingsDialog />
    </View>
  );
}
