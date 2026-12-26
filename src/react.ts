/**
 * asciify-engine/react: drop-in React components and hooks for every background, glyph field, hero, and kit primitive.
 *
 * - Drop-in JSX: `<AsciiBackground preset="halo" hover="liquid-glass" click="gold-bloom" />`, `<AsciiHero>`, `<AsciiField>`
 * - Deterministic video / Remotion props: `frame`, `fps`, `time`, `seed`, `allowSoftware`, `preserveDrawingBuffer`
 * - Zero Frame-0 blank flash with `preloadBackground(name)` + module-level preset cache
 * - Universal hook & element: `useAsciify(odometer, { value })`, `<Asciify mount={...} options={...} />`
 * - Design-system factory: `createAsciifyComponent(mountFn, 'span')`
 *
 * StrictMode's double mount and server rendering are both safe. React is an optional peer dependency of this entry only.
 */
import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CanvasHTMLAttributes,
  type ForwardedRef,
  type HTMLAttributes,
  type ReactElement,
  type Ref,
  type RefCallback,
} from 'react';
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
  watchTheme,
  type GlyphField,
  type GlyphFieldOptions,
} from './field';
import {
  attachMediaAnalyser,
  globe,
  KIT_STYLES,
  resolveColor,
  subscribeGlobalLook,
  type GlobalLook,
  type GlobeHandle,
  type GlobeOptions,
} from './kit';
import { getCachedBackground, preloadBackground, type BackgroundPresetName } from './video';

export { preloadBackground, type BackgroundPresetName };

/** Letters and digits for the `'letters'` texture: every cell keeps one, and the tone sets how brightly it shows. */
const LETTERS = ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** What a kit function returns: anything with `destroy()`, and usually `update()`. */
export interface AsciifyHandle {
  destroy(): void;
  update?(options: never): void;
}
/** A kit function, `background`, `mountGlyphField` (on a canvas), or your own: mounts on an element with options and returns a handle. */
export type AsciifyMount<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement> = (element: E, options: O) => H;

type Options = Record<string, unknown>;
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

/**
 * The binding the hook drives, without React: attach an element, set options as they change, detach. Functions in the
 * options (onChange, onSubmit …) are passed as stable wrappers that call the latest one, so a new callback each render
 * never remounts or re-updates the component.
 */
export function createAsciifyBinding<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(mount: AsciifyMount<O, H, E>, onHandle?: (handle: H | null) => void) {
  let element: E | null = null, handle: H | null = null;
  let latest: Options = {}, sent: Options = {};
  const wrappers = new Map<string, (...args: unknown[]) => unknown>();
  const wrap = (key: string) => {
    let fn = wrappers.get(key);
    if (!fn) wrappers.set(key, (fn = (...args: unknown[]) => (latest[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args)));
    return fn;
  };
  // What the component is given: plain values as they are, functions as their wrappers.
  const resolved = (from: Options) => {
    const out: Options = {};
    for (const [key, value] of Object.entries(from)) out[key] = typeof value === 'function' ? wrap(key) : value;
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
    if (was) { was.destroy(); onHandle?.(null); }
  };
  return {
    attach(next: E | null) {
      if (next === element) return;
      stop();
      element = next;
      start();
    },
    set(options: O | undefined) {
      latest = { ...((options ?? {}) as Options) };
      if (!handle) return;
      const next = resolved(latest), changed: Options = {};
      let any = false;
      for (const key of new Set([...Object.keys(next), ...Object.keys(sent)])) {
        if (!Object.is(next[key], sent[key])) { changed[key] = next[key]; any = true; }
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
      (handle.update as ((o: Options) => void) | undefined)?.(changed);
      if (det !== undefined && (changedKeys.includes('time') || changedKeys.includes('frame') || changedKeys.includes('fps'))) {
        syncSeekable(handle, det);
      }
    },
    detach() { stop(); element = null; },
    get handle() { return handle; },
  };
}

/**
 * Mounts `mount` (a kit function such as `odometer`, `background`, `mountGlyphField` …) on the element the returned ref
 * is given. Options that change are sent through the handle's `update()`; a different element mounts again. The function is
 * read when the element mounts, so an inline arrow is fine; to switch to another component, give the element a new `key`.
 * Returns the ref and the handle (null until mounted, and on the server).
 */
export function useAsciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(mount: AsciifyMount<O, H, E>, options?: O): [RefCallback<E>, H | null] {
  const [element, setElement] = useState<E | null>(null);
  const [handle, setHandle] = useState<H | null>(null);
  const binding = useRef<ReturnType<typeof createAsciifyBinding<O, H, E>> | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const mounter = useRef(mount);
  mounter.current = mount;
  const ref = useCallback((node: E | null) => setElement(node), []);
  useIsomorphicLayoutEffect(() => {
    if (!element) return;
    const own = createAsciifyBinding<O, H, E>((el, o) => mounter.current(el, o), setHandle);
    binding.current = own;
    own.set(latest.current);
    own.attach(element);
    return () => { own.detach(); if (binding.current === own) binding.current = null; };
  }, [element]);
  useIsomorphicLayoutEffect(() => { binding.current?.set(options); });
  return [ref, handle];
}

export type AsciifyProps<O, H extends AsciifyHandle> = HTMLAttributes<HTMLElement> & {
  /** The kit function to mount, such as `background` or `odometer`. */
  mount: AsciifyMount<O, H>;
  options?: O;
  /** The element to render. Default `div`. */
  as?: keyof HTMLElementTagNameMap;
  /** Called with the handle once mounted, and with null when it goes. */
  onHandle?: (handle: H | null) => void;
};

function assign<T>(ref: Ref<T> | ForwardedRef<T> | undefined, value: T) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T }).current = value;
}

