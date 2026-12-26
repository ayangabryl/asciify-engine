/**
 * asciify-engine/elements: standalone zero-dependency native Web Components (`<ascii-background>`,
 * `<ascii-hero>`, `<ascii-field>`) for plain HTML, Angular (`CUSTOM_ELEMENTS_SCHEMA`), Astro, Lit,
 * HTMX, Rails, Laravel, WordPress, or any CMS.
 *
 * - Idempotent registration via `registerAsciifyElements(prefix = 'ascii')`
 * - Zero work at import time (100% SSR & Node safe — touches `customElements` only when called)
 * - Full attribute parity (booleans, numbers, JSON objects/arrays, CSS selectors) + matching live JS properties
 * - `ready` Promise getter + bubbling `asciify-ready` CustomEvent on mount
 * - Deterministic video / Remotion clock sync (`frame`, `fps`, `time`, `seed`, `seek()`, `renderFrame()`)
 * - Re-exports `preloadBackground`, `defineAsciifyBackground`, and `defineAsciifyField`
 */
import {
  background,
  defineAsciifyBackground,
  resolveShaderPalette,
  type AsciifyBackgroundElement,
  type BackgroundHandle,
  type BackgroundOptions,
  type BackgroundPreset,
} from './backgrounds';
import {
  defineAsciifyField,
  mountGlyphField,
  resolveDeterministicTime,
  type AsciifyFieldElement,
  type GlyphField,
  type GlyphFieldOptions,
} from './field';
import { getCachedBackground, preloadBackground, type BackgroundPresetName } from './video';

export {
  defineAsciifyBackground,
  defineAsciifyField,
  preloadBackground,
  type AsciifyBackgroundElement,
  type AsciifyFieldElement,
  type BackgroundPresetName,
};

export type AsciiBackgroundPresetInput = BackgroundPreset | BackgroundPresetName;

/** Options accepted by `<ascii-background>` via `.options` property or attributes. */
export interface AsciiBackgroundElementOptions extends Omit<BackgroundOptions, 'preset'> {
  preset: AsciiBackgroundPresetInput;
  onHandle?: (handle: BackgroundHandle | null) => void;
  onError?: (error: Error) => void;
  time?: number;
  frame?: number;
  fps?: number;
  seed?: number;
  allowSoftware?: boolean;
  preserveDrawingBuffer?: boolean;
}

/** Options accepted by `<ascii-field>` via `.options` property or attributes. */
export interface AsciiFieldElementOptions extends GlyphFieldOptions {
  palette?: BackgroundOptions['palette'];
  onHandle?: (handle: GlyphField | null) => void;
}

/** Options accepted by `<ascii-hero>` via `.options` property or attributes. */
export interface AsciiHeroElementOptions extends Omit<AsciiBackgroundElementOptions, 'preset' | 'onHandle'> {
  preset?: AsciiBackgroundPresetInput;
  source?: GlyphFieldOptions['source'];
  autoClear?: boolean;
  clearSelector?: string;
  onHandle?: (handle: BackgroundHandle | GlyphField | null) => void;
}

type OptionsRecord = Record<string, unknown>;

interface ElementHandle {
  destroy(): void;
  update?(options: never): void;
}

type SeekableHandle = {
  seek?: (seconds: number) => void;
  renderFrame?: (seconds?: number) => void;
  seekable?: boolean;
  field?: { seek?: (seconds: number) => void; renderFrame?: (seconds?: number) => void } | null;
};

interface ElementController<O, H extends ElementHandle> {
  readonly handle: H | null;
  update(next: Partial<O> | O): void;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
  destroy(): void;
}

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

