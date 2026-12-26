import { existsSync, statSync } from 'node:fs';
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_GAMMA, modelPixelSize } from './model/ascii';
import { renderModel, type ModelRenderOptions } from './model/render';
import type { AsciiModel } from './model/types';
import type { AsciiGrid } from './headless/grid';
import { CliError, formatOf, parseArgs, type CliFormat, type CliOptions } from './cli/args';
import { helpText } from './cli/help';
import { splash } from './cli/splash';
import { styleFor } from './cli/style';
import { openSource, videoFrames, type Picture, type Source } from './cli/media';
import { formatGrids, inkGrid, pixelsPerCell, shapePicture, toGrid, trimRows, type GridSettings, type Rgb, type WriteSettings } from './cli/render';
import { gridsToModule, moduleKind } from './cli/module';
import { relief } from './cli/relief';
import { resolveCharset } from './studio/characters';
import { encodeGif, encodePng, rasterize, rgbOf, type Raster } from './cli/raster';
import { encodeVideo } from './cli/video';
import { BACKGROUND_FRAME_PRESETS, renderBackgroundFrame, type BackgroundFrameFinish } from './headless/frame-render';
import type { DitherAlgorithm } from './studio/model';
import { Player, terminalBackground, terminalColors, terminalIsLight, terminalSize, wait } from './cli/terminal';
import { BANNER_FONTS, figletBanner } from './cli/banner';
import { serveMcp } from './cli/mcp';
import { fixDiagram } from './diagram/fix';
import { parseAsciicast, replayAsciicast, terminalFrameToAsciiGrid, terminalFrameToText } from './terminal/asciicast';
import { framesToAnimatedSvg } from './terminal/svg';
import { encodeProceduralField } from './headless/procedural-codec';

/* asciify-engine on the command line: see `asciify-engine --help`. */

const out = process.stdout, err = process.stderr;
const say = styleFor(err);
/** The terminal's own background where it reported it; otherwise COLORFGBG decides. */
let terminalLight: boolean | null = null;

/** A remark on standard error: quiet in a terminal, plain elsewhere. */
function note(text: string) { err.write(`${say.dim(text)}\n`); }

/** What was written, with its size on disk. */
function wrote(file: string, details: string) {
  const bytes = statSync(file).size;
  const size = bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
  err.write(say.on ? `${say.bold('Wrote')} ${file}  ${say.dim(`${details} · ${size}`)}\n` : `Wrote ${file} (${details}).\n`);
}
const isBlock = (mode: string) => mode === 'braille' || mode === 'half' || mode === 'quad' || mode === 'sextant' || mode === 'octant';

const RASTER = new Set<CliFormat>(['png', 'gif', 'mp4', 'webm']);
const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

