import type { AsciiGrid } from './grid';
import { OCTANT_MAP } from './blocks';
import { graphemes, graphemeWidth } from '../diagram/width';

/* A grid as plain text, terminal colour, SVG or HTML. All strings, no DOM. */

/** The grid as plain text, rows joined by newlines. */
export function gridToText(grid: AsciiGrid): string {
  return grid.lines.join('\n');
}

// A row's characters, one per cell: grapheme clusters, so sextants, octants and multi-codepoint emoji count as one cell.
const PLAIN_ASCII = /^[\x20-\x7e]*$/;
const cellsOf = (line: string) => (PLAIN_ASCII.test(line) ? line.split('') : graphemes(line));

export interface AnsiOptions {
  /** 'truecolor' (24-bit, default when the grid has colours), '256', or false for none. */
  color?: 'truecolor' | '256' | false;
}

const CUBE_VALS = [0, 95, 135, 175, 215, 255];
const FMT_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; FMT_LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function rgbToOklab3(r8: number, g8: number, b8: number): [number, number, number] {
  const r = FMT_LIN[r8 & 255], g = FMT_LIN[g8 & 255], b = FMT_LIN[b8 & 255];
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}
// Precompute exact OKLab coordinates for xterm-256 palette (indices 16..255: 6x6x6 cube + 24-step grey ramp)
const XTERM_LAB = new Float32Array(240 * 3);
for (let ri = 0; ri < 6; ri++) for (let gi = 0; gi < 6; gi++) for (let bi = 0; bi < 6; bi++) {
  const idx = ri * 36 + gi * 6 + bi;
  const [L, a, b] = rgbToOklab3(CUBE_VALS[ri], CUBE_VALS[gi], CUBE_VALS[bi]);
  XTERM_LAB[idx * 3] = L; XTERM_LAB[idx * 3 + 1] = a; XTERM_LAB[idx * 3 + 2] = b;
}
for (let k = 0; k < 24; k++) {
  const v = 8 + k * 10;
  const idx = 216 + k;
  const [L, a, b] = rgbToOklab3(v, v, v);
  XTERM_LAB[idx * 3] = L; XTERM_LAB[idx * 3 + 1] = a; XTERM_LAB[idx * 3 + 2] = b;
}
const cubeFloor = (v: number) => (v < 95 ? 0 : v < 135 ? 1 : v < 175 ? 2 : v < 215 ? 3 : v < 255 ? 4 : 5);
/** Perceptual OKLab nearest xterm-256 index across both the 6×6×6 color cube AND 24-step grayscale ramp. */
function nearestAnsi256(r: number, g: number, b: number): number {
  const [L, A, B] = rgbToOklab3(r, g, b);
  const r0 = cubeFloor(r), g0 = cubeFloor(g), b0 = cubeFloor(b);
  const r1 = Math.min(5, r0 + 1), g1 = Math.min(5, g0 + 1), b1 = Math.min(5, b0 + 1);
  let bestIdx = 0;
  let bestD = Infinity;
  // Check bounding 2×2×2 corners in the 6×6×6 color cube
  for (let dr = 0; dr <= (r1 > r0 ? 1 : 0); dr++) {
    const ri = dr ? r1 : r0;
    for (let dg = 0; dg <= (g1 > g0 ? 1 : 0); dg++) {
      const gi = dg ? g1 : g0;
      for (let db = 0; db <= (b1 > b0 ? 1 : 0); db++) {
        const bi = db ? b1 : b0;
        const idx = ri * 36 + gi * 6 + bi;
        const dL = L - XTERM_LAB[idx * 3], dA = A - XTERM_LAB[idx * 3 + 1], dB = B - XTERM_LAB[idx * 3 + 2];
        const d = dL * dL + dA * dA + dB * dB;
        if (d < bestD) { bestD = d; bestIdx = idx; }
      }
    }
  }
  // Check nearest 3 stops in the 24-step grayscale ramp (indices 232..255)
  const grayAvg = (r + g + b) / 3;
  const gk = Math.max(0, Math.min(23, Math.round((grayAvg - 8) / 10)));
  for (let dk = -1; dk <= 1; dk++) {
    const k = gk + dk;
    if (k < 0 || k > 23) continue;
    const idx = 216 + k;
    const dL = L - XTERM_LAB[idx * 3], dA = A - XTERM_LAB[idx * 3 + 1], dB = B - XTERM_LAB[idx * 3 + 2];
    const d = dL * dL + dA * dA + dB * dB;
    if (d < bestD) { bestD = d; bestIdx = idx; }
  }
  return 16 + bestIdx;
}
const ansi = (mode: 'truecolor' | '256', colors: Uint8Array, at: number, layer: 38 | 48) => mode === 'truecolor'
  ? `${layer};2;${colors[at]};${colors[at + 1]};${colors[at + 2]}`
  : `${layer};5;${nearestAnsi256(colors[at], colors[at + 1], colors[at + 2])}`;

