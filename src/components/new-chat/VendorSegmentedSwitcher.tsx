/**
 * VendorSegmentedSwitcher — Fixed-width 2-segment Agent engine switcher (`Claude Code | Codex`).
 *
 * Ported 1:1 from upstream `components/new-chat/VendorSegmentedSwitcher.tsx`:
 *   - Supports `visualVariant: "default" | "create-agent" | "dropdown"` (`dropdown` uses high-contrast
 *     inverted `accent-cta-bg` + `accent-pure-cta-fg` for active segment inside popovers).
 *   - Dimensions: pill (`RADIUS.full`), `h-9` (36px) / dense `h-[30px]` (30px), `p-[3px]`, `gap-0.5` (2px),
 *     icon `14px` (dense `13px`), font `14px` (dense `12px`), active `WEIGHT.medium`, inactive `WEIGHT.normal`.
 *   - AWB Red Line: strictly Claude Code (`cc`) and Codex (`codex`) — zero Pi option.
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";
import { AgentBrandMark } from "./ModelBrandMarks";
import type { UnifiedEngine } from "./unifiedModelSelectionModel";

export interface VendorOption {
  vendor: UnifiedEngine;
  label: string;
}

export const VENDOR_OPTIONS: readonly VendorOption[] = [
  { vendor: "cc", label: "Claude Code" },
  { vendor: "codex", label: "Codex" },
];

export interface VendorSegmentedSwitcherProps {
  value: UnifiedEngine;
  onChange: (next: UnifiedEngine) => void;
  disabled?: boolean;
  width?: number;
  dense?: boolean;
  iconOnly?: boolean;
  visualVariant?: "default" | "create-agent" | "dropdown";
  reselectEmitsChange?: boolean;
  ariaLabel?: string;
  hiddenVendors?: readonly UnifiedEngine[];
  testID?: string;
}

export function VendorSegmentedSwitcher(props: VendorSegmentedSwitcherProps) {
  const tokens = () => activeTheme().tokens;
  const isDark = () => activeTheme().type === "dark";
  const isCreateAgent = () => props.visualVariant === "create-agent";
  const isDropdown = () => props.visualVariant === "dropdown";
  const dense = () => Boolean(props.dense);
  const iconOnly = () => Boolean(props.iconOnly);
  const height = () => (isCreateAgent() || dense() ? 30 : SPACE["9"]);

  const visibleOptions = () => {
    const hidden = props.hiddenVendors;
    if (!hidden || hidden.length === 0) return VENDOR_OPTIONS;
    return VENDOR_OPTIONS.filter((opt) => opt.vendor === props.value || !hidden.includes(opt.vendor));
  };

  return (
    <View
      testID={props.testID}
      role="tablist"
      accessibilityLabel={props.ariaLabel ?? "Vendor switcher"}
      style={{
        width: props.width ?? 300,
        height: height(),
        borderRadius: RADIUS.full,
        flexDirection: "row",
        alignItems: "center",
        padding: isCreateAgent() ? 0 : 3,
        gap: isCreateAgent() ? 0 : SPACE["0.5"],
        borderWidth: isCreateAgent() || isDark() ? 1 : 0,
        borderColor: isCreateAgent()
          ? themeColor("create-agent-control-border", tokens().borderDefault)
          : themeColor("cmd-palette-border", tokens().borderDefault),
        backgroundColor: isCreateAgent()
          ? themeColor("create-agent-segment-track-bg", tokens().surfaceChip)
          : themeColor("chat-input-bg", tokens().chatInputBg),
        opacity: props.disabled ? 0.6 : 1,
      }}
    >
      <Each of={visibleOptions()} key={(o) => o.vendor}>
        {(opt) => {
          const isActive = () => props.value === opt().vendor;
          const activeBg = () =>
            isCreateAgent()
              ? themeColor("create-agent-control-bg", tokens().surfaceCard)
              : isDropdown()
                ? themeColor("accent-cta-bg", tokens().accentBg)
                : themeColor("chat-input-chip-bg", tokens().surfaceCard);
          const activeText = () =>
            isCreateAgent()
              ? themeColor("create-agent-control-text", tokens().textPrimary)
              : isDropdown()
                ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                : themeColor("chat-input-chip-text", tokens().textPrimary);
          const inactiveText = () =>
            isCreateAgent()
              ? themeColor("create-agent-segment-inactive-text", tokens().textSecondary)
              : themeColor("cmd-palette-item-meta", tokens().textSecondary);
          const activeBorderWidth = () =>
            isActive() && (isCreateAgent() || (!isDropdown() && !isDark())) ? 1 : 0;
          const activeBorderColor = () =>
            isCreateAgent()
              ? themeColor("create-agent-control-border", tokens().borderDefault)
              : themeColor("cmd-palette-border", tokens().borderDefault);

          return (
            <Button
              testID={props.testID ? `${props.testID}-${opt().vendor}` : `vendor-tab-${opt().vendor}`}
              disabled={props.disabled}
              role="tab"
              accessibilityLabel={opt().label}
              tooltip={iconOnly() ? beatriceTooltip(opt().label, undefined, "top") : undefined}
              onPress={() => {
                if (props.disabled) return;
                if (isActive() && !props.reselectEmitsChange) return;
                props.onChange(opt().vendor);
              }}
              style={{
                flex: 1,
                height: "100%",
                borderRadius: RADIUS.full,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: iconOnly() ? 0 : SPACE["1.5"],
                paddingHorizontal: iconOnly() ? SPACE["1"] : SPACE["2.5"],
                backgroundColor: isActive() ? activeBg() : "transparent",
                borderWidth: activeBorderWidth(),
                borderColor: activeBorderColor(),
              }}
            >
              <AgentBrandMark
                engine={opt().vendor}
                size={dense() ? 13 : 14}
                color={isActive() ? activeText() : inactiveText()}
              />
              <If when={!iconOnly()}>
                <Text
                  style={{
                    fontSize: dense() ? FONT.xs : FONT.sm,
                    fontWeight: isActive() ? WEIGHT.medium : WEIGHT.normal,
                    color: isActive() ? activeText() : inactiveText(),
                    numberOfLines: 1,
                  }}
                >
                  {opt().label}
                </Text>
              </If>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}