/**
 * An element with a kit component mounted on it: `<Asciify mount={background} options={{ preset: halo }} className="hero">…</Asciify>`.
 * Your children stay ordinary HTML, read by screen readers and search engines as they are.
 */
export const Asciify = forwardRef(function Asciify<O, H extends AsciifyHandle>(
  { mount, options, as = 'div', onHandle, children, ...rest }: AsciifyProps<O, H>,
  forwarded: ForwardedRef<HTMLElement>,
) {
  const [ref, handle] = useAsciify(mount, options);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLElement | null) => { ref(node); assign<HTMLElement | null>(forwarded as Ref<HTMLElement | null>, node); }, [ref, forwarded]);
  return createElement(as, { ...rest, ref: both }, children);
}) as <O, H extends AsciifyHandle>(props: AsciifyProps<O, H> & { ref?: Ref<HTMLElement> }) => ReactElement | null;

/**
 * Wraps any Asciify kit function (or custom mount function) into a strongly-typed drop-in React component.
 * Useful for building design-system wrappers over `asciify-engine`.
 *
 * ```tsx
 * const AsciiOdometer = createAsciifyComponent(odometer, 'span');
 * <AsciiOdometer options={{ value: 4200 }} />
 * ```
 */
export function createAsciifyComponent<O, H extends AsciifyHandle>(
  mount: AsciifyMount<O, H>,
  defaultTag: keyof HTMLElementTagNameMap = 'div',
) {
  return forwardRef(function WrappedAsciify(
    { options, as = defaultTag, onHandle, children, ...rest }: Omit<AsciifyProps<O, H>, 'mount'>,
    forwarded: ForwardedRef<HTMLElement>,
  ) {
    return createElement(Asciify as unknown as React.FC<AsciifyProps<O, H> & { ref?: Ref<HTMLElement> }>, {
      ...(rest as Omit<AsciifyProps<O, H>, 'mount' | 'options' | 'as' | 'onHandle'>),
      mount,
      options,
      as,
      onHandle,
      ref: forwarded,
    }, children);
  });
}

// ─── First-Class Drop-In React Components & Hooks ──────────────────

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

const isDevEnv = () => {
  const proc = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  return !proc?.env?.NODE_ENV || proc.env.NODE_ENV !== 'production';
};

/**
 * React hook for mounting any Asciify background (built-in by name or object, or custom `defineBackground()`).
 * Supports every unified option (`hover`, `click`, `hoverOptions`, `clickOptions`, `finish`, `palette`, `post`, `depth`, `audio`)
 * as well as deterministic video props (`time`, `frame`, `fps`, `seed`, `allowSoftware`, `preserveDrawingBuffer`).
 */
export function useAsciiBackground<E extends HTMLElement = HTMLDivElement>(
  options: UseAsciiBackgroundOptions,
): [RefCallback<E>, BackgroundHandle | null] {
  const { preset, onError, ...rest } = options;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [resolvedPreset, setResolvedPreset] = useState<BackgroundPreset | null>(() =>
    typeof preset === 'string' ? (getCachedBackground(preset) ?? null) : preset,
  );

  useEffect(() => {
    if (typeof preset !== 'string') {
      setResolvedPreset(preset);
      return;
    }
    const cached = getCachedBackground(preset);
    if (cached) {
      setResolvedPreset(cached);
      return;
    }
    let cancelled = false;
    void preloadBackground(preset).then(
      loaded => { if (!cancelled) setResolvedPreset(loaded); },
      err => {
        if (cancelled) return;
        const error = err instanceof Error ? err : new Error(String(err));
        onErrorRef.current?.(error);
        if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(`[asciify-engine/react] Failed to load background preset "${preset}": ${error.message}`);
        }
      },
    );
    return () => { cancelled = true; };
  }, [preset]);

  const [element, setElement] = useState<E | null>(null);
  const [handle, setHandle] = useState<BackgroundHandle | null>(null);
  const binding = useRef<ReturnType<typeof createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>> | null>(null);

  // Build options cleanly without spreading variable-length Object.values() into a React dependency array.
  const fullOptions: BackgroundOptions | undefined = resolvedPreset
    ? { ...(rest as Omit<BackgroundOptions, 'preset'>), preset: resolvedPreset }
    : undefined;
  const latest = useRef(fullOptions);
  latest.current = fullOptions;
  const ref = useCallback((node: E | null) => setElement(node), []);
  const hasPreset = resolvedPreset !== null;

  useIsomorphicLayoutEffect(() => {
    if (!element || !hasPreset) return;
    const own = createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>((el, o) => background(el, o), setHandle);
    binding.current = own;
    own.set(latest.current);
    own.attach(element);
    return () => { own.detach(); if (binding.current === own) binding.current = null; };
  }, [element, hasPreset]);

  // Synchronously diff options & seek deterministic frame/time before browser paint / screenshot capture.
  useIsomorphicLayoutEffect(() => {
    if (latest.current) binding.current?.set(latest.current);
  });

  return [ref, handle];
}

