/**
 * asciify-engine/astro: zero-dependency Astro 4/5/6 integration — typed SSR frontmatter attribute helpers,
 * automatic View Transitions (`<ClientRouter />` / `<ViewTransitions />`) hydration & teardown, `transition:persist`
 * preservation, and View-Transitions-safe imperative mounts.
 *
 * - SSR-safe typed `.astro` frontmatter helpers: `astroBackgroundAttrs`, `astroHeroAttrs`, `astroFieldAttrs`
 * - Zero-leak View Transitions lifecycle: `initAsciifyAstro`, `hydrateAsciifyAstro`, `onAstroPageLoad`, `isAstroPersisted`
 * - Imperative swap-safe mounts: `mountAstroBackground`, `mountAstroHero`, `mountAstroField`, `mountAsciifyAstro`
 * - Direct access to idempotent Custom Elements (`registerAsciifyElements`) and `preloadBackground`
 *
 * Zero runtime or peer dependencies, zero Astro package imports, and zero work at import time (100% SSR safe).
 */
import {
  createAsciiBackgroundController,
  createAsciiFieldController,
  createAsciiHeroController,
  createAsciifyBinding,
  createAsciifyController,
  preloadBackground,
  type AsciiBackgroundControllerOptions,
  type AsciiBackgroundPresetInput,
  type AsciiFieldControllerOptions,
  type AsciiHeroControllerOptions,
  type AsciifyController,
  type AsciifyHandle,
  type AsciifyMount,
  type BackgroundPresetName,
} from './angular';
import {
  registerAsciifyElements,
  type AsciiBackgroundElement,
  type AsciiFieldElement,
  type AsciiHeroElement,
} from './elements';
import {
  resolveShaderPalette,
  type BackgroundHandle,
  type BackgroundOptions,
  type BackgroundPreset,
} from './backgrounds';
import type { FieldHover, FieldTap, GlyphField, GlyphFieldOptions } from './field';

export {
  createAsciifyBinding,
  preloadBackground,
  registerAsciifyElements,
  type AsciiBackgroundControllerOptions,
  type AsciiBackgroundElement,
  type AsciiBackgroundPresetInput,
  type AsciiFieldControllerOptions,
  type AsciiFieldElement,
  type AsciiHeroControllerOptions,
  type AsciiHeroElement,
  type AsciifyController,
  type AsciifyHandle,
  type AsciifyMount,
  type BackgroundPresetName,
};

type OptionsRecord = Record<string, unknown>;

// ─── Typed SSR Frontmatter Attribute Helpers ─────────────────────────────────

/**
 * JSON-serializable options for `astroBackgroundAttrs()` in `.astro` server frontmatter.
 * Accepts any built-in `BackgroundPresetName` or a custom preset key registered via `initAsciifyAstro({ presets })`.
 */
export interface AstroBackgroundAttrsOptions
  extends Omit<AsciiBackgroundControllerOptions, 'preset' | 'onHandle' | 'onError'> {
  /** Built-in preset name (`'halo'`, `'shaderArcs'`, …) or custom preset key registered via `initAsciifyAstro({ presets })`. */
  preset: BackgroundPresetName | (string & {});
}

/**
 * JSON-serializable options for `astroHeroAttrs()` in `.astro` server frontmatter.
 * Accepts any built-in `BackgroundPresetName`, a custom preset key, or a media URL `source`.
 */
export interface AstroHeroAttrsOptions
  extends Omit<AsciiHeroControllerOptions, 'preset' | 'source' | 'onHandle' | 'onError'> {
  /** Built-in preset name (`'halo'`, `'shaderArcs'`, …) or custom preset key registered via `initAsciifyAstro({ presets })`. Default `'halo'`. */
  preset?: BackgroundPresetName | (string & {});
  /** Optional media / image / video URL string for source-driven heroes. */
  source?: string;
}

/**
 * JSON-serializable options for `astroFieldAttrs()` in `.astro` server frontmatter.
 * Covers every JSON-serializable `GlyphFieldOptions` property with full TypeScript autocomplete.
 */
export interface AstroFieldAttrsOptions
  extends Omit<
    AsciiFieldControllerOptions,
    'source' | 'onHandle' | 'onError' | 'onClick' | 'onHover' | 'interactionTarget' | 'clear' | 'effects' | 'hover' | 'click' | 'tap'
  > {
  /** Optional image or video URL string. Omit to render a generated `scene`. */
  source?: string | null;
  /** Serializable pointer hover mode (`'fluid'`, `'lantern'`, `'trail'`, `'loupe'`, `'reveal'`, `'liquid-glass'`, `'gold-burnish'`, `'studio-light'`, `'silk-fold'`, `'gravity'`, `'ripple'`, `'scatter'`, `'none'`, or boolean). */
  hover?: boolean | FieldHover;
  /** Alias for `hover`. */
  cursor?: boolean | FieldHover;
  /** Serializable click / tap response (`'surface'`, `'depth'`, `'ring'`, `'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`, `'none'`, or boolean). */
  click?: boolean | FieldTap;
  /** Alias for `click`. */
  tap?: boolean | FieldTap;
  /** Optional named shader palette, CSS color, or hex ramp stops resolved into `ramp` / `ink` on hydration. */
  palette?: BackgroundOptions['palette'];
  /** Optional JSON-serializable clear zone (`false` or fractional zone box). */
  clear?: false | { x?: number; y?: number; width?: number; height?: number; feather?: number; shape?: 'ellipse' | 'rect'; pointer?: number };
  /** Optional canvas opacity (`0`–`1`). */
  opacity?: number;
  /** Optional ordered dither amount (`0`–`1`). */
  dither?: number;
}

