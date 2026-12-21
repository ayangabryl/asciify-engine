// @ts-ignore The engine has no Node types; Vitest runs this in Node.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIELD_COMPOSITE, fieldCellShader, fieldCompositeShader, fieldFluidShader, registerSurfaceShaders, sceneId } from './field-shaders';
import { FIELD_SURFACE_BODY, FIELD_SURFACE_DECLS } from './field-surface-shaders';
import { FIELD_MARKS, FIELD_SCENES, normalizeFieldSettings } from './field-model';

registerSurfaceShaders(FIELD_SURFACE_DECLS, FIELD_SURFACE_BODY);

// Uniform locations are read from the linked program, so a misspelt name would be silently ignored by WebGL.
const declared = (shader: string) => new Set([...shader.matchAll(/uniform\s+\w+\s+([^;]+);/g)].flatMap(([, names]) => names.split(',').map(name => name.trim().replace(/\[\d+\]$/, ''))));
const used = (code: string, object: string) => new Set([...code.matchAll(new RegExp(`\\b${object}\\.(u[A-Z]\\w*)`, 'g'))].map(([, name]) => name));
const field = readFileSync(new URL('./glyph-field.ts', import.meta.url), 'utf8');
const draw = field.slice(field.indexOf('const draw = () =>'), field.indexOf('const drawable = () =>'));
const fluid = field.slice(field.indexOf('const stepFluid ='), field.indexOf('const draw = () =>'));

describe('glyph field programs', () => {
  it('weights every pointer response by the hover scope', () => {
    const cell = fieldCellShader(false);
    for (const use of ['vec2 v=raw.xy*uFluidTexel*vec2(aspect,1.)*hs', 'fluid.xyz*=hs', '.45*uLight.z*min(1.,uLightGain*1.6)*hs', 'spot=exp(-q2*1.6)*uLight.z*min(1.,uLightGain*1.6)*hs', 'glowL=min(glowL,1.)*hs', 'trailFold=t*t*(3.-2.*t)*hs'])
      expect(cell).toContain(use);
  });
  it('sets every uniform the cell pass declares, by its declared name', () => {
    const names = declared(fieldCellShader(false));
    expect([...used(draw, 'u')].filter(name => !names.has(name))).toEqual([]);
    expect([...names].filter(name => !used(draw, 'u').has(name))).toEqual([]);
  });
  it('sets every uniform the pixel pass declares, by its declared name', () => {
    const names = declared(FIELD_COMPOSITE);
    expect([...used(draw, 'p')].filter(name => !names.has(name))).toEqual([]);
    expect([...names].filter(name => !used(draw, 'p').has(name))).toEqual([]);
    const surfOnly = new Set([...declared(fieldCompositeShader(0, true, 3))].filter(name => !names.has(name)));
    expect([...used(draw, 'sp')].filter(name => !surfOnly.has(name))).toEqual([]);
    expect([...surfOnly].filter(name => !used(draw, 'sp').has(name))).toEqual([]);
  });
  it('sets every uniform the single-pass wake declares', () => {
    const names = declared(fieldFluidShader(true));
    expect([...used(fluid, 'at')].filter(name => !names.has(name))).toEqual([]);
    expect([...names].filter(name => !used(fluid, 'at').has(name))).toEqual([]);
  });
  it('draws every mark in one branch of the pixel pass, indexed as FIELD_MARKS orders them', () => {
    const branches = new Set([...FIELD_COMPOSITE.matchAll(/uMark==(\d+)/g)].map(([, n]) => Number(n)));
    for (let i = 0; i < FIELD_MARKS.length; i++) expect(branches.has(i)).toBe(true);
    expect(Math.max(...branches)).toBe(FIELD_MARKS.length - 1);
    expect(draw).toContain('u1i(gl, p.uMark, FIELD_MARKS.indexOf(settings.mark))');
    expect(draw).toContain('u1i(gl, u.uMark, FIELD_MARKS.indexOf(settings.mark))');
    // No mark samples anything but its own cell, so styles cost no extra passes or textures.
    expect(FIELD_COMPOSITE.match(/texelFetch\(uCells/g)).toHaveLength(1);
  });
  it('scatters a fixed character per cell and carries scatter and inlay tone as ink strength the pixel pass reads back', () => {
    const cell = fieldCellShader(false);
    expect(cell).toContain('if(uOrder>1.5){');
    expect(cell).toContain('if(uOrder>1.5||(uOrder>.5&&uMark==0)||uMark==17)ink=mix(base,hue,uSourceColor)*tone;');
    expect(FIELD_COMPOSITE).toContain('uniform vec4 uFade;');
    expect(draw).toContain("settings.glyphOrder === 'scatter' && settings.mark === 'glyph' ? 2 : 0");
    expect(FIELD_MARKS.indexOf('inlay')).toBe(17);
    expect(FIELD_MARKS.indexOf('bayer')).toBe(19);
    expect(FIELD_MARKS.indexOf('blue-noise')).toBe(20);
    expect(cell).toContain('const float BAYER[16]=');
    expect(FIELD_COMPOSITE).toContain('float bayer8(ivec2 p)');
    expect(FIELD_COMPOSITE).toContain('float ign(vec2 p)');
  });
  it('generates every scene in its own branch of the cell pass, and keeps every scene a setting', () => {
    const cell = fieldCellShader(false);
    const ids = FIELD_SCENES.map(sceneId);
    expect(new Set(ids).size).toBe(FIELD_SCENES.length);
    for (const scene of FIELD_SCENES) {
      expect(normalizeFieldSettings({ scene }).scene).toBe(scene);
      // 'none' draws nothing; every other scene has a branch in both the cell pass and the Retina surface pass.
      if (scene !== 'none') {
        expect(cell).toContain(`uScene==${sceneId(scene)}){`);
        expect(FIELD_SURFACE_DECLS).toContain(`uSurfScene==${sceneId(scene)}){`);
      }
    }
    expect(field).toContain('u1i(gl, u.uScene, source ? 0 : sceneId(settings.scene))');
  });
  it('writes ink and what lies under it from the cell pass, which the pixel pass reads per cell', () => {
    for (const packed of [false, true]) {
      const cell = fieldCellShader(packed);
      expect(cell).toContain('layout(location=0) out vec4 outInk;');
      expect(cell).toContain('layout(location=1) out vec4 outUnder;');
      expect(cell).toContain('layout(location=2) out vec4 outGlow;');
      expect(cell).not.toContain('uAtlas');
    }
    expect(FIELD_COMPOSITE).toContain('texelFetch(uCells,ivec2(cell),0)');
    // The pixel pass never reads the source or runs scenes; its only filtered reads are bloom's, of the cells' own light.
    expect(FIELD_COMPOSITE).not.toMatch(/fbm|uSource\b/);
    expect(FIELD_COMPOSITE.match(/textureLod\((\w+)/g)?.every(call => call === 'textureLod(uGlow')).toBe(true);
  });
});
