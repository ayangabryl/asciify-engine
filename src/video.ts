/**
 * asciify-engine/video — Deterministic clock, frame seeking, and video-pipeline helpers for
 * Remotion, Hyperframes, Motion Canvas, Puppeteer/Lambda, and FFmpeg workflows.
 *
 * Zero framework dependencies (no React import) and fully tree-shakeable.
 */
import {
  background,
  loadBackground,
  type BackgroundHandle,
  type BackgroundOptions,
  type BackgroundPreset,
} from './backgrounds';
import {
  getRenderMode,
  mountGlyphField,
  preloadFieldShaders,
  resolveDeterministicTime,
  seedOffset,
  setRenderMode,
  type GlyphField,
  type GlyphFieldOptions,
  type RenderModeConfig,
} from './field';

export { getRenderMode, setRenderMode, preloadFieldShaders, type RenderModeConfig };

/** Built-in background preset names supported by `preloadBackground()` and `<AsciiBackground preset="..." />`. */
export type BackgroundPresetName =
  | 'swell'
  | 'drift'
  | 'halo'
  | 'caustics'
  | 'contour'
  | 'ripple'
  | 'mesh'
  | 'interference'
  | 'constellation'
  | 'cascade'
  | 'wordField'
  | 'field'
  | 'fluid'
  | 'estuary'
  | 'capillary'
  | 'shockwave'
  | 'topographic'
  | 'ribbon'
  | 'zine'
  | 'shaderRibbon'
  | 'shaderTopo'
  | 'shaderZine'
  | 'shaderGrain'
  | 'shaderArcs'
  | 'shaderThermal'
  | 'shaderPrism'
  | (string & {});

// Module-level preset cache shared with `asciify-engine/react` so preloaded string presets mount synchronously on Frame 0.
const presetCache = new Map<string, BackgroundPreset>();
const presetInflight = new Map<string, Promise<BackgroundPreset>>();

/**
 * Loads and caches a built-in background preset by name so `<AsciiBackground preset="..." />`,
 * `<AsciiHero preset="..." />`, and `createVideoBackground()` mount synchronously with zero Frame-0 blank flash.
 * Ideal for pairing with Remotion's `delayRender()` / `continueRender()`.
 */
export function preloadBackground(name: BackgroundPresetName): Promise<BackgroundPreset> {
  const key = String(name);
  const cached = presetCache.get(key);
  if (cached) return Promise.resolve(cached);
  let inflight = presetInflight.get(key);
  if (!inflight) {
    inflight = loadBackground(key).then(
      loaded => {
        presetCache.set(key, loaded);
        presetInflight.delete(key);
        return loaded;
      },
      err => {
        presetInflight.delete(key);
        throw err;
      },
    );
    presetInflight.set(key, inflight);
  }
  return inflight;
}

/** Synchronous lookup of a preset already cached by `preloadBackground()`. @internal */
export function getCachedBackground(name: string): BackgroundPreset | undefined {
  return presetCache.get(name);
}

/** Converts a frame index and FPS into exact simulation time in seconds, with an optional offset. */
export function frameToTime(frame: number, fps: number, offsetSeconds = 0): number {
  const safeFps = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeFrame = typeof frame === 'number' && Number.isFinite(frame) ? frame : 0;
  const safeOffset = typeof offsetSeconds === 'number' && Number.isFinite(offsetSeconds) ? offsetSeconds : 0;
  return safeFrame / safeFps + safeOffset;
}

export interface DeterministicClockOptions {
  /** Frames per second (e.g. `24`, `30`, `60`). */
  fps: number;
  /** Total frame count in the composition (optional; enables `progressAt(frame)`). */
  durationInFrames?: number;
  /** Optional deterministic seed converted to a reproducible phase offset in seconds. */
  seed?: number;
  /** Optional base offset in seconds added to every computed timestamp. Default `0`. */
  offsetSeconds?: number;
}

