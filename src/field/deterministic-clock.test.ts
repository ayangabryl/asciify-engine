import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARACTER_SETS } from '../studio/characters';
import { FrameScale, ambientFactor, getRenderMode, setRenderMode } from './field-gl';
import { normalizeFieldSettings, resolveDeterministicTime, seedOffset } from './field-model';
import { calibrateGlyphOrder, fieldGlyphPainter, mountGlyphField, paintGlyphAtlas } from './glyph-field';
import { wrappedField } from '../kit/wrapped-field';

type UniformLog = Map<string, number | number[]>;

function createTrackedGl() {
  const constants = new Map<string, number>();
  const uniforms: UniformLog = new Map();
  const locNames = new Map<object, string>();
  const boundUnitTextures = new Map<number, object | null>();
  const textureUploads: { texture: object | null; width: number; height: number; data: unknown }[] = [];
  let activeUnit = 0;
  let draws = 0;
  const knownUniforms = ['uTime', 'uClock', 'uPulse', 'uBlueNoise', 'uSource', 'uResolution'];
  const locations = new Map<string, object>();
  for (const name of knownUniforms) {
    const loc = { name };
    locations.set(name, loc);
    locNames.set(loc, name);
  }
  const gl = new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (typeof key !== 'string') return undefined;
      const texUnit = /^TEXTURE(\d+)$/.exec(key);
      if (texUnit) return 0x84c0 + Number(texUnit[1]);
      if (/^[A-Z0-9_]+$/.test(key)) {
        if (!constants.has(key)) constants.set(key, 0x9000 + constants.size);
        return constants.get(key);
      }
      if (key === 'activeTexture') return (unit: number) => { activeUnit = unit - 0x84c0; };
      if (key === 'bindTexture') return (_target: number, tex: object | null) => { boundUnitTextures.set(activeUnit, tex); };
      if (key === 'texImage2D') return (...args: unknown[]) => {
        const tex = boundUnitTextures.get(activeUnit) ?? null;
        if (args.length === 9) {
          textureUploads.push({ texture: tex, width: Number(args[3]), height: Number(args[4]), data: args[8] });
        }
      };
      if (key === 'drawArrays') return () => { draws++; };
      if (key === 'getExtension') return () => null;
      if (key === 'isContextLost') return () => false;
      if (key === 'getContextAttributes') return () => null;
      if (key === 'getParameter') return () => 'Google SwiftShader';
      if (key === 'getShaderParameter') return () => true;
      if (key === 'getProgramParameter') return (_: unknown, name: number) => (name === constants.get('ACTIVE_UNIFORMS') ? knownUniforms.length : true);
      if (key === 'getActiveUniform') return (_: unknown, index: number) => ({ name: knownUniforms[index] });
      if (key === 'getUniformLocation') return (_: unknown, name: string) => locations.get(name) ?? null;
      if (key === 'uniform1f' || key === 'uniform1i') return (loc: object, v: number) => {
        const name = locNames.get(loc);
        if (name) uniforms.set(name, v);
      };
      if (key === 'uniform4fv') return (loc: object, v: Float32Array) => {
        const name = locNames.get(loc);
        if (name) uniforms.set(name, Array.from(v));
      };
      if (key === 'checkFramebufferStatus') return () => {
        if (!constants.has('FRAMEBUFFER_COMPLETE')) constants.set('FRAMEBUFFER_COMPLETE', 0x9000 + constants.size);
        return constants.get('FRAMEBUFFER_COMPLETE');
      };
      if (key.startsWith('create')) return () => ({ id: Math.random() });
      return target[key] ?? (() => null);
    },
  });
  return {
    gl,
    uniforms,
    boundUnitTextures,
    textureUploads,
    get draws() { return draws; },
    resetDraws() { draws = 0; },
  };
}

