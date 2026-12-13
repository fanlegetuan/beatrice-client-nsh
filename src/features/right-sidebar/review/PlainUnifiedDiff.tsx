/**
 * PlainUnifiedDiff — unified & split diff renderer with unmodified-line separators,
 * word-level inline diff highlights, word-wrap toggle, non-text kind notices, ImageDiffPreview
 * routing, and hover-revealed floating hunk action pills (Stage / Unstage / Revert).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/review/DiffViewer/PlainUnifiedDiff.tsx`
 */
import { createMotion, effect, reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { beatriceTooltip } from "../../../components/ui";
import { tr, trVars } from "../../../i18n";
import { themeShadow } from "../../../theme/elevation";
import { FONT, FONT_CODE, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { ImageDiffPreview } from "./ImageDiffPreview";
import {
  buildDiffRows,
  collectInlineDiffRanges,
  diffLineKey,
  DIFF_ROW_VIRTUAL_THRESHOLD,
  isPreviewableImageDiff,
  shouldVirtualizeDiffRows,
  splitInlineDiffSegments,
  type DiffRenderRow,
  type HunkActionAnchor,
  type InlineDiffRange,
  type ReviewDiffLine,
  type ReviewDiffViewMode,
  type ReviewFileDiff,
  type ReviewImagePreviewData,
  type SplitDiffCell,
} from "./reviewDiffModel";

/** Upstream `PlainUnifiedDiff.tsx:66,142,145`: `w-[3.5rem]` = 56px line-number gutter. */
const LINE_NUM_GUTTER_WIDTH = 56;

export interface HunkActionItem {
  label: string;
  disabled: boolean;
  disabledTooltip?: string;
  icon: "plus" | "minus" | "revert";
  isPending: (hunkIndex: number) => boolean;
  onClick: (hunkIndex: number) => void;
}

export interface PlainUnifiedDiffProps {
  diff: ReviewFileDiff;
  viewMode?: ReviewDiffViewMode;
  wordWrap?: boolean;
  wordDiff?: boolean;
  hunkActions?: readonly HunkActionItem[];
  loadImagePreview?: (diff: ReviewFileDiff) => Promise<ReviewImagePreviewData>;
  onOpenFile?: (diff: ReviewFileDiff) => void;
  testID?: string;
}

function linePrefix(type: ReviewDiffLine["type"]): string {
  if (type === "add") return "+";
  if (type === "delete") return "-";
  return " ";
}

function resolveLineColors(type: ReviewDiffLine["type"]) {
  const tokens = activeTheme().tokens;
  if (type === "add") {
    return {
      bg: themeColor("diff-add-bg", tokens.surfaceCard),
      fg: themeColor("diff-add-fg", tokens.success),
      emphasis: themeColor("diff-add-emphasis", tokens.accentSoft),
    };
  }
  if (type === "delete") {
    return {
      bg: themeColor("diff-del-bg", tokens.surfaceCard),
      fg: themeColor("diff-del-fg", tokens.destructive),
      emphasis: themeColor("diff-del-emphasis", tokens.accentSoft),
    };
  }
  return {
    bg: "transparent",
    fg: themeColor("text-primary", tokens.textPrimary),
    emphasis: "transparent",
  };
}

function HunkSeparator(props: { count: number }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="review-diff-hunk-separator"
      style={{
        minHeight: 20,
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: themeColor("surface", tokens().surfaceCard),
      }}
    >
      <View
        style={{
          width: LINE_NUM_GUTTER_WIDTH,
          flexShrink: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["2"],
        }}
      />
      <View
        style={{
          width: LINE_NUM_GUTTER_WIDTH,
          flexShrink: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["2"],
        }}
      />
      <Text
        style={{
          width: 20,
          flexShrink: 0,
          textAlign: "center",
          fontSize: FONT["11"],
          lineHeight: 20,
          color: themeColor("text-tertiary", tokens().textTertiary),
        }}
      >
        ⋯
      </Text>
      <Text
        style={{
          fontSize: FONT["11"],
          lineHeight: 20,
          color: themeColor("text-tertiary", tokens().textTertiary),
          paddingRight: SPACE["4"],
        }}
      >
        {trVars("rightSidebar.review.unmodifiedLines", { count: props.count })}
      </Text>
    </View>
  );
}

function HunkActionPill(props: {
  anchor?: HunkActionAnchor;
  hunkActions?: readonly HunkActionItem[];
  fileHovered: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const spinMotion = createMotion();

  const hasActions = () =>
    Boolean(
      props.anchor &&
        props.anchor.hunk.selectableLines.length > 0 &&
        props.hunkActions &&
        props.hunkActions.length > 0,
    );
  const hunkIndex = () => props.anchor?.hunk.index ?? 0;
  const hasPending = () =>
    hasActions() && (props.hunkActions ?? []).some((a) => a.isPending(hunkIndex()));
  const visible = () => props.fileHovered || hasPending();

  effect(() => {
    if (hasPending() && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  return (
    <If when={hasActions()}>
      <View
        testID={`review-hunk-actions-${hunkIndex()}`}
        style={{
          position: "absolute",
          right: SPACE["2"],
          bottom: 3,
          zIndex: 20,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
          padding: SPACE["1"],
          borderRadius: RADIUS.full,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          boxShadow: themeShadow("menu"),
          opacity: visible() ? 1 : 0,
          pointerEvents: visible() ? "auto" : "none",
        }}
      >
        <Each of={props.hunkActions ?? []} key={(a) => a.label}>
          {(action) => {
            const pending = () => action().isPending(hunkIndex());
            const iconName = () =>
              action().icon === "plus"
                ? "plus"
                : action().icon === "minus"
                  ? "minus"
                  : "undo-2";
            return (
              <Button
                testID={`review-hunk-action-${action().icon}-${hunkIndex()}`}
                disabled={action().disabled || pending()}
                accessibilityLabel={action().label}
                tooltip={beatriceTooltip(
                  action().disabled && action().disabledTooltip
                    ? action().disabledTooltip!
                    : action().label,
                  undefined,
                  "top",
                )}
                onPress={() => action().onClick(hunkIndex())}
                hoverStyle={{
                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                }}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: RADIUS.full,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: action().disabled || pending() ? 0.5 : 1,
                }}
              >
                <If
                  when={pending()}
                  else={
                    <Icon
                      name={iconName()}
                      size={11}
                      color={themeColor("text-primary", tokens().textPrimary)}
                    />
                  }
                >
                  <View style={{ ...spinMotion.style }}>
                    <Icon
                      name="loader-circle"
                      size={11}
                      color={themeColor("text-primary", tokens().textPrimary)}
                    />
                  </View>
                </If>
              </Button>
            );
          }}
        </Each>
      </View>
    </If>
  );
}

function CodeLineText(props: {
  line: ReviewDiffLine;
  inlineRanges?: readonly InlineDiffRange[];
  wordWrap: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const colors = () => resolveLineColors(props.line.type);
  const segments = () =>
    props.line.type !== "context" && props.inlineRanges && props.inlineRanges.length > 0
      ? splitInlineDiffSegments(props.line.content, props.inlineRanges)
      : null;

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        flexDirection: "row",
        flexWrap: props.wordWrap ? "wrap" : "nowrap",
        alignItems: "center",
        paddingRight: SPACE["3"],
      }}
    >
      <If
        when={Boolean(segments())}
        else={
          <Text
            style={{
              fontFamily: FONT_CODE,
              fontSize: FONT["11"],
              lineHeight: 20,
              color: colors().fg,
              flexShrink: props.wordWrap ? 1 : 0,
            }}
          >
            {props.line.content}
          </Text>
        }
      >
        <Each of={segments() ?? []} key={(seg, idx) => `${idx}-${seg.highlighted ? 1 : 0}`}>
          {(seg) => (
            <View
              style={{
                borderRadius: seg().highlighted ? 2 : 0,
                backgroundColor: seg().highlighted ? colors().emphasis : "transparent",
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_CODE,
                  fontSize: FONT["11"],
                  lineHeight: 20,
                  color: colors().fg,
                }}
              >
                {seg().text}
              </Text>
            </View>
          )}
        </Each>
      </If>

      <If when={props.line.noTrailingNewLine}>
        <Text
          style={{
            marginLeft: SPACE["2"],
            fontFamily: FONT_CODE,
            fontSize: FONT["11"],
            lineHeight: 20,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {tr("rightSidebar.review.noNewlineAtEof")}
        </Text>
      </If>
    </View>
  );
}

function UnifiedLineRow(props: {
  line: ReviewDiffLine;
  inlineRanges?: readonly InlineDiffRange[];
  wordWrap: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const colors = () => resolveLineColors(props.line.type);
  return (
    <View
      style={{
        minHeight: 20,
        width: "100%",
        flexDirection: "row",
        alignItems: "flex-start",
        backgroundColor: colors().bg,
      }}
    >
      <Text
        style={{
          width: LINE_NUM_GUTTER_WIDTH,
          flexShrink: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["2"],
          textAlign: "right",
          fontFamily: FONT_CODE,
          fontSize: FONT["11"],
          lineHeight: 20,
          color: themeColor("diff-line-num", tokens().textTertiary),
        }}
      >
        {props.line.oldLineNumber !== null ? String(props.line.oldLineNumber) : ""}
      </Text>
      <Text
        style={{
          width: LINE_NUM_GUTTER_WIDTH,
          flexShrink: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["2"],
          textAlign: "right",
          fontFamily: FONT_CODE,
          fontSize: FONT["11"],
          lineHeight: 20,
          color: themeColor("diff-line-num", tokens().textTertiary),
        }}
      >
        {props.line.newLineNumber !== null ? String(props.line.newLineNumber) : ""}
      </Text>
      <Text
        style={{
          width: 20,
          flexShrink: 0,
          textAlign: "center",
          fontFamily: FONT_CODE,
          fontSize: FONT["11"],
          lineHeight: 20,
          color: colors().fg,
        }}
      >
        {linePrefix(props.line.type)}
      </Text>
      <CodeLineText
        line={props.line}
        inlineRanges={props.inlineRanges}
        wordWrap={props.wordWrap}
      />
    </View>
  );
}

function SplitCellView(props: {
  cell: SplitDiffCell | null;
  side: "left" | "right";
  inlineRanges?: readonly InlineDiffRange[];
  wordWrap: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const line = () => props.cell?.line ?? null;
  const bg = () =>
    line()
      ? resolveLineColors(line()!.type).bg
      : themeColor("surface", tokens().surfaceCard);
  const fg = () =>
    line()
      ? resolveLineColors(line()!.type).fg
      : themeColor("text-tertiary", tokens().textTertiary);
  const lineNo = () => {
    const l = line();
    if (!l) return "";
    const n = props.side === "left" ? l.oldLineNumber : l.newLineNumber;
    return n !== null ? String(n) : "";
  };

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        flexDirection: "row",
        alignItems: "flex-start",
        borderRightWidth: props.side === "left" ? 1 : 0,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: bg(),
      }}
    >
      <Text
        style={{
          width: LINE_NUM_GUTTER_WIDTH,
          flexShrink: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["2"],
          textAlign: "right",
          fontFamily: FONT_CODE,
          fontSize: FONT["11"],
          lineHeight: 20,
          color: themeColor("diff-line-num", tokens().textTertiary),
        }}
      >
        {lineNo()}
      </Text>
      <Text
        style={{
          width: 20,
          flexShrink: 0,
          textAlign: "center",
          fontFamily: FONT_CODE,
          fontSize: FONT["11"],
          lineHeight: 20,
          color: fg(),
        }}
      >
        {line() ? linePrefix(line()!.type) : ""}
      </Text>
      <If when={Boolean(line())}>
        <If
          when={!props.wordWrap}
          else={
            <CodeLineText
              line={line()!}
              inlineRanges={props.inlineRanges}
              wordWrap={props.wordWrap}
            />
          }
        >
          <Scroll horizontal style={{ flex: 1, minWidth: 0 }}>
            <CodeLineText
              line={line()!}
              inlineRanges={props.inlineRanges}
              wordWrap={false}
            />
          </Scroll>
        </If>
      </If>
    </View>
  );
}

export function PlainUnifiedDiff(props: PlainUnifiedDiffProps) {
  const tokens = () => activeTheme().tokens;
  const fileHovered = signal(false);
  const visibleLimit = signal(DIFF_ROW_VIRTUAL_THRESHOLD);

  const viewMode = (): ReviewDiffViewMode => props.viewMode ?? "unified";
  const wordWrap = () => Boolean(props.wordWrap);
  const wordDiff = () => props.wordDiff !== false;

  // Reset pagination window whenever the diff identity or layout mode changes.
  effect(() => {
    props.diff.id;
    viewMode();
    visibleLimit.set(DIFF_ROW_VIRTUAL_THRESHOLD);
  });

  const isImagePreview = () =>
    props.diff.kind !== "text" &&
    Boolean(props.loadImagePreview) &&
    isPreviewableImageDiff(props.diff);
  const isNonTextNotice = () => props.diff.kind !== "text" && !isImagePreview();
  const isEmptyHunks = () => props.diff.kind === "text" && props.diff.hunks.length === 0;

  const statusLabel = () => {
    const kind = props.diff.kind;
    return tr(`rightSidebar.review.status.${kind}`, kind);
  };
  const noticeText = () => {
    const kind = props.diff.kind;
    if (kind === "unrenderable") {
      return props.diff.error ?? tr("rightSidebar.review.kindNotice.unrenderable");
    }
    return tr(`rightSidebar.review.kindNotice.${kind}`, statusLabel());
  };

  const rows = (): DiffRenderRow[] =>
    props.diff.kind === "text" && props.diff.hunks.length > 0
      ? buildDiffRows(props.diff.hunks, viewMode())
      : [];

  const inlineDiffs = () =>
    wordDiff() && props.diff.kind === "text" && props.diff.hunks.length > 0
      ? collectInlineDiffRanges(props.diff.hunks)
      : new Map<string, InlineDiffRange[]>();

  const isVirtualized = () => shouldVirtualizeDiffRows(rows().length);
  const visibleRows = () =>
    isVirtualized() ? rows().slice(0, visibleLimit()) : rows();
  const remainingRows = () => Math.max(0, rows().length - visibleRows().length);

  const renderRows = () => (
    <View style={{ minWidth: "100%" }}>
      <Each of={visibleRows()} key={(row) => `${props.diff.id}-${row.key}`}>
        {(row) => (
          <View style={{ minWidth: 0 }}>
            <If when={row().type === "separator"}>
              <HunkSeparator
                count={(() => {
                  const cur = row();
                  return cur.type === "separator" ? cur.count : 0;
                })()}
              />
            </If>
            <If when={row().type === "line"}>
              <View style={{ position: "relative" }}>
                {(() => {
                  const lineItem = () => {
                    const cur = row();
                    return cur.type === "line" ? cur : null;
                  };
                  return (
                    <If when={Boolean(lineItem())}>
                      <View style={{ position: "relative" }}>
                        <UnifiedLineRow
                          line={lineItem()!.line}
                          inlineRanges={inlineDiffs().get(
                            diffLineKey(lineItem()!.hunk.index, lineItem()!.originalLineIndex),
                          )}
                          wordWrap={wordWrap()}
                        />
                        <HunkActionPill
                          anchor={lineItem()!.hunkActionAnchor}
                          hunkActions={props.hunkActions}
                          fileHovered={fileHovered()}
                        />
                      </View>
                    </If>
                  );
                })()}
              </View>
            </If>
            <If when={row().type === "split-line"}>
              {(() => {
                const splitItem = () => {
                  const cur = row();
                  return cur.type === "split-line" ? cur : null;
                };
                return (
                  <If when={Boolean(splitItem())}>
                    <View style={{ position: "relative" }}>
                      <View style={{ flexDirection: "row", minHeight: 20, width: "100%" }}>
                        <SplitCellView
                          cell={splitItem()!.left}
                          side="left"
                          inlineRanges={
                            splitItem()!.left
                              ? inlineDiffs().get(
                                  diffLineKey(
                                    splitItem()!.hunk.index,
                                    splitItem()!.left!.originalLineIndex,
                                  ),
                                )
                              : undefined
                          }
                          wordWrap={wordWrap()}
                        />
                        <SplitCellView
                          cell={splitItem()!.right}
                          side="right"
                          inlineRanges={
                            splitItem()!.right
                              ? inlineDiffs().get(
                                  diffLineKey(
                                    splitItem()!.hunk.index,
                                    splitItem()!.right!.originalLineIndex,
                                  ),
                                )
                              : undefined
                          }
                          wordWrap={wordWrap()}
                        />
                      </View>
                      <HunkActionPill
                        anchor={splitItem()!.hunkActionAnchor}
                        hunkActions={props.hunkActions}
                        fileHovered={fileHovered()}
                      />
                    </View>
                  </If>
                );
              })()}
            </If>
          </View>
        )}
      </Each>

      <If when={remainingRows() > 0}>
        <Button
          testID="review-diff-show-more-rows"
          onPress={() => visibleLimit.update((n) => n + DIFF_ROW_VIRTUAL_THRESHOLD)}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            paddingVertical: SPACE["2"],
            alignItems: "center",
            borderTopWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
          }}
        >
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: "500",
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {trVars("rightSidebar.review.showMoreLines", { count: remainingRows() })}
          </Text>
        </Button>
      </If>
    </View>
  );

  return (
    <View style={{ minWidth: 0 }}>
      {/* Upstream PlainUnifiedDiff.tsx:399-407: non-text previewable raster images route to ImageDiffPreview. */}
      <If when={isImagePreview()}>
        <ImageDiffPreview
          diff={props.diff}
          loadImagePreview={props.loadImagePreview!}
        />
      </If>

      {/* Upstream PlainUnifiedDiff.tsx:409-432: non-text kind notice card (+ Open file on too-large). */}
      <If when={isNonTextNotice()}>
        <View
          testID={props.testID ?? "review-diff-kind-notice"}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
          }}
        >
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT.xs,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {`${statusLabel()}  ${noticeText()}`}
          </Text>
          <If when={props.diff.kind === "too-large" && Boolean(props.onOpenFile)}>
            <Button
              testID="review-diff-open-file-btn"
              onPress={() => props.onOpenFile?.(props.diff)}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                height: 24,
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Icon
                name="external-link"
                size={12}
                color={themeColor("text-primary", tokens().textPrimary)}
              />
              <Text
                style={{
                  fontSize: FONT["11"],
                  fontWeight: "500",
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("rightSidebar.review.openFile")}
              </Text>
            </Button>
          </If>
        </View>
      </If>

      <If when={isEmptyHunks()}>
        <View
          testID={props.testID ?? "review-diff-no-hunks"}
          style={{
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("rightSidebar.review.noRenderableDiff")}
          </Text>
        </View>
      </If>

      <If when={!isImagePreview() && !isNonTextNotice() && !isEmptyHunks()}>
        <View
          testID={props.testID ?? "review-plain-unified-diff"}
          onMouseEnter={() => fileHovered.set(true)}
          onMouseLeave={() => fileHovered.set(false)}
          style={{
            minWidth: 0,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            overflow: "hidden",
          }}
        >
          <If when={!wordWrap() && viewMode() === "unified"} else={renderRows()}>
            <Scroll horizontal style={{ width: "100%" }}>
              {renderRows()}
            </Scroll>
          </If>
        </View>
      </If>
    </View>
  );
}
