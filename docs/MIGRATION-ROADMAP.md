# Beatrice NSH Migration Roadmap

> 本文件记录**已完成**的历史里程碑。剩余工作（UI 深度对齐、视觉验收、平台发布、上游同步）的前瞻路线图见 [`PARITY-COMPLETION-ROADMAP.md`](./PARITY-COMPLETION-ROADMAP.md)。

Target repository: `/home/allengl/repos/beatrice-client-nsh`  
Reference repository (read-only): `/home/allengl/repos/beatrice`

The Beatrice backend (`control-plane`, `execution-node`, `awb_common`) remains unchanged. All client protocols, dual-engine behaviors (`claude-code` + `codex`), `awb://` / `ssh://` workspace rules, ADR-0030 Team catalog caching, and AWB product-mode exclusions follow `beatrice` desktop conventions.

---

## Milestone 1: Real Protocol Core, Dual-Engine Solo & AWB Foundation *(Completed)*

- **Protocol Helpers (`src/protocol/`)**:
  - `awbProfile.ts`: `awb://` vs `ssh://` parsing, scratch workspace slugging (`ssh-<slug>`), attachment workdir resolution, `isAwbBackedSession`, and resume ID normalization (`claudeResumeSessionId`).
  - `sessionModelStale.ts`: engine-neutral model normalization (`normalizeSessionModelId`) and live-session staleness checks (`liveSessionNeedsModelRebuild`, preserving `'gpt-5'` sentinel).
- **Execution Node Transport (`src/transport/nodeClient.ts`)**:
  - Real `/rpc` wrappers for `whoami`, `agent_capabilities` (both engines), `model_list`, `quota_status`, `workspace_{list,create,get,delete}`, `session_{create,get,set_resume,set_engine}`, `ssh_host_{list,add,remove,test}`, `ssh_target_set`, unified `fs_*` / `ssh_fs_*` directory listing & file read/write, and `review_evidence`.
  - Dual-scheme terminal sockets (`/term` for `awb://`, `/ssh-term` for `ssh://`).
- **Dual-Engine Agent Runtime (`src/agent/`)**:
  - Shared incremental `NdjsonParser` (`src/agent/types.ts`).
  - Claude Code runtime (`claudeRuntime.ts`) over `/cc-mgr?session_id=...` (`protocol/hello` v6, `query/start`, `query/send`, `query/interrupt`, `query/setPermissionMode`, `query/close`, `approval/request` reverse-RPC, streaming `text_delta` / `thinking_delta` / `tool_use` / `tool_result` / `result`).
  - Codex runtime (`codexRuntime.ts`) over `/codex-app-server` (NDJSON JSON-RPC omitting `"jsonrpc":"2.0"`, `initialize`, `thread/start`, `thread/resume`, `turn/start`, `turn/interrupt`, `item/agentMessage/delta`, `item/reasoning/*`, `commandExecution`/`mcpToolCall`/`fileChange`, approval reverse-RPCs).
  - `agentManager.ts` handling workspace path resolution (`ssh://` scratch + `ssh_target_set`) and automatic model-change soft rebuild + resume.
- **ADR-0030 Team Foundation & Control Plane Catalog (`src/team/spaceCatalog.ts`, `src/transport/teamClient.ts`)**:
  - Space dictionary aggregation (`members`, `employees`, `squads`, `statuses`, `labels`, `projects`) and `resolveActorName`.
  - 1s coalesced refresh on `display:changed` SSE + real `session:revoked`, `issue:*`, `comment:*`, `inbox:*` routing.
- **UI Shell, Solo, Right Sidebar & AWB Settings**:
  - `46px` shell chrome with ModeSwitcher (Solo + joined Team spaces), quota badge, and draggable `ResizablePanelGroup` sidebars (`leftSidebarWidth` `[200, 380]`, `rightSidebarWidth` `[300, 640]`, persisted via `Storage`/SQLite).
  - Beatrice UI primitives (`src/components/ui/` on `nsh/base` + synced tokens): `ConfirmDialog` (coupled to `hasOpenModal` WebView guard), `AppToastHost` (`ToastManager`/`ToastStack` + `Overlay`), `beatriceTooltip`, `AppPopover`, and `AppMenu`.
  - On-demand bundled Lucide vector icons (`nsh-icon` + `nsh-icon-lucide` via `src/components/Icon.tsx`).
  - Solo sidebar (`260px` default, resizable) with pinned/archived sessions, workspace creation/SSH project entry, collapsible Thinking cards, floating Composer (`/` & `@` palettes, attachments, `[branch | worktree]` toggle, Server model picker bucketed by engine, permission modes, effort & fast toggle), and single/session approval buttons.
  - Right Sidebar 5 real tabs: Terminal (`/term` & `/ssh-term`), Review Diff (`review_evidence` staged/unstaged tabs), real interactive Files tree (`fs_list`/`ssh_fs_list` + `fs_read`/`ssh_fs_read` + upload/mkdir/extract), Savepoints (`savepoint_*` for `awb://`), and WebView with `hasOpenModal()` hiding guard.
  - Full-page 2-column Settings with live search and 11 tabs strictly obeying `AWB-隐藏清单.md`: `general`, `appearance` (`BrandLockup` + 11 synced themes + static/video wallpapers + custom JSON), `personalization`, `providers` (read-only Server Model Catalog + subagent model), `usage` (subscription windows), `shortcuts` (global `keymap.bind`), `remote-control` (Server SSH Hosts CRUD + test), `builtin-tools`, `language` (`zh-CN` / `en-US`), `account`, `about`.

---

## Milestone 2: Full Team Mode Parity *(Completed)*

