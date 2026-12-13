import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { decodePng, diffImages, encodePng, runVisualDiff } from './visual-diff.mjs';

function solidRgba(width, height, [r, g, b, a]) {
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = a;
  }
  return out;
}

test('encodePng / decodePng roundtrips RGBA pixels identically', () => {
  const width = 4;
  const height = 3;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i * 37) & 0xff;
  const png = encodePng(width, height, pixels);
  const decoded = decodePng(png);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.deepEqual(decoded.rgba, pixels);
});

test('diffImages detects zero diff, localized diff pixels, and size mismatch', () => {
  const a = { width: 4, height: 4, rgba: solidRgba(4, 4, [20, 30, 40, 255]) };
  const b = { width: 4, height: 4, rgba: solidRgba(4, 4, [20, 30, 40, 255]) };
  const same = diffImages(a, b, { threshold: 8 });
  assert.equal(same.diffPixels, 0);
  assert.equal(same.diffPercent, 0);
  assert.equal(same.sizeMismatch, false);

  // Modify 2 pixels above threshold
  b.rgba[0] = 250;
  b.rgba[4] = 200;
  const changed = diffImages(a, b, { threshold: 16 });
  assert.equal(changed.diffPixels, 2);
  assert.equal(changed.diffPercent, 12.5);
  assert.equal(changed.sizeMismatch, false);

  // Different dimensions
  const bigger = { width: 6, height: 4, rgba: solidRgba(6, 4, [20, 30, 40, 255]) };
  const resized = diffImages(a, bigger, { threshold: 16 });
  assert.equal(resized.sizeMismatch, true);
  assert.equal(resized.width, 6);
  assert.equal(resized.diffPixels, 8);
});

