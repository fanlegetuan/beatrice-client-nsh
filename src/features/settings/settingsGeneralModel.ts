/**
 * Pure models & account-isolated persistence for M5 Batch 1 General/Personalization settings:
 *   - `LinkOpenSection` (`hooks/useLinkOpenPreference.ts` Rule-20 override-only persistence)
 *   - `NotificationSection` (`hooks/useNotificationSettings.ts` 3-way ChibiNotifyMode)
 *   - `WindowBehaviorSection` (`WindowBehaviorSection.tsx` AWB platform gating, ZERO keepAwake)
 *
 * AWB red-line compliance:
 *   - Strictly omits `keepAwake` (device-link disabled in AWB mode per AWB-隐藏清单.md).
 *   - Strictly omits Feishu/WeCom IM bot notifications (IM bots disabled in AWB mode).
 */
import { platform, Storage, signal } from "nsh";
import { Application, isAvailable as isDesktopWindowAvailable } from "nsh/desktop";
import { reportSilentError } from "../../state/diagnosticsStore";
import { notificationsEnabled } from "../../state/m3Store";
import { scopedStorageKey } from "../../state/persistence";

// ---------------------------------------------------------------------------
// 1. Link Open Preferences (upstream hooks/useLinkOpenPreference.ts)
// ---------------------------------------------------------------------------

export type LinkOpenPreference = "sidebar" | "external";
export type LinkOpenKind = "web" | "local";

/** Upstream `LINK_OPEN_DEFAULTS`: web defaults to system browser, local/localhost to sidebar browser. */
export const LINK_OPEN_DEFAULTS: Readonly<Record<LinkOpenKind, LinkOpenPreference>> = {
  web: "external",
  local: "sidebar",
};

const LINK_OPEN_SUFFIXES: Readonly<Record<LinkOpenKind, string>> = {
  web: "pref.linkOpen.web",
  local: "pref.linkOpen.local",
};

export const webLinkOpenPref = signal<LinkOpenPreference>(LINK_OPEN_DEFAULTS.web);
export const localLinkOpenPref = signal<LinkOpenPreference>(LINK_OPEN_DEFAULTS.local);

function parseLinkOpenPref(raw: string | null | undefined): LinkOpenPreference | null {
  return raw === "sidebar" || raw === "external" ? raw : null;
}

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

function isIPv4Loopback(host: string): boolean {
  const match = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  return match.slice(1).every((octet) => Number(octet) <= 255);
}

/**
 * Upstream `useLinkOpenPreference.ts:52-64`:
 * Local disk (`file:`) or loopback (`localhost`, `*.localhost`, `127/8`, `::1`).
 * Explicitly excludes LAN addresses (e.g. `192.168.x.x`).
 */
export function isLocalOpenUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "file:") return true;
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = hostnameOf(parsed);
    if (host === "localhost" || host.endsWith(".localhost")) return true;
    if (host === "::1") return true;
    return isIPv4Loopback(host);
  } catch {
    return false;
  }
}

export function getLinkOpenPreference(kind: LinkOpenKind): LinkOpenPreference {
  return kind === "web" ? webLinkOpenPref() : localLinkOpenPref();
}

export function isLinkOpenCustomized(kind: LinkOpenKind): boolean {
  return getLinkOpenPreference(kind) !== LINK_OPEN_DEFAULTS[kind];
}

export function getLinkOpenPreferenceForUrl(url: string): LinkOpenPreference {
  return getLinkOpenPreference(isLocalOpenUrl(url) ? "local" : "web");
}

function linkOpenStorageKey(kind: LinkOpenKind, explicitOwner?: string): string {
  const suffix = LINK_OPEN_SUFFIXES[kind];
  return scopedStorageKey(suffix, explicitOwner) ?? `beatrice.${suffix}`;
}

/**
 * Rule 20 (upstream `useLinkOpenPreference.ts:9-10,141-145`):
 * Persist ONLY non-default overrides; choosing the default removes the stored key so
 * non-customized accounts follow future default changes.
 */
export function setLinkOpenPreference(
  kind: LinkOpenKind,
  next: LinkOpenPreference,
  explicitOwner?: string,
): void {
  if (kind === "web") webLinkOpenPref.set(next);
  else localLinkOpenPref.set(next);

  const key = linkOpenStorageKey(kind, explicitOwner);
  if (next === LINK_OPEN_DEFAULTS[kind]) {
    void Storage.removeItem(key).catch((err) => reportSilentError("settings.linkOpen.remove", err));
  } else {
    void Storage.setItem(key, next).catch((err) => reportSilentError("settings.linkOpen.save", err));
  }
}

export function restoreLinkOpenDefault(kind: LinkOpenKind, explicitOwner?: string): void {
  setLinkOpenPreference(kind, LINK_OPEN_DEFAULTS[kind], explicitOwner);
}

