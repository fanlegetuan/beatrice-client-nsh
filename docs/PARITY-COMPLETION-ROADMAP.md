# Beatrice NSH 完整迁移路线图（功能 · UI · 布局 · 平台）

> 编写日期：2026-12-12 · 上游基线：`fanlegetuan/beatrice@Beatrice` `c836554`（`client/apps/desktop/src/renderer`）
> 本文件是**面向剩余工作的前瞻路线图**。已完成的历史里程碑见 `MIGRATION-ROADMAP.md`；逐项状态以 `parity-manifest.json` 为准；接口契约附录见 `FULL-PARITY-SPEC.md`；驱动执行的配套提示词见 [`PARITY-ROADMAP-PROMPT.md`](./PARITY-ROADMAP-PROMPT.md)。

---

## 0. 现状基线（2026-12-12 实测）

| 维度 | 状态 | 依据 |
|---|---|---|
| 接口 / 协议（REST · RPC · SSE） | **基本闭环** | Team REST 172/192 精确匹配（其余 20 = 5 条排除的 IM `/channels/*` + 15 条参数写法差异的同义实现）；Node RPC 81/86（缺的 4 条走 Control Plane `/me/*`，`ssh_target_get` 未使用）；SSE 30 个事件；AWB 红线 0 违规 |
| 功能入口（"能不能用"） | **基本闭环** | `FULL-PARITY-SPEC.md` §1–§4 各能力域均已 `[DONE]` |
| UI 深度（"长得一样、交互一样"） | **明显落后** | 见下表。功能"有"，但组件拆分、视觉细节、交互状态与上游差距大 |
| 视觉验收 | **未开始** | 没有任何一页做过与上游的截图比对 |
| 平台 | **Web/核心完成，Windows 待实机** | 安装包、输入法、WebView2 层级未验收 |

**UI 深度粗估（不含测试的 TS/TSX 行数，仅作量级参考）：**

| 区域 | 上游 | 移植 | 比例 | 备注 |
|---|---|---|---|---|
| 对话 / 输入框 / 新对话页（`components/chat` + `new-chat` + `features/cc-agent` + `markdown`） | ~152k | ~8k | ~5% | 差距最大，也是用户每天看的地方 |
| Team（`features/team`） | ~87k | ~12k | ~13% | |
| 设置（`components/settings`） | ~44k | ~3k | ~7% | 其中约 1/4 属于排除项（IM 机器人、计费、语音、设备） |
| 右侧栏 + 终端 + Diff | ~30k | ~3.7k | ~12% | |
| 外框 / 侧栏 / 基础组件（`layout` + `sidebar` + `ui` + `title-bar`） | ~14k | ~2.7k | ~19% | |

> 行数不等于功能量（上游含大量注释、兼容分支与排除项），但足以说明：**"接口对齐" ≠ "界面一致"**，剩余主体工作是 UI 深度对齐。

---

## 1. 完成的定义（Definition of Done）

一个模块只有同时满足以下 5 条，才允许在 manifest 中标为 `implemented`：

1. **功能**：上游该模块的每个用户可见入口、状态与分支在移植中都有对应（或在 manifest 中明确标为 `excluded` / `deferred` 并给出理由）。
2. **契约**：涉及的 REST/RPC/SSE 字段与上游调用点一致，有契约测试。
3. **结构与令牌**：尺寸、间距、圆角、字号、动效时长取自 `src/theme/scale.ts`；颜色取自 `themeColor(key)` / `elevation.ts`；不新增字面颜色。
4. **交互状态**：hover / pressed / disabled / loading / empty / error / 长文本截断 / 窄宽度 六类状态逐一对照上游。
5. **视觉验收**：亮色 + 暗色两套主题下，与上游同页面截图比对通过（见 §3 M0），并由独立 Checker 审计签字。

---

## 2. 工作方式（每一批都走同一个闭环）

1. **盘点**：从上游组件目录列出本批所有组件，逐个写入 manifest 的 `uiLayoutParity`（组件级粒度，而不是功能级）。
2. **读源**：只读上游组件，记录 Tailwind 类 → 令牌映射、状态分支、i18n key。
3. **实现**：按 DoD 第 3、4 条实现；纯逻辑抽成 `*Model.ts` 以便单测。
4. **测试**：`src/protocol/*.test.ts` 覆盖纯逻辑；`App.test.tsx` 覆盖关键交互；新增截图用例。
5. **门禁**：`nsh check` · `nsh test` · `node scripts/parity-audit.mjs --strict-guards` · `cargo test` · `node --test tools/dev-proxy/proxy.test.mjs`。
6. **审计**：独立只读 Checker 对照上游逐项找缺口（Maker-Checker），修完再关单。
7. **记账**：更新 `parity-manifest.json` 与 `FULL-PARITY-SPEC.md`，不把部分完成写成 `[DONE]`。

