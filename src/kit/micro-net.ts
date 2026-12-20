/**
 * Shared zero-dependency on-device PyramidMicroNet and SpatialUNetV2 runner.
 * Used by:
 *   - `SpatialUNetV2` (`spatial-infer.ts`) — monocular 3D depth, normals, subject mask
 *   - `MotionPriorNet` (`living-still.ts`) — semantic fluid/wind motion mask + Eulerian tangent flow
 *   - `MaterialArtNet` (`material-art.ts`) — 5-class semantic visual material segmentation
 */

export interface MicroNetLayerSpec {
  readonly name: string;
  readonly shape: readonly number[];
  readonly dilation: number;
  readonly groups?: number;
  readonly scale: readonly number[];
  readonly bias: readonly number[];
}

export interface MicroNetBundle {
  readonly ch: number;
  readonly weightsB64: string;
  readonly layers: readonly MicroNetLayerSpec[];
}

export interface SpatialUNetBundle {
  readonly channels: readonly [number, number, number];
  readonly weightsB64: string;
  readonly layers: readonly MicroNetLayerSpec[];
}

interface DecodedLayer {
  readonly spec: MicroNetLayerSpec;
  readonly weights: Float32Array;
  readonly bias: Float32Array;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function decodeBase64Int8(b64: string): Int8Array {
  let u8: Uint8Array;
  if (typeof atob === 'function') {
    const bin = atob(b64);
    u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  } else {
    const buf = (globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64');
    u8 = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  return new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength);
}

export function decodeBase64Uint8(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  const buf = (globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

const decodedCache = new WeakMap<MicroNetBundle | SpatialUNetBundle, Record<string, DecodedLayer>>();

function getDecodedBundle(bundle: MicroNetBundle | SpatialUNetBundle): Record<string, DecodedLayer> {
  const hit = decodedCache.get(bundle);
  if (hit) return hit;
  const qAll = decodeBase64Int8(bundle.weightsB64);
  const out: Record<string, DecodedLayer> = {};
  let offset = 0;
  for (const spec of bundle.layers) {
    const outC = spec.shape[0];
    let perOut = 1;
    for (let i = 1; i < spec.shape.length; i++) perOut *= spec.shape[i];
    const total = outC * perOut;
    const weights = new Float32Array(total);
    for (let oc = 0; oc < outC; oc++) {
      const sc = spec.scale[oc];
      const base = oc * perOut;
      for (let k = 0; k < perOut; k++) {
        weights[base + k] = qAll[offset + base + k] * sc;
      }
    }
    offset += total;
    out[spec.name] = { spec, weights, bias: Float32Array.from(spec.bias) };
  }
  decodedCache.set(bundle, out);
  return out;
}

// Reusable scratch buffers for boxBlur1ch (row-major sliding window: O(w*h) regardless of radius).
let blurTmp = new Float32Array(0);
let blurColSum = new Float32Array(0);
export function boxBlur1ch(src: Float32Array, w: number, h: number, radius: number, dest?: Float32Array): Float32Array {
  const n = w * h;
  if (blurTmp.length < n) blurTmp = new Float32Array(n);
  if (blurColSum.length < w) blurColSum = new Float32Array(w);
  const tmp = blurTmp;
  const out = dest && dest.length >= n ? dest : new Float32Array(n);

  // Horizontal sliding window
  const diam = radius * 2 + 1;
  const invDiam = 1 / diam;
  const xMidEnd = w - radius;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    const initEnd = radius < w ? radius : w - 1;
    for (let k = 0; k <= initEnd; k++) sum += src[row + k];
    // Left border (x = 0 .. min(radius, w-1))
    const leftStop = radius + 1 < w ? radius + 1 : w;
    for (let x = 0; x < leftStop; x++) {
      if (x > 0 && x + radius < w) sum += src[row + x + radius];
      const count = (x + radius < w ? x + radius : w - 1) + 1;
      tmp[row + x] = sum / count;
    }
    // Interior (full window width = diam)
    for (let x = leftStop; x < xMidEnd; x++) {
      sum += src[row + x + radius] - src[row + x - radius - 1];
      tmp[row + x] = sum * invDiam;
    }
    // Right border
    for (let x = xMidEnd > leftStop ? xMidEnd : leftStop; x < w; x++) {
      if (x - radius - 1 >= 0) sum -= src[row + x - radius - 1];
      const x0 = x - radius > 0 ? x - radius : 0;
      tmp[row + x] = sum / (w - x0);
    }
  }

  // Row-major vertical sliding window (zero column-stride cache misses).
  const colSum = blurColSum;
  colSum.fill(0, 0, w);
  const yInitEnd = radius < h ? radius : h - 1;
  for (let ky = 0; ky <= yInitEnd; ky++) {
    const row = ky * w;
    for (let x = 0; x < w; x++) colSum[x] += tmp[row + x];
  }
  const yMidEnd = h - radius;
  const topStop = radius + 1 < h ? radius + 1 : h;
  for (let y = 0; y < topStop; y++) {
    if (y > 0 && y + radius < h) {
      const addRow = (y + radius) * w;
      for (let x = 0; x < w; x++) colSum[x] += tmp[addRow + x];
    }
    const invCnt = 1 / ((y + radius < h ? y + radius : h - 1) + 1);
    const dst = y * w;
    for (let x = 0; x < w; x++) out[dst + x] = colSum[x] * invCnt;
  }
  for (let y = topStop; y < yMidEnd; y++) {
    const addRow = (y + radius) * w;
    const subRow = (y - radius - 1) * w;
    const dst = y * w;
    for (let x = 0; x < w; x++) {
      const s = colSum[x] + tmp[addRow + x] - tmp[subRow + x];
      colSum[x] = s;
      out[dst + x] = s * invDiam;
    }
  }
  for (let y = yMidEnd > topStop ? yMidEnd : topStop; y < h; y++) {
    if (y - radius - 1 >= 0) {
      const subRow = (y - radius - 1) * w;
      for (let x = 0; x < w; x++) colSum[x] -= tmp[subRow + x];
    }
    const y0 = y - radius > 0 ? y - radius : 0;
    const invCnt = 1 / (h - y0);
    const dst = y * w;
    for (let x = 0; x < w; x++) out[dst + x] = colSum[x] * invCnt;
  }
  return out;
}

/** Extracts the exact 12 physical features matching our Colab GPU PyTorch trainer in planar CHW layout. */
export function extractFeatures12(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const n = w * h;
  const feat = new Float32Array(12 * n);
  const rCh = feat.subarray(0, n);
  const gCh = feat.subarray(n, 2 * n);
  const bCh = feat.subarray(2 * n, 3 * n);
  const luma = feat.subarray(3 * n, 4 * n);
  const fgDist = feat.subarray(4 * n, 5 * n);

  const band = Math.max(1, Math.min(4, Math.floor(Math.min(w, h) / 8)));
  let topR = 0, topG = 0, topB = 0, topN = 0;
  let sideR = 0, sideG = 0, sideB = 0, sideN = 0;
  const inv255 = 1 / 255;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const inTop = y < band;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const p4 = i * 4;
      const r = (rgba[p4] ?? 0) * inv255;
      const g = (rgba[p4 + 1] ?? 0) * inv255;
      const b = (rgba[p4 + 2] ?? 0) * inv255;
      rCh[i] = r; gCh[i] = g; bCh[i] = b;
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (inTop) { topR += r; topG += g; topB += b; topN++; }
      if (x < band || x >= w - band) { sideR += r; sideG += g; sideB += b; sideN++; }
    }
  }
  const bgR = 0.55 * (topR / Math.max(1, topN)) + 0.45 * (sideR / Math.max(1, sideN));
  const bgG = 0.55 * (topG / Math.max(1, topN)) + 0.45 * (sideG / Math.max(1, sideN));
  const bgB = 0.55 * (topB / Math.max(1, topN)) + 0.45 * (sideB / Math.max(1, sideN));

  for (let i = 0; i < n; i++) {
    const dr = rCh[i] - bgR, dg = gCh[i] - bgG, db = bCh[i] - bgB;
    fgDist[i] = clamp01(Math.sqrt(0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db + 1e-6) * 1.45);
  }
  const rSm = Math.max(1, Math.min(4, Math.floor(Math.min(w, h) / 10)));
  boxBlur1ch(fgDist, w, h, rSm, feat.subarray(5 * n, 6 * n));

  const lFine = boxBlur1ch(luma, w, h, 1);
  const lMid = boxBlur1ch(luma, w, h, Math.max(1, Math.min(3, Math.floor(Math.min(w, h) / 14))));
  const lCoarse = boxBlur1ch(luma, w, h, Math.max(2, Math.min(7, Math.floor(Math.min(w, h) / 7))));
  const dogRaw = lFine; // reuse buffer
  for (let i = 0; i < n; i++) dogRaw[i] = Math.abs(luma[i] - lMid[i]) + 0.6 * Math.abs(lFine[i] - lCoarse[i]);
  const dogCh = feat.subarray(6 * n, 7 * n);
  boxBlur1ch(dogRaw, w, h, rSm, dogCh);
  for (let i = 0; i < n; i++) dogCh[i] = clamp01(dogCh[i] * 4.5);

  const gxCh = feat.subarray(7 * n, 8 * n);
  const gyCh = feat.subarray(8 * n, 9 * n);
  const xsCh = feat.subarray(9 * n, 10 * n);
  const ysCh = feat.subarray(10 * n, 11 * n);
  const ctrCh = feat.subarray(11 * n, 12 * n);
  const invW1 = w > 1 ? 1 / (w - 1) : 0;
  const invH1 = h > 1 ? 1 / (h - 1) : 0;

  for (let y = 0; y < h; y++) {
    const ym = (y > 0 ? y - 1 : 0) * w;
    const y0 = y * w;
    const yp = (y + 1 < h ? y + 1 : h - 1) * w;
    const ny = h > 1 ? y * invH1 : 0.5;
    const cy = (ny - 0.52) / 0.52;
    const cy2 = cy * cy;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < w ? x + 1 : w - 1;
      const i = y0 + x;
      const tl = luma[ym + xm], tc = luma[ym + x], tr = luma[ym + xp];
      const ml = luma[y0 + xm], mr = luma[y0 + xp];
      const bl = luma[yp + xm], bc = luma[yp + x], br = luma[yp + xp];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) * 0.5;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) * 0.5;
      gxCh[i] = gx < -1 ? -1 : gx > 1 ? 1 : gx;
      gyCh[i] = gy < -1 ? -1 : gy > 1 ? 1 : gy;
      const nx = w > 1 ? x * invW1 : 0.5;
      xsCh[i] = nx;
      ysCh[i] = ny;
      const cx = (nx - 0.5) / 0.48;
      ctrCh[i] = Math.exp(-(cx * cx + cy2));
    }
  }
  return feat;
}

