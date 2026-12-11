# Beatrice NSH Client — 云端续迁与收尾指南（Batch 3 + 最终改名准备）

> 本指南面向即将在云端环境接手的 AI Agent 与开发者编写，信息已自洽完整。即使云端环境**没有挂载原版对照仓库 `/home/allengl/repos/beatrice`**，也可直接依据本文档完成全部剩余迁移与验证。

---

## 1. 当前仓库基线（快照）

- **目标仓库**: `/home/allengl/repos/beatrice-client-nsh`（远端 `origin`: `https://github.com/fanlegetuan/beatrice-client-nsh.git`，默认分支 **`master`**）
- **原版对照仓库**: `/home/allengl/repos/beatrice`（**严格只读，服务端代码不动，零修改**）
- **全量功能对齐总清单**: 见 [FULL-PARITY-SPEC.md](./FULL-PARITY-SPEC.md)（含全部模块差距矩阵、`Wave A -> D` 执行顺序、以及从原后端核实过的完整 REST/RPC 字段契约）
- **技术栈**: Native Shell (`nsh` + `nsh/base` + `nsh-icon` / `nsh-icon-lucide`) + Rust 原生扩展（`ext/beatrice-native`：SQLite、Mermaid SVG、NDJSON/JSON-RPC 解析、Codex `cwd` 转换、UTF-8 终端分帧重组）+ 本地代理（`tools/dev-proxy/proxy.mjs`）
- **已完成里程碑**（详细条目见 [MIGRATION-ROADMAP.md](./MIGRATION-ROADMAP.md)）:
  - **Milestone 1 (`018183f` 等)**: 登录认证、Control Plane REST / Execution Node JSON-RPC & WS、Claude Code + Codex 双引擎运行时、`awb://` + `ssh://` 路径与终端、Solo 46px 顶栏/左栏/对话流/浮动输入框、右侧栏 5 个核心页签（终端、Diff、文件、快照、WebView）、AWB 11 页设置（含 11 套同步主题与壁纸）、全局快捷键。
  - **Milestone 2 (`ac4fde1`)**: Team 模式多视图（看板/列表/表格/泳道）、任务详情（属性/子任务/交接/运行记录/时间线）、收件箱、目标、项目、自动任务、数字员工、小队、技能、用量与 1:1 员工对话，全部遵循 ADR-0030 目录按 ID 取名与 `display:changed` 1s 聚合刷新。
  - **Milestone 3 (`f2652a6`, `31b9b3f`, `bfb8344`)**: `.zip` / 本地文件上传解压与下载、Git Worktree 检测/分支切换/创建、个人 Skill & 双引擎 Plugin 启停/安装/卸载、NSH UI 原语（`ConfirmDialog`, `AppToastHost`, `AppPopover`, `AppMenu`, `AppSwitch`, `beatriceTooltip`）与 `nsh-icon-lucide` 全矢量图标。
  - **Batch 2 (`a05eef0`)**: 任务标签与跨项目筛选（`taskTagsStore.ts`, `TaskTagComponents.tsx`）、页内查找（`findInPageStore.ts`, `FindInPageBar.tsx`, `Mod+F`）、侧栏工作区压缩包/多文件导入（`importFilesIntoNewWorkspace`）、设置关于页 200 条脱敏运行日志复制与 `client_log_upload` 上报。

---

## 2. 铁律与 NSH 常见坑（动手前必读）

### 2.1 产品与架构约束
1. **服务端零改动**：`control-plane` 与 `execution-node` 不在本次客户端迁移中修改，所有新增能力必须严格对齐已有 REST / JSON-RPC 契约。
2. **双引擎 & 双工作区不变量**：
   - `AgentEngine` 只有 `"claude-code" | "codex"`，禁止写 `?? "claude-code"` 兜底，非 `ssh://` 与 `awb://` 的路径统一走协议校验。
   - `ssh://` 禁止触发 Worktree、Savepoints、脚本型自动化任务。
   - 使用 `src/protocol/awbProfile.ts` 的 `isAwbBackedSession(...)` 判断托管会话，禁止写死 `remoteHostId === "awb"`。
3. **产品模式隐藏边界（严格对齐原仓 `AWB-隐藏清单.md`）**：
   - **禁止迁移或露出**：IM 机器人设置、语音输入、云计费面（Billing）、保持唤醒（Keep Awake）、实验功能、智能通讯录、默认终端 Shell、桌面本机 `~/.ssh` 读取、飞书/微信/Slack 内置工具、Pi 引擎、团队 SVN 仓库、会话“移动到项目”。
   - **关键点（Batch 3 第 2 单元必守）**：右侧栏「后台任务（Background Tasks）」页签**必须过滤掉 `kind === "agent"` 的子代理条目**；子代理只在「子代理（Subagents）」页签展示。
