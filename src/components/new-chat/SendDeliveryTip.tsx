/**
 * SendDeliveryTip — Hover / right-click Queue vs Steer delivery selector anchored above SendButton
 * while a Solo turn is running and the composer has sendable content.
 *
 * Ported from upstream `components/new-chat/SendDeliveryTip.tsx` + `SendDeliveryTip.css`:
 *   - Dark tooltip surface (`tooltip-bg` / `tooltip-text`, `RADIUS.xl`, `p-1`, `themeShadow("menu")`,
 *     10% `tooltip-text` inner border).
 *   - Left `24×24` swap button (`ArrowUpDown` 13px) toggles default follow-up behavior in place
 *     and shows the 1600ms "Now the default" confirmation note without sending.
 *   - Right stacked 2 rows (`height: 30px`, `RADIUS.lg`): top row = alternate delivery mode,
 *     bottom row = default delivery mode (closest to SendButton). Hovering the alternate row
 *     notifies `onAlternatePreviewChange(true)` so SendButton previews the alternate glyph.
 *   - Opens after 500ms hover or immediately on right-click (`onContextMenu`), closes after 150ms
 *     pointer leave or immediately when sending / turn finishes. Uses `<Popover anchor={...}>` so
 *     normal clicks on SendButton fire immediately without popover interception.
 */
import { effect, signal, Text, View, type JSX, type ViewRef } from "nsh";
import { Button, Popover } from "nsh/base";
import { tr } from "../../i18n";
import type { FollowUpBehavior } from "../../state/soloInteractionStore";
import { themeShadow, withHexAlpha } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import {
  alternateFollowUpMode,
  resolveSendDeliveryActiveRow,
  resolveSendDeliveryKeyCaps,
  SEND_DELIVERY_HOVER_CLOSE_MS,
  SEND_DELIVERY_HOVER_OPEN_MS,
  SEND_DELIVERY_NOW_DEFAULT_NOTE_MS,
  type SendDeliveryRow,
} from "./worktreeQueueModel";

export interface SendDeliveryTipProps {
  enabled: () => boolean;
  defaultMode: () => FollowUpBehavior;
  modifierSendsAlternate: () => boolean;
  /** Optional live Cmd/Ctrl held signal so alternate row highlights while modifier is pressed. */
  modifierHeld?: () => boolean;
  platform?: string;
  onSend: (mode: FollowUpBehavior) => void;
  onDefaultChange: (mode: FollowUpBehavior) => void;
  onAlternatePreviewChange?: (active: boolean) => void;
  children: JSX.Element;
}

type OpenReason = "hover" | "pinned";

