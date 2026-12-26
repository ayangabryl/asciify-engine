/**
 * asciify-engine/vue: drop-in Vue 3.3+ / Nuxt 3+ composables, components, and directives for every background,
 * glyph field, hero, and kit primitive.
 *
 * - Composables: `useAsciify`, `useAsciiBackground`, `useAsciiField` (reactive `Ref` / getter / `reactive` via `toValue`)
 * - Drop-in components: `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`
 * - Directives: `vAsciify`, `vAsciiBackground`, `vAsciiField`
 * - Deterministic video / Remotion / frame sync: `frame`, `fps`, `time`, `seed`, `allowSoftware`, `preserveDrawingBuffer`
 * - Zero Frame-0 blank flash with `preloadBackground(name)` + shared module-level preset cache
 *
 * SSR-safe with zero work at import time. `vue` (>=3.3) is an optional peer dependency of this entry only.
 */
import {
  computed,
  defineComponent,
  getCurrentInstance,
  getCurrentScope,
  h,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type Component,
  type MaybeRefOrGetter,
  type ObjectDirective,
  type PropType,
  type Ref,
  type ShallowRef,
} from 'vue';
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

/**
 * Low-level binding driven by Vue composables and directives: attaches an element, diffs options,
 * wraps callback functions stably, and syncs deterministic `time` / `frame` / `fps` via `seek()`.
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

function readOptionsSnapshot<O>(source: MaybeRefOrGetter<O | undefined> | undefined): O | undefined {
  if (source === undefined) return undefined;
  const raw = toValue(source);
  if (raw && typeof raw === 'object') {
    return { ...(raw as OptionsRecord) } as O;
  }
  return raw;
}

// ─── Option Key Sets (parity with asciify-engine/react) ──────────────────────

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

// ─── Composables ─────────────────────────────────────────────────────────────

export interface UseAsciifyReturn<H extends AsciifyHandle, E extends HTMLElement = HTMLElement> {
  target: Ref<E | null>;
  handle: ShallowRef<H | null>;
}

/**
 * Vue 3.3+ composable for mounting any Asciify kit function (`background`, `mountGlyphField`, `odometer`, …).
 * Accepts a plain object, `Ref<O>`, `ComputedRef<O>`, `reactive(O)`, or getter `() => O` via `toValue()`.
 * Syncs `time` / `frame` / `fps` deterministically via `seek()`, and destroys cleanly on `onBeforeUnmount`.
 */
export function useAsciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  mount: AsciifyMount<O, H, E>,
  options?: MaybeRefOrGetter<O | undefined>,
  onHandle?: (handle: H | null) => void,
): UseAsciifyReturn<H, E> {
  const target = ref<E | null>(null) as Ref<E | null>;
  const handle = shallowRef<H | null>(null) as ShallowRef<H | null>;
  const binding = createAsciifyBinding<O, H, E>(mount, next => {
    handle.value = next;
    onHandle?.(next);
  });

  const syncElement = (el: E | null) => {
    if (!el) {
      binding.detach();
      return;
    }
    binding.set(readOptionsSnapshot(options));
    binding.attach(el);
  };

  const stopTarget = watch(target, el => syncElement(el), { flush: 'post' });
  const stopOptions = watch(
    () => readOptionsSnapshot(options),
    next => {
      binding.set(next);
    },
    { flush: 'post' },
  );

  const cleanup = () => {
    stopTarget();
    stopOptions();
    binding.detach();
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      if (target.value) syncElement(target.value);
    });
    onBeforeUnmount(cleanup);
  } else if (getCurrentScope()) {
    if (target.value) syncElement(target.value);
    onScopeDispose(cleanup);
  }

  return { target, handle };
}

export type AsciiBackgroundPresetInput = BackgroundPreset | BackgroundPresetName;

