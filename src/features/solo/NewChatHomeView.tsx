import { effect, platform, Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { BrandLockup } from "../../components/BrandLockup";
import { Icon, type IconName } from "../../components/Icon";
import { shouldHideContentHeader } from "../../components/layout/chromeLayoutModel";
import { InvisibleWindowDragStrip } from "../../components/layout/windowDrag";
import { GoalIndicator } from "../../components/new-chat/GoalIndicator";
import { HomeUsageDashboard } from "../../components/new-chat/HomeUsageDashboard";
import {
  buildUsageHistoryPayloadFromSources,
  localDayKey,
} from "../../components/new-chat/usageDashboardModel";
import { tr } from "../../i18n";
import {
  activeSession,
  activeWorkspace,
  authBusy,
  composerDraft,
  connectionMode,
  credentials,
  leftSidebarCollapsed,
  leftSidebarRail,
  pauseSessionGoal,
  refreshCurrentCredentials,
  resumeSessionGoal,
  setSessionGoal,
  workspaces,
} from "../../state/appStore";
import {
  homeUsageDashboardCollapsed,
  homeUsageDashboardEnabled,
  homeUsageDashboardRefreshing,
  setHomeUsageDashboardCollapsed,
} from "../../state/m3Store";
import {
  homeUsageDashboardLoaded,
  personalUsageHistoryRows,
  refreshHomeUsageDashboardAction,
} from "../../state/p2NodeStore";
import { operatorUsageRecords } from "../../state/settingsWaveDStore";
import { openEditGoalDialog } from "../../state/soloInteractionStore";
import { activeTheme } from "../../theme/themeStore";
import { DEMO_FIXED_TS } from "../../transport/mockScenario";
import { BeatriceComposer } from "./BeatriceComposer";

const HOME_SUGGESTIONS: ReadonlyArray<{
  icon: IconName;
  labelKey: string;
  promptKey: string;
}> = [
  { icon: "book-open", labelKey: "solo.suggestions.arch", promptKey: "solo.suggestions.archPrompt" },
  { icon: "git-compare", labelKey: "solo.suggestions.diff", promptKey: "solo.suggestions.diffPrompt" },
  { icon: "terminal", labelKey: "solo.suggestions.tests", promptKey: "solo.suggestions.testsPrompt" },
  { icon: "server", labelKey: "solo.suggestions.ssh", promptKey: "solo.suggestions.sshPrompt" },
];

/** Beatrice New Chat / Empty Session home screen mirroring NewMakerDraftRoute + HomeUsageDashboard. */
export function NewChatHomeView() {
  const tokens = () => activeTheme().tokens;

  // Fetch 140-day usage window once Real-mode login & account preference hydration complete
  // (upstream useUsageHistory.ts:13-17), respecting persisted collapsed/enabled preferences.
  let lastFetchKey = "";
  effect(() => {
    const mode = connectionMode();
    const creds = credentials();
    const collapsed = homeUsageDashboardCollapsed();
    const ready = !authBusy() && workspaces().length > 0;
    if (!homeUsageDashboardEnabled() || mode !== "real" || !creds || collapsed || !ready) return;
    const key = `${creds.userId}|${creds.nodeId}|expanded`;
    if (key === lastFetchKey && homeUsageDashboardLoaded()) return;
    lastFetchKey = key;
    void refreshHomeUsageDashboardAction(mode, creds, refreshCurrentCredentials);
  });

  const usageHistory = () => {
    const histRows = personalUsageHistoryRows();
    const opRows = operatorUsageRecords();
    const isDemo = connectionMode() === "demo";
    if (!isDemo && !homeUsageDashboardLoaded() && histRows.length === 0 && opRows.length === 0) {
      return null;
    }
    return buildUsageHistoryPayloadFromSources({
      historyRows: histRows,
      operatorRecords: opRows,
      todayKey: isDemo ? localDayKey(DEMO_FIXED_TS) : localDayKey(),
    });
  };

  const needsInvisibleDragStrip = () =>
    shouldHideContentHeader({
      isMac: platform.os === "macos",
      sidebarVisible: !leftSidebarCollapsed() && !leftSidebarRail(),
      hasHeaderContent: false,
      rightSidebarAvailable: true,
    });

  return (
    <View style={{ flex: 1, minHeight: 0, width: "100%", position: "relative" }}>
      <If when={needsInvisibleDragStrip()}>
        <InvisibleWindowDragStrip />
      </If>
      <Scroll style={{ flex: 1, minHeight: 0, width: "100%" }}>
        <View
          testID="solo-home-view"
          style={{
            width: "100%",
            minHeight: "100%",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 28,
          paddingVertical: 32,
          gap: 20,
        }}
      >
        <View style={{ alignItems: "center", gap: 10 }}>
          <BrandLockup testID="home-brand-lockup" />
          <Text style={{ fontSize: 14, color: tokens().textSecondary }}>
            {activeWorkspace()
              ? `${tr("solo.homeSubtitle")} (${activeWorkspace()!.rootUri})`
              : tr("solo.homeSubtitle")}
          </Text>
        </View>

        <View style={{ width: "100%", maxWidth: 780, gap: 8 }}>
          <GoalIndicator
            sessionId={() => activeSession()?.id ?? ""}
            goal={() => activeSession()?.goal}
            onEdit={() => {
              const sid = activeSession()?.id;
              if (sid) openEditGoalDialog(sid);
            }}
            onPause={() => {
              const sid = activeSession()?.id;
              if (sid) pauseSessionGoal(sid);
            }}
            onResume={() => {
              const sid = activeSession()?.id;
              if (sid) resumeSessionGoal(sid);
            }}
            onClear={() => {
              const sid = activeSession()?.id;
              if (sid) setSessionGoal(sid, null);
            }}
          />
          <BeatriceComposer variant="home" />
        </View>

        <View
          style={{
            width: "100%",
            maxWidth: 780,
            alignItems: "flex-start",
            gap: 4,
          }}
        >
          <Each of={HOME_SUGGESTIONS} key={(item) => item.labelKey}>
            {(item, index) => (
              <Button
                testID={`home-suggestion-${index()}`}
                onPress={() => composerDraft.set(tr(item().promptKey))}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  height: 34,
                  paddingHorizontal: 12,
                  borderRadius: 17,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Icon name={item().icon} size={15} color={tokens().textSecondary} />
                <Text style={{ fontSize: 14, color: tokens().textSecondary }}>
                  {tr(item().labelKey)}
                </Text>
              </Button>
            )}
          </Each>
        </View>

        <If when={homeUsageDashboardEnabled()}>
          <View style={{ width: "100%", maxWidth: 780 }}>
            <HomeUsageDashboard
              history={usageHistory}
              collapsed={homeUsageDashboardCollapsed}
              refreshing={homeUsageDashboardRefreshing}
              onToggleCollapsed={() => {
                const nextCollapsed = !homeUsageDashboardCollapsed();
                setHomeUsageDashboardCollapsed(nextCollapsed);
                if (!nextCollapsed && connectionMode() === "real" && credentials()) {
                  void refreshHomeUsageDashboardAction(
                    connectionMode(),
                    credentials(),
                    refreshCurrentCredentials,
                  );
                }
              }}
            />
          </View>
        </If>
      </View>
    </Scroll>
    </View>
  );
}