export function SendDeliveryTip(props: SendDeliveryTipProps) {
  const tokens = () => activeTheme().tokens;
  const anchorEl = signal<ViewRef | null>(null);
  const openReason = signal<OpenReason | null>(null);
  const pointerRow = signal<SendDeliveryRow | null>(null);
  const swapHot = signal(false);
  const nowDefault = signal(false);

  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let noteTimer: ReturnType<typeof setTimeout> | null = null;

  function clearTimers(): void {
    if (hoverTimer !== null) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (noteTimer !== null) {
      clearTimeout(noteTimer);
      noteTimer = null;
    }
  }

  function close(): void {
    clearTimers();
    openReason.set(null);
    pointerRow.set(null);
    swapHot.set(false);
    nowDefault.set(false);
  }

  function openAs(reason: OpenReason): void {
    if (!props.enabled()) return;
    if (hoverTimer !== null) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    openReason.set(reason);
  }

  function scheduleHoverClose(): void {
    if (openReason() !== "hover") return;
    if (closeTimer !== null) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closeTimer = null;
      close();
    }, SEND_DELIVERY_HOVER_CLOSE_MS);
  }

  const isOpen = () => props.enabled() && openReason() !== null;
  const alternateMode = () => alternateFollowUpMode(props.defaultMode());
  const activeRow = () =>
    resolveSendDeliveryActiveRow({
      pointerRow: pointerRow(),
      focusRow: null,
      modifierHeld: Boolean(props.modifierHeld?.()),
      modifierSendsAlternate: props.modifierSendsAlternate(),
    });
  const previewAlternate = () => isOpen() && activeRow() === "alternate";
  const swapPreview = () => swapHot() && !nowDefault();

  // Collapse immediately whenever disabled (turn ended or draft cleared).
  effect(() => {
    if (!props.enabled() && openReason() !== null) {
      close();
    }
    return () => {
      clearTimers();
    };
  });

  // Notify SendButton when alternate delivery mode is previewed.
  effect(() => {
    props.onAlternatePreviewChange?.(previewAlternate());
    return () => {
      props.onAlternatePreviewChange?.(false);
    };
  });

  function handleSendAs(mode: FollowUpBehavior): void {
    close();
    props.onSend(mode);
  }

  function handleSwapDefault(): void {
    pointerRow.set(null);
    nowDefault.set(true);
    if (noteTimer !== null) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      noteTimer = null;
      nowDefault.set(false);
    }, SEND_DELIVERY_NOW_DEFAULT_NOTE_MS);
    props.onDefaultChange(alternateMode());
  }

  const tipBg = () => themeColor("tooltip-bg", tokens().surfaceElevated);
  const tipFg = () => themeColor("tooltip-text", tokens().textPrimary);

  function renderDeliveryRow(modeGetter: () => FollowUpBehavior, row: SendDeliveryRow) {
    const isActive = () => activeRow() === row;
    const noteShown = () => (row === "alternate" ? swapPreview() : nowDefault());
    const keys = () =>
      resolveSendDeliveryKeyCaps(row, props.modifierSendsAlternate(), props.platform);
    const labelText = () =>
      modeGetter() === "steer"
        ? tr("newChat.sendDelivery.steerLabel")
        : tr("newChat.sendDelivery.queueLabel");
    const hintText = () =>
      noteShown()
        ? tr(
            row === "alternate"
              ? "newChat.sendDelivery.setDefault"
              : "newChat.sendDelivery.nowDefault",
          )
        : modeGetter() === "steer"
          ? tr("newChat.sendDelivery.steerHint")
          : tr("newChat.sendDelivery.queueHint");

    return (
      <Button
        testID={`send-delivery-row-${row}`}
        accessibilityLabel={`${labelText()} — ${hintText()}`}
        onMouseEnter={() => pointerRow.set(row)}
        onPress={() => handleSendAs(modeGetter())}
        style={{
          height: 30,
          borderRadius: RADIUS.lg,
          paddingLeft: SPACE["2"],
          paddingRight: SPACE["1.5"],
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          backgroundColor: isActive() ? withHexAlpha(tipFg(), 0.1) : "transparent",
        }}
      >
        <Text
          style={{
            flexShrink: 0,
            fontSize: FONT["13"],
            fontWeight: WEIGHT.medium,
            lineHeight: 18,
            color: isActive() ? tipFg() : withHexAlpha(tipFg(), 0.62),
          }}
        >
          {labelText()}
        </Text>
        <Text
          testID={`send-delivery-hint-${row}`}
          style={{
            flex: 1,
            minWidth: 0,
            paddingRight: SPACE["5"],
            fontSize: FONT["13"],
            lineHeight: 18,
            color: noteShown()
              ? withHexAlpha(tipFg(), 0.92)
              : isActive()
                ? withHexAlpha(tipFg(), 0.7)
                : withHexAlpha(tipFg(), 0.46),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {hintText()}
        </Text>
        <If when={Boolean(keys())}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["0.5"], flexShrink: 0 }}>
            <Each of={keys()?.caps ?? []} key={(c) => c}>
              {(cap) => (
                <View
                  style={{
                    minWidth: 18,
                    height: 18,
                    paddingHorizontal: SPACE["1"],
                    borderRadius: RADIUS.sm,
                    backgroundColor: isActive()
                      ? withHexAlpha(tipFg(), 0.16)
                      : withHexAlpha(tipFg(), 0.1),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      fontWeight: WEIGHT.medium,
                      lineHeight: 18,
                      color: isActive()
                        ? withHexAlpha(tipFg(), 0.9)
                        : withHexAlpha(tipFg(), 0.55),
                    }}
                  >
                    {cap()}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </Button>
    );
  }

  return (
    <View
      testID="send-delivery-tip-anchor"
      ref={(el) => anchorEl.set(el)}
      onMouseEnter={() => {
        if (closeTimer !== null) {
          clearTimeout(closeTimer);
          closeTimer = null;
        }
        if (!props.enabled() || openReason() !== null) return;
        if (hoverTimer !== null) clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => {
          hoverTimer = null;
          openAs("hover");
        }, SEND_DELIVERY_HOVER_OPEN_MS);
      }}
      onMouseLeave={() => {
        if (hoverTimer !== null) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        scheduleHoverClose();
      }}
      onContextMenu={() => {
        if (props.enabled()) openAs("pinned");
      }}
    >
      {props.children}

      <Popover
        testID="send-delivery-tip-popover"
        open={isOpen()}
        anchor={anchorEl()}
        placement="top"
        align="end"
        offset={6}
        closeOnEscape
        closeOnPressOutside
        onOpenChange={({ open }) => {
          if (!open) close();
        }}
        popupStyle={{
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: withHexAlpha(tipFg(), 0.1),
          backgroundColor: tipBg(),
          padding: SPACE["1"],
          boxShadow: themeShadow("menu"),
          minWidth: 230,
          maxWidth: 320,
        }}
      >
        <View
          role="menu"
          accessibilityLabel={tr("newChat.sendDelivery.menuAria")}
          onMouseEnter={() => {
            if (closeTimer !== null) {
              clearTimeout(closeTimer);
              closeTimer = null;
            }
          }}
          onMouseLeave={() => {
            pointerRow.set(null);
            swapHot.set(false);
            if (noteTimer !== null) {
              clearTimeout(noteTimer);
              noteTimer = null;
            }
            nowDefault.set(false);
            scheduleHoverClose();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["0.5"],
          }}
        >
          {/* Left swap-default button (SendDeliveryTip.tsx:463-489) */}
          <Button
            testID="send-delivery-swap-btn"
            accessibilityLabel={tr(
              alternateMode() === "steer"
                ? "newChat.sendDelivery.switchToSteer"
                : "newChat.sendDelivery.switchToQueue",
            )}
            onMouseEnter={() => {
              pointerRow.set(null);
              swapHot.set(true);
            }}
            onMouseLeave={() => {
              swapHot.set(false);
              if (noteTimer !== null) {
                clearTimeout(noteTimer);
                noteTimer = null;
              }
              nowDefault.set(false);
            }}
            onPress={handleSwapDefault}
            hoverStyle={{ backgroundColor: withHexAlpha(tipFg(), 0.1) }}
            style={{
              width: SPACE["6"],
              height: SPACE["6"],
              borderRadius: RADIUS.lg,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              backgroundColor: swapPreview() ? withHexAlpha(tipFg(), 0.1) : "transparent",
            }}
          >
            <Icon
              name="arrow-up-down"
              size={13}
              strokeWidth={2}
              color={swapPreview() ? tipFg() : withHexAlpha(tipFg(), 0.4)}
            />
          </Button>

          {/* Right 2 stacked rows: top = alternate, bottom = default */}
          <View style={{ flex: 1, minWidth: 0 }}>
            {renderDeliveryRow(alternateMode, "alternate")}
            {renderDeliveryRow(props.defaultMode, "default")}
          </View>
        </View>
      </Popover>
    </View>
  );
}
