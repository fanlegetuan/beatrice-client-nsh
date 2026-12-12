import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpace,
  activeTeamNav,
  archiveTeamInbox,
  leftSidebarCollapsed,
  openIssue,
  rightSidebarOpen,
  teamError,
  teamInbox,
} from "../../state/appStore";
import { inboxFilter } from "../../state/teamStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { EmployeeChatView } from "./EmployeeChatView";
import { IssueDetailPane } from "./IssueDetailPane";
import { IssuesBoardView } from "./IssuesBoardView";
import { InboxArchivedP2Panel } from "./IssueP2Panels";
import { TeamDirectoryViews } from "./TeamDirectoryViews";
import { TeamSpaceSettingsView } from "./TeamSpaceSettingsView";

/** Team workspace main pane: slim 46px ContentHeader + active Team route content. */
export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;
  const visibleInbox = () =>
    inboxFilter() === "unread" ? teamInbox().filter((item) => item.unread) : teamInbox();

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
              tooltip={beatriceTooltip(tr("tooltip.expandSidebar"), "Mod+B")}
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
          tooltip={beatriceTooltip(tr("tooltip.toggleRightSidebar"), "Mod+J")}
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
                flex: 1,
                minWidth: 230,
                maxWidth: 310,
                minHeight: 0,
                borderRightWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
                padding: 10,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {tr("team.nav.inbox")}
                </Text>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  <Button
                    testID="team-inbox-filter-all"
                    onPress={() => inboxFilter.set("all")}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 6,
                      backgroundColor: inboxFilter() === "all" ? tokens().accentSoft : "transparent",
                    }}
                  >
                    <Text style={{ fontSize: 10, color: tokens().textPrimary }}>全部</Text>
                  </Button>
                  <Button
                    testID="team-inbox-filter-unread"
                    onPress={() => inboxFilter.set("unread")}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 6,
                      backgroundColor: inboxFilter() === "unread" ? tokens().accentSoft : "transparent",
                    }}
                  >
                    <Text style={{ fontSize: 10, color: tokens().textPrimary }}>未读</Text>
                  </Button>
                </View>
              </View>
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <View style={{ gap: 6 }}>
                  <Each of={visibleInbox()} key={(entry) => entry.issue_id}>
                    {(entry) => (
                      <View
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
                          gap: 4,
                        }}
                      >
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <Button
                            testID={`team-inbox-item-${entry().issue_id}`}
                            onPress={() => {
                              void openIssue(entry().issue_id);
                            }}
                            style={{ flex: 1, alignItems: "flex-start", gap: 4 }}
                          >
                            <View style={{ flexDirection: "row", justifyContent: "space-between", width: "100%", gap: 6 }}>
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
                          </Button>
                          <Button
                            testID={`team-inbox-archive-${entry().issue_id}`}
                            onPress={() => archiveTeamInbox(entry().id)}
                            style={{ padding: 4 }}
                          >
                            <Icon name="archive" size={12} color={tokens().textTertiary} />
                          </Button>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              </Scroll>
              <InboxArchivedP2Panel />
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

        <If when={activeTeamNav() === "settings"}>
          <TeamSpaceSettingsView />
        </If>

        <If
          when={
            activeTeamNav() !== "inbox" &&
            activeTeamNav() !== "issues" &&
            activeTeamNav() !== "my-issues" &&
            activeTeamNav() !== "chat" &&
            activeTeamNav() !== "settings"
          }
        >
          <TeamDirectoryViews />
        </If>
      </View>
    </View>
  );
}