---

## 3. 里程碑

规模记号：**S** ≈ 1–2 个批次 · **M** ≈ 3–5 个批次 · **L** ≈ 6 个批次以上（一个批次 = 一次可独立验收的提交）。

### M0 验收基础设施（前置，必须最先做）· 规模 S

没有它，后面所有"一致"都只能靠肉眼和自述。

- [ ] 在本地 / CI 跑通 `nsh check` 与 `nsh test`（云端环境无法运行 nsh，当前只能靠 tsc + Node 脚手架验证）。
- [ ] **截图比对流水线**：用 `nsh/test` 的 `app.screenshot()` 生成移植版截图；上游用 Electron/Playwright 在相同窗口尺寸（1440×900、1024×768、窄屏 820）与相同 Demo 数据下截图；脚本做逐页差异热力图，存入 `docs/visual-baseline/`。
- [ ] 固定 Demo 数据：让 `mockScenario.ts` 能产出与上游截图场景一一对应的会话（长对话、工具调用、计划审查、错误、空状态）。
- [ ] manifest 的 `uiLayoutParity` 拆到**组件级**清单（以 §3 各里程碑的清单为初稿），审计脚本增加"组件清单覆盖率"一项。
- [ ] 补 i18n 键集一致性测试（zh-CN / en-US 键集相等），并清理已不用的键（如 `solo.tool.copyOutput`、`solo.tool.*Badge`）。

**验收**：任何一页都能一键产出"上游 vs 移植"对照图；manifest 能报出组件级覆盖率。

---

### M1 外框与导航（Shell）· 规模 M

上游参考：`components/layout/*`、`components/sidebar/*`、`components/title-bar/*`、`features/cc-agent/sidebar/*`

| 项 | 上游文件 | 现状 |
|---|---|---|
| ChromeActions 浮动按钮簇（折叠 / 菜单 / 后退 / 前进）与 46px ContentHeader | `ChromeActions.tsx`、`ContentHeader.tsx` | 缺 |
| Rail 悬停二级面板（项目 / 对话）、置顶瓷砖预览卡 / 拖拽排序 / 提醒点 | `RailNav.tsx`、`railPanelStore.ts`、`AttentionDot.tsx` | Rail 已有，面板缺 |
| 侧栏 Peek 抽屉（折叠态悬停滑出，点击固定） | `useSidebarPeek`、`Sidebar.tsx` | 缺 |
| SidebarTopNav（新建 / 搜索 / 自动化 / 插件 同级列表行） | `SidebarTopNav.tsx` | 部分 |
| 路由淡入（FadeSwitcher） | `FadeSwitcher.tsx` | 缺 |
| 右栏弹出独立窗口（nsh `Window.open` 已支持多窗口） | `RightSidebarDetach.tsx`、`SidebarTabWindowLayout.tsx` | 缺 |
| 全局拖入导入（nsh `onFileDrop`） | `GlobalDropImportListener.tsx` | 缺 |
| 离线 / 凭证 / 升级横幅 | `AwbOfflineBanner.tsx`、`CredentialStoreBanner.tsx` | 部分 |
| Windows 标题栏与窗口控制（nsh `titleBar()`） | `title-bar/*`、`windowDrag.ts` | 缺 |

**验收**：主界面在三种窗口宽度下与上游截图一致；折叠 / Rail / Peek / 最大化 / 弹出 五种布局态可互相切换且状态持久化。

---

### M2 消息流深度 · 规模 L（最高优先级的用户体验）

上游参考：`components/chat/*`、`components/markdown/*`

