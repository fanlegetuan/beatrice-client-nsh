/**
 * Shared Settings row, card, divider, section heading, segmented control, and
 * `DefaultOverrideControls` primitives (M5 Batch 1).
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/settingsRowClasses.ts`
 *   - `client/apps/desktop/src/renderer/components/settings/DefaultOverrideControls.tsx`
 */
import { Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

/** Exact upstream geometry constants (`settingsRowClasses.ts`, `LinkOpenSection.tsx`, `WindowBehaviorSection.tsx`). */
export const SETTINGS_SECTION_GAP = SPACE["3.5"]; // 14px (`gap-[14px]`)
export const SETTINGS_CARD_RADIUS = RADIUS.xl; // 12px (`rounded-xl`)
export const SETTINGS_ROW_PAD = SPACE["4"]; // 16px (`px-4 py-4`)
export const SETTINGS_BEHAVIOR_CARD_PAD = SPACE["5"]; // 20px (`p-5`)
export const SETTINGS_OVERRIDE_RESET_SIZE = 30; // 30x30 (`h-[30px] w-[30px]`)

export function SettingsSectionHeading(props: {
  title: string;
  description?: string;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View testID={props.testID} style={{ gap: SPACE["1"] }}>
      <Text
        style={{
          fontSize: FONT.base,
          fontWeight: WEIGHT.medium,
          lineHeight: 20,
          color: themeColor("settings-section-title", tokens().textPrimary),
        }}
      >
        {props.title}
      </Text>
      <If when={Boolean(props.description)}>
        <Text
          style={{
            fontSize: FONT["13"],
            lineHeight: 20,
            color: themeColor("settings-section-desc", tokens().textSecondary),
          }}
        >
          {props.description ?? ""}
        </Text>
      </If>
    </View>
  );
}

/** Upstream `SETTINGS_CARD_CLASS`: rounded-xl card with `--settings-theme-card-bg` & 1px border. */
export function SettingsCardContainer(props: {
  testID?: string;
  highlighted?: boolean;
  padding?: number;
  children?: JSX.Element;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID={props.testID}
      style={{
        borderRadius: SETTINGS_CARD_RADIUS,
        borderWidth: 1,
        borderColor: props.highlighted
          ? themeColor("focus-ring", tokens().accentBg)
          : themeColor("settings-theme-card-border", tokens().borderSubtle),
        backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
        ...(props.padding !== undefined ? { padding: props.padding } : {}),
      }}
    >
      {props.children}
    </View>
  );
}

/** Upstream `SETTINGS_ROW_DIVIDER_CLASS`: `mx-4 h-px bg-[var(--settings-theme-card-border)]`. */
export function SettingsRowDivider() {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      style={{
        marginHorizontal: SETTINGS_ROW_PAD,
        height: SPACE.px,
        backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
      }}
    />
  );
}

/**
 * Upstream `DefaultOverrideControls.tsx:7-42`:
 * Renders `"已自定义"/"Custom"` pill badge + 30x30 `RotateCcw` restore-default button when customized.
 */
export function DefaultOverrideControls(props: {
  isCustomized: boolean;
  disabled?: boolean;
  onReset: () => void;
  badgeTestID?: string;
  resetTestID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <If when={props.isCustomized}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
        <View
          testID={props.badgeTestID}
          style={{
            borderRadius: RADIUS.full,
            backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1"],
          }}
        >
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: WEIGHT.medium,
              lineHeight: 12,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("settings.defaults.customizedBadge")}
          </Text>
        </View>
        <Button
          testID={props.resetTestID}
          disabled={Boolean(props.disabled)}
          accessibilityLabel={tr("settings.defaults.restore")}
          tooltip={beatriceTooltip(tr("settings.defaults.restore"), undefined, "top")}
          onPress={props.onReset}
          hoverStyle={
            props.disabled
              ? undefined
              : { backgroundColor: themeColor("settings-input-bg", tokens().surfaceHover) }
          }
          style={{
            width: SETTINGS_OVERRIDE_RESET_SIZE,
            height: SETTINGS_OVERRIDE_RESET_SIZE,
            borderRadius: RADIUS.lg,
            alignItems: "center",
            justifyContent: "center",
            opacity: props.disabled ? 0.35 : 1,
          }}
        >
          <Icon
            name="rotate-ccw"
            size={15}
            color={themeColor("settings-section-desc", tokens().textSecondary)}
          />
        </Button>
      </View>
    </If>
  );
}

/**
 * Pill radio segmented control supporting two upstream visual variants:
 *   - `"segmented"` (`SegmentedControl.tsx` for LinkOpen/WindowBehavior): `segmented-*` track/selected tokens
 *   - `"outline"` (`NotificationSection.tsx:64-80`): bordered pill + `chat-input-chip-bg` selected state
 */
export function SettingsSegmentedControl<T extends string>(props: {
  options: ReadonlyArray<{ value: T; label: string; testID?: string }>;
  value: T | null;
  onValueChange: (next: T) => void;
  variant?: "segmented" | "outline";
  ariaLabel?: string;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const isOutline = () => props.variant === "outline";
  return (
    <View
      testID={props.testID}
      role="radiogroup"
      accessibilityLabel={props.ariaLabel}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["0.5"],
        padding: SPACE["0.5"],
        borderRadius: RADIUS.full,
        borderWidth: isOutline() ? 1 : 0,
        borderColor: isOutline()
          ? themeColor("settings-theme-card-border", tokens().borderSubtle)
          : "transparent",
        backgroundColor: isOutline()
          ? "transparent"
          : themeColor("segmented-track", tokens().surfaceElevated),
        flexShrink: 0,
      }}
    >
      <Each of={props.options} key={(o) => o.value}>
        {(opt) => {
          const active = () => props.value === opt().value;
          const activeBg = () =>
            isOutline()
              ? themeColor("chat-input-chip-bg", tokens().accentSoft)
              : themeColor("segmented-selected-bg", tokens().surfaceCard);
          const hoverBg = () =>
            isOutline()
              ? themeColor("sidebar-item-hover", tokens().surfaceHover)
              : themeColor("segmented-hover-bg", tokens().surfaceHover);
          const inactiveFg = () =>
            isOutline()
              ? themeColor("settings-section-sublabel", tokens().textSecondary)
              : themeColor("segmented-option-fg", tokens().textSecondary);
          return (
            <Button
              testID={opt().testID}
              role="radio"
              accessibilityState={{ checked: active() }}
              onPress={() => props.onValueChange(opt().value)}
              hoverStyle={{ backgroundColor: active() ? activeBg() : hoverBg() }}
              style={{
                borderRadius: RADIUS.full,
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1"],
                borderWidth: !isOutline() && active() ? 1 : 0,
                borderColor: !isOutline() && active()
                  ? themeColor("segmented-selected-border", tokens().borderDefault)
                  : "transparent",
                backgroundColor: active() ? activeBg() : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                  color: active()
                    ? themeColor("msg-assistant-text", tokens().textPrimary)
                    : inactiveFg(),
                }}
              >
                {opt().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}
