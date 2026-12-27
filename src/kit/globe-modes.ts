/**
 * Native 2× Retina 2D rendering modes for `globe()`:
 *  - `paintRetinaBrailleSphere`: 8×8 Bayer ordered-dithered 2×4 Retina Braille with airy circular pins
 *  - `paintRetinaAsciiSphere`: editorial Swiss letterpress Retina monospace ASCII with 2×2 coastline AA
 *  - `paintRetinaHalftoneSphere`: 45°-angled Swiss print halftone with area-accurate `sqrt(tone)` dot radii
 *
 * All three renderers share the exact perspective camera (`CAM_D = 3.6`, `PERSP_NORM`, `HORIZON_VZ`),
 * 3D physical impact-wave displacement (`WAVE_DISP = 0.125`) with analytical wave-slope lighting,
 * 0.333° Natural Earth 1:50m atlas lookups, and Pantone matte terracotta country shading as `dots` mode.
 *
 * Zero external dependencies and zero per-frame heap allocations after warm-up.
 */
import { GLOBE_ATLAS_HEIGHT, GLOBE_ATLAS_WIDTH, globeAtlasGrid } from './globe-atlas';

export interface GlobePreparedRipple {
  ox: number;
  oy: number;
  oz: number;
  front: number;
  invW: number;
  decay: number;
  minCos: number;
  maxCos: number;
}

export interface GlobeHoverWave {
  ox: number;
  oy: number;
  oz: number;
  strength: number;
}

export interface GlobeModeRenderParams {
  pen: CanvasRenderingContext2D;
  w: number;
  h: number;
  px: number;
  cx: number;
  cy: number;
  R: number;
  centre: number;
  tilt: number;
  dialReserve: number;
  backside: number;
  graticule: number;
  darkSurface: boolean;
  inkRgb: [number, number, number];
  accentRgb: [number, number, number];
  selectedCountryId: number;
  countryOrigin: [number, number, number] | null;
  countryFloodCos: number;
  ripples: readonly GlobePreparedRipple[];
  hover: GlobeHoverWave | null;
}

// ── Shared geometry, optics & wave physics constants (100% parity with paintRetinaSphere) ──

const RAD = Math.PI / 180;
const HALF_PI = Math.PI * 0.5;
const TWO_PI = Math.PI * 2;
const INV_PI = 1 / Math.PI;
const HALF_INV_PI = 0.5 / Math.PI;
const SQRT1_2 = Math.SQRT1_2;

const CAM_D = 3.6;
const PERSP_NORM = Math.sqrt(CAM_D * CAM_D - 1);
const INV_PERSP_NORM = 1 / PERSP_NORM;
const HORIZON_VZ = 1 / CAM_D;
const INV_FRONT_SPAN = 1 / (1 - HORIZON_VZ);
const WAVE_DISP = 0.125;
const INV_EDGE_BAND = 1 / 0.24;
const DIAL_RIM_MAX = 0.017;
const INV_DIAL_RIM = 1 / DIAL_RIM_MAX;
const HOVER_INV_SIG2 = 1 / (0.095 * 0.095);

const AW = GLOBE_ATLAS_WIDTH;
const AH = GLOBE_ATLAS_HEIGHT;

// Architectural upper-right-front directional key light & Blinn-Phong half-vector in view space
const LX = 0.22;
const LY = 0.56;
const LZ = 0.799;
const HX = 0.122;
const HY = 0.311;
const HZ = 0.943;

// Canonical 8×8 Bayer ordered dither matrix normalized to (v + 0.5) / 64 (64 smooth tonal levels)
const BAYER8 = Float32Array.from(
  [
     0, 32,  8, 40,  2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44,  4, 36, 14, 46,  6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
     3, 35, 11, 43,  1, 33,  9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47,  7, 39, 13, 45,  5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ],
  (v) => (v + 0.5) / 64,
);

// Canonical 4×4 Bayer ordered dither matrix normalized to (v + 0.5) / 16 (subtle ASCII ramp dithering)
const BAYER4 = Float32Array.from(
  [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ],
  (v) => (v + 0.5) / 16,
);

// 11-step optically balanced Swiss letterpress character ramp (indices 1..10 visible)
const ASCII_CHARS = [' ', '.', '·', ':', '-', '=', '+', '*', '#', '%', '@'] as const;
const ASCII_COV_MUL = [0, 0.24, 0.48, 0.74, 1.0] as const;

function clamp(v: number, lo = 0, hi = 1): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// Abramowitz & Stegun 4.4.45 minimax arcsin: max error < 6.8e-5 rad (< 0.004°, 85× finer than 0.333° atlas)
function fastAsin(x: number): number {
  const ax = x < 0 ? -x : x;
  const c = ax > 1 ? 1 : ax;
  const r = HALF_PI - Math.sqrt(1 - c) * (1.5707288 + c * (-0.2121144 + c * (0.0742610 - c * 0.0187293)));
  return x < 0 ? -r : r;
}

// 3-term minimax atan2 across all 4 quadrants: max error < 6.1e-4 rad (< 0.035°, 9.5× finer than 0.333° atlas)
function fastAtan2(y: number, x: number): number {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  if (ax >= ay) {
    const z = y / x;
    const z2 = z * z;
    let a = z * (0.995354 - z2 * (0.288679 - 0.079331 * z2));
    if (x < 0) a += y < 0 ? -Math.PI : Math.PI;
    return a;
  }
  const z = x / y;
  const z2 = z * z;
  return (y > 0 ? HALF_PI : -HALF_PI) - z * (0.995354 - z2 * (0.288679 - 0.079331 * z2));
}

// Reusable module-level scratch buffers (zero per-frame heap allocations)
const WAVE_OUT = new Float64Array(4); // [wave, dnx, dny, dnz]
const LIGHT_OUT = new Float64Array(2); // [waveShade, spec]
let lastWaveTouched = false;

/** Fast scalar-only pass-1 impact-wave height evaluation (skips slope derivatives until land hit). */
function evaluateWaveHeight(
  x0: number,
  y0: number,
  z0: number,
  ripples: readonly GlobePreparedRipple[],
  hover: GlobeHoverWave | null,
): number {
  let wave = 0;
  let touched = false;

  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i];
    const cosTheta = x0 * rip.ox + y0 * rip.oy + z0 * rip.oz;
    if (cosTheta < rip.minCos || cosTheta > rip.maxCos) continue;
    touched = true;
    const clampedCos = cosTheta > 1 ? 1 : cosTheta < -1 ? -1 : cosTheta;
    const theta = HALF_PI - fastAsin(clampedCos);
    const u = (theta - rip.front) * rip.invW;
    const g1 = u > -3.7 && u < 3.7 ? Math.exp(-0.5 * u * u) : 0;
    const u2 = (u + 1.65) * 1.1111111;
    const g2 = u2 > -3.7 && u2 < 3.7 ? -0.58 * Math.exp(-0.5 * u2 * u2) : 0;
    const u3 = (u + 3.20) * 0.952381;
    const g3 = u3 > -3.7 && u3 < 3.7 ? 0.30 * Math.exp(-0.5 * u3 * u3) : 0;
    wave += (g1 + g2 + g3) * rip.decay;
  }

  if (hover !== null && hover.strength > 0.01) {
    const cosH = x0 * hover.ox + y0 * hover.oy + z0 * hover.oz;
    if (cosH > 0.96) {
      touched = true;
      const cH = cosH > 1 ? 1 : cosH;
      const thetaH = HALF_PI - fastAsin(cH);
      wave += Math.exp(-0.5 * thetaH * thetaH * HOVER_INV_SIG2) * hover.strength * 0.32;
    }
  }

  lastWaveTouched = touched;
  return wave === 0 ? 0 : clamp(wave, -0.75, 1.35);
}

/**
 * Evaluates physical 3D impact-wave radial displacement and exact analytical Earth-space
 * normal perturbation (`dWave/dTheta`) along the geodesic direction from each ripple/hover origin.
 */