- Multi-view Issue workspace (`board`, `list`, `table`, `swimlanes`) with status/priority/label/assignee filters, inline edits, pinned sidebar items, and quick New Issue creator.
- Full Issue Detail: properties editor (assignee/status/priority/pin), sub-issues tree, workflow handoffs, timeline filter, quick actions, runs & wakeups panels, and Inbox All/Unread filter + archive.
- Rich `CommentEditor` extensions (`@` member/employee/squad/issue mentions, `/` skill & quick-action palette, inline attachment uploads via `/team/v1/spaces/{id}/blobs`).
- Dedicated Team pages: **Goals** (`goals`, goal creation/progress, goal ledger & acceptance checks), **Projects** (creation, members, workflow, files — keeping SVN hidden per ADR-0039), **Autopilots** (create/trigger), **Digital Employees** (roster, skills, workspace, channels), **Squads**, **Skills** library, **Usage** overview, and **1:1 Employee Chat** (`/team/v1/chats/{id}/events` replay).

---

## Milestone 3: Advanced Solo Capabilities & Windows Native Release *(Web/Core Completed; Windows Native Packaging Pending Windows Host)*

- Local file/folder zip upload to `awb://` workspaces (`POST /fs/upload`, `fs_extract_archive`) and download streaming (`GET /fs/download`).
- Git Worktree management (`worktree_*` for `awb://`, explicitly gated off for `ssh://`) & Savepoints / Turn Rewind (`savepoint_*`, `query/rewindFiles`).
- Skills & Engine-Scoped Plugin Manager (`skill_*`, `plugin_*` for `claude-code` & `codex` per `AwbClaudePluginPage` rules, zero internal market) + Script/Agent Autopilots (`ssh://` gated for script mode).
- Windows native CI artifacts (`nsh package --target windows`) and full sign-off on `docs/WINDOWS-VERIFY-CHECKLIST.md` (Microsoft Pinyin/Sogou IME, WebView2 z-order, `.mp4` wallpapers, live Server `/cc-mgr`, `/codex-app-server`, `/term`, `/ssh-term`, and cold-start/memory benchmarks) remain pending on the Windows host.

## Batch 2: Solo 桌面与 Web 功能对齐（已落地）
- **Task Tags（任务标签与跨项目筛选）**: `src/state/taskTagsStore.ts`, `src/features/solo/TaskTagComponents.tsx`（12 色标签板、会话行彩点、弹窗管理/新建/删除、侧栏多标签交集筛选与清除）。
- **Find-in-Page（页内查找）**: `src/state/findInPageStore.ts`, `src/features/solo/FindInPageBar.tsx`, `src/app/shortcuts.ts`（`Mod+F` / 顶栏触发、命中计数上下步进、`Aa` 区分大小写、消息命中角标高亮、`Escape` 关闭）。
- **Workspace 压缩包 / 文件导入**: `src/transport/nodeM3Client.ts`（`sanitizeWorkspaceName`、`allocateUniqueWorkspaceName`、`importFilesIntoNewWorkspace`），侧栏导入浮窗支持多文件/`.zip` 选择与示例包一键导入。
- **Diagnostics & Client Log Upload**: `src/state/diagnosticsStore.ts`, `uploadClientLogs` (`client_log_upload` RPC), 设置 -> 关于页支持 200 条脱敏运行日志 JSON 复制与上报获取 `uploadCode`。

---

## Wave A–D: 全量功能对齐（Full Parity Alignment — *Completed*）

严格遵循 `docs/FULL-PARITY-SPEC.md`、`docs/CLOUD-MIGRATION-HANDOFF.md` 与 `AWB-隐藏清单` 红线，按 Wave A -> B -> C -> D 逐批完成并全部通过 6 项构建/测试门禁及无头浏览器 Web 实机验收（Windows 原生打包按 `[DEFERRED: WINDOWS]` 保留至宿主机阶段）：

- **Wave A（导航中枢、右侧栏 8 页签与 Solo 关键交互）**:
  - 全局命令面板 `Mod+K`（`src/state/commandPaletteStore.ts`, `src/components/CommandPalette.tsx`, `src/app/shortcuts.ts`）与分级 `Escape` 关闭栈。
  - 右侧栏升级横向滚动 8 页签条（`RightSidebarPane.tsx`），新增 `Subagents`、`Background Tasks`（严格过滤 `kind === "agent"`）与 `Side Chat`（`model_oneshot`）（`src/state/rightSidebarExtrasStore.ts`, `src/features/right-sidebar/SubagentsTasksSideChatTabs.tsx`）。
  - 补齐 `FilesTab`（`fs_grep`, `fs_rename`, `fs_delete` + `ConfirmDialog`, `/fs/download`）、`DiffTab`（`awb://` 限定 `git_status` 与 `git_exec` 分支切换）、`SavepointsTab`（`savepoint_changed_paths` 变更清单预览与 `savepoint_delete`）、工作区删除确认（`workspace_delete`）、`LearnSkillModal.tsx`（会话提炼 `SKILL.md`）、中断任务恢复提示条（`session_interrupted_resume_candidates`）与运行中 Token 胶囊。
- **Wave B（Team 空间设置、新建/置顶空间与数字员工生命周期）**:
  - 扩充 `src/transport/teamClient.ts`（含 `toTeamEmployeeWireEngine`/`fromTeamEmployeeWireEngine` 线缆映射）与 `src/state/teamSpaceSettingsStore.ts`。
  - 新增 6 子页签 `TeamSpaceSettingsView.tsx`（`general` / `members` / `labels` / `workflows` / `quick-actions` / `mcp`）并挂载至 `TeamSidebarContent` `FOOTER_NAV`。
  - `ModeSwitcher.tsx` 补齐空间置顶（`PUT /team/v1/spaces/{id}/pin`）与新建空间弹窗（`POST /team/v1/spaces`）；`TeamAiDirectoryView.tsx` 补齐新建数字员工表单及详情面板（`/env`, `/ssh-hosts`, `/mcp-servers`, 归档/恢复/复制）。
