<p align="center">
  <a href="https://asciify.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png">
      <img alt="Asciify" src="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png" width="220">
    </picture>
  </a>
</p>

<p align="center">The ASCII engine for the web, React, Node, editors and the terminal — zero dependencies, GPU-accelerated, shape-matched.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/asciify-engine"><img alt="npm version" src="https://img.shields.io/npm/v/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
  <a href="https://bundlejs.com/?q=asciify-engine"><img alt="Bundle size" src="https://img.shields.io/bundlejs/size/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a&label=gzip"></a>
  <a href="https://www.npmjs.com/package/asciify-engine"><img alt="Downloads" src="https://img.shields.io/npm/dm/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
  <a href="https://github.com/ayangabryl/asciify-engine/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
</p>

<p align="center">
  <a href="https://asciify.org">Website</a> ·
  <a href="https://asciify.org/docs">Docs</a> ·
  <a href="https://asciify.org/backgrounds">Backgrounds</a> ·
  <a href="https://asciify.org/components">Components</a> ·
  <a href="https://asciify.org/editor">Studio</a>
</p>

<p align="center">
  <a href="https://asciify.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-dark.webp">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-light.webp">
      <img alt="The asciify.org home page: an ASCII field behind the headline and live kit components" src="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-light.webp" width="100%">
    </picture>
  </a>
</p>

Asciify powers interactive ASCII heroes, backgrounds, UI components, photo/video/3D renderers, ASCII drawing editors, CLI tools and agent workflows — with **zero runtime dependencies**, **one consistent API** across every surface, and **measured speed** (4.3 ms for 1080p CPU shape-matching, 0.2 ms on WebGL2, 12,700 FPS for multi-layer ASCII editing).

## Install

```bash
npm i asciify-engine
```

Or try it in a terminal with nothing installed:

```bash
npx asciify-engine              # the mark, and where to start
npx asciify-engine photo.jpg
npx asciify-engine torus
```

<p align="center"><img src=".github/assets/cli-knot.svg" width="448" alt="A torus knot turning, drawn in characters: the animated SVG that npx asciify-engine knot --spin -o knot.svg writes"></p>

Building with a coding agent? Install the skill or connect the MCP server:

```bash
npx skills add ayangabryl/asciify-engine
claude mcp add asciify -- npx -y asciify-engine mcp   # or hosted: https://asciify.org/mcp
```

## Quick start — one consistent API everywhere

### 1. Drop-in React hero or background (`asciify-engine/react`)

```tsx
import { AsciiHero, AsciiBackground } from 'asciify-engine/react';

export function LandingHero() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ minHeight: '80vh' }}
    >
      <h1>Living type behind every pixel.</h1>
    </AsciiHero>
  );
}
```

### 2. Vanilla JS / TS — every background shares every setting (`asciify-engine/backgrounds`)

All **25 backgrounds** (7 full-color GPU shaders, 8 atmospheric & geometric scenes, 5 editorial plates, 5 stateful simulations) support the exact same `hover`, `click`, `hoverOptions`, `clickOptions`, `finish`, `palette`, `charset`, `mark`, `post`, `depth`, `clear`, `audio` and `bpm` options:

```ts
import { background, halo } from 'asciify-engine/backgrounds';

const bg = background(heroEl, halo, {
  finish: 'hybrid',          // plain | ascii | hybrid | grain | gradient | bayer | halftone | mercury | prism | foil | silk
  palette: 'thermal-violet', // 20 shader palettes, hex stops, or theme ink
  hover: 'liquid-glass',     // any of 12 built-in hovers or a custom defineHover()
  click: 'gold-bloom',       // any of 8 built-in clicks or a custom defineClick()
  hoverOptions: { radius: 0.28, strength: 1.2 },
  clickOptions: { speed: 1.1, tint: '#fbbf24' },
  clear: heroCopyEl,
  onClick: ({ x, y }) => console.log('clicked', x, y),
});
// On unmount: bg.destroy();
```

### 3. Custom hovers, clicks & backgrounds — zero GLSL required (or full GLSL when you want it)

Build custom pointer physics, click waves, and generative backgrounds with declarative modes, 2D Canvas painting, JavaScript simulations, or raw GLSL — and pass them directly to `hover:`, `click:`, or `background()`:

```ts
import { defineHover, defineClick, defineBackground, background } from 'asciify-engine/backgrounds';

const vortexHover = defineHover({
  name: 'brand-vortex',
  mode: 'vortex',           // glow | lens | magnet | repel | vortex | ripple | scramble | chromatic | relight | burnish | ink
  radius: 0.26,
  strength: 0.9,
  tint: '#38bdf8',
});

const prismClick = defineClick({
  name: 'brand-prism',
  mode: 'prism',            // ring | shockwave | bloom | ink | decode | ripple | flash | vortex | prism
  speed: 1.2,
  strength: 1.1,
  tint: '#f472b6',
});

const ringsBg = defineBackground({
  id: 'brand-rings',
  name: 'Brand Rings',
  paint(ctx, { width, height, time }) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 80 + Math.sin(time * 2) * 35, 0, Math.PI * 2);
    ctx.stroke();
  },
  hover: vortexHover,
  click: prismClick,
});

const bg = background(el, ringsBg);
```

Want a custom GLSL shader instead? Pass `shader: \`...\`` directly to `defineBackground({ id, shader })`, or pass `displace` / `shade` / `onClick` hooks to `defineHover` and `defineClick`.

### 4. Build an ASCII editor or animation studio (`asciify-engine/canvas`)

```ts
import { createAsciiCanvas, createAsciiTimeline, diffAsciiGrids } from 'asciify-engine/canvas';

const canvas = createAsciiCanvas(60, 20);
canvas.drawRect(2, 1, 24, 7, { style: 'rounded', fg: '#38bdf8' });
canvas.drawLine(26, 4, 42, 4, { boxStyle: 'single', fg: '#94a3b8' }); // auto-joins ┼ ┬ ┴ ├ ┤
canvas.drawText(5, 4, 'asciify-engine', { fg: '#f8fafc' });
canvas.checkpoint(); // full undo() / redo() stack + multi-layer blending + JSON serialize

const svg = canvas.toSvg({ background: '#0b0c10' });
const ansi = canvas.toAnsi();
```

### 5. Headless pixels → ASCII anywhere (Node, Edge, Workers, Deno, Bun)

```ts
import { toAsciiGrid, gridToAnsi, gridToSvg } from 'asciify-engine/headless';
import { decodeImage } from 'asciify-engine/decode';

const img = await decodeImage(pngBytes);
const grid = toAsciiGrid(img, { cols: 100, mode: 'shape' });
console.log(gridToAnsi(grid));
```

## Measured performance & bundle weight (v5.2.0)

Every number below is reproducible locally via `npm run bench` and `node scripts/bundle-cost.mjs` (Apple M4 Pro, Node 25, zero external dependencies). See the full [v5.2.0 Performance & Bundle Report](docs/benchmarks/2026-12-21-v5.2-performance.md).

| Benchmark | v5.1.36 | v5.2.0 | Result |
| --- | --- | --- | --- |
| `toAsciiGrid` shape mode (`1080p`, 160 cols) | 5.9 ms | **4.31 ms** | **232 FPS · 481 MP/s** |
| `toAsciiGrid` tone mode (`1080p`, 160 cols) | 4.4 ms | **3.00 ms** | **334 FPS · 692 MP/s** |
| `autoTone` neural tone predictor (`1080p`) | 11.4 ms | **3.51 ms** | **3.2× faster** |
| `glyphNet` learned matcher (`640×360`, 100 cols) | 229.3 ms | **73.50 ms** | **3.1× faster** |
| `inferSpatialField` (`64×64` SpatialUNetV2) | 24.7 ms | **8.39 ms** | **2.95× faster (119 FPS)** |
| `dither` Floyd-Steinberg RGB (`960×540`) | 75.24 ms | **20.97 ms** | **3.6× faster** |
| `AsciiCanvas` 160×60 3-layer composite | — | **0.08 ms** | **12,786 FPS** |
| `dist/field.js` gzipped (Rollup + Terser) | 136.7 KB | **62.0 KB** | **-54.6% gzip** |
| `buttonLoading` / `fieldBackground` alone | 144.7 / 143.0 KB | **65.9 / 64.3 KB** | **-54.5% / -55.0% gzip** |
| `ditherPatternSvg` alone (zero-WebGL) | ~30 KB gz | **1.5 KB gz** | **-95% gzip** |

Five heavy optional subsystems (`spatial-infer`, `blue-noise`, `field-surface-shaders`, `photo-cues`, `look-effects`) load strictly on demand only when a page enables those features.

## All 18 tree-shaken entry points

