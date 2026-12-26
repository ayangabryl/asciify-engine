import { gridToAnsi, gridToHtml, gridToSvg, gridToText, gridsToAnimatedSvg, toAsciiGrid, toBlockGrid, type AsciiGrid, type AsciiPixels, type MarkupOptions } from '../headless';
import type { CliDither, CliFormat, CliMode } from './args';
import { glyphNet } from '../glyph-net';
import { autoTone } from '../glyph-net';
import { ditherPixels } from '../studio/dither';
import { STUDIO_PALETTES, type DitherAlgorithm } from '../studio/model';
import { SHADER_PALETTES, resolveShaderPalette, singleColorToFiveStops } from '../kit/shader-palettes';
import { PALETTES } from '../taxonomy';

/* Pictures to grids, and grids to what the command writes. */

export interface GridSettings {
  columns: number;
  rows: number;
  mode: CliMode;
  cellAspect: number;
  charset: string | null;
  color: boolean;
  light: boolean;
  dither: CliDither | null;
  palette?: string | null;
  contrast: number | null;
  brightness: number | null;
  gamma: number | null;
  invert: boolean;
  net?: boolean;
  auto?: boolean;
  threshold: number | null;
  /** Colours from the faintest characters to the densest, in place of the picture's own. */
  ramp?: Rgb[] | null;
  /** One colour for every character, for writers that take no ink of their own (ANSI, a module). */
  ink?: Rgb | null;
}

export type Rgb = readonly [number, number, number];

/** The colour a ramp has at `t`, 0 to 1. */
export function rampAt(ramp: readonly Rgb[], t: number): Rgb {
  if (ramp.length === 1) return ramp[0];
  const at = Math.max(0, Math.min(1, t)) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(at)), f = at - i;
  return [0, 1, 2].map(k => Math.round(ramp[i][k] + (ramp[i + 1][k] - ramp[i][k]) * f)) as unknown as Rgb;
}

/**
 * The grid's colours replaced by a ramp: each cell takes the colour at its tone, faint to dense, over the picture's own
 * range of tones (the 2nd to the 98th percentile of the cells with a character in them), so the ramp is used end to end.
 */
export function rampGrid(grid: AsciiGrid, ramp: readonly Rgb[]): AsciiGrid {
  const { colors, backgrounds } = grid;
  if (!colors) return grid;
  const light = grid.background === 'light', cells = grid.columns * grid.rows;
  const toneOf = (rgb: Uint8Array, i: number) => { const l = (0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2]) / 255; return light ? 1 - l : l; };
  const inked: number[] = [];
  for (let i = 0; i < cells; i++) if (grid.lines[Math.floor(i / grid.columns)][i % grid.columns] !== ' ' || backgrounds) inked.push(toneOf(colors, i));
  inked.sort((a, b) => a - b);
  const lo = inked[Math.floor(inked.length * 0.02)] ?? 0, hi = inked[Math.min(inked.length - 1, Math.floor(inked.length * 0.98))] ?? 1;
  const span = Math.max(1e-3, hi - lo);
  const map = (rgb: Uint8Array) => {
    const out = new Uint8Array(rgb.length);
    for (let i = 0; i < cells; i++) out.set(rampAt(ramp, (toneOf(rgb, i) - lo) / span), i * 3);
    return out;
  };
  return { ...grid, colors: map(colors), ...(backgrounds ? { backgrounds: map(backgrounds) } : {}) };
}

/** Every character in one colour, or the ramp run across the grid from left to right (a banner). */
export function inkGrid(grid: AsciiGrid, ramp: readonly Rgb[]): AsciiGrid {
  const colors = new Uint8Array(grid.columns * grid.rows * 3);
  for (let c = 0; c < grid.columns; c++) {
    const rgb = rampAt(ramp, grid.columns > 1 ? c / (grid.columns - 1) : 0);
    for (let r = 0; r < grid.rows; r++) colors.set(rgb, (r * grid.columns + c) * 3);
  }
  return { ...grid, colors, backgrounds: null };
}

