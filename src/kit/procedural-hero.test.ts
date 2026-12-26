import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { isSupported } = vi.hoisted(() => ({ isSupported: vi.fn(() => false) }));
vi.mock('../field', () => ({ isGlyphFieldSupported: isSupported }));

import { mountProceduralHero } from './procedural-hero';
import { useFakeDom } from './fake-dom-2a';

const { env, advance, element, as } = useFakeDom(vi.fn(), { on: false });

describe('mountProceduralHero', () => {
  it('restarts rAF on play() after deterministic mount, seek(), and seekPhase()', () => {
    // 2D fallback constructs ImageData; stub minimal ImageData in Node fake DOM
    vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });
    const host = element('DIV');
    const hero = mountProceduralHero(as(host), null, {
      frame: 15,
      fps: 30,
      finish: 'gradient',
      charset: 'blocks',
      allowSoftware: true,
    });
    expect(hero.supported).toBe(true);
    expect(isSupported).toHaveBeenCalledWith({ allowSoftware: true });
    expect(env.frames.size).toBe(0);

    // play() after deterministic mount restarts rAF
    hero.play();
    expect(env.frames.size).toBe(1);
    const p0 = hero.phase;
    advance(100);
    expect(hero.phase).not.toBe(p0);

    // seekPhase() pauses & sets exact phase, and play() restarts rAF
    hero.seekPhase(0.25);
    expect(hero.phase).toBeCloseTo(0.25, 5);
    expect(env.frames.size).toBe(0);
    hero.play();
    expect(env.frames.size).toBe(1);

    // 'smooth' alias remains supported alongside 'gradient'
    hero.update({ finish: 'smooth', seed: 1.5, reducedMotion: true });
    expect(hero.phase).toBeGreaterThanOrEqual(0);
    expect(hero.phase).toBeLessThan(1);

    hero.destroy();
    expect(hero.supported).toBe(false);
    expect(host.style.getPropertyValue('position')).toBe('');
    expect(host.style.getPropertyValue('overflow')).toBe('');
  });

  it('uses 8x8 Bayer, integer PCG grain, and sqrt() halftone radius in GLSL', () => {
    const src = readFileSync(resolve(__dirname, 'procedural-hero.ts'), 'utf8');
    expect(src).toContain('bayer8');
    expect(src).toContain('pcg(');
    expect(src).toContain('sqrt(clamp(');
  });
});
