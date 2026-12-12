import { expect, open, test } from "nsh/test";

test("shows validation error on missing credentials or invalid control plane URL", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  expect(app.shows("id:login-view")).toBe(true);
  await app.press("id:login-submit-btn");
  expect(app.shows("id:login-error-banner")).toBe(true);
  expect(app.texts().join("\n")).toContain("请输入用户名和密码");

  await app.clear("id:login-cp-url");
  await app.type("id:login-cp-url", "ftp://invalid");
  await app.press("id:login-submit-btn");
  expect(app.texts().join("\n")).toContain("http://");
});

test("signs in against Control Plane HTTP + full Node RPCs (both engines, FS, diff, quota, SSH) + ADR-0030 Team catalog", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
    network: {
      "POST http://127.0.0.1:8000/auth/login": {
        status: 200,
        body: {
          result: {
            user: { id: "u-1", username: "allengl", display_name: "Allen" },
            node: { id: "node-1", url: "https://node.test" },
            node_token: "tok-123",
            node_token_expires_at: Date.now() + 3600_000,
          },
        },
      },
      "POST https://node.test/rpc": (req) => {
        const parsed = JSON.parse(req.body || "{}") as {
          method: string;
          params?: Record<string, unknown>;
        };
        if (parsed.method === "workspace_list") {
          return { status: 200, body: { result: { workspaces: [{ name: "beatrice-ws" }] } } };
        }
        if (parsed.method === "agent_capabilities") {
          const agent = parsed.params?.agent;
          if (agent === "codex") {
            return {
              status: 200,
              body: {
                result: {
                  defaultModel: "gpt-5.4",
                  availableModels: [{ id: "gpt-5.4", displayName: "GPT-5.4 Server" }],
                  permissionModes: ["default", "acceptEdits", "plan"],
                },
              },
            };
          }
          return {
            status: 200,
            body: {
              result: {
                defaultModel: "claude-sonnet-4-6",
                availableModels: [{ id: "claude-sonnet-4-6", displayName: "Claude Sonnet 4.6" }],
                permissionModes: ["default", "acceptEdits", "plan"],
                hasFastMode: true,
              },
            },
          };
        }
        if (parsed.method === "quota_status") {
          return {
            status: 200,
            body: { result: { limit: 100, used: 12.5, resetsAt: null, exceeded: false } },
          };
        }
        if (parsed.method === "ssh_host_list") {
          return {
            status: 200,
            body: {
              result: {
                hosts: [{ id: "lab-227", host: "192.0.2.11", port: 22, user: "root", auth: "key" }],
              },
            },
          };
        }
        if (parsed.method === "fs_list") {
          return {
            status: 200,
            body: {
              result: {
                entries: [
                  { name: "src", type: "dir", size: 0 },
                  { name: "README.md", type: "file", size: 512 },
                ],
              },
            },
          };
        }
        if (parsed.method === "fs_read") {
          return {
            status: 200,
            body: {
              result: { path: "README.md", content: "# Live Server File Content", size: 26 },
            },
          };
        }
        if (parsed.method === "review_evidence") {
          return {
            status: 200,
            body: {
              result: {
                is_git_repo: true,
                dirty: true,
                branch_name: "feat/m1",
                staged_files: ["a.ts"],
                unstaged_files: ["b.ts"],
                untracked_files: [],
                diffs: {
                  staged: "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new",
                  unstaged: "--- a/b.ts\n+++ b/b.ts\n@@ -1 +1 @@\n-x\n+y",
                },
              },
            },
          };
        }
        return { status: 200, body: { result: {} } };
      },
      "GET http://127.0.0.1:8000/team/v1/spaces": {
        status: 200,
        body: {
          spaces: [{ id: "sp-1", name: "Engineering", slug: "eng", role: "owner", issue_prefix: "BEA" }],
        },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/members": {
        status: 200,
        body: { members: [{ id: "u-1", name: "allengl", display_name: "Allen" }] },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/employees": {
        status: 200,
        body: { employees: [{ id: "emp-1", name: "amadeus", display_name: "Amadeus Catalog Name" }] },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/squads": { status: 200, body: { squads: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/statuses": { status: 200, body: { statuses: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/labels": { status: 200, body: { labels: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/projects": {
        status: 200,
        body: { projects: [{ id: "p-1", name: "Real Project", status: "active", open_issues: 1 }] },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/issues": {
        status: 200,
        body: {
          issues: [
            {
              id: "iss-9",
              space_id: "sp-1",
              identifier: "BEA-99",
              title: "Real REST Issue Item",
              status_name: "Open",
              priority: "high",
              assignee_id: "emp-1",
              assignee_type: "employee",
            },
          ],
        },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/goals": { status: 200, body: { goals: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/autopilots": {
        status: 200,
        body: { autopilots: [{ id: "ap-9", name: "Nightly Cron", cron: "0 2 * * *", enabled: true }] },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/skills": { status: 200, body: { skills: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/chats": { status: 200, body: { chats: [] } },
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/inbox": {
        status: 200,
        body: {
          items: [
            {
              id: "inb-1",
              issue_id: "iss-9",
              unread: true,
              issue: {
                id: "iss-9",
                title: "Verify Control Plane auth session",
                identifier: "BEA-9",
                status_name: "Open",
                priority: "high",
                description: "Real HTTP + SSE check",
              },
            },
          ],
        },
      },
      "GET http://127.0.0.1:8000/team/v1/issues/iss-9": {
        status: 200,
        body: {
          id: "iss-9",
          space_id: "sp-1",
          identifier: "BEA-9",
          title: "Verify Control Plane auth session",
          description: "Real HTTP + SSE check",
          status_name: "Open",
          priority: "high",
          assignee_id: "emp-1",
          assignee_type: "employee",
          assignee_name: "Stale Assignee Name",
          updated_at: "just now",
        },
      },
      "GET http://127.0.0.1:8000/team/v1/issues/iss-9/comments": {
        status: 200,
        body: { comments: [] },
      },
      "GET http://127.0.0.1:8000/team/v1/events": {
        status: 200,
        headers: { "content-type": "text/event-stream" },
        body: 'data: {"type":"ready"}\n\n',
        open: true,
      },
      "POST http://127.0.0.1:8000/auth/logout": { status: 200, body: { ok: true } },
    },
  });

  await app.type("id:login-username", "allengl");
  await app.type("id:login-password", "secret-pass");
  await app.press("id:login-submit-btn");

  await app.waitFor("id:app-shell");
  expect(app.shows("id:solo-workspace")).toBe(true);
  expect(app.texts().join("\n")).toContain("beatrice-ws");
  expect(app.texts().join("\n")).toContain("12.5 / 100");

  // Verify real FS listing + read in Right Sidebar Files tab
  await app.press("id:rsb-tab-files");
  await app.waitFor("id:rsb-file-README.md");
  await app.press("id:rsb-file-README.md");
  await app.waitUntil(() => app.texts().join("\n").includes("# Live Server File Content"));

  // Verify real Diff review_evidence branch badge
  await app.press("id:rsb-tab-diff");
  expect(app.texts().join("\n")).toContain("feat/m1");

  // Verify Team ADR-0030 catalog actor resolution + real Issues/Autopilots REST load
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-issue-detail");
  expect(app.texts().join("\n")).toContain("Amadeus Catalog Name");

  await app.press("id:team-nav-issues");
  await app.waitFor("id:team-issues-board");
  expect(app.texts().join("\n")).toContain("Real REST Issue Item");

  await app.press("id:team-nav-autopilots");
  await app.waitFor("id:team-autopilots-list");
  expect(app.texts().join("\n")).toContain("Nightly Cron");
});

test("walks through Solo M1 interactions, Right Sidebar FS navigation, WebView modal guard, AWB Settings, Team RichEditor, and Logout", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  // 1. Explicit Local Interactive Demo entry + ResizablePanelGroup layout
  await app.press("id:login-demo-btn");
  await app.waitFor("id:solo-workspace");
  expect(app.shows("id:app-resizable-layout")).toBe(true);
  expect(app.shows("id:mermaid-diagram-card")).toBe(true);
  expect(app.shows("id:solo-interrupted-banner")).toBe(true);
  await app.press("id:solo-resume-dismiss-btn");
  expect(app.shows("id:solo-interrupted-banner")).toBe(false);

  // 2. Completed turn folds thinking + tools into one work group above the reply (upstream WorkGroupBlock),
  //    then Collapsible Thinking Card + ToolCall + Approval (Allow for session)
  expect(app.shows("id:solo-work-group-msg-demo-a1")).toBe(true);
  expect(app.shows("id:thinking-toggle-msg-demo-a1")).toBe(false);
  await app.press("id:solo-work-group-toggle-msg-demo-a1");
  await app.waitFor("id:solo-work-group-body-msg-demo-a1");
  await app.press("id:thinking-toggle-msg-demo-a1");
  expect(app.shows("id:thinking-body-msg-demo-a1")).toBe(true);
  await app.press("id:tool-toggle-tc-1");
  expect(app.texts().join("\n")).toContain("Utf8StreamDecoder verified");
  await app.press("id:solo-approve-session-btn");
  expect(app.texts().join("\n")).toContain("本会话已自动允许");

  // 3. Empty session renders NewChatHomeView + suggestions, Create Workspace & switch back
  await app.press("id:solo-session-sess-demo-2");
  await app.waitFor("id:solo-home-view");
  expect(app.shows("id:home-brand-lockup")).toBe(true);
  await app.press("id:home-suggestion-0");
  await app.press("id:solo-session-sess-demo-1");
  await app.waitFor("id:mermaid-diagram-card");

  await app.type("id:solo-new-ws-input", "ws-new-nsh");
  await app.press("id:solo-new-ws-btn");
  expect(app.shows("id:solo-ws-ws-new-nsh")).toBe(true);

  // 3b. Workspace archive/files demo import + workspace delete confirmation
  await app.press("id:solo-import-ws-btn");
  await app.waitFor("id:solo-import-ws-name");
  await app.type("id:solo-import-ws-name", "demo-import-ws");
  await app.press("id:solo-import-ws-demo-btn");
  await app.waitFor("id:solo-ws-demo-import-ws");

  await app.press("id:solo-ws-delete-demo-import-ws");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  expect(app.shows("id:solo-ws-demo-import-ws")).toBe(false);

  await app.press("id:solo-ws-ws-beatrice");
  await app.press("id:solo-session-sess-demo-1");

  // 3c. Task Tags assign, create, and cross-project sidebar filter
  expect(app.shows("id:solo-tag-filter-bar")).toBe(true);
  expect(app.shows("id:solo-session-tags-sess-demo-1")).toBe(true);
  await app.press("id:solo-tags-btn");
  await app.waitFor("id:solo-tag-create-input");
  await app.press("id:solo-tag-color-teal");
  await app.type("id:solo-tag-create-input", "NSH-Release");
  await app.press("id:solo-tag-create-btn");
  expect(app.texts().join("\n")).toContain("NSH-Release");
  await app.press("id:solo-tag-filter-tag-bug");
  expect(app.shows("id:solo-session-sess-demo-1")).toBe(false);
  await app.press("id:solo-tag-filter-clear");
  expect(app.shows("id:solo-session-sess-demo-1")).toBe(true);

  // 3d. Find-in-Page bar toggle, match counter, and close
  await app.press("id:solo-find-btn");
  await app.waitFor("id:solo-find-bar");
  await app.type("id:find-in-page-input", "Mermaid");
  await app.waitFor("id:find-in-page-count");
  await app.press("id:find-next-btn");
  await app.press("id:find-close-btn");
  expect(app.shows("id:solo-find-bar")).toBe(false);
  expect(app.shows("id:find-match-badge-msg-2")).toBe(false);

  // 4. Solo Goal Banner + Worktree Toggle + Slash Palette + IME composition + Streaming
  await app.press("id:solo-goal-btn");
  await app.type("id:solo-goal-input", "验证 M3 目标卡与快照链路");
  await app.press("id:solo-goal-save-btn");
  await app.waitFor("id:solo-goal-banner");

  await app.press("id:composer-slash-btn");
  expect(app.shows("id:composer-slash-palette")).toBe(true);
  await app.press("id:composer-slash-item-plan");
  await app.clear("id:solo-composer-input");

  await app.press("id:composer-worktree-toggle");

  await app.compose("id:solo-composer-input", "nihao");
  expect(app.shows("id:solo-ime-indicator")).toBe(true);
  await app.compose("id:solo-composer-input", "");
  expect(app.shows("id:solo-ime-indicator")).toBe(false);

  await app.clear("id:solo-composer-input");
  await app.type("id:solo-composer-input", "验证中文流式输出");
  await app.press("id:solo-send-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("验证中文流式输出"), {
    timeout: 5000,
  });
  await app.waitFor("id:solo-running-token-pill");

  // 4b. Automations & Plugins/Skills Views (including SSH script-mode gate)
  await app.press("id:solo-nav-automations");
  await app.waitFor("id:solo-automations-view");
  await app.press("id:auto-new-mode-script");
  await app.type("id:auto-new-name", "SSH Gate Test");
  await app.type("id:auto-new-prompt", "ls -la");
  await app.press("id:auto-new-ws");
  await app.press("text:ssh://dev-227/srv/beatrice (ssh)");
  await app.press("id:auto-new-submit");
  expect(app.shows("id:auto-form-error")).toBe(true);

  await app.press("id:solo-nav-plugins");
  await app.waitFor("id:solo-plugins-view");
  await app.press("id:plugins-tab-codex");
  expect(app.texts().join("\n")).toContain("codex-refactor-kit");
  await app.press("id:plugins-tab-skills");
  await app.type("id:skill-new-name", "nsh-custom-skill");
  await app.type("id:skill-new-content", "# NSH Custom Skill\nVerify dual-engine parity.");
  await app.press("id:skill-new-submit");
  expect(app.shows("id:skill-card-nsh-custom-skill")).toBe(true);
  await app.waitFor("id:app-toast-stack");

  // 4c. ConfirmDialog cancels cleanly & confirms destructive Skill uninstall
  await app.press("id:skill-uninstall-nsh-custom-skill");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-cancel");
  expect(app.shows("id:confirm-dialog")).toBe(false);
  expect(app.shows("id:skill-card-nsh-custom-skill")).toBe(true);

  await app.press("id:skill-uninstall-nsh-custom-skill");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  expect(app.shows("id:skill-card-nsh-custom-skill")).toBe(false);

  await app.press("id:solo-session-sess-demo-1");
  await app.waitFor("id:solo-session-more-btn");
  await app.press("id:solo-session-more-btn");
  await app.waitFor("id:solo-menu-pin");
  await app.press("id:solo-menu-pin");

  // 4d. Learn Skill modal extraction & installation
  await app.press("id:solo-session-more-btn");
  await app.waitFor("id:solo-menu-learn-skill");
  await app.press("id:solo-menu-learn-skill");
  await app.waitFor("id:learn-skill-modal");
  await app.clear("id:learn-skill-name-input");
  await app.type("id:learn-skill-name-input", "learned-wave-a-skill");
  await app.press("id:learn-skill-save-btn");
  expect(app.shows("id:learn-skill-modal")).toBe(false);

  // 5. Right sidebar: Diff (+ git status & branch switch), Savepoints (+ preview & delete), Files (+ grep/download), Subagents, Tasks (no agent!), SideChat, WebView modal guard
  await app.press("id:rsb-tab-diff");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);
  expect(app.shows("id:rsb-diff-git-status")).toBe(true);
  await app.press("id:rsb-diff-branch-btn");
  await app.waitFor("id:rsb-diff-branch-opt-feat/nsh-parity");
  await app.press("id:rsb-diff-branch-opt-feat/nsh-parity");
  expect(app.texts().join("\n")).toContain("feat/nsh-parity");
  await app.press("id:rsb-diff-staged-btn");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);

  await app.press("id:rsb-tab-savepoints");
  await app.waitFor("id:right-sidebar-savepoints");
  await app.type("id:savepoint-label-input", "M3 Before Refactor");
  await app.press("id:savepoint-capture-btn");
  expect(app.texts().join("\n")).toContain("M3 Before Refactor");
  await app.press("id:savepoint-preview-sp-9a4e12c");
  await app.waitFor("id:savepoint-preview-card");
  await app.press("id:savepoint-preview-close");
  await app.press("id:savepoint-delete-sp-3f18b01");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  expect(app.shows("id:savepoint-item-sp-3f18b01")).toBe(false);

  await app.press("id:rsb-tab-files");
  await app.type("id:rsb-files-grep-input", "Beatrice");
  await app.press("id:rsb-files-grep-btn");
  await app.waitFor("id:rsb-files-grep-results");
  await app.press("id:rsb-files-grep-clear");
  await app.press("id:rsb-file-download-btn");
  await app.type("id:rsb-files-mkdir-input", "tmp-nsh-dir");
  await app.press("id:rsb-files-mkdir-btn");
  expect(app.shows("id:rsb-file-tmp-nsh-dir")).toBe(true);
  await app.press("id:rsb-file-src");
  await app.waitFor("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-protocol")).toBe(true);
  await app.press("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-App.tsx")).toBe(true);

  await app.press("id:rsb-tabs-more-btn");
  await app.waitFor("id:rsb-menu-tab-subagents");
  await app.press("id:rsb-menu-tab-subagents");
  await app.waitFor("id:right-sidebar-subagents");
  await app.press("id:rsb-subagent-toggle-sub-cc-research");
  expect(app.texts().join("\n")).toContain("awbProfile.ts");

  await app.press("id:rsb-tab-tasks");
  await app.waitFor("id:right-sidebar-tasks");
  expect(app.shows("id:rsb-task-card-bg-agent-hidden")).toBe(false);
  await app.press("id:rsb-tasks-run-demo-btn");
  await app.press("id:rsb-task-stop-bg-cmd-check");

  await app.press("id:rsb-tab-sidechat");
  await app.waitFor("id:right-sidebar-sidechat");
  await app.type("id:sidechat-input", "解释下当前工作区架构");
  await app.press("id:sidechat-send-btn");
  await app.waitFor("id:sidechat-msg-assistant");

  await app.press("id:rsb-tab-webview");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);

  // ConfirmDialog also hides WebView overlay via hasOpenModal()
  await app.press("id:rsb-tab-savepoints");
  await app.press("id:rsb-tab-webview");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);
  await app.press("id:solo-session-more-btn");
  await app.waitFor("id:solo-menu-delete");
  await app.press("id:solo-menu-delete");
  await app.waitFor("id:confirm-dialog");
  expect(app.shows("id:webview-modal-hidden-notice")).toBe(true);
  expect(app.shows("id:right-sidebar-webview")).toBe(false);
  await app.press("id:confirm-dialog-cancel");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);

  // 6. Full-page Settings + Search + AWB-visible tabs, NO Cindy-hidden tabs
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  expect(app.shows("id:webview-modal-hidden-notice")).toBe(true);
  expect(app.shows("id:right-sidebar-webview")).toBe(false);
  expect(app.shows("id:settings-tab-im-bot")).toBe(false);
  expect(app.shows("id:settings-tab-voice-input")).toBe(false);
  expect(app.shows("id:settings-tab-billing")).toBe(false);

  await app.press("id:settings-tab-general");
  expect(app.shows("id:settings-general-panel")).toBe(true);
  await app.press("id:settings-team-solo-switch");

  await app.press("id:settings-tab-personalization");
  expect(app.shows("id:settings-personalization-panel")).toBe(true);
  await app.press("id:settings-density-compact");
  await app.type("id:settings-memory-title", "WaveD Note");
  await app.type("id:settings-memory-body", "Always check wasm32 compatibility.");
  await app.press("id:settings-memory-save-btn");
  expect(app.texts().join("\n")).toContain("WaveD Note");

  await app.press("id:settings-tab-shortcuts");
  expect(app.shows("id:settings-shortcuts-panel")).toBe(true);
  await app.press("id:settings-tab-builtin-tools");
  expect(app.shows("id:settings-builtin-tools-panel")).toBe(true);
  await app.press("id:settings-tab-about");
  expect(app.shows("id:settings-about-panel")).toBe(true);
  expect(app.shows("id:settings-personal-stat")).toBe(true);
  expect(app.shows("id:settings-transcript-inspector")).toBe(true);
  await app.press("id:transcript-item-1");
  await app.waitFor("id:transcript-viewer");

  await app.type("id:settings-search-input", "ssh");
  await app.waitFor("id:settings-deep-search-results");
  await app.press("id:settings-search-hit-ssh-hosts");
  expect(app.shows("id:settings-ssh-panel")).toBe(true);
  expect(app.shows("id:settings-ssh-pubkey-guide")).toBe(true);
  await app.clear("id:settings-search-input");

  await app.press("id:settings-tab-providers");
  expect(app.shows("id:settings-providers-panel")).toBe(true);
  expect(app.texts().join("\n")).toContain("GPT-5.4 (Codex)");

  await app.press("id:settings-tab-remote-control");
  expect(app.shows("id:settings-ssh-panel")).toBe(true);
  expect(app.shows("id:ssh-add-port")).toBe(true);
  expect(app.shows("id:ssh-add-auth-password")).toBe(true);
  expect(app.shows("id:ssh-add-secret")).toBe(true);
  expect(app.shows("id:ssh-workspace-dir-input")).toBe(true);
  expect(app.texts().join("\n")).toContain("dev-227");
  await app.press("id:ssh-edit-dev-227");
  await app.waitFor("id:ssh-edit-form-dev-227");
  await app.clear("id:ssh-edit-host");
  await app.type("id:ssh-edit-host", "192.0.2.99");
  await app.press("id:ssh-edit-save-btn");
  expect(app.texts().join("\n")).toContain("192.0.2.99");
  await app.press("id:ssh-test-dev-227");
  await app.waitFor("id:ssh-test-result");

  await app.press("id:settings-tab-usage");
  await app.waitFor("id:settings-usage-panel");
  expect(app.shows("id:settings-usage-bars")).toBe(true);
  await app.press("id:usage-filter-codex");
  expect(app.texts().join("\n")).toContain("gpt-5.4");
  await app.press("id:usage-filter-all");
  expect(app.texts().join("\n")).toContain("18.4");

  await app.press("id:settings-tab-appearance");
  await app.press("id:theme-option-solarized-light");
  await app.press("id:wallpaper-mode-static");
  expect(app.shows("id:wallpaper-static-image")).toBe(true);

  await app.press("id:settings-tab-language");
  await app.press("id:locale-en-btn");
  expect(app.texts().join("\n")).toContain("Settings");
  await app.press("id:locale-zh-btn");
  expect(app.texts().join("\n")).toContain("设置");

  await app.press("id:settings-close-btn");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);
  expect(app.shows("id:solo-stream-compact")).toBe(true);

  // 7. Full Team M2/M3 Parity: Command Palette, Inbox, Pin, Issue Runs, Multi-view Issues, RichEditor, Goals/Projects/Autopilots/Usage CRUD
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-workspace");
  await app.press("id:team-search-btn");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette-input", "BEA-101");
  await app.waitFor("id:command-palette-item-issue-iss-101");
  await app.press("id:command-palette-item-issue-iss-101");
  expect(app.shows("id:command-palette")).toBe(false);
  await app.press("id:team-nav-inbox");
  await app.press("id:team-inbox-item-iss-102");
  expect(app.texts().join("\n")).toContain("BEA-102");
  await app.press("id:team-inbox-item-iss-101");
  await app.press("id:team-issue-pin-btn");
  expect(app.shows("id:team-pin-nav-iss-101")).toBe(true);
  await app.waitFor("id:team-issue-runs-panel");
  await app.press("id:team-issue-run-cancel-irun-101-1");
  await app.press("id:team-issue-run-retry-irun-101-0");

  await app.press("id:team-comment-seed-btn");
  await app.press("id:team-comment-submit-btn");
  await app.waitUntil(
    () => app.texts().join("\n").includes("确认 Windows IME 与 RichEditor 验证通过"),
    { timeout: 3000 },
  );

  await app.press("id:team-nav-issues");
  await app.waitFor("id:team-issues-board");
  await app.press("id:team-view-list");
  expect(app.shows("id:team-issues-list")).toBe(true);
  await app.press("id:team-view-table");
  expect(app.shows("id:team-issues-table")).toBe(true);
  await app.press("id:team-view-swimlanes");
  expect(app.shows("id:team-issues-swimlanes")).toBe(true);
  await app.press("id:team-view-board");

  // Wave C: Multi-select issue batch update
  await app.press("id:team-issue-select-iss-102");
  await app.waitFor("id:team-issues-batch-bar");
  await app.press("id:team-batch-urgent-btn");
  expect(app.shows("id:team-issues-batch-bar")).toBe(false);

  // Wave C: Issue detail labels, quick action, sub-issue, wakeup, PR, meta
  await app.press("id:team-issue-card-iss-101");
  await app.press("id:team-issue-label-toggle-lbl-nsh");
  await app.press("id:team-issue-qa-run-qa-review");
  await app.press("id:team-issue-extras-toggle");
  await app.waitFor("id:team-issue-extras-panel");
  await app.type("id:team-subissue-input", "Verify Wave C Sub-issue");
  await app.press("id:team-subissue-add-btn");
  expect(app.texts().join("\n")).toContain("Verify Wave C Sub-issue");
  await app.type("id:team-wakeup-instruction", "Check build matrix");
  await app.press("id:team-wakeup-add-btn");
  expect(app.texts().join("\n")).toContain("Check build matrix");
  await app.type("id:team-pr-url-input", "https://github.com/fanlegetuan/beatrice-client-nsh/pull/99");
  await app.press("id:team-pr-link-btn");
  expect(app.texts().join("\n")).toContain("pull/99");
  await app.type("id:team-issue-meta-key", "milestone");
  await app.type("id:team-issue-meta-val", "wave-c");
  await app.press("id:team-issue-meta-add");
  expect(app.texts().join("\n")).toContain("milestone: wave-c");
  await app.press("id:team-issue-extras-toggle");

  await app.type("id:team-new-issue-title", "NSH Team Parity Check");
  await app.press("id:team-new-issue-submit");
  await app.waitUntil(() => app.texts().join("\n").includes("NSH Team Parity Check"));

  await app.press("id:team-mention-chip-0");
  await app.press("id:team-slash-done-btn");
  await app.press("id:team-comment-submit-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("/done"));

  await app.press("id:team-nav-goals");
  await app.waitFor("id:team-goals-list");
  await app.type("id:team-new-goal-title", "Milestone 3 验收闭环");
  await app.press("id:team-new-goal-submit");
  expect(app.texts().join("\n")).toContain("Milestone 3 验收闭环");
  await app.press("id:team-goal-toggle-goal-1");
  await app.press("id:team-goal-detail-btn-goal-1");
  await app.waitFor("id:team-goal-detail-panel");
  await app.type("id:team-goal-comment-input", "Wave C 目标评论已接入");
  await app.press("id:team-goal-comment-submit");
  expect(app.texts().join("\n")).toContain("Wave C 目标评论已接入");
  await app.press("id:team-goal-reopen-btn");

  await app.press("id:team-nav-projects");
  await app.waitFor("id:team-projects-list");
  await app.type("id:team-new-project-name", "NSH Native Packaging");
  await app.press("id:team-new-project-submit");
  expect(app.texts().join("\n")).toContain("NSH Native Packaging");
  await app.press("id:team-project-detail-btn-proj-nsh");
  await app.waitFor("id:team-project-detail-panel");
  await app.type("id:team-proj-member-input", "bob-eng");
  await app.press("id:team-proj-member-add");
  expect(app.texts().join("\n")).toContain("bob-eng");

  await app.press("id:team-nav-autopilots");
  await app.waitFor("id:team-autopilots-list");
  await app.press("id:team-cron-preview-btn");
  await app.waitFor("id:team-cron-preview-box");
  await app.type("id:team-new-autopilot-name", "Nightly NSH Check");
  await app.press("id:team-new-autopilot-submit");
  expect(app.texts().join("\n")).toContain("Nightly NSH Check");
  await app.press("id:autopilot-switch-ap-1");
  await app.press("id:team-autopilot-detail-btn-ap-1");
  await app.waitFor("id:team-autopilot-detail-panel");
  await app.press("id:team-ap-stop-apr-run-1");
  await app.press("id:team-ap-replay-apr-run-0");

  await app.press("id:team-nav-usage");
  await app.waitFor("id:team-usage-panel");
  expect(app.shows("id:team-usage-run-counts")).toBe(true);
  expect(app.texts().join("\n")).toContain("Amadeus (数字员工)");

  await app.press("id:team-nav-squads");
  await app.waitFor("id:team-squads-list");
  expect(app.texts().join("\n")).toContain("Amadeus (数字员工)");
  await app.press("id:team-squad-copy-sq-core");
  expect(app.texts().join("\n")).toContain("(Copy)");

  await app.press("id:team-nav-skills");
  await app.waitFor("id:team-skills-panel");
  await app.waitFor("id:team-skill-files");
  await app.waitFor("id:team-skill-versions");
  await app.press("id:team-skill-restore-v1");
  expect(app.texts().join("\n")).toContain("已回滚至 v1");

  await app.press("id:team-nav-templates");
  await app.waitFor("id:team-templates-view");
  await app.press("id:team-tpl-preview-tpl-eng-core");
  await app.waitFor("id:team-tpl-preview-box-tpl-eng-core");
  await app.press("id:team-tpl-install-tpl-eng-core");
  await app.waitFor("id:team-tpl-installs-list");

  await app.press("id:team-nav-employees");
  await app.waitFor("id:team-employees-list");
  await app.press("id:team-new-emp-toggle");
  await app.waitFor("id:team-new-emp-form");
  await app.type("id:team-new-emp-name", "WaveB QA Bot");
  await app.press("id:team-new-emp-engine-codex");
  await app.type("id:team-new-emp-desc", "Automated Parity Verifier");
  await app.press("id:team-new-emp-submit");
  await app.waitFor("id:team-emp-detail-panel");
  expect(app.texts().join("\n")).toContain("WaveB QA Bot");
  await app.type("id:team-emp-env-key", "PARITY_MODE");
  await app.type("id:team-emp-env-val", "strict");
  await app.press("id:team-emp-env-add-btn");
  expect(app.texts().join("\n")).toContain("PARITY_MODE=strict");
  await app.press("id:team-emp-archive-btn");
  await app.waitFor("id:team-emp-restore-btn");
  await app.press("id:team-emp-restore-btn");

  // 7b. Wave B: Pin Space, Create New Space popover, and Space Settings 6 sub-tabs
  await app.press("id:team-pin-space-btn");
  await app.press("id:team-new-space-btn");
  await app.waitFor("id:team-new-space-popover");
  await app.type("id:team-new-space-name", "Wave B Ops");
  await app.press("id:team-new-space-submit");
  expect(app.texts().join("\n")).toContain("Wave B Ops");

  await app.press("id:team-nav-settings");
  await app.waitFor("id:team-space-settings");
  await app.press("id:team-settings-save-general-btn");
  await app.waitFor("id:team-settings-saved-hint");
  await app.press("id:team-settings-tab-members");
  await app.waitFor("id:team-settings-members");
  await app.type("id:team-settings-member-add-input", "alice-dev");
  await app.press("id:team-settings-member-add-btn");
  expect(app.texts().join("\n")).toContain("alice-dev");

  await app.press("id:team-settings-tab-labels");
  await app.waitFor("id:team-settings-labels");
  await app.type("id:team-settings-label-name", "WaveB-Label");
  await app.press("id:team-settings-label-add-btn");
  expect(app.texts().join("\n")).toContain("WaveB-Label");

  await app.press("id:team-settings-tab-workflows");
  await app.waitFor("id:team-settings-workflows");
  await app.type("id:team-settings-status-name", "QA Review");
  await app.press("id:team-settings-status-add-btn");
  expect(app.texts().join("\n")).toContain("QA Review");

  await app.press("id:team-settings-tab-quick-actions");
  await app.waitFor("id:team-settings-quick-actions");
  await app.type("id:team-settings-qa-name", "Run Parity Gate");
  await app.type("id:team-settings-qa-prompt", "Execute full test suite and report results.");
  await app.press("id:team-settings-qa-add-btn");
  expect(app.texts().join("\n")).toContain("Run Parity Gate");

  await app.press("id:team-settings-tab-mcp");
  await app.waitFor("id:team-settings-mcp");
  await app.type("id:team-settings-mcp-name", "waveb-mcp");
  await app.press("id:team-settings-mcp-add-btn");
  expect(app.texts().join("\n")).toContain("waveb-mcp");

  await app.press("id:team-nav-employees");
  await app.waitFor("id:team-employees-list");
  await app.press("id:team-emp-chat-emp-codex");
  await app.waitFor("id:team-chat-view");

  await app.press("id:team-chat-pin-btn");
  await app.press("id:team-chat-regen-title-btn");
  expect(app.texts().join("\n")).toContain("智能主题摘要");
  await app.press("id:team-chat-read-btn");
  await app.type("id:team-chat-input", "请同步 Codex 适配进度");
  await app.press("id:team-chat-send-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("已收到指令"));

  // 8. About Diagnostics + Logout
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  await app.press("id:settings-tab-about");
  await app.waitFor("id:settings-diagnostics-card");
  await app.press("id:diagnostics-copy-btn");
  await app.press("id:diagnostics-upload-btn");
  await app.waitFor("id:diagnostics-upload-code");
  await app.press("id:settings-tab-account");
  await app.press("id:settings-logout-btn");
  await app.waitFor("id:login-view");
  expect(app.shows("id:app-shell")).toBe(false);
});

