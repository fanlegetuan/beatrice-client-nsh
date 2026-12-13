/**
 * Pure geometry, visibility, and close-guard state model for M1 Shell Chrome:
 *   - `ChromeActions` (`components/layout/ChromeActions.tsx`, `chromeActionsGeometry.ts`)
 *   - `ContentHeader` (`components/layout/ContentHeader.tsx`)
 *   - `FadeSwitcher` (`components/layout/FadeSwitcher.tsx`)
 *   - `WindowControls` (`components/title-bar/WindowControls.tsx`)
 *   - `MenuButton` (`components/title-bar/MenuButton.tsx`)
 *   - `windowDrag` (`components/layout/windowDrag.tsx`)
 */

/** Shared top chrome bar height across Sidebar, ChromeActions, ContentHeader, RightSidebar, and WindowControls. */
export const TITLE_BAR_HEIGHT = 46;

/** Upstream `components/layout/chromeActionsGeometry.ts:9-25`. */
export const CHROME_ACTIONS_GEOMETRY = {
  /** Windows / Linux / macOS fullscreen left offset of ChromeActions. */
  defaultLeft: 8,
  /** macOS non-fullscreen left offset clearing 70px traffic lights + 8px breathing gap. */
  macTrafficLightLeft: 78,
  /** Full 4-button Solo cluster width (toggle + menu + back + forward: 4×28 + 3×4). */
  clusterWidth: 124,
  /** 2-button cluster width (toggle + menu: 2×28 + 1×4). */
  teamClusterWidth: 60,
} as const;

/** Active rendered cluster width in the NSH port (toggle + menu = 60px). */
export const ACTIVE_CHROME_CLUSTER_WIDTH = CHROME_ACTIONS_GEOMETRY.teamClusterWidth;

/** macOS non-fullscreen right edge of ChromeActions in window coordinates (`chromeActionsGeometry.ts:24-25`). */
export const CHROME_ACTIONS_MAC_RIGHT_EDGE =
  CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft + CHROME_ACTIONS_GEOMETRY.clusterWidth;

/** Upstream `chromeActionsGeometry.ts:36-39`: no-drag hit-hole overflow width when left panel is narrower than cluster right edge. */
export function chromeActionsHitHoleWidth(
  panelRightEdge: number,
  clusterWidth: number = CHROME_ACTIONS_GEOMETRY.clusterWidth,
): number {
  const macRightEdge = CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft + clusterWidth;
  const overflow = macRightEdge - panelRightEdge;
  return Math.min(clusterWidth, Math.max(0, overflow));
}

/** Upstream `ChromeActions.tsx:66`: left offset pinned to top-left corner, shifting only on macOS fullscreen toggle. */
export function resolveChromeActionsLeft(opts: { isMac: boolean; isFullscreen: boolean }): number {
  return opts.isMac && !opts.isFullscreen
    ? CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft
    : CHROME_ACTIONS_GEOMETRY.defaultLeft;
}

/** Upstream `ChromeActions.tsx:75` / `ContentHeader.tsx:153` transition duration (ms). */
export const CHROME_SLIDE_DURATION_MS = 250;

/** Upstream `ContentHeader.tsx:42-44`: Windows top-right button cluster width (28px buttons, 2px gap, 8px right inset). */
export function winCaptionClusterWidth(buttons: number): number {
  return buttons * 28 + Math.max(0, buttons - 1) * 2 + 8;
}

export const WIN_CONTROLS_WIDTH = winCaptionClusterWidth(3); // 96px (min, max, close)
export const WIN_CONTROLS_WITH_TOGGLES_WIDTH = winCaptionClusterWidth(5); // 156px (terminal, rsb, min, max, close)
export const WIN_CONTROLS_WITH_RSB_ONLY_WIDTH = winCaptionClusterWidth(4); // 126px (rsb, min, max, close)

/** Upstream `ContentHeader.tsx:52`: macOS top-right toggle spacer (`28px` + `8px` inset). */
export const MAC_RIGHT_TOGGLE_WIDTH = 36;
export const MAC_RIGHT_TWO_TOGGLES_WIDTH = 28 * 2 + 4 + 8; // 68px (terminal + rsb + right inset)
/** Upstream `RightSidebarShell.tsx:117` (`MAC_HEADER_ACTION_SPACER_PX = 100`): detach + terminal + rsb + gap-1*2 + pr-2. */
export const MAC_RIGHT_THREE_TOGGLES_WIDTH = 28 * 3 + 4 * 2 + 8; // 100px

/** Upstream `ContentHeader.tsx:60-67`: single decision source for hiding empty ContentHeader on macOS. */
export function shouldHideContentHeader(opts: {
  isMac: boolean;
  sidebarVisible: boolean;
  hasHeaderContent: boolean;
  rightSidebarAvailable: boolean;
}): boolean {
  return (
    opts.isMac &&
    opts.sidebarVisible &&
    !opts.hasHeaderContent &&
    !opts.rightSidebarAvailable
  );
}

