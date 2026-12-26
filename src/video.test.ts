import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bindScroll,
  createDeterministicClock,
  createVideoBackground,
  createVideoField,
  enableVideoRenderMode,
  frameToTime,
  getRenderMode,
  preloadBackground,
  preloadFieldShaders,
  renderVideoFrameSequence,
  setRenderMode,
} from './video';
import type { BackgroundPreset } from './backgrounds';
import { seedOffset } from './field/field-model';

function makeFakeGl() {
  const constants = new Map<string, number>();
  const uniforms = new Map<string, number>();
  const locNames = new Map<object, string>();
  const locations = new Map<string, object>();
  for (const name of ['uTime', 'uClock']) {
    const loc = { name };
    locations.set(name, loc);
    locNames.set(loc, name);
  }
  const gl = new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (typeof key !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(key)) {
        if (!constants.has(key)) constants.set(key, 0x9000 + constants.size);
        return constants.get(key);
      }
      if (key === 'getExtension') return () => null;
      if (key === 'isContextLost') return () => false;
      if (key === 'getContextAttributes') return () => null;
      if (key === 'getProgramParameter') return (_: unknown, name: number) => (name === constants.get('ACTIVE_UNIFORMS') ? 2 : true);
      if (key === 'getActiveUniform') return (_: unknown, idx: number) => ({ name: idx === 0 ? 'uTime' : 'uClock' });
      if (key === 'getUniformLocation') return (_: unknown, name: string) => locations.get(name) ?? null;
      if (key === 'uniform1f') return (loc: object, v: number) => {
        const name = locNames.get(loc);
        if (name) uniforms.set(name, v);
      };
      if (key === 'checkFramebufferStatus') return () => {
        if (!constants.has('FRAMEBUFFER_COMPLETE')) constants.set('FRAMEBUFFER_COMPLETE', 0x9000 + constants.size);
        return constants.get('FRAMEBUFFER_COMPLETE');
      };
      if (key.startsWith('create')) return () => ({});
      return target[key] ?? (() => null);
    },
  });
  return { gl, uniforms };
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

const listeners = () => ({
  addEventListener() {},
  removeEventListener() {},
});

const fakeCanvas = (gl?: unknown, onCtx?: (type: string, attrs?: WebGLContextAttributes) => void) => ({
  width: 320,
  height: 180,
  clientWidth: 320,
  clientHeight: 180,
  dataset: {} as Record<string, string>,
  style: {} as Record<string, string>,
  setAttribute() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 180 }),
  getContext: (type: string, attrs?: WebGLContextAttributes) => {
    onCtx?.(type, attrs);
    return type === 'webgl2' ? gl ?? null : fake2d();
  },
  toDataURL: (type = 'image/png') => `data:${type};base64,FAKEFRAME`,
  ...listeners(),
});

