/**
 * Pure, zero-dependency, multi-layer ASCII art canvas, drawing primitives, undo/redo history,
 * incremental grid diffing, and frame animation timeline.
 *
 * Built for ASCII art editors, terminal UIs, roguelikes, sprite tools, creative coding libraries,
 * and generative pipelines — runs identically in browsers, Node, Deno, Bun, Workers, and edge runtimes.
 */
import type { AsciiGrid } from './grid';
import {
  gridToAnsi,
  gridToHtml,
  gridToSvg,
  gridToText,
  gridsToAnimatedSvg,
  type AnimatedSvgOptions,
  type AnsiOptions,
  type MarkupOptions,
} from './format';
import { graphemes, graphemeWidth, textWidth } from '../diagram/width';

export type RgbColor = readonly [number, number, number];
export type ColorInput = string | RgbColor | null | undefined;
export type CanvasBlendMode = 'normal' | 'replace' | 'brighten' | 'darken' | 'multiply';
export type CanvasBorderStyle = 'single' | 'rounded' | 'double' | 'heavy' | 'ascii' | 'none';

export interface CanvasCellStyle {
  /** Foreground colour (`#rrggbb`, `#rgb`, `[r, g, b]`, or `null` for default ink). */
  fg?: ColorInput;
  /** Background colour (`#rrggbb`, `#rgb`, `[r, g, b]`, or `null` for transparent). */
  bg?: ColorInput;
  /** Optional cell coverage alpha (`0..1`, default `1`). */
  alpha?: number;
}

export interface CanvasCell {
  /** Grapheme / character at this cell (`''` when transparent / untouched on a layer). */
  ch: string;
  fg: RgbColor | null;
  bg: RgbColor | null;
  /** Optional per-cell coverage alpha (`0..1`), present when `< 1`. */
  alpha?: number;
}

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasLayerInfo {
  readonly id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: CanvasBlendMode;
  offsetX: number;
  offsetY: number;
}

export interface CanvasLayerOptions {
  id?: string;
  name?: string;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  blendMode?: CanvasBlendMode;
  offsetX?: number;
  offsetY?: number;
}

export interface AsciiCanvasOptions {
  /** Ground theme for exported `AsciiGrid` (`'dark'` default or `'light'`). */
  background?: 'dark' | 'light';
  /** Cell height / width ratio for exported `AsciiGrid`. Default `2`. */
  cellAspect?: number;
  /** Default character used when flattening empty cells. Default `' '`. */
  emptyChar?: string;
  /** Max undo/redo history snapshots. Default `100`. */
  maxHistory?: number;
}

export interface DrawLineOptions extends CanvasCellStyle {
  /** Explicit character to draw. Ignored when `boxStyle` is set. */
  char?: string;
  /** Smart box-drawing line that automatically chooses horizontal/vertical strokes and joins intersections. */
  boxStyle?: Exclude<CanvasBorderStyle, 'none'>;
}

export interface DrawRectOptions extends CanvasCellStyle {
  /** Border style (`'single'`, `'rounded'`, `'double'`, `'heavy'`, `'ascii'`, `'none'`). Default `'single'`. */
  border?: CanvasBorderStyle;
  /** Optional interior fill character (e.g. `' '`, `'░'`, `'·'`). Leave undefined for outline only. */
  fill?: string;
  /** Optional interior fill foreground colour (defaults to `fg`). */
  fillFg?: ColorInput;
  /** Optional interior fill background colour (defaults to `bg`). */
  fillBg?: ColorInput;
  /** Optional title inlaid along the top border. */
  title?: string;
}

export interface DrawEllipseOptions extends CanvasCellStyle {
  /** Character used for outline / fill. Default `'•'`. */
  char?: string;
  /** Fill interior instead of outline only. Default `false`. */
  filled?: boolean;
}

export interface DrawTextOptions extends CanvasCellStyle {
  /** Maximum line width before word-wrapping. */
  maxWidth?: number;
  /** Horizontal alignment inside `maxWidth` (or longest line). Default `'left'`. */
  align?: 'left' | 'center' | 'right';
  /** Skip stamping space characters so underlying layers show through. Default `false`. */
  transparentSpaces?: boolean;
}

export interface BlitOptions {
  /** Skip stamping space characters so underlying cells show through. Default `true`. */
  transparentSpaces?: boolean;
  /** Override foreground colour for every stamped cell. */
  fg?: ColorInput;
  /** Override background colour for every stamped cell. */
  bg?: ColorInput;
}

export interface CanvasRegion {
  readonly width: number;
  readonly height: number;
  readonly cells: readonly CanvasCell[];
}

export interface AsciiCellPatch {
  readonly x: number;
  readonly y: number;
  readonly ch: string;
  readonly fg: RgbColor | null;
  readonly bg: RgbColor | null;
  /** Cell coverage alpha (`0..255`), present when the grid carries an `alpha` channel. */
  readonly alpha?: number;
}

export interface AsciiGridDiff {
  readonly columns: number;
  readonly rows: number;
  readonly patches: readonly AsciiCellPatch[];
  readonly count: number;
}

export interface SerializedCanvasLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: CanvasBlendMode;
  offsetX: number;
  offsetY: number;
  cells: { i: number; ch: string; fg?: [number, number, number]; bg?: [number, number, number]; a?: number; p?: 1 }[];
}

export interface SerializedAsciiCanvas {
  version: 1;
  columns: number;
  rows: number;
  background: 'dark' | 'light';
  cellAspect: number;
  emptyChar: string;
  activeLayerId: string;
  layers: SerializedCanvasLayer[];
}

export interface AsciiTimelineFrame {
  readonly id: string;
  readonly canvas: AsciiCanvas;
  durationMs: number;
}

export interface SerializedAsciiTimeline {
  version: 1;
  columns: number;
  rows: number;
  fps: number;
  frames: { id: string; durationMs: number; canvas: SerializedAsciiCanvas }[];
}

// ─── Colour & box-drawing helpers ──────────────────────────────────

function parseColor(input: ColorInput): RgbColor | null {
  if (input == null) return null;
  if (Array.isArray(input) && input.length >= 3) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(input[0]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(input[1]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(input[2]) || 0))),
    ];
  }
  if (typeof input !== 'string') return null;
  const s = input.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgb) {
    return [
      Math.max(0, Math.min(255, Number(rgb[1]))),
      Math.max(0, Math.min(255, Number(rgb[2]))),
      Math.max(0, Math.min(255, Number(rgb[3]))),
    ];
  }
  return null;
}