const HERO_BASE_STYLE = 'position:relative;isolation:isolate;overflow:hidden;';

function sanitizeForJson(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null) return null;
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean') return value;
  if (kind === 'number') return Number.isFinite(value) ? value : undefined;
  if (kind === 'undefined' || kind === 'function' || kind === 'symbol' || kind === 'bigint') {
    return undefined;
  }
  if (kind !== 'object') return undefined;

  const obj = value as object;
  if ('nodeType' in obj) return undefined;
  if (seen.has(obj)) return undefined;
  seen.add(obj);

  try {
    if (Array.isArray(obj)) {
      const out: unknown[] = [];
      for (const item of obj) {
        const clean = sanitizeForJson(item, seen);
        if (clean !== undefined) out.push(clean);
      }
      return out;
    }

    const entries = Object.entries(obj as OptionsRecord);
    const out: OptionsRecord = {};
    let kept = 0;
    for (const [key, val] of entries) {
      const clean = sanitizeForJson(val, seen);
      if (clean !== undefined) {
        out[key] = clean;
        kept++;
      }
    }
    if (kept === 0 && entries.length > 0) return undefined;
    return out;
  } finally {
    seen.delete(obj);
  }
}

function serializeAstroOptions(options: OptionsRecord): string | undefined {
  const clean = sanitizeForJson(options);
  if (!clean || typeof clean !== 'object' || Array.isArray(clean)) return undefined;
  if (Object.keys(clean).length === 0) return undefined;
  try {
    return JSON.stringify(clean);
  } catch {
    return undefined;
  }
}

/**
 * Generates SSR-safe HTML data attributes for an Astro background container.
 * Spread directly in `.astro` templates: `<div {...astroBackgroundAttrs({ preset: 'shaderArcs', finish: 'hybrid' })} />`.
 */
export function astroBackgroundAttrs(options: AstroBackgroundAttrsOptions): Record<string, string> {
  const { preset, ...rest } = (options ?? {}) as unknown as OptionsRecord;
  const presetName = typeof preset === 'string' && preset.trim() ? preset.trim() : 'halo';
  const attrs: Record<string, string> = {
    'data-ascii-background': presetName,
  };
  const serialized = serializeAstroOptions(rest);
  if (serialized) attrs['data-ascii-options'] = serialized;
  return attrs;
}

/**
 * Generates SSR-safe HTML data attributes and stacking-context styles for an Astro ASCII hero section.
 * Spread directly in `.astro` templates: `<section {...astroHeroAttrs({ preset: 'halo', finish: 'silk' })} class="min-h-screen">...</section>`.
 */
export function astroHeroAttrs(options: AstroHeroAttrsOptions = {}): Record<string, string> {
  const { preset, ...rest } = (options ?? {}) as unknown as OptionsRecord;
  const presetName = typeof preset === 'string' && preset.trim() ? preset.trim() : 'halo';
  const attrs: Record<string, string> = {
    'data-ascii-hero': presetName,
  };
  const serialized = serializeAstroOptions(rest);
  if (serialized) attrs['data-ascii-options'] = serialized;
  attrs.style = HERO_BASE_STYLE;
  return attrs;
}

/**
 * Generates SSR-safe HTML data attributes for an Astro GPU `GlyphField` (`<canvas>` or container `<div>`).
 * Spread directly in `.astro` templates: `<canvas {...astroFieldAttrs({ scene: 'swell', finish: 'mercury' })} />`.
 */
export function astroFieldAttrs(options: AstroFieldAttrsOptions = {}): Record<string, string> {
  const attrs: Record<string, string> = {
    'data-ascii-field': '',
  };
  const serialized = serializeAstroOptions((options ?? {}) as unknown as OptionsRecord);
  if (serialized) attrs['data-ascii-options'] = serialized;
  return attrs;
}

/**
 * Generates SSR-safe HTML data attributes for declarative Astro hydration of any kit component
 * (`odometer`, `decode`, `voiceOrb`, `wrappedField`, …) paired with `initAsciifyAstro({ components })`
 * or `hydrateAsciifyAstro(root, { components })`.
 * Spread directly in `.astro` templates: `<span {...astroComponentAttrs('odometer', { value: 4200 })} />`.
 */
export function astroComponentAttrs(
  name: string,
  options?: Record<string, unknown>,
): Record<string, string> {
  const componentName = typeof name === 'string' && name.trim() ? name.trim() : '';
  const attrs: Record<string, string> = {
    'data-ascii-component': componentName,
  };
  if (options) {
    const serialized = serializeAstroOptions(options);
    if (serialized) attrs['data-ascii-options'] = serialized;
  }
  return attrs;
}

// ─── View Transitions Persistence & Attribute Parsing ────────────────────────

/**
 * Returns `true` when `el` (or any ancestor) carries Astro's `transition:persist` marker
 * (`data-astro-transition-persist`), meaning Astro will preserve the element across page swaps.
 */