export interface UseAsciiBackgroundOptions extends Omit<BackgroundOptions, 'preset'> {
  /** A `BackgroundPreset` object (`halo`, `shaderArcs`, custom `defineBackground(...)`) OR any built-in preset name (`'halo'`, `'shaderArcs'`, `'topographic'`, ...). */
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

export interface UseAsciiBackgroundReturn<E extends HTMLElement = HTMLElement> {
  target: Ref<E | null>;
  handle: ShallowRef<BackgroundHandle | null>;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

function buildBackgroundOptions(
  raw: UseAsciiBackgroundOptions | undefined,
  preset: BackgroundPreset,
): BackgroundOptions {
  if (!raw) return { preset };
  const { preset: _ignored, onError: _onError, ...rest } = raw;
  return { ...(rest as Omit<BackgroundOptions, 'preset'>), preset };
}

/**
 * Vue 3.3+ composable for mounting any Asciify background (preset object or string name).
 * Uses the shared `preloadBackground()` cache for zero Frame-0 blank flash, syncs deterministic
 * `frame` / `fps` / `time` / `seed`, and exposes `seek()` and `renderFrame()`.
 */
export function useAsciiBackground<E extends HTMLElement = HTMLDivElement>(
  options: MaybeRefOrGetter<UseAsciiBackgroundOptions>,
  onHandle?: (handle: BackgroundHandle | null) => void,
): UseAsciiBackgroundReturn<E> {
  const target = ref<E | null>(null) as Ref<E | null>;
  const handle = shallowRef<BackgroundHandle | null>(null) as ShallowRef<BackgroundHandle | null>;

  const initialRaw = toValue(options);
  const initialPreset = initialRaw
    ? (typeof initialRaw.preset === 'string' ? (getCachedBackground(initialRaw.preset) ?? null) : initialRaw.preset)
    : null;
  const resolvedPreset = shallowRef<BackgroundPreset | null>(initialPreset);

  const binding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>(
    (el, opts) => background(el, opts),
    next => {
      handle.value = next;
      onHandle?.(next);
    },
  );

  let loadSeq = 0;
  let disposed = false;

  const resolvePresetInput = (raw: UseAsciiBackgroundOptions | undefined, allowAsync: boolean) => {
    const seq = ++loadSeq;
    if (!raw || raw.preset === undefined || raw.preset === null) {
      resolvedPreset.value = null;
      return;
    }
    const presetInput = raw.preset;
    if (typeof presetInput !== 'string') {
      resolvedPreset.value = presetInput;
      return;
    }
    const cached = getCachedBackground(presetInput);
    if (cached) {
      resolvedPreset.value = cached;
      return;
    }
    if (!allowAsync) return;
    void preloadBackground(presetInput).then(
      loaded => {
        if (disposed || seq !== loadSeq) return;
        resolvedPreset.value = loaded;
        syncNow();
      },
      err => {
        if (disposed || seq !== loadSeq) return;
        const error = err instanceof Error ? err : new Error(String(err));
        toValue(options)?.onError?.(error);
        if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(`[asciify-engine/vue] Failed to load background preset "${presetInput}": ${error.message}`);
        }
      },
    );
  };

  const syncNow = () => {
    if (disposed) return;
    const el = target.value;
    if (!el) {
      binding.detach();
      return;
    }
    const raw = readOptionsSnapshot(options);
    const preset = resolvedPreset.value;
    if (!preset) return;
    const full = buildBackgroundOptions(raw, preset);
    binding.set(full);
    binding.attach(el);
  };

  const stopPreset = watch(
    () => toValue(options)?.preset,
    () => {
      resolvePresetInput(toValue(options), target.value !== null);
      syncNow();
    },
    { flush: 'post' },
  );

  const stopTarget = watch(
    target,
    el => {
      if (!el) {
        binding.detach();
        return;
      }
      resolvePresetInput(toValue(options), true);
      syncNow();
    },
    { flush: 'post' },
  );

