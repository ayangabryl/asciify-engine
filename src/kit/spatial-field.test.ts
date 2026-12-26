import { describe, expect, it, vi } from 'vitest';
import { spatialRelight } from './spatial-field';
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
});
