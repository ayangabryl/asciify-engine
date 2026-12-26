/**
 * Asciinema v2 (.cast) parser and zero-dependency VT100/ANSI screen emulator.
 *
 * Replays recorded terminal sessions into timed cell grids (`TerminalFrame[]`)
 * that can be exported to animated SVG, animated GIF/APNG via `AsciiGrid`, or plain text.
 */
import type { AsciiGrid } from '../headless/grid';
import { graphemes, graphemeWidth, textWidth } from '../diagram/width';
import { PALETTES } from '../taxonomy';

export interface AsciicastHeader {
  version: 2;
  width: number;
  height: number;
  timestamp?: number;
  duration?: number;
  idle_time_limit?: number;
  title?: string;
  env?: Record<string, string>;
  theme?: {
    fg?: string;
    bg?: string;
    palette?: string;
  };
}

export interface AsciicastEvent {
  time: number;
  type: 'o' | 'i' | 'r' | 'm';
  data: string;
}

export interface Asciicast {
  header: AsciicastHeader;
  events: AsciicastEvent[];
}

export interface TerminalCell {
  char: string;
  fg: string | null;
  bg: string | null;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

export interface TerminalFrame {
  /** Frame timestamp in milliseconds from start of playback. */
  timeMs: number;
  /** Display duration in milliseconds. */
  durationMs: number;
  cols: number;
  rows: number;
  /** Row-major array of rows, each row containing `cols` cells. */
  cells: TerminalCell[][];
  /** Optional cell height/width aspect ratio preserved from an `AsciiGrid`. */
  cellAspect?: number;
  /** Optional per-cell coverage alpha (`0..255`, row-major) preserved from an `AsciiGrid`. */
  alpha?: Uint8Array | null;
  /** True when originating from a monochrome `AsciiGrid` (`colors: null`). */
  monochrome?: boolean;
}

export interface TerminalTheme {
  name: string;
  background: string;
  foreground: string;
  cursor: string;
  /** Standard 16 ANSI colors (0-7 normal, 8-15 bright). */
  palette: readonly string[];
}

export const TERMINAL_THEMES: Record<string, TerminalTheme> = {
  dark: {
    name: 'Dark',
    background: '#0d0e11',
    foreground: '#e8e6df',
    cursor: '#f3ba32',
    palette: [
      '#1a1b20', '#ef5350', '#4caf50', '#f3ba32', '#5c9cff', '#c77dff', '#4dd0e1', '#d8d6cf',
      '#585b68', '#ff7976', '#81c784', '#ffd56b', '#8cb9ff', '#e0aaff', '#80deea', '#ffffff',
    ],
  },
  light: {
    name: 'Light',
    background: '#f7f6f2',
    foreground: '#171715',
    cursor: '#171715',
    palette: [
      '#171715', '#c62828', '#2e7d32', '#b26a00', '#1565c0', '#7b1fa2', '#00838f', '#6b6a64',
      '#575650', '#e53935', '#43a047', '#ef8c00', '#1e88e5', '#9c27b0', '#00acc1', '#171715',
    ],
  },
  dracula: {
    name: 'Dracula',
    background: PALETTES.dracula[0],
    foreground: PALETTES.dracula[4],
    cursor: '#ff79c6',
    palette: [
      '#21222c', '#ff5555', '#50fa7b', '#f1fa8c', '#bd93f9', '#ff79c6', '#8be9fd', '#f8f8f2',
      '#6272a4', '#ff6e6e', '#69ff94', '#ffffa5', '#d6acff', '#ff92df', '#a4ffff', '#ffffff',
    ],
  },
  nord: {
    name: 'Nord',
    background: PALETTES.nord[0],
    foreground: PALETTES.nord[4],
    cursor: PALETTES.nord[3],
    palette: [
      '#3b4252', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#88c0d0', '#e5e9f0',
      '#4c566a', '#d08770', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#8fbcbb', '#eceff4',
    ],
  },
  amber: {
    name: 'Amber',
    background: PALETTES.amber[0],
    foreground: PALETTES.amber[3],
    cursor: PALETTES.amber[4],
    palette: [
      '#241808', '#ff6b35', '#d4a017', PALETTES.amber[3], PALETTES.amber[2], '#e09132', '#f0b850', '#ffd875',
      PALETTES.amber[1], '#ff8c5a', '#e8b931', '#ffcf5c', '#e69b1a', '#f2aa4c', '#ffcf70', PALETTES.amber[4],
    ],
  },
  green: {
    name: 'Phosphor',
    background: '#060c08',
    foreground: '#52ff96',
    cursor: '#a6ffc7',
    palette: [
      '#0d1f13', '#27b85e', '#3ce67d', '#7affaa', '#1f9e50', '#48f08a', '#66ff9e', '#b8ffd2',
      '#1e452b', '#3ce67d', '#52ff96', '#99ffbe', '#2ecc6d', '#6bffa3', '#8cffb8', '#e6fff0',
    ],
  },
};

export interface ReplayAsciicastOptions {
  /** Playback speed multiplier (e.g. 2 = 2× faster). Default: 1. */
  speed?: number;
  /** Cap pauses between events at this many seconds. Default: header.idle_time_limit or 2.5. */
  maxIdle?: number;
  /** Minimum gap between emitted frames in ms (coalesces rapid writes). Default: 40 (~25 fps). */
  minFrameMs?: number;
  /** Hold time for the final frame in ms. Default: 1200. */
  endHoldMs?: number;
  /** Theme used to resolve standard 16 ANSI colors. Default: dark. */
  theme?: TerminalTheme | keyof typeof TERMINAL_THEMES;
  /** Override terminal width. */
  cols?: number;
  /** Override terminal height. */
  rows?: number;
}

/** Parse an asciinema v2 NDJSON recording (.cast). */
export function parseAsciicast(input: string): Asciicast {
  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('Empty asciicast input');
  let header: AsciicastHeader;
  try {
    header = JSON.parse(lines[0]) as AsciicastHeader;
  } catch {
    throw new Error('Invalid asciicast header: expected JSON on line 1');
  }
  if (header.version !== 2) {
    throw new Error(`Unsupported asciicast version: ${String((header as { version?: unknown }).version)} (expected 2)`);
  }
  if (!Number.isFinite(header.width) || !Number.isFinite(header.height) || header.width <= 0 || header.height <= 0) {
    throw new Error('Invalid asciicast dimensions in header');
  }
  const events: AsciicastEvent[] = [];
  for (let i = 1; i < lines.length; i++) {
    let tuple: unknown;
    try {
      tuple = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!Array.isArray(tuple) || tuple.length < 3) continue;
    const [time, type, data] = tuple;
    if (typeof time !== 'number' || !Number.isFinite(time)) continue;
    if (type !== 'o' && type !== 'i' && type !== 'r' && type !== 'm') continue;
    if (typeof data !== 'string') continue;
    events.push({ time, type, data });
  }
  return { header, events };
}

/** Resolve an xterm 256-color index to a hex color string. */
export function ansi256ToHex(index: number, palette: readonly string[]): string {
  const n = Math.max(0, Math.min(255, Math.floor(index)));
  if (n < 16) return palette[n] ?? '#ffffff';
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return rgbToHex(v, v, v);
  }
  const c = n - 16;
  const levels = [0, 95, 135, 175, 215, 255];
  const r = levels[Math.floor(c / 36) % 6];
  const g = levels[Math.floor(c / 6) % 6];
  const b = levels[c % 6];
  return rgbToHex(r, g, b);
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function resolveTerminalTheme(theme?: TerminalTheme | keyof typeof TERMINAL_THEMES): TerminalTheme {
  if (!theme) return TERMINAL_THEMES.dark;
  if (typeof theme === 'string') return TERMINAL_THEMES[theme] ?? TERMINAL_THEMES.dark;
  return theme;
}

interface PenState {
  fg: string | null;
  bg: string | null;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

function defaultPen(): PenState {
  return { fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, inverse: false };
}

function blankCell(pen?: PenState): TerminalCell {
  return {
    char: ' ',
    fg: pen?.fg ?? null,
    bg: pen?.bg ?? null,
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    inverse: false,
  };
}

class VirtualTerminal {
  cols: number;
  rows: number;
  cx = 0;
  cy = 0;
  savedCx = 0;
  savedCy = 0;
  pen: PenState = defaultPen();
  grid: TerminalCell[][];
  private pending = '';
  private readonly palette: readonly string[];

