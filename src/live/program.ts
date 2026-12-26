/**
 * `asciify-engine/live`: per-cell live-coding engine for generative character art.
 *
 * Write one `main(coord, ctx)` function returning a character (or `{ char, color, background }`),
 * evaluate headlessly in Node/workers or mount live onto a canvas with pointer tracking,
 * hot-swap updates, and plain-text / ANSI / AsciiGrid export.
 */
import type { AsciiGrid } from '../headless/grid';
import { graphemes, graphemeWidth } from '../diagram/width';

export interface CellCoord {
  /** Column index (0 .. cols - 1). */
  x: number;
  /** Row index (0 .. rows - 1). */
  y: number;
  /** Flat index (y * cols + x). */
  index: number;
  /** Normalized horizontal coordinate (0 .. 1). */
  u: number;
  /** Normalized vertical coordinate (0 .. 1). */
  v: number;
}

export interface CellPointer {
  /** Column coordinate of pointer (-1 when outside). */
  x: number;
  /** Row coordinate of pointer (-1 when outside). */
  y: number;
  /** Whether a primary button / touch is currently pressed. */
  pressed: boolean;
}

export interface CellContext {
  cols: number;
  rows: number;
  /** Elapsed time in seconds. */
  time: number;
  /** Integer frame index. */
  frame: number;
  /** Target frames per second. */
  fps: number;
  pointer: CellPointer;
}

export interface StyledCell {
  char: string;
  color?: string;
  background?: string;
}

export type CellOutput = string | StyledCell | null | undefined;
export type CellMain = (coord: CellCoord, ctx: CellContext) => CellOutput;

export interface LiveFrame {
  cols: number;
  rows: number;
  lines: string[];
  chars: string[];
  colors: (string | null)[];
  backgrounds: (string | null)[];
  /** Cell height-to-width aspect ratio (default `1 / 0.62` ≈ `1.6129` matching `mountCellProgram`). */
  cellAspect?: number;
  /** Optional per-cell coverage alpha (`0..255`, row-major) preserved from an `AsciiGrid`. */
  alpha?: Uint8Array | null;
}

export interface MountCellProgramOptions {
  /** Cell size in CSS pixels (height). Width defaults to cellSize * 0.62. Default: 14. */
  cellSize?: number;
  /** Explicit column count (overrides auto-fit to canvas width). Alias: `columns`. */
  cols?: number;
  /** Alias for `cols`. */
  columns?: number;
  /** Explicit row count (overrides auto-fit to canvas height). */
  rows?: number;
  /** Target frames per second. Default: 30. */
  fps?: number;
  /** Default text color when a cell does not return one. Defaults to theme-aware ink (`#e8e6df` dark / `#1d1d1b` light). */
  color?: string;
  /** Default canvas background color. Defaults to theme-aware ground (`#0c0d10` dark / `#f6f5f1` light). */
  background?: string;
  /** Font family. Alias: `font`. */
  fontFamily?: string;
  /** Alias for `fontFamily`. */
  font?: string;
  /** Explicit starting deterministic timestamp in seconds (pauses rAF auto-advance at that frame). */
  time?: number;
  /** Pause automatically under prefers-reduced-motion. Default: true. */
  respectReducedMotion?: boolean;
  /** Called if the user's program throws during evaluation. */
  onError?: (error: unknown) => void;
}

export interface LiveProgramHandle {
  play(): void;
  pause(): void;
  step(dtSeconds?: number): LiveFrame;
  /** Jumps deterministically to `seconds`, pauses auto-advance rAF, and synchronously paints that frame. */
  seek(seconds: number): LiveFrame;
  /** Synchronously paints the exact frame at `seconds` (or the current simulation time when omitted). */
  renderFrame(seconds?: number): LiveFrame;
  /** Hot-swap the per-cell function without resetting time or canvas state. */
  setProgram(main: CellMain): void;
  /** Update rendering options live. */
  update(options: Partial<MountCellProgramOptions>): void;
  /** Evaluate and return the current frame snapshot. */
  snapshot(): LiveFrame;
  readonly paused: boolean;
  destroy(): void;
}

