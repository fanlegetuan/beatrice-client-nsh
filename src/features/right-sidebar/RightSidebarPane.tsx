/**
 * RightSidebarPane — workspace Right Sidebar shell & TabBar (`[▾ TabOverview] [Tabs + "+"] [Controls]`).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/RightSidebarShell.tsx`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/TabBar.tsx`
 *
 * Deviation (NSH):
 *   - SortableJS drag-to-reorder tabs are not available on NSH; tab management uses TabOverview,
 *     AddTabDropdown, close buttons, and native right-click Menu.popup context menus.
 */
import { Scroll, Text, View, platform, signal } from "nsh";
import { Button, Tab, Tabs } from "nsh/base";
import {
  currentWindow,
  isAvailable as isDesktopWindowAvailable,
  Menu,
  type MenuItem,
  type WindowRef,
} from "nsh/desktop";
import { Icon, type IconName } from "../../components/Icon";
import {
  ACTIVE_CHROME_CLUSTER_WIDTH,
  CHROME_ACTIONS_GEOMETRY,
  MAC_RIGHT_THREE_TOGGLES_WIDTH,
  MAC_RIGHT_TWO_TOGGLES_WIDTH,
  TITLE_BAR_HEIGHT,
} from "../../components/layout/chromeLayoutModel";
import { RightSidebarDetach } from "../../components/layout/RightSidebarDetach";
import {
  detachSingleRightSidebarTab,
  detachWholeRightSidebar,
  mergeBackSingleRightSidebarTab,
  popoutActiveTabId,
  popoutTabIds,
  resolveEffectiveTabFromList,
} from "../../components/layout/sidebarWindowModel";
import { WINDOW_DRAG_DESKTOP, WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { AppMenu, AppMenuItem, AppMenuSeparator, beatriceTooltip, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  appMode,
  effectiveRightSidebarTab,
  leftSidebarCollapsed,
  leftSidebarRail,
  persistRightSidebarWindowPrefs,
  rightSidebarMaximized,
  rightSidebarOpen,
  rightSidebarTab,
  showTerminalPanel,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { terminalDockMode } from "../../state/terminalDockStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { RightSidebarTab } from "../../transport/types";
import { OrcaCollabPanel } from "../solo/OrcaCollabPanel";
import { AddTabDropdown } from "./AddTabDropdown";
import { DiffTab } from "./DiffTab";
import { EmptyState } from "./EmptyState";
import { FilesTab } from "./FilesTab";
import {
  closeAllRightSidebarTabs,
  closeOtherRightSidebarTabs,
  closeRightSidebarTab,
  openOrFocusRightSidebarTab,
  openRightSidebarTabOpenedAt,
  openRightSidebarTabs,
  resolveTabPillPresentation,
  resolveVisibleRightSidebarTabIds,
  TAB_PILL_HEIGHT,
  TAB_SLOT_MAX_WIDTH,
  TAB_SLOT_MIN_WIDTH,
  type TabPillVariant,
} from "./rightSidebarChromeModel";
import { ResourceUsageBody } from "./resource-usage/ResourceUsageBody";
import { SavepointsTab } from "./SavepointsTab";
import { BackgroundTasksTab, SideChatTab, SubagentsTab } from "./SubagentsTasksSideChatTabs";
import { TabBodyErrorBoundary } from "./TabBodyErrorBoundary";
import { SidebarTabOverview, type TabOverviewItem } from "./TabOverview";
import { TerminalTab } from "./TerminalTab";
import { WebViewTab } from "./WebViewTab";

export const RIGHT_TABS: ReadonlyArray<{
  id: RightSidebarTab;
  key: string;
  icon: IconName;
}> = [
  { id: "terminal", key: "rightSidebar.tabs.kinds.terminal", icon: "terminal" },
  { id: "diff", key: "rightSidebar.tabs.kinds.review", icon: "git-pull-request-arrow" },
  { id: "files", key: "rightSidebar.tabs.kinds.fileBrowser", icon: "folder-tree" },
  { id: "savepoints", key: "rsb.tab.savepoints", icon: "history" },
  { id: "webview", key: "rightSidebar.tabs.kinds.browser", icon: "globe" },
  { id: "subagents", key: "rightSidebar.tabs.kinds.subagents", icon: "bot" },
  { id: "tasks", key: "rightSidebar.tabs.kinds.backgroundTasks", icon: "list-todo" },
  { id: "sidechat", key: "rightSidebar.tabs.kinds.sideChat", icon: "messages-square" },
  { id: "orca", key: "rightSidebar.tabs.kinds.collaboration", icon: "users-round" },
  { id: "resource-usage", key: "rightSidebar.tabs.kinds.resourceUsage", icon: "activity" },
];

const RIGHT_TABS_BY_ID = new Map(RIGHT_TABS.map((t) => [t.id, t]));

export function getRightSidebarTabLabelKey(tabId: RightSidebarTab | null): string | null {
  if (!tabId) return null;
  return RIGHT_TABS_BY_ID.get(tabId)?.key ?? null;
}

export interface RightSidebarPaneProps {
  /** True when mounted inside a detached secondary window (`SidebarTabWindowLayout`). */
  isDetachedWindow?: boolean;
  /** When provided, only these tabs are rendered (single-tab / multi-tab popout window). */
  hostedTabIds?: readonly RightSidebarTab[];
  /** Override active tab state for isolated popout tab windows. */
  activeTabOverride?: RightSidebarTab | null;
  /** Override tab selection callback for isolated popout tab windows. */
  onSelectTabOverride?: (tabId: RightSidebarTab) => void;
}

/** Right Sidebar workspace tab bar routing all 9 tabs with TabOverview, AddTabDropdown, EmptyState, and ErrorBoundary. */
export function RightSidebarPane(props: RightSidebarPaneProps = {}) {
  const tokens = () => activeTheme().tokens;
  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  const isMac = () => platform.os === "macos";
  const isDetached = () => Boolean(props.isDetachedWindow);
  const pillVariant = (): TabPillVariant => (!isDetached() && isMac() ? "chip" : "flush");
  const testPrefix = () => (isDetached() ? "detached-rsb" : "rsb");

  // Docked at the bottom, the terminal has no right sidebar tab in EITHER inline or detached
  // windows because the main window's TerminalDockHost owns the PTY writer (single-host invariant).
  // Inline main window also excludes tabs currently popped out to `SidebarTabWindowLayout` so
  // WebView/Terminal hosts are never double-instantiated across windows.
  // Tab ordering strictly preserves `openRightSidebarTabs` (or `hostedTabIds`) order.
  const visibleTabs = () => {
    const ids = resolveVisibleRightSidebarTabIds(openRightSidebarTabs(), {
      excludeTerminal: terminalDockMode() === "bottom",
      excludePopoutIds: isDetached() ? undefined : popoutTabIds(),
      hostedTabIds: props.hostedTabIds,
    });
    const resolved: Array<(typeof RIGHT_TABS)[number]> = [];
    for (const id of ids) {
      const meta = RIGHT_TABS_BY_ID.get(id);
      if (meta) resolved.push(meta);
    }
    return resolved;
  };

  const existingTabSet = () => new Set<RightSidebarTab>(visibleTabs().map((t) => t.id));
  // Upstream AddTabDropdown.tsx:47: only popout tab windows hide "terminal"; in bottom-dock mode
  // selecting "terminal" focuses/opens the bottom terminal strip via showTerminalPanel().
  const hiddenAddTabSet = () => {
    const hidden = new Set<RightSidebarTab>();
    if (Boolean(props.hostedTabIds)) {
      hidden.add("terminal");
    }
    return hidden;
  };

  const currentTab = (): RightSidebarTab | null => {
    const ids = visibleTabs().map((t) => t.id);
    const requested =
      props.activeTabOverride !== undefined ? props.activeTabOverride : effectiveRightSidebarTab();
    return resolveEffectiveTabFromList(requested, ids);
  };

  function selectTab(tabId: RightSidebarTab): void {
    if (props.onSelectTabOverride) {
      props.onSelectTabOverride(tabId);
    } else {
      openOrFocusRightSidebarTab(tabId);
      rightSidebarTab.set(tabId);
    }
  }

  function handleAddTab(tabId: RightSidebarTab): void {
    if (tabId === "terminal" && terminalDockMode() === "bottom") {
      showTerminalPanel();
      return;
    }
    if (props.hostedTabIds) {
      openOrFocusRightSidebarTab(tabId);
      detachSingleRightSidebarTab(tabId, { desktopAvailable: isDesktopWindowAvailable });
      return;
    }
    openOrFocusRightSidebarTab(tabId);
    rightSidebarTab.set(tabId);
  }

  function handleCloseTab(tabId: RightSidebarTab): void {
    const visIds = visibleTabs().map((t) => t.id);
    if (props.hostedTabIds) {
      // Upstream SidebarTabWindowLayout.tsx:17-19: closing a popped-out tab removes it from both
      // the popout window and open tabs (never resurrects it in the main sidebar).
      const next = closeRightSidebarTab(tabId, currentTab(), visIds);
      mergeBackSingleRightSidebarTab(tabId);
      if (next && popoutTabIds().includes(next)) {
        popoutActiveTabId.set(next);
      }
      return;
    }
    const next = closeRightSidebarTab(tabId, currentTab(), visIds);
    if (next) rightSidebarTab.set(next);
  }

  function handleCloseOtherTabs(keepTabId: RightSidebarTab): void {
    if (props.hostedTabIds) return;
    closeOtherRightSidebarTabs(keepTabId, visibleTabs().map((t) => t.id));
    rightSidebarTab.set(keepTabId);
  }

  function handleCloseAllTabs(): void {
    if (props.hostedTabIds) return;
    closeAllRightSidebarTabs(visibleTabs().map((t) => t.id));
  }

  function handleDetachWhole(): void {
    const ok = detachWholeRightSidebar({
      desktopAvailable: isDesktopWindowAvailable,
      onExitMaximize: () => rightSidebarMaximized.set(false),
      onPersist: (detached, lastOpen) => persistRightSidebarWindowPrefs({ detached, lastOpen }),
    });
    if (!ok) {
      showToast({ title: tr("rightSidebar.window.detachUnavailable"), tone: "info" });
    }
  }

  function handlePopoutTab(tabId: RightSidebarTab): void {
    const ok = detachSingleRightSidebarTab(tabId, {
      desktopAvailable: isDesktopWindowAvailable,
    });
    if (!ok) {
      showToast({ title: tr("rightSidebar.window.detachUnavailable"), tone: "info" });
    }
  }

  function openTabContextMenu(tabId: RightSidebarTab, at?: { x: number; y: number }): void {
    const tabsCount = visibleTabs().length;
    const items: Array<MenuItem | null | undefined | false> = [
      {
        label: tr("rightSidebar.tabs.contextMenu.close"),
        onSelect: () => handleCloseTab(tabId),
      },
      !props.hostedTabIds && {
        label: tr("rightSidebar.tabs.contextMenu.closeOthers"),
        disabled: tabsCount <= 1,
        onSelect: () => handleCloseOtherTabs(tabId),
      },
      !props.hostedTabIds && {
        label: tr("rightSidebar.tabs.contextMenu.closeAll"),
        onSelect: () => handleCloseAllTabs(),
      },
      !isDetached() && {
        label: tr("rightSidebar.tabs.contextMenu.openInWindow"),
        onSelect: () => handlePopoutTab(tabId),
      },
      Boolean(props.hostedTabIds) && {
        label: tr("rightSidebar.tabWindow.mergeBack"),
        onSelect: () =>
          mergeBackSingleRightSidebarTab(tabId, {
            onFocusInMain: (id) => {
              openOrFocusRightSidebarTab(id);
              rightSidebarTab.set(id);
              rightSidebarOpen.set(true);
            },
          }),
      },
    ];
    void Menu.popup(items, at);
  }

  const overviewItems = (): TabOverviewItem[] => {
    const openedMap = openRightSidebarTabOpenedAt();
    return visibleTabs().map((item) => {
      const title = tr(item.key);
      return {
        id: item.id,
        icon: item.icon,
        title,
        searchText: title,
        active: currentTab() === item.id,
        openedAt: openedMap[item.id] ?? null,
        onActivate: () => selectTab(item.id),
        onClose: () => handleCloseTab(item.id),
      };
    });
  };

  // When maximized over the main area with left sidebar collapsed or rail, reserve left space for ChromeActions.
  const leftChromeInset = () => {
    if (isDetached()) return 0;
    if (!rightSidebarMaximized() || (!leftSidebarCollapsed() && !leftSidebarRail())) return 0;
    const isFullscreen = winRef?.state()?.mode === "fullScreen";
    const macTraffic =
      isMac() && !isFullscreen && leftSidebarCollapsed()
        ? CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft
        : 0;
    return macTraffic + ACTIVE_CHROME_CLUSTER_WIDTH + 8;
  };

  // On macOS, the merged 46px tab bar reserves exact right room for the hoisted top-right buttons
  // (Detach + Terminal + Toggle = 100px in Solo chat; Detach + Toggle = 68px in Team mode).
  // On Windows/Linux (upstream RightSidebarShell.tsx), a separate 46px drag row sits above a 36px
  // TabBar so hoisted WindowControls + toggles never squeeze tabs even at 300px minimum width.
  const macRightSpacerWidth = () => {
    if (isDetached() || !isMac()) return 0;
    const isSoloChat = appMode() === "solo" && soloView() === "chat";
    return isSoloChat ? MAC_RIGHT_THREE_TOGGLES_WIDTH : MAC_RIGHT_TWO_TOGGLES_WIDTH;
  };

  return (
    <View
      testID={isDetached() ? "detached-right-sidebar" : "right-sidebar"}
      style={{
        flex: 1,
        width: "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e0"),
      }}
    >
      {/* Windows / Linux 46px top window-drag strip underneath hoisted WindowControls + toggles */}
      <If when={!isDetached() && !isMac()}>
        <View
          testID="rsb-win-drag-strip"
          desktop={WINDOW_DRAG_DESKTOP}
          style={{
            height: TITLE_BAR_HEIGHT,
            width: "100%",
            flexShrink: 0,
          }}
        />
      </If>

      <View
        testID={isDetached() ? "detached-rsb-tab-bar" : "rsb-tab-bar"}
        desktop={!isDetached() && isMac() ? WINDOW_DRAG_DESKTOP : WINDOW_NO_DRAG_DESKTOP}
        style={{
          height: !isDetached() && isMac() ? TITLE_BAR_HEIGHT : 36,
          paddingLeft: !isDetached() && isMac() ? SPACE["2"] + leftChromeInset() : SPACE["2"],
          paddingRight: !isDetached() && isMac() ? 0 : SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderSubtle),
          backgroundColor: themeColor("panel-bg", tokens().surfaceElevated),
          flexDirection: "row",
          alignItems: pillVariant() === "chip" ? "center" : "flex-end",
          gap: SPACE["1"],
          flexShrink: 0,
        }}
      >
        {/* Pinned far-left TabOverview (▾) outside horizontal scroll (upstream TabBar.tsx:459) */}
        <If when={visibleTabs().length > 0}>
          <SidebarTabOverview items={overviewItems()} testIDPrefix={testPrefix()} />
        </If>

        <Scroll
          testID={isDetached() ? "detached-rsb-tabs-scroll" : "rsb-tabs-scroll"}
          desktop={WINDOW_NO_DRAG_DESKTOP}
          horizontal
          scrollbar={false}
          style={{ flex: 1, minWidth: 0 }}
          contentStyle={{
            minWidth: "100%",
            flexDirection: "row",
            alignItems: pillVariant() === "chip" ? "center" : "flex-end",
            gap: SPACE["1"],
            paddingTop: pillVariant() === "chip" ? 0 : 4,
          }}
        >
          <Tabs
            orientation="horizontal"
            accessibilityLabel={tr("rsb.title")}
            style={{
              flexDirection: "row",
              alignItems: pillVariant() === "chip" ? "center" : "flex-end",
              gap: SPACE["1"],
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            <Each of={visibleTabs()} key={(item) => item.id}>
              {(item) => (
                <RightSidebarTabPill
                  tabId={item().id}
                  label={tr(item().key)}
                  icon={item().icon}
                  selected={currentTab() === item().id}
                  variant={pillVariant()}
                  testIDPrefix={testPrefix()}
                  onSelect={() => selectTab(item().id)}
                  onClose={() => handleCloseTab(item().id)}
                  onContextMenu={(at) => openTabContextMenu(item().id, at)}
                />
              )}
            </Each>
          </Tabs>

          {/* "+" AddTabDropdown right after the last tab inside the strip (upstream TabBar.tsx:528-558) */}
          <AddTabDropdown
            existingTabs={existingTabSet()}
            hiddenTabs={hiddenAddTabSet()}
            onSelect={handleAddTab}
            testIDPrefix={testPrefix()}
          />
        </Scroll>

        {/* Right controls container vertically centered even in flush TabBar */}
        <View
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{
            height: "100%",
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
          }}
        >
          {/* Windows / Linux inline TabBar detach button (upstream TabBar.tsx:305-313, chip variant) */}
          <If when={!isDetached() && !isMac()}>
            <RightSidebarDetach size="chip" onDetach={handleDetachWhole} />
          </If>

          <If when={!isDetached()}>
            <Button
              testID="rsb-maximize-btn"
              desktop={WINDOW_NO_DRAG_DESKTOP}
              accessibilityLabel={rightSidebarMaximized() ? tr("rsb.restore") : tr("rsb.maximize")}
              tooltip={beatriceTooltip(rightSidebarMaximized() ? tr("rsb.restore") : tr("rsb.maximize"))}
              onPress={() => rightSidebarMaximized.set(!rightSidebarMaximized())}
              hoverStyle={{ backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover) }}
              style={{ width: 28, height: 28, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              <Icon
                name={rightSidebarMaximized() ? "minimize-2" : "maximize-2"}
                size={14}
                color={themeColor("titlebar-icon", tokens().textSecondary)}
              />
            </Button>
          </If>

          <If when={!props.hostedTabIds}>
            <View desktop={WINDOW_NO_DRAG_DESKTOP} style={{ flexShrink: 0 }}>
              <AppMenu
                testID={isDetached() ? "detached-rsb-tabs-more-menu" : "rsb-tabs-more-menu"}
                placement="bottom"
                align="end"
                trigger={
                  <Button
                    testID={isDetached() ? "detached-rsb-tabs-more-btn" : "rsb-tabs-more-btn"}
                    tooltip={beatriceTooltip(tr("rsb.tabsMore"))}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderSubtle),
                      backgroundColor: themeColor("surface", tokens().surfaceCard),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="chevron-down" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
                  </Button>
                }
              >
                <Each of={visibleTabs()} key={(item) => item.id}>
                  {(item) => (
                    <AppMenuItem
                      testID={`rsb-menu-tab-${item().id}`}
                      icon={item().icon}
                      label={tr(item().key)}
                      onSelect={() => selectTab(item().id)}
                    />
                  )}
                </Each>
                <If when={!isDetached() && Boolean(currentTab())}>
                  <AppMenuSeparator />
                  <AppMenuItem
                    testID="rsb-menu-popout-active-tab"
                    icon="picture-in-picture-2"
                    label={tr("rightSidebar.tabs.contextMenu.openInWindow")}
                    onSelect={() => {
                      const active = currentTab();
                      if (active) handlePopoutTab(active);
                    }}
                  />
                  <AppMenuItem
                    testID="rsb-menu-close-others"
                    icon="x"
                    label={tr("rightSidebar.tabs.contextMenu.closeOthers")}
                    disabled={visibleTabs().length <= 1}
                    onSelect={() => {
                      const active = currentTab();
                      if (active && visibleTabs().length > 1) handleCloseOtherTabs(active);
                    }}
                  />
                  <AppMenuItem
                    testID="rsb-menu-close-all"
                    icon="x"
                    label={tr("rightSidebar.tabs.contextMenu.closeAll")}
                    onSelect={handleCloseAllTabs}
                  />
                </If>
              </AppMenu>
            </View>
          </If>

          <If when={macRightSpacerWidth() > 0}>
            <View
              testID="rsb-chrome-right-spacer"
              style={{
                height: "100%",
                flexShrink: 0,
                width: macRightSpacerWidth(),
              }}
            />
          </If>
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0, padding: currentTab() ? 10 : 0 }}>
        <If
          when={currentTab()}
          else={
            <EmptyState
              hideTerminalAction={Boolean(props.hostedTabIds)}
              onAddFileTab={() => handleAddTab("files")}
              onAddSideChatTab={() => handleAddTab("sidechat")}
              onAddReviewTab={() => handleAddTab("diff")}
              onAddSubagentsTab={() => handleAddTab("subagents")}
              onAddBackgroundTasksTab={() => handleAddTab("tasks")}
              onAddBrowserTab={() => handleAddTab("webview")}
              onAddTerminalTab={() => handleAddTab("terminal")}
            />
          }
        >
          {(activeId) => (
            <TabBodyErrorBoundary tabId={activeId()} tabKind={activeId()}>
              <If when={activeId() === "terminal"}>
                <TerminalTab />
              </If>
              <If when={activeId() === "diff"}>
                <DiffTab />
              </If>
              <If when={activeId() === "files"}>
                <FilesTab />
              </If>
              <If when={activeId() === "savepoints"}>
                <SavepointsTab />
              </If>
              <If when={activeId() === "webview"}>
                <WebViewTab />
              </If>
              <If when={activeId() === "subagents"}>
                <SubagentsTab />
              </If>
              <If when={activeId() === "tasks"}>
                <BackgroundTasksTab />
              </If>
              <If when={activeId() === "sidechat"}>
                <SideChatTab />
              </If>
              <If when={activeId() === "orca"}>
                <OrcaCollabPanel />
              </If>
              <If when={activeId() === "resource-usage"}>
                <ResourceUsageBody />
              </If>
            </TabBodyErrorBoundary>
          )}
        </If>
      </View>
    </View>
  );
}

