<p align="center">
  <a href="https://asciify.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png">
      <img alt="Asciify" src="https://raw.githubusercontent.com/ayangabryl/asciify-engine/main/.github/assets/logo-light.png" width="220">
    </picture>
  </a>
</p>

<p align="center">Build anything you imagine in ASCII, 19-engine OKLab dithering, WebGL2 shaders, custom hover/click physics, live-coded cell art, and deterministic Remotion/Hyperframes video — never hand-roll <code>&lt;canvas&gt;</code> loops. Zero dependencies, 26 tree-shaken entries (React, Vue, Svelte, Angular, Astro, Solid &amp; standalone Web Components).</p>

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
  <a href="https://asciify.org/editor">Studio</a> ·
  <a href="https://asciify.org/mcp">MCP</a>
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

**Asciify Engine (v5.7.0)** is the programmable creative engine where you can **build anything you imagine** in shape-matched **ASCII / Braille / Unicode 16.0 Octant / Kanji art**, **19 perceptual OKLab dithering engines** (Floyd-Steinberg, Atkinson, Riemersma Hilbert curve, **128×128** Void-and-Cluster + Radial FFT Blue Noise, Bayer 2×2–16×16, Halftone, linear-light γ 2.2, serpentine, bit-aligned CPU↔GPU WebGL2 parity), **25 WebGL2 shader backgrounds** (11 Retina & luxury optical finishes, **23 GPU marks** including true 2×4 Retina GPU `braille` & `octant`, 12 unified hovers, 8 clicks, **21** unified `PALETTES` / **21** `SHADER_PALETTES` / **29** `STUDIO_PALETTES`), **51 Studio styles** (**56 `KIT_STYLES`** for live `setGlobalLook`), **custom zero-GLSL or GLSL creative authoring** (`defineBackground({ scene | simulation | shader | paint | source })`, `defineHover` 11 modes + GLSL, `defineClick` 9 modes + GLSL, `mountCellProgram` in `asciify-engine/live`), **deterministic Remotion / Hyperframes / Motion Canvas / FFmpeg video & scroll scrubbing**, **first-class adapters for React/Next.js (`/react`, all 27 `@asciify` shadcn items), Vue 3/Nuxt (`/vue`), Svelte 3–5/SvelteKit (`/svelte`), Angular 16–20 (`/angular`), Astro (`/astro`, View Transitions `<ClientRouter />` ready), SolidJS/SolidStart (`/solid`), and standalone Web Components (`/elements` & zero-JS CDN `/elements/auto`)**, **25 catalog components**, a **multi-layer ASCII canvas editor**, **CJK-safe diagrams + sparklines/Braille charts**, a **CLI** (`npx asciify-engine init`), a **live Pure-Python PyPI `5.7.0` port (`engine/python/`)**, and an **MCP `2025-11-25` server** (**13** hosted HTTP / **16** local stdio tools, **22** recipes, **10** prompts, `outputSchema`, `completion/complete`) — all with **zero runtime dependencies** and **measured speed** (4.3 ms for 1080p CPU shape-matching, 0.2 ms on WebGL2, 12,700 FPS for multi-layer ASCII editing).

## Install

```bash
# JavaScript / TypeScript (Node 18+, Browser, Edge, Cloudflare Workers, Deno, Bun)
npm i asciify-engine

# shadcn/ui copy-paste React + Tailwind components (all 27 items via @asciify/<slug> or URL)
npx shadcn@latest add https://asciify.org/r/ascii-hero.json
npx shadcn@latest add https://asciify.org/r/silk-veil.json

# Pure-Python port on PyPI (synced to v5.7.0: 31 charsets, Unicode 16.0 octants, 19 OKLab dithers, backgrounds, AsciiCanvas)
pip install asciify-engine

# Agent Skill & MCP setup (Claude Code, Codex, Cursor, VS Code, Windsurf, Zed, Gemini CLI — 34 reference guides)
npx skills add ayangabryl/asciify-engine --skill asciify-engine
npx asciify-engine init
```

Or try the CLI right now with nothing installed:

```bash
npx asciify-engine                                                                     # splash & quickstart
npx asciify-engine photo.jpg --octant --color                                          # Unicode 16.0 2×4 block octants
npx asciify-engine photo.jpg --dither atkinson -o photo-dither.png                     # 19-engine OKLab dithering
npx asciify-engine bg shaderArcs --fps 30 --frames 150 --width 1920 --height 1080 -o out.mp4  # deterministic video
npx asciify-engine torus                                                               # interactive 3D spinning donut
```

