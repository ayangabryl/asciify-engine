import type { GlyphField, GlyphFieldOptions, FieldClearElement, FieldClearRects, FieldEffect } from '../field';
import { isShaderTap, type ShaderHover, type ShaderTap } from '../field/pointer-looks';
import { CHARACTER_SETS, resolveCharset } from '../studio/characters';
import { mergeOptions, prefersReduced, type KitHandle, type KitOptions } from './core';
import { disposeKit, ownsCharset, setPosterSource } from './core-live';
import { resolveShaderPalette, shaderPaletteAccent, type ShaderPaletteName } from './shader-palettes';
import type { WrappedFinish } from './wrapped-field';
import type { TapStyle } from '../surface/surface-tap';

/**
 * `true` follows the pointer with the preset's own response. Every preset also takes any of the field's shader hovers by name
 * (`'gravity'`, `'ripple'`, `'scatter'`, `'liquid-glass'`, `'gold-burnish'`, `'studio-light'`, `'silk-fold'`; see
 * `FIELD_HOVERS`) or one of your own from `defineHover`.
 */
export type BackgroundCursor = boolean | 'trail' | 'fluid' | 'lantern' | ShaderHover | FieldEffect;
/** What the GPU presets draw in each cell: characters, or halftone dots sized by the tone. */
export type BackgroundMark = 'glyph' | 'dot';
/** How the characters carry the picture: a ramp from empty to dense, or scattered letters lit by the tone. */
export type BackgroundTexture = 'ramp' | 'letters';
/** A named ramp from the engine's character sets, `'dots'`, or your own characters from empty to dense. */
export type BackgroundCharset = keyof typeof CHARACTER_SETS | 'dots' | (string & {});
/** Optional Web Audio or synthetic BPM driver shared across all 18 background presets (off by default). */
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
   * Pointer response. `false` turns it off: the background never reacts to the pointer. `true` keeps the preset's own response;
   * the GPU presets also take a named hover. Default: on for the presets that answer the cursor.
   */
  cursor?: BackgroundCursor;
  /**
   * How a click answers; every preset answers one. `false` turns clicks off and keeps the pointer response (`cursor: false`
   * turns both off). On the scene presets (`halo`, `drift`, `caustics` ...) a click sends one ring through the field, whichever
   * style is named. On the simulations (`shockwave`, `estuary`, `capillary`) `'ring'` is one front with the
   * same timing every time: `shockwave`'s default, a patchy ring of lit letters that opens fast, eases to a stop and breaks
   * into arcs as it fades (`estuary` a round glow, `capillary` a round flood). `'surface'` sends a damped wave over the preset's own field: it
   * slows and bends on dense areas and slips through open ones (`estuary`'s and `capillary`'s default).
   * Any of the field's shader taps by name (`'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`; see `FIELD_TAPS`) or any `FieldEffect`
   * (from `defineFieldEffect` / `defineHover`) replaces the preset's own answer: the effect reads each press through `tapAt(i)` /
   * `tapWave(...)` and draws it, the same on every preset.
   */
  tap?: TapStyle | false | ShaderTap | FieldEffect;
  /** GPU presets: characters (`'glyph'`) or halftone dots (`'dot'`). Default: the preset's own; a `charset` asks for characters. */
  mark?: BackgroundMark;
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
  /** Composable surface finish across every GPU & shader background (`'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone'`). */
  finish?: WrappedFinish;
  /** Optional audio or BPM pulse reactivity (`false` by default — zero unsolicited audio UI or sampling). */
  audio?: BackgroundAudio;
}

/** Content rects to keep clear, in viewport CSS px, or a function that returns them. */
export type BackgroundClearRects = FieldClearRects['rects'];

/** The settings a preset draws with, resolved from the options and the preset's defaults. */
export interface BackgroundSettings {
  speed: number;
  cellSize: number;
  charset: string | undefined;
  cursor: BackgroundCursor;
  /** The asked-for tap, `false` for no answer to clicks, or undefined for the preset's own default. */
  tap: TapStyle | false | ShaderTap | FieldEffect | undefined;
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
  /** Composable surface finish across every GPU & shader background (`'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone'`). */
  finish: WrappedFinish | undefined;
  /** Optional audio / BPM reactivity driver (false when disabled). */
  audio: BackgroundAudio;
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
  /** Mounts under the host's content; null when it cannot draw (no canvas at all, or no WebGL2 with `cpuFallback` off). */
  mount(context: BackgroundContext): BackgroundRun | null;
}

export interface BackgroundHandle extends KitHandle<BackgroundOptions> {
  /** The preset on screen. */
  readonly preset: BackgroundPreset;
  /** Cross-fades to another preset, keeping your options. Speed and size return to the new preset's defaults unless you set them. */
  setPreset(preset: BackgroundPreset): void;
}

const DOTS = ' ·∙•●';
const FADE_MS = 340;

