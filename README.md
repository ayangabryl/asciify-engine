<p align="center">
  <a href="https://asciify.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png">
      <img alt="Asciify" src="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png" width="220">
    </picture>
  </a>
</p>

<p align="center">ASCII components, backgrounds and media for the web, drawn in real characters on the GPU.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/asciify-engine"><img alt="npm version" src="https://img.shields.io/npm/v/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
  <a href="https://bundlejs.com/?q=asciify-engine"><img alt="Bundle size" src="https://img.shields.io/bundlejs/size/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a&label=gzip"></a>
  <a href="https://www.npmjs.com/package/asciify-engine"><img alt="Downloads" src="https://img.shields.io/npm/dm/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
  <a href="https://github.com/ayangabryl/asciify-engine/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/asciify-engine?style=flat-square&labelColor=171716&color=3d3d3a"></a>
</p>

<p align="center">
  <a href="https://asciify.org">Website</a> ·
  <a href="https://asciify.org/docs">Docs</a> ·
  <a href="https://asciify.org/components">Components</a> ·
  <a href="https://asciify.org/editor">Studio</a>
</p>

<p align="center">
  <a href="https://asciify.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-dark.webp">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-light.webp">
      <img alt="The asciify.org home page: an ASCII field behind the headline and three live kit components" src="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/hero-light.webp" width="100%">
    </picture>
  </a>
</p>

Asciify is the ASCII engine for the web and the terminal. Use it for interface components (loading buttons, toasts, tabs, AI states, charts, page transitions), for backgrounds behind your content, for turning images, GIFs, video, 3D models and text into characters in the browser, in Node and at the edge, and from the command line. Components take their ink from your CSS tokens in light and dark, follow their element's size and radius, honour reduced motion and pause off screen.

## Install

```bash
npm i asciify-engine
```

Or try it in a terminal, with nothing installed:

```bash
npx asciify-engine              # the mark, and where to start
npx asciify-engine photo.jpg
npx asciify-engine torus
```

<p align="center"><img src=".github/assets/cli-knot.svg" width="448" alt="A torus knot turning, drawn in characters: the animated SVG that npx asciify-engine knot --spin -o knot.svg writes"></p>

Building with a coding agent? Add the skill, then describe what you want:

```bash
npx skills add ayangabryl/asciify-engine
```

Or give any MCP client the engine as tools (Claude Code shown; the command is the same elsewhere):

```bash
claude mcp add asciify -- npx -y asciify-engine mcp
```

## Quick start

```ts
import { buttonLoading } from 'asciify-engine/kit';
import { asciify } from 'asciify-engine';

const save = buttonLoading(document.querySelector('#save')!);
save.start('Saving');
await saveDraft();
save.succeed('Saved');

const stop = await asciify('/photo.jpg', document.querySelector('canvas')!, {
  fontSize: 8,
  options: { colorMode: 'fullcolor' },
});
// On unmount: save.destroy(); stop();
```

## Features

