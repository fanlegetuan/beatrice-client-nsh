/**
 * Team left sidebar navigation (`M6:team/TeamLayout` + `PinnedNav`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/TeamLayout.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/NavBits.tsx`
 *   - Top quick row: New Issue (`SquarePen`, `C` keycap) followed by Search (`Search`, `⌘K`/`Ctrl+K`)
 *   - 32px (`h-8`) rounded-full pill rows (`px-3`, `gap-2.5`, 15px icons) with inverted `TeamUnreadBadge`
 *   - Collapsible `NavGroup` headers (24px `h-6`, persisted `team.nav.closedGroups.v1`, shows active page pill when collapsed)
 *   - Pinned section (`TeamPinnedNav`) directly below primary group (`inbox`/`my-issues`/`chat`) with count badge
 */
import { platform, Scroll, Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpace,
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  credentials,
  openIssue,
  refreshCurrentCredentials,
  sseState,
  teamInbox,
  triggerTeamNewIssue,
} from "../../state/appStore";
import { openCommandPalette } from "../../state/commandPaletteStore";
import { guestSpacePreview } from "../../state/teamP2Store";
import { pinnedTeamItems, teamChats } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamNavPage, TeamPinRecord } from "../../transport/types";
import { TeamUnreadBadge } from "./TeamNavBits";
import { TeamPinnedNav } from "./TeamPinnedNav";
import {
  isTeamNavGroupClosed,
  TEAM_NAV_GROUP_HEADER_HEIGHT,
  TEAM_NAV_ICON_SIZE,
  TEAM_NAV_ROW_GAP,
  TEAM_NAV_ROW_HEIGHT,
  TEAM_NAV_ROW_PX,
  TEAM_NAV_SECTION_GAP,
  toggleTeamNavGroup,
} from "./teamShellModel";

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

