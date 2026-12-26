/**
 * asciify-engine/angular: zero-dependency Angular 16–20 controllers (Standalone, Signals, Zoneless,
 * NgModule, SSR) + native Custom Elements (`<ascii-background>`, `<ascii-hero>`, `<ascii-field>`).
 *
 * - Structural Angular types (`ElementRefLike`, `NgZoneLike`, `DestroyRefLike`) — zero `@angular/core` or Ivy dependency
 * - Runs WebGL2 / `rAF` work inside `ngZone.runOutsideAngular()` so 60fps frames NEVER trigger change detection
 * - Automatic teardown via `destroyRef.onDestroy()`
 * - Deterministic frame / clock sync (`frame`, `fps`, `time`, `seed`, `seek()`, `renderFrame()`)
 * - Idempotent native Web Components via `registerAsciifyElements(prefix = 'ascii')` (works in Angular with
 *   `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel, or plain HTML)
 *
 * Zero runtime or peer dependencies and zero work at import time (100% SSR safe).
 */
import {
  background,
  resolveShaderPalette,
  type BackgroundHandle,
  type BackgroundOptions,
  type BackgroundPreset,
} from './backgrounds';
import {
  mountGlyphField,
  resolveDeterministicTime,
  type GlyphField,
  type GlyphFieldOptions,
} from './field';
import { getCachedBackground, preloadBackground, type BackgroundPresetName } from './video';

export { preloadBackground, type BackgroundPresetName };

/** What a kit function returns: anything with `destroy()`, and usually `update()`. */
export interface AsciifyHandle {
  destroy(): void;
  update?(options: never): void;
}

/** A kit function, `background`, `mountGlyphField` (on a canvas), or your own: mounts on an element with options and returns a handle. */
export type AsciifyMount<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement> = (element: E, options: O) => H;

// ─── Structural Angular Types (zero @angular/core import!) ───────────────────

/** Structural match for Angular's `ElementRef<T>`. */
export interface ElementRefLike<T = HTMLElement> {
  readonly nativeElement: T;
}

/** Structural match for Angular's `NgZone` — keeps 60fps WebGL/rAF loops outside Angular change detection. */
export interface NgZoneLike {
  runOutsideAngular<T>(fn: () => T): T;
}

/** Structural match for Angular 16+'s `DestroyRef` — automatically destroys the mounted handle on component teardown. */
export interface DestroyRefLike {
  onDestroy(callback: () => void): () => void;
}

/** Optional Angular lifecycle / zone hooks passed to every controller factory. */
export interface AngularBindOptions {
  /** When supplied, mounting, updates, preset loads, and seeking run via `ngZone.runOutsideAngular(...)`. */
  ngZone?: NgZoneLike;
  /** When supplied, automatically registers `controller.destroy()` via `destroyRef.onDestroy(...)`. */
  destroyRef?: DestroyRefLike;
}

/** Imperative controller returned by `createAsciiBackgroundController`, `createAsciiFieldController`, `createAsciiHeroController`, and `createAsciifyController`. */
export interface AsciifyController<O, H extends AsciifyHandle> {
  readonly handle: H | null;
  update(next: Partial<O> | O): void;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
  destroy(): void;
}

type OptionsRecord = Record<string, unknown>;

type SeekableHandle = {
  seek?: (seconds: number) => void;
  renderFrame?: (seconds?: number) => void;
  seekable?: boolean;
  field?: { seek?: (seconds: number) => void; renderFrame?: (seconds?: number) => void } | null;
};

function syncSeekable(handle: unknown, seconds: number): boolean {
  if (!handle || typeof handle !== 'object') return false;
  const h = handle as SeekableHandle;
  if (h.seekable === false) return false;
  if ('seekPhase' in h) return false;
  if (typeof h.seek === 'function') {
    h.seek(seconds);
    return true;
  }
  if (h.field && typeof h.field.seek === 'function') {
    h.field.seek(seconds);
    return true;
  }
  return false;
}

function invokeRenderFrame(handle: unknown, seconds?: number): boolean {
  if (!handle || typeof handle !== 'object') return false;
  const h = handle as SeekableHandle;
  if (h.seekable === false) return false;
  if ('seekPhase' in h) return false;
  if (typeof h.renderFrame === 'function') {
    h.renderFrame(seconds);
    return true;
  }
  if (h.field && typeof h.field.renderFrame === 'function') {
    h.field.renderFrame(seconds);
    return true;
  }
  if (seconds !== undefined) return syncSeekable(handle, seconds);
  return false;
}

const isDevEnv = () => {
  const proc = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  return !proc?.env?.NODE_ENV || proc.env.NODE_ENV !== 'production';
};

function unwrapElement<T extends HTMLElement>(target: ElementRefLike<T> | T): T {
  return target && typeof target === 'object' && 'nativeElement' in target
    ? target.nativeElement
    : target;
}

function runOutside<T>(ngZone: NgZoneLike | undefined, fn: () => T): T {
  return ngZone && typeof ngZone.runOutsideAngular === 'function'
    ? ngZone.runOutsideAngular(fn)
    : fn();
}

/**
 * Low-level binding driven by Angular controllers and Custom Elements: attaches a DOM element,
 * wraps callbacks stably, diffs changed options, and syncs deterministic `time` / `frame` / `fps` via `seek()`.
 */
