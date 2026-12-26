import type {
  ClickOptions,
  FieldClearElement,
  FieldClearRects,
  FieldClickEvent,
  FieldEffect,
  FieldHover,
  FieldHoverEvent,
  FieldMark,
  FieldPostOptions,
  FieldTap,
  GlyphField,
  GlyphFieldOptions,
  HoverOptions,
} from '../field';
import type { HoverScope } from '../surface/hover-guide';
import { isShaderHover, isShaderTap, type ShaderHover, type ShaderTap } from '../field/pointer-looks';
import { watchVisibility } from '../field/field-gl';
import { CHARACTER_SETS, resolveCharset } from '../studio/characters';
import { mergeOptions, pickInk, prefersReduced, type KitHandle, type KitOptions } from './core';
import { disposeKit, ownsCharset, setPosterSource } from './core-live';
import { attachMediaAnalyser, resolveShaderPalette, shaderPaletteAccent, type ShaderPaletteName } from './shader-palettes';
import type { WrappedFinish } from './wrapped-field';
import type { TapStyle } from '../surface/surface-tap';

/**
 * Unified pointer hover across EVERY background and glyph field:
 * - `true` keeps the preset's own response; `false` or `'none'` turns it off
 * - Any built-in field hover (`'fluid'`, `'lantern'`, `'trail'`, `'loupe'`, `'reveal'`, `'liquid-glass'`, `'gold-burnish'`,
 *   `'studio-light'`, `'silk-fold'`, `'gravity'`, `'ripple'`, `'scatter'`)
 * - Any custom hover from `defineHover()` / `defineEffect()`
 */
export type BackgroundHover = boolean | FieldHover | FieldEffect;
/** Backward-compatible alias for `BackgroundHover`. */
export type BackgroundCursor = BackgroundHover;
/**
 * Unified click / tap response across EVERY background and glyph field:
 * - `true` keeps the preset's own click response; `false` or `'none'` disables clicks
 * - Any built-in click / tap (`'ring'`, `'surface'`, `'depth'`, `'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`)
 * - Any custom click from `defineClick()` / `defineEffect()`
 */
export type BackgroundClick = boolean | TapStyle | FieldTap | ShaderTap | FieldEffect;
/** What GPU backgrounds draw in each cell: `'glyph'`, `'dot'`, or any of the 23 `FIELD_MARKS`. */
export type BackgroundMark = FieldMark;
/** How the characters carry the picture: a ramp from empty to dense, or scattered letters lit by the tone. */
export type BackgroundTexture = 'ramp' | 'letters';
/** A named ramp from the engine's character sets, `'dots'`, or your own characters from empty to dense. */
export type BackgroundCharset = keyof typeof CHARACTER_SETS | 'dots' | (string & {});
/** Optional Web Audio or synthetic BPM driver shared across all 25 background presets (off by default). */
export type BackgroundAudio = false | null | HTMLMediaElement | MediaStream | AnalyserNode | { bpm: number; reactivity?: number };

