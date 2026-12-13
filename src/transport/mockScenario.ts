import type {
  AgentCapabilitiesSummary,
  AwbPluginItem,
  AwbSessionCredentials,
  AwbSkillItem,
  QuotaStatusInfo,
  ReviewEvidenceResult,
  SavepointEntry,
  SoloAutomationItem,
  SoloMessage,
  SoloSessionItem,
  SoloWorkspaceItem,
  SshHostItem,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamSpaceItem,
  TeamUsageOverview,
  WorkspaceFsEntry,
} from "./types";

/** Deterministic base timestamp for fixed visual-baseline Demo scenarios. */
export const DEMO_FIXED_TS = 1_797_000_000_000;

export const DEMO_CREDENTIALS: AwbSessionCredentials = {
  controlPlaneUrl: "https://demo.beatrice.local",
  userId: "usr-demo-1",
  username: "allengl",
  displayName: "Allen (Local Demo)",
  nodeId: "node-demo-01",
  nodeUrl: "https://node-demo.beatrice.local",
  nodeAccessToken: "demo-token",
  nodeExpiresAt: DEMO_FIXED_TS + 3600_000 * 24,
};

export const DEMO_WORKSPACES: SoloWorkspaceItem[] = [
  {
    id: "ws-beatrice",
    name: "beatrice-client-nsh",
    kind: "awb",
    rootUri: "awb://beatrice-client-nsh",
    updatedAt: DEMO_FIXED_TS,
  },
  {
    id: "ws-ssh-prod",
    name: "ssh://dev-227/srv/beatrice",
    kind: "ssh",
    rootUri: "ssh://dev-227/srv/beatrice",
    updatedAt: DEMO_FIXED_TS - 3600_000,
  },
];

export const DEMO_CAPABILITIES: Record<"claude-code" | "codex", AgentCapabilitiesSummary> = {
  "claude-code": {
    engine: "claude-code",
    defaultModel: "claude-sonnet-4-6",
    permissionModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
    hasFastMode: true,
    effortLevels: ["low", "medium", "high", "max"],
    authMode: "anthropic_gateway",
    availableModels: [
      {
        id: "claude-sonnet-4-6",
        label: "Claude Sonnet 4.6",
        engine: "claude-code",
        isDefault: true,
        supportsFastMode: true,
        effortLevels: ["low", "medium", "high"],
        defaultEffort: "medium",
        contextWindow: 1_000_000,
        icon: "claude",
        providerId: "awb-server",
        sortOrder: 1,
        description: "Balanced speed and code reasoning for everyday engineering",
        pricing: {
          currency: "USD",
          inputPerMtok: 3,
          outputPerMtok: 15,
          cacheReadPerMtok: 0.3,
          cacheCreatePerMtok: 3.75,
          effectiveInputPerMtok: 2.25,
          effectiveOutputPerMtok: 11.25,
          effectiveCacheReadPerMtok: 0.225,
          effectiveCacheCreatePerMtok: 2.8125,
        },
      },
      {
        id: "claude-opus-4-6",
        label: "Claude Opus 4.6",
        engine: "claude-code",
        supportsFastMode: true,
        effortLevels: ["low", "medium", "high", "max"],
        defaultEffort: "high",
        contextWindow: 1_000_000,
        icon: "claude",
        providerId: "awb-server",
        sortOrder: 2,
        description: "Flagship depth for multi-file architecture and hard debugging",
        pricing: {
          currency: "USD",
          inputPerMtok: 15,
          outputPerMtok: 75,
          cacheReadPerMtok: 1.5,
          cacheCreatePerMtok: 18.75,
        },
      },
      {
        id: "claude-haiku-4-5",
        label: "Claude Haiku 4.5",
        engine: "claude-code",
        effortLevels: ["low", "medium"],
        defaultEffort: "low",
        contextWindow: 200_000,
        icon: "claude",
        providerId: "awb-server",
        sortOrder: 3,
        description: "Fast lightweight helper for quick edits and summaries",
        pricing: {
          currency: "USD",
          inputPerMtok: 0,
          outputPerMtok: 0,
          free: true,
        },
      },
      {
        id: "gpt-5.4",
        label: "GPT-5.4",
        engine: "claude-code",
        supportsFastMode: false,
        effortLevels: ["low", "medium", "high"],
        defaultEffort: "medium",
        contextWindow: 1_000_000,
        icon: "codex",
        providerId: "awb-server",
        sortOrder: 4,
        description: "Cross-engine flagship available in both Claude Code and Codex",
        pricing: {
          currency: "USD",
          inputPerMtok: 2.5,
          outputPerMtok: 10,
          cacheReadPerMtok: 0.25,
        },
      },
    ],
  },
  codex: {
    engine: "codex",
    defaultModel: "gpt-5.4",
    permissionModes: ["default", "auto", "bypassPermissions"],
    hasFastMode: false,
    effortLevels: ["low", "medium", "high", "xhigh"],
    authMode: "openai_proxy",
    availableModels: [
      {
        id: "gpt-5.4",
        label: "GPT-5.4 (Codex)",
        engine: "codex",
        isDefault: true,
        effortLevels: ["low", "medium", "high", "xhigh"],
        defaultEffort: "medium",
        contextWindow: 272_000,
        icon: "codex",
        providerId: "awb-server",
        sortOrder: 4,
        description: "Cross-engine flagship available in both Claude Code and Codex",
        pricing: {
          currency: "USD",
          inputPerMtok: 2.5,
          outputPerMtok: 10,
          cacheReadPerMtok: 0.25,
        },
      },
      {
        id: "gpt-5.3-codex",
        label: "GPT-5.3 Codex",
        engine: "codex",
        effortLevels: ["medium", "high"],
        defaultEffort: "medium",
        contextWindow: 200_000,
        icon: "codex",
        providerId: "awb-server",
        sortOrder: 5,
        description: "Dedicated agentic coding model tuned for Codex runtime",
        pricing: {
          currency: "USD",
          inputPerMtok: 1.5,
          outputPerMtok: 2.5,
          cacheReadPerMtok: 0.15,
        },
      },
    ],
  },
};

