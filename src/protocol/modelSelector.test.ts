import { Storage } from "nsh";
import { expect, test } from "nsh/test";
import {
  buildPricePresentation,
  buildUnifiedCatalogFromCapabilities,
  buildUnifiedListSections,
  buildUnifiedRail,
  computeFlyoutPlacement,
  computeSelectedRowScrollTop,
  effortTierColorToken,
  favoriteMatchesSelection,
  formatContextWindow,
  isRecommendedFavoriteConfig,
  litWholeMarks,
  modelListMaxHeightForRows,
  modelPriceDetailRows,
  modelTagDensityForWidth,
  priceTierColorToken,
  priceTierOf,
  resolveFavoriteRowConfig,
  resolveModelSelectorAgentIdentity,
  resolveUnifiedRowConfig,
  unifiedModelKeyId,
  wireModelIdOf,
  type Effort,
  type UnifiedAnchor,
} from "../components/new-chat/unifiedModelSelectionModel";
import { createUnifiedRowActions } from "../components/new-chat/unifiedRowActionsModel";
import {
  addModelFavorite,
  clearModelEngineOverride,
  clearProviderModelEffort,
  clearProviderModelFast,
  createModelMemoryAccessors,
  getModelEngineOverride,
  getModelFavorites,
  getProviderModelEffort,
  getProviderModelFast,
  getSessionFavoriteAnchor,
  hydrateModelPrefsForAccount,
  MODEL_PRESET_SLOT_ID,
  removeModelFavorite,
  resetModelPrefsState,
  sanitizeFavoritesState,
  seedDefaultFavorite,
  setModelEngineOverride,
  setProviderModelChoice,
  setProviderModelEffort,
  setProviderModelFast,
  setSessionFavoriteAnchor,
  updateModelFavorite,
} from "../state/modelPrefsStore";
import { setActivePersistenceOwner } from "../state/persistence";
import { DEMO_CAPABILITIES, DEMO_CREDENTIALS } from "../transport/mockScenario";
import { fetchAgentCapabilities } from "../transport/nodeClient";

test("unifiedModelSelectionModel: key normalization, context formatting, tag density, and list heights", () => {
  expect(unifiedModelKeyId("chatgpt/gpt-5.4")).toBe("gpt-5.4");
  expect(unifiedModelKeyId("xai/grok-4")).toBe("grok-4");
  expect(unifiedModelKeyId("codex/gpt-5.5")).toBe("codex/gpt-5.5");
  expect(unifiedModelKeyId("claude-opus-4-6[1m]")).toBe("claude-opus-4-6[1m]");

  expect(formatContextWindow(1_000_000)).toBe("1M");
  expect(formatContextWindow(1_500_000)).toBe("1.5M");
  expect(formatContextWindow(272_000)).toBe("272K");
  expect(formatContextWindow(200_000)).toBe("200K");
  expect(formatContextWindow(512)).toBe("512");
  expect(formatContextWindow(0)).toBe("");

  expect(modelTagDensityForWidth(null)).toBe("full");
  expect(modelTagDensityForWidth(480)).toBe("full");
  expect(modelTagDensityForWidth(460)).toBe("subscription");
  expect(modelTagDensityForWidth(370)).toBe("subscription");
  expect(modelTagDensityForWidth(369)).toBe("hidden");

  expect(modelListMaxHeightForRows(undefined)).toBeUndefined();
  expect(modelListMaxHeightForRows(4)).toBe(4 * 36 + 3 * 2);
  expect(modelListMaxHeightForRows(20)).toBe(300);

  expect(resolveModelSelectorAgentIdentity("claude-code", null)).toEqual({
    vendorKey: "cc",
    state: "current",
  });
  expect(resolveModelSelectorAgentIdentity("claude-code", "codex")).toEqual({
    vendorKey: "codex",
    state: "pending",
  });
  expect(resolveModelSelectorAgentIdentity(null, null)).toBeUndefined();
});

