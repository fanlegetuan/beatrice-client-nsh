import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { connectionMode, credentials, refreshCurrentCredentials } from "../../state/appStore";
import {
  bindSkillToEmployeeAction,
  employeeBoundSkillsById,
  employeeLocalSkillsById,
  employeeWorkspaceAccessById,
  employeeWorkspaceFiles,
  employeeWorkspacePreview,
  loadEmployeeSkillsAction,
  openEmployeeWorkspaceAction,
  readEmployeeWorkspaceFileAction,
  spaceUsageOverview,
  toggleEmployeeBoundSkillAction,
  toggleEmployeeLocalSkillAction,
  unbindSkillFromEmployeeAction,
} from "../../state/teamP1Store";
import { spaceSkills } from "../../state/teamStore";
import { activeTheme } from "../../theme/themeStore";

/** Employee Detail P1 Extension: Execution Node Workspace browser & Skills Binding panel. */
export function EmployeeWorkspaceAndSkillsPanel(props: { employeeId: string }) {
  const tokens = () => activeTheme().tokens;
  const tab = signal<"workspace" | "skills">("skills");

  const ticket = () => employeeWorkspaceAccessById()[props.employeeId];
  const boundSkills = () => employeeBoundSkillsById()[props.employeeId] ?? [];
  const localSkills = () => employeeLocalSkillsById()[props.employeeId] ?? [];

  return (
    <View
      testID={`team-emp-p1-panel-${props.employeeId}`}
      style={{
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Button
            testID="team-emp-tab-skills"
            onPress={() => {
              tab.set("skills");
              void loadEmployeeSkillsAction(connectionMode(), credentials(), props.employeeId, refreshCurrentCredentials);
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: tab() === "skills" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {`${tr("team.p1.empSkillsBinding")} (${boundSkills().length})`}
            </Text>
          </Button>
          <Button
            testID="team-emp-tab-workspace"
            onPress={() => {
              tab.set("workspace");
              void openEmployeeWorkspaceAction(connectionMode(), credentials(), props.employeeId, refreshCurrentCredentials);
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: tab() === "workspace" ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("team.p1.empWorkspace")}
            </Text>
          </Button>
        </View>
      </View>

      <If when={tab() === "skills"}>
        <View testID="team-emp-skills-section" style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("team.p1.boundTeamSkills")}
          </Text>
          <View style={{ gap: 4 }}>
            <Each of={boundSkills()} key={(s) => s.id}>
              {(sk) => (
                <View
                  testID={`team-emp-bound-skill-${sk().id}`}
                  style={{
                    padding: 7,
                    borderRadius: 6,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                    {sk().name}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <AppSwitch
                      checked={sk().enabled}
                      accessibilityLabel={sk().name}
                      onChange={(enabled) =>
                        void toggleEmployeeBoundSkillAction(
                          connectionMode(),
                          credentials(),
                          props.employeeId,
                          sk().id,
                          enabled,
                          refreshCurrentCredentials,
                        )
                      }
                    />
                    <Button
                      testID={`team-emp-unbind-skill-${sk().id}`}
                      onPress={() =>
                        void unbindSkillFromEmployeeAction(
                          connectionMode(),
                          credentials(),
                          props.employeeId,
                          sk().id,
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ padding: 3 }}
                    >
                      <Icon name="x" size={11} color={tokens().destructive} />
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Each of={spaceSkills().filter((s) => !boundSkills().some((b) => b.id === s.id))} key={(s) => s.id}>
              {(avail) => (
                <Button
                  testID={`team-emp-bind-skill-${avail().id}`}
                  onPress={() => {
                    void bindSkillToEmployeeAction(
                      connectionMode(),
                      credentials(),
                      props.employeeId,
                      avail().id,
                      avail().name,
                      refreshCurrentCredentials,
                    );
                    showToast({ title: `+ ${avail().name}`, tone: "success" });
                  }}
                  style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: tokens().accentSoft }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentBg }}>
                    {`+ ${avail().name}`}
                  </Text>
                </Button>
              )}
            </Each>
          </View>

          <If when={localSkills().length > 0}>
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textSecondary }}>
                {tr("team.p1.localRuntimeSkills")}
              </Text>
              <Each of={localSkills()} key={(s) => s.name}>
                {(ls) => (
                  <View
                    style={{
                      padding: 7,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{ls().name}</Text>
                    <AppSwitch
                      checked={!ls().disabled}
                      accessibilityLabel={ls().name}
                      onChange={(enabled) =>
                        void toggleEmployeeLocalSkillAction(
                          connectionMode(),
                          credentials(),
                          props.employeeId,
                          ls().name,
                          enabled,
                          refreshCurrentCredentials,
                        )
                      }
                    />
                  </View>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>

      <If when={tab() === "workspace"}>
        <View testID="team-emp-workspace-section" style={{ gap: 8 }}>
          <If
            when={ticket()}
            else={
              <Button
                testID="team-emp-workspace-open-btn"
                onPress={() =>
                  void openEmployeeWorkspaceAction(connectionMode(), credentials(), props.employeeId, refreshCurrentCredentials)
                }
                style={{ alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("team.p1.openEmpWorkspace")}
                </Text>
              </Button>
            }
          >
            {(tk) => (
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                  {`Node: ${tk().node.url} · Workspaces: ${tk().workspaces.length}`}
                </Text>
                <View style={{ gap: 4 }}>
                  <Each of={employeeWorkspaceFiles()} key={(f) => f.path}>
                    {(entry) => (
                      <Button
                        testID={`team-emp-ws-file-${entry().name}`}
                        onPress={() => {
                          if (entry().type === "file" && tk().workspaces[0]) {
                            void readEmployeeWorkspaceFileAction(
                              connectionMode(),
                              credentials(),
                              props.employeeId,
                              tk().workspaces[0].name,
                              entry().path,
                              refreshCurrentCredentials,
                            );
                          }
                        }}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 5,
                          borderRadius: 6,
                          backgroundColor: tokens().surfaceElevated,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Icon name={entry().type === "dir" ? "folder" : "file-code"} size={12} color={tokens().textSecondary} />
                        <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{entry().name}</Text>
                      </Button>
                    )}
                  </Each>
                </View>
                <If when={employeeWorkspacePreview()}>
                  {(prev) => (
                    <View style={{ padding: 8, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 3 }}>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().accentBg }}>{prev().path}</Text>
                      <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{prev().content.slice(0, 320)}</Text>
                    </View>
                  )}
                </If>
              </View>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}

/** Team Usage -> Errors tab displaying KPI cards, failure reason mix, per-employee failure rates, and failed run drill-down. */
export function TeamUsageErrorsPanel() {
  const tokens = () => activeTheme().tokens;
  const sortBy = signal<"failed" | "rate">("failed");
  const ov = () => spaceUsageOverview();

  const totalRuns = () => ov().daily.reduce((acc, d) => acc + d.run_count, 0) || 1;
  const totalFailed = () => ov().failures_daily.reduce((acc, f) => acc + f.run_count, 0);
  const failureRatePct = () => Math.round((totalFailed() / totalRuns()) * 1000) / 10;

  const employeeFailureRows = () => {
    const totalsByEmp = new Map<string, number>();
    for (const row of ov().by_employee) totalsByEmp.set(row.employee_id, row.run_count);
    const agg = new Map<string, { id: string; name: string; failed: number; total: number; rate: number }>();
    for (const f of ov().failures_by_employee) {
      const cur = agg.get(f.employee_id) ?? {
        id: f.employee_id,
        name: f.name,
        failed: 0,
        total: totalsByEmp.get(f.employee_id) ?? f.run_count,
        rate: 0,
      };
      cur.failed += f.run_count;
      cur.rate = cur.total > 0 ? Math.round((cur.failed / cur.total) * 1000) / 10 : 0;
      agg.set(f.employee_id, cur);
    }
    const list = [...agg.values()];
    if (sortBy() === "rate") {
      // Beatrice MIN_RATE_SAMPLE = 10 sorts low-sample rows after statistically meaningful rows
      return list.sort((a, b) => {
        const aLow = a.total < 10 ? 1 : 0;
        const bLow = b.total < 10 ? 1 : 0;
        if (aLow !== bLow) return aLow - bLow;
        return b.rate - a.rate;
      });
    }
    return list.sort((a, b) => b.failed - a.failed);
  };

  return (
    <View testID="team-usage-errors-panel" style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 160, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceCard, gap: 4 }}>
          <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("team.p1.errorsFailedRuns")}</Text>
          <Text style={{ fontSize: 20, fontWeight: "700", color: tokens().destructive }}>
            {`${totalFailed()} / ${totalRuns()}`}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 160, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceCard, gap: 4 }}>
          <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("team.p1.errorsRate")}</Text>
          <Text style={{ fontSize: 20, fontWeight: "700", color: tokens().warning }}>
            {`${failureRatePct()}%`}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 160, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceCard, gap: 4 }}>
          <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("team.p1.errorsAffectedEmployees")}</Text>
          <Text style={{ fontSize: 20, fontWeight: "700", color: tokens().textPrimary }}>
            {String(employeeFailureRows().length)}
          </Text>
        </View>
      </View>

      <View style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceCard, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("team.p1.errorsByEmployee")}
          </Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Button
              testID="team-errors-sort-failed"
              onPress={() => sortBy.set("failed")}
              style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: sortBy() === "failed" ? tokens().accentSoft : tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.sortCount")}</Text>
            </Button>
            <Button
              testID="team-errors-sort-rate"
              onPress={() => sortBy.set("rate")}
              style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: sortBy() === "rate" ? tokens().accentSoft : tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.sortRate")}</Text>
            </Button>
          </View>
        </View>
        <Each of={employeeFailureRows()} key={(r) => r.id}>
          {(row) => (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, borderBottomWidth: 1, borderColor: tokens().borderSubtle }}>
              <Text style={{ fontSize: 14, color: tokens().textPrimary }}>{row().name}</Text>
              <Text style={{ fontSize: 13, color: tokens().destructive }}>
                {`${row().failed} failed · ${row().rate}%`}
              </Text>
            </View>
          )}
        </Each>
      </View>

      <View style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceCard, gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
          {`${tr("team.p1.failedRunsDrilldown")} (${ov().failed_runs.runs.length})`}
        </Text>
        <Scroll style={{ maxHeight: 200 }}>
          <View style={{ gap: 6 }}>
            <Each of={ov().failed_runs.runs} key={(r) => r.id}>
              {(run) => (
                <View
                  testID={`team-failed-run-${run().id}`}
                  style={{ padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceElevated, gap: 3 }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                      {`${run().issue_identifier ?? run().id} · ${run().issue_title ?? ""}`}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().destructive }}>
                      {run().reason}
                    </Text>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      </View>
    </View>
  );
}