  const stopOptions = watch(
    () => readOptionsSnapshot(options),
    next => {
      if (!target.value || !resolvedPreset.value) return;
      binding.set(buildBackgroundOptions(next, resolvedPreset.value));
    },
    { flush: 'post' },
  );

  const cleanup = () => {
    disposed = true;
    loadSeq++;
    stopPreset();
    stopTarget();
    stopOptions();
    binding.detach();
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      if (target.value) {
        resolvePresetInput(toValue(options), true);
        syncNow();
      }
    });
    onBeforeUnmount(cleanup);
  } else if (getCurrentScope()) {
    if (target.value) {
      resolvePresetInput(toValue(options), true);
      syncNow();
    }
    onScopeDispose(cleanup);
  }

  return {
    target,
    handle,
    seek(seconds: number) {
      syncSeekable(handle.value, seconds);
    },
    renderFrame(seconds?: number) {
      invokeRenderFrame(handle.value, seconds);
    },
  };
}

export interface UseAsciiFieldReturn {
  target: Ref<HTMLCanvasElement | null>;
  handle: ShallowRef<GlyphField | null>;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

/**
 * Vue 3.3+ composable for mounting a GPU `GlyphField` on a `<canvas>`.
 * Syncs deterministic `frame` / `fps` / `time` / `seed` and exposes `seek()` and `renderFrame()`.
 */
export function useAsciiField(
  options?: MaybeRefOrGetter<GlyphFieldOptions | undefined>,
  onHandle?: (handle: GlyphField | null) => void,
): UseAsciiFieldReturn {
  const { target, handle } = useAsciify<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    options,
    onHandle,
  );
  return {
    target,
    handle,
    seek(seconds: number) {
      syncSeekable(handle.value, seconds);
    },
    renderFrame(seconds?: number) {
      invokeRenderFrame(handle.value, seconds);
    },
  };
}

// ─── Shared Hero Palette Translation ─────────────────────────────────────────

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

// ─── Drop-In Vue Components ──────────────────────────────────────────────────

type TypedPropOptions<T> = {
  [K in keyof T]-?: { type?: PropType<T[K]>; default: undefined };
};

const BG_BOOLEAN_PROPS = new Set<string>([
  'invert', 'depth', 'cpuFallback', 'reducedMotion', 'lazy', 'globalLook', 'allowSoftware', 'preserveDrawingBuffer',
]);

const FIELD_BOOLEAN_PROPS = new Set<string>([
  'invert', 'depth', 'respectReducedMotion', 'live', 'worker', 'allowSoftware', 'preserveDrawingBuffer', 'calibrateCharset',
]);

function makeOptionalProps<T extends object>(
  keys: readonly (keyof T & string)[],
  booleanKeys: Set<string>,
): TypedPropOptions<T> {
  const out: Record<string, { type?: unknown; default: undefined }> = {};
  for (const key of keys) {
    out[key] = booleanKeys.has(key) ? { type: Boolean, default: undefined } : { default: undefined };
  }
  return out as TypedPropOptions<T>;
}

const BG_PROP_DEFS = {
  ...makeOptionalProps<UseAsciiBackgroundOptions>(
    BG_OPTION_LIST as readonly (keyof UseAsciiBackgroundOptions & string)[],
    BG_BOOLEAN_PROPS,
  ),
  preset: {
    type: [String, Object] as PropType<AsciiBackgroundPresetInput>,
    default: 'halo' as AsciiBackgroundPresetInput,
  },
  as: {
    type: String as PropType<keyof HTMLElementTagNameMap>,
    default: 'div' as keyof HTMLElementTagNameMap,
  },
  onElementClick: {
    type: Function as PropType<(event: MouseEvent) => void>,
    default: undefined,
  },
};