export function isAstroPersisted(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-astro-transition-persist')) {
    return true;
  }
  if (typeof el.closest === 'function') {
    return Boolean(el.closest('[data-astro-transition-persist]'));
  }
  let parent = (el as { parentElement?: Element | null; parentNode?: unknown }).parentElement
    ?? ((el as { parentNode?: unknown }).parentNode as Element | null | undefined);
  while (parent && typeof parent === 'object') {
    if (typeof parent.hasAttribute === 'function' && parent.hasAttribute('data-astro-transition-persist')) {
      return true;
    }
    parent = (parent as { parentElement?: Element | null; parentNode?: unknown }).parentElement
      ?? ((parent as { parentNode?: unknown }).parentNode as Element | null | undefined);
  }
  return false;
}

const ASTRO_NUMERIC_ATTRS = new Set([
  'speed', 'cellSize', 'cellAspect', 'dotScale', 'markAngle', 'fontWeight', 'glyphScale',
  'frame', 'fps', 'time', 'seed', 'opacity', 'dither', 'clearPadding', 'clearSoftness',
  'clearStrength', 'brightness', 'contrast', 'gamma', 'saturation', 'vignette', 'drift',
  'scale', 'shade', 'backdrop', 'maxPixelRatio',
]);

const ASTRO_BOOLEAN_ATTRS = new Set([
  'autoClear', 'allowSoftware', 'preserveDrawingBuffer', 'depth', 'invert',
  'reducedMotion', 'respectReducedMotion', 'lazy', 'live', 'worker',
  'cpuFallback', 'globalLook', 'calibrateCharset',
]);

const ASTRO_BOOL_OR_STRING_ATTRS = new Set(['hover', 'cursor', 'click', 'tap']);

const ASTRO_JSON_ATTRS = new Set(['palette', 'post', 'hoverOptions', 'clickOptions', 'look', 'ramp', 'levels']);

const ASTRO_DATA_ATTRS = [
  'finish', 'surface', 'palette', 'ramp', 'color', 'ink', 'accent', 'highlight', 'background',
  'mark', 'texture', 'charset', 'hover', 'cursor', 'click', 'tap', 'speed', 'cell-size',
  'cell-aspect', 'dot-scale', 'mark-angle', 'font', 'font-weight', 'glyph-scale', 'opacity',
  'dither', 'depth', 'clear', 'clear-padding', 'clear-softness', 'clear-strength', 'cpu-fallback',
  'global-look', 'audio', 'look', 'levels', 'blend', 'shade', 'backdrop', 'calibrate-charset',
  'respect-reduced-motion', 'max-pixel-ratio', 'frame', 'fps', 'time', 'seed', 'allow-software',
  'preserve-drawing-buffer', 'auto-clear', 'clear-selector', 'scene', 'source', 'src',
  'reduced-motion', 'lazy', 'poster', 'text', 'scope', 'sample', 'glyph-order', 'brightness',
  'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'drift', 'scale', 'fit', 'label',
  'live', 'worker', 'post', 'hover-options', 'click-options',
] as const;

const camelCaseAttr = (name: string) => name.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());

function parseConvenienceValue(key: string, raw: string): unknown {
  const trimmed = raw.trim();
  if (ASTRO_NUMERIC_ATTRS.has(key)) {
    if (trimmed === '') return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  }
  if (ASTRO_BOOLEAN_ATTRS.has(key)) {
    if (trimmed === '' || trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    return Boolean(trimmed);
  }
  if (ASTRO_BOOL_OR_STRING_ATTRS.has(key)) {
    if (trimmed === '' || trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    return raw;
  }
  if (key === 'audio') {
    if (trimmed === 'false') return false;
    if (trimmed === '' || trimmed === 'true') return true;
    if (/^\{/.test(trimmed)) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return undefined;
      }
    }
    return raw;
  }
  if (key === 'clear') {
    if (trimmed === 'false') return false;
    if (/^[\[{]/.test(trimmed)) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return undefined;
      }
    }
    return raw;
  }
  if (ASTRO_JSON_ATTRS.has(key)) {
    if (/^[\[{]/.test(trimmed)) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return key === 'palette' || key === 'levels' ? raw : undefined;
      }
    }
    return key === 'palette' || key === 'levels' ? raw : undefined;
  }
  return raw;
}

function parseElementAstroOptions(
  el: HTMLElement,
  onError?: (error: Error, element: HTMLElement) => void,
  skipBackgroundAttr = false,
): OptionsRecord {
  const out: OptionsRecord = {};

  if (typeof el.getAttribute === 'function') {
    const rawJson = el.getAttribute('data-ascii-options');
    if (rawJson !== null && rawJson.trim() !== '') {
      try {
        const parsed: unknown = JSON.parse(rawJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.assign(out, parsed as OptionsRecord);
        } else {
          onError?.(new Error('Invalid data-ascii-options JSON: expected an object'), el);
        }
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error(String(err)), el);
      }
    }

    for (const suffix of ASTRO_DATA_ATTRS) {
      if (skipBackgroundAttr && suffix === 'background') continue;
      const attrName = `data-ascii-${suffix}`;
      const has = typeof el.hasAttribute === 'function'
        ? el.hasAttribute(attrName)
        : el.getAttribute(attrName) !== null;
      if (!has) continue;
      const raw = el.getAttribute(attrName);
      if (raw === null) continue;
      const key = suffix === 'src' ? 'source' : camelCaseAttr(suffix);
      const parsedVal = parseConvenienceValue(key, raw);
      if (parsedVal !== undefined) out[key] = parsedVal;
    }
  }

  return out;
}

function readInlinePosition(style: CSSStyleDeclaration | undefined): string {
  if (!style) return '';
  if (typeof style.position === 'string' && style.position.length > 0) return style.position;
  if (typeof style.getPropertyValue === 'function') return style.getPropertyValue('position') ?? '';
  return '';
}

