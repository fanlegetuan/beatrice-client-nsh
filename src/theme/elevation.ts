import { activeTheme, themeColor } from "./themeStore";

/**
 * Registered upstream shadow tokens (`themes/colors.ts`: `shadow-menu`, `shadow-soft-panel`,
 * `shadow-chip-raised`; `confirm-shadow` / `cmd-palette-shadow` alias the soft panel). They are
 * box-shadow strings, not colours, so the token sync drops them — mirrored here per light/dark.
 */
export interface NshShadow {
  x: number;
  y: number;
  blur: number;
  color: string;
}

const SHADOWS = {
  /** `0 4px 16px rgba(0,0,0,.15)` light / `.5` dark — menus, popovers, tooltips, toasts. */
  menu: { light: { x: 0, y: 4, blur: 16, color: "#00000026" }, dark: { x: 0, y: 4, blur: 16, color: "#00000080" } },
  /** `0 4px 12px rgb(0 0 0/.08)` light / `.3` dark — confirm dialog, command palette, panels. */
  softPanel: { light: { x: 0, y: 4, blur: 12, color: "#00000014" }, dark: { x: 0, y: 4, blur: 12, color: "#0000004d" } },
  /** `0 1px 2px rgba(0,0,0,.12)` light / `.4` dark — raised chips. */
  chipRaised: { light: { x: 0, y: 1, blur: 2, color: "#0000001f" }, dark: { x: 0, y: 1, blur: 2, color: "#00000066" } },
} as const satisfies Record<string, { light: NshShadow; dark: NshShadow }>;

export type ShadowToken = keyof typeof SHADOWS;

/** Theme-aware shadow array for nsh `boxShadow`. */
export function themeShadow(token: ShadowToken): NshShadow[] {
  const mode = activeTheme().type === "dark" ? "dark" : "light";
  return [{ ...SHADOWS[token][mode] }];
}

/** Upstream `--overlay-modal` (rgba(0,0,0,.5) light / .7 dark) modal scrim. */
export function modalOverlayColor(): string {
  return themeColor("overlay-modal", activeTheme().type === "dark" ? "#000000b3" : "#00000080");
}

/** Upstream `--overlay-lightbox` (rgba(0,0,0,.85) light & dark) fullscreen lightbox scrim. */
export function lightboxOverlayColor(): string {
  return themeColor("overlay-lightbox", "#000000d9");
}

function parseHexRgba(hex: string): [number, number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, 1];
  }
  if (clean.length === 8) {
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return null;
    return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, (n & 0xff) / 255];
  }
  return null;
}

/**
 * Scales the alpha channel of a 6- or 8-digit hex token safely without producing invalid 10-digit
 * hex strings when theme tokens already carry an alpha channel (e.g. `text-primary` `#ffffffd1`).
 */
export function withHexAlpha(hex: string, alphaFraction: number): string {
  const rgba = parseHexRgba(hex);
  if (!rgba) return hex;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(alphaFraction) ? alphaFraction : 1));
  const outAlpha = Math.max(0, Math.min(1, rgba[3] * clamped));
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(rgba[0])}${toHex(rgba[1])}${toHex(rgba[2])}${toHex(outAlpha * 255)}`;
}

/**
 * Replaces the alpha channel of a 6- or 8-digit hex token with an absolute alpha fraction
 * (e.g. deriving an exact 20% scrim from `overlay-modal` without multiplying its base alpha).
 */
export function setHexAlpha(hex: string, alphaFraction: number): string {
  const rgba = parseHexRgba(hex);
  if (!rgba) return hex;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(alphaFraction) ? alphaFraction : 1));
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(rgba[0])}${toHex(rgba[1])}${toHex(rgba[2])}${toHex(clamped * 255)}`;
}

/**
 * Porter-Duff source-over alpha composite of `overlayHex` over `baseHex` (`#rrggbb` or `#rrggbbaa`).
 * Handles both opaque and translucent bases (e.g., `surface-chip` `#ffffff0f` composited over
 * `background`, then `surface-hover` composited over the result) so hovering floating pills or
 * chips never turns pure white/black or bleeds underlying text through.
 */
export function compositeHexOver(baseHex: string, overlayHex: string): string {
  const base = parseHexRgba(baseHex);
  const over = parseHexRgba(overlayHex);
  if (!base || !over) return baseHex;
  const oa = over[3];
  const ba = base[3];
  const outA = oa + ba * (1 - oa);
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  if (outA <= 0) return "#00000000";
  const r = (over[0] * oa + base[0] * ba * (1 - oa)) / outA;
  const g = (over[1] * oa + base[1] * ba * (1 - oa)) / outA;
  const b = (over[2] * oa + base[2] * ba * (1 - oa)) / outA;
  if (outA >= 0.998) {
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
  return `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(outA * 255)}`;
}