test("unifiedModelSelectionModel: merges cross-engine capabilities and resolves row & favorite configs", () => {
  const catalog = buildUnifiedCatalogFromCapabilities(DEMO_CAPABILITIES, {
    defaultProviderName: "Server",
  });
  const gpt = catalog.entries.find((e) => e.modelId === "gpt-5.4")!;
  expect(gpt).toBeDefined();
  expect(gpt.candidates).toEqual(["claude-code", "codex"]);
  expect(gpt.capabilities["claude-code"]?.contextWindow).toBe(1_000_000);
  expect(gpt.capabilities.codex?.contextWindow).toBe(272_000);
  expect(wireModelIdOf(gpt, "codex")).toBe("gpt-5.4");

  // Default follows recommended (codex because icon="codex" -> nativeAgent="codex")
  const defaultCfg = resolveUnifiedRowConfig({ entry: gpt });
  expect(defaultCfg.engine).toBe("codex");
  expect(defaultCfg.customized).toBe(false);

  // Explicit override to cc marks row as customized
  const overrideCfg = resolveUnifiedRowConfig({
    entry: gpt,
    engineOverride: "cc",
    memoryEffort: () => "high",
  });
  expect(overrideCfg.engine).toBe("cc");
  expect(overrideCfg.effort).toBe("high");
  expect(overrideCfg.customized).toBe(true);

  // Fast mode gated by both model capability and agent runtime capability
  const sonnet = catalog.entries.find((e) => e.modelId === "claude-sonnet-4-6")!;
  const fastOn = resolveUnifiedRowConfig({
    entry: sonnet,
    memoryFast: () => true,
    agentFastModeCapable: (a) => a === "claude-code",
  });
  expect(fastOn.fastCapable).toBe(true);
  expect(fastOn.fast).toBe(true);
  expect(fastOn.customized).toBe(true);

  const fastBlocked = resolveUnifiedRowConfig({
    entry: sonnet,
    memoryFast: () => true,
    agentFastModeCapable: () => false,
  });
  expect(fastBlocked.fastCapable).toBe(false);
  expect(fastBlocked.fast).toBe(false);

  // Favorite row config is independent from model overrides and matches exact selection tuple
  const fav = {
    uid: "fav-1",
    providerId: sonnet.providerId,
    modelId: sonnet.modelId,
    agent: "cc" as const,
    effort: "high" as const,
    fast: true as const,
  };
  const favCfg = resolveFavoriteRowConfig({
    entry: sonnet,
    item: fav,
    agentFastModeCapable: () => true,
  });
  expect(favCfg.effort).toBe("high");
  expect(favCfg.fast).toBe(true);
  expect(isRecommendedFavoriteConfig(sonnet, favCfg)).toBe(false);
  expect(
    favoriteMatchesSelection({
      entry: sonnet,
      item: fav,
      selected: { providerId: sonnet.providerId, modelId: sonnet.modelId },
      agent: "claude-code",
      effort: "high",
      fast: true,
      agentFastModeCapable: () => true,
    }),
  ).toBe(true);
  expect(
    favoriteMatchesSelection({
      entry: sonnet,
      item: fav,
      selected: { providerId: sonnet.providerId, modelId: sonnet.modelId },
      agent: "claude-code",
      effort: "medium",
      fast: true,
      agentFastModeCapable: () => true,
    }),
  ).toBe(false);
});

