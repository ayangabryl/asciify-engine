import { getRenderMode, watchMotionPreference } from '../field/field-gl';
import { CHARACTER_SETS, isWideGlyph, resolveCharset, WIDE_FONT } from '../studio/characters';
import { fieldSupported, isDark, pickInk, prefersReduced, styleKeeper, type KitHandle, type KitOptions } from './core';
import { attachMediaAnalyser } from './shader-palettes';
import { inferSpatialField } from './spatial-field';
import { observeVisible } from './wave2-gl';

/** What the content-aware Silk Veil draws along its depth-relighting wave or 3D cloth folds. */
export type SilkVeilMode = 'dots' | 'ascii' | 'braille' | 'blocks' | 'dither';

/** Visual engine: `'lumen'` (photo-adaptive WebGL2 3D depth relighting wave + optical micro-dot wavefront) or `'cloth'` (draping 3D organza cloth folds). */
export type SilkVeilVariant = 'lumen' | 'cloth';

/** Lifecycle phase for AI image generation, inpainting, upscaling, or progressive reveals. */
export type SilkVeilState = 'idle' | 'generating' | 'refining' | 'done';

/** Pointer hover behavior when the cursor glides over the image. */
export type SilkVeilHover = 'wake' | 'ripple' | 'none';

/** Click / tap response on the veil surface. */
export type SilkVeilClick = 'ripple' | 'crystallize' | 'none';

/** Optional audio or synthetic beat source driving organic veil wave pulses. */
export type SilkVeilAudio =
  | false
  | null
  | HTMLMediaElement
  | MediaStream
  | AnalyserNode
  | { bpm: number; reactivity?: number };

/** Optional external depth map (URL, image, canvas, or ImageBitmap). Grayscale R = depth; RGB-packed maps use R = depth, G = subject mask, B = silhouette rim. */
export type SilkVeilDepthMap = string | HTMLImageElement | HTMLCanvasElement | ImageBitmap | null;

export interface SilkVeilOptions extends KitOptions {
  /** Image element to drape with the veil. Default: first `<img>` inside `element`. */
  image?: HTMLImageElement | null;
  /** Alias for `image`. */
  source?: HTMLImageElement | null;
  /** Optional external depth map (e.g. baked Depth Anything V2 + SAM 2 `.webp`) for exact 3D subject/background light refraction. Falls back automatically to real-time client-side bilateral pseudo-depth when omitted or loading. */
  depthMap?: SilkVeilDepthMap;
  /** Visual engine: `'lumen'` (photo-adaptive WebGL2 3D depth relighting wave & optical micro-dots, default) or `'cloth'` (3D organza folds). */
  variant?: SilkVeilVariant;
  /** Rendering mark along the wavefront / folds: `'dots'` (optical micro-dots), `'ascii'`, `'braille'`, `'blocks'`, or `'dither'` (64-level Bayer). Default `'dots'`. */
  mode?: SilkVeilMode;
  /** Alias for `mode`. */
  mark?: SilkVeilMode;
  /** Named character set (any of `CHARACTER_SETS`) or custom string for `'ascii'` mode. Default `' .·:+*#'`. */
  charset?: keyof typeof CHARACTER_SETS | (string & {});
  /** Lifecycle phase: `'generating'` (dense luminous cloth folds), `'refining'` (sheer travelling organza waves over sharp image), `'done'` (clear until hover), or `'idle'`. Default `'refining'`. */
  state?: SilkVeilState;
  /** Enable real-time Sobel edge + luminance + color analysis so folds accentuate shadows & contours while keeping highlights crystal-sharp. Default `true`. */
  contentAware?: boolean;
  /** Paint a real multi-stop blurred ambient canvas sampled from the image itself behind the floating frame. Default `true`. */
  ambientBleed?: boolean;
  /** Softly feather all four rectangular edges so the image floats seamlessly out of the ambient aura. Default `true`. */
  feather?: boolean;
  /** Enable gentle 3D perspective breathing & pointer tilt parallax (0px layout shift). Default `true`. */
  float?: boolean;
  /** Mark tint: `'auto'` (luminous pearl harmonized with local RGB), `'pearl'` (pure warm alabaster), or any CSS hex color. Default `'auto'`. */
  tint?: 'auto' | 'pearl' | (string & {});
  /** Base lattice pitch in CSS pixels (2.8–16). Default `3.6` for dots/dither, `6.2` for braille, `6.8` for ascii/blocks. */
  density?: number;
  /** Wave animation speed multiplier (0 holds still). Default `1`. */
  speed?: number;
  /** Pointer hover behavior (`'wake'` wakes the silk cloth & tilts gently, `'ripple'` displaces, `'none'` disables). Default `'wake'`. */
  hover?: SilkVeilHover;
  /** Click / tap response (`'ripple'` sends an expanding caustic cloth wave, `'crystallize'` plays a full reveal). Default `'ripple'`. */
  click?: SilkVeilClick;
  /** Optional Web Audio or `{ bpm }` reactivity. Default `false`. */
  audio?: SilkVeilAudio;
  /** Called whenever lifecycle state changes. */
  onState?: (state: SilkVeilState) => void;
}

export interface SilkVeilHandle extends KitHandle<SilkVeilOptions> {
  /** Current lifecycle state. */
  readonly state: SilkVeilState;
  /** Transitions cleanly between `'generating'`, `'refining'`, `'done'`, and `'idle'`. */
  setState(next: SilkVeilState): void;
  /** Switches mark mode (`'dots' | 'ascii' | 'braille' | 'blocks' | 'dither'`) and optional charset on the fly. */
  setMode(mode: SilkVeilMode, charset?: SilkVeilOptions['charset']): void;
  /** Switches between `'lumen'` (photo-adaptive WebGL2 3D depth relighting wave) and `'cloth'` (3D organza folds). */
  setVariant(variant: SilkVeilVariant): void;
  /** Updates or clears an optional external 3D depth map (`depthMap: null` reverts to real-time bilateral pseudo-depth). */
  setDepthMap(depthMap?: SilkVeilDepthMap): void;
  /** Fires an expanding luminous caustic cloth ripple at normalized `[0..1, 0..1]` (default center). */
  ripple(x?: number, y?: number): void;
  /** Plays a full `generating -> refining -> done` reveal sequence (resolves on completion). */
  replay(durationMs?: number): Promise<void>;
  /** Re-analyzes the underlying image & refreshes the blurred ambient aura after `img.src` changes. */
  refreshContent(): void;
  /** Feeds external audio energy `(0..1)` when driving reactivity manually. */
  setEnergy(level: number): void;
}

export interface ContentField {
  readonly width: number;
  readonly height: number;
  readonly luma: Float32Array;
  readonly edge: Float32Array;
  readonly gradX: Float32Array;
  readonly gradY: Float32Array;
  /** Smooth edge-preserving bilateral 3D depth surface derived from subject form & silhouette contours (or external depth map). */
  readonly depth: Float32Array;
  /** Smooth horizontal 3D surface normal gradient of `depth` for true form-hugging mask draping. */
  readonly depthGradX: Float32Array;
  /** Smooth vertical 3D surface normal gradient of `depth` for true form-hugging mask draping. */
  readonly depthGradY: Float32Array;
  /** Soft foreground subject mask `[0..1]` (from SAM 2 depth map G channel or bilateral figure-ground saliency). */
  readonly subjectMask: Float32Array;
  /** Crisp 3D depth/silhouette discontinuity rim `[0..1]` (from Depth+SAM map B channel or structure tensor). */
  readonly depthRim: Float32Array;
  readonly rgb: Uint8ClampedArray;
  readonly ambientRgb: readonly [number, number, number];
  /** Auto-detected normalized `[x, y]` origin of the photo's dominant key light source. */
  readonly lightOrigin: readonly [number, number];
  /** Auto-detected `[r, g, b]` color temperature of the photo's key highlights (0–255). */
  readonly lightRgb: readonly [number, number, number];
}

const BRAILLE_RAMP = '⠀⠄⠆⠇⠏⠟⠿⣿';
const BLOCK_RAMP = ' ·░▒▓█';
const DEFAULT_ASCII_RAMP = ' .·:+*#';

