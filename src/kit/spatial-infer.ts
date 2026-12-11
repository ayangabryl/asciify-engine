/**
 * Pure zero-dependency on-device 3D neural inference (`SpatialUNetV2`, 23.7 KB int8).
 * Predicts monocular 3D depth, 3D surface normals, foreground subject mask, and contour
 * tangent streamlines for ANY RGBA pixel buffer (~3–5 ms on CPU, zero DOM/WebGL imports).
 */
import { SPATIAL_NET_CHANNELS, SPATIAL_NET_LAYERS, SPATIAL_NET_WEIGHTS_B64 } from './spatial-weights';
import { boxBlur1ch, runSpatialUNet, type SpatialUNetBundle } from './micro-net';

export interface SpatialField {
  readonly width: number;
  readonly height: number;
  /** Predicted monocular 3D depth [0..1] (higher = closer foreground). */
  readonly depth: Float32Array;
  /** Predicted 3D surface normal X component [-1..1]. */
  readonly normalX: Float32Array;
  /** Predicted 3D surface normal Y component [-1..1]. */
  readonly normalY: Float32Array;
  /** Predicted foreground subject probability mask [0..1]. */
  readonly subjectMask: Float32Array;
  /** Smooth singularity-free 2D surface flow tangent X (for form-following typography). */
  readonly tangentX: Float32Array;
  /** Smooth singularity-free 2D surface flow tangent Y (for form-following typography). */
  readonly tangentY: Float32Array;
  /** Local directional coherence [0..1] (high along edges/contours, low in flat skies). */
  readonly coherence: Float32Array;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

const SPATIAL_BUNDLE: SpatialUNetBundle = {
  channels: SPATIAL_NET_CHANNELS,
  weightsB64: SPATIAL_NET_WEIGHTS_B64,
  layers: SPATIAL_NET_LAYERS,
};

/**
 * Computes a smooth, singularity-free 2D surface flow tangent field (`tangentX`, `tangentY`, `coherence`)
 * by combining multi-scale luminance structure tensors with 3D surface normal iso-contours.
 */
export function computeTangentField(
  luma: Float32Array,
  normalX: Float32Array,
  normalY: Float32Array,
  width: number,
  height: number,
): { tangentX: Float32Array; tangentY: Float32Array; coherence: Float32Array } {
  const n = width * height;
  const jxx = new Float32Array(n);
  const jyy = new Float32Array(n);
  const jxy = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y + 1 < height ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < width ? x + 1 : width - 1;
      const i = y * width + x;
      const gx = (luma[y * width + xp] - luma[y * width + xm]) * 0.65 - normalX[i] * 0.45;
      const gy = (luma[yp * width + x] - luma[ym * width + x]) * 0.65 - normalY[i] * 0.45;
      jxx[i] = gx * gx;
      jyy[i] = gy * gy;
      jxy[i] = gx * gy;
    }
  }
  const rad = Math.max(1, Math.min(3, Math.floor(Math.min(width, height) / 14)));
  const sxx = boxBlur1ch(jxx, width, height, rad);
  const syy = boxBlur1ch(jyy, width, height, rad);
  const sxy = boxBlur1ch(jxy, width, height, rad);

  const tangentX = new Float32Array(n);
  const tangentY = new Float32Array(n);
  const coherence = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tr = sxx[i] + syy[i];
    const diff = sxx[i] - syy[i];
    const disc = Math.sqrt(Math.max(0, diff * diff + 4 * sxy[i] * sxy[i]));
    const angle = 0.5 * Math.atan2(2 * sxy[i], diff) + Math.PI * 0.5;
    tangentX[i] = Math.cos(angle);
    tangentY[i] = Math.sin(angle);
    coherence[i] = tr > 1e-5 ? clamp01(disc / (tr + 1e-4)) : 0;
  }
  return { tangentX, tangentY, coherence };
}

/**
 * Pure zero-dependency on-device 3D neural inference (`SpatialUNetV2`, 23.7 KB int8).
 * Predicts monocular 3D depth, 3D surface normals, foreground subject mask, and contour
 * tangent streamlines for ANY RGBA pixel buffer in ~3–5 ms on CPU (works in Node, workers, and browsers).
 */
export function inferSpatialField(rgba: Uint8ClampedArray, width: number, height: number): SpatialField {
  const n = width * height;
  const { raw, luma } = runSpatialUNet(SPATIAL_BUNDLE, rgba, width, height);

  const depth = new Float32Array(n);
  const normalX = new Float32Array(n);
  const normalY = new Float32Array(n);
  const subjectMask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    depth[i] = sigmoid(raw[i]);
    normalX[i] = Math.tanh(raw[n + i]);
    normalY[i] = Math.tanh(raw[2 * n + i]);
    subjectMask[i] = sigmoid(raw[3 * n + i]);
  }

  const { tangentX, tangentY, coherence } = computeTangentField(luma, normalX, normalY, width, height);
  return { width, height, depth, normalX, normalY, subjectMask, tangentX, tangentY, coherence };
}
