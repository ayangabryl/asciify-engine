import { inflate } from '../decode/inflate';
import { blockShape, boxDrawingShape } from '../headless/format';
import type { AsciiGrid } from '../headless/grid';
import { GLYPH_ATLAS } from './glyph-atlas';
import { EXTRA_GLYPHS, EXTRA_WIDE_GLYPHS } from './glyph-atlas-extra';

/** Runtime-agnostic base64 decoder (works in Browser, Edge/Workers, Deno, Bun, and Node). */
function decodeBase64(b64: string): Uint8Array {
  const G = globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } };
  if (G.Buffer) return new Uint8Array(G.Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/*
 * Grids drawn as pictures, for the command's PNG (APNG when animated), GIF and video output: printable ASCII from glyph
 * masks rasterised from DejaVu Sans Mono, extra symbols/katakana/kanji from compressed alpha masks, and block elements,
 * shades, octants, sextants, braille and box-drawing characters drawn as exact anti-aliased shapes.
 */

export interface Raster { data: Uint8Array; width: number; height: number }
export interface RasterSettings {
  /** Cell height in pixels; the width follows `grid.cellAspect` (default 2, i.e. half of `size`). */
  size: number;
  /** Colours as [r, g, b]: the ink of an uncoloured grid, and the ground (null for transparent). */
  ink: [number, number, number];
  background: [number, number, number] | null;
  /** Use the grid's own colours. */
  color: boolean;
}

let atlas: Uint8Array | null = null, extra: Uint8Array | null = null, extraWide: Uint8Array | null = null;
// The named character sets' narrow non-ASCII characters (dots, shapes, math, stars, half-width katakana) and wide Kanji.
const extraAt = new Map(Array.from(EXTRA_GLYPHS.chars, (char, i) => [char.codePointAt(0)!, i]));
const extraWideAt = new Map(Array.from(EXTRA_WIDE_GLYPHS.chars, (char, i) => [char.codePointAt(0)!, i]));
const MAX_SCALED_CACHE = 64;
const scaled = new Map<string, Uint8Array>();

function getScaled(key: string): Uint8Array | undefined {
  const hit = scaled.get(key);
  if (hit !== undefined) {
    scaled.delete(key);
    scaled.set(key, hit);
  }
  return hit;
}

function setScaled(key: string, mask: Uint8Array): Uint8Array {
  if (scaled.has(key)) scaled.delete(key);
  scaled.set(key, mask);
  while (scaled.size > MAX_SCALED_CACHE) {
    const oldest = scaled.keys().next().value;
    if (oldest === undefined) break;
    scaled.delete(oldest);
  }
  return mask;
}

function scaleAtlasMask(table: Uint8Array, base: number, AW: number, AH: number, w: number, h: number, squareFit = false): Uint8Array {
  const mask = new Uint8Array(w * h);
  // For square Kanji drawn into a tall cell (e.g. aspect 2), fit centered inside the cell width so strokes never distort 2x.
  const fitW = squareFit ? Math.min(w, h) : w;
  const fitH = squareFit ? Math.min(w, h) : h;
  const offX = squareFit ? (w - fitW) * 0.5 : 0;
  const offY = squareFit ? (h - fitH) * 0.5 : 0;
  for (let y = 0; y < h; y++) {
    const fy = y - offY;
    if (fy + 1 <= 0 || fy >= fitH) continue;
    const y0 = Math.max(0, (fy * AH) / fitH), y1 = Math.min(AH, ((fy + 1) * AH) / fitH);
    for (let x = 0; x < w; x++) {
      const fx = x - offX;
      if (fx + 1 <= 0 || fx >= fitW) continue;
      const x0 = Math.max(0, (fx * AW) / fitW), x1 = Math.min(AW, ((fx + 1) * AW) / fitW);
      let sum = 0, area = 0;
      for (let ay = Math.floor(y0); ay < Math.ceil(y1); ay++) for (let ax = Math.floor(x0); ax < Math.ceil(x1); ax++) {
        const cover = (Math.min(ax + 1, x1) - Math.max(ax, x0)) * (Math.min(ay + 1, y1) - Math.max(ay, y0));
        if (cover <= 0) continue;
        sum += table[base + Math.min(AH - 1, ay) * AW + Math.min(AW - 1, ax)] * cover; area += cover;
      }
      mask[y * w + x] = area ? Math.round(sum / area) : 0;
    }
  }
  return mask;
}

/** A character's mask at w × h, averaged down (or up) from the atlas: printable ASCII, narrow symbols/katakana, or wide Kanji. */
function glyphMask(code: number, w: number, h: number): Uint8Array | null {
  const ascii = code >= GLYPH_ATLAS.first && code < GLYPH_ATLAS.first + GLYPH_ATLAS.count;
  const narrowIdx = ascii ? code - GLYPH_ATLAS.first : extraAt.get(code);
  const wideIdx = narrowIdx === undefined ? extraWideAt.get(code) : undefined;
  if (narrowIdx === undefined && wideIdx === undefined) return null;
  const key = `${code}:${w}:${h}`;
  const known = getScaled(key);
  if (known) return known;
  let mask: Uint8Array;
  if (wideIdx !== undefined) {
    const table = (extraWide ??= inflate(decodeBase64(EXTRA_WIDE_GLYPHS.data)));
    const AW = EXTRA_WIDE_GLYPHS.width, AH = EXTRA_WIDE_GLYPHS.height;
    mask = scaleAtlasMask(table, wideIdx * AW * AH, AW, AH, w, h, true);
  } else {
    const table = ascii ? (atlas ??= inflate(decodeBase64(GLYPH_ATLAS.data)))
      : (extra ??= inflate(decodeBase64(EXTRA_GLYPHS.data)));
    const AW = ascii ? GLYPH_ATLAS.width : EXTRA_GLYPHS.width;
    const AH = ascii ? GLYPH_ATLAS.height : EXTRA_GLYPHS.height;
    mask = scaleAtlasMask(table, narrowIdx! * AW * AH, AW, AH, w, h, false);
  }
  return setScaled(key, mask);
}

/** Distance from point (px, py) to line segment (ax, ay)-(bx, by). */
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  if (l2 < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/** A shape's mask: block elements/shades/sextants/octants from rectangles, braille as round dots, box-drawing as anti-aliased strokes. */
function shapeMask(ch: string, w: number, h: number): Uint8Array | null {
  const key = `${ch}:${w}:${h}`;
  const known = getScaled(key);
  if (known) return known;
  const code = ch.codePointAt(0) ?? 0, block = blockShape(ch);
  let mask: Uint8Array | null = null;
  if (block) {
    mask = new Uint8Array(w * h);
    const level = Math.round(255 * (block.alpha ?? 1));
    for (const [x0, x1, y0, y1] of block.rects) {
      // Edges at exact fractions of the cell, partly covered pixels by their share.
      const px0 = (x0 / 8) * w, px1 = (x1 / 8) * w, py0 = (y0 / 24) * h, py1 = (y1 / 24) * h;
      for (let y = Math.floor(py0); y < Math.ceil(py1); y++) for (let x = Math.floor(px0); x < Math.ceil(px1); x++) {
        const cover = (Math.min(x + 1, px1) - Math.max(x, px0)) * (Math.min(y + 1, py1) - Math.max(y, py0));
        const i = y * w + x;
        if (i >= 0 && i < mask.length) mask[i] = Math.min(255, mask[i] + Math.round(level * cover));
      }
    }
  } else if (code >= 0x2801 && code <= 0x28ff) {
    mask = new Uint8Array(w * h);
    const bits = code - 0x2800, r = Math.max(0.6, Math.min(w / 4, h / 8) * 0.72);
    const dots: [number, number, number][] = [[0x01, 0, 0], [0x02, 0, 1], [0x04, 0, 2], [0x40, 0, 3], [0x08, 1, 0], [0x10, 1, 1], [0x20, 1, 2], [0x80, 1, 3]];
    for (const [bit, dx, dy] of dots) {
      if (!(bits & bit)) continue;
      const cx = ((dx + 0.5) / 2) * w, cy = ((dy + 0.5) / 4) * h;
      for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        // Coverage of the pixel by the disc, sampled 4 × 4.
        let inside = 0;
        for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) { const ddx = x + (sx + 0.5) / 4 - cx, ddy = y + (sy + 0.5) / 4 - cy; if (ddx * ddx + ddy * ddy <= r * r) inside++; }
        mask[y * w + x] = Math.max(mask[y * w + x], Math.round((inside / 16) * 255));
      }
    }
  } else if (code >= 0x2500 && code <= 0x257f) {
    const box = boxDrawingShape(ch);
    if (box) {
      mask = new Uint8Array(w * h);
      const lightHalf = Math.max(0.55, Math.min(w, h) * 0.068);
      const heavyHalf = lightHalf * 1.9;
      // Flatten quadratic Bézier arcs into short segments for crisp raster anti-aliasing.
      const segs: [number, number, number, number, number][] = box.lines.map(
        ([ax, ay, bx, by, heavy]) => [ax * w, ay * h, bx * w, by * h, heavy ? heavyHalf : lightHalf],
      );
      for (const [ax, ay, cx, cy, bx, by] of box.arcs) {
        const steps = 8;
        let px = ax * w, py = ay * h;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps, u = 1 - t;
          const nx = (u * u * ax + 2 * u * t * cx + t * t * bx) * w;
          const ny = (u * u * ay + 2 * u * t * cy + t * t * by) * h;
          segs.push([px, py, nx, ny, lightHalf]);
          px = nx; py = ny;
        }
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let best = 0;
        for (const [ax, ay, bx, by, hr] of segs) {
          const d = distToSeg(x + 0.5, y + 0.5, ax, ay, bx, by);
          const cov = Math.max(0, Math.min(1, hr + 0.55 - d));
          if (cov > best) best = cov;
        }
        if (best > 0) mask[y * w + x] = Math.round(best * 255);
      }
    }
  }
  if (mask) setScaled(key, mask);
  return mask;
}