test("exercises all P1 depth workflows across Solo, Right Sidebar, Team, and Settings", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  await app.press("id:login-demo-btn");
  await app.waitFor("id:solo-workspace");

  // 1. Solo P1: AskUserQuestion Wizard (/ask), Plan Viewer (/plan), Sticky Todo (/todos), Branch Tree, Workdir Browse, Orca
  await app.type("id:solo-composer-input", "/ask");
  await app.press("id:solo-send-btn");
  await app.waitFor("id:solo-ask-wizard-card");
  await app.press("id:solo-ask-opt-0");
  await app.press("id:solo-ask-next-btn");
  await app.press("id:solo-ask-opt-0");
  await app.press("id:solo-ask-submit-btn");
  expect(app.shows("id:solo-ask-wizard-card")).toBe(false);

  await app.type("id:solo-composer-input", "/plan");
  await app.press("id:solo-send-btn");
  await app.waitFor("id:solo-plan-viewer-card");
  await app.press("id:solo-plan-mode-edit");
  expect(app.shows("id:solo-plan-editor")).toBe(true);
  await app.press("id:solo-plan-mode-expanded");
  await app.press("id:solo-plan-approve-btn");
  expect(app.shows("id:solo-plan-viewer-card")).toBe(false);

  await app.type("id:solo-composer-input", "/todos");
  await app.press("id:solo-send-btn");
  await app.waitFor("id:solo-sticky-todo-bar");
  await app.press("id:solo-sticky-todo-toggle");
  expect(app.shows("id:solo-sticky-todo-list")).toBe(true);

  await app.press("id:solo-branch-tree-btn");
  await app.waitFor("id:solo-branch-tree-modal");
  await app.press("id:solo-branch-tree-close");
  expect(app.shows("id:solo-branch-tree-modal")).toBe(false);

  await app.press("id:solo-workdir-browse-btn");
  await app.waitFor("id:solo-workdir-browse-view");
  await app.press("id:browse-back-chat-btn");
  await app.waitFor("id:solo-workspace");

  await app.press("id:rsb-tab-orca");
  await app.waitFor("id:orca-collab-panel");
  await app.press("id:orca-seed-demo-btn");
  await app.waitFor("id:orca-focused-worker-card");
  await app.type("id:orca-worker-msg-input", "Run wire check");
  await app.press("id:orca-worker-send-btn");
  expect(app.texts().join("\n")).toContain("Run wire check");

  // 2. Right Sidebar P1: Diff split + whitespace + commit box, Multi-tab Terminal, WebView Visual Commenting
  await app.press("id:rsb-tab-diff");
  await app.waitFor("id:right-sidebar-diff");
  await app.press("id:rsb-diff-layout-split");
  await app.press("id:rsb-diff-whitespace-btn");
  expect(app.shows("id:rsb-diff-commit-box")).toBe(true);
  await app.press("id:rsb-diff-commit-suggest");

  // Right sidebar maximize (upstream RightSidebarMaximize): fills the chat area, same button restores.
  await app.press("id:rsb-maximize-btn");
  expect(app.shows("id:right-sidebar")).toBe(true);
  await app.press("id:rsb-maximize-btn");
  expect(app.shows("id:solo-workspace")).toBe(true);

  // Terminal defaults to the bottom dock (upstream useTerminalDock DEFAULT_DOCK): no right sidebar tab there.
  expect(app.shows("id:rsb-tab-terminal")).toBe(false);
  await app.press("id:solo-terminal-toggle-btn");
  await app.waitFor("id:terminal-dock-bottom");
  await app.press("id:terminal-dock-add-tab");
  expect(app.shows("id:terminal-dock-tab-1")).toBe(true);
  // Move to the right sidebar: the strip unmounts, the sidebar shows the same two terminals.
  await app.press("id:terminal-dock-move-sidebar");
  await app.waitFor("id:rsb-terminal-dock");
  expect(app.shows("id:terminal-dock-bottom")).toBe(false);
  expect(app.shows("id:rsb-term-tab-1")).toBe(true);
  // And back to the bottom, then collapse it with its own hide button (terminals keep running).
  await app.press("id:rsb-term-dock-toggle");
  await app.waitFor("id:terminal-dock-bottom");
  expect(app.shows("id:rsb-tab-terminal")).toBe(false);
  await app.press("id:terminal-dock-hide-btn");
  expect(app.shows("id:terminal-dock-bottom")).toBe(false);
  await app.press("id:solo-terminal-toggle-btn");
  await app.waitFor("id:terminal-dock-tab-1");
  await app.press("id:terminal-dock-hide-btn");

  await app.press("id:rsb-tab-webview");
  await app.waitFor("id:right-sidebar-webview");
  await app.press("id:rsb-webview-annotate-btn");
  await app.waitFor("id:rsb-webview-comment-panel");
  await app.type("id:rsb-webview-selector-input", ".hero-btn");
  await app.type("id:rsb-webview-comment-input", "Increase contrast");
  await app.press("id:rsb-webview-pin-comment-btn");
  await app.waitFor("id:rsb-webview-comment-item-0");
  await app.press("id:rsb-webview-send-comments-btn");

  // 3. Team P1: Issue Timeline/Deliverables/Blockers, Gantt + Saved Views, Project Cloud Files, 12 Space Settings Tabs, Employee Workspace/Skills, Usage Errors
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-issue-detail");
  await app.waitFor("id:team-issue-p1-panel");
  await app.press("id:team-issue-p1-tab-deliverables");
  expect(app.shows("id:team-issue-deliverables-section")).toBe(true);
  await app.press("id:team-issue-p1-tab-blockers");
  expect(app.shows("id:team-issue-blockers-section")).toBe(true);
  await app.type("id:team-blocker-issues-input", "iss-102");
  await app.press("id:team-blocker-save-btn");

  await app.press("id:team-nav-issues");
  await app.waitFor("id:team-saved-views-bar");
  await app.press("id:team-saved-view-new-btn");
  await app.type("id:team-saved-view-name-input", "P1 Sprint View");
  await app.press("id:team-saved-view-save-submit");
  expect(app.texts().join("\n")).toContain("P1 Sprint View");
  await app.press("id:team-view-gantt");
  await app.waitFor("id:team-issues-gantt-view");
  await app.press("id:team-gantt-zoom-month");

  await app.press("id:team-nav-projects");
  await app.waitFor("id:team-projects-list");
  await app.press("id:team-project-detail-btn-proj-nsh");
  await app.waitFor("id:team-project-resources-proj-nsh");
  expect(app.shows("id:team-proj-res-kind-svn")).toBe(false);
  await app.type("id:team-proj-res-label-input", "Design Docs");
  await app.press("id:team-proj-res-add-btn");
  expect(app.texts().join("\n")).toContain("Design Docs");

  await app.press("id:team-nav-employees");
  await app.waitFor("id:team-employees-list");
  await app.press("id:team-emp-manage-emp-amadeus");
  await app.waitFor("id:team-emp-p1-panel-emp-amadeus");
  await app.press("id:team-emp-tab-workspace");
  await app.waitFor("id:team-emp-workspace-section");
  await app.waitFor("id:team-emp-ws-file-README.md");
  await app.press("id:team-emp-ws-file-README.md");

  await app.press("id:team-nav-usage");
  await app.waitFor("id:team-usage-subtab-errors");
  await app.press("id:team-usage-subtab-errors");
  await app.waitFor("id:team-usage-errors-panel");
  await app.press("id:team-errors-sort-rate");

  await app.press("id:team-nav-settings");
  await app.waitFor("id:team-space-settings");
  await app.press("id:team-settings-tab-members");
  expect(app.shows("id:team-share-link-onboarding-card")).toBe(true);
  await app.press("id:team-settings-tab-wakeups");
  expect(app.shows("id:team-settings-wakeups-tab")).toBe(true);
  await app.press("id:team-settings-tab-properties");
  expect(app.shows("id:team-settings-properties-tab")).toBe(true);
  await app.press("id:team-settings-tab-preferences");
  expect(app.shows("id:team-settings-preferences-tab")).toBe(true);
  await app.press("id:team-settings-tab-notifications");
  expect(app.shows("id:team-settings-notifications-tab")).toBe(true);
  await app.press("id:team-settings-tab-code");
  expect(app.shows("id:team-settings-code-tab")).toBe(true);

  // 4. Settings P1: Built-in Tools & Custom MCP, Interactive Keybinding Recorder, Help Assistant
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  await app.press("id:settings-tab-builtin-tools");
  await app.waitFor("id:settings-builtin-tools-p1");
  await app.waitFor("id:settings-custom-mcp-panel");
  await app.type("id:settings-mcp-name-input", "linear-mcp");
  await app.type("id:settings-mcp-url-input", "https://mcp.linear.app/mcp");
  await app.press("id:settings-mcp-add-btn");
  expect(app.shows("id:settings-mcp-row-custom_linear-mcp")).toBe(true);

  await app.press("id:settings-tab-shortcuts");
  await app.waitFor("id:settings-keybinding-recorder");
  await app.press("id:settings-shortcut-record-command-palette");
  await app.clear("id:settings-shortcut-input-command-palette");
  await app.type("id:settings-shortcut-input-command-palette", "Mod+Q");
  await app.press("id:settings-shortcut-save-command-palette");
  expect(app.shows("id:settings-shortcut-error")).toBe(true);
  await app.clear("id:settings-shortcut-input-command-palette");
  await app.type("id:settings-shortcut-input-command-palette", "Mod+Shift+K");
  await app.press("id:settings-shortcut-save-command-palette");
  expect(app.shows("id:settings-shortcut-error")).toBe(false);
  await app.press("id:settings-shortcuts-reset-all");

  await app.press("id:settings-tab-about");
  await app.waitFor("id:settings-help-changelog-panel");
  await app.type("id:settings-help-input", "如何使用快捷键？");
  await app.press("id:settings-help-ask-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("帮助指引"), { timeout: 3000 });
});

