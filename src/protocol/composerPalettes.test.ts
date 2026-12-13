import { expect, test } from "nsh/test";
import {
  appendReferenceDirsToSystemPrompt,
  buildAtMentionView,
  buildFolderPickerOptions,
  buildSlashCommandCatalog,
  classifyExtraDirRelation,
  deriveSshExistingProjects,
  disambiguatePosixNames,
  extraDirBasename,
  filterAndGroupSlashCommands,
  filterFolderPickerOptions,
  isAncestorOrSameDir,
  isAwbWorkspaceDeletable,
  isSshMissingPathError,
  MAX_EXTRA_DIRS,
  nextEnabledMentionIndex,
  nextSlashCommandIndex,
  posixJoin,
  posixParent,
  PROJECT_LIST_MAX_HEIGHT,
  PROJECT_SEARCH_MIN_COUNT,
  SLASH_PALETTE_MAX_HEIGHT,
  SLASH_PALETTE_WIDTH,
  SLASH_TOOLTIP_WIDTH,
} from "../components/new-chat/composerPalettesModel";
import { handleGlobalEscape } from "../app/shortcuts";
import {
  acceptOpenComposerPalette,
  stepOpenComposerPalette,
} from "../features/solo/ComposerPalettes";
import { appMode, composerDraft, hasOpenModal, settingsOpen } from "../state/appStore";
import {
  addReferenceDirForWorkspace,
  addRemoteProjectBusy,
  addRemoteProjectModalOpen,
  composerExtraDirsOpen,
  composerMentionOpen,
  composerPaletteFocusIndex,
  composerSlashOpen,
  loadPersonalPrefsFromStorage,
  referenceDirsByWorkspace,
  removeReferenceDirForWorkspace,
  resetM3AccountState,
  soloView,
} from "../state/m3Store";
import { setActivePersistenceOwner } from "../state/persistence";
import {
  browseSshRemoteDir,
  mkdirSshRemotePath,
  statSshRemotePath,
} from "../transport/nodeM3Client";
import type { AwbSessionCredentials, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("composerPalettesModel: FolderPickerPopover options, AWB delete gate, search threshold, and filtering", () => {
  expect(PROJECT_SEARCH_MIN_COUNT).toBe(5);
  expect(PROJECT_LIST_MAX_HEIGHT).toBe(252);

  expect(isAwbWorkspaceDeletable("awb://default")).toBe(false);
  expect(isAwbWorkspaceDeletable("awb://")).toBe(false);
  expect(isAwbWorkspaceDeletable("ssh://dev-227/srv/app")).toBe(false);
  expect(isAwbWorkspaceDeletable("awb://beatrice-client-nsh")).toBe(true);

  const now = Date.now();
  const workspaces: SoloWorkspaceItem[] = [
    { id: "ws-def", name: "default", rootUri: "awb://default", kind: "awb", updatedAt: now },
    { id: "ws-a", name: "beatrice-client-nsh", rootUri: "awb://beatrice-client-nsh", kind: "awb", updatedAt: now },
    { id: "ws-ssh", name: "ssh://dev-227/srv/beatrice", rootUri: "ssh://dev-227/srv/beatrice", kind: "ssh", updatedAt: now },
  ];
  const opts = buildFolderPickerOptions(workspaces);
  expect(opts.length).toBe(2);
  expect(opts[0].awbWorkspace).toBe(true);
  expect(opts[0].sshProject).toBe(false);
  expect(opts[1].awbWorkspace).toBe(false);
  expect(opts[1].sshProject).toBe(true);
  expect(opts[1].name).toBe("beatrice");
  expect(opts[1].description).toBe("dev-227:/srv/beatrice");

  expect(filterFolderPickerOptions(opts, "dev-227").length).toBe(1);
  expect(filterFolderPickerOptions(opts, "NSH").length).toBe(1);
  expect(filterFolderPickerOptions(opts, "   ").length).toBe(2);
});

test("composerPalettesModel: AddRemoteProjectDialog POSIX helpers, disambiguation, and missing-error classifier", () => {
  expect(posixJoin("/", "home")).toBe("/home");
  expect(posixJoin("/home/dev/", "projects")).toBe("/home/dev/projects");
  expect(posixParent("/home/dev/projects")).toBe("/home/dev");
  expect(posixParent("/home")).toBe("/");
  expect(posixParent("/")).toBeNull();
  expect(posixParent("~")).toBeNull();

  expect(disambiguatePosixNames(["/srv/a/app", "/srv/b/app", "/srv/unique"])).toEqual([
    { path: "/srv/a/app", name: "a/app" },
    { path: "/srv/b/app", name: "b/app" },
    { path: "/srv/unique", name: "unique" },
  ]);

  const now = Date.now();
  const workspaces: SoloWorkspaceItem[] = [
    { id: "w1", name: "ssh://dev-1/srv/api", rootUri: "ssh://dev-1/srv/api", kind: "ssh", updatedAt: now },
    { id: "w2", name: "ssh://dev-1/home/dev/api", rootUri: "ssh://dev-1/home/dev/api", kind: "ssh", updatedAt: now },
    { id: "w3", name: "ssh://other/srv/x", rootUri: "ssh://other/srv/x", kind: "ssh", updatedAt: now },
  ];
  const sessions: SoloSessionItem[] = [
    {
      id: "s1",
      workspaceId: "w2",
      title: "S1",
      engine: "codex",
      model: "gpt-5.4",
      permissionMode: "default",
      updatedAt: now,
    },
  ];
  const existing = deriveSshExistingProjects(workspaces, sessions, "dev-1");
  expect(existing).toEqual([
    { path: "/home/dev/api", name: "dev/api" },
    { path: "/srv/api", name: "srv/api" },
  ]);

  expect(isSshMissingPathError(new Error("ENOENT: no such file or directory"))).toBe(true);
  expect(isSshMissingPathError(new Error("Permission denied"))).toBe(false);
});

test("composerPalettesModel: ExtraDirs URI relations, systemPrompt injection, AtMentionPanel 1-to-1 order, and SlashCommandPalette 4-group ordering (zero Pi)", () => {
  expect(MAX_EXTRA_DIRS).toBe(10);
  expect(extraDirBasename("/srv/docs/specs/")).toBe("specs");

  // URI-aware extraDir relation classifier (ssh:// & awb://)
  expect(classifyExtraDirRelation("/srv", "ssh://dev-227/srv/beatrice/app")).toBe("strict-ancestor");
  expect(classifyExtraDirRelation("/srv/beatrice", "ssh://dev-227/srv/beatrice")).toBe("same-or-descendant");
  expect(classifyExtraDirRelation("/srv/beatrice/sub", "ssh://dev-227/srv/beatrice")).toBe("same-or-descendant");
  expect(classifyExtraDirRelation("/srv/other", "ssh://dev-227/srv/beatrice")).toBe("disjoint");
  expect(classifyExtraDirRelation("/app", "awb://app/sub")).toBe("strict-ancestor");
  expect(isAncestorOrSameDir("/srv", "/srv/beatrice/app")).toBe(true);
  expect(isAncestorOrSameDir("/srv/beatrice", "/srv/beatrice")).toBe(true);
  expect(isAncestorOrSameDir("/srv/other", "/srv/beatrice")).toBe(false);

  // Reference dirs injected into Real-turn system prompt
  expect(appendReferenceDirsToSystemPrompt("Be concise.", [])).toBe("Be concise.");
  const mergedPrompt = appendReferenceDirsToSystemPrompt("Be concise.", ["/srv/docs", "/srv/shared"]);
  expect(mergedPrompt.includes("Be concise.")).toBe(true);
  expect(mergedPrompt.includes("/srv/docs")).toBe(true);
  expect(mergedPrompt.includes("/srv/shared")).toBe(true);

  const files = [
    { name: "App.tsx", path: "src/App.tsx", type: "file" as const, size: 1200 },
    { name: "components", path: "src/components", type: "dir" as const, size: 0 },
  ];
  const plugins = [
    { name: "code-review", enabled: true },
    { name: "disabled-tool", enabled: false },
  ];
  const sessions: SoloSessionItem[] = [
    {
      id: "s-cur",
      workspaceId: "w1",
      title: "Current Session",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 1000,
    },
    {
      id: "s-prev",
      workspaceId: "w1",
      title: "Auth Refactor",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 900,
    },
  ];

  // Standalone empty-root flatNavigable matches rendered order 1-to-1 (addEntries -> pluginEntries)
  const standaloneEmpty = buildAtMentionView({
    query: "",
    embedded: false,
    files,
    plugins,
    sessions,
    activeSessionId: "s-cur",
    referenceDirsCount: 0,
  });
  expect(standaloneEmpty.flatNavigable.map((e) => e.id)).toEqual([
    "add-files",
    "file:src/App.tsx",
    "file:src/components",
    "plugin:code-review",
    "plugin:disabled-tool",
  ]);
  expect(standaloneEmpty.flatNavigable.map((e) => e.id)).toEqual(
    [...standaloneEmpty.addEntries, ...standaloneEmpty.pluginEntries].map((e) => e.id),
  );

  // Embedded empty-root includes add-files, plugins (with disabled reason), and add-ref-dir (atLimit disables it)
  const embeddedFull = buildAtMentionView({
    query: "",
    embedded: true,
    files,
    plugins,
    sessions,
    activeSessionId: "s-cur",
    referenceDirsCount: MAX_EXTRA_DIRS,
    disabledPluginsLabel: "Disabled",
    atLimitLabel: `Limit reached (${MAX_EXTRA_DIRS})`,
  });
  expect(embeddedFull.isEmptyRootQuery).toBe(true);
  expect(embeddedFull.addDirEntry?.kind === "action" && embeddedFull.addDirEntry.disabled).toBe(true);
  // Circular nav skips disabled plugin & disabled add-ref-dir
  expect(nextEnabledMentionIndex(embeddedFull.flatNavigable, 0, 1)).toBe(1);
  expect(nextEnabledMentionIndex(embeddedFull.flatNavigable, 1, 1)).toBe(0);

  // Query filters files, non-active sessions, and plugins
  const searched = buildAtMentionView({
    query: "auth",
    embedded: false,
    files,
    plugins,
    sessions,
    activeSessionId: "s-cur",
    referenceDirsCount: 0,
  });
  expect(searched.searchEntries.length).toBe(1);
  expect(searched.searchEntries[0].kind).toBe("session");

  // SlashCommandPalette constants & strict 4-group order: skills -> plugins -> app -> agent
  expect(SLASH_PALETTE_WIDTH).toBe(320);
  expect(SLASH_PALETTE_MAX_HEIGHT).toBe(400);
  expect(SLASH_TOOLTIP_WIDTH).toBe(280);

  const catalog = buildSlashCommandCatalog({
    engine: "claude-code",
    skills: [{ name: "my-skill", scope: "user", description: "Custom skill", enabled: true }],
    plugins,
    descriptions: { help: "Help desc", compact: "Compact desc" },
    personalSkillFallback: "Personal skill",
  });
  const grouped = filterAndGroupSlashCommands(catalog, "");
  expect(grouped.groups.map((g) => g.id)).toEqual(["skills", "plugins", "app", "agent"]);
  // Strictly zero Pi commands or mentions
  expect(grouped.flat.some((c) => /\bpi\b/i.test(c.name) || /\bpi\b/i.test(c.description))).toBe(false);
  expect(nextSlashCommandIndex(0, -1, grouped.flat.length)).toBe(grouped.flat.length - 1);
  expect(nextSlashCommandIndex(grouped.flat.length - 1, 1, grouped.flat.length)).toBe(0);
});

test("SSH remote browse wire contracts: browseSshRemoteDir (type: link), statSshRemotePath, and mkdirSshRemotePath", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
  const creds: AwbSessionCredentials = {
    controlPlaneUrl: "https://cp.test",
    userId: "u-1",
    username: "tester",
    displayName: "Tester",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-test",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, method: init?.method ?? "GET", body });
      const rpcMethod = body.method;
      const rpcParams = (body.params ?? {}) as Record<string, unknown>;
      if (rpcMethod === "ssh_fs_list") {
        return new Response(
          JSON.stringify({
            id: body.id,
            result: {
              path: "/home/deploy",
              entries: [
                { name: "README.md", type: "file" },
                { name: "z-repo", type: "dir" },
                // Execution Node wire value for symlinks is "link" (upstream ssh-client.ts).
                { name: "a-link", type: "link" },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (rpcMethod === "ssh_fs_stat") {
        if (rpcParams.path === "/home/deploy/missing") {
          return new Response(
            JSON.stringify({ error: "ENOENT: no such file", code: "ENOENT" }),
            { status: 404, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ result: { type: "dir", path: rpcParams.path } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (rpcMethod === "ssh_fs_mkdir") {
        return new Response(
          JSON.stringify({ id: body.id, result: { path: rpcParams.path } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ id: body.id, result: {} }), { status: 200 });
    }) as typeof fetch;

    const listed = await browseSshRemoteDir(creds, "lab-02", "~");
    expect(listed.resolvedPath).toBe("/home/deploy");
    // Only directories & symlinks returned, sorted alphabetically (files excluded)
    expect(listed.entries).toEqual([
      { name: "a-link", kind: "symlink", childPath: "/home/deploy/a-link" },
      { name: "z-repo", kind: "dir", childPath: "/home/deploy/z-repo" },
    ]);

    const statExisting = await statSshRemotePath(creds, "lab-02", "/home/deploy/z-repo");
    expect(statExisting).toEqual({ kind: "dir", resolvedPath: "/home/deploy/z-repo" });

    const statMissing = await statSshRemotePath(creds, "lab-02", "/home/deploy/missing");
    expect(statMissing).toEqual({ kind: "missing", resolvedPath: "/home/deploy/missing" });

    const created = await mkdirSshRemotePath(creds, "lab-02", "/home/deploy/missing");
    expect(created).toEqual({ resolvedPath: "/home/deploy/missing" });

    // Verify exact outgoing wire payloads
    expect(calls.map((c) => c.body.method)).toEqual([
      "ssh_fs_list",
      "ssh_fs_stat",
      "ssh_fs_stat",
      "ssh_fs_mkdir",
    ]);
    expect(calls[0].body.params).toEqual({ host: "lab-02", path: "~" });
    expect(calls[1].body.params).toEqual({ host: "lab-02", path: "/home/deploy/z-repo" });
    expect(calls[3].body.params).toEqual({ host: "lab-02", path: "/home/deploy/missing" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("referenceDirs account-isolated persistence, keyboard palette step/accept, busy Escape lock, and Escape precedence", async () => {
  const prevAppMode = appMode();
  const prevSoloView = soloView();
  const prevSettings = settingsOpen();
  const prevDraft = composerDraft();

  try {
    setActivePersistenceOwner("acct-ref-a");
    addReferenceDirForWorkspace("awb://repo-1", "/srv/shared-docs");
    addReferenceDirForWorkspace("awb://repo-1", "/srv/design-tokens");
    expect(referenceDirsByWorkspace()["awb://repo-1"]).toEqual([
      "/srv/shared-docs",
      "/srv/design-tokens",
    ]);

    // Logout clears state
    addRemoteProjectModalOpen.set(true);
    addRemoteProjectBusy.set(true);
    expect(hasOpenModal()).toBe(true);
    resetM3AccountState();
    expect(referenceDirsByWorkspace()).toEqual({});
    expect(addRemoteProjectModalOpen()).toBe(false);
    expect(addRemoteProjectBusy()).toBe(false);

    // Account B stays isolated
    setActivePersistenceOwner("acct-ref-b");
    loadPersonalPrefsFromStorage("acct-ref-b");
    await new Promise((r) => setTimeout(r, 20));
    expect(referenceDirsByWorkspace()["awb://repo-1"]).toBeUndefined();

    // Returning to account A hydrates persisted reference dirs, and removal persists
    setActivePersistenceOwner("acct-ref-a");
    loadPersonalPrefsFromStorage("acct-ref-a");
    await new Promise((r) => setTimeout(r, 20));
    expect(referenceDirsByWorkspace()["awb://repo-1"]).toEqual([
      "/srv/shared-docs",
      "/srv/design-tokens",
    ]);
    removeReferenceDirForWorkspace("awb://repo-1", "/srv/shared-docs");
    expect(referenceDirsByWorkspace()["awb://repo-1"]).toEqual(["/srv/design-tokens"]);

    // Escape is locked while AddRemoteProjectDialog is busy, then closes once idle
    appMode.set("solo");
    soloView.set("chat");
    settingsOpen.set(false);
    addRemoteProjectModalOpen.set(true);
    addRemoteProjectBusy.set(true);
    expect(handleGlobalEscape()).toBe("add-remote-project-busy");
    expect(addRemoteProjectModalOpen()).toBe(true);
    addRemoteProjectBusy.set(false);
    expect(handleGlobalEscape()).toBe("add-remote-project");
    expect(addRemoteProjectModalOpen()).toBe(false);

    composerExtraDirsOpen.set(true);
    expect(handleGlobalEscape()).toBe("extra-dirs-menu");
    expect(composerExtraDirsOpen()).toBe(false);

    // Standalone `/` palette keyboard navigation & Enter accept
    composerDraft.set("/he");
    composerSlashOpen.set(true);
    composerPaletteFocusIndex.set(0);
    expect(stepOpenComposerPalette(1)).toBe(true);
    expect(acceptOpenComposerPalette()).toBe(true);
    expect(composerSlashOpen()).toBe(false);
    expect(composerDraft().startsWith("/help ")).toBe(true);

    composerSlashOpen.set(true);
    expect(handleGlobalEscape()).toBe("slash-palette");
    expect(composerSlashOpen()).toBe(false);

    composerMentionOpen.set(true);
    expect(handleGlobalEscape()).toBe("at-mention-palette");
    expect(composerMentionOpen()).toBe(false);
  } finally {
    composerDraft.set(prevDraft);
    resetM3AccountState();
    setActivePersistenceOwner(null);
    appMode.set(prevAppMode);
    soloView.set(prevSoloView);
    settingsOpen.set(prevSettings);
  }
});
