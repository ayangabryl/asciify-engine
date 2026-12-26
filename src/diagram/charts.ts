/**
 * Zero-dependency terminal & Markdown Unicode charts: sparklines, 2×4 Braille line/area plots,
 * and sub-column eighth-block horizontal bar charts — width-aligned for CJK & emoji via `textWidth`.
 */
import { graphemes, padTo, textWidth } from './width';

export type ChartColor = string | readonly [number, number, number];

export interface SparklineOptions {
  /** Explicit minimum value for vertical scaling (defaults to min of finite values). */
  min?: number;
  /** Explicit maximum value for vertical scaling (defaults to max of finite values). */
  max?: number;
  /** Resample values linearly to this fixed character width. */
  width?: number;
  /** Characters from lowest to highest. Default `'▁▂▃▄▅▆▇█'`. */
  bars?: string;
  /** Optional ANSI truecolor (`#hex` or `[r, g, b]`) or 2-stop gradient `[lowHex, highHex]`. */
  color?: ChartColor | readonly [string, string];
}

export interface BrailleSeries {
  /** Optional label displayed in the chart legend. */
  label?: string;
  /** Numeric samples along the X axis (`NaN` / non-finite breaks the line). */
  values: readonly number[];
  /** Optional ANSI truecolor (`#hex` or `[r, g, b]`) for this series. */
  color?: ChartColor;
  /** `'line'` (default) or `'area'` (fills dots under the curve). */
  style?: 'line' | 'area';
}

export interface BrailleChartOptions {
  /** Plot width in terminal columns (2 Braille dots per column). Default `40`. */
  width?: number;
  /** Plot height in terminal rows (4 Braille dots per row). Default `8`. */
  height?: number;
  /** Explicit Y minimum (defaults to min across all series). */
  min?: number;
  /** Explicit Y maximum (defaults to max across all series). */
  max?: number;
  /** Plot style for single `number[]` input: `'line'` (default) or `'area'`. */
  style?: 'line' | 'area';
  /** Optional ANSI truecolor for single `number[]` input. */
  color?: ChartColor;
  /** Render Y/X axes and numeric ticks. Default `false`. */
  axes?: boolean;
  /** Custom Y-axis tick formatter. */
  formatY?: (value: number) => string;
  /** Optional X-axis labels aligned beneath the plot (requires `axes: true` or shown below). */
  xLabels?: readonly string[];
  /** Optional title printed above the chart. */
  title?: string;
  /** Show series legend (defaults to `true` when any series has a `label`). */
  legend?: boolean;
  /** Enable/disable ANSI color codes (defaults to `true` when any series/option provides a `color`). */
  ansi?: boolean;
}

export interface BarChartItem {
  label: string;
  value: number;
  /** Optional per-bar ANSI truecolor (`#hex` or `[r, g, b]`). */
  color?: ChartColor;
}

export interface BarChartOptions {
  /** Maximum bar width in terminal columns. Default `28`. */
  width?: number;
  /** Explicit maximum value for scaling (defaults to largest positive value). */
  max?: number;
  /** Append formatted numeric value after each bar. Default `true`. */
  showValues?: boolean;
  /** Custom value formatter. */
  formatValue?: (value: number) => string;
  /** Custom ASCII/Unicode bar character (omit for 8× sub-column precision `'▏▎▍▌▋▊▉█'`). */
  barChar?: string;
  /** Default ANSI truecolor applied to bars without an individual `color`. */
  color?: ChartColor;
  /** Optional title printed above the chart. */
  title?: string;
  /** Optional sort order: `'none'` (default), `'desc'`, or `'asc'`. */
  sort?: 'none' | 'desc' | 'asc';
}

const SPARK_BARS = '▁▂▃▄▅▆▇█';
const EIGHTHS = [' ', '▏', '▎', '▍', '▌', '▋', '▊', '▉', '█'];
const BRAILLE_BITS = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const;

