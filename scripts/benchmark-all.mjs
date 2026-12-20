/**
 * Reproducible performance & bundle-size benchmark suite for asciify-engine.
 * Run after `npm run build`: `npm run bench` (or `node scripts/benchmark-all.mjs --json`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { build } from 'esbuild';
import {
  toAsciiGrid,
  toBlockGrid,
  gridToAnsi,
  gridToSvg,
  gridToHtml,
  createAsciiCanvas,
  diffAsciiGrids,
} from '../dist/headless.js';
import { glyphNet, autoTone } from '../dist/glyph-net.js';
import { inferSpatialField, toFoveatedAscii, analyzeContentPixels } from '../dist/kit.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'asciify-bench-all-'));
await build({
  entryPoints: ['src/studio/dither.ts', 'src/studio/model.ts'],
  outdir: tmpDir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  logLevel: 'silent',
});
const { ditherPixels } = await import(pathToFileURL(path.join(tmpDir, 'dither.mjs')).href);
const { normalizeStudioSettings } = await import(pathToFileURL(path.join(tmpDir, 'model.mjs')).href);
fs.rmSync(tmpDir, { recursive: true, force: true });

const asJson = process.argv.includes('--json');

function makePhoto(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const i = (y * w + x) * 4;
      const cx = nx - 0.5, cy = ny - 0.45;
      const d = Math.hypot(cx * 1.4, cy);
      const wave = 0.5 + 0.5 * Math.sin(nx * 24 + Math.cos(ny * 18) * 2.5);
      const rim = Math.exp(-Math.pow((d - 0.28) * 14, 2));
      const body = d < 0.28 ? 0.72 - d * 1.4 : 0.14 + 0.3 * (1 - ny);
      data[i] = Math.max(0, Math.min(255, Math.round((body * 0.9 + rim * 0.8 + wave * 0.18) * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round((body * 0.7 + rim * 0.55 + (1 - wave) * 0.16) * 255)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round((body * 0.55 + rim * 0.35 + ny * 0.3) * 255)));
      data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h, channels: 4 };
}

function bench(name, fn, { warmup = 4, iters = 18, pixels = 0 } = {}) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const medianMs = times[times.length >> 1];
  const p95Ms = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  const fps = 1000 / medianMs;
  const mpPerSec = pixels > 0 ? (pixels / 1e6) / (medianMs / 1000) : null;
  return {
    name,
    medianMs: +medianMs.toFixed(2),
    p95Ms: +p95Ms.toFixed(2),
    fps: +fps.toFixed(1),
    ...(mpPerSec !== null ? { mpPerSec: +mpPerSec.toFixed(1) } : {}),
  };
}

const p1080 = makePhoto(1920, 1080);
const p960 = makePhoto(960, 540);
const p360 = makePhoto(640, 360);
const p160 = makePhoto(160, 100);
const p64 = makePhoto(64, 64);

const grid160 = toAsciiGrid(p1080, { columns: 160, color: true });

const canvas = createAsciiCanvas(160, 60);
canvas.drawRect(0, 0, 160, 60, { border: 'rounded', title: 'ASCIIFY', fg: '#d4ff00' });
canvas.drawEllipse(80, 30, 32, 14, { filled: true, char: '#', fg: '#ff6a3d' });
const gA = canvas.toGrid();
canvas.setCell(40, 20, '@', { fg: '#ffffff' });
const gB = canvas.toGrid();

const ditherWork = new Uint8ClampedArray(p960.data.length);
const runDither = (algorithm, space) => {
  const opt = normalizeStudioSettings({ dither: { algorithm, palette: 'pico8', colorSpace: space } }).dither;
  return () => { ditherWork.set(p960.data); ditherPixels(ditherWork, 960, 540, opt); };
};

const results = [
  bench('toAsciiGrid shape (1080p, 160c)', () => toAsciiGrid(p1080, { columns: 160 }), { pixels: 1920 * 1080 }),
  bench('toAsciiGrid shape+color (1080p, 160c)', () => toAsciiGrid(p1080, { columns: 160, color: true }), { pixels: 1920 * 1080 }),
  bench('toAsciiGrid tone (1080p, 160c)', () => toAsciiGrid(p1080, { columns: 160, mode: 'tone' }), { pixels: 1920 * 1080 }),
  bench('toAsciiGrid shape (640x360, 100c)', () => toAsciiGrid(p360, { columns: 100 }), { pixels: 640 * 360 }),
  bench('toBlockGrid braille mono (1080p, 160c)', () => toBlockGrid(p1080, { columns: 160, mode: 'braille' }), { pixels: 1920 * 1080 }),
  bench('toBlockGrid sextant color (1080p, 160c)', () => toBlockGrid(p1080, { columns: 160, mode: 'sextant', color: true }), { pixels: 1920 * 1080 }),
  bench('toBlockGrid sextant color (640x360, 100c)', () => toBlockGrid(p360, { columns: 100, mode: 'sextant', color: true }), { pixels: 640 * 360 }),
  bench('gridToAnsi (160c color)', () => gridToAnsi(grid160), { iters: 40 }),
  bench('gridToSvg (160c color)', () => gridToSvg(grid160), { iters: 40 }),
  bench('gridToHtml (160c color)', () => gridToHtml(grid160), { iters: 40 }),
  bench('AsciiCanvas 160x60 toGrid()', () => canvas.toGrid(), { iters: 60 }),
  bench('diffAsciiGrids 160x60', () => diffAsciiGrids(gA, gB), { iters: 60 }),
  bench('autoTone (1080p)', () => autoTone(p1080), { pixels: 1920 * 1080 }),
  bench('autoTone (640x360)', () => autoTone(p360), { pixels: 640 * 360 }),
  bench('glyphNet (640x360, 100c)', () => toAsciiGrid(p360, { columns: 100, matcher: glyphNet }), { warmup: 2, iters: 8, pixels: 640 * 360 }),
  bench('inferSpatialField (64x64 SpatialUNetV2)', () => inferSpatialField(p64.data, 64, 64), { iters: 20 }),
  bench('toFoveatedAscii (640x360)', () => toFoveatedAscii(p360.data, 640, 360), { pixels: 640 * 360 }),
  bench('analyzeContentPixels (160x100)', () => analyzeContentPixels(p160.data, 160, 100), { iters: 16 }),
  bench('dither floyd-steinberg rgb (960x540)', runDither('floyd-steinberg', 'rgb'), { pixels: 960 * 540 }),
  bench('dither floyd-steinberg oklab (960x540)', runDither('floyd-steinberg', 'oklab'), { pixels: 960 * 540 }),
  bench('dither jarvis rgb (960x540)', runDither('jarvis', 'rgb'), { pixels: 960 * 540 }),
  bench('dither bayer8 rgb (960x540)', runDither('bayer8', 'rgb'), { pixels: 960 * 540 }),
  bench('dither bayer8 oklab (960x540)', runDither('bayer8', 'oklab'), { pixels: 960 * 540 }),
  bench('dither blue-noise rgb (960x540)', runDither('blue-noise', 'rgb'), { pixels: 960 * 540 }),
];

const entries = [
  'dist/field.js', 'dist/canvas.js', 'dist/react.js', 'dist/headless.js', 'dist/index.js',
  'dist/core.js', 'dist/studio.js', 'dist/mcp.js', 'dist/diagram.js', 'dist/terminal.js',
  'dist/decode.js', 'dist/model.js', 'dist/glyph-net.js',
].filter(f => fs.existsSync(f)).map(file => {
  const buf = fs.readFileSync(file);
  return {
    entry: file,
    rawKB: +(buf.length / 1024).toFixed(1),
    gzipKB: +(zlib.gzipSync(buf).length / 1024).toFixed(1),
  };
});

const payload = {
  version: JSON.parse(fs.readFileSync('package.json', 'utf8')).version,
  node: process.version,
  cpu: os.cpus()[0]?.model ?? 'unknown',
  platform: `${process.platform}/${process.arch}`,
  benchmarks: results,
  bundles: entries,
};

if (asJson) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log(`asciify-engine v${payload.version} — ${payload.cpu} (${payload.platform}, Node ${payload.node})\n`);
  console.table(results);
  console.log('\nPublished ESM entry sizes (raw & gzip):\n');
  console.table(entries);
}
