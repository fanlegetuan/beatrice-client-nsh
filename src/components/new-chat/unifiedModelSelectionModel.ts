/**
 * Pure logic layer for M3 Batch 1: Unified Model Selector, Rail, Rows, Pricing & Flyout Placement.
 *
 * Ported directly from upstream read-only reference:
 *   - `components/new-chat/unifiedModelSelection.ts` (row config, rail, sections, scroll align, flyout geometry, priceTierOf)
 *   - `packages/model-providers/src/unifiedSelection.ts` (bridge prefix normalization, candidate merging, nativeAgent)
 *   - `packages/model-providers/src/classification.ts` (`formatContextWindow`)
 *   - `lib/modelPriceFormat.ts` (`modelPricePresentation`, `modelPriceDetailRows`, `formatModelPriceAmount`, `modelPriceDiscountLabelValues`)
 *   - `components/new-chat/ModelSelector.tsx` (`UNIFIED_COMPACT_PANEL_MAX_WIDTH_PX`, `modelTagDensityForWidth`, `modelListMaxHeightForRows`)
 *
 * AWB Red Line: strictly `"claude-code" | "codex"` (`"cc" | "codex"`). Zero Pi engine.
 */
import type { AgentCapabilitiesSummary, AgentEngine, ServerModelInfo, ServerModelPricing } from "../../transport/types";

export const AWB_PROVIDER_ID = "awb-server";

/** Upstream `EFFORT_VALUES` (`packages/model-providers/src/effortResolution.ts:152`). */
export const EFFORT_VALUES = [
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
] as const;

export type Effort = (typeof EFFORT_VALUES)[number];

/** Upstream `SelectableVendor` narrowed to AWB engines (NO Pi). */
export type UnifiedEngine = "cc" | "codex";

export const UNIFIED_AGENT_PRIORITY: readonly AgentEngine[] = ["claude-code", "codex"];

/** Bridge prefixes stripped when merging logical rows; `[1m]` and `codex/` stay distinct products. */
const BRIDGE_NAMESPACE_PREFIXES: readonly string[] = ["chatgpt/", "xai/"];

const BUILTIN_ROOT_PREFERENCE: ReadonlyMap<string, AgentEngine> = new Map([
  ["anthropic", "claude-code"],
  ["openai", "codex"],
]);

/** Upstream `ModelSelector.tsx:126` compact unified panel max width. */
export const UNIFIED_COMPACT_PANEL_MAX_WIDTH_PX = 460;
/** Upstream `ModelSelector.tsx:189-192` legacy list height calculation constants. */
export const MODEL_LIST_DEFAULT_MAX_HEIGHT_PX = 300;
export const MODEL_LIST_ROW_HEIGHT_PX = 36;
export const MODEL_LIST_ROW_GAP_PX = 2;
/** Upstream `UnifiedModelPanel.tsx:64` star flash feedback duration. */
export const FAVORITE_FEEDBACK_MS = 700;
/** Upstream `UnifiedFlyoutHost.tsx:16` flyout card width. */
export const FLYOUT_WIDTH = 264;
/** Upstream `unifiedModelSelection.ts:661` gap between main panel and flyout. */
export const UNIFIED_FLYOUT_GAP = 4;

export function isSelectableEngine(value: unknown): value is UnifiedEngine {
  return value === "cc" || value === "codex";
}

export function isCanonicalEffort(value: unknown): value is Effort {
  return typeof value === "string" && (EFFORT_VALUES as readonly string[]).includes(value);
}

export function agentKindOfEngine(engine: UnifiedEngine): AgentEngine {
  return engine === "codex" ? "codex" : "claude-code";
}

export function engineOfAgentKind(agent: AgentEngine): UnifiedEngine {
  return agent === "codex" ? "codex" : "cc";
}

/** Upstream `unifiedSelection.ts:123` — strips bridge prefixes, keeps `[1m]` and `codex/`. */
export function unifiedModelKeyId(modelId: string): string {
  for (const prefix of BRIDGE_NAMESPACE_PREFIXES) {
    if (modelId.startsWith(prefix)) return modelId.slice(prefix.length);
  }
  return modelId;
}