| 分组 | 组件 | 现状 |
|---|---|---|
| 渲染 | `MarkdownRenderer`、`MarkdownTable`、代码高亮、`StreamingMarkdownChunk` + `StreamFadeSpan`（流式词淡入）、`MarkdownDiffBlock`、`MarkdownMermaidBlock` + `MermaidLightbox` | 部分（表格 / 高亮 / 淡入未按上游） |
| 导航 | `MessageNavRail`、`NewMessageIndicator`、`PrevMessageJumpChip`、`TopRightChipStack` | 缺（`JumpToBottomChip` 已完成） |
| 用户消息 | `UserMessageEditBox`、`SelectionQuoteButton` + `QuoteChip`、`CopyAsImageBlock`、`UserMessageImageLink` / `UrlLink` | 部分（编辑重发有，样式未对齐；引用 / 复制为图片缺） |
| 助手消息 | `AssistantMessage`、`RichAnswer`、`MessageActionBar`、`WorkGroupBlock` / `AgentActionRow` / `ThinkingCard` | 工作组 / 工具行 / 思考卡已对齐；操作栏样式待对齐 |
| 卡片 | `TodoListCard`、`GeneratedFilesCard`、`AgentTaskCard`、`HookTaskCard`、`SessionHandoffCard`、`SystemCard`、`McpAppCard` | 多数缺或为简化版 |
| 错误与提示 | `ErrorMessageCard`、`ProviderErrorExplanation`、`ContextUsageNoticeBanner`、`CredentialSwitchWaitBanner`、`InterruptedTurnBanner`、`WorktreeRestoreBanner` | 部分（中断提示有） |
| 媒体 | `ChatImageView`、`ImageLightbox`、`ChatVideoView` / `VideoSitePreview`、`ChatAudioCard`、`ToolPayloadLightbox`、`TextLightbox` | 部分（灯箱有，音频 / 视频站点预览缺） |
| 行内 chip | `SessionLinkChip`、`ProjectLinkChip`、`SettingsLinkChip`、`InlineReferenceChip`、`SentAgentReferenceChip` | 缺 |

**建议拆批**：① Markdown 渲染与流式淡入 → ② 导航（NavRail / 新消息 / 上一条） → ③ 用户消息（编辑框 / 引用 / 复制为图片） → ④ 卡片族 → ⑤ 错误与横幅 → ⑥ 媒体与 chip。

**验收**：用固定 Demo 长对话做截图比对；流式过程录屏对比（淡入、自动跟随、工作组预览）。

---

### M3 输入框与新对话页 · 规模 L

上游参考：`components/new-chat/*`

| 分组 | 组件 | 现状 |
|---|---|---|
| 模型 | `ModelSelector`、`UnifiedModelPanel` / `Rail` / `Row`、`ModelConfigFlyout`、`VendorSegmentedSwitcher`、`UnifiedFlyoutHost` | 缺（现为简化选择） |
| 模式与权限 | `PermissionSelector`、`FullAccessConfirmContent`、`FastModeToggle`、`AgentSelect`、`PlanModeIndicator` | 部分 |
| 目标与计划 | `GoalIndicator`、`NewGoalDialog`、`GoalAdvancedLimits`、`PinnedPlanPanel`、`PlanViewerCard`、`PlanActionCard` | 部分（目标数据有，UI 未对齐） |
| 编辑器节点 | `MentionChipNode`、`PastedTextChipNode`、`ComposerQuoteNode`、`ListComposerTextarea` | 缺（需评估 nsh 富文本能力，见 §5） |
| 工作区 | `WorktreeChipsRow`、`WorktreeCreatingOverlay`、`ExtraDirsButton`、`FolderPickerPopover`、`AddRemoteProjectDialog` | 部分 |
| 发送 | `SendButton`（已对齐尺寸 / 令牌 / 空态）、`SendDeliveryTip`、`PendingQueuePanel`、`TakeoverMask` | 部分 |
| 面板 | `SlashCommandPalette`、`AtMentionPanel` | 有，样式待按 `menu-row.tsx` 统一 |
| 首页 | `HomeUsageDashboard`、`UsageHeatmap`、`UsageDailyBars` | 缺 |

**验收**：输入框所有弹层（模型 / 权限 / + / @ / /）与上游截图一致，弹层动效（MorphPopover 容器变换）对齐。

---

### M4 右侧栏深度 · 规模 M

上游参考：`features/right-sidebar/*`、`features/workspace-terminal/*`、`components/diff-panel/*`

