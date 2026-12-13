/**
 * HomeUsageDashboard — New-chat Home screen Token & Spend Dashboard.
 *
 * Ported from upstream `components/new-chat/HomeUsageDashboard.tsx`:
 *   - Collapsible rounded-xl card (`surface`, `border-default`, `p-[14px]`), collapsed flag
 *     persisted per account (`homeUsageDashboardCollapsed`).
 *   - Collapsed state: full-card click expands + 1-line summary (`Today · Tokens · Streak · 30d`).
 *   - Expanded state:
 *       1. 5-column `StatCell` strip (Today vs soft daily limit + 2x anomaly warning, Tokens
 *          today/30d with top-5 distribution tooltip, Monthly vs budget, Active streak, Last 30d).
 *       2. Left `UsageHeatmap` (20 weeks / 140 days) + Right `UsageDailyBars` (30 days stacked by model).
 */
import { signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { beatriceTooltip } from "../ui";
import { UsageDailyBars } from "./UsageDailyBars";
import { UsageHeatmap } from "./UsageHeatmap";
import {
  buildTokenDistributionRows,
  createEmptyUsageHistoryPayload,
  DAILY_SOFT_LIMIT_FACTOR,
  formatCompactMoney,
  formatCompactTokens,
  formatMoney,
  gatewayMoney,
  HEATMAP_WINDOW_DAYS,
  isSameDisplayedTodaySpend,
  UNKNOWN_VALUE,
  USAGE_TOP_MODELS,
  usageModelKey,
  zeroUsageMoney,
  type MoneyCurrency,
  type RegionalMoney,
  type UsageHistoryModel,
  type UsageHistoryPayload,
} from "./usageDashboardModel";

export interface HomeUsageAccountQuota {
  todaySpend?: number | null;
  spend?: number | null;
  maxBudget?: number | null;
  currency?: MoneyCurrency;
}

export interface HomeUsageDashboardProps {
  /** Aggregated usage payload (`null` renders fixed-height placeholder dashes). */
  history: () => UsageHistoryPayload | null;
  /** Optional account monthly/daily budget snapshot (e.g., LiteLLM / gateway quota). */
  accountQuota?: () => HomeUsageAccountQuota | null;
  collapsed: () => boolean;
  onToggleCollapsed: () => void;
  refreshing?: () => boolean;
  testID?: string;
}

function modelTokenTotal(m: UsageHistoryModel): number {
  return m.inputTokens + m.outputTokens + m.cacheReadTokens + m.cacheCreateTokens;
}

function StatCell(props: {
  testID: string;
  value: () => string;
  label: () => string;
  warning?: () => boolean;
  tooltipText?: () => string | null;
}) {
  const tokens = () => activeTheme().tokens;
  const tip = () => props.tooltipText?.() ?? null;
  return (
    <View
      testID={props.testID}
      tooltip={tip() ? beatriceTooltip(tip()!, undefined, "top") : undefined}
      style={{
        flex: 1,
        minWidth: 112,
        borderRadius: RADIUS.lg,
        backgroundColor: themeColor("surface-chip", tokens().surfaceHover),
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
        gap: 2,
      }}
    >
      <Text
        style={{
          fontSize: FONT.sm,
          fontWeight: WEIGHT.semibold,
          lineHeight: 20,
          color: props.warning?.()
            ? themeColor("warning-accent", tokens().warning)
            : themeColor("text-primary", tokens().textPrimary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {props.value()}
      </Text>
      <Text
        style={{
          fontSize: FONT["11"],
          lineHeight: 14,
          color: themeColor("text-tertiary", tokens().textTertiary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {props.label()}
      </Text>
    </View>
  );
}

export function HomeUsageDashboard(props: HomeUsageDashboardProps) {
  const tokens = () => activeTheme().tokens;
  const emptyLayout = createEmptyUsageHistoryPayload();
  const hasHistoryData = () => props.history() !== null;
  const layoutHistory = () => props.history() ?? emptyLayout;
  const quota = () => props.accountQuota?.() ?? null;
  const collapsed = () => props.collapsed();
  const refreshing = () => Boolean(props.refreshing?.());

  const hasMonthly = () => {
    const q = quota();
    return Boolean(q && typeof q.maxBudget === "number" && q.maxBudget > 0);
  };

  const accountTodayMoney = (): RegionalMoney | null => {
    const q = quota();
    if (!q || typeof q.todaySpend !== "number") return null;
    return gatewayMoney(q.todaySpend, q.currency ?? "USD");
  };

  const displayTodaySpend = () => accountTodayMoney() ?? layoutHistory().totals.today;
  const hasSpendValue = () => hasHistoryData() || accountTodayMoney() !== null;

  const showLocalSpendAnomaly = () =>
    layoutHistory().anomaly.isAnomalous &&
    isSameDisplayedTodaySpend(accountTodayMoney(), layoutHistory().totals.today);

  const softDailyLimitMoney = (): RegionalMoney | null => {
    const q = quota();
    if (!hasMonthly() || !q || typeof q.maxBudget !== "number") return null;
    return gatewayMoney((q.maxBudget / 30) * DAILY_SOFT_LIMIT_FACTOR, q.currency ?? "USD");
  };

  const todayValue = () => {
    if (!hasSpendValue()) return UNKNOWN_VALUE;
    const limit = softDailyLimitMoney();
    return limit
      ? `${formatMoney(displayTodaySpend())} / ${formatCompactMoney(limit)}`
      : formatMoney(displayTodaySpend());
  };

  const anomalyTip = (): string | null =>
    showLocalSpendAnomaly()
      ? trVars("usageDashboard.anomalyTooltip", {
          avg: formatMoney(layoutHistory().anomaly.trailing7DayAvg ?? zeroUsageMoney()),
        })
      : null;

  const hasTokens = () => layoutHistory().totals.last30DaysTokens > 0;
  const tokenValue = () =>
    hasHistoryData() && hasTokens()
      ? `${formatCompactTokens(layoutHistory().totals.todayTokens)} / ${formatCompactTokens(layoutHistory().totals.last30DaysTokens)}`
      : `${UNKNOWN_VALUE} / ${UNKNOWN_VALUE}`;

  const tokenDistributionTip = (): string | null => {
    if (!hasHistoryData() || !hasTokens()) return null;
    const total = layoutHistory().totals.last30DaysTokens;
    const rows = buildTokenDistributionRows(
      layoutHistory().models.map((m) => ({ model: m.model, tokens: modelTokenTotal(m) })),
    );
    if (rows.length === 0) return null;
    const header = trVars("usageDashboard.tokenDistributionTitle", {
      total: formatCompactTokens(total),
    });
    const detailLines = rows.map(
      (r) =>
        `${r.model}  ${trVars("usageDashboard.tokenDistributionRow", {
          tokens: formatCompactTokens(r.tokens),
          pct: Math.round((r.tokens / total) * 100),
        })}`,
    );
    return [header, ...detailLines].join("\n");
  };

  const monthlyValue = () => {
    const q = quota();
    if (!hasMonthly() || !q || typeof q.maxBudget !== "number") {
      return `${UNKNOWN_VALUE} / ${UNKNOWN_VALUE}`;
    }
    const spent = typeof q.spend === "number" ? q.spend : 0;
    const cur = q.currency ?? "USD";
    return `${formatCompactMoney(gatewayMoney(spent, cur))} / ${formatCompactMoney(gatewayMoney(q.maxBudget, cur))}`;
  };

  const streakValue = () =>
    hasHistoryData()
      ? trVars("usageDashboard.streakValue", {
          current: layoutHistory().streak.current,
          longest: layoutHistory().streak.longest,
        })
      : `${UNKNOWN_VALUE} / ${UNKNOWN_VALUE}`;

  const last30DaysValue = () =>
    hasHistoryData()
      ? formatMoney(layoutHistory().totals.last30DaysWithEstimatedValue)
      : UNKNOWN_VALUE;

  const last30DaysLabel = () =>
    layoutHistory().totals.last30DaysEstimatedValue.amount > 0
      ? tr("usageDashboard.last30dWithEstimate")
      : tr("usageDashboard.last30d");

  const last30DaysTip = (): string | null => {
    const t = layoutHistory().totals;
    if (!hasHistoryData() || !(t.last30DaysEstimatedValue.amount > 0)) return null;
    return trVars("usageDashboard.last30dTooltip", {
      api: formatMoney(t.last30Days),
      subscription: formatMoney(t.last30DaysEstimatedValue),
      total: formatMoney(t.last30DaysWithEstimatedValue),
    });
  };

  const colorOrder = () =>
    layoutHistory()
      .models.slice(0, USAGE_TOP_MODELS)
      .map((m) => usageModelKey(m.agentKind, m.model));

  const collapsedSummaryText = () => {
    const todayStr = trVars("usageDashboard.collapsedToday", {
      v: hasSpendValue() ? formatMoney(displayTodaySpend()) : UNKNOWN_VALUE,
    });
    const tokStr = trVars("usageDashboard.collapsedTokens", {
      v:
        hasHistoryData() && hasTokens()
          ? formatCompactTokens(layoutHistory().totals.todayTokens)
          : UNKNOWN_VALUE,
    });
    const streakStr = hasHistoryData()
      ? trVars("usageDashboard.collapsedStreak", { n: layoutHistory().streak.current })
      : UNKNOWN_VALUE;
    const last30Str = trVars("usageDashboard.collapsedLast30", { v: last30DaysValue() });
    return { todayStr, rest: ` · ${tokStr} · ${streakStr} · ${last30Str}` };
  };

  const chartsWide = signal(true);
  const rootId = props.testID ?? "home-usage-dashboard";

  const headerTitle = () => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
      <Text
        style={{
          fontSize: FONT.xs,
          fontWeight: WEIGHT.medium,
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {tr("usageDashboard.title")}
      </Text>
      <If when={refreshing()}>
        <View
          testID="home-usage-refreshing"
          style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}
        >
          <Spinner size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
          <Text
            style={{
              fontSize: FONT["10"],
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {tr("usageDashboard.updating")}
          </Text>
        </View>
      </If>
    </View>
  );

  return (
    <If
      when={collapsed()}
      else={
        <View
          testID={rootId}
          style={{
            width: "100%",
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
            padding: SPACE["3.5"],
          }}
        >
          {/* Expanded header: chevron-only collapse so chart interactions never accidentally collapse */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["3"],
              marginBottom: SPACE["2.5"],
            }}
          >
            {headerTitle()}
            <Button
              testID="home-usage-toggle-btn"
              accessibilityLabel={tr("usageDashboard.collapse")}
              onPress={() => props.onToggleCollapsed()}
              hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }}
              activeStyle={{ opacity: 0.78 }}
              style={{
                width: 22,
                height: 22,
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon
                name="chevron-down"
                size={14}
                color={themeColor("text-tertiary", tokens().textTertiary)}
              />
            </Button>
          </View>

          {/* Expanded 5-cell stat strip + responsive 2-column charts */}
          <View testID="home-usage-expanded-body" style={{ gap: SPACE["3.5"] }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
              <StatCell
                testID="home-usage-stat-today"
                value={todayValue}
                label={() => tr("usageDashboard.today")}
                warning={showLocalSpendAnomaly}
                tooltipText={anomalyTip}
              />
              <StatCell
                testID="home-usage-stat-tokens"
                value={tokenValue}
                label={() => tr("usageDashboard.tokensCell")}
                tooltipText={tokenDistributionTip}
              />
              <StatCell
                testID="home-usage-stat-monthly"
                value={monthlyValue}
                label={() => tr("usageDashboard.monthly")}
              />
              <StatCell
                testID="home-usage-stat-streak"
                value={streakValue}
                label={() => tr("usageDashboard.streak")}
              />
              <StatCell
                testID="home-usage-stat-last30d"
                value={last30DaysValue}
                label={last30DaysLabel}
                tooltipText={last30DaysTip}
              />
            </View>

            <View
              onLayout={({ bounds }) => {
                if (bounds.size.width > 0) chartsWide.set(bounds.size.width >= 540);
              }}
              style={{
                flexDirection: chartsWide() ? "row" : "column",
                alignItems: chartsWide() ? "flex-start" : "stretch",
                gap: chartsWide() ? SPACE["5"] : SPACE["3.5"],
              }}
            >
              <View style={{ flexShrink: 0, maxWidth: "100%" }}>
                <UsageHeatmap
                  days={() => layoutHistory().days}
                  todayKey={() => layoutHistory().todayKey}
                  windowDays={HEATMAP_WINDOW_DAYS}
                />
              </View>
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderLeftWidth: chartsWide() ? 1 : 0,
                  borderTopWidth: chartsWide() ? 0 : 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  paddingLeft: chartsWide() ? SPACE["5"] : 0,
                  paddingTop: chartsWide() ? 0 : SPACE["3.5"],
                  gap: SPACE["1.5"],
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["11"],
                    color: themeColor("text-tertiary", tokens().textTertiary),
                  }}
                >
                  {tr("usageDashboard.dailyTotalsTitle")}
                </Text>
                <UsageDailyBars
                  days={() => layoutHistory().days}
                  modelDaily={() => layoutHistory().modelDaily}
                  colorOrder={colorOrder}
                  todayKey={() => layoutHistory().todayKey}
                />
                <If when={layoutHistory().models.length === 0}>
                  <Text
                    testID="home-usage-empty-models"
                    style={{
                      fontSize: FONT["10"],
                      color: themeColor("text-tertiary", tokens().textTertiary),
                    }}
                  >
                    {tr("usageDashboard.emptyModels")}
                  </Text>
                </If>
              </View>
            </View>
          </View>
        </View>
      }
    >
      {/* Collapsed outer card: entire rounded-xl surface is hoverable & clickable to expand (upstream line 299-304) */}
      <Button
        testID={rootId}
        accessibilityLabel={tr("usageDashboard.expand")}
        tooltip={
          showLocalSpendAnomaly() && anomalyTip()
            ? beatriceTooltip(anomalyTip()!, undefined, "top")
            : undefined
        }
        onPress={() => props.onToggleCollapsed()}
        hoverStyle={{ backgroundColor: themeColor("surface-elevated", tokens().surfaceHover) }}
        activeStyle={{ opacity: 0.88 }}
        style={{
          width: "100%",
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface", tokens().surfaceCard),
          padding: SPACE["3.5"],
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["3"],
        }}
      >
        {headerTitle()}
        <View
          testID="home-usage-collapsed-summary"
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            justifyContent: "flex-end",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: showLocalSpendAnomaly() ? WEIGHT.medium : WEIGHT.normal,
              color: showLocalSpendAnomaly()
                ? themeColor("warning-accent", tokens().warning)
                : themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
            }}
          >
            {collapsedSummaryText().todayStr}
          </Text>
          <Text
            style={{
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {collapsedSummaryText().rest}
          </Text>
        </View>
        <View
          testID="home-usage-toggle-btn"
          style={{
            width: 22,
            height: 22,
            borderRadius: RADIUS.full,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon
            name="chevron-right"
            size={14}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
        </View>
      </Button>
    </If>
  );
}