/** Upstream `classification.ts:486` — exact formatting (`1M`, `1.5M`, `272K`, `200K`, `512`). */
export function formatContextWindow(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "";
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    const rounded = Math.round(millions * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`;
  }
  return String(Math.round(tokens));
}

export type ModelTagDensity = "full" | "subscription" | "hidden";

/** Upstream `ModelSelector.tsx:139-143`. */
export function modelTagDensityForWidth(width: number | null): ModelTagDensity {
  if (width === null || width > UNIFIED_COMPACT_PANEL_MAX_WIDTH_PX) return "full";
  if (width >= 370) return "subscription";
  return "hidden";
}

/** Upstream `ModelSelector.tsx:194-201`. */
export function modelListMaxHeightForRows(maxVisibleRows?: number): number | undefined {
  if (maxVisibleRows === undefined || !Number.isFinite(maxVisibleRows)) return undefined;
  const rows = Math.max(1, Math.floor(maxVisibleRows));
  return Math.min(
    MODEL_LIST_DEFAULT_MAX_HEIGHT_PX,
    rows * MODEL_LIST_ROW_HEIGHT_PX + Math.max(0, rows - 1) * MODEL_LIST_ROW_GAP_PX,
  );
}

export interface ModelSelectorAgentIdentity {
  vendorKey: UnifiedEngine;
  state: "current" | "pending";
}

/** Upstream `ModelSelector.tsx:432-449` (narrowed to AWB engines). */
export function resolveModelSelectorAgentIdentity(
  runtimeAgentKind: AgentEngine | null | undefined,
  pendingTarget: AgentEngine | null | undefined,
): ModelSelectorAgentIdentity | undefined {
  if (pendingTarget) {
    return { vendorKey: engineOfAgentKind(pendingTarget), state: "pending" };
  }
  if (!runtimeAgentKind) return undefined;
  return { vendorKey: engineOfAgentKind(runtimeAgentKind), state: "current" };
}

export interface ModelFavoriteConfig {
  providerId: string;
  modelId: string;
  agent: UnifiedEngine;
  effort?: Effort;
  fast?: true;
}

export interface ModelFavoriteItem extends ModelFavoriteConfig {
  uid: string;
}

export interface ModelFavoritePatch {
  agent?: UnifiedEngine;
  effort?: Effort | null;
  fast?: boolean;
}

export interface ProviderCatalogView {
  id: string;
  name: string;
  agents: AgentEngine[];
  connected: boolean;
  logoKind?: "anthropic" | "openai" | "xd";
  accessKind?: "managed" | "subscription" | "api-key";
}

export interface UnifiedAgentCapability {
  wireModelId: string;
  efforts: readonly Effort[];
  defaultEffort: Effort | null;
  supportsFastMode: boolean;
  contextWindow: number;
  pricing?: ServerModelPricing;
}

export interface UnifiedModelEntry {
  providerId: string;
  modelId: string;
  displayName: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
  candidates: readonly AgentEngine[];
  recommended: AgentEngine;
  nativeAgent: AgentEngine | null;
  capabilities: Partial<Record<AgentEngine, UnifiedAgentCapability>>;
}

export type UnifiedAnchor =
  | { kind: "model"; providerId: string; modelId: string }
  | { kind: "fav"; uid: string; providerId: string; modelId: string };

export function anchorKey(anchor: UnifiedAnchor): string {
  return anchor.kind === "fav"
    ? `fav::${anchor.uid}`
    : `model::${anchor.providerId}::${anchor.modelId}`;
}

export function sameAnchor(a: UnifiedAnchor | null, b: UnifiedAnchor | null): boolean {
  if (!a || !b) return a === b;
  return anchorKey(a) === anchorKey(b);
}

export function wireModelIdOf(entry: UnifiedModelEntry, agent: AgentEngine): string {
  return entry.capabilities[agent]?.wireModelId ?? entry.modelId;
}

export function entryMatchesModelId(
  entry: UnifiedModelEntry,
  modelId: string | null | undefined,
): boolean {
  if (!modelId) return false;
  if (entry.modelId === modelId) return true;
  return Object.values(entry.capabilities).some((cap) => cap?.wireModelId === modelId);
}

function normalizeEfforts(
  modelEfforts: readonly string[] | undefined,
  agentEfforts: readonly string[] | undefined,
): Effort[] {
  const raw = modelEfforts && modelEfforts.length > 0 ? modelEfforts : (agentEfforts ?? []);
  const out: Effort[] = [];
  for (const item of raw) {
    if (isCanonicalEffort(item) && !out.includes(item)) out.push(item);
  }
  return out;
}

function resolveDefaultEffort(
  efforts: readonly Effort[],
  declared: string | null | undefined,
): Effort | null {
  if (efforts.length === 0) return null;
  if (declared && isCanonicalEffort(declared) && efforts.includes(declared)) return declared;
  if (efforts.includes("medium")) return "medium";
  return efforts[0] ?? null;
}

function inferNativeAgent(providerId: string, model: ServerModelInfo): AgentEngine | null {
  const builtin = BUILTIN_ROOT_PREFERENCE.get(providerId);
  if (builtin) return builtin;
  if (model.icon === "claude") return "claude-code";
  if (model.icon === "codex") return "codex";
  return null;
}

function buildCapability(
  model: ServerModelInfo,
  cap: AgentCapabilitiesSummary,
): UnifiedAgentCapability {
  const efforts = normalizeEfforts(model.effortLevels, cap.effortLevels);
  return {
    wireModelId: model.id,
    efforts,
    defaultEffort: resolveDefaultEffort(efforts, model.defaultEffort),
    supportsFastMode: model.supportsFastMode === true,
    contextWindow: model.contextWindow ?? 0,
    pricing: model.pricing,
  };
}

/**
 * Builds merged `UnifiedModelEntry[]` and `ProviderCatalogView[]` from Execution Node capabilities.
 * Same logical model `(providerId, unifiedModelKeyId(id))` offered by both Claude Code and Codex
 * merges into one row with both engines in `candidates` and distinct per-engine `capabilities`.
 */
export function buildUnifiedCatalogFromCapabilities(
  capabilitiesByEngine: Record<AgentEngine, AgentCapabilitiesSummary>,
  opts?: {
    agents?: readonly AgentEngine[];
    defaultProviderName?: string;
    keepModel?: { providerId: string | null; modelId: string; agent: AgentEngine } | null;
  },
): { providers: ProviderCatalogView[]; entries: UnifiedModelEntry[] } {
  const allowedAgents = opts?.agents
    ? UNIFIED_AGENT_PRIORITY.filter((a) => opts.agents!.includes(a))
    : UNIFIED_AGENT_PRIORITY;
  const providerMap = new Map<string, ProviderCatalogView>();
  const entryMap = new Map<
    string,
    {
      entry: UnifiedModelEntry;
      candidates: AgentEngine[];
      capabilities: Partial<Record<AgentEngine, UnifiedAgentCapability>>;
    }
  >();
  const entryOrder: string[] = [];

  const ensureProvider = (
    providerId: string,
    providerName: string | undefined,
    agent: AgentEngine,
    accessKind?: "managed" | "subscription" | "api-key",
  ): ProviderCatalogView => {
    let view = providerMap.get(providerId);
    if (!view) {
      const logoKind: ProviderCatalogView["logoKind"] =
        providerId === "anthropic"
          ? "anthropic"
          : providerId === "openai"
            ? "openai"
            : providerId === "xd"
              ? "xd"
              : agent === "codex"
                ? "openai"
                : "anthropic";
      view = {
        id: providerId,
        name: providerName || opts?.defaultProviderName || providerId,
        agents: [agent],
        connected: true,
        logoKind,
        accessKind: accessKind ?? "managed",
      };
      providerMap.set(providerId, view);
    } else if (!view.agents.includes(agent)) {
      view.agents.push(agent);
    }
    return view;
  };

  for (const agent of allowedAgents) {
    const cap = capabilitiesByEngine[agent];
    if (!cap) continue;
    for (const model of cap.availableModels) {
      const providerId = model.providerId || AWB_PROVIDER_ID;
      ensureProvider(providerId, model.providerName, agent, model.providerAccessKind);
      const keyId = unifiedModelKeyId(model.id);
      const mapKey = `${providerId} ${keyId}`;
      const modelCap = buildCapability(model, cap);
      const existing = entryMap.get(mapKey);
      if (!existing) {
        const nativeAgent = inferNativeAgent(providerId, model);
        const entry: UnifiedModelEntry = {
          providerId,
          modelId: keyId,
          displayName: model.label || model.id,
          description: model.description,
          icon: model.icon,
          sortOrder: model.sortOrder,
          candidates: [],
          recommended: agent,
          nativeAgent,
          capabilities: {},
        };
        entryMap.set(mapKey, {
          entry,
          candidates: [agent],
          capabilities: { [agent]: modelCap },
        });
        entryOrder.push(mapKey);
      } else {
        if (!existing.candidates.includes(agent)) {
          existing.candidates.push(agent);
        }
        existing.capabilities[agent] = modelCap;
        if (!existing.entry.description && model.description) {
          existing.entry.description = model.description;
        }
        if (!existing.entry.icon && model.icon) {
          existing.entry.icon = model.icon;
        }
      }
    }
  }

  // Keep selected session model visible even if absent from current catalog (upstream keepModel).
  const keep = opts?.keepModel;
  if (keep && keep.modelId && allowedAgents.includes(keep.agent)) {
    const hasMatch = entryOrder.some((k) => {
      const rec = entryMap.get(k)!;
      return (
        (keep.providerId === null || rec.entry.providerId === keep.providerId) &&
        (rec.entry.modelId === keep.modelId ||
          Object.values(rec.capabilities).some((c) => c?.wireModelId === keep.modelId))
      );
    });
    if (!hasMatch) {
      const providerId = keep.providerId || AWB_PROVIDER_ID;
      ensureProvider(providerId, undefined, keep.agent);
      const keyId = unifiedModelKeyId(keep.modelId);
      const mapKey = `${providerId} ${keyId}`;
      const cap = capabilitiesByEngine[keep.agent];
      const efforts = normalizeEfforts(undefined, cap?.effortLevels);
      entryMap.set(mapKey, {
        entry: {
          providerId,
          modelId: keyId,
          displayName: keep.modelId,
          candidates: [keep.agent],
          recommended: keep.agent,
          nativeAgent: keep.agent,
          capabilities: {},
        },
        candidates: [keep.agent],
        capabilities: {
          [keep.agent]: {
            wireModelId: keep.modelId,
            efforts,
            defaultEffort: resolveDefaultEffort(efforts, null),
            supportsFastMode: false,
            contextWindow: 0,
          },
        },
      });
      entryOrder.push(mapKey);
    }
  }

  const entries: UnifiedModelEntry[] = entryOrder.map((k) => {
    const rec = entryMap.get(k)!;
    const candidates = UNIFIED_AGENT_PRIORITY.filter((a) => rec.candidates.includes(a));
    const recommended =
      rec.entry.nativeAgent && candidates.includes(rec.entry.nativeAgent)
        ? rec.entry.nativeAgent
        : (candidates[0] ?? "claude-code");
    return {
      ...rec.entry,
      candidates,
      recommended,
      capabilities: rec.capabilities,
    };
  });

  return {
    providers: [...providerMap.values()],
    entries,
  };
}

export interface UnifiedRowConfig {
  engine: UnifiedEngine;
  agent: AgentEngine;
  efforts: readonly Effort[];
  effort: Effort | null;
  fast: boolean;
  fastCapable: boolean;
  customized: boolean;
  capability: UnifiedAgentCapability | null;
  wireModelId: string | null;
}

export interface ResolveRowConfigArgs {
  entry: UnifiedModelEntry;
  engineOverride?: UnifiedEngine | undefined;
  memoryEffort?: (agent: AgentEngine) => Effort | undefined;
  memoryFast?: (agent: AgentEngine) => boolean | undefined;
  agentFastModeCapable?: (agent: AgentEngine) => boolean;
  pinnedEngine?: UnifiedEngine | undefined;
  forceEngine?: UnifiedEngine | undefined;
}

function pickEffort(
  capability: UnifiedAgentCapability | null,
  remembered: Effort | undefined,
): Effort | null {
  const efforts: readonly Effort[] = capability?.efforts ?? [];
  if (efforts.length === 0) return null;
  if (remembered && efforts.includes(remembered)) return remembered;
  const fallback = capability?.defaultEffort ?? null;
  return fallback && efforts.includes(fallback) ? fallback : (efforts[0] ?? null);
}

/** Upstream `unifiedModelSelection.ts:182-225`. */
export function resolveUnifiedRowConfig(args: ResolveRowConfigArgs): UnifiedRowConfig {
  const { entry, engineOverride, memoryEffort, memoryFast, agentFastModeCapable } = args;
  const candidateEngines = entry.candidates.map(engineOfAgentKind);
  const overrideUsable = engineOverride !== undefined && candidateEngines.includes(engineOverride);
  const pinned =
    args.pinnedEngine !== undefined &&
    candidateEngines.includes(args.pinnedEngine) &&
    (entry.nativeAgent === null || engineOfAgentKind(entry.nativeAgent) === args.pinnedEngine)
      ? args.pinnedEngine
      : undefined;
  const forced =
    args.forceEngine !== undefined && candidateEngines.includes(args.forceEngine)
      ? args.forceEngine
      : undefined;
  const baseline = pinned ?? engineOfAgentKind(entry.recommended);
  const engine = forced ?? (overrideUsable ? engineOverride : baseline);
  const agent = agentKindOfEngine(engine);
  const capability = entry.capabilities[agent] ?? null;
  const effort = pickEffort(capability, memoryEffort?.(agent));
  const fastCapable =
    capability?.supportsFastMode === true && (agentFastModeCapable?.(agent) ?? true);
  const fast = fastCapable ? (memoryFast?.(agent) ?? false) : false;
  const customized =
    (overrideUsable && engineOverride !== baseline) ||
    (effort !== null && capability?.defaultEffort != null && effort !== capability.defaultEffort) ||
    fast;
  return {
    engine,
    agent,
    efforts: capability?.efforts ?? [],
    effort,
    fast,
    fastCapable,
    customized,
    capability,
    wireModelId: capability?.wireModelId ?? null,
  };
}

/** Upstream `unifiedModelSelection.ts:233-261`. */
export function resolveFavoriteRowConfig(args: {
  entry: UnifiedModelEntry;
  item: ModelFavoriteItem;
  agentFastModeCapable?: (agent: AgentEngine) => boolean;
}): UnifiedRowConfig {
  const { entry, item, agentFastModeCapable } = args;
  const candidateEngines = entry.candidates.map(engineOfAgentKind);
  const engine = candidateEngines.includes(item.agent)
    ? item.agent
    : engineOfAgentKind(entry.recommended);
  const agent = agentKindOfEngine(engine);
  const capability = entry.capabilities[agent] ?? null;
  const effort = pickEffort(capability, item.effort);
  const fastCapable =
    capability?.supportsFastMode === true && (agentFastModeCapable?.(agent) ?? true);
  const fast = fastCapable && item.fast === true;
  return {
    engine,
    agent,
    efforts: capability?.efforts ?? [],
    effort,
    fast,
    fastCapable,
    customized: false,
    capability,
    wireModelId: capability?.wireModelId ?? null,
  };
}

/** Upstream `unifiedModelSelection.ts:268-288`. */
export function favoriteMatchesSelection(args: {
  entry: UnifiedModelEntry;
  item: ModelFavoriteItem;
  selected: { providerId: string | null; modelId: string };
  agent: AgentEngine | null | undefined;
  effort: Effort | undefined;
  fast: boolean;
  agentFastModeCapable?: (agent: AgentEngine) => boolean;
}): boolean {
  const { entry, item, selected, agent } = args;
  if (
    !agent ||
    (selected.providerId !== null && item.providerId !== selected.providerId) ||
    !entryMatchesModelId(entry, selected.modelId) ||
    agentKindOfEngine(item.agent) !== agent ||
    !entry.candidates.includes(agent)
  ) {
    return false;
  }
  const config = resolveFavoriteRowConfig(args);
  return config.effort === (args.effort || null) && config.fast === args.fast;
}

/** Upstream `unifiedModelSelection.ts:294-303`. */
export function isRecommendedFavoriteConfig(
  entry: UnifiedModelEntry,
  config: UnifiedRowConfig,
): boolean {
  if (config.engine !== engineOfAgentKind(entry.recommended)) return false;
  if (config.fast) return false;
  const defaultEffort = config.capability?.defaultEffort ?? null;
  if (config.effort === null || defaultEffort === null) return true;
  return config.effort === defaultEffort;
}

export type UnifiedRailItem =
  | { kind: "favorites" }
  | { kind: "engine"; agent: AgentEngine }
  | { kind: "all" }
  | { kind: "provider"; providerId: string };

export type UnifiedRailFilter = UnifiedRailItem;

export function railItemKey(item: UnifiedRailItem): string {
  if (item.kind === "provider") return `provider:${item.providerId}`;
  if (item.kind === "engine") return `engine:${item.agent}`;
  return item.kind;
}

export function applyProviderOrderIds(
  firstSeen: readonly string[],
  providerOrder?: readonly string[],
): string[] {
  if (!providerOrder || providerOrder.length === 0) return [...firstSeen];
  const present = new Set(firstSeen);
  const out: string[] = [];
  for (const id of providerOrder) {
    if (present.has(id) && !out.includes(id)) out.push(id);
  }
  for (const id of firstSeen) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Upstream `unifiedModelSelection.ts:335-359`. */
export function buildUnifiedRail(
  entries: readonly UnifiedModelEntry[],
  sessionAgent?: AgentEngine,
  providerOrder?: readonly string[],
): UnifiedRailItem[] {
  const items: UnifiedRailItem[] = [{ kind: "favorites" }];
  if (sessionAgent) items.push({ kind: "engine", agent: sessionAgent });
  items.push({ kind: "all" });
  const seen = new Set<string>();
  const firstSeen: string[] = [];
  for (const entry of entries) {
    if (seen.has(entry.providerId)) continue;
    seen.add(entry.providerId);
    firstSeen.push(entry.providerId);
  }
  const ordered = applyProviderOrderIds(firstSeen, providerOrder);
  for (const providerId of ordered) {
    items.push({ kind: "provider", providerId });
  }
  return items;
}

export interface UnifiedListRow {
  anchor: UnifiedAnchor;
  entry: UnifiedModelEntry;
  favorite?: ModelFavoriteItem;
}

export interface UnifiedListSection {
  key: string;
  kind: "favorites" | "recommended" | "group";
  group?: { type: "provider"; providerId: string };
  rows: UnifiedListRow[];
}

function matchesQuery(entry: UnifiedModelEntry, q: string): boolean {
  if (!q) return true;
  return (
    entry.displayName.toLowerCase().includes(q) ||
    entry.modelId.toLowerCase().includes(q) ||
    (entry.description?.toLowerCase().includes(q) ?? false)
  );
}

function entryKeyOf(providerId: string, modelId: string): string {
  return `${providerId} ${modelId}`;
}

type EnginePreferenceResolver = (
  entry: UnifiedModelEntry,
  favorite?: ModelFavoriteItem,
) => UnifiedEngine;

function prefersEngineRail(
  entry: UnifiedModelEntry,
  railAgent: AgentEngine,
  effectiveEngineOf?: EnginePreferenceResolver,
): boolean {
  if (effectiveEngineOf) return effectiveEngineOf(entry) === engineOfAgentKind(railAgent);
  return entry.nativeAgent === null || entry.nativeAgent === railAgent;
}

function clusterByProvider(
  entries: readonly UnifiedModelEntry[],
  providerOrder?: readonly string[],
): { providerId: string; items: UnifiedModelEntry[] }[] {
  const clusterOrder: string[] = [];
  const clusters = new Map<string, UnifiedModelEntry[]>();
  for (const entry of entries) {
    let cluster = clusters.get(entry.providerId);
    if (!cluster) {
      cluster = [];
      clusters.set(entry.providerId, cluster);
      clusterOrder.push(entry.providerId);
    }
    cluster.push(entry);
  }
  const ordered = applyProviderOrderIds(clusterOrder, providerOrder);
  return ordered.map((providerId) => ({
    providerId,
    items: [...clusters.get(providerId)!].sort(
      (a, b) =>
        (a.sortOrder ?? Number.POSITIVE_INFINITY) - (b.sortOrder ?? Number.POSITIVE_INFINITY),
    ),
  }));
}

function arrangeEngineRailClusters(
  clusters: { providerId: string; items: UnifiedModelEntry[] }[],
  railAgent: AgentEngine,
  effectiveEngineOf?: EnginePreferenceResolver,
): { providerId: string; items: UnifiedModelEntry[] }[] {
  const preferred: { providerId: string; items: UnifiedModelEntry[] }[] = [];
  const guests: { providerId: string; items: UnifiedModelEntry[] }[] = [];
  for (const cluster of clusters) {
    const head: UnifiedModelEntry[] = [];
    const tail: UnifiedModelEntry[] = [];
    for (const item of cluster.items) {
      (prefersEngineRail(item, railAgent, effectiveEngineOf) ? head : tail).push(item);
    }
    const arranged = { providerId: cluster.providerId, items: [...head, ...tail] };
    (head.length > 0 ? preferred : guests).push(arranged);
  }
  return [...preferred, ...guests];
}

/** Upstream `unifiedModelSelection.ts:484-599`. */
export function buildUnifiedListSections(args: {
  entries: readonly UnifiedModelEntry[];
  favorites: readonly ModelFavoriteItem[];
  query: string;
  rail: UnifiedRailFilter;
  effectiveEngineOf?: EnginePreferenceResolver;
  providerOrder?: readonly string[];
  recommendation?: { agent: AgentEngine; providerId: string | null; modelId: string };
}): UnifiedListSection[] {
  const { entries, favorites, effectiveEngineOf } = args;
  const q = args.query.trim().toLowerCase();
  const rail: UnifiedRailFilter = q ? { kind: "all" } : args.rail;
  const byKey = new Map<string, UnifiedModelEntry>();
  for (const entry of entries) byKey.set(entryKeyOf(entry.providerId, entry.modelId), entry);

  const sections: UnifiedListSection[] = [];

  const favRows: UnifiedListRow[] = [];
  for (const item of favorites) {
    const entry =
      byKey.get(entryKeyOf(item.providerId, item.modelId)) ??
      entries.find(
        (candidate) =>
          candidate.providerId === item.providerId && entryMatchesModelId(candidate, item.modelId),
      );
    if (!entry) continue;
    if (rail.kind === "provider" && entry.providerId !== rail.providerId) continue;
    if (rail.kind === "engine") {
      const favoriteEngine = effectiveEngineOf ? effectiveEngineOf(entry, item) : item.agent;
      if (favoriteEngine !== engineOfAgentKind(rail.agent)) continue;
    }
    if (!matchesQuery(entry, q)) continue;
    favRows.push({
      anchor: {
        kind: "fav",
        uid: item.uid,
        providerId: item.providerId,
        modelId: item.modelId,
      },
      entry,
      favorite: item,
    });
  }
  if (favRows.length > 0) {
    sections.push({ key: "favorites", kind: "favorites", rows: favRows });
  }

  if (rail.kind === "favorites") return sections;

  const visible = entries.filter(
    (entry) =>
      matchesQuery(entry, q) &&
      (rail.kind !== "provider" || entry.providerId === rail.providerId) &&
      (rail.kind !== "engine" || entry.candidates.includes(rail.agent)),
  );
  const promoted = new Set<UnifiedModelEntry>();
  if (rail.kind === "all" && args.recommendation) {
    const recommendation = args.recommendation;
    const current = visible.find(
      (entry) =>
        entryMatchesModelId(entry, recommendation.modelId) &&
        (recommendation.providerId === null || entry.providerId === recommendation.providerId),
    );
    const sameEngine = clusterByProvider(visible, args.providerOrder)
      .flatMap((cluster) => cluster.items)
      .filter(
        (entry) =>
          entry !== current &&
          (effectiveEngineOf?.(entry) ?? resolveUnifiedRowConfig({ entry }).engine) ===
            engineOfAgentKind(recommendation.agent),
      );
    const recommended = [...(current ? [current] : []), ...sameEngine];
    if (recommended.length) {
      sections.push({
        key: "recommended",
        kind: "recommended",
        rows: recommended.map((entry) => ({
          anchor: { kind: "model", providerId: entry.providerId, modelId: entry.modelId },
          entry,
        })),
      });
      recommended.forEach((entry) => promoted.add(entry));
    }
  }
  const clustered = clusterByProvider(
    visible.filter((entry) => !promoted.has(entry)),
    args.providerOrder,
  );
  const arranged =
    rail.kind === "engine"
      ? arrangeEngineRailClusters(clustered, rail.agent, effectiveEngineOf)
      : clustered;
  for (const cluster of arranged) {
    sections.push({
      key: `group:provider:${cluster.providerId}`,
      kind: "group",
      group: { type: "provider", providerId: cluster.providerId },
      rows: cluster.items.map((entry) => ({
        anchor: { kind: "model", providerId: entry.providerId, modelId: entry.modelId },
        entry,
      })),
    });
  }
  return sections;
}

export interface SelectedRowAlignment {
  scrollTop: number;
  oversized: boolean;
}

/** Upstream `unifiedModelSelection.ts:617-639`. */
export function computeSelectedRowScrollTop(args: {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  headerInset: number;
  rowTop: number;
  rowBottom: number;
}): SelectedRowAlignment {
  const maxScrollTop = Math.max(0, args.scrollHeight - args.clientHeight);
  const clamp = (value: number): number => Math.round(Math.min(Math.max(0, value), maxScrollTop));
  const visibleHeight = Math.max(0, args.clientHeight - args.headerInset);
  if (args.rowBottom - args.rowTop >= visibleHeight) {
    return { scrollTop: clamp(args.rowTop - args.headerInset), oversized: true };
  }
  const rowCenter = (args.rowTop + args.rowBottom) / 2;
  return {
    scrollTop: clamp(rowCenter - args.headerInset - visibleHeight * 0.35),
    oversized: false,
  };
}

export interface FlyoutRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface FlyoutPlacement {
  left: number;
  top: number;
  side: "left" | "right";
}

/** Upstream `unifiedModelSelection.ts:675-711`. */
export function computeFlyoutPlacement(args: {
  anchor: FlyoutRect;
  panel: FlyoutRect;
  size: { width: number; height: number };
  viewport: { width: number; height: number };
  gap?: number;
  margin?: number;
  rowOffset?: number;
}): FlyoutPlacement {
  const gap = args.gap ?? UNIFIED_FLYOUT_GAP;
  const margin = args.margin ?? 8;
  const rowOffset = args.rowOffset ?? 12;
  const { anchor, panel, size, viewport } = args;

  const leftCandidate = panel.left - gap - size.width;
  const rightCandidate = panel.right + gap;
  let side: "left" | "right";
  if (leftCandidate >= margin) side = "left";
  else if (rightCandidate + size.width <= viewport.width - margin) side = "right";
  else side = leftCandidate >= viewport.width - (rightCandidate + size.width) ? "left" : "right";
  const rawLeft = side === "left" ? leftCandidate : rightCandidate;
  const left = Math.min(
    Math.max(margin, rawLeft),
    Math.max(margin, viewport.width - size.width - margin),
  );

  const panelMaxTop = panel.bottom - size.height;
  let top = Math.min(anchor.top - rowOffset, panelMaxTop);
  top = Math.max(top, Math.min(panel.top, panelMaxTop));
  const viewportMaxTop = Math.max(margin, viewport.height - size.height - margin);
  top = Math.min(Math.max(margin, top), viewportMaxTop);
  return { left, top, side };
}

export {
  buildPricePresentation,
  effortTierColorToken,
  formatModelPriceAmount,
  litWholeMarks,
  modelPriceDetailRows,
  modelPriceDiscountLabelValues,
  priceTierColorToken,
  priceTierOf,
  type ModelPricePresentation,
  type ModelPriceQuote,
  type UnifiedRowPriceDisplay,
} from "./modelPricingModel";
