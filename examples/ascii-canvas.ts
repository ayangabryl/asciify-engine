/**
 * Multi-layer ASCII diagram & flipbook editor built on `asciify-engine/canvas` (v5.4.0).
 * Zero DOM and zero external dependencies — runs identically in browsers, Node, and Workers.
 */
import {
  createAsciiCanvas,
  createAsciiTimeline,
  diffAsciiGrids,
  type AsciiGridDiff,
} from 'asciify-engine/canvas';

export interface CanvasDemoOutput {
  text: string;
  ansi: string;
  svg: string;
  animatedSvg: string;
  diff: AsciiGridDiff;
}

export function buildArchitectureFlipbook(): CanvasDemoOutput {
  const canvas = createAsciiCanvas(64, 16, { background: 'dark', cellAspect: 2 });

  // Base layer: smart auto-joining box-drawing boxes and connectors
  canvas.drawRect(2, 2, 22, 7, { border: 'rounded', fg: '#38bdf8' });
  canvas.drawText(5, 5, 'asciify-engine', { fg: '#f8fafc' });

  canvas.drawRect(38, 2, 22, 7, { border: 'rounded', fg: '#a78bfa' });
  canvas.drawText(42, 5, 'WebGL2 / SVG', { fg: '#f8fafc' });

  canvas.drawLine(24, 5, 38, 5, { boxStyle: 'single', fg: '#94a3b8' });
  canvas.checkpoint();

  // Overlay layer: highlighted status badge with undo/redo safety
  const badgeLayer = canvas.addLayer({ name: 'Status Badge', opacity: 1 });
  canvas.setActiveLayer(badgeLayer.id);
  canvas.drawRect(18, 11, 28, 3, { border: 'single', fg: '#34d399' });
  canvas.drawText(21, 12, 'v5.4.0 · 19 entry points', { fg: '#d1fae5' });
  canvas.checkpoint();

  const frameA = canvas.toGrid();

  // Build a 3-frame flipbook animation and compute minimal incremental cell diffs
  const timeline = createAsciiTimeline(64, 16, { fps: 6, background: 'dark' });
  timeline.current.canvas.blit(canvas, 0, 0);

  for (let step = 1; step <= 2; step++) {
    const next = timeline.addFrame(canvas.clone(), 180);
    next.canvas.drawText(27 + step * 3, 5, '▸', { fg: '#facc15' });
  }

  const frameB = timeline.frames[1].canvas.toGrid();
  const diff = diffAsciiGrids(frameA, frameB);

  return {
    text: canvas.toText(),
    ansi: canvas.toAnsi(),
    svg: canvas.toSvg({ background: '#0b0c10', title: 'Asciify pipeline' }),
    animatedSvg: timeline.toAnimatedSvg({ background: '#0b0c10', title: 'Asciify animated pipeline' }),
    diff,
  };
}
