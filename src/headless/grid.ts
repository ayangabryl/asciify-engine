import { GLYPH_CELL_ASPECT, GLYPH_CHARS, GLYPH_COLS, GLYPH_COVERAGE, GLYPH_INK, GLYPH_ROWS } from './glyph-table';
import type { AsciiMatcher } from './glyph-net';
import { CHARACTER_SETS, isWideCharset, resolveCharset } from '../studio/characters';
import { ditherPixels } from '../studio/dither';
import { DITHER_ALGORITHMS, STUDIO_PALETTES, type DitherAlgorithm } from '../studio/model';
import { SHADER_PALETTES, resolveShaderPalette, singleColorToFiveStops } from '../kit/shader-palettes';
import { PALETTES } from '../taxonomy';
import { graphemes } from '../diagram/width';
import { toUnicodeShapeGrid } from './unicode-shapes';
export type { AsciiMatcher, AsciiMatcherInput } from './glyph-net';

/* Pixels in, characters out, with no DOM: runs in Node, Deno, Bun, workers and edge runtimes as well as the browser. */

/** Raw pixels, row by row: RGBA (an ImageData, a canvas readback, sharp's `.ensureAlpha().raw()`), RGB or grey. */
export interface AsciiPixels {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** Values per pixel: 4 (RGBA, default), 3 (RGB) or 1 (grey). */
  channels?: 1 | 3 | 4;
}

export interface AsciiGridOptions {
  /** Characters across. Default 80. Alias: `cols`. */
  columns?: number;
  /** Alias for `columns`. */
  cols?: number;
  /** Characters down. Default: from the picture's aspect and `cellAspect`. */
  rows?: number;
  /** Height over width of one character cell where the text is shown. Default 1.93, a typical monospace font at line-height 1. */
  cellAspect?: number;
  /**
   * 'shape' (default) picks, for each cell, the character whose strokes best match the picture inside it, so edges read as
   * `/`, `|`, `_` and curves as `(` or `)`. 'tone' picks by brightness alone along `charset`, the classic ramp.
   */
  mode?: 'shape' | 'tone';
  /**
   * The characters to use. In 'shape' mode, any subset of printable ASCII (default: all of it). In 'tone' mode, a ramp from
   * empty to dense such as ' .:-=+*#%@'; printable ASCII characters are re-ordered by their measured ink, others kept in order.
   */
  charset?: string;
  /** What the text will sit on: 'dark' (light characters, the default) or 'light' (dark characters). */
  background?: 'dark' | 'light';
  /** Stretch the picture's levels to its 1st and 99th percentiles first. Default 'auto'. */
  levels?: 'auto' | 'none';
  /** Contrast around mid grey, 0–3. Default 1. */
  contrast?: number;
  /** Added to the tone, -1–1. Default 0. */
  brightness?: number;
  /** Tone curve; above 1 opens the shadows. Default 1. */
  gamma?: number;
  /**
   * Smoother gradients than the characters alone can give. `'diffuse'` (default, or `true`) spreads each cell's leftover tone
   * to its neighbours (Floyd–Steinberg): the most faithful for stills. `'ordered'` nudges tone by a fixed 8×8 Bayer pattern:
   * it does not churn from frame to frame, so use it for video and animation. Any of the 19 OKLab `DITHER_ALGORITHMS`
   * (`'atkinson'`, `'floyd-steinberg'`, `'bayer8'`, `'blue-noise'`, `'riemersma'`, …) pre-dithers pixels in perceptual OKLab
   * before glyph and colour mapping. `false` or `'none'` for none.
   */
  dither?: boolean | 'diffuse' | 'ordered' | DitherAlgorithm;
  /**
   * Optional target palette for OKLab dithering or colour quantization: a named palette from `PALETTES`, `SHADER_PALETTES`,
   * or `STUDIO_PALETTES` (`'nord'`, `'thermal-violet'`, `'gameboy'`, `'pico8'`, …), a single `#hex`, comma-separated `#hex`
   * stops, or a custom `#hex[]` array.
   */
  palette?: string | readonly string[];
  /**
   * The grid this one follows, such as the last frame of a video: a cell keeps its character while that is still nearly as
   * good a match, so still parts of the picture stay still. Ignored if its size differs.
   */
  previous?: AsciiGrid | null;
  /** In 'shape' mode, how hard each cell's own contrast is pushed before matching, 1–4. Higher reads edges more boldly. Default 1.6. */
  sharpness?: number;
  /** Keep each cell's average colour, for ANSI, SVG and HTML output. Default false. */
  color?: boolean;
  /**
   * The ink each character gives off in the font and size the text will be shown in, from `measureGlyphs()` in a browser.
   * Default: DejaVu Sans Mono (the face of Menlo and many terminals) measured once at 14px. Measuring the real font, as
   * aalib does, keeps tones true where it differs, such as another face, a small size or another platform's anti-aliasing.
   */
  glyphs?: AsciiGlyphs | null;
  /**
   * Who picks each cell's character in shape mode. Default: the built-in matcher (shape against tone, with error diffusion).
   * `glyphNet` from `asciify-engine/glyph-net` is a learned one, trained against the benchmark's own measure: sharper detail
   * and truer tone at a reading distance, at a few times the cost. `dither` and `previous` apply to the built-in matcher only.
   */
  matcher?: AsciiMatcher | null;
}

/**
 * What a font's printable ASCII characters (space to tilde, 95) look like, as `toAsciiGrid` matches them: where each puts its
 * strokes (a 3×5 grid of coverage a character, 0–255, row by row) and how much light it gives off at reading size (0–1 of a
 * fully lit cell, in linear light). Made by `measureGlyphs()`; plain data, so it can be saved as JSON and reused anywhere.
 */
export interface AsciiGlyphs {
  /** 95 × 15 values, 0–255. */
  readonly coverage: ArrayLike<number>;
  /** 95 values, 0–1. */
  readonly ink: ArrayLike<number>;
  /** Height over width of the font's cell. */
  readonly cellAspect?: number;
  /** The CSS font it was measured in, for reference. */
  readonly font?: string;
}

export interface AsciiGrid {
  readonly columns: number;
  readonly rows: number;
  /** One string per row, `columns` characters each. */
  readonly lines: readonly string[];
  /** With `color`, RGB per cell (row by row); otherwise null. */
  readonly colors: Uint8Array | null;
  /** A background colour per cell (RGB, row by row), for grids drawn in two colours a cell (`toBlockGrid`); else absent. */
  readonly backgrounds?: Uint8Array | null;
  /**
   * How much of each cell the picture covers, 0 to 255, when it had transparent parts (`toBlockGrid` in colour). Writers
   * leave a cell at 0 unpainted, and paint only the glyph of a cell below 255 (its background stays the page's or terminal's).
   */
  readonly alpha?: Uint8Array | null;
  readonly background: 'dark' | 'light';
  /** Height over width of a cell the grid was made for (`cellAspect`), so writers keep the picture's proportions. */
  readonly cellAspect?: number;
}

// sRGB transfer, both ways: pixels are averaged as light (right for shrinking a picture), then shaped and matched as seen.
const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
// Linear light back to the perceptual scale through a table, interpolated: a power per sub-cell was the largest cost of a
// frame, and the table differs from the exact curve by under 2e-5.
const PERCEPTUAL_STEPS = 4096, PERCEPTUAL = new Float32Array(PERCEPTUAL_STEPS + 2);
for (let i = 0; i <= PERCEPTUAL_STEPS + 1; i++) { const v = Math.min(1, i / PERCEPTUAL_STEPS); PERCEPTUAL[i] = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055; }
const toPerceptual = (v: number) => { const x = v * PERCEPTUAL_STEPS, i = x | 0; return PERCEPTUAL[i] + (PERCEPTUAL[i + 1] - PERCEPTUAL[i]) * (x - i); };
/** x ** power on 0–1 through a table, for the sharpening a cell's parts take; rebuilt only when the power changes. */
let POWER = 0, POWERED = new Float32Array(0);
const poweredTable = (power: number) => {
  if (power !== POWER) { POWER = power; POWERED = new Float32Array(1026); for (let i = 0; i <= 1025; i++) POWERED[i] = Math.min(1, i / 1024) ** power; }
  return POWERED;
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const SUB = GLYPH_COLS * GLYPH_ROWS;
// Matching weights, tuned on photos, line art and type against an SSIM score of the result (see bench/): how much a sub-cell
// counts by how much ink glyphs can put there, the structure below which a cell takes a fill character, the extra cost of ink
// where the picture is dark, the softening between neighbouring sub-cells, the weight of tone against shape, and the cost of
// matching a glyph a third of a cell off centre.
let DIM_WEIGHT = 1.4, STRUCTURE = 0.08, EXTRA_INK = 1, SOFTEN = 0.65, TONE_WEIGHT = 128, SHIFT_COST = 0.15;
// How much worse a kept character (see `previous`) may be than the best one, in shape cells and in fill cells.
let KEEP_MARGIN = 1.6, KEEP_TONE = 0.1, FILL_ALL: 'all' | 'symbols' | 'classic' = 'symbols', INK_SCALE = 1.45, STROKE_LIFT = 0.45;
// Shape mode's tone curve under the caller's `gamma`: targets are perceptual, but a glyph's light adds up as light, so at a
// distance mid tones read too bright unless they are asked a little darker. Calibrated cross-platform on GPU (Linux + macOS).
let SHAPE_GAMMA = 0.85;
// Edge-aware error diffusion cutoff & 2D directional gradient alignment weight (GPU-calibrated on non-benchmark corpus):
// `EDGE_CUT` stops bright strokes and typography from bleeding halo noise into dark grounds, and `GRAD_WEIGHT` preserves stroke orientation.
let EDGE_CUT = 0.12, GRAD_WEIGHT = 0.5;
// Tone mode reads each cell's tone a little steeper (contrast) and pushed away from its eight neighbours' (an unsharp mask a
// cell wide), so edges and strokes stay crisp where a glyph cannot follow them by shape. Tuned like the weights above.
const TONE_CONTRAST = 1.15, TONE_EDGE = 0.75;
// The sharper edges change more cells between frames, so with `previous` a tone cell keeps its character over a wider margin.
const TONE_KEEP = 1.5;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// 8×8 Bayer ordered matrix (64 levels, matching `toBlockGrid`) for smooth, flicker-free ordered dithering.
const BAYER8 = new Float32Array(64);
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) {
    const q = BAYER[(y >> 1) * 4 + (x >> 1)];
    const sub = ((y & 1) << 1) | (x & 1);
    const subRank = sub === 0 ? 0 : sub === 3 ? 1 : sub === 2 ? 2 : 3;
    BAYER8[y * 8 + x] = (q * 4 + subRank + 0.5) / 64;
  }
}
const OKLAB_DITHER_SET = new Set<string>(DITHER_ALGORITHMS.filter(a => a !== 'none'));
const PLAIN_ASCII = /^[\x20-\x7e]*$/;
const splitCells = (s: string) => (PLAIN_ASCII.test(s) ? s.split('') : graphemes(s));
/**
 * Spreads each sub-cell a little into its neighbours across and down (weight `amount` shared between the two), so a stroke a
 * third of a cell off centre still matches the glyph with that stroke centred. Applied alike to glyphs and to the picture.
 */
