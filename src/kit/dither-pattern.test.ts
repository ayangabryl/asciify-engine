import { describe, expect, it } from 'vitest';
import { BLUE_NOISE_RANKS, BLUE_NOISE_SIZE } from '../studio/blue-noise';
import { BLUE_NOISE_PATTERN_RANKS, ditherPatternCss, ditherPatternDataUri, ditherPatternSvg } from './dither-pattern';

describe('zero-WebGL SVG/CSS dither patterns', () => {
  it('generates valid crisp SVG tiles across every pattern kind', () => {
    for (const kind of ['bayer4', 'bayer8', 'blue-noise', 'halftone', 'lines', 'dots'] as const) {
      const svg = ditherPatternSvg({ kind, ink: '#141413', paper: '#f5f2eb', density: 0.45, scale: 2 });
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(svg).toContain('#141413');
      expect(svg).toContain('#f5f2eb');
      expect(svg).toMatch(/<\/svg>$/);
    }
  });

  it('produces empty ink layer at density 0 and full coverage at density 1', () => {
    expect(ditherPatternSvg({ kind: 'bayer8', density: 0 })).not.toContain('<path');
    const full = ditherPatternSvg({ kind: 'bayer4', density: 1, scale: 2 });
    expect(full).toContain('h8v2h-8z');
  });

  it('returns ready-to-spread CSS styles and data URIs without touching DOM globals', () => {
    const uri = ditherPatternDataUri({ kind: 'blue-noise', ink: '#111110', density: 0.3, scale: 2 });
    expect(uri.startsWith('url("data:image/svg+xml,')).toBe(true);
    const style = ditherPatternCss({ kind: 'bayer8', ink: '#111110', paper: '#f4f1ea', density: 0.35, scale: 2 });
    expect(style.backgroundRepeat).toBe('repeat');
    expect(style.backgroundSize).toBe('16px 16px');
    expect(style.backgroundColor).toBe('#f4f1ea');
    expect(style.imageRendering).toBe('pixelated');
  });

  it('sanitizes unsafe colour strings', () => {
    const svg = ditherPatternSvg({ ink: '"><script>alert(1)</script>', density: 0.5 });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('#111110');
  });

  it('uses a canonical 32x32 slice of the 128x128 Void-and-Cluster blue-noise table', () => {
    expect(BLUE_NOISE_PATTERN_RANKS.length).toBe(32 * 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        expect(BLUE_NOISE_PATTERN_RANKS[(y << 5) | x]).toBe(BLUE_NOISE_RANKS[y * BLUE_NOISE_SIZE + x] >> 6);
      }
    }
    const style = ditherPatternCss({ kind: 'blue-noise', scale: 2, density: 0.5 });
    expect(style.backgroundSize).toBe('64px 64px');
  });
});
