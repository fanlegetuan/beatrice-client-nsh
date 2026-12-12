import { expect, test } from "nsh/test";
import { createWorkspaceDir, deleteWorkspacePath, uploadWorkspaceFile } from "../transport/nodeM3Client";
import {
  addCustomMcpServer,
  customMcpServers,
  hydrateSettingsP1ForAccount,
  resetSettingsP1State,
} from "../state/settingsP1Store";
import {
  getActivePersistenceOwner,
  hydrateSshWorkspaces,
  persistSshWorkspaces,
  scopedStorageKey,
  setActivePersistenceOwner,
} from "../state/persistence";
import {
  checkGitIgnoredPaths,
  checkNodeUsageAccess,
  fetchClaudeSubscriptionUsage,
  fetchCodexSubscriptionUsage,
  fetchNodeUsage,
  fetchPersonalUsageHistory,
  fetchPersonalUsageTaskRanking,
  fetchPersonalUsageTaskTotals,
  installPluginPackage,
  installSkillPackage,
  probeImageToolAttach,
  worktreeRemove,
  worktreeRestore,
} from "../transport/nodeP2Client";
import {
  TEAM_SSE_KEEPALIVE_TIMEOUT_MS,
  archiveTeamInboxItem,
  fetchTeamChatMessages,
  fetchTeamIssueDetail,
  markTeamInboxRead,
  startTeamEventStream,
  type TeamEventFrame,
} from "../transport/teamClient";
import {
  archiveTeamProject,
  assignProjectWorkflow,
  buildChatForkCommandBody,
  extractChatForkAnchors,
  fetchChatConversationEvents,
  fetchEmployeeRevisions,
  fetchEmployeeUsage,
  fetchSpaceIssueFacets,
  fetchSpaceShareLinks,
  isForkableChatAnchor,
  saveWorkflowColumnHandoff,
  submitChatCommand,
  updateTeamComment,
  updateTeamSkill,
} from "../transport/teamP2Client";
import {
  activeSpaceId,
  activeTeamNav,
  spaces,
  teamNewIssueFocusNonce,
  triggerTeamNewIssue,
} from "../state/appStore";
import {
  createTeamSseDispatcher,
  mergeRunMessagesBySeq,
  type TeamSseDispatcherDeps,
} from "../state/teamSseDispatcher";

