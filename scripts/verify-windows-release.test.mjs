import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_REPO_ROOT, runWindowsReleasePreflight } from "./verify-windows-release.mjs";

test("verify-windows-release passes on current beatrice-client-nsh workspace", () => {
  const report = runWindowsReleasePreflight(DEFAULT_REPO_ROOT);
  assert.equal(report.ok, true, `Unexpected preflight errors: ${JSON.stringify(report.errors)}`);
  assert.equal(report.errors.length, 0);
  assert.equal(report.commands.packageWindows, "nsh package --target windows");
  assert.ok(report.checks.some((c) => c.id === "native-rusqlite-bundled" && c.ok));
  assert.ok(report.checks.some((c) => c.id === "window-state-wired" && c.ok));
  assert.ok(report.checks.some((c) => c.id === "splash-wired" && c.ok));
});

test("verify-windows-release flags missing nsh.json or invalid semver", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nsh-win-preflight-"));
  try {
    fs.writeFileSync(path.join(tmp, "nsh.json"), JSON.stringify({ id: "bad", version: "not-semver", build: 0 }));
    const report = runWindowsReleasePreflight(tmp);
    assert.equal(report.ok, false);
    const ids = new Set(report.errors.map((e) => e.id));
    assert.ok(ids.has("nsh-app-id"));
    assert.ok(ids.has("nsh-version"));
    assert.ok(ids.has("nsh-build-number"));
    assert.ok(ids.has("native-cargo"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
