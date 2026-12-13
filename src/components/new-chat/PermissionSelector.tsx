/**
 * PermissionSelector — Composer & Settings permission mode picker.
 *
 * Ported from upstream `components/new-chat/PermissionSelector.tsx`:
 *   - `chip` (default): bare borderless `h-[30px]` pill (`min-w-[72px] px-2.5` or `iconOnly` `w-[34px]`),
 *     hover reveals `border-default` + `composer-pill-bg`; `300px` popover (`RADIUS.xl`, `p-2`, `menu` shadow).
 *   - `field`: Settings full-width `h-9` (`dense`) / `h-10` pill (`border-default`, `settings-input-bg`,
 *     hover `surface-hover-soft`), chevron pushed to right edge (`marginLeft: "auto"`).
 *   - Danger tiers tint TEXT ONLY (never background):
 *       `auto` -> `perm-auto-selected-text`
 *       `bypassPermissions` -> `perm-bypass-selected-text`
 *   - Codex normalization: hides `acceptEdits` / `plan` and falls back to the first option.
 *   - Optional `confirmFullAccess`: prompts `FullAccessConfirmContent` via `requestConfirm` before
 *     upgrading into `bypassPermissions`.
 */
import { effect, signal, Text, View } from "nsh";
import { Button, Popover } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, PermissionMode } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  getPermissionModeTone,
  needsFullAccessConfirmation,
  normalizePermissionMode,
  permissionModeIcon,
  resolvePermissionOptions,
  type PermissionModeOption,
} from "./composerControlsModel";
import { confirmFullAccessUpgrade } from "./FullAccessConfirmContent";

export interface PermissionSelectorProps {
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void;
  engine?: AgentEngine;
  capabilityModes?: readonly (PermissionMode | PermissionModeOption)[];
  disabled?: boolean;
  dense?: boolean;
  iconOnly?: boolean;
  visualVariant?: "default" | "create-agent";
  triggerVariant?: "chip" | "field";
  ariaContext?: string;
  disabledModes?: Partial<Record<PermissionMode, string>>;
  allowedModes?: readonly PermissionMode[];
  /** When true (default), upgrading into `bypassPermissions` prompts `FullAccessConfirmContent`. */
  confirmFullAccess?: boolean;
  testID?: string;
}

