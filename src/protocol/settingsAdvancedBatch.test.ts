import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import { handleGlobalEscape } from "../app/shortcuts";
import { createDefaultAwbSshBrowseAdapter } from "../features/settings/AwbSshBrowseDialog";
import {
  alreadyAdded,
  awbSshBrowseBusy,
  awbSshBrowseDialogState,
  closeAwbSshBrowseDialog,
  filterBrowsableEntries,
  isHiddenName,
  normalizeProjectDir,
  openAwbSshBrowseDialog,
  parentOf,
  parseAwbSshBrowseHosts,
  parseSshListResult,
  resolveInitialBrowseHostId,
} from "../features/settings/awbSshBrowseModel";
import {
  COMPACTION_DEFAULT_PCT,
  COMPACTION_MAX_PCT,
  COMPACTION_MIN_PCT,
  clampCompactionPct,
  compactionCustomized,
  compactionPct,
  flushCompactionPctPersist,
  hydrateQuotaRetryFromServer,
  loadSettingsAdvancedBatchPrefs,
  promptRecommendationEnabled,
  quotaRetryWireKey,
  resetCompactionPctPref,
  resetSettingsAdvancedBatchPrefs,
  resetSilentEncryptedRetryPref,
  saveQuotaRetryPrefAction,
  setCompactionPctPref,
  setPromptRecommendationPref,
  setSilentEncryptedRetryPref,
  silentEncryptedRetryCustomized,
  silentEncryptedRetryEnabled,
  soloQuotaAutoResume,
  teamQuotaAutoRetry,
} from "../features/settings/settingsAdvancedBatchModel";
import { connectionMode, credentials, hasOpenModal } from "../state/app/coreSignals";
import { scopedStorageKey, setActivePersistenceOwner } from "../state/persistence";
import { searchSettingsSections } from "../state/settingsWaveDStore";
import type { AwbSessionCredentials } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.example.test",
  userId: "u-m5b3",
  username: "operator",
  displayName: "Operator",
  nodeId: "node-1",
  nodeUrl: "https://node.example.test",
  nodeAccessToken: "tok-test",
  nodeExpiresAt: Date.now() + 3600_000,
};

test("M5 Batch 3 pure models: compaction clamp & awbSshBrowse helpers", () => {
  expect(COMPACTION_MIN_PCT).toBe(50);
  expect(COMPACTION_MAX_PCT).toBe(95);
  expect(COMPACTION_DEFAULT_PCT).toBe(75);
  expect(clampCompactionPct(30)).toBe(50);
  expect(clampCompactionPct(100)).toBe(95);
  expect(clampCompactionPct(81.6)).toBe(82);
  expect(clampCompactionPct(Number.NaN)).toBe(75);
  expect(clampCompactionPct("75")).toBe(75);

  expect(quotaRetryWireKey("solo")).toBe("solo_quota_auto_resume");
  expect(quotaRetryWireKey("team")).toBe("team_quota_auto_retry");

  expect(isHiddenName(".git")).toBe(true);
  expect(isHiddenName(".")).toBe(false);
  expect(isHiddenName("..")).toBe(false);
  expect(isHiddenName("src")).toBe(false);

  expect(normalizeProjectDir(" /home/dev/app/// ")).toBe("/home/dev/app");
  expect(normalizeProjectDir("/")).toBe("/");
  expect(normalizeProjectDir("   ")).toBe("");

  expect(alreadyAdded(["/home/dev/app/"], "/home/dev/app")).toBe(true);
  expect(alreadyAdded(["/home/dev/app"], "/home/dev/other")).toBe(false);

  expect(parentOf("/home/dev/app")).toBe("/home/dev");
  expect(parentOf("/home")).toBe("/");
  expect(parentOf("/")).toBeNull();

  const rawEntries = [
    { name: ".", type: "dir" },
    { name: "..", type: "dir" },
    { name: "app", type: "dir" },
    { name: "current", type: "link" },
    { name: "alias", type: "symlink" },
    { name: ".cache", type: "dir" },
    { name: "README.md", type: "file" },
  ];
  expect(filterBrowsableEntries(rawEntries, "/home/dev", false)).toEqual([
    { name: "app", kind: "dir", childPath: "/home/dev/app" },
    { name: "current", kind: "symlink", childPath: "/home/dev/current" },
    { name: "alias", kind: "symlink", childPath: "/home/dev/alias" },
  ]);
  expect(filterBrowsableEntries(rawEntries, "/home/dev", true).map((e) => e.name)).toEqual([
    "app",
    "current",
    "alias",
    ".cache",
  ]);

  expect(parseSshListResult({ path: "/srv", entries: [{ name: "a", type: "dir" }] }, "~")).toEqual({
    path: "/srv",
    entries: [{ name: "a", type: "dir" }],
  });
  expect(parseSshListResult(null, "~")).toEqual({ path: "~", entries: [] });

  const parsedHosts = parseAwbSshBrowseHosts({
    hosts: [
      { id: "h1", host: "10.0.0.1", port: 2222, user: "ops", projects: [{ dir: "/srv/a" }, { dir: "" }] },
      { id: "", host: "invalid" },
    ],
  });
  expect(parsedHosts).toEqual([
    { id: "h1", host: "10.0.0.1", port: 2222, user: "ops", projects: [{ dir: "/srv/a" }] },
  ]);

  expect(resolveInitialBrowseHostId(parsedHosts[0], undefined)).toBe("h1");
  expect(resolveInitialBrowseHostId(null, [parsedHosts[0]])).toBe("h1");
  expect(
    resolveInitialBrowseHostId(null, [
      parsedHosts[0],
      { id: "h2", host: "10.0.0.2", port: 22, user: "dev", projects: [] },
    ]),
  ).toBe("");
});