/** This run's command, quoted for a shell. */
function commandLine() {
  return ['asciify-engine', ...process.argv.slice(2).map(arg => (/^[\w@%+=:,./{}-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`))].join(' ');
}

interface Plan {
  o: CliOptions;
  /** The file this input goes to, or null for standard output. */
  output: string | null;
  format: CliFormat;
  /** Drawing in place in this terminal, as an animation or a 3D view. */
  live: boolean;
  /** stdout is a terminal (for sizing). */
  tty: boolean;
  color: boolean;
  depth: 'truecolor' | '256';
  light: boolean;
  cellAspect: number;
  /** --ink with several colours, when colour is on. */
  ramp: Rgb[] | null;
  /** --ink for a writer with no ink of its own: ANSI where colour shows, and a module. */
  ink: Rgb | null;
}

const MAX_GRID_DIM = 2000;
const capGridDim = (n: number | null) => (n !== null ? Math.max(1, Math.min(MAX_GRID_DIM, Math.round(n))) : null);

function plan(o: CliOptions, output: string | null, several = false): Plan {
  if (output && !o.format && !formatOf(output)) throw new CliError(`Cannot tell what to write from ${basename(output)}: use .txt, .ans, .svg, .html, .json, .png, .gif, .mp4, .webm or .mjs, or --format.`);
  const tty = !!out.isTTY && !output;
  const format = o.format ?? (output ? formatOf(output)! : out.isTTY ? 'ansi' : 'text');
  if (format === 'raw-rgba') {
    throw new CliError('--format raw-rgba is only supported with `asciify-engine bg <preset>`.');
  }
  const terminal = terminalColors();
  // --ink and --dark-ink ask for one colour: the picture's own are off unless --color says otherwise.
  const oneInk = !!(o.ink || o.darkInk);
  const shows = format === 'ansi' ? (output ? true : terminal !== false) : format !== 'text';
  const color = o.color ?? (oneInk ? false : shows);
  const rgb = (hex: string) => rgbOf(hex) as unknown as Rgb;
  const ramp = o.ramp && color ? o.ramp.map(rgb) : null;
  const ink = o.ink && !color && o.color !== false && shows && (format === 'ansi' || format === 'module') ? rgb(o.ink) : null;
  const depth = o.colorDepth ?? (format === 'ansi' && terminal ? terminal : 'truecolor');
  const light = o.light ?? (tty ? terminalLight ?? terminalIsLight() : false);
  const markup = format === 'svg' || format === 'html' || format === 'json';
  const cellAspect = o.cellAspect ?? (markup && !isBlock(o.mode) ? 1.93 : 2);
  // Playing in place is for a plain run in a terminal: a named format prints once and exits.
  return { o, output, format, live: tty && !o.format && !o.still && !several, tty, color, depth, light, cellAspect, ramp, ink };
}

/** The grid's size for a picture of `width` × `height`: as asked, or filling the terminal, or 80 / 100 columns. */
function gridSize(p: Plan, width: number, height: number, reserve = 0): { columns: number; rows: number } {
  const { o, cellAspect } = p, aspect = height / width;
  const reqW = capGridDim(o.cols ?? o.width), reqH = capGridDim(o.rows ?? o.height);
  if (reqW && reqH) return { columns: reqW, rows: reqH };
  if (reqW) return { columns: reqW, rows: Math.min(MAX_GRID_DIM, Math.max(1, Math.round((reqW * aspect) / cellAspect))) };
  if (reqH) return { columns: Math.min(MAX_GRID_DIM, Math.max(1, Math.round((reqH * cellAspect) / aspect))), rows: reqH };
  // A splash for another command: narrow enough for any terminal.
  if (p.format === 'module') return { columns: 48, rows: Math.max(1, Math.round((48 * aspect) / cellAspect)) };
  if (!p.tty) {
    const columns = p.format === 'text' || p.format === 'ansi' ? 80 : 100;
    return { columns, rows: Math.max(1, Math.round((columns * aspect) / cellAspect)) };
  }
  const term = terminalSize();
  let columns = term.columns, rows = Math.max(1, Math.round((columns * aspect) / cellAspect));
  const room = Math.max(4, term.rows - 1 - reserve);
  if (rows > room) { rows = room; columns = Math.max(1, Math.min(term.columns, Math.round((rows * cellAspect) / aspect))); }
  return { columns, rows };
}

function settings(p: Plan, columns: number, rows: number, extra: Partial<GridSettings> = {}): GridSettings {
  const { o } = p;
  return {
    columns, rows, mode: o.mode, cellAspect: p.cellAspect, charset: charsetOf(o.charset), color: p.color, light: p.light, dither: o.dither, palette: o.palette,
    contrast: o.contrast, brightness: o.brightness, gamma: o.gamma, invert: o.invert, net: o.net, auto: o.auto, threshold: o.threshold, ramp: p.ramp, ink: p.ink, ...extra,
  };
}

/** -c: the characters given, or any of the 31 canonical named sets (standard, detailed, letters, blocks, kanji …). */
function charsetOf(charset: string | null) {
  return charset ? (resolveCharset(charset) ?? charset) : null;
}

function writeSettings(p: Plan, fps: number, loop: boolean): WriteSettings {
  const { o } = p;
  return {
    colorDepth: p.depth, color: p.color, inked: !!p.ink, fps, loop,
    ...(o.fontSize ? { fontSize: o.fontSize } : {}), ...(o.title ? { title: o.title } : {}), ...(o.background && o.background !== 'transparent' ? { background: o.background } : {}),
    ...(o.ink ? { ink: o.ink } : {}), ...(o.darkInk ? { dark: { ink: o.darkInk } } : {}),
  };
}

/** Lines moved to the middle of the terminal. */
function centred(text: string, columns: number) {
  const pad = Math.max(0, Math.floor((terminalSize().columns - columns) / 2));
  return pad ? text.split('\n').map(line => ' '.repeat(pad) + line).join('\n') : text;
}

async function emit(p: Plan, grids: AsciiGrid[], delays: number[], fps: number, loop: boolean) {
  // A module is a splash: the empty rows above and below are left out.
  if (p.format === 'module') grids = trimRows(grids);
  const { o, output } = p, size = `${grids[0].columns}×${grids[0].rows}${grids.length > 1 ? `, ${grids.length} frames` : ''}`;
  if (output) await mkdir(dirname(output), { recursive: true });
  if (RASTER.has(p.format)) {
    // A picture: the cells drawn in DejaVu Sans Mono's shapes and exact blocks, over a ground.
    const ground = o.background === 'transparent' ? null : rgbOf(o.background ?? (p.light ? '#ffffff' : '#000000'));
    const frames = grids.map(grid => rasterize(grid, { size: o.fontSize ?? 20, ink: rgbOf(o.ink ?? (p.light ? '#111111' : '#eeeeee')), background: ground, color: p.color }));
    const pixels = `${frames[0].width}×${frames[0].height} px`;
    if (p.format === 'mp4' || p.format === 'webm') {
      if (!output) throw new CliError(`Video needs a file: -o art.${p.format}.`);
      await encodeVideo(frames, Math.max(1, Math.min(60, fps)), output, p.format);
    } else {
      const bytes = p.format === 'png' ? encodePng(frames, delays, loop) : await encodeGif(frames, delays, loop);
      if (output) await writeFile(output, bytes);
      else if (out.isTTY) throw new CliError(`A ${p.format.toUpperCase()} is not for the terminal: write it to a file with -o art.${p.format}, or pipe it.`);
      else out.write(bytes);
    }
    if (output) wrote(output, `${size}, ${pixels}`);
    return;
  }
  const text = p.format === 'module'
    ? gridsToModule(grids, delays, moduleKind(output), { version: VERSION, command: commandLine() })
    : formatGrids(grids, delays, p.format, writeSettings(p, fps, loop));
  if (output) {
    await writeFile(output, text);
    wrote(output, size);
  } else out.write(text);
}

// Pictures: one frame, or an animation (GIF, APNG, WebP through sharp).
async function pictures(p: Plan, all: Picture[], loopCount: number) {
  const { o } = p;
  if (o.frame !== null && o.frame >= all.length) throw new CliError(`--frame ${o.frame}: there ${all.length === 1 ? 'is one frame' : `are ${all.length} frames`} (0 to ${all.length - 1}).`);
  const picked = o.frame !== null ? [all[o.frame]] : all;
  const frames = picked.map(frame => shapePicture(frame, o.crop, o.flip)).map(frame => (o.relief ? relief(frame, p.light) : frame));
  const { columns, rows } = gridSize(p, frames[0].width, frames[0].height);
  const animated = frames.length > 1 && !o.still;
  if (!animated) { await emit(p, [toGrid(frames[0], settings(p, columns, rows))], [0], 12, true); return; }
  const loop = o.loop ?? (loopCount !== 1);
  const steady = settings(p, columns, rows, { dither: o.dither ?? 'ordered' });
  if (!p.live) {
    if (!p.output && !o.frames && !RASTER.has(p.format)) {
      note('An animation: writing its first frame. Use -o file.svg (or .gif, .json) for every frame, --frame N for another one, or --frames N.');
      await emit(p, [toGrid(frames[0], settings(p, columns, rows))], [0], 12, true);
      return;
    }
    const chosen = frames.slice(0, o.frames ?? frames.length), grids: AsciiGrid[] = [];
    for (const frame of chosen) grids.push(toGrid(frame, steady, grids[grids.length - 1] ?? null));
    await emit(p, grids, chosen.map(f => f.delay || 100), o.fps ?? 12, loop);
    return;
  }
  // In the terminal: converted as they come up, kept for the next loop.
  const cache: string[] = [];
  let previous: AsciiGrid | null = null;
  const player = new Player({ resize: () => { cache.length = 0; } });
  for (let pass = 0; !player.isClosed && (pass === 0 || loop); pass++) {
    for (let i = 0; i < frames.length && !player.isClosed; i++) {
      const start = performance.now();
      if (!cache[i]) {
        const size = gridSize(p, frames[0].width, frames[0].height);
        const grid = toGrid(frames[i], { ...steady, ...size }, previous);
        previous = grid;
        cache[i] = formatGrids([grid], [0], 'ansi', writeSettings(p, 12, loop)).replace(/\n$/, '');
      }
      player.draw(centred(cache[i], gridSize(p, frames[0].width, frames[0].height).columns));
      await wait(player, Math.max(0, (frames[i].delay || 100) - (performance.now() - start)));
      while (player.isPaused && !player.isClosed) await wait(player, 50);
    }
  }
  player.close();
}

// Video and the camera, through ffmpeg.
async function movie(p: Plan, source: Extract<Source, { kind: 'video' }>) {
  const { o } = p;
  // Crop and flip happen in ffmpeg, at the video's full size, before it is scaled down.
  let width = source.width, height = source.height, crop: [number, number, number, number] | null = null;
  if (o.crop) {
    let [x, y, w, h] = o.crop;
    if (o.crop.every(n => n <= 1)) { x *= width; y *= height; w *= width; h *= height; }
    x = Math.max(0, Math.min(width - 2, Math.round(x))); y = Math.max(0, Math.min(height - 2, Math.round(y)));
    w = Math.max(2, Math.min(width - x, Math.round(w))); h = Math.max(2, Math.min(height - y, Math.round(h)));
    crop = [x, y, w, h]; width = w; height = h;
  }
  const filters = [...(crop ? [`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`] : []), ...(o.flip === 'h' || o.flip === 'hv' ? ['hflip'] : []), ...(o.flip === 'v' || o.flip === 'hv' ? ['vflip'] : [])];
  const { columns, rows } = gridSize(p, width, height);
  const [pw, ph] = pixelsPerCell(o.mode, p.cellAspect);
  const w = Math.min(width, columns * pw) & ~1 || 2, h = Math.min(height, rows * ph) & ~1 || 2;
  const steady = settings(p, columns, rows, { dither: o.dither ?? 'ordered' });
  // --frame n is the frame n frames in (at the video's own rate), on its own.
  const seek = (o.start ?? 0) + (o.frame !== null ? o.frame / source.fps : 0);
  if (!p.live) {
    const one = o.still || o.frame !== null || (!p.output && !o.frames);
    const fps = o.fps ?? Math.min(12, source.fps), limit = one ? 1 : o.frames ?? 48;
    const stream = videoFrames(source, w, h, { fps, limit, start: seek, filters });
    const grids: AsciiGrid[] = [];
    for await (const data of stream.frames) {
      grids.push(toGrid({ data, width: w, height: h }, steady, grids[grids.length - 1] ?? null));
      if (grids.length >= limit) { stream.stop(); break; }
    }
    if (!grids.length) throw new CliError(`No frames came out of ${source.name}.`);
    await emit(p, grids, grids.map(() => 1000 / fps), fps, o.loop ?? true);
    return;
  }
  const fps = Math.min(o.fps ?? source.fps, 30), step = 1000 / fps;
  const player = new Player({});
  const stream = videoFrames(source, w, h, { fps, loop: o.loop ?? false, start: seek, filters });
  void player.done.then(() => stream.stop());
  let previous: AsciiGrid | null = null, shown = 0, start = performance.now();
  for await (const data of stream.frames) {
    if (player.isClosed) break;
    // Paused: the clock stops too, so playing on does not skip ahead.
    if (player.isPaused) { const held = performance.now(); while (player.isPaused && !player.isClosed) await wait(player, 50); start += performance.now() - held; }
    const due = start + shown * step;
    shown++;
    // Behind: drop this frame rather than fall further behind.
    if (!source.live && performance.now() > due + step) continue;
    const grid = toGrid({ data, width: w, height: h }, steady, previous);
    previous = grid;
    player.draw(centred(formatGrids([grid], [0], 'ansi', writeSettings(p, fps, false)).replace(/\n$/, ''), columns));
    if (!source.live) await wait(player, due + step - performance.now());
  }
  stream.stop();
  player.close();
}

// 3D models: a still view, a turn written to a file, or a live view to turn with the mouse.
async function model(p: Plan, model: AsciiModel, name: string) {
  const { o } = p;
  // A model with no colours of its own draws in grey: colour output would only repeat the shading, at many times the size.
  const grey = (c: readonly number[]) => Math.abs(c[0] - c[1]) < 0.02 && Math.abs(c[1] - c[2]) < 0.02;
  const colourful = !!o.paint || !!model.colors || model.materials.some(m => !!m.texture?.image || !grey(m.color));
  if (o.color === null && !colourful && !p.ramp) p = { ...p, color: false };
  if (o.crop || o.flip) note('--crop and --flip are for pictures and video; a model turns with --yaw and --pitch instead.');
  const view = (): ModelRenderOptions => ({
    width: 1, height: 1, yaw: o.yaw ?? 30, pitch: o.pitch ?? 20, zoom: o.zoom ?? 1, ...(o.fov !== null ? { fov: o.fov } : {}),
    ...(o.up ? { up: o.up } : {}), ...(o.shade ? { shading: o.shade } : {}), ...(o.paint ? { paint: o.paint } : {}),
    ...(o.outline !== null ? { outline: o.outline } : {}),
  });
  const gridFor = (columns: number, rows: number, options: ModelRenderOptions, previous: AsciiGrid | null, dither?: 'ordered') => {
    const [width, height, pixelAspect] = modelPixelSize(columns, rows, p.cellAspect, o.mode);
    const pixels = renderModel(model, { ...options, width, height, pixelAspect, background: null });
    return toGrid(pixels, settings(p, columns, rows, { gamma: o.gamma ?? (isBlock(o.mode) ? null : MODEL_GAMMA), ...(dither && o.dither === null ? { dither } : {}) }), previous);
  };
  const square = (reserve = 0) => gridSize(p, 1, 1, reserve);
  if (!p.live) {
    const { columns, rows } = square();
    const spin = o.spin;
    if (!spin || o.still || (!p.output && !RASTER.has(p.format))) {
      if (spin && !p.output && !o.still) note('A turning model needs a file to go to (-o turn.svg) or a terminal.');
      await emit(p, trimRows([gridFor(columns, rows, view(), null)]), [0], 12, true);
      return;
    }
    const frames = o.frames ?? 36, fps = o.fps ?? 12, grids: AsciiGrid[] = [];
    for (let i = 0; i < frames; i++) grids.push(gridFor(columns, rows, { ...view(), yaw: (o.yaw ?? 30) + (Math.sign(spin) * 360 * i) / frames }, grids[i - 1] ?? null, 'ordered'));
    await emit(p, trimRows(grids), grids.map(() => 1000 / fps), fps, o.loop ?? true);
    return;
  }
  // Live: turned by time, the mouse and the keys; drawn only when something moved.
  const start = view();
  let yaw = start.yaw!, pitch = start.pitch!, zoom = start.zoom!, spin = o.spin ?? 30, dirty = true;
  let size = square(1), previous: AsciiGrid | null = null;
  const triangles = model.indices.length / 3, points = model.positions.length / 3;
  const label = `${name.split(/[\\/]/).pop()} · ${triangles ? `${triangles.toLocaleString('en')} triangles` : `${points.toLocaleString('en')} points`} · drag or arrows to turn, +/- zoom, space pause, q quit`;
  const player = new Player({
    turn: (dx, dy) => { yaw += dx; pitch = Math.max(-89, Math.min(89, pitch + dy)); dirty = true; },
    zoom: f => { zoom = Math.max(0.2, Math.min(20, zoom * f)); dirty = true; },
    reset: () => { yaw = start.yaw!; pitch = start.pitch!; zoom = start.zoom!; dirty = true; },
    pause: () => { dirty = true; },
    resize: () => { size = square(1); previous = null; dirty = true; },
  }, true);
  const fps = Math.min(o.fps ?? 30, 60), step = 1000 / fps;
  let last = performance.now();
  while (!player.isClosed) {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (!player.isPaused && spin) { yaw += spin * dt; dirty = true; }
    if (dirty) {
      dirty = false;
      const grid = gridFor(size.columns, size.rows, { ...start, yaw, pitch, zoom }, previous, 'ordered');
      previous = grid;
      const status = `\x1b[2m${label.slice(0, terminalSize().columns - 1)}\x1b[22m`;
      player.draw(`${centred(formatGrids([grid], [0], 'ansi', writeSettings(p, fps, true)).replace(/\n$/, ''), size.columns)}\n${status}`);
    }
    // Still and paused: wait for input rather than drawing the same frame again.
    await wait(player, (!spin || player.isPaused) && !dirty ? 50 : Math.max(1, step - (performance.now() - now)));
  }
  player.close();
}

// A banner in a figlet font, as text or any of the other formats.
async function banner(p: Plan, text: string) {
  const art = await figletBanner(text, p.o.font ?? 'Standard', capGridDim(p.o.cols ?? p.o.width) ?? (p.tty ? terminalSize().columns : 100));
  if (art === null) throw new CliError(`No figlet font called "${p.o.font}" comes with the engine. It has ${BANNER_FONTS.join(', ')}. For any other figlet font, install figlet beside it (npm i figlet).`);
  const lines = art.replace(/\s+$/, '').split('\n');
  const columns = Math.max(1, ...lines.map(line => line.length));
  let grid: AsciiGrid = { columns, rows: lines.length, lines: lines.map(line => line.padEnd(columns, ' ')), colors: null, background: p.light ? 'light' : 'dark', cellAspect: p.cellAspect };
  // A banner has no picture to take colours from: a ramp runs across it, left to right.
  if (p.ramp) grid = inkGrid(grid, p.ramp);
  else if (p.ink) grid = inkGrid(grid, [p.ink]);
  await emit({ ...p, color: !!p.ramp }, [grid], [0], 12, true);
}

/** Where one of several inputs goes: the pattern with {name} filled in, or a file in the folder named. */
function outputFor(pattern: string, input: string, format: CliFormat): string {
  const name = input === '-' ? 'stdin' : basename(input).replace(/\.[^.]+$/, '') || 'art';
  if (pattern.includes('{name}')) return pattern.split('{name}').join(name);
  if (pattern.endsWith('/') || (existsSync(pattern) && statSync(pattern).isDirectory())) return join(pattern, `${name}.${format === 'text' ? 'txt' : format === 'ansi' ? 'ans' : format === 'module' ? 'mjs' : format}`);
  throw new CliError(`With several inputs, -o needs {name} in it or a folder: -o 'ascii/{name}.svg' or -o ascii/.`);
}

/** An asciinema v2 (.cast) recording → animated SVG, GIF/APNG/video, plain text or live terminal replay. */
async function asciicast(p: Plan, input: string) {
  if (!existsSync(input)) throw new CliError(`No such file: ${input}`);
  const raw = await readFile(input, 'utf8');
  const cast = parseAsciicast(raw);
  const theme = p.light ? 'light' : 'dark';
  const frames = replayAsciicast(cast, { theme, cols: capGridDim(p.o.cols ?? p.o.width) ?? undefined, rows: capGridDim(p.o.rows ?? p.o.height) ?? undefined });

  if (p.format === 'svg') {
    const svg = framesToAnimatedSvg(frames, { theme, title: cast.header.title });
    if (p.output) {
      await mkdir(dirname(p.output), { recursive: true });
      await writeFile(p.output, svg);
      wrote(p.output, `${frames.length} frame${frames.length === 1 ? '' : 's'} animated SVG`);
    } else {
      out.write(`${svg}\n`);
    }
    return;
  }

  if (p.format === 'text' && !p.live) {
    const text = terminalFrameToText(frames[frames.length - 1]);
    if (p.output) {
      await mkdir(dirname(p.output), { recursive: true });
      await writeFile(p.output, `${text}\n`);
      wrote(p.output, `${frames[frames.length - 1].cols}×${frames[frames.length - 1].rows} final frame`);
    } else {
      out.write(`${text}\n`);
    }
    return;
  }

  const grids = frames.map(f => terminalFrameToAsciiGrid(f, theme));
  const delays = frames.map(f => f.durationMs);
  await emit({ ...p, color: true }, grids, delays, 15, true);
}

async function one(o: CliOptions, input: string, output: string | null, several: boolean) {
  const p = plan(o, output, several);
  if (input !== '-' && extname(input).toLowerCase() === '.cast') {
    await asciicast(p, input);
    return;
  }
  if (isBlock(o.mode) && o.charset) note(`--charset is for shape and tone modes; ${o.mode} draws its own characters.`);
  const source = await openSource(input, { webcam: o.webcam, maxFrames: Math.max(o.frames ?? 0, (o.frame ?? 0) + 1, 500) });
  if (source.kind === 'image') await pictures(p, source.frames, source.loop);
  else if (source.kind === 'video') await movie(p, source);
  else await model(p, source.model, source.name);
}

/** The agent skill that ships in the package, its links made absolute so an agent can open the references from anywhere. */
async function skill() {
  const folder = fileURLToPath(new URL('../skills/asciify-engine/', import.meta.url));
  const text = await readFile(join(folder, 'SKILL.md'), 'utf8').catch(() => null);
  if (text === null) throw new CliError(`The skill is not in this install (${folder}). Read it at https://asciify.org/skill.`);
  return text.replace(/\]\((?!https?:|#|\/)([^)]+)\)/g, (_, link: string) => `](${join(folder, link)})`);
}

/** --fix: a box-drawing diagram from a file or standard input, lined up, to standard output or -o. */
async function fix(o: CliOptions) {
  const input = o.inputs[0] ?? '-';
  if (input === '-' && process.stdin.isTTY) throw new CliError('--fix reads a diagram from a file or standard input: asciify-engine --fix diagram.txt, or pbpaste | asciify-engine --fix.');
  let source: string;
  if (input === '-') { const chunks: Buffer[] = []; for await (const chunk of process.stdin) chunks.push(chunk as Buffer); source = Buffer.concat(chunks).toString('utf8'); }
  else { if (!existsSync(input)) throw new CliError(`No such file: ${input}`); source = await readFile(input, 'utf8'); }
  const { text, changed, boxes } = fixDiagram(source.replace(/\n$/, ''));
  if (o.output) { await mkdir(dirname(o.output), { recursive: true }); await writeFile(o.output, `${text}\n`); wrote(o.output, `${changed} line${changed === 1 ? '' : 's'} lined up`); }
  else out.write(`${text}\n`);
  if (!o.output) note(boxes ? `${changed} line${changed === 1 ? '' : 's'} lined up in ${boxes} box${boxes === 1 ? '' : 'es'}.` : 'No boxes or tables found; the text is unchanged.');
}

/** Run on its own in a terminal: the mark, and how to start. */
async function welcome() {
  const style = styleFor(out), { columns, rows } = terminalSize();
  const ground = process.env.COLORFGBG ? (terminalIsLight() ? 'light' : 'dark') : await terminalBackground();
  await splash(out, { columns, rows, style, depth: style.on ? terminalColors() : false, light: ground && ground === 'light', motion: style.on });
}

const BG_PRESET_MAP = new Map<string, string>();
for (const id of BACKGROUND_FRAME_PRESETS) {
  BG_PRESET_MAP.set(id, id);
  BG_PRESET_MAP.set(id.toLowerCase(), id);
  BG_PRESET_MAP.set(id.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(), id);
  BG_PRESET_MAP.set(id.toLowerCase().replace(/[\s_-]+/g, ''), id);
}
BG_PRESET_MAP.set('field', 'wordField');
BG_PRESET_MAP.set('word-field', 'wordField');

function resolveBgPresetId(raw: string): string | null {
  const trimmed = raw.trim();
  return BG_PRESET_MAP.get(trimmed) ?? BG_PRESET_MAP.get(trimmed.toLowerCase()) ?? BG_PRESET_MAP.get(trimmed.toLowerCase().replace(/[\s_-]+/g, '')) ?? null;
}

const COMPRESS_USAGE = [
  'Usage: asciify-engine compress <video-or-gif> [options]',
  '',
  'Options:',
  '  -o, --output <file>        Write APF1 JSON payload to a file (default: stdout).',
  '  -w, --width, --cols <n>    Field width in cells, 4 to 256 (default: 48).',
  '  -H, --height, --rows <n>   Field height in cells, 4 to 256 (default: 28).',
  '  --rank <n>                 SVD spatial basis rank, 1 to 32 (default: 5).',
  '  --harmonics <n>            Temporal Fourier harmonics, 1 to 32 (default: 5).',
  '  --fps <n>                  Video sampling frame rate, 0.1 to 60.',
  '  --frames <n>               Maximum frames to sample, 1 to 500 (default: 48/60).',
  '  --start <time>             Start offset for video (seconds, mm:ss or hh:mm:ss).',
  '  -h, --help                 Show this help.',
  '',
].join('\n');

/** `asciify-engine compress <video-or-gif> [-o out.apf.json]`: compresses a looping hero video into a ~20 KB APF1 procedural field. */
async function compressHero(rawArgs: string[]) {
  const args = [...rawArgs];
  let input = '';
  let output = '';
  let rank = 5;
  let harmonics = 5;
  let width = 48;
  let height = 28;
  let fpsOpt: number | null = null;
  let framesOpt: number | null = null;
  let startOpt: number | null = null;
  const needVal = (flag: string) => {
    const next = args.shift();
    if (next === undefined) throw new CliError(`${flag} needs a value.`);
    return next;
  };
  const needNum = (flag: string, min: number, max: number) => {
    const text = needVal(flag), n = Number(text);
    if (!Number.isFinite(n) || n < min || n > max) throw new CliError(`${flag} takes a number from ${min} to ${max}, not "${text}".`);
    return n;
  };
  const parseSec = (flag: string, text: string) => {
    const parts = text.split(':').map(Number);
    if (!parts.length || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0)) {
      throw new CliError(`${flag} takes seconds (90), mm:ss or hh:mm:ss, not "${text}".`);
    }
    return parts.reduce((total, n) => total * 60 + n, 0);
  };
  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': out.write(COMPRESS_USAGE); return;
      case '-o': case '--output': output = needVal(a); break;
      case '--rank': rank = Math.round(needNum(a, 1, 32)); break;
      case '--harmonics': harmonics = Math.round(needNum(a, 1, 32)); break;
      case '-w': case '--width': case '--cols': case '--columns': width = Math.round(needNum(a, 4, 256)); break;
      case '-H': case '--height': case '--rows': height = Math.round(needNum(a, 4, 256)); break;
      case '--fps': fpsOpt = needNum(a, 0.1, 60); break;
      case '--frames': framesOpt = Math.round(needNum(a, 1, 500)); break;
      case '--start': startOpt = parseSec(a, needVal(a)); break;
      default:
        if (a.startsWith('-') && a.length > 1) {
          throw new CliError(`Unknown option ${a} for compress. Run asciify-engine compress --help.`);
        }
        if (input) {
          throw new CliError(`Unexpected extra argument "${a}" for compress. Pass a single <video-or-gif> input.`);
        }
        input = a;
    }
  }
  if (!input) throw new CliError('Usage: asciify-engine compress <video-or-gif> [-o hero.apf.json] [--rank 5] [--harmonics 5]');
  const maxFrames = framesOpt ?? 60;
  const src = await openSource(input, { webcam: false, maxFrames });
  const frames: { data: Uint8ClampedArray; width: number; height: number }[] = [];
  let durationSec = 6;
  if (src.kind === 'video') {
    const fps = fpsOpt ?? Math.min(24, src.fps || 12);
    const limit = framesOpt ?? 48;
    const stream = videoFrames(src, width, height, { fps, limit, ...(startOpt !== null ? { start: startOpt } : {}) });
    for await (const raw of stream.frames) {
      frames.push({ data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength), width, height });
      if (frames.length >= limit) { stream.stop(); break; }
    }
    durationSec = Math.max(1, frames.length / Math.max(1, fps));
  } else if (src.kind === 'image' && src.frames.length > 0) {
    const sliced = src.frames.slice(0, maxFrames);
    for (const f of sliced) {
      frames.push({ data: new Uint8ClampedArray(f.data), width: f.width, height: f.height });
    }
    durationSec = Math.max(1, sliced.reduce((acc, f) => acc + (f.delay || 80), 0) / 1000);
  } else {
    throw new CliError('compress requires an animated GIF or video input.');
  }
  if (frames.length === 0) {
    throw new CliError(`No frames could be sampled from ${input}. Check --start or verify the input has video/animation frames.`);
  }
  const payload = encodeProceduralField(frames, { width, height, rank, harmonics, durationSec });
  const json = JSON.stringify(payload);
  if (output) {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, json);
    wrote(output, `APF1 ${width}x${height} rank=${payload.rank} harmonics=${payload.harmonics} (${frames.length} frames)`);
  } else {
    out.write(json + '\n');
  }
}

/** Writes a binary chunk to stdout without hanging on EPIPE / broken pipe closure. */
function writeStdoutChunk(chunk: Uint8Array): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (out.destroyed || out.writableEnded) { resolve(false); return; }
    let settled = false;
    const done = (ok: boolean, error?: Error) => {
      if (settled) return;
      settled = true;
      out.off('drain', onDrain);
      out.off('close', onClose);
      out.off('error', onError);
      if (error) reject(error); else resolve(ok);
    };
    const onDrain = () => done(true);
    const onClose = () => done(false);
    const onError = (e: NodeJS.ErrnoException) => {
      if (e?.code === 'EPIPE' || e?.code === 'ERR_STREAM_DESTROYED') done(false);
      else done(false, e);
    };
    out.once('close', onClose);
    out.once('error', onError);
    if (out.write(chunk)) done(true);
    else out.once('drain', onDrain);
  });
}

