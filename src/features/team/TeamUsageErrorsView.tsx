/**
 * Team Usage Errors Tab (`M6:team/UsagePage` — ErrorsTab).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/UsagePage.tsx:490-835`
 *   - `client/apps/desktop/src/renderer/features/team/usage/model.ts`
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr, trVars } from "../../i18n";
import { activeTeamNav, openIssue } from "../../state/appStore";
import { spaceUsageOverview } from "../../state/teamP1Store";
import { activeChatId } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import {
  USAGE_HIDDEN_CAUSES,
  USAGE_MIN_RATE_SAMPLE,
  USAGE_RESTRICTED_ID,
  bucketizeUsage,
  dayKeysWindow,
  grainsForDays,
  sortFailureOffenders,
  type UsageGrain,
} from "./orgPagesModel";

type FailureDrill =
  | { kind: "reason"; key: string }
  | { kind: "employee"; key: string; name: string };

const REASON_PALETTE: readonly BeatriceColorKey[] = [
  "error-fg",
  "warning-fg",
  "warning-accent",
  "color-error-600",
  "color-error-700",
  "task-tag-coral",
  "task-tag-orange",
];

function shortRunTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

/** Team Usage -> Errors tab: KPIs, daily/weekly failure trend, failure reason mix, per-employee failure rates with MIN_RATE_SAMPLE=10 sinking, and clickable drill-down. */
export function TeamUsageErrorsPanel(props?: { days?: number }) {
  const tokens = () => activeTheme().tokens;
  const days = () => props?.days ?? 30;
  const sortBy = signal<"failed" | "rate">("failed");
  const grain = signal<UsageGrain>("daily");
  const drill = signal<FailureDrill | null>(null);
  const ov = () => spaceUsageOverview();

  const availableGrains = () => grainsForDays(days());
  const activeGrain = (): UsageGrain =>
    availableGrains().includes(grain()) ? grain() : availableGrains()[0];

  const totalRuns = () => ov().daily.reduce((acc, d) => acc + d.run_count, 0);
  const totalFailed = () => ov().failures_daily.reduce((acc, f) => acc + (f.status === "failed" ? f.run_count : 0), 0);
  const failureRatePct = () => {
    const tot = totalRuns();
    return tot > 0 ? `${((totalFailed() / tot) * 100).toFixed(1)}%` : "—";
  };

  const failureByDate = () => {
    const map = new Map<string, number>();
    for (const f of ov().failures_daily) {
      if (f.status !== "failed") continue;
      map.set(f.date, (map.get(f.date) ?? 0) + f.run_count);
    }
    return map;
  };

  const trendBuckets = () => {
    const byDate = failureByDate();
    return bucketizeUsage(dayKeysWindow(days()), (k) => byDate.get(k) ?? 0, activeGrain());
  };

  const reasonRows = () => {
    const map = new Map<string, number>();
    for (const f of ov().failures_daily) {
      if (f.status !== "failed") continue;
      map.set(f.failure_reason, (map.get(f.failure_reason) ?? 0) + f.run_count);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count], idx) => ({
        reason,
        count,
        colorKey: REASON_PALETTE[idx % REASON_PALETTE.length],
      }));
  };

  const employeeFailureRows = () => {
    const totalsByEmp = new Map<string, number>();
    for (const row of ov().by_employee) totalsByEmp.set(row.employee_id, row.run_count);
    const agg = new Map<
      string,
      { id: string; name: string; failed: number; total: number; rate: number; topReason: string; reasons: Map<string, number> }
    >();
    for (const f of ov().failures_by_employee) {
      if (f.status !== "failed") continue;
      const cur = agg.get(f.employee_id) ?? {
        id: f.employee_id,
        name: f.employee_id === USAGE_RESTRICTED_ID ? tr("team.org.usage.lbRestricted") : f.name,
        failed: 0,
        total: totalsByEmp.get(f.employee_id) ?? f.run_count,
        rate: 0,
        topReason: "",
        reasons: new Map<string, number>(),
      };
      cur.failed += f.run_count;
      cur.reasons.set(f.failure_reason, (cur.reasons.get(f.failure_reason) ?? 0) + f.run_count);
      cur.rate = cur.total > 0 ? Math.round((cur.failed / cur.total) * 1000) / 10 : 0;
      agg.set(f.employee_id, cur);
    }
    const list = [...agg.values()].map((item) => {
      const top = [...item.reasons.entries()].sort((a, b) => b[1] - a[1])[0];
      return { ...item, topReason: top?.[0] ?? "" };
    });
    return sortFailureOffenders(list, sortBy());
  };

  const toggleDrill = (next: FailureDrill) => {
    const cur = drill();
    if (cur && cur.kind === next.kind && cur.key === next.key) drill.set(null);
    else drill.set(next);
  };

  const visibleRuns = () => {
    const d = drill();
    const all = ov().failed_runs.runs;
    if (!d) return all;
    return all.filter((r) => (d.kind === "reason" ? r.reason === d.key : r.employee_id === d.key));
  };

  const hiddenParts = () => {
    const d = drill();
    const hidden = d
      ? ov().failed_runs.hidden.filter((h) => (d.kind === "reason" ? h.reason === d.key : h.employee_id === d.key))
      : ov().failed_runs.hidden;
    const keyMap: Record<(typeof USAGE_HIDDEN_CAUSES)[number], string> = {
      restricted_employee: "team.org.usage.hiddenRestricted",
      private_chat: "team.org.usage.hiddenPrivateChat",
      deleted_chat: "team.org.usage.hiddenDeletedChat",
      limit: "team.org.usage.hiddenLimit",
    };
    return USAGE_HIDDEN_CAUSES.map((cause) => {
      const count = hidden.filter((h) => h.cause === cause).reduce((s, h) => s + h.run_count, 0);
      return count > 0 ? trVars(keyMap[cause], { count }) : null;
    }).filter((x): x is string => x !== null);
  };

  const maxTrend = () => Math.max(1, ...trendBuckets().map((b) => b.value));

  return (
    <View testID="team-usage-errors-panel" style={{ gap: SPACE["3"] }}>
      {/* 3 Error KPI blocks */}
      <View style={{ flexDirection: "row", gap: SPACE["2.5"], flexWrap: "wrap" }}>
        <View
          style={{
            flex: 1,
            minWidth: 160,
            padding: SPACE["3"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            gap: 2,
          }}
        >
          <Text style={{ fontSize: FONT["20"], fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
            {`${totalFailed()} / ${totalRuns() || 0}`}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.p1.errorsFailedRuns")}
          </Text>
        </View>
        <View
          style={{
            flex: 1,
            minWidth: 160,
            padding: SPACE["3"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            gap: 2,
          }}
        >
          <Text style={{ fontSize: FONT["20"], fontWeight: WEIGHT.semibold, color: themeColor("warning-fg", tokens().warning) }}>
            {failureRatePct()}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.p1.errorsRate")}
          </Text>
        </View>
        <View
          style={{
            flex: 1,
            minWidth: 160,
            padding: SPACE["3"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            gap: 2,
          }}
        >
          <Text style={{ fontSize: FONT["20"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {String(employeeFailureRows().length)}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.p1.errorsAffectedEmployees")}
          </Text>
        </View>
      </View>

      {/* Daily/Weekly failure trend bar chart */}
      <View
        testID="team-errors-trend"
        style={{
          padding: SPACE["4"],
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          gap: SPACE["2.5"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.org.usage.errorsTrend")}
          </Text>
          <If when={availableGrains().length > 1}>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {(["daily", "weekly"] as const).map((g) => (
                <Button
                  testID={`team-errors-grain-${g}`}
                  onPress={() => grain.set(g)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    backgroundColor:
                      activeGrain() === g
                        ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                        : themeColor("surface-chip", tokens().surfaceChip),
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {g === "daily" ? tr("team.org.usage.grainDaily") : tr("team.org.usage.grainWeekly")}
                  </Text>
                </Button>
              ))}
            </View>
          </If>
        </View>
        <If
          when={totalFailed() > 0}
          else={
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("team.org.usage.errorsNone")}
            </Text>
          }
        >
          <View style={{ height: 72, flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
            <Each of={trendBuckets()} key={(b) => b.key}>
              {(b) => {
                const h = () => (b().value > 0 ? Math.max(6, Math.round((b().value / maxTrend()) * 64)) : 2);
                return (
                  <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: 72 }}>
                    <View
                      style={{
                        width: "100%",
                        height: h(),
                        borderRadius: RADIUS.sm,
                        backgroundColor:
                          b().value > 0
                            ? themeColor("error-fg", tokens().destructive)
                            : themeColor("surface-chip", tokens().surfaceChip),
                      }}
                    />
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
      </View>

      {/* Failure Reason Mix + Affected Employees */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] }}>
        {/* Failure Reason Mix card */}
        <View
          testID="team-usage-errors-mix"
          style={{
            flex: 1,
            minWidth: 260,
            padding: SPACE["4"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["2.5"],
          }}
        >
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.org.usage.errorsMix")}
          </Text>
          <If
            when={reasonRows().length > 0}
            else={
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.org.usage.errorsNone")}
              </Text>
            }
          >
            <View style={{ height: 8, borderRadius: RADIUS.full, overflow: "hidden", flexDirection: "row", backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
              <Each of={reasonRows()} key={(r) => r.reason}>
                {(r) => (
                  <View
                    style={{
                      flexGrow: Math.max(1, r().count),
                      height: 8,
                      backgroundColor: themeColor(r().colorKey, tokens().destructive),
                    }}
                  />
                )}
              </Each>
            </View>
            <View style={{ gap: 4 }}>
              <Each of={reasonRows()} key={(r) => r.reason}>
                {(r) => {
                  const selected = () => drill()?.kind === "reason" && drill()?.key === r().reason;
                  return (
                    <Button
                      testID={`team-errors-reason-${r().reason}`}
                      onPress={() => toggleDrill({ kind: "reason", key: r().reason })}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["1.5"],
                        borderRadius: RADIUS.md,
                        backgroundColor: selected()
                          ? themeColor("surface-hover", tokens().surfaceHover)
                          : "transparent",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flex: 1 }}>
                        <View style={{ width: 8, height: 8, borderRadius: RADIUS.sm, backgroundColor: themeColor(r().colorKey, tokens().destructive) }} />
                        <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                          {r().reason}
                        </Text>
                      </View>
                      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
                        {String(r().count)}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </If>
        </View>

        {/* Affected Employees table */}
        <View
          style={{
            flex: 1,
            minWidth: 280,
            padding: SPACE["4"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["2.5"],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.p1.errorsByEmployee")}
            </Text>
            <View style={{ flexDirection: "row", gap: 4 }}>
              <Button
                testID="team-errors-sort-failed"
                onPress={() => sortBy.set("failed")}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: RADIUS.sm,
                  backgroundColor:
                    sortBy() === "failed"
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : themeColor("surface-chip", tokens().surfaceChip),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.p1.sortCount")}
                </Text>
              </Button>
              <Button
                testID="team-errors-sort-rate"
                onPress={() => sortBy.set("rate")}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: RADIUS.sm,
                  backgroundColor:
                    sortBy() === "rate"
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : themeColor("surface-chip", tokens().surfaceChip),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.p1.sortRate")}
                </Text>
              </Button>
            </View>
          </View>
          <If
            when={employeeFailureRows().length > 0}
            else={
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.org.usage.errorsNone")}
              </Text>
            }
          >
            <View style={{ gap: 2 }}>
              <Each of={employeeFailureRows()} key={(r) => r.id}>
                {(row) => {
                  const lowSample = () => row().total < USAGE_MIN_RATE_SAMPLE;
                  const selected = () => drill()?.kind === "employee" && drill()?.key === row().id;
                  return (
                    <Button
                      testID={`team-errors-emp-${row().id}`}
                      onPress={() => toggleDrill({ kind: "employee", key: row().id, name: row().name })}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["1.5"],
                        borderRadius: RADIUS.md,
                        borderBottomWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: selected()
                          ? themeColor("surface-hover", tokens().surfaceHover)
                          : "transparent",
                        gap: SPACE["2"],
                      }}
                    >
                      <View style={{ flex: 1, gap: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <If when={row().id === USAGE_RESTRICTED_ID}>
                            <Icon name="lock" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                          </If>
                          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                            {row().name}
                          </Text>
                        </View>
                        <If when={Boolean(row().topReason)}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                            {lowSample()
                              ? `${row().topReason} · ${trVars("team.org.usage.errorsSmallSample", { count: USAGE_MIN_RATE_SAMPLE })}`
                              : row().topReason}
                          </Text>
                        </If>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
                          {`${row().failed}/${row().total}`}
                        </Text>
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            color: lowSample()
                              ? themeColor("text-tertiary", tokens().textTertiary)
                              : themeColor("error-fg", tokens().destructive),
                          }}
                        >
                          {`${row().rate}%`}
                        </Text>
                      </View>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </If>
        </View>
      </View>

      {/* Failed Runs Drill-down card */}
      <View
        style={{
          padding: SPACE["4"],
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          gap: SPACE["2"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {drill()
              ? trVars("team.org.usage.errorsRunsTitle", {
                  filter: drill()!.kind === "reason" ? drill()!.key : (drill() as { name: string }).name,
                })
              : `${tr("team.p1.failedRunsDrilldown")} (${visibleRuns().length})`}
          </Text>
          <If when={Boolean(drill())}>
            <Button
              testID="team-errors-drill-clear"
              onPress={() => drill.set(null)}
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: 3,
                borderRadius: RADIUS.sm,
                backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Icon name="x" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.org.usage.errorsClearDrill")}
              </Text>
            </Button>
          </If>
        </View>
        <Scroll style={{ maxHeight: 240 }}>
          <View style={{ gap: SPACE["1.5"] }}>
            <Each of={visibleRuns()} key={(r) => r.id}>
              {(run) => {
                const runTitle = () =>
                  run().issue_title
                    ? `${run().issue_identifier ? `${run().issue_identifier} · ` : ""}${run().issue_title}`
                    : run().issue_deleted
                      ? tr("team.org.usage.errorsIssueDeleted")
                      : run().chat_id
                        ? trVars("team.org.usage.errorsChatPrefix", { title: run().chat_title || run().chat_id || "" })
                        : run().id;
                const canJump = () => Boolean((run().issue_id && !run().issue_deleted) || run().chat_id);
                return (
                  <Button
                    testID={`team-failed-run-${run().id}`}
                    disabled={!canJump()}
                    onPress={() => {
                      if (run().issue_id && !run().issue_deleted) {
                        activeTeamNav.set("issues");
                        void openIssue(run().issue_id!);
                      } else if (run().chat_id) {
                        activeChatId.set(run().chat_id!);
                        activeTeamNav.set("chat");
                      }
                    }}
                    style={{
                      padding: SPACE["2"],
                      borderRadius: RADIUS.md,
                      backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: SPACE["2"],
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {runTitle()}
                      </Text>
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {shortRunTime(run().completed_at ?? run().created_at)}
                      </Text>
                    </View>
                    <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
                      {run().reason}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </Scroll>
        <If when={hiddenParts().length > 0}>
          <Text testID="team-errors-hidden-note" style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {hiddenParts().join(" · ")}
          </Text>
        </If>
      </View>
    </View>
  );
}
