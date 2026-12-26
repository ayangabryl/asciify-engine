// Writes the parity fixtures under tests/fixtures/ from the JavaScript engine itself (bundled from engine/src with esbuild):
// pictures through toAsciiGrid and toBlockGrid with a matrix of options, the four writers, and the diagram tools.
// Run: node tools/make_fixtures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { ENGINE, load } from './bundle.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', 'tests', 'fixtures');
const H = await load('headless');
const D = await load('diagram');
const { decodeImage } = await load('decode');
const ST_DITHER = await load('studio/dither');
const ST_MODEL = await load('studio/model');

const b64 = bytes => (bytes ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64') : bytes);
const packed = bytes => Buffer.from(deflateSync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), { level: 9 })).toString('base64');
const write = (name, value) => { writeFileSync(join(OUT, name), JSON.stringify(value)); console.log(name, (JSON.stringify(value).length / 1024).toFixed(0), 'KB'); };
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp255 = v => Math.max(0, Math.min(255, Math.round(v)));

// ---- pictures ----
/** paint(x, y) gives [r, g, b, a] (0–255, a optional) or a grey value. */
function picture(width, height, channels, paint) {
  const data = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let v = paint(x, y);
    if (typeof v === 'number') v = [v, v, v, 255];
    const i = (y * width + x) * channels;
    if (channels === 1) data[i] = clamp255(0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]);
    else { data[i] = clamp255(v[0]); data[i + 1] = clamp255(v[1]); data[i + 2] = clamp255(v[2]); if (channels === 4) data[i + 3] = clamp255(v[3] ?? 255); }
  }
  return { data, width, height, channels };
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const hue = h => [0, 2, 4].map(k => 255 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (h + k / 6))));
const noise = (seed, w, h, channels) => { const r = rng(seed); return picture(w, h, channels, () => [r() * 255, r() * 255, r() * 255, 255]); };
const strokes = (x, y) => {
  // Letter-like strokes: bars, a ring, a diagonal, a dot.
  const bar = x % 60 >= 8 && x % 60 <= 12 && y >= 10 && y <= 70;
  const cross = Math.abs(y - 40) <= 2 && x % 60 >= 20 && x % 60 <= 50;
  const ring = Math.abs(Math.hypot((x % 60) - 35, y - 40) - 18) <= 2.2;
  const diag = Math.abs((x % 120) - 2 * (y - 5)) <= 3 && x >= 120;
  return bar || cross || ring || diag ? 240 : 15;
};
const pic = {
  gradient: picture(160, 90, 4, x => (x / 159) * 255),
  vgradient: picture(90, 160, 4, (x, y) => [(y / 159) * 255, (x / 89) * 255, 128]),
  disc: picture(120, 120, 4, (x, y) => 255 * (1 - smooth(40, 48, Math.hypot(x - 60, y - 60)))),
  lines: picture(200, 116, 4, (x, y) => (Math.abs(x - y * (20 / 38.67)) < 2.5 || (x >= 140 && x <= 143) || (y >= 90 && y <= 92) ? 255 : 0)),
  strokes: picture(240, 80, 4, strokes),
  noise: noise(7, 97, 61, 4),
  noise2: noise(8, 97, 61, 4),
  transparent: picture(128, 96, 4, (x, y) => { const d = Math.hypot(x - 64, y - 48); return [...hue(x / 128), 255 * (1 - smooth(30, 44, d)) * (y < 80 ? 1 : 0.4)]; }),
  rgb: picture(150, 100, 3, (x, y) => hue((x + y) / 250)),
  grey: picture(130, 70, 1, (x, y) => 128 + 120 * Math.sin(x / 9) * Math.cos(y / 7)),
  checker: picture(64, 64, 4, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? 230 : 25),
  wheel: picture(200, 150, 4, (x, y) => { const a = Math.atan2(y - 75, x - 100) / (2 * Math.PI); const d = Math.hypot(x - 100, y - 75) / 90; return hue(a).map(v => v * Math.min(1, d) + 255 * (1 - Math.min(1, d)) * 0.5); }),
  tiny: picture(3, 2, 4, (x, y) => [x * 120, y * 200, 90, 255 - x * 60]),
  dot: picture(1, 1, 4, () => [200, 100, 50, 255]),
  small: picture(20, 12, 4, (x, y) => (x * 13 + y * 7) % 255),
  small3: picture(17, 9, 3, (x, y) => hue((x * y) / 50)),
  cells80: picture(80, 40, 4, (x, y) => 128 + 127 * Math.sin(x / 5 + y / 3)),
  cells160: picture(160, 80, 4, (x, y) => [128 + 127 * Math.sin(x / 7), 128 + 127 * Math.cos(y / 5), 90, 255]),
  cells320: picture(320, 160, 1, (x, y) => (x ^ y) & 255),
  thin: picture(400, 3, 4, x => (x / 399) * 255),
  tall: picture(5, 300, 4, (x, y) => (y / 299) * 255),
  shift: picture(97, 61, 4, (x, y) => 128 + 100 * Math.sin((x + 3) / 6) * Math.cos(y / 8)),
  shift2: picture(97, 61, 4, (x, y) => 128 + 100 * Math.sin((x + 4) / 6) * Math.cos(y / 8)),
};
const photo = decodeImage(new Uint8Array(readFileSync(join(ENGINE, 'tests', 'fixtures', 'motion-still.jpg')))).frames[0];
pic.photo = { data: photo.data, width: photo.width, height: photo.height, channels: 4 };
// Measured glyphs, made up: any coverage and ink a font could give.
const glyphRng = rng(42);
const glyphs = { coverage: Array.from({ length: 95 * 15 }, (_, i) => (i < 15 ? 0 : Math.round(glyphRng() ** 2 * 255))), ink: Array.from({ length: 95 }, (_, i) => (i ? 0.01 + glyphRng() * 0.25 : 0)) };

