/**
 * UnifiedModelPanel — Cross-engine model-first panel with left rail, grouped rows,
 * bottom EffortSlider footer, and attached ModelConfigFlyout.
 *
 * Ported from upstream `components/new-chat/UnifiedModelPanel.tsx` + `useUnifiedRowActions.ts`:
 *   - Left 48px `UnifiedModelRail` (`★` -> optional session same-engine -> `All` -> providers).
 *   - Main scrollable listbox (`p-2 pb-3`, `maxHeight: 428`) with optional `followSession` row,
 *     `pendingTarget` cross-engine warning banner, empty states (`favoritesEmpty` / `noResults`),
 *     and grouped `UnifiedModelRow` items.
 *   - Bottom `EffortSlider` footer (`model-effort-footer`) for the currently selected model.
 *   - Exclusive write lock (`actionPending`), 700ms favorite star flash (`FAVORITE_FEEDBACK_MS`),
 *     live-write-first + rollback semantics on reset/delete-selected-favorite, and cross-engine switch routing.
 */
import { effect, Scroll, signal, Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import {
  getModelEngineOverride,
  modelEngineOverridesState,
  modelFavoritesState,
  providerModelMemoryState,
  type ModelMemoryAccessors,
} from "../../state/modelPrefsStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";
import { Icon } from "../Icon";
import { EffortSlider } from "./EffortSlider";
import { ModelConfigFlyout, type ModelConfigFlyoutState } from "./ModelConfigFlyout";
import { UnifiedFlyoutHost } from "./UnifiedFlyoutHost";
import { UnifiedModelRail } from "./UnifiedModelRail";
import { UnifiedModelRow } from "./UnifiedModelRow";
import {
  createUnifiedRowActions,
  type RowActionResult,
  type UnifiedSelectedRow,
  type UnifiedSessionEngineFilter,
} from "./unifiedRowActionsModel";
import {
  anchorKey,
  buildUnifiedListSections,
  buildUnifiedRail,
  engineOfAgentKind,
  entryMatchesModelId,
  FAVORITE_FEEDBACK_MS,
  favoriteMatchesSelection,
  modelPriceDiscountLabelValues,
  priceTierOf,
  railItemKey,
  resolveFavoriteRowConfig,
  resolveUnifiedRowConfig,
  sameAnchor,
  UNIFIED_FLYOUT_GAP,
  wireModelIdOf,
  type Effort,
  type ModelFavoriteItem,
  type ModelPricePresentation,
  type ProviderCatalogView,
  type UnifiedAnchor,
  type UnifiedEngine,
  type UnifiedListSection,
  type UnifiedModelEntry,
  type UnifiedRailFilter,
  type UnifiedRowConfig,
  type UnifiedRowPriceDisplay,
} from "./unifiedModelSelectionModel";

export type { UnifiedSelectedRow, UnifiedSessionEngineFilter };

const RAIL_ALL: UnifiedRailFilter = { kind: "all" };
type ActionResult = RowActionResult;

export interface UnifiedModelPanelProps {
  providers: readonly ProviderCatalogView[];
  entries: readonly UnifiedModelEntry[];
  providerOrder?: readonly string[];
  scope: "draft" | "session";
  query: string;
  selected: { providerId: string | null; modelId: string };
  selectedFavoriteUid?: string | null;
  liveAgentKind: AgentEngine | null;
  fastMode?: boolean;
  selectedEffort?: Effort;
  modelMemory?: ModelMemoryAccessors;
  agentFastModeCapable: (agent: AgentEngine) => boolean;
  priceOf: (providerId: string, modelId: string, agent: AgentEngine) => ModelPricePresentation | null;
  providerLabel: (providerId: string) => string;
  effortLabelOf: (agent: AgentEngine, effort: Effort) => string;
  listMaxHeight?: number;
  panelWidth?: number;
  interactionDisabled?: boolean;
  configurationEnabled?: boolean;
  isRouteDisabled?: (providerId: string, modelId: string, agent: AgentEngine) => boolean;
  sessionEngineFilter?: UnifiedSessionEngineFilter;
  followSession?: { active: boolean; label: string; onFollow: () => ActionResult };
  onSelect: (
    providerId: string,
    modelId: string,
    effort: Effort | "",
    config: UnifiedSelectedRow,
  ) => ActionResult;
  onConfigure?: UnifiedModelPanelProps["onSelect"];
  onSelectedFavoriteAnchorClear?: UnifiedModelPanelProps["onSelect"];
  onEffortChangeLive?: (effort: Effort) => ActionResult;
  onFastModeChangeLive?: (enabled: boolean) => ActionResult;
  onFlyoutOpenChange?: (open: boolean) => void;
  /** Monotonic nonce incremented by parent Popover onCancel to dismiss only the flyout on first Escape. */
  flyoutDismissNonce?: number;
  /** Optional header slot rendered inside the main panel card (e.g. search bar + reconnect banner). */
  topSlot?: JSX.Element;
  /** Optional footer slot rendered inside the main panel card (e.g. "Configure models" link). */
  bottomSlot?: JSX.Element;
}

export function UnifiedModelPanel(props: UnifiedModelPanelProps) {
  const tokens = () => activeTheme().tokens;
  const rail = signal<UnifiedRailFilter>(RAIL_ALL);
  const flyAnchor = signal<UnifiedAnchor | null>(null);
  const justFavorited = signal<string | null>(null);
  const actionPending = signal(false);

  let favTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSessionAgent: AgentEngine | undefined = props.sessionEngineFilter?.currentAgent;
  let lastDismissNonce = props.flyoutDismissNonce ?? 0;

  effect(() => {
    const nonce = props.flyoutDismissNonce ?? 0;
    if (nonce !== lastDismissNonce) {
      lastDismissNonce = nonce;
      flyAnchor.set(null);
    }
  });

  const configurationEnabled = () => props.configurationEnabled !== false;
  const sessionAgent = () => props.sessionEngineFilter?.currentAgent;
  const liveEngineAgent = () =>
    props.sessionEngineFilter?.pendingTarget ?? sessionAgent() ?? props.liveAgentKind;

  const railItems = () =>
    buildUnifiedRail(props.entries, undefined, props.providerOrder);

  // Reset rail to All if session engine changes or active rail item disappears.
  effect(() => {
    const curAgent = sessionAgent();
    if (lastSessionAgent !== curAgent) {
      lastSessionAgent = curAgent;
      rail.set(RAIL_ALL);
    }
    const currentRail = rail();
    if (currentRail.kind !== "all") {
      const items = railItems();
      if (!items.some((item) => railItemKey(item) === railItemKey(currentRail))) {
        rail.set(RAIL_ALL);
      }
    }
  });

  const effectiveRail = (): UnifiedRailFilter => (props.query.trim() ? RAIL_ALL : rail());

  const isLiveRow = (entry: UnifiedModelEntry, config: UnifiedRowConfig): boolean =>
    entryMatchesModelId(entry, props.selected.modelId) &&
    (props.selected.providerId === null || props.selected.providerId === entry.providerId) &&
    (liveEngineAgent() == null || liveEngineAgent() === config.agent);

  const activeFavoriteUid = (): string | null => {
    const favorites = modelFavoritesState().items;
    const item = favorites.find((f) => f.uid === props.selectedFavoriteUid);
    if (!item) return null;
    const entry = props.entries.find(
      (c) => c.providerId === item.providerId && entryMatchesModelId(c, item.modelId),
    );
    return entry &&
      favoriteMatchesSelection({
        entry,
        item,
        selected: props.selected,
        agent: liveEngineAgent(),
        effort: props.selectedEffort,
        fast: Boolean(props.fastMode),
        agentFastModeCapable: props.agentFastModeCapable,
      })
      ? item.uid
      : null;
  };

  const configOf = (
    entry: UnifiedModelEntry,
    favorite?: ModelFavoriteItem,
    railForConfig: UnifiedRailFilter = effectiveRail(),
  ): UnifiedRowConfig => {
    // Subscribe to reactive override & memory signals inside fine-grained computations.
    void modelEngineOverridesState();
    void providerModelMemoryState();
    if (favorite) {
      return resolveFavoriteRowConfig({
        entry,
        item: favorite,
        agentFastModeCapable: props.agentFastModeCapable,
      });
    }
    const isSelectedModelRow =
      entryMatchesModelId(entry, props.selected.modelId) &&
      (props.selected.providerId === null || props.selected.providerId === entry.providerId);
    const liveEng = liveEngineAgent();
    const sAgent = sessionAgent();
    const base = resolveUnifiedRowConfig({
      entry,
      engineOverride: getModelEngineOverride(entry.providerId, entry.modelId),
      memoryEffort: (agent) =>
        props.modelMemory?.getEffort(agent, entry.providerId, wireModelIdOf(entry, agent)),
      memoryFast: (agent) =>
        props.modelMemory?.getFast(agent, entry.providerId, wireModelIdOf(entry, agent)),
      agentFastModeCapable: props.agentFastModeCapable,
      ...(sAgent ? { pinnedEngine: engineOfAgentKind(sAgent) } : {}),
      ...(isSelectedModelRow && liveEng
        ? { forceEngine: engineOfAgentKind(liveEng) }
        : railForConfig.kind === "engine" && entry.candidates.includes(railForConfig.agent)
          ? { forceEngine: engineOfAgentKind(railForConfig.agent) }
          : {}),
    });
    if (!isLiveRow(entry, base)) return base;
    const liveEffort =
      props.selectedEffort && base.efforts.includes(props.selectedEffort)
        ? props.selectedEffort
        : base.effort;
    const liveFast = base.fastCapable ? Boolean(props.fastMode) : false;
    if (liveEffort === base.effort && liveFast === base.fast) return base;
    return {
      ...base,
      effort: liveEffort,
      fast: liveFast,
      customized:
        base.customized ||
        liveFast ||
        (liveEffort !== null &&
          base.capability?.defaultEffort != null &&
          liveEffort !== base.capability.defaultEffort),
    };
  };

  const effectiveEngineOf = (
    entry: UnifiedModelEntry,
    favorite?: ModelFavoriteItem,
  ): UnifiedEngine => {
    void modelEngineOverridesState();
    if (favorite) {
      return resolveFavoriteRowConfig({ entry, item: favorite }).engine;
    }
    const isSelectedModelRow =
      entryMatchesModelId(entry, props.selected.modelId) &&
      (props.selected.providerId === null || props.selected.providerId === entry.providerId);
    const liveEng = liveEngineAgent();
    const sAgent = sessionAgent();
    return resolveUnifiedRowConfig({
      entry,
      engineOverride: getModelEngineOverride(entry.providerId, entry.modelId),
      ...(sAgent ? { pinnedEngine: engineOfAgentKind(sAgent) } : {}),
      ...(isSelectedModelRow && liveEng ? { forceEngine: engineOfAgentKind(liveEng) } : {}),
    }).engine;
  };

  const sections = (): UnifiedListSection[] => {
    const favorites = modelFavoritesState().items;
    const liveEng = liveEngineAgent();
    return buildUnifiedListSections({
      entries: props.entries,
      favorites,
      query: props.query,
      rail: effectiveRail(),
      effectiveEngineOf,
      providerOrder: props.providerOrder,
      ...(props.scope === "session" && liveEng
        ? { recommendation: { agent: liveEng, ...props.selected } }
        : {}),
    });
  };

  const flyTarget = () => {
    const anchor = flyAnchor();
    if (!anchor) return null;
    for (const sec of sections()) {
      for (const row of sec.rows) {
        if (sameAnchor(row.anchor, anchor)) return row;
      }
    }
    return null;
  };

  function closeFlyout(): void {
    flyAnchor.set(null);
  }

  // Dismiss dangling flyout when its anchor row is filtered out, and notify parent popover.
  effect(() => {
    const anchor = flyAnchor();
    const target = flyTarget();
    if (anchor && !target) {
      flyAnchor.set(null);
    }
    props.onFlyoutOpenChange?.(Boolean(target) && configurationEnabled());
  });

  // Clean up favorite flash timer on disposal.
  effect(() => {
    return () => {
      if (favTimer !== null) {
        clearTimeout(favTimer);
        favTimer = null;
      }
    };
  });

  function flashFavorite(key: string): void {
    justFavorited.set(key);
    if (favTimer !== null) clearTimeout(favTimer);
    favTimer = setTimeout(() => {
      favTimer = null;
      justFavorited.set(null);
    }, FAVORITE_FEEDBACK_MS);
  }

  const {
    runExclusive,
    applyEngine,
    applyEffort,
    applyFast,
    resetToRecommended,
    addFavorite,
    removeFavorite,
    selectRow,
  } = createUnifiedRowActions({
    getInteractionDisabled: () => Boolean(props.interactionDisabled),
    getSessionEngineFilter: () => props.sessionEngineFilter,
    getSessionAgent: sessionAgent,
    getLiveEngineAgent: liveEngineAgent,
    getSelectedEffort: () => props.selectedEffort,
    getSelectedFast: () => Boolean(props.fastMode),
    getActiveFavoriteUid: activeFavoriteUid,
    getModelMemory: () => props.modelMemory,
    agentFastModeCapable: (a) => props.agentFastModeCapable(a),
    isLiveRow,
    onSelect: (p, m, e, c) => props.onSelect(p, m, e, c),
    getOnConfigure: () => props.onConfigure,
    getOnSelectedFavoriteAnchorClear: () => props.onSelectedFavoriteAnchorClear,
    getOnEffortChangeLive: () => props.onEffortChangeLive,
    getOnFastModeChangeLive: () => props.onFastModeChangeLive,
    onPendingChange: (p) => actionPending.set(p),
    onFavoriteFlash: flashFavorite,
    onBeforeRemoveFavorite: (anchor) => {
      if (sameAnchor(flyAnchor(), anchor)) closeFlyout();
    },
  });

  function revealFlyout(anchor: UnifiedAnchor, toggle = false): void {
    if (!configurationEnabled() || props.interactionDisabled) return;
    if (toggle && sameAnchor(flyAnchor(), anchor)) {
      closeFlyout();
      return;
    }
    flyAnchor.set(anchor);
  }

  function sectionLabel(section: UnifiedListSection): string {
    if (section.kind === "favorites") return tr("newChat.modelSelector.unified.favoritesGroup");
    if (section.kind === "recommended") return tr("newChat.modelSelector.unified.recommended");
    return section.group ? props.providerLabel(section.group.providerId) : "";
  }

  function priceDisplayOf(
    entry: UnifiedModelEntry,
    config: UnifiedRowConfig,
  ): { priceDisplay: UnifiedRowPriceDisplay | null; subscriptionRow: boolean } {
    const price = props.priceOf(entry.providerId, config.wireModelId ?? entry.modelId, config.agent);
    const rowProvider = props.providers.find((p) => p.id === entry.providerId);
    const subscriptionRow =
      rowProvider?.accessKind === "subscription" &&
      (price === null ||
        price.kind !== "priced" ||
        price.current.source === "subscription-reference");
    if (subscriptionRow) return { priceDisplay: null, subscriptionRow: true };
    if (price?.kind === "free") return { priceDisplay: { kind: "free" }, subscriptionRow: false };
    if (price?.kind !== "priced") return { priceDisplay: null, subscriptionRow: false };
    const basis = price.original ?? price.current;
    const discountPct = price.discount !== undefined ? Math.round(price.discount * 100) : 0;
    return {
      subscriptionRow: false,
      priceDisplay: {
        kind: "tier",
        tier: priceTierOf(basis.outputPerMtok, basis.currency),
        symbol: basis.currency === "CNY" ? "¥" : "$",
        ...(discountPct > 0 && discountPct < 100
          ? {
              discountPct,
              paidPct: 100 - discountPct,
              title: trVars(
                "newChat.modelSelector.pricing.discount",
                modelPriceDiscountLabelValues(price.discount ?? 0),
              ),
            }
          : {}),
      },
    };
  }

  const isSelectedRow = (anchor: UnifiedAnchor, entry: UnifiedModelEntry): boolean => {
    if (props.followSession?.active) return false;
    if (anchor.kind === "fav") return false;
    return (
      entryMatchesModelId(entry, props.selected.modelId) &&
      (props.selected.providerId === null || props.selected.providerId === anchor.providerId)
    );
  };

  const footerEntry = () =>
    configurationEnabled() && !props.followSession?.active
      ? props.entries.find((entry) =>
          entryMatchesModelId(entry, props.selected.modelId) &&
          (props.selected.providerId === null || props.selected.providerId === entry.providerId),
        )
      : undefined;
  const footerConfig = () => {
    const e = footerEntry();
    return e ? configOf(e, undefined, RAIL_ALL) : undefined;
  };
  const hasRows = () => sections().some((sec) => sec.rows.length > 0);
  const disabled = () => Boolean(props.interactionDisabled || actionPending());

  return (
    <View
      testID="unified-model-panel-root"
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        gap: UNIFIED_FLYOUT_GAP,
      }}
    >
      {/* Attached 264px left-side flyout host */}
      <If when={Boolean(flyTarget()) && configurationEnabled()}>
        <UnifiedFlyoutHost onDismiss={closeFlyout}>
          <If when={flyTarget()}>
            {(target) => {
              const cfg = () => configOf(target().entry, target().favorite);
              const flyState = (): ModelConfigFlyoutState =>
                target().favorite
                  ? "favorite"
                  : cfg().customized
                    ? "customized"
                    : "recommended";
              const routeOff = () =>
                Boolean(
                  props.isRouteDisabled?.(
                    target().entry.providerId,
                    cfg().wireModelId ?? target().entry.modelId,
                    cfg().agent,
                  ),
                );
              const allowEffortInFlyout = () =>
                Boolean(target().favorite) || !isLiveRow(target().entry, cfg());
              return (
                <ModelConfigFlyout
                  entry={target().entry}
                  config={cfg()}
                  state={flyState()}
                  sourceLabel={props.providerLabel(target().entry.providerId)}
                  price={props.priceOf(
                    target().entry.providerId,
                    cfg().wireModelId ?? target().entry.modelId,
                    cfg().agent,
                  )}
                  effortLabelOf={props.effortLabelOf}
                  justFavorited={justFavorited() === anchorKey(target().anchor)}
                  disabled={disabled() || routeOff()}
                  engineLocked={effectiveRail().kind === "engine"}
                  onEngineChange={(engine) => {
                    if (effectiveRail().kind === "engine") return;
                    void applyEngine(target().anchor, target().entry, cfg(), engine);
                  }}
                  onEffortChange={
                    allowEffortInFlyout()
                      ? (eff) => {
                          void applyEffort(target().anchor, target().entry, cfg(), eff);
                        }
                      : undefined
                  }
                  onFastChange={(enabled) => {
                    void applyFast(target().anchor, target().entry, cfg(), enabled);
                  }}
                  onResetToRecommended={() => {
                    void resetToRecommended(target().anchor, target().entry, cfg());
                  }}
                  onAddFavorite={() => {
                    void addFavorite(target().anchor, cfg());
                  }}
                  onRemoveFavorite={() => {
                    void removeFavorite(target().anchor, target().entry);
                  }}
                />
              );
            }}
          </If>
        </UnifiedFlyoutHost>
      </If>

      {/* Main unified panel card */}
      <View
        testID="unified-model-panel"
        style={{
          width: props.panelWidth ?? 440,
          maxHeight: 560,
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("model-dropdown-border", tokens().borderDefault),
          backgroundColor: themeColor("model-dropdown-bg", tokens().surfaceElevated),
          boxShadow: themeShadow("menu"),
          overflow: "hidden",
          flexDirection: "column",
        }}
      >
        {props.topSlot}

        <View style={{ flexDirection: "row", flex: 1, minHeight: 0, minWidth: 0 }}>
          <UnifiedModelRail
            items={railItems()}
            active={effectiveRail()}
            onSelect={(next) => rail.set(next)}
            providers={props.providers}
            providerLabel={props.providerLabel}
            interactionDisabled={disabled()}
          />

          <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column" }}>
            <Scroll
              testID="unified-model-list"
              style={{
                flex: 1,
                minHeight: 0,
                maxHeight: props.listMaxHeight ?? 428,
              }}
              contentStyle={{
                padding: SPACE["2"],
                paddingBottom: SPACE["3"],
                flexDirection: "column",
              }}
            >
              <If when={Boolean(props.followSession)}>
                <View>
                  <Button
                    testID="unified-follow-session-row"
                    disabled={disabled()}
                    onPress={() => {
                      if (props.followSession) void runExclusive(props.followSession.onFollow)();
                    }}
                    style={{
                      width: "100%",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["2"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: props.followSession?.active
                        ? themeColor("sidebar-item-hover", tokens().surfaceHover)
                        : "transparent",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.sm,
                        color: themeColor("model-item-text", tokens().textPrimary),
                        numberOfLines: 1,
                      }}
                    >
                      {props.followSession?.label ?? ""}
                    </Text>
                    <If when={Boolean(props.followSession?.active)}>
                      <Icon
                        name="check"
                        size={15}
                        color={themeColor("model-item-check", tokens().accentBg)}
                      />
                    </If>
                  </Button>
                  <View
                    style={{
                      height: 1,
                      marginVertical: SPACE["1"],
                      marginHorizontal: SPACE["1"],
                      backgroundColor: themeColor("cmd-palette-border", tokens().borderSubtle),
                    }}
                  />
                </View>
              </If>

              <If when={Boolean(props.sessionEngineFilter?.pendingTarget)}>
                <View
                  testID="unified-cross-engine-warning"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1.5"],
                    paddingHorizontal: SPACE["2.5"],
                    paddingTop: SPACE["1.5"],
                    paddingBottom: SPACE["1"],
                  }}
                >
                  <Icon
                    name="triangle-alert"
                    size={12}
                    color={themeColor("warning-fg", tokens().warning)}
                  />
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      color: themeColor("warning-fg", tokens().warning),
                      flex: 1,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {tr("newChat.modelSelector.unified.crossEngineWarning")}
                  </Text>
                </View>
              </If>

              <If
                when={hasRows()}
                else={
                  <View
                    testID="unified-model-empty"
                    style={{
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["6"],
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["13"],
                        color: themeColor("text-tertiary", tokens().textTertiary),
                        textAlign: "center",
                      }}
                    >
                      {effectiveRail().kind === "favorites" && !props.query.trim()
                        ? tr("newChat.modelSelector.unified.favoritesEmpty")
                        : tr("newChat.modelSelector.search.noResults")}
                    </Text>
                  </View>
                }
              >
                <Each of={sections()} key={(sec) => sec.key}>
                  {(section) => (
                    <View style={{ flexDirection: "column" }}>
                      <View
                        style={{
                          paddingHorizontal: SPACE["2.5"],
                          paddingTop: SPACE["2"],
                          paddingBottom: SPACE["1"],
                        }}
                      >
                        <Text
                          testID={`unified-section-${section().key}`}
                          style={{
                            fontSize: FONT.xs,
                            fontWeight: WEIGHT.medium,
                            lineHeight: 16,
                            color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                            numberOfLines: 1,
                          }}
                        >
                          {sectionLabel(section())}
                        </Text>
                      </View>
                      <Each of={section().rows} key={(r) => anchorKey(r.anchor)}>
                        {(row) => {
                          const cfg = () => configOf(row().entry, row().favorite);
                          const k = () => anchorKey(row().anchor);
                          const priceInfo = () => priceDisplayOf(row().entry, cfg());
                          const routeOff = () =>
                            Boolean(
                              props.isRouteDisabled?.(
                                row().entry.providerId,
                                cfg().wireModelId ?? row().entry.modelId,
                                cfg().agent,
                              ),
                            );
                          return (
                            <UnifiedModelRow
                              entry={row().entry}
                              anchor={row().anchor}
                              config={cfg()}
                              selected={isSelectedRow(row().anchor, row().entry)}
                              active={sameAnchor(flyAnchor(), row().anchor)}
                              isFavoriteRow={Boolean(row().favorite)}
                              justFavorited={justFavorited() === k()}
                              priceDisplay={priceInfo().priceDisplay}
                              subscriptionLabel={
                                priceInfo().subscriptionRow
                                  ? tr("newChat.modelSelector.subscription")
                                  : undefined
                              }
                              configurationEnabled={configurationEnabled()}
                              interactionDisabled={disabled() || routeOff()}
                              effortLabelOf={props.effortLabelOf}
                              providers={props.providers}
                              onReveal={(a, toggle) => revealFlyout(a, toggle)}
                              onSelect={() => {
                                void selectRow(row().anchor, cfg(), row().favorite);
                              }}
                              onStar={() => {
                                if (row().favorite) {
                                  void removeFavorite(row().anchor, row().entry);
                                } else {
                                  void addFavorite(row().anchor, cfg());
                                }
                              }}
                            />
                          );
                        }}
                      </Each>
                    </View>
                  )}
                </Each>
              </If>
            </Scroll>

            {/* Bottom EffortSlider footer for currently selected model */}
            <If when={Boolean(footerEntry()) && Boolean(footerConfig()) && (footerConfig()?.efforts.length ?? 0) > 1}>
              <View
                testID="model-effort-footer"
                style={{
                  borderTopWidth: 1,
                  borderTopColor: themeColor("model-dropdown-border", tokens().borderDefault),
                  paddingHorizontal: SPACE["3"],
                  paddingTop: SPACE["2"],
                  paddingBottom: SPACE["2"],
                  flexShrink: 0,
                }}
              >
                <EffortSlider
                  testID="model-effort-footer-slider"
                  stops={footerConfig()!.efforts}
                  value={footerConfig()!.effort}
                  recommended={footerConfig()!.capability?.defaultEffort ?? null}
                  labelOf={(val) => props.effortLabelOf(footerConfig()!.agent, val)}
                  disabled={
                    disabled() ||
                    Boolean(
                      props.isRouteDisabled?.(
                        footerEntry()!.providerId,
                        footerConfig()!.wireModelId ?? footerEntry()!.modelId,
                        footerConfig()!.agent,
                      ),
                    )
                  }
                  onChange={(val) => {
                    const entry = footerEntry();
                    const cfg = footerConfig();
                    if (!entry || !cfg) return;
                    void applyEffort(
                      { kind: "model", providerId: entry.providerId, modelId: entry.modelId },
                      entry,
                      cfg,
                      val,
                    );
                  }}
                />
              </View>
            </If>
          </View>
        </View>

        {props.bottomSlot}
      </View>
    </View>
  );
}