/**
 * 4-output-channel × 4-input-channel tiled 1x1 convolution, optionally fused with residual addition and hardswish activation.
 * Reusing each loaded input vector across 4 output channels cuts memory loads by 4× and halves total latency.
 */
function conv1x1Into(
  input: Float32Array, inC: number, outC: number, n: number,
  layer: DecodedLayer, out: Float32Array,
  res: Float32Array | null, act: boolean,
): Float32Array {
  const w = layer.weights;
  const b = layer.bias;
  const inC4 = inC & ~3;
  const outC4 = outC & ~3;
  const inv6 = 1 / 6;

  let oc = 0;
  for (; oc < outC4; oc += 4) {
    const oo0 = oc * n, oo1 = oo0 + n, oo2 = oo1 + n, oo3 = oo2 + n;
    const wo0 = oc * inC, wo1 = wo0 + inC, wo2 = wo1 + inC, wo3 = wo2 + inC;
    const b0 = b[oc], b1 = b[oc + 1], b2 = b[oc + 2], b3 = b[oc + 3];
    if (res) {
      for (let i = 0; i < n; i++) {
        out[oo0 + i] = b0 + res[oo0 + i];
        out[oo1 + i] = b1 + res[oo1 + i];
        out[oo2 + i] = b2 + res[oo2 + i];
        out[oo3 + i] = b3 + res[oo3 + i];
      }
    } else {
      out.fill(b0, oo0, oo1);
      out.fill(b1, oo1, oo2);
      out.fill(b2, oo2, oo3);
      out.fill(b3, oo3, oo3 + n);
    }
    let ic = 0;
    for (; ic < inC4; ic += 4) {
      const i0 = ic * n, i1 = i0 + n, i2 = i1 + n, i3 = i2 + n;
      const a0 = w[wo0 + ic], a1 = w[wo0 + ic + 1], a2 = w[wo0 + ic + 2], a3 = w[wo0 + ic + 3];
      const c0 = w[wo1 + ic], c1 = w[wo1 + ic + 1], c2 = w[wo1 + ic + 2], c3 = w[wo1 + ic + 3];
      const d0 = w[wo2 + ic], d1 = w[wo2 + ic + 1], d2 = w[wo2 + ic + 2], d3 = w[wo2 + ic + 3];
      const e0 = w[wo3 + ic], e1 = w[wo3 + ic + 1], e2 = w[wo3 + ic + 2], e3 = w[wo3 + ic + 3];
      for (let i = 0; i < n; i++) {
        const x0 = input[i0 + i], x1 = input[i1 + i], x2 = input[i2 + i], x3 = input[i3 + i];
        out[oo0 + i] += x0 * a0 + x1 * a1 + x2 * a2 + x3 * a3;
        out[oo1 + i] += x0 * c0 + x1 * c1 + x2 * c2 + x3 * c3;
        out[oo2 + i] += x0 * d0 + x1 * d1 + x2 * d2 + x3 * d3;
        out[oo3 + i] += x0 * e0 + x1 * e1 + x2 * e2 + x3 * e3;
      }
    }
    for (; ic < inC; ic++) {
      const inOff = ic * n;
      const a0 = w[wo0 + ic], c0 = w[wo1 + ic], d0 = w[wo2 + ic], e0 = w[wo3 + ic];
      for (let i = 0; i < n; i++) {
        const xv = input[inOff + i];
        out[oo0 + i] += xv * a0;
        out[oo1 + i] += xv * c0;
        out[oo2 + i] += xv * d0;
        out[oo3 + i] += xv * e0;
      }
    }
    if (act) {
      const end = oo3 + n;
      for (let i = oo0; i < end; i++) {
        const v = out[i];
        out[i] = v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) * inv6;
      }
    }
  }
  for (; oc < outC; oc++) {
    const outOff = oc * n;
    const wOff = oc * inC;
    const bv = b[oc];
    if (res) {
      for (let i = 0; i < n; i++) out[outOff + i] = bv + res[outOff + i];
    } else {
      out.fill(bv, outOff, outOff + n);
    }
    let ic = 0;
    for (; ic < inC4; ic += 4) {
      const w0 = w[wOff + ic], w1 = w[wOff + ic + 1], w2 = w[wOff + ic + 2], w3 = w[wOff + ic + 3];
      const i0 = ic * n, i1 = i0 + n, i2 = i1 + n, i3 = i2 + n;
      for (let i = 0; i < n; i++) {
        out[outOff + i] += input[i0 + i] * w0 + input[i1 + i] * w1 + input[i2 + i] * w2 + input[i3 + i] * w3;
      }
    }
    for (; ic < inC; ic++) {
      const wv = w[wOff + ic];
      const inOff = ic * n;
      for (let i = 0; i < n; i++) out[outOff + i] += input[inOff + i] * wv;
    }
    if (act) {
      for (let i = 0; i < n; i++) {
        const v = out[outOff + i];
        out[outOff + i] = v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) * inv6;
      }
    }
  }
  return out;
}

