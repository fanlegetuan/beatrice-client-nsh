---
trigger: always_on
description: Ironclad dual-repo parity migration guardrails for beatrice-client-nsh vs beatrice/client (AWB mode).
---

# Parity Migration Guardrails (`beatrice-client-nsh`)

When implementing, fixing, or auditing features in this repository against the reference Beatrice Electron client (`beatrice/client`):

1. **Read-Only Reference & Zero Guesswork on Wire Contracts**
   - Never modify anything inside the reference repository (`/home/antigravity/beatrice`).
   - Before writing or editing ANY Control Plane REST (`/team/v1/*`), Execution Node JSON-RPC (`/rpc`), SSE (`/team/v1/events`), or WebSocket (`/cc-mgr`, `/codex-app-server`, `/term`, `/ssh-term`) call, **read the exact call site in the reference repository** to verify HTTP method, route path, required keys, enum wire values (e.g. Team employee `engine` is `"claude" | "codex"` on the wire while Node RPC `agent` is `"claude-code" | "codex"`), and status keys (e.g. Issue `status` key, not display label).

2. **No Silent Local-Only Stubs Marked `[DONE]`**
   - Never mark a feature `[DONE]` in `docs/FULL-PARITY-SPEC.md` or `docs/parity-manifest.json` if it only mutates in-memory state in Real mode, omits required backend fields, lacks persistence across reload, or defines transport functions that no UI calls.
   - Use `[PARTIAL]` with an explicit gap note when only a lightweight subset is implemented.

3. **Contract Tests & Reload Persistence Assertions Required**
   - Every new or fixed transport mutation MUST have a unit/integration contract test verifying the **exact outgoing wire payload** (method, path, JSON body), not merely that a Demo button did not throw.
   - Every persisted feature (sessions, messages, preferences, pins, workspace settings) MUST verify cold-restart / reload hydration under account namespace isolation.

4. **Strict AWB Hide List & ADR-0039 Red Lines**
   - Never introduce: IM bots (`im-bot`), voice input/mic (`voice-input`), cloud billing/plans (`billing`), Keep-Awake, Experimental/LSP Beta, Smart Contacts, Default Local Terminal Shell, desktop `~/.ssh` reading, TapDB/terms/social links, Device-Link, Feishu/WeChat/Slack Solo built-in plugins, Ghost/local plugin market, `ja`/`ko` locales, `.cshare`, Codex local rollout sync, Codex 401 `codex login`, `kind === "agent"` items in Solo Background Tasks, Team Project SVN repositories, "Move session to project", or Pi engine.

5. **Product Name & UI Portability**
   - All newly added user-facing product name references MUST use `tr("app.title")`, never hardcoded `"Beatrice"`.
   - Enforce `ssh://` capability gates (`capabilityGates.ts`): no Worktree, Savepoints, Git status/branch switch, or script-mode automations on `ssh://`.

6. **Parity Gate Before Every Commit**
   - Run `node scripts/parity-audit.mjs` alongside `nsh check` and `nsh test` before committing any migration change.
   - For major milestones, run an independent read-only audit subagent (Maker-Checker) comparing target files against reference files.
