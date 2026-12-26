import type { FieldMark, FieldPostOptions, GlyphFieldOptions } from '../field';
import { FIELD_MARKS } from '../field/field-model';
import { SHADER_HOVERS, SHADER_TAPS, type ShaderHover, type ShaderTap } from '../field/pointer-looks';
import { background, type BackgroundClearRects, type BackgroundHandle, type BackgroundOptions, type BackgroundPreset } from './background';

/**
 * A background as data: plain JSON, so it can live in a CMS field, a design-token file, a feature flag or a database row and
 * be mounted with `mountBackground()` or `<asciify-background>`. Every key but `preset` is optional and falls back to the
 * preset's own tuning.
 */
export interface BackgroundConfig {
  /** The preset's id: one of `BACKGROUND_IDS`, or a key of the `presets` you pass for your own. */
  preset: string;
  /** The ink or shader gradient: a CSS colour, `{ light, dark }`, a named shader palette (`'wrapped-solar'`, `'aurora'`, ...), or an array of 2–6 colour stops. */
  palette?: string | string[] | { light?: string; dark?: string };
  /** Peaks and signals, for the presets that draw them. */
  accent?: string;
  /** Animation speed, 0–5. */
  speed?: number;
  /** Character size in CSS pixels, 3–96. */
  cellSize?: number;
  /** Characters from empty to dense, or a named set (`blocks`, `braille`, `dots`, ...). */
  charset?: string;
  /** The font the characters are set in, as CSS `font-family`. Load it on the page first. Default: the preset's own mono. */
  font?: string;
  /** The font's weight, 100–900. */
  fontWeight?: number;
  /** Pointer response: `false` / `'none'` is off, `true` the preset's own, or any named hover. Alias: `hover`. */
  cursor?: boolean | 'trail' | 'fluid' | 'lantern' | 'loupe' | 'reveal' | 'none' | ShaderHover;
  /** Canonical alias for `cursor` (unified with `mountGlyphField()`). */
  hover?: boolean | 'trail' | 'fluid' | 'lantern' | 'loupe' | 'reveal' | 'none' | ShaderHover;
  /** Unified hover parameter overrides (plain numbers). */
  hoverOptions?: Record<string, number>;
  /** How a click answers; `false` turns clicks off. Every preset answers one by default. Alias: `click`. */
  tap?: 'ring' | 'surface' | 'depth' | 'none' | ShaderTap | false;
  /** Canonical alias for `tap` (unified with `mountGlyphField()`). */
  click?: 'ring' | 'surface' | 'depth' | 'none' | ShaderTap | false;
  /** Unified click parameter overrides (plain numbers). */
  clickOptions?: Record<string, number>;
  /** Characters, halftone dots, or any of the 23 `FIELD_MARKS`. */
  mark?: FieldMark;
  /** GPU post-processing passes as plain JSON. */
  post?: Partial<FieldPostOptions>;
  /** Enable on-device 3D depth guidance (`SpatialUNetV2`). */
  depth?: boolean;
  /** A ramp from empty to dense, or scattered letters lit by the tone. Default: the preset's own. */
  texture?: 'ramp' | 'letters';
  /** Composable surface finish across every GPU & shader background (`'plain' | 'ascii' | 'bayer' | 'halftone' | 'hybrid' | 'gradient' | 'grain' | 'mercury' | 'prism' | 'foil' | 'silk'`). */
  finish?: 'plain' | 'ascii' | 'bayer' | 'halftone' | 'hybrid' | 'gradient' | 'grain' | 'mercury' | 'prism' | 'foil' | 'silk';
  /** Alias for `finish`. */
  surface?: 'plain' | 'ascii' | 'bayer' | 'halftone' | 'hybrid' | 'gradient' | 'grain' | 'mercury' | 'prism' | 'foil' | 'silk';
  /** One ink for both grounds. Same as `ink`. */
  color?: string;
  /** The field's ink token or CSS colour. */
  ink?: string;
  /** Where pointer hovers act (`'all' | 'subject' | 'outside'`). */
  scope?: 'all' | 'subject' | 'outside';
  /** Cell sampling mode (`'area' | 'point' | 'shape'`). */
  sample?: 'area' | 'point' | 'shape';
  /** Character ordering (`'tone' | 'text' | 'scatter'`). */
  glyphOrder?: 'tone' | 'text' | 'scatter';
  /** Tone controls shared with `mountGlyphField()`. */
  brightness?: number;
  contrast?: number;
  gamma?: number;
  invert?: boolean;
  saturation?: number;
  vignette?: number;
  /** `false` keeps this field's own characters when `setGlobalLook` re-skins the page. Default true. */
  globalLook?: boolean;
  /** Optional synthetic BPM audio driver as plain JSON (`false` or `{ bpm, reactivity? }`). */
  audio?: false | { bpm: number; reactivity?: number };
  /** Deterministic playback timestamp in seconds. */
  time?: number;
  /** Deterministic frame index (paired with `fps`). */
  frame?: number;
  /** Frame rate used with `frame` (default 30). */
  fps?: number;
  /** Deterministic PRNG seed. */
  seed?: number;
  /** Allow software WebGL2 renderers (e.g. SwiftShader). */
  allowSoftware?: boolean;
  /** Preserve the WebGL2 drawing buffer for synchronous `toDataURL` / `drawImage` frame capture. */
  preserveDrawingBuffer?: boolean;
  /** Canvas opacity, 0–1. */
  opacity?: number;
  /** Ordered dither, 0–1, for the presets that tone with density. */
  dither?: number;
  /** `wordField` only: the word drawn. */
  text?: string;
  /**
   * What to keep clear, as a CSS selector looked up inside the element first, then in the page. `false` clears nothing but the
   * preset's own quiet zone.
   */
  clear?: string | false;
  /**
   * `'oval'` (default) fades the field in a soft oval round the first match. `'text'` quiets it only right behind each line of
   * text and each control the selector matches, and lets it flow round and between them; the engine measures them and keeps
   * the measurements current as the page scrolls, resizes, loads fonts or changes.
   */
  clearShape?: 'oval' | 'text';
  /** `clearShape: 'text'`: CSS px kept fully quiet round each line. Default 8. */
  clearPadding?: number;
  /** `clearShape: 'text'`: CSS px the quiet falls off over. Default 28. */
  clearSoftness?: number;
  /** `clearShape: 'text'`: how much of the field goes behind the text, 0–1. Default 0.85. */
  clearStrength?: number;
  /** A still image under the field: shown until the first frame, while released off screen, and in its place without WebGL. */
  poster?: string;
  /** Mount only near the viewport and release far from it. Default true. */
  lazy?: boolean;
  /** `true` or `false` overrides the visitor's `prefers-reduced-motion`; leave it out to follow it. */
  reducedMotion?: boolean;
  /** `false` leaves the element plain where there is no hardware graphics; by default the background draws on the CPU there. */
  cpuFallback?: boolean;
  /** Raw glyph-field settings on top, as JSON (`{ "mark": "stipple" }`, `{ "glyphOrder": "text" }`). Values that are not JSON are dropped. */
  look?: Record<string, unknown>;
}

