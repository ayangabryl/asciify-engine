/**
 * asciify-engine/solid: first-class SolidJS & SolidStart reactive primitives, directives, and drop-in
 * components for every background, glyph field, hero, and kit primitive.
 *
 * - Reactive primitives: `createAsciify`, `createAsciiBackground`, `createAsciiField`
 * - Solid directives: `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`
 *   (with full `JSX.Directives` module augmentation)
 * - Drop-in components: `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`
 * - Deterministic video / frame syncing: `frame`, `fps`, `time`, `seed`, `allowSoftware`, `preserveDrawingBuffer`
 * - Zero Frame-0 blank flash with `preloadBackground(name)` + shared module-level preset cache
 *
 * 100% SSR / SolidStart safe with zero work at import time. `solid-js` (>=1.7) is an optional peer dependency
 * of this entry only.
 */
import {
  createEffect,
  createMemo,
  createSignal,
  mergeProps,
  onCleanup,
  onMount,
  splitProps,
  untrack,
  type Accessor,
  type JSX,
  type ParentProps,
} from 'solid-js';
import { createDynamic, isServer } from 'solid-js/web';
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

/**
 * Synchronously renders a deterministic frame on any `BackgroundHandle` or `GlyphField`
 * (optionally seeking to `seconds` first). Returns `true` if a frame render/seek was invoked.
 */
export function invokeRenderFrame(handle: unknown, seconds?: number): boolean {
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

const isBrowser = () => !isServer && typeof document !== 'undefined';

/**
 * Low-level binding driven by Solid primitives, components, and directives: attaches a DOM node,
 * wraps callback options stably, diffs changed values, and syncs deterministic `time` / `frame` / `fps` via `seek()`.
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

// ─── Option Key Sets (parity with react / vue / svelte) ──────────────────────

const BG_OPTION_LIST = [
  'preset', 'palette', 'color', 'accent', 'speed', 'cellSize', 'charset', 'hover', 'cursor', 'hoverOptions',
  'click', 'tap', 'clickOptions', 'effects', 'post', 'mark', 'texture', 'clear', 'clearPadding', 'clearSoftness',
  'clearStrength', 'opacity', 'dither', 'text', 'cpuFallback', 'finish', 'surface', 'audio', 'depth', 'scope',
  'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'onClick',
  'onHover', 'onError', 'ink', 'look', 'reducedMotion', 'lazy', 'poster', 'globalLook', 'timing', 'draw',
  'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
] as const;

const FIELD_OPTION_LIST = [
  'source', 'scene', 'charset', 'cellSize', 'cellAspect', 'cellFit', 'font', 'fontWeight', 'glyphScale',
  'mark', 'surface', 'finish', 'dotScale', 'markAngle', 'accents', 'shuffle', 'sample', 'linePitch',
  'lineWeight', 'sparkle', 'textRepeat', 'glyphOrder', 'color', 'ink', 'highlight', 'ramp', 'background',
  'brightness', 'contrast', 'gamma', 'invert', 'levels', 'blend', 'saturation', 'shade', 'backdrop',
  'fit', 'focus', 'vignette', 'drift', 'scale', 'clear', 'speed', 'hover', 'click', 'tap', 'hoverOptions',
  'clickOptions', 'fluid', 'lantern', 'trail', 'post', 'scope', 'depth', 'maxPixelRatio',
  'respectReducedMotion', 'interactionTarget', 'label', 'onError', 'onClick', 'onHover', 'effects',
  'live', 'context', 'worker', 'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
  'calibrateCharset',
] as const;

export const BG_OPTION_KEYS = new Set<string>(BG_OPTION_LIST);
export const FIELD_OPTION_KEYS = new Set<string>(FIELD_OPTION_LIST);

// ─── Option Types ────────────────────────────────────────────────────────────

export type AsciiBackgroundPresetInput = BackgroundPreset | BackgroundPresetName;

export type MaybeAccessor<T> = T | Accessor<T>;

export interface SolidAsciiBackgroundOptions extends Omit<BackgroundOptions, 'preset'> {
  /** A `BackgroundPreset` object (`halo`, `shaderArcs`, custom `defineBackground(...)`) OR any built-in preset name (`'halo'`, `'shaderArcs'`, ...). */
  preset: AsciiBackgroundPresetInput;
  /** Called if loading a string preset name fails (e.g. an unknown preset id). */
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

export interface CreateAsciifyReturn<H extends AsciifyHandle, E extends HTMLElement = HTMLElement> {
  /** Ref callback to attach to the target element: `<div ref={ref} />`. */
  ref: (el: E | null) => void;
  /** Reactive accessor for the attached DOM element. */
  target: Accessor<E | null>;
  /** Reactive accessor for the mounted Asciify handle (`null` on SSR and before mount). */
  handle: Accessor<H | null>;
  /** Synchronously seeks a deterministic handle to `seconds`. */
  seek(seconds: number): void;
  /** Synchronously renders a deterministic frame (optionally seeking to `seconds` first). */
  renderFrame(seconds?: number): void;
}

function readSnapshot<O>(source: MaybeAccessor<O | undefined> | undefined): O | undefined {
  if (source === undefined) return undefined;
  const raw = typeof source === 'function' ? (source as Accessor<O | undefined>)() : source;
  if (raw && typeof raw === 'object') {
    const out: OptionsRecord = {};
    for (const [k, v] of Object.entries(raw as OptionsRecord)) {
      if (v !== undefined) out[k] = v;
    }
    return out as O;
  }
  return raw;
}

function buildBackgroundOptions(
  raw: SolidAsciiBackgroundOptions | undefined,
  preset: BackgroundPreset,
): BackgroundOptions {
  if (!raw) return { preset };
  const { preset: _ignored, onError: _onError, ...rest } = raw;
  return { ...(rest as Omit<BackgroundOptions, 'preset'>), preset };
}

// ─── Reactive Primitives ─────────────────────────────────────────────────────

/**
 * SolidJS reactive primitive for mounting any Asciify kit function (`background`, `mountGlyphField`, `odometer`, …).
 * Accepts a plain object, reactive `props`, or accessor `() => options`. Syncs deterministic `time` / `frame` / `fps`
 * via `seek()`, and destroys cleanly in `onCleanup()`. 100% SSR safe.
 */
export function createAsciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  mount: AsciifyMount<O, H, E>,
  options?: MaybeAccessor<O | undefined>,
  onHandle?: (handle: H | null) => void,
): CreateAsciifyReturn<H, E> {
  const [target, setTarget] = createSignal<E | null>(null);
  const [handle, setHandle] = createSignal<H | null>(null);

  if (isBrowser()) {
    const binding = createAsciifyBinding<O, H, E>(mount, next => {
      setHandle(() => next);
      onHandle?.(next);
    });

    onMount(() => {
      const el = target();
      if (el) {
        binding.set(readSnapshot(options));
        binding.attach(el);
      }
    });

    createEffect(() => {
      const el = target();
      const next = readSnapshot(options);
      if (!el) {
        binding.detach();
        return;
      }
      binding.set(next);
      binding.attach(el);
    });

    onCleanup(() => {
      binding.detach();
    });
  }

  return {
    ref(el: E | null) {
      setTarget(() => el);
    },
    target,
    handle,
    seek(seconds: number) {
      syncSeekable(untrack(handle), seconds);
    },
    renderFrame(seconds?: number) {
      invokeRenderFrame(untrack(handle), seconds);
    },
  };
}