  constructor(cols: number, rows: number, palette: readonly string[]) {
    this.cols = Math.max(1, Math.floor(cols));
    this.rows = Math.max(1, Math.floor(rows));
    this.palette = palette;
    this.grid = Array.from({ length: this.rows }, () => Array.from({ length: this.cols }, () => blankCell()));
  }

  resize(cols: number, rows: number) {
    const nextCols = Math.max(1, Math.floor(cols));
    const nextRows = Math.max(1, Math.floor(rows));
    const next: TerminalCell[][] = Array.from({ length: nextRows }, (_, r) =>
      Array.from({ length: nextCols }, (_, c) => this.grid[r]?.[c] ? { ...this.grid[r][c] } : blankCell()),
    );
    this.cols = nextCols;
    this.rows = nextRows;
    this.grid = next;
    this.cx = Math.min(this.cx, this.cols - 1);
    this.cy = Math.min(this.cy, this.rows - 1);
  }

  private scrollUp() {
    this.grid.shift();
    this.grid.push(Array.from({ length: this.cols }, () => blankCell()));
  }

  private newline() {
    if (this.cy >= this.rows - 1) {
      this.scrollUp();
    } else {
      this.cy += 1;
    }
  }

  private putChar(ch: string) {
    const gw = graphemeWidth(ch);
    if (gw === 0) {
      // Zero-width combining mark: attach to preceding cell when available.
      const prevCol = this.cx > 0 ? (this.grid[this.cy][this.cx - 1].char === '' && this.cx > 1 ? this.cx - 2 : this.cx - 1) : -1;
      if (prevCol >= 0) this.grid[this.cy][prevCol].char += ch;
      return;
    }
    const w = gw >= 2 ? 2 : 1;
    if (this.cx >= this.cols || (w === 2 && this.cx + 1 >= this.cols && this.cols >= 2)) {
      this.cx = 0;
      this.newline();
    }
    const row = this.grid[this.cy];
    // Clean up torn wide-char partners if overwriting a continuation or leading wide cell.
    if (row[this.cx].char === '' && this.cx > 0) row[this.cx - 1] = blankCell();
    if (row[this.cx].char && graphemeWidth(row[this.cx].char) === 2 && this.cx + 1 < this.cols && row[this.cx + 1].char === '') {
      row[this.cx + 1] = blankCell();
    }
    row[this.cx] = {
      char: ch,
      fg: this.pen.fg,
      bg: this.pen.bg,
      bold: this.pen.bold,
      dim: this.pen.dim,
      italic: this.pen.italic,
      underline: this.pen.underline,
      inverse: this.pen.inverse,
    };
    if (w === 2 && this.cx + 1 < this.cols) {
      if (row[this.cx + 1].char && graphemeWidth(row[this.cx + 1].char) === 2 && this.cx + 2 < this.cols && row[this.cx + 2].char === '') {
        row[this.cx + 2] = blankCell();
      }
      row[this.cx + 1] = {
        char: '',
        fg: this.pen.fg,
        bg: this.pen.bg,
        bold: this.pen.bold,
        dim: this.pen.dim,
        italic: this.pen.italic,
        underline: this.pen.underline,
        inverse: this.pen.inverse,
      };
    }
    this.cx += w;
  }

