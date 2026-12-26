import { describe, expect, it } from 'vitest';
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
  renderBackgroundFrame,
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
});
