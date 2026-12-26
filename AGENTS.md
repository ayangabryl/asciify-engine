# Asciify Engine — Agent Quick Guide (`asciify-engine` v5.3)

This repo is the published npm package `asciify-engine` (zero runtime dependencies, 19 tree-shaken entry points). Full skill router and references live in [`skills/asciify-engine/SKILL.md`](skills/asciify-engine/SKILL.md).

## 6 Primary Entry Points

| Entry | Use for |
| --- | --- |
| `asciify-engine/react` | Drop-in `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `preloadBackground` |
| `asciify-engine/backgrounds` | All 25 curated WebGL2 backgrounds (`background()`, `mountBackground()`, `<asciify-background>`), 11 finishes, 12 hovers, 8 clicks, custom `defineBackground`/`defineHover`/`defineClick` |
| `asciify-engine/components` | All 24 flagship UI, AI, reveal, shader & dither components (`silkVeil`, `waveTransition`, `ditherImage`, `ditherPatternSvg`, `luxuryField`, `globe`, `voiceOrb`, `streamText`, `thinking`, etc.) |
| `asciify-engine/video` | Deterministic Remotion / Hyperframes / Motion Canvas / FFmpeg video helpers (`enableVideoRenderMode`, `preloadBackground`, `createVideoBackground`, `createVideoField`, `renderVideoFrameSequence`, `createDeterministicClock`) |
| `asciify-engine/headless` | Pure-Node / Edge zero-DOM pipeline (`toAsciiGrid`, `toBlockGrid` incl. Unicode 16.0 `'octant'`, `renderBackgroundFrame`, `ditherPixels`, `rasterizeGrid`, `encodePng`, `encodeGif`, `textBanner`, `gridToSvg`) |
| `asciify-engine/studio` | 51 render styles, 19 OKLab dither engines (CPU + 11 GPU-accelerated with bit-aligned parity), tonal curves, layered projects, deterministic PNG/GIF/MP4/WebM export |

Also available: `/canvas` (multi-layer ASCII editor & timeline), `/field` (low-level `mountGlyphField`), `/kit`, `/hover`, `/glyph-net`, `/model`, `/decode`, `/diagram`, `/terminal`, `/live`, `/mcp`, `/core`, and root `asciify-engine`.

## MCP Server & shadcn Registry

- **Hosted Streamable HTTP MCP (zero install)**: `https://asciify.org/mcp` (10 tools: catalog, recipes, background codegen, SVG dither tiles, CJK/emoji diagram repair & builders, docs)
- **Local stdio MCP**: `npx -y asciify-engine mcp` (adds `asciify_image` and `asciify_text` for local image/GIF/video/3D/FIGlet conversion)
- **shadcn Registry**: `npx shadcn@latest add https://asciify.org/r/<name>.json` (`asciify-background`, `asciify-globe`, `dither-gradient`, `dither-image`, `dither-pattern`, `dither-studio`, `silk-veil`, `wave-transition`, `wrapped-field`)

## Deterministic Video Rules (Remotion / Hyperframes / Lambda)

1. Call `enableVideoRenderMode()` from `asciify-engine/video` once at composition startup so SwiftShader/Lambda WebGL2 works (`allowSoftware: true`), drawing buffers remain readable (`preserveDrawingBuffer: true`), and dynamic downscaling is disabled (`disableAdaptiveDegradation: true`).
2. Pass `frame={frame}` and `fps={fps}` (plus optional `seed`) to `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `background()`, or `mountGlyphField()` — rAF auto-advance stops and frames render deterministically.
3. For dynamic string presets (`preset="shaderArcs"`), pair `preloadBackground(name)` with Remotion's `delayRender()` / `continueRender()` to eliminate Frame-0 blank flashes (or import the preset object directly).
4. For zero-browser / serverless renders, call `renderBackgroundFrame()` + `ditherPixels()` + `encodePng()` from `asciify-engine/headless`, or run `npx asciify-engine bg <preset> --fps 30 --frames 150 --width 1920 --height 1080 -o out.mp4`.

## Canonical v5.3 Counts (Source of Truth)

| Capability | Count | Canonical Symbol / Location |
| --- | --- | --- |
| Tree-shaken entry points | **19** | `package.json` `exports` (includes `./video`) |
| Curated backgrounds | **25** | `BACKGROUND_GROUPS` (7 shaders, 8 atmospheric, 5 editorial, 5 simulations) |
| Retina & luxury finishes | **11** | `FIELD_SURFACES` (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`) |
| Unified field hovers / Studio hovers | **12** / **19** | `FIELD_HOVER_IDS` / `STUDIO_HOVER_IDS` |
| Unified field clicks / taps | **8** | `FIELD_TAPS` (excl. `none`) |
| GPU field marks | **21** | `FIELD_MARKS` |
| Character sets | **31** | `CHARACTER_SETS` / `CHARSETS` (`resolveCharset()`) |
| Studio render styles | **51** | `STUDIO_STYLES` |
| Curated Studio looks | **88** | `skills/asciify-engine/references/looks.md` |
| Flagship components / shadcn items | **24** / **9** | `skills/asciify-engine/references/components.md` / `https://asciify.org/r/registry.json` |
| OKLab dither engines (GPU fast-path) | **19** (**11** GPU) | `DITHER_ALGORITHMS` (excl. `none`) |
| Bundled FIGlet fonts | **31** | `BANNER_FONTS` / `STUDIO_TEXT_FONTS` (`resolveFigletFont()`) |
| Shader palettes (WCAG AAA) | **20** (**4** AAA) | `SHADER_PALETTES` |

## Agent Guardrails

- Always call `.destroy()` (or the returned cleanup) on unmount.
- Root `asciify-engine` exports v5 `CHARSETS`, `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS`, `STUDIO_HOVER_IDS`; never import removed v3 `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS`, or deprecated preset names (`aurora`, `dna`, `fire`, `rain`, `wave`).
- When editing `skills/asciify-engine/**` or CLI flags, run `npm run build && npm run test:skill` to validate every documented link, anchor, CLI command, and flag.
