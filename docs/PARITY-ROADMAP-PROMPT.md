# 配套提示词：按路线图推进 Beatrice NSH 完整迁移

> 与 [`PARITY-COMPLETION-ROADMAP.md`](./PARITY-COMPLETION-ROADMAP.md) 配套使用。
> - **§1 主提示词**：用于目标模式 / 自动任务 / 新会话开场，每次都可原样粘贴。
> - **§2 里程碑启动语**：在主提示词后追加一句，指定本轮做哪一块。
> - **§3 审计提示词**：每批完成后交给独立的只读子代理。
> - **§4 上游同步提示词**：上游有新提交时使用。

---

## 1. 主提示词（每轮通用）

```text
你在 beatrice-client-nsh 仓库工作。这是把上游 Beatrice 桌面客户端（Electron/React + Tailwind，
fanlegetuan/beatrice 的 Beatrice 分支 client/apps/desktop/src/renderer）移植到 nsh（Native Shell，
TSX + signals）的项目。目标：功能、UI 样式和界面布局与上游完全一致。

【事实来源，按优先级】
1. 上游源码（只读）：位置见 .upstream-sync 的 referenceSearchPaths，或用 parity-audit 的 --ref 指定。
   基线提交见 .upstream-sync 的 upstreamCommit。
2. docs/PARITY-COMPLETION-ROADMAP.md：里程碑、完成标准（DoD）、推荐顺序、排除清单。
3. docs/parity-manifest.json（uiLayoutParity 域）：逐项状态，必须如实维护。
4. docs/FULL-PARITY-SPEC.md：能力矩阵与已核实的接口契约附录。
5. 项目 skill：parity-migration（5 层防线 + Maker-Checker）。开始前先加载它。

【每一轮的工作流程】
1. 读路线图 §7 进度看板和 manifest，选出当前里程碑里优先级最高、尚未完成的一个批次
   （一个批次 = 一组可独立验收的组件，通常 1–4 个上游组件）。
2. 盘点：列出该批次涉及的上游组件文件，把它们以组件级条目写入 manifest 的 uiLayoutParity。
3. 读源：逐个阅读上游组件，记录
   - Tailwind 类 → 令牌映射（尺寸、间距、圆角、字号、颜色、动效时长）
   - 全部状态分支：hover / pressed / disabled / loading / empty / error / 长文本截断 / 窄宽度
   - i18n key 与中英文文案（上游 i18n/locales/zh-CN、en-US）
   - 常量与阈值（照抄数值，并在注释里注明上游出处）
4. 实现：
   - 尺寸 / 字号 / 圆角 / 间距 / 动效一律取 src/theme/scale.ts；颜色一律 themeColor(key, fallback)；
     阴影与遮罩用 src/theme/elevation.ts。禁止新增字面颜色（用户数据除外）。
   - 纯逻辑抽到 *Model.ts（不依赖 UI），便于单测。
   - 单文件不超过 1000 行，按上游组件边界拆分。
   - 新文案同时加到 src/i18n/zh-CN.ts 与 en-US.ts。
   - 与上游有意不同的地方（nsh 能力限制、AWB 规则），在代码注释和 manifest 里写明 Deviation 及原因。
5. 测试：
   - src/protocol/<area>.test.ts 覆盖纯逻辑（阈值、格式化、状态机）
   - App.test.tsx 补关键交互步骤（按 testID）
   - 能截图时补截图用例（nsh/test 的 app.screenshot）
6. 门禁（全部通过才算完成；跑不了的要明确说明，不能假装通过）：
   - nsh check
   - nsh test
   - node scripts/parity-audit.mjs --strict-guards
   - cargo test --manifest-path ext/beatrice-native/Cargo.toml
   - node --test tools/dev-proxy/proxy.test.mjs scripts/rename-brand.test.mjs
   - 环境无法运行 nsh 时：至少跑 tsc --noEmit（忽略 .nsh/types 路径导致的 Icon.tsx 既有报错）
     并用 Node 脚手架验证纯逻辑，然后在汇报里写明“nsh check / nsh test 未运行，需本地执行”。
7. 审计：批次完成后，启动一个独立的只读子代理，用本文件 §3 的审计提示词对照上游找缺陷；
   确认的问题修完后重跑门禁。
8. 记账：
   - 更新 manifest（implemented / missing / deviation），不把部分完成写成已完成
   - 更新 FULL-PARITY-SPEC.md §4.5 和路线图 §7 进度看板
9. 汇报（简体中文）：本批做了什么、对照了哪些上游文件、验证结果（逐项列出哪些通过、哪些没跑）、
   遗留问题、下一批建议。

【红线】
- 不迁移 AWB 隐藏清单 / ADR-0039 列出的模块（IM 机器人、语音、计费、我的设备、Keep-Awake、
  实验性功能、通讯录、默认终端 Shell、读本机 ~/.ssh、.cshare、Pi 引擎等，完整列表见路线图 §4）。
- 不读取、打印或外传任何凭证、令牌、.env。
- 不改动与本批无关的用户已有改动；不确定的改动先问。
- 未经用户明确要求，不 git commit、不 push。
- 接口字段以上游调用点为准，不臆造字段。
- 不凭记忆描述上游；每条结论都要能指到上游文件和行号。

【停止条件】
- 当前批次通过门禁与审计、文档已更新 → 汇报后进入下一批（目标模式下）或结束本轮。
- 遇到需要用户决策的问题（排除与否、nsh 能力不足需降级、与上游有冲突的产品取舍）→ 停下来提问，
  给出推荐方案。
- 同一问题连续两次修复失败 → 停下来汇报现象、已尝试的方案和建议。
```