// ---------------------------------------------------------------------------
// 2. Notification Settings (upstream hooks/useNotificationSettings.ts)
// ---------------------------------------------------------------------------

export type ChibiNotifyMode = "always" | "unfocused" | "off";
export const CHIBI_NOTIFY_MODES: readonly ChibiNotifyMode[] = ["always", "unfocused", "off"];
export const DEFAULT_CHIBI_NOTIFY_MODE: ChibiNotifyMode = "always";

const NOTIFY_MODE_SUFFIX = "pref.notifications.chibiMode";
const LEGACY_NOTIFY_ENABLED_SUFFIX = "pref.notificationsEnabled";

export const chibiNotifyMode = signal<ChibiNotifyMode>(DEFAULT_CHIBI_NOTIFY_MODE);

export function isChibiNotifyMode(value: unknown): value is ChibiNotifyMode {
  return typeof value === "string" && (CHIBI_NOTIFY_MODES as readonly string[]).includes(value);
}

export function shouldDispatchDesktopSessionEvent(): boolean {
  return chibiNotifyMode() !== "off";
}

function notifyModeStorageKey(explicitOwner?: string): string {
  return scopedStorageKey(NOTIFY_MODE_SUFFIX, explicitOwner) ?? `beatrice.${NOTIFY_MODE_SUFFIX}`;
}

function legacyNotifyEnabledStorageKey(explicitOwner?: string): string {
  return (
    scopedStorageKey(LEGACY_NOTIFY_ENABLED_SUFFIX, explicitOwner) ??
    `beatrice.${LEGACY_NOTIFY_ENABLED_SUFFIX}`
  );
}

export function setChibiNotifyMode(next: ChibiNotifyMode, explicitOwner?: string): void {
  chibiNotifyMode.set(next);
  const enabled = next !== "off";
  notificationsEnabled.set(enabled);
  const key = notifyModeStorageKey(explicitOwner);
  const legacyKey = legacyNotifyEnabledStorageKey(explicitOwner);
  void Storage.setItem(key, next).catch((err) => reportSilentError("settings.notifyMode.save", err));
  void Storage.setItem(legacyKey, String(enabled)).catch((err) =>
    reportSilentError("settings.notifyMode.saveLegacy", err),
  );
}

// ---------------------------------------------------------------------------
// 3. Window Behavior Settings (upstream WindowBehaviorSection.tsx, AWB mode)
// ---------------------------------------------------------------------------

export type WindowsCloseBehavior = "tray" | "quit";
export type SettingsDesktopPlatform = "macos" | "windows" | "linux";

const LOGIN_ITEM_SUFFIX = "pref.windowBehavior.loginItem";
const CLOSE_BEHAVIOR_SUFFIX = "pref.windowBehavior.windowsCloseBehavior";
const SWALLOW_CLICK_SUFFIX = "pref.windowBehavior.swallowActivationClick";

export const loginItemEnabled = signal(false);
export const windowsCloseBehavior = signal<WindowsCloseBehavior | null>(null);
/** Upstream `hooks/useSwallowActivationClickSettings.ts:22`: `DEFAULT_ENABLED = false`. */
export const swallowActivationClick = signal(false);

export function resolveDesktopPlatform(override?: SettingsDesktopPlatform): SettingsDesktopPlatform {
  if (override) return override;
  const os = platform.os;
  if (os === "macos" || os === "windows" || os === "linux") return os;
  return "linux";
}

/**
 * Upstream `WindowBehaviorSection.tsx:39-43` (AWB product mode):
 * Since `keepAwake` is strictly excluded in AWB, Linux has zero visible rows so the
 * entire section hides cleanly without leaving empty padding.
 */
export function showsWindowBehaviorSection(platformOverride?: SettingsDesktopPlatform): boolean {
  const plat = resolveDesktopPlatform(platformOverride);
  return plat === "macos" || plat === "windows";
}

export function setLoginItemEnabled(next: boolean, explicitOwner?: string): void {
  loginItemEnabled.set(next);
  const key = scopedStorageKey(LOGIN_ITEM_SUFFIX, explicitOwner) ?? `beatrice.${LOGIN_ITEM_SUFFIX}`;
  void Storage.setItem(key, next ? "1" : "0").catch((err) =>
    reportSilentError("settings.windowBehavior.loginItem", err),
  );
  if (isDesktopWindowAvailable) {
    void Application.setLaunchAtLogin(next).catch((err) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
        reportSilentError("settings.windowBehavior.launchAtLogin", err);
      }
    });
  }
}