const BORDERS: Record<Exclude<CanvasBorderStyle, 'none'>, { tl: string; tr: string; bl: string; br: string; h: string; v: string }> = {
  single:  { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  rounded: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' },
  double:  { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  heavy:   { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃' },
  ascii:   { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' },
};

// Bitmask for box-drawing auto-join: 1=N, 2=E, 4=S, 8=W
const BOX_JOIN_TABLES: Record<Exclude<CanvasBorderStyle, 'none'>, readonly string[]> = {
  single:  [' ', '│', '─', '└', '│', '│', '┌', '├', '─', '┘', '─', '┴', '┐', '┤', '┬', '┼'],
  rounded: [' ', '│', '─', '╰', '│', '│', '╭', '├', '─', '╯', '─', '┴', '╮', '┤', '┬', '┼'],
  double:  [' ', '║', '═', '╚', '║', '║', '╔', '╠', '═', '╝', '═', '╩', '╗', '╣', '╦', '╬'],
  heavy:   [' ', '┃', '━', '┗', '┃', '┃', '┏', '┣', '━', '┛', '━', '┻', '┓', '┫', '┳', '╋'],
  ascii:   [' ', '|', '-', '+', '|', '|', '+', '+', '-', '+', '-', '+', '+', '+', '+', '+'],
};

const CHAR_TO_MASK = new Map<string, number>();
for (const table of Object.values(BOX_JOIN_TABLES)) {
  for (let mask = 1; mask < 16; mask++) {
    const ch = table[mask];
    const prev = CHAR_TO_MASK.get(ch) ?? 0;
    if (mask > prev) CHAR_TO_MASK.set(ch, mask);
  }
}

interface InternalLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: CanvasBlendMode;
  offsetX: number;
  offsetY: number;
  chars: string[];
  /** Bit 0 = has fg, Bit 1 = has bg, Bit 2 = wide-char continuation cell, Bit 3 = explicit cell alpha (< 255), Bit 4 = packed 1-col wide glyph */
  flags: Uint8Array;
  fg: Uint8Array;
  bg: Uint8Array;
  /** Per-cell coverage alpha (0..255, default 255). Preserved from `blit(grid)` when `grid.alpha` is set. */
  alpha: Uint8Array;
}

const regionFlags = new WeakMap<CanvasRegion, Uint8Array>();
const internalSetCell = new WeakMap<AsciiCanvas, (x: number, y: number, ch: string, style: CanvasCellStyle | undefined, layerId: string | undefined, packed: boolean) => void>();

function sanitizeLayerWideFlags(l: InternalLayer, cols: number, rows: number, mode: 'cut' | 'rotate'): void {
  if (mode === 'rotate') {
    for (let i = 0; i < cols * rows; i++) {
      if (l.flags[i] & 4) {
        l.chars[i] = '';
        l.flags[i] = 0;
        l.alpha[i] = 255;
      }
    }
    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      for (let x = 0; x < cols; x++) {
        const i = row + x;
        const ch = l.chars[i];
        if (!ch || (l.flags[i] & 16) || graphemeWidth(ch) !== 2) continue;
        if (x + 1 < cols && l.chars[i + 1] === '' && (l.flags[i + 1] & 7) === 0) {
          const ni = i + 1;
          l.chars[ni] = '';
          l.flags[ni] = 4 | (l.flags[i] & 11);
          l.alpha[ni] = l.alpha[i];
          l.fg[ni * 3] = l.fg[i * 3]; l.fg[ni * 3 + 1] = l.fg[i * 3 + 1]; l.fg[ni * 3 + 2] = l.fg[i * 3 + 2];
          l.bg[ni * 3] = l.bg[i * 3]; l.bg[ni * 3 + 1] = l.bg[i * 3 + 1]; l.bg[ni * 3 + 2] = l.bg[i * 3 + 2];
          x++;
        } else {
          l.flags[i] |= 16;
        }
      }
    }
    return;
  }

  for (let y = 0; y < rows; y++) {
    const row = y * cols;
    for (let x = 0; x < cols; x++) {
      const i = row + x;
      const fl = l.flags[i];
      if (fl & 4) {
        const hasLeader = x > 0 && l.chars[i] === '' && l.chars[i - 1] !== '' && !(l.flags[i - 1] & 16) && graphemeWidth(l.chars[i - 1]) === 2;
        if (!hasLeader) {
          l.chars[i] = '';
          l.flags[i] = 0;
          l.alpha[i] = 255;
        }
        continue;
      }
      const ch = l.chars[i];
      if (ch && !(fl & 16) && graphemeWidth(ch) === 2) {
        const hasCont = x + 1 < cols && l.chars[i + 1] === '' && (l.flags[i + 1] & 4) !== 0;
        if (hasCont) {
          x++;
        } else {
          // Leading wide char whose continuation cell was cut off by a boundary crop/resize/shift.
          l.chars[i] = '';
          l.flags[i] = 0;
          l.alpha[i] = 255;
        }
      }
    }
  }
}

function makeLayer(id: string, name: string, size: number, opts: CanvasLayerOptions = {}): InternalLayer {
  return {
    id,
    name,
    visible: opts.visible ?? true,
    locked: opts.locked ?? false,
    opacity: opts.opacity ?? 1,
    blendMode: opts.blendMode ?? 'normal',
    offsetX: Math.round(opts.offsetX ?? 0),
    offsetY: Math.round(opts.offsetY ?? 0),
    chars: new Array<string>(size).fill(''),
    flags: new Uint8Array(size),
    fg: new Uint8Array(size * 3),
    bg: new Uint8Array(size * 3),
    alpha: new Uint8Array(size).fill(255),
  };
}

function cloneLayer(layer: InternalLayer): InternalLayer {
  return {
    id: layer.id,
    name: layer.name,
    visible: layer.visible,
    locked: layer.locked,
    opacity: layer.opacity,
    blendMode: layer.blendMode,
    offsetX: layer.offsetX,
    offsetY: layer.offsetY,
    chars: layer.chars.slice(),
    flags: layer.flags.slice(),
    fg: layer.fg.slice(),
    bg: layer.bg.slice(),
    alpha: layer.alpha.slice(),
  };
}

function blendRgb(
  dr: number, dg: number, db: number,
  sr: number, sg: number, sb: number,
  alpha: number,
  mode: CanvasBlendMode,
): [number, number, number] {
  let r = sr, g = sg, b = sb;
  if (mode === 'brighten') { r = Math.max(dr, sr); g = Math.max(dg, sg); b = Math.max(db, sb); }
  else if (mode === 'darken') { r = Math.min(dr, sr); g = Math.min(dg, sg); b = Math.min(db, sb); }
  else if (mode === 'multiply') { r = (dr * sr) / 255; g = (dg * sg) / 255; b = (db * sb) / 255; }
  if (alpha >= 0.999) return [Math.round(r), Math.round(g), Math.round(b)];
  const inv = 1 - alpha;
  return [Math.round(dr * inv + r * alpha), Math.round(dg * inv + g * alpha), Math.round(db * inv + b * alpha)];
}

interface CanvasSnapshot {
  columns: number;
  rows: number;
  activeLayerId: string;
  layers: InternalLayer[];
}

export interface AsciiCanvas {
  readonly columns: number;
  readonly rows: number;
  readonly background: 'dark' | 'light';
  readonly cellAspect: number;
  readonly activeLayerId: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;

  // ── Layer management ──
  listLayers(): CanvasLayerInfo[];
  getLayer(id?: string): CanvasLayerInfo | null;
  addLayer(options?: CanvasLayerOptions): CanvasLayerInfo;
  removeLayer(id: string): boolean;
  duplicateLayer(id?: string, name?: string): CanvasLayerInfo | null;
  moveLayer(id: string, toIndex: number): boolean;
  updateLayer(id: string, patch: Partial<Omit<CanvasLayerInfo, 'id'>>): CanvasLayerInfo | null;
  setActiveLayer(id: string): boolean;
  mergeDown(id?: string): boolean;
  flatten(): CanvasLayerInfo;

  // ── Cell read/write ──
  getCell(x: number, y: number, layerId?: string): CanvasCell;
  getCompositeCell(x: number, y: number): CanvasCell;
  setCell(x: number, y: number, ch: string, style?: CanvasCellStyle, layerId?: string): this;
  eraseCell(x: number, y: number, layerId?: string): this;
  clear(rect?: CanvasRect, layerId?: string): this;

  // ── Drawing & editing primitives ──
  drawLine(x0: number, y0: number, x1: number, y1: number, options?: DrawLineOptions): this;
  drawRect(x: number, y: number, width: number, height: number, options?: DrawRectOptions): this;
  drawEllipse(cx: number, cy: number, rx: number, ry: number, options?: DrawEllipseOptions): this;
  drawText(x: number, y: number, text: string, options?: DrawTextOptions): this;
  floodFill(x: number, y: number, ch: string, style?: CanvasCellStyle): number;
  blit(source: AsciiGrid | AsciiCanvas | string, dx?: number, dy?: number, options?: BlitOptions): this;

  // ── Regions & transforms ──
  copyRegion(x: number, y: number, width: number, height: number, composite?: boolean): CanvasRegion;
  pasteRegion(region: CanvasRegion, dx: number, dy: number, options?: BlitOptions): this;
  flipHorizontal(rect?: CanvasRect): this;
  flipVertical(rect?: CanvasRect): this;
  rotate90(): this;
  shift(dx: number, dy: number, wrap?: boolean): this;
  resize(columns: number, rows: number): this;
  crop(x: number, y: number, width: number, height: number): this;
  clone(): AsciiCanvas;

  // ── History (undo / redo) ──
  checkpoint(): this;
  undo(): boolean;
  redo(): boolean;
  clearHistory(): this;

  // ── Export & serialization ──
  toGrid(): AsciiGrid;
  toText(): string;
  toAnsi(options?: AnsiOptions): string;
  toSvg(options?: MarkupOptions): string;
  toHtml(options?: MarkupOptions): string;
  serialize(): SerializedAsciiCanvas;
}

/**
 * Creates a mutable, multi-layer ASCII art canvas with drawing primitives, box-drawing auto-join,
 * flood fill, region copy/paste, transforms, undo/redo history, and instant export to Text, ANSI, SVG, HTML, and JSON.
 */
export function createAsciiCanvas(columns: number, rows: number, options: AsciiCanvasOptions = {}): AsciiCanvas {
  let cols = Math.max(1, Math.round(columns));
  let rws = Math.max(1, Math.round(rows));
  const background = options.background ?? 'dark';
  const cellAspect = options.cellAspect ?? 2;
  const emptyChar = options.emptyChar ?? ' ';
  const maxHistory = Math.max(0, Math.round(options.maxHistory ?? 100));

  let seq = 1;
  const nextId = () => `layer-${seq++}`;
  let layers: InternalLayer[] = [makeLayer(nextId(), 'Layer 1', cols * rws)];
  let activeId = layers[0].id;
  let undoStack: CanvasSnapshot[] = [];
  let redoStack: CanvasSnapshot[] = [];

  const toInfo = (l: InternalLayer): CanvasLayerInfo => ({
    id: l.id, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity, blendMode: l.blendMode, offsetX: l.offsetX, offsetY: l.offsetY,
  });

  const findLayer = (id?: string): InternalLayer | null => {
    const target = id ?? activeId;
    return layers.find(l => l.id === target) ?? null;
  };

  const writableLayer = (id?: string): InternalLayer | null => {
    const l = findLayer(id);
    return l && !l.locked ? l : null;
  };

  const takeSnapshot = (): CanvasSnapshot => ({
    columns: cols,
    rows: rws,
    activeLayerId: activeId,
    layers: layers.map(cloneLayer),
  });

  const restoreSnapshot = (snap: CanvasSnapshot) => {
    cols = snap.columns;
    rws = snap.rows;
    activeId = snap.activeLayerId;
    layers = snap.layers.map(cloneLayer);
  };

  const clearCellRaw = (l: InternalLayer, x: number, y: number) => {
    if (x < 0 || x >= cols || y < 0 || y >= rws) return;
    const i = y * cols + x;
    if ((l.flags[i] & 4) && x > 0) {
      l.chars[i - 1] = '';
      l.flags[i - 1] = 0;
      l.alpha[i - 1] = 255;
    }
    if (l.chars[i] && !(l.flags[i] & 16) && graphemeWidth(l.chars[i]) === 2 && x + 1 < cols && (l.flags[i + 1] & 4)) {
      l.chars[i + 1] = '';
      l.flags[i + 1] = 0;
      l.alpha[i + 1] = 255;
    }
    l.chars[i] = '';
    l.flags[i] = 0;
    l.alpha[i] = 255;
  };

  const writeCellRaw = (
    l: InternalLayer,
    x: number,
    y: number,
    ch: string,
    fg: RgbColor | null | undefined,
    bg: RgbColor | null | undefined,
    cellAlpha = 255,
    packed = false,
  ) => {
    if (x < 0 || x >= cols || y < 0 || y >= rws) return;
    const i = y * cols + x;
    // If overwriting the continuation half of a wide glyph, clear its leading cell to avoid a torn glyph.
    if ((l.flags[i] & 4) && x > 0) {
      l.chars[i - 1] = '';
      l.flags[i - 1] = 0;
      l.alpha[i - 1] = 255;
    }
    // If overwriting the leading cell of a previous wide glyph, release its continuation cell.
    if (l.chars[i] && !(l.flags[i] & 16) && graphemeWidth(l.chars[i]) === 2 && x + 1 < cols && (l.flags[i + 1] & 4)) {
      l.chars[i + 1] = '';
      l.flags[i + 1] = 0;
      l.alpha[i + 1] = 255;
    }
    l.flags[i] &= ~(4 | 16);
    l.chars[i] = ch;
    const a8 = Math.max(0, Math.min(255, Math.round(cellAlpha)));
    l.alpha[i] = a8;
    if (a8 < 255) l.flags[i] |= 8; else l.flags[i] &= ~8;
    const c3 = i * 3;
    if (fg !== undefined) {
      if (fg === null) l.flags[i] &= ~1;
      else { l.flags[i] |= 1; l.fg[c3] = fg[0]; l.fg[c3 + 1] = fg[1]; l.fg[c3 + 2] = fg[2]; }
    }
    if (bg !== undefined) {
      if (bg === null) l.flags[i] &= ~2;
      else { l.flags[i] |= 2; l.bg[c3] = bg[0]; l.bg[c3 + 1] = bg[1]; l.bg[c3 + 2] = bg[2]; }
    }
    // Wide grapheme (CJK / emoji, 2 terminal columns): either packed 1-col (Kanji grid) or 2-col with continuation cell.
    if (ch && graphemeWidth(ch) === 2) {
      if (packed) {
        l.flags[i] |= 16;
      } else if (x + 1 < cols) {
        const ni = i + 1;
        // If the trailing column itself started another wide glyph, release its continuation too.
        if (l.chars[ni] && !(l.flags[ni] & 16) && graphemeWidth(l.chars[ni]) === 2 && x + 2 < cols && (l.flags[ni + 1] & 4)) {
          l.chars[ni + 1] = '';
          l.flags[ni + 1] = 0;
          l.alpha[ni + 1] = 255;
        }
        l.chars[ni] = '';
        l.flags[ni] = 4 | (a8 < 255 ? 8 : 0);
        l.alpha[ni] = a8;
        if (fg !== undefined && fg !== null) { l.flags[ni] |= 1; l.fg[ni * 3] = fg[0]; l.fg[ni * 3 + 1] = fg[1]; l.fg[ni * 3 + 2] = fg[2]; }
        if (bg !== undefined && bg !== null) { l.flags[ni] |= 2; l.bg[ni * 3] = bg[0]; l.bg[ni * 3 + 1] = bg[1]; l.bg[ni * 3 + 2] = bg[2]; }
      }
    }
  };

  const readCellRaw = (l: InternalLayer, x: number, y: number): CanvasCell => {
    if (x < 0 || x >= cols || y < 0 || y >= rws) return { ch: '', fg: null, bg: null };
    const i = y * cols + x;
    const fl = l.flags[i];
    const c3 = i * 3;
    const cell: CanvasCell = {
      ch: l.chars[i],
      fg: fl & 1 ? [l.fg[c3], l.fg[c3 + 1], l.fg[c3 + 2]] : null,
      bg: fl & 2 ? [l.bg[c3], l.bg[c3 + 1], l.bg[c3 + 2]] : null,
    };
    if ((fl & 8) && l.alpha[i] < 255) cell.alpha = l.alpha[i] / 255;
    return cell;
  };

  const compositeGrid = (): {
    chars: string[];
    fg: Uint8Array | null;
    bg: Uint8Array | null;
    alpha: Uint8Array | null;
    hasFg: Uint8Array;
    hasBg: Uint8Array;
    wideCont: Uint8Array;
    widePacked: Uint8Array;
  } => {
    const n = cols * rws;
    const chars = new Array<string>(n).fill(emptyChar);
    const hasFg = new Uint8Array(n);
    const hasBg = new Uint8Array(n);
    const wideCont = new Uint8Array(n);
    const widePacked = new Uint8Array(n);
    const compAlpha = new Float32Array(n);
    const fg = new Uint8Array(n * 3);
    const bg = new Uint8Array(n * 3);
    let anyFg = false, anyBg = false, anyExplicitAlpha = false;
    const defaultInk = background === 'dark' ? 235 : 24;
    const defaultGround = background === 'dark' ? 12 : 248;

    for (let li = 0; li < layers.length; li++) {
      const l = layers[li];
      if (!l.visible || l.opacity <= 0) continue;
      const layerOpacity = Math.max(0, Math.min(1, l.opacity));
      if (layerOpacity < 1) anyExplicitAlpha = true;
      const mode = l.blendMode;
      const ox = l.offsetX, oy = l.offsetY;
      for (let sy = 0; sy < rws; sy++) {
        const dy = sy + oy;
        if (dy < 0 || dy >= rws) continue;
        const sRow = sy * cols, dRow = dy * cols;
        for (let sx = 0; sx < cols; sx++) {
          const dx = sx + ox;
          if (dx < 0 || dx >= cols) continue;
          const si = sRow + sx;
          const ch = l.chars[si];
          const fl = l.flags[si];
          const hasExplicitCellAlpha = (fl & 8) !== 0;
          if (hasExplicitCellAlpha) anyExplicitAlpha = true;
          if (ch === '' && (fl & 7) === 0 && mode !== 'replace') {
            continue;
          }
          const di = dRow + dx;
          const s3 = si * 3, d3 = di * 3;
          const cellAlpha = (hasExplicitCellAlpha ? l.alpha[si] / 255 : 1) * layerOpacity;
          if (mode === 'replace') {
            compAlpha[di] = cellAlpha;
          } else {
            compAlpha[di] = cellAlpha + compAlpha[di] * (1 - cellAlpha);
          }
          if (fl & 4) {
            // Only honor continuation cell when its leading wide char was composited at dx - 1.
            const validLeader = sx > 0 && dx > 0 && l.chars[si - 1] !== '' && !(l.flags[si - 1] & 16) && graphemeWidth(l.chars[si - 1]) === 2;
            if (!validLeader) continue;
            if (dx + 1 < cols && wideCont[di + 1]) { wideCont[di + 1] = 0; chars[di + 1] = emptyChar; }
            wideCont[di] = 1;
            widePacked[di] = 0;
            chars[di] = '';
          } else if (ch !== '' || mode === 'replace') {
            if (wideCont[di] && dx > 0) chars[di - 1] = emptyChar;
            if (dx + 1 < cols && wideCont[di + 1]) { wideCont[di + 1] = 0; chars[di + 1] = emptyChar; }
            wideCont[di] = 0;
            const isPacked = (fl & 16) !== 0;
            const isTwoCol = !isPacked && ch !== '' && graphemeWidth(ch) === 2 && sx + 1 < cols && (l.flags[si + 1] & 4) !== 0;
            if (isTwoCol && dx + 1 >= cols) {
              // Offset clipped the trailing half of a 2-column wide char off the right edge.
              widePacked[di] = 0;
              chars[di] = emptyChar;
            } else {
              widePacked[di] = isPacked ? 1 : 0;
              chars[di] = ch || emptyChar;
              if (isTwoCol && dx + 1 < cols) {
                if (dx + 2 < cols && wideCont[di + 2]) { wideCont[di + 2] = 0; chars[di + 2] = emptyChar; }
                wideCont[di + 1] = 1;
                widePacked[di + 1] = 0;
                chars[di + 1] = '';
              }
            }
          }
          if (fl & 1) {
            anyFg = true;
            if (hasFg[di]) {
              const [r, g, b] = blendRgb(fg[d3], fg[d3 + 1], fg[d3 + 2], l.fg[s3], l.fg[s3 + 1], l.fg[s3 + 2], cellAlpha, mode);
              fg[d3] = r; fg[d3 + 1] = g; fg[d3 + 2] = b;
            } else {
              const [r, g, b] = blendRgb(defaultInk, defaultInk, defaultInk, l.fg[s3], l.fg[s3 + 1], l.fg[s3 + 2], cellAlpha, mode === 'normal' ? 'normal' : mode);
              fg[d3] = r; fg[d3 + 1] = g; fg[d3 + 2] = b;
              hasFg[di] = 1;
            }
          } else if (mode === 'replace') {
            hasFg[di] = 0;
          }
          if (fl & 2) {
            anyBg = true;
            if (hasBg[di]) {
              const [r, g, b] = blendRgb(bg[d3], bg[d3 + 1], bg[d3 + 2], l.bg[s3], l.bg[s3 + 1], l.bg[s3 + 2], cellAlpha, mode);
              bg[d3] = r; bg[d3 + 1] = g; bg[d3 + 2] = b;
            } else {
              const [r, g, b] = blendRgb(defaultGround, defaultGround, defaultGround, l.bg[s3], l.bg[s3 + 1], l.bg[s3 + 2], cellAlpha, mode);
              bg[d3] = r; bg[d3 + 1] = g; bg[d3 + 2] = b;
              hasBg[di] = 1;
            }
          } else if (mode === 'replace') {
            hasBg[di] = 0;
          }
        }
      }
    }
    if (anyFg) {
      for (let i = 0; i < n; i++) {
        if (!hasFg[i]) { const c3 = i * 3; fg[c3] = fg[c3 + 1] = fg[c3 + 2] = defaultInk; }
      }
    }
    // Emit `alpha` when any cell has < 1 alpha OR when some cells have `backgrounds` while others stay transparent.
    // Never backfill transparent cells in `bg` with an opaque default ground colour.
    let outAlpha: Uint8Array | null = null;
    if (anyBg || anyExplicitAlpha) {
      const aArr = new Uint8Array(n);
      let anySubOpaque = false;
      for (let i = 0; i < n; i++) {
        let a8 = Math.max(0, Math.min(255, Math.round(compAlpha[i] * 255)));
        if (anyBg && !hasBg[i] && a8 === 255) {
          // Cell has no background colour (transparent bg): keep glyph visible (< 255) or empty (0).
          a8 = chars[i] === emptyChar && !hasFg[i] ? 0 : 254;
        }
        aArr[i] = a8;
        if (a8 < 255) anySubOpaque = true;
      }
      if (anySubOpaque) outAlpha = aArr;
    }
    return { chars, fg: anyFg ? fg : null, bg: anyBg ? bg : null, alpha: outAlpha, hasFg, hasBg, wideCont, widePacked };
  };

  const api: AsciiCanvas = {
    get columns() { return cols; },
    get rows() { return rws; },
    get background() { return background; },
    get cellAspect() { return cellAspect; },
    get activeLayerId() { return activeId; },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },

    listLayers() { return layers.map(toInfo); },
    getLayer(id) { const l = findLayer(id); return l ? toInfo(l) : null; },
    addLayer(opts = {}) {
      const id = opts.id && !layers.some(l => l.id === opts.id) ? opts.id : nextId();
      const l = makeLayer(id, opts.name ?? `Layer ${layers.length + 1}`, cols * rws, opts);
      layers.push(l);
      activeId = l.id;
      return toInfo(l);
    },
    removeLayer(id) {
      if (layers.length <= 1) return false;
      const idx = layers.findIndex(l => l.id === id);
      if (idx < 0) return false;
      layers.splice(idx, 1);
      if (activeId === id) activeId = layers[Math.max(0, idx - 1)].id;
      return true;
    },
    duplicateLayer(id, name) {
      const src = findLayer(id);
      if (!src) return null;
      const copy = cloneLayer(src);
      copy.id = nextId();
      copy.name = name ?? `${src.name} copy`;
      const idx = layers.indexOf(src);
      layers.splice(idx + 1, 0, copy);
      activeId = copy.id;
      return toInfo(copy);
    },
    moveLayer(id, toIndex) {
      const from = layers.findIndex(l => l.id === id);
      if (from < 0) return false;
      const to = Math.max(0, Math.min(layers.length - 1, Math.round(toIndex)));
      const [item] = layers.splice(from, 1);
      layers.splice(to, 0, item);
      return true;
    },
    updateLayer(id, patch) {
      const l = findLayer(id);
      if (!l) return null;
      if (patch.name !== undefined) l.name = patch.name;
      if (patch.visible !== undefined) l.visible = !!patch.visible;
      if (patch.locked !== undefined) l.locked = !!patch.locked;
      if (patch.opacity !== undefined) l.opacity = Math.max(0, Math.min(1, Number(patch.opacity)));
      if (patch.blendMode !== undefined) l.blendMode = patch.blendMode;
      if (patch.offsetX !== undefined) l.offsetX = Math.round(patch.offsetX);
      if (patch.offsetY !== undefined) l.offsetY = Math.round(patch.offsetY);
      return toInfo(l);
    },
    setActiveLayer(id) {
      if (!layers.some(l => l.id === id)) return false;
      activeId = id;
      return true;
    },
    mergeDown(id) {
      const idx = layers.findIndex(l => l.id === (id ?? activeId));
      if (idx <= 0) return false;
      const top = layers[idx], bot = layers[idx - 1];
      if (bot.locked) return false;
      const alpha = Math.max(0, Math.min(1, top.opacity));
      if (top.visible && alpha > 0) {
        const ox = top.offsetX - bot.offsetX, oy = top.offsetY - bot.offsetY;
        for (let sy = 0; sy < rws; sy++) {
          const dy = sy + oy;
          if (dy < 0 || dy >= rws) continue;
          for (let sx = 0; sx < cols; sx++) {
            const dx = sx + ox;
            if (dx < 0 || dx >= cols) continue;
            const si = sy * cols + sx, di = dy * cols + dx;
            const ch = top.chars[si], fl = top.flags[si];
            if (ch === '' && fl === 0 && top.blendMode !== 'replace') continue;
            if (fl & 4) {
              bot.chars[di] = '';
              bot.flags[di] = (bot.flags[di] & ~16) | 4;
            } else if (ch !== '' || top.blendMode === 'replace') {
              if ((bot.flags[di] & 4) && dx > 0) { bot.chars[di - 1] = ''; bot.flags[di - 1] = 0; bot.alpha[di - 1] = 255; }
              if (bot.chars[di] && !(bot.flags[di] & 16) && graphemeWidth(bot.chars[di]) === 2 && dx + 1 < cols && (bot.flags[di + 1] & 4)) {
                bot.chars[di + 1] = ''; bot.flags[di + 1] = 0; bot.alpha[di + 1] = 255;
              }
              bot.chars[di] = ch;
              bot.flags[di] = (bot.flags[di] & ~(4 | 16)) | (fl & 16);
            }
            const s3 = si * 3, d3 = di * 3;
            if (fl & 1) {
              if (bot.flags[di] & 1) {
                const [r, g, b] = blendRgb(bot.fg[d3], bot.fg[d3 + 1], bot.fg[d3 + 2], top.fg[s3], top.fg[s3 + 1], top.fg[s3 + 2], alpha, top.blendMode);
                bot.fg[d3] = r; bot.fg[d3 + 1] = g; bot.fg[d3 + 2] = b;
              } else {
                bot.flags[di] |= 1;
                bot.fg[d3] = top.fg[s3]; bot.fg[d3 + 1] = top.fg[s3 + 1]; bot.fg[d3 + 2] = top.fg[s3 + 2];
              }
            }
            if (fl & 2) {
              if (bot.flags[di] & 2) {
                const [r, g, b] = blendRgb(bot.bg[d3], bot.bg[d3 + 1], bot.bg[d3 + 2], top.bg[s3], top.bg[s3 + 1], top.bg[s3 + 2], alpha, top.blendMode);
                bot.bg[d3] = r; bot.bg[d3 + 1] = g; bot.bg[d3 + 2] = b;
              } else {
                bot.flags[di] |= 2;
                bot.bg[d3] = top.bg[s3]; bot.bg[d3 + 1] = top.bg[s3 + 1]; bot.bg[d3 + 2] = top.bg[s3 + 2];
              }
            }
            if ((fl & 8) || alpha < 1) {
              const srcA = ((fl & 8) ? top.alpha[si] / 255 : 1) * alpha;
              const dstA = bot.chars[di] === '' && (bot.flags[di] & 7) === 0 ? 0 : (bot.flags[di] & 8) ? bot.alpha[di] / 255 : 1;
              const nextA = top.blendMode === 'replace' ? srcA : srcA + dstA * (1 - srcA);
              const a8 = Math.max(0, Math.min(255, Math.round(nextA * 255)));
              bot.alpha[di] = a8;
              if (a8 < 255) bot.flags[di] |= 8; else bot.flags[di] &= ~8;
            }
          }
        }
        sanitizeLayerWideFlags(bot, cols, rws, 'cut');
      }
      layers.splice(idx, 1);
      activeId = bot.id;
      return true;
    },
    flatten() {
      const comp = compositeGrid();
      const flat = makeLayer(nextId(), 'Flattened', cols * rws);
      for (let i = 0; i < cols * rws; i++) {
        if (comp.wideCont[i]) {
          flat.chars[i] = '';
          flat.flags[i] |= 4;
        } else {
          flat.chars[i] = comp.chars[i] === emptyChar && !comp.hasFg[i] && !comp.hasBg[i] ? '' : comp.chars[i];
          if (comp.widePacked[i]) flat.flags[i] |= 16;
        }
        const c3 = i * 3;
        if (comp.fg && comp.hasFg[i]) { flat.flags[i] |= 1; flat.fg[c3] = comp.fg[c3]; flat.fg[c3 + 1] = comp.fg[c3 + 1]; flat.fg[c3 + 2] = comp.fg[c3 + 2]; }
        if (comp.bg && comp.hasBg[i]) { flat.flags[i] |= 2; flat.bg[c3] = comp.bg[c3]; flat.bg[c3 + 1] = comp.bg[c3 + 1]; flat.bg[c3 + 2] = comp.bg[c3 + 2]; }
        if (comp.alpha && comp.alpha[i] < 255) { flat.flags[i] |= 8; flat.alpha[i] = comp.alpha[i]; }
      }
      layers = [flat];
      activeId = flat.id;
      return toInfo(flat);
    },

    getCell(x, y, layerId) {
      const l = findLayer(layerId);
      return l ? readCellRaw(l, Math.round(x), Math.round(y)) : { ch: '', fg: null, bg: null };
    },
    getCompositeCell(x, y) {
      const ix = Math.round(x), iy = Math.round(y);
      if (ix < 0 || ix >= cols || iy < 0 || iy >= rws) return { ch: emptyChar, fg: null, bg: null };
      const comp = compositeGrid();
      const i = iy * cols + ix, c3 = i * 3;
      const cell: CanvasCell = {
        ch: comp.chars[i],
        fg: comp.fg && comp.hasFg[i] ? [comp.fg[c3], comp.fg[c3 + 1], comp.fg[c3 + 2]] : null,
        bg: comp.bg && comp.hasBg[i] ? [comp.bg[c3], comp.bg[c3 + 1], comp.bg[c3 + 2]] : null,
      };
      if (comp.alpha && comp.alpha[i] < 255) cell.alpha = comp.alpha[i] / 255;
      return cell;
    },
    setCell(x, y, ch, style, layerId) {
      const l = writableLayer(layerId);
      if (!l) return api;
      const fg = style && 'fg' in style ? parseColor(style.fg) : undefined;
      const bg = style && 'bg' in style ? parseColor(style.bg) : undefined;
      const cellAlpha = style && typeof style.alpha === 'number' && Number.isFinite(style.alpha)
        ? Math.round(Math.max(0, Math.min(1, style.alpha)) * 255)
        : 255;
      writeCellRaw(l, Math.round(x), Math.round(y), ch, fg, bg, cellAlpha);
      return api;
    },
    eraseCell(x, y, layerId) {
      const l = writableLayer(layerId);
      if (!l) return api;
      clearCellRaw(l, Math.round(x), Math.round(y));
      return api;
    },
    clear(rect, layerId) {
      const l = writableLayer(layerId);
      if (!l) return api;
      if (!rect) {
        l.chars.fill('');
        l.flags.fill(0);
        l.alpha.fill(255);
        return api;
      }
      const x0 = Math.max(0, Math.round(rect.x)), y0 = Math.max(0, Math.round(rect.y));
      const x1 = Math.min(cols, Math.round(rect.x + rect.width)), y1 = Math.min(rws, Math.round(rect.y + rect.height));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) clearCellRaw(l, x, y);
      }
      return api;
    },

    drawLine(x0, y0, x1, y1, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      let ix0 = Math.round(x0), iy0 = Math.round(y0), ix1 = Math.round(x1), iy1 = Math.round(y1);
      const fg = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bg = 'bg' in opts ? parseColor(opts.bg) : undefined;
      const points: [number, number][] = [];
      const dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
      const dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
      let err = dx + dy;
      while (true) {
        points.push([ix0, iy0]);
        if (ix0 === ix1 && iy0 === iy1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; ix0 += sx; }
        if (e2 <= dx) { err += dx; iy0 += sy; }
      }
      if (opts.boxStyle) {
        const table = BOX_JOIN_TABLES[opts.boxStyle];
        for (let k = 0; k < points.length; k++) {
          const [px, py] = points[k];
          if (px < 0 || px >= cols || py < 0 || py >= rws) continue;
          let mask = CHAR_TO_MASK.get(l.chars[py * cols + px]) ?? 0;
          const prev = k > 0 ? points[k - 1] : null;
          const next = k + 1 < points.length ? points[k + 1] : null;
          for (const nb of [prev, next]) {
            if (!nb) continue;
            if (nb[1] < py) mask |= 1;
            if (nb[0] > px) mask |= 2;
            if (nb[1] > py) mask |= 4;
            if (nb[0] < px) mask |= 8;
          }
          if (mask === 0) mask = dx >= -dy ? 10 : 5;
          writeCellRaw(l, px, py, table[mask] || table[10], fg, bg);
        }
        return api;
      }
      const ch = opts.char ?? (dx === 0 ? '│' : dy === 0 ? '─' : (sx * sy > 0 ? '\\' : '/'));
      for (const [px, py] of points) writeCellRaw(l, px, py, ch, fg, bg);
      return api;
    },

    drawRect(x, y, width, height, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      const ix = Math.round(x), iy = Math.round(y), w = Math.round(width), h = Math.round(height);
      if (w <= 0 || h <= 0) return api;
      const fg = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bg = 'bg' in opts ? parseColor(opts.bg) : undefined;
      const fillFg = 'fillFg' in opts ? parseColor(opts.fillFg) : fg;
      const fillBg = 'fillBg' in opts ? parseColor(opts.fillBg) : bg;
      const border = opts.border ?? 'single';

      if (opts.fill !== undefined) {
        const inset = border === 'none' ? 0 : 1;
        for (let py = iy + inset; py < iy + h - inset; py++) {
          for (let px = ix + inset; px < ix + w - inset; px++) {
            writeCellRaw(l, px, py, opts.fill, fillFg, fillBg);
          }
        }
      }
      if (border !== 'none') {
        const b = BORDERS[border];
        const x1 = ix + w - 1, y1 = iy + h - 1;
        for (let px = ix + 1; px < x1; px++) {
          writeCellRaw(l, px, iy, b.h, fg, bg);
          if (h > 1) writeCellRaw(l, px, y1, b.h, fg, bg);
        }
        for (let py = iy + 1; py < y1; py++) {
          writeCellRaw(l, ix, py, b.v, fg, bg);
          if (w > 1) writeCellRaw(l, x1, py, b.v, fg, bg);
        }
        writeCellRaw(l, ix, iy, b.tl, fg, bg);
        if (w > 1) writeCellRaw(l, x1, iy, b.tr, fg, bg);
        if (h > 1) writeCellRaw(l, ix, y1, b.bl, fg, bg);
        if (w > 1 && h > 1) writeCellRaw(l, x1, y1, b.br, fg, bg);
        if (opts.title && w > 4) {
          const maxTitleCols = w - 4;
          const titleChars = graphemes(opts.title);
          let used = 0;
          const kept: string[] = [];
          for (const g of titleChars) {
            const gw = Math.max(1, graphemeWidth(g));
            if (used + gw > maxTitleCols) break;
            kept.push(g);
            used += gw;
          }
          const label = [' ', ...kept, ' '];
          let cx = ix + 1;
          for (const g of label) {
            writeCellRaw(l, cx, iy, g, fg, bg);
            cx += Math.max(1, graphemeWidth(g));
          }
        }
      }
      return api;
    },

    drawEllipse(cx, cy, rx, ry, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      const icx = Math.round(cx), icy = Math.round(cy);
      const irx = Math.max(0, Math.round(rx)), iry = Math.max(0, Math.round(ry));
      const ch = opts.char ?? '•';
      const fg = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bg = 'bg' in opts ? parseColor(opts.bg) : undefined;
      if (irx === 0 && iry === 0) { writeCellRaw(l, icx, icy, ch, fg, bg); return api; }
      if (opts.filled) {
        const rx2 = Math.max(1, irx * irx), ry2 = Math.max(1, iry * iry);
        for (let dy = -iry; dy <= iry; dy++) {
          for (let dx = -irx; dx <= irx; dx++) {
            if ((dx * dx) / rx2 + (dy * dy) / ry2 <= 1.0 + 1e-6) writeCellRaw(l, icx + dx, icy + dy, ch, fg, bg);
          }
        }
        return api;
      }
      const steps = Math.max(16, Math.ceil(2 * Math.PI * Math.max(irx, iry) * 2));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        writeCellRaw(l, Math.round(icx + Math.cos(a) * irx), Math.round(icy + Math.sin(a) * iry), ch, fg, bg);
      }
      return api;
    },

    drawText(x, y, text, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      const ix = Math.round(x), iy = Math.round(y);
      const fg = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bg = 'bg' in opts ? parseColor(opts.bg) : undefined;
      const rawLines = text.split('\n');
      const lines: string[] = [];
      if (opts.maxWidth && opts.maxWidth > 0) {
        const mw = Math.floor(opts.maxWidth);
        for (const raw of rawLines) {
          if (textWidth(raw) <= mw) { lines.push(raw); continue; }
          const words = raw.split(' ');
          let cur = '';
          let curW = 0;
          for (const word of words) {
            const ww = textWidth(word);
            if (!cur) { cur = word; curW = ww; }
            else if (curW + 1 + ww <= mw) { cur += ' ' + word; curW += 1 + ww; }
            else { lines.push(cur); cur = word; curW = ww; }
          }
          if (cur) lines.push(cur);
        }
      } else {
        lines.push(...rawLines);
      }
      const boxW = opts.maxWidth && opts.maxWidth > 0 ? Math.floor(opts.maxWidth) : Math.max(0, ...lines.map(ln => textWidth(ln)));
      for (let r = 0; r < lines.length; r++) {
        const glyphs = graphemes(lines[r]);
        const lineW = textWidth(lines[r]);
        const pad = opts.align === 'right' ? Math.max(0, boxW - lineW) : opts.align === 'center' ? Math.max(0, Math.floor((boxW - lineW) / 2)) : 0;
        let col = ix + pad;
        for (let c = 0; c < glyphs.length; c++) {
          const g = glyphs[c];
          const gw = Math.max(1, graphemeWidth(g));
          if (opts.transparentSpaces && g === ' ') { col += gw; continue; }
          if (gw === 2 && col + 1 >= cols) break;
          writeCellRaw(l, col, iy + r, g, fg, bg);
          col += gw;
        }
      }
      return api;
    },

    floodFill(x, y, ch, style) {
      const l = writableLayer();
      if (!l) return 0;
      const sx = Math.round(x), sy = Math.round(y);
      if (sx < 0 || sx >= cols || sy < 0 || sy >= rws) return 0;
      const fg = style && 'fg' in style ? parseColor(style.fg) : undefined;
      const bg = style && 'bg' in style ? parseColor(style.bg) : undefined;
      const si = sy * cols + sx;
      const targetCh = l.chars[si];
      const targetFlag = l.flags[si];
      const tFgR = l.fg[si * 3], tFgG = l.fg[si * 3 + 1], tFgB = l.fg[si * 3 + 2];
      const sameTarget = (i: number) => {
        if (l.chars[i] !== targetCh) return false;
        if ((l.flags[i] & 1) !== (targetFlag & 1)) return false;
        if (targetFlag & 1) {
          const c3 = i * 3;
          if (l.fg[c3] !== tFgR || l.fg[c3 + 1] !== tFgG || l.fg[c3 + 2] !== tFgB) return false;
        }
        return true;
      };
      // Avoid infinite loop if replacing with exact same cell
      const sameChar = targetCh === ch;
      const sameFg = fg === undefined || (fg === null ? !(targetFlag & 1) : !!(targetFlag & 1) && fg[0] === tFgR && fg[1] === tFgG && fg[2] === tFgB);
      if (sameChar && sameFg && bg === undefined) return 0;

      const visited = new Uint8Array(cols * rws);
      const stack = new Int32Array(cols * rws);
      let top = 0, filled = 0;
      stack[top++] = si;
      visited[si] = 1;
      while (top > 0) {
        const idx = stack[--top];
        const px = idx % cols, py = (idx / cols) | 0;
        writeCellRaw(l, px, py, ch, fg, bg);
        filled++;
        if (px > 0 && !visited[idx - 1] && sameTarget(idx - 1)) { visited[idx - 1] = 1; stack[top++] = idx - 1; }
        if (px + 1 < cols && !visited[idx + 1] && sameTarget(idx + 1)) { visited[idx + 1] = 1; stack[top++] = idx + 1; }
        if (py > 0 && !visited[idx - cols] && sameTarget(idx - cols)) { visited[idx - cols] = 1; stack[top++] = idx - cols; }
        if (py + 1 < rws && !visited[idx + cols] && sameTarget(idx + cols)) { visited[idx + cols] = 1; stack[top++] = idx + cols; }
      }
      return filled;
    },

    blit(source, dx = 0, dy = 0, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      const ix = Math.round(dx), iy = Math.round(dy);
      const skipSpaces = opts.transparentSpaces ?? true;
      const fgOverride = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bgOverride = 'bg' in opts ? parseColor(opts.bg) : undefined;

      if (typeof source === 'string') {
        const lines = source.split('\n');
        for (let r = 0; r < lines.length; r++) {
          const glyphs = graphemes(lines[r]);
          let col = ix;
          for (let c = 0; c < glyphs.length; c++) {
            const g = glyphs[c];
            const gw = Math.max(1, graphemeWidth(g));
            if (skipSpaces && g === ' ') { col += gw; continue; }
            writeCellRaw(l, col, iy + r, g, fgOverride, bgOverride);
            col += gw;
          }
        }
        return api;
      }

      const grid: AsciiGrid = 'toGrid' in source ? source.toGrid() : source;
      const srcAlpha = grid.alpha ?? null;
      for (let r = 0; r < grid.rows; r++) {
        const glyphs = graphemes(grid.lines[r] ?? '');
        const wideStep = glyphs.length < grid.columns;
        const packedRow = !wideStep && glyphs.length >= grid.columns;
        let col = 0;
        for (let c = 0; c < glyphs.length && col < grid.columns; c++) {
          const ch = glyphs[c];
          const gw = Math.max(1, graphemeWidth(ch));
          const step = wideStep ? gw : 1;
          const packed = packedRow && gw === 2;
          const cellIdx = r * grid.columns + col;
          const cellAlpha = srcAlpha ? srcAlpha[cellIdx] : 255;
          if (cellAlpha === 0 && bgOverride === undefined) {
            // Preserve explicit transparency on empty destination cells without overwriting underlying art.
            const tx = ix + col, ty = iy + r;
            if (tx >= 0 && tx < cols && ty >= 0 && ty < rws) {
              const di = ty * cols + tx;
              if (!skipSpaces || (l.chars[di] === '' && (l.flags[di] & 7) === 0)) {
                clearCellRaw(l, tx, ty);
                l.chars[di] = '';
                l.flags[di] = 8;
                l.alpha[di] = 0;
              }
            }
          } else if (!skipSpaces || ch !== ' ' || cellAlpha < 255) {
            const idx3 = cellIdx * 3;
            const fg: RgbColor | null | undefined = fgOverride !== undefined
              ? fgOverride
              : grid.colors
                ? [grid.colors[idx3], grid.colors[idx3 + 1], grid.colors[idx3 + 2]]
                : (!skipSpaces ? null : undefined);
            const bg: RgbColor | null | undefined = bgOverride !== undefined
              ? bgOverride
              : grid.backgrounds && cellAlpha === 255
                ? [grid.backgrounds[idx3], grid.backgrounds[idx3 + 1], grid.backgrounds[idx3 + 2]]
                : (!skipSpaces && (cellAlpha < 255 || !!grid.backgrounds))
                  ? null
                  : undefined;
            writeCellRaw(l, ix + col, iy + r, ch, fg, bg, cellAlpha, packed);
          }
          col += step;
        }
      }
      return api;
    },

    copyRegion(x, y, width, height, composite = false) {
      const ix = Math.round(x), iy = Math.round(y), w = Math.max(0, Math.round(width)), h = Math.max(0, Math.round(height));
      const cells: CanvasCell[] = new Array(w * h);
      const flags = new Uint8Array(w * h);
      const l = composite ? null : findLayer();
      const comp = composite ? compositeGrid() : null;
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const px = ix + c, py = iy + r, dst = r * w + c;
          if (composite && comp) {
            if (px < 0 || px >= cols || py < 0 || py >= rws) {
              cells[dst] = { ch: '', fg: null, bg: null };
            } else {
              const i = py * cols + px, c3 = i * 3;
              const cell: CanvasCell = {
                ch: comp.chars[i],
                fg: comp.fg && comp.hasFg[i] ? [comp.fg[c3], comp.fg[c3 + 1], comp.fg[c3 + 2]] : null,
                bg: comp.bg && comp.hasBg[i] ? [comp.bg[c3], comp.bg[c3 + 1], comp.bg[c3 + 2]] : null,
              };
              let fl = 0;
              if (comp.wideCont[i]) fl |= 4;
              if (comp.widePacked[i]) fl |= 16;
              if (comp.alpha && comp.alpha[i] < 255) { cell.alpha = comp.alpha[i] / 255; fl |= 8; }
              cells[dst] = cell;
              flags[dst] = fl;
            }
          } else if (l && px >= 0 && px < cols && py >= 0 && py < rws) {
            cells[dst] = readCellRaw(l, px, py);
            flags[dst] = l.flags[py * cols + px];
          } else {
            cells[dst] = { ch: '', fg: null, bg: null };
          }
        }
      }
      const region: CanvasRegion = { width: w, height: h, cells };
      regionFlags.set(region, flags);
      return region;
    },

    pasteRegion(region, dx, dy, opts = {}) {
      const l = writableLayer();
      if (!l) return api;
      const ix = Math.round(dx), iy = Math.round(dy);
      const skipSpaces = opts.transparentSpaces ?? true;
      const fgO = 'fg' in opts ? parseColor(opts.fg) : undefined;
      const bgO = 'bg' in opts ? parseColor(opts.bg) : undefined;
      const rFlags = regionFlags.get(region);
      for (let r = 0; r < region.height; r++) {
        for (let c = 0; c < region.width; c++) {
          const ri = r * region.width + c;
          const cell = region.cells[ri];
          if (!cell) continue;
          const rfl = rFlags ? rFlags[ri] : 0;
          // Continuation cell was already written by its leading wide char at c - 1 (or orphaned at left edge).
          if (rfl & 4) continue;
          const cellAlpha = cell.alpha !== undefined && Number.isFinite(cell.alpha)
            ? Math.round(Math.max(0, Math.min(1, cell.alpha)) * 255)
            : 255;
          const packed = (rfl & 16) !== 0;
          if (cell.ch === '' && cellAlpha === 0 && (rfl & 8)) {
            if (!skipSpaces) {
              const tx = ix + c, ty = iy + r;
              if (tx >= 0 && tx < cols && ty >= 0 && ty < rws) {
                clearCellRaw(l, tx, ty);
                l.chars[ty * cols + tx] = '';
                l.flags[ty * cols + tx] = 8;
                l.alpha[ty * cols + tx] = 0;
              }
            }
            continue;
          }
          if (skipSpaces && (cell.ch === '' || (cell.ch === ' ' && cellAlpha === 255))) continue;
          if (!packed && cell.ch && graphemeWidth(cell.ch) === 2 && c + 1 < region.width && region.cells[ri + 1]?.ch === '' && !(rFlags && (rFlags[ri + 1] & 4))) {
            // Skip trailing empty cell of a manually constructed wide region
          }
          writeCellRaw(
            l,
            ix + c,
            iy + r,
            cell.ch,
            fgO !== undefined ? fgO : cell.fg,
            bgO !== undefined ? bgO : cell.bg,
            cellAlpha,
            packed,
          );
        }
      }
      return api;
    },

    flipHorizontal(rect) {
      const l = writableLayer();
      if (!l) return api;
      const x0 = rect ? Math.max(0, Math.round(rect.x)) : 0;
      const y0 = rect ? Math.max(0, Math.round(rect.y)) : 0;
      const x1 = rect ? Math.min(cols, Math.round(rect.x + rect.width)) : cols;
      const y1 = rect ? Math.min(rws, Math.round(rect.y + rect.height)) : rws;
      const w = x1 - x0;
      if (w <= 1 || y1 <= y0) return api;
      for (let y = y0; y < y1; y++) {
        const row = y * cols;
        // Release any wide glyphs straddling the left or right boundary of a sub-rect flip.
        if (x0 > 0 && (l.flags[row + x0] & 4)) clearCellRaw(l, x0, y);
        if (x1 < cols && (l.flags[row + x1] & 4)) clearCellRaw(l, x1 - 1, y);
        // Snapshot the slice and group 2-column wide pairs as atomic visual units before reversing.
        const units: {
          width: 1 | 2;
          ch: string;
          flags: number;
          fg: [number, number, number];
          bg: [number, number, number];
          alpha: number;
          contFlags: number;
          contFg: [number, number, number];
          contBg: [number, number, number];
          contAlpha: number;
        }[] = [];
        let x = x0;
        while (x < x1) {
          const i = row + x, c3 = i * 3;
          const isPair = x + 1 < x1 && l.chars[i] !== '' && !(l.flags[i] & 16) && graphemeWidth(l.chars[i]) === 2 && (l.flags[i + 1] & 4) !== 0;
          if (isPair) {
            const ni = i + 1, n3 = ni * 3;
            units.push({
              width: 2,
              ch: l.chars[i],
              flags: l.flags[i],
              fg: [l.fg[c3], l.fg[c3 + 1], l.fg[c3 + 2]],
              bg: [l.bg[c3], l.bg[c3 + 1], l.bg[c3 + 2]],
              alpha: l.alpha[i],
              contFlags: l.flags[ni],
              contFg: [l.fg[n3], l.fg[n3 + 1], l.fg[n3 + 2]],
              contBg: [l.bg[n3], l.bg[n3 + 1], l.bg[n3 + 2]],
              contAlpha: l.alpha[ni],
            });
            x += 2;
          } else {
            units.push({
              width: 1,
              ch: l.chars[i],
              flags: l.flags[i] & ~4,
              fg: [l.fg[c3], l.fg[c3 + 1], l.fg[c3 + 2]],
              bg: [l.bg[c3], l.bg[c3 + 1], l.bg[c3 + 2]],
              alpha: l.alpha[i],
              contFlags: 0,
              contFg: [0, 0, 0],
              contBg: [0, 0, 0],
              contAlpha: 255,
            });
            x += 1;
          }
        }
        units.reverse();
        let dx = x0;
        for (const u of units) {
          const i = row + dx, c3 = i * 3;
          l.chars[i] = u.ch;
          l.flags[i] = u.flags;
          l.alpha[i] = u.alpha;
          l.fg[c3] = u.fg[0]; l.fg[c3 + 1] = u.fg[1]; l.fg[c3 + 2] = u.fg[2];
          l.bg[c3] = u.bg[0]; l.bg[c3 + 1] = u.bg[1]; l.bg[c3 + 2] = u.bg[2];
          if (u.width === 2) {
            const ni = i + 1, n3 = ni * 3;
            l.chars[ni] = '';
            l.flags[ni] = u.contFlags;
            l.alpha[ni] = u.contAlpha;
            l.fg[n3] = u.contFg[0]; l.fg[n3 + 1] = u.contFg[1]; l.fg[n3 + 2] = u.contFg[2];
            l.bg[n3] = u.contBg[0]; l.bg[n3 + 1] = u.contBg[1]; l.bg[n3 + 2] = u.contBg[2];
          }
          dx += u.width;
        }
      }
      return api;
    },

    flipVertical(rect) {
      const l = writableLayer();
      if (!l) return api;
      const x0 = rect ? Math.max(0, Math.round(rect.x)) : 0;
      const y0 = rect ? Math.max(0, Math.round(rect.y)) : 0;
      const x1 = rect ? Math.min(cols, Math.round(rect.x + rect.width)) : cols;
      const y1 = rect ? Math.min(rws, Math.round(rect.y + rect.height)) : rws;
      if (x1 <= x0 || y1 - y0 <= 1) return api;
      for (let y = y0; y < y1; y++) {
        const row = y * cols;
        if (x0 > 0 && (l.flags[row + x0] & 4)) clearCellRaw(l, x0, y);
        if (x1 < cols && (l.flags[row + x1] & 4)) clearCellRaw(l, x1 - 1, y);
      }
      for (let y = 0; y < ((y1 - y0) >> 1); y++) {
        const rowA = (y0 + y) * cols, rowB = (y1 - 1 - y) * cols;
        for (let x = x0; x < x1; x++) {
          const ia = rowA + x, ib = rowB + x, a3 = ia * 3, b3 = ib * 3;
          const ch = l.chars[ia]; l.chars[ia] = l.chars[ib]; l.chars[ib] = ch;
          const fl = l.flags[ia]; l.flags[ia] = l.flags[ib]; l.flags[ib] = fl;
          const al = l.alpha[ia]; l.alpha[ia] = l.alpha[ib]; l.alpha[ib] = al;
          for (let k = 0; k < 3; k++) {
            const f = l.fg[a3 + k]; l.fg[a3 + k] = l.fg[b3 + k]; l.fg[b3 + k] = f;
            const b = l.bg[a3 + k]; l.bg[a3 + k] = l.bg[b3 + k]; l.bg[b3 + k] = b;
          }
        }
      }
      return api;
    },

    rotate90() {
      const newCols = rws, newRows = cols;
      layers = layers.map(old => {
        const next = makeLayer(old.id, old.name, newCols * newRows, toInfo(old));
        for (let y = 0; y < rws; y++) {
          for (let x = 0; x < cols; x++) {
            const si = y * cols + x;
            const nx = rws - 1 - y, ny = x;
            const di = ny * newCols + nx;
            next.chars[di] = old.chars[si];
            next.flags[di] = old.flags[si];
            next.alpha[di] = old.alpha[si];
            next.fg[di * 3] = old.fg[si * 3]; next.fg[di * 3 + 1] = old.fg[si * 3 + 1]; next.fg[di * 3 + 2] = old.fg[si * 3 + 2];
            next.bg[di * 3] = old.bg[si * 3]; next.bg[di * 3 + 1] = old.bg[si * 3 + 1]; next.bg[di * 3 + 2] = old.bg[si * 3 + 2];
          }
        }
        sanitizeLayerWideFlags(next, newCols, newRows, 'rotate');
        return next;
      });
      cols = newCols;
      rws = newRows;
      return api;
    },

    shift(dx, dy, wrap = false) {
      const l = writableLayer();
      if (!l) return api;
      const sx = Math.round(dx), sy = Math.round(dy);
      if (sx === 0 && sy === 0) return api;
      const copy = cloneLayer(l);
      l.chars.fill('');
      l.flags.fill(0);
      l.alpha.fill(255);
      for (let y = 0; y < rws; y++) {
        for (let x = 0; x < cols; x++) {
          const tx = wrap ? ((x + sx) % cols + cols) % cols : x + sx;
          const ty = wrap ? ((y + sy) % rws + rws) % rws : y + sy;
          if (tx < 0 || tx >= cols || ty < 0 || ty >= rws) continue;
          const si = y * cols + x, di = ty * cols + tx;
          l.chars[di] = copy.chars[si];
          l.flags[di] = copy.flags[si];
          l.alpha[di] = copy.alpha[si];
          l.fg[di * 3] = copy.fg[si * 3]; l.fg[di * 3 + 1] = copy.fg[si * 3 + 1]; l.fg[di * 3 + 2] = copy.fg[si * 3 + 2];
          l.bg[di * 3] = copy.bg[si * 3]; l.bg[di * 3 + 1] = copy.bg[si * 3 + 1]; l.bg[di * 3 + 2] = copy.bg[si * 3 + 2];
        }
      }
      sanitizeLayerWideFlags(l, cols, rws, 'cut');
      return api;
    },

    resize(nextCols, nextRows) {
      const nc = Math.max(1, Math.round(nextCols)), nr = Math.max(1, Math.round(nextRows));
      if (nc === cols && nr === rws) return api;
      const minC = Math.min(cols, nc), minR = Math.min(rws, nr);
      layers = layers.map(old => {
        const next = makeLayer(old.id, old.name, nc * nr, toInfo(old));
        for (let y = 0; y < minR; y++) {
          for (let x = 0; x < minC; x++) {
            const si = y * cols + x, di = y * nc + x;
            next.chars[di] = old.chars[si];
            next.flags[di] = old.flags[si];
            next.alpha[di] = old.alpha[si];
            next.fg[di * 3] = old.fg[si * 3]; next.fg[di * 3 + 1] = old.fg[si * 3 + 1]; next.fg[di * 3 + 2] = old.fg[si * 3 + 2];
            next.bg[di * 3] = old.bg[si * 3]; next.bg[di * 3 + 1] = old.bg[si * 3 + 1]; next.bg[di * 3 + 2] = old.bg[si * 3 + 2];
          }
        }
        sanitizeLayerWideFlags(next, nc, nr, 'cut');
        return next;
      });
      cols = nc;
      rws = nr;
      return api;
    },

    crop(x, y, width, height) {
      const ix = Math.max(0, Math.round(x)), iy = Math.max(0, Math.round(y));
      const nc = Math.max(1, Math.min(cols - ix, Math.round(width)));
      const nr = Math.max(1, Math.min(rws - iy, Math.round(height)));
      layers = layers.map(old => {
        const next = makeLayer(old.id, old.name, nc * nr, toInfo(old));
        for (let r = 0; r < nr; r++) {
          for (let c = 0; c < nc; c++) {
            const si = (iy + r) * cols + (ix + c), di = r * nc + c;
            next.chars[di] = old.chars[si];
            next.flags[di] = old.flags[si];
            next.alpha[di] = old.alpha[si];
            next.fg[di * 3] = old.fg[si * 3]; next.fg[di * 3 + 1] = old.fg[si * 3 + 1]; next.fg[di * 3 + 2] = old.fg[si * 3 + 2];
            next.bg[di * 3] = old.bg[si * 3]; next.bg[di * 3 + 1] = old.bg[si * 3 + 1]; next.bg[di * 3 + 2] = old.bg[si * 3 + 2];
          }
        }
        sanitizeLayerWideFlags(next, nc, nr, 'cut');
        return next;
      });
      cols = nc;
      rws = nr;
      return api;
    },

    clone() {
      return deserializeAsciiCanvas(api.serialize());
    },

    checkpoint() {
      if (maxHistory === 0) return api;
      undoStack.push(takeSnapshot());
      if (undoStack.length > maxHistory) undoStack.shift();
      redoStack = [];
      return api;
    },
    undo() {
      const snap = undoStack.pop();
      if (!snap) return false;
      redoStack.push(takeSnapshot());
      restoreSnapshot(snap);
      return true;
    },
    redo() {
      const snap = redoStack.pop();
      if (!snap) return false;
      undoStack.push(takeSnapshot());
      restoreSnapshot(snap);
      return true;
    },
    clearHistory() { undoStack = []; redoStack = []; return api; },

    toGrid() {
      const comp = compositeGrid();
      const lines: string[] = new Array(rws);
      for (let r = 0; r < rws; r++) {
        let line = '';
        const off = r * cols;
        for (let c = 0; c < cols; c++) {
          if (comp.wideCont[off + c]) continue;
          line += comp.chars[off + c];
        }
        lines[r] = line;
      }
      return {
        columns: cols,
        rows: rws,
        lines,
        colors: comp.fg,
        backgrounds: comp.bg,
        alpha: comp.alpha,
        background,
        cellAspect,
      };
    },
    toText() { return gridToText(api.toGrid()); },
    toAnsi(opts) { return gridToAnsi(api.toGrid(), opts); },
    toSvg(opts) { return gridToSvg(api.toGrid(), opts); },
    toHtml(opts) { return gridToHtml(api.toGrid(), opts); },

    serialize() {
      return {
        version: 1,
        columns: cols,
        rows: rws,
        background,
        cellAspect,
        emptyChar,
        activeLayerId: activeId,
        layers: layers.map(l => {
          const cells: SerializedCanvasLayer['cells'] = [];
          for (let i = 0; i < cols * rws; i++) {
            const ch = l.chars[i], fl = l.flags[i];
            if (ch === '' && fl === 0) continue;
            // Skip wide-char trailing continuation cells so deserialize / clone never overwrites the preceding wide glyph.
            if (ch === '' && (fl & 4) !== 0) continue;
            const entry: SerializedCanvasLayer['cells'][number] = { i, ch };
            if (fl & 1) entry.fg = [l.fg[i * 3], l.fg[i * 3 + 1], l.fg[i * 3 + 2]];
            if (fl & 2) entry.bg = [l.bg[i * 3], l.bg[i * 3 + 1], l.bg[i * 3 + 2]];
            if ((fl & 8) && l.alpha[i] < 255) entry.a = l.alpha[i];
            if (fl & 16) entry.p = 1;
            cells.push(entry);
          }
          return { ...toInfo(l), cells };
        }),
      };
    },
  };

  internalSetCell.set(api, (x, y, ch, style, layerId, packed) => {
    const l = writableLayer(layerId);
    if (!l) return;
    const fg = style && 'fg' in style ? parseColor(style.fg) : undefined;
    const bg = style && 'bg' in style ? parseColor(style.bg) : undefined;
    const cellAlpha = style && typeof style.alpha === 'number' && Number.isFinite(style.alpha)
      ? Math.round(Math.max(0, Math.min(1, style.alpha)) * 255)
      : 255;
    writeCellRaw(l, Math.round(x), Math.round(y), ch, fg, bg, cellAlpha, packed);
  });

  return api;
}

