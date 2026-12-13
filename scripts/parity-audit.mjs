#!/usr/bin/env node
/**
 * Dual-repository parity audit & guardrail checker for beatrice-client-nsh vs beatrice/client.
 *
 * Usage:
 *   node scripts/parity-audit.mjs [--ref /path/to/beatrice/client] [--json] [--strict-guards]
 *
 * Checks:
 *   1. Dead / unused transport API exports (catches "defined wrapper but UI only mutated local signal").
 *   2. AWB Hide-List / ADR-0039 red-line guard (fails if hidden tabs/features leak into UI).
 *   3. Hardcoded product name guard in new JSX UI strings.
 *   4. Dual-repo REST / Node RPC / Team SSE coverage report against the read-only reference repo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { ref: null, json: false, strictGuards: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--ref' && argv[i + 1]) {
      args.ref = path.resolve(argv[++i]);
    } else if (a === '--json') {
      args.json = true;
    } else if (a === '--strict-guards') {
      args.strictGuards = true;
    }
  }
  return args;
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === 'target') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function resolveRefDir(cliRef) {
  if (cliRef && fs.existsSync(cliRef)) return cliRef;
  if (process.env.BEATRICE_REF_DIR && fs.existsSync(process.env.BEATRICE_REF_DIR)) {
    return path.resolve(process.env.BEATRICE_REF_DIR);
  }
  const upstreamPath = path.join(ROOT, '.upstream-sync');
  if (fs.existsSync(upstreamPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(upstreamPath, 'utf8'));
      for (const candidate of cfg.referenceSearchPaths || []) {
        const resolved = path.resolve(ROOT, candidate);
        if (fs.existsSync(resolved)) return resolved;
      }
    } catch {
      // ignore malformed json
    }
  }
  return null;
}

function normalizeTeamPath(raw) {
  return raw
    .replace(/\$\{[^}]+\}/g, ':param')
    .replace(/\?.*$/, '')
    .replace(/\/+$/, '');
}

function extractTeamPaths(files) {
  const found = new Set();
  const re = /\/team\/v1\/(?:\$\{[^}]+\}|[A-Za-z0-9_.:/-])+/g;
  for (const f of files) {
    if (f.includes('.test.') || f.includes('__tests__')) continue;
    const text = fs.readFileSync(f, 'utf8');
    let m;
    while ((m = re.exec(text)) !== null) {
      found.add(normalizeTeamPath(m[0]));
    }
  }
  return found;
}

function extractNodeRpcMethods(files, mode) {
  const found = new Set();
  const reTarget = /nodeRpc(?:<[\s\S]{0,400}?>)?\(\s*[A-Za-z0-9_.]+\s*,\s*['"]([a-z][a-z0-9_]+)['"]/g;
  const reTargetInline = /['"](ssh_fs_list|ssh_fs_read|ssh_fs_write|ssh_fs_mkdir|ssh_fs_rename|ssh_fs_delete|fs_list|fs_read|fs_write|fs_mkdir|fs_rename|fs_delete|fs_tree|ssh_fs_tree|ssh_fs_stat)['"]/g;
  const reRefRpc = /\.rpc(?:<[\s\S]{0,300}?>)?\(\s*['"]([a-z0-9_]+)['"]/g;
  const reRefAllowlist = /^\s*'([a-z0-9_]+)',\s*$/gm;
  for (const f of files) {
    if (f.includes('.test.') || f.includes('__tests__')) continue;
    const text = fs.readFileSync(f, 'utf8');
    const re = mode === 'target' ? reTarget : reRefRpc;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[1].includes('_') || m[1] === 'whoami' || m[1] === 'memory') {
        found.add(m[1]);
      }
    }
    if (mode === 'target' && f.includes(`${path.sep}transport${path.sep}`)) {
      let im;
      while ((im = reTargetInline.exec(text)) !== null) {
        found.add(im[1]);
      }
    }
    if (mode === 'ref' && f.endsWith(path.join('main', 'awb', 'ipc.ts'))) {
      let a;
      while ((a = reRefAllowlist.exec(text)) !== null) {
        if (a[1].includes('_') || a[1] === 'whoami' || a[1] === 'memory') {
          found.add(a[1]);
        }
      }
    }
  }
  return found;
}

function extractSsePrefixes(file) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const set = new Set();
  const re = /['"]([a-z_]+:[a-z_*]+|[a-z_]+_)['"]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1].includes(':') || m[1].startsWith('goal_') || m[1].startsWith('project_')) {
      set.add(m[1]);
    }
  }
  return [...set].sort();
}

function loadManifest() {
  const manifestPath = path.join(ROOT, 'docs', 'parity-manifest.json');
  if (!fs.existsSync(manifestPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return {};
  }
}

function checkUnusedTransportExports(srcFiles, allowedSet) {
  const transportFiles = [
    path.join(ROOT, 'src', 'transport', 'teamClient.ts'),
    ...walkFiles(path.join(ROOT, 'src', 'transport', 'team'), ['.ts']),
    path.join(ROOT, 'src', 'transport', 'teamP1Client.ts'),
    path.join(ROOT, 'src', 'transport', 'teamP2Client.ts'),
    ...walkFiles(path.join(ROOT, 'src', 'transport', 'teamP2'), ['.ts']),
    path.join(ROOT, 'src', 'transport', 'nodeClient.ts'),
    path.join(ROOT, 'src', 'transport', 'nodeM3Client.ts'),
    ...walkFiles(path.join(ROOT, 'src', 'transport', 'nodeM3'), ['.ts']),
    path.join(ROOT, 'src', 'transport', 'nodeP2Client.ts'),
  ].filter((f) => fs.existsSync(f));

  const barrelText = [
    path.join(ROOT, 'src', 'transport', 'teamClient.ts'),
    path.join(ROOT, 'src', 'transport', 'teamP2Client.ts'),
  ]
    .filter((f) => fs.existsSync(f))
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');

  const consumerFiles = srcFiles.filter(
    (f) => !f.includes(`${path.sep}transport${path.sep}`) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
  );
  const consumerBlob = consumerFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  const unused = [];
  const exportFnRe = /export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/g;
  for (const tf of transportFiles) {
    const content = fs.readFileSync(tf, 'utf8');
    const isInternalCore = tf.endsWith(path.join('team', 'core.ts'));
    let m;
    while ((m = exportFnRe.exec(content)) !== null) {
      const fnName = m[1];
      if (allowedSet.has(fnName)) continue;
      const useRe = new RegExp(`\\b${fnName}\\b`);
      if (isInternalCore && !useRe.test(barrelText)) {
        // Package-private helper in team/core.ts (not re-exported publicly): verify used by another transport module.
        const siblingBlob = transportFiles
          .filter((other) => other !== tf)
          .map((other) => fs.readFileSync(other, 'utf8'))
          .join('\n');
        if (!useRe.test(siblingBlob)) {
          unused.push({ file: path.relative(ROOT, tf), name: fnName });
        }
        continue;
      }
      if (!useRe.test(consumerBlob)) {
        unused.push({ file: path.relative(ROOT, tf), name: fnName });
      }
    }
  }
  return unused;
}

function checkAwbRedLines() {
  const violations = [];
  const settingsView = path.join(ROOT, 'src', 'features', 'settings', 'SettingsView.tsx');
  if (fs.existsSync(settingsView)) {
    const text = fs.readFileSync(settingsView, 'utf8');
    for (const forbidden of ['"im-bot"', '"voice-input"', '"billing"', '"device-link"', '"ghost"']) {
      if (text.includes(forbidden)) {
        violations.push(`SettingsView.tsx exposes AWB-hidden tab ${forbidden}`);
      }
    }
  }

  const waveDStore = path.join(ROOT, 'src', 'state', 'settingsWaveDStore.ts');
  if (fs.existsSync(waveDStore)) {
    const text = fs.readFileSync(waveDStore, 'utf8');
    const sectionsMatch = text.match(/export const SETTINGS_SEARCH_SECTIONS[\s\S]*?\];/);
    if (sectionsMatch) {
      const block = sectionsMatch[0].toLowerCase();
      for (const kw of ['im-bot', 'voice-input', 'billing', 'keep-awake', 'smart contacts', 'cshare']) {
        if (block.includes(kw)) {
          violations.push(`SETTINGS_SEARCH_SECTIONS indexes forbidden AWB-hidden keyword "${kw}"`);
        }
      }
    }
  }

  const svnCheckFiles = [
    path.join(ROOT, 'src', 'features', 'team', 'TeamGoalsProjectsView.tsx'),
    path.join(ROOT, 'src', 'features', 'team', 'ProjectCloudFilesPanel.tsx'),
    path.join(ROOT, 'src', 'features', 'team', 'TeamOrgP2Panels.tsx'),
    ...walkFiles(path.join(ROOT, 'src', 'features', 'team', 'p2'), ['.tsx']),
  ];
  for (const full of svnCheckFiles) {
    if (fs.existsSync(full)) {
      const text = fs.readFileSync(full, 'utf8');
      const stripped = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/\bsvn\b/i.test(stripped)) {
        violations.push(`${path.relative(ROOT, full)} references SVN outside comments (violates ADR-0039)`);
      }
    }
  }

  const storeFile = path.join(ROOT, 'src', 'state', 'rightSidebarExtrasStore.ts');
  if (fs.existsSync(storeFile)) {
    const text = fs.readFileSync(storeFile, 'utf8');
    if (!text.includes('kind !== "agent"') && !text.includes("kind !== 'agent'")) {
      violations.push('rightSidebarExtrasStore.ts missing kind !== "agent" filter for Background Tasks');
    }
  }

  return violations;
}

function checkStoreHydrationWiring() {
  const warnings = [];
  const srcFiles = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']).filter(
    (f) => !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
  );
  const blob = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  // Rust-declared NativeStore methods only need >= 1 call site in src/
  for (const method of ['listSessionsJson', 'listMessagesJson', 'deleteSession']) {
    const matches = blob.match(new RegExp(`\\.${method}\\b`, 'g')) || [];
    if (matches.length < 1) {
      warnings.push(`Critical NativeStore method "${method}" has no call site in src/`);
    }
  }
  // TS-declared transport functions need >= 2 occurrences (declaration + at least 1 caller)
  for (const method of ['markTeamInboxRead', 'archiveTeamInboxItem', 'fetchIssueRuns', 'fetchSpacePins']) {
    const matches = blob.match(new RegExp(`\\b${method}\\b`, 'g')) || [];
    if (matches.length < 2) {
      warnings.push(`Critical transport API "${method}" appears unwired (occurrences=${matches.length})`);
    }
  }
  for (const f of srcFiles) {
    const stripped = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/\.catch\(\s*\(\)\s*=>\s*undefined\s*,?\s*\)/.test(stripped)) {
      warnings.push(`Silent .catch(() => undefined) found in ${path.relative(ROOT, f)} — use reportSilentError`);
    }
  }
  return warnings;
}

function checkI18nAndBrandGuards(srcFiles) {
  const issues = [];
  const i18nDir = path.join(ROOT, 'src', 'i18n');
  const zhFile = path.join(i18nDir, 'zh-CN.ts');
  const enFile = path.join(i18nDir, 'en-US.ts');
  const i18nFile = path.join(i18nDir, 'index.ts');
  const listLocaleFiles = (prefix) =>
    fs.existsSync(i18nDir)
      ? fs
          .readdirSync(i18nDir)
          .filter((name) => name === `${prefix}.ts` || (name.startsWith(`${prefix}-`) && name.endsWith('.ts')))
          .sort()
          .map((name) => ({ label: name, fullPath: path.join(i18nDir, name) }))
      : [];
  const extractKeys = (slice) => {
    const s = new Set();
    for (const m of slice.matchAll(/^\s*"([^"]+)":/gm)) s.add(m[1]);
    return s;
  };
  let zhKeys = null;
  let enKeys = null;
  const zhFiles = listLocaleFiles('zh-CN');
  const enFiles = listLocaleFiles('en-US');
  if (zhFiles.length > 0 && enFiles.length > 0) {
    zhKeys = new Set();
    enKeys = new Set();
    for (const { label, fullPath } of zhFiles) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const k of extractKeys(content)) zhKeys.add(k);
      for (const m of content.matchAll(/^\s*"([^"]+)":\s*"([^"]*)"/gm)) {
        if (m[1] !== 'app.title' && /\bBeatrice\b/.test(m[2])) {
          issues.push(`Hardcoded "Beatrice" in src/i18n/${label} key "${m[1]}" — use {appTitle} interpolation instead`);
        }
      }
    }
    for (const { label, fullPath } of enFiles) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const k of extractKeys(content)) enKeys.add(k);
      for (const m of content.matchAll(/^\s*"([^"]+)":\s*"([^"]*)"/gm)) {
        if (m[1] !== 'app.title' && /\bBeatrice\b/.test(m[2])) {
          issues.push(`Hardcoded "Beatrice" in src/i18n/${label} key "${m[1]}" — use {appTitle} interpolation instead`);
        }
      }
    }
  } else if (fs.existsSync(i18nFile)) {
    const text = fs.readFileSync(i18nFile, 'utf8');
    const zhIdx = text.indexOf('"zh-CN": {');
    const enIdx = text.indexOf('"en-US": {');
    if (zhIdx >= 0 && enIdx > zhIdx) {
      zhKeys = extractKeys(text.slice(zhIdx + 10, enIdx));
      enKeys = extractKeys(text.slice(enIdx + 10));
    }
  }
  if (zhKeys && enKeys) {
    if (zhKeys.size === 0 || enKeys.size === 0) {
      issues.push(`i18n dictionaries appear empty (zh=${zhKeys.size}, en=${enKeys.size})`);
    }
    for (const k of zhKeys) {
      if (!enKeys.has(k)) issues.push(`i18n key "${k}" present in zh-CN but missing in en-US`);
    }
    for (const k of enKeys) {
      if (!zhKeys.has(k)) issues.push(`i18n key "${k}" present in en-US but missing in zh-CN`);
    }
    const scanFiles = [...srcFiles, path.join(ROOT, 'App.tsx')].filter(
      (f) => fs.existsSync(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    );
    const missingReported = new Set();
    for (const f of scanFiles) {
      const body = fs.readFileSync(f, 'utf8');
      for (const m of body.matchAll(/\btr(?:Vars)?\(\s*"([^"]+)"/g)) {
        const key = m[1];
        if ((!zhKeys.has(key) || !enKeys.has(key)) && !missingReported.has(key)) {
          missingReported.add(key);
          issues.push(`Missing i18n key "${key}" used in ${path.relative(ROOT, f)}`);
        }
      }
    }
  }

  const uiFiles = [
    path.join(ROOT, 'App.tsx'),
    ...srcFiles.filter(
      (f) =>
        f.endsWith('.tsx') &&
        !f.endsWith('.test.tsx') &&
        (f.includes(`${path.sep}app${path.sep}`) ||
          f.includes(`${path.sep}features${path.sep}`) ||
          f.includes(`${path.sep}components${path.sep}`)),
    ),
  ].filter((f) => fs.existsSync(f));

  for (const f of uiFiles) {
    const raw = fs.readFileSync(f, 'utf8');
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/>[^<{]*\bBeatrice\b[^<]*</.test(stripped) || /\b(?:title|placeholder|label)\s*=\s*["'][^"']*\bBeatrice\b[^"']*["']/.test(stripped)) {
      issues.push(`Hardcoded "Beatrice" UI string in ${path.relative(ROOT, f)} — use tr("app.title") instead`);
    }
  }

  if (zhFiles.length > 0 && enFiles.length > 0) {
    const extractEntries = (files) => {
      const map = new Map();
      for (const { fullPath } of files) {
        const raw = fs.readFileSync(fullPath, 'utf8');
        for (const m of raw.matchAll(/^\s*"([^"]+)":\s*"((?:[^"\\]|\\.)*)"/gm)) {
          map.set(m[1], m[2]);
        }
      }
      return map;
    };
    const zhMap = extractEntries(zhFiles);
    const enMap = extractEntries(enFiles);
    const placeholdersOf = (str) => [...new Set([...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]))].sort().join(',');
    for (const [k, zhVal] of zhMap) {
      const enVal = enMap.get(k);
      if (enVal === undefined) continue;
      if (placeholdersOf(zhVal) !== placeholdersOf(enVal)) {
        issues.push(`i18n placeholder mismatch for "${k}": zh={${placeholdersOf(zhVal)}} vs en={${placeholdersOf(enVal)}}`);
      }
    }
  }

  return issues;
}

const VALID_COMPONENT_STATUSES = new Set(['implemented', 'partial', 'missing', 'excluded', 'deferred']);

function auditUiComponentManifest(manifest, refDir) {
  const components = manifest?.domains?.uiLayoutParity?.components;
  const issues = [];
  if (!Array.isArray(components)) {
    return {
      issues: ['parity-manifest.json missing domains.uiLayoutParity.components array'],
      summary: null,
    };
  }
  const seenIds = new Set();
  const refRendererDir = refDir ? path.join(refDir, 'apps', 'desktop', 'src', 'renderer') : null;
  const totals = { total: 0, inScope: 0, implemented: 0, partial: 0, missing: 0, excluded: 0, deferred: 0 };
  const byMilestone = {};

  for (const item of components) {
    totals.total += 1;
    if (!item.id || typeof item.id !== 'string') {
      issues.push('uiLayoutParity.components entry missing string id');
      continue;
    }
    if (seenIds.has(item.id)) {
      issues.push(`Duplicate uiLayoutParity component id "${item.id}"`);
    }
    seenIds.add(item.id);

    if (!VALID_COMPONENT_STATUSES.has(item.status)) {
      issues.push(`Component "${item.id}" has invalid status "${item.status}"`);
      continue;
    }

    const ms = item.milestone || 'UNASSIGNED';
    if (!byMilestone[ms]) {
      byMilestone[ms] = { total: 0, inScope: 0, implemented: 0, partial: 0, missing: 0, excluded: 0, deferred: 0 };
    }
    byMilestone[ms].total += 1;
    totals[item.status] += 1;
    byMilestone[ms][item.status] += 1;
    if (item.status !== 'excluded' && item.status !== 'deferred') {
      totals.inScope += 1;
      byMilestone[ms].inScope += 1;
    }

    if (refRendererDir && item.upstream) {
      const refFile = path.join(refRendererDir, item.upstream);
      if (!fs.existsSync(refFile)) {
        issues.push(`Component "${item.id}" upstream path not found: ${item.upstream}`);
      }
    }
    if ((item.status === 'implemented' || item.status === 'partial') && item.target) {
      const targetFile = path.join(ROOT, item.target);
      if (!fs.existsSync(targetFile)) {
        issues.push(`Component "${item.id}" target path not found: ${item.target}`);
      }
    }
    if (item.status === 'implemented' && !item.target) {
      issues.push(`Component "${item.id}" marked implemented without a target path`);
    }
  }

  const pct = (num, den) => (den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0);
  const milestones = {};
  for (const ms of Object.keys(byMilestone).sort()) {
    const m = byMilestone[ms];
    milestones[ms] = {
      ...m,
      implementedPct: pct(m.implemented, m.inScope),
      touchedPct: pct(m.implemented + m.partial, m.inScope),
    };
  }

  return {
    issues,
    summary: {
      ...totals,
      implementedPct: pct(totals.implemented, totals.inScope),
      touchedPct: pct(totals.implemented + totals.partial, totals.inScope),
      byMilestone: milestones,
    },
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = loadManifest();
  const allowedUnused = new Set(manifest.allowedUnusedTransportExports || []);
  const srcDir = path.join(ROOT, 'src');
  const targetFiles = walkFiles(srcDir, ['.ts', '.tsx']);
  const refDir = resolveRefDir(args.ref);

  const unusedExports = checkUnusedTransportExports(targetFiles, allowedUnused);
  const awbViolations = checkAwbRedLines();
  const wiringWarnings = checkStoreHydrationWiring();
  const i18nBrandIssues = checkI18nAndBrandGuards(targetFiles);
  const uiComponents = auditUiComponentManifest(manifest, refDir);

  const targetTeamPaths = extractTeamPaths(targetFiles);
  const targetRpcMethods = extractNodeRpcMethods(targetFiles, 'target');
  const sseHandlers = [
    ...new Set([
      ...extractSsePrefixes(path.join(ROOT, 'src', 'state', 'appStore.ts')),
      ...extractSsePrefixes(path.join(ROOT, 'src', 'state', 'app', 'authLifecycle.ts')),
      ...extractSsePrefixes(path.join(ROOT, 'src', 'state', 'teamSseDispatcher.ts')),
    ]),
  ].sort();

  let refStats = null;
  if (refDir) {
    const refTeamFiles = walkFiles(path.join(refDir, 'apps', 'desktop', 'src', 'renderer', 'features', 'team'), ['.ts', '.tsx']);
    const refAwbFiles = walkFiles(path.join(refDir, 'apps', 'desktop', 'src', 'main', 'awb'), ['.ts', '.tsx']);
    const refTeamPaths = extractTeamPaths(refTeamFiles);
    const refRpcMethods = extractNodeRpcMethods(refAwbFiles, 'ref');

    const coveredTeam = [...refTeamPaths].filter((p) => targetTeamPaths.has(p));
    const missingTeam = [...refTeamPaths].filter((p) => !targetTeamPaths.has(p)).sort();
    const coveredRpc = [...refRpcMethods].filter((m) => targetRpcMethods.has(m));
    const missingRpc = [...refRpcMethods].filter((m) => !targetRpcMethods.has(m)).sort();

    refStats = {
      refDir,
      teamRest: {
        refCount: refTeamPaths.size,
        targetCount: targetTeamPaths.size,
        exactMatched: coveredTeam.length,
        missingSample: missingTeam.slice(0, 25),
        missingTotal: missingTeam.length,
      },
      nodeRpc: {
        refCount: refRpcMethods.size,
        targetCount: targetRpcMethods.size,
        exactMatched: coveredRpc.length,
        missing: missingRpc,
      },
    };
  }

  const report = {
    ok:
      awbViolations.length === 0 &&
      wiringWarnings.length === 0 &&
      i18nBrandIssues.length === 0 &&
      uiComponents.issues.length === 0,
    awbViolations,
    wiringWarnings,
    i18nBrandIssues,
    uiComponentManifestIssues: uiComponents.issues,
    uiComponentCoverage: uiComponents.summary,
    unusedTransportExports: unusedExports,
    targetCounts: {
      teamRestRoutes: targetTeamPaths.size,
      nodeRpcMethods: targetRpcMethods.size,
      sseEventTokens: sseHandlers.length,
    },
    refComparison: refStats,
  };

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('=== Beatrice NSH Parity Audit ===');
    console.log(`Target Team REST routes: ${targetTeamPaths.size}`);
    console.log(`Target Node RPC methods: ${targetRpcMethods.size}`);
    console.log(`Target SSE event tokens: ${sseHandlers.length}`);
    console.log(`AWB red-line violations: ${awbViolations.length}`);
    for (const v of awbViolations) console.log(`  [FAIL] ${v}`);
    console.log(`Critical wiring checks: ${wiringWarnings.length === 0 ? 'OK' : `${wiringWarnings.length} issue(s)`}`);
    for (const w of wiringWarnings) console.log(`  [WARN] ${w}`);
    console.log(`i18n & brand guards: ${i18nBrandIssues.length === 0 ? 'OK' : `${i18nBrandIssues.length} issue(s)`}`);
    for (const ib of i18nBrandIssues) console.log(`  [FAIL] ${ib}`);
    console.log(`Unused transport exports: ${unusedExports.length}`);
    for (const u of unusedExports) console.log(`  [UNUSED] ${u.file}: ${u.name}`);
    if (uiComponents.summary) {
      const s = uiComponents.summary;
      console.log(
        `UI Component Parity: ${s.implemented}/${s.inScope} implemented (${s.implementedPct}%), ${s.partial} partial, ${s.missing} missing, ${s.excluded} excluded, ${s.deferred} deferred`,
      );
      for (const [ms, m] of Object.entries(s.byMilestone)) {
        console.log(
          `  ${ms}: ${m.implemented}/${m.inScope} implemented (${m.implementedPct}%), ${m.partial} partial, ${m.missing} missing` +
            (m.excluded ? `, ${m.excluded} excluded` : '') +
            (m.deferred ? `, ${m.deferred} deferred` : ''),
        );
      }
    }
    if (uiComponents.issues.length > 0) {
      console.log(`UI Component manifest issues: ${uiComponents.issues.length}`);
      for (const ci of uiComponents.issues) console.log(`  [FAIL] ${ci}`);
    }
    if (refStats) {
      console.log(`--- Reference Comparison (${refStats.refDir}) ---`);
      console.log(
        `Team REST exact match: ${refStats.teamRest.exactMatched}/${refStats.teamRest.refCount} (${refStats.teamRest.missingTotal} ref routes unimplemented/differently parameterized)`,
      );
      console.log(
        `Node RPC exact match:  ${refStats.nodeRpc.exactMatched}/${refStats.nodeRpc.refCount} (missing: ${refStats.nodeRpc.missing.join(', ') || 'none'})`,
      );
    } else {
      console.log('Reference repo not found locally; skipped dual-repo diff.');
    }
  }

  if (
    awbViolations.length > 0 ||
    (args.strictGuards &&
      (wiringWarnings.length > 0 ||
        unusedExports.length > 0 ||
        i18nBrandIssues.length > 0 ||
        uiComponents.issues.length > 0))
  ) {
    process.exit(1);
  }
}

main();
