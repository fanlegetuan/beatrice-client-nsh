/**
 * PlanViewerCard — 4-state Plan Review viewer above PlanActionCard.
 *
 * Ported from upstream `components/new-chat/PlanViewerCard.tsx`:
 *   - Shared card frame: `maxWidth: 914`, `RADIUS.xl` (12px), `1px solid plan-card-border`,
 *     `plan-card-bg` background.
 *   - `minimized`: 44px bar with `plan-min-title` + `+` restore (returns to `lastExpandedState`)
 *     + optional `X` cancel (`Esc`).
 *   - `expanded` (380px) / `half` (280px): 44px header (`plan-header-divider`) with title + hint +
 *     4-button toolbar (`Pencil`, `Minus`, `Maximize2`/`Minimize2`, `X`) over a two-column body:
 *     180px Outline (`plan-outline-*`, click-to-highlight, level >= 3 indented 16px) + Content
 *     (`plan-content-bg`, `px-[28px] py-[20px]`, `<MarkdownRenderer>`).
 *   - `edit`: full single-column Markdown source `<Editor>` (`plan-content-bg`) + inline saveError
 *     row (`error-fg`, cleared on next edit or leaving edit mode).
 */
import { effect, Scroll, signal, Text, View, type ScrollRef } from "nsh";
import { Button, Editor } from "nsh/base";
import { tr, trVars } from "../../i18n";
import type { PlanViewerState } from "../../state/soloInteractionStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { MarkdownRenderer } from "../chat/MarkdownRenderer";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  extractPlanOutlineEntries,
  nextPlanEditToggleState,
  nextPlanHeightToggleState,
} from "./goalPlanModel";

export interface PlanViewerCardProps {
  plan: () => string;
  viewerState: () => PlanViewerState;
  lastExpandedState: () => "expanded" | "half" | "edit";
  onStateChange: (next: PlanViewerState) => void;
  onPlanContentChange?: (nextContent: string, onWriteError?: (message: string) => void) => void;
  onCancel?: () => void;
  testID?: string;
}

function ToolbarIconButton(props: {
  testID: string;
  icon: IconName;
  label: string;
  active?: boolean;
  iconSize?: number;
  iconColorKey?: "plan-toolbar-btn-icon" | "plan-min-icon";
  onPress: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const hoverBg = () => themeColor("plan-toolbar-btn-hover-bg", tokens().surfaceHover);
  const iconColor = () =>
    themeColor(props.iconColorKey ?? "plan-toolbar-btn-icon", tokens().textSecondary);

  return (
    <Button
      testID={props.testID}
      accessibilityLabel={props.label}
      tooltip={beatriceTooltip(props.label, undefined, "top")}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: hoverBg() }}
      style={{
        width: SPACE["7"],
        height: SPACE["7"],
        borderRadius: RADIUS.md,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.active ? hoverBg() : "transparent",
        flexShrink: 0,
      }}
    >
      <Icon name={props.icon} size={props.iconSize ?? 14} color={iconColor()} />
    </Button>
  );
}

