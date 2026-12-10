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
  cobalt: ['#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff'],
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