<p align="center"><img src=".github/assets/cli-knot.svg" width="448" alt="A torus knot turning, drawn in characters: the animated SVG that npx asciify-engine knot --spin -o knot.svg writes"></p>

## Quick start — one consistent API everywhere

### 1. Drop-in React, Vue, Svelte, Angular, Astro, Solid & Web Components (`/react`, `/vue`, `/svelte`, `/angular`, `/astro`, `/solid`, `/elements`)

```tsx
// React / Next.js ('use client')
import { AsciiHero } from 'asciify-engine/react';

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

Native adapters also ship for **Vue 3 / Nuxt 3** (`asciify-engine/vue`: `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `vAsciiBackground`, `vAsciify`), **Svelte 3/4/5 / SvelteKit** (`asciify-engine/svelte`: zero-dep `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction`), **Angular 16–20** (`asciify-engine/angular`: `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController`), **Astro** (`asciify-engine/astro`: zero-dep SSR-safe `.astro` frontmatter `astroHeroAttrs`/`astroBackgroundAttrs`/`astroFieldAttrs`, `<ClientRouter />` View Transitions `initAsciifyAstro`/`hydrateAsciifyAstro`/`onAstroPageLoad` preserving `transition:persist`, `mountAstro*`/`mountAsciifyAstro`), **SolidJS / SolidStart** (`asciify-engine/solid`: `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`/`Field`/`Asciify`, `use:asciiHero`), and **standalone Web Components** (`asciify-engine/elements`: `registerAsciifyElements()` → `<ascii-hero>`, `<ascii-background>`, `<ascii-field>`, plus zero-JS CDN `<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>`). See [`skills/asciify-engine/references/frameworks.md`](skills/asciify-engine/references/frameworks.md).

Or install any of **27 Tailwind/React components** (100% of all 25 flagship components + 2 dither utilities) straight into `components/asciify/<slug>.tsx` via shadcn CLI (`@asciify/<slug>` namespace or direct URL):

```bash
npx shadcn@latest add https://asciify.org/r/ascii-hero.json
npx shadcn@latest add https://asciify.org/r/dual-reality.json
```

### 2. Remotion, Hyperframes & FFmpeg deterministic video (`asciify-engine/video`)

Pass `frame`, `fps`, `time`, and `seed` to any React component, background, or `mountGlyphField` for bit-reproducible video frames with zero `rAF` drift, zero Frame-0 blank flash (`preloadBackground()`), and native Remotion Lambda / SwiftShader WebGL2 (`enableVideoRenderMode()`):

```tsx
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { AsciiBackground } from 'asciify-engine/react';
import { shaderArcs } from 'asciify-engine/backgrounds';
import { enableVideoRenderMode } from 'asciify-engine/video';

enableVideoRenderMode(); // SwiftShader / Lambda safe + preserveDrawingBuffer + 1.0x locked resolution

export const VideoScene = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AsciiBackground preset={shaderArcs} finish="hybrid" frame={frame} fps={fps} seed={42} />;
};
```

Need **zero-browser pure-Node video frames** (CI, Cloudflare Workers, FFmpeg pipes)?

```ts
import { renderBackgroundFrame, ditherPixels, encodePng } from 'asciify-engine/headless';

const pngBytes = renderBackgroundFrame('shaderArcs', {
  width: 1920, height: 1080, frame: 30, fps: 30, seed: 42,
  finish: 'hybrid', palette: 'thermal-violet', ditherAlgorithm: 'atkinson', format: 'png',
});
```

### 3. 19 perceptual OKLab dithering engines & unified palettes (`asciify-engine/headless`, `/components`, `/studio`)

Floyd-Steinberg, Atkinson, Riemersma (Hilbert curve), **128×128** Void-and-Cluster + Multi-Level Radial FFT Blue Noise, Bayer 2×2–16×16, Stucki, Sierra, Sierra-Lite, Burkes, Jarvis, Halftone, Lines, Vertical/Diagonal Lines, Radial, and Noise — in **OKLab** colour space with **IEC linear-light γ 2.2** and **serpentine** scanning, bit-aligned across Studio CPU and WebGL2 GPU (11 GPU-accelerated algorithms), sharing `PALETTES` (`taxonomy.ts`) as the single canonical palette source across `background()`, `ditherImage()`, Studio, and CLI (legacy Studio palette variants remain explicitly accessible as `asciify-gold`, `riso-duo`, `paper-dark`, and `pastel-dark`):

