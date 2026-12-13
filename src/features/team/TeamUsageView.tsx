/**
 * Team Space Usage Dashboard (`M6:team/UsagePage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/UsagePage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/usage/model.ts`
 */
import { Text, View, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { currentLocale, tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { employeeRunCounts } from "../../state/settingsWaveDStore";
import {
  loadSpaceUsageOverviewAction,
  spaceUsageError,
  spaceUsageLoading,
  spaceUsageOverview,
  spaceUsageUpdatedAt,
} from "../../state/teamP1Store";
import { selectedEmployeeId } from "../../state/teamSpaceSettingsStore";
import { spaceProjects, spaceSquads } from "../../state/teamStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { TeamEmptyState, TeamNoMatches } from "./TeamNavBits";
import { TeamUsageErrorsPanel } from "./TeamUsageErrorsView";
import {
  USAGE_RESTRICTED_ID,
  USAGE_TIME_RANGES,
  bucketizeUsage,
  dayKeysWindow,
  defaultUsageMetric,
  formatCompactTokens,
  formatUsageDuration,
  formatUsageUsd,
  grainsForDays,
  runBreakdownParts,
  sumUsageTotals,
  totalUsageTokens,
  usageMetricValue,
  type UsageGrain,
  type UsageMetric,
  type UsageTimeRange,
} from "./orgPagesModel";

function viewerTimeZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function formatUpdatedClock(ts: number | null): string {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return trVars("team.org.usage.updatedAt", { tz: viewerTimeZone(), time: `${hh}:${mm}` });
  } catch {
    return "";
  }
}

export function TeamUsageView(props: { cardStyle: () => Record<string, unknown> }) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const isZh = () => currentLocale().startsWith("zh");

  const subTab = signal<"usage" | "errors">("usage");
  const days = signal<UsageTimeRange>(30);
  const projectId = signal<string>("");
  const grain = signal<UsageGrain>("daily");
  const pickedMetric = signal<UsageMetric | null>(null);
  const lbKind = signal<"employees" | "squads">("employees");
  const lbSort = signal<UsageMetric>("tokens");
  const lbShowAll = signal(false);
  const expandedSquadIds = signal<string[]>([]);

  const ov = () => spaceUsageOverview();
  const totals = () => sumUsageTotals(ov().daily);
  const unpriced = () => totals().cost_usd <= 0;
  const hasTokens = () => totalUsageTokens(totals()) > 0;
  const activeMetric = (): UsageMetric => pickedMetric() ?? defaultUsageMetric(totals());
  const availableGrains = () => grainsForDays(days());
  const activeGrain = (): UsageGrain =>
    availableGrains().includes(grain()) ? grain() : availableGrains()[0];

  const byDate = () => new Map(ov().daily.map((d) => [d.date, d]));
  const trendBuckets = () => {
    const map = byDate();
    const m = activeMetric();
    return bucketizeUsage(
      dayKeysWindow(days()),
      (k) => usageMetricValue(m, map.get(k)),
      activeGrain(),
      m === "runs" ? (k) => runBreakdownParts(map.get(k)) : undefined,
    );
  };
  const maxTrendValue = () => Math.max(1, ...trendBuckets().map((b) => b.value));

  const sortKeys = (): UsageMetric[] =>
    unpriced() ? ["tokens", "time", "runs"] : ["cost", "tokens", "time", "runs"];

  const effectiveLbSort = (): UsageMetric =>
    unpriced() && lbSort() === "cost" ? "tokens" : lbSort();

  const sortedEmployees = () => {
    const s = effectiveLbSort();
    return [...ov().by_employee].sort((a, b) => usageMetricValue(s, b) - usageMetricValue(s, a));
  };

  const sortedSquads = () => {
    const s = effectiveLbSort();
    return [...(ov().by_squad ?? [])].sort((a, b) => usageMetricValue(s, b) - usageMetricValue(s, a));
  };

  const isEmpty = () => ov().daily.length === 0 && ov().by_employee.length === 0;

  function triggerReload(): void {
    const sp = currentSpaceId();
    if (!sp) return;
    void loadSpaceUsageOverviewAction(
      connectionMode(),
      credentials(),
      sp,
      days(),
      refreshCurrentCredentials,
      projectId() || undefined,
    );
  }

  effect(() => {
    const sp = currentSpaceId();
    const d = days();
    const pid = projectId();
    if (!sp || connectionMode() === "demo") return;
    void loadSpaceUsageOverviewAction(
      connectionMode(),
      credentials(),
      sp,
      d,
      refreshCurrentCredentials,
      pid || undefined,
    );
  });

  function toggleSquadExpand(squadId: string): void {
    expandedSquadIds.update((prev) =>
      prev.includes(squadId) ? prev.filter((x) => x !== squadId) : [...prev, squadId],
    );
  }

  function openEmployee(empId: string): void {
    if (!empId || empId === USAGE_RESTRICTED_ID) return;
    selectedEmployeeId.set(empId);
    activeTeamNav.set("employees");
  }

  return (
    <View testID="team-usage-panel" style={{ gap: SPACE["3.5"] }}>
      {/* Top toolbar: Overview | Errors, time ranges, project filter, updatedAt + Refresh */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <Button
            testID="team-usage-subtab-usage"
            onPress={() => {
              subTab.set("usage");
              triggerReload();
            }}
            style={{
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor:
                subTab() === "usage"
                  ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                  : themeColor("border-default", tokens().borderDefault),
              backgroundColor:
                subTab() === "usage"
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-elevated", tokens().surfaceElevated),
            }}
          >
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.p1.usageTab")}
            </Text>
          </Button>
          <Button
            testID="team-usage-subtab-errors"
            onPress={() => {
              subTab.set("errors");
              triggerReload();
            }}
            style={{
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor:
                subTab() === "errors"
                  ? themeColor("error-border", tokens().destructive)
                  : themeColor("border-default", tokens().borderDefault),
              backgroundColor:
                subTab() === "errors"
                  ? themeColor("error-bg", tokens().surfaceElevated)
                  : themeColor("surface-elevated", tokens().surfaceElevated),
            }}
          >
            <Text
              style={{
                fontSize: FONT["13"],
                fontWeight: WEIGHT.semibold,
                color:
                  subTab() === "errors"
                    ? themeColor("error-fg", tokens().destructive)
                    : themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("team.p1.errorsTab")}
            </Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
          {(USAGE_TIME_RANGES as readonly UsageTimeRange[]).map((r) => {
            const active = () => days() === r;
            return (
              <Button
                testID={`team-usage-range-${r}`}
                onPress={() => days.set(r)}
                style={{
                  height: 26,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: active()
                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                    : themeColor("border-default", tokens().borderDefault),
                  backgroundColor: active()
                    ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                    : themeColor("surface-elevated", tokens().surfaceElevated),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {trVars("team.org.usage.days", { count: r })}
                </Text>
              </Button>
            );
          })}
          <If when={Boolean(spaceUsageUpdatedAt())}>
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {formatUpdatedClock(spaceUsageUpdatedAt())}
            </Text>
          </If>
          <Button
            testID="team-usage-refresh-btn"
            disabled={spaceUsageLoading()}
            onPress={triggerReload}
            style={{
              height: 26,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Icon name="refresh-cw" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.org.usage.refresh")}
            </Text>
          </Button>
        </View>
      </View>

      {/* Project filter chips */}
      <If when={spaceProjects().length > 0}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
          <Button
            testID="team-usage-project-all"
            onPress={() => projectId.set("")}
            style={{
              height: 24,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.sm,
              backgroundColor:
                !projectId()
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-chip", tokens().surfaceChip),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.org.usage.allProjects")}
            </Text>
          </Button>
          <Each of={spaceProjects().filter((p) => !p.archived_at).slice(0, 8)} key={(p) => p.id}>
            {(p) => {
              const active = () => projectId() === p().id;
              return (
                <Button
                  testID={`team-usage-project-${p().id}`}
                  onPress={() => projectId.set(p().id)}
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["2"],
                    borderRadius: RADIUS.sm,
                    backgroundColor: active()
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : themeColor("surface-chip", tokens().surfaceChip),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {p().name}
                  </Text>
                </Button>
              );
            }}
          </Each>
          <If when={Boolean(projectId())}>
            <Button
              testID="team-usage-project-clear"
              onPress={() => projectId.set("")}
              style={{
                height: 24,
                paddingHorizontal: SPACE["1.5"],
                borderRadius: RADIUS.sm,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              }}
            >
              <Icon name="x" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.org.usage.clearProject")}
              </Text>
            </Button>
          </If>
        </View>
      </If>

      {/* Error banner with retry */}
      <If when={Boolean(spaceUsageError())}>
        <View
          testID="team-usage-error-banner"
          style={{
            ...props.cardStyle(),
            borderColor: themeColor("error-border", tokens().destructive),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("error-fg", tokens().destructive) }}>
            {`${tr("team.org.usage.loadFailed")}: ${spaceUsageError() ?? ""}`}
          </Text>
          <Button
            testID="team-usage-retry-btn"
            onPress={triggerReload}
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: 4,
              borderRadius: RADIUS.md,
              backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.org.usage.retry")}
            </Text>
          </Button>
        </View>
      </If>

      {/* Errors subtab */}
      <If when={subTab() === "errors"}>
        <TeamUsageErrorsPanel days={days()} />
      </If>

      {/* Overview subtab */}
      <If when={subTab() === "usage"}>
        {/* 4 KPI cards */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2.5"] }}>
          <View style={{ flex: 1, minWidth: 150, padding: SPACE["3"], borderRadius: RADIUS.lg, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), gap: 2 }}>
            <Text
              style={{
                fontSize: FONT.lg,
                fontWeight: WEIGHT.semibold,
                color: unpriced()
                  ? themeColor("text-secondary", tokens().textSecondary)
                  : themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {!unpriced() ? formatUsageUsd(totals().cost_usd) : hasTokens() ? tr("team.org.usage.kpiUnpriced") : "—"}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.org.usage.kpiCost")}
            </Text>
            <If when={unpriced() && hasTokens()}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.org.usage.kpiUnpricedHint")}
              </Text>
            </If>
          </View>

          <View style={{ flex: 1, minWidth: 150, padding: SPACE["3"], borderRadius: RADIUS.lg, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), gap: 2 }}>
            <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {hasTokens() ? formatCompactTokens(totalUsageTokens(totals())) : "—"}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.org.usage.kpiTokens")}
            </Text>
            <If when={hasTokens()}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {trVars("team.org.usage.kpiTokensHint", {
                  input: formatCompactTokens(totals().input_tokens),
                  output: formatCompactTokens(totals().output_tokens),
                })}
              </Text>
            </If>
          </View>

          <View style={{ flex: 1, minWidth: 150, padding: SPACE["3"], borderRadius: RADIUS.lg, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), gap: 2 }}>
            <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {formatUsageDuration(totals().total_seconds, isZh())}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.org.usage.kpiDuration")}
            </Text>
          </View>

          <View style={{ flex: 1, minWidth: 150, padding: SPACE["3"], borderRadius: RADIUS.lg, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), gap: 2 }}>
            <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {String(totals().run_count)}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.org.usage.kpiRuns")}
            </Text>
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {trVars("team.org.usage.kpiRunsHint", {
                failed: totals().failed_count,
                issues: totals().issue_count,
              })}
            </Text>
          </View>
        </View>

        {/* Trend Bar Chart card */}
        <View
          testID="team-usage-trend-chart"
          style={{
            ...props.cardStyle(),
            padding: SPACE["4"],
            gap: SPACE["3"],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.org.usage.trendTitle")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
              <If when={availableGrains().length > 1}>
                <View style={{ flexDirection: "row", gap: 3 }}>
                  {(["daily", "weekly"] as const).map((g) => (
                    <Button
                      testID={`team-usage-grain-${g}`}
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
              <View style={{ flexDirection: "row", gap: 3 }}>
                {(["cost", "tokens", "time", "runs"] as const).map((m) => {
                  const key =
                    m === "cost"
                      ? "team.org.usage.metricCost"
                      : m === "tokens"
                        ? "team.org.usage.metricTokens"
                        : m === "time"
                          ? "team.org.usage.metricTime"
                          : "team.org.usage.metricRuns";
                  return (
                    <Button
                      testID={`team-usage-metric-${m}`}
                      onPress={() => pickedMetric.set(m)}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: 3,
                        borderRadius: RADIUS.sm,
                        backgroundColor:
                          activeMetric() === m
                            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                            : themeColor("surface-chip", tokens().surfaceChip),
                      }}
                    >
                      <Text
                        style={{
                          fontSize: FONT["11"],
                          color:
                            activeMetric() === m
                              ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                              : themeColor("text-primary", tokens().textPrimary),
                        }}
                      >
                        {tr(key)}
                      </Text>
                    </Button>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={{ height: 96, flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
            <Each of={trendBuckets()} key={(b) => b.key}>
              {(b) => {
                const totalH = () => (b().value > 0 ? Math.max(6, Math.round((b().value / maxTrendValue()) * 84)) : 2);
                const parts = () => b().parts;
                return (
                  <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: 96 }}>
                    <If
                      when={activeMetric() === "runs" && Boolean(parts()) && b().value > 0}
                      else={
                        <View
                          style={{
                            width: "100%",
                            height: totalH(),
                            borderRadius: RADIUS.sm,
                            backgroundColor:
                              b().value > 0
                                ? themeColor("info-700", tokens().info)
                                : themeColor("surface-chip", tokens().surfaceChip),
                          }}
                        />
                      }
                    >
                      <View style={{ width: "100%", height: totalH(), borderRadius: RADIUS.sm, overflow: "hidden", justifyContent: "flex-end" }}>
                        <If when={(parts()?.[2] ?? 0) > 0}>
                          <View style={{ flexGrow: parts()![2], width: "100%", backgroundColor: themeColor("text-tertiary", tokens().textTertiary) }} />
                        </If>
                        <If when={(parts()?.[1] ?? 0) > 0}>
                          <View style={{ flexGrow: parts()![1], width: "100%", backgroundColor: themeColor("error-fg", tokens().destructive) }} />
                        </If>
                        <If when={(parts()?.[0] ?? 0) > 0}>
                          <View style={{ flexGrow: parts()![0], width: "100%", backgroundColor: themeColor("card-status-done", tokens().success) }} />
                        </If>
                      </View>
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>

          <If when={activeMetric() === "runs"}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <View style={{ width: 8, height: 8, borderRadius: RADIUS.sm, backgroundColor: themeColor("card-status-done", tokens().success) }} />
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.usage.seriesCompleted")}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <View style={{ width: 8, height: 8, borderRadius: RADIUS.sm, backgroundColor: themeColor("error-fg", tokens().destructive) }} />
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.usage.seriesFailed")}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <View style={{ width: 8, height: 8, borderRadius: RADIUS.sm, backgroundColor: themeColor("text-tertiary", tokens().textTertiary) }} />
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.usage.seriesCancelled")}</Text>
              </View>
            </View>
          </If>
        </View>

        {/* Leaderboard card (Employees | Squads) */}
        <View style={{ ...props.cardStyle(), padding: SPACE["4"], gap: SPACE["2.5"] }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
              <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.org.usage.lbTitle")}
              </Text>
              {(["employees", "squads"] as const).map((k) => (
                <Button
                  testID={`team-usage-lb-kind-${k}`}
                  onPress={() => lbKind.set(k)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    backgroundColor:
                      lbKind() === k
                        ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                        : themeColor("surface-chip", tokens().surfaceChip),
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {k === "employees" ? tr("team.org.usage.lbEmployees") : tr("team.org.usage.lbSquads")}
                  </Text>
                </Button>
              ))}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Each of={sortKeys()} key={(k) => k}>
                {(k) => {
                  const key =
                    k() === "cost"
                      ? "team.org.usage.metricCost"
                      : k() === "tokens"
                        ? "team.org.usage.metricTokens"
                        : k() === "time"
                          ? "team.org.usage.metricTime"
                          : "team.org.usage.metricRuns";
                  return (
                    <Button
                      testID={`team-usage-lb-sort-${k()}`}
                      onPress={() => lbSort.set(k())}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: 3,
                        borderRadius: RADIUS.sm,
                        backgroundColor:
                          effectiveLbSort() === k()
                            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                            : themeColor("surface-chip", tokens().surfaceChip),
                      }}
                    >
                      <Text
                        style={{
                          fontSize: FONT["11"],
                          color:
                            effectiveLbSort() === k()
                              ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                              : themeColor("text-primary", tokens().textPrimary),
                        }}
                      >
                        {tr(key)}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </View>

          <If
            when={!isEmpty()}
            else={
              projectId() ? (
                <TeamNoMatches
                  title={tr("team.org.usage.emptyProject")}
                  hasFilters
                  onReset={() => projectId.set("")}
                />
              ) : (
                <TeamEmptyState icon="bar-chart-3" title={tr("team.org.usage.empty")} compact />
              )
            }
          >
            <If when={lbKind() === "employees"}>
              <View style={{ gap: SPACE["2"] }}>
                <Each
                  of={lbShowAll() ? sortedEmployees() : sortedEmployees().slice(0, 10)}
                  key={(e) => e.employee_id}
                >
                  {(emp) => {
                    const maxVal = () => Math.max(1, ...sortedEmployees().map((r) => usageMetricValue(effectiveLbSort(), r)));
                    const pct = () => Math.min(100, Math.round((usageMetricValue(effectiveLbSort(), emp()) / maxVal()) * 100));
                    const displayName = () =>
                      emp().employee_id === USAGE_RESTRICTED_ID
                        ? tr("team.org.usage.lbRestricted")
                        : emp().name;
                    return (
                      <Button
                        testID={`team-usage-lb-emp-${emp().employee_id}`}
                        disabled={emp().employee_id === USAGE_RESTRICTED_ID}
                        onPress={() => openEmployee(emp().employee_id)}
                        style={{ gap: 4, paddingVertical: 4 }}
                      >
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                            <If when={emp().employee_id === USAGE_RESTRICTED_ID}>
                              <Icon name="lock" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                            </If>
                            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                              {displayName()}
                            </Text>
                          </View>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {`${!unpriced() ? `${formatUsageUsd(emp().cost_usd ?? 0)} · ` : ""}${formatCompactTokens(totalUsageTokens(emp()))} · ${formatUsageDuration(emp().total_seconds ?? 0, isZh())} · ${trVars("team.org.usage.runsUnit", { count: emp().run_count })}`}
                          </Text>
                        </View>
                        <View style={{ height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), flexDirection: "row" }}>
                          <View style={{ flexGrow: Math.max(1, pct()), height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("info-700", tokens().info) }} />
                          <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 6 }} />
                        </View>
                      </Button>
                    );
                  }}
                </Each>
                <If when={sortedEmployees().length > 10}>
                  <Button
                    testID="team-usage-lb-show-all"
                    onPress={() => lbShowAll.set(!lbShowAll())}
                    style={{ alignSelf: "flex-start", paddingHorizontal: SPACE["2"], paddingVertical: 4, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {lbShowAll() ? tr("team.org.usage.lbShowLess") : tr("team.org.usage.lbShowAll")}
                    </Text>
                  </Button>
                </If>
              </View>
            </If>

            <If when={lbKind() === "squads"}>
              <View style={{ gap: SPACE["2"] }}>
                <Each of={sortedSquads()} key={(sq) => sq.squad_id}>
                  {(sq) => {
                    const expanded = () => expandedSquadIds().includes(sq().squad_id);
                    const squadName = () =>
                      spaceSquads().find((s) => s.id === sq().squad_id)?.name ?? sq().squad_id;
                    return (
                      <View style={{ gap: 4 }}>
                        <Button
                          testID={`team-usage-lb-squad-${sq().squad_id}`}
                          onPress={() => toggleSquadExpand(sq().squad_id)}
                          style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                            <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
                            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {squadName()}
                            </Text>
                          </View>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {`${formatCompactTokens(totalUsageTokens(sq()))} · ${trVars("team.org.usage.runsUnit", { count: sq().run_count })}`}
                          </Text>
                        </Button>
                        <If when={expanded()}>
                          <View style={{ paddingLeft: SPACE["5"], gap: 4 }}>
                            <Each of={sq().members ?? []} key={(m) => m.employee_id}>
                              {(m) => (
                                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                    {resolveActorName(currentSpaceId(), "employee", m().employee_id, m().employee_id)}
                                  </Text>
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                    {`${formatCompactTokens(totalUsageTokens(m()))} · ${trVars("team.org.usage.runsUnit", { count: m().run_count })}`}
                                  </Text>
                                </View>
                              )}
                            </Each>
                          </View>
                        </If>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </If>
          </If>
        </View>

        {/* Preserved 30d run counts card (`App.test.tsx:685`) */}
        <If when={employeeRunCounts().length > 0}>
          <View testID="team-usage-run-counts" style={{ ...props.cardStyle(), gap: SPACE["2"] }}>
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.usage.runCounts30d")}
            </Text>
            <Each of={employeeRunCounts()} key={(c) => c.employee_id}>
              {(rc) => {
                const maxCount = () => Math.max(1, ...employeeRunCounts().map((x) => x.run_count));
                const pct = () => Math.round((rc().run_count / maxCount()) * 100);
                return (
                  <View style={{ gap: 3 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                        {resolveActorName(currentSpaceId(), "employee", rc().employee_id, rc().employee_id)}
                      </Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {`${rc().run_count} / 30d`}
                      </Text>
                    </View>
                    <View style={{ height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), flexDirection: "row" }}>
                      <View style={{ flexGrow: Math.max(1, pct()), height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("info-700", tokens().info) }} />
                      <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 6 }} />
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
      </If>
    </View>
  );
}