export interface BackgroundOptions extends KitOptions {
  /** The background to draw, imported by name: `import { background, aurora } from 'asciify-engine/kit'`. */
  preset: BackgroundPreset;
  /** The ink or multi-stop shader gradient: a CSS colour, `{ light, dark }`, a named `ShaderPaletteName` (`'wrapped-acid'`, `'wrapped-solar'`, `'aurora'`, `'cyanotype'`, ...), or a 2–6 stop hex array. */
  palette?: string | ShaderPaletteName | readonly string[] | { light?: string; dark?: string };
  /** One ink for both grounds. Same as `ink`. */
  color?: string;
  /** Peaks, heads and signals, for the presets that draw them. Default: the preset's own accent, or one mixed from the ink. */
  accent?: string;
  /** Animation speed, 0–5. Default: the preset's tuned pace (the /backgrounds page's Speed control). */
  speed?: number;
  /** Character size (dot spacing for `halftone`) in CSS pixels. Default: the preset's own. */
  cellSize?: number;
  /** Characters from empty to dense, or a named set (`blocks`, `braille`, `dots`, ...). Default: the preset's own. */
  charset?: BackgroundCharset;
  /**
   * Unified pointer hover response — identical across every background and `mountGlyphField()`.
   * Takes `true` (preset default), `false` / `'none'` (off), any built-in `FieldHover` (`'fluid'`, `'lantern'`, `'trail'`,
   * `'loupe'`, `'reveal'`, `'liquid-glass'`, `'gold-burnish'`, `'studio-light'`, `'silk-fold'`, `'gravity'`, `'ripple'`, `'scatter'`),
   * or any custom hover from `defineHover()`. Alias: `cursor`.
   */
  hover?: BackgroundHover;
  /** Alias for `hover` (kept for backward compatibility). */
  cursor?: BackgroundCursor;
  /** Unified tuning parameters for the active hover (built-in or custom `defineHover`). */
  hoverOptions?: HoverOptions;
  /**
   * Unified click / tap response — identical across every background and `mountGlyphField()`.
   * Takes `true` (preset default), `false` / `'none'` (off), any built-in click (`'ring'`, `'surface'`, `'depth'`,
   * `'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`), or any custom click from `defineClick()`.
   * Alias: `tap`.
   */
  click?: BackgroundClick;
  /** Alias for `click` (kept for backward compatibility). */
  tap?: BackgroundClick;
  /** Unified tuning parameters for the active click / tap (built-in or custom `defineClick`). */
  clickOptions?: ClickOptions;
  /** Additional custom GPU effects from `defineEffect()` / `defineHover()` / `defineClick()` stacked on top. */
  effects?: readonly FieldEffect[];
  /** GPU post-processing passes (`bloom`, `scanlines`, `grain`, `chroma`, `curvature`, `vignette`, `glitch`, `dust`, `tint`). */
  post?: Partial<FieldPostOptions>;
  /** GPU presets: characters (`'glyph'`), halftone dots (`'dot'`), or any of the 23 `FIELD_MARKS`. Default: the preset's own; a `charset` asks for characters. */
  mark?: BackgroundMark;
  /** Composable surface finish across every GPU & shader background (`'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'`). Alias: `surface`. */
  finish?: WrappedFinish;
  /** Alias for `finish`. */
  surface?: WrappedFinish;
  /** Enable on-device 3D depth, normal, and subject guidance (`SpatialUNetV2`) for depth-aware hovers & clicks. */
  depth?: boolean;
  /** Where pointer hovers act (`'all' | 'subject' | 'outside'`). */
  scope?: HoverScope;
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
  /** Called when a visitor clicks the background canvas (ignoring interactive child elements). */
  onClick?: (info: FieldClickEvent) => void;
  /** Called as the pointer moves across or leaves the background canvas. */
  onHover?: (info: FieldHoverEvent) => void;
  /**
   * How the characters carry the picture, the same choice on every preset. `'ramp'`: a short run from empty to dense
   * (` .:-=+*#`), where a denser character is a brighter spot. `'letters'`: every cell keeps one letter or digit and the tone
   * sets how brightly it shows, a dark screen of type that glows where something happens. Default: the preset's own (`'ramp'`
   * for the scenes, `'letters'` for the simulations). Dots have no texture, and `fluid` keeps its own.
   */
  texture?: BackgroundTexture;
  /**
   * What to keep clear. An element: the field fades out in a soft oval round it. Rects (viewport CSS px), or a function
   * returning them: a text-shaped clear map, where the field quiets only right behind each rect (say every line box of a
   * headline and paragraph, from `Range.getClientRects()`) and keeps flowing round and between them, bending a little away
   * from their edges; taps and the cursor's glow pass behind the text, quieted by the same map. A function is read once per
   * drawn frame and again on scroll, so return the same array until something moves.
   */
  clear?: HTMLElement | false | BackgroundClearRects;
  /** Rects only: CSS px kept fully quiet round each rect. Default 8. */
  clearPadding?: number;
  /** Rects only: CSS px the quiet falls off over. Default 28. */
  clearSoftness?: number;
  /** Rects only: how much of the field goes right behind them, 0–1. Default 0.85. */
  clearStrength?: number;
  /** Canvas opacity, 0–1. Default 1 (`fluid` 0.7). */
  opacity?: number;
  /** Ordered dither, 0–1, for the presets that tone with density. Default 0. */
  dither?: number;
  /** `wordField` only: the word drawn. Default `ASCIIFY`. */
  text?: string;
  /**
   * Where the browser has no hardware graphics, draw the background on a 2D canvas instead, about twelve frames a second: the
   * same scene or simulation, the clear zone, the theme's ink and reduced motion, without the pointer hovers and finishing
   * passes. `false` leaves the element plain there, as before 4.34. A `poster` stands in instead when you give one. Default true.
   */
  cpuFallback?: boolean;
  /** Optional audio or BPM pulse reactivity (`false` by default — zero unsolicited audio UI or sampling). */
  audio?: BackgroundAudio;
  /** Deterministic playback timestamp in seconds (holds frame at `time` for headless capture / Remotion / video export). */
  time?: number;
  /** Deterministic frame index (combined with `fps`, default 30, when `time` is unset). */
  frame?: number;
  /** Frame rate used with `frame` (default 30). */
  fps?: number;
  /** Deterministic PRNG seed for stateful simulations and procedural presets. */
  seed?: number;
  /** Allow software WebGL2 renderers (e.g. SwiftShader in headless CI). */
  allowSoftware?: boolean;
  /** Preserve the WebGL2 drawing buffer for synchronous `toDataURL` / `drawImage` frame capture. */
  preserveDrawingBuffer?: boolean;
  /** Runtime numeric parameter overrides for `defineBackground({ shader, params })` presets. */
  params?: Partial<Record<string, number>>;
}