const FIELD_PROP_DEFS = {
  ...makeOptionalProps<GlyphFieldOptions>(
    FIELD_OPTION_LIST as readonly (keyof GlyphFieldOptions & string)[],
    FIELD_BOOLEAN_PROPS,
  ),
  onElementClick: {
    type: Function as PropType<(event: MouseEvent) => void>,
    default: undefined,
  },
};

const HERO_PROP_DEFS = {
  ...BG_PROP_DEFS,
  as: {
    type: String as PropType<keyof HTMLElementTagNameMap>,
    default: 'section' as keyof HTMLElementTagNameMap,
  },
  source: {
    type: [String, Object] as PropType<GlyphFieldOptions['source']>,
    default: undefined,
  },
  autoClear: {
    type: Boolean,
    default: true,
  },
};

function pickDefined(source: Record<string, unknown>, keys: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Generic Vue wrapper for any Asciify kit function:
 * ```html
 * <Asciify :mount="background" :options="{ preset: halo }" class="hero">
 *   <h1>Ship faster</h1>
 * </Asciify>
 * ```
 */
export const Asciify = defineComponent({
  name: 'Asciify',
  props: {
    mount: {
      type: Function as PropType<AsciifyMount<Record<string, unknown>, AsciifyHandle, HTMLElement>>,
      required: true,
    },
    options: {
      type: Object as PropType<Record<string, unknown>>,
      default: undefined,
    },
    as: {
      type: String as PropType<keyof HTMLElementTagNameMap>,
      default: 'div' as keyof HTMLElementTagNameMap,
    },
  },
  emits: {
    handle: (_handle: AsciifyHandle | null) => true,
  },
  setup(props, { slots, emit, expose }) {
    const { target, handle } = useAsciify(
      (el, opts) => props.mount(el, opts),
      () => props.options,
      next => emit('handle', next),
    );
    expose({ target, handle });
    return () => h(props.as, { ref: target }, slots.default?.());
  },
});

/**
 * Drop-in Vue animated ASCII / shader background:
 * ```html
 * <AsciiBackground preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom" class="hero">
 *   <h1>Ship faster</h1>
 * </AsciiBackground>
 * ```
 */
export const AsciiBackground = defineComponent({
  name: 'AsciiBackground',
  props: BG_PROP_DEFS,
  emits: {
    handle: (_handle: BackgroundHandle | null) => true,
  },
  setup(props, { slots, emit, expose }) {
    const bgOptions = computed(
      () => pickDefined(props as unknown as Record<string, unknown>, BG_OPTION_KEYS) as unknown as UseAsciiBackgroundOptions,
    );
    const { target, handle, seek, renderFrame } = useAsciiBackground<HTMLElement>(
      bgOptions,
      next => emit('handle', next),
    );
    expose({ target, handle, seek, renderFrame });
    return () => h(
      props.as,
      {
        ref: target,
        ...(props.onElementClick ? { onClick: props.onElementClick } : {}),
      },
      slots.default?.(),
    );
  },
});

/**
 * Drop-in Vue GPU `GlyphField` `<canvas>`:
 * ```html
 * <AsciiField source="/hero.jpg" hover="liquid-glass" click="gold-bloom" :cell-size="10" class="w-full h-96" />
 * ```
 */
export const AsciiField = defineComponent({
  name: 'AsciiField',
  props: FIELD_PROP_DEFS,
  emits: {
    handle: (_handle: GlyphField | null) => true,
  },
  setup(props, { emit, expose }) {
    const fieldOptions = computed(
      () => pickDefined(props as unknown as Record<string, unknown>, FIELD_OPTION_KEYS) as GlyphFieldOptions,
    );
    const { target, handle, seek, renderFrame } = useAsciiField(
      fieldOptions,
      next => emit('handle', next),
    );
    expose({ target, handle, seek, renderFrame });
    return () => h('canvas', {
      ref: target,
      ...(props.onElementClick ? { onClick: props.onElementClick } : {}),
    });
  },
});

/**
 * Turnkey Vue hero section with GPU ASCII / shader backdrop (or media `source`) and automatic
 * `autoClear` headline clear-zone protection over the default slot:
 * ```html
 * <AsciiHero preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom">
 *   <h1>Built for speed.</h1>
 * </AsciiHero>
 * ```
 */
export const AsciiHero = defineComponent({
  name: 'AsciiHero',
  props: HERO_PROP_DEFS,
  emits: {
    handle: (_handle: BackgroundHandle | GlyphField | null) => true,
  },
  setup(props, { slots, emit, expose }) {
    const contentRef = ref<HTMLDivElement | null>(null);
    const heroElRef = ref<HTMLElement | null>(null);

    const resolveHeroClear = (explicit: unknown): unknown => {
      if (explicit !== undefined) return explicit;
      return props.autoClear && contentRef.value ? contentRef.value : false;
    };

    const bgOptions = computed(() => {
      const picked = pickDefined(props as unknown as Record<string, unknown>, BG_OPTION_KEYS);
      picked.clear = resolveHeroClear(picked.clear);
      return picked as unknown as UseAsciiBackgroundOptions;
    });

    const fieldOptions = computed<GlyphFieldOptions>(() => {
      const raw = props as unknown as Record<string, unknown>;
      const look = (raw.look && typeof raw.look === 'object' ? raw.look : {}) as GlyphFieldOptions;
      const { ramp: paletteRamp, ink: paletteInk } = resolveHeroPalette(raw.palette as BackgroundOptions['palette']);
      const isFieldColorMode = raw.color === 'ink' || raw.color === 'source';
      const ink = (raw.ink as string | undefined)
        ?? (!isFieldColorMode && typeof raw.color === 'string' ? raw.color : undefined)
        ?? paletteInk
        ?? look.ink;
      const ramp = look.ramp ?? paletteRamp;
      const hover = raw.hover !== undefined
        ? raw.hover
        : raw.cursor === false
          ? 'none'
          : raw.cursor === true
            ? undefined
            : raw.cursor;
      const resolvedClear = (() => {
        const target = resolveHeroClear(raw.clear);
        if (Array.isArray(target) || typeof target === 'function') {
          return {
            rects: target,
            ...(raw.clearPadding !== undefined ? { padding: raw.clearPadding } : {}),
            ...(raw.clearSoftness !== undefined ? { softness: raw.clearSoftness } : {}),
            ...(raw.clearStrength !== undefined ? { strength: raw.clearStrength } : {}),
          };
        }
        if (target && typeof target === 'object' && raw.clearPadding !== undefined) {
          return { element: target as HTMLElement, padding: raw.clearPadding as number };
        }
        return target;
      })();

      const out: Record<string, unknown> = {
        ...look,
        source: props.source,
        clear: resolvedClear,
      };
      if (ramp) out.ramp = ramp;
      if (ink !== undefined) out.ink = ink;
      if (isFieldColorMode) out.color = raw.color;
      if (raw.accent !== undefined && look.highlight === undefined) out.highlight = raw.accent;
      if (hover !== undefined) out.hover = hover;
      for (const k of [
        'finish', 'surface', 'click', 'tap', 'hoverOptions', 'clickOptions', 'mark', 'charset',
        'cellSize', 'speed', 'scope', 'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma',
        'invert', 'saturation', 'vignette', 'post', 'depth', 'effects', 'onClick', 'onHover',
        'onError', 'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
      ]) {
        if (raw[k] !== undefined) out[k] = raw[k];
      }
      if (raw.reducedMotion === true) {
        out.speed = 0;
        out.drift = 0;
        out.respectReducedMotion = true;
      } else if (raw.reducedMotion === false) {
        out.respectReducedMotion = false;
      }
      return out as GlyphFieldOptions;
    });

    const bg = useAsciiBackground<HTMLElement>(bgOptions, next => {
      if (!props.source) emit('handle', next);
    });
    const field = useAsciiField(fieldOptions, next => {
      if (props.source) emit('handle', next);
    });

    const activeHandle = computed<BackgroundHandle | GlyphField | null>(() =>
      props.source ? field.handle.value : bg.handle.value,
    );
    const activeTarget = computed<HTMLElement | null>(() =>
      props.source ? heroElRef.value : bg.target.value,
    );

    const seek = (seconds: number) => {
      if (props.source) field.seek(seconds);
      else bg.seek(seconds);
    };
    const renderFrame = (seconds?: number) => {
      if (props.source) field.renderFrame(seconds);
      else bg.renderFrame(seconds);
    };

    expose({ target: activeTarget, content: contentRef, handle: activeHandle, seek, renderFrame });

    return () => {
      const heroStyle = { position: 'relative', isolation: 'isolate', overflow: 'hidden' };
      const contentNode = h('div', { ref: contentRef, style: { position: 'relative', zIndex: 1 } }, slots.default?.());
      const clickProp = props.onElementClick ? { onClick: props.onElementClick } : {};

      if (props.source) {
        const poster = typeof props.poster === 'string' && props.poster.length > 0
          ? h('img', {
              src: props.poster,
              alt: '',
              'aria-hidden': 'true',
              style: {
                position: 'absolute',
                inset: '0',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                pointerEvents: 'none',
                zIndex: -2,
              },
            })
          : null;
        const canvasNode = h('canvas', {
          ref: field.target,
          style: {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            zIndex: -1,
            ...(props.opacity !== undefined ? { opacity: props.opacity } : {}),
          },
        });
        return h(props.as, { ref: heroElRef, style: heroStyle, ...clickProp }, [poster, canvasNode, contentNode]);
      }

      return h(props.as, { ref: bg.target, style: heroStyle, ...clickProp }, [contentNode]);
    };
  },
});

/**
 * Wraps any Asciify kit function (or custom mount function) into a strongly-typed drop-in Vue component:
 * ```ts
 * const AsciiOdometer = createAsciifyComponent(odometer, 'span');
 * ```
 */
export function createAsciifyComponent<O, H extends AsciifyHandle>(
  mount: AsciifyMount<O, H>,
  defaultTag: keyof HTMLElementTagNameMap = 'div',
): Component<{ options?: O; as?: keyof HTMLElementTagNameMap; onHandle?: (handle: H | null) => void }> {
  return defineComponent({
    name: 'WrappedAsciify',
    props: {
      options: {
        type: Object as PropType<O>,
        default: undefined,
      },
      as: {
        type: String as PropType<keyof HTMLElementTagNameMap>,
        default: defaultTag,
      },
    },
    emits: {
      handle: (_handle: H | null) => true,
    },
    setup(props, { slots, emit, expose }) {
      const { target, handle } = useAsciify<O, H, HTMLElement>(
        mount,
        () => props.options as O | undefined,
        next => emit('handle', next),
      );
      expose({ target, handle });
      return () => h(props.as ?? defaultTag, { ref: target }, slots.default?.());
    },
  });
}

// ─── Vue Directives ──────────────────────────────────────────────────────────

export interface AsciifyDirectiveValue<O = Record<string, unknown>, H extends AsciifyHandle = AsciifyHandle, E extends HTMLElement = HTMLElement> {
  mount: AsciifyMount<O, H, E>;
  options?: O;
  onHandle?: (handle: H | null) => void;
}

interface GenericDirectiveState {
  mount: AsciifyMount<unknown, AsciifyHandle, HTMLElement>;
  onHandle?: (handle: AsciifyHandle | null) => void;
  binding: ReturnType<typeof createAsciifyBinding<unknown, AsciifyHandle, HTMLElement>>;
}

const genericDirectiveState = new WeakMap<HTMLElement, GenericDirectiveState>();

/**
 * Generic Vue directive for mounting any Asciify kit function directly on an element without a wrapper component:
 * ```html
 * <div v-asciify="{ mount: background, options: { preset: halo } }">…</div>
 * ```
 */
export const vAsciify: ObjectDirective<HTMLElement, AsciifyDirectiveValue<any, any, any> | undefined> = {
  mounted(el, binding) {
    const val = binding.value;
    if (!val || typeof val.mount !== 'function') return;
    const state: GenericDirectiveState = {
      mount: val.mount,
      onHandle: val.onHandle,
      binding: createAsciifyBinding(val.mount, next => state.onHandle?.(next)),
    };
    genericDirectiveState.set(el, state);
    state.binding.set(val.options);
    state.binding.attach(el);
  },
  updated(el, binding) {
    const val = binding.value;
    const existing = genericDirectiveState.get(el);
    if (!val || typeof val.mount !== 'function') {
      if (existing) {
        existing.binding.detach();
        genericDirectiveState.delete(el);
      }
      return;
    }
    if (!existing || existing.mount !== val.mount) {
      existing?.binding.detach();
      const state: GenericDirectiveState = {
        mount: val.mount,
        onHandle: val.onHandle,
        binding: createAsciifyBinding(val.mount, next => state.onHandle?.(next)),
      };
      genericDirectiveState.set(el, state);
      state.binding.set(val.options);
      state.binding.attach(el);
      return;
    }
    existing.onHandle = val.onHandle;
    existing.binding.set(val.options);
  },
  beforeUnmount(el) {
    const state = genericDirectiveState.get(el);
    if (!state) return;
    state.binding.detach();
    genericDirectiveState.delete(el);
  },
};

export type AsciiBackgroundDirectiveValue =
  | AsciiBackgroundPresetInput
  | (UseAsciiBackgroundOptions & { onHandle?: (handle: BackgroundHandle | null) => void });

interface BgDirectiveState {
  binding: ReturnType<typeof createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>>;
  onHandle?: (handle: BackgroundHandle | null) => void;
  latestOptions?: UseAsciiBackgroundOptions;
  resolvedPreset: BackgroundPreset | null;
  lastPresetInput: AsciiBackgroundPresetInput | undefined;
  loadSeq: number;
  destroyed: boolean;
}

const bgDirectiveState = new WeakMap<HTMLElement, BgDirectiveState>();

function normalizeBgDirectiveValue(
  value: AsciiBackgroundDirectiveValue | undefined,
): { options: UseAsciiBackgroundOptions; onHandle?: (handle: BackgroundHandle | null) => void } | null {
  if (!value) return null;
  if (typeof value === 'string') return { options: { preset: value } };
  if (typeof (value as BackgroundPreset).mount === 'function') {
    return { options: { preset: value as BackgroundPreset } };
  }
  const { onHandle, ...rest } = value as UseAsciiBackgroundOptions & { onHandle?: (handle: BackgroundHandle | null) => void };
  return { options: rest, onHandle };
}

function applyBgDirective(el: HTMLElement, state: BgDirectiveState, value: AsciiBackgroundDirectiveValue | undefined) {
  const normalized = normalizeBgDirectiveValue(value);
  if (!normalized) {
    state.loadSeq++;
    state.resolvedPreset = null;
    state.lastPresetInput = undefined;
    state.latestOptions = undefined;
    state.binding.detach();
    return;
  }
  state.onHandle = normalized.onHandle;
  state.latestOptions = normalized.options;
  const presetInput = normalized.options.preset;

  const commit = (preset: BackgroundPreset) => {
    if (state.destroyed) return;
    state.resolvedPreset = preset;
    const full = buildBackgroundOptions(state.latestOptions, preset);
    state.binding.set(full);
    state.binding.attach(el);
  };

  if (typeof presetInput !== 'string') {
    state.loadSeq++;
    state.lastPresetInput = presetInput;
    commit(presetInput);
    return;
  }

  const cached = getCachedBackground(presetInput);
  if (cached) {
    state.loadSeq++;
    state.lastPresetInput = presetInput;
    commit(cached);
    return;
  }

  if (state.lastPresetInput === presetInput) {
    if (state.resolvedPreset) commit(state.resolvedPreset);
    return;
  }

  state.lastPresetInput = presetInput;
  const seq = ++state.loadSeq;
  void preloadBackground(presetInput).then(
    loaded => {
      if (state.destroyed || seq !== state.loadSeq) return;
      commit(loaded);
    },
    err => {
      if (state.destroyed || seq !== state.loadSeq) return;
      const error = err instanceof Error ? err : new Error(String(err));
      state.latestOptions?.onError?.(error);
      if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(`[asciify-engine/vue] Failed to load background preset "${presetInput}": ${error.message}`);
      }
    },
  );
}

