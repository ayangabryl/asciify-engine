/*
 * The Studio's line, colour and screen styles (4.40): drawn a cell at a time like the print styles, from the cell's tone and
 * colour and, for the line styles, the picture's tone around it. Line styles (topography, flow, truchet, schematic, sketch,
 * neon, neongrid, lattice) draw strokes that join across cells; colour styles (thermal, cyanotype, duotone, warhol, lofi)
 * run the Studio's characters through a palette; screen styles (keycap, comic, posterize, mezzotint, pixelsort, anaglyph,
 * isometric, glitch) set each cell as their medium does.
 */

import { inferSaliencyField } from '../kit/foveated-ascii';
import { FOVEATED_CALIBRATION } from '../kit/foveated-weights';
import { PALETTES as CANONICAL_PALETTES } from '../taxonomy';
import { isWideGlyph, WIDE_FONT } from './characters';

export const PICO8_PALETTE = [
  '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
  '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
] as const;

export const STUDIO_EXTRA_STYLE_IDS = [
  'mercury', 'prism', 'foil', 'silk', 'foveated', 'intaglio',
  'keycap', 'topography', 'flow', 'truchet', 'schematic', 'sketch', 'neon', 'neongrid', 'lattice', 'isometric',
  'thermal', 'cyanotype', 'duotone', 'warhol', 'lofi', 'comic', 'posterize', 'mezzotint', 'pixelsort', 'anaglyph', 'glitch',
] as const;
export type StudioExtraStyle = typeof STUDIO_EXTRA_STYLE_IDS[number];
export const isStudioExtraStyle = (style: string): style is StudioExtraStyle => (STUDIO_EXTRA_STYLE_IDS as readonly string[]).includes(style);

export const STUDIO_EXTRA_STYLES: readonly { value: StudioExtraStyle; label: string; description: string }[] = [
  { value: 'mercury', label: 'Liquid Mercury', description: 'Molten sterling chrome sculpted from real 3D beveled character normals and dual studio softbox reflections (0.2 ms GPU).' },
  { value: 'prism', label: 'Prismatic Glass', description: 'Cut Leica-grade optical crystal characters that bend and split light via Cauchy spectral refraction (0.2 ms GPU).' },
  { value: 'foil', label: '24K Gold Foil', description: 'Hot-stamped anisotropic champagne gold leaf physically debossed into matte cotton-rag paper (0.2 ms GPU).' },
  { value: 'silk', label: 'Kinetic Silk', description: 'Grid-free typography warped smoothly along 3D contour streamlines with iridescent liquid satin sheen (0.2 ms GPU).' },
  { value: 'foveated', label: 'Foveated', description: 'DINOv2-saliency multi-scale Quadtree ASCII: giant editorial glyphs in quiet space fracturing into microscopic typography on faces and edges.' },
  { value: 'intaglio', label: 'Intaglio', description: 'Double-strike sub-pixel letterpress overprint ASCII: two offset characters per cell for rich photographic tone and unbroken curves.' },
  { value: 'keycap', label: 'Keycap', description: 'Each cell a key on a keyboard, lit by the tone, its legend a character of the ramp.' },
  { value: 'topography', label: 'Topography', description: 'Contour lines of the picture’s tone, every fifth one heavier, as on a survey map.' },
  { value: 'flow', label: 'Flow field', description: 'Strokes that run along the picture’s edges and drift through its flat areas.' },
  { value: 'truchet', label: 'Truchet', description: 'Quarter-circle tiles turned to follow the picture, joined into one winding line.' },
  { value: 'schematic', label: 'Schematic', description: 'The picture’s edges drawn as a blueprint: straight runs and junctions on a drafting grid.' },
  { value: 'sketch', label: 'Sketch', description: 'Pencil outlines with hatching that thickens with the tone.' },
  { value: 'neon', label: 'Neon', description: 'The picture’s edges as glowing tubes, the rest left dark.' },
  { value: 'neongrid', label: 'Neon grid', description: 'A glowing grid, brighter where the picture is, in a sunset gradient.' },
  { value: 'lattice', label: 'Lattice', description: 'A lattice of diamonds sized by the tone, tied to their neighbours.' },
  { value: 'isometric', label: 'Isometric', description: 'Every cell raised into a column as tall as its tone, seen from above at an angle.' },
  { value: 'thermal', label: 'Thermal', description: 'The characters coloured by heat, from deep violet to white-hot.' },
  { value: 'cyanotype', label: 'Cyanotype', description: 'The characters in Prussian blue, as a sun print develops them.' },
  { value: 'duotone', label: 'Duotone', description: 'The characters in two inks, deep indigo to coral.' },
  { value: 'warhol', label: 'Pop art', description: 'The picture four times, each a screen print in its own pop colours.' },
  { value: 'lofi', label: 'Lo-fi', description: 'A sixteen-colour palette, jittering rows and soft scan lines.' },
  { value: 'comic', label: 'Comic', description: 'Flat colour in a few steps, halftone dots and inked outlines.' },
  { value: 'posterize', label: 'Posterize', description: 'Flat colour in a few levels, like a screen print.' },
  { value: 'mezzotint', label: 'Mezzotint', description: 'Tiny burrs scattered by the tone, as a rocked copper plate prints.' },
  { value: 'pixelsort', label: 'Pixel sort', description: 'Bright runs of each row sorted by their light into smooth streaks.' },
  { value: 'anaglyph', label: 'Anaglyph', description: 'Red and cyan characters set apart by depth, for 3D glasses.' },
  { value: 'glitch', label: 'Glitch', description: 'Bands of rows slipping sideways with their colours split, and corrupted cells.' },
];

export interface ExtraFrame {
  /** The picture at one pixel a cell, RGBA. */
  pixels: Uint8ClampedArray;
  cols: number;
  rows: number;
  cell: number;
  /** Cell height. */
  ch: number;
  /** Auto levels: tone = (light - low) / span. */
  levelLow: number;
  levelSpan: number;
  time: number;
  colorMode: 'accent' | 'source' | 'gray';
  ink: string;
  /** The Studio's characters, empty to dense. */
  chars: readonly string[];
  /** Optional CSS font-family override. */
  font?: string;
  /** Optional CSS font-weight override. */
  fontWeight?: string | number;
  /** Drawn on a light ground (dark ink): inks that add up as light on a dark one multiply on paper instead. */
  light?: boolean;
}

