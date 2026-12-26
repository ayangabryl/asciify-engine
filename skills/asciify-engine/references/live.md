# Live-coding per-cell ASCII art (`asciify-engine/live`)

Use `asciify-engine/live` whenever you want to **invent per-cell generative art, cellular automata (Conway's Game of Life), live audio spectrum bars, ASCII clocks, Matrix rain, or interactive canvas/terminal games** — with zero hand-rolled `<canvas>` setup, DPR scaling, pointer grid math, or frame throttling.

- **Choose `asciify-engine/live`** when your logic directly computes each character cell `(x, y) → char` (or `{ char, color, background }`), runs on pure Canvas2D with zero WebGL contexts, or needs deterministic headless evaluation in Node / Workers / terminals.
- **Choose `defineBackground({ paint })` or `defineBackground({ shader })`** ([make-your-own.md](make-your-own.md)) when you want your custom 2D drawing or GLSL shader rendered through Asciify's **11 GPU finishes** (`hybrid`, `mercury`, `grain`, `bayer`, `silk`, …) and **23 GPU marks** (including true 2×4 Retina GPU `braille` & `octant`).
- **Choose `asciify-engine/canvas`** ([canvas.md](canvas.md), `createAsciiCanvas`) when you need a multi-layer drawing editor with auto-joining box lines, flood fill, undo/redo, and onion-skin frame timelines.

## Quick start (`mountCellProgram`)

Write one `main(coord, ctx)` function returning a character string or `{ char, color?, background? }`:

```ts
import { mountCellProgram } from 'asciify-engine/live';

const ramp = ' .:-=+*#%@';

const handle = mountCellProgram(
  canvasEl,
  ({ x, y, u, v }, { time, pointer }) => {
    const px = pointer.x >= 0 ? pointer.x : x;
    const py = pointer.y >= 0 ? pointer.y : y;
    const dist = Math.hypot((x - px) * 0.6, y - py);
    const wave = (Math.sin(u * 12 + time * 2.4) + Math.cos(v * 9 - time * 1.9)) * 0.25 + 0.5;
    const ripple = pointer.x >= 0 ? Math.sin(dist * 0.7 - time * 5) * Math.exp(-dist * 0.08) * 0.35 : 0;
    const n = Math.max(0, Math.min(0.999, wave + ripple));
    return {
      char: ramp[Math.floor(n * ramp.length)],
      color: `hsl(${195 + n * 45}, 78%, ${42 + n * 34}%)`,
    };
  },
  { cellSize: 14, fps: 30, background: '#0c0d10' },
);

// Cleanup on unmount:
// handle.destroy();
```

## API reference

### `CellMain = (coord: CellCoord, ctx: CellContext) => CellOutput`

- `coord`:
  - `x` — column index (`0 .. cols - 1`)
  - `y` — row index (`0 .. rows - 1`)
  - `index` — flat index (`y * cols + x`)
  - `u`, `v` — normalized coordinates (`0 .. 1`)
- `ctx`:
  - `cols`, `rows` — active grid dimensions
  - `time` — elapsed simulation time in seconds
  - `frame` — integer frame index
  - `fps` — target frames per second
  - `pointer` — `{ x, y, pressed }` in grid cell coordinates (`x: -1, y: -1` when outside the canvas)
- Return value (`CellOutput`): `string` (first grapheme used), `{ char: string; color?: string; background?: string }`, or `null` / `undefined` (blank space).

### `MountCellProgramOptions`

| Option | Default | Notes |
| --- | --- | --- |
| `cellSize` | `14` | Cell height in CSS px (width auto-computed as `cellSize * 0.62`). |
| `cols`, `rows` | auto-fit | Explicit column/row counts; omit to auto-fit the canvas CSS size. |
| `fps` | `30` | Target frame rate for the `requestAnimationFrame` loop. |
| `color` | `'#e8e6df'` | Default glyph color when a cell omits `color`. |
| `background` | `'#0c0d10'` | Default canvas background color. |
| `fontFamily` | system mono | Monospace CSS font stack. |
| `respectReducedMotion` | `true` | Starts paused on frame 0 when `prefers-reduced-motion: reduce` is set. |
| `onError` | `undefined` | Called if `main()` throws; the last valid frame stays rendered instead of crashing. |

### `LiveProgramHandle`

| Method / Property | Description |
| --- | --- |
| `play()` / `pause()` | Resume or pause the live animation loop (`handle.paused` reports state). |
| `step(dtSeconds?)` | Deterministically advance `time += dtSeconds` (defaults to `1 / fps`), increment `frame`, paint, and return the `LiveFrame`. |
| `setProgram(main)` | Hot-swap the per-cell function live without resetting `time`, `frame`, or canvas mount. |
| `update(options)` | Update any `MountCellProgramOptions` live and repaint immediately. |
| `snapshot()` | Evaluate and return the current `LiveFrame` (`{ cols, rows, lines, chars, colors, backgrounds }`). |
| `destroy()` | Cancel `requestAnimationFrame` and remove all pointer listeners. |

### Built-in starter `LIVE_PRESETS`

Five starter programs ship ready to mount or inspect (`id`, `title`, `description`, `code`, `main`): `waves`, `plasma`, `spiral`, `rain`, and `orbit`.

```ts
import { LIVE_PRESETS, mountCellProgram } from 'asciify-engine/live';

const rain = LIVE_PRESETS.find(p => p.id === 'rain')!;
const live = mountCellProgram(canvasEl, rain.main, { fps: 30 });
```

## Recipes

### 1. Stateful cellular automaton (interactive Conway's Game of Life)

Advance simulation state once whenever `ctx.frame` increments, and let pointer drags paint new live cells directly in cell coordinates:

```ts
import { mountCellProgram, type CellMain } from 'asciify-engine/live';

function gameOfLife(): CellMain {
  let cols = 0, rows = 0, lastFrame = -1;
  let cur = new Uint8Array(0), next = new Uint8Array(0);

  return ({ x, y, index }, { cols: c, rows: r, frame, pointer }) => {
    if (c !== cols || r !== rows) {
      cols = c; rows = r;
      cur = new Uint8Array(c * r); next = new Uint8Array(c * r);
      for (let i = 0; i < cur.length; i++) cur[i] = ((i * 2654435761) >>> 29) === 0 ? 1 : 0;
      lastFrame = frame;
    } else if (frame !== lastFrame) {
      lastFrame = frame;
      for (let ry = 0; ry < r; ry++) {
        for (let rx = 0; rx < c; rx++) {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (dx || dy) n += cur[((ry + dy + r) % r) * c + ((rx + dx + c) % c)];
          }
          const alive = cur[ry * c + rx];
          next[ry * c + rx] = alive ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0);
        }
      }
      [cur, next] = [next, cur];
    }
    if (pointer.pressed && Math.hypot(x - pointer.x, y - pointer.y) < 2.2) cur[index] = 1;
    return cur[index] ? { char: '█', color: '#38bdf8' } : { char: '·', color: '#1e293b' };
  };
}

const live = mountCellProgram(canvasEl, gameOfLife(), { cellSize: 14, fps: 20 });
```

### 2. Live audio spectrum visualizer

Read an `AnalyserNode` once per frame and map each column to sub-block vertical meters:

```ts
import { mountCellProgram } from 'asciify-engine/live';

const bins = new Uint8Array(analyser.frequencyBinCount);
const bars = ' ▁▂▃▄▅▆▇█';
let lastFrame = -1;

const viz = mountCellProgram(canvasEl, ({ x, y }, { cols, rows, frame }) => {
  if (frame !== lastFrame) { analyser.getByteFrequencyData(bins); lastFrame = frame; }
  const level = (bins[Math.floor((x / cols) * bins.length * 0.6)] / 255) * rows;
  const rowFromBottom = rows - 1 - y;
  const fill = Math.max(0, Math.min(1, level - rowFromBottom));
  if (fill <= 0) return ' ';
  return {
    char: bars[Math.min(bars.length - 1, Math.ceil(fill * (bars.length - 1)))],
    color: `hsl(${190 + (rowFromBottom / rows) * 140}, 88%, 62%)`,
  };
}, { cellSize: 14, fps: 60 });
```

### 3. Deterministic video frames & headless Node / terminal export

`evaluateCellFrame()` is 100% pure and deterministic (no DOM required). Combine it with `liveFrameToText()`, `liveFrameToAnsi()`, or `liveFrameToAsciiGrid()` to drive terminals, Remotion/Hyperframes video sequences ([video-frameworks.md](video-frameworks.md)), or SVG/PNG export ([headless.md](headless.md)):

```ts
import {
  evaluateCellFrame,
  liveFrameToAnsi,
  liveFrameToAsciiGrid,
  liveFrameToText,
  LIVE_PRESETS,
} from 'asciify-engine/live';
import { encodePng, gridToSvg, rasterizeGrid } from 'asciify-engine/headless';

const waves = LIVE_PRESETS[0].main;
const fps = 30;

// Pure deterministic frame N (identical in browser, Node, Workers, and Remotion):
const frame = evaluateCellFrame(waves, 80, 28, { frame: 45, time: 45 / fps, fps });

const plainText = liveFrameToText(frame);
const ansi24Bit = liveFrameToAnsi(frame);
const asciiGrid = liveFrameToAsciiGrid(frame, '#e8e6df', '#0c0d10');
const svg = gridToSvg(asciiGrid, { background: '#0c0d10' });
const raster = rasterizeGrid(asciiGrid, { size: 14, ink: [232, 230, 224], background: [12, 13, 16], color: true });
const png = encodePng([raster], [0], false);
```

In a browser canvas driven by a video timeline (Remotion, Puppeteer, Playwright), mount with `respectReducedMotion: false`, call `handle.pause()`, and step exact frames with `handle.step(1 / fps)`.