function writeInlinePosition(style: CSSStyleDeclaration | undefined, value: string): void {
  if (!style) return;
  if (value) {
    if (typeof style.setProperty === 'function') style.setProperty('position', value);
    style.position = value;
  } else {
    if (typeof style.removeProperty === 'function') style.removeProperty('position');
    style.position = '';
  }
}

function isCanvasElement(el: HTMLElement): el is HTMLCanvasElement {
  if (typeof HTMLCanvasElement !== 'undefined' && el instanceof HTMLCanvasElement) return true;
  return typeof el.tagName === 'string' && el.tagName.toUpperCase() === 'CANVAS';
}

function isDocumentNode(value: unknown): value is Document {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { nodeType?: unknown; createElement?: unknown; addEventListener?: unknown; readyState?: unknown };
  if (candidate.nodeType === 9) return true;
  return typeof candidate.createElement === 'function' && (typeof candidate.addEventListener === 'function' || typeof candidate.readyState === 'string');
}

function collectElements(root: ParentNode, selector: string, attrName: string): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const out: HTMLElement[] = [];
  const rootEl = root as Partial<HTMLElement>;
  if (typeof rootEl.hasAttribute === 'function' && rootEl.hasAttribute(attrName)) {
    seen.add(rootEl as HTMLElement);
    out.push(rootEl as HTMLElement);
  }
  if (typeof root.querySelectorAll === 'function') {
    const matches = root.querySelectorAll(selector);
    for (let i = 0; i < matches.length; i++) {
      const node = matches[i] as HTMLElement;
      if (node && !seen.has(node)) {
        seen.add(node);
        out.push(node);
      }
    }
  }
  return out;
}

function resolveAstroPreset(
  name: string,
  presets?: Record<string, BackgroundPreset>,
): AsciiBackgroundPresetInput {
  if (presets && Object.prototype.hasOwnProperty.call(presets, name)) {
    return presets[name];
  }
  return name as BackgroundPresetName;
}

function normalizeFieldOptionsFromAstro(raw: OptionsRecord): AsciiFieldControllerOptions {
  const out: OptionsRecord = { ...raw };
  if (out.hover === undefined && out.cursor !== undefined) {
    out.hover = out.cursor === false ? 'none' : out.cursor;
  }
  delete out.cursor;

  if (out.palette !== undefined && out.ramp === undefined && out.ink === undefined) {
    const palette = out.palette;
    if (Array.isArray(palette)) {
      const stops = palette.filter((s): s is string => typeof s === 'string');
      if (stops.length >= 2) {
        out.ramp = stops;
        out.ink = stops[stops.length - 1];
      } else if (stops.length === 1) {
        out.ink = stops[0];
      }
    } else if (typeof palette === 'string') {
      const named = resolveShaderPalette(palette);
      if (named && named.length >= 2) {
        out.ramp = named;
        out.ink = named[named.length - 1];
      } else {
        out.ink = palette;
      }
    }
  }
  return out as AsciiFieldControllerOptions;
}

// ─── Global Active Element Registry & Hydration ──────────────────────────────

const ACTIVE_CONTROLLERS = new WeakMap<HTMLElement, AsciifyController<any, any>>();

/** Options passed to `hydrateAsciifyAstro()`. */
export interface AsciifyAstroHydrateOptions {
  /** Custom `defineBackground(...)` presets referenced by string key from `.astro` frontmatter attributes. */
  presets?: Record<string, BackgroundPreset>;
  /** Kit component mount functions (`odometer`, `decode`, `voiceOrb`, …) referenced by `astroComponentAttrs(name, options)`. */
  components?: Record<string, AsciifyMount<any, any, any>>;
  /** Called once an element's controller mounts with its live handle. */
  onMount?: (element: HTMLElement, handle: BackgroundHandle | GlyphField | AsciifyHandle | null) => void;
  /** Called if `data-ascii-options` parsing, preset loading, or mounting reports an error. */
  onError?: (error: Error, element: HTMLElement) => void;
}

/** Options passed to `initAsciifyAstro()`. */
export interface AsciifyAstroInitOptions extends AsciifyAstroHydrateOptions {
  /** Scope hydration to a specific `Document` or container `HTMLElement`. Default `document`. */
  root?: Document | HTMLElement;
  /** When `true`, also idempotently registers `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` Custom Elements. */
  registerElements?: boolean;
  /** Tag prefix used when `registerElements: true`. Default `'ascii'`. */
  elementPrefix?: string;
  /** Bind Astro View Transitions (`astro:page-load` and `astro:before-swap`) lifecycle hooks. Default `true`. */
  viewTransitions?: boolean;
}

/** Active hydration session returned by `hydrateAsciifyAstro()`. */
export interface AsciifyAstroSession {
  readonly count: number;
  readonly controllers: ReadonlyMap<HTMLElement, AsciifyController<any, any>>;
  destroy(): void;
}

/**
 * Hydrates all `[data-ascii-hero]`, `[data-ascii-background]`, and `[data-ascii-field]` elements within `root`
 * (default `document`). Globally tracks active mounted elements so calling it repeatedly never double-mounts
 * an already-active or `transition:persist` element. 100% SSR-safe.
 */
