/**
 * DirectoryContents — list & responsive thumbnail grid directory browser with inline filename filter.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/file-browser/DirectoryContents.tsx`
 */
import { Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { beatriceTooltip } from "../../../components/ui";
import { tr } from "../../../i18n";
import { FONT, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { sliceHeadWindow } from "../../../utils/windowSlice";
import {
  chunkDirectoryEntries,
  computeDirectoryGridColumns,
  DIRECTORY_GRID_ROW_HEIGHT,
  DIRECTORY_LIST_ROW_HEIGHT,
  directoryDisplayName,
  formatDirectoryBytes,
  pickFileTypeIconName,
  sortAndFilterDirectoryEntries,
  type DirectoryContentEntry,
} from "./fileBrowserViewsModel";

export interface DirectoryContentsProps {
  directory: string;
  entries: readonly DirectoryContentEntry[];
  loading?: boolean;
  selectedPath?: string;
  ignoredPaths?: readonly string[];
  grid: boolean;
  onGridChange: (grid: boolean) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  windowLimit: number;
  onShowMore?: () => void;
  onOpen: (entry: DirectoryContentEntry) => void;
}

export function DirectoryContents(props: DirectoryContentsProps) {
  const tokens = () => activeTheme().tokens;
  const containerWidth = signal(360);

  const ignoredSet = () => new Set(props.ignoredPaths ?? []);
  const sorted = () => sortAndFilterDirectoryEntries(props.entries, props.filter);
  const windowed = () => sliceHeadWindow(sorted(), props.windowLimit);
  const columns = () => computeDirectoryGridColumns(containerWidth(), props.grid);
  const gridRows = () => chunkDirectoryEntries(windowed().visible, columns());

  const emptyMessage = () =>
    props.loading
      ? tr("ccAgent.workdirBrowse.treeLoading")
      : props.filter.trim()
        ? tr("rightSidebar.fileBrowser.filterNoMatch")
        : tr("ccAgent.workdirBrowse.treeEmpty");

  return (
    <View
      testID="rsb-directory-contents"
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0 && Math.abs(bounds.size.width - containerWidth()) > 4) {
          containerWidth.set(bounds.size.width);
        }
      }}
      style={{ flex: 1, minHeight: 0, minWidth: 0, gap: SPACE["2"] }}
    >
      {/* Header: folder icon + basename + list/grid toggle buttons (upstream DirectoryContents.tsx:113-138) */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
        }}
      >
        <Icon
          name="folder"
          size={15}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT["13"],
            fontWeight: "600",
            color: themeColor("text-primary", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {directoryDisplayName(props.directory)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
          <Button
            testID="rsb-dir-view-list"
            accessibilityLabel={tr("ccAgent.workdirBrowse.listView")}
            accessibilityState={{ selected: !props.grid }}
            tooltip={beatriceTooltip(tr("ccAgent.workdirBrowse.listView"), undefined, "bottom")}
            onPress={() => props.onGridChange(false)}
            hoverStyle={{
              backgroundColor: !props.grid
                ? themeColor("accent-cta-bg", tokens().accentBg)
                : themeColor("surface-hover", tokens().surfaceHover),
            }}
            style={{
              width: 28,
              height: 26,
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: !props.grid
                ? themeColor("accent-cta-bg", tokens().accentBg)
                : themeColor("surface", tokens().surfaceCard),
              borderWidth: !props.grid ? 0 : 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Icon
              name="list"
              size={14}
              color={
                !props.grid
                  ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                  : themeColor("text-secondary", tokens().textSecondary)
              }
            />
          </Button>
          <Button
            testID="rsb-dir-view-grid"
            accessibilityLabel={tr("ccAgent.workdirBrowse.gridView")}
            accessibilityState={{ selected: props.grid }}
            tooltip={beatriceTooltip(tr("ccAgent.workdirBrowse.gridView"), undefined, "bottom")}
            onPress={() => props.onGridChange(true)}
            hoverStyle={{
              backgroundColor: props.grid
                ? themeColor("accent-cta-bg", tokens().accentBg)
                : themeColor("surface-hover", tokens().surfaceHover),
            }}
            style={{
              width: 28,
              height: 26,
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: props.grid
                ? themeColor("accent-cta-bg", tokens().accentBg)
                : themeColor("surface", tokens().surfaceCard),
              borderWidth: props.grid ? 0 : 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Icon
              name="layout-grid"
              size={14}
              color={
                props.grid
                  ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                  : themeColor("text-secondary", tokens().textSecondary)
              }
            />
          </Button>
        </View>
      </View>

      {/* Directory filter input (upstream DirectoryContents.tsx:139-141) */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1.5"],
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface", tokens().surfaceCard),
          paddingHorizontal: SPACE["2"],
          height: 28,
        }}
      >
        <Icon
          name="search"
          size={12}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
        <Input
          testID="rsb-dir-filter-input"
          value={props.filter}
          placeholder={tr("ccAgent.workdirBrowse.filterDirectory")}
          onChange={({ value }) => props.onFilterChange(value)}
          style={{
            flex: 1,
            minWidth: 0,
            height: 22,
            borderWidth: 0,
            paddingHorizontal: 0,
            paddingVertical: 0,
            backgroundColor: "transparent",
            fontSize: FONT.xs,
            color: themeColor("text-primary", tokens().textPrimary),
            placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
          }}
        />
        <If when={Boolean(props.filter)}>
          <Button
            testID="rsb-dir-filter-clear"
            accessibilityLabel={tr("rightSidebar.fileBrowser.filterClear")}
            onPress={() => props.onFilterChange("")}
            style={{
              width: 18,
              height: 18,
              borderRadius: RADIUS.full,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="x"
              size={11}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
          </Button>
        </If>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: SPACE["1.5"] }}>
          <If when={sorted().length === 0}>
            <Text
              testID="rsb-dir-empty-state"
              style={{
                padding: SPACE["3"],
                fontSize: FONT["13"],
                color: themeColor("text-tertiary", tokens().textTertiary),
              }}
            >
              {emptyMessage()}
            </Text>
          </If>

          <If
            when={props.grid}
            else={
              <View style={{ gap: SPACE["1.5"] }}>
                <Each of={windowed().visible} key={(e) => e.path}>
                  {(entry) => {
                    const isIgnored = () => ignoredSet().has(entry().path);
                    const isSelected = () => props.selectedPath === entry().path;
                    return (
                      <Button
                        testID={`rsb-file-${entry().name}`}
                        tooltip={beatriceTooltip(entry().name, undefined, "bottom")}
                        onPress={() => props.onOpen(entry())}
                        hoverStyle={{
                          backgroundColor: isSelected()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-hover", tokens().surfaceHover),
                        }}
                        style={{
                          minHeight: DIRECTORY_LIST_ROW_HEIGHT,
                          paddingHorizontal: SPACE["2.5"],
                          paddingVertical: SPACE["2"],
                          borderRadius: RADIUS.lg,
                          borderWidth: 1,
                          borderColor: isSelected()
                            ? themeColor("focus-ring", tokens().accentBg)
                            : themeColor("border-default", tokens().borderSubtle),
                          backgroundColor: isSelected()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface", tokens().surfaceCard),
                          opacity: isIgnored() ? 0.55 : 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["2"],
                        }}
                      >
                        <Icon
                          name={pickFileTypeIconName(entry().name, entry().type)}
                          size={16}
                          color={themeColor("text-secondary", tokens().textSecondary)}
                        />
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: FONT["13"],
                            fontWeight: "500",
                            color: isIgnored()
                              ? themeColor("text-tertiary", tokens().textTertiary)
                              : themeColor("text-primary", tokens().textPrimary),
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {entry().name}
                        </Text>
                        <Text
                          style={{
                            flexShrink: 0,
                            fontSize: FONT["11"],
                            color: themeColor("text-tertiary", tokens().textTertiary),
                          }}
                        >
                          {entry().type === "dir" ? "DIR" : formatDirectoryBytes(entry().size)}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            }
          >
            <View testID="rsb-dir-grid-view" style={{ gap: SPACE["1.5"] }}>
              <Each of={gridRows()} key={(row) => row.map((e) => e.path).join("|")}>
                {(row) => {
                  const padSlots = () =>
                    Array.from({ length: Math.max(0, columns() - row().length) }, (_, i) => i);
                  return (
                    <View
                      style={{
                        flexDirection: "row",
                        gap: SPACE["1.5"],
                        minHeight: DIRECTORY_GRID_ROW_HEIGHT,
                      }}
                    >
                      <Each of={row()} key={(e) => e.path}>
                        {(entry) => {
                          const isIgnored = () => ignoredSet().has(entry().path);
                          const isSelected = () => props.selectedPath === entry().path;
                          return (
                            <Button
                              testID={`rsb-file-${entry().name}`}
                              tooltip={beatriceTooltip(entry().name, undefined, "bottom")}
                              onPress={() => props.onOpen(entry())}
                              hoverStyle={{
                                backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                              }}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                paddingHorizontal: SPACE["2"],
                                paddingVertical: SPACE["1"],
                                borderRadius: RADIUS.lg,
                                backgroundColor: isSelected()
                                  ? themeColor("surface-chip", tokens().accentSoft)
                                  : "transparent",
                                opacity: isIgnored() ? 0.55 : 1,
                                gap: SPACE["1.5"],
                                alignItems: "stretch",
                              }}
                            >
                              <View
                                style={{
                                  height: 80,
                                  width: "100%",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  borderRadius: RADIUS.lg,
                                  borderWidth: 1,
                                  borderColor: themeColor("border-default", tokens().borderDefault),
                                  backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                                  padding: SPACE["1"],
                                }}
                              >
                                <Icon
                                  name={pickFileTypeIconName(entry().name, entry().type)}
                                  size={26}
                                  color={themeColor("text-secondary", tokens().textSecondary)}
                                />
                              </View>
                              <Text
                                style={{
                                  fontSize: FONT.xs,
                                  lineHeight: 16,
                                  color: isIgnored()
                                    ? themeColor("text-tertiary", tokens().textTertiary)
                                    : themeColor("text-primary", tokens().textPrimary),
                                  numberOfLines: 2,
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {entry().name}
                              </Text>
                            </Button>
                          );
                        }}
                      </Each>
                      <Each of={padSlots()} key={(slot) => `pad-${slot}`}>
                        {() => <View style={{ flex: 1, minWidth: 0 }} />}
                      </Each>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>

          <If when={windowed().hiddenCount > 0 && Boolean(props.onShowMore)}>
            <Button
              testID="rsb-files-show-more-btn"
              onPress={() => props.onShowMore?.()}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                paddingVertical: SPACE["1.5"],
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: "600",
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {`${tr("files.showMoreEntries")} (+${windowed().hiddenCount})`}
              </Text>
            </Button>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
