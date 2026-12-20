// Local Bayer recurrence keeps dither-pattern self-contained (zero import of studio/dither or the 128×128 blue-noise tile).
function bayer(x: number, y: number, size: number): number {
  let value = 0;
  for (let step = 1; step < size; step *= 2) {
    const a = ((Math.floor(x / step) % 2) + 2) % 2;
    const b = ((Math.floor(y / step) % 2) + 2) % 2;
    value = value * 4 + (b === 0 ? (a === 0 ? 0 : 2) : (a === 0 ? 3 : 1));
  }
  return (value + 0.5) / (size * size) - 0.5;
}

// GPU-baked 16×16 toroidal Void-and-Cluster + Multi-Level Radial FFT blue-noise micro-tile (256 bytes).
// Seamless across 16×16 CSS tile boundaries (continuous LF15 ratio 4e-6) without importing the 128×128 studio tile.
const BN16_B64 =
  'eClNh/Af5ZVwCKXUGGMKV4zzmtMye6Ez+1XfhHXJ4zyzFGZGC7xdFcKXID2mJmvMOcCA+sVO5oNEsW7tDPyFE/FRqSpokNEh+ATXd1u2TKJ/ZQDgnxE0b5RYLcSZONol1Zi4Plbvp73efKsa6gZxrxAr9InHdh1SDzf9Z1OI9klf3GoXJ7Ri55vBj0HPpBm3fbJLntlAk9giXgfbL2TNli4J8o5a/wJ+Suyuer4SOumKyzFzDso/v52BNlT5i6hP/ke14lCjbR7hFtaNJGnDDVmGHJwo0PWSQlzGA+RD0qA73WzoNYIFYK3reXKsLHQbqsgBsGG6SM4juTBF95G77g==';
const BN16_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BN16_RANKS = (() => {
  const lut = new Int8Array(128).fill(-1);
  for (let i = 0; i < BN16_ALPHA.length; i++) lut[BN16_ALPHA.charCodeAt(i)] = i;
  const out = new Uint8Array(256);
  let bi = 0;
  for (let i = 0; i < BN16_B64.length && bi < 256; i += 4) {
    const a = lut[BN16_B64.charCodeAt(i)] & 63;
    const b = lut[BN16_B64.charCodeAt(i + 1)] & 63;
    const c = BN16_B64.charCodeAt(i + 2) !== 61 ? lut[BN16_B64.charCodeAt(i + 2)] & 63 : 0;
    const d = BN16_B64.charCodeAt(i + 3) !== 61 ? lut[BN16_B64.charCodeAt(i + 3)] & 63 : 0;
    out[bi++] = (a << 2) | (b >>> 4);
    if (bi < 256) out[bi++] = ((b & 15) << 4) | (c >>> 2);
    if (bi < 256) out[bi++] = ((c & 3) << 6) | d;
  }
  return out;
})();

export type DitherPatternKind = 'bayer4' | 'bayer8' | 'blue-noise' | 'halftone' | 'lines' | 'dots';

export interface DitherPatternOptions {
  /** Dither pattern geometry. Default `'bayer8'`. */
  kind?: DitherPatternKind;
  /** Ink colour for lit cells (CSS hex, rgb, hsl, or `'currentColor'`). Default `'#111110'`. */
  ink?: string;
  /** Optional paper/ground fill colour, or `'transparent'` for overlays. Default `'transparent'`. */
  paper?: string;
  /** Fill density from `0` (empty) to `1` (solid ink). Default `0.35`. */
  density?: number;
  /** Size of one dither pixel in CSS px (`1` to `16`). Default `2`. */
  scale?: number;
  /** Ink opacity (`0` to `1`). Default `1`. */
  opacity?: number;
  /** Dot radius factor for `'halftone'` and `'dots'` (`0.2` to `1.1`). Default `0.85`. */
  dotScale?: number;
}

