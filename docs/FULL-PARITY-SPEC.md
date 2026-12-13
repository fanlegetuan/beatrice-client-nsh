# Beatrice NSH Client — 全量功能对齐与剩余迁移总规范（Full Parity Spec）

> 本文档是 `beatrice-client-nsh` 与原版 Beatrice Electron 桌面端（及后端 Control Plane + Execution Node 全部可用接口）逐模块对比后的**全量差异清单与分波次执行规范**。
> 所有接口路径、RPC 方法名与必选字段均已从原后端源码核实，云端 Agent 无需挂载 `/home/allengl/repos/beatrice` 即可独立推进。

状态图例：
- `[DONE]` 已完整迁移并通过测试与 Web 验证
- `[PARTIAL]` 主链路已迁移，仍有二级交互/详情/边界功能待补齐
- `[MISSING]` 原版已具备且适合 AWB 产品模式，NSH 客户端尚未实现
- `[EXCLUDED]` 按原仓 `AWB-隐藏清单.md` 与 `ADR-0039` 明确隐藏或移除，**严禁迁移**
- `[DEFERRED: WINDOWS]` 依赖 Windows 宿主机原生包装器/打包验证，Web/Linux 云端阶段暂不处理

---

## 一、全局模块对齐矩阵

### 1. Solo 工作区、会话与运行链路
| 能力域 | 当前状态 | 说明 / 缺口 | 波次 |
|---|---|---|---|
| 登录与会话生命周期（Real / Demo / Refresh / Revoked） | `[DONE]` | `LoginView.tsx`, `controlPlane.ts`, `appStore.ts` | - |
| Claude Code (`/cc-mgr`) & Codex (`/codex-app-server`) 双引擎 | `[DONE]` | 流式 delta、思考链、工具卡片、权限模式、模型重连与 resume | - |
| `awb://` 与 `ssh://` 双协议项目 & 终端 (`/term`, `/ssh-term`) | `[DONE]` | `awbProfile.ts`, `capabilityGates.ts`, `TerminalTab.tsx` | - |
| 左栏项目树（置顶 / 归档 / 恢复 / 重命名 / 删除 / 拖拽调宽） | `[DONE]` | `SoloSidebarContent.tsx`, `AppShell.tsx` | - |
| 任务标签（12 色板 / 会话点标 / 跨项目交集筛选） | `[DONE]` | `taskTagsStore.ts`, `TaskTagComponents.tsx` | - |
| 页内查找（`Mod+F` / 大小写 / 上下步进 / 徽标清理） | `[DONE]` | `findInPageStore.ts`, `FindInPageBar.tsx` | - |
| 工作区 `.zip` / 多文件导入（名规范化与重名分配） | `[DONE]` | `sanitizeWorkspaceName`, `allocateUniqueWorkspaceName`, `importFilesIntoNewWorkspace` | - |
| 浮动输入框（`/` 与 `@` 面板、附件上传、worktree 分支） | `[DONE]` | `BeatriceComposer.tsx`, `SoloWorkspace.tsx`, `PendingQueueBar.tsx`（含运行中 Token/速率胶囊、中断恢复提示、`team_solo` 协同开关、运行中 Queue/Steer 队列与中途引导） | Wave A / D / P1 |
| 问答向导、4 态计划审查、Todo 进度条与 Rewind 预览 | `[DONE]` | `SoloInteractiveCards.tsx`, `soloInteractionStore.ts`, `claudeRuntime.ts`, `codexRuntime.ts`（AskUserQuestion 向导、Codex `isSecret` 拒绝、`expanded/half/minimized/edit` 计划审查、Sticky Todo 条、`query/rewindFiles` dryRun 预览） | P1 Wave 1 |
| 消息操作栏、会话分支树与单轮变更卡片 | `[DONE]` | `SoloMessageStream.tsx`, `SessionBranchTreeModal.tsx`（Copy/Fork/Retry/Rewind、树状分支切换、TurnChangesCard） | P1 Wave 1 |
| Orca 多工协作与全页工作区浏览/媒体灯箱 | `[DONE]` | `OrcaCollabPanel.tsx`, `orcaStore.ts`, `WorkdirBrowseView.tsx`, `MediaLightboxModal.tsx`, `lightboxStore.ts`（第 9 页签、`ssh://` Worktree 门禁、Real 模式多 Worker 调度/打断） | P1 Wave 2 |
| 持久化定时调度宿主与实时子代理/后台任务流 | `[DONE]` | `schedulerHostStore.ts`, `AutomationsView.tsx`, `rightSidebarExtrasStore.ts`（冷启动 `running->interrupted` 恢复、5 字段 Cron 轮询、`pre-run hook`、实时 `task_started`/`task_updated` & `workflow_progress_get`） | P1 Wave 2 |
| 工作区删除确认 | `[DONE]` | `SoloSidebarContent.tsx` 接入 `deleteNodeWorkspace` (`workspace_delete`) 与 `ConfirmDialog` | Wave A |
| 中断任务恢复提示（Interrupted Tasks Resume） | `[DONE]` | `nodeM3Client.ts` (`session_interrupted_resume_candidates`) + `SoloWorkspace.tsx` 恢复/忽略提示条 | Wave A |
| 全局命令面板与跨模式检索（`Mod+K`） | `[DONE]` | `commandPaletteStore.ts`, `CommandPalette.tsx`, `shortcuts.ts`（`mod+k` 与分级 `escape`）、`TeamSidebarContent.tsx` | Wave A |
| 从当前会话提炼 Skill（Learn / Skill Extraction） | `[DONE]` | `LearnSkillModal.tsx`（会话菜单触发、kebab-case 规范化、生成 `SKILL.md` 并调用 `installSkillAction`） | Wave A |
| Solo 内置 `team_solo` 协同附加开关 | `[DONE]` | `settingsWaveDStore.ts`, `SettingsGeneralPanels.tsx`, `nodeM3Client.ts` (`team_solo_attach`/`team_solo_detach`), `teamClient.ts` | Wave D |
| 自动化任务（Automations）与个人 Plugin / Skill 管理 | `[DONE]` | `AutomationsView.tsx`, `PluginsSkillsView.tsx`, `nodeP2Client.ts`, `p2NodeStore.ts`（含 Codex 页签、`ssh://` 门禁、Skill 真实路径目录浏览器与文本编辑器、Skill/Plugin ZIP 包安装器与 `Picker.pickFiles`、Claude `beatrice_image` MCP 探测挂载） | P2 |