- **Wave C（Team 任务深度对齐、详情抽屉、1:1 聊天与模板市场）**:
  - 新增 `src/state/teamWaveCStore.ts` 与 `src/features/team/TeamTemplatesView.tsx`（模板浏览/预览/安装/撤销）。
  - `IssuesBoardView.tsx` 新增 `swimlanes` 第 4 视图与多选批量工具栏（`issues/batch`, `issues/batch-delete`）；`IssueDetailPane.tsx` 补齐标签、Quick Actions 一键运行、子任务创建、Wakeups CRUD、PR 关联（零 SVN）与 Custom Meta KV 编辑。
  - `TeamGoalsProjectsView.tsx`、`TeamAutopilotsUsageView.tsx`、`TeamAiDirectoryView.tsx` 与 `EmployeeChatView.tsx` 补齐 Goal/Project/Autopilot 详情操作（runs/stop/replay/cron-preview/members/activity/comments）、Squad 成员增删与复制、Skill 文件/版本回滚、Chat 置顶/归档/删除/已读/重生标题。
- **Wave D（设置深搜、Memory、对话密度、用量图表、转录检查与运维）**:
  - 新增 `src/state/settingsWaveDStore.ts`：覆盖 11 个 AWB 可见 Tab 的跨分区关键词深搜（严格排除隐藏项）、持久化对话排版密度（`comfortable`/`compact` -> `SoloMessageStream.tsx`）、Server `memory` RPC 查看/编辑/重置、`operator_usage` 分组柱条图表、Team `usage/employee-run-counts` 30 天趋势柱条、`ssh_host_update` 内联编辑与 Server 密钥指引（不读本机 `~/.ssh`）、`personal_stat` 存储统计、只读 `transcript_list`/`transcript_read` 转录检查器及 `team_solo_attach`/`team_solo_detach` 协同开关。

---

## Parity Guardrails & P0 Real-Integration Fix Pass *(Completed)*

对照只读参考仓 `/home/antigravity/beatrice/client`（`Beatrice` 分支 `c836554b`）完成双仓一致性治理基建与 9 项 P0 真实联调/线缆契约/持久化修复：

- **双仓一致性基建**:
  - `.upstream-sync`：锚定上游基准 commit 与参考仓路径，支持后续增量 `git diff` 追踪。
  - `docs/parity-manifest.json`：机器可读的契约覆盖清单、AWB 隐藏清单与 P1 深度功能待办台账。
  - `scripts/parity-audit.mjs`：零依赖自动化审计脚本（检查死代码 transport 导出、AWB/ADR-0039 红线泄露、关键持久化和真实 API 接线、以及双仓 Team REST / Node RPC / SSE 覆盖统计；接入 `--strict-guards` 门禁）。
  - `.agents/rules/parity-guard.md` 与 `.agents/skills/parity-migration/SKILL.md`：固化防漂移编码准则与 5 层 Maker-Checker 移植工作流。
- **P0 真实联调、线缆契约与冷重启持久化**:
  - 新增 `src/state/persistence.ts`：Real 模式按 `controlPlaneUrl::username` 账号命名空间隔离写入/回放 SQLite（`BeatriceStore`）与 Web `Storage`，冷重启后恢复会话列表、`serverSessionId`、`resumeId`、消息流及主题/壁纸/语言/侧栏宽度，并自动加载 `awb://` Savepoints。
  - 修正 Control Plane REST 线缆契约（`src/transport/teamClient.ts`）：`PATCH /team/v1/issues/{id}` 发送 `status` key 与 `revision`、`POST /goals`、`POST /autopilots`（`triggers` 数组）、`POST /squads` + `/members`；接通真实 Control Plane Pins（`/spaces/{id}/pins`）、Inbox 已读/归档（`markTeamInboxRead`/`archiveTeamInboxItem`）、`my-issues` 真实接口、Issue Runs 面板（`runs`/`cancel`/`retry`）及 `chat:*` / `run:*` / `goal_*` / `project_*` / `space:updated` 实时 SSE 刷新；隐藏 Real 模式下示例文案按钮。
  - 补齐 Solo 双引擎线缆参数与健壮性：`claudeRuntime.ts` 与 `codexRuntime.ts` 透传 `effort`、`fastMode`（`settings.fastMode` / `serviceTier: "fast"`）与 `userSystemPrompt` / `developerInstructions`，支持非预期断线指数退避重连及 `AppShell` 离线横幅重试；`BeatriceComposer` 支持 `composerSendKey === "enter"` 与 `/clear`、`/plan`、`/savepoint`、`/goal`、`/compact` 斜杠命令；`SettingsAdvancedPanels` 补齐 SSH Host 端口/认证方式/密钥与目录表单。
  - 补齐 3 组线缆契约与 SQLite 冷重启隔离单测（`src/protocol/protocol.test.ts`）及 `App.test.tsx` 端到端断言，全套 7 项门禁（含 `parity-audit.mjs --strict-guards`、`nsh test` 31/31 与 `package-web.sh`）全部通过。

---

## P1 Depth Parity Backlog（全部 14 项深度功能 + Maker-Checker 审计闭环 — *Completed*）

对照只读参考仓 `/home/antigravity/beatrice/client`（`Beatrice` 分支 `c836554b`）逐波次完成 `docs/parity-manifest.json` 全部 14 项 P1 深度功能移植，并通过独立只读 Maker-Checker 审计子代理核查与 10 项高危线缆修复：

