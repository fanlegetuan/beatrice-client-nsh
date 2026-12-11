import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { activeTeamNav, sseState, teamInbox } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import type { TeamNavPage } from "../../transport/types";

const TOP_NAV: ReadonlyArray<{ page: TeamNavPage; icon: IconName }> = [
  { page: "inbox", icon: "inbox" },
  { page: "my-issues", icon: "circle-user" },
  { page: "chat", icon: "message-square" },
];

const WORK_NAV: ReadonlyArray<{ page: TeamNavPage; icon: IconName }> = [
  { page: "goals", icon: "target" },
  { page: "issues", icon: "list-todo" },
  { page: "projects", icon: "folder-kanban" },
  { page: "autopilots", icon: "zap" },
];

const AI_TEAM_NAV: ReadonlyArray<{ page: TeamNavPage; icon: IconName }> = [
  { page: "employees", icon: "bot" },
  { page: "squads", icon: "users" },
  { page: "skills", icon: "book-open" },
];

/** Team mode left sidebar navigation inside SidebarShell, aligned with Multica / TeamLayout. */
export function TeamSidebarContent() {
  const tokens = () => activeTheme().tokens;
  const unreadInboxCount = () => teamInbox().filter((item) => item.unread).length;

  const sseLabel = () => {
    const state = sseState();
    if (state === "open") return tr("team.sse.open");
    if (state === "closed") return tr("team.sse.closed");
    return tr("team.sse.demo");
  };

  function renderNavList(items: ReadonlyArray<{ page: TeamNavPage; icon: IconName }>) {
    return (
      <Each of={items} key={(item) => item.page}>
        {(item) => {
          const isActive = () => activeTeamNav() === item().page;
          const showBadge = () => item().page === "inbox" && unreadInboxCount() > 0;
          return (
            <Button
              testID={`team-nav-${item().page}`}
              onPress={() => activeTeamNav.set(item().page)}
              hoverStyle={isActive() ? undefined : { backgroundColor: tokens().sidebarItemHover }}
              style={{
                height: 32,
                paddingHorizontal: 10,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: isActive() ? tokens().borderDefault : "transparent",
                backgroundColor: isActive() ? tokens().sidebarItemActive : "transparent",
                flexDirection: "row",
                alignItems: "center",
                gap: 9,
              }}
            >
              <Icon
                name={item().icon}
                size={15}
                color={isActive() ? tokens().sidebarItemActiveFg : tokens().textSecondary}
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 13,
                  fontWeight: isActive() ? "600" : "400",
                  color: isActive() ? tokens().sidebarItemActiveFg : tokens().textPrimary,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr(`team.nav.${item().page}`)}
              </Text>
              <If when={showBadge()}>
                <View
                  style={{
                    minWidth: 18,
                    height: 18,
                    paddingHorizontal: 5,
                    borderRadius: 9,
                    backgroundColor: isActive() ? tokens().accentBg : tokens().accentSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color: isActive() ? tokens().accentFg : tokens().textPrimary,
                    }}
                  >
                    {String(unreadInboxCount())}
                  </Text>
                </View>
              </If>
            </Button>
          );
        }}
      </Each>
    );
  }

  return (
    <View testID="team-left-sidebar" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 12, paddingBottom: 10, gap: 14 }}>
        <View style={{ gap: 2 }}>{renderNavList(TOP_NAV)}</View>

        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textTertiary, paddingHorizontal: 10 }}>
            {tr("team.group.work")}
          </Text>
          {renderNavList(WORK_NAV)}
        </View>

        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textTertiary, paddingHorizontal: 10 }}>
            {tr("team.group.aiTeam")}
          </Text>
          {renderNavList(AI_TEAM_NAV)}
        </View>

        <View style={{ paddingHorizontal: 10, paddingTop: 2 }}>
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
      </Scroll>
    </View>
  );
}
