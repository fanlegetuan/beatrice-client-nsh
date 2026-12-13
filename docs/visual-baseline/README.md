# Visual Parity Baseline (`docs/visual-baseline/`)

Side-by-side visual verification pipeline comparing **Beatrice NSH** against the upstream **Beatrice Electron** client (`fanlegetuan/beatrice@Beatrice`).

## Fixed Capture Matrix

Every milestone visual check captures the same deterministic Demo scenarios across **2 themes** (`cindy-dark`, `cindy-light`), totaling **18 PNGs** per side:

| Dimension | Values |
|---|---|
| Responsive viewports (`solo-main`) | `1440x900` (desktop), `1024x768` (compact desktop), `820x768` (narrow / rail threshold) × 2 themes = 6 PNGs |
| Feature scenarios (`1440x900`) | `solo-long` (`sess-demo-long`: multi-turn conversation + diff + nav rail), `solo-plan` (`sess-demo-plan`: plan review + todo list), `solo-error` (`sess-demo-error`: error card / retry state), `solo-empty` (`sess-demo-2`: NewChatHomeView), `team-inbox` (Team mode inbox + issue detail), `settings-appearance` (Settings overlay) × 2 themes = 12 PNGs |
| Themes | `cindy-dark`, `cindy-light` |

## Capturing NSH Screenshots

`nsh/test`'s `app.screenshot(path)` renders PNGs on graphical targets (`--target linux`, `--target macos`, `--target windows`, `--target gpui`; note `nsh-testing v0.9.0` currently fails compiling `--target web` on `wasm32` due to an upstream `screen.rs` trait error, so native targets are recommended):

```bash
# Run NSH screenshot capture (auto-selects linux/macos/windows; wraps linux with xvfb-run if headless)
./scripts/capture-nsh-screenshots.sh
# Or specify target explicitly:
./scripts/capture-nsh-screenshots.sh --target linux
./scripts/capture-nsh-screenshots.sh --target windows
```

Default headless `nsh test` also executes `scripts/capture-visual-baseline.test.tsx` (skipping pixel rasterization while still asserting every Demo scenario, viewport resize, theme switch, and selector). Captured PNGs on graphical targets are written to `docs/visual-baseline/nsh/<scenario>-<WxH>-<theme>.png`.

## Comparing Against Upstream Electron Screenshots

Place matching upstream Electron / Playwright screenshots in `docs/visual-baseline/upstream/<scenario>-<WxH>-<theme>.png`, then run:

```bash
node scripts/visual-diff.mjs \
  --upstream docs/visual-baseline/upstream \
  --nsh docs/visual-baseline/nsh \
  --out docs/visual-baseline/diff \
  --threshold 16
```

This generates:
- `docs/visual-baseline/diff/*.diff.png` — per-page difference heatmaps (dimmed grayscale for matching pixels, red/magenta scaled by delta, amber for size mismatch)
- `docs/visual-baseline/diff/report.json` — machine-readable pixel diff stats
- `docs/visual-baseline/diff/index.html` — side-by-side interactive comparison gallery (Upstream | Target NSH | Diff Heatmap)
