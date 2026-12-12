# Beatrice Desktop Client (Native Shell / GPUI POC)

Standalone migration of the Beatrice desktop client onto **Native Shell (`nsh` v0.9.0)** with mixed **TSX UI + Rust (`beatrice-native` `nshm`)**.

The Beatrice backend (`control-plane`, `execution-node`) stays **100% unmodified**: this client connects directly over Control Plane HTTP (`/auth/login`, `/auth/node-token`, `/auth/logout`, `/team/v1/*`), SSE (`/team/v1/events`), and Execution Node JSON-RPC / WebSocket (`/rpc`, `/term`, `/cc-mgr`).

## Architecture Overview

| Layer | Responsibility | Key Files |
|---|---|---|
| Rust Native Module (`nshm`) | Wire protocol helpers (`4401`/`auth_required`, Codex cwd translation, `/term` frames, JSON-RPC), UTF-8 stream decoder, pure-Rust Mermaid SVG renderer (`mermaid-rs-renderer`), 4-table SQLite store (`rusqlite` bundled / wasm in-memory fallback) | `ext/beatrice-native/src/{lib,protocol,mermaid,store}.rs` |
| Transport Layer | Control Plane auth & singleflight refresh, WS adapter (`websocket` with Bearer headers on desktop + `?token=` / proxy on web), Node RPC/PTY client, Team SSE & REST client | `src/transport/*.ts` |
| Theme & Assets | Design-token sync script extracting all 11 built-in Beatrice themes (curated `tokens` + the full upstream color registry as `colors`, read via `themeColor("msg-user-bg")`) and Umineko wallpapers (`.webp` + `.mp4`); DS-8 type / radius / spacing / motion / font scale in `src/theme/scale.ts` | `tools/sync-tokens/sync.mjs`, `src/theme/*`, `assets/wallpapers/*` |
| Dual-Mode UI | Auth Login (+ explicit Local Interactive Demo), Solo (`workspaces`, `sessions`, streaming `<TextView>`, KaTeX, Rust Mermaid, Tool Call, Approval, IME composer), Team (`TEAM_NAV`, SSE, Inbox, Split Issue Detail + `<RichEditor>`), Right Sidebar (`Terminal`, `DiffView`, Files, `WebView` with modal guard), Settings `<Dialog>` | `App.tsx`, `src/app/AppShell.tsx`, `src/features/*` |
| WSL2 Dev Proxy | Zero-dependency HTTP / unbuffered SSE / WebSocket Bearer-injection reverse proxy for browser testing against real Beatrice servers | `tools/dev-proxy/proxy.mjs` |

## WSL2 Daily Development Workflow

Because browsers cannot attach custom `Authorization: Bearer` headers to native `WebSocket` upgrades, daily WSL2 browser development routes API and WebSocket traffic through the local dev proxy:

> **Note (`nsh` v0.9.0)**: `nsh run --target web` currently fails to compile upstream `nsh-testing v0.9.0` on `wasm32` when building a custom Rust extension, whereas `./scripts/package-web.sh` (`nsh package --target web`) builds cleanly. Use `./scripts/serve-web.sh` to package and serve `.nsh/out/Beatrice` behind the API/WS proxy on port `8788`:

1. Build and serve the Web bundle + API/WS proxy in one command:

   ```bash
   BEATRICE_CP_URL=http://127.0.0.1:8000 \
   BEATRICE_NODE_URL=http://127.0.0.1:8001 \
   PROXY_PORT=8788 \
   ./scripts/serve-web.sh
   ```

   Or pass `BEATRICE_WEB_STATIC_DIR=.nsh/out/Beatrice` directly to `node tools/dev-proxy/proxy.mjs` after running `./scripts/package-web.sh` (or `NSH_WEB_URL=http://127.0.0.1:8790` to proxy an upstream `nsh run --target web` instance).

2. Open `http://127.0.0.1:8788` in Chrome/Edge on Windows.
   - To connect to a real server: enter your Control Plane URL, username, and password, then click **登录 Beatrice**.
   - To test UI components without a backend: click **本地交互演练（无需服务器）**. Real server calls never fall back to mock data silently.

## Windows Native Validation & Build

Run directly on Windows (outside WSL2) to validate native GPUI rendering, Microsoft Pinyin / Sogou IME, WebView2 modal behavior, hardware video wallpapers, and native SQLite persistence:

```powershell
# Interactive native desktop window with hot reload
nsh run --target windows

# Or build the standalone Windows executable bundle
nsh package --target windows
```

See [docs/WINDOWS-VERIFY-CHECKLIST.md](./docs/WINDOWS-VERIFY-CHECKLIST.md) for the Phase 1 Go/No-Go acceptance checklist.

## Design Tokens

```bash
# Re-sync all themes from a read-only reference checkout (or set BEATRICE_REF_DIR / .upstream-sync paths)
node tools/sync-tokens/sync.mjs --ref /path/to/beatrice/client
```

New UI code should use `FONT` / `RADIUS` / `SPACE` / `MOTION` from `src/theme/scale.ts` and `themeColor(key)` from `src/theme/themeStore.ts` instead of literal numbers or hex colors.

## Verification Commands

```bash
# 1. Rust unit tests
cargo test --manifest-path ext/beatrice-native/Cargo.toml

# 2. WSL dev proxy unit tests
node --test tools/dev-proxy/proxy.test.mjs

# 3. TypeScript & Rust binding verification
nsh check

# 4. Headless UI & transport integration tests
nsh test

# 5. Build production web bundle (auto-resolves llvm-ar)
./scripts/package-web.sh
```