### 2. 右侧栏（Right Sidebar）
| 页签 / 能力 | 当前状态 | 说明 / 缺口 | 波次 |
|---|---|---|---|
| Terminal (`terminal`) | `[DONE]` | `TerminalTab.tsx`, `TerminalDockHost.tsx`, `terminalDockActions.ts`, `terminalDockStore.ts`（默认停靠底部横条并横跨会话区+右栏、侧栏/底部互移即在新位置显示、顶栏 SquareTerminal 开关；`` Ctrl+` `` 底部停靠时切换、侧栏停靠时只打开；收起不杀 PTY，PTY 输出按页签路由到当前挂载的视图（换位置/重开后继续实时输出）；侧栏收起终端回到之前的页签；多标签工作区隔离终端坞、Store 托管 PTY WebSocket 生命周期防泄漏与登出清理、Real `/term` & `/ssh-term` + Demo PTY + UTF-8 分帧重组） | P1 / P3 |
| Review Diff (`diff`) | `[DONE]` | `DiffTab.tsx`, `gitReviewActions.ts`, `nodeP2Client.ts`（`review_evidence` staged/unstaged、Split/Unified `<DiffView>`、`-w` 忽略空白、Stage/Unstage/Discard/Commit/Commit&Push/Push、`git_status`、`awb://` 分支切换及 `worktree_restore`/`worktree_remove` 生命周期） | Wave A / P1 / P2 / P3 |
| Workspace Files (`files`) | `[DONE]` | `FilesTab.tsx`, `nodeP2Client.ts`（目录树、`<Editor>` 脏保存与防覆盖新建文件、`fs_grep`/`fs_rename`/`fs_delete` + `/fs/download`、`git_check_ignore` 置灰、`fs_write_bytes` UTF-8 Base64、`ssh_fs_read_chunk`/`ssh_fs_write_chunk` 路径锚定分块读写、Markdown/SVG/Image/PDF/Drawio 预览） | Wave A / P1 / P2 / P3 |
| Savepoints (`savepoints`) | `[DONE]` | `SavepointsTab.tsx` 完整支持捕获/恢复、变更清单预览（`savepoint_changed_paths`）与删除快照（`savepoint_delete`），统一 `serverSessionId || id` 语义 | Wave A / P3 |
| WebView (`webview`) | `[DONE]` | `WebViewTab.tsx`, `browserCommentStore.ts`（URL 导航、`hasOpenModal()` 隐藏保护、元素批注队列与发送至对话） | P1 Wave 3 |
| Subagents (`subagents`) | `[DONE]` | `rightSidebarExtrasStore.ts` + `SubagentsTasksSideChatTabs.tsx` 展示实时子代理流与 `subagent_settings_*` 同步 | Wave A / P1 |
| Background Tasks (`tasks`) | `[DONE]` | `SubagentsTasksSideChatTabs.tsx` + `visibleBackgroundTasks`（严格过滤 `kind === "agent"`，`task_output_get` / `workflow_progress_get`） | Wave A / P1 |
| Side Chat (`sidechat`) | `[DONE]` | `SubagentsTasksSideChatTabs.tsx` 接入 `model_oneshot` RPC（不污染主会话） | Wave A |
| Orca Collab (`orca`) | `[DONE]` | `OrcaCollabPanel.tsx`, `orcaStore.ts`（多 Worker 协同、Queue/Steer、软/硬上限、禁止嵌套、`ssh://` 门禁） | P1 Wave 2 |
| 多页签栏自适应（9 页签不溢出） | `[DONE]` | `RightSidebarPane.tsx` 横向 `<Scroll horizontal>` Tab 条适配窄宽布局 | Wave A / P1 |

