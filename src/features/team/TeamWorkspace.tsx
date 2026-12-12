import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpace,
  activeSpaceId,
  activeTeamNav,
  archiveTeamInbox,
  connectionMode,
  credentials,
  leftSidebarCollapsed,
  openIssue,
  refreshCurrentCredentials,
  rightSidebarOpen,
  teamError,
  teamInbox,
} from "../../state/appStore";
import { inboxFilter } from "../../state/teamStore";
import {
  guestSpacePreview,
  manageInboxP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  snoozeIssueInboxAction,
} from "../../state/teamP2Store";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { EmployeeChatView } from "./EmployeeChatView";
import { IssueDetailPane } from "./IssueDetailPane";
import { IssuesBoardView } from "./IssuesBoardView";
import { InboxArchivedP2Panel } from "./IssueP2Panels";
import { TeamDirectoryViews } from "./TeamDirectoryViews";
import { TeamSpaceSettingsView } from "./TeamSpaceSettingsView";

/** Dedicated Guest Space portal rendered when activeSpace()?.role === "guest". */
function GuestSpaceView() {
  const tokens = () => activeTheme().tokens;
  const spId = () => activeSpaceId();
  const data = () => guestSpacePreview();

  return (
    <Scroll testID="team-guest-space-view" style={{ flex: 1, minHeight: 0, padding: 18 }}>
      <View style={{ gap: 14, maxWidth: 920 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {`${activeSpace()?.name ?? ""} · ${tr("team.guest.portalTitle")}`}
            </Text>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
              {tr("team.guest.portalSubtitle")}
            </Text>
          </View>
          <Button
            testID="guest-space-refresh-btn"
            onPress={() => {
              const id = spId();
              if (!id) return;
              void manageSquadSkillTemplateSpaceP2Action(
                connectionMode(),
                credentials(),
                { kind: "guest-portal-load", spaceId: id },
                refreshCurrentCredentials,
              );
            }}
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentBg }}>
              {tr("common.refresh")}
            </Text>
          </Button>
        </View>

        <View
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("team.guest.projects")} (${data()?.projects.length ?? 0})`}
          </Text>
          <Each of={data()?.projects ?? []} key={(p) => p.id}>
            {(proj) => (
              <View style={{ padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceElevated, gap: 2 }}>
                <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                  {proj().title}
                </Text>
                <If when={Boolean(proj().description)}>
                  <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{proj().description}</Text>
                </If>
              </View>
            )}
          </Each>
        </View>

        <View
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("team.guest.issues")} (${data()?.issues.length ?? 0})`}
          </Text>
          <Each of={data()?.issues ?? []} key={(iss) => iss.id}>
            {(iss) => (
              <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
                <Text style={{ fontSize: 14, color: tokens().textPrimary }}>
                  {`${iss().identifier} · ${iss().title}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{iss().status}</Text>
              </View>
            )}
          </Each>
        </View>

        <View
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("team.guest.notices")} (${data()?.notices.length ?? 0})`}
          </Text>
          <Each of={data()?.notices ?? []} key={(n) => n.id}>
            {(notice) => (
              <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
                <Text style={{ fontSize: 14, color: tokens().textPrimary }}>{notice().title}</Text>
                <Text style={{ fontSize: 12, color: notice().read ? tokens().textTertiary : tokens().accentBg }}>
                  {notice().read ? tr("team.guest.read") : tr("team.p2.unread")}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </View>
    </Scroll>
  );
}

/** Team workspace main pane: slim 46px ContentHeader + active Team route content (or GuestSpaceView for guests). */
export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;
  const mutedUndoByInboxId = signal<Record<string, string | null | undefined>>({});
  const isGuestSpace = () => activeSpace()?.role === "guest";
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
                borderRadius: 8,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="panel-left" size={15} color={tokens().textSecondary} />
            </Button>
          </If>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {isGuestSpace() ? tr("team.guest.portalTitle") : tr(`team.nav.${activeTeamNav()}`)}
          </Text>
          <If when={activeSpace()}>
            {(sp) => (
              <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{sp().name}</Text>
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
            borderRadius: 8,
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
            <Text style={{ fontSize: 14, color: tokens().destructive }}>{err()}</Text>
          </View>
        )}
      </If>

      <If when={isGuestSpace()}>
        <GuestSpaceView />
      </If>

      <If when={!isGuestSpace()}>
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
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textSecondary }}>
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
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.inbox.all")}</Text>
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
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.inbox.unread")}</Text>
                    </Button>
                  </View>
                </View>
                <Scroll style={{ flex: 1, minHeight: 0 }}>
                  <View style={{ gap: 6 }}>
                    <Each of={visibleInbox()} key={(entry) => entry.issue_id}>
                      {(entry) => {
                        const hasMuteUndo = () =>
                          Object.prototype.hasOwnProperty.call(mutedUndoByInboxId(), entry().id);
                        return (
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
                                  <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().accentBg }}>
                                    {entry().identifier}
                                  </Text>
                                  <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                                    {entry().status_name}
                                  </Text>
                                </View>
                                <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                                  {entry().title}
                                </Text>
                                <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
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
                            <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap" }}>
                              <Button
                                testID={`team-inbox-snooze-${entry().issue_id}`}
                                onPress={async () => {
                                  const until = new Date(Date.now() + 86_400_000).toISOString();
                                  await snoozeIssueInboxAction(
                                    connectionMode(),
                                    credentials(),
                                    entry().issue_id,
                                    until,
                                    refreshCurrentCredentials,
                                  );
                                  showToast({ title: tr("team.p2.snoozed24h"), tone: "info" });
                                }}
                                style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                              >
                                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("team.p2.snooze24h")}</Text>
                              </Button>
                              <Button
                                testID={`team-inbox-unread-${entry().issue_id}`}
                                onPress={async () => {
                                  await manageInboxP2Action(
                                    connectionMode(),
                                    credentials(),
                                    { kind: "unread", inboxId: entry().id },
                                    refreshCurrentCredentials,
                                  );
                                  teamInbox.set(
                                    teamInbox().map((it) => (it.id === entry().id ? { ...it, unread: true } : it)),
                                  );
                                }}
                                style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                              >
                                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("team.p2.unread")}</Text>
                              </Button>
                              <Button
                                testID={`team-inbox-mute-${entry().issue_id}`}
                                onPress={async () => {
                                  const res = await manageInboxP2Action(
                                    connectionMode(),
                                    credentials(),
                                    { kind: "unsubscribe-archive", inboxId: entry().id, scope: "issue" },
                                    refreshCurrentCredentials,
                                  );
                                  mutedUndoByInboxId.set({
                                    ...mutedUndoByInboxId(),
                                    [entry().id]: res.unsubscribed_at ?? null,
                                  });
                                  showToast({ title: tr("team.p2.mutedArchived"), tone: "info" });
                                }}
                                style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                              >
                                <Text style={{ fontSize: 11, color: tokens().warning }}>{tr("team.p2.mute")}</Text>
                              </Button>
                              <If when={hasMuteUndo()}>
                                <Button
                                  onPress={async () => {
                                    const ts = mutedUndoByInboxId()[entry().id] ?? null;
                                    await manageInboxP2Action(
                                      connectionMode(),
                                      credentials(),
                                      { kind: "undo-unsubscribe", inboxId: entry().id, unsubscribedAt: ts },
                                      refreshCurrentCredentials,
                                    );
                                    const next = { ...mutedUndoByInboxId() };
                                    delete next[entry().id];
                                    mutedUndoByInboxId.set(next);
                                  }}
                                  style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                                >
                                  <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.undo")}</Text>
                                </Button>
                              </If>
                            </View>
                          </View>
                        );
                      }}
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
      </If>
    </View>
  );
}
