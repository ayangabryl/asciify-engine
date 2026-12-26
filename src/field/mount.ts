import { mountFieldInWorker } from './field-offscreen';
import { fieldGlyphPainter, mountGlyphField as mountHere, type GlyphField, type GlyphFieldOptions } from './glyph-field';

let cachedBlueNoise: { size: number; data: Uint8Array } | null = null;
let loadingBlueNoise: Promise<{ size: number; data: Uint8Array } | null> | null = null;
const blueNoiseWaiters = new Set<() => void>();

function getFieldBlueNoise(onReady?: () => void) {
  if (cachedBlueNoise) return cachedBlueNoise;
  if (onReady) blueNoiseWaiters.add(onReady);
  if (!loadingBlueNoise) {
    loadingBlueNoise = import('../studio/blue-noise').then(({ BLUE_NOISE_RANKS, BLUE_NOISE_SIZE }) => {
      const data = new Uint8Array(BLUE_NOISE_RANKS.length);
      const inv = 255 / BLUE_NOISE_RANKS.length;
      for (let i = 0; i < BLUE_NOISE_RANKS.length; i++) data[i] = Math.min(255, Math.round((BLUE_NOISE_RANKS[i] + 0.5) * inv));
      cachedBlueNoise = { size: BLUE_NOISE_SIZE, data };
      for (const cb of blueNoiseWaiters) cb();
      blueNoiseWaiters.clear();
      return cachedBlueNoise;
    }, () => {
      blueNoiseWaiters.clear();
      return null;
    });
  }
  return null;
}
fieldGlyphPainter.blueNoise = getFieldBlueNoise;

/**
 * Mounts a glyph field on `canvas`: on the page, or with `worker: true` in a worker where the browser and the options allow
 * (see `GlyphFieldOptions.worker`).
 */
export function mountGlyphField(canvas: HTMLCanvasElement, options: GlyphFieldOptions = {}): GlyphField {
  // Deterministic clock rendering needs synchronous main-thread painting; never offload to a worker.
  if (options.worker && options.time === undefined && options.frame === undefined) {
    const field = mountFieldInWorker(canvas, options);
    if (field) return field;
  }
  return mountHere(canvas, options);
}
