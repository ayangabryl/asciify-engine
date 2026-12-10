import { BLUE_NOISE_RANKS, BLUE_NOISE_SIZE } from '../studio/blue-noise';
import { mountFieldInWorker } from './field-offscreen';
import { fieldGlyphPainter, mountGlyphField as mountHere, type GlyphField, type GlyphFieldOptions } from './glyph-field';

let cachedBlueNoise: { size: number; data: Uint8Array } | null = null;
function getFieldBlueNoise() {
  if (!cachedBlueNoise) {
    const data = new Uint8Array(BLUE_NOISE_RANKS.length);
    const inv = 255 / BLUE_NOISE_RANKS.length;
    for (let i = 0; i < BLUE_NOISE_RANKS.length; i++) data[i] = Math.min(255, Math.round((BLUE_NOISE_RANKS[i] + 0.5) * inv));
    cachedBlueNoise = { size: BLUE_NOISE_SIZE, data };
  }
  return cachedBlueNoise;
}
fieldGlyphPainter.blueNoise = getFieldBlueNoise;

/**
 * Mounts a glyph field on `canvas`: on the page, or with `worker: true` in a worker where the browser and the options allow
 * (see `GlyphFieldOptions.worker`).
 */
export function mountGlyphField(canvas: HTMLCanvasElement, options: GlyphFieldOptions = {}): GlyphField {
  if (options.worker) {
    const field = mountFieldInWorker(canvas, options);
    if (field) return field;
  }
  return mountHere(canvas, options);
}
