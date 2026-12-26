import { describe, expect, it } from 'vitest';
import { CliError, formatOf, parseArgs } from './args';
import { resolveDitherPalette, toGrid } from './render';
import { FIELD_SURFACES } from '../field/field-model';
import { SHADER_PALETTES } from '../kit/shader-palettes';
import { PALETTES } from '../taxonomy';

describe('command-line flags', () => {
  it('reads an input, sizes, modes and formats', () => {
    const o = parseArgs(['photo.jpg', '-w', '120', '--height=40', '--half', '--color', '-o', 'out.svg', '--title', 'A photo']);
    expect(o).toMatchObject({ input: 'photo.jpg', width: 120, height: 40, mode: 'half', color: true, output: 'out.svg', title: 'A photo' });
    expect(parseArgs(['-', '--braille']).input).toBe('-');
    expect(parseArgs(['x.png', '-m', 'sextant']).mode).toBe('sextant');
    expect(parseArgs(['x.png', '--no-color', '--256']).color).toBe(false);
    expect(parseArgs(['x.png', '--256']).colorDepth).toBe('256');
    expect(parseArgs(['x.png', '--dither', 'none']).dither).toBe(false);
  });
  it('takes --spin with or without a speed', () => {
    expect(parseArgs(['m.glb', '--spin']).spin).toBe(30);
    expect(parseArgs(['m.glb', '--spin', '-o', 'x.svg']).spin).toBe(30);
    expect(parseArgs(['m.glb', '--spin', '90']).spin).toBe(90);
    expect(parseArgs(['m.glb', '--spin', '-45']).spin).toBe(-45);
  });
  it('says what is wrong with a bad flag or value', () => {
    expect(() => parseArgs(['x.png', '--nope'])).toThrow(CliError);
    expect(() => parseArgs(['x.png', '-w', 'wide'])).toThrow(/-w takes a number from 1 to 8192/);
    expect(() => parseArgs(['x.png', '--mode', 'blocks'])).toThrow(/--mode is one of/);
    expect(() => parseArgs(['x.png', '--paint', 'red'])).toThrow(/hex colour/);
    expect(() => parseArgs(['x.png', '-o'])).toThrow(/needs a value/);
  });
  it('takes several inputs, crops, flips, a start time and a frame', () => {
    const o = parseArgs(['a.png', 'b.jpg', '-', '--crop', '0.25,0,0.5,1', '--flip', 'h', '--start', '1:30', '--frame', '3', '--threshold', '0.4', '--background', 'transparent']);
    expect(o.inputs).toEqual(['a.png', 'b.jpg', '-']);
    expect(o.input).toBe('a.png');
    expect(o.crop).toEqual([0.25, 0, 0.5, 1]);
    expect(o).toMatchObject({ flip: 'h', start: 90, frame: 3, threshold: 0.4, background: 'transparent' });
    expect(parseArgs(['clip.mp4', '--start', '00:01:02.5']).start).toBe(62.5);
    expect(() => parseArgs(['a.png', '--crop', '1,2,3'])).toThrow(/--crop takes/);
    expect(() => parseArgs(['a.png', '--flip', 'x'])).toThrow(/--flip is/);
  });
  it('picks the format from a file name', () => {
    expect(formatOf('a.png')).toBe('png');
    expect(formatOf('a.gif')).toBe('gif');
    expect(formatOf('a.mp4')).toBe('mp4');
    expect(formatOf('a.webm')).toBe('webm');
    expect(formatOf('a.svg')).toBe('svg');
    expect(formatOf('a.HTML')).toBe('html');
    expect(formatOf('a.ans')).toBe('ansi');
    expect(formatOf('a.json')).toBe('json');
    expect(formatOf('a.txt')).toBe('text');
    expect(formatOf('a.jpg')).toBeNull();
    expect(formatOf('splash.mjs')).toBe('module');
    expect(formatOf('splash.cjs')).toBe('module');
    expect(formatOf('splash.ts')).toBe('module');
  });
  it('reads one ink or a ramp, --relief and --skill', () => {
    expect(parseArgs(['a.png', '--ink', 'ff8800'])).toMatchObject({ ink: '#ff8800', ramp: null });
    expect(parseArgs(['a.png', '--ink', '#1d4d2b, #3ccf7e,e8ffd9'])).toMatchObject({ ink: null, ramp: ['#1d4d2b', '#3ccf7e', '#e8ffd9'] });
    expect(() => parseArgs(['a.png', '--ink', '#1d4d2b,green'])).toThrow(/hex colour/);
    expect(parseArgs(['a.png', '--relief']).relief).toBe(true);
    expect(parseArgs(['--skill']).skill).toBe(true);
  });
  it('suggests the flag a typo was meant to be, and nothing for a short miss', () => {
    expect(() => parseArgs(['a.png', '--brail'])).toThrow(/Did you mean --braille\?/);
    expect(() => parseArgs(['a.png', '--bright'])).toThrow(/Did you mean --brightness\?/);
    expect(() => parseArgs(['a.png', '--widht'])).toThrow(/Did you mean --width\?/);
    expect(() => parseArgs(['a.png', '--x'])).not.toThrow(/Did you mean/);
    expect(() => parseArgs(['a.png', '--x'])).toThrow(/Unknown option --x\./);
  });
  it('reads --net and --auto', () => {
    const o = parseArgs(['a.png', '--net', '--auto']);
    expect(o.net).toBe(true);
    expect(o.auto).toBe(true);
    expect(parseArgs(['a.png']).net).toBe(false);
  });
  it('supports 4K/8K pixel sizes, separate --cols/--rows, --speed, and validates --finish', () => {
    const o = parseArgs(['shader-arcs', '-w', '3840', '-H', '2160', '--cols', '120', '--rows', '40', '--speed', '1.5', '--finish', 'hybrid']);
    expect(o).toMatchObject({ width: 3840, height: 2160, cols: 120, rows: 40, speed: 1.5, finish: 'hybrid' });
    expect(parseArgs(['x.png', '-w', '8192', '-H', '8192'])).toMatchObject({ width: 8192, height: 8192 });
    expect(() => parseArgs(['x.png', '-w', '8193'])).toThrow(/-w takes a number from 1 to 8192/);
    expect(() => parseArgs(['x.png', '--speed', '9'])).toThrow(/--speed takes a number from 0 to 5/);
    for (const surface of FIELD_SURFACES) {
      expect(parseArgs(['shaderArcs', '--finish', surface]).finish).toBe(surface);
    }
    expect(() => parseArgs(['shaderArcs', '--finish', 'bogus'])).toThrow(/--finish is one of/);
  });
  it('resolves --palette across hex lists, PALETTES, SHADER_PALETTES, and STUDIO_PALETTES for OKLab dithering', () => {
    expect(resolveDitherPalette('#111,#eee')).toEqual({ palette: 'custom', colors: ['#111111', '#eeeeee'] });
    expect(resolveDitherPalette('thermal-violet')).toEqual({ palette: 'custom', colors: [...SHADER_PALETTES['thermal-violet']] });
    expect(resolveDitherPalette('nord')).toEqual({ palette: 'custom', colors: [...PALETTES.nord] });
    expect(resolveDitherPalette('gameboy')).toEqual({ palette: 'gameboy', colors: [] });
    expect(resolveDitherPalette('pico8')).toEqual({ palette: 'pico8', colors: [] });

    // End-to-end OKLab image dither honors custom hex list in `toGrid`
    const data = new Uint8Array(16 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4, v = Math.round((x / 15) * 255);
      data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
    const grid = toGrid({ data, width: 16, height: 8, channels: 4 }, {
      columns: 16, rows: 8, mode: 'tone', cellAspect: 2, charset: ' .:-=+*#%@', color: true, light: false,
      dither: 'atkinson', palette: '#102030,#f0e0d0', contrast: null, brightness: null, gamma: null, invert: false, threshold: null,
    });
    for (let i = 0; i < grid.colors!.length; i += 3) {
      const r = grid.colors![i], g = grid.colors![i + 1], b = grid.colors![i + 2];
      const ok = (r === 0x10 && g === 0x20 && b === 0x30) || (r === 0xf0 && g === 0xe0 && b === 0xd0);
      expect(ok).toBe(true);
    }
  });

  it('parses --format and --mode case-insensitively, accepts string --seed, and applies --palette on non-dithered and diffuse/ordered renders', () => {
    expect(parseArgs(['x.png', '-f', 'SVG', '-m', 'OCTANT', '--seed', 'studio-hero'])).toMatchObject({
      format: 'svg',
      mode: 'octant',
      seed: 'studio-hero',
    });
    expect(parseArgs(['x.png', '--seed', '42']).seed).toBe(42);
    expect(parseArgs(['x.png', '--format', 'RAW-RGBA']).format).toBe('raw-rgba');
  });

  it('parses bg flags (--mark, --glyph-order, --texture, --dither-color-space, --cell-size) and --theme', () => {
    const o = parseArgs([
      'shaderArcs',
      '--mark', 'dot',
      '--glyph-order', 'text',
      '--texture', 'ramp',
      '--dither-color-space', 'luminance',
      '--cell-size', '12',
      '--theme', 'dracula',
    ]);
    expect(o).toMatchObject({
      mark: 'dot',
      glyphOrder: 'text',
      texture: 'ramp',
      ditherColorSpace: 'luminance',
      cellSize: 12,
      theme: 'dracula',
    });
    expect(() => parseArgs(['shaderArcs', '--mark', 'bogus'])).toThrow(/--mark is one of/);
    expect(() => parseArgs(['shaderArcs', '--glyph-order', 'bogus'])).toThrow(/--glyph-order is one of/);
    expect(() => parseArgs(['shaderArcs', '--texture', 'bogus'])).toThrow(/--texture is one of/);
    expect(() => parseArgs(['shaderArcs', '--dither-color-space', 'hsl'])).toThrow(/--dither-color-space is one of/);
    expect(() => parseArgs(['shaderArcs', '--cell-size', '1'])).toThrow(/--cell-size takes a number/);
    expect(() => parseArgs(['demo.cast', '--theme', 'bogus'])).toThrow(/--theme is one of/);

    // --palette applies even without an OKLab dither algorithm (null, false, diffuse, ordered).
    const data = new Uint8Array(16 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4, v = Math.round((x / 15) * 255);
      data[i] = v; data[i + 1] = 255 - v; data[i + 2] = 128; data[i + 3] = 255;
    }
    for (const dither of [null, false, 'diffuse', 'ordered'] as const) {
      const grid = toGrid({ data, width: 16, height: 8, channels: 4 }, {
        columns: 8, rows: 4, mode: 'shape', cellAspect: 2, charset: null, color: true, light: false,
        dither, palette: '#102030,#f0e0d0', contrast: null, brightness: null, gamma: null, invert: false, threshold: null,
      });
      for (let i = 0; i < grid.colors!.length; i += 3) {
        const r = grid.colors![i], g = grid.colors![i + 1], b = grid.colors![i + 2];
        const ok = (r === 0x10 && g === 0x20 && b === 0x30) || (r === 0xf0 && g === 0xe0 && b === 0xd0);
        expect(ok, `dither=${String(dither)}`).toBe(true);
      }
    }
  });
});
