/**
 * SidebarTabWindowLayout & SidebarWindowHost — secondary desktop window root layout for:
 *   1. Whole detached Right Sidebar (`mode="whole"`, upstream `SidebarWindowLayout.tsx`)
 *   2. Individual popped-out Right Sidebar tabs (`mode="tabs"`, upstream `SidebarTabWindowLayout.tsx`)
 *
 * Visual spec (upstream `SidebarTabWindowLayout.tsx:301-376` & `SidebarWindowLayout.tsx:166-237`):
 *   - 46px draggable chrome header (`border-b border-default bg-panel-bg`)
 *   - Left inset: `80px` (`w-20`) on macOS non-fullscreen, `12px` (`w-3`) otherwise
 *   - Title row: `PanelRight` 14px (`text-tertiary`) + truncated active tab / window title (`13px`, `text-secondary`)
 *   - Right controls (`no-drag`, `pr-2`, `gap-1`): merge-back pill (`h-7 rounded-full px-2.5 text-12`,
 *     `titlebar-icon`, hover `surface-hover` + `text-primary`, `PanelRight` 14px)
 *   - Non-macOS right edge: `<WindowControls isSecondaryWindow onWindowClose={...} />`
 *   - Body: hosted `<RightSidebarPane isDetachedWindow ... />` + empty/closed overlay (`panel-bg`, `text-tertiary`, `13px`)
 */
