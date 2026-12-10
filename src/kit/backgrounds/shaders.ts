import type { BackgroundContext, BackgroundPreset, BackgroundRun, BackgroundSettings } from '../background';
import { isDark } from '../core';
import { watchTheme } from '../../field/field-gl';
import { SHADER_PALETTES, singleColorToFiveStops, type ShaderPaletteName } from '../shader-palettes';
import { wrappedField, type WrappedFinish, type WrappedPalette, type WrappedStyle } from '../wrapped-field';

interface ShaderSpec {
  id: string;
  name: string;
  description: string;
  style: WrappedStyle;
  finish: WrappedFinish;
  palette: ShaderPaletteName;
  cellSize: number;
  speed: number;
}

const PLAIN_GRAPHITE = { light: '#86847e', dark: '#7c7a74' };

function resolveOptions(spec: ShaderSpec, context: BackgroundContext) {
  const s: BackgroundSettings = context.settings();
  let finish: WrappedFinish = s.finish ?? spec.finish;
  if (!s.finish) {
    if (s.mark === 'dot') finish = 'halftone';
    else if (s.dither > 0.05) finish = 'bayer';
    else if (s.charset && (spec.finish === 'grain' || spec.finish === 'gradient' || spec.finish === 'halftone')) {
      finish = 'hybrid';
    }
  }

  let palette: WrappedPalette = spec.palette;
  if (finish === 'plain') {
    if (s.ramp && s.ramp.length >= 2) {
      palette = [...s.ramp];
    } else {
      const dark = isDark(context.host);
      const customInk = context.ink(dark);
      const ink = customInk && !Object.prototype.hasOwnProperty.call(SHADER_PALETTES, customInk)
        ? customInk
        : (dark ? PLAIN_GRAPHITE.dark : PLAIN_GRAPHITE.light);
      palette = [ink, ink, ink, ink, ink];
    }
  } else if (s.ramp && s.ramp.length >= 2) {
    palette = [...s.ramp];
  } else {
    const customInk = context.ink(true);
    if (customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891') {
      if (Object.prototype.hasOwnProperty.call(SHADER_PALETTES, customInk)) {
        palette = customInk as ShaderPaletteName;
      } else {
        const synth = singleColorToFiveStops(customInk);
        if (synth) palette = synth;
      }
    }
  }

  const audio = s.audio;
  const bpm = audio && typeof audio === 'object' && 'bpm' in audio ? audio.bpm : 0;
  const reactivity = audio && typeof audio === 'object' && 'bpm' in audio ? (audio.reactivity ?? 0.65) : 0.72;
  const mediaAudio = audio && typeof audio === 'object' && !('bpm' in audio) ? audio : null;

  return {
    style: spec.style,
    finish,
    palette,
    charset: s.charset ?? ' .·:-=+*#%@',
    cellSize: s.cellSize,
    speed: s.speed,
    bpm,
    audio: mediaAudio,
    reactivity,
    interactive: s.cursor !== false,
    clear: typeof HTMLElement !== 'undefined' && s.clear instanceof HTMLElement ? s.clear : false,
    reducedMotion: context.reducedMotion(),
    lazy: context.kit.current.lazy !== false,
  };
}

function shaderPreset(spec: ShaderSpec): BackgroundPreset {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    cellSize: spec.cellSize,
    speed: spec.speed,
    cursor: true,
    opacity: 1,
    mount(context: BackgroundContext): BackgroundRun | null {
      const host = context.host;
      const ownPos = host.style.getPropertyValue('position');
      const ownIso = host.style.getPropertyValue('isolation');
      if (typeof getComputedStyle === 'function' && getComputedStyle(host).position === 'static') {
        host.style.setProperty('position', 'relative');
      }
      host.style.setProperty('isolation', 'isolate');

      const handle = wrappedField(host, resolveOptions(spec, context));
      const canvas = handle.canvas;
      if (!handle.supported || !canvas) {
        handle.destroy();
        if (ownPos) host.style.setProperty('position', ownPos); else host.style.removeProperty('position');
        if (ownIso) host.style.setProperty('isolation', ownIso); else host.style.removeProperty('isolation');
        return null;
      }
      canvas.style.zIndex = '-1';
      const unwatchTheme = watchTheme(() => handle.update(resolveOptions(spec, context)));

      return {
        field: null,
        canvas,
        refresh() {
          handle.update(resolveOptions(spec, context));
        },
        play() {
          handle.play();
        },
        pause() {
          handle.pause();
        },
        destroy() {
          unwatchTheme();
          handle.destroy();
          if (ownPos) host.style.setProperty('position', ownPos); else host.style.removeProperty('position');
          if (ownIso) host.style.setProperty('isolation', ownIso); else host.style.removeProperty('isolation');
        },
      };
    },
  };
}