export const DEMO_QUOTA: QuotaStatusInfo = {
  limit: 100,
  used: 18.4,
  resetsAt: DEMO_FIXED_TS + 86_400_000,
  exceeded: false,
};

export const DEMO_SSH_HOSTS: SshHostItem[] = [
  { id: "dev-227", host: "192.0.2.11", port: 22, user: "deploy", auth: "key" },
];

export const DEMO_REVIEW_EVIDENCE: ReviewEvidenceResult = {
  isGitRepo: true,
  dirty: true,
  branch: "main",
  stagedFiles: ["src/agent/codexRuntime.ts"],
  unstagedFiles: ["src/transport/wsAdapter.ts"],
  untrackedFiles: [],
  stagedDiff: `--- a/src/agent/codexRuntime.ts\n+++ b/src/agent/codexRuntime.ts\n@@ -1,2 +1,4 @@\n+// Codex /codex-app-server NDJSON runtime\n export function startCodexRuntime() {\n+  return { engine: "codex" };\n }`,
  unstagedDiff: `--- a/src/transport/wsAdapter.ts\n+++ b/src/transport/wsAdapter.ts\n@@ -10,2 +10,2 @@\n // Single outstanding read\n-const first = await conn.read();\n+let pendingRead = conn.read();`,
};

export const DEMO_FS_TREE: Record<string, WorkspaceFsEntry[]> = {
  "": [
    { name: "src", path: "src", type: "dir", size: 0 },
    { name: "ext", path: "ext", type: "dir", size: 0 },
    { name: "nsh.json", path: "nsh.json", type: "file", size: 240 },
    { name: "App.tsx", path: "App.tsx", type: "file", size: 1240 },
  ],
  src: [
    { name: "agent", path: "src/agent", type: "dir", size: 0 },
    { name: "protocol", path: "src/protocol", type: "dir", size: 0 },
    { name: "transport", path: "src/transport", type: "dir", size: 0 },
  ],
  "src/protocol": [
    { name: "awbProfile.ts", path: "src/protocol/awbProfile.ts", type: "file", size: 3200 },
    { name: "sessionModelStale.ts", path: "src/protocol/sessionModelStale.ts", type: "file", size: 1100 },
  ],
};

export const DEMO_FILE_CONTENTS: Record<string, string> = {
  "nsh.json": '{\n  "name": "Beatrice",\n  "id": "ai.beatrice.client",\n  "version": "0.1.0"\n}',
  "App.tsx": "// Beatrice NSH Desktop & Web Entry\nmount(() => <Window id=\"main\">{Root}</Window>);",
  "src/protocol/awbProfile.ts": "export const AWB_REMOTE_HOST_ID = \"awb\";\nexport function isAwbBackedSession(...) { ... }",
  "src/protocol/sessionModelStale.ts": "export function normalizeSessionModelId(raw) { ... }",
  "ext/beatrice-native/src/protocol.rs":
    "pub fn translate_codex_cwd(cwd: &str, root: &str) -> Result<String, String> {\n    Ok(format!(\"{root}/{}\", cwd.trim_start_matches(\"awb://\")))\n}\n",
  "docs/plan-m2.md": "# M2 Parity Plan\n\n- Markdown & Lightboxes\n- Inline Chips & RichAnswer\n",
};

export const DEMO_SESSIONS: SoloSessionItem[] = [
  {
    id: "sess-demo-1",
    workspaceId: "ws-beatrice",
    title: "NSH 架构与流式渲染验证",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    pinned: true,
    updatedAt: DEMO_FIXED_TS,
  },
  {
    id: "sess-demo-2",
    workspaceId: "ws-ssh-prod",
    title: "Codex 远端工作区路径映射",
    engine: "codex",
    model: "gpt-5.4",
    permissionMode: "acceptEdits",
    pinned: false,
    updatedAt: DEMO_FIXED_TS - 1_800_000,
  },
  {
    id: "sess-demo-long",
    workspaceId: "ws-beatrice",
    title: "长对话与多工具工作流验证",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "acceptEdits",
    pinned: false,
    updatedAt: DEMO_FIXED_TS - 3_600_000,
  },
  {
    id: "sess-demo-plan",
    workspaceId: "ws-beatrice",
    title: "计划审查与待办清单场景",
    engine: "claude-code",
    model: "claude-opus-4-6",
    permissionMode: "plan",
    pinned: false,
    updatedAt: DEMO_FIXED_TS - 5_400_000,
  },
  {
    id: "sess-demo-error",
    workspaceId: "ws-beatrice",
    title: "错误卡片与失败重试场景",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    pinned: false,
    updatedAt: DEMO_FIXED_TS - 7_200_000,
  },
];