/**
 * SolidJS reactive primitive for mounting any Asciify background (preset object or built-in string name).
 * Uses the shared `preloadBackground()` cache for zero Frame-0 blank flash, handles async preset loading with
 * race-condition cancellation, syncs deterministic `frame` / `fps` / `time` / `seed`, and exposes `seek()` / `renderFrame()`.
 */
export function createAsciiBackground<E extends HTMLElement = HTMLDivElement>(
  options: MaybeAccessor<SolidAsciiBackgroundOptions | undefined>,
  onHandle?: (handle: BackgroundHandle | null) => void,
): CreateAsciifyReturn<BackgroundHandle, E> {
  const [target, setTarget] = createSignal<E | null>(null);
  const [handle, setHandle] = createSignal<BackgroundHandle | null>(null);

  if (isBrowser()) {
    const initialRaw = untrack(() => readSnapshot(options));
    const initialPreset = initialRaw?.preset !== undefined
      ? (typeof initialRaw.preset === 'string' ? (getCachedBackground(initialRaw.preset) ?? null) : initialRaw.preset)
      : null;
    const [resolvedPreset, setResolvedPreset] = createSignal<BackgroundPreset | null>(initialPreset);

    const binding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>(
      (el, opts) => background(el, opts),
      next => {
        setHandle(() => next);
        onHandle?.(next);
      },
    );

    let loadSeq = 0;
    let lastPresetInput: AsciiBackgroundPresetInput | undefined = initialRaw?.preset;
    let disposed = false;

    const resolvePresetInput = (raw: SolidAsciiBackgroundOptions | undefined, allowAsync: boolean) => {
      if (!raw || raw.preset === undefined || raw.preset === null) {
        loadSeq++;
        lastPresetInput = undefined;
        setResolvedPreset(null);
        return;
      }
      const presetInput = raw.preset;
      if (typeof presetInput !== 'string') {
        loadSeq++;
        lastPresetInput = presetInput;
        setResolvedPreset(() => presetInput);
        return;
      }
      const cached = getCachedBackground(presetInput);
      if (cached) {
        loadSeq++;
        lastPresetInput = presetInput;
        setResolvedPreset(() => cached);
        return;
      }
      if (!allowAsync) return;
      if (lastPresetInput === presetInput && untrack(resolvedPreset)?.id === presetInput) return;
      lastPresetInput = presetInput;
      const seq = ++loadSeq;
      void preloadBackground(presetInput).then(
        loaded => {
          if (disposed || seq !== loadSeq) return;
          setResolvedPreset(() => loaded);
        },
        err => {
          if (disposed || seq !== loadSeq) return;
          const error = err instanceof Error ? err : new Error(String(err));
          untrack(() => readSnapshot(options))?.onError?.(error);
          if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn(`[asciify-engine/solid] Failed to load background preset "${presetInput}": ${error.message}`);
          }
        },
      );
    };

    onMount(() => {
      const el = target();
      const raw = readSnapshot(options);
      if (el) resolvePresetInput(raw, true);
    });

    createEffect(() => {
      const el = target();
      const raw = readSnapshot(options);
      if (!el) {
        binding.detach();
        return;
      }
      resolvePresetInput(raw, true);
      const preset = resolvedPreset();
      if (!preset) return;
      binding.set(buildBackgroundOptions(raw, preset));
      binding.attach(el);
    });

    onCleanup(() => {
      disposed = true;
      loadSeq++;
      binding.detach();
    });
  }

  return {
    ref(el: E | null) {
      setTarget(() => el);
    },
    target,
    handle,
    seek(seconds: number) {
      syncSeekable(untrack(handle), seconds);
    },
    renderFrame(seconds?: number) {
      invokeRenderFrame(untrack(handle), seconds);
    },
  };
}

