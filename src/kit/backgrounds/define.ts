import type {
  ClickOptions,
  FieldColor,
  FieldEffect,
  FieldEffectParams,
  FieldFit,
  FieldMark,
  FieldPostOptions,
  FieldSource,
  GlyphField,
  GlyphFieldOptions,
  HoverOptions,
} from '../../field';
import {
  clearOf,
  type BackgroundAudio,
  type BackgroundClick,
  type BackgroundHover,
  type BackgroundOptions,
  type BackgroundPreset,
  type BackgroundRun,
  type BackgroundSettings,
} from '../background';
import { resolveDeterministicTime } from '../../field/field-model';
import { defineEffect, isDark, mountSurface, resolveColor, type PaintFrame } from '../core';
import { SHADER_PALETTES, resolveShaderPalette, singleColorToFiveStops, type ShaderPaletteName } from '../shader-palettes';
import type { WrappedFinish } from '../wrapped-field';
import { mountCpuField, wantsCpuField, type CpuField } from './cpu';
import {
  FIELD_GRAPHITE,
  LETTERS,
  SCENE_GRAPHITE,
  applyAccentToRamp,
  createOverrideCleaner,
  deterministicOptions,
  dotCells,
  glyphCells,
  hoverOf,
  lettersLook,
  markOf,
  mountField,
  ownsTap,
  pointerLook,
  scenePreset,
  type FieldHover,
  type ScenePreset,
} from './gpu';
import { SCATTER_LOOK, simPreset, type SimSpec, type Simulation } from './sim';

const SCATTER_TUNE = SCATTER_LOOK.tune;
const INTERACTIVE = 'button, a, input, select, summary, textarea, label';

/** A simulation you write: the interaction design of a background. See `Simulation` for what it implements. */
export type BackgroundSimulation = Simulation;

/** Frame state passed to a custom 2D Canvas painter background (`defineBackground({ id, paint })`). */
export interface BackgroundPaintFrame extends PaintFrame {
  /** Elapsed time in seconds since mount (scaled by `speed`). */
  readonly time: number;
  /** Frame delta in seconds (clamped to <= 0.05 s, scaled by `speed`). */
  readonly dt: number;
  /** Current pointer position in normalized `[0..1]` canvas coordinates. */
  readonly pointer: { readonly x: number; readonly y: number; readonly active: boolean };
  /** Recent clicks within the last 4 seconds in normalized `[0..1]` coordinates. */
  readonly clicks: readonly { readonly x: number; readonly y: number; readonly age: number }[];
  /** Live resolved background settings (`speed`, `cellSize`, `charset`, `finish`, ...). */
  readonly settings: BackgroundSettings;
}

/** Shared defaults every `defineBackground()` authoring mode supports. */
type SharedCustomDefaults = {
  id: string;
  name?: string;
  description?: string;
  cellSize?: number;
  speed?: number;
  opacity?: number;
  /** Default pointer hover (built-in name, `false`, or custom `defineHover()`). */
  hover?: BackgroundHover;
  /** Default hover parameter overrides. */
  hoverOptions?: HoverOptions;
  /** Default click / tap response (built-in name, `false`, or custom `defineClick()`). */
  click?: BackgroundClick;
  /** Default click parameter overrides. */
  clickOptions?: ClickOptions;
  /** Default surface finish (`'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'`). */
  finish?: WrappedFinish;
  /** Default palette (CSS hex, named shader palette, or 2–6 stop array). */
  palette?: string | ShaderPaletteName | readonly string[];
  /** Default mark (`'glyph'`, `'dot'`, or any of the 23 `FIELD_MARKS`). */
  mark?: FieldMark;
  /** Default post-processing passes. */
  post?: Partial<FieldPostOptions>;
  /** Default audio / BPM reactivity. */
  audio?: BackgroundAudio;
  /** Enable on-device 3D depth guidance (`SpatialUNetV2`). */
  depth?: boolean;
};