/** What `parseBackgroundConfig` returns: a config safe to mount (or null when there is no usable `preset`), and what it dropped. */
export interface ParsedBackgroundConfig {
  config: BackgroundConfig | null;
  /** One line for each key that was dropped or corrected, for a CMS preview or a log. Empty when the input was clean. */
  issues: string[];
}

/** A preset, or a function that loads one (so your own presets can be code-split like the built-ins). */
export type BackgroundSource = BackgroundPreset | (() => BackgroundPreset | Promise<BackgroundPreset>);

export interface MountBackgroundOptions {
  /** Your own presets by id, beside or over the built-ins: `{ brandWave }` makes `"preset": "brandWave"` work. */
  presets?: Record<string, BackgroundSource>;
  /** Called with what was dropped from a config, each time one is applied with problems. */
  onIssues?: (issues: readonly string[]) => void;
}

export interface ConfiguredBackground {
  /**
   * Resolves true once the latest config's preset is loaded and a background is on screen, false when nothing is drawn (an
   * unknown preset with nothing mounted before it, no WebGL2, or destroyed first). Never rejects: a failed background leaves the element's content as it was.
   */
  readonly ready: Promise<boolean>;
  /** The mounted background, for `handle.field.pulse()` and the rest; null until `ready`. */
  readonly handle: BackgroundHandle | null;
  /** The config on screen, normalised: store this, and `set()` it later for the same background. */
  readonly config: BackgroundConfig | null;
  /** What was dropped from the last config applied. */
  readonly issues: readonly string[];
  /**
   * Replaces the whole config (keys left out return to the preset's defaults). A new preset cross-fades in. Takes an object or
   * a JSON string; resolves like `ready`. A config with no usable preset changes nothing: what was on screen stays.
   */
  set(config: unknown): Promise<boolean>;
  /** Alias for `set()` matching `BackgroundHandle.update()`. */
  update(config: unknown): Promise<boolean>;
  play(): void;
  pause(): void;
  /** Removes the background and restores the element. */
  destroy(): void;
}

