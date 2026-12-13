/**
 * usageDashboardModel — Pure logic for HomeUsageDashboard, UsageHeatmap, and UsageDailyBars.
 *
 * Ported from upstream:
 *   - `components/new-chat/HomeUsageDashboard.tsx` (lines 44-135)
 *   - `components/new-chat/UsageHeatmap.tsx` (lines 22-302)
 *   - `components/new-chat/UsageDailyBars.tsx` (lines 30-326)
 *   - `components/new-chat/usagePalette.ts` (lines 10-30)
 *   - `lib/usageFormat.ts` (lines 21-61)
 *
 * Strictly AWB compliant: only `"claude-code" | "codex"` engines (zero Pi engine);
 * color scales computed via `compositeHexOver` / `withHexAlpha` from active theme tokens
 * (zero hardcoded literal colors).
 */
import { compositeHexOver, withHexAlpha } from "../../theme/elevation";
import type { OperatorUsageRecord } from "../../transport/nodeM3/skillsPluginsApi";
import type { UsageHistoryRow } from "../../transport/nodeP2Client";
import type { AgentEngine } from "../../transport/types";
import { formatCompactTokens } from "../chat/messageActionBarModel";

export { formatCompactTokens };

/** Upstream `lib/usageFormat.ts:21`: soft daily limit = monthly budget / 30 * 4.5 (= 15% of monthly). */
export const DAILY_SOFT_LIMIT_FACTOR = 4.5;

/** Upstream `usagePalette.ts:10`: max top models getting dedicated shades; remaining collapse into "Others". */
export const USAGE_TOP_MODELS = 5;

/** Upstream `usagePalette.ts:13`: rank 0..USAGE_TOP_MODELS intensity ladder (last slot = "Others"). */
export const RANK_MIX: readonly number[] = [1, 0.75, 0.55, 0.4, 0.3, 0.18];

/** Upstream `UsageHeatmap.tsx:22-27`: cell/gap geometry, minimum weeks, and 4-quantile opacity ladder. */
export const HEATMAP_CELL_PX = 12;
export const HEATMAP_GAP_PX = 3;
export const MIN_HEATMAP_WEEKS = 20;
export const HEATMAP_LEVEL_MIX: readonly number[] = [0.22, 0.42, 0.68, 1];

/** Upstream `HomeUsageDashboard.tsx:46-50`: 20-week window, 1-cent epsilon, dash placeholder, top-5 token tooltip. */
export const HEATMAP_WINDOW_DAYS = 140;
export const ACCOUNT_LOCAL_TODAY_MATCH_EPSILON = 0.01;
export const UNKNOWN_VALUE = "—";
export const TOKEN_DISTRIBUTION_TOP_MODELS = 5;

/** Upstream `UsageDailyBars.tsx:30-31`: 30-day window & 96px bar chart height. */
export const DAILY_BARS_WINDOW_DAYS = 30;
export const DAILY_BARS_HEIGHT_PX = 96;

/** Upstream `main/usage/usageHistory.ts:55-60`: anomaly requires >= 3 active trailing days (>= $0.01), today >= $1, > 2x avg. */
export const ACTIVE_DAY_MIN_USD = 0.01;
export const ANOMALY_MIN_TODAY_SPEND = 1;
export const ANOMALY_MULTIPLIER = 2;
export const ANOMALY_MIN_ACTIVE_DAYS = 3;

export type MoneyCurrency = "USD" | "CNY";
export type MoneyKind = "actual-cost" | "value-estimate";

export interface RegionalMoney {
  amount: number;
  currency: MoneyCurrency;
  approximate: boolean;
  kind: MoneyKind;
}

export function zeroUsageMoney(
  kind: MoneyKind = "actual-cost",
  currency: MoneyCurrency = "USD",
): RegionalMoney {
  return { amount: 0, currency, approximate: kind === "value-estimate", kind };
}

export function gatewayMoney(amount: number, currency: MoneyCurrency = "USD"): RegionalMoney {
  return {
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    currency,
    approximate: false,
    kind: "actual-cost",
  };
}

function moneyPrefix(currency: MoneyCurrency): string {
  return currency === "CNY" ? "¥" : "$";
}

/** Upstream `lib/usageFormat.ts:51-55`: compact money (`$1.2k` for >= 1000, else rounded integer `$42`). */
export function formatCompactMoney(money: RegionalMoney): string {
  const prefix = moneyPrefix(money.currency);
  const amount = Number.isFinite(money.amount) ? Math.max(0, money.amount) : 0;
  if (amount >= 1000) return `${prefix}${(amount / 1000).toFixed(1)}k`;
  return `${prefix}${Math.round(amount)}`;
}