### 3. Team 多人协作模式
| 能力域 | 当前状态 | 说明 / 缺口 | 波次 |
|---|---|---|---|
| ModeSwitcher + 多空间切换 + 分桶合并 SSE & 45s 保活 | `[DONE]` | `ModeSwitcher.tsx`, `teamSseDispatcher.ts`, `teamClient.ts`（置顶/新建空间、分桶并集防抖 100ms/1s、零 HTTP `run:message` 序列合并、`chat:engine_event` 节流、多空间 `space_id` 路由、Guest 空间重连隔离、45s 空闲看门狗重连恢复） | Wave B / P1 / P3 |
| Inbox（收件箱：全部 / 未读 / 归档 / 已读 / 历史分页） | `[DONE]` | `TeamWorkspace.tsx`, `IssueP2Panels.tsx`, `teamClient.ts`（内联 Snooze 24h / Unread / Mute+Undo、`/team/v1/inbox/:id/{read,archive}`、`unarchive`/`unread`/`unsubscribe-archive`/`unread-summary`/`archived/page`） | P2 / P3 |
| My Issues（我的任务）& Issues 多视图（看板/列表/表格/泳道/甘特） | `[DONE]` | `IssuesBoardView.tsx`, `IssueP1Sections.tsx`, `IssueP2Panels.tsx`（5 视图含甘特图、`TeamSavedViewsBar` CRUD、批量修改/删除、自然语言 Quick Create、Trigger Preview、Facets、Space Runs 流） | Wave C / P1 / P2 |
| Issue Detail（属性、时间线、交付物、阻塞、查重、子任务、交接、评论、Runs） | `[DONE]` | `IssueDetailPane.tsx`, `IssueP1Sections.tsx`, `IssueP2Panels.tsx`（保留 `comment.revision`/`issue.attachments`/`issue.reactions`、内联评论编辑/删除/转子任务/PR Diff/Run Transcript、Reactions、Inbox Read/Snooze、`child_done` 覆盖、Workflow Handoff、Runs 批量/消息流/重试上下文、Blob 元数据/缩略图、附件删除） | Wave C / P1 / P2 / P3 |
| Goals / Projects / Autopilots 列表与项目云资源 | `[DONE]` | `TeamGoalsProjectsView.tsx`, `ProjectCloudFilesPanel.tsx`, `TeamAutopilotsUsageView.tsx`, `TeamOrgP2Panels.tsx`（Goal 合并保护与详情编辑、Project 订阅/`PUT .../archive`/`POST .../workflow`/私有项目/视图偏好/SSH 目录浏览/文件读写与 Git 大小、Autopilot 投递详情，严格零 SVN） | Wave C / P1 / P2 |
| Digital Employees / Squads / Skills 目录与 1:1 聊天 | `[DONE]` | `TeamAiDirectoryView.tsx`, `EmployeeP1AndUsageErrorsPanels.tsx`, `EmployeeChatP2Controls.tsx`, `TeamOrgP2Panels.tsx`（保留 `run_id`/`failure_reason`/`skill.version`、员工工作区/技能/磁盘/修订记录/用量/取消任务/移交/AI 草稿构建器、1:1 聊天逐条队列取消/唤醒/指令/交互/文件访问/草稿恢复、Squad 实时状态、Skill `PUT` 乐观锁更新/标签/刷新/版本/URL 与本地导入） | Wave B / C / P1 / P2 / P3 |
| Team 空间设置（`settings` 12 个 AWB 安全子页签与独立 Guest 门户） | `[DONE]` | `TeamSpaceSettingsView.tsx`, `TeamSpaceSettingsP1Tabs.tsx`, `TeamOrgP2Panels.tsx`, `TeamWorkspace.tsx`（12 子页签、独立 `role === "guest"` 只读访客门户与侧栏、`GET /share-links` 加载与吊销、Pin `pin_id` 1-based 排序、Leave Space、VCS Webhook 轮换、Workflow Brief 与列交接 `PUT /workflows/:id/handoffs/:statusKey`） | Wave B / P1 / P2 / P3 |
| Team 模板市场与预览/发布/安装管理（`templates`） | `[DONE]` | `TeamTemplatesView.tsx`, `TeamOrgP2Panels.tsx`（浏览/预览/安装/撤销、空间模板发布/安装历史/新版本/下架） | Wave C / P2 |
| Team 用量总览与失败追踪（`usage`） | `[DONE]` | `TeamAutopilotsUsageView.tsx`, `EmployeeP1AndUsageErrorsPanels.tsx`（`[Usage | Errors]` 子页签、30 天执行趋势与失败明细分析） | Wave D / P1 |

### 4. 全局设置与本地工具（11 个 AWB Tab）
| 设置 Tab | 当前状态 | 说明 / 缺口 | 波次 |
|---|---|---|---|
| `general` / `appearance` / `language` / `account` / `builtin-tools` / `shortcuts` | `[DONE]` | `SettingsGeneralPanels.tsx`, `SettingsAdvancedPanels.tsx`, `SettingsP1Panels.tsx`, `SettingsP2UsagePanels.tsx`（个人 Custom MCP CRUD 与 Claude/Codex 透传、Computer Use 状态、快捷键录制器与冲突检测、Server Profile 资料同步 `/team/v1/me/profile`；零排除项） | Wave A / D / P1 / P2 |
| 个人设置搜索（`SettingsView.tsx`） | `[DONE]` | `settingsWaveDStore.ts` (`SETTINGS_SEARCH_SECTIONS`, `searchSettingsSections`) 覆盖 11 个可见 Tab 跨分区关键词深搜与跳转高亮（严格排除 AWB 隐藏项） | Wave D |
| `personalization`（个性化：Prompt、Memory、流式过渡） | `[DONE]` | `SettingsGeneralPanels.tsx`, `SoloMessageStream.tsx` 接入 `memory` RPC 读取/编辑/清除与持久化对话密度切换（`comfortable`/`compact`） | Wave D |
| `providers`（模型目录 + Subagent 模型） | `[DONE]` | 只读 Server Catalog 与 `subagent_settings_*` | - |
| `usage`（额度、订阅配额窗与跨节点/组长用量） | `[DONE]` | `SettingsAdvancedPanels.tsx`, `SettingsP2UsagePanels.tsx`（`operator_usage` 柱条、`claude_subscription_usage`/`codex_subscription_usage` 订阅配额窗、Control Plane `/me/usage-history`/`/me/usage-task-ranking`/`/me/usage-task-totals`/`/me/node-usage` 个人历史与节点组长报表） | Wave D / P2 |
| `remote-control`（Server SSH 主机与远端项目） | `[DONE]` | `SettingsAdvancedPanels.tsx`, `SettingsP2UsagePanels.tsx`（`ssh_host_update` 内联编辑、`ssh_host_secret` 已存凭证查验、`ssh_project_add`/`ssh_project_remove` 远端项目绑定与 Server 托管密钥指引，严格不读本机 `~/.ssh`） | Wave D / P2 |
| `about`（版本、存储统计、转录检查、诊断上报与 AWB 反馈） | `[DONE]` | `diagnosticsStore.ts`, `SettingsAdvancedPanels.tsx`, `SettingsP1Panels.tsx`, `SettingsP2UsagePanels.tsx`（200 条脱敏日志上报、`personal_stat`、只读 `transcript_list`/`transcript_read`、帮助/排查卡及 `/team/v1/feedback-updates` + `issue_get` 反馈追踪） | Wave D / P1 / P2 |

### 4.5 UI 布局与视觉对齐（与接口对齐分开计）
> 接口/RPC 覆盖率不代表界面一致。本节按参考仓 `apps/desktop/src/renderer` 逐组件核对，详见 `parity-manifest.json` → `uiLayoutParity`。