const LOADERS: Record<string, () => Promise<BackgroundPreset>> = {
  swell: () => import('./backgrounds/swell').then(m => m.swell),
  drift: () => import('./backgrounds/drift').then(m => m.drift),
  halo: () => import('./backgrounds/halo').then(m => m.halo),
  caustics: () => import('./backgrounds/caustics').then(m => m.caustics),
  contour: () => import('./backgrounds/contour').then(m => m.contour),
  ripple: () => import('./backgrounds/ripple').then(m => m.ripple),
  mesh: () => import('./backgrounds/mesh').then(m => m.mesh),
  interference: () => import('./backgrounds/interference').then(m => m.interference),
  constellation: () => import('./backgrounds/constellation').then(m => m.constellation),
  cascade: () => import('./backgrounds/cascade').then(m => m.cascade),
  wordField: () => import('./backgrounds/word-field').then(m => m.wordField),
  fluid: () => import('./backgrounds/fluid').then(m => m.fluid),
  estuary: () => import('./backgrounds/estuary').then(m => m.estuary),
  capillary: () => import('./backgrounds/capillary').then(m => m.capillary),
  shockwave: () => import('./backgrounds/shockwave').then(m => m.shockwave),
  topographic: () => import('./backgrounds/topographic').then(m => m.topographic),
  ribbon: () => import('./backgrounds/ribbon').then(m => m.ribbon),
  zine: () => import('./backgrounds/zine').then(m => m.zine),
  shaderRibbon: () => import('./backgrounds/shaders').then(m => m.shaderRibbon),
  shaderTopo: () => import('./backgrounds/shaders').then(m => m.shaderTopo),
  shaderZine: () => import('./backgrounds/shaders').then(m => m.shaderZine),
  shaderGrain: () => import('./backgrounds/shaders').then(m => m.shaderGrain),
  shaderArcs: () => import('./backgrounds/shaders').then(m => m.shaderArcs),
  shaderThermal: () => import('./backgrounds/shaders').then(m => m.shaderThermal),
  shaderPrism: () => import('./backgrounds/shaders').then(m => m.shaderPrism),
};
// `wordField` calls itself `field` (its id on the site); shader presets also accept kebab-case ids.
const ALIASES: Record<string, string> = {
  field: 'wordField',
  'word-field': 'wordField',
  'shader-ribbon': 'shaderRibbon',
  'shader-topo': 'shaderTopo',
  'shader-zine': 'shaderZine',
  'shader-grain': 'shaderGrain',
  'shader-arcs': 'shaderArcs',
  'shader-thermal': 'shaderThermal',
  'shader-prism': 'shaderPrism',
};