function evaluateWaveWithSlope(
  x0: number,
  y0: number,
  z0: number,
  ripples: readonly GlobePreparedRipple[],
  hover: GlobeHoverWave | null,
  out: Float64Array,
): boolean {
  let wave = 0;
  let dnx = 0;
  let dny = 0;
  let dnz = 0;
  let active = false;

  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i];
    const cosTheta = x0 * rip.ox + y0 * rip.oy + z0 * rip.oz;
    if (cosTheta < rip.minCos || cosTheta > rip.maxCos) continue;
    active = true;
    const clampedCos = cosTheta > 1 ? 1 : cosTheta < -1 ? -1 : cosTheta;
    const theta = HALF_PI - fastAsin(clampedCos);
    const u = (theta - rip.front) * rip.invW;

    // 3-part physical elastic shockwave: crisp leading crest + deep shadow trough + gentle secondary ring
    const g1 = u > -3.7 && u < 3.7 ? Math.exp(-0.5 * u * u) : 0;
    const u2 = (u + 1.65) * 1.1111111;
    const g2 = u2 > -3.7 && u2 < 3.7 ? -0.58 * Math.exp(-0.5 * u2 * u2) : 0;
    const u3 = (u + 3.20) * 0.952381;
    const g3 = u3 > -3.7 && u3 < 3.7 ? 0.30 * Math.exp(-0.5 * u3 * u3) : 0;

    const dec = rip.decay;
    wave += (g1 + g2 + g3) * dec;

    const d1 = -u * g1;
    const d2 = -(u2 * 1.1111111) * g2;
    const d3 = -(u3 * 0.952381) * g3;
    const dWaveDTheta = (d1 + d2 + d3) * rip.invW * dec;
    const sinSq = 1 - clampedCos * clampedCos;
    if (sinSq > 1e-8) {
      const scale = (WAVE_DISP * dWaveDTheta) / Math.sqrt(sinSq);
      dnx -= scale * (x0 * clampedCos - rip.ox);
      dny -= scale * (y0 * clampedCos - rip.oy);
      dnz -= scale * (z0 * clampedCos - rip.oz);
    }
  }

  if (hover !== null && hover.strength > 0.01) {
    const cosH = x0 * hover.ox + y0 * hover.oy + z0 * hover.oz;
    if (cosH > 0.96) {
      active = true;
      const cH = cosH > 1 ? 1 : cosH;
      const thetaH = HALF_PI - fastAsin(cH);
      const hFall = Math.exp(-0.5 * thetaH * thetaH * HOVER_INV_SIG2) * hover.strength * 0.32;
      wave += hFall;
      const sinSqH = 1 - cH * cH;
      if (sinSqH > 1e-8) {
        const dhH = -WAVE_DISP * thetaH * HOVER_INV_SIG2 * hFall;
        const scaleH = dhH / Math.sqrt(sinSqH);
        dnx -= scaleH * (x0 * cH - hover.ox);
        dny -= scaleH * (y0 * cH - hover.oy);
        dnz -= scaleH * (z0 * cH - hover.oz);
      }
    }
  }

  if (!active) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return false;
  }

  out[0] = clamp(wave, -0.75, 1.35);
  out[1] = dnx;
  out[2] = dny;
  out[3] = dnz;
  return true;
}

/** Fast cell-level conservative check: returns false when no ripple or hover wave can touch the cell. */
function cellNearAnyWave(
  x0: number,
  y0: number,
  z0: number,
  cosMargin: number,
  ripples: readonly GlobePreparedRipple[],
  hover: GlobeHoverWave | null,
): boolean {
  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i];
    const cosTheta = x0 * rip.ox + y0 * rip.oy + z0 * rip.oz;
    if (cosTheta >= rip.minCos - cosMargin && cosTheta <= rip.maxCos + cosMargin) return true;
  }
  if (hover !== null && hover.strength > 0.01) {
    const cosH = x0 * hover.ox + y0 * hover.oy + z0 * hover.oz;
    if (cosH > 0.96 - cosMargin) return true;
  }
  return false;
}

/** Computes analytical wave-slope Lambertian shading and Blinn-Phong crest specular highlight. */
function computeWaveLighting(
  x0: number,
  y0: number,
  z0: number,
  wave: number,
  dnx: number,
  dny: number,
  dnz: number,
  sphereNdotL: number,
  cosC: number,
  sinC: number,
  ct: number,
  st: number,
  out: Float64Array,
): void {
  let nx0 = x0 + dnx * 1.38;
  let ny0 = y0 + dny * 1.38;
  let nz0 = z0 + dnz * 1.38;
  const invLen = 1 / Math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0);
  nx0 *= invLen;
  ny0 *= invLen;
  nz0 *= invLen;
  const nwx = nx0 * cosC - nz0 * sinC;
  const nwz = nx0 * sinC + nz0 * cosC;
  const nvy = ny0 * ct - nwz * st;
  const nvz = ny0 * st + nwz * ct;

  const waveNdotL = clamp(nwx * LX + nvy * LY + nvz * LZ);
  const slopeDelta = waveNdotL - sphereNdotL;
  out[0] = clamp(1 + slopeDelta * 1.50 + (wave < 0 ? wave * 0.96 : wave * 0.56), 0.22, 1.76);

  const crestEnergy = Math.max(0, wave * 1.26 + Math.max(0, slopeDelta) * 0.86);
  if (crestEnergy > 0.02) {
    const ndotH = clamp(nwx * HX + nvy * HY + nvz * HZ);
    const nh2 = ndotH * ndotH;
    out[1] = nh2 * nh2 * ndotH * (crestEnergy > 1.35 ? 1.35 : crestEnergy);
  } else {
    out[1] = 0;
  }
}

/** O(1) atlas lookup from Earth-fixed unit vector `(x0, y0, z0)`. */
function lookupAtlas(grid: Uint8Array, x0: number, y0: number, z0: number): number {
  let py = Math.floor((0.5 - fastAsin(y0) * INV_PI) * AH);
  if (py < 0) py = 0;
  else if (py >= AH) py = AH - 1;
  let px = Math.floor((0.5 + fastAtan2(x0, z0) * HALF_INV_PI) * AW);
  if (px < 0) px += AW;
  else if (px >= AW) px -= AW;
  return grid[py * AW + px];
}

/**
 * Evaluates inverse-projection radial scale `invScale` at screen `(u0, v0)` for 3D wave displacement
 * with C¹-continuous dial rim saturation when `dialReserve > 0`. Returns `0` if outside displaced horizon.
 */
function computeCellInvDisp(
  u0: number,
  v0: number,
  r2: number,
  cosC: number,
  sinC: number,
  ct: number,
  st: number,
  dialReserve: number,
  ripples: readonly GlobePreparedRipple[],
  hover: GlobeHoverWave | null,
): number {
  let u = u0;
  let v = v0;
  let rr2 = r2;
  if (rr2 > 1) {
    const invSr = 0.9995 / Math.sqrt(rr2);
    u *= invSr;
    v *= invSr;
    rr2 = 0.999;
  }
  const a0 = u * INV_PERSP_NORM;
  const b0 = v * INV_PERSP_NORM;
  const t0 = (CAM_D - Math.sqrt(1 - rr2)) / (1 + a0 * a0 + b0 * b0);
  const vx = a0 * t0;
  const vy = b0 * t0;
  const vz = CAM_D - t0;
  const wy = vy * ct + vz * st;
  const wz = -vy * st + vz * ct;
  const x0 = vx * cosC + wz * sinC;
  const z0 = -vx * sinC + wz * cosC;

  const wave = evaluateWaveHeight(x0, wy, z0, ripples, hover);
  if (wave === 0) return r2 <= 1 ? 1 : 0;

  const edgeDist0 = vz > HORIZON_VZ ? vz - HORIZON_VZ : 0;
  const et = edgeDist0 >= 0.24 ? 1 : edgeDist0 * INV_EDGE_BAND;
  const edgeBase = dialReserve > 0 ? 0.14 : 0.24;
  const edgeTaper = edgeBase + (1 - edgeBase) * et * et * (3 - 2 * et);
  const dispR = 1 + WAVE_DISP * wave * edgeTaper;

  let sRatio = 1;
  if (dialReserve > 0 && r2 > 1) {
    const sr = Math.sqrt(r2);
    const normExcess = (sr - 1) * INV_DIAL_RIM;
    if (normExcess >= 0.995) return 0;
    const srIn = 1 + DIAL_RIM_MAX * 0.5 * Math.log((1 + normExcess) / (1 - normExcess));
    sRatio = srIn / sr;
  }
  return sRatio / dispR;
}

/** Exact far-hemisphere perspective intersection test; returns `backDepth` in `[0.25..1]` if land hits, else `0`. */
function sampleBacksideLand(
  u0: number,
  v0: number,
  r2: number,
  grid: Uint8Array,
  cosC: number,
  sinC: number,
  ct: number,
  st: number,
): number {
  if (r2 > 1) return 0;
  const a0 = u0 * INV_PERSP_NORM;
  const b0 = v0 * INV_PERSP_NORM;
  const q0 = a0 * a0 + b0 * b0;
  const tFar = (CAM_D + Math.sqrt(1 - r2)) / (1 + q0);
  const bvx = a0 * tFar;
  const bvy = b0 * tFar;
  const bvz = CAM_D - tFar;
  const bwy = bvy * ct + bvz * st;
  const bwz = -bvy * st + bvz * ct;
  const bx0 = bvx * cosC + bwz * sinC;
  const bz0 = -bvx * sinC + bwz * cosC;
  if (lookupAtlas(grid, bx0, bwy, bz0) === 0) return 0;
  return clamp(1 - (HORIZON_VZ - bvz) * 0.45, 0.25, 1);
}

