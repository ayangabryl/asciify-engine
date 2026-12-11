import { describe, expect, it } from 'vitest';
import { fieldCellShader } from './field-shaders';
import { FIELD_HOVERS, FIELD_TAPS, normalizeFieldSettings } from './field-model';
import { hoverLook, tapLook } from './look-effects';
import { SHADER_HOVERS, SHADER_TAPS } from './pointer-looks';

describe('shader hovers and taps', () => {
  it('are part of the field\'s one hover and tap lineup', () => {
    for (const name of SHADER_HOVERS) {
      expect(FIELD_HOVERS.some(h => h.value === name)).toBe(true);
      expect(normalizeFieldSettings({ hover: name }).hover).toBe(name);
    }
    for (const name of SHADER_TAPS) {
      expect(FIELD_TAPS.some(t => t.value === name)).toBe(true);
      expect(normalizeFieldSettings({ tap: name }).tap).toBe(name);
    }
    expect(normalizeFieldSettings({ tap: 'nope' as never }).tap).toBe('surface');
  });
  it('keep one effect per look, reading depth where it shapes the light', () => {
    expect(hoverLook('gold-burnish')).toBe(hoverLook('gold-burnish'));
    expect(hoverLook('gold-burnish').depth).toBe(true);
    expect(tapLook('gold-bloom').depth).toBe(true);
    expect(hoverLook('liquid-glass').depth).toBe(false);
    expect(hoverLook('gravity').name).toBe('hover-gravity');
    for (const name of SHADER_TAPS) expect(tapLook(name).shade).toContain('tapAt(i)');
  });
  it('splice into the cell pass together', () => {
    const code = fieldCellShader(false, [hoverLook('liquid-glass'), tapLook('gold-bloom')]);
    expect(code).toContain('effect "hover-liquid-glass"');
    expect(code).toContain('effect "tap-gold-bloom"');
  });
});