```ts
import { ditherImage, ditherPatternCss } from 'asciify-engine/components';

// Zero-WebGL 19-algorithm OKLab image dithering (no GPU context needed)
const print = ditherImage(figureEl, {
  src: '/photo.jpg',
  algorithm: 'riemersma',  // any of all 19 OKLab dither engines
  palette: 'risograph',
  colorSpace: 'oklab',
  linear: true,
  serpentine: true,
});

// Zero-WebGL 1.5 KB tileable SVG/CSS dither pattern for cards, badges & buttons
Object.assign(cardEl.style, ditherPatternCss({ kind: 'blue-noise', ink: '#111110', density: 0.35 }));
```

### 4. Create anything custom (zero-GLSL or full GLSL — never hand-roll `<canvas>` loops)

Presets are just the starting point. All **25 curated backgrounds** AND your own custom creations share identical `hover` (12 built-in or `defineHover`), `click` (8 built-in or `defineClick`), `finish` (11 Retina & luxury optical finishes: `plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), `mark` (**23 GPU marks** including true 2×4 Retina GPU `braille` & `octant`), `palette` (**21** `SHADER_PALETTES` incl. `sky-cobalt` + 4 WCAG AAA palettes, **21** `PALETTES`, **29** `STUDIO_PALETTES`, or custom stops), `charset` (31 canonical `CHARACTER_SETS`), `post`, on-device 3D `depth`, `clear`, `audio`/`bpm`, `onHover`, `onClick`, and deterministic `time`/`frame`/`fps`/`seed` video clocks:

```ts
import { background, defineBackground, defineHover, defineClick } from 'asciify-engine/backgrounds';
import { mountCellProgram } from 'asciify-engine/live';

// A. Stateful zero-GLSL 2D paint (persistent ink trails, click particles, boids, falling sand)
//    automatically upgraded to all 11 GPU finishes & 23 GPU marks (incl. true 2×4 GPU octant & braille):
const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
const particleInk = defineBackground({
  id: 'particle-ink',
  paint(ctx, { width, height, dt }) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(0, 0, width, height);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]; p.life -= dt; if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.fillStyle = `rgba(255,255,255,${p.life})`;
      ctx.beginPath(); ctx.arc(p.x * width, p.y * height, 7 * p.life, 0, Math.PI * 2); ctx.fill();
    }
  },
});

const vortex = defineHover({ name: 'brand-vortex', mode: 'vortex', radius: 0.26, color: '#38bdf8' });
const prismClick = defineClick({ name: 'brand-prism', mode: 'prism', speed: 1.2, color: '#f472b6' });

background(heroEl, particleInk, {
  finish: 'hybrid',          // or 'mercury' | 'grain' | 'bayer' | 'silk' | ...
  mark: 'octant',            // true 2×4 Retina GPU octant (or 'braille' | 'glyph' | ...)
  palette: 'thermal-violet',
  hover: vortex,
  click: prismClick,
  onClick({ uvX, uvY }) {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      sparks.push({ x: uvX, y: uvY, vx: Math.cos(a) * 0.25, vy: Math.sin(a) * 0.25, life: 1 });
    }
  },
});

// B. Or live-code ANY per-cell generative art, Game of Life, audio bar, or ASCII game:
const live = mountCellProgram(canvasEl, ({ u, v }, { time, pointer }) => ({
  char: ' .:-=+*#%@'[Math.floor((Math.sin(u * 12 + time * 2) * Math.cos(v * 8 - time) * 0.5 + 0.5) * 9)],
  color: pointer.pressed ? '#f472b6' : '#38bdf8',
}), { cellSize: 14, fps: 30 });
```

### 5. Interactive ASCII canvas editor & animation studio (`asciify-engine/canvas`)

```ts
import { createAsciiCanvas, createAsciiTimeline, diffAsciiGrids } from 'asciify-engine/canvas';

const canvas = createAsciiCanvas(60, 20);
canvas.drawRect(2, 1, 24, 7, { border: 'rounded', fg: '#38bdf8' });
canvas.drawLine(26, 4, 42, 4, { boxStyle: 'single', fg: '#94a3b8' }); // auto-joins ┼ ┬ ┴ ├ ┤
canvas.drawText(5, 4, 'asciify-engine', { fg: '#f8fafc' });
canvas.checkpoint(); // full undo/redo stack + multi-layer blending + JSON serialize