export function createAsciifyBinding<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  mount: AsciifyMount<O, H, E>,
  onHandle?: (handle: H | null) => void,
) {
  let element: E | null = null;
  let handle: H | null = null;
  let latest: OptionsRecord = {};
  let sent: OptionsRecord = {};
  const wrappers = new Map<string, (...args: unknown[]) => unknown>();

  const wrap = (key: string) => {
    let fn = wrappers.get(key);
    if (!fn) {
      wrappers.set(
        key,
        (fn = (...args: unknown[]) => (latest[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args)),
      );
    }
    return fn;
  };

  const resolved = (from: OptionsRecord) => {
    const out: OptionsRecord = {};
    for (const [key, value] of Object.entries(from)) {
      out[key] = typeof value === 'function' ? wrap(key) : value;
    }
    return out;
  };

  const start = () => {
    if (!element || handle) return;
    sent = resolved(latest);
    handle = mount(element, sent as O);
    onHandle?.(handle);
  };

  const stop = () => {
    const was = handle;
    handle = null;
    if (was) {
      was.destroy();
      onHandle?.(null);
    }
  };

  return {
    attach(next: E | null) {
      if (next === element) return;
      stop();
      element = next;
      start();
    },
    set(options: O | undefined) {
      latest = { ...((options ?? {}) as OptionsRecord) };
      if (!handle) return;
      const next = resolved(latest);
      const changed: OptionsRecord = {};
      let any = false;
      for (const key of new Set([...Object.keys(next), ...Object.keys(sent)])) {
        if (!Object.is(next[key], sent[key])) {
          changed[key] = next[key];
          any = true;
        }
      }
      sent = next;
      if (!any) return;
      const changedKeys = Object.keys(changed);
      const onlyClockChanged = changedKeys.every(k => k === 'time' || k === 'frame' || k === 'fps');
      const det = resolveDeterministicTime({
        time: typeof next.time === 'number' ? next.time : undefined,
        frame: typeof next.frame === 'number' ? next.frame : undefined,
        fps: typeof next.fps === 'number' ? next.fps : 30,
      });
      if (onlyClockChanged && det !== undefined && syncSeekable(handle, det)) return;
      (handle.update as ((o: OptionsRecord) => void) | undefined)?.(changed);
      if (det !== undefined && (changedKeys.includes('time') || changedKeys.includes('frame') || changedKeys.includes('fps'))) {
        syncSeekable(handle, det);
      }
    },
    detach() {
      stop();
      element = null;
    },
    get handle() {
      return handle;
    },
  };
}

// ─── Controller Option Types ─────────────────────────────────────────────────

export type AsciiBackgroundPresetInput = BackgroundPreset | BackgroundPresetName;

export interface AsciiBackgroundControllerOptions extends Omit<BackgroundOptions, 'preset'> {
  /** A `BackgroundPreset` object (`halo`, `shaderArcs`, custom `defineBackground(...)`) OR any built-in preset name (`'halo'`, `'shaderArcs'`, ...). */
  preset: AsciiBackgroundPresetInput;
  /** Called with the mounted `BackgroundHandle`, and with `null` on destroy. */
  onHandle?: (handle: BackgroundHandle | null) => void;
  /** Called if loading a string preset name fails. */
  onError?: (error: Error) => void;
  /** Explicit deterministic simulation time in seconds (disables rAF auto-advance). */
  time?: number;
  /** Explicit deterministic frame index (used with `fps` to compute `frame / fps`). */
  frame?: number;
  /** Frame rate in FPS for deterministic `frame` mode. Default `30`. */
  fps?: number;
  /** Deterministic seed offset in seconds. */
  seed?: number;
  /** Allow mounting on software WebGL2 renderers (SwiftShader, llvmpipe, Remotion Lambda). */
  allowSoftware?: boolean;
  /** Preserve the WebGL drawing buffer for `toDataURL()` / screenshot readback. */
  preserveDrawingBuffer?: boolean;
}

export interface AsciiFieldControllerOptions extends GlyphFieldOptions {
  /** Called with the mounted `GlyphField` handle, and with `null` on destroy. */
  onHandle?: (handle: GlyphField | null) => void;
}

export interface AsciiHeroControllerOptions extends Omit<AsciiBackgroundControllerOptions, 'preset' | 'onHandle'> {
  /** Background preset name or object (`'halo'`, `'shaderArcs'`, custom `defineBackground(...)`). Default `'halo'`. */
  preset?: AsciiBackgroundPresetInput;
  /** Optional media / video / canvas source instead of a generated background preset. */
  source?: GlyphFieldOptions['source'];
  /** Automatically protect foreground child content with a clear zone. Default `true`. */
  autoClear?: boolean;
  /** Optional CSS selector inside the hero element identifying the foreground content to keep clear. */
  clearSelector?: string;
  /** Called with the mounted `BackgroundHandle` (preset mode) or `GlyphField` (`source` mode), and with `null` on destroy. */
  onHandle?: (handle: BackgroundHandle | GlyphField | null) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function readInlineStyle(style: CSSStyleDeclaration | undefined, prop: 'position' | 'isolation' | 'overflow' | 'display'): string {
  if (!style) return '';
  const direct = style[prop];
  if (typeof direct === 'string' && direct.length > 0) return direct;
  if (typeof style.getPropertyValue === 'function') return style.getPropertyValue(prop) ?? '';
  return '';
}

function writeInlineStyle(style: CSSStyleDeclaration | undefined, prop: 'position' | 'isolation' | 'overflow' | 'display', value: string): void {
  if (!style) return;
  if (value) {
    if (typeof style.setProperty === 'function') style.setProperty(prop, value);
    style[prop] = value;
  } else {
    if (typeof style.removeProperty === 'function') style.removeProperty(prop);
    style[prop] = '';
  }
}

function detectDocumentDark(): boolean {
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    const attr = (root.getAttribute?.('data-theme') ?? root.getAttribute?.('data-mode') ?? '').trim().toLowerCase();
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    const cls = root.classList;
    if (cls?.contains?.('dark')) return true;
    if (cls?.contains?.('light')) return false;
    const className = typeof root.className === 'string' ? root.className : '';
    if (/\bdark\b/.test(className)) return true;
    if (/\blight\b/.test(className)) return false;
  }
  return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
}

function resolveHeroPalette(palette: BackgroundOptions['palette']): { ramp?: string[]; ink?: string } {
  if (!palette) return {};
  if (Array.isArray(palette)) {
    const stops = palette.filter((s): s is string => typeof s === 'string');
    return stops.length >= 2 ? { ramp: stops, ink: stops[stops.length - 1] } : stops.length === 1 ? { ink: stops[0] } : {};
  }
  if (typeof palette === 'string') {
    const named = resolveShaderPalette(palette);
    if (named && named.length >= 2) return { ramp: named, ink: named[named.length - 1] };
    return { ink: palette };
  }
  if (typeof palette === 'object') {
    const dark = detectDocumentDark();
    const pair = palette as { light?: string; dark?: string };
    const picked = pair[dark ? 'dark' : 'light'] ?? pair.dark ?? pair.light;
    return picked ? { ink: picked } : {};
  }
  return {};
}

function detectHeroForeground(node: HTMLElement, selector?: string): HTMLElement | null {
  if (selector && typeof node.querySelector === 'function') {
    const matched = node.querySelector(selector);
    if (matched) return matched as HTMLElement;
  }
  const kids = Array.from((node.children ?? node.childNodes ?? []) as ArrayLike<Element>);
  for (const child of kids) {
    if (!child || typeof child !== 'object') continue;
    const tag = (child.tagName ?? '').toUpperCase();
    if (!tag || tag === 'CANVAS' || tag === 'STYLE' || tag === 'SCRIPT') continue;
    const dataset = (child as HTMLElement).dataset;
    if (dataset && (dataset.asciiKit !== undefined || dataset.asciiHeroCanvas !== undefined)) continue;
    if (typeof child.getAttribute === 'function' && child.getAttribute('aria-hidden') === 'true') continue;
    return child as HTMLElement;
  }
  return null;
}

function translateHeroToFieldOptions(
  params: AsciiHeroControllerOptions,
  clearTarget: unknown,
): GlyphFieldOptions {
  const look = (params.look && typeof params.look === 'object' ? params.look : {}) as GlyphFieldOptions;
  const { ramp: paletteRamp, ink: paletteInk } = resolveHeroPalette(params.palette);
  const isFieldColorMode = params.color === 'ink' || params.color === 'source';
  const ink = params.ink
    ?? (!isFieldColorMode && typeof params.color === 'string' ? params.color : undefined)
    ?? paletteInk
    ?? look.ink;
  const ramp = look.ramp ?? paletteRamp;
  const hover = params.hover !== undefined
    ? params.hover
    : params.cursor === false
      ? 'none'
      : params.cursor === true
        ? undefined
        : params.cursor;
  const resolvedClear = (() => {
    if (Array.isArray(clearTarget) || typeof clearTarget === 'function') {
      return {
        rects: clearTarget,
        ...(params.clearPadding !== undefined ? { padding: params.clearPadding } : {}),
        ...(params.clearSoftness !== undefined ? { softness: params.clearSoftness } : {}),
        ...(params.clearStrength !== undefined ? { strength: params.clearStrength } : {}),
      };
    }
    if (clearTarget && typeof clearTarget === 'object' && params.clearPadding !== undefined) {
      return { element: clearTarget as HTMLElement, padding: params.clearPadding };
    }
    return clearTarget;
  })();

  const raw = params as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {
    ...look,
    source: params.source,
    clear: resolvedClear,
  };
  if (ramp) out.ramp = ramp;
  if (ink !== undefined) out.ink = ink;
  if (isFieldColorMode) out.color = params.color;
  if (params.accent !== undefined && look.highlight === undefined) out.highlight = params.accent;
  if (hover !== undefined) out.hover = hover;
  for (const k of [
    'finish', 'surface', 'click', 'tap', 'hoverOptions', 'clickOptions', 'mark', 'charset',
    'cellSize', 'speed', 'scope', 'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma',
    'invert', 'saturation', 'vignette', 'post', 'depth', 'effects', 'onClick', 'onHover',
    'onError', 'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
  ]) {
    if (raw[k] !== undefined) out[k] = raw[k];
  }
  if (params.reducedMotion === true) {
    out.speed = 0;
    out.drift = 0;
    out.respectReducedMotion = true;
  } else if (params.reducedMotion === false) {
    out.respectReducedMotion = false;
  }
  return out as GlyphFieldOptions;
}

// ─── Angular Controllers ─────────────────────────────────────────────────────

/**
 * Generic Angular controller for any Asciify mount function (`background`, `mountGlyphField`, `odometer`, …).
 * Runs mount/update/seek inside `ngZone.runOutsideAngular()` when provided, and auto-destroys via `destroyRef.onDestroy()`.
 */
export function createAsciifyController<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  mount: AsciifyMount<O, H, E>,
  target: ElementRefLike<E> | E,
  options?: O,
  bindOpts?: AngularBindOptions,
): AsciifyController<O, H> {
  const el = unwrapElement(target);
  const ngZone = bindOpts?.ngZone;
  let current: OptionsRecord = { ...((options ?? {}) as OptionsRecord) };
  let destroyed = false;
  let unsubscribeDestroy: (() => void) | undefined;

  const binding = createAsciifyBinding<O, H, E>(mount);

  if (el) {
    runOutside(ngZone, () => {
      binding.set(current as O);
      binding.attach(el);
    });
  }

  const controller: AsciifyController<O, H> = {
    get handle() {
      return binding.handle;
    },
    update(next: Partial<O> | O) {
      if (destroyed || !next) return;
      current = { ...current, ...(next as OptionsRecord) };
      runOutside(ngZone, () => {
        binding.set(current as O);
      });
    },
    seek(seconds: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        syncSeekable(binding.handle, seconds);
      });
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        invokeRenderFrame(binding.handle, seconds);
      });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const unsub = unsubscribeDestroy;
      unsubscribeDestroy = undefined;
      unsub?.();
      runOutside(ngZone, () => {
        binding.detach();
      });
    },
  };

  if (bindOpts?.destroyRef && typeof bindOpts.destroyRef.onDestroy === 'function') {
    unsubscribeDestroy = bindOpts.destroyRef.onDestroy(() => controller.destroy());
  }

  return controller;
}