export interface ContentHeaderGeometryInput {
  isMac: boolean;
  isFullscreen: boolean;
  sidebarVisible: boolean;
  showCollapsedActions: boolean;
  isSidebarRail: boolean;
  sidebarWidth?: number;
  hasHeaderContent: boolean;
  rightSidebarAvailable: boolean;
  /** True when ContentHeader sits at the window's right edge (right sidebar closed) and must reserve room for hoisted controls. */
  reserveRightChrome: boolean;
  /** Number of extra top-right toggles hosted above this header (0, 1 for RSB only, 2 for terminal + RSB). */
  topRightToggleCount?: 0 | 1 | 2;
  /** Cluster width reserved on the left when collapsed/rail (defaults to 2-button 60px active cluster). */
  clusterWidth?: number;
}

export interface ContentHeaderGeometry {
  hidden: boolean;
  showTrafficLights: boolean;
  needsTrafficLightInset: boolean;
  paddingLeft: number;
  chromeActionsHitHole: number;
  collapsedSpacerWidth: number;
  isInvisibleChrome: boolean;
  rightSpacerWidth: number;
}

/** Pure mirror of `ContentHeader.tsx:101-216` spacer, inset, border, and hit-hole math. */
export function resolveContentHeaderGeometry(
  input: ContentHeaderGeometryInput,
): ContentHeaderGeometry {
  const clusterWidth = input.clusterWidth ?? ACTIVE_CHROME_CLUSTER_WIDTH;
  const hidden = shouldHideContentHeader({
    isMac: input.isMac,
    sidebarVisible: input.sidebarVisible,
    hasHeaderContent: input.hasHeaderContent,
    rightSidebarAvailable: input.rightSidebarAvailable,
  });
  const showTrafficLights = input.isMac && !input.isFullscreen;
  const needsTrafficLightInset = showTrafficLights && !input.sidebarVisible && !input.isSidebarRail;
  const paddingLeft = needsTrafficLightInset ? CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft : 8;

  const chromeActionsHitHole =
    showTrafficLights && (input.isSidebarRail || input.sidebarVisible)
      ? chromeActionsHitHoleWidth(
          input.isSidebarRail
            ? CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft
            : (input.sidebarWidth ?? CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft + clusterWidth),
          clusterWidth,
        )
      : 0;

  const isInvisibleChrome = !input.sidebarVisible && !input.showCollapsedActions;
  const collapsedSpacerWidth = input.showCollapsedActions ? clusterWidth + 8 : 0;

  const toggles = input.topRightToggleCount ?? (input.rightSidebarAvailable ? 2 : 0);
  let rightSpacerWidth = 0;
  if (input.reserveRightChrome) {
    if (input.isMac) {
      rightSpacerWidth =
        toggles === 2
          ? MAC_RIGHT_TWO_TOGGLES_WIDTH
          : toggles === 1
            ? MAC_RIGHT_TOGGLE_WIDTH
            : 0;
    } else {
      rightSpacerWidth = winCaptionClusterWidth(3 + toggles);
    }
  }

  return {
    hidden,
    showTrafficLights,
    needsTrafficLightInset,
    paddingLeft,
    chromeActionsHitHole,
    collapsedSpacerWidth,
    isInvisibleChrome,
    rightSpacerWidth,
  };
}

/** Upstream `FadeSwitcher.tsx:74`: 220ms opacity ease-out curve. */
export const FADE_SWITCHER_DURATION_MS = 220;
export const FADE_SWITCHER_EASING = "cubic-bezier(0.16, 1, 0.3, 1)" as const;

/** Upstream `windowDrag.tsx:51, 62`: default invisible drag strip height & manual drag dead zone. */
export const INVISIBLE_DRAG_STRIP_HEIGHT = 50;
export const MANUAL_DRAG_DEAD_ZONE_PX = 4;

export function isDragBeyondDeadZone(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= MANUAL_DRAG_DEAD_ZONE_PX;
}

/** Upstream `MenuButton.tsx:38`: safely builds `${controlPlaneUrl}/help/` for external browser launch. */
export function resolveHelpManualUrl(controlPlaneUrl: string | null | undefined): string | null {
  const trimmed = (controlPlaneUrl ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  return `${trimmed}/help/`;
}

export type WindowCloseResolution =
  | "noop"
  | "close-immediate"
  | "prompt-close-behavior"
  | "hide-to-tray"
  | "confirm-in-flight"
  | "begin-closing";

/** Upstream `WindowControls.tsx:80-161`: resolves what clicking the window close button should do. */
export function resolveWindowCloseAction(opts: {
  isSecondaryWindow: boolean;
  hasInFlightTurn: boolean;
  closing: boolean;
  platformOs?: string;
  windowsCloseBehavior?: "tray" | "quit" | null;
}): WindowCloseResolution {
  if (opts.closing) return "noop";
  if (opts.isSecondaryWindow) return "close-immediate";
  if (opts.platformOs === "windows") {
    if (opts.windowsCloseBehavior === null) return "prompt-close-behavior";
    if (opts.windowsCloseBehavior === "tray") return "hide-to-tray";
  }
  if (opts.hasInFlightTurn) return "confirm-in-flight";
  return "begin-closing";
}