const DEFAULT_SERIES_PALETTE: readonly [number, number, number][] = [
  [88, 196, 255],
  [255, 138, 91],
  [129, 230, 152],
  [214, 158, 255],
  [255, 214, 102],
];

function parseChartRgb(color: ChartColor | undefined): [number, number, number] | null {
  if (!color) return null;
  if (Array.isArray(color) && color.length >= 3) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(color[0]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(color[1]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(color[2]) || 0))),
    ];
  }
  if (typeof color !== 'string') return null;
  const s = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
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

function ansiFg(rgb: readonly [number, number, number], text: string): string {
  return `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${text}\x1b[0m`;
}

function formatCompact(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e4) return `${+(v / 1e3).toFixed(1)}k`;
  if (Number.isInteger(v)) return String(v);
  if (abs >= 100) return v.toFixed(0);
  if (abs >= 10) return String(+v.toFixed(1));
  return String(+v.toFixed(2));
}

function resample(values: readonly number[], targetLen: number): number[] {
  const n = values.length;
  if (targetLen <= 0 || n === 0) return [];
  if (targetLen === n) return values.slice();
  if (n === 1) return new Array<number>(targetLen).fill(values[0]);
  const out = new Array<number>(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const pos = targetLen === 1 ? 0 : (i * (n - 1)) / (targetLen - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(n - 1, lo + 1);
    const f = pos - lo;
    const a = values[lo], b = values[hi];
    if (!Number.isFinite(a) && !Number.isFinite(b)) out[i] = Number.NaN;
    else if (!Number.isFinite(a)) out[i] = b;
    else if (!Number.isFinite(b)) out[i] = a;
    else out[i] = a + (b - a) * f;
  }
  return out;
}

/**
 * Renders a compact single-line Unicode sparkline (`▁▂▃▄▅▆▇█`) from numeric data.
 * Ideal for CLIs, dashboards, Markdown tables, and benchmark summaries.
 */
export function sparkline(values: readonly number[], options: SparklineOptions = {}): string {
  if (!values.length) return '';
  const bars = graphemes(options.bars && options.bars.length > 0 ? options.bars : SPARK_BARS);
  const top = Math.max(0, bars.length - 1);
  const targetWidth = typeof options.width === 'number' && Number.isFinite(options.width) && options.width > 0
    ? Math.max(1, Math.round(options.width))
    : values.length;
  const data = resample(values, targetWidth);

  let lo = typeof options.min === 'number' && Number.isFinite(options.min) ? options.min : Infinity;
  let hi = typeof options.max === 'number' && Number.isFinite(options.max) ? options.max : -Infinity;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    let dataLo = Infinity, dataHi = -Infinity;
    for (const v of data) {
      if (!Number.isFinite(v)) continue;
      if (v < dataLo) dataLo = v;
      if (v > dataHi) dataHi = v;
    }
    if (!Number.isFinite(lo)) lo = dataLo;
    if (!Number.isFinite(hi)) hi = dataHi;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return ' '.repeat(data.length);

  const span = hi - lo;
  const rawColor = options.color;
  const isGradient = Array.isArray(rawColor) && rawColor.length === 2 && typeof rawColor[0] === 'string' && typeof rawColor[1] === 'string';
  const gradA = isGradient ? parseChartRgb(rawColor[0]) : null;
  const gradB = isGradient ? parseChartRgb(rawColor[1]) : null;
  const flatRgb = !isGradient ? parseChartRgb(rawColor as ChartColor | undefined) : null;

  const chars: string[] = new Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (!Number.isFinite(v)) {
      chars[i] = ' ';
      continue;
    }
    const t = span <= 1e-12 ? (v === 0 && options.max === undefined && options.min === undefined ? 0 : 0.5) : Math.max(0, Math.min(1, (v - lo) / span));
    const glyph = bars[Math.round(t * top)] ?? bars[0];
    if (gradA && gradB) {
      const rgb: [number, number, number] = [
        Math.round(gradA[0] + (gradB[0] - gradA[0]) * t),
        Math.round(gradA[1] + (gradB[1] - gradA[1]) * t),
        Math.round(gradA[2] + (gradB[2] - gradA[2]) * t),
      ];
      chars[i] = ansiFg(rgb, glyph);
    } else {
      chars[i] = glyph;
    }
  }
  const joined = chars.join('');
  return flatRgb ? ansiFg(flatRgb, joined) : joined;
}

