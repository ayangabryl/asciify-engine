import { afterEach, describe, expect, it } from 'vitest';
import { DITHER_ALGORITHMS } from '../studio/model';
import { ditherImage } from './dither-image';

function makeMockDom() {
  let putData: { data: Uint8ClampedArray; width: number; height: number } | null = null;
  let webglRequested = false;

  class MockCanvas {
    width = 0;
    height = 0;
    dataset: Record<string, string> = {};
    attrs: Record<string, string> = {};
    style: Record<string, string> = { cssText: '' };
    removed = false;
    setAttribute(k: string, v: string) { this.attrs[k] = v; }
    getAttribute(k: string) { return this.attrs[k] ?? null; }
    remove() { this.removed = true; }
    getContext(kind: string) {
      if (kind.startsWith('webgl')) {
        webglRequested = true;
        return null;
      }
      if (kind !== '2d') return null;
      const self = this;
      return {
        clearRect() {},
        drawImage() {},
        getImageData(_x: number, _y: number, w: number, h: number) {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const t = Math.round(((x + y) / Math.max(1, w + h - 2)) * 255);
              data[i] = t;
              data[i + 1] = Math.round(t * 0.8);
              data[i + 2] = 255 - t;
              data[i + 3] = 255;
            }
          }
          return { data, width: w, height: h };
        },
        putImageData(img: { data: Uint8ClampedArray; width: number; height: number }) {
          putData = { data: new Uint8ClampedArray(img.data), width: self.width, height: self.height };
        },
      };
    }
  }

  const children: MockCanvas[] = [];
  const host = {
    clientWidth: 32,
    clientHeight: 24,
    style: {
      position: 'relative',
      isolation: '',
      getPropertyValue: () => '',
      setProperty(k: string, v: string) { (this as Record<string, unknown>)[k] = v; },
      removeProperty(k: string) { delete (this as Record<string, unknown>)[k]; },
    },
    querySelector: () => null,
    appendChild(node: MockCanvas) { children.push(node); return node; },
  } as unknown as HTMLElement;

  const img = {
    complete: true,
    naturalWidth: 32,
    naturalHeight: 24,
    width: 32,
    height: 24,
    alt: 'Gradient test',
    addEventListener() {},
    removeEventListener() {},
  } as unknown as HTMLImageElement;

  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevGcs = (globalThis as Record<string, unknown>).getComputedStyle;
  (globalThis as Record<string, unknown>).document = {
    createElement: (tag: string) => (tag === 'canvas' ? new MockCanvas() : {}),
  };
  (globalThis as Record<string, unknown>).getComputedStyle = () => ({
    position: 'relative',
    color: 'rgb(20, 20, 19)',
    getPropertyValue: () => '',
  });

  return {
    host,
    img,
    children,
    getPutData: () => putData,
    wasWebglRequested: () => webglRequested,
    restore() {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).getComputedStyle = prevGcs;
    },
  };
}

describe('ditherImage zero-WebGL algorithm path', () => {
  let cleanup: (() => void) | null = null;
  afterEach(() => { cleanup?.(); cleanup = null; });

  it('supports every studio dither algorithm via zero-WebGL OKLab Canvas2D without touching WebGL2', () => {
    const env = makeMockDom();
    cleanup = env.restore;

    for (const algorithm of DITHER_ALGORITHMS) {
      const handle = ditherImage(env.host, {
        src: env.img,
        algorithm,
        palette: ['#111111', '#f5f2eb'],
        colorSpace: 'oklab',
        linear: true,
        serpentine: true,
        scale: 2,
        reveal: 'none',
      });
      expect(handle.supported, algorithm).toBe(true);
      expect(handle.field, algorithm).toBeNull();
      const out = env.getPutData();
      expect(out, algorithm).not.toBeNull();
      expect(out!.width, algorithm).toBe(16);
      expect(out!.height, algorithm).toBe(12);
      // Every output pixel must belong to the requested 2-color palette.
      for (let i = 0; i < out!.data.length; i += 4) {
        const r = out!.data[i], g = out!.data[i + 1], b = out!.data[i + 2];
        const ok = (r === 0x11 && g === 0x11 && b === 0x11) || (r === 0xf5 && g === 0xf2 && b === 0xeb);
        expect(ok, `${algorithm} pixel (${r},${g},${b})`).toBe(true);
      }
      handle.destroy();
    }
    expect(env.wasWebglRequested()).toBe(false);
  });

  it('resolves named STUDIO_PALETTES and SHADER_PALETTES and updates cleanly', () => {
    const env = makeMockDom();
    cleanup = env.restore;

    const handle = ditherImage(env.host, {
      src: env.img,
      algorithm: 'atkinson',
      palette: 'gameboy',
      scale: 4,
      reveal: 'none',
    });
    expect(handle.supported).toBe(true);
    expect(env.getPutData()!.width).toBe(8);
    expect(env.getPutData()!.height).toBe(6);

    handle.update({ algorithm: 'blue-noise', palette: 'thermal-violet', scale: 2 });
    expect(env.getPutData()!.width).toBe(16);
    expect(env.getPutData()!.height).toBe(12);
    handle.destroy();
  });
});