/** Pixels across and down a cell asks for when a picture is drawn for this grid (3D models, video). */
export function pixelsPerCell(mode: CliMode, cellAspect: number): [number, number] {
  switch (mode) {
    case 'braille': return [4, 8];
    case 'half': return [2, 4];
    case 'quad': return [4, 4];
    case 'sextant': return [4, 6];
    case 'octant': return [4, 8];
    default: return [6, Math.max(6, Math.round(6 * cellAspect))];
  }
}

function inverted(pixels: AsciiPixels): AsciiPixels {
  const channels = pixels.channels ?? 4, data = Uint8Array.from(pixels.data as ArrayLike<number>);
  for (let i = 0; i < data.length; i += channels) for (let k = 0; k < Math.min(3, channels); k++) data[i + k] = 255 - data[i + k];
  return { ...pixels, data };
}

// Contrast, brightness and gamma for the sub-cell modes, which take no tone options of their own: applied to the pixels.
function toned(pixels: AsciiPixels, contrast: number, brightness: number, gamma: number): AsciiPixels {
  const channels = pixels.channels ?? 4, data = Uint8Array.from(pixels.data as ArrayLike<number>), table = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    let t = (v / 255 - 0.5) * contrast + 0.5 + brightness;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    table[v] = Math.round(255 * t ** (1 / gamma));
  }
  for (let i = 0; i < data.length; i += channels) for (let k = 0; k < Math.min(3, channels); k++) data[i + k] = table[data[i + k]];
  return { ...pixels, data };
}

/** Part of a picture (x, y, width, height in pixels, or fractions when all are 1 or less), mirrored if asked. */
export function shapePicture<T extends { data: ArrayLike<number>; width: number; height: number; channels?: 1 | 3 | 4 }>(picture: T, crop: [number, number, number, number] | null, flip: 'h' | 'v' | 'hv' | null): T {
  if (!crop && !flip) return picture;
  const channels = picture.channels ?? 4, W = picture.width, H = picture.height;
  let [x, y, w, h] = crop ?? [0, 0, W, H];
  if (crop && crop.every(n => n <= 1)) { x *= W; y *= H; w *= W; h *= H; }
  x = Math.max(0, Math.min(W - 1, Math.round(x))); y = Math.max(0, Math.min(H - 1, Math.round(y)));
  w = Math.max(1, Math.min(W - x, Math.round(w))); h = Math.max(1, Math.min(H - y, Math.round(h)));
  const out = new Uint8Array(w * h * channels), src = picture.data;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const sx = flip === 'h' || flip === 'hv' ? x + w - 1 - c : x + c, sy = flip === 'v' || flip === 'hv' ? y + h - 1 - r : y + r;
    const from = (sy * W + sx) * channels, to = (r * w + c) * channels;
    for (let k = 0; k < channels; k++) out[to + k] = src[from + k];
  }
  return { ...picture, data: out, width: w, height: h };
}

/** One picture as a grid, in the mode asked for. `previous` keeps an animation's characters steady. */
export function toGrid(pixels: AsciiPixels, s: GridSettings, previous: AsciiGrid | null = null): AsciiGrid {
  const grid = drawGrid(pixels, s, previous);
  return s.ramp && s.color ? rampGrid(grid, s.ramp) : s.ink ? inkGrid(grid, [s.ink]) : grid;
}