/** The built-in presets a config can name. Each loads on first use, so a page downloads only the ones it shows. */
export const BACKGROUND_IDS: readonly string[] = Object.freeze(Object.keys(LOADERS));

/** Loads a built-in preset by id (for a picker: its `name` and `description` come with it). Rejects for an unknown id. */
export function loadBackground(id: string): Promise<BackgroundPreset> {
  const load = Object.prototype.hasOwnProperty.call(LOADERS, id) ? LOADERS[id] : LOADERS[ALIASES[id] ?? ''];
  return load ? load() : Promise.reject(new Error(`No background preset is called "${id}". The built-ins are: ${BACKGROUND_IDS.join(', ')}.`));
}

const CURSORS: string[] = ['trail', 'fluid', 'lantern', ...SHADER_HOVERS];
const ALL_HOVERS: string[] = [...CURSORS, 'loupe', 'reveal', 'none'];
const ALL_TAPS: readonly unknown[] = [false, 'ring', 'surface', 'depth', 'none', ...SHADER_TAPS];
const MAX_TEXT = 400;
const NUMBERS: Record<string, [number, number]> = {
  speed: [0, 5], cellSize: [3, 96], fontWeight: [100, 900], opacity: [0, 1], dither: [0, 1], clearPadding: [0, 400], clearSoftness: [0, 600], clearStrength: [0, 1],
  brightness: [-1, 1], contrast: [0, 4], gamma: [0.2, 5], saturation: [0, 3], vignette: [0, 1],
  time: [0, 1e9], frame: [0, 1e9], fps: [1, 240], seed: [-1e9, 1e9],
};
const STRINGS = ['accent', 'charset', 'font', 'text', 'poster', 'color', 'ink'] as const;
const BOOLEANS = ['lazy', 'reducedMotion', 'cpuFallback', 'depth', 'invert', 'globalLook', 'allowSoftware', 'preserveDrawingBuffer'] as const;
const FINISH_CHOICES = ['plain', 'ascii', 'bayer', 'halftone', 'hybrid', 'gradient', 'grain', 'mercury', 'prism', 'foil', 'silk'] as const;
const CHOICES: Record<string, readonly string[]> = {
  mark: FIELD_MARKS,
  texture: ['ramp', 'letters'],
  clearShape: ['oval', 'text'],
  finish: FINISH_CHOICES,
  surface: FINISH_CHOICES,
  scope: ['all', 'subject', 'outside'],
  sample: ['area', 'point', 'shape'],
  glyphOrder: ['tone', 'text', 'scatter'],
};
const KEYS = new Set(['preset', 'palette', 'cursor', 'hover', 'hoverOptions', 'tap', 'click', 'clickOptions', 'post', 'clear', 'look', 'audio', ...Object.keys(NUMBERS), ...STRINGS, ...BOOLEANS, ...Object.keys(CHOICES)]);

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_TEXT;
const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