const svg = canvas.toSvg({ background: '#0b0c10' }); // crisp vector box-drawing, braille & octants
const ansi = canvas.toAnsi();
```

### 6. Headless pixels → ASCII / Unicode 16.0 Octants / SVG / PNG anywhere (`asciify-engine/headless`)

```ts
import { toAsciiGrid, toBlockGrid, gridToAnsi, gridToSvg, textBanner } from 'asciify-engine/headless';
import { decodeImage } from 'asciify-engine/decode';

const img = decodeImage(pngBytes);
const grid = toAsciiGrid(img.frames[0], { cols: 100, mode: 'shape' });
const octants = toBlockGrid(img.frames[0], { cols: 80, mode: 'octant', color: true }); // Unicode 16.0 2×4 blocks
console.log(gridToAnsi(octants));
const svg = gridToSvg(octants, { background: '#0b0b0a' }); // vector paths for blocks, octants, braille & box-drawing
const banner = await textBanner('ASCIIFY', { font: 'ANSI Shadow' }); // 31 bundled FIGlet fonts
```

## MCP Server (Claude Code, Cursor, Codex, VS Code, Claude Desktop, Windsurf, Zed, Gemini CLI)

Connect with zero install over **remote Streamable HTTP** (`https://asciify.org/mcp` — **13 tools**, **22 recipes**, **10 prompts**, `outputSchema`, `completion/complete`: catalog, creative & production recipes, background/component codegen, validator, recommender, SVG dither tiles, CJK/emoji diagram builders & repair, docs) OR run locally over **stdio** (`npx -y asciify-engine mcp` — adds local `asciify_image`, `asciify_text`, and `asciify_background_frame` for **16 tools** total), or run `npx asciify-engine init` to auto-configure your client.

**Claude Code:**
```bash
claude mcp add --transport http asciify https://asciify.org/mcp      # zero-install remote HTTP
claude mcp add asciify -- npx -y asciify-engine mcp                 # local stdio (adds image/video/3D/FIGlet)
```

**OpenAI Codex (`~/.codex/config.toml`):**
```toml
[mcp_servers.asciify]
command = "npx"
args = ["-y", "asciify-engine", "mcp"]
```

**Cursor (`.cursor/mcp.json`), Claude Desktop (`claude_desktop_config.json`), & Windsurf (`mcp_config.json`):**
```json
{
  "mcpServers": {
    "asciify": {
      "command": "npx",
      "args": ["-y", "asciify-engine", "mcp"]
    }
  }
}
```

**VS Code (`.vscode/mcp.json`):**
```json
{
  "servers": {
    "asciify": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "asciify-engine", "mcp"]
    }
  }
}
```

## All 26 tree-shaken entry points