/** Sweeping multi-stop liquid shader ribbons etched with any Asciify character set (ASCII, Kanji, Katakana, Braille, Blocks). */
export const shaderRibbon = shaderPreset({
  id: 'shaderRibbon',
  name: 'Shader Ribbon',
  description: 'Sweeping multi-stop liquid shader folds etched with any character set, dither, or grain.',
  style: 'ribbon',
  finish: 'hybrid',
  palette: 'wrapped-acid',
  cellSize: 10,
  speed: 1,
});

/** Seismic topographic contour shader in rich editorial palettes across ASCII, Kanji, Braille, Bayer, or film grain. */
export const shaderTopo = shaderPreset({
  id: 'shaderTopo',
  name: 'Shader Topo',
  description: 'Full-color seismic topographic shader contours rendered in characters, halftone, or grain.',
  style: 'topographic',
  finish: 'ascii',
  palette: 'wrapped-solar',
  cellSize: 10,
  speed: 1,
});

/** Kinetic orbital shader plates with 45° lithographic halftone, Bayer dither, or character matrices. */
export const shaderZine = shaderPreset({
  id: 'shaderZine',
  name: 'Shader Zine',
  description: 'Kinetic orbital shader plates in 45° halftone, ordered dither, or optical characters.',
  style: 'zine',
  finish: 'halftone',
  palette: 'aurora',
  cellSize: 10,
  speed: 1,
});

/** Tactile 35mm analog film grain over sweeping liquid shader folds — ideal for editorial cards, covers, and dark heroes. */
export const shaderGrain = shaderPreset({
  id: 'shaderGrain',
  name: 'Film Grain',
  description: 'Sweeping editorial liquid gradients finished in tactile 35mm analog film grain.',
  style: 'ribbon',
  finish: 'grain',
  palette: 'riso-vermilion',
  cellSize: 10,
  speed: 0.9,
});

/** False-color thermal arcs rising from top and bottom edges over animated 24fps monochrome 35mm film grain. */
export const shaderArcs = shaderPreset({
  id: 'shaderArcs',
  name: 'Thermal Arcs',
  description: 'Mirrored false-color thermal ripples rising from top and bottom edges in moving 35mm film grain.',
  style: 'arcs',
  finish: 'grain',
  palette: 'thermal-violet',
  cellSize: 10,
  speed: 1,
});

/** Diagonal false-color heat ribbons sweeping opposite corners over matte darkroom grain, leaving the center clear. */
export const shaderThermal = shaderPreset({
  id: 'shaderThermal',
  name: 'Thermal Ribbons',
  description: 'Sweeping diagonal false-color heat ribbons across matte film grain, calm through the middle.',
  style: 'thermal',
  finish: 'grain',
  palette: 'thermal-lime',
  cellSize: 10,
  speed: 1,
});

/** Broad curved false-color spectrum crescents over moving 35mm monochrome grain — works in Grain, Hybrid, ASCII, or Kanji. */
export const shaderPrism = shaderPreset({
  id: 'shaderPrism',
  name: 'Thermal Prism',
  description: 'Broad curved spectrum heat bands floating over moving monochrome film grain.',
  style: 'prism',
  finish: 'grain',
  palette: 'thermal-prism',
  cellSize: 10,
  speed: 1,
});
