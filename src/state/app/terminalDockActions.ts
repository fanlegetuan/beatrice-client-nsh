import { computed } from "nsh";
import {
  mergeBackSingleRightSidebarTab,
  popoutTabIds,
} from "../../components/layout/sidebarWindowModel";
import {
  TERMINAL_DOCK_DEFAULT_HEIGHT,
  ensureWorkspaceTerminalTab,
  setTerminalDockMode,
  terminalBottomHeight,
  terminalBottomOpen,
  terminalDockMode,
  terminalTabsByWorkspace,
  terminalWorkspaceKey,
  type TerminalDockMode,
} from "../terminalDockStore";
import {
  activeWorkspace,
  ensureRightSidebarVisible,
  isRightSidebarCurrentlyVisible,
  rightSidebarTab,
} from "./coreSignals";
import type { RightSidebarTab } from "../../transport/types";

/**
 * Terminal "where / shown" controls — port of upstream `features/workspace-terminal/useTerminalDock.ts`
 * plus `MainLayout.handleToggleTerminal`.
 *
 * Upstream keeps three values: `dock` (persisted), `open` (bottom strip expanded) and `showing`
 * (right sidebar content currently on the terminal). Here `showing` is derived from the existing
 * right sidebar visibility (`isRightSidebarCurrentlyVisible && rightSidebarTab === "terminal"` or
 * a popped-out terminal tab), so there is a single source of truth for what the right sidebar displays.
 *
 * Switching hosts or visibility never touches the PTY: terminals belong to the workspace and keep
 * running (see `terminalDockStore` remote PTY map + replay buffer).
 */

/** Right sidebar tab shown instead of the terminal when nothing else was open before. */
const SIDEBAR_FALLBACK_TAB: RightSidebarTab = "diff";

/**
 * The tab the right sidebar showed before the terminal took over its content area, so hiding the
 * terminal goes back to it (upstream only flips `showing=false`; the sidebar keeps its own tab).
 */
let tabBeforeTerminal: RightSidebarTab = SIDEBAR_FALLBACK_TAB;

function showTerminalInSidebar(): void {
  const current = rightSidebarTab();
  if (current !== "terminal") tabBeforeTerminal = current;
  ensureRightSidebarVisible("terminal");
}

function leaveSidebarTerminal(): void {
  if (rightSidebarTab() === "terminal") rightSidebarTab.set(tabBeforeTerminal);
}

export const activeTerminalWorkspaceKey = computed(() =>
  terminalWorkspaceKey(activeWorkspace()?.rootUri ?? "awb://default"),
);

function activeWorkspaceHasTerminal(): boolean {
  return (terminalTabsByWorkspace()[activeTerminalWorkspaceKey()]?.length ?? 0) > 0;
}

/**
 * Whether the terminal is on screen at its current dock (upstream `terminalPanelVisible`):
 * requires the active workspace to have at least one terminal, so switching to a workspace
 * without terminals never leaves an empty bottom strip behind.
 */
export const terminalPanelVisible = computed(() => {
  if (!activeWorkspaceHasTerminal()) return false;
  if (terminalDockMode() === "bottom") return terminalBottomOpen();
  return (
    popoutTabIds().includes("terminal") ||
    (isRightSidebarCurrentlyVisible() && rightSidebarTab() === "terminal")
  );
});

/**
 * The right sidebar tab to actually render: when the terminal is docked at the bottom it has no
 * tab in the right sidebar (only one host may mount the same terminal), so a stale `"terminal"`
 * selection falls back to the next tab.
 */
export const effectiveRightSidebarTab = computed<RightSidebarTab>(() => {
  const tab = rightSidebarTab();
  return tab === "terminal" && terminalDockMode() === "bottom" ? SIDEBAR_FALLBACK_TAB : tab;
});

/** Upstream `setTerminalDock`: changing host also shows the terminal there. */
export function moveTerminalDock(next: TerminalDockMode): void {
  setTerminalDockMode(next);
  ensureWorkspaceTerminalTab(activeTerminalWorkspaceKey());
  if (next === "bottom") {
    // Enforce single-host invariant: close any popped-out terminal tab window before mounting bottom dock.
    if (popoutTabIds().includes("terminal")) {
      mergeBackSingleRightSidebarTab("terminal");
    }
    terminalBottomOpen.set(true);
    leaveSidebarTerminal();
  } else {
    terminalBottomOpen.set(false);
    showTerminalInSidebar();
  }
}

/** Show the terminal at its current dock, creating one for the workspace if it has none. */
export function showTerminalPanel(): void {
  ensureWorkspaceTerminalTab(activeTerminalWorkspaceKey());
  if (terminalDockMode() === "bottom") {
    if (!terminalBottomOpen()) terminalBottomHeight.set(TERMINAL_DOCK_DEFAULT_HEIGHT);
    terminalBottomOpen.set(true);
  } else {
    // Docked in the sidebar the terminal occupies its content area: open the sidebar first.
    showTerminalInSidebar();
  }
}

/** Collapse the panel only — never closes terminals. */
export function hideTerminalPanel(): void {
  if (terminalDockMode() === "bottom") {
    terminalBottomOpen.set(false);
  } else {
    leaveSidebarTerminal();
  }
}

/** Top-bar terminal button (upstream `MainLayout.handleToggleTerminal`): same button opens and closes. */
export function toggleTerminalPanel(): void {
  if (terminalPanelVisible()) hideTerminalPanel();
  else showTerminalPanel();
}

/**
 * `open-terminal` shortcut (upstream ⌃`, `MainLayout` useAppShortcut): docked at the bottom it is the
 * same toggle as the top-bar button; docked in the sidebar it only opens/focuses the terminal.
 */
export function openTerminalFromShortcut(): void {
  if (terminalDockMode() === "bottom") toggleTerminalPanel();
  else showTerminalPanel();
}
