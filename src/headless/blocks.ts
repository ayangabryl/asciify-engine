import { levelsOf, resolveHeadlessDitherPalette, type AsciiGrid, type AsciiPixels } from './grid';
import { ditherPixels } from '../studio/dither';
import { DITHER_ALGORITHMS, type DitherAlgorithm } from '../studio/model';

/**
 * Sub-cell modes: each character cell holds several pixels as dots or blocks, for the most detail a terminal, a README or a
 * text field can show. `braille` 2 by 4 dots a cell, `half` (▀ ▄ █) 1 by 2, `quad` (▖ ▞ ▙ …) 2 by 2, `sextant` (🬀 … 2 by 3,
 * Unicode's Symbols for Legacy Computing), and `octant` (𜴀 … 2 by 4 solid blocks, Unicode 16.0 Symbols for Legacy Computing
 * Supplement). With `color`, each cell is split into its lighter and darker pixels, which become its foreground and background
 * colours (`colors` and `backgrounds`), as terminal image viewers draw; without, pixels are lit or not by tone, dithered.
 */
export type BlockMode = 'braille' | 'half' | 'quad' | 'sextant' | 'octant';

export interface BlockGridOptions {
  /** Characters across. Default 80. Alias: `cols`. */
  columns?: number;
  /** Alias for `columns`. */
  cols?: number;
  /** Rows; default from the picture's aspect and `cellAspect`. */
  rows?: number;
  /** Height over width of a character where it is shown. Default 2 (a terminal's cells). */
  cellAspect?: number;
  /** Default `'braille'`. */
  mode?: BlockMode;
  /** Two colours a cell from the picture (half, quad and sextant), or the dots' colour (braille). Default false. */
  color?: boolean;
  /** The ground the art sits on: lit pixels are the picture's light on `'dark'`, its dark on `'light'`. Default `'dark'`. */
  background?: 'dark' | 'light';
  /**
   * Dithering mode: `'diffuse'` (default without colour; `true` too), `'ordered'` (8×8 Bayer), `false`/`'none'` (plain threshold),
   * or any of the 19 OKLab `DITHER_ALGORITHMS` (`'atkinson'`, `'floyd-steinberg'`, `'bayer8'`, `'blue-noise'`, `'riemersma'`, …).
   * Also honoured when `color: true` (pre-dithers sub-pixels in perceptual OKLab before 2-colour partitioning).
   */
  dither?: boolean | 'diffuse' | 'ordered' | DitherAlgorithm;
  /**
   * Optional target palette for OKLab dithering or colour quantization: a named palette from `PALETTES`, `SHADER_PALETTES`,
   * or `STUDIO_PALETTES` (`'nord'`, `'thermal-violet'`, `'gameboy'`, `'pico8'`, …), a single `#hex`, comma-separated `#hex`
   * stops, or a custom `#hex[]` array.
   */
  palette?: string | readonly string[];
  /** `'auto'` stretches the 1st to 99th percentile of tone to full range (default); `'none'` keeps it. */
  levels?: 'auto' | 'none';
  /** Tone threshold, 0–1, for lit pixels without colour. Default 0.5. */
  threshold?: number;
}

