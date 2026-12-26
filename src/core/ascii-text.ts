/**
 * asciiText — pure string output (no canvas required).
 * Converts an image/video/canvas element to a plain-text ASCII string
 * suitable for server-side rendering, clipboard export, or terminal output.
 */
import type { AsciiOptions } from '../types';
import { DEFAULT_OPTIONS } from '../types';
import { imageToAsciiFrame } from './renderer';

/**
 * Convert any image/video/canvas source to a plain multi-line string of ASCII.
 *
 * Distinct from `asciifyText()`, which renders a text string into a large FIGlet-style ASCII banner.
 * Alias: {@link imageToAsciiText}.
 *
 * @example
 * ```ts
 * const text = asciiText(imgEl, { fontSize: 8, colorMode: 'grayscale' });
 * console.log(text);
 * ```
 *
 * On a server, in a worker or at the edge, use `decodeImage` from `asciify-engine/decode` and `toAsciiGrid` with
 * `gridToText` from `asciify-engine/headless` instead: they need no canvas, DOM or native module.
 */
export function asciiText(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  options: Partial<AsciiOptions> = {},
  targetWidth?: number,
  targetHeight?: number,
): string {
  const opts: AsciiOptions = { ...DEFAULT_OPTIONS, ...options };
  const { frame, cols } = imageToAsciiFrame(source, opts, targetWidth, targetHeight);
  if (!frame.length || cols === 0) return '';

  const lines: string[] = [];
  for (const row of frame) {
    lines.push(row.map(cell => cell.char).join(''));
  }
  return lines.join('\n');
}

/**
 * Alias for {@link asciiText}: converts an image, video, or canvas element into a plain multi-line ASCII string.
 *
 * Use `imageToAsciiText()` / `asciiText()` for **image/video-to-ASCII** conversion, and `asciifyText()` for
 * **text-to-banner** FIGlet rendering.
 */
export const imageToAsciiText = asciiText;

/**
 * Convert any source to an ASCII string with ANSI 256-colour escape codes.
 * Works in any terminal that supports ANSI colours.
 *
 * @example
 * ```ts
 * process.stdout.write(asciiTextAnsi(imgEl, { fontSize: 8 }));
 * ```
 */
export function asciiTextAnsi(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  options: Partial<AsciiOptions> = {},
  targetWidth?: number,
  targetHeight?: number,
): string {
  const opts: AsciiOptions = { ...DEFAULT_OPTIONS, ...options };
  const { frame, cols } = imageToAsciiFrame(source, opts, targetWidth, targetHeight);
  if (!frame.length || cols === 0) return '';

  const RESET = '\x1b[0m';
  const lines: string[] = [];

  for (const row of frame) {
    let line = '';
    for (const cell of row) {
      if (cell.char === ' ' || cell.a < 10) {
        line += ' ';
      } else {
        // Truecolor ANSI: \x1b[38;2;R;G;Bm
        line += `\x1b[38;2;${cell.r};${cell.g};${cell.b}m${cell.char}${RESET}`;
      }
    }
    lines.push(line);
  }
  return lines.join('\n');
}
