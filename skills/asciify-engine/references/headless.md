# Headless: pixels to text anywhere (4.33, experimental)

`asciify-engine/headless` turns raw pixels into characters with no DOM, no canvas and no dependencies. It runs in Node, Deno,
Bun, Web Workers and edge runtimes (Cloudflare Workers, Vercel Edge) as well as the browser, and importing it touches nothing.
Use it for ASCII in places a canvas cannot go: OG images and emails rendered on a server, CLI banners and terminal output,
READMEs, static site builds, chat bots, and server-rendered pages. For art on a live page, use `/field` or the kit instead.
From a shell, the `asciify-engine` command does the same for files, URLs and 3D models ([cli.md](cli.md)).

```ts
import {
  toAsciiGrid, toBlockGrid, toUnicodeShapeGrid,
  gridToText, gridToAnsi, gridToSvg, gridToHtml, gridsToAnimatedSvg,
  renderBackgroundFrame, ditherPixels, rasterizeGrid, encodePng, encodeGif, textBanner,
} from 'asciify-engine/headless';

const grid = toAsciiGrid({ data, width, height }, { columns: 100 }); // RGBA by default; channels: 3 or 1 for RGB or grey
gridToText(grid);                 // plain text, rows joined by \n
gridToAnsi(grid);                 // terminal colour (with color: true), 24-bit or { color: '256' }
gridToSvg(grid, { fontSize: 12 }); // standalone SVG: text rows; blocks, octants, braille & box-drawing as exact vectors
gridToHtml(grid);                 // a <pre>; add aria-hidden or a label where you place it
gridsToAnimatedSvg(grids, { fps: 12 }); // frames as one animated SVG, CSS only (plays in a README)
toBlockGrid({ data, width, height }, { mode: 'octant', color: true }); // Unicode 16.0 2×4 solid blocks, OKLab 2-colour
```

## SVG for READMEs, docs and design tools

`gridToSvg` sizes each cell from the grid's `cellAspect`, so the SVG keeps the picture's proportions, and spreads characters
to it with `textLength`, so the art keeps its shape in any monospace font. With the default `blocks: 'shapes'`, **block elements (`█ ▀ ▄ ▌ ▐`, eighths, quadrants, sextants, Unicode 16.0 octants), shades (`░ ▒ ▓` at 25/50/75%), Braille dots (`U+2800..U+28FF`), and all 128 Box Drawing characters (`U+2500..U+257F`, including light/heavy/double lines, dashes, diagonals, and rounded arcs `╭╮╯╰`)** are drawn as crisp font-independent vector paths merged per colour. They tile with no seams in any font and import cleanly into Figma or Illustrator; pass `blocks: 'text'` to keep them as text characters.

```ts
// One file for either README theme, named for screen readers:
gridToSvg(grid, { title: 'Project logo', ink: '#111', dark: { ink: '#eee' } });

// Animated: each frame shown in turn by CSS, no script, so it plays as an <img> on GitHub. Under prefers-reduced-motion it
// holds the first frame. loop: false plays once and holds the last.
const frames = pictures.map(p => toAsciiGrid(p, { columns: 80, dither: 'ordered', previous })); // pass previous for calm motion
fs.writeFileSync('hero.svg', gridsToAnimatedSvg(frames, { fps: 12, dark: { ink: '#eee' } }));
```

Keep animated SVGs short: every frame is in the file (an 80-column frame is a few kB of text).

## Sub-cell art: `toBlockGrid`

More detail than one character a cell. Each character holds several pixels:

| `mode` | Pixels a cell | Characters | Shows in |
| --- | --- | --- | --- |
| `'braille'` (default) | 2 × 4 dots | U+2800–28FF | Nearly every terminal and font |
| `'half'` | 1 × 2 | ▀ ▄ █ | Everywhere |
| `'quad'` | 2 × 2 | ▘ ▝ ▖ ▗ ▚ ▞ ▙ … | Everywhere |
| `'sextant'` | 2 × 3 | 🬀 … (Symbols for Legacy Computing) | Recent terminals and fonts (Kitty, WezTerm, Windows Terminal, Cascadia, Iosevka) |
| `'octant'` (5.3) | 2 × 4 solid blocks | 𜴀 … (Unicode 16.0 U+1CD00–1CDE5 + legacy blocks) | Unicode 16.0 terminals & fonts, and everywhere via `gridToSvg` / `rasterizeGrid` |

With `color: true` each cell is partitioned via globally optimal **OKLab** 2-colour subset DP into its best foreground (`colors`) and
background (`backgrounds`) colours (`half` is 2 pixels a cell, `sextant` 6, `octant` 8 solid sub-pixels a cell). Without colour, pixels are lit by tone (light pixels on `'dark'`, dark ones on `'light'`), after `levels`, with
`dither: 'diffuse'` (default), `'ordered'` (8×8 Bayer) or `false` and a `threshold`. `cellAspect` defaults to 2, a terminal's cells; use
the grid's own writers for output (`gridToAnsi` uses OKLab nearest xterm-256 or 24-bit truecolor; `gridToSvg` draws blocks, octants and braille as exact vector paths).

