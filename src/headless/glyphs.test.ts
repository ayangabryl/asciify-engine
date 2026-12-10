import { describe, expect, it } from 'vitest';
import { glyphInk, toAsciiGrid, type AsciiGlyphs } from './grid';
import { GLYPH_CHARS, GLYPH_COLS, GLYPH_ROWS } from './glyph-table';
import { GLYPH_FONT_PRESETS, getGlyphPreset } from './glyph-presets';

const SUB = GLYPH_COLS * GLYPH_ROWS;
/** A grey ramp, left dark to right bright. */
const ramp = (w = 160, h = 40) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = Math.round((x / (w - 1)) * 255); data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
  return { data, width: w, height: h };
};
/** A font where every glyph is drawn the same everywhere: only `ink` tells them apart. */
const flat = (ink: (char: string, g: number) => number): AsciiGlyphs => ({
  coverage: Array.from({ length: GLYPH_CHARS.length * SUB }, (_, i) => (GLYPH_CHARS[Math.floor(i / SUB)] === ' ' ? 0 : 128)),
  ink: Array.from(GLYPH_CHARS, (char, g) => ink(char, g)),
});

describe('measured glyphs', () => {
  it('reads tones from the glyphs given, not the built-in table', () => {
    const glyphs = flat(char => (char === ' ' ? 0 : char === '@' ? 0.2 : 0.05));
    expect(glyphInk('@', glyphs)).toBeCloseTo(0.2);
    expect(glyphInk('.', glyphs)).toBeCloseTo(0.05);
    expect(glyphInk('@')).not.toBeCloseTo(0.2);
  });

  it('changes the characters a grid picks', () => {
    const picture = ramp();
    const own = toAsciiGrid(picture, { columns: 40, mode: 'tone', charset: ' .:-=+*#%@', glyphs: flat((char, g) => (char === ' ' ? 0 : char === ':' ? 0.25 : 0.01 + g / 2000)) });
    const builtIn = toAsciiGrid(picture, { columns: 40, mode: 'tone', charset: ' .:-=+*#%@' });
    expect(own.lines.join('')).not.toBe(builtIn.lines.join(''));
    // ':' is now the densest character, so the bright end of the ramp is drawn in it.
    expect(own.lines[0].trimEnd().endsWith(':')).toBe(true);
  });

  it('rebuilds its table when a measurement is changed in place', () => {
    const picture = ramp();
    const glyphs = flat((char, g) => (char === ' ' ? 0 : 0.01 + g / 2000));
    const before = toAsciiGrid(picture, { columns: 40, mode: 'tone', charset: ' .:-=+*#%@', glyphs }).lines.join('');
    (glyphs.ink as number[])[GLYPH_CHARS.indexOf(':')] = 0.25;
    const after = toAsciiGrid(picture, { columns: 40, mode: 'tone', charset: ' .:-=+*#%@', glyphs }).lines.join('');
    expect(after).not.toBe(before);
    expect(after).toBe(toAsciiGrid(picture, { columns: 40, mode: 'tone', charset: ' .:-=+*#%@', glyphs: { coverage: Array.from(glyphs.coverage), ink: Array.from(glyphs.ink) } }).lines.join(''));
  });

  it('ignores a table of the wrong size, drawing as without one', () => {
    const picture = ramp();
    const bad = { coverage: [1, 2, 3], ink: [0.1] } as AsciiGlyphs;
    expect(toAsciiGrid(picture, { columns: 40, glyphs: bad }).lines).toEqual(toAsciiGrid(picture, { columns: 40 }).lines);
  });

  it('is plain data: a table saved as JSON and read back draws the same', () => {
    const picture = ramp();
    const glyphs = flat((char, g) => (char === ' ' ? 0 : 0.02 + (g % 7) / 50));
    const copy = JSON.parse(JSON.stringify({ coverage: Array.from(glyphs.coverage), ink: Array.from(glyphs.ink) })) as AsciiGlyphs;
    expect(toAsciiGrid(picture, { columns: 40, glyphs: copy }).lines).toEqual(toAsciiGrid(picture, { columns: 40, glyphs }).lines);
  });

  it('ships calibrated zero-dependency font presets usable directly in Node without a DOM', () => {
    expect(GLYPH_FONT_PRESETS).toEqual(expect.arrayContaining(['dejavu', 'jetbrains-mono', 'geist-mono', 'fira-code', 'liberation-mono']));
    const picture = ramp();
    for (const name of GLYPH_FONT_PRESETS) {
      const preset = getGlyphPreset(name);
      expect(preset.coverage.length).toBe(GLYPH_CHARS.length * SUB);
      expect(preset.ink.length).toBe(GLYPH_CHARS.length);
      expect(preset.ink[0]).toBe(0);
      expect(preset.cellAspect).toBeGreaterThan(1.5);
      const grid = toAsciiGrid(picture, { columns: 40, glyphs: preset });
      expect(grid.lines.length).toBeGreaterThan(0);
    }
  });
});