| 能力域 | 当前状态 | 说明 / 缺口 |
|---|---|---|
| 设计令牌（颜色 / 字号 / 圆角 / 间距 / 动效 / 字体栈） | `[DONE]` | `generated-themes.ts`（每主题 519 个上游颜色键，`themeColor(key)`）、`src/theme/scale.ts`、`scripts/align-type-scale.mjs`；阴影/遮罩改用上游 `shadow-menu`/`shadow-soft-panel`/`overlay-modal`（`src/theme/elevation.ts`），开关与发送/停止按钮改用 `switch-*`/`send-btn-*` 令牌。剩余字面颜色均为有意保留：团队标签（用户数据）、实心状态按钮上的白字（同上游 `text-white`）、移植版独有的壁纸遮罩 |
| 底部终端坞与顶栏终端开关 | `[DONE]` | 见上表 Terminal 行；已对齐 `WorkspaceTerminalTabs` 右键菜单（仅列对侧停靠 / 条件重启 / 关闭）与 `ExitedBadge`（退出码 / 已回收） |
| 侧栏 Rail（78px）/ 悬停 Peek 抽屉、浮动 Chrome 按钮簇、窗口控制与全局横幅 | `[PARTIAL]` | 已完成（**M1 全部 3 批 18/18 覆盖：0 missing，17 partial，1 excluded `GlobalDropImportListener`**）：第 1 批浮动 `ChromeActions` + `MenuButton`、`ContentHeader`、`WindowControls`（含 `<Window closeOnPress={false}>` 流式关闭确认与 20% `WindowClosingOverlay`）、`windowDrag`；第 2 批 `AttentionDot`、`useSidebarPeek`/`sidebarPeekModel`、`railPanelStore` + `RailPanelHost` + `SidebarRail`、`SidebarTopNav`；第 3 批 `CredentialStoreBanner`（`warning-bg-soft`/`warning-fg`、进程级 dismiss 与恢复/登出重置、`confirm-*` 400px 排查弹窗接入 `hasOpenModal` 与全局 Esc、Storage 凭证读写健康驱动）与 `AwbOfflineBanner`（`{appTitle}` 提示、`RefreshCcw` 旋转重试胶囊、macOS 本地网络 URI 跳转、重连自动清除 dismiss，均位于 `ContentHeader` 之下、`FadeSwitcher` 之外）。待完成：图形宿主截图比对 |
| 右栏外框、页签栏、空态/错误隔离与全页签（M4） | `[PARTIAL]` | 已完成（**M4 全部 3 批 21/21 覆盖：0 missing，21 partial**）：第 1 批外框与空态/错误隔离（6 项：`TabBar`/`AddTabDropdown`/`TabOverview`/`EmptyState`/`TabBodyErrorBoundary`/`CenteredState`，含 `right-tab-prev`/`next`、弹出窗关闭/合并状态同步与账号隔离 `openRightSidebarTabs` 持久化）；第 2 批 Review 与 Files 预览（5 项：`PlainUnifiedDiff`/`ImageDiffPreview`/`MarkdownDiffPreview`/`DirectoryContents`/`InlineHtmlPreview` + 单 hunk `git apply` 契约与 `partialAllowed`/还原确认）；第 3 批资源用量/Subagents/WorkflowTree/BrowserChrome/TerminalTabs（`ResourceUsageBody` 32/42/28/44px 表格·PID tie-breaker·360px 断点·远程 fail-closed·命令面板唤起·零 Pi、`SubagentDetailView`/`SubagentConversationStream`/`SubagentToolCard` 44px 顶栏右侧状态图标·3 级工具配对·JSON 格式化、`WorkflowProgressTree`/`WorkflowAgentStrip` 双源合并·终态文件回填覆写·`phaseIndex` 序·严滤 `kind==="agent"`、`BrowserChrome` 40px 栏·上游 `parseOmnibox`·`about:blank`/非 HTTP 菜单禁用、`WorkspaceTerminalTabs` 对侧停靠右键菜单与 `ExitedBadge`），均已通过全量五项门禁（`nsh test` 196/196）与 3 轮独立 Maker-Checker 审计。待完成：图形宿主逐页视觉截图比对（DoD #4） |
| 消息流组件（导航轨、回到底部、工具调用分组、思考卡、Todo 卡、生成文件卡、用户消息编辑、引用选区、Markdown 表格/代码高亮/流式淡入、错误卡与横幅、媒体灯箱、行内 chip 与 RichAnswer） | `[PARTIAL]` | 已完成（**M2 全部 6 批 47/47 覆盖：0 missing，45 partial，1 excluded，1 deferred**）：第 1 批 Markdown 渲染（`MarkdownRenderer`、`MarkdownTableModal`、`MarkdownDiffBlock`、`MarkdownMermaidBlock`、`MediaLightboxModal`、流式修复与淡入）；第 2 批消息流导航（`MessageNavRail`、`NewMessageIndicator`、`JumpToBottomChip`、`PrevMessageJumpChip`、`TopRightChipStack`、`MessageNavRailCell`）；第 3 批用户消息与操作栏（`UserMessageBubble`、`UserMessageEditBox`、`InlineReferenceChip`、`QuoteChip`、`SelectionQuoteButton`、`AssistantMessageRow`、`MessageActionBar`，`CopyAsImageBlock` 记为 `deferred`）；第 4 批卡片族（`TodoListCard`/`InlinePlanCard`、`GeneratedFilesCard`、`AgentTaskCard`/`WorkflowAgentStrip`、`SessionHandoffCard`、`SystemCard`/`SystemContextCard`、`McpAppCard`，`HookTaskCard` 按 AWB 隐藏清单 `excluded`）；第 5 批错误与横幅（`ErrorNotice`、`ProviderErrorExplanation`、`ErrorMessageCard`、`ErrorBanner` AWB 专用规则、`InterruptedTurnBanner`、`ErrorTailErrorBanner`、`CredentialSwitchWaitBanner`、`ContextUsageNoticeBanner`、`WorktreeRestoreBanner`）；第 6a 批媒体与灯箱（`ChatImageView`/`ImageMissingPlaceholder` 280×180 与 >3:1 长图顶部裁切 + 480×420 等比缩放、`ChatVideoView`、`VideoSitePreview` YouTube 解析与 `<WebView>` 弹窗门禁、`ChatAudioCard` 28px 反色播放钮与全局互斥总线、`MediaLightboxModal` 视频/快捷键缩放翻图/断链关闭、`ToolPayloadLightbox` diff/json/text 与可编辑页脚、`TextLightbox` 1s 宽限/10MB 超大守卫/危险扩展名定位与 SQLite `mediaItems` 持久化）；第 6b 批行内 chip、用户链接与 `RichAnswer`（`SessionLinkChip`/`ProjectLinkChip`/`SettingsLinkChip`/`SentAgentReferenceChip`/`UserMessageImageLink`/`UserMessageUrlLink` 三协议安全解析与边界截断、`RichAnswer` 26 原语细粒度响应式渲染/严格色板与禁 `data:` SVG XSS/`literalText+independent` 发送/`richAnswerText` 复制/负值柱状图偏移/水合防竞态账号隔离持久化与 SQLite `agentReferences`）；工作组、紧凑 `AgentActionRow`、无边框思考卡。待完成：图形宿主逐页视觉截图比对（DoD #4） |
| 输入框与模型选择器（M3） | `[PARTIAL]` | 已完成（**M3 全部 5 批 36/36 覆盖：0 missing，35 partial，1 excluded**）：第 1 批统一模型选择器（7 项）；第 2 批核心控件（6 项：`PermissionSelector`、`FullAccessConfirmContent`、`FastModeToggle`、`AgentSelect`、`PlanModeIndicator`、`SendButton`）；第 3 批目标与计划（6 项：`GoalAdvancedLimits`、`GoalIndicator`/`EditGoalDialog`、`NewGoalDialog`、`PinnedPlanPanel`、`PlanViewerCard`、`PlanActionCard`）；第 4a-1 批工作树/投递提示/待发队列（5 项：`WorktreeChipsRow`、`WorktreeCreatingOverlay`、`SendDeliveryTip`、`PendingQueuePanel`、`worktreeQueueModel`，`TakeoverMask` 按 AWB 隐藏清单排除）；第 4a-2 批项目与面板（5 项：`FolderPickerPopover`、`AddRemoteProjectDialog` SSH-only、`ExtraDirsButton`、`AtMentionPanel`、`SlashCommandPalette`）；第 4b 批首页用量面板（3 项：`HomeUsageDashboard`、`UsageHeatmap`、`UsageDailyBars`，140 天 Real 刷新与 2s 轮次防抖、设置页蓝色 token 交互热力图）；第 5 批原生 NSH `RichEditor` 编辑器节点（4 项：`MentionChipNode`、`PastedTextChipNode`、`ComposerQuoteNode`、`ListComposerTextarea` + `ComposerRichInput`；含 `parseDOM`/`toDOM` 剪贴板回环、>=24 行/4000 字符折叠与按 `pos` 事务编辑、320×256 等宽预览浮层、深链与工作区路径粘贴管线、富文本链接纯文本回退、结构化列表与纯文本前缀光标级续行/退格退出）均已通过全量五项门禁（`nsh test` 161/161）与独立 Maker-Checker 审计。待完成：图形宿主逐页视觉截图比对（DoD #4） |
| 设置页组件（M5） | `[PARTIAL]` | 已完成（**M5 全部 3 批覆盖：0 missing，所有在列组件均已落地，AWB 隐藏项严格排除**）：第 1 批（4 项：`settingsRowClasses`、`NotificationSection`、`WindowBehaviorSection`、`LinkOpenSection`）；第 2 批（3 项：`FontFamilyPicker`+`AppearanceFontsSection` 界面/代码/终端字体与 14/14/13 字号滑块·Rule-20 串行持久化·终端实时生效、`LayoutResetControl` 全量写盘 await 与失败提示、`SoloTaskPreferencesSection` 默认项目路由展开刷新与完整上游保护集 60m+focus 闲置自动归档）；第 3 批（4 项：`CompactionSection` 50-95% 滑块·仅 Claude Code 标签·300ms 串行防抖与卸载刷盘、`QuotaRetrySection` 挂载 Solo 通用与 Team 空间偏好并接入 `GET/PATCH /team/v1/me` 与 epoch/切账号竞态保护、`AwbSshBrowseDialog` 单/多主机远端目录浏览·隐藏目录切换·前后双查重·`hasOpenModal`/Esc 忙态守卫、`TipsSection` 整合提示词建议·静默加密重试 Rule-20·消息导航轨且严排 `ChatEmbeddingCell`），均已通过全量五项门禁（`nsh test` 210/210）与 3 轮独立 Maker-Checker 审计。待完成：图形宿主逐页视觉截图比对（DoD #4） |
| 团队协作 UI 深度对齐（M6） | `[PARTIAL]` | 已完成（**M6 全部 6 批 23/23 覆盖：0 missing，23 partial，1 excluded `ChannelsSettings`，全量五项门禁 `nsh test` 251/251 与 6 轮独立 Maker-Checker 审计全绿**）：第 1 批（`TeamLayout`/`ModeSwitcher`/`PinnedNav`/`InboxPage`/`InboxEmptyState`）；第 2 批（`MyIssuesPage`/`IssuesPage` 五视图、筛选/显示、SavedViews、BatchBar）；第 3 批（`IssueDetailPage`/`CommentEditor`）；第 4 批（`EmployeesPage`/`EmployeeDetailPage`/`ChatPage`/`ChatWindow`）；第 5 批（`GoalsPage`/`ProjectsPage`/`ProjectFilesPage`/`AutopilotsPage`/`SquadsPage`/`SkillsPage`/`UsagePage` 7 个组织目录页，严格零 SVN）；第 6 批（`SpaceSettingsLayout`/`TemplatesSettings`/`WorkflowsSettings` 与独立 `TeamGuestPortalView` 访客门户：224px 侧栏+搜索 1600ms 跳闪+4 组 12 个 AWB 安全页签且严排 `ChannelsSettings`、`SettingsScopeBadge`、`ReadOnlyNotice`、General 24 图标/前缀预览/离开与所有者删空间及 `spaceDetailSnapshot` 保存同步、Members 成员/分享链接双子页与最多 100 项访客授权、issue/skill 双域标签、Workflows 3 模板 `new_status` 契约+Handoff/Brief+4 类 `StatusLibrary`、Wakeups 从 `space.settings` 水合+独立局部 PATCH+4000B UTF-8 校验、Properties 全 11 类型与 20 活跃上限、Quick Actions 创建者私有门控、MCP `PUT` 更新、Preferences 7×3 建任务矩阵与账号隔离持久化、Notifications 8 组+切空间/拉取失败防覆盖重置、Code/GitLab 命名空间编辑+Webhook 轮换确认与一次性密钥展示、Templates Real 安装历史自动水合、Guest 门户 13 个 `/guest/*` 端点+切空间清空与偏好加载门控，8 项审计发现全部修毕回归）。待完成：图形宿主逐页视觉截图比对（DoD #4） |
| 逐页截图比对 | `[PARTIAL]` | M0 基础设施已就绪：`scripts/capture-visual-baseline.test.tsx`（3 视口 × 2 主题 × 7 确定性 Demo 场景，无头流程校验已入 `nsh test`）、`scripts/capture-nsh-screenshots.sh` 与纯 Node `scripts/visual-diff.mjs`（像素热力图 + HTML 对比画廊）；需在 GTK4 / Windows / macOS 图形宿主与上游 Electron 实拍 PNG 比对 |