export interface DeterministicClock {
  /** Exact deterministic simulation time in seconds for `frame`. */
  timeAt(frame: number): number;
  /** Normalized `[0..1]` progress across `frameCount` (`0` when `durationInFrames` is omitted or `<= 1`). */
  progressAt(frame: number): number;
  /** Total frames (`0` when unbounded). */
  readonly frameCount: number;
  /** Effective FPS. */
  readonly fps: number;
  /** Effective seed (`0` when unset). */
  readonly seed: number;
}

/**
 * Creates a pure deterministic clock for frame-accurate video rendering (Remotion, Hyperframes, Motion Canvas, FFmpeg).
 * Identical `(fps, seed, offsetSeconds, frame)` inputs always yield bit-identical timestamps.
 */
export function createDeterministicClock(options: DeterministicClockOptions): DeterministicClock {
  const fps = typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30;
  const frameCount = typeof options.durationInFrames === 'number' && Number.isFinite(options.durationInFrames) && options.durationInFrames > 0
    ? Math.floor(options.durationInFrames)
    : 0;
  const seed = typeof options.seed === 'number' && Number.isFinite(options.seed) ? options.seed : 0;
  const baseOffset = (typeof options.offsetSeconds === 'number' && Number.isFinite(options.offsetSeconds) ? options.offsetSeconds : 0)
    + seedOffset(seed);

  return {
    timeAt(frame: number) {
      return frameToTime(frame, fps, baseOffset);
    },
    progressAt(frame: number) {
      if (frameCount <= 1) return 0;
      const f = typeof frame === 'number' && Number.isFinite(frame) ? frame : 0;
      return Math.min(1, Math.max(0, f / (frameCount - 1)));
    },
    frameCount,
    fps,
    seed,
  };
}

/**
 * Enables deterministic headless / video render mode globally:
 * - `allowSoftware: true` (allows SwiftShader / llvmpipe / Remotion Lambda WebGL2)
 * - `preserveDrawingBuffer: true` (guarantees `toDataURL()` / `drawImage()` / screenshot pixel readback)
 * - `disableAdaptiveDegradation: true` (locks 1.0× full resolution with zero dynamic downscaling or frame skipping)
 */
export function enableVideoRenderMode(): RenderModeConfig {
  return setRenderMode({
    allowSoftware: true,
    preserveDrawingBuffer: true,
    disableAdaptiveDegradation: true,
  });
}

export interface VideoBackgroundOptions extends Omit<BackgroundOptions, 'preset'> {
  /** Frame rate used by `renderFrame(frame)`. Default `30`. */
  fps?: number;
  /** Initial frame rendered at mount. Default `0`. */
  initialFrame?: number;
  /** Starting time offset in seconds. Default `0`. */
  offsetSeconds?: number;
  /** Explicit starting simulation time in seconds (overrides `initialFrame`). */
  time?: number;
  /** Explicit starting frame index (alias for `initialFrame`). */
  frame?: number;
  /** Deterministic seed offset. */
  seed?: number;
  /** Allow software WebGL2 renderers (default `true`). */
  allowSoftware?: boolean;
  /** Preserve WebGL drawing buffer for frame readback (default `true`). */
  preserveDrawingBuffer?: boolean;
}

export interface VideoBackgroundHandle {
  /** Underlying `BackgroundHandle`. */
  readonly handle: BackgroundHandle;
  /** Active `<canvas>` element inside the host container (or `null`). */
  readonly canvas: HTMLCanvasElement | null;
  /** Configured base offset in seconds applied by this handle. */
  readonly offsetSeconds: number;
  /** Synchronously renders exact frame `frame` (converted via `fps` + `offsetSeconds`). */
  renderFrame(frame: number): void;
  /** Synchronously renders exact frame index `frame` (alias for `renderFrame(frame)`). */
  renderFrameIndex(frame: number): void;
  /** Synchronously renders exact time `seconds` (honoring `offsetSeconds`). */
  renderFrameAt(seconds: number): void;
  /** Synchronously seeks to exact time `seconds` (honoring `offsetSeconds`) and renders the frame. */
  seek(seconds: number): void;
  /** Encodes the current frame as a data URL (`image/png`, `image/webp`, `image/jpeg`). */
  toDataUrl(type?: string, quality?: number): string;
  /** Returns the active `<canvas>` element inside the host container (or `null`). */
  getCanvas(): HTMLCanvasElement | null;
  /** Tears down the mounted background and frees GPU resources. */
  destroy(): void;
}