test('runVisualDiff writes diff heatmaps, report.json, and index.html gallery', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'beatrice-vdiff-'));
  try {
    const upDir = path.join(tmp, 'upstream');
    const nshDir = path.join(tmp, 'nsh');
    const outDir = path.join(tmp, 'diff');
    fs.mkdirSync(upDir, { recursive: true });
    fs.mkdirSync(nshDir, { recursive: true });

    const px1 = solidRgba(8, 6, [15, 23, 42, 255]);
    const px2 = solidRgba(8, 6, [15, 23, 42, 255]);
    px2[0] = 255; // 1 changed pixel

    fs.writeFileSync(path.join(upDir, 'solo-dark.png'), encodePng(8, 6, px1));
    fs.writeFileSync(path.join(nshDir, 'solo-dark.png'), encodePng(8, 6, px1));
    fs.writeFileSync(path.join(upDir, 'solo-light.png'), encodePng(8, 6, px1));
    fs.writeFileSync(path.join(nshDir, 'solo-light.png'), encodePng(8, 6, px2));
    fs.writeFileSync(path.join(nshDir, 'only-nsh.png'), encodePng(8, 6, px1));

    const report = runVisualDiff({ upstreamDir: upDir, nshDir, outDir, threshold: 16 });
    assert.equal(report.comparedCount, 2);
    assert.equal(report.matchedCount, 1);
    assert.equal(report.diffCount, 1);
    assert.equal(report.unpairedCount, 1);
    assert.equal(fs.existsSync(path.join(outDir, 'solo-dark.diff.png')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'solo-light.diff.png')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'report.json')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'index.html')), true);
    const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.ok(html.includes('solo-light.diff.png'));
    assert.ok(html.includes('Missing upstream baseline'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('diffImages excludes empty corners on cross-axis size mismatch (4x6 vs 6x4)', () => {
  const tall = { width: 4, height: 6, rgba: solidRgba(4, 6, [10, 20, 30, 255]) };
  const wide = { width: 6, height: 4, rgba: solidRgba(6, 4, [10, 20, 30, 255]) };
  const res = diffImages(tall, wide, { threshold: 8 });
  assert.equal(res.sizeMismatch, true);
  assert.equal(res.width, 6);
  assert.equal(res.height, 6);
  // Union area = 4*6 + 6*4 - 4*4 = 32; overlap (4*4 = 16) matches; symmetric diff = 16; empty corner (2*2 = 4) excluded
  assert.equal(res.totalPixels, 32);
  assert.equal(res.diffPixels, 16);
  assert.equal(res.diffPercent, 50);
});

test('decodePng handles PNG scanline filters 1-4 and colorTypes 0, 2, 3, 4', async () => {
  const zlib = await import('node:zlib');
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c ^= buf[i];
      for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }
  function buildPng(width, height, colorType, filteredRows, extraChunks = []) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    const idat = zlib.deflateSync(Buffer.concat(filteredRows));
    return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), ...extraChunks, chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  }

  // Test filters 0, 1 (Sub), 2 (Up), 3 (Avg), 4 (Paeth) on a 2x5 RGB (colorType 2) image
  // Expected decoded RGB rows:
  // row0 (filter 0): [10,20,30, 40,50,60]
  // row1 (filter 1 Sub): raw [10,20,30, 50,70,90] -> encoded [10,20,30, 40,50,60]
  // row2 (filter 2 Up):  raw [15,25,35, 60,80,100] -> encoded [5,5,5, 10,10,10]
  // row3 (filter 3 Avg): raw [20,30,40, 70,90,110] -> x=0 avg(0,up)=floor(up/2) -> diff = raw - floor(up/2)
  // row4 (filter 4 Paeth): raw [20,30,40, 70,90,110] -> same as row3, paeth(a,b,c) yields 0 diff on x=0 and exact match
  const r0 = [10, 20, 30, 40, 50, 60];
  const r1 = [10, 20, 30, 50, 70, 90];
  const r2 = [15, 25, 35, 60, 80, 100];
  const r3 = [20, 30, 40, 70, 90, 110];
  const r4 = [25, 35, 45, 75, 95, 115];
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const f0 = Buffer.from([0, ...r0]);
  const f1 = Buffer.from([1, r1[0], r1[1], r1[2], (r1[3] - r1[0]) & 0xff, (r1[4] - r1[1]) & 0xff, (r1[5] - r1[2]) & 0xff]);
  const f2 = Buffer.from([2, ...r2.map((v, i) => (v - r1[i]) & 0xff)]);
  const f3 = Buffer.from([
    3,
    ...r3.map((v, i) => {
      const left = i >= 3 ? r3[i - 3] : 0;
      const up = r2[i];
      return (v - ((left + up) >> 1)) & 0xff;
    }),
  ]);
  const f4 = Buffer.from([
    4,
    ...r4.map((v, i) => {
      const a = i >= 3 ? r4[i - 3] : 0;
      const b = r3[i];
      const c = i >= 3 ? r3[i - 3] : 0;
      return (v - paeth(a, b, c)) & 0xff;
    }),
  ]);
  const rgbDec = decodePng(buildPng(2, 5, 2, [f0, f1, f2, f3, f4]));
  assert.deepEqual(Array.from(rgbDec.rgba.slice(0, 8)), [10, 20, 30, 255, 40, 50, 60, 255]);
  assert.deepEqual(Array.from(rgbDec.rgba.slice(32, 40)), [25, 35, 45, 255, 75, 95, 115, 255]);

  // colorType 0 (grayscale)
  const grayDec = decodePng(buildPng(2, 1, 0, [Buffer.from([0, 128, 255])]));
  assert.deepEqual(Array.from(grayDec.rgba), [128, 128, 128, 255, 255, 255, 255, 255]);

  // colorType 4 (grayscale + alpha)
  const gaDec = decodePng(buildPng(2, 1, 4, [Buffer.from([0, 64, 120, 200, 255])]));
  assert.deepEqual(Array.from(gaDec.rgba), [64, 64, 64, 120, 200, 200, 200, 255]);

  // colorType 3 (indexed palette with tRNS)
  const plte = chunk('PLTE', Buffer.from([255, 0, 0, 0, 255, 0]));
  const trns = chunk('tRNS', Buffer.from([128]));
  const palDec = decodePng(buildPng(2, 1, 3, [Buffer.from([0, 0, 1])], [plte, trns]));
  assert.deepEqual(Array.from(palDec.rgba), [255, 0, 0, 128, 0, 255, 0, 255]);
});

