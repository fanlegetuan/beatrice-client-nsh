import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  activeWorkspace,
  leftSidebarCollapsed,
  rightSidebarOpen,
  rightSidebarTab,
} from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { BeatriceComposer } from "./BeatriceComposer";
import { NewChatHomeView } from "./NewChatHomeView";
import { SoloMessageStream } from "./SoloMessageStream";

/** Solo workspace main area: slim 46px ContentHeader + NewChatHomeView or MessageStream + Floating Composer. */
export function SoloWorkspace() {
  const tokens = () => activeTheme().tokens;
  const hasMessages = () => activeMessages().length > 0;

  return (
    <View testID="solo-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View
        style={{
          height: 46,
          paddingHorizontal: 16,
          borderBottomWidth: hasMessages() ? 1 : 0,
          borderColor: tokens().borderSubtle,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <If when={leftSidebarCollapsed()}>
            <Button
              testID="toggle-left-sidebar-btn"
              onPress={() => leftSidebarCollapsed.set(false)}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="panel-left" size={15} color={tokens().textSecondary} />
            </Button>
          </If>

          <If when={hasMessages()}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text
                style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}
              >
                {activeSession()?.title ?? tr("app.mode.solo")}
              </Text>
              <If when={activeWorkspace()}>
                {(ws) => (
                  <View
                    style={{
                      height: 22,
                      paddingHorizontal: 8,
                      borderRadius: 11,
                      backgroundColor: tokens().surfaceCard,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Icon
                      name={ws().kind === "ssh" ? "server" : "folder"}
                      size={11}
                      color={tokens().textTertiary}
                    />
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {ws().rootUri}
                    </Text>
                  </View>
                )}
              </If>
            </View>
          </If>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Button
            onPress={() => {
              rightSidebarTab.set("terminal");
              rightSidebarOpen.set(true);
            }}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="terminal" size={15} color={tokens().textSecondary} />
          </Button>
          <Button
            testID="toggle-right-sidebar-btn"
            onPress={() => rightSidebarOpen.set(!rightSidebarOpen())}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="panel-right"
              size={15}
              color={rightSidebarOpen() ? tokens().textPrimary : tokens().textSecondary}
            />
          </Button>
        </View>
      </View>

      <If
        when={hasMessages()}
        else={<NewChatHomeView />}
      >
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <SoloMessageStream />
          <View style={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 18 }}>
            <BeatriceComposer variant="chat" />
          </View>
        </View>
      </If>
    </View>
  );
}