export type AsciiBackgroundProps = Omit<HTMLAttributes<HTMLElement>, 'color' | 'onClick' | 'onError'> &
  UseAsciiBackgroundOptions & {
    /** Element tag to render. Default `'div'`. */
    as?: keyof HTMLElementTagNameMap;
    /** Called with the mounted `BackgroundHandle`, and with `null` on unmount. */
    onHandle?: (handle: BackgroundHandle | null) => void;
    /** Standard DOM click handler (distinct from Asciify's `onClick` field callback if you need both). */
    onElementClick?: HTMLAttributes<HTMLElement>['onClick'];
  };

export const BG_OPTION_KEYS = new Set([
  'preset', 'palette', 'color', 'accent', 'speed', 'cellSize', 'charset', 'hover', 'cursor', 'hoverOptions',
  'click', 'tap', 'clickOptions', 'effects', 'post', 'mark', 'texture', 'clear', 'clearPadding', 'clearSoftness',
  'clearStrength', 'opacity', 'dither', 'text', 'cpuFallback', 'finish', 'surface', 'audio', 'depth', 'scope',
  'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'onClick',
  'onHover', 'onError', 'ink', 'look', 'reducedMotion', 'lazy', 'poster', 'globalLook', 'timing', 'draw',
  'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
]);

/**
 * Drop-in React animated ASCII / shader background:
 * ```tsx
 * <AsciiBackground preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom" className="hero">
 *   <h1>Ship faster</h1>
 * </AsciiBackground>
 * ```
 */
export const AsciiBackground = forwardRef<HTMLElement, AsciiBackgroundProps>(function AsciiBackground(props, forwarded) {
  const { as = 'div', onHandle, onElementClick, children, ...all } = props;
  const bgOpts: Record<string, unknown> = {};
  const domProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(all)) {
    if (BG_OPTION_KEYS.has(k)) bgOpts[k] = v;
    else domProps[k] = v;
  }
  const [ref, handle] = useAsciiBackground<HTMLElement>(bgOpts as unknown as UseAsciiBackgroundOptions);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLElement | null) => {
    ref(node);
    assign<HTMLElement | null>(forwarded as Ref<HTMLElement | null>, node);
  }, [ref, forwarded]);
  return createElement(as, { ...domProps, onClick: onElementClick, ref: both }, children);
});

/**
 * React hook for mounting a GPU `GlyphField` on a `<canvas>`.
 * Syncs deterministic `frame` / `time` changes synchronously via `useLayoutEffect` (SSR-safe).
 */
export function useAsciiField(options: GlyphFieldOptions = {}): [RefCallback<HTMLCanvasElement>, GlyphField | null] {
  return useAsciify<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(mountGlyphField, options);
}

export type AsciiFieldProps = Omit<CanvasHTMLAttributes<HTMLCanvasElement>, 'color' | 'onClick' | 'onError'> &
  GlyphFieldOptions & {
    /** Called with the mounted `GlyphField` handle, and with `null` on unmount. */
    onHandle?: (handle: GlyphField | null) => void;
    /** Standard DOM click handler on the `<canvas>` element. */
    onElementClick?: CanvasHTMLAttributes<HTMLCanvasElement>['onClick'];
  };

export const FIELD_OPTION_KEYS = new Set([
  'source', 'scene', 'charset', 'cellSize', 'cellAspect', 'cellFit', 'font', 'fontWeight', 'glyphScale',
  'mark', 'surface', 'finish', 'dotScale', 'markAngle', 'accents', 'shuffle', 'sample', 'linePitch',
  'lineWeight', 'sparkle', 'textRepeat', 'glyphOrder', 'color', 'ink', 'highlight', 'ramp', 'background',
  'brightness', 'contrast', 'gamma', 'invert', 'levels', 'blend', 'saturation', 'shade', 'backdrop',
  'fit', 'focus', 'vignette', 'drift', 'scale', 'clear', 'speed', 'hover', 'click', 'tap', 'hoverOptions',
  'clickOptions', 'fluid', 'lantern', 'trail', 'post', 'scope', 'depth', 'maxPixelRatio',
  'respectReducedMotion', 'interactionTarget', 'label', 'onError', 'onClick', 'onHover', 'effects',
  'live', 'context', 'worker', 'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
  'calibrateCharset',
]);

function resolveFieldCssColor(value: string | undefined, host: Element | null, passthrough?: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (passthrough && trimmed === passthrough) return trimmed;
  if (/^#([\da-f]{3}|[\da-f]{6})$/i.test(trimmed)) return trimmed;
  const target = host ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target) return trimmed;
  return resolveColor(trimmed, target) ?? trimmed;
}

function resolveFieldCssRamp(ramp: readonly string[] | undefined, host: Element | null): string[] | undefined {
  if (!Array.isArray(ramp)) return undefined;
  return ramp.map(stop => resolveFieldCssColor(stop, host) ?? stop);
}