/** Creates an editable `AsciiCanvas` initialized from an existing `AsciiGrid` (e.g. from `toAsciiGrid()` or `toBlockGrid()`). */
export function canvasFromGrid(grid: AsciiGrid, options: AsciiCanvasOptions = {}): AsciiCanvas {
  const canvas = createAsciiCanvas(grid.columns, grid.rows, {
    background: options.background ?? grid.background,
    cellAspect: options.cellAspect ?? grid.cellAspect,
    ...options,
  });
  canvas.blit(grid, 0, 0, { transparentSpaces: false });
  return canvas;
}

/** Creates an editable `AsciiCanvas` from multiline ASCII text. */
export function canvasFromText(text: string, options: AsciiCanvasOptions = {}): AsciiCanvas {
  const lines = text.split('\n');
  const rows = Math.max(1, lines.length);
  const cols = Math.max(1, ...lines.map(ln => textWidth(ln)));
  const canvas = createAsciiCanvas(cols, rows, options);
  canvas.blit(text, 0, 0, { transparentSpaces: false });
  return canvas;
}

/** Restores an `AsciiCanvas` from JSON produced by `canvas.serialize()`. */
export function deserializeAsciiCanvas(input: SerializedAsciiCanvas | string): AsciiCanvas {
  const data: SerializedAsciiCanvas = typeof input === 'string' ? JSON.parse(input) : input;
  const canvas = createAsciiCanvas(data.columns, data.rows, {
    background: data.background,
    cellAspect: data.cellAspect,
    emptyChar: data.emptyChar,
  });
  const firstDefaultId = canvas.activeLayerId;
  // Swap out the initial default layer ("layer-1") before restoring so serialized "layer-1" keeps its exact id.
  const placeholder = canvas.addLayer({ id: '__deserialize_placeholder__' });
  canvas.removeLayer(firstDefaultId);
  let added = 0;
  for (const spec of data.layers ?? []) {
    const info = canvas.addLayer({
      id: spec.id,
      name: spec.name,
      visible: spec.visible,
      locked: false,
      opacity: spec.opacity,
      blendMode: spec.blendMode,
      offsetX: spec.offsetX,
      offsetY: spec.offsetY,
    });
    const writeCell = internalSetCell.get(canvas);
    for (const cell of spec.cells ?? []) {
      const x = cell.i % data.columns;
      const y = (cell.i / data.columns) | 0;
      const style: CanvasCellStyle = {
        fg: cell.fg ?? null,
        bg: cell.bg ?? null,
        ...(cell.a !== undefined ? { alpha: cell.a / 255 } : {}),
      };
      if (writeCell && cell.p === 1) writeCell(x, y, cell.ch, style, info.id, true);
      else canvas.setCell(x, y, cell.ch, style, info.id);
    }
    if (spec.locked) canvas.updateLayer(info.id, { locked: true });
    added++;
  }
  if (added > 0) canvas.removeLayer(placeholder.id);
  if (data.activeLayerId) canvas.setActiveLayer(data.activeLayerId);
  return canvas;
}

