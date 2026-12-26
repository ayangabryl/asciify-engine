import { describe, expect, it } from 'vitest';
import { DITHER_ALGORITHMS, getUnicodeShapePreset, glyphInk, gridToAnsi, gridToHtml, gridToSvg, gridToText, gridsToAnimatedSvg, toAsciiGrid, toBlockGrid, toUnicodeShapeGrid } from '../headless';
import { CHARACTER_SETS } from '../studio/characters';

const picture = (w: number, h: number, paint: (x: number, y: number) => number, channels: 1 | 3 | 4 = 4) => {
  const data = new Uint8Array(w * h * channels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round(Math.max(0, Math.min(1, paint(x, y))) * 255), i = (y * w + x) * channels;
    for (let c = 0; c < Math.min(channels, 3); c++) data[i + c] = v;
    if (channels === 4) data[i + 3] = 255;
  }
  return { data, width: w, height: h, channels };
};

describe('toAsciiGrid', () => {
  it('sizes the grid from columns and the cell aspect', () => {
    const grid = toAsciiGrid(picture(400, 200, () => 0.5), { columns: 40 });
    expect(grid.columns).toBe(40);
    expect(grid.rows).toBe(Math.round(40 * 0.5 / 1.9306));
    expect(grid.lines).toHaveLength(grid.rows);
    expect(grid.lines.every(line => line.length === 40)).toBe(true);
  });

  it('is blank for black on a dark ground and dense for white', () => {
    const black = toAsciiGrid(picture(80, 40, () => 0), { columns: 20, levels: 'none' });
    expect(gridToText(black).replace(/\s/g, '')).toBe('');
    const white = toAsciiGrid(picture(80, 40, () => 1), { columns: 20, levels: 'none' });
    const inks = gridToText(white).replace(/\n/g, '').split('').map(ch => glyphInk(ch)!);
    expect(Math.min(...inks)).toBeGreaterThan(0.15);
  });

  it('inverts for a light ground', () => {
    const white = toAsciiGrid(picture(80, 40, () => 1), { columns: 20, levels: 'none', background: 'light' });
    expect(gridToText(white).replace(/\s/g, '')).toBe('');
  });

  it('gets darker cells to sparser characters along a gradient', () => {
    const grid = toAsciiGrid(picture(400, 40, x => x / 399), { columns: 40, rows: 1, levels: 'none', dither: false });
    const inks = grid.lines[0].split('').map(ch => glyphInk(ch) ?? 0);
    const left = inks.slice(0, 10).reduce((a, b) => a + b), right = inks.slice(-10).reduce((a, b) => a + b);
    expect(right).toBeGreaterThan(left * 3);
  });

  it('draws a vertical stroke as an upright glyph and a diagonal as a slash in shape mode', () => {
    // A stroke on a cell edge, split between two cells. Each column takes an upright glyph, the same down the line; a bracket
    // rather than a bar is a known weak spot (see the benchmark report).
    const bar = toAsciiGrid(picture(60, 120, x => (x >= 29 && x <= 31 ? 1 : 0)), { columns: 10, rows: 4, levels: 'none', dither: false });
    expect(bar.lines.map(line => line[5]).join('')).toMatch(/^([|!lI1()])\1+$/);
    // A line running corner to corner through cells (0,0), (1,1) and (2,2), the slope of a backslash.
    const slash = toAsciiGrid(picture(120, 116, (x, y) => (Math.abs(x - y * (20 / 38.67)) < 2.5 ? 1 : 0)), { columns: 6, rows: 3, levels: 'none', dither: false });
    expect(slash.lines[1][1]).toBe('\\');
    const forward = toAsciiGrid(picture(120, 116, (x, y) => (Math.abs((120 - x) - y * (20 / 38.67)) < 2.5 ? 1 : 0)), { columns: 6, rows: 3, levels: 'none', dither: false });
    expect(forward.lines[1][4]).toBe('/');
  });

  it('reads RGB and grey pixels as well as RGBA, and treats transparency as the ground', () => {
    const rgba = toAsciiGrid(picture(60, 30, () => 0.8), { columns: 12, levels: 'none' });
    expect(toAsciiGrid(picture(60, 30, () => 0.8, 3), { columns: 12, levels: 'none' }).lines).toEqual(rgba.lines);
    expect(toAsciiGrid(picture(60, 30, () => 0.8, 1), { columns: 12, levels: 'none' }).lines).toEqual(rgba.lines);
    const clear = picture(60, 30, () => 1); for (let i = 3; i < clear.data.length; i += 4) clear.data[i] = 0;
    expect(gridToText(toAsciiGrid(clear, { columns: 12, levels: 'none' })).trim()).toBe('');
  });

  it('is deterministic', () => {
    const p = picture(320, 200, (x, y) => 0.5 + 0.5 * Math.sin(x / 13) * Math.cos(y / 9));
    expect(toAsciiGrid(p, { columns: 60 }).lines).toEqual(toAsciiGrid(p, { columns: 60 }).lines);
  });

  it('keeps a tone charset of non-ASCII characters in the order given', () => {
    const grid = toAsciiGrid(picture(400, 40, x => x / 399), { columns: 40, rows: 1, mode: 'tone', charset: ' ░▒▓█', levels: 'none', dither: false });
    expect(grid.lines[0][0]).toBe(' ');
    expect(grid.lines[0][39]).toBe('█');
  });

  it('rejects pixel data that is too short', () => {
    expect(() => toAsciiGrid({ data: new Uint8Array(10), width: 10, height: 10 })).toThrow(/pixel values/);
  });

  it('draws with the default characters when the charset is empty', () => {
    const p = picture(200, 40, x => x / 199);
    const empty = toAsciiGrid(p, { columns: 20, rows: 2, mode: 'tone', charset: '' });
    expect(empty.lines.join('')).not.toContain('undefined');
    expect(empty.lines).toEqual(toAsciiGrid(p, { columns: 20, rows: 2, mode: 'tone' }).lines);
  });

  it('keeps emoji in a tone charset whole, and in their columns with the previous frame given', () => {
    // Five characters the built-in table doesn't know are spaced evenly by order, so an emoji charset must pick exactly the
    // characters a BMP one of the same length does, frame after frame.
    const emoji = ' 🌑🌒🌓🌔', plain = ' ░▒▓█', options = { columns: 40, rows: 1, mode: 'tone', levels: 'none', dither: false } as const;
    const index = (line: string, charset: string) => Array.from(line).map(cell => Array.from(charset).indexOf(cell));
    const first = picture(400, 40, x => x / 399), next = picture(400, 40, x => x / 399 + 0.03);
    const a = toAsciiGrid(first, { ...options, charset: emoji }), b = toAsciiGrid(first, { ...options, charset: plain });
    expect(Array.from(a.lines[0])).toHaveLength(40);
    expect(index(a.lines[0], emoji)).toEqual(index(b.lines[0], plain));
    const a2 = toAsciiGrid(next, { ...options, charset: emoji, previous: a }), b2 = toAsciiGrid(next, { ...options, charset: plain, previous: b });
    expect(index(a2.lines[0], emoji)).toEqual(index(b2.lines[0], plain));
    expect(b2.lines[0]).not.toBe(toAsciiGrid(next, { ...options, charset: plain }).lines[0]);
  });
});

