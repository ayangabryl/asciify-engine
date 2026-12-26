# Multi-layer ASCII canvas editor & timeline (`asciify-engine/canvas`)

Use `asciify-engine/canvas` (`createAsciiCanvas`, `canvasFromGrid`, `canvasFromText`, `deserializeAsciiCanvas`, `diffAsciiGrids`, `createAsciiTimeline`) whenever you need a **mutable, zero-dependency, DOM-free multi-layer ASCII art editor, sprite tool, box-drawing composer, roguelike map buffer, or frame-by-frame animation timeline** — running identically in browsers, Node, Deno, Bun, Workers, and edge runtimes (~0.08 ms / 12,786 FPS for a 160×60 3-layer composite).

- **Choose `asciify-engine/canvas`** for interactive ASCII editors, multi-layer compositing, smart auto-joining box lines, flood fill, undo/redo history, incremental grid diffs, JSON save/load, and flipbook animation timelines.
- **Choose `asciify-engine/live`** ([live.md](live.md)) when a per-cell math/simulation function `(x, y) → char` drives every frame (Game of Life, audio visualizers, clocks, Matrix rain).
- **Choose `asciify-engine/diagram`** ([diagram.md](diagram.md)) for one-shot auto-sized `box()`, `table()`, `tree()`, and repairing drifted LLM diagrams (`fixDiagram()`).

## Quick start

```ts
import {
  createAsciiCanvas,
  canvasFromGrid,
  canvasFromText,
  deserializeAsciiCanvas,
  diffAsciiGrids,
  createAsciiTimeline,
} from 'asciify-engine/canvas';

const canvas = createAsciiCanvas(48, 14, { background: 'dark', cellAspect: 2 });

// Base layer: rounded box + auto-joining single-line connectors (┼ ┬ ┴ ├ ┤)
canvas.drawRect(1, 1, 22, 7, { border: 'rounded', title: 'Engine', fg: '#38bdf8' });
canvas.drawLine(23, 4, 34, 4, { boxStyle: 'single', fg: '#94a3b8' });
canvas.drawLine(28, 2, 28, 9, { boxStyle: 'single', fg: '#94a3b8' }); // auto-joins into ┼ at (28, 4)
canvas.drawText(3, 4, 'Asciify 世界 🚀', { fg: '#f8fafc', maxWidth: 18 });
canvas.checkpoint();

// Overlay layer with opacity & blendMode
const glow = canvas.addLayer({ name: 'Highlights', opacity: 0.75, blendMode: 'brighten' });
canvas.drawEllipse(38, 6, 6, 3, { char: '·', filled: true, fg: '#f59e0b' });
canvas.checkpoint();

// Export anywhere (plain text, 24-bit ANSI, vector SVG with exact box-drawing paths, HTML, or JSON)
const text = canvas.toText();
const ansi = canvas.toAnsi();
const svg = canvas.toSvg({ background: '#0b0c10' });
const html = canvas.toHtml();
const saved = JSON.stringify(canvas.serialize());
const restored = deserializeAsciiCanvas(saved);

// Full undo / redo history
canvas.undo();
canvas.redo();
```

## Constructors & Factories

| Function | Signature | Purpose |
| --- | --- | --- |
| `createAsciiCanvas` | `(columns, rows, options?) => AsciiCanvas` | Create a blank multi-layer canvas (`options`: `{ background?: 'dark' \| 'light', cellAspect?: number (default 2), emptyChar?: string (default ' '), maxHistory?: number (default 100) }`). |
| `canvasFromGrid` | `(grid: AsciiGrid, options?) => AsciiCanvas` | Initialize an editable canvas from any `toAsciiGrid()`, `toBlockGrid()`, or `renderBackgroundFrame()` `AsciiGrid` (preserving `colors`, `backgrounds`, and `alpha`). |
| `canvasFromText` | `(text: string, options?) => AsciiCanvas` | Initialize an editable canvas sized automatically to the East Asian display width (`textWidth`) and line count of multiline text. |
| `deserializeAsciiCanvas` | `(input: SerializedAsciiCanvas \| string) => AsciiCanvas` | Restore a canvas (all layers, blend modes, opacities, offsets, lock flags, per-cell colours/alpha, and active layer) from `canvas.serialize()` JSON. |