/**
 * Depthwise 3x3 dilated convolution + hardswish, split into a branchless interior loop (~85-95% of pixels)
 * and border loops, eliminating 10 branches per interior pixel.
 */
function dwConv3x3Into(input: Float32Array, ch: number, w: number, h: number, layer: DecodedLayer, out: Float32Array): Float32Array {
  const n = w * h;
  const dil = layer.spec.dilation;
  const wt = layer.weights;
  const b = layer.bias;
  const yStart = dil < h ? dil : h;
  const yEnd = h - dil > yStart ? h - dil : yStart;
  const xStart = dil < w ? dil : w;
  const xEnd = w - dil > xStart ? w - dil : xStart;
  const inv6 = 1 / 6;

  for (let c = 0; c < ch; c++) {
    const cOff = c * n;
    const kOff = c * 9;
    const k0 = wt[kOff], k1 = wt[kOff + 1], k2 = wt[kOff + 2];
    const k3 = wt[kOff + 3], k4 = wt[kOff + 4], k5 = wt[kOff + 5];
    const k6 = wt[kOff + 6], k7 = wt[kOff + 7], k8 = wt[kOff + 8];
    const bv = b[c];

    // Helper for boundary pixels
    const doRowBorder = (y: number, x0Loop: number, x1Loop: number) => {
      const y0 = y - dil, y2 = y + dil;
      const r0 = y0 >= 0 ? cOff + y0 * w : -1;
      const r1 = cOff + y * w;
      const r2 = y2 < h ? cOff + y2 * w : -1;
      for (let x = x0Loop; x < x1Loop; x++) {
        const x0 = x - dil, x2 = x + dil;
        let s = bv;
        if (r0 >= 0) {
          if (x0 >= 0) s += input[r0 + x0] * k0;
          s += input[r0 + x] * k1;
          if (x2 < w) s += input[r0 + x2] * k2;
        }
        if (x0 >= 0) s += input[r1 + x0] * k3;
        s += input[r1 + x] * k4;
        if (x2 < w) s += input[r1 + x2] * k5;
        if (r2 >= 0) {
          if (x0 >= 0) s += input[r2 + x0] * k6;
          s += input[r2 + x] * k7;
          if (x2 < w) s += input[r2 + x2] * k8;
        }
        out[r1 + x] = s <= -3 ? 0 : s >= 3 ? s : s * (s + 3) * inv6;
      }
    };

    for (let y = 0; y < yStart; y++) doRowBorder(y, 0, w);
    for (let y = yStart; y < yEnd; y++) {
      doRowBorder(y, 0, xStart);
      const r0 = cOff + (y - dil) * w;
      const r1 = cOff + y * w;
      const r2 = cOff + (y + dil) * w;
      for (let x = xStart; x < xEnd; x++) {
        const s = bv
          + input[r0 + x - dil] * k0 + input[r0 + x] * k1 + input[r0 + x + dil] * k2
          + input[r1 + x - dil] * k3 + input[r1 + x] * k4 + input[r1 + x + dil] * k5
          + input[r2 + x - dil] * k6 + input[r2 + x] * k7 + input[r2 + x + dil] * k8;
        out[r1 + x] = s <= -3 ? 0 : s >= 3 ? s : s * (s + 3) * inv6;
      }
      doRowBorder(y, xEnd, w);
    }
    for (let y = yEnd; y < h; y++) doRowBorder(y, 0, w);
  }
  return out;
}

