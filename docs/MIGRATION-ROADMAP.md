# Beatrice NSH Migration Roadmap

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