/** Optional hairline perspective lat/lon graticule (exact parity with `paintRetinaSphere`). */
function drawGraticule(
  pen: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  px: number,
  c0: number,
  ct: number,
  st: number,
  graticule: number,
  ir: number,
  ig: number,
  ib: number,
): void {
  if (graticule <= 0) return;
  const g = graticule * RAD;
  const seg = 3 * RAD;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  const viewLatLon = (lat: number, lon: number) => {
    const cl = Math.cos(lat);
    const dLon = lon - c0;
    const wx = cl * Math.sin(dLon);
    const wy = Math.sin(lat);
    const wz = cl * Math.cos(dLon);
    vx = wx;
    vy = wy * ct - wz * st;
    vz = wy * st + wz * ct;
  };
  const trace = (front: boolean, alpha: number) => {
    pen.strokeStyle = `rgba(${ir},${ig},${ib},${alpha.toFixed(3)})`;
    pen.lineWidth = Math.max(0.55, px * 0.5);
    pen.beginPath();
    const run = (pts: (t: number) => void, from: number, to: number) => {
      let on = false;
      for (let t = from; t <= to + 1e-6; t += seg) {
        pts(t);
        if ((vz >= HORIZON_VZ) === front) {
          const persp = PERSP_NORM / (CAM_D - vz);
          const x = cx + vx * persp * R;
          const y = cy - vy * persp * R;
          if (on) pen.lineTo(x, y);
          else pen.moveTo(x, y);
          on = true;
        } else {
          on = false;
        }
      }
    };
    for (let lat = -HALF_PI + g; lat < HALF_PI - 1e-6; lat += g) {
      run((t) => viewLatLon(lat, t), -Math.PI, Math.PI);
    }
    for (let lon = -Math.PI; lon < Math.PI - 1e-6; lon += g) {
      run((t) => viewLatLon(t, lon), -HALF_PI, HALF_PI);
    }
    pen.stroke();
  };
  trace(false, 0.03);
  trace(true, 0.085);
}

// ── Cached ink & Pantone matte terracotta CSS color tables (zero per-frame string churn) ──

interface PaletteCache {
  key: string;
  colors: string[];
}

function buildInkPalette(ir: number, ig: number, ib: number, levels: number, minAlpha: number, maxAlpha: number): string[] {
  const colors = new Array<string>(levels);
  const span = maxAlpha - minAlpha;
  const inv = levels > 1 ? 1 / (levels - 1) : 0;
  for (let k = 0; k < levels; k++) {
    const a = minAlpha + k * inv * span;
    colors[k] = `rgba(${ir},${ig},${ib},${a.toFixed(3)})`;
  }
  return colors;
}

/**
 * Pantone matte terracotta shading curve matching `paintRetinaSphere()`:
 * deep rust shadow valleys -> pure saturated `accentRgb` (`#e45a22`) -> gleaming warm peach wave crests.
 */
function buildTerracottaPalette(ar: number, ag: number, ab: number, levels: number, minLight: number, maxLight: number): string[] {
  const hiR = Math.min(255, ar * 0.22 + 216);
  const hiG = Math.min(255, ag * 0.24 + 194);
  const hiB = Math.min(255, ab * 0.24 + 174);
  const colors = new Array<string>(levels);
  const span = maxLight - minLight;
  const inv = levels > 1 ? 1 / (levels - 1) : 0;
  for (let k = 0; k < levels; k++) {
    const light = minLight + k * inv * span;
    let rr: number;
    let gg: number;
    let bb: number;
    if (light <= 1) {
      rr = Math.round(ar * light);
      gg = Math.round(ag * light * (0.88 + 0.12 * light));
      bb = Math.round(ab * light * (0.80 + 0.20 * light));
    } else {
      const lift = clamp((light - 1) / 0.78);
      const mix = Math.pow(lift, 0.85) * 0.92;
      rr = Math.min(255, Math.round(ar + (hiR - ar) * mix));
      gg = Math.min(255, Math.round(ag + (hiG - ag) * mix));
      bb = Math.min(255, Math.round(ab + (hiB - ab) * mix));
    }
    colors[k] = `rgb(${rr},${gg},${bb})`;
  }
  return colors;
}

function getCachedInkPalette(
  cache: PaletteCache,
  ir: number,
  ig: number,
  ib: number,
  levels: number,
  minAlpha: number,
  maxAlpha: number,
): string[] {
  const key = `${ir},${ig},${ib},${levels},${minAlpha},${maxAlpha}`;
  if (cache.key !== key) {
    cache.key = key;
    cache.colors = buildInkPalette(ir, ig, ib, levels, minAlpha, maxAlpha);
  }
  return cache.colors;
}

function getCachedTerracottaPalette(
  cache: PaletteCache,
  ar: number,
  ag: number,
  ab: number,
  levels: number,
  minLight: number,
  maxLight: number,
): string[] {
  const key = `${ar},${ag},${ab},${levels},${minLight},${maxLight}`;
  if (cache.key !== key) {
    cache.key = key;
    cache.colors = buildTerracottaPalette(ar, ag, ab, levels, minLight, maxLight);
  }
  return cache.colors;
}

// ── Zero-allocation growable typed-array bucket pools ──

class XYBucketPool {
  readonly count: number;
  readonly xs: Float32Array[];
  readonly ys: Float32Array[];
  readonly lens: Int32Array;

  constructor(count: number, initialCap: number) {
    this.count = count;
    this.xs = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.ys = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.lens = new Int32Array(count);
  }

  clear(): void {
    this.lens.fill(0);
  }

  push(bucket: number, x: number, y: number): void {
    const len = this.lens[bucket];
    let bx = this.xs[bucket];
    let by = this.ys[bucket];
    if (len >= bx.length) {
      const nextCap = bx.length << 1;
      const nx = new Float32Array(nextCap);
      const ny = new Float32Array(nextCap);
      nx.set(bx);
      ny.set(by);
      this.xs[bucket] = bx = nx;
      this.ys[bucket] = by = ny;
    }
    bx[len] = x;
    by[len] = y;
    this.lens[bucket] = len + 1;
  }
}

class CharBucketPool {
  readonly count: number;
  readonly xs: Float32Array[];
  readonly ys: Float32Array[];
  readonly gs: Uint8Array[];
  readonly lens: Int32Array;

  constructor(count: number, initialCap: number) {
    this.count = count;
    this.xs = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.ys = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.gs = Array.from({ length: count }, () => new Uint8Array(initialCap));
    this.lens = new Int32Array(count);
  }

  clear(): void {
    this.lens.fill(0);
  }

  push(bucket: number, x: number, y: number, g: number): void {
    const len = this.lens[bucket];
    let bx = this.xs[bucket];
    let by = this.ys[bucket];
    let bg = this.gs[bucket];
    if (len >= bx.length) {
      const nextCap = bx.length << 1;
      const nx = new Float32Array(nextCap);
      const ny = new Float32Array(nextCap);
      const ng = new Uint8Array(nextCap);
      nx.set(bx);
      ny.set(by);
      ng.set(bg);
      this.xs[bucket] = bx = nx;
      this.ys[bucket] = by = ny;
      this.gs[bucket] = bg = ng;
    }
    bx[len] = x;
    by[len] = y;
    bg[len] = g;
    this.lens[bucket] = len + 1;
  }
}

class XYRBucketPool {
  readonly count: number;
  readonly xs: Float32Array[];
  readonly ys: Float32Array[];
  readonly rs: Float32Array[];
  readonly lens: Int32Array;

  constructor(count: number, initialCap: number) {
    this.count = count;
    this.xs = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.ys = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.rs = Array.from({ length: count }, () => new Float32Array(initialCap));
    this.lens = new Int32Array(count);
  }

  clear(): void {
    this.lens.fill(0);
  }

  push(bucket: number, x: number, y: number, r: number): void {
    const len = this.lens[bucket];
    let bx = this.xs[bucket];
    let by = this.ys[bucket];
    let br = this.rs[bucket];
    if (len >= bx.length) {
      const nextCap = bx.length << 1;
      const nx = new Float32Array(nextCap);
      const ny = new Float32Array(nextCap);
      const nr = new Float32Array(nextCap);
      nx.set(bx);
      ny.set(by);
      nr.set(br);
      this.xs[bucket] = bx = nx;
      this.ys[bucket] = by = ny;
      this.rs[bucket] = br = nr;
    }
    bx[len] = x;
    by[len] = y;
    br[len] = r;
    this.lens[bucket] = len + 1;
  }
}

// Persistent pools & palette caches per mode
const BRAILLE_INK_LEVELS = 16;
const BRAILLE_ACCENT_LEVELS = 18;
const brailleInkPool = new XYBucketPool(BRAILLE_INK_LEVELS, 1024);
const brailleAccentPool = new XYBucketPool(BRAILLE_ACCENT_LEVELS, 512);
const brailleInkCache: PaletteCache = { key: '', colors: [] };
const brailleAccentCache: PaletteCache = { key: '', colors: [] };