test("P2 Node RPCs, Control Plane /me/* usage REST, and Team P2 REST wire contracts", async () => {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const origFetch = globalThis.fetch;
  const fakeCreds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-p2",
    username: "parity-tester",
    displayName: "Parity Tester",
    nodeId: "node-p2",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-p2",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      let parsedBody: unknown = undefined;
      if (typeof init?.body === "string") {
        try {
          parsedBody = JSON.parse(init.body);
        } catch {
          parsedBody = init.body;
        }
      } else if (init?.body) {
        parsedBody = "<binary>";
      }
      calls.push({ method, url, body: parsedBody });

      if (url.endsWith("/me/usage-history")) {
        return new Response(
          JSON.stringify({
            result: {
              daily_by_engine_model: [
                { day: "2026-12-11", engine: "claude-code", model: "claude-opus-4-6", input: 100, output: 50, cache_read: 0, cache_creation: 0, total: 150 },
              ],
              errors: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/usage-task-ranking")) {
        return new Response(
          JSON.stringify({
            result: { tasks: [{ session_id: "s-1", total: 150 }], coverage_start: "2026-12-01", errors: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/usage-task-totals")) {
        return new Response(
          JSON.stringify({ result: { totals: { "s-1": 4200 }, errors: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/node-usage/access")) {
        return new Response(
          JSON.stringify({ result: { allowed: true } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/node-usage")) {
        return new Response(
          JSON.stringify({ result: { members: [{ user_id: "u-1", display_name: "Alice" }], errors: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/fs/upload")) {
        return new Response(
          JSON.stringify({ result: { path: "uploads/.skill-package-mock.zip", size: 4, written: true } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/employees/emp-1/revisions")) {
        return new Response(
          JSON.stringify({ revisions: [{ id: "rev-1", summary: "v1" }], has_more: false, next_cursor: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/rpc")) {
        const rpc = parsedBody as { method: string; params: Record<string, unknown> };
        if (rpc.method === "workspace_get") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { path: "/data/operators/u-p2/workspaces/default" } }), { status: 200 });
        }
        if (rpc.method === "claude_subscription_usage") {
          return new Response(
            JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true, configured: true, fiveHour: { utilization: 18 } } }),
            { status: 200 },
          );
        }
        if (rpc.method === "codex_subscription_usage") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true, planType: "pro" } }), { status: 200 });
        }
        if (rpc.method === "image_tool_attach") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true } }), { status: 200 });
        }
        if (rpc.method === "skill_install_package") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { installed: true, name: "demo-skill", path: "/skills/demo-skill" } }), { status: 200 });
        }
        if (rpc.method === "plugin_install_package") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { installed: true, name: "demo-plugin" } }), { status: 200 });
        }
        if (rpc.method === "worktree_remove") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { removed: true } }), { status: 200 });
        }
        if (rpc.method === "worktree_restore") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { state: "present", branch: "feat/wt-1" } }), { status: 200 });
        }
        if (rpc.method === "git_check_ignore") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { paths: ["dist/"], truncated: false } }), { status: 200 });
        }
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, id: "res-1", status: "accepted" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    // 1. Control Plane /me/* usage REST (NOT Node /rpc!) + { result } envelope unwrapping
    const hist = await fetchPersonalUsageHistory(fakeCreds, 14);
    expect(hist.daily_by_engine_model.length).toBe(1);
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-history");
    expect(calls[calls.length - 1].body).toEqual({ days: 14 });

    const rank = await fetchPersonalUsageTaskRanking(fakeCreds, "2026-12-01", "2026-12-12");
    expect(rank.tasks[0].session_id).toBe("s-1");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-task-ranking");

    const totals = await fetchPersonalUsageTaskTotals(fakeCreds, ["s-1"], "2026-12-01", "2026-12-12");
    expect(totals.totals["s-1"]).toBe(4200);
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-task-totals");

    const access = await checkNodeUsageAccess(fakeCreds);
    expect(access.allowed).toBe(true);
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/node-usage/access");

    await fetchNodeUsage(fakeCreds, { view: "quota" });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/node-usage");
    expect(calls[calls.length - 1].body).toEqual({ view: "quota" });

    // 2. Node P2 RPCs: subscription usage, image_tool_attach, skill/plugin install, worktree & git_check_ignore
    const claudeSub = await fetchClaudeSubscriptionUsage(fakeCreds, true);
    expect(claudeSub.available).toBe(true);
    expect((calls[calls.length - 1].body as { method: string; params: Record<string, unknown> }).params).toEqual({ force: true });

    const codexSub = await fetchCodexSubscriptionUsage(fakeCreds);
    expect(codexSub.available).toBe(true);

    const imgAttach = await probeImageToolAttach(fakeCreds);
    expect(imgAttach.available).toBe(true);

    const skillRes = await installSkillPackage(fakeCreds, {
      archiveBytes: new Uint8Array([80, 75, 3, 4]),
      overwrite: true,
      name: "demo-skill",
    });
    expect(skillRes.installed).toBe(true);
    expect(calls.some((c) => c.url.includes("/fs/upload") && c.method === "POST")).toBe(true);
    expect(
      calls.some(
        (c) =>
          c.url.endsWith("/rpc") &&
          (c.body as { method?: string })?.method === "skill_install_package" &&
          (c.body as { params?: { archive_path?: string } })?.params?.archive_path ===
            "/data/operators/u-p2/workspaces/default/uploads/.skill-package-mock.zip",
      ),
    ).toBe(true);
    expect(
      calls.some((c) => c.url.endsWith("/rpc") && (c.body as { method?: string })?.method === "fs_delete"),
    ).toBe(true);

    const pluginRes = await installPluginPackage(fakeCreds, {
      agent: "claude-code",
      archiveBase64: "UEsDBA==",
      overwrite: false,
      name: "demo-plugin",
    });
    expect(pluginRes.installed).toBe(true);
    expect((calls[calls.length - 1].body as { params: Record<string, unknown> }).params).toEqual({
      agent: "claude-code",
      archive_base64: "UEsDBA==",
      overwrite: false,
      name: "demo-plugin",
    });

    // ssh:// capability gate rejection for worktree & git_check_ignore
    let sshRejected = false;
    try {
      await worktreeRemove(fakeCreds, "ssh://dev-227/srv/app", "wt-1");
    } catch {
      sshRejected = true;
    }
    expect(sshRejected).toBe(true);

    let sshRestoreRejected = false;
    try {
      await worktreeRestore(fakeCreds, "ssh://dev-227/srv/app", "wt-1", true);
    } catch {
      sshRestoreRejected = true;
    }
    expect(sshRestoreRejected).toBe(true);

    let defaultWsRejected = false;
    try {
      await worktreeRemove(fakeCreds, "awb://default", "wt-1");
    } catch {
      defaultWsRejected = true;
    }
    expect(defaultWsRejected).toBe(true);

    const sshIgnore = await checkGitIgnoredPaths(fakeCreds, "ssh://dev-227/srv/app", ["dist/"]);
    expect(sshIgnore.paths).toEqual([]);

    // awb://<project> allowed for worktree & git_check_ignore
    const wtRm = await worktreeRemove(fakeCreds, "awb://beatrice-client-nsh", "wt-1", { dir: ".beatrice-worktrees" });
    expect(wtRm.removed).toBe(true);
    const wtRs = await worktreeRestore(fakeCreds, "awb://beatrice-client-nsh", "wt-1", true, { dir: ".beatrice-worktrees" });
    expect(wtRs.state).toBe("present");
    const awbIgnore = await checkGitIgnoredPaths(fakeCreds, "awb://beatrice-client-nsh", ["dist/", "src/"]);
    expect(awbIgnore.paths).toEqual(["dist/"]);

    // 3. Team P2 REST wire contracts (exact HTTP verbs & paths)
    await updateTeamSkill(fakeCreds, "sk-1", { content: "# Skill", expected_version: 2 });
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/skills/sk-1");
    expect(calls[calls.length - 1].body).toEqual({ content: "# Skill", expected_version: 2 });

    await archiveTeamProject(fakeCreds, "proj-1", true);
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/projects/proj-1/archive");
    expect(calls[calls.length - 1].body).toEqual({ archived: true });

    await assignProjectWorkflow(fakeCreds, "proj-1", { workflow_id: "wf-2", dry_run: true });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/projects/proj-1/workflow");
    expect(calls[calls.length - 1].body).toEqual({ workflow_id: "wf-2", dry_run: true });

    await submitChatCommand(fakeCreds, "chat-1", { kind: "fork" });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/chats/chat-1/commands");
    expect(typeof (calls[calls.length - 1].body as { request_id?: string }).request_id).toBe("string");

    await updateTeamComment(fakeCreds, "cmt-1", { content: "Edited", expected_revision: 4 });
    expect(calls[calls.length - 1].method).toBe("PATCH");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/comments/cmt-1");
    expect(calls[calls.length - 1].body).toEqual({
      content: "Edited",
      expected_revision: 4,
      attachment_ids: [],
      inline_attachment_ids: [],
      suppress_employee_ids: [],
    });

    await markTeamInboxRead(fakeCreds, "sp-1", "inb-9");
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/inbox/inb-9/read");

    await archiveTeamInboxItem(fakeCreds, "sp-1", "inb-9");
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/inbox/inb-9/archive");

    await saveWorkflowColumnHandoff(fakeCreds, "wf-1", "in_review", {
      handler: { type: "employee", id: "emp-1" },
      instructions: "Check wire contracts",
    });
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/workflows/wf-1/handoffs/in_review");

    const revs = await fetchEmployeeRevisions(fakeCreds, "emp-1");
    expect(revs.length).toBe(1);
    expect(revs[0].id).toBe("rev-1");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/employees/emp-1/revisions?limit=50");

    await fetchEmployeeUsage(fakeCreds, "emp-1", 30, undefined, "Asia/Tokyo");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/employees/emp-1/usage?days=30&tz=Asia%2FTokyo");

    await fetchSpaceIssueFacets(fakeCreds, "sp-1");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/spaces/sp-1/issues/facets");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 SSH FS wire contracts: ssh_fs_mkdir, ssh_fs_delete, and ssh_fs_write_chunk use host + absolute POSIX path", async () => {
  const rpcCalls: Array<{ method: string; params: Record<string, unknown> }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as {
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
    };
    rpcCalls.push({ method: String(parsed.method ?? ""), params: parsed.params ?? {} });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result: { ok: true } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const creds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-ssh-1",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    await createWorkspaceDir(creds, "ssh://dev-227/srv/app", "nested/dir");
    expect(rpcCalls[0].method).toBe("ssh_fs_mkdir");
    expect(rpcCalls[0].params).toEqual({ host: "dev-227", path: "/srv/app/nested/dir" });
    expect("cwd" in rpcCalls[0].params).toBe(false);

    await deleteWorkspacePath(creds, "ssh://dev-227/srv/app", "old/file.txt");
    expect(rpcCalls[1].method).toBe("ssh_fs_delete");
    expect(rpcCalls[1].params).toEqual({ host: "dev-227", path: "/srv/app/old/file.txt" });
    expect("cwd" in rpcCalls[1].params).toBe(false);

    // Leading slash and traversal segments must stay anchored under ssh.dir
    await deleteWorkspacePath(creds, "ssh://dev-227/srv/app", "/../../etc/passwd");
    expect(rpcCalls[2].method).toBe("ssh_fs_delete");
    expect(rpcCalls[2].params).toEqual({ host: "dev-227", path: "/srv/app/etc/passwd" });

    // AWB worktree rel subpath must be preserved for fs_mkdir
    await createWorkspaceDir(creds, "awb://proj/.beatrice-worktrees/wt-1", "src/new");
    expect(rpcCalls[3].method).toBe("fs_mkdir");
    expect(rpcCalls[3].params).toEqual({ workspace: "proj", path: ".beatrice-worktrees/wt-1/src/new" });

    const payload = new Uint8Array([72, 105, 33]); // "Hi!"
    const uploaded = await uploadWorkspaceFile(creds, "ssh://dev-227/srv/app", "hello.txt", payload, "text/plain");
    expect(rpcCalls[4].method).toBe("ssh_fs_write_chunk");
    expect(rpcCalls[4].params.host).toBe("dev-227");
    expect(String(rpcCalls[4].params.path).startsWith("/srv/app/uploads/")).toBe(true);
    expect(rpcCalls[4].params.offset).toBe(0);
    expect(rpcCalls[4].params.data_b64).toBe("SGkh");
    expect(rpcCalls[4].params.last).toBe(true);
    expect(uploaded.remotePath.startsWith("uploads/")).toBe(true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 Account-scoped persistence isolates custom MCP bearerToken and SSH workspaces across accounts", async () => {
  const prevOwner = getActivePersistenceOwner();
  try {
    // Demo / signed-out mode writes no account-scoped key
    setActivePersistenceOwner(null);
    expect(scopedStorageKey("customMcpServers.v1")).toBeNull();

    const ownerA = "https://cp.test::alice";
    const ownerB = "https://cp.test::bob";

    // Account A saves a custom MCP server with a secret bearerToken
    setActivePersistenceOwner(ownerA);
    resetSettingsP1State();
    const added = addCustomMcpServer({
      name: "Linear Private",
      transport: "http",
      url: "https://mcp.linear.test/sse",
      bearerToken: "secret-alice-bearer-token",
    });
    expect(added.ok).toBe(true);
    expect(customMcpServers().length).toBe(1);
    expect(customMcpServers()[0].bearerToken).toBe("secret-alice-bearer-token");

    // Persist SSH workspaces for Account A (awb:// must be excluded)
    persistSshWorkspaces(ownerA, [
      { id: "ws-local", name: "local", rootUri: "awb://local", kind: "awb", updatedAt: 1 },
      { id: "ws-ssh-a", name: "dev-227:/srv/app", rootUri: "ssh://dev-227/srv/app", kind: "ssh", updatedAt: 2 },
    ]);

    // Allow microtask Storage.setItem promises to flush
    await new Promise((r) => setTimeout(r, 20));

    // Sign out & switch to Account B: ZERO cross-account bleed
    resetSettingsP1State();
    expect(customMcpServers().length).toBe(0);
    setActivePersistenceOwner(ownerB);
    await hydrateSettingsP1ForAccount(ownerB);
    expect(customMcpServers().length).toBe(0);
    const bobSsh = await hydrateSshWorkspaces(ownerB);
    expect(bobSsh.length).toBe(0);

    // Switch back to Account A: restores Account A's secret MCP server and SSH workspace
    setActivePersistenceOwner(ownerA);
    await hydrateSettingsP1ForAccount(ownerA);
    expect(customMcpServers().length).toBe(1);
    expect(customMcpServers()[0].bearerToken).toBe("secret-alice-bearer-token");
    const aliceSsh = await hydrateSshWorkspaces(ownerA);
    expect(aliceSsh.length).toBe(1);
    expect(aliceSsh[0].rootUri).toBe("ssh://dev-227/srv/app");
  } finally {
    resetSettingsP1State();
    setActivePersistenceOwner(prevOwner);
  }
});

