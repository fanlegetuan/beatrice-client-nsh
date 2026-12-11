import { Text, View } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { rightSidebarTab } from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { DiffTab } from "./DiffTab";
import { FilesTab } from "./FilesTab";
import { SavepointsTab } from "./SavepointsTab";
import { TerminalTab } from "./TerminalTab";
import { WebViewTab } from "./WebViewTab";

const RIGHT_TABS: ReadonlyArray<{
  id: "terminal" | "diff" | "files" | "savepoints" | "webview";
  key: string;
  icon: IconName;
}> = [
  { id: "terminal", key: "rsb.tab.terminal", icon: "terminal" },
  { id: "diff", key: "rsb.tab.diff", icon: "git-compare" },
  { id: "files", key: "rsb.tab.files", icon: "file-code" },
  { id: "savepoints", key: "rsb.tab.savepoints", icon: "history" },
  { id: "webview", key: "rsb.tab.webview", icon: "globe" },
];

/** Right Sidebar workspace tab bar routing Terminal, Diff, Files, Savepoints, and WebView tabs. */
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
          paddingHorizontal: 10,
          borderBottomWidth: 1,
          borderColor: tokens().borderSubtle,
          justifyContent: "center",
        }}
      >
        <Tabs
          orientation="horizontal"
          accessibilityLabel={tr("rsb.title")}
          style={{ flexDirection: "row", gap: 4 }}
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
                    height: 30,
                    paddingHorizontal: 10,
                    borderRadius: 15,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: selected() ? tokens().accentSoft : "transparent",
                  }}
                >
                  <Icon
                    name={item().icon}
                    size={13}
                    color={selected() ? tokens().textPrimary : tokens().textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: 12,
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
      </View>
    </View>
  );
}
