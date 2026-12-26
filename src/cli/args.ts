import { distance } from './style';
import { FIELD_SURFACES } from '../field/field-model';
import { DITHER_ALGORITHMS, type DitherAlgorithm } from '../studio/model';
import { TERMINAL_THEMES } from '../terminal/asciicast';

/* The command line: flags in, settings out. No dependencies. */

export type CliMode = 'shape' | 'tone' | 'braille' | 'half' | 'quad' | 'sextant' | 'octant';
export type CliFormat = 'text' | 'ansi' | 'svg' | 'html' | 'json' | 'png' | 'gif' | 'mp4' | 'webm' | 'module' | 'raw-rgba';
export type CliDither = 'diffuse' | 'ordered' | false | DitherAlgorithm;
export type CliBgMark = 'glyph' | 'dot' | 'braille' | 'octant';
export type CliGlyphOrder = 'tone' | 'text' | 'scatter';
export type CliBgTexture = 'ramp' | 'letters';
export type CliDitherColorSpace = 'oklab' | 'rgb' | 'luminance';

export interface CliOptions {
  /** The first input; `inputs` holds them all. */
  input: string | null;
  inputs: string[];
  output: string | null;
  format: CliFormat | null;
  width: number | null;
  height: number | null;
  cols: number | null;
  rows: number | null;
  cellAspect: number | null;
  mode: CliMode;
  charset: string | null;
  color: boolean | null;
  colorDepth: 'truecolor' | '256' | null;
  light: boolean | null;
  dither: CliDither | null;
  contrast: number | null;
  brightness: number | null;
  gamma: number | null;
  invert: boolean;
  /** --net: GlyphNet, the learned glyph matcher, in shape mode. */
  net: boolean;
  /** --auto: contrast, gamma and brightness chosen for the picture (autoTone), where not given. */
  auto: boolean;
  threshold: number | null;
  /** Light flat art from its own shape. */
  relief: boolean;
  flip: 'h' | 'v' | 'hv' | null;
  /** x, y, width, height: pixels, or fractions of the picture when all are 1 or less. */
  crop: [number, number, number, number] | null;
  // Animation & deterministic timing.
  fps: number | null;
  frames: number | null;
  loop: boolean | null;
  still: boolean;
  /** Seconds into a video to start. */
  start: number | null;
  /** One frame of an animation or video, from 0. */
  frame: number | null;
  /** Explicit deterministic timestamp in seconds (backgrounds & video frames). */
  time: number | null;
  /** Deterministic PRNG seed (number or string for backgrounds & video frames). */
  seed: number | string | null;
  /** Animation speed multiplier (backgrounds, 0–5). */
  speed: number | null;
  /** Palette name or hex stops (backgrounds & OKLab dither). */
  palette: string | null;
  /** Surface finish name (backgrounds). */
  finish: string | null;
  /** Headless background cell mark (glyph, dot, braille, octant). */
  mark: CliBgMark | null;
  /** Background character ordering (tone, text, scatter). */
  glyphOrder: CliGlyphOrder | null;
  /** Simulation background texture style (ramp, letters). */
  texture: CliBgTexture | null;
  /** Dither color matching space (oklab, rgb, luminance). */
  ditherColorSpace: CliDitherColorSpace | null;
  /** Cell size in pixels for background rendering (2 to 256). */
  cellSize: number | null;
  /** Named terminal theme for asciicast (.cast) rendering. */
  theme: string | null;
  // 3D.
  spin: number | null;
  yaw: number | null;
  pitch: number | null;
  zoom: number | null;
  fov: number | null;
  up: 'y' | 'z' | null;
  shade: 'lit' | 'toon' | 'normals' | 'depth' | null;
  paint: string | null;
  outline: number | null;
  // Markup.
  fontSize: number | null;
  title: string | null;
  background: string | null;
  ink: string | null;
  /** --ink with several colours: a ramp from the faintest characters to the densest. */
  ramp: string[] | null;
  darkInk: string | null;
  // Other inputs.
  text: string | null;
  font: string | null;
  webcam: boolean;
  help: boolean;
  version: boolean;
  /** Print the agent skill. */
  skill: boolean;
  /** Line up a box-drawing diagram read from the input (a file or standard input). */
  fix: boolean;
}


