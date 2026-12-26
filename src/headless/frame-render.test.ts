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
});