test("M5 Batch 3 persistence & Rule-20 account isolation: Compaction, PromptRecommendation, SilentEncryptedRetry", async () => {
  const ownerA = "cp.test|acct-m5b3-a";
  const ownerB = "cp.test|acct-m5b3-b";
  const compKeyA = scopedStorageKey("pref.compaction.claudeAutoCompactPct", ownerA)!;
  const promptKeyA = scopedStorageKey("pref.tips.promptRecommendation", ownerA)!;
  const silentKeyA = scopedStorageKey("pref.tips.silentEncryptedRetry", ownerA)!;

  await Storage.removeItem(compKeyA);
  await Storage.removeItem(promptKeyA);
  await Storage.removeItem(silentKeyA);

  setActivePersistenceOwner(ownerA);
  resetSettingsAdvancedBatchPrefs();

  // Set custom values under Account A
  setCompactionPctPref(88, ownerA, 15);
  expect(compactionPct()).toBe(88);
  expect(compactionCustomized()).toBe(true);
  await flushCompactionPctPersist();
  expect(await Storage.getItem(compKeyA)).toBe("88");

  await setPromptRecommendationPref(false, ownerA);
  expect(promptRecommendationEnabled()).toBe(false);
  expect(await Storage.getItem(promptKeyA)).toBe("false");

  await setSilentEncryptedRetryPref(false, ownerA);
  expect(silentEncryptedRetryEnabled()).toBe(false);
  expect(silentEncryptedRetryCustomized()).toBe(true);
  expect(await Storage.getItem(silentKeyA)).toBe("false");

  // Account B stays isolated at defaults
  resetSettingsAdvancedBatchPrefs();
  setActivePersistenceOwner(ownerB);
  await loadSettingsAdvancedBatchPrefs(ownerB);
  expect(compactionPct()).toBe(75);
  expect(compactionCustomized()).toBe(false);
  expect(promptRecommendationEnabled()).toBe(true);
  expect(silentEncryptedRetryEnabled()).toBe(true);
  expect(silentEncryptedRetryCustomized()).toBe(false);

  // Cold-restart reload under Account A restores all overrides
  resetSettingsAdvancedBatchPrefs();
  setActivePersistenceOwner(ownerA);
  await loadSettingsAdvancedBatchPrefs(ownerA);
  expect(compactionPct()).toBe(88);
  expect(compactionCustomized()).toBe(true);
  expect(promptRecommendationEnabled()).toBe(false);
  expect(silentEncryptedRetryEnabled()).toBe(false);
  expect(silentEncryptedRetryCustomized()).toBe(true);

  // Serialized queue ordering: immediate set(90) followed by reset() must finish at default (null in Storage)
  setCompactionPctPref(90, ownerA, 0);
  await resetCompactionPctPref(ownerA);
  await flushCompactionPctPersist();
  expect(compactionPct()).toBe(75);
  expect(compactionCustomized()).toBe(false);
  expect(await Storage.getItem(compKeyA)).toBeNull();

  // Rule-20 reset removes override keys
  await resetSilentEncryptedRetryPref(ownerA);
  expect(silentEncryptedRetryEnabled()).toBe(true);
  expect(silentEncryptedRetryCustomized()).toBe(false);
  expect(await Storage.getItem(silentKeyA)).toBeNull();

  await Storage.removeItem(promptKeyA);
  setActivePersistenceOwner(null);
  resetSettingsAdvancedBatchPrefs();
});