export interface DitherPatternStyle {
  backgroundImage: string;
  backgroundSize: string;
  backgroundRepeat: 'repeat';
  imageRendering: 'pixelated';
  backgroundColor?: string;
}

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const safeColor = (v: unknown, fallback: string) => {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  if (!trimmed || /["'<>\\]/.test(trimmed)) return fallback;
  return trimmed;
};

/**
 * Generates a pure, zero-WebGL tileable SVG dither pattern for CSS backgrounds, badges,
 * cards, dividers, and SSR HTML. Consumes zero GPU contexts and zero runtime animation frames.
 */
export function ditherPatternSvg(options: DitherPatternOptions = {}): string {
  const kind: DitherPatternKind = options.kind ?? 'bayer8';
  const ink = safeColor(options.ink, '#111110');
  const paper = safeColor(options.paper, 'transparent');
  const density = clamp(options.density ?? 0.35, 0, 1, 0.35);
  const scale = clamp(options.scale ?? 2, 1, 16, 2);
  const opacity = clamp(options.opacity ?? 1, 0, 1, 1);
  const dotScale = clamp(options.dotScale ?? 0.85, 0.2, 1.1, 0.85);

  const bg = paper !== 'transparent' ? `<rect width="100%" height="100%" fill="${paper}"/>` : '';
  const opAttr = opacity < 1 ? ` fill-opacity="${Number(opacity.toFixed(3))}"` : '';

  if (kind === 'halftone' || kind === 'dots') {
    const cell = kind === 'halftone' ? Math.max(4, Math.round(scale * 4)) : Math.max(4, Math.round(scale * 3));
    const r = Number((Math.sqrt(density) * (cell * 0.5) * dotScale).toFixed(2));
    const half = Number((cell * 0.5).toFixed(2));
    if (kind === 'halftone') {
      const size = cell * 2;
      const circles = r > 0.05
        ? `<circle cx="${half}" cy="${half}" r="${r}"/><circle cx="${half + cell}" cy="${half + cell}" r="${r}"/>`
        : '';
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}<g fill="${ink}"${opAttr}>${circles}</g></svg>`;
    }
    const circle = r > 0.05 ? `<circle cx="${half}" cy="${half}" r="${r}"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${cell}" viewBox="0 0 ${cell} ${cell}">${bg}<g fill="${ink}"${opAttr}>${circle}</g></svg>`;
  }

  if (kind === 'lines') {
    const pitch = Math.max(3, Math.round(scale * 2));
    const h = Number((density * pitch).toFixed(2));
    const rect = h > 0.05 ? `<rect x="0" y="0" width="${pitch}" height="${h}"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${pitch}" height="${pitch}" viewBox="0 0 ${pitch} ${pitch}" shape-rendering="crispEdges">${bg}<g fill="${ink}"${opAttr}>${rect}</g></svg>`;
  }

  const grid = kind === 'bayer4' ? 4 : kind === 'blue-noise' ? 16 : 8;
  const pxSize = grid * scale;
  const segments: string[] = [];
  for (let y = 0; y < grid; y++) {
    let runStart = -1;
    for (let x = 0; x <= grid; x++) {
      let lit = false;
      if (x < grid) {
        let th: number;
        if (kind === 'blue-noise') {
          const rank = BN16_RANKS[(y << 4) | x];
          th = (rank + 0.5) / 256;
        } else {
          th = bayer(x, y, grid) + 0.5;
        }
        lit = density > th;
      }
      if (lit && runStart < 0) {
        runStart = x;
      } else if (!lit && runStart >= 0) {
        const w = (x - runStart) * scale;
        segments.push(`M${runStart * scale} ${y * scale}h${w}v${scale}h-${w}z`);
        runStart = -1;
      }
    }
  }
  const path = segments.length ? `<path fill="${ink}"${opAttr} d="${segments.join('')}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxSize}" height="${pxSize}" viewBox="0 0 ${pxSize} ${pxSize}" shape-rendering="crispEdges">${bg}${path}</svg>`;
}

/** Returns a CSS `url("data:image/svg+xml,...")` value for zero-WebGL dither fills. */
export function ditherPatternDataUri(options: DitherPatternOptions = {}): string {
  const svg = ditherPatternSvg(options);
  const encoded = encodeURIComponent(svg)
    .replace(/%20/g, ' ')
    .replace(/%3D/g, '=')
    .replace(/%3A/g, ':')
    .replace(/%2F/g, '/')
    .replace(/%22/g, "'");
  return `url("data:image/svg+xml,${encoded}")`;
}

/**
 * Returns a ready-to-spread React / CSS style object (`backgroundImage`, `backgroundSize`,
 * `backgroundRepeat`, `imageRendering`, and optional `backgroundColor`) with zero WebGL contexts.
 */
export function ditherPatternCss(options: DitherPatternOptions = {}): DitherPatternStyle {
  const kind: DitherPatternKind = options.kind ?? 'bayer8';
  const scale = clamp(options.scale ?? 2, 1, 16, 2);
  const paper = safeColor(options.paper, 'transparent');
  const tile = kind === 'bayer4'
    ? 4 * scale
    : kind === 'blue-noise'
      ? 16 * scale
      : kind === 'halftone'
        ? Math.max(4, Math.round(scale * 4)) * 2
        : kind === 'dots'
          ? Math.max(4, Math.round(scale * 3))
          : kind === 'lines'
            ? Math.max(3, Math.round(scale * 2))
            : 8 * scale;
  const style: DitherPatternStyle = {
    backgroundImage: ditherPatternDataUri({ ...options, paper: 'transparent' }),
    backgroundSize: `${tile}px ${tile}px`,
    backgroundRepeat: 'repeat',
    imageRendering: 'pixelated',
  };
  if (paper !== 'transparent') style.backgroundColor = paper;
  return style;
}