// ---- grids ----
const grids = [];
const gridOf = g => ({ columns: g.columns, rows: g.rows, lines: g.lines, colors: b64(g.colors), backgrounds: b64(g.backgrounds ?? null), alpha: b64(g.alpha ?? null), background: g.background, cellAspect: g.cellAspect ?? null });
function run(name, picture, fn, options) {
  const p = pic[picture];
  const result = (fn === 'block' ? H.toBlockGrid : H.toAsciiGrid)(p, options);
  const stored = { ...options };
  if (options.previous) stored.previous = { columns: options.previous.columns, rows: options.previous.rows, lines: options.previous.lines };
  grids.push({ name, picture, fn, options: stored, expected: gridOf(result) });
  return result;
}
const ASCII_OPTIONS = cols => [
  {}, { mode: 'tone' }, { dither: false }, { dither: 'ordered' }, { dither: true }, { levels: 'none' }, { contrast: 1.6, brightness: -0.1, gamma: 1.4 },
  { contrast: 0.5, brightness: 0.2, gamma: 0.6, mode: 'tone' }, { background: 'light' }, { color: true }, { color: true, mode: 'tone', background: 'light' },
  { charset: H.ASCII_SYMBOLS }, { mode: 'tone', charset: ' .:-=+*#%@' }, { mode: 'tone', charset: ' ░▒▓█' }, { mode: 'tone', charset: '@%#*+=-:. ', dither: 'ordered' },
  { mode: 'tone', charset: ' .oO@日本' }, { charset: '/\\|_-' }, { charset: 'abc' }, { charset: 'x' }, { sharpness: 3 }, { sharpness: 1 }, { sharpness: 2.2, dither: false },
  { cellAspect: 1 }, { rows: 7 }, { glyphs }, { glyphs, mode: 'tone', dither: 'ordered' }, { mode: 'tone', dither: false, levels: 'none', background: 'light' },
  { mode: 'tone', charset: ' 🌑🌒🌓' }, { mode: 'tone', charset: '' }, { charset: '' }, { columns: cols + 3, dither: 'ordered', color: true },
  { charset: 'dots' }, { charset: 'kanji' }, { charset: 'box', mode: 'tone' }, { charset: 'photo', mode: 'tone' },
  { dither: 'atkinson' }, { dither: 'blue-noise', color: true }, { dither: 'riemersma', mode: 'tone' },
].map(o => ({ columns: cols, ...o }));
const ASCII_PICTURES = { gradient: 40, vgradient: 23, disc: 30, lines: 33, strokes: 48, noise: 31, transparent: 37, rgb: 29, grey: 41, checker: 16, wheel: 50, tiny: 5, dot: 3, small: 40, small3: 9, thin: 60, tall: 4 };
for (const [name, cols] of Object.entries(ASCII_PICTURES)) ASCII_OPTIONS(cols).forEach((o, i) => run(`${name}/${i}`, name, 'ascii', o));
// A pixel a cell, and small whole blocks a cell (kx = ky = 2 and 4): the engine's cell-level path.
for (const [name, cols, rows] of [['cells80', 80, 40], ['cells160', 80, 40], ['cells320', 80, 40], ['cells160', 40, 20], ['cells80', 40, 20]]) {
  for (const o of [{}, { mode: 'tone' }, { mode: 'tone', color: true }, { mode: 'tone', dither: 'ordered', background: 'light' }, { color: true, dither: false }]) run(`${name}/${cols}x${rows}/${JSON.stringify(o)}`, name, 'ascii', { columns: cols, rows, ...o });
}
// `previous`: a frame following the one before it.
for (const o of [{}, { mode: 'tone' }, { dither: 'ordered' }, { mode: 'tone', dither: 'ordered' }, { dither: false }, { mode: 'tone', dither: false },
  { mode: 'tone', charset: ' 🌑🌒🌓🌔🌕', dither: false }, { mode: 'tone', charset: ' 🌑🌒🌓🌔🌕' }]) {
  const first = H.toAsciiGrid(pic.shift, { columns: 31, ...o });
  run(`previous/${JSON.stringify(o)}`, 'shift2', 'ascii', { columns: 31, ...o, previous: first });
  run(`previous-other-size/${JSON.stringify(o)}`, 'shift2', 'ascii', { columns: 30, ...o, previous: first });
}
const PHOTO_OPTIONS = [
  { columns: 100 }, { columns: 100, mode: 'tone' }, { columns: 72, color: true }, { columns: 64, dither: 'ordered' }, { columns: 64, dither: false, background: 'light' },
  { columns: 80, charset: H.ASCII_SYMBOLS, contrast: 1.3 }, { columns: 80, mode: 'tone', charset: ' ░▒▓█', color: true }, { columns: 48, glyphs }, { columns: 160, rows: 45 },
  { columns: 120, mode: 'tone', dither: 'ordered', gamma: 1.3 }, { columns: 256, rows: 144, mode: 'tone' }, { columns: 384, rows: 216, mode: 'tone' }, { columns: 300 },
];
PHOTO_OPTIONS.forEach((o, i) => run(`photo/${i}`, 'photo', 'ascii', o));
{
  const first = H.toAsciiGrid(pic.photo, { columns: 80 });
  run('photo/previous', 'photo', 'ascii', { columns: 80, previous: first, contrast: 1.05 });
}
// Sub-cells several pixels across: the engine samples every step-th pixel (step 2 and up, odd and even offsets), the path
// large photos take, with colour, transparency and every channel count.
for (const [picture, o] of [['photo', { columns: 40, color: true }], ['photo', { columns: 24, color: true, mode: 'tone' }], ['photo', { columns: 24, dither: 'ordered' }],
  ['transparent', { columns: 8, color: true }], ['transparent', { columns: 8, color: true, background: 'light' }], ['transparent', { columns: 4, color: true, mode: 'tone' }],
  ['rgb', { columns: 8, color: true }], ['rgb', { columns: 6, color: true, background: 'light', mode: 'tone' }], ['grey', { columns: 8, color: true }], ['grey', { columns: 5 }],
  ['noise', { columns: 6, color: true, dither: false }]]) {
  const p = pic[picture], g = H.toAsciiGrid(p, o), sw = p.width / g.columns / 3, sh = p.height / g.rows / 5;
  const step = Math.max(1, Math.floor(Math.min(sw, sh) / 2));
  if (step < 2) throw new Error(`${picture} ${JSON.stringify(o)} samples every pixel`);
  run(`sampled/${picture}/step${step}/${JSON.stringify(o)}`, picture, 'ascii', o);
}
// Block modes.
const BLOCK_OPTIONS = [{}, { color: true }, { background: 'light' }, { color: true, background: 'light' }, { dither: 'ordered' }, { dither: false }, { dither: false, threshold: 0.3 },
  { levels: 'none' }, { dither: true }, { cellAspect: 1, rows: undefined }, { rows: 5 },
  { dither: 'atkinson' }, { dither: 'blue-noise', color: true }, { dither: 'ordered', color: true }];
