import { effect, platform, reduceMotion, signal, View } from "nsh";
import { Button, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { isAvailable as isDesktopWindowAvailable } from "nsh/desktop";
import { CommandPalette } from "../components/CommandPalette";
import { Icon } from "../components/Icon";
import { MarkdownTableModal } from "../components/chat/MarkdownTableModal";
import { TextLightbox } from "../components/chat/TextLightbox";
import { ToolPayloadLightbox } from "../components/chat/ToolPayloadLightbox";
import { ChromeActions } from "../components/layout/ChromeActions";
import { TITLE_BAR_HEIGHT } from "../components/layout/chromeLayoutModel";
import { RightSidebarDetach } from "../components/layout/RightSidebarDetach";
import {
  closeWholeSidebarWindowOnly,
  detachWholeRightSidebar,
  openDetachedWholeSidebarWindow,
  resolveRightSidebarInlineVisible,
  resolveRightSidebarToggleState,
  rightSidebarDetached,
  rightSidebarWindowOpen,
} from "../components/layout/sidebarWindowModel";
import {
  WindowClosingOverlay,
  WindowControls,
  windowClosing,
} from "../components/layout/WindowControls";
import { WINDOW_NO_DRAG_DESKTOP } from "../components/layout/windowDrag";
import { ModeSwitcher } from "../components/sidebar/ModeSwitcher";
import { RailPanelHost } from "../components/sidebar/RailPanelHost";
import { SidebarShell } from "../components/sidebar/SidebarShell";
import { PEEK_CLOSE_ANIM_MS } from "../components/sidebar/sidebarPeekModel";
import { useSidebarPeek } from "../components/sidebar/useSidebarPeek";
import { beatriceTooltip, ConfirmDialogHost, showToast } from "../components/ui";
import { RightSidebarPane } from "../features/right-sidebar/RightSidebarPane";
import { TerminalDockHost } from "../features/right-sidebar/TerminalDockHost";
import { AwbSshBrowseDialogHost } from "../features/settings/AwbSshBrowseDialog";
import { SettingsView } from "../features/settings/SettingsView";
import { LearnSkillModal } from "../features/solo/LearnSkillModal";
import { MediaLightboxModal } from "../features/solo/MediaLightboxModal";
import { SoloSidebarContent } from "../features/solo/SoloSidebarContent";
import { SoloWorkspace } from "../features/solo/SoloWorkspace";
import { TeamOnboardingView } from "../features/team/TeamOnboardingView";
import { teamOnboardingOpen } from "../features/team/teamOnboardingModel";
import { TeamSidebarContent } from "../features/team/TeamSidebarContent";
import { TeamWorkspace } from "../features/team/TeamWorkspace";
import {
  appMode,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  LEFT_SIDEBAR_MAX_WIDTH,
  LEFT_SIDEBAR_RAIL_WIDTH,
  activeSession,
  persistRightSidebarWindowPrefs,
  rightSidebarMaximized,
  rightSidebarOpen,
  rightSidebarWidth,
  setLeftSidebarRail,
  setLeftSidebarWidth,
  setRightSidebarWidth,
  settingsOpen,
  terminalPanelVisible,
  toggleTerminalPanel,
} from "../state/appStore";
import { soloView } from "../state/m3Store";
import {
  TERMINAL_DOCK_MIN_HEIGHT,
  terminalBottomHeight,
  terminalDockMode,
} from "../state/terminalDockStore";
import { themeShadow } from "../theme/elevation";
import { MOTION, RADIUS, SPACE } from "../theme/scale";
import { activeTheme, themeColor } from "../theme/themeStore";
import { tr } from "../i18n";
import { registerAppShortcuts } from "./shortcuts";

/** Full-height Desktop Shell: resizable SidebarShell + main Workspace + RightSidebar + global Settings/Modals/Confirm hosts. */
export function AppShell() {
  // The panel keeps the user's dragged width until `size` changes. A drag that resolves to the
  // state already held (79–119 in rail → 78, 121–179 expanded at the minimum → 180) leaves `size`
  // unchanged, so push the raw width, then the resolved one, to snap it back.
  const resolvedLeftPanelSize = () => (leftSidebarRail() ? LEFT_SIDEBAR_RAIL_WIDTH : leftSidebarWidth());
  const leftPanelSize = signal(resolvedLeftPanelSize());
  effect(() => {
    leftPanelSize.set(resolvedLeftPanelSize());
  });
  function handleLeftPanelResize(size: number): void {
    leftPanelSize.set(size);
    setLeftSidebarWidth(size);
    const target = resolvedLeftPanelSize();
    if (target !== size) setTimeout(() => leftPanelSize.set(target), 0);
  }

  const tokens = () => activeTheme().tokens;
  const isMac = () => platform.os === "macos";
  const peek = useSidebarPeek({
    isCollapsed: () => leftSidebarCollapsed(),
    enabled: () => !settingsOpen(),
  });
  const rightSidebarAvailable = () =>
    appMode() === "solo" && soloView() === "chat" && !settingsOpen();
  // Upstream MainLayout:1580-1588 — force-collapse right sidebar when detached into a secondary
  // window (never double-mounts WebView/Terminal) or when the Solo route does not declare
  // rightSidebarAvailable (Automations / Plugins / WorkdirBrowse). Keep mounted underneath
  // full-screen SettingsView so WebViewTab's modal guard placeholder stays mounted as expected.
  const rightPanelVisible = () =>
    resolveRightSidebarInlineVisible({
      rightSidebarOpen: rightSidebarOpen(),
      rightSidebarDetached: rightSidebarDetached(),
      appMode: appMode(),
      soloView: soloView(),
    });
  const rightToggleState = () =>
    resolveRightSidebarToggleState({
      rightSidebarOpen: rightSidebarOpen(),
      rightSidebarDetached: rightSidebarDetached(),
      rightSidebarWindowOpen: rightSidebarWindowOpen(),
    });
  // Upstream mounts the bottom terminal strip only while the session view is on screen
  // (`rightSidebarAvailable`); settings / automations / plugins pages never show it.
  const bottomDockVisible = () =>
    rightSidebarAvailable() &&
    terminalDockMode() === "bottom" &&
    terminalPanelVisible();
  effect(() => registerAppShortcuts());

  function handleDetachRightSidebar(): void {
    const ok = detachWholeRightSidebar({
      desktopAvailable: isDesktopWindowAvailable,
      onExitMaximize: () => rightSidebarMaximized.set(false),
      onPersist: (detached, lastOpen) => persistRightSidebarWindowPrefs({ detached, lastOpen }),
    });
    if (!ok) {
      showToast({ title: tr("rightSidebar.window.detachUnavailable"), tone: "info" });
    }
  }

  function handleToggleRightSidebar(): void {
    const state = rightToggleState();
    if (state.mode === "detached-window") {
      if (state.collapsed) {
        const ok = openDetachedWholeSidebarWindow({
          desktopAvailable: isDesktopWindowAvailable,
          onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
        });
        if (!ok) {
          showToast({ title: tr("rightSidebar.window.detachUnavailable"), tone: "info" });
        }
      } else {
        closeWholeSidebarWindowOnly({
          onPersistLastOpen: (lastOpen) => persistRightSidebarWindowPrefs({ lastOpen }),
        });
      }
      return;
    }
    rightSidebarOpen.set(!rightSidebarOpen());
  }

  // Upstream MainLayout: collapsing, detaching, switching session or leaving the session
  // view exits maximize (the chat area must never stay hidden behind a closed panel).
  let maximizedForSession = "";
  effect(() => {
    if (!rightSidebarMaximized()) {
      maximizedForSession = activeSession()?.id ?? "";
      return;
    }
    const sid = activeSession()?.id ?? "";
    if (
      !rightSidebarOpen() ||
      rightSidebarDetached() ||
      appMode() !== "solo" ||
      soloView() !== "chat" ||
      settingsOpen() ||
      sid !== maximizedForSession
    ) {
      rightSidebarMaximized.set(false);
    }
  });

  return (
    <View
      testID="app-shell"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        position: "relative",
      }}
    >
      <ResizablePanelGroup
        testID="app-resizable-layout"
        axis="horizontal"
        handleAccessibilityLabel="Resize panels"
        handleStyle={{
          width: 1,
          backgroundColor: tokens().borderSubtle,
        }}
        handleThumbStyle={{
          width: 3,
          height: 28,
          borderRadius: 2,
          backgroundColor: tokens().textTertiary,
        }}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      >
        <ResizablePanel
          testID="left-resizable-panel"
          fixed
          size={leftPanelSize()}
          minSize={LEFT_SIDEBAR_RAIL_WIDTH}
          maxSize={LEFT_SIDEBAR_MAX_WIDTH}
          visible={!leftSidebarCollapsed()}
          onResize={({ size }) => handleLeftPanelResize(size)}
          style={{ minHeight: 0, minWidth: 0 }}
        >
          <If when={!leftSidebarCollapsed()}>
            <SidebarShell>
              <If when={appMode() === "solo"} else={<TeamSidebarContent />}>
                <SoloSidebarContent />
              </If>
            </SidebarShell>
          </If>
        </ResizablePanel>

        <ResizablePanel
          testID="workspace-column-panel"
          minSize={380}
          style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        >
          <View
            onMouseEnter={() => peek.onPointerOutsideTrigger()}
            style={{ flex: 1, minHeight: 0, minWidth: 0 }}
          >
          {/* Chat + right sidebar row on top, bottom terminal strip below spanning both (upstream MainLayout). */}
          <ResizablePanelGroup
            testID="workspace-vertical-layout"
            axis="vertical"
            handleAccessibilityLabel="Resize terminal panel"
            handleStyle={{
              height: 1,
              backgroundColor: themeColor("border-default", tokens().borderSubtle),
            }}
            style={{ flex: 1, minHeight: 0, minWidth: 0 }}
          >
            <ResizablePanel testID="workspace-top-panel" minSize={200} style={{ minHeight: 0, minWidth: 0 }}>
              <ResizablePanelGroup
                testID="workspace-row-layout"
                axis="horizontal"
                handleAccessibilityLabel="Resize panels"
                handleStyle={{
                  width: 1,
                  backgroundColor: tokens().borderSubtle,
                }}
                handleThumbStyle={{
                  width: 3,
                  height: 28,
                  borderRadius: 2,
                  backgroundColor: tokens().textTertiary,
                }}
                style={{ flex: 1, minHeight: 0, minWidth: 0 }}
              >
                <ResizablePanel
                  testID="main-resizable-panel"
                  minSize={380}
                  visible={!rightSidebarMaximized()}
                  style={{ flex: 1, minHeight: 0, minWidth: 0 }}
                >
                  <If when={appMode() === "solo"} else={<TeamWorkspace />}>
                    <SoloWorkspace />
                  </If>
                </ResizablePanel>

                <ResizablePanel
                  testID="right-resizable-panel"
                  fixed={!rightSidebarMaximized()}
                  size={rightSidebarMaximized() ? null : rightSidebarWidth()}
                  minSize={300}
                  maxSize={rightSidebarMaximized() ? null : 640}
                  visible={rightPanelVisible()}
                  onResize={({ size }) => {
                    // Maximized fills the row; never store that as the preferred width.
                    if (!rightSidebarMaximized()) setRightSidebarWidth(size);
                  }}
                  style={{ minHeight: 0, minWidth: 0 }}
                >
                  <If when={rightPanelVisible()}>
                    <RightSidebarPane />
                  </If>
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizablePanel
              testID="terminal-dock-resizable-panel"
              fixed
              size={terminalBottomHeight()}
              minSize={TERMINAL_DOCK_MIN_HEIGHT}
              visible={bottomDockVisible()}
              onResize={({ size }) => {
                // Only a visible strip reports a meaningful height (hidden panels may report 0).
                if (bottomDockVisible() && size >= TERMINAL_DOCK_MIN_HEIGHT) terminalBottomHeight.set(size);
              }}
              style={{ minHeight: 0, minWidth: 0 }}
            >
              <If when={bottomDockVisible()}>
                <TerminalDockHost />
              </If>
            </ResizablePanel>
          </ResizablePanelGroup>
          </View>
        </ResizablePanel>
      </ResizablePanelGroup>

      {/* Upstream Sidebar.tsx:168 — collapsed hover-peek floating overlay drawer (zIndex 15, below ChromeActions zIndex 20) */}
      <If when={peek.isPeekVisible() && !settingsOpen()}>
        <View
          testID="sidebar-peek-drawer"
          onMouseEnter={() => peek.onDrawerEnter()}
          onMouseLeave={() => peek.onDrawerLeave()}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: leftSidebarWidth(),
            zIndex: 15,
            overflow: "hidden",
            borderRightWidth: 1,
            borderColor: themeColor("sidebar-border", tokens().sidebarBorder),
            boxShadow: themeShadow("menu"),
            transform: [{ translateX: peek.peekState() === "peekClosing" ? -leftSidebarWidth() : 0 }],
            opacity: peek.peekState() === "peekClosing" ? 0 : 1,
            transitionProperty:
              !reduceMotion() && peek.peekState() !== "pinning" ? "opacity, transform" : undefined,
            transitionDuration:
              reduceMotion() || peek.peekState() === "pinning" ? 0 : PEEK_CLOSE_ANIM_MS,
            transitionTimingFunction: MOTION.easeMove,
          }}
        >
          <SidebarShell testID="beatrice-sidebar-peek" forceExpanded>
            <If when={appMode() === "solo"} else={<TeamSidebarContent />}>
              <SoloSidebarContent />
            </If>
          </SidebarShell>
        </View>
      </If>

      {/* Upstream MainLayout.tsx:1512-1518 & TeamLayout.tsx:545-550: persistent top-left ChromeActions + compact ModeSwitcher when collapsed */}
      <If when={!settingsOpen()}>
        <ChromeActions
          isSidebarCollapsed={leftSidebarCollapsed()}
          onToggleSidebar={() => {
            // Pinning an open hover-peek drawer exits rail mode so it stays at full expanded width.
            if (leftSidebarCollapsed() && peek.isPeekVisible() && leftSidebarRail()) {
              setLeftSidebarRail(false);
            }
            leftSidebarCollapsed.set(!leftSidebarCollapsed());
          }}
          onToggleHoverChange={peek.onTriggerHoverChange}
          trailing={leftSidebarCollapsed() && appMode() === "team" ? <ModeSwitcher compact /> : undefined}
        />
      </If>

      <If when={settingsOpen()}>
        <SettingsView />
      </If>

      <If when={teamOnboardingOpen()}>
        <TeamOnboardingView />
      </If>

      {/* Upstream MainLayout.tsx:1679-1755: hoisted top-right chrome strip (detach on macOS + toggles + Win/Linux WindowControls) */}
      <View
        testID="window-chrome-top-right"
        desktop={WINDOW_NO_DRAG_DESKTOP}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          zIndex: 50,
          height: TITLE_BAR_HEIGHT,
          paddingRight: SPACE["2"],
          flexDirection: "row",
          alignItems: "center",
          gap: isMac() ? SPACE["1"] : SPACE["0.5"],
        }}
      >
        <If
          when={
            isMac() &&
            !settingsOpen() &&
            rightSidebarOpen() &&
            !rightSidebarDetached() &&
            (rightSidebarAvailable() || appMode() === "team")
          }
        >
          <RightSidebarDetach size="toolbar" onDetach={handleDetachRightSidebar} />
        </If>

        <If when={rightSidebarAvailable()}>
          <Button
            testID="solo-terminal-toggle-btn"
            desktop={WINDOW_NO_DRAG_DESKTOP}
            accessibilityLabel={terminalPanelVisible() ? tr("rsb.term.hidePanel") : tr("rsb.term.showPanel")}
            tooltip={beatriceTooltip(
              terminalPanelVisible() ? tr("rsb.term.hidePanel") : tr("rsb.term.showPanel"),
              "Ctrl+`",
              "bottom",
            )}
            onPress={toggleTerminalPanel}
            hoverStyle={{
              backgroundColor: themeColor(
                isMac() ? "titlebar-button-hover" : "titlebar-control-hover",
                tokens().surfaceHover,
              ),
            }}
            style={{
              width: 28,
              height: 28,
              borderRadius: isMac() ? RADIUS.md : 0,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: terminalPanelVisible()
                ? themeColor("surface-hover-soft", tokens().surface)
                : "transparent",
            }}
          >
            <Icon
              name="square-terminal"
              size={isMac() ? 16 : 14}
              color={
                terminalPanelVisible()
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("titlebar-icon", tokens().textSecondary)
              }
            />
          </Button>
        </If>

        <If when={!settingsOpen() && (rightSidebarAvailable() || appMode() === "team")}>
          <Button
            testID="toggle-right-sidebar-btn"
            desktop={WINDOW_NO_DRAG_DESKTOP}
            accessibilityLabel={
              !rightToggleState().collapsed
                ? tr("contentHeader.collapsePanel")
                : tr("contentHeader.expandPanel")
            }
            tooltip={beatriceTooltip(tr("tooltip.toggleRightSidebar"), "Mod+J", "bottom")}
            onPress={handleToggleRightSidebar}
            hoverStyle={{
              backgroundColor: themeColor(
                isMac() ? "titlebar-button-hover" : "titlebar-control-hover",
                tokens().surfaceHover,
              ),
            }}
            style={{
              width: 28,
              height: 28,
              borderRadius: isMac() ? RADIUS.md : 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="panel-right"
              size={isMac() ? 15 : 14}
              color={
                !rightToggleState().collapsed
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("titlebar-icon", tokens().textSecondary)
              }
            />
          </Button>
        </If>

        <If when={!isMac()}>
          <WindowControls />
        </If>
      </View>

      <RailPanelHost />
      <CommandPalette />
      <LearnSkillModal />
      <MarkdownTableModal />
      <MediaLightboxModal />
      <ToolPayloadLightbox />
      <TextLightbox />
      <AwbSshBrowseDialogHost />
      <ConfirmDialogHost />
      <WindowClosingOverlay visible={windowClosing()} />
    </View>
  );
}