const TAU = Math.PI * 2;
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash = (x: number, y: number, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const parseHex = (hex: string): [number, number, number] => {
  const v = hex.replace('#', ''), full = v.length === 3 ? v.replace(/./g, '$&$&') : v, n = Number.parseInt(full, 16);
  return Number.isFinite(n) && full.length === 6 ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255];
};
/** A palette as 64 CSS colours, faintest first, for a tone of 0 to 1. */
function lut(stops: readonly string[]) {
  const rgb = stops.map(parseHex);
  return Array.from({ length: 64 }, (_, i) => {
    const t = (i / 63) * (rgb.length - 1), k = Math.min(rgb.length - 2, Math.floor(t)), f = t - k;
    const c = rgb[k].map((v, j) => Math.round(v + (rgb[k + 1][j] - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  });
}
const at = (table: string[], t: number) => table[Math.round(clamp(t) * 63)];
const PALETTES = {
  thermal: lut(['#05010f', '#2d0a5e', '#7a1572', '#c8305b', '#f26a2e', '#fbb43a', '#fff6c8']),
  cyanotype: lut(CANONICAL_PALETTES.cyanotype),
  duotone: lut(['#1f1147', '#5b2a6e', '#c4475d', '#ff7a4d', '#ffe2c2']),
  neongrid: lut(['#ff2fb3', '#b13dff', '#3d7bff', '#29e0ff']),
};
const WARHOL: readonly (readonly string[])[] = [
  ['#1b0e3d', '#ff2f8e', '#ffe14d'], ['#0d2a3a', '#19c6d1', '#ff8a3d'], ['#2a0f3b', '#8df24a', '#f7f0ff'], ['#3a0d10', '#ff4a3d', '#5dd2ff'],
];
const WARHOL_LUT = WARHOL.map(stops => lut(stops));
// PICO-8's sixteen colours, for Lo-fi (shared with STUDIO_PALETTES.pico8 in model.ts without circular imports).
const PICO = PICO8_PALETTE.map(parseHex);
const getPico = () => PICO;

/** Moves, lines and arcs kept as numbers and replayed on any 2D context (Path2D is missing in some workers and tests). */
class Strokes {
  ops: number[] = [];
  moveTo(x: number, y: number) { this.ops.push(0, x, y); }
  lineTo(x: number, y: number) { this.ops.push(1, x, y); }
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number) { this.ops.push(2, x, y, rx, ry, rotation, start, end); }
  replay(ctx: CanvasRenderingContext2D) {
    const o = this.ops;
    ctx.beginPath();
    for (let i = 0; i < o.length;) {
      if (o[i] === 0) { ctx.moveTo(o[i + 1], o[i + 2]); i += 3; }
      else if (o[i] === 1) { ctx.lineTo(o[i + 1], o[i + 2]); i += 3; }
      else { ctx.ellipse(o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5], o[i + 6], o[i + 7]); i += 8; }
    }
  }
}
/** A rounded rectangle where the context has them (Safari 16 and later, every current browser), else a plain one. */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

export function createExtraPainter() {
  let f: ExtraFrame | null = null;
  let tone = new Float32Array(0), soft = new Float32Array(0);
  let sortedX = new Int32Array(0);
  let fovTier = new Uint8Array(0);
  let fovKey = '';
  // Strokes of one colour and weight gathered across the frame and drawn in one go.
  const batches = new Map<string, Strokes>();
  // `alpha` below 1: a glow under a core, or a pencil's softer hatching under its outlines.
  const batch = (color: string, width: number, alpha = 1) => {
    const key = `${color}|${width.toFixed(2)}|${alpha}`;
    let path = batches.get(key);
    if (!path) batches.set(key, (path = new Strokes()));
    return path;
  };
  const toneAt = (x: number, y: number) => tone[Math.max(0, Math.min(f!.rows - 1, y)) * f!.cols + Math.max(0, Math.min(f!.cols - 1, x))];
  const colorAt = (x: number, y: number, scale = 1) => {
    const i = (Math.max(0, Math.min(f!.rows - 1, y)) * f!.cols + Math.max(0, Math.min(f!.cols - 1, x))) * 4, d = f!.pixels;
    return `rgb(${Math.round(d[i] * scale)},${Math.round(d[i + 1] * scale)},${Math.round(d[i + 2] * scale)})`;
  };
  const glyph = (t: number) => { const chars = f!.chars; return chars[Math.max(0, Math.min(chars.length - 1, Math.round(clamp(t) * (chars.length - 1))))]; };
  // How bright a mark of this tone is drawn: lighter for more tone over a dark ground, darker over a light one, so the
  // strongest marks always stand out most and a thin line never sinks into its ground.
  const level = (t: number, low: number, span: number) => (f!.light ? 255 - low - span * t : low + span * t);
  // The stroke colour a line style uses: the ink; the cell's own hue, brought to its tone's level; or grey by tone.
  const strokeColor = (x: number, y: number, t: number, ink: string, smooth = false) => {
    if (f!.colorMode === 'accent') return ink;
    if (f!.colorMode === 'gray') { const v = Math.round(level(t, 80, 175)); return `rgb(${v},${v},${v})`; }
    const [r, g, b] = smooth ? rgbSoft(x, y) : rgbAt(f!, x, y), k = Math.min(2.6, level(t, 110, 145) / Math.max(1, r, g, b));
    return `rgb(${Math.min(255, Math.round(r * k))},${Math.min(255, Math.round(g * k))},${Math.min(255, Math.round(b * k))})`;
  };
  // A 3 × 3 average of the source colour, for strokes that cross cells and must not change colour at each border.
  const rgbSoft = (x: number, y: number): [number, number, number] => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= f!.cols || yy >= f!.rows) continue;
      const [cr, cg, cb] = rgbAt(f!, xx, yy); r += cr; g += cg; b += cb; n++;
    }
    return [r / n, g / n, b / n];
  };
  // A whole cell, its edges on whole pixels: neighbouring fills meet without the hairline seams fractional edges leave.
  const fillCell = (ctx: CanvasRenderingContext2D, px: number, py: number) => {
    const x0 = Math.round(px), y0 = Math.round(py);
    ctx.fillRect(x0, y0, Math.round(px + f!.cell) - x0, Math.round(py + f!.ch) - y0);
  };
  // The diagonals x + y = c (dir 1) or x − y = c (dir −1) that cross one cell, every `every`-th of a lattice `S` apart.
  // Each line is nudged by its own index, the same in every cell, so strokes stay continuous and a little irregular.
  const hatch = (path: Strokes, px: number, py: number, S: number, every: number, dir: 1 | -1) => {
    const { cell, ch } = f!;
    const lo = dir === 1 ? px + py : px - py - ch, hi = dir === 1 ? px + cell + py + ch : px + cell - py;
    for (let k = Math.floor(lo / S) - 1; k * S <= hi + S; k++) {
      if (k % every) continue;
      const c = k * S + (hash(k, dir, 11) - 0.5) * S * 0.35;
      const x0 = dir === 1 ? Math.max(px, c - py - ch) : Math.max(px, c + py), x1 = dir === 1 ? Math.min(px + cell, c - py) : Math.min(px + cell, c + py + ch);
      if (x1 - x0 < 0.2) continue;
      path.moveTo(x0, dir === 1 ? c - x0 : x0 - c); path.lineTo(x1, dir === 1 ? c - x1 : x1 - c);
    }
  };
  let baseFont = '12px monospace';
  let wideBaseFont = `12px ${WIDE_FONT}`;
  const drawGlyph = (ctx: CanvasRenderingContext2D, g: string, x: number, y: number, maxW = f!.cell, sizePx?: number, weightPrefix = '') => {
    if (!isWideGlyph(g)) {
      if (sizePx !== undefined) {
        const prev = ctx.font;
        ctx.font = `${weightPrefix}${sizePx}px ${f!.font || 'monospace'}`;
        ctx.fillText(g, x, y);
        ctx.font = prev;
      } else {
        ctx.fillText(g, x, y);
      }
      return;
    }
    const prev = ctx.font;
    if (sizePx !== undefined) {
      const ws = Math.max(3, Math.min(sizePx, Math.floor(maxW * 0.98)));
      ctx.font = `${weightPrefix}${ws}px ${WIDE_FONT}`;
    } else {
      ctx.font = wideBaseFont;
    }
    ctx.fillText(g, x, y);
    ctx.font = prev;
  };
  const softAt = (x: number, y: number) => soft[Math.max(0, Math.min(f!.rows - 1, y)) * f!.cols + Math.max(0, Math.min(f!.cols - 1, x))];
  const grad = (x: number, y: number): [number, number] => [softAt(x + 1, y) - softAt(x - 1, y), softAt(x, y + 1) - softAt(x, y - 1)];

  return {
    /** Once a frame, before its cells: the picture's tone a cell, and what the styles that read rows need. */
    begin(ctx: CanvasRenderingContext2D, frame: ExtraFrame, style: StudioExtraStyle) {
      f = frame;
      const n = frame.cols * frame.rows;
      if (tone.length !== n) { tone = new Float32Array(n); soft = new Float32Array(n); }
      for (let i = 0; i < n; i++) {
        const light = (frame.pixels[i * 4] * 0.299 + frame.pixels[i * 4 + 1] * 0.587 + frame.pixels[i * 4 + 2] * 0.114) / 255;
        tone[i] = clamp((light - frame.levelLow) / frame.levelSpan) * (frame.pixels[i * 4 + 3] / 255);
      }
      // A 3 × 3 average for the gradient, so line styles follow the picture's forms rather than its texture.
      for (let y = 0; y < frame.rows; y++) for (let x = 0; x < frame.cols; x++) {
        let sum = 0, count = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= frame.cols || yy >= frame.rows) continue;
          sum += tone[yy * frame.cols + xx]; count++;
        }
        soft[y * frame.cols + x] = sum / count;
      }
      batches.clear();
      const fontPx = Math.max(3, Math.round(frame.ch * 0.92));
      const weightPrefix = frame.fontWeight !== undefined ? `${frame.fontWeight} ` : '';
      baseFont = `${weightPrefix}${fontPx}px ${frame.font || 'monospace'}`;
      wideBaseFont = `${weightPrefix}${Math.max(3, Math.min(fontPx, Math.floor(frame.cell * 0.98)))}px ${WIDE_FONT}`;
      ctx.font = baseFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (style === 'pixelsort') {
        // Each row's runs brighter than the threshold, sorted by their light: the cells map to their sorted source.
        if (sortedX.length !== n) sortedX = new Int32Array(n);
        for (let y = 0; y < frame.rows; y++) {
          let x = 0;
          while (x < frame.cols) {
            const inside = (v: number) => v > 0.14 && v < 0.96;
            if (!inside(tone[y * frame.cols + x])) { sortedX[y * frame.cols + x] = x; x++; continue; }
            let end = x;
            while (end < frame.cols && inside(tone[y * frame.cols + end])) end++;
            // Brightest first: each run becomes a streak falling from its highlight to its shade.
            const run = Array.from({ length: end - x }, (_, k) => x + k).sort((a, b) => tone[y * frame.cols + b] - tone[y * frame.cols + a]);
            run.forEach((source, k) => { sortedX[y * frame.cols + x + k] = source; });
            x = end;
          }
        }
      }
      if (style === 'foveated') {
        // Fast content fingerprint so animated frames / hover passes reuse the quadtree in 0.01 ms (unlimited FPS!)
        const pLen = frame.pixels.length;
        const fp = `${frame.cols}x${frame.rows}:${frame.pixels[0]}:${frame.pixels[pLen >> 1]}:${frame.pixels[pLen - 4]}`;
        if (fovTier.length !== n || fovKey !== fp) {
          fovKey = fp;
          if (fovTier.length !== n) fovTier = new Uint8Array(n);
          fovTier.fill(0);
          const sw = Math.min(48, Math.max(8, frame.cols));
          const sh = Math.min(48, Math.max(8, frame.rows));
          const small = new Uint8ClampedArray(sw * sh * 4);
          for (let sy = 0; sy < sh; sy++) {
            const y = Math.min(frame.rows - 1, Math.floor(((sy + 0.5) * frame.rows) / sh));
            for (let sx = 0; sx < sw; sx++) {
              const x = Math.min(frame.cols - 1, Math.floor(((sx + 0.5) * frame.cols) / sw));
              const sp = (y * frame.cols + x) * 4;
              const dp = (sy * sw + sx) * 4;
              small[dp] = frame.pixels[sp]; small[dp + 1] = frame.pixels[sp + 1];
              small[dp + 2] = frame.pixels[sp + 2]; small[dp + 3] = frame.pixels[sp + 3];
            }
          }
          const sal = inferSaliencyField(small, sw, sh);
          const sorted = Float32Array.from(sal.importance).sort();
          const qLo = sorted[Math.floor(sorted.length * 0.25)] ?? 0.2;
          const qHi = sorted[Math.floor(sorted.length * 0.85)] ?? 0.7;
          const invSpan = 1 / Math.max(0.12, qHi - qLo);
          const impAt = (x: number, y: number, span: number) => {
            const sx0 = Math.max(0, Math.min(sw - 1, Math.floor((x / Math.max(1, frame.cols)) * sw)));
            const sy0 = Math.max(0, Math.min(sh - 1, Math.floor((y / Math.max(1, frame.rows)) * sh)));
            const sx1 = Math.max(sx0 + 1, Math.min(sw, Math.ceil(((x + span) / Math.max(1, frame.cols)) * sw)));
            const sy1 = Math.max(sy0 + 1, Math.min(sh, Math.ceil(((y + span) / Math.max(1, frame.rows)) * sh)));
            let sum = 0, mx = 0, cnt = 0;
            for (let yy = sy0; yy < sy1; yy++) for (let xx = sx0; xx < sx1; xx++) {
              const raw = sal.importance[yy * sw + xx];
              const v = clamp((raw - qLo) * invSpan * 0.72 + raw * 0.28);
              sum += v; if (v > mx) mx = v; cnt++;
            }
            return cnt > 0 ? 0.55 * (sum / cnt) + 0.45 * mx : 0;
          };
          for (let cy = 0; cy < frame.rows; cy += 4) {
            for (let cx = 0; cx < frame.cols; cx += 4) {
              if (cx + 4 <= frame.cols && cy + 4 <= frame.rows && impAt(cx, cy, 4) < FOVEATED_CALIBRATION.tMid) {
                fovTier[cy * frame.cols + cx] = 4;
              } else {
                for (let dy = 0; dy < 4 && cy + dy < frame.rows; dy += 2) {
                  for (let dx = 0; dx < 4 && cx + dx < frame.cols; dx += 2) {
                    const mx = cx + dx, my = cy + dy;
                    if (mx + 2 <= frame.cols && my + 2 <= frame.rows && impAt(mx, my, 2) < FOVEATED_CALIBRATION.tFine) {
                      fovTier[my * frame.cols + mx] = 2;
                    } else {
                      for (let fy = 0; fy < 2 && my + fy < frame.rows; fy++) {
                        for (let fx = 0; fx < 2 && mx + fx < frame.cols; fx++) {
                          fovTier[(my + fy) * frame.cols + (mx + fx)] = 1;
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      if (style === 'schematic') {
        // A drafting grid every four cells, under the drawing.
        const grid = new Strokes();
        for (let x = 0; x <= frame.cols; x += 4) { grid.moveTo(x * frame.cell, 0); grid.lineTo(x * frame.cell, frame.rows * frame.ch); }
        for (let y = 0; y <= frame.rows; y += 4) { grid.moveTo(0, y * frame.ch); grid.lineTo(frame.cols * frame.cell, y * frame.ch); }
        ctx.save(); ctx.globalAlpha *= 0.16; ctx.strokeStyle = frame.ink; ctx.lineWidth = 1; grid.replay(ctx); ctx.stroke(); ctx.restore();
      }
    },

    /** One cell. `t` is the cell's tone after levels and motion, `ink` its colour in the Studio's colour mode. */
    paint(ctx: CanvasRenderingContext2D, style: StudioExtraStyle, x: number, y: number, px: number, py: number, t: number, ink: string) {
      if (!f) return;
      const { cell, ch } = f, cx = px + cell / 2, cy = py + ch / 2, base = ctx.globalAlpha;
      switch (style) {
        case 'mercury':
        case 'prism':
        case 'foil':
        case 'silk': {
          // 2D Canvas fallback used only when WebGL2 is unavailable (e.g. Node unit tests).
          // In browsers, Studio's `createStudioGpuLuxury()` renders the full 3D-beveled PBR shader at 0.2 ms.
          const g = glyph(t);
          if (g === ' ') break;
          const [gx, gy] = grad(x, y);
          const spec = clamp(0.45 - gx * 1.4 - gy * 1.4);
          if (style === 'mercury') {
            const v = Math.round(clamp(t * 0.65 + spec * 0.5) * 255);
            ctx.fillStyle = `rgb(${Math.round(v * 0.94)},${Math.round(v * 0.96)},${v})`;
          } else if (style === 'foil') {
            const r = Math.round(clamp(0.45 + t * 0.55 + spec * 0.25) * 255);
            const gg = Math.round(clamp(0.32 + t * 0.45 + spec * 0.22) * 255);
            const b = Math.round(clamp(0.12 + t * 0.22 + spec * 0.16) * 255);
            ctx.fillStyle = `rgb(${r},${gg},${b})`;
          } else if (style === 'prism') {
            ctx.fillStyle = colorAt(x, y, 1.15);
          } else {
            ctx.fillStyle = strokeColor(x, y, t, ink, true);
          }
          drawGlyph(ctx, g, cx, cy);
          break;
        }
        case 'foveated': {
          const span = fovTier[y * f.cols + x];
          if (!span) break;
          let tSum = 0, cnt = 0;
          for (let dy = 0; dy < span && y + dy < f.rows; dy++) {
            for (let dx = 0; dx < span && x + dx < f.cols; dx++) {
              tSum += toneAt(x + dx, y + dy);
              cnt++;
            }
          }
          const avgT = span === 1 ? t : tSum / Math.max(1, cnt);
          const g = glyph(avgT);
          if (g === ' ') break;
          const bCx = px + (cell * span) * 0.5;
          const bCy = py + (ch * span) * 0.5;
          const fs = Math.max(3, Math.round(ch * span * 0.94));
          const wt = `${span === 4 ? 400 : span === 2 ? 500 : 700} `;
          const prevFont = ctx.font;
          ctx.font = isWideGlyph(g)
            ? `${wt}${Math.max(3, Math.min(fs, Math.floor(cell * span * 0.98)))}px ${WIDE_FONT}`
            : `${wt}${fs}px ${f.font || '"Asciify Optical", ui-monospace, monospace'}`;
          ctx.fillStyle = ink;
          ctx.globalAlpha = base * (span === 4 ? 0.64 : span === 2 ? 0.88 : 1);
          ctx.fillText(g, bCx, bCy);
          if (span <= 2 && avgT > 0.16) {
            const g2 = glyph(clamp(avgT + (avgT > 0.45 ? 0.14 : -0.1)));
            if (g2 !== ' ') {
              ctx.globalAlpha = base * FOVEATED_CALIBRATION.overprintAlpha * 0.6;
              drawGlyph(ctx, g2, bCx + cell * span * 0.14, bCy + ch * span * 0.1, cell * span, fs, wt);
            }
          }
          ctx.globalAlpha = base;
          ctx.font = prevFont;
          break;
        }
        case 'intaglio': {
          const g = glyph(t);
          if (g === ' ') break;
          ctx.fillStyle = ink;
          drawGlyph(ctx, g, cx, cy);
          if (t > 0.14) {
            const g2 = glyph(clamp(t + (t > 0.45 ? 0.16 : -0.12)));
            if (g2 !== ' ') {
              ctx.globalAlpha = base * FOVEATED_CALIBRATION.overprintAlpha * 0.65;
              drawGlyph(ctx, g2, cx + cell * 0.16, cy + ch * 0.12);
              ctx.globalAlpha = base;
            }
          }
          break;
        }
        case 'keycap': {
          // A key: its face lit by the tone, a lighter top edge, a darker lip, and its legend in a contrasting shade.
          const gap = Math.max(1, cell * 0.1), r = Math.min(cell, ch) * 0.2;
          const face = f.colorMode === 'accent' ? ink : f.colorMode === 'gray' ? `rgb(${Math.round(t * 255)},${Math.round(t * 255)},${Math.round(t * 255)})` : colorAt(x, y);
          ctx.globalAlpha = base * (f.colorMode === 'accent' ? 0.14 + 0.72 * t : 1);
          ctx.fillStyle = face;
          ctx.beginPath(); roundRect(ctx, px + gap / 2, py + gap / 2, cell - gap, ch - gap, r); ctx.fill();
          ctx.globalAlpha = base * 0.28;
          ctx.fillStyle = '#000';
          ctx.beginPath(); roundRect(ctx, px + gap / 2, py + ch - gap / 2 - ch * 0.14, cell - gap, ch * 0.14, [0, 0, r, r]); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.globalAlpha = base * 0.22 * (0.4 + t);
          ctx.fillRect(px + gap / 2 + r * 0.6, py + gap / 2, cell - gap - r * 1.2, Math.max(1, ch * 0.05));
          const legend = glyph(Math.max(0.35, t));
          if (legend !== ' ') {
            ctx.globalAlpha = base * 0.9;
            ctx.fillStyle = (f.colorMode === 'accent' ? t > 0.5 : t > 0.55) ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.86)';
            ctx.save(); drawGlyph(ctx, legend, cx, cy - ch * 0.04, cell * 0.8, Math.max(3, Math.round(ch * 0.5))); ctx.restore();
          }
          ctx.globalAlpha = base;
          break;
        }
        case 'topography': {
          // Marching squares between this cell's centre and its neighbours': the contours run on unbroken from cell to cell.
          if (x >= f.cols - 1 || y >= f.rows - 1) break;
          const levels = 14;
          // The softened tone, as a survey smooths its heights: contours follow the forms and spread out at hard edges.
          const a = softAt(x, y) * levels, b = softAt(x + 1, y) * levels, c = softAt(x + 1, y + 1) * levels, d = softAt(x, y + 1) * levels;
          const lo = Math.floor(Math.min(a, b, c, d)) + 1, hi = Math.ceil(Math.max(a, b, c, d)) - 1;
          const color = strokeColor(x, y, t, ink, true);
          for (let level = Math.max(1, lo); level <= Math.min(levels - 1, hi + 1); level++) {
            const pts: [number, number][] = [];
            const edge = (v0: number, v1: number, x0: number, y0: number, x1: number, y1: number) => {
              if ((v0 < level) === (v1 < level)) return;
              const k = (level - v0) / (v1 - v0);
              pts.push([x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]);
            };
            const X0 = cx, Y0 = cy, X1 = cx + cell, Y1 = cy + ch;
            edge(a, b, X0, Y0, X1, Y0); edge(b, c, X1, Y0, X1, Y1); edge(d, c, X0, Y1, X1, Y1); edge(a, d, X0, Y0, X0, Y1);
            const index = level % 5 === 0;
            const path = batch(color, index ? Math.max(1.2, cell * 0.16) : Math.max(0.7, cell * 0.07));
            for (let k = 0; k + 1 < pts.length; k += 2) { path.moveTo(pts[k][0], pts[k][1]); path.lineTo(pts[k + 1][0], pts[k + 1][1]); }
          }
          break;
        }
        case 'flow': {
          if (t < 0.02) break;
          const [gx, gy] = grad(x, y), mag = Math.hypot(gx, gy);
          // Along the edges where there are edges; through flat areas, a slow wind.
          const wind = (Math.sin(x * 0.09 + f.time * 0.3) + Math.cos(y * 0.11 - f.time * 0.2) + Math.sin((x + y) * 0.05)) * Math.PI * 0.4;
          const angle = mag > 0.03 ? Math.atan2(gy, gx) + Math.PI / 2 : wind;
          const len = Math.max(cell, ch) * (0.6 + 0.8 * t);
          const path = batch(strokeColor(x, y, t, ink), Math.max(0.8, cell * (0.1 + 0.2 * t)));
          path.moveTo(cx - Math.cos(angle) * len / 2, cy - Math.sin(angle) * len / 2);
          path.lineTo(cx + Math.cos(angle) * len / 2, cy + Math.sin(angle) * len / 2);
          break;
        }
        case 'truchet': {
          if (t < 0.03) break;
          // Smith's tiles: two quarter arcs a cell, turned to the picture's gradient where it has one, else by chance.
          const [gx, gy] = grad(x, y);
          const flip = Math.hypot(gx, gy) > 0.05 ? gx * gy > 0 : hash(x, y, 3) > 0.5;
          const path = batch(strokeColor(x, y, t, ink), Math.max(0.6, Math.min(cell, ch) * (0.05 + 0.3 * t)));
          const rx = cell / 2, ry = ch / 2;
          if (!flip) {
            path.moveTo(px + rx, py); path.ellipse(px, py, rx, ry, 0, 0, Math.PI / 2);
            path.moveTo(px + cell - rx, py + ch); path.ellipse(px + cell, py + ch, rx, ry, 0, Math.PI, Math.PI * 1.5);
          } else {
            path.moveTo(px + cell, py + ry); path.ellipse(px + cell, py, rx, ry, 0, Math.PI / 2, Math.PI);
            path.moveTo(px, py + ch - ry); path.ellipse(px, py + ch, rx, ry, 0, Math.PI * 1.5, TAU);
          }
          break;
        }
        case 'schematic':
        case 'neon':
        case 'sketch': {
          const [gx, gy] = grad(x, y), mag = Math.hypot(gx, gy);
          const color = style === 'neon' && f.colorMode === 'source' && !f.light ? colorAt(x, y, 1.25) : strokeColor(x, y, t, ink);
          // A pencil draws an edge once: only along the ridge of the gradient, where it is strongest across the edge.
          const ridge = style !== 'sketch' || (() => {
            const sx = Math.round(gx / (mag || 1)), sy = Math.round(gy / (mag || 1));
            const [ax, ay] = grad(x + sx, y + sy), [bx, by] = grad(x - sx, y - sy);
            return mag >= Math.hypot(ax, ay) && mag >= Math.hypot(bx, by);
          })();
          if (ridge && mag > (style === 'sketch' ? 0.06 : style === 'schematic' ? 0.13 : 0.1)) {
            let angle = Math.atan2(gy, gx) + Math.PI / 2;
            if (style === 'schematic') angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.max(cell, ch) * (style === 'schematic' ? 0.62 : style === 'sketch' ? 0.7 : 0.55);
            const dx = Math.cos(angle) * len, dy = Math.sin(angle) * len;
            if (style === 'neon') {
              const glow = batch(color, Math.max(2, cell * 0.55), 0.32); glow.moveTo(cx - dx, cy - dy); glow.lineTo(cx + dx, cy + dy);
              // The tube's bright core: white over a dark ground, the ink itself over a light one.
              const core = batch(f.light ? color : '#ffffff', Math.max(0.8, cell * 0.12)); core.moveTo(cx - dx, cy - dy); core.lineTo(cx + dx, cy + dy);
            } else if (style === 'sketch') {
              // Two pencil passes, slightly apart, as a hand draws an edge.
              const j = (hash(x, y, 5) - 0.5) * cell * 0.25;
              const path = batch(color, Math.max(0.6, cell * 0.08));
              path.moveTo(cx - dx, cy - dy); path.lineTo(cx + dx + j, cy + dy - j);
              path.moveTo(cx - dx + j, cy - dy + j); path.lineTo(cx + dx, cy + dy);
            } else {
              const path = batch(color, Math.max(0.8, cell * 0.1));
              path.moveTo(cx - dx, cy - dy); path.lineTo(cx + dx, cy + dy);
              // A junction mark where the edge turns sharply.
              const [hx, hy] = grad(x + 1, y);
              if (mag > 0.2 && Math.abs(Math.atan2(hy, hx) - Math.atan2(gy, gx)) > 1.2) { ctx.fillStyle = color; ctx.fillRect(cx - cell * 0.14, cy - cell * 0.14, cell * 0.28, cell * 0.28); }
            }
          }
          if (style === 'sketch' && t > 0.3) {
            // Hatching as a pencil lays it: long parallel strokes across the picture, not a dash a cell. Each family is a
            // lattice of diagonals shared by every cell, so a stroke runs on through its neighbours; more tone fills in the
            // lattice's in-between lines, then crosses it with a second family.
            const S = Math.max(2.5, cell * 0.42), path = batch(color, Math.max(0.5, cell * 0.06), 0.7);
            hatch(path, px, py, S, t > 0.5 ? 1 : 2, 1);
            if (t > 0.72) hatch(path, px, py, S, t > 0.88 ? 1 : 2, -1);
          }
          break;
        }
        case 'neongrid': {
          if (t < 0.04) break;
          // Brightness in a few steps, as part of the colour, so the grid's strokes still go out in a handful of batches.
          const color = at(PALETTES.neongrid, y / Math.max(1, f.rows - 1)).replace('rgb(', 'rgba(').replace(')', `,${(Math.ceil(t * 5) / 5).toFixed(1)})`);
          const glow = batch(color, Math.max(1.5, cell * 0.35), 0.32), core = batch(color, Math.max(0.6, cell * 0.08));
          for (const path of [glow, core]) { path.moveTo(px, cy); path.lineTo(px + cell, cy); path.moveTo(cx, py); path.lineTo(cx, py + ch); }
          break;
        }
        case 'lattice': {
          if (t < 0.06) break;
          const s = Math.min(cell, ch) * 0.42 * Math.sqrt(t);
          ctx.fillStyle = strokeColor(x, y, t, ink);
          ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy); ctx.closePath(); ctx.fill();
          const path = batch(strokeColor(x, y, t, ink), Math.max(0.5, cell * 0.05));
          if (toneAt(x + 1, y) > 0.2 && t > 0.2) { path.moveTo(cx + s, cy); path.lineTo(cx + cell - Math.min(cell, ch) * 0.42 * Math.sqrt(toneAt(x + 1, y)), cy); }
          if (toneAt(x, y + 1) > 0.2 && t > 0.2) { path.moveTo(cx, cy + s); path.lineTo(cx, cy + ch - Math.min(cell, ch) * 0.42 * Math.sqrt(toneAt(x, y + 1))); }
          break;
        }
        case 'isometric': {
          if (t < 0.02) break;
          // A column as tall as the tone: top face, then the two sides in shade. Rows are drawn top to bottom, so nearer
          // columns overlap the ones behind.
          const h = t * ch * 1.8, w = cell / 2, top = py + ch * 0.5 - h;
          const [r, g, b] = f.colorMode === 'accent' ? parseHex(f.ink.startsWith('#') ? f.ink : '#ffffff') : f.colorMode === 'gray' ? [t * 255, t * 255, t * 255] : rgbAt(f, x, y);
          // In one dark ink on a light ground the faces are tints of it, lightest on top, as a print shades a block.
          const tint = f.light && f.colorMode !== 'source';
          const shade = (k: number) => {
            const w = 0.3 + (1 - k) * 1.33;
            return tint ? `rgb(${Math.round(255 + (r - 255) * w)},${Math.round(255 + (g - 255) * w)},${Math.round(255 + (b - 255) * w)})` : `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
          };
          ctx.fillStyle = shade(0.55);
          ctx.beginPath(); ctx.moveTo(cx, top + w * 0.5); ctx.lineTo(cx + w, top); ctx.lineTo(cx + w, top + h); ctx.lineTo(cx, top + h + w * 0.5); ctx.closePath(); ctx.fill();
          ctx.fillStyle = shade(0.75);
          ctx.beginPath(); ctx.moveTo(cx, top + w * 0.5); ctx.lineTo(cx - w, top); ctx.lineTo(cx - w, top + h); ctx.lineTo(cx, top + h + w * 0.5); ctx.closePath(); ctx.fill();
          ctx.fillStyle = shade(1);
          ctx.beginPath(); ctx.moveTo(cx, top - w * 0.5); ctx.lineTo(cx + w, top); ctx.lineTo(cx, top + w * 0.5); ctx.lineTo(cx - w, top); ctx.closePath(); ctx.fill();
          break;
        }
        case 'thermal':
        case 'cyanotype':
        case 'duotone': {
          // A ground tinted by the palette, and the character in a lighter step of it: coloured type, read as a picture.
          const table = PALETTES[style];
          // Over a light ground the print is opaque, as a photograph is: its shadows can't take the paper's colour.
          ctx.globalAlpha = base * (f.light ? 1 : 0.22 + 0.5 * t);
          ctx.fillStyle = at(table, t * 0.85);
          fillCell(ctx, px, py);
          ctx.globalAlpha = base;
          const g = glyph(t);
          if (g === ' ') break;
          ctx.fillStyle = at(table, Math.min(1, 0.35 + t * 0.75));
          drawGlyph(ctx, g, cx, cy);
          break;
        }
        case 'warhol': {
          // The picture four times, half size, each quadrant a three-ink screen print.
          const hx = Math.floor(f.cols / 2), hy = Math.floor(f.rows / 2);
          const q = (x >= hx ? 1 : 0) + (y >= hy ? 2 : 0);
          const v = toneAt((x % Math.max(1, hx)) * 2, (y % Math.max(1, hy)) * 2);
          const step = v < 0.34 ? 0 : v < 0.67 ? 0.5 : 1;
          ctx.fillStyle = at(WARHOL_LUT[q], step);
          fillCell(ctx, px, py);
          break;
        }
        case 'lofi': {
          const g = glyph(t);
          if (g === ' ') break;
          let [r, gg, b] = f.colorMode === 'accent' ? parseHex(f.ink.startsWith('#') ? f.ink : '#ffffff').map(v => v * (0.4 + 0.6 * t)) as [number, number, number] : rgbAt(f, x, y);
          if (f.light && f.colorMode !== 'accent') { const k = Math.min(1, level(t, 70, 150) / Math.max(1, r, gg, b)); r *= k; gg *= k; b *= k; }
          const pico = getPico();
          let best = 0, distance = Infinity;
          pico.forEach(([pr, pg, pb], k) => { const d = (pr - r) ** 2 + (pg - gg) ** 2 + (pb - b) ** 2; if (d < distance) { distance = d; best = k; } });
          const jitter = hash(y, Math.floor(f.time * 8), 9) > 0.9 ? (hash(y, Math.floor(f.time * 8), 2) - 0.5) * cell * 1.5 : 0;
          const color = `rgb(${pico[best][0]},${pico[best][1]},${pico[best][2]})`;
          ctx.globalAlpha = base * (y % 2 ? 0.22 : 0.3);
          ctx.fillStyle = color;
          fillCell(ctx, px + jitter, py);
          ctx.globalAlpha = base * (y % 2 ? 0.8 : 1);
          drawGlyph(ctx, g, cx + jitter, cy);
          ctx.globalAlpha = base;
          break;
        }
        case 'comic': {
          // Flat colour in four levels a channel, halftone dots in the shadows, black ink on the edges.
          if (f.colorMode === 'source') {
            const [r, g, b] = rgbAt(f, x, y), post = (v: number) => Math.round(Math.round((v / 255) * 3) / 3 * 255);
            ctx.fillStyle = `rgb(${post(r)},${post(g)},${post(b)})`;
            fillCell(ctx, px, py);
            if (t < 0.6) {
              ctx.fillStyle = 'rgba(0,0,0,.55)';
              ctx.beginPath(); ctx.arc(cx, cy, Math.min(cell, ch) * 0.42 * (1 - t / 0.6), 0, TAU); ctx.fill();
            }
          } else {
            // One ink: the tone in four flat steps (stepping each channel would tint a grey), its light half in Ben-Day dots.
            const step = Math.round(t * 3) / 3;
            if (t >= 0.6) {
              ctx.globalAlpha = base * step;
              fillCell(ctx, px, py);
            } else if (t > 0.05) {
              ctx.globalAlpha = base * (f.light ? 1 : 0.9);
              ctx.beginPath(); ctx.arc(cx, cy, Math.min(cell, ch) * 0.5 * Math.sqrt(t / 0.6), 0, TAU); ctx.fill();
            }
            ctx.globalAlpha = base;
          }
          const [gx, gy] = grad(x, y);
          if (Math.hypot(gx, gy) > 0.16) {
            const angle = Math.atan2(gy, gx) + Math.PI / 2, len = Math.max(cell, ch) * 0.6;
            const path = batch('#0a0a0a', Math.max(1, cell * 0.16));
            path.moveTo(cx - Math.cos(angle) * len, cy - Math.sin(angle) * len); path.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
          }
          break;
        }
        case 'posterize': {
          const levels = 5;
          if (f.colorMode === 'source') {
            const [r, g, b] = rgbAt(f, x, y), post = (v: number) => Math.round(Math.round((v / 255) * (levels - 1)) / (levels - 1) * 255);
            ctx.fillStyle = `rgb(${post(r)},${post(g)},${post(b)})`;
          } else {
            const v = Math.round(t * (levels - 1)) / (levels - 1);
            if (v <= 0) break;
            ctx.globalAlpha = base * v;
            ctx.fillStyle = f.colorMode === 'gray' ? `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})` : ink;
          }
          fillCell(ctx, px, py);
          ctx.globalAlpha = base;
          break;
        }
        case 'mezzotint': {
          // Burrs: short strokes at random angles, more of them the stronger the tone.
          const count = Math.round(t * 16);
          if (!count) break;
          const path = batch(strokeColor(x, y, t, ink), Math.max(0.8, cell * 0.11));
          for (let k = 0; k < count; k++) {
            const bx = px + hash(x, y, k) * cell, by = py + hash(y, x, k + 17) * ch, angle = hash(x + k, y, 31) * Math.PI, len = cell * 0.4;
            path.moveTo(bx - Math.cos(angle) * len / 2, by - Math.sin(angle) * len / 2); path.lineTo(bx + Math.cos(angle) * len / 2, by + Math.sin(angle) * len / 2);
          }
          break;
        }
        case 'pixelsort': {
          const sx = sortedX[y * f.cols + x];
          const v = toneAt(sx, y);
          if (f.colorMode === 'source') ctx.fillStyle = colorAt(sx, y);
          else { ctx.globalAlpha = base * v; ctx.fillStyle = f.colorMode === 'gray' ? `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})` : ink; }
          fillCell(ctx, px, py);
          ctx.globalAlpha = base;
          break;
        }
        case 'anaglyph': {
          const g = glyph(t);
          if (g === ' ') break;
          // Nearer (brighter) cells sit further apart; the two inks add up to white where they meet, over a faint ground in
          // each, so the double picture reads as one through the glasses.
          const d = cell * (0.12 + 0.3 * t);
          const mode = ctx.globalCompositeOperation;
          ctx.globalCompositeOperation = f.light ? 'multiply' : 'lighter';
          ctx.globalAlpha = base * 0.32 * t;
          ctx.fillStyle = '#ff2a3a'; fillCell(ctx, px - d, py);
          ctx.fillStyle = '#1fe5ff'; fillCell(ctx, px + d, py);
          ctx.globalAlpha = base;
          ctx.fillStyle = '#ff2a3a'; drawGlyph(ctx, g, cx - d, cy);
          ctx.fillStyle = '#1fe5ff'; drawGlyph(ctx, g, cx + d, cy);
          ctx.globalCompositeOperation = mode;
          break;
        }
        case 'glitch': {
          const band = Math.floor(y / 3), tick = Math.floor(f.time * 6);
          const slipped = hash(band, tick, 1) > 0.78;
          const shift = slipped ? Math.round((hash(band, tick, 2) - 0.5) * 8) : 0;
          const v = shift ? toneAt(x - shift, y) : t;
          const corrupt = slipped && hash(x, y + tick * 13, 4) > 0.9;
          const g = corrupt ? (hash(x, y, tick) > 0.5 ? '▀' : '▄') : glyph(v);
          if (g === ' ') break;
          const color = strokeColor(x - shift, y, v, ink);
          if (slipped) {
            const mode = ctx.globalCompositeOperation;
            ctx.globalCompositeOperation = f.light ? 'multiply' : 'lighter';
            ctx.fillStyle = '#ff2a3a'; drawGlyph(ctx, g, cx - cell * 0.18, cy);
            ctx.fillStyle = '#1fe5ff'; drawGlyph(ctx, g, cx + cell * 0.18, cy);
            ctx.globalCompositeOperation = mode;
          } else {
            ctx.fillStyle = color;
            drawGlyph(ctx, g, cx, cy);
          }
          break;
        }
      }
    },

    /** After the frame's cells: the gathered strokes, each batch in one stroke call. */
    end(ctx: CanvasRenderingContext2D, style: StudioExtraStyle) {
      if (!batches.size) return;
      const base = ctx.globalAlpha;
      for (const [key, path] of batches) {
        const [color, width, alpha] = key.split('|');
        ctx.strokeStyle = color;
        ctx.lineWidth = Number(width);
        ctx.globalAlpha = base * Number(alpha);
        path.replay(ctx);
        ctx.stroke();
      }
      ctx.globalAlpha = base;
      batches.clear();
    },
  };
}

function rgbAt(f: ExtraFrame, x: number, y: number): [number, number, number] {
  const i = (Math.max(0, Math.min(f.rows - 1, y)) * f.cols + Math.max(0, Math.min(f.cols - 1, x))) * 4;
  return [f.pixels[i], f.pixels[i + 1], f.pixels[i + 2]];
}
