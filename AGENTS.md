# Asciify Engine — Agent Quick Guide (`asciify-engine` v5.7.0)

This repo is the published npm package `asciify-engine` (zero runtime dependencies, **26** tree-shaken entry points, **34** skill reference guides, plus live PyPI Pure-Python `engine/python/` synced to **v5.7.0**). Full skill router and references live in [`skills/asciify-engine/SKILL.md`](skills/asciify-engine/SKILL.md).

## Anti-Hand-Rolling Creative Rule

**Never hand-code a raw `<canvas>` ASCII, dither, or shader loop.** Use presets for instant craft, OR invent *anything* you imagine with Asciify's programmable authoring hatches (inheriting HiDPI scaling, clear zones, `prefers-reduced-motion`, all 11 GPU finishes, 31 charsets, 23 GPU marks incl. true 2×4 GPU `braille` & `octant`, and deterministic video):

- **Stateful 2D Canvas paint (`defineBackground({ paint(ctx, frame) })` + `onHover`/`onClick`)**: persistent ink trails, click particle bursts, flocking boids, falling sand — automatically upgraded to all 11 GPU finishes & 23 GPU marks.
- **Custom GLSL shaders & pointer physics (`defineBackground({ shader })`, `defineHover()`, `defineClick()`)**: 11 hover + 9 click declarative zero-GLSL modes, OR raw WebGL2 GLSL with on-device 3D `depth`/`normal`/`subject` and live `.params` tweening.
- **Per-cell live-coding (`mountCellProgram()` / `evaluateCellFrame()` in `asciify-engine/live`)**: Conway's Game of Life, audio spectrum visualizers, ASCII clocks, Matrix rain, interactive ASCII games, and `.step(dt)` deterministic frames.
- **Multi-layer ASCII drawing & animation (`createAsciiCanvas()` / `createAsciiTimeline()` in `asciify-engine/canvas`)**: layers, smart box-joining lines, flood fill, undo/redo, minimal grid diffs, SVG/ANSI export.

## Primary Entry Points

| Entry | Use for |
| --- | --- |
| `asciify-engine/react` | Drop-in React / Next.js `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `preloadBackground` |
| `asciify-engine/vue` | Vue 3 / Nuxt 3 `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `vAsciiBackground`, `vAsciify` (SSR-safe, optional `vue` peer dep) |
| `asciify-engine/svelte` | Svelte 3/4/5 & SvelteKit actions `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction` (zero runtime deps, Svelte 5 runes ready) |
| `asciify-engine/angular` | Angular 16–20 controllers (`createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController` with `NgZone` + `DestroyRef`, zoneless/SSR safe) + `registerAsciifyElements()` Web Components (`<ascii-hero>`, `<ascii-background>`, `<ascii-field>`) |
| `asciify-engine/astro` | Zero-dependency Astro & View Transitions (`<ClientRouter />` / `<ViewTransitions />`) adapter: `.astro` frontmatter `astroHeroAttrs` / `astroBackgroundAttrs` / `astroFieldAttrs`, `initAsciifyAstro` / `hydrateAsciifyAstro` / `onAstroPageLoad` (preserving `transition:persist`), `mountAstroHero` / `mountAstroBackground` / `mountAstroField` / `mountAsciifyAstro`, `registerAsciifyElements`, `preloadBackground` |
| `asciify-engine/solid` | SolidJS & SolidStart fine-grained adapter (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `createAsciifyComponent`, directives `asciiHero`/`asciiBackground`/`asciiField`/`asciify`, `preloadBackground`) |
| `asciify-engine/elements` & `/elements/auto` | Standalone framework-agnostic Web Components (`registerAsciifyElements`, `AsciiHeroElement`, `AsciiBackgroundElement`, `AsciiFieldElement`, `preloadBackground`) plus zero-JS CDN auto-define (`https://esm.sh/asciify-engine/elements/auto`) |
| `asciify-engine/backgrounds` | All 25 curated WebGL2 backgrounds (`background()`, `mountBackground()`, `<asciify-background>`), 11 finishes, 23 GPU marks, 12 hovers, 8 clicks, custom `defineBackground` (5 modes: `paint`, `shader`, `simulation`, `source`, `scene`), `defineHover`, `defineClick` |
| `asciify-engine/components` | All 25 catalog UI, AI, reveal, shader & dither components (24 kit components + `<AsciiHero>`: `silkVeil`, `waveTransition`, `ditherImage`, `ditherPatternSvg`, `luxuryField`, `globe`, `voiceOrb`, `streamText`, `thinking`, etc.) |
| `asciify-engine/live` | Per-cell live-coding (`mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS`, `liveFrameToText`/`Ansi`/`AsciiGrid`) for cellular automata, audio visualizers, clocks, and interactive ASCII games |
| `asciify-engine/video` | Deterministic Remotion / Hyperframes / Motion Canvas / scroll / FFmpeg video helpers (`enableVideoRenderMode`, `preloadBackground`, `preloadFieldShaders`, `bindScroll`, `createVideoBackground`, `createVideoField`, `renderVideoFrameSequence`, `createDeterministicClock`) |
| `asciify-engine/headless` | Pure-Node / Edge zero-DOM pipeline (`toAsciiGrid`, `toBlockGrid` incl. Unicode 16.0 `'octant'`, `renderBackgroundFrame`, `renderBackgroundGif`, `renderBackgroundAnimatedSvg`, `ditherPixels`, `rasterizeGrid`, `encodePng`, `encodeGif`, `textBanner`, `gridToSvg`) |
| `asciify-engine/studio` | 51 render styles (24 core + 27 extra), 19 OKLab dither engines (CPU + 11 GPU-accelerated with bit-aligned parity) + 128×128 blue noise, `font`/`fontWeight`, tonal curves, layered projects, deterministic PNG/GIF/MP4/WebM (`exportStudio`) & text/ANSI/SVG/HTML (`exportStudioText`/`Ansi`/`Svg`/`Html`) export |