export function hydrateAsciifyAstro(
  root?: ParentNode,
  options?: AsciifyAstroHydrateOptions,
): AsciifyAstroSession {
  const target: ParentNode | null = root ?? (typeof document !== 'undefined' ? document : null);
  const sessionControllers = new Map<HTMLElement, AsciifyController<any, any>>();

  if (!target || (typeof target.querySelectorAll !== 'function' && typeof (target as Partial<Element>).hasAttribute !== 'function')) {
    return {
      get count() { return 0; },
      controllers: sessionControllers,
      destroy() {},
    };
  }

  const registerMounted = (
    el: HTMLElement,
    inner: AsciifyController<any, any>,
    onBeforeDestroy?: () => void,
    onAfterDestroy?: () => void,
  ): AsciifyController<any, any> => {
    let tornDown = false;
    const wrapped: AsciifyController<any, any> = {
      get handle() {
        return inner.handle;
      },
      update(next) {
        if (tornDown) return;
        inner.update(next);
      },
      seek(seconds: number) {
        if (tornDown) return;
        inner.seek(seconds);
      },
      renderFrame(seconds?: number) {
        if (tornDown) return;
        inner.renderFrame(seconds);
      },
      destroy() {
        if (tornDown) return;
        tornDown = true;
        onBeforeDestroy?.();
        if (ACTIVE_CONTROLLERS.get(el) === wrapped) {
          ACTIVE_CONTROLLERS.delete(el);
        }
        sessionControllers.delete(el);
        inner.destroy();
        onAfterDestroy?.();
      },
    };
    ACTIVE_CONTROLLERS.set(el, wrapped);
    sessionControllers.set(el, wrapped);
    return wrapped;
  };

  // 1. [data-ascii-hero]
  for (const el of collectElements(target, '[data-ascii-hero]', 'data-ascii-hero')) {
    if (ACTIVE_CONTROLLERS.has(el)) continue;
    try {
      const parsed = parseElementAstroOptions(el, options?.onError);
      const rawAttr = (el.getAttribute?.('data-ascii-hero') ?? '').trim();
      const presetName = rawAttr || (typeof parsed.preset === 'string' && parsed.preset.trim()) || 'halo';
      let tearingDown = false;
      let notified = false;
      const heroOpts: AsciiHeroControllerOptions = {
        ...(parsed as Omit<AsciiHeroControllerOptions, 'preset' | 'onHandle' | 'onError'>),
        preset: resolveAstroPreset(presetName, options?.presets),
        onHandle: handle => {
          if (tearingDown || notified) return;
          notified = true;
          options?.onMount?.(el, handle);
        },
        onError: err => options?.onError?.(err, el),
      };
      const ctrl = createAsciiHeroController(el, heroOpts);
      registerMounted(el, ctrl, () => {
        tearingDown = true;
      });
    } catch (err) {
      options?.onError?.(err instanceof Error ? err : new Error(String(err)), el);
    }
  }

  // 2. [data-ascii-background] (skip elements explicitly marked as field or hero hosts, where data-ascii-background is a color option)
  for (const el of collectElements(target, '[data-ascii-background]', 'data-ascii-background')) {
    if (ACTIVE_CONTROLLERS.has(el)) continue;
    if (typeof el.hasAttribute === 'function' && (el.hasAttribute('data-ascii-field') || el.hasAttribute('data-ascii-hero'))) continue;
    try {
      const parsed = parseElementAstroOptions(el, options?.onError, true);
      const rawAttr = (el.getAttribute?.('data-ascii-background') ?? '').trim();
      const presetName = rawAttr || (typeof parsed.preset === 'string' && parsed.preset.trim()) || 'halo';
      let tearingDown = false;
      let notified = false;
      const bgOpts: AsciiBackgroundControllerOptions = {
        ...(parsed as Omit<AsciiBackgroundControllerOptions, 'preset' | 'onHandle' | 'onError'>),
        preset: resolveAstroPreset(presetName, options?.presets),
        onHandle: handle => {
          if (tearingDown || notified) return;
          notified = true;
          options?.onMount?.(el, handle);
        },
        onError: err => options?.onError?.(err, el),
      };
      const ctrl = createAsciiBackgroundController(el, bgOpts);
      registerMounted(el, ctrl, () => {
        tearingDown = true;
      });
    } catch (err) {
      options?.onError?.(err instanceof Error ? err : new Error(String(err)), el);
    }
  }

  // 3. [data-ascii-field] (canvas directly, or full-bleed owned canvas inside a container element)
  for (const el of collectElements(target, 'canvas[data-ascii-field], [data-ascii-field]', 'data-ascii-field')) {
    if (ACTIVE_CONTROLLERS.has(el)) continue;
    let ownedCanvas: HTMLCanvasElement | null = null;
    let prevPosition: string | null = null;
    try {
      const parsed = parseElementAstroOptions(el, options?.onError);
      let tearingDown = false;
      let notified = false;
      const fieldOpts: AsciiFieldControllerOptions = {
        ...normalizeFieldOptionsFromAstro(parsed),
        onHandle: handle => {
          if (tearingDown || notified) return;
          notified = true;
          options?.onMount?.(el, handle);
        },
        onError: err => options?.onError?.(err, el),
      };

      let targetCanvas: HTMLCanvasElement;
      if (isCanvasElement(el)) {
        targetCanvas = el;
      } else {
        const ownerDoc = el.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
        if (!ownerDoc || typeof ownerDoc.createElement !== 'function') continue;
        prevPosition = readInlinePosition(el.style);
        if (!prevPosition || prevPosition === 'static') {
          writeInlinePosition(el.style, 'relative');
        }
        const canvas = ownerDoc.createElement('canvas');
        if (canvas.dataset) canvas.dataset.asciiFieldCanvas = 'true';
        if (canvas.style) {
          canvas.style.position = 'absolute';
          canvas.style.inset = '0';
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.display = 'block';
        }
        el.appendChild(canvas);
        ownedCanvas = canvas;
        targetCanvas = canvas;
      }

      const ctrl = createAsciiFieldController(targetCanvas, fieldOpts);
      const canvasRef = ownedCanvas;
      const savedPosition = prevPosition;
      registerMounted(
        el,
        ctrl,
        () => {
          tearingDown = true;
        },
        () => {
          if (canvasRef) {
            if (typeof canvasRef.remove === 'function') canvasRef.remove();
            else canvasRef.parentNode?.removeChild?.(canvasRef);
            if (savedPosition !== null) writeInlinePosition(el.style, savedPosition);
          }
        },
      );
    } catch (err) {
      if (ownedCanvas) {
        if (typeof ownedCanvas.remove === 'function') ownedCanvas.remove();
        else ownedCanvas.parentNode?.removeChild?.(ownedCanvas);
      }
      if (prevPosition !== null) writeInlinePosition(el.style, prevPosition);
      options?.onError?.(err instanceof Error ? err : new Error(String(err)), el);
    }
  }

  // 4. [data-ascii-component] (declarative kit components paired with `options.components`)
  if (options?.components) {
    for (const el of collectElements(target, '[data-ascii-component]', 'data-ascii-component')) {
      if (ACTIVE_CONTROLLERS.has(el)) continue;
      const compName = (el.getAttribute?.('data-ascii-component') ?? '').trim();
      if (!compName || !Object.prototype.hasOwnProperty.call(options.components, compName)) continue;
      const mountFn = options.components[compName];
      if (typeof mountFn !== 'function') continue;
      try {
        const parsed = parseElementAstroOptions(el, options.onError);
        let tearingDown = false;
        let notified = false;
        const ctrl = createAsciifyController(mountFn, el, parsed, {
          onHandle: handle => {
            if (tearingDown || notified) return;
            notified = true;
            options.onMount?.(el, handle);
          },
        });
        registerMounted(el, ctrl, () => {
          tearingDown = true;
        });
      } catch (err) {
        options.onError?.(err instanceof Error ? err : new Error(String(err)), el);
      }
    }
  }

  return {
    get count() {
      return sessionControllers.size;
    },
    controllers: sessionControllers,
    destroy() {
      for (const ctrl of [...sessionControllers.values()]) {
        ctrl.destroy();
      }
      sessionControllers.clear();
    },
  };
}

