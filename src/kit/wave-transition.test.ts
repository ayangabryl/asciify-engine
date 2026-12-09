import { describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount }));

import { waveTransition, WAVE_PALETTES } from './wave-transition';
import { FakeElement, useFakeDom } from './fake-dom-2a';

const { env, run, flush, element, as, canvases } = useFakeDom(mount, support);

function panel() {
  const box = element();
  box.rect = { left: 0, top: 0, width: 480, height: 300 };
  const content = new FakeElement('DIV');
  content.textContent = 'View A';
  box.appendChild(content);
  return { box, content };
}

async function advance(ms: number) {
  for (let t = 0; t < ms; t += 16) {
    run(16);
    await flush();
  }
}

describe('waveTransition', () => {
  it('sweeps horizontally, swaps at midpoint, applies optical masks and restores clean HTML', async () => {
    const { box, content } = panel();
    const w = waveTransition(as(box), { direction: 'horizontal', duration: 320, palette: 'brass' });
    expect(canvases(box)).toHaveLength(1);
    const render = vi.fn(() => {
      content.textContent = 'View B';
    });

    const p = w.swap(render);
    await flush();
    expect(w.busy).toBe(true);
    expect(box.dataset.wave).toBe('out');
    await advance(64);
    expect(content.style.getPropertyValue('mask-image')).toContain('linear-gradient');
    expect(render).not.toHaveBeenCalled();

    await advance(140);
    expect(render).toHaveBeenCalledOnce();
    expect(content.textContent).toBe('View B');
    expect(box.dataset.wave).toBe('in');

    await advance(300);
    await p;
    expect(content.style.getPropertyValue('mask-image')).toBe('');
    expect(content.style.getPropertyValue('text-shadow')).toBe('');
    expect(box.dataset.wave).toBeUndefined();
    expect(w.busy).toBe(false);
    w.destroy();
    expect(canvases(box)).toHaveLength(0);
  });

  it('supports vertical and radial wave overrides', async () => {
    const { box, content } = panel();
    const w = waveTransition(as(box), { duration: 240 });

    const r = w.swap(() => {
      content.textContent = 'Radial';
    }, { direction: 'radial', origin: { x: 120, y: 80 }, palette: 'cobalt' });
    await advance(48);
    expect(content.style.getPropertyValue('mask-image')).toContain('radial-gradient');
    await advance(320);
    await r;
    expect(content.textContent).toBe('Radial');
    expect(Object.keys(WAVE_PALETTES)).toContain('brass');
    w.destroy();
  });

  it('swaps immediately under prefers-reduced-motion without leaving masks', async () => {
    env.reduced = true;
    const { box, content } = panel();
    const w = waveTransition(as(box));
    await w.swap(() => {
      content.textContent = 'Instant';
    });
    expect(content.textContent).toBe('Instant');
    expect(content.style.getPropertyValue('mask-image')).toBe('');
    w.destroy();
    env.reduced = false;
  });
});