4. **后续整仓换名预留**：用户计划在所有功能迁移完成后统一更换产品名。**所有新建 UI 与状态代码禁止硬编码 `"Beatrice"`**，显示产品名统一调用 `tr("app.title")`。

### 2.2 NSH 运行时与 JSX 踩坑清单
- **`AppPopover` 触发器防双翻转**：`nsh/base` 的 `<Popover>` 会自动拦截 `trigger` 的点击并触发 `onOpenChange({ open })`。**绝不能**在作为 `trigger` 的 `<Button>` 上再写 `onPress={() => open.set(!open())}`，否则单次点击会连续执行两次翻转导致弹窗打不开（已有 `solo-tags-btn` 与 `solo-import-ws-btn` 的教训，参照 `SoloWorkspace.tsx` 中的 `solo-goal-btn`）。
- **列表项不用 JSX `key` 传给 `<Button>`**：NSH JSX 的 `<Button>` 类型不含 `key` 属性；循环列表请使用 `<Each of={items()} key={(it) => it.id}>{(it) => ...}</Each>`。
- **省略号与单行文本**：`numberOfLines: 1` 与 `textOverflow: "ellipsis"` 属于 `style={{ ... }}` 内的样式字段，不是 `<Text>` 的顶层属性，且父级 Flex 容器需配 `flexShrink: 1, minWidth: 0`。
- **剪切板容错**：`nsh test` 无头测试环境下宿主剪贴板可能是 stub，调用 `Clipboard.writeText(text)` 时一律使用 `void Clipboard.writeText(text).catch(() => undefined)`。
- **WebView 遮罩保护**：凡是全屏/居中弹窗（命令面板、Learn Skill 弹窗等），必须并入 `src/state/appStore.ts` 的 `hasOpenModal` 计算属性，避免桌面端 WebView2 遮挡弹层。

---

## 3. 剩余迁移范围（Batch 3：最终功能补齐）

> 当前已确认 Icon 映射（`src/components/Icon.tsx`）已包含 `bot`, `timer`, `message-square`, `search`, `settings`, `sparkles`, `plus`, `trash-2`, `copy`, `check`, `x` 等 64 个矢量图标，Batch 3 可直接复用。

### Unit 1：全局命令面板与团队即时检索（`Ctrl/Cmd + K`）
1. **新建 `src/state/commandPaletteStore.ts`**
   - 定义 `CommandPaletteItem`：`{ id: string; group: "workspace" | "session" | "issue" | "team" | "action"; title: string; subtitle?: string; icon: IconName; keywords?: string; run: () => void }`。
   - 导出纯函数 `searchCommandPaletteItems(query: string, items: ReadonlyArray<CommandPaletteItem>): CommandPaletteItem[]`：对 `title`、`subtitle`、`keywords` 做大小写不敏感子串匹配；`query` 为空时返回前 24 项。
   - 导出信号与操作：`commandPaletteOpen`, `commandPaletteQuery`, `openCommandPalette()`, `closeCommandPalette()`。
2. **新建 `src/components/CommandPalette.tsx`**
   - 居中遮罩弹层（`testID="command-palette"`），包含搜索框 `command-palette-input` 与可滚动结果项 `command-palette-item-${item().id}`。
   - 动态聚合：
     - 工作区与会话（将 `tagsForSession(s.id)` 的标签名拼接到 `keywords` 中，支持按标签名跳转）。
     - Team 实体（`spaceIssues`, `spaceGoals`, `spaceProjects`, `spaceEmployees`, `spaceSquads`, `spaceSkills`，点击切换到 Team 模式对应页面/任务详情）。
     - 快捷动作（新建 Solo 会话、切换 Solo/Team 模式、打开页内查找 `openFindBar()`、切换右侧栏、打开全局设置、打开团队空间设置 `activeTeamNav.set("settings")`）。
3. **壳层与快捷键接线**
   - `src/state/appStore.ts`：将 `commandPaletteOpen()` 与 `learnSkillModalOpen()` 加入 `hasOpenModal`。
   - `src/app/shortcuts.ts`：绑定 `mod+k` 切换命令面板；更新 `escape` 优先级为 `commandPaletteOpen()` -> `findBarOpen()` -> `settingsOpen()`。
   - `src/app/AppShell.tsx`：挂载 `<CommandPalette />`。
   - `src/features/team/TeamSidebarContent.tsx`：在顶部区域增加检索触发按钮（`testID="team-search-btn"`）呼出 `openCommandPalette()`。
   - `src/features/settings/SettingsAdvancedPanels.tsx`：`SHORTCUT_ITEMS` 增加 `{ keys: "Ctrl/Cmd + K", desc: "打开全局命令面板与团队检索" }`。