  private applySgr(params: number[]) {
    const list = params.length ? params : [0];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === 0) this.pen = defaultPen();
      else if (p === 1) this.pen.bold = true;
      else if (p === 2) this.pen.dim = true;
      else if (p === 3) this.pen.italic = true;
      else if (p === 4) this.pen.underline = true;
      else if (p === 7) this.pen.inverse = true;
      else if (p === 22) { this.pen.bold = false; this.pen.dim = false; }
      else if (p === 23) this.pen.italic = false;
      else if (p === 24) this.pen.underline = false;
      else if (p === 27) this.pen.inverse = false;
      else if (p >= 30 && p <= 37) this.pen.fg = this.palette[p - 30];
      else if (p === 39) this.pen.fg = null;
      else if (p >= 40 && p <= 47) this.pen.bg = this.palette[p - 40];
      else if (p === 49) this.pen.bg = null;
      else if (p >= 90 && p <= 97) this.pen.fg = this.palette[p - 90 + 8];
      else if (p >= 100 && p <= 107) this.pen.bg = this.palette[p - 100 + 8];
      else if (p === 38 || p === 48) {
        const isFg = p === 38;
        const mode = list[i + 1];
        if (mode === 5 && i + 2 < list.length) {
          const hex = ansi256ToHex(list[i + 2], this.palette);
          if (isFg) this.pen.fg = hex; else this.pen.bg = hex;
          i += 2;
        } else if (mode === 2 && i + 4 < list.length) {
          const hex = rgbToHex(list[i + 2], list[i + 3], list[i + 4]);
          if (isFg) this.pen.fg = hex; else this.pen.bg = hex;
          i += 4;
        }
      }
    }
  }

