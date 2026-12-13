import { expect, test } from "nsh/test";
import {
  ANOMALY_MIN_TODAY_SPEND,
  ANOMALY_MULTIPLIER,
  buildDailyBarSeries,
  buildHeatmapGrid,
  buildTokenDistributionRows,
  buildUsageHistoryPayloadFromSources,
  computeHeatmapThresholds,
  computeSpendAnomaly,
  computeUsageStreak,
  DAILY_BARS_HEIGHT_PX,
  DAILY_BARS_WINDOW_DAYS,
  DAILY_SOFT_LIMIT_FACTOR,
  formatCompactMoney,
  formatDailyBarTickLabel,
  formatMoney,
  gatewayMoney,
  HEATMAP_CELL_PX,
  HEATMAP_GAP_PX,
  HEATMAP_LEVEL_MIX,
  heatmapLevelFor,
  heatmapWeeksForWindow,
  isSameDisplayedTodaySpend,
  MIN_HEATMAP_WEEKS,
  niceTicks,
  RANK_MIX,
  resolveDailyBarFallbackColor,
  resolveHeatmapCellColor,
  resolveHeatmapWeeks,
  resolveUsageRankColor,
  USAGE_TOP_MODELS,
  usageModelKey,
  usageRankOf,
  zeroUsageMoney,
} from "../components/new-chat/usageDashboardModel";
import {
  homeUsageDashboardCollapsed,
  homeUsageDashboardEnabled,
  homeUsageDashboardRefreshing,
  loadPersonalPrefsFromStorage,
  resetM3AccountState,
  setHomeUsageDashboardCollapsed,
  setHomeUsageDashboardEnabled,
} from "../state/m3Store";
import {
  homeUsageDashboardLoaded,
  refreshHomeUsageDashboardAction,
  resetP2NodeState,
} from "../state/p2NodeStore";
import { setActivePersistenceOwner } from "../state/persistence";
import type { AwbSessionCredentials } from "../transport/types";