import { effect, keymap, platform, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import {
  currentWindow,
  isAvailable as isDesktopWindowAvailable,
  Window,
  type WindowRef,
} from "nsh/desktop";
import { getRightSidebarTabLabelKey, RightSidebarPane } from "../../features/right-sidebar/RightSidebarPane";
import {
  closeRightSidebarTab,
  closeRightSidebarTabs,
  cycleRightSidebarTab,
  openOrFocusRightSidebarTab,
  openRightSidebarTabs,
  resolveVisibleRightSidebarTabIds,
} from "../../features/right-sidebar/rightSidebarChromeModel";
import { tr } from "../../i18n";
import {
  activeSession,
  appMode,
  credentials,
  effectiveRightSidebarTab,
  persistRightSidebarWindowPrefs,
  rightSidebarOpen,
  rightSidebarTab,
  settingsOpen,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { effectiveShortcutCombo, shortcutOverrides } from "../../state/settingsP1Store";
import { terminalDockMode } from "../../state/terminalDockStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { RightSidebarTab } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { TITLE_BAR_HEIGHT } from "./chromeLayoutModel";
import {
  closeAllPopoutTabs,
  closeWholeSidebarWindowOnly,
  mergeBackSingleRightSidebarTab,
  mergeBackWholeRightSidebar,
  popoutActiveTabId,
  popoutTabIds,
  resolveSidebarWindowLeftInset,
  rightSidebarDetached,
  rightSidebarWindowOpen,
  SIDEBAR_WINDOW_DEFAULT_SIZE,
  SIDEBAR_WINDOW_MIN_SIZE,
  TAB_SIDEBAR_WINDOW_ID,
  WHOLE_SIDEBAR_WINDOW_ID,
} from "./sidebarWindowModel";
import { WindowControls } from "./WindowControls";
import { WINDOW_DRAG_DESKTOP, WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

export interface SidebarTabWindowLayoutProps {
  mode: "whole" | "tabs";
  onMergeBack: () => void;
  onWindowClose: () => void;
  onCloseActiveTab?: () => void;
}

export function SidebarTabWindowLayout(props: SidebarTabWindowLayoutProps) {
  const tokens = () => activeTheme().tokens;
  const mergeHovered = signal(false);

  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  // Upstream SidebarWindowLayout.tsx:150, SidebarTabWindowLayout.tsx:276, & RightSidebarShell.tsx:710:
  // Mod+W closes active tab/window; right-tab-prev/next cycle visible tabs inside this secondary window.
  effect(() => {
    shortcutOverrides();
    const disposers: Array<() => void> = [];
    const bind = (combo: string | null, fn: () => void) => {
      if (!combo) return;
      const clean = combo.trim().toLowerCase();
      if (!clean) return;
      try {
        disposers.push(keymap.bind(clean, fn));
      } catch {
        // Ignore unsupported key combinations
      }
    };
    const cycleWindowTab = (direction: "prev" | "next") => {
      if (props.mode === "tabs") {
        const ids = resolveVisibleRightSidebarTabIds(openRightSidebarTabs(), {
          excludeTerminal: terminalDockMode() === "bottom",
          hostedTabIds: popoutTabIds(),
        });
        const cur = popoutActiveTabId() ?? ids[0] ?? null;
        const next = cycleRightSidebarTab(direction, ids, cur);
        if (next) popoutActiveTabId.set(next);
        return;
      }
      const ids = resolveVisibleRightSidebarTabIds(openRightSidebarTabs(), {
        excludeTerminal: terminalDockMode() === "bottom",
      });
      const next = cycleRightSidebarTab(direction, ids, effectiveRightSidebarTab());
      if (next) rightSidebarTab.set(next);
    };

    bind("mod+w", () => {
      if (props.mode === "tabs" && props.onCloseActiveTab) {
        props.onCloseActiveTab();
        return;
      }
      props.onWindowClose();
    });
    bind(effectiveShortcutCombo("right-tab-prev"), () => cycleWindowTab("prev"));
    bind(effectiveShortcutCombo("right-tab-next"), () => cycleWindowTab("next"));
    bind("ctrl+shift+tab", () => cycleWindowTab("prev"));
    bind("ctrl+tab", () => cycleWindowTab("next"));
    if (platform.os !== "macos") {
      bind("ctrl+pageup", () => cycleWindowTab("prev"));
      bind("ctrl+pagedown", () => cycleWindowTab("next"));
    }

    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // Ignore
        }
      }
    };
  });

  const isMac = () => platform.os === "macos";
  const isFullscreen = () => winRef?.state()?.mode === "fullScreen";
  const leftInset = () =>
    resolveSidebarWindowLeftInset({ isMac: isMac(), isFullscreen: isFullscreen() });

  const hostedTabs = (): readonly RightSidebarTab[] | undefined =>
    props.mode === "tabs" ? popoutTabIds() : undefined;

  const activePopoutTab = (): RightSidebarTab | null => {
    const ids = popoutTabIds();
    const cur = popoutActiveTabId();
    if (cur && ids.includes(cur)) return cur;
    return ids[0] ?? null;
  };

  const titleText = (): string => {
    if (props.mode === "whole") {
      return tr("rightSidebar.window.title");
    }
    const labelKey = getRightSidebarTabLabelKey(activePopoutTab());
    return labelKey ? tr(labelKey) : tr("rightSidebar.tabWindow.title");
  };

  const mergeLabel = (): string =>
    props.mode === "whole"
      ? tr("rightSidebar.window.mergeBack")
      : tr("rightSidebar.tabWindow.mergeBack");

  const hasMergeAction = (): boolean =>
    props.mode === "whole" || activePopoutTab() !== null;

  // Upstream SidebarWindowLayout.tsx:213-233: show follow placeholder when main window is outside
  // an active chat session (no session, non-chat Solo view, or full-screen Settings).
  const showWholeEmptyFollow = (): boolean =>
    props.mode === "whole" &&
    (settingsOpen() || (appMode() === "solo" && (soloView() !== "chat" || !activeSession())));

  const showTabsClosedOverlay = (): boolean =>
    props.mode === "tabs" && popoutTabIds().length === 0;

  return (
    <View
      testID={props.mode === "whole" ? "sidebar-window-layout" : "sidebar-tab-window-layout"}
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
        backgroundColor: themeColor("content-area", tokens().surface),
      }}
    >
      {/* 46px self-drawn draggable chrome (upstream SidebarTabWindowLayout.tsx:306-347) */}
      <View
        testID={props.mode === "whole" ? "sidebar-window-header" : "sidebar-tab-window-header"}
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          position: "relative",
          height: TITLE_BAR_HEIGHT,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("panel-bg", tokens().surfaceElevated),
        }}
      >
        <View style={{ width: leftInset(), flexShrink: 0 }} />

        <View
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
          }}
        >
          <Icon
            name="panel-right"
            size={14}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
          <Text
            testID={props.mode === "whole" ? "sidebar-window-title" : "sidebar-tab-window-title"}
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["13"],
              color: themeColor("text-secondary", tokens().textSecondary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {titleText()}
          </Text>
        </View>

        <View
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
            paddingRight: SPACE["2"],
          }}
        >
          <If when={hasMergeAction()}>
            <View
              onMouseEnter={() => mergeHovered.set(true)}
              onMouseLeave={() => mergeHovered.set(false)}
            >
              <Button
                testID={
                  props.mode === "whole"
                    ? "sidebar-window-merge-back"
                    : "sidebar-tab-window-merge-back"
                }
                desktop={WINDOW_NO_DRAG_DESKTOP}
                accessibilityLabel={mergeLabel()}
                tooltip={beatriceTooltip(mergeLabel(), undefined, "bottom")}
                onPress={props.onMergeBack}
                hoverStyle={{
                  backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                }}
                style={{
                  height: 28,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1.5"],
                  borderRadius: RADIUS.full,
                  paddingHorizontal: SPACE["2.5"],
                }}
              >
                <Icon
                  name="panel-right"
                  size={14}
                  color={
                    mergeHovered()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("titlebar-icon", tokens().textSecondary)
                  }
                />
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: mergeHovered()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("titlebar-icon", tokens().textSecondary),
                  }}
                >
                  {mergeLabel()}
                </Text>
              </Button>
            </View>
          </If>
        </View>

        <If when={!isMac()}>
          <View
            desktop={WINDOW_NO_DRAG_DESKTOP}
            style={{
              height: "100%",
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <WindowControls isSecondaryWindow onWindowClose={props.onWindowClose} />
          </View>
        </If>
      </View>

      {/* Body hosting RightSidebarPane */}
      <View
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          overflow: "hidden",
        }}
      >
        <If when={!showTabsClosedOverlay()}>
          <RightSidebarPane
            isDetachedWindow
            hostedTabIds={hostedTabs()}
            activeTabOverride={props.mode === "tabs" ? activePopoutTab() : undefined}
            onSelectTabOverride={
              props.mode === "tabs"
                ? (tabId) => popoutActiveTabId.set(tabId)
                : undefined
            }
          />
        </If>

        <If when={showWholeEmptyFollow()}>
          <View
            testID="sidebar-window-follow-placeholder"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 10,
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              backgroundColor: themeColor("panel-bg", tokens().surfaceElevated),
            }}
          >
            <Text
              style={{
                fontSize: FONT["13"],
                color: themeColor("text-tertiary", tokens().textTertiary),
              }}
            >
              {tr("rightSidebar.window.followPlaceholder")}
            </Text>
          </View>
        </If>

        <If when={showTabsClosedOverlay()}>
          <View
            testID="sidebar-tab-window-closed-overlay"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: themeColor("panel-bg", tokens().surfaceElevated),
            }}
          >
            <Text
              style={{
                fontSize: FONT["13"],
                color: themeColor("text-tertiary", tokens().textTertiary),
              }}
            >
              {tr("rightSidebar.tabWindow.closed")}
            </Text>
          </View>
        </If>
      </View>
    </View>
  );
}