function createElementBinding<O, H extends ElementHandle, E extends HTMLElement = HTMLElement>(
  mount: (element: E, options: O) => H,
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

function resolveClearOption(host: HTMLElement, clearVal: unknown): unknown {
  if (typeof clearVal === 'string') {
    const sel = clearVal.trim();
    if (!sel) return false;
    if (typeof host.querySelector === 'function') {
      return host.querySelector(sel) ?? false;
    }
    return false;
  }
  return clearVal;
}

function translateHeroToFieldOptions(
  params: AsciiHeroElementOptions,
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

function mountBgElementController(
  el: HTMLElement,
  options: AsciiBackgroundElementOptions,
  onReady: (handle: BackgroundHandle) => void,
): ElementController<AsciiBackgroundElementOptions, BackgroundHandle> {
  let current: AsciiBackgroundElementOptions = { ...options };
  let resolvedPreset: BackgroundPreset | null = null;
  let lastPresetInput: AsciiBackgroundPresetInput | undefined;
  let loadSeq = 0;
  let destroyed = false;

  const binding = createElementBinding<BackgroundOptions, BackgroundHandle, HTMLElement>(
    (node, opts) => background(node, opts),
    next => {
      current.onHandle?.(next);
      if (next && !destroyed) onReady(next);
    },
  );

  const buildBgOpts = (preset: BackgroundPreset): BackgroundOptions => {
    const { preset: _p, onHandle: _h, onError: _e, ...rest } = current;
    const out: OptionsRecord = { ...(rest as OptionsRecord), preset };
    if (typeof out.clear === 'string') out.clear = resolveClearOption(el, out.clear);
    return out as unknown as BackgroundOptions;
  };

  const commit = (preset: BackgroundPreset) => {
    if (destroyed) return;
    resolvedPreset = preset;
    binding.set(buildBgOpts(preset));
    binding.attach(el);
  };

  const syncPreset = () => {
    if (destroyed) return;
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
          console.warn(`[asciify-engine/elements] Failed to load background preset "${presetInput}": ${error.message}`);
        }
      },
    );
  };

  syncPreset();

  return {
    get handle() {
      return binding.handle;
    },
    update(next) {
      if (destroyed || !next) return;
      current = { ...current, ...next };
      syncPreset();
    },
    seek(seconds: number) {
      if (destroyed) return;
      syncSeekable(binding.handle, seconds);
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      invokeRenderFrame(binding.handle, seconds);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      loadSeq++;
      binding.detach();
    },
  };
}

function mountFieldElementController(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: AsciiFieldElementOptions,
  onReady: (handle: GlyphField) => void,
): ElementController<AsciiFieldElementOptions, GlyphField> {
  let current: AsciiFieldElementOptions = { ...options };
  let destroyed = false;

  const binding = createElementBinding<GlyphFieldOptions, GlyphField, HTMLCanvasElement>(
    mountGlyphField,
    next => {
      current.onHandle?.(next);
      if (next && !destroyed) onReady(next);
    },
  );

  const normalizeOpts = (opts: AsciiFieldElementOptions): GlyphFieldOptions => {
    const { onHandle: _h, palette, ...rest } = opts;
    const out: OptionsRecord = { ...(rest as OptionsRecord) };
    if (palette !== undefined && out.ramp === undefined && out.ink === undefined) {
      const { ramp, ink } = resolveHeroPalette(palette);
      if (ramp) out.ramp = ramp;
      if (ink !== undefined) out.ink = ink;
    }
    if (typeof out.clear === 'string') out.clear = resolveClearOption(host, out.clear);
    return out as GlyphFieldOptions;
  };

  binding.set(normalizeOpts(current));
  binding.attach(canvas);

  return {
    get handle() {
      return binding.handle;
    },
    update(next) {
      if (destroyed || !next) return;
      current = { ...current, ...next };
      binding.set(normalizeOpts(current));
    },
    seek(seconds: number) {
      if (destroyed) return;
      syncSeekable(binding.handle, seconds);
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      invokeRenderFrame(binding.handle, seconds);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      binding.detach();
    },
  };
}

