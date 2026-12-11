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

  // 2. Collapsible Thinking Card + ToolCall + Approval (Allow for session)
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

  // 3b. Workspace archive/files demo import
  await app.press("id:solo-import-ws-btn");
  await app.waitFor("id:solo-import-ws-name");
  await app.type("id:solo-import-ws-name", "demo-import-ws");
  await app.press("id:solo-import-ws-demo-btn");
  await app.waitFor("id:solo-ws-demo-import-ws");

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

  // 5. Right sidebar: Diff, Savepoints capture/preview/restore, Files mkdir, and WebView modal guard
  await app.press("id:rsb-tab-diff");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);
  await app.press("id:rsb-diff-staged-btn");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);

  await app.press("id:rsb-tab-savepoints");
  await app.waitFor("id:right-sidebar-savepoints");
  await app.type("id:savepoint-label-input", "M3 Before Refactor");
  await app.press("id:savepoint-capture-btn");
  expect(app.texts().join("\n")).toContain("M3 Before Refactor");

  await app.press("id:rsb-tab-files");
  await app.type("id:rsb-files-mkdir-input", "tmp-nsh-dir");
  await app.press("id:rsb-files-mkdir-btn");
  expect(app.shows("id:rsb-file-tmp-nsh-dir")).toBe(true);
  await app.press("id:rsb-file-src");
  await app.waitFor("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-protocol")).toBe(true);
  await app.press("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-App.tsx")).toBe(true);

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
  await app.press("id:settings-tab-personalization");
  expect(app.shows("id:settings-personalization-panel")).toBe(true);
  await app.press("id:settings-tab-shortcuts");
  expect(app.shows("id:settings-shortcuts-panel")).toBe(true);
  await app.press("id:settings-tab-builtin-tools");
  expect(app.shows("id:settings-builtin-tools-panel")).toBe(true);
  await app.press("id:settings-tab-about");
  expect(app.shows("id:settings-about-panel")).toBe(true);

  await app.type("id:settings-search-input", "ssh");
  expect(app.shows("id:settings-tab-remote-control")).toBe(true);
  await app.clear("id:settings-search-input");

  await app.press("id:settings-tab-providers");
  expect(app.shows("id:settings-providers-panel")).toBe(true);
  expect(app.texts().join("\n")).toContain("GPT-5.4 (Codex)");

  await app.press("id:settings-tab-remote-control");
  expect(app.shows("id:settings-ssh-panel")).toBe(true);
  expect(app.texts().join("\n")).toContain("dev-227");
  await app.press("id:ssh-test-dev-227");
  await app.waitFor("id:ssh-test-result");

  await app.press("id:settings-tab-usage");
  await app.waitFor("id:settings-usage-panel");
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

  // 7. Full Team M2/M3 Parity: Inbox, Pin, Multi-view Issues, RichEditor, Goals/Projects/Autopilots/Usage CRUD
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-workspace");
  await app.press("id:team-inbox-item-iss-102");
  expect(app.texts().join("\n")).toContain("BEA-102");
  await app.press("id:team-inbox-item-iss-101");
  await app.press("id:team-issue-pin-btn");
  expect(app.shows("id:team-pin-nav-iss-101")).toBe(true);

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
  await app.press("id:team-view-board");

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

  await app.press("id:team-nav-projects");
  await app.waitFor("id:team-projects-list");
  await app.type("id:team-new-project-name", "NSH Native Packaging");
  await app.press("id:team-new-project-submit");
  expect(app.texts().join("\n")).toContain("NSH Native Packaging");

  await app.press("id:team-nav-autopilots");
  await app.waitFor("id:team-autopilots-list");
  await app.type("id:team-new-autopilot-name", "Nightly NSH Check");
  await app.press("id:team-new-autopilot-submit");
  expect(app.texts().join("\n")).toContain("Nightly NSH Check");
  await app.press("id:autopilot-switch-ap-1");

  await app.press("id:team-nav-usage");
  await app.waitFor("id:team-usage-panel");
  expect(app.texts().join("\n")).toContain("Amadeus (数字员工)");

  await app.press("id:team-nav-squads");
  await app.waitFor("id:team-squads-list");
  expect(app.texts().join("\n")).toContain("Amadeus (数字员工)");

  await app.press("id:team-nav-skills");
  await app.waitFor("id:team-skills-panel");

  await app.press("id:team-nav-employees");
  await app.waitFor("id:team-employees-list");
  await app.press("id:team-emp-chat-emp-codex");
  await app.waitFor("id:team-chat-view");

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
