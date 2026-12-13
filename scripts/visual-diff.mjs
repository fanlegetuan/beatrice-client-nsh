#!/usr/bin/env node
/**
 * Visual parity diff & heatmap generator for Beatrice NSH vs upstream Electron screenshots.
 *
 * Zero-dependency Node.js implementation (uses built-in node:zlib for PNG decode/encode).
 *
 * Usage:
 *   node scripts/visual-diff.mjs \
 *     --upstream docs/visual-baseline/upstream \
 *     --nsh docs/visual-baseline/nsh \
 *     --out docs/visual-baseline/diff \
 *     [--threshold 16] [--fail-above 100]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes an 8-bit non-interlaced PNG (Grayscale, RGB, Indexed, Grayscale+Alpha, RGBA)
 * into raw RGBA Uint8Array pixels.
 */
export function decodePng(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) throw new Error(`Truncated PNG chunk: ${type}`);
    const data = buf.subarray(dataStart, dataEnd);
    offset = dataEnd + 4;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (width <= 0 || height <= 0) throw new Error('PNG missing valid IHDR dimensions');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth} (only 8-bit supported)`);
  if (interlace !== 0) throw new Error('Interlaced PNGs are not supported');

  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = channelsByType[colorType];
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const expected = height * (stride + 1);
  if (raw.length < expected) {
    throw new Error(`Inflated PNG data too short (${raw.length} < ${expected})`);
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const xVal = raw[rowIn + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[rowOut - stride + x - bpp] : 0;
      let v;
      if (filter === 0) v = xVal;
      else if (filter === 1) v = (xVal + a) & 0xff;
      else if (filter === 2) v = (xVal + b) & 0xff;
      else if (filter === 3) v = (xVal + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (xVal + paethPredictor(a, b, c)) & 0xff;
      else throw new Error(`Unknown PNG scanline filter ${filter}`);
      recon[rowOut + x] = v;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    if (colorType === 6) {
      rgba[o] = recon[o];
      rgba[o + 1] = recon[o + 1];
      rgba[o + 2] = recon[o + 2];
      rgba[o + 3] = recon[o + 3];
    } else if (colorType === 2) {
      const s = i * 3;
      rgba[o] = recon[s];
      rgba[o + 1] = recon[s + 1];
      rgba[o + 2] = recon[s + 2];
      rgba[o + 3] = 255;
    } else if (colorType === 0) {
      const g = recon[i];
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = 255;
    } else if (colorType === 4) {
      const s = i * 2;
      const g = recon[s];
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = recon[s + 1];
    } else if (colorType === 3) {
      if (!palette) throw new Error('Indexed PNG missing PLTE chunk');
      const idx = recon[i];
      rgba[o] = palette[idx * 3] ?? 0;
      rgba[o + 1] = palette[idx * 3 + 1] ?? 0;
      rgba[o + 2] = palette[idx * 3 + 2] ?? 0;
      rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }

  return { width, height, rgba };
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/** Encodes raw RGBA pixels into an 8-bit RGBA PNG Buffer. */
export function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) {
    throw new Error(`RGBA buffer length ${rgba.length} does not match ${width}x${height}x4`);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // non-interlaced

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const outRow = y * (stride + 1);
    raw[outRow] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), outRow + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Compares two decoded RGBA images and generates a heatmap RGBA image.
 * Matching pixels are dimmed grayscale; differing pixels glow red/magenta proportional to delta;
 * out-of-bounds pixels (when dimensions differ) are highlighted amber.
 */
export function diffImages(imgA, imgB, { threshold = 16 } = {}) {
  const width = Math.max(imgA.width, imgB.width);
  const height = Math.max(imgA.height, imgB.height);
  const sizeMismatch = imgA.width !== imgB.width || imgA.height !== imgB.height;
  const heatmapRgba = new Uint8Array(width * height * 4);
  let totalPixels = 0;
  let diffPixels = 0;
  let maxDelta = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const outIdx = (y * width + x) * 4;
      const inA = x < imgA.width && y < imgA.height;
      const inB = x < imgB.width && y < imgB.height;
      if (!inA && !inB) {
        heatmapRgba[outIdx] = 15;
        heatmapRgba[outIdx + 1] = 17;
        heatmapRgba[outIdx + 2] = 26;
        heatmapRgba[outIdx + 3] = 255;
        continue;
      }
      totalPixels += 1;
      if (!inA || !inB) {
        diffPixels += 1;
        maxDelta = 255;
        heatmapRgba[outIdx] = 245;
        heatmapRgba[outIdx + 1] = 158;
        heatmapRgba[outIdx + 2] = 11;
        heatmapRgba[outIdx + 3] = 255;
        continue;
      }
      const idxA = (y * imgA.width + x) * 4;
      const idxB = (y * imgB.width + x) * 4;
      const dr = Math.abs(imgA.rgba[idxA] - imgB.rgba[idxB]);
      const dg = Math.abs(imgA.rgba[idxA + 1] - imgB.rgba[idxB + 1]);
      const db = Math.abs(imgA.rgba[idxA + 2] - imgB.rgba[idxB + 2]);
      const da = Math.abs(imgA.rgba[idxA + 3] - imgB.rgba[idxB + 3]);
      const delta = Math.max(dr, dg, db, da);
      if (delta > maxDelta) maxDelta = delta;

      if (delta > threshold) {
        diffPixels += 1;
        const intensity = Math.min(1, delta / 128);
        heatmapRgba[outIdx] = Math.round(220 + 35 * intensity);
        heatmapRgba[outIdx + 1] = Math.round(38 * (1 - intensity * 0.7));
        heatmapRgba[outIdx + 2] = Math.round(90 + 90 * intensity);
        heatmapRgba[outIdx + 3] = 255;
      } else {
        const luma = Math.round(
          (0.299 * imgB.rgba[idxB] + 0.587 * imgB.rgba[idxB + 1] + 0.114 * imgB.rgba[idxB + 2]) * 0.35 + 18,
        );
        heatmapRgba[outIdx] = luma;
        heatmapRgba[outIdx + 1] = luma;
        heatmapRgba[outIdx + 2] = luma;
        heatmapRgba[outIdx + 3] = 255;
      }
    }
  }

  const diffPercent = totalPixels > 0 ? Number(((diffPixels / totalPixels) * 100).toFixed(4)) : 0;
  return { width, height, sizeMismatch, totalPixels, diffPixels, diffPercent, maxDelta, heatmapRgba };
}

function listPngs(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.png'))
    .sort();
}

function escapeHtml(raw) {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtmlGallery(report, { upstreamDir, nshDir, outDir }) {
  const rel = (from, to) => path.relative(from, to).split(path.sep).join('/');
  const rows = report.items
    .map((item) => {
      const badgeColor =
        item.status === 'matched'
          ? '#16a34a'
          : item.status === 'diff'
            ? '#dc2626'
            : '#d97706';
      const upImg = item.hasUpstream
        ? `<img src="${escapeHtml(rel(outDir, path.join(upstreamDir, item.file)))}" alt="upstream" />`
        : `<div class="placeholder">Missing upstream baseline</div>`;
      const nshImg = item.hasNsh
        ? `<img src="${escapeHtml(rel(outDir, path.join(nshDir, item.file)))}" alt="nsh" />`
        : `<div class="placeholder">Missing NSH capture</div>`;
      const diffImg = item.diffFile
        ? `<img src="${escapeHtml(item.diffFile)}" alt="diff heatmap" />`
        : `<div class="placeholder">N/A</div>`;
      const meta =
        item.status === 'matched' || item.status === 'diff'
          ? `${item.diffPercent}% (${item.diffPixels}/${item.totalPixels} px${item.sizeMismatch ? ', SIZE MISMATCH' : ''})`
          : item.status;
      return `<section class="card">
        <header>
          <strong>${escapeHtml(item.file)}</strong>
          <span class="badge" style="background:${badgeColor}">${escapeHtml(meta)}</span>
        </header>
        <div class="grid">
          <figure><figcaption>Upstream (Electron)</figcaption>${upImg}</figure>
          <figure><figcaption>Target (NSH)</figcaption>${nshImg}</figure>
          <figure><figcaption>Diff Heatmap</figcaption>${diffImg}</figure>
        </div>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Beatrice NSH Visual Parity Report</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #111317; color: #e5e7eb; margin: 0; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    .summary { color: #9ca3af; font-size: 13px; margin-bottom: 20px; }
    .card { border: 1px solid #262a33; border-radius: 10px; background: #181b21; padding: 14px; margin-bottom: 18px; }
    .card header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .badge { color: #fff; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    figure { margin: 0; }
    figcaption { font-size: 12px; color: #9ca3af; margin-bottom: 6px; }
    img { width: 100%; height: auto; border-radius: 6px; border: 1px solid #2a2f3a; background: #0d0f13; }
    .placeholder { height: 180px; display: flex; align-items: center; justify-content: center; border: 1px dashed #374151; border-radius: 6px; color: #9ca3af; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Beatrice NSH Visual Parity Report</h1>
  <div class="summary">Generated: ${escapeHtml(report.generatedAt)} · Threshold: ${report.threshold} · Compared: ${report.comparedCount} · Matched: ${report.matchedCount} · Diff: ${report.diffCount} · Unpaired: ${report.unpairedCount}</div>
  ${rows}
</body>
</html>`;
}

export function runVisualDiff({ upstreamDir, nshDir, outDir, threshold = 16 }) {
  fs.mkdirSync(outDir, { recursive: true });
  const upFiles = new Set(listPngs(upstreamDir));
  const nshFiles = new Set(listPngs(nshDir));
  const allFiles = [...new Set([...upFiles, ...nshFiles])].sort();

  const items = [];
  let comparedCount = 0;
  let matchedCount = 0;
  let diffCount = 0;
  let unpairedCount = 0;

  for (const file of allFiles) {
    const hasUpstream = upFiles.has(file);
    const hasNsh = nshFiles.has(file);
    if (!hasUpstream || !hasNsh) {
      unpairedCount += 1;
      items.push({
        file,
        status: hasUpstream ? 'missing-nsh' : 'missing-upstream',
        hasUpstream,
        hasNsh,
      });
      continue;
    }

    comparedCount += 1;
    const imgA = decodePng(fs.readFileSync(path.join(upstreamDir, file)));
    const imgB = decodePng(fs.readFileSync(path.join(nshDir, file)));
    const diff = diffImages(imgA, imgB, { threshold });
    const diffFile = file.replace(/\.png$/i, '.diff.png');
    fs.writeFileSync(path.join(outDir, diffFile), encodePng(diff.width, diff.height, diff.heatmapRgba));
    const status = diff.diffPixels === 0 && !diff.sizeMismatch ? 'matched' : 'diff';
    if (status === 'matched') matchedCount += 1;
    else diffCount += 1;

    items.push({
      file,
      status,
      hasUpstream: true,
      hasNsh: true,
      diffFile,
      width: diff.width,
      height: diff.height,
      sizeMismatch: diff.sizeMismatch,
      totalPixels: diff.totalPixels,
      diffPixels: diff.diffPixels,
      diffPercent: diff.diffPercent,
      maxDelta: diff.maxDelta,
    });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    threshold,
    comparedCount,
    matchedCount,
    diffCount,
    unpairedCount,
    items,
  };

  fs.writeFileSync(path.join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    buildHtmlGallery(report, { upstreamDir, nshDir, outDir }),
  );
  return report;
}

function parseArgs(argv) {
  const args = {
    upstream: path.resolve('docs/visual-baseline/upstream'),
    nsh: path.resolve('docs/visual-baseline/nsh'),
    out: path.resolve('docs/visual-baseline/diff'),
    threshold: 16,
    failAbove: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--upstream' && argv[i + 1]) args.upstream = path.resolve(argv[++i]);
    else if (a === '--nsh' && argv[i + 1]) args.nsh = path.resolve(argv[++i]);
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (a === '--threshold' && argv[i + 1]) args.threshold = Number(argv[++i]);
    else if (a === '--fail-above' && argv[i + 1]) args.failAbove = Number(argv[++i]);
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const report = runVisualDiff({
    upstreamDir: args.upstream,
    nshDir: args.nsh,
    outDir: args.out,
    threshold: args.threshold,
  });
  console.log(
    `Visual diff: compared=${report.comparedCount}, matched=${report.matchedCount}, diff=${report.diffCount}, unpaired=${report.unpairedCount}`,
  );
  for (const item of report.items) {
    if (item.status === 'diff' || item.status === 'matched') {
      console.log(`  [${item.status.toUpperCase()}] ${item.file}: ${item.diffPercent}% (${item.diffPixels} px)`);
    } else {
      console.log(`  [${item.status.toUpperCase()}] ${item.file}`);
    }
  }
  if (
    args.failAbove !== null &&
    report.items.some((item) => typeof item.diffPercent === 'number' && item.diffPercent > args.failAbove)
  ) {
    process.exit(1);
  }
}