/**
 * Angular controller for any Asciify background (built-in preset name, preset object, or custom `defineBackground()`).
 * Automatically runs WebGL2 & rAF outside Angular's zone and destroys cleanly via `DestroyRef`.
 */
export function createAsciiBackgroundController(
  target: ElementRefLike<HTMLElement> | HTMLElement,
  options: AsciiBackgroundControllerOptions,
  bindOpts?: AngularBindOptions,
): AsciifyController<AsciiBackgroundControllerOptions, BackgroundHandle> {
  const el = unwrapElement(target);
  const ngZone = bindOpts?.ngZone;
  let current: AsciiBackgroundControllerOptions = { ...options };
  let resolvedPreset: BackgroundPreset | null = null;
  let lastPresetInput: AsciiBackgroundPresetInput | undefined;
  let loadSeq = 0;
  let destroyed = false;
  let unsubscribeDestroy: (() => void) | undefined;

  const binding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
    (node, opts) => background(node, opts),
    next => current.onHandle?.(next),
  );

  const buildBgOpts = (preset: BackgroundPreset): BackgroundOptions => {
    const { preset: _p, onHandle: _h, onError: _e, ...rest } = current;
    return { ...(rest as Omit<BackgroundOptions, 'preset'>), preset };
  };

  const commit = (preset: BackgroundPreset) => {
    if (destroyed || !el) return;
    resolvedPreset = preset;
    runOutside(ngZone, () => {
      binding.set(buildBgOpts(preset));
      binding.attach(el);
    });
  };

  const syncPreset = () => {
    if (destroyed || !el) return;
    const presetInput = current.preset;
    if (typeof presetInput !== 'string') {
      loadSeq++;
      lastPresetInput = presetInput;
      commit(presetInput);
      return;
    }

    const cached = getCachedBackground(presetInput);
    if (cached) {
      loadSeq++;
      lastPresetInput = presetInput;
      commit(cached);
      return;
    }

    if (lastPresetInput === presetInput) {
      if (resolvedPreset) commit(resolvedPreset);
      return;
    }

    lastPresetInput = presetInput;
    const seq = ++loadSeq;
    runOutside(ngZone, () => {
      void preloadBackground(presetInput).then(
        loaded => {
          if (destroyed || seq !== loadSeq) return;
          commit(loaded);
        },
        err => {
          if (destroyed || seq !== loadSeq) return;
          const error = err instanceof Error ? err : new Error(String(err));
          current.onError?.(error);
          if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn(`[asciify-engine/angular] Failed to load background preset "${presetInput}": ${error.message}`);
          }
        },
      );
    });
  };

  syncPreset();

  const controller: AsciifyController<AsciiBackgroundControllerOptions, BackgroundHandle> = {
    get handle() {
      return binding.handle;
    },
    update(next: Partial<AsciiBackgroundControllerOptions> | AsciiBackgroundControllerOptions) {
      if (destroyed || !next) return;
      current = { ...current, ...next };
      syncPreset();
    },
    seek(seconds: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        syncSeekable(binding.handle, seconds);
      });
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        invokeRenderFrame(binding.handle, seconds);
      });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      loadSeq++;
      const unsub = unsubscribeDestroy;
      unsubscribeDestroy = undefined;
      unsub?.();
      runOutside(ngZone, () => {
        binding.detach();
      });
    },
  };

  if (bindOpts?.destroyRef && typeof bindOpts.destroyRef.onDestroy === 'function') {
    unsubscribeDestroy = bindOpts.destroyRef.onDestroy(() => controller.destroy());
  }

  return controller;
}

