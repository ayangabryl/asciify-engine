import { PALETTES, type UnifiedPaletteName } from '../taxonomy';
import { STUDIO_PALETTES } from '../studio/model';

/**
 * Shared 5-stop procedural shader palettes (ground -> shadow -> mid -> accent -> peak).
 * Used uniformly across `background()`, `wrappedField()`, and `voiceOrb()` so every
 * Asciify surface speaks the same rich color vocabulary.
 */
export const SHADER_PALETTES = {
  'thermal-violet': ['#1a1a1c', '#4d44c4', '#6aa0b0', '#5d851e', '#d2f5ea'],
  'thermal-lime': ['#1a1a1c', '#357a1c', '#e63c28', '#5e6cff', '#8cf2f6'],
  'thermal-prism': ['#1a1a1c', '#c9431e', '#269a57', '#2596f3', '#dcf6ff'],
  'wrapped-hyper': ['#080710', '#4321c8', '#ff2a85', '#1ed760', '#f7ff6b'],
  'wrapped-sunset': ['#120711', '#991862', '#ff3b30', '#ff9f1c', '#fff4d6'],
  'wrapped-cyan': ['#050a14', '#16347a', '#00d4ff', '#cdf564', '#f0fff4'],
  'wrapped-aura': ['#0d0816', '#5e35b1', '#ff5ea8', '#ff9966', '#ffefc4'],
  'wrapped-acid': ['#07080a', '#1638f5', '#f02997', '#1ed760', '#f4f7ec'],
  'wrapped-solar': ['#0b090a', '#4c1dff', '#ff4f17', '#ffcb2e', '#fff8e6'],
  aurora: ['#0c1630', '#2563eb', '#8b5cf6', '#c4b5fd', '#e0f2fe'],
  ember: ['#1c0c07', '#c2410c', '#f97316', '#fbbf24', '#fff7ed'],
  cobalt: ['#040a18', '#0d2b6b', '#1c56c4', '#69abff', '#eef6ff'],
  'sky-cobalt': ['#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff'],
  cyanotype: ['#061124', '#10346e', '#2d76d6', '#8ec7fa', '#f0f7ff'],
  'riso-vermilion': ['#140907', '#7a190e', '#e8481e', '#f5ac6e', '#fcf3e8'],
  phosphor: ['#040906', '#0b381e', '#17a354', '#69ff9f', '#e8fff0'],
  'editorial-ink': ['#f4f1ea', '#d6cfc2', '#8f887b', '#383530', '#121110'],
  // GPU-optimized WCAG 2.2 AAA (>=16.7:1) + Brettel/Viénot colorblind-verified OKLab palettes (min ΔE >= 0.23 across normal, protanopia, deuteranopia, tritanopia)
  'wcag-cobalt': ['#0a0b0f', '#0529b2', '#5b92fd', '#e89906', '#fefcfd'],
  'wcag-amber': ['#0a0b0f', '#4d20c1', '#ae3b11', '#fc9e0b', '#f6fefe'],
  'wcag-teal': ['#0a0b0f', '#104d81', '#2f9ffa', '#fa950e', '#e9fdfe'],
  'wcag-paper': ['#f5f2eb', '#8f90fe', '#1c25c2', '#c34808', '#121217'],
} as const;

export type ShaderPaletteName = keyof typeof SHADER_PALETTES;
/** Any curated named palette accepted by `resolveShaderPalette()` (`SHADER_PALETTES`, `PALETTES`, or `STUDIO_PALETTES`). */
export type AnyPaletteName = ShaderPaletteName | UnifiedPaletteName;