// ─── Per-Document Idempotent Astro View Transitions Runtime ──────────────────

interface AstroRegistration {
  root: Document | HTMLElement;
  viewTransitions: boolean;
  presets?: Record<string, BackgroundPreset>;
  components?: Record<string, AsciifyMount<any, any, any>>;
  onMount?: (element: HTMLElement, handle: BackgroundHandle | GlyphField | AsciifyHandle | null) => void;
  onError?: (error: Error, element: HTMLElement) => void;
  controllers: Map<HTMLElement, AsciifyController<any, any>>;
  initialHydrated: boolean;
  stopped: boolean;
}

interface AstroDocState {
  doc: Document;
  registrations: Set<AstroRegistration>;
  transitionsBound: boolean;
  domReadyBound: boolean;
  onBeforeSwap: () => void;
  onPageLoad: () => void;
  onDomReady: () => void;
}

const DOC_STATES = new WeakMap<Document, AstroDocState>();

function mergeDocPresets(state: AstroDocState): Record<string, BackgroundPreset> | undefined {
  let merged: Record<string, BackgroundPreset> | undefined;
  for (const reg of state.registrations) {
    if (!reg.presets) continue;
    if (!merged) merged = {};
    Object.assign(merged, reg.presets);
  }
  return merged;
}

function mergeDocComponents(state: AstroDocState): Record<string, AsciifyMount<any, any, any>> | undefined {
  let merged: Record<string, AsciifyMount<any, any, any>> | undefined;
  for (const reg of state.registrations) {
    if (!reg.components) continue;
    if (!merged) merged = {};
    Object.assign(merged, reg.components);
  }
  return merged;
}

function hydrateForRegistration(state: AstroDocState, reg: AstroRegistration): void {
  if (reg.stopped) return;
  if (reg.root !== state.doc && (reg.root as { isConnected?: boolean }).isConnected === false) {
    return;
  }
  const presets = mergeDocPresets(state);
  const components = mergeDocComponents(state);
  const session = hydrateAsciifyAstro(reg.root, {
    presets,
    components,
    onMount: reg.onMount,
    onError: reg.onError,
  });
  for (const [el, ctrl] of session.controllers) {
    reg.controllers.set(el, ctrl);
  }
  reg.initialHydrated = true;
}

function pruneDisconnected(reg: AstroRegistration): void {
  for (const [el, ctrl] of [...reg.controllers]) {
    if ((el as { isConnected?: boolean }).isConnected === false) {
      reg.controllers.delete(el);
      ctrl.destroy();
    }
  }
}

function teardownNonPersisted(reg: AstroRegistration): void {
  for (const [el, ctrl] of [...reg.controllers]) {
    if (!isAstroPersisted(el) || (el as { isConnected?: boolean }).isConnected === false) {
      reg.controllers.delete(el);
      ctrl.destroy();
    }
  }
}

