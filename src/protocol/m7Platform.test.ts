import { Storage } from "nsh";
import type { Display, WindowPlacement, WindowRef, WindowState } from "nsh/desktop";
import { expect, open, test } from "nsh/test";
import {
  applyAppUpdateAction,
  availableAppUpdate,
  cancelAppUpdateDownload,
  checkAppUpdateAction,
  computeUpdatePercent,
  downloadAppUpdateAction,
  formatBytesMb,
  formatSpeedLabel,
  getAppVersionSummary,
  resetUpdaterState,
  setUpdaterBridgeForTesting,
  updateDownloadProgress,
  updaterError,
  updaterInstallScheduledOnQuit,
  updaterStatus,
  type UpdaterBridge,
} from "../app/updaterModel";
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  MAIN_WINDOW_PLACEMENT_STORAGE_KEY,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  attachMainWindowPersistence,
  boundsFillWorkArea,
  fitRestoreSize,
  loadPersistedWindowPlacement,
  planWindowPlacementRestore,
  sanitizePlacementForSave,
  savePersistedWindowPlacement,
} from "../app/windowStateModel";
import {
  AUTO_RELAUNCH_DELAY_MS,
  FADE_FALLBACK_MS,
  FIRST_LAUNCH_MIN_DISPLAY_MS,
  RETURNING_SESSION_FADE_FALLBACK_MS,
  RETURNING_SESSION_MIN_DISPLAY_MS,
  isSplashFailurePhase,
  resolveSplashFadeMs,
  resolveSplashMinDisplayMs,
  shouldSplashShowSpinner,
  shouldSplashUnmount,
  splashPhaseForFixture,
  splashSubtitleKeyFor,
  splashTitleKeyFor,
} from "../components/splash/splashModel";
import {
  TEAM_ONBOARDING_SEARCH_FROM,
  buildOnboardingSummaryParts,
  buildTemplateInstallItems,
  canSubmitTeamOnboarding,
  computeOnboardingEmployeeCount,
  extractTemplateContentItems,
  needsTeamOnboarding,
  registerTeamOnboardingEscapeHandler,
  requestTeamOnboardingEscape,
} from "../features/team/teamOnboardingModel";
import { installTeamTemplate } from "../transport/team/spacesApi";
import { completeTeamOnboarding } from "../transport/teamP1Client";
import { ensureBeatriceEmployee } from "../transport/teamP2Client";
import type { AwbSessionCredentials } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.test.local",
  nodeId: "node-1",
  nodeUrl: "https://node.test.local",
  nodeAccessToken: "tok-m7",
  nodeExpiresAt: Date.now() + 3600_000,
  userId: "usr-1",
  username: "allen",
  displayName: "Allen",
};

const PRIMARY_DISPLAY: Display = {
  id: "disp-1",
  bounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } },
  visibleBounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
  primary: true,
  name: "Primary",
  scaleFactor: 1.5,
  cutouts: [],
};

