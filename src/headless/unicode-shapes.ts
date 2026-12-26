/**
 * Perceptual 3×5 shape-matched Japanese Kanji & Katakana rendering (zero runtime dependencies).
 *
 * Unlike brightness-only character ramps that scatter arbitrary CJK characters by average darkness,
 * `toUnicodeShapeGrid()` matches each image cell's 15-dimensional 3×5 sub-cell stroke distribution
 * + tone against real measured Hiragino Sans stroke geometry (`一 丨 丿 八 人 十 口 山 川 日 月 木 森 霧…`)
 * so horizons pick horizontal strokes, cheekbones pick diagonals, and architecture picks frames.
 */
import { levelsOf, type AsciiGrid, type AsciiPixels } from './grid';

export type UnicodeShapePresetName = 'kanji' | 'katakana';

export interface UnicodeShapePreset {
  readonly name: UnicodeShapePresetName;
  readonly chars: readonly string[];
  /** `chars.length * 15` normalized 3×5 sub-cell stroke coverage values (`0..255`). */
  readonly coverage: Uint8Array;
  /** `chars.length` measured linear ink density values (`0..1`). */
  readonly ink: Float32Array;
  /** Recommended cell aspect ratio (`height / width`: `1.05` for square Kanji, `1.85` for half-width Katakana). */
  readonly cellAspect: number;
  readonly font: string;
}

export interface UnicodeShapeGridOptions {
  /** Which measured Unicode shape alphabet to use: `'kanji'` (49 ideographs, incl. all `CHARACTER_SETS.kanji` glyphs) or `'katakana'` (48 half-width kana). Default `'kanji'`. */
  preset?: UnicodeShapePresetName;
  /** Characters across. Default `60` for kanji, `80` for katakana. Alias: `cols`. */
  columns?: number;
  /** Alias for `columns`. */
  cols?: number;
  /** Rows down; default derived from image aspect and `cellAspect`. */
  rows?: number;
  /** Cell height/width ratio override. */
  cellAspect?: number;
  /** Ground tone: `'dark'` (light glyphs on dark, default) or `'light'` (dark ink on light). */
  background?: 'dark' | 'light';
  /** Stretch levels to 1st–99th percentile (`'auto'`, default) or `'none'`. */
  levels?: 'auto' | 'none';
  /** Contrast multiplier around midtone. Default `1.1`. */
  contrast?: number;
  /** Per-cell shape contrast push (`1..3.5`). Higher emphasizes strokes/edges. Default `1.8`. */
  sharpness?: number;
  /** Serpentine tone error diffusion (`true`, default) or `false`. */
  dither?: boolean;
  /** Preserve per-cell average RGB color. Default `false`. */
  color?: boolean;
}

interface RawUnicodePreset {
  readonly chars: string;
  readonly coverage: string;
  readonly ink: readonly number[];
  readonly cellAspect: number;
  readonly font: string;
}

