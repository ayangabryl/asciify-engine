/**
 * Shared zero-dependency on-device PyramidMicroNet runner (~1.5–3 ms on CPU at 48×48).
 * Used by:
 *   - `SpatialMicroNet` (`spatial-field.ts`) — monocular 3D depth, normals, subject mask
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
const hardswish = (x: number) => (x <= -3 ? 0 : x >= 3 ? x : (x * (x + 3)) / 6);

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

export function boxBlur1ch(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      const x0 = x - radius < 0 ? 0 : x - radius;
      const x1 = x + radius >= w ? w - 1 : x + radius;
      for (let k = x0; k <= x1; k++) { s += src[row + k]; c++; }
      tmp[row + x] = s / c;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let s = 0, c = 0;
      const y0 = y - radius < 0 ? 0 : y - radius;
      const y1 = y + radius >= h ? h - 1 : y + radius;
      for (let k = y0; k <= y1; k++) { s += tmp[k * w + x]; c++; }
      out[y * w + x] = s / c;
    }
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

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p4 = i * 4;
      const r = (rgba[p4] ?? 0) / 255;
      const g = (rgba[p4 + 1] ?? 0) / 255;
      const b = (rgba[p4 + 2] ?? 0) / 255;
      rCh[i] = r; gCh[i] = g; bCh[i] = b;
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (y < band) { topR += r; topG += g; topB += b; topN++; }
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
  feat.set(boxBlur1ch(fgDist, w, h, rSm), 5 * n);

  const lFine = boxBlur1ch(luma, w, h, 1);
  const lMid = boxBlur1ch(luma, w, h, Math.max(1, Math.min(3, Math.floor(Math.min(w, h) / 14))));
  const lCoarse = boxBlur1ch(luma, w, h, Math.max(2, Math.min(7, Math.floor(Math.min(w, h) / 7))));
  const dogRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) dogRaw[i] = Math.abs(luma[i] - lMid[i]) + 0.6 * Math.abs(lFine[i] - lCoarse[i]);
  const dogSm = boxBlur1ch(dogRaw, w, h, rSm);
  const dogCh = feat.subarray(6 * n, 7 * n);
  for (let i = 0; i < n; i++) dogCh[i] = clamp01(dogSm[i] * 4.5);

  const gxCh = feat.subarray(7 * n, 8 * n);
  const gyCh = feat.subarray(8 * n, 9 * n);
  const xsCh = feat.subarray(9 * n, 10 * n);
  const ysCh = feat.subarray(10 * n, 11 * n);
  const ctrCh = feat.subarray(11 * n, 12 * n);

  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y + 1 < h ? y + 1 : h - 1;
    const ny = h > 1 ? y / (h - 1) : 0.5;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < w ? x + 1 : w - 1;
      const i = y * w + x;
      const tl = luma[ym * w + xm], tc = luma[ym * w + x], tr = luma[ym * w + xp];
      const ml = luma[y * w + xm], mr = luma[y * w + xp];
      const bl = luma[yp * w + xm], bc = luma[yp * w + x], br = luma[yp * w + xp];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) * 0.5;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) * 0.5;
      gxCh[i] = gx < -1 ? -1 : gx > 1 ? 1 : gx;
      gyCh[i] = gy < -1 ? -1 : gy > 1 ? 1 : gy;
      const nx = w > 1 ? x / (w - 1) : 0.5;
      xsCh[i] = nx;
      ysCh[i] = ny;
      const cx = (nx - 0.5) / 0.48;
      const cy = (ny - 0.52) / 0.52;
      ctrCh[i] = Math.exp(-(cx * cx + cy * cy));
    }
  }
  return feat;
}

function conv1x1(input: Float32Array, inC: number, outC: number, n: number, layer: DecodedLayer, act: boolean): Float32Array {
  const out = new Float32Array(outC * n);
  const w = layer.weights;
  const b = layer.bias;
  for (let oc = 0; oc < outC; oc++) {
    const outOff = oc * n;
    const wOff = oc * inC;
    const bv = b[oc];
    for (let i = 0; i < n; i++) out[outOff + i] = bv;
    for (let ic = 0; ic < inC; ic++) {
      const wv = w[wOff + ic];
      const inOff = ic * n;
      for (let i = 0; i < n; i++) out[outOff + i] += input[inOff + i] * wv;
    }
    if (act) {
      for (let i = 0; i < n; i++) out[outOff + i] = hardswish(out[outOff + i]);
    }
  }
  return out;
}

function dwConv3x3(input: Float32Array, ch: number, w: number, h: number, layer: DecodedLayer): Float32Array {
  const n = w * h;
  const out = new Float32Array(ch * n);
  const dil = layer.spec.dilation;
  const wt = layer.weights;
  const b = layer.bias;
  for (let c = 0; c < ch; c++) {
    const cOff = c * n;
    const kOff = c * 9;
    const k0 = wt[kOff], k1 = wt[kOff + 1], k2 = wt[kOff + 2];
    const k3 = wt[kOff + 3], k4 = wt[kOff + 4], k5 = wt[kOff + 5];
    const k6 = wt[kOff + 6], k7 = wt[kOff + 7], k8 = wt[kOff + 8];
    const bv = b[c];
    for (let y = 0; y < h; y++) {
      const y0 = y - dil;
      const y2 = y + dil;
      const r0 = y0 >= 0 ? y0 * w : -1;
      const r1 = y * w;
      const r2 = y2 < h ? y2 * w : -1;
      for (let x = 0; x < w; x++) {
        const x0 = x - dil;
        const x2 = x + dil;
        let s = bv;
        if (r0 >= 0) {
          if (x0 >= 0) s += input[cOff + r0 + x0] * k0;
          s += input[cOff + r0 + x] * k1;
          if (x2 < w) s += input[cOff + r0 + x2] * k2;
        }
        if (x0 >= 0) s += input[cOff + r1 + x0] * k3;
        s += input[cOff + r1 + x] * k4;
        if (x2 < w) s += input[cOff + r1 + x2] * k5;
        if (r2 >= 0) {
          if (x0 >= 0) s += input[cOff + r2 + x0] * k6;
          s += input[cOff + r2 + x] * k7;
          if (x2 < w) s += input[cOff + r2 + x2] * k8;
        }
        out[cOff + r1 + x] = hardswish(s);
      }
    }
  }
  return out;
}

function addResAct(x: Float32Array, delta: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = hardswish(x[i] + delta[i]);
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

function bilinearUpsample(input: Float32Array, ch: number, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const sn = sw * sh;
  const dn = dw * dh;
  const out = new Float32Array(ch * dn);
  for (let y = 0; y < dh; y++) {
    const fy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, fy - y0));
    for (let x = 0; x < dw; x++) {
      const fx = ((x + 0.5) * sw) / dw - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = Math.max(0, Math.min(1, fx - x0));
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      const dstIdx = y * dw + x;
      const i00 = y0 * sw + x0, i10 = y0 * sw + x1, i01 = y1 * sw + x0, i11 = y1 * sw + x1;
      for (let c = 0; c < ch; c++) {
        const sOff = c * sn;
        out[c * dn + dstIdx] = input[sOff + i00] * w00 + input[sOff + i10] * w10 + input[sOff + i01] * w01 + input[sOff + i11] * w11;
      }
    }
  }
  return out;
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

  let h = conv1x1(feat, 12, ch, n, layers.stem, true);
  h = addResAct(h, conv1x1(dwConv3x3(h, ch, width, height, layers.b1_dw), ch, ch, n, layers.b1_pw, false));
  h = addResAct(h, conv1x1(dwConv3x3(h, ch, width, height, layers.b2_dw), ch, ch, n, layers.b2_pw, false));
  h = addResAct(h, conv1x1(dwConv3x3(h, ch, width, height, layers.b3_dw), ch, ch, n, layers.b3_pw, false));

  const { data: g0, gw, gh } = avgPool4(h, ch, width, height);
  const gn = gw * gh;
  let g = addResAct(g0, conv1x1(dwConv3x3(g0, ch, gw, gh, layers.ctx_dw1), ch, ch, gn, layers.ctx_pw1, false));
  g = addResAct(g, conv1x1(dwConv3x3(g, ch, gw, gh, layers.ctx_dw2), ch, ch, gn, layers.ctx_pw2, false));
  const gUp = bilinearUpsample(g, ch, gw, gh, width, height);

  const cat = new Float32Array(2 * ch * n);
  cat.set(h, 0);
  cat.set(gUp, ch * n);
  h = conv1x1(cat, 2 * ch, ch, n, layers.fuse, true);
  h = addResAct(h, conv1x1(dwConv3x3(h, ch, width, height, layers.b4_dw), ch, ch, n, layers.b4_pw, false));

  const outCh = layers.head.spec.shape[0];
  const raw = conv1x1(h, ch, outCh, n, layers.head, false);
  return { raw, feat, outCh };
}

/**
 * Extracts the exact 16 physical features matching our Colab GPU `SpatialUNetV2` trainer
 * in planar CHW layout:
 *   0..2: R, G, B | 3: luma | 4..5: opponent chroma (r-g, 0.5*(r+g)-b)
 *   6..7: border figure-ground dist + smoothed | 8..9: fine & coarse DoG focus
 *   10..12: Sobel gx, gy, edgeMag | 13..15: x, y, radial center prior
 */
