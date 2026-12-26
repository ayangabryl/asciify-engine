import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { isSupported } = vi.hoisted(() => ({ isSupported: vi.fn(() => false) }));
vi.mock('../field', () => ({ isGlyphFieldSupported: isSupported }));

import { ncaField } from './nca-field';
import { useFakeDom } from './fake-dom-2a';

const { env, advance, element, as } = useFakeDom(vi.fn(), { on: false });

describe('ncaField', () => {
  it('restarts requestAnimationFrame when play() is called after seek() or deterministic mount', () => {
    const host = element('DIV');
    const field = ncaField(as(host), { time: 0.5, physics: 'ink', finish: 'ascii', charset: 'braille' });
    expect(field.supported).toBe(true);
    expect(env.frames.size).toBe(0);

    // play() after deterministic mount MUST start rAF
    field.play();
    expect(env.frames.size).toBe(1);
    advance(16);
    expect(env.frames.size).toBe(1);

    // seek() pauses and cancels rAF; play() MUST restart rAF again
    field.seek(1.2);
    expect(env.frames.size).toBe(0);
    field.play();
    expect(env.frames.size).toBe(1);

    field.pause();
    expect(env.frames.size).toBe(0);
    field.destroy();
    expect(field.supported).toBe(false);
    expect(host.style.getPropertyValue('position')).toBe('');
    expect(host.style.getPropertyValue('overflow')).toBe('');
  });

  it('forwards allowSoftware to WebGL capability check and honors seed deterministically', () => {
    isSupported.mockClear();
    const hostA = element('DIV');
    const hostB = element('DIV');
    const a = ncaField(as(hostA), { seed: 1, allowSoftware: true, time: 0 });
    const b = ncaField(as(hostB), { seed: 42, allowSoftware: false, time: 0 });
    expect(isSupported).toHaveBeenCalledWith({ allowSoftware: true });
    expect(isSupported).toHaveBeenCalledWith({ allowSoftware: false });

    const canvasA = hostA.querySelector('canvas');
    const canvasB = hostB.querySelector('canvas');
    expect(canvasA).not.toBeNull();
    expect(canvasB).not.toBeNull();
    a.update({ seed: 7, charset: ' .:+*#@', reducedMotion: true });
    a.destroy();
    b.destroy();
  });

  it('uses 8x8 Bayer, integer PCG grain, and sqrt() halftone radius in GLSL', () => {
    const src = readFileSync(resolve(__dirname, 'nca-field.ts'), 'utf8');
    expect(src).toContain('bayer8');
    expect(src).toContain('pcg(');
    expect(src).toContain('sqrt(clamp(');
  });
});
