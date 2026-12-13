/**
 * StandardModelDropdown — Non-unified 320px model dropdown panel with optional
 * two-step VendorSegmentedSwitcher, search input, EffortSlider footer, and connect link.
 *
 * Extracted from ModelSelector.tsx to keep every component file cleanly under 1000 lines.
 */
import { Scroll, Text, View, type JSX } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, ServerModelInfo } from "../../transport/types";
import { Icon } from "../Icon";
import { EffortSlider } from "./EffortSlider";
import { ModelIconMark } from "./ModelBrandMarks";
import {
  AWB_PROVIDER_ID,
  type Effort,
  type UnifiedEngine,
} from "./unifiedModelSelectionModel";
import { VendorSegmentedSwitcher } from "./VendorSegmentedSwitcher";

export interface StandardModelDropdownProps {
  reconnectBanner: JSX.Element | null;
  agentSwitch?: {
    currentVendor: UnifiedEngine;
    confirmBrowseSwitch?: (next: UnifiedEngine) => boolean | Promise<boolean>;
    onSwitch: (args: {
      targetAgent: AgentEngine;
      modelId: string;
    }) => void | boolean | Promise<void | boolean>;
  };
  browseVendor: UnifiedEngine;
  onBrowseVendorChange: (next: UnifiedEngine) => void;
  onConfirmLockChange: (locked: boolean) => void;
  browsingOther: boolean;
  browseAgent: AgentEngine;
  query: string;
  onQueryChange: (val: string) => void;
  models: readonly ServerModelInfo[];
  selectedModelId: string;
  maxListHeight?: number;
  disabled: boolean;
  showEffortFooter: boolean;
  activeEfforts: readonly Effort[];
  effectiveEffort: Effort | null;
  recommendedEffort: Effort | null;
  effortLabelOf: (val: Effort) => string;
  onSelectModel: (modelId: string) => void | boolean | Promise<void | boolean>;
  onEffortChange: (effort: Effort) => void | boolean | Promise<void | boolean>;
  onNavigateToProviders?: () => void;
  onClose: () => void;
}

