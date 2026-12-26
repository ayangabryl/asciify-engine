import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { AsciiGrid } from '../headless/grid';
import {
  parseAsciicast,
  replayAsciicast,
  resolveTerminalTheme,
  TERMINAL_THEMES,
  terminalFrameToAsciiGrid,
  terminalFrameToText,
  type TerminalTheme,
} from '../terminal/asciicast';
import { framesToAnimatedSvg } from '../terminal/svg';
import { CliError, type CliFormat, type CliOptions } from './args';
import { writeWrote, type ResolvedCliIo } from './io';

/* Asciinema v2 (.cast) CLI pipeline: file or piped stdin -> animated SVG, GIF/APNG/MP4, text, or grids. */

const MAX_GRID_DIM = 2000;
const capDim = (n: number | null) => (n !== null ? Math.max(1, Math.min(MAX_GRID_DIM, Math.round(n))) : undefined);

/** Resolves the terminal theme from `--theme`, named `--palette`, `--light`/`--dark`, and optional `--background` override. */
export function resolveAsciicastThemes(
  o: Pick<CliOptions, 'theme' | 'palette' | 'background'>,
  light: boolean,
): { svgTheme: TerminalTheme; gridTheme: TerminalTheme; themeName: string } {
  let themeName: string = light ? 'light' : 'dark';
  if (o.theme && Object.prototype.hasOwnProperty.call(TERMINAL_THEMES, o.theme.toLowerCase())) {
    themeName = o.theme.toLowerCase();
  } else if (o.palette && Object.prototype.hasOwnProperty.call(TERMINAL_THEMES, o.palette.trim().toLowerCase())) {
    themeName = o.palette.trim().toLowerCase();
  }
  const base = resolveTerminalTheme(themeName);
  const bg = o.background;
  if (!bg) return { svgTheme: base, gridTheme: base, themeName };
  if (bg === 'transparent') {
    return {
      svgTheme: { ...base, background: 'transparent' },
      gridTheme: base,
      themeName,
    };
  }
  const custom = { ...base, background: bg };
  return { svgTheme: custom, gridTheme: custom, themeName };
}

export interface AsciicastEmitContext {
  o: CliOptions;
  output: string | null;
  format: CliFormat;
  live: boolean;
  light: boolean;
  io: ResolvedCliIo;
  emitGrids: (grids: AsciiGrid[], delays: number[], fps: number, loop: boolean) => Promise<void>;
}

/** Renders parsed asciinema v2 JSONL content using full CLI flags (`--fps`, `--title`, `--font-size`, `--background`, named `TERMINAL_THEMES`). */
export async function renderAsciicast(raw: string, ctx: AsciicastEmitContext): Promise<void> {
  const { o, output, format, live, light, io, emitGrids } = ctx;
  const cast = parseAsciicast(raw);
  const { svgTheme, gridTheme } = resolveAsciicastThemes(o, light);

  const cols = capDim(o.cols ?? o.width);
  const rows = capDim(o.rows ?? o.height);
  const minFrameMs = o.fps !== null ? Math.max(1, Math.round(1000 / o.fps)) : undefined;

  let frames = replayAsciicast(cast, {
    theme: gridTheme,
    ...(cols !== undefined ? { cols } : {}),
    ...(rows !== undefined ? { rows } : {}),
    ...(minFrameMs !== undefined ? { minFrameMs } : {}),
    ...(o.speed !== null ? { speed: o.speed } : {}),
  });

  if (o.frame !== null) {
    if (o.frame >= frames.length) {
      throw new CliError(`--frame ${o.frame}: this recording has ${frames.length} frame${frames.length === 1 ? '' : 's'} (0 to ${frames.length - 1}).`);
    }
    frames = [frames[o.frame]];
  } else if (o.still) {
    frames = [frames[frames.length - 1]];
  } else if (o.frames !== null) {
    frames = frames.slice(0, o.frames);
  }

  const title = o.title ?? cast.header.title;
  const loop = o.loop ?? true;
  const fps = o.fps ?? 15;

  if (format === 'svg') {
    const svg = framesToAnimatedSvg(frames, {
      theme: svgTheme,
      ...(title ? { title } : {}),
      ...(o.fontSize !== null ? { fontSize: o.fontSize } : {}),
      loop,
    });
    if (output) {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, svg);
      writeWrote(io, output, `${frames.length} frame${frames.length === 1 ? '' : 's'} animated SVG`);
    } else {
      io.stdout.write(`${svg}\n`);
    }
    return;
  }

  if (format === 'text' && !live) {
    const text = terminalFrameToText(frames[frames.length - 1]);
    if (output) {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, `${text}\n`);
      writeWrote(io, output, `${frames[frames.length - 1].cols}×${frames[frames.length - 1].rows} final frame`);
    } else {
      io.stdout.write(`${text}\n`);
    }
    return;
  }

  const grids = frames.map(f => terminalFrameToAsciiGrid(f, gridTheme));
  const delays = frames.map(f => Math.max(20, Math.round(f.durationMs)));
  await emitGrids(grids, delays, fps, loop);
}