/**
 * SolidJS reactive primitive for mounting a GPU `GlyphField` on a `<canvas>`.
 * Syncs deterministic `frame` / `fps` / `time` / `seed` and exposes `seek()` and `renderFrame()`.
 */
export function createAsciiField(
  options?: MaybeAccessor<GlyphFieldOptions | undefined>,
  onHandle?: (handle: GlyphField | null) => void,
): CreateAsciifyReturn<GlyphField, HTMLCanvasElement> {
  return createAsciify<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(mountGlyphField, options, onHandle);
}

// ─── Shared Hero Helpers ─────────────────────────────────────────────────────

function readInlineStyle(style: CSSStyleDeclaration | undefined, prop: 'position' | 'isolation' | 'overflow'): string {
  if (!style) return '';
  const direct = style[prop];
  if (typeof direct === 'string' && direct.length > 0) return direct;
  if (typeof style.getPropertyValue === 'function') return style.getPropertyValue(prop) ?? '';
  return '';
}

function writeInlineStyle(style: CSSStyleDeclaration | undefined, prop: 'position' | 'isolation' | 'overflow', value: string): void {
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

export interface SolidAsciiHeroOptions extends Omit<SolidAsciiBackgroundOptions, 'preset'> {
  /** Background preset name or object (`'halo'`, `'shaderArcs'`, custom `defineBackground(...)`). Default `'halo'`. */
  preset?: AsciiBackgroundPresetInput;
  /** Optional media / video / canvas source instead of a generated background preset. */
  source?: GlyphFieldOptions['source'];
  /** Automatically protect foreground child content with a clear zone. Default `true`. */
  autoClear?: boolean;
  /** Optional CSS selector inside the hero node identifying the foreground content to keep clear. */
  clearSelector?: string;
  /** Called with the mounted `BackgroundHandle` (preset mode) or `GlyphField` (`source` mode), and with `null` on cleanup. */
  onHandle?: (handle: BackgroundHandle | GlyphField | null) => void;
}

function translateHeroToFieldOptions(
  params: SolidAsciiHeroOptions,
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
    if (clearTarget && typeof clearTarget === 'object') {
      const el = clearTarget as HTMLElement;
      if ((params.clearSoftness !== undefined || params.clearStrength !== undefined) && typeof el.getBoundingClientRect === 'function') {
        return {
          rects: () => {
            const r = el.getBoundingClientRect();
            return [{ left: r.left, top: r.top, width: r.width, height: r.height }];
          },
          ...(params.clearPadding !== undefined ? { padding: params.clearPadding } : {}),
          ...(params.clearSoftness !== undefined ? { softness: params.clearSoftness } : {}),
          ...(params.clearStrength !== undefined ? { strength: params.clearStrength } : {}),
        };
      }
      if (params.clearPadding !== undefined) {
        return { element: el, padding: params.clearPadding };
      }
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

// ─── Solid Directives (`use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`) ──

export type SolidAsciiBackgroundDirectiveValue =
  | AsciiBackgroundPresetInput
  | (SolidAsciiBackgroundOptions & { onHandle?: (handle: BackgroundHandle | null) => void });

export type SolidAsciiHeroDirectiveValue = SolidAsciiHeroOptions;

export type SolidAsciiFieldDirectiveValue = GlyphFieldOptions & {
  onHandle?: (handle: GlyphField | null) => void;
};

export type SolidAsciifyDirectiveValue<O = Record<string, unknown>, H extends AsciifyHandle = AsciifyHandle, E extends HTMLElement = HTMLElement> =
  | readonly [AsciifyMount<O, H, E>, O?]
  | readonly [AsciifyMount<O, H, E>, O | undefined, ((handle: H | null) => void)?]
  | {
      mount: AsciifyMount<O, H, E>;
      options?: O;
      onHandle?: (handle: H | null) => void;
    };

function normalizeBgDirectiveValue(
  value: SolidAsciiBackgroundDirectiveValue | undefined,
): { options: SolidAsciiBackgroundOptions; onHandle?: (handle: BackgroundHandle | null) => void } | null {
  if (!value) return null;
  if (typeof value === 'string') return { options: { preset: value } };
  if (typeof (value as BackgroundPreset).mount === 'function') {
    return { options: { preset: value as BackgroundPreset } };
  }
  const { onHandle, ...rest } = value as SolidAsciiBackgroundOptions & { onHandle?: (handle: BackgroundHandle | null) => void };
  return { options: rest, onHandle };
}

/**
 * SolidJS directive for mounting any Asciify background directly on an element:
 * ```tsx
 * <section use:asciiBackground={{ preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass' }}>
 *   <h1>Ship faster</h1>
 * </section>
 * ```
 */
export function asciiBackground(
  el: HTMLElement,
  accessor: Accessor<SolidAsciiBackgroundDirectiveValue | undefined>,
): void {
  if (!isBrowser()) return;
  let onHandle: ((handle: BackgroundHandle | null) => void) | undefined;
  let latestOpts: SolidAsciiBackgroundOptions | undefined;
  let resolvedPreset: BackgroundPreset | null = null;
  let lastPresetInput: AsciiBackgroundPresetInput | undefined;
  let loadSeq = 0;
  let destroyed = false;

  const binding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
    (node, opts) => background(node, opts),
    next => onHandle?.(next),
  );

  const commit = (preset: BackgroundPreset) => {
    if (destroyed) return;
    resolvedPreset = preset;
    binding.set(buildBackgroundOptions(latestOpts, preset));
    binding.attach(el);
  };

  createEffect(() => {
    const val = accessor?.();
    const normalized = normalizeBgDirectiveValue(val);
    if (!normalized) {
      loadSeq++;
      resolvedPreset = null;
      lastPresetInput = undefined;
      latestOpts = undefined;
      binding.detach();
      return;
    }
    onHandle = normalized.onHandle;
    latestOpts = { ...normalized.options };
    const presetInput = latestOpts.preset;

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
    void preloadBackground(presetInput).then(
      loaded => {
        if (destroyed || seq !== loadSeq) return;
        commit(loaded);
      },
      err => {
        if (destroyed || seq !== loadSeq) return;
        const error = err instanceof Error ? err : new Error(String(err));
        latestOpts?.onError?.(error);
        if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(`[asciify-engine/solid] Failed to load background preset "${presetInput}": ${error.message}`);
        }
      },
    );
  });

  onCleanup(() => {
    destroyed = true;
    loadSeq++;
    binding.detach();
  });
}

/**
 * SolidJS directive for mounting a turnkey ASCII hero section with `autoClear` foreground protection
 * and automatic `preset` <-> `source` switching:
 * ```tsx
 * <section use:asciiHero={{ preset: 'shaderArcs', finish: 'hybrid', clearSelector: '.copy' }}>
 *   <div class="copy"><h1>Built for speed.</h1></div>
 * </section>
 * ```
 */
export function asciiHero(
  el: HTMLElement,
  accessor: Accessor<SolidAsciiHeroDirectiveValue | undefined>,
): void {
  if (!isBrowser()) return;

  const prevStyle = {
    position: readInlineStyle(el.style, 'position'),
    isolation: readInlineStyle(el.style, 'isolation'),
    overflow: readInlineStyle(el.style, 'overflow'),
  };
  if (el.style) {
    if (!prevStyle.position || prevStyle.position === 'static') writeInlineStyle(el.style, 'position', 'relative');
    if (!prevStyle.isolation) writeInlineStyle(el.style, 'isolation', 'isolate');
    if (!prevStyle.overflow) writeInlineStyle(el.style, 'overflow', 'hidden');
  }

  let onBgHandle: ((h: BackgroundHandle | null) => void) | undefined;
  let onFieldHandle: ((h: GlyphField | null) => void) | undefined;
  let latestBgOpts: SolidAsciiBackgroundOptions | undefined;
  let resolvedPreset: BackgroundPreset | null = null;
  let lastPresetInput: AsciiBackgroundPresetInput | undefined;
  let loadSeq = 0;
  let ownedCanvas: HTMLCanvasElement | null = null;
  let mode: 'preset' | 'source' | null = null;
  let destroyed = false;

  const bgBinding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
    (node, opts) => background(node, opts),
    next => onBgHandle?.(next),
  );
  const fieldBinding = createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    next => onFieldHandle?.(next),
  );

  const teardownActive = () => {
    loadSeq++;
    bgBinding.detach();
    fieldBinding.detach();
    if (ownedCanvas) {
      ownedCanvas.remove?.();
      ownedCanvas = null;
    }
    mode = null;
  };

  const commitPreset = (preset: BackgroundPreset) => {
    if (destroyed || mode !== 'preset') return;
    resolvedPreset = preset;
    bgBinding.set(buildBackgroundOptions(latestBgOpts, preset));
    bgBinding.attach(el);
  };

  createEffect(() => {
    const raw = accessor?.() ?? {};
    const p: SolidAsciiHeroOptions = { ...raw };
    const clearTarget = p.clear !== undefined
      ? p.clear
      : p.autoClear === false
        ? false
        : (detectHeroForeground(el, p.clearSelector) ?? false);
    const nextMode: 'preset' | 'source' = p.source ? 'source' : 'preset';

    if (mode !== null && mode !== nextMode) {
      teardownActive();
    }
    mode = nextMode;

    if (nextMode === 'source') {
      onFieldHandle = p.onHandle as ((h: GlyphField | null) => void) | undefined;
      const fieldOpts = translateHeroToFieldOptions(p, clearTarget);
      if (!ownedCanvas && typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        if (canvas.dataset) canvas.dataset.asciiHeroCanvas = 'true';
        if (canvas.style) {
          canvas.style.position = 'absolute';
          canvas.style.inset = '0';
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.zIndex = '-1';
          if (p.opacity !== undefined) canvas.style.opacity = String(p.opacity);
        }
        if (typeof el.prepend === 'function') el.prepend(canvas);
        else if (typeof el.insertBefore === 'function') el.insertBefore(canvas, el.firstChild ?? null);
        else el.appendChild(canvas);
        ownedCanvas = canvas;
      } else if (ownedCanvas?.style && p.opacity !== undefined) {
        ownedCanvas.style.opacity = String(p.opacity);
      }
      if (ownedCanvas) {
        fieldBinding.set(fieldOpts);
        fieldBinding.attach(ownedCanvas);
      }
      return;
    }

    onBgHandle = p.onHandle as ((h: BackgroundHandle | null) => void) | undefined;
    const { source: _s, autoClear: _a, clearSelector: _cs, onHandle: _oh, ...bgRest } = p;
    latestBgOpts = {
      ...bgRest,
      preset: p.preset ?? 'halo',
      clear: clearTarget as BackgroundOptions['clear'],
    };
    const presetInput = latestBgOpts.preset;
    if (typeof presetInput !== 'string') {
      loadSeq++;
      lastPresetInput = presetInput;
      commitPreset(presetInput);
      return;
    }
    const cached = getCachedBackground(presetInput);
    if (cached) {
      loadSeq++;
      lastPresetInput = presetInput;
      commitPreset(cached);
      return;
    }
    if (lastPresetInput === presetInput && resolvedPreset) {
      commitPreset(resolvedPreset);
      return;
    }
    lastPresetInput = presetInput;
    const seq = ++loadSeq;
    void preloadBackground(presetInput).then(
      loaded => {
        if (destroyed || seq !== loadSeq) return;
        commitPreset(loaded);
      },
      err => {
        if (destroyed || seq !== loadSeq) return;
        const error = err instanceof Error ? err : new Error(String(err));
        latestBgOpts?.onError?.(error);
        if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(`[asciify-engine/solid] Failed to load background preset "${presetInput}": ${error.message}`);
        }
      },
    );
  });

  onCleanup(() => {
    destroyed = true;
    teardownActive();
    if (el.style) {
      writeInlineStyle(el.style, 'position', prevStyle.position);
      writeInlineStyle(el.style, 'isolation', prevStyle.isolation);
      writeInlineStyle(el.style, 'overflow', prevStyle.overflow);
    }
  });
}

