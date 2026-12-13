/**
 * AgentSelect — Engine (harness) selector pill & popover for New Chat / Settings.
 *
 * Ported from upstream `components/new-chat/AgentSelect.tsx` + `agentOptions.ts`:
 *   - Strictly `cc` ("Claude") | `codex` ("Codex"); Pi engine excluded per AWB hide list.
 *   - `toolbar` trigger: hug-content pill `h-[30px]` (`px-2.5`, or `iconOnly` `w-[34px] px-0`),
 *     bordered (`border-default` + `composer-pill-bg` or `create-agent-control-*`),
 *     `13px` brand mark + `12px medium` name + `8px` chevron.
 *   - `field` trigger: full-width `h-9` (`dense`) / `h-10`, `px-3`, `settings-input-bg`, `13px` name.
 *   - `196px` popover (`p-2`, `RADIUS.xl`, `model-dropdown-*`, `menu` shadow): `"Engine"` header +
 *     single-line option rows (`px-3 py-2`, `gap-2.5`, `14px` mark + name + `15px` `Check`).
 *   - `disabled` immediately closes any open popover; `hiddenVendors` never hides current `value`.
 */
import { effect, signal, Text, View } from "nsh";
import { Button, Popover } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { agentOptionOf, visibleAgentOptions } from "./composerControlsModel";
import { AgentBrandMark } from "./ModelBrandMarks";
import type { UnifiedEngine } from "./unifiedModelSelectionModel";

export interface AgentSelectProps {
  value: UnifiedEngine;
  onChange: (next: UnifiedEngine) => void;
  disabled?: boolean;
  maxLabelWidth?: number;
  iconOnly?: boolean;
  visualVariant?: "default" | "create-agent";
  hiddenVendors?: readonly UnifiedEngine[];
  side?: "top" | "bottom";
  ariaContext?: string;
  reselectEmitsChange?: boolean;
  triggerVariant?: "toolbar" | "field";
  dense?: boolean;
  testID?: string;
}

