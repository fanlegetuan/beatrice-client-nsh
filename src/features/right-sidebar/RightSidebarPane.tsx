import { Scroll, Text, View } from "nsh";
import { Button, Tab, Tabs } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { AppMenu, AppMenuItem, beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { rightSidebarTab } from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { RightSidebarTab } from "../../transport/types";
import { DiffTab } from "./DiffTab";
import { FilesTab } from "./FilesTab";
import { SavepointsTab } from "./SavepointsTab";
import { BackgroundTasksTab, SideChatTab, SubagentsTab } from "./SubagentsTasksSideChatTabs";
import { TerminalTab } from "./TerminalTab";
import { WebViewTab } from "./WebViewTab";
import { OrcaCollabPanel } from "../solo/OrcaCollabPanel";

const RIGHT_TABS: ReadonlyArray<{
  id: RightSidebarTab;
  key: string;
  icon: IconName;
}> = [
  { id: "terminal", key: "rsb.tab.terminal", icon: "terminal" },
  { id: "diff", key: "rsb.tab.diff", icon: "git-compare" },
  { id: "files", key: "rsb.tab.files", icon: "file-code" },
  { id: "savepoints", key: "rsb.tab.savepoints", icon: "history" },
  { id: "webview", key: "rsb.tab.webview", icon: "globe" },
  { id: "subagents", key: "rsb.tab.subagents", icon: "bot" },
  { id: "tasks", key: "rsb.tab.tasks", icon: "timer" },
  { id: "sidechat", key: "rsb.tab.sidechat", icon: "message-square" },
  { id: "orca", key: "orca.title", icon: "network" },
];

/** Right Sidebar workspace tab bar routing all 9 tabs with horizontal scrolling to fit 380px cleanly. */
export function RightSidebarPane() {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID="right-sidebar"
      style={{
        flex: 1,
        width: "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e0"),
      }}
    >
      <View
        style={{
          height: 46,
          paddingHorizontal: 8,
          borderBottomWidth: 1,
          borderColor: tokens().borderSubtle,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
        }}
      >
        <Scroll
          testID="rsb-tabs-scroll"
          horizontal
          scrollbar={false}
          style={{ flex: 1, minWidth: 0 }}
          contentStyle={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}
        >
          <Tabs
            orientation="horizontal"
            accessibilityLabel={tr("rsb.title")}
            style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
          >
            <Each of={RIGHT_TABS} key={(item) => item.id}>
              {(item) => {
                const selected = () => rightSidebarTab() === item().id;
                return (
                  <Tab
                    testID={`rsb-tab-${item().id}`}
                    selected={selected()}
                    onPress={() => rightSidebarTab.set(item().id)}
                    style={{
                      height: 28,
                      paddingHorizontal: 8,
                      borderRadius: 14,
                      flexDirection: "row",
                      alignItems: "center",
                      flexShrink: 0,
                      gap: 4,
                      backgroundColor: selected() ? tokens().accentSoft : "transparent",
                    }}
                  >
                    <Icon
                      name={item().icon}
                      size={12}
                      color={selected() ? tokens().textPrimary : tokens().textSecondary}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: selected() ? "600" : "400",
                        color: selected() ? tokens().textPrimary : tokens().textSecondary,
                      }}
                    >
                      {tr(item().key)}
                    </Text>
                  </Tab>
                );
              }}
            </Each>
          </Tabs>
        </Scroll>

        <View style={{ flexShrink: 0 }}>
          <AppMenu
            testID="rsb-tabs-more-menu"
            placement="bottom"
            align="end"
            trigger={
              <Button
                testID="rsb-tabs-more-btn"
                tooltip={beatriceTooltip(tr("rsb.tabsMore"))}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="chevron-down" size={13} color={tokens().textSecondary} />
              </Button>
            }
          >
            <Each of={RIGHT_TABS} key={(item) => item.id}>
              {(item) => (
                <AppMenuItem
                  testID={`rsb-menu-tab-${item().id}`}
                  icon={item().icon}
                  label={tr(item().key)}
                  onSelect={() => rightSidebarTab.set(item().id)}
                />
              )}
            </Each>
          </AppMenu>
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0, padding: 10 }}>
        <If when={rightSidebarTab() === "terminal"}>
          <TerminalTab />
        </If>
        <If when={rightSidebarTab() === "diff"}>
          <DiffTab />
        </If>
        <If when={rightSidebarTab() === "files"}>
          <FilesTab />
        </If>
        <If when={rightSidebarTab() === "savepoints"}>
          <SavepointsTab />
        </If>
        <If when={rightSidebarTab() === "webview"}>
          <WebViewTab />
        </If>
        <If when={rightSidebarTab() === "subagents"}>
          <SubagentsTab />
        </If>
        <If when={rightSidebarTab() === "tasks"}>
          <BackgroundTasksTab />
        </If>
        <If when={rightSidebarTab() === "sidechat"}>
          <SideChatTab />
        </If>
        <If when={rightSidebarTab() === "orca"}>
          <OrcaCollabPanel />
        </If>
      </View>
    </View>
  );
}