/** A JSON copy of a value, or undefined when it holds anything JSON cannot (functions, elements, cycles, deep nesting). */
function jsonOnly(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (depth > 6) return undefined;
  if (Array.isArray(value)) {
    const out = value.map(item => jsonOnly(item, depth + 1));
    return out.includes(undefined) ? undefined : out;
  }
  if (!plain(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
    const copy = jsonOnly(item, depth + 1);
    if (copy === undefined) return undefined;
    out[key] = copy;
  }
  return out;
}

/**
 * Checks a config from anywhere (a CMS, a query string, user input): an object or a JSON string. Wrong types and unknown keys
 * are dropped and listed in `issues`, numbers are clamped to their range, and nothing but data comes through. It never throws.
 * `config` is null only when there is no `preset` to draw.
 */
export function parseBackgroundConfig(input: unknown): ParsedBackgroundConfig {
  const issues: string[] = [];
  let raw = input;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return { config: null, issues: ['The config is not valid JSON.'] }; }
  }
  if (!plain(raw)) return { config: null, issues: ['A background config is an object with a `preset`.'] };
  if (!text(raw.preset)) return { config: null, issues: ['`preset` is missing: name one of BACKGROUND_IDS or one of your own presets.'] };

  const config: BackgroundConfig = { preset: raw.preset.trim() };
  const out = config as unknown as Record<string, unknown>;
  const drop = (key: string, why: string) => { issues.push(`\`${key}\` ${why}; it was ignored.`); };

  for (const [key, value] of Object.entries(raw)) {
    if (key === 'preset' || value === undefined || value === null) continue;
    if (!KEYS.has(key)) { drop(key, 'is not a background option'); continue; }
    if (key in NUMBERS) {
      const [lo, hi] = NUMBERS[key];
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) { drop(key, 'must be a number'); continue; }
      out[key] = Math.min(hi, Math.max(lo, n));
      if (out[key] !== n) issues.push(`\`${key}\` was ${n}; it was brought into ${lo}–${hi}.`);
    } else if ((STRINGS as readonly string[]).includes(key)) {
      // A charset is spaces as much as letters, so it is kept as written.
      if (typeof value === 'string' && value !== '' && value.length <= MAX_TEXT && (key === 'charset' || value.trim() !== '')) out[key] = value;
      else drop(key, `must be text of at most ${MAX_TEXT} characters`);
    } else if ((BOOLEANS as readonly string[]).includes(key)) {
      if (typeof value === 'boolean') out[key] = value; else drop(key, 'must be true or false');
    } else if (key in CHOICES) {
      if (typeof value === 'string' && CHOICES[key].includes(value)) out[key] = value; else drop(key, `must be one of ${CHOICES[key].join(', ')}`);
    } else if (key === 'palette') {
      if (text(value)) config.palette = value;
      else if (Array.isArray(value) && value.length >= 2 && value.length <= 6 && value.every(text)) {
        config.palette = value.map(v => v.trim());
      } else if (plain(value) && (text(value.light) || text(value.dark))) {
        config.palette = { ...(text(value.light) ? { light: value.light } : {}), ...(text(value.dark) ? { dark: value.dark } : {}) };
      } else drop(key, 'must be a colour, a 2–6 colour ramp array, or { light, dark }');
    } else if (key === 'cursor' || key === 'hover') {
      if (typeof value === 'boolean' || (typeof value === 'string' && ALL_HOVERS.includes(value))) out[key] = value;
      else drop(key, `must be true, false or one of ${ALL_HOVERS.join(', ')}`);
    } else if (key === 'tap' || key === 'click') {
      if (ALL_TAPS.includes(value)) out[key] = value;
      else drop(key, `must be false or one of ${ALL_TAPS.filter(Boolean).join(', ')}`);
    } else if (key === 'hoverOptions' || key === 'clickOptions') {
      if (!plain(value)) { drop(key, 'must be an object of numeric parameters'); continue; }
      const nums: Record<string, number> = {};
      for (const [k, v] of Object.entries(value)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (typeof v === 'number' && Number.isFinite(v)) nums[k] = v;
        else drop(`${key}.${k}`, 'must be a finite number');
      }
      if (Object.keys(nums).length) out[key] = nums;
    } else if (key === 'post') {
      const copy = jsonOnly(value);
      if (plain(copy)) config.post = copy as Partial<FieldPostOptions>;
      else drop(key, 'must be a plain JSON object');
    } else if (key === 'audio') {
      if (value === false) config.audio = false;
      else if (plain(value) && typeof value.bpm === 'number' && Number.isFinite(value.bpm) && value.bpm > 0) {
        const bpm = Math.min(240, Math.max(20, value.bpm));
        const reactivity = typeof value.reactivity === 'number' && Number.isFinite(value.reactivity) ? Math.min(1, Math.max(0, value.reactivity)) : undefined;
        config.audio = reactivity !== undefined ? { bpm, reactivity } : { bpm };
      } else drop(key, 'must be false or { bpm, reactivity? }');
    } else if (key === 'clear') {
      if (value === false || text(value)) config.clear = value; else drop(key, 'must be a CSS selector or false');
    } else if (key === 'look') {
      if (!plain(value)) { drop(key, 'must be an object of glyph-field settings'); continue; }
      const look: Record<string, unknown> = {};
      for (const [name, setting] of Object.entries(value)) {
        const copy = name === '__proto__' || name === 'constructor' || name === 'prototype' ? undefined : jsonOnly(setting);
        if (copy === undefined) drop(`look.${name}`, 'is not plain JSON'); else look[name] = copy;
      }
      if (Object.keys(look).length) config.look = look;
    }
  }
  return { config, issues };
}