function syncDocListeners(state: AstroDocState): void {
  const needsTransitions = [...state.registrations].some(r => r.viewTransitions);
  if (needsTransitions && !state.transitionsBound) {
    state.doc.addEventListener?.('astro:before-swap', state.onBeforeSwap);
    state.doc.addEventListener?.('astro:page-load', state.onPageLoad);
    state.transitionsBound = true;
  } else if (!needsTransitions && state.transitionsBound) {
    state.doc.removeEventListener?.('astro:before-swap', state.onBeforeSwap);
    state.doc.removeEventListener?.('astro:page-load', state.onPageLoad);
    state.transitionsBound = false;
  }

  if (state.registrations.size === 0) {
    if (state.domReadyBound) {
      state.doc.removeEventListener?.('DOMContentLoaded', state.onDomReady);
      state.domReadyBound = false;
    }
    DOC_STATES.delete(state.doc);
  }
}

/**
 * Initializes Asciify for an Astro app with automatic hydration and View Transitions (`<ClientRouter />` /
 * `<ViewTransitions />`) lifecycle management.
 *
 * - **Idempotent per `Document`**: calling `initAsciifyAstro()` from multiple `.astro` components or layouts
 *   merges custom `presets` and never attaches duplicate `astro:before-swap` / `astro:page-load` listeners.
 * - Preserves `transition:persist` elements seamlessly across page swaps with zero flicker or double-mount.
 * - Destroys every non-persisted WebGL2 controller on `astro:before-swap` and re-hydrates on `astro:page-load`.
 * - Returns a `stop()` cleanup function that destroys controllers created by this registration and removes
 *   document listeners once the last registration unsubscribes.
 */
export function initAsciifyAstro(options: AsciifyAstroInitOptions = {}): () => void {
  const rawRoot = options.root;
  const globalDoc = typeof document !== 'undefined' ? document : null;
  const doc: Document | null = isDocumentNode(rawRoot)
    ? rawRoot
    : ((rawRoot as HTMLElement | undefined)?.ownerDocument ?? globalDoc);

  if (!doc) return () => {};

  if (options.registerElements) {
    registerAsciifyElements(options.elementPrefix ?? 'ascii');
  }

  let state = DOC_STATES.get(doc);
  if (!state) {
    const newState: AstroDocState = {
      doc,
      registrations: new Set(),
      transitionsBound: false,
      domReadyBound: false,
      onBeforeSwap: () => {
        for (const reg of [...newState.registrations]) {
          if (!reg.viewTransitions) continue;
          teardownNonPersisted(reg);
        }
      },
      onPageLoad: () => {
        if (newState.domReadyBound) {
          doc.removeEventListener?.('DOMContentLoaded', newState.onDomReady);
          newState.domReadyBound = false;
        }
        for (const reg of [...newState.registrations]) {
          if (!reg.viewTransitions) continue;
          pruneDisconnected(reg);
          hydrateForRegistration(newState, reg);
        }
      },
      onDomReady: () => {
        if (newState.domReadyBound) {
          doc.removeEventListener?.('DOMContentLoaded', newState.onDomReady);
          newState.domReadyBound = false;
        }
        for (const reg of [...newState.registrations]) {
          if (!reg.initialHydrated) {
            hydrateForRegistration(newState, reg);
          }
        }
      },
    };
    DOC_STATES.set(doc, newState);
    state = newState;
  }

  const reg: AstroRegistration = {
    root: rawRoot ?? doc,
    viewTransitions: options.viewTransitions !== false,
    presets: options.presets ? { ...options.presets } : undefined,
    components: options.components ? { ...options.components } : undefined,
    onMount: options.onMount,
    onError: options.onError,
    controllers: new Map(),
    initialHydrated: false,
    stopped: false,
  };

  state.registrations.add(reg);
  syncDocListeners(state);

  if (doc.readyState === 'loading') {
    if (!state.domReadyBound) {
      doc.addEventListener?.('DOMContentLoaded', state.onDomReady);
      state.domReadyBound = true;
    }
  } else {
    hydrateForRegistration(state, reg);
  }

  return () => {
    if (reg.stopped) return;
    reg.stopped = true;
    state!.registrations.delete(reg);
    for (const ctrl of [...reg.controllers.values()]) {
      ctrl.destroy();
    }
    reg.controllers.clear();
    syncDocListeners(state!);
  };
}

/**
 * SSR-safe lifecycle helper for custom Astro `<script>` blocks.
 * Runs `setup(document)` on initial load (after `DOMContentLoaded` if still loading) and on every
 * `astro:page-load`, calls the returned cleanup automatically on `astro:before-swap`, and tears down
 * both cleanup and event listeners when the returned unsubscribe function is invoked.
 */
export function onAstroPageLoad(setup: (doc: Document) => void | (() => void)): () => void {
  if (typeof document === 'undefined') return () => {};
  const doc = document;
  let active = true;
  let cleanup: (() => void) | void;

  const runCleanup = () => {
    const fn = cleanup;
    cleanup = undefined;
    if (typeof fn === 'function') fn();
  };

  const runSetup = () => {
    if (!active) return;
    runCleanup();
    cleanup = setup(doc);
  };

  const onBeforeSwap = () => {
    runCleanup();
  };

  const onDomReady = () => {
    doc.removeEventListener?.('DOMContentLoaded', onDomReady);
    runSetup();
  };

  const onPageLoad = () => {
    doc.removeEventListener?.('DOMContentLoaded', onDomReady);
    runSetup();
  };

  if (doc.readyState === 'loading') {
    doc.addEventListener?.('DOMContentLoaded', onDomReady);
  } else {
    runSetup();
  }

  doc.addEventListener?.('astro:before-swap', onBeforeSwap);
  doc.addEventListener?.('astro:page-load', onPageLoad);

  return () => {
    if (!active) return;
    active = false;
    doc.removeEventListener?.('DOMContentLoaded', onDomReady);
    doc.removeEventListener?.('astro:before-swap', onBeforeSwap);
    doc.removeEventListener?.('astro:page-load', onPageLoad);
    runCleanup();
  };
}