for (const mode of ['braille', 'half', 'quad', 'sextant', 'octant']) {
  for (const [name, cols] of Object.entries({ transparent: 24, rgb: 20, grey: 30, tiny: 8, dot: 2, noise: 25, strokes: 40, small: 33 })) {
    BLOCK_OPTIONS.forEach((o, i) => run(`block/${mode}/${name}/${i}`, name, 'block', { mode, columns: cols, ...o }));
  }
  for (const o of [{ columns: 80 }, { columns: 60, color: true }, { columns: 100, dither: 'ordered', background: 'light' }]) run(`block/${mode}/photo/${JSON.stringify(o)}`, 'photo', 'block', { mode, ...o });
}
run('block/default', 'disc', 'block', {});
write('grids.json', { pictures: Object.fromEntries(Object.entries(pic).map(([k, p]) => [k, { width: p.width, height: p.height, channels: p.channels, data: packed(p.data) }])), cases: grids });

// ---- writers ----
const writerGrids = {
  color: H.toAsciiGrid(pic.wheel, { columns: 24, color: true }),
  plain: H.toAsciiGrid(pic.strokes, { columns: 30 }),
  light: H.toAsciiGrid(pic.disc, { columns: 14, background: 'light' }),
  shades: H.toAsciiGrid(pic.gradient, { columns: 20, mode: 'tone', charset: ' ░▒▓█', color: true }),
  shadesPlain: H.toAsciiGrid(pic.gradient, { columns: 20, mode: 'tone', charset: ' ░▒▓█' }),
  half: H.toBlockGrid(pic.transparent, { columns: 16, mode: 'half', color: true }),
  quad: H.toBlockGrid(pic.transparent, { columns: 16, mode: 'quad', color: true, background: 'light' }),
  sextant: H.toBlockGrid(pic.transparent, { columns: 16, mode: 'sextant', color: true }),
  sextantPlain: H.toBlockGrid(pic.disc, { columns: 12, mode: 'sextant' }),
  octant: H.toBlockGrid(pic.transparent, { columns: 16, mode: 'octant', color: true }),
  octantPlain: H.toBlockGrid(pic.disc, { columns: 12, mode: 'octant' }),
  braille: H.toBlockGrid(pic.wheel, { columns: 16, mode: 'braille', color: true }),
  rgbHalf: H.toBlockGrid(pic.rgb, { columns: 12, mode: 'half', color: true }),
  boxDrawing: { columns: 5, rows: 3, lines: ['╭─┬─╮', '│a│b│', '╰─┴─╯'], colors: null, background: 'dark', cellAspect: 2 },
  markup: { columns: 6, rows: 2, lines: ['<a&b> ', `"q' ▀█`], colors: null, background: 'dark', cellAspect: 2 },
  noAspect: { columns: 3, rows: 1, lines: ['a█b'], colors: Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255]), background: 'dark' },
};
const svgOptions = [{}, { title: 'A <cat> & "dog"', dark: { ink: '#fff', background: '#000' }, background: '#123', fontSize: 10.5, lineHeight: 1.2, fontFamily: 'Iosevka, "Fira Code"', ink: '#abc' },
  { blocks: 'text' }, { color: false }, { dark: {} }, { dark: { ink: '#ddd' } }, { fontSize: 7, lineHeight: 1.37 }, { background: '' }];
