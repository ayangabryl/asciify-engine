import { describe, expect, it } from 'vitest';
import { FIELD_SCENES } from '../../field/field-model';
import { sceneTones } from './cpu-scenes';

const grid = { cols: 96, rows: 40, width: 960, height: 600, cellWidth: 10, cellHeight: 15, scale: 1 };
const draw = (scene: typeof FIELD_SCENES[number], time: number) => { const out = new Float32Array(grid.cols * grid.rows).fill(-1); sceneTones(scene, out, grid, time); return out; };

describe('the scenes on the CPU', () => {
  for (const scene of FIELD_SCENES) {
    it(`${scene}: tones stay in range, draw something and move`, () => {
      const a = draw(scene, 3), b = draw(scene, 9);
      expect(a.every(v => v >= 0 && v <= 1 && Number.isFinite(v))).toBe(true);
      if (scene === 'none') { expect(a.every(v => v === 0)).toBe(true); return; }
      const lit = a.filter(v => v > 0.1).length / a.length;
      // Something to see, and never a filled screen: a background leaves room for the page.
      expect(lit).toBeGreaterThan(0.004);
      expect(lit).toBeLessThan(0.9);
      expect(a.some((v, i) => Math.abs(v - b[i]) > 0.05)).toBe(true);
    });
  }

  it('is the same picture for the same time, on any grid size', () => {
    expect(Array.from(draw('halo', 5))).toEqual(Array.from(draw('halo', 5)));
    const small = new Float32Array(12);
    sceneTones('caustics', small, { ...grid, cols: 4, rows: 3 }, 2);
    sceneTones('contour', small, { ...grid, cols: 1, rows: 1 }, 2);
    expect(small.every(Number.isFinite)).toBe(true);
  });
});
