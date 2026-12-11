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
      "GET http://127.0.0.1:8000/team/v1/spaces/sp-1/projects": { status: 200, body: { projects: [] } },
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

  // Verify Team ADR-0030 catalog actor resolution (emp-1 -> "Amadeus Catalog Name", not stale name)
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-issue-detail");
  expect(app.texts().join("\n")).toContain("Amadeus Catalog Name");
});

test("walks through Solo M1 interactions, Right Sidebar FS navigation, WebView modal guard, AWB Settings, Team RichEditor, and Logout", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  // 1. Explicit Local Interactive Demo entry
  await app.press("id:login-demo-btn");
  await app.waitFor("id:solo-workspace");
  expect(app.shows("id:mermaid-diagram-card")).toBe(true);

  // 2. Collapsible Thinking Card + ToolCall + Approval (Allow for session)
  await app.press("id:thinking-toggle-msg-demo-a1");
  expect(app.shows("id:thinking-body-msg-demo-a1")).toBe(true);
  await app.press("id:tool-toggle-tc-1");
  expect(app.texts().join("\n")).toContain("Utf8StreamDecoder verified");
  await app.press("id:solo-approve-session-btn");
  expect(app.texts().join("\n")).toContain("本会话已自动允许");

  // 3. Create Workspace + Pin Session
  await app.type("id:solo-new-ws-input", "ws-new-nsh");
  await app.press("id:solo-new-ws-btn");
  expect(app.shows("id:solo-ws-ws-new-nsh")).toBe(true);
  await app.press("id:solo-ws-ws-beatrice");

  // 4. IME composition indicator + Solo streaming message
  await app.compose("id:solo-composer-input", "nihao");
  expect(app.shows("id:solo-ime-indicator")).toBe(true);
  await app.compose("id:solo-composer-input", "");
  expect(app.shows("id:solo-ime-indicator")).toBe(false);

  await app.type("id:solo-composer-input", "验证中文流式输出");
  await app.press("id:solo-send-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("验证中文流式输出"), {
    timeout: 5000,
  });

  // 5. Right sidebar: Diff staged/unstaged, Files nested navigation, and WebView modal guard
  await app.press("id:rsb-tab-diff");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);
  await app.press("id:rsb-diff-staged-btn");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);

  await app.press("id:rsb-tab-files");
  await app.press("id:rsb-file-src");
  await app.waitFor("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-protocol")).toBe(true);
  await app.press("id:rsb-files-up-btn");
  expect(app.shows("id:rsb-file-App.tsx")).toBe(true);

  await app.press("id:rsb-tab-webview");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);

  // 6. Settings Dialog: WebView hides, AWB tabs (providers / remote-control / usage / language), NO Cindy-hidden tabs
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  expect(app.shows("id:webview-modal-hidden-notice")).toBe(true);
  expect(app.shows("id:right-sidebar-webview")).toBe(false);
  expect(app.shows("id:settings-tab-im-bot")).toBe(false);
  expect(app.shows("id:settings-tab-voice-input")).toBe(false);
  expect(app.shows("id:settings-tab-billing")).toBe(false);

  await app.press("id:settings-tab-providers");
  expect(app.shows("id:settings-providers-panel")).toBe(true);
  expect(app.texts().join("\n")).toContain("GPT-5.4 (Codex)");

  await app.press("id:settings-tab-remote-control");
  expect(app.shows("id:settings-ssh-panel")).toBe(true);
  expect(app.texts().join("\n")).toContain("dev-227");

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

  // 7. Team mode + RichEditor comment post
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-workspace");
  await app.press("id:team-inbox-item-iss-102");
  expect(app.texts().join("\n")).toContain("BEA-102");
  await app.press("id:team-inbox-item-iss-101");

  await app.press("id:team-comment-seed-btn");
  await app.press("id:team-comment-submit-btn");
  await app.waitUntil(
    () => app.texts().join("\n").includes("确认 Windows IME 与 RichEditor 验证通过"),
    { timeout: 3000 },
  );

  // 8. Logout
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  await app.press("id:settings-tab-account");
  await app.press("id:settings-logout-btn");
  await app.waitFor("id:login-view");
  expect(app.shows("id:app-shell")).toBe(false);
});