/**
 * Angular controller for mounting a GPU `GlyphField` on a `<canvas>`.
 * Automatically runs WebGL2 & rAF outside Angular's zone and destroys cleanly via `DestroyRef`.
 */
export function createAsciiFieldController(
  target: ElementRefLike<HTMLCanvasElement> | HTMLCanvasElement,
  options: AsciiFieldControllerOptions = {},
  bindOpts?: AngularBindOptions,
): AsciifyController<AsciiFieldControllerOptions, GlyphField> {
  const canvas = unwrapElement(target);
  const ngZone = bindOpts?.ngZone;
  let current: AsciiFieldControllerOptions = { ...options };
  let destroyed = false;
  let unsubscribeDestroy: (() => void) | undefined;

  const binding = createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    next => current.onHandle?.(next),
  );

  const stripOpts = (opts: AsciiFieldControllerOptions): GlyphFieldOptions => {
    const { onHandle: _h, ...rest } = opts;
    return rest;
  };

  if (canvas) {
    runOutside(ngZone, () => {
      binding.set(stripOpts(current));
      binding.attach(canvas);
    });
  }

  const controller: AsciifyController<AsciiFieldControllerOptions, GlyphField> = {
    get handle() {
      return binding.handle;
    },
    update(next: Partial<AsciiFieldControllerOptions> | AsciiFieldControllerOptions) {
      if (destroyed || !next) return;
      current = { ...current, ...next };
      runOutside(ngZone, () => {
        binding.set(stripOpts(current));
      });
    },
    seek(seconds: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        syncSeekable(binding.handle, seconds);
      });
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      runOutside(ngZone, () => {
        invokeRenderFrame(binding.handle, seconds);
      });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const unsub = unsubscribeDestroy;
      unsubscribeDestroy = undefined;
      unsub?.();
      runOutside(ngZone, () => {
        binding.detach();
      });
    },
  };

  if (bindOpts?.destroyRef && typeof bindOpts.destroyRef.onDestroy === 'function') {
    unsubscribeDestroy = bindOpts.destroyRef.onDestroy(() => controller.destroy());
  }

  return controller;
}

/**
 * Angular controller for a turnkey full-bleed ASCII hero section with `autoClear` foreground
 * detection, host style management/restoration, and support for both `preset` and media `source` modes.
 */
