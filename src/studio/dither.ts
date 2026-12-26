import {
  STUDIO_PALETTES,
  type StudioSettings,
  type DitherAlgorithm,
} from "./model";
import { PALETTES } from "../taxonomy";
import { SHADER_PALETTES } from "../kit/shader-palettes";
import { BLUE_NOISE_RANKS, BLUE_NOISE_SIZE, blueNoiseRgbAt } from './blue-noise';

const pcg32 = (v: number): number => {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};

export const noise = (x: number, y: number) => {
  const h = pcg32((Math.floor(x) | 0) ^ pcg32(Math.floor(y) | 0));
  return (h >>> 8) / 16777216;
};

export function bayer(x: number, y: number, size: number): number {
  let value = 0;
  for (let step = 1; step < size; step *= 2) {
    const a = ((Math.floor(x / step) % 2) + 2) % 2,
      b = ((Math.floor(y / step) % 2) + 2) % 2;
    value =
      value * 4 +
      [
        [0, 2],
        [3, 1],
      ][b][a];
  }
  return (value + 0.5) / (size * size) - 0.5;
}

// Ordered thresholds repeat. Build their tiny lookup tables once, rather than
// evaluating the Bayer recurrence and parsing an algorithm ID for every pixel.
const orderedTables = new Map<number, Float64Array>([2, 4, 8, 16].map(size => [
  size, Float64Array.from({length: size * size}, (_, i) => bayer(i % size, Math.floor(i / size), size)),
]));

// Precomputed IEC 61966-2-1 sRGB -> linear light lookup table scaled to 0..255 so linear-light
// dithering adds zero Math.pow calls inside the pixel loop.
const SRGB_TO_LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 255;
});
const CUBE_SRGB = new Uint8Array([0, 51, 102, 153, 204, 255]);
const CUBE_LINEAR = Float64Array.from(CUBE_SRGB, v => SRGB_TO_LINEAR[v]);
const INV_255 = 1 / 255;
const INV_BN_LEN = 1 / BLUE_NOISE_RANKS.length;
const BN_MASK = BLUE_NOISE_SIZE - 1;

function srgbToLinear255(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  const idx = v | 0;
  if (idx >= 255) return 255;
  return SRGB_TO_LINEAR[idx] + (SRGB_TO_LINEAR[idx + 1] - SRGB_TO_LINEAR[idx]) * (v - idx);
}

