import { Scroll, Text, View, effect, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { compositeHexOver, withHexAlpha } from "../../theme/elevation";
import { FONT, FONT_CODE, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { tr } from "../../i18n";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import { redactSensitiveText } from "./chatErrorsModel";

export type Ds8ButtonVariant = "primary" | "secondary" | "quiet";

/**
 * Upstream DS-8 `<Button size="sm" compact>` visual contract (`components/ui/button.tsx`):
 * - `h-7` (28px), `rounded-full` (`RADIUS.full`), `px-3` (12px), `gap-1.5` (6px), `text-13 font-medium`
 * - `primary`: `surface-chip` fill + `text-primary` + color-mix hover/pressed
 * - `secondary`: `surface-elevated` fill + `border-default` + `text-primary` + color-mix hover/pressed
 * - `quiet`: transparent fill + `text-secondary` + color-mix hover/pressed
 */
export function ds8CompactButtonAppearance(variant: Ds8ButtonVariant = "primary") {
  const tokens = activeTheme().tokens;
  const textPrimary = themeColor("text-primary", tokens.textPrimary);
  const textSecondary = themeColor("text-secondary", tokens.textSecondary);
  const surfaceChip = themeColor("surface-chip", tokens.surfaceChip);
  const surfaceElevated = themeColor("surface-elevated", tokens.surfaceCard);
  const borderDefault = themeColor("border-default", tokens.borderDefault);

  const hoverBg =
    variant === "primary"
      ? compositeHexOver(withHexAlpha(textPrimary, 0.08), surfaceChip)
      : compositeHexOver(withHexAlpha(textPrimary, 0.06), surfaceElevated);
  const pressedBg =
    variant === "primary"
      ? compositeHexOver(withHexAlpha(textPrimary, 0.14), surfaceChip)
      : compositeHexOver(withHexAlpha(textPrimary, 0.12), surfaceElevated);

  return {
    fg: variant === "quiet" ? textSecondary : textPrimary,
    style: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      gap: SPACE["1.5"],
      height: SPACE["7"],
      paddingHorizontal: SPACE["3"],
      borderRadius: RADIUS.full,
      borderWidth: variant === "secondary" ? 1 : 0,
      ...(variant === "secondary" ? { borderColor: borderDefault } : {}),
      ...(variant === "primary"
        ? { backgroundColor: surfaceChip }
        : variant === "secondary"
          ? { backgroundColor: surfaceElevated }
          : {}),
    },
    hoverStyle: { backgroundColor: hoverBg },
    activeStyle: { backgroundColor: pressedBg },
    textStyle: {
      fontSize: FONT["13"],
      fontWeight: WEIGHT.medium,
      color: variant === "quiet" ? textSecondary : textPrimary,
    },
  };
}

/**
 * Shared error card / banner surface — 1:1 port of upstream `components/ui/error-notice.tsx`.
 *
 * Tailwind → token mapping:
 * - Container: `flex items-start gap-2 rounded-xl border border-[var(--border-default)]
 *   bg-[var(--surface-elevated)] p-3` (12px; ErrorMessageCard passes `compactPadding` → `p-2` = 8px)
 * - Icon: `mt-0.5 shrink-0 text-[var(--error-fg)]`, 16px (`AlertCircle` default)
 * - Message: `text-13 leading-5 text-[var(--text-primary)]`
 * - Description: `mt-1 text-12 leading-5 text-[var(--text-secondary)]`
 * - Actions row: `mt-2 flex flex-wrap items-center gap-2` (hidden when empty)
 * - Details box: `mt-2 max-h-40 overflow-auto rounded-lg bg-[hsl(var(--surface-hsl))] p-2 text-12 leading-5 text-[var(--text-secondary)]`
 * - Dismiss button: `-mt-1 -mr-1 size-7 rounded-full hover:bg-[var(--surface-hover)]`, X 14px
 */
export function ErrorNotice(props: {
  testID?: string;
  message: string | (() => string);
  /** True when description content is actually visible (prevents empty `mt-1` spacer). */
  hasDescription?: () => boolean;
  description?: (() => JSX.Element | null) | string | null;
  /** True when at least one action button is visible (prevents empty `mt-2` spacer). */
  hasActions?: () => boolean;
  actions?: () => JSX.Element | null;
  details?: string | (() => string | undefined);
  onDiagnose?: () => void;
  iconName?: IconName;
  iconColor?: () => string;
  onDismiss?: () => void;
  dismissTestID?: string;
  dismissLabel?: string;
  compactPadding?: boolean;
  children?: JSX.Element;
}) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(false);

  const resolvedMessage = () =>
    typeof props.message === "function" ? props.message() : props.message;
  const resolvedDetails = () =>
    typeof props.details === "function" ? props.details() : props.details;

  // Upstream `useEffect(() => setExpanded(false), [details])`: collapse details when error changes.
  let prevDetails: string | undefined;
  effect(() => {
    const next = resolvedDetails();
    if (next !== prevDetails) {
      prevDetails = next;
      expanded.set(false);
    }
  });

  const surfaceElevated = () => themeColor("surface-elevated", tokens().surfaceCard);
  const borderDefault = () => themeColor("border-default", tokens().borderDefault);
  const surfaceHover = () => themeColor("surface-hover", tokens().surfaceHover);
  const surfaceCodeBg = () => themeColor("surface-hsl", tokens().surface);
  const errorFg = () => themeColor("error-fg", tokens().destructive);
  const textPrimary = () => themeColor("text-primary", tokens().textPrimary);
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);

  const closeLabel = () => props.dismissLabel ?? tr("chat.errorBanner.cancelTitle");
  const showDescription = () => {
    if (props.hasDescription) return props.hasDescription();
    return typeof props.description === "string"
      ? props.description.trim().length > 0
      : Boolean(props.description);
  };
  const showActionsRow = () =>
    Boolean(props.actions && (props.hasActions ? props.hasActions() : true)) ||
    Boolean(resolvedDetails());

  const quietBtn = () => ds8CompactButtonAppearance("quiet");
  const primaryBtn = () => ds8CompactButtonAppearance("primary");
  const dismissPressedBg = () =>
    compositeHexOver(withHexAlpha(textPrimary(), 0.12), surfaceElevated());

  return (
    <View
      testID={props.testID}
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: SPACE["2"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: borderDefault(),
        backgroundColor: surfaceElevated(),
        padding: props.compactPadding ? SPACE["2"] : SPACE["3"],
      }}
    >
      <View style={{ marginTop: SPACE["0.5"], flexShrink: 0 }}>
        <Icon
          name={props.iconName ?? "circle-alert"}
          size={16}
          color={props.iconColor ? props.iconColor() : errorFg()}
        />
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: FONT["13"],
            lineHeight: LINE_HEIGHT.sm,
            color: textPrimary(),
          }}
        >
          {resolvedMessage()}
        </Text>

        <If when={showDescription()}>
          <View style={{ marginTop: SPACE["1"] }}>
            {typeof props.description === "function" ? (
              props.description()
            ) : (
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: LINE_HEIGHT.sm,
                  color: textSecondary(),
                }}
              >
                {props.description ?? ""}
              </Text>
            )}
          </View>
        </If>

        {props.children}

        <If when={showActionsRow()}>
          <View
            style={{
              marginTop: SPACE["2"],
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: SPACE["2"],
            }}
          >
            <If when={Boolean(props.actions && (props.hasActions ? props.hasActions() : true))}>
              {props.actions ? props.actions() : null}
            </If>

            <If when={Boolean(resolvedDetails())}>
              <Button
                testID={props.testID ? `${props.testID}-details-toggle` : "error-notice-details-toggle"}
                onPress={() => expanded.set(!expanded())}
                hoverStyle={quietBtn().hoverStyle}
                activeStyle={quietBtn().activeStyle}
                style={quietBtn().style}
              >
                <Icon
                  name={expanded() ? "chevron-down" : "chevron-right"}
                  size={12}
                  color={quietBtn().fg}
                />
                <Text style={quietBtn().textStyle}>
                  {expanded()
                    ? tr("chat.errorBanner.networkHideRaw")
                    : tr("chat.errorBanner.networkShowRaw")}
                </Text>
              </Button>
            </If>

            <If when={Boolean(resolvedDetails() && expanded() && props.onDiagnose)}>
              <Button
                testID={props.testID ? `${props.testID}-diagnose-btn` : "error-notice-diagnose-btn"}
                tooltip={beatriceTooltip(tr("chat.errorBanner.diagnoseTitle"))}
                onPress={() => props.onDiagnose?.()}
                hoverStyle={primaryBtn().hoverStyle}
                activeStyle={primaryBtn().activeStyle}
                style={primaryBtn().style}
              >
                <Icon name="stethoscope" size={12} color={primaryBtn().fg} />
                <Text style={primaryBtn().textStyle}>
                  {tr("chat.errorBanner.diagnose")}
                </Text>
              </Button>
            </If>
          </View>
        </If>

        <If when={Boolean(resolvedDetails() && expanded())}>
          <View
            testID={props.testID ? `${props.testID}-details-body` : "error-notice-details-body"}
            style={{
              marginTop: SPACE["2"],
              maxHeight: 160,
              borderRadius: RADIUS.lg,
              backgroundColor: surfaceCodeBg(),
              padding: SPACE["2"],
            }}
          >
            <Scroll style={{ maxHeight: 144 }}>
              <Text
                style={{
                  fontFamily: FONT_CODE,
                  fontSize: FONT.xs,
                  lineHeight: LINE_HEIGHT.sm,
                  color: textSecondary(),
                }}
              >
                {redactSensitiveText(resolvedDetails() ?? "")}
              </Text>
            </Scroll>
          </View>
        </If>
      </View>

      <If when={Boolean(props.onDismiss)}>
        <Button
          testID={
            props.dismissTestID ??
            (props.testID ? `${props.testID}-dismiss-btn` : "error-notice-dismiss-btn")
          }
          tooltip={beatriceTooltip(closeLabel())}
          onPress={() => props.onDismiss?.()}
          hoverStyle={{ backgroundColor: surfaceHover() }}
          activeStyle={{ backgroundColor: dismissPressedBg() }}
          style={{
            marginTop: -SPACE["1"],
            marginRight: -SPACE["1"],
            width: SPACE["7"],
            height: SPACE["7"],
            borderRadius: RADIUS.full,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="x" size={14} color={textSecondary()} />
        </Button>
      </If>
    </View>
  );
}
