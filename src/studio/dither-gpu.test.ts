import { describe, expect, it, vi } from 'vitest';
import { createStudioGpuDither, isGpuDitherAlgorithm } from './dither-gpu';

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
});
