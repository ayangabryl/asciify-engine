/**
 * asciify-engine/react: drop-in React components and hooks for every background, glyph field, hero, and kit primitive.
 *
 * - Drop-in JSX: `<AsciiBackground preset="halo" hover="liquid-glass" click="gold-bloom" />`, `<AsciiHero>`, `<AsciiField>`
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
import { background, loadBackground, type BackgroundHandle, type BackgroundOptions, type BackgroundPreset } from './backgrounds';
import { mountGlyphField, type GlyphField, type GlyphFieldOptions } from './field';

/** What a kit function returns: anything with `destroy()`, and usually `update()`. */
export interface AsciifyHandle {
  destroy(): void;
  update?(options: never): void;
}
/** A kit function, `background`, `mountGlyphField` (on a canvas), or your own: mounts on an element with options and returns a handle. */
export type AsciifyMount<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement> = (element: E, options: O) => H;

type Options = Record<string, unknown>;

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
      if (any) (handle.update as ((o: Options) => void) | undefined)?.(changed);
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
  useEffect(() => {
    if (!element) return;
    const own = createAsciifyBinding<O, H, E>((el, o) => mounter.current(el, o), setHandle);
    binding.current = own;
    own.set(latest.current);
    own.attach(element);
    return () => { own.detach(); if (binding.current === own) binding.current = null; };
  }, [element]);
  useEffect(() => { binding.current?.set(options); });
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

export type AsciiBackgroundPresetInput = BackgroundPreset | string;

export interface UseAsciiBackgroundOptions extends Omit<BackgroundOptions, 'preset'> {
  /** A `BackgroundPreset` object (`halo`, `shaderArcs`, custom `defineBackground(...)`) OR any built-in preset name (`'halo'`, `'shaderArcs'`, `'topographic'`, ...). */
  preset: AsciiBackgroundPresetInput;
}

/**
 * React hook for mounting any Asciify background (built-in by name or object, or custom `defineBackground()`).
 * Supports every unified option (`hover`, `click`, `hoverOptions`, `clickOptions`, `finish`, `palette`, `post`, `depth`, `audio`).
 */
export function useAsciiBackground<E extends HTMLElement = HTMLDivElement>(
  options: UseAsciiBackgroundOptions,
): [RefCallback<E>, BackgroundHandle | null] {
  const { preset, ...rest } = options;
  const [resolvedPreset, setResolvedPreset] = useState<BackgroundPreset | null>(() =>
    typeof preset === 'string' ? null : preset,
  );
  useEffect(() => {
    if (typeof preset !== 'string') {
      setResolvedPreset(preset);
      return;
    }
    let cancelled = false;
    void loadBackground(preset).then(
      loaded => { if (!cancelled) setResolvedPreset(loaded); },
      () => {},
    );
    return () => { cancelled = true; };
  }, [preset]);

  const [element, setElement] = useState<E | null>(null);
  const [handle, setHandle] = useState<BackgroundHandle | null>(null);
  const binding = useRef<ReturnType<typeof createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>> | null>(null);
  const fullOptions = useMemo<BackgroundOptions | undefined>(
    () => (resolvedPreset ? { ...(rest as Omit<BackgroundOptions, 'preset'>), preset: resolvedPreset } : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolvedPreset, ...Object.values(rest)],
  );
  const latest = useRef(fullOptions);
  latest.current = fullOptions;
  const ref = useCallback((node: E | null) => setElement(node), []);

  useEffect(() => {
    if (!element || !resolvedPreset) return;
    const own = createAsciifyBinding<BackgroundOptions, BackgroundHandle, E>((el, o) => background(el, o), setHandle);
    binding.current = own;
    own.set(latest.current);
    own.attach(element);
    return () => { own.detach(); if (binding.current === own) binding.current = null; };
  }, [element, !!resolvedPreset]);

  useEffect(() => {
    if (fullOptions) binding.current?.set(fullOptions);
  }, [fullOptions]);

  return [ref, handle];
}

export type AsciiBackgroundProps = Omit<HTMLAttributes<HTMLElement>, 'color' | 'onClick'> &
  UseAsciiBackgroundOptions & {
    /** Element tag to render. Default `'div'`. */
    as?: keyof HTMLElementTagNameMap;
    /** Called with the mounted `BackgroundHandle`, and with `null` on unmount. */
    onHandle?: (handle: BackgroundHandle | null) => void;
    /** Standard DOM click handler (distinct from Asciify's `onCanvasClick` / `onClick` field callback if you need both). */
    onElementClick?: HTMLAttributes<HTMLElement>['onClick'];
  };

