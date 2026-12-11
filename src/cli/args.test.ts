import { describe, expect, it } from 'vitest';
import { CliError, formatOf, parseArgs } from './args';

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
    expect(() => parseArgs(['x.png', '-w', 'wide'])).toThrow(/-w takes a number from 1 to 2000/);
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
});