/**
 * Top-level NSH `<Window>` scene host mounted alongside `<Window id="main">` in `App.tsx`.
 * Keeps secondary windows strictly desktop-only and automatically unmounts them on sign-out.
 */
export function SidebarWindowHost() {
  const wholeOpen = () =>
    isDesktopWindowAvailable &&
    Boolean(credentials()) &&
    rightSidebarDetached() &&
    rightSidebarWindowOpen();

  const tabWindowOpen = () =>
    isDesktopWindowAvailable &&
    Boolean(credentials()) &&
    !rightSidebarDetached() &&
    popoutTabIds().length > 0;

  function handleMergeBackWhole(): void {
    mergeBackWholeRightSidebar({
      onPersist: (detached, lastOpen) => persistRightSidebarWindowPrefs({ detached, lastOpen }),
      onEnsureInlineOpen: () => rightSidebarOpen.set(true),
    });
  }

  function handleCloseWholeWindow(): void {
    if (!rightSidebarWindowOpen()) return;
    closeWholeSidebarWindowOnly({
      onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
    });
  }

  function handleMergeBackActiveTab(): void {
    const target = popoutActiveTabId() ?? popoutTabIds()[0] ?? null;
    if (!target) return;
    mergeBackSingleRightSidebarTab(target, {
      onFocusInMain: (tabId) => {
        openOrFocusRightSidebarTab(tabId);
        rightSidebarTab.set(tabId);
        rightSidebarOpen.set(true);
      },
    });
  }

  function handleCloseActivePopoutTab(): void {
    const vis = popoutTabIds();
    const target = popoutActiveTabId() ?? vis[0] ?? null;
    if (!target) return;
    const next = closeRightSidebarTab(target, target, vis);
    mergeBackSingleRightSidebarTab(target);
    if (next && popoutTabIds().includes(next)) {
      popoutActiveTabId.set(next);
    }
  }

  function handleClosePopoutWindow(): void {
    const hosted = popoutTabIds();
    closeRightSidebarTabs(hosted);
    closeAllPopoutTabs();
  }

  return (
    <>
      <If when={wholeOpen()}>
        <Window
          id={WHOLE_SIDEBAR_WINDOW_ID}
          title={tr("rightSidebar.window.title")}
          defaultSize={SIDEBAR_WINDOW_DEFAULT_SIZE}
          minSize={SIDEBAR_WINDOW_MIN_SIZE}
          titleBar={{ style: "hidden", height: TITLE_BAR_HEIGHT }}
          onOpenChange={({ open }) => {
            if (!open) handleCloseWholeWindow();
          }}
        >
          <SidebarTabWindowLayout
            mode="whole"
            onMergeBack={handleMergeBackWhole}
            onWindowClose={handleCloseWholeWindow}
          />
        </Window>
      </If>

      <If when={tabWindowOpen()}>
        <Window
          id={TAB_SIDEBAR_WINDOW_ID}
          title={tr("rightSidebar.tabWindow.title")}
          defaultSize={SIDEBAR_WINDOW_DEFAULT_SIZE}
          minSize={SIDEBAR_WINDOW_MIN_SIZE}
          titleBar={{ style: "hidden", height: TITLE_BAR_HEIGHT }}
          onOpenChange={({ open }) => {
            if (!open) handleClosePopoutWindow();
          }}
        >
          <SidebarTabWindowLayout
            mode="tabs"
            onMergeBack={handleMergeBackActiveTab}
            onWindowClose={handleClosePopoutWindow}
            onCloseActiveTab={handleCloseActivePopoutTab}
          />
        </Window>
      </If>
    </>
  );
}