function soften(v: Float32Array, at: number, out: Float32Array, amount: number) {
  if (amount <= 0) { for (let k = 0; k < SUB; k++) out[k] = v[at + k]; return; }
  const selfW = 1 - amount, side = amount * 0.25;
  // Unrolled 3×5 grid (eliminates 60 bounds ternaries per structured cell).
  const v0 = v[at], v1 = v[at + 1], v2 = v[at + 2];
  const v3 = v[at + 3], v4 = v[at + 4], v5 = v[at + 5];
  const v6 = v[at + 6], v7 = v[at + 7], v8 = v[at + 8];
  const v9 = v[at + 9], v10 = v[at + 10], v11 = v[at + 11];
  const v12 = v[at + 12], v13 = v[at + 13], v14 = v[at + 14];
  out[0] = v0 * selfW + (v0 + v1 + v0 + v3) * side;
  out[1] = v1 * selfW + (v0 + v2 + v1 + v4) * side;
  out[2] = v2 * selfW + (v1 + v2 + v2 + v5) * side;
  out[3] = v3 * selfW + (v3 + v4 + v0 + v6) * side;
  out[4] = v4 * selfW + (v3 + v5 + v1 + v7) * side;
  out[5] = v5 * selfW + (v4 + v5 + v2 + v8) * side;
  out[6] = v6 * selfW + (v6 + v7 + v3 + v9) * side;
  out[7] = v7 * selfW + (v6 + v8 + v4 + v10) * side;
  out[8] = v8 * selfW + (v7 + v8 + v5 + v11) * side;
  out[9] = v9 * selfW + (v9 + v10 + v6 + v12) * side;
  out[10] = v10 * selfW + (v9 + v11 + v7 + v13) * side;
  out[11] = v11 * selfW + (v10 + v11 + v8 + v14) * side;
  out[12] = v12 * selfW + (v12 + v13 + v9 + v12) * side;
  out[13] = v13 * selfW + (v12 + v14 + v10 + v13) * side;
  out[14] = v14 * selfW + (v13 + v14 + v11 + v14) * side;
}
const FILL = ' .:-=+*#%@';
const FILL_SYMBOLS = ` .,:;'\`"^-_~=+*<>!?|/\\()[]{}#%@&$`;
/** @internal For tuning only. */
const DEFAULTS = { dimWeight: DIM_WEIGHT, structure: STRUCTURE, extraInk: EXTRA_INK, soften: SOFTEN, toneWeight: TONE_WEIGHT, shiftCost: SHIFT_COST, fillAll: FILL_ALL, inkScale: INK_SCALE, strokeLift: STROKE_LIFT, keepMargin: KEEP_MARGIN, keepTone: KEEP_TONE, shapeGamma: SHAPE_GAMMA, edgeCut: EDGE_CUT, gradWeight: GRAD_WEIGHT };
/** @internal For the benchmark's parameter search only; called with nothing, restores the defaults. */
export const tuneHeadless = (t: Partial<typeof DEFAULTS> = {}) => {
  const v = { ...DEFAULTS, ...t };
  DIM_WEIGHT = v.dimWeight; STRUCTURE = v.structure; EXTRA_INK = v.extraInk; SOFTEN = v.soften; TONE_WEIGHT = v.toneWeight; SHIFT_COST = v.shiftCost;
  KEEP_MARGIN = v.keepMargin; KEEP_TONE = v.keepTone; FILL_ALL = v.fillAll; INK_SCALE = v.inkScale; STROKE_LIFT = v.strokeLift; SHAPE_GAMMA = v.shapeGamma;
  EDGE_CUT = v.edgeCut; GRAD_WEIGHT = v.gradWeight;
  table = null; measured = new WeakMap();
};
type GlyphTable = { coverage: Float32Array; mean: Float32Array; shape: Float32Array; weight: Float32Array };
let table: GlyphTable | null = null;
let measured = new WeakMap<AsciiGlyphs, GlyphTable & { sum: number }>();
// A checksum of a measurement's numbers: a table changed in place is rebuilt rather than served stale.
const sumOf = (glyphs: AsciiGlyphs) => { let s = 0; for (let i = 0; i < glyphs.coverage.length; i++) s += glyphs.coverage[i] * (1 + (i % 7)); for (let i = 0; i < glyphs.ink.length; i++) s += glyphs.ink[i] * (i + 1); return s; };
const usable = (glyphs: AsciiGlyphs | null | undefined): glyphs is AsciiGlyphs =>
  !!glyphs && glyphs.coverage?.length === GLYPH_CHARS.length * SUB && glyphs.ink?.length === GLYPH_CHARS.length;
function glyphTable(glyphs?: AsciiGlyphs | null): GlyphTable {
  if (usable(glyphs)) {
    let own = measured.get(glyphs);
    const sum = sumOf(glyphs);
    if (!own || own.sum !== sum) measured.set(glyphs, (own = { ...buildTable(Float32Array.from(glyphs.coverage, v => clamp01(v / 255)), Float32Array.from(glyphs.ink, v => clamp01(v))), sum }));
    return own;
  }
  if (table) return table;
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(GLYPH_COVERAGE), c => c.charCodeAt(0))
    : Uint8Array.from((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(GLYPH_COVERAGE, 'base64'));
  const coverage = new Float32Array(raw.length), mean = new Float32Array(GLYPH_CHARS.length);
  for (let i = 0; i < raw.length; i++) coverage[i] = raw[i] / 255;
  for (let g = 0; g < GLYPH_CHARS.length; g++) mean[g] = GLYPH_INK[g];
  return (table = buildTable(coverage, mean));
}
// A glyph's tone is the light it gives off at reading size, measured with anti-aliasing; its strokes come from the outline.
function buildTable(coverage: Float32Array, mean: Float32Array): GlyphTable {
  // Shape vectors: each sub-cell scaled by the most ink any glyph puts there, so a flat patch of the picture asks for an even
  // glyph and a bright stroke asks for the glyph with that stroke, though no glyph inks the whole top or bottom of its cell.
  const shape = new Float32Array(coverage.length);
  // How much any glyph can ink each sub-cell: the bands above capitals and below the baseline hold little but accents and
  // descenders, so a mismatch there counts for less (a line running through the whole cell still reads as `|`).
  let peak = 0;
  for (let i = 0; i < coverage.length; i++) peak = Math.max(peak, coverage[i]);
  const weight = new Float32Array(SUB);
  for (let k = 0; k < SUB; k++) {
    let most = 0;
    for (let g = 0; g < GLYPH_CHARS.length; g++) most = Math.max(most, coverage[g * SUB + k]);
    weight[k] = (most / peak) ** DIM_WEIGHT;
    for (let g = 0; g < GLYPH_CHARS.length; g++) shape[g * SUB + k] = coverage[g * SUB + k] / peak;
  }
  // Each glyph's shape is then scaled to its own peak: a stroke is compared as a stroke, however thin the font draws it, and
  // how much ink a glyph carries is weighed separately by its tone.
  const soft = new Float32Array(shape.length), one = new Float32Array(SUB);
  for (let g = 0; g < GLYPH_CHARS.length; g++) {
    soften(shape, g * SUB, one, SOFTEN);
    let top = 0;
    for (let k = 0; k < SUB; k++) top = Math.max(top, one[k]);
    for (let k = 0; k < SUB; k++) soft[g * SUB + k] = top > 0 ? one[k] / top : 0;
  }
  return { coverage, mean, shape: soft, weight };
}

/**
 * The glyph side of the shape score, laid out for a dot product: for every glyph and each of the three shifts, its weighted
 * ink per part and the sum of its weighted ink squared. With the extra-ink cost at 1 the score is
 * sum(w * (ink - t)^2) = sum(w * ink^2) - 2 * dot(w * ink, t) + sum(w * t^2), so a cell is three short dot products a glyph.
 */