const PLAIN_ASCII_LINE = /^[\x20-\x7e]*$/;

/** Expands a grid line into `cols` column-aligned cell strings (double-width CJK/emoji place `''` in their trailing column). */
function lineToColumns(line: string, cols: number): string[] {
  const out = new Array<string>(cols).fill(' ');
  if (PLAIN_ASCII_LINE.test(line)) {
    const len = Math.min(cols, line.length);
    for (let i = 0; i < len; i++) out[i] = line[i];
    return out;
  }
  const glyphs = graphemes(line);
  const wideStep = glyphs.length < cols;
  let col = 0;
  for (let i = 0; i < glyphs.length && col < cols; i++) {
    const g = glyphs[i];
    const step = wideStep ? Math.max(1, graphemeWidth(g)) : 1;
    out[col] = g;
    if (step === 2 && col + 1 < cols) out[col + 1] = '';
    col += step;
  }
  return out;
}

/**
 * Computes the minimal list of changed cells between two `AsciiGrid` frames —
 * properly aligns double-width CJK/emoji graphemes and tracks `alpha` coverage changes.
 */
export function diffAsciiGrids(prev: AsciiGrid | null, next: AsciiGrid): AsciiGridDiff {
  const cols = next.columns, rows = next.rows;
  const patches: AsciiCellPatch[] = [];
  const sameSize = !!prev && prev.columns === cols && prev.rows === rows;
  const pCols = sameSize ? prev!.colors : null;
  const nCols = next.colors;
  const pBg = sameSize ? prev!.backgrounds ?? null : null;
  const nBg = next.backgrounds ?? null;
  const pAlpha = sameSize ? prev!.alpha ?? null : null;
  const nAlpha = next.alpha ?? null;
  const emitAlpha = !!(pAlpha || nAlpha);

  for (let y = 0; y < rows; y++) {
    const pCells = sameSize ? lineToColumns(prev!.lines[y] ?? '', cols) : null;
    const nCells = lineToColumns(next.lines[y] ?? '', cols);
    for (let x = 0; x < cols; x++) {
      const ch = nCells[x];
      const cellIdx = y * cols + x;
      const idx3 = cellIdx * 3;
      const pa = pAlpha ? pAlpha[cellIdx] : 255;
      const na = nAlpha ? nAlpha[cellIdx] : 255;
      const pHasFg = !!pCols && pa > 0;
      const nHasFg = !!nCols && na > 0;
      const pHasBg = !!pBg && pa === 255;
      const nHasBg = !!nBg && na === 255;
      const chChanged = !pCells || pCells[x] !== ch;
      const fgChanged = (pHasFg !== nHasFg) || (pHasFg && nHasFg && (pCols![idx3] !== nCols![idx3] || pCols![idx3 + 1] !== nCols![idx3 + 1] || pCols![idx3 + 2] !== nCols![idx3 + 2]));
      const bgChanged = (pHasBg !== nHasBg) || (pHasBg && nHasBg && (pBg![idx3] !== nBg![idx3] || pBg![idx3 + 1] !== nBg![idx3 + 1] || pBg![idx3 + 2] !== nBg![idx3 + 2]));
      const alphaChanged = sameSize && pa !== na;
      if (chChanged || fgChanged || bgChanged || alphaChanged) {
        patches.push({
          x,
          y,
          ch,
          fg: nCols && na > 0 ? [nCols[idx3], nCols[idx3 + 1], nCols[idx3 + 2]] : null,
          bg: nHasBg ? [nBg![idx3], nBg![idx3 + 1], nBg![idx3 + 2]] : null,
          ...(emitAlpha ? { alpha: na } : {}),
        });
      }
    }
  }
  return { columns: cols, rows, patches, count: patches.length };
}