function avgPool4(input: Float32Array, ch: number, w: number, h: number): { data: Float32Array; gw: number; gh: number } {
  const gw = Math.max(2, Math.floor(w / 4));
  const gh = Math.max(2, Math.floor(h / 4));
  const gn = gw * gh;
  const n = w * h;
  const out = new Float32Array(ch * gn);
  for (let c = 0; c < ch; c++) {
    const inOff = c * n;
    const outOff = c * gn;
    for (let gy = 0; gy < gh; gy++) {
      const y0 = gy * 4;
      const y1 = Math.min(h, y0 + 4);
      for (let gx = 0; gx < gw; gx++) {
        const x0 = gx * 4;
        const x1 = Math.min(w, x0 + 4);
        let s = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          const row = inOff + y * w;
          for (let x = x0; x < x1; x++) { s += input[row + x]; cnt++; }
        }
        out[outOff + gy * gw + gx] = s / Math.max(1, cnt);
      }
    }
  }
  return { data: out, gw, gh };
}

function bilinearUpsampleInto(input: Float32Array, ch: number, sw: number, sh: number, dw: number, dh: number, out: Float32Array, outStart = 0): Float32Array {
  const sn = sw * sh;
  const dn = dw * dh;
  // Precompute x interpolation coordinates once (instead of dh * dw times).
  const x0s = new Int32Array(dw), x1s = new Int32Array(dw);
  const txs = new Float32Array(dw);
  for (let x = 0; x < dw; x++) {
    const fx = ((x + 0.5) * sw) / dw - 0.5;
    const x0 = fx < 0 ? 0 : fx >= sw - 1 ? sw - 1 : Math.floor(fx);
    x0s[x] = x0;
    x1s[x] = x0 + 1 < sw ? x0 + 1 : sw - 1;
    const tx = fx - x0;
    txs[x] = tx < 0 ? 0 : tx > 1 ? 1 : tx;
  }
  const y0s = new Int32Array(dh), y1s = new Int32Array(dh);
  const tys = new Float32Array(dh);
  for (let y = 0; y < dh; y++) {
    const fy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = fy < 0 ? 0 : fy >= sh - 1 ? sh - 1 : Math.floor(fy);
    y0s[y] = y0 * sw;
    y1s[y] = (y0 + 1 < sh ? y0 + 1 : sh - 1) * sw;
    const ty = fy - y0;
    tys[y] = ty < 0 ? 0 : ty > 1 ? 1 : ty;
  }
  for (let c = 0; c < ch; c++) {
    const sOff = c * sn;
    const dOff = outStart + c * dn;
    for (let y = 0; y < dh; y++) {
      const r0 = sOff + y0s[y], r1 = sOff + y1s[y];
      const ty = tys[y], ity = 1 - ty;
      const dstRow = dOff + y * dw;
      for (let x = 0; x < dw; x++) {
        const x0 = x0s[x], x1 = x1s[x];
        const tx = txs[x], itx = 1 - tx;
        const top = input[r0 + x0] * itx + input[r0 + x1] * tx;
        const bot = input[r1 + x0] * itx + input[r1 + x1] * tx;
        out[dstRow + x] = top * ity + bot * ty;
      }
    }
  }
  return out;
}

