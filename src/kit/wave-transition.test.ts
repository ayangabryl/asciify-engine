import { describe, expect, it, vi } from 'vitest';
import { waveTransition, WAVE_PALETTES, WAVE_TRANSITION_DEFAULTS } from './wave-transition';
import { PALETTES } from '../taxonomy';
import { SHADER_PALETTES } from './shader-palettes';
import { useFakeDom } from './fake-dom-2a';

const { element, as } = useFakeDom(vi.fn(), { on: false });

describe('waveTransition', () => {
  it('exposes Asciify editorial & optical wave palettes aligned with canonical taxonomy and accurate defaults', () => {
    expect(Object.keys(WAVE_PALETTES)).toEqual(
      expect.arrayContaining(['ink', 'cyanotype', 'vermilion', 'brass', 'phosphor', 'glass', 'prism', 'cobalt', 'ember']),
    );
    expect(WAVE_TRANSITION_DEFAULTS.mark).toBe('ascii');
    expect(WAVE_TRANSITION_DEFAULTS.palette).toBe('ink');
    expect(WAVE_TRANSITION_DEFAULTS.cellSize).toBe(8.5);
    expect(WAVE_TRANSITION_DEFAULTS.refraction).toBeGreaterThan(0.5);
    // Shared palette keys match canonical taxonomy/shader-palettes stops
    expect(WAVE_PALETTES.cyanotype.dark[0]).toBe(PALETTES.cyanotype[0]);
    expect(WAVE_PALETTES.vermilion.dark[0]).toBe(PALETTES.vermilion[0]);
    expect(WAVE_PALETTES.cobalt.dark[0]).toBe(PALETTES.cobalt[0]);
    expect(WAVE_PALETTES.phosphor.dark[0]).toBe(PALETTES.phosphor[0]);
    expect(WAVE_PALETTES.ember.dark[0]).toBe(SHADER_PALETTES.ember[0]);
  });

  it('swaps cleanly, queues swaps in order, accepts canonical shader palettes & named charsets, and restores inline styles on destroy', async () => {
    const fakeEl = element('DIV');
    fakeEl.rect = { left: 0, top: 0, width: 480, height: 300 };

    const w = waveTransition(as(fakeEl), { direction: 'horizontal', palette: 'nord', duration: 600, charset: 'braille' });
    expect(w.supported).toBe(false);
    // Without WebGL2, no overlay canvas or inline position mutation is leaked onto the host
    expect(fakeEl.style.getPropertyValue('position')).toBe('');

    w.pause();
    w.play();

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

    w.update({ direction: 'radial', mark: 'bayer', chromatic: 0.7, charset: 'blocks', palette: 'aurora' });
    const render = vi.fn();
    await w.swap(render, { direction: 'vertical', palette: 'cyanotype', mark: 'ascii' });
    expect(render).toHaveBeenCalledOnce();
    w.destroy();
    expect(fakeEl.style.getPropertyValue('position')).toBe('');
  });
});