describe('asciify-engine/video', () => {
  let rafCount = 0;

  beforeEach(() => {
    rafCount = 0;
    setRenderMode({ allowSoftware: false, preserveDrawingBuffer: false, disableAdaptiveDegradation: false });
    vi.stubGlobal('document', { createElement: () => fakeCanvas(), hidden: false, ...listeners() });
    vi.stubGlobal('window', listeners());
    vi.stubGlobal('requestAnimationFrame', () => ++rafCount);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    for (const name of ['HTMLElement', 'HTMLImageElement', 'HTMLVideoElement']) vi.stubGlobal(name, class {});
  });

  afterEach(() => {
    setRenderMode({ allowSoftware: false, preserveDrawingBuffer: false, disableAdaptiveDegradation: false });
    vi.unstubAllGlobals();
  });

  it('frameToTime and createDeterministicClock produce reproducible timestamps and progress', () => {
    expect(frameToTime(0, 30)).toBe(0);
    expect(frameToTime(15, 30)).toBe(0.5);
    expect(frameToTime(30, 60, 1.25)).toBe(1.75);

    const clockA = createDeterministicClock({ fps: 30, durationInFrames: 61, seed: 123, offsetSeconds: 2 });
    const clockB = createDeterministicClock({ fps: 30, durationInFrames: 61, seed: 123, offsetSeconds: 2 });
    expect(clockA.fps).toBe(30);
    expect(clockA.frameCount).toBe(61);
    expect(clockA.seed).toBe(123);
    expect(clockA.timeAt(0)).toBeCloseTo(2 + seedOffset(123), 9);
    expect(clockA.timeAt(30)).toBeCloseTo(3 + seedOffset(123), 9);
    expect(clockA.timeAt(30)).toBe(clockB.timeAt(30));
    expect(clockA.progressAt(0)).toBe(0);
    expect(clockA.progressAt(30)).toBe(0.5);
    expect(clockA.progressAt(60)).toBe(1);
    expect(clockA.progressAt(99)).toBe(1);
  });

  it('enableVideoRenderMode enables all three headless video flags cleanly', () => {
    expect(getRenderMode()).toEqual({ allowSoftware: false, preserveDrawingBuffer: false, disableAdaptiveDegradation: false });
    const enabled = enableVideoRenderMode();
    expect(enabled).toEqual({ allowSoftware: true, preserveDrawingBuffer: true, disableAdaptiveDegradation: true });
    expect(getRenderMode()).toEqual(enabled);
  });

  it('createVideoField mounts deterministically with preserved buffer, zero rAF, and frame seeking', () => {
    const { gl, uniforms } = makeFakeGl();
    const seenAttrs: (WebGLContextAttributes | undefined)[] = [];
    const canvas = fakeCanvas(gl, (t, a) => { if (t === 'webgl2') seenAttrs.push(a); });

    const video = createVideoField(canvas as unknown as HTMLCanvasElement, {
      scene: 'swell',
      fps: 24,
      initialFrame: 12,
      offsetSeconds: 0.25,
      seed: 7,
    });

    expect(rafCount).toBe(0);
    expect(seenAttrs.some(a => a?.preserveDrawingBuffer === true)).toBe(true);
    expect(uniforms.get('uTime')).toBeCloseTo(0.75 + seedOffset(7), 6);
    expect(uniforms.get('uClock')).toBeCloseTo(0.75 + seedOffset(7), 6);

    video.renderFrame(24);
    expect(uniforms.get('uTime')).toBeCloseTo(1.25 + seedOffset(7), 6);
    video.renderFrameIndex(12);
    expect(uniforms.get('uTime')).toBeCloseTo(0.75 + seedOffset(7), 6);
    video.seek(2.0);
    expect(uniforms.get('uTime')).toBeCloseTo(2.25 + seedOffset(7), 6);
    video.renderFrameAt(3.0);
    expect(uniforms.get('uTime')).toBeCloseTo(3.25 + seedOffset(7), 6);
    expect(video.toDataUrl('image/webp')).toBe('data:image/webp;base64,FAKEFRAME');
    expect(video.getCanvas()).toBe(canvas);
    expect(video.canvas).toBe(canvas);
    expect(rafCount).toBe(0);

    video.destroy();

    // Explicit `time` on mount also honors `offsetSeconds`!
    const withTime = createVideoField(canvas as unknown as HTMLCanvasElement, {
      scene: 'swell',
      time: 1.5,
      offsetSeconds: 0.5,
    });
    expect(uniforms.get('uTime')).toBeCloseTo(2.0, 6);
    withTime.destroy();
  });

  it('createVideoBackground mounts a preset deterministically, seeks frames, honors offsetSeconds, and guards un-preloaded string names', async () => {
    const fakeEl = {
      style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} },
      querySelector: () => fakeCanvas(),
    } as unknown as HTMLElement;

    expect(() => createVideoBackground(fakeEl, 'unloaded-preset-name')).toThrow(/preloadBackground/);

    const seekCalls: number[] = [];
    let mountedTime: number | undefined;
    const mockCanvas = fakeCanvas();
    const customPreset: BackgroundPreset = {
      id: 'custom-video',
      name: 'Custom Video',
      description: 'Test preset',
      cellSize: 12,
      speed: 1,
      cursor: false,
      mount(ctx) {
        mountedTime = ctx.settings().time;
        return {
          field: {
            canvas: mockCanvas as unknown as HTMLCanvasElement,
            seek(t: number) { seekCalls.push(t); },
          } as never,
          canvas: mockCanvas as unknown as HTMLCanvasElement,
          refresh() {},
          play() {},
          pause() {},
          destroy() {},
        };
      },
    };

    const bg = createVideoBackground(fakeEl, customPreset, { fps: 30, time: 0.5, offsetSeconds: 1.0 });
    expect(mountedTime).toBeCloseTo(1.5, 6);
    bg.renderFrame(0);
    bg.renderFrame(15);
    bg.renderFrameIndex(30);
    bg.seek(4.25);
    bg.renderFrameAt(2.5);
    expect(seekCalls).toEqual([1.0, 1.5, 2.0, 5.25, 3.5]);
    expect(bg.getCanvas()).toBe(mockCanvas);
    expect(bg.canvas).toBe(mockCanvas);
    expect(bg.toDataUrl()).toBe('data:image/png;base64,FAKEFRAME');
    bg.destroy();

    // preloadBackground works cleanly without React
    const haloPreset = await preloadBackground('halo');
    expect(haloPreset.id).toBe('halo');
  });

  it('renderVideoFrameSequence drives target + CPU callbacks over 0..frames-1 and respects AbortSignal', async () => {
    const { gl, uniforms } = makeFakeGl();
    const canvas = fakeCanvas(gl);
    const vf = createVideoField(canvas as unknown as HTMLCanvasElement, { scene: 'swell', fps: 30 });

    const captured: { frame: number; time: number; progress: number; url: string }[] = [];
    const res = await renderVideoFrameSequence({
      frames: 4,
      fps: 30,
      target: vf,
      onFrame: ({ frame, time, progress, toDataUrl }) => {
        captured.push({ frame, time, progress, url: toDataUrl('image/png') });
      },
    });

    expect(res).toEqual({ framesRendered: 4, fps: 30, durationSeconds: 4 / 30, aborted: false });
    expect(captured.map(c => c.frame)).toEqual([0, 1, 2, 3]);
    expect(captured.map(c => c.progress)).toEqual([0, 1 / 3, 2 / 3, 1]);
    expect(captured[3].time).toBeCloseTo(3 / 30, 6);
    expect(captured[3].url).toBe('data:image/png;base64,FAKEFRAME');
    expect(uniforms.get('uTime')).toBeCloseTo(3 / 30, 6);
    vf.destroy();

    // Pure CPU mode + AbortSignal cancellation
    const ac = new AbortController();
    const cpuFrames: number[] = [];
    const aborted = await renderVideoFrameSequence({
      frames: 10,
      fps: 25,
      signal: ac.signal,
      render: (frame) => { cpuFrames.push(frame); },
      onFrame: ({ frame, canvas: c, toDataUrl }) => {
        expect(c).toBeNull();
        expect(toDataUrl()).toBe('');
        if (frame === 2) ac.abort();
      },
    });
    expect(aborted).toEqual({ framesRendered: 3, fps: 25, durationSeconds: 3 / 25, aborted: true });
    expect(cpuFrames).toEqual([0, 1, 2]);
  });

  it('GlyphField update() honors onError, interactionTarget, falsy label: "" and exposes renderFrameAt / renderFrameIndex', async () => {
    const { mountGlyphField } = await import('./field/glyph-field');
    const { gl, uniforms } = makeFakeGl();
    const attrs = new Map<string, string>();
    const targetA = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as HTMLElement;
    const targetB = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as HTMLElement;
    const canvas = {
      ...fakeCanvas(gl),
      setAttribute(k: string, v: string) { attrs.set(k, v); },
    };

    const err1 = vi.fn(), err2 = vi.fn();
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, {
      scene: 'swell',
      fps: 24,
      time: 0,
      label: 'Initial',
      interactionTarget: targetA,
      onError: err1,
    });

    expect(attrs.get('aria-label')).toBe('Initial');
    expect(targetA.addEventListener).toHaveBeenCalled();

    field.update({ label: '', interactionTarget: targetB, onError: err2 });
    expect(attrs.get('aria-label')).toBe('');
    expect(targetA.removeEventListener).toHaveBeenCalled();
    expect(targetB.addEventListener).toHaveBeenCalled();

    field.renderFrameAt?.(2.5);
    expect(uniforms.get('uTime')).toBeCloseTo(2.5, 6);
    field.renderFrameIndex?.(12);
    expect(uniforms.get('uTime')).toBeCloseTo(0.5, 6);
    field.renderFrameIndex?.(15, 30);
    expect(uniforms.get('uTime')).toBeCloseTo(0.5, 6);

    field.destroy();
  });

  it('prevents double-applying offsetSeconds in renderVideoFrameSequence and checks seekable !== false in createVideoBackground', async () => {
    // 1. VideoFieldHandle with offsetSeconds: 2.0 passed to renderVideoFrameSequence (both with and without offsetSeconds on sequence)
    const { gl, uniforms } = makeFakeGl();
    const canvas = fakeCanvas(gl);
    const vf = createVideoField(canvas as unknown as HTMLCanvasElement, { scene: 'swell', fps: 30, offsetSeconds: 2.0 });
    expect(vf.offsetSeconds).toBe(2.0);

    const timesA: number[] = [];
    await renderVideoFrameSequence({
      frames: 3,
      fps: 30,
      target: vf,
      onFrame: ({ time }) => { timesA.push(time); },
    });
    expect(timesA[0]).toBeCloseTo(2.0, 6);
    expect(timesA[2]).toBeCloseTo(2.0 + 2 / 30, 6);
    expect(uniforms.get('uTime')).toBeCloseTo(2.0 + 2 / 30, 6); // NOT 4.0 + 2/30!

    await renderVideoFrameSequence({
      frames: 3,
      fps: 30,
      offsetSeconds: 2.0,
      target: vf,
      onFrame: () => {},
    });
    expect(uniforms.get('uTime')).toBeCloseTo(2.0 + 2 / 30, 6); // Still NOT double-applied!
    vf.destroy();

    // 2. createVideoBackground with non-seekable preset (seekable: false) falls back to update({ time }) instead of no-op seek()
    const fakeEl = {
      style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} },
      querySelector: () => fakeCanvas(),
    } as unknown as HTMLElement;
    const seenTimes: (number | undefined)[] = [];
    const mockCanvas = fakeCanvas();
    const nonSeekablePreset: BackgroundPreset = {
      id: 'legacy-2d',
      name: 'Legacy 2D',
      description: '',
      cellSize: 12,
      speed: 1,
      cursor: false,
      mount(ctx) {
        seenTimes.push(ctx.settings().time);
        return {
          field: null,
          canvas: mockCanvas as unknown as HTMLCanvasElement,
          refresh() { seenTimes.push(ctx.settings().time); },
          play() {},
          pause() {},
          destroy() {},
        };
      },
    };
    const vbg = createVideoBackground(fakeEl, nonSeekablePreset, { fps: 30, offsetSeconds: 1.5 });
    expect(vbg.handle.seekable).toBe(false);
    vbg.renderFrame(15); // t = 0.5 + 1.5 = 2.0 -> must advance via update({ time: 2.0 })
    expect(seenTimes.at(-1)).toBeCloseTo(2.0, 6);
    vbg.destroy();

    // 3. GlyphField.renderFrame(seconds) locks/pauses rAF (matching seek(seconds))
    const { mountGlyphField } = await import('./field/glyph-field');
    rafCount = 0;
    let cancelCount = 0;
    vi.stubGlobal('cancelAnimationFrame', () => { cancelCount++; });
    const liveField = mountGlyphField(fakeCanvas(gl) as unknown as HTMLCanvasElement, { scene: 'swell', fps: 30 });
    expect(rafCount).toBeGreaterThan(0);
    const rafBefore = rafCount;
    liveField.renderFrame(1.75);
    expect(cancelCount).toBeGreaterThan(0);
    expect(uniforms.get('uTime')).toBeCloseTo(1.75, 6);
    expect(rafCount).toBe(rafBefore);
    liveField.destroy();
  });

  it('re-exports preloadFieldShaders and provides bindScroll() scroll scrubber with triggerEl, easing, and reduced-motion support', async () => {
    await expect(preloadFieldShaders()).resolves.toBeUndefined();

    const scrollListeners = new Map<string, Set<() => void>>();
    let rafQueue: FrameRequestCallback[] = [];
    let reducedMatches = false;
    let motionListener: (() => void) | null = null;
    const winMock = {
      innerHeight: 1000,
      scrollY: 0,
      addEventListener: (ev: string, fn: () => void) => {
        if (!scrollListeners.has(ev)) scrollListeners.set(ev, new Set());
        scrollListeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        scrollListeners.get(ev)?.delete(fn);
      },
    };
    vi.stubGlobal('window', winMock);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      rafQueue.push(fn);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => { rafQueue = []; });
    vi.stubGlobal('matchMedia', (q: string) => ({
      get matches() { return q.includes('reduced') ? reducedMatches : false; },
      addEventListener: (_: string, fn: () => void) => { motionListener = fn; },
      removeEventListener: () => { motionListener = null; },
    }));

    // 1. Trigger element scrubbing across viewport (`start: 1, end: 0`, height 500 -> span 1500)
    let rectTop = 1000;
    const triggerEl = {
      getBoundingClientRect: () => ({ top: rectTop, bottom: rectTop + 500, height: 500, left: 0, right: 800, width: 800 }),
    } as unknown as Element;
    const sought: number[] = [];
    const progressLog: number[] = [];
    const scrubber = bindScroll(
      { seek: s => sought.push(s) },
      {
        triggerEl,
        start: 1,
        end: 0,
        duration: 10,
        ease: 'linear',
        onProgress: p => progressLog.push(p),
      },
    );

    // Initial Frame 0 sync at rectTop = 1000 -> progress 0
    expect(scrubber.progress).toBeCloseTo(0, 6);
    expect(sought.at(-1)).toBeCloseTo(0, 6);

    // Mid-way scroll: rectTop = 250 -> (1000 - 250) / 1500 = 0.5 -> t = 5.0
    rectTop = 250;
    for (const fn of scrollListeners.get('scroll') ?? []) fn();
    rafQueue.splice(0).forEach(fn => fn(16));
    expect(scrubber.progress).toBeCloseTo(0.5, 6);
    expect(sought.at(-1)).toBeCloseTo(5.0, 6);

    // End scroll: rectTop = -500 -> progress 1.0 -> t = 10.0
    rectTop = -500;
    for (const fn of scrollListeners.get('scroll') ?? []) fn();
    rafQueue.splice(0).forEach(fn => fn(32));
    expect(scrubber.progress).toBeCloseTo(1.0, 6);
    expect(sought.at(-1)).toBeCloseTo(10.0, 6);

    // Enabling prefers-reduced-motion holds settled reducedProgress (default 0) and ignores scroll
    reducedMatches = true;
    (motionListener as (() => void) | null)?.();
    expect(scrubber.progress).toBe(0);
    expect(sought.at(-1)).toBe(0);
    const countBefore = sought.length;
    rectTop = 250;
    for (const fn of scrollListeners.get('scroll') ?? []) fn();
    expect(rafQueue).toHaveLength(0);
    expect(sought.length).toBe(countBefore);

    scrubber.destroy();
    expect(scrollListeners.get('scroll')?.size ?? 0).toBe(0);
    expect(scrollListeners.get('resize')?.size ?? 0).toBe(0);
    expect(progressLog.length).toBeGreaterThanOrEqual(4);

    // 2. Easing curve (`ease-in`: t^3) with whole-page scroll
    reducedMatches = false;
    vi.stubGlobal('document', {
      createElement: () => fakeCanvas(),
      hidden: false,
      documentElement: { scrollHeight: 2000 },
      ...listeners(),
    });
    winMock.scrollY = 500; // 500 / (2000 - 1000) = 0.5 -> ease-in(0.5) = 0.125 -> t = 0.125 * 8 = 1.0
    const easedSought: number[] = [];
    const pageScrub = bindScroll({ seek: s => easedSought.push(s) }, { duration: 8, ease: 'ease-in' });
    expect(pageScrub.progress).toBeCloseTo(0.125, 6);
    expect(easedSought[0]).toBeCloseTo(1.0, 6);
    pageScrub.destroy();
  });
});