const htmlOptions = [{}, { color: false, background: '#000', fontSize: 14, lineHeight: 1.1 }, { ink: 'red', fontFamily: 'Menlo' }];
const writers = [];
for (const [name, grid] of Object.entries(writerGrids)) {
  writers.push({ grid: name, fn: 'text', options: {}, expected: H.gridToText(grid) });
  for (const o of [{}, { color: '256' }, { color: false }, { color: 'truecolor' }]) writers.push({ grid: name, fn: 'ansi', options: o, expected: H.gridToAnsi(grid, o) });
  for (const o of svgOptions) writers.push({ grid: name, fn: 'svg', options: o, expected: H.gridToSvg(grid, o) });
  for (const o of htmlOptions) writers.push({ grid: name, fn: 'html', options: o, expected: H.gridToHtml(grid, o) });
}
const anim = [writerGrids.color, H.toAsciiGrid(pic.wheel, { columns: 24, color: true, contrast: 1.4 }), H.toAsciiGrid(pic.vgradient, { columns: 24, color: true })];
for (const [grids, o] of [[['color', 'a1', 'a2'], {}], [['color', 'a1', 'a2'], { fps: 7, loop: false }], [['color', 'a1', 'a2'], { delays: [100, 0, 33.3], title: 'Loop' }], [['color'], {}],
  [['half', 'quad', 'sextant'], { fps: 24, dark: { ink: '#eee' }, blocks: 'text' }], [['plain', 'light'], { delays: [5], loop: false }]]) {
  const list = grids.map(g => (g === 'a1' ? anim[1] : g === 'a2' ? anim[2] : writerGrids[g]));
  writers.push({ grids, fn: 'animated', options: o, expected: H.gridsToAnimatedSvg(list, o) });
}
write('writers.json', { grids: Object.fromEntries(Object.entries({ ...writerGrids, a1: anim[1], a2: anim[2] }).map(([k, g]) => [k, gridOf(g)])), cases: writers });