  private applyCsi(rawParams: string, cmd: string) {
    // Ignore private mode sequences (?25l, ?1049h, ?2026h, etc.).
    if (rawParams.startsWith('?') || rawParams.startsWith('>')) {
      if (rawParams === '?1049' && (cmd === 'h' || cmd === 'l')) {
        this.clearDisplay(2);
        this.cx = 0;
        this.cy = 0;
      }
      return;
    }
    const parts = rawParams ? rawParams.split(';').map(s => (s === '' ? 0 : Number.parseInt(s, 10) || 0)) : [];
    const n1 = parts[0] || 1;
    switch (cmd) {
      case 'm':
        this.applySgr(parts);
        break;
      case 'H':
      case 'f': {
        const row = Math.max(1, parts[0] || 1) - 1;
        const col = Math.max(1, parts[1] || 1) - 1;
        this.cy = Math.min(this.rows - 1, row);
        this.cx = Math.min(this.cols - 1, col);
        break;
      }
      case 'A': this.cy = Math.max(0, this.cy - n1); break;
      case 'B': this.cy = Math.min(this.rows - 1, this.cy + n1); break;
      case 'C': this.cx = Math.min(this.cols - 1, this.cx + n1); break;
      case 'D': this.cx = Math.max(0, this.cx - n1); break;
      case 'E': this.cy = Math.min(this.rows - 1, this.cy + n1); this.cx = 0; break;
      case 'F': this.cy = Math.max(0, this.cy - n1); this.cx = 0; break;
      case 'G': this.cx = Math.max(0, Math.min(this.cols - 1, n1 - 1)); break;
      case 'd': this.cy = Math.max(0, Math.min(this.rows - 1, n1 - 1)); break;
      case 'J': this.clearDisplay(parts[0] || 0); break;
      case 'K': this.clearLine(parts[0] || 0); break;
      case 's': this.savedCx = this.cx; this.savedCy = this.cy; break;
      case 'u': this.cx = Math.min(this.cols - 1, this.savedCx); this.cy = Math.min(this.rows - 1, this.savedCy); break;
      case 'P': {
        const count = Math.max(1, n1);
        const row = this.grid[this.cy];
        row.splice(this.cx, count);
        while (row.length < this.cols) row.push(blankCell());
        break;
      }
      case 'X': {
        const count = Math.max(1, n1);
        for (let c = this.cx; c < Math.min(this.cols, this.cx + count); c++) {
          this.grid[this.cy][c] = blankCell();
        }
        break;
      }
      default:
        break;
    }
  }