/** 1. Scene preset: wraps one of the built-in GPU scenes (or `scene: 'none'` with `effects` in `tune`). */
export type SceneBackgroundSpec = SharedCustomDefaults &
  Omit<ScenePreset, 'id' | 'name' | 'description' | 'cellSize' | 'hover' | 'scene' | 'mark' | 'speed' | 'opacity'> &
  Partial<Pick<ScenePreset, 'scene'>>;

/** 2. Simulation preset: stateful CPU tone-grid simulation with memory, pointer & click hooks. */
export type SimulationBackgroundSpec = SharedCustomDefaults &
  Omit<SimSpec, 'id' | 'name' | 'description' | 'cellSize' | 'create' | 'charset' | 'mark' | 'speed' | 'opacity'> & {
    /** Makes the simulation; `seed` is the same on every visit, so its ambient structure can be too. */
    simulation: (seed: number) => BackgroundSimulation;
    /** Characters from empty to dense, or the letters each cell picks from. Default: letters and digits. */
    charset?: string;
  };

/**
 * 3. Custom GLSL shader background: write a few lines of GLSL that set `tone` (0–1) and optionally `ink` / `inkAmount`.
 * Runs natively on Asciify's shared WebGL2 pipeline with every charset, all 23 marks, all 11 finishes, all hovers,
 * all clicks, and clear zones automatically.
 */
export type ShaderBackgroundSpec<P extends FieldEffectParams = FieldEffectParams> = SharedCustomDefaults & {
  /** GLSL snippet writing `tone` (0–1) and optionally `ink` (`vec3`) + `inkAmount` (0–1). Reads `uv`, `cell`, `aspect`, `time`, `pointer`, `pointerOn`, `velocity`, `pressed`, `hash`, `noise`, `fbm`, `params.*`. */
  shader: string;
  /** Optional GLSL displacement snippet writing `at` (`vec2`). */
  displace?: string;
  /** Optional live numeric parameters exposed as `params.<name>` in GLSL (up to 8). */
  params?: P;
  /** Whether the shader animates over `time`. Default `true`. */
  animate?: boolean;
  /** Characters from empty to dense. Default `' .·:-=+*#%@'`. */
  charset?: string;
  /** Optional default ink for light & dark themes. */
  graphite?: { light: string; dark: string };
  /** Extra field tuning. */
  tune?: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions;
};

/**
 * 4. Custom 2D Canvas painter background: draw anything with standard Canvas2D (`ctx.arc`, `ctx.fillText`, particles,
 * generative art) and Asciify converts it live into GPU ASCII / Braille / Dots / Bayer / Hybrid / Mercury / Silk!
 */
export type PaintBackgroundSpec = SharedCustomDefaults & {
  /** Paints one frame onto `ctx` (white = dense glyph, RGB = source colour when `color: 'source'`). Return `false` to pause once settled; returning `void` or `true` keeps animating. */
  paint: (ctx: CanvasRenderingContext2D, frame: BackgroundPaintFrame) => boolean | void;
  /** Source canvas resolution multiplier (pixels per CSS px, default `0.5`, capped cleanly for speed). */
  resolution?: number | ((w: number, h: number) => [number, number]);
  /** Characters from empty to dense. Default `' .·:-=+*#%@'`. */
  charset?: string;
  /** `'ink'` (monochrome/ramp, default) or `'source'` (preserve painted RGB colours). */
  color?: FieldColor;
  /** Optional default ink for light & dark themes. */
  graphite?: { light: string; dark: string };
};

