import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  CHIBI_NOTIFY_MODES,
  DEFAULT_CHIBI_NOTIFY_MODE,
  LINK_OPEN_DEFAULTS,
  chibiNotifyMode,
  getLinkOpenPreference,
  getLinkOpenPreferenceForUrl,
  isChibiNotifyMode,
  isLinkOpenCustomized,
  isLocalOpenUrl,
  loadSettingsGeneralPrefs,
  loginItemEnabled,
  resetSettingsGeneralPrefs,
  restoreLinkOpenDefault,
  setChibiNotifyMode,
  setLinkOpenPreference,
  setLoginItemEnabled,
  setSwallowActivationClickPref,
  setWindowsCloseBehaviorPref,
  shouldDispatchDesktopSessionEvent,
  showsWindowBehaviorSection,
  swallowActivationClick,
  windowsCloseBehavior,
} from "../features/settings/settingsGeneralModel";
import { handleChatDeepLinkPress } from "../components/chat/InlineLinkChips";
import { rightSidebarTab, webviewUrl } from "../state/appStore";
import { notificationsEnabled } from "../state/m3Store";
import { scopedStorageKey } from "../state/persistence";
import { searchSettingsSections } from "../state/settingsWaveDStore";

test("settingsGeneralModel: isLocalOpenUrl, LinkOpen Rule-20 override persistence, account isolation, and logout reset", async () => {
  resetSettingsGeneralPrefs();
  expect(LINK_OPEN_DEFAULTS).toEqual({ web: "external", local: "sidebar" });

  // Local vs external URL classification (upstream hooks/useLinkOpenPreference.ts:52-64)
  expect(isLocalOpenUrl("file:///tmp/report.html")).toBe(true);
  expect(isLocalOpenUrl("http://localhost:3000/app")).toBe(true);
  expect(isLocalOpenUrl("https://api.localhost/v1")).toBe(true);
  expect(isLocalOpenUrl("http://127.0.0.1:8080")).toBe(true);
  expect(isLocalOpenUrl("http://127.255.0.1/test")).toBe(true);
  expect(isLocalOpenUrl("http://127.256.0.1/invalid")).toBe(false);
  expect(isLocalOpenUrl("http://[::1]:5173")).toBe(true);
  // LAN addresses are explicitly NOT local loopback
  expect(isLocalOpenUrl("http://192.168.1.50:3000")).toBe(false);
  expect(isLocalOpenUrl("https://docs.example.com/guide")).toBe(false);
  expect(isLocalOpenUrl("not-a-url")).toBe(false);

  expect(getLinkOpenPreferenceForUrl("https://example.com")).toBe("external");
  expect(getLinkOpenPreferenceForUrl("http://localhost:5173")).toBe("sidebar");
  expect(isLinkOpenCustomized("web")).toBe(false);
  expect(isLinkOpenCustomized("local")).toBe(false);

  // Markdown file:// local HTML link honors local="sidebar" default and routes into right-sidebar WebView
  handleChatDeepLinkPress("file:///tmp/local-preview.html");
  expect(webviewUrl()).toBe("file:///tmp/local-preview.html");
  expect(rightSidebarTab()).toBe("webview");

  // Rule 20: persist non-default override under account A, remove key when restored to default
  const ownerA = "acct-m5-a";
  const ownerB = "acct-m5-b";
  setLinkOpenPreference("web", "sidebar", ownerA);
  setLinkOpenPreference("local", "external", ownerA);
  expect(getLinkOpenPreference("web")).toBe("sidebar");
  expect(getLinkOpenPreferenceForUrl("https://example.com")).toBe("sidebar");
  expect(isLinkOpenCustomized("web")).toBe(true);
  expect(isLinkOpenCustomized("local")).toBe(true);

  // Cold-restart under ownerA restores overrides
  resetSettingsGeneralPrefs();
  expect(getLinkOpenPreference("web")).toBe("external");
  await loadSettingsGeneralPrefs(ownerA);
  expect(getLinkOpenPreference("web")).toBe("sidebar");
  expect(getLinkOpenPreference("local")).toBe("external");

  // Account isolation: ownerB sees clean defaults
  await loadSettingsGeneralPrefs(ownerB);
  expect(getLinkOpenPreference("web")).toBe("external");
  expect(getLinkOpenPreference("local")).toBe("sidebar");

  // Restoring default deletes the stored key (Rule 20)
  await loadSettingsGeneralPrefs(ownerA);
  const ownerAWebKey = scopedStorageKey("pref.linkOpen.web", ownerA)!;
  expect(await Storage.getItem(ownerAWebKey)).toBe("sidebar");
  restoreLinkOpenDefault("web", ownerA);
  expect(isLinkOpenCustomized("web")).toBe(false);
  const storedAfterReset = await Storage.getItem(ownerAWebKey);
  expect(storedAfterReset).toBeNull();

  // Accidental stored default value is cleaned up on hydration
  const ownerBWebKey = scopedStorageKey("pref.linkOpen.web", ownerB)!;
  await Storage.setItem(ownerBWebKey, "external");
  await loadSettingsGeneralPrefs(ownerB);
  expect(getLinkOpenPreference("web")).toBe("external");
  expect(await Storage.getItem(ownerBWebKey)).toBeNull();

  // Cleanup
  restoreLinkOpenDefault("local", ownerA);
  resetSettingsGeneralPrefs();
});

