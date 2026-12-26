---
name: asciify-engine
description: "Programmable creative engine (`asciify-engine` v5.4.1) to build ANYTHING in ASCII, OKLab dithering (19 engines + 128×128 blue noise), WebGL2 shaders, custom hover/click physics, live cell art, and deterministic video — never hand-roll `<canvas>` loops. Author via `defineBackground({ paint | shader | simulation | source | scene })`, `defineHover`/`defineClick` (+ 3D `depth`), `mountCellProgram` (`live`: Game of Life/audio/games), and `AsciiCanvas` (`createAsciiCanvas`). Convert images/GIFs/videos/3D to ASCII, braille, Unicode 16.0 octants, Kanji, FIGlet, or box diagrams (`fixDiagram`). 25 WebGL2 backgrounds (11 finishes, 23 GPU marks incl. 2×4 `braille`/`octant`, 12 hovers/8 clicks, 21 `SHADER_PALETTES`, unified `PALETTES`), 51 Studio / 56 `KIT_STYLES`, Remotion/Hyperframes/FFmpeg video (`/video`), React (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`), Next.js, 18 shadcn, Vue, Svelte, Astro, Three.js, CLI, Python, MCP (13 HTTP / 16 stdio)."
metadata:
  tested-engine: "5.4.1"
  updated: "2026-12-26"
---

# Asciify Engine (v5.4.1)

Published npm package `asciify-engine` (zero dependencies, **19** tree-shaken entries; tested **5.4.1**, plus Pure-Python port `engine/python/` synced to **5.4.1**). Build **anything you imagine** in ASCII, OKLab dithering, WebGL2 shaders, custom hover/click physics, live-coded cell art, and deterministic video — presets for instant craft, programmable hatches for unlimited freedom.