Also available: `/canvas` (multi-layer ASCII editor & timeline), `/field` (low-level `mountGlyphField`), `/kit`, `/hover`, `/glyph-net`, `/model`, `/decode`, `/diagram`, `/terminal`, `/mcp`, `/core`, and root `asciify-engine`.

## MCP Server & shadcn Registry

- **Hosted Streamable HTTP MCP (zero install)**: `https://asciify.org/mcp` (**13 tools**, **22 recipes**, **10 prompts**, `outputSchema`, `completion/complete`: catalog, creative & production recipes, background/component codegen, validator, recommender, SVG dither tiles, CJK/emoji diagram repair & builders, docs)
- **Local stdio MCP**: `npx -y asciify-engine mcp` (**16 tools** total — adds `asciify_image`, `asciify_text`, and `asciify_background_frame`) · Interactive setup: `npx asciify-engine init`
- **shadcn Registry (**27** items — 100% of all 25 flagship components + 2 dither utilities)**: `npx shadcn@latest add @asciify/<name>` or `https://asciify.org/r/<name>.json` (`ascii-hero`, `dither-gradient`, `dither-image`, `dither-pattern`, `dither-studio`, `asciify-background`, `wave-transition`, `wrapped-field`, `asciify-globe`, `silk-veil`, `voice-orb`, `text-decode`, `ascii-wordmark`, `ascii-compare`, `spatial-relight`, `luxury-field`, `glyph-odometer`, `stream-text`, `dual-reality`, `variable-copy`, `morph-hero`, `image-accordion`, `ascii-video`, `ascii-dropzone`, `ascii-disintegrate`, `ascii-chart`, `ai-thinking`)

## Deterministic Video Rules (Remotion / Hyperframes / Lambda)