// ---- tables: the curves the converter computes, to pin pow on this platform ----
const f32 = values => b64(Float32Array.from(values));
const f64 = values => b64(Float64Array.from(values));
const powRng = rng(99);
const powInputs = Array.from({ length: 4000 }, () => Math.fround(powRng()));
write('tables.json', {
  toLinear: f32(Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })),
  perceptual: f32(Array.from({ length: 4098 }, (_, i) => { const v = Math.min(1, i / 4096); return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055; })),
  powered: Object.fromEntries([1.6, 2.2, 3, 4, 1.0001].map(p => [p, f32(Array.from({ length: 1026 }, (_, i) => Math.min(1, i / 1024) ** p))])),
  powInputs: f64(powInputs),
  powShape: f64(powInputs.map(t => t ** (1 / 0.85))),
  powSrgb: f64(powInputs.map(t => t ** (1 / 2.4))),
  powGamma: f64(powInputs.map(t => t ** (1 / (1.4 * 0.85)))),
  inkLift: 1.45 ** 0.45,
});

// ---- ditherPixels & toUnicodeShapeGrid parity fixtures ----
const ditherPic = picture(24, 18, 4, (x, y) => [
  (x / 23) * 255,
  (y / 17) * 255,
  ((x * 11 + y * 17) % 256),
  x === 0 && y === 0 ? 0 : 255,
]);
const ditherCases = [];
for (const algorithm of ST_MODEL.DITHER_ALGORITHMS) {
  const configs = [
    { palette: 'pico8', colorSpace: 'oklab', linear: true, serpentine: true, amount: 1, threshold: 0.5 },
    { palette: 'mono', colorSpace: 'rgb', linear: false, serpentine: false, amount: 0.85, threshold: 0.4 },
    { palette: 'original', colorSpace: 'oklab', linear: true, serpentine: true, amount: 1, threshold: 0.5 },
    { palette: 'risograph', colorSpace: 'luminance', linear: false, serpentine: true, amount: 1, threshold: 0.5 },
  ];
  for (const cfg of configs) {
    const buf = new Uint8ClampedArray(ditherPic.data);
    const opts = { algorithm, colors: [], scale: 1, motion: 'none', speed: 1, direction: 45, ...cfg };
    ST_DITHER.ditherPixels(buf, ditherPic.width, ditherPic.height, opts, 0);
    ditherCases.push({ name: `${algorithm}/${cfg.palette}/${cfg.colorSpace}/lin=${cfg.linear}`, options: opts, time: 0, expected: packed(buf) });
  }
}
for (const motion of ['drift', 'shimmer']) {
  for (const algorithm of ['bayer8', 'blue-noise', 'halftone', 'radial']) {
    const buf = new Uint8ClampedArray(ditherPic.data);
    const opts = { algorithm, palette: 'gameboy', colors: [], scale: 1, amount: 0.9, threshold: 0.45, colorSpace: 'oklab', linear: true, serpentine: true, motion, speed: 1.5, direction: 30 };
    ST_DITHER.ditherPixels(buf, ditherPic.width, ditherPic.height, opts, 1.7);
    ditherCases.push({ name: `${algorithm}/${motion}`, options: opts, time: 1.7, expected: packed(buf) });
  }
}
const unicodeShapeCases = [];
for (const preset of H.UNICODE_SHAPE_PRESETS) {
  for (const [picName, o] of [
    ['disc', { preset, columns: 16 }],
    ['wheel', { preset, columns: 16, color: true }],
    ['strokes', { preset, columns: 20, background: 'light', dither: false }],
    ['gradient', { preset, columns: 18, levels: 'none', contrast: 1.3, sharpness: 2.2 }],
  ]) {
    unicodeShapeCases.push({ name: `${preset}/${picName}/${JSON.stringify(o)}`, picture: picName, options: o, expected: gridOf(H.toUnicodeShapeGrid(pic[picName], o)) });
  }
}
write('v5_parity.json', {
  ditherInput: { width: ditherPic.width, height: ditherPic.height, channels: 4, data: packed(ditherPic.data) },
  ditherCases,
  unicodeShapeCases,
});