| Entry | Purpose |
| --- | --- |
| `asciify-engine` | Root quickstart (`asciify`, `asciifyVideo`, `asciifyGif`, unified catalogs) |
| `asciify-engine/backgrounds` | All 25 curated GPU backgrounds, `background()`, `mountBackground()`, `<asciify-background>`, `defineBackground()`, `defineHover()`, `defineClick()`, 4 NCA physics fields, APF1 procedural heroes |
| `asciify-engine/components` | Drop-in UI & AI components (`silkVeil`, `waveTransition`, `voiceOrb`, `streamText`, `thinking`, `luxuryField`, `infiniteAsciiCanvas`, `wordmark`, `odometer`, `ditherImage`, `globe`, `ditherPatternSvg`, etc.) |
| `asciify-engine/react` | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent` (2.0 KB gz, SSR & StrictMode safe) |
| `asciify-engine/field` | Low-level WebGL2 glyph field (`mountGlyphField`, `<asciify-field>`, `worker: true`, live 3D/canvas sources, `defineHover`, `defineClick`, `defineEffect`, `defineFieldEffect`) |
| `asciify-engine/canvas` | Multi-layer ASCII editor & animation engine (`createAsciiCanvas`, smart box-joining `drawLine`, `drawRect`, `drawEllipse`, `floodFill`, `undo`/`redo`, `diffAsciiGrids`, `createAsciiTimeline`, JSON serialize) |
| `asciify-engine/headless` | Zero-DOM pixels → ASCII / braille / half-block / quadrant / sextant / ANSI / SVG / animated SVG / HTML, `measureGlyphs()`, `createAsciiGpu()` |
| `asciify-engine/glyph-net` | Learned `autoTone()` and `glyphNet` character matcher (lazy-isolated weights) |
| `asciify-engine/studio` | 51 render styles, 19 OKLab dither engines, tonal curves, layered projects, deterministic PNG/GIF/MP4/WebM export |
| `asciify-engine/kit` | Full kit module (re-exports all components, backgrounds, and surfaces) |
| `asciify-engine/hover` | 19 interactive media hovers & 10 photo-aware still-image motions (`mountHover`) |
| `asciify-engine/model` | glTF/GLB, OBJ, STL and PLY 3D models on CPU or live GPU (`modelSource`) |
| `asciify-engine/decode` | Zero-dependency PNG, JPEG, GIF, BMP, PNM, QOI image decoder |
| `asciify-engine/diagram` | CJK/emoji-aware `box()`, `table()`, `tree()`, and `fixDiagram()` for LLM diagrams |
| `asciify-engine/terminal` | DEC Mode 2026 flicker-free terminal animation + `.cast` → SVG/GIF |
| `asciify-engine/live` | Per-cell live-coding ASCII canvas loop |
| `asciify-engine/mcp` | Runtime-agnostic MCP server core (Node stdio & Cloudflare Workers HTTP) |
| `asciify-engine/core` | Canvas 2D media converter (`asciify`, `asciifyVideo`, `asciifyGif`, `CHARACTER_SETS`) |

## Visual quality vs every other ASCII renderer

Measured against aalib.js, three.js `AsciiEffect`, ascii.rest, Devault, ASCII Magic, jp2a, chafa, libcaca, ascii-image-converter, and postprocessing `ASCIIEffect` on the same 100-column grid across **112 photos** (including the Kodak suite): with `measureGlyphs` and `autoTone`, `asciify-engine` beats every other text renderer close up on **112 of 112** photos and at a distance on 106 (**+25% ahead of aalib**, **+30–34% ahead of the best CLI tool** in detail). Full methodology and numbers: [December 12 renderer benchmark](docs/benchmarks/2026-12-12-ascii-renderers.md).

## Stability & Runtime Promises

- **Zero dependencies**, no work at import, safe under SSR and strict CSP (`script-src 'self'; style-src 'self'`).
- **One shared WebGL2 context** per page (with automatic off-screen pausing, `prefers-reduced-motion` stills, and CPU fallback when WebGL2 is unavailable).
- **Visual stability**: patch releases never change rendered output (checked against 122 golden hashes and visual screenshots in CI). See [STABILITY.md](STABILITY.md) and [SECURITY.md](SECURITY.md).

## Docs & Contributing

Full documentation lives at **[asciify.org/docs](https://asciify.org/docs)** and in the shipped [agent skill references](skills/asciify-engine/references).

```bash
npm ci
npm test
npm run build
npm run bench
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## Sponsors

<!-- sponsors:start -->

<p align="center"><a href="https://asciify.org/sponsor"><picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.asciify.org/sponsors-dark.svg"><img src="https://cdn.asciify.org/sponsors.svg" alt="Asciify sponsors" width="720"></picture></a></p>

<p align="center"><sub>Partners: <a href="https://seenry.design/">Seenry</a><br>Backers: <a href="https://releasetime.io/">ReleaseTime</a></sub></p>

Asciify is free and open source. [Become a sponsor](https://asciify.org/sponsor).

<!-- sponsors:end -->

## License

[MIT](LICENSE) © ayangabryl