const fake2d = () => new Proxy({} as Record<string | symbol, unknown>, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'measureText') return () => ({ width: 8, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 2 });
    if (key === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return () => {};
  },
  set(target, key, value) { target[key] = value; return true; },
});

const listeners = () => {
  const map = new Map<string, Set<(event: unknown) => void>>();
  return {
    map,
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => { map.get(type)?.delete(fn); },
    fire: (type: string, event: unknown) => { for (const fn of [...map.get(type) ?? []]) fn(event); },
  };
};

const fakeCanvas = (gl?: unknown, onGetContext?: (type: string, attrs?: WebGLContextAttributes) => void) => ({
  width: 300,
  height: 150,
  clientWidth: 300,
  clientHeight: 150,
  dataset: {} as Record<string, string>,
  setAttribute() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 150 }),
  getContext: (type: string, attrs?: WebGLContextAttributes) => {
    onGetContext?.(type, attrs);
    return type === 'webgl2' ? gl ?? null : fake2d();
  },
  ...listeners(),
});

let frames: FrameRequestCallback[];
let now: number;
let win: ReturnType<typeof listeners>;
let doc: ReturnType<typeof listeners>;
let savedBlueNoise: typeof fieldGlyphPainter.blueNoise;

beforeEach(() => {
  frames = [];
  now = 0;
  doc = listeners();
  win = listeners();
  savedBlueNoise = fieldGlyphPainter.blueNoise;
  setRenderMode({ allowSoftware: false, preserveDrawingBuffer: false, disableAdaptiveDegradation: false });
  vi.stubGlobal('document', { createElement: () => fakeCanvas(), hidden: false, ...doc });
  vi.stubGlobal('window', win);
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  for (const name of ['HTMLElement', 'HTMLImageElement', 'HTMLVideoElement']) vi.stubGlobal(name, class {});
});

afterEach(() => {
  fieldGlyphPainter.blueNoise = savedBlueNoise;
  setRenderMode({ allowSoftware: false, preserveDrawingBuffer: false, disableAdaptiveDegradation: false });
  vi.unstubAllGlobals();
});

describe('field-model charset resolution and deterministic clock options', () => {
  it('resolves named CHARACTER_SETS keys to actual glyph ramps while preserving custom raw strings', () => {
    expect(normalizeFieldSettings({ charset: 'braille' }).charset).toBe(CHARACTER_SETS.braille.chars);
    expect(normalizeFieldSettings({ charset: 'blocks' }).charset).toBe(CHARACTER_SETS.blocks.chars);
    expect(normalizeFieldSettings({ charset: 'dots' }).charset).toBe(CHARACTER_SETS.dots.chars);
    const kanji = normalizeFieldSettings({ charset: 'kanji', cellAspect: 0.6 });
    expect(kanji.charset).toBe(CHARACTER_SETS.kanji.chars);
    expect(kanji.cellAspect).toBeGreaterThanOrEqual(1);
    // Custom strings not in CHARACTER_SETS stay intact verbatim (no forced leading space!).
    expect(normalizeFieldSettings({ charset: ' .:-=+*#%@' }).charset).toBe(' .:-=+*#%@');
    expect(normalizeFieldSettings({ charset: 'HELLO' }).charset).toBe('HELLO');
  });

  it('computes reproducible seed offsets and deterministic times from time or frame/fps', () => {
    expect(seedOffset(undefined)).toBe(0);
    expect(seedOffset(0)).toBe(0);
    expect(seedOffset(42)).toBe(seedOffset(42));
    expect(seedOffset(42)).not.toBe(seedOffset(43));
    expect(resolveDeterministicTime({ time: 2.25, frame: 10, fps: 30 })).toBe(2.25);
    expect(resolveDeterministicTime({ time: undefined, frame: 15, fps: 30 })).toBe(0.5);
    expect(resolveDeterministicTime({ time: undefined, frame: undefined, fps: 30 })).toBeUndefined();
  });

  it('switches cleanly between frame and time on partial updates', () => {
    const atTime = normalizeFieldSettings({ time: 1.5 });
    expect(atTime.time).toBe(1.5);
    expect(atTime.frame).toBeUndefined();
    const atFrame = normalizeFieldSettings({ frame: 30, fps: 60 }, atTime);
    expect(atFrame.frame).toBe(30);
    expect(atFrame.fps).toBe(60);
    expect(atFrame.time).toBeUndefined();
    expect(resolveDeterministicTime(atFrame)).toBe(0.5);
  });
});