const SURROGATE = /[\uD800-\uDBFF]/;

/** One grid as RGBA pixels. */
export function rasterize(grid: AsciiGrid, s: RasterSettings): Raster {
  const ch = Math.max(4, Math.round(s.size));
  const aspect = grid.cellAspect && grid.cellAspect > 0 ? grid.cellAspect : 2;
  const cw = Math.max(2, Math.round(ch / aspect));
  const width = grid.columns * cw, height = grid.rows * ch, data = new Uint8Array(width * height * 4);
  const ground = s.background;
  if (ground) for (let i = 0; i < data.length; i += 4) { data[i] = ground[0]; data[i + 1] = ground[1]; data[i + 2] = ground[2]; data[i + 3] = 255; }
  const colors = s.color ? grid.colors : null, backs = s.color ? grid.backgrounds ?? null : null, alpha = grid.alpha ?? null;
  for (let r = 0; r < grid.rows; r++) {
    const line = grid.lines[r] ?? '', cells = SURROGATE.test(line) ? Array.from(line) : line.split('');
    for (let c = 0; c < grid.columns; c++) {
      const at = (r * grid.columns + c) * 3, cover = alpha ? alpha[r * grid.columns + c] : 255;
      // The cell's background, where the grid has one and the picture covers the cell.
      if (backs && cover === 255) {
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
          const o = ((r * ch + y) * width + c * cw + x) * 4;
          data[o] = backs[at]; data[o + 1] = backs[at + 1]; data[o + 2] = backs[at + 2]; data[o + 3] = 255;
        }
      }
      const glyph = cells[c] ?? ' ';
      if (glyph === ' ' || cover === 0) continue;
      const code = glyph.codePointAt(0) ?? 32;
      const mask = shapeMask(glyph, cw, ch) ?? glyphMask(code, cw, ch) ?? glyphMask(63, cw, ch);
      if (!mask) continue;
      const fr = colors ? colors[at] : s.ink[0], fg = colors ? colors[at + 1] : s.ink[1], fb = colors ? colors[at + 2] : s.ink[2];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const m = mask[y * cw + x];
        if (!m) continue;
        const o = ((r * ch + y) * width + c * cw + x) * 4, a = m / 255, under = data[o + 3] / 255;
        // Over what is there (straight alpha).
        const outA = a + under * (1 - a);
        data[o] = Math.round((fr * a + data[o] * under * (1 - a)) / outA);
        data[o + 1] = Math.round((fg * a + data[o + 1] * under * (1 - a)) / outA);
        data[o + 2] = Math.round((fb * a + data[o + 2] * under * (1 - a)) / outA);
        data[o + 3] = Math.round(outA * 255);
      }
    }
  }
  return { data, width, height };
}