function mountHeroElementController(
  el: HTMLElement,
  options: AsciiHeroElementOptions,
  onReady: (handle: BackgroundHandle | GlyphField) => void,
): ElementController<AsciiHeroElementOptions, BackgroundHandle | GlyphField> {
  let current: AsciiHeroElementOptions = { ...options };
  let bgCtrl: ElementController<AsciiBackgroundElementOptions, BackgroundHandle> | null = null;
  let fieldCtrl: ElementController<AsciiFieldElementOptions, GlyphField> | null = null;
  let ownedCanvas: HTMLCanvasElement | null = null;
  let mode: 'preset' | 'source' | null = null;
  let destroyed = false;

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

  const resolveClear = (opts: AsciiHeroElementOptions): unknown => {
    if (opts.clear !== undefined) return resolveClearOption(el, opts.clear);
    if (opts.autoClear === false) return false;
    return detectHeroForeground(el, opts.clearSelector) ?? false;
  };

  const sync = () => {
    if (destroyed) return;
    const clearTarget = resolveClear(current);
    const nextMode: 'preset' | 'source' = current.source ? 'source' : 'preset';

    if (mode !== null && mode !== nextMode) {
      teardownActive();
    }

    if (nextMode === 'source') {
      const fieldOpts: AsciiFieldElementOptions = {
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
        if (!fieldCtrl) fieldCtrl = mountFieldElementController(ownedCanvas, el, fieldOpts, onReady);
        else fieldCtrl.update(fieldOpts);
      }
      mode = 'source';
      return;
    }

    const { source: _s, autoClear: _a, clearSelector: _cs, ...bgRest } = current;
    const bgOpts: AsciiBackgroundElementOptions = {
      ...bgRest,
      preset: current.preset ?? 'halo',
      clear: clearTarget as BackgroundOptions['clear'],
      onHandle: current.onHandle as ((h: BackgroundHandle | null) => void) | undefined,
    };
    if (!bgCtrl) bgCtrl = mountBgElementController(el, bgOpts, onReady);
    else bgCtrl.update(bgOpts);
    mode = 'preset';
  };

  sync();

  return {
    get handle() {
      return mode === 'source' ? (fieldCtrl?.handle ?? null) : (bgCtrl?.handle ?? null);
    },
    update(next) {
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
      teardownActive();
      if (el.style) {
        writeInlineStyle(el.style, 'position', prevStyle.position);
        writeInlineStyle(el.style, 'isolation', prevStyle.isolation);
        writeInlineStyle(el.style, 'overflow', prevStyle.overflow);
      }
    },
  };
}

// ─── Observed Attributes & Attribute Parsing ─────────────────────────────────

const NUMERIC_ATTRS = new Set([
  'speed', 'cellSize', 'cellAspect', 'dotScale', 'markAngle', 'fontWeight', 'glyphScale',
  'frame', 'fps', 'time', 'seed', 'opacity', 'dither', 'clearPadding', 'clearSoftness',
  'clearStrength', 'brightness', 'contrast', 'gamma', 'saturation', 'vignette', 'drift',
  'scale', 'maxPixelRatio', 'shade', 'backdrop',
]);

const BOOLEAN_ATTRS = new Set([
  'autoClear', 'allowSoftware', 'preserveDrawingBuffer', 'depth', 'invert',
  'reducedMotion', 'respectReducedMotion', 'lazy', 'live', 'worker',
  'cpuFallback', 'globalLook', 'calibrateCharset',
]);

const BOOL_OR_STRING_ATTRS = new Set(['hover', 'cursor', 'click', 'tap']);

const JSON_OBJECT_OR_ARRAY_ATTRS = new Set(['hoverOptions', 'clickOptions', 'post', 'look', 'ramp']);

export const BG_OBSERVED_ATTRIBUTES = [
  'preset', 'finish', 'surface', 'palette', 'color', 'ink', 'accent', 'hover', 'cursor',
  'hover-options', 'click', 'tap', 'click-options', 'post', 'audio', 'look', 'mark', 'texture',
  'charset', 'clear', 'clear-padding', 'clear-softness', 'clear-strength', 'cpu-fallback',
  'global-look', 'speed', 'cell-size', 'opacity', 'dither', 'depth', 'scope', 'sample',
  'glyph-order', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette',
  'frame', 'fps', 'time', 'seed', 'allow-software', 'preserve-drawing-buffer',
  'reduced-motion', 'lazy', 'poster', 'text',
] as const;

export const HERO_OBSERVED_ATTRIBUTES = [
  ...BG_OBSERVED_ATTRIBUTES,
  'source', 'src', 'auto-clear', 'clear-selector',
] as const;

export const FIELD_OBSERVED_ATTRIBUTES = [
  'source', 'src', 'scene', 'finish', 'surface', 'palette', 'ramp', 'color', 'ink', 'highlight',
  'background', 'hover', 'hover-options', 'click', 'tap', 'click-options', 'post', 'mark',
  'charset', 'speed', 'cell-size', 'cell-aspect', 'dot-scale', 'mark-angle', 'font',
  'font-weight', 'glyph-scale', 'clear', 'depth', 'scope', 'sample', 'glyph-order',
  'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'frame', 'fps',
  'time', 'seed', 'allow-software', 'preserve-drawing-buffer', 'calibrate-charset',
  'respect-reduced-motion', 'max-pixel-ratio', 'label', 'fit', 'drift', 'scale', 'live', 'worker',
] as const;

const camelCase = (attr: string) => attr.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());