const shiftedFor = new WeakMap<GlyphTable, { ink: Float32Array; square: Float32Array; gx: Float32Array; gy: Float32Array }>();
function shiftedTable(t: GlyphTable) {
  const known = shiftedFor.get(t);
  if (known) return known;
  const count = GLYPH_CHARS.length, ink = new Float32Array(count * 3 * SUB), square = new Float32Array(count * 3);
  const gx = new Float32Array(count * 3), gy = new Float32Array(count * 3);
  for (let g = 0; g < count; g++) for (let s = 0; s < 3; s++) {
    const shift = s - 1, at = (g * 3 + s) * SUB;
    let sq = 0, sumGx = 0, sumTop = 0, sumBot = 0;
    for (let y = 0; y < GLYPH_ROWS; y++) {
      let c0 = 0, c2 = 0;
      for (let x = 0; x < GLYPH_COLS; x++) {
        const from = x - shift, k = y * GLYPH_COLS + x, v = from < 0 || from >= GLYPH_COLS ? 0 : t.shape[g * SUB + y * GLYPH_COLS + from];
        ink[at + k] = t.weight[k] * v; sq += t.weight[k] * v * v;
        if (x === 0) c0 = v; else if (x === GLYPH_COLS - 1) c2 = v;
        if (y < 2) sumTop += v; else if (y >= GLYPH_ROWS - 2) sumBot += v;
      }
      // Penalize real glyph strokes clipped off the cell edge when shifted (stops `]` or `)` from masquerading as `|`).
      if (shift !== 0) {
        const droppedX = shift < 0 ? 0 : GLYPH_COLS - 1;
        const droppedK = y * GLYPH_COLS + droppedX;
        const droppedV = t.shape[g * SUB + droppedK];
        sq += t.weight[droppedK] * droppedV * droppedV;
      }
      sumGx += c2 - c0;
    }
    square[g * 3 + s] = sq;
    gx[g * 3 + s] = sumGx / GLYPH_ROWS;
    gy[g * 3 + s] = (sumBot - sumTop) / (2 * GLYPH_COLS);
  }
  const out = { ink, square, gx, gy };
  shiftedFor.set(t, out);
  return out;
}

/** Printable ASCII without letters and digits: punctuation and symbols only, for a cleaner, more graphic look in 'shape' mode. */
export const ASCII_SYMBOLS = ` .,:;'\`"^-_~=+*<>!?|/\\()[]{}#%@&$`;

/** The measured ink of a printable ASCII character, 0–1 of its cell, or undefined for any other character. */
export function glyphInk(char: string, glyphs?: AsciiGlyphs | null): number | undefined {
  const i = GLYPH_CHARS.indexOf(char);
  return i < 0 || char.length !== 1 ? undefined : glyphTable(glyphs).mean[i];
}

const finite = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/**
 * Adds every `step`-th pixel's light to the sub-cell (and the cell colour) it falls in. Each pixel row is summed into one small
 * row of sub-cells first and added to the grid once, and how many pixels each sub-cell took is counted by row and column
 * rather than pixel by pixel. Kept apart so the engine keeps it optimised.
 */
function sampleShrink(data: ArrayLike<number>, width: number, height: number, channels: number, ground: number, columns: number, step: number,
  subY: Int32Array, colAt: Int32Array, colCell: Int32Array, tones: Float32Array, counts: Float32Array, cellRgb: Float32Array | null, cellCounts: Float32Array | null) {
  const offset = step >> 1, subColumns = columns * GLYPH_COLS;
  // Sub-cell column of each sampled pixel, and how many sampled pixels each sub-cell column and sub-cell row holds.
  const subX = new Int32Array(width), perCol = new Float64Array(subColumns), perRow = new Float64Array((tones.length / subColumns) | 0);
  for (let x = offset; x < width; x += step) { const c = colCell[x], sx = c * GLYPH_COLS + (colAt[x] - c * SUB); subX[x] = sx; perCol[sx]++; }
  for (let y = offset; y < height; y += step) perRow[subY[y]]++;
  const rowSum = new Float64Array(subColumns), rowRgb = cellRgb ? new Float64Array(columns * 3) : null;
  let rowAt = -1;
  const flush = () => {
    if (rowAt < 0) return;
    const r = (rowAt / GLYPH_ROWS) | 0, rowBase = r * columns * SUB + (rowAt - r * GLYPH_ROWS) * GLYPH_COLS;
    for (let c = 0, sx = 0, tOff = rowBase; c < columns; c++, sx += 3, tOff += SUB) {
      tones[tOff] += rowSum[sx]; rowSum[sx] = 0;
      tones[tOff + 1] += rowSum[sx + 1]; rowSum[sx + 1] = 0;
      tones[tOff + 2] += rowSum[sx + 2]; rowSum[sx + 2] = 0;
    }
    if (rowRgb && cellRgb) {
      const rgbBase = r * columns * 3;
      for (let i = 0; i < rowRgb.length; i++) { cellRgb[rgbBase + i] += rowRgb[i]; rowRgb[i] = 0; }
    }
  };
  const stepCh = channels * step;
  const inv255 = 1 / 255;
  if (channels === 4 && !rowRgb) {
    for (let y = offset; y < height; y += step) {
      const sy = subY[y];
      if (sy !== rowAt) { flush(); rowAt = sy; }
      let i = (y * width + offset) * 4;
      for (let x = offset; x < width; x += step, i += stepCh) {
        let red = TO_LINEAR[data[i] & 255], green = TO_LINEAR[data[i + 1] & 255], blue = TO_LINEAR[data[i + 2] & 255];
        const alpha = data[i + 3] & 255;
        if (alpha !== 255) { const a = alpha * inv255, g0 = ground * (1 - a); red = red * a + g0; green = green * a + g0; blue = blue * a + g0; }
        rowSum[subX[x]] += 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      }
    }
  } else if (channels === 4 && rowRgb) {
    for (let y = offset; y < height; y += step) {
      const sy = subY[y];
      if (sy !== rowAt) { flush(); rowAt = sy; }
      let i = (y * width + offset) * 4;
      for (let x = offset; x < width; x += step, i += stepCh) {
        let red = TO_LINEAR[data[i] & 255], green = TO_LINEAR[data[i + 1] & 255], blue = TO_LINEAR[data[i + 2] & 255];
        const alpha = data[i + 3] & 255;
        if (alpha !== 255) { const a = alpha * inv255, g0 = ground * (1 - a); red = red * a + g0; green = green * a + g0; blue = blue * a + g0; }
        rowSum[subX[x]] += 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        const cell = colCell[x] * 3;
        rowRgb[cell] += red; rowRgb[cell + 1] += green; rowRgb[cell + 2] += blue;
      }
    }
  } else if (channels === 3) {
    for (let y = offset; y < height; y += step) {
      const sy = subY[y];
      if (sy !== rowAt) { flush(); rowAt = sy; }
      let i = (y * width + offset) * 3;
      for (let x = offset; x < width; x += step, i += stepCh) {
        const red = TO_LINEAR[data[i] & 255], green = TO_LINEAR[data[i + 1] & 255], blue = TO_LINEAR[data[i + 2] & 255];
        rowSum[subX[x]] += 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        if (rowRgb) { const cell = colCell[x] * 3; rowRgb[cell] += red; rowRgb[cell + 1] += green; rowRgb[cell + 2] += blue; }
      }
    }
  } else {
    for (let y = offset; y < height; y += step) {
      const sy = subY[y];
      if (sy !== rowAt) { flush(); rowAt = sy; }
      let i = y * width + offset;
      for (let x = offset; x < width; x += step, i += step) {
        const v = TO_LINEAR[data[i] & 255];
        rowSum[subX[x]] += v;
        if (rowRgb) { const cell = colCell[x] * 3; rowRgb[cell] += v; rowRgb[cell + 1] += v; rowRgb[cell + 2] += v; }
      }
    }
  }
  flush();
  const subRows = perRow.length;
  for (let sy = 0; sy < subRows; sy++) {
    const r = (sy / GLYPH_ROWS) | 0, rowBase = r * columns * SUB + (sy - r * GLYPH_ROWS) * GLYPH_COLS;
    const pr = perRow[sy];
    for (let c = 0, sx = 0, tOff = rowBase; c < columns; c++, sx += 3, tOff += SUB) {
      counts[tOff] = pr * perCol[sx];
      counts[tOff + 1] = pr * perCol[sx + 1];
      counts[tOff + 2] = pr * perCol[sx + 2];
    }
  }
  if (cellCounts) for (let r = 0; r < cellCounts.length / columns; r++) {
    let rowsIn = 0;
    for (let k = 0; k < GLYPH_ROWS; k++) rowsIn += perRow[r * GLYPH_ROWS + k] ?? 0;
    for (let c = 0; c < columns; c++) { let colsIn = 0; for (let k = 0; k < GLYPH_COLS; k++) colsIn += perCol[c * GLYPH_COLS + k]; cellCounts[r * columns + c] = rowsIn * colsIn; }
  }
}

/** Each sub-cell's average light, back on the perceptual scale. */
function finishTones(tones: Float32Array, counts: Float32Array) {
  for (let i = 0; i < tones.length; i++) { const n = counts[i], v = n ? tones[i] / n : 0; tones[i] = toPerceptual(v < 0 ? 0 : v > 1 ? 1 : v); }
}

