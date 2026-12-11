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

export const DEMO_CREDENTIALS: AwbSessionCredentials = {
  controlPlaneUrl: "https://demo.beatrice.local",
  userId: "usr-demo-1",
  username: "allengl",
  displayName: "Allen (Local Demo)",
  nodeId: "node-demo-01",
  nodeUrl: "https://node-demo.beatrice.local",
  nodeAccessToken: "demo-token",
  nodeExpiresAt: Date.now() + 3600_000 * 24,
};

export const DEMO_WORKSPACES: SoloWorkspaceItem[] = [
  {
    id: "ws-beatrice",
    name: "beatrice-client-nsh",
    kind: "awb",
    rootUri: "awb://beatrice-client-nsh",
    updatedAt: Date.now(),
  },
  {
    id: "ws-ssh-prod",
    name: "ssh://dev-227/srv/beatrice",
    kind: "ssh",
    rootUri: "ssh://dev-227/srv/beatrice",
    updatedAt: Date.now() - 3600_000,
  },
];

export const DEMO_CAPABILITIES: Record<"claude-code" | "codex", AgentCapabilitiesSummary> = {
  "claude-code": {
    engine: "claude-code",
    defaultModel: "claude-sonnet-4-6",
    permissionModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
    hasFastMode: true,
    effortLevels: ["low", "medium", "high"],
    authMode: "anthropic_gateway",
    availableModels: [
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", engine: "claude-code", isDefault: true, supportsFastMode: true },
      { id: "claude-opus-4-6", label: "Claude Opus 4.6", engine: "claude-code" },
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", engine: "claude-code" },
    ],
  },
  codex: {
    engine: "codex",
    defaultModel: "gpt-5.4",
    permissionModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
    hasFastMode: false,
    effortLevels: ["medium", "high"],
    authMode: "openai_proxy",
    availableModels: [
      { id: "gpt-5.4", label: "GPT-5.4 (Codex)", engine: "codex", isDefault: true },
      { id: "gpt-5.3-codex", label: "GPT-5.3 Codex", engine: "codex" },
    ],
  },
};

export const DEMO_QUOTA: QuotaStatusInfo = {
  limit: 100,
  used: 18.4,
  resetsAt: Date.now() + 86_400_000,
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
    updatedAt: Date.now(),
  },
  {
    id: "sess-demo-2",
    workspaceId: "ws-ssh-prod",
    title: "Codex 远端工作区路径映射",
    engine: "codex",
    model: "gpt-5.4",
    permissionMode: "acceptEdits",
    pinned: false,
    updatedAt: Date.now() - 1800_000,
  },
];

export const DEMO_INITIAL_MESSAGES: SoloMessage[] = [
  {
    id: "msg-demo-u1",
    sessionId: "sess-demo-1",
    role: "user",
    content: "请总结 Beatrice 迁移到 NSH 混合架构后的核心链路，并验证中文排版、公式、表格与 Mermaid。",
    createdAt: Date.now() - 60_000,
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
    createdAt: Date.now() - 30_000,
  },
];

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
    status_name: "In Progress",
    priority: "high" as const,
    assignee_id: "usr-demo-1",
    assignee_type: "member" as const,
    assignee_name: "Allen (Local Demo)",
    project_id: "proj-nsh",
    updated_at: "2 分钟前",
  },
  {
    id: "iss-102",
    space_id: "space-eng",
    identifier: "BEA-102",
    title: "同步 11 套内置主题与 Umineko 动态壁纸到 NSH 壳",
    status_name: "In Review",
    priority: "medium" as const,
    assignee_id: "usr-demo-1",
    assignee_type: "member" as const,
    assignee_name: "Allen (Local Demo)",
    project_id: "proj-nsh",
    updated_at: "18 分钟前",
  },
  {
    id: "iss-103",
    space_id: "space-eng",
    identifier: "BEA-103",
    title: "完成 Codex /codex-app-server 反向审批接入",
    status_name: "Open",
    priority: "urgent" as const,
    assignee_id: "emp-codex",
    assignee_type: "employee" as const,
    assignee_name: "Codex Worker",
    project_id: "proj-nsh",
    updated_at: "1 小时前",
  },
];

export const DEMO_TEAM_GOALS = [
  {
    id: "goal-1",
    title: "完成 Beatrice Electron → Native Shell 全业务迁移",
    status: "active" as const,
    progress: 68,
    owner_name: "Amadeus (数字员工)",
    summary: "已打通控制面登录、双引擎流式运行时、右侧栏与 Team 全视图。",
  },
];

export const DEMO_TEAM_PROJECTS = [
  {
    id: "proj-nsh",
    name: "Beatrice NSH Desktop",
    status: "active",
    lead_name: "Allen (Local Demo)",
    open_issues: 3,
    summary: "基于 GPUI + TSX 的跨平台轻量化客户端（保持服务端 0 改动）。",
  },
];

export const DEMO_TEAM_AUTOPILOTS = [
  {
    id: "ap-1",
    name: "每日验收用例巡检",
    schedule: "0 9 * * *",
    enabled: true,
    last_run_status: "succeeded",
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
    status: "online" as const,
  },
  {
    id: "emp-codex",
    name: "codex-worker",
    display_name: "Codex Worker",
    engine: "codex" as const,
    model: "gpt-5.4",
    role: "协议与测试工程师",
    status: "idle" as const,
  },
];

export const DEMO_TEAM_SQUADS = [
  {
    id: "sq-core",
    name: "Beatrice NSH 核心小队",
    description: "协同负责双引擎适配、UI 迁入与自动化测试。",
    member_ids: ["emp-amadeus", "emp-codex"],
    leader_id: "emp-amadeus",
  },
];

export const DEMO_TEAM_SKILLS = [
  {
    id: "sk-1",
    name: "beatrice-desktop-drive",
    description: "桌面客户端交互式 UI 走查与截图验证规范。",
    content: "## beatrice-desktop-drive\n\n使用 Playwright / 无头 `nsh test` 验证端到端交互、键盘焦点与遮挡保护。",
    updated_at: "今天",
  },
];

export const DEMO_TEAM_CHATS = [
  {
    id: "chat-demo-1",
    employee_id: "emp-amadeus",
    employee_name: "Amadeus (数字员工)",
    title: "NSH 迁移进展同步",
    unread_count: 1,
    updated_at: "刚刚",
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
