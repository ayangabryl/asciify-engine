/**
 * asciify-engine/svelte: zero-dependency Svelte actions for Svelte 3, Svelte 4, Svelte 5 runes, and SvelteKit.
 *
 * - Actions: `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction`
 * - Zero Frame-0 blank flash with `preloadBackground(name)` + shared module-level preset cache
 * - Deterministic video / frame syncing: `frame`, `fps`, `time`, `seed`, `allowSoftware`, `preserveDrawingBuffer`
 * - Automatic hero `autoClear` foreground detection + clean inline style restore on `destroy()`
 *
 * Zero runtime or peer dependencies and zero work at import time (100% SSR / SvelteKit safe).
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

/** Standard Svelte `ActionReturn<Params>` shape — zero `svelte` package dependency required. */
export interface ActionReturn<Params = undefined> {
  update?: (params: Params) => void;
  destroy?: () => void;
}

/** Standard Svelte `Action<Node, Params>` signature — compatible with Svelte 3, 4, 5, and SvelteKit. */
export type SvelteAction<Node extends HTMLElement = HTMLElement, Params = undefined> = (
  node: Node,
  params: Params,
) => ActionReturn<Params>;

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

// ─── Option Key Sets (parity with react / vue / solid) ───────────────────────

export const BG_OPTION_KEYS = new Set<string>([
  'preset', 'palette', 'color', 'accent', 'speed', 'cellSize', 'charset', 'hover', 'cursor', 'hoverOptions',
  'click', 'tap', 'clickOptions', 'effects', 'post', 'mark', 'texture', 'clear', 'clearPadding', 'clearSoftness',
  'clearStrength', 'opacity', 'dither', 'text', 'cpuFallback', 'finish', 'surface', 'audio', 'depth', 'scope',
  'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'onClick',
  'onHover', 'onError', 'ink', 'look', 'reducedMotion', 'lazy', 'poster', 'globalLook', 'timing', 'draw',
  'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer',
]);

