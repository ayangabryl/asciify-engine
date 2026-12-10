import {
  STUDIO_PALETTES,
  type StudioSettings,
  type DitherAlgorithm,
} from "./model";
import { BLUE_NOISE_RANKS, BLUE_NOISE_SIZE, blueNoiseRgbAt } from './blue-noise';
export const noise = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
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
const CUBE_SRGB = [0, 51, 102, 153, 204, 255] as const;
const CUBE_LINEAR = Float64Array.from(CUBE_SRGB, v => SRGB_TO_LINEAR[v]);

/** Exact Björn Ottosson OKLab perceptual color transform from 0..255 linear RGB. */
function linear255ToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = Math.max(0, r / 255);
  const lg = Math.max(0, g / 255);
  const lb = Math.max(0, b / 255);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function srgbToLinear255(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  const idx = v | 0;
  const frac = v - idx;
  if (idx >= 255) return 255;
  return SRGB_TO_LINEAR[idx] + (SRGB_TO_LINEAR[idx + 1] - SRGB_TO_LINEAR[idx]) * frac;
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

/** Iterative Hilbert curve distance -> (x, y) in a power-of-two square `n x n`. */
function hilbertD2XY(n: number, d: number, out: [number, number]) {
  let t = d;
  let x = 0;
  let y = 0;
  for (let s = 1; s < n; s <<= 1) {
    const rx = 1 & (t >> 1);
    const ry = 1 & (t ^ rx);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      const tmp = x;
      x = y;
      y = tmp;
    }
    x += s * rx;
    y += s * ry;
    t >>= 2;
  }
  out[0] = x;
  out[1] = y;
}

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
export const rgb = (hex: string) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
/** In-place palette quantization supporting linear-light accuracy, serpentine error diffusion, OKLab matching, and Riemersma Hilbert-curve dithering. */
export function ditherPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: StudioSettings["dither"],
  time = 0,
) {
  const { algorithm, amount, threshold } = options;
  const linear = options.linear === true;
  const serpentine = options.serpentine === true;
  const blueNoise = algorithm === 'blue-noise';
  const riemersma = algorithm === 'riemersma';
  const orderedSize = algorithm.startsWith("bayer") ? Number(algorithm.slice(5)) : 0;
  const ordered = orderedTables.get(orderedSize);
  const orderedMask = orderedSize - 1;
  const luminanceMapping = options.colorSpace === "luminance";
  const oklabMapping = options.colorSpace === "oklab";
  const colors =
    options.palette === "custom"
      ? options.colors
      : (STUDIO_PALETTES[options.palette] ?? STUDIO_PALETTES.mono);
  const paletteSrgb = colors.map(rgb);
  const paletteWork = linear
    ? paletteSrgb.map(c => [SRGB_TO_LINEAR[c[0]], SRGB_TO_LINEAR[c[1]], SRGB_TO_LINEAR[c[2]]])
    : paletteSrgb;
  const paletteOklab = oklabMapping
    ? paletteSrgb.map(c => linear255ToOklab(SRGB_TO_LINEAR[c[0]], SRGB_TO_LINEAR[c[1]], SRGB_TO_LINEAR[c[2]]))
    : null;
  const kernel = kernels[algorithm];
  const shift = options.motion === "drift" ? time * options.speed * 3 : 0;
  const direction = (options.direction ?? 45) * Math.PI / 180;
  const dx = Math.round(Math.cos(direction) * shift);
  const dy = Math.round(Math.sin(direction) * shift);
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  const wr = linear ? 0.2126 : 0.299;
  const wg = linear ? 0.7152 : 0.587;
  const wb = linear ? 0.0722 : 0.114;
  const paletteLuma = paletteWork.map(c => c[0] * wr + c[1] * wg + c[2] * wb);
  const phase =
    options.motion === "shimmer"
      ? Math.sin(time * options.speed * 2) * 0.15
      : 0;

  const bnRgb: [number, number, number] = [0, 0, 0];
  const pickColor = (
    r: number,
    g: number,
    b: number,
    blueThreshold: number,
    out: [number, number, number, number, number, number],
  ) => {
    if (!paletteWork.length) {
      if (linear) {
        if (blueNoise) {
          const sr = Math.max(0, Math.min(1, .5 + (bnRgb[0] - .5) * amount));
          const sg = Math.max(0, Math.min(1, .5 + (bnRgb[1] - .5) * amount));
          const sb = Math.max(0, Math.min(1, .5 + (bnRgb[2] - .5) * amount));
          const ir = blueNoiseCubeLinear(r, sr);
          const ig = blueNoiseCubeLinear(g, sg);
          const ib = blueNoiseCubeLinear(b, sb);
          out[0] = CUBE_SRGB[ir]; out[1] = CUBE_SRGB[ig]; out[2] = CUBE_SRGB[ib];
          out[3] = CUBE_LINEAR[ir]; out[4] = CUBE_LINEAR[ig]; out[5] = CUBE_LINEAR[ib];
        } else {
          const ir = nearestCubeLinear(r);
          const ig = nearestCubeLinear(g);
          const ib = nearestCubeLinear(b);
          out[0] = CUBE_SRGB[ir]; out[1] = CUBE_SRGB[ig]; out[2] = CUBE_SRGB[ib];
          out[3] = CUBE_LINEAR[ir]; out[4] = CUBE_LINEAR[ig]; out[5] = CUBE_LINEAR[ib];
        }
      } else if (blueNoise) {
        const sr = Math.max(0, Math.min(1, .5 + (bnRgb[0] - .5) * amount));
        const sg = Math.max(0, Math.min(1, .5 + (bnRgb[1] - .5) * amount));
        const sb = Math.max(0, Math.min(1, .5 + (bnRgb[2] - .5) * amount));
        out[0] = out[3] = Math.floor(r / 51 + 1 - sr) * 51;
        out[1] = out[4] = Math.floor(g / 51 + 1 - sg) * 51;
        out[2] = out[5] = Math.floor(b / 51 + 1 - sb) * 51;
      } else {
        out[0] = out[3] = Math.round(r / 51) * 51;
        out[1] = out[4] = Math.round(g / 51) * 51;
        out[2] = out[5] = Math.round(b / 51) * 51;
      }
      return;
    }

    let best = Infinity;
    let second = Infinity, bestIndex = 0, secondIndex = 0;
    let labL = 0, labA = 0, labB = 0;
    const tone = r * wr + g * wg + b * wb;
    if (paletteOklab) {
      [labL, labA, labB] = linear
        ? linear255ToOklab(r, g, b)
        : linear255ToOklab(srgbToLinear255(r), srgbToLinear255(g), srgbToLinear255(b));
    }
    for (let pi = 0; pi < paletteWork.length; pi++) {
      let d: number;
      if (paletteOklab) {
        const pl = paletteOklab[pi];
        d = (labL - pl[0]) ** 2 + (labA - pl[1]) ** 2 + (labB - pl[2]) ** 2;
      } else if (luminanceMapping) {
        d = (tone - paletteLuma[pi]) ** 2;
      } else {
        const c = paletteWork[pi];
        d = (r - c[0]) ** 2 * wr + (g - c[1]) ** 2 * wg + (b - c[2]) ** 2 * wb;
      }
      if (d < best) {
        if (blueNoise) { second = best; secondIndex = bestIndex; }
        best = d;
        bestIndex = pi;
      } else if (blueNoise && d < second) {
        second = d; secondIndex = pi;
      }
    }
    let chosen = bestIndex;
    if (blueNoise && amount > 0 && Number.isFinite(second)) {
      if (paletteOklab) {
        const p0 = paletteOklab[bestIndex], p1 = paletteOklab[secondIndex];
        const dl = p1[0] - p0[0], da = p1[1] - p0[1], db = p1[2] - p0[2];
        const denom = dl * dl + da * da + db * db;
        const proj = (labL - p0[0]) * dl + (labA - p0[1]) * da + (labB - p0[2]) * db;
        const mix = denom ? Math.max(0, Math.min(1, proj / denom * amount)) : 0;
        if (blueThreshold < mix) chosen = secondIndex;
      } else {
        const base = paletteWork[bestIndex];
        const target = paletteWork[secondIndex];
        const dr = target[0] - base[0], dg = target[1] - base[1], db = target[2] - base[2];
        const dl = paletteLuma[secondIndex] - paletteLuma[bestIndex];
        const denominator = luminanceMapping ? dl * dl : dr * dr * wr + dg * dg * wg + db * db * wb;
        const projection = luminanceMapping ? (tone - paletteLuma[bestIndex]) * dl :
          (r - base[0]) * dr * wr + (g - base[1]) * dg * wg + (b - base[2]) * db * wb;
        const mix = denominator ? Math.max(0, Math.min(1, projection / denominator * amount)) : 0;
        if (blueThreshold < mix) chosen = secondIndex;
      }
    }
    const srgbOut = paletteSrgb[chosen];
    const workOut = paletteWork[chosen];
    out[0] = srgbOut[0]; out[1] = srgbOut[1]; out[2] = srgbOut[2];
    out[3] = workOut[0]; out[4] = workOut[1]; out[5] = workOut[2];
  };

  const picked: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];

  if (riemersma) {
    let side = 1;
    const maxDim = Math.max(width, height);
    while (side < maxDim) side <<= 1;
    const total = side * side;
    const histR = new Float64Array(RIEMERSMA_SIZE);
    const histG = new Float64Array(RIEMERSMA_SIZE);
    const histB = new Float64Array(RIEMERSMA_SIZE);
    let head = 0;
    const baseOffset = (phase + (0.5 - threshold)) * 128;
    const pt: [number, number] = [0, 0];
    for (let d = 0; d < total; d++) {
      hilbertD2XY(side, d, pt);
      const x = pt[0], y = pt[1];
      if (x >= width || y >= height) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      let er = 0, eg = 0, eb = 0;
      for (let k = 0; k < RIEMERSMA_SIZE; k++) {
        const idx = (head - 1 - k + RIEMERSMA_SIZE) & (RIEMERSMA_SIZE - 1);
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
      pickColor(r, g, b, 0, picked);
      data[i] = picked[0];
      data[i + 1] = picked[1];
      data[i + 2] = picked[2];
      histR[head] = r - picked[3];
      histG[head] = g - picked[4];
      histB[head] = b - picked[5];
      head = (head + 1) & (RIEMERSMA_SIZE - 1);
    }
    return;
  }

  const errors = kernel ? new Float32Array(width * 3 * 3) : null;
  for (let y = 0; y < height; y++) {
    const reverse = Boolean(kernel && serpentine && (y & 1) === 1);
    const dir = reverse ? -1 : 1;
    const xStart = reverse ? width - 1 : 0;
    const xEnd = reverse ? -1 : width;
    for (let x = xStart; x !== xEnd; x += dir) {
      const i = (y * width + x) * 4;
      const ex = ((y % 3) * width + x) * 3;
      if (data[i + 3] === 0) {
        if (errors) errors[ex] = errors[ex + 1] = errors[ex + 2] = 0;
        continue;
      }
      let pattern = 0;
      let blueThreshold = 0;
      if (blueNoise) {
        if (!paletteWork.length) {
          blueNoiseRgbAt(x - dx, y - dy, bnRgb);
          blueThreshold = bnRgb[0];
        } else {
          blueThreshold = (BLUE_NOISE_RANKS[((y - dy) & (BLUE_NOISE_SIZE - 1)) * BLUE_NOISE_SIZE + ((x - dx) & (BLUE_NOISE_SIZE - 1))] + .5) / BLUE_NOISE_RANKS.length;
        }
      }
      if (ordered)
        pattern = ordered[((y - dy) & orderedMask) * orderedSize + ((x - dx) & orderedMask)];
      else if (algorithm === "noise") pattern = noise(x - dx, y - dy) - 0.5;
      else if (algorithm === "lines") pattern = mod(y - dy, 4) / 3 - 0.5;
      else if (algorithm === "vertical-lines") pattern = mod(x - dx, 4) / 3 - .5;
      else if (algorithm === "diagonal-lines") pattern = mod(x - dx + y - dy, 4) / 3 - .5;
      else if (algorithm === "radial") pattern = mod(Math.hypot(x - width / 2, y - height / 2) - shift, 6) / 6 - .5;
      else if (algorithm === "halftone")
        pattern = Math.hypot(mod(x - dx, 6) - 2.5, mod(y - dy, 6) - 2.5) / 3.54 - 0.5;
      const offset = (pattern * amount + phase + (0.5 - threshold)) * 128;
      const srcR = linear ? SRGB_TO_LINEAR[data[i]] : data[i];
      const srcG = linear ? SRGB_TO_LINEAR[data[i + 1]] : data[i + 1];
      const srcB = linear ? SRGB_TO_LINEAR[data[i + 2]] : data[i + 2];
      const r = srcR + offset + (errors?.[ex] ?? 0),
        g = srcG + offset + (errors?.[ex + 1] ?? 0),
        b = srcB + offset + (errors?.[ex + 2] ?? 0);
      pickColor(r, g, b, blueThreshold, picked);
      data[i] = picked[0];
      data[i + 1] = picked[1];
      data[i + 2] = picked[2];
      if (errors && kernel) {
        errors[ex] = errors[ex + 1] = errors[ex + 2] = 0;
        for (const [kdx, kdy, weight] of kernel) {
          const nx = x + kdx * dir;
          if (nx < 0 || nx >= width || y + kdy >= height) continue;
          const j = (((y + kdy) % 3) * width + nx) * 3;
          errors[j] += (r - picked[3]) * weight * amount;
          errors[j + 1] += (g - picked[4]) * weight * amount;
          errors[j + 2] += (b - picked[5]) * weight * amount;
        }
      }
    }
  }
}
