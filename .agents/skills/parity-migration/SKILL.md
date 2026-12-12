---
name: parity-migration
description: Systematic dual-repository feature parity migration, contract verification, upstream drift tracking, and Maker-Checker auditing between a reference app and a target port.
---

# Dual-Repo Parity Migration & Verification Skill

Use this skill whenever migrating features from a reference codebase to a target codebase (or syncing incremental upstream commits) and guaranteeing behavioral & wire-protocol consistency.

## Core Methodology (5-Layer Parity Defense)

1. **Layer 1 — Wire Contract Truth**:
   - Never rely on high-level prose summaries for API/RPC/SSE/WS payloads.
   - Always locate the exact call site in the reference repo (`rg` by route path or RPC method) and record exact field names, required keys, and enum wire mappings.
   - Write automated **Contract Tests** that capture the target client's outgoing HTTP/RPC/WS payloads against a mock server and assert exact wire compatibility.

2. **Layer 2 — Machine-Verified Parity Manifest & Audit Script**:
   - Run `node scripts/parity-audit.mjs` (pass `--ref /path/to/ref` if reference is not in default search path) to inspect:
     - REST `/team/v1/*` route coverage vs reference
     - Execution Node RPC method coverage vs reference
     - SSE event handler coverage vs reference
     - Dead / unused transport exports (wrappers defined in `src/transport/` never called in UI/state)
     - Product-mode hide-list red-line checks & hardcoded brand name checks
   - Keep `docs/parity-manifest.json` updated so every capability is explicitly classified as `implemented`, `partial` (with concrete missing sub-features), `missing`, `excluded` (citing policy/ADR), or `deferred`.

3. **Layer 3 — Behavioral & Cold-Restart Persistence Testing**:
   - Test both **interactive UI flows** AND **reload/re-login persistence** (verifying that sessions, messages, preferences, pins, and read/archive state survive a fresh state hydration without cross-account leakage).
   - Never let Demo-only offline fallbacks mask broken Real-mode API calls.

4. **Layer 4 — Incremental Upstream Drift Tracking (`.upstream-sync`)**:
   - Read `.upstream-sync` to get the last synced `upstreamCommit`.
   - When the reference repo advances, inspect only the delta:
     ```bash
     git -C <ref-repo-root> log --oneline <upstreamCommit>..HEAD -- <upstreamSubpath>
     git -C <ref-repo-root> diff <upstreamCommit>..HEAD --stat -- <upstreamSubpath>
     ```
   - Classify each upstream commit into `migrate`, `excluded`, or `deferred`, port the `migrate` items with contract tests, and advance `upstreamCommit` in `.upstream-sync`.

5. **Layer 5 — Maker-Checker Independent Audit**:
   - After completing any wave or milestone, spawn an independent read-only `research` subagent (never the same editing loop rubber-stamping itself) to audit the modified domain side-by-side against the reference source and explicitly hunt for:
     - Unwired UI controls / dead API wrappers
     - Wire payload mismatches
     - Local-only state mutations that don't persist to server/SQLite
     - Depth regressions marked `[DONE]` prematurely

## Standard Execution Loop

1. Run `node scripts/parity-audit.mjs` to baseline current coverage and catch regressions.
2. Pick one scoped batch (e.g., P0 contract fixes or a single vertical feature slice).
3. Inspect the exact reference files first (read-only).
4. Implement target changes + wire contract tests + persistence/E2E assertions.
5. Run the full verification gates:
   - `node scripts/parity-audit.mjs --strict-guards`
   - `cargo test --manifest-path ext/beatrice-native/Cargo.toml`
   - `cargo check --manifest-path ext/beatrice-native/Cargo.toml --target wasm32-unknown-unknown`
   - `node --test tools/dev-proxy/proxy.test.mjs`
   - `nsh check`
   - `nsh test`
6. Update `docs/parity-manifest.json` and `docs/FULL-PARITY-SPEC.md` honestly (never mark partial work `[DONE]`).
7. Run an independent read-only audit before closing the milestone.
