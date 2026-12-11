import type { FieldClearZone, FieldEffect, FieldScene, GlyphFieldOptions } from '../../field';
import { isPremiumClick, isPremiumHover, type PremiumClickName } from '../../field/premium-names';
import { clickEffect, hoverEffect, isHoverEffectName, premiumHover } from '../core';
import { clearOf, type BackgroundContext, type BackgroundMark, type BackgroundPreset, type BackgroundRun, type BackgroundSettings } from '../background';
import { mountPageField, type PageField } from '../page-field';
import { SHADER_PALETTES, singleColorToFiveStops } from '../shader-palettes';
import { mountCpuField, wantsCpuField } from './cpu';

export type FieldHover = 'trail' | 'fluid' | 'lantern' | 'none';

/** The pointer response for a GPU preset: off, the preset's own, or the one you name. */
export const hoverOf = (s: BackgroundSettings, own: FieldHover): FieldHover => (s.cursor === false ? 'none' : s.cursor === 'trail' || s.cursor === 'fluid' || s.cursor === 'lantern' ? s.cursor : own);

/**
 * Runs a GPU field preset under the host's content; `look` is the site's look for the ground, and `graphite` its default ink.
 * `glyphs` lets a halftone preset take the global look: the cells it draws characters in once a look asks for them.
 */