const parseHexRgb = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHexRgb = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** Samples or smoothly interpolates any 2+ stop palette into a 5-stop shader ramp. */
function toFiveStops(stops: readonly string[]): string[] {
  if (stops.length === 5) return [...stops];
  if (stops.length > 5) {
    const out: string[] = [];
    for (let i = 0; i < 5; i++) out.push(stops[Math.round((i / 4) * (stops.length - 1))]);
    return out;
  }
  const parsed = stops.map(parseHexRgb);
  if (parsed.some(c => !c)) {
    const out: string[] = [];
    for (let i = 0; i < 5; i++) out.push(stops[Math.round((i / 4) * (stops.length - 1))]);
    return out;
  }
  const rgb = parsed as [number, number, number][];
  const out: string[] = [];
  for (let i = 0; i < 5; i++) {
    const pos = (i / 4) * (rgb.length - 1);
    const lo = Math.floor(pos), hi = Math.min(rgb.length - 1, Math.ceil(pos)), t = pos - lo;
    const a = rgb[lo], b = rgb[hi];
    out.push(toHexRgb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t));
  }
  return out;
}

const namedPaletteStops = (name: string): readonly string[] | null => {
  if (Object.prototype.hasOwnProperty.call(PALETTES, name)) {
    return PALETTES[name as UnifiedPaletteName];
  }
  if (Object.prototype.hasOwnProperty.call(SHADER_PALETTES, name)) {
    return SHADER_PALETTES[name as keyof typeof SHADER_PALETTES];
  }
  if (Object.prototype.hasOwnProperty.call(STUDIO_PALETTES, name)) {
    const stops = STUDIO_PALETTES[name];
    return stops && stops.length >= 2 ? stops : null;
  }
  return null;
};

export function isShaderPaletteName(value: unknown): value is AnyPaletteName {
  return typeof value === 'string' && namedPaletteStops(value) !== null;
}

/**
 * Resolves a named shader palette (from `SHADER_PALETTES`, `PALETTES`, or `STUDIO_PALETTES`)
 * or multi-stop hex array (2-6 stops) to a mutable `string[]` ramp,
 * or `null` when the input is a single CSS color or `{ light, dark }` pair.
 */
export function resolveShaderPalette(palette: unknown): string[] | null {
  if (typeof palette === 'string') {
    const stops = namedPaletteStops(palette.trim());
    return stops ? toFiveStops(stops) : null;
  }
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
 * Expands a single `#rgb` / `#rrggbb` brand hex color into a rich 5-stop darkroom shader gradient
 * (deep ground -> shadow -> midtone -> brand ink -> luminous highlight).
 */
export function singleColorToFiveStops(color: string): string[] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const hex = (x: number, y: number, z: number) =>
    '#' + [x, y, z].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  return [
    hex(r * 0.06 + 6, g * 0.06 + 7, b * 0.06 + 10),
    hex(r * 0.34, g * 0.34, b * 0.34),
    hex(r * 0.76, g * 0.76, b * 0.76),
    hex(r, g, b),
    hex(r + (255 - r) * 0.74, g + (255 - g) * 0.74, b + (255 - b) * 0.74),
  ];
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
  const g = typeof window !== 'undefined' ? window : globalThis;
  const cached = MEDIA_ANALYSERS?.get(src);
  if (cached) {
    if (cached.ctx.state !== 'closed') {
      if (cached.ctx.state === 'suspended' && typeof cached.ctx.resume === 'function') {
        void cached.ctx.resume().catch(() => {});
      }
      return cached;
    }
    MEDIA_ANALYSERS?.delete(src);
  }
  const AC = (g as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (g as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  let ctx: AudioContext | null = null;
  try {
    ctx = new AC();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0.78;
    const node = ctx.createMediaElementSource(src);
    node.connect(analyser);
    analyser.connect(ctx.destination);
    const activeCtx = ctx;
    if (typeof src.addEventListener === 'function') {
      const onPlay = () => {
        if (activeCtx.state === 'closed') {
          src.removeEventListener?.('play', onPlay);
          return;
        }
        if (activeCtx.state === 'suspended' && typeof activeCtx.resume === 'function') {
          void activeCtx.resume().catch(() => {});
        }
      };
      src.addEventListener('play', onPlay);
    }
    if (!src.paused && typeof activeCtx.resume === 'function') {
      void activeCtx.resume().catch(() => {});
    }
    const entry = { ctx: activeCtx, analyser };
    MEDIA_ANALYSERS?.set(src, entry);
    return entry;
  } catch {
    if (ctx && typeof ctx.close === 'function') {
      void ctx.close().catch(() => {});
    }
    return null;
  }
}
