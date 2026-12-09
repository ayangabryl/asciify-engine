import { describe, expect, it } from 'vitest';
import { TopographicSim, topographic } from './topographic';
import { RibbonSim, ribbon } from './ribbon';
import { ZineSim, zine } from './zine';

describe('flexible editorial simulation backgrounds (topographic, ribbon, zine)', () => {
  it('exposes standard BackgroundPreset metadata', () => {
    expect(topographic.id).toBe('topographic');
    expect(ribbon.id).toBe('ribbon');
    expect(zine.id).toBe('zine');
    expect(topographic.cursor).toBe(true);
    expect(ribbon.cursor).toBe(true);
    expect(zine.cursor).toBe(true);
  });

  for (const [name, create] of [
    ['TopographicSim', () => new TopographicSim(1)],
    ['RibbonSim', () => new RibbonSim(1)],
    ['ZineSim', () => new ZineSim(1)],
  ] as const) {
    it(`${name} produces bounded 0..1 tones and reacts to pointer move & click`, () => {
      const sim = create();
      sim.resize(32, 20);
      const before = new Float32Array(32 * 20);
      sim.step(0.016, 1);
      sim.render(before);

      let min = Infinity;
      let max = -Infinity;
      for (const v of before) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(1);
      expect(max - min).toBeGreaterThan(0.15);

      sim.move(16, 10, 4, -2);
      sim.press(16, 10);
      sim.step(0.12, 1);
      const after = new Float32Array(32 * 20);
      sim.render(after);

      let diff = 0;
      for (let i = 0; i < before.length; i++) diff += Math.abs(after[i] - before[i]);
      expect(diff).toBeGreaterThan(0.5);

      sim.leave();
      expect(sim.step(0.016, 1)).toBe(true);
    });
  }
});
