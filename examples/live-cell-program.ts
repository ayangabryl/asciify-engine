/**
 * Per-cell live-coding engine (`asciify-engine/live`, v5.4.0):
 * interactive Conway's Game of Life on Canvas2D (zero WebGL contexts)
 * plus pure headless deterministic frame evaluation for Node / terminal / SVG export.
 */
import {
  evaluateCellFrame,
  liveFrameToAnsi,
  liveFrameToAsciiGrid,
  liveFrameToText,
  LIVE_PRESETS,
  mountCellProgram,
  type CellMain,
  type LiveProgramHandle,
} from 'asciify-engine/live';
import { gridToSvg } from 'asciify-engine/headless';

/** Interactive Conway's Game of Life — drag pointer to paint live cells. */
export function createGameOfLifeProgram(): CellMain {
  let cols = 0;
  let rows = 0;
  let lastFrame = -1;
  let cur = new Uint8Array(0);
  let next = new Uint8Array(0);

  return ({ x, y, index }, { cols: c, rows: r, frame, pointer }) => {
    if (c !== cols || r !== rows) {
      cols = c;
      rows = r;
      cur = new Uint8Array(c * r);
      next = new Uint8Array(c * r);
      for (let i = 0; i < cur.length; i++) {
        cur[i] = ((i * 2654435761) >>> 29) === 0 ? 1 : 0;
      }
      lastFrame = frame;
    } else if (frame !== lastFrame) {
      lastFrame = frame;
      for (let ry = 0; ry < r; ry++) {
        for (let rx = 0; rx < c; rx++) {
          let neighbors = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx || dy) {
                neighbors += cur[((ry + dy + r) % r) * c + ((rx + dx + c) % c)];
              }
            }
          }
          const alive = cur[ry * c + rx];
          next[ry * c + rx] = alive ? (neighbors === 2 || neighbors === 3 ? 1 : 0) : (neighbors === 3 ? 1 : 0);
        }
      }
      [cur, next] = [next, cur];
    }

    if (pointer.pressed && Math.hypot(x - pointer.x, y - pointer.y) < 2.2) {
      cur[index] = 1;
    }

    return cur[index]
      ? { char: '█', color: '#38bdf8' }
      : { char: '·', color: '#1e293b' };
  };
}

/** Mount interactive Game of Life on a `<canvas>` element. */
export function mountGameOfLife(canvas: HTMLCanvasElement): LiveProgramHandle {
  return mountCellProgram(canvas, createGameOfLifeProgram(), {
    cellSize: 14,
    fps: 20,
    background: '#0b0c10',
  });
}

/** Pure headless deterministic frame export (works in Node, Workers, and Remotion). */
export function renderHeadlessLiveSnapshot(frameIndex = 30, fps = 30) {
  const waves = LIVE_PRESETS[0].main;
  const frame = evaluateCellFrame(waves, 80, 24, {
    frame: frameIndex,
    time: frameIndex / fps,
    fps,
  });
  const grid = liveFrameToAsciiGrid(frame, '#e8e6df', '#0b0c10');
  return {
    text: liveFrameToText(frame),
    ansi: liveFrameToAnsi(frame),
    svg: gridToSvg(grid, { background: '#0b0c10', title: 'Live cell wave' }),
  };
}
