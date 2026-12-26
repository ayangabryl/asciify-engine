import { describe, expect, it, vi } from 'vitest';
import { spatialRelight } from './spatial-field';
import { contourField } from './contour-typography';
import { FakeElement, FakeImage, useFakeDom } from './fake-dom-2a';

const { element, as } = useFakeDom(vi.fn(), { on: false });

describe('spatialRelight', () => {
  it('wires external depthMap prop, supports source alias, reports dynamic supported, and restores inline styles on destroy()', () => {
    const host = element('DIV');
    const photo = new FakeImage();
    photo.naturalWidth = 32;
    photo.naturalHeight = 32;
    photo.complete = true;

    // External RGB-packed depth map canvas: bright right half, dark left half
    const depthCanvas = new FakeElement('CANVAS');
    depthCanvas.width = 32;
    depthCanvas.height = 32;

    // Provide distinct pixel reads for the two offscreen canvas getImageData calls:
    // 1st offscreen canvas reads the photo (flat mid-grey), 2nd reads depthMap (left=20, right=240).
    let sampleCall = 0;
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGetCtx(kind);
          if (kind === '2d' && ctx) {
            ctx.getImageData = (_x: number, _y: number, w = 32, h = 32) => {
              const call = ++sampleCall;
              const data = new Uint8ClampedArray(w * h * 4);
              for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                  const i = (y * w + x) * 4;
                  if (call % 2 === 1) {
                    // Photo buffer: flat grey
                    data[i] = 128; data[i + 1] = 128; data[i + 2] = 128; data[i + 3] = 255;
                  } else {
                    // Depth map buffer: right side much closer than left side
                    const d = x >= w / 2 ? 240 : 20;
                    data[i] = d; data[i + 1] = d; data[i + 2] = d; data[i + 3] = 255;
                  }
                }
              }
              return { data, width: w, height: h };
            };
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const handle = spatialRelight(as(host), {
      source: photo as unknown as HTMLImageElement,
      depthMap: depthCanvas as unknown as HTMLCanvasElement,
      resolution: 32,
    });

    expect(handle.supported).toBe(false); // WebGL2 unavailable in fake DOM
    expect(host.style.getPropertyValue('position')).toBe('relative');
    expect(handle.spatial).not.toBeNull();

    const sp = handle.spatial!;
    const midY = Math.floor(sp.height / 2);
    const leftDepth = sp.depth[midY * sp.width + 2]!;
    const rightDepth = sp.depth[midY * sp.width + (sp.width - 3)]!;
    // External depthMap MUST drive spatial depth (right side ~0.94, left side ~0.08)
    expect(rightDepth).toBeGreaterThan(0.8);
    expect(leftDepth).toBeLessThan(0.2);

    handle.update({ depthMap: null, reducedMotion: true });
    handle.destroy();
    expect(host.style.getPropertyValue('position')).toBe('');
  });

  it('attaches onload listener when update({ image }) receives an unloaded image and avoids running inference twice on async depthMap URL', () => {
    const host = element('DIV');
    const initialImg = new FakeImage();
    initialImg.naturalWidth = 32;
    initialImg.naturalHeight = 32;
    initialImg.complete = true;

    let readCount = 0;
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGetCtx(kind);
          if (kind === '2d' && ctx) {
            ctx.getImageData = (_x: number, _y: number, w = 32, h = 32) => {
              readCount++;
              return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h };
            };
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const createdDepthImgs: Array<{ onload: (() => void) | null; src: string; complete: boolean; naturalWidth: number; naturalHeight: number }> = [];
    class AsyncDepthImage {
      crossOrigin = '';
      decoding = '';
      complete = false;
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      set src(v: string) { this._src = v; }
      get src() { return this._src; }
      constructor() { createdDepthImgs.push(this); }
    }
    vi.stubGlobal('Image', AsyncDepthImage);

    const handle = spatialRelight(as(host), { image: initialImg as unknown as HTMLImageElement, resolution: 32 });
    const countAfterMount = readCount;
    expect(countAfterMount).toBe(1);

    // Updating depthMap to an async URL must NOT run SpatialMicroNet synchronously before onload fires
    handle.update({ depthMap: '/depth.png' });
    expect(readCount).toBe(countAfterMount);
    expect(createdDepthImgs).toHaveLength(1);
    createdDepthImgs[0].complete = true;
    createdDepthImgs[0].naturalWidth = 32;
    createdDepthImgs[0].naturalHeight = 32;
    createdDepthImgs[0].onload?.();
    // Photo read + depth map read = +2 reads total (only 1 SpatialMicroNet run!)
    expect(readCount).toBe(countAfterMount + 2);

    // Updating to an unloaded HTMLImageElement attaches a load listener and runs inference once load fires
    const unloaded = new FakeImage();
    unloaded.complete = false;
    unloaded.naturalWidth = 0;
    const beforeSwap = readCount;
    handle.update({ depthMap: null, image: unloaded as unknown as HTMLImageElement });
    expect(readCount).toBe(beforeSwap);
    unloaded.complete = true;
    unloaded.naturalWidth = 32;
    unloaded.naturalHeight = 32;
    unloaded.dispatch('load', {});
    expect(readCount).toBe(beforeSwap + 1);

    handle.destroy();

    // contourField also binds onload when update({ source }) receives an unloaded HTMLImageElement
    const cHost = element('DIV');
    const cField = contourField(as(cHost), { image: initialImg as unknown as HTMLImageElement, reducedMotion: true });
    const unloadedContour = new FakeImage();
    unloadedContour.complete = false;
    unloadedContour.naturalWidth = 0;
    const addSpy = vi.spyOn(unloadedContour, 'addEventListener');
    cField.update({ source: unloadedContour as unknown as HTMLImageElement });
    expect(addSpy).toHaveBeenCalledWith('load', expect.any(Function), { once: true });
    cField.destroy();
  });
});