const BG_OPTION_KEYS = new Set([
  'preset', 'palette', 'color', 'accent', 'speed', 'cellSize', 'charset', 'hover', 'cursor', 'hoverOptions',
  'click', 'tap', 'clickOptions', 'effects', 'post', 'mark', 'texture', 'clear', 'clearPadding', 'clearSoftness',
  'clearStrength', 'opacity', 'dither', 'text', 'cpuFallback', 'finish', 'surface', 'audio', 'depth', 'scope',
  'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'onClick',
  'onHover', 'ink', 'look', 'reducedMotion', 'lazy', 'poster', 'globalLook', 'timing', 'draw',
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
 */
export function useAsciiField(options: GlyphFieldOptions = {}): [RefCallback<HTMLCanvasElement>, GlyphField | null] {
  return useAsciify<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(mountGlyphField, options);
}

export type AsciiFieldProps = Omit<CanvasHTMLAttributes<HTMLCanvasElement>, 'color' | 'onClick' | 'onError'> &
  GlyphFieldOptions & {
    /** Called with the mounted `GlyphField` handle, and with `null` on unmount. */
    onHandle?: (handle: GlyphField | null) => void;
  };

const FIELD_OPTION_KEYS = new Set([
  'source', 'scene', 'charset', 'cellSize', 'cellAspect', 'cellFit', 'font', 'fontWeight', 'glyphScale',
  'mark', 'surface', 'finish', 'dotScale', 'markAngle', 'accents', 'shuffle', 'sample', 'linePitch',
  'lineWeight', 'sparkle', 'textRepeat', 'glyphOrder', 'color', 'ink', 'highlight', 'ramp', 'background',
  'brightness', 'contrast', 'gamma', 'invert', 'levels', 'blend', 'saturation', 'shade', 'backdrop',
  'fit', 'focus', 'vignette', 'drift', 'scale', 'clear', 'speed', 'hover', 'click', 'tap', 'hoverOptions',
  'clickOptions', 'fluid', 'lantern', 'trail', 'post', 'scope', 'depth', 'maxPixelRatio',
  'respectReducedMotion', 'interactionTarget', 'label', 'onError', 'onClick', 'onHover', 'effects',
  'live', 'context', 'worker',
]);

/**
 * Drop-in React GPU GlyphField canvas:
 * ```tsx
 * <AsciiField source="/hero.jpg" hover="liquid-glass" click="gold-bloom" cellSize={10} className="w-full h-96" />
 * ```
 */
export const AsciiField = forwardRef<HTMLCanvasElement, AsciiFieldProps>(function AsciiField(props, forwarded) {
  const { onHandle, ...all } = props;
  const fieldOpts: Record<string, unknown> = {};
  const canvasProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(all)) {
    if (FIELD_OPTION_KEYS.has(k)) fieldOpts[k] = v;
    else canvasProps[k] = v;
  }
  const [ref, handle] = useAsciiField(fieldOpts as GlyphFieldOptions);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLCanvasElement | null) => {
    ref(node);
    assign<HTMLCanvasElement | null>(forwarded as Ref<HTMLCanvasElement | null>, node);
  }, [ref, forwarded]);
  return createElement('canvas', { ...canvasProps, ref: both });
});

export type AsciiHeroProps = Omit<AsciiBackgroundProps, 'preset'> & {
  /** Background preset name or object (`'halo'`, `'shaderArcs'`, custom `defineBackground(...)`). Default `'halo'`. */
  preset?: AsciiBackgroundPresetInput;
  /** Optional media / video / canvas source instead of a generated background preset. */
  source?: GlyphFieldOptions['source'];
  /** Automatically keep hero text / headings clear and readable. Default `true`. */
  autoClear?: boolean;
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
  { preset = 'halo', source, autoClear = true, as = 'section', style, children, clear, ...rest },
  forwarded,
) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [clearEl, setClearEl] = useState<HTMLElement | null>(null);
  const setContent = useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node;
    if (autoClear && node) setClearEl(node);
  }, [autoClear]);

  const heroStyle = useMemo(
    () => ({ position: 'relative' as const, isolation: 'isolate' as const, overflow: 'hidden' as const, ...style }),
    [style],
  );

  if (source) {
    return createElement(
      as,
      { style: heroStyle, className: rest.className, id: rest.id, ref: forwarded },
      createElement(AsciiField, {
        source,
        hover: rest.hover as GlyphFieldOptions['hover'],
        click: rest.click as GlyphFieldOptions['click'],
        tap: rest.tap as GlyphFieldOptions['tap'],
        hoverOptions: rest.hoverOptions,
        clickOptions: rest.clickOptions,
        finish: rest.finish,
        mark: rest.mark,
        charset: rest.charset,
        cellSize: rest.cellSize,
        post: rest.post,
        depth: rest.depth,
        effects: rest.effects,
        onClick: rest.onClick,
        onHover: rest.onHover,
        clear: clear !== undefined ? (clear as GlyphFieldOptions['clear']) : (clearEl ?? false),
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: -1 },
      }),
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
      clear: clear !== undefined ? clear : (autoClear && clearEl ? clearEl : false),
      ref: forwarded,
    },
    createElement('div', { ref: setContent, style: { position: 'relative', zIndex: 1 } }, children),
  );
});
