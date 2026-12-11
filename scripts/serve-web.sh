#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

./scripts/package-web.sh

export BEATRICE_WEB_STATIC_DIR="${ROOT_DIR}/.nsh/out/Beatrice"
export PROXY_PORT="${PROXY_PORT:-8788}"
export PROXY_HOST="${PROXY_HOST:-127.0.0.1}"

exec node tools/dev-proxy/proxy.mjs