function normalizeHex6(raw: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/**
 * Resolves a CLI `--palette` value for OKLab image dithering:
 * 1) comma-separated `#hex` list (or single `#hex`) -> `palette: 'custom', colors: parsedHexes`
 * 2) `PALETTES` / `SHADER_PALETTES` via `resolveShaderPalette` -> `palette: 'custom', colors: stops`
 * 3) `STUDIO_PALETTES` -> `palette: key`
 */
export function resolveDitherPalette(
  palette: string | null | undefined,
): { palette: keyof typeof STUDIO_PALETTES | 'custom'; colors: string[] } {
  const raw = typeof palette === 'string' ? palette.trim() : '';
  if (!raw) return { palette: 'original', colors: [] };
  if (raw.includes(',')) {
    const parsed = raw.split(',').map(normalizeHex6).filter((c): c is string => c !== null);
    if (parsed.length >= 2) return { palette: 'custom', colors: parsed };
  }
  const singleHex = normalizeHex6(raw);
  if (singleHex) {
    const stops = singleColorToFiveStops(singleHex);
    if (stops) return { palette: 'custom', colors: stops };
  }
  if (
    Object.prototype.hasOwnProperty.call(SHADER_PALETTES, raw) ||
    Object.prototype.hasOwnProperty.call(PALETTES, raw)
  ) {
    const stops = resolveShaderPalette(raw);
    if (stops && stops.length >= 2) return { palette: 'custom', colors: stops };
  }
  if (Object.prototype.hasOwnProperty.call(STUDIO_PALETTES, raw)) {
    return { palette: raw as keyof typeof STUDIO_PALETTES, colors: [] };
  }
  const fallbackStops = resolveShaderPalette(raw);
  if (fallbackStops && fallbackStops.length >= 2) {
    return { palette: 'custom', colors: fallbackStops };
  }
  return { palette: 'original', colors: [] };
}

function drawGrid(pixels: AsciiPixels, s: GridSettings, previous: AsciiGrid | null): AsciiGrid {
  let picture = s.invert ? inverted(pixels) : pixels;
  const background = s.light ? 'light' : 'dark';
  let gridDither: 'diffuse' | 'ordered' | false | null = null;
  if (s.dither === false || s.dither === 'diffuse' || s.dither === 'ordered' || s.dither === null) {
    gridDither = s.dither;
  } else {
    // One of the 19 Studio OKLab dither algorithms: pre-dither the source pixels in RGBA with perceptual OKLab matching.
    const ch = picture.channels ?? 4;
    const rgba = new Uint8ClampedArray(picture.width * picture.height * 4);
    for (let i = 0, n = picture.width * picture.height; i < n; i++) {
      const si = i * ch, di = i * 4;
      rgba[di] = picture.data[si];
      rgba[di + 1] = ch >= 3 ? picture.data[si + 1] : picture.data[si];
      rgba[di + 2] = ch >= 3 ? picture.data[si + 2] : picture.data[si];
      rgba[di + 3] = ch === 4 ? picture.data[si + 3] : 255;
    }
    const resolvedPal = resolveDitherPalette(s.palette);
    ditherPixels(rgba, picture.width, picture.height, {
      algorithm: s.dither as DitherAlgorithm,
      palette: resolvedPal.palette,
      colors: resolvedPal.colors,
      colorSpace: 'oklab',
      linear: true,
      serpentine: true,
      amount: 1,
      threshold: s.threshold ?? 0.5,
      scale: 1,
      motion: 'none',
      speed: 1,
    });
    picture = { data: rgba, width: picture.width, height: picture.height, channels: 4 };
    gridDither = false;
  }
  if (s.mode === 'braille' || s.mode === 'half' || s.mode === 'quad' || s.mode === 'sextant' || s.mode === 'octant') {
    if (s.contrast !== null || s.brightness !== null || s.gamma !== null) picture = toned(picture, s.contrast ?? 1, s.brightness ?? 0, s.gamma ?? 1);
    return toBlockGrid(picture, {
      columns: s.columns, rows: s.rows, mode: s.mode, color: s.color, background, cellAspect: s.cellAspect,
      ...(gridDither !== null ? { dither: gridDither } : {}), ...(s.threshold !== null ? { threshold: s.threshold } : {}),
    });
  }
  const tone = s.auto ? autoTone(picture) : null;
  return toAsciiGrid(picture, {
    ...(tone ? { contrast: tone.contrast, gamma: tone.gamma, brightness: tone.brightness } : {}),
    ...(s.net && s.mode === 'shape' && !previous ? { matcher: glyphNet } : {}),
    columns: s.columns, rows: s.rows, mode: s.mode, color: s.color, background, cellAspect: s.cellAspect,
    ...(s.charset ? { charset: s.charset } : {}), ...(gridDither !== null ? { dither: gridDither } : {}),
    ...(s.contrast !== null ? { contrast: s.contrast } : {}), ...(s.brightness !== null ? { brightness: s.brightness } : {}),
    ...(s.gamma !== null ? { gamma: s.gamma } : {}), ...(previous ? { previous } : {}),
  });
}

/** The grids without the rows that are empty in every one of them, above and below (a model framed in a square view). */
export function trimRows(grids: AsciiGrid[]): AsciiGrid[] {
  const { columns, rows } = grids[0];
  const blank = (g: AsciiGrid, r: number) => {
    if (g.lines[r].trim() !== '') return false;
    if (!g.backgrounds) return true;
    for (let c = 0; c < columns; c++) if (!g.alpha || g.alpha[r * columns + c] !== 0) return false;
    return true;
  };
  let first = rows, last = -1;
  for (let r = 0; r < rows; r++) if (grids.some(g => !blank(g, r))) { first = Math.min(first, r); last = r; }
  if (last < 0 || (first === 0 && last === rows - 1)) return grids;
  const cut = (data: Uint8Array | null | undefined, per: number) => (data ? data.slice(first * columns * per, (last + 1) * columns * per) : data);
  return grids.map(g => ({ ...g, rows: last - first + 1, lines: g.lines.slice(first, last + 1), colors: cut(g.colors, 3) ?? null, backgrounds: cut(g.backgrounds, 3), alpha: cut(g.alpha, 1) }));
}

export interface WriteSettings extends MarkupOptions {
  colorDepth: 'truecolor' | '256';
  color: boolean;
  /** The grids carry one ink (ANSI, a module) though the picture's colours are off. */
  inked?: boolean;
  fps: number;
  loop: boolean;
}

/** Grids as the chosen format: one frame, or an animation with each frame's delay in ms. */
export function formatGrids(grids: AsciiGrid[], delays: number[], format: CliFormat, s: WriteSettings): string {
  const markup: MarkupOptions = {
    ...(s.fontSize ? { fontSize: s.fontSize } : {}), ...(s.title ? { title: s.title } : {}), ...(s.background ? { background: s.background } : {}),
    ...(s.ink ? { ink: s.ink } : {}), ...(s.dark ? { dark: s.dark } : {}), color: s.color,
  };
  switch (format) {
    case 'text': return grids.map(gridToText).join('\n\f\n') + '\n';
    case 'ansi': return grids.map(grid => gridToAnsi(grid, { color: s.color || s.inked ? s.colorDepth : false })).join('\n\f\n') + '\n';
    case 'svg': return grids.length === 1 ? gridToSvg(grids[0], markup) : gridsToAnimatedSvg(grids, { ...markup, fps: s.fps, loop: s.loop, delays });
    case 'html': {
      const body = grids.length === 1 ? gridToHtml(grids[0], { ...markup, background: undefined }) : gridsToAnimatedSvg(grids, { ...markup, fps: s.fps, loop: s.loop, delays });
      const ground = s.background ?? (grids[0].background === 'light' ? '#ffffff' : '#000000');
      const title = (s.title ?? 'ASCII art').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
      return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>`
        + `<style>html,body{margin:0;background:${ground}}body{display:grid;place-items:center;min-height:100vh}svg,pre{max-width:100vw;height:auto}</style></head>`
        + `<body>${body}</body></html>\n`;
    }
    case 'json': {
      const first = grids[0];
      return JSON.stringify({
        columns: first.columns, rows: first.rows, background: first.background, cellAspect: first.cellAspect ?? null,
        frames: grids.map((grid, i) => ({
          lines: grid.lines, delay: delays[i] ?? 0,
          ...(grid.colors ? { colors: Array.from(grid.colors) } : {}), ...(grid.backgrounds ? { backgrounds: Array.from(grid.backgrounds) } : {}),
        })),
      }) + '\n';
    }
    default: throw new Error(`formatGrids writes text formats, not ${format}`);
  }
}