- **Kit** (`/kit`): interface components and the curated asciify.org backgrounds, one call each.
- **Backgrounds as data**: a background is a JSON config (`{ "preset": "halo", "palette": "--brand", "clear": "h1" }`) you can keep in a CMS or a token file and mount with `mountBackground()` or the **`<asciify-background>`** element. Brand it with your palette, characters and typeface, define your own preset with `defineBackground()`, and ship it under a strict Content-Security-Policy. Where a visitor has no GPU, the background draws on the CPU instead of going blank.
- **Media** (`asciify-engine`, `/core`): images, GIFs, video, webcam and text to ASCII on a canvas, with scroll-scrubbed video, chroma key and source crop.
- **GPU fields** (`/field`): full-bleed WebGL2 character fields with trail, fluid and lantern cursor responses, in any font and charset. Heroes and video can draw **in a worker** (`worker: true`), leaving the page's main thread free. Or drop in **`<asciify-field>`** (`defineAsciifyField()`), one element for React, Vue, Svelte, Astro or plain HTML. Bring your own design with **custom effects** (a few lines of GLSL for your own hovers, reveals and motion, tweenable with GSAP or Motion), and draw **live 3D**: a three.js or React Three Fiber canvas becomes characters every frame.
- **Headless** (`/headless`): pixels to text with no DOM, in Node, workers and edge runtimes, for OG images, emails, CLIs and READMEs. Shape-aware: edges become `/ \ | _ ( )`, not just denser dots. In a browser, `measureGlyphs()` measures the font you show the text in, so tones stay true in any face, size and screen. Text, ANSI colour, SVG and HTML output, **animated SVG** that plays in a README with no script, and **braille, half-block, quadrant and sextant** art in two colours a cell for terminals. In the browser, `createAsciiGpu()` converts live video on the GPU, in a worker of its own, for about 0.5 ms of main thread a 1080p frame in every mode.
- **3D models** (`/model`): glTF/GLB, OBJ, STL and PLY as ASCII, drawn on the CPU in any runtime or on the GPU as a live field source that turns and follows the pointer.
- **Command line**: `npx asciify-engine photo.jpg`. Pictures, GIFs, video (through ffmpeg) and 3D models in your terminal, or as SVG, HTML, text and JSON, or a PNG, GIF or MP4 to post anywhere; turn a model with the mouse; many files in one run. Images decode with no dependencies (`/decode`), in Node and at the edge. Agents with the skill asciify whatever you attach.
- **A splash for your own CLI**: `npx asciify-engine logo.png --relief --tone -c standard --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o splash.mjs` writes your logo as a module with no dependencies; `reveal()` draws it in when your command starts, in 24-bit or 256 colours, and plain text in a pipe.
- **Hover and motion** (`/hover`): pointer effects and still-image motions for media on your page.
- **Studio** (`/studio`): 45 render styles (characters, tiles, print, and from 4.40 topography, flow, truchet, schematic, neon, keycap, isometric, thermal, cyanotype, pop art, pixel sort, anaglyph, glitch and more), 15 finishing effects, tonal curves, source warps, layered projects and PNG, JPEG, GIF, MP4 and WebM export.
- **Diagrams** (`/diagram`): boxes, tables and file trees that line up with CJK and emoji in them, and `fixDiagram` (or `npx asciify-engine --fix`), which lines up the box-drawing diagrams language models write, whose edges wander.
- **React** (`/react`): `useAsciify(odometer, { value })` mounts any kit component, background or field on an element, keeps its options in step with your props and cleans up on unmount; `<Asciify mount={background} options={…}>` for markup. SSR- and StrictMode-safe.
- **MCP server**: `npx asciify-engine mcp` gives Claude, Cursor, VS Code and other MCP clients tools to turn images, GIFs, video, 3D models and text into ASCII art, and to read the engine's reference while building with it.
- **Agent skill**: the house design, every component's prompt and snippet, and the full API, for Claude Code, Cursor, Codex and other agents.
- **Built for host pages**: no dependencies, no work at import, safe under SSR and a strict Content-Security-Policy, tree-shaken per component, TypeScript types, ESM and CommonJS.

## How it compares

Measured against the ASCII generators people use (ascii-magic.com and devault-ascii.pages.dev), aalib.js, ascii.rest, three.js `AsciiEffect`, the postprocessing `ASCIIEffect`, @sister.software/asciify and a naive ramp, on the same pictures and grid, on 20 photos never used for tuning, in CI on Linux: with the display font measured (`measureGlyphs`, as aalib measures its own), asciify-engine is ahead of every text renderer tested on photographs, line art and type, close up and at a distance, and better than aalib on both measures on 17 of 20 photos. With the built-in table, as in Node and the command line, it is ahead close up but behind aalib at a distance on photographs (0.824 against 0.857), so measure the font once and pass the table. It is several times faster than aalib, and in the terminal one of its two modes beats jp2a and chafa on 39 of 44 pictures and distances. On the GPU, a glyph field with `FIELD_PHOTO_CHARSET` and `sample: 'shape'` is ahead of the studio WebGL heroes measured (2025.unseen.co's ASCII pass and webgl-ascii-hero) at a distance; close up, 2025.unseen.co's pass is level with it on a real GPU and ahead in software rendering. Method, numbers and the weak spots are in the [benchmark report](docs/benchmarks/2026-12-06-ascii-renderers.md) (and the [November one](docs/benchmarks/2026-11-04-ascii-renderers.md) for speed and flicker).

## Stability

How things look is part of the API: patch releases never change rendered output, and CI compares every kit component, preset and field mark with stored screenshots. See [STABILITY.md](STABILITY.md) for versioning, deprecation and the runtime promises, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## Docs

Everything else lives at **[asciify.org/docs](https://asciify.org/docs)**: the API reference, options, framework guides, chroma key, layering, Studio and GPU fields. The agent skill's [references](skills/asciify-engine/references) cover the same ground for agents.

## Performance

Each optional entry loads only when imported, and a route that uses one kit component downloads that component, not the whole kit. What the engine promises a host page, and how it is measured, is in [performance.md](skills/asciify-engine/references/performance.md).

## Contributing

Issues and pull requests are welcome. To work on the engine:

```bash
npm ci
npm test
npm run build
```

`npm run test:visual` checks the visual baselines and `npm run test:browser` serves the browser regression page; see [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Sponsors

<!-- sponsors:start -->

<p align="center"><a href="https://asciify.org/sponsor"><picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.asciify.org/sponsors-dark.svg"><img src="https://cdn.asciify.org/sponsors.svg" alt="Asciify sponsors" width="720"></picture></a></p>

<p align="center"><sub>Partners: <a href="https://seenry.design/">Seenry</a><br>Backers: <a href="https://releasetime.io/">ReleaseTime</a></sub></p>

Asciify is free and open source. [Become a sponsor](https://asciify.org/sponsor).

<!-- sponsors:end -->

## License

[MIT](LICENSE) © ayangabryl
