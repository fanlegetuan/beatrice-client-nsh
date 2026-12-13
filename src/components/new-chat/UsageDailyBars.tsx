/**
 * UsageDailyBars — 30-day daily spend stacked bar chart segmented by top models.
 *
 * Ported from upstream `components/new-chat/UsageDailyBars.tsx`:
 *   - Chart height: `96px` (`DAILY_BARS_HEIGHT_PX`), `gap: 6` between Y-axis ticks & plot.
 *   - Fixed `30px` Y-axis column with `niceTicks(max)` (up to 3 ticks) & `1px` `border-default`
 *     reference lines (`opacity: 0.5`).
 *   - 30 bars (`gap: 3`, `rounded-[2px]`), stacked bottom-to-top by model rank (`RANK_MIX`),
 *     with neutral `surface-chip` unclassified top segment (> 1%) or monochrome fallback when
 *     per-model split has not accumulated yet.
 */
import { Text, View } from "nsh";
import { tr, trVars } from "../../i18n";
import { FONT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";
import {
  buildDailyBarSeries,
  DAILY_BARS_HEIGHT_PX,
  formatCompactTokens,
  formatDailyBarTickLabel,
  formatMoney,
  resolveDailyBarFallbackColor,
  resolveUsageRankColor,
  type DailyBarItem,
  type MoneyCurrency,
  type RegionalMoney,
  type UsageHistoryDay,
  type UsageHistoryModelDay,
} from "./usageDashboardModel";

export interface UsageDailyBarsProps {
  days: () => readonly UsageHistoryDay[];
  modelDaily: () => readonly UsageHistoryModelDay[];
  colorOrder: () => readonly string[];
  todayKey: () => string;
  testID?: string;
}

export function UsageDailyBars(props: UsageDailyBarsProps) {
  const tokens = () => activeTheme().tokens;

  const series = () =>
    buildDailyBarSeries({
      days: props.days(),
      modelDaily: props.modelDaily(),
      colorOrder: props.colorOrder(),
      todayKey: props.todayKey(),
      othersLabel: tr("usageDashboard.othersLegend"),
    });

  const surfaceBg = () => themeColor("surface", tokens().surfaceCard);
  const chipBg = () => themeColor("surface-chip", tokens().surfaceHover);
  const accentHex = () => themeColor("accent-emphasis", tokens().accentBg);
  const borderDefault = () => themeColor("border-default", tokens().borderDefault);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);

  function buildBarTooltip(bar: DailyBarItem, currency: MoneyCurrency): string {
    const makeMoney = (amount: number, approximate: boolean, kind: "actual-cost" | "value-estimate" = "actual-cost"): RegionalMoney => ({
      amount,
      currency,
      approximate,
      kind,
    });
    const tokensSuffix =
      bar.tokens > 0
        ? ` · ${trVars("usageDashboard.tokensOnly", { tokens: formatCompactTokens(bar.tokens) })}`
        : "";
    const lines: string[] = [
      `${bar.day} · ${formatMoney(makeMoney(bar.effectiveAmount, bar.approximate))}${tokensSuffix}`,
    ];
    const subEstSum = bar.segments.reduce((acc, s) => acc + s.subscriptionEstimateAmount, 0);
    if (subEstSum > 0) {
      lines.push(
        trVars("usageDashboard.dailyEstimatedTooltip", {
          api: formatMoney(makeMoney(bar.actualAmount, false)),
          subscription: formatMoney(makeMoney(subEstSum, true, "value-estimate")),
        }),
      );
    }
    for (const seg of bar.segments) {
      const tokensPart = trVars("usageDashboard.tokensOnly", {
        tokens: formatCompactTokens(seg.tokens),
      });
      lines.push(
        seg.amount > 0
          ? `${seg.label}: ${formatMoney(makeMoney(seg.amount, seg.subscriptionEstimateAmount > 0))} · ${tokensPart}`
          : `${seg.label}: ${tokensPart}`,
      );
    }
    if (bar.showRemainder) {
      lines.push(
        `${tr("usageDashboard.unclassified")}: ${formatMoney(makeMoney(bar.remainder, bar.approximate))}`,
      );
    }
    return lines.join("\n");
  }

  return (
    <View
      testID={props.testID ?? "usage-daily-bars"}
      style={{
        flexDirection: "row",
        gap: 6,
        height: DAILY_BARS_HEIGHT_PX,
        width: "100%",
      }}
    >
      {/* Y-axis ticks column (upstream UsageDailyBars.tsx:189-201) */}
      <If when={series().ticks.length > 0}>
        <View
          testID="usage-daily-bars-yaxis"
          style={{
            position: "relative",
            width: 30,
            height: DAILY_BARS_HEIGHT_PX,
            flexShrink: 0,
          }}
        >
          <Each of={series().ticks} key={(v) => v}>
            {(tickVal) => {
              const bottomPx = () => {
                const max = series().max;
                if (!(max > 0)) return 0;
                return Math.max(0, Math.min(DAILY_BARS_HEIGHT_PX - 10, Math.round((tickVal() / max) * DAILY_BARS_HEIGHT_PX) - 5));
              };
              return (
                <View
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: bottomPx(),
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["10"],
                      lineHeight: 10,
                      color: textTertiary(),
                      numberOfLines: 1,
                    }}
                  >
                    {formatDailyBarTickLabel(tickVal(), series().currency)}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
      </If>

      {/* Plot area: horizontal reference rules + 30 stacked bars */}
      <View
        style={{
          position: "relative",
          flex: 1,
          minWidth: 0,
          height: DAILY_BARS_HEIGHT_PX,
        }}
      >
        <Each of={series().ticks} key={(v) => v}>
          {(tickVal) => {
            const bottomPx = () => {
              const max = series().max;
              return max > 0 ? Math.round((tickVal() / max) * DAILY_BARS_HEIGHT_PX) : 0;
            };
            return (
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: bottomPx(),
                  height: 1,
                  backgroundColor: borderDefault(),
                  opacity: 0.5,
                }}
              />
            );
          }}
        </Each>

        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            flexDirection: "row",
            alignItems: "flex-end",
            gap: 3,
          }}
        >
          <Each of={series().list} key={(b) => b.day}>
            {(bar) => {
              const b = () => bar();
              const ratio = () => (series().max > 0 ? b().effectiveAmount / series().max : 0);
              const barHeight = () =>
                b().effectiveAmount > 0
                  ? Math.max(3, Math.round(ratio() * DAILY_BARS_HEIGHT_PX))
                  : 2;
              const drawSegs = () => b().segments.filter((s) => s.amount > 0);
              const hasSegments = () => drawSegs().length > 0;
              const topDownSegs = () => [...drawSegs()].reverse();

              return (
                <View
                  testID={`usage-daily-bar-${b().day}`}
                  tooltip={beatriceTooltip(buildBarTooltip(b(), series().currency), undefined, "top")}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: barHeight(),
                    // Upstream UsageDailyBars.tsx:260 `rounded-[2px]`
                    borderRadius: 2,
                    overflow: "hidden",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                    backgroundColor: hasSegments()
                      ? "transparent"
                      : resolveDailyBarFallbackColor(
                          b().effectiveAmount,
                          ratio(),
                          surfaceBg(),
                          chipBg(),
                          accentHex(),
                        ),
                  }}
                >
                  <If when={b().showRemainder && b().effectiveAmount > 0}>
                    <View
                      style={{
                        flex: (b().remainder / b().effectiveAmount) * 100,
                        width: "100%",
                        backgroundColor: chipBg(),
                      }}
                    />
                  </If>
                  <If when={hasSegments() && b().effectiveAmount > 0}>
                    <Each of={topDownSegs()} key={(s) => s.rank}>
                      {(seg) => (
                        <View
                          style={{
                            flex: (seg().amount / b().effectiveAmount) * 100,
                            width: "100%",
                            backgroundColor: resolveUsageRankColor(
                              seg().rank,
                              surfaceBg(),
                              chipBg(),
                              accentHex(),
                            ),
                          }}
                        />
                      )}
                    </Each>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </View>
    </View>
  );
}