```ts
process.stdout.write(gridToAnsi(toBlockGrid(frame, { columns: process.stdout.columns, mode: 'half', color: true })) + '\n');
```

## Getting pixels

- **Anywhere, no dependencies** (Node, Deno, Bun, workers, Cloudflare Workers and other edge runtimes): `decodeImage(bytes)`
  from `asciify-engine/decode` reads PNG and APNG, JPEG (baseline and progressive, EXIF orientation applied), GIF (every frame),
  BMP, PNM and QOI. `const image = decodeImage(bytes); toAsciiGrid(image.frames[0])` (from 4.37 each frame carries its `width` and `height`; before it, pass `{ data: image.frames[0].data, width: image.width, height: image.height }`).
  Animated files give every frame, composited, with its `delay` in ms and the `loop` count.
- **Node with sharp**, for WebP, AVIF, HEIC and TIFF: `const { data, info } = await sharp('photo.jpg').ensureAlpha().raw().toBuffer({ resolveWithObject: true });`
  then `toAsciiGrid({ data, width: info.width, height: info.height }, …)`.
- **Browser or worker, live video**: `createAsciiGpu()` converts a video, image, canvas (a three.js one included), `ImageBitmap`
  or `VideoFrame` on the GPU, with every option below, and never makes the main thread wait for it (see below).
- **Browser or worker, a still**: `imageToAsciiGrid(source, options)` draws the frame down on a 2D canvas and reads back only
  that small picture, synchronously. An `ImageData` also works with `toAsciiGrid`.
- **3D models**: `modelToGrid` from `asciify-engine/model` draws and converts in one call ([model.md](model.md)).

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `columns` / `cols` / `rows` | 80 / from aspect | Grid size (`cols` aliases `columns`). Rows follow the picture's aspect and `cellAspect`. |
| `cellAspect` | 1.93 (or 1 for CJK) | **Height over width** of a character where it is shown (`rows = columns * (height / width) / cellAspect`). Automatically defaults to `1` for full-width Unicode/Kanji sets (`isWideCharset`), and `1.93` for monospace ASCII (`2` for `toBlockGrid` / `createAsciiCanvas` / CLI). *Note*: GPU `GlyphField` in `asciify-engine/field` uses the inverse (`width / height`, default `1`). |
| `mode` | `'shape'` | `'shape'` matches each cell's strokes against every printable ASCII glyph: edges become `/ \ \| _ ( )`. `'tone'` picks by brightness along `charset`, the classic ramp. |
| `charset` | printable ASCII | Any of the **31 canonical `CHARACTER_SETS`** by name (`resolveCharset`: e.g. `'standard'`, `'kanji'`, `'katakana'`, `'braille'`, `'blocks'`, `'dots'`, `'box'`), or a custom literal string. Non-ASCII / Unicode / Kanji ramps work identically across `toAsciiGrid` and GPU fields (use `toUnicodeShapeGrid({ preset: 'kanji' \| 'katakana' })` for 3×5 directional stroke-matched Kanji/Katakana). |
| `background` | `'dark'` | `'light'` for dark characters on a light page. |
| `dither` | `'diffuse'` | `'diffuse'` is the most faithful for stills; `'ordered'` is calm frame to frame, for video and animation; any of the **19 OKLab `DITHER_ALGORITHMS`** (`'atkinson'`, `'floyd-steinberg'`, `'riemersma'`, `'blue-noise'`, `'bayer8'`, …) pre-dithers pixels in perceptual OKLab; `false` or `'none'` for none. |
| `palette` | `'original'` | Optional palette when using an OKLab `dither` algorithm: any of **21** unified `PALETTES`, **29** `STUDIO_PALETTES`, **21** `SHADER_PALETTES`, `'original'`, or a custom `#hex[]` colour array (e.g. `toAsciiGrid(pixels, { cols: 80, dither: 'atkinson', palette: 'dracula', color: true })`). |
| `previous` | none | The last frame's grid: cells keep their character while it is nearly as good, so still parts stay still. |
| `levels`, `contrast`, `brightness`, `gamma` | `'auto'`, 1, 0, 1 | Tone shaping before matching. |
| `sharpness` | 1.6 | How boldly edges are read in shape mode. |
| `color` | false | Keep each cell's average colour for ANSI, SVG and HTML output. |
| `glyphs` | built-in | The font the text is shown in, from `measureGlyphs()` (4.38). Default: DejaVu Sans Mono measured at 14 px. |