test("P3 Team REST contracts: share-links GET and preservation of revision, attachments, reactions, run_id, failure_reason", async () => {
  const calls: Array<{ method: string; url: string }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url });

    if (url.endsWith("/team/v1/spaces/sp-1/share-links")) {
      return new Response(
        JSON.stringify([{ id: "sl-1", token: "tok-share-1", role: "guest", expires_at: "2027-01-01T00:00:00Z" }]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/issues/iss-1")) {
      return new Response(
        JSON.stringify({
          id: "iss-1",
          space_id: "sp-1",
          identifier: "ENG-42",
          title: "Verify wire preservation",
          status_name: "in_progress",
          priority: 2,
          attachments: [{ id: "att-1", blob_id: "blob-9", filename: "spec.pdf", size_bytes: 1234 }],
          reactions: [{ emoji: "👍" }, { emoji: "👍" }, { emoji: "🚀" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/issues/iss-1/comments")) {
      return new Response(
        JSON.stringify({
          comments: [
            { id: "cmt-1", issue_id: "iss-1", content: "First comment", revision: 7, created_at: "2026-12-01T00:00:00Z" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/chats/chat-1/messages")) {
      return new Response(
        JSON.stringify({
          messages: [
            {
              id: "msg-1",
              role: "assistant",
              content: "Done with failure metadata",
              run_id: "run-77",
              failure_reason: "rate_limited",
              created_at: "2026-12-01T00:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  const creds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-team-p3",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    const links = await fetchSpaceShareLinks(creds, "sp-1");
    expect(links.length).toBe(1);
    expect(links[0].id).toBe("sl-1");
    expect(calls[0]).toEqual({ method: "GET", url: "https://control.test/team/v1/spaces/sp-1/share-links" });

    const detail = await fetchTeamIssueDetail(creds, "iss-1");
    expect(detail.comments?.[0]?.revision).toBe(7);
    expect(detail.attachments?.[0]?.id).toBe("att-1");
    expect(detail.attachments?.[0]?.blob_id).toBe("blob-9");
    expect(detail.reactions).toEqual({ "👍": 2, "🚀": 1 });

    const msgs = await fetchTeamChatMessages(creds, "chat-1");
    expect(msgs.length).toBe(1);
    expect(msgs[0].run_id).toBe("run-77");
    expect(msgs[0].failure_reason).toBe("rate_limited");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 Coalesced Team SSE dispatcher routes all families with zero-HTTP run:message & keepalive watchdog", async () => {
  // 1. mergeRunMessagesBySeq sorts and deduplicates by seq
  const mkMsg = (seq: number, content: string) => ({
    run_id: "run-active",
    seq,
    type: "text",
    tool: null,
    call_id: null,
    content,
    input: null,
    output: null,
  });
  const merged = mergeRunMessagesBySeq([mkMsg(2, "two")], [mkMsg(1, "one"), mkMsg(2, "dup-two"), mkMsg(3, "three")]);
  expect(merged.map((m) => m.seq)).toEqual([1, 2, 3]);
  expect(merged[1].content).toBe("two");

  // 2. Coalesced dispatcher routing assertions
  const counts: Record<string, number> = {};
  const bump = (k: string) => {
    counts[k] = (counts[k] ?? 0) + 1;
  };
  const appended: Array<{ runId: string; seqs: number[] }> = [];
  const chatRefreshes: Array<{ spaceId: string; chatId: string; includeP2: boolean }> = [];
  const projectFileRefreshes: string[] = [];
  const empRevRefreshes: string[] = [];

  const deps: TeamSseDispatcherDeps = {
    getActiveSpaceId: () => "sp-active",
    getActiveIssueId: () => "iss-active",
    getActiveChatId: () => "chat-active",
    getActiveRunId: () => "run-active",
    appendRunMessages: (runId, batch) => {
      appended.push({ runId, seqs: batch.map((b) => b.seq) });
    },
    setSseConnectionState: () => bump("connState"),
    onSessionRevoked: () => bump("sessionRevoked"),
    refreshQuotaAndSubscriptions: () => bump("quota"),
    refreshPersonalUsage: () => bump("personalUsage"),
    refreshNodeUsage: () => bump("nodeUsage"),
    refreshFeedbackUpdates: () => bump("feedback"),
    refreshModelCatalog: () => bump("modelCatalog"),
    refreshSpaces: () => bump("spaces"),
    refreshCatalog: () => bump("catalog"),
    refreshInbox: () => bump("inbox"),
    refreshInboxUnreadSummary: () => bump("inboxUnread"),
    refreshChatUnreadSummary: () => bump("chatUnread"),
    refreshTeamDomain: () => bump("domain"),
    refreshSpaceSettings: () => bump("spaceSettings"),
    refreshSavedViews: () => bump("savedViews"),
    refreshUsageOverview: () => bump("usageOverview"),
    refreshTemplates: () => bump("templates"),
    refreshShareLinks: () => bump("shareLinks"),
    refreshIssueDetail: () => bump("issueDetail"),
    refreshIssueRuns: () => bump("issueRuns"),
    refreshChat: (spaceId, chatId, includeP2) => {
      chatRefreshes.push({ spaceId, chatId, includeP2 });
    },
    refreshProjectResourceFiles: (resId) => {
      projectFileRefreshes.push(resId);
    },
    refreshEmployeeRevisions: (empId) => {
      empRevRefreshes.push(empId);
    },
    refreshGuestPortal: () => bump("guestPortal"),
    entityDebounceMs: 5,
    stateCoalesceMs: 10,
    runMsgFlushMs: 5,
  };

  const dispatcher = createTeamSseDispatcher(deps);
  try {
    // 2a. run:message streams into active run transcript with ZERO HTTP refetches
    dispatcher.handle({
      type: "run:message",
      space_id: "sp-active",
      payload: { run_id: "run-active", seq: 10, type: "text", content: "chunk A" },
    });
    dispatcher.handle({
      type: "run:message",
      space_id: "sp-active",
      payload: { run_id: "run-active", seq: 11, type: "text", content: "chunk B" },
    });
    dispatcher.flushNow();
    expect(appended.length).toBe(1);
    expect(appended[0]).toEqual({ runId: "run-active", seqs: [10, 11] });
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);
    expect(counts.issueDetail ?? 0).toBe(0);
    expect(counts.issueRuns ?? 0).toBe(0);

    // 2b. chat:engine_event refreshes active chat only (includeP2=false) and ZERO inbox/domain refetches
    dispatcher.handle({
      type: "chat:engine_event",
      space_id: "sp-active",
      payload: { chat_id: "chat-active" },
    });
    dispatcher.flushNow();
    expect(chatRefreshes).toEqual([{ spaceId: "sp-active", chatId: "chat-active", includeP2: false }]);
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);

    // 2c. Non-active space_id inbox event updates cross-space unread only, NEVER active space inbox/domain
    dispatcher.handle({
      type: "inbox:created",
      space_id: "sp-other",
      payload: { space_id: "sp-other" },
    });
    dispatcher.flushNow();
    expect(counts.inboxUnread).toBe(1);
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);

    // 2d. Missing global & space event families
    dispatcher.handle({ type: "feedback_updates:changed", payload: {} });
    dispatcher.handle({ type: "model_catalog:changed", payload: {} });
    dispatcher.handle({ type: "member:removed", space_id: "sp-active", payload: {} });
    dispatcher.handle({
      type: "project_files:changed",
      space_id: "sp-active",
      payload: { resource_id: "res-9" },
    });
    dispatcher.handle({
      type: "employee_revision:created",
      space_id: "sp-active",
      payload: { employee_id: "emp-7" },
    });
    dispatcher.flushNow();
    expect(counts.feedback).toBe(1);
    expect(counts.modelCatalog).toBe(1);
    expect(counts.spaces).toBe(1);
    expect(counts.catalog).toBe(1);
    expect(projectFileRefreshes).toEqual(["res-9"]);
    expect(empRevRefreshes).toEqual(["emp-7"]);

    // 2e. session:revoked fires immediately
    dispatcher.handle({ type: "session:revoked", payload: {} });
    expect(counts.sessionRevoked).toBe(1);

    // 2f. Coalescing bucket UNION: run:completed followed by employee:updated in same window must NOT drop issueDetail/usageOverview
    const prevDetail = counts.issueDetail ?? 0;
    const prevUsage = counts.usageOverview ?? 0;
    dispatcher.handle({ type: "run:completed", space_id: "sp-active", payload: { issue_id: "iss-active" } });
    dispatcher.handle({ type: "employee:updated", space_id: "sp-active", payload: {} });
    dispatcher.flushNow();
    expect(counts.issueDetail).toBe(prevDetail + 1);
    expect(counts.usageOverview).toBe(prevUsage + 1);

    // 2g. reset triggers full active-space recovery
    dispatcher.handle({ type: "reset" });
    expect(counts.shareLinks).toBe(1);
    expect(counts.templates).toBe(1);
    expect(counts.issueDetail).toBe(prevDetail + 2);
    expect(counts.issueRuns).toBeGreaterThanOrEqual(2);
  } finally {
    dispatcher.dispose();
  }

  // 2h. Guest space SSE reset MUST skip member-only endpoints and only refresh spaces + Guest Portal
  const guestCounts: Record<string, number> = {};
  const gbump = (k: string) => {
    guestCounts[k] = (guestCounts[k] ?? 0) + 1;
  };
  const guestDispatcher = createTeamSseDispatcher({
    ...deps,
    isActiveSpaceGuest: () => true,
    refreshSpaces: () => gbump("spaces"),
    refreshGuestPortal: () => gbump("guestPortal"),
    refreshInbox: () => gbump("inbox"),
    refreshTeamDomain: () => gbump("domain"),
    refreshCatalog: () => gbump("catalog"),
    refreshShareLinks: () => gbump("shareLinks"),
    refreshSpaceSettings: () => gbump("spaceSettings"),
  });
  try {
    guestDispatcher.handle({ type: "reset" });
    guestDispatcher.handle({ type: "project_access:changed", space_id: "sp-active", payload: {} });
    expect(guestCounts.spaces).toBe(2);
    expect(guestCounts.guestPortal).toBe(2);
    expect(guestCounts.inbox ?? 0).toBe(0);
    expect(guestCounts.domain ?? 0).toBe(0);
    expect(guestCounts.catalog ?? 0).toBe(0);
    expect(guestCounts.shareLinks ?? 0).toBe(0);
    expect(guestCounts.spaceSettings ?? 0).toBe(0);
  } finally {
    guestDispatcher.dispose();
  }

  // 3. Keepalive watchdog aborts stalled SSE stream & triggers reconnect reset
  expect(TEAM_SSE_KEEPALIVE_TIMEOUT_MS).toBe(45_000);
  const origFetch = globalThis.fetch;
  let attempts = 0;
  let abortedFirst = false;
  const frames: TeamEventFrame[] = [];
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    attempts += 1;
    if (attempts === 1) {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          abortedFirst = true;
          reject(new Error("aborted by watchdog"));
        });
      });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"ready"}\n\n'));
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }) as typeof fetch;

  const sseCreds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-sse",
    nodeExpiresAt: Date.now() + 60_000,
  };
  const stop = startTeamEventStream(
    () => sseCreds,
    async () => sseCreds,
    (f) => frames.push(f),
    35, // 35ms watchdog for fast deterministic test
  );

  try {
    await new Promise((r) => setTimeout(r, 700));
    expect(abortedFirst).toBe(true);
    expect(attempts >= 2).toBe(true);
    expect(frames.some((f) => f.type === "reset")).toBe(true);
  } finally {
    stop();
    globalThis.fetch = origFetch;
  }
});

test("Team chat fork anchor extraction (Claude & Codex) matches TeamConversationActions wire contract and C shortcut triggers Team new issue", async () => {
  // 1. Claude native events -> fork payload with session_id, user_uuid, assistant_uuid, seq, run_id
  const claudeExtracted = extractChatForkAnchors({
    revision: 9,
    generation: "gen-c",
    next_cursor: 4,
    high_watermark: 4,
    events: [
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 1,
        generation: "gen-c",
        direction: "inbound",
        event: { type: "system", session_id: "claude-sdk-sess-1" },
      },
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 2,
        generation: "gen-c",
        direction: "outbound",
        event: { type: "user", session_id: "claude-sdk-sess-1", uuid: "u-uuid-1", message: { content: "hi" } },
      },
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 3,
        generation: "gen-c",
        direction: "inbound",
        event: { type: "assistant", session_id: "claude-sdk-sess-1", uuid: "a-uuid-1", message: { content: "hello" } },
      },
    ],
  });
  const claudeAnchor = [...claudeExtracted.anchors].reverse().find((a) => isForkableChatAnchor(a));
  expect(Boolean(claudeAnchor)).toBe(true);
  expect(buildChatForkCommandBody(claudeExtracted.revision, claudeAnchor!)).toEqual({
    expected_revision: 9,
    type: "fork",
    anchor: {
      kind: "assistant",
      session_id: "claude-sdk-sess-1",
      user_uuid: "u-uuid-1",
      assistant_uuid: "a-uuid-1",
      turn_id: "u-uuid-1",
      thread_start: false,
      seq: 3,
      run_id: "run-c1",
    },
  });

  // 2. Codex native events -> root thread kept, subAgent child thread ignored, turn_id captured
  const codexExtracted = extractChatForkAnchors({
    revision: 12,
    generation: "gen-x",
    next_cursor: 5,
    high_watermark: 5,
    events: [
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 1,
        generation: "gen-x",
        direction: "outbound",
        event: { id: 1, method: "thread/start" },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 2,
        generation: "gen-x",
        direction: "inbound",
        event: { id: 1, result: { thread: { id: "codex-root-thread" } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 3,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "thread/started", params: { thread: { id: "codex-child-thread", source: { subAgent: true } } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 4,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "turn/completed", params: { threadId: "codex-child-thread", turn: { id: "child-turn-ignored" } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 5,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "turn/completed", params: { threadId: "codex-root-thread", turn: { id: "native-turn-5" } } },
      },
    ],
  });
  const codexAnchor = [...codexExtracted.anchors].reverse().find((a) => isForkableChatAnchor(a));
  expect(Boolean(codexAnchor)).toBe(true);
  expect(buildChatForkCommandBody(codexExtracted.revision, codexAnchor!)).toEqual({
    expected_revision: 12,
    type: "fork",
    anchor: {
      kind: "assistant",
      session_id: "codex-root-thread",
      user_uuid: undefined,
      assistant_uuid: undefined,
      turn_id: "native-turn-5",
      thread_start: false,
      seq: 5,
      run_id: "run-x1",
    },
  });

  // 3. GET /team/v1/chats/:id/events?after_seq=0&limit=2000 route wire check
  const origFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input: unknown) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({ events: [], next_cursor: 0, high_watermark: 0, generation: "g1", revision: 4 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const page = await fetchChatConversationEvents(
      {
        controlPlaneUrl: "https://control.test",
        userId: "u-1",
        username: "alice",
        displayName: "Alice",
        nodeId: "node-1",
        nodeUrl: "https://node.test",
        nodeAccessToken: "tok-1",
        nodeExpiresAt: Date.now() + 60_000,
      },
      "chat-42",
      0,
    );
    expect(requestedUrl).toBe("https://control.test/team/v1/chats/chat-42/events?after_seq=0&limit=2000");
    expect(page.revision).toBe(4);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. triggerTeamNewIssue navigates to issues & bumps focus nonce, while skipping read-only guest spaces
  const prevSpaces = spaces();
  const prevSpaceId = activeSpaceId();
  const prevNav = activeTeamNav();
  try {
    spaces.set([
      { id: "sp-mem", slug: "mem", name: "Member Space", role: "member", issue_prefix: "MEM" },
      { id: "sp-gst", slug: "gst", name: "Guest Space", role: "guest", issue_prefix: "GST" },
    ]);
    activeSpaceId.set("sp-mem");
    activeTeamNav.set("inbox");
    const before = teamNewIssueFocusNonce();
    triggerTeamNewIssue();
    expect(activeTeamNav()).toBe("issues");
    expect(teamNewIssueFocusNonce()).toBe(before + 1);

    // Guest space must NOT trigger new issue navigation or focus bump
    activeSpaceId.set("sp-gst");
    activeTeamNav.set("inbox");
    const guestBefore = teamNewIssueFocusNonce();
    triggerTeamNewIssue();
    expect(activeTeamNav()).toBe("inbox");
    expect(teamNewIssueFocusNonce()).toBe(guestBefore);
  } finally {
    spaces.set(prevSpaces);
    activeSpaceId.set(prevSpaceId);
    activeTeamNav.set(prevNav);
  }
});