/**
 * Renders a high-resolution 2×4 Unicode Braille (`U+2800..U+28FF`) line or area chart
 * with optional multi-series overlay, ANSI truecolor, axes, title, and legend.
 */
export function brailleChart(
  series: readonly number[] | readonly BrailleSeries[],
  options: BrailleChartOptions = {},
): string {
  const list: BrailleSeries[] = Array.isArray(series) && series.length > 0 && typeof series[0] === 'object' && series[0] !== null && 'values' in series[0]
    ? (series as readonly BrailleSeries[]).slice()
    : [{ values: (series as readonly number[]) ?? [], style: options.style, color: options.color }];

  const width = Math.max(2, Math.round(typeof options.width === 'number' && Number.isFinite(options.width) ? options.width : 40));
  const height = Math.max(1, Math.round(typeof options.height === 'number' && Number.isFinite(options.height) ? options.height : 8));
  const dotW = width * 2;
  const dotH = height * 4;

  let lo = typeof options.min === 'number' && Number.isFinite(options.min) ? options.min : Infinity;
  let hi = typeof options.max === 'number' && Number.isFinite(options.max) ? options.max : -Infinity;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    let dataLo = Infinity, dataHi = -Infinity;
    for (const s of list) {
      for (const v of s.values) {
        if (!Number.isFinite(v)) continue;
        if (v < dataLo) dataLo = v;
        if (v > dataHi) dataHi = v;
      }
    }
    if (!Number.isFinite(lo)) lo = Number.isFinite(dataLo) ? dataLo : 0;
    if (!Number.isFinite(hi)) hi = Number.isFinite(dataHi) ? dataHi : 1;
  }
  if (hi - lo <= 1e-12) {
    hi = lo + 1;
  }

  const anyColor = list.some(s => !!s.color) || !!options.color;
  const useAnsi = options.ansi !== undefined ? options.ansi : anyColor;
  const seriesColors: ([number, number, number] | null)[] = list.map((s, idx) =>
    useAnsi ? (parseChartRgb(s.color ?? options.color) ?? [...DEFAULT_SERIES_PALETTE[idx % DEFAULT_SERIES_PALETTE.length]]) : null,
  );

  const cells = new Uint8Array(width * height);
  const owner = new Int16Array(width * height).fill(-1);

  const setDot = (dx: number, dy: number, sIdx: number) => {
    if (dx < 0 || dx >= dotW || dy < 0 || dy >= dotH) return;
    const cx = dx >> 1, cy = dy >> 2;
    const ci = cy * width + cx;
    cells[ci] |= BRAILLE_BITS[dy & 3][dx & 1];
    owner[ci] = sIdx;
  };

  const drawSegment = (x0: number, y0: number, x1: number, y1: number, sIdx: number) => {
    let cx = x0, cy = y0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      setDot(cx, cy, sIdx);
      if (cx === x1 && cy === y1) break;
      const e2 = err * 2;
      if (e2 >= dy) { err += dy; cx += sx; }
      if (e2 <= dx) { err += dx; cy += sy; }
    }
  };

  const toDotY = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    return Math.round((1 - t) * (dotH - 1));
  };
  const zeroY = lo <= 0 && hi >= 0 ? toDotY(0) : dotH - 1;

  for (let sIdx = 0; sIdx < list.length; sIdx++) {
    const s = list[sIdx];
    const vals = s.values;
    if (!vals.length) continue;
    const isArea = (s.style ?? options.style ?? 'line') === 'area';
    const n = vals.length;
    let prevX = -1, prevY = -1;
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (!Number.isFinite(v)) {
        prevX = -1;
        prevY = -1;
        continue;
      }
      const x = n === 1 ? Math.floor(dotW / 2) : Math.round((i * (dotW - 1)) / (n - 1));
      const y = toDotY(v);
      if (prevX >= 0) {
        drawSegment(prevX, prevY, x, y, sIdx);
        if (isArea) {
          const xStart = Math.min(prevX, x), xEnd = Math.max(prevX, x);
          for (let px = xStart; px <= xEnd; px++) {
            const frac = x === prevX ? 1 : (px - prevX) / (x - prevX);
            const py = Math.round(prevY + (y - prevY) * frac);
            const topY = Math.min(py, zeroY), botY = Math.max(py, zeroY);
            for (let fy = topY; fy <= botY; fy++) setDot(px, fy, sIdx);
          }
        }
      } else {
        setDot(x, y, sIdx);
        if (isArea) {
          const topY = Math.min(y, zeroY), botY = Math.max(y, zeroY);
          for (let fy = topY; fy <= botY; fy++) setDot(x, fy, sIdx);
        }
      }
      prevX = x;
      prevY = y;
    }
  }

  const fmtY = options.formatY ?? formatCompact;
  const axes = !!options.axes;
  const yLabels = new Map<number, string>();
  let gutter = 0;
  if (axes) {
    yLabels.set(0, fmtY(hi));
    if (height >= 3) yLabels.set(Math.floor((height - 1) / 2), fmtY((lo + hi) * 0.5));
    yLabels.set(height - 1, fmtY(lo));
    for (const lbl of yLabels.values()) gutter = Math.max(gutter, textWidth(lbl));
  }

  const outLines: string[] = [];
  if (options.title) {
    outLines.push(axes ? `${' '.repeat(gutter + 2)}${options.title}` : options.title);
  }

  for (let row = 0; row < height; row++) {
    let plotRow = '';
    let openColor = -1;
    for (let col = 0; col < width; col++) {
      const ci = row * width + col;
      const bits = cells[ci];
      const ch = String.fromCharCode(0x2800 + bits);
      const colOwner = bits > 0 ? owner[ci] : -1;
      if (useAnsi) {
        if (colOwner !== openColor) {
          if (openColor >= 0) plotRow += '\x1b[0m';
          if (colOwner >= 0 && seriesColors[colOwner]) {
            const [r, g, b] = seriesColors[colOwner]!;
            plotRow += `\x1b[38;2;${r};${g};${b}m`;
          }
          openColor = colOwner;
        }
      }
      plotRow += ch;
    }
    if (useAnsi && openColor >= 0) plotRow += '\x1b[0m';

    if (axes) {
      const lbl = yLabels.get(row);
      const prefix = lbl !== undefined ? `${padTo(lbl, gutter, 'right')} ┤` : `${' '.repeat(gutter)} │`;
      outLines.push(`${prefix}${plotRow}`);
    } else {
      outLines.push(plotRow);
    }
  }

  if (axes) {
    outLines.push(`${' '.repeat(gutter)} └${'─'.repeat(width)}`);
  }

  if (options.xLabels && options.xLabels.length > 0) {
    const pad = axes ? ' '.repeat(gutter + 2) : '';
    const labels = options.xLabels;
    if (labels.length === 1) {
      outLines.push(`${pad}${labels[0]}`);
    } else {
      const rowChars = new Array<string>(width).fill(' ');
      let cursor = 0;
      for (let i = 0; i < labels.length; i++) {
        const lbl = labels[i];
        const wLbl = textWidth(lbl);
        const anchor = i === labels.length - 1
          ? Math.max(cursor, width - wLbl)
          : Math.max(cursor, Math.round((i * (width - wLbl)) / (labels.length - 1)));
        if (anchor >= width && i < labels.length - 1) continue;
        let col = anchor;
        for (const g of graphemes(lbl)) {
          const gw = textWidth(g);
          if (col < width) rowChars[col] = g;
          for (let s = 1; s < gw && col + s < width; s++) rowChars[col + s] = '';
          col += gw;
        }
        cursor = col + 1;
      }
      outLines.push(`${pad}${rowChars.join('').replace(/\s+$/, '')}`);
    }
  }

  const showLegend = options.legend ?? list.some(s => !!s.label);
  if (showLegend && list.some(s => !!s.label)) {
    const pad = axes ? ' '.repeat(gutter + 2) : '';
    const parts = list
      .map((s, idx) => {
        if (!s.label) return '';
        const rgb = seriesColors[idx];
        const marker = rgb ? ansiFg(rgb, '●') : '●';
        return `${marker} ${s.label}`;
      })
      .filter(Boolean);
    if (parts.length) outLines.push(`${pad}${parts.join('   ')}`);
  }

  return outLines.join('\n');
}