## The font the text is shown in: `measureGlyphs` (4.38)

Characters give off different light in different faces, sizes and screens. `measureGlyphs` measures the font the text will be
shown in, in a browser or a worker, the way aalib measures its own, and the grid matches tones against it. On the
benchmark's 20 unseen photos this is what puts shape mode ahead of aalib on both measures on 19 of 20 (14 of 20 with the
built-in table); see the [benchmark report](https://github.com/ayangabryl/asciify-engine/blob/main/docs/benchmarks/2026-12-06-ascii-renderers.md).

```ts
import { imageToAsciiGrid, measureGlyphs } from 'asciify-engine/headless';

// Once: the family, size and background the <pre> uses.
const glyphs = await measureGlyphs('"JetBrains Mono", ui-monospace, monospace', { size: 12, background: 'dark' });
const grid = imageToAsciiGrid(img, { columns: 120, glyphs });
pre.textContent = grid.lines.join('\n');
```

- Options: `size` (CSS px, default 14), `weight`, `background` (`'dark'` or `'light'`, as the grid's), `pixelRatio` (default the
  screen's), `lineHeight` (default the font's own).
- The result is plain data (`{ coverage, ink, cellAspect, font }`): save it as JSON and pass it in Node too, where there is no font
  to measure.
- Measure once and reuse it; it takes a few tens of milliseconds. A font the browser lacks measures as its fallback, which is what
  the reader sees.
- The GPU converter (`createAsciiGpu`) takes `glyphs` the same way.

## Tone for the picture, and a learned matcher: `asciify-engine/glyph-net` (5.1.35)

Two small models trained on Colab, in their own entry so their weights load only where used (about 135 kB).

```ts
import { toAsciiGrid } from 'asciify-engine/headless';
import { autoTone, glyphNet } from 'asciify-engine/glyph-net';

const grid = toAsciiGrid(pixels, { columns: 120, glyphs, ...autoTone(pixels) });   // photos: the best default
const logo = toAsciiGrid(pixels, { columns: 120, glyphs, matcher: glyphNet });     // line art, diagrams, type
```

- `autoTone(pixels)` returns `{ contrast, gamma, brightness }` chosen for the picture (under 1 ms). On 112 held-out photos it
  lifts shape mode at a distance (0.915 to 0.934 SSIM, 0.889 to 0.923 on the 20 hardest) with detail a little up too. Explicit
  options after the spread win.
- `matcher: glyphNet` replaces shape mode's character choice with a learned one. It is better at a distance on line art and type
  (0.969 against 0.938) but behind on photographs at a distance, and about 300 ms for 100 columns: use it for stills of
  flat art, not video.
- On the command line: `--auto` and `--net`.

## Video and animation

Pass `dither: 'ordered'` and the previous grid each frame. On a slow pan this changes about 4 % of cells per frame, against
25 % with the still defaults, with the picture as faithful while it moves:

```ts
let previous = null;
for (const frame of frames) {
  previous = toAsciiGrid(frame, { columns: 120, dither: 'ordered', previous });
  write(gridToAnsi(previous));
}
```

## On the GPU: `createAsciiGpu`

For a playing video, a 3D canvas or any large grid in the browser, convert on the GPU. The result is the same grid
`toAsciiGrid` returns, from the same options, and resolves once the GPU is done (normally the next frame):

```ts
import { createAsciiGpu, imageToAsciiGrid, gridToText } from 'asciify-engine/headless';

const gpu = createAsciiGpu();            // null without WebGL2: use imageToAsciiGrid then
let previous = null, busy = false;
video.requestVideoFrameCallback(function frame() {
  if (!busy) {
    busy = true;
    gpu.convert(video, { columns: 160, dither: 'ordered', previous }).then(grid => {
      previous = grid; busy = false;
      pre.textContent = gridToText(grid);
    });
  }
  video.requestVideoFrameCallback(frame);
});
// gpu.stats: the last frame's { mainThreadMs, totalMs }; gpu.destroy() when done.
```

- One converter per page is plenty; `imageToAsciiGridGPU(source, options)` uses a shared one and falls back to the CPU itself.
- It works in a worker of its own by default (started from a Blob URL; no worker file or bundler setup), so the page only
  hands each frame over: about 0.5 ms of main thread a 1080p frame at 160 columns, in every mode, diffusion included.
  `createAsciiGpu({ worker: false })` keeps it on the page (about 1.1 to 2.2 ms). Where a content policy blocks Blob
  workers it falls back to the page by itself.
- At least the CPU path's quality on the benchmark (photos 0.596 / 0.884 against 0.592 / 0.879); 93 to 96 % of characters
  identical without diffusion.
- Falls back to `imageToAsciiGrid` without WebGL2, past the GPU's texture size, with more than 127 characters in `charset`, or
  after a lost context. Calls are queued one frame at a time.

On screen, rather than as text, a glyph field (`/field`) draws the characters on the GPU too and is the faster choice.

## Pure-Node backgrounds, OKLab dithering, PNG/GIF & banners (5.3–5.7.0)

`asciify-engine/headless` also exports a complete pure-Node / Edge rendering toolkit (zero DOM, zero WebGL, zero native addons; for multi-layer editable ASCII canvases and timelines, see [canvas.md](canvas.md)):

- **`renderBackgroundFrame(presetId, options)`**, **`renderBackgroundGif(presetId, options)`**, **`renderBackgroundAnimatedSvg(presetId, options)`**: Deterministically renders single frames, animated GIFs, or CSS-animated SVGs of any of the **25 curated backgrounds** (`BACKGROUND_FRAME_PRESETS`) at exact `time` or `frame` / `fps` + `seed`, across all **11 finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), all 31 `CHARACTER_SETS`, optional `ditherAlgorithm` (all 19 OKLab dither engines), and 6 output formats (`'grid' | 'rgba' | 'png' | 'svg' | 'text' | 'ansi'`). See [video-frameworks.md](video-frameworks.md).
- **`ditherPixels(rgba, width, height, options?, time?)`**: In-place perceptual OKLab / linear-light γ 2.2 / serpentine dithering across all **19 `DITHER_ALGORITHMS`** (including 128×128 blue noise and Hilbert-curve `riemersma`). Accepts `Partial<StudioSettings['dither']>` with sensible defaults (`algorithm: 'atkinson'`, `palette: 'original'`, `colorSpace: 'oklab'`, `linear: true`, `serpentine: true`, `amount: 1`, `threshold: 0.5`, `motion: 'none'`, `speed: 1`, `direction: 45`), resolving named palettes across all **21 `PALETTES`**, **21 `SHADER_PALETTES`**, and **29 `STUDIO_PALETTES`**, plus `'original'` or `'custom'` with `colors`. See [dither.md](dither.md).
- **`rasterizeGrid(grid, settings)`**, **`encodePng(frames, delays, loop)`**, **`encodeGif(frames, delays, loop)`**: Rasterizes any `AsciiGrid` (ASCII, symbols, katakana, wide Kanji, blocks, sextants, Unicode 16.0 octants, Braille, and Box Drawing) to RGBA and encodes static PNG, animated APNG (pure `Uint8Array`, runs in Node, Deno, Bun, Workers, and browsers), or animated GIF.
- **`textBanner(text, { font })`**: Renders FIGlet banners from all **31 bundled fonts** (`BANNER_FONTS` / `STUDIO_TEXT_FONTS`) with case-insensitive & alias resolution via `resolveFigletFont()` (e.g. `'3-d'` or `'ThreeD'`, `'ansi shadow'` or `'AnsiShadow'`).

