#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

HOST_TRIPLE="$(rustc -vV | awk '/^host:/ { print $2 }')"
LLVM_BIN="$(rustc --print sysroot)/lib/rustlib/${HOST_TRIPLE}/bin"

if [[ -d "$LLVM_BIN" ]]; then
  export PATH="${LLVM_BIN}:$HOME/.local/bin:$PATH"
else
  export PATH="$HOME/.local/bin:$PATH"
fi

nsh package --target web "$@"

if [[ -d "${ROOT_DIR}/.nsh/out/Beatrice" ]]; then
  echo "Web package size summary:"
  du -sh "${ROOT_DIR}/.nsh/out/Beatrice"
fi