export interface AsciiTimeline {
  readonly columns: number;
  readonly rows: number;
  readonly fps: number;
  readonly length: number;
  readonly index: number;
  readonly current: AsciiTimelineFrame;
  readonly frames: readonly AsciiTimelineFrame[];
  seek(index: number): AsciiTimelineFrame;
  addFrame(canvas?: AsciiCanvas, durationMs?: number): AsciiTimelineFrame;
  duplicateFrame(index?: number): AsciiTimelineFrame;
  removeFrame(index: number): boolean;
  moveFrame(from: number, to: number): boolean;
  setDuration(index: number, durationMs: number): void;
  /** Returns the previous N frames' grids for editor onion-skinning overlays. */
  onionSkin(steps?: number): AsciiGrid[];
  toGrids(): AsciiGrid[];
  toAnimatedSvg(options?: AnimatedSvgOptions): string;
  serialize(): SerializedAsciiTimeline;
}

function buildAsciiTimeline(
  columns: number,
  rows: number,
  fps: number,
  canvasOpts: AsciiCanvasOptions,
  initialFrames?: AsciiTimelineFrame[],
): AsciiTimeline {
  const cols = Math.max(1, Math.round(columns));
  const rws = Math.max(1, Math.round(rows));
  const safeFps = Math.max(1, Math.min(120, Math.round(fps)));
  const defaultDuration = Math.round(1000 / safeFps);
  let seq = 1;
  if (initialFrames?.length) {
    for (const f of initialFrames) {
      const m = /^frame-(\d+)$/.exec(f.id);
      if (m) seq = Math.max(seq, Number(m[1]) + 1);
    }
  }
  const makeFrame = (canvas?: AsciiCanvas, durationMs = defaultDuration): AsciiTimelineFrame => ({
    id: `frame-${seq++}`,
    canvas: canvas ?? createAsciiCanvas(cols, rws, canvasOpts),
    durationMs: Math.max(16, Math.round(durationMs)),
  });

  const frames: AsciiTimelineFrame[] = initialFrames?.length ? [...initialFrames] : [makeFrame()];
  let cursor = 0;

  return {
    get columns() { return cols; },
    get rows() { return rws; },
    get fps() { return safeFps; },
    get length() { return frames.length; },
    get index() { return cursor; },
    get current() { return frames[cursor]; },
    get frames() { return frames; },

    seek(idx) {
      cursor = Math.max(0, Math.min(frames.length - 1, Math.round(idx)));
      return frames[cursor];
    },
    addFrame(canvas, durationMs) {
      const f = makeFrame(canvas, durationMs);
      frames.splice(cursor + 1, 0, f);
      cursor++;
      return f;
    },
    duplicateFrame(idx) {
      const at = idx === undefined ? cursor : Math.max(0, Math.min(frames.length - 1, Math.round(idx)));
      const src = frames[at];
      const f = makeFrame(src.canvas.clone(), src.durationMs);
      frames.splice(at + 1, 0, f);
      cursor = at + 1;
      return f;
    },
    removeFrame(idx) {
      if (frames.length <= 1) return false;
      const at = Math.max(0, Math.min(frames.length - 1, Math.round(idx)));
      frames.splice(at, 1);
      cursor = Math.min(cursor, frames.length - 1);
      return true;
    },
    moveFrame(from, to) {
      const f = Math.round(from), t = Math.round(to);
      if (f < 0 || f >= frames.length || t < 0 || t >= frames.length) return false;
      const [item] = frames.splice(f, 1);
      frames.splice(t, 0, item);
      cursor = t;
      return true;
    },
    setDuration(idx, durationMs) {
      const f = frames[Math.round(idx)];
      if (f) f.durationMs = Math.max(16, Math.round(durationMs));
    },
    onionSkin(steps = 1) {
      const out: AsciiGrid[] = [];
      for (let i = Math.max(0, cursor - Math.max(1, Math.round(steps))); i < cursor; i++) {
        out.push(frames[i].canvas.toGrid());
      }
      return out;
    },
    toGrids() { return frames.map(f => f.canvas.toGrid()); },
    toAnimatedSvg(svgOpts = {}) {
      return gridsToAnimatedSvg(
        frames.map(f => f.canvas.toGrid()),
        { delays: frames.map(f => f.durationMs), ...svgOpts },
      );
    },
    serialize() {
      return {
        version: 1,
        columns: cols,
        rows: rws,
        fps: safeFps,
        frames: frames.map(f => ({ id: f.id, durationMs: f.durationMs, canvas: f.canvas.serialize() })),
      };
    },
  };
}