const DEFAULT_CELL_WIDTH_RATIO = 0.62;
const DEFAULT_CELL_ASPECT = 1 / DEFAULT_CELL_WIDTH_RATIO;

function firstGrapheme(s: string): string {
  if (!s.length) return ' ';
  const c0 = s.charCodeAt(0);
  if (c0 >= 0x20 && c0 <= 0x7e && (s.length === 1 || (s.charCodeAt(1) >= 0x20 && s.charCodeAt(1) <= 0x7e))) {
    return s[0];
  }
  return graphemes(s)[0] ?? ' ';
}

/**
 * Evaluate a per-cell `main(coord, ctx)` program once into a `LiveFrame`.
 * Pure and deterministic: works in browsers, workers, and Node.
 */
export function evaluateCellFrame(
  main: CellMain,
  cols: number,
  rows: number,
  state: Partial<Pick<CellContext, 'time' | 'frame' | 'fps' | 'pointer'>> & { cellAspect?: number } = {},
): LiveFrame {
  const c = Math.max(1, Math.floor(cols));
  const r = Math.max(1, Math.floor(rows));
  const ctx: CellContext = {
    cols: c,
    rows: r,
    time: state.time ?? 0,
    frame: state.frame ?? 0,
    fps: state.fps ?? 30,
    pointer: state.pointer ?? { x: -1, y: -1, pressed: false },
  };
  const total = c * r;
  const chars = new Array<string>(total);
  const colors = new Array<string | null>(total);
  const backgrounds = new Array<string | null>(total);
  const lines = new Array<string>(r);
  const coord: CellCoord = { x: 0, y: 0, index: 0, u: 0, v: 0 };

  for (let y = 0; y < r; y++) {
    let line = '';
    const v = r > 1 ? y / (r - 1) : 0.5;
    for (let x = 0; x < c; x++) {
      const index = y * c + x;
      coord.x = x;
      coord.y = y;
      coord.index = index;
      coord.u = c > 1 ? x / (c - 1) : 0.5;
      coord.v = v;
      const out = main(coord, ctx);
      let ch = ' ';
      let fg: string | null = null;
      let bg: string | null = null;
      if (typeof out === 'string') {
        ch = firstGrapheme(out);
      } else if (out && typeof out === 'object') {
        ch = out.char ? firstGrapheme(out.char) : ' ';
        fg = out.color ?? null;
        bg = out.background ?? null;
      }
      chars[index] = ch;
      colors[index] = fg;
      backgrounds[index] = bg;
      line += ch;
    }
    lines[y] = line;
  }
  return {
    cols: c,
    rows: r,
    lines,
    chars,
    colors,
    backgrounds,
    cellAspect: typeof state.cellAspect === 'number' && state.cellAspect > 0 ? state.cellAspect : DEFAULT_CELL_ASPECT,
  };
}

/** Format a `LiveFrame` as plain multi-line text. */
export function liveFrameToText(frame: LiveFrame): string {
  return frame.lines.map(l => l.replace(/\s+$/, '')).join('\n');
}

function parseColorRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const raw = hex[1].length === 3 ? hex[1].split('').map(ch => ch + ch).join('') : hex[1];
    const num = parseInt(raw, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
  const hsl = /^hsla?\(\s*(-?[\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(color.trim());
  if (hsl) {
    const h = (((+hsl[1] % 360) + 360) % 360) / 360;
    const s = Math.max(0, Math.min(1, +hsl[2] / 100));
    const l = Math.max(0, Math.min(1, +hsl[3] / 100));
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t: number) => {
      const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
  }
  return fallback;
}

/** Format a `LiveFrame` with 24-bit ANSI truecolor escape codes for terminal playback. */
export function liveFrameToAnsi(frame: LiveFrame, defaultColor = '#e8e6df'): string {
  const def = parseColorRgb(defaultColor, [232, 230, 223]);
  const rows: string[] = [];
  for (let y = 0; y < frame.rows; y++) {
    let row = '';
    let lastFg = '';
    let lastBg = '';
    for (let x = 0; x < frame.cols; x++) {
      const idx = y * frame.cols + x;
      const ch = frame.chars[idx];
      // Skip empty wide-char continuation cells so they never emit spurious ANSI resets.
      if (ch === '') continue;
      const fg = frame.colors[idx] ?? '';
      const bg = frame.backgrounds[idx] ?? '';
      if (fg !== lastFg || bg !== lastBg) {
        if (!fg && !bg) {
          row += '\x1b[0m';
        } else {
          const codes: string[] = [];
          if (fg) {
            const [r, g, b] = parseColorRgb(fg, def);
            codes.push(`38;2;${r};${g};${b}`);
          } else {
            codes.push('39');
          }
          if (bg) {
            const [r, g, b] = parseColorRgb(bg, [0, 0, 0]);
            codes.push(`48;2;${r};${g};${b}`);
          } else {
            codes.push('49');
          }
          row += `\x1b[${codes.join(';')}m`;
        }
        lastFg = fg;
        lastBg = bg;
      }
      row += ch;
    }
    if (lastFg || lastBg) row += '\x1b[0m';
    rows.push(row);
  }
  return rows.join('\n');
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Convert a `LiveFrame` to an engine `AsciiGrid` for PNG/GIF/SVG/HTML export. */
export function liveFrameToAsciiGrid(
  frame: LiveFrame,
  defaultColor = '#e8e6df',
  defaultBackground = '#0c0d10',
): AsciiGrid {
  const defFg = parseColorRgb(defaultColor, [232, 230, 223]);
  const defBg = parseColorRgb(defaultBackground, [12, 13, 16]);
  const total = frame.cols * frame.rows;
  const colors = new Uint8Array(total * 3);
  const anyBg = frame.backgrounds.some(b => b !== null);
  const backgrounds = anyBg ? new Uint8Array(total * 3) : null;
  const hasFrameAlpha = !!(frame.alpha && frame.alpha.length === total);
  let alpha: Uint8Array | null = hasFrameAlpha ? new Uint8Array(frame.alpha!) : (anyBg ? new Uint8Array(total).fill(255) : null);
  let emitAlpha = hasFrameAlpha;

  for (let i = 0; i < total; i++) {
    const fg = frame.colors[i] ? parseColorRgb(frame.colors[i]!, defFg) : defFg;
    colors[i * 3] = fg[0];
    colors[i * 3 + 1] = fg[1];
    colors[i * 3 + 2] = fg[2];
    if (backgrounds) {
      if (frame.backgrounds[i]) {
        const bg = parseColorRgb(frame.backgrounds[i]!, defBg);
        backgrounds[i * 3] = bg[0];
        backgrounds[i * 3 + 1] = bg[1];
        backgrounds[i * 3 + 2] = bg[2];
      } else {
        emitAlpha = true;
        if (alpha![i] === 255) alpha![i] = frame.chars[i] === ' ' && !frame.colors[i] ? 0 : 254;
      }
    }
  }
  const bgLum = (defBg[0] * 0.2126 + defBg[1] * 0.7152 + defBg[2] * 0.0722) / 255;
  return {
    columns: frame.cols,
    rows: frame.rows,
    lines: frame.lines,
    colors,
    backgrounds,
    ...(emitAlpha && alpha ? { alpha } : {}),
    background: bgLum > 0.5 ? 'light' : 'dark',
    cellAspect: typeof frame.cellAspect === 'number' && frame.cellAspect > 0 ? frame.cellAspect : DEFAULT_CELL_ASPECT,
  };
}

/** Convert an engine `AsciiGrid` into a `LiveFrame` for live-program inspection, ANSI output, or compositing. */
export function asciiGridToLiveFrame(grid: AsciiGrid): LiveFrame {
  const cols = grid.columns;
  const rows = grid.rows;
  const total = cols * rows;
  const chars = new Array<string>(total).fill(' ');
  const colors = new Array<string | null>(total).fill(null);
  const backgrounds = new Array<string | null>(total).fill(null);
  const lines = new Array<string>(rows);
  const srcAlpha = grid.alpha ?? null;

  for (let r = 0; r < rows; r++) {
    const line = grid.lines[r] ?? '';
    lines[r] = line;
    const glyphs = graphemes(line);
    const wideStep = glyphs.length < cols;
    let col = 0;
    for (let i = 0; i < glyphs.length && col < cols; i++) {
      const ch = glyphs[i];
      const step = wideStep ? Math.max(1, graphemeWidth(ch)) : 1;
      const idx = r * cols + col;
      const at = idx * 3;
      const cov = srcAlpha ? srcAlpha[idx] : 255;
      chars[idx] = ch;
      if (grid.colors && cov > 0) {
        colors[idx] = rgbToHex(grid.colors[at], grid.colors[at + 1], grid.colors[at + 2]);
      }
      if (grid.backgrounds && cov === 255) {
        backgrounds[idx] = rgbToHex(grid.backgrounds[at], grid.backgrounds[at + 1], grid.backgrounds[at + 2]);
      }
      if (step === 2 && col + 1 < cols) {
        chars[idx + 1] = '';
        colors[idx + 1] = colors[idx];
        backgrounds[idx + 1] = backgrounds[idx];
      }
      col += step;
    }
  }
  return {
    cols,
    rows,
    lines,
    chars,
    colors,
    backgrounds,
    ...(typeof grid.cellAspect === 'number' && grid.cellAspect > 0 ? { cellAspect: grid.cellAspect } : {}),
    ...(srcAlpha ? { alpha: new Uint8Array(srcAlpha) } : {}),
  };
}

const DARK_THEME_DEFAULTS = { color: '#e8e6df', background: '#0c0d10' } as const;
const LIGHT_THEME_DEFAULTS = { color: '#1d1d1b', background: '#f6f5f1' } as const;

function detectDarkTheme(canvas: HTMLCanvasElement): boolean {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const attr = root?.getAttribute?.('data-theme') ?? root?.getAttribute?.('data-mode') ?? '';
    if (/light/i.test(attr)) return false;
    if (/dark/i.test(attr)) return true;
    if (root?.classList?.contains?.('light')) return false;
    if (root?.classList?.contains?.('dark')) return true;
  }
  if (typeof getComputedStyle === 'function') {
    const target = canvas.parentElement ?? canvas;
    const style = getComputedStyle(target);
    const bg = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?/i.exec(style?.backgroundColor ?? '');
    if (bg) {
      const alpha = bg[4] === undefined ? 1 : bg[4].endsWith('%') ? parseFloat(bg[4]) / 100 : parseFloat(bg[4]);
      if (alpha >= 0.5) return 0.2126 * +bg[1] + 0.7152 * +bg[2] + 0.0722 * +bg[3] < 128;
    }
    const fg = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(style?.color ?? '');
    if (fg) return 0.2126 * +fg[1] + 0.7152 * +fg[2] + 0.0722 * +fg[3] > 140;
  }
  if (typeof matchMedia === 'function') {
    if (matchMedia('(prefers-color-scheme: light)').matches) return false;
    if (matchMedia('(prefers-color-scheme: dark)').matches) return true;
  }
  return true;
}

/**
 * Mount a per-cell live-coding program onto an HTMLCanvasElement.
 */
export function mountCellProgram(
  canvas: HTMLCanvasElement,
  initialMain: CellMain,
  initialOptions: MountCellProgramOptions = {},
): LiveProgramHandle {
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) throw new Error('Could not obtain 2D canvas context');

  let main = initialMain;
  let explicitColor = initialOptions.color !== undefined;
  let explicitBackground = initialOptions.background !== undefined;
  const resolveTheme = () => (detectDarkTheme(canvas) ? DARK_THEME_DEFAULTS : LIGHT_THEME_DEFAULTS);
  const initialTheme = resolveTheme();

  let opts: Required<Omit<MountCellProgramOptions, 'cols' | 'columns' | 'rows' | 'font' | 'time' | 'onError'>> & Pick<MountCellProgramOptions, 'cols' | 'rows' | 'onError'> = {
    cellSize: initialOptions.cellSize ?? 14,
    cols: initialOptions.cols ?? initialOptions.columns,
    rows: initialOptions.rows,
    fps: initialOptions.fps ?? 30,
    color: initialOptions.color ?? initialTheme.color,
    background: initialOptions.background ?? initialTheme.background,
    fontFamily: initialOptions.fontFamily ?? initialOptions.font ?? 'SFMono-Regular, Menlo, Consolas, monospace',
    respectReducedMotion: initialOptions.respectReducedMotion ?? true,
    onError: initialOptions.onError,
  };

  let destroyed = false;
  const hasInitialTime = typeof initialOptions.time === 'number' && Number.isFinite(initialOptions.time);
  let paused = hasInitialTime || Boolean(
    opts.respectReducedMotion &&
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  let inView = true;
  let time = hasInitialTime ? Math.max(0, initialOptions.time!) : 0;
  let frame = hasInitialTime ? Math.round(time * Math.max(1, opts.fps)) : 0;
  let raf = 0;
  let lastTick = 0;
  const pointer: CellPointer = { x: -1, y: -1, pressed: false };
  let lastFrame: LiveFrame = { cols: 1, rows: 1, lines: [' '], chars: [' '], colors: [null], backgrounds: [null] };

  const computeGrid = () => {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || canvas.clientWidth || canvas.width || 640));
    const cssH = Math.max(80, Math.round(rect.height || canvas.clientHeight || canvas.height || 360));
    const cellH = Math.max(8, opts.cellSize);
    const cellW = cellH * 0.62;
    const cols = opts.cols ?? Math.max(8, Math.floor(cssW / cellW));
    const rows = opts.rows ?? Math.max(4, Math.floor(cssH / cellH));
    return { cssW, cssH, cellW, cellH, cols, rows };
  };

  const paint = () => {
    if (destroyed) return lastFrame;
    const { cssW, cssH, cellW, cellH, cols, rows } = computeGrid();
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    let next: LiveFrame;
    try {
      next = evaluateCellFrame(main, cols, rows, { time, frame, fps: opts.fps, pointer, cellAspect: cellH / cellW });
    } catch (err) {
      opts.onError?.(err);
      return lastFrame;
    }
    lastFrame = next;

    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.fillStyle = opts.background;
    ctx2d.fillRect(0, 0, cssW, cssH);

    const gridW = cols * cellW;
    const gridH = rows * cellH;
    const ox = Math.floor((cssW - gridW) / 2);
    const oy = Math.floor((cssH - gridH) / 2);

    ctx2d.font = `${cellH * 0.88}px ${opts.fontFamily}`;
    ctx2d.textBaseline = 'middle';
    ctx2d.textAlign = 'center';

    for (let y = 0; y < rows; y++) {
      const py = oy + y * cellH;
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const px = ox + x * cellW;
        const bg = next.backgrounds[idx];
        if (bg) {
          ctx2d.fillStyle = bg;
          ctx2d.fillRect(px, py, Math.ceil(cellW), Math.ceil(cellH));
        }
        const ch = next.chars[idx];
        if (ch !== ' ') {
          ctx2d.fillStyle = next.colors[idx] ?? opts.color;
          ctx2d.fillText(ch, px + cellW / 2, py + cellH / 2);
        }
      }
    }
    return next;
  };

  const stopRaf = () => {
    if (raf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const canAnimate = () => !destroyed && !paused && inView && !(typeof document !== 'undefined' && document.hidden);
  const startRaf = () => {
    if (!raf && canAnimate() && typeof requestAnimationFrame === 'function') {
      lastTick = 0;
      raf = requestAnimationFrame(loop);
    }
  };

  const loop = (now: number) => {
    raf = 0;
    if (!canAnimate()) return;
    const minInterval = 1000 / Math.max(1, opts.fps);
    if (!lastTick) lastTick = now;
    const delta = now - lastTick;
    if (delta >= minInterval) {
      time += Math.min(0.1, delta / 1000);
      frame += 1;
      lastTick = now;
      paint();
    }
    if (canAnimate()) raf = requestAnimationFrame(loop);
  };

  const updatePointer = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const { cssW, cssH, cellW, cellH, cols, rows } = computeGrid();
    const ox = (cssW - cols * cellW) / 2;
    const oy = (cssH - rows * cellH) / 2;
    pointer.x = Math.floor((e.clientX - rect.left - ox) / cellW);
    pointer.y = Math.floor((e.clientY - rect.top - oy) / cellH);
  };
  const onDown = (e: PointerEvent) => { pointer.pressed = true; updatePointer(e); if (paused) paint(); };
  const onUp = () => { pointer.pressed = false; };
  const onLeave = () => { pointer.x = -1; pointer.y = -1; pointer.pressed = false; };

  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);

  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { if (!destroyed) paint(); })
    : null;
  resizeObserver?.observe(canvas);

  const viewObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        const entry = entries[0];
        if (!entry) return;
        inView = entry.isIntersecting;
        if (!inView) stopRaf();
        else startRaf();
      }, { rootMargin: '64px' })
    : null;
  viewObserver?.observe(canvas);

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.hidden) stopRaf();
    else startRaf();
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  const refreshTheme = () => {
    if (destroyed || (explicitColor && explicitBackground)) return;
    const t = resolveTheme();
    let changed = false;
    if (!explicitColor && opts.color !== t.color) { opts.color = t.color; changed = true; }
    if (!explicitBackground && opts.background !== t.background) { opts.background = t.background; changed = true; }
    if (changed) paint();
  };
  const schemeQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  schemeQuery?.addEventListener?.('change', refreshTheme);
  const themeObserver = typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.documentElement
    ? new MutationObserver(refreshTheme)
    : null;
  if (themeObserver && typeof document !== 'undefined' && document.documentElement) {
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode'] });
  }

  paint();
  startRaf();

  return {
    get paused() { return paused; },
    play() {
      if (destroyed || !paused) return;
      paused = false;
      startRaf();
    },
    pause() {
      paused = true;
      stopRaf();
    },
    step(dtSeconds = 1 / Math.max(1, opts.fps)) {
      time += dtSeconds;
      frame += 1;
      return paint();
    },
    seek(seconds: number) {
      if (destroyed || typeof seconds !== 'number' || !Number.isFinite(seconds)) return lastFrame;
      paused = true;
      stopRaf();
      time = Math.max(0, seconds);
      frame = Math.round(time * Math.max(1, opts.fps));
      lastTick = 0;
      return paint();
    },
    renderFrame(seconds?: number) {
      if (destroyed) return lastFrame;
      if (typeof seconds === 'number' && Number.isFinite(seconds)) {
        paused = true;
        stopRaf();
        time = Math.max(0, seconds);
        frame = Math.round(time * Math.max(1, opts.fps));
        lastTick = 0;
      }
      return paint();
    },
    setProgram(nextMain: CellMain) {
      main = nextMain;
      paint();
    },
    update(nextOpts: Partial<MountCellProgramOptions>) {
      const normalized: Partial<typeof opts> = { ...nextOpts };
      if (nextOpts.columns !== undefined && nextOpts.cols === undefined) normalized.cols = nextOpts.columns;
      if (nextOpts.font !== undefined && nextOpts.fontFamily === undefined) normalized.fontFamily = nextOpts.font;
      if ('color' in nextOpts) {
        explicitColor = nextOpts.color !== undefined;
        if (!explicitColor) normalized.color = resolveTheme().color;
      }
      if ('background' in nextOpts) {
        explicitBackground = nextOpts.background !== undefined;
        if (!explicitBackground) normalized.background = resolveTheme().background;
      }
      opts = { ...opts, ...normalized };
      paint();
    },
    snapshot() {
      return paint();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopRaf();
      resizeObserver?.disconnect();
      viewObserver?.disconnect();
      themeObserver?.disconnect();
      schemeQuery?.removeEventListener?.('change', refreshTheme);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      canvas.removeEventListener('pointermove', updatePointer);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
    },
  };
}