/**
 * SolidJS directive for mounting a GPU `GlyphField` on a `<canvas>`:
 * ```tsx
 * <canvas use:asciiField={{ source: '/hero.jpg', surface: 'hybrid', hover: 'lantern' }} />
 * ```
 */
export function asciiField(
  el: HTMLCanvasElement,
  accessor: Accessor<SolidAsciiFieldDirectiveValue | undefined>,
): void {
  if (!isBrowser()) return;
  let onHandle: ((handle: GlyphField | null) => void) | undefined;
  const binding = createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    next => onHandle?.(next),
  );

  createEffect(() => {
    const raw = accessor?.();
    if (!raw) {
      binding.set({});
      binding.attach(el);
      return;
    }
    const { onHandle: nextOnHandle, ...opts } = { ...raw };
    onHandle = nextOnHandle;
    binding.set(opts);
    binding.attach(el);
  });

  onCleanup(() => {
    binding.detach();
  });
}

/**
 * Generic SolidJS directive for mounting any Asciify kit function directly on an element.
 * Supports tuple syntax `use:asciify={[odometer, { value: count() }]}` or object syntax
 * `use:asciify={{ mount: odometer, options: { value: count() } }}`.
 */
export function asciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  el: E,
  accessor: Accessor<SolidAsciifyDirectiveValue<O, H, E> | undefined>,
): void {
  if (!isBrowser()) return;
  let currentMount: AsciifyMount<O, H, E> | null = null;
  let onHandle: ((handle: H | null) => void) | undefined;
  let binding: ReturnType<typeof createAsciifyBinding<O, H, E>> | null = null;

  createEffect(() => {
    const raw = accessor?.();
    if (!raw) {
      binding?.detach();
      binding = null;
      currentMount = null;
      return;
    }
    const mountFn = Array.isArray(raw)
      ? (raw[0] as AsciifyMount<O, H, E>)
      : (raw as { mount: AsciifyMount<O, H, E> }).mount;
    const opts = Array.isArray(raw)
      ? (raw[1] as O | undefined)
      : (raw as { options?: O }).options;
    const nextOnHandle = Array.isArray(raw)
      ? (raw[2] as ((handle: H | null) => void) | undefined)
      : (raw as { onHandle?: (handle: H | null) => void }).onHandle;

    if (typeof mountFn !== 'function') {
      binding?.detach();
      binding = null;
      currentMount = null;
      return;
    }

    onHandle = nextOnHandle;
    const snapshot = opts && typeof opts === 'object' ? ({ ...(opts as OptionsRecord) } as O) : opts;

    if (!binding || mountFn !== currentMount) {
      binding?.detach();
      currentMount = mountFn;
      binding = createAsciifyBinding<O, H, E>(mountFn, next => onHandle?.(next));
      binding.set(snapshot);
      binding.attach(el);
      return;
    }
    binding.set(snapshot);
  });

  onCleanup(() => {
    binding?.detach();
    binding = null;
    currentMount = null;
  });
}