const ASCII_INK_LEVELS = 12;
const ASCII_ACCENT_LEVELS = 14;
const asciiInkPool = new CharBucketPool(ASCII_INK_LEVELS, 512);
const asciiAccentPool = new CharBucketPool(ASCII_ACCENT_LEVELS, 256);
const asciiInkCache: PaletteCache = { key: '', colors: [] };
const asciiAccentCache: PaletteCache = { key: '', colors: [] };

const HALFTONE_INK_LEVELS = 16;
const HALFTONE_ACCENT_LEVELS = 18;
const halftoneInkPool = new XYRBucketPool(HALFTONE_INK_LEVELS, 512);
const halftoneAccentPool = new XYRBucketPool(HALFTONE_ACCENT_LEVELS, 256);
const halftoneInkCache: PaletteCache = { key: '', colors: [] };
const halftoneAccentCache: PaletteCache = { key: '', colors: [] };

// ─────────────────────────────────────────────────────────────────────────────
// 1. 8×8 Bayer Dithered 2×4 Retina Braille
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Museum-grade, Swiss-engraved 8×8 Bayer ordered-dithered 2×4 Retina Braille renderer.
 * Every 2×4 Braille character block maintains tactile kerning and crisp circular pin breathing room,
 * with continuous 64-level spherical shading, pure dark negative-space oceans, ghostly far-hemisphere
 * backside stipple, physical 3D impact-wave displacement + ridge lighting, and sculpted Pantone terracotta
 * country highlights.
 */
