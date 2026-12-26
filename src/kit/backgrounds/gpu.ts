import type { FieldClearZone, FieldEffect, FieldHover as AllFieldHover, FieldScene, GlyphField, GlyphFieldOptions } from '../../field';
import { DEFAULT_FIELD_POST, DEFAULT_FIELD_SETTINGS } from '../../field/field-model';
import { isShaderHover, isShaderTap } from '../../field/pointer-looks';
import { clearOf, type BackgroundContext, type BackgroundMark, type BackgroundPreset, type BackgroundRun, type BackgroundSettings } from '../background';
import { resolveColor } from '../core';
import { mountPageField, type PageField } from '../page-field';
import { SHADER_PALETTES, singleColorToFiveStops } from '../shader-palettes';
import type { WrappedFinish } from '../wrapped-field';
import { mountCpuField, wantsCpuField } from './cpu';

export type FieldHover = AllFieldHover;

/** Deterministic playback / capture options forwarded to `GlyphFieldOptions` when present. */
export function deterministicOptions(s: BackgroundSettings): Record<string, unknown> {
  return {
    ...(s.time !== undefined ? { time: s.time } : {}),
    ...(s.frame !== undefined ? { frame: s.frame } : {}),
    ...(s.fps !== undefined ? { fps: s.fps } : {}),
    ...(s.seed !== undefined ? { seed: s.seed } : {}),
    ...(s.allowSoftware !== undefined ? { allowSoftware: s.allowSoftware } : {}),
    ...(s.preserveDrawingBuffer !== undefined ? { preserveDrawingBuffer: s.preserveDrawingBuffer } : {}),
  };
}

/** The pointer response for a GPU preset: off, the preset's own, or the one you name. */
export const hoverOf = (s: BackgroundSettings, own: FieldHover): FieldHover => (s.cursor === false ? 'none' : typeof s.cursor === 'string' ? s.cursor as FieldHover : own);

/** Injects an explicit `accent` color into the resolved shader ramp without mutating the input array. */
export function applyAccentToRamp(ramp: readonly string[] | undefined, accentHex: string | undefined): string[] | undefined {
  if (!ramp) return undefined;
  const out = [...ramp];
  if (accentHex && out.length > 0) {
    if (out.length >= 4) out[3] = accentHex;
    else out[out.length - 1] = accentHex;
  }
  return out;
}

const RESETTABLE_FIELD_DEFAULTS: Record<string, unknown> = {
  highlight: 'auto',
  post: DEFAULT_FIELD_POST,
  invert: false,
  depth: false,
  scope: 'all',
  sample: 'area',
  glyphOrder: 'tone',
  saturation: DEFAULT_FIELD_SETTINGS.saturation,
  vignette: 0,
  brightness: 0,
  contrast: 1,
  gamma: 1,
  tap: DEFAULT_FIELD_SETTINGS.tap,
  hoverOptions: undefined,
  clickOptions: undefined,
  onClick: undefined,
  onHover: undefined,
  effects: [],
};

/**
 * Tracks optional overrides applied to a `GlyphField` so explicitly clearing them back to `undefined`
 * in `update()` resets `GlyphField` to clean defaults instead of leaving stale values stuck.
 */
export function createOverrideCleaner() {
  const active = new Set<string>();
  return (input: GlyphFieldOptions): GlyphFieldOptions => {
    const out = input.post ? { ...input, post: { ...DEFAULT_FIELD_POST, ...input.post } } : input;
    let resets: Record<string, unknown> | null = null;
    for (const key of active) {
      if (!(key in out) || (out as Record<string, unknown>)[key] === undefined) {
        if (!resets) resets = {};
        resets[key] = RESETTABLE_FIELD_DEFAULTS[key];
      }
    }
    for (const key of Object.keys(RESETTABLE_FIELD_DEFAULTS)) {
      if (key in out && (out as Record<string, unknown>)[key] !== undefined) {
        active.add(key);
      } else if (resets && key in resets) {
        active.delete(key);
      }
    }
    return resets ? ({ ...resets, ...out } as GlyphFieldOptions) : out;
  };
}

/**
 * Runs a GPU field preset under the host's content; `look` is the site's look for the ground, and `graphite` its default ink.
 * `glyphs` lets a halftone preset take the global look: the cells it draws characters in once a look asks for them.
 */
