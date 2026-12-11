# Beatrice NSH — Windows Native Verification Checklist (Phase 1 Go/No-Go)

Run `nsh run --target windows` (or the packaged binary from `nsh package --target windows`) on a Windows 10/11 machine and verify every item below before approving Phase 2 full feature parity.

## 1. Chinese Input Method (IME) Compatibility
- [ ] **Solo Composer (`<Input>`)**: Activate Microsoft Pinyin / Sogou Pinyin, verify candidate window follows the caret cleanly, `solo-ime-indicator` appears during composition, and pressing Enter to commit pinyin does **not** prematurely submit the message.
- [ ] **Team Comment Editor (`<RichEditor>`)**: Compose Chinese text inside the comment editor, confirm candidate window positioning, toolbar formatting (`B` / `I` / `Code` / `List`), and clean Markdown submission.
- [ ] **Right Sidebar PTY (`<Terminal>`)**: Type Chinese text and ANSI commands (`help`, `ls`, `uname`) into `<Terminal>`; verify `Utf8FrameDecoder` keeps multi-byte characters intact with zero mojibake.

## 2. WebView2 Modal Z-Order Avoidance Guard
- [ ] Open Solo/Team workspace and switch Right Sidebar to **浏览器 (WebView)** (`id:rsb-tab-webview`); confirm the page renders inside `<WebView>`.
- [ ] Click **设置 (Settings)** (`id:open-settings-btn`); verify `<WebView>` hides automatically (`id:webview-modal-hidden-notice` shown) so native WebView2 HWND never renders on top of the GPUI `<Dialog>`.
- [ ] Close **设置**, verify `<WebView>` restores cleanly at the active URL, and test **发送 postMessage**.

## 3. Themes & Umineko Wallpapers
- [ ] Switch through built-in themes (including `Cindy Dark` and `Solarized Light`), confirm instant re-theming without flicker.
- [ ] Apply a Custom Theme JSON override (e.g. `{"accentBg":"#d97706"}`) and confirm invalid JSON displays a clear validation error without crashing.
- [ ] Toggle Wallpaper Mode to **静态壁纸 (.webp)** and **动态壁纸 (.mp4)** across Dream / Studio / Window; verify translucent shell panels preserve text contrast and smooth video looping.

## 4. Real Control Plane & Execution Node Connectivity
- [ ] Sign in against a live Beatrice Control Plane (`/auth/login`) and verify workspaces load via Execution Node `/rpc` (`workspace_list`).
- [ ] Connect Right Sidebar Terminal to live `/term` WebSocket with `Authorization: Bearer` header (desktop direct path, no dev proxy) and verify interactive shell I/O + terminal resize frames.
- [ ] Switch to **Team** mode, verify `/team/v1/events` SSE badge shows `SSE 实时已连接`, switch Inbox issues, and submit a live comment.
- [ ] Verify token revocation / expiry transitions cleanly back to Login with the corresponding signed-out reason banner.

## 5. Persistence & Resource Footprint
- [ ] Restart the Windows app; verify selected theme, wallpaper, locale (`zh-CN` / `en-US`), and SQLite local session history survive restart.
- [ ] Record cold-start time to first frame (`ms`), idle RAM (`MB`), and active multi-tab + WebView RAM (`MB`) compared against Electron baseline.