function runDWResInto(
  input: Float32Array, ch: number, w: number, h: number,
  dw: DecodedLayer, pw: DecodedLayer,
  dwScratch: Float32Array, out: Float32Array,
): Float32Array {
  dwConv3x3Into(input, ch, w, h, dw, dwScratch);
  return conv1x1Into(dwScratch, ch, ch, w * h, pw, out, input, true);
}

/**
 * Runs a full quantized `PyramidMicroNet` forward pass over `rgba` (width × height) and returns
 * `{ raw, feat }` where `raw` has shape `[outCh, width * height]` in planar CHW layout.
 */
export function runPyramidMicroNet(
  bundle: MicroNetBundle,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { raw: Float32Array; feat: Float32Array; outCh: number } {
  const n = width * height;
  const ch = bundle.ch;
  const layers = getDecodedBundle(bundle);
  const feat = extractFeatures12(rgba, width, height);

  const bufA = new Float32Array(ch * n);
  const bufB = new Float32Array(ch * n);
  const dwBuf = new Float32Array(ch * n);

  conv1x1Into(feat, 12, ch, n, layers.stem, bufA, null, true);
  runDWResInto(bufA, ch, width, height, layers.b1_dw, layers.b1_pw, dwBuf, bufB);
  runDWResInto(bufB, ch, width, height, layers.b2_dw, layers.b2_pw, dwBuf, bufA);
  runDWResInto(bufA, ch, width, height, layers.b3_dw, layers.b3_pw, dwBuf, bufB);

  const { data: g0, gw, gh } = avgPool4(bufB, ch, width, height);
  const gn = gw * gh;
  const gA = new Float32Array(ch * gn);
  const gB = new Float32Array(ch * gn);
  const gDw = new Float32Array(ch * gn);
  runDWResInto(g0, ch, gw, gh, layers.ctx_dw1, layers.ctx_pw1, gDw, gA);
  runDWResInto(gA, ch, gw, gh, layers.ctx_dw2, layers.ctx_pw2, gDw, gB);

  const cat = new Float32Array(2 * ch * n);
  cat.set(bufB, 0);
  bilinearUpsampleInto(gB, ch, gw, gh, width, height, cat, ch * n);
  conv1x1Into(cat, 2 * ch, ch, n, layers.fuse, bufA, null, true);
  runDWResInto(bufA, ch, width, height, layers.b4_dw, layers.b4_pw, dwBuf, bufB);

  const outCh = layers.head.spec.shape[0];
  const raw = new Float32Array(outCh * n);
  conv1x1Into(bufB, ch, outCh, n, layers.head, raw, null, false);
  return { raw, feat, outCh };
}

/**
 * Extracts the exact 16 physical features matching our Colab GPU `SpatialUNetV2` trainer
 * in planar CHW layout.
 */
export function extractFeatures16(rgba: Uint8ClampedArray, w: number, h: number, dest?: Float32Array): Float32Array {
  const n = w * h;
  const feat = dest && dest.length >= 16 * n ? dest : new Float32Array(16 * n);
  const rCh = feat.subarray(0, n);
  const gCh = feat.subarray(n, 2 * n);
  const bCh = feat.subarray(2 * n, 3 * n);
  const luma = feat.subarray(3 * n, 4 * n);
  const oppA = feat.subarray(4 * n, 5 * n);
  const oppB = feat.subarray(5 * n, 6 * n);
  const fgDist = feat.subarray(6 * n, 7 * n);

  const band = Math.max(1, Math.min(4, Math.floor(Math.min(w, h) / 8)));
  let topR = 0, topG = 0, topB = 0, topN = 0;
  let sideR = 0, sideG = 0, sideB = 0, sideN = 0;
  const inv255 = 1 / 255;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const inTop = y < band;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const p4 = i * 4;
      const r = (rgba[p4] ?? 0) * inv255;
      const g = (rgba[p4 + 1] ?? 0) * inv255;
      const b = (rgba[p4 + 2] ?? 0) * inv255;
      rCh[i] = r; gCh[i] = g; bCh[i] = b;
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      oppA[i] = r - g;
      oppB[i] = 0.5 * (r + g) - b;
      if (inTop) { topR += r; topG += g; topB += b; topN++; }
      if (x < band || x >= w - band) { sideR += r; sideG += g; sideB += b; sideN++; }
    }
  }
  const bgR = 0.55 * (topR / Math.max(1, topN)) + 0.45 * (sideR / Math.max(1, sideN));
  const bgG = 0.55 * (topG / Math.max(1, topN)) + 0.45 * (sideG / Math.max(1, sideN));
  const bgB = 0.55 * (topB / Math.max(1, topN)) + 0.45 * (sideB / Math.max(1, sideN));

  for (let i = 0; i < n; i++) {
    const dr = rCh[i] - bgR, dg = gCh[i] - bgG, db = bCh[i] - bgB;
    fgDist[i] = clamp01(Math.sqrt(0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db + 1e-6) * 1.45);
  }
  const rSm = Math.max(1, Math.min(4, Math.floor(Math.min(w, h) / 10)));
  const rMid = Math.max(1, Math.min(3, Math.floor(Math.min(w, h) / 14)));
  const rCoarse = Math.max(2, Math.min(7, Math.floor(Math.min(w, h) / 7)));
  boxBlur1ch(fgDist, w, h, rSm, feat.subarray(7 * n, 8 * n));

  const lFine = boxBlur1ch(luma, w, h, 1);
  const lMid = boxBlur1ch(luma, w, h, rMid);
  const lCoarse = boxBlur1ch(luma, w, h, rCoarse);
  for (let i = 0; i < n; i++) {
    const lf = lFine[i], lm = lMid[i], lc = lCoarse[i];
    lFine[i] = Math.abs(luma[i] - lm) + 0.6 * Math.abs(lf - lc);
    lMid[i] = Math.abs(lm - lc);
  }
  const dogFCh = feat.subarray(8 * n, 9 * n);
  const dogCCh = feat.subarray(9 * n, 10 * n);
  boxBlur1ch(lFine, w, h, rSm, dogFCh);
  boxBlur1ch(lMid, w, h, rSm, dogCCh);
  for (let i = 0; i < n; i++) {
    dogFCh[i] = clamp01(dogFCh[i] * 4.5);
    dogCCh[i] = clamp01(dogCCh[i] * 5.0);
  }

  const gxCh = feat.subarray(10 * n, 11 * n);
  const gyCh = feat.subarray(11 * n, 12 * n);
  const edgeCh = feat.subarray(12 * n, 13 * n);
  const xsCh = feat.subarray(13 * n, 14 * n);
  const ysCh = feat.subarray(14 * n, 15 * n);
  const ctrCh = feat.subarray(15 * n, 16 * n);
  const invW1 = w > 1 ? 1 / (w - 1) : 0;
  const invH1 = h > 1 ? 1 / (h - 1) : 0;

  for (let y = 0; y < h; y++) {
    const ym = (y > 0 ? y - 1 : 0) * w;
    const y0 = y * w;
    const yp = (y + 1 < h ? y + 1 : h - 1) * w;
    const ny = h > 1 ? y * invH1 : 0.5;
    const cy = (ny - 0.52) / 0.52;
    const cy2 = cy * cy;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < w ? x + 1 : w - 1;
      const i = y0 + x;
      const tl = luma[ym + xm], tc = luma[ym + x], tr = luma[ym + xp];
      const ml = luma[y0 + xm], mr = luma[y0 + xp];
      const bl = luma[yp + xm], bc = luma[yp + x], br = luma[yp + xp];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) * 0.5;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) * 0.5;
      const gxc = gx < -1 ? -1 : gx > 1 ? 1 : gx;
      const gyc = gy < -1 ? -1 : gy > 1 ? 1 : gy;
      gxCh[i] = gxc;
      gyCh[i] = gyc;
      edgeCh[i] = clamp01(Math.sqrt(gxc * gxc + gyc * gyc + 1e-6) * 1.6);
      const nx = w > 1 ? x * invW1 : 0.5;
      xsCh[i] = nx;
      ysCh[i] = ny;
      const cx = (nx - 0.5) / 0.48;
      ctrCh[i] = Math.exp(-(cx * cx + cy2));
    }
  }
  return feat;
}

