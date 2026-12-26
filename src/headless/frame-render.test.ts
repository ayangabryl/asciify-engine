import { describe, expect, it } from 'vitest';
import { FIELD_MARKS } from '../field/field-model';
import {
  BACKGROUND_FRAME_PRESETS,
  BANNER_FONTS,
  DITHER_ALGORITHMS,
  STUDIO_PALETTES,
  STUDIO_TEXT_FONTS,
  ditherPixels,
  encodeGif,
  encodePng,
  rasterizeGrid,
  renderBackgroundAnimatedSvg,
  renderBackgroundFrame,
  renderBackgroundGif,
  resolveFigletFont,
  textBanner,
} from './frame-render';

describe('pure-Node headless frame-render pipeline', () => {
  it('renders every single one of the 25 background presets deterministically in pure Node', () => {
    expect(BACKGROUND_FRAME_PRESETS).toHaveLength(25);
    for (const presetId of BACKGROUND_FRAME_PRESETS) {
      const gridA = renderBackgroundFrame(presetId, { cols: 24, rows: 12, frame: 15, fps: 30, seed: 42 });
      const gridB = renderBackgroundFrame(presetId, { cols: 24, rows: 12, time: 0.5, seed: 42 });
      expect(gridA.columns, presetId).toBe(24);
      expect(gridA.rows, presetId).toBe(12);
      expect(gridA.lines, presetId).toEqual(gridB.lines);
      expect(Array.from(gridA.colors!), presetId).toEqual(Array.from(gridB.colors!));
      // Must produce non-degenerate output (at least 2 distinct colors or chars)
      const uniqChars = new Set(Array.from(gridA.lines.join('')));
      expect(uniqChars.size, `${presetId} tonal variation`).toBeGreaterThan(1);
    }
  });

  it('supports all 6 output formats: grid, rgba, png, svg, text, ansi', () => {
    const grid = renderBackgroundFrame('shaderArcs', { cols: 20, rows: 10, time: 1.2, format: 'grid' });
    expect(grid.columns).toBe(20);
    expect(grid.rows).toBe(10);

    const text = renderBackgroundFrame('shaderArcs', { cols: 20, rows: 10, time: 1.2, format: 'text' });
    expect(text.split('\n')).toHaveLength(10);

    const ansi = renderBackgroundFrame('shaderArcs', { cols: 20, rows: 10, time: 1.2, format: 'ansi' });
    expect(ansi).toContain('\x1b[38;2;');

    const svg = renderBackgroundFrame('shaderArcs', { cols: 20, rows: 10, time: 1.2, format: 'svg' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain('</svg>');

    const rgba = renderBackgroundFrame('shaderArcs', { width: 48, height: 24, time: 1.2, format: 'rgba' });
    expect(rgba).toBeInstanceOf(Uint8Array);
    expect(rgba.length).toBe(48 * 24 * 4);

    const png = renderBackgroundFrame('shaderArcs', { width: 48, height: 24, time: 1.2, format: 'png' });
    expect(png).toBeInstanceOf(Uint8Array);
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it('supports all finishes, custom charsets (including kanji), and OKLab dithering', () => {
    const finishes = ['plain', 'ascii', 'hybrid', 'grain', 'gradient', 'bayer', 'halftone', 'mercury', 'prism', 'foil', 'silk'] as const;
    for (const finish of finishes) {
      const rgba = renderBackgroundFrame('shaderRibbon', {
        width: 32,
        height: 16,
        time: 0.7,
        finish,
        format: 'rgba',
      });
      expect(rgba.length, finish).toBe(32 * 16 * 4);
    }

    const kanjiGrid = renderBackgroundFrame('shaderTopo', {
      cols: 16,
      rows: 8,
      charset: 'kanji',
      time: 0.4,
      format: 'grid',
    });
    expect(kanjiGrid.cellAspect).toBe(1);
    expect(kanjiGrid.lines.join('')).toMatch(/[\u4e00-\u9fff]/);

    const dithered = renderBackgroundFrame('shaderPrism', {
      width: 32,
      height: 16,
      palette: ['#111111', '#f5f2eb'],
      ditherAlgorithm: 'atkinson',
      ditherColorSpace: 'oklab',
      format: 'rgba',
    });
    for (let i = 0; i < dithered.length; i += 4) {
      const ok = (dithered[i] === 0x11 && dithered[i + 1] === 0x11) || (dithered[i] === 0xf5 && dithered[i + 1] === 0xf2);
      expect(ok).toBe(true);
    }
  });

  it('re-exports ditherPixels, rasterizeGrid, encodePng, encodeGif, and pure-Node textBanner with alias lookup', async () => {
    expect(DITHER_ALGORITHMS.length).toBeGreaterThanOrEqual(19);
    expect(STUDIO_PALETTES.mono).toBeDefined();
    expect(typeof ditherPixels).toBe('function');

    // Case-insensitive & alias lookup across Studio & CLI FIGlet names
    expect(resolveFigletFont('ThreeD')?.name).toBe('3-D');
    expect(resolveFigletFont('3-d')?.key).toBe('ThreeD');
    expect(resolveFigletFont('AnsiShadow')?.name).toBe('ANSI Shadow');
    expect(resolveFigletFont('ansi shadow')?.key).toBe('AnsiShadow');
    expect(resolveFigletFont('star-wars')?.key).toBe('Starwars');
    expect(STUDIO_TEXT_FONTS).toHaveLength(31);
    expect(BANNER_FONTS).toHaveLength(31);

    const banner1 = await textBanner('HI', { font: '3-d' });
    const banner2 = await textBanner('HI', { font: 'ThreeD' });
    expect(banner1).toBe(banner2);
    expect(banner1.split('\n').length).toBeGreaterThan(3);

    const grid = renderBackgroundFrame('halo', { cols: 16, rows: 8, format: 'grid' });
    const img = rasterizeGrid(grid, {
      size: 16,
      ink: [240, 240, 240],
      background: [11, 11, 10],
      color: true,
    });
    const png = encodePng([img], [0], false);
    expect(png[0]).toBe(0x89);
    const gif = await encodeGif([img], [80], true);
    expect(String.fromCharCode(...gif.slice(0, 6))).toBe('GIF89a');
  });

  it('matches browser preset defaults, SCATTER_LOOK, wordField text, fluid stepping, 24K gold foil, luxury glyphs, and pre-glyph dithering', () => {
    // Non-shader scenes default to neutral monochrome plain finish (no fabricated cobalt/aurora/phosphor).
    for (const id of ['caustics', 'mesh', 'cascade', 'ripple']) {
      const g = renderBackgroundFrame(id, { cols: 24, rows: 12, time: 0.6, format: 'grid' });
      const cols = g.colors!;
      for (let i = 0; i < cols.length; i += 3) {
        expect(Math.abs(cols[i] - cols[i + 2]), `${id} neutral monochrome`).toBeLessThanOrEqual(16);
      }
    }

    // Swell & Zine default to dot marks in plain finish.
    for (const id of ['swell', 'zine']) {
      const g = renderBackgroundFrame(id, { cols: 24, rows: 12, time: 0.6, format: 'grid' });
      expect(g.cellAspect).toBe(1);
      expect(g.lines.join('')).toMatch(/[·∙•●]/);
    }

    // Simulations honor SCATTER_LOOK (`a-zA-Z0-9` letters).
    for (const id of ['estuary', 'capillary', 'shockwave']) {
      const g = renderBackgroundFrame(id, { cols: 24, rows: 12, time: 0.8, seed: 3, format: 'grid' });
      expect(g.lines.join('')).toMatch(/[A-Za-z0-9]/);
    }

    // wordField supports `text` and `glyphOrder: 'text'`.
    const wf = renderBackgroundFrame('wordField', {
      cols: 28,
      rows: 10,
      time: 0.5,
      text: 'ZENITH',
      glyphOrder: 'text',
      format: 'grid',
    });
    expect(wf.lines.join('')).toMatch(/[ZENITH]/);
    expect(wf.lines.join('').replace(/[ ZENITH]/g, '')).toBe('');

    // Fluid steps smoothly & deterministically across time.
    const flA = renderBackgroundFrame('fluid', { cols: 24, rows: 12, time: 0.2, seed: 1, format: 'grid' });
    const flB = renderBackgroundFrame('fluid', { cols: 24, rows: 12, time: 1.4, seed: 1, format: 'grid' });
    expect(flA.lines).not.toEqual(flB.lines);

    // Foil renders warm 24K gold metallic tones (R >= G >= B, no rainbow blue/cyan spikes).
    const foil = renderBackgroundFrame('shaderRibbon', { width: 48, height: 24, time: 0.7, finish: 'foil', format: 'rgba' });
    let goldPixels = 0;
    for (let i = 0; i < foil.length; i += 4) {
      const r = foil[i], g = foil[i + 1], b = foil[i + 2];
      if (r > 60) {
        goldPixels++;
        expect(r).toBeGreaterThanOrEqual(g - 4);
        expect(g).toBeGreaterThanOrEqual(b - 4);
      }
    }
    expect(goldPixels).toBeGreaterThan(20);

    // Luxury finishes render rasterized glyphs in rgba output.
    for (const finish of ['mercury', 'prism', 'foil', 'silk'] as const) {
      const a = renderBackgroundFrame('shaderRibbon', { width: 48, height: 24, time: 0.7, finish, charset: ' .', format: 'rgba' });
      const b = renderBackgroundFrame('shaderRibbon', { width: 48, height: 24, time: 0.7, finish, charset: ' @', format: 'rgba' });
      let diff = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff++;
      expect(diff, `${finish} renders glyphs in rgba`).toBeGreaterThan(20);
    }

    // Dithering runs BEFORE glyph selection so dithering changes characters as well as colors.
    const plainG = renderBackgroundFrame('shaderRibbon', { cols: 32, rows: 16, time: 0.7, palette: ['#111111', '#f5f2eb'], format: 'grid' });
    const ditherG = renderBackgroundFrame('shaderRibbon', { cols: 32, rows: 16, time: 0.7, palette: ['#111111', '#f5f2eb'], ditherAlgorithm: 'atkinson', format: 'grid' });
    expect(ditherG.lines).not.toEqual(plainG.lines);
  });

  it('guards NaN/Infinity inputs, caps sim resolution for high-res frames, avoids double-dithering foil, auto-upgrades shader charset, supports 2x4 braille/octant marks, plain shader graphite, and honors background', () => {
    // Non-finite numeric inputs never throw in sampleStops() or allocate invalid buffers.
    const safeGrid = renderBackgroundFrame('shaderArcs', {
      cols: Number.NaN,
      rows: Number.POSITIVE_INFINITY,
      width: Number.NaN,
      height: Number.NEGATIVE_INFINITY,
      time: Number.NaN,
      frame: Number.NaN,
      fps: Number.NaN,
      speed: Number.NaN,
      cellSize: Number.NaN,
      contrast: Number.NaN,
      brightness: Number.NaN,
      gamma: Number.NaN,
      format: 'grid',
    });
    expect(safeGrid.columns).toBeGreaterThanOrEqual(2);
    expect(safeGrid.rows).toBeGreaterThanOrEqual(2);

    // High-res simulation renders stay fast via capped sim grid + bilinear upsampling.
    const t0 = performance.now();
    const hdCap = renderBackgroundFrame('capillary', { width: 640, height: 360, time: 0.8, finish: 'gradient', format: 'rgba' });
    expect(hdCap.length).toBe(640 * 360 * 4);
    expect(performance.now() - t0).toBeLessThan(1500);

    // Foil + ditherAlgorithm must NEVER re-quantize 24K gold into paletteHex (e.g. pure cyan/blue).
    const foilDither = renderBackgroundFrame('shaderRibbon', {
      width: 48,
      height: 24,
      time: 0.7,
      finish: 'foil',
      palette: ['#0000ff', '#00ffff'],
      ditherAlgorithm: 'atkinson',
      format: 'rgba',
    });
    let warmGold = 0;
    for (let i = 0; i < foilDither.length; i += 4) {
      if (foilDither[i] > 80 && foilDither[i] >= foilDither[i + 1] && foilDither[i + 1] > foilDither[i + 2] + 20) warmGold++;
    }
    expect(warmGold).toBeGreaterThan(20);

    // Passing explicit charset on a grain/gradient/halftone shader auto-upgrades to hybrid so glyphs render in rgba.
    const sA = renderBackgroundFrame('shaderGrain', { width: 64, height: 32, time: 0.7, charset: ' .', format: 'rgba' });
    const sB = renderBackgroundFrame('shaderGrain', { width: 64, height: 32, time: 0.7, charset: ' @', format: 'rgba' });
    let charsetDiff = 0;
    for (let i = 0; i < sA.length; i += 4) if (sA[i] !== sB[i] || sA[i + 1] !== sB[i + 1] || sA[i + 2] !== sB[i + 2]) charsetDiff++;
    expect(charsetDiff).toBeGreaterThan(20);
    const arcA = renderBackgroundFrame('shaderArcs', { width: 96, height: 64, cols: 16, rows: 10, time: 0.7, charset: ' .', format: 'rgba' });
    const arcB = renderBackgroundFrame('shaderArcs', { width: 96, height: 64, cols: 16, rows: 10, time: 0.7, charset: ' @', format: 'rgba' });
    let arcDiff = 0;
    for (let i = 0; i < arcA.length; i += 4) if (arcA[i] !== arcB[i] || arcA[i + 1] !== arcB[i + 1] || arcA[i + 2] !== arcB[i + 2]) arcDiff++;
    expect(arcDiff).toBeGreaterThan(20);

    // 2x4 braille & octant marks in frame-render.
    const br = renderBackgroundFrame('halo', { cols: 20, rows: 10, time: 0.5, mark: 'braille', format: 'grid' });
    expect([...br.lines.join('')].every(ch => { const cp = ch.codePointAt(0)!; return cp >= 0x2800 && cp <= 0x28ff; })).toBe(true);
    const oc = renderBackgroundFrame('halo', { cols: 20, rows: 10, time: 0.5, mark: 'octant', format: 'grid' });
    expect([...oc.lines.join('')].some(ch => ch !== ' ')).toBe(true);
    const ocRgba = renderBackgroundFrame('halo', { width: 64, height: 32, time: 0.5, mark: 'octant', format: 'rgba' });
    expect(ocRgba.length).toBe(64 * 32 * 4);

    // shader* with finish: 'plain' and no explicit palette renders monochrome graphite.
    const plainShader = renderBackgroundFrame('shaderArcs', { cols: 24, rows: 12, time: 0.7, finish: 'plain', format: 'grid' });
    const pc = plainShader.colors!;
    for (let i = 0; i < pc.length; i += 3) {
      expect(Math.abs(pc[i] - pc[i + 2])).toBeLessThanOrEqual(16);
    }

    // options.background is honored on pixel shader finishes (gradient & hybrid).
    const customBg = renderBackgroundFrame('halo', { width: 32, height: 16, time: 0.5, finish: 'gradient', background: '#224466', format: 'rgba' });
    // Corner pixel of halo is tone ~0 -> grounded to #224466
    expect(Math.abs(customBg[0] - 0x22)).toBeLessThanOrEqual(8);
    expect(Math.abs(customBg[1] - 0x44)).toBeLessThanOrEqual(8);
    expect(Math.abs(customBg[2] - 0x66)).toBeLessThanOrEqual(8);
    const customHybridBg = renderBackgroundFrame('halo', { width: 32, height: 16, time: 0.5, finish: 'hybrid', background: '#224466', format: 'rgba' });
    expect(Math.abs(customHybridBg[0] - 0x22)).toBeLessThanOrEqual(8);
    expect(Math.abs(customHybridBg[1] - 0x44)).toBeLessThanOrEqual(8);
    expect(Math.abs(customHybridBg[2] - 0x66)).toBeLessThanOrEqual(8);
  });

  it('rasterizes all 23 FIELD_MARKS in both rgba and grid formats and auto-upgrades shader marks to hybrid', () => {
    expect(FIELD_MARKS).toHaveLength(23);
    const signatures = new Set<string>();
    for (const mark of FIELD_MARKS) {
      const rgba = renderBackgroundFrame('halo', {
        width: 48,
        height: 24,
        cols: 12,
        rows: 6,
        time: 0.5,
        mark,
        format: 'rgba',
      });
      expect(rgba.length, `${mark} rgba length`).toBe(48 * 24 * 4);
      // Verify pixels are not all flat background
      const bgR = rgba[0], bgG = rgba[1], bgB = rgba[2];
      let nonBg = 0;
      let checksum = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i] !== bgR || rgba[i + 1] !== bgG || rgba[i + 2] !== bgB) nonBg++;
        checksum = (checksum + rgba[i] * 3 + rgba[i + 1] * 5 + rgba[i + 2] * 7) % 1000003;
      }
      expect(nonBg, `${mark} renders visible geometry`).toBeGreaterThan(10);
      signatures.add(`${mark}:${checksum}`);

      const grid = renderBackgroundFrame('halo', {
        cols: 16,
        rows: 8,
        time: 0.5,
        mark,
        format: 'grid',
      });
      expect(grid.columns, `${mark} grid cols`).toBe(16);
      expect(grid.rows, `${mark} grid rows`).toBe(8);
      expect(new Set(Array.from(grid.lines.join(''))).size, `${mark} grid chars`).toBeGreaterThan(1);
    }
    expect(signatures.size).toBe(23);

    // Shader preset with geometric mark auto-upgrades from 'grain' to 'hybrid'
    const a = renderBackgroundFrame('shaderArcs', { width: 48, height: 24, cols: 12, rows: 6, time: 0.5, mark: 'engraving', format: 'rgba' });
    const b = renderBackgroundFrame('shaderArcs', { width: 48, height: 24, cols: 12, rows: 6, time: 0.5, mark: 'hex', format: 'rgba' });
    let diff = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff++;
    expect(diff).toBeGreaterThan(20);
  });

  it('exports animated GIF via renderBackgroundGif() and animated SVG via renderBackgroundAnimatedSvg()', async () => {
    const gif = await renderBackgroundGif('halo', {
      width: 48,
      height: 24,
      frames: 4,
      fps: 10,
      finish: 'hybrid',
      palette: 'wrapped-acid',
    });
    expect(gif).toBeInstanceOf(Uint8Array);
    expect(String.fromCharCode(...gif.slice(0, 6))).toBe('GIF89a');
    expect(gif.length).toBeGreaterThan(100);

    const svg = renderBackgroundAnimatedSvg('shaderTopo', {
      cols: 20,
      rows: 10,
      frames: 4,
      fps: 12,
      title: 'Topo Animation',
    });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain('<title>Topo Animation</title>');
    expect(svg).toContain('@keyframes');
    expect(svg).toContain('f3');
    expect(svg).toContain('</svg>');
  });
});