const BOXED = 'button, input, select, textarea, img, svg, video, canvas, [role="button"], [data-clear="box"]';

/**
 * The line boxes of the text (and the boxes of the controls) a selector matches, measured only when something moved: the same
 * array comes back until the page scrolls, resizes, loads a font or changes inside `host`.
 */
function textRects(host: HTMLElement, selector: string): { rects: () => DOMRect[]; stop(): void } {
  let rects: DOMRect[] = [], dirty = true;
  const range = document.createRange();
  const mark = () => { dirty = true; };
  const find = () => {
    try {
      const inside = host.querySelectorAll(selector);
      return inside.length ? inside : document.querySelectorAll(selector);
    } catch { return []; }
  };
  const read = () => {
    if (!dirty) return rects;
    dirty = false;
    rects = [];
    for (const el of Array.from(find())) {
      if (!el.matches(BOXED)) {
        range.selectNodeContents(el);
        const lines = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
        if (lines.length) { rects.push(...lines); continue; }
      }
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) rects.push(box);
    }
    return rects;
  };
  addEventListener('scroll', mark, { passive: true, capture: true });
  addEventListener('resize', mark, { passive: true });
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(mark) : null;
  resize?.observe(host);
  if (document.body) resize?.observe(document.body);
  const mutation = typeof MutationObserver === 'function' ? new MutationObserver(mark) : null;
  mutation?.observe(host, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  fonts?.addEventListener?.('loadingdone', mark);
  return {
    rects: read,
    stop() {
      removeEventListener('scroll', mark, { capture: true });
      removeEventListener('resize', mark);
      resize?.disconnect();
      mutation?.disconnect();
      fonts?.removeEventListener?.('loadingdone', mark);
    },
  };
}

function findClear(host: HTMLElement, selector: string): HTMLElement | null {
  try { return (host.querySelector(selector) ?? document.querySelector(selector)) as HTMLElement | null; } catch { return null; }
}

// Every option a config can set, so a key left out of the next config is handed to `update()` as undefined and returns to its default.
const OPTION_KEYS = ['palette', 'color', 'ink', 'accent', 'speed', 'cellSize', 'charset', 'cursor', 'hover', 'hoverOptions', 'tap', 'click', 'clickOptions', 'mark', 'texture', 'finish', 'surface', 'post', 'depth', 'scope', 'sample', 'glyphOrder', 'brightness', 'contrast', 'gamma', 'invert', 'saturation', 'vignette', 'globalLook', 'audio', 'time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer', 'opacity', 'dither', 'text', 'clearPadding', 'clearSoftness', 'clearStrength', 'poster', 'lazy', 'reducedMotion', 'cpuFallback'] as const;