test("exercises P2 full wire & UI parity panels across Solo, Team, and Settings", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  await app.press("id:login-demo-btn");
  await app.waitFor("id:solo-workspace");

  // 1. Settings P2: Subscription Quotas + Personal/Node Usage, SSH Host Secret/Projects, Account Server Profile, About Feedback Tracker
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");

  await app.press("id:settings-tab-usage");
  await app.waitFor("id:settings-p2-usage-panel");
  await app.press("id:usage-p2-refresh-subs");
  expect(app.shows("id:usage-p2-claude-card")).toBe(true);
  expect(app.shows("id:usage-p2-codex-card")).toBe(true);
  await app.press("id:usage-scope-node");
  await app.waitFor("id:usage-node-quotas-table");
  await app.press("id:usage-days-7");

  await app.press("id:settings-tab-remote-control");
  await app.waitFor("id:settings-p2-ssh-tools");
  await app.press("id:ssh-p2-load-secret-btn");
  await app.waitFor("id:ssh-p2-secret-hint");
  await app.type("id:ssh-p2-dir-input", "/srv/p2-demo");
  await app.press("id:ssh-p2-add-proj-btn");

  await app.press("id:settings-tab-account");
  await app.waitFor("id:settings-p2-profile-card");
  await app.clear("id:settings-profile-display-name");
  await app.type("id:settings-profile-display-name", "Parity Lead");
  await app.press("id:settings-profile-save-btn");

  await app.press("id:settings-tab-about");
  await app.waitFor("id:settings-p2-feedback-tracker");
  await app.press("id:feedback-refresh-btn");
  await app.press("id:feedback-inspect-issue-btn");
  await app.waitFor("id:feedback-issue-detail-card");

  await app.press("id:settings-close-btn");

  // 2. Team P2: Inbox Archived P2, Issues Quick-Create + Facets/Runs, Employee Chat P2 Controls, Org P2 Controls
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-workspace");
  await app.press("id:team-nav-inbox");
  await app.waitFor("id:team-inbox-p2-panel");
  await app.press("id:inbox-p2-load-archived-btn");

  await app.press("id:team-nav-issues");
  await app.waitFor("id:team-issues-quick-create-bar");
  await app.type("id:team-quick-create-prompt", "Add contract test for inbox read");
  await app.press("id:team-quick-create-preview-btn");
  await app.waitFor("id:team-trigger-preview-hint");
  await app.press("id:team-space-runs-btn");

  await app.press("id:team-nav-employees");
  await app.waitFor("id:team-employees-list");
  await app.press("id:team-emp-manage-emp-amadeus");
  await app.waitFor("id:emp-p2-actions-emp-amadeus");
  await app.press("id:emp-p2-disk-usage-btn");
  await app.press("id:emp-p2-detail-btn");
  await app.type("id:emp-p2-draft-input", "Build Rust WASM auditor");
  await app.press("id:emp-p2-draft-send-btn");

  await app.press("id:team-emp-chat-emp-codex");
  await app.waitFor("id:team-chat-p2-controls");
  await app.press("id:chat-p2-pin-emp-btn");
  await app.press("id:chat-p2-expand-btn");
  await app.waitFor("id:chat-p2-expanded-drawer");
  await app.press("id:chat-p2-dismiss-fail-btn");

  await app.press("id:team-nav-settings");
  await app.waitFor("id:team-p2-space-controls");
  await app.press("id:space-p2-wf-brief-btn");
  await app.press("id:space-p2-wf-handoff-save-btn");
  await app.press("id:space-p2-guest-portal-btn");

  await app.press("id:team-nav-templates");
  await app.waitFor("id:team-p2-templates-controls");
  await app.press("id:tpl-p2-installs-btn");
});


