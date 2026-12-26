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
});