/**
 * Drop-in React GPU GlyphField canvas:
 * ```tsx
 * <AsciiField source="/hero.jpg" hover="liquid-glass" click="gold-bloom" cellSize={10} className="w-full h-96" />
 * ```
 */
export const AsciiField = forwardRef<HTMLCanvasElement, AsciiFieldProps>(function AsciiField(props, forwarded) {
  const { onHandle, onElementClick, ...all } = props;
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [, setThemeTick] = useState(0);
  const fieldOpts: Record<string, unknown> = {};
  const canvasProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(all)) {
    if (FIELD_OPTION_KEYS.has(k)) fieldOpts[k] = v;
    else canvasProps[k] = v;
  }
  const hasCssColor = (val: unknown, passthrough?: string) =>
    typeof val === 'string' && val.trim().length > 0 && val.trim() !== passthrough && !/^#([\da-f]{3}|[\da-f]{6})$/i.test(val.trim());
  const needsTheme =
    hasCssColor(fieldOpts.ink) ||
    hasCssColor(fieldOpts.highlight, 'auto') ||
    hasCssColor(fieldOpts.background, 'transparent') ||
    (Array.isArray(fieldOpts.ramp) && fieldOpts.ramp.some(s => hasCssColor(s)));
  useEffect(() => {
    if (!needsTheme) return;
    return watchTheme(() => setThemeTick(t => t + 1));
  }, [needsTheme]);

  if (typeof fieldOpts.ink === 'string') fieldOpts.ink = resolveFieldCssColor(fieldOpts.ink, canvasEl);
  if (typeof fieldOpts.highlight === 'string') fieldOpts.highlight = resolveFieldCssColor(fieldOpts.highlight, canvasEl, 'auto');
  if (typeof fieldOpts.background === 'string') fieldOpts.background = resolveFieldCssColor(fieldOpts.background, canvasEl, 'transparent');
  if (Array.isArray(fieldOpts.ramp)) fieldOpts.ramp = resolveFieldCssRamp(fieldOpts.ramp as readonly string[], canvasEl);

  const [ref, handle] = useAsciiField(fieldOpts as GlyphFieldOptions);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLCanvasElement | null) => {
    setCanvasEl(prev => (prev === node ? prev : node));
    ref(node);
    assign<HTMLCanvasElement | null>(forwarded as Ref<HTMLCanvasElement | null>, node);
  }, [ref, forwarded]);
  return createElement('canvas', { ...canvasProps, onClick: onElementClick, ref: both });
});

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

/** Resolves a `BackgroundOptions['palette']` into `{ ramp?, ink? }` for `<AsciiHero source={...}>`. */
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
    const picked = (palette as { light?: string; dark?: string })[dark ? 'dark' : 'light']
      ?? (palette as { light?: string; dark?: string }).dark
      ?? (palette as { light?: string; dark?: string }).light;
    return picked ? { ink: picked } : {};
  }
  return {};
}

const VIDEO_URL_RE = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;

export type AsciiHeroProps = Omit<AsciiBackgroundProps, 'preset' | 'onHandle'> & {
  /** Background preset name or object (`'halo'`, `'shaderArcs'`, custom `defineBackground(...)`). Default `'halo'`. */
  preset?: AsciiBackgroundPresetInput;
  /** Optional media / video / canvas source instead of a generated background preset. */
  source?: GlyphFieldOptions['source'];
  /** Automatically keep hero text / headings clear and readable. Default `true`. */
  autoClear?: boolean;
  /** Optional CSS selector inside the hero element identifying the foreground content to keep clear. */
  clearSelector?: string;
  /** Called with the mounted `BackgroundHandle` (preset mode) or `GlyphField` (`source` mode), and with `null` on unmount. */
  onHandle?(handle: BackgroundHandle | GlyphField | null): void;
};

/**
 * Turnkey React hero section with GPU ASCII / shader backdrop and automatic headline clear-zone protection:
 * ```tsx
 * <AsciiHero preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom">
 *   <h1>Built for speed.</h1>
 * </AsciiHero>
 * ```
 */