// SolidJS JSX Directive type augmentation for `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`.
declare module 'solid-js' {
  namespace JSX {
    interface Directives {
      asciiBackground: SolidAsciiBackgroundDirectiveValue | undefined;
      asciiHero: SolidAsciiHeroDirectiveValue | undefined;
      asciiField: SolidAsciiFieldDirectiveValue | undefined;
      asciify: SolidAsciifyDirectiveValue<any, any, any> | undefined;
    }
  }
}

// ─── Drop-In Solid Components (zero JSX transform required, 100% SSR + hydration safe) ──

function forwardSolidRef<E>(refProp: E | ((el: E) => void) | undefined, el: E): void {
  if (typeof refProp === 'function') (refProp as (node: E) => void)(el);
}

function mergeHeroStyle(
  callerStyle: JSX.CSSProperties | string | undefined,
): JSX.CSSProperties | string {
  if (typeof callerStyle === 'string') {
    return `position:relative;isolation:isolate;overflow:hidden;${callerStyle}`;
  }
  if (callerStyle && typeof callerStyle === 'object') {
    return { position: 'relative', isolation: 'isolate', overflow: 'hidden', ...callerStyle };
  }
  return { position: 'relative', isolation: 'isolate', overflow: 'hidden' };
}

export type AsciiBackgroundProps = ParentProps<
  Omit<JSX.HTMLAttributes<HTMLElement>, 'color' | 'onClick' | 'onError'> &
    SolidAsciiBackgroundOptions & {
      /** Element tag to render. Default `'div'`. */
      as?: keyof HTMLElementTagNameMap;
      /** Called with the mounted `BackgroundHandle`, and with `null` on cleanup. */
      onHandle?: (handle: BackgroundHandle | null) => void;
      /** Standard DOM click handler (distinct from Asciify's `onClick` field callback). */
      onElementClick?: JSX.EventHandlerUnion<HTMLElement, MouseEvent>;
    }
