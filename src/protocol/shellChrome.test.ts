import { expect, test } from "nsh/test";
import {
  ACTIVE_CHROME_CLUSTER_WIDTH,
  CHROME_ACTIONS_GEOMETRY,
  CHROME_ACTIONS_MAC_RIGHT_EDGE,
  CHROME_SLIDE_DURATION_MS,
  FADE_SWITCHER_DURATION_MS,
  INVISIBLE_DRAG_STRIP_HEIGHT,
  MAC_RIGHT_TOGGLE_WIDTH,
  MAC_RIGHT_TWO_TOGGLES_WIDTH,
  MANUAL_DRAG_DEAD_ZONE_PX,
  TITLE_BAR_HEIGHT,
  WIN_CONTROLS_WIDTH,
  WIN_CONTROLS_WITH_TOGGLES_WIDTH,
  chromeActionsHitHoleWidth,
  isDragBeyondDeadZone,
  resolveChromeActionsLeft,
  resolveContentHeaderGeometry,
  resolveHelpManualUrl,
  resolveWindowCloseAction,
  shouldHideContentHeader,
  winCaptionClusterWidth,
} from "../components/layout/chromeLayoutModel";

test("chromeLayoutModel: ChromeActions geometry, macOS fullscreen shift, and hit-hole overflow math", () => {
  expect(TITLE_BAR_HEIGHT).toBe(46);
  expect(CHROME_SLIDE_DURATION_MS).toBe(250);
  expect(CHROME_ACTIONS_GEOMETRY.defaultLeft).toBe(8);
  expect(CHROME_ACTIONS_GEOMETRY.macTrafficLightLeft).toBe(78);
  expect(CHROME_ACTIONS_GEOMETRY.clusterWidth).toBe(124);
  expect(CHROME_ACTIONS_GEOMETRY.teamClusterWidth).toBe(60);
  expect(CHROME_ACTIONS_MAC_RIGHT_EDGE).toBe(202);

  // macOS non-fullscreen clears traffic lights (78); fullscreen & Windows/Linux pin at 8
  expect(resolveChromeActionsLeft({ isMac: true, isFullscreen: false })).toBe(78);
  expect(resolveChromeActionsLeft({ isMac: true, isFullscreen: true })).toBe(8);
  expect(resolveChromeActionsLeft({ isMac: false, isFullscreen: false })).toBe(8);

  // Hit-hole width for narrow expanded sidebar (180px < 202px -> 22px overflow), rail (78px -> full 124px), wide (260px -> 0)
  expect(chromeActionsHitHoleWidth(180)).toBe(22);
  expect(chromeActionsHitHoleWidth(78)).toBe(124);
  expect(chromeActionsHitHoleWidth(260)).toBe(0);
  expect(chromeActionsHitHoleWidth(78, ACTIVE_CHROME_CLUSTER_WIDTH)).toBe(60);
});

test("chromeLayoutModel: ContentHeader empty-header hide rule, traffic-light inset, and Win/Mac spacers", () => {
  expect(winCaptionClusterWidth(3)).toBe(96);
  expect(WIN_CONTROLS_WIDTH).toBe(96);
  expect(WIN_CONTROLS_WITH_TOGGLES_WIDTH).toBe(156);
  expect(MAC_RIGHT_TOGGLE_WIDTH).toBe(36);
  expect(MAC_RIGHT_TWO_TOGGLES_WIDTH).toBe(68);

  // Empty header auto-hide: ONLY macOS + expanded sidebar visible + no injected header + no right sidebar toggle
  expect(
    shouldHideContentHeader({
      isMac: true,
      sidebarVisible: true,
      hasHeaderContent: false,
      rightSidebarAvailable: false,
    }),
  ).toBe(true);
  // Windows keeps empty header as drag strip
  expect(
    shouldHideContentHeader({
      isMac: false,
      sidebarVisible: true,
      hasHeaderContent: false,
      rightSidebarAvailable: false,
    }),
  ).toBe(false);
  // macOS with collapsed sidebar or right sidebar toggle keeps header visible
  expect(
    shouldHideContentHeader({
      isMac: true,
      sidebarVisible: false,
      hasHeaderContent: false,
      rightSidebarAvailable: false,
    }),
  ).toBe(false);
  expect(
    shouldHideContentHeader({
      isMac: true,
      sidebarVisible: true,
      hasHeaderContent: false,
      rightSidebarAvailable: true,
    }),
  ).toBe(false);

  // Windows collapsed sidebar with right sidebar closed reserves left ChromeActions + right 5-button cluster
  const winCollapsed = resolveContentHeaderGeometry({
    isMac: false,
    isFullscreen: false,
    sidebarVisible: false,
    showCollapsedActions: true,
    isSidebarRail: false,
    hasHeaderContent: true,
    rightSidebarAvailable: true,
    reserveRightChrome: true,
    topRightToggleCount: 2,
  });
  expect(winCollapsed.hidden).toBe(false);
  expect(winCollapsed.paddingLeft).toBe(8);
  expect(winCollapsed.collapsedSpacerWidth).toBe(68);
  expect(winCollapsed.rightSpacerWidth).toBe(156);
  expect(winCollapsed.isInvisibleChrome).toBe(false);

  // macOS non-fullscreen with sidebar collapsed gets 78px traffic-light paddingLeft
  const macCollapsed = resolveContentHeaderGeometry({
    isMac: true,
    isFullscreen: false,
    sidebarVisible: false,
    showCollapsedActions: true,
    isSidebarRail: false,
    hasHeaderContent: true,
    rightSidebarAvailable: true,
    reserveRightChrome: true,
    topRightToggleCount: 2,
  });
  expect(macCollapsed.needsTrafficLightInset).toBe(true);
  expect(macCollapsed.paddingLeft).toBe(78);
  expect(macCollapsed.rightSpacerWidth).toBe(68);

  // macOS non-fullscreen in rail mode carves chromeActionsHitHole
  const macRail = resolveContentHeaderGeometry({
    isMac: true,
    isFullscreen: false,
    sidebarVisible: false,
    showCollapsedActions: true,
    isSidebarRail: true,
    hasHeaderContent: true,
    rightSidebarAvailable: true,
    reserveRightChrome: false,
  });
  expect(macRail.needsTrafficLightInset).toBe(false);
  expect(macRail.chromeActionsHitHole).toBe(60);
  expect(macRail.rightSpacerWidth).toBe(0);

  // Settings invisible chrome: no sidebar, no collapsed actions -> borderless
  const settingsChrome = resolveContentHeaderGeometry({
    isMac: false,
    isFullscreen: false,
    sidebarVisible: false,
    showCollapsedActions: false,
    isSidebarRail: false,
    hasHeaderContent: false,
    rightSidebarAvailable: false,
    reserveRightChrome: true,
    topRightToggleCount: 0,
  });
  expect(settingsChrome.isInvisibleChrome).toBe(true);
  expect(settingsChrome.collapsedSpacerWidth).toBe(0);
  expect(settingsChrome.rightSpacerWidth).toBe(96);
});

