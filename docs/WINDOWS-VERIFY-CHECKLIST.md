# Beatrice NSH — Windows Release & Real-Machine Verification Checklist (M7)

Execute the automated pre-flight check first (works on Linux / macOS / Windows):

```bash
node scripts/verify-windows-release.mjs
```

Then build and package on a Windows 10/11 machine (x64 or arm64) and sign off every section below before shipping.

---

## 1. Windows Packaging, Install, Auto-Update & Clean Uninstall (`nsh package --target windows` + `nsh/updater`)
- [ ] **Pre-flight script**: `node scripts/verify-windows-release.mjs` exits `0` with zero errors (`nsh.json` metadata, `ext/beatrice-native` bundled SQLite + Mermaid crate, AWB red-line guard).
- [ ] **Package build**: `nsh package --target windows` succeeds and produces a signed/runnable Windows installer & portable bundle under `dist/` (or NSH output dir).
- [ ] **Fresh install**: Install to default per-user path (`%LOCALAPPDATA%\Beatrice` or installer default); confirm Start Menu / Desktop shortcut uses the branded icon and launches cleanly with zero console window flash.
- [ ] **Auto-update (`nsh/updater`)**:
  - Open **设置 → 关于 (`settings-updater-card`)**, click **检查更新 (`settings-updater-check-btn`)**.
  - Against a staging update manifest (`nsh.json` `"updater"`), verify: available version + localized release notes render, download progress (`% · MB/s · MB / MB`) advances smoothly, **取消下载** aborts cleanly and deletes partial file, **立即安装并重启** and **退出时安装** both upgrade the binary without losing local sessions/preferences.
  - When updater launch is blocked by policy/UAC, confirm Splash / About falls back cleanly to **前往下载页** (`openUrl`) and **跳过并继续进入** never bricks startup.
- [ ] **Clean uninstall**: Uninstall via Windows Settings → Installed Apps; verify executable directory, shortcuts, and Run/Auto-start registry entries are removed cleanly with no orphaned background `beatrice-native` / WebView2 processes.

## 2. Window State Persistence, Windows 11 Snap & High-DPI Scaling
- [ ] **Normal geometry restore**: Move and resize the main window (e.g. `1360×840` at `(120, 80)`), close and relaunch; confirm exact bounds restore via `windowState()` / `setPlacement()`.
- [ ] **Minimum size clamp**: Confirm window cannot shrink below `800×600` (`MIN_WINDOW_WIDTH × MIN_WINDOW_HEIGHT`).
- [ ] **Maximized & Windows Snap guard**: Maximize window, close and relaunch → reopens maximized, and unmaximize returns to the previous non-maximized rect (NOT stuck at work-area size). Also test Windows 11 Snap Fill (`Win+Up`) → close & relaunch restores cleanly without hiding auto-hidden taskbar.
- [ ] **Multi-monitor unplug recovery**: Close window on secondary monitor, disconnect secondary monitor, relaunch → window automatically clamps inside primary display `visibleBounds` (never orphaned off-screen).
- [ ] **DPI Scaling**: Verify crisp typography, 1px borders, titlebar 46px height, caption buttons (`minimize`/`maximize`/`close` + Windows 11 Snap Layouts hover), and zero clipped popovers at **100%**, **125%**, **150%**, and **200%** Windows display scaling (including dragging between mixed-DPI displays).
- [ ] **Detached Right Sidebar / Popout Tab windows**: Detach Right Sidebar (`RightSidebarDetach`) or pop out a tab, close & relaunch → state restores cleanly and closing main window cleans up secondary windows.

## 3. Startup Splash Screen & First-Run Team Onboarding
- [ ] **Cold launch Splash (`SplashScreen`)**: Brand card + spinner render over surface backdrop with Windows native `<WindowControls />` in the 46px top bar; fades out smoothly after hydration & minimum display floor (3s cold / 2s returning session / instant when Windows "Show animations" is off).
- [ ] **Offline / unreachable update feed**: Disconnect network and launch → Splash shows retry + **跳过并继续进入** so user can reach Login / Demo / cached workspace cleanly.
- [ ] **First-run Team Onboarding (`TeamOnboardingView`)**:
  - Open from ModeSwitcher → **完整向导（选模板 / 启用 Amadeus）…** (`id:team-onboarding-wizard-btn`).
  - Test creating a **Blank space** with Amadeus enabled (`claude` or `codex` model + effort), confirm `POST /team/v1/spaces`, `POST /team/v1/spaces/{id}/employees/beatrice`, and `POST /team/v1/me/onboarding/complete` succeed and land directly in Amadeus 1:1 chat.
  - Test creating from a **Company Template** (and verify template search input appears when library has `>= 6` templates).
  - Simulate template/Amadeus failure → confirm space fields lock, warning banner + **重试** / **进入团队空间** appear, and Retry does NOT create a duplicate space.

