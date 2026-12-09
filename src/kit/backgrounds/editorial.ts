import type { BackgroundContext, BackgroundPreset, BackgroundRun } from '../background';
import { wrappedField, type WrappedFieldOptions, type WrappedFinish, type WrappedPalette, type WrappedStyle } from '../wrapped-field';

export interface EditorialPresetSpec {
  id: string;
  name: string;
  description: string;
  style: WrappedStyle;
  finish: WrappedFinish;
  defaultPalette: WrappedPalette;
  cellSize: number;
  speed: number;
}

const KNOWN_PALETTES = new Set<string>(['wrapped-acid', 'wrapped-solar', 'editorial-ink', 'cyanotype', 'riso-vermilion', 'phosphor']);

function resolveEditorialPalette(ink: string | undefined, fallback: WrappedPalette): WrappedPalette {
  if (!ink) return fallback;
  if (KNOWN_PALETTES.has(ink)) return ink as WrappedPalette;
  return fallback;
}

function resolveAudio(audio: BackgroundContext['kit']['current'] extends { audio?: infer A } ? A : unknown): Pick<WrappedFieldOptions, 'audio' | 'bpm' | 'reactivity'> {
  if (!audio || audio === false) return { audio: null, bpm: 0, reactivity: 0 };
  if (typeof audio === 'object' && 'bpm' in audio && typeof (audio as { bpm: number }).bpm === 'number') {
    const a = audio as { bpm: number; reactivity?: number };
    return { audio: null, bpm: a.bpm, reactivity: a.reactivity ?? 0.65 };
  }
  return { audio: audio as HTMLMediaElement | MediaStream | AnalyserNode, bpm: 0, reactivity: 0.7 };
}

/** Wraps Asciify's domain-warped editorial shader (topographic / ribbon / zine) as a unified BackgroundPreset. */
export function editorialPreset(spec: EditorialPresetSpec): BackgroundPreset {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    cellSize: spec.cellSize,
    speed: spec.speed,
    cursor: true,
    opacity: 1,
    mount(context: BackgroundContext): BackgroundRun | null {
      const buildOptions = (): WrappedFieldOptions => {
        const s = context.settings();
        const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
        const audioOpts = resolveAudio(s.audio);
        const finish: WrappedFinish =
          s.mark === 'dot' ? 'halftone'
            : s.dither > 0.25 ? 'bayer'
            : spec.finish;
        return {
          style: spec.style,
          finish,
          palette: resolveEditorialPalette(context.ink(dark), spec.defaultPalette),
          charset: s.charset,
          cellSize: s.cellSize,
          speed: s.speed,
          interactive: s.cursor !== false,
          clear: s.clear instanceof HTMLElement ? s.clear : Boolean(s.clear),
          reducedMotion: context.reducedMotion(),
          lazy: context.kit.current.lazy,
          ...audioOpts,
        };
      };

      const mounted = wrappedField(context.host, buildOptions());
      const canvas = context.host.querySelector<HTMLCanvasElement>('canvas');
      if (!canvas) {
        mounted.destroy();
        context.onFail();
        return null;
      }

      return {
        field: null,
        canvas,
        refresh() { mounted.update(buildOptions()); },
        play() { mounted.play(); },
        pause() { mounted.pause(); },
        destroy() { mounted.destroy(); },
      };
    },
  };
}