test("unifiedModelSelectionModel: rail ordering, section filtering, scroll align, flyout geometry, and pricing tiers", () => {
  const catalog = buildUnifiedCatalogFromCapabilities(DEMO_CAPABILITIES);
  const rail = buildUnifiedRail(catalog.entries, "claude-code");
  expect(rail.map((r) => r.kind)).toEqual(["favorites", "engine", "all", "provider"]);

  const sectionsWithSearch = buildUnifiedListSections({
    entries: catalog.entries,
    favorites: [],
    query: "opus",
    rail: { kind: "favorites" },
  });
  // Query overrides rail and searches across all entries
  expect(sectionsWithSearch.flatMap((s) => s.rows).map((r) => r.entry.modelId)).toEqual([
    "claude-opus-4-6",
  ]);

  const sessionAll = buildUnifiedListSections({
    entries: catalog.entries,
    favorites: [],
    query: "",
    rail: { kind: "all" },
    recommendation: { agent: "claude-code", providerId: null, modelId: "claude-sonnet-4-6" },
  });
  expect(sessionAll[0]?.kind).toBe("recommended");
  expect(sessionAll[0]?.rows[0]?.entry.modelId).toBe("claude-sonnet-4-6");

  // Scroll alignment targets 35% of visible height & handles oversized rows without oscillation
  const aligned = computeSelectedRowScrollTop({
    scrollTop: 0,
    clientHeight: 400,
    scrollHeight: 1200,
    headerInset: 0,
    rowTop: 500,
    rowBottom: 560,
  });
  expect(aligned.oversized).toBe(false);
  expect(aligned.scrollTop).toBe(Math.round(530 - 400 * 0.35));

  const oversized = computeSelectedRowScrollTop({
    scrollTop: 0,
    clientHeight: 40,
    scrollHeight: 400,
    headerInset: 0,
    rowTop: 120,
    rowBottom: 180,
  });
  expect(oversized.oversized).toBe(true);
  expect(oversized.scrollTop).toBe(120);

  // Flyout placement prefers left of panel, flips right when left overflows viewport
  const leftFit = computeFlyoutPlacement({
    anchor: { top: 300, bottom: 356, left: 500, right: 940 },
    panel: { top: 200, bottom: 700, left: 500, right: 940 },
    size: { width: 264, height: 240 },
    viewport: { width: 1440, height: 900 },
  });
  expect(leftFit.side).toBe("left");
  expect(leftFit.left).toBe(500 - 4 - 264);

  const flipRight = computeFlyoutPlacement({
    anchor: { top: 300, bottom: 356, left: 100, right: 540 },
    panel: { top: 200, bottom: 700, left: 100, right: 540 },
    size: { width: 264, height: 240 },
    viewport: { width: 1440, height: 900 },
  });
  expect(flipRight.side).toBe("right");
  expect(flipRight.left).toBe(540 + 4);

  // Pricing tiers, whole-mark discount lighting, detail rows, and token keys
  expect(priceTierOf(2.5, "USD")).toBe(1);
  expect(priceTierOf(15, "USD")).toBe(2);
  expect(priceTierOf(75, "USD")).toBe(3);
  expect(priceTierOf(21, "CNY")).toBe(1);
  expect(litWholeMarks(60, 3)).toBe(2);
  expect(litWholeMarks(10, 3)).toBe(1);
  expect(effortTierColorToken("max")).toBe("effort-tier-max");
  expect(effortTierColorToken("unknown")).toBe("effort-tier-medium");
  expect(priceTierColorToken(2)).toBe("price-tier-t2");

  const sonnet = DEMO_CAPABILITIES["claude-code"].availableModels[0];
  const pres = buildPricePresentation(sonnet.pricing);
  expect(pres?.kind).toBe("priced");
  if (pres?.kind === "priced") {
    expect(Math.round((pres.discount ?? 0) * 100)).toBe(25);
    const details = modelPriceDetailRows(pres.current, pres.original);
    expect(details[0]?.value).toBe("$2.25");
    expect(details[0]?.originalValue).toBe("$3");
  }
});