const MODES: readonly CliMode[] = ['shape', 'tone', 'braille', 'half', 'quad', 'sextant', 'octant'];
const FORMATS: readonly CliFormat[] = ['text', 'ansi', 'svg', 'html', 'json', 'png', 'gif', 'mp4', 'webm', 'module', 'raw-rgba'];
const BG_MARKS: readonly CliBgMark[] = ['glyph', 'dot', 'braille', 'octant'];
const GLYPH_ORDERS: readonly CliGlyphOrder[] = ['tone', 'text', 'scatter'];
const BG_TEXTURES: readonly CliBgTexture[] = ['ramp', 'letters'];
const DITHER_COLOR_SPACES: readonly CliDitherColorSpace[] = ['oklab', 'rgb', 'luminance'];
const TERMINAL_THEME_NAMES = Object.keys(TERMINAL_THEMES);
const STUDIO_DITHER_SET = new Set<string>(DITHER_ALGORITHMS.filter(a => a !== 'none'));

export class CliError extends Error {}

/** Every flag the command reads, for "did you mean". */
const FLAGS = [
  '--help', '--version', '--skill', '--fix', '--output', '--format', '--width', '--cols', '--columns', '--height', '--rows', '--cell-aspect', '--mode', '--shape', '--tone',
  '--braille', '--half', '--quad', '--sextant', '--octant', '--charset', '--color', '--colour', '--no-color', '--no-colour', '--mono', '--256', '--truecolor',
  '--light', '--dark', '--dither', '--palette', '--finish', '--mark', '--glyph-order', '--texture', '--dither-color-space', '--cell-size', '--theme',
  '--contrast', '--brightness', '--gamma', '--invert', '--net', '--auto', '--relief', '--threshold', '--flip', '--crop',
  '--start', '--frame', '--time', '--seed', '--speed', '--fps', '--frames', '--loop', '--no-loop', '--once', '--still',
  '--spin', '--yaw', '--pitch', '--zoom', '--fov', '--up', '--shade', '--paint', '--outline',
  '--font-size', '--title', '--background', '--bg', '--ink', '--dark-ink', '--text', '--font', '--webcam', '--camera',
];

/** The flag `arg` was most likely meant to be, when one is close. */
function closest(arg: string): string | null {
  const name = arg.replace(/^-+/, '--').toLowerCase().replace(/=.*$/, '');
  const starts = FLAGS.filter(flag => flag.startsWith(name));
  if (name.length >= 5 && starts.length === 1) return starts[0];
  let best: string | null = null, score = Infinity;
  for (const flag of FLAGS) {
    const d = distance(name, flag);
    if (d < score) { score = d; best = flag; }
  }
  return best && score <= (name.length < 6 ? 1 : Math.max(2, Math.floor(name.length / 3))) ? best : null;
}