/** What each sub-cell asks for, 0 to 1, after levels, contrast, brightness and gamma. */
function fillTargets(tones: Float32Array, target: Float32Array, lo: number, hi: number, contrast: number, brightness: number, gamma: number, light: boolean) {
  const span = 1 / Math.max(hi - lo, 1e-3), invGamma = 1 / gamma;
  for (let i = 0; i < tones.length; i++) {
    let t = (tones[i] - lo) * span;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    t = (t - 0.5) * contrast + 0.5 + brightness;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (gamma !== 1) t = t ** invGamma;
    target[i] = light ? 1 - t : t;
  }
}

/**
 * How far glyph `at` (its index times SUB in the shape table) is from the cell's softened target: tried centred and a third of
 * a cell to either side (at a small cost), so a stroke off centre still matches the glyph drawn with it centred. Ink where the
 * picture is dark costs more than ink missing where it is bright: stray bars read as noise. Stops once past `limit`.
 */
function shapeScoreAt(at: number, soft: Float32Array, shape: Float32Array, weight: Float32Array, limit: number) {
  let score = Infinity;
  for (let shift = -1; shift <= 1; shift++) {
    if (shift && !SHIFT_COST) continue;
    let sum = shift ? SHIFT_COST : 0;
    for (let y = 0; y < GLYPH_ROWS && sum < limit; y++) {
      const row = y * GLYPH_COLS, src = at + row;
      for (let x = 0; x < GLYPH_COLS; x++) {
        const from = x - shift, ink = from < 0 || from >= GLYPH_COLS ? 0 : shape[src + from], d = ink - soft[row + x];
        sum += (d > 0 ? d * d * EXTRA_INK : d * d) * weight[row + x];
      }
    }
    if (sum < score) score = sum;
  }
  return score;
}

interface MatchInput {
  columns: number; rows: number; target: Float32Array; glyphs: string[]; indices: Int32Array; shape: Float32Array; weight: Float32Array; table: GlyphTable;
  toneOf: Float64Array; strokeTone: Float64Array; fill: Int32Array; shapeMode: boolean; sharpness: number; sharpen: Float32Array;
  diffuse: boolean; ordered: boolean; previous: readonly string[] | null; cellRgb: Float32Array | null;
  /** Parts a cell holds in `target`: SUB, or 1 when every part of every cell is the same (tone mode at a pixel a cell). */
  stride: number;
}

/** Hands the tone a cell could not show to the cells still to come, damped across luminance discontinuities (edge-aware Floyd–Steinberg). */
function spreadNeighbor(target: Float32Array, idx: number, error: number, frac: number, stride: number, baseMeans: Float32Array | null, selfMean: number) {
  let w = frac;
  if (baseMeans) {
    const nb = baseMeans[idx];
    if (nb <= 0.004 || nb >= 0.996) return;
    const diff = nb - selfMean;
    const g = 1 - (diff < 0 ? -diff : diff) / EDGE_CUT;
    if (g <= 0) return;
    w *= g;
  }
  const e = error * w;
  if (stride === 1) { target[idx] += e; return; }
  const at = idx * stride;
  for (let k = 0; k < stride; k++) target[at + k] += e;
}

function spreadError(target: Float32Array, columns: number, rows: number, c: number, r: number, error: number, stride: number, baseMeans: Float32Array | null) {
  const selfIdx = r * columns + c;
  let selfMean = 0;
  if (baseMeans) {
    selfMean = baseMeans[selfIdx];
    if (selfMean <= 0.004 || selfMean >= 0.996) return;
  }
  if (c + 1 < columns) spreadNeighbor(target, selfIdx + 1, error, 0.4375, stride, baseMeans, selfMean);
  if (r + 1 >= rows) return;
  const nextRow = selfIdx + columns;
  if (c > 0) spreadNeighbor(target, nextRow - 1, error, 0.1875, stride, baseMeans, selfMean);
  spreadNeighbor(target, nextRow, error, 0.3125, stride, baseMeans, selfMean);
  if (c + 1 < columns) spreadNeighbor(target, nextRow + 1, error, 0.0625, stride, baseMeans, selfMean);
}

/** The shape score from shiftedTable: unrolled 15-element dot products plus directional gradient preservation, with exact shift pruning. */
function fastScoreOf(
  ink: Float32Array, square: Float32Array, gx: Float32Array, gy: Float32Array,
  s0: number, s1: number, s2: number, s3: number, s4: number, s5: number, s6: number, s7: number, s8: number, s9: number, s10: number, s11: number, s12: number, s13: number, s14: number,
  glyph: number, softSquare: number, cellGx: number, cellGy: number, limit: number,
) {
  const g3 = glyph * 3;
  // Shift 0 (centred, s = 1)
  let gs = g3 + 1, at = gs * SUB;
  let dot = ink[at] * s0 + ink[at + 1] * s1 + ink[at + 2] * s2 + ink[at + 3] * s3 + ink[at + 4] * s4
    + ink[at + 5] * s5 + ink[at + 6] * s6 + ink[at + 7] * s7 + ink[at + 8] * s8 + ink[at + 9] * s9
    + ink[at + 10] * s10 + ink[at + 11] * s11 + ink[at + 12] * s12 + ink[at + 13] * s13 + ink[at + 14] * s14;
  let score = square[gs] - 2 * dot + softSquare;
  if (GRAD_WEIGHT > 0) { const dx = gx[gs] - cellGx, dy = gy[gs] - cellGy; score += GRAD_WEIGHT * (dx * dx + dy * dy); }
  // Exact pruning: shifted scores are always >= SHIFT_COST (shape + gradient terms are non-negative), so skip both shifts
  // whenever neither could beat the current best (`limit`) or the centered score itself.
  if (!SHIFT_COST || SHIFT_COST >= limit || SHIFT_COST >= score) return score;

  // Shift -1 (s = 0)
  gs = g3; at = gs * SUB;
  dot = ink[at] * s0 + ink[at + 1] * s1 + ink[at + 2] * s2 + ink[at + 3] * s3 + ink[at + 4] * s4
    + ink[at + 5] * s5 + ink[at + 6] * s6 + ink[at + 7] * s7 + ink[at + 8] * s8 + ink[at + 9] * s9
    + ink[at + 10] * s10 + ink[at + 11] * s11 + ink[at + 12] * s12 + ink[at + 13] * s13 + ink[at + 14] * s14;
  let v = square[gs] - 2 * dot + softSquare + SHIFT_COST;
  if (GRAD_WEIGHT > 0) { const dx = gx[gs] - cellGx, dy = gy[gs] - cellGy; v += GRAD_WEIGHT * (dx * dx + dy * dy); }
  if (v < score) score = v;

  // Shift +1 (s = 2)
  gs = g3 + 2; at = gs * SUB;
  dot = ink[at] * s0 + ink[at + 1] * s1 + ink[at + 2] * s2 + ink[at + 3] * s3 + ink[at + 4] * s4
    + ink[at + 5] * s5 + ink[at + 6] * s6 + ink[at + 7] * s7 + ink[at + 8] * s8 + ink[at + 9] * s9
    + ink[at + 10] * s10 + ink[at + 11] * s11 + ink[at + 12] * s12 + ink[at + 13] * s13 + ink[at + 14] * s14;
  v = square[gs] - 2 * dot + softSquare + SHIFT_COST;
  if (GRAD_WEIGHT > 0) { const dx = gx[gs] - cellGx, dy = gy[gs] - cellGy; v += GRAD_WEIGHT * (dx * dx + dy * dy); }
  return v < score ? v : score;
}

interface PreparedMatchCache {
  glyphs: string[];
  indices: Int32Array;
  toneOf: Float64Array;
  strokeTone: Float64Array;
  fill: Int32Array;
  shapeMode: boolean;
  inFill: Uint8Array;
  byTone: Int32Array;
  toneSorted: Float64Array;
  glyphIndex: Map<string, number>;
  fillOrder: Int32Array;
  sortedFill: Int32Array;
  sortedTone: Float64Array;
}
const matchCacheFor = new WeakMap<GlyphTable, Map<string, PreparedMatchCache>>();