>;

/**
 * Drop-in SolidJS animated ASCII / shader background:
 * ```tsx
 * <AsciiBackground preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom" class="hero">
 *   <h1>Ship faster</h1>
 * </AsciiBackground>
 * ```
 */
export function AsciiBackground(props: AsciiBackgroundProps): JSX.Element {
  const [local, engineOpts, domProps] = splitProps(
    props,
    ['as', 'ref', 'onHandle', 'onElementClick', 'children'],
    BG_OPTION_LIST as readonly (keyof AsciiBackgroundProps)[],
  );
  const { ref } = createAsciiBackground<HTMLElement>(
    () => engineOpts as unknown as SolidAsciiBackgroundOptions,
    next => local.onHandle?.(next),
  );
  const elementProps = mergeProps(domProps, {
    get onClick() {
      return local.onElementClick;
    },
    get children() {
      return local.children;
    },
    ref(el: HTMLElement) {
      ref(el);
      forwardSolidRef(local.ref as HTMLElement | ((node: HTMLElement) => void) | undefined, el);
    },
  });
  return createDynamic(() => local.as ?? 'div', elementProps as Record<string, unknown>);
}

export type AsciiFieldProps = Omit<JSX.CanvasHTMLAttributes<HTMLCanvasElement>, 'color' | 'onClick' | 'onError'> &
  GlyphFieldOptions & {
    /** Called with the mounted `GlyphField` handle, and with `null` on cleanup. */
    onHandle?: (handle: GlyphField | null) => void;
    /** Standard DOM click handler on the `<canvas>` element. */
    onElementClick?: JSX.EventHandlerUnion<HTMLCanvasElement, MouseEvent>;
  };