- [ ] `TabBar` / `AddTabDropdown` / `TabOverview`（页签总览）/ `TabBodyErrorBoundary` / `EmptyState` / `CenteredState`
- [ ] 终端：页签总览、页签右键菜单（终端坞已完成）
- [ ] Review：`ImageDiffPreview`、`MarkdownDiffPreview`、`PlainUnifiedDiff` 样式对齐
- [ ] Files：`InlineHtmlPreview`、`DirectoryContents` 视觉对齐
- [ ] `ResourceUsageBody`（资源占用页签）
- [ ] Subagents：`DetailView`、`ConversationStream`、`SubagentToolCard`（复用 M2 的 AgentActionRow）
- [ ] Background Tasks：`WorkflowProgressTree`、`WorkflowAgentStrip`
- [ ] Browser：`BrowserChrome`、`BrowserCommentPopover`

**验收**：9 个页签逐个截图比对；最大化 / 弹出窗口下布局正确。

---

### M5 设置页深度 · 规模 L

上游参考：`components/settings/*`（排除项见 §4）

- [ ] 外框：`SettingsSidebarNav`、`SettingsPageHeader`、`SettingsSearchBox` + `SettingsSearchNavigation`（搜索跳转高亮）、`settingsRowClasses` 行样式统一
- [ ] 通用：`LanguageSection`、`LinkOpenSection`、`WindowBehaviorSection`、`NotificationSection`、`ComposerSendShortcutSection`、`KeyboardShortcutsSection`
- [ ] 外观：`AppearanceSection`、`FontFamilyPicker`、`WallpaperSection`、`ChatLayoutSettings`、`StreamFadeSection`、`MessageNavRailCell`、`LayoutResetControl`
- [ ] 个性化：`UserPromptSection`、`MemorySection`、`SoloTaskPreferencesSection`、`CompactionSection`、`QuotaRetrySection`
- [ ] 模型与工具：`ProvidersSection`（AWB 下只读目录）、`AwbModelCatalogSection`、`SubagentModelSection`、`BuiltinToolsSection`、`McpServersSection` + `McpServerDialog`、`HookConnectionsSection`、`GitSafetySection`、`ComputerUseSection`、`AgentResourceSection`
- [ ] 远程：`AwbRemoteHostsSection`、`RemoteHostDetail`、`AwbSshBrowseDialog`、`SshKeySetupDialog`
- [ ] 账户与关于：`UserProfileCard`、`ProfileEditDialog`、`LogoutSection`、`AccountDeletionSection`（如 AWB 允许）、`AboutSection`、`StorageManagementCard`、`HelpSection` / `HelpAssistantPanel`、`TipsSection`
- [ ] 用量：`settings/usage/*`

**验收**：每个可见分区截图比对；设置搜索能命中并跳转到每个分区。

---

### M6 Team 深度 · 规模 L

上游参考：`features/team/*`（`pages` 39、`issues` 54、`comments` 16、`chat` 16、`components` 18、`employees` 13、`projects` 13、`workflows` 10、`goals` 8、`issue-views` 8、`inbox` 7 …）

功能与接口已齐，剩余是**页面结构与组件视觉**。建议按用户路径拆批：

1. 外框：Team 侧栏、空间切换、`quick-actions`、`search`、`onboarding`
2. Inbox：列表行、分组、批量操作、空状态
3. Issues：5 种视图（看板 / 列表 / 表格 / 泳道 / 甘特）的行 / 卡片 / 表头样式，筛选栏与保存视图
4. Issue 详情：属性面板、时间线、评论（`comments/*` 16 个组件）、Runs、交付物
5. 员工与对话：员工目录、`chat/*` 1:1 对话（复用 M2 消息流）、`wakeups`
6. Goals / Projects / Workflows / Templates / Squads / Skills / Usage 页面
7. 空间设置子页签

**验收**：每条用户路径录屏 + 关键页截图比对；Guest 门户只读态单独验收。

---

### M7 平台与发布 · 规模 M

- [ ] `nsh package --target windows` 安装包与自动更新（`nsh/updater`）
- [ ] Windows 输入法（拼音 / 搜狗）组合输入、WebView2 层级、DPI 缩放实机验收（见 `WINDOWS-VERIFY-CHECKLIST.md`）
- [ ] 系统通知、托盘（nsh 已支持 Tray；需先确认 AWB 是否允许）
- [ ] 启动闪屏 `splash`、首次引导 `onboarding`
- [ ] 窗口状态持久化（`windowState()` / `setPlacement`）

**验收**：Windows 实机完成全流程冒烟；安装 / 升级 / 卸载无残留。