export function extractFeatures16(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const n = w * h;
  const feat = new Float32Array(16 * n);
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

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p4 = i * 4;
      const r = (rgba[p4] ?? 0) / 255;
      const g = (rgba[p4 + 1] ?? 0) / 255;
      const b = (rgba[p4 + 2] ?? 0) / 255;
      rCh[i] = r; gCh[i] = g; bCh[i] = b;
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      oppA[i] = r - g;
      oppB[i] = 0.5 * (r + g) - b;
      if (y < band) { topR += r; topG += g; topB += b; topN++; }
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
  feat.set(boxBlur1ch(fgDist, w, h, rSm), 7 * n);

  const lFine = boxBlur1ch(luma, w, h, 1);
  const lMid = boxBlur1ch(luma, w, h, rMid);
  const lCoarse = boxBlur1ch(luma, w, h, rCoarse);
  const dogFineRaw = new Float32Array(n);
  const dogCoarseRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    dogFineRaw[i] = Math.abs(luma[i] - lMid[i]) + 0.6 * Math.abs(lFine[i] - lCoarse[i]);
    dogCoarseRaw[i] = Math.abs(lMid[i] - lCoarse[i]);
  }
  const dogFineSm = boxBlur1ch(dogFineRaw, w, h, rSm);
  const dogCoarseSm = boxBlur1ch(dogCoarseRaw, w, h, rSm);
  const dogFCh = feat.subarray(8 * n, 9 * n);
  const dogCCh = feat.subarray(9 * n, 10 * n);
  for (let i = 0; i < n; i++) {
    dogFCh[i] = clamp01(dogFineSm[i] * 4.5);
    dogCCh[i] = clamp01(dogCoarseSm[i] * 5.0);
  }

  const gxCh = feat.subarray(10 * n, 11 * n);
  const gyCh = feat.subarray(11 * n, 12 * n);
  const edgeCh = feat.subarray(12 * n, 13 * n);
  const xsCh = feat.subarray(13 * n, 14 * n);
  const ysCh = feat.subarray(14 * n, 15 * n);
  const ctrCh = feat.subarray(15 * n, 16 * n);

  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y + 1 < h ? y + 1 : h - 1;
    const ny = h > 1 ? y / (h - 1) : 0.5;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < w ? x + 1 : w - 1;
      const i = y * w + x;
      const tl = luma[ym * w + xm], tc = luma[ym * w + x], tr = luma[ym * w + xp];
      const ml = luma[y * w + xm], mr = luma[y * w + xp];
      const bl = luma[yp * w + xm], bc = luma[yp * w + x], br = luma[yp * w + xp];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) * 0.5;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) * 0.5;
      const gxc = gx < -1 ? -1 : gx > 1 ? 1 : gx;
      const gyc = gy < -1 ? -1 : gy > 1 ? 1 : gy;
      gxCh[i] = gxc;
      gyCh[i] = gyc;
      edgeCh[i] = clamp01(Math.sqrt(gxc * gxc + gyc * gyc + 1e-6) * 1.6);
      const nx = w > 1 ? x / (w - 1) : 0.5;
      xsCh[i] = nx;
      ysCh[i] = ny;
      const cx = (nx - 0.5) / 0.48;
      const cy = (ny - 0.52) / 0.52;
      ctrCh[i] = Math.exp(-(cx * cx + cy * cy));
    }
  }
  return feat;
}

