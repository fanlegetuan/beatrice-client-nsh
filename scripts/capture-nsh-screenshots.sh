#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

case "$(uname -s)" in
  Darwin) TARGET="macos" ;;
  Linux) TARGET="linux" ;;
  *) TARGET="windows" ;;
esac
EXTRA_ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      TARGET="$2"
      shift 2
      ;;
    *)
      EXTRA_ARGS+=("$1")
      shift
      ;;
  esac
done

mkdir -p docs/visual-baseline/nsh docs/visual-baseline/upstream docs/visual-baseline/diff

if [[ "$TARGET" == "linux" ]] && [[ -z "${DISPLAY:-}" ]] && command -v xvfb-run >/dev/null 2>&1; then
  exec xvfb-run -a -s "-screen 0 1600x1000x24" nsh test --target linux "${EXTRA_ARGS[@]}" scripts/capture-visual-baseline.test.tsx
fi

exec nsh test --target "$TARGET" "${EXTRA_ARGS[@]}" scripts/capture-visual-baseline.test.tsx
