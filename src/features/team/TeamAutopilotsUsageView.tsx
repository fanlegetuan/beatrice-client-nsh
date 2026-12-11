import { Text, View, signal } from "nsh";
import { Button, Input, Switch } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeTeamNav,
  createAutopilotInSpace,
  toggleAutopilotInSpace,
  triggerAutopilotInSpace,
} from "../../state/appStore";
import { spaceAutopilots, spaceUsageOverview } from "../../state/teamStore";
import { activeTheme } from "../../theme/themeStore";

/** Team Autopilots (with create & manual trigger) and Team Space Usage Overview. */
export function TeamAutopilotsUsageView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const newApName = signal("");
  const newApCron = signal("0 10 * * *");

  async function handleCreateAutopilot(): Promise<void> {
    if (!newApName().trim()) return;
    await createAutopilotInSpace(newApName(), newApCron());
    newApName.set("");
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={activeTeamNav() === "autopilots"}>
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
            testID="team-new-autopilot-submit"
            onPress={() => {
              void handleCreateAutopilot();
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newAutopilot")}
            </Text>
          </Button>
        </View>

        <View testID="team-autopilots-list" style={{ gap: 10 }}>
          <Each of={spaceAutopilots()} key={(ap) => ap.id}>
            {(ap) => (
              <View
                testID={`team-autopilot-${ap().id}`}
                style={{
                  ...props.cardStyle(),
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {ap().name}
                  </Text>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {`cron: ${ap().schedule} · ${ap().employee_name} · ${ap().last_run_status}`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Button
                    testID={`team-autopilot-run-${ap().id}`}
                    onPress={() => {
                      void triggerAutopilotInSpace(ap().id);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 7,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="play" size={11} color={tokens().textPrimary} />
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>触发</Text>
                  </Button>
                  <Switch
                    testID={`autopilot-switch-${ap().id}`}
                    accessibilityLabel={ap().name}
                    checked={ap().enabled}
                    onChange={({ checked }) => {
                      void toggleAutopilotInSpace(ap().id, checked);
                    }}
                    trackStyle={{
                      width: 40,
                      height: 22,
                      borderRadius: 11,
                      padding: 2,
                      backgroundColor: ap().enabled ? tokens().success : tokens().surfaceChip,
                      justifyContent: "center",
                      alignItems: ap().enabled ? "flex-end" : "flex-start",
                    }}
                    thumbStyle={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#ffffff" }}
                  />
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={activeTeamNav() === "usage"}>
        <View testID="team-usage-panel" style={{ gap: 14 }}>
          <If when={spaceUsageOverview()}>
            {(ov) => (
              <>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>总运行次数</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().textPrimary }}>
                      {String(ov().totalRuns)}
                    </Text>
                  </View>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>成功完成</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().success }}>
                      {String(ov().completedRuns)}
                    </Text>
                  </View>
                  <View style={{ ...props.cardStyle(), minWidth: 160 }}>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>活跃数字员工</Text>
                    <Text style={{ fontSize: 22, fontWeight: "700", color: tokens().accentBg }}>
                      {String(ov().activeEmployees)}
                    </Text>
                  </View>
                </View>

                <View style={props.cardStyle()}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                    数字员工运行分布
                  </Text>
                  <Each of={ov().employeeActivity} key={(e) => e.employeeId}>
                    {(emp) => {
                      const pct = () =>
                        ov().totalRuns > 0 ? Math.min(100, (emp().runs / ov().totalRuns) * 100) : 0;
                      return (
                        <View style={{ gap: 4 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                              {emp().employeeName}
                            </Text>
                            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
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
              </>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
