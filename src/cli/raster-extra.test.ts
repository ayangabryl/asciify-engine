import { describe, expect, it } from 'vitest';
import { rasterize } from './raster';
import { CHARACTER_SETS } from '../studio/characters';
import { OCTANT_MAP } from '../headless/blocks';
import { getUnicodeShapePreset } from '../headless/unicode-shapes';

const one = (char: string, cellAspect?: number) =>
  rasterize({ columns: 1, rows: 1, lines: [char], colors: null, background: 'dark', cellAspect }, { size: 20, ink: [255, 255, 255], background: [0, 0, 0], color: false });
const ink = (frame: { data: Uint8Array | Uint8ClampedArray }) => { let sum = 0; for (let i = 0; i < frame.data.length; i += 4) sum += frame.data[i]; return sum; };
const same = (a: { data: ArrayLike<number> }, b: { data: ArrayLike<number> }) => a.data.length === b.data.length && Array.prototype.every.call(a.data, (v: number, i: number) => v === b.data[i]);

describe('pictures of the named sets', () => {
  const unknown = one('?');
  it('draws every character of EVERY named set (including kanji, box, diagonal, diamond) as itself, never the placeholder', () => {
    for (const [name, set] of Object.entries(CHARACTER_SETS)) {
      for (const char of new Set(Array.from(set.chars))) {
        if (char === ' ' || char === '?') continue;
        const frame = one(char);
        expect(ink(frame), `${name} ${char}`).toBeGreaterThan(0);
        expect(same(frame, unknown), `${name} ${char} drawn as ?`).toBe(false);
      }
    }
  });

  it('draws every unicode-shapes kanji and katakana glyph, box-drawing char, and Unicode 16.0 octant without placeholder', () => {
    for (const presetName of ['kanji', 'katakana'] as const) {
      const preset = getUnicodeShapePreset(presetName);
      for (const char of preset.chars) {
        if (char === ' ') continue;
        const frame = one(char);
        expect(ink(frame), `${presetName} ${char}`).toBeGreaterThan(0);
        expect(same(frame, unknown), `${presetName} ${char} drawn as ?`).toBe(false);
      }
    }
    for (let bits = 1; bits < 256; bits++) {
      const char = OCTANT_MAP[bits];
      const frame = one(char);
      expect(ink(frame), `octant ${bits} ${char}`).toBeGreaterThan(0);
      expect(same(frame, unknown), `octant ${bits} ${char} drawn as ?`).toBe(false);
    }
    for (let cp = 0x2500; cp <= 0x257f; cp++) {
      const char = String.fromCodePoint(cp);
      const frame = one(char);
      expect(ink(frame), `box U+${cp.toString(16)} ${char}`).toBeGreaterThan(0);
      expect(same(frame, unknown), `box U+${cp.toString(16)} ${char} drawn as ?`).toBe(false);
    }
  });

  it('respects grid.cellAspect when sizing output cells (square cells for Kanji)', () => {
    const square = one('霧', 1);
    const tall = one('A', 2);
    expect(square.width).toBe(20);
    expect(square.height).toBe(20);
    expect(tall.width).toBe(10);
    expect(tall.height).toBe(20);
  });
});