const videoTargetMeta = new WeakMap<object, { offsetSeconds: number; seekAbsolute(t: number): void }>();

type SeekableBackgroundHandle = BackgroundHandle & {
  seek?(seconds: number): void;
  renderFrame?(seconds?: number): void;
};

/**
 * Mounts an Asciify background in deterministic video mode (`allowSoftware: true`, `preserveDrawingBuffer: true`,
 * `lazy: false`, no rAF drift) with synchronous `renderFrame(frame)` / `seek(seconds)` / `toDataUrl()` capture.
 */
export function createVideoBackground(
  el: HTMLElement,
  preset: BackgroundPreset | BackgroundPresetName,
  options: VideoBackgroundOptions = {},
): VideoBackgroundHandle {
  const resolvedPreset = typeof preset === 'string' ? getCachedBackground(preset) : preset;
  if (!resolvedPreset || typeof resolvedPreset.mount !== 'function') {
    throw new Error(
      typeof preset === 'string'
        ? `Background preset "${preset}" is not preloaded yet. Call \`await preloadBackground("${preset}")\` first, or pass an imported preset object.`
        : 'createVideoBackground() requires a BackgroundPreset object or a preloaded preset name.',
    );
  }

  const fps = typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30;
  const offsetSeconds = typeof options.offsetSeconds === 'number' && Number.isFinite(options.offsetSeconds) ? options.offsetSeconds : 0;
  const initialFrame = options.frame ?? options.initialFrame ?? 0;
  const initialTime = resolveDeterministicTime({ time: options.time, frame: initialFrame, fps })! + offsetSeconds;

  const { initialFrame: _initF, offsetSeconds: _off, ...bgRest } = options;
  const mountOpts: BackgroundOptions = {
    ...(bgRest as Omit<BackgroundOptions, 'preset'>),
    preset: resolvedPreset,
    lazy: false,
    reducedMotion: options.reducedMotion ?? false,
    allowSoftware: options.allowSoftware ?? true,
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? true,
    time: initialTime,
    fps,
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
  };

  const bgHandle = background(el, mountOpts) as SeekableBackgroundHandle;

  const getCanvas = (): HTMLCanvasElement | null => {
    if (bgHandle.canvas) return bgHandle.canvas;
    if (bgHandle.field?.canvas) return bgHandle.field.canvas;
    if (typeof el.querySelector === 'function') return el.querySelector('canvas');
    return null;
  };

  const seekAbsolute = (t: number) => {
    if (bgHandle.seekable !== false && typeof bgHandle.seek === 'function') {
      bgHandle.seek(t);
    } else if (bgHandle.seekable !== false && bgHandle.field && typeof bgHandle.field.seek === 'function') {
      bgHandle.field.seek(t);
    } else {
      bgHandle.update({ time: t } as Partial<BackgroundOptions>);
    }
  };

  const seek = (seconds: number) => {
    const t = typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 0;
    seekAbsolute(t + offsetSeconds);
  };

  const renderFrameIndex = (frame: number) => {
    seekAbsolute(frameToTime(frame, fps, offsetSeconds));
  };

  const result: VideoBackgroundHandle = {
    handle: bgHandle,
    get canvas() { return getCanvas(); },
    offsetSeconds,
    renderFrame: renderFrameIndex,
    renderFrameIndex,
    renderFrameAt: seek,
    seek,
    toDataUrl(type = 'image/png', quality?: number) {
      const canvas = getCanvas();
      return canvas && typeof canvas.toDataURL === 'function' ? canvas.toDataURL(type, quality) : '';
    },
    getCanvas,
    destroy() {
      bgHandle.destroy();
    },
  };
  videoTargetMeta.set(result, { offsetSeconds, seekAbsolute });
  return result;
}