/**
 * Parses a kebab-case HTML attribute name & string value into a typed Asciify option key/value pair.
 * Handles numbers, booleans, boolean-or-string unions, JSON objects/arrays (`hover-options`, `click-options`,
 * `post`, `look`, `ramp`, `palette`, `audio`, `clear`), and CSS selector strings.
 */
export function parseElementAttribute(attrName: string, raw: string | null): { key: string; value: unknown } {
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
  if (key === 'audio') {
    if (trimmed === 'false') return { key, value: false };
    if (trimmed === '' || trimmed === 'true') return { key, value: true };
    if (/^\{/.test(trimmed)) {
      try {
        return { key, value: JSON.parse(trimmed) };
      } catch {
        return { key, value: undefined };
      }
    }
    return { key, value: raw };
  }
  if (key === 'clear') {
    if (trimmed === 'false') return { key, value: false };
    if (/^[\[{]/.test(trimmed)) {
      try {
        return { key, value: JSON.parse(trimmed) };
      } catch {
        return { key, value: undefined };
      }
    }
    return { key, value: raw };
  }
  if (key === 'palette') {
    if (/^[\[{]/.test(trimmed)) {
      try {
        return { key, value: JSON.parse(trimmed) };
      } catch {
        return { key, value: raw };
      }
    }
    return { key, value: raw };
  }
  if (JSON_OBJECT_OR_ARRAY_ATTRS.has(key)) {
    if (/^[\[{]/.test(trimmed)) {
      try {
        return { key, value: JSON.parse(trimmed) };
      } catch {
        return { key, value: undefined };
      }
    }
    return { key, value: undefined };
  }
  return { key, value: raw };
}

// ─── Element Interfaces & Live Properties ────────────────────────────────────

export interface AsciiBackgroundElement extends HTMLElement {
  preset: AsciiBackgroundPresetInput;
  finish: BackgroundOptions['finish'];
  surface: BackgroundOptions['surface'];
  palette: BackgroundOptions['palette'];
  color: BackgroundOptions['color'];
  ink: string | undefined;
  accent: string | undefined;
  hover: BackgroundOptions['hover'];
  cursor: BackgroundOptions['cursor'];
  hoverOptions: BackgroundOptions['hoverOptions'];
  tap: BackgroundOptions['click'];
  /** JS property setter for the `click` impulse (distinct from native `HTMLElement.prototype.click()`). */
  clickEffect: BackgroundOptions['click'];
  clickOptions: BackgroundOptions['clickOptions'];
  post: BackgroundOptions['post'];
  audio: BackgroundOptions['audio'];
  look: BackgroundOptions['look'];
  mark: BackgroundOptions['mark'];
  texture: BackgroundOptions['texture'];
  charset: BackgroundOptions['charset'];
  clear: BackgroundOptions['clear'] | string;
  clearPadding: number | undefined;
  clearSoftness: number | undefined;
  clearStrength: number | undefined;
  cpuFallback: boolean | undefined;
  globalLook: boolean | undefined;
  speed: number | undefined;
  cellSize: number | undefined;
  opacity: number | undefined;
  dither: number | undefined;
  depth: boolean | undefined;
  scope: BackgroundOptions['scope'];
  sample: BackgroundOptions['sample'];
  glyphOrder: BackgroundOptions['glyphOrder'];
  brightness: number | undefined;
  contrast: number | undefined;
  gamma: number | undefined;
  invert: boolean | undefined;
  saturation: number | undefined;
  vignette: number | undefined;
  frame: number | undefined;
  fps: number | undefined;
  time: number | undefined;
  seed: number | undefined;
  allowSoftware: boolean | undefined;
  preserveDrawingBuffer: boolean | undefined;
  reducedMotion: boolean | undefined;
  lazy: boolean | undefined;
  poster: string | undefined;
  text: string | undefined;
  options: Partial<AsciiBackgroundElementOptions> | null;
  readonly handle: BackgroundHandle | null;
  /** Resolves with the mounted `BackgroundHandle` once ready (or `null` if disconnected before mounting). */
  readonly ready: Promise<BackgroundHandle | null>;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

export interface AsciiHeroElement extends Omit<AsciiBackgroundElement, 'handle' | 'options' | 'ready'> {
  source: GlyphFieldOptions['source'];
  autoClear: boolean | undefined;
  clearSelector: string | undefined;
  options: Partial<AsciiHeroElementOptions> | null;
  readonly handle: BackgroundHandle | GlyphField | null;
  /** Resolves with the mounted handle once ready (or `null` if disconnected before mounting). */
  readonly ready: Promise<BackgroundHandle | GlyphField | null>;
}

export interface AsciiFieldElement extends HTMLElement {
  source: GlyphFieldOptions['source'];
  scene: GlyphFieldOptions['scene'];
  finish: GlyphFieldOptions['finish'];
  surface: GlyphFieldOptions['surface'];
  palette: BackgroundOptions['palette'];
  ramp: GlyphFieldOptions['ramp'];
  color: GlyphFieldOptions['color'];
  ink: string | undefined;
  highlight: string | undefined;
  background: string | undefined;
  hover: GlyphFieldOptions['hover'];
  hoverOptions: GlyphFieldOptions['hoverOptions'];
  tap: GlyphFieldOptions['click'];
  /** JS property setter for the `click` impulse (distinct from native `HTMLElement.prototype.click()`). */
  clickEffect: GlyphFieldOptions['click'];
  clickOptions: GlyphFieldOptions['clickOptions'];
  post: GlyphFieldOptions['post'];
  mark: GlyphFieldOptions['mark'];
  charset: GlyphFieldOptions['charset'];
  speed: number | undefined;
  cellSize: number | undefined;
  cellAspect: number | undefined;
  dotScale: number | undefined;
  markAngle: number | undefined;
  font: string | undefined;
  fontWeight: number | undefined;
  glyphScale: number | undefined;
  clear: GlyphFieldOptions['clear'] | string;
  depth: boolean | undefined;
  scope: GlyphFieldOptions['scope'];
  sample: GlyphFieldOptions['sample'];
  glyphOrder: GlyphFieldOptions['glyphOrder'];
  brightness: number | undefined;
  contrast: number | undefined;
  gamma: number | undefined;
  invert: boolean | undefined;
  saturation: number | undefined;
  vignette: number | undefined;
  frame: number | undefined;
  fps: number | undefined;
  time: number | undefined;
  seed: number | undefined;
  allowSoftware: boolean | undefined;
  preserveDrawingBuffer: boolean | undefined;
  calibrateCharset: boolean | undefined;
  respectReducedMotion: boolean | undefined;
  maxPixelRatio: number | undefined;
  label: string | undefined;
  fit: GlyphFieldOptions['fit'];
  drift: number | undefined;
  scale: number | undefined;
  live: boolean | undefined;
  worker: boolean | undefined;
  options: Partial<AsciiFieldElementOptions> | null;
  readonly handle: GlyphField | null;
  readonly canvas: HTMLCanvasElement | null;
  /** Resolves with the mounted `GlyphField` once ready (or `null` if disconnected before mounting). */
  readonly ready: Promise<GlyphField | null>;
  seek(seconds: number): void;
  renderFrame(seconds?: number): void;
}

function installLiveProps(
  proto: object,
  propKeys: readonly string[],
  read: (el: any, key: string) => unknown,
  write: (el: any, key: string, val: unknown) => void,
) {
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
  'hoverOptions', 'clickEffect', 'tap', 'clickOptions', 'post', 'audio', 'look', 'mark',
  'texture', 'charset', 'clear', 'clearPadding', 'clearSoftness', 'clearStrength',
  'cpuFallback', 'globalLook', 'speed', 'cellSize', 'opacity', 'dither', 'depth',
  'scope', 'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert',
  'saturation', 'vignette', 'frame', 'fps', 'time', 'seed', 'allowSoftware',
  'preserveDrawingBuffer', 'reducedMotion', 'lazy', 'poster', 'text',
] as const;

const HERO_LIVE_PROPS = [...BG_LIVE_PROPS, 'source', 'autoClear', 'clearSelector'] as const;

const FIELD_LIVE_PROPS = [
  'source', 'scene', 'finish', 'surface', 'palette', 'ramp', 'color', 'ink', 'highlight',
  'background', 'hover', 'hoverOptions', 'clickEffect', 'tap', 'clickOptions', 'post',
  'mark', 'charset', 'speed', 'cellSize', 'cellAspect', 'dotScale', 'markAngle', 'font',
  'fontWeight', 'glyphScale', 'clear', 'depth', 'scope', 'sample', 'glyphOrder',
  'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'frame', 'fps',
  'time', 'seed', 'allowSoftware', 'preserveDrawingBuffer', 'calibrateCharset',
  'respectReducedMotion', 'maxPixelRatio', 'label', 'fit', 'drift', 'scale', 'live', 'worker',
] as const;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  settled: boolean;
}

function createDeferred<T>(): Deferred<T> {
  let resolveFn!: (value: T) => void;
  const deferred: Deferred<T> = {
    promise: null as unknown as Promise<T>,
    resolve: (value: T) => {
      if (deferred.settled) return;
      deferred.settled = true;
      resolveFn(value);
    },
    settled: false,
  };
  deferred.promise = new Promise<T>(r => {
    resolveFn = r;
  });
  return deferred;
}

function dispatchReadyEvent(el: HTMLElement, handle: unknown): void {
  if (typeof el.dispatchEvent !== 'function') return;
  const detail = { handle };
  const event = typeof CustomEvent === 'function'
    ? new CustomEvent('asciify-ready', { bubbles: true, composed: true, detail })
    : ({ type: 'asciify-ready', bubbles: true, composed: true, detail } as unknown as Event);
  el.dispatchEvent(event);
}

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
      #extra: Partial<AsciiBackgroundElementOptions> | null = null;
      #ctrl: ElementController<AsciiBackgroundElementOptions, BackgroundHandle> | null = null;
      #ready: Deferred<BackgroundHandle | null> = createDeferred();
      #prevDisplay = '';

      get handle(): BackgroundHandle | null {
        return this.#ctrl?.handle ?? null;
      }
      get ready(): Promise<BackgroundHandle | null> {
        return this.#ready.promise;
      }
      get options(): Partial<AsciiBackgroundElementOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiBackgroundElementOptions> | null) {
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
        this.#ready.resolve(null);
        this.#ready = createDeferred();
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiBackgroundElementOptions {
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
        return merged as unknown as AsciiBackgroundElementOptions;
      }

      #mount() {
        if (this.#ctrl) return;
        this.#ctrl = mountBgElementController(this, this.#merged(), handle => {
          this.#ready.resolve(handle);
          dispatchReadyEvent(this, handle);
        });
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
      #extra: Partial<AsciiHeroElementOptions> | null = null;
      #ctrl: ElementController<AsciiHeroElementOptions, BackgroundHandle | GlyphField> | null = null;
      #ready: Deferred<BackgroundHandle | GlyphField | null> = createDeferred();
      #prevDisplay = '';

      get handle(): BackgroundHandle | GlyphField | null {
        return this.#ctrl?.handle ?? null;
      }
      get ready(): Promise<BackgroundHandle | GlyphField | null> {
        return this.#ready.promise;
      }
      get options(): Partial<AsciiHeroElementOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiHeroElementOptions> | null) {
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
        this.#ready.resolve(null);
        this.#ready = createDeferred();
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiHeroElementOptions {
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
        return merged as unknown as AsciiHeroElementOptions;
      }

      #mount() {
        if (this.#ctrl) return;
        this.#ctrl = mountHeroElementController(this, this.#merged(), handle => {
          this.#ready.resolve(handle);
          dispatchReadyEvent(this, handle);
        });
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
      #extra: Partial<AsciiFieldElementOptions> | null = null;
      #ctrl: ElementController<AsciiFieldElementOptions, GlyphField> | null = null;
      #canvas: HTMLCanvasElement | null = null;
      #ready: Deferred<GlyphField | null> = createDeferred();
      #prevDisplay = '';
      #prevPosition = '';

      get handle(): GlyphField | null {
        return this.#ctrl?.handle ?? null;
      }
      get ready(): Promise<GlyphField | null> {
        return this.#ready.promise;
      }
      get canvas(): HTMLCanvasElement | null {
        return this.#canvas;
      }
      get options(): Partial<AsciiFieldElementOptions> | null {
        return this.#extra;
      }
      set options(val: Partial<AsciiFieldElementOptions> | null) {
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
        this.#ready.resolve(null);
        this.#ready = createDeferred();
        writeInlineStyle(this.style, 'display', this.#prevDisplay);
        writeInlineStyle(this.style, 'position', this.#prevPosition);
      }

      seek(seconds: number) {
        this.#ctrl?.seek(seconds);
      }

      renderFrame(seconds?: number) {
        this.#ctrl?.renderFrame(seconds);
      }

      #merged(clearedKeys?: readonly string[]): AsciiFieldElementOptions {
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
        return merged as unknown as AsciiFieldElementOptions;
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
        this.#ctrl = mountFieldElementController(canvas, this, this.#merged(), handle => {
          this.#ready.resolve(handle);
          dispatchReadyEvent(this, handle);
        });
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