- **P1 Wave 1（Solo 深度交互与双引擎运行时对齐）**:
  - `claudeRuntime.ts` / `codexRuntime.ts` / `agentManager.ts`：`env: {}` + `extraOptions.includePartialMessages: true`、一次性 `pendingFork`、`task_started`/`task_updated`（`msg.patch`）、`query/send` & `turn/steer` 中途引导、`query/rewindFiles`、`approval/request`（`ask_user_question` & `plan_review`）、Codex `item/tool/requestUserInput` 遇 `isSecret` 立即拒绝与 `collaborationMode.settings`（`developer_instructions: null`, `model`, `reasoning_effort`）。
  - `SoloInteractiveCards.tsx` / `PendingQueueBar.tsx` / `SessionBranchTreeModal.tsx` / `SoloMessageStream.tsx` / `BeatriceComposer.tsx`：AskUserQuestion 多步向导、4 态 Plan Viewer（批准先 `await resolveLiveApproval` 再恢复权限模式）、Sticky Todo 条、Rewind 干跑预览、运行中 Queue/Steer、MessageActionBar（Copy/Fork/Retry/Rewind）、TurnChangesCard 与会话分支树。
- **P1 Wave 2（Solo 编排、工作区浏览、媒体灯箱与实时流）**:
  - `orcaStore.ts` / `OrcaCollabPanel.tsx`（右侧栏第 9 页签，Real 模式接入 `worktreeCreate` / `dispatchRealAgentTurn` / `steerLiveAgent` / `interruptLiveAgent`，`ssh://` 强制门禁 Worktree）。
  - `WorkdirBrowseView.tsx` / `MediaLightboxModal.tsx` / `lightboxStore.ts` / `schedulerHostStore.ts` / `AutomationsView.tsx`（冷重启恢复 `running -> interrupted`、5 字段 Cron 轮询、`pre-run hook`）及 `rightSidebarExtrasStore.ts`（`subagentRuns` 与 `backgroundTasks` 隔离、`workflow_progress_get` agents/phases 映射）。
- **P1 Wave 3（右侧栏 4 大核心页签深度化）**:
  - `DiffTab.tsx` + `gitReviewActions.ts`（Split/Unified `<DiffView>`、`-w` 忽略空白、Stage/Unstage/Discard/Commit/Commit&Push/Push、`untracked` 识别、UTF-8 `TextDecoder` 解码）；`FilesTab.tsx`（`<Editor>` 脏保存与 Markdown/SVG/Image/PDF/Drawio 预览）；`TerminalTab.tsx` + `terminalDockStore.ts`（多标签终端坞）；`WebViewTab.tsx` + `browserCommentStore.ts`（元素批注与发送至对话）。
- **P1 Wave 4（Team 深度协同与全局设置补齐）**:
  - `teamP1Client.ts` / `teamP1Store.ts` / `IssueP1Sections.tsx`（Issue 混合时间线、评论 Resolve/Reactions、Deliverables、Blocked-On、Duplicates、5 视图 Gantt 时间轴、`TeamSavedViewsBar`）。
  - `ProjectCloudFilesPanel.tsx`（Shared/Git/SSH 云资源含 `source_host_id` 与手动 SSH 凭证表单、共享文件目录/历史/删除恢复、SSE `project_files:changed`，严格零 SVN）。
  - `TeamSpaceSettingsP1Tabs.tsx`（12 个 AWB 安全子页签全覆盖：`templates`/`wakeups`（数字 `customized` 计数）/`properties`（`archived_at` 归一化与 `options[].name`）/`preferences`/`notifications`/`code` + `ShareLinkOnboardingCard`/访客项目授权）。
  - `EmployeeP1AndUsageErrorsPanels.tsx`（数字员工工作区只读 ticket 重签浏览、云端/本地技能绑定、Team Usage `[Usage | Errors]` 子页签）；`SettingsP1Panels.tsx` + `settingsP1Store.ts`（个人 Custom MCP CRUD 并透传 Claude/Codex、Computer Use 状态、快捷键录制器与冲突检测、帮助/排查卡）。
- **最终验收数据**:
  - `parity-audit.mjs --strict-guards`：**124** Team REST 路由（83/192 精确匹配）、**71** Node RPC 方法（63/86 精确匹配）、**7** SSE 令牌、**0** AWB 红线违规、**0** 死代码 transport 导出。
  - 测试与构建：`cargo test` **8/8**、`cargo check --target wasm32-unknown-unknown` 通过、`tools/dev-proxy/proxy.test.mjs` **2/2**、`nsh check` 通过、`nsh test` **35/35**、`./scripts/package-web.sh` 通过（`.nsh/out/Beatrice`）、浏览器 1440×900 实机走查确认 **0 `pageerror`**、Solo/9 页签右侧栏/Team/11 页签设置零重叠零溢出。

---

## P2 Full Wire & UI Parity Pass（全量剩余 Node RPC + Control Plane `/me/*` & Team REST 补齐 — *Completed*）

对照只读参考仓 `/home/antigravity/beatrice/client`（`Beatrice` 分支 `c836554b`）逐一核对全部剩余 AWB 允许的 Execution Node RPC、Control Plane `/me/*` 用量接口与 Team REST 端点，完成全量传输层、状态层、UI 面板接入、独立 Maker-Checker 审计（修复 6 项 CRITICAL + 5 项 MAJOR）与全套 7 项门禁 + 浏览器实机走查：