### Unit 2：右侧栏扩展页签（`subagents`, `tasks`, `sidechat`）+ 会话提炼 Skill（Learn）
1. **类型与状态 (`src/transport/types.ts`, `src/state/rightSidebarExtrasStore.ts`)**
   - 扩展 `RightSidebarTab` 为 `"terminal" | "diff" | "files" | "savepoints" | "webview" | "subagents" | "tasks" | "sidechat"`。
   - 新建 `src/state/rightSidebarExtrasStore.ts`：
     - `subagentRuns`（默认预置 2 条 Demo 子代理记录：Claude Code 研究员、Codex 审查员）。
     - `backgroundTasks`（默认预置命令、Workflow 与 1 条 `kind: "agent"` 样本条目用于验证过滤）。
     - 导出纯函数 `visibleBackgroundTasks(items = backgroundTasks())`：**严格过滤 `item.kind !== "agent"`**（对应原仓 `AWB-隐藏清单.md` 第 44 行）。
     - 导出 `stopBackgroundTask(id)`、`spawnDemoBackgroundTask(title?)`。
     - `sideChatByWorkspace` 与 `sendSideChatQuestion(workspaceKey, text)`：Real 模式调用 Execution Node `model_oneshot` RPC（不可用时安全降级提示），Demo 模式返回带上下文的助手答复。
     - `learnSkillModalOpen` 与纯函数 `buildSkillDraftFromSession(sessionTitle, goal, messages)` 生成清洗后的 kebab-case slug 与结构化 `SKILL.md` 草稿。
2. **Execution Node RPC (`src/transport/nodeM3Client.ts`)**
   - 增加 `runModelOneshot(creds, prompt, workspace, refreshToken)`，调用 `nodeRpc(creds, "model_oneshot", { prompt, workspace }, refreshToken)`（已在 `awb_node/rpc.py:184` 验证存在该 handler）。
3. **UI 组件**
   - 新建 `src/features/right-sidebar/SubagentsTasksSideChatTabs.tsx`：导出 `SubagentsTab` (`testID="right-sidebar-subagents"`)、`BackgroundTasksTab` (`testID="right-sidebar-tasks"`, `rsb-tasks-run-demo-btn`, `rsb-task-stop-*`) 与 `SideChatTab` (`testID="right-sidebar-sidechat"`, `sidechat-input`, `sidechat-send-btn`)。
   - 更新 `src/features/right-sidebar/RightSidebarPane.tsx`：加入 3 个页签（`bot`, `timer`, `message-square`），**使用横向可滚动 tab 条（`<Scroll horizontal ...>`）**确保在 380px 默认右栏宽度下 8 个页签不裁切、不溢出。
   - 新建 `src/features/solo/LearnSkillModal.tsx` (`testID="learn-skill-modal"`)：展示并允许编辑 `learn-skill-name-input`、`learn-skill-body-input`，点击 `learn-skill-save-btn` 时调用 `src/state/m3Store.ts` 中已有的 `installSkillAction(connectionMode(), credentials(), name, content, refreshCurrentCredentials)` 并提示 `toast.skillInstalled`。
   - 在 `src/app/AppShell.tsx` 挂载 `<LearnSkillModal />`，并在 `src/features/solo/SoloWorkspace.tsx` 会话更多菜单加入 `solo-menu-learn-skill`。