export function mountField(context: BackgroundContext, look: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions, graphite: { light: string; dark: string }, glyphs?: (s: BackgroundSettings) => GlyphFieldOptions, letters: string | null = LETTERS, own: BackgroundSettings['cursor'] = true): BackgroundRun | null {
  // `texture: 'letters'` on a preset that draws a ramp: the same picture in scattered letters, in the firmer ink they need.
  const asLetters = (s: BackgroundSettings, mine: GlyphFieldOptions) => s.texture === 'letters' && mine.mark !== 'dot' && mine.glyphOrder !== 'scatter';
  // A hover written as an effect (a named one, or your own from `defineHover`) replaces the field's own pointer response.
  // `own` is the preset's default when it is one of these. One effect is kept per name, so its program is compiled once.
  const effectOf = cursorEffects(own);
  const shaderRampOf = (s: BackgroundSettings, dark: boolean): string[] | undefined => {
    if (s.ramp) return s.ramp;
    if (!s.finish || s.finish === 'plain') return undefined;
    const customInk = context.ink(dark);
    if (customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891') {
      const synth = singleColorToFiveStops(customInk);
      if (synth) return synth;
    }
    return [...SHADER_PALETTES['thermal-violet']];
  };
  const full = (s: BackgroundSettings, dark: boolean): GlyphFieldOptions => {
    const mine = look(s, dark), effect = effectOf(s), tapFx = tapEffectOf(s);
    const surface = s.finish ?? 'plain';
    const ramp = shaderRampOf(s, dark);
    const shaderChars = surface === 'ascii' || surface === 'hybrid' || surface === 'mercury' || surface === 'prism' || surface === 'foil' || surface === 'silk';
    // Opaque shader finishes need full [0..1] tonal headroom even on subtle plain-mode presets like Swell (contrast 0.62 / brightness -0.19).
    const shaderTone = surface !== 'plain' ? { contrast: Math.max(1.08, mine.contrast ?? 1), brightness: Math.max(0.02, mine.brightness ?? 0) } : {};
    return {
      ...mine,
      ...shaderTone,
      ...(shaderChars && mine.mark === 'dot' ? { mark: 'glyph' as const, charset: s.charset ?? RAMP, ...glyphCells(s) } : {}),
      ...(asLetters(s, mine) ? lettersLook(s, letters) : {}),
      ramp: ramp ?? [],
      surface,
      ...(effect ? { hover: 'none' as const } : {}),
      ...(effect || tapFx ? { effects: [...(mine.effects ?? []), ...(effect ? [effect] : []), ...(tapFx ? [tapFx] : [])] } : {}),
      ...s.look,
    };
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

/**
 * The hover a background's `cursor` asks for when it is written as an effect: a named one (`'gravity'`, `'ripple'`,
 * `'scatter'`) or your own from `defineHover`; null for the field's built-in hovers. `own` is the preset's default. One
 * effect is kept per name, so its program is compiled once for the mount.
 */
const premiumClicks = new Map<PremiumClickName, FieldEffect>();
/** A click answered by an effect (a premium one by name, or the page's own) rather than the preset's ring. */
export const tapEffectOf = (s: BackgroundSettings): FieldEffect | null => {
  const tap = s.tap;
  if (tap && typeof tap === 'object') return tap;
  if (!isPremiumClick(tap)) return null;
  if (!premiumClicks.has(tap)) premiumClicks.set(tap, clickEffect(tap));
  return premiumClicks.get(tap)!;
};

export function cursorEffects(own: BackgroundSettings['cursor'] = true) {
  const made = new Map<string, FieldEffect>();
  return (s: BackgroundSettings): FieldEffect | null => {
    const c = s.cursor === true || s.cursor === undefined ? own : s.cursor;
    if (c && typeof c === 'object') return c;
    if (isPremiumHover(c)) {
      if (!made.has(c)) made.set(c, premiumHover(c));
      return made.get(c)!;
    }
    if (!isHoverEffectName(c)) return null;
    if (!made.has(c)) made.set(c, hoverEffect(c));
    return made.get(c)!;
  };
}

/** Narrow screens are tall, so finer shapes keep the drift from emptying out above the copy. */
export const narrow = () => typeof innerWidth === 'number' && innerWidth < 760;

/** The scene presets draw thin lines and sparse marks, so they take a firmer graphite than the dense grounds. */
export const SCENE_GRAPHITE = { light: '#86847e', dark: '#7c7a74' };

/** Lighter graphite for the GPU grounds, which draw every glyph at full ink (the site's FIELD_INK). */
export const FIELD_GRAPHITE = { light: '#8f8d86', dark: '#64625d' };

/** Characters unless dots are asked for, or are the preset's own and no characters were given. */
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
  /** The pointer response: one of the field's own, a named hover effect (`'gravity'`, `'ripple'`, `'scatter'`) or your own from `defineHover`. */
  hover: FieldHover | 'gravity' | 'ripple' | 'scatter' | FieldEffect;
  /** The quiet zone without a `clear` element; `false` for scenes that keep their own. */
  middle?: FieldClearZone | false;
  /** How far round a `clear` element the field fades. Default 0.3 of the shorter side. */
  feather?: number;
  graphite?: { light: string; dark: string };
  /** The scene's own tone and pointer settings. */
  tune?: (s: BackgroundSettings, dark: boolean) => GlyphFieldOptions;
  /** Runs beside the field (the pointer drops of `ripple`); returns its cleanup. */
  extra?: (context: BackgroundContext, run: BackgroundRun) => () => void;
}

/** A GPU scene background: characters or dots, the global look, the pointer response off with `cursor: false`, and a quiet zone. */
export function scenePreset(spec: ScenePreset): BackgroundPreset {
  const { scene, charset, hover, middle = MIDDLE, feather = 0.3, graphite = SCENE_GRAPHITE } = spec, own = spec.mark ?? 'glyph';
  const builtin = typeof hover === 'string' && !isHoverEffectName(hover);
  return {
    id: spec.id, name: spec.name, description: spec.description, cellSize: spec.cellSize, speed: spec.speed ?? 1, cursor: spec.cursor ?? true, opacity: spec.opacity,
    mount(context) {
      const run = mountField(context, (s, dark) => {
        const mark = markOf(s, own);
        return {
          scene, color: 'ink', shade: 0, background: 'transparent', vignette: 0, speed: s.speed, maxPixelRatio: 2, levels: 'none', blend: 'on',
          ...(mark === 'dot' ? { mark: 'dot', ...dotCells(s) } : { mark: 'glyph', charset: s.charset ?? charset, ...glyphCells(s) }),
          hover: hoverOf(s, builtin ? hover as FieldHover : 'lantern'), lantern: { radius: 0.16, strength: 0.75, trail: 0.9, follow: 9 }, trail: { strength: 1, radius: 0.42 },
          fluid: { radius: 0.09, refraction: 0.03, glow: 0.6 },
          clear: clearOf(s, { padding: 0, feather, shape: 'ellipse', pointer: 0.8 }, middle),
          ...spec.tune?.(s, dark),
        };
      }, graphite, own === 'dot' ? s => ({ ...glyphCells(s), charset }) : undefined, LETTERS, builtin ? true : hover as BackgroundSettings['cursor']);
      if (!run) return run;
      // A click on the open ground sends one ring through the scene, unless `tap: false` or `cursor: false`.
      const { host } = context;
      const tap = (event: PointerEvent) => {
        const s = context.settings();
        if (event.button !== 0 || s.tap === false || tapEffectOf(s) || s.cursor === false || (typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE))) return;
        const box = run.canvas.getBoundingClientRect();
        run.field?.pulse({ x: event.clientX - box.left, y: event.clientY - box.top, strength: 1 });
      };
      host.addEventListener('pointerdown', tap);
      const stop = spec.extra?.(context, run);
      const destroy = run.destroy.bind(run);
      return Object.assign(run, { destroy() { host.removeEventListener('pointerdown', tap); stop?.(); destroy(); } });
    },
  };
}