const num = (value: number | undefined, fallback: number, lo: number, hi: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;

/** A named set, or your own characters; a custom ramp gains the empty first step the templates expect. */
export function backgroundCharset(charset: string | undefined): string | undefined {
  return charset === 'dots' ? DOTS : resolveCharset(charset);
}

/**
 * An animated ASCII background under an element's content: any of the /backgrounds presets, drawn the same way as on the site.
 * The curated presets drive the GPU glyph field, so they follow `setGlobalLook`; the deprecated canvas templates draw with a 2D canvas.
 */
export function background(element: HTMLElement, options: BackgroundOptions): BackgroundHandle {
  if (!options || !options.preset || typeof options.preset.mount !== 'function') {
    throw new TypeError('background() needs a preset, such as `aurora` imported from asciify-engine/kit.');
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
    return {
      speed: num(o.speed, p.speed, 0, 5),
      cellSize: num(o.cellSize, p.cellSize, 3, 96),
      charset: backgroundCharset(o.charset),
      // A `look.hover` of 'none' (the components dialog's Cursor: Off) turns the response off for every preset, canvas ones too.
      cursor: o.look?.hover === 'none' ? false : o.cursor ?? p.cursor,
      tap: o.tap === false || o.tap === 'ring' || o.tap === 'surface' || isShaderTap(o.tap) || (o.tap && typeof o.tap === 'object') ? o.tap : undefined,
      mark: o.mark === 'glyph' || o.mark === 'dot' ? o.mark : undefined,
      texture: o.texture === 'ramp' || o.texture === 'letters' ? o.texture : undefined,
      clear: o.clear ?? false,
      clearMap: { padding: num(o.clearPadding, 8, 0, 400), softness: num(o.clearSoftness, 28, 0, 600), strength: num(o.clearStrength, 0.85, 0, 1) },
      dither: num(o.dither, 0, 0, 1),
      accent: o.accent,
      ramp: resolveShaderPalette(o.palette) ?? undefined,
      text: o.text?.trim() || 'ASCIIFY',
      look: o.look,
      cpuFallback: o.cpuFallback !== false,
      finish: o.finish,
      audio: o.audio ?? false,
    };
  };
  const ink = (dark: boolean) => {
    const o = state.current, p = o.palette;
    const shaderStop = shaderPaletteAccent(p);
    if (shaderStop) return shaderStop;
    if (Array.isArray(p)) return p[p.length - 1];
    return (typeof p === 'string' ? p : (p as { light?: string; dark?: string } | undefined)?.[dark ? 'dark' : 'light']) ?? o.color ?? o.ink;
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
  const stopAudioDriver = () => {
    if (beatTimer !== null) { clearInterval(beatTimer); beatTimer = null; }
    if (audioRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(audioRaf); audioRaf = 0; }
    if (audioCtx) { void audioCtx.close().catch(() => {}); audioCtx = null; }
  };
  const syncAudioDriver = () => {
    stopAudioDriver();
    const src = state.current.audio;
    if (destroyed || paused || still() || !src || !run?.field) return;
    if (typeof src === 'object' && 'bpm' in src && src.bpm > 0) {
      const intervalMs = Math.max(180, Math.round(60_000 / Math.min(240, src.bpm)));
      const strength = num(src.reactivity, 0.55, 0.1, 1);
      beatTimer = setInterval(() => {
        if (!destroyed && !paused && run?.field) run.field.pulse({ strength });
      }, intervalMs);
      return;
    }
    if (typeof src === 'object' && typeof requestAnimationFrame === 'function') {
      let analyser: AnalyserNode | null = null;
      if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
        analyser = src;
      } else if (typeof AudioContext !== 'undefined') {
        try {
          audioCtx = new AudioContext();
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;
          if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
            const node = audioCtx.createMediaElementSource(src);
            node.connect(analyser);
            analyser.connect(audioCtx.destination);
          } else if (typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
            audioCtx.createMediaStreamSource(src).connect(analyser);
          }
        } catch { analyser = null; }
      }
      if (!analyser) return;
      const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      let prevBass = 0, lastHit = 0;
      const watch = (now: number) => {
        if (destroyed || paused || !analyser || !run?.field) return;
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
      audioRaf = requestAnimationFrame(watch);
    }
  };
  syncAudioDriver();

  const handle: BackgroundHandle = {
    get supported() { return !!run && !destroyed; },
    get field() { return destroyed ? null : run?.field ?? null; },
    get preset() { return state.current.preset; },
    update(next) {
      if (destroyed || !next) return;
      const { preset, ...rest } = next;
      if ('poster' in rest) picture = rest.poster;
      state.current = framed(mergeOptions(state.current, rest));
      if (rest.poster && state.current.poster) setPosterSource(state, rest.poster);
      if (preset && preset !== state.current.preset) { setPreset(preset); syncAudioDriver(); return; }
      if (!run) return;
      run.canvas.style.opacity = opacity();
      run.refresh();
      if ('audio' in rest) syncAudioDriver();
    },
    play() { if (destroyed || !paused) return; paused = false; run?.play(); syncAudioDriver(); },
    pause() { if (destroyed) return; paused = true; run?.pause(); stopAudioDriver(); },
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