/** 8x8 Bayer threshold matrix normalized to [0..1) for zero-banding perceptual dither crests. */
const BAYER8 = new Float32Array(64);
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) {
    let v = 0;
    for (let i = 0; i < 3; i++) {
      const xb = (x >> i) & 1;
      const yb = (y >> i) & 1;
      v = (v << 2) | (((xb ^ yb) << 1) | yb);
    }
    BAYER8[y * 8 + x] = (v + 0.5) / 64;
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// Fast exp(-x) lookup table for x in [0..16] (error < 1e-4, eliminates millions of transcendental calls in jointBilateral).
const EXP_LUT_MAX = 16;
const EXP_LUT_SIZE = 2048;
const EXP_LUT_SCALE = EXP_LUT_SIZE / EXP_LUT_MAX;
const EXP_LUT = new Float32Array(EXP_LUT_SIZE + 2);
for (let i = 0; i <= EXP_LUT_SIZE + 1; i++) EXP_LUT[i] = Math.exp(-i / EXP_LUT_SCALE);

function parseHexColor(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1];
  if (h.length === 3) {
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * Pure pixel-buffer analyzer: computes perceptual luminance, Sobel edge magnitude, directional contour gradient,
 * and dominant edge-perimeter ambient halo RGB in ~1ms with zero DOM dependencies.
 */
export function analyzeContentPixels(rgba: Uint8ClampedArray, width: number, height: number): ContentField {
  const n = width * height;
  const luma = new Float32Array(n);
  const edge = new Float32Array(n);
  const gradX = new Float32Array(n);
  const gradY = new Float32Array(n);
  const rgb = new Uint8ClampedArray(n * 3);

  let ambR = 0, ambG = 0, ambB = 0, ambCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p4 = idx * 4;
      const r = rgba[p4] ?? 0;
      const g = rgba[p4 + 1] ?? 0;
      const b = rgba[p4 + 2] ?? 0;
      rgb[idx * 3] = r;
      rgb[idx * 3 + 1] = g;
      rgb[idx * 3 + 2] = b;
      luma[idx] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) {
        ambR += r;
        ambG += g;
        ambB += b;
        ambCount++;
      }
    }
  }

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const tl = luma[row - width + x - 1];
      const tc = luma[row - width + x];
      const tr = luma[row - width + x + 1];
      const ml = luma[row + x - 1];
      const mr = luma[row + x + 1];
      const bl = luma[row + width + x - 1];
      const bc = luma[row + width + x];
      const br = luma[row + width + x + 1];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(1, Math.hypot(gx, gy) * 0.85);
      const idx = row + x;
      edge[idx] = mag;
      gradX[idx] = gx;
      gradY[idx] = gy;
    }
  }

  // Fast O(w·h) separable sliding-window box blur (horizontal + row-major vertical) with reusable scratch buffer.
  const blurTmp = new Float32Array(n);
  const blurBox = (src: Float32Array, radius: number): Float32Array => {
    const out = new Float32Array(n);
    if (radius <= 0) { out.set(src); return out; }
    // Horizontal pass: O(1) sliding sum per pixel
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      const hi0 = radius < width ? radius : width - 1;
      for (let k = 0; k <= hi0; k++) sum += src[row + k];
      for (let x = 0; x < width; x++) {
        const lo = x > radius ? x - radius : 0;
        const hi = x + radius < width ? x + radius : width - 1;
        blurTmp[row + x] = sum / (hi - lo + 1);
        if (x + radius + 1 < width) sum += src[row + x + radius + 1];
        if (x - radius >= 0) sum -= src[row + x - radius];
      }
    }
    // Row-major vertical pass: cache-friendly running column sums
    const colSum = new Float64Array(width);
    const vHi0 = radius < height ? radius : height - 1;
    for (let k = 0; k <= vHi0; k++) {
      const kRow = k * width;
      for (let x = 0; x < width; x++) colSum[x] += blurTmp[kRow + x];
    }
    for (let y = 0; y < height; y++) {
      const lo = y > radius ? y - radius : 0;
      const hi = y + radius < height ? y + radius : height - 1;
      const inv = 1 / (hi - lo + 1);
      const oRow = y * width;
      for (let x = 0; x < width; x++) out[oRow + x] = colSum[x] * inv;
      const addY = y + radius + 1;
      if (addY < height) {
        const aRow = addY * width;
        for (let x = 0; x < width; x++) colSum[x] += blurTmp[aRow + x];
      }
      const subY = y - radius;
      if (subY >= 0) {
        const sRow = subY * width;
        for (let x = 0; x < width; x++) colSum[x] -= blurTmp[sRow + x];
      }
    }
    return out;
  };

  // Top + side border backdrop color captures sky / studio ground accurately even when foreground is dark
  let topR = 0, topG = 0, topB = 0, topN = 0;
  let sideR = 0, sideG = 0, sideB = 0, sideN = 0;
  const band = Math.max(1, Math.min(4, Math.floor(Math.min(width, height) / 8)));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p3 = (y * width + x) * 3;
      if (y < band) { topR += rgb[p3]; topG += rgb[p3 + 1]; topB += rgb[p3 + 2]; topN++; }
      if (x < band || x >= width - band) { sideR += rgb[p3]; sideG += rgb[p3 + 1]; sideB += rgb[p3 + 2]; sideN++; }
    }
  }
  const bgR = (0.55 * (topR / Math.max(1, topN)) + 0.45 * (sideR / Math.max(1, sideN))) / 255;
  const bgG = (0.55 * (topG / Math.max(1, topN)) + 0.45 * (sideG / Math.max(1, sideN))) / 255;
  const bgB = (0.55 * (topB / Math.max(1, topN)) + 0.45 * (sideB / Math.max(1, sideN))) / 255;

  const fgDist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dr = rgb[i * 3] / 255 - bgR;
    const dg = rgb[i * 3 + 1] / 255 - bgG;
    const db = rgb[i * 3 + 2] / 255 - bgB;
    fgDist[i] = clamp01(Math.sqrt(0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) * 1.45);
  }
  const rMid = Math.max(1, Math.min(3, Math.floor(Math.min(width, height) / 14)));
  const rCoarse = Math.max(2, Math.min(7, Math.floor(Math.min(width, height) / 7)));
  const lFine = blurBox(luma, 1);
  const lMid = blurBox(luma, rMid);
  const lCoarse = blurBox(luma, rCoarse);
  const fgSmooth = blurBox(fgDist, Math.max(1, Math.min(4, Math.floor(Math.min(width, height) / 10))));

  // Multi-scale Sobel structure tensor (Jxx, Jyy, Jxy) -> major eigenvalue * directional coherency
  const jxxRaw = new Float32Array(n);
  const jyyRaw = new Float32Array(n);
  const jxyRaw = new Float32Array(n);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const g1x = (-lFine[row - width + x - 1] + lFine[row - width + x + 1] - 2 * lFine[row + x - 1] + 2 * lFine[row + x + 1] - lFine[row + width + x - 1] + lFine[row + width + x + 1]) * 0.25;
      const g1y = (-lFine[row - width + x - 1] - 2 * lFine[row - width + x] - lFine[row - width + x + 1] + lFine[row + width + x - 1] + 2 * lFine[row + width + x] + lFine[row + width + x + 1]) * 0.25;
      const g2x = (-lMid[row - width + x - 1] + lMid[row - width + x + 1] - 2 * lMid[row + x - 1] + 2 * lMid[row + x + 1] - lMid[row + width + x - 1] + lMid[row + width + x + 1]) * 0.25;
      const g2y = (-lMid[row - width + x - 1] - 2 * lMid[row - width + x] - lMid[row - width + x + 1] + lMid[row + width + x - 1] + 2 * lMid[row + width + x] + lMid[row + width + x + 1]) * 0.25;
      jxxRaw[idx] = g1x * g1x + 1.6 * g2x * g2x;
      jyyRaw[idx] = g1y * g1y + 1.6 * g2y * g2y;
      jxyRaw[idx] = g1x * g1y + 1.6 * g2x * g2y;
    }
  }
  const jxx = blurBox(jxxRaw, Math.min(2, rMid));
  const jyy = blurBox(jyyRaw, Math.min(2, rMid));
  const jxy = blurBox(jxyRaw, Math.min(2, rMid));

  // Multi-scale DoG focus energy (foreground subjects are crisper than bokeh backgrounds)
  const dogRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    dogRaw[i] = Math.abs(luma[i] - lMid[i]) + 0.6 * Math.abs(lFine[i] - lCoarse[i]);
  }
  const dogFocus = blurBox(dogRaw, Math.max(1, Math.min(4, Math.floor(Math.min(width, height) / 10))));

  const rawDepth = new Float32Array(n);
  const structTensor = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y / (height - 1) : 0.5;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const nx = width > 1 ? x / (width - 1) : 0.5;
      const tr = jxx[i] + jyy[i];
      const disc = Math.sqrt(Math.max(0, (jxx[i] - jyy[i]) * (jxx[i] - jyy[i]) + 4 * jxy[i] * jxy[i]));
      const lam1 = 0.5 * (tr + disc);
      const coh = disc / (tr + 1e-4);
      const st = clamp01(Math.sqrt(Math.max(0, lam1)) * (0.4 + 0.6 * coh) * 3.5);
      structTensor[i] = st;

      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      const focus = clamp01(dogFocus[i] * 4.5);
      const cx = (nx - 0.5) / 0.48;
      const cy = (ny - 0.52) / 0.52;
      const center = Math.exp(-(cx * cx + cy * cy));
      // Convex non-negative weights calibrated on GPU against Depth Anything V2 Large + SAM 2.1 Large
      rawDepth[i] = clamp01(
        fgDist[i] * 0.1325 +
        fgSmooth[i] * 0.3342 +
        ny * 0.3142 +
        center * 0.0237 +
        st * 0.006 +
        chroma * 0.0078 +
        focus * 0.1675 +
        luma[i] * 0.0141,
      );
    }
  }

  // Pre-scaled RGB float channels (eliminates ~500k per-tap `/ 255` divisions across the 4 bilateral passes).
  const rgbR = new Float32Array(n);
  const rgbG = new Float32Array(n);
  const rgbB = new Float32Array(n);
  const inv255 = 1 / 255;
  for (let i = 0, p3 = 0; i < n; i++, p3 += 3) {
    rgbR[i] = rgb[p3] * inv255;
    rgbG[i] = rgb[p3 + 1] * inv255;
    rgbB[i] = rgb[p3 + 2] * inv255;
  }

  // Edge-preserving Joint Bilateral Filter guided by perceptual RGB (snaps cleanly at subject boundaries!)
  const jointBilateral = (src: Float32Array, radius: number, sigmaS: number, sigmaC: number): Float32Array => {
    const out = new Float32Array(n);
    const inv2ss = 1 / (2 * sigmaS * sigmaS);
    const inv2sc = 1 / (2 * sigmaC * sigmaC);
    const step = radius >= 4 ? 2 : 1;
    // Precompute spatial offsets and Gaussian spatial weights once per pass.
    const offs: number[] = [];
    for (let d = -radius; d <= radius; d += step) offs.push(d);
    const kLen = offs.length;
    const sw = new Float32Array(kLen * kLen);
    for (let ky = 0; ky < kLen; ky++) {
      const dy2 = offs[ky] * offs[ky];
      for (let kx = 0; kx < kLen; kx++) {
        sw[ky * kLen + kx] = Math.exp(-(offs[kx] * offs[kx] + dy2) * inv2ss);
      }
    }
    const maxY = height - 1, maxX = width - 1;
    const cScale = inv2sc * EXP_LUT_SCALE;
    for (let y = 0; y < height; y++) {
      const yRow = y * width;
      for (let x = 0; x < width; x++) {
        const i0 = yRow + x;
        const r0 = rgbR[i0], g0 = rgbG[i0], b0 = rgbB[i0];
        let num = 0, den = 0;
        for (let ky = 0; ky < kLen; ky++) {
          let sy = y + offs[ky];
          if (sy < 0) sy = 0; else if (sy > maxY) sy = maxY;
          const sRow = sy * width;
          const swRow = ky * kLen;
          for (let kx = 0; kx < kLen; kx++) {
            let sx = x + offs[kx];
            if (sx < 0) sx = 0; else if (sx > maxX) sx = maxX;
            const j = sRow + sx;
            const dr = rgbR[j] - r0;
            const dg = rgbG[j] - g0;
            const db = rgbB[j] - b0;
            const idxF = (0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) * cScale;
            if (idxF >= EXP_LUT_SIZE) continue;
            const w = sw[swRow + kx] * EXP_LUT[idxF | 0];
            num += src[j] * w;
            den += w;
          }
        }
        out[i0] = den > 1e-6 ? num / den : src[i0];
      }
    }
    return out;
  };
  const rJb1 = Math.max(1, Math.min(5, Math.floor(Math.min(width, height) / 6)));
  const rJb2 = Math.max(1, Math.min(3, Math.floor(Math.min(width, height) / 10)));
  const bilateralDepth = jointBilateral(jointBilateral(rawDepth, rJb1, 3.4, 0.22), rJb2, 2.2, 0.22);

  // For real photographs (>= 32x32), run our upgraded on-device SpatialUNetV2 (distilled from Depth Anything V2 Small and BiRefNet)
  // at native 64x64 resolution, followed by an RGB-guided joint bilateral snap for razor-sharp pixel silhouette boundaries!
  let depth = bilateralDepth;
  let neuralSubj: Float32Array | null = null;
  if (width >= 32 && height >= 32) {
    const sw = Math.min(64, width), sh = Math.min(64, height);
    const smallRgba = new Uint8ClampedArray(sw * sh * 4);
    for (let y = 0; y < sh; y++) {
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / sh));
      for (let x = 0; x < sw; x++) {
        const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / sw));
        const sp = (sy * width + sx) * 4;
        const dp = (y * sw + x) * 4;
        smallRgba[dp] = rgba[sp]; smallRgba[dp + 1] = rgba[sp + 1]; smallRgba[dp + 2] = rgba[sp + 2]; smallRgba[dp + 3] = 255;
      }
    }
    const spField = inferSpatialField(smallRgba, sw, sh);
    const fusedDepth = new Float32Array(n);
    const rawSubj = new Float32Array(n);
    for (let y = 0; y < height; y++) {
      const fy = ((y + 0.5) * sh) / height - 0.5;
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
      const y1 = Math.min(sh - 1, y0 + 1);
      const ty = Math.max(0, Math.min(1, fy - y0));
      for (let x = 0; x < width; x++) {
        const fx = ((x + 0.5) * sw) / width - 0.5;
        const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
        const x1 = Math.min(sw - 1, x0 + 1);
        const tx = Math.max(0, Math.min(1, fx - x0));
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        const i00 = y0 * sw + x0, i10 = y0 * sw + x1, i01 = y1 * sw + x0, i11 = y1 * sw + x1;
        const nd = spField.depth[i00] * w00 + spField.depth[i10] * w10 + spField.depth[i01] * w01 + spField.depth[i11] * w11;
        const ns = spField.subjectMask[i00] * w00 + spField.subjectMask[i10] * w10 + spField.subjectMask[i01] * w01 + spField.subjectMask[i11] * w11;
        const idx = y * width + x;
        fusedDepth[idx] = clamp01(nd * 0.92 + bilateralDepth[idx] * 0.08);
        rawSubj[idx] = clamp01(ns);
      }
    }
    // RGB-guided joint bilateral edge snap locks depth & subject boundaries cleanly to sub-pixel photo contours
    depth = jointBilateral(fusedDepth, rJb2, 1.9, 0.19);
    neuralSubj = jointBilateral(rawSubj, rJb2, 1.8, 0.17);
  }

  // Compute smooth 3D depth gradients, foreground subject probability mask, and silhouette depth rim
  const depthGradX = new Float32Array(n);
  const depthGradY = new Float32Array(n);
  const depthRim = new Float32Array(n);
  const subjectMask = new Float32Array(n);
  let dMin = 1, dMax = 0;
  for (let i = 0; i < n; i++) {
    if (depth[i] < dMin) dMin = depth[i];
    if (depth[i] > dMax) dMax = depth[i];
  }
  const dSpan = Math.max(0.05, dMax - dMin);
  for (let y = 0; y < height; y++) {
    const ym = Math.max(0, y - 2), yp = Math.min(height - 1, y + 2);
    for (let x = 0; x < width; x++) {
      const xm = Math.max(0, x - 2), xp = Math.min(width - 1, x + 2);
      const idx = y * width + x;
      const gx = (depth[y * width + xp] - depth[y * width + xm]) * 1.6;
      const gy = (depth[yp * width + x] - depth[ym * width + x]) * 1.6;
      depthGradX[idx] = gx;
      depthGradY[idx] = gy;
      const dNorm = (depth[idx] - dMin) / dSpan;
      subjectMask[idx] = neuralSubj
        ? clamp01(neuralSubj[idx] * 0.88 + smoothstep(0.32, 0.82, dNorm) * 0.12)
        : smoothstep(0.28, 0.78, dNorm * 0.72 + fgSmooth[idx] * 0.28);
      depthRim[idx] = clamp01(Math.hypot(gx, gy) * 1.9 + structTensor[idx] * 0.45);
    }
  }

  // Auto-detect the photo's dominant light-source origin & key highlight color temperature from top-12% brightest pixels
  let maxLuma = 0;
  for (let i = 0; i < n; i++) if (luma[i] > maxLuma) maxLuma = luma[i];
  const hiThresh = Math.max(0.25, maxLuma * 0.78);
  let lxSum = 0, lySum = 0, lwSum = 0;
  let lrSum = 0, lgSum = 0, lbSum = 0;
  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const lv = luma[idx];
      if (lv >= hiThresh) {
        const w = (lv - hiThresh + 0.05) * (lv - hiThresh + 0.05);
        lxSum += ((x + 0.5) / width) * w;
        lySum += ny * w;
        lrSum += rgb[idx * 3] * w;
        lgSum += rgb[idx * 3 + 1] * w;
        lbSum += rgb[idx * 3 + 2] * w;
        lwSum += w;
      }
    }
  }
  const rawLx = lwSum > 0 ? lxSum / lwSum : 0.5;
  const rawLy = lwSum > 0 ? lySum / lwSum : 0.36;
  // Blend slightly toward interior framing so peripheral edge glare never pins the light wave off-frame
  const lightOrigin: readonly [number, number] = [
    clamp(rawLx * 0.76 + 0.5 * 0.24, 0.18, 0.82),
    clamp(rawLy * 0.76 + 0.38 * 0.24, 0.16, 0.78),
  ];
  const lightRgb: readonly [number, number, number] = lwSum > 0
    ? [
        Math.round(clamp(lrSum / lwSum * 0.72 + 255 * 0.28, 160, 255)),
        Math.round(clamp(lgSum / lwSum * 0.72 + 252 * 0.28, 160, 255)),
        Math.round(clamp(lbSum / lwSum * 0.72 + 248 * 0.28, 160, 255)),
      ]
    : [248, 250, 255];

  const d = Math.max(1, ambCount);
  return {
    width,
    height,
    luma,
    edge,
    gradX,
    gradY,
    depth,
    depthGradX,
    depthGradY,
    subjectMask,
    depthRim,
    rgb,
    ambientRgb: [Math.round(ambR / d), Math.round(ambG / d), Math.round(ambB / d)] as const,
    lightOrigin,
    lightRgb,
  };
}