const LAYOUT: Record<BlockMode, [number, number]> = { braille: [2, 4], half: [1, 2], quad: [2, 2], sextant: [2, 3], octant: [2, 4] };
// Braille lookup table by 8-bit pixel mask (bit i is pixel i row-by-row), eliminating nested loops per cell.
const BRAILLE_MAP: readonly string[] = (() => {
  const bits = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];
  const out: string[] = new Array(256);
  for (let m = 0; m < 256; m++) {
    let code = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) if (m & (1 << (y * 2 + x))) code |= bits[y][x];
    out[m] = String.fromCharCode(0x2800 + code);
  }
  return out;
})();
const HALF_MAP = [' ', '▀', '▄', '█'];
// Quadrants by bits (top-left 1, top-right 2, bottom-left 4, bottom-right 8).
const QUAD = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█';
// Sextants by bits (rows top to bottom, left then right: 1, 2, 4, 8, 16, 32). Unicode leaves out the four that already exist
// as space, left half, right half and full block.
const SEXTANT = (() => {
  const out: string[] = [];
  let code = 0x1fb00;
  for (let bits = 0; bits < 64; bits++) {
    if (bits === 0) out.push(' ');
    else if (bits === 63) out.push('█');
    else if (bits === 21) out.push('▌');
    else if (bits === 42) out.push('▐');
    else out.push(String.fromCodePoint(code++));
  }
  return out;
})();
// Unicode 16.0 Block Octants (2×4 solid blocks, bits 0..7 row-major: 1,2 / 4,8 / 16,32 / 64,128).
// The 26 patterns already encoded in Space, Block Elements, Symbols for Legacy Computing, and U+1CEA0..U+1CEAF
// map to their canonical code points; the remaining 230 patterns occupy U+1CD00..U+1CDE5 in strictly ascending bitmask order.
const OCTANT_EXISTING: Readonly<Record<number, number>> = {
  0x00: 0x0020, 0x01: 0x1cea8, 0x02: 0x1ceab, 0x03: 0x1fb82,
  0x05: 0x2598, 0x0a: 0x259d, 0x0f: 0x2580, 0x14: 0x1fbe6,
  0x28: 0x1fbe7, 0x3f: 0x1fb85, 0x40: 0x1cea3, 0x50: 0x2596,
  0x55: 0x258c, 0x5a: 0x259e, 0x5f: 0x259b, 0x80: 0x1cea0,
  0xa0: 0x2597, 0xa5: 0x259a, 0xaa: 0x2590, 0xaf: 0x259c,
  0xc0: 0x2582, 0xf0: 0x2584, 0xf5: 0x2599, 0xfa: 0x259f,
  0xfc: 0x2586, 0xff: 0x2588,
};
/** Exact 256-entry Unicode 16.0 octant lookup table indexed by 8-bit row-major pixel mask. @internal */
export const OCTANT_MAP: readonly string[] = (() => {
  const out: string[] = new Array(256);
  let code = 0x1cd00;
  for (let bits = 0; bits < 256; bits++) {
    const existing = OCTANT_EXISTING[bits];
    out[bits] = String.fromCodePoint(existing !== undefined ? existing : code++);
  }
  return out;
})();
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// 8x8 Bayer ordered matrix for smoother ordered Braille / monochrome sextants (4x finer than 4x4!)
const BAYER8 = new Float32Array(64);
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) {
    const q = BAYER[(y >> 1) * 4 + (x >> 1)];
    const sub = ((y & 1) << 1) | (x & 1);
    const subRank = sub === 0 ? 0 : sub === 3 ? 1 : sub === 2 ? 2 : 3;
    BAYER8[y * 8 + x] = (q * 4 + subRank + 0.5) / 64;
  }
}
const OKLAB_DITHER_SET = new Set<string>(DITHER_ALGORITHMS.filter(a => a !== 'none'));
const LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const toSrgb = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

