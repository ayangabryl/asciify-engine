import { existsSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { ditherPixels, encodeGif, encodePng, gridToAnsi, toBlockGrid, type DitherAlgorithm, type Raster } from '../headless';
import {
  ditherPatternCss,
  ditherPatternDataUri,
  ditherPatternSvg,
  type DitherPatternKind,
  type DitherPatternOptions,
} from '../kit/dither-pattern';
import { DITHER_ALGORITHMS } from '../studio/model';
import { CliError } from './args';
import { resolveIo, writeWrote, type CliIo } from './io';
import { openSource } from './media';
import { resolveDitherPalette } from './render';
import { terminalColors, terminalSize } from './terminal';

/* `asciify-engine dither`: pixel OKLab dithering (PNG/GIF/ANSI) & zero-WebGL SVG/CSS dither patterns. */

const PATTERN_KINDS: readonly DitherPatternKind[] = ['bayer4', 'bayer8', 'blue-noise', 'halftone', 'lines', 'dots'];
const PATTERN_FORMATS = ['svg', 'css', 'data-uri', 'json'] as const;
type PatternFormat = (typeof PATTERN_FORMATS)[number];

const COLOR_SPACES = ['oklab', 'rgb', 'luminance'] as const;
type ColorSpace = (typeof COLOR_SPACES)[number];

const PIXEL_FORMATS = ['png', 'gif', 'ansi'] as const;
type PixelFormat = (typeof PIXEL_FORMATS)[number];

const DITHER_ALGO_SET = new Set<string>(DITHER_ALGORITHMS);

export const DITHER_USAGE = [
  'Usage:',
  '  asciify-engine dither <image|gif|-> [options]',
  '  asciify-engine dither pattern [options]',
  '',
  'Pixel dithering options:',
  '  -a, --algorithm <name>       OKLab dither algorithm (default: floyd-steinberg).',
  `                               ${DITHER_ALGORITHMS.filter(a => a !== 'none').join(', ')}.`,
  '  -p, --palette <name|#hex>    Named palette (nord, gameboy, pico8, riso-vermilion...)',
  '                               or comma-separated #hex stops (e.g. #111111,#f4f3ef).',
  '  --color-space <space>        Matching space: oklab (default), rgb, luminance.',
  '  --amount <0-2>               Dither strength (default: 1).',
  '  --threshold <0-1>            Threshold bias for ordered/noise modes (default: 0.5).',
  '  --serpentine                 Enable serpentine error diffusion (default: on).',
  '  --no-serpentine              Disable serpentine scanline alternation.',
  '  --no-linear                  Match in sRGB instead of linear light.',
  '  -w, --width <px>             Resize output width in pixels (preserves aspect).',
  '  -H, --height <px>            Resize output height in pixels.',
  '  --frame <n>                  Single frame index from an animated GIF/APNG.',
  '  --frames <n>                 Maximum frames to process from an animation.',
  '  --no-loop                    Play animated output once instead of looping.',
  '  -f, --format <fmt>           png, gif, or ansi (default: ansi in TTY, png in pipe).',
  '  -o, --output <file>          Output .png, .gif, or .ans file.',
  '',
  'Zero-WebGL pattern options (`asciify-engine dither pattern`):',
  `  --kind <kind>                ${PATTERN_KINDS.join(', ')} (default: bayer8).`,
  '  --ink <color>                Ink color (default: #111110).',
  '  --paper <color|transparent>  Background fill (default: transparent).',
  '  --density <0-1>              Fill density from 0 to 1 (default: 0.35).',
  '  --scale <1-16>               Pixel tile scale in CSS px (default: 2).',
  '  --opacity <0-1>              Ink opacity from 0 to 1 (default: 1).',
  '  --dot-scale <0.2-1.1>        Dot radius factor for halftone/dots (default: 0.85).',
  '  -f, --format <fmt>           svg (default), css, data-uri, or json.',
  '  -o, --output <file>          Write pattern output to a file.',
  '',
  'Examples:',
  '  asciify-engine dither photo.png --algorithm atkinson --palette gameboy -o out.png',
  '  asciify-engine dither anim.gif --algorithm blue-noise --palette "#111,#eee" -o out.gif',
  '  asciify-engine dither pattern --kind bayer8 --ink "#111111" --density 0.4 -o tile.svg',
  '  asciify-engine dither pattern --kind halftone --format css',
  '',
].join('\n');

/** Pure-JS bilinear/area resizer for RGBA pixel buffers (zero dependencies). */
export function resizeRgba(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  if (srcW === dstW && srcH === dstH) return Uint8Array.from(src);
  const out = new Uint8Array(dstW * dstH * 4);
  const sx = srcW / dstW;
  const sy = srcH / dstH;
  for (let y = 0; y < dstH; y++) {
    const y0 = y * sy;
    const y1 = Math.min(srcH, (y + 1) * sy);
    const iy0 = Math.floor(y0);
    const iy1 = Math.min(srcH - 1, Math.floor(Math.max(y0, y1 - 1e-6)));
    for (let x = 0; x < dstW; x++) {
      const x0 = x * sx;
      const x1 = Math.min(srcW, (x + 1) * sx);
      const ix0 = Math.floor(x0);
      const ix1 = Math.min(srcW - 1, Math.floor(Math.max(x0, x1 - 1e-6)));
      let r = 0, g = 0, b = 0, a = 0, area = 0;
      for (let py = iy0; py <= iy1; py++) {
        const wy = Math.min(py + 1, y1) - Math.max(py, y0);
        if (wy <= 0) continue;
        for (let px = ix0; px <= ix1; px++) {
          const wx = Math.min(px + 1, x1) - Math.max(px, x0);
          const w = wx * wy;
          if (w <= 0) continue;
          const idx = (py * srcW + px) * 4;
          r += src[idx] * w;
          g += src[idx + 1] * w;
          b += src[idx + 2] * w;
          a += src[idx + 3] * w;
          area += w;
        }
      }
      const o = (y * dstW + x) * 4;
      if (area > 0) {
        out[o] = Math.round(r / area);
        out[o + 1] = Math.round(g / area);
        out[o + 2] = Math.round(b / area);
        out[o + 3] = Math.round(a / area);
      } else {
        const idx = (Math.min(srcH - 1, Math.floor(y0)) * srcW + Math.min(srcW - 1, Math.floor(x0))) * 4;
        out[o] = src[idx];
        out[o + 1] = src[idx + 1];
        out[o + 2] = src[idx + 2];
        out[o + 3] = src[idx + 3];
      }
    }
  }
  return out;
}

function needVal(args: string[], flag: string): string {
  const next = args.shift();
  if (next === undefined) throw new CliError(`${flag} needs a value.`);
  return next;
}

function needNum(args: string[], flag: string, min: number, max: number): number {
  const raw = needVal(args, flag);
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new CliError(`${flag} takes a number from ${min} to ${max}, not "${raw}".`);
  }
  return n;
}

