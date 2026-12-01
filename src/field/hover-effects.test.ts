import { describe, expect, it } from 'vitest';
import { effectSource } from './field-effects';
import { FIELD_HOVER_EFFECTS, gravityHover, rippleHover, scatterHover } from './hover-effects';

describe('ready-made hover effects', () => {
  it('each call makes an effect of its own, with tunable params', () => {
    const a = gravityHover(), b = gravityHover({ radius: 0.3 });
    expect(a).not.toBe(b);
    expect(a.params).toEqual({ radius: 0.16, strength: 1 });
    expect(b.params.radius).toBe(0.3);
    let redraws = 0;
    const stop = a.subscribe(() => { redraws++; });
    a.params.strength = 0.5;
    expect(redraws).toBe(1);
    stop();
  });

  it('are valid effects: named, balanced, and written into the cell pass', () => {
    expect(Object.keys(FIELD_HOVER_EFFECTS)).toEqual(['gravity', 'ripple', 'scatter']);
    for (const make of [gravityHover, rippleHover, scatterHover]) {
      const effect = make();
      expect(effect.name).toMatch(/^hover-/);
      const source = effectSource([effect])!;
      expect(source.displace + source.shade).toContain(`effect "${effect.name}"`);
      expect(source.declarations).toContain('struct Fx0Params');
    }
    expect(rippleHover().animate).toBe(true);
    expect(gravityHover().animate).toBe(false);
  });
});
