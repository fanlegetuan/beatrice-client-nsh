/**
 * ModelSelector — Beatrice composer & field model picker supporting both UnifiedModelPanel
 * and standard two-step `agentSwitch` (VendorSegmentedSwitcher) panel modes.
 *
 * Ported from upstream `components/new-chat/ModelSelector.tsx`:
 *   - Bare toolbar pill (`h-[30px]`, transparent idle, hover `border-default` + `composer-pill-bg`),
 *     `ModelIconMark` + model display name + tail (`AgentBrandMark` + effort label + neutral `Zap` + `ChevronDown`).
 *   - `field` trigger variant (`h-9` / `h-10`, `RADIUS.full`, `border-default`, `settings-input-bg`).
 *   - Disconnected source error state (`error-fg` + `Unplug`/`CircleAlert` + reconnect header bar).
 *   - Unified panel mode (`unifiedPanel = true`): flush search bar + `UnifiedModelPanel` (with `UnifiedFlyoutHost`
 *     + `ModelConfigFlyout`) + optional "Configure models" footer CTA.
 *   - Standard panel mode (`unifiedPanel = false`): optional `VendorSegmentedSwitcher` (`visualVariant="dropdown"`)
 *     + browsing hint + search + grouped model rows (`Check` on selected) + `EffortSlider` footer.
 *   - Confirmation lock (`keepOpenForConfirm`): keeps popover open while cross-engine `ConfirmDialog` runs.
 */
import { signal, Text, View } from "nsh";
import { Button, Input, Popover } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { type ModelMemoryAccessors } from "../../state/modelPrefsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentCapabilitiesSummary, AgentEngine } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { AgentBrandMark, ModelIconMark } from "./ModelBrandMarks";
import { StandardModelDropdown } from "./StandardModelDropdown";
import {
  UnifiedModelPanel,
  type UnifiedSelectedRow,
  type UnifiedSessionEngineFilter,
} from "./UnifiedModelPanel";
import {
  agentKindOfEngine,
  AWB_PROVIDER_ID,
  buildPricePresentation,
  buildUnifiedCatalogFromCapabilities,
  engineOfAgentKind,
  entryMatchesModelId,
  isCanonicalEffort,
  modelListMaxHeightForRows,
  type Effort,
  type ModelPricePresentation,
  type ModelSelectorAgentIdentity,
  type UnifiedEngine,
  type UnifiedModelEntry,
} from "./unifiedModelSelectionModel";

type ActionResult = void | boolean | Promise<void | boolean>;

export interface ModelSelectorAgentSwitch {
  currentVendor: UnifiedEngine;
  confirmBrowseSwitch?: (targetVendor: UnifiedEngine) => Promise<boolean> | boolean;
  onSwitch: (args: {
    targetAgent: AgentEngine;
    modelId: string;
    effort?: Effort | "";
  }) => ActionResult;
}

export interface ModelSelectorProps {
  capabilitiesByEngine: Record<AgentEngine, AgentCapabilitiesSummary>;
  modelId: string;
  effort?: string | null;
  engine: AgentEngine;
  fastMode?: boolean;
  currentProviderId?: string | null;
  sourceDisconnected?: boolean;
  onReconnectSource?: () => void;
  onModelChange: (modelId: string) => ActionResult;
  onEffortChange: (effort: Effort) => ActionResult;
  onFastModeChange?: (enabled: boolean) => ActionResult;
  onNavigateToProviders?: () => void;
  modelMemory?: ModelMemoryAccessors;
  agentIdentity?: ModelSelectorAgentIdentity;
  engineMarkVendor?: UnifiedEngine | null;
  unifiedPanel?: boolean;
  unifiedAgents?: readonly AgentEngine[];
  scope?: "draft" | "session";
  selectedFavoriteUid?: string | null;
  onSessionFavoriteAnchorChange?: (uid: string | null) => void;
  onUnifiedSelect?: (args: {
    providerId: string;
    modelId: string;
    effort?: Effort;
    engine: UnifiedEngine;
    fast: boolean;
    favoriteUid: string | null;
    resetToRecommended?: true;
  }) => ActionResult;
  sessionEngineFilter?: UnifiedSessionEngineFilter;
  agentSwitch?: ModelSelectorAgentSwitch;
  followSession?: { active: boolean; label: string; onFollow: () => ActionResult };
  switching?: boolean;
  disabled?: boolean;
  dense?: boolean;
  compactToolbar?: boolean;
  ultraCompactToolbar?: boolean;
  triggerVariant?: "toolbar" | "field";
  popoverSide?: "top" | "bottom";
  maxVisibleModelRows?: number;
  configurationEnabled?: boolean;
  testID?: string;
}

