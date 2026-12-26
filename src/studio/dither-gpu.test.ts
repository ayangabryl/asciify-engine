import { describe, expect, it, vi } from 'vitest';
import { buildStudioGpuDitherUniforms, createStudioGpuDither, isGpuDitherAlgorithm } from './dither-gpu';
import { createStudioGpuLuxury } from './luxury-gpu';
import { DEFAULT_STUDIO_SETTINGS } from './model';
import { PALETTES } from '../taxonomy';
import { SHADER_PALETTES } from '../kit/shader-palettes';

describe('studio GPU dither fast-path', () => {
  it('classifies ordered and screen algorithms as GPU-eligible and error-diffusion as CPU', () => {
    for (const algo of ['bayer2', 'bayer4', 'bayer8', 'bayer16', 'blue-noise', 'halftone', 'lines', 'vertical-lines', 'diagonal-lines', 'radial', 'noise']) {
      expect(isGpuDitherAlgorithm(algo), algo).toBe(true);
    }
    for (const algo of ['none', 'atkinson', 'floyd-steinberg', 'stucki', 'jarvis', 'sierra', 'sierra-lite', 'burkes', 'riemersma']) {
      expect(isGpuDitherAlgorithm(algo), algo).toBe(false);
    }
  });

  it('returns null safely when WebGL2 / DOM is absent (SSR & Node)', () => {
    expect(createStudioGpuDither()).toBeNull();
  });

  it('attempts OffscreenCanvas in Worker environments where document is undefined', () => {
    const getContext = vi.fn(() => null);
    class FakeOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) { this.width = w; this.height = h; }
      getContext = getContext;
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    try {
      expect(createStudioGpuDither()).toBeNull();
      expect(getContext).toHaveBeenCalledWith('webgl2', expect.any(Object));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resolves PALETTES and SHADER_PALETTES in buildStudioGpuDitherUniforms', () => {
    const dracula = buildStudioGpuDitherUniforms({ ...DEFAULT_STUDIO_SETTINGS.dither, algorithm: 'bayer8', palette: 'dracula' }, 0);
    expect(dracula.paletteCount).toBe(PALETTES.dracula.length);
    const tv = buildStudioGpuDitherUniforms({ ...DEFAULT_STUDIO_SETTINGS.dither, algorithm: 'bayer8', palette: 'thermal-violet' }, 0);
    expect(tv.paletteCount).toBe(SHADER_PALETTES['thermal-violet'].length);
  });

  it('createStudioGpuLuxury deletes first shader when sibling fails and guards gl.isContextLost() in render()', () => {
    const deletedShaders: unknown[] = [];
    let shaderIdx = 0;
    const failSiblingGl = {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      COMPILE_STATUS: 3,
      createShader: () => ({ id: ++shaderIdx }),
      shaderSource() {},
      compileShader() {},
      getShaderParameter: (s: { id: number }) => s.id === 1, // VS passes, FS fails
      deleteShader: (s: unknown) => { deletedShaders.push(s); },
    };
    class FailCanvas {
      width = 1;
      height = 1;
      getContext() { return failSiblingGl; }
    }
    vi.stubGlobal('OffscreenCanvas', FailCanvas);
    try {
      expect(createStudioGpuLuxury()).toBeNull();
      // Both FS (inside compile) and VS (sibling cleanup) must be deleted
      expect(deletedShaders).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }

    // Context-lost guard in render()
    let contextLost = false;
    const drawArrays = vi.fn();
    const okGl = new Proxy({
      VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
      TEXTURE0: 10, TEXTURE1: 11, TEXTURE_2D: 12, RGBA: 13, UNSIGNED_BYTE: 14,
      LINEAR: 15, LINEAR_MIPMAP_LINEAR: 16, CLAMP_TO_EDGE: 17, TRIANGLES: 18,
      TEXTURE_MIN_FILTER: 19, TEXTURE_MAG_FILTER: 20, TEXTURE_WRAP_S: 21, TEXTURE_WRAP_T: 22,
      createShader: () => ({}),
      createProgram: () => ({}),
      createTexture: () => ({}),
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      getUniformLocation: () => ({}),
      isContextLost: () => contextLost,
      drawArrays,
    } as Record<string, unknown>, {
      get(target, prop: string) {
        return prop in target ? target[prop] : () => {};
      },
    });
    class OkCanvas {
      width = 1;
      height = 1;
      getContext(kind: string) {
        if (kind === 'webgl2') return okGl;
        return {
          clearRect() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, fillText() {},
          getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        };
      }
    }
    vi.stubGlobal('OffscreenCanvas', OkCanvas);
    try {
      const lux = createStudioGpuLuxury();
      expect(lux).not.toBeNull();
      contextLost = true;
      const out = lux!.render({
        style: 'mercury',
        source: new OkCanvas() as unknown as OffscreenCanvas,
        width: 32,
        height: 32,
        cellW: 8,
        cellH: 12,
        time: 0,
        lightTheme: false,
        tint: [1, 1, 1],
        lightX: 0.5,
        lightY: 0.5,
      });
      expect(out).toBeNull();
      expect(drawArrays).not.toHaveBeenCalled();
      lux!.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