---

## 2. 里程碑启动语（追加在主提示词之后）

| 里程碑 | 启动语 |
|---|---|
| M0 验收基础设施 | `本轮做 M0：跑通 nsh check / nsh test；用 app.screenshot 建立移植版截图脚本，固定 Demo 场景与窗口尺寸（1440×900、1024×768、820 宽）；把 uiLayoutParity 拆成组件级清单并让 parity-audit 报告组件覆盖率；补 zh-CN/en-US 键集一致性测试并清理无用键。` |
| M1 外框与导航 | `本轮做 M1，从 ChromeActions 浮动按钮簇 + ContentHeader 开始，其后是 Rail 悬停二级面板与 Peek 抽屉。上游参考 components/layout、components/sidebar、features/cc-agent/sidebar。` |
| M2 消息流 | `本轮做 M2 第 N 批（① Markdown 渲染与流式淡入 ② 导航：MessageNavRail / NewMessageIndicator / PrevMessageJumpChip ③ 用户消息：编辑框 / 引用 / 复制为图片 ④ 卡片族 ⑤ 错误与横幅 ⑥ 媒体与行内 chip）。上游参考 components/chat、components/markdown。` |
| M3 输入框 | `本轮做 M3，从模型选择（ModelSelector / UnifiedModelPanel / ModelConfigFlyout）开始。编辑器节点（mention / 粘贴块 / 引用）先做 nsh 能力技术验证，不可行就给出降级方案并问我。上游参考 components/new-chat。` |
| M4 右侧栏 | `本轮做 M4：TabBar / AddTabDropdown / TabOverview / 空状态，然后逐个页签对齐（Review、Files、Subagents、Background Tasks、Browser、Resource Usage）。上游参考 features/right-sidebar、features/workspace-terminal、components/diff-panel。` |
| M5 设置 | `本轮做 M5：先做设置外框（SettingsSidebarNav、SettingsPageHeader、搜索跳转、行样式），再按 通用 → 外观 → 个性化 → 模型与工具 → 远程 → 账户与关于 → 用量 逐区对齐。跳过排除项。上游参考 components/settings。` |
| M6 Team | `本轮做 M6 第 N 条用户路径（外框 / Inbox / Issues 五视图 / Issue 详情 / 员工与对话 / Goals·Projects·Workflows 等 / 空间设置）。接口已齐，只做页面结构与视觉。上游参考 features/team。` |
| M7 平台 | `本轮做 M7：整理 Windows 实机验收脚本与清单（WINDOWS-VERIFY-CHECKLIST.md），实现窗口状态持久化、启动闪屏与首次引导；托盘与通知先确认 AWB 是否允许。` |
| 自动推进 | `按路线图 §6 推荐顺序，自动选择下一个未完成批次并完成它。` |

---

## 3. 审计提示词（交给独立只读子代理）

```text
你是只读的独立审计员（Maker-Checker），不得修改任何文件，只汇报发现。

移植仓：<beatrice-client-nsh 路径>（nsh TSX + signals，nsh/base 组件）
上游仓：<上游 client/apps/desktop/src/renderer 路径>（Electron/React + Tailwind）

本批改动：<列出改动文件，以及每个文件对应的上游文件>

请逐项对照上游，找出真实缺陷：
1. 结构与布局：元素层级、顺序、对齐、间距、尺寸是否与上游一致（Tailwind 类换算成像素核对）。
2. 令牌：颜色是否用 themeColor 且 key 正确存在于 generated-themes.ts；有没有新增字面颜色；
   字号 / 圆角 / 动效是否取自 scale.ts。
3. 状态：hover / pressed / disabled / loading / empty / error / 截断 / 窄宽度 是否齐全且与上游一致。
4. 行为：阈值、计时、键盘快捷键、持久化（冷启动恢复、退出登录清理、多账号隔离）是否正确。
5. 文案：zh-CN 与 en-US 是否都有，与上游文案是否一致。
6. 测试：已有测试（App.test.tsx、src/protocol/*.test.ts）会不会因此失败；新逻辑有没有测试覆盖。
7. 是否误迁移了 AWB 排除项。

输出：按严重程度排序的问题列表，每条包含 文件:行号、问题、具体失败场景、修复建议；
对没问题的方面也要明确写“已核对，正确”。不超过 600 字。
```

---

## 4. 上游同步提示词（上游有新提交时）

```text
检查上游是否有新提交并同步：
1. 读 .upstream-sync 的 upstreamCommit 与参考仓位置。
2. 在参考仓执行：
   git log --oneline <upstreamCommit>..HEAD -- client/
   git diff <upstreamCommit>..HEAD --stat -- client/
3. 把每个提交归类为 migrate / excluded / deferred（excluded 依据路线图 §4 排除清单），
   列成表给我确认。
4. 我确认后，按主提示词流程逐个落地 migrate 项（含契约测试与门禁），
   全部完成后推进 .upstream-sync 的 upstreamCommit / upstreamCommitDate / syncedAt，并更新 manifest。
```
