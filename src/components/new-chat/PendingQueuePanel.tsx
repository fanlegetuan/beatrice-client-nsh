/**
 * PendingQueuePanel — FIFO pending follow-up queue rendered above BeatriceComposer.
 *
 * Ported from upstream `components/new-chat/PendingQueuePanel.tsx`:
 *   - Renders nothing when queue is empty and not paused.
 *   - Frame: `RADIUS.xl` (12px), `1px solid chat-input-border`, `chat-input-bg`, `maxHeight: 196`
 *     scrollable rows (`px-1 pt-1.5 pb-0.5`).
 *   - Visible ordinals intentionally omitted (FIFO order is clear by position; ARIA carries index).
 *   - Collapse rule: `<= 4` rows stay fully visible; `>= 5` collapse to first 3 rows + center
 *     `Show N more` / `Show less` footer toggle.
 *   - Row features: reorder handle (`GripVertical` 12px) + keyboard/button up/down reorder,
 *     Orca (`Bot` 13px) & Automation (`AlarmClock` 13px) sender badges, single-line truncated 13px
 *     text with full-text tooltip, hover/active row tint (`chat-input-chip-bg`), `20×20` round
 *     action buttons (`ArrowUp` Steer, `Pencil` inline Edit with Enter save / Esc cancel, `Trash2`
 *     Remove).
 *   - 3-column Footer when paused or collapsible: left `warning-fg` paused text, center collapse
 *     toggle, right `Continue sending` pill (`minWidth: 64`, `h-5`).
 */
import { Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import type { QueuedFollowUpItem } from "../../state/soloInteractionStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { beatriceTooltip } from "../ui";
import {
  resolvePendingQueueRowMeta,
  resolvePendingQueueSlice,
  resolveSteerRowTipKey,
} from "./worktreeQueueModel";

export interface PendingQueuePanelProps {
  items: () => readonly QueuedFollowUpItem[];
  paused: () => boolean;
  turnRunning: () => boolean;
  editingId: () => string | null;
  steeringIds?: () => readonly string[];
  expanded: () => boolean;
  onToggleExpanded: () => void;
  onBeginEdit: (item: QueuedFollowUpItem) => void;
  onSaveEdit: (itemId: string, nextText: string) => void;
  onCancelEdit: () => void;
  onSteer: (itemId: string) => void;
  onRemove: (itemId: string) => void;
  onMove: (itemId: string, delta: -1 | 1) => void;
  onResume: () => void;
  maxWidth?: number;
  testID?: string;
}

export function PendingQueuePanel(props: PendingQueuePanelProps) {
  const tokens = () => activeTheme().tokens;
  const hoveredId = signal<string | null>(null);
  const editDraft = signal("");
  const imeComposing = signal(false);

  const slice = () =>
    resolvePendingQueueSlice(props.items(), props.expanded(), props.paused());

  const iconBtnStyle = () => ({
    width: 20,
    height: 20,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: themeColor("chat-input-border", tokens().borderSubtle),
    backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
    alignItems: "center" as const,
    justifyContent: "center" as const,
    flexShrink: 0,
  });

  return (
    <If when={props.items().length > 0 || props.paused()}>
      <View
        testID={props.testID ?? "solo-pending-queue-bar"}
        role="region"
        accessibilityLabel={tr("newChat.pendingQueue.regionAria")}
        style={{
          width: "100%",
          maxWidth: props.maxWidth ?? 860,
          alignSelf: "center",
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("chat-input-border", tokens().borderDefault),
          backgroundColor: withBackdropAlpha(
            themeColor("chat-input-bg", tokens().chatInputBg),
            wallpaperMode(),
            "f2",
          ),
          overflow: "hidden",
        }}
      >
        <If when={slice().visibleItems.length > 0}>
          <Scroll
            style={{ maxHeight: 196 }}
            contentStyle={{
              paddingHorizontal: SPACE["1"],
              paddingTop: SPACE["1.5"],
              paddingBottom: SPACE["0.5"],
            }}
          >
            <View role="list" accessibilityLabel={tr("newChat.pendingQueue.listAria")}>
              <Each of={slice().visibleItems} key={(it) => it.id}>
                {(item, idx) => {
                  const meta = () => resolvePendingQueueRowMeta(item());
                  const isEditing = () => props.editingId() === item().id;
                  const isHovered = () => hoveredId() === item().id;
                  const isSteering = () =>
                    Boolean(props.steeringIds?.().includes(item().id));
                  const isActive = () => isHovered() || isEditing() || isSteering();
                  const totalLen = () => props.items().length;
                  const steerTip = () =>
                    tr(
                      `newChat.pendingQueue.${resolveSteerRowTipKey({
                        isSteering: isSteering(),
                        turnRunning: props.turnRunning(),
                      })}`,
                    );
                  const bodyText = () =>
                    meta().isSyntheticTrigger
                      ? tr(
                          meta().syntheticKind === "continue"
                            ? "newChat.pendingQueue.syntheticContinueLabel"
                            : "newChat.pendingQueue.syntheticTriggerLabel",
                        )
                      : meta().displayText || tr("newChat.pendingQueue.noTextContent");

                  return (
                    <View
                      testID={`solo-queue-item-${idx()}`}
                      role="row"
                      onMouseEnter={() => hoveredId.set(item().id)}
                      onMouseLeave={() => {
                        if (hoveredId() === item().id) hoveredId.set(null);
                      }}
                      style={{
                        borderRadius: RADIUS.lg,
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        minHeight: 26,
                        backgroundColor: isActive()
                          ? themeColor("chat-input-chip-bg", tokens().surfaceHover)
                          : "transparent",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["1.5"],
                      }}
                    >
                      {/* Reorder grip / keyboard up-down handle */}
                      <View
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: RADIUS.md,
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          opacity: isActive() && totalLen() > 1 ? 1 : 0.35,
                        }}
                      >
                        <Icon
                          name="grip-vertical"
                          size={12}
                          strokeWidth={2}
                          color={themeColor("cmd-palette-item-meta", tokens().textTertiary)}
                        />
                      </View>

                      {/* Main row content OR inline editor */}
                      <If
                        when={isEditing()}
                        else={
                          <View
                            style={{
                              flex: 1,
                              minWidth: 0,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: SPACE["1.5"],
                            }}
                          >
                            <If when={meta().isOrca || meta().isScheduler}>
                              <Icon
                                name={meta().isScheduler ? "alarm-clock" : "bot"}
                                size={13}
                                strokeWidth={2}
                                color={themeColor("msg-assistant-text", tokens().textPrimary)}
                              />
                              <Text
                                style={{
                                  maxWidth: 120,
                                  flexShrink: 1,
                                  fontSize: FONT["13"],
                                  fontWeight: WEIGHT.semibold,
                                  lineHeight: 16,
                                  color: themeColor("msg-assistant-text", tokens().textPrimary),
                                  numberOfLines: 1,
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {meta().senderLabel}
                              </Text>
                            </If>

                            <Text
                              tooltip={
                                meta().isSyntheticTrigger
                                  ? undefined
                                  : beatriceTooltip(item().text, undefined, "top")
                              }
                              style={{
                                flex: 1,
                                minWidth: 0,
                                fontSize: FONT["13"],
                                lineHeight: 16,
                                color: isActive()
                                  ? themeColor("msg-assistant-text", tokens().textPrimary)
                                  : themeColor("settings-section-desc", tokens().textSecondary),
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {bodyText()}
                            </Text>
                          </View>
                        }
                      >
                        <View
                          style={{
                            flex: 1,
                            minWidth: 0,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["1"],
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Input
                              testID={`solo-queue-edit-input-${idx()}`}
                              autoFocus
                              value={editDraft()}
                              onChange={({ value }) => editDraft.set(value)}
                              onCompositionChange={({ composing }) => imeComposing.set(composing)}
                              onSubmit={() => {
                                if (imeComposing()) return;
                                props.onSaveEdit(item().id, editDraft());
                              }}
                              style={{
                                paddingHorizontal: SPACE["2"],
                                paddingVertical: SPACE["0.5"],
                                borderRadius: RADIUS.md,
                                borderWidth: 1,
                                borderColor: themeColor("focus-ring", tokens().accentBg),
                                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                                fontSize: FONT["13"],
                                color: themeColor("msg-assistant-text", tokens().textPrimary),
                              }}
                            />
                          </View>
                          <Button
                            testID={`solo-queue-edit-save-${idx()}`}
                            accessibilityLabel={tr("newChat.pendingQueue.editSaveAria")}
                            onPress={() => props.onSaveEdit(item().id, editDraft())}
                            style={iconBtnStyle()}
                          >
                            <Icon
                              name="check"
                              size={11}
                              color={themeColor("msg-assistant-text", tokens().textPrimary)}
                            />
                          </Button>
                          <Button
                            testID={`solo-queue-edit-cancel-${idx()}`}
                            accessibilityLabel={tr("newChat.pendingQueue.editCancelAria")}
                            onPress={() => props.onCancelEdit()}
                            style={iconBtnStyle()}
                          >
                            <Icon
                              name="x"
                              size={11}
                              color={themeColor("settings-section-desc", tokens().textSecondary)}
                            />
                          </Button>
                        </View>
                      </If>

                      {/* Right row action buttons (hover/active or steering only, matching upstream PendingQueuePanel.tsx:644-705) */}
                      <If when={!isEditing()}>
                        <If
                          when={isActive() || isSteering()}
                          else={<View style={{ width: 20, height: 20, flexShrink: 0 }} />}
                        >
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: SPACE["1"],
                              flexShrink: 0,
                            }}
                          >
                            <If when={totalLen() > 1 && idx() > 0 && !isSteering()}>
                              <Button
                                testID={`solo-queue-up-${idx()}`}
                                accessibilityLabel={trVars("newChat.pendingQueue.moveUpAria", {
                                  index: idx() + 1,
                                })}
                                onPress={() => props.onMove(item().id, -1)}
                                hoverStyle={{
                                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                                }}
                                style={iconBtnStyle()}
                              >
                                <Icon
                                  name="chevron-up"
                                  size={11}
                                  color={themeColor("settings-section-desc", tokens().textSecondary)}
                                />
                              </Button>
                            </If>

                            <If when={totalLen() > 1 && idx() < totalLen() - 1 && !isSteering()}>
                              <Button
                                testID={`solo-queue-down-${idx()}`}
                                accessibilityLabel={trVars("newChat.pendingQueue.moveDownAria", {
                                  index: idx() + 1,
                                })}
                                onPress={() => props.onMove(item().id, 1)}
                                hoverStyle={{
                                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                                }}
                                style={iconBtnStyle()}
                              >
                                <Icon
                                  name="chevron-down"
                                  size={11}
                                  color={themeColor("settings-section-desc", tokens().textSecondary)}
                                />
                              </Button>
                            </If>

                            <If when={meta().canSteer}>
                              <Button
                                testID={`solo-queue-steer-${idx()}`}
                                disabled={isSteering()}
                                accessibilityLabel={trVars(
                                  isSteering()
                                    ? "newChat.pendingQueue.steeringAria"
                                    : "newChat.pendingQueue.steerAria",
                                  { index: idx() + 1 },
                                )}
                                tooltip={beatriceTooltip(steerTip(), undefined, "top")}
                                onPress={() => props.onSteer(item().id)}
                                hoverStyle={{
                                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                                }}
                                style={{
                                  ...iconBtnStyle(),
                                  opacity: isSteering() ? 0.7 : 1,
                                }}
                              >
                                <If
                                  when={isSteering()}
                                  else={
                                    <Icon
                                      name="arrow-up"
                                      size={12}
                                      strokeWidth={2.25}
                                      color={themeColor(
                                        "settings-section-desc",
                                        tokens().textSecondary,
                                      )}
                                    />
                                  }
                                >
                                  <Spinner
                                    size={12}
                                    color={themeColor(
                                      "settings-section-desc",
                                      tokens().textSecondary,
                                    )}
                                  />
                                </If>
                              </Button>
                            </If>

                            <If when={meta().canEdit && !isSteering()}>
                              <Button
                                testID={`solo-queue-edit-${idx()}`}
                                accessibilityLabel={trVars("newChat.pendingQueue.editAria", {
                                  index: idx() + 1,
                                })}
                                tooltip={beatriceTooltip(
                                  tr("newChat.pendingQueue.editAction"),
                                  undefined,
                                  "top",
                                )}
                                onPress={() => {
                                  editDraft.set(item().text);
                                  props.onBeginEdit(item());
                                }}
                                hoverStyle={{
                                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                                }}
                                style={iconBtnStyle()}
                              >
                                <Icon
                                  name="pencil"
                                  size={11}
                                  strokeWidth={2.25}
                                  color={themeColor("settings-section-desc", tokens().textSecondary)}
                                />
                              </Button>
                            </If>

                            <If when={!isSteering()}>
                              <Button
                                testID={`solo-queue-del-${idx()}`}
                                accessibilityLabel={trVars("newChat.pendingQueue.removeAria", {
                                  index: idx() + 1,
                                })}
                                tooltip={beatriceTooltip(
                                  tr("newChat.pendingQueue.removeAction"),
                                  undefined,
                                  "top",
                                )}
                                onPress={() => props.onRemove(item().id)}
                                hoverStyle={{
                                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                                }}
                                style={iconBtnStyle()}
                              >
                                <Icon
                                  name="trash-2"
                                  size={11}
                                  strokeWidth={2.25}
                                  color={themeColor("settings-section-desc", tokens().textSecondary)}
                                />
                              </Button>
                            </If>
                          </View>
                        </If>
                      </If>
                    </View>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        </If>

        {/* 3-column Footer: paused notice | show more/less | Continue sending pill */}
        <If when={slice().showFooter}>
          <View
            testID="solo-queue-footer"
            style={{
              width: "100%",
              borderTopWidth: 1,
              borderTopColor: themeColor("chat-input-border", tokens().borderSubtle),
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1.5"],
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
              <If when={props.paused()}>
                <Text
                  testID="solo-queue-paused-label"
                  style={{
                    fontSize: FONT.xs,
                    lineHeight: 14,
                    color: themeColor("warning-fg", tokens().warning),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {tr("newChat.pendingQueue.pausedFooter")}
                </Text>
              </If>
            </View>

            <View style={{ alignItems: "center", justifyContent: "center" }}>
              <If when={slice().hasCollapsibleTail}>
                <Button
                  testID="solo-queue-toggle-all"
                  accessibilityState={{ expanded: props.expanded() }}
                  onPress={props.onToggleExpanded}
                  hoverStyle={{
                    backgroundColor: themeColor("chat-input-chip-bg", tokens().surfaceHover),
                  }}
                  style={{
                    height: 20,
                    borderRadius: RADIUS.full,
                    paddingHorizontal: SPACE["2"],
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1"],
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      lineHeight: 14,
                      color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                    }}
                  >
                    {props.expanded()
                      ? tr("newChat.pendingQueue.showLess")
                      : trVars("newChat.pendingQueue.showMore", { count: slice().hiddenCount })}
                  </Text>
                  <Icon
                    name={props.expanded() ? "chevron-up" : "chevron-down"}
                    size={13}
                    color={themeColor("cmd-palette-item-meta", tokens().textTertiary)}
                  />
                </Button>
              </If>
            </View>

            <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
              <If when={props.paused()}>
                <Button
                  testID="solo-queue-pause-resume"
                  accessibilityLabel={tr("newChat.pendingQueue.resumeAria")}
                  onPress={props.onResume}
                  hoverStyle={{
                    backgroundColor: themeColor("chat-input-chip-bg", tokens().surfaceHover),
                  }}
                  style={{
                    height: 20,
                    minWidth: 64,
                    borderRadius: RADIUS.full,
                    borderWidth: 1,
                    borderColor: themeColor("chat-input-border", tokens().borderDefault),
                    backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                    paddingHorizontal: SPACE["2"],
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      lineHeight: 14,
                      color: themeColor("msg-assistant-text", tokens().textPrimary),
                    }}
                  >
                    {tr("newChat.pendingQueue.resumeAction")}
                  </Text>
                </Button>
              </If>
            </View>
          </View>
        </If>
      </View>
    </If>
  );
}
