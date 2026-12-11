import { describe, expect, it } from 'vitest';
import { fieldCellShader } from './field-shaders';
import { PREMIUM_CLICKS, PREMIUM_HOVERS, clickEffect, premiumHover } from './premium-effects';

describe('premium effects', () => {
  it('make every hover and click with its tuned params, overridable and live', () => {
    for (const { value, params } of PREMIUM_HOVERS) {
      const fx = premiumHover(value);
      expect(fx.name).toBe(`hover-${value}`);
      expect({ ...fx.params }).toEqual(params);
      expect(Object.keys(fx.params).length).toBeLessThanOrEqual(8);
    }
    for (const { value, params } of PREMIUM_CLICKS) {
      const fx = clickEffect(value);
      expect({ ...fx.params }).toEqual(params);
      expect(fx.shade).toContain('tapAt(i)');
    }
    const glass = premiumHover('liquid-glass', { radius: 0.3 });
    expect(glass.params.radius).toBe(0.3);
    expect(() => premiumHover('nope' as never)).toThrow(/Unknown premium hover/);
    expect(() => clickEffect('nope' as never)).toThrow(/Unknown premium click/);
  });
  it('read the surface\'s depth where it shapes the light', () => {
    expect(premiumHover('gold-burnish').depth).toBe(true);
    expect(clickEffect('gold-bloom').depth).toBe(true);
    expect(premiumHover('liquid-glass').depth).toBe(false);
  });
  it('splice into the cell pass together, up to the limit', () => {
    const code = fieldCellShader(false, [premiumHover('liquid-glass'), premiumHover('silk-fold'), clickEffect('liquid-glass'), clickEffect('gold-bloom')]);
    expect(code).toContain('effect "hover-liquid-glass"');
    expect(code).toContain('effect "click-gold-bloom"');
  });
});