export interface LivePreset {
  id: string;
  title: string;
  description: string;
  code: string;
  main: CellMain;
}

const RAMP = ' .:-=+*#%@';
const KATA = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ01';

/** Built-in starter programs for live-coding per-cell character art. */
export const LIVE_PRESETS: readonly LivePreset[] = [
  {
    id: 'waves',
    title: 'Interference Waves',
    description: 'Two overlapping wave fields mapped to an ASCII density ramp.',
    code: `const ramp = ' .:-=+*#%@';

export function main({ x, y, u, v }, { time, pointer }) {
  const px = pointer.x >= 0 ? pointer.x : x;
  const py = pointer.y >= 0 ? pointer.y : y;
  const dist = Math.hypot((x - px) * 0.6, y - py);
  const w1 = Math.sin(u * 12 + time * 2.4);
  const w2 = Math.cos(v * 9 - time * 1.9 + Math.sin(u * 5));
  const ripple = pointer.x >= 0 ? Math.sin(dist * 0.7 - time * 5) * Math.exp(-dist * 0.08) : 0;
  const n = (w1 + w2) * 0.25 + 0.5 + ripple * 0.35;
  const i = Math.max(0, Math.min(ramp.length - 1, Math.floor(n * ramp.length)));
  return { char: ramp[i], color: \`hsl(\${195 + n * 45}, 78%, \${42 + n * 34}%)\` };
}`,
    main({ x, y, u, v }, { time, pointer }) {
      const px = pointer.x >= 0 ? pointer.x : x;
      const py = pointer.y >= 0 ? pointer.y : y;
      const dist = Math.hypot((x - px) * 0.6, y - py);
      const w1 = Math.sin(u * 12 + time * 2.4);
      const w2 = Math.cos(v * 9 - time * 1.9 + Math.sin(u * 5));
      const ripple = pointer.x >= 0 ? Math.sin(dist * 0.7 - time * 5) * Math.exp(-dist * 0.08) : 0;
      const n = (w1 + w2) * 0.25 + 0.5 + ripple * 0.35;
      const i = Math.max(0, Math.min(RAMP.length - 1, Math.floor(n * RAMP.length)));
      return { char: RAMP[i], color: `hsl(${195 + n * 45}, 78%, ${42 + n * 34}%)` };
    },
  },
  {
    id: 'plasma',
    title: 'Chromatic Plasma',
    description: 'Smooth trig interference painted in cycling perceptual hues.',
    code: `const chars = ' .,:;+*?%S#@';

export function main({ u, v }, { time }) {
  const a = Math.sin(u * 10 + time * 1.6);
  const b = Math.sin((u * 6 + v * 8) - time * 1.2);
  const c = Math.sin(Math.hypot(u - 0.5, v - 0.5) * 14 - time * 2.5);
  const val = (a + b + c) / 6 + 0.5;
  const idx = Math.max(0, Math.min(chars.length - 1, Math.floor(val * chars.length)));
  const hue = (val * 260 + time * 40) % 360;
  return { char: chars[idx], color: \`hsl(\${hue}, 86%, \${38 + val * 36}%)\` };
}`,
    main({ u, v }, { time }) {
      const chars = ' .,:;+*?%S#@';
      const a = Math.sin(u * 10 + time * 1.6);
      const b = Math.sin((u * 6 + v * 8) - time * 1.2);
      const c = Math.sin(Math.hypot(u - 0.5, v - 0.5) * 14 - time * 2.5);
      const val = (a + b + c) / 6 + 0.5;
      const idx = Math.max(0, Math.min(chars.length - 1, Math.floor(val * chars.length)));
      const hue = (val * 260 + time * 40) % 360;
      return { char: chars[idx], color: `hsl(${hue}, 86%, ${38 + val * 36}%)` };
    },
  },
  {
    id: 'spiral',
    title: 'Spiral Vortex',
    description: 'Logarithmic spiral arms that follow your pointer.',
    code: `const chars = ' .-+*#%@';

export function main({ u, v }, { cols, rows, time, pointer }) {
  const cx = pointer.x >= 0 ? pointer.x / cols : 0.5;
  const cy = pointer.y >= 0 ? pointer.y / rows : 0.5;
  const dx = (u - cx) * (cols / rows) * 0.6;
  const dy = v - cy;
  const r = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const arm = Math.sin(angle * 4 + r * 18 - time * 3.8) * 0.5 + 0.5;
  const fade = Math.exp(-r * 1.1);
  const val = arm * fade;
  const i = Math.min(chars.length - 1, Math.floor(val * chars.length));
  return { char: chars[i], color: \`hsl(\${32 + r * 110}, 92%, \${44 + val * 36}%)\` };
}`,
    main({ u, v }, { cols, rows, time, pointer }) {
      const chars = ' .-+*#%@';
      const cx = pointer.x >= 0 ? pointer.x / cols : 0.5;
      const cy = pointer.y >= 0 ? pointer.y / rows : 0.5;
      const dx = (u - cx) * (cols / rows) * 0.6;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const arm = Math.sin(angle * 4 + r * 18 - time * 3.8) * 0.5 + 0.5;
      const fade = Math.exp(-r * 1.1);
      const val = arm * fade;
      const i = Math.min(chars.length - 1, Math.floor(val * chars.length));
      return { char: chars[i], color: `hsl(${32 + r * 110}, 92%, ${44 + val * 36}%)` };
    },
  },
  {
    id: 'rain',
    title: 'Digital Rain',
    description: 'Cascading katakana columns with glowing heads.',
    code: `const glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ01';

export function main({ x, y }, { rows, time }) {
  const speed = 5 + ((x * 17) % 9);
  const phase = (x * 13.7) % (rows + 10);
  const head = (time * speed + phase) % (rows + 10) - 2;
  const dist = head - y;
  if (dist < 0 || dist > 10) return ' ';
  const g = glyphs[Math.abs(Math.floor(time * 9 + x * 7 + y * 5)) % glyphs.length];
  if (dist < 1.1) return { char: g, color: '#e6fff0' };
  const lum = Math.max(18, Math.round(68 - dist * 5));
  return { char: g, color: \`hsl(142, 84%, \${lum}%)\` };
}`,
    main({ x, y }, { rows, time }) {
      const speed = 5 + ((x * 17) % 9);
      const phase = (x * 13.7) % (rows + 10);
      const head = (time * speed + phase) % (rows + 10) - 2;
      const dist = head - y;
      if (dist < 0 || dist > 10) return ' ';
      const g = KATA[Math.abs(Math.floor(time * 9 + x * 7 + y * 5)) % KATA.length];
      if (dist < 1.1) return { char: g, color: '#e6fff0' };
      const lum = Math.max(18, Math.round(68 - dist * 5));
      return { char: g, color: `hsl(142, 84%, ${lum}%)` };
    },
  },
  {
    id: 'orbit',
    title: 'Orbital Rings',
    description: 'Concentric pulsing rings and sweeping radar beacon.',
    code: `export function main({ u, v }, { cols, rows, time }) {
  const dx = (u - 0.5) * (cols / rows) * 0.6;
  const dy = v - 0.5;
  const r = Math.hypot(dx, dy);
  const ring = Math.abs(Math.sin(r * 22 - time * 2.2));
  const a = (Math.atan2(dy, dx) + Math.PI * 2 - (time * 1.4) % (Math.PI * 2)) % (Math.PI * 2);
  const sweep = Math.exp(-a * 2.4);
  if (ring > 0.92) return { char: '·', color: \`hsl(172, 70%, \${36 + sweep * 40}%)\` };
  if (sweep > 0.45 && r < 0.45) return { char: '+', color: '#6fffe9' };
  return ' ';
}`,
    main({ u, v }, { cols, rows, time }) {
      const dx = (u - 0.5) * (cols / rows) * 0.6;
      const dy = v - 0.5;
      const r = Math.hypot(dx, dy);
      const ring = Math.abs(Math.sin(r * 22 - time * 2.2));
      const a = (Math.atan2(dy, dx) + Math.PI * 2 - (time * 1.4) % (Math.PI * 2)) % (Math.PI * 2);
      const sweep = Math.exp(-a * 2.4);
      if (ring > 0.92) return { char: '·', color: `hsl(172, 70%, ${36 + sweep * 40}%)` };
      if (sweep > 0.45 && r < 0.45) return { char: '+', color: '#6fffe9' };
      return ' ';
    },
  },
];