// Measured from Hiragino Sans W4 outlines (3×5 sub-cell coverage + linear ink density)
const RAW_UNICODE_SHAPES: Record<UnicodeShapePresetName, RawUnicodePreset> = {
  kanji: {
    chars: ' 一丨丿丶乙二三八人十丁厂力刀口山川土工大中日月木水火田目白石竹米糸車金門雨雲森霧小本長間語書曜驚',
    coverage: 'AAAAAAAAAAAAAAAAAAAAAAAALEksAQABAAAAAAAAABYAADYAADYAADYAABsAABAEADYBADsABkQAGgQAAAAAAC8AAEwAAAgAAAAADyQJE2cXEjcAPgM4E0gTAAAAIVkfAAAAK0krChAKDyQPFTMVF1gXCg8KJkAmADwAAl8BIy4iRQBECgAJABUAAEAAAGQAHkgkIwAiABoAADYAN3o3ADYAAB4AM1QzATYBADYAATcAAiwAG0kqNgsHNAAAOAAADQAAABgAKXUrADUyHCg0HiMYJEkjBTs2ADc0NR04ERsNFS8VPSQ9NQA1R1NIDQANABYAHzUfMzUzPVI9JCklFw4WNDMzNDMzOjEzDgARABYAATMBInQjATMBLUgtAQABKHkoADYAF1MXGysbABQAM3gzAV0BF1QfJQAkABcANnM2R21IEzkTABwAHFEbMwA0PlE+OSw5FyAXD0kWMVE5NDI3OSQ1GBgYAB4AMIowEoQPOjM6ABUAABUALlAoD5QQQTdFAS8BABYAITglKV8eE18XJgAnJ0wnMDAxR25IPVE9GyAbHFEbPlA9PUk8OjQ6GCAXABkAOlk5QFFAMwg0I0AjLk4uAzMBSFw8NlZACgsREhUAUHI/OiEzJwwzEh8UDx0PIkkhMLQvQkhEABUAABYAH3AIL4tPJ0UwFBsVARcBRaRFO2c7R6VIABoAACQAL3QuP4tAIUkcKkooIzgkRHZFRTZFMAAwFwcmMVQxNG4zQGhCP2RAFRkkH04eUYVQLnYuMHlFIjkaARUBO6o3V2dSUXFEGRoRG00cVJRUUIlFVYdPHCYbABkAFTEWMzE1LjEuCDcAABoANIQ0F20UQ2ZEACAAFT4gNF4nVXFFL00lNx81KDUoVHZUN2E2M4swIRYzKDsuQV4wP1pIQV5BN0w3GEQbQYBTRoNIPXY/JjgoJjUsTWdXXmVHXXZMDEAxM0kjWH1JOX86P4FAKDQw',
    ink: [0.0,0.0427,0.0553,0.0623,0.0343,0.1334,0.0914,0.1225,0.1123,0.1025,0.1037,0.1036,0.0874,0.1406,0.1475,0.1585,0.1595,0.1451,0.1239,0.1263,0.143,0.1624,0.1778,0.1759,0.1611,0.1575,0.138,0.2199,0.2033,0.1783,0.1805,0.1594,0.1834,0.1733,0.2309,0.2098,0.1924,0.2451,0.2607,0.2376,0.2943,0.1238,0.1787,0.2264,0.2534,0.2582,0.2728,0.2829,0.2836],
    cellAspect: 1.05,
    font: '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif',
  },
  katakana: {
    chars: ' ･ｰﾉﾚﾄｲﾆﾘｼﾂﾐｸｹｺｻｾｿﾀﾁﾃﾅﾇﾈﾊﾋﾌﾍﾎﾏﾑﾒﾓﾔﾕﾖﾗﾙﾛﾜｦﾝｶｷｽｴｵｱ',
    coverage: 'AAAAAAAAAAAAAAAAAAAAAAAAADEAACAAAAAAAAAAAAAABykMBiQKAAAAAAAAAAAAACkVAEkABkoAAAAAAAAAAD0AAEUcAIoIAAIAAAQAAEEAAHwRAEEFAAoAAAAAADEWDnYAAEAAAAoAAAAAAEwHAAAAC08VAAAAAAoCAGoVAFcRAFAAAAEAAAAAADIPCEUrBF8AAQIAAAAADmA1AE0XAEwAAAAAAAAAAE0HAFECAl4LAAECAAYAAGocCVUSAFAAAAgAAAEAAHAXEVwAAE0AAAYAAAAAAlYjABgpBFgmAAAAABEADZwXAG8AAEgAAAEAAAAAAFkUDX8eAGQPAAAAAAAACEEtAE4OAEwAAAEAAAkAAGcmCnMXAFEAAAsAAAAAAmoIC3QWAEoAAAgAAAAAAEYIC3YUAEoAAAEAAAgABVwKBVsKAEkAAAAAAAAAAWEbAHcBBGMKAAAAAAgAA3ILAXoFD1EaAA4AAAAAAHMAAHkNGCwuAAAAAAAAAFAKAHAAAHARAAEAAAAAB1cnADoMAFAAAAAAAAAAAEgAHGYIAQUoAAAAAAQACnITAYUVGFkuAAwAAAAAClMuAHsEAD8AAAAAAAEAAEQAAG0IEX45AAADAAAAAEkJAHoACVcTAQEAAAAABGwNC3QUAE8RAAAAAAUACHYoBmcWAD8AAAwAAAAAAGcBAEEADWQVAAAAAAAABFcgAVolBlkkAAAAAAAABGQKBEMjAFAAAAAAAAAAAHQAAH0XFYgiAgMAAAAAEF0mFjI2F2s2AAAAAAAAEmcwCTUgAEoAAAAAAAAABVUuAXcNAE4AAAAAAAAABzYeADgYCEwAAAAAAAMACHMPAUw0CmMoAw0BAAMABnIJCG8UBkwAAA4AAAAAAG4DAF0AEkspAAAAAAAAAmQMAEAADGQVAAAAAAIAB3YVAHcAD2MAAAwAAAAAB2EwAF4EBz8AAAAA',
    ink: [0.0,0.021,0.0293,0.0563,0.0803,0.0756,0.0727,0.0509,0.0846,0.0753,0.0888,0.0725,0.0892,0.0855,0.0831,0.103,0.1033,0.0751,0.1022,0.0904,0.0792,0.0771,0.0939,0.1045,0.0948,0.087,0.0741,0.0668,0.1235,0.0863,0.1014,0.0837,0.0962,0.098,0.0794,0.0999,0.079,0.1205,0.1197,0.0879,0.0911,0.0666,0.114,0.096,0.0892,0.0814,0.1028,0.084],
    cellAspect: 1.85,
    font: '"Hiragino Sans", "Noto Sans JP", ui-monospace, monospace',
  },
};

