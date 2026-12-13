#!/usr/bin/env node
/**
 * Windows Release Pre-Flight Validator (`M7` platform readiness).
 *
 * Verifies packaging metadata, native Rust extension Windows-compatibility,
 * required brand assets, checklist presence, and prints exact Windows packaging
 * commands (`nsh package --target windows`).
 *
 * Usage:
 *   node scripts/verify-windows-release.mjs
 *   node scripts/verify-windows-release.mjs --json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..");

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REVERSE_DNS_ID_RE = /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+){1,}$/;

export function runWindowsReleasePreflight(repoRoot = DEFAULT_REPO_ROOT) {
  const checks = [];
  const add = (id, ok, detail, severity = "error") => {
    checks.push({ id, ok, detail, severity });
  };

  // 1. nsh.json manifest
  const nshJsonPath = path.join(repoRoot, "nsh.json");
  let nshJson = null;
  if (!fs.existsSync(nshJsonPath)) {
    add("nsh-json-exists", false, "Missing nsh.json at repository root");
  } else {
    try {
      nshJson = JSON.parse(fs.readFileSync(nshJsonPath, "utf8"));
      add("nsh-json-exists", true, `Found nsh.json (${nshJson.name ?? "?"})`);
    } catch (err) {
      add("nsh-json-exists", false, `Invalid JSON in nsh.json: ${err.message}`);
    }
  }

  if (nshJson) {
    add(
      "nsh-app-id",
      typeof nshJson.id === "string" && REVERSE_DNS_ID_RE.test(nshJson.id),
      `nsh.json id="${nshJson.id ?? ""}"`,
    );
    add(
      "nsh-version",
      typeof nshJson.version === "string" && SEMVER_RE.test(nshJson.version),
      `nsh.json version="${nshJson.version ?? ""}"`,
    );
    add(
      "nsh-build-number",
      typeof nshJson.build === "number" && Number.isInteger(nshJson.build) && nshJson.build >= 1,
      `nsh.json build=${String(nshJson.build ?? "missing")}`,
    );
    add(
      "nsh-updater-config",
      Boolean(nshJson.updater),
      nshJson.updater
        ? "nsh.json defines updater source (auto-update enabled)"
        : "nsh.json has no updater block yet (add before production signed release; dev/local packaging works without it)",
      "warning",
    );
  }

  // 2. Native Rust extension Windows portability (bundled rusqlite, no Unix-only blockers)
  const cargoPath = path.join(repoRoot, "ext/beatrice-native/Cargo.toml");
  if (!fs.existsSync(cargoPath)) {
    add("native-cargo", false, "Missing ext/beatrice-native/Cargo.toml");
  } else {
    const cargoText = fs.readFileSync(cargoPath, "utf8");
    const hasBundledSqlite = /rusqlite\s*=\s*\{[^}]*bundled/.test(cargoText);
    add(
      "native-rusqlite-bundled",
      hasBundledSqlite,
      hasBundledSqlite
        ? "ext/beatrice-native bundles SQLite (no external sqlite3.dll needed on Windows)"
        : "rusqlite must enable 'bundled' feature for standalone Windows packaging",
    );
  }

  // 3. Root App.tsx platform wiring
  const appTsxPath = path.join(repoRoot, "App.tsx");
  if (!fs.existsSync(appTsxPath)) {
    add("app-tsx-exists", false, "Missing App.tsx");
  } else {
    const appText = fs.readFileSync(appTsxPath, "utf8");
    add(
      "window-state-wired",
      appText.includes("attachMainWindowPersistence") && appText.includes("MIN_WINDOW_WIDTH"),
      "App.tsx wires main window placement persistence & 800x600 minSize",
    );
    add(
      "splash-wired",
      appText.includes("<SplashScreen"),
      "App.tsx mounts <SplashScreen />",
    );
    add(
      "close-guard-wired",
      appText.includes("closeOnPress={false}") && appText.includes("requestMainWindowClose"),
      "App.tsx enforces closeOnPress={false} with flush + in-flight close guard",
    );
    add(
      "tray-and-notifications-wired",
      appText.includes("attachSystemTray") &&
        appText.includes("attachNotificationPressListener") &&
        appText.includes("<WindowsCloseBehaviorDialog"),
      "App.tsx wires System Tray, OS Notification press routing, and WindowsCloseBehaviorDialog",
    );
  }

  // 4. Required M7 artifacts & checklist
  const requiredFiles = [
    ["docs/WINDOWS-VERIFY-CHECKLIST.md", "windows-checklist"],
    ["src/app/windowStateModel.ts", "window-state-model"],
    ["src/app/updaterModel.ts", "updater-model"],
    ["src/app/trayController.ts", "tray-controller"],
    ["src/app/notificationsController.ts", "notifications-controller"],
    ["src/components/layout/WindowsCloseBehaviorDialog.tsx", "windows-close-dialog"],
    ["src/components/splash/SplashScreen.tsx", "splash-component"],
    ["src/features/team/TeamOnboardingView.tsx", "onboarding-component"],
    ["src/features/settings/AppUpdaterCard.tsx", "updater-card"],
  ];
  for (const [rel, id] of requiredFiles) {
    const full = path.join(repoRoot, rel);
    add(id, fs.existsSync(full), fs.existsSync(full) ? `Present: ${rel}` : `Missing: ${rel}`);
  }

  // 5. Assets directory presence
  const assetsDir = path.join(repoRoot, "assets");
  const hasAssets = fs.existsSync(assetsDir) && fs.readdirSync(assetsDir).length > 0;
  add("assets-present", hasAssets, hasAssets ? "assets/ directory populated" : "assets/ directory missing or empty");

  const errors = checks.filter((c) => !c.ok && c.severity === "error");
  const warnings = checks.filter((c) => !c.ok && c.severity === "warning");

  return {
    ok: errors.length === 0,
    checks,
    errors,
    warnings,
    commands: {
      check: "nsh check",
      test: "nsh test",
      packageWindows: "nsh package --target windows",
      visualCapture: "bash scripts/capture-nsh-screenshots.sh",
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const report = runWindowsReleasePreflight(DEFAULT_REPO_ROOT);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("=== Beatrice NSH Windows Release Pre-Flight (M7) ===");
    for (const c of report.checks) {
      const tag = c.ok ? "[PASS]" : c.severity === "warning" ? "[WARN]" : "[FAIL]";
      console.log(`  ${tag} ${c.id}: ${c.detail}`);
    }
    console.log(`\nSummary: ${report.errors.length} error(s), ${report.warnings.length} warning(s)`);
    console.log("Windows build command: nsh package --target windows");
    console.log("Manual checklist:      docs/WINDOWS-VERIFY-CHECKLIST.md");
  }
  process.exit(report.ok ? 0 : 1);
}
