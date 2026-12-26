import { describe, expect, it, vi } from 'vitest';
import { dualRealityField, toDualRealityGrid, variableCopyField } from './dual-reality';
import { FakeElement, useFakeDom } from './fake-dom-2a';

const { env, element, as } = useFakeDom(vi.fn(), { on: false });

describe('dualRealityField & variableCopyField', () => {
  it('supports custom charset in toDualRealityGrid and dualRealityField, aliases font/columns, and restores inline styles', () => {
    const w = 16, h = 12;
    const imgA = new Uint8ClampedArray(w * h * 4).fill(210);
    const imgB = new Uint8ClampedArray(w * h * 4).fill(45);
    const grid = toDualRealityGrid(imgA, imgB, w, h, { columns: 10, charset: ' .:+*#@' });
    expect(grid.cols).toBe(10);
    const allowed = new Set(Array.from(' .:+*#@'));
    for (const cell of grid.cells) {
      expect(allowed.has(cell.ch)).toBe(true);
    }

    const canvasA = new FakeElement('CANVAS');
    canvasA.width = 32; canvasA.height = 24;
    const canvasB = new FakeElement('CANVAS');
    canvasB.width = 32; canvasB.height = 24;

    const host = element('DIV');
    const field = dualRealityField(as(host), {
      lightSource: canvasA as unknown as HTMLCanvasElement,
      darkSource: canvasB as unknown as HTMLCanvasElement,
      columns: 16,
      charset: 'braille',
      font: 'monospace',
      style: 'ascii',
      reducedMotion: true,
    });
    expect(field.supported).toBe(true);
    expect(host.style.getPropertyValue('position')).toBe('relative');

    field.update({ columns: 20, font: '"JetBrains Mono", monospace', charset: 'blocks', reducedMotion: false });
    field.destroy();
    expect(field.supported).toBe(false);
    expect(host.style.getPropertyValue('position')).toBe('');
  });

  it('wires reducedMotion in variableCopyField, honors image/font aliases, and restores inline styles on destroy()', () => {
    const canvasA = new FakeElement('CANVAS');
    canvasA.width = 32; canvasA.height = 24;
    const host = element('DIV');
    const handle = variableCopyField(as(host), {
      image: canvasA as unknown as HTMLCanvasElement,
      text: 'ASCIIFY',
      font: 'monospace',
      reducedMotion: true,
    });
    expect(handle.supported).toBe(true);
    expect(host.style.getPropertyValue('position')).toBe('relative');
    // Under reducedMotion, pointer hover does not schedule continuous rAF zoom animation
    host.dispatch('pointermove', { clientX: 50, clientY: 20 });
    expect(env.frames.size).toBe(0);

    handle.update({ reducedMotion: false, font: '"JetBrains Mono", monospace' });
    handle.destroy();
    expect(handle.supported).toBe(false);
    expect(host.style.getPropertyValue('position')).toBe('');
  });

  it('resets backdropMode out of split on update({ splitView: false }), wires polarity in paint(), guards async races, and respects explicit cols in variableCopyField', async () => {
    const fills: string[] = [];
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGetCtx(kind);
          if (kind === '2d' && ctx) {
            return new Proxy(ctx as Record<string | symbol, unknown>, {
              set(target, prop, val) {
                if (prop === 'fillStyle' && typeof val === 'string') fills.push(val);
                target[prop] = val;
                return true;
              },
            });
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const canvasA = new FakeElement('CANVAS');
    canvasA.width = 32; canvasA.height = 24;
    const canvasB = new FakeElement('CANVAS');
    canvasB.width = 32; canvasB.height = 24;
    const host = element('DIV');
    host.rect = { left: 0, top: 0, width: 640, height: 420 };

    const field = dualRealityField(as(host), {
      lightSource: canvasA as unknown as HTMLCanvasElement,
      darkSource: canvasB as unknown as HTMLCanvasElement,
      splitView: true,
      reducedMotion: true,
    });
    await Promise.resolve();
    fills.length = 0;
    // update({ splitView: false, polarity: 0.4 }) must leave 'split' mode and paint rgb(102,102,102)
    field.update({ splitView: false, polarity: 0.4 });
    expect(fills).toContain('rgb(102,102,102)');
    field.destroy();

    // variableCopyField with explicit cols: 40 on a 640px host must NOT clamp cols up to 104
    const host2 = element('DIV');
    host2.rect = { left: 0, top: 0, width: 640, height: 420 };
    const vc = variableCopyField(as(host2), {
      source: canvasA as unknown as HTMLCanvasElement,
      cols: 40,
      text: 'ABCDEFGHIJ',
      reducedMotion: true,
    });
    await Promise.resolve();
    const html = vc.exportHtml();
    const firstLine = html.replace(/^<pre[^>]*>/, '').split('\n')[0]!;
    const spanCount = (firstLine.match(/<span /g) ?? []).length;
    expect(spanCount).toBeLessThanOrEqual(40);
    vc.destroy();
  });
});
