# Benchmark & Comparison (`asciify-engine` v5.7.0)

How `asciify-engine` compares against `aalib.js`, `three.js` `AsciiEffect`, `chafa`, `jp2a`, `libcaca`, `figlet`, and `dither-js` on visual accuracy, CPU/GPU throughput, bundle size, and platform reach.

## Headline Measured Benchmarks

Every measurement below is reproducible locally via `npm run bench` (`scripts/benchmark-all.mjs`) and `node scripts/bundle-cost.mjs` on Apple M4 Pro / Node 25 with zero external dependencies:

| Metric | `asciify-engine` v5.7.0 | Baseline / Notes |
| --- | --- | --- |
| **Photo SSIM detail benchmark** | **112 of 112 photos** #1 close-up (106/112 at distance) | **+25%** SSIM detail ahead of `aalib.js`; **+30–34%** ahead of the best CLI renderers (`jp2a`, `chafa` ASCII, `libcaca`, `ascii-image-converter`) on the Kodak + 112-photo suite at 100 columns |
| **1080p CPU shape-matching (`toAsciiGrid`)** | **4.31 ms** (232 FPS · 481 MP/s) | Pure JS/TS, zero native addons, 15-feature directional stroke matcher |
| **1080p CPU tone mode (`toAsciiGrid`)** | **3.00 ms** (334 FPS · 692 MP/s) | Deterministic across Node, Deno, Bun, Edge, Browser & Python |
| **GPU WebGL2 glyph field** | **~0.2 ms** / frame | Single shared WebGL2 context per page, 120 FPS Retina |
| **Multi-layer `AsciiCanvas` (160×60, 3 layers)** | **0.08 ms** (12,786 FPS) | Auto-joining box lines, flood fill, undo/redo, minimal diffs |
| **Core WebGL2 field bundle (`dist/field.js`)** | **62.0 KB gz** | 26 tree-shaken entry points; 5 heavy optional subsystems lazy-split |
| **Zero-WebGL SVG dither (`ditherPatternSvg`)** | **1.5 KB gz** | Zero GPU contexts, SSR-safe |
| **React wrapper (`dist/react.js`)** | **2.0 KB gz** | MIT license, **0** runtime dependencies |

## Feature Matrix vs Alternatives

| Capability | `asciify-engine` | `aalib.js` | `three.js` `AsciiEffect` | `chafa` | `jp2a` | `libcaca` | `figlet` | `dither-js` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Directional shape-matched ASCII** | 15-feature + `glyphNet` | 4-quadrant | Brightness only | Symbol search | Brightness | Block/dither | Text banners only | — |
| **Unicode 16.0 2×4 Octants** | CPU + GPU + Python | — | — | CPU (C) | — | — | — | — |
| **19 OKLab dither engines + 128×128 blue noise** | CPU + 11 GPU + Python | — | — | Limited | — | Ordered | — | RGB Bayer/FS only |
| **WebGL2 shader backgrounds & 11 optical finishes** | 25 presets + custom GLSL/2D | — | — | — | — | — | — | — |
| **Interactive hover/click physics & 3D relight** | 12 hovers, 8 clicks, int8 depth | — | — | — | — | — | — | — |
| **Native framework adapters** | React, Vue, Svelte, Angular, Astro, Solid, Elements | — | Three.js only | — | — | — | — | — |
| **Deterministic Remotion / FFmpeg video** | `/video` + pure-Node `bg` | — | — | — | — | — | — | — |
| **FIGlet banners + CJK diagram repair** | 31 bundled fonts + `fixDiagram` | — | — | — | — | — | Banners only | — |
| **Browser + Node/Edge + CLI + Python + MCP** | All 5 (MIT, 0 deps) | Browser/Node | Browser | C CLI | C CLI | C lib/CLI | JS | Browser |

## Honest Guidance — When to Use Each

- **Use `asciify-engine`** whenever you need browser UI, interactive WebGL2 shaders/backgrounds, framework components (React/Next.js, Vue, Svelte, Angular, Astro, Solid, Web Components), 19-engine perceptual OKLab dithering, highest-fidelity text/SVG/HTML ASCII from photos/GIFs/videos/3D models, deterministic Remotion/Hyperframes video, pure-Node/Edge/Python parity, CJK diagram repair, or MCP agent tooling — with zero runtime dependencies and MIT licensing.
- **Use `chafa`** if you specifically need native C Sixel, Kitty graphics protocol, or iTerm2 inline binary pixel protocols inside a local Linux/macOS terminal emulator.
- **Use `figlet`** only if you need obscure community `.flf` fonts beyond the 31 popular FIGlet fonts bundled in `asciify-engine`.

## Reproducing Locally

```bash
npm run bench                # CPU/neural/dither/canvas throughput suite
node scripts/bundle-cost.mjs # Rollup + Terser per-export gzip budget
```

Full methodology and photo-by-photo scores live in `docs/benchmarks/2026-12-12-ascii-renderers.md` and `docs/benchmarks/2026-12-21-v5.2-performance.md` inside the `asciify-engine` repository. See also [performance.md](performance.md).