// ---- diagram ----
const WIDTHS = ['🌡', '🌡️', '🕹', '䷀', '𝌀', '☰', '𖿰', '𚿰', 'abc', '小明', '🚀', '👩‍💻', '🇯🇵', 'é', 'é', '✅ done', 'ｱｲｳ', 'ﾊﾟﾋﾟ', '1️⃣2️⃣#️⃣', '❤️', '❤', '☺️x', '👍🏽', '👨‍👩‍👧‍👦', '🏳️‍🌈', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'á̂̃',
  'Z͑ͫ̓ͪ̂ͫ̽͏̴̙̤̞͉͚̯̞̠͍', '​‌‍', 'tab\there', 'line\nlonger line', '', ' ', '\u0000x\u001b[0m', '한국어', '각', 'क्षि', 'नमस्ते', 'ক্ষ', '🇺🇸🇬🇧🇫', '©', '©️', '™', '↔️',
  '⌚', '⏰', '♈', 'Ⓜ️', '🅰', '🅰️', '🈚', '🀄', '𠀋', '　全角', '¥', '￥', '﻿bom', 'e⃝', '­', 'ٱلْعَرَبِيَّة', '؀١', 'ก็', 'ำ', 'x︎', '☀︎', '🫠🫨', '🪿'];
const POOL = [0x0d, 0x0a, 0x01, 0x7f, 0x200b, 0x2060, 0x300, 0x301, 0x36f, 0x93c, 0x94d, 0x9cd, 0xfe0f, 0xfe0e, 0x1f3fb, 0x1f3ff, 0xe0020, 0xe007f, 0x200c, 0x20e3, 0x200d, 0x200d,
  0x1f1e6, 0x1f1ef, 0x1f1f5, 0x1f1fa, 0x600, 0x110bd, 0xd4e, 0x903, 0x93e, 0xe33, 0x1100, 0x115f, 0x1160, 0x11a2, 0x11a8, 0x11c2, 0xac00, 0xac01, 0xa9, 0x1f600, 0x1f468, 0x1f469,
  0x1f4bb, 0x2764, 0x1f3f3, 0x1f308, 0x915, 0x937, 0x9a4, 0xa95, 0x61, 0x31, 0x20, 0x5c0f, 0xff71, 0xff9e, 0xe9, 0x23, 0x2a, 0x1f9d1, 0x1f91d, 0x26a1, 0x1fae0, 0x11f02, 0x1e5ef, 0x113b8];
