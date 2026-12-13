/**
 * UnifiedModelRow — Two-line model option row inside UnifiedModelPanel.
 *
 * Ported 1:1 from upstream `components/new-chat/UnifiedModelRow.tsx`:
 *   - Line 1: 18x18 mark box + 14px medium model name + subscription/free/price-tier(& discount) badge
 *             + star button + sliders customize button + ml-auto triple (engine mark · effort · ⚡).
 *   - Line 2: 26px left-indented (`18 + 8`) 12px `text-secondary` single-line truncated description.
 *   - Chosen row keeps whole-row `sidebar-item-hover` fill with NO checkmark (upstream Chris 2026-08-13/10-04).
 */
import { signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { withHexAlpha } from "../../theme/elevation";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { AgentBrandMark, ModelIconMark } from "./ModelBrandMarks";
import {
  anchorKey,
  litWholeMarks,
  priceTierColorToken,
  type Effort,
  type ProviderCatalogView,
  type UnifiedAnchor,
  type UnifiedModelEntry,
  type UnifiedRowConfig,
  type UnifiedRowPriceDisplay,
} from "./unifiedModelSelectionModel";

function PriceTierMarks(props: {
  priceDisplay: UnifiedRowPriceDisplay;
  symbol: string;
  tier: 1 | 2 | 3;
}) {
  const tokens = () => activeTheme().tokens;
  const hasDiscount = () =>
    props.priceDisplay.paidPct !== undefined && props.priceDisplay.discountPct !== undefined;
  const litCount = () =>
    hasDiscount() ? litWholeMarks(props.priceDisplay.paidPct!, props.tier) : props.tier;
  const colorTier = () => Math.min(3, Math.max(1, Math.round(litCount()))) as 1 | 2 | 3;
  const litColor = () => themeColor(priceTierColorToken(colorTier()), tokens().textSecondary);
  const lowColor = () => themeColor("effort-tier-low", tokens().success);
  const litMarks = () => props.symbol.repeat(litCount());
  const dimMarks = () => props.symbol.repeat(Math.max(0, props.tier - litCount()));

  return (
    <View
      tooltip={props.priceDisplay.title ? beatriceTooltip(props.priceDisplay.title, undefined, "top") : undefined}
      style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text
          style={{
            fontSize: FONT["11"],
            fontWeight: WEIGHT.semibold,
            color: litColor(),
            lineHeight: FONT["11"],
          }}
        >
          {litMarks()}
        </Text>
        <If when={dimMarks().length > 0}>
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: WEIGHT.semibold,
              color: themeColor("text-disabled", tokens().textTertiary),
              lineHeight: FONT["11"],
            }}
          >
            {dimMarks()}
          </Text>
        </If>
      </View>
      <If when={hasDiscount()}>
        <View
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: 1,
            borderRadius: RADIUS.full,
            backgroundColor: withHexAlpha(lowColor(), 0.14),
            flexShrink: 0,
          }}
        >
          <Text
            style={{
              fontSize: FONT["10"],
              fontWeight: WEIGHT.medium,
              color: lowColor(),
              lineHeight: 14,
            }}
          >
            {`↓${props.priceDisplay.discountPct}%`}
          </Text>
        </View>
      </If>
    </View>
  );
}

export interface UnifiedModelRowProps {
  entry: UnifiedModelEntry;
  anchor: UnifiedAnchor;
  config: UnifiedRowConfig;
  selected: boolean;
  active: boolean;
  isFavoriteRow: boolean;
  justFavorited: boolean;
  interactionDisabled: boolean;
  effortLabelOf: (agent: AgentEngine, effort: Effort) => string;
  providers: readonly ProviderCatalogView[];
  onReveal: (anchor: UnifiedAnchor, toggle?: boolean) => void;
  onSelect: () => void;
  onStar: () => void;
  priceDisplay?: UnifiedRowPriceDisplay | null;
  subscriptionLabel?: string;
  configurationEnabled?: boolean;
}