test("settingsGeneralModel: 3-way NotificationSection, AWB WindowBehavior platform gating & persistence, and settings search index", async () => {
  resetSettingsGeneralPrefs();
  expect(CHIBI_NOTIFY_MODES).toEqual(["always", "unfocused", "off"]);
  expect(DEFAULT_CHIBI_NOTIFY_MODE).toBe("always");
  expect(isChibiNotifyMode("unfocused")).toBe(true);
  expect(isChibiNotifyMode("invalid")).toBe(false);
  expect(shouldDispatchDesktopSessionEvent()).toBe(true);
  // Upstream useSwallowActivationClickSettings.ts:22 default is false
  expect(swallowActivationClick()).toBe(false);

  // AWB platform visibility: macOS & Windows show section, Linux hides completely (no keepAwake!)
  expect(showsWindowBehaviorSection("windows")).toBe(true);
  expect(showsWindowBehaviorSection("macos")).toBe(true);
  expect(showsWindowBehaviorSection("linux")).toBe(false);

  const owner = "acct-m5-win";
  setChibiNotifyMode("off", owner);
  expect(shouldDispatchDesktopSessionEvent()).toBe(false);
  expect(notificationsEnabled()).toBe(false);
  setLoginItemEnabled(true, owner);
  setWindowsCloseBehaviorPref("tray", owner);
  setSwallowActivationClickPref(true, owner);

  // Cold-restart round-trip under same owner (verifies bidirectional sync of notificationsEnabled & swallowActivationClick=true)
  resetSettingsGeneralPrefs();
  expect(chibiNotifyMode()).toBe("always");
  expect(notificationsEnabled()).toBe(true);
  expect(loginItemEnabled()).toBe(false);
  expect(windowsCloseBehavior()).toBeNull();
  expect(swallowActivationClick()).toBe(false);

  await loadSettingsGeneralPrefs(owner);
  expect(chibiNotifyMode()).toBe("off");
  expect(notificationsEnabled()).toBe(false);
  expect(loginItemEnabled()).toBe(true);
  expect(windowsCloseBehavior()).toBe("tray");
  expect(swallowActivationClick()).toBe(true);

  // Scoped Storage legacy fallback: no chibiMode key + scoped pref.notificationsEnabled="false" => "off"
  const legacyOwner = "acct-m5-legacy-storage";
  const legacyKey = scopedStorageKey("pref.notificationsEnabled", legacyOwner)!;
  await Storage.removeItem(scopedStorageKey("pref.notifications.chibiMode", legacyOwner)!);
  await Storage.setItem(legacyKey, "false");
  resetSettingsGeneralPrefs();
  expect(notificationsEnabled()).toBe(true);
  await loadSettingsGeneralPrefs(legacyOwner);
  expect(chibiNotifyMode()).toBe("off");
  expect(notificationsEnabled()).toBe(false);
  await Storage.removeItem(legacyKey);

  // Search index covers window-behavior on Windows/macOS, filters it out on Linux, and excludes keep-awake
  expect(searchSettingsSections("应用行为", "windows").some((e) => e.id === "window-behavior")).toBe(true);
  expect(searchSettingsSections("应用行为", "macos").some((e) => e.id === "window-behavior")).toBe(true);
  expect(searchSettingsSections("应用行为", "linux")).toEqual([]);
  expect(searchSettingsSections("链接打开方式", "linux").some((e) => e.id === "link-open")).toBe(true);
  expect(searchSettingsSections("keepawake", "windows")).toEqual([]);
  resetSettingsGeneralPrefs();
});

