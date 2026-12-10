/**
 * Shared 5-stop procedural shader palettes (ground -> shadow -> mid -> accent -> peak).
 * Used uniformly across `background()`, `wrappedField()`, and `voiceOrb()` so every
 * Asciify surface speaks the same rich color vocabulary.
 */
export const SHADER_PALETTES = {
  aurora: ['#0c1630', '#2563eb', '#8b5cf6', '#c4b5fd', '#e0f2fe'],
  ember: ['#1c0c07', '#c2410c', '#f97316', '#fbbf24', '#fff7ed'],
  cobalt: ['#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff'],
  'wrapped-acid': ['#07080a', '#1638f5', '#f02997', '#1ed760', '#f4f7ec'],
  'wrapped-solar': ['#0b090a', '#4c1dff', '#ff4f17', '#ffcb2e', '#fff8e6'],
  cyanotype: ['#061124', '#10346e', '#2d76d6', '#8ec7fa', '#f0f7ff'],
  'riso-vermilion': ['#140907', '#7a190e', '#e8481e', '#f5ac6e', '#fcf3e8'],
  phosphor: ['#040906', '#0b381e', '#17a354', '#69ff9f', '#e8fff0'],
  'editorial-ink': ['#f4f1ea', '#d6cfc2', '#8f887b', '#383530', '#121110'],
} as const;

export type ShaderPaletteName = keyof typeof SHADER_PALETTES;

export function isShaderPaletteName(value: unknown): value is ShaderPaletteName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SHADER_PALETTES, value);
}

/**
 * Resolves a named shader palette or multi-stop hex array (2-6 stops) to a mutable `string[]` ramp,
 * or `null` when the input is a single CSS color or `{ light, dark }` pair.
 */
export function resolveShaderPalette(palette: unknown): string[] | null {
  if (isShaderPaletteName(palette)) return [...SHADER_PALETTES[palette]];
  if (Array.isArray(palette) && palette.length >= 2) {
    const clean = palette.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 6);
    return clean.length >= 2 ? clean : null;
  }
  return null;
}

/**
 * Returns the glowing mid-highlight accent stop of a shader palette for single-ink / CPU fallbacks.
 */
export function shaderPaletteAccent(palette: unknown): string | undefined {
  const stops = resolveShaderPalette(palette);
  if (!stops) return undefined;
  return stops[Math.min(stops.length - 1, Math.max(1, stops.length - 2))];
}

/**
 * Reusable Web Audio AnalyserNode cache keyed by HTMLMediaElement so swapping tracks or
 * re-attaching an `<audio>` element across components never throws InvalidStateError.
 */
const MEDIA_ANALYSERS = typeof WeakMap !== 'undefined'
  ? new WeakMap<HTMLMediaElement, { ctx: AudioContext; analyser: AnalyserNode }>()
  : null;

export function attachMediaAnalyser(
  src: HTMLMediaElement,
  fftSize = 256,
): { ctx: AudioContext; analyser: AnalyserNode } | null {
  if (typeof window === 'undefined') return null;
  const cached = MEDIA_ANALYSERS?.get(src);
  if (cached) {
    if (cached.ctx.state === 'suspended') {
      void cached.ctx.resume().catch(() => {});
    }
    return cached;
  }
  const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    const ctx = new AC();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0.78;
    const node = ctx.createMediaElementSource(src);
    node.connect(analyser);
    analyser.connect(ctx.destination);
    const entry = { ctx, analyser };
    MEDIA_ANALYSERS?.set(src, entry);
    return entry;
  } catch {
    return null;
  }
}