function getPreparedMatchCache(t: GlyphTable, charset: string | undefined, mode: 'shape' | 'tone'): PreparedMatchCache {
  let map = matchCacheFor.get(t);
  if (!map) matchCacheFor.set(t, (map = new Map()));
  const resolved = resolveCharset(charset);
  const key = `${mode}\u0000${resolved || ''}`;
  const hit = map.get(key);
  if (hit) return hit;

  const { mean } = t;
  const pool = splitCells(resolved || GLYPH_CHARS);
  const known = pool.filter(char => GLYPH_CHARS.includes(char));
  const hasNonAscii = known.length < pool.length;
  const glyphs = [...new Set(hasNonAscii ? pool : (mode === 'shape' ? (known.length >= 2 ? known : GLYPH_CHARS.split('')) : pool))];
  const indicesArr = glyphs.map(char => GLYPH_CHARS.indexOf(char));
  const allKnown = indicesArr.every(i => i >= 0);
  const shapeMode = mode === 'shape' && allKnown;
  const fillSet = FILL_ALL === 'all' ? null : FILL_ALL === 'symbols' ? FILL_SYMBOLS : FILL;
  const fillArr = shapeMode && fillSet ? glyphs.map((_, g) => g).filter(g => fillSet.includes(glyphs[g])) : glyphs.map((_, g) => g);
  if (fillArr.length < 2) fillArr.splice(0, fillArr.length, ...glyphs.map((_, g) => g));
  const ramp = shapeMode ? glyphs.map((_, g) => g).filter(g => FILL.includes(glyphs[g])) : fillArr;
  const fillTop = Math.max(...(ramp.length ? ramp : fillArr).map(g => (allKnown ? mean[indicesArr[g]] : 0)), 1e-6) * (shapeMode ? INK_SCALE : 1);
  const toneOfArr = indicesArr.map((index, g) => (allKnown ? mean[index] / fillTop : g / Math.max(1, glyphs.length - 1)));
  const strokeToneArr = toneOfArr.map(v => v * (shapeMode ? INK_SCALE ** STROKE_LIFT : 1));

  const indices = Int32Array.from(indicesArr);
  const toneOf = Float64Array.from(toneOfArr);
  const strokeTone = Float64Array.from(strokeToneArr);
  const fill = Int32Array.from(fillArr);
  const inFill = new Uint8Array(glyphs.length);
  for (let i = 0; i < fill.length; i++) inFill[fill[i]] = 1;
  const byTone = Int32Array.from(Array.from(indices, (_, g) => g).sort((a, b) => strokeTone[a] - strokeTone[b]));
  const toneSorted = Float64Array.from(byTone, g => strokeTone[g]);
  const glyphIndex = new Map(glyphs.map((char, g) => [char, g]));
  const fillOrder = new Int32Array(glyphs.length).fill(-1);
  for (let i = 0; i < fill.length; i++) if (fillOrder[fill[i]] < 0) fillOrder[fill[i]] = i;
  const sortedFill = Int32Array.from(Array.from(fill).sort((a, b) => toneOf[a] - toneOf[b] || fillOrder[a] - fillOrder[b]));
  const sortedTone = Float64Array.from(sortedFill, g => toneOf[g]);

  const entry: PreparedMatchCache = { glyphs, indices, toneOf, strokeTone, fill, shapeMode, inFill, byTone, toneSorted, glyphIndex, fillOrder, sortedFill, sortedTone };
  if (map.size > 64) map.clear();
  map.set(key, entry);
  return entry;
}

/**
 * Picks every cell's character. Flat cells take a fill character by tone (nearest, or ordered between the two around it);
 * cells with structure are matched by shape among the glyphs near their tone. A top-level function with no closures, so the
 * engine keeps its loop variables in registers.
 */
function matchCells(m: MatchInput & { cache: PreparedMatchCache }): { out: string[]; colors: Uint8Array | null } {
  const { columns, rows, target, shape, weight, shapeMode, sharpness, sharpen, diffuse, ordered, previous, cellRgb, stride, cache } = m;
  const { glyphs, indices, toneOf, strokeTone, inFill, byTone, toneSorted, glyphIndex, fillOrder, sortedFill, sortedTone } = cache;
  const out: string[] = new Array(rows);
  const colors = cellRgb ? new Uint8Array(columns * rows * 3) : null;
  const cellTarget = new Float32Array(SUB), softTarget = new Float32Array(SUB);
  const picked = new Int32Array(columns);
  const keepTone = shapeMode ? KEEP_TONE : KEEP_TONE * TONE_KEEP;
  const fastShape = shapeMode && EXTRA_INK === 1, fast = fastShape ? shiftedTable(m.table) : null;
  const fastInk = fast ? fast.ink : new Float32Array(0), fastSquare = fast ? fast.square : new Float32Array(0);
  const fastGx = fast ? fast.gx : new Float32Array(0), fastGy = fast ? fast.gy : new Float32Array(0);
  const baseMeans = diffuse && shapeMode && EDGE_CUT > 0 ? cellMeans(target, stride) : null;
  const last = sortedFill.length - 1;
  const sortedLen = sortedFill.length;
  const byToneLen = byTone.length;
  const firstAtLeast = (want: number) => { let a = 0, b = sortedLen; while (a < b) { const mid = (a + b) >> 1; if (sortedTone[mid] < want) a = mid + 1; else b = mid; } return a; };
  const runStart = (i: number) => { while (i > 0 && sortedTone[i - 1] === sortedTone[i]) i--; return i; };
  for (let r = 0; r < rows; r++) {
    const prevLine = previous ? splitCells(previous[r]) : null;
    const rowBase = r * columns;
    for (let c = 0; c < columns; c++) {
      const base = (rowBase + c) * stride;
      let want = 0, most = 0;
      for (let k = 0; k < stride; k++) { let v = target[base + k]; v = v < 0 ? 0 : v > 1 ? 1 : v; cellTarget[k] = v; want += v; if (v > most) most = v; }
      want /= stride;
      let best = 0, spread2 = 0, bestScore = Infinity;
      if (shapeMode) for (let k = 0; k < SUB; k++) { const d = cellTarget[k] - want; spread2 += d * d; }
      const structured = shapeMode && Math.sqrt(spread2 / SUB) > STRUCTURE * (want + 0.08);
      const keep = prevLine ? glyphIndex.get(prevLine[c]) : undefined;
      if (structured) {
        if (sharpness > 1 && most > 0) {
          const invMost = 1024 / most;
          for (let k = 0; k < SUB; k++) { const x = cellTarget[k] * invMost, i = x | 0; cellTarget[k] = most * (sharpen[i] + (sharpen[i + 1] - sharpen[i]) * (x - i)); }
        }
        soften(cellTarget, 0, softTarget, SOFTEN);
        let peak = 1e-6;
        for (let k = 0; k < SUB; k++) if (softTarget[k] > peak) peak = softTarget[k];
        const invPeak = 1 / peak;
        for (let k = 0; k < SUB; k++) softTarget[k] *= invPeak;
        const s0 = softTarget[0], s1 = softTarget[1], s2 = softTarget[2], s3 = softTarget[3], s4 = softTarget[4];
        const s5 = softTarget[5], s6 = softTarget[6], s7 = softTarget[7], s8 = softTarget[8], s9 = softTarget[9];
        const s10 = softTarget[10], s11 = softTarget[11], s12 = softTarget[12], s13 = softTarget[13], s14 = softTarget[14];
        let softSquare = 0, cellGx = 0, cellGy = 0;
        if (fastShape) {
          softSquare = weight[0] * s0 * s0 + weight[1] * s1 * s1 + weight[2] * s2 * s2 + weight[3] * s3 * s3 + weight[4] * s4 * s4
            + weight[5] * s5 * s5 + weight[6] * s6 * s6 + weight[7] * s7 * s7 + weight[8] * s8 * s8 + weight[9] * s9 * s9
            + weight[10] * s10 * s10 + weight[11] * s11 * s11 + weight[12] * s12 * s12 + weight[13] * s13 * s13 + weight[14] * s14 * s14;
          if (GRAD_WEIGHT > 0) {
            cellGx = ((s2 - s0) + (s5 - s3) + (s8 - s6) + (s11 - s9) + (s14 - s12)) * 0.2;
            cellGy = ((s9 + s10 + s11 + s12 + s13 + s14) - (s0 + s1 + s2 + s3 + s4 + s5)) * (1 / 6);
          }
        }
        // Binary search for first tone >= want
        let hi = 0, bHi = byToneLen;
        while (hi < bHi) { const mid = (hi + bHi) >> 1; if (toneSorted[mid] < want) hi = mid + 1; else bHi = mid; }
        let lo = hi - 1, loOpen = lo >= 0, hiOpen = hi < byToneLen;
        while (loOpen || hiOpen) {
          const useLo = loOpen && (!hiOpen || want - toneSorted[lo] <= toneSorted[hi] - want);
          const g = byTone[useLo ? lo : hi];
          const miss = strokeTone[g] - want, toneCost = TONE_WEIGHT * miss * miss;
          if (toneCost >= bestScore) { if (useLo) loOpen = false; else hiOpen = false; continue; }
          const score = toneCost + (fastShape
            ? fastScoreOf(fastInk, fastSquare, fastGx, fastGy, s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, indices[g], softSquare, cellGx, cellGy, bestScore - toneCost)
            : shapeScoreAt(indices[g] * SUB, softTarget, shape, weight, bestScore - toneCost));
          if (score < bestScore) { bestScore = score; best = g; }
          if (useLo) loOpen = --lo >= 0; else hiOpen = ++hi < byToneLen;
        }
        if (keep !== undefined && keep !== best) {
          const miss = strokeTone[keep] - want;
          const kept = TONE_WEIGHT * miss * miss + (fastShape
            ? fastScoreOf(fastInk, fastSquare, fastGx, fastGy, s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, indices[keep], softSquare, cellGx, cellGy, bestScore + KEEP_MARGIN - TONE_WEIGHT * miss * miss)
            : shapeScoreAt(indices[keep] * SUB, softTarget, shape, weight, Infinity));
          if (kept <= bestScore + KEEP_MARGIN) best = keep;
        }
      } else if (ordered) {
        const up = firstAtLeast(want);
        const hi = up <= last ? sortedFill[up] : -1;
        let down = up <= last && sortedTone[up] === want ? up : up - 1;
        if (down >= 0) down = runStart(down);
        const lo = down >= 0 ? sortedFill[down] : -1;
        if (lo < 0) best = hi; else if (hi < 0 || hi === lo) best = lo;
        else best = (want - toneOf[lo]) / (toneOf[hi] - toneOf[lo]) > BAYER8[(r & 7) * 8 + (c & 7)] ? hi : lo;
        if (keep !== undefined && keep !== best && want > 0 && inFill[keep] && Math.abs(toneOf[keep] - want) <= keepTone) best = keep;
      } else {
        const up = firstAtLeast(want), down = up - 1;
        let bestDelta = Infinity;
        for (let side = 0; side < 2; side++) {
          const i = side === 0 ? (down >= 0 ? runStart(down) : -1) : (up <= last ? up : -1);
          if (i < 0) continue;
          const g = sortedFill[i], d = Math.abs(sortedTone[i] - want);
          if (d < bestDelta || (d === bestDelta && fillOrder[g] < fillOrder[best])) { bestDelta = d; best = g; }
        }
        if (keep !== undefined && keep !== best && want > 0 && inFill[keep] && Math.abs(toneOf[keep] - want) <= bestDelta + keepTone) best = keep;
      }
      picked[c] = best;
      if (diffuse) spreadError(target, columns, rows, c, r, want - (structured ? strokeTone : toneOf)[best], stride, baseMeans);
      if (colors && cellRgb) {
        const at = (rowBase + c) * 3;
        const v0 = cellRgb[at], v1 = cellRgb[at + 1], v2 = cellRgb[at + 2];
        colors[at] = Math.round(toPerceptual(v0 < 0 ? 0 : v0 > 1 ? 1 : v0) * 255);
        colors[at + 1] = Math.round(toPerceptual(v1 < 0 ? 0 : v1 > 1 ? 1 : v1) * 255);
        colors[at + 2] = Math.round(toPerceptual(v2 < 0 ? 0 : v2 > 1 ? 1 : v2) * 255);
      }
    }
    let line = '';
    for (let c = 0; c < columns; c++) line += glyphs[picked[c]];
    out[r] = line;
  }
  return { out, colors };
}

