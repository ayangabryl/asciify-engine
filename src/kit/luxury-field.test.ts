import { describe, expect, it, vi } from 'vitest';
import { luxuryField, LUXURY_GLYPH_RAMP, LUXURY_MATERIALS, LUXURY_GLSL_CORE, materialToId } from './luxury-field';
import { infiniteAsciiCanvas } from './infinite-canvas';
import { foveatedAscii } from './foveated-ascii';
import { livingStill } from './living-still';
import { materialArtDirector } from './material-art';
import { glyphLightField } from './lightfield-3d';
import { flowLockedAscii } from './flow-locked-ascii';
import { contourField } from './contour-typography';
import { isStudioLuxuryStyle } from '../studio/luxury-gpu';
import { STUDIO_STYLES } from '../studio/model';
import { useFakeDom } from './fake-dom-2a';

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

describe('Standalone Wave-2/Wave-3 styleKeeper cleanup and dynamic supported reporting', () => {
  const { element, as } = useFakeDom(vi.fn(), { on: false });

  it('reports accurate dynamic supported (false without WebGL2 for GL-only fields, true with 2D fallback) and restores element.style.position on destroy()', () => {
    const cases = [
      { name: 'luxuryField', glOnly: true, mount: (el: HTMLElement) => luxuryField(el, { charset: 'braille', font: 'monospace' }) },
      { name: 'infiniteAsciiCanvas', glOnly: true, mount: (el: HTMLElement) => infiniteAsciiCanvas(el, { boards: [], charset: 'blocks', font: 'monospace' }) },
      { name: 'glyphLightField', glOnly: true, mount: (el: HTMLElement) => glyphLightField(el, { charset: 'braille', font: 'monospace' }) },
      { name: 'livingStill', glOnly: false, mount: (el: HTMLElement) => livingStill(el, { charset: 'braille', font: 'monospace' }) },
      { name: 'materialArtDirector', glOnly: false, mount: (el: HTMLElement) => materialArtDirector(el, { charset: 'braille', font: 'monospace' }) },
      { name: 'foveatedAscii', glOnly: false, mount: (el: HTMLElement) => foveatedAscii(el, { charset: 'braille', font: 'monospace', columns: 24 }) },
      { name: 'flowLockedAscii', glOnly: false, mount: (el: HTMLElement) => flowLockedAscii(el, { charset: 'braille', font: 'monospace', columns: 24 }) },
      { name: 'contourField', glOnly: false, mount: (el: HTMLElement) => contourField(el, { charset: 'braille', font: 'monospace', columns: 24 }) },
    ];

    for (const c of cases) {
      const host = element('DIV');
      const h = c.mount(as(host));
      expect(h.supported, `${c.name} supported while alive`).toBe(!c.glOnly);
      expect(host.style.getPropertyValue('position'), `${c.name} sets relative`).toBe('relative');
      h.update({ reducedMotion: true } as never);
      h.destroy();
      expect(h.supported, `${c.name} supported after destroy`).toBe(false);
      expect(host.style.getPropertyValue('position'), `${c.name} restores position`).toBe('');
    }
  });

  it('requests a transparent WebGL2 canvas and skips drawing until source image/video is ready', () => {
    let glAttrs: WebGLContextAttributes | undefined;
    let drawCalls = 0;
    const fakeGl = new Proxy({} as Record<string | symbol, unknown>, {
      get(_t, key) {
        if (typeof key !== 'string') return undefined;
        if (key === 'drawArrays') return () => { drawCalls++; };
        if (key === 'getShaderParameter' || key === 'getProgramParameter') return () => true;
        if (key.startsWith('create')) return () => ({});
        if (key === 'getUniformLocation') return () => ({});
        if (key === 'getExtension') return () => ({ loseContext: () => {} });
        return () => {};
      },
    });
    let pendingImg: { onload?: () => void; complete: boolean; naturalWidth: number; naturalHeight: number; src: string; crossOrigin: string } | null = null;
    class DeferredImage {
      complete = false;
      naturalWidth = 0;
      naturalHeight = 0;
      src = '';
      crossOrigin = '';
      onload?: () => void;
      constructor() { pendingImg = this; }
    }
    vi.stubGlobal('Image', DeferredImage);

    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as { getContext: (k: string, a?: unknown) => unknown }).getContext.bind(node);
        (node as unknown as { getContext: (k: string, a?: WebGLContextAttributes) => unknown }).getContext = (kind: string, attrs?: WebGLContextAttributes) => {
          if (kind === 'webgl2') { glAttrs = attrs; return fakeGl; }
          return origGet(kind, attrs);
        };
      }
      return node;
    }) as typeof document.createElement);

    try {
      const host = element('DIV');
      const h = luxuryField(as(host), { source: '/hero.webp', material: 'mercury', reducedMotion: true });
      expect(glAttrs?.alpha).toBe(true);
      expect(drawCalls).toBe(0);

      // Once the image finishes loading, the first real optical frame draws.
      expect(pendingImg).toBeTruthy();
      pendingImg!.complete = true;
      pendingImg!.naturalWidth = 800;
      pendingImg!.naturalHeight = 600;
      pendingImg!.onload?.();
      expect(drawCalls).toBe(1);
      h.destroy();
    } finally {
      createSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
