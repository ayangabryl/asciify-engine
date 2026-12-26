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

// Canonical 32×32 slice of the 128×128 Void-and-Cluster + Multi-Level Radial FFT blue-noise table (`studio/blue-noise.ts`,
// top-left 32×32 quantized 14-bit -> 8-bit `rank >> 6`, 1,024 bytes, ~1.07 KB gzip). Keeps dither-pattern self-contained
// within a ~2 KB gzip budget while matching the canonical studio Void-and-Cluster table.
const BN32_SIZE = 32;
const BN32_B64 =
  '7HXO3U7EO78qV6qADakvJqPQBmHJr9I94x6/g+yia39mTAm7kocl6gTXRWDU5VaE/hVEipEZ+bZ9MV9KJhPfJh2xizT2EVJtlifuGsCYCWYzdLj3K0dhBYmc/dK2jahA' +
  'oVgy6F+iuPireoQ1b79Hx9eql99xnM4T30puBXf0XTVyys9zFkHXPQzE41P5JpDxDVkkAzzwpnwmw6kgNVfSG6EAR5CpxC6IY0qaDKYwXXTmOGWtxoNWkOxh1YTpnb9w' +
  'I+i9ZvwceOYXvtxmg6/PBZ3GiuQWSh07vE0Nk7kWfy6BVCrhClOa7JQlVrwXx0t+uUH1XHPc/6EAcfkqZUcK5KoTxoFkvUOpM3z4Quc0+x9pLAeTuCxqhM+sRd6b+dFp' +
  '1PGPP3/aEs1pzACfco9fr/DUWMqeBshg5CJ9Wcczlq5hQBqcM/eKXBw/34cuDVDLFow7cSDvUDoUmrQFG3eII95s98S4BkSh/5azXtW24pYqnNrrRo/YgfhFjtnyUNu9' +
  'IbBPfjRZ4oPHLlQT7KJGdQCnW78TeK4qw3LpYiifAl0wzAuO1Wy0IhJyw3U3I2vY/k0llzzUnV4AOKhAhrX+Spk+ieYXntA7kvBenPmECso+44P1DGroGbXeEMN8Dc+O' +
  'E/+vYSfwSnXhsQDbSKuRYKkfb8JVg0H7dJJU8yBqN+GzdlPIBISqGlAwRboYL+lPhQ+2nSbdUL2MOpzF6INaqisa1W03ul78osKH0md227Mo1kTuxBWnJ9kMX0wwv1jZ' +
  'aZ5D996O0ScFe/OTVhrzOn36Yzd/lABu8rAW3Z8GfJXqtyt+IRNI5mxPNxTMowKkbwuvH4G46Vd4L9JwifwUzV/LAZ+wVoi5ptwk6K+DNNK6kV/fQv89xqFMkbVcPMSd' +
  'SIz0Y9N88x9ho75yRl3jURntKtEPmjNkH+P2JQzsbCqqFk7gN8goBtM+jAf+KNaKQnKcwGivB9WHBUKoUcaL5u+oZiEOooBN83sYV8ShegjI+CV/U5F29bdunHO5OAN3' +
  'jjbPtZXyaq7Aj+IyuGgesFiXFD7x5TNCyCbeZe7SQrUHWvt4S1jiNiVkq/BIkPY42mO+2QK+IJxWFucUkR6m/+UUpC69BJMSzkUAgFQQz6dAgy6dbFuL+plwPMAib4o5' +
  'rWiEyhveonD7hp3UtXwp6BV0/eFBGNqBBdSwga5e4MHVTTPuYlW96TZgLPMQW45rxVIgjqhTwyp77FYv+kSeGByS9gl4qSkWeLzLlzWs8qAMu9EOZvO1P2W9G43JBHP4' +
  'Kb+ac8xBjWvZDCRu40Ya3GU/734qodALQYzeaRPZrXbOSw7hzyb64UOyjFBzyocyS5iry0F5FuatwSNWfbg3Ig==';
const BN32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** @internal Canonical 32×32 blue-noise thresholds (8-bit ranks from `BLUE_NOISE_RANKS`). */
export const BLUE_NOISE_PATTERN_RANKS = (() => {
  const lut = new Int8Array(128).fill(-1);
  for (let i = 0; i < BN32_ALPHA.length; i++) lut[BN32_ALPHA.charCodeAt(i)] = i;
  const total = BN32_SIZE * BN32_SIZE;
  const out = new Uint8Array(total);
  let bi = 0;
  for (let i = 0; i < BN32_B64.length && bi < total; i += 4) {
    const a = lut[BN32_B64.charCodeAt(i)] & 63;
    const b = lut[BN32_B64.charCodeAt(i + 1)] & 63;
    const c = BN32_B64.charCodeAt(i + 2) !== 61 ? lut[BN32_B64.charCodeAt(i + 2)] & 63 : 0;
    const d = BN32_B64.charCodeAt(i + 3) !== 61 ? lut[BN32_B64.charCodeAt(i + 3)] & 63 : 0;
    out[bi++] = (a << 2) | (b >>> 4);
    if (bi < total) out[bi++] = ((b & 15) << 4) | (c >>> 2);
    if (bi < total) out[bi++] = ((c & 3) << 6) | d;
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

  const grid = kind === 'bayer4' ? 4 : kind === 'blue-noise' ? BN32_SIZE : 8;
  const pxSize = grid * scale;
  const segments: string[] = [];
  for (let y = 0; y < grid; y++) {
    let runStart = -1;
    for (let x = 0; x <= grid; x++) {
      let lit = false;
      if (x < grid) {
        let th: number;
        if (kind === 'blue-noise') {
          const rank = BLUE_NOISE_PATTERN_RANKS[(y << 5) | x];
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
      ? BN32_SIZE * scale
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