/**
 * Mounts a background from a config (see `BackgroundConfig`): the data form of `background()`. The preset's code is fetched
 * on first use, the config is checked with `parseBackgroundConfig` first, and `set()` swaps in another config live. Safe to call
 * during server rendering and without WebGL2: `ready` resolves false and the element is left alone.
 */
export function mountBackground(element: HTMLElement, config: unknown, options: MountBackgroundOptions = {}): ConfiguredBackground {
  let handle: BackgroundHandle | null = null, current: BackgroundConfig | null = null, issues: readonly string[] = [];
  let destroyed = false, paused = false, turn = 0, ready: Promise<boolean> = Promise.resolve(false);
  let measured: { rects: () => DOMRect[]; stop(): void } | null = null, lookKeys: string[] = [];

  const resolve = (id: string): Promise<BackgroundPreset> => {
    const own = options.presets && Object.prototype.hasOwnProperty.call(options.presets, id) ? options.presets[id] : undefined;
    if (!own) return loadBackground(id);
    return Promise.resolve(typeof own === 'function' ? own() : own);
  };

  const optionsOf = (next: BackgroundConfig, preset: BackgroundPreset): BackgroundOptions => {
    const from = next as unknown as Record<string, unknown>, out: Record<string, unknown> = { preset };
    for (const key of OPTION_KEYS) out[key] = from[key];
    // Look keys the last config set and this one does not are cleared, so they do not linger.
    const look: Record<string, unknown> = Object.fromEntries(lookKeys.map(key => [key, undefined]));
    Object.assign(look, next.look);
    if (next.font !== undefined) look.font = next.font;
    if (next.fontWeight !== undefined) look.fontWeight = next.fontWeight;
    lookKeys = Object.keys(look).filter(key => look[key] !== undefined);
    out.look = look as GlyphFieldOptions;

    measured?.stop();
    measured = null;
    let clear: HTMLElement | false | BackgroundClearRects = false;
    if (next.clear && typeof document !== 'undefined') {
      if (next.clearShape === 'text') { measured = textRects(element, next.clear); clear = measured.rects; }
      else clear = findClear(element, next.clear) ?? false;
    }
    out.clear = clear;
    return out as unknown as BackgroundOptions;
  };

  const apply = (input: unknown): Promise<boolean> => {
    const mine = ++turn;
    if (destroyed) return ready = Promise.resolve(false);
    const parsed = parseBackgroundConfig(input);
    const found = [...parsed.issues];
    const report = () => { issues = found; if (found.length) options.onIssues?.(found); };
    const next = parsed.config;
    if (!next || typeof document === 'undefined') { report(); return ready = Promise.resolve(!!handle?.supported); }
    return ready = resolve(next.preset).then(preset => {
      if (destroyed || mine !== turn) return false;
      if (!preset || typeof preset.mount !== 'function') throw new Error(`"${next.preset}" did not load a background preset.`);
      if (next.clear && next.clearShape !== 'text' && !findClear(element, next.clear)) found.push(`\`clear\` matched nothing for "${next.clear}"; the preset's own quiet zone is used.`);
      const wanted = optionsOf(next, preset);
      if (handle) handle.update(wanted);
      else {
        handle = background(element, wanted);
        if (paused) handle.pause();
      }
      current = next;
      report();
      return handle.supported;
    }, (error: unknown) => {
      if (destroyed || mine !== turn) return false;
      found.push(error instanceof Error ? error.message : `"${next.preset}" could not be loaded.`);
      report();
      return false;
    });
  };

  void apply(config);

  return {
    get ready() { return ready; },
    get handle() { return destroyed ? null : handle; },
    get config() { return current ? JSON.parse(JSON.stringify(current)) as BackgroundConfig : null; },
    get issues() { return issues; },
    set: apply,
    update: apply,
    play() { paused = false; handle?.play(); },
    pause() { paused = true; handle?.pause(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      turn++;
      measured?.stop();
      measured = null;
      handle?.destroy();
      handle = null;
    },
  };
}
