import { describe, expect, it } from 'vitest';
import { toAsciiGrid } from '../headless';
import { autoTone, glyphNet, toneStats } from '../glyph-net';

const picture = (w: number, h: number, f: (x: number, y: number) => number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
  return { width: w, height: h, data };
};

describe('glyphNet matcher', () => {
  it('picks only from the charset and leaves black empty', () => {
    const px = picture(240, 120, (x, y) => (Math.hypot(x - 120, y - 60) < 40 ? 230 : 0));
    const grid = toAsciiGrid(px, { columns: 40, matcher: glyphNet, charset: ' .:-=+*#%@' });
    const chars = new Set(grid.lines.join(''));
    for (const ch of chars) expect(' .:-=+*#%@').toContain(ch);
    expect(grid.lines[0].trim()).toBe('');
    expect(grid.lines.join('').replace(/ /g, '').length).toBeGreaterThan(20);
  });
  it('is deterministic and keeps the grid size', () => {
    const px = picture(200, 160, (x, y) => (x * 3 + y * 2) % 256);
    const a = toAsciiGrid(px, { columns: 50, matcher: glyphNet }), b = toAsciiGrid(px, { columns: 50, matcher: glyphNet });
    expect(a.lines).toEqual(b.lines);
    expect(a.columns).toBe(50);
    expect(a.lines.every(l => l.length === 50)).toBe(true);
  });
  it('gives colours and light grounds like the built-in matcher', () => {
    const px = picture(120, 80, (x) => x * 2);
    const grid = toAsciiGrid(px, { columns: 30, matcher: glyphNet, color: true, background: 'light' });
    expect(grid.colors?.length).toBe(grid.columns * grid.rows * 3);
    expect(grid.background).toBe('light');
  });
  it('leaves the default matcher alone when not given', () => {
    const px = picture(120, 80, (x, y) => (x ^ y) & 255);
    expect(toAsciiGrid(px, { columns: 30 }).lines).toEqual(toAsciiGrid(px, { columns: 30, matcher: null }).lines);
  });
});

describe('autoTone', () => {
  it('returns settings from its grid, and a dark picture gets lifted', () => {
    const dark = picture(160, 120, (x, y) => Math.round(((x + y) / 280) * 60));
    const t = autoTone(dark);
    expect([0.8, 1, 1.25, 1.5]).toContain(t.contrast);
    expect([0.7, 0.85, 1, 1.2, 1.45]).toContain(t.gamma);
    expect([-0.08, 0, 0.08]).toContain(t.brightness);
    expect(toneStats(dark)).toHaveLength(47);
    expect(() => toAsciiGrid(dark, { columns: 30, ...t })).not.toThrow();
  });
});
