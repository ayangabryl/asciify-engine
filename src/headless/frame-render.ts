/**
 * Pure-Node, zero-DOM headless rendering pipeline for Node.js, Edge runtimes,
 * Remotion, Hyperframes, and FFmpeg video generation.
 *
 * Renders deterministic frames for all 25 curated Asciify backgrounds, plus re-exports
 * pure-Node OKLab dithering, bitmap rasterization, PNG/GIF encoding, and FIGlet text banners.
 */

import type { FieldScene } from '../field';
import {
  encodeGif,
  encodePng,
  rasterize as rasterizeGrid,
  type Raster,
  type RasterSettings,
} from '../cli/raster';
import { Capillary } from '../kit/backgrounds/capillary-sim';
import { sceneTones } from '../kit/backgrounds/cpu-scenes';
import { Estuary } from '../kit/backgrounds/estuary-sim';
import { Shockwave } from '../kit/backgrounds/shockwave-sim';
import {
  SHADER_PALETTES,
  resolveShaderPalette,
  singleColorToFiveStops,
} from '../kit/shader-palettes';
import { isWideCharset, resolveCharset } from '../studio/characters';
import { bayer, ditherPixels } from '../studio/dither';
import {
  BANNER_FONTS,
  FIGLET_FONTS,
  STUDIO_TEXT_FONTS,
  resolveFigletFont,
  textBanner,
  type FigletFontEntry,
  type StudioTextFont,
  type TextBannerOptions,
} from '../studio/figlet-fonts';
import {
  DITHER_ALGORITHMS,
  STUDIO_PALETTES,
  type DitherAlgorithm,
} from '../studio/model';
import { FluidField, paintLiquidSource } from '../surface/fluid-field';
import { BACKGROUND_GROUPS, type CuratedBackgroundId } from '../taxonomy';
import { OCTANT_MAP } from './blocks';
import { gridToAnsi, gridToSvg, gridToText } from './format';
import type { AsciiGrid } from './grid';

export {
  BANNER_FONTS,
  DITHER_ALGORITHMS,
  FIGLET_FONTS,
  STUDIO_PALETTES,
  STUDIO_TEXT_FONTS,
  ditherPixels,
  encodeGif,
  encodePng,
  rasterizeGrid,
  resolveFigletFont,
  textBanner,
  type DitherAlgorithm,
  type FigletFontEntry,
  type Raster,
  type RasterSettings,
  type StudioTextFont,
  type TextBannerOptions,
};

export type BackgroundFrameFormat = 'grid' | 'rgba' | 'png' | 'svg' | 'text' | 'ansi';

export type BackgroundFrameFinish =
  | 'plain'
  | 'ascii'
  | 'hybrid'
  | 'grain'
  | 'gradient'
  | 'bayer'
  | 'halftone'
  | 'mercury'
  | 'prism'
  | 'foil'
  | 'silk';

export interface BackgroundFrameOptions {
  /** Pixel width for `'rgba'` / `'png'` output (and aspect ratio). */
  width?: number;
  /** Pixel height for `'rgba'` / `'png'` output (and aspect ratio). */
  height?: number;
  /** Character grid columns for `'grid'` / `'svg'` / `'text'` / `'ansi'` / `'ascii'` / `'hybrid'`. */
  cols?: number;
  /** Character grid rows for `'grid'` / `'svg'` / `'text'` / `'ansi'` / `'ascii'` / `'hybrid'`. */
  rows?: number;
  /** Explicit simulation timestamp in seconds. Overrides `frame / fps` when provided. */
  time?: number;
  /** Frame index (converted to seconds via `frame / fps` when `time` is omitted). Default `0`. */
  frame?: number;
  /** Frame rate in FPS for `frame / fps`. Default `30`. */
  fps?: number;
  /** Deterministic seed (number or string) controlling simulation initial conditions & phase offset. Default `1`. */
  seed?: number | string;
  /** Motion speed multiplier. Default: preset's own speed. */
  speed?: number;
  /** Named palette (`SHADER_PALETTES`, `PALETTES`, `STUDIO_PALETTES`), single `#hex`, or custom `#hex[]` stops. */
  palette?: string | readonly string[];
  /** Visual surface finish. Default: preset's own finish. */
  finish?: BackgroundFrameFinish;
  /** Cell mark: `'glyph'` (characters), `'dot'` (halftone dots, default for `swell` and `zine`), or 2×4 sub-cell `'braille'` / `'octant'`. */
  mark?: 'glyph' | 'dot' | 'braille' | 'octant';
  /** Optional cell size in pixels (used to derive default `cols`/`rows` from `width`/`height`). Default `8`. */
  cellSize?: number;
  /** Character ordering: `'tone'` (brightness ramp), `'text'` (sequential words), or `'scatter'` (lit letters, default for simulations). */
  glyphOrder?: 'tone' | 'text' | 'scatter';
  /** Word or phrase rendered by `wordField` (and `glyphOrder: 'text'`). */
  text?: string;
  /** Texture style for simulations: `'letters'` (`SCATTER_LOOK`) or `'ramp'`. */
  texture?: 'ramp' | 'letters';
  /** Named character set (`CHARACTER_SETS` key) or literal glyph ramp (empty to dense). */
  charset?: string;
  /** Optional contrast override (0–4). */
  contrast?: number;
  /** Optional brightness override (-1–1). */
  brightness?: number;
  /** Optional gamma override (0.2–5). */
  gamma?: number;
  /** Enables dithering (`true` or strength `0..1`). */
  dither?: boolean | number;
  /** Optional Studio dither algorithm (all 19 algorithms including `'floyd-steinberg'`, `'atkinson'`, `'blue-noise'`, `'riemersma'`, `'bayer8'`). */
  ditherAlgorithm?: DitherAlgorithm;
  /** Color matching space for `ditherAlgorithm`. Default `'oklab'`. */
  ditherColorSpace?: 'oklab' | 'rgb' | 'luminance';
  /** Output format. Default `'grid'`. */
  format?: BackgroundFrameFormat;
  /** Cell height/width ratio (`2` for monospace, `1` for wide CJK/Kanji). */
  cellAspect?: number;
  /** Background hex colour for `'svg'` / `'png'` rasterization. Default: palette ground stop. */
  background?: string;
}

/** All 25 curated background preset IDs supported by `renderBackgroundFrame()`. */
export const BACKGROUND_FRAME_PRESETS: readonly CuratedBackgroundId[] = Object.freeze([
  ...BACKGROUND_GROUPS.shaders,
  ...BACKGROUND_GROUPS.atmospheric,
  ...BACKGROUND_GROUPS.editorial,
  ...BACKGROUND_GROUPS.simulation,
]);

const SCATTER_LETTERS = ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SIM_RAMP = ' .:-=+*#';
const SHADER_CHARSET = ' .·:-=+*#%@';
const DOT_GRID_CHARSET = ' ·∙•●';
const FLUID_CHARSET = ' .:+-=xICA$FY#@';
const FLUID_CONTRAST = (259 * (0.1 * 255 + 255)) / (255 * (259 - 0.1 * 255));

interface PresetSpec {
  id: string;
  kind: 'scene' | 'fluid' | 'estuary' | 'capillary' | 'shockwave';
  scene?: FieldScene;
  palette: string;
  finish: BackgroundFrameFinish;
  speed: number;
  charset: string;
  mark?: 'glyph' | 'dot';
  glyphOrder?: 'tone' | 'text' | 'scatter';
  isShader?: boolean;
  contrast?: number;
  brightness?: number;
  scale?: number;
}

