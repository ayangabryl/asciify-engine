/**
 * A learned character matcher for shape mode. Each cell's character is scored by two small networks trained on Colab against
 * the comparison benchmark's own measure (SSIM of the drawn text against the picture after a viewing-distance blur, close and
 * far): one reads the cell's 3×5 sub-cell targets in its 3×3 neighbourhood and the means of the 5×5 cells around it, the other
 * reads each glyph's coverage and ink from the glyph table in use, so a font measured with `measureGlyphs` is scored by its own
 * shapes. Two refining passes then see what the viewer is still owed, close and far (the wanted light minus the picks' light,
 * blurred), and correct the picks: a learned error diffusion. Pure TypeScript, no dependencies; the weights are int8.
 */

/** A matcher `toAsciiGrid` can be given as `matcher`. */
export interface AsciiMatcher {
  readonly name: string;
  /**
   * Picks a table index (0–94, printable ASCII from space) for every cell, row by row, among `allowed`. `target` holds each
   * cell's 15 sub-cell targets (ink wanted, 0–1) row by row; `coverage` 95 × 15 ink coverage (0–1) and `ink` each glyph's light.
   */
  pick(input: AsciiMatcherInput): Int32Array;
}
export interface AsciiMatcherInput {
  readonly columns: number;
  readonly rows: number;
  readonly target: Float32Array;
  readonly coverage: Float32Array;
  readonly ink: Float32Array;
  readonly allowed: Int32Array;
}

/** One dense layer, int8 weights with a scale per output row. */
export interface GlyphNetLayer { readonly rows: number; readonly cols: number; readonly q: string; readonly scale: readonly number[]; readonly bias: readonly number[] }
export interface GlyphNetBundle {
  readonly hidden: number; readonly emb: number; readonly rhidden: number; readonly passes: number;
  /** Sub-cell blur sigmas (x, y) of the close and far residuals. */
  readonly close: readonly [number, number]; readonly far: readonly [number, number];
  readonly layers: Readonly<Record<string, GlyphNetLayer>>;
}

interface Dense { rows: number; cols: number; w: Float32Array; b: Float32Array }
const SUB = 15, GLYPHS = 95;

function decode(layer: GlyphNetLayer): Dense {
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(layer.q), c => c.charCodeAt(0))
    : Uint8Array.from((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(layer.q, 'base64'));
  const w = new Float32Array(layer.rows * layer.cols);
  for (let r = 0; r < layer.rows; r++) {
    const s = layer.scale[r];
    const rowOff = r * layer.cols;
    for (let c = 0; c < layer.cols; c++) { const v = raw[rowOff + c]; w[rowOff + c] = (v > 127 ? v - 256 : v) * s; }
  }
  return { rows: layer.rows, cols: layer.cols, w, b: Float32Array.from(layer.bias) };
}

/** Single-vector out = layer(x), with SiLU when `act`. */
function dense1(L: Dense, x: Float32Array, xAt: number, out: Float32Array, outAt: number, act: boolean) {
  const { rows, cols, w, b } = L;
  const cols4 = cols & ~3;
  for (let r = 0; r < rows; r++) {
    let s0 = b[r], s1 = 0, s2 = 0, s3 = 0;
    const at = r * cols;
    let c = 0;
    for (; c < cols4; c += 4) {
      s0 += w[at + c] * x[xAt + c];
      s1 += w[at + c + 1] * x[xAt + c + 1];
      s2 += w[at + c + 2] * x[xAt + c + 2];
      s3 += w[at + c + 3] * x[xAt + c + 3];
    }
    let s = s0 + s1 + s2 + s3;
    for (; c < cols; c++) s += w[at + c] * x[xAt + c];
    out[outAt + r] = act ? s / (1 + Math.exp(-s)) : s;
  }
}

/**
 * 4×4 register-blocked GEMM: computes 4 output rows × 4 cells simultaneously so every input value and every weight is
 * reused 4× in registers before being evicted.
 */