/** Reads argv (without node and the script). Throws CliError on a bad flag or value. */
export function parseArgs(argv: readonly string[]): CliOptions {
  const o: CliOptions = {
    input: null, inputs: [], output: null, format: null, width: null, height: null, cols: null, rows: null, cellAspect: null, mode: 'shape', charset: null,
    color: null, colorDepth: null, light: null, dither: null, contrast: null, brightness: null, gamma: null, invert: false, net: false, auto: false, threshold: null, relief: false, flip: null, crop: null,
    fps: null, frames: null, loop: null, still: false, start: null, frame: null, time: null, seed: null, speed: null, palette: null, finish: null,
    mark: null, glyphOrder: null, texture: null, ditherColorSpace: null, cellSize: null, theme: null,
    spin: null, yaw: null, pitch: null, zoom: null, fov: null, up: null, shade: null, paint: null, outline: null,
    fontSize: null, title: null, background: null, ink: null, ramp: null, darkInk: null,
    text: null, font: null, webcam: false, help: false, version: false, skill: false, fix: false,
  };
  const args = [...argv];
  const value = (flag: string) => {
    const next = args.shift();
    if (next === undefined) throw new CliError(`${flag} needs a value.`);
    return next;
  };
  const number = (flag: string, min = -Infinity, max = Infinity) => {
    const text = value(flag), n = Number(text);
    if (!Number.isFinite(n) || n < min || n > max) throw new CliError(`${flag} takes a number${Number.isFinite(min) ? ` from ${min}` : ''}${Number.isFinite(max) ? ` to ${max}` : ''}, not "${text}".`);
    return n;
  };
  // 90, 1:30 or 00:01:30.5
  const seconds = (flag: string, text: string) => {
    const parts = text.split(':').map(Number);
    if (!parts.length || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0)) throw new CliError(`${flag} takes seconds (90), mm:ss or hh:mm:ss, not "${text}".`);
    return parts.reduce((total, n) => total * 60 + n, 0);
  };
  const hex = (flag: string, text = value(flag)) => {
    if (!/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text)) throw new CliError(`${flag} takes a hex colour such as #ff8800, not "${text}".`);
    return text.startsWith('#') ? text : `#${text}`;
  };
  while (args.length) {
    let arg = args.shift()!;
    // --flag=value
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(arg);
    if (eq) { arg = eq[1]; args.unshift(eq[2]); }
    switch (arg) {
      case '-h': case '--help': o.help = true; break;
      case '-v': case '--version': o.version = true; break;
      case '--skill': o.skill = true; break;
      case '--fix': o.fix = true; break;
      case '-o': case '--output': o.output = value(arg); break;
      case '-f': case '--format': {
        const f = value(arg).trim().toLowerCase() as CliFormat;
        if (!FORMATS.includes(f)) throw new CliError(`--format is one of ${FORMATS.join(', ')}.`);
        o.format = f; break;
      }
      case '-w': case '--width': o.width = Math.round(number(arg, 1, 8192)); break;
      case '-H': case '--height': o.height = Math.round(number(arg, 1, 8192)); break;
      case '--cols': case '--columns': o.cols = Math.round(number(arg, 1, 2000)); break;
      case '--rows': o.rows = Math.round(number(arg, 1, 2000)); break;
      case '--cell-aspect': o.cellAspect = number(arg, 0.25, 8); break;
      case '-m': case '--mode': {
        const m = value(arg).trim().toLowerCase() as CliMode;
        if (!MODES.includes(m)) throw new CliError(`--mode is one of ${MODES.join(', ')}.`);
        o.mode = m; break;
      }
      case '--shape': case '--tone': case '--braille': case '--half': case '--quad': case '--sextant': case '--octant': o.mode = arg.slice(2) as CliMode; break;
      case '-c': case '--charset': o.charset = value(arg); break;
      case '--color': case '--colour': o.color = true; break;
      case '--no-color': case '--no-colour': case '--mono': o.color = false; break;
      case '--256': o.colorDepth = '256'; o.color ??= true; break;
      case '--truecolor': o.colorDepth = 'truecolor'; o.color ??= true; break;
      case '--light': o.light = true; break;
      case '--dark': o.light = false; break;
      case '--dither': {
        const d = value(arg).trim().toLowerCase();
        if (d === 'none' || d === 'false') { o.dither = false; break; }
        if (d === 'diffuse' || d === 'ordered') { o.dither = d; break; }
        if (STUDIO_DITHER_SET.has(d)) { o.dither = d as DitherAlgorithm; break; }
        throw new CliError(`--dither is diffuse, ordered, none, or an OKLab algorithm (${[...STUDIO_DITHER_SET].join(', ')}).`);
      }
      case '--palette': o.palette = value(arg); break;
      case '--finish': {
        const f = value(arg).trim().toLowerCase();
        if (!(FIELD_SURFACES as readonly string[]).includes(f)) {
          throw new CliError(`--finish is one of ${FIELD_SURFACES.join(', ')}, not "${f}".`);
        }
        o.finish = f;
        break;
      }
      case '--mark': {
        const m = value(arg).trim().toLowerCase() as CliBgMark;
        if (!BG_MARKS.includes(m)) {
          throw new CliError(`--mark is one of ${BG_MARKS.join(', ')}, not "${m}".`);
        }
        o.mark = m;
        break;
      }
      case '--glyph-order': {
        const g = value(arg).trim().toLowerCase() as CliGlyphOrder;
        if (!GLYPH_ORDERS.includes(g)) {
          throw new CliError(`--glyph-order is one of ${GLYPH_ORDERS.join(', ')}, not "${g}".`);
        }
        o.glyphOrder = g;
        break;
      }
      case '--texture': {
        const t = value(arg).trim().toLowerCase() as CliBgTexture;
        if (!BG_TEXTURES.includes(t)) {
          throw new CliError(`--texture is one of ${BG_TEXTURES.join(', ')}, not "${t}".`);
        }
        o.texture = t;
        break;
      }
      case '--dither-color-space': {
        const cs = value(arg).trim().toLowerCase() as CliDitherColorSpace;
        if (!DITHER_COLOR_SPACES.includes(cs)) {
          throw new CliError(`--dither-color-space is one of ${DITHER_COLOR_SPACES.join(', ')}, not "${cs}".`);
        }
        o.ditherColorSpace = cs;
        break;
      }
      case '--cell-size': o.cellSize = Math.round(number(arg, 2, 256)); break;
      case '--theme': {
        const t = value(arg).trim().toLowerCase();
        if (!TERMINAL_THEME_NAMES.includes(t)) {
          throw new CliError(`--theme is one of ${TERMINAL_THEME_NAMES.join(', ')}, not "${t}".`);
        }
        o.theme = t;
        break;
      }
      case '--contrast': o.contrast = number(arg, 0, 3); break;
      case '--brightness': o.brightness = number(arg, -1, 1); break;
      case '--gamma': o.gamma = number(arg, 0.1, 5); break;
      case '--invert': o.invert = true; break;
      case '--net': o.net = true; break;
      case '--auto': o.auto = true; break;
      case '--relief': o.relief = true; break;
      case '--threshold': o.threshold = number(arg, 0, 1); break;
      case '--flip': {
        const f = value(arg).trim().toLowerCase();
        if (f !== 'h' && f !== 'v' && f !== 'hv' && f !== 'vh') throw new CliError('--flip is h (left to right), v (upside down) or hv.');
        o.flip = f === 'vh' ? 'hv' : f; break;
      }
      case '--crop': {
        const text = value(arg), parts = text.split(/[,x:]/).map(Number);
        if (parts.length !== 4 || parts.some(n => !Number.isFinite(n) || n < 0) || parts[2] <= 0 || parts[3] <= 0) throw new CliError(`--crop takes x,y,width,height (pixels, or fractions such as 0.25,0,0.5,1), not "${text}".`);
        o.crop = parts as [number, number, number, number]; break;
      }
      case '--start': o.start = seconds(arg, value(arg)); break;
      case '--frame': o.frame = Math.round(number(arg, 0, 1e7)); break;
      case '--time': o.time = number(arg, 0, 1e7); break;
      case '--seed': {
        const raw = value(arg).trim();
        if (!raw) throw new CliError('--seed needs a value.');
        const n = Number(raw);
        o.seed = Number.isFinite(n) ? Math.round(Math.max(-1e9, Math.min(1e9, n))) : raw;
        break;
      }
      case '--speed': o.speed = number(arg, 0, 5); break;
      case '--fps': o.fps = number(arg, 0.1, 120); break;
      case '--frames': o.frames = Math.round(number(arg, 1, 10000)); break;
      case '--loop': o.loop = true; break;
      case '--no-loop': case '--once': o.loop = false; break;
      case '--still': o.still = true; break;
      case '--spin': {
        // A bare --spin (followed by another flag or nothing) means the default speed.
        const next = args[0];
        o.spin = next !== undefined && /^-?\d+(\.\d+)?$/.test(next) ? number(arg, -720, 720) : 30;
        break;
      }
      case '--yaw': o.yaw = number(arg); break;
      case '--pitch': o.pitch = number(arg, -90, 90); break;
      case '--zoom': o.zoom = number(arg, 0.05, 20); break;
      case '--fov': o.fov = number(arg, 0, 150); break;
      case '--up': {
        const u = value(arg).trim().toLowerCase();
        if (u !== 'y' && u !== 'z') throw new CliError('--up is y or z.');
        o.up = u; break;
      }
      case '--shade': {
        const s = value(arg).trim().toLowerCase();
        if (s !== 'lit' && s !== 'toon' && s !== 'normals' && s !== 'depth') throw new CliError('--shade is lit, toon, normals or depth.');
        o.shade = s; break;
      }
      case '--paint': o.paint = hex(arg); break;
      case '--outline': o.outline = number(arg, 0, 1); break;
      case '--font-size': o.fontSize = number(arg, 1, 400); break;
      case '--title': o.title = value(arg); break;
      case '--background': case '--bg': {
        const next = args[0]?.trim().toLowerCase();
        if (next === 'transparent' || next === 'none') { args.shift(); o.background = 'transparent'; } else o.background = hex(arg);
        break;
      }
      case '--ink': {
        const inks = value(arg).split(',').map(text => hex(arg, text.trim()));
        if (inks.length > 1) { o.ramp = inks; o.ink = null; } else { o.ink = inks[0]; o.ramp = null; }
        break;
      }
      case '--dark-ink': o.darkInk = hex(arg); break;
      case '--text': o.text = value(arg); break;
      case '--font': o.font = value(arg); break;
      case '--webcam': case '--camera': o.webcam = true; break;
      case '-': o.inputs.push('-'); o.input ??= '-'; break;
      default:
        if (arg.startsWith('-') && arg.length > 1) {
          const near = closest(arg);
          throw new CliError(`Unknown option ${arg}.${near ? ` Did you mean ${near}?` : ''} See asciify-engine --help.`);
        }
        o.inputs.push(arg);
        o.input ??= arg;
    }
  }
  return o;
}

/** The format a file name asks for, by its extension. */
export function formatOf(file: string): CliFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(file)?.[1]?.toLowerCase();
  switch (ext) {
    case 'txt': case 'text': case 'asc': return 'text';
    case 'ans': case 'ansi': return 'ansi';
    case 'svg': return 'svg';
    case 'html': case 'htm': return 'html';
    case 'json': return 'json';
    case 'png': case 'apng': return 'png';
    case 'gif': return 'gif';
    case 'mp4': case 'm4v': case 'mov': return 'mp4';
    case 'webm': return 'webm';
    case 'mjs': case 'js': case 'cjs': case 'ts': case 'mts': case 'cts': return 'module';
    default: return null;
  }
}