function NavGroup(props: {
  groupKey: string;
  label: string;
  current?: string;
  count?: number;
  children: JSX.Element;
}) {
  const tokens = () => activeTheme().tokens;
  const closed = () => isTeamNavGroupClosed(props.groupKey);
  const marked = () => closed() && Boolean(props.current);

  return (
    <View style={{ gap: SPACE["1"] }}>
      <Button
        testID={`team-nav-group-${props.groupKey}`}
        onPress={() => void toggleTeamNavGroup(props.groupKey)}
        hoverStyle={
          marked()
            ? undefined
            : { backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }
        }
        style={{
          height: TEAM_NAV_GROUP_HEADER_HEIGHT,
          paddingHorizontal: TEAM_NAV_ROW_PX,
          borderRadius: RADIUS.full,
          borderWidth: 1,
          borderColor: marked()
            ? themeColor("sidebar-item-active-border", tokens().borderDefault)
            : "transparent",
          backgroundColor: marked()
            ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
            : "transparent",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
        }}
      >
        <Text
          style={{
            fontSize: FONT.sm,
            fontWeight: WEIGHT.medium,
            color: marked()
              ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
              : themeColor("sidebar-list-muted", tokens().textTertiary),
          }}
        >
          {props.label}
        </Text>
        <Icon
          name={closed() ? "chevron-right" : "chevron-down"}
          size={13}
          strokeWidth={2}
          color={
            marked()
              ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
              : themeColor("sidebar-list-muted", tokens().textTertiary)
          }
        />
        <View style={{ flex: 1, minWidth: 0 }} />
        <If when={marked()}>
          <Text
            style={{
              maxWidth: 110,
              fontSize: FONT.xs,
              fontWeight: WEIGHT.normal,
              color: themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.current ?? ""}
          </Text>
        </If>
        <If when={!marked() && props.count !== undefined}>
          <Text
            style={{
              fontSize: FONT.xs,
              color: themeColor("sidebar-list-muted", tokens().textTertiary),
            }}
          >
            {String(props.count ?? 0)}
          </Text>
        </If>
      </Button>
      <If when={!closed()}>
        <View style={{ gap: SPACE["0.5"] }}>{props.children}</View>
      </If>
    </View>
  );
}

/** Team mode left sidebar navigation inside SidebarShell, aligned with upstream TeamLayout.tsx. */
export function TeamSidebarContent() {
  const tokens = () => activeTheme().tokens;
  const isMac = () => platform.os === "macos";
  const unreadInboxCount = () => teamInbox().filter((item) => item.unread).length;
  const unreadChatCount = () => teamChats().reduce((sum, c) => sum + Math.max(0, Number(c.unread_count ?? 0)), 0);
  const isGuestSpace = () => activeSpace()?.role === "guest";

  const sseLabel = () => {
    const state = sseState();
    if (state === "open") return tr("team.sse.open");
    if (state === "closed") return tr("team.sse.closed");
    return tr("team.sse.demo");
  };

  const activeIn = (items: ReadonlyArray<{ page: TeamNavPage; icon: IconName }>): string | undefined => {
    const hit = items.find((i) => i.page === activeTeamNav());
    return hit ? tr(`team.nav.${hit.page}`) : undefined;
  };

  const activePinLabel = (): string | undefined => {
    const nav = activeTeamNav();
    if (nav !== "issues" && nav !== "my-issues" && nav !== "inbox") return undefined;
    const pin = pinnedTeamItems().find((p) => p.id === activeIssueId());
    return pin ? pin.title || pin.identifier : undefined;
  };

  function handleSelectPin(pin: TeamPinRecord): void {
    if (pin.item_type === "project") {
      activeTeamNav.set("projects");
      return;
    }
    if (pin.item_type === "view") {
      activeTeamNav.set(pin.view_scope === "my" ? "my-issues" : "issues");
      return;
    }
    void openIssue(pin.id);
    activeTeamNav.set("issues");
  }

  function renderNavList(items: ReadonlyArray<{ page: TeamNavPage; icon: IconName }>) {
    return (
      <Each of={items} key={(item) => item.page}>
        {(item) => {
          const isActive = () => activeTeamNav() === item().page;
          const badgeCount = () => {
            if (item().page === "inbox") return unreadInboxCount();
            if (item().page === "chat") return unreadChatCount();
            return 0;
          };
          return (
            <Button
              testID={`team-nav-${item().page}`}
              onPress={() => activeTeamNav.set(item().page)}
              hoverStyle={
                isActive()
                  ? undefined
                  : { backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }
              }
              style={{
                height: TEAM_NAV_ROW_HEIGHT,
                paddingHorizontal: TEAM_NAV_ROW_PX,
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: isActive()
                  ? themeColor("sidebar-item-active-border", tokens().borderDefault)
                  : "transparent",
                backgroundColor: isActive()
                  ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
                  : "transparent",
                flexDirection: "row",
                alignItems: "center",
                gap: TEAM_NAV_ROW_GAP,
              }}
            >
              <Icon
                name={item().icon}
                size={TEAM_NAV_ICON_SIZE}
                color={
                  isActive()
                    ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
                    : themeColor("sidebar-nav-text", tokens().textSecondary)
                }
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.sm,
                  fontWeight: isActive() ? WEIGHT.medium : WEIGHT.normal,
                  color: isActive()
                    ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
                    : themeColor("sidebar-nav-text", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr(`team.nav.${item().page}`)}
              </Text>
              <TeamUnreadBadge count={badgeCount()} inverted={isActive()} />
            </Button>
          );
        }}
      </Each>
    );
  }

  return (
    <View testID="team-left-sidebar" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <If when={isGuestSpace()}>
        <View
          testID="team-guest-sidebar"
          style={{ flex: 1, paddingHorizontal: SPACE["3"], paddingVertical: SPACE["2"], gap: SPACE["2.5"] }}
        >
          <View
            style={{
              padding: SPACE["2.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
              gap: SPACE["1"],
            }}
          >
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
              {tr("team.guest.portalTitle")}
            </Text>
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.guest.projects")}: ${guestSpacePreview()?.projects.length ?? 0}`}
            </Text>
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.guest.issues")}: ${guestSpacePreview()?.issues.length ?? 0}`}
            </Text>
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.guest.notices")}: ${guestSpacePreview()?.notices.length ?? 0}`}
            </Text>
          </View>
        </View>
      </If>

      <If when={!isGuestSpace()}>
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          {/* Upstream TeamLayout.tsx:454-474: New Issue first, Search second, aligned with Solo sidebar action rows */}
          <View style={{ paddingHorizontal: SPACE["3"], paddingTop: SPACE["1"], paddingBottom: SPACE["1.5"], gap: SPACE["0.5"] }}>
            <Button
              testID="team-sidebar-new-issue-btn"
              onPress={() => triggerTeamNewIssue()}
              hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
              style={{
                height: TEAM_NAV_ROW_HEIGHT,
                paddingHorizontal: TEAM_NAV_ROW_PX,
                borderRadius: RADIUS.full,
                flexDirection: "row",
                alignItems: "center",
                gap: TEAM_NAV_ROW_GAP,
              }}
            >
              <Icon
                name="square-pen"
                size={TEAM_NAV_ICON_SIZE}
                color={themeColor("sidebar-nav-text", tokens().textSecondary)}
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.normal,
                  color: themeColor("sidebar-nav-text", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr("team.newIssue")}
              </Text>
              <View
                style={{
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                  backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["11"],
                    fontWeight: WEIGHT.medium,
                    color: themeColor("sidebar-list-muted", tokens().textTertiary),
                  }}
                >
                  C
                </Text>
              </View>
            </Button>

            <Button
              testID="team-search-btn"
              onPress={() => openCommandPalette()}
              hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
              style={{
                height: TEAM_NAV_ROW_HEIGHT,
                paddingHorizontal: TEAM_NAV_ROW_PX,
                borderRadius: RADIUS.full,
                flexDirection: "row",
                alignItems: "center",
                gap: TEAM_NAV_ROW_GAP,
              }}
            >
              <Icon
                name="search"
                size={TEAM_NAV_ICON_SIZE}
                color={themeColor("sidebar-nav-text", tokens().textSecondary)}
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.normal,
                  color: themeColor("sidebar-nav-text", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr("team.nav.searchTrigger")}
              </Text>
              <View
                style={{
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                  backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["11"],
                    fontWeight: WEIGHT.medium,
                    color: themeColor("sidebar-list-muted", tokens().textTertiary),
                  }}
                >
                  {isMac() ? "⌘K" : "Ctrl+K"}
                </Text>
              </View>
            </Button>
          </View>

          <Scroll
            style={{ flex: 1, minHeight: 0 }}
            contentStyle={{
              paddingHorizontal: SPACE["3"],
              paddingBottom: SPACE["2"],
              gap: TEAM_NAV_SECTION_GAP,
            }}
          >
            <View style={{ gap: SPACE["0.5"] }}>{renderNavList(TOP_NAV)}</View>

            {/* Upstream TeamLayout.tsx:491-501: Pinned sits right beneath primary group */}
            <If when={pinnedTeamItems().length > 0}>
              <NavGroup
                groupKey="pinned"
                label={tr("solo.pinned")}
                current={activePinLabel()}
                count={pinnedTeamItems().length}
              >
                <TeamPinnedNav
                  spaceId={activeSpaceId()}
                  pins={pinnedTeamItems()}
                  activeIssueId={activeIssueId()}
                  activeNavPage={activeTeamNav()}
                  mode={connectionMode()}
                  creds={credentials()}
                  refreshToken={refreshCurrentCredentials}
                  onSelectPin={handleSelectPin}
                  onPinsChange={(next) => pinnedTeamItems.set(next)}
                />
              </NavGroup>
            </If>

            <NavGroup groupKey="work" label={tr("team.group.work")} current={activeIn(WORK_NAV)}>
              <View style={{ gap: SPACE["0.5"] }}>{renderNavList(WORK_NAV)}</View>
            </NavGroup>

            <NavGroup groupKey="aiTeam" label={tr("team.group.aiTeam")} current={activeIn(AI_TEAM_NAV)}>
              <View style={{ gap: SPACE["0.5"] }}>{renderNavList(AI_TEAM_NAV)}</View>
            </NavGroup>
          </Scroll>

          <View
            style={{
              paddingHorizontal: SPACE["3"],
              paddingTop: SPACE["2"],
              paddingBottom: SPACE["1"],
              borderTopWidth: 1,
              borderColor: themeColor("sidebar-border", tokens().borderSubtle),
              gap: SPACE["0.5"],
            }}
          >
            {renderNavList(FOOTER_NAV)}
          </View>
        </View>
      </If>

      <View style={{ paddingHorizontal: 20, paddingVertical: SPACE["1"] }}>
        <Text
          testID="team-sse-badge"
          style={{
            fontSize: FONT["11"],
            color:
              sseState() === "closed"
                ? themeColor("warning-fg", tokens().warning)
                : themeColor("card-status-done", tokens().success),
          }}
        >
          {sseLabel()}
        </Text>
      </View>
    </View>
  );
}