describe('per-glyph ink calibration', () => {
  it('orders glyphs monotonically by measured alpha ink while keeping leading whitespace first', () => {
    expect(calibrateGlyphOrder([' ', '@', '.', '#', '-'], [0, 900, 80, 650, 220])).toEqual([' ', '.', '-', '#', '@']);
    // Ties keep original relative order; all-zero stubs leave order untouched.
    expect(calibrateGlyphOrder([' ', 'a', 'b', 'c'], [0, 0, 0, 0])).toEqual([' ', 'a', 'b', 'c']);
  });

  it('repaints paintGlyphAtlas in calibrated monotonic ink order when calibrateCharset is enabled', () => {
    const drawnTexts: string[] = [];
    const inkByChar: Record<string, number> = { ' ': 0, '@': 220, '.': 20, '#': 160, '-': 70 };
    const layout = { width: 4, height: 4, columns: 5, rows: 1, atlasWidth: 20, atlasHeight: 4 };
    const cellInks = new Uint8ClampedArray(20 * 4 * 4);
    let currentIndex = 0;

    const fakeCtx = {
      fillStyle: '#fff',
      textAlign: 'center',
      textBaseline: 'alphabetic',
      font: '',
      clearRect() { cellInks.fill(0); currentIndex = 0; },
      measureText: () => ({ width: 3, actualBoundingBoxAscent: 3, actualBoundingBoxDescent: 1 }),
      save() {},
      restore() {},
      beginPath() {},
      rect() {},
      clip() {},
      translate() {},
      scale() {},
      fillText(glyph: string) {
        drawnTexts.push(glyph);
        const alpha = inkByChar[glyph] ?? 0;
        const x0 = currentIndex * 4;
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 4; x++) {
            cellInks[(y * 20 + x0 + x) * 4 + 3] = alpha;
          }
        }
        currentIndex++;
      },
      getImageData: () => ({ data: cellInks }),
    };

    vi.stubGlobal('document', {
      createElement: () => ({ width: 20, height: 4, getContext: () => fakeCtx }),
      hidden: false,
      ...doc,
    });

    const settings = normalizeFieldSettings({ charset: ' @.#-', calibrateCharset: true });
    paintGlyphAtlas(settings, layout, false);
    // First pass draws original order [' ', '@', '.', '#', '-'], second pass repaints calibrated [' ', '.', '-', '#', '@']!
    expect(drawnTexts.slice(0, 5)).toEqual([' ', '@', '.', '#', '-']);
    expect(drawnTexts.slice(5)).toEqual([' ', '.', '-', '#', '@']);
  });
});

describe('blue-noise first-frame fallback', () => {
  it('binds a deterministic 128x128 Bayer fallback instead of sourceTexture while async blue noise loads', () => {
    const tracked = createTrackedGl();
    let readyCallback: (() => void) | undefined;
    let resolvedData: { size: number; data: Uint8Array } | null = null;
    fieldGlyphPainter.blueNoise = (cb) => {
      if (cb) readyCallback = cb;
      return resolvedData;
    };

    const canvas = fakeCanvas(tracked.gl);
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, {
      mark: 'blue-noise',
      scene: 'swell',
      hover: 'none',
      time: 0,
    });

    // Fallback upload occurred synchronously on Frame 0 (128x128 R8 Bayer4 tile) and is NOT sourceTexture!
    const fallbackUpload = tracked.textureUploads.find(u => u.width === 128 && u.height === 128);
    expect(fallbackUpload).toBeTruthy();
    const sourceUpload = tracked.textureUploads.find(u => u.width === 1 && u.height === 1);
    expect(tracked.boundUnitTextures.get(3)).toBe(fallbackUpload!.texture);
    expect(tracked.boundUnitTextures.get(3)).not.toBe(sourceUpload?.texture);

    // Once Void-and-Cluster resolves, it upgrades the texture cleanly.
    const realData = new Uint8Array(128 * 128).fill(77);
    resolvedData = { size: 128, data: realData };
    readyCallback?.();
    const realUpload = tracked.textureUploads.find(u => u.data === realData);
    expect(realUpload).toBeTruthy();
    field.destroy();
  });
});