/**
 * The grid for a terminal: each run of one colour opened once, the colour reset at the end of every row. A grid with
 * `backgrounds` (`toBlockGrid` with `color`) sets each cell's background too.
 */
export function gridToAnsi(grid: AsciiGrid, options: AnsiOptions = {}): string {
  const backs = grid.backgrounds ?? null, colors = grid.colors, alpha = grid.alpha ?? null;
  const mode = options.color === undefined ? (colors || backs ? 'truecolor' : false) : options.color;
  if (!mode || (!colors && !backs)) return gridToText(grid);
  const cols = grid.columns, rowCount = grid.lines.length;
  const linesOut = new Array<string>(rowCount);
  for (let r = 0; r < rowCount; r++) {
    const line = grid.lines[r];
    const ascii = PLAIN_ASCII.test(line);
    const cells = ascii ? null : graphemes(line);
    const len = cells ? cells.length : line.length;
    // Wide-column mode: when a row from AsciiCanvas packs double-width CJK/emoji into fewer graphemes than `cols`.
    const wideStep = !ascii && len < cols;
    let out = '', open = '', col = 0;
    const rowOff = r * cols;
    for (let c = 0; c < len; c++) {
      const ch = cells ? cells[c] : line[c];
      const cellCol = wideStep ? col : c;
      const step = wideStep ? Math.max(1, graphemeWidth(ch)) : 1;
      col += step;
      // Without backgrounds a space shows nothing, so the colour is left as it is across it.
      if (!backs && ch === ' ') { out += ch; continue; }
      const clampedCol = cellCol < cols ? cellCol : cols - 1;
      const cellIdx = rowOff + clampedCol, at = cellIdx * 3;
      // Where the picture does not cover a cell, the terminal's own background shows: all of it, or around the glyph.
      const cover = alpha ? alpha[cellIdx] : 255;
      let code: string;
      if (cover === 0) code = '0';
      else if (cover < 255) code = `49;${colors ? ansi(mode, colors, at, 38) : '39'}`;
      else if (colors && backs) code = `${ansi(mode, colors, at, 38)};${ansi(mode, backs, at, 48)}`;
      else if (colors) code = ansi(mode, colors, at, 38);
      else code = ansi(mode, backs!, at, 48);
      if (code !== open && !(code === '0' && open === '')) { out += `\x1b[${code}m`; open = code; }
      out += ch;
    }
    linesOut[r] = open && open !== '0' ? `${out}\x1b[0m` : out;
  }
  return linesOut.join('\n');
}