### 5. 明确排除与延后清单（红线）
- `[EXCLUDED]`（来自 `AWB-隐藏清单.md` & `ADR-0039`，**严禁迁移**）：
  - IM 机器人配置、语音输入与麦克风按钮、云端计费（Billing/Plans）、Keep-Awake 保持唤醒、实验性功能（LSP Beta）、智能通讯录、默认终端 Shell、读取用户桌面 `~/.ssh`、TapDB 埋点/服务条款/社交链接、我的设备（device-link）、飞书/微信/Slack 内置插件、本地插件市场/Ghost 插件页、日文/韩文语言选项、导出会话 `.cshare`、同步本地 Codex rollout、Codex 401 `codex login`/同步登录态按钮、**后台任务页里的 `kind === "agent"` 子代理条目**、团队项目 **SVN 仓库**、会话菜单“移动到项目”、Pi 引擎。
- `[DEFERRED: WINDOWS]`：
  - `nsh package --target windows` 安装包构建、Windows Pinyin/Sogou IME、WebView2 层级实机验收。

---

## 二、4 个执行波次（推荐云端按 Wave A -> B -> C -> D 逐批落地并验证）

> **每完成一个 Wave**：跑一次 `nsh check` 与 `nsh test`，确认通过后再继续下一 Wave；全部完成后跑全套 6 项门禁与无头浏览器 Web 实机验收并提交到 **`master`**。

