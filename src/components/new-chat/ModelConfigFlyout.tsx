/**
 * ModelConfigFlyout — Per-row configuration flyout card inside UnifiedFlyoutHost.
 *
 * Ported 1:1 from upstream `components/new-chat/ModelConfigFlyout.tsx`:
 *   - Header: 2-line clamped 14px semibold title + 20x20 star button (`favorite-star`).
 *   - Subheader: `sourceLabel · {contextWindow} 上下文` (`FONT.xs`, `text-tertiary`, bottom hairline).
 *   - Controls row (pt-3.5 = 14px): `EffortSlider` (only if `>=2` stops & `onEffortChange`) +
 *     28x28 circular Fast toggle (`fast-accent` + 16% tint ONLY inside flyout when on).
 *   - Candidate engine capsules (26px height, pill, active `surface-chip` + `chipRaised` shadow + 1px border;
 *     static/disabled when single candidate or `engineLocked`).
 *   - Compact 2-line pricing block (top hairline, discount vs standard, single-line input/output/cache values).
 *   - Constant-height 3-state footer (`recommended` / `customized` + Reset / `favorite` + Remove favorite).
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow, withHexAlpha } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { EffortSlider } from "./EffortSlider";
import { AgentBrandMark } from "./ModelBrandMarks";
import {
  engineOfAgentKind,
  formatContextWindow,
  modelPriceDetailRows,
  modelPriceDiscountLabelValues,
  type Effort,
  type ModelPricePresentation,
  type UnifiedEngine,
  type UnifiedModelEntry,
  type UnifiedRowConfig,
} from "./unifiedModelSelectionModel";

export type ModelConfigFlyoutState = "recommended" | "customized" | "favorite";

export interface ModelConfigFlyoutProps {
  entry: UnifiedModelEntry;
  config: UnifiedRowConfig;
  state: ModelConfigFlyoutState;
  sourceLabel: string;
  price: ModelPricePresentation | null;
  effortLabelOf: (agent: AgentEngine, effort: Effort) => string;
  justFavorited?: boolean;
  disabled?: boolean;
  onEngineChange: (engine: UnifiedEngine) => void;
  onEffortChange?: (effort: Effort) => void;
  onFastChange: (enabled: boolean) => void;
  onResetToRecommended: () => void;
  onAddFavorite: () => void;
  onRemoveFavorite: () => void;
  engineLocked?: boolean;
}

export function ModelConfigFlyout(props: ModelConfigFlyoutProps) {
  const tokens = () => activeTheme().tokens;
  const recommendedEngine = () => engineOfAgentKind(props.entry.recommended);
  const candidates = (): UnifiedEngine[] =>
    props.engineLocked
      ? [props.config.engine]
      : props.entry.candidates.map(engineOfAgentKind);
  const multiEngine = () => candidates().length > 1;
  const showSlider = () => Boolean(props.onEffortChange) && props.config.efforts.length > 1;
  const contextWindow = () => props.config.capability?.contextWindow ?? 0;
  const starred = () => props.state === "favorite" || Boolean(props.justFavorited);

  const lowColor = () => themeColor("effort-tier-low", tokens().success);
  const fastAccent = () => themeColor("fast-accent", tokens().info);
  const dropdownBorder = () => themeColor("model-dropdown-border", tokens().borderDefault);

  const priceRows = () =>
    props.price?.kind === "priced"
      ? modelPriceDetailRows(props.price.current, props.price.original)
      : [];
  const priceDetailTitle = () => {
    const rows = priceRows();
    if (!rows.some((r) => r.originalValue)) return undefined;
    return rows
      .filter((r) => r.originalValue)
      .map((r) => `${tr(`newChat.modelSelector.pricing.${r.kind}`)} ${r.value} ← ${r.originalValue}`)
      .join(" · ");
  };
  const priceFootnote = () => {
    if (props.price?.kind !== "priced") return null;
    if (props.price.current.source === "subscription-reference") {
      return tr("newChat.modelSelector.pricing.subscriptionEstimate");
    }
    if (props.price.current.approximate) {
      return tr("newChat.modelSelector.pricing.fixedFx");
    }
    return null;
  };
  const discount = () => (props.price?.kind === "priced" ? props.price.discount : undefined);

  return (
    <View
      testID="model-config-flyout-content"
      role="group"
      accessibilityLabel={`${props.entry.displayName} ${tr("newChat.modelSelector.options")}`}
      style={{ flexDirection: "column" }}
    >
      {/* Header: 2-line title + star */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] }}>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.sm,
            fontWeight: WEIGHT.semibold,
            lineHeight: 19,
            color: themeColor("model-item-text", tokens().textPrimary),
            numberOfLines: 2,
            textOverflow: "ellipsis",
          }}
        >
          {props.entry.displayName}
        </Text>
        <Button
          testID="flyout-star-btn"
          disabled={props.disabled}
          accessibilityLabel={
            props.state === "favorite"
              ? tr("newChat.modelSelector.unified.removeFavorite")
              : tr("newChat.modelSelector.unified.addFavorite")
          }
          tooltip={beatriceTooltip(
            props.state === "favorite"
              ? tr("newChat.modelSelector.unified.removeFavorite")
              : tr("newChat.modelSelector.unified.addFavorite"),
            undefined,
            "top",
          )}
          onPress={() => {
            if (props.disabled) return;
            if (props.state === "favorite") props.onRemoveFavorite();
            else props.onAddFavorite();
          }}
          style={{
            marginTop: 1,
            width: SPACE["5"],
            height: SPACE["5"],
            borderRadius: RADIUS.md,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            opacity: props.disabled ? 0.5 : 1,
            backgroundColor: "transparent",
          }}
        >
          <Icon
            name="star"
            size={14}
            color={
              starred()
                ? themeColor("favorite-star", tokens().warning)
                : themeColor("text-tertiary", tokens().textTertiary)
            }
            filled={starred()}
          />
        </Button>
      </View>

      {/* Subheader: source · context window */}
      <View
        style={{
          borderBottomWidth: 1,
          borderBottomColor: dropdownBorder(),
          paddingTop: 3,
          paddingBottom: SPACE["2.5"],
        }}
      >
        <Text
          testID="flyout-source-meta"
          style={{
            fontSize: FONT.xs,
            color: themeColor("text-tertiary", tokens().textTertiary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {contextWindow() > 0
            ? `${props.sourceLabel} · ${trVars("newChat.modelSelector.meta.context", {
                value: formatContextWindow(contextWindow()),
              })}`
            : props.sourceLabel}
        </Text>
      </View>

      {/* Controls: EffortSlider + 28x28 circular Fast toggle */}
      <If when={showSlider() || props.config.fastCapable}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: SPACE["2"],
            paddingTop: SPACE["3.5"],
          }}
        >
          <If when={showSlider() && Boolean(props.config.effort) && Boolean(props.onEffortChange)}>
            <EffortSlider
              testID="flyout-effort-slider"
              stops={props.config.efforts}
              value={props.config.effort}
              recommended={props.config.capability?.defaultEffort ?? null}
              labelOf={(eff) => props.effortLabelOf(props.config.agent, eff)}
              onChange={(eff) => props.onEffortChange?.(eff)}
              disabled={props.disabled}
            />
          </If>
          <If when={props.config.fastCapable}>
            <Button
              testID="flyout-fast-toggle"
              disabled={props.disabled}
              accessibilityLabel={tr("newChat.modelSelector.unified.fastTip")}
              tooltip={beatriceTooltip(tr("newChat.modelSelector.unified.fastTip"), undefined, "top")}
              onPress={() => {
                if (props.disabled) return;
                props.onFastChange(!props.config.fast);
              }}
              hoverStyle={
                props.config.fast
                  ? undefined
                  : { backgroundColor: themeColor("model-item-hover", tokens().surfaceHover) }
              }
              style={{
                marginBottom: SPACE["0.5"],
                width: SPACE["7"],
                height: SPACE["7"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: props.config.fast ? "transparent" : dropdownBorder(),
                backgroundColor: props.config.fast
                  ? withHexAlpha(fastAccent(), 0.16)
                  : "transparent",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                opacity: props.disabled ? 0.5 : 1,
              }}
            >
              <Icon
                name="zap"
                size={14}
                color={
                  props.config.fast
                    ? fastAccent()
                    : themeColor("text-tertiary", tokens().textTertiary)
                }
                filled
              />
            </Button>
          </If>
        </View>
      </If>

      {/* Candidate engine capsules */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 3,
          paddingTop: SPACE["1.5"],
        }}
      >
        <Each of={candidates()} key={(eng) => eng}>
          {(engine) => {
            const label = () => (engine() === "codex" ? "Codex" : "Claude Code");
            const active = () => props.config.engine === engine();
            const isRec = () => engine() === recommendedEngine();
            const clickable = () => multiEngine() && !props.disabled;
            return (
              <Button
                testID={`flyout-engine-${engine()}`}
                disabled={!clickable()}
                accessibilityLabel={label()}
                tooltip={
                  isRec() && multiEngine()
                    ? beatriceTooltip(tr("newChat.modelSelector.unified.recommended"), undefined, "top")
                    : undefined
                }
                onPress={() => {
                  if (!clickable()) return;
                  props.onEngineChange(engine());
                }}
                hoverStyle={
                  !active() && clickable()
                    ? { backgroundColor: themeColor("model-item-hover", tokens().surfaceHover) }
                    : undefined
                }
                style={{
                  height: 26,
                  paddingHorizontal: 11,
                  borderRadius: RADIUS.full,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  flexShrink: 0,
                  backgroundColor: active()
                    ? themeColor("surface-chip", tokens().surfaceChip)
                    : "transparent",
                  borderWidth: active() ? 1 : 0,
                  borderColor: active() ? dropdownBorder() : "transparent",
                  boxShadow: active() ? themeShadow("chipRaised") : undefined,
                  opacity: props.disabled ? 0.5 : 1,
                }}
              >
                <AgentBrandMark
                  engine={engine()}
                  size={12}
                  color={
                    active()
                      ? themeColor("model-item-text", tokens().textPrimary)
                      : themeColor("text-tertiary", tokens().textTertiary)
                  }
                />
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                    color: active()
                      ? themeColor("model-item-text", tokens().textPrimary)
                      : themeColor("text-tertiary", tokens().textTertiary),
                    maxWidth: 92,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {label()}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>

      {/* Compact 2-line pricing section */}
      <If when={Boolean(props.price)}>
        <View
          style={{
            marginTop: SPACE["2.5"],
            borderTopWidth: 1,
            borderTopColor: dropdownBorder(),
            paddingTop: 9,
            gap: 2,
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: SPACE["1"] }}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("newChat.modelSelector.pricing.title")}
            </Text>
            <If when={props.price?.kind === "free"}>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: lowColor() }}>
                {`· ${tr("newChat.modelSelector.pricing.free")}`}
              </Text>
            </If>
            <If when={props.price?.kind === "priced" && discount() !== undefined}>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: lowColor() }}>
                {`· ${trVars(
                  "newChat.modelSelector.pricing.discountedVsStandard",
                  modelPriceDiscountLabelValues(discount() ?? 0),
                )}`}
              </Text>
            </If>
          </View>
          <If when={props.price?.kind === "priced"}>
            <View
              tooltip={priceDetailTitle() ? beatriceTooltip(priceDetailTitle()!, undefined, "top") : undefined}
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: SPACE["1.5"] }}
            >
              <Each of={priceRows()} key={(r) => r.kind}>
                {(row, idx) => (
                  <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
                    <If when={idx() > 0}>
                      <Text
                        style={{
                          fontSize: FONT.xs,
                          color: themeColor("text-tertiary", tokens().textTertiary),
                        }}
                      >
                        ·
                      </Text>
                    </If>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {tr(`newChat.modelSelector.pricing.${row().kind}`)}
                    </Text>
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("model-item-text", tokens().textPrimary),
                      }}
                    >
                      {row().value}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
          <If when={Boolean(priceFootnote())}>
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {priceFootnote() ?? ""}
            </Text>
          </If>
        </View>
      </If>

      {/* Constant-height 3-state footer */}
      <View
        testID="flyout-state-footer"
        style={{
          marginTop: SPACE["2"],
          minHeight: 22,
          borderTopWidth: 1,
          borderTopColor: dropdownBorder(),
          paddingTop: SPACE["2"],
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
        }}
      >
        <Text
          testID="flyout-state-label"
          style={{
            fontSize: FONT["11"],
            color:
              props.state === "recommended"
                ? themeColor("text-tertiary", tokens().textTertiary)
                : themeColor("text-secondary", tokens().textSecondary),
          }}
        >
          {props.state === "favorite"
            ? tr("newChat.modelSelector.unified.favoriteConfig")
            : props.state === "customized"
              ? tr("newChat.modelSelector.unified.customized")
              : tr("newChat.modelSelector.unified.recommendedConfig")}
        </Text>
        <If when={props.state === "favorite"}>
          <Button
            testID="flyout-remove-favorite-btn"
            disabled={props.disabled}
            onPress={() => {
              if (!props.disabled) props.onRemoveFavorite();
            }}
            style={{ backgroundColor: "transparent", opacity: props.disabled ? 0.5 : 1 }}
          >
            <Text
              style={{
                fontSize: FONT["11"],
                color: themeColor("text-secondary", tokens().textSecondary),
                textDecorationLine: "underline",
              }}
            >
              {tr("newChat.modelSelector.unified.removeFavorite")}
            </Text>
          </Button>
        </If>
        <If when={props.state === "customized"}>
          <Button
            testID="flyout-reset-btn"
            disabled={props.disabled}
            onPress={() => {
              if (!props.disabled) props.onResetToRecommended();
            }}
            style={{ backgroundColor: "transparent", opacity: props.disabled ? 0.5 : 1 }}
          >
            <Text
              style={{
                fontSize: FONT["11"],
                color: themeColor("text-secondary", tokens().textSecondary),
                textDecorationLine: "underline",
              }}
            >
              {tr("newChat.modelSelector.unified.reset")}
            </Text>
          </Button>
        </If>
      </View>
    </View>
  );
}