const XML_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const XML_TEST = /[&<>"']/;
const XML_RE = /[&<>"']/g;
const escapeXml = (text: string) => (XML_TEST.test(text) ? text.replace(XML_RE, ch => XML_MAP[ch]) : text);
const HEX2 = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const hex = (colors: Uint8Array, at: number) => `#${HEX2[colors[at]]}${HEX2[colors[at + 1]]}${HEX2[colors[at + 2]]}`;

export interface MarkupOptions {
  /** CSS font family. Default a monospace stack. */
  fontFamily?: string;
  /** Font size in px. Default 12. */
  fontSize?: number;
  /** Line height as a multiple of the font size. Default 1 (characters touch, as the grid was measured). */
  lineHeight?: number;
  /** Ink when the grid has no colours, or with `color: false`. Default: light on a dark grid, dark on a light one. */
  ink?: string;
  /** A background fill; omit for transparent. */
  background?: string;
  /** Use the grid's per-cell colours (and backgrounds) when it has them. Default true. */
  color?: boolean;
  /**
   * SVG: ink and background where the reader prefers a dark scheme (`prefers-color-scheme`), so one file suits a README in
   * either theme. Used with uncoloured grids (or `color: false`).
   */
  dark?: { ink?: string; background?: string };
  /**
   * SVG: block elements (█ ▀ ▄ ▌ ▐, quadrants, sextants, eighths) and shades (░ ▒ ▓) drawn as exact shapes rather than as
   * text, so they tile without seams or gaps in any font. Default `'shapes'`; `'text'` keeps them as characters.
   */
  blocks?: 'shapes' | 'text';
  /** SVG: an accessible name (`<title>`). Without one the SVG is marked `aria-hidden`. */
  title?: string;
}

const FONT = "'JetBrains Mono', 'Fira Code', ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', 'Hiragino Sans', 'Noto Sans CJK JP', monospace";
const NO_COLOR = '';

// Block elements as rectangles in a cell 8 wide and 24 high (eighths across, eighths, thirds and quarters down), and shades
// as a whole cell at a coverage.
type Rect = [x0: number, x1: number, y0: number, y1: number];
const BLOCKS = new Map<string, { rects: Rect[]; alpha?: number }>();
{
  const add = (ch: string, rects: Rect[], alpha?: number) => BLOCKS.set(ch, { rects, alpha });
  add('█', [[0, 8, 0, 24]]);
  add('▀', [[0, 8, 0, 12]]); add('▄', [[0, 8, 12, 24]]); add('▌', [[0, 4, 0, 24]]); add('▐', [[4, 8, 0, 24]]);
  for (let k = 1; k <= 7; k++) add(String.fromCharCode(0x2580 + k), [[0, 8, 24 - 3 * k, 24]]); // ▁ … ▇ lower eighths
  for (let k = 1; k <= 7; k++) add(String.fromCharCode(0x2590 - k), [[0, k, 0, 24]]); // ▏ … ▉ left eighths
  add('▔', [[0, 8, 0, 3]]); add('▕', [[7, 8, 0, 24]]);
  add('░', [[0, 8, 0, 24]], 0.25); add('▒', [[0, 8, 0, 24]], 0.5); add('▓', [[0, 8, 0, 24]], 0.75);
  // Quadrants by bits: top-left 1, top-right 2, bottom-left 4, bottom-right 8.
  const QUAD = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█';
  const quarter: Rect[] = [[0, 4, 0, 12], [4, 8, 0, 12], [0, 4, 12, 24], [4, 8, 12, 24]];
  for (let bits = 1; bits < 16; bits++) if (!BLOCKS.has(QUAD[bits])) add(QUAD[bits], quarter.filter((_, i) => bits & (1 << i)));
  // Sextants (U+1FB00 …) by bits, rows top to bottom, left then right; four patterns are the blocks above.
  const sixth: Rect[] = [[0, 4, 0, 8], [4, 8, 0, 8], [0, 4, 8, 16], [4, 8, 8, 16], [0, 4, 16, 24], [4, 8, 16, 24]];
  let code = 0x1fb00;
  for (let bits = 1; bits < 63; bits++) if (bits !== 21 && bits !== 42) add(String.fromCodePoint(code++), sixth.filter((_, i) => bits & (1 << i)));
  // Unicode 16.0 Block Octants (2×4 solid blocks: U+1CD00..U+1CDE5 plus legacy quarter/eighth patterns).
  const eighth: Rect[] = [
    [0, 4, 0, 6], [4, 8, 0, 6],
    [0, 4, 6, 12], [4, 8, 6, 12],
    [0, 4, 12, 18], [4, 8, 12, 18],
    [0, 4, 18, 24], [4, 8, 18, 24],
  ];
  for (let bits = 1; bits < 255; bits++) {
    const ch = OCTANT_MAP[bits];
    if (!BLOCKS.has(ch)) add(ch, eighth.filter((_, i) => bits & (1 << i)));
  }
}

/** A block element, shade, sextant, or octant as rectangles in an 8 × 24 cell, with a coverage for shades; undefined for other characters. @internal */
export function blockShape(ch: string): { rects: readonly (readonly [number, number, number, number])[]; alpha?: number } | undefined {
  return BLOCKS.get(ch);
}

// 128-entry packed box-drawing table for U+2500..U+257F: 2 bits per arm [N, E, S, W] (0=none, 1=light, 2=heavy, 3=double).
// 0 denotes special characters (dashed lines, rounded arcs, diagonals) handled explicitly below.
const BOX_ARMS = [
  68,136,17,34,0,0,0,0,0,0,0,0,20,24,36,40,80,144,96,160,5,9,6,10,65,129,66,130,21,25,22,37,
  38,26,41,42,81,145,82,97,98,146,161,162,84,148,88,152,100,164,104,168,69,133,73,137,70,134,74,138,85,149,89,153,
  86,101,102,150,90,165,105,154,169,166,106,170,0,0,0,0,204,51,28,52,60,208,112,240,13,7,15,193,67,195,29,55,
  63,209,115,243,220,116,252,205,71,207,221,119,255,0,0,0,0,0,0,0,64,1,4,16,128,2,8,32,72,33,132,18,
];

/** Vector primitives describing a Unicode Box Drawing character (U+2500..U+257F) in unit cell coordinates [0..1, 0..1]. @internal */
export interface BoxDrawingShape {
  /** Line segments `[x0, y0, x1, y1, heavy]` in normalized [0..1] cell coordinates. */
  lines: [number, number, number, number, boolean][];
  /** Quadratic Bézier arcs `[x0, y0, cx, cy, x1, y1]` for rounded corners (`╭╮╯╰`). */
  arcs: [number, number, number, number, number, number][];
}

const BOX_SHAPES = new Map<number, BoxDrawingShape>();
/** Returns normalized [0..1] vector strokes for any Box Drawing character (`U+2500..U+257F`), or undefined otherwise. @internal */
export function boxDrawingShape(ch: string): BoxDrawingShape | undefined {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 0x2500 || code > 0x257f) return undefined;
  const cached = BOX_SHAPES.get(code);
  if (cached) return cached;
  const lines: [number, number, number, number, boolean][] = [];
  const arcs: [number, number, number, number, number, number][] = [];
  const idx = code - 0x2500;
  const packed = BOX_ARMS[idx];
  const d = 0.14; // double-line half-separation in unit cell
  if (packed > 0) {
    const N = packed & 3, E = (packed >> 2) & 3, S = (packed >> 4) & 3, W = (packed >> 6) & 3;
    const hasDblH = E === 3 || W === 3, hasDblV = N === 3 || S === 3;
    // Light / heavy arms
    if (N === 1 || N === 2) lines.push([0.5, 0, 0.5, hasDblH && !S ? 0.5 + d : 0.5, N === 2]);
    if (S === 1 || S === 2) lines.push([0.5, hasDblH && !N ? 0.5 - d : 0.5, 0.5, 1, S === 2]);
    if (W === 1 || W === 2) lines.push([0, 0.5, hasDblV && !E ? 0.5 + d : 0.5, 0.5, W === 2]);
    if (E === 1 || E === 2) lines.push([hasDblV && !W ? 0.5 - d : 0.5, 0.5, 1, 0.5, E === 2]);
    // Double arms (joined cleanly at outer/inner corners)
    if (N === 3) {
      lines.push([0.5 - d, 0, 0.5 - d, W === 3 ? 0.5 - d : W > 0 ? 0.5 : S === 3 ? 0.5 : E === 3 ? 0.5 + d : 0.5, false]);
      lines.push([0.5 + d, 0, 0.5 + d, E === 3 ? 0.5 - d : E > 0 ? 0.5 : S === 3 ? 0.5 : W === 3 ? 0.5 + d : 0.5, false]);
    }
    if (S === 3) {
      lines.push([0.5 - d, W === 3 ? 0.5 + d : W > 0 ? 0.5 : N === 3 ? 0.5 : E === 3 ? 0.5 - d : 0.5, 0.5 - d, 1, false]);
      lines.push([0.5 + d, E === 3 ? 0.5 + d : E > 0 ? 0.5 : N === 3 ? 0.5 : W === 3 ? 0.5 - d : 0.5, 0.5 + d, 1, false]);
    }
    if (W === 3) {
      lines.push([0, 0.5 - d, N === 3 ? 0.5 - d : N > 0 ? 0.5 : E === 3 ? 0.5 : S === 3 ? 0.5 + d : 0.5, 0.5 - d, false]);
      lines.push([0, 0.5 + d, S === 3 ? 0.5 - d : S > 0 ? 0.5 : E === 3 ? 0.5 : N === 3 ? 0.5 + d : 0.5, 0.5 + d, false]);
    }
    if (E === 3) {
      lines.push([N === 3 ? 0.5 + d : N > 0 ? 0.5 : W === 3 ? 0.5 : S === 3 ? 0.5 - d : 0.5, 0.5 - d, 1, 0.5 - d, false]);
      lines.push([S === 3 ? 0.5 + d : S > 0 ? 0.5 : W === 3 ? 0.5 : N === 3 ? 0.5 - d : 0.5, 0.5 + d, 1, 0.5 + d, false]);
    }
  } else if (code >= 0x2504 && code <= 0x250b) {
    // Triple & quadruple dash horizontal/vertical
    const heavy = (code & 1) === 1;
    const vert = (code & 2) !== 0;
    const dashes = code >= 0x2508 ? 4 : 3;
    const step = 1 / dashes;
    for (let k = 0; k < dashes; k++) {
      const a = k * step + step * 0.14, b = (k + 1) * step - step * 0.14;
      lines.push(vert ? [0.5, a, 0.5, b, heavy] : [a, 0.5, b, 0.5, heavy]);
    }
  } else if (code >= 0x254c && code <= 0x254f) {
    // Double dash horizontal/vertical
    const heavy = (code & 1) === 1;
    const vert = code >= 0x254e;
    for (let k = 0; k < 2; k++) {
      const a = k * 0.5 + 0.08, b = (k + 1) * 0.5 - 0.08;
      lines.push(vert ? [0.5, a, 0.5, b, heavy] : [a, 0.5, b, 0.5, heavy]);
    }
  } else if (code === 0x256d) arcs.push([1, 0.5, 0.5, 0.5, 0.5, 1]); // ╭
  else if (code === 0x256e) arcs.push([0, 0.5, 0.5, 0.5, 0.5, 1]);    // ╮
  else if (code === 0x256f) arcs.push([0, 0.5, 0.5, 0.5, 0.5, 0]);    // ╯
  else if (code === 0x2570) arcs.push([1, 0.5, 0.5, 0.5, 0.5, 0]);    // ╰
  else if (code === 0x2571) lines.push([1, 0, 0, 1, false]);          // ╱
  else if (code === 0x2572) lines.push([0, 0, 1, 1, false]);          // ╲
  else if (code === 0x2573) { lines.push([1, 0, 0, 1, false], [0, 0, 1, 1, false]); } // ╳
  const shape: BoxDrawingShape = { lines, arcs };
  BOX_SHAPES.set(code, shape);
  return shape;
}

const isBraille = (ch: string) => { const c = ch.codePointAt(0) ?? 0; return c >= 0x2800 && c <= 0x28ff; };
const isVectorShape = (ch: string) => BLOCKS.has(ch) || isBraille(ch) || !!boxDrawingShape(ch);
const BRAILLE_DOTS: readonly (readonly [number, number, number])[] = [
  [0x01, 0, 0], [0x02, 0, 1], [0x04, 0, 2], [0x40, 0, 3],
  [0x08, 1, 0], [0x10, 1, 1], [0x20, 1, 2], [0x80, 1, 3],
];

// Runs of cells that share colours, so markup stays a few spans per row rather than one per character.
function runs(grid: AsciiGrid, r: number, useColor: boolean, skip?: (ch: string) => boolean) {
  const line = grid.lines[r];
  const ascii = PLAIN_ASCII.test(line);
  const cells = ascii ? null : graphemes(line);
  const len = cells ? cells.length : line.length;
  const wideStep = !ascii && len < grid.columns;
  const out: { text: string; color: string; back: string }[] = [];
  const colors = useColor ? grid.colors : null, backs = useColor ? grid.backgrounds ?? null : null, alpha = grid.alpha ?? null;
  const rowOff = r * grid.columns;
  let col = 0;
  for (let c = 0; c < len; c++) {
    let ch = cells ? cells[c] : line[c];
    const cellCol = wideStep ? col : c;
    col += wideStep ? Math.max(1, graphemeWidth(ch)) : 1;
    if (skip?.(ch)) ch = ' ';
    const clampedCol = cellCol < grid.columns ? cellCol : grid.columns - 1;
    const cellIdx = rowOff + clampedCol, at = cellIdx * 3;
    const clear = alpha ? alpha[cellIdx] < 255 : false;
    const color = colors && ch !== ' ' ? hex(colors, at) : NO_COLOR, back = backs && !clear ? hex(backs, at) : NO_COLOR;
    const last = out[out.length - 1];
    if (last && last.back === back && (last.color === color || ch === ' ')) last.text += ch;
    else if (last && last.back === back && last.text.trim() === '') { last.text += ch; last.color = color; }
    else out.push({ text: ch, color, back });
  }
  return out;
}

/** The SVG body of one grid: backgrounds, block shapes and text, in px. @internal */
function svgBody(grid: AsciiGrid, options: MarkupOptions, width: number) {
  const { lead, advance } = cellOf(grid, options);
  const useColor = options.color !== false && !!(grid.colors || grid.backgrounds);
  const shapes = options.blocks !== 'text';
  let out = '';
  // Cell backgrounds: one rectangle per run of a colour in a row, joined into a path per colour.
  const backs = useColor ? grid.backgrounds ?? null : null, alpha = grid.alpha ?? null;
  if (backs) {
    const paths = new Map<string, string>();
    // A cell's background colour, or '' where the picture leaves it clear.
    const backAt = (r: number, c: number) => (alpha && alpha[r * grid.columns + c] < 255 ? '' : hex(backs, (r * grid.columns + c) * 3));
    for (let r = 0; r < grid.rows; r++) {
      let start = 0;
      for (let c = 1; c <= grid.columns; c++) {
        if (c < grid.columns && backAt(r, c) === backAt(r, start)) continue;
        const color = backAt(r, start);
        if (color) paths.set(color, (paths.get(color) ?? '') + `M${(start * advance).toFixed(2)} ${(r * lead).toFixed(2)}h${((c - start) * advance).toFixed(2)}v${lead.toFixed(2)}h${(-(c - start) * advance).toFixed(2)}z`);
        start = c;
      }
    }
    for (const [color, d] of paths) out += `<path fill="${color}" d="${d}"/>`;
  }
  // Block elements: per sub-row of a row, runs of covered eighths in one colour; runs that repeat down the row grow taller.
  if (shapes) {
    const colors = useColor ? grid.colors : null, paths = new Map<string, string>();
    const sx = advance / 8, sy = lead / 24;
    for (let r = 0; r < grid.rows; r++) {
      const cells = cellsOf(grid.lines[r]);
      if (!cells.some(ch => BLOCKS.has(ch))) continue;
      let open = new Map<string, { x0: number; x1: number; y0: number; key: string }>();
      const close = (rect: { x0: number; x1: number; y0: number; key: string }, y1: number) => {
        const d = `M${(rect.x0 * sx).toFixed(2)} ${(r * lead + rect.y0 * sy).toFixed(2)}h${((rect.x1 - rect.x0) * sx).toFixed(2)}v${((y1 - rect.y0) * sy).toFixed(2)}h${(-(rect.x1 - rect.x0) * sx).toFixed(2)}z`;
        paths.set(rect.key, (paths.get(rect.key) ?? '') + d);
      };
      for (let y = 0; y <= 24; y++) {
        const next = new Map<string, { x0: number; x1: number; y0: number; key: string }>();
        if (y < 24) {
          let run: { x0: number; x1: number; key: string } | null = null;
          const flush = () => {
            if (!run) return;
            const id = `${run.x0},${run.x1},${run.key}`, known = open.get(id);
            if (known) { next.set(id, known); open.delete(id); } else next.set(id, { ...run, y0: y });
            run = null;
          };
          for (let c = 0; c < cells.length; c++) {
            const block = BLOCKS.get(cells[c]);
            if (!block) { flush(); continue; }
            const color = colors ? hex(colors, (r * grid.columns + c) * 3) : NO_COLOR, key = `${color}|${block.alpha ?? 1}`;
            let covered = false;
            for (const [x0, x1, y0, y1] of block.rects) {
              if (y < y0 || y >= y1) continue;
              covered = true;
              const a = c * 8 + x0, b = c * 8 + x1;
              if (run && run.key === key && run.x1 === a) run.x1 = b;
              else { flush(); run = { x0: a, x1: b, key }; }
            }
            if (!covered) flush();
          }
          flush();
        }
        for (const rect of open.values()) close(rect, y);
        open = next;
      }
    }
    for (const [key, d] of paths) {
      const [color, alpha] = key.split('|');
      out += `<path${color ? ` fill="${color}"` : ''}${alpha !== '1' ? ` fill-opacity="${alpha}"` : ''} d="${d}"/>`;
    }
    // Braille dots (U+2801..U+28FF): crisp 2×4 circles grouped into one path per fill colour.
    const dotPaths = new Map<string, string>();
    const dotR = Math.max(0.45, Math.min(advance / 4, lead / 8) * 0.72);
    const rStr = dotR.toFixed(2), dStr = (dotR * 2).toFixed(2);
    // Box-drawing strokes (U+2500..U+257F): crisp vector lines & rounded arcs grouped by colour and stroke weight.
    const strokePaths = new Map<string, string>();
    const lightStroke = Math.max(0.7, Math.min(advance, lead) * 0.13);
    const heavyStroke = lightStroke * 1.9;
    const lwStr = lightStroke.toFixed(2), hwStr = heavyStroke.toFixed(2);
    for (let r = 0; r < grid.rows; r++) {
      const cells = cellsOf(grid.lines[r]);
      const wideStep = cells.length < grid.columns;
      let col = 0;
      for (let c = 0; c < cells.length; c++) {
        const ch = cells[c];
        const cellCol = wideStep ? col : c;
        col += wideStep ? Math.max(1, graphemeWidth(ch)) : 1;
        const code = ch.codePointAt(0) ?? 0;
        if (code >= 0x2801 && code <= 0x28ff) {
          const bits = code - 0x2800;
          const color = colors ? hex(colors, (r * grid.columns + Math.min(cellCol, grid.columns - 1)) * 3) : NO_COLOR;
          let d = dotPaths.get(color) ?? '';
          const x0 = cellCol * advance, y0 = r * lead;
          for (const [bit, dx, dy] of BRAILLE_DOTS) {
            if (!(bits & bit)) continue;
            const cx = x0 + ((dx + 0.5) / 2) * advance, cy = y0 + ((dy + 0.5) / 4) * lead;
            d += `M${(cx - dotR).toFixed(2)} ${cy.toFixed(2)}a${rStr} ${rStr} 0 1 0 ${dStr} 0a${rStr} ${rStr} 0 1 0 -${dStr} 0`;
          }
          dotPaths.set(color, d);
        } else if (code >= 0x2500 && code <= 0x257f) {
          const shape = boxDrawingShape(ch);
          if (!shape) continue;
          const color = colors ? hex(colors, (r * grid.columns + Math.min(cellCol, grid.columns - 1)) * 3) : NO_COLOR;
          const x0 = cellCol * advance, y0 = r * lead;
          for (const [ax, ay, bx, by, heavy] of shape.lines) {
            const key = `${color}|${heavy ? hwStr : lwStr}`;
            const seg = `M${(x0 + ax * advance).toFixed(2)} ${(y0 + ay * lead).toFixed(2)}L${(x0 + bx * advance).toFixed(2)} ${(y0 + by * lead).toFixed(2)}`;
            strokePaths.set(key, (strokePaths.get(key) ?? '') + seg);
          }
          for (const [ax, ay, cx, cy, bx, by] of shape.arcs) {
            const key = `${color}|${lwStr}`;
            const seg = `M${(x0 + ax * advance).toFixed(2)} ${(y0 + ay * lead).toFixed(2)}Q${(x0 + cx * advance).toFixed(2)} ${(y0 + cy * lead).toFixed(2)} ${(x0 + bx * advance).toFixed(2)} ${(y0 + by * lead).toFixed(2)}`;
            strokePaths.set(key, (strokePaths.get(key) ?? '') + seg);
          }
        }
      }
    }
    for (const [color, d] of dotPaths) {
      out += `<path${color ? ` fill="${color}"` : ''} d="${d}"/>`;
    }
    for (const [key, d] of strokePaths) {
      const [color, sw] = key.split('|');
      out += `<path fill="none" stroke="${color || 'currentColor'}" stroke-width="${sw}" stroke-linecap="square" d="${d}"/>`;
    }
  }
  const textUses = useColor && !!grid.colors;
  for (let r = 0; r < grid.rows; r++) {
    const parts = runs(grid, r, textUses, shapes ? isVectorShape : undefined);
    if (parts.every(run => run.text.trim() === '')) continue;
    // Spaces as no-break spaces: an SVG placed inside HTML collapses ordinary ones whatever xml:space says.
    const spans = parts.map(run => { const text = escapeXml(run.text).replace(/ /g, '\u00a0'); return run.color ? `<tspan fill="${run.color}">${text}</tspan>` : text; }).join('');
    out += `<text x="0" y="${((r + 0.8) * lead).toFixed(2)}" textLength="${width}" lengthAdjust="spacing">${spans}</text>`;
  }
  return out;
}

// A cell's size in px: a line high, and as wide as the grid's cell aspect makes it, so the picture keeps its proportions
// (characters are spread to it with textLength); a grid without one takes a monospace font's 0.6 em.
function cellOf(grid: AsciiGrid, options: MarkupOptions) {
  const size = options.fontSize ?? 12, lead = size * (options.lineHeight ?? 1);
  return { size, lead, advance: grid.cellAspect && grid.cellAspect > 0 ? lead / grid.cellAspect : size * 0.6 };
}

function svgFrame(grid: AsciiGrid, options: MarkupOptions) {
  const { size, lead, advance } = cellOf(grid, options);
  return { size, width: Math.ceil(advance * grid.columns), height: Math.ceil(lead * grid.rows) };
}

// The SVG's opening, styles and ground, shared by still and animated SVGs.
function svgOpen(grid: AsciiGrid, options: MarkupOptions, width: number, height: number, size: number, style = '') {
  const ink = options.ink ?? (grid.background === 'light' ? '#111' : '#eee');
  const dark = options.dark;
  const css = (dark ? `@media (prefers-color-scheme: dark){${dark.ink ? `.i{fill:${dark.ink}}` : ''}${dark.background ? `.b{fill:${dark.background}}` : ''}}` : '') + style;
  const label = options.title ? `<title>${escapeXml(options.title)}</title>` : '';
  const fill = options.background || dark?.background ? `<rect class="b" width="100%" height="100%" fill="${escapeXml(options.background ?? 'none')}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ${options.title ? 'role="img"' : 'aria-hidden="true"'}>`
    + label + (css ? `<style>${css.replace(/</g, '')}</style>` : '') + fill
    + `<g class="i" font-family="${escapeXml(options.fontFamily ?? FONT)}" font-size="${size}" fill="${escapeXml(ink)}" xml:space="preserve" style="white-space:pre">`;
}

/**
 * The grid as a standalone SVG, sized in px: text rows laid out by the font's own advance with `textLength`, so the art
 * keeps its shape in any monospace font, and block elements drawn as exact shapes (see `blocks`).
 */
export function gridToSvg(grid: AsciiGrid, options: MarkupOptions = {}): string {
  const { size, width, height } = svgFrame(grid, options);
  return `${svgOpen(grid, options, width, height, size)}${svgBody(grid, options, width)}</g></svg>`;
}

export interface AnimatedSvgOptions extends MarkupOptions {
  /** Frames a second, when `delays` does not say. Default 12. */
  fps?: number;
  /** How long each frame shows, in ms (a GIF's own timing); default 1000 / fps for every frame. */
  delays?: readonly number[];
  /** Play forever (default), or once and hold the last frame. */
  loop?: boolean;
}

/**
 * Grids as one animated SVG: each frame shown in turn by CSS alone, no script, so it plays where SVGs are shown as images
 * (a README, a docs page, an email client that shows SVG). Under `prefers-reduced-motion` it holds the first frame.
 */
export function gridsToAnimatedSvg(grids: readonly AsciiGrid[], options: AnimatedSvgOptions = {}): string {
  if (!grids.length) throw new Error('gridsToAnimatedSvg needs at least one grid.');
  const fps = options.fps && options.fps > 0 ? options.fps : 12, loop = options.loop !== false, n = grids.length;
  const frames = grids.map(grid => svgFrame(grid, options));
  const width = Math.max(...frames.map(f => f.width)), height = Math.max(...frames.map(f => f.height));
  const durations = grids.map((_, i) => { const d = options.delays?.[i]; return d !== undefined && d > 0 ? Math.max(10, d) : 1000 / fps; });
  const total = durations.reduce((a, b) => a + b, 0), seconds = (ms: number) => `${(ms / 1000).toFixed(4)}s`;
  // One keyframe rule for each length a frame shows: visible for its share of the loop, hidden for the rest.
  const rules = new Map<number, string>();
  for (const d of durations) if (!rules.has(d)) rules.set(d, `s${rules.size}`);
  const style = n === 1 ? '' : `.f{visibility:hidden;animation-duration:${seconds(total)};animation-iteration-count:${loop ? 'infinite' : '1'}}`
    + [...rules].map(([d, name]) => `@keyframes ${name}{0%{visibility:visible}${((d / total) * 100).toFixed(4)}%{visibility:hidden}100%{visibility:hidden}}`).join('')
    + (loop ? '' : `.l{animation:h 1s 1 forwards}@keyframes h{0%,100%{visibility:visible}}`)
    + `@media (prefers-reduced-motion: reduce){.f{animation:none}.f0{visibility:visible}}`;
  let start = 0;
  const body = grids.map((grid, i) => {
    const last = !loop && i === n - 1;
    const css = `${last ? '' : `animation-name:${rules.get(durations[i])};`}animation-delay:${seconds(start)}`;
    start += durations[i];
    const cls = n === 1 ? '' : ` class="f f${i}${last ? ' l' : ''}" style="${css}"`;
    return `<g${cls}>${svgBody(grid, options, frames[i].width)}</g>`;
  }).join('');
  return `${svgOpen(grids[0], options, width, height, frames[0].size, style)}${body}</g></svg>`;
}

/** The grid as a `<pre>`, coloured with spans when the grid has colours. Mark it `aria-hidden` or give it a label where it is used. */
export function gridToHtml(grid: AsciiGrid, options: MarkupOptions = {}): string {
  const size = options.fontSize ?? 12;
  const ink = options.ink ?? (grid.background === 'light' ? '#111' : '#eee');
  const useColor = options.color !== false && !!(grid.colors || grid.backgrounds);
  const style = [`font-family:${options.fontFamily ?? FONT}`, `font-size:${size}px`, `line-height:${options.lineHeight ?? 1}`, `color:${ink}`, 'margin:0', 'white-space:pre',
    ...(options.background ? [`background:${options.background}`] : [])].join(';');
  const body = grid.lines.map((_, r) => runs(grid, r, useColor).map(run => {
    const css = (run.color ? `color:${run.color};` : '') + (run.back ? `background:${run.back}` : '');
    return css ? `<span style="${css.replace(/;$/, '')}">${escapeXml(run.text)}</span>` : escapeXml(run.text);
  }).join('')).join('\n');
  return `<pre style="${escapeXml(style)}">${body}</pre>`;
}
