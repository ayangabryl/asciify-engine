import type { BackgroundContext, BackgroundPreset, BackgroundRun, BackgroundSettings } from '../background';
import { SHADER_PALETTES, type ShaderPaletteName } from '../shader-palettes';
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

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function singleColorToFiveStops(color: string): string[] | null {
  const rgb = hexToRgb(color);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  return [
    toHex(r * 0.06 + 6, g * 0.06 + 7, b * 0.06 + 10),
    toHex(r * 0.34, g * 0.34, b * 0.34),
    toHex(r * 0.76, g * 0.76, b * 0.76),
    toHex(r, g, b),
    toHex(r + (255 - r) * 0.72, g + (255 - g) * 0.72, b + (255 - b) * 0.72),
  ];
}

function resolveOptions(spec: ShaderSpec, context: BackgroundContext) {
  const s: BackgroundSettings = context.settings();
  let palette: WrappedPalette = spec.palette;
  if (s.ramp && s.ramp.length >= 2) {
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

  let finish: WrappedFinish = s.finish ?? spec.finish;
  if (!s.finish) {
    if (s.mark === 'dot') finish = 'halftone';
    else if (s.dither > 0.05) finish = 'bayer';
    else if (s.charset && (spec.finish === 'grain' || spec.finish === 'gradient' || spec.finish === 'halftone')) {
      finish = 'hybrid';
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