describe('scene-only click fallback', () => {
  it('fires a ring pulse on pointerdown when tap is default "surface" on a scene-only field', () => {
    const tracked = createTrackedGl();
    const canvas = fakeCanvas(tracked.gl);
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, {
      scene: 'swell',
      hover: 'none',
      time: 0,
    });

    win.fire('pointerdown', {
      type: 'pointerdown',
      button: 0,
      clientX: 150,
      clientY: 75,
      target: null,
      composedPath: () => [canvas],
    });

    const pulseUniform = tracked.uniforms.get('uPulse') as number[] | undefined;
    expect(pulseUniform).toBeDefined();
    expect(pulseUniform![0]).toBeCloseTo(0.5, 3);
    expect(pulseUniform![1]).toBeCloseTo(0.5, 3);
    expect(pulseUniform![3]).toBeGreaterThan(0);
    field.destroy();
  });
});

describe('render mode, software WebGL, preserveDrawingBuffer, and deterministic seeking', () => {
  it('respects global setRenderMode and automatic preserveDrawingBuffer in deterministic mode', async () => {
    const seenAttrs: (WebGLContextAttributes | undefined)[] = [];
    const tracked = createTrackedGl();
    const canvas = fakeCanvas(tracked.gl, (type, attrs) => {
      if (type === 'webgl2') seenAttrs.push(attrs);
    });

    // Deterministic mount automatically enables preserveDrawingBuffer: true
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, { scene: 'swell', hover: 'none', frame: 0, fps: 30 });
    expect(seenAttrs.some(a => a?.preserveDrawingBuffer === true)).toBe(true);
    field.destroy();

    // Non-deterministic mount leaves preserveDrawingBuffer unset by default, honors setRenderMode when enabled
    seenAttrs.length = 0;
    const live = mountGlyphField(canvas as unknown as HTMLCanvasElement, { scene: 'swell', hover: 'none' });
    expect(seenAttrs.some(a => a?.preserveDrawingBuffer === true)).toBe(false);
    live.destroy();

    seenAttrs.length = 0;
    setRenderMode({ preserveDrawingBuffer: true, disableAdaptiveDegradation: true });
    expect(getRenderMode()).toEqual({ allowSoftware: false, preserveDrawingBuffer: true, disableAdaptiveDegradation: true });
    expect(ambientFactor()).toBe(1);
    const fs = new FrameScale(tracked.gl as unknown as WebGL2RenderingContext, () => {});
    fs.level = 3;
    expect(fs.scale).toBe(1);
    expect(fs.atMinimum).toBe(false);
    const preserved = mountGlyphField(canvas as unknown as HTMLCanvasElement, { scene: 'swell', hover: 'none' });
    expect(seenAttrs.some(a => a?.preserveDrawingBuffer === true)).toBe(true);
    preserved.destroy();
  });

  it('respects allowSoftware option and global render mode in isGlyphFieldSupported on SwiftShader', async () => {
    vi.resetModules();
    const tracked = createTrackedGl();
    const swCanvas = fakeCanvas(tracked.gl);
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.stubGlobal('document', { createElement: () => swCanvas, hidden: false, ...doc });
    const mod = await import('./glyph-field');
    expect(mod.glyphFieldTier()).toBe('software');
    expect(mod.isGlyphFieldSupported()).toBe(false);
    expect(mod.isGlyphFieldSupported({ allowSoftware: true })).toBe(true);
    mod.setRenderMode({ allowSoftware: true });
    expect(mod.isGlyphFieldSupported()).toBe(true);
    expect(mod.isGlyphFieldSupported({ allowSoftware: false })).toBe(false);
    mod.setRenderMode({ allowSoftware: false });
  });

  it('paints deterministically on mount, update, seek, renderFrame without rAF, and resumes cleanly', async () => {
    const tracked = createTrackedGl();
    const canvas = fakeCanvas(tracked.gl);
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, {
      scene: 'swell',
      hover: 'none',
      frame: 15,
      fps: 30,
      seed: 42,
    });

    // Synchronously painted on mount with ZERO requestAnimationFrame calls!
    expect(frames).toHaveLength(0);
    expect(tracked.draws).toBe(2);
    await field.ready;

    const expected0 = 0.5 + seedOffset(42);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(expected0, 6);
    expect(tracked.uniforms.get('uClock')).toBeCloseTo(expected0, 6);

    // Updating frame paints synchronously with ZERO rAF and exact uTime/uClock
    tracked.resetDraws();
    field.update({ frame: 60, fps: 30 });
    expect(frames).toHaveLength(0);
    expect(tracked.draws).toBe(2);
    const expected1 = 2.0 + seedOffset(42);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(expected1, 6);
    expect(tracked.uniforms.get('uClock')).toBeCloseTo(expected1, 6);

    // seek() jumps directly, paints synchronously, and keeps rAF paused
    tracked.resetDraws();
    field.seek(3.75);
    expect(frames).toHaveLength(0);
    expect(tracked.draws).toBe(2);
    const expected2 = 3.75 + seedOffset(42);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(expected2, 6);
    expect(tracked.uniforms.get('uClock')).toBeCloseTo(expected2, 6);

    // renderFrame(t) renders synchronously at t
    tracked.resetDraws();
    field.renderFrame(5.5);
    expect(tracked.draws).toBe(2);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(5.5 + seedOffset(42), 6);

    // resume() restarts rAF animation loop
    field.resume();
    expect(frames.length).toBeGreaterThan(0);

    field.destroy();
  });

  it('wrappedField supports deterministic clock, preserveDrawingBuffer, seek(), renderFrame(), and resume()', () => {
    const tracked = createTrackedGl();
    const seenAttrs: (WebGLContextAttributes | undefined)[] = [];
    const createdCanvas = {
      ...fakeCanvas(tracked.gl, (type, attrs) => {
        if (type === 'webgl2') seenAttrs.push(attrs);
      }),
      style: {} as Record<string, string>,
      remove() {},
    };
    vi.stubGlobal('document', { createElement: () => createdCanvas, hidden: false, ...doc });

    const hostEl = {
      style: { position: 'relative' } as Record<string, string>,
      dataset: {} as Record<string, string>,
      firstChild: null,
      insertBefore() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
    } as unknown as HTMLElement;

    const wf = wrappedField(hostEl, { style: 'arcs', finish: 'hybrid', frame: 15, fps: 30, seed: 11 });
    expect(wf.supported).toBe(true);
    expect(frames).toHaveLength(0);
    expect(seenAttrs.some(a => a?.preserveDrawingBuffer === true)).toBe(true);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(0.5 + seedOffset(11), 6);

    wf.seek(2.5);
    expect(frames).toHaveLength(0);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(2.5 + seedOffset(11), 6);

    wf.renderFrame(4.0);
    expect(tracked.uniforms.get('uTime')).toBeCloseTo(4.0 + seedOffset(11), 6);

    wf.resume();
    expect(frames.length).toBeGreaterThan(0);
    wf.destroy();
  });
});