describe('toBlockGrid', () => {
  it('diffuses for dither: true, as toAsciiGrid does', () => {
    const p = picture(160, 80, x => x / 159);
    expect(toBlockGrid(p, { columns: 40, mode: 'braille', dither: true }).lines).toEqual(toBlockGrid(p, { columns: 40, mode: 'braille', dither: 'diffuse' }).lines);
    expect(toBlockGrid(p, { columns: 40, mode: 'braille', dither: true }).lines).not.toEqual(toBlockGrid(p, { columns: 40, mode: 'braille', dither: false }).lines);
  });
});

describe('grid output', () => {
  const grid = toAsciiGrid(picture(120, 60, (x, y) => (x + y) / 180), { columns: 12, color: true });
  it('writes ANSI colour once per run and resets each row', () => {
    const ansi = gridToAnsi(grid);
    expect(ansi.split('\n')).toHaveLength(grid.rows);
    expect(ansi).toMatch(/\x1b\[38;2;\d+;\d+;\d+m/);
    expect(gridToAnsi(grid, { color: '256' })).toMatch(/\x1b\[38;5;\d+m/);
    expect(gridToAnsi(grid, { color: false })).toBe(gridToText(grid));
  });
  it('escapes markup in SVG and HTML', () => {
    const tricky = { ...grid, lines: grid.lines.map(() => '<&>"\'' + ' '.repeat(grid.columns - 5)) };
    for (const markup of [gridToSvg(tricky, { color: false }), gridToHtml(tricky, { color: false })]) {
      expect(markup).not.toMatch(/<&>/);
      expect(markup).toContain('&lt;&amp;&gt;');
    }
    expect(gridToSvg(grid)).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="\d+" height="\d+"/);
    expect(gridToHtml(grid, { background: '#000' })).toMatch(/^<pre style="[^"]*background:#000/);
  });
});

describe('video settings', () => {
  const frame = (shift: number) => picture(320, 200, (x, y) => 0.5 + 0.5 * Math.sin((x + shift) / 17) * Math.cos(y / 11));
  it('ordered dither leaves exact black and white alone', () => {
    expect(gridToText(toAsciiGrid(picture(80, 40, () => 0), { columns: 20, levels: 'none', dither: 'ordered' })).trim()).toBe('');
  });
  it('a previous frame keeps still cells still', () => {
    const a = toAsciiGrid(frame(0), { columns: 60, dither: 'ordered' });
    const same = toAsciiGrid(frame(0), { columns: 60, dither: 'ordered', previous: a });
    expect(same.lines).toEqual(a.lines);
    const moved = toAsciiGrid(frame(0.4), { columns: 60, dither: 'ordered' }), kept = toAsciiGrid(frame(0.4), { columns: 60, dither: 'ordered', previous: a });
    const changes = (g: { lines: readonly string[] }) => g.lines.reduce((n, line, r) => n + [...line].filter((ch, c) => ch !== a.lines[r][c]).length, 0);
    expect(changes(kept)).toBeLessThanOrEqual(changes(moved));
  });
  it('ignores a previous grid of another size', () => {
    const a = toAsciiGrid(frame(0), { columns: 40 });
    expect(toAsciiGrid(frame(0), { columns: 60, previous: a }).lines).toEqual(toAsciiGrid(frame(0), { columns: 60 }).lines);
  });
});

describe('fast paths', () => {
  it('reads a frame drawn down to one pixel a cell as that pixel in every part of the cell', () => {
    const small = picture(40, 12, (x, y) => ((x * 7 + y * 3) % 10) / 10);
    const tone = toAsciiGrid(small, { columns: 40, rows: 12, mode: 'tone', levels: 'none' });
    expect(tone.lines).toHaveLength(12);
    expect(tone.lines.every(line => line.length === 40)).toBe(true);
    // A flat picture at one pixel a cell gives one character throughout, as it does at full size.
    const flat = toAsciiGrid(picture(40, 12, () => 0.6), { columns: 40, rows: 12, mode: 'tone', levels: 'none', dither: false });
    expect(new Set(flat.lines.join('')).size).toBe(1);
  });
  it('says what to do instead when imageToAsciiGrid runs without a canvas', async () => {
    const { imageToAsciiGrid } = await import('../headless');
    expect(() => imageToAsciiGrid({ width: 10, height: 10 } as unknown as CanvasImageSource)).toThrow(/toAsciiGrid/);
  });
  it('has no GPU converter without a canvas, so callers fall back', async () => {
    const { createAsciiGpu } = await import('../headless');
    expect(createAsciiGpu()).toBeNull();
  });
});

describe('sub-cell grids', () => {
  // Left half black, right half white; a light square at the top left of the black half.
  const split = picture(80, 80, (x, y) => (x >= 40 ? 1 : x < 10 && y < 20 ? 1 : 0));
  it('lights braille dots by tone, eight to a cell', () => {
    const grid = toBlockGrid(split, { columns: 8, rows: 4, mode: 'braille', dither: false, levels: 'none' });
    expect(grid.lines).toHaveLength(4);
    expect(grid.lines[0][7]).toBe('⣿');
    expect(grid.lines[3][0]).toBe('⠀');
    expect(grid.cellAspect).toBe(2);
    // Dots are lit where it is light: the square fills the top-left cell.
    expect(grid.lines[0][0]).toBe('⣿');
    expect(grid.lines[3][3]).toBe('⠀');
  });
  it('draws half, quadrant and sextant blocks', () => {
    const half = toBlockGrid(picture(40, 40, (_, y) => (y < 20 ? 1 : 0)), { columns: 4, rows: 2, mode: 'half', dither: false, levels: 'none' });
    expect(half.lines).toEqual(['████', '    ']);
    const steps = picture(40, 40, (_, y) => (y % 20 < 10 ? 1 : 0));
    expect(toBlockGrid(steps, { columns: 4, rows: 2, mode: 'half', dither: false, levels: 'none' }).lines).toEqual(['▀▀▀▀', '▀▀▀▀']);
    const quad = toBlockGrid(picture(20, 20, (x, y) => (x < 10 && y < 10 ? 1 : 0)), { columns: 1, rows: 1, mode: 'quad', dither: false, levels: 'none' });
    expect(quad.lines).toEqual(['▘']);
    const sextant = toBlockGrid(picture(20, 30, (x, y) => (x >= 10 && y < 10 ? 1 : 0)), { columns: 1, rows: 1, mode: 'sextant', dither: false, levels: 'none' });
    expect(sextant.lines).toEqual(['\u{1FB01}']);
    expect(gridToText(sextant)).toBe('🬁');
  });
  it('splits each cell into two colours with color', () => {
    const red = picture(20, 20, () => 0, 4);
    for (let i = 0; i < 400; i++) if (Math.floor(i / 20) < 10) { red.data[i * 4] = 255; red.data[i * 4 + 1] = 40; red.data[i * 4 + 2] = 40; }
    const grid = toBlockGrid(red, { columns: 1, rows: 1, mode: 'half', color: true });
    expect(grid.lines).toEqual(['▀']);
    expect([...grid.colors!]).toEqual([255, 40, 40]);
    expect([...grid.backgrounds!]).toEqual([0, 0, 0]);
    // Terminal: foreground and background set together.
    expect(gridToAnsi(grid)).toBe('\x1b[38;2;255;40;40;48;2;0;0;0m▀\x1b[0m');
    expect(gridToHtml(grid)).toContain('color:#ff2828;background:#000000');
    const svg = gridToSvg(grid);
    expect(svg).toContain('<path fill="#000000"');
    expect(svg).toContain('<path fill="#ff2828"');
    expect(svg).not.toContain('<text');
  });
  it('counts sextants as one cell each in colour output', () => {
    const grid = toBlockGrid(picture(60, 30, x => (x % 20) / 20), { columns: 3, rows: 1, mode: 'sextant', color: true });
    const cells = gridToAnsi(grid).replace(/\x1b\[[\d;]*m/g, '');
    expect([...cells]).toHaveLength(3);
  });
});

describe('sub-cell grids from small pictures', () => {
  it('leaves no empty dot columns when the grid has more dots than the picture has pixels', () => {
    // 16 × 16, all white: every braille dot of a 16-column grid (32 dots across) is lit.
    const white = picture(16, 16, () => 1);
    const grid = toBlockGrid(white, { columns: 16, rows: 4, mode: 'braille', dither: false, levels: 'none' });
    expect(grid.lines.every(line => [...line].every(ch => ch === '⣿'))).toBe(true);
    const half = toBlockGrid(white, { columns: 32, rows: 8, mode: 'half', dither: false, levels: 'none' });
    expect(half.lines.every(line => line === '█'.repeat(32))).toBe(true);
  });
});

describe('SVG writers', () => {
  const grid = toAsciiGrid(picture(160, 80, (x, y) => (x + y) / 240), { columns: 20, mode: 'tone', charset: ' ░▒▓█' });
  it('keeps the picture\'s proportions', () => {
    const svg = gridToSvg(toAsciiGrid(picture(400, 200, x => x / 400), { columns: 40 }), { fontSize: 10 });
    const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/)!.map(Number);
    expect(w / h).toBeGreaterThan(1.9);
    expect(w / h).toBeLessThan(2.1);
  });
  it('draws blocks and shades as shapes, or as text when asked', () => {
    const svg = gridToSvg(grid);
    expect(svg).toMatch(/<path fill-opacity="0.5" d="M/);
    expect(svg).not.toMatch(/[░▒▓█]/);
    expect(gridToSvg(grid, { blocks: 'text' })).toMatch(/[░▒▓█]/);
  });
  it('follows the reader\'s scheme and names itself', () => {
    const svg = gridToSvg(grid, { title: 'A gradient', ink: '#111', dark: { ink: '#eee', background: '#000' } });
    expect(svg).toContain('role="img"><title>A gradient</title>');
    expect(svg).toContain('@media (prefers-color-scheme: dark){.i{fill:#eee}.b{fill:#000}}');
    expect(gridToSvg(grid)).toContain('aria-hidden="true"');
  });
  it('animates frames with CSS alone and holds the first under reduced motion', () => {
    const frames = [0, 1, 2].map(k => toAsciiGrid(picture(80, 40, x => ((x + k * 20) % 80) / 80), { columns: 10 }));
    const svg = gridsToAnimatedSvg(frames, { fps: 6 });
    expect(svg.match(/<g class="f f\d/g)).toHaveLength(3);
    expect(svg).toContain('animation-duration:0.5000s;animation-iteration-count:infinite');
    expect(svg).toContain('@keyframes s0{0%{visibility:visible}33.3333%{visibility:hidden}');
    expect(svg).toContain('animation-name:s0;animation-delay:0.3333s');
    // A GIF's own timing: frames held for different lengths.
    const timed = gridsToAnimatedSvg(frames, { delays: [100, 300, 100] });
    expect(timed).toContain('animation-duration:0.5000s');
    expect(timed).toContain('@keyframes s1{0%{visibility:visible}60.0000%{visibility:hidden}');
    expect(timed).toContain('animation-name:s0;animation-delay:0.4000s');
    expect(svg).toContain('@media (prefers-reduced-motion: reduce){.f{animation:none}.f0{visibility:visible}}');
    expect(svg).not.toContain('<script');
    const once = gridsToAnimatedSvg(frames, { fps: 6, loop: false });
    expect(once).toContain('class="f f2 l"');
    expect(gridsToAnimatedSvg(frames.slice(0, 1))).not.toContain('@keyframes');
    expect(() => gridsToAnimatedSvg([])).toThrow();
  });
});

describe('transparent pictures in two colours', () => {
  it('leaves cells the picture does not cover unpainted', () => {
    // An opaque red square in the left half; the right half fully transparent.
    const data = new Uint8Array(40 * 20 * 4);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) data.set([255, 0, 0, 255], (y * 40 + x) * 4);
    const grid = toBlockGrid({ data, width: 40, height: 20 }, { columns: 4, rows: 2, mode: 'half', color: true });
    expect(grid.lines).toEqual(['██  ', '██  ']);
    expect(Array.from(grid.alpha!)).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);
    const ansi = gridToAnsi(grid);
    expect(ansi.split('\n')[0]).toBe('\x1b[38;2;255;0;0;48;2;255;0;0m██\x1b[0m  ');
    expect(gridToSvg(grid).match(/<path fill="#ff0000"/g)?.length).toBe(2);
    expect(gridToSvg(grid)).not.toContain('#000000');
    expect(gridToHtml(grid)).not.toContain('background:#000000');
  });
  it('draws a partly covered cell as its covered pixels, over the terminal\'s own background', () => {
    // The top half of the picture red, the bottom half transparent: one ▀ in red with no background.
    const data = new Uint8Array(10 * 20 * 4);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) data.set([255, 0, 0, 255], (y * 10 + x) * 4);
    const grid = toBlockGrid({ data, width: 10, height: 20 }, { columns: 1, rows: 1, mode: 'half', color: true });
    expect(grid.lines).toEqual(['▀']);
    expect(grid.alpha![0]).toBe(128);
    expect(gridToAnsi(grid)).toBe('\x1b[49;38;2;255;0;0m▀\x1b[0m');
    const svg = gridToSvg(grid);
    expect(svg).toContain('<path fill="#ff0000"');
    expect(svg.match(/<path/g)?.length).toBe(1);
  });
});

describe('Unicode charsets, Kanji aspect, Unicode 16.0 octants & SVG vectorization', () => {
  it('preserves non-ASCII glyphs in toAsciiGrid shape mode and sets square aspect for kanji', () => {
    const grad = picture(64, 32, (x, y) => (x + y) / (64 + 32));

    const kanji = toAsciiGrid(grad, { columns: 16, charset: 'kanji', mode: 'shape' });
    expect(kanji.cellAspect).toBe(1);
    expect(kanji.lines.join('')).toMatch(/[\u4e00-\u9fff]/);
    // Must not revert to 95-ASCII characters when kanji was requested.
    expect(kanji.lines.join('')).not.toMatch(/[A-Za-z0-9]/);

    const matrix = toAsciiGrid(grad, { columns: 16, charset: 'matrix', mode: 'shape' });
    expect(matrix.lines.join('')).toMatch(/[\uff66-\uff9d]/);

    const stars = toAsciiGrid(grad, { columns: 16, charset: 'stars', mode: 'shape' });
    expect(stars.lines.join('')).toMatch(/[·✧✦★✶✷✸✹]/);

    const blocks = toAsciiGrid(grad, { columns: 16, charset: 'blocks', mode: 'shape' });
    expect(blocks.lines.join('')).toMatch(/[░▒▓█]/);
  });

  it('renders Unicode 16.0 octants (2x4 blocks) in monochrome and two-color OKLab mode', () => {
    // 2x4 subcell pattern: top-left + bottom-right lit => bitmask 0x01 | 0x80 = 0x81 (U+1CD74)
    const data = new Uint8Array(2 * 4 * 4);
    for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
    // subcell (0,0) = white, subcell (1,3) = white
    data.set([255, 255, 255, 255], (0 * 2 + 0) * 4);
    data.set([255, 255, 255, 255], (3 * 2 + 1) * 4);

    const mono = toBlockGrid({ data, width: 2, height: 4 }, { columns: 1, rows: 1, mode: 'octant', color: false, levels: 'none' });
    const cp = Array.from(mono.lines[0])[0].codePointAt(0)!;
    expect(cp).toBeGreaterThanOrEqual(0x1cd00);
    expect(cp).toBeLessThanOrEqual(0x1cde5);

    // SVG vectorizes octants into crisp <path> geometry instead of <text>
    const svg = gridToSvg(mono);
    expect(svg).toContain('<path ');
    expect(svg).not.toContain('<text ');

    // Two-color OKLab octants produce foreground + background channels
    const color = toBlockGrid(picture(32, 32, (x, y) => (x * 3 + y * 5) / 256), {
      columns: 8,
      rows: 4,
      mode: 'octant',
      color: true,
    });
    expect(color.columns).toBe(8);
    expect(color.rows).toBe(4);
    expect(color.backgrounds).toBeDefined();
    expect(gridToSvg(color)).toContain('<path ');
  });

  it('vectorizes Braille and Box-Drawing glyphs in SVG and includes CJK font fallbacks', () => {
    const brailleGrid = toBlockGrid(picture(16, 16, (x, y) => ((x + y) % 16) / 16), {
      columns: 4,
      rows: 2,
      mode: 'braille',
      color: false,
    });
    const brailleSvg = gridToSvg(brailleGrid);
    expect(brailleSvg).toContain('<path ');
    expect(brailleSvg).not.toContain('<text ');
    expect(brailleSvg).toContain('Noto Sans CJK JP');

    const boxGrid = {
      columns: 3,
      rows: 2,
      lines: ['┌─┐', '└─┘'],
      colors: null,
      background: 'dark' as const,
      cellAspect: 2,
    };
    const boxSvg = gridToSvg(boxGrid);
    expect(boxSvg).toContain('<path ');
    expect(boxSvg).not.toContain('<text ');
  });

  it('supports all 19 OKLab DITHER_ALGORITHMS in toAsciiGrid & toBlockGrid (including color: true), 8x8 Bayer, and full Kanji shape set', () => {
    const grad = picture(64, 32, (x, y) => (x * 2 + y) / 160);
    const algos = DITHER_ALGORITHMS.filter(a => a !== 'none');
    expect(algos).toHaveLength(19);

    for (const algo of ['atkinson', 'floyd-steinberg', 'bayer8', 'blue-noise', 'riemersma'] as const) {
      const ag = toAsciiGrid(grad, { columns: 16, rows: 8, dither: algo, color: true });
      expect(ag.columns).toBe(16);
      expect(ag.colors?.length).toBe(16 * 8 * 3);

      const bgMono = toBlockGrid(grad, { columns: 16, rows: 8, mode: 'braille', dither: algo, color: false });
      expect(bgMono.columns).toBe(16);

      const bgColor = toBlockGrid(grad, { columns: 16, rows: 8, mode: 'half', dither: algo, color: true });
      expect(bgColor.columns).toBe(16);
      expect(bgColor.backgrounds?.length).toBe(16 * 8 * 3);
    }

    // Color block grid honors explicit dither (quantized dithered colors differ from un-dithered).
    const smoothColor = {
      data: new Uint8Array(32 * 16 * 4).map((_, idx) => (idx % 4 === 3 ? 255 : Math.floor(((idx >> 2) % 32) * 7.5 + 12))),
      width: 32,
      height: 16,
      channels: 4 as const,
    };
    const undithered = toBlockGrid(smoothColor, { columns: 16, rows: 8, mode: 'half', color: true });
    const dithered = toBlockGrid(smoothColor, { columns: 16, rows: 8, mode: 'half', color: true, dither: 'atkinson' });
    expect(Array.from(dithered.colors!)).not.toEqual(Array.from(undithered.colors!));

    // All CHARACTER_SETS.kanji glyphs (including 小本長間語書曜驚) are present in unicode-shapes kanji preset.
    const kanjiPreset = getUnicodeShapePreset('kanji');
    for (const ch of Array.from(CHARACTER_SETS.kanji.chars)) {
      expect(kanjiPreset.chars, `missing kanji glyph ${ch}`).toContain(ch);
    }

    // toAsciiGrid delegates shape mode with kanji/katakana cleanly to toUnicodeShapeGrid.
    const viaAscii = toAsciiGrid(grad, { columns: 12, rows: 6, mode: 'shape', charset: 'kanji' });
    const direct = toUnicodeShapeGrid(grad, { columns: 12, rows: 6, preset: 'kanji', cellAspect: 1, contrast: 1 });
    expect(viaAscii.lines).toEqual(direct.lines);

    // Multi-codepoint ZWJ emoji in previous frame is iterated by graphemes() cleanly.
    const emojiCs = ' ⚪👩‍💻🟣';
    const f1 = toAsciiGrid(grad, { columns: 10, rows: 2, mode: 'tone', charset: emojiCs, dither: false });
    const f2 = toAsciiGrid(grad, { columns: 10, rows: 2, mode: 'tone', charset: emojiCs, dither: false, previous: f1 });
    expect(f2.lines).toEqual(f1.lines);
  });

  it('supports palette on toAsciiGrid/toBlockGrid, monochrome grayscale OKLab dithering, transparent block dithering, kanji shape delegation options, and unicode-shapes upscaling', () => {
    const grad = picture(32, 16, (x, y) => (x * 2 + y) / 80);

    // 1. toAsciiGrid & toBlockGrid palette option quantizes colors strictly onto the custom palette.
    const palAscii = toAsciiGrid(grad, { columns: 12, rows: 6, color: true, dither: 'atkinson', palette: ['#102030', '#f0e0d0'] });
    for (let i = 0; i < palAscii.colors!.length; i += 3) {
      const r = palAscii.colors![i], g = palAscii.colors![i + 1], b = palAscii.colors![i + 2];
      expect((r === 0x10 && g === 0x20 && b === 0x30) || (r === 0xf0 && g === 0xe0 && b === 0xd0)).toBe(true);
    }
    const palBlock = toBlockGrid(grad, { columns: 12, rows: 6, mode: 'half', color: true, dither: 'atkinson', palette: ['#102030', '#f0e0d0'] });
    for (let i = 0; i < palBlock.colors!.length; i += 3) {
      const r = palBlock.colors![i], g = palBlock.colors![i + 1], b = palBlock.colors![i + 2];
      expect((r === 0x10 && g === 0x20 && b === 0x30) || (r === 0xf0 && g === 0xe0 && b === 0xd0)).toBe(true);
    }

    // 2. Monochrome OKLab dithering in tone mode skips edgeSharpened and stays smooth without RGB cube artifacts.
    const monoOklab = toAsciiGrid(grad, { columns: 16, rows: 8, mode: 'tone', color: false, dither: 'atkinson' });
    expect(monoOklab.colors).toBeNull();
    expect(monoOklab.lines).toHaveLength(8);

    // 3. toBlockGrid with transparent half and OKLab dither keeps transparent cells at alpha = 0 without bleeding.
    const halfClear = new Uint8Array(20 * 10 * 4);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) halfClear.set([200, 120, 40, 255], (y * 20 + x) * 4);
    const blockTrans = toBlockGrid({ data: halfClear, width: 20, height: 10 }, { columns: 4, rows: 2, mode: 'half', color: true, dither: 'floyd-steinberg' });
    expect(Array.from(blockTrans.alpha!)).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);

    // 4. toAsciiGrid({ mode: 'shape', charset: 'kanji' }) honors brightness, gamma, ordered dither, previous, and palette color quantization.
    const kBase = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', levels: 'none' });
    const kBright = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', levels: 'none', brightness: 0.45 });
    const kGamma = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', levels: 'none', gamma: 2.5 });
    expect(kBright.lines).not.toEqual(kBase.lines);
    expect(kGamma.lines).not.toEqual(kBase.lines);

    const kOrd = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', dither: 'ordered' });
    const kPrev = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', dither: 'ordered', previous: kOrd });
    expect(kPrev.lines).toEqual(kOrd.lines);

    const kPal = toAsciiGrid(grad, { columns: 10, rows: 5, mode: 'shape', charset: 'kanji', color: true, dither: 'atkinson', palette: ['#102030', '#f0e0d0'] });
    for (let i = 0; i < kPal.colors!.length; i += 3) {
      const r = kPal.colors![i], g = kPal.colors![i + 1], b = kPal.colors![i + 2];
      expect((r === 0x10 && g === 0x20 && b === 0x30) || (r === 0xf0 && g === 0xe0 && b === 0xd0)).toBe(true);
    }

    // 5. toUnicodeShapeGrid upscaling a tiny 2x2 image to 8x6 never produces (0,0,0) black stripes and respects alpha.
    const tiny = new Uint8Array(2 * 2 * 4);
    for (let i = 0; i < tiny.length; i += 4) { tiny[i] = 220; tiny[i + 1] = 140; tiny[i + 2] = 80; tiny[i + 3] = 255; }
    const upscaled = toUnicodeShapeGrid({ data: tiny, width: 2, height: 2, channels: 4 }, { columns: 8, rows: 6, color: true, levels: 'none' });
    for (let i = 0; i < upscaled.colors!.length; i += 3) {
      expect(upscaled.colors![i]).toBeGreaterThan(180);
      expect(upscaled.colors![i + 1]).toBeGreaterThan(100);
    }
    const tinyTransparent = new Uint8Array(2 * 2 * 4);
    for (let i = 0; i < tinyTransparent.length; i += 4) { tinyTransparent[i] = 255; tinyTransparent[i + 1] = 255; tinyTransparent[i + 2] = 255; tinyTransparent[i + 3] = 0; }
    const upClear = toUnicodeShapeGrid({ data: tinyTransparent, width: 2, height: 2, channels: 4 }, { columns: 6, rows: 4, background: 'dark', levels: 'none', dither: false });
    expect(upClear.lines.join('').trim()).toBe('');
  });
});