/**
 * Renders a width-aligned horizontal bar chart with 1/8th-column Unicode precision (`▏▎▍▌▋▊▉█`),
 * CJK/emoji-safe label alignment, optional sorting, and optional ANSI truecolor.
 */
export function barChart(
  items: readonly BarChartItem[] | Record<string, number>,
  options: BarChartOptions = {},
): string {
  const list: BarChartItem[] = Array.isArray(items)
    ? items.map(it => ({ ...it }))
    : Object.entries(items ?? {}).map(([label, value]) => ({ label, value }));
  if (!list.length) return options.title ?? '';

  if (options.sort === 'desc') list.sort((a, b) => (b.value || 0) - (a.value || 0));
  else if (options.sort === 'asc') list.sort((a, b) => (a.value || 0) - (b.value || 0));

  const barWidth = Math.max(1, Math.round(typeof options.width === 'number' && Number.isFinite(options.width) ? options.width : 28));
  const showValues = options.showValues !== false;
  const fmtVal = options.formatValue ?? formatCompact;
  const customBar = options.barChar ? graphemes(options.barChar)[0] : undefined;
  const defaultRgb = parseChartRgb(options.color);

  let maxVal = typeof options.max === 'number' && Number.isFinite(options.max) && options.max > 0 ? options.max : 0;
  if (!maxVal) {
    for (const it of list) {
      if (Number.isFinite(it.value) && it.value > maxVal) maxVal = it.value;
    }
  }
  if (maxVal <= 0) maxVal = 1;

  let labelWidth = 0;
  for (const it of list) labelWidth = Math.max(labelWidth, textWidth(it.label));

  const lines: string[] = [];
  if (options.title) lines.push(options.title);

  for (const it of list) {
    const val = Number.isFinite(it.value) ? Math.max(0, it.value) : 0;
    const ratio = Math.max(0, Math.min(1, val / maxVal));
    let bar: string;
    if (customBar) {
      bar = customBar.repeat(Math.round(ratio * barWidth));
    } else {
      const totalEighths = Math.round(ratio * barWidth * 8);
      const full = Math.floor(totalEighths / 8);
      const rem = totalEighths % 8;
      bar = '█'.repeat(full) + (rem > 0 ? EIGHTHS[rem] : '');
    }
    const rgb = parseChartRgb(it.color) ?? defaultRgb;
    const renderedBar = rgb && bar ? ansiFg(rgb, bar) : bar;
    const labelStr = padTo(it.label, labelWidth, 'left');
    const valStr = showValues ? ` ${fmtVal(it.value)}` : '';
    lines.push(`${labelStr} │ ${renderedBar}${valStr}`);
  }

  return lines.join('\n');
}