/**
 * Vue directive for mounting an Asciify background directly on any element:
 * ```html
 * <section v-ascii-background="{ preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass' }">…</section>
 * ```
 */
export const vAsciiBackground: ObjectDirective<HTMLElement, AsciiBackgroundDirectiveValue | undefined> = {
  mounted(el, binding) {
    const state: BgDirectiveState = {
      binding: createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
        (node, opts) => background(node, opts),
        next => state.onHandle?.(next),
      ),
      resolvedPreset: null,
      lastPresetInput: undefined,
      loadSeq: 0,
      destroyed: false,
    };
    bgDirectiveState.set(el, state);
    applyBgDirective(el, state, binding.value);
  },
  updated(el, binding) {
    let state = bgDirectiveState.get(el);
    if (!state) {
      state = {
        binding: createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
          (node, opts) => background(node, opts),
          next => state!.onHandle?.(next),
        ),
        resolvedPreset: null,
        lastPresetInput: undefined,
        loadSeq: 0,
        destroyed: false,
      };
      bgDirectiveState.set(el, state);
    }
    applyBgDirective(el, state, binding.value);
  },
  beforeUnmount(el) {
    const state = bgDirectiveState.get(el);
    if (!state) return;
    state.destroyed = true;
    state.loadSeq++;
    state.binding.detach();
    bgDirectiveState.delete(el);
  },
};