function avgPool2Into(input: Float32Array, ch: number, w: number, h: number, out: Float32Array): { gw: number; gh: number } {
  const gw = Math.max(1, w >> 1);
  const gh = Math.max(1, h >> 1);
  const gn = gw * gh;
  const n = w * h;
  const maxY = h - 1, maxX = w - 1;
  for (let c = 0; c < ch; c++) {
    const inOff = c * n;
    const outOff = c * gn;
    for (let gy = 0; gy < gh; gy++) {
      const y0 = gy << 1;
      const y1 = y0 + 1 < h ? y0 + 1 : maxY;
      const r0 = inOff + y0 * w, r1 = inOff + y1 * w;
      const dst = outOff + gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const x0 = gx << 1;
        const x1 = x0 + 1 < w ? x0 + 1 : maxX;
        out[dst + gx] = 0.25 * (input[r0 + x0] + input[r0 + x1] + input[r1 + x0] + input[r1 + x1]);
      }
    }
  }
  return { gw, gh };
}

function applyGlobalContextInPlace(input: Float32Array, ch: number, n: number, layer: DecodedLayer): void {
  const gap = new Float32Array(ch);
  const invN = 1 / Math.max(1, n);
  for (let c = 0; c < ch; c++) {
    let s = 0;
    const off = c * n;
    for (let i = 0; i < n; i++) s += input[off + i];
    gap[c] = s * invN;
  }
  const w = layer.weights;
  const b = layer.bias;
  for (let oc = 0; oc < ch; oc++) {
    let z = b[oc];
    const wOff = oc * ch;
    for (let ic = 0; ic < ch; ic++) z += gap[ic] * w[wOff + ic];
    const gate = 1 / (1 + Math.exp(-z));
    const off = oc * n;
    for (let i = 0; i < n; i++) input[off + i] *= gate;
  }
}