/** 5. Custom media / live source background: turn any image, video, or Three.js/WebGL canvas into a reusable `BackgroundPreset`. */
export type SourceBackgroundSpec = SharedCustomDefaults & {
  /** Image URL, video URL, `HTMLImageElement`, `HTMLVideoElement`, `HTMLCanvasElement`, or `ImageBitmap`. */
  source: FieldSource;
  /** True when `source` is a canvas redrawn every frame (e.g. Three.js or generative canvas). */
  live?: boolean;
  /** `'cover'` (default) or `'contain'`. */
  fit?: FieldFit;
  /** `'ink'` (default) or `'source'` (preserve media RGB colours). */
  color?: FieldColor;
  /** Characters from empty to dense. Default `' .·:-=+*#%@'`. */
  charset?: string;
  /** Extra field tuning. */
  tune?: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions;
};

/** Everything `defineBackground()` accepts: scene, simulation, custom GLSL shader, 2D canvas painter, or media source. */
export type BackgroundSpec =
  | SceneBackgroundSpec
  | SimulationBackgroundSpec
  | ShaderBackgroundSpec
  | PaintBackgroundSpec
  | SourceBackgroundSpec;

function defaultSingleInk(palette: SharedCustomDefaults['palette']): string | undefined {
  return typeof palette === 'string' && !resolveShaderPalette(palette) ? palette : undefined;
}

function applyPresetDefaults(s: BackgroundSettings, defaults: SharedCustomDefaults, rawAudio?: BackgroundAudio): BackgroundSettings {
  const finish = s.finish ?? defaults.finish;
  let ramp = s.ramp;
  if (!ramp && defaults.palette) {
    const resolved = resolveShaderPalette(defaults.palette);
    if (resolved) ramp = resolved;
    else if (typeof defaults.palette === 'string' && finish && finish !== 'plain') {
      ramp = singleColorToFiveStops(defaults.palette) ?? undefined;
    }
  }
  const hover = s.cursor === true && defaults.hover !== undefined ? defaults.hover : s.cursor;
  const tap = s.tap === undefined && defaults.click !== undefined ? (defaults.click === true ? undefined : defaults.click === 'none' ? false : defaults.click) : s.tap;
  const audio = rawAudio === undefined && defaults.audio !== undefined ? defaults.audio : s.audio;
  return {
    ...s,
    cursor: hover,
    hover,
    hoverOptions: defaults.hoverOptions || s.hoverOptions ? { ...defaults.hoverOptions, ...s.hoverOptions } : undefined,
    tap,
    click: tap,
    clickOptions: defaults.clickOptions || s.clickOptions ? { ...defaults.clickOptions, ...s.clickOptions } : undefined,
    finish,
    ramp,
    mark: s.mark ?? defaults.mark,
    post: defaults.post || s.post ? { ...defaults.post, ...s.post } : undefined,
    audio,
    depth: s.depth ?? defaults.depth,
  };
}

function wrapDefaults(preset: BackgroundPreset, defaults: SharedCustomDefaults): BackgroundPreset {
  const hasDefaults = defaults.hover !== undefined || defaults.click !== undefined || defaults.hoverOptions || defaults.clickOptions
    || defaults.finish !== undefined || defaults.palette !== undefined || defaults.mark !== undefined || defaults.post !== undefined || defaults.depth !== undefined || defaults.audio !== undefined;
  if (!hasDefaults) return preset;
  const fallbackInk = defaultSingleInk(defaults.palette);
  return {
    ...preset,
    ...(defaults.audio !== undefined ? { audio: defaults.audio } : {}),
    mount(context) {
      return preset.mount({
        ...context,
        settings: () => applyPresetDefaults(context.settings(), defaults, (context.kit.current as BackgroundOptions | undefined)?.audio),
        ink: dark => context.ink(dark) ?? fallbackInk,
      });
    },
  };
}

