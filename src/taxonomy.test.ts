import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_GROUPS,
  CHARSET_GROUPS,
  CHARSETS,
  FIELD_HOVER_IDS,
  HOVER_GROUPS,
  HOVERS,
  PALETTE_GROUPS,
  PALETTES,
  STUDIO_HOVER_IDS,
  STYLE_GROUPS,
  STYLES,
} from './taxonomy';
import { STUDIO_EXTRA_STYLE_IDS } from './studio/extra-styles';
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

  it('includes every canonical charset, all 27 studio extra styles, and explicit field vs studio hover lists', () => {
    const groupedCharsets = [
      ...CHARSET_GROUPS.classic,
      ...CHARSET_GROUPS.blocks,
      ...CHARSET_GROUPS.geometric,
      ...CHARSET_GROUPS.scripts,
    ];
    expect(new Set(groupedCharsets)).toEqual(new Set(Object.keys(CHARSETS)));
    for (const id of ['fish', 'lines', 'cross', 'diagonal', 'diamond', 'mixed', 'box', 'photo', 'dotsSolid'] as const) {
      expect(groupedCharsets).toContain(id);
    }

    expect(FIELD_HOVER_IDS).toHaveLength(12);
    expect(STUDIO_HOVER_IDS).toHaveLength(19);
    for (const id of ['liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold'] as const) {
      expect(HOVERS).toContain(id);
      expect(FIELD_HOVER_IDS).toContain(id);
    }

    for (const extraStyle of STUDIO_EXTRA_STYLE_IDS) {
      expect(STYLES, extraStyle).toContain(extraStyle);
    }
  });
});
