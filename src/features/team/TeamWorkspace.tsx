import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpace,
  activeTeamNav,
  leftSidebarCollapsed,
  openIssue,
  rightSidebarOpen,
  teamError,
  teamInbox,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { EmployeeChatView } from "./EmployeeChatView";
import { IssueDetailPane } from "./IssueDetailPane";
import { IssuesBoardView } from "./IssuesBoardView";
import { TeamDirectoryViews } from "./TeamDirectoryViews";

/** Team workspace main pane: slim 46px ContentHeader + active Team route content. */
export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;

  return (
    <View testID="team-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View
        style={{
          height: 46,
          paddingHorizontal: 16,
          borderBottomWidth: 1,
          borderColor: tokens().borderSubtle,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {tr(`team.nav.${activeTeamNav()}`)}
          </Text>
          <If when={activeSpace()}>
            {(sp) => (
              <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{sp().name}</Text>
            )}
          </If>
        </View>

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

      <If when={teamError()}>
        {(err) => (
          <View style={{ padding: 8, backgroundColor: tokens().surfaceCard }}>
            <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
          </View>
        )}
      </If>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If when={activeTeamNav() === "inbox"}>
          <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
            <View
              testID="team-inbox-list"
              style={{
                width: 310,
                minHeight: 0,
                borderRightWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
                padding: 10,
                gap: 8,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("team.nav.inbox")}
              </Text>
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <View style={{ gap: 6 }}>
                  <Each of={teamInbox()} key={(entry) => entry.issue_id}>
                    {(entry) => (
                      <Button
                        testID={`team-inbox-item-${entry().issue_id}`}
                        onPress={() => {
                          void openIssue(entry().issue_id);
                        }}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor:
                            activeIssueId() === entry().issue_id
                              ? tokens().accentBg
                              : tokens().borderSubtle,
                          backgroundColor:
                            activeIssueId() === entry().issue_id
                              ? tokens().accentSoft
                              : tokens().surfaceCard,
                          alignItems: "flex-start",
                        }}
                      >
                        <View style={{ gap: 4 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                              {entry().identifier}
                            </Text>
                            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                              {entry().status_name}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                            {entry().title}
                          </Text>
                          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                            {entry().summary}
                          </Text>
                        </View>
                      </Button>
                    )}
                  </Each>
                </View>
              </Scroll>
            </View>
            <IssueDetailPane />
          </View>
        </If>

        <If when={activeTeamNav() === "issues" || activeTeamNav() === "my-issues"}>
          <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
            <IssuesBoardView />
            <IssueDetailPane />
          </View>
        </If>

        <If when={activeTeamNav() === "chat"}>
          <EmployeeChatView />
        </If>

        <If
          when={
            activeTeamNav() !== "inbox" &&
            activeTeamNav() !== "issues" &&
            activeTeamNav() !== "my-issues" &&
            activeTeamNav() !== "chat"
          }
        >
          <TeamDirectoryViews />
        </If>
      </View>
    </View>
  );
}
