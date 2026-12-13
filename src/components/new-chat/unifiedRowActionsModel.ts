/**
 * Exclusive row mutation controller for UnifiedModelPanel.
 *
 * Ported from upstream `components/new-chat/useUnifiedRowActions.ts`:
 *   - Single-flight exclusive write lock (`pending` callback)
 *   - Live-write-first + rollback when resetting to recommended or deleting the active favorite
 *   - Cross-engine switch routing through `sessionEngineFilter`
 *   - Separate favorite-copy mutation vs model override/memory mutation
 */
import type { AgentEngine } from "../../transport/types";
import {
  addModelFavorite,
  clearModelEngineOverride,
  getModelEngineOverride,
  getModelFavorite,
  removeModelFavorite,
  setModelEngineOverride,
  updateModelFavorite,
  type ModelMemoryAccessors,
} from "../../state/modelPrefsStore";
import {
  anchorKey,
  engineOfAgentKind,
  resolveFavoriteRowConfig,
  resolveUnifiedRowConfig,
  wireModelIdOf,
  type Effort,
  type ModelFavoriteItem,
  type UnifiedAnchor,
  type UnifiedEngine,
  type UnifiedModelEntry,
  type UnifiedRowConfig,
} from "./unifiedModelSelectionModel";

export type RowActionResult = void | boolean | Promise<void | boolean>;

export interface UnifiedSelectedRow {
  engine: UnifiedEngine;
  fast: boolean;
  favoriteUid: string | null;
  rowModelId: string;
  resetToRecommended?: true;
}

export interface UnifiedSessionEngineFilter {
  currentAgent: AgentEngine;
  runtimeAgent?: AgentEngine;
  pendingTarget?: AgentEngine;
  onCrossEngineConfigure?: UnifiedSessionEngineFilter["onCrossEngineSelect"];
  onCrossEngineSelect: (args: {
    providerId: string;
    modelId: string;
    targetAgent: AgentEngine;
    effort: Effort | "";
    fast?: boolean;
    favoriteUid?: string | null;
  }) => RowActionResult;
}

export interface UnifiedRowActionContext {
  getInteractionDisabled: () => boolean;
  getSessionEngineFilter: () => UnifiedSessionEngineFilter | undefined;
  getSessionAgent: () => AgentEngine | undefined;
  getLiveEngineAgent: () => AgentEngine | null;
  getSelectedEffort: () => Effort | undefined;
  getSelectedFast: () => boolean;
  getActiveFavoriteUid: () => string | null;
  getModelMemory: () => ModelMemoryAccessors | undefined;
  agentFastModeCapable: (agent: AgentEngine) => boolean;
  isLiveRow: (entry: UnifiedModelEntry, config: UnifiedRowConfig) => boolean;
  onSelect: (
    providerId: string,
    modelId: string,
    effort: Effort | "",
    config: UnifiedSelectedRow,
  ) => RowActionResult;
  getOnConfigure: () => UnifiedRowActionContext["onSelect"] | undefined;
  getOnSelectedFavoriteAnchorClear: () => UnifiedRowActionContext["onSelect"] | undefined;
  getOnEffortChangeLive: () => ((effort: Effort) => RowActionResult) | undefined;
  getOnFastModeChangeLive: () => ((enabled: boolean) => RowActionResult) | undefined;
  onPendingChange: (pending: boolean) => void;
  onFavoriteFlash: (anchorKeyValue: string) => void;
  onBeforeRemoveFavorite: (anchor: UnifiedAnchor) => void;
}