| Entry | Purpose |
| --- | --- |
| `asciify-engine` | Root quickstart (`asciify`, `asciifyVideo`, `asciifyGif`) + unified registries (`CHARSETS`, `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS`, `STUDIO_HOVER_IDS`) |
| `asciify-engine/backgrounds` | All 25 curated GPU backgrounds, `background()`, `mountBackground()`, `<asciify-background>`, `defineBackground()`, `defineHover()`, `defineClick()`, 4 NCA physics fields, APF1 procedural heroes, WCAG 2.2 guardrails |
| `asciify-engine/components` | All 25 catalog UI, AI, reveal, optical & dither components (24 kit components + `<AsciiHero>`: `silkVeil`, `waveTransition`, `ditherImage`, `ditherPatternSvg`, `luxuryField`, `spatialRelight`, `infiniteAsciiCanvas`, `globe`, `voiceOrb`, `streamText`, `thinking`, `wordmark`, `odometer`, etc.) |
| `asciify-engine/react` | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent`, `preloadBackground` (2.0 KB gz, SSR, StrictMode & Remotion safe) |
| `asciify-engine/vue` | Vue 3 & Nuxt 3 components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`), composables (`useAsciiBackground`, `useAsciiField`, `useAsciify`), and directives (`vAsciiBackground`, `vAsciify`) — SSR-safe, optional `vue` peer dep |
| `asciify-engine/svelte` | Svelte 3/4/5 & SvelteKit actions (`use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction`) — zero runtime dependencies, Svelte 5 runes & SSR compatible |
| `asciify-engine/angular` | Angular 16–20 controllers (`createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController` with `NgZone` + `DestroyRef`, zoneless & SSR safe) + `registerAsciifyElements()` re-export |
| `asciify-engine/astro` | Zero-dependency Astro & View Transitions (`<ClientRouter />` / `<ViewTransitions />`) adapter: SSR-safe `.astro` frontmatter `astroHeroAttrs` / `astroBackgroundAttrs` / `astroFieldAttrs`, `initAsciifyAstro` / `hydrateAsciifyAstro` / `onAstroPageLoad` (preserving `transition:persist`), `mountAstroHero` / `mountAstroBackground` / `mountAstroField` / `mountAsciifyAstro`, `registerAsciifyElements`, `preloadBackground` |
| `asciify-engine/solid` | SolidJS & SolidStart fine-grained adapter (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `createAsciifyComponent`, directives `asciiBackground`/`asciiHero`/`asciiField`/`asciify`, `preloadBackground`) |
| `asciify-engine/elements` | Dedicated standalone Web Components entry (`registerAsciifyElements`, `preloadBackground`, `AsciiBackgroundElement`, `AsciiHeroElement`, `AsciiFieldElement`) for HTMX, Rails, Laravel, Lit, Angular, Astro, and plain HTML |
| `asciify-engine/elements/auto` | Zero-JS CDN auto-define module (`<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>`) registering `<ascii-hero>`, `<ascii-background>`, and `<ascii-field>` on load |
| `asciify-engine/video` | Deterministic Remotion / Hyperframes / Motion Canvas / scroll / FFmpeg helpers (`enableVideoRenderMode`, `preloadBackground`, `preloadFieldShaders`, `bindScroll`, `createVideoBackground`, `createVideoField` with `renderFrameIndex(frame)`, `renderVideoFrameSequence`, `createDeterministicClock`, `frameToTime`, `setRenderMode`) |
| `asciify-engine/field` | Low-level WebGL2 glyph field (`mountGlyphField`, `<asciify-field>`, **23 GPU marks** incl. true 2×4 GPU `braille` & `octant`, `worker: true` with shader hovers/clicks & all 11 finishes, `live: true` 3D sources, `seek(sec)`, `renderFrameAt(sec)` / `renderFrame(sec?)`, `calibrateCharset`, `defineFieldEffect`) |
| `asciify-engine/canvas` | Multi-layer ASCII editor & animation engine (`createAsciiCanvas`, smart box-joining `drawLine`, `drawRect`, `drawEllipse`, `floodFill`, `undo`/`redo`, `diffAsciiGrids`, `createAsciiTimeline`, `deserializeAsciiTimeline`, JSON serialize) |
| `asciify-engine/headless` | Zero-DOM `toAsciiGrid`, `toBlockGrid` (braille, half, quad, sextant, Unicode 16.0 `octant`), `toUnicodeShapeGrid`, `gridToAnsi`/`Svg`/`Html`, `gridsToAnimatedSvg`, `measureGlyphs`, `createAsciiGpu`, plus pure-Node `renderBackgroundFrame`, `renderBackgroundGif`, `renderBackgroundAnimatedSvg`, `ditherPixels`, `rasterizeGrid`, `encodePng`, `encodeGif`, `textBanner` |
| `asciify-engine/studio` | **51** render styles (24 core + 27 extra), **19** OKLab dither engines (CPU + 11 GPU-accelerated with bit-aligned parity) + 128×128 blue noise, `font`/`fontWeight`, tonal curves, warps, layered projects, deterministic PNG/GIF/MP4/WebM (`exportStudio`) & text/ANSI/SVG/HTML (`exportStudioText`/`Ansi`/`Svg`/`Html`) export |
| `asciify-engine/kit` | Full kit module re-exporting components, backgrounds, `fieldBackground`, `elementSource`, and `mountSurface` |
| `asciify-engine/glyph-net` | Learned `autoTone()` and `glyphNet` character matcher (lazy-isolated weights) |
| `asciify-engine/hover` | 19 interactive media hovers & 10 photo-aware still-image motions (`mountHover`) |
| `asciify-engine/model` | glTF/GLB, OBJ, STL and PLY 3D models on CPU or live GPU (`modelSource`) |
| `asciify-engine/decode` | Zero-dependency PNG, APNG, JPEG, GIF, BMP, PNM, QOI image decoder |
| `asciify-engine/diagram` | CJK/emoji-aware `box()`, `table()`, `tree()`, `fixDiagram()`, plus `sparkline()`, `brailleChart()`, and `barChart()` |
| `asciify-engine/terminal` | DEC Mode 2026 flicker-free terminal animation + `.cast` → SVG/GIF |
| `asciify-engine/live` | Per-cell live-coding engine (`mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS`, `liveFrameToText`/`Ansi`/`AsciiGrid` for Game of Life, audio visualizers, clocks, and interactive ASCII games) |
| `asciify-engine/mcp` | Runtime-agnostic MCP `2025-11-25` server core (Node stdio & Cloudflare Workers Streamable HTTP, `outputSchema`, `completion/complete`) |
| `asciify-engine/core` | Canvas 2D media converter (`asciify`, `asciifyVideo`, `asciifyGif`, 31 `CHARACTER_SETS`) |

