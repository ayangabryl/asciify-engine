import { describe, expect, it, vi } from 'vitest';
import { semanticMorph } from './semantic-morph';
import { FakeElement, useFakeDom } from './fake-dom-2a';

const { element, as, flush } = useFakeDom(vi.fn(), { on: false });

describe('semanticMorph', () => {
  it('wires custom charset via resolveCharset(), honors sources/grid/intervalMs in update(), and restores styles on destroy()', async () => {
    const drawnChars: string[] = [];
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGetCtx(kind);
          if (kind === '2d' && ctx) {
            ctx.fillText = (ch: string) => { drawnChars.push(ch); };
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const srcA = new FakeElement('CANVAS');
    srcA.width = 32; srcA.height = 32;
    const srcB = new FakeElement('CANVAS');
    srcB.width = 32; srcB.height = 32;
    const srcC = new FakeElement('CANVAS');
    srcC.width = 32; srcC.height = 32;

    const host = element('DIV');
    const morph = semanticMorph(as(host), {
      sources: [srcA as unknown as HTMLCanvasElement, srcB as unknown as HTMLCanvasElement],
      grid: 24,
      charset: '.:*#',
      intervalMs: 0,
    });
    await flush();

    expect(morph.supported).toBe(true);
    expect(host.style.getPropertyValue('position')).toBe('relative');
    expect(drawnChars.length).toBeGreaterThan(0);
    const allowed = new Set([' ', '.', ':', '*', '#']);
    for (const ch of drawnChars) {
      expect(allowed.has(ch), `unexpected glyph ${JSON.stringify(ch)}`).toBe(true);
    }

    // Update charset, grid, sources, and intervalMs cleanly
    drawnChars.length = 0;
    morph.update({
      sources: [srcA as unknown as HTMLCanvasElement, srcB as unknown as HTMLCanvasElement, srcC as unknown as HTMLCanvasElement],
      grid: 28,
      charset: 'ab',
      intervalMs: 2500,
      reducedMotion: true,
    });
    await flush();
    expect(drawnChars.length).toBeGreaterThan(0);
    for (const ch of drawnChars) {
      expect([' ', 'a', 'b']).toContain(ch);
    }

    morph.go(2);
    expect(morph.index).toBe(2);

    morph.destroy();
    expect(morph.supported).toBe(false);
    expect(host.style.getPropertyValue('position')).toBe('');
    expect(host.style.getPropertyValue('overflow')).toBe('');
  });
});