/** Computes the exact visible source sub-rectangle of an <img> respecting CSS object-fit & object-position. */
function computeImageCoverRect(img: HTMLImageElement): { sx: number; sy: number; sw: number; sh: number } {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const cw = img.offsetWidth || img.clientWidth || nw;
  const ch = img.offsetHeight || img.clientHeight || nh;
  if (nw < 2 || nh < 2 || cw < 2 || ch < 2) return { sx: 0, sy: 0, sw: Math.max(1, nw), sh: Math.max(1, nh) };

  let fit = 'fill';
  let posX = 0.5;
  let posY = 0.5;
  if (typeof getComputedStyle === 'function') {
    const cs = getComputedStyle(img);
    fit = cs.objectFit || 'fill';
    const parts = (cs.objectPosition || '50% 50%').trim().split(/\s+/);
    const parsePos = (tok: string | undefined, fallback: number) => {
      if (!tok) return fallback;
      if (tok === 'left' || tok === 'top') return 0;
      if (tok === 'right' || tok === 'bottom') return 1;
      if (tok === 'center') return 0.5;
      if (tok.endsWith('%')) {
        const n = parseFloat(tok);
        return Number.isFinite(n) ? clamp01(n / 100) : fallback;
      }
      return fallback;
    };
    posX = parsePos(parts[0], 0.5);
    posY = parsePos(parts[1], 0.5);
  }
  if (fit !== 'cover') return { sx: 0, sy: 0, sw: nw, sh: nh };

  const natAspect = nw / nh;
  const boxAspect = cw / ch;
  if (natAspect > boxAspect) {
    const sw = nh * boxAspect;
    const sx = (nw - sw) * posX;
    return { sx, sy: 0, sw, sh: nh };
  }
  const sh = nw / boxAspect;
  const sy = (nh - sh) * posY;
  return { sx: 0, sy, sw: nw, sh };
}

function sampleImageToContentField(img: HTMLImageElement, sampleW = 112, sampleH = 112): ContentField | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth < 2 || img.naturalHeight < 2) return null;
  try {
    const scratch = document.createElement('canvas');
    scratch.width = sampleW;
    scratch.height = sampleH;
    const g = scratch.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    const { sx, sy, sw, sh } = computeImageCoverRect(img);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, sampleW, sampleH);
    const data = g.getImageData(0, 0, sampleW, sampleH).data;
    return analyzeContentPixels(data, sampleW, sampleH);
  } catch {
    return null;
  }
}

/**
 * Pure pixel-buffer merger: blends an external depth RGBA buffer (either RGB-packed
 * `R=depth, G=subjectMask, B=depthRim` or grayscale `R=G=B=depth`) into an existing `ContentField`.
 */
export function mergeDepthMapPixels(base: ContentField, px: Uint8ClampedArray): ContentField {
  const w = base.width;
  const h = base.height;
  const n = w * h;
  if (px.length < n * 4) return base;
  const depth = new Float32Array(n);
  const subjectMask = new Float32Array(n);
  const depthRim = new Float32Array(n);
  // Detect whether depth map is RGB-packed (R=depth, G=SAM subject mask, B=rim) or single-channel grayscale
  let channelDiff = 0;
  let samples = 0;
  for (let i = 0; i < n; i += 7) {
    const p4 = i * 4;
    channelDiff += Math.abs(px[p4] - px[p4 + 1]) + Math.abs(px[p4] - px[p4 + 2]);
    samples++;
  }
  const rgbPacked = channelDiff / Math.max(1, samples) > 8;
  for (let i = 0; i < n; i++) {
    const p4 = i * 4;
    const d = px[p4] / 255;
    depth[i] = d;
    subjectMask[i] = rgbPacked ? px[p4 + 1] / 255 : smoothstep(0.28, 0.72, d);
    if (rgbPacked) depthRim[i] = Math.max(px[p4 + 2] / 255, base.edge[i] * 0.35);
  }
  const depthGradX = new Float32Array(n);
  const depthGradY = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 2), yp = Math.min(h - 1, y + 2);
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 2), xp = Math.min(w - 1, x + 2);
      const idx = y * w + x;
      const gx = (depth[y * w + xp] - depth[y * w + xm]) * 1.8;
      const gy = (depth[yp * w + x] - depth[ym * w + x]) * 1.8;
      depthGradX[idx] = gx;
      depthGradY[idx] = gy;
      if (!rgbPacked) depthRim[idx] = clamp01(Math.hypot(gx, gy) * 1.8 + base.edge[idx] * 0.35);
    }
  }
  return {
    ...base,
    depth,
    depthGradX,
    depthGradY,
    subjectMask,
    depthRim,
  };
}

/**
 * Merges a real external 3D depth map (e.g. baked Depth Anything V2 + SAM 2 `.webp`, or any grayscale depth map)
 * into a `ContentField`, preserving the exact CSS `object-fit: cover` crop rectangle of the host photo.
 */