/**
 * Multi-frame ASCII animation timeline for flipbooks, sprites, banners, and ASCII video editors.
 * Exports directly to animated SVG (`toAnimatedSvg()`), `AsciiGrid[]`, or JSON.
 */
export function createAsciiTimeline(
  columns: number,
  rows: number,
  options: AsciiCanvasOptions & { fps?: number } = {},
): AsciiTimeline {
  const { fps = 12, ...canvasOpts } = options;
  return buildAsciiTimeline(columns, rows, fps, canvasOpts);
}

/**
 * Restores an `AsciiTimeline` from a serialized JSON string or `SerializedAsciiTimeline` object
 * produced by `timeline.serialize()`. Preserves frame IDs, per-frame durations, and all layer data.
 */
export function deserializeAsciiTimeline(raw: string | SerializedAsciiTimeline): AsciiTimeline {
  const data: SerializedAsciiTimeline = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!data || typeof data !== 'object') {
    throw new TypeError('deserializeAsciiTimeline() expects a SerializedAsciiTimeline object or JSON string.');
  }
  const cols = Math.max(1, Math.round(Number(data.columns) || 1));
  const rws = Math.max(1, Math.round(Number(data.rows) || 1));
  const fps = Math.max(1, Math.min(120, Math.round(Number(data.fps) || 12)));
  const defaultDuration = Math.round(1000 / fps);
  const firstCanvas = data.frames?.[0]?.canvas;
  const canvasOpts: AsciiCanvasOptions = firstCanvas
    ? {
        background: firstCanvas.background,
        cellAspect: firstCanvas.cellAspect,
        emptyChar: firstCanvas.emptyChar,
      }
    : {};
  const restoredFrames: AsciiTimelineFrame[] = Array.isArray(data.frames)
    ? data.frames.map((entry, idx) => ({
        id: typeof entry.id === 'string' && entry.id ? entry.id : `frame-${idx + 1}`,
        canvas: entry.canvas ? deserializeAsciiCanvas(entry.canvas) : createAsciiCanvas(cols, rws, canvasOpts),
        durationMs: Math.max(16, Math.round(Number(entry.durationMs) || defaultDuration)),
      }))
    : [];
  return buildAsciiTimeline(cols, rws, fps, canvasOpts, restoredFrames);
}