/** `asciify-engine bg <preset> [options]`: deterministic generative background rendering for Remotion, Hyperframes, FFmpeg & web assets. */
async function renderBgCommand(args: string[]) {
  const o = parseArgs(args);
  if (o.help) { out.write(helpText(out.isTTY ? Math.max(60, Math.min(terminalSize().columns, 100)) : 80, styleFor(out))); return; }
  const presetInput = o.inputs[0];
  if (!presetInput) {
    throw new CliError(`Usage: asciify-engine bg <preset> [options]. Presets (${BACKGROUND_FRAME_PRESETS.length}): ${BACKGROUND_FRAME_PRESETS.join(', ')}.`);
  }
  const preset = resolveBgPresetId(presetInput);
  if (!preset) {
    throw new CliError(`Unknown background preset "${presetInput}". Valid presets (${BACKGROUND_FRAME_PRESETS.length}): ${BACKGROUND_FRAME_PRESETS.join(', ')}.`);
  }
  const output = o.output;
  const seqPattern = output && /%0?\d*d/.test(output) ? output : null;
  const inferred = output ? formatOf(output.replace(/%0?\d*d/, '0001')) : null;
  const format: CliFormat = o.format ?? inferred ?? (seqPattern ? 'png' : (out.isTTY ? 'ansi' : 'text'));
  const fps = o.fps ?? 30;
  // Respect explicit `--frame N` or `--still` as a single frame unless `--frames N` is also given.
  const isSequence = !o.still && o.frame === null && (!!seqPattern || format === 'mp4' || format === 'webm' || format === 'gif' || format === 'raw-rgba' || (o.frames !== null && o.frames > 1));
  const frameCount = o.frames ?? (isSequence ? 60 : 1);
  const startFrame = o.frame ?? 0;
  const seed = o.seed ?? 1;
  const palette = o.palette ? (o.palette.includes(',') ? o.palette.split(',').map(s => s.trim()) : o.palette) : undefined;
  const finish = (o.finish as BackgroundFrameFinish | null) ?? undefined;
  const ditherAlgorithm = typeof o.dither === 'string' && o.dither !== 'diffuse' && o.dither !== 'ordered' ? o.dither as DitherAlgorithm : undefined;
  const ditherBool = o.dither === 'diffuse' || o.dither === 'ordered' ? true : o.dither === false ? false : undefined;
  const isPixelOut = format === 'png' || format === 'gif' || format === 'mp4' || format === 'webm' || format === 'raw-rgba';
  const width = o.width ?? (isPixelOut ? 640 : 80);
  const height = o.height ?? (isPixelOut ? 360 : 30);
  const cols = isPixelOut ? (capGridDim(o.cols) ?? undefined) : (capGridDim(o.cols ?? o.width) ?? 80);
  const rows = isPixelOut ? (capGridDim(o.rows) ?? undefined) : (capGridDim(o.rows ?? o.height) ?? 30);
  const mark = o.mode === 'braille' || o.mode === 'octant' ? o.mode : undefined;
  const common = {
    ...(isPixelOut ? { width, height, ...(cols !== undefined ? { cols } : {}), ...(rows !== undefined ? { rows } : {}) } : { cols, rows }),
    fps,
    seed,
    ...(o.speed !== null ? { speed: o.speed } : {}),
    ...(palette !== undefined ? { palette } : {}),
    ...(finish ? { finish } : {}),
    ...(mark ? { mark } : {}),
    ...(o.charset ? { charset: o.charset } : {}),
    ...(o.text !== null ? { text: o.text } : {}),
    ...(o.contrast !== null ? { contrast: o.contrast } : {}),
    ...(o.brightness !== null ? { brightness: o.brightness } : {}),
    ...(o.gamma !== null ? { gamma: o.gamma } : {}),
    ...(ditherAlgorithm ? { ditherAlgorithm } : ditherBool !== undefined ? { dither: ditherBool } : {}),
    ...(o.cellAspect ? { cellAspect: o.cellAspect } : {}),
    ...(o.background && o.background !== 'transparent' ? { background: o.background } : {}),
  };

  if (format === 'raw-rgba' && !seqPattern) {
    if (output) {
      await mkdir(dirname(output), { recursive: true });
      const fh = await open(output, 'w');
      try {
        for (let i = 0; i < frameCount; i++) {
          const fIdx = startFrame + i;
          const t = o.time !== null ? o.time + i / fps : undefined;
          const rgba = renderBackgroundFrame(preset, { ...common, ...(t !== undefined ? { time: t } : { frame: fIdx }), format: 'rgba' }) as Uint8Array;
          await fh.write(rgba);
        }
      } finally {
        await fh.close();
      }
      wrote(output, `${preset} ${width}×${height} raw-rgba, ${frameCount} frame${frameCount === 1 ? '' : 's'}`);
    } else {
      for (let i = 0; i < frameCount; i++) {
        if (out.destroyed || out.writableEnded) break;
        const fIdx = startFrame + i;
        const t = o.time !== null ? o.time + i / fps : undefined;
        const rgba = renderBackgroundFrame(preset, { ...common, ...(t !== undefined ? { time: t } : { frame: fIdx }), format: 'rgba' }) as Uint8Array;
        const ok = await writeStdoutChunk(rgba);
        if (!ok) break;
      }
    }
    return;
  }

  if (seqPattern) {
    if (format === 'mp4' || format === 'webm' || format === 'module') {
      throw new CliError(`Numbered sequence output "${seqPattern}" does not support format "${format}". Use .png, .svg, .txt, .ans, .html, .json, .gif or --format raw-rgba.`);
    }
    await mkdir(dirname(seqPattern), { recursive: true });
    const delayMs = Math.max(16, Math.round(1000 / fps));
    for (let i = 0; i < frameCount; i++) {
      const fIdx = startFrame + i;
      const t = o.time !== null ? o.time + i / fps : undefined;
      const frameTiming = t !== undefined ? { time: t } : { frame: fIdx };
      const file = seqPattern.replace(/%0?(\d*)d/, (_, pad: string) => String(fIdx).padStart(Number(pad) || 1, '0'));
      if (format === 'png') {
        const bytes = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'png' }) as Uint8Array;
        await writeFile(file, bytes);
      } else if (format === 'raw-rgba') {
        const bytes = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'rgba' }) as Uint8Array;
        await writeFile(file, bytes);
      } else if (format === 'gif') {
        const data = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'rgba' }) as Uint8Array;
        const bytes = await encodeGif([{ data, width, height }], [delayMs], false);
        await writeFile(file, bytes);
      } else if (format === 'svg') {
        const svg = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'svg' }) as string;
        await writeFile(file, svg);
      } else if (format === 'text') {
        const text = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'text' }) as string;
        await writeFile(file, `${text}\n`);
      } else if (format === 'ansi') {
        const ansi = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'ansi' }) as string;
        await writeFile(file, `${ansi}\n`);
      } else {
        const g = renderBackgroundFrame(preset, { ...common, ...frameTiming, format: 'grid' }) as AsciiGrid;
        const formatted = formatGrids([g], [delayMs], format, writeSettings(plan({ ...o, format }, file), fps, false));
        await writeFile(file, formatted);
      }
    }
    const dimLabel = isPixelOut ? `${width}×${height}` : `${cols}×${rows}`;
    note(`Wrote ${frameCount} ${format} frame${frameCount === 1 ? '' : 's'} for ${preset} (${dimLabel} @ ${fps}fps) to ${seqPattern}.`);
    return;
  }

  if (isPixelOut) {
    const rasters: Raster[] = [];
    const delays: number[] = [];
    const delayMs = Math.max(16, Math.round(1000 / fps));
    for (let i = 0; i < frameCount; i++) {
      const fIdx = startFrame + i;
      const t = o.time !== null ? o.time + i / fps : undefined;
      const data = renderBackgroundFrame(preset, { ...common, ...(t !== undefined ? { time: t } : { frame: fIdx }), format: 'rgba' }) as Uint8Array;
      rasters.push({ data, width, height });
      delays.push(delayMs);
    }
    if (output) await mkdir(dirname(output), { recursive: true });
    if (format === 'mp4' || format === 'webm') {
      if (!output) throw new CliError(`Video needs a file: -o ${preset}.${format}.`);
      await encodeVideo(rasters, Math.max(1, Math.min(60, fps)), output, format);
    } else {
      const bytes = format === 'png' ? encodePng(rasters, delays, o.loop ?? true) : await encodeGif(rasters, delays, o.loop ?? true);
      if (output) await writeFile(output, bytes);
      else if (out.isTTY) throw new CliError(`A ${format.toUpperCase()} is not for the terminal: write it to a file with -o ${preset}.${format}.`);
      else out.write(bytes);
    }
    if (output) wrote(output, `${preset} ${width}×${height}, ${frameCount} frame${frameCount === 1 ? '' : 's'}`);
    return;
  }

  const grids: AsciiGrid[] = [];
  const delays: number[] = [];
  const delayMs = Math.max(16, Math.round(1000 / fps));
  for (let i = 0; i < frameCount; i++) {
    const fIdx = startFrame + i;
    const t = o.time !== null ? o.time + i / fps : undefined;
    grids.push(renderBackgroundFrame(preset, { ...common, ...(t !== undefined ? { time: t } : { frame: fIdx }), format: 'grid' }) as AsciiGrid);
    delays.push(delayMs);
  }
  await emit(plan(o, output), grids, delays, fps, o.loop ?? true);
}