## 4. Chinese Input Method (IME) Compatibility
- [ ] **Solo Composer (`RichEditor` + `ComposerRichInput`)**: Activate Microsoft Pinyin / Sogou Pinyin, verify candidate window follows the caret cleanly, `solo-ime-indicator` appears during composition, pressing Enter to commit pinyin does **not** prematurely submit the message, and typing Chinese alongside `@mention`, pasted-text, and quote chips works cleanly.
- [ ] **Team Comment Editor & Issue Detail**: Compose Chinese text inside Team comments, issue title/description, and space settings search; verify candidate positioning and clean Markdown submission.
- [ ] **Right Sidebar / Bottom Dock PTY (`<Terminal>`)**: Type Chinese text and ANSI commands (`help`, `ls`, `dir`) into `<Terminal>`; verify `Utf8FrameDecoder` keeps multi-byte UTF-8 characters intact with zero mojibake.

## 5. WebView2 HWND Z-Order & Modal Avoidance Guard
- [ ] Open Solo workspace and switch Right Sidebar to **浏览器 (WebView)** (`id:rsb-tab-webview`), inline HTML preview, or YouTube embed; confirm WebView2 renders smoothly.
- [ ] Open each overlay in turn — **设置 (Settings)**, **命令面板 (`Ctrl+K`)**, **Team Onboarding**, **Media/Text Lightbox**, **ConfirmDialog**, **SSH 目录浏览 (`AwbSshBrowseDialog`)** — and verify `<WebView>` hides automatically (`hasOpenModal() === true`, showing `id:webview-modal-hidden-notice`) so native WebView2 HWND never renders above GPUI overlays.
- [ ] Close the overlay and verify `<WebView>` restores cleanly at the active URL and responds to `postMessage`.

## 6. Themes, Wallpapers, Real CP/Node Connectivity & Visual Parity Diff
- [ ] Switch built-in themes (`Cindy Light`, `Cindy Dark`, `Solarized Light`, custom JSON override) and static `.webp` / animated `.mp4` Umineko wallpapers; confirm translucent panels keep contrast and zero flicker.
- [ ] Sign in against live Control Plane (`/auth/login`) + Execution Node (`/rpc`, `/cc-mgr`, `/codex-app-server`, `/term`, `/ssh-term`, `/team/v1/events` SSE); verify multi-account isolation across sign-out / switch account and clean token-expiry return to Login.
- [ ] Run visual parity capture on Windows (`scripts/capture-nsh-screenshots.sh` + `node scripts/visual-diff.mjs`) across `1440×900`, `1024×768`, and `820×760` in Light & Dark themes and review generated HTML report.
- [ ] Record cold-start to first frame (`ms`), idle RAM (`MB`), and active multi-tab + WebView2 RAM (`MB`) vs Electron baseline.

## 7. System Tray (`nsh/desktop` `Tray`) & OS Native Notifications (`Notifications`)
- [ ] **Windows first-close prompt (`WindowsCloseBehaviorDialog`)**: On a fresh profile (`windowsCloseBehavior === null`), click the main window `X` button → confirm `windows-close-behavior-dialog` prompts **"收起到托盘"** vs **"退出 Beatrice"**. Press `Esc` or `✕` → confirm dialog dismisses WITHOUT saving a preference or closing the window.
- [ ] **Hide to tray & fullscreen safety**: Choose **"收起到托盘"** → main window hides to Windows Notification Area while background tasks keep running; test closing while maximized or fullscreen (`F11`) → exits fullscreen cleanly before hiding. Click tray icon or right-click → **打开 Beatrice** → window restores & focuses cleanly.
- [ ] **Tray menu quit guard**: While a Solo turn is streaming, right-click tray → **退出 Beatrice** → main window comes forward and displays the active-turn confirmation dialog; cancelling keeps the turn running, confirming flushes window placement and quits cleanly.
- [ ] **OS Native Notifications & Badge (`Notifications`)**:
  - In **设置 → 通用 → 通知 (`NotificationSection`)**, switch modes (**始终弹出 / 仅失焦 / 关闭**), verify permission status row and click **发送测试通知 (`settings-notifications-test-btn`)**.
  - Trigger a Solo turn completion / error / approval request while unfocused (or viewing another session) and a new unread Team Inbox item → verify Windows Action Center toast appears with localized title/body and taskbar badge count updates.
  - Click a delivered Windows notification while hidden in tray → app restores from tray and navigates directly to the target Solo session or Team Inbox issue.
  - Sign out → verify all OS notifications and taskbar badge clear immediately (`Notifications.closeAll()` + `setBadge(0)`).