function shaderBackgroundPreset(spec: ShaderBackgroundSpec): BackgroundPreset {
  const id = spec.id;
  const name = spec.name ?? id;
  const description = spec.description ?? '';
  const cellSize = spec.cellSize ?? 11;
  const charset = spec.charset ?? ' .·:-=+*#%@';
  const shaderEffect = defineEffect({
    name: `bg-${id.replace(/[^\w-]/g, '-')}`,
    params: spec.params,
    displace: spec.displace,
    shade: spec.shader,
    animate: spec.animate ?? true,
    depth: !!spec.depth,
  });
  const base = scenePreset({
    id,
    name,
    description,
    cellSize,
    speed: spec.speed ?? 1,
    cursor: spec.hover !== false && spec.hover !== 'none',
    opacity: spec.opacity,
    scene: 'none',
    charset,
    mark: spec.mark ?? 'glyph',
    hover: typeof spec.hover === 'string' && spec.hover !== 'none' ? spec.hover : typeof spec.hover === 'object' ? spec.hover : 'lantern',
    graphite: spec.graphite ?? SCENE_GRAPHITE,
    tune: (s, dark) => {
      const extra = spec.tune?.(s, dark) ?? {};
      return {
        ...extra,
        effects: [shaderEffect, ...(extra.effects ?? [])],
      };
    },
  });
  return wrapDefaults(base, spec);
}