/** Each cell's mean over its `stride` parts. */
function cellMeans(target: Float32Array, stride: number): Float32Array {
  const out = new Float32Array(target.length / stride);
  for (let i = 0; i < out.length; i++) { let sum = 0; for (let k = 0; k < stride; k++) sum += target[i * stride + k]; out[i] = sum / stride; }
  return out;
}

/** Each cell pushed away from the mean of its eight neighbours by `amount` (edges replicated), kept in 0–1. */
function edgeSharpened(cells: Float32Array, columns: number, rows: number, amount: number): Float32Array {
  if (!amount) return cells;
  const out = new Float32Array(cells.length);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const y = r + dy < 0 ? 0 : r + dy >= rows ? rows - 1 : r + dy;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = c + dx < 0 ? 0 : c + dx >= columns ? columns - 1 : c + dx;
        sum += cells[y * columns + x];
      }
    }
    const t = cells[r * columns + c], v = t + amount * (t - sum / 8);
    out[r * columns + c] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

/** The 1st and 99th percentile tones (on a 256-step histogram), or the full range for a nearly flat picture. @internal */
export function levelsOf(tones: Float32Array): [number, number] {
  let lo = 0, hi = 1;
  const hist = new Uint32Array(256);
  for (let i = 0; i < tones.length; i++) hist[(tones[i] * 255 + 0.5) | 0]++;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= tones.length * 0.01) { lo = v / 255; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= tones.length * 0.01) { hi = v / 255; break; } }
  if (hi - lo < 0.05) { lo = 0; hi = 1; }
  return [lo, hi];
}

/** The glyphs a grid may use and their tones, as the CPU and GPU matchers both read them. @internal */
export function prepareMatch(options: AsciiGridOptions, mode: 'shape' | 'tone') {
  const { mean } = glyphTable(options.glyphs);
  const resolved = resolveCharset(options.charset);
  const pool = splitCells(resolved || GLYPH_CHARS);
  const known = pool.filter(char => GLYPH_CHARS.includes(char));
  const hasNonAscii = known.length < pool.length;
  const glyphs = [...new Set(hasNonAscii ? pool : (mode === 'shape' ? (known.length >= 2 ? known : GLYPH_CHARS.split('')) : pool))];
  const indices = glyphs.map(char => GLYPH_CHARS.indexOf(char));
  const allKnown = indices.every(i => i >= 0);
  const sharpness = finite(options.sharpness, 1.8, 1, 4);
  const shapeMode = mode === 'shape' && allKnown;
  // Flat cells, with no structure inside, take a fill character by tone; only cells with an edge or a stroke are matched by
  // shape. The fill ramp is the classic one, kept to the characters the charset allows.
  const fillSet = FILL_ALL === 'all' ? null : FILL_ALL === 'symbols' ? FILL_SYMBOLS : FILL;
  const fill = shapeMode && fillSet ? glyphs.map((_, g) => g).filter(g => fillSet.includes(glyphs[g])) : glyphs.map((_, g) => g);
  if (fill.length < 2) fill.splice(0, fill.length, ...glyphs.map((_, g) => g));
  // Every glyph's tone on the target's 0–1 scale: its ink as a share of the densest fill character's. A ramp with characters
  // the table does not know keeps the given order, evenly spaced. The tone scale is the classic fill ramp's (its densest is
  // @), whichever characters fill flat cells.
  const ramp = shapeMode ? glyphs.map((_, g) => g).filter(g => FILL.includes(glyphs[g])) : fill;
  const fillTop = Math.max(...(ramp.length ? ramp : fill).map(g => (allKnown ? mean[indices[g]] : 0)), 1e-6) * (shapeMode ? INK_SCALE : 1);
  const toneOf = indices.map((index, g) => (allKnown ? mean[index] / fillTop : g / Math.max(1, glyphs.length - 1)));
  // Cells with a stroke in them weigh tone on the unstretched scale (INK_SCALE fills flat areas fuller; on a stroke it would
  // trade the stroke's shape for ink).
  const strokeTone = toneOf.map(t => t * (shapeMode ? INK_SCALE ** STROKE_LIFT : 1));
  return { glyphs, indices: Int32Array.from(indices), toneOf: Float64Array.from(toneOf), strokeTone: Float64Array.from(strokeTone), fill: Int32Array.from(fill), shapeMode, sharpness };
}

/** The matching constants as tuned, for the GPU matcher. @internal */
export const matchConstants = () => ({ toneContrast: TONE_CONTRAST, toneEdge: TONE_EDGE, toneKeep: TONE_KEEP, structure: STRUCTURE, soften: SOFTEN, toneWeight: TONE_WEIGHT, shiftCost: SHIFT_COST, keepMargin: KEEP_MARGIN, keepTone: KEEP_TONE, extraInk: EXTRA_INK, shapeGamma: SHAPE_GAMMA, edgeCut: EDGE_CUT, gradWeight: GRAD_WEIGHT });
/** The glyph tables, for the GPU matcher. @internal */
export const glyphTables = (glyphs?: AsciiGlyphs | null) => { const t = glyphTable(glyphs); return { weight: t.weight, shifted: shiftedTable(t) }; };

/** The grid size and tone settings an options object asks for, read the same way by every matcher. @internal */
export function gridParams(options: AsciiGridOptions, width: number, height: number) {
  const resolved = resolveCharset(options.charset);
  const defaultAspect = resolved && isWideCharset(resolved) ? 1 : GLYPH_CELL_ASPECT;
  const cellAspect = finite(options.cellAspect, defaultAspect, 0.25, 8);
  const columns = Math.round(finite(options.columns ?? options.cols, 80, 1, 2000));
  const rows = Math.round(finite(options.rows, Math.max(1, Math.round(columns * (height / width) / cellAspect)), 1, 2000));
  const light = options.background === 'light';
  const mode: 'shape' | 'tone' = options.mode === 'tone' ? 'tone' : 'shape';
  const contrast = finite(options.contrast, 1, 0, 3), brightness = finite(options.brightness, 0, -1, 1), gamma = finite(options.gamma, 1, 0.1, 5);
  const dither = options.dither ?? 'diffuse';
  const oklabDither: DitherAlgorithm | null = typeof dither === 'string' && OKLAB_DITHER_SET.has(dither) ? dither as DitherAlgorithm : null;
  const diffuse = !oklabDither && (dither === true || dither === 'diffuse');
  const ordered = !oklabDither && dither === 'ordered';
  return { columns, rows, cellAspect, light, mode, contrast, brightness, gamma, diffuse, ordered, oklabDither, wantColor: !!options.color };
}

function normalizeHex6(raw: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/**
 * Resolves a headless `palette` option across custom `#hex[]`, comma-separated `#hex`, single `#hex`,
 * `SHADER_PALETTES`, `PALETTES`, and `STUDIO_PALETTES`. Returns `null` when omitted or empty. @internal
 */
export function resolveHeadlessDitherPalette(
  palette: string | readonly string[] | null | undefined,
): { palette: string; colors: string[] } | null {
  if (palette == null) return null;
  if (Array.isArray(palette)) {
    const parsed = palette.map(c => (typeof c === 'string' ? normalizeHex6(c) : null)).filter((c): c is string => c !== null);
    return parsed.length >= 2 ? { palette: 'custom', colors: parsed } : null;
  }
  if (typeof palette !== 'string') return null;
  const raw = palette.trim();
  if (!raw) return null;
  if (raw.includes(',')) {
    const parsed = raw.split(',').map(normalizeHex6).filter((c): c is string => c !== null);
    if (parsed.length >= 2) return { palette: 'custom', colors: parsed };
  }
  const singleHex = normalizeHex6(raw);
  if (singleHex) {
    const stops = singleColorToFiveStops(singleHex);
    if (stops) return { palette: 'custom', colors: stops };
  }
  const lower = raw.toLowerCase();
  for (const key of [raw, lower]) {
    if (Object.prototype.hasOwnProperty.call(SHADER_PALETTES, key) || Object.prototype.hasOwnProperty.call(PALETTES, key)) {
      const stops = resolveShaderPalette(key);
      if (stops && stops.length >= 2) return { palette: 'custom', colors: stops };
    }
  }
  for (const key of [raw, lower]) {
    if (Object.prototype.hasOwnProperty.call(STUDIO_PALETTES, key)) {
      return { palette: key, colors: [] };
    }
  }
  const fallbackStops = resolveShaderPalette(raw);
  if (fallbackStops && fallbackStops.length >= 2) {
    return { palette: 'custom', colors: fallbackStops };
  }
  return null;
}

function grayscaleRampHex(steps: number): string[] {
  const n = Math.max(2, Math.min(8, Math.round(steps)));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const v = Math.round((i / (n - 1)) * 255).toString(16).padStart(2, '0');
    out.push(`#${v}${v}${v}`);
  }
  return out;
}

