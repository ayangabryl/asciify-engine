import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_GROUPS,
  CHARSET_GROUPS,
  CHARSETS,
  HOVER_GROUPS,
  HOVERS,
  PALETTE_GROUPS,
  PALETTES,
  STYLE_GROUPS,
  STYLES,
} from './taxonomy';
import { BACKGROUND_IDS } from './kit/background-config';

describe('Engine v5 unified taxonomy', () => {
  it('exposes all 25 curated backgrounds across 4 groups matching BACKGROUND_IDS', () => {
    const grouped = [
      ...BACKGROUND_GROUPS.shaders,
      ...BACKGROUND_GROUPS.atmospheric,
      ...BACKGROUND_GROUPS.editorial,
      ...BACKGROUND_GROUPS.simulation,
    ];
    expect(grouped).toHaveLength(25);
    expect(new Set(grouped)).toEqual(new Set(BACKGROUND_IDS));
    expect(BACKGROUND_GROUPS.shaders).toContain('shaderArcs');
    expect(BACKGROUND_GROUPS.shaders).toContain('shaderThermal');
    expect(BACKGROUND_GROUPS.shaders).toContain('shaderPrism');
    expect(BACKGROUND_GROUPS.shaders).toContain('shaderRibbon');
    expect(BACKGROUND_GROUPS.shaders).toContain('shaderGrain');
    expect(BACKGROUND_GROUPS.editorial).toContain('topographic');
    expect(BACKGROUND_GROUPS.editorial).toContain('ribbon');
    expect(BACKGROUND_GROUPS.editorial).toContain('zine');
  });

  it('exposes all 4 charset groups, 19 dither styles, 3 hover groups, and 3 palette families', () => {
    expect(Object.keys(CHARSET_GROUPS)).toEqual(['classic', 'blocks', 'geometric', 'scripts']);
    expect(CHARSETS.standard).toBeTruthy();
    expect(STYLE_GROUPS.dither).toHaveLength(19);
    expect(STYLES.length).toBeGreaterThanOrEqual(40);
    expect(HOVER_GROUPS.ink.length).toBeGreaterThan(0);
    expect(HOVER_GROUPS.physics.length).toBeGreaterThan(0);
    expect(HOVER_GROUPS.optics.length).toBeGreaterThan(0);
    expect(HOVERS.length).toBe(HOVER_GROUPS.ink.length + HOVER_GROUPS.physics.length + HOVER_GROUPS.optics.length);
    expect(Object.keys(PALETTE_GROUPS)).toEqual(['editorial', 'graphic', 'editor']);
    expect(PALETTES.cyanotype).toHaveLength(5);
  });
});