- **Execution Node P2 RPC 与 Control Plane `/me/*` 用量 REST（`src/transport/nodeP2Client.ts`, `src/state/p2NodeStore.ts`, `src/agent/agentManager.ts`）**:
  - **Control Plane `/me/*` 用量接口**（严守 Electron `controlPlane.ts` 路由与 `{ result }` 包裹解包，不走 Node `/rpc`）：`POST /me/usage-history`、`POST /me/usage-task-ranking`、`POST /me/usage-task-totals`（登录后自动回填会话 Token 计数）、`GET /me/node-usage/access`、`POST /me/node-usage`。
  - **订阅配额与个人技能/插件深度生命周期**：`claude_subscription_usage`（含瞬态错误保底不清空快照）、`codex_subscription_usage`（识别 `gateway_mode_no_subscription`）、`skill_list_files`/`skill_read`/`skill_write`（保留 `skill_list` 真实目录路径并支持目录递归浏览）、`skill_install_package`（`workspace_get("default")` 解析绝对路径 + `/fs/upload` 401 重试 + `{ result }` 解包 + `fs_delete` 清理）与 `plugin_install_package`（`Picker.pickFiles` 真实 ZIP 选择，零 Ghost/IM 插件）。
  - **Worktree / Git Ignore / SSH 远程工具 / 图像 MCP / AWB 反馈追踪**：`worktree_remove` & `worktree_restore`、`git_check_ignore`（严格 `awb://` 门禁，拒绝 `ssh://` 与默认目录并透传子目录 `cwd`）、`ssh_project_add`/`ssh_project_remove`/`ssh_host_secret`/`ssh_fs_read_chunk`/`ssh_fs_write_chunk`（解析绝对远端路径）、`fs_write_bytes`（UTF-8 安全 Base64 编码）、Claude 启动自动探测 `image_tool_attach` 注入 `beatrice_image` stdio MCP，以及 `issue_get` AWB 反馈单追踪。
- **Control Plane Team P2 全量 REST 端点与交互面板（`src/transport/teamP2Client.ts`, `src/state/teamP2Store.ts`, `src/features/team/*P2*.tsx`, `src/features/settings/SettingsP2UsagePanels.tsx`）**:
  - **1:1 数字员工聊天深度能力（`EmployeeChatP2Controls.tsx`）**：跨空间未读汇总与全部已读、Pin 员工、聊天队列取消/插队、失败消息忽略、聊天唤醒取消/重试、异步指令提交（自动注入 `request_id`）与轮询、Quick Actions 重生、交互卡片、文件访问与草稿恢复。
  - **评论 / 任务 / 收件箱 / 运行 / Blob / 反馈（`IssueP2Panels.tsx`, `teamClient.ts`）**：修复 `markTeamInboxRead`/`archiveTeamInboxItem` 路径为 `/team/v1/inbox/:id/{read,archive}`；补齐评论 `PATCH`/`DELETE` 与转子任务预览/创建、Issue 反应/收件箱已读与延后（Snooze）/PR Diff 预览/评论触发预览/`child_done` 覆盖/工作流交接预览/自然语言 Quick Create/空间 Facets、Archived Inbox 分页/反归档/取消订阅撤销、Runs 批量/详情/消息流/重试上下文、Blob 元数据与缩略图、附件删除及 `/team/v1/feedback-updates` 反馈更新提醒。
  - **组织 / 项目 / 模板 / 空间设置全量操作（`TeamOrgP2Panels.tsx`, `SettingsP2UsagePanels.tsx`）**：数字员工详情/修订记录（`RevisionPage` 解包 `?limit=50`）/用量（含 `tz`）/磁盘占用/取消任务/所有权移交/默认数字员工确保/AI 草稿会话构建器（带 `turn_id` 追踪）；Goal 合并保护检查与详情/非破坏性更新；Project 订阅/归档（`PUT .../archive`）/工作流干跑指派（`POST .../workflow`）/有效状态枚举（`in_progress`）/私有项目与加入/视图偏好/SSH 目录浏览/云文件读写与 Git 大小；Squad 成员实时状态；Team Skill `PUT` 更新/整数版本详情/标签/源刷新/URL 导入与服务器本地导入；Template 发布（携带空间非空员工与技能 ID）/安装历史/新版本/下架；Space 退出/Pin 排序/撤回分享链接/访客门户预览/VCS 轮换 Webhook/Workflow Brief & 列交接保存（`PUT /team/v1/workflows/:id/handoffs/:statusKey`）/Autopilot 投递详情；以及 `/team/v1/me/profile` 资料同步。
- **最终验收数据**:
  - `parity-audit.mjs --strict-guards`：**227** Team REST 路由（**172/192** 精确匹配，其余 20 项中 5 项为 AWB 隐藏 IM Bot `/channels/*`、15 项为带 query/字面量路径参数化的已实现路由）、**89** Node RPC 方法（**81/86** 精确匹配，已调用 AWB 允许 RPC **100%** 覆盖；其余 5 项为 4 个已正确实现于 Control Plane `/me/*` REST 的用量接口 + 1 个参考仓无调用点的 `ssh_target_get`）、**7** SSE 令牌、**0** AWB 红线违规、**0** 死代码 transport 导出。
  - 7 项门禁全绿：`parity-audit.mjs --strict-guards` 通过、`cargo test` **8/8**、`cargo check --target wasm32-unknown-unknown` 通过、`tools/dev-proxy/proxy.test.mjs` **2/2**、`nsh check` 通过、`nsh test` **38/38**（含 P2 线缆契约单测与 P2 全链路 E2E）、`./scripts/package-web.sh` 通过（`.nsh/out/Beatrice`，34.1 MB）。
  - 浏览器 1440×900 实机走查确认：**0 `pageerror`**、Solo/Team/11 页签全局设置零重叠零溢出、AWB 隐藏清单 100% 合规。

---

## P3 Production Hardening, Real-Mode Safety & Bilingual i18n Pass（生产级真实联调加固、账号隔离与双语门禁 — *Completed*）

基于独立深度差距审计与 Maker-Checker 交叉核查，针对真实联调（Real Mode）边界安全、跨账号持久化隔离、Team P2 真实数据驱动、高频 SSE 防风暴与中英双语完整性完成全链路 8 波次加固：