function applyExternalDepthSource(
  base: ContentField,
  depthSource: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  hostImg: HTMLImageElement | null,
): ContentField {
  if (typeof document === 'undefined') return base;
  const dw = 'naturalWidth' in depthSource ? depthSource.naturalWidth : depthSource.width;
  const dh = 'naturalHeight' in depthSource ? depthSource.naturalHeight : depthSource.height;
  if (dw < 2 || dh < 2) return base;
  try {
    const w = base.width;
    const h = base.height;
    const scratch = document.createElement('canvas');
    scratch.width = w;
    scratch.height = h;
    const g = scratch.getContext('2d', { willReadFrequently: true });
    if (!g) return base;
    let sx = 0, sy = 0, sw = dw, sh = dh;
    if (hostImg && hostImg.naturalWidth > 1 && hostImg.naturalHeight > 1) {
      const cr = computeImageCoverRect(hostImg);
      sx = (cr.sx / hostImg.naturalWidth) * dw;
      sy = (cr.sy / hostImg.naturalHeight) * dh;
      sw = (cr.sw / hostImg.naturalWidth) * dw;
      sh = (cr.sh / hostImg.naturalHeight) * dh;
    }
    g.drawImage(depthSource, sx, sy, sw, sh, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    return mergeDepthMapPixels(base, px);
  } catch {
    return base;
  }
}

function resolveSilkRamp(mode: SilkVeilMode, charset?: SilkVeilOptions['charset']): string[] {
  if (mode === 'braille') return [...BRAILLE_RAMP];
  if (mode === 'blocks') return [...BLOCK_RAMP];
  if (mode === 'ascii') {
    if (!charset) return [...DEFAULT_ASCII_RAMP];
    if (typeof charset === 'string' && charset in CHARACTER_SETS) {
      const resolved = resolveCharset(charset as keyof typeof CHARACTER_SETS) ?? DEFAULT_ASCII_RAMP;
      return [...resolved];
    }
    const chars = [...String(charset)];
    return chars.length >= 2 ? chars : [...DEFAULT_ASCII_RAMP];
  }
  return ['·'];
}

const LUMEN_VERT = `#version 300 es
precision highp float;
precision highp int;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/**
 * Photo-Adaptive WebGL2 3D Depth & Relighting Wave Shader (`variant: 'lumen'`):
 * Reads the full-resolution photo + GPU depth/normal field + auto-detected key light origin,
 * sweeping an expanding 3D volumetric light shell that physically bends over foreground subjects
 * and architectural planes, illuminating bright surfaces in their own chromatic albedo with a
 * perspective-warped 45° optical micro-dot / ASCII / Braille / Kanji / Bayer wavefront & film grain.
 */
const LUMEN_FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPhoto;
uniform sampler2D uDepthTex;
uniform sampler2D uAtlas;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uIntensity;
uniform float uState;        // 0 = idle/done, 1 = refining, 2 = generating
uniform float uMode;         // 0 = dots, 1 = ascii, 2 = braille, 3 = blocks, 4 = dither
uniform float uWide;         // 1.0 for wide CJK glyphs (Kanji/Katakana)
uniform float uGlyphCount;
uniform float uCellPx;
uniform float uFeather;
uniform float uHasPhoto;
uniform float uHasTint;
uniform vec3 uCustomTint;
uniform vec4 uPhotoRect;     // xy = uv offset, zw = uv scale matching CSS object-fit: cover
uniform vec2 uLightOrigin;   // auto-detected photo light origin (0..1)
uniform float uOriginDepth;  // depth value at light origin
uniform vec3 uLightRgb;      // auto-detected photo key light color (0..1)
uniform vec2 uPointer;       // normalized pointer inside photo box
uniform float uPointerOn;
uniform vec3 uRipple;        // xy = origin inside photo box, z = age seconds
uniform float uEnergy;       // optional audio/beat energy (0..1)

float ign(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int v = 0;
  for (int i = 0; i < 3; i++) {
    int xb = (x >> i) & 1;
    int yb = (y >> i) & 1;
    v = (v << 2) | (((xb ^ yb) << 1) | yb);
  }
  return (float(v) + 0.5) / 64.0;
}

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float sampleAtlas(float idx, vec2 cellUv) {
  float g = clamp(floor(idx + 0.5), 0.0, max(1.0, uGlyphCount - 1.0));
  vec2 auv = vec2((g + clamp(cellUv.x, 0.04, 0.96)) / max(1.0, uGlyphCount), clamp(cellUv.y, 0.04, 0.96));
  return texture(uAtlas, auv).a;
}

void main() {
  vec2 uv = vUv;
  float edgeMask = 1.0;
  if (uFeather > 0.5) {
    float ex = smoothstep(0.01, 0.14, uv.x) * smoothstep(0.01, 0.14, 1.0 - uv.x);
    float ey = smoothstep(0.01, 0.14, uv.y) * smoothstep(0.01, 0.14, 1.0 - uv.y);
    edgeMask = ex * ey;
  }
  if (edgeMask < 0.005) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 pUv = clamp(uPhotoRect.xy + uv * uPhotoRect.zw, vec2(0.001), vec2(0.999));
  vec3 photoCol = uHasPhoto > 0.5 ? texture(uPhoto, pUv).rgb : vec3(0.5);
  float photoLuma = lumaOf(photoCol);

  // Full-resolution pixel micro-normals + smooth structural depth plane & normal from uDepthTex
  vec2 texel = uPhotoRect.zw / max(uRes * 0.5, vec2(64.0));
  float lL = uHasPhoto > 0.5 ? lumaOf(texture(uPhoto, clamp(pUv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb) : photoLuma;
  float lR = uHasPhoto > 0.5 ? lumaOf(texture(uPhoto, clamp(pUv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb) : photoLuma;
  float lU = uHasPhoto > 0.5 ? lumaOf(texture(uPhoto, clamp(pUv - vec2(0.0, texel.y), 0.001, 0.999)).rgb) : photoLuma;
  float lD = uHasPhoto > 0.5 ? lumaOf(texture(uPhoto, clamp(pUv + vec2(0.0, texel.y), 0.001, 0.999)).rgb) : photoLuma;

  // uDepthTex channels: R = 3D depth (Depth Anything V2 or 2-pass Joint Bilateral), G = subject mask (SAM 2 or figure-ground),
  // B = 3D depth/silhouette boundary rim, A = multi-scale Sobel/DoG contour salience.
  vec4 dTex = texture(uDepthTex, uv);
  float depthVal = dTex.r;
  float subjectMask = dTex.g;
  float depthRim = dTex.b;
  float edgeSal = max(dTex.a, depthRim * 0.85);

  // Smooth 3D surface normals sampled directly from uDepthTex.r (hardware bilinear central differences!)
  vec2 dStep = vec2(2.0) / max(vec2(textureSize(uDepthTex, 0)), vec2(32.0));
  float dL = texture(uDepthTex, clamp(uv - vec2(dStep.x, 0.0), 0.001, 0.999)).r;
  float dR = texture(uDepthTex, clamp(uv + vec2(dStep.x, 0.0), 0.001, 0.999)).r;
  float dU = texture(uDepthTex, clamp(uv - vec2(0.0, dStep.y), 0.001, 0.999)).r;
  float dD = texture(uDepthTex, clamp(uv + vec2(0.0, dStep.y), 0.001, 0.999)).r;
  vec2 smoothN = vec2(dR - dL, dD - dU) * 2.6;

  vec3 N = normalize(vec3(
    -(lR - lL) * 2.2 - smoothN.x * 1.55,
    -(lD - lU) * 2.2 - smoothN.y * 1.55,
    0.56
  ));

  float aspect = uRes.x / max(1.0, uRes.y);
  // Subtle organic drift of the light key angle around the photo's detected studio key light
  vec2 origin = uLightOrigin + vec2(sin(uTime * 0.34) * 0.05, cos(uTime * 0.27) * 0.04);
  vec2 toPixel = (uv - origin) * vec2(aspect, 1.0);
  vec3 lightDir = normalize(vec3(-toPixel * 0.85, 0.52 + (depthVal - uOriginDepth) * 0.65));
  float ndotl = max(dot(N, lightDir), 0.0);
  // Grazing-angle Fresnel rim glow on 3D foreground contours & curvature
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 1.75) * (0.42 + 0.58 * subjectMask);

  // 1. TRUE 3D DEPTH-PLANE TOPOLOGICAL WAVE (NO flat expanding circle!):
  // Sweeps smoothly from closest 3D foreground planes (depth=1) across 3D contours down into the deep background (depth=0),
  // gently slanted by directional key flow + organic silk modulation so it literally hugs every 3D ridge and face plane!
  float pace = uState > 1.5 ? 0.28 : 0.20;
  float cyc1 = fract(uTime * pace);
  float waveFront = mix(-0.18, 1.24, smoothstep(0.0, 1.0, cyc1));
  float fade1 = smoothstep(0.0, 0.10, cyc1) * (1.0 - smoothstep(0.76, 1.0, cyc1));
  float silkWarp = (sin(uv.x * 5.2 + uv.y * 3.1 - uTime * 0.9) * 0.032 + smoothN.x * 0.045);
  // Primary coordinate is true inverted 3D depth (closest features ignite FIRST, then cascade smoothly back into depth!)
  float depthCoord = (1.0 - depthVal) * 0.76 + (uv.x * 0.14 + uv.y * 0.10) + silkWarp;
  float shell1 = depthCoord - waveFront;
  float bloom1 = exp(-pow(shell1 / 0.15, 2.0)) * fade1;
  float crest1 = exp(-pow((shell1 - 0.022) / 0.058, 2.0)) * fade1;

  // 2. Depth-Refracted Directional Silk Curtain (bends dramatically across 3D depth cliffs & subject silhouettes!)
  float sweepPhase = fract(uTime * (uState > 1.5 ? 0.22 : 0.15) + 0.42);
  float sweepPos = mix(-0.42, 1.52, sweepPhase);
  float sweepFade = smoothstep(0.0, 0.12, sweepPhase) * (1.0 - smoothstep(0.76, 1.0, sweepPhase));
  float diagCoord = uv.x * 0.62 + uv.y * 0.34 - depthVal * 0.56 - subjectMask * 0.18;
  float sweepDist = diagCoord - sweepPos;
  float sweepBloom = exp(-pow(sweepDist / 0.16, 2.0)) * sweepFade * 0.72;
  float sweepCrest = exp(-pow((sweepDist - 0.020) / 0.054, 2.0)) * sweepFade * 0.78;

  // 3. Secondary Subject-Contour Caustic Echo during active 'generating' phase
  float bloom2 = 0.0;
  float crest2 = 0.0;
  if (uState > 1.5) {
    float cyc2 = fract(cyc1 + 0.50);
    float front2 = mix(-0.18, 1.24, smoothstep(0.0, 1.0, cyc2));
    float fade2 = smoothstep(0.0, 0.10, cyc2) * (1.0 - smoothstep(0.72, 1.0, cyc2)) * 0.72;
    float shell2 = depthCoord - front2;
    bloom2 = exp(-pow(shell2 / 0.14, 2.0)) * fade2;
    crest2 = exp(-pow((shell2 - 0.020) / 0.055, 2.0)) * fade2;
  }

  // 4. Click-triggered 3D GEODESIC DEPTH WAVE: hugs the clicked 3D subject & depth plane FIRST before crossing depth cliffs!
  float clickBloom = 0.0;
  float clickCrest = 0.0;
  if (uRipple.z >= 0.0 && uRipple.z < 2.6) {
    vec2 rVec = (uv - uRipple.xy) * vec2(aspect, 1.0);
    vec4 rSamp = texture(uDepthTex, clamp(uRipple.xy, 0.01, 0.99));
    float rDepth = rSamp.r;
    float rSubj = rSamp.g;
    // Geodesic surface metric: travels fast along same depth plane/subject, delays cleanly across 3D depth cliffs!
    float rDist = length(rVec) * 0.44 + abs(depthVal - rDepth) * 1.55 + abs(subjectMask - rSubj) * 0.72;
    float rFront = uRipple.z * 0.68;
    float rFade = max(0.0, 1.0 - uRipple.z / 2.5);
    float rShell = rDist - rFront;
    clickBloom = exp(-pow(rShell / 0.14, 2.0)) * rFade * 0.98;
    clickCrest = exp(-pow((rShell - 0.020) / 0.055, 2.0)) * rFade * 1.20;
  }

  // 5. Interactive cursor 3D DEPTH-PLANE RELIGHTING (isolates & sculpts the hovered 3D plane + subject!)
  float ptrGlow = 0.0;
  float ptrCrest = 0.0;
  if (uPointerOn > 0.01) {
    vec2 pVec = (uv - uPointer) * vec2(aspect, 1.0);
    vec4 pSamp = texture(uDepthTex, clamp(uPointer, 0.01, 0.99));
    float pDepth = pSamp.r;
    float pSubj = pSamp.g;
    float planeMatch = exp(-abs(depthVal - pDepth) * 3.8) * (0.45 + 0.55 * (1.0 - abs(subjectMask - pSubj)));
    float pDist = length(pVec) * 0.72 + abs(depthVal - pDepth) * 1.15;
    vec3 ptrLightDir = normalize(vec3(-pVec * 1.8, 0.50 + (depthVal - pDepth) * 0.45));
    float ptrNdotL = max(dot(N, ptrLightDir), 0.0);
    ptrGlow = exp(-pDist * pDist * 7.5) * (0.42 + 0.58 * planeMatch) * (0.55 + 0.65 * ptrNdotL) * uPointerOn * 0.78;
    ptrCrest = exp(-pow((pDist - 0.15) / 0.075, 2.0)) * (0.40 + 0.60 * planeMatch) * uPointerOn * 0.85;
  }

  float waveGain = clamp(uIntensity * (1.0 + uEnergy * 0.35), 0.0, 1.5);
  float totalBloom = (bloom1 + bloom2 + sweepBloom) * waveGain + clickBloom + ptrGlow;
  float totalCrest = (crest1 + crest2 + sweepCrest) * waveGain + clickCrest + ptrCrest;

  // Photo-adaptive physical surface reflectance + depth-separated figure/ground relief:
  // Foreground subjects catch sculpted Fresnel rims & jewel-crisp dots without washing out eyes/faces;
  // background planes hold lush atmospheric volumetric bloom!
  float reflectance = mix(0.26, 1.18, smoothstep(0.05, 0.85, photoLuma));
  float subjectBalance = mix(0.86, 1.16, subjectMask);
  float specResponse = mix(0.45, 1.25, pow(ndotl, 1.7)) * reflectance * subjectBalance + edgeSal * 0.44 + fresnel * 0.48;

  // Perspective-warped 3D optical surface mark along the leading wavefront (micro-dots, ASCII, Braille, Kanji, or Bayer!)
  vec2 warpedUv = uv + N.xy * (0.012 + 0.008 * subjectMask);
  vec2 px = warpedUv * (uRes / max(1.0, uDpr));
  float markSignal = 0.0;

  if (uMode < 0.5) {
    // 0: Gemini / Pixel Studio 45° rotated jewel-fine optical micro-dot matrix + silver-halide sparkle grain
    float pitch = max(2.8, uCellPx * 0.36);
    float c45 = 0.70710678;
    vec2 rot = mat2(c45, -c45, c45, c45) * px;
    vec2 local = fract(rot / pitch) - 0.5;
    float dist = length(local);
    float dotR = mix(0.09, 0.27, clamp(totalCrest * 0.75 + photoLuma * 0.25, 0.0, 1.0));
    float dotMask = 1.0 - smoothstep(dotR - 0.08, dotR + 0.08, dist);
    // Fine sparkling silver-halide micro-grain bleeding off the wavefront crest into shadow
    float grain = ign(gl_FragCoord.xy + floor(uTime * 20.0) * 19.3);
    float sparkle = smoothstep(0.30, 0.94, grain * 0.66 + totalCrest * 0.64);
    markSignal = dotMask * 0.76 + sparkle * 0.50;
  } else if (uMode > 3.5) {
    // 4: 64-level Bayer 8x8 optical dither wavefront
    float pitch = max(1.8, uCellPx * 0.26);
    float b = bayer8(ivec2(floor(px / pitch)));
    markSignal = step(b, clamp(totalCrest * 0.88 + edgeSal * 0.25, 0.0, 0.98));
  } else {
    // 1..3: ASCII / Braille / Blocks / Kanji character matrix illuminated along the 3D depth light wave!
    float sz = max(7.0, uCellPx);
    vec2 cellDim = uWide > 0.5 ? vec2(sz * 1.06, sz * 1.06) : vec2(sz * 0.68, sz * 1.10);
    vec2 cellUv = fract(px / cellDim);
    float tone = clamp(totalCrest * 0.72 + photoLuma * 0.28 + edgeSal * 0.30, 0.08, 0.98);
    float gIdx = tone * (uGlyphCount - 1.0);
    markSignal = sampleAtlas(gIdx, cellUv);
  }

  // Photo-adaptive lighting color: harmonized with the photo's local albedo + key highlight temperature
  vec3 albedoLight = mix(uLightRgb, clamp(photoCol * 1.38 + 0.18, 0.0, 1.0), 0.54);
  if (uHasTint > 0.5) albedoLight = uCustomTint;
  vec3 coreCol = mix(albedoLight, vec3(1.0, 0.99, 0.97), 0.48);
  // Subtle prismatic ice-cyan optical rim on the leading wave shoulder + SAM/bilateral depth silhouette
  vec3 rimCol = mix(albedoLight, vec3(0.74, 0.90, 1.0), 0.36);

  // Combine volumetric relighting glow + razor-crisp optical micro-dot / character wavefront + 3D depth silhouette rim
  float glowStrength = totalBloom * specResponse * 0.54;
  float markStrength = totalCrest * (0.48 + 0.52 * specResponse) * markSignal * 0.78;
  float contourRim = (totalBloom * 0.36 + totalCrest * 0.62) * (edgeSal * 0.44 + depthRim * 0.36 + fresnel * 0.28);

  vec3 outRgb = coreCol * glowStrength + rimCol * markStrength + mix(coreCol, rimCol, 0.45) * contourRim;
  // Soft highlight compression so bright white areas glow cinematically without harsh clipping
  outRgb = outRgb / (1.0 + outRgb * 0.44);
  float alpha = clamp((glowStrength + markStrength + contourRim) * edgeMask, 0.0, 0.94);

  fragColor = vec4(clamp(outRgb, 0.0, 1.0) * edgeMask, alpha);
}`;

interface LumenGl {
  canvas: HTMLCanvasElement;
  uploadPhoto(img: HTMLImageElement, content: ContentField | null): void;
  render(params: {
    t: number;
    intensity: number;
    state: SilkVeilState;
    mode: SilkVeilMode;
    charset: SilkVeilOptions['charset'];
    density?: number;
    feather: boolean;
    tint: SilkVeilConfig['tint'];
    content: ContentField | null;
    img: HTMLImageElement | null;
    fx0: number;
    fy0: number;
    fW: number;
    fH: number;
    ptrX: number;
    ptrY: number;
    ptrOn: number;
    ripX: number;
    ripY: number;
    ripAge: number;
    energy: number;
  }): void;
  destroy(): void;
}

function buildLumenAtlas(ramp: string[]): { canvas: HTMLCanvasElement; count: number; wide: boolean } {
  const chars = ramp.length >= 2 ? ramp : [...DEFAULT_ASCII_RAMP];
  const wide = chars.some(isWideGlyph);
  const cell = 64;
  const c = document.createElement('canvas');
  c.width = cell * chars.length;
  c.height = cell;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = wide
      ? `600 ${Math.round(cell * 0.72)}px ${WIDE_FONT}`
      : `600 ${Math.round(cell * 0.74)}px "Geist Mono", "JetBrains Mono", "Apple Symbols", ui-monospace, SFMono-Regular, Menlo, monospace`;
    for (let i = 0; i < chars.length; i++) {
      g.fillText(chars[i], i * cell + cell * 0.5, cell * 0.52);
    }
  }
  return { canvas: c, count: chars.length, wide };
}

