import { describe, expect, it, vi } from 'vitest';
import { analyzeContentPixels, mergeDepthMapPixels, silkVeil } from './silk-veil';
import { FakeElement, FakeImage, useFakeDom } from './fake-dom-2a';

describe('silkVeil content analysis', () => {
  it('detects luminance, Sobel edges, gradients, bilateral depth, subject mask, and ambient edge color accurately', () => {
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
    // Smooth 3D edge-preserving bilateral depth & subject mask peak cleanly over foreground vs background
    expect(field.depth[8 * w + 8]).toBeGreaterThan(field.depth[0]);
    expect(field.subjectMask[8 * w + 8]).toBeGreaterThan(field.subjectMask[0]);
    expect(field.depthRim[8 * w + 5]).toBeGreaterThan(field.depthRim[0]);
    expect(field.depthGradX[8 * w + 5]).toBeGreaterThan(0);
    // Auto-detected key light origin locks near the centered bright square with warm alabaster highlight color
    expect(field.lightOrigin[0]).toBeGreaterThan(0.4);
    expect(field.lightOrigin[0]).toBeLessThan(0.6);
    expect(field.lightRgb[0]).toBeGreaterThan(220);
  });

  it('merges both RGB-packed (Depth+SAM+Rim) and grayscale external depth maps cleanly', () => {
    const w = 16, h = 16;
    const flat = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
      flat[i] = 128; flat[i + 1] = 128; flat[i + 2] = 128; flat[i + 3] = 255;
    }
    const base = analyzeContentPixels(flat, w, h);

    // 1. RGB-packed map (R=depth gradient, G=SAM subject mask, B=silhouette rim)
    const rgbPacked = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const subject = x >= 6 && x <= 11 && y >= 4 && y <= 11;
        const rim = (x === 6 || x === 11) && y >= 4 && y <= 11;
        rgbPacked[i] = subject ? 230 : 30;
        rgbPacked[i + 1] = subject ? 255 : 0;
        rgbPacked[i + 2] = rim ? 240 : 0;
        rgbPacked[i + 3] = 255;
      }
    }
    const packed = mergeDepthMapPixels(base, rgbPacked);
    expect(packed.depth[8 * w + 8]).toBeCloseTo(230 / 255, 2);
    expect(packed.depth[1 * w + 1]).toBeCloseTo(30 / 255, 2);
    expect(packed.subjectMask[8 * w + 8]).toBe(1);
    expect(packed.subjectMask[1 * w + 1]).toBe(0);
    expect(packed.depthRim[8 * w + 6]).toBeCloseTo(240 / 255, 2);
    expect(packed.depthGradX[8 * w + 6]).toBeGreaterThan(0.5);

    // 2. Single-channel grayscale depth map (R=G=B=depth) derives subjectMask & depthRim automatically
    const gray = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = x >= 8 ? 220 : 25;
        gray[i] = v; gray[i + 1] = v; gray[i + 2] = v; gray[i + 3] = 255;
      }
    }
    const fromGray = mergeDepthMapPixels(base, gray);
    expect(fromGray.depth[8 * w + 12]).toBeCloseTo(220 / 255, 2);
    expect(fromGray.subjectMask[8 * w + 12]).toBeGreaterThan(0.95);
    expect(fromGray.subjectMask[8 * w + 2]).toBeLessThan(0.05);
    expect(fromGray.depthRim[8 * w + 8]).toBeGreaterThan(0.5);
  });

  it('mounts ambient backdrop, 4-edge feathered mask, supports setDepthMap, and cleans up on destroy', () => {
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
      depthMap: null,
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
    handle.setDepthMap('/images/depth/freckles-depth.webp');
    handle.update({ depthMap: null });

    handle.destroy();
    expect(host.querySelectorAll('canvas').length).toBe(0);
    expect(host.dataset.veilState).toBeUndefined();
    expect(img.style.filter).toBe('');
    expect(img.style.transform).toBe('');
    host.remove();
  });
});

describe('silkVeil audio reuse, source alias, and style restoration', () => {
  const { element, as } = useFakeDom(vi.fn(), { on: false });

  it('reuses HTMLMediaElement audio analyser via attachMediaAnalyser without throwing InvalidStateError', () => {
    const createdNodes = new WeakSet<object>();
    const createMediaElementSource = vi.fn((media: object) => {
      if (createdNodes.has(media)) {
        throw new DOMException('HTMLMediaElement already connected', 'InvalidStateError');
      }
      createdNodes.add(media);
      return { connect() {} };
    });
    class FakeMediaElement extends FakeElement {}
    class FakeAudioContext {
      destination = {};
      createAnalyser() {
        return { fftSize: 256, smoothingTimeConstant: 0.78, frequencyBinCount: 128, connect() {}, getByteFrequencyData() {} };
      }
      createMediaElementSource = createMediaElementSource;
      close = vi.fn(async () => {});
    }
    vi.stubGlobal('HTMLMediaElement', FakeMediaElement);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    (window as unknown as { AudioContext?: unknown }).AudioContext = FakeAudioContext;

    const media = new FakeMediaElement('AUDIO') as unknown as HTMLAudioElement;
    const hostA = element('DIV');
    const hostB = element('DIV');
    const imgA = new FakeImage();
    const imgB = new FakeImage();

    const a = silkVeil(as(hostA), { source: imgA as unknown as HTMLImageElement, audio: media, reducedMotion: true });
    expect(hostA.style.getPropertyValue('position')).toBe('relative');
    expect(() => silkVeil(as(hostB), { source: imgB as unknown as HTMLImageElement, audio: media, reducedMotion: true })).not.toThrow();
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);

    a.update({ audio: media, source: imgB as unknown as HTMLImageElement });
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);

    a.destroy();
    expect(hostA.style.getPropertyValue('position')).toBe('');
    expect(hostA.style.getPropertyValue('overflow')).toBe('');
  });

  it('supports webkitAudioContext fallback, closes AudioContext on MediaStream error, and binds onload when update({ image }) receives an unloaded image', () => {
    const close = vi.fn(async () => {});
    const resume = vi.fn(async () => {});
    class FakeMediaStream {}
    class WebkitCtx {
      createAnalyser() { return { fftSize: 256, frequencyBinCount: 128 }; }
      createMediaStreamSource() { throw new Error('boom'); }
      close = close;
      resume = resume;
    }
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('AudioContext', undefined);
    (window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }).AudioContext = undefined;
    (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext = WebkitCtx;

    const host = element('DIV');
    const imgA = new FakeImage();
    imgA.complete = true;
    imgA.naturalWidth = 16;
    imgA.naturalHeight = 16;
    const veil = silkVeil(as(host), {
      image: imgA as unknown as HTMLImageElement,
      audio: new FakeMediaStream() as unknown as MediaStream,
      reducedMotion: true,
    });
    expect(close).toHaveBeenCalledTimes(1);

    // update({ source }) with an unloaded image attaches a load listener
    const unloaded = new FakeImage();
    unloaded.complete = false;
    unloaded.naturalWidth = 0;
    const addSpy = vi.spyOn(unloaded, 'addEventListener');
    veil.update({ source: unloaded as unknown as HTMLImageElement });
    expect(addSpy).toHaveBeenCalledWith('load', expect.any(Function), { once: true });

    veil.destroy();
  });
});
