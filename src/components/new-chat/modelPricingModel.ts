/**
 * Model pricing formatting, tiering, discount inference, and effort/price color token mapping.
 *
 * Ported from upstream:
 *   - `lib/modelPriceFormat.ts`
 *   - `components/new-chat/unifiedModelSelection.ts:722-727` (`priceTierOf`)
 *   - `components/new-chat/UnifiedModelRow.tsx:122-123` (`litWholeMarks`)
 *   - `themes/effortTierColors.ts`
 */
import type { ServerModelPricing } from "../../transport/types";

/** Upstream `modelPriceFormat.ts:18` noise threshold for discount inference. */
const MIN_EFFECTIVE_PRICE_GAP = 0.0005;

/** Upstream `unifiedModelSelection.ts:722-727`. */
export function priceTierOf(outputPerMtok: number, currency: string): 1 | 2 | 3 {
  const usd = currency === "CNY" ? outputPerMtok / 7 : outputPerMtok;
  if (usd <= 3) return 1;
  if (usd <= 15) return 2;
  return 3;
}

/** Upstream `UnifiedModelRow.tsx:122-123` — whole-mark lighting count for discounted price tiers. */
export function litWholeMarks(paidPct: number, tier: 1 | 2 | 3): number {
  return Math.min(tier, Math.max(1, Math.round((paidPct / 100) * tier)));
}

export interface ModelPriceQuote {
  currency: "USD" | "CNY";
  inputPerMtok: number;
  outputPerMtok: number;
  cacheReadPerMtok?: number;
  cacheCreatePerMtok?: number;
  source?: "gateway" | "reference" | "subscription-reference";
  approximate?: boolean;
}

export type ModelPricePresentation =
  | { kind: "free" }
  | {
      kind: "priced";
      current: ModelPriceQuote;
      original?: ModelPriceQuote;
      discount?: number;
    };

export interface UnifiedRowPriceDisplay {
  kind: "free" | "tier";
  tier?: 1 | 2 | 3;
  symbol?: string;
  paidPct?: number;
  discountPct?: number;
  title?: string;
}

function compactNumber(value: number): string {
  const decimals = value > 0 && value < 0.01 ? 4 : 2;
  const fixed = value.toFixed(decimals);
  return fixed.replace(/\.?0+$/, "");
}

export function formatModelPriceAmount(amount: number, currency: "USD" | "CNY"): string {
  return `${currency === "CNY" ? "¥" : "$"}${compactNumber(amount)}`;
}