export function UnifiedModelRow(props: UnifiedModelRowProps) {
  const hovered = signal(false);
  const tokens = () => activeTheme().tokens;
  const configurationEnabled = () => props.configurationEnabled !== false;
  const provider = () => props.providers.find((p) => p.id === props.entry.providerId);
  const keySlug = () => anchorKey(props.anchor);
  const engineLabel = () => (props.config.engine === "codex" ? "Codex" : "Claude Code");

  const tripleTitle = () => {
    const parts = [engineLabel()];
    if (configurationEnabled() && props.config.effort) {
      parts.push(props.effortLabelOf(props.config.agent, props.config.effort));
    }
    if (configurationEnabled() && props.config.fast) {
      parts.push(tr("newChat.modelSelector.meta.fastBadge"));
    }
    return parts.join(" · ");
  };

  const rowBg = () => {
    if (hovered() && !props.interactionDisabled) {
      return themeColor("model-item-hover", tokens().surfaceHover);
    }
    if (props.active) {
      return themeColor("model-item-hover", tokens().surfaceHover);
    }
    if (props.selected) {
      return themeColor("sidebar-item-hover", tokens().surfaceHover);
    }
    return "transparent";
  };

  const showStarAction = () =>
    props.isFavoriteRow || props.justFavorited || hovered();
  const showCustomizeAction = () =>
    configurationEnabled() && (props.active || hovered());
  const starFilled = () => props.isFavoriteRow || props.justFavorited;
  const starColor = () =>
    starFilled()
      ? themeColor("favorite-star", tokens().warning)
      : themeColor("text-tertiary", tokens().textTertiary);
  const lowColor = () => themeColor("effort-tier-low", tokens().success);

  return (
    <View
      testID={`unified-row-${keySlug()}`}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onContextMenu={() => {
        if (!props.interactionDisabled && configurationEnabled()) {
          props.onReveal(props.anchor, false);
        }
      }}
      onKeyDown={(e) => {
        if (props.interactionDisabled) return;
        if (e.key === "ArrowLeft" && configurationEnabled()) {
          props.onReveal(props.anchor, false);
        }
      }}
      style={{
        width: "100%",
        borderRadius: RADIUS.lg,
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
        backgroundColor: rowBg(),
        opacity: props.interactionDisabled ? 0.5 : 1,
        marginTop: SPACE["0.5"],
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          minWidth: 0,
        }}
      >
        {/* Main selectable zone: icon + name + badges (pressing selects row). */}
        <Button
          testID={`unified-row-select-${keySlug()}`}
          disabled={props.interactionDisabled}
          role="option"
          accessibilityLabel={props.entry.displayName}
          onPress={() => {
            if (props.interactionDisabled) return;
            props.onSelect();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
            flexShrink: 1,
            minWidth: 0,
            backgroundColor: "transparent",
          }}
        >
          <View
            style={{
              width: 18,
              height: 18,
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ModelIconMark
              icon={props.entry.icon}
              providerId={props.entry.providerId}
              name={provider()?.name}
              logoKind={provider()?.logoKind}
              color={themeColor("text-secondary", tokens().textSecondary)}
              dense
            />
          </View>
          <Text
            style={{
              fontSize: FONT.sm,
              fontWeight: WEIGHT.medium,
              lineHeight: LINE_HEIGHT.sm,
              color: themeColor("model-item-text", tokens().textPrimary),
              flexShrink: 1,
              minWidth: 0,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.entry.displayName}
          </Text>
          <If when={Boolean(props.subscriptionLabel)}>
            <View
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: 1,
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                flexShrink: 0,
              }}
            >
              <Text
                style={{
                  fontSize: FONT["10"],
                  fontWeight: WEIGHT.normal,
                  color: themeColor("text-secondary", tokens().textSecondary),
                  lineHeight: 14,
                }}
              >
                {props.subscriptionLabel}
              </Text>
            </View>
          </If>
          <If when={props.priceDisplay?.kind === "free"}>
            <View
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: 1,
                borderRadius: RADIUS.full,
                backgroundColor: withHexAlpha(lowColor(), 0.14),
                flexShrink: 0,
              }}
            >
              <Text
                style={{
                  fontSize: FONT["10"],
                  fontWeight: WEIGHT.medium,
                  color: lowColor(),
                  lineHeight: 14,
                }}
              >
                {tr("newChat.modelSelector.pricing.free")}
              </Text>
            </View>
          </If>
          <If when={props.priceDisplay?.kind === "tier" && props.priceDisplay?.tier !== undefined}>
            <PriceTierMarks
              priceDisplay={props.priceDisplay!}
              symbol={props.priceDisplay?.symbol ?? "$"}
              tier={props.priceDisplay!.tier!}
            />
          </If>
        </Button>

        {/* Star & Customize micro buttons (hidden at rest, matching upstream opacity-0 group-hover/row:opacity-100) */}
        <Button
          testID={`unified-row-star-${keySlug()}`}
          disabled={props.interactionDisabled}
          accessibilityLabel={
            props.isFavoriteRow
              ? tr("newChat.modelSelector.unified.removeFavorite")
              : tr("newChat.modelSelector.unified.addFavorite")
          }
          tooltip={beatriceTooltip(
            props.isFavoriteRow
              ? tr("newChat.modelSelector.unified.removeFavorite")
              : tr("newChat.modelSelector.unified.addFavorite"),
            undefined,
            "top",
          )}
          onPress={() => {
            if (props.interactionDisabled) return;
            props.onStar();
          }}
          style={{
            width: SPACE["5"],
            height: SPACE["5"],
            borderRadius: RADIUS.md,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            opacity: showStarAction() ? 1 : 0,
            backgroundColor: "transparent",
          }}
        >
          <Icon name="star" size={14} color={starColor()} filled={starFilled()} />
        </Button>

        <If when={configurationEnabled()}>
          <Button
            testID={`unified-row-customize-${keySlug()}`}
            disabled={props.interactionDisabled}
            accessibilityLabel={tr("newChat.modelSelector.unified.customize")}
            tooltip={beatriceTooltip(tr("newChat.modelSelector.unified.customize"), undefined, "top")}
            onPress={() => {
              if (props.interactionDisabled) return;
              props.onReveal(props.anchor, true);
            }}
            hoverStyle={{
              backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            }}
            style={{
              width: SPACE["5"],
              height: SPACE["5"],
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              opacity: showCustomizeAction() ? 1 : 0,
              backgroundColor: props.active
                ? themeColor("surface-chip", tokens().surfaceChip)
                : "transparent",
            }}
          >
            <Icon
              name="sliders-horizontal"
              size={14}
              color={
                props.active
                  ? themeColor("text-secondary", tokens().textSecondary)
                  : themeColor("text-tertiary", tokens().textTertiary)
              }
            />
          </Button>
        </If>

        {/* Flex-1 middle hit-target bridge so clicking anywhere across the row selects it */}
        <Button
          disabled={props.interactionDisabled}
          accessibilityLabel={props.entry.displayName}
          onPress={() => {
            if (props.interactionDisabled) return;
            props.onSelect();
          }}
          style={{
            flex: 1,
            alignSelf: "stretch",
            minWidth: SPACE["1"],
            backgroundColor: "transparent",
          }}
        >
          <View />
        </Button>

        {/* Always-present right-aligned triple: engine mark + effort + Zap */}
        <Button
          disabled={props.interactionDisabled}
          tooltip={beatriceTooltip(tripleTitle(), undefined, "top")}
          onPress={() => {
            if (props.interactionDisabled) return;
            props.onSelect();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
            maxWidth: 118,
            flexShrink: 0,
            backgroundColor: "transparent",
          }}
        >
          <AgentBrandMark
            engine={props.config.engine}
            size={12}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
          <If when={configurationEnabled() && Boolean(props.config.effort)}>
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.normal,
                color: themeColor("text-tertiary", tokens().textTertiary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {props.config.effort ? props.effortLabelOf(props.config.agent, props.config.effort) : ""}
            </Text>
          </If>
          <If when={configurationEnabled() && props.config.fast}>
            <Icon
              name="zap"
              size={11}
              color={themeColor("text-tertiary", tokens().textTertiary)}
              filled
            />
          </If>
        </Button>
      </View>

      <If when={Boolean(props.entry.description)}>
        <Button
          disabled={props.interactionDisabled}
          onPress={() => {
            if (props.interactionDisabled) return;
            props.onSelect();
          }}
          style={{
            width: "100%",
            alignItems: "flex-start",
            paddingLeft: 26,
            paddingTop: 1,
            backgroundColor: "transparent",
          }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.normal,
              lineHeight: 17,
              color: themeColor("text-secondary", tokens().textSecondary),
              maxWidth: 270,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.entry.description}
          </Text>
        </Button>
      </If>
    </View>
  );
}
