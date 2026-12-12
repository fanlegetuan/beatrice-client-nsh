#!/usr/bin/env node
/**
 * One-shot codemod: align literal `fontSize` / `border*Radius` numbers in TSX with the
 * reference client's DS-8 scale (see src/theme/scale.ts).
 *
 * Font sizes — measured against upstream Tailwind usage per module (2026-12-12, ref c836554):
 *   team                         port 9/10/11 dominant vs upstream 12/13/14  → shift +2 (cap 14)
 *   solo / right-sidebar / settings  port ~1px below upstream            → shift +1 (cap 14)
 *   everything else (shell, components, auth) already on scale           → only floor 9 → 10
 * Shifts are order-preserving so in-component hierarchy is kept; sizes >= 14 are untouched.
 *
 * Radii — upstream steps are 4/6/8/12/16/24/full (rounded / md / lg / xl / 2xl / 3xl), plus rare
 * arbitrary 2/3/10/14 which are left as-is. Off-scale 5/7/9/11/13 (≤3 uses upstream) snap to the
 * nearest *common* step: 5→6, 7→8, 9→8, 11→12, 13→12.
 *
 * Usage: node scripts/align-type-scale.mjs [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry');

const SHIFT_RULES = [
  { prefix: 'src/features/team/', shift: 2 },
  { prefix: 'src/features/solo/', shift: 1 },
  { prefix: 'src/features/right-sidebar/', shift: 1 },
  { prefix: 'src/features/settings/', shift: 1 },
];

const RADIUS_SNAP = { 5: 6, 7: 8, 9: 8, 11: 12, 13: 12 };

function shiftFor(rel) {
  return SHIFT_RULES.find((r) => rel.startsWith(r.prefix))?.shift ?? 0;
}

function mapFont(n, shift) {
  if (n >= 14) return n;
  const next = Math.min(14, n + shift);
  return Math.max(10, next);
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.endsWith('.tsx') && !e.name.includes('.test.')) out.push(full);
  }
  return out;
}

const files = [...walk(path.join(ROOT, 'src')), path.join(ROOT, 'App.tsx')];
const stats = { files: 0, font: 0, radius: 0 };
for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const shift = shiftFor(rel);
  const src = fs.readFileSync(file, 'utf8');
  let font = 0;
  let radius = 0;
  let out = src.replace(/\bfontSize: (\d+)\b(?!\.)/g, (m, num) => {
    const n = Number(num);
    const next = mapFont(n, shift);
    if (next === n) return m;
    font += 1;
    return `fontSize: ${next}`;
  });
  out = out.replace(/\b(border(?:Top|Bottom)?(?:Left|Right)?Radius): (\d+)\b(?!\.)/g, (m, prop, num) => {
    const next = RADIUS_SNAP[Number(num)];
    if (next === undefined) return m;
    radius += 1;
    return `${prop}: ${next}`;
  });
  if (out !== src) {
    stats.files += 1;
    stats.font += font;
    stats.radius += radius;
    console.log(`${rel}: fontSize ${font}, radius ${radius}`);
    if (!DRY) fs.writeFileSync(file, out, 'utf8');
  }
}
console.log(`${DRY ? '[dry] ' : ''}files=${stats.files} fontSize=${stats.font} radius=${stats.radius}`);