/** Content rects to keep clear, in viewport CSS px, or a function that returns them. */
export type BackgroundClearRects = FieldClearRects['rects'];

/** The settings a preset draws with, resolved from the options and the preset's defaults. */
export interface BackgroundSettings {
  speed: number;
  cellSize: number;
  charset: string | undefined;
  cursor: BackgroundCursor;
  /** Canonical alias for `cursor`. */
  hover: BackgroundHover;
  /** Unified tuning parameters for the active hover. */
  hoverOptions: HoverOptions | undefined;
  /** The asked-for tap / click, `false` for no answer to clicks, or undefined for the preset's own default. */
  tap: TapStyle | 'depth' | false | ShaderTap | FieldEffect | undefined;
  /** Canonical alias for `tap`. */
  click: TapStyle | 'depth' | false | ShaderTap | FieldEffect | undefined;
  /** Unified tuning parameters for the active click / tap. */
  clickOptions: ClickOptions | undefined;
  /** Extra custom effects stacked on top. */
  effects: readonly FieldEffect[] | undefined;
  /** GPU post-processing passes. */
  post: Partial<FieldPostOptions> | undefined;
  mark: BackgroundMark | undefined;
  /** The asked-for texture, or undefined for the preset's own. */
  texture: BackgroundTexture | undefined;
  clear: HTMLElement | false | BackgroundClearRects;
  /** The text-shaped clear map's tuning, when `clear` is rects. */
  clearMap: { padding: number; softness: number; strength: number };
  dither: number;
  accent: string | undefined;
  /** Resolved multi-stop GPU shader gradient ramp when `palette` is a named shader palette or hex array. */
  ramp: string[] | undefined;
  text: string;
  look: GlyphFieldOptions | undefined;
  /** Whether to draw on the CPU where there is no hardware WebGL2. */
  cpuFallback: boolean;
  /** Composable surface finish across every GPU & shader background. */
  finish: WrappedFinish | undefined;
  /** Optional audio / BPM reactivity driver (false when disabled). */
  audio: BackgroundAudio;
  depth: boolean | undefined;
  scope: HoverScope | undefined;
  sample: 'area' | 'point' | 'shape' | undefined;
  glyphOrder: 'tone' | 'text' | 'scatter' | undefined;
  brightness: number | undefined;
  contrast: number | undefined;
  gamma: number | undefined;
  invert: boolean | undefined;
  saturation: number | undefined;
  vignette: number | undefined;
  onClick: ((info: FieldClickEvent) => void) | undefined;
  onHover: ((info: FieldHoverEvent) => void) | undefined;
  time: number | undefined;
  frame: number | undefined;
  fps: number | undefined;
  seed: number | undefined;
  allowSoftware: boolean | undefined;
  preserveDrawingBuffer: boolean | undefined;
  /** Runtime numeric parameter overrides for `defineBackground({ shader, params })` presets. */
  params: Partial<Record<string, number>> | undefined;
}

/** What `background()` hands a preset when it mounts. Settings and ink are read live, so `update()` needs no remount. */
export interface BackgroundContext {
  readonly host: HTMLElement;
  /** The live options, for the GPU presets' lazy mounting, context budget, poster and `globalLook`. */
  readonly kit: { current: KitOptions };
  settings(): BackgroundSettings;
  /** The chosen ink token for the ground, or undefined for the preset's own default. */
  ink(dark: boolean): string | undefined;
  reducedMotion(): boolean | undefined;
  /** The preset failed after mounting and has already removed itself. */
  onFail(): void;
}