/**
 * Drop-in SolidJS GPU `GlyphField` `<canvas>`:
 * ```tsx
 * <AsciiField source="/hero.jpg" hover="liquid-glass" click="gold-bloom" cellSize={10} class="w-full h-96" />
 * ```
 */
export function AsciiField(props: AsciiFieldProps): JSX.Element {
  const [local, fieldOpts, canvasProps] = splitProps(
    props,
    ['ref', 'onHandle', 'onElementClick'],
    FIELD_OPTION_LIST as readonly (keyof AsciiFieldProps)[],
  );
  const { ref } = createAsciiField(
    () => fieldOpts as unknown as GlyphFieldOptions,
    next => local.onHandle?.(next),
  );
  const elementProps = mergeProps(canvasProps, {
    get onClick() {
      return local.onElementClick;
    },
    ref(el: HTMLCanvasElement) {
      ref(el);
      forwardSolidRef(local.ref as HTMLCanvasElement | ((node: HTMLCanvasElement) => void) | undefined, el);
    },
  });
  return createDynamic(() => 'canvas', elementProps as Record<string, unknown>);
}

export type AsciiHeroProps = ParentProps<
  Omit<JSX.HTMLAttributes<HTMLElement>, 'color' | 'onClick' | 'onError'> &
    SolidAsciiHeroOptions & {
      /** Element tag to render. Default `'section'`. */
      as?: keyof HTMLElementTagNameMap;
      /** Standard DOM click handler (distinct from Asciify's `onClick` field callback). */
      onElementClick?: JSX.EventHandlerUnion<HTMLElement, MouseEvent>;
    }
>;

/**
 * Turnkey SolidJS hero section with GPU ASCII / shader backdrop (or media `source`) and automatic
 * `autoClear` / `clearSelector` headline protection:
 * ```tsx
 * <AsciiHero preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom">
 *   <h1>Built for speed.</h1>
 * </AsciiHero>
 * ```
 */