export function createUnifiedRowActions(ctx: UnifiedRowActionContext) {
  let busy = false;

  function runExclusive<A extends unknown[]>(action: (...args: A) => RowActionResult) {
    return (...args: A): RowActionResult => {
      if (busy || ctx.getInteractionDisabled()) return false;
      busy = true;
      try {
        const res = action(...args);
        if (res && typeof res === "object" && "then" in res) {
          ctx.onPendingChange(true);
          return Promise.resolve(res)
            .catch(() => false)
            .finally(() => {
              busy = false;
              ctx.onPendingChange(false);
            });
        }
        busy = false;
        return res;
      } catch {
        busy = false;
        return false;
      }
    };
  }

  async function runLive(call: () => RowActionResult): Promise<boolean> {
    try {
      return (await call()) !== false;
    } catch {
      return false;
    }
  }

  const inSession = () => Boolean(ctx.getSessionEngineFilter() && ctx.getSessionAgent());

  const shouldCrossEngine = (target: AgentEngine): boolean => {
    const filter = ctx.getSessionEngineFilter();
    if (!filter) return false;
    const rt = filter.runtimeAgent;
    if (rt === undefined) return true;
    const pendingSwitch = filter.pendingTarget !== undefined && filter.pendingTarget !== rt;
    return target !== rt || pendingSwitch;
  };

  /**
   * Verifies that a favorite copy still matches the full live config (identity + effort + fast)
   * before letting edits/deletes write through to live (mirrors upstream `favoriteCopyIsLive`).
   */
  const favoriteCopyIsLive = (anchor: UnifiedAnchor, entry: UnifiedModelEntry): boolean => {
    if (anchor.kind !== "fav") return false;
    const item = getModelFavorite(anchor.uid);
    if (!item) return false;
    const copy = resolveFavoriteRowConfig({
      entry,
      item,
      agentFastModeCapable: ctx.agentFastModeCapable,
    });
    if (!ctx.isLiveRow(entry, copy)) return false;
    if ((copy.effort ?? null) !== (ctx.getSelectedEffort() ?? null)) return false;
    return copy.fast === ctx.getSelectedFast();
  };

  async function applyDefaultsLive(effort: Effort | null): Promise<boolean> {
    const onEffort = ctx.getOnEffortChangeLive();
    const onFast = ctx.getOnFastModeChangeLive();
    const previousEffort = ctx.getSelectedEffort() ?? null;
    let effortWritten = false;
    if (effort && onEffort) {
      if (!(await runLive(() => onEffort(effort)))) return false;
      effortWritten = previousEffort !== null && previousEffort !== effort;
    }
    if (onFast) {
      if (!(await runLive(() => onFast(false)))) {
        if (effortWritten && previousEffort && onEffort) {
          await runLive(() => onEffort(previousEffort));
        }
        return false;
      }
    }
    return true;
  }

  function applyDefaultsToDraft(args: {
    anchor: UnifiedAnchor;
    engine: UnifiedEngine;
    wireModelId: string;
    effort: Effort | null;
  }): RowActionResult {
    const configureFn = ctx.getOnConfigure() ?? ctx.onSelect;
    return configureFn(args.anchor.providerId, args.wireModelId, args.effort ?? "", {
      engine: args.engine,
      fast: false,
      favoriteUid: null,
      rowModelId: args.anchor.modelId,
      resetToRecommended: true,
    });
  }

  function clearFavoriteAnchorForLiveRow(
    anchor: UnifiedAnchor,
    target: UnifiedRowConfig,
  ): RowActionResult {
    return ctx.getOnSelectedFavoriteAnchorClear()?.(
      anchor.providerId,
      target.wireModelId ?? anchor.modelId,
      target.effort ?? "",
      {
        engine: target.engine,
        fast: target.fast,
        favoriteUid: null,
        rowModelId: anchor.modelId,
      },
    );
  }

  async function runCrossEngineSwitch(args: {
    providerId: string;
    wireModelId: string;
    targetAgent: AgentEngine;
    effort: Effort | null;
    fast: boolean;
    favoriteUid: string | null;
    onApplied: () => void;
    configuring?: boolean;
  }): Promise<boolean> {
    const filter = ctx.getSessionEngineFilter();
    if (!filter) return false;
    const fn = args.configuring
      ? (filter.onCrossEngineConfigure ?? filter.onCrossEngineSelect)
      : filter.onCrossEngineSelect;
    const ok = await runLive(() =>
      fn({
        providerId: args.providerId,
        modelId: args.wireModelId,
        targetAgent: args.targetAgent,
        effort: args.effort ?? "",
        fast: args.fast,
        favoriteUid: args.favoriteUid,
      }),
    );
    if (ok) args.onApplied();
    return ok;
  }

  function selectRowImpl(
    anchor: UnifiedAnchor,
    config: UnifiedRowConfig,
    favorite?: ModelFavoriteItem,
    configuring = false,
  ): RowActionResult {
    const wireId = config.wireModelId ?? anchor.modelId;
    const favUid = favorite ? favorite.uid : null;
    if (inSession() && shouldCrossEngine(config.agent)) {
      return runCrossEngineSwitch({
        providerId: anchor.providerId,
        wireModelId: wireId,
        targetAgent: config.agent,
        effort: config.effort,
        fast: config.fast,
        favoriteUid: favUid,
        configuring,
        onApplied: () => {
          if (!favorite && config.effort) {
            ctx.getModelMemory()?.setChoice?.(config.agent, anchor.providerId, wireId, config.effort);
          }
        },
      });
    }
    const targetFn = configuring && ctx.getOnConfigure() ? ctx.getOnConfigure()! : ctx.onSelect;
    return runLive(() =>
      targetFn(anchor.providerId, wireId, config.effort ?? "", {
        engine: config.engine,
        fast: config.fast,
        favoriteUid: favUid,
        rowModelId: anchor.modelId,
      }),
    ).then((ok) => {
      if (ok && !favorite && config.effort) {
        ctx.getModelMemory()?.setChoice?.(config.agent, anchor.providerId, wireId, config.effort);
      }
      return ok;
    });
  }

  const applyEngine = runExclusive(
    (anchor: UnifiedAnchor, entry: UnifiedModelEntry, config: UnifiedRowConfig, engine: UnifiedEngine) => {
      if (config.engine === engine) return;
      const configureFn = ctx.getOnConfigure() ?? ctx.onSelect;
      if (anchor.kind === "fav") {
        // Upstream useUnifiedRowActions.ts:551: only patch `agent` so previously saved effort/fast
        // survive if the user switches back; `resolveFavoriteRowConfig` clamps dynamically.
        const commit = () => {
          updateModelFavorite(anchor.uid, { agent: engine });
        };
        const item = getModelFavorite(anchor.uid);
        if (!item) return;
        const target =
          ctx.getActiveFavoriteUid() === anchor.uid && favoriteCopyIsLive(anchor, entry)
            ? resolveFavoriteRowConfig({
                entry,
                item: { ...item, agent: engine },
                agentFastModeCapable: ctx.agentFastModeCapable,
              })
            : null;
        if (!target) {
          commit();
          return;
        }
        if (inSession()) {
          return runCrossEngineSwitch({
            providerId: anchor.providerId,
            wireModelId: target.wireModelId ?? anchor.modelId,
            targetAgent: target.agent,
            effort: target.effort,
            fast: target.fast,
            favoriteUid: anchor.uid,
            configuring: true,
            onApplied: commit,
          });
        }
        return runLive(() =>
          configureFn(anchor.providerId, target.wireModelId ?? anchor.modelId, target.effort ?? "", {
            engine: target.engine,
            fast: target.fast,
            favoriteUid: anchor.uid,
            rowModelId: anchor.modelId,
          }),
        ).then((ok) => {
          if (ok) commit();
          return ok;
        });
      }

      const mem = ctx.getModelMemory();
      const nextCfg = resolveUnifiedRowConfig({
        entry,
        engineOverride: engine,
        memoryEffort: (a) => mem?.getEffort(a, entry.providerId, wireModelIdOf(entry, a)),
        memoryFast: (a) => mem?.getFast(a, entry.providerId, wireModelIdOf(entry, a)),
        agentFastModeCapable: ctx.agentFastModeCapable,
      });
      const commitOverride = () => setModelEngineOverride(anchor.providerId, anchor.modelId, engine);
      if (!ctx.isLiveRow(entry, config)) {
        commitOverride();
        return;
      }
      if (inSession()) {
        if (!shouldCrossEngine(nextCfg.agent)) return;
        return runCrossEngineSwitch({
          providerId: anchor.providerId,
          wireModelId: nextCfg.wireModelId ?? anchor.modelId,
          targetAgent: nextCfg.agent,
          effort: nextCfg.effort,
          fast: nextCfg.fast,
          favoriteUid: null,
          configuring: true,
          onApplied: () => {},
        });
      }
      return runLive(() =>
        configureFn(anchor.providerId, nextCfg.wireModelId ?? anchor.modelId, nextCfg.effort ?? "", {
          engine: nextCfg.engine,
          fast: nextCfg.fast,
          favoriteUid: null,
          rowModelId: anchor.modelId,
        }),
      ).then((ok) => {
        if (ok) commitOverride();
        return ok;
      });
    },
  );

  const applyEffort = runExclusive(
    (anchor: UnifiedAnchor, entry: UnifiedModelEntry, config: UnifiedRowConfig, effort: Effort) => {
      if (config.effort === effort) return;
      const onEffort = ctx.getOnEffortChangeLive();
      if (anchor.kind === "fav") {
        const commit = () => updateModelFavorite(anchor.uid, { effort });
        if (
          ctx.getActiveFavoriteUid() !== anchor.uid ||
          !onEffort ||
          !favoriteCopyIsLive(anchor, entry)
        ) {
          commit();
          return;
        }
        if (ctx.isLiveRow(entry, config)) {
          return runLive(() => onEffort(effort)).then((ok) => {
            if (ok) commit();
            return ok;
          });
        }
        commit();
        return;
      }
      if (ctx.isLiveRow(entry, config) && onEffort) {
        return runLive(() => onEffort(effort)).then(async (ok) => {
          if (ok && ctx.getActiveFavoriteUid() && ctx.getOnSelectedFavoriteAnchorClear()) {
            await clearFavoriteAnchorForLiveRow(anchor, { ...config, effort });
          }
          return ok;
        });
      }
      const mem = ctx.getModelMemory();
      if (!mem && ctx.getOnConfigure()) {
        return selectRowImpl(anchor, { ...config, effort }, undefined, true);
      }
      mem?.setEffort(config.agent, anchor.providerId, config.wireModelId ?? anchor.modelId, effort);
    },
  );

  const applyFast = runExclusive(
    (anchor: UnifiedAnchor, entry: UnifiedModelEntry, config: UnifiedRowConfig, enabled: boolean) => {
      if (!config.fastCapable || config.fast === enabled) return;
      const onFast = ctx.getOnFastModeChangeLive();
      if (anchor.kind === "fav") {
        const commit = () => updateModelFavorite(anchor.uid, { fast: enabled });
        if (
          ctx.getActiveFavoriteUid() !== anchor.uid ||
          !onFast ||
          !favoriteCopyIsLive(anchor, entry)
        ) {
          commit();
          return;
        }
        if (ctx.isLiveRow(entry, config)) {
          return runLive(() => onFast(enabled)).then((ok) => {
            if (ok) commit();
            return ok;
          });
        }
        commit();
        return;
      }
      if (ctx.isLiveRow(entry, config) && onFast) {
        return runLive(() => onFast(enabled)).then(async (ok) => {
          if (ok && ctx.getActiveFavoriteUid() && ctx.getOnSelectedFavoriteAnchorClear()) {
            await clearFavoriteAnchorForLiveRow(anchor, { ...config, fast: enabled });
          }
          return ok;
        });
      }
      const mem = ctx.getModelMemory();
      if (!mem && ctx.getOnConfigure()) {
        return selectRowImpl(anchor, { ...config, fast: enabled }, undefined, true);
      }
      mem?.setFast(config.agent, anchor.providerId, config.wireModelId ?? anchor.modelId, enabled);
    },
  );

  const resetToRecommended = runExclusive(
    (anchor: UnifiedAnchor, entry: UnifiedModelEntry, config: UnifiedRowConfig) => {
      if (anchor.kind !== "model") return;
      const recommendedAgent = entry.recommended;
      const recommendedEngine = engineOfAgentKind(recommendedAgent);
      const defaultEffort = entry.capabilities[recommendedAgent]?.defaultEffort ?? null;
      const recommendedWireId = wireModelIdOf(entry, recommendedAgent);

      const clearStorage = () => {
        const mem = ctx.getModelMemory();
        clearModelEngineOverride(anchor.providerId, anchor.modelId);
        for (const agent of entry.candidates) {
          const wireId = wireModelIdOf(entry, agent);
          mem?.clearEffort?.(agent, anchor.providerId, wireId);
          mem?.clearFast?.(agent, anchor.providerId, wireId);
        }
      };

      if (!ctx.isLiveRow(entry, config)) {
        clearStorage();
        return;
      }

      // Draft mode: always go through applyDefaultsToDraft (onConfigure ?? onSelect) so draft
      // state & favorite anchor are reset atomically even when recommended engine didn't change.
      if (!inSession()) {
        return runLive(() =>
          applyDefaultsToDraft({
            anchor,
            engine: recommendedEngine,
            wireModelId: recommendedWireId,
            effort: defaultEffort,
          }),
        ).then((ok) => {
          if (ok) clearStorage();
          return ok;
        });
      }

      if (recommendedAgent === config.agent) {
        return applyDefaultsLive(defaultEffort).then(async (ok) => {
          if (!ok) return false;
          clearStorage();
          await clearFavoriteAnchorForLiveRow(anchor, {
            ...config,
            effort: defaultEffort,
            fast: false,
          });
          return true;
        });
      }

      return runCrossEngineSwitch({
        providerId: anchor.providerId,
        wireModelId: recommendedWireId,
        targetAgent: recommendedAgent,
        effort: defaultEffort,
        fast: false,
        favoriteUid: null,
        configuring: true,
        onApplied: clearStorage,
      });
    },
  );

  const addFavorite = runExclusive((anchor: UnifiedAnchor, config: UnifiedRowConfig) => {
    addModelFavorite({
      providerId: anchor.providerId,
      modelId: anchor.modelId,
      agent: config.engine,
      ...(config.effort ? { effort: config.effort } : {}),
      ...(config.fast ? { fast: true as const } : {}),
    });
    ctx.onFavoriteFlash(anchorKey(anchor));
  });

  const removeFavorite = runExclusive((anchor: UnifiedAnchor, entry: UnifiedModelEntry) => {
    if (anchor.kind !== "fav") return;
    const finish = () => {
      ctx.onBeforeRemoveFavorite(anchor);
      removeModelFavorite(anchor.uid);
    };
    if (ctx.getActiveFavoriteUid() !== anchor.uid || !favoriteCopyIsLive(anchor, entry)) {
      finish();
      return;
    }
    const sAgent = ctx.getSessionAgent();
    const fallbackCfg = resolveUnifiedRowConfig({
      entry,
      engineOverride: getModelEngineOverride(entry.providerId, entry.modelId),
      agentFastModeCapable: ctx.agentFastModeCapable,
      ...(sAgent ? { pinnedEngine: engineOfAgentKind(sAgent) } : {}),
    });
    const wireModelId = fallbackCfg.wireModelId ?? anchor.modelId;

    if (!inSession()) {
      return runLive(() =>
        applyDefaultsToDraft({
          anchor,
          engine: fallbackCfg.engine,
          wireModelId,
          effort: fallbackCfg.effort,
        }),
      ).then((ok) => {
        if (ok) finish();
        return ok;
      });
    }

    if (shouldCrossEngine(fallbackCfg.agent)) {
      return runCrossEngineSwitch({
        providerId: anchor.providerId,
        wireModelId,
        targetAgent: fallbackCfg.agent,
        effort: fallbackCfg.effort,
        fast: fallbackCfg.fast,
        favoriteUid: null,
        configuring: true,
        onApplied: finish,
      });
    }

    return applyDefaultsLive(fallbackCfg.effort).then(async (ok) => {
      if (!ok) return false;
      await clearFavoriteAnchorForLiveRow(anchor, {
        ...fallbackCfg,
        fast: false,
      });
      finish();
      return true;
    });
  });

  const selectRow = runExclusive(
    (anchor: UnifiedAnchor, config: UnifiedRowConfig, favorite?: ModelFavoriteItem) =>
      selectRowImpl(anchor, config, favorite, false),
  );

  return {
    runExclusive,
    applyEngine,
    applyEffort,
    applyFast,
    resetToRecommended,
    addFavorite,
    removeFavorite,
    selectRow,
  };
}
