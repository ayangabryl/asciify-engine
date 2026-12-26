# Stability

What asciify-engine promises a project that depends on it, and how releases keep that promise.

## Versions

Releases follow [semantic versioning](https://semver.org):

- **Patch** (5.7.1): bug fixes, hardening, and performance only. No breaking changes, nothing removed, **and no change to how anything looks** (see below).
- **Minor** (5.7.0): new APIs and options, and deliberate visual changes, each listed in the changelog. Existing code keeps working.
- **Major** (6.0.0): removals and breaking changes, each with a migration note in `CHANGELOG.md` and the agent skill's `references/upgrading.md`.

The public API is everything exported from the package's **26** entry points (`asciify-engine`, `/backgrounds`, `/components`, `/react`, `/vue`, `/svelte`, `/angular`, `/astro`, `/solid`, `/elements`, `/elements/auto`, `/video`, `/canvas`, `/field`, `/core`, `/headless`, `/glyph-net`, `/model`, `/decode`, `/diagram`, `/terminal`, `/live`, `/hover`, `/studio`, `/kit`, `/mcp`) and documented in their type declarations. Exports marked `@internal` are not part of it and may change in any release.

### Experimental APIs

New APIs may ship marked **experimental** in their doc comment and in the changelog. An experimental API can change in a minor release, with a changelog note, until it is declared stable. Nothing is experimental by default; currently experimental:

| API | Since | Notes |
| --- | --- | --- |
| `defineFieldEffect` and `effects` on `/field` | 4.33.0 | The GLSL inputs and outputs may gain members; existing ones keep their meaning. |
| `asciify-engine/headless` | 4.33.0 | Output for a given input may improve in minor releases (see below). |
| `asciify-engine/model` | 4.33.0 | As `/headless`: the characters drawn for a given model and view may improve in minor releases. |
| `worker` on `/field` | 4.33.0 | Which options keep a field on the page instead of the worker may change. |
| `elementSource` on `/kit` | 4.33.0 | Follows the HTML-in-Canvas API, which is still changing in browsers. |
| `defineHover`, `defineBackground` with a `simulation`, and the `gravity`, `ripple` and `scatter` hovers | 4.34.0 | Built on field effects: their GLSL inputs and outputs may gain members, as above. |
| `draw` on kit components | 4.34.0 | The fields of the frame it receives may gain members; existing ones keep their meaning. |
| `flood` on `/kit` | 4.35.0 | Its timings and the `prism` palette may be tuned; `swap` and its options keep their meaning. |
| The command's modules (`-o splash.mjs`) and `--relief` | 4.36.0 | `reveal()`'s timing and the light `--relief` gives may be tuned; the module's exports (`art`, `colorsOf`, `splash`, `print`, `reveal`) keep their meaning. |
| `measureGlyphs` and `glyphs` on `/headless` | 4.38.0 | How a font is measured may be refined; the table's shape (95 × 15 coverage, 95 inks) keeps its meaning. |
| `asciify-engine mcp` | 4.38.0 | Tools may gain inputs; all 13 hosted HTTP and 16 local stdio tool names and their existing inputs keep their meaning. |
| The Studio extra styles (`STUDIO_EXTRA_STYLES`, 27 styles; 51 total `STUDIO_STYLES`, 56 `KIT_STYLES`) | 4.40.0 | How each draws may be tuned in minor releases; the style names keep their meaning. |
| `asciify-engine/diagram` | 4.39.0 | `fixDiagram` may line up more kinds of diagram; what it returns keeps its shape. Drawing options may gain values. |
| `asciify-engine/react` | 4.38.0 | `useAsciify`, `<Asciify>`, `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `createAsciifyComponent`, `createAsciifyBinding`, and `preloadBackground` keep their signatures; when options are sent may be refined. |
| `asciify-engine/canvas` | 5.2.0 | `createAsciiCanvas`, `createAsciiTimeline`, and `diffAsciiGrids` keep their API and JSON serialization schema; additional drawing primitives and blend modes may be added. |
| `defineHover`, `defineClick`, `defineEffect`, and 5-mode `defineBackground` | 5.2.0 | Declarative modes (11 hover, 9 click), 5 background modes (`scene`, `simulation`, `shader`, `paint`, `source`), and GLSL hooks keep their names and params; new modes may be added in minor releases. |
| `asciify-engine/video` | 5.3.0 | `enableVideoRenderMode`, `setRenderMode`, `preloadBackground`, `createVideoBackground`, `createVideoField`, `createDeterministicClock`, `frameToTime`, and `renderVideoFrameSequence` keep their signatures (`renderFrameIndex` takes a frame index; `GlyphField`/`BackgroundHandle` `renderFrameAt` takes seconds). |
| `asciify-engine/live` | 5.3.1 | `mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS`, and `liveFrameToText`/`Ansi`/`AsciiGrid` keep their signatures and deterministic stepping contract. |
| `asciify-engine/vue` | 5.5.0 | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `vAsciiBackground`, and `vAsciify` keep their signatures and SSR-safe lifecycle contract (`vue` is an optional peer dependency of this entry only). |
| `asciify-engine/svelte` | 5.5.0 | `asciiBackground`, `asciiHero`, `asciiField`, `asciify`, and `createAsciifyAction` keep their zero-dependency Svelte Action `{ update, destroy }` contract across Svelte 3/4/5 and SvelteKit. |
| `asciify-engine/angular` | 5.5.0 | `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController` (`NgZone` + `DestroyRef`, zoneless & SSR safe) and `registerAsciifyElements()` (`<ascii-background>`, `<ascii-hero>`, `<ascii-field>`) keep their signatures and attribute/property bindings. |
| `asciify-engine/astro` | 5.6.0 | Zero-dependency, SSR-safe Astro adapter: `astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`, `initAsciifyAstro`, `hydrateAsciifyAstro`, `onAstroPageLoad`, `mountAstroBackground`, `mountAstroHero`, `mountAstroField`, `mountAsciifyAstro`, `registerAsciifyElements`, and `preloadBackground` keep their signatures and View Transitions (`astro:before-swap` / `astro:page-load` + `transition:persist`) lifecycle contract. |
| `asciify-engine/solid` | 5.7.0 | Fine-grained SolidJS & SolidStart adapter: `createAsciify`, `createAsciiBackground`, `createAsciiField`, directives `asciiBackground`/`asciiHero`/`asciiField`/`asciify`, components `<AsciiHero>`/`<AsciiBackground>`/`<AsciiField>`/`<Asciify>`, `createAsciifyComponent`, and `preloadBackground` keep their signatures and SSR-safe disposal contract. |
| `asciify-engine/elements` & `asciify-engine/elements/auto` | 5.7.0 | Standalone zero-dependency Web Components (`registerAsciifyElements`, `preloadBackground`, `AsciiBackgroundElement`, `AsciiHeroElement`, `AsciiFieldElement`) and CDN auto-define (`/elements/auto`) keep their custom-element tag names and attribute/property bindings. |

## How things look is part of the API

A design team approves a look. A routine `npm update` must not change it.

- **Patch releases never change rendered output.** Every kit component, background preset and field mark is drawn on a frozen clock and compared with a stored screenshot in CI (`npm run test:visual`). A patch that moves any of them fails.
- **Visual changes ship in minor releases**, under a "Looks changed" heading in the changelog that names each component or preset and what changed.
- **The headless renderer is deterministic.** The same pixels and options give the same characters on every platform and runtime. Improvements to its character choice are visual changes and follow the rule above.

To pin a look exactly, pin the version (`"asciify-engine": "5.7.0"`) rather than a range.

### Unit & taxonomy guarantees (v5.7.0)

- **Unified `PALETTES` (`src/taxonomy.ts`)**: **21** canonical `PALETTES` are the single source of truth across `background()`, `ditherImage()`, Studio, and CLI (alongside **21** `SHADER_PALETTES` incl. `sky-cobalt` + 4 WCAG AAA, and **29** `STUDIO_PALETTES` preserving legacy Studio variants `asciify-gold`, `riso-duo`, `paper-dark`, and `pastel-dark`).
- **`cellAspect` convention**: GPU `GlyphField` (`asciify-engine/field`) measures `cellAspect` as **`width / height`** (default `1`, monospace `~0.6`), while `asciify-engine/headless`, `asciify-engine/canvas`, and CLI `--cell-aspect` measure **`height / width`** (default `~1.93`–`2`, `1` for CJK).
- **Frame-method units**: `GlyphField` and `BackgroundHandle` `seek(seconds)` / `renderFrameAt(seconds)` (`renderFrame(seconds?)`) accept **seconds**; `asciify-engine/video` `createVideoBackground` / `createVideoField` `renderFrameIndex(frame)` (`renderFrame(frame)`) accept a **0-based frame index**.

## Deprecation

Before an export or option is removed, it is deprecated for at least one minor release and three months: its doc comment says what replaces it, the changelog says so, and where it costs nothing it keeps working. Removal happens only in a major release.

## Release cadence

Fixes and features are batched: at most one minor and one patch release a week, except for security fixes, which ship as soon as they are ready. Each release has a changelog entry before it is tagged.

## Support

The latest major version receives fixes. The previous major version receives security fixes for six months after a new major ships.

## Runtime promises

These hold for every entry point and are checked in tests:

- **Nothing runs at import.** Importing any entry starts no timers, touches no DOM and makes no requests, so the package is safe under SSR and in workers. `asciify-engine/headless` never touches the DOM at all and runs in Node, Deno, Bun and edge runtimes.
- **No dependencies.** Installing the engine installs one package. The few libraries behind optional features are built into it, pinned per release and listed in `THIRD_PARTY.md`; the build fails if a published file imports a package by name.
- **No requests of its own.** The engine fetches only the sources you pass it (an image or video URL). It loads no fonts, scripts or telemetry.
- **CSP friendly.** No `eval` or `new Function`, no inline `<style>` and no `style` attributes: the kit and the field elements run under `script-src 'self'; style-src 'self'` (checked in a browser by `npm run test:background`). Workers (the Studio's render worker, `worker: true` fields, `createAsciiGpu`) start from a `blob:` URL; a Content Security Policy needs `worker-src blob:` for them.
- **A background config is data.** The `BackgroundConfig` format is part of the API: a config stored today mounts the same way in every later 5.x release. Unknown keys are ignored rather than fatal, so a config written for a newer version still mounts on an older one.
- **Accessible by default.** Fields and kit canvases are `aria-hidden` or labelled, honour `prefers-reduced-motion`, pause off screen, and leave the page's own HTML working when WebGL2 is unavailable. Kit backgrounds draw on a 2D canvas there instead (unless `cpuFallback: false` or a `poster` is given), so a visitor without hardware graphics still sees the background.
- **One shared GPU context per page.** However many fields and kit components a page mounts, they share one WebGL2 context and one frame loop, except that by default (`context: 'auto'`) up to two large fields, of about 720p or more in device pixels, draw with contexts of their own, and a field drawn in a worker uses the worker's.

## If a promise is broken

Open an issue with the version and a reproduction. A visual change in a patch release, or a breaking change in a minor one, is treated as a bug: it is reverted or fixed in the next patch.
