import type { FieldScene } from '../../field';
import { clearOf, type BackgroundContext, type BackgroundPreset, type BackgroundRun, type BackgroundSettings } from '../background';
import { isDark, resolveColor } from '../core';
import { watchTheme } from '../../field/field-gl';
import { SHADER_PALETTES, isShaderPaletteName, resolveShaderPalette, singleColorToFiveStops, type ShaderPaletteName } from '../shader-palettes';
import { wrappedField, type WrappedFinish, type WrappedPalette, type WrappedStyle } from '../wrapped-field';
import { wantsCpuField } from './cpu';
import { dotCells, glyphCells, hoverOf, mountField, ownsTap, SCENE_GRAPHITE } from './gpu';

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
    else if (s.dither > 0.05 && !s.charset && !s.mark) finish = 'bayer';
    else if ((s.charset || s.mark) && (spec.finish === 'grain' || spec.finish === 'gradient' || spec.finish === 'halftone')) {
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
      const ink = customInk && !isShaderPaletteName(customInk)
        ? customInk
        : (dark ? PLAIN_GRAPHITE.dark : PLAIN_GRAPHITE.light);
      palette = [ink, ink, ink, ink, ink];
    }
  } else if (s.ramp && s.ramp.length >= 2) {
    palette = [...s.ramp];
  } else {
    const customInk = context.ink(isDark(context.host));
    if (customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891') {
      const named = resolveShaderPalette(customInk);
      if (named) {
        palette = named;
      } else {
        const synth = singleColorToFiveStops(customInk);
        if (synth) palette = synth;
      }
    }
  }

  if (s.accent) {
    const accentHex = resolveColor(s.accent, context.host) ?? s.accent;
    const stops = Array.isArray(palette)
      ? [...palette]
      : [...(resolveShaderPalette(palette) ?? SHADER_PALETTES['thermal-violet'])];
    if (stops.length >= 4) stops[3] = accentHex;
    else if (stops.length > 0) stops[stops.length - 1] = accentHex;
    palette = stops;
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

const INTERACTIVE = 'button, a, input, select, summary, textarea, label';

/**
 * When a caller passes any unified field feature (named/custom hover, named/custom click, hoverOptions, clickOptions,
 * custom effects, post-fx, non-basic marks, text clear rects, depth, callbacks, or `look`), run the shader background
 * through the unified GPU GlyphField pipeline so ALL 25 backgrounds share 100% identical capabilities.
 */
function needsUnifiedField(s: BackgroundSettings): boolean {
  return typeof s.cursor === 'string'
    || (typeof s.cursor === 'object' && s.cursor !== null)
    || s.tap === false
    || (s.tap !== undefined && s.tap !== 'ring')
    || !!s.hoverOptions
    || !!s.clickOptions
    || !!s.effects?.length
    || !!s.post
    || (!!s.mark && s.mark !== 'glyph' && s.mark !== 'dot')
    || typeof s.clear === 'function'
    || Array.isArray(s.clear)
    || !!s.depth
    || !!s.scope
    || !!s.sample
    || !!s.glyphOrder
    || s.brightness !== undefined
    || s.contrast !== undefined
    || s.gamma !== undefined
    || s.invert !== undefined
    || s.saturation !== undefined
    || s.vignette !== undefined
    || s.texture !== undefined
    || s.time !== undefined
    || s.frame !== undefined
    || s.seed !== undefined
    || s.allowSoftware !== undefined
    || s.preserveDrawingBuffer !== undefined
    || (!!s.look && Object.keys(s.look).length > 0)
    || !!s.onClick
    || !!s.onHover;
}

function mountUnifiedShader(spec: ShaderSpec, context: BackgroundContext): BackgroundRun | null {
  const scene = spec.style as FieldScene;
  const run = mountField(context, (s, dark) => {
    let finish = s.finish ?? spec.finish;
    if (!s.finish) {
      if (s.mark === 'dot') finish = 'halftone';
      else if (s.dither > 0.05 && !s.charset && !s.mark) finish = 'bayer';
      else if ((s.charset || s.mark) && (spec.finish === 'grain' || spec.finish === 'gradient' || spec.finish === 'halftone')) {
        finish = 'hybrid';
      }
    }
    const defaultRamp = resolveShaderPalette(spec.palette) ?? [...SHADER_PALETTES['thermal-violet']];
    let ramp: string[];
    if (s.ramp && s.ramp.length >= 2) {
      ramp = [...s.ramp];
    } else if (finish === 'plain') {
      ramp = [];
    } else {
      const customInk = context.ink(dark);
      const synth = customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891'
        ? resolveShaderPalette(customInk) ?? singleColorToFiveStops(customInk)
        : null;
      ramp = [...(synth ?? defaultRamp)];
    }
    if (s.accent && ramp.length > 0) {
      const accentHex = resolveColor(s.accent, context.host) ?? s.accent;
      if (ramp.length >= 4) ramp[3] = accentHex;
      else ramp[ramp.length - 1] = accentHex;
    }
    const mark = s.mark ?? (finish === 'halftone' ? 'dot' : 'glyph');
    return {
      scene,
      color: 'ink',
      shade: 0,
      background: 'transparent',
      vignette: 0,
      speed: s.speed,
      maxPixelRatio: 2,
      levels: 'none',
      blend: 'on',
      mark,
      surface: finish,
      ramp,
      charset: s.charset ?? ' .·:-=+*#%@',
      ...(mark === 'dot' ? dotCells(s) : glyphCells(s)),
      hover: hoverOf(s, 'fluid'),
      lantern: { radius: 0.16, strength: 0.75, trail: 0.9, follow: 9 },
      trail: { strength: 1, radius: 0.42 },
      fluid: { radius: 0.09, refraction: 0.03, glow: 0.6 },
      clear: clearOf(s, { padding: 0, feather: 0.3, shape: 'ellipse', pointer: 0.8 }, false),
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
      let unified = needsUnifiedField(context.settings()) || wantsCpuField(context);
      let isPaused = false;
      const mountWrapped = (): BackgroundRun | null => {
        if (wantsCpuField(context)) return null;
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
          seek(seconds: number) {
            handle.seek(seconds);
          },
          renderFrame(seconds?: number) {
            handle.renderFrame(seconds);
          },
          destroy() {
            unwatchTheme();
            handle.destroy();
            if (ownPos) host.style.setProperty('position', ownPos); else host.style.removeProperty('position');
            if (ownIso) host.style.setProperty('isolation', ownIso); else host.style.removeProperty('isolation');
          },
        };
      };

      const swapTo = (wantUnified: boolean): boolean => {
        const prev = active;
        const prevOpacity = prev?.canvas.style.opacity ?? '';
        const next = wantUnified ? mountUnifiedShader(spec, context) : mountWrapped();
        if (!next) return false;
        if (prevOpacity) next.canvas.style.opacity = prevOpacity;
        if (isPaused) next.pause();
        prev?.destroy();
        active = next;
        unified = wantUnified;
        return true;
      };

      let active = unified ? mountUnifiedShader(spec, context) : mountWrapped();
      if (!active && !unified) {
        unified = true;
        active = mountUnifiedShader(spec, context);
      }
      if (!active) return null;

      return {
        get field() { return active?.field ?? null; },
        get canvas() { return active!.canvas; },
        refresh() {
          const wantUnified = needsUnifiedField(context.settings()) || wantsCpuField(context);
          if (wantUnified !== unified && swapTo(wantUnified)) return;
          active?.refresh();
        },
        play() { isPaused = false; active?.play(); },
        pause() { isPaused = true; active?.pause(); },
        seek(seconds: number) {
          active?.seek?.(seconds);
        },
        renderFrame(seconds?: number) {
          if (active?.renderFrame) active.renderFrame(seconds);
          else if (typeof seconds === 'number') active?.seek?.(seconds);
        },
        destroy() { active?.destroy(); active = null; },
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