// ─── View-Transitions-Safe Imperative Mounts ─────────────────────────────────

/** Lifecycle controls for imperative Astro mounts across View Transitions swaps. */
export interface AstroMountLifecycleOptions {
  /** Automatically destroy this controller when `astro:before-swap` fires. Default `true`. */
  autoDestroyOnSwap?: boolean;
  /** Keep this controller alive across View Transitions swaps (equivalent to `transition:persist`). Default `false`. */
  persist?: boolean;
}

function splitLifecycleOptions<O>(
  options: (O & AstroMountLifecycleOptions) | undefined,
): { clean: O; lifecycle: AstroMountLifecycleOptions } {
  if (!options || typeof options !== 'object') {
    return { clean: {} as O, lifecycle: {} };
  }
  const { autoDestroyOnSwap, persist, ...rest } = options as OptionsRecord;
  return {
    clean: rest as O,
    lifecycle: {
      autoDestroyOnSwap: autoDestroyOnSwap as boolean | undefined,
      persist: persist as boolean | undefined,
    },
  };
}

function withAstroSwapLifecycle<O, H extends AsciifyHandle>(
  el: HTMLElement,
  ctrl: AsciifyController<O, H>,
  lifecycle: AstroMountLifecycleOptions,
): AsciifyController<O, H> {
  const shouldAutoDestroy =
    lifecycle.autoDestroyOnSwap !== false &&
    lifecycle.persist !== true &&
    !isAstroPersisted(el);

  const doc = shouldAutoDestroy
    ? (el?.ownerDocument ?? (typeof document !== 'undefined' ? document : null))
    : null;

  let destroyed = false;

  const onBeforeSwap = () => {
    if (isAstroPersisted(el)) return;
    wrapped.destroy();
  };

  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('astro:before-swap', onBeforeSwap);
  }

  const wrapped: AsciifyController<O, H> = {
    get handle() {
      return ctrl.handle;
    },
    update(next: Partial<O> | O) {
      if (destroyed) return;
      ctrl.update(next);
    },
    seek(seconds: number) {
      if (destroyed) return;
      ctrl.seek(seconds);
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      ctrl.renderFrame(seconds);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('astro:before-swap', onBeforeSwap);
      }
      ctrl.destroy();
    },
  };

  return wrapped;
}

/**
 * Imperatively mounts any Asciify background (built-in preset, custom `defineBackground()`, custom `defineHover()` /
 * `defineClick()`) on `el`, automatically tearing down on `astro:before-swap` unless persisted.
 */
export function mountAstroBackground(
  el: HTMLElement,
  options: AsciiBackgroundControllerOptions & AstroMountLifecycleOptions,
): AsciifyController<AsciiBackgroundControllerOptions, BackgroundHandle> {
  const { clean, lifecycle } = splitLifecycleOptions<AsciiBackgroundControllerOptions>(options);
  const ctrl = createAsciiBackgroundController(el, clean);
  return withAstroSwapLifecycle(el, ctrl, lifecycle);
}

/**
 * Imperatively mounts an ASCII hero section (preset or media/video/3D `source` with `autoClear`) on `el`,
 * automatically tearing down on `astro:before-swap` unless persisted.
 */
export function mountAstroHero(
  el: HTMLElement,
  options: AsciiHeroControllerOptions & AstroMountLifecycleOptions = {},
): AsciifyController<AsciiHeroControllerOptions, BackgroundHandle | GlyphField> {
  const { clean, lifecycle } = splitLifecycleOptions<AsciiHeroControllerOptions>(options);
  const ctrl = createAsciiHeroController(el, clean);
  return withAstroSwapLifecycle(el, ctrl, lifecycle);
}

/**
 * Imperatively mounts a GPU `GlyphField` on a `<canvas>`, automatically tearing down on `astro:before-swap`
 * unless persisted.
 */
export function mountAstroField(
  canvas: HTMLCanvasElement,
  options: AsciiFieldControllerOptions & AstroMountLifecycleOptions = {},
): AsciifyController<AsciiFieldControllerOptions, GlyphField> {
  const { clean, lifecycle } = splitLifecycleOptions<AsciiFieldControllerOptions>(options);
  const ctrl = createAsciiFieldController(canvas, clean);
  return withAstroSwapLifecycle(canvas, ctrl, lifecycle);
}

/**
 * Imperatively mounts any Asciify kit component or custom mount function on `el` (`odometer`, `wrappedField`,
 * `voiceOrb`, `textDecode`, …), automatically tearing down on `astro:before-swap` unless persisted.
 */
export function mountAsciifyAstro<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(
  el: E,
  mount: AsciifyMount<O, H, E>,
  options: O & AstroMountLifecycleOptions,
): AsciifyController<O, H> {
  const { clean, lifecycle } = splitLifecycleOptions<O>(options);
  const ctrl = createAsciifyController(mount, el, clean);
  return withAstroSwapLifecycle(el, ctrl, lifecycle);
}
