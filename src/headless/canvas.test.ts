import { describe, expect, it } from 'vitest';
import {
  canvasFromGrid,
  canvasFromText,
  createAsciiCanvas,
  createAsciiTimeline,
  deserializeAsciiCanvas,
  deserializeAsciiTimeline,
  diffAsciiGrids,
} from './canvas';
import { toAsciiGrid } from './grid';
import { toBlockGrid } from './blocks';
import { toUnicodeShapeGrid } from './unicode-shapes';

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

  it('preserves wide chars across serialize/clone, packed Kanji grids, erase/clear, flips, copy/paste, transforms, blit bg clear, and transparent diff', () => {
    // 1. serialize() / clone() must never erase wide chars via continuation cells.
    const wide = createAsciiCanvas(6, 1);
    wide.drawText(0, 0, '世界AB', { fg: '#ff8800' });
    expect(wide.toText()).toBe('世界AB');
    const cloned = wide.clone();
    expect(cloned.toText()).toBe('世界AB');
    expect(cloned.getCell(0, 0).ch).toBe('世');
    expect(cloned.getCell(2, 0).ch).toBe('界');
    expect(cloned.getCell(4, 0).ch).toBe('A');
    expect(cloned.getCell(5, 0).ch).toBe('B');

    // 2. canvasFromGrid() / blit() on wide-packed Kanji grids preserves EVERY Kanji column.
    const px = new Uint8Array(32 * 16 * 4);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
      const v = Math.round(((x + y) / 48) * 220 + 35), i = (y * 32 + x) * 4;
      px[i] = v; px[i + 1] = v; px[i + 2] = v; px[i + 3] = 255;
    }
    const kanjiShape = toUnicodeShapeGrid({ data: px, width: 32, height: 16, channels: 4 }, { cols: 4, rows: 2, preset: 'kanji', color: true });
    const kanjiCanvas = canvasFromGrid(kanjiShape);
    expect(kanjiCanvas.toText()).toBe(kanjiShape.lines.join('\n'));
    expect(kanjiCanvas.clone().toText()).toBe(kanjiShape.lines.join('\n'));

    const kanjiAscii = toAsciiGrid({ data: px, width: 32, height: 16, channels: 4 }, { columns: 4, rows: 2, charset: 'kanji', color: true });
    const kanjiAsciiCanvas = canvasFromGrid(kanjiAscii);
    expect(kanjiAsciiCanvas.toText()).toBe(kanjiAscii.lines.join('\n'));

    // 3. eraseCell() & clear(rect) clean up wide-char partners (both leader and continuation) so row width never shrinks.
    const e1 = createAsciiCanvas(6, 1);
    e1.drawText(0, 0, '世界AB');
    e1.eraseCell(0, 0); // erase leading cell of '世'
    expect(e1.toText()).toBe('  界AB');
    e1.eraseCell(3, 0); // erase continuation cell of '界'
    expect(e1.toText()).toBe('    AB');

    const e2 = createAsciiCanvas(6, 1);
    e2.drawText(0, 0, '世界AB');
    e2.clear({ x: 1, y: 0, width: 2, height: 1 }); // slices continuation of '世' and leader of '界'
    expect(e2.toText()).toBe('    AB');

    // 4. flipHorizontal() preserves wide-char pairs intact AND preserves per-cell alpha.
    const fh = createAsciiCanvas(6, 1);
    fh.drawText(0, 0, '世界AB', { fg: '#ffffff' });
    fh.setCell(4, 0, 'A', { fg: '#ff0000', alpha: 0.5 });
    fh.flipHorizontal();
    expect(fh.toText()).toBe('BA界世');
    expect(fh.getCell(1, 0).ch).toBe('A');
    expect(fh.getCell(1, 0).alpha).toBeCloseTo(128 / 255, 2);

    // 5. flipVertical(), copyRegion(), pasteRegion() preserve per-cell alpha.
    const fv = createAsciiCanvas(4, 2);
    fv.setCell(0, 0, 'X', { fg: '#00ff00', alpha: 0.5 });
    fv.setCell(0, 1, 'Y', { fg: '#0000ff', alpha: 1 });
    fv.flipVertical();
    expect(fv.getCell(0, 1).ch).toBe('X');
    expect(fv.getCell(0, 1).alpha).toBeCloseTo(128 / 255, 2);

    const reg = fv.copyRegion(0, 0, 2, 2);
    const dst = createAsciiCanvas(4, 2);
    dst.pasteRegion(reg, 1, 0);
    expect(dst.getCell(1, 1).ch).toBe('X');
    expect(dst.getCell(1, 1).alpha).toBeCloseTo(128 / 255, 2);

    // 6. rotate90(), shift(), resize(), crop() sanitize wideCont flags without orphaned continuation cells.
    const rot = createAsciiCanvas(4, 2);
    rot.drawText(0, 0, '日本');
    rot.rotate90();
    expect(rot.columns).toBe(2);
    expect(rot.rows).toBe(4);
    expect(rot.toGrid().lines).toHaveLength(4);

    const sh = createAsciiCanvas(4, 1);
    sh.drawText(0, 0, '日本');
    sh.shift(1, 0, false); // '本' pushed half off right edge -> sanitized cleanly
    expect(sh.toText()).toBe(' 日 ');

    const rs = createAsciiCanvas(4, 1);
    rs.drawText(0, 0, '日本');
    rs.resize(3, 1); // cuts '本' continuation off -> sanitized cleanly
    expect(rs.toText()).toBe('日 ');

    const cr = createAsciiCanvas(4, 1);
    cr.drawText(0, 0, '日本');
    cr.crop(1, 0, 3, 1); // cuts '日' leader off -> orphaned continuation cleared
    expect(cr.toText()).toBe(' 本');

    // 7. blit() with transparentSpaces: false clears pre-existing destination bg when cellAlpha < 255.
    const destBg = createAsciiCanvas(2, 1);
    destBg.setCell(0, 0, 'A', { fg: '#ffffff', bg: '#ff0000' });
    destBg.setCell(1, 0, 'B', { fg: '#ffffff', bg: '#ff0000' });
    destBg.blit({
      columns: 2,
      rows: 1,
      lines: ['X '],
      colors: new Uint8Array([0, 255, 0, 0, 0, 0]),
      backgrounds: new Uint8Array([0, 0, 255, 0, 0, 0]),
      alpha: new Uint8Array([128, 0]),
      background: 'dark',
    }, 0, 0, { transparentSpaces: false });
    expect(destBg.getCell(0, 0).bg).toBeNull();
    expect(destBg.getCell(1, 0).bg).toBeNull();

    // 8. diffAsciiGrids() does not emit bogus fg diffs when both prev and next have alpha === 0.
    const gPrev = {
      columns: 2,
      rows: 1,
      lines: ['A '],
      colors: new Uint8Array([255, 0, 0, 10, 20, 30]),
      alpha: new Uint8Array([255, 0]),
      background: 'dark' as const,
    };
    const gNext = {
      columns: 2,
      rows: 1,
      lines: ['A '],
      colors: new Uint8Array([255, 0, 0, 99, 88, 77]),
      alpha: new Uint8Array([255, 0]),
      background: 'dark' as const,
    };
    const diffZeroAlpha = diffAsciiGrids(gPrev, gNext);
    expect(diffZeroAlpha.count).toBe(0);
  });

  it('round-trips AsciiTimeline losslessly through serialize() and deserializeAsciiTimeline()', () => {
    const tl = createAsciiTimeline(10, 4, { fps: 15, background: 'light', cellAspect: 1.5 });
    tl.current.canvas.drawText(0, 0, '日本1', { fg: '#ff3366', bg: '#112233' });
    tl.setDuration(0, 120);
    tl.addFrame(undefined, 250);
    tl.current.canvas.addLayer({ name: 'Overlay', offsetX: 1, offsetY: 1, opacity: 0.5 });
    tl.current.canvas.drawText(0, 0, 'F2', { fg: '#00ffaa' });
    tl.addFrame(undefined, 90);
    tl.current.canvas.setCell(4, 2, '@', { fg: '#ffffff', alpha: 0.5 });
    // Remove frame 1 to create a non-contiguous frame ID sequence (frame-1, frame-3)
    tl.removeFrame(1);

    const serialized = tl.serialize();
    const fromJson = deserializeAsciiTimeline(JSON.stringify(serialized));
    const fromObj = deserializeAsciiTimeline(serialized);

    expect(fromJson.serialize()).toEqual(serialized);
    expect(fromObj.serialize()).toEqual(serialized);
    expect(fromJson.fps).toBe(15);
    expect(fromJson.length).toBe(2);
    expect(fromJson.frames[0].durationMs).toBe(120);
    expect(fromJson.frames[1].durationMs).toBe(90);
    expect(fromJson.frames[0].canvas.toText()).toBe(tl.frames[0].canvas.toText());
    expect(fromJson.frames[1].canvas.getCell(4, 2).alpha).toBeCloseTo(128 / 255, 2);

    // Adding a new frame after deserialization never collides with existing IDs.
    const added = fromJson.addFrame();
    expect(new Set(fromJson.frames.map(f => f.id)).size).toBe(3);
    expect(added.id).not.toBe(fromJson.frames[0].id);
  });
});