export function modelEffortDisplayLabel(effort: string): string {
  return tr(`effortLevels.${effort}`, effort);
}

export function ModelSelector(props: ModelSelectorProps) {
  const open = signal(false);
  const query = signal("");
  const flyoutOpen = signal(false);
  const flyoutDismissNonce = signal(0);
  const keepOpenForConfirm = signal(false);
  const browseVendor = signal<UnifiedEngine>(engineOfAgentKind(props.engine));
  const tokens = () => activeTheme().tokens;

  const isFieldTrigger = () => props.triggerVariant === "field";
  const isCompactToolbar = () => Boolean(props.compactToolbar) && !isFieldTrigger();
  const isUltraCompactToolbar = () => Boolean(props.ultraCompactToolbar) && isCompactToolbar();
  const disabled = () => Boolean(props.switching || props.disabled);
  const configurationEnabled = () => props.configurationEnabled !== false;
  const scope = () => props.scope ?? "session";

  const catalog = () =>
    buildUnifiedCatalogFromCapabilities(props.capabilitiesByEngine, {
      agents: props.unifiedAgents,
      defaultProviderName: trVars("newChat.modelSelector.provider.awbServer", {
        appTitle: tr("app.title"),
      }),
      keepModel:
        scope() === "session" && props.modelId
          ? {
              providerId: props.currentProviderId ?? null,
              modelId: props.modelId,
              agent: props.engine,
            }
          : null,
    });

  const providerLabel = (providerId: string): string => {
    if (providerId === AWB_PROVIDER_ID) {
      return trVars("newChat.modelSelector.provider.awbServer", { appTitle: tr("app.title") });
    }
    if (providerId === "anthropic") return "Anthropic";
    if (providerId === "openai") return "OpenAI";
    if (providerId === "xd") return "XD Gateway";
    return catalog().providers.find((p) => p.id === providerId)?.name ?? providerId;
  };

  const agentFastCapable = (agent: AgentEngine): boolean =>
    Boolean(props.capabilitiesByEngine[agent]?.hasFastMode);

  const priceOf = (
    providerId: string,
    wireModelId: string,
    agent: AgentEngine,
  ): ModelPricePresentation | null => {
    const entry = catalog().entries.find(
      (e) => e.providerId === providerId && entryMatchesModelId(e, wireModelId),
    );
    return buildPricePresentation(entry?.capabilities[agent]?.pricing);
  };

  const currentEntry = (): UnifiedModelEntry | undefined =>
    catalog().entries.find(
      (e) =>
        entryMatchesModelId(e, props.modelId) &&
        (props.currentProviderId == null || e.providerId === props.currentProviderId),
    );
  const currentCapability = () => currentEntry()?.capabilities[props.engine] ?? null;
  const currentProvider = () => {
    const pid = currentEntry()?.providerId ?? props.currentProviderId ?? AWB_PROVIDER_ID;
    return catalog().providers.find((p) => p.id === pid);
  };

  const displayLabel = () => {
    if (props.followSession?.active) return props.followSession.label;
    return currentEntry()?.displayName ?? (props.modelId || tr("newChat.modelSelector.trigger.placeholder"));
  };

  const canonicalEffort = (): Effort | undefined =>
    props.effort && isCanonicalEffort(props.effort) ? props.effort : undefined;

  const activeEfforts = () => currentCapability()?.efforts ?? [];
  const effectiveEffort = (): Effort | null => {
    const cur = canonicalEffort();
    const list = activeEfforts();
    if (cur && list.includes(cur)) return cur;
    return currentCapability()?.defaultEffort ?? list[0] ?? null;
  };
  const effortLabel = () => {
    if (props.followSession?.active) return null;
    const eff = effectiveEffort();
    return eff && activeEfforts().length > 0 ? modelEffortDisplayLabel(eff) : null;
  };

  const triggerFastOn = () =>
    Boolean(props.fastMode) &&
    Boolean(currentCapability()?.supportsFastMode) &&
    agentFastCapable(props.engine);

  const engineMark = () => props.engineMarkVendor ?? null;
  const showTriggerTail = () => (engineMark() ? !isUltraCompactToolbar() : !isCompactToolbar());

  const agentName = () => {
    const id = props.agentIdentity;
    if (!id || props.followSession?.active) return null;
    const base =
      id.vendorKey === "codex"
        ? tr("newChat.modelSelector.trigger.agent.codex")
        : tr("newChat.modelSelector.trigger.agent.claudeCode");
    return id.state === "pending"
      ? trVars("newChat.modelSelector.trigger.agent.pending", { agent: base })
      : base;
  };

  const noSource = () => catalog().entries.length === 0 && Boolean(props.onNavigateToProviders);
  const pillIconColor = () => themeColor("composer-pill-icon", tokens().textSecondary);

  const triggerAriaLabel = () => {
    const label = displayLabel();
    const eff = effortLabel();
    if (noSource()) return tr("newChat.modelSelector.source.connect");
    if (props.sourceDisconnected) {
      return `${tr("newChat.modelSelector.source.disconnected")}: ${label}`;
    }
    return eff
      ? trVars("newChat.modelSelector.trigger.ariaWithEffort", { model: label, effort: eff })
      : trVars("newChat.modelSelector.trigger.aria", { model: label });
  };

  function handleOpenChange(next: boolean): void {
    if (!next && keepOpenForConfirm()) return;
    if (next && disabled()) return;
    open.set(next);
    if (next) {
      query.set("");
      flyoutOpen.set(false);
      browseVendor.set(engineOfAgentKind(props.engine));
    } else {
      flyoutOpen.set(false);
    }
  }

  function closePanel(): void {
    flyoutOpen.set(false);
    open.set(false);
  }

  const wrappedSessionEngineFilter = (): UnifiedSessionEngineFilter | undefined => {
    const filter = props.sessionEngineFilter;
    if (!filter) return undefined;
    const runSwitch = async (
      args: Parameters<UnifiedSessionEngineFilter["onCrossEngineSelect"]>[0],
      configuring: boolean,
    ): Promise<boolean> => {
      keepOpenForConfirm.set(true);
      try {
        const targetFn = configuring
          ? (filter.onCrossEngineConfigure ?? filter.onCrossEngineSelect)
          : filter.onCrossEngineSelect;
        const res = await targetFn(args);
        const applied = res !== false;
        if (!configuring && applied) {
          closePanel();
        }
        return applied;
      } catch {
        return false;
      } finally {
        keepOpenForConfirm.set(false);
      }
    };
    return {
      ...filter,
      onCrossEngineSelect: (args) => runSwitch(args, false),
      onCrossEngineConfigure: (args) => runSwitch(args, true),
    };
  };

  async function runLiveWrite(
    call: () => void | boolean | Promise<void | boolean>,
  ): Promise<boolean> {
    try {
      return (await call()) !== false;
    } catch {
      return false;
    }
  }

  /**
   * Mirrors upstream `applyLiveRowConfig`: applies effort + fast atomically and rolls back
   * effort to its previous value if fast fails, avoiding half-applied states.
   */
  async function applyLiveRowConfig(
    targetEffort: Effort | undefined,
    targetFast: boolean,
  ): Promise<boolean> {
    const previousEffort = effectiveEffort();
    let effortWritten = false;
    if (targetEffort && targetEffort !== previousEffort) {
      if (!(await runLiveWrite(() => props.onEffortChange(targetEffort)))) return false;
      effortWritten = previousEffort !== null;
    }
    if (props.onFastModeChange && targetFast !== Boolean(props.fastMode)) {
      const fastFn = props.onFastModeChange;
      if (!(await runLiveWrite(() => fastFn(targetFast)))) {
        if (effortWritten && previousEffort) {
          await runLiveWrite(() => props.onEffortChange(previousEffort));
        }
        return false;
      }
    }
    return true;
  }

  const applySelection = async (
    providerId: string,
    wireModelId: string,
    rowEffort: Effort | "",
    rowConfig: UnifiedSelectedRow,
    dismiss: boolean,
  ): Promise<boolean> => {
    const effVal = rowEffort === "" ? undefined : rowEffort;
    if (props.onUnifiedSelect) {
      const ok = await runLiveWrite(() =>
        props.onUnifiedSelect!({
          providerId,
          modelId: wireModelId,
          ...(effVal ? { effort: effVal } : {}),
          engine: rowConfig.engine,
          fast: rowConfig.fast,
          favoriteUid: rowConfig.favoriteUid,
          ...(rowConfig.resetToRecommended ? { resetToRecommended: true as const } : {}),
        }),
      );
      if (!ok) return false;
      if (dismiss) closePanel();
      return true;
    }
    const sameLiveModel =
      wireModelId === props.modelId &&
      (props.currentProviderId == null || props.currentProviderId === providerId) &&
      agentKindOfEngine(rowConfig.engine) === props.engine;
    if (rowConfig.favoriteUid && sameLiveModel) {
      if (!(await applyLiveRowConfig(effVal, rowConfig.fast))) return false;
      props.onSessionFavoriteAnchorChange?.(rowConfig.favoriteUid);
      if (dismiss) closePanel();
      return true;
    }
    const modelOk = await runLiveWrite(() => props.onModelChange(wireModelId));
    if (!modelOk) return false;
    if (!(await applyLiveRowConfig(effVal, rowConfig.fast))) return false;
    props.onSessionFavoriteAnchorChange?.(rowConfig.favoriteUid);
    if (dismiss) closePanel();
    return true;
  };

  const constrainedMaxHeight = () => modelListMaxHeightForRows(props.maxVisibleModelRows);
  const dropdownBorder = () => themeColor("model-dropdown-border", tokens().borderDefault);

  // Trigger pill element
  const triggerNode = (
    <Button
      testID={props.testID ?? "solo-model-select"}
      disabled={disabled()}
      role="combobox"
      accessibilityLabel={triggerAriaLabel()}
      tooltip={beatriceTooltip(triggerAriaLabel(), undefined, "top")}
      hoverStyle={
        isFieldTrigger()
          ? { backgroundColor: themeColor("surface-hover-soft", tokens().surfaceHover) }
          : {
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("composer-pill-bg", tokens().surfaceCard),
            }
      }
      style={
        isFieldTrigger()
          ? {
              width: "100%",
              height: props.dense ? SPACE["9"] : SPACE["10"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("settings-input-bg", tokens().surfaceCard),
              paddingHorizontal: SPACE["3"],
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1"],
              opacity: disabled() ? 0.5 : 1,
            }
          : {
              height: 30,
              minWidth: isUltraCompactToolbar() ? 64 : 72,
              maxWidth: 320,
              paddingHorizontal: SPACE["2.5"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: "transparent",
              backgroundColor: "transparent",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1"],
              opacity: disabled() ? 0.5 : 1,
            }
      }
    >
      <If when={props.agentIdentity?.state === "pending"}>
        <Icon
          name="clock-3"
          size={props.dense ? 11 : 12}
          color={themeColor("model-trigger-meta", tokens().textTertiary)}
        />
      </If>

      <If
        when={noSource()}
        else={
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 1, minWidth: 0 }}>
            <ModelIconMark
              icon={currentEntry()?.icon}
              providerId={currentEntry()?.providerId ?? AWB_PROVIDER_ID}
              name={currentProvider()?.name}
              logoKind={currentProvider()?.logoKind}
              color={
                props.sourceDisconnected
                  ? themeColor("error-fg", tokens().destructive)
                  : themeColor("model-trigger-text", tokens().textPrimary)
              }
            />
            <If when={Boolean(agentName()) && !isCompactToolbar() && (!engineMark() || props.agentIdentity?.state === "pending")}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
                <Text
                  style={{
                    fontSize: props.dense ? FONT.xs : FONT["13"],
                    color: themeColor("model-trigger-meta", tokens().textTertiary),
                  }}
                >
                  {agentName() ?? ""}
                </Text>
                <Text
                  style={{
                    fontSize: props.dense ? FONT.xs : FONT["13"],
                    color: themeColor("model-trigger-meta", tokens().textTertiary),
                  }}
                >
                  ·
                </Text>
              </View>
            </If>
            <Text
              testID={props.testID ? `${props.testID}-label` : "solo-model-select-label"}
              style={{
                fontSize: props.dense ? FONT.xs : FONT["13"],
                fontWeight: WEIGHT.normal,
                color: themeColor("text-primary", tokens().textPrimary),
                flexShrink: 1,
                minWidth: 0,
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {displayLabel()}
            </Text>

            <If when={showTriggerTail() && Boolean(engineMark())}>
              <View testID="composer-engine-mark" style={{ marginLeft: 2, flexShrink: 0 }}>
                <AgentBrandMark
                  engine={engineMark()!}
                  size={props.dense ? 11 : 12}
                  color={pillIconColor()}
                />
              </View>
            </If>

            <If when={Boolean(props.sourceDisconnected)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}>
                <Icon name="unplug" size={12} color={themeColor("error-fg", tokens().destructive)} />
                <If when={!isCompactToolbar()}>
                  <Text
                    style={{
                      fontSize: props.dense ? FONT["11"] : FONT.xs,
                      fontWeight: WEIGHT.medium,
                      color: themeColor("error-fg", tokens().destructive),
                    }}
                  >
                    {tr("newChat.modelSelector.source.disconnected")}
                  </Text>
                </If>
              </View>
            </If>

            <If when={!props.sourceDisconnected && Boolean(effortLabel()) && showTriggerTail()}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
                <If when={!engineMark()}>
                  <Text
                    style={{
                      fontSize: props.dense ? FONT.xs : FONT["13"],
                      color: themeColor("model-trigger-meta", tokens().textTertiary),
                    }}
                  >
                    ·
                  </Text>
                </If>
                <Text
                  testID="solo-model-select-effort"
                  style={{
                    fontSize: props.dense ? FONT.xs : FONT["13"],
                    color: themeColor("text-primary", tokens().textPrimary),
                  }}
                >
                  {effortLabel() ?? ""}
                </Text>
              </View>
            </If>

            <If when={!props.sourceDisconnected && triggerFastOn() && showTriggerTail()}>
              <View testID="solo-model-select-fast" style={{ marginLeft: 2, flexShrink: 0 }}>
                <Icon name="zap" size={props.dense ? 12 : 13} color={pillIconColor()} filled />
              </View>
            </If>
          </View>
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
          <Icon name="plug-zap" size={13} color={themeColor("text-primary", tokens().textPrimary)} />
          <Text
            style={{
              fontSize: props.dense ? FONT.xs : FONT["13"],
              fontWeight: WEIGHT.medium,
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {tr("newChat.modelSelector.source.connect")}
          </Text>
        </View>
      </If>

      <View style={{ marginLeft: isFieldTrigger() ? "auto" : 0, flexShrink: 0 }}>
        <Icon name="chevron-down" size={props.dense ? 13 : 14} color={pillIconColor()} />
      </View>
    </Button>
  );

  // Shared disconnected source recovery banner
  const reconnectBanner = () =>
    props.sourceDisconnected && props.onReconnectSource ? (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["3"],
          borderBottomWidth: 1,
          borderBottomColor: dropdownBorder(),
          paddingHorizontal: SPACE["3"],
          paddingVertical: SPACE["2"],
        }}
      >
        <Text
          style={{
            flex: 1,
            fontSize: FONT.xs,
            color: themeColor("text-secondary", tokens().textSecondary),
            numberOfLines: 1,
          }}
        >
          {`${providerLabel(props.currentProviderId ?? AWB_PROVIDER_ID)} · ${tr("newChat.modelSelector.source.disconnected")}`}
        </Text>
        <Button
          onPress={() => {
            closePanel();
            props.onReconnectSource?.();
          }}
          style={{ backgroundColor: "transparent" }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              color: themeColor("text-primary", tokens().textPrimary),
              textDecorationLine: "underline",
            }}
          >
            {tr("newChat.modelSelector.source.reconnect")}
          </Text>
        </Button>
      </View>
    ) : null;

  // Standard (non-unified) two-step mode list
  const standardBrowseAgent = () =>
    props.agentSwitch ? agentKindOfEngine(browseVendor()) : props.engine;
  const standardBrowsingOther = () =>
    Boolean(props.agentSwitch && browseVendor() !== props.agentSwitch.currentVendor);
  const standardFilteredModels = () => {
    const agent = standardBrowseAgent();
    const list = props.capabilitiesByEngine[agent]?.availableModels ?? [];
    const q = query().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.description?.toLowerCase().includes(q) ?? false),
    );
  };

  return (
    <Popover
      open={open() || keepOpenForConfirm()}
      placement={props.popoverSide ?? "top"}
      align="end"
      offset={SPACE["1"]}
      margin={SPACE["2"]}
      closeOnEscape={!flyoutOpen()}
      closeOnPressOutside={!keepOpenForConfirm()}
      onCancel={() => {
        if (flyoutOpen() && !keepOpenForConfirm()) {
          flyoutDismissNonce.set(flyoutDismissNonce() + 1);
          flyoutOpen.set(false);
        }
      }}
      onOpenChange={({ open: next }) => handleOpenChange(next)}
      trigger={triggerNode}
      popupStyle={{
        backgroundColor: "transparent",
        borderWidth: 0,
        padding: 0,
      }}
    >
      <If
        when={Boolean(props.unifiedPanel)}
        else={
          <StandardModelDropdown
            reconnectBanner={reconnectBanner()}
            agentSwitch={props.agentSwitch}
            browseVendor={browseVendor()}
            onBrowseVendorChange={(next) => browseVendor.set(next)}
            onConfirmLockChange={(locked) => keepOpenForConfirm.set(locked)}
            browsingOther={standardBrowsingOther()}
            browseAgent={standardBrowseAgent()}
            query={query()}
            onQueryChange={(val) => query.set(val)}
            models={standardFilteredModels()}
            selectedModelId={props.modelId}
            maxListHeight={constrainedMaxHeight()}
            disabled={disabled()}
            showEffortFooter={
              !standardBrowsingOther() &&
              !props.followSession?.active &&
              configurationEnabled() &&
              activeEfforts().length > 1
            }
            activeEfforts={activeEfforts()}
            effectiveEffort={effectiveEffort()}
            recommendedEffort={currentCapability()?.defaultEffort ?? null}
            effortLabelOf={(val) => modelEffortDisplayLabel(val)}
            onSelectModel={(id) => props.onModelChange(id)}
            onEffortChange={(val) => props.onEffortChange(val)}
            onNavigateToProviders={props.onNavigateToProviders}
            onClose={closePanel}
          />
        }
      >
        {/* Unified Model Panel mode */}
        <UnifiedModelPanel
          providers={catalog().providers}
          entries={catalog().entries}
          scope={scope()}
          query={query()}
          selected={{ providerId: props.currentProviderId ?? null, modelId: props.modelId }}
          selectedFavoriteUid={props.selectedFavoriteUid}
          liveAgentKind={props.engine}
          fastMode={props.fastMode}
          selectedEffort={effectiveEffort() ?? undefined}
          modelMemory={props.modelMemory}
          agentFastModeCapable={agentFastCapable}
          priceOf={priceOf}
          providerLabel={providerLabel}
          effortLabelOf={(_agent, eff) => modelEffortDisplayLabel(eff)}
          listMaxHeight={constrainedMaxHeight()}
          interactionDisabled={disabled()}
          configurationEnabled={configurationEnabled()}
          sessionEngineFilter={wrappedSessionEngineFilter()}
          followSession={
            props.followSession
              ? {
                  ...props.followSession,
                  onFollow: async () => {
                    const ok = (await props.followSession!.onFollow()) !== false;
                    if (ok) closePanel();
                    return ok;
                  },
                }
              : undefined
          }
          onSelect={(providerId, wireModelId, rowEffort, rowConfig) =>
            applySelection(providerId, wireModelId, rowEffort, rowConfig, true)
          }
          onConfigure={(providerId, wireModelId, rowEffort, rowConfig) =>
            applySelection(providerId, wireModelId, rowEffort, rowConfig, false)
          }
          onSelectedFavoriteAnchorClear={(providerId, wireModelId, rowEffort, rowConfig) => {
            const effVal = rowEffort === "" ? undefined : rowEffort;
            if (props.onUnifiedSelect) {
              return props.onUnifiedSelect({
                providerId,
                modelId: wireModelId,
                ...(effVal ? { effort: effVal } : {}),
                engine: rowConfig.engine,
                fast: rowConfig.fast,
                favoriteUid: null,
              });
            }
            props.onSessionFavoriteAnchorChange?.(null);
          }}
          onEffortChangeLive={props.onEffortChange}
          onFastModeChangeLive={props.onFastModeChange}
          onFlyoutOpenChange={(isOpen) => flyoutOpen.set(isOpen)}
          flyoutDismissNonce={flyoutDismissNonce()}
          topSlot={
            <View>
              {reconnectBanner()}
              {/* Flush search bar matching upstream `.search-wrap` (`px-3.5 py-3 border-b`) */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2"],
                  borderBottomWidth: 1,
                  borderBottomColor: dropdownBorder(),
                  paddingHorizontal: SPACE["3.5"],
                  paddingVertical: SPACE["3"],
                }}
              >
                <Icon
                  name="search"
                  size={14}
                  color={
                    disabled()
                      ? themeColor("text-disabled-tertiary", tokens().textTertiary)
                      : themeColor("text-tertiary", tokens().textTertiary)
                  }
                />
                <Input
                  testID="unified-model-search"
                  value={query()}
                  disabled={disabled()}
                  placeholder={tr("newChat.modelSelector.search.placeholderAll")}
                  onChange={({ value }) => query.set(value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    backgroundColor: "transparent",
                    borderWidth: 0,
                    fontSize: FONT["13"],
                    color: disabled()
                      ? themeColor("text-disabled", tokens().textTertiary)
                      : themeColor("model-item-text", tokens().textPrimary),
                    placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                  }}
                />
              </View>
            </View>
          }
          bottomSlot={
            props.onNavigateToProviders ? (
              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: dropdownBorder(),
                  paddingHorizontal: SPACE["3.5"],
                  paddingVertical: 9,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <Button
                  testID="unified-model-connect-btn"
                  disabled={disabled()}
                  onPress={() => {
                    closePanel();
                    props.onNavigateToProviders?.();
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1.5"],
                    backgroundColor: "transparent",
                    opacity: disabled() ? 0.5 : 1,
                  }}
                >
                  <Icon name="plus" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      color: themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {tr("newChat.modelSelector.source.connect")}
                  </Text>
                </Button>
              </View>
            ) : undefined
          }
        />
      </If>
    </Popover>
  );
}