  private clearDisplay(mode: number) {
    if (mode === 2 || mode === 3) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) this.grid[r][c] = blankCell();
      }
    } else if (mode === 0) {
      this.clearLine(0);
      for (let r = this.cy + 1; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) this.grid[r][c] = blankCell();
      }
    } else if (mode === 1) {
      for (let r = 0; r < this.cy; r++) {
        for (let c = 0; c < this.cols; c++) this.grid[r][c] = blankCell();
      }
      this.clearLine(1);
    }
  }

  private clearLine(mode: number) {
    const row = this.grid[this.cy];
    if (mode === 2) {
      for (let c = 0; c < this.cols; c++) row[c] = blankCell();
    } else if (mode === 0) {
      for (let c = this.cx; c < this.cols; c++) row[c] = blankCell();
    } else if (mode === 1) {
      for (let c = 0; c <= Math.min(this.cols - 1, this.cx); c++) row[c] = blankCell();
    }
  }

  feed(chunk: string) {
    const data = this.pending + chunk;
    this.pending = '';
    let i = 0;
    while (i < data.length) {
      const code = data.charCodeAt(i);
      if (code === 0x1b) {
        if (i + 1 >= data.length) {
          this.pending = data.slice(i);
          return;
        }
        const next = data[i + 1];
        if (next === '[') {
          // CSI: ESC [ params final-byte (0x40..0x7E)
          let j = i + 2;
          while (j < data.length && (data.charCodeAt(j) < 0x40 || data.charCodeAt(j) > 0x7e)) j++;
          if (j >= data.length) {
            this.pending = data.slice(i);
            return;
          }
          this.applyCsi(data.slice(i + 2, j), data[j]);
          i = j + 1;
          continue;
        }
        if (next === ']') {
          // OSC: ESC ] ... BEL or ESC \
          let j = i + 2;
          let found = false;
          while (j < data.length) {
            if (data.charCodeAt(j) === 0x07) { j += 1; found = true; break; }
            if (data.charCodeAt(j) === 0x1b && data[j + 1] === '\\') { j += 2; found = true; break; }
            j++;
          }
          if (!found) {
            this.pending = data.slice(i);
            return;
          }
          i = j;
          continue;
        }
        if (next === '(' || next === ')') {
          i += 3;
          continue;
        }
        // Two-byte escape sequence (e.g. ESC 7, ESC 8, ESC c).
        if (next === '7') { this.savedCx = this.cx; this.savedCy = this.cy; }
        else if (next === '8') { this.cx = Math.min(this.cols - 1, this.savedCx); this.cy = Math.min(this.rows - 1, this.savedCy); }
        else if (next === 'c') { this.clearDisplay(2); this.cx = 0; this.cy = 0; this.pen = defaultPen(); }
        i += 2;
        continue;
      }
      if (code === 0x0d) { this.cx = 0; i++; continue; }
      if (code === 0x0a) { this.newline(); i++; continue; }
      if (code === 0x08) { this.cx = Math.max(0, this.cx - 1); i++; continue; }
      if (code === 0x09) { this.cx = Math.min(this.cols - 1, (Math.floor(this.cx / 8) + 1) * 8); i++; continue; }
      if (code < 0x20 || code === 0x7f) { i++; continue; }

      if (code >= 0x20 && code <= 0x7e) {
        this.putChar(data[i]);
        i++;
        continue;
      }

      // Collect non-ASCII printable text run and segment by grapheme clusters so ZWJ emoji & combining marks stay intact.
      let j = i;
      while (j < data.length) {
        const c = data.charCodeAt(j);
        if (c < 0x20 || c === 0x7f || c === 0x1b) break;
        j++;
      }
      for (const g of graphemes(data.slice(i, j))) this.putChar(g);
      i = j;
    }
  }

  snapshot(): TerminalCell[][] {
    return this.grid.map(row => row.map(cell => ({ ...cell })));
  }

  signature(): string {
    let sig = `${this.cols}x${this.rows}|`;
    for (let r = 0; r < this.rows; r++) {
      const row = this.grid[r];
      for (let c = 0; c < this.cols; c++) {
        const cell = row[c];
        sig += cell.char;
        if (cell.fg || cell.bg || cell.bold || cell.inverse) {
          sig += `\x01${cell.fg ?? ''},${cell.bg ?? ''},${cell.bold ? 1 : 0}${cell.inverse ? 1 : 0}\x02`;
        }
      }
      sig += '\n';
    }
    return sig;
  }
}

/**
 * Replay an asciinema v2 recording into deduplicated, timed `TerminalFrame[]`.
 */