export function mountField(context: BackgroundContext, look: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions, graphite: { light: string; dark: string }, glyphs?: (s: BackgroundSettings) => GlyphFieldOptions, letters: string | null = LETTERS, own: BackgroundSettings['cursor'] = true): BackgroundRun | null {
  const cleanOverrides = createOverrideCleaner();
  // `texture: 'letters'` on a preset that draws a ramp: the same picture in scattered letters, in the firmer ink they need.
  const asLetters = (s: BackgroundSettings, mine: GlyphFieldOptions) => s.texture === 'letters' && mine.mark !== 'dot' && mine.glyphOrder !== 'scatter';
  const shaderRampOf = (s: BackgroundSettings, dark: boolean, surface: WrappedFinish): string[] | undefined => {
    if (s.ramp) return s.ramp;
    if (surface === 'plain') return undefined;
    const customInk = context.ink(dark);
    if (customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891') {
      const synth = singleColorToFiveStops(customInk);
      if (synth) return synth;
    }
    return [...SHADER_PALETTES['thermal-violet']];
  };
  const full = (s: BackgroundSettings, dark: boolean): GlyphFieldOptions => {
    const mine = look(s, dark);
    let surface: WrappedFinish = s.finish ?? mine.surface ?? 'plain';
    if (!s.finish && s.dither > 0.05 && !s.mark && !s.charset && surface !== 'plain') {
      surface = 'bayer';
    }
    const accentHex = s.accent ? (resolveColor(s.accent, context.host) ?? s.accent) : undefined;
    const baseRamp = s.ramp ?? (mine.ramp && mine.ramp.length ? mine.ramp : shaderRampOf(s, dark, surface));
    const ramp = applyAccentToRamp(baseRamp, accentHex);
    const shaderChars = surface === 'ascii' || surface === 'hybrid' || surface === 'mercury' || surface === 'prism' || surface === 'foil' || surface === 'silk';
    // Opaque shader finishes need full [0..1] tonal headroom even on subtle plain-mode presets like Swell (contrast 0.62 / brightness -0.19).
    const shaderTone = surface !== 'plain' ? { contrast: Math.max(1.08, mine.contrast ?? 1), brightness: Math.max(0.02, mine.brightness ?? 0) } : {};
    const ditherMark = s.dither > 0.05 && !s.mark && !s.charset && surface === 'plain' && mine.mark !== 'dot' ? 'bayer' as const : undefined;
    const unified: GlyphFieldOptions = {
      ...(s.mark && s.mark !== 'glyph' && s.mark !== 'dot' ? { mark: s.mark } : ditherMark ? { mark: ditherMark } : {}),
      ...(s.dither > 0 ? { blend: 'on' as const } : {}),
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
    };
    return cleanOverrides({
      ...mine,
      ...shaderTone,
      ...(shaderChars && mine.mark === 'dot' && !s.mark ? { mark: 'glyph' as const, charset: s.charset ?? RAMP, ...glyphCells(s) } : {}),
      ...(asLetters(s, mine) ? lettersLook(s, letters) : {}),
      ramp: ramp ?? [],
      surface,
      ...unified,
      ...pointerLook(s, own, [...(mine.effects ?? []), ...(s.effects ?? [])]),
      ...s.look,
    });
  };
  const inkFor = (dark: boolean) => { const s = context.settings(), g = asLetters(s, look(s, dark)) ? SIM_GRAPHITE : graphite; return dark ? g.dark : g.light; };
  // No hardware graphics: the same scene on a 2D canvas, so the background still moves.
  if (wantsCpuField(context)) return mountCpuField({ context, look: dark => full(context.settings(), dark), graphite: () => ({ light: inkFor(false), dark: inkFor(true) }) });
  let page: PageField | null = null;
  page = mountPageField({
    host: context.host,
    kit: context.kit,
    layer: 'under',
    glyphs: glyphs && (() => glyphs(context.settings())),
    look: dark => full(context.settings(), dark),
    ink: dark => context.ink(dark) ?? inkFor(dark),
    reducedMotion: context.reducedMotion,
    onFail: () => { page = null; context.onFail(); },
  });
  if (!page) return null;
  const last = page.canvas;
  return {
    get field() { return page?.field ?? null; },
    get canvas() { return page?.canvas ?? last; },
    refresh() { page?.refresh(); },
    play() { page?.field.play(); },
    pause() { page?.field.pause(); },
    seek(seconds: number) { (page?.field as (GlyphField & { seek?(s: number): void }) | undefined)?.seek?.(seconds); },
    renderFrame(seconds?: number) {
      const f = page?.field as (GlyphField & { seek?(s: number): void; renderFrame?(s?: number): void }) | undefined;
      if (typeof seconds === 'number' && Number.isFinite(seconds)) f?.seek?.(seconds);
      if (f?.renderFrame) f.renderFrame(seconds);
      else f?.redraw();
    },
    destroy() { page?.destroy(); page = null; },
  };
}