- **Solo / SSH FS / Agent 运行时与 Dev-Proxy 加固（Wave 1）**:
  - `nodeM3Client.ts` / `FilesTab.tsx`：`ssh_fs_mkdir`/`ssh_fs_delete`/`ssh_fs_write_chunk` 统一 `{ host, path }` 并严格锚定于 `ssh.dir`（防前导 `/` 或 `..` 路径逃逸），AWB Worktree 操作保留 `rel` 子目录路径；`FilesTab` 新增防静默覆盖的新建文件按钮（`rsb-files-newfile-btn`）与 `editorDraft` 脏保存；`DiffTab` 接入真实 `stagedFiles` 与 `worktree_remove` 清理。
  - `agentManager.ts` / `nodeClient.ts` / `appStore.ts`：为 Node RPC 错误附加 HTTP `status`，`session_get` 仅在确认 `404`/`not_found`/`awb_workspace_not_found` 时重建服务端会话（瞬态 5xx/网络错误不丢 `serverSessionId`/`resumeId`），并支持冷启动 `resume_id` 自动恢复、冷启动模型回退、配置指纹变化自动重建会话、`setSessionEngine` 清空 `resumeId` 及 `worktreePath` 完整透传。
  - `terminalDockStore.ts` / `TerminalTab.tsx`：PTY WebSocket 句柄与输出缓冲提升至 Store 统一管理，切换页签不中断连接，关闭页签与登出/切号时确定性释放全部 PTY。
  - `tools/dev-proxy/proxy.mjs`：静态服务补齐 HTTP `Range` (`206 Partial Content` / 后缀范围 / `416` 越界及 `bytes=-` 拦截)、`HEAD`、流错误监听及畸形 URI/Host `400 Bad Request` 保护。
- **跨账号隔离持久化与 Real-Mode 纯净度（Wave 2）**:
  - `persistence.ts` 及全部 13 个状态 Store：通过 `scopedStorageKey` 将 `customMcpServers`（含 `bearerToken`）、`builtinTools`、`shortcutOverrides`、`helpThread`、`soloAutomations`、`sshWorkspaces`、`orca`、`taskTags`、`schedulerHost` 及空间偏好全部按 `controlPlaneUrl::username` 隔离；Desktop SQLite `SessionExtendedMeta` 持久化 `worktreePath`；异步偏好回放增加单调代际号防跨账号竞态覆盖；`resetAccountScopedStores()` 集中清理全部用户状态、PTY 与草稿；消除模块加载期 Demo 夹具与 Real 模式 `"space-eng"` / `"sess-1"` 兜底泄露。
- **Team P2 真实数据驱动、破坏性确认与 Guest 空间门户（Wave 3）**:
  - `types.ts` / `teamClient.ts` / `teamP2Client.ts` / `teamP2Store.ts`：保留 `comment.revision`、`issue.attachments`、`issue.reactions`、`chatMessage.run_id`/`failure_reason`、`skill.version` 与 `TeamSpaceMember.role: "guest"`；补齐 `GET /team/v1/spaces/:id/share-links`、`fetchRunsBatch` 入库与 `pins/reorder` 行 ID (`pin_id`) + 1-based 排序；全部 Team/Settings P2 面板消除硬编码假 ID 与静默覆盖，增加破坏性操作二次确认、Issue 内联 PR Diff / Run Transcript / 评论操作与 Inbox 内联 Snooze / Unread / Mute+Undo，并新增独立 `role === "guest"` 只读访客门户及侧栏。
- **分桶并集 SSE 调度器与 45s 保活看门狗（Wave 4）**:
  - 新建 `src/state/teamSseDispatcher.ts`：`run:message` 零 HTTP 请求 100ms 批量按 `seq` 合并写入活跃运行日志、`chat:engine_event` 仅节流刷新当前对话、非活跃 `space_id` 仅刷新跨空间未读角标、同窗事件采用脏标记并集（绝不覆盖丢失 `run:completed` 等关键刷新）、Guest 空间 `reset`/`project_access:changed` 严格跳过成员专属接口，并覆盖 30 类 SSE 事件令牌；`teamClient.ts` 为 SSE 流增加 45s 空闲看门狗与 `stop()` 退避定时器即时取消。
- **中英双语全覆盖、品牌卫兵与 7 项门禁验收（Waves 5–8）**:
  - 消除 `App.tsx` / `AppShell.tsx` / `SettingsGeneralPanels.tsx` 残留硬编码产品名与单语文案，对称补齐 **214** 组 `zh-CN` / `en-US` 双语键；在 `scripts/parity-audit.mjs` 增加双语键对称性/缺失检测与硬编码 `"Beatrice"` JSX 卫兵。
  - **独立只读 Maker-Checker 审查**（0 CRITICAL，修复全部 8 项 HIGH 及核心 MEDIUM/LOW 问题并补齐回归单测）。
  - **7 项门禁全绿**：`parity-audit.mjs --strict-guards` 通过（**227** Team REST 路由、**89** Node RPC 方法、**30** SSE 事件令牌、**0** AWB 红线违规、**0** 双语/品牌问题、**0** 死代码导出）、`cargo test` **8/8**、`cargo check --target wasm32-unknown-unknown` 通过、`tools/dev-proxy/proxy.test.mjs` **3/3**、`nsh check` 通过、`nsh test` **42/42**、`./scripts/package-web.sh` 通过（`.nsh/out/Beatrice`，34.2 MB）。
  - **1440×900 浏览器实机走查**：**0 `pageerror`**、Solo / 9 页签右侧栏 / Team / 11 页签设置零重叠零溢出、中英双语切换无原始键泄露、AWB 隐藏清单 100% 合规。

---

## Optimization & Architecture Refactor Pass（性能优化、静默异常治理与严格无环按域拆分 — *Completed*）

在保持 100% 既有功能、线缆契约与对外 barrel 导出兼容的前提下，围绕 Web 首屏加载性能、Real-mode SQLite/Storage 持久化开销、共享工具去重、静默错误可观测性与超长单文件按域拆分完成全量优化重构，并通过独立只读 Maker-Checker 审查（**0 CRITICAL / 0 HIGH**，全部 3 项 MEDIUM 与 4 项 LOW 建议均已修复落地）：

