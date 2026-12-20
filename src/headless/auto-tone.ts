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

// Reusable scratch buffers for toneStats (zero per-call allocation on repeated stills/frames).
const hist256 = new Uint32Array(256);

/** The picture as grey (ITU-R 601 weights, as image libraries convert to grey), area-averaged to 256 px on its long side. */
function grey256(pixels: AsciiPixels): { a: Float32Array; q: Uint8Array; w: number; h: number } {
  const { width, height, data } = pixels, ch = pixels.channels ?? 4;
  const s = 256 / Math.max(width, height);
  const w = Math.max(8, Math.round(width * s)), h = Math.max(8, Math.round(height * s));
  const sx = width / w, sy = height / h;
  const n = w * h;
  const a = new Float32Array(n);
  const q = new Uint8Array(n);

  // Precompute x integration spans and edge fractional weights once (at most 256 entries)
  // so the inner 2M-pixel loop runs without Math.floor / Math.ceil / Math.min / Math.max.
  const xStart = new Int32Array(w);
  const xEnd = new Int32Array(w);
  const wxFirst = new Float64Array(w);
  const wxLast = new Float64Array(w);
  const xSpan = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const x0 = x * sx, x1 = x0 + sx;
    const px0 = Math.floor(x0);
    const px1 = Math.min(width, Math.ceil(x1));
    xStart[x] = px0;
    xEnd[x] = px1;
    if (px1 <= px0 + 1) {
      const ww = Math.min(px0 + 1, x1) - Math.max(px0, x0);
      wxFirst[x] = ww;
      wxLast[x] = 0;
      xSpan[x] = ww;
    } else {
      wxFirst[x] = (px0 + 1) - x0;
      wxLast[x] = x1 - (px1 - 1);
      xSpan[x] = x1 - x0;
    }
  }

  const inv255 = 1 / 255;
  const isMono = ch === 1;
  // Accumulate per-destination-column weighted sums row-by-row so memory reads are strictly sequential along source rows.
  const colAcc = new Float64Array(w);

  for (let y = 0; y < h; y++) {
    const y0 = y * sy, y1 = y0 + sy;
    const py0 = Math.floor(y0);
    const py1 = Math.min(height, Math.ceil(y1));
    const yArea = Math.min(height, y1) - y0;
    colAcc.fill(0);

    for (let py = py0; py < py1; py++) {
      const wy = (py + 1 < y1 ? py + 1 : y1) - (py > y0 ? py : y0);
      const rowOff = py * width * ch;
      if (isMono) {
        for (let x = 0; x < w; x++) {
          const px0 = xStart[x], px1 = xEnd[x];
          let rs = data[rowOff + px0] * wxFirst[x];
          const last = px1 - 1;
          for (let px = px0 + 1; px < last; px++) rs += data[rowOff + px];
          if (last > px0) rs += data[rowOff + last] * wxLast[x];
          colAcc[x] += rs * wy;
        }
      } else {
        for (let x = 0; x < w; x++) {
          const px0 = xStart[x], px1 = xEnd[x];
          const i0 = rowOff + px0 * ch;
          let rs = (data[i0] * 299 + data[i0 + 1] * 587 + data[i0 + 2] * 114) * wxFirst[x];
          const last = px1 - 1;
          let idx = i0 + ch;
          for (let px = px0 + 1; px < last; px++, idx += ch) {
            rs += data[idx] * 299 + data[idx + 1] * 587 + data[idx + 2] * 114;
          }
          if (last > px0) {
            const il = rowOff + last * ch;
            rs += (data[il] * 299 + data[il + 1] * 587 + data[il + 2] * 114) * wxLast[x];
          }
          colAcc[x] += rs * wy * 0.001;
        }
      }
    }

    const dstRow = y * w;
    for (let x = 0; x < w; x++) {
      const area = xSpan[x] * yArea;
      const v = Math.round(colAcc[x] / (area > 1e-9 ? area : 1e-9));
      const vc = v < 0 ? 0 : v > 255 ? 255 : v;
      q[dstRow + x] = vc;
      a[dstRow + x] = vc * inv255;
    }
  }
  return { a, q, w, h };
}

/** The 47 statistics the predictor reads: histogram, percentiles, spread, edges, darkness and lightness, centre weight. */
export function toneStats(pixels: AsciiPixels): Float32Array {
  const { a, q, w, h } = grey256(pixels), n = a.length, out = new Float32Array(47);
  hist256.fill(0);
  const invN = 1 / n;
  const hScale = 4 * invN;
  let mean = 0, dark = 0, light = 0;
  for (let i = 0; i < n; i++) {
    const v = a[i];
    const k = q[i];
    hist256[k]++;
    const bin = (v * 32) | 0;
    out[bin < 31 ? bin : 31] += hScale;
    mean += v;
    if (v < 0.08) dark++;
    if (v > 0.92) light++;
  }
  mean *= invN;

  // Exact O(n + 256) percentiles from the 256-bin histogram (bit-identical to sorting `a`, since `a[i] === q[i] / 255`).
  const inv255 = 1 / 255;
  const atRank = (rank: number) => {
    let acc = 0;
    for (let k = 0; k < 256; k++) {
      acc += hist256[k];
      if (acc > rank) return k * inv255;
    }
    return 1;
  };
  const pct = (p: number) => {
    const x = (p / 100) * (n - 1), i = Math.floor(x), f = x - i;
    const v0 = atRank(i);
    if (f === 0 || i + 1 >= n) return v0;
    return v0 + (atRank(i + 1) - v0) * f;
  };
  const p1 = pct(1), p5 = pct(5), p25 = pct(25), p50 = pct(50), p75 = pct(75), p95 = pct(95), p99 = pct(99);
  out[32] = p1; out[33] = p5; out[34] = p25; out[35] = p50; out[36] = p75; out[37] = p95; out[38] = p99;

  let v = 0;
  for (let i = 0; i < n; i++) { const d = a[i] - mean; v += d * d; }
  let gx = 0, gy = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w - 1; x++) gx += Math.abs(a[row + x + 1] - a[row + x]);
  }
  for (let y = 0; y < h - 1; y++) {
    const row = y * w, next = row + w;
    for (let x = 0; x < w; x++) gy += Math.abs(a[next + x] - a[row + x]);
  }
  let centre = 0, cn = 0;
  const y0 = Math.floor(h / 4), y1 = Math.floor((3 * h) / 4);
  const x0 = Math.floor(w / 4), x1 = Math.floor((3 * w) / 4);
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) { centre += a[row + x]; cn++; }
  }
  out[39] = mean;
  out[40] = Math.sqrt(v * invN);
  out[41] = (gx / (h * (w - 1))) * 8;
  out[42] = (gy / ((h - 1) * w)) * 8;
  out[43] = dark * invN;
  out[44] = light * invN;
  out[45] = centre / (cn > 1 ? cn : 1) - mean;
  out[46] = p99 - p1;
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
    const row = r * inputs;
    for (let c = 0; c < inputs; c++) s += net.w0[row + c] * ((x[c] - net.mu[c]) / net.sd[c]);
    hid[r] = s / (1 + Math.exp(-s));
  }
  let best: number = AUTO_TONE.default, top = -Infinity;
  for (let k = 0; k < grid.length; k++) {
    let s = net.b1[k];
    const row = k * hidden;
    for (let r = 0; r < hidden; r++) s += net.w1[row + r] * hid[r];
    if (s > top) { top = s; best = k; }
  }
  const [contrast, gamma, brightness] = grid[best];
  return { contrast, gamma, brightness };
}