export const FIELD_OPTION_KEYS = new Set<string>([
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

const isDevEnv = () => {
  const proc = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  return !proc?.env?.NODE_ENV || proc.env.NODE_ENV !== 'production';
};

/**
 * Low-level binding driven by Svelte actions: attaches a DOM node, wraps callback props stably,
 * diffs changed options, and syncs deterministic `time` / `frame` / `fps` via `seek()`.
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

// ─── Option Types ────────────────────────────────────────────────────────────

export type AsciiBackgroundPresetInput = BackgroundPreset | BackgroundPresetName;

export interface SvelteAsciiBackgroundOptions extends Omit<BackgroundOptions, 'preset'> {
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

export type SvelteAsciiBackgroundParams = AsciiBackgroundPresetInput | SvelteAsciiBackgroundOptions;

export interface SvelteAsciiFieldParams extends GlyphFieldOptions {
  /** Called with the mounted `GlyphField` handle, and with `null` on destroy. */
  onHandle?: (handle: GlyphField | null) => void;
}

export interface SvelteAsciiHeroParams extends Omit<SvelteAsciiBackgroundOptions, 'preset' | 'onHandle'> {
  /** Background preset name or object (`'halo'`, `'shaderArcs'`, custom `defineBackground(...)`). Default `'halo'`. */
  preset?: AsciiBackgroundPresetInput;
  /** Optional media / video / canvas source instead of a generated background preset. */
  source?: GlyphFieldOptions['source'];
  /** Automatically protect foreground child content with a clear zone. Default `true`. */
  autoClear?: boolean;
  /** Optional CSS selector inside the hero node identifying the foreground content to keep clear. */
  clearSelector?: string;
  /** Called with the mounted `BackgroundHandle` (preset mode) or `GlyphField` (`source` mode), and with `null` on destroy. */
  onHandle?: (handle: BackgroundHandle | GlyphField | null) => void;
}

export interface SvelteAsciifyParams<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement> {
  /** The kit function to mount, such as `background`, `mountGlyphField`, or `odometer`. */
  mount: AsciifyMount<O, H, E>;
  options?: O;
  /** Called with the mounted handle, and with `null` on destroy. */
  onHandle?: (handle: H | null) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalizeBackgroundParams(params: SvelteAsciiBackgroundParams | undefined): SvelteAsciiBackgroundOptions {
  if (!params) return { preset: 'halo' };
  if (typeof params === 'string') return { preset: params };
  if (typeof (params as BackgroundPreset).mount === 'function') {
    return { preset: params as BackgroundPreset };
  }
  return params as SvelteAsciiBackgroundOptions;
}

function stripBgWrapperKeys(opts: SvelteAsciiBackgroundOptions, preset: BackgroundPreset): BackgroundOptions {
  const { preset: _p, onHandle: _h, onError: _e, ...rest } = opts;
  return { ...(rest as Omit<BackgroundOptions, 'preset'>), preset };
}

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

function translateHeroToFieldOptions(
  params: SvelteAsciiHeroParams,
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

// ─── Svelte Actions ──────────────────────────────────────────────────────────

/**
 * Idiomatic Svelte action for mounting any Asciify background on an element:
 * ```svelte
 * <section use:asciiBackground={{ preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass', click: 'gold-bloom' }}>
 *   <h1>Ship faster</h1>
 * </section>
 * ```
 */
export function asciiBackground(
  node: HTMLElement,
  params: SvelteAsciiBackgroundParams = 'halo',
): ActionReturn<SvelteAsciiBackgroundParams> {
  let latest = normalizeBackgroundParams(params);
  let resolvedPreset: BackgroundPreset | null = null;
  let lastPresetInput: AsciiBackgroundPresetInput | undefined;
  let loadSeq = 0;
  let destroyed = false;

  const binding = createAsciifyBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
    (el, opts) => background(el, opts),
    next => latest.onHandle?.(next),
  );

  const commit = (preset: BackgroundPreset) => {
    if (destroyed) return;
    resolvedPreset = preset;
    binding.set(stripBgWrapperKeys(latest, preset));
    binding.attach(node);
  };

  const apply = (nextParams: SvelteAsciiBackgroundParams | undefined) => {
    if (destroyed) return;
    latest = normalizeBackgroundParams(nextParams);
    const presetInput = latest.preset;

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
        latest.onError?.(error);
        if (isDevEnv() && typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(`[asciify-engine/svelte] Failed to load background preset "${presetInput}": ${error.message}`);
        }
      },
    );
  };

  apply(params);

  return {
    update(next: SvelteAsciiBackgroundParams) {
      apply(next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      loadSeq++;
      binding.detach();
    },
  };
}

/**
 * Idiomatic Svelte action for mounting a GPU `GlyphField` on a `<canvas>`:
 * ```svelte
 * <canvas use:asciiField={{ source: '/hero.jpg', surface: 'hybrid', hover: 'lantern' }} />
 * ```
 */
export function asciiField(
  node: HTMLCanvasElement,
  params: SvelteAsciiFieldParams = {},
): ActionReturn<SvelteAsciiFieldParams> {
  let onHandle = params?.onHandle;
  const binding = createAsciifyBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    next => onHandle?.(next),
  );

  const apply = (nextParams: SvelteAsciiFieldParams | undefined) => {
    const { onHandle: nextOnHandle, ...opts } = (nextParams ?? {}) as SvelteAsciiFieldParams;
    onHandle = nextOnHandle;
    binding.set(opts);
  };

  apply(params);
  binding.attach(node);

  return {
    update(next: SvelteAsciiFieldParams) {
      apply(next);
    },
    destroy() {
      binding.detach();
    },
  };
}

/**
 * Turnkey Svelte hero action: safely sets `position: relative; isolation: isolate; overflow: hidden`
 * (restoring original inline styles on `destroy()`), auto-detects foreground content for `autoClear`,
 * and supports both `preset` backgrounds and media `source` glyph fields:
 * ```svelte
 * <section use:asciiHero={{ preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass' }}>
 *   <div class="copy"><h1>Built for speed.</h1></div>
 * </section>
 * ```
 */
