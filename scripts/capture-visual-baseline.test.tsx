/**
 * Visual parity screenshot capture suite for Beatrice NSH (M0).
 *
 * - Default headless `nsh test` exercises every scenario, viewport resize, and theme switch
 *   (skipping pixel rasterization when `app.screenshot` throws `ERR_NSH_TEST_UNSUPPORTED`).
 * - Graphical target capture writes all 18 PNGs into `docs/visual-baseline/nsh/`:
 *     ./scripts/capture-nsh-screenshots.sh [--target web|linux|windows|macos|gpui]
 */
import { expect, open, test } from "nsh/test";

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "820x768", width: 820, height: 768 },
] as const;

const THEMES = ["cindy-dark", "cindy-light"] as const;
const OUT_DIR = "docs/visual-baseline/nsh";

async function captureShot(app: Awaited<ReturnType<typeof open>>, path: string): Promise<void> {
  try {
    const bytes = await app.screenshot(path);
    expect(bytes.length).toBeGreaterThan(0);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    const msg = err instanceof Error ? err.message : String(err);
    // Headless nsh test does not rasterize pixels; allow flow & selector verification to pass.
    if (
      code === "ERR_NSH_TEST_UNSUPPORTED" ||
      /needs a real platform|--target|headless|unsupported/i.test(msg)
    ) {
      return;
    }
    throw err;
  }
}

async function switchTheme(app: Awaited<ReturnType<typeof open>>, theme: (typeof THEMES)[number]) {
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  await app.press("id:settings-tab-appearance");
  await app.waitFor(`id:theme-option-${theme}`);
  await app.press(`id:theme-option-${theme}`);
  await app.press("id:settings-close-btn");
  if (app.shows("id:toast-dismiss-theme-applied")) {
    await app.press("id:toast-dismiss-theme-applied");
  }
  await app.waitFor("id:app-toast-theme-applied", { state: "gone" });
}

for (const theme of THEMES) {
  test(`capture visual baseline (${theme}) across 3 viewports and deterministic Demo scenarios`, async () => {
    const app = await open("../App.tsx", {
      width: 1440,
      height: 900,
      platform: "linux",
    });

    await app.press("id:login-demo-btn");
    await app.waitFor("id:solo-workspace");
    if (app.shows("id:solo-resume-dismiss-btn")) {
      await app.press("id:solo-resume-dismiss-btn");
    }

    if (theme !== "cindy-dark") {
      await switchTheme(app, theme);
    }

    // 1. Primary Solo session across all 3 required viewports (1440x900, 1024x768, 820x768)
    for (const vp of VIEWPORTS) {
      await app.setViewport(vp.width, vp.height);
      await captureShot(app, `${OUT_DIR}/solo-main-${vp.name}-${theme}.png`);
    }

    // Reset to desktop viewport for scenario matrix
    await app.setViewport(1440, 900);

    // 2. Long multi-turn conversation (WorkGroup, Diff, Table, NavRail)
    await app.press("id:solo-session-sess-demo-long");
    await app.waitFor("id:solo-textview-msg-long-a1");
    await captureShot(app, `${OUT_DIR}/solo-long-1440x900-${theme}.png`);

    // 3. Plan review + Todo list scenario
    await app.press("id:solo-session-sess-demo-plan");
    await app.waitFor("id:solo-plan-viewer-card");
    await captureShot(app, `${OUT_DIR}/solo-plan-1440x900-${theme}.png`);

    // 4. Error + retry banner scenario
    await app.press("id:solo-session-sess-demo-error");
    await app.waitFor("id:solo-error-retry-banner");
    await captureShot(app, `${OUT_DIR}/solo-error-1440x900-${theme}.png`);

    // 5. Empty session / NewChatHomeView
    await app.press("id:solo-session-sess-demo-2");
    await app.waitFor("id:solo-home-view");
    await captureShot(app, `${OUT_DIR}/solo-empty-1440x900-${theme}.png`);

    // 6. Team Inbox + Issue Detail
    await app.press("id:mode-switcher-trigger");
    await app.waitFor("id:mode-switch-team");
    await app.press("id:mode-switch-team");
    await app.waitFor("id:team-workspace");
    await captureShot(app, `${OUT_DIR}/team-inbox-1440x900-${theme}.png`);

    // 7. Settings Appearance overlay
    await app.press("id:open-settings-btn");
    await app.waitFor("id:settings-dialog");
    await app.press("id:settings-tab-appearance");
    await captureShot(app, `${OUT_DIR}/settings-appearance-1440x900-${theme}.png`);
    await app.press("id:settings-close-btn");
  });
}
