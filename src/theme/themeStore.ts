import { computed, setTheme, signal } from "nsh";
import type { ImageAsset } from "nsh";

import dreamWebp from "../../assets/wallpapers/beatrice-dream.webp";
import studioWebp from "../../assets/wallpapers/beatrice-studio.webp";
import windowWebp from "../../assets/wallpapers/beatrice-window.webp";
import dreamMp4 from "../../assets/wallpapers/beatrice-dream.mp4";
import studioMp4 from "../../assets/wallpapers/beatrice-studio.mp4";
import windowMp4 from "../../assets/wallpapers/beatrice-window.mp4";

import {
  BUILTIN_THEME_MAP,
  BUILTIN_THEMES,
  mergeCustomTheme,
  toNshTheme as toNshThemeBase,
  type BeatriceColorKey,
  type BeatriceThemeDefinition,
} from "./generated-themes";
import { FONT_CODE, FONT_UI } from "./scale";

/** Generated nsh theme + upstream UI/code font stacks (`--app-font-ui-default` / `--app-font-code-default`). */
function toNshTheme(def: BeatriceThemeDefinition) {
  const base = toNshThemeBase(def);
  return {
    cssVars: {
      ...base.cssVars,
      theme: { ...base.cssVars.theme, "font-sans": FONT_UI, "font-mono": FONT_CODE },
    },
  };
}

export type WallpaperId = "dream" | "studio" | "window";
export type WallpaperMode = "off" | "static" | "video";

export interface WallpaperEntry {
  id: WallpaperId;
  labelZh: string;
  labelEn: string;
  staticAsset: ImageAsset;
  videoSrc: string;
}

export const WALLPAPERS: readonly WallpaperEntry[] = [
  {
    id: "dream",
    labelZh: "黄金乡之梦 (Dream)",
    labelEn: "Golden Dream",
    staticAsset: dreamWebp,
    videoSrc: dreamMp4,
  },
  {
    id: "studio",
    labelZh: "工作台 (Studio)",
    labelEn: "Studio",
    staticAsset: studioWebp,
    videoSrc: studioMp4,
  },
  {
    id: "window",
    labelZh: "窗景 (Window)",
    labelEn: "Window",
    staticAsset: windowWebp,
    videoSrc: windowMp4,
  },
];

export const themeId = signal<string>("cindy-dark");
export const customThemeJson = signal<string>("");
export const customThemeError = signal<string | null>(null);
export const wallpaperId = signal<WallpaperId>("dream");
export const wallpaperMode = signal<WallpaperMode>("off");

export const activeTheme = computed<BeatriceThemeDefinition>(() => {
  const base = BUILTIN_THEME_MAP[themeId()] ?? BUILTIN_THEMES[0];
  const raw = customThemeJson().trim();
  if (!raw) return base;
  try {
    return mergeCustomTheme(base, raw);
  } catch {
    return base;
  }
});

/**
 * Reactive lookup of any upstream color token (`themes/colors.ts` key) for the active theme,
 * e.g. `themeColor("msg-user-bg")`. Falls back to `fallback`, then to the theme's text color.
 */
export function themeColor(key: BeatriceColorKey, fallback?: string): string {
  const def = activeTheme();
  return def.colors[key] ?? fallback ?? def.tokens.textPrimary;
}

export const activeWallpaper =computed<WallpaperEntry>(() => {
  return WALLPAPERS.find((w) => w.id === wallpaperId()) ?? WALLPAPERS[0];
});

export function applyThemeById(id: string): void {
  const def = BUILTIN_THEME_MAP[id];
  if (!def) return;
  themeId.set(def.id);
  setTheme(toNshTheme(activeTheme()));
}

export function applyCustomThemeJson(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    customThemeJson.set("");
    customThemeError.set(null);
    setTheme(toNshTheme(activeTheme()));
    return true;
  }
  try {
    const base = BUILTIN_THEME_MAP[themeId()] ?? BUILTIN_THEMES[0];
    const merged = mergeCustomTheme(base, trimmed);
    customThemeJson.set(trimmed);
    customThemeError.set(null);
    setTheme(toNshTheme(merged));
    return true;
  } catch (err) {
    customThemeError.set(err instanceof Error ? err.message : String(err));
    return false;
  }
}

export function initThemeSystem(): void {
  setTheme(toNshTheme(activeTheme()));
}

/** Returns a semi-transparent surface color when a wallpaper is visible behind the shell. */
export function withBackdropAlpha(hex: string, mode: WallpaperMode, alphaHex = "dc"): string {
  if (mode === "off") return hex;
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return `${hex}${alphaHex}`;
  }
  return hex;
}

export { BUILTIN_THEMES };