```ts
import {
  toAsciiGrid, renderBackgroundFrame, ditherPixels, rasterizeGrid, encodePng, encodeGif, textBanner,
} from 'asciify-engine/headless';

// Minimal ditherPixels() call with optional defaults & unified PALETTES support:
ditherPixels(rgba, width, height, { algorithm: 'atkinson', palette: 'dracula' });

// Palette-quantized OKLab dithering directly inside toAsciiGrid():
const ditherGrid = toAsciiGrid({ data: rgba, width, height }, {
  cols: 80, dither: 'blue-noise', palette: 'risograph', color: true,
});

const png = renderBackgroundFrame('shaderArcs', {
  width: 1280, height: 720, frame: 30, fps: 30, seed: 42,
  finish: 'hybrid', palette: 'thermal-violet', ditherAlgorithm: 'bayer8', format: 'png',
});

const grid = renderBackgroundFrame('shaderTopo', { cols: 80, rows: 40, charset: 'kanji', time: 1.5 });
const raster = rasterizeGrid(grid, { size: 16, ink: [240, 240, 240], background: [11, 11, 10], color: true });
const apng = encodePng([raster], [100], true);
const gif = await encodeGif([raster], [100], true);
const banner = await textBanner('ASCIIFY', { font: 'ANSI Shadow' });
```

## Quality and cost

Shape matching was measured against other renderers (ASCII Magic, the Devault generator, aalib.js, ascii.rest, three.js
AsciiEffect, a naive ramp) on photos it was not tuned on, line art and type: ahead of everything tested on photos, line art and
type, a 1080p frame in about 25 ms on one core, or about 0.5 ms of main thread through `createAsciiGpu`, 4.7 kB gzipped
(the GPU converter, tree-shaken when unused, adds about 7 kB). Glyph shapes and ink come from DejaVu Sans Mono (the Vera design behind Menlo); the art matches most
closely in that family. The output for a given input is deterministic and identical across runtimes.