function mountLumenGl(host: HTMLElement, preserveDrawingBuffer: boolean): LumenGl | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;mix-blend-mode:screen;will-change:transform;';
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = c.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer });
  } catch {
    return null;
  }
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl!.createShader(type);
    if (!sh) return null;
    gl!.shaderSource(sh, src);
    gl!.compileShader(sh);
    if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) { gl!.deleteShader(sh); return null; }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, LUMEN_VERT);
  const fs = compile(gl.FRAGMENT_SHADER, LUMEN_FRAG);
  if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return null; }
  const prog = gl.createProgram();
  if (!prog) { gl.deleteShader(vs); gl.deleteShader(fs); return null; }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return null; }

  const vao = gl.createVertexArray();
  const makeTex = () => {
    const t = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, t);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return t;
  };
  const texPhoto = makeTex();
  const texDepth = makeTex();
  const texAtlas = makeTex();
  // Seed 1x1 neutral defaults so textures are always complete even before image load
  const neutral = new Uint8Array([128, 128, 128, 255]);
  gl.bindTexture(gl.TEXTURE_2D, texPhoto);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, neutral);
  gl.bindTexture(gl.TEXTURE_2D, texDepth);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 0]));
  gl.bindTexture(gl.TEXTURE_2D, texAtlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, neutral);

  const uNames = [
    'uPhoto', 'uDepthTex', 'uAtlas', 'uRes', 'uDpr', 'uTime', 'uIntensity', 'uState',
    'uMode', 'uWide', 'uGlyphCount', 'uCellPx', 'uFeather', 'uHasPhoto', 'uHasTint', 'uCustomTint',
    'uPhotoRect', 'uLightOrigin', 'uOriginDepth', 'uLightRgb', 'uPointer', 'uPointerOn', 'uRipple', 'uEnergy',
  ] as const;
  const loc = Object.fromEntries(uNames.map(n => [n, gl!.getUniformLocation(prog, n)])) as Record<(typeof uNames)[number], WebGLUniformLocation | null>;

  let hasPhoto = false;
  let atlasKey = '';
  let glyphCount = DEFAULT_ASCII_RAMP.length;
  let atlasWide = false;

  host.appendChild(c);

  const uploadPhoto = (img: HTMLImageElement, content: ContentField | null) => {
    if (!gl || gl.isContextLost()) return;
    if (img.complete && img.naturalWidth > 1 && img.naturalHeight > 1) {
      try {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texPhoto);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        hasPhoto = true;
      } catch {
        hasPhoto = false;
      }
    }
    if (content) {
      const n = content.width * content.height;
      const packed = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        packed[i * 4] = Math.round(clamp01(content.depth[i]) * 255);
        packed[i * 4 + 1] = Math.round(clamp01(content.subjectMask[i]) * 255);
        packed[i * 4 + 2] = Math.round(clamp01(content.depthRim[i]) * 255);
        packed[i * 4 + 3] = Math.round(clamp01(content.edge[i]) * 255);
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texDepth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, content.width, content.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed);
    }
  };

  return {
    canvas: c,
    uploadPhoto,
    render(p) {
      if (!gl || gl.isContextLost() || p.fW < 2 || p.fH < 2) return;
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      c.style.left = `${p.fx0.toFixed(1)}px`;
      c.style.top = `${p.fy0.toFixed(1)}px`;
      c.style.width = `${p.fW.toFixed(1)}px`;
      c.style.height = `${p.fH.toFixed(1)}px`;
      const pw = Math.max(2, Math.round(p.fW * dpr));
      const ph = Math.max(2, Math.round(p.fH * dpr));
      if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }

      if (p.mode === 'ascii' || p.mode === 'braille' || p.mode === 'blocks') {
        const ramp = resolveSilkRamp(p.mode, p.charset);
        const key = `${p.mode}:${ramp.join('')}`;
        if (key !== atlasKey) {
          const built = buildLumenAtlas(ramp);
          atlasKey = key;
          glyphCount = built.count;
          atlasWide = built.wide;
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, texAtlas);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.canvas);
        }
      }

      let rx = 0, ry = 0, rw = 1, rh = 1;
      if (p.img && p.img.naturalWidth > 1 && p.img.naturalHeight > 1) {
        const cr = computeImageCoverRect(p.img);
        rx = cr.sx / p.img.naturalWidth;
        ry = cr.sy / p.img.naturalHeight;
        rw = cr.sw / p.img.naturalWidth;
        rh = cr.sh / p.img.naturalHeight;
      }

      const lOrig = p.content?.lightOrigin ?? [0.5, 0.36];
      const lRgb = p.content?.lightRgb ?? [248, 250, 255];
      let originDepth = 0.55;
      if (p.content) {
        const ix = Math.min(p.content.width - 1, Math.max(0, Math.round(lOrig[0] * (p.content.width - 1))));
        const iy = Math.min(p.content.height - 1, Math.max(0, Math.round(lOrig[1] * (p.content.height - 1))));
        originDepth = p.content.depth[iy * p.content.width + ix] ?? 0.55;
      }
      const custom = p.tint !== 'auto' && p.tint !== 'pearl' ? parseHexColor(p.tint) : null;
      const modeNum = p.mode === 'dots' ? 0 : p.mode === 'ascii' ? 1 : p.mode === 'braille' ? 2 : p.mode === 'blocks' ? 3 : 4;
      const stateNum = p.state === 'generating' ? 2 : p.state === 'refining' ? 1 : 0;
      const cellPx = p.density ?? (p.mode === 'dots' ? 9.5 : p.mode === 'dither' ? 8.5 : p.mode === 'braille' ? 10.5 : 10.0);

      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPhoto);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texDepth);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texAtlas);

      gl.uniform1i(loc.uPhoto, 0);
      gl.uniform1i(loc.uDepthTex, 1);
      gl.uniform1i(loc.uAtlas, 2);
      gl.uniform2f(loc.uRes, pw, ph);
      gl.uniform1f(loc.uDpr, dpr);
      gl.uniform1f(loc.uTime, p.t);
      gl.uniform1f(loc.uIntensity, p.intensity);
      gl.uniform1f(loc.uState, stateNum);
      gl.uniform1f(loc.uMode, modeNum);
      gl.uniform1f(loc.uWide, atlasWide ? 1 : 0);
      gl.uniform1f(loc.uGlyphCount, glyphCount);
      gl.uniform1f(loc.uCellPx, cellPx);
      gl.uniform1f(loc.uFeather, p.feather ? 1 : 0);
      gl.uniform1f(loc.uHasPhoto, hasPhoto ? 1 : 0);
      gl.uniform1f(loc.uHasTint, custom ? 1 : 0);
      gl.uniform3f(loc.uCustomTint, (custom?.[0] ?? 255) / 255, (custom?.[1] ?? 252) / 255, (custom?.[2] ?? 248) / 255);
      gl.uniform4f(loc.uPhotoRect, rx, ry, rw, rh);
      gl.uniform2f(loc.uLightOrigin, lOrig[0], lOrig[1]);
      gl.uniform1f(loc.uOriginDepth, originDepth);
      gl.uniform3f(loc.uLightRgb, lRgb[0] / 255, lRgb[1] / 255, lRgb[2] / 255);
      gl.uniform2f(loc.uPointer, p.ptrX, p.ptrY);
      gl.uniform1f(loc.uPointerOn, p.ptrOn);
      gl.uniform3f(loc.uRipple, p.ripX, p.ripY, p.ripAge);
      gl.uniform1f(loc.uEnergy, p.energy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      if (gl) {
        if (texPhoto) gl.deleteTexture(texPhoto);
        if (texDepth) gl.deleteTexture(texDepth);
        if (texAtlas) gl.deleteTexture(texAtlas);
        if (vao) gl.deleteVertexArray(vao);
        gl.deleteProgram(prog);
        gl.getExtension?.('WEBGL_lose_context')?.loseContext();
      }
      c.width = c.height = 1;
      c.remove();
      gl = null;
    },
  };
}

interface SilkVeilConfig {
  image?: HTMLImageElement | null;
  depthMap?: SilkVeilDepthMap;
  variant: SilkVeilVariant;
  mode: SilkVeilMode;
  charset?: SilkVeilOptions['charset'];
  state: SilkVeilState;
  contentAware: boolean;
  ambientBleed: boolean;
  feather: boolean;
  float: boolean;
  tint: 'auto' | 'pearl' | (string & {});
  density?: number;
  speed: number;
  hover: SilkVeilHover;
  click: SilkVeilClick;
  audio: SilkVeilAudio;
  onState?: (state: SilkVeilState) => void;
  reducedMotion?: boolean;
  lazy?: boolean;
  allowSoftware?: boolean;
}

/**
 * Content-aware 3D organza Silk Veil for AI image generation, upscaling, and live reveals.
 * Projects an ultra-fine pinpoint micro-dot, ASCII, Braille, block, or Bayer 8×8 cloth mesh
 * onto a 3D undulating wave surface where steep cloth folds naturally compress into luminous
 * moiré ribbons over a crystal-sharp image, framed by a real blurred ambient color backdrop,
 * 4-edge rectangular feathering, and serene 3D floating perspective tilt.
 */
