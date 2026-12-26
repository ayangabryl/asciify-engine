import { beforeAll, describe, expect, it } from 'vitest';
import { DOT_MATRIX_CHARACTERS, dotMatrix, pixelIcon } from './dot-matrix';

class Node {
  attrs: Record<string, string> = {}; children: Node[] = []; style: Record<string, string> = {};
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  appendChild(n: Node) { this.children.push(n); return n; }
  querySelectorAll(tag: string) { return this.children.filter(n => n.tag === tag); }
}
beforeAll(() => { (globalThis as { document?: unknown }).document = { createElementNS: (_: string, tag: string) => new Node(tag) }; });

describe('dotMatrix', () => {
  it('draws a figure 7 dots tall, one column of space between characters, and names it', () => {
    const svg = dotMatrix('2.5', { pitch: 4 });
    expect(svg.getAttribute('height')).toBe('28');
    expect(svg.getAttribute('width')).toBe(String((5 + 1 + 1 + 1 + 5) * 4));
    expect(svg.getAttribute('aria-label')).toBe('2.5');
    expect(svg.querySelectorAll('path')).toHaveLength(1);
  });
  it('leaves out characters it has no glyph for, and draws faint unlit dots on request', () => {
    expect(dotMatrix('1?').getAttribute('width')).toBe(String(5 * 4));
    expect(dotMatrix('1', { ghost: 0.15 }).querySelectorAll('path')).toHaveLength(2);
  });
  it('draws icons on a 7 by 7 grid', () => {
    const svg = pixelIcon('check', { pitch: 2 });
    expect(svg.getAttribute('width')).toBe('14');
    expect(svg.getAttribute('aria-label')).toBe('check');
  });
  it('draws the seal 13 dots across with its check left unlit', () => {
    const svg = pixelIcon('seal', { pitch: 4 });
    expect(svg.getAttribute('width')).toBe('52');
    expect(svg.querySelectorAll('path')).toHaveLength(1);
  });
  it('supports every uppercase letter A-Z with a 5x7 dot glyph', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const ch of alphabet) {
      expect(DOT_MATRIX_CHARACTERS).toContain(ch);
      const svg = dotMatrix(ch, { pitch: 4 });
      expect(svg.getAttribute('width'), ch).toBe('20');
      expect(svg.getAttribute('height'), ch).toBe('28');
      const d = svg.querySelectorAll('path')[0]?.getAttribute('d') ?? '';
      expect(d.length, ch).toBeGreaterThan(20);
    }
    const word = dotMatrix('HELLO WORLD', { pitch: 2 });
    expect(word.getAttribute('width')).toBe(String((10 * 5 + 2 + 10) * 2));
  });
});