/** Upstream `lib/usageFormat.ts:58-61`: 2 decimals under 10, compact otherwise. */
export function formatMoney(money: RegionalMoney): string {
  const amount = Number.isFinite(money.amount) ? Math.max(0, money.amount) : 0;
  if (amount < 10) return `${moneyPrefix(money.currency)}${amount.toFixed(2)}`;
  return formatCompactMoney(money);
}

/** Upstream `UsageDailyBars.tsx:303-312`: preserve fractional labels under $10, stripping trailing zeros. */
export function formatDailyBarTickLabel(v: number, currency: MoneyCurrency): string {
  if (v >= 10) {
    return formatCompactMoney({ amount: v, currency, approximate: false, kind: "actual-cost" });
  }
  return `${moneyPrefix(currency)}${Number(v.toFixed(2))}`;
}

/**
 * Upstream `UsageDailyBars.tsx:318-326`: 1/2/2.5/5 × 10^k nice Y-axis ticks, at most 3 ticks,
 * capped at `max * 0.95` so the highest label never clips above the chart.
 */
export function niceTicks(max: number): number[] {
  if (!(max > 0) || !Number.isFinite(max)) return [];
  const rawStep = max / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rawStep) ?? 10 * pow;
  const ticks: number[] = [];
  for (let i = 1; i <= 3; i += 1) {
    const v = Number((step * i).toPrecision(12));
    if (v <= max * 0.95) ticks.push(v);
  }
  return ticks;
}

/**
 * Equivalent of CSS `color-mix(in srgb, accent P%, surface-chip)`:
 * flattens translucent `chipBg` over `surfaceBg` first, then composites `accent` at `fraction`.
 */
export function mixOverChipSurface(
  surfaceBg: string,
  chipBg: string,
  accentHex: string,
  fraction: number,
): string {
  const opaqueChip = compositeHexOver(surfaceBg, chipBg);
  return compositeHexOver(opaqueChip, withHexAlpha(accentHex, fraction));
}

export function resolveHeatmapCellColor(
  level: number,
  surfaceBg: string,
  chipBg: string,
  accentHex: string,
): string {
  if (level <= 0) return chipBg;
  const idx = Math.min(HEATMAP_LEVEL_MIX.length - 1, Math.max(0, level - 1));
  return mixOverChipSurface(surfaceBg, chipBg, accentHex, HEATMAP_LEVEL_MIX[idx]);
}

export function resolveUsageRankColor(
  rank: number,
  surfaceBg: string,
  chipBg: string,
  accentHex: string,
): string {
  const mix = RANK_MIX[Math.min(Math.max(0, rank), RANK_MIX.length - 1)];
  return mixOverChipSurface(surfaceBg, chipBg, accentHex, mix);
}

/** Upstream `UsageDailyBars.tsx:292-296`: monochrome bar fallback when per-model split is absent. */
export function resolveDailyBarFallbackColor(
  amount: number,
  ratio: number,
  surfaceBg: string,
  chipBg: string,
  accentHex: string,
): string {
  if (!(amount > 0)) return chipBg;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return mixOverChipSurface(surfaceBg, chipBg, accentHex, (35 + clamped * 55) / 100);
}

/** Upstream `usagePalette.ts:22-30`. */
export function usageModelKey(agentKind: string, model: string): string {
  return `${agentKind} ${model}`;
}

export function usageRankOf(colorOrder: readonly string[], key: string): number {
  const idx = colorOrder.indexOf(key);
  return idx >= 0 ? idx : colorOrder.length;
}

// ---------------------------------------------------------------------------
// Date Key Utilities (Local Calendar Anchor, DST-safe noon cursor)
// ---------------------------------------------------------------------------

export function localDayKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDayKey(dayKey: string): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function toDayKey(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

export function shiftDayKeyLocal(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, (d ?? 1) + deltaDays);
  return toDayKey(date);
}

export function startOfWeek(date: Date): Date {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() - result.getDay());
  return result;
}