export interface VideoFieldOptions extends GlyphFieldOptions {
  /** Initial frame rendered at mount. Default `0`. */
  initialFrame?: number;
  /** Starting time offset in seconds. Default `0`. */
  offsetSeconds?: number;
}

export interface VideoFieldHandle {
  /** Underlying deterministic `GlyphField` handle. */
  readonly field: GlyphField;
  /** Mounted `<canvas>` element. */
  readonly canvas: HTMLCanvasElement;
  /** Configured base offset in seconds applied by this handle. */
  readonly offsetSeconds: number;
  /** Synchronously renders exact frame `frame` (converted via `fps` + `offsetSeconds`). */
  renderFrame(frame: number): void;
  /** Synchronously renders exact frame index `frame` (alias for `renderFrame(frame)`). */
  renderFrameIndex(frame: number): void;
  /** Synchronously renders exact time `seconds` (honoring `offsetSeconds`). */
  renderFrameAt(seconds: number): void;
  /** Synchronously seeks to exact time `seconds` (honoring `offsetSeconds`) and renders the frame. */
  seek(seconds: number): void;
  /** Encodes the current canvas frame as a data URL (`image/png`, `image/webp`, `image/jpeg`). */
  toDataUrl(type?: string, quality?: number): string;
  /** Returns the mounted `<canvas>` element. */
  getCanvas(): HTMLCanvasElement;
  /** Destroys the underlying `GlyphField` and releases GPU resources. */
  destroy(): void;
}

/**
 * Mounts a deterministic `GlyphField` on `canvas` (`allowSoftware: true`, `preserveDrawingBuffer: true`,
 * no worker offload, no rAF drift) ideal for Remotion `<OffthreadVideo>`, Three.js, image, or procedural compositions.
 */
export function createVideoField(canvas: HTMLCanvasElement, options: VideoFieldOptions = {}): VideoFieldHandle {
  const fps = typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30;
  const offsetSeconds = typeof options.offsetSeconds === 'number' && Number.isFinite(options.offsetSeconds) ? options.offsetSeconds : 0;
  const initialFrame = options.frame ?? options.initialFrame ?? 0;
  const initialTime = resolveDeterministicTime({ time: options.time, frame: initialFrame, fps })! + offsetSeconds;

  const { initialFrame: _initF, offsetSeconds: _off, ...fieldRest } = options;
  const field = mountGlyphField(canvas, {
    ...fieldRest,
    time: initialTime,
    fps,
    allowSoftware: options.allowSoftware ?? true,
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? true,
    respectReducedMotion: options.respectReducedMotion ?? false,
    worker: false,
  });

  const seekAbsolute = (t: number) => {
    field.seek(t);
  };
  const seek = (seconds: number) => {
    const t = typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 0;
    seekAbsolute(t + offsetSeconds);
  };
  const renderFrameIndex = (frame: number) => {
    seekAbsolute(frameToTime(frame, fps, offsetSeconds));
  };

  const result: VideoFieldHandle = {
    field,
    get canvas() { return canvas; },
    offsetSeconds,
    renderFrame: renderFrameIndex,
    renderFrameIndex,
    renderFrameAt: seek,
    seek,
    toDataUrl(type = 'image/png', quality?: number) {
      return typeof canvas.toDataURL === 'function' ? canvas.toDataURL(type, quality) : '';
    },
    getCanvas() {
      return canvas;
    },
    destroy() {
      field.destroy();
    },
  };
  videoTargetMeta.set(result, { offsetSeconds, seekAbsolute });
  return result;
}

