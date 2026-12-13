/**
 * MessageNavRail — left-edge prompt navigation rail displaying one tick per user prompt turn.
 * Highlights the active turn and visible turn range, expands adjacent ticks in a ripple on hover,
 * previews prompt + 3-line answer excerpt in a popover card, and jumps to the clicked turn.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/MessageNavRail.tsx
 *   - client/apps/desktop/src/renderer/components/chat/messageNavRailModel.ts
 *
 * Intentional NSH deviation:
 *   Upstream supports pointer-down drag scrubbing across ticks via window-level pointermove +
 *   setPointerCapture. NSH Button does not expose global window pointer capture; clicking any tick
 *   jumps directly to that turn and hover previews update smoothly per tick.
 */
import { Text, View, computed, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { beatriceTooltip } from "../ui";
import {
  NAV_RAIL_BOTTOM_EXTRA_PX,
  NAV_RAIL_IDLE_HIDE_MS,
  NAV_RAIL_IDLE_OPACITY,
  NAV_RAIL_MIN_AVAIL_HEIGHT_PX,
  NAV_RAIL_MIN_ENTRIES,
  NAV_RAIL_PENDING_SAFETY_MS,
  NAV_RAIL_TOP_PX,
  computeNavRailPreviewTopPx,
  computeNavRailTickWidthPx,
  hasNavRailRoom,
  planNavRailTickProgress,
  planNavRailWindow,
  type NavRailEntry,
  type NavRailVisibleRange,
} from "./messageNavRailModel";

export interface MessageNavRailProps {
  /** All derived prompt entries for the active session (chronological). */
  entries: () => NavRailEntry[];
  /** Scroll viewport width (px). */
  containerWidth: () => number;
  /** Scroll viewport height (px). */
  containerHeight: () => number;
  /** Centered content column max width (px), matching SoloMessageStream maxWidth. */
  contentMaxWidth: number;
  /** Bottom inset reserved above bottom overlays (px). */
  bottomOffset?: number;
  /** Currently active turn id derived from scroll position. */
  activeId: () => string | null;
  /** Currently visible turn index range intersecting the viewport. */
  visibleRange: () => NavRailVisibleRange | null;
  /** Monotonic counter bumped on scroll activity to wake the rail from idle dim state. */
  scrollActivityTick: () => number;
  /** Session identifier; changing it resets pending/hover/anchor state. */
  resetKey: () => string;
  /** Invoked when a tick is clicked to jump to that user prompt. */
  onJump: (messageId: string) => void;
  /** Reports whether the rail is actively eligible & mounted (suppresses PrevMessageJumpChip). */
  onNavCoverageChange?: (covers: boolean) => void;
}

export function MessageNavRail(props: MessageNavRailProps) {
  const tokens = () => activeTheme().tokens;
  const awake = signal(true);
  const hoveredId = signal<string | null>(null);
  const pendingId = signal<string | null>(null);

  let anchorStart: number | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let hovering = false;

  function clearIdleTimer(): void {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function clearPendingTimer(): void {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function scheduleIdleDim(): void {
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!hovering) awake.set(false);
    }, NAV_RAIL_IDLE_HIDE_MS);
  }

  function wake(): void {
    // Write directly without reading `awake()` so caller effects never subscribe to `awake`.
    awake.set(true);
    scheduleIdleDim();
  }

  // Reset per-session state whenever active session changes.
  effect(() => {
    void props.resetKey();
    anchorStart = null;
    hovering = false;
    hoveredId.set(null);
    pendingId.set(null);
    clearPendingTimer();
    wake();
  });

  // Wake on scroll activity in the parent stream.
  effect(() => {
    const tick = props.scrollActivityTick();
    if (tick > 0) wake();
  });

  // Clear optimistic pending state once scroll measurement catches up.
  effect(() => {
    const p = pendingId();
    const active = props.activeId();
    if (p !== null && p === active) {
      clearPendingTimer();
      pendingId.set(null);
    }
  });

  effect(() => () => {
    clearIdleTimer();
    clearPendingTimer();
    props.onNavCoverageChange?.(false);
  });

  const availHeight = computed(() =>
    Math.max(0, props.containerHeight() - NAV_RAIL_TOP_PX - (props.bottomOffset ?? 0) - NAV_RAIL_BOTTOM_EXTRA_PX),
  );

  const eligible = computed(
    () =>
      props.entries().length >= NAV_RAIL_MIN_ENTRIES &&
      hasNavRailRoom(props.containerWidth(), props.contentMaxWidth) &&
      availHeight() >= NAV_RAIL_MIN_AVAIL_HEIGHT_PX,
  );

  effect(() => {
    props.onNavCoverageChange?.(eligible());
  });

  const displayActiveId = computed(() => pendingId() ?? props.activeId());

  const windowPlan = computed(() => {
    const all = props.entries();
    const active = displayActiveId();
    const found = active === null ? -1 : all.findIndex((entry) => entry.id === active);
    const activeIndex = found >= 0 ? found : null;
    const plan = planNavRailWindow({
      entryCount: all.length,
      availableHeightPx: availHeight(),
      activeIndex,
      anchorStart,
    });
    anchorStart = plan.startIndex;
    return plan;
  });

  const shownEntries = computed(() => {
    const plan = windowPlan();
    return props.entries().slice(plan.startIndex, plan.startIndex + plan.slotCount);
  });

  const hoveredSlot = computed(() => {
    const hid = hoveredId();
    if (!hid) return null;
    const shown = shownEntries();
    const idx = shown.findIndex((entry) => entry.id === hid);
    if (idx < 0) return null;
    return { entry: shown[idx], slotIndex: idx };
  });

  const previewTopPx = computed(() => {
    const slot = hoveredSlot();
    if (!slot) return NAV_RAIL_TOP_PX;
    const plan = windowPlan();
    return computeNavRailPreviewTopPx({
      containerHeight: props.containerHeight(),
      bottomOffset: props.bottomOffset ?? 0,
      shownCount: shownEntries().length,
      hasHiddenBefore: plan.hiddenBefore > 0,
      hoveredSlotIndex: slot.slotIndex,
      pitchPx: plan.pitchPx,
    });
  });

  function resolveEntryPreview(entry: NavRailEntry): string {
    if (entry.preview) return entry.preview;
    if (entry.attachmentsOnly) {
      return trVars(
        entry.attachmentsOnly === 1
          ? "chat.messageNavRail.attachmentOnlyOne"
          : "chat.messageNavRail.attachmentOnlyOther",
        { count: entry.attachmentsOnly },
      );
    }
    return "";
  }

  function handleTickPress(id: string): void {
    pendingId.set(id);
    clearPendingTimer();
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      pendingId.set(null);
    }, NAV_RAIL_PENDING_SAFETY_MS);
    wake();
    props.onJump(id);
  }

  const primaryTickColor = () => themeColor("text-primary", tokens().textPrimary);
  const secondaryTickColor = () => themeColor("text-secondary", tokens().textSecondary);
  const tertiaryFg = () => themeColor("text-tertiary", tokens().textTertiary);
  const popoverBg = () => themeColor("popover", tokens().surfaceElevated);
  const popoverFg = () => themeColor("popover-foreground", tokens().textPrimary);
  const popoverBorder = () => themeColor("border-default", tokens().borderDefault);

  return (
    <If when={eligible()}>
      <View
        testID="message-nav-rail"
        accessibilityLabel={tr("chat.messageNavRail.aria")}
        style={{
          pointerEvents: "box-none",
          position: "absolute",
          top: 0,
          bottom: 0,
          left: SPACE["2"],
          width: SPACE["6"],
          zIndex: 30,
          paddingTop: NAV_RAIL_TOP_PX,
          paddingBottom: (props.bottomOffset ?? 0) + NAV_RAIL_BOTTOM_EXTRA_PX,
          flexDirection: "column",
          alignItems: "stretch",
          justifyContent: "center",
          opacity: awake() ? 1 : NAV_RAIL_IDLE_OPACITY,
        }}
      >
        <If when={windowPlan().hiddenBefore > 0}>
          <View
            testID="message-nav-rail-hidden-earlier"
            tooltip={beatriceTooltip(
              trVars(
                windowPlan().hiddenBefore === 1
                  ? "chat.messageNavRail.hiddenEarlierOne"
                  : "chat.messageNavRail.hiddenEarlierOther",
                { count: windowPlan().hiddenBefore },
              ),
              undefined,
              "right",
            )}
            onMouseEnter={() => {
              hovering = true;
              wake();
            }}
            onMouseLeave={() => {
              hovering = false;
              scheduleIdleDim();
            }}
            style={{
              height: windowPlan().pitchPx,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["10"], lineHeight: 10, color: tertiaryFg() }}>⋯</Text>
          </View>
        </If>

        <Each of={shownEntries()} key={(entry) => entry.id}>
          {(entry, localIdx) => {
            const fullIdx = () => windowPlan().startIndex + localIdx();
            const isActive = () => entry().id === displayActiveId();
            const inView = () => {
              const range = props.visibleRange();
              return range !== null && fullIdx() >= range.startIndex && fullIdx() <= range.endIndex;
            };
            const interactionDistance = () => {
              const hid = hoveredId();
              if (!hid) return null;
              const hIdx = props.entries().findIndex((item) => item.id === hid);
              return hIdx < 0 ? null : Math.abs(fullIdx() - hIdx);
            };
            const progress = () => planNavRailTickProgress(interactionDistance());
            const barWidth = () => computeNavRailTickWidthPx(progress());
            const barOpacity = () => {
              const dist = interactionDistance();
              if (dist === 0) return 1;
              if (dist !== null) return 0.65;
              return isActive() ? 0.9 : 0.65;
            };
            const barColor = () => {
              const dist = interactionDistance();
              return dist === 0 || (dist === null && (isActive() || inView()))
                ? primaryTickColor()
                : secondaryTickColor();
            };
            const preview = () => resolveEntryPreview(entry());

            return (
              <Button
                testID={`nav-rail-tick-${entry().id}`}
                accessibilityLabel={trVars("chat.messageNavRail.jumpAria", {
                  index: fullIdx() + 1,
                  preview: preview(),
                })}
                onPress={() => handleTickPress(entry().id)}
                onMouseEnter={() => {
                  hovering = true;
                  hoveredId.set(entry().id);
                  wake();
                }}
                onMouseLeave={() => {
                  hovering = false;
                  if (hoveredId() === entry().id) hoveredId.set(null);
                  scheduleIdleDim();
                }}
                style={{
                  width: "100%",
                  height: windowPlan().pitchPx,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "flex-start",
                  backgroundColor: "transparent",
                }}
              >
                <View
                  style={{
                    height: 2,
                    width: barWidth(),
                    borderRadius: RADIUS.full,
                    backgroundColor: barColor(),
                    opacity: barOpacity(),
                  }}
                />
              </Button>
            );
          }}
        </Each>

        {/* Floating preview popover card vertically aligned to the hovered tick */}
        <If when={hoveredSlot()}>
          {(slot) => {
            const preview = () => resolveEntryPreview(slot().entry);
            return (
              <If when={preview().length > 0}>
                <View
                  testID="message-nav-rail-preview-card"
                  style={{
                    pointerEvents: "none",
                    position: "absolute",
                    left: SPACE["8"],
                    top: previewTopPx(),
                    maxWidth: 380,
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["2"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: popoverBorder(),
                    backgroundColor: popoverBg(),
                    boxShadow: themeShadow("menu"),
                    gap: SPACE["1"],
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      fontWeight: WEIGHT.medium,
                      color: popoverFg(),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {preview()}
                  </Text>
                  <If when={Boolean(slot().entry.answerExcerpt)}>
                    <Text
                      style={{
                        fontSize: FONT["13"],
                        lineHeight: 20,
                        color: tertiaryFg(),
                        numberOfLines: 3,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {slot().entry.answerExcerpt ?? ""}
                    </Text>
                  </If>
                </View>
              </If>
            );
          }}
        </If>
      </View>
    </If>
  );
}
