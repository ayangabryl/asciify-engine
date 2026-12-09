import { describe, expect, it, vi } from 'vitest';
import { waveTransition, WAVE_PALETTES, WAVE_TRANSITION_DEFAULTS } from './wave-transition';

describe('waveTransition', () => {
  it('exposes optical wave palettes including glass, prism, brass, cobalt and ember', () => {
    expect(Object.keys(WAVE_PALETTES)).toEqual(
      expect.arrayContaining(['glass', 'prism', 'brass', 'cobalt', 'ember']),
    );
    expect(WAVE_TRANSITION_DEFAULTS.mark).toBe('glass');
    expect(WAVE_TRANSITION_DEFAULTS.refraction).toBeGreaterThan(0.5);
  });

  it('swaps cleanly and queues swaps in order when WebGL2 is unavailable (Node/SSR/fallback)', async () => {
    const fakeEl = {
      style: { position: 'relative' },
      dataset: {} as Record<string, string>,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 300 }),
      appendChild() {},
    } as unknown as HTMLElement;

    const w = waveTransition(fakeEl, { direction: 'horizontal', palette: 'prism', duration: 600 });
    expect(w.supported).toBe(false);

    const order: number[] = [];
    const a = w.swap(async () => {
      await Promise.resolve();
      order.push(1);
    });
    const b = w.swap(() => {
      order.push(2);
    });
    await Promise.all([a, b]);
    expect(order).toEqual([1, 2]);
    expect(w.busy).toBe(false);

    w.update({ direction: 'radial', mark: 'bayer', chromatic: 0.9 });
    const render = vi.fn();
    await w.swap(render, { direction: 'vertical', palette: 'brass' });
    expect(render).toHaveBeenCalledOnce();
    w.destroy();
  });
});