export function setWindowsCloseBehaviorPref(
  next: WindowsCloseBehavior,
  explicitOwner?: string,
): void {
  windowsCloseBehavior.set(next);
  const key =
    scopedStorageKey(CLOSE_BEHAVIOR_SUFFIX, explicitOwner) ?? `beatrice.${CLOSE_BEHAVIOR_SUFFIX}`;
  void Storage.setItem(key, next).catch((err) =>
    reportSilentError("settings.windowBehavior.closeBehavior", err),
  );
}

export function setSwallowActivationClickPref(next: boolean, explicitOwner?: string): void {
  swallowActivationClick.set(next);
  const key =
    scopedStorageKey(SWALLOW_CLICK_SUFFIX, explicitOwner) ?? `beatrice.${SWALLOW_CLICK_SUFFIX}`;
  void Storage.setItem(key, next ? "1" : "0").catch((err) =>
    reportSilentError("settings.windowBehavior.swallowClick", err),
  );
}

// ---------------------------------------------------------------------------
// 4. Cold-Restart Hydration & Logout Cleanup (generation-guarded)
// ---------------------------------------------------------------------------

let settingsGeneralGen = 0;

export function resetSettingsGeneralPrefs(): void {
  settingsGeneralGen += 1;
  webLinkOpenPref.set(LINK_OPEN_DEFAULTS.web);
  localLinkOpenPref.set(LINK_OPEN_DEFAULTS.local);
  chibiNotifyMode.set(DEFAULT_CHIBI_NOTIFY_MODE);
  notificationsEnabled.set(true);
  loginItemEnabled.set(false);
  windowsCloseBehavior.set(null);
  swallowActivationClick.set(false);
}

export function loadSettingsGeneralPrefs(explicitOwner?: string): Promise<void> {
  const gen = ++settingsGeneralGen;
  const webKey = linkOpenStorageKey("web", explicitOwner);
  const localKey = linkOpenStorageKey("local", explicitOwner);
  const notifyKey = notifyModeStorageKey(explicitOwner);
  const legacyNotifyKey = legacyNotifyEnabledStorageKey(explicitOwner);
  const loginKey =
    scopedStorageKey(LOGIN_ITEM_SUFFIX, explicitOwner) ?? `beatrice.${LOGIN_ITEM_SUFFIX}`;
  const closeKey =
    scopedStorageKey(CLOSE_BEHAVIOR_SUFFIX, explicitOwner) ?? `beatrice.${CLOSE_BEHAVIOR_SUFFIX}`;
  const swallowKey =
    scopedStorageKey(SWALLOW_CLICK_SUFFIX, explicitOwner) ?? `beatrice.${SWALLOW_CLICK_SUFFIX}`;

  return Promise.all([
    Storage.getItem(webKey),
    Storage.getItem(localKey),
    Storage.getItem(notifyKey),
    Storage.getItem(legacyNotifyKey),
    Storage.getItem(loginKey),
    Storage.getItem(closeKey),
    Storage.getItem(swallowKey),
  ])
    .then(async ([rawWeb, rawLocal, rawNotify, rawLegacyNotify, rawLogin, rawClose, rawSwallow]) => {
      if (gen !== settingsGeneralGen) return;

      const parsedWeb = parseLinkOpenPref(rawWeb);
      if (parsedWeb === LINK_OPEN_DEFAULTS.web) {
        await Storage.removeItem(webKey).catch((err) =>
          reportSilentError("settings.linkOpen.cleanDefaultWeb", err),
        );
      }
      webLinkOpenPref.set(parsedWeb ?? LINK_OPEN_DEFAULTS.web);

      const parsedLocal = parseLinkOpenPref(rawLocal);
      if (parsedLocal === LINK_OPEN_DEFAULTS.local) {
        await Storage.removeItem(localKey).catch((err) =>
          reportSilentError("settings.linkOpen.cleanDefaultLocal", err),
        );
      }
      localLinkOpenPref.set(parsedLocal ?? LINK_OPEN_DEFAULTS.local);

      if (isChibiNotifyMode(rawNotify)) {
        chibiNotifyMode.set(rawNotify);
        notificationsEnabled.set(rawNotify !== "off");
      } else if (rawLegacyNotify === "false") {
        // Legacy fallback from scoped Storage: `notificationsEnabled === "false"` maps to `"off"`.
        chibiNotifyMode.set("off");
        notificationsEnabled.set(false);
      } else {
        chibiNotifyMode.set(DEFAULT_CHIBI_NOTIFY_MODE);
        notificationsEnabled.set(true);
      }

      loginItemEnabled.set(rawLogin === "1");
      windowsCloseBehavior.set(
        rawClose === "tray" || rawClose === "quit" ? rawClose : null,
      );
      swallowActivationClick.set(rawSwallow === "1");
    })
    .catch((err) => reportSilentError("settings.generalPrefs.load", err));
}