export function createAsciiHeroController(
  target: ElementRefLike<HTMLElement> | HTMLElement,
  options: AsciiHeroControllerOptions = {},
  bindOpts?: AngularBindOptions,
): AsciifyController<AsciiHeroControllerOptions, BackgroundHandle | GlyphField> {
  const el = unwrapElement(target);
  const ngZone = bindOpts?.ngZone;
  let current: AsciiHeroControllerOptions = { ...options };
  let bgCtrl: AsciifyController<AsciiBackgroundControllerOptions, BackgroundHandle> | null = null;
  let fieldCtrl: AsciifyController<AsciiFieldControllerOptions, GlyphField> | null = null;
  let ownedCanvas: HTMLCanvasElement | null = null;
  let mode: 'preset' | 'source' | null = null;
  let destroyed = false;
  let unsubscribeDestroy: (() => void) | undefined;

  const prevStyle = {
    position: readInlineStyle(el?.style, 'position'),
    isolation: readInlineStyle(el?.style, 'isolation'),
    overflow: readInlineStyle(el?.style, 'overflow'),
  };
  if (el?.style) {
    if (!prevStyle.position || prevStyle.position === 'static') writeInlineStyle(el.style, 'position', 'relative');
    if (!prevStyle.isolation) writeInlineStyle(el.style, 'isolation', 'isolate');
    if (!prevStyle.overflow) writeInlineStyle(el.style, 'overflow', 'hidden');
  }

  const teardownActive = () => {
    bgCtrl?.destroy();
    bgCtrl = null;
    fieldCtrl?.destroy();
    fieldCtrl = null;
    if (ownedCanvas) {
      ownedCanvas.remove?.();
      ownedCanvas = null;
    }
    mode = null;
  };

  const resolveClear = (opts: AsciiHeroControllerOptions): unknown => {
    if (opts.clear !== undefined) return opts.clear;
    if (opts.autoClear === false || !el) return false;
    return detectHeroForeground(el, opts.clearSelector) ?? false;
  };

  const sync = () => {
    if (destroyed || !el) return;
    const clearTarget = resolveClear(current);
    const nextMode: 'preset' | 'source' = current.source ? 'source' : 'preset';

    if (mode !== null && mode !== nextMode) {
      teardownActive();
    }

    if (nextMode === 'source') {
      const fieldOpts: AsciiFieldControllerOptions = {
        ...translateHeroToFieldOptions(current, clearTarget),
        onHandle: current.onHandle as ((h: GlyphField | null) => void) | undefined,
      };
      if (!ownedCanvas && typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        if (canvas.dataset) canvas.dataset.asciiHeroCanvas = 'true';
        if (canvas.style) {
          canvas.style.position = 'absolute';
          canvas.style.inset = '0';
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.zIndex = '-1';
          if (current.opacity !== undefined) canvas.style.opacity = String(current.opacity);
        }
        if (typeof el.prepend === 'function') el.prepend(canvas);
        else if (typeof el.insertBefore === 'function') el.insertBefore(canvas, el.firstChild ?? null);
        else el.appendChild(canvas);
        ownedCanvas = canvas;
      } else if (ownedCanvas?.style && current.opacity !== undefined) {
        ownedCanvas.style.opacity = String(current.opacity);
      }
      if (ownedCanvas) {
        if (!fieldCtrl) fieldCtrl = createAsciiFieldController(ownedCanvas, fieldOpts, { ngZone });
        else fieldCtrl.update(fieldOpts);
      }
      mode = 'source';
      return;
    }

    const { source: _s, autoClear: _a, clearSelector: _cs, ...bgRest } = current;
    const bgOpts: AsciiBackgroundControllerOptions = {
      ...bgRest,
      preset: current.preset ?? 'halo',
      clear: clearTarget as BackgroundOptions['clear'],
      onHandle: current.onHandle as ((h: BackgroundHandle | null) => void) | undefined,
    };
    if (!bgCtrl) bgCtrl = createAsciiBackgroundController(el, bgOpts, { ngZone });
    else bgCtrl.update(bgOpts);
    mode = 'preset';
  };

  sync();

  const controller: AsciifyController<AsciiHeroControllerOptions, BackgroundHandle | GlyphField> = {
    get handle() {
      return mode === 'source' ? (fieldCtrl?.handle ?? null) : (bgCtrl?.handle ?? null);
    },
    update(next: Partial<AsciiHeroControllerOptions> | AsciiHeroControllerOptions) {
      if (destroyed || !next) return;
      current = { ...current, ...next };
      sync();
    },
    seek(seconds: number) {
      if (destroyed) return;
      if (mode === 'source') fieldCtrl?.seek(seconds);
      else bgCtrl?.seek(seconds);
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      if (mode === 'source') fieldCtrl?.renderFrame(seconds);
      else bgCtrl?.renderFrame(seconds);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const unsub = unsubscribeDestroy;
      unsubscribeDestroy = undefined;
      unsub?.();
      teardownActive();
      if (el?.style) {
        writeInlineStyle(el.style, 'position', prevStyle.position);
        writeInlineStyle(el.style, 'isolation', prevStyle.isolation);
        writeInlineStyle(el.style, 'overflow', prevStyle.overflow);
      }
    },
  };

  if (bindOpts?.destroyRef && typeof bindOpts.destroyRef.onDestroy === 'function') {
    unsubscribeDestroy = bindOpts.destroyRef.onDestroy(() => controller.destroy());
  }

  return controller;
}

// ─── Native Custom Elements (Angular CUSTOM_ELEMENTS_SCHEMA, Astro, Lit, HTMX, HTML) ──

const NUMERIC_ATTRS = new Set([
  'speed', 'cellSize', 'frame', 'fps', 'time', 'seed', 'opacity', 'dither',
  'brightness', 'contrast', 'gamma', 'saturation', 'vignette', 'drift', 'scale',
]);

const BOOLEAN_ATTRS = new Set([
  'autoClear', 'allowSoftware', 'preserveDrawingBuffer', 'depth', 'invert',
  'reducedMotion', 'lazy', 'live', 'worker',
]);

const BOOL_OR_STRING_ATTRS = new Set(['hover', 'cursor', 'click', 'tap']);

