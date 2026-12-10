import { describe, expect, it } from 'vitest';
import { analyzeContentPixels, silkVeil } from './silk-veil';

describe('silkVeil content analysis', () => {
  it('detects luminance, Sobel edges, gradients, and ambient edge color accurately', () => {
    // 16x16 synthetic image: warm dark umber border (#20140a) with a bright alabaster square in the center (#f0e8dc)
    const w = 16, h = 16;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const inside = x >= 5 && x <= 10 && y >= 5 && y <= 10;
        rgba[i] = inside ? 240 : 32;
        rgba[i + 1] = inside ? 232 : 20;
        rgba[i + 2] = inside ? 220 : 10;
        rgba[i + 3] = 255;
      }
    }

    const field = analyzeContentPixels(rgba, w, h);
    expect(field.width).toBe(w);
    expect(field.height).toBe(h);
    // Ambient halo should extract the warm dark umber border
    expect(field.ambientRgb).toEqual([32, 20, 10]);
    // Interior is bright, outer border is dark
    expect(field.luma[8 * w + 8]).toBeGreaterThan(0.85);
    expect(field.luma[1 * w + 1]).toBeLessThan(0.15);
    // Sobel edge magnitude peaks cleanly right on the boundary (x = 5, y = 8) and is 0 in flat center
    expect(field.edge[8 * w + 5]).toBeGreaterThan(0.5);
    expect(field.edge[8 * w + 8]).toBe(0);
    // Horizontal gradient points inward (+x) on the left edge
    expect(field.gradX[8 * w + 5]).toBeGreaterThan(0);
    // Smooth 3D depth-relief mask peaks cleanly over the foreground subject vs outer background
    expect(field.depth[8 * w + 8]).toBeGreaterThan(field.depth[0]);
    expect(field.depthGradX[8 * w + 5]).toBeGreaterThan(0);
    // Auto-detected key light origin locks near the centered bright square with warm alabaster highlight color
    expect(field.lightOrigin[0]).toBeGreaterThan(0.4);
    expect(field.lightOrigin[0]).toBeLessThan(0.6);
    expect(field.lightRgb[0]).toBeGreaterThan(220);
  });

  it('mounts ambient backdrop, 4-edge feathered mask, and cleans up on destroy', () => {
    if (typeof document === 'undefined') return;
    const host = document.createElement('div');
    const img = document.createElement('img');
    host.appendChild(img);
    document.body.appendChild(host);

    const handle = silkVeil(host, {
      mode: 'dots',
      state: 'refining',
      feather: true,
      ambientBleed: true,
      float: true,
      reducedMotion: true,
    });

    const canvases = host.querySelectorAll('canvas');
    expect(canvases.length).toBe(2);
    expect(host.dataset.veilState).toBe('refining');
    // Sharp subject in refining mode (no smearing blur)
    expect(img.style.filter).not.toContain('blur(');
    // 4-edge rectangular mask rather than oval vignette
    expect(img.style.maskImage || img.style.webkitMaskImage).toContain('linear-gradient');

    handle.setState('generating');
    expect(host.dataset.veilState).toBe('generating');
    expect(img.style.filter).toContain('blur(0.75px)');

    handle.setMode('ascii', 'kanji');
    handle.setMode('dither');
    handle.setVariant('cloth');
    handle.setVariant('lumen');

    handle.destroy();
    expect(host.querySelectorAll('canvas').length).toBe(0);
    expect(host.dataset.veilState).toBeUndefined();
    expect(img.style.filter).toBe('');
    expect(img.style.transform).toBe('');
    host.remove();
  });
});
