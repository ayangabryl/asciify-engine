import { describe, expect, it } from 'vitest';
import { rasterize } from './raster';
import { CHARACTER_SETS } from '../studio/characters';

const one = (char: string) => rasterize({ columns: 1, rows: 1, lines: [char], colors: null, background: 'dark' }, { size: 20, ink: [255, 255, 255], background: [0, 0, 0], color: false });
const ink = (frame: { data: Uint8Array | Uint8ClampedArray }) => { let sum = 0; for (let i = 0; i < frame.data.length; i += 4) sum += frame.data[i]; return sum; };
const same = (a: { data: ArrayLike<number> }, b: { data: ArrayLike<number> }) => a.data.length === b.data.length && Array.prototype.every.call(a.data, (v: number, i: number) => v === b.data[i]);

describe('pictures of the named sets', () => {
  const unknown = one('?');
  it('draws every character of every named set but kanji as itself, never the placeholder', () => {
    for (const [name, set] of Object.entries(CHARACTER_SETS)) {
      if (name === 'kanji') continue;
      for (const char of new Set(Array.from(set.chars))) {
        if (char === ' ' || char === '?') continue;
        const frame = one(char);
        expect(ink(frame), `${name} ${char}`).toBeGreaterThan(0);
        expect(same(frame, unknown), `${name} ${char} drawn as ?`).toBe(false);
      }
    }
  });
});
