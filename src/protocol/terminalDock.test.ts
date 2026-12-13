import { expect, test } from "nsh/test";
import {
  effectiveRightSidebarTab,
  hideTerminalPanel,
  moveTerminalDock,
  openTerminalFromShortcut,
  showTerminalPanel,
  rightSidebarOpen,
  rightSidebarTab,
  terminalPanelVisible,
  toggleTerminalPanel,
} from "../state/appStore";
import {
  TERMINAL_DOCK_DEFAULT,
  TERMINAL_DOCK_DEFAULT_HEIGHT,
  clearAllWorkspaceTerminals,
  terminalBottomHeight,
  terminalBottomOpen,
  terminalDockMode,
  terminalTabsByWorkspace,
} from "../state/terminalDockStore";

// Port of upstream features/workspace-terminal/useTerminalDock.ts + MainLayout.handleToggleTerminal semantics.
test("terminal dock: bottom default, toggle creates + shows, host switch moves visibility, hide keeps PTY tabs", () => {
  expect(TERMINAL_DOCK_DEFAULT).toBe("bottom");
  expect(TERMINAL_DOCK_DEFAULT_HEIGHT).toBe(280);

  terminalDockMode.set("bottom");
  terminalBottomOpen.set(false);
  terminalTabsByWorkspace.set({});
  rightSidebarTab.set("terminal");
  rightSidebarOpen.set(true);

  // Docked at the bottom the terminal has no right sidebar tab: stale selection falls back.
  expect(effectiveRightSidebarTab()).toBe("diff");
  // No terminal in the active workspace => not visible even if the strip flag were set.
  expect(terminalPanelVisible()).toBe(false);

  // First toggle ensures a terminal and expands the strip (upstream openTerminalInHost path).
  toggleTerminalPanel();
  expect((terminalTabsByWorkspace()["awb://default"] ?? []).length).toBe(1);
  expect(terminalBottomOpen()).toBe(true);
  expect(terminalPanelVisible()).toBe(true);

  // Second toggle only collapses — the terminal tab survives.
  terminalBottomHeight.set(400);
  toggleTerminalPanel();
  expect(terminalBottomOpen()).toBe(false);
  expect((terminalTabsByWorkspace()["awb://default"] ?? []).length).toBe(1);

  // Re-opening uses the default height (upstream does not remember height across collapse).
  toggleTerminalPanel();
  expect(terminalBottomHeight()).toBe(TERMINAL_DOCK_DEFAULT_HEIGHT);

  // Move to sidebar: strip closes, right sidebar opens on the terminal tab.
  rightSidebarOpen.set(false);
  moveTerminalDock("sidebar");
  expect(terminalDockMode()).toBe("sidebar");
  expect(terminalBottomOpen()).toBe(false);
  expect(rightSidebarOpen()).toBe(true);
  expect(rightSidebarTab()).toBe("terminal");
  expect(effectiveRightSidebarTab()).toBe("terminal");
  expect(terminalPanelVisible()).toBe(true);

  // Hide in sidebar dock switches the sidebar back to its tabs, never closes the terminal.
  hideTerminalPanel();
  expect(rightSidebarTab()).toBe("diff");
  expect(terminalPanelVisible()).toBe(false);
  expect((terminalTabsByWorkspace()["awb://default"] ?? []).length).toBe(1);

  // Hiding returns the sidebar to the tab it showed before the terminal took over (not always Diff).
  rightSidebarTab.set("files");
  showTerminalPanel();
  expect(rightSidebarTab()).toBe("terminal");
  hideTerminalPanel();
  expect(rightSidebarTab()).toBe("files");

  // Sidebar dock: the shortcut only opens (never hides), unlike the bottom dock toggle.
  openTerminalFromShortcut();
  openTerminalFromShortcut();
  expect(terminalPanelVisible()).toBe(true);

  // Move back to bottom: shown there immediately.
  moveTerminalDock("bottom");
  expect(terminalDockMode()).toBe("bottom");
  expect(terminalBottomOpen()).toBe(true);
  expect(terminalPanelVisible()).toBe(true);
});

test("terminal dock: sign-out clears terminals and collapses the strip", () => {
  clearAllWorkspaceTerminals();
  terminalDockMode.set("bottom");
  toggleTerminalPanel();
  expect(terminalBottomOpen()).toBe(true);
  clearAllWorkspaceTerminals();
  expect(terminalBottomOpen()).toBe(false);
  expect(terminalPanelVisible()).toBe(false);
});