### Unit 3：团队空间设置（`settings`）、新建团队空间与新建数字员工
1. **Verified 真实后端接口契约（已从 `awb_cp/team/*.py` 逐个核实字段，切勿自行猜测！）**
   在 `src/transport/teamClient.ts` 中新增以下接口封装：
   - **创建团队空间**: `POST /team/v1/spaces`
     - Body（来自 `spaces.py:453`）: `{ name: string, slug: string, issue_prefix?: string, description?: string }`（注意 **`slug` 必填**，格式为小写字母/数字/连字符 `[a-z0-9-]+`，不能省略！）
   - **更新空间设置**: `PATCH /team/v1/spaces/{spaceId}`
     - Body（来自 `spaces.py:487`）: `{ name?: string, description?: string, context?: string, issue_prefix?: string, settings?: Record<string, unknown> }`
   - **空间成员**: `GET /team/v1/spaces/{spaceId}/members`（`spaces.py:680`）
   - **空间标签 CRUD**:
     - `GET /team/v1/spaces/{spaceId}/labels`（`issues.py:2671`）
     - `POST /team/v1/spaces/{spaceId}/labels`（`issues.py:2289`）：Body `{ name: string, color: string (#rrggbb), description?: string, resource_type?: "issue" | "skill" }`
     - `DELETE /team/v1/labels/{labelId}`（`issues.py:2706`）
   - **快捷动作 Quick Actions CRUD**:
     - `GET /team/v1/spaces/{spaceId}/quick-actions`（`quick_actions.py:371`）
     - `POST /team/v1/spaces/{spaceId}/quick-actions`（`quick_actions.py:293`）：Body `{ name: string, visibility: "private" | "public", target_type: string, target_id: string, prompt: string, description?: string }`（注意用的是 **`prompt` + `visibility` + `target_type` + `target_id`**，不是 `command`/`template`！）
     - `DELETE /team/v1/quick-actions/{qaId}`（`quick_actions.py:391`）
   - **空间 MCP 库 CRUD**:
     - `GET /team/v1/spaces/{spaceId}/mcp-servers`（`mcp.py:330`）
     - `POST /team/v1/spaces/{spaceId}/mcp-servers`（`mcp.py:210`）：Body `{ name: string, config: Record<string, unknown> }`（注意用的是 **`config`** 对象，如 `{ command, args }` 或 `{ url }`！）
     - `DELETE /team/v1/spaces/{spaceId}/mcp-servers/{serverId}`（`mcp.py:347`）
   - **新建数字员工**:
     - `POST /team/v1/spaces/{spaceId}/employees`（`employees.py:731`）：Body `{ name: string, engine: "claude-code" | "codex", model: string, description?: string, instructions?: string, effort?: string, access?: "private" | "space" | "members" }`（注意字段名是 **`name`** 与 **`model`（必填）**，不是 `display_name`/`role`！）
2. **类型与状态 (`src/transport/types.ts`, `src/state/teamSpaceSettingsStore.ts`)**
   - 将 `"settings"` 加入 `TeamNavPage`。
   - 新建 `src/state/teamSpaceSettingsStore.ts`：管理 `spaceSettingsTab`（`general | members | labels | workflows | quick-actions | mcp`）、成员/标签/快捷动作/MCP 列表，提供 Demo 预置与 Real 拉取/增删改 action，并在 `appStore.ts` 的 `enterDemoMode()` / `loadRealWorkspaceAndTeam()` 接入。
3. **UI 实现**
   - 新建 `src/features/team/TeamSpaceSettingsView.tsx` (`testID="team-space-settings"`)：渲染 6 个子页签对应表单与列表。
   - 更新 `src/features/team/TeamSidebarContent.tsx`：`FOOTER_NAV` 加入 `{ page: "settings", icon: "settings" }` (`testID="team-nav-settings"`)。
   - 更新 `src/features/team/TeamWorkspace.tsx`：当 `activeTeamNav() === "settings"` 时渲染 `<TeamSpaceSettingsView />`。
   - 更新 `src/components/sidebar/ModeSwitcher.tsx`：Team 模式下提供 `+` 触发的 `AppPopover`（`team-new-space-popover` / `team-new-space-btn`，注意触发按钮不写冗余 `onPress`），填写名称并自动派生合法 `slug` 创建空间并切换过去。
   - 更新 `src/features/team/TeamAiDirectoryView.tsx`：在数字员工页上方加入新建数字员工表单（名称、`engine` 切换、`model`、简介/提示词），提交后刷新 `spaceEmployees`。
   - 补齐 `src/i18n/index.ts` 的中英文翻译键值。

### Unit 4：自动化测试、文档同步与 6 项全量门禁
1. `src/protocol/protocol.test.ts` 增加单测：
   - `searchCommandPaletteItems` 大小写不敏感匹配与空查询截断。
   - `visibleBackgroundTasks` 严格剔除 `kind === "agent"`。
   - `buildSkillDraftFromSession` slug 清洗与 Markdown 结构生成。
2. `App.test.tsx` 增加端到端断言：
   - Command Palette 打开/检索/关闭。
   - 右侧栏切换 `rsb-tab-subagents`、`rsb-tab-tasks`（确认不包含 agent 条目并可运行 Demo 任务）、`rsb-tab-sidechat`（发送问题收到回复）。
   - `solo-menu-learn-skill` 唤起 `learn-skill-modal` 并安装 Skill。
   - Team 模式新建空间、新建数字员工，并验证 `team-nav-settings` 下常规保存、标签新建、快捷动作新建、MCP 服务新建。
3. 更新 `docs/MIGRATION-ROADMAP.md` 写入 Batch 3 完成记录。