### Wave A（P0）：导航中枢、右侧栏 8 页签完整化与 Solo 关键弹窗
1. **全局命令面板与团队检索（`Mod+K`）**：
   - `src/state/commandPaletteStore.ts` + `src/components/CommandPalette.tsx`（聚合 Workspace、Session、Task Tags、Team Issues/Goals/Projects/Employees/Squads/Skills 及快捷指令）。
   - `src/state/appStore.ts` 将所有弹窗纳入 `hasOpenModal`；`src/app/shortcuts.ts` 绑定 `mod+k` 与分级 `escape` 关闭顺序；`TeamSidebarContent.tsx` 加入 `team-search-btn`；`SettingsAdvancedPanels.tsx` 补录快捷键条目。
2. **右侧栏扩展 3 个页签 + 滚动 Tab 条**：
   - 扩展 `RightSidebarTab`（`subagents`, `tasks`, `sidechat`），新建 `src/state/rightSidebarExtrasStore.ts` 与 `src/features/right-sidebar/SubagentsTasksSideChatTabs.tsx`。
   - `visibleBackgroundTasks` 严格执行 `item.kind !== "agent"`；`sidechat` 调用 Execution Node `model_oneshot`（Demo 模式离线模拟）。
   - `RightSidebarPane.tsx` 改为横向滚动 Tab 条以容纳全部 8 个页签。
3. **右侧栏现有页签补齐 + 工作区删除 + Learn Skill + 中断恢复**：
   - `FilesTab.tsx` 增加内容搜索（`fs_grep`）、重命名（`fs_rename`）、删除文件（`fs_delete` + `ConfirmDialog`）与下载（`GET /fs/download`）。
   - `DiffTab.tsx` 增加分支/工作树状态查看（`git_status`, `git_exec`，严格按 `isWorktreeSupportedForWorkdir` 对 `ssh://` 门禁）。
   - `SavepointsTab.tsx` 增加恢复前变更文件清单预览（`savepoint_changed_paths`）与删除快照（`savepoint_delete`）。
   - `SoloSidebarContent.tsx` 为工作区行添加删除按钮与二次确认弹窗（`deleteNodeWorkspace`）。
   - 新建 `src/features/solo/LearnSkillModal.tsx`（从活跃会话提炼 `SKILL.md` 草稿，调用 `m3Store.ts` 的 `installSkillAction` 安装）并在会话菜单添加触发项。
   - 会话列表加载时支持查询 `session_interrupted_resume_candidates` 并在 `SoloWorkspace.tsx` 展示可关闭/恢复的提示条；会话流运行期间在顶栏或 Composer 展示实时 Token 计数胶囊（`RunningTokenCount`）。

