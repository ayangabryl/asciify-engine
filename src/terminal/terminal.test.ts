import { describe, expect, it } from 'vitest';
import {
  TERMINAL_THEMES,
  asciicastToSvg,
  asciiGridToTerminalFrame,
  createTerminalAnimation,
  diffTerminalFrames,
  framesToAnimatedSvg,
  parseAsciicast,
  prefersPlainTerminalText,
  prefersReducedTerminalMotion,
  replayAsciicast,
  stripAnsi,
  terminalFrameToAsciiGrid,
  terminalFrameToText,
  textFramesToTerminalFrames,
} from '../terminal';
import { PALETTES } from '../taxonomy';

const SAMPLE_CAST = [
  JSON.stringify({ version: 2, width: 40, height: 6, title: 'Demo session', idle_time_limit: 1.5 }),
  JSON.stringify([0.0, 'o', '\x1b]0;ignored-title\x07$ \x1b[32mecho hello\x1b[0m\r\n']),
  JSON.stringify([0.25, 'o', 'hello \x1b[1;38;2;255;120;50mworld\x1b[0m\r\n']),
  JSON.stringify([0.6, 'o', 'progress 50%\rprogress \x1b[38;5;46m100%\x1b[0m\x1b[K\r\n']),
  JSON.stringify([5.0, 'o', '\x1b[7mDONE\x1b[0m']),
].join('\n');

describe('asciify-engine/terminal runtime', () => {
  it('wraps updates in DEC 2026 sync markers and skips unchanged rows in inline mode', () => {
    const first = diffTerminalFrames(null, ['row A', 'row B'], false);
    expect(first.startsWith('\x1b[?2026h')).toBe(true);
    expect(first.endsWith('\x1b[?2026l')).toBe(true);
    expect(first).toContain('row A');
    expect(first).toContain('row B');

    const second = diffTerminalFrames(['row A', 'row B'], ['row A', 'row B2'], false);
    expect(second).toContain('\x1b[1A');
    expect(second).not.toContain('row A');
    expect(second).toContain('row B2');
  });

  it('detects reduced motion and plain text in CI, dumb terminals, non-TTY, and NO_COLOR', () => {
    expect(prefersReducedTerminalMotion({ isTTY: false }, {})).toBe(true);
    expect(prefersReducedTerminalMotion({ isTTY: true }, { CI: 'true' })).toBe(true);
    expect(prefersReducedTerminalMotion({ isTTY: true }, { REDUCE_MOTION: '1' })).toBe(true);
    expect(prefersReducedTerminalMotion({ isTTY: true }, { TERM: 'dumb' })).toBe(true);
    expect(prefersReducedTerminalMotion({ isTTY: true }, { TERM: 'xterm-256color' })).toBe(false);

    expect(prefersPlainTerminalText({ isTTY: true }, { NO_COLOR: '1' })).toBe(true);
    expect(prefersPlainTerminalText({ isTTY: false }, { FORCE_COLOR: '1' })).toBe(false);
    expect(stripAnsi('\x1b[31mred\x1b[0m')).toBe('red');
  });

  it('prints one accessible frame cleanly when reducedMotion or non-TTY is active', async () => {
    const chunks: string[] = [];
    const anim = createTerminalAnimation({
      frames: ['\x1b[32mframe 1\x1b[0m', '\x1b[32mframe 2\x1b[0m'],
      stream: { write: s => { chunks.push(s); }, isTTY: false },
      env: {},
    });
    await anim.start();
    expect(anim.stopped).toBe(true);
    expect(chunks.join('')).toBe('frame 2\n');
  });

  it('uses explicit accessibleText fallback under reduced motion', async () => {
    const chunks: string[] = [];
    const anim = createTerminalAnimation({
      frames: ['⠋ loading', '⠙ loading'],
      accessibleText: 'Loading complete',
      reducedMotion: true,
      stream: { write: s => { chunks.push(s); }, isTTY: true },
      env: {},
    });
    await anim.start();
    expect(chunks.join('')).toBe('Loading complete\n');
  });

  it('steps through frames synchronously on a TTY and restores cursor on stop', () => {
    const chunks: string[] = [];
    const anim = createTerminalAnimation({
      frames: ['A\n1', 'A\n2'],
      reducedMotion: false,
      stream: { write: s => { chunks.push(s); }, isTTY: true, columns: 40, rows: 10 },
      env: { TERM: 'xterm-256color' },
    });
    anim.step(0);
    anim.step(1);
    anim.stop();
    const out = chunks.join('');
    expect(out).toContain('\x1b[?25l');
    expect(out).toContain('\x1b[?2026h');
    expect(out).toContain('\x1b[?25h');
    expect(anim.stopped).toBe(true);
  });
});