const BG_OBSERVED_ATTRIBUTES = [
  'preset', 'finish', 'surface', 'palette', 'color', 'ink', 'accent', 'hover', 'cursor',
  'click', 'tap', 'mark', 'charset', 'speed', 'cell-size', 'opacity', 'dither', 'depth',
  'scope', 'sample', 'glyph-order', 'brightness', 'contrast', 'gamma', 'invert',
  'saturation', 'vignette', 'frame', 'fps', 'time', 'seed', 'allow-software',
  'preserve-drawing-buffer', 'reduced-motion', 'lazy', 'poster', 'text',
] as const;

const HERO_OBSERVED_ATTRIBUTES = [
  ...BG_OBSERVED_ATTRIBUTES,
  'source', 'src', 'auto-clear', 'clear-selector',
] as const;

const FIELD_OBSERVED_ATTRIBUTES = [
  'source', 'src', 'scene', 'finish', 'surface', 'color', 'ink', 'highlight', 'background',
  'hover', 'click', 'tap', 'mark', 'charset', 'speed', 'cell-size', 'brightness', 'contrast',
  'gamma', 'invert', 'saturation', 'vignette', 'frame', 'fps', 'time', 'seed',
  'allow-software', 'preserve-drawing-buffer', 'label', 'fit', 'drift', 'scale', 'live', 'worker',
] as const;

const camelCase = (attr: string) => attr.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());