/** Downsamples (or copies) `pixels` to `dw × dh` RGBA and runs perceptual OKLab `ditherPixels()` in-place. */
function preDitherOklab(
  pixels: AsciiPixels,
  dw: number,
  dh: number,
  algorithm: DitherAlgorithm,
  light: boolean,
  pal: { palette: string; colors: string[] },
  amount = 1,
): AsciiPixels {
  const { width, height, data } = pixels;
  const channels = pixels.channels ?? 4;
  const rgba = new Uint8ClampedArray(dw * dh * 4);
  const ground = light ? 255 : 0;
  if (dw === width && dh === height) {
    for (let i = 0, n = width * height; i < n; i++) {
      const si = i * channels, di = i * 4;
      let r = data[si] & 255;
      let g = channels >= 3 ? data[si + 1] & 255 : r;
      let b = channels >= 3 ? data[si + 2] & 255 : r;
      const a = channels === 4 ? data[si + 3] & 255 : 255;
      if (a < 255) {
        const k = a / 255, inv = 1 - k;
        r = Math.round(r * k + ground * inv);
        g = Math.round(g * k + ground * inv);
        b = Math.round(b * k + ground * inv);
      }
      rgba[di] = r; rgba[di + 1] = g; rgba[di + 2] = b; rgba[di + 3] = 255;
    }
  } else {
    for (let y = 0; y < dh; y++) {
      const y0 = Math.floor((y * height) / dh), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / dh));
      for (let x = 0; x < dw; x++) {
        const x0 = Math.floor((x * width) / dw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / dw));
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const si = (py * width + px) * channels;
            let r = data[si] & 255;
            let g = channels >= 3 ? data[si + 1] & 255 : r;
            let b = channels >= 3 ? data[si + 2] & 255 : r;
            if (channels === 4) {
              const a = data[si + 3] & 255;
              if (a < 255) {
                const k = a / 255, inv = 1 - k;
                r = r * k + ground * inv; g = g * k + ground * inv; b = b * k + ground * inv;
              }
            }
            sr += r; sg += g; sb += b; cnt++;
          }
        }
        const di = (y * dw + x) * 4;
        rgba[di] = Math.round(sr / cnt);
        rgba[di + 1] = Math.round(sg / cnt);
        rgba[di + 2] = Math.round(sb / cnt);
        rgba[di + 3] = 255;
      }
    }
  }
  ditherPixels(rgba, dw, dh, {
    algorithm,
    palette: pal.palette,
    colors: pal.colors,
    colorSpace: 'oklab',
    linear: true,
    serpentine: true,
    amount,
    threshold: 0.5,
    scale: 1,
    motion: 'none',
    speed: 0,
  });
  return { data: rgba, width: dw, height: dh, channels: 4 };
}

function quantizeCellColorsOklab(
  colors: Uint8Array,
  columns: number,
  rows: number,
  algorithm: DitherAlgorithm,
  pal: { palette: string; colors: string[] },
  amount: number,
): void {
  const n = columns * rows;
  const cellRgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    cellRgba[i * 4] = colors[i * 3];
    cellRgba[i * 4 + 1] = colors[i * 3 + 1];
    cellRgba[i * 4 + 2] = colors[i * 3 + 2];
    cellRgba[i * 4 + 3] = 255;
  }
  ditherPixels(cellRgba, columns, rows, {
    algorithm,
    palette: pal.palette,
    colors: pal.colors,
    colorSpace: 'oklab',
    linear: true,
    serpentine: true,
    amount,
    threshold: 0.5,
    scale: 1,
    motion: 'none',
    speed: 0,
  });
  for (let i = 0; i < n; i++) {
    colors[i * 3] = cellRgba[i * 4];
    colors[i * 3 + 1] = cellRgba[i * 4 + 1];
    colors[i * 3 + 2] = cellRgba[i * 4 + 2];
  }
}

/**
 * Converts pixels to a grid of characters. Pure, synchronous and deterministic; a 1920×1080 picture at 160 columns takes about
 * 25 ms on one core.
 * @experimental The characters chosen for a given input may improve in a minor release; see STABILITY.md.
 */