- **Web 预压缩协商与强缓存（`tools/dev-proxy/proxy.mjs`, `tools/dev-proxy/proxy.test.mjs`）**:
  - 支持 `.br` 优先 / `.gz` 降级预压缩静态文件响应（遵循 `Accept-Encoding` 含 `q=0` 排除与空白裁剪），保持原始 MIME 类型并附带 `Vary: Accept-Encoding`；内容哈希资源（`app.*.js`, `nsh.*.wasm` 等）返回 `Cache-Control: public, max-age=31536000, immutable`，`index.html` 与无哈希文件保持 `no-cache`；压缩 200 响应显式返回 `Accept-Ranges: none`，HTTP `Range` 206 请求绕过预压缩并返回 `Vary: Accept-Encoding`，同时补齐编码 NUL 字节（`/%00`）`400` 拦截。
  - 实测首屏传输体积：`app.*.js` `1.1 MB -> 172 KB`（**-84%**），`nsh.*.wasm` `9.7 MB -> 2.5 MB`（**-74%**）。
- **250ms 防抖增量持久化与零跨账号泄露（`src/state/persistence.ts`, `src/state/app/*`）**:
  - 新增 `createDebouncedAccountPersister` 并为 `persistRealAccountState` 增加 `dirtySessionIds` 增量参数：高频会话/消息变更 250ms 合并并仅对脏会话执行 SQLite 行更新，避免全表 O(N×M) 重写；在 `signOut`、`handleAuthExpired` 以及浏览器 `pagehide`/`beforeunload` 前主动 `flush()`，在 `deleteSoloSession` 保留待落盘 SSH 工作区，并在账号切换时丢弃过期 owner 回调。
- **工具去重与静默异常可观测性（`src/utils/base64.ts`, `src/state/diagnosticsStore.ts`）**:
  - 统一抽取栈安全 32 KiB 分块 `bytesToBase64` / `encodeUtf8Base64` / `base64ToBytes`，替换 `nodeM3Client.ts`、`nodeP2Client.ts`、`FilesTab.tsx`、`PluginsSkillsView.tsx` 4 处重复实现；抽取共享 `resolveActiveSpaceId` 替换 3 处重复定义。
  - 新增 `reportSilentError`（忽略 `AbortError`/`"aborted"`，经 `sanitizeLogText` 脱敏 `Bearer` 及 JSON 引号密钥后写入 200 条诊断环缓冲），替换 `appStore`（拆分后各模块）、`agentManager.ts`、`settingsP1Store.ts` 与 `terminalDockStore.ts` 全部后台静默 `.catch(() => undefined)`。
- **6 大超长单文件按域拆分（严格无环 DAG + 精确 barrel 导出）**:
  - `src/i18n/index.ts`（1,783 行 -> **35 行**）拆分为 `zh-CN.ts`（874 行）与 `en-US.ts`（874 行）。
  - `src/transport/teamClient.ts`（2,582 行 -> **13 行** barrel）拆分为 `src/transport/team/{core,spacesApi,issuesApi,orgApi}.ts`（内部 `extractList` 不对外泄露）。
  - `src/transport/teamP2Client.ts`（2,269 行 -> **5 行** barrel）拆分为 `src/transport/teamP2/{chatApi,issuesInboxApi,employeesProjectsApi,orgSpaceApi}.ts`。
  - `src/features/team/TeamOrgP2Panels.tsx`（1,483 行 -> **4 行** barrel）拆分为 `src/features/team/p2/{EmployeeOrgP2Panel,SquadSkillP2Panel,GoalProjectP2Panel,SpaceTemplateP2Panel}.tsx`。
  - `src/state/teamP2Store.ts`（1,417 行 -> 显式命名导出 barrel）拆分为 `src/state/teamP2/{chatP2Store,issuesInboxP2Store,orgSpaceP2Store}.ts`。
  - `src/state/appStore.ts`（3,523 行 -> **84 行** barrel，100% 保留全部 165 项原有导出 + `resolveActiveSpaceId`）按严格 DAG 拆分为 `src/state/app/{coreSignals,workspaceActions,teamShellActions,soloTurnActions,authLifecycle}.ts`（全仓静态依赖检测 **0 运行时循环依赖 / 0 类型循环依赖**）。
  - 同步升级 `scripts/parity-audit.mjs` 支持拆分后的 `src/i18n/`、`src/transport/team{,P2}/`、`src/features/team/p2/` 与 `src/state/app/` 全路径扫描。
- **最终验收数据**:
  - 7 项门禁全绿：`parity-audit.mjs --strict-guards`（**230** Team REST 路由、**89** Node RPC 方法、**30** SSE 令牌、**0** AWB 红线违规、**0** 双语/品牌问题、**0** 死代码导出）、`cargo test` **8/8**、`cargo check --target wasm32-unknown-unknown` 通过、`tools/dev-proxy/proxy.test.mjs` **4/4**、`nsh check` 通过、`nsh test` **44/44**、`./scripts/package-web.sh` 通过。
  - 1440×900 浏览器实机走查确认：**0 `pageerror`**、Solo / Right Sidebar / Team / Settings 中英双语切换与拆分面板均正常渲染、零重叠零溢出。

---

## Experience Polish, Single-Source Branding & Full Module Hygiene Pass（体验打磨、单源品牌改名、零静默异常与全仓 <1,000 行拆分 — *Completed*）

在 `5d2ebc3` 的架构基线上，完成产品级体验深化、一键改名基础设施、全仓静默异常清零、剩余超长文件与测试套件全量拆分，并通过独立只读 Maker-Checker 审查（**0 CRITICAL / 0 HIGH**，全部 2 项 MEDIUM 及 4 项可落地的 LOW 建议均已修复）：