export const DEMO_INITIAL_MESSAGES: SoloMessage[] = [
  {
    id: "msg-demo-u1",
    sessionId: "sess-demo-1",
    role: "user",
    content: "请总结 Beatrice 迁移到 NSH 混合架构后的核心链路，并验证中文排版、公式、表格与 Mermaid。",
    createdAt: DEMO_FIXED_TS - 60_000,
  },
  {
    id: "msg-demo-a1",
    sessionId: "sess-demo-1",
    role: "assistant",
    thinking:
      "1. 确认 `claude-code` (/cc-mgr) 与 `codex` (/codex-app-server) 双引擎事件格式均已统一映射到 `AgentEvent`。\n2. 核对 `awb://` 与 `ssh://` 路径翻译及 `/term` vs `/ssh-term`。",
    thinkingExpanded: false,
    content: [
      "## Beatrice NSH Phase 1 核心能力验证",
      "",
      "当前桌面端采用 **NSH 混合架构**（TSX UI + Rust `beatrice-native` 扩展），**涨幅：**100% 脱离 Electron/Chromium：",
      "",
      "| 模块 | 底层实现 | 状态 |",
      "|---|---|---|",
      "| 对话流 | `TextView` 原生流式 + CJK 友好排版 | 已就绪 |",
      "| Mermaid | `mermaid-rs-renderer` 纯 Rust SVG | 已就绪 |",
      "| 终端 | `Terminal` 直连 `/term` WS + CJK UTF-8 重组 | 已就绪 |",
      "| 团队富文本 | `RichEditor` (ProseMirror / Tiptap 内核) | 已就绪 |",
      "",
      "行内公式 $E = mc^2$ 与块级公式：",
      "",
      "$$",
      "L_{total} = \\sum_{i=1}^{n} \\alpha_i \\cdot \\Delta t_i",
      "$$",
      "",
      "```mermaid",
      "flowchart LR",
      "  A[Beatrice NSH] --> B[Control Plane HTTP/SSE]",
      "  A --> C[Execution Node WS]",
      "  C --> D[Claude / Codex / PTY]",
      "```",
      "",
      "```rust",
      "pub fn translate_codex_cwd(cwd: &str, root: &str) -> Result<String, String> {",
      "    Ok(format!(\"{root}/{}\", cwd.trim_start_matches(\"awb://\")))",
      "}",
      "```",
    ].join("\n"),
    toolCalls: [
      {
        id: "tc-1",
        name: "Read",
        summary: "ext/beatrice-native/src/protocol.rs",
        output: "is_unauthorized_ws_payload + translate_codex_cwd + Utf8StreamDecoder verified (7/7 tests passed).",
        expanded: false,
      },
    ],
    approval: {
      id: "apr-1",
      toolName: "Bash",
      commandOrPath: "cargo test --manifest-path ext/beatrice-native/Cargo.toml",
      reason: "验证协议帧与 SQLite 本地持久化单元测试",
      status: "pending",
    },
    usage: {
      inputTokens: 1240,
      outputTokens: 380,
      costUsd: 0.02,
    },
    createdAt: DEMO_FIXED_TS - 30_000,
    completedAt: DEMO_FIXED_TS - 18_000,
  },
  // --- sess-demo-long: 5-turn deterministic visual baseline (nav rail, multi-tool work group, diff, table) ---
  {
    id: "msg-long-u1",
    sessionId: "sess-demo-long",
    role: "user",
    content: "检查 `src/theme/scale.ts` 和 `src/theme/elevation.ts` 是否与上游 DS-8 设计令牌完全一致。",
    createdAt: DEMO_FIXED_TS - 300_000,
  },
  {
    id: "msg-long-a1",
    sessionId: "sess-demo-long",
    role: "assistant",
    thinking: "逐一核对字号、圆角、间距与阴影令牌是否全部映射到上游 Tailwind 配置。",
    thinkingExpanded: false,
    toolCalls: [
      { id: "tc-long-1", name: "Read", summary: "src/theme/scale.ts", output: "FONT / RADIUS / SPACE / MOTION verified.", expanded: false },
      { id: "tc-long-2", name: "Grep", summary: "shadow-menu in src/theme/", output: "src/theme/elevation.ts:17", expanded: false },
    ],
    content: "已核对完毕：`FONT`、`RADIUS`、`SPACE` 与 `MOTION` 与上游 `tailwind.config.ts` 保持 1:1 映射。",
    createdAt: DEMO_FIXED_TS - 290_000,
    completedAt: DEMO_FIXED_TS - 282_000,
  },
  {
    id: "msg-long-u2",
    sessionId: "sess-demo-long",
    role: "user",
    content: "把终端停靠逻辑抽成纯函数模型并补齐 `scrollFollow` 边界单测。",
    createdAt: DEMO_FIXED_TS - 240_000,
  },
  {
    id: "msg-long-a2",
    sessionId: "sess-demo-long",
    role: "assistant",
    toolCalls: [
      {
        id: "tc-long-3",
        name: "Edit",
        summary: "src/features/solo/scrollFollowModel.ts",
        output: "@@ -12,4 +12,6 @@\n-export const NEAR_BOTTOM_PX = 80;\n+export const NEAR_BOTTOM_PX = 100;\n+export const JUMP_DOWN_IDLE_MS = 2000;",
        expanded: false,
      },
      {
        id: "tc-long-4",
        name: "Bash",
        summary: "nsh test src/protocol/scrollFollow.test.ts",
        output: "ok 1 - scroll follow: near-bottom hysteresis and jump-to-bottom chip actions\nexit code 0",
        expanded: false,
      },
    ],
    content: [
      "已更新滞回阈值与 2s 空闲隐藏计时，关键变更如下：",
      "",
      "```diff",
      "--- a/src/features/solo/scrollFollowModel.ts",
      "+++ b/src/features/solo/scrollFollowModel.ts",
      "@@ -12,2 +12,3 @@",
      "-export const NEAR_BOTTOM_PX = 80;",
      "+export const NEAR_BOTTOM_PX = 100;",
      "+export const JUMP_DOWN_IDLE_MS = 2000;",
      "```",
    ].join("\n"),
    createdAt: DEMO_FIXED_TS - 230_000,
    completedAt: DEMO_FIXED_TS - 216_000,
  },
  {
    id: "msg-long-u3",
    sessionId: "sess-demo-long",
    role: "user",
    content: "整理一份三档窗口宽度的验收矩阵表格。",
    createdAt: DEMO_FIXED_TS - 180_000,
  },
  {
    id: "msg-long-a3",
    sessionId: "sess-demo-long",
    role: "assistant",
    content: [
      "| 视口规格 | 侧栏形态 | 导航轨 | 右侧栏 |",
      "|---|---|---|---|",
      "| 1440×900 | 展开 248px | 显示 | 默认打开 |",
      "| 1024×768 | 展开 220px | 依留白判定 | 可切换 |",
      "| 820×768 | Rail 78px | 自动隐藏 | 折叠优先 |",
    ].join("\n"),
    createdAt: DEMO_FIXED_TS - 170_000,
    completedAt: DEMO_FIXED_TS - 165_000,
  },
  {
    id: "msg-long-u4",
    sessionId: "sess-demo-long",
    role: "user",
    content: "确认 `parity-audit.mjs` 的组件覆盖率统计是否排除了 AWB 隐藏项？",
    createdAt: DEMO_FIXED_TS - 120_000,
  },
  {
    id: "msg-long-a4",
    sessionId: "sess-demo-long",
    role: "assistant",
    content: "是的，`excluded` 与 `deferred` 条目不计入 `inScope` 分母，同时会校验所有上游路径真实存在。",
    createdAt: DEMO_FIXED_TS - 110_000,
    completedAt: DEMO_FIXED_TS - 106_000,
  },
  {
    id: "msg-long-u5",
    sessionId: "sess-demo-long",
    role: "user",
    content: "很好，继续下一批消息流组件对齐。",
    createdAt: DEMO_FIXED_TS - 60_000,
  },
  {
    id: "msg-long-a5",
    sessionId: "sess-demo-long",
    role: "assistant",
    content: "收到，接下来按 M2 顺序推进 Markdown 渲染增强、导航轨与新消息指示胶囊、用户消息编辑与引用。",
    createdAt: DEMO_FIXED_TS - 50_000,
    completedAt: DEMO_FIXED_TS - 47_000,
  },
  // --- sess-demo-plan: Plan review + sticky Todo + InlinePlan + AgentTask + GeneratedFiles + Handoff ---
  {
    id: "msg-plan-u1",
    sessionId: "sess-demo-plan",
    role: "user",
    content:
      "请先规划 M2 消息流对齐方案，列出分批计划后再执行。参考 [长对话验证](beatrice://session/sess-demo-long) · beatrice://settings-link/computer-use · https://docs.example.com/m2-spec",
    agentReferences: [
      {
        kind: "browser-tab",
        start: 0,
        end: 0,
        href: "https://docs.example.com/m2-spec",
        tabId: "tab-demo-1",
        title: "M2 Parity Spec",
        url: "https://docs.example.com/m2-spec",
      },
      {
        kind: "project",
        start: 0,
        end: 0,
        href: "beatrice://project/awb%3A%2F%2Fbeatrice-client-nsh",
        name: "beatrice-client-nsh",
        workingDir: "awb://beatrice-client-nsh",
      },
    ],
    createdAt: DEMO_FIXED_TS - 90_000,
  },
  {
    id: "msg-plan-a1",
    sessionId: "sess-demo-plan",
    role: "assistant",
    content: [
      "已整理分批实施计划并提交审批，请查看下方计划卡、任务卡与本轮产出文件。",
      "",
      "```cindy-ui",
      JSON.stringify({
        seq: 1,
        op: "create",
        id: "m2-summary",
        kind: "stack",
        props: {
          children: [
            {
              id: "m2-tabs",
              kind: "tabs",
              props: { bind: "activeTab", default: "tab-overview" },
              children: [
                {
                  id: "tab-overview",
                  kind: "stack",
                  props: { label: "概览" },
                  children: [
                    { id: "stat-batches", kind: "stat", props: { label: "M2 批次进度", value: "6 / 6" } },
                    { id: "chk-audit", kind: "check", props: { bind: "auditReady", label: "开启独立 Maker-Checker 审计", default: true } },
                  ],
                },
                {
                  id: "tab-metrics",
                  kind: "stack",
                  props: { label: "指标" },
                  children: [
                    {
                      id: "chart-m2",
                      kind: "chart",
                      props: {
                        label: "各批次组件数",
                        data: [
                          { label: "Markdown", value: 6 },
                          { label: "Nav", value: 5 },
                          { label: "Cards", value: 11 },
                          { label: "Media+Rich", value: 14 },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      }),
      "```",
    ].join("\n"),
    inlinePlanTodos: [
      { id: "demo-todo-1", content: "盘点上游 components/chat 目标组件并写入 manifest", status: "completed" },
      { id: "demo-todo-2", content: "实现 MarkdownDiffBlock 与 MarkdownTable 展开弹窗", status: "completed" },
      { id: "demo-todo-3", content: "接入 MessageNavRail 与 NewMessageIndicator", status: "in_progress" },
      { id: "demo-todo-4", content: "完成独立只读 Maker-Checker 审计与门禁验证", status: "pending" },
    ],
    agentTasks: [
      {
        taskId: "task-demo-sub-1",
        provider: "claude-code",
        taskType: "local_agent",
        status: "running",
        title: "核对 M2 卡片族令牌与交互状态",
        model: "claude-haiku-4-5-20251001",
        reasoningEffort: "high",
        usage: { totalTokens: 12400, toolUses: 5, durationMs: 14500 },
      },
      {
        taskId: "task-demo-wf-1",
        provider: "codex",
        taskType: "local_workflow",
        status: "completed",
        workflowName: "Parity Gate Verification",
        usage: { totalTokens: 8900, toolUses: 3, durationMs: 28000 },
        workflowProgress: [
          { type: "workflow_agent", state: "done", label: "nsh-check", phaseTitle: "Static Checks" },
          { type: "workflow_agent", state: "done", label: "nsh-test", phaseTitle: "Test Suite" },
          { type: "workflow_agent", state: "done", label: "parity-audit", phaseTitle: "Audit" },
        ],
      },
    ],
    generatedFiles: [
      { path: "src/protocol/awbProfile.ts", name: "awbProfile.ts", source: "tool", ready: true },
      { path: "src/protocol/sessionModelStale.ts", name: "sessionModelStale.ts", source: "tool", ready: true },
      { path: "App.tsx", name: "App.tsx", source: "tool", ready: true },
      { path: "nsh.json", name: "nsh.json", source: "tool", ready: true },
      { path: "docs/plan-m2.md", name: "plan-m2.md", source: "tool", ready: true },
      { path: "docs/summary.csv", name: "summary.csv", source: "tool", ready: true },
      { path: "docs/report-extra.txt", name: "report-extra.txt", source: "tool", ready: true },
    ],
    mediaItems: [
      {
        id: "demo-img-1",
        kind: "image",
        src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='180'%3E%3Crect width='320' height='180' fill='%232563eb'/%3E%3Ctext x='24' y='96' fill='white' font-size='20'%3EBeatrice Preview%3C/text%3E%3C/svg%3E",
        filename: "architecture-preview.svg",
        variant: "tool-output",
      },
      {
        id: "demo-audio-1",
        kind: "audio",
        track: {
          audioUrl: "https://media.example.com/beatrice-theme.mp3",
          title: "Ambient Focus Loop",
          tags: "ambient, warm synth, lo-fi coding session",
          durationSeconds: 175,
        },
      },
      {
        id: "demo-site-1",
        kind: "video-site",
        src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s",
        title: "Beatrice Walkthrough",
      },
    ],
    createdAt: DEMO_FIXED_TS - 80_000,
    completedAt: DEMO_FIXED_TS - 75_000,
  },
  {
    id: "msg-plan-handoff-1",
    sessionId: "sess-demo-plan",
    role: "assistant",
    content: "",
    handoff: {
      sessionId: "sess-demo-long",
      title: "长对话与多工具工作流验证",
      wake: "resumed",
      lastActive: new Date(DEMO_FIXED_TS - 300_000).toISOString(),
      dispatcherSessionId: "sess-demo-plan",
      dispatcherTitle: "计划审查与待办清单场景",
    },
    createdAt: DEMO_FIXED_TS - 74_000,
  },
  // --- sess-demo-error: Failed turn + retry banner scenario ---
  {
    id: "msg-err-u1",
    sessionId: "sess-demo-error",
    role: "user",
    content: "连接远端执行节点并同步最新工作区快照。",
    createdAt: DEMO_FIXED_TS - 70_000,
  },
  {
    id: "msg-err-a1",
    sessionId: "sess-demo-error",
    role: "assistant",
    content: "",
    errorRecord: {
      rawMessage:
        'API Error: 504 {"error":{"message":"504 Gateway Timeout while syncing snapshot. Check service health at https://status.example.com/incident/42 (Authorization: Bearer sk-demo-secret-12345678)."}}',
      reason: "turn-failed",
      kind: "reply-error",
      dismissed: true,
    },
    createdAt: DEMO_FIXED_TS - 65_000,
  },
];

export const DEMO_PENDING_PLAN_TEXT = [
  "# M2 消息流对齐计划",
  "",
  "## 1. Markdown 渲染增强",
  "- GFM 表格展开大窗（排序 / 筛选 / 复制 Markdown & CSV）",
  "- Fenced `diff` 行号与增删色块渲染（`MarkdownDiffBlock`）",
  "- Mermaid 源码/图表切换与复制源码",
  "",
  "## 2. 对话流导航",
  "- 左缘提问导航轨（`MessageNavRail`）",
  "- 底部未读新消息胶囊（`NewMessageIndicator`）",
  "- 右上角上一条提问按钮栈（`TopRightChipStack` + `PrevMessageJumpChip`）",
].join("\n");

export const DEMO_PLAN_TODOS = [
  { id: "demo-todo-1", content: "盘点上游 components/chat 目标组件并写入 manifest", status: "completed" as const },
  { id: "demo-todo-2", content: "实现 MarkdownDiffBlock 与 MarkdownTable 展开弹窗", status: "completed" as const },
  { id: "demo-todo-3", content: "接入 MessageNavRail 与 NewMessageIndicator", status: "in_progress" as const },
  { id: "demo-todo-4", content: "完成独立只读 Maker-Checker 审计与门禁验证", status: "pending" as const },
];

export const DEMO_ERROR_RETRY_TEXT = "连接远端执行节点并同步最新工作区快照。";

export const DEMO_STREAM_REPLY = [
  "### 流式回复已接入 `TextView`",
  "",
  "这条消息按真实 AI 流式分片逐字推送，验证：**未闭合的加粗**、行内代码 `beatrice-native`、公式 $\\sqrt{a^2 + b^2}$ 与表格：",
  "",
  "| 验证项 | 说明 |",
  "|---|---|",
  "| 中文输入法 | 输入框 `onCompositionChange` 实时指示 |",
  "| Rust 扩展 | Mermaid 图表由 Rust 直接出 SVG |",
  "",
  "> [!TIP]",
  "> 右侧栏可切换 **终端 / 变更 Diff / 文件 / 浏览器 WebView**，打开「设置」弹窗时会自动隐藏原生 WebView 以避免 Windows 遮挡。",
].join("\n");

export const DEMO_DIFF_OLD = `export function connectNodeSocket(url: string, token: string) {
  // Legacy Electron ws transport
  return new WebSocket(url);
}`;

export const DEMO_DIFF_NEW = `import websocket from "websocket";
import { Protocol } from "beatrice-native";

export async function connectNodeSocket(url: string, token: string) {
  const conn = await websocket.connect(url, {
    headers: { Authorization: \`Bearer \${token}\` },
  });
  return { conn, checkKick: Protocol.isUnauthorizedWsPayload };
}`;

export const DEMO_FILES = [
  { name: "nsh.json", path: "nsh.json", kind: "file", preview: "Beatrice NSH App manifest (id: ai.beatrice.client)" },
  { name: "App.tsx", path: "App.tsx", kind: "file", preview: "Root Window + ErrorBoundary + Auth Gate" },
  { name: "ext/beatrice-native/src/lib.rs", path: "ext/beatrice-native/src/lib.rs", kind: "file", preview: "Protocol + Mermaid + Utf8FrameDecoder + BeatriceStore" },
  { name: "src/theme/generated-themes.ts", path: "src/theme/generated-themes.ts", kind: "file", preview: "11 builtin Beatrice themes synced from design-tokens" },
  { name: "tools/dev-proxy/proxy.mjs", path: "tools/dev-proxy/proxy.mjs", kind: "file", preview: "WSL HTTP + SSE + WebSocket Bearer proxy" },
];

export const DEMO_TEAM_SPACES: TeamSpaceItem[] = [
  {
    id: "space-eng",
    name: "Beatrice 核心研发",
    slug: "beatrice-eng",
    role: "owner",
    issue_prefix: "BEA",
  },
];

export const DEMO_TEAM_INBOX: TeamInboxEntry[] = [
  {
    id: "inb-1",
    issue_id: "iss-101",
    identifier: "BEA-101",
    title: "验证 NSH 客户端 Windows 中文 IME 与 WebView2 弹窗避让",
    status_name: "In Progress",
    priority: "high",
    unread: true,
    summary: "Phase 1 Go/No-Go 实机验收项，需确认微软拼音、RichEditor 与右侧栏 WebView 表现。",
    updated_at: "2 分钟前",
    can_unsubscribe_archive: true,
  },
  {
    id: "inb-2",
    issue_id: "iss-102",
    identifier: "BEA-102",
    title: "同步 11 套内置主题与 Umineko 动态壁纸到 NSH 壳",
    status_name: "In Review",
    priority: "medium",
    unread: false,
    summary: "通过 tools/sync-tokens/sync.mjs 生成全部语义色板并支持实时切换。",
    updated_at: "18 分钟前",
    can_unsubscribe_archive: true,
  },
];

export const DEMO_TEAM_ISSUES: Record<string, TeamIssueDetail> = {
  "iss-101": {
    id: "iss-101",
    space_id: "space-eng",
    identifier: "BEA-101",
    title: "验证 NSH 客户端 Windows 中文 IME 与 WebView2 弹窗避让",
    description:
      "## 验收目标\n\n1. 在 **Windows 原生窗口** 测试微软拼音 / 搜狗在 `Input`、`RichEditor`、`Terminal` 中的组合态输入。\n2. 打开全局设置弹窗时，右侧栏 `WebView` 必须自动隐藏避免压住弹窗。",
    status_name: "In Progress",
    priority: "high",
    assignee_name: "Allen",
    updated_at: "2 分钟前",
    comments: [
      {
        id: "c-1",
        issue_id: "iss-101",
        author_name: "Amadeus (数字员工)",
        author_type: "employee",
        content: "已完成 Rust `beatrice-native` 7 项协议与存储测试，请用下方 `RichEditor` 补充实机反馈。",
        created_at: "5 分钟前",
      },
    ],
  },
  "iss-102": {
    id: "iss-102",
    space_id: "space-eng",
    identifier: "BEA-102",
    title: "同步 11 套内置主题与 Umineko 动态壁纸到 NSH 壳",
    description: "已通过 `tools/sync-tokens/sync.mjs` 全量导出 11 套主题并验证 Hex 色值。",
    status_name: "In Review",
    priority: "medium",
    assignee_name: "Allen",
    updated_at: "18 分钟前",
    comments: [
      {
        id: "c-2",
        issue_id: "iss-102",
        author_name: "Allen",
        author_type: "member",
        content: "可在右上角「设置 → 外观与壁纸」即时切换 Cindy Dark、Solarized Light 与静态/动态壁纸。",
        created_at: "12 分钟前",
      },
    ],
  },
  "iss-103": {
    id: "iss-103",
    space_id: "space-eng",
    identifier: "BEA-103",
    title: "完成 Codex /codex-app-server 反向审批接入",
    description: "对齐 `item/commandExecution/requestApproval` 与 `item/fileChange/requestApproval`。",
    status_name: "Open",
    priority: "urgent",
    assignee_id: "emp-codex",
    assignee_type: "employee",
    assignee_name: "Codex Worker",
    updated_at: "1 小时前",
    comments: [],
  },
};

export const DEMO_TEAM_CATALOG = {
  members: [
    { id: "usr-demo-1", name: "allengl", display_name: "Allen (Local Demo)", role: "owner" },
  ],
  employees: [
    { id: "emp-amadeus", name: "amadeus", display_name: "Amadeus (数字员工)", role: "architect" },
    { id: "emp-codex", name: "codex-worker", display_name: "Codex Worker", role: "engineer" },
  ],
  squads: [
    { id: "sq-core", name: "Beatrice NSH 核心小队", member_ids: ["emp-amadeus", "emp-codex"] },
  ],
  statuses: [
    { id: "st-open", name: "Open", category: "unstarted" },
    { id: "st-prog", name: "In Progress", category: "started" },
    { id: "st-rev", name: "In Review", category: "started" },
    { id: "st-done", name: "Done", category: "completed" },
  ],
  labels: [
    { id: "lbl-nsh", name: "NSH", color: "#3b82f6" },
    { id: "lbl-ime", name: "Windows-IME", color: "#f59e0b" },
  ],
  projects: [{ id: "proj-nsh", name: "Beatrice NSH Desktop", status: "active" }],
};

export const DEMO_SPACE_ISSUES = [
  {
    id: "iss-101",
    space_id: "space-eng",
    identifier: "BEA-101",
    title: "验证 NSH 客户端 Windows 中文 IME 与 WebView2 弹窗避让",
    description: "在 Windows 原生窗口测试微软拼音 / 搜狗组合输入，并确保模态弹窗打开时 WebView2 自动避让。",
    status_key: "in_progress",
    status_name: "In Progress",
    status_category: "started",
    priority: "high" as const,
    assignee_id: "usr-demo-1",
    assignee_type: "member" as const,
    assignee_name: "Allen (Local Demo)",
    creator_id: "usr-demo-1",
    creator_type: "member" as const,
    project_id: "proj-nsh",
    label_ids: ["lbl-nsh", "lbl-ime"],
    start_date: "2026-12-10",
    due_date: "2026-12-18",
    created_at: "2026-12-09T09:00:00Z",
    updated_at: "2 分钟前",
    position: 1,
    child_progress: { done: 2, total: 3 },
  },
  {
    id: "iss-102",
    space_id: "space-eng",
    identifier: "BEA-102",
    title: "同步 11 套内置主题与 Umineko 动态壁纸到 NSH 壳",
    description: "通过 sync.mjs 导出全部 519 个语义色令牌并支持运行时即时切换。",
    status_key: "in_review",
    status_name: "In Review",
    status_category: "started",
    priority: "medium" as const,
    assignee_id: "usr-demo-1",
    assignee_type: "member" as const,
    assignee_name: "Allen (Local Demo)",
    creator_id: "usr-demo-1",
    creator_type: "member" as const,
    project_id: "proj-nsh",
    label_ids: ["lbl-nsh"],
    start_date: "2026-12-08",
    due_date: "2026-12-15",
    created_at: "2026-12-08T10:30:00Z",
    updated_at: "18 分钟前",
    position: 2,
  },
  {
    id: "iss-103",
    space_id: "space-eng",
    identifier: "BEA-103",
    title: "完成 Codex /codex-app-server 反向审批接入",
    description: "对齐 item/commandExecution/requestApproval 与 item/fileChange/requestApproval。",
    status_key: "todo",
    status_name: "Open",
    status_category: "unstarted",
    priority: "urgent" as const,
    assignee_id: "emp-codex",
    assignee_type: "employee" as const,
    assignee_name: "Codex Worker",
    creator_id: "usr-demo-1",
    creator_type: "member" as const,
    project_id: "proj-nsh",
    label_ids: ["lbl-nsh"],
    created_at: "2026-12-11T08:00:00Z",
    updated_at: "1 小时前",
    position: 3,
  },
];

export const DEMO_TEAM_GOALS = [
  {
    id: "goal-1",
    title: "完成 Beatrice Electron → Native Shell 全业务迁移",
    status: "active" as const,
    progress: 68,
    owner_name: "Amadeus (数字员工)",
    owner_type: "employee" as const,
    owner_id: "emp-amadeus",
    summary: "已打通控制面登录、双引擎流式运行时、右侧栏与 Team 全视图。",
    paused: false,
    situation: null,
    evaluated: { met: 3, total: 5 },
    due_date: "2026-12-31",
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-12T08:00:00Z",
  },
];

export const DEMO_TEAM_PROJECTS = [
  {
    id: "proj-nsh",
    name: "Beatrice NSH Desktop",
    status: "in_progress",
    priority: "high" as const,
    lead_name: "Allen (Local Demo)",
    lead_type: "member" as const,
    lead_id: "usr-demo-1",
    visibility: "workspace" as const,
    open_issues: 3,
    issue_count: 12,
    done_count: 9,
    cancelled_count: 0,
    resource_count: 2,
    start_date: "2026-11-15",
    due_date: "2026-12-30",
    created_at: "2026-11-15T09:00:00Z",
    last_activity_at: "2026-12-12T09:30:00Z",
    archived_at: null,
    summary: "基于 GPUI + TSX 的跨平台轻量化客户端（保持服务端 0 改动）。",
  },
];

export const DEMO_TEAM_AUTOPILOTS = [
  {
    id: "ap-1",
    name: "每日验收用例巡检",
    schedule: "0 9 * * *",
    enabled: true,
    status: "active" as const,
    execution_mode: "create_issue" as const,
    assignee_type: "employee" as const,
    assignee_id: "emp-amadeus",
    creator_id: "usr-demo-1",
    creator_name: "Allen (Local Demo)",
    trigger_kinds: ["schedule" as const],
    last_run_at: "2026-12-12T01:00:00Z",
    next_run_at: "2026-12-13T01:00:00Z",
    last_run_status: "succeeded",
    last_run_issue_id: "iss-101",
    last_run_failure_reason: null,
    last_run_active: false,
    created_at: "2026-12-01T09:00:00Z",
    can_write: true,
    employee_name: "Amadeus (数字员工)",
  },
];

export const DEMO_TEAM_EMPLOYEES = [
  {
    id: "emp-amadeus",
    name: "amadeus",
    display_name: "Amadeus (数字员工)",
    engine: "claude-code" as const,
    model: "claude-sonnet-4-6",
    role: "全栈架构师",
    description: "负责架构评审、任务拆解与团队全栈协作推进。",
    instructions: "你是团队空间的架构数字员工，回复简洁清晰，优先给出可执行方案。",
    effort: "medium",
    status: "online" as const,
    number: 1,
    owner_id: "usr-demo-1",
    owner_name: "Allen (Local Demo)",
    is_owner: true,
    can_manage: true,
    can_invoke: true,
    is_space_admin: true,
    access: "space" as const,
    max_concurrent: 6,
    memory_enabled: true,
    ssh_enabled: true,
    docs_enabled: true,
    host_enabled: false,
    allow_manage_employees: true,
    system_key: "beatrice" as const,
    starters: [
      { label: "拆解本周研发目标", prompt: "请帮我把当前团队空间的目标拆解为 3 条可执行任务。" },
      { label: "审查最新架构变更", prompt: "请梳理最近一次 NSH 客户端迁移改动并指出潜在风险。" },
    ],
    archived_at: null,
    created_at: "2026-12-01T09:00:00Z",
    updated_at: "2026-12-12T09:00:00Z",
  },
  {
    id: "emp-codex",
    name: "codex-worker",
    display_name: "Codex Worker",
    engine: "codex" as const,
    model: "gpt-5.4",
    role: "协议与测试工程师",
    description: "专注协议契约测试、边界验证与双引擎回归。",
    instructions: "修改代码前先核对 wire 契约并补充单测覆盖。",
    effort: "high",
    status: "idle" as const,
    number: 2,
    owner_id: "usr-demo-1",
    owner_name: "Allen (Local Demo)",
    is_owner: true,
    can_manage: true,
    can_invoke: true,
    is_space_admin: true,
    access: "space" as const,
    max_concurrent: 4,
    memory_enabled: true,
    ssh_enabled: true,
    docs_enabled: true,
    host_enabled: false,
    allow_manage_employees: false,
    system_key: null,
    starters: [],
    archived_at: null,
    created_at: "2026-12-04T11:30:00Z",
    updated_at: "2026-12-12T08:30:00Z",
  },
];

export const DEMO_TEAM_SQUADS = [
  {
    id: "sq-core",
    name: "Beatrice NSH 核心小队",
    description: "协同负责双引擎适配、UI 迁入与自动化测试。",
    member_ids: ["emp-amadeus", "emp-codex"],
    leader_id: "emp-amadeus",
    leader_name: "Amadeus (数字员工)",
    creator_id: "usr-demo-1",
    creator_name: "Allen (Local Demo)",
    member_count: 2,
    archived_at: null,
    created_at: "2026-12-01T10:00:00Z",
  },
];

export const DEMO_TEAM_SKILLS = [
  {
    id: "sk-1",
    name: "beatrice-desktop-drive",
    description: "桌面客户端交互式 UI 走查与截图验证规范。",
    content: "## beatrice-desktop-drive\n\n使用 Playwright / 无头 `nsh test` 验证端到端交互、键盘焦点与遮挡保护。",
    version: 2,
    origin: { type: "github" as const, source_url: "https://github.com/fanlegetuan/beatrice-skills" },
    created_by: "usr-demo-1",
    created_by_name: "Allen (Local Demo)",
    created_at: "2026-12-02T08:00:00Z",
    employee_count: 1,
    can_manage: true,
    labels: [{ id: "sl-qa", name: "QA" }],
    updated_at: "2026-12-12T08:00:00Z",
  },
];

export const DEMO_TEAM_CHATS = [
  {
    id: "chat-demo-1",
    employee_id: "emp-amadeus",
    employee_name: "Amadeus (数字员工)",
    employee_archived: false,
    can_invoke: true,
    title: "NSH 迁移进展同步",
    project_id: "proj-nsh",
    issue_id: null,
    status: "active" as const,
    archived: false,
    pinned: false,
    pinned_at: null,
    unread_count: 1,
    has_unread: true,
    last_message: {
      role: "assistant",
      content: "你好！Milestone 2 团队协作模块已就绪，可以直接在这里与数字员工 1:1 对话。",
      failure_reason: null,
      created_at: "2026-12-12T09:00:00Z",
    },
    created_at: "2026-12-12T08:50:00Z",
    updated_at: "2026-12-12T09:00:00Z",
  },
];

export const DEMO_TEAM_CHAT_MESSAGES: Record<
  string,
  Array<{ id: string; chat_id: string; role: "user" | "assistant"; author_name: string; content: string; created_at: string }>
> = {
  "chat-demo-1": [
    {
      id: "cm-1",
      chat_id: "chat-demo-1",
      role: "assistant",
      author_name: "Amadeus (数字员工)",
      content: "你好！Milestone 2 团队协作模块已就绪，可以直接在这里与数字员工 1:1 对话。",
      created_at: "5 分钟前",
    },
  ],
};

export const DEMO_PLUGINS_BY_ENGINE: Record<"claude-code" | "codex", AwbPluginItem[]> = {
  "claude-code": [
    {
      name: "beatrice-code-review",
      marketplace: "beatrice-local",
      description: "自动按前端/架构规范检查 PR 与未提交 Diff。",
      version: "1.2.0",
      enabled: true,
    },
    {
      name: "security-audit-kit",
      marketplace: "beatrice-local",
      description: "扫描凭证泄露、路径越界与权限矩阵漏洞。",
      version: "0.9.4",
      enabled: false,
    },
  ],
  codex: [
    {
      name: "codex-refactor-kit",
      marketplace: "beatrice-local",
      description: "Codex App-Server 专用结构化重构与测试补全插件。",
      version: "1.1.0",
      enabled: true,
    },
  ],
};

export const DEMO_PERSONAL_SKILLS: AwbSkillItem[] = [
  {
    name: "rust-gpui-audit",
    scope: "user",
    description: "审计 GPUI Rust 扩展中的 UTF-8 解码、内存零拷贝与 wasm32 兼容性。",
    content: "# rust-gpui-audit\n\n检查 `ext/beatrice-native/src/*.rs` 是否存在未受控 unwrap 与非 wasm32 API 调用。",
    enabled: true,
  },
  {
    name: "release-checklist",
    scope: "user",
    description: "Beatrice 客户端多平台发版前检查清单。",
    content: "# release-checklist\n\n1. 全量 Rust/TSX 单测通过\n2. 验证三端安装包签名与变更记录",
    enabled: true,
  },
];

export const DEMO_SOLO_AUTOMATIONS: SoloAutomationItem[] = [
  {
    id: "auto-1",
    name: "每日依赖与协议回归巡检",
    workspaceUri: "awb://beatrice-client-nsh",
    engine: "claude-code",
    mode: "agent",
    cron: "0 9 * * 1-5",
    prompt: "检查 ext/beatrice-native 与 src/protocol 下协议单测是否全部通过并汇总改动摘要。",
    enabled: true,
    lastRunAt: "今天 09:00",
  },
];

export const DEMO_SAVEPOINTS: Record<string, SavepointEntry[]> = {
  "sess-demo-1": [
    {
      commit: "sp-9a4e12c",
      kind: "manual",
      label: "Phase 2 视觉重构前基线",
      created_at: "10 分钟前",
    },
    {
      commit: "sp-3f18b01",
      kind: "turn",
      label: "完成 NSH Mermaid 降级与主题同步",
      created_at: "35 分钟前",
    },
  ],
};

export const DEMO_TEAM_USAGE_OVERVIEW: TeamUsageOverview = {
  totalRuns: 48,
  completedRuns: 45,
  activeEmployees: 2,
  avgDurationSec: 42,
  employeeActivity: [
    { employeeId: "emp-amadeus", employeeName: "Amadeus (数字员工)", runs: 31 },
    { employeeId: "emp-codex", employeeName: "Codex Worker", runs: 17 },
  ],
};