function dense4(L: Dense, x: Float32Array, x0: number, xStride: number, out: Float32Array, o0: number, oStride: number, act: boolean) {
  const { rows, cols, w, b } = L;
  const x1 = x0 + xStride, x2 = x1 + xStride, x3 = x2 + xStride;
  const o1 = o0 + oStride, o2 = o1 + oStride, o3 = o2 + oStride;
  const rows4 = rows & ~3;
  let r = 0;
  for (; r < rows4; r += 4) {
    const b0 = b[r], b1 = b[r + 1], b2 = b[r + 2], b3 = b[r + 3];
    let a00 = b0, a01 = b0, a02 = b0, a03 = b0;
    let a10 = b1, a11 = b1, a12 = b1, a13 = b1;
    let a20 = b2, a21 = b2, a22 = b2, a23 = b2;
    let a30 = b3, a31 = b3, a32 = b3, a33 = b3;
    const at0 = r * cols, at1 = at0 + cols, at2 = at1 + cols, at3 = at2 + cols;
    for (let c = 0; c < cols; c++) {
      const w0 = w[at0 + c], w1 = w[at1 + c], w2 = w[at2 + c], w3 = w[at3 + c];
      const v0 = x[x0 + c], v1 = x[x1 + c], v2 = x[x2 + c], v3 = x[x3 + c];
      a00 += w0 * v0; a01 += w0 * v1; a02 += w0 * v2; a03 += w0 * v3;
      a10 += w1 * v0; a11 += w1 * v1; a12 += w1 * v2; a13 += w1 * v3;
      a20 += w2 * v0; a21 += w2 * v1; a22 += w2 * v2; a23 += w2 * v3;
      a30 += w3 * v0; a31 += w3 * v1; a32 += w3 * v2; a33 += w3 * v3;
    }
    if (act) {
      out[o0 + r] = a00 / (1 + Math.exp(-a00)); out[o1 + r] = a01 / (1 + Math.exp(-a01)); out[o2 + r] = a02 / (1 + Math.exp(-a02)); out[o3 + r] = a03 / (1 + Math.exp(-a03));
      out[o0 + r + 1] = a10 / (1 + Math.exp(-a10)); out[o1 + r + 1] = a11 / (1 + Math.exp(-a11)); out[o2 + r + 1] = a12 / (1 + Math.exp(-a12)); out[o3 + r + 1] = a13 / (1 + Math.exp(-a13));
      out[o0 + r + 2] = a20 / (1 + Math.exp(-a20)); out[o1 + r + 2] = a21 / (1 + Math.exp(-a21)); out[o2 + r + 2] = a22 / (1 + Math.exp(-a22)); out[o3 + r + 2] = a23 / (1 + Math.exp(-a23));
      out[o0 + r + 3] = a30 / (1 + Math.exp(-a30)); out[o1 + r + 3] = a31 / (1 + Math.exp(-a31)); out[o2 + r + 3] = a32 / (1 + Math.exp(-a32)); out[o3 + r + 3] = a33 / (1 + Math.exp(-a33));
    } else {
      out[o0 + r] = a00; out[o1 + r] = a01; out[o2 + r] = a02; out[o3 + r] = a03;
      out[o0 + r + 1] = a10; out[o1 + r + 1] = a11; out[o2 + r + 1] = a12; out[o3 + r + 1] = a13;
      out[o0 + r + 2] = a20; out[o1 + r + 2] = a21; out[o2 + r + 2] = a22; out[o3 + r + 2] = a23;
      out[o0 + r + 3] = a30; out[o1 + r + 3] = a31; out[o2 + r + 3] = a32; out[o3 + r + 3] = a33;
    }
  }
  for (; r < rows; r++) {
    const bv = b[r];
    let a0 = bv, a1 = bv, a2 = bv, a3 = bv;
    const at = r * cols;
    for (let c = 0; c < cols; c++) {
      const wv = w[at + c];
      a0 += wv * x[x0 + c]; a1 += wv * x[x1 + c]; a2 += wv * x[x2 + c]; a3 += wv * x[x3 + c];
    }
    if (act) {
      out[o0 + r] = a0 / (1 + Math.exp(-a0)); out[o1 + r] = a1 / (1 + Math.exp(-a1)); out[o2 + r] = a2 / (1 + Math.exp(-a2)); out[o3 + r] = a3 / (1 + Math.exp(-a3));
    } else {
      out[o0 + r] = a0; out[o1 + r] = a1; out[o2 + r] = a2; out[o3 + r] = a3;
    }
  }
}