function paintBackgroundPreset(spec: PaintBackgroundSpec): BackgroundPreset {
  const id = spec.id;
  const name = spec.name ?? id;
  const description = spec.description ?? '';
  const cellSize = spec.cellSize ?? 11;
  const charset = spec.charset ?? ' .·:-=+*#%@';
  const graphite = spec.graphite ?? FIELD_GRAPHITE;

  const fallbackInk = defaultSingleInk(spec.palette);

  return {
    id,
    name,
    description,
    cellSize,
    speed: spec.speed ?? 1,
    cursor: spec.hover !== false && spec.hover !== 'none',
    opacity: spec.opacity,
    ...(spec.audio !== undefined ? { audio: spec.audio } : {}),
    mount(context) {
      const { host } = context;
      const getSettings = () => applyPresetDefaults(context.settings(), spec, (context.kit.current as BackgroundOptions | undefined)?.audio);
      const getInk = (dark: boolean) => context.ink(dark) ?? fallbackInk;
      const fixedTime = () => {
        const s = getSettings();
        return resolveDeterministicTime({ time: s.time, frame: s.frame, fps: s.fps ?? 30 });
      };
      let lockedTime: number | undefined = fixedTime();
      let timeSec = lockedTime ?? 0, lastNow = 0;
      const pointer = { x: 0.5, y: 0.5, active: false };
      let clicks: { x: number; y: number; born: number }[] = [];
      let mountedDark: (() => boolean) | null = null;
      const cleanOverrides = createOverrideCleaner();

      const look = (): GlyphFieldOptions => {
        const s = getSettings();
        const dark = mountedDark ? mountedDark() : isDark(host);
        const surface = s.finish ?? 'plain';
        const shaderChars = surface === 'ascii' || surface === 'hybrid' || surface === 'mercury' || surface === 'prism' || surface === 'foil' || surface === 'silk';
        const baseMark = shaderChars && (s.mark ?? spec.mark) === 'dot' ? 'glyph' : markOf(s, spec.mark ?? 'glyph');
        const mark = s.dither > 0.05 && !s.mark && !s.charset && surface === 'plain' ? 'bayer' : baseMark;
        const accentHex = s.accent ? (resolveColor(s.accent, host) ?? s.accent) : undefined;
        let ramp: string[] | undefined = s.ramp;
        if (!ramp && surface !== 'plain') {
          const customInk = getInk(dark);
          ramp = (customInk && singleColorToFiveStops(customInk)) || [...SHADER_PALETTES['thermal-violet']];
        }
        ramp = applyAccentToRamp(ramp, accentHex);
        const useLetters = s.texture === 'letters' && mark !== 'dot' && s.glyphOrder === undefined;
        return cleanOverrides({
          color: spec.color ?? 'ink',
          shade: 0,
          background: 'transparent',
          levels: 'none',
          blend: s.dither > 0 ? 'on' : 'auto',
          maxPixelRatio: 2,
          hover: hoverOf(s, 'lantern'),
          ...(mark === 'dot' ? { mark: 'dot', ...dotCells(s) } : { mark, charset: s.charset ?? charset, ...glyphCells(s) }),
          ...(useLetters ? lettersLook(s) : {}),
          clear: clearOf(s, { padding: 0, feather: 0.3, shape: 'ellipse', pointer: 0.8 }),
          ramp: ramp ?? [],
          surface,
          ...(accentHex ? { highlight: accentHex } : {}),
          ...(s.hoverOptions ? { hoverOptions: s.hoverOptions } : {}),
          ...(s.clickOptions ? { clickOptions: s.clickOptions } : {}),
          ...(s.post ? { post: s.post } : {}),
          ...(s.depth !== undefined ? { depth: s.depth } : {}),
          ...(s.scope !== undefined ? { scope: s.scope } : {}),
          ...(s.sample !== undefined ? { sample: s.sample } : {}),
          ...(s.glyphOrder !== undefined ? { glyphOrder: s.glyphOrder } : {}),
          ...(s.brightness !== undefined ? { brightness: s.brightness } : {}),
          ...(s.contrast !== undefined ? { contrast: s.contrast } : {}),
          ...(s.gamma !== undefined ? { gamma: s.gamma } : {}),
          ...(s.invert !== undefined ? { invert: s.invert } : {}),
          ...(s.saturation !== undefined ? { saturation: s.saturation } : {}),
          ...(s.vignette !== undefined ? { vignette: s.vignette } : {}),
          ...(s.onClick ? { onClick: s.onClick } : {}),
          ...(s.onHover ? { onHover: s.onHover } : {}),
          ...(deterministicOptions(s) as GlyphFieldOptions),
          ...pointerLook(s, spec.hover ?? true, s.effects ?? []),
          ...s.look,
        });
      };

      const paint = (frame: PaintFrame) => {
        const s = getSettings();
        const fixed = lockedTime ?? fixedTime();
        const rawDt = lastNow ? Math.min(0.05, Math.max(0, frame.now - lastNow) / 1000) : 1 / 60;
        lastNow = frame.now;
        const dt = fixed !== undefined || frame.still ? 0 : rawDt * s.speed;
        timeSec = fixed !== undefined ? fixed : timeSec + dt;
        const now = frame.now;
        clicks = clicks.filter(c => now - c.born < 4000);
        const res = spec.paint(frame.pen, {
          ...frame,
          time: timeSec,
          dt,
          pointer: { ...pointer },
          clicks: clicks.map(c => ({ x: c.x, y: c.y, age: (now - c.born) / 1000 })),
          settings: s,
        });
        return fixed !== undefined || frame.still ? false : res !== false;
      };

      const resSpec = spec.resolution;
      const resolution = typeof resSpec === 'function'
        ? resSpec
        : typeof resSpec === 'number'
          ? (w: number, h: number): [number, number] => [Math.max(16, Math.round(w * resSpec)), Math.max(16, Math.round(h * resSpec))]
          : (w: number, h: number): [number, number] => [Math.max(16, Math.min(480, Math.round(w * 0.5))), Math.max(16, Math.min(480, Math.round(h * 0.5)))];
      const cpuMode = wantsCpuField(context);
      const surface = cpuMode
        ? mountCpuField({ context: { ...context, settings: getSettings, ink: getInk }, look, graphite: () => graphite, source: { resolution, paint } })
        : mountSurface({
          host,
          kit: context.kit,
          layer: 'under',
          look,
          resolution,
          paint,
          ink: dark => getInk(dark) ?? (dark ? graphite.dark : graphite.light),
          reducedMotion: context.reducedMotion,
          onFail: () => context.onFail(),
        });
      if (!surface) return null;
      if (!cpuMode && 'dark' in surface) mountedDark = surface.dark;

      const onMove = (e: PointerEvent) => {
        const box = host.getBoundingClientRect();
        if (!box.width || !box.height) return;
        pointer.x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
        pointer.y = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height));
        pointer.active = true;
        surface.kick();
      };
      const onLeave = () => { pointer.active = false; };
      const onDown = (e: PointerEvent) => {
        const s = getSettings();
        if (e.button !== 0 || s.tap === false || (typeof Element !== 'undefined' && e.target instanceof Element && !!e.target.closest(INTERACTIVE))) return;
        const box = host.getBoundingClientRect();
        if (!box.width || !box.height) return;
        clicks.push({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height, born: performance.now() });
        if (clicks.length > 4) clicks.shift();
        if (!ownsTap(s) && s.cursor !== false) {
          const strength = typeof s.clickOptions?.strength === 'number' && Number.isFinite(s.clickOptions.strength) ? Math.max(0, s.clickOptions.strength) : 1;
          surface.field?.pulse({ x: e.clientX - box.left, y: e.clientY - box.top, strength });
        }
        surface.kick();
      };
      host.addEventListener('pointermove', onMove, { passive: true });
      host.addEventListener('pointerleave', onLeave);
      host.addEventListener('pointerdown', onDown);

      const seek = (seconds: number) => {
        lockedTime = Math.max(0, seconds);
        timeSec = lockedTime;
        if ('seek' in surface && typeof (surface as CpuField).seek === 'function') {
          (surface as CpuField).seek!(lockedTime);
          return;
        }
        (surface.field as (GlyphField & { seek?(s: number): void }) | null)?.seek?.(lockedTime);
        surface.kick();
      };

      return {
        get field() { return surface.field; },
        get canvas() { return surface.canvas; },
        refresh: () => {
          const fixed = fixedTime();
          if (fixed !== undefined) { lockedTime = fixed; timeSec = fixed; }
          else if (lockedTime !== undefined && getSettings().time === undefined && getSettings().frame === undefined) lockedTime = undefined;
          surface.refresh();
        },
        play: () => { lockedTime = fixedTime(); lastNow = 0; surface.play(); },
        pause: () => surface.pause(),
        seek,
        renderFrame(seconds?: number) {
          if (typeof seconds === 'number' && Number.isFinite(seconds)) { seek(seconds); return; }
          if ('renderFrame' in surface && typeof (surface as CpuField).renderFrame === 'function') {
            (surface as CpuField).renderFrame!();
            return;
          }
          surface.kick();
          surface.field?.redraw();
        },
        destroy() {
          host.removeEventListener('pointermove', onMove);
          host.removeEventListener('pointerleave', onLeave);
          host.removeEventListener('pointerdown', onDown);
          surface.destroy();
        },
      };
    },
  };
}

