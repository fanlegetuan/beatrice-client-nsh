import { Text, View, effect } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { ContentHeader } from "../../components/layout/ContentHeader";
import { FadeSwitcher } from "../../components/layout/FadeSwitcher";
import { ShellBanners } from "../../components/layout/ShellBanners";
import { rightSidebarDetached } from "../../components/layout/sidebarWindowModel";
import { WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { tr } from "../../i18n";
import {
  activeSpace,
  activeTeamNav,
  appMode,
  connectionMode,
  credentials,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  refreshCurrentCredentials,
  rightSidebarOpen,
  spaces,
  teamError,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { fetchTeamMeSettings } from "../../transport/teamP1Client";
import { EmployeeChatView } from "./EmployeeChatView";
import { IssueDetailPane } from "./IssueDetailPane";
import { IssuesBoardView } from "./IssuesBoardView";
import { TeamDirectoryViews } from "./TeamDirectoryViews";
import { TeamGuestPortalView } from "./TeamGuestPortalView";
import { TeamInboxPane } from "./TeamInboxPane";
import {
  needsTeamOnboarding,
  openTeamOnboarding,
  teamMeOnboardedAt,
  teamOnboardingOpen,
} from "./teamOnboardingModel";
import { TEAM_COMPACT_SWITCHER_WIDTH } from "./teamShellModel";
import { TeamSpaceSettingsView } from "./TeamSpaceSettingsView";

/** Team workspace main pane (`M6:team/TeamLayout`): 46px ContentHeader + active Team route content (or TeamGuestPortalView). */
export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;
  const isGuestSpace = () => activeSpace()?.role === "guest";

  // Upstream TeamLayout.tsx:362-371: entering Team mode with 0 spaces and never onboarded opens TeamOnboarding.
  effect(() => {
    if (appMode() !== "team" || teamOnboardingOpen()) return;
    if (spaces().length > 0) return;
    const cachedOnboarded = teamMeOnboardedAt();
    if (cachedOnboarded !== undefined) {
      if (needsTeamOnboarding({ onboarded_at: cachedOnboarded }, 0)) {
        openTeamOnboarding("solo");
      }
      return;
    }
    const creds = credentials();
    if (connectionMode() !== "real" || !creds) return;
    let alive = true;
    void fetchTeamMeSettings(creds, refreshCurrentCredentials)
      .then((me) => {
        if (!alive) return;
        teamMeOnboardedAt.set(me.onboarded_at ?? null);
        if (needsTeamOnboarding(me, spaces().length)) {
          openTeamOnboarding("solo");
        }
      })
      .catch((err) => reportSilentError("team.autoOnboardingMe", err));
    return () => {
      alive = false;
    };
  });

  return (
    <View testID="team-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <ContentHeader
        testID="team-content-header"
        sidebarVisible={!leftSidebarCollapsed() && !leftSidebarRail()}
        showCollapsedActions={leftSidebarCollapsed() || leftSidebarRail()}
        isSidebarRail={leftSidebarRail() && !leftSidebarCollapsed()}
        sidebarWidth={leftSidebarWidth()}
        hasHeaderContent
        rightSidebarAvailable={false}
        reserveRightChrome={!(rightSidebarOpen() && !rightSidebarDetached())}
        topRightToggleCount={1}
      >
        {/* Upstream TeamLayout.tsx:147,531: clear compact 28px+4px ModeSwitcher when sidebar is collapsed */}
        <View
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2.5"],
            paddingLeft: leftSidebarCollapsed() ? TEAM_COMPACT_SWITCHER_WIDTH + SPACE["2"] : SPACE["2"],
          }}
        >
          <Text
            style={{
              fontSize: FONT.sm,
              fontWeight: WEIGHT.semibold,
              color: themeColor("text-primary", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {isGuestSpace() ? tr("team.guest.portalTitle") : tr(`team.nav.${activeTeamNav()}`)}
          </Text>
          <If when={activeSpace()}>
            {(sp) => (
              <Text
                style={{
                  fontSize: FONT["13"],
                  color: themeColor("text-tertiary", tokens().textTertiary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {sp().name}
              </Text>
            )}
          </If>
        </View>
      </ContentHeader>

      <ShellBanners />

      <If when={teamError()}>
        {(err) => (
          <View
            style={{
              padding: SPACE["2"],
              backgroundColor: themeColor("error-bg", tokens().surfaceCard),
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("error-fg", tokens().destructive) }}>
              {err()}
            </Text>
          </View>
        )}
      </If>

      <FadeSwitcher
        testID="team-route-fade-switcher"
        routeKey={isGuestSpace() ? "guest" : activeTeamNav()}
      >
        <If when={isGuestSpace()}>
          <TeamGuestPortalView />
        </If>

        <If when={!isGuestSpace()}>
          <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
            <If when={activeTeamNav() === "inbox"}>
              <TeamInboxPane />
            </If>

            <If when={activeTeamNav() === "issues" || activeTeamNav() === "my-issues"}>
              <ResizablePanelGroup
                testID="team-issues-split"
                axis="horizontal"
                handleAccessibilityLabel="Resize issue detail pane"
                handleStyle={{ width: 1, backgroundColor: themeColor("border-default", tokens().borderDefault) }}
                handleThumbStyle={{ width: 3, height: 28, borderRadius: 2, backgroundColor: themeColor("text-tertiary", tokens().textTertiary) }}
                style={{ flex: 1, minHeight: 0, minWidth: 0 }}
              >
                <ResizablePanel minSize={280} style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" }}>
                  <IssuesBoardView />
                </ResizablePanel>
                <ResizablePanel fixed size={300} minSize={260} maxSize={560} style={{ minHeight: 0, minWidth: 0, overflow: "hidden" }}>
                  <IssueDetailPane />
                </ResizablePanel>
              </ResizablePanelGroup>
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
      </FadeSwitcher>
    </View>
  );
}