export function asciiHero(
  node: HTMLElement,
  params: SvelteAsciiHeroParams = {},
): ActionReturn<SvelteAsciiHeroParams> {
  const prevStyle = {
    position: readInlineStyle(node.style, 'position'),
    isolation: readInlineStyle(node.style, 'isolation'),
    overflow: readInlineStyle(node.style, 'overflow'),
  };
  if (!prevStyle.position || prevStyle.position === 'static') writeInlineStyle(node.style, 'position', 'relative');
  if (!prevStyle.isolation) writeInlineStyle(node.style, 'isolation', 'isolate');
  if (!prevStyle.overflow) writeInlineStyle(node.style, 'overflow', 'hidden');

  let bgAction: ActionReturn<SvelteAsciiBackgroundParams> | null = null;
  let fieldAction: ActionReturn<SvelteAsciiFieldParams> | null = null;
  let ownedCanvas: HTMLCanvasElement | null = null;
  let mode: 'preset' | 'source' | null = null;
  let destroyed = false;

  const teardownActive = () => {
    bgAction?.destroy?.();
    bgAction = null;
    fieldAction?.destroy?.();
    fieldAction = null;
    if (ownedCanvas) {
      ownedCanvas.remove?.();
      ownedCanvas = null;
    }
    mode = null;
  };

  const resolveClear = (p: SvelteAsciiHeroParams): unknown => {
    if (p.clear !== undefined) return p.clear;
    if (p.autoClear === false) return false;
    return detectHeroForeground(node, p.clearSelector) ?? false;
  };

  const apply = (nextParams: SvelteAsciiHeroParams | undefined) => {
    if (destroyed) return;
    const p = nextParams ?? {};
    const clearTarget = resolveClear(p);
    const nextMode: 'preset' | 'source' = p.source ? 'source' : 'preset';

    if (mode !== null && mode !== nextMode) {
      teardownActive();
    }

    if (nextMode === 'source') {
      const fieldOpts: SvelteAsciiFieldParams = {
        ...translateHeroToFieldOptions(p, clearTarget),
        onHandle: p.onHandle as ((h: GlyphField | null) => void) | undefined,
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
          if (p.opacity !== undefined) canvas.style.opacity = String(p.opacity);
        }
        if (typeof node.prepend === 'function') node.prepend(canvas);
        else if (typeof node.insertBefore === 'function') node.insertBefore(canvas, node.firstChild ?? null);
        else node.appendChild(canvas);
        ownedCanvas = canvas;
      } else if (ownedCanvas?.style && p.opacity !== undefined) {
        ownedCanvas.style.opacity = String(p.opacity);
      }
      if (ownedCanvas) {
        if (!fieldAction) fieldAction = asciiField(ownedCanvas, fieldOpts);
        else fieldAction.update?.(fieldOpts);
      }
      mode = 'source';
      return;
    }

    const { source: _s, autoClear: _a, clearSelector: _cs, ...bgRest } = p;
    const bgOpts: SvelteAsciiBackgroundOptions = {
      ...bgRest,
      preset: p.preset ?? 'halo',
      clear: clearTarget as BackgroundOptions['clear'],
      onHandle: p.onHandle as ((h: BackgroundHandle | null) => void) | undefined,
    };
    if (!bgAction) bgAction = asciiBackground(node, bgOpts);
    else bgAction.update?.(bgOpts);
    mode = 'preset';
  };

  apply(params);

  return {
    update(next: SvelteAsciiHeroParams) {
      apply(next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      teardownActive();
      writeInlineStyle(node.style, 'position', prevStyle.position);
      writeInlineStyle(node.style, 'isolation', prevStyle.isolation);
      writeInlineStyle(node.style, 'overflow', prevStyle.overflow);
    },
  };
}

/**
 * Generic Svelte action for mounting any Asciify kit function on an element:
 * ```svelte
 * <span use:asciify={{ mount: odometer, options: { value: count } }} />
 * ```
 */
export function asciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  node: E,
  params: SvelteAsciifyParams<O, H, E>,
): ActionReturn<SvelteAsciifyParams<O, H, E>> {
  let currentMount = params.mount;
  let onHandle = params.onHandle;
  let binding = createAsciifyBinding<O, H, E>(currentMount, next => onHandle?.(next));

  binding.set(params.options);
  binding.attach(node);

  return {
    update(next: SvelteAsciifyParams<O, H, E>) {
      onHandle = next.onHandle;
      if (next.mount !== currentMount) {
        binding.detach();
        currentMount = next.mount;
        binding = createAsciifyBinding<O, H, E>(currentMount, h => onHandle?.(h));
        binding.set(next.options);
        binding.attach(node);
        return;
      }
      binding.set(next.options);
    },
    destroy() {
      binding.detach();
    },
  };
}

/**
 * Wraps any Asciify kit function (or custom mount function) into a strongly-typed Svelte action:
 * ```ts
 * const asciiOdometer = createAsciifyAction(odometer);
 * // <span use:asciiOdometer={{ value: count }} />
 * ```
 */
export function createAsciifyAction<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  mount: AsciifyMount<O, H, E>,
): SvelteAction<E, (O & { onHandle?: (handle: H | null) => void }) | undefined> {
  return function boundAction(node, params) {
    let onHandle = params?.onHandle;
    const binding = createAsciifyBinding<O, H, E>(mount, next => onHandle?.(next));

    const strip = (p: (O & { onHandle?: (handle: H | null) => void }) | undefined): O | undefined => {
      if (!p) return undefined;
      const { onHandle: _h, ...rest } = p as Record<string, unknown>;
      return rest as O;
    };

    binding.set(strip(params));
    binding.attach(node);

    return {
      update(next) {
        onHandle = next?.onHandle;
        binding.set(strip(next));
      },
      destroy() {
        binding.detach();
      },
    };
  };
}