test("modelPrefsStore: account-isolated cold-restart persistence, logout reset, and sanitization", async () => {
  resetModelPrefsState();
  const ownerA = "acct-model-prefs-a";
  const ownerB = "acct-model-prefs-b";

  // Account A writes favorites, engine override, and model memory
  setActivePersistenceOwner(ownerA);
  const seeded = seedDefaultFavorite({
    providerId: "awb-server",
    modelId: "claude-sonnet-4-6",
    agent: "cc",
  });
  expect(seeded?.uid).toBe("fav-1");
  // Second seed is a no-op
  expect(
    seedDefaultFavorite({
      providerId: "awb-server",
      modelId: "claude-opus-4-6",
      agent: "cc",
    }),
  ).toBeNull();

  const added = addModelFavorite({
    providerId: "awb-server",
    modelId: "claude-opus-4-6",
    agent: "cc",
    effort: "max",
    fast: true,
  });
  expect(added?.uid).toBe("fav-2");
  // Deduplicates identical config
  expect(
    addModelFavorite({
      providerId: "awb-server",
      modelId: "claude-opus-4-6",
      agent: "cc",
      effort: "max",
      fast: true,
    })?.uid,
  ).toBe("fav-2");

  updateModelFavorite("fav-2", { effort: "high", fast: false });
  expect(getModelFavorites().find((f) => f.uid === "fav-2")?.effort).toBe("high");
  expect(getModelFavorites().find((f) => f.uid === "fav-2")?.fast).toBeUndefined();

  // Rejects reserved '*' provider slot
  expect(
    addModelFavorite({
      providerId: MODEL_PRESET_SLOT_ID,
      modelId: "claude-opus-4-6",
      agent: "cc",
    }),
  ).toBeNull();

  setModelEngineOverride("awb-server", "gpt-5.4", "cc");
  setProviderModelChoice("claude-code", "awb-server", "claude-opus-4-6", "max");
  setProviderModelFast("claude-code", "awb-server", "claude-opus-4-6", true);

  // Allow async Storage.setItem microtasks to settle
  await new Promise((r) => setTimeout(r, 20));

  // Logout clears all in-memory state
  resetModelPrefsState();
  expect(getModelFavorites().length).toBe(0);
  expect(getModelEngineOverride("awb-server", "gpt-5.4")).toBeUndefined();
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBeUndefined();

  // Account B does NOT see Account A's preferences
  setActivePersistenceOwner(ownerB);
  await hydrateModelPrefsForAccount(ownerB);
  expect(getModelFavorites().length).toBe(0);
  expect(getModelEngineOverride("awb-server", "gpt-5.4")).toBeUndefined();

  // Cold restart back into Account A restores all 3 stores cleanly
  resetModelPrefsState();
  setActivePersistenceOwner(ownerA);
  await hydrateModelPrefsForAccount(ownerA);
  expect(getModelFavorites().map((f) => f.uid)).toEqual(["fav-1", "fav-2"]);
  expect(getModelEngineOverride("awb-server", "gpt-5.4")).toBe("cc");
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBe("max");
  expect(getProviderModelFast("claude-code", "awb-server", "claude-opus-4-6")).toBe(true);

  // Removing fav-2 never recycles uid fav-2
  expect(removeModelFavorite("fav-2")).toBe(true);
  const third = addModelFavorite({
    providerId: "awb-server",
    modelId: "gpt-5.4",
    agent: "codex",
    effort: "xhigh",
  });
  expect(third?.uid).toBe("fav-3");

  // Clear helpers delete override/memory entries cleanly
  clearModelEngineOverride("awb-server", "gpt-5.4");
  clearProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6");
  clearProviderModelFast("claude-code", "awb-server", "claude-opus-4-6");
  setProviderModelEffort("claude-code", "awb-server", "claude-sonnet-4-6", "low");
  expect(getModelEngineOverride("awb-server", "gpt-5.4")).toBeUndefined();
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBeUndefined();
  expect(getProviderModelFast("claude-code", "awb-server", "claude-opus-4-6")).toBeUndefined();

  // Sanitization drops invalid agent (e.g. legacy "pi") & strips invalid effort string while preserving valid item
  const sanitized = sanitizeFavoritesState({
    uidSeq: 1,
    items: [
      { uid: "fav-9", providerId: "awb-server", modelId: "m1", agent: "pi" },
      { uid: "fav-5", providerId: "awb-server", modelId: "m2", agent: "cc", effort: "最高" },
      { uid: "fav-5", providerId: "awb-server", modelId: "m3", agent: "codex", effort: "xhigh" },
    ],
  });
  expect(sanitized.items.length).toBe(2);
  expect(sanitized.items[0]?.effort).toBeUndefined();
  expect(sanitized.items[1]?.uid).toBe("fav-6");
  expect(sanitized.uidSeq).toBe(7);

  // Cleanup persisted test keys
  resetModelPrefsState();
  setActivePersistenceOwner(null);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(ownerA)}.modelPrefs.favorites.v1`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(ownerA)}.modelPrefs.engineOverrides.v1`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(ownerA)}.modelPrefs.providerMemory.v2`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(ownerA)}.modelPrefs.sessionFavAnchors.v1`);
});