### Wave B（P1）：团队空间设置（`settings`）、新建空间与数字员工生命周期
1. **Control Plane Team 接口扩充（`src/transport/teamClient.ts`）**：按附录真实字段契约补全 Space CRUD/pin、Members、Labels、Quick Actions、Space MCP Servers、Create/Manage Employee 接口。
2. **团队空间设置页（`src/state/teamSpaceSettingsStore.ts` + `src/features/team/TeamSpaceSettingsView.tsx`）**：
   - 在 `TeamSidebarContent.tsx` `FOOTER_NAV` 加入 `settings`（`team-nav-settings`），在 `TeamWorkspace.tsx` 路由到 `TeamSpaceSettingsView`。
   - 6 个子页签：`general`（改名/描述/前缀/复制邀请链接）、`members`（成员角色列表与增删）、`labels`（标签 16 进制色值新建/删除）、`workflows`（流转状态列表与新增/排序）、`quick-actions`（快捷命令 CRUD）、`mcp`（空间 MCP Server JSON 配置 CRUD）。
3. **新建团队空间与数字员工**：
   - `ModeSwitcher.tsx`（Team 模式）添加 `+` `AppPopover`（`team-new-space-btn`，触发按钮不写冗余 `onPress`），自动生成小写连字符 `slug` 调用 `POST /team/v1/spaces` 并切换。
   - `TeamAiDirectoryView.tsx` 在员工页添加新建数字员工表单（`name`、`engine`、`model` 必填、指令/描述），并添加员工详情侧面板支持 `/env`、`/ssh-hosts`、`/mcp-servers` 绑定与归档/恢复/复制。

### Wave C（P1）：Team 任务与目录详情深度对齐
1. **Issues 批量与高级字段 (`IssuesBoardView.tsx`, `IssueDetailPane.tsx`)**：
   - 多选 Issue 批量改状态/优先级/删除（`issues/batch`, `issues/batch-delete`）。
   - Issue 详情支持标签挂接/摘除（`issues/{id}/labels`）、自定义属性、子任务创建（`parent_issue_id`）、定时唤醒 CRUD（`issues/{id}/wakeups`）、Quick Actions 一键运行（`issues/{id}/quick-actions/{qa_id}/run`）、Pull Requests 链接（`issues/{id}/pull-requests`，不加 SVN）。
2. **Goals / Projects / Autopilots / Squads 详情页**：
   - Goals：详情弹窗展示 `/runs`，支持 `pause` / `reopen` / `cancel` / `resume` 与目标评论。
   - Projects：展示进度 `/progress`、动态 `/activity` 与成员管理 `/members`。
   - Autopilots：展示执行历史 `/autopilots/{id}/runs`，支持 `stop`、`replay`、`cron-preview` 与手动触发。
   - Squads & Skills：小队成员增删/复制（`squads/{id}/members`），Skill 文件读取与版本回滚（`skills/{id}/files`, `/versions`）。
3. **Team Chat 完善 & Space Templates**：
   - 1:1 Chat 列表支持置顶 `/pin`、归档 `/archive`、删除、标为已读 `/read` 与重生标题 `/title/regenerate`。
   - 团队目录提供空间模板浏览与预览安装（`/v1/templates` -> `/preview` -> `/install`）。

### Wave D（P2）：设置深度搜索、内存记忆、用量报表与运维工具
1. **全局设置关键词深搜**：在 `SettingsView.tsx` 为 11 个可见 Tab 建立二级分区与配置项关键词索引，搜索跳转高亮对应卡片（同时严格排除 `AWB-隐藏清单` 中隐藏的分区）。
2. **个性化 Memory 与对话密度**：接入 Node RPC `memory`（查看/编辑/清除用户记忆条目），添加消息列表紧凑/舒适排版切换（持久化到 `Storage`）。
3. **用量图表与明细**：`SettingsAdvancedPanels.tsx` Usage 面板接入 Node RPC `operator_usage` 与 Team `usage/employee-run-counts`，绘制 NSH 原生分组用量柱条。
4. **工作区转录查看器与 SSH 编辑**：添加只读会话转录检查器（`transcript_list`, `transcript_read`）与存储统计（`personal_stat`）；`SettingsAdvancedPanels.tsx` 支持 `ssh_host_update` 编辑已配置主机；提供 `team_solo_attach` / `team_solo_detach` 开关。

---

## 三、附录：已核实的后端真实接口契约（严禁臆造字段）

### 3.1 Execution Node JSON-RPC（`POST /rpc` via `nodeRpc`）
已于 `awb_node/rpc.py` 核实存在且直接可用的方法名（客户端只需封装缺口方法，无需改服务端）：
- **工作区与文件**：`workspace_list`, `workspace_create`, `workspace_get`, `workspace_delete`, `fs_list`, `fs_tree`, `fs_grep`, `fs_read`, `fs_write`, `fs_write_bytes`, `fs_mkdir`, `fs_rename`, `fs_delete`, `fs_extract_archive`, HTTP `POST /fs/upload`, HTTP `GET /fs/download?workspace=...&path=...`
- **Git & Savepoint & Worktree**：`review_evidence`, `git_status`, `git_check_ignore`, `git_exec`, `savepoint_capture`, `savepoint_marker`, `savepoint_list`, `savepoint_changed_paths`, `savepoint_restore`, `savepoint_delete`, `worktree_detect`, `worktree_branches`, `worktree_suggest_name`, `worktree_create`, `worktree_remove`, `worktree_restore`
- **会话与运行态**：`session_create`, `session_get`, `session_interrupted_resume_candidates`, `session_set_resume`, `session_set_engine`, `model_oneshot`, `workflow_progress_get`, `task_output_get`, `transcript_list`, `transcript_read`, `subagent_settings_get`, `subagent_settings_set`
- **用量、记忆、协同与诊断**：`quota_status`, `operator_usage`, `claude_subscription_usage`, `codex_subscription_usage`, `memory`, `personal_stat`, `team_solo_attach`, `team_solo_detach`, `client_log_upload`
- **SSH 主机与远程 FS**：`ssh_host_list`, `ssh_host_add`, `ssh_host_update`, `ssh_host_remove`, `ssh_host_test`, `ssh_host_secret`, `ssh_target_get`, `ssh_target_set`, `ssh_fs_list`, `ssh_fs_tree`, `ssh_fs_stat`, `ssh_fs_read`, `ssh_fs_read_chunk`, `ssh_fs_write`, `ssh_fs_write_chunk`, `ssh_fs_mkdir`, `ssh_fs_rename`, `ssh_fs_delete`