/** Upstream `TabBar.tsx:795-922` (`TabPillShell`): 30px height, flush vs chip variant, hover/always close button. */
function RightSidebarTabPill(props: {
  tabId: RightSidebarTab;
  label: string;
  icon: IconName;
  selected: boolean;
  variant: TabPillVariant;
  testIDPrefix: string;
  onSelect: () => void;
  onClose: () => void;
  onContextMenu: (at?: { x: number; y: number }) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);
  const closeHovered = signal(false);
  const pres = () => resolveTabPillPresentation(props.variant);
  const showClose = () => pres().closeVisibility === "always" || hovered() || props.selected;

  return (
    <View
      desktop={WINDOW_NO_DRAG_DESKTOP}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onContextMenu={(e) => {
        props.onContextMenu(e.pagePosition);
      }}
      style={{
        position: "relative",
        height: TAB_PILL_HEIGHT,
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: TAB_SLOT_MAX_WIDTH,
        minWidth: TAB_SLOT_MIN_WIDTH,
        maxWidth: TAB_SLOT_MAX_WIDTH,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: SPACE["1.5"],
        paddingRight: SPACE["2"],
        gap: SPACE["1"],
        borderTopLeftRadius: RADIUS.lg,
        borderTopRightRadius: RADIUS.lg,
        borderBottomLeftRadius: pres().roundedTopOnly ? 0 : RADIUS.lg,
        borderBottomRightRadius: pres().roundedTopOnly ? 0 : RADIUS.lg,
        borderTopWidth: props.selected ? 1 : 0,
        borderLeftWidth: props.selected ? 1 : 0,
        borderRightWidth: props.selected ? 1 : 0,
        borderBottomWidth: props.selected && pres().fourSideBorderWhenActive ? 1 : 0,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: props.selected
          ? themeColor("surface", tokens().surfaceCard)
          : hovered()
            ? themeColor("surface-hover", tokens().surfaceHover)
            : "transparent",
      }}
    >
      <Tab
        testID={`${props.testIDPrefix}-tab-${props.tabId}`}
        selected={props.selected}
        onPress={props.onSelect}
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
          // Keep paddingRight constant across hover so flush tab text never reflows/jitters
          // (upstream TabBar.tsx:881-900 overlays absolute × at right-2 without changing layout width).
          paddingRight: pres().closeVisibility === "always" ? 16 : 0,
        }}
      >
        <Icon
          name={props.icon}
          size={13}
          color={
            props.selected
              ? themeColor("text-primary", tokens().textPrimary)
              : themeColor("text-tertiary", tokens().textTertiary)
          }
        />
        <Text
          style={{
            flexShrink: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            fontWeight: props.selected ? "500" : "400",
            color: props.selected
              ? themeColor("text-primary", tokens().textPrimary)
              : themeColor("text-secondary", tokens().textSecondary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {props.label}
        </Text>
      </Tab>

      <View
        onMouseEnter={() => closeHovered.set(true)}
        onMouseLeave={() => closeHovered.set(false)}
        style={{
          position: "absolute",
          right: SPACE["2"],
          top: (TAB_PILL_HEIGHT - 16) / 2,
          opacity: showClose() ? 1 : 0,
          pointerEvents: showClose() ? "auto" : "none",
        }}
      >
        <Button
          testID={`${props.testIDPrefix}-tab-close-${props.tabId}`}
          desktop={WINDOW_NO_DRAG_DESKTOP}
          accessibilityLabel={tr("rightSidebar.tabs.tabCloseAria")}
          onPress={props.onClose}
          style={{
            width: 16,
            height: 16,
            borderRadius: RADIUS.full,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="x"
            size={10}
            color={
              closeHovered()
                ? themeColor("text-primary", tokens().textPrimary)
                : themeColor("text-tertiary", tokens().textTertiary)
            }
          />
        </Button>
      </View>
    </View>
  );
}