export interface VideoFrameContext {
  /** Frame index (`startFrame .. startFrame + frames - 1`). */
  readonly frame: number;
  /** Exact deterministic simulation time in seconds for this frame. */
  readonly time: number;
  /** Normalized `[0..1]` progress across the rendered sequence. */
  readonly progress: number;
  /** Active `<canvas>` element (or `null` for pure CPU sequences). */
  readonly canvas: HTMLCanvasElement | null;
  /** Reads the current canvas frame as a data URL (`''` when no canvas is attached). */
  toDataUrl(type?: string, quality?: number): string;
}

export interface VideoFrameSequenceOptions {
  /** Number of frames to render (`0..frames-1`, or `startFrame..startFrame+frames-1`). */
  frames: number;
  /** Frame rate in FPS. Default `30`. */
  fps?: number;
  /** Starting frame index. Default `0`. */
  startFrame?: number;
  /** Optional starting time offset in seconds. Default `0`. */
  offsetSeconds?: number;
  /** Optional deterministic seed offset (use when driving a standalone `render` callback without a seeded `target`). */
  seed?: number;
  /** Optional seekable target (`VideoBackgroundHandle`, `VideoFieldHandle`, `GlyphField`, or custom `{ seek }`). */
  target?: {
    seek(seconds: number): void;
    getCanvas?(): HTMLCanvasElement | null;
    readonly canvas?: HTMLCanvasElement | null;
    readonly offsetSeconds?: number;
  };
  /** Optional canvas element when driving a custom `render` callback directly. */
  canvas?: HTMLCanvasElement | null;
  /** Optional custom render callback (WebGL2 or pure CPU) awaited before `onFrame`. */
  render?: (frame: number, time: number) => void | Promise<void>;
  /** Invoked for every frame after seeking/rendering. May be async (Puppeteer screenshot, WebCodecs, FFmpeg pipe). */
  onFrame: (ctx: VideoFrameContext) => void | Promise<void>;
  /** Optional AbortSignal to stop rendering early. */
  signal?: AbortSignal;
}

export interface VideoFrameSequenceResult {
  readonly framesRendered: number;
  readonly fps: number;
  readonly durationSeconds: number;
  readonly aborted: boolean;
}

/**
 * Drives any WebGL2 or pure-CPU frame loop deterministically across `0..frames-1`, invoking `onFrame`
 * on every frame with `{ frame, time, progress, canvas, toDataUrl }` for Puppeteer, Hyperframes, or FFmpeg capture.
 */
export async function renderVideoFrameSequence(options: VideoFrameSequenceOptions): Promise<VideoFrameSequenceResult> {
  const total = Math.max(0, Math.floor(Number.isFinite(options.frames) ? options.frames : 0));
  const fps = typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30;
  const startFrame = typeof options.startFrame === 'number' && Number.isFinite(options.startFrame) ? Math.floor(options.startFrame) : 0;
  const targetMeta = options.target ? videoTargetMeta.get(options.target) : undefined;
  const targetOffset = targetMeta?.offsetSeconds
    ?? (typeof options.target?.offsetSeconds === 'number' && Number.isFinite(options.target.offsetSeconds)
      ? options.target.offsetSeconds
      : 0);
  const effectiveOffset = options.offsetSeconds !== undefined ? options.offsetSeconds : targetOffset;
  const clock = createDeterministicClock({
    fps,
    durationInFrames: total > 0 ? startFrame + total : 0,
    seed: options.seed,
    offsetSeconds: effectiveOffset,
  });

  for (let i = 0; i < total; i++) {
    if (options.signal?.aborted) {
      return { framesRendered: i, fps, durationSeconds: i / fps, aborted: true };
    }
    const frame = startFrame + i;
    const time = clock.timeAt(frame);
    const progress = total > 1 ? i / (total - 1) : 0;

    if (targetMeta) targetMeta.seekAbsolute(time);
    else if (options.target) options.target.seek(targetOffset ? time - targetOffset : time);
    if (options.render) await options.render(frame, time);

    const canvas = options.target?.getCanvas?.() ?? options.target?.canvas ?? options.canvas ?? null;
    const toDataUrl = (type = 'image/png', quality?: number) =>
      canvas && typeof canvas.toDataURL === 'function' ? canvas.toDataURL(type, quality) : '';

    await options.onFrame({ frame, time, progress, canvas, toDataUrl });
  }

  return { framesRendered: total, fps, durationSeconds: total / fps, aborted: false };
}