export function AgentSelect(props: AgentSelectProps) {
  const open = signal(false);
  const tokens = () => activeTheme().tokens;

  const isCreateAgent = () => props.visualVariant === "create-agent";
  const isField = () => props.triggerVariant === "field";
  const isIconOnly = () => Boolean(props.iconOnly) && !isField();
  const disabled = () => Boolean(props.disabled);
  const current = () => agentOptionOf(props.value);
  const options = () => visibleAgentOptions(props.value, props.hiddenVendors);

  // Upstream AgentSelect.tsx:156: collapse open state when disabled turns true so re-enabling
  // never pops the menu back open unexpectedly.
  effect(() => {
    if (disabled()) open.set(false);
  });

  const ariaLabel = () => {
    const base = trVars("newChat.agentSelect.trigger.aria", { agent: current().label });
    return props.ariaContext ? `${props.ariaContext} · ${base}` : base;
  };

  function handleSelect(next: UnifiedEngine): void {
    open.set(false);
    if (next !== props.value || props.reselectEmitsChange) {
      props.onChange(next);
    }
  }

  const triggerBg = () => {
    if (isCreateAgent()) return themeColor("create-agent-control-bg", tokens().surfaceCard);
    if (isField()) return themeColor("settings-input-bg", tokens().surfaceCard);
    return themeColor("composer-pill-bg", tokens().surfaceCard);
  };
  const triggerBorder = () =>
    isCreateAgent()
      ? themeColor("create-agent-control-border", tokens().borderDefault)
      : themeColor("border-default", tokens().borderDefault);
  const triggerText = () =>
    isCreateAgent()
      ? themeColor("create-agent-control-text", tokens().textPrimary)
      : themeColor("text-primary", tokens().textPrimary);
  const triggerHoverBg = () =>
    isCreateAgent()
      ? themeColor("create-agent-control-bg-hover", tokens().surfaceHover)
      : themeColor("model-trigger-hover", tokens().surfaceHover);
  const triggerPressedBg = () =>
    isCreateAgent()
      ? themeColor("create-agent-control-bg-pressed", tokens().surfaceHover)
      : themeColor("surface-hover", tokens().surfaceHover);
  const chevronColor = () =>
    isCreateAgent()
      ? themeColor("create-agent-control-icon", tokens().textSecondary)
      : themeColor("composer-pill-icon", tokens().textSecondary);

  const triggerNode = (
    <Button
      testID={props.testID ?? "solo-engine-select"}
      disabled={disabled()}
      role="combobox"
      accessibilityLabel={ariaLabel()}
      tooltip={beatriceTooltip(current().label, undefined, "top")}
      hoverStyle={{ backgroundColor: triggerHoverBg() }}
      activeStyle={{ backgroundColor: triggerPressedBg() }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: isIconOnly() ? "center" : "flex-start",
        gap: SPACE["1.5"],
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: triggerBorder(),
        backgroundColor: triggerBg(),
        opacity: disabled() ? 0.5 : 1,
        ...(isField()
          ? {
              width: "100%",
              minWidth: 0,
              height: props.dense ? SPACE["9"] : SPACE["10"],
              paddingHorizontal: SPACE["3"],
            }
          : {
              flexShrink: 0,
              height: 30,
              ...(isIconOnly()
                ? { width: 34, minWidth: 34, paddingHorizontal: 0 }
                : { paddingHorizontal: SPACE["2.5"] }),
            }),
      }}
    >
      <AgentBrandMark engine={current().vendor} size={13} color={triggerText()} />
      <If when={!isIconOnly()}>
        <Text
          style={{
            fontSize: isField() ? FONT["13"] : FONT.xs,
            fontWeight: WEIGHT.medium,
            lineHeight: isField() ? 16 : 14,
            color: triggerText(),
            ...(isField() ? { flex: 1 } : {}),
            minWidth: 0,
            ...(props.maxLabelWidth ? { maxWidth: props.maxLabelWidth } : {}),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {current().label}
        </Text>
        <Icon name="chevron-down" size={8} color={chevronColor()} />
      </If>
    </Button>
  );

  return (
    <Popover
      open={open() && !disabled()}
      placement={props.side ?? "top"}
      align="start"
      offset={6}
      margin={SPACE["2"]}
      onOpenChange={({ open: next }) => open.set(disabled() ? false : next)}
      trigger={triggerNode}
      popupStyle={{
        width: isField() ? 240 : 196,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("model-dropdown-border", tokens().borderDefault),
        backgroundColor: themeColor("model-dropdown-bg", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        padding: SPACE["2"],
      }}
    >
      <View testID="agent-select-panel" role="listbox" style={{ gap: SPACE["0.5"] }}>
        <View
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingTop: SPACE["1.5"],
            paddingBottom: SPACE["2"],
          }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.medium,
              lineHeight: 16,
              color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
            }}
          >
            {tr("newChat.agentSelect.label")}
          </Text>
        </View>

        <Each of={options()} key={(opt) => opt.vendor}>
          {(opt) => {
            const isSelected = () => opt().vendor === props.value;
            return (
              <Button
                testID={`agent-select-option-${opt().vendor}`}
                role="option"
                accessibilityLabel={opt().label}
                onPress={() => handleSelect(opt().vendor)}
                hoverStyle={{
                  backgroundColor: themeColor("model-item-hover", tokens().surfaceHover),
                }}
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2.5"],
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: "transparent",
                }}
              >
                <AgentBrandMark
                  engine={opt().vendor}
                  size={14}
                  color={themeColor("text-secondary", tokens().textSecondary)}
                />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: FONT.sm,
                    lineHeight: LINE_HEIGHT.sm,
                    fontWeight: isSelected() ? WEIGHT.medium : WEIGHT.normal,
                    color: themeColor("model-item-text", tokens().textPrimary),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {opt().label}
                </Text>
                <If when={isSelected()}>
                  <Icon
                    name="check"
                    size={15}
                    color={themeColor("model-item-check", tokens().accentBg)}
                  />
                </If>
              </Button>
            );
          }}
        </Each>
      </View>
    </Popover>
  );
}
