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
    for (let c = 0; c < layer.cols; c++) { const v = raw[r * layer.cols + c]; w[r * layer.cols + c] = (v > 127 ? v - 256 : v) * s; }
  }
  return { rows: layer.rows, cols: layer.cols, w, b: Float32Array.from(layer.bias) };
}

/** out = layer(x), with SiLU when `act`. */
function dense(L: Dense, x: Float32Array, xAt: number, out: Float32Array, act: boolean) {
  const { rows, cols, w, b } = L;
  for (let r = 0; r < rows; r++) {
    let s = b[r];
    const at = r * cols;
    for (let c = 0; c < cols; c++) s += w[at + c] * x[xAt + c];
    out[r] = act ? s / (1 + Math.exp(-s)) : s;
  }
}

/** out[outAt..] = W[:, from..from+n] · x[xAt..] (+ bias when `withBias`), no activation: part of a layer's inputs. */
function partial(L: Dense, from: number, n: number, x: Float32Array, xAt: number, out: Float32Array, outAt: number, withBias: boolean) {
  const { rows, cols, w, b } = L;
  for (let r = 0; r < rows; r++) {
    let s = withBias ? b[r] : 0;
    const at = r * cols + from;
    for (let c = 0; c < n; c++) s += w[at + c] * x[xAt + c];
    out[outAt + r] = s;
  }
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Separable Gaussian with replicated edges, as the training's blur. */
function blur(src: Float32Array, w: number, h: number, sx: number, sy: number, tmp: Float32Array, out: Float32Array) {
  const kernel = (sigma: number) => {
    const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(r * 2 + 1);
    let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    return { k, r };
  };
  const X = kernel(sx), Y = kernel(sy);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -X.r; i <= X.r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; a += src[y * w + xx] * X.k[i + X.r]; }
    tmp[y * w + x] = a;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -Y.r; i <= Y.r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; a += tmp[yy * w + x] * Y.k[i + Y.r]; }
    out[y * w + x] = a;
  }
}

/**
 * The 160 inputs of a cell from per-cell values (15 a cell): the 3×3 cells' 15 values (value-major, then the neighbour in
 * row order) and the means of the 5×5 cells around it, edges replicated.
 */
function neighbourhood(cells: Float32Array, means: Float32Array, columns: number, rows: number, r: number, c: number, out: Float32Array, at: number, wideOnly = false) {
  const cl = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  if (!wideOnly) for (let k = 0; k < SUB; k++) {
    let j = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out[at + k * 9 + j++] = cells[(cl(r + dy, rows) * columns + cl(c + dx, columns)) * SUB + k];
  }
  let j = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) out[at + (wideOnly ? 0 : 135) + j++] = means[cl(r + dy, rows) * columns + cl(c + dx, columns)];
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
      dense(n['gly.0'], feat, 0, h, true); dense(n['gly.2'], h, 0, e, false); g.set(e, q * E);
      dense(n['rgly.0'], feat, 0, h, true); dense(n['rgly.2'], h, 0, e, false); rg.set(e, q * E);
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
      const means = new Float32Array(cells);
      for (let i = 0; i < cells; i++) { let s = 0; for (let k = 0; k < SUB; k++) s += target[i * SUB + k]; means[i] = s / SUB; }
      // The first guess, and each cell's context features kept for the refining passes.
      const feats = new Float32Array(cells * 160), logits = new Float32Array(cells * GLYPHS);
      const h1 = new Float32Array(Math.max(hidden, rhidden)), h2 = new Float32Array(Math.max(hidden, rhidden)), c = new Float32Array(emb);
      // The refiner's first layer reads the context and the residual: its context half is the same every pass.
      const refBase = new Float32Array(cells * rhidden);
      for (let r = 0, i = 0; r < rows; r++) for (let col = 0; col < columns; col++, i++) {
        neighbourhood(target, means, columns, rows, r, col, feats, i * 160);
        if (bundle.passes) partial(n['ref.0'], 0, 160, feats, i * 160, refBase, i * rhidden, true);
        dense(n['ctx.0'], feats, i * 160, h1, true); dense(n['ctx.2'], h1, 0, h2, true); dense(n['ctx.4'], h2, 0, c, false);
        for (let a = 0; a < allowed.length; a++) {
          const q = allowed[a];
          let s = g[q * E + emb];
          for (let k = 0; k < emb; k++) s += c[k] * g[q * E + k];
          logits[i * GLYPHS + q] = s;
        }
      }
      const pick = new Int32Array(cells);
      const argmax = () => {
        for (let i = 0; i < cells; i++) {
          let best = allowed[0], top = -Infinity;
          for (let a = 0; a < allowed.length; a++) { const q = allowed[a], v = logits[i * GLYPHS + q]; if (v > top) { top = v; best = q; } }
          pick[i] = best;
        }
      };
      argmax();
      const W = columns * 3, H = rows * 5;
      const want = new Float32Array(W * H), diff = new Float32Array(W * H), tmp = new Float32Array(W * H), close = new Float32Array(W * H), far = new Float32Array(W * H);
      for (let r = 0; r < rows; r++) for (let col = 0; col < columns; col++) for (let k = 0; k < SUB; k++) {
        want[(r * 5 + ((k / 3) | 0)) * W + col * 3 + (k % 3)] = toLinear(target[(r * columns + col) * SUB + k]);
      }
      const closeCells = new Float32Array(cells * SUB), farMeans = new Float32Array(cells);
      const x = new Float32Array(160);
      for (let pass = 0; pass < bundle.passes; pass++) {
        // What the viewer is still owed: the wanted light minus the light of the picks, blurred close and far.
        for (let r = 0; r < rows; r++) for (let col = 0; col < columns; col++) {
          const q = pick[r * columns + col];
          for (let k = 0; k < SUB; k++) { const at = (r * 5 + ((k / 3) | 0)) * W + col * 3 + (k % 3); diff[at] = want[at] - maps[q * SUB + k]; }
        }
        blur(diff, W, H, bundle.close[0], bundle.close[1], tmp, close);
        blur(diff, W, H, bundle.far[0], bundle.far[1], tmp, far);
        for (let r = 0; r < rows; r++) for (let col = 0; col < columns; col++) {
          const i = r * columns + col;
          let fm = 0;
          for (let k = 0; k < SUB; k++) {
            const at = (r * 5 + ((k / 3) | 0)) * W + col * 3 + (k % 3);
            closeCells[i * SUB + k] = close[at] * 4; fm += far[at] * 4;
          }
          farMeans[i] = fm / SUB;
        }
        for (let r = 0, i = 0; r < rows; r++) for (let col = 0; col < columns; col++, i++) {
          // The close residual's 3×3 neighbourhood, then the far residual's 5×5 cell means.
          neighbourhood(closeCells, farMeans, columns, rows, r, col, x, 0);
          partial(n['ref.0'], 160, 160, x, 0, h1, 0, false);
          for (let k = 0; k < rhidden; k++) { const v = h1[k] + refBase[i * rhidden + k]; h1[k] = v / (1 + Math.exp(-v)); }
          dense(n['ref.2'], h1, 0, h2, true); dense(n['ref.4'], h2, 0, c, false);
          for (let a = 0; a < allowed.length; a++) {
            const q = allowed[a];
            let s = rg[q * E + emb];
            for (let k = 0; k < emb; k++) s += c[k] * rg[q * E + k];
            logits[i * GLYPHS + q] += s;
          }
        }
        argmax();
      }
      return pick;
    },
  };
}