// Reusable SpatialUNetV2 scratch arena (zero TypedArray allocations on repeated frames of the same size).
interface UNetArena {
  key: string;
  feat: Float32Array;
  s1a: Float32Array; s1b: Float32Array; dw1: Float32Array;
  p2: Float32Array; s2a: Float32Array; s2b: Float32Array; dw2: Float32Array;
  p3: Float32Array; s3a: Float32Array; s3b: Float32Array; dw3: Float32Array;
  cat2: Float32Array; cat1: Float32Array;
}
let unetArena: UNetArena | null = null;
function getUNetArena(w: number, h: number, c1: number, c2: number, c3: number): UNetArena {
  const key = `${w}x${h}:${c1}:${c2}:${c3}`;
  if (unetArena && unetArena.key === key) return unetArena;
  const n1 = w * h;
  const gw2 = Math.max(1, w >> 1), gh2 = Math.max(1, h >> 1), n2 = gw2 * gh2;
  const gw3 = Math.max(1, gw2 >> 1), gh3 = Math.max(1, gh2 >> 1), n3 = gw3 * gh3;
  unetArena = {
    key,
    feat: new Float32Array(16 * n1),
    s1a: new Float32Array(c1 * n1), s1b: new Float32Array(c1 * n1), dw1: new Float32Array(c1 * n1),
    p2: new Float32Array(c1 * n2), s2a: new Float32Array(c2 * n2), s2b: new Float32Array(c2 * n2), dw2: new Float32Array(c2 * n2),
    p3: new Float32Array(c2 * n3), s3a: new Float32Array(c3 * n3), s3b: new Float32Array(c3 * n3), dw3: new Float32Array(c3 * n3),
    cat2: new Float32Array((c3 + c2) * n2),
    cat1: new Float32Array((c2 + c1) * n1),
  };
  return unetArena;
}