export const UNICODE_SHAPE_PRESETS: readonly UnicodeShapePresetName[] = ['kanji', 'katakana'];

const presetCache = /*#__PURE__*/ new Map<UnicodeShapePresetName, UnicodeShapePreset>();

function decodeB64(b64: string): Uint8Array {
  if (typeof atob === 'function') return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return Uint8Array.from((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64'));
}

/** Returns the measured 3×5 stroke-shape preset for `'kanji'` or `'katakana'` with zero DOM dependency. */
export function getUnicodeShapePreset(name: UnicodeShapePresetName): UnicodeShapePreset {
  let cached = presetCache.get(name);
  if (cached) return cached;
  const raw = RAW_UNICODE_SHAPES[name];
  if (!raw) throw new Error(`Unknown unicode shape preset: ${String(name)}`);
  cached = {
    name,
    chars: Array.from(raw.chars),
    coverage: decodeB64(raw.coverage),
    ink: Float32Array.from(raw.ink),
    cellAspect: raw.cellAspect,
    font: raw.font,
  };
  presetCache.set(name, cached);
  return cached;
}

const TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const toSrgbByte = (v: number) => Math.max(0, Math.min(255, Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055))));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Converts any RGBA/RGB/grey pixel buffer into a 3×5 shape-matched Japanese Kanji or Katakana `AsciiGrid`.
 * Pure, synchronous, zero dependencies (runs in Node, CLI, edge workers, and browsers).
 */
