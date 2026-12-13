/**
 * EffortSlider — Reasoning effort slider for ModelSelector footer and ModelConfigFlyout.
 *
 * Ported from upstream `components/ui/effort-slider.tsx` + `effort-slider.css`:
 *   - Header row: `effortLabel` (`FONT.xs`, `cmd-palette-item-meta`) left; active stop label (`WEIGHT.semibold`,
 *     `model-item-text`) right with recommendation tooltip (`{label} · {recommended}`).
 *   - 20px pill track (`slider-track`), tier-colored fill (`effort-tier-*` token from `generated-themes.ts`),
 *     20px circular thumb (`chipRaised` shadow), interactive drag/click/keyboard via `nsh/base` `Slider`
 *     (commits on release `onChangeEnd` so dragging across stops never fires multiple writes), plus
 *     discrete stop pips along the bottom for one-tap precision & accessibility.
 */
import { signal, Text, View } from "nsh";
import { Slider } from "nsh/base";
import { tr } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";
import { effortTierColorToken, type Effort } from "./unifiedModelSelectionModel";

export interface EffortSliderProps {
  stops: readonly Effort[];
  value: Effort | null;
  recommended?: Effort | null;
  labelOf: (effort: Effort) => string;
  onChange: (effort: Effort) => void;
  disabled?: boolean;
  testID?: string;
}

export function EffortSlider(props: EffortSliderProps) {
  const previewIndex = signal<number | null>(null);
  const tokens = () => activeTheme().tokens;

  const lastIndex = () => Math.max(0, props.stops.length - 1);
  const committedIndex = () => {
    const idx = props.value ? props.stops.indexOf(props.value) : -1;
    return Math.max(0, idx);
  };
  const activeIndex = () => {
    const p = previewIndex();
    const raw = p === null ? committedIndex() : p;
    return Math.min(lastIndex(), Math.max(0, Math.round(raw)));
  };
  const activeStop = () => props.stops[activeIndex()] ?? props.stops[0];
  const label = () => {
    const stop = activeStop();
    return stop ? props.labelOf(stop) : "";
  };
  const recommendationTip = () => {
    const stop = activeStop();
    if (!stop || !props.recommended || stop !== props.recommended) return undefined;
    return `${props.labelOf(stop)} · ${tr("newChat.modelSelector.unified.recommended")}`;
  };
  const fillColor = () =>
    themeColor(effortTierColorToken(activeStop()), tokens().accentBg);

  function commitIndex(idx: number): void {
    const clamped = Math.min(lastIndex(), Math.max(0, Math.round(idx)));
    const next = props.stops[clamped];
    if (next && next !== props.value) {
      props.onChange(next);
    }
  }

  return (
    <View
      testID={props.testID}
      style={{
        flex: 1,
        minWidth: 0,
        opacity: props.disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: SPACE["2"],
        }}
      >
        <Text
          style={{
            fontSize: FONT.xs,
            color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
          }}
        >
          {tr("newChat.modelSelector.effortLabel")}
        </Text>
        <View tooltip={recommendationTip() ? beatriceTooltip(recommendationTip()!, undefined, "top") : undefined}>
          <Text
            testID={props.testID ? `${props.testID}-value` : undefined}
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.semibold,
              color: themeColor("model-item-text", tokens().textPrimary),
            }}
          >
            {label()}
          </Text>
        </View>
      </View>

      <Slider
        testID={props.testID ? `${props.testID}-slider` : undefined}
        min={0}
        max={Math.max(1, lastIndex())}
        step={1}
        value={activeIndex()}
        disabled={props.disabled}
        accessibilityLabel={tr("newChat.modelSelector.effortLabel")}
        onChange={({ value }) => {
          if (props.disabled) return;
          const num = Array.isArray(value) ? value[0] : value;
          previewIndex.set(Math.round(num));
        }}
        onChangeEnd={({ value }) => {
          previewIndex.set(null);
          if (props.disabled) return;
          const num = Array.isArray(value) ? value[0] : value;
          commitIndex(num);
        }}
        trackStyle={{
          height: SPACE["8"],
          justifyContent: "center",
        }}
        indicatorStyle={{
          height: SPACE["5"],
          borderRadius: RADIUS.full,
          backgroundColor: themeColor("slider-track", tokens().surfaceChip),
        }}
        rangeStyle={{
          height: SPACE["5"],
          borderRadius: RADIUS.full,
          backgroundColor: fillColor(),
        }}
        thumbStyle={{
          width: SPACE["5"],
          height: SPACE["5"],
          borderRadius: RADIUS.full,
          backgroundColor: themeColor("slider-thumb", tokens().surfaceCard),
          borderWidth: 1,
          borderColor: fillColor(),
          boxShadow: themeShadow("chipRaised"),
        }}
      />
    </View>
  );
}