async function runPatternSubcommand(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let kind: DitherPatternKind = 'bayer8';
  let ink = '#111110';
  let paper = 'transparent';
  let density = 0.35;
  let scale = 2;
  let opacity = 1;
  let dotScale = 0.85;
  let format: PatternFormat | null = null;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DITHER_USAGE); return;
      case '--kind': {
        const k = needVal(args, a).trim().toLowerCase() as DitherPatternKind;
        if (!PATTERN_KINDS.includes(k)) {
          throw new CliError(`--kind is one of ${PATTERN_KINDS.join(', ')}, not "${k}".`);
        }
        kind = k;
        break;
      }
      case '--ink': ink = needVal(args, a).trim(); break;
      case '--paper': case '--bg': case '--background': paper = needVal(args, a).trim(); break;
      case '--density': density = needNum(args, a, 0, 1); break;
      case '--scale': scale = needNum(args, a, 1, 16); break;
      case '--opacity': opacity = needNum(args, a, 0, 1); break;
      case '--dot-scale': dotScale = needNum(args, a, 0.2, 1.1); break;
      case '-f': case '--format': {
        const f = needVal(args, a).trim().toLowerCase() as PatternFormat;
        if (!PATTERN_FORMATS.includes(f)) {
          throw new CliError(`--format is one of ${PATTERN_FORMATS.join(', ')}, not "${f}".`);
        }
        format = f;
        break;
      }
      case '-o': case '--output': output = needVal(args, a); break;
      default:
        throw new CliError(`Unknown option ${a} for dither pattern. Run asciify-engine dither --help.`);
    }
  }

  const opts: DitherPatternOptions = { kind, ink, paper, density, scale, opacity, dotScale };
  const inferredExt = output ? extname(output).toLowerCase() : '';
  const resolvedFormat: PatternFormat = format
    ?? (inferredExt === '.css' ? 'css' : inferredExt === '.json' ? 'json' : 'svg');

  let content: string;
  if (resolvedFormat === 'svg') {
    content = `${ditherPatternSvg(opts)}\n`;
  } else if (resolvedFormat === 'data-uri') {
    content = `${ditherPatternDataUri(opts)}\n`;
  } else if (resolvedFormat === 'css') {
    const style = ditherPatternCss(opts);
    const lines = [
      `background-image: ${style.backgroundImage};`,
      `background-size: ${style.backgroundSize};`,
      `background-repeat: ${style.backgroundRepeat};`,
      `image-rendering: ${style.imageRendering};`,
      ...(style.backgroundColor ? [`background-color: ${style.backgroundColor};`] : []),
    ];
    content = `${lines.join('\n')}\n`;
  } else {
    const svg = ditherPatternSvg(opts);
    const dataUri = ditherPatternDataUri(opts);
    const css = ditherPatternCss(opts);
    content = `${JSON.stringify({ kind, ink, paper, density, scale, opacity, dotScale, svg, dataUri, css }, null, 2)}\n`;
  }

  if (output) {
    const target = resolve(io.cwd, output);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
    writeWrote(io, target, `dither pattern ${kind} (${resolvedFormat})`);
  } else {
    io.stdout.write(content);
  }
}

