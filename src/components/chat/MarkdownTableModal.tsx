/**
 * MarkdownTable expand trigger button + fullscreen interactive table modal
 * (column sort, row filter, Copy as Markdown, Copy as CSV).
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/MarkdownTable.tsx
 *   - client/apps/desktop/src/renderer/lib/compareCells.ts
 */
import { Clipboard, Scroll, Text, View, computed, effect, signal } from "nsh";
import { Button, Input, type TextViewTable } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  activeMarkdownTableModal,
  closeMarkdownTableModal,
  openMarkdownTableModal,
} from "../../state/markdownTableModalStore";
import { lightboxOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import {
  filterAndSortRowIndexes,
  nextTableSort,
  normalizeTextViewTable,
  tableToCsv,
  tableToMarkdown,
  type TableSortState,
} from "./markdownTableModel";

/** Upstream MarkdownTable.tsx:117 copy check feedback duration. */
const COPY_RESET_MS = 2000;

/** Compact top-right trigger bar rendered above each Markdown table via `TextView.renderTableActions`. */
export function MarkdownTableExpandAction(props: { table: TextViewTable }) {
  const tokens = () => activeTheme().tokens;
  const borderColor = () => themeColor("msg-code-block-border", tokens().borderDefault);
  const bgColor = () => themeColor("msg-code-block-bg", tokens().surfaceCard);
  const toolFg = () => themeColor("msg-tool-text", tokens().textSecondary);
  const hoverBg = () => themeColor("cmd-palette-item-hover", tokens().surfaceHover);

  return (
    <View
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-end",
        marginBottom: SPACE["1"],
      }}
    >
      <Button
        testID="markdown-table-expand-btn"
        onPress={() => openMarkdownTableModal(normalizeTextViewTable(props.table))}
        tooltip={beatriceTooltip(tr("chat.markdownTable.expand"))}
        hoverStyle={{ backgroundColor: hoverBg() }}
        style={{
          width: SPACE["7"],
          height: SPACE["7"],
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: borderColor(),
          backgroundColor: bgColor(),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="maximize-2" size={14} color={toolFg()} />
      </Button>
    </View>
  );
}

/** Root overlay modal for expanded GFM Markdown tables (mounted once in AppShell). */
export function MarkdownTableModal() {
  const tokens = () => activeTheme().tokens;
  const model = () => activeMarkdownTableModal();
  const sort = signal<TableSortState>(null);
  const filter = signal("");
  const copied = signal<"markdown" | "csv" | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  // Reset modal local state whenever a new table opens or modal closes.
  effect(() => {
    void model();
    sort.set(null);
    filter.set("");
    copied.set(null);
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
  });

  effect(() => () => {
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
  });

  const shownIndexes = computed(() => {
    const m = model();
    if (!m) return [];
    return filterAndSortRowIndexes(m.rowText, sort(), filter());
  });

  async function handleCopy(kind: "markdown" | "csv"): Promise<void> {
    const m = model();
    if (!m) return;
    const text =
      kind === "csv"
        ? tableToCsv(m.headerText, m.rowText)
        : tableToMarkdown(m.headerText, m.rowText);
    try {
      await Clipboard.writeText(text);
      copied.set(kind);
      if (copyTimer !== null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        if (copied() === kind) copied.set(null);
        copyTimer = null;
      }, COPY_RESET_MS);
    } catch (err) {
      reportSilentError("components.chat.MarkdownTableModal", err);
      showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
    }
  }

  const bgColor = () => themeColor("background", tokens().surfaceCard);
  const borderColor = () => themeColor("msg-code-block-border", tokens().borderDefault);
  const tableBorder = () => themeColor("msg-table-border", tokens().borderSubtle);
  const headerBg = () => themeColor("msg-table-header-bg", tokens().surfaceElevated);
  const toolFg = () => themeColor("msg-tool-text", tokens().textSecondary);
  const hoverBg = () => themeColor("cmd-palette-item-hover", tokens().surfaceHover);
  const textFg = () => themeColor("msg-assistant-text", tokens().textPrimary);

  const actionBtnStyle = () => ({
    height: SPACE["7"],
    paddingHorizontal: SPACE["2"],
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: borderColor(),
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: SPACE["1"],
  });

  return (
    <If when={model()}>
      {(m) => (
        <View
          testID="markdown-table-modal"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 85,
            backgroundColor: lightboxOverlayColor(),
            alignItems: "center",
            justifyContent: "center",
            padding: SPACE["8"],
          }}
        >
          {/* Backdrop click-to-close layer */}
          <Button
            testID="markdown-table-backdrop"
            onPress={closeMarkdownTableModal}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "transparent",
            }}
          >
            <View />
          </Button>

          {/* Dialog surface: upstream w-[min(72rem,calc(100vw-4rem))] h-[min(85vh,56rem)] rounded-xl */}
          <View
            testID="markdown-table-dialog"
            style={{
              width: "100%",
              maxWidth: 1152,
              height: "85%",
              maxHeight: 896,
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: borderColor(),
              backgroundColor: bgColor(),
              boxShadow: themeShadow("menu"),
              overflow: "hidden",
              flexDirection: "column",
            }}
          >
            {/* Header bar: upstream py-2 pl-4 pr-2 gap-2 border-b */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["2"],
                paddingVertical: SPACE["2"],
                paddingLeft: SPACE["4"],
                paddingRight: SPACE["2"],
                borderBottomWidth: 1,
                borderBottomColor: borderColor(),
              }}
            >
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.medium,
                  color: textFg(),
                }}
              >
                {tr("chat.markdownTable.title")}
              </Text>

              {/* Search input box: upstream w-56 (224px) h-7 (28px) */}
              <View
                style={{
                  width: 224,
                  height: SPACE["7"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: borderColor(),
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: SPACE["2"],
                  gap: SPACE["1.5"],
                }}
              >
                <Icon name="search" size={14} color={toolFg()} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Input
                    testID="markdown-table-filter-input"
                    value={filter()}
                    placeholder={tr("chat.markdownTable.filter")}
                    onChange={({ value }) => filter.set(value)}
                    style={{
                      fontSize: FONT.xs,
                      color: textFg(),
                      backgroundColor: "transparent",
                      borderWidth: 0,
                      paddingHorizontal: 0,
                      paddingVertical: 0,
                      height: SPACE["6"],
                    }}
                  />
                </View>
                <If when={filter().length > 0}>
                  <Button
                    testID="markdown-table-clear-filter-btn"
                    onPress={() => filter.set("")}
                    tooltip={beatriceTooltip(tr("chat.markdownTable.clearFilter"))}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: RADIUS.sm,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="x" size={12} color={toolFg()} />
                  </Button>
                </If>
              </View>

              <Button
                testID="markdown-table-copy-md-btn"
                onPress={() => void handleCopy("markdown")}
                hoverStyle={{ backgroundColor: hoverBg() }}
                style={actionBtnStyle()}
              >
                <Icon
                  name={copied() === "markdown" ? "check" : "copy"}
                  size={14}
                  color={textFg()}
                />
                <Text style={{ fontSize: FONT.xs, color: textFg() }}>
                  {tr("chat.markdownTable.copyMarkdown")}
                </Text>
              </Button>

              <Button
                testID="markdown-table-copy-csv-btn"
                onPress={() => void handleCopy("csv")}
                hoverStyle={{ backgroundColor: hoverBg() }}
                style={actionBtnStyle()}
              >
                <Icon
                  name={copied() === "csv" ? "check" : "copy"}
                  size={14}
                  color={textFg()}
                />
                <Text style={{ fontSize: FONT.xs, color: textFg() }}>
                  {tr("chat.markdownTable.copyCsv")}
                </Text>
              </Button>

              <Button
                testID="markdown-table-close-btn"
                onPress={closeMarkdownTableModal}
                tooltip={beatriceTooltip(tr("chat.markdownTable.close"))}
                hoverStyle={{ backgroundColor: hoverBg() }}
                style={{
                  width: SPACE["7"],
                  height: SPACE["7"],
                  borderRadius: RADIUS.md,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="x" size={16} color={textFg()} />
              </Button>
            </View>

            {/* Scrollable table grid: outer horizontal Scroll keeps pinned header aligned with vertical Scroll body */}
            <Scroll
              horizontal
              style={{ flex: 1, minHeight: 0, width: "100%" }}
              contentStyle={{ flexGrow: 1, minHeight: "100%" }}
            >
              <View
                testID="markdown-table-expanded"
                style={{
                  minWidth: Math.max(SPACE["12"] + m().headerText.length * 140, 1),
                  width: "100%",
                  flex: 1,
                  minHeight: 0,
                  flexDirection: "column",
                }}
              >
                {/* Sticky header row (stays fixed while body scrolls vertically) */}
                <View
                  testID="markdown-table-sticky-header"
                  style={{
                    flexDirection: "row",
                    backgroundColor: headerBg(),
                    borderBottomWidth: 1,
                    borderBottomColor: tableBorder(),
                    flexShrink: 0,
                  }}
                >
                  <View
                    style={{
                      width: SPACE["12"],
                      flexShrink: 0,
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["2"],
                      borderRightWidth: 1,
                      borderRightColor: tableBorder(),
                      alignItems: "flex-end",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.sm,
                        fontWeight: WEIGHT.medium,
                        color: textFg(),
                      }}
                    >
                      #
                    </Text>
                  </View>
                  <Each of={m().headerText} key={(_, idx) => `th-${idx}`}>
                    {(title, colIdx) => {
                      const arrow = () => {
                        const s = sort();
                        if (!s || s.column !== colIdx()) return "";
                        return s.dir === "asc" ? "↑" : "↓";
                      };
                      return (
                        <Button
                          testID={`markdown-table-sort-col-${colIdx()}`}
                          onPress={() => sort.set(nextTableSort(sort(), colIdx()))}
                          hoverStyle={{ backgroundColor: hoverBg() }}
                          style={{
                            flex: 1,
                            minWidth: 140,
                            paddingHorizontal: SPACE["3"],
                            paddingVertical: SPACE["2"],
                            borderRightWidth: 1,
                            borderRightColor: tableBorder(),
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: SPACE["2"],
                          }}
                        >
                          <Text
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: FONT.sm,
                              fontWeight: WEIGHT.medium,
                              color: textFg(),
                            }}
                          >
                            {title()}
                          </Text>
                          <If when={arrow().length > 0}>
                            <Text style={{ fontSize: FONT.xs, color: toolFg() }}>{arrow()}</Text>
                          </If>
                        </Button>
                      );
                    }}
                  </Each>
                </View>

                {/* Vertically scrollable body rows */}
                <Scroll style={{ flex: 1, minHeight: 0, width: "100%" }}>
                  <Each of={shownIndexes()} key={(rowIdx) => `tr-${rowIdx}`}>
                    {(rowIdx) => (
                      <View
                        testID={`markdown-table-row-${rowIdx()}`}
                        style={{
                          flexDirection: "row",
                          borderBottomWidth: 1,
                          borderBottomColor: tableBorder(),
                        }}
                      >
                        <View
                          style={{
                            width: SPACE["12"],
                            flexShrink: 0,
                            paddingHorizontal: SPACE["3"],
                            paddingVertical: SPACE["2"],
                            borderRightWidth: 1,
                            borderRightColor: tableBorder(),
                            alignItems: "flex-end",
                          }}
                        >
                          <Text style={{ fontSize: FONT.sm, color: toolFg() }}>
                            {String(rowIdx() + 1)}
                          </Text>
                        </View>
                        <Each of={m().headerText} key={(_, idx) => `td-${rowIdx()}-${idx}`}>
                          {(_, colIdx) => (
                            <View
                              style={{
                                flex: 1,
                                minWidth: 140,
                                paddingHorizontal: SPACE["3"],
                                paddingVertical: SPACE["2"],
                                borderRightWidth: 1,
                                borderRightColor: tableBorder(),
                              }}
                            >
                              <Text style={{ fontSize: FONT.sm, color: textFg() }}>
                                {m().rowText[rowIdx()]?.[colIdx()] ?? ""}
                              </Text>
                            </View>
                          )}
                        </Each>
                      </View>
                    )}
                  </Each>

                  <If when={shownIndexes().length === 0}>
                    <View
                      testID="markdown-table-empty"
                      style={{ paddingVertical: SPACE["8"], alignItems: "center" }}
                    >
                      <Text style={{ fontSize: FONT["13"], color: toolFg() }}>
                        {tr("chat.markdownTable.noMatches")}
                      </Text>
                    </View>
                  </If>
                </Scroll>
              </View>
            </Scroll>

            {/* Footer stats bar: upstream px-4 py-1.5 text-12 */}
            <View
              testID="markdown-table-footer"
              style={{
                borderTopWidth: 1,
                borderTopColor: borderColor(),
                paddingHorizontal: SPACE["4"],
                paddingVertical: SPACE["1.5"],
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: toolFg() }}>
                {`${
                  filter().trim() && shownIndexes().length !== m().rowText.length
                    ? `${shownIndexes().length} / `
                    : ""
                }${trVars("chat.markdownTable.rows", { count: m().rowText.length })} · ${trVars(
                  "chat.markdownTable.columns",
                  { count: m().headerText.length },
                )}`}
              </Text>
            </View>
          </View>
        </View>
      )}
    </If>
  );
}