export function PlanViewerCard(props: PlanViewerCardProps) {
  const tokens = () => activeTheme().tokens;
  const saveError = signal<string | null>(null);
  const activeAnchor = signal<string | null>(null);
  let contentScrollRef: ScrollRef | null = null;
  let viewportHeight = 236;
  let contentHeight = 0;

  // Clear inline save error when leaving edit mode (upstream PlanViewerCard.tsx:118-120).
  effect(() => {
    if (props.viewerState() !== "edit" && saveError() !== null) {
      saveError.set(null);
    }
  });

  const isMinimized = () => props.viewerState() === "minimized";
  const isEdit = () => props.viewerState() === "edit";
  const isHalf = () => props.viewerState() === "half";
  const outline = () => extractPlanOutlineEntries(props.plan());

  const hintText = () =>
    isEdit() ? tr("newChat.planReview.hintEditMode") : tr("newChat.planReview.hintSelect");

  const cardBg = () => themeColor("plan-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("plan-card-border", tokens().borderDefault);
  const headerDivider = () => themeColor("plan-header-divider", tokens().borderSubtle);
  const contentBg = () => themeColor("plan-content-bg", tokens().surfaceCard);
  const editBodyColor = () => themeColor("plan-edit-body", tokens().textPrimary);

  function handleSelectOutline(id: string, lineRatio: number): void {
    activeAnchor.set(id);
    if (!contentScrollRef) return;
    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const targetY = maxScroll > 0 ? Math.round(maxScroll * Math.max(0, Math.min(1, lineRatio))) : 0;
    contentScrollRef.scrollTo({ y: targetY, animated: true });
  }

  return (
    <View
      testID={props.testID ?? "solo-plan-viewer-card"}
      style={{
        width: "100%",
        maxWidth: 914,
        alignSelf: "center",
        // Upstream PlanViewerCard.tsx:215-217: total card height is 280px in half, 424px in expanded/edit.
        height: isMinimized() ? undefined : isHalf() ? 280 : 424,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: cardBorder(),
        backgroundColor: cardBg(),
        overflow: "hidden",
      }}
    >
      <If
        when={isMinimized()}
        else={
          <View style={{ flex: 1, minHeight: 0 }}>
            {/* Header (44px, pl-20 pr-10 so 16px icons share PlanActionCard's right baseline) */}
            <View
              style={{
                height: 44,
                flexShrink: 0,
                paddingLeft: SPACE["5"],
                paddingRight: SPACE["2.5"],
                borderBottomWidth: 1,
                borderBottomColor: headerDivider(),
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: SPACE["2"],
              }}
            >
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["3"],
                }}
              >
                <Text
                  style={{
                    flexShrink: 0,
                    fontSize: FONT.sm,
                    fontWeight: WEIGHT.semibold,
                    color: themeColor("plan-header-title", tokens().textPrimary),
                  }}
                >
                  {tr("newChat.planReview.title")}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: FONT.xs,
                    fontWeight: WEIGHT.normal,
                    color: themeColor("plan-header-hint", tokens().textTertiary),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {hintText()}
                </Text>
              </View>

              {/* Toolbar: Edit / Minimize / Expand-Half / Cancel */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
                <ToolbarIconButton
                  testID={isEdit() ? "solo-plan-mode-expanded" : "solo-plan-mode-edit"}
                  icon="pencil"
                  label={
                    isEdit()
                      ? tr("newChat.planReview.toolbar.exitEdit")
                      : tr("newChat.planReview.toolbar.edit")
                  }
                  active={isEdit()}
                  onPress={() => props.onStateChange(nextPlanEditToggleState(props.viewerState()))}
                />
                <ToolbarIconButton
                  testID="solo-plan-mode-minimized"
                  icon="minus"
                  label={tr("newChat.planReview.toolbar.minimize")}
                  onPress={() => props.onStateChange("minimized")}
                />
                <ToolbarIconButton
                  testID={isHalf() ? "solo-plan-mode-expanded" : "solo-plan-mode-half"}
                  icon={isHalf() ? "maximize-2" : "minimize-2"}
                  label={
                    isHalf()
                      ? tr("newChat.planReview.toolbar.expand")
                      : tr("newChat.planReview.toolbar.collapseHalf")
                  }
                  onPress={() => props.onStateChange(nextPlanHeightToggleState(props.viewerState()))}
                />
                <If when={Boolean(props.onCancel)}>
                  <ToolbarIconButton
                    testID="solo-plan-cancel-btn"
                    icon="x"
                    label={`${tr("newChat.planReview.cancel")} (Esc)`}
                    onPress={() => props.onCancel?.()}
                  />
                </If>
              </View>
            </View>

            {/* Body */}
            <If
              when={isEdit()}
              else={
                <View
                  style={{
                    flex: 1,
                    minHeight: 0,
                    flexDirection: "row",
                    overflow: "hidden",
                  }}
                >
                  {/* Outline Column — 180px (upstream PlanViewerCard.tsx:343-383) */}
                  <View
                    testID="solo-plan-outline"
                    style={{
                      width: 180,
                      flexShrink: 0,
                      borderRightWidth: 1,
                      borderRightColor: themeColor("plan-outline-border", tokens().borderSubtle),
                      backgroundColor: themeColor("plan-outline-bg", tokens().surfaceCard),
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["4"],
                      gap: SPACE["0.5"],
                    }}
                  >
                    <View style={{ paddingBottom: SPACE["1"] }}>
                      <Text
                        style={{
                          fontSize: FONT.xs,
                          fontWeight: WEIGHT.semibold,
                          color: themeColor("plan-outline-label", tokens().textTertiary),
                        }}
                      >
                        {tr("newChat.planReview.outlineLabel")}
                      </Text>
                    </View>
                    <Scroll style={{ flex: 1, minHeight: 0 }}>
                      <If
                        when={outline().length > 0}
                        else={
                          <View style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1.5"] }}>
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: themeColor("plan-outline-item-text", tokens().textTertiary),
                              }}
                            >
                              {tr("newChat.planReview.outlineEmpty")}
                            </Text>
                          </View>
                        }
                      >
                        <View style={{ gap: SPACE["0.5"] }}>
                          <Each of={outline()} key={(entry) => entry.id}>
                            {(entry) => {
                              const isActive = () => activeAnchor() === entry().id;
                              return (
                                <Button
                                  testID={`solo-plan-outline-${entry().id}`}
                                  onPress={() => handleSelectOutline(entry().id, entry().lineRatio)}
                                  hoverStyle={{
                                    backgroundColor: themeColor(
                                      "plan-outline-active-bg",
                                      tokens().surfaceHover,
                                    ),
                                  }}
                                  style={{
                                    width: "100%",
                                    borderRadius: RADIUS.md,
                                    paddingVertical: SPACE["1.5"],
                                    paddingRight: SPACE["2"],
                                    paddingLeft: entry().level >= 3 ? SPACE["4"] : SPACE["2"],
                                    backgroundColor: isActive()
                                      ? themeColor("plan-outline-active-bg", tokens().surfaceHover)
                                      : "transparent",
                                    alignItems: "flex-start",
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: FONT.xs,
                                      fontWeight: isActive() ? WEIGHT.medium : WEIGHT.normal,
                                      color: isActive()
                                        ? themeColor("plan-outline-active-text", tokens().textPrimary)
                                        : themeColor("plan-outline-item-text", tokens().textSecondary),
                                      numberOfLines: 1,
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    {entry().label}
                                  </Text>
                                </Button>
                              );
                            }}
                          </Each>
                        </View>
                      </If>
                    </Scroll>
                  </View>

                  {/* Content Column */}
                  <Scroll
                    ref={(el) => {
                      contentScrollRef = el;
                    }}
                    onLayout={({ bounds }) => {
                      if (bounds.size.height > 0) viewportHeight = bounds.size.height;
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 0,
                      backgroundColor: contentBg(),
                    }}
                    contentStyle={{
                      paddingHorizontal: SPACE["7"],
                      paddingVertical: SPACE["5"],
                    }}
                  >
                    <View
                      onLayout={({ bounds }) => {
                        contentHeight = bounds.size.height;
                      }}
                    >
                      <MarkdownRenderer testID="solo-plan-markdown" content={props.plan()} />
                    </View>
                  </Scroll>
                </View>
              }
            >
              {/* Edit Body: single-column Markdown source (upstream PlanViewerCard.tsx:304-326) */}
              <View
                style={{
                  flex: 1,
                  minHeight: 0,
                  backgroundColor: contentBg(),
                  overflow: "hidden",
                }}
              >
                <View style={{ flex: 1, minHeight: 0 }}>
                  <Editor
                    testID="solo-plan-editor"
                    value={props.plan()}
                    language="markdown"
                    softWrap
                    autoFocus
                    lineNumbers={false}
                    folding={false}
                    activeLine={false}
                    indentGuides={false}
                    fontSize={FONT["13"]}
                    lineHeight={22}
                    accessibilityLabel={tr("newChat.planReview.toolbar.edit")}
                    onChange={({ value }) => {
                      if (saveError() !== null) saveError.set(null);
                      props.onPlanContentChange?.(value, (msg) => saveError.set(msg));
                    }}
                    styles={{
                      content: {
                        paddingHorizontal: SPACE["7"],
                        paddingVertical: SPACE["5"],
                        backgroundColor: contentBg(),
                        color: editBodyColor(),
                      },
                      line: {
                        color: editBodyColor(),
                      },
                      caret: {
                        backgroundColor: editBodyColor(),
                      },
                    }}
                    style={{ flex: 1, backgroundColor: contentBg() }}
                  />
                </View>
                <If when={Boolean(saveError())}>
                  <View
                    testID="solo-plan-save-error"
                    style={{
                      borderTopWidth: 1,
                      borderTopColor: headerDivider(),
                      backgroundColor: contentBg(),
                      paddingHorizontal: SPACE["7"],
                      paddingVertical: SPACE["2"],
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        color: themeColor("error-fg", tokens().destructive),
                      }}
                    >
                      {trVars("newChat.planReview.saveFailed", { message: saveError() ?? "" })}
                    </Text>
                  </View>
                </If>
              </View>
            </If>
          </View>
        }
      >
        {/* Minimized 44px Bar */}
        <View
          testID="solo-plan-minimized-bar"
          style={{
            height: 44,
            paddingLeft: SPACE["5"],
            paddingRight: SPACE["2.5"],
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              fontSize: FONT.sm,
              fontWeight: WEIGHT.semibold,
              color: themeColor("plan-min-title", tokens().textPrimary),
            }}
          >
            {tr("newChat.planReview.title")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
            <ToolbarIconButton
              testID="solo-plan-mode-restore"
              icon="plus"
              iconSize={16}
              iconColorKey="plan-min-icon"
              label={tr("newChat.planReview.restoreAria")}
              onPress={() => props.onStateChange(props.lastExpandedState())}
            />
            <If when={Boolean(props.onCancel)}>
              <ToolbarIconButton
                testID="solo-plan-cancel-btn"
                icon="x"
                label={`${tr("newChat.planReview.cancel")} (Esc)`}
                onPress={() => props.onCancel?.()}
              />
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}
