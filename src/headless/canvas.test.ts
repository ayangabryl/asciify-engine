import { describe, expect, it } from 'vitest';
import {
  canvasFromGrid,
  canvasFromText,
  createAsciiCanvas,
  createAsciiTimeline,
  deserializeAsciiCanvas,
  diffAsciiGrids,
} from './canvas';
import { toAsciiGrid } from './grid';
import { toBlockGrid } from './blocks';

describe('AsciiCanvas (ASCII editor & layer compositor)', () => {
  it('draws boxes, smart auto-joining lines, ellipses, text, and exports to Text/ANSI/SVG/HTML', () => {
    const c = createAsciiCanvas(24, 10);
    c.drawRect(0, 0, 24, 10, { border: 'rounded', title: 'EDITOR', fg: '#d4ff00' });
    c.drawLine(2, 5, 21, 5, { boxStyle: 'single', fg: '#ffffff' });
    c.drawLine(12, 2, 12, 8, { boxStyle: 'single', fg: '#ffffff' });
    c.drawText(3, 2, 'Hello\nWorld', { fg: '#80e0ff' });
    c.drawEllipse(18, 3, 2, 1, { char: '●', fg: '#ff6a3d' });

    expect(c.getCell(12, 5).ch).toBe('┼');
    expect(c.getCell(0, 0).ch).toBe('╭');
    expect(c.getCell(23, 9).ch).toBe('╯');

    const text = c.toText();
    expect(text).toContain('EDITOR');
    expect(text).toContain('Hello');
    expect(c.toAnsi()).toContain('\x1b[38;2;');
    expect(c.toSvg()).toContain('<svg');
    expect(c.toHtml()).toContain('<pre');
  });

  it('composites multiple layers with offsets, opacity, visibility, blend modes, mergeDown, and flatten', () => {
    const c = createAsciiCanvas(10, 4);
    c.drawRect(0, 0, 10, 4, { border: 'none', fill: '.', fg: '#404040' });
    const top = c.addLayer({ name: 'Badge', offsetX: 2, offsetY: 1, opacity: 0.5, blendMode: 'normal' });
    c.drawText(0, 0, 'HI', { fg: '#ffffff' });

    expect(c.getCompositeCell(2, 1).ch).toBe('H');
    expect(c.getCompositeCell(3, 1).ch).toBe('I');
    expect(c.getCompositeCell(0, 0).ch).toBe('.');

    c.updateLayer(top.id, { visible: false });
    expect(c.getCompositeCell(2, 1).ch).toBe('.');
    c.updateLayer(top.id, { visible: true });

    expect(c.mergeDown(top.id)).toBe(true);
    expect(c.listLayers()).toHaveLength(1);
    expect(c.getCompositeCell(2, 1).ch).toBe('H');
  });

  it('supports floodFill, copyRegion/pasteRegion, flip, shift, rotate90, crop, and resize', () => {
    const c = createAsciiCanvas(10, 6);
    c.drawRect(0, 0, 10, 6, { border: 'ascii' });
    const count = c.floodFill(2, 2, '#');
    expect(count).toBe(32); // 8x4 interior
    expect(c.getCell(5, 3).ch).toBe('#');
    expect(c.getCell(0, 0).ch).toBe('+');

    const reg = c.copyRegion(0, 0, 4, 3);
    c.clear();
    c.pasteRegion(reg, 2, 1);
    expect(c.getCell(2, 1).ch).toBe('+');
    expect(c.getCell(3, 2).ch).toBe('#');

    c.rotate90();
    expect(c.columns).toBe(6);
    expect(c.rows).toBe(10);

    c.resize(8, 8);
    expect(c.columns).toBe(8);
    expect(c.rows).toBe(8);
  });

  it('blits toAsciiGrid() output cleanly and supports full undo/redo & JSON round-trip', () => {
    const pixels = new Uint8Array(16 * 8 * 4);
    for (let i = 0; i < pixels.length; i += 4) { pixels[i] = 220; pixels[i + 1] = 160; pixels[i + 2] = 60; pixels[i + 3] = 255; }
    const grid = toAsciiGrid({ data: pixels, width: 16, height: 8, channels: 4 }, { columns: 8, color: true });

    const c = canvasFromGrid(grid);
    expect(c.columns).toBe(grid.columns);
    expect(c.rows).toBe(grid.rows);

    c.checkpoint();
    c.setCell(0, 0, 'X', { fg: '#ff0000' });
    expect(c.getCell(0, 0).ch).toBe('X');
    expect(c.canUndo).toBe(true);
    expect(c.undo()).toBe(true);
    expect(c.getCell(0, 0).ch).not.toBe('X');
    expect(c.canRedo).toBe(true);
    expect(c.redo()).toBe(true);
    expect(c.getCell(0, 0).ch).toBe('X');

    const restored = deserializeAsciiCanvas(JSON.stringify(c.serialize()));
    expect(restored.toText()).toBe(c.toText());
    expect(restored.getCell(0, 0).fg).toEqual([255, 0, 0]);
  });

  it('computes minimal incremental diffs and animates multi-frame timelines', () => {
    const a = canvasFromText('AAAA\nBBBB');
    const b = canvasFromText('AAXA\nBBBB');
    const diff = diffAsciiGrids(a.toGrid(), b.toGrid());
    expect(diff.count).toBe(1);
    expect(diff.patches[0]).toMatchObject({ x: 2, y: 0, ch: 'X' });

    const tl = createAsciiTimeline(8, 3, { fps: 10 });
    tl.current.canvas.drawText(0, 1, 'FRAME 1');
    tl.addFrame();
    tl.current.canvas.drawText(0, 1, 'FRAME 2');
    expect(tl.length).toBe(2);
    expect(tl.onionSkin(1)).toHaveLength(1);
    const svg = tl.toAnimatedSvg();
    expect(svg).toContain('@keyframes');
    expect(svg).toContain('<svg');
  });

  it('aligns double-width CJK characters and multi-codepoint emoji via Intl.Segmenter + wcwidth', () => {
    const c = createAsciiCanvas(12, 3);
    c.drawText(0, 0, '日本A', { fg: '#ffffff' });
    // '日' occupies cols 0-1, '本' occupies cols 2-3, 'A' occupies col 4
    expect(c.getCell(0, 0).ch).toBe('日');
    expect(c.getCell(2, 0).ch).toBe('本');
    expect(c.getCell(4, 0).ch).toBe('A');
    expect(c.toText().split('\n')[0].startsWith('日本A')).toBe(true);

    // Multi-codepoint ZWJ emoji occupies 2 columns as a single grapheme cluster
    c.drawText(0, 1, '👩‍💻OK', { fg: '#80e0ff' });
    expect(c.getCell(0, 1).ch).toBe('👩‍💻');
    expect(c.getCell(2, 1).ch).toBe('O');
    expect(c.getCell(3, 1).ch).toBe('K');
    expect(c.toAnsi()).toContain('日本');
    expect(c.toSvg()).toContain('日本');
  });

  it('preserves grid.alpha on blit/toGrid, avoids opaque backgrounds on transparent cells, and diffs wide chars + alpha', () => {
    // Transparent half-block grid: left half opaque red, right half transparent.
    const data = new Uint8Array(20 * 10 * 4);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) data.set([255, 0, 0, 255], (y * 20 + x) * 4);
    const blockGrid = toBlockGrid({ data, width: 20, height: 10 }, { columns: 4, rows: 2, mode: 'half', color: true });

    const canvas = canvasFromGrid(blockGrid);
    const out = canvas.toGrid();
    expect(out.alpha).toBeTruthy();
    expect(Array.from(out.alpha!)).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);
    // Transparent cells stay transparent in SVG (no default ground rect painted over them).
    const svg = canvas.toSvg();
    expect(svg).toContain('#ff0000');
    expect(svg).not.toContain('#0c0c0c');

    // Sparse background cell on a fresh canvas emits alpha so untouched cells keep transparent bg.
    const sparse = createAsciiCanvas(4, 1);
    sparse.setCell(0, 0, 'X', { fg: '#ffffff', bg: '#2244ff' });
    const sparseGrid = sparse.toGrid();
    expect(sparseGrid.backgrounds).toBeTruthy();
    expect(Array.from(sparseGrid.alpha!)).toEqual([255, 0, 0, 0]);

    // diffAsciiGrids aligns double-width CJK columns accurately.
    const w1 = createAsciiCanvas(6, 1);
    w1.drawText(0, 0, '日本AB');
    const w2 = createAsciiCanvas(6, 1);
    w2.drawText(0, 0, '日本XB');
    const wideDiff = diffAsciiGrids(w1.toGrid(), w2.toGrid());
    expect(wideDiff.count).toBe(1);
    expect(wideDiff.patches[0]).toMatchObject({ x: 4, y: 0, ch: 'X' });

    // diffAsciiGrids detects alpha-only changes.
    const a1 = createAsciiCanvas(2, 1);
    a1.setCell(0, 0, 'A', { fg: '#ffffff', alpha: 1 });
    const a2 = createAsciiCanvas(2, 1);
    a2.setCell(0, 0, 'A', { fg: '#ffffff', alpha: 0.5 });
    const alphaDiff = diffAsciiGrids(a1.toGrid(), a2.toGrid());
    expect(alphaDiff.patches.some(p => p.x === 0 && p.y === 0 && p.alpha === 128)).toBe(true);
  });
});