async function main(argv: string[]) {
  // `asciify-engine mcp`: a Model Context Protocol server on stdio (a file called mcp in this folder is still a picture).
  if (argv.length === 1 && (argv[0] === '--mcp' || (argv[0] === 'mcp' && !(existsSync('mcp') && statSync('mcp').isFile())))) { await serveMcp(VERSION); return; }
  // `asciify-engine bg <preset>`: deterministic generative background rendering (video/frames/PNG/SVG/text).
  if (argv[0] === 'bg' && !(existsSync('bg') && statSync('bg').isFile())) { await renderBgCommand(argv.slice(1)); return; }
  // `asciify-engine compress <video-or-gif>`: zero-bandwidth APF1 procedural hero encoder.
  if (argv[0] === 'compress' && !(existsSync('compress') && statSync('compress').isFile())) { await compressHero(argv.slice(1)); return; }
  const o = parseArgs(argv);
  if (o.help) { out.write(helpText(out.isTTY ? Math.max(60, Math.min(terminalSize().columns, 100)) : 80, styleFor(out))); return; }
  if (o.version) { out.write(`${VERSION}\n`); return; }
  if (o.skill) { out.write(await skill()); return; }
  if (o.fix) { await fix(o); return; }
  if (!o.inputs.length && !o.text && !o.webcam) {
    if (!process.stdin.isTTY) o.inputs.push('-');
    else if (out.isTTY) { await welcome(); return; }
    else { err.write('Usage: asciify-engine <image, video, 3D model or URL> [options]. Try asciify-engine torus, or --help.\n'); process.exitCode = 1; return; }
  }
  // Art for this terminal follows its background, where the terminal says what it is.
  if (out.isTTY && !o.output && o.light === null && o.text === null && !process.env.COLORFGBG) {
    const ground = await terminalBackground();
    if (ground) terminalLight = ground === 'light';
  }
  if (o.text !== null) { await banner(plan(o, o.output), o.text); return; }
  if (o.webcam || o.inputs.length === 1) { await one(o, o.inputs[0] ?? '-', o.output, false); return; }
  // Several inputs: one after another, each to its own file (or printed with its name), carrying on past a failure.
  const format = o.format ?? (o.output ? formatOf(o.output.replace('{name}', 'x')) ?? (o.output.endsWith('/') ? 'text' : null) : null) ?? (out.isTTY ? 'ansi' : 'text');
  let failed = 0;
  for (const [i, input] of o.inputs.entries()) {
    const output = o.output ? outputFor(o.output, input, format) : null;
    if (!output) out.write(`${i ? '\n' : ''}==> ${input} <==\n`);
    try { await one({ ...o, input, format: o.format ?? (output ? null : format) }, input, output, true); }
    catch (error) { failed++; fail(`${input}: ${messageOf(error)}`); }
  }
  if (failed) process.exitCode = 1;
}

/** An error as one line: the stack only with ASCIIFY_DEBUG set, since a stack says nothing to someone running a command. */
function messageOf(error: unknown) {
  if (error instanceof CliError) return error.message;
  if (process.env.ASCIIFY_DEBUG) return (error as Error)?.stack ?? String(error);
  return (error as Error)?.message ?? String(error);
}

/** A failure on standard error: marked in a terminal, `asciify-engine: …` elsewhere, for scripts and logs. */
function fail(message: string) {
  err.write(say.on ? `${say.alert('Error')}  ${message}\n` : `asciify-engine: ${message}\n`);
}

main(process.argv.slice(2)).catch(error => {
  // A closed pipe (asciify-engine big.mp4 | head) is not an error.
  if ((error as NodeJS.ErrnoException)?.code === 'EPIPE') return;
  fail(messageOf(error));
  process.exitCode = 1;
});
