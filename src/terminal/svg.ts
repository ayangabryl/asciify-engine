/**
 * Self-contained, zero-JavaScript CSS-animated SVG exporter for terminal frames
 * and asciinema v2 (.cast) recordings. Works in GitHub READMEs, docs and browsers.
 */
import { textWidth } from '../diagram/width';
import {
  TERMINAL_THEMES,
  replayAsciicast,
  resolveTerminalTheme,
  type Asciicast,
  type ReplayAsciicastOptions,
  type TerminalCell,
  type TerminalFrame,
  type TerminalTheme,
} from './asciicast';

export interface AnimatedSvgOptions {
  /** Color theme for background, foreground and 16-color ANSI palette. Default: 'dark'. */
  theme?: TerminalTheme | keyof typeof TERMINAL_THEMES;
  /** Font size in px. Default: 14. */
  fontSize?: number;
  /** Line height multiplier. Default: 1.35. */
  lineHeight?: number;
  /** Font family stack. */
  fontFamily?: string;
  /** Outer padding inside the terminal body in px. Default: 18. */
  padding?: number;
  /** Draw minimal terminal window chrome (traffic-light dots + title bar). Default: true. */
  window?: boolean;
  /** Optional title shown in the window header. */
  title?: string;
  /** Corner radius in px. Default: 10. */
  borderRadius?: number;
  /** Loop animation forever. Default: true. */
  loop?: boolean;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface TextRun {
  col: number;
  text: string;
  fg: string | null;
  bg: string | null;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

function sameStyle(a: TerminalCell, b: TerminalCell): boolean {
  return (
    a.fg === b.fg &&
    a.bg === b.bg &&
    a.bold === b.bold &&
    a.dim === b.dim &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.inverse === b.inverse
  );
}

function rowToRuns(row: readonly TerminalCell[]): TextRun[] {
  const runs: TextRun[] = [];
  let i = 0;
  while (i < row.length) {
    const start = row[i];
    let j = i + 1;
    let text = start.char;
    while (j < row.length && sameStyle(start, row[j])) {
      text += row[j].char;
      j++;
    }
    const hasBg = Boolean(start.bg || start.inverse);
    if (hasBg || text.trim().length > 0) {
      runs.push({
        col: i,
        text: hasBg ? text : text.replace(/\s+$/, ''),
        fg: start.fg,
        bg: start.bg,
        bold: start.bold,
        dim: start.dim,
        italic: start.italic,
        underline: start.underline,
        inverse: start.inverse,
      });
    }
    i = j;
  }
  return runs;
}

/**
 * Render an array of timed `TerminalFrame[]` into a standalone CSS-animated SVG string.
 */
export function framesToAnimatedSvg(frames: readonly TerminalFrame[], options: AnimatedSvgOptions = {}): string {
  if (!frames.length) throw new Error('framesToAnimatedSvg requires at least one frame');

  const theme = resolveTerminalTheme(options.theme);
  const fontSize = Math.max(8, options.fontSize ?? 14);
  const charWidth = +(fontSize * 0.602).toFixed(3);
  const rowHeight = Math.round(fontSize * (options.lineHeight ?? 1.35));
  const padding = Math.max(0, options.padding ?? 18);
  const showWindow = options.window !== false;
  const headerH = showWindow ? 34 : 0;
  const radius = Math.max(0, options.borderRadius ?? 10);
  const fontFamily = options.fontFamily ?? 'SFMono-Regular, Menlo, Consolas, Liberation Mono, monospace';
  const loop = options.loop !== false;

  const cols = Math.max(...frames.map(f => f.cols));
  const rows = Math.max(...frames.map(f => f.rows));
  const width = Math.ceil(cols * charWidth + padding * 2);
  const height = Math.ceil(headerH + rows * rowHeight + padding * 2);

  const totalMs = Math.max(100, frames.reduce((sum, f) => sum + Math.max(20, f.durationMs), 0));
  const totalSec = +(totalMs / 1000).toFixed(3);

  // Build CSS keyframes for each frame (single frame needs no animation).
  const safeCss = (v: string) => v.replace(/</g, '');
  const cssLines: string[] = [
    `.t-txt{font-family:${safeCss(fontFamily)};font-size:${fontSize}px;fill:${safeCss(theme.foreground)};white-space:pre}`,
    `.t-b{font-weight:700}.t-i{font-style:italic}.t-u{text-decoration:underline}.t-d{opacity:.55}`,
  ];

  const animated = frames.length > 1;
  if (animated) {
    let cursor = 0;
    const iter = loop ? 'infinite' : '1 forwards';
    frames.forEach((frame, idx) => {
      const startPct = (cursor / totalMs) * 100;
      const endPct = ((cursor + Math.max(20, frame.durationMs)) / totalMs) * 100;
      cursor += Math.max(20, frame.durationMs);
      const isLast = idx === frames.length - 1;
      const s = startPct.toFixed(3);
      const e = Math.min(100, endPct).toFixed(3);
      const kf = idx === 0
        ? `0%,${e}%{opacity:1}${Math.min(100, +e + 0.001).toFixed(3)}%,100%{opacity:0}`
        : isLast && !loop
          ? `0%,${Math.max(0, +s - 0.001).toFixed(3)}%{opacity:0}${s}%,100%{opacity:1}`
          : `0%,${Math.max(0, +s - 0.001).toFixed(3)}%{opacity:0}${s}%,${e}%{opacity:1}${Math.min(100, +e + 0.001).toFixed(3)}%,100%{opacity:0}`;
      cssLines.push(`@keyframes f${idx}{${kf}}`);
      cssLines.push(`.f${idx}{opacity:0;animation:f${idx} ${totalSec}s step-end ${iter}}`);
    });
    cssLines.push(`@media (prefers-reduced-motion: reduce){.t-f{animation:none;opacity:0}.f${frames.length - 1}{opacity:1}}`);
  }

  const frameGroups = frames.map((frame, idx) => {
    const rects: string[] = [];
    const texts: string[] = [];
    for (let r = 0; r < frame.rows; r++) {
      const runs = rowToRuns(frame.cells[r]);
      if (!runs.length) continue;
      const yTop = headerH + padding + r * rowHeight;
      const yBaseline = +(yTop + fontSize * 0.98).toFixed(2);
      const tspans: string[] = [];
      for (const run of runs) {
        const x = +(padding + run.col * charWidth).toFixed(2);
        const bgColor = run.inverse ? (run.fg ?? theme.foreground) : run.bg;
        const fgColor = run.inverse ? (run.bg ?? theme.background) : run.fg;
        if (bgColor) {
          const w = +(textWidth(run.text) * charWidth).toFixed(2);
          rects.push(`<rect x="${x}" y="${yTop}" width="${w}" height="${rowHeight}" fill="${escapeXml(bgColor)}"/>`);
        }
        if (run.text.trim().length > 0) {
          const classes = [run.bold && 't-b', run.dim && 't-d', run.italic && 't-i', run.underline && 't-u'].filter(Boolean).join(' ');
          const clsAttr = classes ? ` class="${classes}"` : '';
          const fillAttr = fgColor && fgColor !== theme.foreground ? ` fill="${escapeXml(fgColor)}"` : '';
          tspans.push(`<tspan x="${x}"${clsAttr}${fillAttr}>${escapeXml(run.text)}</tspan>`);
        }
      }
      if (tspans.length) {
        texts.push(`<text y="${yBaseline}" class="t-txt" xml:space="preserve">${tspans.join('')}</text>`);
      }
    }
    const cls = animated ? ` class="f${idx} t-f"` : '';
    return `<g${cls}>${rects.join('')}${texts.join('')}</g>`;
  });

  const chrome = showWindow
    ? `<g>` +
      `<circle cx="18" cy="17" r="5" fill="#ff5f56"/>` +
      `<circle cx="34" cy="17" r="5" fill="#ffbd2e"/>` +
      `<circle cx="50" cy="17" r="5" fill="#27c93f"/>` +
      (options.title
        ? `<text x="${Math.round(width / 2)}" y="21" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="${escapeXml(theme.foreground)}" opacity="0.65">${escapeXml(options.title)}</text>`
        : '') +
      `</g>`
    : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"${options.title ? ` aria-label="${escapeXml(options.title)}"` : ''}>`,
    `<style>${cssLines.join('').replace(/</g, '')}</style>`,
    `<rect width="${width}" height="${height}" rx="${radius}" fill="${escapeXml(theme.background)}"/>`,
    chrome,
    ...frameGroups,
    `</svg>`,
  ].join('');
}

/**
 * Convert an asciinema v2 (.cast) recording directly to a standalone CSS-animated SVG.
 */
export function asciicastToSvg(
  input: string | Asciicast,
  options: ReplayAsciicastOptions & AnimatedSvgOptions = {},
): string {
  const cast = typeof input === 'string' ? undefined : input;
  const frames = replayAsciicast(input, options);
  const title = options.title ?? cast?.header.title;
  return framesToAnimatedSvg(frames, { ...options, title });
}
