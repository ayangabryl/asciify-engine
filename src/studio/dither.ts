import {
  STUDIO_PALETTES,
  type StudioSettings,
  type DitherAlgorithm,
} from "./model";
import { BLUE_NOISE_RANKS, BLUE_NOISE_SIZE } from './blue-noise';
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
/** In-place palette quantization with optional linear-light accuracy and serpentine error diffusion. */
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
  const orderedSize = algorithm.startsWith("bayer") ? Number(algorithm.slice(5)) : 0;
  const ordered = orderedTables.get(orderedSize);
  const orderedMask = orderedSize - 1;
  const luminanceMapping = options.colorSpace === "luminance";
  const colors =
    options.palette === "custom"
      ? options.colors
      : (STUDIO_PALETTES[options.palette] ?? STUDIO_PALETTES.mono);
  const paletteSrgb = colors.map(rgb);
  const paletteWork = linear
    ? paletteSrgb.map(c => [SRGB_TO_LINEAR[c[0]], SRGB_TO_LINEAR[c[1]], SRGB_TO_LINEAR[c[2]]])
    : paletteSrgb;
  const kernel = kernels[algorithm];
  const errors = kernel ? new Float32Array(width * 3 * 3) : null;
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
      const blueThreshold = blueNoise
        ? (BLUE_NOISE_RANKS[((y - dy) & (BLUE_NOISE_SIZE - 1)) * BLUE_NOISE_SIZE + ((x - dx) & (BLUE_NOISE_SIZE - 1))] + .5) / BLUE_NOISE_RANKS.length
        : 0;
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
      let cr = 0, cg = 0, cb = 0;
      let qr = 0, qg = 0, qb = 0;
      if (!paletteWork.length) {
        if (linear) {
          if (blueNoise) {
            const step = Math.max(0, Math.min(1, .5 + (blueThreshold - .5) * amount));
            const ir = blueNoiseCubeLinear(r, step);
            const ig = blueNoiseCubeLinear(g, step);
            const ib = blueNoiseCubeLinear(b, step);
            cr = CUBE_SRGB[ir]; cg = CUBE_SRGB[ig]; cb = CUBE_SRGB[ib];
            qr = CUBE_LINEAR[ir]; qg = CUBE_LINEAR[ig]; qb = CUBE_LINEAR[ib];
          } else {
            const ir = nearestCubeLinear(r);
            const ig = nearestCubeLinear(g);
            const ib = nearestCubeLinear(b);
            cr = CUBE_SRGB[ir]; cg = CUBE_SRGB[ig]; cb = CUBE_SRGB[ib];
            qr = CUBE_LINEAR[ir]; qg = CUBE_LINEAR[ig]; qb = CUBE_LINEAR[ib];
          }
        } else if (blueNoise) {
          const step = Math.max(0, Math.min(1, .5 + (blueThreshold - .5) * amount));
          cr = qr = Math.floor(r / 51 + 1 - step) * 51;
          cg = qg = Math.floor(g / 51 + 1 - step) * 51;
          cb = qb = Math.floor(b / 51 + 1 - step) * 51;
        } else {
          cr = qr = Math.round(r / 51) * 51;
          cg = qg = Math.round(g / 51) * 51;
          cb = qb = Math.round(b / 51) * 51;
        }
      } else {
        let best = Infinity;
        let second = Infinity, bestIndex = 0, secondIndex = 0;
        const tone = r * wr + g * wg + b * wb;
        for (let pi = 0; pi < paletteWork.length; pi++) {
          const c = paletteWork[pi];
          const d = luminanceMapping ? (tone - paletteLuma[pi]) ** 2 :
            (r - c[0]) ** 2 * wr +
            (g - c[1]) ** 2 * wg +
            (b - c[2]) ** 2 * wb;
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
          // Mix the two closest palette entries by projection, rather than
          // adding arbitrary RGB noise. This preserves monochrome coverage.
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
        [cr, cg, cb] = paletteSrgb[chosen];
        [qr, qg, qb] = paletteWork[chosen];
      }
      data[i] = cr;
      data[i + 1] = cg;
      data[i + 2] = cb;
      if (errors && kernel) {
        errors[ex] = errors[ex + 1] = errors[ex + 2] = 0;
        for (const [kdx, kdy, weight] of kernel) {
          const nx = x + kdx * dir;
          if (nx < 0 || nx >= width || y + kdy >= height) continue;
          const j = (((y + kdy) % 3) * width + nx) * 3;
          errors[j] += (r - qr) * weight * amount;
          errors[j + 1] += (g - qg) * weight * amount;
          errors[j + 2] += (b - qb) * weight * amount;
        }
      }
    }
  }
}