export function PermissionSelector(props: PermissionSelectorProps) {
  const open = signal(false);
  const tokens = () => activeTheme().tokens;

  const engine = (): AgentEngine => props.engine ?? "claude-code";
  const isCreateAgent = () => props.visualVariant === "create-agent";
  const isField = () => props.triggerVariant === "field";
  const isIconOnly = () => Boolean(props.iconOnly) && !isField();
  const disabled = () => Boolean(props.disabled);

  effect(() => {
    if (disabled()) open.set(false);
  });

  const options = () =>
    resolvePermissionOptions({
      engine: engine(),
      capabilityModes: props.capabilityModes,
      allowedModes: props.allowedModes,
    });

  const effectiveMode = () =>
    options().length > 0 ? normalizePermissionMode(props.permissionMode, options()) : props.permissionMode;

  const currentOption = () => options().find((o) => o.id === effectiveMode());

  function labelOf(option: PermissionModeOption | undefined, fallbackId: PermissionMode): string {
    const id = option?.id ?? fallbackId;
    const key = `newChat.permissionSelector.modes.${engine()}.${id}.label`;
    const translated = tr(key);
    if (translated !== key) return translated;
    const fallbackKey = `newChat.permissionSelector.modes.claude-code.${id}.label`;
    const fallbackTr = tr(fallbackKey);
    return fallbackTr !== fallbackKey ? fallbackTr : (option?.displayName ?? fallbackId);
  }

  function descriptionOf(option: PermissionModeOption | undefined, fallbackId: PermissionMode): string {
    const id = option?.id ?? fallbackId;
    const key = `newChat.permissionSelector.modes.${engine()}.${id}.description`;
    const translated = tr(key);
    if (translated !== key) return translated;
    const fallbackKey = `newChat.permissionSelector.modes.claude-code.${id}.description`;
    const fallbackTr = tr(fallbackKey);
    return fallbackTr !== fallbackKey ? fallbackTr : (option?.description ?? "");
  }

  function toneColor(mode: PermissionMode, baseColor: string): string {
    const tone = getPermissionModeTone(mode);
    if (tone === "auto") return themeColor("perm-auto-selected-text", tokens().info);
    if (tone === "bypassPermissions") return themeColor("perm-bypass-selected-text", tokens().warning);
    return baseColor;
  }

  const triggerLabel = () => labelOf(currentOption(), effectiveMode());
  const triggerDescription = () => descriptionOf(currentOption(), effectiveMode());
  const triggerColor = () =>
    toneColor(effectiveMode(), themeColor("text-primary", tokens().textPrimary));
  const triggerAriaLabel = () => {
    const base = trVars("newChat.permissionSelector.triggerAria", { label: triggerLabel() });
    return props.ariaContext ? `${props.ariaContext}:${base}` : base;
  };

  async function handleSelectMode(next: PermissionMode): Promise<void> {
    if (props.disabledModes?.[next]) return;
    open.set(false);
    if (
      props.confirmFullAccess !== false &&
      needsFullAccessConfirmation(effectiveMode(), next)
    ) {
      const confirmed = await confirmFullAccessUpgrade();
      if (!confirmed) return;
    }
    props.onPermissionModeChange(next);
  }

  const triggerNode = (
    <Button
      testID={props.testID ?? "solo-permission-select"}
      disabled={disabled()}
      role="combobox"
      accessibilityLabel={triggerAriaLabel()}
      tooltip={
        triggerDescription()
          ? beatriceTooltip(triggerDescription(), undefined, "top")
          : undefined
      }
      hoverStyle={
        isField()
          ? { backgroundColor: themeColor("surface-hover-soft", tokens().surfaceHover) }
          : {
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("composer-pill-bg", tokens().surfaceCard),
            }
      }
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: isIconOnly() ? "center" : "flex-start",
        gap: SPACE["1"],
        borderRadius: RADIUS.full,
        borderWidth: 1,
        opacity: disabled() ? 0.5 : 1,
        ...(isField()
          ? {
              width: "100%",
              minWidth: 0,
              height: props.dense ? SPACE["9"] : SPACE["10"],
              paddingHorizontal: SPACE["3"],
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("settings-input-bg", tokens().surfaceCard),
            }
          : {
              height: 30,
              borderColor: "transparent",
              backgroundColor: "transparent",
              ...(isIconOnly()
                ? { width: 34, minWidth: 34, paddingHorizontal: 0 }
                : { minWidth: 72, maxWidth: 200, paddingHorizontal: SPACE["2.5"] }),
            }),
      }}
    >
      <Icon
        name={permissionModeIcon(effectiveMode())}
        size={isCreateAgent() ? 11 : props.dense ? 13 : 14}
        color={triggerColor()}
      />
      <If when={!isIconOnly()}>
        <Text
          style={{
            minWidth: 0,
            flexShrink: 1,
            fontSize: isCreateAgent() || props.dense ? FONT.xs : FONT["13"],
            fontWeight: WEIGHT.normal,
            color: triggerColor(),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {triggerLabel()}
        </Text>
        <View style={{ paddingTop: 2, marginLeft: isField() ? "auto" : 0, flexShrink: 0 }}>
          <Icon
            name="chevron-down"
            size={isCreateAgent() ? 8 : props.dense ? 13 : 14}
            color={triggerColor()}
          />
        </View>
      </If>
    </Button>
  );

  return (
    <Popover
      open={open() && !disabled()}
      placement={isField() ? "bottom" : "top"}
      align={isField() ? "end" : "start"}
      offset={SPACE["1"]}
      margin={SPACE["2"]}
      onOpenChange={({ open: next }) => open.set(disabled() ? false : next)}
      trigger={triggerNode}
      popupStyle={{
        width: isField() ? 280 : 300,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("model-dropdown-border", tokens().borderDefault),
        backgroundColor: themeColor("model-dropdown-bg", tokens().surfaceElevated),
        ...(isField() ? {} : { boxShadow: themeShadow("menu") }),
        padding: SPACE["2"],
      }}
    >
      <View testID="permission-selector-panel" role="listbox" style={{ gap: SPACE["0.5"] }}>
        <Each of={options()} key={(opt) => opt.id}>
          {(opt) => {
            const isSelected = () => effectiveMode() === opt().id;
            const disabledReason = () => props.disabledModes?.[opt().id];
            const rowTextColor = () =>
              isSelected()
                ? toneColor(opt().id, themeColor("model-item-text", tokens().textPrimary))
                : themeColor("model-item-text", tokens().textPrimary);
            const checkColor = () => {
              const tone = getPermissionModeTone(opt().id);
              return tone
                ? toneColor(opt().id, themeColor("model-item-check", tokens().accentBg))
                : themeColor("model-item-check", tokens().accentBg);
            };
            const tipText = () => disabledReason() ?? descriptionOf(opt(), opt().id);

            return (
              <Button
                testID={`permission-option-${opt().id}`}
                role="option"
                disabled={Boolean(disabledReason()) && !isSelected()}
                accessibilityLabel={labelOf(opt(), opt().id)}
                tooltip={tipText() ? beatriceTooltip(tipText(), undefined, "right") : undefined}
                onPress={() => {
                  void handleSelectMode(opt().id);
                }}
                hoverStyle={{
                  backgroundColor: themeColor("model-item-hover", tokens().surfaceHover),
                }}
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["3"],
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: "transparent",
                  opacity: disabledReason() ? 0.45 : 1,
                }}
              >
                <Icon name={permissionModeIcon(opt().id)} size={17} color={rowTextColor()} />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: FONT.sm,
                    lineHeight: LINE_HEIGHT.sm,
                    fontWeight: isSelected() ? WEIGHT.medium : WEIGHT.normal,
                    color: rowTextColor(),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {labelOf(opt(), opt().id)}
                </Text>
                <If when={isSelected()}>
                  <Icon name="check" size={13} color={checkColor()} />
                </If>
              </Button>
            );
          }}
        </Each>
      </View>
    </Popover>
  );
}