/** Letters and digits for the `'letters'` texture: every cell keeps one, and the tone sets how brightly it shows. */
export const LETTERS = ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** The plain ramp a simulation takes with `texture: 'ramp'`. */
export const RAMP = ' .:-=+*#';
/** The `'letters'` cells: fine, twice as tall as wide, each letter drawn at the tone's strength. */
export const lettersLook = (s: BackgroundSettings, charset: string | null = LETTERS): GlyphFieldOptions => ({
  glyphOrder: 'scatter', cellAspect: 0.5, glyphScale: 0.78, blend: 'off', ...(s.charset ?? charset ? { charset: (s.charset ?? charset)! } : {}),
});
/** A firmer graphite for letters: the tone is carried in opacity, so the ink is the brightest a letter gets. */
export const SIM_GRAPHITE = { light: '#3f3d39', dark: '#d2cfc8' };
const INTERACTIVE = 'button, a, input, select, summary, textarea, label';

/** A click the field answers itself (a shader tap by name, `'depth'`, or an effect of the page's own) rather than the preset's ring. */
export const ownsTap = (s: BackgroundSettings): boolean => s.tap === 'depth' || isShaderTap(s.tap) || (!!s.tap && typeof s.tap === 'object');

/**
 * What a background's `hover`/`cursor` and `click`/`tap` add to its field: any field hover or click by name,
 * custom effects from `defineHover` / `defineClick`, and extra `effects` after `base`. `own` is the preset's default cursor.
 */
export function pointerLook(s: BackgroundSettings, own: BackgroundSettings['cursor'] = true, base: readonly FieldEffect[] = []): Pick<GlyphFieldOptions, 'hover' | 'tap' | 'effects'> {
  const c = s.cursor === true || s.cursor === undefined ? own : s.cursor;
  const hover = c && typeof c === 'object' ? c : null, tap = s.tap && typeof s.tap === 'object' ? s.tap : null;
  const extra = [...base, ...(hover ? [hover] : []), ...(tap ? [tap] : [])];
  const namedHover = c === 'fluid' || c === 'lantern' || c === 'trail' || c === 'loupe' || c === 'reveal' || c === 'none' || isShaderHover(c);
  return {
    ...(namedHover ? { hover: c } : (hover || c === false) ? { hover: 'none' as const } : {}),
    ...(isShaderTap(s.tap) || s.tap === 'depth' ? { tap: s.tap } : {}),
    ...(extra.length ? { effects: extra } : {}),
  };
}

/** Narrow screens are tall, so finer shapes keep the drift from emptying out above the copy. */
export const narrow = () => typeof innerWidth === 'number' && innerWidth < 760;

/** The scene presets draw thin lines and sparse marks, so they take a firmer graphite than the dense grounds. */
export const SCENE_GRAPHITE = { light: '#86847e', dark: '#7c7a74' };

/** Lighter graphite for the GPU grounds, which draw every glyph at full ink (the site's FIELD_INK). */
export const FIELD_GRAPHITE = { light: '#8f8d86', dark: '#64625d' };

/** Characters unless dots/another mark are asked for, or dots are the preset's own and no characters were given. */
export const markOf = (s: BackgroundSettings, own: BackgroundMark): BackgroundMark => s.mark ?? (s.charset || s.look?.charset ? 'glyph' : own);

/** The cells the glyph presets draw characters in: the site's mono at its drift proportions. */
export const glyphCells = (s: BackgroundSettings): GlyphFieldOptions => ({
  font: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace', fontWeight: 400, cellSize: s.cellSize, cellAspect: 0.62, glyphScale: 0.86,
});
/** Square cells for the halftone. */
export const dotCells = (s: BackgroundSettings): GlyphFieldOptions => ({ cellSize: s.cellSize, cellAspect: 1, dotScale: 0.68 });

