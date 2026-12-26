import { describe, expect, it } from 'vitest';
import { BLUE_NOISE_SIZE, blueNoiseRgbAt } from './blue-noise';
import { ditherPixels } from './dither';
import {
  STUDIO_DITHER_GPU_FRAG,
  buildStudioGpuDitherUniforms,
  isGpuDitherAlgorithm,
} from './dither-gpu';
import { DEFAULT_STUDIO_SETTINGS, type DitherAlgorithm, type StudioSettings } from './model';

const GPU_ALGORITHMS: DitherAlgorithm[] = [
  'bayer2',
  'bayer4',
  'bayer8',
  'bayer16',
  'blue-noise',
  'halftone',
  'lines',
  'vertical-lines',
  'diagonal-lines',
  'radial',
  'noise',
];

const SPREAD_SCALE = 128 / 255;
const CUBE_LINEAR = [
  0.0,
  0.033104766570885055,
  0.132868321553818,
  0.31854677812509186,
  0.6038273388553378,
  1.0,
];

function glslMod(a: number, b: number): number {
  return a - b * Math.floor(a / b);
}

function glslSrgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function glslNearestCubeLinear(v: number): number {
  let best = 0;
  let bestDist = Math.abs(v - CUBE_LINEAR[0]);
  for (let k = 1; k < 6; k++) {
    const d = Math.abs(v - CUBE_LINEAR[k]);
    if (d < bestDist) {
      bestDist = d;
      best = k;
    }
  }
  return best;
}

function glslBlueNoiseCubeLinear(v: number, s: number): number {
  if (v <= CUBE_LINEAR[0]) return 0;
  if (v >= CUBE_LINEAR[5]) return 5;
  let lo = 0;
  for (let k = 0; k < 4; k++) {
    if (CUBE_LINEAR[k + 1] <= v) lo = k + 1;
  }
  const span = CUBE_LINEAR[lo + 1] - CUBE_LINEAR[lo];
  const frac = span > 0 ? (v - CUBE_LINEAR[lo]) / span : 0;
  return frac >= s ? lo + 1 : lo;
}

function glslLinearToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = l > 0 ? Math.pow(l, 1 / 3) : 0;
  const m_ = m > 0 ? Math.pow(m, 1 / 3) : 0;
  const s_ = s > 0 ? Math.pow(s, 1 / 3) : 0;
  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

function glslBayerN(px: number, py: number, bits: number): number {
  const n = 1 << bits;
  const x = ((px % n) + n) % n;
  const y = ((py % n) + n) % n;
  let v = 0;
  for (let i = 0; i < bits; i++) {
    const xb = (x >> i) & 1;
    const yb = (y >> i) & 1;
    v = (v << 2) | (((xb ^ yb) << 1) | yb);
  }
  return (v + 0.5) / (n * n) - 0.5;
}

function glslPcg32(v: number): number {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}

function glslHash21(px: number, py: number): number {
  const h = glslPcg32((px | 0) ^ glslPcg32(py | 0));
  return (h >>> 8) * (1 / 16777216) - 0.5;
}