test("M5 Batch 3 wire contracts: GET/PATCH /team/v1/me QuotaRetry, epoch/account race guards & AwbSshBrowse RPC", async () => {
  const owner = "cp.test|acct-m5b3-wire";
  const ownerB = "cp.test|acct-m5b3-wire-b";
  const soloKeyA = scopedStorageKey("pref.quotaRetry.soloAutoResume", owner)!;
  const soloKeyB = scopedStorageKey("pref.quotaRetry.soloAutoResume", ownerB)!;
  await Storage.removeItem(soloKeyA);
  await Storage.removeItem(soloKeyB);
  setActivePersistenceOwner(owner);
  resetSettingsAdvancedBatchPrefs();

  const requests: Array<{ url: string; method: string; body: unknown }> = [];
  let failNextPatch = false;
  let holdGetResolve: (() => void) | null = null;
  let holdPatchResolve: (() => void) | null = null;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | { url: string }, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, body });
    if (url.endsWith("/team/v1/me") && method === "GET") {
      if (holdGetResolve) {
        await new Promise<void>((resolve) => {
          holdGetResolve = resolve;
        });
      }
      return new Response(
        JSON.stringify({
          id: "u-m5b3",
          username: "operator",
          solo_quota_auto_resume: false,
          team_quota_auto_retry: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/me") && method === "PATCH") {
      if (holdPatchResolve) {
        await new Promise<void>((resolve) => {
          holdPatchResolve = resolve;
        });
      }
      if (failNextPatch) {
        return new Response(JSON.stringify({ detail: "upstream boom" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id: "u-m5b3", ...(body as Record<string, unknown>) }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/rpc") && method === "POST") {
      const rpc = body as { method?: string; params?: Record<string, unknown> };
      if (rpc.method === "ssh_fs_list") {
        return new Response(
          JSON.stringify({
            result: {
              path: "/home/deploy",
              entries: [
                { name: "app", type: "dir" },
                { name: "latest", type: "link" },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (rpc.method === "ssh_fs_stat") {
        return new Response(
          JSON.stringify({ result: { type: "dir", path: "/home/deploy/app" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (rpc.method === "ssh_project_add") {
        return new Response(JSON.stringify({ result: { ok: true } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  const prevMode = connectionMode();
  const prevCreds = credentials();
  try {
    // 1) GET /team/v1/me hydrates both Solo & Team quota flags
    await hydrateQuotaRetryFromServer({ mode: "real", creds: MOCK_CREDS, explicitOwner: owner });
    expect(soloQuotaAutoResume()).toBe(false);
    expect(teamQuotaAutoRetry()).toBe(true);
    expect(requests[0]).toEqual({
      url: "https://cp.example.test/team/v1/me",
      method: "GET",
      body: undefined,
    });

    // 2) PATCH /team/v1/me exact payload for mode="solo"
    await saveQuotaRetryPrefAction({
      mode: "real",
      creds: MOCK_CREDS,
      quotaMode: "solo",
      enabled: true,
      explicitOwner: owner,
    });
    expect(soloQuotaAutoResume()).toBe(true);
    expect(requests[1]).toEqual({
      url: "https://cp.example.test/team/v1/me",
      method: "PATCH",
      body: { solo_quota_auto_resume: true },
    });

    // 3) PATCH /team/v1/me exact payload for mode="team"
    await saveQuotaRetryPrefAction({
      mode: "real",
      creds: MOCK_CREDS,
      quotaMode: "team",
      enabled: false,
      explicitOwner: owner,
    });
    expect(teamQuotaAutoRetry()).toBe(false);
    expect(requests[2]).toEqual({
      url: "https://cp.example.test/team/v1/me",
      method: "PATCH",
      body: { team_quota_auto_retry: false },
    });

    // 4) Failed PATCH rejects and preserves previous confirmed value
    failNextPatch = true;
    let threw = false;
    try {
      await saveQuotaRetryPrefAction({
        mode: "real",
        creds: MOCK_CREDS,
        quotaMode: "solo",
        enabled: false,
        explicitOwner: owner,
      });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
    expect(soloQuotaAutoResume()).toBe(true);
    failNextPatch = false;

    // 5) Slow GET /team/v1/me (returns solo=false) MUST NOT clobber newer PATCH (solo=true)
    holdGetResolve = () => undefined;
    const slowHydrate = hydrateQuotaRetryFromServer({ mode: "real", creds: MOCK_CREDS, explicitOwner: owner });
    await saveQuotaRetryPrefAction({
      mode: "real",
      creds: MOCK_CREDS,
      quotaMode: "solo",
      enabled: true,
      explicitOwner: owner,
    });
    const releaseGet = holdGetResolve as (() => void) | null;
    holdGetResolve = null;
    releaseGet?.();
    await slowHydrate;
    expect(soloQuotaAutoResume()).toBe(true);
    expect(await Storage.getItem(soloKeyA)).toBe("true");

    // 6) Account switch mid-PATCH MUST NOT write into Account B's Storage or clobber Account B's state
    holdPatchResolve = () => undefined;
    const inFlightPatch = saveQuotaRetryPrefAction({
      mode: "real",
      creds: MOCK_CREDS,
      quotaMode: "solo",
      enabled: false,
    });
    setActivePersistenceOwner(ownerB);
    resetSettingsAdvancedBatchPrefs();
    const releasePatch = holdPatchResolve as (() => void) | null;
    holdPatchResolve = null;
    releasePatch?.();
    await inFlightPatch;
    expect(soloQuotaAutoResume()).toBe(true);
    expect(await Storage.getItem(soloKeyB)).toBeNull();

    // 7) Real-mode AwbSshBrowseAdapter exact JSON-RPC wire payloads (`ssh_fs_list`, `ssh_fs_stat`, `ssh_project_add`)
    connectionMode.set("real");
    credentials.set(MOCK_CREDS);
    const rpcStartIdx = requests.length;
    const realAdapter = createDefaultAwbSshBrowseAdapter();
    const listed = await realAdapter.listDir("prod-web-1", "~");
    expect(listed.path).toBe("/home/deploy");
    expect(listed.entries.map((e) => e.name)).toEqual(["app", "latest"]);
    const statted = await realAdapter.statPath("prod-web-1", "/home/deploy/app");
    expect(statted).toEqual({ type: "dir", path: "/home/deploy/app" });
    await realAdapter.addProject("prod-web-1", "/home/deploy/app");

    expect(requests.slice(rpcStartIdx)).toEqual([
      {
        url: "https://node.example.test/rpc",
        method: "POST",
        body: { method: "ssh_fs_list", params: { host: "prod-web-1", path: "~" } },
      },
      {
        url: "https://node.example.test/rpc",
        method: "POST",
        body: { method: "ssh_fs_stat", params: { host: "prod-web-1", path: "/home/deploy/app" } },
      },
      {
        url: "https://node.example.test/rpc",
        method: "POST",
        body: { method: "ssh_project_add", params: { host: "prod-web-1", dir: "/home/deploy/app" } },
      },
    ]);
  } finally {
    connectionMode.set(prevMode);
    credentials.set(prevCreds);
    globalThis.fetch = origFetch;
  }

  // 8) AwbSshBrowseDialog participates in hasOpenModal & Escape busy guard
  closeAwbSshBrowseDialog(true);
  expect(awbSshBrowseDialogState().open).toBe(false);
  openAwbSshBrowseDialog({
    host: { id: "h1", host: "10.0.0.1", port: 22, user: "deploy", projects: [] },
  });
  expect(hasOpenModal()).toBe(true);
  awbSshBrowseBusy.set(true);
  expect(handleGlobalEscape()).toBe("awb-ssh-browse-busy");
  expect(awbSshBrowseDialogState().open).toBe(true);
  awbSshBrowseBusy.set(false);
  expect(handleGlobalEscape()).toBe("awb-ssh-browse");
  expect(awbSshBrowseDialogState().open).toBe(false);

  // 9) Settings deep search indexes M5 Batch 3 sections
  expect(searchSettingsSections("上下文压缩").some((e) => e.id === "compaction")).toBe(true);
  expect(searchSettingsSections("自动继续").some((e) => e.id === "quota-retry")).toBe(true);
  expect(searchSettingsSections("小技巧").some((e) => e.id === "tips")).toBe(true);

  await Storage.removeItem(soloKeyA);
  await Storage.removeItem(soloKeyB);
  setActivePersistenceOwner(null);
  resetSettingsAdvancedBatchPrefs();
});

test("M5 Batch 3 UI harness: Compaction (+ unmount flush), QuotaRetry error toast, TipsSection, and AwbSshBrowseDialog", async () => {
  const unmountKey = scopedStorageKey("pref.compaction.claudeAutoCompactPct", "cp.test|harness-unmount")!;
  await Storage.removeItem(unmountKey);

  const app = await open("./fixtures/settingsAdvancedBatchHarness.tsx", {
    width: 960,
    height: 920,
    platform: "macos",
  });
  await app.waitFor("id:m5-batch3-harness");

  // 1) CompactionSection: shows 75% default + Claude Code badge; set 85% -> customized badge -> reset back to 75%
  expect(app.texts().join("\n")).toContain("75%");
  expect(app.texts().join("\n")).toContain("仅 Claude Code");
  expect(app.shows("id:settings-compaction-customized-badge")).toBe(false);
  await app.press("id:harness-set-compaction-85");
  await app.waitFor("id:settings-compaction-customized-badge");
  expect(app.texts().join("\n")).toContain("85%");
  await app.press("id:settings-compaction-reset-btn");
  await app.waitUntil(() => !app.shows("id:settings-compaction-customized-badge"), { timeout: 2000 });
  expect(app.texts().join("\n")).toContain("75%");

  // 1b) CompactionSection unmount flush: 5s debounced write is NOT in Storage yet, then flushes immediately on unmount via cleanup()
  await app.press("id:harness-set-compaction-debounced");
  await app.waitUntil(() => app.texts().join("\n").includes("debounced-ready"), { timeout: 2000 });
  await app.press("id:harness-check-raw-storage");
  await app.waitUntil(() => app.texts().join("\n").includes("raw:null"), { timeout: 2000 });
  await app.press("id:harness-toggle-compaction-mount");
  await app.waitUntil(() => !app.shows("id:settings-compaction-section"), { timeout: 2000 });
  await app.press("id:harness-check-raw-storage");
  await app.waitUntil(() => app.texts().join("\n").includes("raw:89"), { timeout: 2000 });
  await Storage.removeItem(unmountKey);

  // 2) QuotaRetrySection: error toast when save rejects
  await app.press("id:harness-toggle-quota-fail");
  await app.press("id:settings-quota-retry-solo-switch");
  await app.waitUntil(() => app.texts().join("\n").includes("Quota API 500"), { timeout: 2000 });

  // 3) TipsSection: SilentEncryptedRetry toggle -> customized badge + toast -> reset; NO ChatEmbeddingCell
  expect(app.texts().join("\n")).not.toContain("语义索引");
  await app.press("id:settings-silent-retry-switch");
  await app.waitFor("id:settings-silent-retry-customized-badge");
  await app.waitUntil(() => app.texts().join("\n").includes("已关闭静默加密内容重试"), { timeout: 2000 });
  await app.press("id:settings-silent-retry-reset-btn");
  await app.waitUntil(() => !app.shows("id:settings-silent-retry-customized-badge"), { timeout: 2000 });

  // 4) AwbSshBrowseDialog single-host auto-list, hidden toggle, alreadyAdded error, and add project
  await app.press("id:harness-open-browse-single");
  await app.waitFor("id:awb-ssh-browse-dialog");
  await app.waitFor("id:awb-ssh-browse-entry-epm-platform");
  expect(app.shows("id:awb-ssh-browse-entry-_secret-dir")).toBe(false);
  await app.press("id:awb-ssh-browse-toggle-hidden");
  await app.waitFor("id:awb-ssh-browse-entry-_secret-dir");

  // Already added path rejected with inline error
  await app.press("id:awb-ssh-browse-entry-already-added");
  await app.waitUntil(() => app.value("id:awb-ssh-browse-path-input") === "/home/deploy/already-added", { timeout: 2000 });
  await app.press("id:awb-ssh-browse-confirm-btn");
  await app.waitFor("id:awb-ssh-browse-error");
  expect(app.texts().join("\n")).toContain("已经添加为项目");

  // Navigate to parent -> enter epm-platform -> add as project
  await app.press("id:awb-ssh-browse-parent");
  await app.waitFor("id:awb-ssh-browse-entry-epm-platform");
  await app.press("id:awb-ssh-browse-entry-epm-platform");
  await app.waitUntil(() => app.value("id:awb-ssh-browse-path-input") === "/home/deploy/epm-platform", { timeout: 2000 });
  await app.press("id:awb-ssh-browse-confirm-btn");
  await app.waitUntil(() => !app.shows("id:awb-ssh-browse-dialog"), { timeout: 2000 });
  expect(app.texts().join("\n")).toContain("prod-web-1:/home/deploy/epm-platform");

  // 5) Multi-host mode starts at pickHostFirst, then selecting host auto-lists
  await app.press("id:harness-open-browse-multi");
  await app.waitFor("id:awb-ssh-browse-pick-host-first");
  await app.press("id:awb-ssh-browse-host-trigger");
  await app.waitFor("id:awb-ssh-browse-host-opt-gpu-box-2");
  await app.press("id:awb-ssh-browse-host-opt-gpu-box-2");
  await app.waitFor("id:awb-ssh-browse-entry-epm-platform");
  await app.press("id:awb-ssh-browse-cancel-btn");
  await app.waitUntil(() => !app.shows("id:awb-ssh-browse-dialog"), { timeout: 2000 });
});