export function calendarDayDistance(from: Date, to: Date): number {
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

// ---------------------------------------------------------------------------
// UsageHistoryPayload Types & Aggregation (AWB dual-engine, zero Pi)
// ---------------------------------------------------------------------------

export interface UsageHistoryDay {
  day: string;
  money: RegionalMoney;
  tokens?: number;
}

export interface UsageHistoryModel {
  agentKind: AgentEngine;
  model: string;
  money: RegionalMoney;
  estimatedMoney: RegionalMoney | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
}

export interface UsageHistoryModelDay {
  day: string;
  agentKind: AgentEngine;
  model: string;
  money: RegionalMoney;
  apiMoney: RegionalMoney;
  subscriptionEstimateMoney: RegionalMoney;
  tokens: number;
}

export interface UsageHistoryPayload {
  generatedAt: number;
  todayKey: string;
  days: UsageHistoryDay[];
  modelDaily: UsageHistoryModelDay[];
  models: UsageHistoryModel[];
  streak: { current: number; longest: number };
  totals: {
    today: RegionalMoney;
    last30Days: RegionalMoney;
    last30DaysWithEstimatedValue: RegionalMoney;
    last30DaysEstimatedValue: RegionalMoney;
    todayTokens: number;
    last30DaysTokens: number;
  };
  anomaly: { isAnomalous: boolean; trailing7DayAvg: RegionalMoney | null };
}

export function createEmptyUsageHistoryPayload(todayKey = localDayKey()): UsageHistoryPayload {
  return {
    generatedAt: Date.now(),
    todayKey,
    days: [],
    modelDaily: [],
    models: [],
    streak: { current: 0, longest: 0 },
    totals: {
      today: zeroUsageMoney(),
      last30Days: zeroUsageMoney(),
      last30DaysWithEstimatedValue: zeroUsageMoney(),
      last30DaysEstimatedValue: zeroUsageMoney("value-estimate"),
      todayTokens: 0,
      last30DaysTokens: 0,
    },
    anomaly: { isAnomalous: false, trailing7DayAvg: null },
  };
}

export interface TokenDistributionRow {
  model: string;
  tokens: number;
}

/** Upstream `HomeUsageDashboard.tsx:59-73`: merges same model across engines & takes top N. */
export function buildTokenDistributionRows(
  rows: readonly TokenDistributionRow[],
  limit: number = TOKEN_DISTRIBUTION_TOP_MODELS,
): TokenDistributionRow[] {
  const byModel = new Map<string, number>();
  for (const row of rows) {
    if (!(row.tokens > 0)) continue;
    byModel.set(row.model, (byModel.get(row.model) ?? 0) + row.tokens);
  }
  return Array.from(byModel, ([model, tokens]) => ({ model, tokens }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, limit);
}

/** Upstream `HomeUsageDashboard.tsx:120-130`: 1-cent epsilon between account snapshot and local sum. */
export function isSameDisplayedTodaySpend(
  accountTodaySpend: RegionalMoney | null,
  localTodaySpend: RegionalMoney,
): boolean {
  if (accountTodaySpend === null) return true;
  return (
    accountTodaySpend.currency === localTodaySpend.currency &&
    Math.abs(accountTodaySpend.amount - localTodaySpend.amount) <= ACCOUNT_LOCAL_TODAY_MATCH_EPSILON
  );
}

export function normalizeUsageEngine(raw: string | undefined): AgentEngine {
  return raw === "codex" ? "codex" : "claude-code";
}

/** Computes current active streak (ending today or yesterday) and longest historical streak. */
export function computeUsageStreak(
  activeDayKeys: readonly string[],
  todayKey: string,
): { current: number; longest: number } {
  const unique = Array.from(new Set(activeDayKeys.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayKey))).sort();
  if (unique.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    const gap = calendarDayDistance(parseDayKey(unique[i - 1]), parseDayKey(unique[i]));
    if (gap === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (gap > 1) {
      run = 1;
    }
  }

  const daySet = new Set(unique);
  let anchor = todayKey;
  if (!daySet.has(anchor)) {
    const yesterday = shiftDayKeyLocal(todayKey, -1);
    if (!daySet.has(yesterday)) {
      return { current: 0, longest };
    }
    anchor = yesterday;
  }
  let current = 0;
  let cursor = anchor;
  while (daySet.has(cursor)) {
    current += 1;
    cursor = shiftDayKeyLocal(cursor, -1);
  }
  return { current, longest: Math.max(longest, current) };
}

/** Upstream `main/usage/usageHistory.ts:199-226`: today >= $1 and > 2× trailing 7-day avg, requiring >= 3 active trailing days (>= $0.01). */
export function computeSpendAnomaly(
  spendByDay: ReadonlyMap<string, number>,
  todayKey: string,
  currency: MoneyCurrency = "USD",
): { isAnomalous: boolean; trailing7DayAvg: RegionalMoney | null } {
  let sum = 0;
  let activeDays = 0;
  for (let i = 1; i <= 7; i += 1) {
    const v = spendByDay.get(shiftDayKeyLocal(todayKey, -i)) ?? 0;
    sum += v;
    if (v >= ACTIVE_DAY_MIN_USD) activeDays += 1;
  }
  if (activeDays < ANOMALY_MIN_ACTIVE_DAYS) {
    return { isAnomalous: false, trailing7DayAvg: null };
  }
  const avg = sum / 7;
  const todayAmount = spendByDay.get(todayKey) ?? 0;
  return {
    isAnomalous: todayAmount >= ANOMALY_MIN_TODAY_SPEND && avg > 0 && todayAmount > avg * ANOMALY_MULTIPLIER,
    trailing7DayAvg: gatewayMoney(avg, currency),
  };
}

/**
 * Aggregates AWB Execution Node `operatorUsageRecords` + Control Plane `personalUsageHistoryRows`
 * into the canonical `UsageHistoryPayload` consumed by HomeUsageDashboard, UsageHeatmap, and UsageDailyBars.
 */
export function buildUsageHistoryPayloadFromSources(args: {
  historyRows: readonly UsageHistoryRow[];
  operatorRecords: readonly OperatorUsageRecord[];
  todayKey?: string;
  currency?: MoneyCurrency;
}): UsageHistoryPayload {
  const todayKey = args.todayKey ?? localDayKey();
  const currency = args.currency ?? "USD";
  const last30Cutoff = shiftDayKeyLocal(todayKey, -(DAILY_BARS_WINDOW_DAYS - 1));

  const dayMap = new Map<string, { amount: number; tokens: number }>();
  const modelDayMap = new Map<string, UsageHistoryModelDay>();
  const model30Map = new Map<string, UsageHistoryModel>();

  const touchDay = (day: string, amount: number, tokens: number) => {
    const prev = dayMap.get(day) ?? { amount: 0, tokens: 0 };
    prev.amount += amount;
    prev.tokens += tokens;
    dayMap.set(day, prev);
  };

  // Operator usage records carry actual USD cost + input/output tokens.
  const operatorDayEngineModelSeen = new Set<string>();
  for (const rec of args.operatorRecords) {
    const day = (rec.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const engine = normalizeUsageEngine(rec.engine);
    const model = rec.model || "unknown";
    const cost = Number.isFinite(rec.costUsd) && rec.costUsd > 0 ? rec.costUsd : 0;
    const input = Math.max(0, Number(rec.inputTokens ?? 0));
    const output = Math.max(0, Number(rec.outputTokens ?? 0));
    const tokens = input + output;
    if (cost <= 0 && tokens <= 0) continue;

    operatorDayEngineModelSeen.add(`${day}|${engine}|${model}`);
    touchDay(day, cost, tokens);

    if (day >= last30Cutoff && day <= todayKey) {
      const mdKey = `${day}|${engine}|${model}`;
      const existingMd = modelDayMap.get(mdKey);
      if (existingMd) {
        existingMd.money.amount += cost;
        existingMd.apiMoney.amount += cost;
        existingMd.tokens += tokens;
      } else {
        modelDayMap.set(mdKey, {
          day,
          agentKind: engine,
          model,
          money: gatewayMoney(cost, currency),
          apiMoney: gatewayMoney(cost, currency),
          subscriptionEstimateMoney: zeroUsageMoney("value-estimate", currency),
          tokens,
        });
      }

      const mKey = usageModelKey(engine, model);
      const existingM = model30Map.get(mKey);
      if (existingM) {
        existingM.money.amount += cost;
        existingM.inputTokens += input;
        existingM.outputTokens += output;
      } else {
        model30Map.set(mKey, {
          agentKind: engine,
          model,
          money: gatewayMoney(cost, currency),
          estimatedMoney: null,
          inputTokens: input,
          outputTokens: output,
          cacheReadTokens: 0,
          cacheCreateTokens: 0,
        });
      }
    }
  }

  // Cross-node personal history rows add token counts (including cache read/create) without double-counting operator rows.
  for (const row of args.historyRows) {
    const day = (row.day || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const engine = normalizeUsageEngine(row.engine);
    const model = row.model || "unknown";
    const input = Math.max(0, Number(row.input_tokens ?? 0));
    const output = Math.max(0, Number(row.output_tokens ?? 0));
    const cacheRead = Math.max(0, Number(row.cache_read_tokens ?? 0));
    const cacheCreate = Math.max(0, Number(row.cache_creation_tokens ?? 0));
    const tokens = input + output + cacheRead + cacheCreate;
    if (tokens <= 0) continue;

    const dedupeKey = `${day}|${engine}|${model}`;
    if (operatorDayEngineModelSeen.has(dedupeKey)) {
      // Merge cache tokens into existing model record without double-counting base input/output.
      if (day >= last30Cutoff && day <= todayKey) {
        const extraCache = cacheRead + cacheCreate;
        if (extraCache > 0) {
          touchDay(day, 0, extraCache);
          const existingMd = modelDayMap.get(dedupeKey);
          if (existingMd) existingMd.tokens += extraCache;
          const existingM = model30Map.get(usageModelKey(engine, model));
          if (existingM) {
            existingM.cacheReadTokens += cacheRead;
            existingM.cacheCreateTokens += cacheCreate;
          }
        }
      }
      continue;
    }

    touchDay(day, 0, tokens);
    if (day >= last30Cutoff && day <= todayKey) {
      const existingMd = modelDayMap.get(dedupeKey);
      if (existingMd) {
        existingMd.tokens += tokens;
      } else {
        modelDayMap.set(dedupeKey, {
          day,
          agentKind: engine,
          model,
          money: zeroUsageMoney("actual-cost", currency),
          apiMoney: zeroUsageMoney("actual-cost", currency),
          subscriptionEstimateMoney: zeroUsageMoney("value-estimate", currency),
          tokens,
        });
      }
      const mKey = usageModelKey(engine, model);
      const existingM = model30Map.get(mKey);
      if (existingM) {
        existingM.inputTokens += input;
        existingM.outputTokens += output;
        existingM.cacheReadTokens += cacheRead;
        existingM.cacheCreateTokens += cacheCreate;
      } else {
        model30Map.set(mKey, {
          agentKind: engine,
          model,
          money: zeroUsageMoney("actual-cost", currency),
          estimatedMoney: null,
          inputTokens: input,
          outputTokens: output,
          cacheReadTokens: cacheRead,
          cacheCreateTokens: cacheCreate,
        });
      }
    }
  }

  const days: UsageHistoryDay[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, val]) => ({
      day,
      money: gatewayMoney(val.amount, currency),
      tokens: val.tokens,
    }));

  const models = Array.from(model30Map.values()).sort((a, b) => {
    const diff = b.money.amount - a.money.amount;
    if (Math.abs(diff) > 1e-9) return diff;
    const tokA = a.inputTokens + a.outputTokens + a.cacheReadTokens + a.cacheCreateTokens;
    const tokB = b.inputTokens + b.outputTokens + b.cacheReadTokens + b.cacheCreateTokens;
    return tokB - tokA;
  });

  const activeDayKeys = days.filter((d) => d.money.amount > 0 || (d.tokens ?? 0) > 0).map((d) => d.day);
  const streak = computeUsageStreak(activeDayKeys, todayKey);

  const spendByDay = new Map<string, number>();
  let last30Spend = 0;
  let last30Tokens = 0;
  for (const d of days) {
    spendByDay.set(d.day, d.money.amount);
    if (d.day >= last30Cutoff && d.day <= todayKey) {
      last30Spend += d.money.amount;
      last30Tokens += d.tokens ?? 0;
    }
  }

  const todayEntry = dayMap.get(todayKey);
  const anomaly = computeSpendAnomaly(spendByDay, todayKey, currency);

  return {
    generatedAt: Date.now(),
    todayKey,
    days,
    modelDaily: Array.from(modelDayMap.values()),
    models,
    streak,
    totals: {
      today: gatewayMoney(todayEntry?.amount ?? 0, currency),
      last30Days: gatewayMoney(last30Spend, currency),
      last30DaysWithEstimatedValue: gatewayMoney(last30Spend, currency),
      last30DaysEstimatedValue: zeroUsageMoney("value-estimate", currency),
      todayTokens: todayEntry?.tokens ?? 0,
      last30DaysTokens: last30Tokens,
    },
    anomaly,
  };
}

// ---------------------------------------------------------------------------
// UsageHeatmap Grid Builder (Upstream UsageHeatmap.tsx:64-302)
// ---------------------------------------------------------------------------

export interface HeatCell {
  day: string;
  money: RegionalMoney;
  tokens: number;
  level: number;
  placeholder: boolean;
}

export interface HeatmapMonthLabel {
  col: number;
  text: string;
}

export interface HeatmapGridResult {
  columns: HeatCell[][];
  monthLabels: HeatmapMonthLabel[];
  reportedWeeks: number;
  rowCount: number;
  firstVisibleDay: string | undefined;
}

function fitWeeksForWidth(width: number, cellSize = HEATMAP_CELL_PX): number {
  if (!(width > 0)) return 0;
  return Math.max(1, Math.floor((width + HEATMAP_GAP_PX) / (cellSize + HEATMAP_GAP_PX)));
}

export function adaptiveHistoryWindow(
  days: readonly UsageHistoryDay[],
  todayKey: string,
  metric: "money" | "tokens",
): number {
  const today = parseDayKey(todayKey);
  if (!todayKey || Number.isNaN(today.getTime())) return 183;
  const start = new Date(today.getFullYear(), today.getMonth() - 6, 1);
  const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  start.setDate(Math.min(today.getDate(), lastDay));
  const cutoff = toDayKey(start);
  const hasOlderUsage = days.some(
    (day) =>
      Boolean(day.day) &&
      day.day <= cutoff &&
      (metric === "tokens" ? (day.tokens ?? 0) : day.money.amount) > 0,
  );
  return hasOlderUsage ? 365 : calendarDayDistance(start, today) + 1;
}

/** Upstream `UsageHeatmap.tsx:93-99`. */
export function heatmapWeeksForWindow(todayKey: string, windowDays: number): number {
  const today = parseDayKey(todayKey);
  if (!todayKey || Number.isNaN(today.getTime()) || !(windowDays > 0)) return MIN_HEATMAP_WEEKS;
  const windowStart = new Date(today);
  windowStart.setDate(windowStart.getDate() - Math.ceil(windowDays) + 1);
  return Math.floor(calendarDayDistance(startOfWeek(windowStart), startOfWeek(today)) / 7) + 1;
}

/** Upstream `UsageHeatmap.tsx:102-143`. */
export function resolveHeatmapWeeks(args: {
  days: ReadonlyArray<{ day: string; money?: RegionalMoney; tokens?: number }>;
  todayKey: string;
  availableWidth: number;
  minimumWeeks?: number;
  windowDays?: number;
  metric?: "money" | "tokens";
  cellSize?: number;
}): number {
  const minWeeks = Math.max(
    MIN_HEATMAP_WEEKS,
    Math.ceil(args.minimumWeeks ?? MIN_HEATMAP_WEEKS),
    args.windowDays === undefined ? 0 : heatmapWeeksForWindow(args.todayKey, args.windowDays),
  );
  const today = parseDayKey(args.todayKey);
  if (!args.todayKey || Number.isNaN(today.getTime())) return minWeeks;

  const intensityOf = (day: { money?: RegionalMoney; tokens?: number }): number =>
    args.metric === "tokens" ? (day.tokens ?? 0) : (day.money?.amount ?? 0);
  const earliestDay = args.days
    .filter((d) => d.day && d.day <= args.todayKey && (args.metric === undefined || intensityOf(d) > 0))
    .map((d) => d.day)
    .sort()[0];
  const dataWeeks = earliestDay
    ? Math.floor(calendarDayDistance(startOfWeek(parseDayKey(earliestDay)), startOfWeek(today)) / 7) + 1
    : 0;
  const fitWeeks = fitWeeksForWidth(args.availableWidth, args.cellSize ?? HEATMAP_CELL_PX);
  const widthLimit = fitWeeks > 0 ? fitWeeks : minWeeks;
  return Math.max(minWeeks, Math.min(Math.max(minWeeks, dataWeeks), widthLimit));
}

export function computeHeatmapThresholds(nonZeroSorted: readonly number[]): [number, number, number] {
  const q = (p: number): number =>
    nonZeroSorted.length
      ? nonZeroSorted[Math.min(nonZeroSorted.length - 1, Math.floor(p * nonZeroSorted.length))]
      : 0;
  return [q(0.25), q(0.5), q(0.75)];
}

export function heatmapLevelFor(val: number, thresholds: readonly [number, number, number]): number {
  if (!(val > 0)) return 0;
  if (val <= thresholds[0]) return 1;
  if (val <= thresholds[1]) return 2;
  if (val <= thresholds[2]) return 3;
  return 4;
}

export function buildHeatmapGrid(args: {
  days: readonly UsageHistoryDay[];
  todayKey: string;
  windowDays: number | "auto";
  metric?: "money" | "tokens";
  fillWidth?: boolean;
  maxHistoryDays?: number;
  availableWidth?: number;
  locale?: string;
}): HeatmapGridResult {
  const metric = args.metric ?? "money";
  const fillWidth = Boolean(args.fillWidth);
  const todayKey = args.todayKey || localDayKey();
  const historyWindowDays =
    args.windowDays === "auto" ? adaptiveHistoryWindow(args.days, todayKey, metric) : args.windowDays;
  const windowDaysForPlot = Math.min(historyWindowDays, args.maxHistoryDays ?? historyWindowDays);
  const minimumWeeks = Math.max(MIN_HEATMAP_WEEKS, Math.ceil(windowDaysForPlot / 7));
  const visibleWeeks = fillWidth
    ? heatmapWeeksForWindow(todayKey, windowDaysForPlot)
    : resolveHeatmapWeeks({
        days: args.days,
        todayKey,
        availableWidth: Math.max(0, (args.availableWidth ?? 0) - HEATMAP_GAP_PX * 2),
        minimumWeeks,
        windowDays: windowDaysForPlot,
        metric,
      });
  const rowCount = fillWidth && args.windowDays === "auto" && historyWindowDays < 365 ? 4 : 7;
  const columnCount = rowCount === 4 ? heatmapWeeksForWindow(todayKey, 365) : visibleWeeks;
  const cellCount = columnCount * rowCount;
  const reportedWeeks = Math.ceil(Math.min(cellCount, args.maxHistoryDays ?? cellCount) / 7);

  const spendByDay = new Map(args.days.map((d) => [d.day, d.money]));
  const tokensByDay = new Map(args.days.map((d) => [d.day, d.tokens ?? 0]));
  const intensityOf = (row: { money: RegionalMoney; tokens?: number }): number =>
    metric === "tokens" ? (row.tokens ?? 0) : row.money.amount;

  const today = parseDayKey(todayKey);
  const oldestAvailable = new Date(today);
  if (args.maxHistoryDays !== undefined) {
    oldestAvailable.setDate(oldestAvailable.getDate() - args.maxHistoryDays + 1);
  }
  const oldestKey = args.maxHistoryDays === undefined ? "" : toDayKey(oldestAvailable);

  const start = startOfWeek(today);
  if (rowCount === 4) {
    start.setTime(today.getTime());
    start.setHours(12, 0, 0, 0);
    start.setDate(start.getDate() - cellCount + 1);
  } else {
    start.setDate(start.getDate() - (visibleWeeks - 1) * 7);
  }
  const startKey = toDayKey(start);

  const nonZero = args.days
    .filter((d) => d.day >= startKey && d.day >= oldestKey && d.day <= todayKey)
    .map(intensityOf)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const thresholds = computeHeatmapThresholds(nonZero);
  const defaultCurrency = args.days[0]?.money.currency ?? "USD";

  const cells: HeatCell[] = [];
  const cursor = new Date(start);
  for (let i = 0; i < cellCount; i += 1) {
    const key = toDayKey(cursor);
    const placeholder = (oldestKey !== "" && key < oldestKey) || key > todayKey;
    const money = spendByDay.get(key) ?? zeroUsageMoney("actual-cost", defaultCurrency);
    const tokens = tokensByDay.get(key) ?? 0;
    cells.push({
      day: key,
      money,
      tokens,
      level: placeholder ? 0 : heatmapLevelFor(intensityOf({ money, tokens }), thresholds),
      placeholder,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  const columns: HeatCell[][] = [];
  for (let i = 0; i < cells.length; i += rowCount) {
    columns.push(cells.slice(i, i + rowCount));
  }

  let fmt: Intl.DateTimeFormat | null = null;
  try {
    fmt = new Intl.DateTimeFormat(args.locale || "en-US", { month: "short" });
  } catch {
    fmt = null;
  }
  const monthLabels: HeatmapMonthLabel[] = [];
  columns.forEach((col, idx) => {
    const firstOfMonth = col.find((c) => !c.placeholder && c.day.endsWith("-01"));
    if (!firstOfMonth) return;
    if (monthLabels.length > 0 && idx - monthLabels[monthLabels.length - 1].col < 2) return;
    const d = parseDayKey(firstOfMonth.day);
    const text = fmt ? fmt.format(d) : `${d.getMonth() + 1}`;
    monthLabels.push({ col: idx, text });
  });

  const firstVisibleDay = columns
    .find((col) => col.some((cell) => !cell.placeholder))
    ?.find((cell) => !cell.placeholder)?.day;

  return { columns, monthLabels, reportedWeeks, rowCount, firstVisibleDay };
}

// ---------------------------------------------------------------------------
// UsageDailyBars Series Builder (Upstream UsageDailyBars.tsx:82-254)
// ---------------------------------------------------------------------------

export interface DailyBarSegment {
  rank: number;
  label: string;
  amount: number;
  apiAmount: number;
  subscriptionEstimateAmount: number;
  tokens: number;
}

export interface DailyBarItem {
  day: string;
  actualAmount: number;
  tokens: number;
  segments: DailyBarSegment[];
  effectiveAmount: number;
  approximate: boolean;
  remainder: number;
  showRemainder: boolean;
}

export interface DailyBarSeriesResult {
  list: DailyBarItem[];
  max: number;
  currency: MoneyCurrency;
  ticks: number[];
}

export function buildDailyBarSeries(args: {
  days: readonly UsageHistoryDay[];
  modelDaily: readonly UsageHistoryModelDay[];
  colorOrder: readonly string[];
  todayKey: string;
  othersLabel: string;
}): DailyBarSeriesResult {
  const todayKey = args.todayKey || localDayKey();
  const latestPositiveCurrency = (
    rows: ReadonlyArray<{ day: string; money: RegionalMoney }>,
  ): MoneyCurrency | undefined => {
    let best: { day: string; currency: MoneyCurrency } | undefined;
    for (const row of rows) {
      if (!(row.money.amount > 0)) continue;
      if (!best || row.day > best.day) {
        best = { day: row.day, currency: row.money.currency };
      }
    }
    return best?.currency;
  };
  const currency: MoneyCurrency =
    latestPositiveCurrency(args.days) ??
    latestPositiveCurrency(args.modelDaily) ??
    "USD";

  const amountIn = (m: RegionalMoney): number => (m.currency === currency ? m.amount : 0);
  const byDay = new Map(args.days.map((d) => [d.day, d]));

  const segsByDay = new Map<string, Map<number, DailyBarSegment>>();
  for (const row of args.modelDaily) {
    if (row.money.amount <= 0 && row.tokens <= 0) continue;
    const rank = usageRankOf(args.colorOrder, usageModelKey(row.agentKind, row.model));
    let daySegs = segsByDay.get(row.day);
    if (!daySegs) {
      daySegs = new Map();
      segsByDay.set(row.day, daySegs);
    }
    const existing = daySegs.get(rank);
    if (existing) {
      existing.amount += amountIn(row.money);
      existing.apiAmount += amountIn(row.apiMoney);
      existing.subscriptionEstimateAmount += amountIn(row.subscriptionEstimateMoney);
      existing.tokens += row.tokens;
      if (rank < args.colorOrder.length) existing.label = row.model;
    } else {
      daySegs.set(rank, {
        rank,
        label: rank < args.colorOrder.length ? row.model : args.othersLabel,
        amount: amountIn(row.money),
        apiAmount: amountIn(row.apiMoney),
        subscriptionEstimateAmount: amountIn(row.subscriptionEstimateMoney),
        tokens: row.tokens,
      });
    }
  }

  const list: DailyBarItem[] = [];
  for (let i = DAILY_BARS_WINDOW_DAYS - 1; i >= 0; i -= 1) {
    const day = shiftDayKeyLocal(todayKey, -i);
    const row = byDay.get(day);
    const segments = [...(segsByDay.get(day)?.values() ?? [])].sort((a, b) => a.rank - b.rank);
    const actualAmount = row ? amountIn(row.money) : 0;
    const drawSegSum = segments.filter((s) => s.amount > 0).reduce((acc, s) => acc + s.amount, 0);
    const subEstSum = segments.reduce((acc, s) => acc + s.subscriptionEstimateAmount, 0);
    const effectiveAmount = Math.max(actualAmount + subEstSum, drawSegSum);
    const remainder = Math.max(0, effectiveAmount - drawSegSum);
    const showRemainder = drawSegSum > 0 && remainder > effectiveAmount * 0.01;
    list.push({
      day,
      actualAmount,
      tokens: row?.tokens ?? 0,
      segments,
      effectiveAmount,
      approximate: Boolean(row?.money.approximate) || subEstSum > 0,
      remainder,
      showRemainder,
    });
  }

  const max = Math.max(...list.map((b) => b.effectiveAmount), 0);
  const ticks = niceTicks(max);
  return { list, max, currency, ticks };
}