export type ScrollEase =
  | ((t: number) => number)
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out';

export interface BindScrollTarget {
  /** Seeks the target deterministically to `seconds`. */
  seek(seconds: number): void;
}

export interface BindScrollOptions {
  /** Element whose passage through the viewport drives progress `[0..1]`. Omit to bind to whole-page scroll. */
  triggerEl?: Element | null;
  /** Scroll container (`window` default, or an overflow-scroll `HTMLElement`). */
  scroller?: Window | HTMLElement | null;
  /**
   * Where progress `0` begins: with `triggerEl`, fraction of viewport height where `triggerEl.top` enters
   * (default `1` = bottom of viewport; `0` = top of viewport). Without `triggerEl`, document scroll fraction (default `0`).
   */
  start?: number;
  /**
   * Where progress `1` completes: with `triggerEl`, fraction of viewport height where `triggerEl.bottom` reaches
   * (default `0` = top of viewport; `1` = bottom of viewport). Without `triggerEl`, document scroll fraction (default `1`).
   */
  end?: number;
  /** Total timeline duration in seconds mapped across progress `[0..1]`. Default `4`. */
  duration?: number;
  /** Base timestamp offset in seconds added after easing. Default `0`. */
  offsetSeconds?: number;
  /** Easing function or curve name applied to normalized scroll progress. Default `'linear'`. */
  ease?: ScrollEase;
  /** Called whenever progress updates with `(easedProgress, timeSeconds)`. */
  onProgress?: (progress: number, timeSeconds: number) => void;
  /** Honor `prefers-reduced-motion: reduce` by holding a static frame instead of scrubbing. Default `true`. */
  respectReducedMotion?: boolean;
  /** Fixed progress `[0..1]` held when `prefers-reduced-motion: reduce` is active. Default `0`. */
  reducedProgress?: number;
}

export interface ScrollScrubHandle {
  /** Current eased normalized scroll progress in `[0..1]`. */
  readonly progress: number;
  /** Re-measures scroll position and seeks immediately. */
  refresh(): void;
  /** Removes scroll, resize, and reduced-motion listeners and cancels any pending frame. */
  destroy(): void;
}

const clampUnit = (v: number) => (!Number.isFinite(v) || v < 0 ? 0 : v > 1 ? 1 : v);

function resolveScrollEase(ease: ScrollEase | undefined): (t: number) => number {
  if (typeof ease === 'function') {
    return (t: number) => {
      const v = ease(clampUnit(t));
      return Number.isFinite(v) ? clampUnit(v) : clampUnit(t);
    };
  }
  switch (ease) {
    case 'ease-in':
      return t => t * t * t;
    case 'ease-out':
      return t => 1 - (1 - t) ** 3;
    case 'ease-in-out':
      return t => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
    default:
      return t => t;
  }
}

/**
 * Binds scroll position to any deterministic `{ seek(seconds): void }` target (`BackgroundHandle`,
 * `VideoBackgroundHandle`, `VideoFieldHandle`, `GlyphField`, `LiveProgramHandle`, or custom controller).
 * Coalesces updates with `requestAnimationFrame` and respects `prefers-reduced-motion`.
 */
