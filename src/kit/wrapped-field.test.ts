import { describe, expect, it } from 'vitest';
import {
  wrappedField,
  WRAPPED_FINISHES,
  WRAPPED_PALETTES,
  WRAPPED_STYLES,
  WRAPPED_FIELD_DEFAULTS,
} from './wrapped-field';

describe('wrappedField', () => {
  it('exports Wrapped shader styles, finishes, and 5-stop palettes', () => {
    expect(WRAPPED_STYLES).toEqual(['topographic', 'ribbon', 'zine', 'arcs', 'thermal', 'prism']);
    expect(WRAPPED_FINISHES).toEqual(['plain', 'ascii', 'bayer', 'halftone', 'hybrid', 'gradient', 'grain', 'mercury', 'prism', 'foil', 'silk']);
    expect(Object.keys(WRAPPED_PALETTES)).toEqual(
      expect.arrayContaining([
        'thermal-violet',
        'thermal-lime',
        'thermal-prism',
        'wrapped-hyper',
        'wrapped-sunset',
        'wrapped-cyan',
        'wrapped-aura',
        'wrapped-acid',
        'wrapped-solar',
        'editorial-ink',
        'cyanotype',
        'riso-vermilion',
        'phosphor',
      ]),
    );
    expect(WRAPPED_FIELD_DEFAULTS.style).toBe('topographic');
    expect(WRAPPED_FIELD_DEFAULTS.finish).toBe('ascii');
  });

  it('degrades cleanly in SSR/Node without WebGL2 and handles update/pulse/audio levels', () => {
    const fakeEl = {
      style: { position: 'relative' },
      dataset: {} as Record<string, string>,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
      addEventListener() {},
      removeEventListener() {},
      insertBefore() {},
    } as unknown as HTMLElement;

    const h = wrappedField(fakeEl, { style: 'ribbon', finish: 'hybrid', palette: 'wrapped-solar' });
    expect(h.supported).toBe(false);
    h.pulse(0.3, 0.7);
    h.setAudioLevels(0.8, 0.5, 0.4);
    h.update({ style: 'zine', finish: 'bayer', bpm: 128 });
    h.pause();
    h.play();
    h.destroy();
  });

  it('exposes renderFrameAt and renderFrameIndex and locks rAF when renderFrame(seconds) is given finite seconds', () => {
    const fakeEl = {
      style: { position: 'relative' },
      dataset: {} as Record<string, string>,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
      addEventListener() {},
      removeEventListener() {},
      insertBefore() {},
    } as unknown as HTMLElement;

    const h = wrappedField(fakeEl, { style: 'ribbon', finish: 'hybrid', fps: 24 });
    expect(typeof h.renderFrameAt).toBe('function');
    expect(typeof h.renderFrameIndex).toBe('function');
    expect(() => h.renderFrame(1.5)).not.toThrow();
    expect(() => h.renderFrameAt(2.0)).not.toThrow();
    expect(() => h.renderFrameIndex(12, 24)).not.toThrow();
    h.destroy();
  });
});