/**
 * Runs our 3-scale int8-quantized `SpatialUNetV2` encoder-decoder with global scene context
 * and returns `{ raw, luma, outCh }`.
 */
export function runSpatialUNet(
  bundle: SpatialUNetBundle,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { raw: Float32Array; luma: Float32Array; outCh: number } {
  const [c1, c2, c3] = bundle.channels;
  const n1 = width * height;
  const layers = getDecodedBundle(bundle);
  const a = getUNetArena(width, height, c1, c2, c3);
  extractFeatures16(rgba, width, height, a.feat);

  // Scale 1 (1x): stem -> e1a -> e1b (skip kept in s1a)
  conv1x1Into(a.feat, 16, c1, n1, layers.stem, a.s1a, null, true);
  runDWResInto(a.s1a, c1, width, height, layers.e1a_dw, layers.e1a_pw, a.dw1, a.s1b);
  runDWResInto(a.s1b, c1, width, height, layers.e1b_dw, layers.e1b_pw, a.dw1, a.s1a);

  // Scale 2 (1/2x): skip kept in s2a
  const { gw: gw2, gh: gh2 } = avgPool2Into(a.s1a, c1, width, height, a.p2);
  const n2 = gw2 * gh2;
  conv1x1Into(a.p2, c1, c2, n2, layers.e2_in, a.s2a, null, true);
  runDWResInto(a.s2a, c2, gw2, gh2, layers.e2a_dw, layers.e2a_pw, a.dw2, a.s2b);
  runDWResInto(a.s2b, c2, gw2, gh2, layers.e2b_dw, layers.e2b_pw, a.dw2, a.s2a);

  // Scale 3 (1/4x + Global Scene Context)
  const { gw: gw3, gh: gh3 } = avgPool2Into(a.s2a, c2, gw2, gh2, a.p3);
  const n3 = gw3 * gh3;
  conv1x1Into(a.p3, c2, c3, n3, layers.e3_in, a.s3a, null, true);
  runDWResInto(a.s3a, c3, gw3, gh3, layers.e3a_dw, layers.e3a_pw, a.dw3, a.s3b);
  runDWResInto(a.s3b, c3, gw3, gh3, layers.e3b_dw, layers.e3b_pw, a.dw3, a.s3a);
  runDWResInto(a.s3a, c3, gw3, gh3, layers.e3c_dw, layers.e3c_pw, a.dw3, a.s3b);
  applyGlobalContextInPlace(a.s3b, c3, n3, layers.gctx);

  // Decoder Scale 2: upsample s3b directly into cat2[0..c3*n2], copy s2a into cat2[c3*n2..]
  bilinearUpsampleInto(a.s3b, c3, gw3, gh3, gw2, gh2, a.cat2, 0);
  a.cat2.set(a.s2a, c3 * n2);
  conv1x1Into(a.cat2, c3 + c2, c2, n2, layers.d2_fuse, a.s2b, null, true);
  runDWResInto(a.s2b, c2, gw2, gh2, layers.d2a_dw, layers.d2a_pw, a.dw2, a.s2a);

  // Decoder Scale 1: upsample s2a directly into cat1[0..c2*n1], copy s1a into cat1[c2*n1..]
  bilinearUpsampleInto(a.s2a, c2, gw2, gh2, width, height, a.cat1, 0);
  a.cat1.set(a.s1a, c2 * n1);
  conv1x1Into(a.cat1, c2 + c1, c1, n1, layers.d1_fuse, a.s1b, null, true);
  runDWResInto(a.s1b, c1, width, height, layers.d1a_dw, layers.d1a_pw, a.dw1, a.s1a);
  runDWResInto(a.s1a, c1, width, height, layers.d1b_dw, layers.d1b_pw, a.dw1, a.s1b);

  const outCh = layers.head.spec.shape[0];
  const raw = new Float32Array(outCh * n1);
  conv1x1Into(a.s1b, c1, outCh, n1, layers.head, raw, null, false);
  return { raw, luma: a.feat.subarray(3 * n1, 4 * n1), outCh };
}