function avgPool2(input: Float32Array, ch: number, w: number, h: number): { data: Float32Array; gw: number; gh: number } {
  const gw = Math.max(1, Math.floor(w / 2));
  const gh = Math.max(1, Math.floor(h / 2));
  const gn = gw * gh;
  const n = w * h;
  const out = new Float32Array(ch * gn);
  for (let c = 0; c < ch; c++) {
    const inOff = c * n;
    const outOff = c * gn;
    for (let gy = 0; gy < gh; gy++) {
      const y0 = gy * 2;
      const y1 = Math.min(h - 1, y0 + 1);
      for (let gx = 0; gx < gw; gx++) {
        const x0 = gx * 2;
        const x1 = Math.min(w - 1, x0 + 1);
        out[outOff + gy * gw + gx] = 0.25 * (
          input[inOff + y0 * w + x0] +
          input[inOff + y0 * w + x1] +
          input[inOff + y1 * w + x0] +
          input[inOff + y1 * w + x1]
        );
      }
    }
  }
  return { data: out, gw, gh };
}

function runDWRes(input: Float32Array, ch: number, w: number, h: number, dw: DecodedLayer, pw: DecodedLayer): Float32Array {
  return addResAct(input, conv1x1(dwConv3x3(input, ch, w, h, dw), ch, ch, w * h, pw, false));
}