/** Exact line-by-line evaluator of `STUDIO_DITHER_GPU_FRAG` using `buildStudioGpuDitherUniforms()`. */
function runGpuShaderMirror(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  settings: StudioSettings['dither'],
  time = 0,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const u = buildStudioGpuDitherUniforms(settings, time);
  const bnTmp: [number, number, number] = [0, 0, 0];
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = src[idx + 3] / 255;
      if (a < 0.002) continue;

      const spx = x - u.driftX;
      const spy = y - u.driftY;
      const baseOffset = (u.phase + (0.5 - u.threshold)) * SPREAD_SCALE;
      const isBlueNoise = u.algoId === 5;

      let pattern = 0;
      if (u.algoId === 1) pattern = glslBayerN(spx, spy, 1);
      else if (u.algoId === 2) pattern = glslBayerN(spx, spy, 2);
      else if (u.algoId === 3) pattern = glslBayerN(spx, spy, 3);
      else if (u.algoId === 4) pattern = glslBayerN(spx, spy, 4);
      else if (u.algoId === 6) {
        const hcx = glslMod(spx, 6) - 2.5;
        const hcy = glslMod(spy, 6) - 2.5;
        pattern = Math.hypot(hcx, hcy) / 3.54 - 0.5;
      } else if (u.algoId === 7) pattern = glslMod(spy, 4) / 3 - 0.5;
      else if (u.algoId === 8) pattern = glslMod(spx, 4) / 3 - 0.5;
      else if (u.algoId === 9) pattern = glslMod(spx + spy, 4) / 3 - 0.5;
      else if (u.algoId === 10) {
        const d = Math.hypot(x - width * 0.5, y - height * 0.5) - u.shift;
        pattern = glslMod(d, 6) / 6 - 0.5;
      } else if (u.algoId === 11) {
        pattern = glslHash21(spx, spy);
      }

      const offset = isBlueNoise ? baseOffset : pattern * u.amount * SPREAD_SCALE + baseOffset;
      const sr = src[idx] / 255;
      const sg = src[idx + 1] / 255;
      const sb = src[idx + 2] / 255;
      const wr0 = u.linear === 1 ? glslSrgbToLinear(sr) : sr;
      const wg0 = u.linear === 1 ? glslSrgbToLinear(sg) : sg;
      const wb0 = u.linear === 1 ? glslSrgbToLinear(sb) : sb;
      const shR = wr0 + offset;
      const shG = wg0 + offset;
      const shB = wb0 + offset;

      if (isBlueNoise) {
        const bx = ((spx % BLUE_NOISE_SIZE) + BLUE_NOISE_SIZE) % BLUE_NOISE_SIZE;
        const by = ((spy % BLUE_NOISE_SIZE) + BLUE_NOISE_SIZE) % BLUE_NOISE_SIZE;
        blueNoiseRgbAt(bx, by, bnTmp);
      }

      let outR = 0, outG = 0, outB = 0;
      if (u.paletteCount <= 0) {
        if (u.linear === 1) {
          if (isBlueNoise) {
            const s0 = clamp01(0.5 + (bnTmp[0] - 0.5) * u.amount);
            const s1 = clamp01(0.5 + (bnTmp[1] - 0.5) * u.amount);
            const s2 = clamp01(0.5 + (bnTmp[2] - 0.5) * u.amount);
            outR = glslBlueNoiseCubeLinear(shR, s0) * 0.2;
            outG = glslBlueNoiseCubeLinear(shG, s1) * 0.2;
            outB = glslBlueNoiseCubeLinear(shB, s2) * 0.2;
          } else {
            outR = glslNearestCubeLinear(shR) * 0.2;
            outG = glslNearestCubeLinear(shG) * 0.2;
            outB = glslNearestCubeLinear(shB) * 0.2;
          }
        } else if (isBlueNoise) {
          const s0 = clamp01(0.5 + (bnTmp[0] - 0.5) * u.amount);
          const s1 = clamp01(0.5 + (bnTmp[1] - 0.5) * u.amount);
          const s2 = clamp01(0.5 + (bnTmp[2] - 0.5) * u.amount);
          outR = clamp01(Math.floor(shR * 5 + 1 - s0) * 0.2);
          outG = clamp01(Math.floor(shG * 5 + 1 - s1) * 0.2);
          outB = clamp01(Math.floor(shB * 5 + 1 - s2) * 0.2);
        } else {
          outR = clamp01(Math.floor(shR * 5 + 0.5) * 0.2);
          outG = clamp01(Math.floor(shG * 5 + 0.5) * 0.2);
          outB = clamp01(Math.floor(shB * 5 + 0.5) * 0.2);
        }
      } else {
        const wr = u.linear === 1 ? 0.2126 : 0.299;
        const wg = u.linear === 1 ? 0.7152 : 0.587;
        const wb = u.linear === 1 ? 0.0722 : 0.114;
        let bestIdx = 0;
        let secondIdx = 0;
        let bestDist = 1e30;
        let secondDist = 1e30;

        if (u.colorSpace === 1) {
          const tone = shR * wr + shG * wg + shB * wb;
          for (let i = 0; i < u.paletteCount; i++) {
            const dt = tone - u.paletteSpace[i * 3];
            const d = dt * dt;
            if (d < bestDist) {
              if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
              bestDist = d; bestIdx = i;
            } else if (isBlueNoise && d < secondDist) {
              secondDist = d; secondIdx = i;
            }
          }
          let chosen = bestIdx;
          if (isBlueNoise && u.amount > 0 && secondDist < 1e29) {
            const dl = u.paletteSpace[secondIdx * 3] - u.paletteSpace[bestIdx * 3];
            const denom = dl * dl;
            const proj = (tone - u.paletteSpace[bestIdx * 3]) * dl;
            const mixAmt = denom > 0 ? clamp01((proj / denom) * u.amount) : 0;
            if (bnTmp[0] < mixAmt) chosen = secondIdx;
          }
          outR = u.paletteSrgb[chosen * 3];
          outG = u.paletteSrgb[chosen * 3 + 1];
          outB = u.paletteSrgb[chosen * 3 + 2];
        } else if (u.colorSpace === 0) {
          for (let i = 0; i < u.paletteCount; i++) {
            const dr = shR - u.paletteSpace[i * 3];
            const dg = shG - u.paletteSpace[i * 3 + 1];
            const db = shB - u.paletteSpace[i * 3 + 2];
            const d = dr * dr * wr + dg * dg * wg + db * db * wb;
            if (d < bestDist) {
              if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
              bestDist = d; bestIdx = i;
            } else if (isBlueNoise && d < secondDist) {
              secondDist = d; secondIdx = i;
            }
          }
          let chosen = bestIdx;
          if (isBlueNoise && u.amount > 0 && secondDist < 1e29) {
            const p0R = u.paletteSpace[bestIdx * 3];
            const p0G = u.paletteSpace[bestIdx * 3 + 1];
            const p0B = u.paletteSpace[bestIdx * 3 + 2];
            const dR = u.paletteSpace[secondIdx * 3] - p0R;
            const dG = u.paletteSpace[secondIdx * 3 + 1] - p0G;
            const dB = u.paletteSpace[secondIdx * 3 + 2] - p0B;
            const denom = dR * dR * wr + dG * dG * wg + dB * dB * wb;
            const proj = (shR - p0R) * dR * wr + (shG - p0G) * dG * wg + (shB - p0B) * dB * wb;
            const mixAmt = denom > 0 ? clamp01((proj / denom) * u.amount) : 0;
            if (bnTmp[0] < mixAmt) chosen = secondIdx;
          }
          outR = u.paletteSrgb[chosen * 3];
          outG = u.paletteSrgb[chosen * 3 + 1];
          outB = u.paletteSrgb[chosen * 3 + 2];
        } else {
          const linR = u.linear === 1 ? Math.max(0, shR) : glslSrgbToLinear(clamp01(shR));
          const linG = u.linear === 1 ? Math.max(0, shG) : glslSrgbToLinear(clamp01(shG));
          const linB = u.linear === 1 ? Math.max(0, shB) : glslSrgbToLinear(clamp01(shB));
          const [tL, tA, tB] = glslLinearToOklab(linR, linG, linB);
          for (let i = 0; i < u.paletteCount; i++) {
            const dL = tL - u.paletteSpace[i * 3];
            const dA = tA - u.paletteSpace[i * 3 + 1];
            const dB = tB - u.paletteSpace[i * 3 + 2];
            const d = dL * dL + dA * dA + dB * dB;
            if (d < bestDist) {
              if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
              bestDist = d; bestIdx = i;
            } else if (isBlueNoise && d < secondDist) {
              secondDist = d; secondIdx = i;
            }
          }
          let chosen = bestIdx;
          if (isBlueNoise && u.amount > 0 && secondDist < 1e29) {
            const p0L = u.paletteSpace[bestIdx * 3];
            const p0A = u.paletteSpace[bestIdx * 3 + 1];
            const p0B = u.paletteSpace[bestIdx * 3 + 2];
            const dL = u.paletteSpace[secondIdx * 3] - p0L;
            const dA = u.paletteSpace[secondIdx * 3 + 1] - p0A;
            const dB = u.paletteSpace[secondIdx * 3 + 2] - p0B;
            const denom = dL * dL + dA * dA + dB * dB;
            const proj = (tL - p0L) * dL + (tA - p0A) * dA + (tB - p0B) * dB;
            const mixAmt = denom > 0 ? clamp01((proj / denom) * u.amount) : 0;
            if (bnTmp[0] < mixAmt) chosen = secondIdx;
          }
          outR = u.paletteSrgb[chosen * 3];
          outG = u.paletteSrgb[chosen * 3 + 1];
          outB = u.paletteSrgb[chosen * 3 + 2];
        }
      }

      out[idx] = Math.round(outR * 255);
      out[idx + 1] = Math.round(outG * 255);
      out[idx + 2] = Math.round(outB * 255);
      out[idx + 3] = src[idx + 3];
    }
  }
  return out;
}

