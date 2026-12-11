import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpace,
  activeTeamNav,
  leftSidebarCollapsed,
  openIssue,
  sseState,
  teamError,
  teamInbox,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamNavPage } from "../../transport/types";
import { EmployeeChatView } from "./EmployeeChatView";
import { IssueDetailPane } from "./IssueDetailPane";
import { IssuesBoardView } from "./IssuesBoardView";
import { TeamDirectoryViews } from "./TeamDirectoryViews";

const TOP_NAV: readonly TeamNavPage[] = ["inbox", "my-issues", "chat"];
const WORK_NAV: readonly TeamNavPage[] = ["goals", "issues", "projects", "autopilots"];
const AI_TEAM_NAV: readonly TeamNavPage[] = ["employees", "squads", "skills"];

export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;

  function renderNavList(items: readonly TeamNavPage[]) {
    return (
      <Each of={items} key={(page) => page}>
        {(page) => (
          <Button
            testID={`team-nav-${page()}`}
            onPress={() => activeTeamNav.set(page())}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 7,
              backgroundColor:
                activeTeamNav() === page() ? tokens().sidebarItemActive : "transparent",
              alignItems: "flex-start",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: activeTeamNav() === page() ? "600" : "400",
                color:
                  activeTeamNav() === page() ? tokens().sidebarItemActiveFg : tokens().textPrimary,
              }}
            >
              {tr(`team.nav.${page()}`)}
            </Text>
          </Button>
        )}
      </Each>
    );
  }

  const sseLabel = () => {
    const state = sseState();
    if (state === "open") return tr("team.sse.open");
    if (state === "closed") return tr("team.sse.closed");
    return tr("team.sse.demo");
  };

  return (
    <View testID="team-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      <If when={!leftSidebarCollapsed()}>
        <View
          testID="team-left-sidebar"
          style={{
            width: 240,
            minHeight: 0,
            borderRightWidth: 1,
            borderColor: tokens().sidebarBorder,
            backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "e0"),
            padding: 12,
            gap: 14,
          }}
        >
          <View
            style={{
              padding: 10,
              borderRadius: 8,
              backgroundColor: tokens().surfaceCard,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
              {activeSpace()?.name ?? tr("team.spaces")}
            </Text>
            <Text
              testID="team-sse-badge"
              style={{
                fontSize: 10,
                color: sseState() === "closed" ? tokens().warning : tokens().success,
              }}
            >
              {sseLabel()}
            </Text>
          </View>

          <View style={{ gap: 2 }}>{renderNavList(TOP_NAV)}</View>

          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 10 }}>
              {tr("team.group.work")}
            </Text>
            {renderNavList(WORK_NAV)}
          </View>

          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 10 }}>
              {tr("team.group.aiTeam")}
            </Text>
            {renderNavList(AI_TEAM_NAV)}
          </View>
        </View>
      </If>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If when={teamError()}>
          {(err) => (
            <View style={{ padding: 8, backgroundColor: tokens().surfaceCard }}>
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
            </View>
          )}
        </If>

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