/** Exact linear-RGB -> perceptual OKLab (L, a, b) for globally optimal 2-color cell partitioning. */
function linRgbToOklab(r: number, g: number, b: number, out: Float32Array, off: number): void {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  out[off] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  out[off + 1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  out[off + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
}

// Reusable per-cell scratch arrays for color block partitioning (eliminates 50k+ TypedArray allocations per frame).
const cellLab = new Float32Array(8 * 3);
const cellR = new Float32Array(8);
const cellG = new Float32Array(8);
const cellB = new Float32Array(8);
// O(1) incremental subset-sum DP tables for up to 127 half-masks (octant M=8 -> halfMasks=127, sextant M=6 -> 31).
const dpL = new Float64Array(128);
const dpA = new Float64Array(128);
const dpB = new Float64Array(128);
const dpCnt = new Uint8Array(128);

const finiteBound = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function quantizeRgbBufferOklab(
  rgb: Uint8Array,
  columns: number,
  rows: number,
  pal: { palette: string; colors: string[] },
): void {
  const n = columns * rows;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    rgba[i * 4] = rgb[i * 3];
    rgba[i * 4 + 1] = rgb[i * 3 + 1];
    rgba[i * 4 + 2] = rgb[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }
  ditherPixels(rgba, columns, rows, {
    algorithm: 'bayer8',
    palette: pal.palette,
    colors: pal.colors,
    colorSpace: 'oklab',
    linear: true,
    serpentine: true,
    amount: 0,
    threshold: 0.5,
    scale: 1,
    motion: 'none',
    speed: 0,
  });
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = rgba[i * 4];
    rgb[i * 3 + 1] = rgba[i * 4 + 1];
    rgb[i * 3 + 2] = rgba[i * 4 + 2];
  }
}

/** Pixels to a grid of sub-cell characters (see `BlockMode`). Pure and synchronous, like `toAsciiGrid`. */
export function toBlockGrid(pixels: AsciiPixels, options: BlockGridOptions = {}): AsciiGrid {
  const { width, height, data } = pixels, channels = pixels.channels ?? 4;
  if (!(width > 0 && height > 0) || data.length < width * height * channels) throw new Error('toBlockGrid needs width × height × channels pixel values.');
  const mode = options.mode ?? 'braille', [sx, sy] = LAYOUT[mode];
  const columns = Math.round(finiteBound(options.columns ?? options.cols, 80, 1, 2000));
  const cellAspect = finiteBound(options.cellAspect, 2, 0.25, 8);
  const rows = Math.round(finiteBound(options.rows, Math.max(1, Math.round((columns * (height / width)) / cellAspect)), 1, 2000));
  const light = options.background === 'light', color = !!options.color;
  const explicitPal = resolveHeadlessDitherPalette(options.palette);
  const pw = columns * sx, ph = rows * sy, n = pw * ph;
  const glyphMap = mode === 'half' ? HALF_MAP : mode === 'quad' ? QUAD : mode === 'sextant' ? SEXTANT : mode === 'octant' ? OCTANT_MAP : BRAILLE_MAP;

  // Each sub-pixel the average light of its box of picture pixels (transparency shows the ground).
  const red = new Float32Array(n), green = new Float32Array(n), blue = new Float32Array(n), count = new Float32Array(n);
  const cover = channels === 4 ? new Float32Array(n) : null;
  const ground = light ? 1 : 0;

  // Precompute pixel-x -> sub-pixel-x once (eliminates 2M float divisions on 1080p!).
  const pxOf = new Int32Array(width);
  for (let x = 0; x < width; x++) {
    const px = Math.floor((x * pw) / width);
    pxOf[x] = px < pw ? px : pw - 1;
  }

  if (channels === 4) {
    const cov = cover!;
    const inv255 = 1 / 255;
    for (let y = 0; y < height; y++) {
      let py = Math.floor((y * ph) / height);
      if (py >= ph) py = ph - 1;
      const pRow = py * pw;
      let i = y * width * 4;
      for (let x = 0; x < width; x++, i += 4) {
        const p = pRow + pxOf[x];
        let r = LINEAR[data[i] & 255];
        let g = LINEAR[data[i + 1] & 255];
        let b = LINEAR[data[i + 2] & 255];
        const a8 = data[i + 3] & 255;
        if (a8 === 255) {
          cov[p] += 1;
        } else {
          const a = a8 * inv255, g0 = ground * (1 - a);
          r = r * a + g0; g = g * a + g0; b = b * a + g0;
          cov[p] += a;
        }
        red[p] += r; green[p] += g; blue[p] += b; count[p]++;
      }
    }
  } else if (channels === 3) {
    for (let y = 0; y < height; y++) {
      let py = Math.floor((y * ph) / height);
      if (py >= ph) py = ph - 1;
      const pRow = py * pw;
      let i = y * width * 3;
      for (let x = 0; x < width; x++, i += 3) {
        const p = pRow + pxOf[x];
        red[p] += LINEAR[data[i] & 255];
        green[p] += LINEAR[data[i + 1] & 255];
        blue[p] += LINEAR[data[i + 2] & 255];
        count[p]++;
      }
    }
  } else {
    for (let y = 0; y < height; y++) {
      let py = Math.floor((y * ph) / height);
      if (py >= ph) py = ph - 1;
      const pRow = py * pw;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const p = pRow + pxOf[x];
        const v = LINEAR[data[row + x] & 255];
        red[p] += v; green[p] += v; blue[p] += v; count[p]++;
      }
    }
  }

  // A picture smaller than the grid's sub-pixels leaves some with no pixel in them: they take the pixel under their centre.
  if (width < pw || height < ph) {
    for (let py = 0; py < ph; py++) {
      const pRow = py * pw;
      const y = Math.min(height - 1, Math.floor(((py + 0.5) * height) / ph));
      for (let px = 0; px < pw; px++) {
        const p = pRow + px;
        if (count[p]) continue;
        const x = Math.min(width - 1, Math.floor(((px + 0.5) * width) / pw));
        const i = (y * width + x) * channels;
        let r: number, g: number, b: number;
        if (channels === 1) r = g = b = LINEAR[data[i] & 255];
        else { r = LINEAR[data[i] & 255]; g = LINEAR[data[i + 1] & 255]; b = LINEAR[data[i + 2] & 255]; }
        if (channels === 4) { const a = (data[i + 3] & 255) / 255; r = r * a + ground * (1 - a); g = g * a + ground * (1 - a); b = b * a + ground * (1 - a); cover![p] = a; }
        red[p] = r; green[p] = g; blue[p] = b; count[p] = 1;
      }
    }
  }

  const lines: string[] = [];
  const fg = color ? new Uint8Array(columns * rows * 3) : null;
  const bg = color && mode !== 'braille' ? new Uint8Array(columns * rows * 3) : null;

  if (color && mode !== 'braille') {
    for (let p = 0; p < n; p++) {
      const k = count[p] > 1 ? count[p] : 1;
      red[p] /= k; green[p] /= k; blue[p] /= k;
    }
    // Honor explicit `dither` and/or `palette` when `color: true` by pre-dithering/quantizing sub-pixels in OKLab,
    // preserving transparent pixel alpha (0) so transparent regions never bleed error into opaque edges.
    const explicitColorDither: DitherAlgorithm | null =
      options.dither === true || options.dither === 'diffuse'
        ? 'floyd-steinberg'
        : options.dither === 'ordered'
          ? 'bayer8'
          : typeof options.dither === 'string' && OKLAB_DITHER_SET.has(options.dither)
            ? options.dither as DitherAlgorithm
            : null;
    if (explicitColorDither || explicitPal) {
      const rgba = new Uint8ClampedArray(n * 4);
      for (let p = 0; p < n; p++) {
        const covA = cover && count[p] > 0 ? cover[p] / count[p] : 1;
        if (covA < 0.5) {
          rgba[p * 4] = 0; rgba[p * 4 + 1] = 0; rgba[p * 4 + 2] = 0; rgba[p * 4 + 3] = 0;
        } else {
          const sr = covA < 1 ? Math.max(0, Math.min(1, (red[p] - ground * (1 - covA)) / covA)) : red[p];
          const sg = covA < 1 ? Math.max(0, Math.min(1, (green[p] - ground * (1 - covA)) / covA)) : green[p];
          const sb = covA < 1 ? Math.max(0, Math.min(1, (blue[p] - ground * (1 - covA)) / covA)) : blue[p];
          rgba[p * 4] = toSrgb(sr);
          rgba[p * 4 + 1] = toSrgb(sg);
          rgba[p * 4 + 2] = toSrgb(sb);
          rgba[p * 4 + 3] = Math.max(1, Math.round(covA * 255));
        }
      }
      ditherPixels(rgba, pw, ph, {
        algorithm: explicitColorDither ?? 'bayer8',
        palette: explicitPal ? explicitPal.palette : 'original',
        colors: explicitPal ? explicitPal.colors : [],
        colorSpace: 'oklab',
        linear: true,
        serpentine: true,
        amount: explicitColorDither ? 1 : 0,
        threshold: options.threshold ?? 0.5,
        scale: 1,
        motion: 'none',
        speed: 0,
      });
      for (let p = 0; p < n; p++) {
        const covA = cover && count[p] > 0 ? cover[p] / count[p] : 1;
        if (covA < 0.5) continue;
        const dr = LINEAR[rgba[p * 4]];
        const dg = LINEAR[rgba[p * 4 + 1]];
        const db = LINEAR[rgba[p * 4 + 2]];
        if (covA < 1) {
          red[p] = dr * covA + ground * (1 - covA);
          green[p] = dg * covA + ground * (1 - covA);
          blue[p] = db * covA + ground * (1 - covA);
        } else {
          red[p] = dr;
          green[p] = dg;
          blue[p] = db;
        }
      }
    }
    const M = sx * sy;
    const invM = 1 / M;
    const fullBits = (1 << M) - 1;
    const halfMasks = (1 << (M - 1)) - 1;
    let alpha: Uint8Array | null = null;
    dpL[0] = 0; dpA[0] = 0; dpB[0] = 0; dpCnt[0] = 0;

    for (let r = 0; r < rows; r++) {
      let line = '';
      const rSy = r * sy;
      for (let c = 0; c < columns; c++) {
        const cSx = c * sx;
        if (cover) {
          let covered = 0, seen = 0;
          for (let y = 0; y < sy; y++) {
            const pBase = (rSy + y) * pw + cSx;
            for (let x = 0; x < sx; x++) { const p = pBase + x; covered += cover[p]; seen += count[p]; }
          }
          const share = seen ? covered / seen : 0;
          if (share < 1 - 1e-6) {
            alpha ??= new Uint8Array(columns * rows).fill(255);
            const at = (r * columns + c) * 3, cell = r * columns + c;
            let bits = 0, on = 0, sr = 0, sg = 0, sb = 0;
            for (let y = 0; y < sy; y++) {
              const pBase = (rSy + y) * pw + cSx;
              for (let x = 0; x < sx; x++) {
                const p = pBase + x, a = count[p] ? cover[p] / count[p] : 0;
                if (a < 0.5) continue;
                bits |= 1 << (y * sx + x); on++;
                sr += (red[p] - ground * (1 - a)) / a; sg += (green[p] - ground * (1 - a)) / a; sb += (blue[p] - ground * (1 - a)) / a;
              }
            }
            if (!on) {
              alpha[cell] = 0;
              fg![at] = fg![at + 1] = fg![at + 2] = bg![at] = bg![at + 1] = bg![at + 2] = light ? 255 : 0;
              line += ' ';
              continue;
            }
            alpha[cell] = Math.max(1, Math.min(254, Math.round(share * 255)));
            fg![at] = bg![at] = toSrgb(sr / on); fg![at + 1] = bg![at + 1] = toSrgb(sg / on); fg![at + 2] = bg![at + 2] = toSrgb(sb / on);
            line += glyphMap[bits];
            continue;
          }
        }
        // Globally optimal 3D OKLab 2-color bipartition across ALL unique sub-cell bitmasks using O(1) incremental bitmask DP.
        let sumL = 0, sumA = 0, sumB = 0;
        let totR = 0, totG = 0, totB = 0;
        let idx = 0;
        for (let y = 0; y < sy; y++) {
          const pBase = (rSy + y) * pw + cSx;
          for (let x = 0; x < sx; x++) {
            const p = pBase + x;
            const cr = red[p], cg = green[p], cb = blue[p];
            cellR[idx] = cr; cellG[idx] = cg; cellB[idx] = cb;
            totR += cr; totG += cg; totB += cb;
            const o3 = idx * 3;
            linRgbToOklab(cr, cg, cb, cellLab, o3);
            sumL += cellLab[o3];
            sumA += cellLab[o3 + 1];
            sumB += cellLab[o3 + 2];
            idx++;
          }
        }

        const meanL = sumL * invM, meanA = sumA * invM, meanB = sumB * invM;
        let spread2 = 0;
        for (let i = 0; i < M; i++) {
          const o3 = i * 3;
          const dL = cellLab[o3] - meanL;
          const dA = cellLab[o3 + 1] - meanA;
          const dB = cellLab[o3 + 2] - meanB;
          spread2 += dL * dL + dA * dA + dB * dB;
        }

        const at = (r * columns + c) * 3;
        if (spread2 < 2.5e-5) {
          fg![at] = bg![at] = toSrgb(totR / M);
          fg![at + 1] = bg![at + 1] = toSrgb(totG / M);
          fg![at + 2] = bg![at + 2] = toSrgb(totB / M);
          line += glyphMap[fullBits];
          continue;
        }

        // Exact exhaustive search over the 2^(M-1)-1 unique 2-partitions in O(1) per mask via lowest-set-bit DP.
        let bestMask = 1;
        let bestScore = -1;
        for (let mask = 1; mask <= halfMasks; mask++) {
          const prev = mask & (mask - 1);
          const bit = 31 - Math.clz32(mask ^ prev);
          const o3 = bit * 3;
          const l1 = dpL[prev] + cellLab[o3];
          const a1 = dpA[prev] + cellLab[o3 + 1];
          const b1 = dpB[prev] + cellLab[o3 + 2];
          const cnt1 = dpCnt[prev] + 1;
          dpL[mask] = l1; dpA[mask] = a1; dpB[mask] = b1; dpCnt[mask] = cnt1;
          const cnt0 = M - cnt1;
          const l0 = sumL - l1, a0 = sumA - a1, b0 = sumB - b1;
          const score = (l1 * l1 + a1 * a1 + b1 * b1) / cnt1 + (l0 * l0 + a0 * a0 + b0 * b0) / cnt0;
          if (score > bestScore) {
            bestScore = score;
            bestMask = mask;
          }
        }

        // Orient foreground cluster to the brighter OKLab L cluster for consistent terminal/SVG rendering.
        const c1 = dpCnt[bestMask];
        const c0 = M - c1;
        const l1 = dpL[bestMask];
        let r1 = 0, g1 = 0, b1 = 0;
        for (let i = 0; i < M; i++) {
          if (bestMask & (1 << i)) { r1 += cellR[i]; g1 += cellG[i]; b1 += cellB[i]; }
        }
        const avgL1 = l1 / c1;
        const avgL0 = (sumL - l1) / c0;
        let bits = bestMask;
        let fgR: number, fgG: number, fgB: number, bgR: number, bgG: number, bgB: number;
        if (avgL1 >= avgL0) {
          fgR = r1 / c1; fgG = g1 / c1; fgB = b1 / c1;
          bgR = (totR - r1) / c0; bgG = (totG - g1) / c0; bgB = (totB - b1) / c0;
        } else {
          bits = fullBits ^ bestMask;
          fgR = (totR - r1) / c0; fgG = (totG - g1) / c0; fgB = (totB - b1) / c0;
          bgR = r1 / c1; bgG = g1 / c1; bgB = b1 / c1;
        }
        fg![at] = toSrgb(fgR); fg![at + 1] = toSrgb(fgG); fg![at + 2] = toSrgb(fgB);
        bg![at] = toSrgb(bgR); bg![at + 1] = toSrgb(bgG); bg![at + 2] = toSrgb(bgB);
        line += glyphMap[bits];
      }
      lines.push(line);
    }
    if (explicitPal) {
      if (fg) quantizeRgbBufferOklab(fg, columns, rows, explicitPal);
      if (bg) quantizeRgbBufferOklab(bg, columns, rows, explicitPal);
    }
    return { columns, rows, lines, colors: fg, backgrounds: bg, alpha, background: light ? 'light' : 'dark', cellAspect };
  }

  // One colour: each pixel lit by tone, after levels, dithered.
  const tone = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const k = count[p] > 1 ? count[p] : 1;
    const rr = red[p] / k, gg = green[p] / k, bb = blue[p] / k;
    red[p] = rr; green[p] = gg; blue[p] = bb;
    const l = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
    tone[p] = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  }
  const [lo, hi] = options.levels === 'none' ? [0, 1] : levelsOf(tone);
  const span = 1 / Math.max(hi - lo, 1e-3), want = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    let t = (tone[p] - lo) * span;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    want[p] = light ? 1 - t : t;
  }
  const threshold = options.threshold ?? 0.5;
  const rawDither = options.dither === true ? 'diffuse' : options.dither === 'none' ? false : options.dither ?? 'diffuse';
  const oklabAlgo: DitherAlgorithm | null = typeof rawDither === 'string' && OKLAB_DITHER_SET.has(rawDither) ? rawDither as DitherAlgorithm : null;
  const lit = new Uint8Array(n);
  if (oklabAlgo) {
    // 1-bit perceptual OKLab dither directly on the sub-pixel grid using any of the 19 Studio algorithms,
    // keeping transparent pixels at alpha = 0 so transparent margins never bleed dither error.
    const rgba = new Uint8ClampedArray(n * 4);
    for (let p = 0; p < n; p++) {
      const covA = cover && count[p] > 0 ? cover[p] / count[p] : 1;
      if (covA < 0.5) {
        rgba[p * 4] = 0; rgba[p * 4 + 1] = 0; rgba[p * 4 + 2] = 0; rgba[p * 4 + 3] = 0;
      } else {
        const v = Math.max(0, Math.min(255, Math.round(want[p] * 255)));
        rgba[p * 4] = v; rgba[p * 4 + 1] = v; rgba[p * 4 + 2] = v; rgba[p * 4 + 3] = Math.max(1, Math.round(covA * 255));
      }
    }
    ditherPixels(rgba, pw, ph, {
      algorithm: oklabAlgo,
      palette: 'custom',
      colors: ['#000000', '#ffffff'],
      colorSpace: 'oklab',
      linear: true,
      serpentine: true,
      amount: 1,
      threshold,
      scale: 1,
      motion: 'none',
      speed: 0,
    });
    for (let p = 0; p < n; p++) lit[p] = rgba[p * 4 + 3] > 0 && rgba[p * 4] >= 128 ? 1 : 0;
    if (color) {
      const cRgba = new Uint8ClampedArray(n * 4);
      for (let p = 0; p < n; p++) {
        const covA = cover && count[p] > 0 ? cover[p] / count[p] : 1;
        if (covA < 0.5) {
          cRgba[p * 4] = 0; cRgba[p * 4 + 1] = 0; cRgba[p * 4 + 2] = 0; cRgba[p * 4 + 3] = 0;
        } else {
          cRgba[p * 4] = toSrgb(red[p]);
          cRgba[p * 4 + 1] = toSrgb(green[p]);
          cRgba[p * 4 + 2] = toSrgb(blue[p]);
          cRgba[p * 4 + 3] = Math.max(1, Math.round(covA * 255));
        }
      }
      ditherPixels(cRgba, pw, ph, {
        algorithm: oklabAlgo,
        palette: explicitPal ? explicitPal.palette : 'original',
        colors: explicitPal ? explicitPal.colors : [],
        colorSpace: 'oklab',
        linear: true,
        serpentine: true,
        amount: 1,
        threshold,
        scale: 1,
        motion: 'none',
        speed: 0,
      });
      for (let p = 0; p < n; p++) {
        if (cRgba[p * 4 + 3] === 0) continue;
        red[p] = LINEAR[cRgba[p * 4]];
        green[p] = LINEAR[cRgba[p * 4 + 1]];
        blue[p] = LINEAR[cRgba[p * 4 + 2]];
      }
    }
  } else if (rawDither === 'diffuse') {
    for (let y = 0; y < ph; y++) {
      const rev = (y & 1) === 1;
      const dir = rev ? -1 : 1;
      const hasNextRow = y + 1 < ph;
      const yOff = y * pw;
      for (let step = 0; step < pw; step++) {
        const x = rev ? pw - 1 - step : step;
        const p = yOff + x, v = want[p];
        const on = v > threshold ? 1 : 0;
        lit[p] = on;
        const error = v - on;
        const nx = x + dir;
        if (nx >= 0 && nx < pw) want[p + dir] += error * 0.4375;
        if (hasNextRow) {
          const px = x - dir;
          if (px >= 0 && px < pw) want[p + pw - dir] += error * 0.1875;
          want[p + pw] += error * 0.3125;
          if (nx >= 0 && nx < pw) want[p + pw + dir] += error * 0.0625;
        }
      }
    }
  } else if (rawDither === 'ordered') {
    for (let y = 0; y < ph; y++) {
      const bRow = (y & 7) * 8;
      const yOff = y * pw;
      for (let x = 0; x < pw; x++) {
        const p = yOff + x;
        lit[p] = want[p] > BAYER8[bRow + (x & 7)] ? 1 : 0;
      }
    }
  } else {
    for (let p = 0; p < n; p++) lit[p] = want[p] > threshold ? 1 : 0;
  }

  for (let r = 0; r < rows; r++) {
    let line = '';
    const rSy = r * sy;
    for (let c = 0; c < columns; c++) {
      let bits = 0, on = 0, sr = 0, sg = 0, sb = 0;
      const cSx = c * sx;
      for (let y = 0; y < sy; y++) {
        const pBase = (rSy + y) * pw + cSx;
        const bRow = y * sx;
        for (let x = 0; x < sx; x++) {
          const p = pBase + x;
          if (lit[p]) {
            bits |= 1 << (bRow + x);
            if (fg) { on++; sr += red[p]; sg += green[p]; sb += blue[p]; }
          }
        }
      }
      if (fg) {
        const at = (r * columns + c) * 3;
        if (on) {
          const inv = 1 / on;
          fg[at] = toSrgb(sr * inv); fg[at + 1] = toSrgb(sg * inv); fg[at + 2] = toSrgb(sb * inv);
        } else {
          fg[at] = fg[at + 1] = fg[at + 2] = 0;
        }
      }
      line += glyphMap[bits];
    }
    lines.push(line);
  }
  if (fg && explicitPal) {
    quantizeRgbBufferOklab(fg, columns, rows, explicitPal);
  }
  return { columns, rows, lines, colors: fg, backgrounds: null, background: light ? 'light' : 'dark', cellAspect };
}