const segRng = rng(2024);
const corpus = [];
for (let i = 0; i < 3000; i++) { let s = ''; const n = 1 + Math.floor(segRng() * 10); for (let k = 0; k < n; k++) s += String.fromCodePoint(POOL[Math.floor(segRng() * POOL.length)]); corpus.push(s); }
for (let i = 0; i < 2000; i++) {
  let s = ''; const n = 2 + Math.floor(segRng() * 5);
  for (let k = 0; k < n; k++) { let cp; do cp = segRng() < 0.5 ? Math.floor(segRng() * 0x10000) : Math.floor(segRng() * 0x110000); while (cp >= 0xd800 && cp < 0xe000); s += String.fromCodePoint(cp); }
  corpus.push(s);
}
const segment = s => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(p => p.segment);
const diagram = {
  unicode: process.versions.unicode,
  widths: WIDTHS.map(s => ({ text: s, width: D.textWidth(s), graphemes: D.graphemes(s), each: D.graphemes(s).map(D.graphemeWidth) })),
  corpus: corpus.map(s => ({ text: s, graphemes: segment(s), width: D.textWidth(s), each: segment(s).map(D.graphemeWidth) })),
  pad: [['abc', 6, 'left'], ['小明', 7, 'center'], ['🚀x', 6, 'right'], ['toolong', 3, 'left'], ['é', 4, 'center']].map(([t, w, a]) => ({ text: t, width: w, align: a, expected: D.padTo(t, w, a) })),
  wrap: [['The quick brown fox jumps over the lazy dog', 10], ['小明小明小明小明 abc', 5], ['supercalifragilistic word', 6], ['a  b   c\n\nd e', 3], ['🚀🚀🚀 🚀🚀', 3], ['  leading and trailing  ', 8],
    ['x y　z w', 2], ['tab\tseparated\twords', 4]].map(([t, w]) => ({ text: t, width: w, expected: D.wrap(t, w) })),
  boxes: [], tables: [], trees: [], fixes: [],
};
const BOX_CONTENT = [['🚀 Deploy', '小明 ok', 'plain'], 'one line', 'two\nlines', 'tabs\there', '', ['a', null, 3, true], 'A longer paragraph that should wrap when a width is given, with 日本語 and emoji 🎉 inside it.'];
const BOX_OPTIONS = [{}, { title: 'Steps' }, { border: 'single', title: 'Right', titleAlign: 'right' }, { border: 'double', title: 'Mid', titleAlign: 'center', align: 'center' }, { border: 'heavy', padding: 1 },
  { border: 'ascii', padding: [1, 2], align: 'right' }, { border: 'none', title: 'Plain' }, { border: 'none' }, { width: 12 }, { width: 20, title: 'A very long title that exceeds' }, { padding: 0, title: 'T' },
  { title: '小明', width: 3 }, { padding: [0, 3], titleAlign: 'center', title: 'x' }];
for (const content of BOX_CONTENT) for (const o of BOX_OPTIONS) diagram.boxes.push({ content, options: o, expected: D.box(content, o) });
const TABLE_ROWS = [
  [['Name', 'Score'], ['小明', 90], ['Ann 🎉', 100]],
  [['a', 'b'], ['1', '2']], [['name', 'x'], ['ann', 'y']],
  [['Item', 'Qty', 'Price', 'Note'], ['Apple', '3', '$1.20', 'red'], ['Banana', 12, '0.5', null], ['Cherry', '-4', '1,200', 'a | pipe'], ['Durian', '+7%', '.5', 'multi\nline']],
  [['x'], ['1', '2', '3'], [], ['only one']],
  [['Long', 'Text'], ['This cell has quite a lot of words in it', '短い'], ['🚀🚀🚀🚀🚀🚀', 'ok']],
  [[true, false, null, 0, 1.5, 1e21, -0.0001]],
  [], [[]],
];
const TABLE_OPTIONS = [{}, { border: 'markdown' }, { border: 'markdown', header: false }, { border: 'none' }, { border: 'none', header: false, padding: 0 }, { border: 'rounded', rules: true },
  { border: 'double', align: 'center' }, { border: 'heavy', align: ['right', 'center'] }, { border: 'ascii', padding: 2 }, { maxColumnWidth: 8 }, { maxColumnWidth: 5, border: 'markdown', align: 'center' },
  { header: false, rules: true }];