- **单源品牌插值与一键改名 CLI（`src/i18n/index.ts`, `src/i18n/{zh-CN,en-US}.ts`, `scripts/rename-brand.mjs`, `scripts/rename-brand.test.mjs`, `scripts/parity-audit.mjs`）**:
  - `tr()` 自动将非 `app.title` 文案中的 `{appTitle}` 插值为 `t("app.title")`（使用回调替换避免 `$` 特殊序列污染），清理全部非 `app.title` 词条中的硬编码 `"Beatrice"`（`zh-CN` 7 处、`en-US` 6 处），保留 `"app.title": "Beatrice"` 作为唯一品牌真源。
  - 新增零依赖一键改名工具 `scripts/rename-brand.mjs`（支持 `--name` / `--id` / `--dry-run`，仅更新 `app.title` 与 `nsh.json`，绝不污染后端线缆标识如 `beatrice_image`），并在 `parity-audit.mjs` 中固化防回退守卫。
- **全仓静默异常清零（26 文件 / 42 处 -> 0 处 + 审计防回退守卫）**:
  - 将 `src/` 下全部剩余 42 处 `.catch(() => undefined)` 统一接入 `reportSilentError("<scope>", err)`，并在 `scripts/parity-audit.mjs` 新增非测试源码防回退门禁（**0 silent catch violations**）。
- **Solo 与 Team 交互深度打磨（`ToolCallCard.tsx`, `SoloMessageStream.tsx`, `windowSlice.ts`, `TeamMentionPalette.tsx`, `EmployeeChatView.tsx`, `IssueCommentsSection.tsx`, `IssuesBoardView.tsx`, `FilesTab.tsx`）**:
  - Solo 侧新增分域工具调用卡片 [`ToolCallCard`](file:///home/antigravity/fanlegetuan/beatrice-client-nsh/src/features/solo/ToolCallCard.tsx)（Bash/Edit-diff/Read/Search/Web/Agent/Generic 分类徽章、统一 diff 着色、Bash 非零退出码检测与一键复制），并为长消息流接入尾部窗口切片（默认 60 条 + “加载更早消息”，站内搜索时自动全量展开）。
  - Team 侧新增可复用 `@` 成员/数字员工/小队实时检索补全弹窗 [`TeamMentionPalette`](file:///home/antigravity/fanlegetuan/beatrice-client-nsh/src/features/team/TeamMentionPalette.tsx)（同时接入 1:1 员工对话与任务评论区）；看板新增多维筛选条（负责人筛选、按更新/优先级排序、一键清空筛选）、卡片 `‹`/`›` 快捷跨列流转（带 `beatriceTooltip`、真实 `patchIssueAction` 契约与失败自动回滚+报错提示），以及目录/任务长列表头部窗口分页（`sliceHeadWindow`）。
- **全仓剩余 ≥1,000 行文件与测试套件彻底拆分（全仓 `src/` 0 文件 ≥ 1,000 行，0 循环依赖，0 `: any`）**:
  - 传输/状态层：`nodeM3Client.ts`（1,324 -> 4 行 barrel，`nodeM3/{workspaceFsApi,gitSavepointApi,skillsPluginsApi}.ts`）、`team/orgApi.ts`（1,095 -> 691 行，拆出 `employeesChatsApi.ts`）、`app/soloTurnActions.ts`（1,209 -> 677 行，拆出 `soloInteractiveActions.ts`）、`teamP1Store.ts`（1,083 -> 84 行 barrel，`teamP1/{issueP1Store,projectFilesP1Store,spaceSettingsP1Store}.ts`）。
  - UI 视图层：`FilesTab.tsx`（1,055 -> 860 行，拆出 `FilePreviewPane.tsx`）、`IssueDetailPane.tsx`（1,204 -> 821 行，拆出 `IssueCommentsSection.tsx`）、`TeamSpaceSettingsView.tsx`（1,062 -> 568 行，拆出 `TeamSpaceWorkflowMcpTabs.tsx`）。
  - 协议测试集：`src/protocol/protocol.test.ts`（2,195 行 -> 按域拆分为 `coreProtocol.test.ts`、`p1Depth.test.ts`、`p2AndP3.test.ts`、`polishAndResilience.test.ts`），并新增 `{appTitle}` 品牌插值、工具卡分类/diff/退出码、窗口切片、`TeamMentionPalette`、`filterAndSortIssues`、`nodeRpc` 401 刷新重试与 Team SSE 401/断流重连 `reset` 韧性测试。
- **最终验收数据**:
  - 全套门禁通过：`parity-audit.mjs --strict-guards`（**230** Team REST、**89** Node RPC、**30** SSE、**0** AWB 违规、**0** 静默 catch、**0** 双语/品牌问题、**0** 死导出）、`node --test` **7/7**（4 代理 + 3 改名 CLI）、`cargo test` **8/8**、`cargo check --target wasm32-unknown-unknown` 通过、`nsh check` 通过、`nsh test` **48/48**、`./scripts/package-web.sh` 通过（`1.0 MB` JS，`.br`/`.gz` 预压缩就绪）。
  - 全仓静态架构检测：**0** 运行时循环依赖、**0** 类型循环依赖、**0** `: any`、最大源码文件 `942` 行（`teamWaveCStore.ts`）、最大测试文件 `995` 行（`p2AndP3.test.ts`）。
  - 1440×900 浏览器实机走查确认：**0 `pageerror`**、0 原始 `{appTitle}` 泄露、Solo `ToolCallCard` 折叠展开 / `FilePreviewPane` 切换 / Kanban 筛选与 `‹`/`›` 跨列流转 / `@…` 与 1:1 对话 `@` 补全 / `TeamSpaceWorkflowMcpTabs` / 中英双语切换全部实测通过，无界面重叠或横向溢出。