const PRESET_SPECS: Record<string, PresetSpec> = {
  // Shaders (7) — exact mirror of kit/backgrounds/shaders.ts
  shaderArcs: { id: 'shaderArcs', kind: 'scene', scene: 'arcs', palette: 'thermal-violet', finish: 'grain', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderThermal: { id: 'shaderThermal', kind: 'scene', scene: 'thermal', palette: 'thermal-lime', finish: 'grain', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderPrism: { id: 'shaderPrism', kind: 'scene', scene: 'prism', palette: 'thermal-prism', finish: 'grain', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderRibbon: { id: 'shaderRibbon', kind: 'scene', scene: 'ribbon', palette: 'wrapped-acid', finish: 'hybrid', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderTopo: { id: 'shaderTopo', kind: 'scene', scene: 'topographic', palette: 'wrapped-solar', finish: 'ascii', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderZine: { id: 'shaderZine', kind: 'scene', scene: 'zine', palette: 'aurora', finish: 'halftone', speed: 1, charset: SHADER_CHARSET, isShader: true },
  shaderGrain: { id: 'shaderGrain', kind: 'scene', scene: 'ribbon', palette: 'riso-vermilion', finish: 'grain', speed: 0.9, charset: SHADER_CHARSET, isShader: true },
  // Atmospheric (8) — exact mirror of kit/backgrounds/{halo,swell,drift,caustics,contour,mesh,constellation,cascade}.ts
  halo: { id: 'halo', kind: 'scene', scene: 'halo', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .·:-=+*' },
  swell: { id: 'swell', kind: 'scene', scene: 'swell', palette: 'obsidian', finish: 'plain', speed: 1, mark: 'dot', charset: ' .:-=+*#', contrast: 0.62, brightness: -0.19 },
  drift: { id: 'drift', kind: 'scene', scene: 'drift', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:-=+*#', brightness: 0.05 },
  caustics: { id: 'caustics', kind: 'scene', scene: 'caustics', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:-=+*#' },
  contour: { id: 'contour', kind: 'scene', scene: 'contour', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .·-~=' },
  mesh: { id: 'mesh', kind: 'scene', scene: 'mesh', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:-=+*#%@' },
  constellation: { id: 'constellation', kind: 'scene', scene: 'constellation', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .·:+*#' },
  cascade: { id: 'cascade', kind: 'scene', scene: 'cascade', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:;|' },
  // Editorial (5) — exact mirror of kit/backgrounds/{topographic,ribbon,zine,interference,word-field}.ts
  topographic: { id: 'topographic', kind: 'scene', scene: 'topographic', palette: 'obsidian', finish: 'plain', speed: 1, charset: SIM_RAMP, contrast: 1.08, brightness: -0.02 },
  ribbon: { id: 'ribbon', kind: 'scene', scene: 'ribbon', palette: 'obsidian', finish: 'plain', speed: 1, charset: SIM_RAMP, contrast: 1.06, brightness: -0.04 },
  zine: { id: 'zine', kind: 'scene', scene: 'zine', palette: 'obsidian', finish: 'plain', speed: 1, mark: 'dot', charset: SIM_RAMP, contrast: 0.92, brightness: -0.06 },
  interference: { id: 'interference', kind: 'scene', scene: 'interference', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:-=+*#' },
  wordField: { id: 'wordField', kind: 'scene', scene: 'flow', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .,:-+ASCIIFY', contrast: 1.1 },
  // Simulation (5) — exact mirror of kit/backgrounds/{fluid,ripple,estuary,capillary,shockwave}.ts
  fluid: { id: 'fluid', kind: 'fluid', palette: 'obsidian', finish: 'plain', speed: 1, charset: FLUID_CHARSET },
  ripple: { id: 'ripple', kind: 'scene', scene: 'ripple', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .·:-~=' },
  estuary: { id: 'estuary', kind: 'estuary', palette: 'obsidian', finish: 'plain', speed: 1, charset: SCATTER_LETTERS, glyphOrder: 'scatter' },
  capillary: { id: 'capillary', kind: 'capillary', palette: 'obsidian', finish: 'plain', speed: 1, charset: SCATTER_LETTERS, glyphOrder: 'scatter' },
  shockwave: { id: 'shockwave', kind: 'shockwave', palette: 'obsidian', finish: 'plain', speed: 1, charset: SCATTER_LETTERS, glyphOrder: 'scatter' },
};

const PRESET_ALIASES: Record<string, PresetSpec> = {};
const normId = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, '');
for (const spec of Object.values(PRESET_SPECS)) {
  PRESET_ALIASES[spec.id.toLowerCase()] = spec;
  PRESET_ALIASES[normId(spec.id)] = spec;
}
PRESET_ALIASES.field = PRESET_SPECS.wordField;
PRESET_ALIASES.arcs = PRESET_SPECS.shaderArcs;
PRESET_ALIASES.thermal = PRESET_SPECS.shaderThermal;
PRESET_ALIASES.prism = PRESET_SPECS.shaderPrism;
PRESET_ALIASES.grain = PRESET_SPECS.shaderGrain;
PRESET_ALIASES.aurora = { id: 'aurora', kind: 'scene', scene: 'aurora', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .:¦|' };
PRESET_ALIASES.flow = { id: 'flow', kind: 'scene', scene: 'flow', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .,:-=+*#%@' };
PRESET_ALIASES.orb = { id: 'orb', kind: 'scene', scene: 'orb', palette: 'obsidian', finish: 'plain', speed: 1, charset: ' .,:-=+*#%@' };

function resolvePreset(presetId: string): PresetSpec {
  const key = typeof presetId === 'string' ? presetId.trim() : '';
  const hit = PRESET_SPECS[key] ?? PRESET_ALIASES[key.toLowerCase()] ?? PRESET_ALIASES[normId(key)];
  if (!hit) {
    throw new Error(
      `Unknown background preset "${presetId}". Supported presets: ${BACKGROUND_FRAME_PRESETS.join(', ')}.`,
    );
  }
  return hit;
}

function hashSeed(seed: number | string | undefined): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed;
  if (typeof seed === 'string' && seed.length > 0) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 100 + 1;
  }
  return 1;
}

function hash1(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function hash3(x: number, y: number, z: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function parseHexRgb(hex: string): [number, number, number] {
  const s = hex.trim();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (!m) return [240, 240, 240];
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function resolvePaletteStops(palette: string | readonly string[] | undefined, fallbackName: string): string[] {
  if (palette !== undefined) {
    const resolved = resolveShaderPalette(palette);
    if (resolved && resolved.length >= 2) return resolved;
    if (typeof palette === 'string') {
      const single = singleColorToFiveStops(palette);
      if (single) return single;
    }
  }
  return resolveShaderPalette(fallbackName) ?? [...SHADER_PALETTES['thermal-violet']];
}

function sampleStops(
  stops: readonly [number, number, number][],
  t: number,
  out: [number, number, number],
): void {
  const clamped = !Number.isFinite(t) ? 0 : t < 0 ? 0 : t > 1 ? 1 : t;
  const maxIdx = stops.length - 1;
  if (maxIdx <= 0) {
    out[0] = stops[0][0];
    out[1] = stops[0][1];
    out[2] = stops[0][2];
    return;
  }
  const scaled = clamped * maxIdx;
  const lo = Math.floor(scaled);
  const hi = lo < maxIdx ? lo + 1 : maxIdx;
  const f = scaled - lo;
  out[0] = stops[lo][0] + (stops[hi][0] - stops[lo][0]) * f;
  out[1] = stops[lo][1] + (stops[hi][1] - stops[lo][1]) * f;
  out[2] = stops[lo][2] + (stops[hi][2] - stops[lo][2]) * f;
}

const clamp01 = (v: number) => (!Number.isFinite(v) || v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};
const cellHash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const MAX_SIM_DIM = 240;
const MAX_FLUID_DIM = 384;

function cappedGridDims(cols: number, rows: number, maxDim: number): [number, number] {
  const longest = Math.max(cols, rows);
  if (longest <= maxDim) return [cols, rows];
  const k = maxDim / longest;
  return [Math.max(8, Math.round(cols * k)), Math.max(8, Math.round(rows * k))];
}

function upsampleBilinear(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  if (sw === dw && sh === dh) return src;
  const dst = new Float32Array(dw * dh);
  const sxScale = sw > 1 && dw > 1 ? (sw - 1) / (dw - 1) : 0;
  const syScale = sh > 1 && dh > 1 ? (sh - 1) / (dh - 1) : 0;
  for (let y = 0; y < dh; y++) {
    const gy = y * syScale;
    const y0 = gy | 0;
    const y1 = y0 + 1 < sh ? y0 + 1 : y0;
    const fy = gy - y0;
    const row0 = y0 * sw, row1 = y1 * sw, dRow = y * dw;
    for (let x = 0; x < dw; x++) {
      const gx = x * sxScale;
      const x0 = gx | 0;
      const x1 = x0 + 1 < sw ? x0 + 1 : x0;
      const fx = gx - x0;
      const top = src[row0 + x0] * (1 - fx) + src[row0 + x1] * fx;
      const bot = src[row1 + x0] * (1 - fx) + src[row1 + x1] * fx;
      dst[dRow + x] = top * (1 - fy) + bot * fy;
    }
  }
  return dst;
}

const BRAILLE_2X4: readonly string[] = (() => {
  const bits = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];
  const out = new Array<string>(256);
  for (let m = 0; m < 256; m++) {
    let code = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) if (m & (1 << (y * 2 + x))) code |= bits[y][x];
    out[m] = String.fromCharCode(0x2800 + code);
  }
  return out;
})();

function applyToneCurve(
  tones: Float32Array,
  contrast: number,
  brightness: number,
  gamma: number,
): void {
  if (contrast === 1 && brightness === 0 && gamma === 1) return;
  const invGamma = 1 / Math.max(0.05, gamma);
  for (let i = 0; i < tones.length; i++) {
    let v = clamp01((tones[i] - 0.5) * contrast + 0.5 + brightness);
    if (gamma !== 1) v = v ** invGamma;
    tones[i] = v;
  }
}

function evaluateTones(
  spec: PresetSpec,
  cols: number,
  rows: number,
  pixelWidth: number,
  pixelHeight: number,
  time: number,
  seedNum: number,
  finish: BackgroundFrameFinish,
  contrast: number,
  brightness: number,
  gamma: number,
): Float32Array {
  const out = new Float32Array(cols * rows);
  const seedShift = (seedNum - 1) * 7.31;
  const t = time + seedShift;
  const aspect = pixelWidth / Math.max(1, pixelHeight);

  if (spec.kind === 'scene' && spec.scene) {
    sceneTones(
      spec.scene,
      out,
      {
        cols,
        rows,
        width: pixelWidth,
        height: pixelHeight,
        cellWidth: pixelWidth / Math.max(1, cols),
        cellHeight: pixelHeight / Math.max(1, rows),
        scale: spec.scale ?? 1,
      },
      t,
    );
    applyToneCurve(out, contrast, brightness, gamma);
    return out;
  }

  if (spec.kind === 'fluid') {
    const [sw, sh] = cappedGridDims(cols, rows, MAX_FLUID_DIM);
    const rgba = new Uint8ClampedArray(sw * sh * 4);
    const flow = new FluidField(aspect);
    // Align deterministic clock with browser kit/backgrounds/fluid.ts (idle flow, exact `t` clock).
    paintLiquidSource(rgba, sw, sh, aspect, t, flow);
    const simOut = sw === cols && sh === rows ? out : new Float32Array(sw * sh);
    const opaqueSurface = finish !== 'plain';
    for (let i = 0; i < simOut.length; i++) {
      const raw = rgba[i * 4];
      if (opaqueSurface) {
        simOut[i] = raw < 10 ? 0 : Math.min(1, ((raw / 255) ** 0.88) * (285 / 255));
      } else {
        const v = raw < 10 ? 0 : Math.min(255, raw * 1.45);
        simOut[i] = (0.299 * v + 0.587 * (v * (185 / 232))) / 255;
      }
    }
    const result = upsampleBilinear(simOut, sw, sh, cols, rows);
    applyToneCurve(result, contrast, brightness, gamma);
    return result;
  }

  if (spec.kind === 'estuary') {
    const [sw, sh] = cappedGridDims(cols, rows, MAX_SIM_DIM);
    const simOut = sw === cols && sh === rows ? out : new Float32Array(sw * sh);
    const sim = new Estuary(seedNum);
    sim.resize(sw, sh);
    sim.t = t * 0.16;
    sim.render(simOut);
    // Match kit/backgrounds/estuary.ts shaderTone so resting currents have clean darkroom ground & crisp contrast.
    for (let i = 0; i < simOut.length; i++) {
      const v = simOut[i];
      if (v <= 0.018) simOut[i] = 0;
      else if (v <= 0.225) simOut[i] = Math.pow((v - 0.018) / 0.207, 0.84) * 0.68;
      else simOut[i] = Math.min(1, 0.68 + ((v - 0.225) / 0.725) * 0.32);
    }
    const result = upsampleBilinear(simOut, sw, sh, cols, rows);
    applyToneCurve(result, contrast, brightness, gamma);
    return result;
  }

  if (spec.kind === 'capillary') {
    const [sw, sh] = cappedGridDims(cols, rows, MAX_SIM_DIM);
    const simOut = sw === cols && sh === rows ? out : new Float32Array(sw * sh);
    const sim = new Capillary(seedNum);
    sim.resize(sw, sh);
    const period = 2.8;
    const cycle = ((time % period) + period) % period;
    const idx = Math.floor(time / period);
    const px = sw * (0.28 + 0.44 * hash1(seedNum + idx * 3.1));
    const py = sh * (0.28 + 0.44 * hash1(seedNum * 1.7 + idx * 5.3 + 2));
    sim.press(px, py, 'surface');
    const steps = Math.max(1, Math.min(48, Math.round(cycle * 24)));
    const dt = cycle > 0 ? cycle / steps : 1 / 60;
    for (let s = 0; s < steps; s++) {
      sim.step(dt, 1);
      sim.intro = 1;
    }
    sim.render(simOut);
    // Match kit/backgrounds/capillary.ts shaderTone.
    for (let i = 0; i < simOut.length; i++) {
      const v = simOut[i];
      if (v <= 0.005) simOut[i] = 0;
      else if (v <= 0.17) simOut[i] = Math.pow((v - 0.005) / 0.165, 0.78) * 0.64;
      else simOut[i] = Math.min(1, 0.64 + ((v - 0.17) / 0.83) * 0.36);
    }
    const result = upsampleBilinear(simOut, sw, sh, cols, rows);
    applyToneCurve(result, contrast, brightness, gamma);
    return result;
  }

  // Shockwave: analytical continuous ring age + drifting wind gusts, mapped via kit/backgrounds/shockwave.ts tone curve.
  const [sw, sh] = cappedGridDims(cols, rows, MAX_SIM_DIM);
  const simOut = sw === cols && sh === rows ? out : new Float32Array(sw * sh);
  const sim = new Shockwave(seedNum);
  sim.resize(sw, sh);
  sim.t = t;
  const period = 3.2;
  const phase = ((time % period) + period) % period;
  const ringIdx = Math.floor(time / period);
  const cx = sw * (0.28 + 0.44 * hash1(seedNum + ringIdx * 3.7));
  const cy = sh * (0.28 + 0.44 * hash1(seedNum * 1.9 + ringIdx * 6.1));
  sim.add(cx, cy, 1);
  sim.rings[2] = phase;
  sim.render(simOut);
  for (let i = 0; i < simOut.length; i++) {
    const v = simOut[i];
    const base = Math.max(0, v - 0.011);
    const wind = Math.min(0.48, base * 12.5);
    const active = Math.max(0, v - 0.052) / 0.948;
    simOut[i] = Math.min(1, wind + active * 0.72);
  }
  const result = upsampleBilinear(simOut, sw, sh, cols, rows);
  applyToneCurve(result, contrast, brightness, gamma);
  return result;
}

const C45 = Math.SQRT1_2;
const GOLD_DEEP: readonly [number, number, number] = [92, 61, 20];
const GOLD_RICH: readonly [number, number, number] = [230, 184, 87];
const GOLD_HOT: readonly [number, number, number] = [255, 242, 194];
const FOIL_PAPER: readonly [number, number, number] = [13, 12, 11];

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  out: [number, number, number],
): void {
  const k = clamp01(t);
  out[0] = a[0] + (b[0] - a[0]) * k;
  out[1] = a[1] + (b[1] - a[1]) * k;
  out[2] = a[2] + (b[2] - a[2]) * k;
}

function shadeFinishRgba(
  tones: Float32Array,
  w: number,
  h: number,
  stopsRgb: readonly [number, number, number][],
  finish: BackgroundFrameFinish,
  time: number,
  seedNum: number,
  glyphMask: Uint8Array | null = null,
  customBgRgb: readonly [number, number, number] | null = null,
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const rgbTmp: [number, number, number] = [0, 0, 0];
  const inkTmp: [number, number, number] = [0, 0, 0];
  const grainFrame = Math.floor(time * 24) + Math.round(seedNum * 13);
  const effectiveStops: readonly [number, number, number][] = customBgRgb
    ? [[customBgRgb[0], customBgRgb[1], customBgRgb[2]], ...stopsRgb.slice(1)]
    : stopsRgb;
  const groundRgb = customBgRgb ?? stopsRgb[0] ?? [11, 11, 10];
  const foilPaper = customBgRgb ?? FOIL_PAPER;
  const halftonePitch = Math.max(4, Math.min(6, Math.round(Math.min(w, h) * 0.14) || 6));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      let tone = clamp01(tones[k]);
      const o = k * 4;
      const gMask = glyphMask ? Math.min(1, (glyphMask[k] / 255) * 1.15) : 0;

      if (finish === 'grain') {
        const g = (hash3(x, y, grainFrame) - 0.5) * 0.14;
        sampleStops(effectiveStops, tone, rgbTmp);
        out[o] = Math.max(0, Math.min(255, Math.round(rgbTmp[0] + g * 255)));
        out[o + 1] = Math.max(0, Math.min(255, Math.round(rgbTmp[1] + g * 255)));
        out[o + 2] = Math.max(0, Math.min(255, Math.round(rgbTmp[2] + g * 255)));
        out[o + 3] = 255;
        continue;
      }

      if (finish === 'bayer') {
        const th = bayer(x, y, 8) * 0.38;
        sampleStops(effectiveStops, tone + th, rgbTmp);
      } else if (finish === 'halftone') {
        // 45-degree rotated lithographic halftone dot screen matching field-surface-shaders.ts
        const rx = x * C45 - y * C45;
        const ry = x * C45 + y * C45;
        const fx = (rx / halftonePitch) - Math.floor(rx / halftonePitch) - 0.5;
        const fy = (ry / halftonePitch) - Math.floor(ry / halftonePitch) - 0.5;
        const r = Math.hypot(fx, fy);
        const rad = Math.sqrt(Math.min(0.96, tone)) * 0.50;
        const dotMask = (1 - smoothstep(rad - 0.06, rad + 0.06, r)) * smoothstep(0.03, 0.12, tone);
        sampleStops(effectiveStops, Math.min(1, Math.max(0.18, tone * 0.92 + 0.16)), inkTmp);
        mixRgb(groundRgb, inkTmp, dotMask, rgbTmp);
      } else if (finish === 'mercury' || finish === 'prism' || finish === 'foil' || finish === 'silk') {
        const dx = x + 1 < w ? tones[k + 1] - tone : tone - (x > 0 ? tones[k - 1] : tone);
        const dy = y + 1 < h ? tones[k + w] - tone : tone - (y > 0 ? tones[k - w] : tone);
        const slope = Math.hypot(dx, dy);
        const shaped = tone ** 0.85;
        if (finish === 'mercury') {
          const spec = Math.max(0, Math.min(1, (-dx * 0.7 - dy * 0.7) * 6 + slope * 3.5));
          sampleStops(effectiveStops, shaped, rgbTmp);
          const sheen = spec * spec * 170;
          rgbTmp[0] = Math.min(255, rgbTmp[0] * 0.78 + sheen + 28);
          rgbTmp[1] = Math.min(255, rgbTmp[1] * 0.80 + sheen + 30);
          rgbTmp[2] = Math.min(255, rgbTmp[2] * 0.85 + sheen + 38);
          if (gMask > 0) {
            const etch = smoothstep(0.52, 0.92, shaped);
            const eR = rgbTmp[0] * 0.26 * (1 - etch) + (192 + 63 * shaped) * etch;
            const eG = rgbTmp[1] * 0.26 * (1 - etch) + (190 + 62 * shaped) * etch;
            const eB = rgbTmp[2] * 0.26 * (1 - etch) + (188 + 60 * shaped) * etch;
            const mixAmt = gMask * 0.72;
            rgbTmp[0] = rgbTmp[0] * (1 - mixAmt) + eR * mixAmt;
            rgbTmp[1] = rgbTmp[1] * (1 - mixAmt) + eG * mixAmt;
            rgbTmp[2] = rgbTmp[2] * (1 - mixAmt) + eB * mixAmt;
          }
        } else if (finish === 'prism') {
          const shift = Math.max(1, Math.round(2 + slope * 14));
          const tR = tones[y * w + Math.min(w - 1, x + shift)];
          const tB = tones[y * w + Math.max(0, x - shift)];
          const cR: [number, number, number] = [0, 0, 0];
          const cG: [number, number, number] = [0, 0, 0];
          const cB: [number, number, number] = [0, 0, 0];
          sampleStops(effectiveStops, tR, cR);
          sampleStops(effectiveStops, shaped, cG);
          sampleStops(effectiveStops, tB, cB);
          rgbTmp[0] = cR[0];
          rgbTmp[1] = cG[1];
          rgbTmp[2] = cB[2];
          if (gMask > 0) {
            const frostMix = gMask * (0.48 + 0.42 * shaped);
            rgbTmp[0] = Math.min(255, rgbTmp[0] * (1 - frostMix) + Math.min(255, rgbTmp[0] * 1.4 + 62) * frostMix);
            rgbTmp[1] = Math.min(255, rgbTmp[1] * (1 - frostMix) + Math.min(255, rgbTmp[1] * 1.4 + 68) * frostMix);
            rgbTmp[2] = Math.min(255, rgbTmp[2] * (1 - frostMix) + Math.min(255, rgbTmp[2] * 1.4 + 78) * frostMix);
          }
        } else if (finish === 'foil') {
          // 24K warm gold metallic ramp over blind-embossed obsidian cotton paper (matches field-surface-shaders.ts uSurface==9)
          const paperGrain = (hash3(x, y, 17) - 0.5) * 6;
          const paperLight = 0.78 + 0.42 * clamp01((-dx * 1.6 - dy * 1.6) * 0.5 + 0.5);
          const pR = foilPaper[0] * paperLight + paperGrain;
          const pG = foilPaper[1] * paperLight + paperGrain;
          const pB = foilPaper[2] * paperLight + paperGrain;
          const brush = (hash3(Math.floor(x * 0.16), Math.floor(y * 0.8), 31) - 0.5) * 0.22;
          const ndl = clamp01(0.5 + (-dx * 3.5 - dy * 3.5 + brush) * 0.7);
          const spec = clamp01((-dx * 0.65 - dy * 0.75 + slope * 0.8 + brush * 0.5) * 2.2) ** 2;
          const goldMid: [number, number, number] = [0, 0, 0];
          mixRgb(GOLD_DEEP, GOLD_RICH, clamp01(0.30 + shaped * 0.68 + ndl * 0.35), goldMid);
          mixRgb(goldMid, GOLD_HOT, clamp01(spec * 0.62), inkTmp);
          const plateCov = smoothstep(0.28, 0.74, shaped);
          const glyphCov = gMask * smoothstep(0.04, 0.22, shaped + slope * 2.5);
          const plateR = inkTmp[0] * (1 - gMask * 0.46) + GOLD_HOT[0] * (gMask * 0.18);
          const plateG = inkTmp[1] * (1 - gMask * 0.46) + GOLD_HOT[1] * (gMask * 0.18);
          const plateB = inkTmp[2] * (1 - gMask * 0.46) + GOLD_HOT[2] * (gMask * 0.18);
          let sR = pR * (1 - plateCov * 0.92) + plateR * (plateCov * 0.92);
          let sG = pG * (1 - plateCov * 0.92) + plateG * (plateCov * 0.92);
          let sB = pB * (1 - plateCov * 0.92) + plateB * (plateCov * 0.92);
          const stamp = glyphCov * (1 - plateCov * 0.65);
          rgbTmp[0] = sR * (1 - stamp) + inkTmp[0] * stamp;
          rgbTmp[1] = sG * (1 - stamp) + inkTmp[1] * stamp;
          rgbTmp[2] = sB * (1 - stamp) + inkTmp[2] * stamp;
        } else {
          // silk: contour-flowing woven satin threads + engraved micro-typography
          const weave = 0.06 * Math.sin((x + y) * 1.4 - time * 1.2) + 0.05 * Math.cos((x - y) * 0.7);
          const sheen = Math.max(0, (-dx * 0.6 - dy * 0.8) * 3.5);
          sampleStops(effectiveStops, clamp01(shaped + weave + sheen * 0.25), rgbTmp);
          if (gMask > 0) {
            const gMix = gMask * smoothstep(0.02, 0.16, shaped + slope * 2.0);
            const gR = Math.min(255, rgbTmp[0] * 1.25 + 48 + sheen * 60);
            const gG = Math.min(255, rgbTmp[1] * 1.25 + 46 + sheen * 58);
            const gB = Math.min(255, rgbTmp[2] * 1.25 + 44 + sheen * 56);
            rgbTmp[0] = rgbTmp[0] * (1 - gMix) + gR * gMix;
            rgbTmp[1] = rgbTmp[1] * (1 - gMix) + gG * gMix;
            rgbTmp[2] = rgbTmp[2] * (1 - gMix) + gB * gMix;
          }
        }
      } else {
        // gradient, plain, ascii, hybrid
        sampleStops(effectiveStops, tone, rgbTmp);
      }

      out[o] = Math.max(0, Math.min(255, Math.round(rgbTmp[0])));
      out[o + 1] = Math.max(0, Math.min(255, Math.round(rgbTmp[1])));
      out[o + 2] = Math.max(0, Math.min(255, Math.round(rgbTmp[2])));
      out[o + 3] = 255;
    }
  }
  return out;
}

function maybeApplyDither(
  rgba: Uint8Array,
  width: number,
  height: number,
  paletteHex: readonly string[],
  options: BackgroundFrameOptions,
  time: number,
): boolean {
  const hasAlgo = !!options.ditherAlgorithm && options.ditherAlgorithm !== 'none';
  const hasFlag = options.dither === true || (typeof options.dither === 'number' && Number.isFinite(options.dither) && options.dither > 0);
  if (!hasAlgo && !hasFlag) return false;
  const algorithm: DitherAlgorithm = options.ditherAlgorithm ?? 'bayer8';
  const amount = typeof options.dither === 'number' && Number.isFinite(options.dither) ? Math.max(0, Math.min(1, options.dither)) : 1;
  const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  ditherPixels(
    clamped,
    width,
    height,
    {
      algorithm,
      palette: 'custom',
      colors: [...paletteHex],
      scale: 1,
      amount,
      threshold: 0.5,
      motion: 'none',
      speed: 0,
      direction: 45,
      colorSpace: options.ditherColorSpace ?? 'oklab',
      linear: true,
      serpentine: true,
    },
    time,
  );
  return true;
}

/** Projects dithered RGBA pixels back onto [0..1] tonal space via their nearest palette stop so dithering drives glyph selection too. */
function tonesFromDitheredRgba(
  rgba: Uint8Array,
  stopsRgb: readonly [number, number, number][],
): Float32Array {
  const n = (rgba.length / 4) | 0;
  const out = new Float32Array(n);
  const maxIdx = Math.max(1, stopsRgb.length - 1);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
    let best = 0, bestD = Infinity;
    for (let s = 0; s < stopsRgb.length; s++) {
      const dr = r - stopsRgb[s][0], dg = g - stopsRgb[s][1], db = b - stopsRgb[s][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) { bestD = d; best = s; }
    }
    out[i] = best / maxIdx;
  }
  return out;
}

function buildGridFromTones(
  tones: Float32Array,
  columns: number,
  rows: number,
  rgba: Uint8Array,
  charsetStr: string,
  cellAspect: number,
  background: 'dark' | 'light',
  glyphOrder: 'tone' | 'text' | 'scatter' = 'tone',
): AsciiGrid {
  const glyphs = Array.from(charsetStr);
  const gMax = Math.max(0, glyphs.length - 1);
  const visibleGlyphs = glyphs.length > 1 && glyphs[0] === ' ' ? glyphs.slice(1) : glyphs.filter(g => g !== ' ');
  const visLen = Math.max(1, visibleGlyphs.length);
  const rowStep = Math.floor(visLen * 0.38) + 1;
  const total = columns * rows;
  const lines = new Array<string>(rows);
  const colors = new Uint8Array(total * 3);

  for (let y = 0; y < rows; y++) {
    let rowStr = '';
    for (let x = 0; x < columns; x++) {
      const k = y * columns + x;
      const t = clamp01(tones[k]);
      let ch: string;
      if (glyphOrder === 'scatter') {
        if (t <= 0.008) ch = ' ';
        else {
          const pick = cellHash(x, y);
          ch = visibleGlyphs[Math.min(visLen - 1, Math.floor(pick * visLen))] ?? ' ';
        }
      } else if (glyphOrder === 'text') {
        if (t <= 0.015) ch = ' ';
        else ch = visibleGlyphs[(x + y * rowStep) % visLen] ?? ' ';
      } else {
        const gi = gMax > 0 ? Math.min(gMax, Math.max(0, Math.round(t * gMax))) : 0;
        ch = glyphs[gi] ?? ' ';
      }
      rowStr += ch;
      const o = k * 4;
      const c = k * 3;
      colors[c] = rgba[o];
      colors[c + 1] = rgba[o + 1];
      colors[c + 2] = rgba[o + 2];
    }
    lines[y] = rowStr;
  }

  return { columns, rows, lines, colors, background, cellAspect };
}

/** Rasterizes anti-aliased halftone circles per cell (`mark: 'dot'` in `plain` finish). */
function rasterizeDotGrid(
  tones: Float32Array,
  cellRgba: Uint8Array,
  cols: number,
  rows: number,
  pixelW: number,
  pixelH: number,
  groundRgb: readonly [number, number, number],
  dotScale = 0.68,
): Uint8Array {
  const out = new Uint8Array(pixelW * pixelH * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = groundRgb[0];
    out[i + 1] = groundRgb[1];
    out[i + 2] = groundRgb[2];
    out[i + 3] = 255;
  }
  const cw = pixelW / Math.max(1, cols);
  const ch = pixelH / Math.max(1, rows);
  const maxR = Math.min(cw, ch) * 0.5 * dotScale;
  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * ch;
    const y0 = Math.max(0, Math.floor(r * ch));
    const y1 = Math.min(pixelH, Math.ceil((r + 1) * ch));
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const tone = clamp01(tones[k]);
      if (tone <= 0.008) continue;
      const rad = Math.sqrt(tone) * maxR;
      if (rad < 0.25) continue;
      const cx = (c + 0.5) * cw;
      const x0 = Math.max(0, Math.floor(c * cw));
      const x1 = Math.min(pixelW, Math.ceil((c + 1) * cw));
      const cr = cellRgba[k * 4], cg = cellRgba[k * 4 + 1], cb = cellRgba[k * 4 + 2];
      for (let py = y0; py < y1; py++) {
        const dy = py + 0.5 - cy;
        for (let px = x0; px < x1; px++) {
          const dist = Math.hypot(px + 0.5 - cx, dy);
          const cov = clamp01(0.5 + rad - dist);
          if (cov <= 0) continue;
          const o = (py * pixelW + px) * 4;
          out[o] = Math.round(out[o] * (1 - cov) + cr * cov);
          out[o + 1] = Math.round(out[o + 1] * (1 - cov) + cg * cov);
          out[o + 2] = Math.round(out[o + 2] * (1 - cov) + cb * cov);
        }
      }
    }
  }
  return out;
}

function resampleNearestRgba(
  src: Uint8Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8Array {
  if (sw === dw && sh === dh) return src;
  const dst = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / dw));
      const si = (sy * sw + sx) * 4;
      const di = (y * dw + x) * 4;
      dst[di] = src[si];
      dst[di + 1] = src[si + 1];
      dst[di + 2] = src[si + 2];
      dst[di + 3] = src[si + 3];
    }
  }
  return dst;
}

function extractMaskChannel(rgba: Uint8Array): Uint8Array {
  const n = (rgba.length / 4) | 0;
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = rgba[i * 4];
  return mask;
}

function buildSubcellMarkGrid(
  subTones: Float32Array,
  columns: number,
  rows: number,
  cellRgba: Uint8Array,
  mark: 'braille' | 'octant',
  cellAspect: number,
  background: 'dark' | 'light',
): AsciiGrid {
  const sw = columns * 2;
  const table = mark === 'octant' ? OCTANT_MAP : BRAILLE_2X4;
  const lines = new Array<string>(rows);
  const colors = new Uint8Array(columns * rows * 3);
  for (let r = 0; r < rows; r++) {
    let rowStr = '';
    const syBase = r * 4;
    for (let c = 0; c < columns; c++) {
      let bits = 0;
      const sxBase = c * 2;
      for (let sy = 0; sy < 4; sy++) {
        const sRow = (syBase + sy) * sw + sxBase;
        for (let sx = 0; sx < 2; sx++) {
          const v = clamp01(subTones[sRow + sx]);
          if (v <= 0.01) continue;
          const th = bayer(sxBase + sx, syBase + sy, 8) + 0.5;
          if (v > th) bits |= 1 << (sy * 2 + sx);
        }
      }
      rowStr += table[bits];
      const k = r * columns + c;
      const o = k * 4;
      const ci = k * 3;
      colors[ci] = cellRgba[o];
      colors[ci + 1] = cellRgba[o + 1];
      colors[ci + 2] = cellRgba[o + 2];
    }
    lines[r] = rowStr;
  }
  return { columns, rows, lines, colors, background, cellAspect };
}

function meanSubcell2x4(subTones: Float32Array, columns: number, rows: number): Float32Array {
  const sw = columns * 2;
  const out = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    const syBase = r * 4;
    for (let c = 0; c < columns; c++) {
      const sxBase = c * 2;
      let sum = 0;
      for (let sy = 0; sy < 4; sy++) {
        const sRow = (syBase + sy) * sw + sxBase;
        sum += subTones[sRow] + subTones[sRow + 1];
      }
      out[r * columns + c] = sum * 0.125;
    }
  }
  return out;
}

/**
 * Deterministically renders a single frame of any of the 25 curated Asciify backgrounds
 * in pure Node.js (zero DOM, zero WebGL).
 */
export function renderBackgroundFrame(
  presetId: string,
  options?: BackgroundFrameOptions & { format?: 'grid' },
): AsciiGrid;
export function renderBackgroundFrame(
  presetId: string,
  options: BackgroundFrameOptions & { format: 'rgba' | 'png' },
): Uint8Array;
export function renderBackgroundFrame(
  presetId: string,
  options: BackgroundFrameOptions & { format: 'svg' | 'text' | 'ansi' },
): string;
export function renderBackgroundFrame(
  presetId: string,
  options?: BackgroundFrameOptions,
): AsciiGrid | Uint8Array | string;
export function renderBackgroundFrame(
  presetId: string,
  options: BackgroundFrameOptions = {},
): AsciiGrid | Uint8Array | string {
  const spec = resolvePreset(presetId);
  const format: BackgroundFrameFormat = options.format ?? 'grid';
  // Auto-upgrade pixel shader finishes (`grain`/`gradient`/`halftone`) -> `'hybrid'` when explicit charset or 2×4 mark is passed (matches shaders.ts:24-29).
  let finish: BackgroundFrameFinish = options.finish ?? spec.finish;
  if (!options.finish && spec.isShader) {
    if (options.mark === 'dot') finish = 'halftone';
    else if (
      (options.charset || options.mark === 'braille' || options.mark === 'octant') &&
      (spec.finish === 'grain' || spec.finish === 'gradient' || spec.finish === 'halftone')
    ) {
      finish = 'hybrid';
    }
  }
  const isLuxury = finish === 'mercury' || finish === 'prism' || finish === 'foil' || finish === 'silk';
  const shaderChars = finish === 'ascii' || finish === 'hybrid' || isLuxury;

  // Match browser markOf() + mountField(): shader-char finishes switch dot presets to glyphs unless mark is explicit.
  const effectiveMark: 'glyph' | 'dot' | 'braille' | 'octant' =
    options.mark ?? (options.charset ? 'glyph' : shaderChars && spec.mark === 'dot' ? 'glyph' : spec.mark ?? 'glyph');
  const isSubcellMark = effectiveMark === 'braille' || effectiveMark === 'octant';

  // Match browser SCATTER_LOOK & wordField glyphOrder / charset defaults.
  const effectiveGlyphOrder: 'tone' | 'text' | 'scatter' =
    options.glyphOrder ??
    (spec.glyphOrder === 'scatter'
      ? options.texture === 'ramp'
        ? 'tone'
        : 'scatter'
      : options.texture === 'letters' && effectiveMark === 'glyph'
        ? 'scatter'
        : 'tone');

  let rawCharset: string;
  if (options.charset) {
    rawCharset = resolveCharset(options.charset) ?? options.charset;
  } else if (spec.id === 'wordField' && options.text && options.text.trim()) {
    const cleanWord = options.text.replace(/\s+/g, '').toUpperCase();
    rawCharset = effectiveGlyphOrder === 'text' ? ` ${cleanWord}` : ` .,:-+${cleanWord}`;
  } else if (effectiveGlyphOrder === 'text' && options.text && options.text.trim()) {
    rawCharset = ` ${options.text.replace(/\s+/g, '')}`;
  } else if (effectiveMark === 'dot') {
    rawCharset = DOT_GRID_CHARSET;
  } else if (spec.glyphOrder === 'scatter' && options.texture === 'ramp') {
    rawCharset = SIM_RAMP;
  } else if (effectiveGlyphOrder === 'scatter' && spec.glyphOrder !== 'scatter') {
    rawCharset = SCATTER_LETTERS;
  } else {
    rawCharset = resolveCharset(spec.charset) ?? spec.charset;
  }
  const charsetStr = rawCharset || ' .:-=+*#%@';

  const cellAspect =
    typeof options.cellAspect === 'number' && Number.isFinite(options.cellAspect) && options.cellAspect > 0
      ? options.cellAspect
      : isSubcellMark
        ? 2
        : isWideCharset(charsetStr) || effectiveMark === 'dot'
          ? 1
          : 2;

  const fps = typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30;
  const rawTime =
    typeof options.time === 'number' && Number.isFinite(options.time)
      ? options.time
      : (typeof options.frame === 'number' && Number.isFinite(options.frame) ? options.frame : 0) / fps;
  const speed = typeof options.speed === 'number' && Number.isFinite(options.speed) ? options.speed : spec.speed;
  const time = rawTime * speed;
  const seedNum = hashSeed(options.seed);

  // Palette parity: `plain` finish without explicit palette always uses neutral monochrome graphite (`obsidian` / `paper`)
  // even on `shader*` presets (matching shaders.ts:34-43); non-shader presets upgrade to `'thermal-violet'` in shader finishes.
  const customBgRgb = options.background ? parseHexRgb(options.background) : null;
  const customBgLight = customBgRgb
    ? 0.299 * customBgRgb[0] + 0.587 * customBgRgb[1] + 0.114 * customBgRgb[2] > 140
    : false;
  const defaultPaletteName =
    finish === 'plain'
      ? (customBgLight ? 'paper' : 'obsidian')
      : spec.isShader
        ? spec.palette
        : 'thermal-violet';
  const paletteHex = resolvePaletteStops(options.palette, defaultPaletteName);
  const stopsRgb = paletteHex.map(parseHexRgb);
  const groundHex = options.background ?? paletteHex[0] ?? '#0b0b0a';
  const groundRgb = parseHexRgb(groundHex);
  const groundTone: 'dark' | 'light' =
    0.299 * groundRgb[0] + 0.587 * groundRgb[1] + 0.114 * groundRgb[2] > 140 ? 'light' : 'dark';
  const inkRgb = stopsRgb[stopsRgb.length - 1] ?? [240, 240, 240];

  // Tone curve parity with kit/backgrounds/*.ts & gpu.ts:43
  let defaultContrast = spec.contrast ?? 1;
  let defaultBrightness = spec.brightness ?? 0;
  let defaultGamma = 1;
  if (spec.id === 'fluid') {
    defaultContrast = finish !== 'plain' ? 1.05 : FLUID_CONTRAST;
    defaultBrightness = finish !== 'plain'
      ? 0
      : (0.5 - 128 / 255) * (FLUID_CONTRAST - 1) - 0.5 / Math.max(1, Array.from(charsetStr).length - 1);
  } else if (spec.id === 'zine' && effectiveMark === 'glyph' && finish === 'plain') {
    defaultContrast = 0.96;
    defaultBrightness = -0.05;
  } else if (spec.glyphOrder === 'scatter' && options.texture === 'ramp') {
    defaultBrightness = -0.03;
    defaultGamma = 1.8;
  } else if (!spec.isShader && finish !== 'plain') {
    defaultContrast = Math.max(1.08, defaultContrast);
    defaultBrightness = Math.max(0.02, defaultBrightness);
  }
  const contrast = typeof options.contrast === 'number' && Number.isFinite(options.contrast) ? Math.max(0, Math.min(4, options.contrast)) : defaultContrast;
  const brightness = typeof options.brightness === 'number' && Number.isFinite(options.brightness) ? Math.max(-1, Math.min(1, options.brightness)) : defaultBrightness;
  const gamma = typeof options.gamma === 'number' && Number.isFinite(options.gamma) ? Math.max(0.1, Math.min(5, options.gamma)) : defaultGamma;

  const isPixelFormat = format === 'rgba' || format === 'png';
  const cellPx = typeof options.cellSize === 'number' && Number.isFinite(options.cellSize) && options.cellSize > 0
    ? Math.max(2, Math.min(256, options.cellSize))
    : 8;
  const optCols = typeof options.cols === 'number' && Number.isFinite(options.cols) && options.cols > 0 ? options.cols : undefined;
  const optRows = typeof options.rows === 'number' && Number.isFinite(options.rows) && options.rows > 0 ? options.rows : undefined;
  const optWidth = typeof options.width === 'number' && Number.isFinite(options.width) && options.width > 0 ? options.width : undefined;
  const optHeight = typeof options.height === 'number' && Number.isFinite(options.height) && options.height > 0 ? options.height : undefined;

  const cols = Math.max(
    2,
    Math.round(
      optCols ??
        (optWidth ? Math.max(4, optWidth / cellPx) : isPixelFormat ? 40 : 80),
    ),
  );
  const rows = Math.max(
    2,
    Math.round(
      optRows ??
        (optHeight ? Math.max(4, optHeight / (cellPx * cellAspect)) : isPixelFormat ? 22 : 40),
    ),
  );
  const pixelW = Math.max(2, Math.round(optWidth ?? cols * cellPx));
  const pixelH = Math.max(2, Math.round(optHeight ?? Math.round(rows * cellPx * cellAspect)));

  const buildCellGrid = (gridFinish: BackgroundFrameFinish, liftHybridInk = false): AsciiGrid => {
    let grid: AsciiGrid;
    let effectiveTones: Float32Array;
    if (isSubcellMark) {
      const subTones = evaluateTones(spec, cols * 2, rows * 4, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
      effectiveTones = meanSubcell2x4(subTones, cols, rows);
      const cellRgba = shadeFinishRgba(effectiveTones, cols, rows, stopsRgb, gridFinish, time, seedNum, null, customBgRgb);
      maybeApplyDither(cellRgba, cols, rows, paletteHex, options, time);
      grid = buildSubcellMarkGrid(subTones, cols, rows, cellRgba, effectiveMark, cellAspect, groundTone);
    } else {
      const gridTones = evaluateTones(spec, cols, rows, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
      const gridRgba = shadeFinishRgba(gridTones, cols, rows, stopsRgb, gridFinish, time, seedNum, null, customBgRgb);
      const didDither = maybeApplyDither(gridRgba, cols, rows, paletteHex, options, time);
      effectiveTones = didDither ? tonesFromDitheredRgba(gridRgba, stopsRgb) : gridTones;
      grid = buildGridFromTones(effectiveTones, cols, rows, gridRgba, charsetStr, cellAspect, groundTone, effectiveGlyphOrder);
    }
    if (liftHybridInk && grid.colors) {
      // Lift etched glyph ink above the underlying gradient (matches field-surface-shaders.ts uSurface==2).
      const liftTmp: [number, number, number] = [0, 0, 0];
      const colors = grid.colors;
      for (let k = 0; k < effectiveTones.length; k++) {
        const tCol = clamp01(effectiveTones[k]);
        sampleStops(stopsRgb, Math.min(1, Math.max(0.25, tCol + 0.22)), liftTmp);
        const hiMix = smoothstep(0.42, 0.92, tCol) * 0.62;
        const c = k * 3;
        colors[c] = Math.round(liftTmp[0] * (1 - hiMix) + inkRgb[0] * hiMix);
        colors[c + 1] = Math.round(liftTmp[1] * (1 - hiMix) + inkRgb[1] * hiMix);
        colors[c + 2] = Math.round(liftTmp[2] * (1 - hiMix) + inkRgb[2] * hiMix);
      }
    }
    return grid;
  };

  // Pixel formats (`rgba` / `png`)
  if (isPixelFormat) {
    let rgba: Uint8Array;
    if (finish === 'plain' && effectiveMark === 'dot') {
      const gridTones = evaluateTones(spec, cols, rows, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
      const gridRgba = shadeFinishRgba(gridTones, cols, rows, stopsRgb, 'plain', time, seedNum, null, customBgRgb);
      const didDither = maybeApplyDither(gridRgba, cols, rows, paletteHex, options, time);
      const effectiveTones = didDither ? tonesFromDitheredRgba(gridRgba, stopsRgb) : gridTones;
      rgba = rasterizeDotGrid(effectiveTones, gridRgba, cols, rows, pixelW, pixelH, groundRgb);
    } else if (finish === 'plain' || finish === 'ascii' || finish === 'hybrid') {
      const grid = buildCellGrid(finish === 'plain' ? 'plain' : 'gradient', finish === 'hybrid');
      const cellH = Math.max(8, Math.round(pixelH / Math.max(1, rows)));
      if (finish === 'hybrid') {
        // Rasterize lifted etched glyphs onto transparent alpha so hybrid compositing stays crisp over any background.
        const raster = rasterizeGrid(grid, {
          size: cellH,
          ink: inkRgb,
          background: null,
          color: true,
        });
        const glyphLayer = resampleNearestRgba(raster.data, raster.width, raster.height, pixelW, pixelH);
        const bgTones = evaluateTones(spec, pixelW, pixelH, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
        const bgLayer = shadeFinishRgba(bgTones, pixelW, pixelH, stopsRgb, 'gradient', time, seedNum, null, customBgRgb);
        maybeApplyDither(bgLayer, pixelW, pixelH, paletteHex, options, time);
        rgba = new Uint8Array(pixelW * pixelH * 4);
        for (let i = 0; i < rgba.length; i += 4) {
          const inkMix = (glyphLayer[i + 3] / 255) * 0.85;
          rgba[i] = Math.round(bgLayer[i] * (1 - inkMix) + glyphLayer[i] * inkMix);
          rgba[i + 1] = Math.round(bgLayer[i + 1] * (1 - inkMix) + glyphLayer[i + 1] * inkMix);
          rgba[i + 2] = Math.round(bgLayer[i + 2] * (1 - inkMix) + glyphLayer[i + 2] * inkMix);
          rgba[i + 3] = 255;
        }
      } else {
        const raster = rasterizeGrid(grid, {
          size: cellH,
          ink: inkRgb,
          background: groundRgb,
          color: true,
        });
        rgba = resampleNearestRgba(raster.data, raster.width, raster.height, pixelW, pixelH);
      }
    } else if (isLuxury) {
      // Luxury finishes (`mercury`, `prism`, `foil`, `silk`): render rasterized glyphs into the optical surface.
      // Never re-quantize the finished optical surface (especially 24K gold foil) back into `paletteHex`.
      const grid = buildCellGrid('gradient');
      const cellH = Math.max(8, Math.round(pixelH / Math.max(1, rows)));
      const maskRaster = rasterizeGrid(grid, {
        size: cellH,
        ink: [255, 255, 255],
        background: [0, 0, 0],
        color: false,
      });
      const resampledMask = resampleNearestRgba(maskRaster.data, maskRaster.width, maskRaster.height, pixelW, pixelH);
      const glyphMask = extractMaskChannel(resampledMask);
      const pixTones = evaluateTones(spec, pixelW, pixelH, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
      rgba = shadeFinishRgba(pixTones, pixelW, pixelH, stopsRgb, finish, time, seedNum, glyphMask, customBgRgb);
    } else {
      // Pure pixel finishes (`grain`, `gradient`, `bayer`, `halftone`): apply dither once directly to shaded RGBA.
      const pixTones = evaluateTones(spec, pixelW, pixelH, pixelW, pixelH, time, seedNum, finish, contrast, brightness, gamma);
      rgba = shadeFinishRgba(pixTones, pixelW, pixelH, stopsRgb, finish, time, seedNum, null, customBgRgb);
      maybeApplyDither(rgba, pixelW, pixelH, paletteHex, options, time);
    }
    return format === 'png' ? encodePng([{ data: rgba, width: pixelW, height: pixelH }], [0], false) : rgba;
  }

  // Grid & markup formats (`grid`, `text`, `ansi`, `svg`)
  const grid = buildCellGrid(finish);

  if (format === 'text') return gridToText(grid);
  if (format === 'ansi') return gridToAnsi(grid, { color: 'truecolor' });
  if (format === 'svg') return gridToSvg(grid, { background: groundHex });
  return grid;
}