test("M7 Window State Persistence: Windows Snap work-area guard, display fitting, and cold-restart Storage roundtrip", async () => {
  await Storage.clear();

  // 1. Upstream issue #9461 Windows Snap guard (2px tolerance)
  expect(
    boundsFillWorkArea(
      { x: 0, y: 0, width: 1920, height: 1039 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
  ).toBe(true);
  expect(
    boundsFillWorkArea(
      { x: 100, y: 80, width: 1280, height: 800 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
  ).toBe(false);

  // Saving a normal Windows rect that fills the work area upgrades to maximized & preserves last legal normal rect
  const lastLegal = { origin: { x: 120, y: 60 }, size: { width: 1280, height: 800 } };
  const snapState: WindowState = {
    mode: "normal",
    minimized: false,
    visible: true,
    focused: true,
    bounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
    contentBounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
    placement: { mode: "normal", bounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } } },
    display: PRIMARY_DISPLAY,
    scaleFactor: 1.5,
  };
  const sanitized = sanitizePlacementForSave(snapState, lastLegal, "windows");
  expect(sanitized.placement?.mode).toBe("maximized");
  expect(sanitized.placement?.bounds).toEqual(lastLegal);

  // Minimized window must NOT overwrite persisted bounds
  const minimizedRes = sanitizePlacementForSave({ ...snapState, minimized: true }, lastLegal, "windows");
  expect(minimizedRes.placement).toBe(null);

  // 2. Disconnected external monitor clamps safely back inside primary visibleBounds & >= 800x600
  const orphaned: WindowPlacement = {
    mode: "normal",
    bounds: { origin: { x: 3400, y: 900 }, size: { width: 640, height: 480 } },
  };
  const restored = planWindowPlacementRestore(orphaned, [PRIMARY_DISPLAY], "windows");
  expect(restored?.mode).toBe("normal");
  expect(restored?.bounds.size.width).toBe(MIN_WINDOW_WIDTH);
  expect(restored?.bounds.size.height).toBe(MIN_WINDOW_HEIGHT);
  expect((restored?.bounds.origin.x ?? 0) + (restored?.bounds.size.width ?? 0) <= 1920).toBe(true);
  expect((restored?.bounds.origin.y ?? 0) + (restored?.bounds.size.height ?? 0) <= 1040).toBe(true);

  // Older persisted snap-filled Windows rect restores as maximized with default restore rect
  const legacySnap: WindowPlacement = {
    mode: "normal",
    bounds: { origin: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
  };
  const upgraded = planWindowPlacementRestore(legacySnap, [PRIMARY_DISPLAY], "windows");
  expect(upgraded?.mode).toBe("maximized");
  expect(upgraded?.bounds.size.width).toBe(DEFAULT_WINDOW_WIDTH);
  expect(upgraded?.bounds.size.height).toBe(DEFAULT_WINDOW_HEIGHT);

  // 3. Cold-restart persistence & attachMainWindowPersistence mock WindowRef roundtrip
  const savedPlacement: WindowPlacement = {
    mode: "normal",
    bounds: { origin: { x: 140, y: 90 }, size: { width: 1360, height: 840 } },
  };
  await savePersistedWindowPlacement(savedPlacement);
  expect(await Storage.getItem(MAIN_WINDOW_PLACEMENT_STORAGE_KEY)).not.toBe(null);
  const loaded = await loadPersistedWindowPlacement();
  expect(loaded).toEqual(savedPlacement);

  let appliedPlacement: WindowPlacement | null = null;
  let currentWinState: WindowState = {
    ...snapState,
    bounds: { origin: { x: 200, y: 110 }, size: { width: 1440, height: 900 } },
    placement: { mode: "normal", bounds: { origin: { x: 200, y: 110 }, size: { width: 1440, height: 900 } } },
  };
  const listeners: Record<string, Array<() => void>> = {};
  const mockWin = {
    id: "main",
    main: true,
    parent: null,
    state: () => currentWinState,
    setPlacement: (p: WindowPlacement) => {
      appliedPlacement = p;
    },
    on: (ev: string, fn: () => void) => {
      (listeners[ev] ??= []).push(fn);
      return () => {
        listeners[ev] = (listeners[ev] ?? []).filter((f) => f !== fn);
      };
    },
  } as unknown as WindowRef;

  const handle = attachMainWindowPersistence(mockWin, {
    getDisplays: () => [PRIMARY_DISPLAY],
    platformOs: "windows",
    debounceMs: 5,
  });
  await new Promise((r) => setTimeout(r, 15));
  expect(appliedPlacement).toEqual(savedPlacement);

  // Simulate resize + flushNow -> new bounds persisted across cold reload
  currentWinState = {
    ...currentWinState,
    placement: { mode: "maximized", bounds: { origin: { x: 210, y: 120 }, size: { width: 1400, height: 880 } } },
  };
  await handle.flushNow();
  const afterFlush = await loadPersistedWindowPlacement();
  expect(afterFlush?.mode).toBe("maximized");
  expect(afterFlush?.bounds.size.width).toBe(1400);
  handle.dispose();
});

test("M7 Auto-Updater (nsh/updater) & Splash state machine pure logic", async () => {
  resetUpdaterState();
  let installedRestart = false;
  let installedQuit = false;
  const mockBridge: UpdaterBridge = {
    shellInfo: () => ({ version: "0.1.0", build: 1, nshVersion: "0.9.0", packages: true }),
    runningPackage: () => null,
    checkForUpdate: async () => ({
      version: "0.2.0",
      notes: "Windows IME & Team Onboarding improvements",
      url: "https://downloads.test.local/beatrice-0.2.0.exe",
      canInstall: true,
      shell: false,
    }),
    downloadUpdate: async (onProgress, opts) => {
      onProgress?.({ received: 25 * 1024 * 1024, total: 50 * 1024 * 1024 });
      if (opts?.signal?.aborted) throw new Error("aborted");
      onProgress?.({ received: 50 * 1024 * 1024, total: 50 * 1024 * 1024 });
    },
    installAndRestart: async () => {
      installedRestart = true;
    },
    installOnQuit: async () => {
      installedQuit = true;
    },
  };
  setUpdaterBridgeForTesting(mockBridge);
  try {
    expect(getAppVersionSummary().packaged).toBe(true);
    expect(formatBytesMb(10 * 1024 * 1024)).toBe("10.0 MB");
    expect(computeUpdatePercent({ received: 50, total: 200 })).toBe(25);
    expect(formatSpeedLabel(5 * 1024 * 1024, 1000)).toBe("5.0 MB/s");

    const upd = await checkAppUpdateAction({ locale: "zh-CN" });
    expect(upd?.version).toBe("0.2.0");
    expect(updaterStatus()).toBe("available");
    expect(availableAppUpdate()?.notes).toContain("Windows IME");

    const ok = await downloadAppUpdateAction();
    expect(ok).toBe(true);
    expect(updaterStatus()).toBe("ready");
    expect(updateDownloadProgress().percent).toBe(100);

    expect(await applyAppUpdateAction("on-quit")).toBe(true);
    expect(installedQuit).toBe(true);
    expect(updaterInstallScheduledOnQuit()).toBe(true);

    expect(await applyAppUpdateAction("restart")).toBe(true);
    expect(installedRestart).toBe(true);

    // Abort & error handling
    cancelAppUpdateDownload();
    setUpdaterBridgeForTesting({
      ...mockBridge,
      checkForUpdate: async () => {
        throw new Error("network offline");
      },
    });
    expect(await checkAppUpdateAction({ quiet: false })).toBe(null);
    expect(updaterStatus()).toBe("error");
    expect(updaterError()?.kind).toBe("manifest");
  } finally {
    setUpdaterBridgeForTesting(null);
    resetUpdaterState();
  }

  // Splash timing & phase constants match upstream useSplash.ts
  expect(FIRST_LAUNCH_MIN_DISPLAY_MS).toBe(3000);
  expect(RETURNING_SESSION_MIN_DISPLAY_MS).toBe(2000);
  expect(FADE_FALLBACK_MS).toBe(500);
  expect(RETURNING_SESSION_FADE_FALLBACK_MS).toBe(350);
  expect(AUTO_RELAUNCH_DELAY_MS).toBe(1500);
  expect(resolveSplashMinDisplayMs(false, false)).toBe(3000);
  expect(resolveSplashMinDisplayMs(true, false)).toBe(2000);
  expect(resolveSplashMinDisplayMs(false, true)).toBe(0);
  expect(resolveSplashFadeMs(true, false)).toBe(350);
  expect(resolveSplashFadeMs(false, true)).toBe(10);
  expect(splashPhaseForFixture("failed")).toBe("splash_failed");
  expect(splashPhaseForFixture("manifest_failed")).toBe("splash_manifest_failed");
  expect(splashTitleKeyFor("splash_updating")).toBe("splash.tips.updating");
  expect(splashSubtitleKeyFor("splash_spawn_failed")).toBe("splash.spawnFailed.description");
  expect(isSplashFailurePhase("splash_download_failed")).toBe(true);
  expect(shouldSplashShowSpinner("splash_checking")).toBe(true);
  expect(shouldSplashShowSpinner("splash_manifest_failed")).toBe(false);
  expect(shouldSplashUnmount("splash_skipped", null)).toBe(true);
  expect(shouldSplashUnmount("splash_done", "updating")).toBe(false);
});

test("M7 Team Onboarding pure model & Real wire contracts (/employees/beatrice model+effort pair & /me/onboarding/complete)", async () => {
  expect(TEAM_ONBOARDING_SEARCH_FROM).toBe(6);
  expect(needsTeamOnboarding(null, 0)).toBe(false);
  expect(needsTeamOnboarding({ onboarded_at: null }, 0)).toBe(true);
  expect(needsTeamOnboarding({ onboarded_at: "2026-12-01T00:00:00Z" }, 0)).toBe(false);
  expect(needsTeamOnboarding({ onboarded_at: null }, 1)).toBe(false);

  expect(
    canSubmitTeamOnboarding({
      busy: false,
      hasCreatedSpace: false,
      draftNameValid: true,
      needsRuntime: true,
      model: "claude-sonnet-4-6",
      templateSelected: false,
      templateReady: true,
    }),
  ).toBe(true);
  expect(
    canSubmitTeamOnboarding({
      busy: false,
      hasCreatedSpace: false,
      draftNameValid: true,
      needsRuntime: true,
      model: "",
      templateSelected: false,
      templateReady: true,
    }),
  ).toBe(false);
  expect(computeOnboardingEmployeeCount(true, 3)).toBe(4);
  expect(
    buildOnboardingSummaryParts({
      spaceName: "Platform",
      unnamedLabel: "Untitled",
      employeeCount: 1,
      employeesLabel: "1 employee",
      noEmployeesLabel: "No employees",
      templateLabel: "Kit",
    }),
  ).toEqual(["Platform", "1 employee", "Kit"]);

  // Wire contract verification: ensureBeatriceEmployee MUST include effort="" whenever model is set (employees.py:968)
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    calls.push({
      method: (init?.method ?? "GET").toUpperCase(),
      url: String(input),
      body: typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify({ id: "emp-bea-1", created: true }), { status: 200 });
  }) as typeof fetch;

  try {
    await ensureBeatriceEmployee(MOCK_CREDS, "sp-1", {
      engine: "claude",
      language: "zh",
      model: "claude-sonnet-4-6",
      effort: "",
    });
    await completeTeamOnboarding(MOCK_CREDS);
    const beaCall = calls.find((c) => c.url.endsWith("/team/v1/spaces/sp-1/employees/beatrice"));
    expect(beaCall?.method).toBe("POST");
    expect(beaCall?.body).toEqual({
      engine: "claude",
      language: "zh",
      model: "claude-sonnet-4-6",
      effort: "",
    });
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/team/v1/me/onboarding/complete"))).toBe(true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("M7 Headless UI E2E: AppUpdaterCard, SplashScreen phases/progress/offline escape, and TeamOnboardingView wizard", async () => {
  await using app = await open("./fixtures/m7PlatformHarness.tsx", {
    width: 1280,
    height: 860,
  });

  // 1. AppUpdaterCard in Settings -> About (including error-state manual download fallback)
  await app.waitFor("id:settings-updater-card");
  expect(app.shows("id:settings-updater-version")).toBe(true);
  await app.press("id:settings-updater-check-btn");
  await app.press("id:m7-updater-error-url");
  await app.waitFor("id:settings-updater-error");
  expect(app.shows("id:settings-updater-error-download-btn")).toBe(true);

  // 2. SplashScreen updating progress & failure states
  await app.press("id:m7-splash-updating");
  await app.waitFor("id:splash-root");
  expect(app.shows("id:splash-progress-track")).toBe(true);
  expect(app.shows("id:splash-progress-stats")).toBe(true);

  await app.press("id:m7-splash-manifest-failed");
  await app.waitFor("id:splash-primary-action-btn");
  expect(app.shows("id:splash-continue-offline-btn")).toBe(true);

  await app.press("id:m7-splash-spawn-failed");
  await app.waitFor("id:splash-primary-action-btn");

  // 2b. P0 Regression: returning-session hydration signal update MUST NOT clear minTimer or freeze splash
  await app.press("id:m7-splash-live-returning");
  await new Promise((r) => setTimeout(r, 120));
  expect(app.shows("id:splash-root")).toBe(false);

  await app.press("id:m7-splash-clear");

  // 3. TeamOnboardingView full-page wizard (Blank + Template + Amadeus + Create)
  await app.press("id:m7-open-onboarding");
  await app.waitFor("id:team-onboarding-view");
  expect(app.shows("id:team-onboarding-start-section")).toBe(true);
  expect(app.shows("id:team-onboarding-assistant-section")).toBe(true);
  expect(app.shows("id:team-onboarding-runtime-fields")).toBe(true);

  await app.type("id:team-onboarding-name-input", "Windows Release Squad");
  await app.press("id:team-onboarding-advanced-toggle");
  await app.waitFor("id:team-onboarding-slug-input");
  await app.press("id:team-onboarding-engine-codex");
  await app.press("id:team-onboarding-effort-high");
  await app.press("id:team-onboarding-submit-btn");
  await new Promise((r) => setTimeout(r, 80));
  expect(app.shows("id:team-onboarding-view")).toBe(false);
});

test("M7 audit regressions: fitRestoreSize 1px inset on 150% DPI display, template install items CP wire contract, and Escape registry", async () => {
  // 1. Upstream mainWindowWorkAreaBounds.ts:191-203 — 150% DPI 1280x680 work area leaves 1px inset
  expect(fitRestoreSize(1400, 1280, MIN_WINDOW_WIDTH)).toBe(1279);
  expect(fitRestoreSize(800, 680, MIN_WINDOW_HEIGHT)).toBe(679);
  expect(fitRestoreSize(900, 800, MIN_WINDOW_WIDTH)).toBe(800);
  const dpi150Display: Display = {
    id: "win-150",
    name: "150% Laptop",
    primary: true,
    bounds: { origin: { x: 0, y: 0 }, size: { width: 1280, height: 720 } },
    visibleBounds: { origin: { x: 0, y: 0 }, size: { width: 1280, height: 680 } },
    scaleFactor: 1.5,
    cutouts: [],
  };
  const restored = planWindowPlacementRestore(
    { mode: "normal", bounds: { origin: { x: 0, y: 0 }, size: { width: 1400, height: 860 } } },
    [dpi150Display],
    "windows",
  );
  expect(restored?.mode).toBe("normal");
  expect(restored?.bounds.size.width).toBe(1279);
  expect(restored?.bounds.size.height).toBe(679);

  // 2. Template content extraction + installTeamTemplate exact CP `items` wire contract (templates.py:437-499)
  const items = extractTemplateContentItems({
    employees: [{ key: "e1", name: "QA Bot" }],
    skills: [{ key: "s1", name: "release-gate" }],
    workflows: [{ key: "w1", name: "Release Flow" }],
  });
  expect(items.map((i) => i.key)).toEqual(["s1", "e1", "w1"]);
  const wireItems = buildTemplateInstallItems(items, {
    engine: "codex",
    model: "gpt-5.4",
    effort: "high",
  });
  expect(wireItems).toEqual({
    s1: { action: "create", name: "release-gate" },
    e1: {
      action: "create",
      name: "QA Bot",
      engine: "codex",
      model: "gpt-5.4",
      effort: "high",
      env: {},
    },
    w1: { action: "create", name: "Release Flow" },
  });

  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    calls.push({
      method: (init?.method ?? "GET").toUpperCase(),
      url: String(input),
      body: typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify({ install_id: "inst-m7-1" }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await installTeamTemplate(MOCK_CREDS, "tpl-1", "sp-1", undefined, wireItems);
    expect(res.installId).toBe("inst-m7-1");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.url).toContain("/team/v1/templates/tpl-1/install");
    expect(calls[0]?.body).toEqual({ space_id: "sp-1", items: wireItems });
  } finally {
    globalThis.fetch = origFetch;
  }

  // 3. Escape handler registry delegates cleanly
  let escapeCalls = 0;
  registerTeamOnboardingEscapeHandler(() => {
    escapeCalls += 1;
  });
  requestTeamOnboardingEscape();
  expect(escapeCalls).toBe(1);
  registerTeamOnboardingEscapeHandler(null);
});