export type AsciiFieldDirectiveValue = GlyphFieldOptions & {
  onHandle?: (handle: GlyphField | null) => void;
};

interface FieldDirectiveState {
  onHandle?: (handle: GlyphField | null) => void;
  binding: ReturnType<typeof createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>>;
}

const fieldDirectiveState = new WeakMap<HTMLCanvasElement, FieldDirectiveState>();

/**
 * Vue directive for mounting a GPU `GlyphField` directly on a `<canvas>`:
 * ```html
 * <canvas v-ascii-field="{ source: '/hero.jpg', surface: 'hybrid', hover: 'lantern' }" />
 * ```
 */
export const vAsciiField: ObjectDirective<HTMLCanvasElement, AsciiFieldDirectiveValue | undefined> = {
  mounted(el, binding) {
    const { onHandle, ...opts } = (binding.value ?? {}) as AsciiFieldDirectiveValue;
    const state: FieldDirectiveState = {
      onHandle,
      binding: createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
        mountGlyphField,
        next => state.onHandle?.(next),
      ),
    };
    fieldDirectiveState.set(el, state);
    state.binding.set(opts);
    state.binding.attach(el);
  },
  updated(el, binding) {
    const state = fieldDirectiveState.get(el);
    if (!state) return;
    const { onHandle, ...opts } = (binding.value ?? {}) as AsciiFieldDirectiveValue;
    state.onHandle = onHandle;
    state.binding.set(opts);
  },
  beforeUnmount(el) {
    const state = fieldDirectiveState.get(el);
    if (!state) return;
    state.binding.detach();
    fieldDirectiveState.delete(el);
  },
};