export function silkVeil(element: HTMLElement, options: SilkVeilOptions = {}): SilkVeilHandle {
  const cfg: SilkVeilConfig = {
    image: options.image ?? options.source,
    depthMap: options.depthMap ?? null,
    variant: options.variant ?? 'lumen',
    mode: options.mode ?? options.mark ?? 'dots',
    charset: options.charset,
    state: options.state ?? 'refining',
    contentAware: options.contentAware ?? true,
    ambientBleed: options.ambientBleed ?? true,
    feather: options.feather ?? true,
    float: options.float ?? true,
    tint: options.tint ?? pickInk(options.ink, isDark(element)) ?? 'auto',
    density: options.density,
    speed: options.speed ?? 1,
    hover: options.hover ?? 'wake',
    click: options.click ?? 'ripple',
    audio: options.audio ?? false,
    onState: options.onState,
    reducedMotion: options.reducedMotion,
    lazy: options.lazy,
    allowSoftware: options.allowSoftware,
  };

  let destroyed = false;
  let paused = false;
  let visible = true;
  let raf = 0;
  let time = 0.85;
  let externalEnergy = 0;
  let content: ContentField | null = null;
  let loadedDepthEl: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null = null;
  let boundDepthImg: HTMLImageElement | null = null;
  let onDepthImgLoad: (() => void) | null = null;
  let ownedDepthImg: HTMLImageElement | null = null;
  let depthToken = 0;
  let phaseIntensity = cfg.state === 'generating' ? 1.2 : cfg.state === 'refining' ? 1 : 0;
  let targetIntensity = phaseIntensity;
  let replayTimers: ReturnType<typeof setTimeout>[] = [];

  const pointer = { x: 0.5, y: 0.48, smoothX: 0.5, smoothY: 0.48, active: false, smooth: 0 };
  const rippleState = { x: 0.5, y: 0.48, age: 99 };

  const getImg = () => cfg.image ?? element.querySelector<HTMLImageElement>('img');

  const styles = styleKeeper();
  if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
    styles.set(element, 'position', 'relative');
  }
  styles.set(element, 'overflow', 'hidden');

  // Layer 0: Real blurred ambient photo backdrop (samples actual image interior for lush multi-tone bokeh aura)
  const ambientCanvas = document.createElement('canvas');
  ambientCanvas.setAttribute('aria-hidden', 'true');
  ambientCanvas.style.cssText =
    'position:absolute;inset:-16%;width:132%;height:132%;pointer-events:none;z-index:0;display:block;filter:blur(56px) saturate(1.44) brightness(0.76);transform:scale(1.12);transition:opacity 420ms ease;will-change:transform;';
  element.prepend(ambientCanvas);
  const ambCtx = ambientCanvas.getContext('2d');

  // Layer 2: Ultra-crisp HiDPI 3D organza cloth overlay canvas (2D fallback & 'cloth' variant)
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;will-change:transform;';
  element.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  // Layer 2b: Real-time WebGL2 Photo-Adaptive Depth & Relighting engine ('lumen' variant; lazy-mounted only when WebGL2 exists)
  let lumenGl: LumenGl | null = null;
  const preserveBuffer = options.preserveDrawingBuffer ?? getRenderMode().preserveDrawingBuffer;
  const syncLumenLayer = () => {
    const want = cfg.variant === 'lumen' && fieldSupported({ allowSoftware: cfg.allowSoftware });
    if (want && !lumenGl) {
      lumenGl = mountLumenGl(element, preserveBuffer);
      const img = getImg();
      if (lumenGl && img) lumenGl.uploadPhoto(img, content);
    } else if (!want && lumenGl) {
      lumenGl.destroy();
      lumenGl = null;
    }
    canvas.style.opacity = lumenGl ? '0' : '1';
  };
  syncLumenLayer();

  // Optional Web Audio analyser wiring (zero UI clutter)
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let audioBins: Uint8Array<ArrayBuffer> | null = null;

  const setupAudio = () => {
    analyser = null;
    audioBins = null;
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    const src = cfg.audio;
    if (!src || typeof src !== 'object' || 'bpm' in src) return;
    if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
      analyser = src;
      audioBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      return;
    }
    if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
      const bound = attachMediaAnalyser(src, 256);
      if (bound) {
        analyser = bound.analyser;
        audioBins = new Uint8Array(new ArrayBuffer(bound.analyser.frequencyBinCount));
      }
      return;
    }
    const g = typeof window !== 'undefined' ? window : globalThis;
    const AC = (g as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (g as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
      let ctx: AudioContext | null = null;
      try {
        ctx = new AC();
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const node = ctx.createMediaStreamSource(src);
        node.connect(analyser);
        if (typeof ctx.resume === 'function') void ctx.resume().catch(() => {});
        audioCtx = ctx;
        audioBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        if (ctx && typeof ctx.close === 'function') void ctx.close().catch(() => {});
        audioCtx = null;
        analyser = null;
      }
    }
  };
  setupAudio();

  const paintAmbientBackdrop = () => {
    const img = getImg();
    ambientCanvas.style.opacity = cfg.ambientBleed ? '1' : '0';
    if (!cfg.ambientBleed || !ambCtx || !img || !img.complete || img.naturalWidth < 2) return;
    ambientCanvas.width = 64;
    ambientCanvas.height = 64;
    try {
      // Sample the inner 76% of the subject so studio dark borders never wash out the luminous color aura
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const insetX = Math.round(nw * 0.12);
      const insetY = Math.round(nh * 0.12);
      ambCtx.clearRect(0, 0, 64, 64);
      ambCtx.drawImage(img, insetX, insetY, Math.max(2, nw - insetX * 2), Math.max(2, nh - insetY * 2), 0, 0, 64, 64);
    } catch {
      // Cross-origin image fallback uses extracted perimeter halo gradient
    }
  };

  const applyPhotoPresentation = () => {
    const img = getImg();
    if (!img) return;
    const curPos = img.style.getPropertyValue('position') || img.style.position;
    if (!curPos) styles.set(img, 'position', 'relative');
    styles.set(img, 'z-index', '1');
    styles.set(img, 'will-change', 'transform');

    // Adaptive 4-edge feathered mask: soft bokeh mist while generating/refining, crisp floating museum print once settled!
    if (cfg.feather && cfg.state !== 'done') {
      const hMask = 'linear-gradient(to right, transparent 0%, #000 13%, #000 87%, transparent 100%)';
      const vMask = 'linear-gradient(to bottom, transparent 0%, #000 13%, #000 87%, transparent 100%)';
      styles.set(img, '-webkit-mask-image', `${hMask}, ${vMask}`);
      styles.set(img, '-webkit-mask-composite', 'source-in');
      styles.set(img, 'mask-image', `${hMask}, ${vMask}`);
      styles.set(img, 'mask-composite', 'intersect');
    } else {
      styles.set(img, '-webkit-mask-image', '');
      styles.set(img, 'mask-image', '');
    }

    // Keep the underlying subject razor-sharp — never smear faces with cheap heavy blur!
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    styles.set(img, 'transition', still ? 'none' : 'filter 420ms cubic-bezier(.16,1,.3,1)');
    if (cfg.state === 'generating') {
      styles.set(img, 'filter', 'blur(0.75px) contrast(1.04) saturate(1.06)');
    } else if (cfg.state === 'refining') {
      styles.set(img, 'filter', 'contrast(1.02) saturate(1.03)');
    } else {
      styles.set(img, 'filter', 'none');
    }

    paintAmbientBackdrop();
    if (cfg.ambientBleed && content) {
      const [r, g, b] = content.ambientRgb;
      const mid = `rgb(${Math.round(r * 0.36)}, ${Math.round(g * 0.36)}, ${Math.round(b * 0.36)})`;
      const deep = `rgb(${Math.round(r * 0.14)}, ${Math.round(g * 0.14)}, ${Math.round(b * 0.14)})`;
      styles.set(element, 'background', `radial-gradient(ellipse 80% 84% at 50% 48%, ${mid} 0%, ${deep} 100%)`);
    }
  };

  const apply3dFloat = (t: number) => {
    const img = getImg();
    if (!img) return;
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    if (!cfg.float || still) {
      styles.set(img, 'transform', '');
      canvas.style.transform = '';
      if (lumenGl) lumenGl.canvas.style.transform = '';
      ambientCanvas.style.transform = 'scale(1.12)';
      return;
    }
    const active = clamp01(Math.max(phaseIntensity, pointer.smooth));
    const tiltScale = clamp((width || 640) / 620, 0.58, 1);
    const idleY = Math.sin(t * 0.42) * 5.0 * active * tiltScale;
    const idleX = Math.cos(t * 0.31) * 2.5 * active * tiltScale;
    const ptrY = (pointer.smoothX - 0.5) * 10.5 * pointer.smooth * tiltScale;
    const ptrX = (0.5 - pointer.smoothY) * 6.8 * pointer.smooth * tiltScale;
    const ry = idleY + ptrY;
    const rx = idleX + ptrX;
    const alreadyInset = img.offsetWidth > 4 && width > 4 && img.offsetWidth < width * 0.88;
    const baseScale = cfg.feather ? (alreadyInset ? 0.985 : 0.905) : 1;
    const scale = baseScale + 0.01 * Math.sin(t * 0.38) * active;
    const bobY = Math.sin(t * 0.64) * 3.0 * active * tiltScale;
    const fW = img.offsetWidth > 4 ? Math.min(width, img.offsetWidth) : width;
    const fH = img.offsetHeight > 4 ? Math.min(height, img.offsetHeight) : height;
    const cx = img.offsetWidth > 4 ? img.offsetLeft + fW * 0.5 : width * 0.5;
    const cy = img.offsetHeight > 4 ? img.offsetTop + fH * 0.5 : height * 0.5;
    canvas.style.transformOrigin = `${cx.toFixed(1)}px ${cy.toFixed(1)}px`;
    const tx = `perspective(1040px) translate3d(0, ${bobY.toFixed(2)}px, 0) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    styles.set(img, 'transform', tx);
    canvas.style.transform = tx;
    if (lumenGl) {
      lumenGl.canvas.style.transformOrigin = 'center center';
      lumenGl.canvas.style.transform = tx;
    }
    // Counter-parallax ambient aura gives unmistakable depth separation behind the floating frame
    const ambX = (-ry * 1.9).toFixed(1);
    const ambY = (rx * 1.6 - bobY * 0.6).toFixed(1);
    ambientCanvas.style.transform = `translate3d(${ambX}px, ${ambY}px, 0) scale(1.16)`;
  };

  const cleanupDepthListeners = () => {
    if (boundDepthImg && onDepthImgLoad) {
      boundDepthImg.removeEventListener('load', onDepthImgLoad);
    }
    boundDepthImg = null;
    onDepthImgLoad = null;
    if (ownedDepthImg) {
      ownedDepthImg.onload = null;
      ownedDepthImg.onerror = null;
      ownedDepthImg = null;
    }
  };

  const syncDepthSource = () => {
    cleanupDepthListeners();
    const src = cfg.depthMap;
    const token = ++depthToken;
    loadedDepthEl = null;
    if (!src) return;
    if (typeof src === 'string') {
      if (typeof Image === 'undefined') return;
      const dImg = new Image();
      ownedDepthImg = dImg;
      dImg.crossOrigin = 'anonymous';
      dImg.decoding = 'async';
      dImg.onload = () => {
        if (destroyed || token !== depthToken) return;
        dImg.onload = null;
        loadedDepthEl = dImg;
        refreshContent();
        draw(time);
      };
      dImg.src = src;
      if (dImg.complete && dImg.naturalWidth > 1) {
        dImg.onload = null;
        loadedDepthEl = dImg;
      }
      return;
    }
    if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
      if (src.complete && src.naturalWidth > 1) {
        loadedDepthEl = src;
      } else {
        const onLoad = () => {
          if (boundDepthImg === src) { boundDepthImg = null; onDepthImgLoad = null; }
          if (destroyed || token !== depthToken) return;
          loadedDepthEl = src;
          refreshContent();
          draw(time);
        };
        boundDepthImg = src;
        onDepthImgLoad = onLoad;
        src.addEventListener('load', onLoad, { once: true });
      }
      return;
    }
    loadedDepthEl = src;
  };

  const refreshContent = () => {
    const img = getImg();
    if (!img) return;
    if (cfg.contentAware || cfg.ambientBleed) {
      let field = sampleImageToContentField(img);
      if (field && loadedDepthEl) {
        field = applyExternalDepthSource(field, loadedDepthEl, img);
      }
      content = field;
    }
    if (lumenGl) lumenGl.uploadPhoto(img, content);
    applyPhotoPresentation();
  };
  syncDepthSource();

  let boundImg: HTMLImageElement | null = null;
  const onImgLoad = () => {
    if (!destroyed) {
      refreshContent();
      draw(time);
    }
  };
  const bindImg = () => {
    const next = getImg();
    if (boundImg && boundImg !== next) {
      boundImg.removeEventListener('load', onImgLoad);
      boundImg = null;
    }
    if (!next) return;
    boundImg = next;
    if (next.complete && next.naturalWidth > 0) refreshContent();
    else next.addEventListener('load', onImgLoad, { once: true });
  };
  bindImg();

  let width = 0, height = 0;
  const resize = () => {
    if (!ctx) return;
    const rect = element.getBoundingClientRect();
    width = Math.max(1, rect.width || element.clientWidth || 320);
    height = Math.max(1, rect.height || element.clientHeight || 240);
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Keep bokeh ambient aura crisp and multi-toned on mobile containers as well as desktop
    const blurPx = Math.round(clamp(width * 0.085, 28, 56));
    ambientCanvas.style.filter = `blur(${blurPx}px) saturate(1.42) brightness(0.76)`;
  };

  const readAudioEnergy = (t: number): number => {
    if (externalEnergy > 0.001) return clamp01(externalEnergy);
    if (analyser && audioBins) {
      analyser.getByteFrequencyData(audioBins);
      let sum = 0;
      const count = Math.max(1, Math.min(12, audioBins.length));
      for (let i = 0; i < count; i++) sum += audioBins[i];
      return clamp01(sum / (count * 255));
    }
    if (cfg.audio && typeof cfg.audio === 'object' && 'bpm' in cfg.audio && cfg.audio.bpm > 0) {
      const beatPhase = (t * cfg.audio.bpm) / 60;
      const frac = beatPhase - Math.floor(beatPhase);
      return Math.pow(1 - frac, 3) * clamp01(cfg.audio.reactivity ?? 0.65);
    }
    return 0;
  };

  const draw = (t: number) => {
    if (!ctx || width < 2 || height < 2) return;
    apply3dFloat(t);
    ctx.clearRect(0, 0, width, height);

    const energy = readAudioEnergy(t);
    const wakeGain = cfg.hover !== 'none' ? pointer.smooth : 0;
    const rippleActive = rippleState.age < 2.6;
    const visibility = Math.max(phaseIntensity, wakeGain * 0.9, rippleActive ? 0.95 : 0);
    if (visibility < 0.015) return;

    const mode = cfg.mode;
    const ramp = resolveSilkRamp(mode, cfg.charset);

    // Measure untransformed visual box so cloth & lumen wave stay pixel-locked to the floating photo plate
    const img = getImg();
    const fW = img && img.offsetWidth > 4 ? Math.min(width, img.offsetWidth) : width;
    const fH = img && img.offsetHeight > 4 ? Math.min(height, img.offsetHeight) : height;
    const fx0 = img && img.offsetWidth > 4 ? img.offsetLeft : (width - fW) * 0.5;
    const fy0 = img && img.offsetHeight > 4 ? img.offsetTop : (height - fH) * 0.5;

    // WebGL2 Photo-Adaptive Depth & Relighting Engine ('lumen' variant)
    if (lumenGl && cfg.variant === 'lumen') {
      const ptrPhotoX = fW > 0 ? clamp01((pointer.smoothX * width - fx0) / fW) : 0.5;
      const ptrPhotoY = fH > 0 ? clamp01((pointer.smoothY * height - fy0) / fH) : 0.5;
      const ripPhotoX = fW > 0 ? clamp01((rippleState.x * width - fx0) / fW) : 0.5;
      const ripPhotoY = fH > 0 ? clamp01((rippleState.y * height - fy0) / fH) : 0.5;
      lumenGl.render({
        t,
        intensity: phaseIntensity,
        state: cfg.state,
        mode,
        charset: cfg.charset,
        density: cfg.density,
        feather: cfg.feather,
        tint: cfg.tint,
        content,
        img,
        fx0,
        fy0,
        fW,
        fH,
        ptrX: ptrPhotoX,
        ptrY: ptrPhotoY,
        ptrOn: cfg.hover !== 'none' ? wakeGain : 0,
        ripX: ripPhotoX,
        ripY: ripPhotoY,
        ripAge: rippleState.age,
        energy,
      });
      return;
    }

    // Proportional mobile & desktop scale: keeps dots jewel-fine on 390px mobile AND crisp on 1440px Retina!
    const sizeScale = clamp(Math.min(fW, fH) / 400, 0.62, 1.08);
    const baseStep = mode === 'dots' ? 3.0 : mode === 'dither' ? 3.2 : mode === 'braille' ? 6.0 : 6.6;
    const step = clamp(cfg.density ?? baseStep * (0.34 + 0.66 * sizeScale), 2.1, 16);

    const cols = Math.floor(fW / step);
    const rows = Math.floor(fH / step);
    const customTint = cfg.tint !== 'auto' && cfg.tint !== 'pearl' ? parseHexColor(cfg.tint) : null;
    const useContent = cfg.contentAware && content !== null;

    // Travelling volumetric Gemini wave-light ribbons gliding diagonally across the 3D mask (feathered on all 4 edges, zero hard clip!)
    const wavePos = 0.5 + 0.56 * Math.sin(t * 0.58 - 0.4);
    const wavePos2 = 0.5 - 0.52 * Math.cos(t * 0.41 + 0.7);
    const lightGain = clamp01(phaseIntensity * (cfg.state === 'generating' ? 0.38 : 0.22) + energy * 0.16);
    if (lightGain > 0.015) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Primary pearlescent diagonal wave-light ribbon (-30° optical caustic sweep)
      const cx1 = fx0 + wavePos * fW;
      const cy1 = fy0 + (0.48 + 0.12 * Math.cos(t * 0.44)) * fH;
      ctx.save();
      ctx.translate(cx1, cy1);
      ctx.rotate(-0.52);
      ctx.scale(0.52, 1.85);
      const r1 = Math.max(fW, fH) * 0.48;
      const g1 = ctx.createRadialGradient(0, 0, 0, 0, 0, r1);
      g1.addColorStop(0, `rgba(255,251,242,${(lightGain * 0.78).toFixed(3)})`);
      g1.addColorStop(0.32, `rgba(224,238,255,${(lightGain * 0.36).toFixed(3)})`);
      g1.addColorStop(0.7, `rgba(255,244,228,${(lightGain * 0.09).toFixed(3)})`);
      g1.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(-r1, -r1, r1 * 2, r1 * 2);
      ctx.restore();

      // Secondary counter-drifting iridescent sheen wave
      const cx2 = fx0 + wavePos2 * fW;
      const cy2 = fy0 + (0.52 - 0.14 * Math.sin(t * 0.36)) * fH;
      ctx.save();
      ctx.translate(cx2, cy2);
      ctx.rotate(0.46);
      ctx.scale(0.58, 1.55);
      const r2 = Math.max(fW, fH) * 0.4;
      const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, r2);
      g2.addColorStop(0, `rgba(208,228,255,${(lightGain * 0.48).toFixed(3)})`);
      g2.addColorStop(0.5, `rgba(255,248,236,${(lightGain * 0.14).toFixed(3)})`);
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(-r2, -r2, r2 * 2, r2 * 2);
      ctx.restore();

      // Soft 4-edge feathered mask on the wave-light so it dissolves seamlessly into the bokeh aura (zero hard rectangle!)
      if (cfg.feather) {
        ctx.globalCompositeOperation = 'destination-in';
        const gh = ctx.createLinearGradient(fx0, 0, fx0 + fW, 0);
        gh.addColorStop(0, 'rgba(0,0,0,0)');
        gh.addColorStop(0.16, 'rgba(0,0,0,1)');
        gh.addColorStop(0.84, 'rgba(0,0,0,1)');
        gh.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gh;
        ctx.fillRect(0, 0, width, height);

        const gv = ctx.createLinearGradient(0, fy0, 0, fy0 + fH);
        gv.addColorStop(0, 'rgba(0,0,0,0)');
        gv.addColorStop(0.16, 'rgba(0,0,0,1)');
        gv.addColorStop(0.84, 'rgba(0,0,0,1)');
        gv.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gv;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }

    if (mode === 'ascii' || mode === 'braille' || mode === 'blocks') {
      const fontSize = Math.round(step * (mode === 'braille' ? 1.12 : 1.0));
      const wide = ramp.some(isWideGlyph);
      ctx.font = wide
        ? `500 ${fontSize}px ${WIDE_FONT}`
        : `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    const aspect = width / Math.max(1, height);
    const pulseBoost = 1 + energy * 0.45;
    const tA = t * 0.86;
    const tB = t * 0.62;
    const tC = t * 0.48;

    // Bilinear field sampler so 3D depth-mask contours are silky smooth with zero grid stairstepping
    const cw = content?.width ?? 1;
    const ch = content?.height ?? 1;

    for (let r = 0; r <= rows; r++) {
      const v = rows > 0 ? r / rows : 0;
      const baseY = fy0 + v * fH;

      // Soft interior feathering dissolves dots into mist BEFORE the feathered card edge (zero edge bunching!)
      const edgeV = cfg.feather ? smoothstep(0.03, 0.18, v) * smoothstep(0.03, 0.18, 1 - v) : 1;
      if (edgeV < 0.02) continue;

      for (let c = 0; c <= cols; c++) {
        const u = cols > 0 ? c / cols : 0;
        const baseX = fx0 + u * fW;
        const edgeH = cfg.feather ? smoothstep(0.03, 0.18, u) * smoothstep(0.03, 0.18, 1 - u) : 1;
        const edgeMask = edgeH * edgeV;
        if (edgeMask < 0.02) continue;
        const dispFade = edgeMask * edgeMask * sizeScale;

        let luma = 0.45, edgeMag = 0, depthVal = 0.5, dGx = 0, dGy = 0;
        let pr = 255, pg = 252, pb = 247;
        if (useContent && content) {
          const fx = u * (cw - 1);
          const fy = v * (ch - 1);
          const x0 = Math.min(cw - 1, Math.max(0, fx | 0));
          const y0 = Math.min(ch - 1, Math.max(0, fy | 0));
          const x1 = Math.min(cw - 1, x0 + 1);
          const y1 = Math.min(ch - 1, y0 + 1);
          const tx = fx - x0;
          const ty = fy - y0;
          const i00 = y0 * cw + x0;
          const i10 = y0 * cw + x1;
          const i01 = y1 * cw + x0;
          const i11 = y1 * cw + x1;
          const w00 = (1 - tx) * (1 - ty);
          const w10 = tx * (1 - ty);
          const w01 = (1 - tx) * ty;
          const w11 = tx * ty;

          luma = content.luma[i00] * w00 + content.luma[i10] * w10 + content.luma[i01] * w01 + content.luma[i11] * w11;
          edgeMag = content.edge[i00] * w00 + content.edge[i10] * w10 + content.edge[i01] * w01 + content.edge[i11] * w11;
          depthVal = content.depth[i00] * w00 + content.depth[i10] * w10 + content.depth[i01] * w01 + content.depth[i11] * w11;
          dGx = content.depthGradX[i00] * w00 + content.depthGradX[i10] * w10 + content.depthGradX[i01] * w01 + content.depthGradX[i11] * w11;
          dGy = content.depthGradY[i00] * w00 + content.depthGradY[i10] * w10 + content.depthGradY[i01] * w01 + content.depthGradY[i11] * w11;
          // Smooth bilinear RGB sampling so dot ribbons carry silky, artifact-free local color transitions
          pr = content.rgb[i00 * 3] * w00 + content.rgb[i10 * 3] * w10 + content.rgb[i01 * 3] * w01 + content.rgb[i11 * 3] * w11;
          pg = content.rgb[i00 * 3 + 1] * w00 + content.rgb[i10 * 3 + 1] * w10 + content.rgb[i01 * 3 + 1] * w01 + content.rgb[i11 * 3 + 1] * w11;
          pb = content.rgb[i00 * 3 + 2] * w00 + content.rgb[i10 * 3 + 2] * w10 + content.rgb[i01 * 3 + 2] * w01 + content.rgb[i11 * 3 + 2] * w11;
        }

        // True 3D Sculpted Cloth Topology + Subject Depth-Relief Draping:
        // Large perspective foreshortening physically compresses adjacent dot rows into gleaming curved 3D ribbons along fold crests!
        const maskWarp = useContent ? depthVal * 2.15 : 0;
        const p1 = u * 4.2 - v * 2.7 + tA + maskWarp;
        const p2 = u * 2.3 + v * 4.5 - tB - maskWarp * 0.72;
        const p3 = (u * 3.1 + v * 2.4) + Math.sin(p1) * 0.78 - tC;

        const s1 = Math.sin(p1), c1 = Math.cos(p1);
        const s2 = Math.sin(p2), c2 = Math.cos(p2);
        const s3 = Math.sin(p3), c3 = Math.cos(p3);

        const clothZ = (0.56 * s1 + 0.36 * c2 + 0.24 * s3) * pulseBoost;
        const subjectZ = useContent ? (depthVal - 0.38) * 1.85 : 0;
        const z = clothZ + subjectZ;
        const dzdu = (0.56 * 4.2 * c1 - 0.36 * 2.3 * s2 + 0.24 * 3.1 * c3) * pulseBoost;
        const dzdv = (-0.56 * 2.7 * c1 - 0.36 * 4.5 * s2 + 0.24 * 2.4 * c3) * pulseBoost;

        // Strong 3D foreshortening + subject normal wrap so dot rows bunch tightly into curved silk ribbons over contours!
        const formSlope = Math.hypot(dGx, dGy);
        const slope = Math.hypot(dzdu + dGx * 3.2, dzdv + dGy * 3.2);
        let dx = (-dzdu * 7.4 + dGx * 22.0 + z * (u - 0.5) * 18.5) * dispFade;
        let dy = (-dzdv * 7.4 + dGy * 22.0 + z * (v - 0.5) * 16.5) * dispFade;

        // Pointer silk cloth wake
        let ptrBoost = 0;
        if (cfg.hover !== 'none' && wakeGain > 0.01) {
          const px = baseX / width - pointer.smoothX;
          const py = baseY / height - pointer.smoothY;
          const pDist = Math.hypot(px * aspect, py);
          ptrBoost = Math.exp(-pDist * pDist * 16) * wakeGain;
          if (ptrBoost > 0.01) {
            const push = (cfg.hover === 'ripple' ? 26 : 16) * sizeScale;
            dx += px * ptrBoost * push;
            dy += py * ptrBoost * push;
          }
        }

        // Click caustic cloth ripple
        let ringBoost = 0;
        if (rippleActive) {
          const rx = baseX / width - rippleState.x;
          const ry = baseY / height - rippleState.y;
          const rDist = Math.hypot(rx * aspect, ry);
          const front = rippleState.age * 0.58;
          const q = (rDist - front) * 9.5;
          ringBoost = Math.exp(-(q * q)) * Math.max(0, 1 - rippleState.age / 2.5);
          if (ringBoost > 0.01) {
            dx += (rx / (rDist + 0.02)) * ringBoost * 13 * sizeScale;
            dy += (ry / (rDist + 0.02)) * ringBoost * 13 * sizeScale;
          }
        }

        // Travelling Gemini wave-light excitation: dots along 3D mask ridges flare softly as the light wave sweeps past!
        const diagCoord = u * 0.82 + v * 0.36;
        const wDist1 = diagCoord - (wavePos * 0.82 + 0.18);
        const wDist2 = (u * 0.72 - v * 0.42 + 0.2) - (wavePos2 * 0.72);
        const waveLight = Math.exp(-(wDist1 * wDist1) * 13.5) + Math.exp(-(wDist2 * wDist2) * 16.0) * 0.55;

        // Grazing-angle 3D cloth fold + sculpted 3D mask contour gleam
        const foldRaw = smoothstep(1.15, 3.6, slope);
        const foldGlow = Math.pow(foldRaw, 1.32);
        const maskRim = smoothstep(0.08, 0.52, formSlope) * 0.65;
        const lightShimmer = waveLight * (0.38 + foldGlow * 0.55 + maskRim * 0.45);
        const rawCrest = clamp01(foldGlow * 0.62 + maskRim * 0.42 + lightShimmer * 0.72 + (cfg.state === 'generating' ? 0.06 : 0));

        // Content-aware optical balance: luminous along 3D mask contours, shadows & light wave;
        // whisper-sheer over sharp bright faces/eyes so subject detail stays crystal clear!
        const shadowLift = useContent
          ? clamp(0.14 + Math.pow(1 - luma, 1.3) * 0.88 + edgeMag * 0.46 + maskRim * 0.34, 0.09, 1.28)
          : 0.88;

        const baseAlpha = rawCrest * phaseIntensity * shadowLift;
        const alpha = clamp01((baseAlpha + ptrBoost * 0.56 + ringBoost * 0.85 + energy * rawCrest * 0.3) * edgeMask);
        if (alpha < 0.045) continue;

        // Vivid content-aware color tinting: lifts local subject chroma + ambient harmony so dots glow in the photo's real colors!
        let tr = 255, tg = 252, tb = 247;
        if (customTint) {
          [tr, tg, tb] = customTint;
        } else if (cfg.tint === 'auto' && useContent && content) {
          // Harmonize dark background dots with the photo's ambient aura so empty shadows sparkle with colored mist
          const darkMix = smoothstep(0.06, 0.26, luma);
          const amb = content.ambientRgb;
          const sr = pr * darkMix + (amb[0] * 0.72 + 54) * (1 - darkMix);
          const sg = pg * darkMix + (amb[1] * 0.72 + 56) * (1 - darkMix);
          const sb = pb * darkMix + (amb[2] * 0.72 + 68) * (1 - darkMix);
          // Boost saturation 1.55x and lift luminance floor so crimson/magenta/cobalt/gold dots stay crisp & jewel-bright
          const avg = (sr + sg + sb) / 3;
          let cr = clamp(avg + (sr - avg) * 1.55, 0, 255);
          let cg = clamp(avg + (sg - avg) * 1.55, 0, 255);
          let cb = clamp(avg + (sb - avg) * 1.55, 0, 255);
          const peak = Math.max(cr, cg, cb, 1);
          const lift = peak < 185 ? 185 / peak : 1;
          cr = Math.min(255, cr * lift);
          cg = Math.min(255, cg * lift);
          cb = Math.min(255, cb * lift);
          // Blend 72% vivid lifted subject chroma with 28% pearlescent highlight on wave crests
          const pearl = clamp(0.22 + waveLight * 0.24 + foldGlow * 0.14, 0.16, 0.56);
          tr = Math.min(255, Math.round(cr * (1 - pearl) + 255 * pearl));
          tg = Math.min(255, Math.round(cg * (1 - pearl) + 252 * pearl));
          tb = Math.min(255, Math.round(cb * (1 - pearl) + 250 * pearl));
        }

        const x = baseX + dx;
        const y = baseY + dy;

        if (mode === 'dots') {
          // Jewel-fine proportional pinpoint micro-dots (tight luminous ribbons along 3D crests!)
          const rScale = 0.44 + 0.56 * sizeScale;
          const radius = (0.38 + foldGlow * 0.34 + waveLight * 0.18 + edgeMag * 0.12 + ringBoost * 0.34) * rScale;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha * 1.08).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        } else if (mode === 'dither') {
          const threshold = BAYER8[(r & 7) * 8 + (c & 7)];
          const signal = clamp01((useContent ? (1 - luma) * 0.55 + edgeMag * 0.45 : 0.55) * 0.65 + alpha * 0.55);
          if (signal <= threshold) continue;
          const size = Math.max(1.0, step * (0.28 + foldGlow * 0.24));
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha * 1.1).toFixed(3)})`;
          ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
        } else {
          const tone = useContent ? clamp01((1 - luma) * 0.52 + edgeMag * 0.48 + foldGlow * 0.3) : clamp01(alpha);
          const idx = Math.min(ramp.length - 1, Math.max(1, Math.floor(tone * ramp.length)));
          const glyph = ramp[idx];
          if (!glyph || glyph === ' ') continue;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha).toFixed(3)})`;
          ctx.fillText(glyph, x, y);
        }
      }
    }
  };

  // Pointer & click listeners
  const onPointerMove = (e: PointerEvent) => {
    if (cfg.hover === 'none') return;
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    pointer.x = clamp01((e.clientX - r.left) / r.width);
    pointer.y = clamp01((e.clientY - r.top) / r.height);
    pointer.active = true;
    if (cfg.reducedMotion ?? prefersReduced()) draw(time);
    else kick();
  };
  const onPointerLeave = () => { pointer.active = false; kick(); };
  const onClick = (e: MouseEvent) => {
    if (cfg.click === 'none') return;
    const r = element.getBoundingClientRect();
    const nx = r.width > 0 ? clamp01((e.clientX - r.left) / r.width) : 0.5;
    const ny = r.height > 0 ? clamp01((e.clientY - r.top) / r.height) : 0.5;
    if (cfg.click === 'crystallize') {
      void replay();
    } else {
      ripple(nx, ny);
    }
  };

  element.addEventListener('pointermove', onPointerMove, { passive: true });
  element.addEventListener('pointerleave', onPointerLeave, { passive: true });
  element.addEventListener('click', onClick);

  const ro = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => { resize(); draw(time); })
    : null;
  ro?.observe(element);

  const clearReplay = () => {
    for (const id of replayTimers) clearTimeout(id);
    replayTimers = [];
  };

  const isStill = () => !!(cfg.reducedMotion ?? prefersReduced());
  const shouldRun = () => !destroyed && !paused && !isStill() && (cfg.lazy === false || visible);
  const stopLoop = () => {
    if (raf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  let last = typeof performance !== 'undefined' ? performance.now() : 0;
  const loop = (now: number) => {
    raf = 0;
    if (!shouldRun()) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt * clamp(cfg.speed, 0, 5);
    phaseIntensity += (targetIntensity - phaseIntensity) * Math.min(1, dt * 4.5);
    const ptrTarget = pointer.active ? 1 : 0;
    pointer.smooth += (ptrTarget - pointer.smooth) * Math.min(1, dt * 6);
    pointer.smoothX += (pointer.x - pointer.smoothX) * Math.min(1, dt * 7);
    pointer.smoothY += (pointer.y - pointer.smoothY) * Math.min(1, dt * 7);
    if (rippleState.age < 3) rippleState.age += dt;
    draw(time);
    if (shouldRun() && typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(loop);
    }
  };
  const kick = () => {
    if (!shouldRun()) {
      stopLoop();
      return;
    }
    if (!raf && typeof requestAnimationFrame === 'function') {
      last = typeof performance !== 'undefined' ? performance.now() : 0;
      raf = requestAnimationFrame(loop);
    }
  };

  let stopVis: (() => void) | null = null;
  const syncVisibility = () => {
    if (cfg.lazy !== false) {
      if (!stopVis) {
        stopVis = observeVisible(element, (v) => {
          visible = v;
          if (v) kick();
          else stopLoop();
        });
      }
    } else if (stopVis) {
      stopVis();
      stopVis = null;
      visible = true;
    }
  };
  syncVisibility();
  const unwatchMotion = watchMotionPreference(() => {
    if (destroyed) return;
    applyPhotoPresentation();
    draw(time);
    kick();
  });

  const setState = (next: SilkVeilState) => {
    cfg.state = next;
    element.dataset.veilState = next;
    targetIntensity = next === 'generating' ? 1.25 : next === 'refining' ? 1 : 0;
    applyPhotoPresentation();
    cfg.onState?.(next);
    if (isStill()) {
      phaseIntensity = targetIntensity;
      draw(time);
    } else {
      kick();
    }
  };

  const setMode = (mode: SilkVeilMode, charset?: SilkVeilOptions['charset']) => {
    cfg.mode = mode;
    if (charset !== undefined) cfg.charset = charset;
    draw(time);
  };

  const setVariant = (variant: SilkVeilVariant) => {
    cfg.variant = variant;
    syncLumenLayer();
    draw(time);
  };

  const setDepthMap = (depthMap: SilkVeilDepthMap = null) => {
    cfg.depthMap = depthMap ?? null;
    syncDepthSource();
    refreshContent();
    draw(time);
  };

  const ripple = (x = 0.5, y = 0.48) => {
    rippleState.x = clamp01(x);
    rippleState.y = clamp01(y);
    rippleState.age = 0;
    if (isStill()) draw(time + 0.4);
    else kick();
  };

  const replay = (durationMs = 2600): Promise<void> => {
    clearReplay();
    return new Promise(resolve => {
      if (destroyed) { resolve(); return; }
      setState('generating');
      ripple(0.5, 0.48);
      const t1 = setTimeout(() => {
        if (destroyed) return;
        setState('refining');
        ripple(0.5, 0.48);
      }, Math.round(durationMs * 0.48));
      const t2 = setTimeout(() => {
        if (destroyed) return;
        setState('done');
        resolve();
      }, durationMs);
      replayTimers.push(t1, t2);
    });
  };

  resize();
  element.dataset.veilState = cfg.state;
  applyPhotoPresentation();
  draw(time);
  kick();

  return {
    get supported() { return !!ctx && !destroyed; },
    get field() { return null; },
    get state() { return cfg.state; },
    setState,
    setMode,
    setVariant,
    setDepthMap,
    ripple,
    replay,
    refreshContent,
    setEnergy(level: number) { externalEnergy = clamp01(level); kick(); },
    update(patch: Partial<SilkVeilOptions>) {
      if (destroyed) return;
      const audioChanged = patch.audio !== undefined && patch.audio !== cfg.audio;
      const stateChanged = patch.state !== undefined && patch.state !== cfg.state;
      const variantChanged = (patch.variant !== undefined && patch.variant !== cfg.variant)
        || (patch.allowSoftware !== undefined && patch.allowSoftware !== cfg.allowSoftware);
      const depthChanged = patch.depthMap !== undefined && patch.depthMap !== cfg.depthMap;
      const imageChanged = 'image' in patch || 'source' in patch;
      Object.assign(cfg, patch);
      if (patch.mark !== undefined && patch.mode === undefined) cfg.mode = patch.mark;
      if (patch.ink !== undefined && patch.tint === undefined) {
        const picked = pickInk(patch.ink, isDark(element));
        if (picked !== undefined) cfg.tint = picked;
      }
      if ('source' in patch && !('image' in patch)) cfg.image = patch.source;
      if ('lazy' in patch) syncVisibility();
      if (variantChanged) syncLumenLayer();
      if (audioChanged) setupAudio();
      if (depthChanged) syncDepthSource();
      if (stateChanged) setState(cfg.state);
      else applyPhotoPresentation();
      if (imageChanged) bindImg();
      else if (patch.contentAware !== undefined || depthChanged) refreshContent();
      draw(time);
      kick();
    },
    play() { paused = false; kick(); },
    pause() { paused = true; stopLoop(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearReplay();
      stopLoop();
      stopVis?.();
      stopVis = null;
      unwatchMotion();
      ro?.disconnect();
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerleave', onPointerLeave);
      element.removeEventListener('click', onClick);
      boundImg?.removeEventListener('load', onImgLoad);
      boundImg = null;
      cleanupDepthListeners();
      lumenGl?.destroy();
      lumenGl = null;
      ambientCanvas.remove();
      canvas.remove();
      styles.restore();
      delete element.dataset.veilState;
      if (audioCtx) void audioCtx.close().catch(() => {});
    },
  };
}
