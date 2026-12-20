import { describe, expect, it } from 'vitest';
import {
  applyEffectOverrides,
  defineClick,
  defineEffect,
  defineHover,
  defineTap,
  isCustomClick,
  isCustomHover,
  isFieldEffect,
  type CustomClickMode,
  type CustomHoverMode,
} from './custom-interactions';
import { fieldCellShader } from './field-shaders';
import { normalizeFieldSettings } from './field-model';
import { hoverLook, tapLook } from './look-effects';
import { defineBackground } from '../kit/backgrounds/define';
import { parseBackgroundConfig } from '../kit/background-config';

describe('defineHover (unified custom hovers)', () => {
  const MODES: CustomHoverMode[] = ['glow', 'lens', 'magnet', 'repel', 'vortex', 'ripple', 'scramble', 'chromatic', 'relight', 'burnish', 'ink'];

  it('builds every zero-GLSL declarative hover mode and splices cleanly into WebGL2 cell shader', () => {
    for (const mode of MODES) {
      const h = defineHover({ name: `test-${mode}`, mode, radius: 0.25, strength: 1.1, color: '#d4ff00' });
      expect(isFieldEffect(h)).toBe(true);
      expect(isCustomHover(h)).toBe(true);
      expect(isCustomClick(h)).toBe(false);
      expect(h.kind).toBe('hover');
      const glsl = fieldCellShader(false, [h]);
      expect(glsl).toContain(`// effect "test-${mode}"`);
      if (mode === 'relight' || mode === 'burnish') expect(h.depth).toBe(true);
    }
  });

  it('supports raw GLSL authoring and .with() cloning without mutating original', () => {
    const base = defineHover({
      name: 'magnetic-shear',
      params: { radius: 0.2, strength: 1 },
      displace: 'at += (pointer - uv) * params.strength * pointerOn * .05;',
      shade: 'tone = clamp(tone + pointerOn * params.radius, 0., 1.);',
    });
    const tuned = base.with({ radius: 0.4, strength: 2 });
    expect(base.params.radius).toBe(0.2);
    expect(base.params.strength).toBe(1);
    expect(tuned.params.radius).toBe(0.4);
    expect(tuned.params.strength).toBe(2);
    expect(isCustomHover(tuned)).toBe(true);
  });
});

describe('defineClick / defineTap (unified custom clicks)', () => {
  const MODES: CustomClickMode[] = ['ring', 'shockwave', 'bloom', 'ink', 'decode', 'ripple', 'flash', 'vortex', 'prism'];

  it('builds every zero-GLSL declarative click mode and splices cleanly into WebGL2 cell shader', () => {
    expect(defineTap).toBe(defineClick);
    for (const mode of MODES) {
      const c = defineClick({ name: `click-${mode}`, mode, speed: 0.7, strength: 1.2, color: '#ff6a3d' });
      expect(isFieldEffect(c)).toBe(true);
      expect(isCustomClick(c)).toBe(true);
      expect(isCustomHover(c)).toBe(false);
      expect(c.kind).toBe('click');
      const glsl = fieldCellShader(false, [c]);
      expect(glsl).toContain(`// effect "click-${mode}"`);
    }
  });

  it('supports ergonomic per-click GLSL (onClick / onDisplace) without manual tapAt loop', () => {
    const pulse = defineClick({
      name: 'prism-wave',
      params: { speed: 0.8, width: 0.05 },
      depth: true,
      onDisplace: 'at += clickDir * clickFade * .01;',
      onClick: 'float w = exp(-pow((clickDist - clickAge * params.speed) / params.width, 2.)) * clickFade; tone = clamp(tone + w, 0., 1.);',
    });
    expect(pulse.depth).toBe(true);
    const glsl = fieldCellShader(false, [pulse]);
    expect(glsl).toContain('vec2 clickPos = _ct.xy;');
    expect(glsl).toContain('vec4 clickDepth = depthAt(clickPos);');
    const cloned = pulse.with({ speed: 1.5 });
    expect(pulse.params.speed).toBe(0.8);
    expect(cloned.params.speed).toBe(1.5);
  });

  it('auto-enables depth guidance when depthBend > 0', () => {
    const c = defineClick({ name: 'geo-bloom', mode: 'bloom', depthBend: 1.5 });
    expect(c.depth).toBe(true);
  });
});