// PNG and APNG (100% pure Uint8Array/DataView — zero static Node imports; uses native zlib on Node 22+ when available,
// falling back to spec-compliant RFC-1950 zlib stored blocks in Browser/Edge/Workers/Deno/Bun).
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const writeU32 = (arr: Uint8Array, offset: number, val: number) => {
  arr[offset] = (val >>> 24) & 255; arr[offset + 1] = (val >>> 16) & 255; arr[offset + 2] = (val >>> 8) & 255; arr[offset + 3] = val & 255;
};
const writeU16 = (arr: Uint8Array, offset: number, val: number) => {
  arr[offset] = (val >>> 8) & 255; arr[offset + 1] = val & 255;
};
function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  writeU32(out, 0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 255;
  out.set(body, 8);
  let c = -1;
  for (let i = 4; i < 8 + body.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  writeU32(out, 8 + body.length, (c ^ -1) >>> 0);
  return out;
}
function zlibStore(raw: Uint8Array): Uint8Array {
  const MAX_BLOCK = 65535;
  const blocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const out = new Uint8Array(2 + blocks * 5 + raw.length + 4);
  out[0] = 0x78; out[1] = 0x01; // zlib header (deflate, 32K window, fastest)
  let o = 2, s1 = 1, s2 = 0;
  for (let pos = 0; pos < raw.length || (pos === 0 && raw.length === 0); pos += MAX_BLOCK) {
    const len = Math.min(MAX_BLOCK, raw.length - pos);
    const isFinal = pos + len >= raw.length ? 1 : 0;
    out[o++] = isFinal;
    out[o++] = len & 255; out[o++] = (len >>> 8) & 255;
    const nlen = len ^ 0xffff;
    out[o++] = nlen & 255; out[o++] = (nlen >>> 8) & 255;
    out.set(raw.subarray(pos, pos + len), o);
    o += len;
    for (let i = pos, end = pos + len; i < end; i++) { s1 = (s1 + raw[i]) % 65521; s2 = (s2 + s1) % 65521; }
    if (isFinal) break;
  }
  writeU32(out, o, ((s2 << 16) | s1) >>> 0);
  return out;
}
function deflatePng(raw: Uint8Array): Uint8Array {
  try {
    const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => { deflateSync?: (buf: Uint8Array, opts?: { level: number }) => Uint8Array } | undefined } }).process;
    const zlibMod = proc?.getBuiltinModule?.('node:zlib');
    if (zlibMod?.deflateSync) return new Uint8Array(zlibMod.deflateSync(raw, { level: 9 }));
  } catch { /* fall through to pure-JS zlib stored blocks */ }
  return zlibStore(raw);
}
function scanlines(f: Raster): Uint8Array {
  const stride = f.width * 4, raw = new Uint8Array((stride + 1) * f.height);
  for (let y = 0; y < f.height; y++) raw.set(f.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return deflatePng(raw);
}

/** One picture as a PNG, or several as an APNG that plays in browsers and on GitHub. */
export function encodePng(frames: Raster[], delays: number[], loop: boolean): Uint8Array {
  const { width, height } = frames[0];
  const head = new Uint8Array(13);
  writeU32(head, 0, width); writeU32(head, 4, height); head[8] = 8; head[9] = 6;
  const parts: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)];
  if (frames.length > 1) {
    const actl = new Uint8Array(8);
    writeU32(actl, 0, frames.length); writeU32(actl, 4, loop ? 0 : 1);
    parts.push(chunk('acTL', actl));
  }
  let sequence = 0;
  frames.forEach((frame, i) => {
    if (frames.length > 1) {
      const fctl = new Uint8Array(26);
      writeU32(fctl, 0, sequence++); writeU32(fctl, 4, width); writeU32(fctl, 8, height);
      writeU16(fctl, 20, Math.max(1, Math.round(delays[i] ?? 100))); writeU16(fctl, 22, 1000);
      parts.push(chunk('fcTL', fctl));
    }
    const data = scanlines(frame);
    if (i === 0) parts.push(chunk('IDAT', data));
    else { const body = new Uint8Array(4 + data.length); writeU32(body, 0, sequence++); body.set(data, 4); parts.push(chunk('fdAT', body)); }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return concatBytes(parts);
}

/** Frames as a GIF (through gifenc, which comes with the engine): a palette of up to 256 colours a frame. */
export async function encodeGif(frames: Raster[], delays: number[], loop: boolean): Promise<Uint8Array> {
  type Gifenc = {
    GIFEncoder(): { writeFrame(index: Uint8Array, w: number, h: number, options: Record<string, unknown>): void; finish(): void; bytes(): Uint8Array };
    quantize(rgba: Uint8Array, colors: number, options?: Record<string, unknown>): number[][];
    applyPalette(rgba: Uint8Array, palette: number[][], format?: string): Uint8Array;
  };
  // gifenc is CommonJS: under Node's ESM its functions sit on the default export.
  const loaded = await import('gifenc') as unknown as Partial<Gifenc> & { default?: Gifenc };
  const { GIFEncoder, quantize, applyPalette } = (typeof loaded.GIFEncoder === 'function' ? loaded : loaded.default) as Gifenc;
  const gif = GIFEncoder();
  frames.forEach((frame, i) => {
    const palette = quantize(frame.data, 256, { format: 'rgba4444', oneBitAlpha: true });
    const index = applyPalette(frame.data, palette, 'rgba4444');
    const transparent = palette.findIndex(colour => colour[3] === 0);
    gif.writeFrame(index, frame.width, frame.height, {
      palette, delay: Math.max(20, Math.round(delays[i] ?? 100)), ...(i === 0 ? { repeat: loop ? 0 : -1 } : {}),
      ...(transparent >= 0 ? { transparent: true, transparentIndex: transparent } : {}),
    });
  });
  gif.finish();
  return gif.bytes();
}

/** A CSS hex colour as [r, g, b]. */
export function rgbOf(hex: string): [number, number, number] {
  const s = hex.replace('#', ''), full = s.length === 3 ? s.replace(/./g, c => c + c) : s;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}