export interface BackgroundRun {
  /** The GPU field for field-driven presets; `null` for the canvas templates and while a preset draws on the CPU. */
  readonly field: GlyphField | null;
  readonly canvas: HTMLCanvasElement;
  /** Re-reads settings and ink, and draws. */
  refresh(): void;
  play(): void;
  pause(): void;
  /** Jumps deterministically to a playback timestamp in seconds and renders that frame. */
  seek?(seconds: number): void;
  /** Synchronously renders the current frame (or seeks to `seconds` first when provided). */
  renderFrame?(seconds?: number): void;
  destroy(): void;
}

/** One background. Each is its own export, so a page pays only for the presets it imports. */
export interface BackgroundPreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Default character size in CSS pixels. */
  readonly cellSize: number;
  /** Default speed. */
  readonly speed: number;
  /** Whether the preset answers the pointer by default. */
  readonly cursor: boolean;
  readonly opacity?: number;
  /** Optional default audio / BPM driver supplied by `defineBackground({ audio })`. */
  readonly audio?: BackgroundAudio;
  /** Mounts under the host's content; null when it cannot draw (no canvas at all, or no WebGL2 with `cpuFallback` off). */
  mount(context: BackgroundContext): BackgroundRun | null;
}

export interface BackgroundHandle extends KitHandle<BackgroundOptions> {
  /** The preset on screen. */
  readonly preset: BackgroundPreset;
  /** Active backing `<canvas>` element for the mounted preset, or `null` when unsupported / destroyed. */
  readonly canvas: HTMLCanvasElement | null;
  /** True when the active preset supports native deterministic `seek()` (false for legacy 2D `mountCanvas` presets). */
  readonly seekable?: boolean;
  /** Cross-fades to another preset, keeping your options. Speed and size return to the new preset's defaults unless you set them. */
  setPreset(preset: BackgroundPreset): void;
  /** Alias for `play()`. */
  resume(): void;
  /** Seeks deterministically to `seconds` and renders that frame (ideal for video export & headless capture). */
  seek(seconds: number): void;
  /** Synchronously renders a frame (optionally seeking to `seconds` first). */
  renderFrame(seconds?: number): void;
  /** Synchronously renders the exact frame at `seconds` (alias for `renderFrame(seconds)`). */
  renderFrameAt(seconds: number): void;
  /** Synchronously renders deterministic frame index `frame` at `fps` (defaults to current `fps` option or `30`). */
  renderFrameIndex(frame: number, fps?: number): void;
}

const FADE_MS = 340;