### 3.2 Control Plane Team REST（经 `/team/...` 路由）
已于 `awb_cp/team/*.py` 核实关键路径与必选字段：
- **空间与成员 (`spaces.py`)**：
  - `POST /team/v1/spaces` -> `{ name, slug, issue_prefix?, description? }`（**`slug` 必填**，仅 `[a-z0-9-]`）
  - `PATCH /team/v1/spaces/{space_id}` -> `{ name?, description?, context?, issue_prefix?, icon?, settings? }`
  - `PUT /team/v1/spaces/{space_id}/pin` -> `{ pinned: boolean }`
  - `GET /team/v1/spaces/{space_id}/members`, `GET /team/v1/spaces/{space_id}/candidates?q=`, `POST /team/v1/spaces/{space_id}/members`, `PATCH/DELETE`
- **数字员工 (`employees.py`)**：
  - `POST /team/v1/spaces/{space_id}/employees` -> `{ name, engine: "claude" | "codex", model, description?, instructions?, effort?, access?: "private" | "space" | "members" }`（**`name` 与 `model` 必填**；客户端内部使用 `"claude-code" | "codex"`，由 `teamClient.ts` 的 `toTeamEmployeeWireEngine` / `fromTeamEmployeeWireEngine` 与服务端线缆值 `"claude" | "codex"` 双向映射）
  - `PATCH /team/v1/employees/{employee_id}`, `POST .../archive`, `POST .../restore`, `POST .../copy`, `GET/PUT .../env`, `GET/POST/PUT/DELETE .../ssh-hosts`
- **标签、状态与工作流 (`issues.py`, `workflows.py`)**：
  - `POST /team/v1/spaces/{space_id}/labels` -> `{ name, color (#rrggbb), description?, resource_type?: "issue" | "skill" }`
  - `PATCH/DELETE /team/v1/labels/{label_id}`, `POST/DELETE /team/v1/issues/{issue_id}/labels`
  - `POST /team/v1/spaces/{space_id}/statuses`, `PATCH /team/v1/spaces/{space_id}/statuses/reorder`, `PATCH/DELETE /team/v1/statuses/{status_id}`
  - `GET/POST /team/v1/spaces/{space_id}/workflows`, `PATCH/DELETE /team/v1/workflows/{workflow_id}`, `PUT /team/v1/workflows/{workflow_id}/handoffs/{status_key}`
- **快捷动作、MCP 与模板 (`quick_actions.py`, `mcp.py`, `templates.py`)**：
  - `POST /team/v1/spaces/{space_id}/quick-actions` -> `{ name, visibility: "private" | "public", target_type, target_id, prompt, description? }`（注意用的是 **`prompt` + `visibility` + `target_type` + `target_id`**）
  - `PATCH/DELETE /team/v1/quick-actions/{qa_id}`, `POST /team/v1/issues/{issue_id}/quick-actions/{qa_id}/run`
  - `POST /team/v1/spaces/{space_id}/mcp-servers` -> `{ name, config: Record<string, unknown> }`（注意用的是 **`config`** 对象），`PUT/DELETE /team/v1/spaces/{space_id}/mcp-servers/{server_id}`
  - `GET /team/v1/templates`, `GET /team/v1/templates/{id}`, `POST /team/v1/templates/{id}/preview`, `POST /team/v1/templates/{id}/install` -> `{ space_id, items: Record<key, { action, name?, engine?, model?, effort?, env? }> }`（`templates.py:437-499`，必填 `items`）, `POST /team/v1/template-installs/{install_id}/undo`
  - `POST /team/v1/spaces/{space_id}/employees/beatrice` -> `{ engine: "claude" | "codex", language: "zh" | "en", model?, effort? }`（`employees.py:960-971`，`model` 非空时必须成对携带 `effort` 字段，空串亦可）
  - `POST /team/v1/me/onboarding/complete` -> `{}`（完成/跳过/进入空间时记录 `onboarded_at`）
- **任务增强、唤醒、目标/项目/自动任务详情 (`issues.py`, `wakeups.py`, `vcs.py`, `goals.py`, `projects.py`, `autopilots.py`, `squads.py`, `skills.py`, `chat.py`, `usage.py`)**：
  - `POST /team/v1/spaces/{space_id}/issues/batch`, `POST .../issues/batch-delete`, `GET/POST/DELETE /team/v1/issues/{id}/wakeups`, `GET/POST/DELETE /team/v1/issues/{id}/pull-requests`
  - `POST /team/v1/goals/{id}/{pause,reopen,cancel,resume,comments}`, `GET /team/v1/goals/{id}/runs`
  - `GET /team/v1/projects/{id}/{progress,activity,members}`, `POST/DELETE /team/v1/projects/{id}/members`
  - `GET /team/v1/autopilots/{id}/runs`, `POST /team/v1/autopilots/{id}/runs/{run_id}/{stop,replay}`, `POST /team/v1/spaces/{space_id}/autopilots/cron-preview`
  - `GET/POST/PATCH/DELETE /team/v1/squads/{id}/members`
  - `PATCH /team/v1/chats/{id}/{pin,archive}`, `DELETE /team/v1/chats/{id}`, `POST /team/v1/chats/{id}/read`, `POST /team/v1/chats/{id}/title/regenerate`
  - `GET /team/v1/spaces/{space_id}/usage/employee-run-counts`