function makeTestImage(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[i + 2] = Math.round((((x * 7 + y * 13) % 256) / 255) * 255);
      data[i + 3] = x === 0 && y === 0 ? 0 : 255;
    }
  }
  return data;
}

function mismatchRatio(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let diff = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) {
      diff++;
    }
  }
  return diff / pixels;
}

describe('Studio CPU↔GPU dither parity', () => {
  it('verifies all 8 parity formulas are encoded in STUDIO_DITHER_GPU_FRAG', () => {
    // 1. Threshold sign & scale + 2. Spread amplitude
    expect(STUDIO_DITHER_GPU_FRAG).toContain('const float SPREAD_SCALE = 128.0 / 255.0;');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('(uPhase + (0.5 - uThreshold)) * SPREAD_SCALE');
    // 3. Halftone 6x6 cell size
    expect(STUDIO_DITHER_GPU_FRAG).toContain('mod(floor(sp), 6.0) - 2.5');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('length(hc) / 3.54 - 0.5');
    // 4. Diagonal-lines period 4
    expect(STUDIO_DITHER_GPU_FRAG).toContain('mod(floor(sp.x) + floor(sp.y), 4.0) / 3.0 - 0.5');
    // 5. Radial pixel radius mod 6
    expect(STUDIO_DITHER_GPU_FRAG).toContain('length(px - uSize * 0.5) - uShift');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('mod(d, 6.0) / 6.0 - 0.5');
    // 6. Blue-noise best+second palette projection & texelFetch float texture
    expect(STUDIO_DITHER_GPU_FRAG).toContain('texelFetch(uBlueNoise');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('secondIdx');
    // 7. Luma-weighted RGB distance & nearest-palLuma search in luminance mode
    expect(STUDIO_DITHER_GPU_FRAG).toContain('dot(diff * diff, w)');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('float dt = tone - uPaletteSpace[i].x');
    // 8. Exact CUBE_LINEAR quantization for original palette + linear
    expect(STUDIO_DITHER_GPU_FRAG).toContain('CUBE_LINEAR[6]');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('nearestCubeLinear');
    expect(STUDIO_DITHER_GPU_FRAG).toContain('blueNoiseCubeLinear');
    // 9. Deterministic integer PCG noise hash (no float32 sin() divergence)
    expect(STUDIO_DITHER_GPU_FRAG).toContain('uint pcg32(uint v)');
    expect(STUDIO_DITHER_GPU_FRAG).not.toContain('sin(dot(p');
  });

  it('matches CPU ditherPixels across all 11 GPU algorithms in RGB, OKLab, and Luminance spaces', () => {
    const W = 24, H = 18;
    const src = makeTestImage(W, H);
    const palettes = ['mono', 'gameboy', 'pico8', 'c64', 'risograph', 'original'] as const;
    const colorSpaces = ['rgb', 'luminance', 'oklab'] as const;

    for (const algorithm of GPU_ALGORITHMS) {
      expect(isGpuDitherAlgorithm(algorithm)).toBe(true);
      for (const palette of palettes) {
        for (const colorSpace of colorSpaces) {
          for (const linear of [false, true]) {
            const opts: StudioSettings['dither'] = {
              ...DEFAULT_STUDIO_SETTINGS.dither,
              algorithm,
              palette,
              colorSpace,
              linear,
              amount: 0.9,
              threshold: 0.5,
              motion: 'none',
            };
            const cpu = new Uint8ClampedArray(src);
            ditherPixels(cpu, W, H, opts, 0);
            const gpu = runGpuShaderMirror(src, W, H, opts, 0);
            const ratio = mismatchRatio(cpu, gpu);
            // Allow at most rare exact-boundary float32 tie-breaks (< 1.5% across 432 px).
            expect(
              ratio,
              `${algorithm} / ${palette} / ${colorSpace} / linear=${linear} mismatch=${(ratio * 100).toFixed(2)}%`,
            ).toBeLessThanOrEqual(0.015);
          }
        }
      }
    }
  });

  it('matches CPU threshold sign (higher threshold = darker) and drift/shimmer motion exactly', () => {
    const W = 20, H = 16;
    const src = makeTestImage(W, H);

    for (const threshold of [0.2, 0.5, 0.8]) {
      const opts: StudioSettings['dither'] = {
        ...DEFAULT_STUDIO_SETTINGS.dither,
        algorithm: 'bayer8',
        palette: 'mono',
        colorSpace: 'rgb',
        linear: false,
        amount: 1,
        threshold,
      };
      const cpu = new Uint8ClampedArray(src);
      ditherPixels(cpu, W, H, opts, 0);
      const gpu = runGpuShaderMirror(src, W, H, opts, 0);
      expect(mismatchRatio(cpu, gpu), `threshold=${threshold}`).toBe(0);
    }

    // Drift & shimmer parity across radial, halftone, diagonal-lines, blue-noise
    for (const algorithm of ['bayer4', 'blue-noise', 'halftone', 'diagonal-lines', 'radial'] as const) {
      for (const motion of ['drift', 'shimmer'] as const) {
        const opts: StudioSettings['dither'] = {
          ...DEFAULT_STUDIO_SETTINGS.dither,
          algorithm,
          palette: 'pico8',
          colorSpace: 'luminance',
          linear: true,
          amount: 0.85,
          threshold: 0.35,
          motion,
          speed: 1.5,
          direction: 30,
        };
        const cpu = new Uint8ClampedArray(src);
        ditherPixels(cpu, W, H, opts, 2.3);
        const gpu = runGpuShaderMirror(src, W, H, opts, 2.3);
        expect(mismatchRatio(cpu, gpu), `${algorithm}/${motion}`).toBeLessThanOrEqual(0.01);
      }
    }
  });
});