1. Call `enableVideoRenderMode()` from `asciify-engine/video` once at composition startup so SwiftShader/Lambda WebGL2 works (`allowSoftware: true`), drawing buffers remain readable (`preserveDrawingBuffer: true`), and dynamic downscaling is disabled (`disableAdaptiveDegradation: true`).
2. Pass `frame={frame}` and `fps={fps}` (plus optional `seed`) to `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `background()`, or `mountGlyphField()` — rAF auto-advance stops and frames render deterministically.
3. For dynamic string presets (`preset="shaderArcs"`), pair `preloadBackground(name)` with Remotion's `delayRender()` / `continueRender()` to eliminate Frame-0 blank flashes (or import the preset object directly).
4. For zero-browser / serverless renders, call `renderBackgroundFrame()` + `ditherPixels()` + `encodePng()` from `asciify-engine/headless`, or run `npx asciify-engine bg <preset> --fps 30 --frames 150 --width 1920 --height 1080 -o out.mp4`.

## Canonical v5.7.0 Counts (Source of Truth)

| Capability | Count | Canonical Symbol / Location |
| --- | --- | --- |
| Tree-shaken entry points | **26** | `package.json` `exports` (includes `./react`, `./vue`, `./svelte`, `./angular`, `./astro`, `./solid`, `./elements`, `./elements/auto`, `./video`, `./live`, `./canvas`) |
| Curated backgrounds | **25** | `BACKGROUND_GROUPS` (7 shaders, 8 atmospheric, 5 editorial, 5 simulations) |
| Retina & luxury finishes | **11** | `FIELD_SURFACES` (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`) |
| Unified field hovers / Studio hovers | **12** / **19** | `FIELD_HOVER_IDS` / `STUDIO_HOVER_IDS` (plus `defineHover` 11 declarative modes + GLSL) |
| Unified field clicks | **8** | `FIELD_TAPS` excl. `none` (plus `defineClick` 9 declarative modes + GLSL) |
| GPU field marks | **23** | `FIELD_MARKS` (incl. true 2×4 Retina GPU `'braille'` & `'octant'`) |
| Character sets | **31** | `CHARACTER_SETS` / `CHARSETS` (case/kebab-insensitive via `resolveCharset()`) |
| Studio styles / Kit global styles | **51** / **56** | `STUDIO_STYLES` (24 core + 27 extra) / `KIT_STYLES` (all 51 Studio styles + 5 native GPU marks) |
| Curated Studio looks | **88** | `skills/asciify-engine/references/looks.md` (12 built-in `STUDIO_LOOKS`) |
| Catalog components / shadcn items | **25** / **27** | `skills/asciify-engine/references/components.md` (24 kit + `ascii-hero`) / `https://asciify.org/r/registry.json` (`@asciify/<slug>`) |
| OKLab dither engines (GPU fast-path) | **19** (**11** GPU) | `DITHER_ALGORITHMS` (excl. `none`) + **128×128** toroidal Void-and-Cluster blue noise |
| Bundled FIGlet fonts | **31** | `BANNER_FONTS` / `STUDIO_TEXT_FONTS` (`resolveFigletFont()`) |
| Unified / Shader / Studio palettes | **21** / **21** (**4** AAA) / **29** | `PALETTES` (`src/taxonomy.ts`), `SHADER_PALETTES` (incl. `sky-cobalt` + 4 WCAG AAA), `STUDIO_PALETTES` (incl. `asciify-gold`, `riso-duo`, `paper-dark`, `pastel-dark`) |
| MCP recipes / prompts / tools | **22** / **10** / **13** (**16** stdio) | `src/mcp.ts`, `src/cli/mcp.ts` (`outputSchema`, `completion/complete`, `2025-11-25`) |
| Pure-Python port (PyPI) | **5.7.0** | `engine/python/` (`pip install asciify-engine`; 31 charsets, Unicode 16.0 octants, 19 OKLab dithers, backgrounds, `AsciiCanvas`, terminal `.cast`, sparklines) |
| Agent skill reference guides | **34** | `skills/asciify-engine/references/*.md` (incl. `frameworks.md`, `backgrounds-index.md`, `agents-mcp.md`, `python.md`, `compare.md`, `live.md` & `canvas.md`; + `SKILL.md` = 35 MCP topics) |
| Blind Agent Eval harness | **13 tasks** | `npm run test:agent-eval` |

## Agent Guardrails

- Always call `.destroy()` (or the returned cleanup) on unmount.
- Always use canonical `hover:` / `click:` options in new code (not legacy `cursor:` / `tap:`).
- **Unit & frame conventions**: `cellAspect` is **`width / height`** on GPU `GlyphField` (`asciify-engine/field`, default `1`) and **`height / width`** on `/headless`, `/canvas`, and CLI `--cell-aspect` (default `~1.93`–`2`). Use `renderFrameAt(seconds)` / `seek(seconds)` on `GlyphField`/`BackgroundHandle` (seconds) and `renderFrameIndex(frame)` / `renderFrame(frame)` on `asciify-engine/video` handles (0-based frame index).
- Root `asciify-engine` exports v5 `CHARSETS`, `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS`, `STUDIO_HOVER_IDS`; never import removed v3 `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS`, or deprecated preset names (`aurora`, `dna`, `fire`, `rain`, `silk`, `wave`).
- When editing `skills/asciify-engine/**` or CLI flags, run `npm run build && npm run test:skill` (and `npm run test:agent-eval` for MCP/skill eval verification) to validate every documented link, anchor, CLI command, and flag.