/** Single-vector partial layer matmul: out[outAt..] = W[:, from..from+n] · x[xAt..] (+ bias / + addBase + SiLU). */
function partial1(
  L: Dense, from: number, n: number,
  x: Float32Array, xAt: number,
  out: Float32Array, outAt: number,
  withBias: boolean, addBase: Float32Array | null, baseAt: number, act: boolean,
) {
  const { rows, cols, w, b } = L;
  const n4 = n & ~3;
  for (let r = 0; r < rows; r++) {
    let s0 = withBias ? b[r] : addBase ? addBase[baseAt + r] : 0;
    let s1 = 0, s2 = 0, s3 = 0;
    const at = r * cols + from;
    let c = 0;
    for (; c < n4; c += 4) {
      s0 += w[at + c] * x[xAt + c];
      s1 += w[at + c + 1] * x[xAt + c + 1];
      s2 += w[at + c + 2] * x[xAt + c + 2];
      s3 += w[at + c + 3] * x[xAt + c + 3];
    }
    let s = s0 + s1 + s2 + s3;
    for (; c < n; c++) s += w[at + c] * x[xAt + c];
    out[outAt + r] = act ? s / (1 + Math.exp(-s)) : s;
  }
}

/** 4×4 register-blocked partial matmul (for ref.0 left/right halves). */
function partial4(
  L: Dense, from: number, n: number,
  x: Float32Array, x0: number, xStride: number,
  out: Float32Array, o0: number, oStride: number,
  withBias: boolean, addBase: Float32Array | null, b0: number, bStride: number, act: boolean,
) {
  const { rows, cols, w, b } = L;
  const x1 = x0 + xStride, x2 = x1 + xStride, x3 = x2 + xStride;
  const o1 = o0 + oStride, o2 = o1 + oStride, o3 = o2 + oStride;
  const b1 = b0 + bStride, b2 = b1 + bStride, b3 = b2 + bStride;
  const rows4 = rows & ~3;
  let r = 0;
  for (; r < rows4; r += 4) {
    let a00: number, a01: number, a02: number, a03: number;
    let a10: number, a11: number, a12: number, a13: number;
    let a20: number, a21: number, a22: number, a23: number;
    let a30: number, a31: number, a32: number, a33: number;
    if (withBias) {
      a00 = a01 = a02 = a03 = b[r];
      a10 = a11 = a12 = a13 = b[r + 1];
      a20 = a21 = a22 = a23 = b[r + 2];
      a30 = a31 = a32 = a33 = b[r + 3];
    } else if (addBase) {
      a00 = addBase[b0 + r]; a01 = addBase[b1 + r]; a02 = addBase[b2 + r]; a03 = addBase[b3 + r];
      a10 = addBase[b0 + r + 1]; a11 = addBase[b1 + r + 1]; a12 = addBase[b2 + r + 1]; a13 = addBase[b3 + r + 1];
      a20 = addBase[b0 + r + 2]; a21 = addBase[b1 + r + 2]; a22 = addBase[b2 + r + 2]; a23 = addBase[b3 + r + 2];
      a30 = addBase[b0 + r + 3]; a31 = addBase[b1 + r + 3]; a32 = addBase[b2 + r + 3]; a33 = addBase[b3 + r + 3];
    } else {
      a00 = a01 = a02 = a03 = a10 = a11 = a12 = a13 = a20 = a21 = a22 = a23 = a30 = a31 = a32 = a33 = 0;
    }
    const at0 = r * cols + from, at1 = at0 + cols, at2 = at1 + cols, at3 = at2 + cols;
    for (let c = 0; c < n; c++) {
      const w0 = w[at0 + c], w1 = w[at1 + c], w2 = w[at2 + c], w3 = w[at3 + c];
      const v0 = x[x0 + c], v1 = x[x1 + c], v2 = x[x2 + c], v3 = x[x3 + c];
      a00 += w0 * v0; a01 += w0 * v1; a02 += w0 * v2; a03 += w0 * v3;
      a10 += w1 * v0; a11 += w1 * v1; a12 += w1 * v2; a13 += w1 * v3;
      a20 += w2 * v0; a21 += w2 * v1; a22 += w2 * v2; a23 += w2 * v3;
      a30 += w3 * v0; a31 += w3 * v1; a32 += w3 * v2; a33 += w3 * v3;
    }
    if (act) {
      out[o0 + r] = a00 / (1 + Math.exp(-a00)); out[o1 + r] = a01 / (1 + Math.exp(-a01)); out[o2 + r] = a02 / (1 + Math.exp(-a02)); out[o3 + r] = a03 / (1 + Math.exp(-a03));
      out[o0 + r + 1] = a10 / (1 + Math.exp(-a10)); out[o1 + r + 1] = a11 / (1 + Math.exp(-a11)); out[o2 + r + 1] = a12 / (1 + Math.exp(-a12)); out[o3 + r + 1] = a13 / (1 + Math.exp(-a13));
      out[o0 + r + 2] = a20 / (1 + Math.exp(-a20)); out[o1 + r + 2] = a21 / (1 + Math.exp(-a21)); out[o2 + r + 2] = a22 / (1 + Math.exp(-a22)); out[o3 + r + 2] = a23 / (1 + Math.exp(-a23));
      out[o0 + r + 3] = a30 / (1 + Math.exp(-a30)); out[o1 + r + 3] = a31 / (1 + Math.exp(-a31)); out[o2 + r + 3] = a32 / (1 + Math.exp(-a32)); out[o3 + r + 3] = a33 / (1 + Math.exp(-a33));
    } else {
      out[o0 + r] = a00; out[o1 + r] = a01; out[o2 + r] = a02; out[o3 + r] = a03;
      out[o0 + r + 1] = a10; out[o1 + r + 1] = a11; out[o2 + r + 1] = a12; out[o3 + r + 1] = a13;
      out[o0 + r + 2] = a20; out[o1 + r + 2] = a21; out[o2 + r + 2] = a22; out[o3 + r + 2] = a23;
      out[o0 + r + 3] = a30; out[o1 + r + 3] = a31; out[o2 + r + 3] = a32; out[o3 + r + 3] = a33;
    }
  }
  for (; r < rows; r++) {
    let a0 = withBias ? b[r] : addBase ? addBase[b0 + r] : 0;
    let a1 = withBias ? b[r] : addBase ? addBase[b1 + r] : 0;
    let a2 = withBias ? b[r] : addBase ? addBase[b2 + r] : 0;
    let a3 = withBias ? b[r] : addBase ? addBase[b3 + r] : 0;
    const at = r * cols + from;
    for (let c = 0; c < n; c++) {
      const wv = w[at + c];
      a0 += wv * x[x0 + c]; a1 += wv * x[x1 + c]; a2 += wv * x[x2 + c]; a3 += wv * x[x3 + c];
    }
    if (act) {
      out[o0 + r] = a0 / (1 + Math.exp(-a0)); out[o1 + r] = a1 / (1 + Math.exp(-a1)); out[o2 + r] = a2 / (1 + Math.exp(-a2)); out[o3 + r] = a3 / (1 + Math.exp(-a3));
    } else {
      out[o0 + r] = a0; out[o1 + r] = a1; out[o2 + r] = a2; out[o3 + r] = a3;
    }
  }
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const kernelCache = new Map<number, { k: Float32Array; r: number }>();
function gaussianKernel(sigma: number) {
  let hit = kernelCache.get(sigma);
  if (hit) return hit;
  const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(r * 2 + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  hit = { k, r };
  kernelCache.set(sigma, hit);
  return hit;
}

/** Separable Gaussian with replicated edges: branchless horizontal interior + row-major vertical streaming. */
function blur(src: Float32Array, w: number, h: number, sx: number, sy: number, tmp: Float32Array, out: Float32Array) {
  const X = gaussianKernel(sx), Y = gaussianKernel(sy);
  const xr = X.r, xk = X.k, xLen = xk.length;
  const xEnd = w - xr;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    // Left border
    const leftStop = xr < w ? xr : w;
    for (let x = 0; x < leftStop; x++) {
      let a = 0;
      for (let i = -xr; i <= xr; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        a += src[row + xx] * xk[i + xr];
      }
      tmp[row + x] = a;
    }
    // Branchless interior
    for (let x = leftStop; x < xEnd; x++) {
      let a = 0;
      const base = row + x - xr;
      for (let i = 0; i < xLen; i++) a += src[base + i] * xk[i];
      tmp[row + x] = a;
    }
    // Right border
    for (let x = xEnd > leftStop ? xEnd : leftStop; x < w; x++) {
      let a = 0;
      for (let i = -xr; i <= xr; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        a += src[row + xx] * xk[i + xr];
      }
      tmp[row + x] = a;
    }
  }
  // Row-major vertical pass (sequential memory access along x for every kernel tap).
  const yr = Y.r, yk = Y.k;
  for (let y = 0; y < h; y++) {
    const dstRow = y * w;
    // First tap initializes out[dstRow..dstRow+w]
    const yFirst = y - yr < 0 ? 0 : y - yr;
    const srcFirst = yFirst * w;
    const kFirst = yk[0];
    for (let x = 0; x < w; x++) out[dstRow + x] = tmp[srcFirst + x] * kFirst;
    for (let i = -yr + 1; i <= yr; i++) {
      const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
      const srcRow = yy * w;
      const kv = yk[i + yr];
      for (let x = 0; x < w; x++) out[dstRow + x] += tmp[srcRow + x] * kv;
    }
  }
}

/**
 * Writes the 160 inputs of a cell from per-cell values (15 a cell): the 3×3 cells' 15 values (value-major, then the neighbour in
 * row order) and the means of the 5×5 cells around it, edges replicated.
 */
function neighbourhood(cells: Float32Array, means: Float32Array, columns: number, rows: number, r: number, c: number, out: Float32Array, at: number) {
  if (r >= 2 && r < rows - 2 && c >= 2 && c < columns - 2) {
    // Fast branchless interior path
    const rM1 = (r - 1) * columns, r0 = r * columns, rP1 = (r + 1) * columns;
    const b0 = (rM1 + c - 1) * SUB, b1 = (rM1 + c) * SUB, b2 = (rM1 + c + 1) * SUB;
    const b3 = (r0 + c - 1) * SUB, b4 = (r0 + c) * SUB, b5 = (r0 + c + 1) * SUB;
    const b6 = (rP1 + c - 1) * SUB, b7 = (rP1 + c) * SUB, b8 = (rP1 + c + 1) * SUB;
    let dst = at;
    for (let k = 0; k < SUB; k++, dst += 9) {
      out[dst] = cells[b0 + k]; out[dst + 1] = cells[b1 + k]; out[dst + 2] = cells[b2 + k];
      out[dst + 3] = cells[b3 + k]; out[dst + 4] = cells[b4 + k]; out[dst + 5] = cells[b5 + k];
      out[dst + 6] = cells[b6 + k]; out[dst + 7] = cells[b7 + k]; out[dst + 8] = cells[b8 + k];
    }
    let mDst = at + 135;
    for (let dy = -2; dy <= 2; dy++) {
      const mr = (r + dy) * columns + c;
      out[mDst] = means[mr - 2]; out[mDst + 1] = means[mr - 1]; out[mDst + 2] = means[mr]; out[mDst + 3] = means[mr + 1]; out[mDst + 4] = means[mr + 2];
      mDst += 5;
    }
    return;
  }
  const rM1 = (r > 0 ? r - 1 : 0) * columns;
  const r0 = r * columns;
  const rP1 = (r + 1 < rows ? r + 1 : rows - 1) * columns;
  const cM1 = c > 0 ? c - 1 : 0;
  const cP1 = c + 1 < columns ? c + 1 : columns - 1;
  const b0 = (rM1 + cM1) * SUB, b1 = (rM1 + c) * SUB, b2 = (rM1 + cP1) * SUB;
  const b3 = (r0 + cM1) * SUB, b4 = (r0 + c) * SUB, b5 = (r0 + cP1) * SUB;
  const b6 = (rP1 + cM1) * SUB, b7 = (rP1 + c) * SUB, b8 = (rP1 + cP1) * SUB;
  let dst = at;
  for (let k = 0; k < SUB; k++, dst += 9) {
    out[dst] = cells[b0 + k]; out[dst + 1] = cells[b1 + k]; out[dst + 2] = cells[b2 + k];
    out[dst + 3] = cells[b3 + k]; out[dst + 4] = cells[b4 + k]; out[dst + 5] = cells[b5 + k];
    out[dst + 6] = cells[b6 + k]; out[dst + 7] = cells[b7 + k]; out[dst + 8] = cells[b8 + k];
  }
  let mDst = at + 135;
  for (let dy = -2; dy <= 2; dy++) {
    const yy = r + dy < 0 ? 0 : r + dy >= rows ? rows - 1 : r + dy;
    const mr = yy * columns;
    for (let dx = -2; dx <= 2; dx++) {
      const xx = c + dx < 0 ? 0 : c + dx >= columns ? columns - 1 : c + dx;
      out[mDst++] = means[mr + xx];
    }
  }
}

/** A matcher from trained weights; the networks are decoded on first use. */
export function createGlyphNet(bundle: GlyphNetBundle): AsciiMatcher {
  let nets: Record<string, Dense> | null = null;
  const glyphCache = new WeakMap<Float32Array, { g: Float32Array; rg: Float32Array; maps: Float32Array }>();
  const glyphSide = (coverage: Float32Array, ink: Float32Array) => {
    const known = glyphCache.get(coverage);
    if (known) return known;
    const n = nets!, E = bundle.emb + 1;
    let peak = 1e-6;
    for (let i = 0; i < coverage.length; i++) if (coverage[i] > peak) peak = coverage[i];
    const g = new Float32Array(GLYPHS * E), rg = new Float32Array(GLYPHS * E), maps = new Float32Array(GLYPHS * SUB);
    const feat = new Float32Array(17), h = new Float32Array(48), e = new Float32Array(E);
    for (let q = 0; q < GLYPHS; q++) {
      let mean = 0;
      for (let k = 0; k < SUB; k++) { feat[k] = coverage[q * SUB + k] / peak; mean += feat[k]; }
      mean /= SUB;
      feat[15] = ink[q] * 4; feat[16] = mean;
      for (let k = 0; k < SUB; k++) maps[q * SUB + k] = feat[k] * (ink[q] / Math.max(mean, 1e-3));
      dense1(n['gly.0'], feat, 0, h, 0, true); dense1(n['gly.2'], h, 0, e, 0, false); g.set(e, q * E);
      dense1(n['rgly.0'], feat, 0, h, 0, true); dense1(n['rgly.2'], h, 0, e, 0, false); rg.set(e, q * E);
    }
    const side = { g, rg, maps };
    glyphCache.set(coverage, side);
    return side;
  };
  return {
    name: 'glyph-net',
    pick({ columns, rows, target, coverage, ink, allowed }) {
      nets ??= Object.fromEntries(Object.entries(bundle.layers).map(([k, v]) => [k, decode(v)]));
      const n = nets, { emb, hidden, rhidden } = bundle, E = emb + 1, cells = columns * rows;
      const { g, rg, maps } = glyphSide(coverage, ink);
      const A = allowed.length;
      // Pack allowed glyph embeddings contiguously (eliminates indirect `allowed[a]` lookups in the hot logit loop).
      const gW = new Float32Array(A * emb), gB = new Float32Array(A);
      const rgW = new Float32Array(A * emb), rgB = new Float32Array(A);
      for (let a = 0; a < A; a++) {
        const q = allowed[a], qE = q * E, aE = a * emb;
        for (let k = 0; k < emb; k++) { gW[aE + k] = g[qE + k]; rgW[aE + k] = rg[qE + k]; }
        gB[a] = g[qE + emb]; rgB[a] = rg[qE + emb];
      }

      const means = new Float32Array(cells);
      for (let i = 0; i < cells; i++) {
        const base = i * SUB;
        let s = 0;
        for (let k = 0; k < SUB; k++) s += target[base + k];
        means[i] = s / SUB;
      }

      // Context features + batched 4-cell forward pass.
      const feats = new Float32Array(cells * 160);
      for (let r = 0, i = 0; r < rows; r++) {
        for (let col = 0; col < columns; col++, i++) neighbourhood(target, means, columns, rows, r, col, feats, i * 160);
      }

      const logits = new Float32Array(cells * A);
      const refBase = bundle.passes ? new Float32Array(cells * rhidden) : null;
      const pick = new Int32Array(cells);
      const h1Buf = new Float32Array(4 * Math.max(hidden, rhidden));
      const h2Buf = new Float32Array(4 * Math.max(hidden, rhidden));
      const cBuf = new Float32Array(4 * emb);
      const ctx0 = n['ctx.0'], ctx2 = n['ctx.2'], ctx4 = n['ctx.4'];
      const ref0 = n['ref.0'], ref2 = n['ref.2'], ref4 = n['ref.4'];
      const emb4 = emb & ~3;

      let i = 0;
      const cells4 = cells & ~3;
      for (; i < cells4; i += 4) {
        if (refBase) partial4(ref0, 0, 160, feats, i * 160, 160, refBase, i * rhidden, rhidden, true, null, 0, 0, false);
        dense4(ctx0, feats, i * 160, 160, h1Buf, 0, hidden, true);
        dense4(ctx2, h1Buf, 0, hidden, h2Buf, 0, hidden, true);
        dense4(ctx4, h2Buf, 0, hidden, cBuf, 0, emb, false);
        const l0 = i * A, l1 = l0 + A, l2 = l1 + A, l3 = l2 + A;
        const c1 = emb, c2 = emb * 2, c3 = emb * 3;
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
        let t0 = -Infinity, t1 = -Infinity, t2 = -Infinity, t3 = -Infinity;
        for (let a = 0; a < A; a++) {
          const bv = gB[a], aE = a * emb;
          let s0 = bv, s1 = bv, s2 = bv, s3 = bv;
          let k = 0;
          for (; k < emb4; k += 4) {
            const w0 = gW[aE + k], w1 = gW[aE + k + 1], w2 = gW[aE + k + 2], w3 = gW[aE + k + 3];
            s0 += cBuf[k] * w0 + cBuf[k + 1] * w1 + cBuf[k + 2] * w2 + cBuf[k + 3] * w3;
            s1 += cBuf[c1 + k] * w0 + cBuf[c1 + k + 1] * w1 + cBuf[c1 + k + 2] * w2 + cBuf[c1 + k + 3] * w3;
            s2 += cBuf[c2 + k] * w0 + cBuf[c2 + k + 1] * w1 + cBuf[c2 + k + 2] * w2 + cBuf[c2 + k + 3] * w3;
            s3 += cBuf[c3 + k] * w0 + cBuf[c3 + k + 1] * w1 + cBuf[c3 + k + 2] * w2 + cBuf[c3 + k + 3] * w3;
          }
          for (; k < emb; k++) {
            const wv = gW[aE + k];
            s0 += cBuf[k] * wv; s1 += cBuf[c1 + k] * wv; s2 += cBuf[c2 + k] * wv; s3 += cBuf[c3 + k] * wv;
          }
          logits[l0 + a] = s0; if (s0 > t0) { t0 = s0; b0 = a; }
          logits[l1 + a] = s1; if (s1 > t1) { t1 = s1; b1 = a; }
          logits[l2 + a] = s2; if (s2 > t2) { t2 = s2; b2 = a; }
          logits[l3 + a] = s3; if (s3 > t3) { t3 = s3; b3 = a; }
        }
        pick[i] = allowed[b0]; pick[i + 1] = allowed[b1]; pick[i + 2] = allowed[b2]; pick[i + 3] = allowed[b3];
      }
      for (; i < cells; i++) {
        if (refBase) partial1(ref0, 0, 160, feats, i * 160, refBase, i * rhidden, true, null, 0, false);
        dense1(ctx0, feats, i * 160, h1Buf, 0, true);
        dense1(ctx2, h1Buf, 0, h2Buf, 0, true);
        dense1(ctx4, h2Buf, 0, cBuf, 0, false);
        const l0 = i * A;
        let best = 0, top = -Infinity;
        for (let a = 0; a < A; a++) {
          let s = gB[a];
          const aE = a * emb;
          for (let k = 0; k < emb; k++) s += cBuf[k] * gW[aE + k];
          logits[l0 + a] = s;
          if (s > top) { top = s; best = a; }
        }
        pick[i] = allowed[best];
      }

      if (!bundle.passes) return pick;

      const W = columns * 3, H = rows * 5;
      const want = new Float32Array(W * H), diff = new Float32Array(W * H), tmp = new Float32Array(W * H), close = new Float32Array(W * H), far = new Float32Array(W * H);
      for (let r = 0; r < rows; r++) {
        const r5 = r * 5;
        for (let col = 0; col < columns; col++) {
          const base = (r * columns + col) * SUB, c3 = col * 3;
          for (let ky = 0; ky < 5; ky++) {
            const dst = (r5 + ky) * W + c3, src = base + ky * 3;
            want[dst] = toLinear(target[src]);
            want[dst + 1] = toLinear(target[src + 1]);
            want[dst + 2] = toLinear(target[src + 2]);
          }
        }
      }
      const closeCells = new Float32Array(cells * SUB), farMeans = new Float32Array(cells);
      const xBatch = new Float32Array(4 * 160);

      for (let pass = 0; pass < bundle.passes; pass++) {
        // What the viewer is still owed: the wanted light minus the light of the picks, blurred close and far.
        for (let r = 0; r < rows; r++) {
          const r5 = r * 5, rCol = r * columns;
          for (let col = 0; col < columns; col++) {
            const mOff = pick[rCol + col] * SUB, c3 = col * 3;
            for (let ky = 0; ky < 5; ky++) {
              const at = (r5 + ky) * W + c3, mk = mOff + ky * 3;
              diff[at] = want[at] - maps[mk];
              diff[at + 1] = want[at + 1] - maps[mk + 1];
              diff[at + 2] = want[at + 2] - maps[mk + 2];
            }
          }
        }
        blur(diff, W, H, bundle.close[0], bundle.close[1], tmp, close);
        blur(diff, W, H, bundle.far[0], bundle.far[1], tmp, far);
        for (let r = 0; r < rows; r++) {
          const r5 = r * 5, rCol = r * columns;
          for (let col = 0; col < columns; col++) {
            const idx = rCol + col, dst = idx * SUB, c3 = col * 3;
            let fm = 0;
            for (let ky = 0; ky < 5; ky++) {
              const at = (r5 + ky) * W + c3, k3 = dst + ky * 3;
              closeCells[k3] = close[at] * 4;
              closeCells[k3 + 1] = close[at + 1] * 4;
              closeCells[k3 + 2] = close[at + 2] * 4;
              fm += (far[at] + far[at + 1] + far[at + 2]) * 4;
            }
            farMeans[idx] = fm / SUB;
          }
        }

        // Batched 4-cell refinement pass.
        let ci = 0;
        for (; ci < cells4; ci += 4) {
          for (let b = 0; b < 4; b++) {
            const idx = ci + b;
            const rr = (idx / columns) | 0, cc = idx - rr * columns;
            neighbourhood(closeCells, farMeans, columns, rows, rr, cc, xBatch, b * 160);
          }
          partial4(ref0, 160, 160, xBatch, 0, 160, h1Buf, 0, rhidden, false, refBase, ci * rhidden, rhidden, true);
          dense4(ref2, h1Buf, 0, rhidden, h2Buf, 0, rhidden, true);
          dense4(ref4, h2Buf, 0, rhidden, cBuf, 0, emb, false);
          const l0 = ci * A, l1 = l0 + A, l2 = l1 + A, l3 = l2 + A;
          const c1 = emb, c2 = emb * 2, c3 = emb * 3;
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
          let t0 = -Infinity, t1 = -Infinity, t2 = -Infinity, t3 = -Infinity;
          for (let a = 0; a < A; a++) {
            const bv = rgB[a], aE = a * emb;
            let s0 = bv, s1 = bv, s2 = bv, s3 = bv;
            let k = 0;
            for (; k < emb4; k += 4) {
              const w0 = rgW[aE + k], w1 = rgW[aE + k + 1], w2 = rgW[aE + k + 2], w3 = rgW[aE + k + 3];
              s0 += cBuf[k] * w0 + cBuf[k + 1] * w1 + cBuf[k + 2] * w2 + cBuf[k + 3] * w3;
              s1 += cBuf[c1 + k] * w0 + cBuf[c1 + k + 1] * w1 + cBuf[c1 + k + 2] * w2 + cBuf[c1 + k + 3] * w3;
              s2 += cBuf[c2 + k] * w0 + cBuf[c2 + k + 1] * w1 + cBuf[c2 + k + 2] * w2 + cBuf[c2 + k + 3] * w3;
              s3 += cBuf[c3 + k] * w0 + cBuf[c3 + k + 1] * w1 + cBuf[c3 + k + 2] * w2 + cBuf[c3 + k + 3] * w3;
            }
            for (; k < emb; k++) {
              const wv = rgW[aE + k];
              s0 += cBuf[k] * wv; s1 += cBuf[c1 + k] * wv; s2 += cBuf[c2 + k] * wv; s3 += cBuf[c3 + k] * wv;
            }
            const v0 = (logits[l0 + a] += s0); if (v0 > t0) { t0 = v0; b0 = a; }
            const v1 = (logits[l1 + a] += s1); if (v1 > t1) { t1 = v1; b1 = a; }
            const v2 = (logits[l2 + a] += s2); if (v2 > t2) { t2 = v2; b2 = a; }
            const v3 = (logits[l3 + a] += s3); if (v3 > t3) { t3 = v3; b3 = a; }
          }
          pick[ci] = allowed[b0]; pick[ci + 1] = allowed[b1]; pick[ci + 2] = allowed[b2]; pick[ci + 3] = allowed[b3];
        }
        for (; ci < cells; ci++) {
          const rr = (ci / columns) | 0, cc = ci - rr * columns;
          neighbourhood(closeCells, farMeans, columns, rows, rr, cc, xBatch, 0);
          partial1(ref0, 160, 160, xBatch, 0, h1Buf, 0, false, refBase, ci * rhidden, true);
          dense1(ref2, h1Buf, 0, h2Buf, 0, true);
          dense1(ref4, h2Buf, 0, cBuf, 0, false);
          const l0 = ci * A;
          let best = 0, top = -Infinity;
          for (let a = 0; a < A; a++) {
            let s = rgB[a];
            const aE = a * emb;
            for (let k = 0; k < emb; k++) s += cBuf[k] * rgW[aE + k];
            const v = (logits[l0 + a] += s);
            if (v > top) { top = v; best = a; }
          }
          pick[ci] = allowed[best];
        }
      }
      return pick;
    },
  };
}
