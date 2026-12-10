import { describe, expect, it } from 'vitest';
import { LUXURY_GLYPH_RAMP, LUXURY_MATERIALS, LUXURY_GLSL_CORE, materialToId } from './luxury-field';
import { isStudioLuxuryStyle } from '../studio/luxury-gpu';
import { STUDIO_STYLES } from '../studio/model';

describe('Luxury 3D-Beveled Optical Materials', () => {
  it('exposes all 4 physically-based luxury materials with distinct shader IDs', () => {
    expect(LUXURY_MATERIALS.map((m) => m.id)).toEqual(['mercury', 'prism', 'foil', 'silk']);
    expect(materialToId('mercury')).toBe(0);
    expect(materialToId('prism')).toBe(1);
    expect(materialToId('foil')).toBe(2);
    expect(materialToId('silk')).toBe(3);
  });

  it('registers all 4 materials as first-class GPU-accelerated Studio styles', () => {
    for (const id of ['mercury', 'prism', 'foil', 'silk'] as const) {
      expect(isStudioLuxuryStyle(id)).toBe(true);
      expect(STUDIO_STYLES).toContain(id);
    }
    expect(isStudioLuxuryStyle('ascii')).toBe(false);
  });

  it('provides a 64-step glyph ramp and complete GLSL optical evaluator', () => {
    expect(LUXURY_GLYPH_RAMP.length).toBe(64);
    expect(LUXURY_GLSL_CORE).toContain('evalLuxuryMaterial');
    expect(LUXURY_GLSL_CORE).toContain('studioSoftboxEnv');
    expect(LUXURY_GLSL_CORE).toContain('ggxSpec');
  });
});