export function modelPriceDiscountLabelValues(discount: number): {
  percent: string;
  rate: string;
} {
  return {
    percent: compactNumber(discount * 100),
    rate: compactNumber((1 - discount) * 10),
  };
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function inferDiscount(
  quote: ModelPriceQuote,
  cost: {
    input: number;
    output: number;
    cacheRead: number | undefined;
    cacheWrite: number | undefined;
  },
): number | undefined {
  const gaps: number[] = [];
  for (const [standard, effective] of [
    [quote.inputPerMtok, cost.input],
    [quote.outputPerMtok, cost.output],
    [quote.cacheReadPerMtok, cost.cacheRead],
    [quote.cacheCreatePerMtok, cost.cacheWrite],
  ] as const) {
    if (standard === undefined) continue;
    if (!isNonNegativeFinite(standard)) return undefined;
    if (effective === undefined && standard === 0) continue;
    if (!isNonNegativeFinite(effective)) return undefined;
    if (standard === 0) {
      if (effective !== 0) return undefined;
      continue;
    }
    const gap = 1 - effective / standard;
    if (gap < MIN_EFFECTIVE_PRICE_GAP || gap > 1) return undefined;
    gaps.push(gap);
  }
  if (gaps.length === 0) return undefined;
  return gaps.every((gap) => Math.abs(gap - gaps[0]) < 1e-9) ? gaps[0] : undefined;
}

/** Converts `ServerModelPricing` into upstream `ModelPricePresentation` (standard, discounted, or free). */
export function buildPricePresentation(
  pricing: ServerModelPricing | null | undefined,
): ModelPricePresentation | null {
  if (!pricing) return null;
  if (
    pricing.free === true ||
    (pricing.inputPerMtok === 0 &&
      pricing.outputPerMtok === 0 &&
      (!pricing.cacheReadPerMtok || pricing.cacheReadPerMtok === 0) &&
      (!pricing.cacheCreatePerMtok || pricing.cacheCreatePerMtok === 0))
  ) {
    return { kind: "free" };
  }
  const quote: ModelPriceQuote = {
    currency: pricing.currency,
    inputPerMtok: pricing.inputPerMtok,
    outputPerMtok: pricing.outputPerMtok,
    cacheReadPerMtok: pricing.cacheReadPerMtok,
    cacheCreatePerMtok: pricing.cacheCreatePerMtok,
    source: pricing.source,
    approximate: pricing.approximate,
  };
  const effIn = pricing.effectiveInputPerMtok;
  const effOut = pricing.effectiveOutputPerMtok;
  if (!isNonNegativeFinite(effIn) || !isNonNegativeFinite(effOut)) {
    return { kind: "priced", current: quote };
  }
  const discount = inferDiscount(quote, {
    input: effIn,
    output: effOut,
    cacheRead: pricing.effectiveCacheReadPerMtok,
    cacheWrite: pricing.effectiveCacheCreatePerMtok,
  });
  if (discount === undefined) return { kind: "priced", current: quote };
  return {
    kind: "priced",
    current: {
      ...quote,
      inputPerMtok: effIn,
      outputPerMtok: effOut,
      ...(quote.cacheReadPerMtok !== undefined
        ? { cacheReadPerMtok: pricing.effectiveCacheReadPerMtok ?? quote.cacheReadPerMtok }
        : {}),
      ...(quote.cacheCreatePerMtok !== undefined
        ? { cacheCreatePerMtok: pricing.effectiveCacheCreatePerMtok ?? quote.cacheCreatePerMtok }
        : {}),
    },
    original: quote,
    discount,
  };
}

/** Upstream `modelPriceFormat.ts:145-197`. */
export function modelPriceDetailRows(
  quote: ModelPriceQuote,
  originalQuote?: ModelPriceQuote,
): Array<{
  kind: "input" | "output" | "cacheRead" | "cacheCreate";
  value: string;
  originalValue?: string;
}> {
  const originalOf = (value: string, original: number | undefined) => {
    if (!originalQuote || original === undefined) return {};
    const originalValue = formatModelPriceAmount(original, originalQuote.currency);
    return originalValue === value ? {} : { originalValue };
  };
  const inputValue = formatModelPriceAmount(quote.inputPerMtok, quote.currency);
  const outputValue = formatModelPriceAmount(quote.outputPerMtok, quote.currency);
  return [
    { kind: "input" as const, value: inputValue, ...originalOf(inputValue, originalQuote?.inputPerMtok) },
    { kind: "output" as const, value: outputValue, ...originalOf(outputValue, originalQuote?.outputPerMtok) },
    ...(quote.cacheReadPerMtok === undefined
      ? []
      : [
          {
            kind: "cacheRead" as const,
            value: formatModelPriceAmount(quote.cacheReadPerMtok, quote.currency),
            ...originalOf(
              formatModelPriceAmount(quote.cacheReadPerMtok, quote.currency),
              originalQuote?.cacheReadPerMtok,
            ),
          },
        ]),
    ...(quote.cacheCreatePerMtok === undefined
      ? []
      : [
          {
            kind: "cacheCreate" as const,
            value: formatModelPriceAmount(quote.cacheCreatePerMtok, quote.currency),
            ...originalOf(
              formatModelPriceAmount(quote.cacheCreatePerMtok, quote.currency),
              originalQuote?.cacheCreatePerMtok,
            ),
          },
        ]),
  ];
}

/** Maps an effort key to its registered `generated-themes.ts` token key (theme-invariant functional colors). */
export function effortTierColorToken(
  effort: string | null | undefined,
):
  | "effort-tier-low"
  | "effort-tier-medium"
  | "effort-tier-high"
  | "effort-tier-xhigh"
  | "effort-tier-max"
  | "effort-tier-ultra" {
  switch (effort) {
    case "minimal":
    case "low":
      return "effort-tier-low";
    case "high":
      return "effort-tier-high";
    case "xhigh":
      return "effort-tier-xhigh";
    case "max":
      return "effort-tier-max";
    case "ultra":
      return "effort-tier-ultra";
    case "medium":
    default:
      return "effort-tier-medium";
  }
}

/** Maps a 1..3 price tier to its registered `generated-themes.ts` token key (`price-tier-t1/t2/t3`). */
export function priceTierColorToken(
  tier: 1 | 2 | 3,
): "price-tier-t1" | "price-tier-t2" | "price-tier-t3" {
  if (tier === 1) return "price-tier-t1";
  if (tier === 2) return "price-tier-t2";
  return "price-tier-t3";
}
