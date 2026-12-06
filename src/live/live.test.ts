import { describe, expect, it } from 'vitest';
import {
  LIVE_PRESETS,
  evaluateCellFrame,
  liveFrameToAnsi,
  liveFrameToAsciiGrid,
  liveFrameToText,
} from '../live';

describe('asciify-engine/live', () => {
  it('evaluates a per-cell function deterministically into a LiveFrame', () => {
    const frame = evaluateCellFrame(
      ({ x, y }) => ((x + y) % 2 === 0 ? { char: '#', color: '#ff8800', background: '#111111' } : '.'),
      6,
      3,
      { time: 1.5, frame: 45 },
    );
    expect(frame.cols).toBe(6);
    expect(frame.rows).toBe(3);
    expect(frame.lines).toEqual(['#.#.#.', '.#.#.#', '#.#.#.']);
    expect(frame.colors[0]).toBe('#ff8800');
    expect(frame.backgrounds[0]).toBe('#111111');
    expect(frame.colors[1]).toBeNull();
  });

  it('converts live frames to plain text, 24-bit ANSI, and AsciiGrid', () => {
    const frame = evaluateCellFrame(
      ({ x }) => (x === 0 ? { char: '@', color: '#00ff80' } : ' '),
      4,
      2,
    );
    expect(liveFrameToText(frame)).toBe('@\n@');
    const ansi = liveFrameToAnsi(frame);
    expect(ansi).toContain('\x1b[38;2;0;255;128;49m@');
    expect(ansi).toContain('\x1b[0m');

    const grid = liveFrameToAsciiGrid(frame);
    expect(grid.columns).toBe(4);
    expect(grid.rows).toBe(2);
    expect(grid.colors![0]).toBe(0);
    expect(grid.colors![1]).toBe(255);
    expect(grid.colors![2]).toBe(128);
  });

  it('runs all built-in LIVE_PRESETS cleanly across time and pointer positions', () => {
    expect(LIVE_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of LIVE_PRESETS) {
      const f = evaluateCellFrame(preset.main, 24, 12, {
        time: 2.25,
        frame: 60,
        pointer: { x: 10, y: 5, pressed: true },
      });
      expect(f.lines.length).toBe(12);
      expect(f.chars.some(ch => ch !== ' ')).toBe(true);
      expect(preset.code).toContain('export function main');
    }
  });
});