test("modelPrefsStore: session favorite anchor cold-restart persistence and in-flight delete non-resurrection", async () => {
  resetModelPrefsState();
  const owner = "acct-model-prefs-replay";
  setActivePersistenceOwner(owner);

  const fav1 = addModelFavorite({ providerId: "awb-server", modelId: "claude-opus-4-6", agent: "cc", effort: "max" });
  const fav2 = addModelFavorite({ providerId: "awb-server", modelId: "gpt-5.4", agent: "codex", effort: "xhigh" });
  expect(fav1?.uid).toBe("fav-1");
  expect(fav2?.uid).toBe("fav-2");
  setSessionFavoriteAnchor("sess-anchor-1", "fav-1");
  await new Promise((r) => setTimeout(r, 20));

  // Simulate cold restart and delete fav-1 BEFORE hydration resolves -> must NOT resurrect fav-1
  resetModelPrefsState();
  setActivePersistenceOwner(owner);
  const hydratePromise = hydrateModelPrefsForAccount(owner);
  removeModelFavorite("fav-1");
  await hydratePromise;

  expect(getModelFavorites().map((f) => f.uid)).toEqual(["fav-2"]);
  expect(getSessionFavoriteAnchor("sess-anchor-1")).toBe("fav-1");

  // Clear anchor, cold restart, verify cleared
  setSessionFavoriteAnchor("sess-anchor-1", null);
  await new Promise((r) => setTimeout(r, 20));
  resetModelPrefsState();
  setActivePersistenceOwner(owner);
  await hydrateModelPrefsForAccount(owner);
  expect(getSessionFavoriteAnchor("sess-anchor-1")).toBeNull();
  expect(getModelFavorites().map((f) => f.uid)).toEqual(["fav-2"]);

  // Cleanup
  resetModelPrefsState();
  setActivePersistenceOwner(null);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(owner)}.modelPrefs.favorites.v1`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(owner)}.modelPrefs.engineOverrides.v1`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(owner)}.modelPrefs.providerMemory.v2`);
  await Storage.removeItem(`beatrice.acct.${encodeURIComponent(owner)}.modelPrefs.sessionFavAnchors.v1`);
});

test("unifiedRowActionsModel: favorite engine switch preserves effort/fast, draft/session reset & rollback, anchor clearing", async () => {
  resetModelPrefsState();
  const catalog = buildUnifiedCatalogFromCapabilities(DEMO_CAPABILITIES, {
    defaultProviderName: "Server",
  });
  const gptEntry = catalog.entries.find((e) => e.modelId === "gpt-5.4")!;
  const opusEntry = catalog.entries.find((e) => e.modelId === "claude-opus-4-6")!;
  const mem = createModelMemoryAccessors();

  // 1. Editing non-selected favorite engine preserves stored effort & fast on the favorite item
  const fav = addModelFavorite({
    providerId: "awb-server",
    modelId: "gpt-5.4",
    agent: "codex",
    effort: "xhigh",
    fast: true,
  })!;
  const favAnchor: UnifiedAnchor = { kind: "fav", uid: fav.uid, providerId: "awb-server", modelId: "gpt-5.4" };
  const favCfg = resolveFavoriteRowConfig({ entry: gptEntry, item: fav, agentFastModeCapable: () => true });

  const configureCalls: Array<{ modelId: string; effort: string; favoriteUid: string | null; reset?: boolean }> = [];
  const clearedAnchors: Array<string | null> = [];
  const effortCalls: string[] = [];
  let failFast = false;
  let liveEffort: Effort | undefined = "max";
  let liveFast = true;
  let activeFavUid: string | null = null;
  let inSessionMode = false;

  const actions = createUnifiedRowActions({
    getInteractionDisabled: () => false,
    getSessionEngineFilter: () =>
      inSessionMode
        ? {
            currentAgent: "claude-code",
            runtimeAgent: "claude-code",
            onCrossEngineSelect: async () => true,
            onCrossEngineConfigure: async (a) => {
              configureCalls.push({ modelId: a.modelId, effort: a.effort, favoriteUid: a.favoriteUid ?? null });
              return true;
            },
          }
        : undefined,
    getSessionAgent: () => (inSessionMode ? "claude-code" : undefined),
    getLiveEngineAgent: () => "claude-code",
    getSelectedEffort: () => liveEffort,
    getSelectedFast: () => liveFast,
    getActiveFavoriteUid: () => activeFavUid,
    getModelMemory: () => mem,
    agentFastModeCapable: (a) => a === "codex" || a === "claude-code",
    isLiveRow: (entry) => entry.modelId === "claude-opus-4-6",
    onSelect: async (_p, m, e, c) => {
      configureCalls.push({ modelId: m, effort: e, favoriteUid: c.favoriteUid, reset: c.resetToRecommended });
      return true;
    },
    getOnConfigure: () => async (_p, m, e, c) => {
      configureCalls.push({ modelId: m, effort: e, favoriteUid: c.favoriteUid, reset: c.resetToRecommended });
      return true;
    },
    getOnSelectedFavoriteAnchorClear: () => async (_p, _m, _e, c) => {
      clearedAnchors.push(c.favoriteUid);
      return true;
    },
    getOnEffortChangeLive: () => async (eff) => {
      effortCalls.push(eff);
      liveEffort = eff;
      return true;
    },
    getOnFastModeChangeLive: () => async (enabled) => {
      if (failFast) return false;
      liveFast = enabled;
      return true;
    },
    onPendingChange: () => {},
    onFavoriteFlash: () => {},
    onBeforeRemoveFavorite: () => {},
  });

  await actions.applyEngine(favAnchor, gptEntry, favCfg, "cc");
  const updatedFav = getModelFavorites().find((f) => f.uid === fav.uid)!;
  expect(updatedFav.agent).toBe("cc");
  // Effort & fast stay intact on the stored favorite so switching back to codex restores them
  expect(updatedFav.effort).toBe("xhigh");
  expect(updatedFav.fast).toBe(true);

  // 2. Draft mode resetToRecommended ALWAYS routes through onConfigure with resetToRecommended: true + favoriteUid: null
  const opusAnchor: UnifiedAnchor = { kind: "model", providerId: "awb-server", modelId: "claude-opus-4-6" };
  const opusCfg = resolveUnifiedRowConfig({ entry: opusEntry, agentFastModeCapable: () => true });
  setProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6", "max");
  configureCalls.length = 0;
  await actions.resetToRecommended(opusAnchor, opusEntry, opusCfg);
  expect(configureCalls.length).toBe(1);
  expect(configureCalls[0]?.reset).toBe(true);
  expect(configureCalls[0]?.favoriteUid).toBeNull();
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBeUndefined();

  // 3. Session mode same-engine resetToRecommended rolls back effort when fast fails, then clears anchor on retry
  inSessionMode = true;
  liveEffort = "max";
  liveFast = true;
  failFast = true;
  effortCalls.length = 0;
  setProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6", "max");
  const failedReset = await actions.resetToRecommended(opusAnchor, opusEntry, opusCfg);
  expect(failedReset).toBe(false);
  // Effort was written to "high" then rolled back to "max"; stored memory preserved
  expect(effortCalls).toEqual(["high", "max"]);
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBe("max");

  failFast = false;
  clearedAnchors.length = 0;
  const okReset = await actions.resetToRecommended(opusAnchor, opusEntry, opusCfg);
  expect(okReset).toBe(true);
  expect(clearedAnchors).toEqual([null]);
  expect(getProviderModelEffort("claude-code", "awb-server", "claude-opus-4-6")).toBeUndefined();

  // 4. Deleting an active live favorite in session resets defaults, clears anchor, and removes favorite
  const opusFav = addModelFavorite({
    providerId: "awb-server",
    modelId: "claude-opus-4-6",
    agent: "cc",
    effort: "max",
    fast: true,
  })!;
  activeFavUid = opusFav.uid;
  liveEffort = "max";
  liveFast = true;
  clearedAnchors.length = 0;
  await actions.removeFavorite(
    { kind: "fav", uid: opusFav.uid, providerId: "awb-server", modelId: "claude-opus-4-6" },
    opusEntry,
  );
  expect(clearedAnchors).toEqual([null]);
  expect(getModelFavorites().some((f) => f.uid === opusFav.uid)).toBe(false);
  expect(liveFast).toBe(false);

  resetModelPrefsState();
});

test("nodeClient contract: fetchAgentCapabilities parses extended AwbModelWire metadata and {id} descriptor arrays", async () => {
  const prevFetch = globalThis.fetch;
  const captured: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    captured.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    });
    return new Response(
      JSON.stringify({
        result: {
          default_model: "claude-opus-4-6",
          has_fast_mode: true,
          effort_levels: [
            { id: "low", display_name: "Low" },
            { id: "medium", display_name: "Medium" },
            { id: "high", display_name: "High" },
            { id: "max", display_name: "Max" },
          ],
          permission_modes: [
            { id: "ask", display_name: "Ask permissions" },
            { id: "acceptEdits", display_name: "Auto accept edits" },
            { id: "auto", display_name: "Auto" },
            { id: "bypassPermissions", display_name: "Full access" },
          ],
          models: [
            {
              id: "claude-opus-4-6",
              display_name: "Claude Opus 4.6",
              context_window: 1_000_000,
              efforts: ["low", "medium", "high", "max"],
              default_effort: "high",
              supports_fast_mode: true,
              icon: "claude",
              provider_id: "awb-server",
              provider_name: "Server",
              description: "Flagship model",
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const caps = await fetchAgentCapabilities(DEMO_CREDENTIALS, "claude-code");
    expect(captured[0]?.method).toBe("POST");
    expect(captured[0]?.url.endsWith("/rpc")).toBe(true);
    expect(captured[0]?.body).toEqual({
      method: "agent_capabilities",
      params: { agent: "claude-code" },
    });
    expect(caps.hasFastMode).toBe(true);
    expect(caps.effortLevels).toEqual(["low", "medium", "high", "max"]);
    expect(caps.permissionModes).toEqual(["default", "acceptEdits", "auto", "bypassPermissions"]);
    expect(caps.availableModels[0]).toEqual({
      id: "claude-opus-4-6",
      label: "Claude Opus 4.6",
      engine: "claude-code",
      isDefault: true,
      supportsFastMode: true,
      effortLevels: ["low", "medium", "high", "max"],
      defaultEffort: "high",
      description: "Flagship model",
      contextWindow: 1_000_000,
      icon: "claude",
      providerId: "awb-server",
      providerName: "Server",
    });
  } finally {
    globalThis.fetch = prevFetch;
  }
});