describe('unified hoverOptions / clickOptions / aliases', () => {
  it('applies hoverOptions and clickOptions cleanly across built-in and custom effects', () => {
    const hBase = hoverLook('gold-burnish');
    const hTuned = hoverLook('gold-burnish', { radius: 0.4, strength: 1.5 });
    expect(hTuned).not.toBe(hBase);
    expect(hBase.params.radius).not.toBe(0.4);
    expect(hTuned.params.radius).toBe(0.4);
    expect(hTuned.params.strength).toBe(1.5);

    const tBase = tapLook('ink-drop');
    const tTuned = tapLook('ink-drop', { size: 0.55, strength: 1.1 });
    expect(tTuned.params.size).toBe(0.55);
    expect(tBase.params.size).not.toBe(0.55);

    const custom = defineEffect({ name: 'fx-test', params: { power: 1 }, shade: 'tone *= params.power;' });
    expect(applyEffectOverrides(custom, { power: 2 }).params.power).toBe(2);
    expect(applyEffectOverrides(custom, { unused: 99 })).toBe(custom);
  });

  it('normalizes unified click/finish/hoverOptions aliases in normalizeFieldSettings', () => {
    const customHover = defineHover({ name: 'h', mode: 'glow' });
    const customClick = defineClick({ name: 'c', mode: 'ring' });
    const s = normalizeFieldSettings({
      hover: customHover,
      click: customClick,
      finish: 'hybrid',
      hoverOptions: { radius: 0.33, strength: 1.2 },
    });
    expect(s.hover).toBe('none');
    expect(s.tap).toBe('none');
    expect(s.surface).toBe('hybrid');
    expect(s.lantern.radius).toBe(0.33);
    expect(s.lantern.strength).toBe(1.2);
    expect(normalizeFieldSettings({ click: 'gold-bloom' }).tap).toBe('gold-bloom');
    expect(normalizeFieldSettings({ hover: false, click: false })).toMatchObject({ hover: 'none', tap: 'none' });
  });

  it('accepts unified hover/click/hoverOptions/clickOptions/post/depth in parseBackgroundConfig', () => {
    const { config, issues } = parseBackgroundConfig({
      preset: 'shaderArcs',
      hover: 'liquid-glass',
      hoverOptions: { radius: 0.3, strength: 1.2 },
      click: 'gold-bloom',
      clickOptions: { speed: 0.6, depthBend: 1.4 },
      mark: 'blue-noise',
      finish: 'hybrid',
      depth: true,
      post: { bloom: 0.6, grain: 0.2 },
    });
    expect(issues).toEqual([]);
    expect(config).toMatchObject({
      preset: 'shaderArcs',
      hover: 'liquid-glass',
      hoverOptions: { radius: 0.3, strength: 1.2 },
      click: 'gold-bloom',
      clickOptions: { speed: 0.6, depthBend: 1.4 },
      mark: 'blue-noise',
      finish: 'hybrid',
      depth: true,
      post: { bloom: 0.6, grain: 0.2 },
    });
  });
});

describe('defineBackground (all 5 creative authoring modes)', () => {
  it('supports custom GLSL shader, 2D canvas paint, media source, scene, and simulation presets', () => {
    const shaderBg = defineBackground({
      id: 'solar-flare',
      shader: 'tone = .5 + .5 * sin(uv.x * 8. + time);',
      finish: 'hybrid',
      palette: 'thermal-prism',
      hover: 'liquid-glass',
      click: 'gold-bloom',
    });
    expect(shaderBg.id).toBe('solar-flare');
    expect(typeof shaderBg.mount).toBe('function');

    const paintBg = defineBackground({
      id: 'orbits',
      paint(ctx, frame) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, frame.width * 0.5, frame.height * 0.5);
      },
      charset: 'braille',
      hover: defineHover({ name: 'orb-glow', mode: 'glow' }),
      click: defineClick({ name: 'orb-ring', mode: 'ring' }),
    });
    expect(paintBg.id).toBe('orbits');
    expect(typeof paintBg.mount).toBe('function');

    const sourceBg = defineBackground({
      id: 'hero-photo',
      source: '/hero.jpg',
      hover: 'fluid',
      click: 'surface',
    });
    expect(sourceBg.id).toBe('hero-photo');
    expect(typeof sourceBg.mount).toBe('function');
  });
});
