import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  createAutopilotInSpace,
  credentials,
  refreshCurrentCredentials,
  toggleAutopilotInSpace,
  triggerAutopilotInSpace,
} from "../../state/appStore";
import { spaceAutopilots, spaceUsageOverview } from "../../state/teamStore";
import {
  autopilotRunsById,
  cronPreviewList,
  openAutopilotDetailAction,
  replayAutopilotRunAction,
  runCronPreviewAction,
  selectedAutopilotDetailId,
  stopAutopilotRunAction,
} from "../../state/teamWaveCStore";
import { loadSpaceUsageOverviewAction } from "../../state/teamP1Store";
import { employeeRunCounts } from "../../state/settingsWaveDStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme } from "../../theme/themeStore";
import { TeamUsageErrorsPanel } from "./EmployeeP1AndUsageErrorsPanels";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";

/** Team Autopilots (create, trigger, runs stop/replay, cron preview) and Team Space Usage & Errors Dashboard. */
export function TeamAutopilotsUsageView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const newApName = signal("");
  const newApCron = signal("0 10 * * *");
  const usageSubTab = signal<"usage" | "errors">("usage");
  const activeAutopilot = () =>
    spaceAutopilots().find((a) => a.id === selectedAutopilotDetailId()) ?? null;

  async function handleCreateAutopilot(): Promise<void> {
    if (!newApName().trim()) return;
    await createAutopilotInSpace(newApName(), newApCron());
    newApName.set("");
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={activeTeamNav() === "autopilots"}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-new-autopilot-name"
                value={newApName()}
                placeholder={tr("team.newAutopilotPlaceholder")}
                onChange={({ value }) => newApName.set(value)}
                style={props.inputStyle()}
              />
            </View>
            <View style={{ width: 130 }}>
              <Input
                testID="team-new-autopilot-cron"
                value={newApCron()}
                placeholder="0 10 * * *"
                onChange={({ value }) => newApCron.set(value)}
                style={props.inputStyle()}
              />
            </View>
            <Button
              testID="team-cron-preview-btn"
              onPress={() => {
                const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                if (!sp) return;
                void runCronPreviewAction({
                  mode: connectionMode(),
                  creds: credentials(),
                  spaceId: sp,
                  cron: newApCron(),
                  refreshToken: refreshCurrentCredentials,
                });
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("team.cronPreview")}</Text>
            </Button>
            <Button
              testID="team-new-autopilot-submit"
              onPress={() => {
                void handleCreateAutopilot();
              }}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
                {tr("team.newAutopilot")}
              </Text>
            </Button>
          </View>

          <If when={cronPreviewList().length > 0}>
            <View
              testID="team-cron-preview-box"
              style={{
                padding: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                gap: 3,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().info }}>
                {tr("team.cronPreviewNext")}
              </Text>
              <Each of={cronPreviewList()} key={(ts) => ts}>
                {(ts) => <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{`• ${ts()}`}</Text>}
              </Each>
            </View>
          </If>
        </View>

        <View testID="team-autopilots-list" style={{ gap: 10 }}>
          <Each of={spaceAutopilots()} key={(ap) => ap.id}>
            {(ap) => (
              <View
                testID={`team-autopilot-${ap().id}`}
                style={{
                  ...props.cardStyle(),
                  borderColor:
                    selectedAutopilotDetailId() === ap().id ? tokens().accentBg : tokens().borderSubtle,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {ap().name}
                  </Text>
                  <Text style={{ fontSize: 14, color: tokens().textSecondary }}>
                    {`cron: ${ap().schedule} · ${ap().employee_name} · ${ap().last_run_status}`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Button
                    testID={`team-autopilot-detail-btn-${ap().id}`}
                    onPress={() => {
                      void openAutopilotDetailAction(
                        connectionMode(),
                        credentials(),
                        ap().id,
                        refreshCurrentCredentials,
                      );
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("team.runs")}</Text>
                  </Button>
                  <Button
                    testID={`team-autopilot-run-${ap().id}`}
                    onPress={() => {
                      void triggerAutopilotInSpace(ap().id);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="play" size={11} color={tokens().textPrimary} />
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>触发</Text>
                  </Button>
                  <AppSwitch
                    testID={`autopilot-switch-${ap().id}`}
                    accessibilityLabel={ap().name}
                    checked={ap().enabled}
                    onChange={(checked) => {
                      void toggleAutopilotInSpace(ap().id, checked);
                    }}
                  />
                </View>
              </View>
            )}
          </Each>
        </View>

        <If when={activeAutopilot()}>
          {(ap) => {
            const runs = () => autopilotRunsById()[ap().id] ?? [];
            return (
              <View testID="team-autopilot-detail-panel" style={{ ...props.cardStyle(), gap: 8 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                  {`${ap().name} · ${tr("team.runs")} (${runs().length})`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                  {`手动触发端点: POST /team/v1/autopilots/${ap().id}/trigger`}
                </Text>
                <Each of={runs()} key={(r) => r.id}>
                  {(run) => (
                    <View
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                          {`${run().id} · ${run().status} · ${run().started_at}`}
                        </Text>
                        <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{run().summary}</Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 4 }}>
                        <If when={run().status === "running"}>
                          <Button
                            testID={`team-ap-stop-${run().id}`}
                            onPress={() => {
                              void stopAutopilotRunAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                autopilotId: ap().id,
                                runId: run().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }}
                            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: tokens().destructive }}
                          >
                            <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("solo.stop")}</Text>
                          </Button>
                        </If>
                        <Button
                          testID={`team-ap-replay-${run().id}`}
                          onPress={() => {
                            void replayAutopilotRunAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              autopilotId: ap().id,
                              runId: run().id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                        >
                          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.replay")}</Text>
                        </Button>
                      </View>
                    </View>
                  )}
                </Each>
                <SpaceSettingsAndTemplateP2Controls mode="autopilot" targetId={ap().id} />
              </View>
            );
          }}
        </If>
      </If>

      <If when={activeTeamNav() === "usage"}>
        <View testID="team-usage-panel" style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Button
              testID="team-usage-subtab-usage"
              onPress={() => {
                usageSubTab.set("usage");
                const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                if (!sp) return;
                void loadSpaceUsageOverviewAction(
                  connectionMode(),
                  credentials(),
                  sp,
                  30,
                  refreshCurrentCredentials,
                );
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: usageSubTab() === "usage" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: usageSubTab() === "usage" ? tokens().accentSoft : tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("team.p1.usageTab")}
              </Text>
            </Button>
            <Button
              testID="team-usage-subtab-errors"
              onPress={() => {
                usageSubTab.set("errors");
                const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                if (!sp) return;
                void loadSpaceUsageOverviewAction(
                  connectionMode(),
                  credentials(),
                  sp,
                  30,
                  refreshCurrentCredentials,
                );
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: usageSubTab() === "errors" ? tokens().destructive : tokens().borderSubtle,
                backgroundColor: usageSubTab() === "errors" ? tokens().surfaceElevated : tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: usageSubTab() === "errors" ? tokens().destructive : tokens().textPrimary }}>
                {tr("team.p1.errorsTab")}
              </Text>
            </Button>
          </View>

          <If when={usageSubTab() === "errors"}>
            <TeamUsageErrorsPanel />
          </If>

          <If when={usageSubTab() === "usage"}>
            <If when={spaceUsageOverview()}>
              {(ov) => (
              <>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 13, color: tokens().textTertiary }}>总运行次数</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().textPrimary }}>
                      {String(ov().totalRuns)}
                    </Text>
                  </View>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 13, color: tokens().textTertiary }}>成功完成</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().success }}>
                      {String(ov().completedRuns)}
                    </Text>
                  </View>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 13, color: tokens().textTertiary }}>活跃数字员工</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().accentBg }}>
                      {String(ov().activeEmployees)}
                    </Text>
                  </View>
                </View>

                <View style={props.cardStyle()}>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                    数字员工运行分布
                  </Text>
                  <Each of={ov().employeeActivity} key={(e) => e.employeeId}>
                    {(emp) => {
                      const pct = () =>
                        ov().totalRuns > 0 ? Math.min(100, (emp().runs / ov().totalRuns) * 100) : 0;
                      return (
                        <View style={{ gap: 4 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                            <Text style={{ fontSize: 14, color: tokens().textPrimary }}>
                              {emp().employeeName}
                            </Text>
                            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                              {`${emp().runs} runs`}
                            </Text>
                          </View>
                          <View style={{ height: 6, borderRadius: 3, backgroundColor: tokens().borderSubtle, flexDirection: "row" }}>
                            <View style={{ flexGrow: Math.max(1, pct()), height: 6, borderRadius: 3, backgroundColor: tokens().accentBg }} />
                            <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 6 }} />
                          </View>
                        </View>
                      );
                    }}
                  </Each>
                </View>

                <If when={employeeRunCounts().length > 0}>
                  <View testID="team-usage-run-counts" style={props.cardStyle()}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {tr("team.usage.runCounts30d")}
                    </Text>
                    <Each of={employeeRunCounts()} key={(c) => c.employee_id}>
                      {(rc) => {
                        const maxCount = () =>
                          Math.max(1, ...employeeRunCounts().map((x) => x.run_count));
                        const pct = () => Math.round((rc().run_count / maxCount()) * 100);
                        return (
                          <View style={{ gap: 3 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 14, color: tokens().textPrimary }}>
                                {resolveActorName(activeSpaceId(), "employee", rc().employee_id, rc().employee_id)}
                              </Text>
                              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                                {`${rc().run_count} / 30d`}
                              </Text>
                            </View>
                            <View style={{ height: 6, borderRadius: 3, backgroundColor: tokens().borderSubtle, flexDirection: "row" }}>
                              <View style={{ flexGrow: Math.max(1, pct()), height: 6, borderRadius: 3, backgroundColor: tokens().info }} />
                              <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 6 }} />
                            </View>
                          </View>
                        );
                      }}
                    </Each>
                  </View>
                </If>
              </>
            )}
            </If>
          </If>
        </View>
      </If>
    </View>
  );
}