const num = (value: number | undefined, fallback: number, lo: number, hi: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;

const optNum = (value: number | undefined, lo: number, hi: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : undefined;

/** A named set, or your own characters; a custom ramp gains the empty first step the templates expect. */
export function backgroundCharset(charset: string | undefined): string | undefined {
  return resolveCharset(charset);
}

/**
 * An animated ASCII background under an element's content: any of the /backgrounds presets, drawn the same way as on the site.
 * The curated presets drive the GPU glyph field, so they follow `setGlobalLook`; the deprecated canvas templates draw with a 2D canvas.
 */
export function background(element: HTMLElement, options: BackgroundOptions): BackgroundHandle;
export function background(element: HTMLElement, preset: BackgroundPreset, options?: Omit<BackgroundOptions, 'preset'>): BackgroundHandle;
export function background(
  element: HTMLElement,
  presetOrOptions: BackgroundPreset | BackgroundOptions,
  extra?: Omit<BackgroundOptions, 'preset'>,
): BackgroundHandle {
  const options: BackgroundOptions =
    presetOrOptions && typeof (presetOrOptions as BackgroundPreset).mount === 'function'
      ? { ...(extra ?? {}), preset: presetOrOptions as BackgroundPreset }
      : (presetOrOptions as BackgroundOptions);
  if (!options || !options.preset || typeof options.preset.mount !== 'function') {
    throw new TypeError('background() needs a preset, such as `halo` imported from asciify-engine/backgrounds.');
  }
  // A poster is a still of one preset: once another is on screen it would cover it whenever a field waits or is released.
  const pictured = options.preset;
  let picture = options.poster;
  const framed = (next: BackgroundOptions): BackgroundOptions => ({ ...next, poster: next.preset === pictured ? picture : undefined });
  const state = { current: framed({ ...options }) };
  ownsCharset(state);
  let run: BackgroundRun | null = null, paused = false, destroyed = false;
  const leaving = new Set<{ run: BackgroundRun; timer: ReturnType<typeof setTimeout> }>();

  const settings = (): BackgroundSettings => {
    const o = state.current, p = o.preset;
    const rawHover = o.hover !== undefined ? o.hover : o.cursor;
    const resolvedCursor: BackgroundCursor = o.look?.hover === 'none' || rawHover === 'none' ? false : rawHover ?? p.cursor;
    const rawClick = o.click !== undefined ? o.click : o.tap;
    const resolvedTap: BackgroundSettings['tap'] =
      rawClick === false || rawClick === 'none' ? false
      : rawClick === 'ring' || rawClick === 'surface' || rawClick === 'depth' || isShaderTap(rawClick) || (rawClick && typeof rawClick === 'object') ? rawClick
      : undefined;
    return {
      speed: num(o.speed, p.speed, 0, 5),
      cellSize: num(o.cellSize, p.cellSize, 3, 96),
      charset: backgroundCharset(o.charset),
      cursor: resolvedCursor,
      hover: resolvedCursor,
      hoverOptions: o.hoverOptions,
      tap: resolvedTap,
      click: resolvedTap,
      clickOptions: o.clickOptions,
      effects: o.effects,
      post: o.post,
      mark: o.mark,
      texture: o.texture === 'ramp' || o.texture === 'letters' ? o.texture : undefined,
      clear: o.clear ?? false,
      clearMap: { padding: num(o.clearPadding, 8, 0, 400), softness: num(o.clearSoftness, 28, 0, 600), strength: num(o.clearStrength, 0.85, 0, 1) },
      dither: num(o.dither, 0, 0, 1),
      accent: o.accent,
      ramp: resolveShaderPalette(o.palette) ?? undefined,
      text: o.text?.trim() || 'ASCIIFY',
      look: o.look,
      cpuFallback: o.cpuFallback !== false,
      finish: o.finish ?? o.surface,
      audio: o.audio ?? false,
      depth: o.depth,
      scope: o.scope,
      sample: o.sample,
      glyphOrder: o.glyphOrder,
      brightness: o.brightness,
      contrast: o.contrast,
      gamma: o.gamma,
      invert: o.invert,
      saturation: o.saturation,
      vignette: o.vignette,
      onClick: o.onClick,
      onHover: o.onHover,
      time: optNum(o.time, 0, 1e9),
      frame: optNum(o.frame, 0, 1e9),
      fps: optNum(o.fps, 1, 240),
      seed: optNum(o.seed, -1e9, 1e9),
      allowSoftware: o.allowSoftware,
      preserveDrawingBuffer: o.preserveDrawingBuffer,
      params: o.params,
    };
  };
  const ink = (dark: boolean) => {
    const o = state.current, p = o.palette;
    const shaderStop = shaderPaletteAccent(p);
    if (shaderStop) return shaderStop;
    if (Array.isArray(p)) return p[p.length - 1];
    return (typeof p === 'string' ? p : (p as { light?: string; dark?: string } | undefined)?.[dark ? 'dark' : 'light']) ?? o.color ?? pickInk(o.ink, dark);
  };
  const opacity = () => String(num(state.current.opacity, state.current.preset.opacity ?? 1, 0, 1));
  const still = () => !!(state.current.reducedMotion ?? prefersReduced());

  const mount = (fadeIn: boolean) => {
    let mounted: BackgroundRun | null = null;
    mounted = state.current.preset.mount({
      host: element,
      kit: state,
      settings,
      ink,
      reducedMotion: () => state.current.reducedMotion,
      onFail: () => { if (run === mounted) run = null; },
    });
    if (!mounted) return null;
    const css = mounted.canvas.style;
    if (fadeIn) {
      css.opacity = '0';
      css.transition = `opacity ${FADE_MS - 20}ms cubic-bezier(.16, 1, .3, 1)`;
      void mounted.canvas.offsetWidth;
    }
    css.opacity = opacity();
    if (paused) mounted.pause();
    return mounted;
  };
  // Each run restores the host's position and isolation as it found them, so an outgoing run would strip the incoming one's.
  const own = { position: element.style.getPropertyValue('position'), isolation: element.style.getPropertyValue('isolation') };
  const restyle = (name: 'position' | 'isolation', value: string) => { if (value) element.style.setProperty(name, value); else element.style.removeProperty(name); };
  let swapped = false;
  const leave = (old: BackgroundRun) => {
    swapped = true;
    old.destroy();
    if (!run || destroyed) return;
    if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') element.style.setProperty('position', 'relative');
    element.style.setProperty('isolation', 'isolate');
  };
  const retire = (old: BackgroundRun) => {
    if (still()) { leave(old); return; }
    old.canvas.style.transition = `opacity ${FADE_MS - 20}ms cubic-bezier(.16, 1, .3, 1)`;
    old.canvas.style.opacity = '0';
    const entry = { run: old, timer: setTimeout(() => { leaving.delete(entry); leave(old); }, FADE_MS) };
    leaving.add(entry);
  };
  const setPreset = (preset: BackgroundPreset) => {
    if (destroyed || !preset || typeof preset.mount !== 'function' || preset === state.current.preset) return;
    state.current = framed({ ...state.current, preset });
    const old = run;
    run = mount(!!old && !still());
    if (old) retire(old);
  };

  run = mount(false);

  // Optional universal BPM / Web Audio beat driver for field-driven presets (zero overhead when audio is false).
  let beatTimer: ReturnType<typeof setInterval> | null = null;
  let audioRaf = 0;
  let audioCtx: AudioContext | null = null;
  let ownsAudioCtx = false;
  let unwatchAudioVis: (() => void) | null = null;
  const stopAudioDriver = () => {
    if (unwatchAudioVis) { unwatchAudioVis(); unwatchAudioVis = null; }
    if (beatTimer !== null) { clearInterval(beatTimer); beatTimer = null; }
    if (audioRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(audioRaf); audioRaf = 0; }
    if (audioCtx && ownsAudioCtx) { void audioCtx.close().catch(() => {}); }
    audioCtx = null;
    ownsAudioCtx = false;
  };
  const syncAudioDriver = () => {
    stopAudioDriver();
    const src = state.current.audio !== undefined ? state.current.audio : state.current.preset.audio ?? false;
    if (destroyed || paused || still() || !src || !run?.field) return;
    const isHidden = () => typeof document !== 'undefined' && !!document.hidden;
    if (typeof src === 'object' && 'bpm' in src && src.bpm > 0) {
      const intervalMs = Math.max(180, Math.round(60_000 / Math.min(240, src.bpm)));
      const strength = num(src.reactivity, 0.55, 0.1, 1);
      beatTimer = setInterval(() => {
        if (!destroyed && !paused && !isHidden() && run?.field) run.field.pulse({ strength });
      }, intervalMs);
      return;
    }
    if (typeof src === 'object' && typeof requestAnimationFrame === 'function') {
      let analyser: AnalyserNode | null = null;
      if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
        analyser = src;
      } else if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
        const bound = attachMediaAnalyser(src, 256);
        if (bound) {
          audioCtx = bound.ctx;
          ownsAudioCtx = false;
          analyser = bound.analyser;
        }
      } else if (typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
        const g = typeof window !== 'undefined' ? window : globalThis;
        const AC = (g as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
          ?? (g as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          try {
            audioCtx = new AC();
            ownsAudioCtx = true;
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            audioCtx.createMediaStreamSource(src).connect(analyser);
            if (typeof audioCtx.resume === 'function') void audioCtx.resume().catch(() => {});
          } catch {
            if (audioCtx) { void audioCtx.close().catch(() => {}); audioCtx = null; }
            ownsAudioCtx = false;
            analyser = null;
          }
        }
      }
      if (!analyser) return;
      const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      let prevBass = 0, lastHit = 0;
      const watch = (now: number) => {
        audioRaf = 0;
        if (destroyed || paused || isHidden() || !analyser || !run?.field) return;
        audioRaf = requestAnimationFrame(watch);
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        const n = Math.max(1, Math.min(8, bins.length));
        for (let i = 0; i < n; i++) sum += bins[i];
        const bass = sum / (n * 255);
        if (bass > 0.52 && bass - prevBass > 0.08 && now - lastHit > 160) {
          lastHit = now;
          run.field.pulse({ strength: Math.min(1, bass) });
        }
        prevBass = bass * 0.7 + prevBass * 0.3;
      };
      const startWatch = () => {
        if (destroyed || paused || audioRaf || isHidden() || !analyser || !run?.field) return;
        audioRaf = requestAnimationFrame(watch);
      };
      const stopWatch = () => {
        if (audioRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(audioRaf); audioRaf = 0; }
      };
      unwatchAudioVis = watchVisibility(() => {
        if (isHidden()) stopWatch();
        else startWatch();
      });
      startWatch();
    }
  };
  syncAudioDriver();

  const handle: BackgroundHandle = {
    get supported() { return !!run && !destroyed; },
    get field() { return destroyed ? null : run?.field ?? null; },
    get canvas() { return destroyed ? null : run?.canvas ?? null; },
    get seekable() { return !destroyed && !!(run?.seek || run?.field?.seek); },
    get preset() { return state.current.preset; },
    update(next) {
      if (destroyed || !next) return;
      const { preset, ...rest } = next;
      if ('poster' in rest) picture = rest.poster;
      const prevParams = state.current.params;
      const merged = mergeOptions(state.current, rest);
      if (rest.params && prevParams) {
        merged.params = Object.fromEntries(
          Object.entries({ ...prevParams, ...rest.params }).filter(([, v]) => v !== undefined),
        ) as Partial<Record<string, number>>;
      }
      state.current = framed(merged);
      if (rest.poster && state.current.poster) setPosterSource(state, rest.poster);
      if (preset && preset !== state.current.preset) { setPreset(preset); syncAudioDriver(); return; }
      if (!run) return;
      const prevField = run.field;
      run.canvas.style.opacity = opacity();
      run.refresh();
      if ('audio' in rest || 'reducedMotion' in rest || run.field !== prevField) syncAudioDriver();
    },
    play() { if (destroyed || !paused) return; paused = false; run?.play(); syncAudioDriver(); },
    resume() { handle.play(); },
    pause() { if (destroyed) return; paused = true; run?.pause(); stopAudioDriver(); },
    seek(seconds: number) {
      if (destroyed || !Number.isFinite(seconds)) return;
      const t = Math.max(0, seconds);
      if (run?.seek) { run.seek(t); return; }
      const f = run?.field as (GlyphField & { seek?(s: number): void }) | null;
      if (f?.seek) { f.seek(t); return; }
      run?.refresh();
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      const t = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.max(0, seconds) : undefined;
      if (run?.renderFrame) { run.renderFrame(t); return; }
      const f = run?.field as (GlyphField & { seek?(s: number): void; renderFrame?(s?: number): void }) | null;
      if (t !== undefined) {
        if (run?.seek) run.seek(t);
        else f?.seek?.(t);
      }
      if (f?.renderFrame) f.renderFrame(t);
      else if (f) f.redraw();
      else run?.refresh();
    },
    renderFrameAt(seconds: number) {
      if (destroyed || !Number.isFinite(seconds)) return;
      handle.renderFrame(Math.max(0, seconds));
    },
    renderFrameIndex(frameIndex: number, fps?: number) {
      if (destroyed || !Number.isFinite(frameIndex)) return;
      const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0
        ? fps
        : (typeof state.current.fps === 'number' && Number.isFinite(state.current.fps) && state.current.fps > 0 ? state.current.fps : 30);
      handle.renderFrame(Math.max(0, frameIndex / rate));
    },
    setPreset(next) { setPreset(next); syncAudioDriver(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopAudioDriver();
      for (const entry of leaving) { clearTimeout(entry.timer); entry.run.destroy(); swapped = true; }
      leaving.clear();
      run?.destroy();
      run = null;
      if (swapped) { restyle('position', own.position); restyle('isolation', own.isolation); }
      disposeKit(state);
    },
  };
  return handle;
}

/** The field's `clear` for a preset: a text-shaped map for rects, a soft oval round an element, or the preset's own. */
export function clearOf(s: BackgroundSettings, zone: Omit<FieldClearElement, 'element'>, fallback: GlyphFieldOptions['clear'] = false): GlyphFieldOptions['clear'] {
  const clear = s.clear;
  if (typeof clear === 'function' || Array.isArray(clear)) return { rects: clear as BackgroundClearRects, ...s.clearMap };
  return clear ? { element: clear as HTMLElement, ...zone } : fallback;
}
