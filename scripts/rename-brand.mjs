#!/usr/bin/env node
/**
 * One-command product brand renamer for beatrice-client-nsh.
 *
 * Updates the single-source brand strings (`app.title` in zh-CN.ts / en-US.ts)
 * and package manifest (`nsh.json` name & optional app id) without touching
 * backend wire identifiers (such as `beatrice_image` MCP name or storage keys).
 *
 * Usage:
 *   node scripts/rename-brand.mjs --name "MyProduct" [--id "ai.myproduct.client"] [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { name: '', id: '', dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--name' && argv[i + 1]) {
      args.name = argv[++i].trim();
    } else if (a === '--id' && argv[i + 1]) {
      args.id = argv[++i].trim();
    } else if (a === '--dry-run') {
      args.dryRun = true;
    }
  }
  return args;
}

export function applyBrandRename(rootDir, opts) {
  const brandName = (opts.name || '').trim();
  if (!brandName) {
    throw new Error('Missing required --name "<Product Name>"');
  }
  if (/["\\\r\n]/.test(brandName)) {
    throw new Error('Brand name must not contain quotes, backslashes, or newlines');
  }
  const appId = (opts.id || '').trim();
  if (appId && !/^[a-z][a-z0-9.-]*[a-z0-9]$/.test(appId)) {
    throw new Error(`Invalid reverse-DNS app id: "${appId}"`);
  }

  const changes = [];
  const localeFiles = [
    path.join(rootDir, 'src', 'i18n', 'zh-CN.ts'),
    path.join(rootDir, 'src', 'i18n', 'en-US.ts'),
  ];
  for (const lf of localeFiles) {
    if (!fs.existsSync(lf)) continue;
    const before = fs.readFileSync(lf, 'utf8');
    const after = before.replace(
      /^(\s*"app\.title":\s*)"[^"]*"(,?)$/m,
      (_m, p1, p2) => `${p1}"${brandName}"${p2}`,
    );
    if (after !== before) {
      changes.push({ file: path.relative(rootDir, lf), kind: 'i18n:app.title' });
      if (!opts.dryRun) fs.writeFileSync(lf, after, 'utf8');
    }
  }

  const nshJsonPath = path.join(rootDir, 'nsh.json');
  if (fs.existsSync(nshJsonPath)) {
    const raw = fs.readFileSync(nshJsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    let mutated = false;
    if (parsed.name !== brandName) {
      parsed.name = brandName;
      mutated = true;
    }
    if (appId && parsed.id !== appId) {
      parsed.id = appId;
      mutated = true;
    }
    if (mutated) {
      changes.push({ file: 'nsh.json', kind: appId ? 'nsh:name+id' : 'nsh:name' });
      if (!opts.dryRun) {
        fs.writeFileSync(nshJsonPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
      }
    }
  }

  return { brandName, appId: appId || null, dryRun: Boolean(opts.dryRun), changes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  try {
    const result = applyBrandRename(ROOT, args);
    console.log(
      `${result.dryRun ? '[DRY-RUN] ' : ''}Renamed brand to "${result.brandName}"${result.appId ? ` (${result.appId})` : ''}: ${result.changes.length} file(s) updated.`,
    );
    for (const c of result.changes) {
      console.log(`  - ${c.file} (${c.kind})`);
    }
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