/** A soft oval in the middle, kept quiet for a headline when no `clear` element is given. */
// The pointer's response keeps most of its strength inside the quiet middle, so the background answers where people move.
export const MIDDLE: FieldClearZone = { x: 0.18, y: 0.2, width: 0.64, height: 0.6, feather: 0.3, shape: 'ellipse', pointer: 0.8 };

export interface ScenePreset {
  /** A short id (what a `BackgroundConfig` names), a display name and a one-line description for pickers. */
  id: string; name: string; description: string;
  /** Default character size in CSS px, default speed (1), whether it answers the pointer (true) and the canvas opacity (1). */
  cellSize: number; speed?: number; cursor?: boolean; opacity?: number;
  /** The field's generated motion: one of `FIELD_SCENES`, or `'none'` when `tune` supplies `effects` or a `source` of your own. */
  scene: FieldScene;
  /** Its own ramp, empty to dense. */
  charset: string;
  /** What it draws by default. Default `glyph`. */
  mark?: BackgroundMark;
  /** The pointer response: one of the field's hovers (`FIELD_HOVERS`) or your own from `defineHover`. */
  hover: FieldHover | FieldEffect;
  /** The quiet zone without a `clear` element; `false` for scenes that keep their own. */
  middle?: FieldClearZone | false;
  /** How far round a `clear` element the field fades. Default 0.3 of the shorter side. */
  feather?: number;
  graphite?: { light: string; dark: string };
  /** Letters charset used when `texture: 'letters'` is set (`null` keeps the preset's own charset). Default `LETTERS`. */
  letters?: string | null;
  /** The scene's own tone and pointer settings. */
  tune?: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions;
  /** Runs beside the field (the pointer drops of `ripple`); returns its cleanup. */
  extra?: (context: BackgroundContext, run: BackgroundRun) => () => void;
}

/** A GPU scene background: characters or dots, the global look, the pointer response off with `cursor: false`, and a quiet zone. */
export function scenePreset(spec: ScenePreset): BackgroundPreset {
  const { scene, charset, hover, middle = MIDDLE, feather = 0.3, graphite = SCENE_GRAPHITE } = spec, own = spec.mark ?? 'glyph';
  const builtin = typeof hover === 'string';
  return {
    id: spec.id, name: spec.name, description: spec.description, cellSize: spec.cellSize, speed: spec.speed ?? 1, cursor: spec.cursor ?? true, opacity: spec.opacity,
    mount(context) {
      const run = mountField(context, (s, dark) => {
        const mark = markOf(s, own);
        return {
          scene, color: 'ink', shade: 0, background: 'transparent', vignette: 0, speed: s.speed, maxPixelRatio: 2, levels: 'none', blend: 'on',
          ...(mark === 'dot' ? { mark: 'dot', ...dotCells(s) } : { mark, charset: s.charset ?? charset, ...glyphCells(s) }),
          hover: hoverOf(s, builtin ? hover : 'lantern'), lantern: { radius: 0.16, strength: 0.75, trail: 0.9, follow: 9 }, trail: { strength: 1, radius: 0.42 },
          fluid: { radius: 0.09, refraction: 0.03, glow: 0.6 },
          clear: clearOf(s, { padding: 0, feather, shape: 'ellipse', pointer: 0.8 }, middle),
          ...spec.tune?.(s, dark),
        };
      }, graphite, own === 'dot' ? s => ({ ...glyphCells(s), charset }) : undefined, spec.letters === undefined ? LETTERS : spec.letters, builtin ? true : hover as BackgroundSettings['cursor']);
      if (!run) return run;
      // A click on the open ground sends one ring through the scene, unless `tap: false` or `cursor: false`.
      const { host } = context;
      const tap = (event: PointerEvent) => {
        const s = context.settings();
        if (event.button !== 0 || s.tap === false || ownsTap(s) || s.cursor === false || (typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE))) return;
        const box = run.canvas.getBoundingClientRect();
        const strength = typeof s.clickOptions?.strength === 'number' && Number.isFinite(s.clickOptions.strength) ? Math.max(0, s.clickOptions.strength) : 1;
        run.field?.pulse({ x: event.clientX - box.left, y: event.clientY - box.top, strength });
      };
      host.addEventListener('pointerdown', tap);
      const stop = spec.extra?.(context, run);
      const destroy = run.destroy.bind(run);
      return Object.assign(run, { destroy() { host.removeEventListener('pointerdown', tap); stop?.(); destroy(); } });
    },
  };
}