function sourceBackgroundPreset(spec: SourceBackgroundSpec): BackgroundPreset {
  const id = spec.id;
  const name = spec.name ?? id;
  const description = spec.description ?? '';
  const cellSize = spec.cellSize ?? 11;
  const charset = spec.charset ?? ' .·:-=+*#%@';
  const base: BackgroundPreset = {
    id,
    name,
    description,
    cellSize,
    speed: spec.speed ?? 1,
    cursor: spec.hover !== false && spec.hover !== 'none',
    opacity: spec.opacity,
    mount(context) {
      const run = mountField(context, (s, dark) => {
        const mark = markOf(s, spec.mark ?? 'glyph');
        return {
          scene: 'none',
          source: spec.source,
          live: !!spec.live,
          fit: spec.fit ?? 'cover',
          color: spec.color ?? 'ink',
          background: 'transparent',
          speed: s.speed,
          maxPixelRatio: 2,
          ...(mark === 'dot' ? { mark: 'dot', ...dotCells(s) } : { mark, charset: s.charset ?? charset, ...glyphCells(s) }),
          hover: hoverOf(s, 'fluid'),
          clear: clearOf(s, { padding: 0, feather: 0.3, shape: 'ellipse', pointer: 0.8 }, false),
          ...spec.tune?.(s, dark),
        };
      }, SCENE_GRAPHITE);
      if (!run) return null;
      const { host } = context;
      const onDown = (event: PointerEvent) => {
        const s = context.settings();
        if (event.button !== 0 || s.tap === false || ownsTap(s) || s.cursor === false || (typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE))) return;
        const box = run.canvas.getBoundingClientRect();
        const strength = typeof s.clickOptions?.strength === 'number' && Number.isFinite(s.clickOptions.strength) ? Math.max(0, s.clickOptions.strength) : 1;
        run.field?.pulse({ x: event.clientX - box.left, y: event.clientY - box.top, strength });
      };
      host.addEventListener('pointerdown', onDown);
      const destroy = run.destroy.bind(run);
      return Object.assign(run, { destroy() { host.removeEventListener('pointerdown', onDown); destroy(); } });
    },
  };
  return wrapDefaults(base, spec);
}