---

### M8 持续同步上游（常驻）· 每次上游更新

- 读 `.upstream-sync` 的 `upstreamCommit`，只看增量：
  `git -C <ref> log --oneline <commit>..HEAD -- client/`
- 每个上游提交归类为 `migrate` / `excluded` / `deferred`，`migrate` 项按 §2 闭环落地后推进 `upstreamCommit`。
- 建议固定节奏（如每周一次）运行，避免差距重新累积。

---

## 4. 明确排除（不迁移，红线）

依据 `AWB-隐藏清单.md` 与 `ADR-0039`，以下上游模块**不进入任何里程碑**：

IM 机器人（飞书 / 钉钉 / 企业微信 / 微信 / Telegram / Discord / Slack，及 `/channels/*`）、语音输入、云端计费（`billing/*`）、我的设备 / 远程设备（`device-link`、`remote-device`、`MyDevicesPanel`）、Keep-Awake、实验性功能（LSP Beta 等）、智能通讯录（`contacts`）、默认终端 Shell（`TerminalShellSection`）、读取本机 `~/.ssh`、TapDB 埋点 / 服务条款 / 社交链接、内置插件市场 / Ghost 插件页、日文 / 韩文、`.cshare` 导出导入（`SessionShareImportWizard`）、同步本地 Codex rollout、Codex 401 登录按钮、后台任务中 `kind === "agent"` 条目、SVN 仓库、会话"移动到项目"、Pi 引擎。

上游新增模块时，先判断是否落入上述类别，再决定是否纳入。

---

## 5. 风险与依赖

| 风险 | 影响 | 对策 |
|---|---|---|
| 云端环境无法运行 nsh | 只能靠 tsc + Node 脚手架，交互与视觉无法确认 | M0 优先：本地 / CI 跑通 `nsh check` / `nsh test` 与截图 |
| 富文本输入（mention / 粘贴块 / 引用 chip 节点） | M3 编辑器节点可能受限于 nsh `TextInput` 能力 | 先做技术验证（spike）；不行则用"文本 + 前缀 chip 行"降级，并在 manifest 记为 `partial` |
| 复制为图片 | 需要离屏渲染 | 评估 `app.screenshot` 之外的运行时截图 / Canvas 能力；不可行则 `deferred` |
| 上游持续演进 | 差距再次扩大 | M8 固定节奏同步 |
| 上游 Tailwind 细节难以 1:1 | 视觉偏差 | 一律走令牌（`scale.ts` / `themeColor` / `elevation.ts`），用截图比对兜底 |
| 单文件 <1000 行约束 | 大组件拆分成本 | 按上游组件边界拆文件，纯逻辑进 `*Model.ts` |

---

## 6. 推荐顺序

```
M0 验收基础设施 ──► M2 消息流 ──► M3 输入框 ──► M1 外框 ──► M4 右侧栏 ──► M5 设置 ──► M6 Team ──► M7 平台
                     （每天都看）     （每天都用）                                                   M8 全程常驻
```

理由：用户 90% 的时间在"对话流 + 输入框"，先把这两块做到与上游一致，体感提升最大；外框与右侧栏次之；设置与 Team 使用频率较低但组件量大，放在后段批量推进；Windows 实机验收依赖硬件，可与 M5/M6 并行。

---

## 7. 进度看板（随批次更新）

| 里程碑 | 状态 | 已完成要点 |
|---|---|---|
| M0 验收基础设施 | 未开始 | — |
| M1 外框与导航 | 进行中 | 底部终端坞、右栏最大化、Rail 模式（78px / 120 阈值 / 180–480） |
| M2 消息流 | 进行中 | 工作组、紧凑工具行（AgentActionRow）、无边框思考卡、跳到底部、贴底自动跟随 |
| M3 输入框 | 进行中 | 发送 / 停止按钮令牌与空态 |
| M4 右侧栏 | 进行中 | 终端坞、最大化 |
| M5 设置 | 未开始（UI 深度） | 功能入口已齐 |
| M6 Team | 未开始（UI 深度） | 功能入口与接口已齐 |
| M7 平台 | 部分 | Web / 核心完成；Windows 待实机 |
| M8 同步 | 常驻 | 基线 `c836554` |
| 设计令牌 | 完成 | 全量颜色注册表、字号 / 圆角 / 间距 / 动效、阴影与遮罩令牌 |