test("usageDashboardModel: constants, money formatting, niceTicks, and theme-derived color ramps", () => {
  expect(DAILY_SOFT_LIMIT_FACTOR).toBe(4.5);
  expect(USAGE_TOP_MODELS).toBe(5);
  expect(RANK_MIX).toEqual([1, 0.75, 0.55, 0.4, 0.3, 0.18]);
  expect(HEATMAP_CELL_PX).toBe(12);
  expect(HEATMAP_GAP_PX).toBe(3);
  expect(MIN_HEATMAP_WEEKS).toBe(20);
  expect(HEATMAP_LEVEL_MIX).toEqual([0.22, 0.42, 0.68, 1]);
  expect(DAILY_BARS_WINDOW_DAYS).toBe(30);
  expect(DAILY_BARS_HEIGHT_PX).toBe(96);
  expect(ANOMALY_MIN_TODAY_SPEND).toBe(1);
  expect(ANOMALY_MULTIPLIER).toBe(2);

  expect(formatMoney(gatewayMoney(0))).toBe("$0.00");
  expect(formatMoney(gatewayMoney(4.25))).toBe("$4.25");
  expect(formatMoney(gatewayMoney(12.6))).toBe("$13");
  expect(formatMoney(gatewayMoney(1460))).toBe("$1.5k");
  expect(formatCompactMoney(gatewayMoney(9.4, "CNY"))).toBe("¥9");
  expect(formatCompactMoney(gatewayMoney(2300, "CNY"))).toBe("¥2.3k");
  expect(formatDailyBarTickLabel(0.2, "USD")).toBe("$0.2");
  expect(formatDailyBarTickLabel(0.25, "CNY")).toBe("¥0.25");
  expect(formatDailyBarTickLabel(25, "USD")).toBe("$25");

  expect(niceTicks(0)).toEqual([]);
  expect(niceTicks(100)).toEqual([25, 50, 75]);
  expect(niceTicks(0.8)).toEqual([0.2, 0.4, 0.6]);

  // Color ladder derived strictly from theme tokens (distinct hex steps for levels 0..4 & ranks 0..5)
  const surface = "#18181b";
  const chip = "#ffffff0f";
  const accent = "#3b82f6";
  const levels = [0, 1, 2, 3, 4].map((lv) => resolveHeatmapCellColor(lv, surface, chip, accent));
  expect(levels[0]).toBe(chip);
  expect(new Set(levels.slice(1)).size).toBe(4);
  for (const hex of levels.slice(1)) {
    expect(/^#[0-9a-f]{6,8}$/i.test(hex)).toBe(true);
  }
  const ranks = [0, 1, 2, 3, 4, 5].map((r) => resolveUsageRankColor(r, surface, chip, accent));
  expect(new Set(ranks).size).toBe(6);
  expect(resolveDailyBarFallbackColor(0, 0, surface, chip, accent)).toBe(chip);
  expect(resolveDailyBarFallbackColor(5, 0.8, surface, chip, accent)).not.toBe(chip);
});

test("usageDashboardModel: token distribution merge, today-spend epsilon, streak, anomaly, and source aggregation", () => {
  // Upstream homeUsageDashboard.test.ts: merges duplicate models, filters 0, caps at 5
  const dist = buildTokenDistributionRows([
    { model: "gpt-5.4", tokens: 1_000 },
    { model: "gpt-5.4", tokens: 2_000 },
    { model: "claude-sonnet-4-6", tokens: 500 },
    { model: "unused-zero", tokens: 0 },
  ]);
  expect(dist).toEqual([
    { model: "gpt-5.4", tokens: 3_000 },
    { model: "claude-sonnet-4-6", tokens: 500 },
  ]);

  // 1-cent epsilon & currency check
  expect(isSameDisplayedTodaySpend(null, gatewayMoney(2.0))).toBe(true);
  expect(isSameDisplayedTodaySpend(gatewayMoney(2.005), gatewayMoney(2.0))).toBe(true);
  expect(isSameDisplayedTodaySpend(gatewayMoney(2.05), gatewayMoney(2.0))).toBe(false);
  expect(isSameDisplayedTodaySpend(gatewayMoney(2.0, "CNY"), gatewayMoney(2.0, "USD"))).toBe(false);

  // Streak: consecutive up to yesterday still counts as active current streak
  expect(
    computeUsageStreak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-09", "2026-12-10"], "2026-12-11"),
  ).toEqual({ current: 2, longest: 4 });
  expect(computeUsageStreak(["2026-12-05"], "2026-12-11")).toEqual({ current: 0, longest: 1 });

  // Anomaly: requires >= 3 active trailing days (>= $0.01), today >= $1, and > 2x trailing 7-day avg
  const sparseMap = new Map<string, number>([
    ["2026-12-09", 0.5],
    ["2026-12-10", 0.5],
    ["2026-12-11", 5.0],
  ]);
  expect(computeSpendAnomaly(sparseMap, "2026-12-11")).toEqual({
    isAnomalous: false,
    trailing7DayAvg: null,
  });

  const dustMap = new Map<string, number>([
    ["2026-12-08", 0.005],
    ["2026-12-09", 0.005],
    ["2026-12-10", 0.005],
    ["2026-12-11", 2.0],
  ]);
  expect(computeSpendAnomaly(dustMap, "2026-12-11")).toEqual({
    isAnomalous: false,
    trailing7DayAvg: null,
  });

  const spendMap = new Map<string, number>([
    ["2026-12-04", 1.0],
    ["2026-12-05", 1.0],
    ["2026-12-06", 1.0],
    ["2026-12-07", 1.0],
    ["2026-12-08", 1.0],
    ["2026-12-09", 1.0],
    ["2026-12-10", 1.0],
    ["2026-12-11", 2.5],
  ]);
  const anom = computeSpendAnomaly(spendMap, "2026-12-11");
  expect(anom.isAnomalous).toBe(true);
  expect(anom.trailing7DayAvg?.amount).toBe(1);

  // Under $1 suppresses anomaly even if >= 3 active trailing days and > 2x avg
  const tinyMap = new Map<string, number>([
    ["2026-12-08", 0.1],
    ["2026-12-09", 0.1],
    ["2026-12-10", 0.1],
    ["2026-12-11", 0.9],
  ]);
  expect(computeSpendAnomaly(tinyMap, "2026-12-11").isAnomalous).toBe(false);

  // Source aggregation merges cache tokens without double-counting operator input/output
  const payload = buildUsageHistoryPayloadFromSources({
    todayKey: "2026-12-11",
    operatorRecords: [
      { id: "1", date: "2026-12-11", engine: "claude-code", model: "claude-sonnet-4-6", inputTokens: 1000, outputTokens: 500, costUsd: 0.42 },
      { id: "2", date: "2026-12-10", engine: "codex", model: "gpt-5.4", inputTokens: 2000, outputTokens: 1000, costUsd: 0.28 },
    ],
    historyRows: [
      { day: "2026-12-11", engine: "claude-code", model: "claude-sonnet-4-6", input_tokens: 1000, output_tokens: 500, cache_read_tokens: 5000, cache_creation_tokens: 200 },
      { day: "2026-12-09", engine: "claude-code", model: "claude-haiku-4-5", input_tokens: 800, output_tokens: 200 },
    ],
  });
  expect(Math.abs(payload.totals.today.amount - 0.42) < 1e-4).toBe(true);
  expect(payload.totals.todayTokens).toBe(6700); // 1000 + 500 + 5000 + 200 (not double-counted)
  expect(Math.abs(payload.totals.last30Days.amount - 0.70) < 1e-4).toBe(true);
  expect(payload.streak).toEqual({ current: 3, longest: 3 });
  expect(payload.models[0].model).toBe("claude-sonnet-4-6");
});

test("usageDashboardModel: UsageHeatmap 4-quantile grid & UsageDailyBars 30-day stacked series", () => {
  expect(heatmapWeeksForWindow("2026-12-11", 140)).toBeGreaterThanOrEqual(20);
  const thresholds = computeHeatmapThresholds([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(heatmapLevelFor(0, thresholds)).toBe(0);
  expect(heatmapLevelFor(1, thresholds)).toBe(1);
  expect(heatmapLevelFor(8, thresholds)).toBe(4);

  const days = [
    { day: "2026-12-07", money: gatewayMoney(0.5), tokens: 5_000 },
    { day: "2026-12-08", money: gatewayMoney(1.2), tokens: 10_000 },
    { day: "2026-12-09", money: gatewayMoney(3.0), tokens: 28_000 },
    { day: "2026-12-10", money: gatewayMoney(6.0), tokens: 60_000 },
    { day: "2026-12-11", money: gatewayMoney(12.0), tokens: 120_000 },
  ];
  const grid = buildHeatmapGrid({
    days,
    todayKey: "2026-12-11",
    windowDays: 140,
    metric: "money",
    locale: "en-US",
  });
  expect(grid.rowCount).toBe(7);
  expect(grid.columns.length).toBeGreaterThanOrEqual(20);
  // Anti-overlap month labels: consecutive labels must be >= 2 columns apart
  for (let i = 1; i < grid.monthLabels.length; i += 1) {
    expect(grid.monthLabels[i].col - grid.monthLabels[i - 1].col).toBeGreaterThanOrEqual(2);
  }
  const todayCell = grid.columns.flat().find((c) => c.day === "2026-12-11");
  expect(todayCell?.placeholder).toBe(false);
  expect(todayCell?.level).toBe(4);

  // Settings fillWidth auto mode uses 4 rows for short histories (< 6 months)
  const shortAuto = buildHeatmapGrid({
    days,
    todayKey: "2026-12-11",
    windowDays: "auto",
    fillWidth: true,
    metric: "tokens",
    maxHistoryDays: 90,
  });
  expect(shortAuto.rowCount).toBe(4);
  expect(resolveHeatmapWeeks({ days, todayKey: "2026-12-11", availableWidth: 0, windowDays: 140 })).toBeGreaterThanOrEqual(20);

  // UsageDailyBars 30-day series: top model rank 0, Others rank >= colorOrder.length, unclassified remainder > 1%
  const colorOrder = [usageModelKey("claude-code", "claude-sonnet-4-6")];
  expect(usageRankOf(colorOrder, usageModelKey("claude-code", "claude-sonnet-4-6"))).toBe(0);
  expect(usageRankOf(colorOrder, usageModelKey("codex", "gpt-5.4"))).toBe(1);

  const series = buildDailyBarSeries({
    days,
    modelDaily: [
      {
        day: "2026-12-11",
        agentKind: "claude-code",
        model: "claude-sonnet-4-6",
        money: gatewayMoney(8.0),
        apiMoney: gatewayMoney(8.0),
        subscriptionEstimateMoney: zeroUsageMoney("value-estimate"),
        tokens: 80_000,
      },
      {
        day: "2026-12-11",
        agentKind: "codex",
        model: "gpt-5.4",
        money: gatewayMoney(2.0),
        apiMoney: gatewayMoney(2.0),
        subscriptionEstimateMoney: zeroUsageMoney("value-estimate"),
        tokens: 20_000,
      },
    ],
    colorOrder,
    todayKey: "2026-12-11",
    othersLabel: "Others",
  });
  expect(series.list.length).toBe(30);
  expect(series.currency).toBe("USD");
  expect(series.max).toBe(12);
  expect(series.ticks.length).toBeGreaterThan(0);
  const todayBar = series.list[series.list.length - 1];
  expect(todayBar.day).toBe("2026-12-11");
  expect(todayBar.segments.length).toBe(2);
  expect(todayBar.segments[1].label).toBe("Others");
  expect(todayBar.showRemainder).toBe(true);
  expect(Math.abs(todayBar.remainder - 2.0) < 1e-4).toBe(true);
});

test("HomeUsageDashboard account-isolated cold-restart persistence, logout reset, and 140-day Real wire contract", async () => {
  const originalFetch = globalThis.fetch;
  try {
    setActivePersistenceOwner("acct-usage-a");
    setHomeUsageDashboardCollapsed(true);
    setHomeUsageDashboardEnabled(false);
    expect(homeUsageDashboardCollapsed()).toBe(true);
    expect(homeUsageDashboardEnabled()).toBe(false);

    // Logout resets to defaults
    resetM3AccountState();
    resetP2NodeState();
    expect(homeUsageDashboardCollapsed()).toBe(false);
    expect(homeUsageDashboardEnabled()).toBe(true);
    expect(homeUsageDashboardLoaded()).toBe(false);

    // Account B stays unaffected
    setActivePersistenceOwner("acct-usage-b");
    loadPersonalPrefsFromStorage("acct-usage-b");
    await new Promise((r) => setTimeout(r, 20));
    expect(homeUsageDashboardCollapsed()).toBe(false);
    expect(homeUsageDashboardEnabled()).toBe(true);

    // Returning to Account A hydrates collapsed=true & enabled=false
    setActivePersistenceOwner("acct-usage-a");
    loadPersonalPrefsFromStorage("acct-usage-a");
    await new Promise((r) => setTimeout(r, 20));
    expect(homeUsageDashboardCollapsed()).toBe(true);
    expect(homeUsageDashboardEnabled()).toBe(false);

    // Real-mode 140-day wire contract: fetches operator_usage(days:140) & POST /team/v1/me/usage-history({ days: 140 })
    const captured: Array<{ method: string; url: string; body?: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      captured.push({ method, url, body });
      if (url.includes("/rpc")) {
        return new Response(JSON.stringify({ result: { records: [] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ daily_by_engine_model: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const creds: AwbSessionCredentials = {
      controlPlaneUrl: "https://cp.test",
      userId: "u-usage",
      username: "tester",
      displayName: "Tester",
      nodeId: "node-1",
      nodeUrl: "https://node.test",
      nodeAccessToken: "tok-1",
      nodeExpiresAt: Date.now() + 60_000,
    };
    await refreshHomeUsageDashboardAction("real", creds);
    expect(homeUsageDashboardLoaded()).toBe(true);
    expect(homeUsageDashboardRefreshing()).toBe(false);
    const rpcCall = captured.find((c) => c.url.includes("/rpc"));
    expect(rpcCall?.method).toBe("POST");
    expect(rpcCall?.body?.method).toBe("operator_usage");
    expect(rpcCall?.body?.params).toEqual({ days: 140 });
    const cpCall = captured.find((c) => c.url.endsWith("/me/usage-history"));
    expect(cpCall?.url).toBe("https://cp.test/me/usage-history");
    expect(cpCall?.method).toBe("POST");
    expect(cpCall?.body).toEqual({ days: 140 });
  } finally {
    globalThis.fetch = originalFetch;
    resetM3AccountState();
    resetP2NodeState();
    setActivePersistenceOwner(null);
  }
});