for (const rows of TABLE_ROWS) for (const o of TABLE_OPTIONS) diagram.tables.push({ rows, options: o, expected: D.table(rows, o) });
const TREES = ['root', ['src/a.ts', 'src/b/c.ts', 'README.md'], { name: 'app', children: ['x', { name: 'y', children: ['z'] }] }, { src: { 'a.ts': null, lib: { 'b.ts': true, 'c.ts': 'note' } }, 'pkg.json': 5 },
  { '2': 'two', b: null, '1': null, a: { '10': [], '9': {} } }, [], ['/abs//path/', 'abs/other'], [{ name: 'one' }, 'two', ['p/q', 'p/r']], { name: 'n', children: null }, { x: false, y: '', z: 0 }];
for (const t of TREES) for (const o of [{}, { style: 'ascii' }]) diagram.trees.push({ input: t, options: o, expected: D.tree(t, o) });
const FIXES = [
  ['┌──────────────┐', '│ 🚀 Deploy     │', '│ ✅ Tests      │', '│ Done         │', '└──────────────┘'],
  ['+--------+     +---------+', '| Client | --> | Server |', '+--------+     +---------+'],
  ['┌──────┬───────┐', '│ Name │ Score │', '├──────┼───────┤', '│ 小明   │ 90    │', '│ Ann  │ 100   │', '└──────┴───────┘'],
  ['╭──────────────────╮', '│ outer            │', '│ ┌────────────┐   │', '│ │ 日本語        │   │', '│ └────────────┘   │', '╰──────────────────╯'],
  ['+------+-------+', '| Name | Score |', '+------+-------+', '| 小明   | 90    |', '| Ann  | 100   |', '+------+-------+'],
  ['┌─ Title ──────┐', '│ 🚀 rocket     │', '└──────────────┘'],
  ['┌──────┐', '│ top  │', '└──────┘', '   │', '   ▼', '┌──────┐', '│ 下  │', '└──────┘'],
  ['Just some prose.', 'No boxes here at all.', '  - a list', '  - another'],
  ['┌────┐\r', '│ ab │\r', '└────┘'],
  ['┌──────────┐', '│ short│', '│ way too long │', '└──────────┘'],
  ['┌─────┐  ┌─────┐', '│ 🎉 A │──│ B 🎉 │', '└─────┘  └─────┘'],
  ['╔═══════╗', '║ 双线   ║', '╚═══════╝'],
  ['┏━━━━━┓', '┃ ✅✅ ┃', '┗━━━━━━┛'],
  ['┌───┬───┬───┐', '│ 1 │ 2 │ 3 │', '├───┴───┼───┤', '│ spans │ 世 │', '└───────┴───┘'],
  ['\t┌──┐', '\t│x │', '\t└──┘'],
  ['┌──────────┐', '│ ┌──┐ ┌──┐ │', '│ │🚀│ │ab│ │', '│ └──┘ └──┘ │', '└──────────┘'],
  ['+----+', '|ab|', '+----+', '| c |', '+----+'],
  ['┌────┐', '│ x  │', '│ y', '└────┘'],
  ['  ┌─────┐', '   │ off │', '  └─────┘'],
  ['┌───────┐', '│ é é │', '│ 👍🏽 ok │', '└───────┘'],
];
for (const lines of FIXES) { const text = lines.join('\n'); diagram.fixes.push({ text, expected: D.fixDiagram(text) }); }
// Drawn diagrams knocked out of line: a space added or taken in random rows, as an AI drawing them would.
const fixRng = rng(31337);
const sources = [...diagram.boxes.slice(0, 40), ...diagram.tables.filter(t => t.options.border !== 'markdown' && t.options.border !== 'none').slice(0, 40)].map(c => c.expected).filter(Boolean);
for (let i = 0; i < 300; i++) {
  const lines = sources[Math.floor(fixRng() * sources.length)].split('\n').map(line => {
    if (fixRng() < 0.5) return line;
    const chars = Array.from(line);
    const at = 1 + Math.floor(fixRng() * Math.max(1, chars.length - 2));
    if (fixRng() < 0.5) chars.splice(at, 0, ' '); else if (chars[at] === ' ' || chars[at] === '─' || chars[at] === '-') chars.splice(at, 1); else chars.splice(at, 0, '🚀');
    return chars.join('');
  });
  const text = lines.join('\n');
  diagram.fixes.push({ text, expected: D.fixDiagram(text) });
}
write('diagram.json', diagram);