export function toAsciiGrid(pixels: AsciiPixels, options: AsciiGridOptions = {}): AsciiGrid {
  const { width: origW, height: origH, data: origData } = pixels;
  const origChannels = pixels.channels ?? 4;
  if (!(origW > 0 && origH > 0) || origData.length < origW * origH * origChannels) throw new Error('toAsciiGrid needs width × height × channels pixel values.');
  const { columns, rows, cellAspect, light, mode, contrast, brightness, gamma, diffuse, ordered, oklabDither, wantColor } = gridParams(options, origW, origH);

  // When `mode === 'shape'` and `charset` resolves to `'kanji'` or `'katakana'`, delegate to measured 3×5 Unicode shape matching.
  const rawCharsetKey = typeof options.charset === 'string' ? options.charset.trim().toLowerCase() : '';
  const resolvedCharset = resolveCharset(options.charset);
  const unicodePreset: 'kanji' | 'katakana' | null =
    mode === 'shape' && !options.matcher
      ? (rawCharsetKey === 'kanji' || resolvedCharset === CHARACTER_SETS.kanji.chars
          ? 'kanji'
          : rawCharsetKey === 'katakana' || resolvedCharset === CHARACTER_SETS.katakana.chars
            ? 'katakana'
            : null)
      : null;

  const explicitPal = resolveHeadlessDitherPalette(options.palette);
  let effectiveOklabAlgo: DitherAlgorithm | null = oklabDither;
  let effectiveOklabAmount = 1;
  let effectiveOklabPal: { palette: string; colors: string[] } | null = null;

  if (oklabDither) {
    if (explicitPal) {
      effectiveOklabPal = explicitPal;
    } else if (!wantColor) {
      const csLen = resolvedCharset ? splitCells(resolvedCharset).length : 8;
      effectiveOklabPal = { palette: 'custom', colors: grayscaleRampHex(Math.min(8, Math.max(2, csLen))) };
    } else {
      effectiveOklabPal = { palette: 'original', colors: [] };
    }
  } else if (explicitPal) {
    effectiveOklabPal = explicitPal;
    if (ordered) {
      effectiveOklabAlgo = 'bayer8';
      effectiveOklabAmount = 1;
    } else if (options.dither === 'diffuse' || options.dither === true) {
      effectiveOklabAlgo = 'floyd-steinberg';
      effectiveOklabAmount = 1;
    } else {
      // Non-dithered palette quantization (or default when palette is passed without explicit dither).
      effectiveOklabAlgo = 'bayer8';
      effectiveOklabAmount = 0;
    }
  }

  let src = pixels;
  if (effectiveOklabAlgo && effectiveOklabPal) {
    const dw = mode === 'tone' ? columns : Math.min(origW, columns * GLYPH_COLS);
    const dh = mode === 'tone' ? rows : Math.min(origH, rows * GLYPH_ROWS);
    src = preDitherOklab(pixels, dw, dh, effectiveOklabAlgo, light, effectiveOklabPal, effectiveOklabAmount);
  }

  const suppressCellDither = !!oklabDither || (!!explicitPal && effectiveOklabAmount > 0);

  if (unicodePreset) {
    const result = toUnicodeShapeGrid(src, {
      preset: unicodePreset,
      columns,
      rows,
      cellAspect,
      background: light ? 'light' : 'dark',
      levels: options.levels,
      contrast,
      brightness,
      gamma,
      sharpness: options.sharpness,
      dither: suppressCellDither ? false : ordered ? 'ordered' : diffuse ? 'diffuse' : false,
      previous: options.previous,
      color: wantColor,
    });
    if (effectiveOklabAlgo && effectiveOklabPal && result.colors) {
      quantizeCellColorsOklab(result.colors, columns, rows, effectiveOklabAlgo, effectiveOklabPal, effectiveOklabAmount);
    }
    return result;
  }

  const { width, height, data } = src;
  const channels = src.channels ?? 4;

  // Each pixel as linear light, transparent pixels showing the ground the text sits on.
  const ground = light ? 1 : 0;
  const pixel = (i: number, out: Float32Array) => {
    let r: number, g: number, b: number;
    if (channels === 1) r = g = b = TO_LINEAR[data[i] & 255];
    else { r = TO_LINEAR[data[i] & 255]; g = TO_LINEAR[data[i + 1] & 255]; b = TO_LINEAR[data[i + 2] & 255]; }
    if (channels === 4) { const a = (data[i + 3] & 255) / 255; r = r * a + ground * (1 - a); g = g * a + ground * (1 - a); b = b * a + ground * (1 - a); }
    out[0] = r; out[1] = g; out[2] = b;
  };
  // Average light per sub-cell (and colour per cell). Shrinking, as is usual, every pixel is added to the sub-cell it falls in,
  // in one pass; enlarging (sub-cells under a pixel) reads boxes from summed-area tables instead.
  const cw = width / columns, ch = height / rows, sw = cw / GLYPH_COLS, sh = ch / GLYPH_ROWS;
  // Tone mode with a pixel a cell (imageToAsciiGrid draws the frame down to that) works a cell at a time: every part of a cell
  // would hold the same value, so levels, targets and dithering come out the same with one value a cell, for a fifteenth of
  // the work.
  // The same for a few whole pixels a cell (imageToAsciiGrid draws tone mode down to 2 by 2): each cell averages its block.
  const kx = width / columns, ky = height / rows;
  const blocks = Number.isInteger(kx) && Number.isInteger(ky) && kx <= 4 && ky <= 4 && (mode === 'tone' || (kx === 1 && ky === 1));
  const cellLevel = mode === 'tone' && blocks, stride = cellLevel ? 1 : SUB;
  const tones = new Float32Array(columns * rows * stride), cellRgb = wantColor ? new Float32Array(columns * rows * 3) : null;
  const rgb = new Float32Array(3);
  if (blocks) {
    // A frame the browser drew down to the grid, at one pixel a cell or a small whole block: each cell is its block's light,
    // in every part of it.
    const n = kx * ky;
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      let red = 0, green = 0, blue = 0;
      for (let y = 0; y < ky; y++) for (let x = 0; x < kx; x++) { pixel(((r * ky + y) * width + c * kx + x) * channels, rgb); red += rgb[0]; green += rgb[1]; blue += rgb[2]; }
      red /= n; green /= n; blue /= n;
      const v = toPerceptual(clamp01(0.2126 * red + 0.7152 * green + 0.0722 * blue)), base = (r * columns + c) * stride;
      for (let k = 0; k < stride; k++) tones[base + k] = v;
      if (cellRgb) { const at = (r * columns + c) * 3; cellRgb[at] = red; cellRgb[at + 1] = green; cellRgb[at + 2] = blue; }
    }
  } else if (sw >= 1 && sh >= 1) {
    const counts = new Float32Array(tones.length), cellCounts = cellRgb ? new Float32Array(columns * rows) : null;
    const subX = new Int32Array(width), subY = new Int32Array(height);
    for (let x = 0; x < width; x++) subX[x] = Math.min(columns * GLYPH_COLS - 1, Math.floor(x / sw));
    for (let y = 0; y < height; y++) subY[y] = Math.min(rows * GLYPH_ROWS - 1, Math.floor(y / sh));
    // Where each pixel column lands: its sub-cell's offset within the row of cells.
    const colAt = new Int32Array(width), colCell = new Int32Array(width);
    for (let x = 0; x < width; x++) { const sx = subX[x], c = (sx / GLYPH_COLS) | 0; colAt[x] = c * SUB + (sx - c * GLYPH_COLS); colCell[x] = c; }
    // Sub-cells four or more pixels across are averaged from every second pixel each way: a quarter of the reads, the same picture.
    const step = Math.max(1, Math.floor(Math.min(sw, sh) / 2));
    sampleShrink(data, width, height, channels, ground, columns, step, subY, colAt, colCell, tones, counts, cellRgb, cellCounts);
    finishTones(tones, counts);
    if (cellRgb) for (let i = 0; i < cellRgb.length; i++) cellRgb[i] /= Math.max(1, cellCounts![(i / 3) | 0]);
  } else {
    const W = width + 1, tables = Array.from({ length: cellRgb ? 4 : 1 }, () => new Float64Array(W * (height + 1)));
    const rows4 = new Float64Array(4);
    for (let y = 0; y < height; y++) {
      rows4.fill(0);
      for (let x = 0; x < width; x++) {
        pixel((y * width + x) * channels, rgb);
        const at = (y + 1) * W + x + 1, values = [0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2], rgb[0], rgb[1], rgb[2]];
        for (let t = 0; t < tables.length; t++) { rows4[t] += values[t]; tables[t][at] = tables[t][at - W] + rows4[t]; }
      }
    }
    const box = (table: Float64Array, x0: number, y0: number, x1: number, y1: number) => {
      let a = Math.floor(x0), b = Math.floor(y0), c = Math.ceil(x1), d = Math.ceil(y1);
      a = Math.max(0, Math.min(width - 1, a)); b = Math.max(0, Math.min(height - 1, b));
      c = Math.max(a + 1, Math.min(width, c)); d = Math.max(b + 1, Math.min(height, d));
      return (table[d * W + c] - table[b * W + c] - table[d * W + a] + table[b * W + a]) / ((c - a) * (d - b));
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const base = (r * columns + c) * SUB;
      for (let sy = 0; sy < GLYPH_ROWS; sy++) for (let sx = 0; sx < GLYPH_COLS; sx++) {
        const x0 = c * cw + sx * sw, y0 = r * ch + sy * sh;
        tones[base + sy * GLYPH_COLS + sx] = toPerceptual(clamp01(box(tables[0], x0, y0, x0 + sw, y0 + sh)));
      }
      if (cellRgb) for (let k = 0; k < 3; k++) cellRgb[(r * columns + c) * 3 + k] = box(tables[k + 1], c * cw, r * ch, (c + 1) * cw, (r + 1) * ch);
    }
  }
  const [lo, hi] = options.levels === 'none' ? [0, 1] : levelsOf(tones);
  // What each sub-cell asks for, 0–1: light on dark wants ink where the picture is bright, dark on light where it is dark.
  const glyphTableNow = glyphTable(options.glyphs), { shape, weight } = glyphTableNow;
  const cache = getPreparedMatchCache(glyphTableNow, options.charset, mode);
  const { glyphs, indices, toneOf, strokeTone, fill, shapeMode } = cache;
  const sharpness = finite(options.sharpness, 1.8, 1, 4);
  const target = new Float32Array(tones.length), sharpen = poweredTable(sharpness);
  // Matched as seen: a share of the densest fill character's light, on the perceptual scale. (Matching in linear light scored
  // worse and looked too sparse: small glyphs on a screen are read, not averaged.)
  // Tone mode only ever reads a cell's average, so it works a cell at a time, with edges sharpened.
  const toneCells = !shapeMode;
  fillTargets(tones, target, lo, hi, toneCells ? contrast * TONE_CONTRAST : contrast, brightness, toneCells ? gamma : gamma * SHAPE_GAMMA, light);
  if (options.matcher && shapeMode) return matchedGrid(options.matcher, tones, stride, lo, hi, contrast, brightness, gamma, light, glyphTableNow, indices, columns, rows, cellRgb, cellAspect);
  // Skip post-dither unsharp masking (`edgeSharpened`) in tone mode when OKLab pre-dithering already shaped pixel contrast.
  const cells = toneCells
    ? (oklabDither || (explicitPal && effectiveOklabAmount > 0)
        ? (stride === 1 ? target : cellMeans(target, stride))
        : edgeSharpened(stride === 1 ? target : cellMeans(target, stride), columns, rows, TONE_EDGE))
    : target;
  const { out, colors } = matchCells({
    columns, rows, target: cells, glyphs, indices, shape, weight, table: glyphTableNow, toneOf, strokeTone, fill, shapeMode, sharpness, sharpen,
    diffuse: suppressCellDither ? false : diffuse,
    ordered: suppressCellDither ? false : ordered,
    previous: options.previous && options.previous.columns === columns && options.previous.rows === rows ? options.previous.lines : null,
    cellRgb: wantColor ? cellRgb : null, stride: toneCells ? 1 : stride, cache,
  });
  // When an OKLab dither algorithm or palette was requested with `color: true`, quantize per-cell colors in OKLab
  // so sub-cell averaging does not wash out the palette on `grid.colors`.
  if (effectiveOklabAlgo && effectiveOklabPal && colors && (mode === 'shape' || explicitPal)) {
    quantizeCellColorsOklab(colors, columns, rows, effectiveOklabAlgo, effectiveOklabPal, effectiveOklabAmount);
  }
  return { columns, rows, lines: out, colors, background: light ? 'light' : 'dark', cellAspect };
}

/** Shape mode through a given matcher: targets without the built-in matcher's tone curve (a learned matcher brings its own). */
function matchedGrid(matcher: AsciiMatcher, tones: Float32Array, stride: number, lo: number, hi: number, contrast: number, brightness: number, gamma: number, light: boolean,
  table: GlyphTable, indices: Int32Array, columns: number, rows: number, cellRgb: Float32Array | null, cellAspect: number): AsciiGrid {
  const cells = columns * rows, target = new Float32Array(cells * SUB);
  if (stride === SUB) fillTargets(tones, target, lo, hi, contrast, brightness, gamma, light);
  else {
    const one = new Float32Array(cells);
    fillTargets(tones, one, lo, hi, contrast, brightness, gamma, light);
    for (let i = 0; i < cells; i++) target.fill(one[i], i * SUB, i * SUB + SUB);
  }
  const allowed = Int32Array.from(new Set(indices));
  const picks = matcher.pick({ columns, rows, target, coverage: table.coverage, ink: table.mean, allowed });
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) { let line = ''; for (let c = 0; c < columns; c++) line += GLYPH_CHARS[picks[r * columns + c]]; lines.push(line); }
  let colors: Uint8Array | null = null;
  if (cellRgb) {
    colors = new Uint8Array(cells * 3);
    for (let i = 0; i < cellRgb.length; i++) { const v = cellRgb[i]; colors[i] = Math.round(toPerceptual(v < 0 ? 0 : v > 1 ? 1 : v) * 255); }
  }
  return { columns, rows, lines, colors, background: light ? 'light' : 'dark', cellAspect };
}