function nearestCubeLinear(v: number): number {
  let best = 0;
  let bestDist = Math.abs(v - CUBE_LINEAR[0]);
  for (let i = 1; i < 6; i++) {
    const d = Math.abs(v - CUBE_LINEAR[i]);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

function blueNoiseCubeLinear(v: number, step: number): number {
  if (v <= CUBE_LINEAR[0]) return 0;
  if (v >= CUBE_LINEAR[5]) return 5;
  let lo = 0;
  while (lo < 4 && CUBE_LINEAR[lo + 1] <= v) lo++;
  const span = CUBE_LINEAR[lo + 1] - CUBE_LINEAR[lo];
  const frac = span > 0 ? (v - CUBE_LINEAR[lo]) / span : 0;
  return frac >= step ? lo + 1 : lo;
}

// Riemersma (CompuPhase) 16-entry exponential error history weights normalized to unit sum.
const RIEMERSMA_SIZE = 16;
const RIEMERSMA_WEIGHTS = (() => {
  const w = new Float64Array(RIEMERSMA_SIZE);
  const ratio = 1 / 16;
  let sum = 0;
  for (let i = 0; i < RIEMERSMA_SIZE; i++) {
    const v = ratio ** (i / (RIEMERSMA_SIZE - 1));
    w[i] = v;
    sum += v;
  }
  for (let i = 0; i < RIEMERSMA_SIZE; i++) w[i] /= sum;
  return w;
})();

const kernels: Partial<Record<DitherAlgorithm, [number, number, number][]>> = {
  "floyd-steinberg": [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  atkinson: [
    [1, 0, 0.125],
    [2, 0, 0.125],
    [-1, 1, 0.125],
    [0, 1, 0.125],
    [1, 1, 0.125],
    [0, 2, 0.125],
  ],
  stucki: [
    [1, 0, 8 / 42],
    [2, 0, 4 / 42],
    [-2, 1, 2 / 42],
    [-1, 1, 4 / 42],
    [0, 1, 8 / 42],
    [1, 1, 4 / 42],
    [2, 1, 2 / 42],
    [-2, 2, 1 / 42],
    [-1, 2, 2 / 42],
    [0, 2, 4 / 42],
    [1, 2, 2 / 42],
    [2, 2, 1 / 42],
  ],
  sierra: [
    [1, 0, 5 / 32],
    [2, 0, 3 / 32],
    [-2, 1, 2 / 32],
    [-1, 1, 4 / 32],
    [0, 1, 5 / 32],
    [1, 1, 4 / 32],
    [2, 1, 2 / 32],
    [-1, 2, 2 / 32],
    [0, 2, 3 / 32],
    [1, 2, 2 / 32],
  ],
  "sierra-lite": [
    [1, 0, 0.5],
    [-1, 1, 0.25],
    [0, 1, 0.25],
  ],
  burkes: [
    [1, 0, 8 / 32],
    [2, 0, 4 / 32],
    [-2, 1, 2 / 32],
    [-1, 1, 4 / 32],
    [0, 1, 8 / 32],
    [1, 1, 4 / 32],
    [2, 1, 2 / 32],
  ],
  jarvis: [
    [1, 0, 7 / 48],
    [2, 0, 5 / 48],
    [-2, 1, 3 / 48],
    [-1, 1, 5 / 48],
    [0, 1, 7 / 48],
    [1, 1, 5 / 48],
    [2, 1, 3 / 48],
    [-2, 2, 1 / 48],
    [-1, 2, 3 / 48],
    [0, 2, 5 / 48],
    [1, 2, 3 / 48],
    [2, 2, 1 / 48],
  ],
};

// Pre-flattened typed-array kernels avoid iterator + tuple destructuring in the inner pixel loop.
interface FlatKernel {
  len: number;
  dx: Int8Array;
  dy: Int8Array;
  w: Float64Array;
}
const flatKernels: Partial<Record<DitherAlgorithm, FlatKernel>> = {};
for (const [name, taps] of Object.entries(kernels) as [DitherAlgorithm, [number, number, number][]][]) {
  const len = taps.length;
  const dx = new Int8Array(len);
  const dy = new Int8Array(len);
  const w = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    dx[i] = taps[i][0];
    dy[i] = taps[i][1];
    w[i] = taps[i][2];
  }
  flatKernels[name] = { len, dx, dy, w };
}

export const rgb = (hex: string): [number, number, number] => {
  const h = hex.trim().replace(/^#/, "");
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
};

// Pattern algorithm kind enum (hoisted out of the pixel loop so zero string comparisons run per pixel).
const PAT_NONE = 0;
const PAT_ORDERED = 1;
const PAT_NOISE = 2;
const PAT_LINES = 3;
const PAT_VLINES = 4;
const PAT_DLINES = 5;
const PAT_RADIAL = 6;
const PAT_HALFTONE = 7;

// Precomputed 6x6 halftone pattern LUT (matches Math.hypot(mod(x, 6) - 2.5, mod(y, 6) - 2.5) / 3.54 - 0.5).
const HALFTONE_LUT = new Float64Array(36);
for (let y = 0; y < 6; y++) {
  for (let x = 0; x < 6; x++) {
    HALFTONE_LUT[y * 6 + x] = Math.hypot(x - 2.5, y - 2.5) / 3.54 - 0.5;
  }
}

// Reusable scratch buffers so error-diffusion and Riemersma frames avoid repeated large typed-array allocations.
let sharedErrors = new Float32Array(0);
function getErrorBuffer(size: number): Float32Array {
  if (sharedErrors.length < size) sharedErrors = new Float32Array(size);
  sharedErrors.fill(0, 0, size);
  return sharedErrors;
}

const histR = new Float64Array(RIEMERSMA_SIZE);
const histG = new Float64Array(RIEMERSMA_SIZE);
const histB = new Float64Array(RIEMERSMA_SIZE);

/** Resolves a dither palette across `PALETTES` -> `SHADER_PALETTES` -> `STUDIO_PALETTES` (with `'custom'` and `'original'` support). */
export function resolveDitherPaletteColors(
  palette: string,
  customColors: readonly string[] = [],
): readonly string[] {
  if (palette === "custom") return customColors;
  if (Object.prototype.hasOwnProperty.call(PALETTES, palette)) {
    return PALETTES[palette as keyof typeof PALETTES];
  }
  if (Object.prototype.hasOwnProperty.call(SHADER_PALETTES, palette)) {
    return SHADER_PALETTES[palette as keyof typeof SHADER_PALETTES];
  }
  if (Object.prototype.hasOwnProperty.call(STUDIO_PALETTES, palette)) {
    return STUDIO_PALETTES[palette];
  }
  return STUDIO_PALETTES.mono;
}

/** In-place palette quantization supporting linear-light accuracy, serpentine error diffusion, OKLab matching, and Riemersma Hilbert-curve dithering. */
export function ditherPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: Partial<StudioSettings["dither"]> = {},
  time = 0,
) {
  const algorithm = options.algorithm ?? "atkinson";
  const amount = options.amount ?? 1;
  const threshold = options.threshold ?? 0.5;
  const palette = options.palette ?? "original";
  const customColors = options.colors ?? [];
  const colorSpace = options.colorSpace ?? "oklab";
  const linear = options.linear ?? true;
  const serpentine = options.serpentine ?? true;
  const motion = options.motion ?? "none";
  const speed = options.speed ?? 1;
  const blueNoise = algorithm === 'blue-noise';
  const riemersma = algorithm === 'riemersma';
  const orderedSize = algorithm.startsWith("bayer") ? Number(algorithm.slice(5)) : 0;
  const ordered = orderedTables.get(orderedSize);
  const orderedMask = orderedSize - 1;
  const luminanceMapping = colorSpace === "luminance";
  const oklabMapping = colorSpace === "oklab";
  const colors = resolveDitherPaletteColors(palette, customColors);

  const palLen = colors.length;
  const palSrgbR = new Uint8Array(palLen);
  const palSrgbG = new Uint8Array(palLen);
  const palSrgbB = new Uint8Array(palLen);
  const palWorkR = new Float64Array(palLen);
  const palWorkG = new Float64Array(palLen);
  const palWorkB = new Float64Array(palLen);
  const palLuma = new Float64Array(palLen);
  const palLabL = oklabMapping ? new Float64Array(palLen) : null;
  const palLabA = oklabMapping ? new Float64Array(palLen) : null;
  const palLabB = oklabMapping ? new Float64Array(palLen) : null;

  const wr = linear ? 0.2126 : 0.299;
  const wg = linear ? 0.7152 : 0.587;
  const wb = linear ? 0.0722 : 0.114;

  for (let i = 0; i < palLen; i++) {
    const [sr, sg, sb] = rgb(colors[i]);
    palSrgbR[i] = sr;
    palSrgbG[i] = sg;
    palSrgbB[i] = sb;
    const lr = SRGB_TO_LINEAR[sr];
    const lg = SRGB_TO_LINEAR[sg];
    const lb = SRGB_TO_LINEAR[sb];
    const pwr = linear ? lr : sr;
    const pwg = linear ? lg : sg;
    const pwb = linear ? lb : sb;
    palWorkR[i] = pwr;
    palWorkG[i] = pwg;
    palWorkB[i] = pwb;
    palLuma[i] = pwr * wr + pwg * wg + pwb * wb;
    if (oklabMapping) {
      const rl = lr * INV_255, gl = lg * INV_255, bl = lb * INV_255;
      const l = Math.cbrt(0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl);
      const m = Math.cbrt(0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl);
      const s = Math.cbrt(0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl);
      palLabL![i] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
      palLabA![i] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
      palLabB![i] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    }
  }

  const fk = flatKernels[algorithm];
  const shift = motion === "drift" ? time * speed * 3 : 0;
  const direction = (options.direction ?? 45) * Math.PI / 180;
  const dx = Math.round(Math.cos(direction) * shift);
  const dy = Math.round(Math.sin(direction) * shift);
  const phase =
    motion === "shimmer"
      ? Math.sin(time * speed * 2) * 0.15
      : 0;
  const baseOffset = (phase + (0.5 - threshold)) * 128;

  // Color-space mode enum: 0 = RGB, 1 = luminance, 2 = OKLab
  const csMode = oklabMapping ? 2 : luminanceMapping ? 1 : 0;

  // Pre-scaled error weights for flat kernel
  const kLen = fk ? fk.len : 0;
  const kDx = fk ? fk.dx : null;
  const kDy = fk ? fk.dy : null;
  const kW = fk ? new Float64Array(kLen) : null;
  if (fk && kW) {
    for (let i = 0; i < kLen; i++) kW[i] = fk.w[i] * amount;
  }

  // Output slots for matched color (zero per-pixel allocation)
  let outSr = 0, outSg = 0, outSb = 0;
  let outWr = 0, outWg = 0, outWb = 0;
  const bnRgb: [number, number, number] = [0, 0, 0];

  // Zero-allocation palette picker (used by Riemersma, blue-noise, empty palette, and fallback loops).
  const pickInto = (r: number, g: number, b: number, blueThreshold: number) => {
    if (palLen === 0) {
      if (linear) {
        if (blueNoise) {
          const sr = Math.max(0, Math.min(1, 0.5 + (bnRgb[0] - 0.5) * amount));
          const sg = Math.max(0, Math.min(1, 0.5 + (bnRgb[1] - 0.5) * amount));
          const sb = Math.max(0, Math.min(1, 0.5 + (bnRgb[2] - 0.5) * amount));
          const ir = blueNoiseCubeLinear(r, sr);
          const ig = blueNoiseCubeLinear(g, sg);
          const ib = blueNoiseCubeLinear(b, sb);
          outSr = CUBE_SRGB[ir]; outSg = CUBE_SRGB[ig]; outSb = CUBE_SRGB[ib];
          outWr = CUBE_LINEAR[ir]; outWg = CUBE_LINEAR[ig]; outWb = CUBE_LINEAR[ib];
        } else {
          const ir = nearestCubeLinear(r);
          const ig = nearestCubeLinear(g);
          const ib = nearestCubeLinear(b);
          outSr = CUBE_SRGB[ir]; outSg = CUBE_SRGB[ig]; outSb = CUBE_SRGB[ib];
          outWr = CUBE_LINEAR[ir]; outWg = CUBE_LINEAR[ig]; outWb = CUBE_LINEAR[ib];
        }
      } else if (blueNoise) {
        const sr = Math.max(0, Math.min(1, 0.5 + (bnRgb[0] - 0.5) * amount));
        const sg = Math.max(0, Math.min(1, 0.5 + (bnRgb[1] - 0.5) * amount));
        const sb = Math.max(0, Math.min(1, 0.5 + (bnRgb[2] - 0.5) * amount));
        outSr = outWr = Math.floor(r / 51 + 1 - sr) * 51;
        outSg = outWg = Math.floor(g / 51 + 1 - sg) * 51;
        outSb = outWb = Math.floor(b / 51 + 1 - sb) * 51;
      } else {
        outSr = outWr = Math.round(r / 51) * 51;
        outSg = outWg = Math.round(g / 51) * 51;
        outSb = outWb = Math.round(b / 51) * 51;
      }
      return;
    }

    let best = Infinity;
    let second = Infinity;
    let bestIndex = 0;
    let secondIndex = 0;

    if (csMode === 0) {
      for (let pi = 0; pi < palLen; pi++) {
        const dr = r - palWorkR[pi];
        const dg = g - palWorkG[pi];
        const db = b - palWorkB[pi];
        const d = dr * dr * wr + dg * dg * wg + db * db * wb;
        if (d < best) {
          if (blueNoise) { second = best; secondIndex = bestIndex; }
          best = d;
          bestIndex = pi;
        } else if (blueNoise && d < second) {
          second = d; secondIndex = pi;
        }
      }
      let chosen = bestIndex;
      if (blueNoise && amount > 0 && second < Infinity) {
        const br = palWorkR[bestIndex], bg = palWorkG[bestIndex], bb = palWorkB[bestIndex];
        const dr = palWorkR[secondIndex] - br, dg = palWorkG[secondIndex] - bg, db = palWorkB[secondIndex] - bb;
        const denominator = dr * dr * wr + dg * dg * wg + db * db * wb;
        const projection = (r - br) * dr * wr + (g - bg) * dg * wg + (b - bb) * db * wb;
        const mix = denominator ? Math.max(0, Math.min(1, (projection / denominator) * amount)) : 0;
        if (blueThreshold < mix) chosen = secondIndex;
      }
      outSr = palSrgbR[chosen]; outSg = palSrgbG[chosen]; outSb = palSrgbB[chosen];
      outWr = palWorkR[chosen]; outWg = palWorkG[chosen]; outWb = palWorkB[chosen];
      return;
    }

    if (csMode === 1) {
      const tone = r * wr + g * wg + b * wb;
      for (let pi = 0; pi < palLen; pi++) {
        const dt = tone - palLuma[pi];
        const d = dt * dt;
        if (d < best) {
          if (blueNoise) { second = best; secondIndex = bestIndex; }
          best = d;
          bestIndex = pi;
        } else if (blueNoise && d < second) {
          second = d; secondIndex = pi;
        }
      }
      let chosen = bestIndex;
      if (blueNoise && amount > 0 && second < Infinity) {
        const dl = palLuma[secondIndex] - palLuma[bestIndex];
        const denominator = dl * dl;
        const projection = (tone - palLuma[bestIndex]) * dl;
        const mix = denominator ? Math.max(0, Math.min(1, (projection / denominator) * amount)) : 0;
        if (blueThreshold < mix) chosen = secondIndex;
      }
      outSr = palSrgbR[chosen]; outSg = palSrgbG[chosen]; outSb = palSrgbB[chosen];
      outWr = palWorkR[chosen]; outWg = palWorkG[chosen]; outWb = palWorkB[chosen];
      return;
    }

    // csMode === 2 (OKLab)
    const lr0 = linear ? r : srgbToLinear255(r);
    const lg0 = linear ? g : srgbToLinear255(g);
    const lb0 = linear ? b : srgbToLinear255(b);
    const lr = lr0 > 0 ? lr0 * INV_255 : 0;
    const lg = lg0 > 0 ? lg0 * INV_255 : 0;
    const lb = lb0 > 0 ? lb0 * INV_255 : 0;
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const labL = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const labA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const labB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

    const pL = palLabL!, pA = palLabA!, pB = palLabB!;
    for (let pi = 0; pi < palLen; pi++) {
      const dL = labL - pL[pi];
      const dA = labA - pA[pi];
      const dB = labB - pB[pi];
      const d = dL * dL + dA * dA + dB * dB;
      if (d < best) {
        if (blueNoise) { second = best; secondIndex = bestIndex; }
        best = d;
        bestIndex = pi;
      } else if (blueNoise && d < second) {
        second = d; secondIndex = pi;
      }
    }
    let chosen = bestIndex;
    if (blueNoise && amount > 0 && second < Infinity) {
      const p0L = pL[bestIndex], p0A = pA[bestIndex], p0B = pB[bestIndex];
      const dl = pL[secondIndex] - p0L, da = pA[secondIndex] - p0A, db = pB[secondIndex] - p0B;
      const denom = dl * dl + da * da + db * db;
      const proj = (labL - p0L) * dl + (labA - p0A) * da + (labB - p0B) * db;
      const mix = denom ? Math.max(0, Math.min(1, (proj / denom) * amount)) : 0;
      if (blueThreshold < mix) chosen = secondIndex;
    }
    outSr = palSrgbR[chosen]; outSg = palSrgbG[chosen]; outSb = palSrgbB[chosen];
    outWr = palWorkR[chosen]; outWg = palWorkG[chosen]; outWb = palWorkB[chosen];
  };

  // --- Riemersma (Hilbert-curve) ---
  if (riemersma) {
    let side = 1;
    const maxDim = Math.max(width, height);
    while (side < maxDim) side <<= 1;
    const total = side * side;
    histR.fill(0);
    histG.fill(0);
    histB.fill(0);
    let head = 0;
    for (let d = 0; d < total; d++) {
      let t = d, x = 0, y = 0;
      for (let s = 1; s < side; s <<= 1) {
        const rx = 1 & (t >> 1);
        const ry = 1 & (t ^ rx);
        if (ry === 0) {
          if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
          const tmp = x; x = y; y = tmp;
        }
        x += s * rx;
        y += s * ry;
        t >>= 2;
      }
      if (x >= width || y >= height) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      let er = 0, eg = 0, eb = 0;
      for (let k = 0; k < RIEMERSMA_SIZE; k++) {
        const idx = (head - 1 - k) & 15;
        const w = RIEMERSMA_WEIGHTS[k];
        er += histR[idx] * w;
        eg += histG[idx] * w;
        eb += histB[idx] * w;
      }
      const srcR = linear ? SRGB_TO_LINEAR[data[i]] : data[i];
      const srcG = linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1];
      const srcB = linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2];
      const r = srcR + baseOffset + er * amount;
      const g = srcG + baseOffset + eg * amount;
      const b = srcB + baseOffset + eb * amount;
      pickInto(r, g, b, 0);
      data[i] = outSr;
      data[i + 1] = outSg;
      data[i + 2] = outSb;
      histR[head] = r - outWr;
      histG[head] = g - outWg;
      histB[head] = b - outWb;
      head = (head + 1) & 15;
    }
    return;
  }

  // Use Cauchy-Schwarz sorted pruning only for large palettes (>= 48 colors); for typical 2-32 color palettes, a tight
  // branchless flat loop stays in 2 cache lines and beats branch-heavy outward search by ~1.5×.
  const useSorted = palLen >= 48 && (csMode === 0 || csMode === 2);
  const ordRgb = useSorted ? new Int32Array(palLen) : null;
  if (ordRgb) {
    for (let i = 0; i < palLen; i++) ordRgb[i] = i;
    if (csMode === 0) ordRgb.sort((a, b) => palLuma[a] - palLuma[b] || a - b);
    else ordRgb.sort((a, b) => palLabL![a] - palLabL![b] || a - b);
  }
  const sSrgbR = useSorted ? new Uint8Array(palLen) : palSrgbR;
  const sSrgbG = useSorted ? new Uint8Array(palLen) : palSrgbG;
  const sSrgbB = useSorted ? new Uint8Array(palLen) : palSrgbB;
  const sWorkR = useSorted ? new Float64Array(palLen) : palWorkR;
  const sWorkG = useSorted ? new Float64Array(palLen) : palWorkG;
  const sWorkB = useSorted ? new Float64Array(palLen) : palWorkB;
  const sKey = useSorted ? new Float64Array(palLen) : null;
  const sLabL = oklabMapping ? (useSorted ? new Float64Array(palLen) : palLabL) : null;
  const sLabA = oklabMapping ? (useSorted ? new Float64Array(palLen) : palLabA) : null;
  const sLabB = oklabMapping ? (useSorted ? new Float64Array(palLen) : palLabB) : null;
  if (useSorted && ordRgb && sKey) {
    for (let i = 0; i < palLen; i++) {
      const oi = ordRgb[i];
      sSrgbR[i] = palSrgbR[oi]; sSrgbG[i] = palSrgbG[oi]; sSrgbB[i] = palSrgbB[oi];
      sWorkR[i] = palWorkR[oi]; sWorkG[i] = palWorkG[oi]; sWorkB[i] = palWorkB[oi];
      sKey[i] = csMode === 2 ? palLabL![oi] : palLuma[oi];
      if (oklabMapping) { sLabL![i] = palLabL![oi]; sLabA![i] = palLabA![oi]; sLabB![i] = palLabB![oi]; }
    }
  }

  let lastHint = 0;
  const findNearestRgbSorted = (r: number, g: number, b: number): number => {
    const lum = r * wr + g * wg + b * wb;
    const key = sKey!, ord = ordRgb!;
    let mid = lastHint;
    if (key[mid] < lum) { while (mid + 1 < palLen && key[mid + 1] < lum) mid++; }
    else { while (mid > 0 && key[mid] >= lum) mid--; }
    let lo = mid, hi = mid + 1, best = Infinity, bestIdx = 0, bestOrig = palLen;
    while (lo >= 0 || hi < palLen) {
      if (lo >= 0) {
        const dl = lum - key[lo];
        if (dl * dl > best) { lo = -1; }
        else {
          const dr = r - sWorkR[lo], dg = g - sWorkG[lo], db = b - sWorkB[lo];
          const d = dr * dr * wr + dg * dg * wg + db * db * wb;
          if (d < best || (d === best && ord[lo] < bestOrig)) { best = d; bestIdx = lo; bestOrig = ord[lo]; }
          lo--;
        }
      }
      if (hi < palLen) {
        const dl = key[hi] - lum;
        if (dl * dl > best) { hi = palLen; }
        else {
          const dr = r - sWorkR[hi], dg = g - sWorkG[hi], db = b - sWorkB[hi];
          const d = dr * dr * wr + dg * dg * wg + db * db * wb;
          if (d < best || (d === best && ord[hi] < bestOrig)) { best = d; bestIdx = hi; bestOrig = ord[hi]; }
          hi++;
        }
      }
    }
    lastHint = bestIdx;
    return bestIdx;
  };

  // --- Fast path: Ordered Bayer dithering with RGB palette (most common Studio path) ---
  if (ordered && palLen > 0 && csMode === 0) {
    const scaleAmt = amount * 128;
    for (let y = 0; y < height; y++) {
      const ordRow = ((y - dy) & orderedMask) * orderedSize;
      let i = y * width * 4;
      if (!linear && !useSorted) {
        for (let x = 0; x < width; x++, i += 4) {
          if (data[i + 3] === 0) continue;
          const offset = ordered[ordRow + ((x - dx) & orderedMask)] * scaleAmt + baseOffset;
          const r = data[i] + offset, g = data[i + 1] + offset, b = data[i + 2] + offset;
          let best = Infinity, bestIndex = 0;
          for (let pi = 0; pi < palLen; pi++) {
            const dr = r - palWorkR[pi], dg = g - palWorkG[pi], db = b - palWorkB[pi];
            const d = dr * dr * wr + dg * dg * wg + db * db * wb;
            if (d < best) { best = d; bestIndex = pi; }
          }
          data[i] = palSrgbR[bestIndex]; data[i + 1] = palSrgbG[bestIndex]; data[i + 2] = palSrgbB[bestIndex];
        }
      } else if (linear && !useSorted) {
        for (let x = 0; x < width; x++, i += 4) {
          if (data[i + 3] === 0) continue;
          const offset = ordered[ordRow + ((x - dx) & orderedMask)] * scaleAmt + baseOffset;
          const r = SRGB_TO_LINEAR[data[i]] + offset, g = SRGB_TO_LINEAR[data[i + 1]] + offset, b = SRGB_TO_LINEAR[data[i + 2]] + offset;
          let best = Infinity, bestIndex = 0;
          for (let pi = 0; pi < palLen; pi++) {
            const dr = r - palWorkR[pi], dg = g - palWorkG[pi], db = b - palWorkB[pi];
            const d = dr * dr * wr + dg * dg * wg + db * db * wb;
            if (d < best) { best = d; bestIndex = pi; }
          }
          data[i] = palSrgbR[bestIndex]; data[i + 1] = palSrgbG[bestIndex]; data[i + 2] = palSrgbB[bestIndex];
        }
      } else {
        for (let x = 0; x < width; x++, i += 4) {
          if (data[i + 3] === 0) continue;
          const offset = ordered[ordRow + ((x - dx) & orderedMask)] * scaleAmt + baseOffset;
          const r = (linear ? SRGB_TO_LINEAR[data[i]] : data[i]) + offset;
          const g = (linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1]) + offset;
          const b = (linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2]) + offset;
          const bi = findNearestRgbSorted(r, g, b);
          data[i] = sSrgbR[bi]; data[i + 1] = sSrgbG[bi]; data[i + 2] = sSrgbB[bi];
        }
      }
    }
    return;
  }

  // --- Fast path: Ordered Bayer dithering with OKLab palette ---
  if (ordered && palLen > 0 && csMode === 2) {
    const scaleAmt = amount * 128;
    const pL = sLabL!, pA = sLabA!, pB = sLabB!;
    for (let y = 0; y < height; y++) {
      const ordRow = ((y - dy) & orderedMask) * orderedSize;
      let i = y * width * 4;
      for (let x = 0; x < width; x++, i += 4) {
        if (data[i + 3] === 0) continue;
        const offset = ordered[ordRow + ((x - dx) & orderedMask)] * scaleAmt + baseOffset;
        const r = (linear ? SRGB_TO_LINEAR[data[i]] : data[i]) + offset;
        const g = (linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1]) + offset;
        const b = (linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2]) + offset;
        const lr0 = linear ? r : srgbToLinear255(r);
        const lg0 = linear ? g : srgbToLinear255(g);
        const lb0 = linear ? b : srgbToLinear255(b);
        const lr = lr0 > 0 ? lr0 * INV_255 : 0;
        const lg = lg0 > 0 ? lg0 * INV_255 : 0;
        const lb = lb0 > 0 ? lb0 * INV_255 : 0;
        const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
        const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
        const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
        const labL = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
        const labA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        const labB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        let best = Infinity, bestIdx = 0;
        if (useSorted && ordRgb) {
          let mid = lastHint;
          if (pL[mid] < labL) { while (mid + 1 < palLen && pL[mid + 1] < labL) mid++; }
          else { while (mid > 0 && pL[mid] >= labL) mid--; }
          let lo = mid, hi = mid + 1, bestOrig = palLen;
          while (lo >= 0 || hi < palLen) {
            if (lo >= 0) {
              const dL = labL - pL[lo];
              if (dL * dL > best) { lo = -1; }
              else {
                const dA = labA - pA[lo], dB = labB - pB[lo];
                const d = dL * dL + dA * dA + dB * dB;
                if (d < best || (d === best && ordRgb[lo] < bestOrig)) { best = d; bestIdx = lo; bestOrig = ordRgb[lo]; }
                lo--;
              }
            }
            if (hi < palLen) {
              const dL = pL[hi] - labL;
              if (dL * dL > best) { hi = palLen; }
              else {
                const dA = labA - pA[hi], dB = labB - pB[hi];
                const d = dL * dL + dA * dA + dB * dB;
                if (d < best || (d === best && ordRgb[hi] < bestOrig)) { best = d; bestIdx = hi; bestOrig = ordRgb[hi]; }
                hi++;
              }
            }
          }
          lastHint = bestIdx;
        } else {
          for (let pi = 0; pi < palLen; pi++) {
            const dL = labL - pL[pi], dA = labA - pA[pi], dB = labB - pB[pi];
            const d = dL * dL + dA * dA + dB * dB;
            if (d < best) { best = d; bestIdx = pi; }
          }
        }
        data[i] = sSrgbR[bestIdx];
        data[i + 1] = sSrgbG[bestIdx];
        data[i + 2] = sSrgbB[bestIdx];
      }
    }
    return;
  }

  // --- Fast path: Error-diffusion kernels (Floyd-Steinberg, Atkinson, Jarvis, Stucki, Sierra, Burkes) ---
  if (fk) {
    const errors = getErrorBuffer(width * 3 * 3);
    const rowStride = width * 3;
    const isFS = algorithm === "floyd-steinberg";
    const fsW0 = isFS ? kW![0] : 0;
    const fsW1 = isFS ? kW![1] : 0;
    const fsW2 = isFS ? kW![2] : 0;
    const fsW3 = isFS ? kW![3] : 0;
    const pL = sLabL, pA = sLabA, pB = sLabB;

    for (let y = 0; y < height; y++) {
      const reverse = serpentine && (y & 1) === 1;
      const dir = reverse ? -1 : 1;
      const xStart = reverse ? width - 1 : 0;
      const xEnd = reverse ? -1 : width;
      const row0 = (y % 3) * rowStride;
      const row1 = ((y + 1) % 3) * rowStride;
      const row2 = ((y + 2) % 3) * rowStride;
      const hasY1 = y + 1 < height;
      const hasY2 = y + 2 < height;
      const rowBase = y * width;

      for (let x = xStart; x !== xEnd; x += dir) {
        const i = (rowBase + x) * 4;
        const ex = row0 + x * 3;
        if (data[i + 3] === 0) {
          errors[ex] = 0; errors[ex + 1] = 0; errors[ex + 2] = 0;
          continue;
        }
        const r = (linear ? SRGB_TO_LINEAR[data[i]] : data[i]) + baseOffset + errors[ex];
        const g = (linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1]) + baseOffset + errors[ex + 1];
        const b = (linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2]) + baseOffset + errors[ex + 2];
        errors[ex] = 0; errors[ex + 1] = 0; errors[ex + 2] = 0;

        let er: number, eg: number, eb: number;
        if (palLen > 0 && csMode === 0) {
          let bestIndex = 0;
          if (useSorted) {
            bestIndex = findNearestRgbSorted(r, g, b);
          } else {
            let best = Infinity;
            for (let pi = 0; pi < palLen; pi++) {
              const dr = r - palWorkR[pi], dg = g - palWorkG[pi], db = b - palWorkB[pi];
              const d = dr * dr * wr + dg * dg * wg + db * db * wb;
              if (d < best) { best = d; bestIndex = pi; }
            }
          }
          data[i] = sSrgbR[bestIndex];
          data[i + 1] = sSrgbG[bestIndex];
          data[i + 2] = sSrgbB[bestIndex];
          er = r - sWorkR[bestIndex];
          eg = g - sWorkG[bestIndex];
          eb = b - sWorkB[bestIndex];
        } else if (palLen > 0 && csMode === 2) {
          const lr0 = linear ? r : srgbToLinear255(r);
          const lg0 = linear ? g : srgbToLinear255(g);
          const lb0 = linear ? b : srgbToLinear255(b);
          const lr = lr0 > 0 ? lr0 * INV_255 : 0;
          const lg = lg0 > 0 ? lg0 * INV_255 : 0;
          const lb = lb0 > 0 ? lb0 * INV_255 : 0;
          const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
          const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
          const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
          const labL = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
          const labA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
          const labB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
          let best = Infinity, bestIndex = 0;
          if (useSorted && ordRgb) {
            let mid = lastHint;
            if (pL![mid] < labL) { while (mid + 1 < palLen && pL![mid + 1] < labL) mid++; }
            else { while (mid > 0 && pL![mid] >= labL) mid--; }
            let lo = mid, hi = mid + 1, bestOrig = palLen;
            while (lo >= 0 || hi < palLen) {
              if (lo >= 0) {
                const dL = labL - pL![lo];
                if (dL * dL > best) { lo = -1; }
                else {
                  const dA = labA - pA![lo], dB = labB - pB![lo];
                  const d = dL * dL + dA * dA + dB * dB;
                  if (d < best || (d === best && ordRgb[lo] < bestOrig)) { best = d; bestIndex = lo; bestOrig = ordRgb[lo]; }
                  lo--;
                }
              }
              if (hi < palLen) {
                const dL = pL![hi] - labL;
                if (dL * dL > best) { hi = palLen; }
                else {
                  const dA = labA - pA![hi], dB = labB - pB![hi];
                  const d = dL * dL + dA * dA + dB * dB;
                  if (d < best || (d === best && ordRgb[hi] < bestOrig)) { best = d; bestIndex = hi; bestOrig = ordRgb[hi]; }
                  hi++;
                }
              }
            }
            lastHint = bestIndex;
          } else {
            for (let pi = 0; pi < palLen; pi++) {
              const dL = labL - pL![pi], dA = labA - pA![pi], dB = labB - pB![pi];
              const d = dL * dL + dA * dA + dB * dB;
              if (d < best) { best = d; bestIndex = pi; }
            }
          }
          data[i] = sSrgbR[bestIndex];
          data[i + 1] = sSrgbG[bestIndex];
          data[i + 2] = sSrgbB[bestIndex];
          er = r - sWorkR[bestIndex];
          eg = g - sWorkG[bestIndex];
          eb = b - sWorkB[bestIndex];
        } else {
          pickInto(r, g, b, 0);
          data[i] = outSr; data[i + 1] = outSg; data[i + 2] = outSb;
          er = r - outWr; eg = g - outWg; eb = b - outWb;
        }

        if (isFS) {
          const xNext = x + dir;
          if (xNext >= 0 && xNext < width) {
            const j = row0 + xNext * 3;
            errors[j] += er * fsW0; errors[j + 1] += eg * fsW0; errors[j + 2] += eb * fsW0;
          }
          if (hasY1) {
            const xPrev = x - dir;
            if (xPrev >= 0 && xPrev < width) {
              const j = row1 + xPrev * 3;
              errors[j] += er * fsW1; errors[j + 1] += eg * fsW1; errors[j + 2] += eb * fsW1;
            }
            const jc = row1 + x * 3;
            errors[jc] += er * fsW2; errors[jc + 1] += eg * fsW2; errors[jc + 2] += eb * fsW2;
            if (xNext >= 0 && xNext < width) {
              const j = row1 + xNext * 3;
              errors[j] += er * fsW3; errors[j + 1] += eg * fsW3; errors[j + 2] += eb * fsW3;
            }
          }
        } else {
          for (let ki = 0; ki < kLen; ki++) {
            const nx = x + kDx![ki] * dir;
            if (nx < 0 || nx >= width) continue;
            const kdy = kDy![ki];
            let rOff: number;
            if (kdy === 0) rOff = row0;
            else if (kdy === 1) { if (!hasY1) continue; rOff = row1; }
            else { if (!hasY2) continue; rOff = row2; }
            const w = kW![ki];
            const j = rOff + nx * 3;
            errors[j] += er * w;
            errors[j + 1] += eg * w;
            errors[j + 2] += eb * w;
          }
        }
      }
    }
    return;
  }

  // --- General non-diffusion path (blue-noise, noise, lines, radial, halftone, none, empty-palette ordered) ---
  let patKind = PAT_NONE;
  if (ordered) patKind = PAT_ORDERED;
  else if (algorithm === "noise") patKind = PAT_NOISE;
  else if (algorithm === "lines") patKind = PAT_LINES;
  else if (algorithm === "vertical-lines") patKind = PAT_VLINES;
  else if (algorithm === "diagonal-lines") patKind = PAT_DLINES;
  else if (algorithm === "radial") patKind = PAT_RADIAL;
  else if (algorithm === "halftone") patKind = PAT_HALFTONE;

  const scaleAmt = amount * 128;
  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let y = 0; y < height; y++) {
    const bnRow = ((y - dy) & BN_MASK) * BLUE_NOISE_SIZE;
    const ordRow = ordered ? ((y - dy) & orderedMask) * orderedSize : 0;
    const htRow = patKind === PAT_HALFTONE ? ((((y - dy) % 6) + 6) % 6) * 6 : 0;
    const linePat = patKind === PAT_LINES ? ((((y - dy) % 4) + 4) % 4) / 3 - 0.5 : 0;
    const ry = y - halfH;
    let i = y * width * 4;

    for (let x = 0; x < width; x++, i += 4) {
      if (data[i + 3] === 0) continue;
      let blueThreshold = 0;
      if (blueNoise) {
        if (palLen === 0) {
          blueNoiseRgbAt(x - dx, y - dy, bnRgb);
          blueThreshold = bnRgb[0];
        } else {
          blueThreshold = (BLUE_NOISE_RANKS[bnRow + ((x - dx) & BN_MASK)] + 0.5) * INV_BN_LEN;
        }
      }
      let offset = baseOffset;
      if (patKind !== PAT_NONE) {
        let pattern = 0;
        if (patKind === PAT_ORDERED) pattern = ordered![ordRow + ((x - dx) & orderedMask)];
        else if (patKind === PAT_NOISE) pattern = noise(x - dx, y - dy) - 0.5;
        else if (patKind === PAT_LINES) pattern = linePat;
        else if (patKind === PAT_VLINES) pattern = ((((x - dx) % 4) + 4) % 4) / 3 - 0.5;
        else if (patKind === PAT_DLINES) pattern = ((((x - dx + y - dy) % 4) + 4) % 4) / 3 - 0.5;
        else if (patKind === PAT_RADIAL) {
          const d = Math.hypot(x - halfW, ry) - shift;
          pattern = (((d % 6) + 6) % 6) / 6 - 0.5;
        } else if (patKind === PAT_HALFTONE) {
          pattern = HALFTONE_LUT[htRow + ((((x - dx) % 6) + 6) % 6)];
        }
        offset = pattern * scaleAmt + baseOffset;
      }
      const r = (linear ? SRGB_TO_LINEAR[data[i]] : data[i]) + offset;
      const g = (linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1]) + offset;
      const b = (linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2]) + offset;
      pickInto(r, g, b, blueThreshold);
      data[i] = outSr;
      data[i + 1] = outSg;
      data[i + 2] = outSb;
    }
  }
}