export function bindScroll(target: BindScrollTarget, options: BindScrollOptions = {}): ScrollScrubHandle {
  if (!target || typeof target.seek !== 'function') {
    throw new TypeError('bindScroll() requires a target with a seek(seconds) method.');
  }
  const duration = typeof options.duration === 'number' && Number.isFinite(options.duration) && options.duration >= 0 ? options.duration : 4;
  const offsetSeconds = typeof options.offsetSeconds === 'number' && Number.isFinite(options.offsetSeconds) ? options.offsetSeconds : 0;
  const easeFn = resolveScrollEase(options.ease);
  const respectReduced = options.respectReducedMotion !== false;
  const reducedProgress = clampUnit(options.reducedProgress ?? 0);
  const triggerEl = options.triggerEl ?? null;
  const scroller = options.scroller ?? (typeof window !== 'undefined' ? window : null);
  const isElementScroller = scroller != null && typeof HTMLElement !== 'undefined' && scroller instanceof HTMLElement;

  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = respectReduced && !!motionQuery?.matches;
  let currentProgress = 0;
  let lastSeekTime = NaN;
  let raf = 0;
  let destroyed = false;

  const measureRawProgress = (): number => {
    if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
      const rect = triggerEl.getBoundingClientRect();
      let vh = typeof window !== 'undefined' && typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 800;
      let relTop = rect.top;
      if (isElementScroller) {
        const el = scroller as HTMLElement;
        const sRect = el.getBoundingClientRect();
        vh = sRect.height || el.clientHeight || vh;
        relTop = rect.top - sRect.top;
      }
      const startFrac = typeof options.start === 'number' && Number.isFinite(options.start) ? options.start : 1;
      const endFrac = typeof options.end === 'number' && Number.isFinite(options.end) ? options.end : 0;
      const span = Math.max(1, (startFrac - endFrac) * vh + rect.height);
      return clampUnit((startFrac * vh - relTop) / span);
    }
    let scrollY = 0;
    let maxScroll = 1;
    if (isElementScroller) {
      const el = scroller as HTMLElement;
      scrollY = el.scrollTop || 0;
      maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    } else if (typeof window !== 'undefined') {
      scrollY = window.scrollY ?? (window as unknown as { pageYOffset?: number }).pageYOffset ?? 0;
      const vh = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 800;
      const docHeight = typeof document !== 'undefined' ? (document.documentElement?.scrollHeight ?? document.body?.scrollHeight ?? vh) : vh;
      maxScroll = Math.max(1, docHeight - vh);
    }
    const docFrac = clampUnit(scrollY / maxScroll);
    const startFrac = typeof options.start === 'number' && Number.isFinite(options.start) ? options.start : 0;
    const endFrac = typeof options.end === 'number' && Number.isFinite(options.end) ? options.end : 1;
    return clampUnit((docFrac - startFrac) / Math.max(1e-6, endFrac - startFrac));
  };

  const apply = (force = false) => {
    if (destroyed) return;
    const raw = reduced ? reducedProgress : measureRawProgress();
    const eased = clampUnit(easeFn(raw));
    const timeSeconds = offsetSeconds + eased * duration;
    currentProgress = eased;
    if (force || timeSeconds !== lastSeekTime) {
      lastSeekTime = timeSeconds;
      target.seek(timeSeconds);
      options.onProgress?.(eased, timeSeconds);
    }
  };

  const schedule = () => {
    if (destroyed || reduced) return;
    if (typeof requestAnimationFrame === 'function') {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        apply(false);
      });
    } else {
      apply(false);
    }
  };

  const onMotionChange = (event?: MediaQueryListEvent) => {
    if (destroyed) return;
    const isReduced = typeof event?.matches === 'boolean' ? event.matches : !!motionQuery?.matches;
    reduced = respectReduced && isReduced;
    apply(true);
  };

  const scrollTarget = scroller as { addEventListener?: EventTarget['addEventListener']; removeEventListener?: EventTarget['removeEventListener'] } | null;
  scrollTarget?.addEventListener?.('scroll', schedule, { passive: true });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', schedule, { passive: true });
  }
  motionQuery?.addEventListener?.('change', onMotionChange);

  // Sync Frame 0 immediately with current scroll position.
  apply(true);

  return {
    get progress() { return currentProgress; },
    refresh() {
      if (destroyed) return;
      if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
      apply(true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
      scrollTarget?.removeEventListener?.('scroll', schedule);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', schedule);
      }
      motionQuery?.removeEventListener?.('change', onMotionChange);
    },
  };
}