describe('asciify-engine/terminal asciicast & SVG', () => {
  it('parses asciinema v2 recordings and rejects invalid versions', () => {
    const cast = parseAsciicast(SAMPLE_CAST);
    expect(cast.header.version).toBe(2);
    expect(cast.header.width).toBe(40);
    expect(cast.header.height).toBe(6);
    expect(cast.events.length).toBe(4);
    expect(() => parseAsciicast('{"version":1,"width":80,"height":24}')).toThrow(/Unsupported asciicast version/);
  });

  it('replays ANSI cursor overwrite, SGR truecolor/256/inverse, OSC stripping, and maxIdle capping', () => {
    const frames = replayAsciicast(SAMPLE_CAST, { minFrameMs: 0, maxIdle: 1.0 });
    expect(frames.length).toBe(4);
    // The 4.4s gap between event 3 and 4 must be capped at 1000ms.
    expect(frames[3].timeMs - frames[2].timeMs).toBeLessThanOrEqual(1050);

    const last = frames[frames.length - 1];
    const text = terminalFrameToText(last);
    expect(text).toContain('$ echo hello');
    expect(text).toContain('hello world');
    expect(text).toContain('progress 100%');
    expect(text).not.toContain('50%');
    expect(text).not.toContain('ignored-title');
    expect(text).toContain('DONE');

    // Truecolor orange on 'world' (row 1, col 6)
    expect(last.cells[1][6].fg).toBe('#ff7832');
    expect(last.cells[1][6].bold).toBe(true);
    // Inverse on 'DONE' (row 3, col 0)
    expect(last.cells[3][0].inverse).toBe(true);
  });

  it('converts terminal frames to AsciiGrid with RGB foreground and background channels', () => {
    const frames = replayAsciicast(SAMPLE_CAST, { minFrameMs: 0 });
    const grid = terminalFrameToAsciiGrid(frames[frames.length - 1], 'dark');
    expect(grid.columns).toBe(40);
    expect(grid.rows).toBe(6);
    expect(grid.colors?.length).toBe(40 * 6 * 3);
    expect(grid.backgrounds?.length).toBe(40 * 6 * 3);
    // Verify truecolor pixel for 'w' at (1, 6)
    const at = (1 * 40 + 6) * 3;
    expect(grid.colors![at]).toBe(255);
    expect(grid.colors![at + 1]).toBe(120);
    expect(grid.colors![at + 2]).toBe(50);
  });

  it('exports self-contained zero-JS CSS-animated SVG from asciicast and plain text frames', () => {
    const svg = asciicastToSvg(SAMPLE_CAST, { theme: 'dracula', window: true, title: 'Demo <1>' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).not.toContain('<script');
    expect(svg).toContain('@keyframes f0');
    expect(svg).toContain('step-end infinite');
    expect(svg).toContain('Demo &lt;1&gt;');
    expect(svg).toContain(TERMINAL_THEMES.dracula.background);

    const textFrames = textFramesToTerminalFrames(['frame A', 'frame B'], { fps: 5 });
    const svg2 = framesToAnimatedSvg(textFrames, { window: false, loop: false });
    expect(svg2).toContain('frame A');
    expect(svg2).toContain('frame B');
    expect(svg2).not.toContain('#ff5f56');
  });

  it('aligns dracula/nord/amber themes with canonical PALETTES, measures wide bg runs via textWidth, and interops with AsciiGrid', () => {
    expect(TERMINAL_THEMES.dracula.background).toBe(PALETTES.dracula[0]);
    expect(TERMINAL_THEMES.dracula.foreground).toBe(PALETTES.dracula[4]);
    expect(TERMINAL_THEMES.nord.background).toBe(PALETTES.nord[0]);
    expect(TERMINAL_THEMES.nord.foreground).toBe(PALETTES.nord[4]);
    expect(TERMINAL_THEMES.amber.background).toBe(PALETTES.amber[0]);
    expect(TERMINAL_THEMES.amber.foreground).toBe(PALETTES.amber[3]);

    // No opaque backgrounds allocated when terminal frame has no bg or inverse cells.
    const plainFrame = textFramesToTerminalFrames(['\x1b[32mhello\x1b[0m'])[0];
    const plainGrid = terminalFrameToAsciiGrid(plainFrame, 'dark');
    expect(plainGrid.backgrounds).toBeNull();

    // asciiGridToTerminalFrame round-trips cleanly and wide CJK background rect uses textWidth (4 cols, not 2 chars).
    const grid = {
      columns: 4,
      rows: 1,
      lines: ['日本'],
      colors: new Uint8Array(4 * 3).fill(255),
      backgrounds: new Uint8Array([10, 20, 30, 10, 20, 30, 10, 20, 30, 10, 20, 30]),
      background: 'dark' as const,
      cellAspect: 2,
    };
    const termFrame = asciiGridToTerminalFrame(grid, { durationMs: 200 });
    expect(termFrame.cols).toBe(4);
    expect(termFrame.durationMs).toBe(200);
    expect(termFrame.cells[0][0].char).toBe('日');
    expect(termFrame.cells[0][0].bg).toBe('#0a141e');
    const svg = framesToAnimatedSvg([termFrame], { fontSize: 10 });
    // 2 CJK chars = 4 display columns * 6.02px = 24.08px (NOT 2 * 6.02 = 12.04px!)
    expect(svg).toContain('width="24.08"');
  });

  it('preserves cellAspect, monochrome colors:null, and alpha; advances wide chars by graphemeWidth; measures textWidth; emits reduced-motion & strips < from CSS', () => {
    // 1. Monochrome + custom cellAspect + alpha preserved across asciiGridToTerminalFrame -> terminalFrameToAsciiGrid.
    const monoGrid = {
      columns: 3,
      rows: 1,
      lines: ['AB '],
      colors: null,
      backgrounds: null,
      alpha: new Uint8Array([255, 128, 0]),
      background: 'dark' as const,
      cellAspect: 1.05,
    };
    const tf = asciiGridToTerminalFrame(monoGrid);
    const rt = terminalFrameToAsciiGrid(tf, 'dark');
    expect(rt.colors).toBeNull();
    expect(rt.cellAspect).toBe(1.05);
    expect(Array.from(rt.alpha!)).toEqual([255, 128, 0]);

    // 2. VirtualTerminal advances cx by graphemeWidth and textFramesToTerminalFrames measures cols with textWidth().
    const wideFrames = textFramesToTerminalFrames(['日本AB']);
    expect(wideFrames[0].cols).toBe(6);
    expect(wideFrames[0].cells[0][0].char).toBe('日');
    expect(wideFrames[0].cells[0][1].char).toBe('');
    expect(wideFrames[0].cells[0][2].char).toBe('本');
    expect(wideFrames[0].cells[0][3].char).toBe('');
    expect(wideFrames[0].cells[0][4].char).toBe('A');
    expect(wideFrames[0].cells[0][5].char).toBe('B');

    // 3. Animated terminal SVG includes @media (prefers-reduced-motion: reduce) and strips `<` from interpolated CSS.
    const animSvg = framesToAnimatedSvg(textFramesToTerminalFrames(['step 1', 'step 2']), {
      fontFamily: 'monospace</style><script>alert(1)</script>',
      theme: { ...TERMINAL_THEMES.dark, foreground: '#eee</style><script>' },
    });
    expect(animSvg).toContain('@media (prefers-reduced-motion: reduce)');
    expect(animSvg).not.toContain('<script');
  });
});
