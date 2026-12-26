// @ts-ignore The engine has no Node types; Vitest runs this in Node.
import { readdirSync, readFileSync } from 'node:fs';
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
    expect(FIELD_MARKS.indexOf('braille')).toBe(21);
    expect(FIELD_MARKS.indexOf('octant')).toBe(22);
    expect(FIELD_MARKS).toHaveLength(23);
    expect(cell).toContain('const float BAYER[16]=');
    expect(FIELD_COMPOSITE).toContain('float bayer8(ivec2 p)');
    expect(FIELD_COMPOSITE).toContain('float ign(vec2 p)');
  });
  it('encodes 2x4 sub-cell bitmasks for braille (21) and octant (22) in the cell pass and renders Retina dots and sub-blocks in the pixel pass', () => {
    const cell = fieldCellShader(false);
    const cellWithFx = fieldCellShader(false, [{ name: 'subcell-fx', params: {}, displace: 'at+=vec2(.01,0.);', shade: 'tone+=.15;', animate: false, depth: false, subscribe: () => () => {} }]);
    for (const shader of [cell, cellWithFx]) {
      expect(shader).toContain('if(uMark==21||uMark==22){');
      expect(shader).toContain('uMark==21||uMark==22?float(subMask)/255.:');
      expect(shader).toContain('subMask|=(1<<bit);');
      expect(shader).toContain('vec2(2.,4.)');
    }
    expect(FIELD_COMPOSITE).toContain('else if(uMark==21){');
    expect(FIELD_COMPOSITE).toContain('else if(uMark==22){');
    expect(FIELD_COMPOSITE).toContain('disc(local,dc,r)');
    expect(fieldCompositeShader(21)).toContain('const int uMark=21;');
    expect(fieldCompositeShader(22)).toContain('const int uMark=22;');
    expect(normalizeFieldSettings({ mark: 'braille' }).mark).toBe('braille');
    expect(normalizeFieldSettings({ mark: 'octant' }).mark).toBe('octant');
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
  it('supports uSurfScene == 3 (defineBackground shader), uClearMap mask, fxInk, signed hover/tap deltas, and surface chroma/glitch', () => {
    const cellPlain = fieldCellShader(false);
    const cellFx = fieldCellShader(false, [{ name: 'test-fx', params: {}, displace: '', shade: 'tone+=.2;ink=vec3(1.,0.,0.);inkAmount=.8;', animate: false, depth: false, subscribe: () => () => {} }]);
    // Cell pass propagates uClearMap + uVignette, signed hover/uTapOn/fx.shade delta, and fxInkAmount into outUnder when uStoreTone > 0.5.
    expect(cellPlain).toContain('float surfClearMask=uStoreTone>.5?');
    expect(cellPlain).toContain('uClearMapOn>0.?1.-uClearMapOn*smoothstep(0.,1.,keep):1.');
    expect(cellPlain).toContain('outUnder=uStoreTone>.5?vec4(tone,surfClearMask,clamp(surfDelta*.5+.5,0.,1.),surfInkAmt):vec4(under,underAlpha);');
    expect(cellFx).toContain('hoverWake=clamp(max(hoverWake,max(abs(fxD),clamp(fxInkAmount,0.,1.))),0.,1.);surfDelta+=fxD;');
    expect(cellFx).toContain('surfInkAmt=max(surfInkAmt,clamp(fxInkAmount,0.,1.));');

    // Surface pass handles uSurfScene == 3 via smooth B-spline cellTone, blends fxInk via sampleSurfInk, and applies clearMapVig + per-pixel uSurfClearMap + uSurfTone + uSurfPointer.
    const surfaceShader = fieldCompositeShader(0, true, 3);
    expect(surfaceShader).toContain('else if(uSurfScene==3){');
    expect(surfaceShader).toContain('rawVal=cellTone;');
    expect(surfaceShader).toContain('vec4 sampleSurfUnder(vec2 frag)');
    expect(surfaceShader).toContain('vec3 sampleSurfInk(vec2 frag)');
    expect(surfaceShader).toContain('float baseCalm=calm*min(clearMapVig,pxClear);');
    expect(surfaceShader).toContain('uniform sampler2D uSurfClearMap;');
    expect(surfaceShader).toContain('uniform vec4 uSurfTone;');
    expect(surfaceShader).toContain('uniform vec3 uSurfPointer;');
    expect(surfaceShader).toContain('vec2 lightPos=mix(orbitPos,uSurfPointer.xy,clamp(uSurfPointer.z,0.,1.));');
    expect(surfaceShader).toContain('palCol=mix(palCol,fxCol,fxMix);');

    // Glitch slip and chromatic split sample evalSurface() (finished surface when uSurface > 0, drawAt() when uSurface == 0).
    expect(surfaceShader).toContain('vec4 c=evalSurface(frag);');
    expect(surfaceShader).toContain('vec4 r=evalSurface(clamp(frag+o,vec2(0.),uResolution-1.)),b=evalSurface(clamp(frag-o,vec2(0.),uResolution-1.));');
    expect(surfaceShader).toContain('vec4 r=evalSurface(clamp(frag+d,vec2(0.),uResolution-1.)),b=evalSurface(clamp(frag-d,vec2(0.),uResolution-1.));');
    expect(fieldCompositeShader(0, true, 0)).toContain('vec4 evalSurface(vec2 f){return drawAt(f);}');
  });

  it('declares precision highp int in every #version 300 es fragment shader that uses uint bitwise shifts', () => {
    const srcRoot = new URL('..', import.meta.url);
    const walkTs = (dir: URL): URL[] => {
      const files: URL[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          files.push(...walkTs(new URL(`${entry.name}/`, dir)));
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
          files.push(new URL(entry.name, dir));
        }
      }
      return files;
    };

    const offending: string[] = [];
    let checkedUintShiftShaders = 0;
    for (const fileUrl of walkTs(srcRoot)) {
      const source = readFileSync(fileUrl, 'utf8');
      if (!source.includes('#version 300 es')) continue;
      for (const match of source.matchAll(/`(#version 300 es[\s\S]*?)`/g)) {
        const shader = match[1];
        const isVertexOnly = /\bgl_Position\b/.test(shader) && !/\bout\s+vec4\b|\blayout\s*\(\s*location/.test(shader);
        if (isVertexOnly) continue;
        if (/\buint\b/.test(shader) && /(?:>>|<<)/.test(shader)) {
          checkedUintShiftShaders++;
          if (!/precision\s+highp\s+int\s*;/.test(shader)) {
            offending.push(fileUrl.pathname);
          }
        }
      }
    }
    expect(checkedUintShiftShaders).toBeGreaterThanOrEqual(5);
    expect(offending).toEqual([]);

    // Also confirm all 4 mobile GPU hardened shaders explicitly declare precision highp int;
    for (const rel of ['../studio/dither-gpu.ts', '../kit/nca-field.ts', '../kit/procedural-hero.ts', '../kit/wave-transition.ts']) {
      const text = readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(text, rel).toContain('precision highp int;');
    }
  });

  it('binds uStoreTone and uSurface from linked pixelSurface (never settings.surface) so pending surface chunks never flash #00ff80 green', () => {
    expect(draw).toContain('u1f(gl, u.uStoreTone, pixelSurface > 0 ? 1 : 0);');
    expect(draw).toContain('u1i(gl, p.uSurface, pixelSurface);');
    expect(draw).not.toContain("u1f(gl, u.uStoreTone, settings.surface !== 'plain'");
    expect(draw).not.toContain('u1i(gl, p.uSurface, FIELD_SURFACES.indexOf(settings.surface))');
    expect(draw).toContain('if (pixelSurface > 0) {');
  });

  it('gates GlyphField.ready on pendingSurfaceLoad and pendingLookLoad and exports preloadFieldShaders()', async () => {
    expect(field).toContain('let pendingLookLoad = false;');
    expect(field).toContain('let pendingSurfaceLoad = false;');
    expect(field).toContain('pendingLookLoad = needLook && !looks && !lookEffectsSettled;');
    expect(field).toContain('pendingSurfaceLoad = wantedSurface > 0 && !readySurf && !surfaceShadersSettled;');
    expect(field).toContain('if (readyPending && !pendingSurfaceLoad && !pendingLookLoad && (!sourceToken || source))');
    expect(field).toContain('export async function preloadFieldShaders(): Promise<void>');

    const { preloadFieldShaders } = await import('./glyph-field');
    await preloadFieldShaders();
    // Second call resolves immediately from cache.
    await expect(preloadFieldShaders()).resolves.toBeUndefined();
  });
});