export function AsciiHero(props: AsciiHeroProps): JSX.Element {
  const [local, engineOpts, domProps] = splitProps(
    props,
    ['as', 'ref', 'source', 'autoClear', 'clearSelector', 'onHandle', 'onElementClick', 'style', 'children'],
    BG_OPTION_LIST as readonly (keyof AsciiHeroProps)[],
  );

  const [hostEl, setHostEl] = createSignal<HTMLElement | null>(null);
  const [contentEl, setContentEl] = createSignal<HTMLDivElement | null>(null);

  const resolveHeroClear = (): unknown => {
    if (engineOpts.clear !== undefined) return engineOpts.clear;
    if (local.autoClear === false) return false;
    const host = hostEl();
    if (local.clearSelector && host && typeof host.querySelector === 'function') {
      const matched = host.querySelector(local.clearSelector);
      if (matched) return matched as HTMLElement;
    }
    return contentEl() ?? false;
  };

  const bgOpts = createMemo<SolidAsciiBackgroundOptions | undefined>(() => {
    if (local.source) return undefined;
    const snap = readSnapshot(() => engineOpts as unknown as OptionsRecord) ?? {};
    return {
      ...snap,
      preset: (snap.preset as AsciiBackgroundPresetInput | undefined) ?? 'halo',
      clear: resolveHeroClear() as BackgroundOptions['clear'],
    } as SolidAsciiBackgroundOptions;
  });

  const fieldOpts = createMemo<GlyphFieldOptions | undefined>(() => {
    if (!local.source) return undefined;
    const snap = readSnapshot(() => engineOpts as unknown as OptionsRecord) ?? {};
    const combined: SolidAsciiHeroOptions = {
      ...(snap as SolidAsciiHeroOptions),
      source: local.source,
      autoClear: local.autoClear,
      clearSelector: local.clearSelector,
    };
    return translateHeroToFieldOptions(combined, resolveHeroClear());
  });

  const bg = createAsciiBackground<HTMLElement>(
    () => bgOpts(),
    next => {
      if (!untrack(() => local.source)) local.onHandle?.(next);
    },
  );
  const field = createAsciiField(
    () => fieldOpts(),
    next => {
      if (untrack(() => local.source)) local.onHandle?.(next);
    },
  );

  const contentNode = () =>
    createDynamic(() => 'div', {
      ref(el: HTMLDivElement) {
        setContentEl(() => el);
      },
      style: { position: 'relative', 'z-index': 1 },
      get children() {
        return local.children;
      },
    });

  const sourceChildren = () => {
    const out: JSX.Element[] = [];
    if (typeof engineOpts.poster === 'string' && engineOpts.poster.length > 0) {
      out.push(
        createDynamic(() => 'img', {
          src: engineOpts.poster,
          alt: '',
          'aria-hidden': true,
          style: {
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            'object-fit': 'cover',
            'pointer-events': 'none',
            'z-index': -2,
          },
        }),
      );
    }
    out.push(
      createDynamic(() => 'canvas', {
        ref(el: HTMLCanvasElement) {
          field.ref(el);
        },
        style: {
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          'z-index': -1,
          ...(engineOpts.opacity !== undefined ? { opacity: engineOpts.opacity } : {}),
        },
      }),
    );
    out.push(contentNode());
    return out;
  };

  const hostProps = mergeProps(domProps, {
    get style() {
      return mergeHeroStyle(local.style);
    },
    get onClick() {
      return local.onElementClick;
    },
    get children() {
      return local.source ? sourceChildren() : contentNode();
    },
    ref(el: HTMLElement) {
      setHostEl(() => el);
      if (!untrack(() => local.source)) bg.ref(el);
      forwardSolidRef(local.ref as HTMLElement | ((node: HTMLElement) => void) | undefined, el);
    },
  });

  if (isBrowser()) {
    createEffect(() => {
      const host = hostEl();
      if (local.source) {
        bg.ref(null);
      } else {
        field.ref(null);
        bg.ref(host);
      }
    });
  }

  return createDynamic(() => local.as ?? 'section', hostProps as Record<string, unknown>);
}

export type AsciifyProps<O, H extends AsciifyHandle> = ParentProps<
  JSX.HTMLAttributes<HTMLElement> & {
    /** The kit function to mount, such as `background`, `mountGlyphField`, or `odometer`. */
    mount: AsciifyMount<O, H>;
    options?: O;
    /** The element tag to render. Default `'div'`. */
    as?: keyof HTMLElementTagNameMap;
    /** Called with the handle once mounted, and with `null` on cleanup. */
    onHandle?: (handle: H | null) => void;
  }
>;

/**
 * Generic SolidJS wrapper for any Asciify kit function:
 * ```tsx
 * <Asciify mount={odometer} options={{ value: count() }} as="span" />
 * ```
 */
export function Asciify<O, H extends AsciifyHandle>(props: AsciifyProps<O, H>): JSX.Element {
  const [local, domProps] = splitProps(props, ['mount', 'options', 'as', 'ref', 'onHandle', 'children']);
  const { ref } = createAsciify<O, H, HTMLElement>(
    (el, opts) => local.mount(el, opts),
    () => local.options,
    next => local.onHandle?.(next),
  );
  const elementProps = mergeProps(domProps, {
    get children() {
      return local.children;
    },
    ref(el: HTMLElement) {
      ref(el);
      forwardSolidRef(local.ref as HTMLElement | ((node: HTMLElement) => void) | undefined, el);
    },
  });
  return createDynamic(() => local.as ?? 'div', elementProps as Record<string, unknown>);
}

/**
 * Wraps any Asciify kit function (or custom mount function) into a strongly-typed drop-in SolidJS component:
 * ```tsx
 * const AsciiOdometer = createAsciifyComponent(odometer, 'span');
 * <AsciiOdometer options={{ value: count() }} />
 * ```
 */
export function createAsciifyComponent<O, H extends AsciifyHandle>(
  mount: AsciifyMount<O, H>,
  defaultTag: keyof HTMLElementTagNameMap = 'div',
): (props: Omit<AsciifyProps<O, H>, 'mount'>) => JSX.Element {
  return function WrappedAsciify(props: Omit<AsciifyProps<O, H>, 'mount'>): JSX.Element {
    return Asciify(
      mergeProps({ as: defaultTag }, props, { mount }) as unknown as AsciifyProps<O, H>,
    );
  };
}
