import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { activeSpace, activeTeamNav, openIssue, sseState, teamInbox, triggerTeamNewIssue } from "../../state/appStore";
import { openCommandPalette } from "../../state/commandPaletteStore";
import { pinnedTeamItems } from "../../state/teamStore";
import { guestSpacePreview } from "../../state/teamP2Store";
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
  { page: "templates", icon: "layout-grid" },
];

const FOOTER_NAV: ReadonlyArray<{ page: TeamNavPage; icon: IconName }> = [
  { page: "usage", icon: "bar-chart-3" },
  { page: "settings", icon: "settings" },
];

/** Team mode left sidebar navigation inside SidebarShell, aligned with Multica / TeamLayout. */
export function TeamSidebarContent() {
  const tokens = () => activeTheme().tokens;
  const unreadInboxCount = () => teamInbox().filter((item) => item.unread).length;
  const isGuestSpace = () => activeSpace()?.role === "guest";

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
                height: 27,
                paddingHorizontal: 10,
                borderRadius: 13.5,
                borderWidth: 1,
                borderColor: isActive() ? tokens().borderDefault : "transparent",
                backgroundColor: isActive() ? tokens().sidebarItemActive : "transparent",
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon
                name={item().icon}
                size={14}
                color={isActive() ? tokens().sidebarItemActiveFg : tokens().textSecondary}
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 12.5,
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
                      color: tokens().accentFg,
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
      <If when={isGuestSpace()}>
        <View testID="team-guest-sidebar" style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 8, gap: 10 }}>
          <View style={{ padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceCard, borderWidth: 1, borderColor: tokens().borderSubtle, gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().accentBg }}>
              {tr("team.guest.portalTitle")}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`${tr("team.guest.projects")}: ${guestSpacePreview()?.projects.length ?? 0}`}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`${tr("team.guest.issues")}: ${guestSpacePreview()?.issues.length ?? 0}`}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`${tr("team.guest.notices")}: ${guestSpacePreview()?.notices.length ?? 0}`}
            </Text>
          </View>
        </View>
      </If>

      <If when={!isGuestSpace()}>
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <View style={{ paddingHorizontal: 12, paddingBottom: 6, gap: 4 }}>
            <Button
              testID="team-search-btn"
              onPress={() => openCommandPalette()}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{
                height: 28,
                paddingHorizontal: 10,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                <Icon name="search" size={13} color={tokens().textTertiary} />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 12,
                    color: tokens().textTertiary,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {tr("cmdPalette.quickJump")}
                </Text>
              </View>
              <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textTertiary }}>⌘K</Text>
            </Button>

            <Button
              testID="team-sidebar-new-issue-btn"
              onPress={() => triggerTeamNewIssue()}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{
                height: 28,
                paddingHorizontal: 10,
                borderRadius: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="circle-plus" size={15} color={tokens().textSecondary} />
                <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>
                  {tr("team.newIssue")}
                </Text>
              </View>
              <View
                style={{
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textTertiary }}>C</Text>
              </View>
            </Button>
          </View>

          <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 12, paddingBottom: 6, gap: 8 }}>
            <If when={pinnedTeamItems().length > 0}>
              <View style={{ gap: 2 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textTertiary, paddingHorizontal: 10 }}>
                  {tr("solo.pinned")}
                </Text>
                <Each of={pinnedTeamItems()} key={(p) => p.id}>
                  {(p) => (
                    <Button
                      testID={`team-pin-nav-${p().id}`}
                      onPress={() => {
                        void openIssue(p().id);
                        activeTeamNav.set("issues");
                      }}
                      hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                      style={{
                        height: 30,
                        paddingHorizontal: 10,
                        borderRadius: 15,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Icon name="pin" size={12} color={tokens().warning} />
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 12,
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {`${p().identifier} ${p().title}`}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>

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
          </Scroll>

          <View
            style={{
              paddingHorizontal: 12,
              paddingTop: 6,
              paddingBottom: 4,
              borderTopWidth: 1,
              borderColor: tokens().borderSubtle,
              gap: 2,
            }}
          >
            {renderNavList(FOOTER_NAV)}
          </View>
        </View>
      </If>

      <View style={{ paddingHorizontal: 22, paddingVertical: 4 }}>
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
    </View>
  );
}