---

## 4. 云端启动、全套门禁与 Web 实机验收命令

> 本仓库已绑定远端 `origin`（`https://github.com/fanlegetuan/beatrice-client-nsh.git`），默认分支为 **`master`**。云端拉取仓库后直接在其根目录操作即可，无需挂载原版仓。

在 `/home/allengl/repos/beatrice-client-nsh` 根目录执行：

```bash
# 1. Rust 核心与 SQLite/Mermaid/协议单元测试
cargo test --manifest-path ext/beatrice-native/Cargo.toml

# 2. WebAssembly 目标编译检查
cargo check --manifest-path ext/beatrice-native/Cargo.toml --target wasm32-unknown-unknown

# 3. Web 本地代理单元测试
node --test tools/dev-proxy/proxy.test.mjs

# 4. NSH TSX 全量类型检查
nsh check

# 5. 无头全量集成与单元测试（Rust + protocol.test.ts + App.test.tsx）
nsh test

# 6. 打包 Web 静态发行产物到 .nsh/out/Beatrice
./scripts/package-web.sh
```

若需要起 Web 本地预览服务进行 Playwright 浏览器走查（默认端口 `8788`）：

```bash
BEATRICE_WEB_STATIC_DIR=.nsh/out/Beatrice PROXY_PORT=8788 node tools/dev-proxy/proxy.mjs
```

Browser 验收检查清单（`1280x800`，0 条控制台错误，0 条页面异常）：
- `Ctrl/Cmd + K` 与 `team-search-btn` 可正常打开/检索/关闭全局命令面板，且打开时无 WebView 穿透遮挡。
- 右侧栏 8 个页签（含 `subagents`、`tasks`、`sidechat`）在 `380px` 面板宽度下可完整点击与滚动，无溢出截断；`tasks` 中绝不显示 `kind === "agent"` 条目。
- 会话菜单可打开 Learn Skill 弹窗并将草稿安装到个人 Skills。
- Team 模式可新建空间、新建数字员工，并在空间设置中完成常规/标签/快捷动作/MCP 操作。

---

## 5. 全部迁移完成后的“改名清单”

等 Batch 3 全部落地并通过验证后，可按下面位置集中完成产品改名：
1. `nsh.json`（应用名与打包输出目录名，对应影响 `.nsh/out/<AppName>` 与 `scripts/package-web.sh` / `scripts/serve-web.sh` 路径）。
2. `src/i18n/index.ts`（`app.title`、`login.subtitle`、`settings.subtitle.*`、`solo.*`、`team.*`）。
3. `src/components/BrandLockup.tsx` 与 `assets/` 下的 Logo/头像资源。
4. `src/features/settings/SettingsAdvancedPanels.tsx`（关于页文本与系统提示/诊断默认值）及 `src/state/appStore.ts` 中少量诊断元数据。
5. `index.html` / 构建模板中的页面 `<title>`（如有）。

---

## 6. 可直接复制给云端 Agent 的通用全量对齐指令

无需手动列举具体功能，直接把下面这段贴给云端会话（可配合 `/goal` 整晚自主运行）：

```text
请先完整阅读仓库根目录的 `docs/CLOUD-MIGRATION-HANDOFF.md`、`docs/FULL-PARITY-SPEC.md` 和 `docs/MIGRATION-ROADMAP.md`。
按 `CLOUD-MIGRATION-HANDOFF.md` 第 2 节的架构约束、AWB 隐藏清单与 NSH 避坑准则，对照 `FULL-PARITY-SPEC.md` 中的 `[MISSING]` / `[PARTIAL]` 项，按 Wave A -> Wave B -> Wave C -> Wave D 顺序逐批完成所有剩余功能的全量对齐（严格跳过 `[EXCLUDED]` 与 `[DEFERRED: WINDOWS]` 条目，所有真实接口请求严格使用文档核实过的 REST / JSON-RPC 字段契约）。

所有新建 UI 与文案中的产品名称统一调用 `tr("app.title")`，不要硬编码产品名，留待全部迁移完成后统一改名。
每个 Wave 完成后运行 `nsh check` 与 `nsh test` 补全对应单测与 `App.test.tsx` 端到端断言；全部完成后同步更新 `docs/FULL-PARITY-SPEC.md` 与 `docs/MIGRATION-ROADMAP.md`，跑通全套 6 项构建/测试门禁（暂不用打 Windows 包），起本地 Web 预览页完成浏览器实机走查确认 0 报错、无界面重叠溢出，最后按 Wave 或整洁提交到当前 `master` 分支并汇报修改文件、完成矩阵与实测数据。
```