test("M5 Batch 1 live UI harness: NotificationSection, WindowBehaviorSection (Win/Mac/Linux), and LinkOpenSection Rule-20 reset", async () => {
  const app = await open("./fixtures/settingsGeneralHarness.tsx", {
    width: 780,
    height: 840,
    platform: "windows",
  });

  // 1) NotificationSection: 3-way pill toggles mode & updates mode-specific hint
  await app.waitFor("id:settings-notifications-section");
  await app.press("id:settings-notifications-mode-unfocused");
  expect(app.texts().join("\n")).toContain("只有切到 Beatrice 以外的其他软件后才弹出角色和提示音。");
  await app.press("id:settings-notifications-mode-off");
  expect(app.texts().join("\n")).toContain("不弹出角落角色。");
  await app.press("id:settings-notifications-mode-always");

  // 2) WindowBehaviorSection: Windows shows loginItem + closeBehavior + swallowClick (NO macRestartNote, NO keepAwake)
  await app.waitFor("id:settings-window-behavior-section");
  expect(app.shows("id:settings-window-behavior-login-item")).toBe(true);
  expect(app.shows("id:settings-window-behavior-close-card")).toBe(true);
  expect(app.shows("id:settings-window-behavior-swallow-click")).toBe(true);
  expect(app.shows("id:settings-window-behavior-mac-restart-note")).toBe(false);
  expect(app.texts().join("\n")).not.toContain("保持电脑唤醒");

  await app.press("id:settings-close-behavior-tray");
  await app.press("id:settings-login-item-switch");
  await app.press("id:settings-swallow-click-switch");

  // Switching platform to macOS hides closeBehavior and shows macRestartNote
  await app.press("id:harness-plat-macos");
  await app.waitFor("id:settings-window-behavior-mac-restart-note");
  expect(app.shows("id:settings-window-behavior-close-card")).toBe(false);
  expect(app.shows("id:settings-window-behavior-login-item")).toBe(true);

  // Switching platform to Linux hides the entire section cleanly (zero keepAwake in AWB)
  await app.press("id:harness-plat-linux");
  await app.waitUntil(() => !app.shows("id:settings-window-behavior-section"), { timeout: 2000 });
  await app.press("id:harness-plat-windows");
  await app.waitFor("id:settings-window-behavior-section");

  // 3) LinkOpenSection: customize web -> badge + reset button appear -> reset restores default & hides badge
  await app.waitFor("id:settings-link-open-section");
  expect(app.shows("id:settings-link-open-badge-web")).toBe(false);
  await app.press("id:settings-link-open-web-sidebar");
  await app.waitFor("id:settings-link-open-badge-web");
  await app.waitFor("id:settings-link-open-reset-web");
  await app.press("id:settings-link-open-reset-web");
  await app.waitUntil(() => !app.shows("id:settings-link-open-badge-web"), { timeout: 2000 });
  expect(app.texts().join("\n")).toContain("已恢复默认设置");
});
