import type { AsciiPixels } from './grid';
import { AUTO_TONE } from './auto-tone-weights';

/** Tone settings for `toAsciiGrid`, `imageToAsciiGrid` and the GPU converter. */
export interface AutoTone { contrast: number; gamma: number; brightness: number }

const f32 = (b64: string) => {
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(b64), c => c.charCodeAt(0))
    : Uint8Array.from((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64'));
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
};
let net: { mu: Float32Array; sd: Float32Array; w0: Float32Array; b0: Float32Array; w1: Float32Array; b1: Float32Array } | null = null;

/** The picture as grey (ITU-R 601 weights, as image libraries convert to grey), area-averaged to 256 px on its long side. */
function grey256(pixels: AsciiPixels): { a: Float32Array; w: number; h: number } {
  const { width, height, data } = pixels, ch = pixels.channels ?? 4;
  const s = 256 / Math.max(width, height);
  const w = Math.max(8, Math.round(width * s)), h = Math.max(8, Math.round(height * s));
  const sx = width / w, sy = height / h, a = new Float32Array(w * h);
  const lum = (i: number) => (ch === 1 ? data[i] : (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000);
  for (let y = 0; y < h; y++) {
    const y0 = y * sy, y1 = y0 + sy;
    for (let x = 0; x < w; x++) {
      const x0 = x * sx, x1 = x0 + sx;
      let sum = 0, area = 0;
      for (let py = Math.floor(y0); py < Math.ceil(y1) && py < height; py++) {
        const wy = Math.min(py + 1, y1) - Math.max(py, y0);
        for (let px = Math.floor(x0); px < Math.ceil(x1) && px < width; px++) {
          const wx = Math.min(px + 1, x1) - Math.max(px, x0), k = wx * wy;
          sum += lum((py * width + px) * ch) * k; area += k;
        }
      }
      a[y * w + x] = Math.round(sum / Math.max(area, 1e-9)) / 255;
    }
  }
  return { a, w, h };
}

/** The 47 statistics the predictor reads: histogram, percentiles, spread, edges, darkness and lightness, centre weight. */
export function toneStats(pixels: AsciiPixels): Float32Array {
  const { a, w, h } = grey256(pixels), n = a.length, out = new Float32Array(47);
  for (let i = 0; i < n; i++) out[Math.min(31, Math.floor(a[i] * 32))] += 4 / n;
  const sorted = Float32Array.from(a).sort();
  const pct = (q: number) => { const x = (q / 100) * (n - 1), i = Math.floor(x), f = x - i; return sorted[i] + (sorted[Math.min(n - 1, i + 1)] - sorted[i]) * f; };
  const P = [1, 5, 25, 50, 75, 95, 99].map(pct);
  out.set(P, 32);
  let mean = 0; for (let i = 0; i < n; i++) mean += a[i]; mean /= n;
  let v = 0; for (let i = 0; i < n; i++) v += (a[i] - mean) ** 2;
  let gx = 0, gy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) gx += Math.abs(a[y * w + x + 1] - a[y * w + x]);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) gy += Math.abs(a[(y + 1) * w + x] - a[y * w + x]);
  let dark = 0, light = 0; for (let i = 0; i < n; i++) { if (a[i] < 0.08) dark++; if (a[i] > 0.92) light++; }
  let centre = 0, cn = 0;
  for (let y = Math.floor(h / 4); y < Math.floor(3 * h / 4); y++) for (let x = Math.floor(w / 4); x < Math.floor(3 * w / 4); x++) { centre += a[y * w + x]; cn++; }
  out.set([mean, Math.sqrt(v / n), (gx / (h * (w - 1))) * 8, (gy / ((h - 1) * w)) * 8, dark / n, light / n, centre / Math.max(1, cn) - mean, P[6] - P[0]], 39);
  return out;
}

/**
 * Contrast, gamma and brightness for a picture, chosen by a small network trained on Colab: for thousands of photographs it
 * learned which settings render them best with the built-in matcher, scored by the comparison benchmark's measure (SSIM after a
 * viewing-distance blur, close and far). Spread the result into the options: `toAsciiGrid(pixels, { columns, ...autoTone(pixels) })`.
 */
export function autoTone(pixels: AsciiPixels): AutoTone {
  net ??= { mu: f32(AUTO_TONE.mu), sd: f32(AUTO_TONE.sd), w0: f32(AUTO_TONE.w0), b0: f32(AUTO_TONE.b0), w1: f32(AUTO_TONE.w1), b1: f32(AUTO_TONE.b1) };
  const x = toneStats(pixels), { inputs, hidden, grid } = AUTO_TONE, hid = new Float32Array(hidden);
  for (let r = 0; r < hidden; r++) {
    let s = net.b0[r];
    for (let c = 0; c < inputs; c++) s += net.w0[r * inputs + c] * ((x[c] - net.mu[c]) / net.sd[c]);
    hid[r] = s / (1 + Math.exp(-s));
  }
  let best: number = AUTO_TONE.default, top = -Infinity;
  for (let k = 0; k < grid.length; k++) {
    let s = net.b1[k];
    for (let r = 0; r < hidden; r++) s += net.w1[k * hidden + r] * hid[r];
    if (s > top) { top = s; best = k; }
  }
  const [contrast, gamma, brightness] = grid[best];
  return { contrast, gamma, brightness };
}