export const AsciiHero = forwardRef<HTMLElement, AsciiHeroProps>(function AsciiHero(
  { preset = 'halo', source, autoClear = true, clearSelector, as = 'section', style, children, clear, onHandle, onElementClick, ...rest },
  forwarded,
) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const hostElRef = useRef<HTMLElement | null>(null);
  const [hostEl, setHostEl] = useState<HTMLElement | null>(null);
  const [, setThemeTick] = useState(0);
  const sourceFieldRef = useRef<GlyphField | null>(null);
  const [clearEl, setClearEl] = useState<HTMLElement | null>(null);
  const [selectedClearEl, setSelectedClearEl] = useState<HTMLElement | null>(null);
  const [sourceField, setSourceField] = useState<GlyphField | null>(null);
  const [sourceFailed, setSourceFailed] = useState(false);
  const [activeGlobalLook, setActiveGlobalLook] = useState<GlobalLook | null>(null);
  const setContent = useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node;
    if (autoClear && node) setClearEl(node);
  }, [autoClear]);
  const setHeroNode = useCallback((node: HTMLElement | null) => {
    hostElRef.current = node;
    setHostEl(prev => (prev === node ? prev : node));
    assign<HTMLElement | null>(forwarded as Ref<HTMLElement | null>, node);
  }, [forwarded]);

  useIsomorphicLayoutEffect(() => {
    if (!autoClear || !clearSelector || !hostEl || typeof hostEl.querySelector !== 'function') {
      setSelectedClearEl(null);
      return;
    }
    const matched = hostEl.querySelector(clearSelector);
    setSelectedClearEl(matched ? (matched as HTMLElement) : null);
  }, [autoClear, clearSelector, hostEl, children]);

  const watchHeroTheme = !!source;
  useEffect(() => {
    if (!watchHeroTheme) return;
    return watchTheme(() => setThemeTick(t => t + 1));
  }, [watchHeroTheme]);

  const onHandleRef = useRef(onHandle);
  onHandleRef.current = onHandle;
  const onErrorRef = useRef(rest.onError);
  onErrorRef.current = rest.onError;
  const drawRef = useRef(rest.draw);
  drawRef.current = rest.draw;

  const handleSourceField = useCallback((field: GlyphField | null) => {
    sourceFieldRef.current = field;
    setSourceField(field);
    if (field) setSourceFailed(false);
    onHandleRef.current?.(field);
  }, []);

  const handleSourceError = useCallback((err: Error) => {
    setSourceFailed(true);
    onErrorRef.current?.(err);
  }, []);

  // Optional globalLook subscription for `<AsciiHero source={...}>`.
  const wantsGlobalLook = !!source && rest.globalLook !== false && !rest.charset && !rest.text;
  useEffect(() => {
    if (!wantsGlobalLook) {
      setActiveGlobalLook(null);
      return;
    }
    return subscribeGlobalLook(next => setActiveGlobalLook(next));
  }, [wantsGlobalLook]);

  // Optional lazy IntersectionObserver pause/play for `<AsciiHero source={...}>`.
  const wantsLazy = !!source && rest.lazy !== false && rest.time === undefined && rest.frame === undefined;
  useEffect(() => {
    if (!wantsLazy || !sourceField || !hostElRef.current || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) sourceField.play();
        else sourceField.pause();
      },
      { rootMargin: '120px' },
    );
    observer.observe(hostElRef.current);
    return () => observer.disconnect();
  }, [wantsLazy, sourceField]);

  // Optional BPM / Web Audio pulse driver for `<AsciiHero source={...}>`.
  const heroAudio = source ? rest.audio : false;
  const heroReduced = rest.reducedMotion;
  useEffect(() => {
    if (!sourceField || !heroAudio || heroReduced === true) return;
    let beatTimer: ReturnType<typeof setInterval> | null = null;
    let audioRaf = 0;
    let ownedCtx: AudioContext | null = null;
    let cancelled = false;
    if (typeof heroAudio === 'object' && 'bpm' in heroAudio && heroAudio.bpm > 0) {
      const intervalMs = Math.max(180, Math.round(60_000 / Math.min(240, heroAudio.bpm)));
      const rawReact = typeof heroAudio.reactivity === 'number' && Number.isFinite(heroAudio.reactivity) ? heroAudio.reactivity : 0.55;
      const strength = Math.min(1, Math.max(0.1, rawReact));
      beatTimer = setInterval(() => {
        if (!cancelled) sourceField.pulse({ strength });
      }, intervalMs);
    } else if (typeof heroAudio === 'object' && typeof requestAnimationFrame === 'function') {
      let analyser: AnalyserNode | null = null;
      if ('getByteFrequencyData' in heroAudio && typeof heroAudio.getByteFrequencyData === 'function') {
        analyser = heroAudio;
      } else if (typeof HTMLMediaElement !== 'undefined' && heroAudio instanceof HTMLMediaElement) {
        analyser = attachMediaAnalyser(heroAudio, 256)?.analyser ?? null;
      } else if (typeof MediaStream !== 'undefined' && heroAudio instanceof MediaStream) {
        const g = typeof window !== 'undefined' ? window : globalThis;
        const AC = (g as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
          ?? (g as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          try {
            ownedCtx = new AC();
            analyser = ownedCtx.createAnalyser();
            analyser.fftSize = 256;
            ownedCtx.createMediaStreamSource(heroAudio).connect(analyser);
            if (typeof ownedCtx.resume === 'function') void ownedCtx.resume().catch(() => {});
          } catch {
            if (ownedCtx) { void ownedCtx.close().catch(() => {}); ownedCtx = null; }
            analyser = null;
          }
        }
      }
      if (analyser) {
        const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        let prevBass = 0, lastHit = 0;
        const watch = (now: number) => {
          if (cancelled || !analyser) return;
          audioRaf = requestAnimationFrame(watch);
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          const n = Math.max(1, Math.min(8, bins.length));
          for (let i = 0; i < n; i++) sum += bins[i];
          const bass = sum / (n * 255);
          if (bass > 0.52 && bass - prevBass > 0.08 && now - lastHit > 160) {
            lastHit = now;
            sourceField.pulse({ strength: Math.min(1, bass) });
          }
          prevBass = bass * 0.7 + prevBass * 0.3;
        };
        audioRaf = requestAnimationFrame(watch);
      }
    }
    return () => {
      cancelled = true;
      if (beatTimer !== null) clearInterval(beatTimer);
      if (audioRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(audioRaf);
      if (ownedCtx) { void ownedCtx.close().catch(() => {}); }
    };
  }, [sourceField, heroAudio, heroReduced]);

  // Optional custom 2D `draw` hook when `<AsciiHero source={canvas} draw={...}>` is provided.
  const hasHeroDraw = !!source && typeof rest.draw === 'function';
  const detHeroTime = resolveDeterministicTime({ time: rest.time, frame: rest.frame, fps: rest.fps ?? 30 });
  useEffect(() => {
    if (!hasHeroDraw || !sourceField || !(typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement)) return;
    const pen = source.getContext('2d');
    if (!pen) return;
    let raf = 0;
    let stopped = false;
    const tick = (now: number) => {
      if (stopped) return;
      const w = source.clientWidth || source.width || 1;
      const h = source.clientHeight || source.height || 1;
      const more = drawRef.current?.(
        {
          pen,
          width: source.width,
          height: source.height,
          w,
          h,
          scale: source.width / Math.max(1, w),
          now,
          still: heroReduced === true,
          dark: detectDocumentDark(),
          box: (el: Element) => {
            const rb = source.getBoundingClientRect();
            const eb = el.getBoundingClientRect();
            return { x: eb.left - rb.left, y: eb.top - rb.top, w: eb.width, h: eb.height };
          },
        },
        () => false,
      );
      sourceField.redraw();
      if (detHeroTime === undefined && more && typeof requestAnimationFrame === 'function') {
        raf = requestAnimationFrame(tick);
      }
    };
    if (detHeroTime !== undefined) {
      tick(detHeroTime * 1000);
    } else if (typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(tick);
    }
    return () => {
      stopped = true;
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [hasHeroDraw, sourceField, source, heroReduced, detHeroTime]);

  const heroStyle = useMemo(
    () => ({ position: 'relative' as const, isolation: 'isolate' as const, overflow: 'hidden' as const, ...style }),
    [style],
  );

  if (source) {
    const domProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) {
      if (!BG_OPTION_KEYS.has(k)) domProps[k] = v;
    }
    const { ramp: paletteRamp, ink: paletteInk } = resolveHeroPalette(rest.palette);
    const isFieldColorMode = rest.color === 'ink' || rest.color === 'source';
    const rawInkVal = rest.ink ?? (!isFieldColorMode && typeof rest.color === 'string' ? rest.color : undefined) ?? paletteInk ?? rest.look?.ink;
    const rawInk = typeof rawInkVal === 'string'
      ? rawInkVal
      : rawInkVal && typeof rawInkVal === 'object'
        ? ((detectDocumentDark() ? rawInkVal.dark : rawInkVal.light) ?? rawInkVal.dark ?? rawInkVal.light)
        : undefined;
    const resolvedInk = resolveFieldCssColor(rawInk, hostEl);
    const rawHighlight = rest.look?.highlight !== undefined ? rest.look.highlight : rest.accent;
    const resolvedHighlight = resolveFieldCssColor(rawHighlight, hostEl, 'auto');
    const rawRamp = rest.look?.ramp ?? paletteRamp;
    const resolvedRamp = resolveFieldCssRamp(rawRamp, hostEl);
    const resolvedBackground = resolveFieldCssColor(rest.look?.background, hostEl, 'transparent');
    const resolvedHover = rest.hover !== undefined
      ? rest.hover
      : rest.cursor === false
        ? 'none'
        : rest.cursor === true
          ? undefined
          : rest.cursor;
    const reducedProps: Partial<GlyphFieldOptions> = rest.reducedMotion === true
      ? { speed: 0, drift: 0, respectReducedMotion: true }
      : rest.reducedMotion === false
        ? { respectReducedMotion: false }
        : {};

    const timingSpeed = typeof rest.timing?.speed === 'number' && Number.isFinite(rest.timing.speed)
      ? Math.min(8, Math.max(0, rest.timing.speed))
      : undefined;
    const baseSpeed = rest.speed ?? rest.look?.speed;
    const resolvedSpeed = timingSpeed !== undefined
      ? (baseSpeed ?? 1) * timingSpeed
      : rest.speed;

    const surfaceMode = rest.surface ?? rest.finish ?? rest.look?.surface ?? 'plain';
    const ditherVal = typeof rest.dither === 'number' && Number.isFinite(rest.dither) ? rest.dither : 0;
    const ditherMark = ditherVal > 0.05 && rest.mark === undefined && rest.charset === undefined && surfaceMode === 'plain'
      ? 'bayer' as const
      : undefined;
    const textureOrder = rest.glyphOrder === undefined
      ? (rest.texture === 'letters' ? 'scatter' as const : rest.texture === 'ramp' ? 'tone' as const : undefined)
      : undefined;
    const textOrder = rest.text && rest.glyphOrder === undefined && textureOrder === undefined ? 'text' as const : undefined;
    const derivedCharset = rest.charset !== undefined
      ? rest.charset
      : rest.text
        ? (rest.text.startsWith(' ') ? rest.text : ' ' + rest.text)
        : rest.texture === 'letters' && !rest.look?.charset
          ? LETTERS
          : undefined;

    const globalStyleSpec = activeGlobalLook?.style ? KIT_STYLES[activeGlobalLook.style] : undefined;
    const globalPatch: Partial<GlyphFieldOptions> = activeGlobalLook && wantsGlobalLook
      ? {
          ...(globalStyleSpec ? { mark: globalStyleSpec.mark } : {}),
          ...(activeGlobalLook.charset ? { charset: activeGlobalLook.charset } : globalStyleSpec && 'charset' in globalStyleSpec ? { charset: globalStyleSpec.charset } : {}),
          ...(globalStyleSpec && 'surface' in globalStyleSpec ? { surface: globalStyleSpec.surface } : {}),
        }
      : {};

    const resolvedClear: GlyphFieldOptions['clear'] = (() => {
      if (Array.isArray(clear) || typeof clear === 'function') {
        return {
          rects: clear,
          ...(rest.clearPadding !== undefined ? { padding: rest.clearPadding } : {}),
          ...(rest.clearSoftness !== undefined ? { softness: rest.clearSoftness } : {}),
          ...(rest.clearStrength !== undefined ? { strength: rest.clearStrength } : {}),
        };
      }
      const targetEl = clear !== undefined ? clear : (autoClear ? (selectedClearEl ?? clearEl ?? false) : false);
      if (targetEl && typeof HTMLElement !== 'undefined' && targetEl instanceof HTMLElement) {
        if (rest.clearSoftness !== undefined || rest.clearStrength !== undefined) {
          return {
            rects: () => {
              const r = targetEl.getBoundingClientRect();
              return [{ left: r.left, top: r.top, width: r.width, height: r.height }];
            },
            ...(rest.clearPadding !== undefined ? { padding: rest.clearPadding } : {}),
            ...(rest.clearSoftness !== undefined ? { softness: rest.clearSoftness } : {}),
            ...(rest.clearStrength !== undefined ? { strength: rest.clearStrength } : {}),
          };
        }
        if (rest.clearPadding !== undefined) {
          return { element: targetEl, padding: rest.clearPadding };
        }
      }
      return targetEl as GlyphFieldOptions['clear'];
    })();

    const fieldProps: AsciiFieldProps = {
      ...(rest.look ?? {}),
      ...globalPatch,
      source,
      ...(hasHeroDraw ? { live: true } : {}),
      ...(resolvedRamp ? { ramp: resolvedRamp } : {}),
      ...(resolvedInk !== undefined ? { ink: resolvedInk } : {}),
      ...(resolvedHighlight !== undefined ? { highlight: resolvedHighlight } : {}),
      ...(resolvedBackground !== undefined ? { background: resolvedBackground } : {}),
      ...(isFieldColorMode ? { color: rest.color as GlyphFieldOptions['color'] } : {}),
      ...(resolvedSpeed !== undefined ? { speed: resolvedSpeed } : {}),
      ...(rest.surface !== undefined ? { surface: rest.surface } : {}),
      ...(rest.finish !== undefined ? { finish: rest.finish } : {}),
      ...(resolvedHover !== undefined ? { hover: resolvedHover as GlyphFieldOptions['hover'] } : {}),
      ...(rest.click !== undefined ? { click: rest.click as GlyphFieldOptions['click'] } : {}),
      ...(rest.tap !== undefined ? { tap: rest.tap as GlyphFieldOptions['tap'] } : {}),
      ...(rest.hoverOptions !== undefined ? { hoverOptions: rest.hoverOptions } : {}),
      ...(rest.clickOptions !== undefined ? { clickOptions: rest.clickOptions } : {}),
      ...(rest.mark !== undefined ? { mark: rest.mark } : ditherMark && !globalPatch.mark ? { mark: ditherMark } : {}),
      ...(ditherVal > 0 ? { blend: 'on' as const } : {}),
      ...(derivedCharset !== undefined ? { charset: derivedCharset } : {}),
      ...(rest.cellSize !== undefined ? { cellSize: rest.cellSize } : {}),
      ...(rest.scope !== undefined ? { scope: rest.scope } : {}),
      ...(rest.sample !== undefined ? { sample: rest.sample } : {}),
      ...(rest.glyphOrder !== undefined ? { glyphOrder: rest.glyphOrder } : textureOrder ? { glyphOrder: textureOrder } : textOrder ? { glyphOrder: textOrder } : {}),
      ...(rest.brightness !== undefined ? { brightness: rest.brightness } : {}),
      ...(rest.contrast !== undefined ? { contrast: rest.contrast } : {}),
      ...(rest.gamma !== undefined ? { gamma: rest.gamma } : {}),
      ...(rest.invert !== undefined ? { invert: rest.invert } : {}),
      ...(rest.saturation !== undefined ? { saturation: rest.saturation } : {}),
      ...(rest.vignette !== undefined ? { vignette: rest.vignette } : {}),
      ...(rest.post !== undefined ? { post: rest.post } : {}),
      ...(rest.depth !== undefined ? { depth: rest.depth } : {}),
      ...(rest.effects !== undefined ? { effects: rest.effects } : {}),
      ...(rest.onClick !== undefined ? { onClick: rest.onClick } : {}),
      ...(rest.onHover !== undefined ? { onHover: rest.onHover } : {}),
      ...(rest.time !== undefined ? { time: rest.time } : {}),
      ...(rest.frame !== undefined ? { frame: rest.frame } : {}),
      ...(rest.fps !== undefined ? { fps: rest.fps } : {}),
      ...(rest.seed !== undefined ? { seed: rest.seed } : {}),
      ...(rest.allowSoftware !== undefined ? { allowSoftware: rest.allowSoftware } : {}),
      ...(rest.preserveDrawingBuffer !== undefined ? { preserveDrawingBuffer: rest.preserveDrawingBuffer } : {}),
      ...reducedProps,
      onError: handleSourceError,
      onHandle: handleSourceField,
      clear: resolvedClear,
      style: {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        ...(rest.opacity !== undefined ? { opacity: rest.opacity } : {}),
      },
    };

    const showPoster = typeof rest.poster === 'string' && rest.poster.length > 0;
    const showCpuFallback = sourceFailed && rest.cpuFallback !== false && typeof source === 'string' && !showPoster;

    return createElement(
      as,
      { ...domProps, style: heroStyle, onClick: onElementClick, ref: setHeroNode },
      showPoster
        ? createElement('img', {
            src: rest.poster,
            alt: '',
            'aria-hidden': true,
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', zIndex: -2 },
          })
        : null,
      showCpuFallback
        ? (VIDEO_URL_RE.test(source)
            ? createElement('video', {
                src: source,
                muted: true,
                loop: true,
                playsInline: true,
                autoPlay: rest.reducedMotion !== true,
                'aria-hidden': true,
                style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', zIndex: -2 },
              })
            : createElement('img', {
                src: source,
                alt: '',
                'aria-hidden': true,
                style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', zIndex: -2 },
              }))
        : null,
      createElement(AsciiField, fieldProps),
      createElement('div', { ref: setContent, style: { position: 'relative', zIndex: 1 } }, children),
    );
  }

  return createElement(
    AsciiBackground,
    {
      ...rest,
      as,
      preset,
      style: heroStyle,
      onHandle: onHandle as ((handle: BackgroundHandle | null) => void) | undefined,
      onElementClick,
      clear: clear !== undefined ? clear : (autoClear ? (selectedClearEl ?? clearEl ?? false) : false),
      ref: setHeroNode,
    },
    createElement('div', { ref: setContent, style: { position: 'relative', zIndex: 1 } }, children),
  );
});

export const GLOBE_OPTION_KEYS = new Set([
  'speed', 'lon', 'tilt', 'land', 'graticule', 'points', 'markers', 'arcs', 'accent', 'atmosphere',
  'mode', 'finish', 'mark', 'layout', 'country', 'ripple', 'rippleColor', 'hover', 'oceanDots',
  'selectOnClick', 'pin', 'dial', 'onClick', 'onCountrySelect', 'onHover', 'backside', 'size',
  'drag', 'label', 'dots', 'spacing', 'ink', 'look', 'reducedMotion', 'lazy', 'poster', 'globalLook',
  'charset', 'timing', 'draw', 'allowSoftware', 'preserveDrawingBuffer', 'time', 'frame', 'fps', 'seed',
]);

export type AsciiGlobeProps = Omit<HTMLAttributes<HTMLElement>, 'onClick'> &
  GlobeOptions & {
    /** Element tag to render. Default `'div'`. */
    as?: keyof HTMLElementTagNameMap;
    /** Called with the mounted `GlobeHandle`, and with `null` on unmount. */
    onHandle?: (handle: GlobeHandle | null) => void;
    /** Standard DOM click handler (distinct from Asciify's geographic `onClick`). */
    onElementClick?: HTMLAttributes<HTMLElement>['onClick'];
  };

/** React hook for mounting an interactive 3D optical `globe()`. */
export function useAsciiGlobe<E extends HTMLElement = HTMLDivElement>(
  options: GlobeOptions = {},
): [RefCallback<E>, GlobeHandle | null] {
  return useAsciify<GlobeOptions, GlobeHandle, E>(globe, options);
}

/**
 * Drop-in React 3D interactive globe with 0.333° Natural Earth 1:50m continents, 200 selectable countries,
 * 3D geodesic ripple shockwaves, spring drop pins, curved country dial, dome/full layouts, and 8 render modes.
 *
 * ```tsx
 * <AsciiGlobe layout="dome" dial country="US" accent="#f26522" className="h-[460px] w-full" />
 * ```
 */
export const AsciiGlobe = forwardRef<HTMLElement, AsciiGlobeProps>(function AsciiGlobe(props, forwarded) {
  const { as = 'div', onHandle, onElementClick, style, children, ...all } = props;
  const globeOpts: Record<string, unknown> = {};
  const domProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(all)) {
    if (GLOBE_OPTION_KEYS.has(k)) globeOpts[k] = v;
    else domProps[k] = v;
  }
  const [ref, handle] = useAsciiGlobe<HTMLElement>(globeOpts as GlobeOptions);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLElement | null) => {
    ref(node);
    assign<HTMLElement | null>(forwarded as Ref<HTMLElement | null>, node);
  }, [ref, forwarded]);
  const mergedStyle = useMemo(() => ({ position: 'relative' as const, overflow: 'hidden' as const, ...style }), [style]);
  return createElement(as, { ...domProps, style: mergedStyle, onClick: onElementClick, ref: both }, children);
});