export function replayAsciicast(input: string | Asciicast, options: ReplayAsciicastOptions = {}): TerminalFrame[] {
  const cast = typeof input === 'string' ? parseAsciicast(input) : input;
  const speed = Math.max(0.1, options.speed ?? 1);
  const maxIdle = Math.max(0.05, options.maxIdle ?? cast.header.idle_time_limit ?? 2.5);
  const minFrameMs = Math.max(0, options.minFrameMs ?? 40);
  const endHoldMs = Math.max(100, options.endHoldMs ?? 1200);
  const theme = resolveTerminalTheme(options.theme);
  const cols = options.cols ?? cast.header.width;
  const rows = options.rows ?? cast.header.height;

  const term = new VirtualTerminal(cols, rows, theme.palette);
  const rawFrames: { timeMs: number; cols: number; rows: number; cells: TerminalCell[][]; sig: string }[] = [];

  let prevRawTime = 0;
  let playbackMs = 0;

  for (const ev of cast.events) {
    const rawDelta = Math.max(0, ev.time - prevRawTime);
    prevRawTime = ev.time;
    const clampedSec = Math.min(rawDelta, maxIdle) / speed;
    playbackMs += clampedSec * 1000;

    if (ev.type === 'r') {
      const [w, h] = ev.data.split('x').map(Number);
      if (w > 0 && h > 0) term.resize(w, h);
    } else if (ev.type === 'o') {
      term.feed(ev.data);
    } else {
      continue;
    }

    const sig = term.signature();
    const last = rawFrames[rawFrames.length - 1];
    if (last && last.sig === sig) continue;

    // Coalesce burst writes within minFrameMs into the latest screen state.
    if (last && playbackMs - last.timeMs < minFrameMs) {
      last.cols = term.cols;
      last.rows = term.rows;
      last.cells = term.snapshot();
      last.sig = sig;
    } else {
      rawFrames.push({ timeMs: Math.round(playbackMs), cols: term.cols, rows: term.rows, cells: term.snapshot(), sig });
    }
  }

  if (!rawFrames.length) {
    return [{ timeMs: 0, durationMs: endHoldMs, cols: term.cols, rows: term.rows, cells: term.snapshot() }];
  }

  return rawFrames.map((f, i) => {
    const next = rawFrames[i + 1];
    const durationMs = next ? Math.max(20, next.timeMs - f.timeMs) : endHoldMs;
    return { timeMs: f.timeMs, durationMs, cols: f.cols, rows: f.rows, cells: f.cells };
  });
}

/** Convert plain/ANSI string frames into `TerminalFrame[]` for animated SVG or GIF export. */
export function textFramesToTerminalFrames(
  frames: readonly string[],
  options: { fps?: number; cols?: number; rows?: number; theme?: TerminalTheme | keyof typeof TERMINAL_THEMES } = {},
): TerminalFrame[] {
  const fps = Math.max(1, options.fps ?? 10);
  const durationMs = Math.round(1000 / fps);
  const theme = resolveTerminalTheme(options.theme);

  let cols = options.cols ?? 1;
  let rows = options.rows ?? 1;
  if (!options.cols || !options.rows) {
    for (const f of frames) {
      const lines = f.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\r\n/g, '\n').split('\n');
      if (!options.rows) rows = Math.max(rows, lines.length);
      if (!options.cols) for (const l of lines) cols = Math.max(cols, textWidth(l));
    }
  }

  return frames.map((frame, i) => {
    const term = new VirtualTerminal(cols, rows, theme.palette);
    term.feed(frame.replace(/\r?\n/g, '\r\n'));
    return {
      timeMs: i * durationMs,
      durationMs,
      cols: term.cols,
      rows: term.rows,
      cells: term.snapshot(),
    };
  });
}

/** Extract plain text lines from a `TerminalFrame`. */
export function terminalFrameToText(frame: TerminalFrame): string {
  return frame.cells.map(row => row.map(c => c.char).join('').replace(/\s+$/, '')).join('\n');
}

