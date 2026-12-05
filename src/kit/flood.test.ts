import { describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount }));

import { flood } from './flood';
import { FakeElement, useFakeDom } from './fake-dom-2a';

const { env, run, flush, element, as, canvases } = useFakeDom(mount, support);

function card() {
  const box = element();
  box.rect = { left: 0, top: 0, width: 320, height: 240 };
  const view = new FakeElement('DIV');
  view.textContent = 'Pay $48.00';
  box.appendChild(view);
  return { box, view };
}
async function play(ms: number) { for (let t = 0; t < ms; t += 16) { run(16); await flush(); } }

describe('flood', () => {
  it('covers the view, swaps only once it is covered, resolves the new state and hands back crisp HTML', async () => {
    const { box, view } = card();
    const f = flood(as(box), { press: 60, fill: 120, resolve: 160, trace: 200 });
    expect(canvases(box)).toHaveLength(1);
    const render = vi.fn(() => { view.textContent = 'Paid'; });
    const done = f.swap(render);
    await flush();
    expect(f.busy).toBe(true);
    expect(box.dataset.flood).toBe('out');
    expect(view.style.getPropertyValue('mask-image')).toContain('radial-gradient');
    await play(100);
    expect(render).not.toHaveBeenCalled();
    await play(200);
    expect(render).toHaveBeenCalledOnce();
    await play(800);
    await done;
    expect(view.style.getPropertyValue('mask-image')).toBe('');
    expect(view.style.getPropertyValue('text-shadow')).toBe('');
    expect(box.dataset.flood).toBeUndefined();
    expect(f.busy).toBe(false);
    f.destroy();
    expect(canvases(box)).toHaveLength(0);
  });
  it('queues swaps in order', async () => {
    const { box } = card();
    const f = flood(as(box), { press: 16, fill: 32, resolve: 32, trace: 0 });
    const order: number[] = [];
    const a = f.swap(() => { order.push(1); }), b = f.swap(() => { order.push(2); });
    await play(800);
    await Promise.all([a, b]);
    expect(order).toEqual([1, 2]);
    f.destroy();
  });
  it('swaps at once under reduced motion', async () => {
    env.reduced = true;
    const { box } = card();
    const render = vi.fn();
    const f = flood(as(box));
    await f.swap(render);
    expect(render).toHaveBeenCalledOnce();
    f.destroy();
    env.reduced = false;
  });
});