function applyGlobalContext(input: Float32Array, ch: number, n: number, layer: DecodedLayer): Float32Array {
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
  const out = new Float32Array(ch * n);
  for (let oc = 0; oc < ch; oc++) {
    let z = b[oc];
    const wOff = oc * ch;
    for (let ic = 0; ic < ch; ic++) z += gap[ic] * w[wOff + ic];
    const gate = 1 / (1 + Math.exp(-z));
    const off = oc * n;
    for (let i = 0; i < n; i++) out[off + i] = input[off + i] * gate;
  }
  return out;
}

/**
 * Runs our 3-scale int8-quantized `SpatialUNetV2` encoder-decoder with global scene context
 * (~3–5 ms at 48×48, zero dependencies) and returns `{ raw, luma, outCh }`.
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
  const feat = extractFeatures16(rgba, width, height);

  // Scale 1 (1x)
  let s1 = conv1x1(feat, 16, c1, n1, layers.stem, true);
  s1 = runDWRes(s1, c1, width, height, layers.e1a_dw, layers.e1a_pw);
  s1 = runDWRes(s1, c1, width, height, layers.e1b_dw, layers.e1b_pw);

  // Scale 2 (1/2x)
  const p2 = avgPool2(s1, c1, width, height);
  const n2 = p2.gw * p2.gh;
  let s2 = conv1x1(p2.data, c1, c2, n2, layers.e2_in, true);
  s2 = runDWRes(s2, c2, p2.gw, p2.gh, layers.e2a_dw, layers.e2a_pw);
  s2 = runDWRes(s2, c2, p2.gw, p2.gh, layers.e2b_dw, layers.e2b_pw);

  // Scale 3 (1/4x + Global Scene Context)
  const p3 = avgPool2(s2, c2, p2.gw, p2.gh);
  const n3 = p3.gw * p3.gh;
  let s3 = conv1x1(p3.data, c2, c3, n3, layers.e3_in, true);
  s3 = runDWRes(s3, c3, p3.gw, p3.gh, layers.e3a_dw, layers.e3a_pw);
  s3 = runDWRes(s3, c3, p3.gw, p3.gh, layers.e3b_dw, layers.e3b_pw);
  s3 = runDWRes(s3, c3, p3.gw, p3.gh, layers.e3c_dw, layers.e3c_pw);
  s3 = applyGlobalContext(s3, c3, n3, layers.gctx);

  // Decoder Scale 2
  const u2 = bilinearUpsample(s3, c3, p3.gw, p3.gh, p2.gw, p2.gh);
  const cat2 = new Float32Array((c3 + c2) * n2);
  cat2.set(u2, 0);
  cat2.set(s2, c3 * n2);
  let d2 = conv1x1(cat2, c3 + c2, c2, n2, layers.d2_fuse, true);
  d2 = runDWRes(d2, c2, p2.gw, p2.gh, layers.d2a_dw, layers.d2a_pw);

  // Decoder Scale 1
  const u1 = bilinearUpsample(d2, c2, p2.gw, p2.gh, width, height);
  const cat1 = new Float32Array((c2 + c1) * n1);
  cat1.set(u1, 0);
  cat1.set(s1, c2 * n1);
  let d1 = conv1x1(cat1, c2 + c1, c1, n1, layers.d1_fuse, true);
  d1 = runDWRes(d1, c1, width, height, layers.d1a_dw, layers.d1a_pw);
  d1 = runDWRes(d1, c1, width, height, layers.d1b_dw, layers.d1b_pw);

  const outCh = layers.head.spec.shape[0];
  const raw = conv1x1(d1, c1, outCh, n1, layers.head, false);
  return { raw, luma: feat.subarray(3 * n1, 4 * n1), outCh };
}
