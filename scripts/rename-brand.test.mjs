import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applyBrandRename } from './rename-brand.mjs';

function makeTempBrandFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beatrice-brand-test-'));
  fs.mkdirSync(path.join(dir, 'src', 'i18n'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'src', 'i18n', 'zh-CN.ts'),
    [
      'export const ZH_CN_TRANSLATIONS = {',
      '  "app.title": "Beatrice",',
      '  "login.subtitle": "登录到 {appTitle} 云端节点",',
      '  "wire.mcp": "beatrice_image",',
      '};',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'src', 'i18n', 'en-US.ts'),
    [
      'export const EN_US_TRANSLATIONS = {',
      '  "app.title": "Beatrice",',
      '  "login.subtitle": "Sign in to {appTitle}",',
      '};',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'nsh.json'),
    `${JSON.stringify({ name: 'Beatrice', id: 'ai.beatrice.client', version: '0.1.0' }, null, 2)}\n`,
    'utf8',
  );
  return dir;
}

test('applyBrandRename supports dry-run without mutating files', () => {
  const dir = makeTempBrandFixture();
  try {
    const res = applyBrandRename(dir, {
      name: 'NovaDesk',
      id: 'com.acme.novadesk',
      dryRun: true,
    });
    assert.equal(res.dryRun, true);
    assert.equal(res.changes.length, 3);
    assert.match(fs.readFileSync(path.join(dir, 'src', 'i18n', 'zh-CN.ts'), 'utf8'), /"app\.title": "Beatrice"/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'nsh.json'), 'utf8')).name, 'Beatrice');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('applyBrandRename updates app.title and nsh.json while preserving {appTitle} and wire IDs', () => {
  const dir = makeTempBrandFixture();
  try {
    const res = applyBrandRename(dir, {
      name: 'NovaDesk',
      id: 'com.acme.novadesk',
      dryRun: false,
    });
    assert.equal(res.changes.length, 3);

    const zh = fs.readFileSync(path.join(dir, 'src', 'i18n', 'zh-CN.ts'), 'utf8');
    const en = fs.readFileSync(path.join(dir, 'src', 'i18n', 'en-US.ts'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'nsh.json'), 'utf8'));

    assert.match(zh, /"app\.title": "NovaDesk"/);
    assert.match(zh, /\{appTitle\}/);
    assert.match(zh, /"wire\.mcp": "beatrice_image"/);
    assert.match(en, /"app\.title": "NovaDesk"/);
    assert.equal(manifest.name, 'NovaDesk');
    assert.equal(manifest.id, 'com.acme.novadesk');
    assert.equal(manifest.version, '0.1.0');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('applyBrandRename rejects empty name, unsafe characters, and invalid bundle id', () => {
  const dir = makeTempBrandFixture();
  try {
    assert.throws(() => applyBrandRename(dir, { name: '' }), /Missing required/);
    assert.throws(() => applyBrandRename(dir, { name: 'Bad"Quote' }), /must not contain/);
    assert.throws(() => applyBrandRename(dir, { name: 'ValidName', id: 'INVALID ID!' }), /Invalid reverse-DNS/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