function parseElementAttribute(attrName: string, raw: string | null): { key: string; value: unknown } {
  const key = attrName === 'src' ? 'source' : camelCase(attrName);
  if (raw === null) return { key, value: undefined };
  const trimmed = raw.trim();
  if (NUMERIC_ATTRS.has(key)) {
    const n = Number(trimmed);
    return { key, value: trimmed !== '' && Number.isFinite(n) ? n : undefined };
  }
  if (BOOLEAN_ATTRS.has(key)) {
    if (trimmed === '' || trimmed === 'true') return { key, value: true };
    if (trimmed === 'false') return { key, value: false };
    return { key, value: Boolean(trimmed) };
  }
  if (BOOL_OR_STRING_ATTRS.has(key)) {
    if (trimmed === '' || trimmed === 'true') return { key, value: true };
    if (trimmed === 'false') return { key, value: false };
    return { key, value: raw };
  }
  if (key === 'palette' && /^[\[{]/.test(trimmed)) {
    try {
      return { key, value: JSON.parse(trimmed) };
    } catch {
      return { key, value: raw };
    }
  }
  return { key, value: raw };
}

export interface AsciiBackgroundElement extends HTMLElement {
  preset: AsciiBackgroundPresetInput;
  finish: BackgroundOptions['finish'];
  palette: BackgroundOptions['palette'];
  hover: BackgroundOptions['hover'];
  tap: BackgroundOptions['click'];
  /** JS property setter for the `click` impulse (distinct from native `HTMLElement.prototype.click()`). */
  clickEffect: BackgroundOptions['click'];
  mark: BackgroundOptions['mark'];
  charset: BackgroundOptions['charset'];
  speed: number | undefined;
  cellSize: number | undefined;
  frame: number | undefined;
  fps: number | undefined;
  time: number | undefined;
  seed: number | undefined;
  allowSoftware: boolean | undefined;
  preserveDrawingBuffer: boolean | undefined;
  options: Partial<AsciiBackgroundControllerOptions> | null;
  readonly handle: BackgroundHandle | null;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

export interface AsciiHeroElement extends Omit<AsciiBackgroundElement, 'handle' | 'options'> {
  source: GlyphFieldOptions['source'];
  autoClear: boolean | undefined;
  clearSelector: string | undefined;
  options: Partial<AsciiHeroControllerOptions> | null;
  readonly handle: BackgroundHandle | GlyphField | null;
}

export interface AsciiFieldElement extends HTMLElement {
  source: GlyphFieldOptions['source'];
  scene: GlyphFieldOptions['scene'];
  finish: GlyphFieldOptions['finish'];
  surface: GlyphFieldOptions['surface'];
  hover: GlyphFieldOptions['hover'];
  tap: GlyphFieldOptions['click'];
  /** JS property setter for the `click` impulse (distinct from native `HTMLElement.prototype.click()`). */
  clickEffect: GlyphFieldOptions['click'];
  mark: GlyphFieldOptions['mark'];
  charset: GlyphFieldOptions['charset'];
  speed: number | undefined;
  cellSize: number | undefined;
  ink: string | undefined;
  color: GlyphFieldOptions['color'];
  frame: number | undefined;
  fps: number | undefined;
  time: number | undefined;
  seed: number | undefined;
  allowSoftware: boolean | undefined;
  preserveDrawingBuffer: boolean | undefined;
  options: Partial<AsciiFieldControllerOptions> | null;
  readonly handle: GlyphField | null;
  readonly canvas: HTMLCanvasElement | null;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

function installLiveProps(proto: object, propKeys: readonly string[], read: (el: any, key: string) => unknown, write: (el: any, key: string, val: unknown) => void) {
  for (const key of propKeys) {
    const optKey = key === 'clickEffect' ? 'click' : key;
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: true,
      get() {
        return read(this, optKey);
      },
      set(val: unknown) {
        write(this, optKey, val);
      },
    });
  }
}

// Note: `click` is observed as an HTML attribute (`click="gold-bloom"`), while JS properties expose
// `tap` and `clickEffect` (plus `options.click`) so native `HTMLElement.prototype.click()` is never shadowed.
const BG_LIVE_PROPS = [
  'preset', 'finish', 'surface', 'palette', 'color', 'ink', 'accent', 'hover', 'cursor',
  'clickEffect', 'tap', 'mark', 'charset', 'speed', 'cellSize', 'opacity', 'dither', 'depth',
  'frame', 'fps', 'time', 'seed', 'allowSoftware', 'preserveDrawingBuffer', 'reducedMotion',
  'lazy', 'poster', 'text',
] as const;

const HERO_LIVE_PROPS = [...BG_LIVE_PROPS, 'source', 'autoClear', 'clearSelector'] as const;

const FIELD_LIVE_PROPS = [
  'source', 'scene', 'finish', 'surface', 'color', 'ink', 'highlight', 'background',
  'hover', 'clickEffect', 'tap', 'mark', 'charset', 'speed', 'cellSize', 'frame', 'fps', 'time',
  'seed', 'allowSoftware', 'preserveDrawingBuffer', 'label', 'fit', 'drift', 'scale', 'live', 'worker',
] as const;

/**
 * Idempotently registers `<${prefix}-background>`, `<${prefix}-hero>`, and `<${prefix}-field>` Custom Elements
 * (default prefix `'ascii'`). Touches `customElements` ONLY when invoked — safe in SSR and Node.
 * Returns `true` when registered (or already defined), and `false` when Custom Elements are unavailable.
 */
export function registerAsciifyElements(prefix = 'ascii'): boolean {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return false;
  const cleanPrefix = prefix.trim().toLowerCase() || 'ascii';
  const bgTag = `${cleanPrefix}-background`;
  const heroTag = `${cleanPrefix}-hero`;
  const fieldTag = `${cleanPrefix}-field`;

  const upgradeOwnProperties = (el: Record<string, unknown>, keys: readonly string[]) => {
    for (const key of [...keys, 'options']) {
      if (Object.prototype.hasOwnProperty.call(el, key)) {
        const value = el[key];
        delete el[key];
        el[key] = value;
      }
    }
  };

  if (!customElements.get(bgTag)) {
    class AsciiBackgroundCustomElement extends HTMLElement {
      static observedAttributes = [...BG_OBSERVED_ATTRIBUTES];
      #attrs: OptionsRecord = {};
      #props: OptionsRecord = {};
      #extra: Partial<AsciiBackgroundControllerOptions> | null = null;
      #ctrl: AsciifyController<AsciiBackgroundControllerOptions, BackgroundHandle> | null = null;
      #prevDisplay = '';

      get handle(): BackgroundHandle | null {
        return this.#ctrl?.handle ?? null;
      }
      get options(): Partial<AsciiBackgroundControllerOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiBackgroundControllerOptions> | null) {
        this.#extra = val ? { ...val } : null;
        this.#sync();
      }

      _readProp(key: string): unknown {
        if (key in this.#props) return this.#props[key];
        if (this.#extra && key in this.#extra) return (this.#extra as OptionsRecord)[key];
        return this.#attrs[key];
      }

      _writeProp(key: string, val: unknown): void {
        if (val === undefined) delete this.#props[key];
        else this.#props[key] = val;
        this.#sync(val === undefined ? [key] : undefined);
      }

      connectedCallback() {
        upgradeOwnProperties(this as unknown as Record<string, unknown>, BG_LIVE_PROPS);
        this.#prevDisplay = readInlineStyle(this.style, 'display');
        if (!this.#prevDisplay) writeInlineStyle(this.style, 'display', 'block');
        for (const attr of BG_OBSERVED_ATTRIBUTES) {
          if (this.hasAttribute(attr)) {
            const { key, value } = parseElementAttribute(attr, this.getAttribute(attr));
            if (value !== undefined) this.#attrs[key] = value;
          }
        }
        this.#mount();
      }

      attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
        if (oldValue === newValue) return;
        const { key, value } = parseElementAttribute(name, newValue);
        if (value === undefined) delete this.#attrs[key];
        else this.#attrs[key] = value;
        delete this.#props[key];
        this.#sync(value === undefined ? [key] : undefined);
      }

      disconnectedCallback() {
        this.#ctrl?.destroy();
        this.#ctrl = null;
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiBackgroundControllerOptions {
        const merged: OptionsRecord = {
          preset: 'halo',
          ...this.#attrs,
          ...(this.#extra ?? {}),
          ...this.#props,
        };
        if (clearedKeys) {
          for (const key of clearedKeys) {
            if (!(key in merged)) merged[key] = undefined;
          }
        }
        if (merged.preset === undefined) merged.preset = 'halo';
        return merged as unknown as AsciiBackgroundControllerOptions;
      }

      #mount() {
        if (this.#ctrl) return;
        this.#ctrl = createAsciiBackgroundController(this, this.#merged());
      }

      #sync(clearedKeys?: readonly string[]) {
        if (!this.#ctrl) return;
        this.#ctrl.update(this.#merged(clearedKeys));
      }
    }

    installLiveProps(
      AsciiBackgroundCustomElement.prototype,
      BG_LIVE_PROPS,
      (el, k) => (el as AsciiBackgroundCustomElement)._readProp(k),
      (el, k, v) => (el as AsciiBackgroundCustomElement)._writeProp(k, v),
    );
    customElements.define(bgTag, AsciiBackgroundCustomElement);
  }

  if (!customElements.get(heroTag)) {
    class AsciiHeroCustomElement extends HTMLElement {
      static observedAttributes = [...HERO_OBSERVED_ATTRIBUTES];
      #attrs: OptionsRecord = {};
      #props: OptionsRecord = {};
      #extra: Partial<AsciiHeroControllerOptions> | null = null;
      #ctrl: AsciifyController<AsciiHeroControllerOptions, BackgroundHandle | GlyphField> | null = null;
      #prevDisplay = '';

      get handle(): BackgroundHandle | GlyphField | null {
        return this.#ctrl?.handle ?? null;
      }
      get options(): Partial<AsciiHeroControllerOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiHeroControllerOptions> | null) {
        this.#extra = val ? { ...val } : null;
        this.#sync();
      }

      _readProp(key: string): unknown {
        if (key in this.#props) return this.#props[key];
        if (this.#extra && key in this.#extra) return (this.#extra as OptionsRecord)[key];
        return this.#attrs[key];
      }

      _writeProp(key: string, val: unknown): void {
        if (val === undefined) delete this.#props[key];
        else this.#props[key] = val;
        this.#sync(val === undefined ? [key] : undefined);
      }

      connectedCallback() {
        upgradeOwnProperties(this as unknown as Record<string, unknown>, HERO_LIVE_PROPS);
        this.#prevDisplay = readInlineStyle(this.style, 'display');
        if (!this.#prevDisplay) writeInlineStyle(this.style, 'display', 'block');
        for (const attr of HERO_OBSERVED_ATTRIBUTES) {
          if (this.hasAttribute(attr)) {
            const { key, value } = parseElementAttribute(attr, this.getAttribute(attr));
            if (value !== undefined) this.#attrs[key] = value;
          }
        }
        this.#mount();
      }

      attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
        if (oldValue === newValue) return;
        const { key, value } = parseElementAttribute(name, newValue);
        if (value === undefined) delete this.#attrs[key];
        else this.#attrs[key] = value;
        delete this.#props[key];
        this.#sync(value === undefined ? [key] : undefined);
      }

      disconnectedCallback() {
        this.#ctrl?.destroy();
        this.#ctrl = null;
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiHeroControllerOptions {
        const merged: OptionsRecord = {
          ...this.#attrs,
          ...(this.#extra ?? {}),
          ...this.#props,
        };
        if (clearedKeys) {
          for (const key of clearedKeys) {
            if (!(key in merged)) merged[key] = undefined;
          }
        }
        return merged as unknown as AsciiHeroControllerOptions;
      }

      #mount() {
        if (this.#ctrl) return;
        this.#ctrl = createAsciiHeroController(this, this.#merged());
      }

      #sync(clearedKeys?: readonly string[]) {
        if (!this.#ctrl) return;
        this.#ctrl.update(this.#merged(clearedKeys));
      }
    }

    installLiveProps(
      AsciiHeroCustomElement.prototype,
      HERO_LIVE_PROPS,
      (el, k) => (el as AsciiHeroCustomElement)._readProp(k),
      (el, k, v) => (el as AsciiHeroCustomElement)._writeProp(k, v),
    );
    customElements.define(heroTag, AsciiHeroCustomElement);
  }

  if (!customElements.get(fieldTag)) {
    class AsciiFieldCustomElement extends HTMLElement {
      static observedAttributes = [...FIELD_OBSERVED_ATTRIBUTES];
      #attrs: OptionsRecord = {};
      #props: OptionsRecord = {};
      #extra: Partial<AsciiFieldControllerOptions> | null = null;
      #ctrl: AsciifyController<AsciiFieldControllerOptions, GlyphField> | null = null;
      #canvas: HTMLCanvasElement | null = null;
      #prevDisplay = '';
      #prevPosition = '';

      get handle(): GlyphField | null {
        return this.#ctrl?.handle ?? null;
      }
      get canvas(): HTMLCanvasElement | null {
        return this.#canvas;
      }
      get options(): Partial<AsciiFieldControllerOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiFieldControllerOptions> | null) {
        this.#extra = val ? { ...val } : null;
        this.#sync();
      }

      _readProp(key: string): unknown {
        if (key in this.#props) return this.#props[key];
        if (this.#extra && key in this.#extra) return (this.#extra as OptionsRecord)[key];
        return this.#attrs[key];
      }

      _writeProp(key: string, val: unknown): void {
        if (val === undefined) delete this.#props[key];
        else this.#props[key] = val;
        this.#sync(val === undefined ? [key] : undefined);
      }

      connectedCallback() {
        upgradeOwnProperties(this as unknown as Record<string, unknown>, FIELD_LIVE_PROPS);
        this.#prevDisplay = readInlineStyle(this.style, 'display');
        this.#prevPosition = readInlineStyle(this.style, 'position');
        if (!this.#prevDisplay) writeInlineStyle(this.style, 'display', 'block');
        if (!this.#prevPosition || this.#prevPosition === 'static') writeInlineStyle(this.style, 'position', 'relative');
        for (const attr of FIELD_OBSERVED_ATTRIBUTES) {
          if (this.hasAttribute(attr)) {
            const { key, value } = parseElementAttribute(attr, this.getAttribute(attr));
            if (value !== undefined) this.#attrs[key] = value;
          }
        }
        this.#mount();
      }

      attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
        if (oldValue === newValue) return;
        const { key, value } = parseElementAttribute(name, newValue);
        if (value === undefined) delete this.#attrs[key];
        else this.#attrs[key] = value;
        delete this.#props[key];
        this.#sync(value === undefined ? [key] : undefined);
      }

      disconnectedCallback() {
        this.#ctrl?.destroy();
        this.#ctrl = null;
        if (this.#canvas) {
          this.#canvas.remove?.();
          this.#canvas = null;
        }
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
        writeInlineStyle(this.style, 'position', this.#prevPosition);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiFieldControllerOptions {
        const merged: OptionsRecord = {
          ...this.#attrs,
          ...(this.#extra ?? {}),
          ...this.#props,
        };
        if (clearedKeys) {
          for (const key of clearedKeys) {
            if (!(key in merged)) merged[key] = undefined;
          }
        }
        return merged as unknown as AsciiFieldControllerOptions;
      }

      #mount() {
        if (this.#ctrl || typeof document === 'undefined') return;
        const canvas = document.createElement('canvas');
        if (canvas.style) {
          canvas.style.position = 'absolute';
          canvas.style.inset = '0';
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.display = 'block';
        }
        this.appendChild(canvas);
        this.#canvas = canvas;
        this.#ctrl = createAsciiFieldController(canvas, this.#merged());
      }

      #sync(clearedKeys?: readonly string[]) {
        if (!this.#ctrl) return;
        this.#ctrl.update(this.#merged(clearedKeys));
      }
    }

    installLiveProps(
      AsciiFieldCustomElement.prototype,
      FIELD_LIVE_PROPS,
      (el, k) => (el as AsciiFieldCustomElement)._readProp(k),
      (el, k, v) => (el as AsciiFieldCustomElement)._writeProp(k, v),
    );
    customElements.define(fieldTag, AsciiFieldCustomElement);
  }

  return true;
}
