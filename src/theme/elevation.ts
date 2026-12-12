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
