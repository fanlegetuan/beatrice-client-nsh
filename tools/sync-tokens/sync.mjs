#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const BEATRICE_THEMES_DIR = '/home/allengl/repos/beatrice/client/apps/desktop/src/renderer/themes';
const COLORS_TS_PATH = path.join(BEATRICE_THEMES_DIR, 'colors.ts');
const BUILTIN_DIR = path.join(BEATRICE_THEMES_DIR, 'builtin');
const OUT_PATH = path.resolve(import.meta.dirname, '../../src/theme/generated-themes.ts');

const THEME_ORDER = [
  'default-dark',
  'default-light',
  'cindy-dark',
  'cindy-light',
  'atom-one-light',
  'solarized-light',
  'eclipse',
  'one-dark-pro',
  'github-dark',
  'monokai-pro',
  'material-ocean-hc',
];

function extractDefaults() {
  const src = fs.readFileSync(COLORS_TS_PATH, 'utf8');
  const match = src.match(/const GENERATED_DEFAULTS = (\{[\s\S]*?\n\}) as const;/);
  if (!match) throw new Error('Could not find GENERATED_DEFAULTS in colors.ts');
  return JSON.parse(match[1]);
}

function stripCommentsAndTrailingCommas(objLiteral) {
  // Parse JS object literal safely by evaluating stripped object after verifying no code execution
  let out = '';
  let inStr = null;
  let escaped = false;
  for (let i = 0; i < objLiteral.length; i += 1) {
    const ch = objLiteral[i];
    const next = objLiteral[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < objLiteral.length && objLiteral[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < objLiteral.length && !(objLiteral[i] === '*' && objLiteral[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function parseBuiltinTheme(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const idMatch = src.match(/\bid:\s*'([^']+)'/);
  const nameMatch = src.match(/\bname:\s*'([^']+)'/);
  const typeMatch = src.match(/\btype:\s*'(light|dark)'/);
  if (!idMatch || !nameMatch || !typeMatch) {
    throw new Error(`Missing theme metadata in ${filePath}`);
  }
  const overridesMatch = src.match(/const GENERATED_OVERRIDES = (\{[\s\S]*?\n\})\s*as const;/);
  let overrides = {};
  if (overridesMatch) {
    const cleaned = stripCommentsAndTrailingCommas(overridesMatch[1]);
    // Convert single quotes or unquoted keys via JSON5-like Function evaluation on pure literal
    overrides = Function(`"use strict"; return (${cleaned});`)();
  }
  return {
    id: idMatch[1],
    name: nameMatch[1],
    type: typeMatch[1],
    overrides,
  };
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHexByte(n) {
  return clampByte(n).toString(16).padStart(2, '0');
}

function hslToHex(hDeg, sPct, lPct, alpha = 1) {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    r = hue2rgb(h + 1 / 3);
    g = hue2rgb(h);
    b = hue2rgb(h - 1 / 3);
  }
  const rgb = `#${toHexByte(r * 255)}${toHexByte(g * 255)}${toHexByte(b * 255)}`;
  if (alpha < 0.999) {
    return `${rgb}${toHexByte(Math.max(0, Math.min(1, alpha)) * 255)}`;
  }
  return rgb;
}

function normalizeColor(raw) {
  if (!raw || typeof raw !== 'string') return '#000000';
  const s = raw.trim();
  if (s === 'transparent') return '#00000000';
  if (/^#[0-9a-fA-F]{6}$/.test(s) || /^#[0-9a-fA-F]{8}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  const rgbaMatch = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbaMatch) {
    const r = toHexByte(Number(rgbaMatch[1]));
    const g = toHexByte(Number(rgbaMatch[2]));
    const b = toHexByte(Number(rgbaMatch[3]));
    const a = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    return a < 0.999 ? `#${r}${g}${b}${toHexByte(a * 255)}` : `#${r}${g}${b}`;
  }
  const hslBare = s.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%(?:\s*\/\s*([\d.]+))?$/);
  if (hslBare) {
    return hslToHex(
      Number(hslBare[1]),
      Number(hslBare[2]),
      Number(hslBare[3]),
      hslBare[4] !== undefined ? Number(hslBare[4]) : 1,
    );
  }
  return s;
}

function resolveColorMap(defaults, themeDef) {
  const mode = themeDef.type;
  const rawMap = {};
  for (const [k, pair] of Object.entries(defaults)) {
    const val = pair && typeof pair === 'object' ? pair[mode] : null;
    if (typeof val === 'string') rawMap[k] = val;
  }
  for (const [k, v] of Object.entries(themeDef.overrides)) {
    if (typeof v === 'string') rawMap[k] = v;
  }

  const cache = new Map();
  function resolveKey(key, stack = new Set()) {
    if (cache.has(key)) return cache.get(key);
    if (stack.has(key)) return '#888888';
    const raw = rawMap[key];
    if (!raw) return '#888888';
    const nextStack = new Set(stack);
    nextStack.add(key);

    let val = raw.trim();
    const varMatch = val.match(/^var\(--([a-zA-Z0-9_-]+)\)$/);
    if (varMatch) {
      val = resolveKey(varMatch[1], nextStack);
    } else if (val.includes('var(--')) {
      val = val.replace(/var\(--([a-zA-Z0-9_-]+)\)/g, (_, ref) => resolveKey(ref, nextStack));
    }
    const normalized = normalizeColor(val);
    cache.set(key, normalized);
    return normalized;
  }

  const pick = (key, fallback) => {
    const v = resolveKey(key);
    return v && !v.includes('color-mix(') ? v : fallback;
  };

  const accentBg = pick('accent-cta-bg', mode === 'dark' ? '#ffffff' : '#262626');
  const accentSoft =
    accentBg.length >= 7
      ? `${accentBg.slice(0, 7)}${mode === 'dark' ? '24' : '1a'}`
      : mode === 'dark'
        ? '#ffffff24'
        : '#2626261a';

  return {
    surface: pick('surface', mode === 'dark' ? '#1f1f1e' : '#f8f8f6'),
    surfaceElevated: pick('surface-elevated', mode === 'dark' ? '#2c2c2a' : '#ffffff'),
    surfaceCard: pick('surface-card-ivory', mode === 'dark' ? '#2c2c2a' : '#faf9f5'),
    surfaceChip: pick('surface-chip', mode === 'dark' ? '#3c3c3a' : '#e5e5e5'),
    surfaceHover: pick('surface-hover', mode === 'dark' ? '#3c3c3a' : '#e5e5e5'),
    surfaceOnCard: pick('surface-on-card', mode === 'dark' ? '#1f1f1e' : '#ffffff'),
    borderDefault: pick('border-default', mode === 'dark' ? '#3c3c3a' : '#d7d7d4'),
    borderSubtle: pick('border', mode === 'dark' ? '#494745' : '#e5e5e5'),
    textPrimary: pick('text-primary', mode === 'dark' ? '#d4d4d4' : '#262626'),
    textSecondary: pick('text-secondary', mode === 'dark' ? '#a3a3a3' : '#737373'),
    textTertiary: pick('text-tertiary', mode === 'dark' ? '#737373' : '#a3a3a3'),
    textDisabled: pick('text-disabled', mode === 'dark' ? '#525252' : '#d4d4d4'),
    accentBg,
    accentFg: pick('accent-pure-cta-fg', mode === 'dark' ? '#000000' : '#ffffff'),
    accentHover: pick('accent-hover', mode === 'dark' ? '#e5e5e5' : '#262626'),
    accentSoft,
    destructive: pick('destructive', mode === 'dark' ? '#e55c5c' : '#ef4444'),
    success: pick('remote-status-ready', '#2aae5b'),
    warning: pick('warning-fg', '#f3a115'),
    info: pick('perm-auto-selected-text', '#417cdd'),
    sidebarBg: pick('sidebar', mode === 'dark' ? '#1f1f1e' : '#f8f8f6'),
    sidebarBorder: pick('sidebar-border', mode === 'dark' ? '#3c3c3a' : '#d7d7d4'),
    sidebarItemHover: pick('sidebar-item-hover', mode === 'dark' ? '#3c3c3a' : '#e5e5e5'),
    sidebarItemActive: pick('sidebar-item-active', mode === 'dark' ? '#2c2c2a' : '#e5e5e5'),
    sidebarItemActiveFg: pick('sidebar-item-active-foreground', mode === 'dark' ? '#d4d4d4' : '#262626'),
    chatInputBg: pick('chat-input-bg', mode === 'dark' ? '#2c2c2a' : '#ffffff'),
    chatInputBorder: pick('chat-input-border', mode === 'dark' ? '#3c3c3a' : '#d7d7d4'),
    chatInputBorderFocus: pick('chat-input-border-focus', mode === 'dark' ? '#737373' : '#a3a3a3'),
    mdTableBg: pick('md-table-bg', mode === 'dark' ? '#2c2c2a8c' : '#ececea8c'),
    permAutoSelectedText: pick('perm-auto-selected-text', '#417cdd'),
  };
}

function main() {
  const defaults = extractDefaults();
  const files = fs.readdirSync(BUILTIN_DIR).filter((f) => f.endsWith('.ts'));
  const parsed = files.map((f) => parseBuiltinTheme(path.join(BUILTIN_DIR, f)));
  parsed.sort((a, b) => {
    const ia = THEME_ORDER.indexOf(a.id);
    const ib = THEME_ORDER.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const themes = parsed.map((def) => ({
    id: def.id,
    name: def.name,
    type: def.type,
    tokens: resolveColorMap(defaults, def),
  }));

  const header = `// Generated by tools/sync-tokens/sync.mjs from beatrice/client design-tokens & builtin themes.
// Do not edit manually; re-run \`node tools/sync-tokens/sync.mjs\` to refresh.

import type { Theme } from "nsh";

export type ThemeAppearance = "light" | "dark";

export interface BeatriceThemeTokens {
  surface: string;
  surfaceElevated: string;
  surfaceCard: string;
  surfaceChip: string;
  surfaceHover: string;
  surfaceOnCard: string;
  borderDefault: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textDisabled: string;
  accentBg: string;
  accentFg: string;
  accentHover: string;
  accentSoft: string;
  destructive: string;
  success: string;
  warning: string;
  info: string;
  sidebarBg: string;
  sidebarBorder: string;
  sidebarItemHover: string;
  sidebarItemActive: string;
  sidebarItemActiveFg: string;
  chatInputBg: string;
  chatInputBorder: string;
  chatInputBorderFocus: string;
  mdTableBg: string;
  permAutoSelectedText: string;
}

export interface BeatriceThemeDefinition {
  id: string;
  name: string;
  type: ThemeAppearance;
  tokens: BeatriceThemeTokens;
}

export const BUILTIN_THEMES: readonly BeatriceThemeDefinition[] = ${JSON.stringify(themes, null, 2)} as const;

export const BUILTIN_THEME_MAP: Record<string, BeatriceThemeDefinition> = Object.fromEntries(
  BUILTIN_THEMES.map((item) => [item.id, item]),
);

function buildCssVars(tokens: BeatriceThemeTokens): Record<string, string> {
  return {
    background: tokens.surface,
    foreground: tokens.textPrimary,
    card: tokens.surfaceCard,
    "card-foreground": tokens.textPrimary,
    popover: tokens.surfaceElevated,
    "popover-foreground": tokens.textPrimary,
    primary: tokens.accentBg,
    "primary-foreground": tokens.accentFg,
    secondary: tokens.surfaceChip,
    "secondary-foreground": tokens.textPrimary,
    muted: tokens.surfaceElevated,
    "muted-foreground": tokens.textSecondary,
    accent: tokens.surfaceHover,
    "accent-foreground": tokens.textPrimary,
    destructive: tokens.destructive,
    "destructive-foreground": "#ffffff",
    border: tokens.borderDefault,
    input: tokens.chatInputBorder,
    ring: tokens.info,
    sidebar: tokens.sidebarBg,
    "sidebar-foreground": tokens.textPrimary,
    "sidebar-border": tokens.sidebarBorder,
    "sidebar-accent": tokens.sidebarItemActive,
    "sidebar-accent-foreground": tokens.sidebarItemActiveFg,
  };
}

export function toNshTheme(def: BeatriceThemeDefinition): Theme {
  const vars = buildCssVars(def.tokens);
  return {
    cssVars: {
      theme: { radius: "8px" },
      light: vars,
      dark: vars,
    },
  };
}

/** Merge a user-supplied custom theme JSON object onto a base theme. */
export function mergeCustomTheme(
  base: BeatriceThemeDefinition,
  rawJson: string,
): BeatriceThemeDefinition {
  const parsed = JSON.parse(rawJson) as {
    id?: string;
    name?: string;
    type?: ThemeAppearance;
    colors?: Record<string, string>;
    tokens?: Partial<BeatriceThemeTokens>;
  };
  const colors = parsed.colors ?? {};
  const nextTokens: BeatriceThemeTokens = {
    ...base.tokens,
    ...(parsed.tokens ?? {}),
    ...(colors.surface ? { surface: colors.surface } : {}),
    ...(colors["surface-elevated"] ? { surfaceElevated: colors["surface-elevated"] } : {}),
    ...(colors["surface-card-ivory"] ? { surfaceCard: colors["surface-card-ivory"] } : {}),
    ...(colors["surface-chip"] ? { surfaceChip: colors["surface-chip"] } : {}),
    ...(colors["surface-hover"] ? { surfaceHover: colors["surface-hover"] } : {}),
    ...(colors["border-default"] ? { borderDefault: colors["border-default"] } : {}),
    ...(colors["text-primary"] ? { textPrimary: colors["text-primary"] } : {}),
    ...(colors["text-secondary"] ? { textSecondary: colors["text-secondary"] } : {}),
    ...(colors["text-tertiary"] ? { textTertiary: colors["text-tertiary"] } : {}),
    ...(colors["accent-cta-bg"] ? { accentBg: colors["accent-cta-bg"] } : {}),
    ...(colors["accent-pure-cta-fg"] ? { accentFg: colors["accent-pure-cta-fg"] } : {}),
    ...(colors["sidebar"] ? { sidebarBg: colors["sidebar"] } : {}),
    ...(colors["chat-input-bg"] ? { chatInputBg: colors["chat-input-bg"] } : {}),
  };
  return {
    id: parsed.id?.trim() || "custom",
    name: parsed.name?.trim() || "Custom Theme",
    type: parsed.type === "light" || parsed.type === "dark" ? parsed.type : base.type,
    tokens: nextTokens,
  };
}
`;

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, header, 'utf8');
  console.log(`Synced ${themes.length} Beatrice themes -> ${OUT_PATH}`);
}

main();