function inferPixelFormat(output: string | null): PixelFormat | null {
  if (!output) return null;
  const ext = extname(output).toLowerCase();
  if (ext === '.png' || ext === '.apng') return 'png';
  if (ext === '.gif') return 'gif';
  if (ext === '.ans' || ext === '.ansi') return 'ansi';
  return null;
}

export async function runDitherCommand(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  if (rawArgs[0] === '-h' || rawArgs[0] === '--help') {
    io.stdout.write(DITHER_USAGE);
    return;
  }
  const maybePatternFile = resolve(io.cwd, 'pattern');
  if (rawArgs[0] === 'pattern' && !(existsSync(maybePatternFile) && statSync(maybePatternFile).isFile())) {
    await runPatternSubcommand(rawArgs.slice(1), rawIo);
    return;
  }

  const args = [...rawArgs];
  let input: string | null = null;
  let algorithm: DitherAlgorithm = 'floyd-steinberg';
  let paletteRaw: string | null = null;
  let colorSpace: ColorSpace = 'oklab';
  let amount = 1;
  let threshold = 0.5;
  let serpentine = true;
  let linear = true;
  let widthOpt: number | null = null;
  let heightOpt: number | null = null;
  let frameOpt: number | null = null;
  let framesOpt: number | null = null;
  let loopOpt: boolean | null = null;
  let formatOpt: PixelFormat | null = null;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DITHER_USAGE); return;
      case '-a': case '--algorithm': case '--dither': {
        const algo = needVal(args, a).trim().toLowerCase();
        if (!DITHER_ALGO_SET.has(algo)) {
          throw new CliError(`Unknown dither algorithm "${algo}". Valid algorithms: ${DITHER_ALGORITHMS.join(', ')}.`);
        }
        algorithm = algo as DitherAlgorithm;
        break;
      }
      case '-p': case '--palette': paletteRaw = needVal(args, a).trim(); break;
      case '--color-space': {
        const cs = needVal(args, a).trim().toLowerCase() as ColorSpace;
        if (!COLOR_SPACES.includes(cs)) {
          throw new CliError(`--color-space is one of ${COLOR_SPACES.join(', ')}, not "${cs}".`);
        }
        colorSpace = cs;
        break;
      }
      case '--amount': amount = needNum(args, a, 0, 2); break;
      case '--threshold': threshold = needNum(args, a, 0, 1); break;
      case '--serpentine': serpentine = true; break;
      case '--no-serpentine': serpentine = false; break;
      case '--linear': linear = true; break;
      case '--no-linear': linear = false; break;
      case '-w': case '--width': widthOpt = Math.round(needNum(args, a, 1, 8192)); break;
      case '-H': case '--height': heightOpt = Math.round(needNum(args, a, 1, 8192)); break;
      case '--frame': frameOpt = Math.round(needNum(args, a, 0, 1e7)); break;
      case '--frames': framesOpt = Math.round(needNum(args, a, 1, 10000)); break;
      case '--loop': loopOpt = true; break;
      case '--no-loop': case '--once': loopOpt = false; break;
      case '-f': case '--format': {
        const f = needVal(args, a).trim().toLowerCase() as PixelFormat;
        if (!PIXEL_FORMATS.includes(f)) {
          throw new CliError(`--format is one of ${PIXEL_FORMATS.join(', ')}, not "${f}".`);
        }
        formatOpt = f;
        break;
      }
      case '-o': case '--output': output = needVal(args, a); break;
      case '-':
        if (input) throw new CliError('Pass a single image or GIF input to `dither`.');
        input = '-';
        break;
      default:
        if (a.startsWith('-') && a.length > 1) {
          throw new CliError(`Unknown option ${a} for dither. Run asciify-engine dither --help.`);
        }
        if (input) throw new CliError(`Unexpected extra argument "${a}" for dither.`);
        input = a;
    }
  }

  if (!input) {
    if (!io.stdin.isTTY) input = '-';
    else throw new CliError('Usage: asciify-engine dither <image|gif|-> [options], or `asciify-engine dither pattern [options]`.');
  }

  const resolvedInput = input === '-' || /^https?:\/\//i.test(input) ? input : resolve(io.cwd, input);
  const resolvedPalette = resolveDitherPalette(paletteRaw);
  if (paletteRaw && paletteRaw.toLowerCase() !== 'original' && resolvedPalette.palette === 'original' && resolvedPalette.colors.length === 0) {
    throw new CliError(`Unknown palette "${paletteRaw}". Pass a named palette (see \`asciify-engine list palettes\`) or comma-separated #hex colors.`);
  }

  const inferred = inferPixelFormat(output);
  if (output && !formatOpt && !inferred) {
    throw new CliError(`Cannot tell what to write from ${output}: use .png, .gif, or .ans, or pass --format.`);
  }
  const format: PixelFormat = formatOpt ?? inferred ?? (io.stdout.isTTY && !output ? 'ansi' : 'png');

  const maxFrames = Math.max(framesOpt ?? 0, (frameOpt ?? 0) + 1, 500);
  const src = await openSource(resolvedInput, { webcam: false, maxFrames, stdin: io.stdin });
  if (src.kind !== 'image') {
    throw new CliError(`\`dither\` expects a raster image or GIF input, not ${src.kind}.`);
  }

  if (frameOpt !== null && frameOpt >= src.frames.length) {
    throw new CliError(`--frame ${frameOpt}: there ${src.frames.length === 1 ? 'is 1 frame' : `are ${src.frames.length} frames`} (0 to ${src.frames.length - 1}).`);
  }
  const picked = frameOpt !== null
    ? [src.frames[frameOpt]]
    : src.frames.slice(0, framesOpt ?? src.frames.length);

  const srcW = picked[0].width;
  const srcH = picked[0].height;
  let dstW = srcW;
  let dstH = srcH;
  if (widthOpt && heightOpt) {
    dstW = widthOpt;
    dstH = heightOpt;
  } else if (widthOpt) {
    dstW = widthOpt;
    dstH = Math.max(1, Math.round((srcH * widthOpt) / srcW));
  } else if (heightOpt) {
    dstH = heightOpt;
    dstW = Math.max(1, Math.round((srcW * heightOpt) / srcH));
  }

  const rasters: Raster[] = [];
  const delays: number[] = [];
  for (let i = 0; i < picked.length; i++) {
    const f = picked[i];
    const base = dstW === f.width && dstH === f.height ? Uint8Array.from(f.data) : resizeRgba(f.data, f.width, f.height, dstW, dstH);
    const clamped = new Uint8ClampedArray(base.buffer, base.byteOffset, base.byteLength);
    ditherPixels(clamped, dstW, dstH, {
      algorithm,
      palette: resolvedPalette.palette,
      colors: resolvedPalette.colors,
      colorSpace,
      amount,
      threshold,
      serpentine,
      linear,
    }, i * 0.05);
    rasters.push({ data: new Uint8Array(clamped.buffer, clamped.byteOffset, clamped.byteLength), width: dstW, height: dstH });
    delays.push(f.delay || 100);
  }

  const loop = loopOpt ?? (src.loop !== 1);

  if (format === 'ansi') {
    const term = terminalSize(io.stdout as NodeJS.WriteStream);
    const maxCols = Math.max(4, Math.min(dstW, term.columns));
    const maxRows = Math.max(2, term.rows - 2);
    let cols = maxCols;
    let rows = Math.max(1, Math.round((cols * (dstH / dstW)) / 2));
    if (rows > maxRows) {
      rows = maxRows;
      cols = Math.max(1, Math.min(maxCols, Math.round((rows * 2) / (dstH / dstW))));
    }
    const grid = toBlockGrid(
      { data: rasters[0].data, width: dstW, height: dstH, channels: 4 },
      { columns: cols, rows, mode: 'half', color: true, background: 'dark', dither: false },
    );
    const depth = terminalColors(io.stdout as NodeJS.WriteStream) || 'truecolor';
    const ansi = `${gridToAnsi(grid, { color: depth })}\n`;
    if (output) {
      const target = resolve(io.cwd, output);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, ansi, 'utf8');
      writeWrote(io, target, `${algorithm} ${dstW}×${dstH} ANSI preview`);
    } else {
      io.stdout.write(ansi);
    }
    return;
  }

  const bytes = format === 'png'
    ? encodePng(rasters, delays, loop)
    : await encodeGif(rasters, delays, loop);

  if (output) {
    const target = resolve(io.cwd, output);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    writeWrote(io, target, `${algorithm} ${dstW}×${dstH} px${rasters.length > 1 ? `, ${rasters.length} frames` : ''}`);
  } else if (io.stdout.isTTY) {
    throw new CliError(`A ${format.toUpperCase()} is not for the terminal: write it with -o out.${format}, omit --format for an ANSI preview, or pipe it.`);
  } else {
    io.stdout.write(bytes);
  }
}