> **`cellAspect` convention**: `AsciiCanvas` uses **`height / width`** (default `2`, matching `asciify-engine/headless` and CLI `--cell-aspect`), which is the inverse of GPU `GlyphField` (`width / height`).

## Multi-Layer Compositing

Every canvas starts with one default layer (`Layer 1`). All drawing methods target the currently active layer (skipped safely if `locked: true`).

### `CanvasLayerOptions` (`addLayer(options?)` / `updateLayer(id, patch)`)

| Field | Default | Meaning |
| --- | --- | --- |
| `id` | auto (`layer-N`) | Unique layer identifier. |
| `name` | `'Layer N'` | Human-readable layer name. |
| `visible` | `true` | Hide or show the layer during compositing. |
| `locked` | `false` | Prevent accidental cell writes, fills, clears, or merges onto the layer. |
| `opacity` | `1` | Layer opacity (`0..1`) blended into underlying fg/bg colours and exported `alpha`. |
| `blendMode` | `'normal'` | `'normal' \| 'replace' \| 'brighten' \| 'darken' \| 'multiply'`. `'replace'` overwrites underlying cells even with transparent/empty cells. |
| `offsetX`, `offsetY` | `0`, `0` | Integer cell translation offset applied during compositing without mutating stored cells. |

```ts
const overlay = canvas.addLayer({ name: 'Annotations', opacity: 0.85, blendMode: 'normal', offsetX: 2, offsetY: 0 });
canvas.updateLayer(overlay.id, { blendMode: 'multiply', opacity: 0.6 });
canvas.moveLayer(overlay.id, 0);          // reorder z-stack (0 = bottom)
const copy = canvas.duplicateLayer(overlay.id, 'Annotations copy');
canvas.setActiveLayer(copy!.id);
canvas.mergeDown(copy!.id);               // composite into layer below and remove top
canvas.flatten();                         // collapse all visible layers into one
canvas.removeLayer(overlay.id);           // returns false if only 1 layer remains
canvas.listLayers();                      // CanvasLayerInfo[]
canvas.getLayer(overlay.id);              // CanvasLayerInfo | null
```

## Drawing & Editing Primitives

All colour fields (`fg`, `bg`, `fillFg`, `fillBg`) accept `ColorInput`: `'#rrggbb'`, `'#rgb'`, `'rgb(r,g,b)'`, `[r, g, b]`, or `null` (default ink / transparent). Every drawing method returns `this` for fluent chaining (except `floodFill`, which returns the filled cell count).

### Cells

- `setCell(x, y, ch, style?, layerId?)` — Write a single grapheme (wide CJK/emoji cells automatically reserve and clean up their trailing continuation column) with optional `{ fg?, bg?, alpha? }` (`alpha` in `0..1`).
- `getCell(x, y, layerId?)` — Read raw `{ ch, fg, bg }` on one layer (`layerId` defaults to active layer).
- `getCompositeCell(x, y)` — Read final composited `{ ch, fg, bg }` across all visible layers.
- `eraseCell(x, y, layerId?)` — Clear a single cell back to transparent.
- `clear(rect?, layerId?)` — Clear the entire layer or a `{ x, y, width, height }` sub-rectangle.

### `drawLine(x0, y0, x1, y1, options?)`

Bresenham integer line from `(x0, y0)` to `(x1, y1)`:

| Option | Default | Meaning |
| --- | --- | --- |
| `boxStyle` | — | Smart auto-joining box-drawing style: `'single' \| 'rounded' \| 'double' \| 'heavy' \| 'ascii'`. Automatically merges intersections and corners (`┼`, `┬`, `┴`, `├`, `┤`, `╭`, `╬`, `╋`, `+`) with existing box characters on the layer. |
| `char` | auto (`│`, `─`, `/`, `\`) | Explicit character to stamp along the line (ignored when `boxStyle` is set). |
| `fg`, `bg`, `alpha` | — | Cell colour & coverage overrides. |

### `drawRect(x, y, width, height, options?)`

| Option | Default | Meaning |
| --- | --- | --- |
| `border` | `'single'` | `'single' \| 'rounded' \| 'double' \| 'heavy' \| 'ascii' \| 'none'`. |
| `fill` | — | Optional interior fill character (e.g. `' '`, `'░'`, `'·'`). Omit for outline only. |
| `fillFg`, `fillBg` | `fg`, `bg` | Separate interior fill colours. |
| `title` | — | Optional grapheme-aware label inlaid along the top border (clipped safely to `width - 4` display columns). |
| `fg`, `bg`, `alpha` | — | Border colour & coverage overrides. |

### `drawEllipse(cx, cy, rx, ry, options?)`

- `char`: outline/fill character (default `'•'`).
- `filled`: `true` fills the interior; `false` (default) draws the outline.
- Plus `fg`, `bg`, `alpha`.

### `drawText(x, y, text, options?)`

Full Unicode 17 grapheme & East Asian Width (`graphemeWidth` / `textWidth`) text stamper — CJK characters and emoji occupy 2 display columns cleanly without corrupting borders or neighbours:

| Option | Default | Meaning |
| --- | --- | --- |
| `maxWidth` | — | Word-wraps lines to at most `maxWidth` display columns. |
| `align` | `'left'` | `'left' \| 'center' \| 'right'` inside `maxWidth` (or longest line width). |
| `transparentSpaces` | `false` | When `true`, space characters leave underlying cells untouched. |
| `fg`, `bg`, `alpha` | — | Text colour & coverage overrides. |

### `floodFill(x, y, ch, style?)`

Iterative 4-connected flood fill matching the starting cell's character and foreground colour; returns the number of cells filled (`0` if out of bounds, locked, or already identical).

### `blit(source, dx?, dy?, options?)`

Stamp an `AsciiGrid`, another `AsciiCanvas`, or a multiline `string` onto the active layer at `(dx, dy)` (default `0, 0`), preserving `colors`, `backgrounds`, and per-cell `alpha`:

- `transparentSpaces`: skip stamping `' '` cells so lower layers show through (default `true`).
- `fg`, `bg`: optional colour overrides for every stamped cell.

## Regions, Transforms & History

```ts
// Region copy & paste (composite = true samples all visible layers; false copies active layer)
const sprite = canvas.copyRegion(1, 1, 22, 7, true);
canvas.pasteRegion(sprite, 24, 5, { transparentSpaces: true });

// Transforms (flipHorizontal/flipVertical accept optional CanvasRect)
canvas.flipHorizontal();
canvas.flipVertical({ x: 0, y: 0, width: 20, height: 10 });
canvas.rotate90();            // swaps columns & rows across all layers
canvas.shift(2, -1, true);    // pan active layer (wrap = true for seamless tile wrapping)
canvas.resize(80, 24);        // non-destructive resize across all layers
canvas.crop(4, 2, 40, 12);    // crop all layers to sub-rectangle
const duplicate = canvas.clone();

// Undo / Redo snapshots (up to maxHistory, default 100)
canvas.checkpoint();          // push current state to undo stack and clear redo stack
if (canvas.canUndo) canvas.undo();
if (canvas.canRedo) canvas.redo();
canvas.clearHistory();
```

## Export, Incremental Diffing & Animation Timelines

### Exports on `AsciiCanvas`

- `toGrid(): AsciiGrid` — Composite all visible layers into a standard `AsciiGrid` (`columns`, `rows`, `lines`, `colors`, `backgrounds`, `alpha`, `background`, `cellAspect`).
- `toText(): string` — Plain multiline text.
- `toAnsi(options?: AnsiOptions): string` — 24-bit truecolor or OKLab xterm-256 ANSI string.
- `toSvg(options?: MarkupOptions): string` — Standalone vector SVG (exact vector `<path>` geometry for box drawing, blocks, octants, and Braille).
- `toHtml(options?: MarkupOptions): string` — Styled `<pre>` HTML markup.
- `serialize(): SerializedAsciiCanvas` — Sparse JSON-safe snapshot (`version: 1`).

### Incremental Grid Diffing (`diffAsciiGrids`)

Compute the minimal list of changed cells between two `AsciiGrid` frames (properly handles double-width CJK/emoji graphemes and `alpha` changes) for low-bandwidth terminal streaming or React/Canvas dirty-rect rendering:

```ts
import { diffAsciiGrids } from 'asciify-engine/canvas';

const diff = diffAsciiGrids(prevGrid, canvas.toGrid());
// diff = { columns, rows, count, patches: [{ x, y, ch, fg, bg, alpha? }, ...] }
for (const p of diff.patches) {
  renderCell(p.x, p.y, p.ch, p.fg, p.bg);
}
```

### Multi-Frame Animation Timelines (`createAsciiTimeline`)

Build flipbook sprites, loading animations, or animated README SVGs with onion-skinning support:

```ts
import { createAsciiTimeline } from 'asciify-engine/canvas';

const timeline = createAsciiTimeline(40, 12, { fps: 12, background: 'dark' });
timeline.current.canvas.drawRect(2, 2, 12, 5, { border: 'rounded', fg: '#38bdf8' });

timeline.duplicateFrame();                      // clones current frame & advances cursor
timeline.current.canvas.shift(2, 0, true);
timeline.setDuration(1, 120);                   // per-frame duration in ms (min 16)

const ghostFrames = timeline.onionSkin(2);      // previous 2 AsciiGrids for editor overlays
const grids = timeline.toGrids();               // AsciiGrid[] for encodePng / encodeGif / terminal
const animSvg = timeline.toAnimatedSvg({ background: '#0b0c10' }); // CSS-only animated SVG
const json = timeline.serialize();
```

Timeline methods & properties: `columns`, `rows`, `fps`, `length`, `index`, `current`, `frames`, `seek(index)`, `addFrame(canvas?, durationMs?)`, `duplicateFrame(index?)`, `removeFrame(index)`, `moveFrame(from, to)`, `setDuration(index, durationMs)`, `onionSkin(steps?)`, `toGrids()`, `toAnimatedSvg(options?)`, `serialize()`, and `deserializeAsciiTimeline(json)` to restore a serialized timeline.

## Pure-Python Parity (`engine/python/`, v5.7.0)

The zero-dependency Python package `asciify-engine` ports the entire `AsciiCanvas` and `AsciiTimeline` API with snake_case method names and bit-identical compositing & serialization (`version: 1` JSON is interchangeable between JS/TS and Python):

```python
from asciify_engine import (
    create_ascii_canvas,
    canvas_from_grid,
    canvas_from_text,
    deserialize_ascii_canvas,
    diff_ascii_grids,
    create_ascii_timeline,
)

canvas = create_ascii_canvas(36, 10)
canvas.draw_rect(0, 0, 36, 10, border='rounded', title='ASCIIFY', fg='#38bdf8')
canvas.draw_line(2, 5, 33, 5, box_style='single', fg='#94a3b8')
canvas.draw_line(18, 2, 18, 8, box_style='single', fg='#94a3b8')  # auto-joins to ┼
canvas.checkpoint()

overlay = canvas.add_layer(name='Overlay', opacity=0.8, blend_mode='brighten')
canvas.draw_text(4, 2, 'Hello 世界 🚀', fg='#f8fafc')

print(canvas.to_ansi())
svg = canvas.to_svg(background='#0b0c10')
restored = deserialize_ascii_canvas(canvas.serialize())
```
