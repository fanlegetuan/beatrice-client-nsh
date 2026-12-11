# Beatrice NSH Migration Roadmap

Target repository: `/home/allengl/repos/beatrice-client-nsh`  
Reference repository (read-only): `/home/allengl/repos/beatrice`

The Beatrice backend (`control-plane`, `execution-node`, `awb_common`) remains unchanged. All client protocols, dual-engine behaviors (`claude-code` + `codex`), `awb://` / `ssh://` workspace rules, ADR-0030 Team catalog caching, and AWB product-mode exclusions follow `beatrice` desktop conventions.

---

## Milestone 1: Real Protocol Core, Dual-Engine Solo & AWB Foundation *(Active)*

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
  - `46px` shell chrome with ModeSwitcher (Solo + joined Team spaces) and quota badge.
  - Solo sidebar (`260px`) with pinned sessions, workspace creation/SSH project entry, collapsible Thinking cards, Server model picker bucketed by engine, permission modes, and single/session approval buttons.
  - Right Sidebar real data: Terminal (`/term` & `/ssh-term`), Review Diff (`review_evidence` staged/unstaged tabs), real interactive Files tree (`fs_list`/`ssh_fs_list` + `fs_read`/`ssh_fs_read`), WebView with `hasOpenModal()` hiding guard.
  - Settings strictly obeying `AWB-隐藏清单.md`: `appearance`, `providers` (read-only Server Model Catalog), `remote-control` (Server SSH Hosts CRUD), `usage`, `language` (`zh-CN` / `en-US`), `account`.

---

## Milestone 2: Full Team Mode Parity

- Multi-view Issue workspace (`board`, `list`, `table`, `swimlanes`) with status/priority/label/assignee filters & inline edits.
- Full Issue Detail: properties editor, sub-issues tree, workflow handoffs, timeline filter, quick actions, runs & wakeups panels.
- Rich `CommentEditor` extensions (`@` member/employee/squad/issue mentions, `/` skill & quick-action palette, inline attachment uploads via `/team/v1/spaces/{id}/blobs`).
- Dedicated Team pages: **Goals** (`goals`, goal ledger & acceptance checks), **Projects** (members, workflow, files — keeping SVN hidden per ADR-0039), **Digital Employees** (roster, skills, workspace, channels), **Squads**, **Skills** library, and **1:1 Employee Chat** (`/team/v1/chats/{id}/events` replay).

---

## Milestone 3: Advanced Solo Capabilities & Windows Native Release

- Local file/folder zip upload to `awb://` workspaces (`POST /fs/upload`, `fs_extract_archive`) and download streaming (`GET /fs/download`).
- Git Worktree management (`worktree_*` for `awb://`, gated off for `ssh://`) & Savepoints / Turn Rewind (`savepoint_*`, `query/rewindFiles`).
- Skills & Claude Plugin Manager (`skill_*`, `plugin_*` per `AwbClaudePluginPage` rules) + Script/Agent Autopilots.
- Windows native CI artifacts (`nsh package --target windows`) and full sign-off on `docs/WINDOWS-VERIFY-CHECKLIST.md` (Microsoft Pinyin/Sogou IME, WebView2 z-order, `.mp4` wallpapers, live Server `/cc-mgr`, `/codex-app-server`, `/term`, `/ssh-term`, and cold-start/memory benchmarks).
