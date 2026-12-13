/**
 * ExtraDirsButton — Composer `+` trigger button opening a 480px popover embedding `AtMentionPanel`.
 *
 * Ported from upstream `components/new-chat/ExtraDirsButton.tsx`:
 *   - Trigger pill: `h-[30px]`, `RADIUS.full`, `w-[30px]` when count === 0 or `px-2.5 gap-1` with
 *     `×{count}` badge when reference dirs are attached.
 *   - Icon: `Plus` (`11px` for `create-agent`, `14px` default).
 *   - Strictly AWB compliant: no Pi worker kind, no local device-link picker.
 */
import { Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { AppPopover, beatriceTooltip } from "../ui";

export type CollabWorkerKind = "cc" | "codex";

export interface ExtraDirsButtonProps {
  extraDirsCount: () => number;
  hasReferenceDirs?: () => boolean;
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: () => boolean;
  dense?: boolean;
  visualVariant?: "default" | "create-agent";
  panel: JSX.Element;
  testID?: string;
}

export function ExtraDirsButton(props: ExtraDirsButtonProps) {
  const tokens = () => activeTheme().tokens;
  const count = () => props.extraDirsCount();
  const showCount = () => count() > 0 && (props.hasReferenceDirs ? props.hasReferenceDirs() : true);
  const isDisabled = () => Boolean(props.disabled?.());
  const isCreateAgent = props.visualVariant === "create-agent";
  const tipText = () =>
    count() === 0
      ? tr("extraDirs.tooltipEmpty")
      : trVars("extraDirs.tooltipCount", { count: count() });

  const trigger = (
    <Button
      testID={props.testID ?? "composer-extra-dirs-btn"}
      disabled={isDisabled()}
      accessibilityLabel={tr("extraDirs.menuAria")}
      tooltip={beatriceTooltip(tipText(), undefined, "top")}
      hoverStyle={
        isDisabled()
          ? undefined
          : {
              backgroundColor: themeColor("composer-pill-bg", tokens().surfaceHover),
              borderColor: themeColor("border-default", tokens().borderDefault),
            }
      }
      activeStyle={isDisabled() ? undefined : { opacity: 0.78 }}
      style={{
        height: 30,
        minWidth: showCount() ? undefined : 30,
        width: showCount() ? undefined : 30,
        paddingHorizontal: showCount() ? SPACE["2.5"] : 0,
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: props.open()
          ? themeColor("border-default", tokens().borderDefault)
          : "transparent",
        backgroundColor: props.open()
          ? themeColor("composer-pill-bg", tokens().surfaceHover)
          : "transparent",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: showCount() ? SPACE["1"] : 0,
        opacity: isDisabled() ? 0.5 : 1,
        flexShrink: 0,
      }}
    >
      <Icon
        name="plus"
        size={isCreateAgent ? 11 : 14}
        color={themeColor("composer-pill-icon", tokens().textSecondary)}
      />
      <If when={showCount()}>
        <Text
          testID="composer-extra-dirs-count"
          style={{
            fontSize: props.dense ? FONT.xs : FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("composer-pill-icon", tokens().textSecondary),
          }}
        >
          {`×${count()}`}
        </Text>
      </If>
    </Button>
  );

  return (
    <AppPopover
      open={props.open()}
      placement="top"
      align="start"
      offset={6}
      onOpenChange={({ open }) => props.onOpenChange(open)}
      popupStyle={{
        width: 480,
        maxWidth: "92%",
        padding: 0,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
        backgroundColor: themeColor("cmd-palette-bg", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
      }}
      trigger={trigger}
    >
      <View style={{ width: "100%" }}>{props.panel}</View>
    </AppPopover>
  );
}
