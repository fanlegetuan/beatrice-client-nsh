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

test("signs in against Control Plane HTTP + Node RPC + Team SSE", async () => {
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
      "POST https://node.test/rpc": {
        status: 200,
        body: {
          result: {
            workspaces: [{ name: "beatrice-ws" }],
          },
        },
      },
      "GET http://127.0.0.1:8000/team/v1/spaces": {
        status: 200,
        body: {
          spaces: [
            {
              id: "sp-1",
              name: "Engineering",
              slug: "eng",
              role: "owner",
              issue_prefix: "BEA",
            },
          ],
        },
      },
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
          assignee_name: "Allen",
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
      "POST http://127.0.0.1:8000/auth/logout": {
        status: 200,
        body: { ok: true },
      },
    },
  });

  await app.type("id:login-username", "allengl");
  await app.type("id:login-password", "secret-pass");
  await app.press("id:login-submit-btn");

  await app.waitFor("id:app-shell");
  expect(app.shows("id:solo-workspace")).toBe(true);
  expect(app.texts().join("\n")).toContain("beatrice-ws");

  const urls = app.requests().map((r) => `${r.method} ${r.url}`);
  expect(urls).toContain("POST http://127.0.0.1:8000/auth/login");
  expect(urls).toContain("POST https://node.test/rpc");
  expect(urls).toContain("GET http://127.0.0.1:8000/team/v1/spaces");
});

test("walks through Solo streaming, Mermaid, IME, Right Sidebar WebView modal guard, Settings, Team RichEditor, and Logout", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 800,
    platform: "windows",
  });

  // 1. Explicit Local Interactive Demo entry
  await app.press("id:login-demo-btn");
  await app.waitFor("id:solo-workspace");
  expect(app.shows("id:mermaid-diagram-card")).toBe(true);

  // 2. Solo tool call toggle & approval action
  await app.press("id:tool-toggle-tc-1");
  expect(app.texts().join("\n")).toContain("Utf8StreamDecoder verified");
  await app.press("id:solo-approve-btn");
  expect(app.shows("id:solo-approval-status")).toBe(true);
  expect(app.texts().join("\n")).toContain("已允许");

  // 3. IME composition indicator + Solo streaming message
  await app.compose("id:solo-composer-input", "nihao");
  expect(app.shows("id:solo-ime-indicator")).toBe(true);
  await app.compose("id:solo-composer-input", "");
  expect(app.shows("id:solo-ime-indicator")).toBe(false);

  await app.type("id:solo-composer-input", "验证中文流式输出");
  await app.press("id:solo-send-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("验证中文流式输出"), {
    timeout: 5000,
  });

  // 4. Right sidebar tabs + WebView modal z-order avoidance guard + Settings (theme, wallpaper, i18n)
  await app.press("id:rsb-tab-diff");
  expect(app.shows("id:right-sidebar-diff")).toBe(true);
  await app.press("id:rsb-tab-files");
  expect(app.shows("id:right-sidebar-files")).toBe(true);
  await app.press("id:rsb-tab-webview");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);

  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  expect(app.shows("id:webview-modal-hidden-notice")).toBe(true);
  expect(app.shows("id:right-sidebar-webview")).toBe(false);

  // Switch builtin theme & static wallpaper
  await app.press("id:theme-option-solarized-light");
  await app.press("id:wallpaper-mode-static");
  expect(app.shows("id:wallpaper-static-image")).toBe(true);

  // Language toggle zh-CN -> en-US -> zh-CN
  await app.press("id:settings-tab-language");
  await app.press("id:locale-en-btn");
  expect(app.texts().join("\n")).toContain("Settings");
  await app.press("id:locale-zh-btn");
  expect(app.texts().join("\n")).toContain("设置");

  // Close Settings -> embedded WebView restores
  await app.press("id:settings-close-btn");
  expect(app.shows("id:right-sidebar-webview")).toBe(true);
  expect(app.shows("id:webview-modal-hidden-notice")).toBe(false);

  // 5. Team mode navigation, Inbox issue switching, and RichEditor comment submit
  await app.press("id:mode-switch-team");
  await app.waitFor("id:team-workspace");
  expect(app.shows("id:team-nav-inbox")).toBe(true);
  expect(app.shows("id:team-nav-goals")).toBe(true);
  expect(app.shows("id:team-nav-employees")).toBe(true);

  await app.press("id:team-nav-goals");
  expect(app.shows("id:team-route-panel")).toBe(true);
  await app.press("id:team-nav-inbox");

  await app.press("id:team-inbox-item-iss-102");
  expect(app.texts().join("\n")).toContain("BEA-102");
  await app.press("id:team-inbox-item-iss-101");

  await app.press("id:team-comment-seed-btn");
  await app.press("id:team-comment-submit-btn");
  await app.waitUntil(
    () => app.texts().join("\n").includes("确认 Windows IME 与 RichEditor 验证通过"),
    { timeout: 3000 },
  );

  // 6. Logout back to Login screen
  await app.press("id:open-settings-btn");
  await app.waitFor("id:settings-dialog");
  await app.press("id:settings-tab-account");
  await app.press("id:settings-logout-btn");
  await app.waitFor("id:login-view");
  expect(app.shows("id:app-shell")).toBe(false);
});