export function StandardModelDropdown(props: StandardModelDropdownProps) {
  const tokens = () => activeTheme().tokens;
  const dropdownBorder = () => themeColor("model-dropdown-border", tokens().borderDefault);

  return (
    <View
      testID="standard-model-panel"
      style={{
        width: 320,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: dropdownBorder(),
        backgroundColor: themeColor("model-dropdown-bg", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        padding: SPACE["2"],
        gap: SPACE["1.5"],
        flexDirection: "column",
      }}
    >
      {props.reconnectBanner}
      <If when={Boolean(props.agentSwitch)}>
        <View style={{ gap: SPACE["1.5"], alignItems: "center" }}>
          <VendorSegmentedSwitcher
            testID="model-selector-vendor-switcher"
            value={props.browseVendor}
            dense
            width={304}
            visualVariant="dropdown"
            disabled={props.disabled}
            onChange={(next) => {
              const confirmFn = props.agentSwitch?.confirmBrowseSwitch;
              if (!confirmFn) {
                props.onBrowseVendorChange(next);
                return;
              }
              props.onConfirmLockChange(true);
              void Promise.resolve(confirmFn(next))
                .then((ok) => {
                  if (ok) props.onBrowseVendorChange(next);
                })
                .finally(() => {
                  props.onConfirmLockChange(false);
                });
            }}
          />
          <If when={props.browsingOther}>
            <Text
              style={{
                width: "100%",
                paddingHorizontal: SPACE["2"],
                fontSize: FONT.xs,
                color: themeColor("text-tertiary", tokens().textTertiary),
              }}
            >
              {trVars("newChat.modelSelector.agentSwitch.hint", {
                agent: props.browseVendor === "codex" ? "Codex" : "Claude Code",
              })}
            </Text>
          </If>
          <View style={{ width: "100%", height: 1, backgroundColor: dropdownBorder() }} />
        </View>
      </If>

      {/* Search bar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          paddingHorizontal: SPACE["2.5"],
          paddingVertical: SPACE["1.5"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: dropdownBorder(),
          backgroundColor: themeColor("chat-input-bg", tokens().surfaceCard),
        }}
      >
        <Icon name="search" size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
        <Input
          testID="model-selector-search"
          value={props.query}
          disabled={props.disabled}
          placeholder={tr("newChat.modelSelector.search.placeholderAll")}
          onChange={({ value }) => props.onQueryChange(value)}
          style={{
            flex: 1,
            minWidth: 0,
            backgroundColor: "transparent",
            borderWidth: 0,
            fontSize: FONT["13"],
            color: themeColor("model-item-text", tokens().textPrimary),
            placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
          }}
        />
      </View>

      <Scroll
        style={{ maxHeight: props.maxListHeight ?? 300 }}
        contentStyle={{ gap: SPACE["0.5"], flexDirection: "column" }}
      >
        <If
          when={props.models.length > 0}
          else={
            <View style={{ paddingHorizontal: SPACE["3"], paddingVertical: SPACE["6"], alignItems: "center" }}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("newChat.modelSelector.search.noResults")}
              </Text>
            </View>
          }
        >
          <Each of={props.models} key={(m) => `${m.engine}:${m.id}`}>
            {(m) => {
              const isSelected = () => !props.browsingOther && m().id === props.selectedModelId;
              return (
                <Button
                  testID={`standard-model-row-${m().id}`}
                  disabled={props.disabled}
                  onPress={() => {
                    if (props.browsingOther && props.agentSwitch) {
                      void Promise.resolve(
                        props.agentSwitch.onSwitch({
                          targetAgent: props.browseAgent,
                          modelId: m().id,
                        }),
                      ).then((ok) => {
                        if (ok !== false) props.onClose();
                      });
                      return;
                    }
                    void Promise.resolve(props.onSelectModel(m().id)).then((ok) => {
                      if (ok !== false) props.onClose();
                    });
                  }}
                  hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover) }}
                  style={{
                    width: "100%",
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["2"],
                    borderRadius: RADIUS.lg,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2"],
                    backgroundColor: isSelected()
                      ? themeColor("sidebar-item-hover", tokens().surfaceHover)
                      : "transparent",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flex: 1, minWidth: 0 }}>
                    <ModelIconMark
                      icon={m().icon}
                      providerId={m().providerId ?? AWB_PROVIDER_ID}
                      color={themeColor("text-secondary", tokens().textSecondary)}
                      dense
                    />
                    <Text
                      style={{
                        fontSize: FONT.sm,
                        fontWeight: isSelected() ? WEIGHT.medium : WEIGHT.normal,
                        color: themeColor("model-item-text", tokens().textPrimary),
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {m().label}
                    </Text>
                  </View>
                  <If when={isSelected()}>
                    <Icon name="check" size={15} color={themeColor("model-item-check", tokens().accentBg)} />
                  </If>
                </Button>
              );
            }}
          </Each>
        </If>
      </Scroll>

      <If when={props.showEffortFooter}>
        <View
          testID="model-effort-footer"
          style={{
            borderTopWidth: 1,
            borderTopColor: dropdownBorder(),
            paddingHorizontal: SPACE["2"],
            paddingTop: SPACE["2"],
          }}
        >
          <EffortSlider
            stops={props.activeEfforts}
            value={props.effectiveEffort}
            recommended={props.recommendedEffort}
            labelOf={(val) => props.effortLabelOf(val)}
            disabled={props.disabled}
            onChange={(val) => {
              void props.onEffortChange(val);
            }}
          />
        </View>
      </If>

      <If when={Boolean(props.onNavigateToProviders)}>
        <View style={{ borderTopWidth: 1, borderTopColor: dropdownBorder(), paddingTop: SPACE["1"] }}>
          <Button
            testID="model-selector-connect-btn"
            disabled={props.disabled}
            onPress={() => {
              props.onClose();
              props.onNavigateToProviders?.();
            }}
            hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover) }}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1.5"],
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2"],
              borderRadius: RADIUS.lg,
              backgroundColor: "transparent",
            }}
          >
            <Icon name="plus" size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("newChat.modelSelector.source.connect")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}