/** Convert a `TerminalFrame` to an engine `AsciiGrid` for PNG/APNG/GIF/MP4 rasterization. */
export function terminalFrameToAsciiGrid(
  frame: TerminalFrame,
  theme?: TerminalTheme | keyof typeof TERMINAL_THEMES,
): AsciiGrid {
  const t = resolveTerminalTheme(theme);
  const defaultFg = hexToRgbTuple(t.foreground);
  const defaultBg = hexToRgbTuple(t.background);
  const lines: string[] = [];
  let hasFg = false;
  let hasBg = false;
  for (let r = 0; r < frame.rows; r++) {
    for (let c = 0; c < frame.cols; c++) {
      const cell = frame.cells[r][c];
      if (cell.fg || cell.inverse) hasFg = true;
      if (cell.bg || cell.inverse) hasBg = true;
    }
  }
  const monochrome = frame.monochrome === true && !hasFg && !hasBg;
  const emitColors = !monochrome && hasFg;
  const colors = emitColors ? new Uint8Array(frame.cols * frame.rows * 3) : null;
  const backgrounds = hasBg ? new Uint8Array(frame.cols * frame.rows * 3) : null;

  for (let r = 0; r < frame.rows; r++) {
    let line = '';
    for (let c = 0; c < frame.cols; c++) {
      const cell = frame.cells[r][c];
      line += cell.char;
      const at = (r * frame.cols + c) * 3;
      if (colors) {
        const fgHex = cell.inverse ? (cell.bg ?? t.background) : (cell.fg ?? t.foreground);
        const fg = cell.fg || cell.inverse ? hexToRgbTuple(fgHex) : defaultFg;
        colors[at] = fg[0];
        colors[at + 1] = fg[1];
        colors[at + 2] = fg[2];
      }
      if (backgrounds) {
        const bgHex = cell.inverse ? (cell.fg ?? t.foreground) : (cell.bg ?? t.background);
        const bg = cell.bg || cell.inverse ? hexToRgbTuple(bgHex) : defaultBg;
        backgrounds[at] = bg[0];
        backgrounds[at + 1] = bg[1];
        backgrounds[at + 2] = bg[2];
      }
    }
    lines.push(line);
  }
  const bgLum = (defaultBg[0] * 0.2126 + defaultBg[1] * 0.7152 + defaultBg[2] * 0.0722) / 255;
  const preservedAlpha = frame.alpha && frame.alpha.length === frame.cols * frame.rows
    ? new Uint8Array(frame.alpha)
    : undefined;
  return {
    columns: frame.cols,
    rows: frame.rows,
    lines,
    colors,
    backgrounds,
    ...(preservedAlpha ? { alpha: preservedAlpha } : {}),
    background: bgLum > 0.5 ? 'light' : 'dark',
    cellAspect: typeof frame.cellAspect === 'number' && frame.cellAspect > 0 ? frame.cellAspect : 2,
  };
}

/** Convert an engine `AsciiGrid` into a `TerminalFrame` for animated terminal SVG export or replay pipelines. */
export function asciiGridToTerminalFrame(
  grid: AsciiGrid,
  options: { timeMs?: number; durationMs?: number } = {},
): TerminalFrame {
  const cols = grid.columns;
  const rows = grid.rows;
  const timeMs = options.timeMs ?? 0;
  const durationMs = Math.max(20, options.durationMs ?? 100);
  const srcAlpha = grid.alpha ?? null;
  const cells: TerminalCell[][] = new Array(rows);

  for (let r = 0; r < rows; r++) {
    const row: TerminalCell[] = Array.from({ length: cols }, () => blankCell());
    const glyphs = graphemes(grid.lines[r] ?? '');
    const wideStep = glyphs.length < cols;
    let col = 0;
    for (let i = 0; i < glyphs.length && col < cols; i++) {
      const ch = glyphs[i];
      const step = wideStep ? Math.max(1, graphemeWidth(ch)) : 1;
      const idx = r * cols + col;
      const at = idx * 3;
      const cov = srcAlpha ? srcAlpha[idx] : 255;
      const fg = grid.colors && cov > 0 ? rgbToHex(grid.colors[at], grid.colors[at + 1], grid.colors[at + 2]) : null;
      const bg = grid.backgrounds && cov === 255 ? rgbToHex(grid.backgrounds[at], grid.backgrounds[at + 1], grid.backgrounds[at + 2]) : null;
      row[col] = { char: ch, fg, bg, bold: false, dim: false, italic: false, underline: false, inverse: false };
      if (step === 2 && col + 1 < cols) {
        row[col + 1] = { char: '', fg, bg, bold: false, dim: false, italic: false, underline: false, inverse: false };
      }
      col += step;
    }
    cells[r] = row;
  }

  return {
    timeMs,
    durationMs,
    cols,
    rows,
    cells,
    ...(typeof grid.cellAspect === 'number' && grid.cellAspect > 0 ? { cellAspect: grid.cellAspect } : {}),
    ...(srcAlpha ? { alpha: new Uint8Array(srcAlpha) } : {}),
    ...(!grid.colors && !grid.backgrounds ? { monochrome: true } : {}),
  };
}