export function paintRetinaBrailleSphere(p: GlobeModeRenderParams): void {
  const {
    pen, w, h, px, cx, cy, R, centre, tilt, dialReserve,
    backside, graticule, darkSurface, inkRgb, accentRgb,
    selectedCountryId, countryOrigin, countryFloodCos, ripples, hover,
  } = p;

  if (R < 2 || w <= 0 || h <= 0) return;

  const dpr = px > 0.25 ? px : 1;
  const Rcss = R / dpr;
  const grid = globeAtlasGrid();

  const ct = Math.cos(tilt * RAD);
  const st = Math.sin(tilt * RAD);
  const c0 = centre * RAD;
  const cosC = Math.cos(c0);
  const sinC = Math.sin(c0);
  const [ir, ig, ib] = inkRgb;
  const [ar, ag, ab] = accentRgb;

  if (graticule > 0) {
    drawGraticule(pen, cx, cy, R, dpr, c0, ct, st, graticule, ir, ig, ib);
  }

  // Authentic 2×4 Braille cell geometry with proportional kerning & airy circular pins across mobile and desktop
  const subStep = clamp(Rcss * 0.0056, 1.72, 2.75) * dpr;
  const cellW = subStep * 2 + Math.max(0.85 * dpr, subStep * 0.54);
  const cellH = subStep * 4 + Math.max(1.15 * dpr, subStep * 0.72);
  const dotR = subStep * 0.355;
  const halfSub = subStep * 0.5;
  const halfCellY = subStep * 1.5;

  const hasWaves = ripples.length > 0 || (hover !== null && hover.strength > 0.01);
  const maxRimR = hasWaves ? (dialReserve > 0 ? 1.0169 : 1.075) : 1;
  const maxRimR2 = maxRimR * maxRimR;
  const boundR = R * maxRimR;
  const invR = 1 / R;
  const backGain = backside > 0 ? backside * (darkSurface ? 0.62 : 0.42) : 0;
  const hasOriginFlood = countryOrigin !== null && countryFloodCos > -1;
  const co0 = countryOrigin ? countryOrigin[0] : 0;
  const co1 = countryOrigin ? countryOrigin[1] : 0;
  const co2 = countryOrigin ? countryOrigin[2] : 0;

  brailleInkPool.clear();
  brailleAccentPool.clear();

  // Clip Braille cell rows tightly to the visible intersection of sphere bounding box and canvas viewport
  const visMinY = Math.max(-dotR, cy - boundR - halfCellY);
  const visMaxY = Math.min(h + dotR, cy + boundR + halfCellY);
  const minCellRow = Math.floor((visMinY - cy) / cellH) - 1;
  const maxCellRow = Math.ceil((visMaxY - cy) / cellH) + 1;

  const visMinX = Math.max(-dotR, cx - boundR - halfSub);
  const visMaxX = Math.min(w + dotR, cx + boundR + halfSub);

  const inkMinA = 0.22;
  const inkMaxA = 1.0;
  const inkInvSpan = (BRAILLE_INK_LEVELS - 1) / (inkMaxA - inkMinA);
  const accMinL = 0.24;
  const accMaxL = 1.78;
  const accInvSpan = (BRAILLE_ACCENT_LEVELS - 1) / (accMaxL - accMinL);

  for (let row = minCellRow; row <= maxCellRow; row++) {
    const cellCy = cy + row * cellH;
    if (cellCy + halfCellY < -dotR || cellCy - halfCellY > h + dotR) continue;

    const dyMin = Math.max(0, Math.abs(cy - cellCy) - halfCellY);
    const vMin = dyMin * invR;
    if (vMin > maxRimR) continue;

    const spanX = Math.sqrt(Math.max(0, maxRimR2 - vMin * vMin)) * R + halfSub;
    const rowMinX = Math.max(visMinX, cx - spanX);
    const rowMaxX = Math.min(visMaxX, cx + spanX);
    const minCellCol = Math.floor((rowMinX - cx) / cellW);
    const maxCellCol = Math.ceil((rowMaxX - cx) / cellW);
    const rowSubBase = row * 4;

    for (let col = minCellCol; col <= maxCellCol; col++) {
      const cellCx = cx + col * cellW;
      if (cellCx + halfSub < -dotR || cellCx - halfSub > w + dotR) continue;

      // Cell-level wave quick-reject + 2-half inverse displacement (wave is ~80px wide vs ~5px sub-dot spacing)
      let cellHasWave = false;
      let halfInvDisp0 = 1;
      let halfInvDisp1 = 1;
      if (hasWaves) {
        const uCell = (cellCx - cx) * invR;
        const vCell = (cy - cellCy) * invR;
        let cr2 = uCell * uCell + vCell * vCell;
        if (cr2 <= maxRimR2 + 0.08) {
          let cu = uCell;
          let cv = vCell;
          if (cr2 > 1) {
            const invS = 0.999 / Math.sqrt(cr2);
            cu *= invS;
            cv *= invS;
            cr2 = 0.998;
          }
          const ca = cu * INV_PERSP_NORM;
          const cb = cv * INV_PERSP_NORM;
          const ct0 = (CAM_D - Math.sqrt(1 - cr2)) / (1 + ca * ca + cb * cb);
          const cvx = ca * ct0;
          const cvy = cb * ct0;
          const cvz = CAM_D - ct0;
          const cwy = cvy * ct + cvz * st;
          const cwz = -cvy * st + cvz * ct;
          const cx0 = cvx * cosC + cwz * sinC;
          const cz0 = -cvx * sinC + cwz * cosC;
          const margin = cvz > 0.62 ? 0.06 : 0.26;
          if (cellNearAnyWave(cx0, cwy, cz0, margin, ripples, hover)) {
            cellHasWave = true;
            const vTop = (cy - (cellCy - subStep)) * invR;
            const r2Top = uCell * uCell + vTop * vTop;
            const id0 = r2Top <= maxRimR2 + 0.04
              ? computeCellInvDisp(uCell, vTop, r2Top, cosC, sinC, ct, st, dialReserve, ripples, hover)
              : 0;
            halfInvDisp0 = id0;

            const vBot = (cy - (cellCy + subStep)) * invR;
            const r2Bot = uCell * uCell + vBot * vBot;
            const id1 = r2Bot <= maxRimR2 + 0.04
              ? computeCellInvDisp(uCell, vBot, r2Bot, cosC, sinC, ct, st, dialReserve, ripples, hover)
              : 0;
            halfInvDisp1 = id1;
          }
        }
      }

      const colSubBase = col * 2;
      const sx0 = cellCx - halfSub;
      const sx1 = cellCx + halfSub;

      // Lazily cache analytical wave-slope lighting once per 2×2 sub-block (~5px precision = 12× finer than wave width)
      let slopeReady0 = false;
      let waveShade0 = 1;
      let spec0 = 0;
      let slopeReady1 = false;
      let waveShade1 = 1;
      let spec1 = 0;

      for (let sr = 0; sr < 4; sr++) {
        const sy = cellCy + (sr - 1.5) * subStep;
        if (sy < -dotR || sy > h + dotR) continue;
        const v0 = (cy - sy) * invR;
        const v02 = v0 * v0;
        if (v02 > maxRimR2) continue;
        const bayerRowOff = ((rowSubBase + sr) & 7) << 3;
        const isTopHalf = sr < 2;
        const halfInvDisp = cellHasWave ? (isTopHalf ? halfInvDisp0 : halfInvDisp1) : 1;

        for (let sc = 0; sc < 2; sc++) {
          const sx = sc === 0 ? sx0 : sx1;
          if (sx < -dotR || sx > w + dotR) continue;
          const u0 = (sx - cx) * invR;
          const r2 = u0 * u0 + v02;
          if (cellHasWave) {
            if (r2 > maxRimR2) continue;
            if (halfInvDisp <= 0) continue;
          } else if (r2 > 1) {
            continue;
          }

          const ud = u0 * halfInvDisp;
          const vd = v0 * halfInvDisp;
          const rd2 = ud * ud + vd * vd;
          if (rd2 > 1) continue;

          const ad = ud * INV_PERSP_NORM;
          const bd = vd * INV_PERSP_NORM;
          const qd = ad * ad + bd * bd;
          const disc = Math.sqrt(1 - rd2);
          const td = (CAM_D - disc) / (1 + qd);
          const vx = ad * td;
          const vy = bd * td;
          const vz = CAM_D - td;
          const wy = vy * ct + vz * st;
          const wz = -vy * st + vz * ct;
          const x0 = vx * cosC + wz * sinC;
          const y0 = wy;
          const z0 = -vx * sinC + wz * cosC;

          const cid = lookupAtlas(grid, x0, y0, z0);
          const bayer = BAYER8[bayerRowOff | ((colSubBase + sc) & 7)];

          // Pure negative-space dark ocean (or delicate 8×8 Bayer dithered far-hemisphere backside land)
          if (cid === 0) {
            if (backGain > 0.004 && r2 <= 1) {
              let backDepth = 0;
              if (halfInvDisp === 1) {
                const tFar = (CAM_D + disc) / (1 + qd);
                const bvx = ad * tFar;
                const bvy = bd * tFar;
                const bvz = CAM_D - tFar;
                const bwy = bvy * ct + bvz * st;
                const bwz = -bvy * st + bvz * ct;
                const bx0 = bvx * cosC + bwz * sinC;
                const bz0 = -bvx * sinC + bwz * cosC;
                if (lookupAtlas(grid, bx0, bwy, bz0) !== 0) {
                  backDepth = clamp(1 - (HORIZON_VZ - bvz) * 0.45, 0.25, 1);
                }
              } else {
                backDepth = sampleBacksideLand(u0, v0, r2, grid, cosC, sinC, ct, st);
              }
              if (backDepth > 0) {
                const backTone = clamp(backGain * backDepth, 0.04, 0.24);
                if (backTone > bayer) {
                  const bAlpha = darkSurface ? 0.30 + 0.20 * backDepth : 0.24 + 0.16 * backDepth;
                  const bIdx = clamp(Math.round((bAlpha - inkMinA) * inkInvSpan), 0, BRAILLE_INK_LEVELS - 1);
                  brailleInkPool.push(bIdx, sx, sy);
                }
              }
            }
            continue;
          }

          // Front-hemisphere continent: sculpted 3D spherical curvature + limb falloff + wave-slope lighting
          const edgeDist = vz > HORIZON_VZ ? vz - HORIZON_VZ : 0;
          const frontDepth = edgeDist * INV_FRONT_SPAN;
          const limb = 0.16 + 0.84 * frontDepth * (1.28 - 0.28 * frontDepth);
          const sphereNdotL = clamp(vx * LX + vy * LY + vz * LZ);
          const key = 0.12 + 0.88 * sphereNdotL * (0.45 + 0.55 * sphereNdotL);
          const dome = key * limb;

          let waveShade = 1;
          let spec = 0;
          if (cellHasWave) {
            if (isTopHalf) {
              if (!slopeReady0) {
                slopeReady0 = true;
                if (evaluateWaveWithSlope(x0, y0, z0, ripples, hover, WAVE_OUT)) {
                  computeWaveLighting(
                    x0, y0, z0, WAVE_OUT[0], WAVE_OUT[1], WAVE_OUT[2], WAVE_OUT[3],
                    sphereNdotL, cosC, sinC, ct, st, LIGHT_OUT,
                  );
                  waveShade0 = LIGHT_OUT[0];
                  spec0 = LIGHT_OUT[1];
                }
              }
              waveShade = waveShade0;
              spec = spec0;
            } else {
              if (!slopeReady1) {
                slopeReady1 = true;
                if (evaluateWaveWithSlope(x0, y0, z0, ripples, hover, WAVE_OUT)) {
                  computeWaveLighting(
                    x0, y0, z0, WAVE_OUT[0], WAVE_OUT[1], WAVE_OUT[2], WAVE_OUT[3],
                    sphereNdotL, cosC, sinC, ct, st, LIGHT_OUT,
                  );
                  waveShade1 = LIGHT_OUT[0];
                  spec1 = LIGHT_OUT[1];
                }
              }
              waveShade = waveShade1;
              spec = spec1;
            }
          }

          // Continuous 3D dome tone: ~0.88 sunlit upper-right dome -> ~0.48 mid-latitudes -> ~0.18 curving limb
          const baseT = clamp(0.12 + 0.80 * dome, 0.16, 0.89);
          const ditherT = cellHasWave
            ? clamp(baseT * (0.28 + 0.72 * waveShade) + spec * 0.46, 0.14, 0.98)
            : baseT;

          // Selected country: preserves exact sculpted 3D Bayer stipple density (never a flat 1.0 solid slab)
          if (selectedCountryId > 0 && cid === selectedCountryId) {
            if (!hasOriginFlood || (x0 * co0 + y0 * co1 + z0 * co2) >= countryFloodCos) {
              const selT = clamp(ditherT * 1.06, 0.24, 0.94);
              if (selT > bayer) {
                const baseCountry = (darkSurface ? 0.62 : 0.58) + 0.56 * dome;
                const countryLight = clamp(
                  baseCountry * waveShade + spec * (darkSurface ? 0.78 : 0.45),
                  accMinL,
                  accMaxL,
                );
                const aIdx = clamp(Math.round((countryLight - accMinL) * accInvSpan), 0, BRAILLE_ACCENT_LEVELS - 1);
                brailleAccentPool.push(aIdx, sx, sy);
              }
              continue;
            }
          }

          if (ditherT > bayer) {
            const baseInk = (darkSurface ? 0.38 : 0.36) + 0.54 * baseT;
            const inkAlpha = clamp(
              baseInk * (0.44 + 0.56 * waveShade) + spec * (darkSurface ? 0.52 : 0.34),
              inkMinA,
              inkMaxA,
            );
            const iIdx = clamp(Math.round((inkAlpha - inkMinA) * inkInvSpan), 0, BRAILLE_INK_LEVELS - 1);
            brailleInkPool.push(iIdx, sx, sy);
          }
        }
      }
    }
  }

  // Flush ink circular Braille pin buckets (1 path per tone level)
  const inkColors = getCachedInkPalette(brailleInkCache, ir, ig, ib, BRAILLE_INK_LEVELS, inkMinA, inkMaxA);
  for (let k = 0; k < BRAILLE_INK_LEVELS; k++) {
    const len = brailleInkPool.lens[k];
    if (len === 0) continue;
    const xs = brailleInkPool.xs[k];
    const ys = brailleInkPool.ys[k];
    pen.fillStyle = inkColors[k];
    pen.beginPath();
    for (let i = 0; i < len; i++) {
      const x = xs[i];
      const y = ys[i];
      pen.moveTo(x + dotR, y);
      pen.arc(x, y, dotR, 0, TWO_PI);
    }
    pen.fill();
  }

  // Flush Pantone matte terracotta circular Braille pin buckets
  if (selectedCountryId > 0) {
    const accColors = getCachedTerracottaPalette(brailleAccentCache, ar, ag, ab, BRAILLE_ACCENT_LEVELS, accMinL, accMaxL);
    for (let k = 0; k < BRAILLE_ACCENT_LEVELS; k++) {
      const len = brailleAccentPool.lens[k];
      if (len === 0) continue;
      const xs = brailleAccentPool.xs[k];
      const ys = brailleAccentPool.ys[k];
      pen.fillStyle = accColors[k];
      pen.beginPath();
      for (let i = 0; i < len; i++) {
        const x = xs[i];
        const y = ys[i];
        pen.moveTo(x + dotR, y);
        pen.arc(x, y, dotR, 0, TWO_PI);
      }
      pen.fill();
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Editorial Retina Swiss Letterpress ASCII
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Editorial Swiss letterpress Retina monospace ASCII sphere renderer.
 * Draws razor-sharp native-DPR monospace glyphs (` .·:-=+*#%@`) with 2×2 sub-cell coastline
 * anti-aliasing, 4×4 Bayer tone dithering across continuous 3D spherical lighting and wave slopes,
 * pure negative-space obsidian oceans with quiet `·` / `:` backside land, and full-ramp luminous
 * Pantone `#e45a22` terracotta country highlights.
 */
export function paintRetinaAsciiSphere(p: GlobeModeRenderParams): void {
  const {
    pen, w, h, px, cx, cy, R, centre, tilt, dialReserve,
    backside, graticule, darkSurface, inkRgb, accentRgb,
    selectedCountryId, countryOrigin, countryFloodCos, ripples, hover,
  } = p;

  if (R < 2 || w <= 0 || h <= 0) return;

  const dpr = px > 0.25 ? px : 1;
  const Rcss = R / dpr;
  const grid = globeAtlasGrid();

  const ct = Math.cos(tilt * RAD);
  const st = Math.sin(tilt * RAD);
  const c0 = centre * RAD;
  const cosC = Math.cos(c0);
  const sinC = Math.sin(c0);
  const [ir, ig, ib] = inkRgb;
  const [ar, ag, ab] = accentRgb;

  if (graticule > 0) {
    drawGraticule(pen, cx, cy, R, dpr, c0, ct, st, graticule, ir, ig, ib);
  }

  // Legible Retina monospace letterpress grid (~76 cols on 390px mobile, ~135–160 cols on desktop)
  const cellW = Math.max(4, Math.round(clamp(Rcss * 0.0138, 4.6, 6.6) * dpr));
  const cellH = Math.max(6, Math.round(cellW * 1.48));
  const subDx = cellW * 0.26;
  const subDy = cellH * 0.26;

  const hasWaves = ripples.length > 0 || (hover !== null && hover.strength > 0.01);
  const maxRimR = hasWaves ? (dialReserve > 0 ? 1.0169 : 1.075) : 1;
  const maxRimR2 = maxRimR * maxRimR;
  const boundR = R * maxRimR;
  const invR = 1 / R;
  const backScale = backside > 0 ? backside * (darkSurface ? 1.65 : 1.18) : 0;
  const hasOriginFlood = countryOrigin !== null && countryFloodCos > -1;
  const co0 = countryOrigin ? countryOrigin[0] : 0;
  const co1 = countryOrigin ? countryOrigin[1] : 0;
  const co2 = countryOrigin ? countryOrigin[2] : 0;

  asciiInkPool.clear();
  asciiAccentPool.clear();

  const visMinY = Math.max(-cellH, cy - boundR - subDy);
  const visMaxY = Math.min(h + cellH, cy + boundR + subDy);
  const minRow = Math.floor((visMinY - cy) / cellH);
  const maxRow = Math.ceil((visMaxY - cy) / cellH);

  const visMinX = Math.max(-cellW, cx - boundR - subDx);
  const visMaxX = Math.min(w + cellW, cx + boundR + subDx);

  const inkMinA = 0.18;
  const inkMaxA = 1.0;
  const inkInvSpan = (ASCII_INK_LEVELS - 1) / (inkMaxA - inkMinA);
  // Keep ASCII terracotta vivid from deep rust (#7a280a) through #e45a22 to bright sunlit peach (#ff9c66+)
  const accMinL = 0.46;
  const accMaxL = 1.72;
  const accInvSpan = (ASCII_ACCENT_LEVELS - 1) / (accMaxL - accMinL);

  const subU = subDx * invR;
  const subV = subDy * invR;

  for (let row = minRow; row <= maxRow; row++) {
    const sy = cy + row * cellH;
    if (sy < -cellH * 0.5 || sy > h + cellH * 0.5) continue;

    const dyMin = Math.max(0, Math.abs(cy - sy) - subDy);
    const vMin = dyMin * invR;
    if (vMin > maxRimR) continue;
    const spanX = Math.sqrt(Math.max(0, maxRimR2 - vMin * vMin)) * R + subDx;
    const rowMinX = Math.max(visMinX, cx - spanX);
    const rowMaxX = Math.min(visMaxX, cx + spanX);
    const minCol = Math.floor((rowMinX - cx) / cellW);
    const maxCol = Math.ceil((rowMaxX - cx) / cellW);
    const bayerRowOff = (row & 3) << 2;
    const vC = (cy - sy) * invR;
    const vC2 = vC * vC;
    const pyDraw = Math.round(sy);

    for (let col = minCol; col <= maxCol; col++) {
      const sx = cx + col * cellW;
      if (sx < -cellW * 0.5 || sx > w + cellW * 0.5) continue;

      const uC = (sx - cx) * invR;
      const rC2 = uC * uC + vC2;
      if (dialReserve > 0 && rC2 > maxRimR2) continue;

      // Evaluate smooth cell-center radial wave inverse-scale ONCE (saves 4× wave math per cell)
      let effInvDisp = 1;
      let cellWaveActive = false;
      if (hasWaves && rC2 <= maxRimR2 + 0.06) {
        const id = computeCellInvDisp(uC, vC, rC2, cosC, sinC, ct, st, dialReserve, ripples, hover);
        if (id > 0) effInvDisp = id;
        cellWaveActive = lastWaveTouched;
      }

      // 2×2 sub-cell coastline supersampling (4 sub-points at ±0.26 * cellW, ±0.26 * cellH)
      let landHits = 0;
      let selHits = 0;
      let frontHits = 0;
      let sumVx = 0;
      let sumVy = 0;
      let sumVz = 0;
      let sumX0 = 0;
      let sumY0 = 0;
      let sumZ0 = 0;

      for (let s = 0; s < 4; s++) {
        const su = (uC + ((s & 1) === 0 ? -subU : subU)) * effInvDisp;
        const sv = (vC + (s < 2 ? subV : -subV)) * effInvDisp;
        const sr2 = su * su + sv * sv;
        if (sr2 > 1) continue;
        frontHits++;

        const a = su * INV_PERSP_NORM;
        const b = sv * INV_PERSP_NORM;
        const t = (CAM_D - Math.sqrt(1 - sr2)) / (1 + a * a + b * b);
        const vx = a * t;
        const vy = b * t;
        const vz = CAM_D - t;
        const wy = vy * ct + vz * st;
        const wz = -vy * st + vz * ct;
        const x0 = vx * cosC + wz * sinC;
        const z0 = -vx * sinC + wz * cosC;

        const cid = lookupAtlas(grid, x0, wy, z0);
        if (cid === 0) continue;

        landHits++;
        sumVx += vx;
        sumVy += vy;
        sumVz += vz;
        sumX0 += x0;
        sumY0 += wy;
        sumZ0 += z0;

        if (selectedCountryId > 0 && cid === selectedCountryId) {
          if (!hasOriginFlood || (x0 * co0 + wy * co1 + z0 * co2) >= countryFloodCos) {
            selHits++;
          }
        }
      }

      if (frontHits === 0) continue;
      const pxDraw = Math.round(sx);

      // Pure obsidian ocean + subtle quiet backside continents in `·` / `:`
      if (landHits === 0) {
        if (backScale > 0.005 && rC2 <= 1.04) {
          let backHits = 0;
          let sumBackDepth = 0;
          for (let s = 0; s < 4; s++) {
            const bu = uC + ((s & 1) === 0 ? -subU : subU);
            const bv = vC + (s < 2 ? subV : -subV);
            const br2 = bu * bu + bv * bv;
            if (br2 > 1) continue;
            const bd = sampleBacksideLand(bu, bv, br2, grid, cosC, sinC, ct, st);
            if (bd > 0) {
              backHits++;
              sumBackDepth += bd;
            }
          }
          if (backHits > 0) {
            const avgDepth = sumBackDepth / backHits;
            const bCov = backHits * 0.25;
            const bAlpha = clamp(backScale * (0.52 + 0.48 * avgDepth) * (0.50 + 0.50 * bCov), 0.18, 0.34);
            const glyphIdx = backHits >= 3 && avgDepth > 0.64 ? 3 : 2;
            const bIdx = clamp(Math.round((bAlpha - inkMinA) * inkInvSpan), 0, ASCII_INK_LEVELS - 1);
            asciiInkPool.push(bIdx, pxDraw, pyDraw, glyphIdx);
          }
        }
        continue;
      }

      // Average physical view normal & Earth unit vector across land sub-samples
      const invHits = 1 / landHits;
      const vx = sumVx * invHits;
      const vy = sumVy * invHits;
      const vz = sumVz * invHits;

      const edgeDist = vz > HORIZON_VZ ? vz - HORIZON_VZ : 0;
      const frontDepth = edgeDist * INV_FRONT_SPAN;
      const limb = 0.14 + 0.86 * frontDepth * (1.24 - 0.24 * frontDepth);
      // Directional studio key light for sculpted 3D ASCII typography across the full ramp (· : - = + * # % @)
      const sphereNdotL = clamp(vx * 0.44 + vy * 0.54 + vz * 0.717);
      const key = 0.10 + 0.90 * sphereNdotL * (0.36 + 0.64 * sphereNdotL);
      const dome = key * limb;

      // Analytical wave-slope lighting evaluated ONCE per wave-touched land cell
      let waveShade = 1;
      let spec = 0;
      if (cellWaveActive) {
        const invXyz = 1 / Math.sqrt(sumX0 * sumX0 + sumY0 * sumY0 + sumZ0 * sumZ0);
        const ax0 = sumX0 * invXyz;
        const ay0 = sumY0 * invXyz;
        const az0 = sumZ0 * invXyz;
        if (evaluateWaveWithSlope(ax0, ay0, az0, ripples, hover, WAVE_OUT)) {
          computeWaveLighting(
            ax0, ay0, az0, WAVE_OUT[0], WAVE_OUT[1], WAVE_OUT[2], WAVE_OUT[3],
            sphereNdotL, cosC, sinC, ct, st, LIGHT_OUT,
          );
          waveShade = LIGHT_OUT[0];
          spec = LIGHT_OUT[1];
        }
      }

      // Sculpted full-ramp 3D tone across ' .·:-=+*#%@' (avoids flat uniform #% wall on front-center continents)
      const sculptedDome = Math.pow(clamp(dome, 0, 1), 1.32);
      const baseT = clamp(0.10 + 0.88 * sculptedDome, 0.10, 0.98);
      const shadedT = clamp(baseT * (0.26 + 0.74 * waveShade) + spec * 0.48, 0.10, 0.98);
      const covMul = ASCII_COV_MUL[landHits];
      const bayer = BAYER4[bayerRowOff | (col & 3)];
      const ditheredT = clamp(shadedT * covMul + (bayer - 0.5) * 0.12, 0.06, 0.995);
      const glyphIdx = clamp(Math.round(ditheredT * 9.5 + 0.5), 1, 10);

      // Selected country keeps the FULL 3D typographic character ramp in vivid luminous Pantone terracotta
      if (selHits > 0 && selHits * 2 >= landHits) {
        const covLift = 0.84 + 0.16 * (landHits * 0.25);
        const baseCountry = (darkSurface ? 0.66 : 0.60) + 0.56 * sculptedDome;
        const countryLight = clamp(
          (baseCountry * (0.42 + 0.58 * waveShade) + spec * (darkSurface ? 0.74 : 0.42)) * covLift,
          accMinL,
          accMaxL,
        );
        const aIdx = clamp(Math.round((countryLight - accMinL) * accInvSpan), 0, ASCII_ACCENT_LEVELS - 1);
        asciiAccentPool.push(aIdx, pxDraw, pyDraw, glyphIdx);
        continue;
      }

      const covAlpha = 0.66 + 0.34 * (landHits * 0.25);
      const baseInk = (darkSurface ? 0.32 : 0.34) + 0.64 * baseT;
      const inkAlpha = clamp(
        baseInk * (0.44 + 0.56 * waveShade) * covAlpha + spec * (darkSurface ? 0.46 : 0.30),
        inkMinA,
        inkMaxA,
      );
      const iIdx = clamp(Math.round((inkAlpha - inkMinA) * inkInvSpan), 0, ASCII_INK_LEVELS - 1);
      asciiInkPool.push(iIdx, pxDraw, pyDraw, glyphIdx);
    }
  }

  // Native 2× Retina bucketed letterpress typography flush
  pen.save();
  pen.font = `600 ${Math.round(cellH * 0.88)}px "Geist Mono", "SF Mono", Menlo, ui-monospace, monospace`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';

  const inkColors = getCachedInkPalette(asciiInkCache, ir, ig, ib, ASCII_INK_LEVELS, inkMinA, inkMaxA);
  for (let k = 0; k < ASCII_INK_LEVELS; k++) {
    const len = asciiInkPool.lens[k];
    if (len === 0) continue;
    const xs = asciiInkPool.xs[k];
    const ys = asciiInkPool.ys[k];
    const gs = asciiInkPool.gs[k];
    pen.fillStyle = inkColors[k];
    for (let i = 0; i < len; i++) {
      pen.fillText(ASCII_CHARS[gs[i]], xs[i], ys[i]);
    }
  }

  if (selectedCountryId > 0) {
    const accColors = getCachedTerracottaPalette(asciiAccentCache, ar, ag, ab, ASCII_ACCENT_LEVELS, accMinL, accMaxL);
    for (let k = 0; k < ASCII_ACCENT_LEVELS; k++) {
      const len = asciiAccentPool.lens[k];
      if (len === 0) continue;
      const xs = asciiAccentPool.xs[k];
      const ys = asciiAccentPool.ys[k];
      const gs = asciiAccentPool.gs[k];
      pen.fillStyle = accColors[k];
      for (let i = 0; i < len; i++) {
        pen.fillText(ASCII_CHARS[gs[i]], xs[i], ys[i]);
      }
    }
  }

  pen.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. 45°-Angled Swiss Print Halftone
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 45°-angled Swiss print halftone sphere renderer.
 * Uses an exact 45°-rotated square halftone dot lattice with area-accurate circular dot radii
 * (`r = clamp(0.48 * sqrt(tone), 0.16, 0.48) * pitch`), 2×2 rotated-cell coastline supersampling,
 * exact 3D physical impact waves with analytical wave-slope shading, pure obsidian oceans with
 * faint micro-dot backside continents, and Pantone `#e45a22` terracotta country highlights.
 */
export function paintRetinaHalftoneSphere(p: GlobeModeRenderParams): void {
  const {
    pen, w, h, px, cx, cy, R, centre, tilt, dialReserve,
    backside, graticule, darkSurface, inkRgb, accentRgb,
    selectedCountryId, countryOrigin, countryFloodCos, ripples, hover,
  } = p;

  if (R < 2 || w <= 0 || h <= 0) return;

  const dpr = px > 0.25 ? px : 1;
  const Rcss = R / dpr;
  const grid = globeAtlasGrid();

  const ct = Math.cos(tilt * RAD);
  const st = Math.sin(tilt * RAD);
  const c0 = centre * RAD;
  const cosC = Math.cos(c0);
  const sinC = Math.sin(c0);
  const [ir, ig, ib] = inkRgb;
  const [ar, ag, ab] = accentRgb;

  if (graticule > 0) {
    drawGraticule(pen, cx, cy, R, dpr, c0, ct, st, graticule, ir, ig, ib);
  }

  // Exact 45°-rotated square lattice:
  // Neighbor vectors (±step45, step45) have Euclidean length `pitch` at ±45°
  const pitch = clamp(Rcss * 0.011, 3.2, 5.6) * dpr;
  const step45 = pitch * SQRT1_2;
  const colStride = step45 * 2;
  const subOff = step45 * 0.5; // Exact 4 quadrant centers of the 45°-rotated square cell
  const maxDotR = pitch * 0.48;
  const minDotR = pitch * 0.16;

  const hasWaves = ripples.length > 0 || (hover !== null && hover.strength > 0.01);
  const maxRimR = hasWaves ? (dialReserve > 0 ? 1.0169 : 1.075) : 1;
  const maxRimR2 = maxRimR * maxRimR;
  const boundR = R * maxRimR;
  const invR = 1 / R;
  const backScale = backside > 0 ? backside * (darkSurface ? 1.32 : 0.86) : 0;
  const hasOriginFlood = countryOrigin !== null && countryFloodCos > -1;
  const co0 = countryOrigin ? countryOrigin[0] : 0;
  const co1 = countryOrigin ? countryOrigin[1] : 0;
  const co2 = countryOrigin ? countryOrigin[2] : 0;

  halftoneInkPool.clear();
  halftoneAccentPool.clear();

  const visMinY = Math.max(-maxDotR, cy - boundR - subOff);
  const visMaxY = Math.min(h + maxDotR, cy + boundR + subOff);
  const minRow = Math.floor((visMinY - cy) / step45);
  const maxRow = Math.ceil((visMaxY - cy) / step45);

  const visMinX = Math.max(-maxDotR, cx - boundR - subOff);
  const visMaxX = Math.min(w + maxDotR, cx + boundR + subOff);

  const inkMinA = 0.09;
  const inkMaxA = 1.0;
  const inkInvSpan = (HALFTONE_INK_LEVELS - 1) / (inkMaxA - inkMinA);
  const accMinL = 0.24;
  const accMaxL = 1.78;
  const accInvSpan = (HALFTONE_ACCENT_LEVELS - 1) / (accMaxL - accMinL);

  // Normalized offset for the 4 quadrant centers of each 45°-angled halftone cell
  const subNorm = subOff * invR;

  for (let row = minRow; row <= maxRow; row++) {
    const sy = cy + row * step45;
    if (sy < -maxDotR || sy > h + maxDotR) continue;

    const dyMin = Math.max(0, Math.abs(cy - sy) - subOff);
    const vMin = dyMin * invR;
    if (vMin > maxRimR) continue;

    const spanX = Math.sqrt(Math.max(0, maxRimR2 - vMin * vMin)) * R + subOff;
    const rowMinX = Math.max(visMinX, cx - spanX);
    const rowMaxX = Math.min(visMaxX, cx + spanX);
    const rowShift = (row & 1) !== 0 ? step45 : 0;
    const minK = Math.floor((rowMinX - cx - rowShift) / colStride);
    const maxK = Math.ceil((rowMaxX - cx - rowShift) / colStride);
    const vC = (cy - sy) * invR;
    const vC2 = vC * vC;

    for (let k = minK; k <= maxK; k++) {
      const sx = cx + k * colStride + rowShift;
      if (sx < -maxDotR || sx > w + maxDotR) continue;

      const uC = (sx - cx) * invR;
      const rC2 = uC * uC + vC2;
      if (dialReserve > 0 && rC2 > maxRimR2) continue;

      // Evaluate smooth cell-center radial wave inverse-scale ONCE (saves 4× wave math per dot)
      let effInvDisp = 1;
      let cellWaveActive = false;
      if (hasWaves && rC2 <= maxRimR2 + 0.06) {
        const id = computeCellInvDisp(uC, vC, rC2, cosC, sinC, ct, st, dialReserve, ripples, hover);
        if (id > 0) effInvDisp = id;
        cellWaveActive = lastWaveTouched;
      }

      // 2×2 rotated-cell coastline supersampling at exact 45° quadrant centers (±subNorm, 0) and (0, ±subNorm)
      let landHits = 0;
      let selHits = 0;
      let frontHits = 0;
      let sumVx = 0;
      let sumVy = 0;
      let sumVz = 0;
      let sumX0 = 0;
      let sumY0 = 0;
      let sumZ0 = 0;

      for (let s = 0; s < 4; s++) {
        const su = (s === 0 ? uC - subNorm : s === 1 ? uC + subNorm : uC) * effInvDisp;
        const sv = (s === 2 ? vC + subNorm : s === 3 ? vC - subNorm : vC) * effInvDisp;
        const sr2 = su * su + sv * sv;
        if (sr2 > 1) continue;
        frontHits++;

        const a = su * INV_PERSP_NORM;
        const b = sv * INV_PERSP_NORM;
        const t = (CAM_D - Math.sqrt(1 - sr2)) / (1 + a * a + b * b);
        const vx = a * t;
        const vy = b * t;
        const vz = CAM_D - t;
        const wy = vy * ct + vz * st;
        const wz = -vy * st + vz * ct;
        const x0 = vx * cosC + wz * sinC;
        const z0 = -vx * sinC + wz * cosC;

        const cid = lookupAtlas(grid, x0, wy, z0);
        if (cid === 0) continue;

        landHits++;
        sumVx += vx;
        sumVy += vy;
        sumVz += vz;
        sumX0 += x0;
        sumY0 += wy;
        sumZ0 += z0;

        if (selectedCountryId > 0 && cid === selectedCountryId) {
          if (!hasOriginFlood || (x0 * co0 + wy * co1 + z0 * co2) >= countryFloodCos) {
            selHits++;
          }
        }
      }

      if (frontHits === 0) continue;

      // Pure obsidian ocean + delicate faint micro-dot backside continents
      if (landHits === 0) {
        if (backScale > 0.004 && rC2 <= 1) {
          const bdC = sampleBacksideLand(uC, vC, rC2, grid, cosC, sinC, ct, st);
          if (bdC > 0) {
            const bRadius = pitch * (0.11 + 0.045 * bdC);
            const bAlpha = clamp(backScale * (0.42 + 0.58 * bdC), inkMinA, 0.26);
            const bIdx = clamp(Math.round((bAlpha - inkMinA) * inkInvSpan), 0, HALFTONE_INK_LEVELS - 1);
            halftoneInkPool.push(bIdx, sx, sy, bRadius);
          }
        }
        continue;
      }

      const invHits = 1 / landHits;
      const vx = sumVx * invHits;
      const vy = sumVy * invHits;
      const vz = sumVz * invHits;

      const edgeDist = vz > HORIZON_VZ ? vz - HORIZON_VZ : 0;
      const frontDepth = edgeDist * INV_FRONT_SPAN;
      const limb = 0.16 + 0.84 * frontDepth * (1.28 - 0.28 * frontDepth);
      const sphereNdotL = clamp(vx * LX + vy * LY + vz * LZ);
      const key = 0.12 + 0.88 * sphereNdotL * (0.45 + 0.55 * sphereNdotL);
      const dome = key * limb;

      // Analytical wave-slope lighting evaluated ONCE per wave-touched land halftone dot
      let waveShade = 1;
      let spec = 0;
      if (cellWaveActive) {
        const invXyz = 1 / Math.sqrt(sumX0 * sumX0 + sumY0 * sumY0 + sumZ0 * sumZ0);
        const ax0 = sumX0 * invXyz;
        const ay0 = sumY0 * invXyz;
        const az0 = sumZ0 * invXyz;
        if (evaluateWaveWithSlope(ax0, ay0, az0, ripples, hover, WAVE_OUT)) {
          computeWaveLighting(
            ax0, ay0, az0, WAVE_OUT[0], WAVE_OUT[1], WAVE_OUT[2], WAVE_OUT[3],
            sphereNdotL, cosC, sinC, ct, st, LIGHT_OUT,
          );
          waveShade = LIGHT_OUT[0];
          spec = LIGHT_OUT[1];
        }
      }

      // Area-accurate halftone tone -> circular dot radius strictly proportional to sqrt(tone)
      const baseTone = clamp(0.14 + 0.78 * dome, 0.14, 0.90);
      const shadedTone = clamp(baseTone * (0.28 + 0.72 * waveShade) + spec * 0.46, 0.11, 1.0);
      const cov = landHits * 0.25;
      const covTone = shadedTone * (0.14 + 0.86 * cov);

      // Selected country: seamless Swiss halftone dot sizing in Pantone matte terracotta
      if (selHits > 0 && selHits * 2 >= landHits) {
        const selTone = clamp(covTone * 1.06, 0.11, 1.0);
        const r = clamp(0.48 * Math.sqrt(selTone) * pitch, minDotR, maxDotR);
        const baseCountry = (darkSurface ? 0.64 : 0.60) + 0.54 * dome;
        const countryLight = clamp(
          baseCountry * waveShade + spec * (darkSurface ? 0.78 : 0.45),
          accMinL,
          accMaxL,
        );
        const aIdx = clamp(Math.round((countryLight - accMinL) * accInvSpan), 0, HALFTONE_ACCENT_LEVELS - 1);
        halftoneAccentPool.push(aIdx, sx, sy, r);
        continue;
      }

      const r = clamp(0.48 * Math.sqrt(covTone) * pitch, minDotR, maxDotR);
      // Primary tonal hierarchy comes from dot radius; crisp ink sheen adds depth & wave sparkle
      const baseInk = (darkSurface ? 0.52 : 0.50) + 0.42 * baseTone;
      const inkAlpha = clamp(
        baseInk * (0.48 + 0.52 * waveShade) + spec * (darkSurface ? 0.46 : 0.30),
        0.28,
        inkMaxA,
      );
      const iIdx = clamp(Math.round((inkAlpha - inkMinA) * inkInvSpan), 0, HALFTONE_INK_LEVELS - 1);
      halftoneInkPool.push(iIdx, sx, sy, r);
    }
  }

  // Flush ink circular halftone dot buckets
  const inkColors = getCachedInkPalette(halftoneInkCache, ir, ig, ib, HALFTONE_INK_LEVELS, inkMinA, inkMaxA);
  for (let k = 0; k < HALFTONE_INK_LEVELS; k++) {
    const len = halftoneInkPool.lens[k];
    if (len === 0) continue;
    const xs = halftoneInkPool.xs[k];
    const ys = halftoneInkPool.ys[k];
    const rs = halftoneInkPool.rs[k];
    pen.fillStyle = inkColors[k];
    pen.beginPath();
    for (let i = 0; i < len; i++) {
      const x = xs[i];
      const y = ys[i];
      const r = rs[i];
      pen.moveTo(x + r, y);
      pen.arc(x, y, r, 0, TWO_PI);
    }
    pen.fill();
  }

  // Flush Pantone matte terracotta circular halftone dot buckets
  if (selectedCountryId > 0) {
    const accColors = getCachedTerracottaPalette(halftoneAccentCache, ar, ag, ab, HALFTONE_ACCENT_LEVELS, accMinL, accMaxL);
    for (let k = 0; k < HALFTONE_ACCENT_LEVELS; k++) {
      const len = halftoneAccentPool.lens[k];
      if (len === 0) continue;
      const xs = halftoneAccentPool.xs[k];
      const ys = halftoneAccentPool.ys[k];
      const rs = halftoneAccentPool.rs[k];
      pen.fillStyle = accColors[k];
      pen.beginPath();
      for (let i = 0; i < len; i++) {
        const x = xs[i];
        const y = ys[i];
        const r = rs[i];
        pen.moveTo(x + r, y);
        pen.arc(x, y, r, 0, TWO_PI);
      }
      pen.fill();
    }
  }
}