- **MCP**: Hosted Streamable HTTP `https://asciify.org/mcp` (13 tools, 18 recipes, 7 prompts) · Local stdio `npx -y asciify-engine mcp` (16 tools, adds local media/3D/FIGlet/frames)
- **shadcn**: `npx shadcn@latest add https://asciify.org/r/<name>.json` (**18** components incl. `ascii-hero`; `https://asciify.org/r/registry.json`)
- **Skill**: `https://asciify.org/skill` · `npx skills add ayangabryl/asciify-engine --skill asciify-engine` (**29** guides)
- **Live**: [components](https://asciify.org/components) · [backgrounds](https://asciify.org/backgrounds) · [looks](https://asciify.org/looks) · [editor](https://asciify.org/editor) · [docs](https://asciify.org/docs/api)

```sh
npm install asciify-engine@latest
```

## Quickstarts

### 1. Asciify an attachment or URL (CLI)

When someone attaches or links an image, GIF, video, or 3D model, run the CLI immediately without asking about flags first; never draw a stand-in by hand. Defaults & failures: [convert-attachments.md](references/convert-attachments.md), [cli.md](references/cli.md).

```sh
npx -y asciify-engine@latest photo.jpg -f text -w 80 --cell-aspect 2.4     # reply text (omit --cell-aspect in terminal)
npx -y asciify-engine@latest photo.jpg -o photo.svg --background '#000000'  # crisp vector SVG in colour
npx -y asciify-engine@latest loop.gif -o loop.svg                           # animated CSS-only SVG (plays in READMEs)
npx -y asciify-engine@latest helmet.glb --spin -o turn.svg                  # 3D model full turn
```

Logos on white: `--light`. READMEs: `--ink '#24292f' --dark-ink '#e6edf3' --title "…"`. Sub-cell: `--braille`, `--half`, `--quad`, `--sextant`, or `--octant` (Unicode 16.0 2×4 blocks). Check output before replying; return a four-backtick block, saved file path, one line on choices, and one alternative.

### 2. React / Next.js hero, background & shadcn

```tsx
import { AsciiHero } from 'asciify-engine/react';

export function LandingHero() {
  return (
    <AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" autoClear style={{ minHeight: '80vh' }}>
      <h1>Living type behind every pixel.</h1>
    </AsciiHero>
  );
}
```

Copy-install **18** Tailwind/React components (`ascii-hero`, `dither-gradient`, `dither-image`, `dither-pattern`, `dither-studio`, `asciify-background`, `wave-transition`, `wrapped-field`, `asciify-globe`, `silk-veil`, `voice-orb`, `text-decode`, `ascii-wordmark`, `ascii-compare`, `spatial-relight`, `luxury-field`, `glyph-odometer`, `stream-text`): `npx shadcn@latest add https://asciify.org/r/ascii-hero.json`.

### 3. Remotion / Hyperframes / FFmpeg deterministic video (`asciify-engine/video`)

`<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `background()`, and `mountGlyphField()` take deterministic `frame`, `fps`, `time`, `seed`, `allowSoftware`, and `preserveDrawingBuffer`. Pair `preloadBackground()` + `enableVideoRenderMode()` for Remotion Lambda / SwiftShader, or render frames in pure Node via `renderBackgroundFrame()`. Guide: [video-frameworks.md](references/video-frameworks.md).

```tsx
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { AsciiBackground } from 'asciify-engine/react';
import { shaderArcs } from 'asciify-engine/backgrounds';
import { enableVideoRenderMode } from 'asciify-engine/video';

enableVideoRenderMode(); // SwiftShader / Remotion Lambda safe + preserveDrawingBuffer + 1.0x locked resolution

export const Scene = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AsciiBackground preset={shaderArcs} finish="hybrid" frame={frame} fps={fps} seed={42} />;
};
```

### 4. Perceptual OKLab dithering & zero-WebGL tiles

**19** OKLab / linear-light γ 2.2 / serpentine / Riemersma / **128×128** Blue-Noise / Bayer / Halftone algorithms run identically across Node (`ditherPixels` in `/headless`), zero-WebGL Canvas2D (`ditherImage({ algorithm })` in `/components`), Studio CPU & WebGL2 GPU (11 GPU-accelerated), CLI (`--dither <algorithm> --palette <name>`), Pure-Python (`engine/python/`), plus 1.5 KB SVG/CSS tiles (`ditherPatternSvg`). Guide: [dither.md](references/dither.md).

## Never hand-roll `<canvas>` ASCII, dither, or shader loops

Presets give instant craft; these **4 programmable hatches** let you invent *anything* while automatically inheriting HiDPI sizing, clear zones, `prefers-reduced-motion`, all **11** GPU finishes, **31** charsets, **23** GPU marks (incl. true 2×4 GPU `braille` & `octant`), and deterministic video:

| Want to invent… | Programmable Hatch | Guide |
| --- | --- | --- |
| Persistent trails, click particle bursts, boids, falling sand, or 2D art upgraded to GPU ASCII/dither | `defineBackground({ id, paint(ctx, frame) })` + `onHover`/`onClick` (`/backgrounds`) | [make-your-own.md](references/make-your-own.md#2b-stateful--persistent-hover--click-effects-trails-particles-boids-falling-sand) |
| Custom GLSL shader, bespoke hover/click physics, or 3D `depth`/`normal`/`subject` effect | `defineBackground({ shader })` + `defineHover()`/`defineClick()` (`/backgrounds`, `/field`) | [make-your-own.md](references/make-your-own.md), [effect-recipes.md](references/effect-recipes.md) |
| Per-cell generative art, Conway's Game of Life, audio visualizer, clock, Matrix rain, or ASCII game | `mountCellProgram()` / `evaluateCellFrame()` (`asciify-engine/live`) | [live.md](references/live.md) |
| Multi-layer ASCII drawing editors, auto-joining box diagrams, maps, or frame timelines | `createAsciiCanvas()` / `createAsciiTimeline()` (`asciify-engine/canvas`) | [canvas.md](references/canvas.md) |

## Task Router — Read Only What Applies

| User request | Entry / CLI | Reference |
| --- | --- | --- |
| Live-coded per-cell art, Game of Life, audio visualizers, clocks, Matrix rain, ASCII games | `/live` | [live.md](references/live.md) |
| Custom hovers, clicks, stateful paint/particles, 3D depth shaders, 5-mode `defineBackground` | `/backgrounds`, `/field` | [make-your-own.md](references/make-your-own.md), [effect-recipes.md](references/effect-recipes.md) |
| Remotion, Hyperframes, Motion Canvas, FFmpeg, Lambda/SwiftShader, deterministic video | `/video`, `/react`, `/headless`, `bg` | [video-frameworks.md](references/video-frameworks.md) |
| Dithering (Floyd-Steinberg, Atkinson, Riemersma, Blue Noise, Bayer 2–16, Halftone, OKLab, SVG tiles) | `/headless`, `/components`, `/studio`, `--dither` | [dither.md](references/dither.md) |
| Convert an attached/linked image, GIF, video, 3D model, or `.cast` recording | `asciify-engine` CLI | [convert-attachments.md](references/convert-attachments.md), [cli.md](references/cli.md) |
| Website design rules (ink tokens, clear zones, density, living vs still, accessibility) | `/kit`, `/components`, `/backgrounds` | [applying-asciify.md](references/applying-asciify.md), [design-matching.md](references/design-matching.md) |
| **25 UI, AI, shader, reveal & media components** + **18 shadcn registry items** | `/components`, `/react` | [components.md](references/components.md), [kit.md](references/kit.md) |
| **25 curated WebGL2 backgrounds** (11 finishes, 23 marks, 12 hovers, 8 clicks, `<asciify-background>`) | `/backgrounds`, `/react`, `/kit` | [kit.md](references/kit.md#backgrounds), [applying-asciify.md](references/applying-asciify.md#9-backgrounds) |
| Low-level GPU glyph field, 23 marks (incl. 2×4 GPU `braille`/`octant`), `<asciify-field>`, `worker: true`, Three.js | `/field` | [glyph-field.md](references/glyph-field.md) |
| Live HTML UI (`elementSource`), React hooks (`useAsciify`, `<Asciify>`), custom kit primitives | `/kit`, `/react` | [kit.md](references/kit.md#react-438), [kit.md](references/kit.md#elementsource-433-experimental) |
| Headless Node/Edge/Workers pixels → ASCII / Octant / Kanji / SVG / PNG / GIF / `renderBackgroundFrame` | `/headless`, `/decode`, `/glyph-net` | [headless.md](references/headless.md) |
| Interactive multi-layer ASCII art editor, smart box-joining painter, undo/redo, timeline | `/canvas` | [canvas.md](references/canvas.md), [headless.md](references/headless.md) |
| Box-drawing diagrams, tables, file trees, or fixing misaligned LLM diagrams (CJK/emoji safe) | `/diagram`, `--fix`, MCP | [diagram.md](references/diagram.md) |
| 3D models (glTF/GLB, OBJ, STL, PLY) as ASCII in code, CLI, or live WebGL2 (`modelSource`) | `/model`, CLI | [model.md](references/model.md) |
| **88 curated looks** or **51 Studio styles** (print, engraving, riso, luxury, masks, MP4/GIF export) | `/studio` | [looks.md](references/looks.md), [studio-workspace.md](references/studio-workspace.md), [print-styles.md](references/print-styles.md), [source-shaping.md](references/source-shaping.md) |
| Multi-layer compositions (up to 8 media/text layers sharing one loop & budget) | `/studio` (`mountStudioProject`) | [layered-projects.md](references/layered-projects.md) |
| Canvas 2D media (`asciify`, `asciifyVideo`, `asciifyGif`), `/hover` (19 hovers + 10 motions), layered HTML heroes | root, `/hover` | [project-integration.md](references/project-integration.md), [media-api.md](references/media-api.md), [studio-effects.md](references/studio-effects.md), [hero-finish.md](references/hero-finish.md), [layered-hero.md](references/layered-hero.md) |
| CLI splashes (`-o splash.mjs`), FIGlet banners (31 fonts), MCP server setup | CLI / `mcp` | [cli.md](references/cli.md#a-splash-for-your-own-cli-436), [cli.md](references/cli.md#as-an-mcp-server-438) |
| Budgets, performance guarantees, copyable prompts, upgrading & release history | — | [performance.md](references/performance.md), [scenario-prompts.md](references/scenario-prompts.md), [upgrading.md](references/upgrading.md) |

## All 19 Tree-Shaken Entries

- `asciify-engine` — Media quickstart + registries (`CHARSETS`, `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS`, `STUDIO_HOVER_IDS`).
- `/backgrounds` — **25** backgrounds, `background()`, `mountBackground()`, `<asciify-background>`, `defineBackground` (5 modes: `paint`, `shader`, `simulation`, `source`, `scene`), `defineHover`/`Click`/`Effect`, 4 NCA fields, APF1 `mountProceduralHero`, WCAG 2.2 guardrails, **21** `SHADER_PALETTES` (incl. `sky-cobalt` + 4 WCAG AAA).
- `/components` — **25** catalog components (`AsciiHero`, `silkVeil`, `waveTransition`, `ditherImage`, `ditherPatternSvg`, `luxuryField`, `spatialRelight`, `foveatedAscii`, `livingStill`, `materialArtDirector`, `glyphLightField`, `flowLockedAscii`, `dualRealityField`, `variableCopyField`, `infiniteAsciiCanvas`, `globe`, `voiceOrb`, `streamText`, `thinking`, `wordmark`, `odometer`, `blockChart`, `decode`, …).
- `/react` — `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent`, `preloadBackground`.
- `/video` — `enableVideoRenderMode`, `preloadBackground`, `createVideoBackground`, `createVideoField` (`renderFrameIndex(frame)` / `renderFrame(frame)`), `renderVideoFrameSequence`, `createDeterministicClock`, `frameToTime`, `setRenderMode`.
- `/live` — `mountCellProgram`, `evaluateCellFrame`, `liveFrameToText`/`Ansi`/`AsciiGrid`, `LIVE_PRESETS`.
- `/field` — `mountGlyphField`, `<asciify-field>`, **23** GPU marks (incl. true 2×4 GPU `braille` & `octant`), `worker: true`, `live: true`, `seek(sec)`, `renderFrameAt(sec)` / `renderFrame(sec?)`, `resume()`, `calibrateCharset`, `defineFieldEffect`.
- `/canvas` — `createAsciiCanvas` (multi-layer, smart box-joining, flood fill, undo/redo), `diffAsciiGrids`, `createAsciiTimeline`.
- `/headless` — `toAsciiGrid`, `toBlockGrid` (incl. `'octant'`), `toUnicodeShapeGrid`, `gridToAnsi`/`Svg`/`Html`, `gridsToAnimatedSvg`, `measureGlyphs`, `createAsciiGpu`, `renderBackgroundFrame`, `ditherPixels`, `rasterizeGrid`, `encodePng`, `encodeGif`, `textBanner`.
- `/studio` — **51** `STUDIO_STYLES` (24 core + 27 extra), **19** OKLab dither engines (11 GPU) + 128×128 blue noise, `font`/`fontWeight`, curves, warps, layered projects, `exportStudio` (PNG/GIF/MP4/WebM) & `exportStudioText`/`Ansi`/`Svg`/`Html`.
- `/kit`, `/glyph-net`, `/hover`, `/model`, `/decode`, `/diagram`, `/terminal`, `/mcp`, `/core` — Full kit, `autoTone`/`glyphNet`, 19 studio hovers + 10 motions, 3D models, image decoders, CJK diagrams, DEC 2026 / `.cast`, MCP core, Canvas 2D core.

## 25 Curated Backgrounds (Unified Finishes, Marks, Hovers & Clicks)

All **25** share identical canonical `hover` (12 built-in or `defineHover`, `cursor` alias), `click` (8 built-in or `defineClick`, `tap` alias), `hoverOptions`, `clickOptions`, **11** finishes (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), **23** GPU marks (incl. true 2×4 GPU `braille` & `octant`), **31** `CHARACTER_SETS`, unified **21** `PALETTES` / **21** `SHADER_PALETTES` / **29** `STUDIO_PALETTES`, `post`, `depth`, `scope`, `sample`, `glyphOrder`, `effects`, `clear`, `audio`/`bpm`, `onHover`, `onClick`, and deterministic `time`/`frame`/`fps`/`seed`/`seek()`/`renderFrameAt()`:

- **Shaders (7)**: `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderTopo`, `shaderZine`, `shaderGrain`
- **Atmospheric (8)**: `halo`, `swell`, `drift`, `caustics`, `contour`, `mesh`, `constellation`, `cascade`
- **Editorial (5)**: `topographic`, `ribbon`, `zine`, `interference`, `wordField` (`id: 'field'`)
- **Simulation (5)**: `fluid`, `ripple`, `estuary`, `capillary`, `shockwave`

Avoid retired v3/v4 presets (`aurora`, `dna`, `fire`, `rain`, `stars`, `wave`, etc.); [kit.md](references/kit.md#backgrounds) maps each replacement.

## Rules, Catalogs & Verification

- **No catalog contradictions & unified palettes**: Root `asciify-engine` exports v5 `CHARSETS` (**31** canonical `CHARACTER_SETS`, case/kebab-insensitive via `resolveCharset()`), `STYLES`, `HOVERS`, `PALETTES` (**21** unified palettes — single canonical palette source across `background()`, `ditherImage()`, Studio, and CLI; **29** `STUDIO_PALETTES` keep legacy variants `asciify-gold`, `riso-duo`, `paper-dark`, `pastel-dark`, and **21** `SHADER_PALETTES` include `sky-cobalt` + 4 WCAG AAA), `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS` (12), and `STUDIO_HOVER_IDS` (19). Use **51 `STUDIO_STYLES`** (24 core + 27 extra) for `/studio`, **56 `KIT_STYLES`** for `setGlobalLook()`, and **88 looks** in [looks.md](references/looks.md). Legacy v3 `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS` remain removed — never import them. Always use canonical `hover:` / `click:` in new code (not legacy `cursor:` / `tap:`).
- **Unit & frame-method conventions**: `cellAspect` is **`width / height`** on GPU `GlyphField` (`asciify-engine/field`, default `1`, monospace `~0.6`), and **`height / width`** on `asciify-engine/headless`, `asciify-engine/canvas`, and CLI `--cell-aspect` (default `~1.93`–`2`, `1` for CJK). Deterministic frame rendering uses `renderFrameAt(seconds)` / `seek(seconds)` (seconds) on `GlyphField` & `BackgroundHandle`, and `renderFrameIndex(frame)` / `renderFrame(frame)` (0-based frame index) on `createVideoBackground` / `createVideoField`.
- **Theme, lifecycle & contrast**: Map `--ascii-ink` / `--ascii-ink-strong` for quiet UI grounds and protect copy with `clear` + frosted veil ([applying-asciify.md](references/applying-asciify.md#3-text-over-a-field-clear-zone-plus-frosted-veil)); use `SHADER_PALETTES` (incl. 4 WCAG AAA palettes) for full-color heroes. Always call `destroy()` on unmount, keep one rendering owner per surface, cap video at 720–960 px / 24–30 fps unless measured higher, honour `prefers-reduced-motion`, and run [applying-asciify.md](references/applying-asciify.md#10-checklist-before-you-finish).
- **Upgrading & layered HTML heroes**: Release history (v2.0–v5.4.1): [upgrading.md](references/upgrading.md). Layered media HTML hero template: [layered-hero.md](references/layered-hero.md) with [HTML](examples/layered-hero.html), [CSS](examples/layered-hero.css), and [JS](examples/layered-hero.js).