test("chromeLayoutModel: FadeSwitcher constants, windowDrag dead zone, Help Manual URL, and WindowControls close guard", () => {
  expect(FADE_SWITCHER_DURATION_MS).toBe(220);
  expect(INVISIBLE_DRAG_STRIP_HEIGHT).toBe(50);
  expect(MANUAL_DRAG_DEAD_ZONE_PX).toBe(4);
  expect(isDragBeyondDeadZone(2, 2)).toBe(false);
  expect(isDragBeyondDeadZone(3, 3)).toBe(true);
  expect(isDragBeyondDeadZone(4, 0)).toBe(true);

  expect(resolveHelpManualUrl("https://cp.example.com///")).toBe("https://cp.example.com/help/");
  expect(resolveHelpManualUrl("http://127.0.0.1:8000")).toBe("http://127.0.0.1:8000/help/");
  expect(resolveHelpManualUrl("javascript:alert(1)")).toBeNull();
  expect(resolveHelpManualUrl("   ")).toBeNull();

  // Secondary windows close immediately even during streaming
  expect(
    resolveWindowCloseAction({ isSecondaryWindow: true, hasInFlightTurn: true, closing: false }),
  ).toBe("close-immediate");
  // Main window with in-flight turn prompts confirmation
  expect(
    resolveWindowCloseAction({ isSecondaryWindow: false, hasInFlightTurn: true, closing: false }),
  ).toBe("confirm-in-flight");
  // Main window idle enters closing overlay
  expect(
    resolveWindowCloseAction({ isSecondaryWindow: false, hasInFlightTurn: false, closing: false }),
  ).toBe("begin-closing");
  // Idempotent when already closing
  expect(
    resolveWindowCloseAction({ isSecondaryWindow: false, hasInFlightTurn: false, closing: true }),
  ).toBe("noop");
});

test("elevation setHexAlpha sets exact 0.2 scrim opacity without multiplying existing token alpha", async () => {
  const { setHexAlpha } = await import("../theme/elevation");
  // Light overlay-modal (#00000080, 50% alpha) -> exact 20% (#00000033), not 10% (#0000001a)
  expect(setHexAlpha("#00000080", 0.2)).toBe("#00000033");
  // Dark overlay-modal (#000000b3, 70% alpha) -> exact 20% (#00000033), not 14% (#00000024)
  expect(setHexAlpha("#000000b3", 0.2)).toBe("#00000033");
  // Opaque 6-digit hex -> exact 20%
  expect(setHexAlpha("#112233", 0.2)).toBe("#11223333");
});

test("requestMainWindowClose guards in-flight streaming turn via confirmation and activates windowClosing overlay", async () => {
  const { isStreaming } = await import("../state/appStore");
  const {
    requestMainWindowClose,
    resetWindowClosingState,
    windowClosing,
  } = await import("../components/layout/WindowControls");

  resetWindowClosingState();
  isStreaming.set(true);
  let closeCalls = 0;
  let confirmCalls = 0;

  // 1. Streaming + Cancel: confirmation runs once (re-entrant call ignored), cancel aborts close
  let resolveDialog: ((ok: boolean) => void) | null = null;
  const pCancel = requestMainWindowClose(
    null,
    () => {
      closeCalls += 1;
    },
    {
      confirmClose: () => {
        confirmCalls += 1;
        return new Promise<boolean>((r) => {
          resolveDialog = r;
        });
      },
    },
  );
  // Re-entrant second invocation while confirmation is open must be ignored
  void requestMainWindowClose(
    null,
    () => {
      closeCalls += 1;
    },
    { confirmClose: async () => true },
  );
  expect(confirmCalls).toBe(1);
  resolveDialog!(false);
  await pCancel;
  expect(closeCalls).toBe(0);
  expect(windowClosing()).toBe(false);

  // 2. Streaming + Confirm: activates windowClosing overlay and invokes close once
  await requestMainWindowClose(
    null,
    () => {
      closeCalls += 1;
    },
    { confirmClose: async () => true },
  );
  expect(closeCalls).toBe(1);
  expect(windowClosing()).toBe(true);

  // 3. Secondary window closes immediately even while streaming without triggering overlay
  resetWindowClosingState();
  await requestMainWindowClose(
    null,
    () => {
      closeCalls += 1;
    },
    { isSecondaryWindow: true },
  );
  expect(closeCalls).toBe(2);
  expect(windowClosing()).toBe(false);

  isStreaming.set(false);
  resetWindowClosingState();
});
