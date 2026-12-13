/**
 * UsageHeatmap — GitHub-style daily activity heatmap (intensity = daily spend or daily tokens).
 *
 * Ported from upstream `components/new-chat/UsageHeatmap.tsx`:
 *   - 12×12px cells (`HEATMAP_CELL_PX`), 3px gaps (`HEATMAP_GAP_PX`), 2px rounded corners.
 *   - 20-week default window (`MIN_HEATMAP_WEEKS = 20`) or adaptive 4-row / 7-row `"auto"` mode
 *     for Settings Usage History (`metric="tokens"`, never showing monetary amounts).
 *   - 4-quantile bucketing over visible dates with theme-derived color ramp (`HEATMAP_LEVEL_MIX`)
 *     computed via `compositeHexOver` / `withHexAlpha` (zero literal colors).
 */
import { effect, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { currentLocale, tr, trVars } from "../../i18n";
import { FONT, SPACE } from "../../theme/scale";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";
import {
  buildHeatmapGrid,
  formatCompactTokens,
  formatMoney,
  HEATMAP_CELL_PX,
  HEATMAP_GAP_PX,
  parseDayKey,
  resolveHeatmapCellColor,
  type HeatCell,
  type UsageHistoryDay,
} from "./usageDashboardModel";

export interface UsageHeatmapProps {
  days: () => readonly UsageHistoryDay[];
  todayKey: () => string;
  windowDays: number | "auto";
  metric?: "money" | "tokens";
  fillWidth?: boolean;
  maxHistoryDays?: number;
  selectedDay?: () => string | null;
  onDayClick?: (day: string) => void;
  onVisibleWeeksChange?: (weeks: number) => void;
  /** Optional accent color token override (defaults to `accent-emphasis`). */
  accentToken?: BeatriceColorKey;
  testID?: string;
}

export function UsageHeatmap(props: UsageHeatmapProps) {
  const tokens = () => activeTheme().tokens;
  const metric = () => props.metric ?? "money";
  const availableWidth = signal(0);
  const rootId = props.testID ?? "usage-heatmap";

  const grid = () =>
    buildHeatmapGrid({
      days: props.days(),
      todayKey: props.todayKey(),
      windowDays: props.windowDays,
      metric: metric(),
      fillWidth: props.fillWidth,
      maxHistoryDays: props.maxHistoryDays,
      availableWidth: availableWidth(),
      locale: currentLocale(),
    });

  effect(() => {
    props.onVisibleWeeksChange?.(grid().reportedWeeks);
  });

  // Upstream UsageHeatmap.tsx:306-310: scale square cell size to fill container width when fillWidth is enabled.
  const cellWidth = () => {
    const colCount = Math.max(1, grid().columns.length);
    const w = availableWidth();
    if (!props.fillWidth || !(w > 0)) return HEATMAP_CELL_PX;
    return Math.max(
      HEATMAP_CELL_PX,
      Math.floor((w - HEATMAP_GAP_PX * 2 - (colCount - 1) * HEATMAP_GAP_PX) / colCount),
    );
  };
  const colPitch = () => cellWidth() + HEATMAP_GAP_PX;

  function formatCellTooltip(cell: HeatCell): string {
    if (metric() === "tokens") {
      const summary =
        cell.tokens > 0
          ? trVars("usageDashboard.tokensOnly", { tokens: formatCompactTokens(cell.tokens) })
          : tr("usageHistory.heatmap.emptyCell");
      return `${cell.day} · ${summary}`;
    }
    const tokenPart =
      cell.tokens > 0
        ? ` · ${trVars("usageDashboard.tokensOnly", { tokens: formatCompactTokens(cell.tokens) })}`
        : "";
    return `${cell.day} · ${formatMoney(cell.money)}${tokenPart}`;
  }

  function formatMonthRangeLabel(dayKey: string): string {
    try {
      return new Intl.DateTimeFormat(currentLocale(), {
        year: "numeric",
        month: "short",
      }).format(parseDayKey(dayKey));
    } catch {
      return dayKey.slice(0, 7);
    }
  }

  const surfaceBg = () => themeColor("surface", tokens().surfaceCard);
  const chipBg = () => themeColor("surface-chip", tokens().surfaceHover);
  const accentHex = () =>
    themeColor(props.accentToken ?? "accent-emphasis", tokens().accentBg);
  const focusRing = () => themeColor("focus-ring", tokens().accentBg);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);

  const totalPlotWidth = () =>
    Math.max(cellWidth(), grid().columns.length * colPitch() - HEATMAP_GAP_PX);

  return (
    <View
      testID={rootId}
      onLayout={({ bounds }) => {
        const next = Math.max(0, Math.floor(bounds.size.width));
        if (next !== availableWidth()) availableWidth.set(next);
      }}
      style={{ width: "100%", minWidth: 0 }}
    >
      <Scroll horizontal style={{ width: "100%", minWidth: 0 }}>
        <View style={{ padding: HEATMAP_GAP_PX, gap: SPACE["1.5"] }}>
          {/* Month labels row (14px height, right-aligning trailing labels to avoid clip) */}
          <View
            testID={`${rootId}-months`}
            style={{
              position: "relative",
              height: 14,
              width: totalPlotWidth(),
            }}
          >
            <Each of={grid().monthLabels} key={(m) => `${m.col}-${m.text}`}>
              {(m) => {
                const isNearRight = () => grid().columns.length - m().col < 3;
                return (
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      ...(isNearRight() ? { right: 0 } : { left: m().col * colPitch() }),
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["10"],
                        lineHeight: 14,
                        color: textTertiary(),
                        numberOfLines: 1,
                      }}
                    >
                      {m().text}
                    </Text>
                  </View>
                );
              }}
            </Each>
          </View>

          {/* Week columns grid */}
          <View style={{ flexDirection: "row", gap: HEATMAP_GAP_PX }}>
            <Each of={grid().columns} key={(_, ci) => ci}>
              {(col) => (
                <View style={{ flexDirection: "column", gap: HEATMAP_GAP_PX }}>
                  <Each of={col()} key={(cell) => cell.day}>
                    {(cell) => {
                      const c = () => cell();
                      const bg = () =>
                        resolveHeatmapCellColor(c().level, surfaceBg(), chipBg(), accentHex());
                      const isSelected = () =>
                        Boolean(props.selectedDay && props.selectedDay() === c().day);
                      const sz = () => cellWidth();
                      return (
                        <If
                          when={!c().placeholder}
                          else={<View style={{ width: sz(), height: sz() }} />}
                        >
                          <If
                            when={Boolean(props.onDayClick)}
                            else={
                              <View
                                testID={`${rootId}-cell-${c().day}`}
                                tooltip={beatriceTooltip(formatCellTooltip(c()), undefined, "top")}
                                style={{
                                  width: sz(),
                                  height: sz(),
                                  // Upstream UsageHeatmap.tsx:374 `rounded-[2px]`
                                  borderRadius: 2,
                                  backgroundColor: bg(),
                                }}
                              />
                            }
                          >
                            <Button
                              testID={`${rootId}-cell-${c().day}`}
                              accessibilityLabel={formatCellTooltip(c())}
                              accessibilityState={{ selected: isSelected() }}
                              tooltip={beatriceTooltip(formatCellTooltip(c()), undefined, "top")}
                              onPress={() => props.onDayClick?.(c().day)}
                              activeStyle={{ opacity: 0.78 }}
                              style={{
                                width: sz(),
                                height: sz(),
                                // Upstream UsageHeatmap.tsx:374 `rounded-[2px]`
                                borderRadius: 2,
                                backgroundColor: bg(),
                                borderWidth: isSelected() ? 1.5 : 0,
                                borderColor: isSelected() ? focusRing() : "transparent",
                              }}
                            />
                          </If>
                        </If>
                      );
                    }}
                  </Each>
                </View>
              )}
            </Each>
          </View>
        </View>
      </Scroll>

      {/* Date range caption when fillWidth is enabled (upstream UsageHeatmap.tsx:418-423) */}
      <If when={Boolean(props.fillWidth && grid().firstVisibleDay && props.todayKey())}>
        <View
          style={{
            marginTop: SPACE["2"],
            paddingHorizontal: HEATMAP_GAP_PX,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: textTertiary() }}>
            {formatMonthRangeLabel(grid().firstVisibleDay!)}
          </Text>
          <Text style={{ fontSize: FONT["11"], color: textTertiary() }}>
            {formatMonthRangeLabel(props.todayKey())}
          </Text>
        </View>
      </If>
    </View>
  );
}