export function toUnicodeShapeGrid(pixels: AsciiPixels, options: UnicodeShapeGridOptions = {}): AsciiGrid {
  const { width, height, data } = pixels;
  const channels = pixels.channels ?? 4;
  if (!(width > 0 && height > 0) || data.length < width * height * channels) {
    throw new Error('toUnicodeShapeGrid needs width × height × channels pixel values.');
  }

  const presetName = options.preset ?? 'kanji';
  const preset = getUnicodeShapePreset(presetName);
  const columns = Math.max(1, Math.round(options.columns ?? options.cols ?? (presetName === 'kanji' ? 56 : 80)));
  const cellAspect = options.cellAspect && options.cellAspect > 0 ? options.cellAspect : preset.cellAspect;
  const rows = Math.max(1, Math.round(options.rows ?? (columns * (height / width)) / cellAspect));
  const light = options.background === 'light';
  const contrast = options.contrast ?? 1.12;
  const sharpness = Math.max(1, Math.min(3.5, options.sharpness ?? 1.8));
  const useDither = options.dither !== false;
  const useColor = !!options.color;

  // Sample into a 3×5 sub-cell buffer (`pw = cols*3`, `ph = rows*5`)
  const pw = columns * 3;
  const ph = rows * 5;
  const nSub = pw * ph;
  const subLuma = new Float32Array(nSub);
  const subCnt = new Float32Array(nSub);
  const cellR = useColor ? new Float32Array(columns * rows) : null;
  const cellG = useColor ? new Float32Array(columns * rows) : null;
  const cellB = useColor ? new Float32Array(columns * rows) : null;
  const cellCnt = useColor ? new Float32Array(columns * rows) : null;
  const ground = light ? 1 : 0;

  for (let y = 0; y < height; y++) {
    const sy = Math.min(ph - 1, Math.floor((y * ph) / height));
    const cr = Math.min(rows - 1, Math.floor(sy / 5));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(pw - 1, Math.floor((x * pw) / width));
      const i = (y * width + x) * channels;
      let r: number, g: number, b: number;
      if (channels === 1) r = g = b = TO_LIN[data[i] & 255];
      else { r = TO_LIN[data[i] & 255]; g = TO_LIN[data[i + 1] & 255]; b = TO_LIN[data[i + 2] & 255]; }
      if (channels === 4) {
        const a = (data[i + 3] & 255) / 255;
        r = r * a + ground * (1 - a);
        g = g * a + ground * (1 - a);
        b = b * a + ground * (1 - a);
      }
      const p = sy * pw + sx;
      subLuma[p] += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      subCnt[p]++;
      if (useColor) {
        const cc = Math.min(columns - 1, Math.floor(sx / 3));
        const ci = cr * columns + cc;
        cellR![ci] += r; cellG![ci] += g; cellB![ci] += b; cellCnt![ci]++;
      }
    }
  }

  for (let p = 0; p < nSub; p++) {
    let l: number;
    if (subCnt[p] > 0) {
      l = subLuma[p] / subCnt[p];
    } else {
      const sx = p % pw, sy = (p / pw) | 0;
      const x = Math.min(width - 1, Math.floor(((sx + 0.5) * width) / pw));
      const y = Math.min(height - 1, Math.floor(((sy + 0.5) * height) / ph));
      const i = (y * width + x) * channels;
      l = channels === 1
        ? TO_LIN[data[i] & 255]
        : 0.2126 * TO_LIN[data[i] & 255] + 0.7152 * TO_LIN[data[i + 1] & 255] + 0.0722 * TO_LIN[data[i + 2] & 255];
    }
    subLuma[p] = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  }

  const [lo, hi] = options.levels === 'none' ? [0, 1] : levelsOf(subLuma);
  const span = 1 / Math.max(hi - lo, 1e-3);
  for (let p = 0; p < nSub; p++) {
    let t = clamp01((subLuma[p] - lo) * span);
    t = clamp01((t - 0.5) * contrast + 0.5);
    subLuma[p] = light ? 1 - t : t;
  }

  // Normalize preset coverage and ink into [0..1]
  const G = preset.chars.length;
  let maxInk = 0.01;
  for (let g = 0; g < G; g++) if (preset.ink[g] > maxInk) maxInk = preset.ink[g];
  const gNormInk = new Float32Array(G);
  const gCov = new Float32Array(G * 15);
  let maxCov = 1;
  for (let i = 0; i < preset.coverage.length; i++) if (preset.coverage[i] > maxCov) maxCov = preset.coverage[i];
  for (let g = 0; g < G; g++) {
    gNormInk[g] = preset.ink[g] / maxInk;
    for (let k = 0; k < 15; k++) gCov[g * 15 + k] = preset.coverage[g * 15 + k] / maxCov;
  }

  const errCur = new Float32Array(columns + 2);
  const errNext = new Float32Array(columns + 2);
  const target = new Float32Array(15);
  const lines: string[] = new Array(rows);
  const colors = useColor ? new Uint8Array(columns * rows * 3) : null;

  for (let r = 0; r < rows; r++) {
    const rowChars: string[] = new Array(columns);
    const rev = (r & 1) === 1;
    errNext.fill(0);

    for (let step = 0; step < columns; step++) {
      const c = rev ? columns - 1 - step : step;
      const err = useDither ? errCur[c + 1] : 0;

      // Read cell's 15 sub-cells and compute mean & local shape contrast
      let mean = 0;
      let mx = 0;
      for (let sy = 0; sy < 5; sy++) {
        const rowOff = (r * 5 + sy) * pw + c * 3;
        for (let sx = 0; sx < 3; sx++) {
          const v = clamp01(subLuma[rowOff + sx] + err * 0.65);
          target[sy * 3 + sx] = v;
          mean += v;
          if (v > mx) mx = v;
        }
      }
      mean /= 15;
      const wantTone = clamp01(mean);

      // Push local cell contrast so edges strongly prefer aligned strokes (`一`, `丨`, `丿`, `口`, `人`)
      if (mx > 0.04) {
        for (let k = 0; k < 15; k++) {
          const centered = target[k] - mean;
          target[k] = clamp01(mean + centered * sharpness);
        }
      }

      let bestG = 0;
      let bestCost = Infinity;
      for (let g = 0; g < G; g++) {
        const gOff = g * 15;
        let shapeErr = 0;
        for (let k = 0; k < 15; k++) {
          const d = target[k] - gCov[gOff + k];
          shapeErr += d * d;
        }
        const toneDiff = wantTone - gNormInk[g];
        // Balance directional stroke alignment (15D shape) with overall tonal faithfulness
        const cost = shapeErr * 0.72 + toneDiff * toneDiff * 6.8;
        if (cost < bestCost) {
          bestCost = cost;
          bestG = g;
        }
      }

      rowChars[c] = preset.chars[bestG];

      if (useDither) {
        const leftover = Math.max(-0.35, Math.min(0.35, wantTone - gNormInk[bestG]));
        const dir = rev ? -1 : 1;
        errCur[c + 1 + dir] += leftover * (7 / 16);
        errNext[c + 1 - dir] += leftover * (3 / 16);
        errNext[c + 1] += leftover * (5 / 16);
        errNext[c + 1 + dir] += leftover * (1 / 16);
      }

      if (colors) {
        const ci = r * columns + c;
        const cnt = Math.max(1, cellCnt![ci]);
        colors[ci * 3] = toSrgbByte(cellR![ci] / cnt);
        colors[ci * 3 + 1] = toSrgbByte(cellG![ci] / cnt);
        colors[ci * 3 + 2] = toSrgbByte(cellB![ci] / cnt);
      }
    }

    lines[r] = rowChars.join('');
    errCur.set(errNext);
  }

  return { columns, rows, lines, colors, backgrounds: null, background: light ? 'light' : 'dark', cellAspect };
}