## Measured performance & bundle weight

Every number below is reproducible locally via `npm run bench` and `node scripts/bundle-cost.mjs` (Apple M4 Pro, Node 25, zero external dependencies). See the full [Performance & Bundle Report](docs/benchmarks/2026-12-21-v5.2-performance.md).

| Benchmark | Measured | Throughput / Footprint |
| --- | --- | --- |
| `toAsciiGrid` shape mode (`1080p`, 160 cols) | **4.31 ms** | **232 FPS · 481 MP/s** |
| `toAsciiGrid` tone mode (`1080p`, 160 cols) | **3.00 ms** | **334 FPS · 692 MP/s** |
| `autoTone` neural tone predictor (`1080p`) | **3.51 ms** | **3.2× faster** |
| `glyphNet` learned matcher (`640×360`, 100 cols) | **73.50 ms** | **3.1× faster** |
| `inferSpatialField` (`64×64` SpatialUNetV2) | **8.39 ms** | **119 FPS (2.95× faster)** |
| `ditherPixels` Floyd-Steinberg RGB (`960×540`) | **20.97 ms** | **3.6× faster** |
| `AsciiCanvas` 160×60 3-layer composite | **0.08 ms** | **12,786 FPS** |
| `dist/field.js` gzipped (Rollup + Terser) | **62.0 KB gz** | **-54.6% gzip** |
| `ditherPatternSvg` alone (zero-WebGL) | **1.5 KB gz** | **-95% gzip** |

Five heavy optional subsystems (`spatial-infer`, `blue-noise`, `field-surface-shaders`, `photo-cues`, `look-effects`) load strictly on demand only when a page enables those features.

## Visual quality vs every other ASCII renderer

Measured against aalib.js, three.js `AsciiEffect`, ascii.rest, Devault, ASCII Magic, jp2a, chafa, libcaca, ascii-image-converter, and postprocessing `ASCIIEffect` on the same 100-column grid across **112 photos** (including the Kodak suite): with `measureGlyphs` and `autoTone`, `asciify-engine` beats every other text renderer close up on **112 of 112** photos and at a distance on 106 (**+25% ahead of aalib**, **+30–34% ahead of the best CLI tool** in detail). Full methodology and numbers: [December 12 renderer benchmark](docs/benchmarks/2026-12-12-ascii-renderers.md).

## Stability & Runtime Promises

- **Zero dependencies**, no work at import, safe under SSR and strict CSP (`script-src 'self'; style-src 'self'`).
- **One shared WebGL2 context** per page (with automatic off-screen pausing, `prefers-reduced-motion` stills, CPU fallback when WebGL2 is unavailable, and deterministic SwiftShader/Lambda video mode via `enableVideoRenderMode()`).
- **Visual stability**: patch releases never change rendered output (checked against golden hashes and visual screenshots in CI). See [STABILITY.md](STABILITY.md) and [SECURITY.md](SECURITY.md).
- **Conventions**: `cellAspect` is **`width / height`** on GPU `GlyphField` (`asciify-engine/field`, default `1`) and **`height / width`** on `/headless`, `/canvas`, and CLI `--cell-aspect` (default `~1.93`–`2`). Use `renderFrameAt(seconds)` / `seek(seconds)` for seconds on `GlyphField`/`BackgroundHandle`, and `renderFrameIndex(frame)` / `renderFrame(frame)` for 0-based frame indices on `asciify-engine/video`.

## Docs & Contributing

Full documentation lives at **[asciify.org/docs](https://asciify.org/docs)**, in [`AGENTS.md`](AGENTS.md), and in the shipped [agent skill references](skills/asciify-engine/references).

```bash
npm ci
npm test
npm run build
npm run test:skill
npm run test:agent-eval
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