/**
 * Author your own background preset with full parity with all 25 built-in presets (hover, click, custom hover/click,
 * finish, palette, charset, marks, clear zones, post-fx, audio, reduced motion, and CPU fallback).
 *
 * Five creative authoring modes:
 * 1. **GLSL shader**: `{ id, shader: 'tone = 0.5 + 0.5 * sin(uv.x * 8. + time);', finish: 'hybrid', hover: 'liquid-glass', click: 'gold-bloom' }`
 * 2. **2D Canvas painter**: `{ id, paint(ctx, frame) { ... }, charset: 'braille' }`
 * 3. **Media / live canvas source**: `{ id, source: '/hero.mp4' | threeCanvas, live: true, hover: 'fluid', click: 'surface' }`
 * 4. **Built-in scene**: `{ id, scene: 'swell', charset: ' .:acme', hover: 'lantern' }`
 * 5. **Stateful CPU simulation**: `{ id, simulation: (seed) => ({ resize, step, render, move, press }) }`
 */
export function defineBackground(spec: BackgroundSpec): BackgroundPreset {
  if (!spec || typeof spec.id !== 'string' || !spec.id) throw new TypeError('defineBackground() needs an id.');
  if ('shader' in spec && spec.shader !== undefined) {
    if (typeof spec.shader !== 'string' || !spec.shader.trim()) throw new TypeError('defineBackground(): `shader` must be a non-empty GLSL snippet.');
    return shaderBackgroundPreset(spec);
  }
  if ('paint' in spec && spec.paint !== undefined) {
    if (typeof spec.paint !== 'function') throw new TypeError('defineBackground(): `paint` must be a function.');
    return paintBackgroundPreset(spec);
  }
  if ('source' in spec && spec.source !== undefined) {
    return sourceBackgroundPreset(spec);
  }
  const named = { name: spec.name ?? spec.id, description: spec.description ?? '', cellSize: spec.cellSize ?? ('simulation' in spec ? 10 : 11) };
  if ('simulation' in spec && spec.simulation !== undefined) {
    if (typeof spec.simulation !== 'function') throw new TypeError('defineBackground(): `simulation` is a function that returns the simulation.');
    const { simulation, ...rest } = spec;
    const base = simPreset({ ...rest, ...named, charset: spec.charset ?? LETTERS, create: simulation, tune: rest.tune ?? SCATTER_TUNE });
    return wrapDefaults(base, spec);
  }
  const scene = spec as SceneBackgroundSpec;
  if (typeof scene.charset !== 'string' || !scene.charset) throw new TypeError('defineBackground() needs a charset, shader, paint, source, or simulation.');
  const sceneHover: FieldHover | FieldEffect = typeof scene.hover === 'string' && scene.hover !== 'none'
    ? scene.hover
    : typeof scene.hover === 'object' ? scene.hover : 'lantern';
  const base = scenePreset({ ...scene, ...named, hover: sceneHover, scene: scene.scene ?? 'none' });
  return wrapDefaults(base, spec);
}
