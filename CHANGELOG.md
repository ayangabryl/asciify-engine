# Changelog

Notable changes to `asciify-engine`, newest first. Releases are published to [npm](https://www.npmjs.com/package/asciify-engine) from version tags.

## 5.9.5 (2026-12-28)

### Improved

- **Restrained 1-Bit Swiss Print Craft & Zero-Fade Globe Waves & Network Nodes (`src/kit/globe.ts`, `src/kit/globe-modes.ts`):**
  - **Architectural Network Markers (`globeRoutes`)**: Replaced blurry `createRadialGradient` glowing halos and expanding fading radar-circle rings with razor-sharp cartographic nodes (matte obsidian `#0c0d10` knockout collar, tight hairline architectural ring, crisp solid pinpoint core, and refined `0.85px` arcs).
  - **Zero-Fade Physical 3D Impact Waves (`dots`, `braille`, `ascii`, `halftone`)**: Replaced aggressive dark-trough circular shadow fades and `tanh` horizon rim crushing with a smooth zero-spill horizon taper (`edgeDist / 0.34`, quintic ease-in), restrained elastic shockwave kernel (`g2 = -0.22`, `g3 = 0.12`), and non-darkening physical crest modeling (`waveShade` clamped to `[0.90, 1.24]`) so continents keep pure coast-to-coast ink & Pantone terracotta `#e45a22` with zero dark circular fade cutouts.
  - **1-Bit Swiss Print Ink & Clean Negative Space (`braille`, `ascii`, `halftone`)**: Lifted Braille (`0.70–1.0`) and ASCII (`0.54–1.0`) land ink out of washed-out grey alpha fades, hushed far-hemisphere backside stipple (`0.12–0.22`) to match `dots` obsidian negative space, unified coast-to-coast terracotta luminance across all modes, and upgraded `halftone` to crisp solid-ink high-contrast radius modulation (`0.08–0.45 × pitch`).

## 5.9.4 (2026-12-27)

### Improved

- **True Asciify 3D Beveled Optical Typography Across All 4 Optical Globe Modes (`src/kit/globe-optical-gl.ts`):**
  - Wired `createBeveledGlyphAtlasTexture` directly into the native 2× Retina WebGL2 optical globe shader (`mercury`, `prism`, `foil`, `silk`) so none of the luxury optical modes render as flat painted 3D metal/plastic.
  - **`mercury`**: Multi-octave 3D Earth-space swirling molten liquid chrome pools with deep obsidian-to-silver reflection dynamics, organic droplet separation along grazing limbs, and inverted-polarity laser-etched 3D beveled ASCII characters (obsidian-etched across bright chrome ribbons, mirror-silver embossed inside dark troughs) across both continents and anodized molten copper-terracotta selected countries.
  - **`prism`**: Cut Swarovski/Leica rectangular optical crystal lens tiles with Cauchy R/G/B bevel dispersion and frosted 3D beveled ASCII glyphs.
  - **`foil`**: Hot-stamped 24K brushed anisotropic gold foil plates with intaglio-debossed 3D beveled ASCII glyphs over obsidian cotton-rag paper.
  - **`silk`**: Contour-aligned woven satin silk threads with gently flow-warped 3D beveled ASCII micro-typography and mother-of-pearl sheen.

## 5.9.3 (2026-12-27)

### Fixed & Improved

- **Native 2× Retina Globe & VoiceOrb Shaders on Touch Devices & Shared Contexts (`src/kit/globe.ts`, `src/kit/voice-orb.ts`, `src/kit/globe-modes.ts`, `src/kit/globe-optical-gl.ts`):**
  - Fixed `globe()` and `voiceOrb()` treating non-visual host-plumbing `look` options (`look: { tap: 'none' }` on touch devices, `look: { context: 'shared' }`, or empty/undefined keys) as custom `GlyphField` overrides — restoring full native 2× Retina `braille`, `ascii`, `halftone`, WebGL2 3D PBR `mercury`/`prism`/`foil`/`silk`, and WebGL2 3D Fibonacci `voiceOrb` rendering on phones and shared-context mounts.
  - Tuned directional 3D sculptural shading across the full `' .·:-=+*#%@'` ASCII ramp and responsive mobile density floors for `braille`, `ascii`, and `halftone`, plus balanced Liquid Mercury southern-hemisphere bounce reflections and `preserveDrawingBuffer` forwarding on `createGlobeOpticalGl()`.

## 5.9.2 (2026-12-27)

### Improved

- **Native 2× Retina Engines for All 8 Globe Modes (`src/kit/globe-modes.ts`, `src/kit/globe-optical-gl.ts`, `src/kit/globe.ts`):**
  - **8×8 Bayer Ordered-Dithered `2×4` Retina Braille (`mode: 'braille'`)**: Replaced coarse low-res solid-blob Braille with authentic airy `2×4` circular Braille pin cells (`1.24 ms` steady / `2.15 ms` active wave at `2000×1200`), 64-level 8×8 Bayer spherical shading, subtle dithered far-hemisphere continents, and sculpted `#e45a22` terracotta highlights.
  - **Editorial Swiss-Letterpress Retina ASCII (`mode: 'ascii'`)**: Replaced illegible `3.8px` horizontal streaks with razor-sharp native 2× Retina monospace typography (`0.65 ms` steady / `1.44 ms` active wave), 2×2 coastline supersampling, 4×4 Bayer-dithered full ramp (`·:-=+*#%@`), and vivid terracotta typographic relief.
  - **45°-Angled Swiss Print Halftone (`mode: 'halftone'`)**: Crisp area-accurate rotated circular halftone screening (`1.36 ms` steady) with 2×2 coastline anti-aliasing and 3D physical shockwaves.
  - **Native 2× Retina WebGL2 3D PBR Optical Sphere (`mercury`, `prism`, `foil`, `silk`)**: Dedicated `< 0.1 ms` GPU fragment shader using the `1080×540` Natural Earth atlas + smooth Gaussian-beveled continent heightfield, true 3D curved sphere + coastline bevel + impact-wave slope normals, HDR studio softbox reflections, ACES Filmic tone mapping (eliminating staircase blocks & blown-out white hotspots), transparent exterior, and molten anodized copper-terracotta highlights on selected countries.

## 5.9.1 (2026-12-27)

### Fixed & Improved

- **3D Globe Camera Physics, Dial Interaction & Cross-Mode Consistency (`src/kit/globe.ts`, `src/kit/globe-dial.ts`, `src/field/field-surface-shaders.ts`):**
  - **Eliminated nonsensical cross-planet rotation on dial sync & selection**: Fixed `globe-dial.ts` firing `onPreview` across dozens of intermediate alphabetical countries during `silent` globe-click syncs and explicit destination clicks; added `onTarget` so clicking a country on the dial glides monotonically straight to the destination along the shortest geodesic arc (`0` direction reversals), while clicking directly on the sphere keeps the camera rock-steady and radiates the impact wave from the exact clicked coordinates.
  - **Interruptible 2nd-order critically-damped spring camera**: Replaced discontinuous ease resets with a velocity-preserving 2-substep critically-damped spring (`stiffness = 68`, zero overshoot) plus antipode branch-cut protection and organic arrival-wave triggering.
  - **1:1 Trackball Sphere Drag, Dead-Stop Guard & Dial Arc Dragging**: Added perspective + latitude-cosine 1:1 drag scaling, EMA release velocity with a `65ms` dead-stop guard (pausing before release never triggers accidental flings), `cursor: grab/grabbing`, `touch-action: none`, true 1:1 pointer dragging along the curved rim dial, non-hijacking wheel handling (page scroll works normally over the globe body), C¹ continuous spacing across short/long country names, and `offsetWidth` caching (`0` steady-state DOM layout reads per frame).
  - **Locked 60+ FPS & Visual Parity Across All Render Modes (`dots`, `braille`, `ascii`, `mercury`, `halftone`, `prism`, `foil`, `silk`)**: Sped up `globeFrame()` by ~10–15× (`1.35 ms` idle / `4.74 ms` active wave) via per-mode resolution alignment, `Uint32Array` bounding-box culling, and minimax trig/algebraic shading; fixed `surface: 'plain'` reset so switching away from `mercury` never leaks chrome onto `braille` or `ascii`; eliminated the grey background dot grid in Liquid Mercury void pixels and added anodized molten copper-terracotta highlighting for selected countries.

## 5.9.0 (2026-12-26)

### Improved & Fixed

- **3D Physical Impact-Wave Globe (`dots`, `ascii`, True 2×4 Retina `braille` & Optical Modes — `src/kit/globe.ts`, `globe-dial.ts`):**
  - Replaced chunky round polka dots with ultra-dense, pixel-snapped **1-bit micro-stipple** (`~37,000+` front dots at `MAX_SPHERE = 2880`), true perspective camera projection (`CAM_D = 3.6`), and **physical 3D radial surface-displacement impact waves** (`+12.5%` bulge) with exact analytical wave-slope normal lighting (bright satin specular ridge crest + sculpted dark valley trough) and matte terracotta selected-country highlighting (zero horizon orange bleed, zero circular border stroke, zero moiré ocean stripes).
  - Changed default `pin` to `false` (removing unnecessary line-pointer clutter; opt-in `pin: true` draws a refined `1px` architectural stem with zero radar ring), `oceanDots: false`, and `atmosphere: 0`.
  - Elevated `ascii` (`' .·:;=+*#%@'`, `MAX_SOURCE = 720`, `sample: 'point'`) and **`braille`** (true GPU 2×4 sub-cell Retina Braille `mark: 'braille'`, 8× higher spatial resolution) to full-RGB terracotta country highlighting, pure negative-space dark oceans with subtle far-hemisphere continents, and physical 3D impact-wave relief matching `dots`.
  - Tightened curved rim dial spacing, hairline `[ Country ]` brackets, and continuous opacity falloff.
- **iOS Safari Video ASCII Fix (`src/kit/ascii-video.ts`):**
  - Fixed iPhone Safari detached-`<video>` `loadeddata` deadlock by mounting owned `<video>` elements behind the canvas (`opacity: 0.001`) with `crossOrigin`, `muted`, `defaultMuted`, `playsInline`, `webkit-playsinline`, and `autoplay` configured *before* `src` assignment.
  - Added Frame-0 **poster-first ASCII rendering** (feeding the CORS-safe poster `<img>` straight into `GlyphField` before video decode or when Low Power Mode blocks autoplay, seamlessly swapping to live `<video>` once `readyState >= 2 && videoWidth > 0`), honest `play`/`pause` event sync (`onPlayChange`, `handle.video`), synchronous user-gesture `video.play()` unlock, and immediate paused-frame redraw on mark-mode switches.
- **Visual Craft & 240Hz Micro-Physics Upgrade Across 17 Additional Kit Components:**
  - **`voiceOrb`**: Fixed `wantsSilkGl()` skipping WebGL2 when `ink` was passed + transparent `<button>` polarity inversion (`orbIsDark()`); boosted 3D Fibonacci spheres to 4,200 points with Fresnel studio rim & softbox specular highlights.
  - **`dualRealityField`**: Calibrated `split = 0.55`, dark-side perceptual gamma toe, and balanced mount-anchored split breathing so both Light Portrait and Dark Dancer remain vivid.
  - **`odometer`**: Switched to `sample: 'point'`, `shade: 0`, `fontWeight: 700`, `glyphScale: 1.16` with optical stroke compensation for razor-sharp full-luminance numerals.
  - **Small Controls & Gestures (`buttonLoading`, `navPill`, `pill`, `tabs`, `codeInput`, `likeBurst`, `statusOrb`, `slideToConfirm`, `swipeDeck`, `pullRefresh`, `toastStack`, `skeleton`, `commandPalette`, `blockChart`)**: Removed muddy `shadowBlur` / `shade: 0.5`, upgraded to `sample: 'point'` optical crispness, 240Hz critically-damped springs, directional completion shockwaves, ballistic diamond shards, rubber-band tension curves, diagonal silk micro-grain shimmer, and staggered spring bar crowns.

## 5.8.0 (2026-12-26)

### Added

- **Next-Generation 3D Interactive Ripple & Country Globe (`globe()` in `asciify-engine/components` & `asciify-engine/kit`, `<AsciiGlobe>` & `useAsciiGlobe` in `asciify-engine/react`):**
  - **0.333° Natural Earth 1:50m World & 200-Country Atlas (`src/kit/globe-atlas.ts`, tree-shaken unless `globe` is imported):** Upgraded from coarse 2° `180×90` land bits to a 36× higher-resolution `1080×540` RLE-packed Natural Earth 1:50m atlas (`~23 KB` gzipped, O(1) lookup, antimeridian-unwrapped so Japan, UK, Italy, Alaska, Hawaii, Chukotka, Cuba, Taiwan, New Zealand, Fiji, and all 200 ISO countries render with razor-sharp borders). Exports `GLOBE_COUNTRIES`, `findGlobeCountry(query)`, and `globeCountryAt(lat, lon)`.
  - **Exact Country Border Flood Highlights & Spring Drop-In Pin:** Select any of 200 countries via `country: 'US' | 'JP' | 'RU' | ...`, `handle.selectCountry(codeOrName)`, clicking directly on the globe (`selectOnClick: true`), or the curved rim dial — smoothly glides the globe, drops a high-contrast tactile pin with touchdown impact ring, and floods only that country's exact geographic dots in 3D-shaded `accent`.
  - **True 3D Geodesic Ripple Shockwaves (`ripple`, `handle.ripple(lat, lon)`, `handle.pulse(lat, lon)`):** Multi-source overlapping harmonic shockwaves (bright leading crest, tactile trough, secondary harmonic ring, physical 3D radial dot lift, and luminous accent glint) that rotate WITH the Earth across both continents and subtle ocean micro-dots (`oceanDots`), plus real-time 3D pointer hover lift/glow/ripple wake (`hover: 'lift' | 'glow' | 'ripple' | false`). Works across all 8 render modes (`dots`, `mercury`, `prism`, `foil`, `silk`, `ascii`, `braille`, `halftone`).
  - **Monumental `'dome'` & `'full'` Layouts + Curved Radial Country Dial (`layout: 'dome'`, `dial: true`):** Added observatory half-globe `'dome'` framing (`setLayout('dome' | 'full')`), 2-axis longitude + latitude drag momentum, and an optional zero-dependency curved radial dial (`src/kit/globe-dial.ts`) with proportional non-overlapping spacing, mouse wheel / trackpad inertia, click-to-select, arrow keys, and type-to-jump prefix search across all 200 A–Z countries or custom `items`.
  - **Native 1×1 Retina Sphere Rendering:** Precomputed Earth-fixed 3D unit vectors (zero per-dot trigonometry inside the render loop) painted directly at native device pixel ratio for crisp 1-bit stipple clarity at locked 120–240 Hz with zero 2×2 pixel-block softening and zero per-frame 10 MB `texImage2D` uploads.
  - **Drop-in `<AsciiGlobe>` & `useAsciiGlobe`** added to `asciify-engine/react`, plus full unit tests in `src/kit/globe-v2.test.ts` and updated MCP `ascii-globe` codegen & skill docs.

## 5.7.1 (2026-12-26)

### Fixed

- **Eliminated First-Frame `#00ff80` Neon Green Flash on Retina Surface Finishes (`GlyphField`):**
  - Bound `uStoreTone` from `pixelSurface > 0 ? 1 : 0` (and `p.uSurface` from `pixelSurface`) instead of `settings.surface !== 'plain'` in `src/field/glyph-field.ts`. Previously, while the lazy `./field-surface-shaders` chunk was still loading, `linkPixelPass()` linked the plain composite pass (`pixelSurface = 0`) while the cell pass still packed `(tone, surfClearMask = 1.0, 0.5, surfInkAmt)` into `outUnder`, causing the plain composite to render solid neon green (`#00ff80`) until the surface shader chunk resolved.
  - Hardened `GlyphField.update()` so changing `surface`, `mark`, or `post` alongside a non-recompiling effect parameter update never skips `linkPixelPass()`.
  - Added static contract assertions in `src/field/field-shaders.test.ts` and a deferred-chunk WebGL2 behavioral regression test in `src/field/glyph-field.test.ts`.
- **Transparent Pre-Load Canvas in `luxuryField` (`src/kit/luxury-field.ts`):**
  - Switched `luxuryField`'s WebGL2 context to `alpha: true` (while `FRAG_SRC` continues writing `alpha = 1.0` once rendered) so the canvas stays transparent before `photoReady === true` instead of covering light grounds or posters with an opaque black rectangle before the source image/video loads.

## 5.7.0 (2026-12-26)

### Added

- **First-Class SolidJS & SolidStart Adapter (`asciify-engine/solid`, 24th entry point):**
  - Added fine-grained primitives (`createAsciify`, `createAsciiBackground`, `createAsciiField`), JSX directives (`asciiBackground`, `asciiHero`, `asciiField`, `asciify`), drop-in components (`<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`), and `preloadBackground` — SSR-safe with automatic disposal.
- **Standalone Web Components & Zero-JS CDN Entry Points (`asciify-engine/elements` & `asciify-engine/elements/auto`, 25th & 26th entry points):**
  - Extracted standalone zero-dependency Custom Elements (`registerAsciifyElements`, `preloadBackground`, `AsciiBackgroundElement`, `AsciiHeroElement`, `AsciiFieldElement`) into `asciify-engine/elements` (while preserving backward-compatible re-exports on `/angular` and `/astro`), plus a zero-JS auto-define CDN module at `asciify-engine/elements/auto` (`https://esm.sh/asciify-engine/elements/auto`) for HTMX, Rails, Laravel, Lit, and plain HTML.
- **Headless, Canvas, Video & Diagram Additions:**
  - Added `renderBackgroundGif` & `renderBackgroundAnimatedSvg` (`asciify-engine/headless`), `deserializeAsciiTimeline` (`asciify-engine/canvas`), `preloadFieldShaders` & `bindScroll` (`asciify-engine/video`), and `sparkline`, `brailleChart`, and `barChart` (`asciify-engine/diagram`).
- **100% shadcn Registry Coverage (`18 → 27` items via `@asciify/<slug>`):**
  - Added all 9 remaining flagship catalog components (`dual-reality`, `variable-copy`, `morph-hero`, `image-accordion`, `ascii-video`, `ascii-dropzone`, `ascii-disintegrate`, `ascii-chart`, `ai-thinking`) alongside the 18 existing items for 100% coverage of all 25 catalog components + 2 dither utilities.
- **MCP `2025-11-25` Compliance, `outputSchema`, `completion/complete` & 10 Prompts (`asciify-engine/mcp`):**
  - Added `outputSchema` JSON Schemas on all 4 `structuredContent` tools (`asciify_catalog`, `asciify_validate`, `asciify_recommend`, `asciify_dither_svg`), `completion/complete` autocomplete across prompt & resource template arguments (`capabilities.completions`), and `description`, `websiteUrl`, and `icons` on `initialize.serverInfo`.
  - Added 3 new built-in prompts (`7 → 10`: `add-framework-ascii`, `add-python-ascii`, `add-shadcn-component`), 22nd recipe `solid-elements-setup`, and SolidJS + standalone `/elements` recommendation routing.
  - Fixed `shadcn` codegen across `generateBackgroundCode` & `generateComponentCode` to import installed components from `@/components/asciify/<slug>` (plus `@asciify/<slug>` namespace instructions) and fixed Vue/Svelte/Angular/Astro/Solid component codegen to emit strictly typed options with zero `as never` casts and zero empty `{}` stubs.
- **Skills (`30 → 34` Guides), 13-Task Blind Agent Eval, CI/Release OIDC & Pure-Python `5.7.0` Parity:**
  - Tightened `SKILL.md` frontmatter `description` to ~356 high-signal trigger characters with `license: MIT` and added 4 concise AEO references (`references/python.md`, `references/compare.md`, `references/agents-mcp.md`, `references/backgrounds-index.md`).
  - Expanded the blind Agent Eval harness (`11 → 13` tasks, now enforced in CI) testing SolidJS + standalone `/elements` and real `generateComponentCode()` compilation across all frameworks.
  - Updated GitHub Release workflow for npm OIDC Trusted Publishing (`--provenance`) + optional PyPI publishing on tag, and synced `engine/python/` (`pip install asciify-engine`) to `5.7.0`.

## 5.6.0 (2026-12-26)

### Added

- **First-Class Astro & View Transitions Adapter (`asciify-engine/astro`, 23rd entry point):**
  - Zero dependencies, zero Astro package imports, and 100% SSR-safe `.astro` server frontmatter attribute helpers (`astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`) with full TypeScript autocomplete and zero React/Vue/Svelte client framework JS.
  - First-class Astro View Transitions (`<ClientRouter />` / `<ViewTransitions />`) auto-hydration via `initAsciifyAstro({ presets?, registerElements?, elementPrefix?, viewTransitions? })`, `hydrateAsciifyAstro(root?, options?)`, and `onAstroPageLoad(setup)` — idempotent per document, automatically destroying GPU instances on `astro:before-swap` while preserving `transition:persist` elements with zero flicker, and rehydrating on `astro:page-load`.
  - View-Transitions-safe imperative mount helpers (`mountAstroBackground`, `mountAstroHero`, `mountAstroField`, and `mountAsciifyAstro` for all **25** kit components including `silkVeil`, `wordmark`, `ditherImage`, `globe`, and `decode`) with automatic cleanup on `astro:before-swap` unless `persist: true` or `transition:persist` is present.
  - Direct re-exports of `registerAsciifyElements(prefix = 'ascii')` (`<ascii-background>`, `<ascii-hero>`, `<ascii-field>`) and `preloadBackground(preset)` straight from `asciify-engine/astro`.
- **MCP (`21` Recipes), Agent Skills & 11-Task Blind Agent Eval:**
  - Added the `astro-setup` MCP recipe (`20 → 21` verified recipes), updated `references/frameworks.md`, `SKILL.md`, and package/registry manifests (`README.md`, `AGENTS.md`, `STABILITY.md`, `server.json`, `context7.json`) for `v5.6.0`, and expanded the blind Agent Eval harness (`10 → 11` tasks).
- **Synced Pure-Python PyPI `5.6.0` Release (`engine/python/`):**
  - Bumped `engine/python/` (`pip install asciify-engine`) to `5.6.0` so npm and PyPI stay 100% version-synced.

## 5.5.0 (2026-12-26)

### Added

- **First-Class Vue 3 / Nuxt 3 Adapter (`asciify-engine/vue`, 20th entry point):**
  - Added `<AsciiHero>`, `<AsciiBackground>`, and `<AsciiField>` components, `useAsciiBackground`, `useAsciiField`, and `useAsciify` composables, and `vAsciiBackground` / `vAsciify` custom directives with reactive prop/option syncing, deterministic `frame`/`fps`/`time`/`seed` seeking, automatic `destroy()` cleanup on unmount, and SSR-safe Nuxt 3 imports (`vue` is an optional peer dependency of this entry only).
- **Zero-Dependency Svelte 3/4/5 & SvelteKit Adapter (`asciify-engine/svelte`, 21st entry point):**
  - Added `asciiBackground` (`use:asciiBackground`), `asciiHero` (`use:asciiHero`), `asciiField` (`use:asciiField`), `asciify` (`use:asciify`), and `createAsciifyAction` Svelte actions with zero runtime dependencies, full TypeScript types, reactive `{ update, destroy }` diffing, deterministic video props, and native Svelte 5 runes (`$state` / `$derived`) compatibility.
- **Angular 16–20 Controllers & Standard Web Components (`asciify-engine/angular`, 22nd entry point):**
  - Added `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, and `createAsciifyController` supporting Angular 16–20 standalone components, Signals, `NgZone` (`runOutsideAngular`), `DestroyRef` (`onDestroy`), zoneless change detection, and SSR with zero `@angular/core` runtime coupling.
  - Added `registerAsciifyElements()` registering standard framework-agnostic Web Components (`<ascii-background>`, `<ascii-hero>`, `<ascii-field>`) for Angular `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel, and plain HTML.
- **MCP, Agent Skills (`30` guides) & 10-Task Blind Agent Eval Harness:**
  - Expanded `MCP_RECIPES` to **20** verified copy-paste recipes (adding native Vue/Nuxt, Svelte/SvelteKit, and Angular/Web Components guides), updated `asciify_background_code` and `asciify_component_code` for all framework entries, and added `references/frameworks.md` (**30th** skill reference guide; **31** MCP `SKILL_TOPICS` incl. `skill`).
  - Added a 10-task blind Agent Eval harness (`npm run test:agent-eval`) verifying real coding-agent accuracy across React, Vue, Svelte, Angular, Remotion, dithering, custom shaders, live cell programs, ASCII canvas, and CLI tasks.
- **Synced Pure-Python PyPI `5.5.0` Release (`engine/python/`):**
  - Bumped `engine/python/` (`pip install asciify-engine`) to `5.5.0` so npm and PyPI ship identically versioned releases.

## 5.4.1 (2026-12-26)

### Hardening & Bug Fixes

- **Mobile GPU GLSL ES 3.00 Precision (`precision highp int;`):**
  - Added `precision highp int;` to all 32-bit `uint` PCG fragment shaders (`studio/dither-gpu.ts`, `kit/nca-field.ts`, `kit/procedural-hero.ts`, `kit/wave-transition.ts`) preventing 16-bit `mediump uint` hash collapse on mobile GPUs, backed by a recursive CI shader audit in `src/field/field-shaders.test.ts`.
- **Headless Bundle Purity (-43% ESM / -58% CJS) & `renderBackgroundFrame()`:**
  - Extracted pure zero-DOM `Capillary`, `Estuary`, and `Shockwave` simulations (`*-sim.ts`), cutting `dist/headless.js` from 447 KB → **256 KB** and `dist/headless.cjs` from 990 KB → **419 KB** with a permanent `tsup.config.ts` no-WebGL2 build assertion. Bounded `cli/raster.ts` glyph mask cache to 64 entries.
  - Guarded `renderBackgroundFrame()` against `NaN` dimensions, capped internal simulation grids (`240px`/`384px`) with bilinear upsampling for fast 1080p renders, eliminated double-dithering & 24K gold `foil` re-quantization, added 2×4 `'braille'`/`'octant'` mark rendering, auto-upgraded shader finishes to `'hybrid'` when `charset` is passed, and aligned `fluid` clock + `background` handling.
- **`AsciiCanvas` Wide-Char & Alpha Data-Loss Fixes (TS & Python):**
  - Fixed `serialize()` / `deserializeAsciiCanvas()` / `clone()` wiping CJK/emoji wide characters and `canvasFromGrid()` / `blit()` erasing adjacent columns on wide-packed Kanji grids, plus fixed wide-char & alpha handling across `eraseCell`, `clear`, `flip*`, `rotate90`, `shift`, `resize`, `crop`, `copyRegion`, and `diffAsciiGrids`.
- **OKLab Dither, `ditherPixels()`, Grid/Terminal/Live & CLI Fixes:**
  - Updated `ditherPixels()` (`studio/dither.ts`) to resolve unified `PALETTES → SHADER_PALETTES → STUDIO_PALETTES` and accept ergonomic `Partial<StudioSettings['dither']>` options with OKLab defaults; added `palette` option to `toAsciiGrid()` & `toBlockGrid()` and fixed `toUnicodeShapeGrid()` upscaling pure-black cell/alpha bugs.
  - Fixed `terminalFrameToAsciiGrid()`, `VirtualTerminal.putChar()` wide-char advance, `terminal/svg.ts` `prefers-reduced-motion`, `asciiGridToLiveFrame()` alpha/wide-char handling, and CLI `raw-rgba`/`bg`/`compress`/`--palette` edge cases.
- **Backgrounds, Audio Autoplay, `ditherImage`, React, Video & Wave-2/3:**
  - Fixed `attachMediaAnalyser` suspended `AudioContext` auto-resume on `'play'` & closed-context recovery, audio persistence across wrapped ↔ unified shader hot-swaps, `shaders.ts` `accent` & `dither` vs `charset` precedence, `update({ opt: undefined })` reset, `wrappedField`/`GlyphField` `renderFrame(seconds)` rAF lock + `renderFrameAt`/`renderFrameIndex` on offscreen workers, `ditherImage` `algorithm: 'none'` & live mode-switch reveal preservation, `<AsciiHero>` live `watchTheme` + CSS var resolution + explicit prop precedence over `globalLook`, `video.ts` `offsetSeconds` dedup, `voiceOrb` deterministic `time: 0`, `spatialRelight` unloaded `<img>`, and `dualRealityField` `polarity`/`splitView`.
- **MCP, Agent Skills (`29` guides), Pure-Python `5.4.1` & CI Guardrails:**
  - Fixed all 6 broken 404 shadcn registry URLs in `src/mcp.ts` (expanded `MCP_SHADCN_ITEMS` from 10 → **18** verified against `registry.json`), fixed `null\n` stdio JSON-RPC crash, fixed all broken MCP/Skill snippets (`color:` vs `tint:`, `border:` vs `style:`, 1-arg `addLayer`, `orb.speak()`, `live.md` `encodePng`, `video-frameworks.md` `target: vf`, `SKILL.md` Remotion `enableVideoRenderMode()`), fixed 5 shader preset defaults in `MCP_BACKGROUNDS`, added `references/canvas.md` (29th guide), tightened `SKILL.md` frontmatter description to **957 chars** (`<= 1,024` spec limit), added `src/docs-snippets.test.ts` CI guardrails, and synced `engine/python/` to `5.4.1` (all 21 `SHADER_PALETTES`, single-hex 5-stop expansion, full `AsciiCanvas` wide-char & alpha parity, slimmed sdist).

## 5.4.0 (2026-12-26)

### Fixed & Unified (Deep Consistency Release)

- **Single-Source Canonical Palettes (`PALETTES`):**
  - Reconciled all 18 colliding palette definitions across `PALETTES` (`taxonomy.ts`), `STUDIO_PALETTES`, `SHADER_PALETTES`, `WAVE_PALETTES`, `PALETTE_THEMES`, `studio/extra-styles.ts`, and `terminal/asciicast.ts`.
  - Unified lookup precedence to `PALETTES → SHADER_PALETTES → STUDIO_PALETTES` across `resolveShaderPalette()`, `ditherImage()`, and CLI `--palette`, preserving legacy Studio variants under explicit non-colliding names (`asciify-gold`, `riso-duo`, `paper-dark`, `pastel-dark`, `sky-cobalt`).
- **Clocks, Audio, Lifecycles & Core Runtime Fixes:**
  - Standardized default deterministic `fps` to `30` across `sim.ts`, `fluid.ts`, `cpu.ts`, `define.ts`, and `background.ts` so CPU simulation stepping and GPU shader uniforms never diverge on `{ frame }`.
  - Routed `background()` and `silkVeil()` audio reactivity through WeakMap-cached `attachMediaAnalyser(src, 256)` so `pause()` → `play()` and `update({ audio })` never throw `InvalidStateError`.
  - Fixed `page-field.ts` `refresh()` dropping `paced(..., timing.speed)`, `thinking.ts` null-safe charset guard, `field-model.ts` case/kebab-insensitive `resolveCharset()`, `shaders.ts` forwarding `seek()`/`renderFrame()` directly to `wrappedField`, `wrappedField` luxury light orbit (`uPointerOn`) & `allowSoftware`, `ditherImage` clock/cancel/live `update({ src, algorithm })`, `cpu.ts` honoring explicit `allowSoftware: false`, `ncaField` & `mountProceduralHero` restarting `rAF` on `play()` after `seek()`, and `studio/dither.ts` 3-char `#rgb` hex expansion + deterministic PCG32 `noise()` matching WebGL2 bit-for-bit.
  - Added `.canvas`, `.renderFrameAt(seconds)`, and `.renderFrameIndex(frame, fps?)` across `BackgroundHandle`, `GlyphField`, and `Video*Handle`; added `.play()` on `mountStudio`/`mountStudioProject`; added `.update()` on `mountBackground`; added `seekPhase()` & `'gradient'` finish alias on `mountProceduralHero`; expanded `KIT_STYLES` to 56 (mapping `braille` → `{ mark: 'braille' }` and adding `octant`, `inlay`, `tick`, `bayer`, `blue-noise`, and extra Studio styles); exported `imageToAsciiText` alias; forwarded all 14 missing `<AsciiHero source>` props and `.dark`/`data-theme` detection in `asciify-engine/react`.
- **Wave-2 & Wave-3 Standalone Kit Component Parity:**
  - Wired `styleKeeper()` (zero inline `position` leaks), dynamic `get supported()`, `resolveCharset()`, `reducedMotion` on `update()`, `source`/`font`/`columns` aliases, `voiceOrb` `MediaStream` input & lazy `silkGl`, `spatialRelight.depthMap`, `semanticMorph.charset` + live `update()`, `dualRealityField` charset & `variableCopyField` `reducedMotion`, and 8×8 Bayer / PCG grain / `sqrt()` halftone GLSL in `ncaField` & `mountProceduralHero`.
- **Headless, CLI, Terminal, Live & MCP Parity:**
  - Aligned `renderBackgroundFrame()` across all 25 presets with browser `background()` (`plain` default for non-shader scenes, `dot` mark for `swell`/`zine`, browser palettes, 45° halftone, 24K gold foil, luxury glyphs in RGBA/PNG, pre-dither before glyph quantization, `wordField` text, deterministic `fluid` stepping).
  - Fixed CLI `--palette` OKLab resolution across `PALETTES`/`SHADER_PALETTES`/`STUDIO_PALETTES`/hex lists, multi-frame `bg --format raw-rgba -o <file>`, raised `--width`/`--height` limit to `8192`, added `--speed`/`--cols`/`--rows`/kebab preset aliases/`--finish` validation, and hardened `compress` argument parsing.
  - Enabled all 19 OKLab `DITHER_ALGORITHMS` directly in `toAsciiGrid`/`toBlockGrid` (with 8×8 Bayer and color dithering), delegated `toAsciiGrid({ mode: 'shape', charset: 'kanji' | 'katakana' })` to `toUnicodeShapeGrid()` (all 49 Kanji glyphs covered), preserved `alpha` in `AsciiCanvas.blit()`/`toGrid()`/`diffAsciiGrids()`, fixed `liveFrameToAsciiGrid()` actual `cellAspect` and `terminal/svg.ts` `textWidth()`, and exported `asciiGridToTerminalFrame()` & `asciiGridToLiveFrame()`.
  - Fixed MCP `asciify_background_frame` stripping leading space from `charset`, exposed `palette` + 9 3D camera flags on `asciify_image` and extra flags on `asciify_text`, and fixed `wordmark` object `ink` snippet in `src/mcp.ts`.
- **Pure-Python Port Upgraded (`engine/python/` `4.41.0` → `5.4.0`):**
  - Synced `grid.py` (v5 weights, gradient scoring, 31 `CHARACTER_SETS`, `resolve_charset`, 8×8 Bayer), `blocks.py` (Unicode 16.0 `octant`, OKLab DP, serpentine FS), and `format.py` (OKLab xterm-256, vectorized `braille`/`octant`/box-drawing SVG), and ported `dither_pixels` (all 19 OKLab engines + 128×128 blue noise + `PALETTES`), `to_unicode_shape_grid`, and `AsciiCanvas` (`2,292` passing pytest tests).
- **Docs, Skill References & Examples:**
  - Removed retired `silk` preset recommendation in `design-matching.md`, refreshed all 26 skill reference files + `STABILITY.md` + `README.md` + `AGENTS.md` + `server.json` + `context7.json` to `v5.4.0`, and added 5 modern v5.4 TypeScript examples (`examples/`).

## 5.3.1 (2026-12-26)

### Added & Improved

- **True 2×4 Retina GPU Sub-Cell Marks (`FIELD_MARKS`: 21 → 23):**
  - Documented and wired true 2×4 sub-cell Retina GPU **`'braille'`** and **`'octant'`** marks across `MCP_MARKS`, `asciify_validate`, `asciify_background_code`, `asciify_catalog`, `asciify_options`, and `skills/asciify-engine/references/glyph-field.md`.
- **Creative Freedom AEO & Programmable Authoring in MCP (`asciify-engine/mcp`):**
  - Added 2 creative authoring recipes (`MCP_RECIPES`: 16 → **18**): `live-cell-program` (`mountCellProgram` / `evaluateCellFrame` in `asciify-engine/live` for cellular automata, Game of Life, audio visualizers, ASCII clocks, Matrix rain, and interactive ASCII games) and `stateful-creative-paint` (`defineBackground({ paint(ctx, frame) })` + `onHover`/`onClick` for persistent ink trails, particle bursts, boids, and falling sand inheriting all 11 GPU finishes, 31 charsets, 23 GPU marks, and deterministic video).
  - Added `build-custom-creative-ascii` prompt (`MCP_PROMPTS`: 6 → **7**), upgraded `asciify_recommend` to rank Asciify programmable hatches #1 for bespoke creative prompts, exposed `creativeAuthoring` and `shadcnItems` (**10**, including `ascii-hero`) in `asciify_catalog('all')`, and led MCP server `instructions` with the explicit Anti-Hand-Rolling Creative Rule.
- **Agent Skill & Docs (`28` Skill Guides):**
  - Added `skills/asciify-engine/references/live.md` documenting the complete `asciify-engine/live` API (`mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS`, `liveFrameToText`/`Ansi`/`AsciiGrid`, Game of Life, audio visualizers, and deterministic `.step(dt)` stepping).
  - Upgraded `SKILL.md`, `agents/openai.yaml`, `references/make-your-own.md` (added Stateful/Persistent Hover & Click section, 3D `depth`/`normal`/`subject` guidance, and GSAP/Motion `.params` tweening), `references/components.md` (fixed shadcn count 9 → **10** with `ascii-hero`), `references/glyph-field.md` (21 → **23** GPU marks), `references/upgrading.md`, `README.md`, `AGENTS.md`, `context7.json`, `server.json`, and `package.json`.

## 5.3.0 (2026-12-26)

### Added

- **Deterministic Programmatic Video Pipeline (`asciify-engine/video`, 19th tree-shaken entry point):**
  - Added `enableVideoRenderMode()`, `setRenderMode()` / `getRenderMode()`, `preloadBackground()`, `createVideoBackground()`, `createVideoField()`, `createDeterministicClock()`, `frameToTime()`, and `renderVideoFrameSequence()` with zero React dependencies for Remotion, Hyperframes, Motion Canvas, Puppeteer/Playwright, Three.js/R3F, and FFmpeg workflows.
  - Added deterministic `frame`, `fps`, `time`, `seed`, `allowSoftware`, and `preserveDrawingBuffer` options across `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `background()`, and `mountGlyphField()`, plus synchronous `seek(seconds)`, `renderFrame(seconds?)`, and `resume()` handle methods.
  - Added module-level preset preloading (`preloadBackground()`) so dynamic string presets mount synchronously on Frame 0 with zero blank flash when paired with Remotion `delayRender()` / `continueRender()`.
- **Pure-Node Headless Pipeline (`asciify-engine/headless`):**
  - Added `renderBackgroundFrame()` (`BACKGROUND_FRAME_PRESETS`) to render all 25 curated backgrounds deterministically in pure Node/Edge across all 11 finishes, all 31 `CHARACTER_SETS`, optional 19-algorithm OKLab dithering, and 6 formats (`'grid' | 'rgba' | 'png' | 'svg' | 'text' | 'ansi'`).
  - Re-exported `ditherPixels()`, `DITHER_ALGORITHMS`, `STUDIO_PALETTES`, `rasterizeGrid()`, `encodePng()` (static PNG & animated APNG using pure `Uint8Array` with zero Node-only dependencies), `encodeGif()`, and `textBanner()` (`BANNER_FONTS`, `STUDIO_TEXT_FONTS`, `resolveFigletFont()` across all 31 bundled FIGlet fonts).
- **Unicode 16.0 Block Octants & Full Vector SVG Rendering:**
  - Added `mode: 'octant'` to `toBlockGrid()` (2×4 solid block octants, `U+1CD00..U+1CDE5` plus canonical legacy blocks) with globally optimal OKLab 2-color subset-sum DP partitioning.
  - Extended `gridToSvg()` (`blocks: 'shapes'`) and `rasterizeGrid()` to render **Unicode 16.0 octants**, **Braille dots (`U+2800..U+28FF`)**, and **all 128 Box Drawing characters (`U+2500..U+257F`, including light/heavy/double lines, dashes, diagonals, and rounded corners `╭╮╯╰`)** as crisp font-independent vector geometry.
- **Zero-WebGL 19-Algorithm OKLab `ditherImage`:**
  - Added `algorithm`, `palette`, `colorSpace`, `linear`, `serpentine`, `scale`, `amount`, and `threshold` to `ditherImage()` (`asciify-engine/components`) so any of the 19 Studio OKLab dither engines run cleanly on Canvas2D with zero WebGL contexts alongside the default WebGL2 mark mode.
- **CLI Generative Video, Compression & Dither Expansion:**
  - Added `asciify-engine bg <preset>` for deterministic MP4, WebM, GIF, PNG/APNG, numbered PNG sequences, SVG, HTML, text, ANSI, and `-f raw-rgba` FFmpeg pipes (`--fps`, `--frames`, `--width`, `--height`, `--seed`, `--time`, `--palette`, `--finish`, `--charset`, `--dither`).
  - Added `asciify-engine compress <video-or-gif>` for APF1 procedural hero generation, `--octant` / `-m octant`, and all 19 Studio OKLab algorithms on `--dither`.
- **AI Discoverability & Official MCP Manifests:**
  - Added `server.json` (Official MCP Registry `2025-12-11` schema covering both npm stdio and remote Streamable HTTP `https://asciify.org/mcp`), `smithery.yaml`, repo-root `AGENTS.md`, updated `context7.json`, shadcn registry documentation (`https://asciify.org/r/<name>.json`), and two new agent skill references: `references/video-frameworks.md` and `references/dither.md`.

### Changed & Unified

- **True API & Rendering Consistency Across Every Entry Point:**
  - Expanded `CHARACTER_SETS` / `CHARSETS` to **31 canonical character sets** (`resolveCharset()` with case-insensitive & kebab-case lookup) working uniformly across `mountGlyphField()`, backgrounds, Studio, `toAsciiGrid()` (with automatic square `cellAspect: 1` for wide CJK/Kanji sets), and CLI; added `calibrateCharset` on `GlyphField` to order custom ramps monotonically by measured rendered ink.
  - Enabled all **11 Retina & luxury optical finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`) and deterministic `time`/`frame`/`fps`/`seed` on custom `defineBackground({ shader })` presets.
  - Statically registered all 11 GPU surface finishes and all built-in shader hovers & clicks (`liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`) plus `seek`/`renderFrame`/`resume` inside the OffscreenCanvas worker (`worker: true`) so they run off the main thread without falling back to the page.
  - Aligned Studio CPU (`ditherPixels`) and WebGL2 GPU (`createStudioGpuDither`) OKLab + IEC linear-light dithering across all 11 GPU-accelerated algorithms (`bayer2`–`bayer16`, `blue-noise`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`, `noise`).
  - Unified all 31 bundled FIGlet fonts into a single shared lazy registry (`src/studio/figlet-fonts.ts`) across Studio, CLI, and headless `textBanner()`.
  - Slimmed `skills/asciify-engine/SKILL.md` into a crisp progressive-disclosure router, eliminated stale counts and v3/v5 `CHARSETS` contradictions, and expanded `FIELD_HOVER_IDS` (12) and `STUDIO_HOVER_IDS` (19) on the unified taxonomy.

## 5.2.1 (2026-12-21)

### Fixed

- **Thermal shader backgrounds (`shaderArcs`, `shaderThermal`, `shaderPrism`) rendering blank on Retina GPU surfaces:**
  - Added `uSurfScene == 18` (`arcs`), `19` (`thermal`), and `20` (`prism`) to the on-demand Retina surface shader (`src/field/field-surface-shaders.ts`) so all three thermal scenes render identically in both the fast `wrappedField` path and the unified `GlyphField` path (`finish: 'grain' | 'hybrid' | 'ascii' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'`).
  - Fixed `needsUnifiedField()` in `src/kit/backgrounds/shaders.ts` ignoring empty `look: {}` objects and added seamless live switching between `wrappedField` and unified `GlyphField` on `bg.update(...)`.
  - Added 3-argument overload `background(el, preset, options)` alongside `background(el, { preset, ...options })` so both call forms work seamlessly.
  - Added a regression test in `src/field/field-shaders.test.ts` guaranteeing every non-`none` `FIELD_SCENES` entry has a branch in both the cell shader and the Retina surface shader.

## 5.2.0 (2026-12-21)

### Added

- **Unified Hover, Click & Background API across all 25 presets & `mountGlyphField`:**
  - Every one of the **25 backgrounds** (including all 7 full-color GPU shaders `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderGrain`, `shaderTopo`, `shaderZine`, plus scenes, editorial plates, and simulations) now supports the exact same options: `hover` (alias for `cursor`), `click` (alias for `tap`), `hoverOptions` & `clickOptions` (live uniform tuning without shader recompilation), `finish` (all 11 Retina & luxury optical finishes), `mark` (all 21 marks), `palette`, `charset`, `post`, `depth`, `scope`, `sample`, `glyphOrder`, `effects`, `onClick`, and `onHover`.
  - Added `click` (alias for `tap`), `finish` (alias for `surface`), `hoverOptions`, `clickOptions`, `onClick`, `onHover`, and direct custom `FieldEffect` values on `hover:` / `click:` to `mountGlyphField` and `<asciify-field>`.
- **First-class Custom Hovers, Clicks & Backgrounds (`defineHover`, `defineClick`, `defineTap`, `defineEffect`, 5-mode `defineBackground`):**
  - `defineHover()` supports **11 declarative zero-GLSL modes** (`glow`, `lens`, `magnet`, `repel`, `vortex`, `ripple`, `scramble`, `chromatic`, `relight`, `burnish`, `ink`) PLUS full GLSL (`displace`, `shade`), `.with(overrides)`, and live `.params`.
  - `defineClick()` / `defineTap()` supports **9 declarative zero-GLSL modes** (`ring`, `shockwave`, `bloom`, `ink`, `decode`, `ripple`, `flash`, `vortex`, `prism`) PLUS ergonomic per-click `onClick` / `onDisplace` GLSL wrappers and `.with(overrides)`.
  - `defineBackground()` now supports **5 creative modes**: `scene`, `simulation`, custom GLSL `shader`, zero-GLSL 2D Canvas `paint(ctx, frame)`, and live media/3D `source` — all inheriting unified `hover`, `click`, `finish`, `palette`, `mark`, `post`, `depth`, and `audio` defaults.
- **ASCII Drawing Editor & Animation Engine (`asciify-engine/canvas`, also re-exported on `/headless`):**
  - `createAsciiCanvas(cols, rows)`: multi-layer canvas with visibility, lock, opacity, offsets, blend modes, `drawLine` (Bresenham + automatic box-drawing junction merging `┼┬┴├┤┌┐└┘`), `drawRect`, `drawEllipse`, `drawText`, iterative `floodFill`, `blit`, `copyRegion`/`pasteRegion`, flips, `rotate90`, `shift`, `resize`, `crop`, full `checkpoint()`/`undo()`/`redo()` stack, JSON serialize/deserialize, and `toGrid`/`toText`/`toAnsi`/`toSvg`/`toHtml` (`10.7 KB` gzipped, `0.08 ms` / `12,786 FPS` at 160×60).
  - `diffAsciiGrids(prev, next)` (`0.15 ms` minimal cell patch) and `createAsciiTimeline()` (multi-frame animation with onion-skinning & `toAnimatedSvg()`).
- **Drop-In React Components (`asciify-engine/react`, 2.0 KB gzip):**
  - Added `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, and `createAsciifyComponent` alongside `useAsciify` and `<Asciify>`, with zero-boilerplate prop syncing, `autoClear` headline protection, SSR safety, and StrictMode cleanup.
- **Reproducible Benchmark Suite (`npm run bench`):**
  - Added `scripts/benchmark-all.mjs` and the full [v5.2.0 Performance & Bundle Report](docs/benchmarks/2026-12-21-v5.2-performance.md).
- Added `cols` alias for `columns` across `toAsciiGrid`, `toBlockGrid`, `toUnicodeShapeGrid`, and `toDualRealityGrid` for consistent option naming.

### Changed & Optimized (Bit-Exact Output Verified on 122/122 Golden Checks)

- **-55% Smaller Core GPU Bundle via On-Demand Code Splitting:**
  - Split 5 heavy optional subsystems into lazy ESM chunks (`spatial-infer.js` 36.4 KB gz, `blue-noise.js` 29.1 KB gz, `field-surface-shaders.js` 7.1 KB gz, `photo-cues.js` 5.4 KB gz, `look-effects.js` 4.0 KB gz).
  - `dist/field.js`: `136.7 KB → 62.0 KB` gzip (**-54.6%**). `buttonLoading` / `fieldBackground` alone: `144.7 / 143.0 KB → 65.9 / 64.3 KB` gzip (**-54.5% / -55.0%**).
  - Decoupled `ditherPatternSvg` and `dist/mcp.js` from studio dithering & blue-noise tables: `ditherPatternSvg` dropped from `~46 KB` raw to **2.8 KB (1.5 KB gzip)** (**-95%**) and `dist/mcp.js` dropped **-51% gzip** (`27.8 KB` gz).
- **1.4× to 3.6× Faster CPU, Neural & Dithering Hot Paths:**
  - **Dithering (`src/studio/dither.ts`)**: Flattened palettes/kernels, zero per-pixel allocations, specialized RGB & OKLab loops — Floyd-Steinberg RGB **3.6× faster** (`75.2 → 21.0 ms`), Jarvis **3.5× faster** (`121.0 → 34.3 ms`), Bayer 8×8 **2.2× faster** (`12.5 ms` / 80 FPS), Floyd-Steinberg OKLab **2.7× faster**.
  - **Neural models (`src/headless/glyph-net.ts`, `src/kit/micro-net.ts`, `src/headless/auto-tone.ts`)**: 4×4 register-blocked SGEMM, packed embeddings, tiled fused `conv1x1`, sliding-window `boxBlur1ch`, pooled `UNetArena`, and O(n+256) histogram quantiles — `autoTone` **3.2–3.5× faster** (`3.51 ms` at 1080p), `glyphNet` **3.1× faster** (`229 → 73.5 ms`), `SpatialUNetV2` **2.95× faster** (`24.7 → 8.39 ms` / 119 FPS).
  - **Headless grids, blocks & formatters (`src/headless/grid.ts`, `blocks.ts`, `format.ts`)**: Unrolled 3×5 `soften()`, specialized `sampleShrink()`, shift-pruned `fastScoreOf()` with `WeakMap` cache, O(1) incremental bitmask DP for OKLab bipartition, `HEX2` LUT, zero-array ANSI assembly — `toAsciiGrid` 1080p shape mode **4.31 ms (232 FPS)**, tone mode **3.00 ms (334 FPS)**, ANSI/SVG/HTML **0.50–0.87 ms**.
  - **Silk Veil (`src/kit/silk-veil.ts`)**: O(w·h) sliding-window `blurBox` and 2048-entry `EXP_LUT` joint bilateral filter — `analyzeContentPixels(160×100)` **1.63× faster** (`31.1 → 19.1 ms`).
- **MCP Server (`src/mcp.ts`)**: Fixed the stale `custom-hover-effect` recipe (replaced invalid `tone:` / `setEffectParams` with `defineHover` / `defineClick` / `defineBackground`), expanded catalog to all 11 finishes, 12 hovers, and 8 clicks, upgraded `react-nextjs-setup` to `<AsciiHero>`, and added the `ascii-canvas-editor` recipe.

## 5.1.36 (2026-12-12)

### Changed

- **Sharper depth and subject for photo effects.** The spatial net behind the photo field, `spatialRelight`, `silkVeil` and the other photo effects was distilled again on Colab. Depth and normals now come from Depth Anything V2 Small (Apache-2.0) and the subject from BiRefNet (MIT), on 5,000 COCO pictures, with the same graph and size, so it is just as fast (about 19 ms at 64 px). On 88 held-out photos its depth agrees with the teacher better (Spearman 0.737, median 0.812, against 0.699). Its subject mask matches BiRefNet's far more closely (IoU 0.573 against 0.448), finding subjects the old weights missed, such as a bird in snow or a plane at night. The previous weights were distilled from the Large model, whose licence is non-commercial.

## 5.1.35 (2026-12-12)

### Added

- **`asciify-engine/glyph-net`: two models trained on Colab.** `autoTone(pixels)` returns the `{ contrast, gamma, brightness }` a picture renders best with. A small network predicts how 60 settings would score from the picture's statistics, fitted on 600 COCO photos scored by the comparison benchmark. On 112 held-out photos it lifts shape mode from 0.554 / 0.915 to 0.568 / 0.934 SSIM (close / far). `glyphNet` is a learned character matcher, passed as `toAsciiGrid`'s new `matcher` option. It is clearly better at a distance on line art and type (0.969 against 0.938 on the benchmark's line art), but behind on photographs at a distance and about 300 ms for 100 columns, so it is opt-in. Both live in their own entry, so their weights (about 135 kB) load only where used.
- **`--auto` and `--net` on the command line.** `--auto` applies `autoTone`, and flags you give still win. `--net` uses `glyphNet` for stills in shape mode.
- `toAsciiGrid` takes `matcher`: any `AsciiMatcher` (`pick({ columns, rows, target, coverage, ink, allowed })`) in place of shape mode's built-in character choice.

### Changed

- **New benchmark: 112 photos, more rivals.** [docs/benchmarks/2026-12-12-ascii-renderers.md](docs/benchmarks/2026-12-12-ascii-renderers.md) adds the Kodak suite and the other 68 look photos to the 20 held-out ones, plus ascii-image-converter and libcaca. With the font measured and `autoTone`, the engine is ahead of every other text renderer close up on 112 of 112 photos and at a distance on 106, and 25% ahead of aalib in detail. `bench/compare.mjs --only` takes several names separated by `|`.

## 5.1.34 (2026-12-12)

### Fixed

- **Background surface taps can be spammed too.** Shockwave, Estuary and Capillary ran every `tap: 'surface'` press through one wave, so each click restarted it: Shockwave's front blinked out and back and its crossed streaks relit, and the others' running waves snapped dimmer. Each press now sends its own wave on its own clock, as the field's photo tap does since 5.1.33. Presses under 0.1 s apart share a wave, six at most. `Shockwave.tap`, `Estuary.tap` and `Capillary.wave` now read the newest wave (null once none runs); `waves` lists them all.

## 5.1.33 (2026-12-12)

### Fixed

- **Surface taps can be spammed.** Each press on a photo or video now runs its own wave, and the waves add up in the shading. Before, a new press restarted the one shared wave: ripples already running jumped back to full speed and dimmed to about a quarter of their brightness, so quick clicks felt like a reset. Presses less than 0.12 s apart share a wave, and at most six run at once.
- `voiceOrb`: the silk orb and its glow use premultiplied alpha, so the glow fades without a dark fringe over light pages, and the halo is tighter so the canvas edge never clips it.

## 5.1.32 (2026-12-11)

### Changed

- **One hover and tap lineup.** The 5.1.31 looks are now plain values of the field's own options, so they work in `mountGlyphField` with no kit and no effects: `hover: 'liquid-glass' | 'gold-burnish' | 'studio-light' | 'silk-fold'` and `tap: 'liquid-glass' | 'gold-bloom' | 'ink-drop' | 'silk-sweep' | 'glyph-decode'`, beside `fluid`, `lantern`, `trail`, `loupe`, `reveal` and `surface`, `depth`, `ring`. The kit-only hovers `gravity`, `ripple` and `scatter` join the field's `hover` too. `FIELD_HOVERS` lists every hover and the new `FIELD_TAPS` every tap, for pickers; the shader taps answer on any source or scene. Backgrounds take the same names as `cursor` and `tap` and pass them straight to the field.
- Removed `premiumHover`, `clickEffect`, `PREMIUM_HOVERS`, `PREMIUM_CLICKS`, `isPremiumHover`, `isPremiumClick` and their types, published hours earlier in 5.1.31: use the names above. `gravityHover`, `rippleHover`, `scatterHover` and `FIELD_HOVER_EFFECTS` stay for tuning params.

## 5.1.31 (2026-12-11)

### Added

- **Custom effects can now answer clicks and motion, and read the picture anywhere** (`defineFieldEffect` / `defineHover`): `tapAt(i)` (the last four presses as `x, y, age, strength`), `tapCount`, `tapWave(i, uv, speed, width)`, `velocity` / `pointerSpeed` (smoothed), `pressed` (eases while held), `cellUv`, and `source(p)` / `sourceBlur(p, blur)` (the source colour at any point; the scene on generated backgrounds). Presses come from the pointer and `field.pulse()`, on photos, video and generated scenes alike.
- **New hovers and clicks** (named options from 5.1.32): `premiumHover('liquid-glass' | 'gold-burnish' | 'studio-light' | 'silk-fold')` and `clickEffect('liquid-glass' | 'gold-bloom' | 'ink-drop' | 'silk-sweep' | 'glyph-decode')`, built on that API and reading the surface's relief and depth, so one preset looks the same over a photo, a video or a background. `PREMIUM_HOVERS` / `PREMIUM_CLICKS` list them for pickers. Defaults were tuned by sweeping 13 parameter sets per effect over 6 surfaces (two photos, a video, two generated scenes, light and dark) and scoring the 1,422 frames with CLIP ViT-L/14 and the LAION aesthetic predictor, plus visibility and picture-preservation checks.
- **Backgrounds take a click of your own**: `tap` accepts a premium click by name or any field effect, replacing the preset's ring on scenes, simulations and fluid; `cursor` accepts the premium hovers by name. Both also work in a JSON `BackgroundConfig` and on `<asciify-background>`.
- `references/effect-recipes.md` in the skill: twelve worked effects for common asks (comet trail, chromatic lens, focus pull, press-and-hold charge, subject-only flash, depth parallax, glyph confetti, swirl, neon edges, rain ripples, smear, spotlight), each checked to compile.

### Fixed

- Depth-aware effects (`depth: true`, `tap: 'depth'`) now get a depth map on video too, refreshed a few times a second; before, only stills were read.

## 5.1.30 (2026-12-11)

### Upgraded

- **Page-aware click wave for `shockwave` (`tap: 'surface'`)**: when `clear` is a set of rects (the page's text line boxes), the simulation now reads them as the medium a press travels over. The wave slows as it nears a headline or button, bends round it instead of crossing it, and draws a lit contour along the content's edge as the swell arrives, shaded toward the light. Simulations can opt in through the new optional `Simulation.surface(mask)` / `wantsSurface()` hooks; the mask is only rebuilt while a wave is out.

## 5.1.29 (2026-12-11)

### Added & Upgraded

- **`SpatialUNetV2` (23.7 KB `int8`, Depth Anything V2 Large + BiRefNet Distilled on 2,400 Real Photographs with QAT)**:
  - Upgraded on-device monocular 3D depth, surface normals, and foreground subject segmentation from a 1-scale 3.1 KB network to a 3-scale encoder-decoder UNet with global scene context (`runSpatialUNet`, 16 physical input features, `24/32/48` channels).
  - Held-out COCO validation accuracy jumped from Pearson **`r = 0.5827 → 0.7081`** (**+21.5%**) and 3D Normal cosine **`0.9463 → 0.9643`** with **`0.0000`** quantization loss after `int8` QAT.
- **True 3D Depth-Plane Wave Propagation for `silkVeil()`**:
  - Replaced Silk Veil's radial expanding ring with true **3D depth-plane topological sweeping** (light sweeps across closest foreground relief → mid-ground contours → deep background), **3D geodesic click waves** that hug the clicked 3D subject before crossing depth cliffs, and **depth-plane cursor relighting**.
- **3D Depth, Normal & Subject Intelligence Across ALL `GlyphField` Hovers, Clicks & Custom Shaders**:
  - Added `depth?: boolean` and `tap: 'depth'` to `GlyphField` (`mountGlyphField` / `field.update`), plus `depth?: boolean` on `defineFieldEffect()`.
  - Built-in hovers (`lantern`, `loupe`, `reveal`, `fluid`, `trail`), built-in clicks (`tap: 'depth'` / `field.pulse()`), `scope: 'subject' | 'outside'` on opaque real photos, AND custom `defineFieldEffect({ depth: true })` shaders now natively receive `depth`, `subject`, `normal`, and `depthAt(uv)` in WebGL2 with zero runtime dependencies.

## 5.1.28 (2026-12-11)

### Added & Unified

- **3D Depth Relight (`effects.spatialLight`) Built Directly Into Studio (`/editor`) for Any Photo or Live Video**:
  - Added `effects.spatialLight` (`0..1`) to `StudioSettings` and `createStudioRenderer`, powered by our 3.1 KB GPU-distilled `SpatialMicroNet` (Depth Anything V2 + SAM 2.1 normals, depth, & subject separation, cached per still) and real-time 60+ fps Sobel relief normals for live video — stackable across all 51 Studio styles (`ascii`, `mercury`, `prism`, `foil`, `silk`, `stipple`, `engraving`, `braille`, `foveated`, `intaglio`, `dither`).
- **Full `<video>` & Video URL Support in `luxuryField()`**:
  - `luxuryField(el, { source })` now natively accepts both `HTMLVideoElement` (including pre-`loadeddata` auto-attach) and `.mp4`/`.webm`/`.mov` URLs alongside images and canvases.
- **First-Class Component Catalog & Agent Skill Promotion**:
  - Added `spatial-relight` (Photo 3D Relight), `luxury-field` (Luxury Optical Field), `dual-reality` (Dual-Reality Light/Dark PNG), and `variable-copy` (Readable Copy Portrait) as first-class entries in `skills/asciify-engine/references/components.md` and updated `ascii-globe` and `wrapped-field` references with `'mercury' | 'prism' | 'foil' | 'silk'`.

## 5.1.27 (2026-12-11)

### Added & Unified

- **Unified Luxury Optical Finishes Across ALL 25 Backgrounds, `GlyphField`, `wrappedField`, and 3D `globe()`**:
  - Extended `FIELD_SURFACES`, `WRAPPED_FINISHES`, `BackgroundConfig['finish']`, and `GlobeMode` with `'mercury'`, `'prism'`, `'foil'`, and `'silk'` directly inside the Retina `field-shaders.ts` composite pass (`0` extra passes, locked 120–240 Hz).
  - Every generative background (`background(el, { preset: 'caustics', finish: 'mercury' })`), every `GlyphField` / `wrappedField`, and the interactive 3D Earth `globe(el, { mode: 'mercury' | 'prism' | 'foil' | 'silk' })` now share the exact same luxury optical materials as Studio (`/editor`).
- **Dual-Reality Optical & ASCII Illusion (`dualRealityField`) & Readable Copy (`variableCopyField`)**:
  - Added explicit `backdropMode: 'split' | 'light' | 'dark' | 'checker'` (`setBackdropMode()`) with on-canvas surface proof badges and a Photoshop transparency checkerboard proving it is literally ONE semi-transparent PNG layer.
  - Upgraded optical contrast solver to pure `#fff`/`#000` span with 2nd–98th percentile normalization + S-curve shaping and replaced blocky `ASCII` fills with crisp `Asciify Optical` letterforms masked directly by exact dual-polarity alpha (`source-in`).
  - Upgraded `variableCopyField` density (`104` cols), percentile auto-levels, and subtle ambient depth bed so portraits & scenes read effortlessly while every word stays crisp and exportable.
- **Zero-Stutter Dirty-Driven Rendering for `infiniteAsciiCanvas`**:
  - Switched `infiniteAsciiCanvas` to on-demand dirty-driven frame scheduling (`0%` idle GPU burn) and expanded the 2-tap beveled-metallic medium LOD so panning/zooming 24–1,024 boards stays stutter-free.
- Re-exported `luxuryField`, `LUXURY_MATERIALS`, and `DualRealityBackdropMode` from `asciify-engine/components`.

## 5.1.26 (2026-12-11)

### Added & Optimized

- **4 Physically-Based 3D-Beveled Luxury Optical Materials (`luxuryField`, `LUXURY_MATERIALS`, Studio styles `mercury`, `prism`, `foil`, `silk`)**:
  - Built a 3D Beveled Normal-Mapped Glyph Atlas (`createBeveledGlyphAtlasTexture`) encoding crisp stroke alpha, Gaussian beveled elevation dome, and `(nx, ny)` surface normals into RGBA channels once at startup (~2.5 ms).
  - **Liquid Mercury (`style: 'mercury'`)**: Molten sculpted sterling chrome capsules + laser-etched 3D beveled typography lit by Cook-Torrance GGX specular & dual architectural studio softbox reflections.
  - **Prismatic Glass (`style: 'prism'`)**: Precision-cut architectural optical crystal lens tiles with real Cauchy R/G/B wavelength dispersion refraction, diamond edge glints, and frosted interior micro-typography.
  - **24K Gold Foil (`style: 'foil'`)**: Blind-embossed tactile cotton-rag paper relief hot-stamped with Ward anisotropic brushed 24K champagne gold leaf and recessed letterpress intaglio typography.
  - **Kinetic Silk (`style: 'silk'`)**: Grid-free GPU structure-tensor contour-flowing satin ribbons interwoven with iridescent micro-typography.
  - Runs in a single zero-allocation WebGL2 fragment pass (`<0.2 ms` GPU / `0.003 ms` JS submission, locked 120–240Hz) both standalone (`luxuryField`) AND directly inside Studio (`createStudioGpuLuxury` fast-path in `/editor`).
- **Zero-Lag Infinite GPU Canvas Overhaul (`infiniteAsciiCanvas`)**:
  - Added `mercury`, `prism`, `foil`, and `silk` natively to the single-context 1,000-board GPU shader with shared live cursor studio relighting across all visible artboards.
  - Pre-cached all WebGL uniform locations (`0` per-frame lookups), lowered default `maxTextureDim` to `512` (4× lower VRAM: `<48 MB` even on 1,024 boards), added fast medium/far GPU LOD branches, and fixed explicit-zoom camera centering.

## 5.1.25 (2026-12-11)

### Added

- **Foveated Neural Quadtree ASCII (`style: 'foveated'`, `foveatedAscii`, `toFoveatedAscii`, `inferSaliencyField`)**:
  - Distilled a 3.1 KB `int8` `SaliencyQuadNet` from `facebook/dinov2-small` multi-head visual attention + perceptual detail energy across 1,200 real photos (held-out detail Pearson `r = 0.9391`, MAE `0.0543`).
  - Adaptively subdivides any image into 3 hierarchical typographic scales — giant calm Swiss-editorial characters in negative space fracturing recursively into microscopic typography on faces, architecture arches, and wave crests — achieving `+8.5%` near SSIM and `+9.3%` far SSIM over uniform grids at 64% fewer glyphs than full fine grids.
  - Integrated directly into `asciify-engine/studio` (`STUDIO_STYLES`), `asciify-engine/components` (`foveatedAscii` with live pointer focus & PNG/SVG/HTML export), and pure headless Node/Edge (`toFoveatedAscii`).
- **Double-Strike Intaglio Overprint ASCII (`style: 'intaglio'`)**:
  - First-class Studio style compositing two GPU-calibrated sub-pixel offset characters per cell (`overprintAlpha = 0.58`) for rich letterpress tonal depth and unbroken diagonal contours across any photo, GIF, or video.
- **Single-Context Virtualized Infinite GPU ASCII Canvas (`infiniteAsciiCanvas`, `queryVisibleArtboards`, `LruVramTracker`)**:
  - Renders 1,000+ live ASCII artboards (and 10 GB+ lazy-paged media libraries) inside ONE shared WebGL2 context at unlimited native monitor refresh rate (120Hz/240Hz), with spatial frustum culling (`O(visible)`), strict LRU VRAM eviction (`maxVramMb`), zoom-adaptive LOD (`0.04×..6×`), and 5 native GPU shader styles (`foveated`, `intaglio`, `ascii`, `sextant`, `living`).

## 5.1.24 (2026-12-11)

### Improved & Added

- **Photo-to-3D Character Light-Field (`buildPhotoLightField`, `glyphLightField({ source })`)**:
  - `glyphLightField()` now accepts any user photograph (`source`) and lifts it cleanly into an interactive, rotatable 3D sculptural character relief via `SpatialMicroNet` depth + normals, with crisp non-overlapping Optical ASCII / Braille / Sextant / Micro-Dot shading and `exportPng()`.
- **Production Flow-Locked Video & Webcam (`asciiVideo({ flowLock: true })`, `flowLockedAscii`)**:
  - Wired optical-flow glyph stabilization directly into `asciiVideo()` via `flowLock: true` (full-color Optical ASCII with subtle backdrop glow).
  - Upgraded `flowLockedAscii()` with true source-color Studio rendering, `enableWebcam()` / `stopWebcam()`, cinematic panning photo `image` support, and `exportPng()`.
- **Studio-Grade Living Still & 5-Material Art-Director (`livingStill`, `materialArtDirector`)**:
  - Upgraded `livingStill({ finish: 'ascii' })` and `materialArtDirector()` to match Studio's fine Optical ASCII + blurred ambient glow craft (eliminating screen-door grid artifacts in architecture) and added `exportPng()`.
- **Real Production Exports for Dual-Reality & Variable-Font Copy (`dualRealityField`, `variableCopyField`)**:
  - Added `exportPng()` to `dualRealityField()` (ready-to-drop transparent dual-polarity PNG for GitHub READMEs, Discord, Slack, and light/dark sites).
  - Added auto-contrast percentile leveling, `exportHtml()` (real selectable variable-font HTML/CSS), and `exportPng()` to `variableCopyField()`.

## 5.1.23 (2026-12-11)

### Added

- **On-Device "Living Still" (`livingStill`, `inferMotionField`)**:
  - Distilled a 3.1 KB `int8` `MotionPriorNet` (`PyramidMicroNet`) from OpenCLIP ViT-B-32 + physical fluid flow across 1,200 real photos (held-out mask Pearson `r = 0.6691`, MAE `0.0885`) running in ~2 ms on CPU with zero ML dependencies.
  - Drives a 0.3 ms dual-phase seamless Eulerian WebGL2 flow-map advection shader (`finish: 'photo' | 'ascii' | 'sextant' | 'blueprint'`) that animates water, clouds, mist, and foliage endlessly while keeping faces, marble, and architecture locked solid, with interactive pointer/touch fluid wakes.
- **Semantic-Material "Art-Director" (`materialArtDirector`, `inferMaterialMap`)**:
  - Distilled a 3.1 KB `int8` `MaterialArtNet` predicting 5 semantic visual materials (`portrait`, `water`, `architecture`, `organic`, `atmosphere`; held-out top-1 `65.9%`, top-2 `84.3%`) to blend 5 bespoke Asciify techniques simultaneously in one 0.35 ms WebGL2 pass — with an interactive X-Ray / Photo inspection lens.
- **360° Interactive 3D Character Light-Field (`glyphLightField`, `unpackLightFieldPreset`)**:
  - GPU-compiled 3 ambient-occluded 1,200-splat 360° 3D sculptures (`winged`, `knot`, `nautilus`, 10.8 KB raw each, zero Three.js / zero `.glb`) rendered in one 120fps WebGL2 instanced pass with hardware Z-buffer occlusion, studio 3-point relighting, 4 marks (`ascii`, `braille`, `sextant`, `dots`), and smooth mouse/1-finger 360° touch orbit.
- **Flow-Locked Video & Camera ASCII (`flowLockedAscii`, `createFlowLockedTracker`)**:
  - Added fast 2D translational optical-flow glyph advection + GPU-calibrated edge/motion hysteresis cutting Lagrangian pan churn by 25% across realistic moving video/camera streams, with optional live split-screen Naive vs Flow-Locked comparison.
- **Dual-Reality Light/Dark Optical Illusion & Variable-Font Readable Photo Typography (`toDualRealityGrid`, `dualRealityField`, `variableCopyField`)**:
  - Exact dual-polarity `(ink, alpha)` solver (`1.000` Light & Dark reconstruction correlation) producing a single transparent Canvas or copy-pasteable SVG (`toSvg()`) that reveals Image A on Light surfaces and Image B on Dark surfaces.
  - `variableCopyField()` sculpts any photo using real readable brand copy / manifesto text via continuous variable-font stroke weight (`wght 200..900`) and perceptual opacity, plus an interactive optical reading loupe.
- **Shared `micro-net.ts` Runner**: Consolidated `PyramidMicroNet` inference across `SpatialMicroNet`, `MotionPriorNet`, and `MaterialArtNet`.

## 5.1.22 (2026-12-11)

### Added & Improved

- **Globally Optimal 3D OKLab Unicode Sextants, Quadrants & Half-Blocks (`toBlockGrid`)**:
  - Upgraded `toBlockGrid(..., { color: true })` from 1D scalar luminance splitting to an exact exhaustive 3D perceptual OKLab 2-color bipartition across all unique sub-cell bitmasks (all `31` sextant splits, `7` quadrant splits, and `1` half-block split), cleanly resolving isoluminant chromatic boundaries (e.g. red/teal, amber/cobalt) that 1D luminance splits average into grey.
  - Upgraded monochrome/Braille `diffuse` dithering to serpentine Floyd–Steinberg and `ordered` dithering to an 8×8 matrix.
- **Perceptual OKLab xterm-256 ANSI Quantizer (`gridToAnsi`)**:
  - `gridToAnsi(grid, { color: '256' })` now matches both the 6×6×6 xterm color cube (`16..231`) and the 24-step grayscale ramp (`232..255`) in perceptual OKLab, eliminating green/magenta tinting on neutral portraits and monochrome gradients.
- **Shape-Matched Japanese Kanji & Katakana (`toUnicodeShapeGrid`, `getUnicodeShapePreset`)**:
  - Added measured 3×5 stroke-coverage tables for 41 Japanese Kanji and 48 half-width Katakana (`asciify-engine/headless`) so CJK rendering aligns real strokes (`一`, `丨`, `丿`, `口`, `人`, `森`, `霧`) to image contours and edges with zero DOM dependencies.
  - Added `mode: 'sextant' | 'kanji'` to `contourField()` so full-color OKLab sextants and shape-matched Kanji run live at 120 fps in WebGL2.

## 5.1.21 (2026-12-11)

### Fixed

- **`semanticMorph` WebGL2 uniform precision**: Added explicit `precision highp int;` to both vertex and fragment shaders in `src/kit/semantic-morph.ts` so `uniform int uMark` links cleanly across ANGLE, Metal, and strict GLSL ES 3.00 drivers.
- **`contourField` source color vibrance**: Added balanced saturation lift when `ink: 'source'` is used in `mode: 'ascii'` so low-saturation coastal and portrait tones stay vibrant against darkroom grounds.

## 5.1.20 (2026-12-11)

### Changed

- **120fps WebGL2 Overhaul for `contourField` & `semanticMorph`**:
  - **`contourField`**: Replaced per-frame 6,000-call CPU Canvas loops with a one-time high-resolution Retina pre-bake + `<0.25 ms/frame` WebGL2 3D depth-refraction & studio normal-lighting compositor (`50–100×` faster on low-end PCs). `mode: 'ascii'` now uses Asciify's real 95-glyph 6D directional shape-matching engine (`Asciify Optical` / configurable `fontPreset`), `mode: 'braille'` renders true 2×4 sub-pixel Unicode Braille (256 patterns), and all modes preserve exact `object-fit: cover` framing.
  - **`semanticMorph`**: Upgraded from coarse `28×28` 2D ramp cells to **~3,000+ high-detail 6D shape-matched `Asciify Optical` glyphs** powered by hierarchical 2-level DINOv2 Semantic Optimal Transport (`<2 ms`, 100% bijective) and a single-draw-call WebGL2 instanced glyph-atlas renderer (`<0.25 ms/frame`) with organic curl-wave flight and zero idle GPU usage.
- **Real Glyph-Atlas ASCII Finish & Live CVD Preview (`ncaField`, `mountProceduralHero`, `spatialRelight`)**:
  - Replaced procedural line approximations in `ncaField({ finish: 'ascii' })` and `mountProceduralHero({ finish: 'ascii' })` with real `Asciify Optical` WebGL2 glyph-atlas sampling.
  - Added live GPU Viénot color-vision deficiency preview (`cvd: 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia'`) to `ncaField`, exact `object-fit: cover` UV framing to `spatialRelight`, 3 rich APF1 demo presets (`aurora`, `chrome`, `ember`), and automatic off-screen `IntersectionObserver` pausing across all Wave 2 canvases.

## 5.1.19 (2026-12-11)

### Added

- **Single-Photo → 3D Relightable & Spatial-Parallax Scene (`spatialRelight`, `inferSpatialField`)**:
  - Distilled a **3.1 KB `int8` Depth-Anything-V2-Large + SAM-2.1-Large Micro-CNN** (`SpatialMicroNet`, `src/kit/spatial-weights.ts`, `src/kit/spatial-field.ts`) that predicts per-pixel `[depth, normalX, normalY, subjectMask]` directly on-device in ~2 ms with zero runtime dependencies.
  - Held-out showcase benchmark vs Depth Anything V2 Large + SAM 2.1 Large: Pearson depth correlation **`0.5827`** (+48.1% over baseline; `wave-source` `0.7660`, normal cosine `0.9865`), Spearman **`0.5196`** (+49.8%), mean surface normal cosine **`0.9463`**, SAM 2 subject IoU **`0.5402`**, and foreground/background depth separation **`+111.9%`**.
  - Fused `inferSpatialField()` automatically into `silkVeil()`'s client-side `analyzeContentPixels()` so arbitrary user photos gain neural depth relief immediately without uploading anything.
- **`Asciify Optical` — GPU-Synthesized Perceptual Monospace Typeface (`fonts/asciify-optical.woff2` & `getGlyphPreset('asciify-optical')`)**:
  - Shipped a custom **12.2 KB `.woff2`** monospace typeface (`fonts/asciify-optical.woff2`) and matching `3×5` coverage/ink table (`getGlyphPreset('asciify-optical')`), perceptually evolved from DejaVu Sans Mono on GPU to maximize multi-scale tone range (`max ink 0.2458 → 0.3306`) and sub-cell edge sharpness.
  - Verified on Ubuntu Linux held-out `bench20` photos + lines + type (`100 cols`): `asciify-engine 5.1.18` built-in beats `chafa` (`0.217/0.613` vs `0.190/0.489` photos, `0.831/0.854` vs `0.815/0.835` lines) and `jp2a` (`0.165/0.403` photos, `0.806/0.775` lines, `0.756/0.758` type); pairing with `Asciify Optical` lifts close-up photo SSIM further to **`0.230`** (+21% over `chafa`, +39% over `jp2a`).
- **Form-Following 3D Contour Typography (`contourField`, `computeTangentField`)**:
  - New zero-dependency canvas engine (`src/kit/contour-typography.ts`) combining `SpatialMicroNet` 3D depth relief with structure-tensor tangent streamlines to render Living Copperplate Engravings (`mode: 'engraving'`), tangent-rotated `Asciify Optical` Flow ASCII (`mode: 'ascii'`), Braille (`mode: 'braille'`), and Luminous Stipple (`mode: 'stipple'`).
- **4 GPU-Distilled Neural Cellular Automata VFX Physics Shaders (`ncaField`, `ncaInk`, `ncaFerrofluid`, `ncaCaustics`, `ncaSilk`, `stepNcaCpu`)**:
  - 4 interactive WebGL2 reaction-diffusion / fluid / ferrofluid / caustics / liquid-silk neural physics models (`172 floats` / ~1.5 KB each) running at `<0.3 ms/frame` on low-end GPUs with multi-lobed hydrodynamic pointer ripples, 5 optical finishes (`grain`, `gradient`, `halftone`, `bayer`, `ascii`), WCAG 2.2 flash governing, and automatic 2D Canvas CPU fallback.
- **DINOv2-Distilled Semantic Optimal-Transport Morph (`semanticMorph`, `computeSemanticEmbedding`, `solveOptimalTransport`)**:
  - Compact `10→12→8` DINOv2-aligned patch descriptor (**5.1× higher** cross-image semantic correspondence over luminance matching) driving a bijective optimal-transport solver so ASCII characters, Braille, blocks, or dots physically fly along curved trajectories between semantically matched regions of any two images.
- **`asciify compress` — APF1 Zero-Bandwidth Procedural Video Codec (`encodeProceduralField`, `mountProceduralHero`, CLI `asciify-engine compress`)**:
  - SVD + Periodic Fourier Harmonic codec (`src/headless/procedural-codec.ts`, `src/kit/procedural-hero.ts`, CLI `asciify-engine compress`) turning looping hero videos into ~15–35 KB resolution-independent 4K/5K Retina WebGL2 heroes (`45.39 dB` PSNR, `0.9997` SSIM on benchmark loops) with live pointer wind and 5 finishes (`grain`, `gradient`, `halftone`, `bayer`, `ascii`).
- **Prosody-Aware Neural Voice & Audio-Choreography Engine (`createProsodyAnalyzer`, `fftBinsToLogMel16`)**:
  - Distilled **1.5 KB `int8`** causal `Conv1D(16→12, k=3) + GRU(12→12)` operating directly on Web Audio `AnalyserNode` bins in `<0.05 ms/frame` (`val Pearson r`: `energy 0.9965`, `transient 0.9957`, `tension 0.9206`, `warmth 0.9865`, `speaking 0.9974`).
- **Certified Live WCAG 2.2 Contrast, CVD & Seizure-Safety Guardrails (`WCAG_PALETTES`, `wcagContrastRatio`, `simulateColorBlindness`, `certifyPaletteAccessibility`, `wcagTextScrim`, `createFlashGovernor`)**:
  - Added 4 GPU-optimized **WCAG AAA** (`16.7:1–19.2:1`), Brettel/Viénot colorblind-verified OKLab palettes (`wcag-cobalt`, `wcag-amber`, `wcag-teal`, `wcag-paper` — bringing `SHADER_PALETTES` from 16 to 20) plus a W3C WCAG 2.2 SC 2.3.1 Three-Flashes slew-rate governor (`<= 2 Hz`).
  - Zero bundle bloat on existing entrypoints (`+0.0 kB` on `headless`, `field`, and `ditherPatternSvg`).

## 5.1.18 (2026-12-11)

### Improved

- **GPU-Baked 128×128 Toroidal Void-and-Cluster + Radial FFT Blue Noise & 3-Channel RGB/OKLab Decorrelation**:
  - Replaced the 64×64 blue-noise mask with an offline GPU-optimized **128×128** toroidal Void-and-Cluster + multi-level Parseval radial FFT mask (`src/studio/blue-noise.ts`), cutting low-frequency energy by **2.55× (-60.8%)**, improving radial isotropy by **34.5%**, and cutting 512×512 tiled periodicity by **5.51×** with zero runtime dependencies.
  - Added zero-byte dihedral 3-channel RGB/OKLab decorrelation (`blueNoiseRgbAt`, `BLUE_NOISE_RGB_OFFSETS`), reducing luminance-sum low-frequency error by **48.6%** across CPU `ditherPixels()` and WebGL2 `createStudioGpuDither()` (`gl.RGB8` 128×128 texture).
  - Upgraded `GlyphField`'s `mark: 'blue-noise'` composite shader (`FIELD_COMPOSITE`) to sample the 128×128 blue-noise texture directly via `texelFetch` (transferred on-demand to workers with zero bundle duplication).
  - Embedded a GPU-baked 256-byte **16×16** toroidal blue-noise micro-tile inside `ditherPatternSvg()`, cutting standalone `ditherPatternSvg` bundle size by **79%** (`7.6 kB → 1.6 kB` gzip).
- **Perceptually Optimized Glyph-Shape & Tone Tables (Beats `aalib`, `chafa`, `jp2a`, and Studio WebGL Heroes)**:
  - Calibrated default built-in `GLYPH_INK` / `GLYPH_COVERAGE` tables and added clipped-stroke shift penalties, 2D gradient orientation alignment, and edge-aware Floyd-Steinberg error damping across CPU (`toAsciiGrid`) and WebGL2 (`createAsciiGpu`), plus contrast-normalized `sample: 'shape'` matching in `GlyphField`.
  - Held-out benchmark improvements (20 unseen photos + line art + type, 100 columns):
    - `headless, shape` (built-in table, macOS): Photos `0.528/0.881 → 0.564/0.886` (+0.036/+0.006, beats `aalib.js` on 20/20 close and 18/20 both), Lines `0.849/0.935 → 0.890/0.934` (+0.041), Type `0.897/0.921 → 0.925/0.922` (+0.028).
    - `GPU text` (`createAsciiGpu`): Photos `0.527/0.877 → 0.564/0.885`, Lines `0.844/0.931 → 0.894/0.935`, Type `0.899/0.925 → 0.926/0.927` at 0.1 ms main thread.
    - `GlyphField` (`sample: 'shape'`): Photos `0.544/0.863 → 0.565/0.858` (ahead of `2025.unseen.co` on all 6 columns), Lines `0.865 → 0.884`, Type `0.899 → 0.917`.
    - Linux DejaVu held-out: Photos `0.466/0.813 → 0.550/0.873` (beats `aalib` at viewing distance), Lines `0.839 → 0.881` and Type `0.866 → 0.899` (beats `chafa` up close); LPIPS `-8.8%`, OKLab ramp RMSE `-7.3%`.
  - Added tree-shakeable zero-dependency font presets (`getGlyphPreset`, `GLYPH_FONT_PRESETS`) in `asciify-engine/headless` for `'dejavu'`, `'jetbrains-mono'`, `'geist-mono'`, `'fira-code'`, and `'liberation-mono'` (`0 B` added when unused).
- **Content-Aware Bilateral Pseudo-Depth, Optical Sweeping Light & `depthMap` Support in `silkVeil()`**:
  - Upgraded `analyzeContentPixels()` with a multi-scale Sobel/DoG structure tensor, GPU-calibrated convex weights (trained against Depth Anything V2 Large + SAM 2.1 Large), and a 2-pass edge-preserving joint bilateral filter (+27.3% Pearson depth correlation, +38.4% foreground/background separation, +73.6% silhouette boundary correlation with zero runtime ML dependencies).
  - Upgraded `variant: 'lumen'` WebGL2 shader with 3D depth-space normals, Fresnel contour rims, and Gemini-style sweeping volumetric light curtains that physically bend over foreground subjects.
  - Added optional `depthMap` option (`SilkVeilDepthMap`) and `handle.setDepthMap()` supporting both RGB-packed (`R=depth, G=subjectMask, B=rim`) and single-channel grayscale depth maps with `object-fit: cover` alignment.

## 5.1.17 (2026-12-10)

### Added

- **Zero-Gap MCP Core (`asciify-engine/mcp`) & Upgraded `asciify-engine mcp` Server**:
  - New zero-dependency, edge-safe `asciify-engine/mcp` entry powering both local stdio (`npx -y asciify-engine mcp`) and hosted Streamable HTTP (`https://asciify.org/mcp`) with zero drift.
  - Supports MCP `2025-11-25`, `2025-06-18`, `2025-03-26`, and `2024-11-05` with full `annotations` (`readOnlyHint`, `idempotentHint`, `openWorldHint`) for frictionless auto-approval in Claude Code, Cursor, VS Code, and Zed.
  - Added 4 v5 flagship MCP tools alongside existing media/diagram tools: `asciify_catalog` (all 25 backgrounds, 7 Retina finishes, 16 shader palettes, 23 charsets, 20 components, 19 dither engines), `asciify_recipe` (12 production recipes including background-respecting `footer-wordmark` with font-area hovers, `shader-background`, `hybrid-hero`, `silk-veil-reveal`, `ai-agent-ide`, `custom-hover-effect`, and `zero-webgl-dither`), `asciify_background_code` (framework code generator for React, Next.js, Vanilla TS, and `<asciify-background>`), and `asciify_dither_svg` (in-process zero-WebGL SVG/CSS dither generator).
  - Exposed shipped `SKILL.md`, `catalog.json`, and all 25 reference guides as native MCP resources (`asciify://skill`, `asciify://catalog`, `asciify://docs/<topic>`) plus 4 ready-to-run MCP prompts (`add-footer-wordmark`, `add-shader-background`, `add-ai-agent-ui`, `setup-asciify-mcp`).
  - Added `image/heic` / `image/heif` base64 support, CLI flag-injection protection on `asciify_image` `source`, and full unit tests (`src/cli/mcp.test.ts`).

## 5.1.16 (2026-12-10)

### Added

- **Agent-IDE Phototypeset Streaming (`transition: 'ink' | 'shutter'` + `inlineCode`) in `streamText()`**:
  - `transition: 'ink'` materializes arriving tokens natively at Retina DPI through a luminous pearl optical exposure wavefront and a precision `1.5px` optical laser beam caret — zero gibberish, zero layout shift, native kerning and selection.
  - `transition: 'shutter'` reveals tokens through a crisp horizontal aperture scanline (`clip-path`) with a specular leading edge.
  - `inlineCode: true` streams backtick-wrapped code symbols inside theme-adaptive `<code class="ascii-stream-code">` chips directly through the active optical wavefront, while `transition: 'decode'` drops tinted highlight boxes in favor of a pure monochrome Swiss micro-glyph frontier.
- **Full-Width HiDPI Optical Reasoning Field (`pulse | matrix | spectrum | scan`), Specular Label Shimmer & Live Thought Whispers in `thinking()`**:
  - Upgraded `indicator` into an edge-feathered HiDPI Retina optical reasoning field spanning seamlessly across full-width agent headers or inline badges in four precision modes (`pulse` fluid Braille wave, `matrix` sub-pixel anti-aliased LED dots, `spectrum` centered vector cadence bars, and `scan` anisotropic phosphor beam lattice — keeping `braille | lattice | wave | orbit` as backward-compatible aliases).
  - Added GPU-composited specular label shimmer (`shimmer?: boolean`) that stops instantaneously when streaming begins, plus `thought?: HTMLElement` and `handle.thought(line)` for smooth cross-fading chain-of-thought whispers before synthesis.

## 5.1.15 (2026-12-10)

### Improved

- **True Retina Per-Pixel Surfaces Across ALL 25 Backgrounds (Zero Pixelation, Zero Muddy Ground)**:
  - **Native Retina pixel evaluation for all 17 analytic GPU scenes**: `fieldCompositeShader()` now evaluates `flow`, `orb`, `drift`, `swell`, `caustics`, `contour`, `aurora`, `ripple`, `halo`, `interference`, `mesh`, `cascade`, `constellation`, and newly GPU-promoted `topographic`, `ribbon`, and `zine` directly at native Retina pixels (`gl_FragCoord.xy`) whenever `surface !== 'plain'` — eliminating coarse cell-grid upscaling and stair-stepping while keeping `plain` mode (`surface === 0`) lean with zero extra shader cost.
  - **4-tap C² cubic B-spline source sampling + full `finish` support on stateful simulations (`shockwave`, `estuary`, `capillary`, `fluid`)**: raised simulation source resolution for opaque finishes, wired `fluid` into all 7 `FIELD_SURFACES`, and calibrated clean darkroom floors so resting wind wisps, veins, currents, and folds emerge crisply from matte darkroom ground (`uRamp[0]`) with 24fps monochrome silver-halide film grain (`surfThermalGrain`).
  - **Seamless 360° `halo` corona & scroll-aware `clear` element tracking**: removed the `atan` horizontal seam in `halo` via periodic unit-circle ray sampling, added scroll syncing for `clear: HTMLElement`, and softened opaque shader intensity behind hero typography for crisp legibility.

### Added

- **Optical ASCII Write-Head Decoding (`transition: 'decode'`) in `streamText()`**: streams tokens directly through razor-crisp Retina optical glyphs (`standard` ASCII, `braille`, `blocks`, `kanji`, or any custom `charset`) with a luminous write-head frontier (`headColor`) and live animated Braille/block/ASCII caret — zero canvas blur, zero layout shift, works with or without WebGL2.
- **HiDPI Optical Reasoning Matrix (`indicator`, `style: 'braille' | 'lattice' | 'wave' | 'orbit'`) in `thinking()`**: renders a live Retina neural glyph matrix beside reasoning status labels that ripples smoothly while thinking and crystallizes into a calm settled Asciify mark (`∗`) when complete.

## 5.1.14 (2026-12-10)

### Fixed

- **Clear `GlyphField` `ramp` when switching from a multi-stop shader palette back to a single ink color**: `mountField()` (`gpu.ts`) and `mountSim()` (`sim.ts`) now pass `ramp: ramp ?? []` on refresh so selecting a single ink color (such as `#f3ba32` or Graphite) in `plain` mode immediately clears any previously active shader palette ramp instead of leaving the field tinted in the old gradient.

## 5.1.13 (2026-12-10)

### Added

- **False-Color Thermal Camera Shaders (`shaderArcs`, `shaderThermal`, `shaderPrism`) & 24fps Monochrome 35mm Film Grain**: added 3 new WebGL2 thermal heat-field styles (`'arcs'`, `'thermal'`, `'prism'`) to `wrappedField()` and `BACKGROUND_IDS` alongside 3 calibrated 5-stop false-color palettes (`'thermal-violet'`, `'thermal-lime'`, `'thermal-prism'`) on matte darkroom charcoal (`#1a1a1c`). Each preset frames your content with quiet grainy negative space through the middle, responds to pointer heat brushes, click blooms, and live Web Audio FFT, and composes cleanly across all 7 finishes (`grain`, `gradient`, `hybrid`, `ascii`, `bayer`, `halftone`, `plain`) and all 23 `CHARACTER_SETS` including Kanji and Braille.

## 5.1.12 (2026-12-10)

### Improved

- **Organic Liquid-Silk Click Bloom & Refined `zine` Harmonics in `wrappedField()`**: replaced the sharp bullseye shockwave ring on click with a decelerating, FBM-warped liquid swirl and subtle palette-warmth bloom that bends organically with the shader folds, and upgraded `zine` from geometric rings to flowing domain-warped interference silk curtains.
- **Full 5-Stop Palette Range Across Every Classic Background Preset**: lifted tonal headroom (`contrast` / `brightness`) and coupled multi-stop flowing color fields into `GlyphField`'s `uSurface` finishes so presets with subtle plain-mode tuning (such as `swell`, `drift`, `halo`, `shockwave`, `estuary`, and `capillary`) reveal all 5 stops of every `SHADER_PALETTES` gradient across `grain`, `gradient`, `hybrid`, `ascii`, `bayer`, and `halftone`.

## 5.1.11 (2026-12-10)

### Added

- **Editorial 35mm / Risograph Film Grain & 4 New Vibrant 5-Stop Palettes**: replaced float noise in `wrappedField()` with cryptographic-grade WebGL2 `uint` PCG3D 2-tap Gaussian film grain at native Retina pixel resolution (zero vertical scanlines, zero diagonal weave, midtone emulsion weighting, velvet blacks) and added `'wrapped-hyper'`, `'wrapped-sunset'`, `'wrapped-cyan'`, and `'wrapped-aura'` to `SHADER_PALETTES`.
- **Unified Composable Finishes Across ALL 21 GPU & Shader Backgrounds (`plain | ascii | hybrid | grain | gradient | bayer | halftone`)**: added transparent `'plain'` Asciify character finish to `wrappedField()` and the 4 shader presets (`shaderRibbon`, `shaderTopo`, `shaderZine`, `shaderGrain`), and added composable `surface` finishes (`FIELD_SURFACES`) to `GlyphField` (`mountField` & `simPreset`) so every classic preset (`shockwave`, `estuary`, `capillary`, `caustics`, `contour`, `swell`, `halo`, `drift`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, `topographic`, `ribbon`, `zine`, `wordField`) now renders in Plain transparent Asciify OR full-color 35mm Film Grain, Liquid Gradient, Hybrid, Shader Chars, Bayer 8×8, and 45° Halftone across all 13 `SHADER_PALETTES` and all 23 `CHARACTER_SETS`.

## 5.1.10 (2026-12-10)

### Added

- **Photo-Adaptive WebGL2 3D Depth & Relighting Engine (`variant: 'lumen'`) in `silkVeil()`**: auto-detects each photo's real key light origin, highlight color temperature, CSS `object-fit: cover` crop box, 3D depth planes, and per-pixel surface normals, sweeping an expanding volumetric light shell that bends across foreground subjects and architectural planes with perspective-warped 45° optical micro-dots, ASCII, Braille, Kanji, or Bayer 8×8 dither and fine analog micro-grain (with `'cloth'` preserved via `variant: 'cloth'` / `setVariant()`).
- **4 Flagship Full-Color GPU Shader Backgrounds (`shaderRibbon`, `shaderTopo`, `shaderZine`, `shaderGrain`) + `'grain'` 35mm film-grain finish**: added first-class full-color WebGL2 shader presets directly inside `background()`, `BACKGROUND_IDS`, `mountBackground()`, and `<asciify-background>`, supporting `finish: 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone'`, all 9 `SHADER_PALETTES`, optional `audio` / BPM reactivity, and all 23 `CHARACTER_SETS` with automatic square-cell `WIDE_FONT` rendering for Kanji and Katakana in `wrappedField()`.

## 5.1.9 (2026-12-10)

### Added

- **True 3D Fibonacci Geodesic Orb Sculptures (`style: 'moon' | 'ripple' | 'drape'`) & full 6-state conversational lifecycle in `voiceOrb()`**: added a hardware depth-tested WebGL2 3D point-cloud pipeline (`2,800` golden-angle geodesic vertices) for `moon` (orbiting crescent terminator sphere), `ripple` (3D normal-displaced standing wave crests), and `drape` (sculpted 3D pleated silk skirt dome), plus `speak()` and `error()` states (`idle | listening | thinking | speaking | done | error`) across monochrome Braun/alabaster, all 9 multi-stop `SHADER_PALETTES`, and `dots`, `braille`, and `ascii` point-sprites.

## 5.1.8 (2026-12-10)

### Added

- **Unified multi-stop `SHADER_PALETTES` across `background()`, `wrappedField()`, and `voiceOrb()`**: all 18 background presets now accept named 5-stop shader gradients (`'aurora'`, `'ember'`, `'cobalt'`, `'wrapped-acid'`, `'wrapped-solar'`, `'cyanotype'`, `'riso-vermilion'`, `'phosphor'`, `'editorial-ink'`) or custom 2–6 stop hex arrays via `palette`, flowing directly into WebGL2's `uRamp` color map across both `ramp` and `letters` textures.
- **Self-contained volumetric glow & shader styles in `voiceOrb()`**: `voiceOrb()` now renders its own built-in volumetric aura glow natively in WebGL2 (zero external CSS glow div or circular wrapper clipping needed), removes the solid circle plate under `dots`, `braille`, and `ascii` modes so floating characters form the true sphere silhouette, adds 3D spherical shader styles (`style: 'silk' | 'topographic' | 'ribbon' | 'zine'`), and supports live Web Audio `<audio>` / `AnalyserNode` binding via `audio`.
- **Smooth liquid `'gradient'` finish & safe media-element reuse in `wrappedField()`**: added `finish: 'gradient'` alongside `'ascii'`, `'bayer'`, `'halftone'`, and `'hybrid'`, plus all 9 `SHADER_PALETTES` and `WeakMap`-cached Web Audio `AnalyserNode` attachment for seamless track switching.

## 5.1.7 (2026-12-10)

### Improved

- **Pure 3D Organza Cloth in `silkVeil()`, 60fps WebGL2 `dots` & `braille` modes in `voiceOrb()`, and unclipped typography in `wordmark()`**: removed the sliding scan-bar overlay (`scan()`) from `silkVeil` so it stays focused on vivid content-aware 3D cloth ribbons; upgraded `voiceOrb()` `dots` and `braille` modes to render inside the same 60fps WebGL2 volumetric 3D sphere shader with ACES filmic lighting and crisp Fresnel rims; and fixed `wordArt()` vertical sizing so short `artHeight` canvases preserve full ascenders and descenders without clipping.

## 5.1.6 (2026-12-10)

### Improved

- **Volumetric liquid-glass `voiceOrb()` (`mode: 'silk'`), original photo preview in `dropzone()` (`preview: 'ascii' | 'photo'`), and vivid 3D content-aware `silkVeil()`**: added a 60fps WebGL2 ACES filmic marbled-silk glass sphere mode for `voiceOrb`, added `preview` / `setPreview()` on `dropzone` for real apps that keep the original photo after Asciify's optical reveal, and lifted `silkVeil`'s content-aware chroma and 3D cloth perspective.

## 5.1.2 (2026-12-10)

### Improved

- **Curated Asciify-native component catalog & skill reference (`skills/asciify-engine/references/components.md`, `kit.md`)**: added `silkVeil`, `waveTransition`, and `wrappedField` as flagship skill components with complete `silkVeil` options/methods documentation in `kit.md`, modernized all snippets to canonical v5 `asciify-engine/components` and `asciify-engine/backgrounds` imports, and distilled the component reference to 20 high-craft, unmistakably Asciify-native optical, media, shader, typography, and AI surface primitives.

## 5.1.1 (2026-12-10)

### Improved

- **3D depth-relief mask physics, volumetric wave-lights, and responsive mobile optics in `silkVeil()` (`asciify-engine/components`, `asciify-engine/kit`)**: `analyzeContentPixels()` now computes a smooth Gaussian-filtered 3D subject depth surface (`depth`, `depthGradX`, `depthGradY`) with bilinear sampling so the woven silk cloth physically wraps around faces, contours, and silhouettes like a 3D mask instead of floating flat. Added synchronized volumetric pearlescent travelling wave-lights (`screen` composite + specular mesh excitation) during `generating` and `refining`, plus proportional mobile density, displacement, and ambient bokeh blur scaling so compact viewports stay jewel-fine.

## 5.1.0 (2026-12-10)

### Improved

- **True 3D Organza Cloth Projection & Ambient Aura in `silkVeil()` (`asciify-engine/components`, `asciify-engine/kit`)**: upgraded `silkVeil()` with a real blurred ambient backdrop canvas sampled directly from the image, 4-edge feathered rectangular masking (keeping underlying subjects crystal-sharp instead of heavily blurred), gentle 3D perspective breathing & pointer tilt parallax (`float: true`), and an ultra-fine pinpoint micro-dot / ASCII / Braille / Bayer cloth mesh where steep 3D cloth folds naturally bunch into luminous moiré ribbons across shadows and contours.

## 5.0.1 (2026-12-10)

### Fixed

- **Fully flexible `topographic`, `ribbon`, and `zine` background presets (`asciify-engine/backgrounds`, `asciify-engine/kit`)**: rebuilt all three as native transparent `simPreset()` GPU simulations so they seamlessly inherit light/dark page themes, any custom `palette` / hex `ink`, all 23 character sets (`charset`), `mark` (`glyph`, `dot`, `bayer`, Studio render styles), `texture` (`ramp` / `letters`), custom `cursor` / `defineHover()` physics, headline `clear` zones, CPU 2D fallback, and universal optional `audio` / `bpm` reactivity instead of rendering rigid opaque shader backgrounds.

## 5.0.0 (2026-12-10)

### Added

- **Content-aware Silk Veil (`silkVeil`, `analyzeContentPixels` in `asciify-engine/components` and `asciify-engine/kit`)**: real-time Sobel edge + gradient + perceptual luminance + perimeter color analyzer draping a curvilinear 3D-warped lattice over any photograph with automatic ambient halo bleed and feathered edges. Adapts cleanly across `'dots'` (micro-dot caustic veil), `'ascii'` (any named or custom character set), `'braille'`, `'blocks'`, and `'dither'` (64-level Bayer 8×8 wave crests), with full lifecycle states (`generating` → `refining` → `done`), pointer wake/ripple physics, click shockwaves, and optional Web Audio / BPM reactivity.
- **Engine v5 module reorganization (`asciify-engine/backgrounds`, `asciify-engine/components`, and unified taxonomy on `asciify-engine`)**: cleanly separates all 18 curated backgrounds (`asciify-engine/backgrounds`) from all UI primitives & transitions (`asciify-engine/components`), and exports canonical grouped registries (`CHARSETS`/`CHARSET_GROUPS`, `STYLES`/`STYLE_GROUPS`, `HOVERS`/`HOVER_GROUPS`, `PALETTES`/`PALETTE_GROUPS`, `BACKGROUND_GROUPS`) from the root entry with 100% backward-compatible shims for `/kit`, `/core`, `/field`, `/hover`, `/studio`, `/headless`, `/model`, `/decode`, `/diagram`, `/react`, `/terminal`, and `/live`.
- **Editorial backgrounds unified in `background()` (`topographic`, `ribbon`, `zine`) + universal optional `audio` / `bpm` reactivity across all 18 presets**: `topographic`, `ribbon`, and `zine` are now first-class `BackgroundPreset` exports registered in `BACKGROUND_IDS` and `mountBackground()` with `audio: false` by default and optional `audio: HTMLMediaElement | MediaStream | AnalyserNode | { bpm, reactivity }` supported uniformly across every background preset.

## 4.48.1 (2026-12-09)

### Looks changed

- **Unbroken full-bleed clarity in `wrappedField` (`asciify-engine/kit`)**: replaced the rectangular `clear` blackout cutout with a subtle wide elliptical contour calm (`0.74 → 1.0`) so `ascii`, `bayer`, `halftone`, and `hybrid` fields flow continuously edge-to-edge with zero muddy box artifact behind overlaid typography.

## 4.48.0 (2026-12-09)

### Added

- **Editorial audio/beat-reactive ASCII & dither shader (`wrappedField`, `WRAPPED_PALETTES`, `WRAPPED_STYLES`, `WRAPPED_FINISHES` in `asciify-engine/kit`)**: 60 fps HiDPI WebGL2 procedural shader with three sculptural compositions (`topographic` seismic contour landscapes, `ribbon` nested FBM liquid folds, and `zine` kinetic optical-art moiré), four live Asciify finishes (`ascii` Retina glyph atlas, `bayer` 64-level ordered print dither, `halftone` 45° lithographic dot screen, and `hybrid` liquid ribbons with etched ASCII contours), six curated 5-stop palettes (`wrapped-acid`, `wrapped-solar`, `editorial-ink`, `cyanotype`, `riso-vermilion`, `phosphor`), live Web Audio `AnalyserNode` / `MediaStream` / `HTMLMediaElement` bass-mid-treble reactivity + synthetic `bpm` pulse mode, interactive pointer ripples, `pulse(x, y)` seismic shockwaves, `clear` headline safe zone, and automatic off-screen / reduced-motion handling.

### Looks changed

- **Asciify-native Retina ASCII font-atlas wave & 0.0px text calibration in `waveTransition` (`asciify-engine/kit`)**: `waveTransition` now defaults to `mark: 'ascii'` and `palette: 'ink'` (with `cyanotype`, `vermilion`, `brass`, `phosphor`, `glass`, and `prism` presets + custom `charset` and `cellSize`), crystallizing the curved Snell-refracted wavefront into razor-sharp Retina monospace ASCII glyphs over a smooth per-pixel refracted substrate with zero rectangular tiling. Fixed start/end DOM-to-Canvas text shifts by calibrating `captureElementToCanvas` to exact `alphabetic` baselines (`fontBoundingBoxAscent`/`fontBoundingBoxDescent`), per-line DOM `Range` width matching, inline SVG `Path2D` painting, and swap-duration container height locking.

## 4.47.0 (2026-12-09)

### Looks changed

- **HiDPI WebGL2 liquid-glass optical refraction in `waveTransition` (`asciify-engine/kit`)**: replaced the 2D mask wipe with a continuous dual-texture WebGL2 fragment shader that composites both the outgoing and incoming DOM views at up to 2× DPR (including backgrounds, gradients, borders, `<img>` with `object-fit`/filters/`mix-blend-mode`, live `<canvas>`, and exact wrapped typography) and sweeps a curved analytical liquid-glass wavefront straight across them with zero blank frames. Features Snell's-law surface-normal UV refraction bending on both views, 7-tap progressive directional optical blur, physical RGB Cauchy chromatic dispersion, dual-rim Fresnel specular caustics (calibrated for both dark obsidian and bright paper grounds), and quintic smootherstep motion.

### Added

- **`mark: 'glass'` (new default) and `palette: 'glass'` on `waveTransition` (`asciify-engine/kit`)**: pure crystal liquid optics with 1-bit anti-banding micro-dither, alongside optional razor-fine 2px photonic crest finishes (`'bayer'`, `'blue-noise'`, `'glyph'`, `'dot'`), plus `refraction` and `blur` tuning knobs and `data-wave-ignore` support for pinned overlays.

## 4.46.0 (2026-12-09)

### Added

- **Optical wave transition (`waveTransition`, `WAVE_PALETTES` in `asciify-engine/kit`)**: curved, fluidly rippled refractive wave transition across real HTML views with horizontal, vertical, and radial geometries, chromatic dispersion + bloom crest (`prism`, `brass`, `cobalt`, `ember`, `ink`, or custom stops), selectable `bayer` / `blue-noise` / `glyph` / `dot` render marks, spring-smooth settle, and automatic instant fallback under `prefers-reduced-motion` or missing WebGL2.
- **WebGL2 GPU video dither accelerator (`createStudioGpuDither`, `isGpuDitherAlgorithm` in `asciify-engine/studio`)**: accelerates ordered, 64×64 Void-and-Cluster blue noise, halftone, line, and radial video dithering onto WebGL2 at 60 fps with full linear-light γ 2.2 and perceptual OKLab palette matching directly in GLSL while preserving exact deterministic CPU output for stills and error diffusion.

## 4.45.0 (2026-12-09)

### Added

- **Perceptual OKLab palette matching (`asciify-engine/studio`)**: `dither.colorSpace: 'oklab'` maps pixels and palettes through Björn Ottosson's OKLab perceptual color space for accurate chromaticity and lightness matching in multi-color dithering (blue noise, error diffusion, Bayer, halftone, and Riemersma).
- **Riemersma (Hilbert-curve) dithering (`asciify-engine/studio`)**: added `'riemersma'` to `DITHER_ALGORITHMS` (19 algorithms total), traversing the image along a space-filling Hilbert curve with a 16-entry exponential error-history ring buffer to eliminate directional banding and grid seams.
- **Zero-WebGL SVG/CSS dither pattern generator (`asciify-engine/kit`)**: added `ditherPatternSvg`, `ditherPatternDataUri`, and `ditherPatternCss` for crisp, repeatable SVG/CSS dither fills (`bayer4`, `bayer8`, `blue-noise`, `halftone`, `lines`, `dots`) with zero GPU contexts, zero runtime JS on the page, and SSR safety.

## 4.44.1 (2026-12-09)

### Fixed

- Restored `BAYER[16]` declaration in `fieldCellShaderBase` (`asciify-engine/field`) for ordered glyph blending while keeping 64-level `bayer8` and pattern-free `blue-noise` in `FIELD_COMPOSITE`.

## 4.44.0 (2026-12-09)

### Added

- **Linear-light & serpentine dithering (`asciify-engine/studio`)**: `dither.linear` enables IEC sRGB EOTF linear-light quantization via a precomputed 256-entry LUT across all 18 algorithms for physically accurate shadow and midtone coverage; `dither.serpentine` alternates error-diffusion row scan direction with mirrored kernels to eliminate diagonal streaks in Floyd–Steinberg, Atkinson, Stucki, Sierra, Burkes and Jarvis while preserving exact legacy output when omitted.
- **Editorial print palettes (`STUDIO_PALETTES`)**: added `paper` (1-bit ink on warm bone), `cyanotype` (4-tone Prussian blue), and `vermilion` (3-tone risograph vermilion on cream).
- **GPU Blue Noise mark (`asciify-engine/field`)**: added `'blue-noise'` to `FIELD_MARKS` (`mark: 'blue-noise'`) using Interleaved Gradient Noise for pattern-free 1-bit perceptual GPU dithering at 60fps across `mountGlyphField`, `ditherImage`, and `background()`.

### Changed

- **64-level 8×8 Bayer in WebGL2 (`asciify-engine/field`)**: upgraded the GPU `bayer`, `dither`, and `tick` (`ditherGradient`) marks from a 16-level 4×4 Bayer table to an exact bit-interleaved 64-level 8×8 Bayer screen (`bayer8`), eliminating coarse 4×4 crosshatch blocks across gradients and photography.

## 4.43.0 (2026-12-06)

### Added

- **`asciify-engine/terminal`**: flicker-free, accessible terminal animation runtime (`createTerminalAnimation`, `diffTerminalFrames`) using DEC Mode 2026 synchronized output and inline row-diffing with automatic reduced-motion / non-TTY / `NO_COLOR` fallback; plus an asciinema v2 (`.cast`) parser, VT100/ANSI screen emulator (`parseAsciicast`, `replayAsciicast`, `terminalFrameToAsciiGrid`) and zero-JS CSS-animated SVG exporter (`asciicastToSvg`, `framesToAnimatedSvg`, `TERMINAL_THEMES`).
- **CLI `.cast` support**: `asciify-engine demo.cast -o demo.svg` writes a self-contained animated SVG, `-o demo.gif` writes an animated GIF, `-o demo.txt` writes the final plain-text frame, and running in a terminal replays the recording in place.
- **`asciify-engine/live`**: per-cell live-coding API (`evaluateCellFrame`, `mountCellProgram`, `liveFrameToText`, `liveFrameToAnsi`, `liveFrameToAsciiGrid`, `LIVE_PRESETS`) for generative ASCII art in browsers, Node and workers with hot-swap program updates and pointer tracking.

### Fixed

- `dusk` look prompt in `references/looks.md` now specifies 4:3 export sizes matching its 4:3 frame.

## 4.42.0 (2026-12-06)

### Added

- **21 artwork looks** in the skill's `looks.md`, one for each 4.40 style, each with its prompt and exact settings and shown at asciify.org/looks: Survey map (topography), Current (flow), Truchet weave, Drafting table (schematic), Pencil study (sketch), Neon sign, Synthwave (neon grid), Trellis (lattice), Heat map (thermal), Sun print (cyanotype), Dusk duotone, Pop art, Lo-fi, Keyboard (keycap), Isometric city, Comic panel, Screen print (posterize), Mezzotint, Sorted light (pixel sort), 3D glasses (anaglyph) and Corrupted (glitch). Every Studio render style has a look again.

### Looks changed

- `sketch` draws as a pencil does: one outline along each edge's ridge, where it drew parallel dashes across the edge's whole width, and hatching in long strokes that run on from cell to cell, crossed where the tone is strongest, where it drew a short dash a cell.

## 4.41.0 (2026-12-06)

### Looks changed

- **The 21 Studio styles of 4.40 on a light ground**, in one ink and in the source's colours, where several faded into the paper:
  - lines coloured from the source (`flow`, `truchet`, `schematic`, `sketch`, `lattice`, `mezzotint`, `glitch`, `topography`) darken with tone on a light ground, as they brighten on a dark one;
  - `anaglyph` and `glitch` multiply their two inks instead of adding them, and `neon` draws its cores in the ink;
  - `thermal`, `cyanotype` and `duotone` print opaque, `isometric` shades a dark ink in tints, and `lofi` picks darker colours.
- `comic` in one ink steps its tone in four flat fills with Ben-Day dots in the lighter half, on either ground; it stepped each channel, which tinted a grey ink.
- `topography` follows the softened tone, so contours stay apart at hard edges and keep one colour from cell to cell.
- Opaque cells (`thermal`, `cyanotype`, `duotone`, `warhol`, `posterize`, `pixelsort`, `comic`, `lofi`, `anaglyph`) meet on whole pixels, without hairline seams between rows.

### Changed

- `STUDIO_EXTRA_STYLES` labels `warhol` Pop art, and describes `comic` for either ink; the style ids are unchanged.
- `textWidth` and the diagram tools count columns by Unicode 17's East Asian Width, as Node 25 and current browsers segment: a symbol in text style (🌡 without its emoji selector) takes one column, and wide characters added since Unicode 15 (Tai Xuan Jing, Kana Extended-B, Tangut additions) take two.

### Fixed

- `toAsciiGrid` in `tone` mode draws with the default characters when `charset` is empty, where it wrote `undefined`.
- A `charset` with emoji or other characters outside the BMP is read by character: each cell is a whole emoji, and with `previous` a cell keeps its character by column.
- `toBlockGrid` diffuses for `dither: true`, as `toAsciiGrid` does, where it drew a plain threshold.
- A `glyphs` measurement changed in place is measured again rather than served from the cache.

## 4.40.0 (2026-12-06)

### Added

- **21 Studio styles** (`STUDIO_EXTRA_STYLES`, in `STUDIO_STYLES`, 45 in all), drawn a cell at a time and sharing hover, motion, masks, effects and export:
  - lines that join across cells: `topography` (contours of the tone, every fifth heavier), `flow`, `truchet`, `schematic`, `sketch`, `neon`, `neongrid`, `lattice`;
  - colour: `thermal`, `cyanotype`, `duotone`, `warhol`, `lofi`;
  - screen: `keycap`, `isometric`, `comic`, `posterize`, `mezzotint`, `pixelsort`, `anaglyph`, `glitch`.
  The colour and glyph styles use the Studio's characters, so every character set works with them.
- **GPU field finishes:** `post.vignette` (fades toward the edges over light and dark pages alike), `post.glitch` (bands slip sideways with a colour split), `post.dust` (film dust in the ink) and `post.tint` with `tintAmount` and `tintBlend` (`color`, `multiply`, `screen`, `overlay`). Off by default.

### Changed

- The Studio's browser test samples the develop motion after its hold.

## 4.39.1 (2026-12-06)

### Fixed

- `fixDiagram` lines up an ASCII table (`+----+`) across its header rule: the rule was read as the table's bottom, so a body cell that needed widening widened only the body. Boxes stacked one under another stay apart.
- An `<img>` field source is read again from its file only when it is on the page's own origin, which a Content-Security-Policy of `'self'` allows; another origin's image is read from the element, with no second request and no CORS or `connect-src` needed. A page that refuses the request (`connect-src 'none'`) sees one refusal, and the element is used from then on.

## 4.39.0 (2026-12-06)

### Added

- **`asciify-engine/diagram`** (experimental): text that lines up wherever it is shown. Columns are counted as a terminal counts them (CJK and emoji take two, accents and joiners none).
  - `fixDiagram(text)` lines up a box-drawing or `+--+` diagram whose edges wander, as model-written diagrams do: rows pushed out by emoji or CJK, right edges a space off, borders a dash off. Boxes, nested boxes, boxes side by side with arrows between them, titles in borders and tables with junctions. A box too narrow for its text grows; text is never cut.
  - `box(text, { title, border, align, width })`, `table(rows, { border, align, rules, maxColumnWidth })` (single, rounded, double, heavy, ASCII, none, or a GitHub markdown table) and `tree(paths | object)`.
  - `textWidth`, `padTo`, `wrap` and `graphemes` for layouts of your own.
- **`--fix [file]`** on the command line: a diagram from a file or standard input, lined up (`pbpaste | npx asciify-engine --fix`).
- **MCP tools** `asciify_fix_diagram`, `asciify_table`, `asciify_box` and `asciify_tree`.

## 4.38.0 (2026-12-06)

### Added

- **`measureGlyphs()` and `glyphs`** (`/headless`, experimental). Measures the font the text will be shown in (family, size, weight, background, pixel ratio) in a browser or worker, the way aalib measures its own, and `toAsciiGrid`, `imageToAsciiGrid` and the GPU converter match tones against it. The result is plain data, so it can be saved and used in Node. On the comparison benchmark's 20 photos never used for tuning, shape mode with the font measured is ahead of aalib on both measures on 19 of 20 (SSIM close 0.556 vs 0.454, far 0.910 vs 0.865) and ahead of every text renderer tested ([report](docs/benchmarks/2026-12-06-ascii-renderers.md)).
- **`asciify-engine mcp`** (experimental): the engine as a Model Context Protocol server on stdio, for Claude, Cursor, VS Code and other clients: `asciify_image` (images, GIFs, video, 3D models, URLs, built-in shapes or base64 attachments to text, SVG, HTML, JSON, a splash module, a PNG, or any file), `asciify_text` (FIGlet banners), `asciify_options` and `asciify_docs` (the shipped reference). `claude mcp add asciify -- npx -y asciify-engine mcp`.
- **`asciify-engine/react`** (experimental): `useAsciify(mount, options)` mounts any kit function, `background` or `mountGlyphField` on an element, sends changed options through `update()`, passes callbacks as stable wrappers and destroys on unmount (the mount function is read when the element mounts, so an inline arrow never remounts); `<Asciify mount={…} options={…}>` for markup. Safe under StrictMode and on the server, marked `"use client"`. React is an optional peer dependency, imported by this entry only.
- **Thirteen named character sets**, each ordered by measured ink: `bars`, `quadrants`, `katakana`, `matrix`, `dots`, `geometric`, `math`, `stars`, `circuit`, `numbers`, `binary`, `bourke` (Paul Bourke's 70 levels) and `terminal`. Everywhere a named set works: `-c`, `charset` on fields, backgrounds and kit components, and the Studio.

### Looks changed

- **Shape mode's tones** (`toAsciiGrid`, `imageToAsciiGrid`, the GPU converter, the command line): mid tones are asked a little darker, so a picture reads truer from a distance (a glyph's light adds up as light; targets were matched as seen). With the built-in table this alone took losses to aalib at viewing distance on the tuning pictures from 23 of 44 to 8. `gamma: 4 / 3` gives 4.37's tones. Tone mode is unchanged.

### Changed

- **Fields stop behind a full-screen modal dialog.** A glyph field, a kit component's paint loop or a CPU background whose part on screen is covered by the top modal `<dialog>` keeps its last frame and draws nothing until the dialog closes. Measured in WebKit on a phone profile, a component dialog on asciify.org opened with the cards behind it re-uploading their sources about 55 times a second (107 uploads in two seconds; 4 now). A small dialog that leaves a field in view does not stop it, and a field behind a dialog removed without closing starts again within a quarter of a second.
- **`<img>` sources decode off the main thread**, as URL sources already did: the file again from the HTTP cache, decoded on a worker (the element itself where the file cannot be read, such as another origin without CORS). An image that had never been painted (hidden while the field draws it, or below the fold) was decoded inside the texture upload: 16 to 18 ms on the main thread in WebKit for a 360 px photo, and a bitmap made from the element took about 70 ms in Chrome at 4× CPU. Such a field's first frame can arrive a frame later.
- **Pictures from the command line draw the named sets' symbols** (PNG, GIF, MP4, WebM, and the MCP server's PNG): dots, shapes, math, stars, box drawing and half-width katakana, from masks rendered from DejaVu Sans Mono and Noto Sans JP. They drew as `?` before.

## 4.37.0 (2026-12-06)

### Added

- **Eight more FIGlet fonts** for `--text` and the Studio's text tool: Banner3, Isometric1, Ghost, Graffiti, Larry 3D, Ogre, Bloody and Cyberlarge. The command line has 31; the Studio gains ANSI Shadow and Colossal too. Each loads only when chosen.
- **Decoded frames carry their size.** Every frame `decodeImage` returns has `width` and `height`, so a frame is pixels in itself: `toAsciiGrid(image.frames[0])`.

### Looks changed

- `ocean`: the moment of swimming before the first frame runs in steps three frames long, a third of the work in the frame the field mounts (about 35 ms on a phone before). The opening composition, and the still frame under reduced motion, differ a little.

### Changed

- The release workflow creates the GitHub release from the changelog, and warns rather than fails when the repository has no npm token.
- The README and the package describe the engine as the ASCII engine for the web and the terminal.

## 4.36.0 (2026-12-06)

### Added

- **`asciify-engine` on its own in a terminal** draws the Asciify mark in characters, lit from its cut-out and twisting open the way the site's header mark does, then says what the command does and lists commands to start with. It fits the terminal: the mark above the text where there is height, beside it where there is only width, and the text alone in a small one. With standard output in a pipe or a file, nothing changes.
- **A splash for your own CLI.** `-o splash.mjs` (or `.js`, `.cjs`, `.ts`, `-f module`) writes the art as a module with no dependencies. `print()` writes it in 24-bit or 256 colours, or as plain text in a pipe and under `NO_COLOR`, and leaves it out when the terminal is narrower than the art; `reveal()` sweeps a still in character by character, or plays an animation's frames, in place. 48 columns by default, with empty rows above and below trimmed.
- **Ink ramps.** `--ink` with two or more colours (`--ink '#1d4d2b,#3ccf7e,#e8ffd9'`) colours each character by its tone, from the first colour for the faintest to the last for the densest, in every format that has colour; a banner runs the ramp across from left to right. One `--ink` now colours ANSI and modules too, not only SVG, HTML and pictures.
- **`--relief`** lights flat art (a logo, an icon) from its own shape: bright beside its cut-outs, falling to a quiet tone at its outer edge. A flat logo was one character in one colour; with `--tone` its characters now follow the light, and a ramp colours them by it.
- **Named character sets** for `-c`: `standard` (` .:-=+*#%@`), `detailed`, `letters`, `technical`, `minimal`, `asciify`, `blocks`, `braille`, `fish` and `kanji`.
- **`--skill`** prints the agent skill from the installed package, its links made absolute so an agent can open the references from anywhere.
- An unknown flag names the one it was probably meant to be: `Unknown option --brail. Did you mean --braille?`

### Changed

- `--help` is set in sections, in two columns wrapped to the terminal (80 columns in a pipe), and styled in a terminal. Its section titles are in capitals (`USAGE` was `Usage`).
- In a terminal, messages are styled: notes dim, `Wrote` bold with the file's size, failures marked `Error`. In a pipe they read as before (`Wrote logo.svg (100×48).`, `asciify-engine: …`).
- In a terminal that does not set `COLORFGBG`, the command asks the terminal for its background colour and, on a light one, draws dark characters as `--light` would. `--light` and `--dark` still decide.
- Run on its own in a terminal, the command now exits 0 after the splash; it printed a usage line and exited 1.

## 4.35.0 (2026-12-06)

### Added

- **`flood(element)`** on `/kit`: a state change for a card, panel or button. `swap(render, origin)` turns the pressed control to a checker of characters, runs a crest of characters out from it that wipes the content, calls `render` once everything is covered, and resolves the new state behind the crest with a brief red and blue split, leaving a dotted trace round the edge that drains. The HTML stays crisp ahead of and behind the crest (it is masked, not redrawn); swaps queue, and `busy` is true while one runs. `palette` is `'prism'` (a spectrum, the default), `'ink'` (your text colour) or two to six colours; `press`, `fill`, `resolve`, `trace` and `split` time it. Under reduced motion, or without WebGL2, `render` runs at once. Meant for a confirmed change (book, pay, publish), not for tabs or likes. Experimental.
- **`dotMatrix(text)`** and **`pixelIcon(name)`** on `/kit`: figures and marks on a dot grid as crisp SVG in `currentColor`, with no GPU. Digits, `$ % + - / . , : ·`, a space and A B C K M on a 5 by 7 grid; marks `seal` (13 dots across with its check left unlit), `plus`, `check`, `x`, `alert`, `up`, `spark` and `dot`. `pitch`, `dot`, `shape`, `ghost` and `label` set them. `DOT_MATRIX_CHARACTERS` lists the characters.

### Looks changed

- `skeleton`: the characters are clipped to each block's real shape (its CSS radius, a true circle for an avatar, a pill per line of text), with a faint fill of the ink under them, so corners no longer step on the character grid. The `skeleton` baseline is unchanged.
- `tabs`: the row of characters along the pill shows only while it glides and condenses away as it lands, so at rest the indicator is a clean pill. It used to settle into a tapered line.
- `swipeDeck`: at rest the photographs themselves show, the top card crisp and the two under it dimmed and grey; they are drawn in characters once a card is taken, while it flings and while the next one rises.

### Fixed

- `tabs` no longer throws when a tab is chosen without WebGL2: the minifier had folded a guarded call into an unguarded one.


## 4.34.1 (2026-12-02)

The same code as 4.34.0, republished while npm was slow to list 4.34.0. No code changes.

## 4.34.0 (2026-12-01)

### Added

- **Backgrounds as data** on `/kit`: `mountBackground(element, config)` mounts a background from a plain JSON `BackgroundConfig` (`{ "preset": "halo", "palette": { "light": "#5b4bd1", "dark": "#8f80ff" }, "speed": 0.8, "clear": "h1" }`), so a background can live in a CMS field, a design-token file, a feature flag or a database row. The preset's code is fetched by id on first use, so a page downloads only the presets it shows. `set(config)` swaps in another config live (a new preset cross-fades), `config` reads the normalised one back, and `ready` resolves true or false and never rejects. `parseBackgroundConfig` checks a config from anywhere without throwing: wrong types and unknown keys are dropped and listed in `issues`, numbers are clamped, and nothing but data comes through. `BACKGROUND_IDS` and `loadBackground(id)` are for building a picker.
- **`<asciify-background>`** (`defineAsciifyBackground()`): a kit background as an HTML element for React, Vue, Svelte, Astro, a CMS template or plain HTML. Attributes are config keys in kebab case (`preset`, `palette`, `palette-dark`, `cell-size`, `clear` …), `config` takes a whole config, and the element's children sit on top. Before it is defined, and without WebGL2, it is a plain block holding its children, so it is safe to server render.
- **`clearShape: 'text'`** in a config: the engine measures the line boxes of the text (and the boxes of the buttons and images) a selector matches and keeps them current as the page scrolls, resizes, loads fonts or changes, so the text-shaped clear map needs no code of yours.
- **`font` and `fontWeight`** in a config: the background's characters in your brand's typeface.
- **Backgrounds without a GPU.** Where a browser has no hardware graphics (a virtual machine, a remote desktop, hardware acceleration turned off), `background()`, `mountBackground()` and `<asciify-background>` now draw the same scene or simulation as characters on a 2D canvas, instead of leaving the page plain. It covers every curated preset (`swell`, `drift`, `halo`, `caustics`, `contour`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, `wordField`, `fluid`, `estuary`, `capillary`, `shockwave`) and any preset made with `defineBackground` from a built-in scene. It keeps the clear zone (an element, text-shaped rects or the preset's own), the theme's ink, your characters and font, reduced motion (one composed frame) and the pause off screen and in hidden tabs; the simulations still answer the pointer and clicks. The scenes answer the pointer with a soft light and a click with a ring, shown inside a quiet zone as far as the zone allows; the named hovers (trail, fluid), bloom and the other finishing passes, and render styles other than characters and dots, are left to the GPU. Scenes draw twelve times a second and simulations twenty, a grid past 9,000 cells is coarsened, and a frame never takes more than a fifth of the time: a 1920 by 1080 background measured 9 to 16 % of the main thread in software-rendered Chromium (`npm run test:background-cpu`). `handle.supported` is true there and `handle.field` is null. `cpuFallback: false` (an option, a config key and an attribute) keeps the old behaviour, and a `poster` stands in for the CPU drawing when you give one.
- **One family of backgrounds.** The scenes (`halo`, `drift`, `caustics` ...) and the simulations (`shockwave`, `estuary`, `capillary`) now take the same choices, so only the motion differs between them:
  - **`texture`** (`'ramp' | 'letters'`, also a config key and an attribute): a ramp from empty to dense, or scattered letters lit by the tone. Any scene can be written in letters and any simulation in a ramp; each preset's default is unchanged. Dots have no texture and `fluid` keeps its own.
  - **Every background answers a click.** A click on the open ground now sends one ring through a scene preset, as the simulations already answered clicks. `tap: false` turns clicks off and keeps the pointer response; `cursor: false` still turns both off.
- **Three new hovers**: `cursor: 'gravity'` bends the field round a dark core with a bright rim, like a small black hole under the pointer, `'ripple'` sends rings out from the pointer, `'scatter'` shuffles the characters under it. On every background (scenes, simulations and `fluid`), in a config and as an attribute. They are field effects: `gravityHover()`, `rippleHover()` and `scatterHover()` on `/field`, each with live params.
- **`defineHover(spec)`** on `/kit`: a pointer response of your own in a few lines of GLSL, passed as a background's `cursor`. The same thing as `defineFieldEffect`.
- **Kit components' own animation is open.** Every component takes `timing: { speed, ease }`: `speed` scales everything it draws (0 holds it still, live with `update`), `ease` replaces the curve it eases with (a function, `cubic-bezier(...)`, `steps(n)` or a CSS keyword). And `draw(frame, draw)`, a hook on every frame: paint the component's own frame (at another moment, if you like), paint over or under it, or replace it. The whole-element fields and `navPill` take `timing`; `navPill` maps it onto its CSS transition. `cubicBezier` is exported. Checked in a browser by `npm run test:kit-timing`.
- **Agents can make their own.** A new skill reference, `make-your-own.md`, shows an agent how to write a background (a GLSL scene or a JavaScript simulation), a hover, a click or pointer interaction and a character set, with a worked example of each and the checks to run before shipping.
- **`defineBackground(spec)`**: your own preset, built the way the curated ones are. Give it a `scene` (one of the field's, or custom effects) with a ramp, a hover and any glyph-field tuning, or a **`simulation`** of your own for motion with memory: it implements `resize`, `step`, `render` and, to design the interaction, `move`, `press` and `leave`. It works wherever a built-in does, by name in a config through `mountBackground(el, config, { presets })` or the element's `presets` property, and on the CPU where there is no GPU.

### Changed

- **No runtime dependencies.** `npm i asciify-engine` now installs one package: about 5 MB on disk, where it was about 44 MB with `figlet`, `mediabunny`, `gifenc`, `gifuct-js` and what they bring. The parts of those libraries the engine uses for optional features (GIF decoding and encoding, MP4 and WebM export, figlet banners) are built, unmodified, into files of their own under `dist/vendor/`, each fetched only when its feature is first used, as before. Nothing changes in the API or in any bundle that does not use those features; versions are pinned per release and listed in `THIRD_PARTY.md`. The build fails if any published file imports a package by name.
- **`--font` on the command line** draws the 23 figlet fonts that come with the engine (Standard, Slant, Small, Big, Banner, Block, Bubble, Digital, Doom, Lean, Mini, Script, Shadow, Speed, Star Wars, Stop, Straight, Thin, 3-D, Univers, Wavy, ANSI Shadow, Colossal), by name in any letter case. Any other figlet font still works when `figlet` is installed beside the engine (`npm i figlet`); without it the command names the fonts it has.

### Behaviour changed

- **Clicks on scene backgrounds.** `halo`, `drift`, `caustics` and the other scene presets used to ignore clicks; a click on the open ground (not on a link, button or field) now sends a ring through them. They look the same at rest. Pass `tap: false` for the earlier behaviour.

### Fixed

- **Strict Content-Security-Policy.** The kit and `<asciify-field>` now set every style through the CSSOM (and the element's sheet as a constructed stylesheet), so they run under `style-src 'self'` with no `'unsafe-inline'`. Before, kit canvases were placed with a `style` attribute, which such a policy blocks: the canvas lost its position and the browser logged a violation. A browser test now mounts backgrounds under `default-src 'none'; script-src 'self'; style-src 'self'` and fails on any violation (`npm run test:background`).

## 4.33.0

### Added

- **`asciify-engine/headless`** (experimental): `toAsciiGrid` converts raw pixels to characters with no DOM, in Node, Deno, Bun, workers and edge runtimes; `gridToText`, `gridToAnsi`, `gridToSvg` and `gridToHtml` write it out. `'shape'` mode matches each cell's strokes against every printable ASCII glyph (measured from DejaVu Sans Mono) and fills flat areas from a fine ramp of symbols; `'tone'` is the classic ramp. Measured against aalib.js, ascii.rest, three.js and others on photos it was not tuned on: see `docs/benchmarks/`. `dither: 'ordered'` and `previous` keep video calm frame to frame. `ASCII_SYMBOLS` is a punctuation-only set. 4.7 kB gzipped. See `references/headless.md`.
- **Custom field effects** (experimental): `defineFieldEffect` with `displace` and `shade` GLSL snippets, live params (tween them with GSAP or Motion), the eased pointer, and up to four stacked; pass them as `effects` to `mountGlyphField` or `update`. A snippet that fails to compile is reported through `onError` and the field draws without it.
- **Fields drawn in a worker** (`worker: true`, experimental): the canvas hands its drawing to an OffscreenCanvas in a worker running the same engine, so uploading frames, matching characters, the hover and every draw happen off the main thread; the page passes on layout, visibility, the pointer, media preferences, a video's frames (VideoFrames) or a live canvas's (bitmaps, one in flight at a time) and glyph atlases painted with its own fonts. In Chrome's trace of the main thread (`node bench/screen.mjs`, CPU time, 5 runs), a live 1080p field takes 0.38 to 0.49 ms a frame against 0.53 to 0.65 for a rebuild of 2025.unseen.co's ASCII pass, the idle page alone being 0.35 to 0.40. Custom effects, element-following clear zones and other interaction targets keep a field on the page. `fieldWorkerSupported()` on `/field`.
- **`context`** on fields (`'auto' | 'shared' | 'own'`, default `'auto'`): a field of about 720p or more in device pixels draws with a WebGL context of its own, straight to its canvas (two at most a page), so a hero copies nothing per frame; smaller fields keep the page's shared context. A context a field made is given back when it goes, and own contexts step their render scale down under load as the shared one does.
- **Live field sources**: `live: true` for a canvas redrawn every frame (three.js, React Three Fiber, games, charts). The field uploads it each frame at the display's rate, and `redraw()` uploads it in the task that rendered it. Example: `examples/three-live.ts`.
- **`elementSource`** (experimental) on `/kit`: a live element as a field source, with its real pixels through HTML-in-Canvas where the browser has it (the element inside a `<canvas layoutsubtree>`) and a painted likeness elsewhere, kept in step as the element changes. `supportsHtmlInCanvas()` reports the API.
- **`sample: 'shape'`** on fields: each cell is read in 3 by 5 parts on the GPU and, among the characters near its tone, takes the one whose ink lies where the picture's light does, so type, line art and edges follow the picture instead of stepping by brightness. With `FIELD_PHOTO_CHARSET` it is ahead of the studio WebGL heroes measured (2025.unseen.co's ASCII pass, webgl-ascii-hero) on photos, line art and type, close up and at a distance. Cells under 8 device pixels and non-glyph marks sample as `area`.
- **`clear.pointer`** on field clear zones (and `pointer` on `{ element }` clears): how much of the pointer's response shows inside the zone, 0 to 1, default 0. The resting field stays quiet; the hover does not have to.
- **`imageToAsciiGrid`** on `/headless`: a video, image or canvas straight to characters in a page or a worker. The frame is drawn down on a 2D canvas first, so only a small picture comes back to the CPU; with `mode: 'tone'` it reads 2 by 2 pixels a cell, averaged exactly. A frame held by the GPU (video) waits for the GPU to draw it down: use `createAsciiGpu` there.
- **Tone mode reads edges** (on the CPU and the GPU): each cell's tone is taken a little steeper and pushed away from its neighbours' (a cell-wide unsharp mask), so strokes and outlines stay crisp. On the benchmark it is ahead of ASCII Magic and Devault on every picture at both distances, type up close included (0.881 to 0.889 against 0.875), and with `previous` tone cells keep their character over a wider margin (3.2 % of cells change a frame on a slow pan).
- **`createAsciiGpu()` and `imageToAsciiGridGPU`** on `/headless` (experimental): the same conversion run on the GPU with WebGL2, every mode and option (`shape` and `tone`, diffused, ordered or undithered, `previous`, `color`, light grounds, levels, contrast, gamma, charsets). Each cell is box-averaged from the frame's mip chain in linear light, levels are counted on the GPU, every cell is matched at once, and error diffusion is settled on the GPU in four passes (each cell taking the error its left and upper neighbours left in the pass before), which scores higher than walking it on the CPU. It works in a worker by default (the page hands over each frame as a `VideoFrame` or `ImageBitmap`; `{ worker: false }` keeps it on the page): in Chrome's trace a 1080p frame to 160 columns costs the main thread 0.4 to 0.6 ms in every mode, against 2.6 to 4.2 ms for ASCII Magic over the same 15 runs, and scores 0.596 / 0.884 on the benchmark's photos (`toAsciiGrid`: 0.592 / 0.879). `stats` reports each frame's main-thread and total time. Without WebGL2, past the GPU's texture size or with more than 127 characters, it falls back to `imageToAsciiGrid`; where workers are blocked, or the worker has no WebGL2, it runs on the page; a lost context falls back too.
- **Headless is faster and calmer.** Shape scores are three branch-free dot products a glyph against precomputed glyph tables; the matching loops were split into small functions the JavaScript engine keeps optimised, the perceptual curve became a table, and pixels are summed a row at a time: the same characters as before (a handful of cells differ by float rounding). With `previous` and ordered dithering, cells keep their character over a wider margin: a slow pan changes 3.8 % of cells a frame (was 8 %), below every generator measured, with the moving picture as faithful (0.923 against 0.928).
- **Cheaper field frames.** The pixel pass is compiled for the field's mark, with unused finishing passes left out (a software GPU draws 2.5 to 3 times as many frames); binds that change nothing are skipped; a moving source's frames are copied into the texture's storage rather than reallocating it (a 1080p upload went from 0.24 to 0.07 ms); uniforms are sent only when they change; the frame loop no longer copies or sorts arrays every frame.
- **`post` on fields: bloom, scanlines, grain, chromatic split and CRT curvature**, all on the GPU and all off by default. Bloom comes from each character's own light at cell resolution, blurred through its mip chain, so it glows from the highlights without washing the characters out and costs a few reads a pixel.
- **No main-thread stalls from playing sources.** A playing video or live canvas has its levels and hover scope measured from its own mip chain on the GPU, read back through a pixel buffer once a fence says the copy is done, so measuring never waits on the GPU (in the benchmark, frames that took up to 76 ms on the main thread at 1080p now take a few). Where float targets allow, a moving source's levels (a GPU histogram) and hover scope (keyed and feathered on the GPU) are measured without reading anything back at all. Its smaller mip levels are built only when a frame reads them. The read-back checks its framebuffer once, a field without a hover never reads its scope, and reads are at least 8 frames apart: a 1080p live field with the fluid hover costs about 0.9 ms of main thread a frame in the benchmark (was 3.9). `node bench/perf.mjs` measures frame cost at 1080p and 4K with 12, 4 and 1 px cells and the fluid hover running.
- `FIELD_PHOTO_CHARSET` on `/field`: a 24-step charset ordered by measured ink, for photos, video and 3D in a field (with `glyphScale: 1`). Against studio WebGL heroes (2025.unseen.co's ASCII pass, webgl-ascii-hero) it holds more of the picture at both distances; see `docs/benchmarks/`.
- **`toBlockGrid`** on `/headless`: sub-cell art, with several pixels in each character. `braille` (2 by 4 dots), `half` (▀ ▄), `quad` (2 by 2 quadrants) and `sextant` (2 by 3, Unicode's Symbols for Legacy Computing). With `color`, each cell is split into its lighter and darker pixels, which become its foreground and background colours (`grid.backgrounds`), as terminal image viewers draw it. Without colour, pixels are lit by tone, after levels, with error diffusion or ordered dithering. `gridToAnsi`, `gridToSvg` and `gridToHtml` write the backgrounds, and colour output counts a sextant as one cell. A picture smaller than the grid's dots fills every one of them (it used to leave empty dot columns).
- **`gridsToAnimatedSvg`** on `/headless`: grids as one animated SVG played by CSS alone, with no script, so it plays where an SVG is shown as an image (a GitHub README, a docs page). It loops or plays once and holds the last frame, and holds the first frame under `prefers-reduced-motion`.
- **SVG output draws block elements as shapes.** █ ▀ ▄ ▌ ▐, the eighths, quadrants and sextants become exact rectangles, and ░ ▒ ▓ become fills at 25, 50 and 75 %. Neighbouring runs are merged into one path per colour, so they tile with no seams or gaps in any font (`blocks: 'text'` keeps them as characters). `dark: { ink, background }` follows the reader's `prefers-color-scheme`, so one SVG suits a README in either theme, and `title` names it (otherwise it is `aria-hidden`).
- **The `asciify-engine` command** (`npx asciify-engine photo.jpg`): pictures, animations, video and 3D models to ASCII, in the terminal or as SVG, HTML, text, ANSI and JSON, with every mode (`shape`, `tone`, `braille`, `half`, `quad`, `sextant`) and colour (24-bit or 256, honouring `NO_COLOR`/`FORCE_COLOR`). It fits the terminal, and plays animations, video (through ffmpeg; `--webcam` too) and models full-screen on the alternate screen, drawn in place with synchronised output so frames never tear. A model turns with the mouse, the arrow keys and the wheel, and draws nothing while it is still. `-o loop.svg` writes an animated SVG, and `torus` is the classic spinning donut.
  - `-o art.png`, `.gif` or `.mp4`/`.webm` draws the art as a picture to post anywhere. The characters come from glyphs rasterised from DejaVu Sans Mono, with blocks, shades and braille as exact shapes, in the picture's colours over any ground or a transparent one. An animation becomes an animated PNG, a GIF (gifenc) or a video (ffmpeg).
  - One run takes many files, each to `-o 'ascii/{name}.svg'` or a folder, and carries on past any that fail.
  - `--crop` and `--flip` work on pictures and video, `--start` and `--frame` pick where a video starts or one frame, and `--threshold` sets where dots light in the sub-cell modes.
  - Video also plays from a URL or a pipe.
  - Naming a format (`-f text`) prints once and exits, even in a terminal, for scripts and agents.

  Images decode with no dependencies. sharp or ffmpeg, if installed, read the formats beyond those. See `references/cli.md`.
- **The agent skill asciifies attachments.** An agent with the skill turns a picture, GIF, video or 3D model the user attaches or links into ASCII straight away, with no flag questions first. It replies with text, keeps an SVG (animated where the source moves), and offers a picture to post. `npm run test:skill` runs every command the skill documents. See `references/convert-attachments.md`.
- **`asciify-engine/model`** (experimental): 3D models to ASCII in any runtime. `parseModel`/`loadModel` read glTF 2.0 and GLB, OBJ and MTL, STL and PLY:
  - glTF: node transforms, instancing, base colours and textures, vertex colours, quantised and sparse accessors.
  - PLY: point clouds and Gaussian splats.
  - Every format: normals worked out with a crease angle where a file has none.

  `renderModel` draws on the CPU, through a visibility buffer with each pixel lit once (key, fill, rim and highlight). It draws outlines where surfaces overlap and at sharp creases, so shape mode finds the edges. `modelToGrid` and `modelToGrids` convert in one call, with the light spread evenly over the character ramp. `modelSource` draws the same picture on the GPU into a canvas a glyph field reads as a live source: it turns, follows a drag or the pointer, holds still under reduced motion, and falls back to the CPU without WebGL2. `shapeModel` makes a torus, knot, sphere, cube or icosahedron. See `references/model.md`.
- **`asciify-engine/decode`**: image files to pixels with no dependencies, in any runtime (Node, Deno, Bun, workers and edge runtimes such as Cloudflare Workers, where sharp cannot run). `decodeImage` reads:
  - PNG and APNG, every colour type, bit depth and interlacing;
  - JPEG, baseline and progressive, any chroma subsampling, CMYK, with EXIF orientation applied;
  - GIF, every frame composited, with delays and loop count;
  - BMP, PNM and QOI.
- **`<asciify-field>`** on `/field` (`defineAsciifyField()`): a glyph field as an HTML element for any framework or none. Each attribute is a field option in kebab case (numbers, booleans, JSON for objects); `src` is the source, `aria-label` names it, and `worker` draws it in a worker. The `options` property takes what attributes cannot hold (elements, effects, clear zones), children are laid over the field, and `field` is the mounted `GlyphField`. Changes are gathered into one update, a move within the page keeps the field, and removal destroys it. Defining is explicit, so importing does nothing and server rendering is safe.
- STABILITY.md, SECURITY.md and CONTRIBUTING.md; visual baselines in CI (`npm run test:visual`); a comparison benchmark with other ASCII renderers (`bench/`, report in `docs/benchmarks/`).

### Looks changed

- `globe` (sphere style): lit from the upper left with a soft terminator, round dots batched by tone, a faint body and a thin atmosphere, quieter latitude lines, and `points` joined in order by great-circle arcs lifted off the surface with a pulse travelling along each; places glow in a soft halo. Same options.
- Scene backgrounds (`swell`, `drift`, `halo` and the other GPU presets): the pointer now shows inside their quiet middle and around the content they clear (`clear.pointer: 0.8`, new on field clear zones), and the lantern and trail answer more strongly, so the background visibly responds where people move. At rest they are unchanged.
- With `previous` (video, animation), a cell over nothing is always empty: it could keep a faint character, which left trails behind moving subjects. On the CPU and the GPU alike.
- SVG text keeps its spacing when the SVG is placed inside an HTML page (spaces are written as no-break spaces; HTML ignores `xml:space`).
- `gridToSvg` sizes cells from the grid's `cellAspect` (now recorded on every grid), so an SVG keeps the picture's proportions. It was 14 % too short for the default 1.93 cell. Grids made without one keep the old 0.6 em advance.
- Otherwise none. Every visual baseline (19 kit components, presets and field marks, light and dark) is pixel-identical to 4.32.9; `sample: 'shape'` and `post` have baselines of their own. A playing video's levels are measured from its mip chain rather than a 64 px canvas copy, which can move them by a step or two.

## 4.32.9

- Package description, keywords and README rewritten to describe the engine as it is today, for npm and for agents (context7). No code changes.

## 4.32.8

- README: the sponsors section shows a live picture from `https://cdn.asciify.org/sponsors.svg` (dark: `sponsors-dark.svg`), so the npm page shows current sponsors without a new release. No code changes.

## 4.32.7

- `shockwave`: the click front is a smooth circle again. The 4.32.6 warp bent it into lobes that read as snaking; the smoky look now comes from the wind itself: the rim lights the field's own streaks, so it shows as thin diagonal wisps along a clean ring, breaking into arcs as it fades.

## 4.32.6: the shockwave front spreads like smoke

- **`shockwave`'s ring is no longer a circle.** Its front is warped by a field of broad lumps in space (2–6 round the ring) that grows as it spreads and drifts downwind, so the outline billows and flattens in places instead of wobbling in place; the ring is carried a little downwind too. The rim's thickness varies round it, its leading edge is frayed letter by letter, and it is lit most where the wind's streaks are, so it reads as wisps of lit smoke. Matched to the reference by outline: deviation from a circle about 0.11 of the radius (reference 0.11) and the same share in modes 2–6. The lumps move continuously with the wind and the ring, so nothing shimmers; every press has the same character and only the pattern changes.

## 4.32.5: shockwave matched to its reference by measurement

- **`shockwave`'s ring has the reference's cross-section.** The default tap lights a dense band of letters about 3% of the stage height across (25 px at 800 px tall): flat and bright for about 1.2% of the height behind the front, a crisp outer edge, a short ramp in from the inside. A broad, dimmer band of lit streaks trails it by 0.3–0.5 s and the disc between holds a faint fill, as in the reference. The radius follows `0.436·H·(1 − e^(−(t + 0.09)/0.82))` and the rim fades as `e^(−(t/1.6)²)`; a few small breaks early, opening into arcs as it fades. Fitted to the reference's per-cell tone maps: radial-profile error 0.15 of the rim's peak (4.32.4: 0.42).
- **The resting wind is fainter.** The streaks' idle tone is cut to about a third, so the ground sits as low as the reference's and text over it reads clearly.

## 4.32.4: a finer shockwave ring

- **`shockwave`'s ring is thin and crisp.** The default tap now lights a narrow band of whole letters, about a row and a half, at a nearly even brightness with a short antialiased edge on both sides, instead of a soft three-row glow. It holds together through the first second with only small, irregular breaks, then frays into arcs from about 1.3 s as it fades. The streaks just inside it light faintly for the first second. Timing, radius curve and stacking are unchanged from 4.32.3.

## 4.32.3: an organic shockwave ring

- **`shockwave`'s tap is a ring of lit letters, not a drawn circle.** The default `tap: 'ring'` lights the field's own fixed letters in a band two to three rows thick, slightly out of round, bright in clumps and thin in places (low-frequency noise round the ring plus each letter's grain), with the streaks inside lighting for a moment as it passes. It opens on `r = 0.43·H·(1 − e^(−(t + 0.1)/0.85))` (H the stage height) and fades as `e^(−(t/2)²)`; as it fades its thin places open and it breaks into arcs that dissolve, gone by about 4 s. Every press has the same timing and character; only the patch pattern changes. Still one ring per press, no echoes or bounce; presses stack screen-blended and past four the oldest fades out quickly. `tap: 'surface'` is unchanged.
- **The `shockwave` cursor glow is smeared along the wind.** The brush is stretched along the streaks, with a longer tail downwind, so the cursor brightens the streaks near its path rather than a round spot.

## 4.32.2: text-shaped clearing

- **Backgrounds keep clear of text, not of an oval.** `background(el, { clear })` also takes rects in viewport CSS px, or a function that returns them (such as every line box of the copy from `Range.getClientRects()`). The field quiets only right behind each rect and keeps flowing round and between the lines, bending a little away from their edges, so it fills the whole viewport instead of leaving a hole in the middle. Taps and the cursor's glow pass behind the text, quieted by the same map, never stopped at a hard edge. Tune it with `clearPadding` (px fully quiet round each rect, default 8), `clearSoftness` (px the quiet falls off over, default 28) and `clearStrength` (0–1, default 0.85). A function is read once per drawn frame and the field wakes on scroll, so return the same array until something moves; the map is rasterised on the CPU only when the rects change and sampled as one small texture. An element still clears a soft oval as before.
- **Glyph field `clear: { rects, padding, softness, strength, bend }`.** The same text-shaped map on `mountGlyphField` and every field-driven kit piece.

## 4.32.1: one clean, consistent shockwave

- **`shockwave` taps are a clean ring by default.** One pressure front with the same shape and timing on every press: it expands fast and eases out (quint-out), a crisp rim with a sharp leading edge lights the streaks it passes and the streaks just behind it glow a moment, all faded out by 1.6 s. No reflections, secondary rings, ringing or bounce-back; the wind leans it a touch downwind as it opens but it never wobbles. Presses stack screen-blended, so overlaps brighten without burning out; past four at once the oldest fades out in 0.18 s. `tap: 'surface'` keeps the 4.32 wave over the wind as an opt-in. The background's `tap` option now defaults to each preset's own (`shockwave` `'ring'`, `estuary` and `capillary` `'surface'`).
- **`shockwave`'s cursor speaks the same language.** A soft round brush stamped evenly along the path brightens the streaks by how fast the pointer moves (speed smoothed, so the glow does not flicker with the event rate), never stacking past that level, and fades on the rings' clock. No more beads on fast moves or extra brightness from more pointer events.
- **Surface taps settle instead of bouncing.** `estuary` and `capillary` calm the wave behind its front, so one front crosses the field and the drop does not keep ringing. Over a photo or video the wave has no pull back to rest (the source of the bounce), is calmed behind the front, damps faster on water, sky and ground, and the subject's outline and strong edges hold it back softly enough to wrap it without throwing echoes back.

## 4.32: surface-aware taps, fish and kanji charsets, charset on every component, ocean accents, navPill, matched event-site pieces

- **Two new character sets, `fish` and `kanji`.** `CHARACTER_SETS.fish` is the ocean's letters as a ramp (` .'-,:;txoSX%#8@`); `CHARACTER_SETS.kanji` (Kanji (Japanese)) is common Jōyō kanji from the lightest strokes to the heaviest (` 一二人小大中日本目田長間語書曜驚霧`). Both are ordered by measured ink like every other set, and work in the Studio, the glyph field, backgrounds and every kit component. `resolveCharset(name | chars)` is exported from `/core` and `/kit`.
- **Full-width glyphs.** Kanji, kana and Hangul draw in square cells (`cellAspect` rises to 1 for a mostly full-width set), set in the system Japanese faces (Hiragino Sans, Yu Gothic, Noto Sans JP) so they take their Japanese forms, and fitted evenly to the cell, never squeezed or clipped: in the glyph-field atlas, the Studio renderer and the core renderer.
- **`charset` on every kit component.** A named set or your own characters. Components that draw characters keep their mark (the ocean's tiles take kanji); components drawn in marks (`ditherGradient`, `ditherImage`, `globe`, `morphField`, `cursorTrail`'s spray) switch to glyphs. A given `charset` is kept over `setGlobalLook`; `decode`'s scramble flips through it; `thinking` and `streamText` roll through it. The ocean follows the global look's characters in its own tiles; `fish` and `kanji` count as ramps, not words, so fields set in them take the look.
- **`ditherGradient` redone.** A printed glow: a smooth wash through a warm colour ramp (`colors`, default ember to cream on a dark ground, peach to flame on a light one; `DITHER_RAMPS`) under a fine screen of upright ticks that step through four strengths by an ordered dither and melt into the core. Slower, non-looping drift and breath; the first light leans to the pointer and a soft light trails it (`pointer`, default 0.4). Default `base` 0.14, `follow` 0.05.
- **Field `ramp`.** A gradient map in ink colour mode: two to six stops the tone runs through instead of one ink. The `tick` mark draws its wash in the ramp and its ticks a step up it.

- Taps read the surface they land on. A click on `shockwave`, `estuary` or `capillary` sends a damped 2D wave over the preset's own field instead of a fixed ring: `shockwave`'s front is carried downwind, slows and buckles in dense gusts and lights the streaks it crosses; `estuary`'s slows in the dense currents and lights them along their contours; `capillary`'s runs along the veins. Over a photo or video, a press (and `pulse()`) on the glyph field sends the wave over the picture: fast over water, sky and smooth areas, slow on detail, held back by edges and the subject's outline so it wraps round the subject; water rings with glints, sky swells, busy ground shudders briefly, shaded by the photo's own light. The medium follows a video frame by frame. `tap: 'ring'` (background option and field setting) keeps the plain ring; the field also takes `tap: 'none'`. Skipped under reduced motion.
- Field: `glyphOrder: 'scatter'` gives each cell one fixed character picked from the charset and lets the tone set its opacity, so a field of letters glows and fades like a lit screen of type (fades toward the ground in light and dark themes alike). A field of scattered letters takes the global look.
- Field: `mark: 'inlay'` sets each character into a gapped tile shaded by the tone, dark letters in light tiles; faint cells keep a speck of a character and empty ones a hairline grid.
- `ocean` redrawn: inlaid tiles in 15 px cells with a letter ramp (`' .\',:;-toxXS%#8@'`), sharks shaded from dark flanks to a light back, larger and bolder with wider pectoral fins and a stronger bend through turns; default cast three sharks, a hammerhead and two schools; a press's ring is a faint shimmer of specks.
- `estuary`, `capillary` and `shockwave` redrawn as a dark screen of scattered letters (`a-zA-Z0-9`, 5 × 10 px cells, opacity carrying the tone): `estuary` is smoke-soft warped currents the cursor stirs and lights along their own contours, fading over two seconds; `capillary` a faint network of veins (warped cell walls with a soft shaded side) where the cursor and clicks light the veins and the light runs along them; `shockwave` wind streaks drifting in gusts, the cursor brightening them, a click sending one ring that eases to a stop and fades.

- `ocean` closer to its reference: sparse coloured letters, tinted tiles and white glints twinkle across the bodies (`accents`, on by default, or a share up to 0.3); tiled cells flicker through dense letters (`X S % # 8 @`) while the tile carries the tone; tiles are brighter; schools are faint one-cell dashes in wider, denser shoals (default five schools); bodies are read at each cell's centre so edges are crisp, and a small or distant shark keeps a solid run of tiles at any cell size (the floor on body, stalk and fins follows the cell).
- Field: `accents` and `shuffle` for `mark: 'inlay'`; `sample: 'point'` reads the source at each cell's centre for crisp tiled shapes; `cellSize` can go down to 1.
- Field: `mark: 'tick'` (a smooth wash under a fine screen of short upright ticks) and `mark: 'bayer'` (one gapped square a cell, empty, half or full by an ordered threshold, a faint dot in empty cells).
- Field: `glyphOrder: 'text'` keeps every letter and lets the tone set its opacity, so words fade softly toward the quiet edges instead of thinning out.
- `globe` draws its land as square dots set on the sphere (rows along the latitudes, crowding toward the rim), each sized and shaded by how squarely it faces you, with hairline latitude and longitude lines and a faint far side (`dots: 'sphere'`, default; `'field'` keeps the old screen-grid look; `spacing`). It turns eastward as the Earth does, so a positive `speed` now drifts the land to the right. Coastlines are read between the land map's cells, so they curve.
- `morphField`: stripes 5.5 px apart at 45° by default (11 px cells), bolder contrast, 4.2 s holds and 0.75 s morphs; `grid` lays a fine square-dot grid on the ground.
- `ditherGradient` defaults to the `tick` mark and a wide, low glow from the bottom edge; lights take `aspect` for elliptical glows.
- `ditherImage` defaults to the `bayer` mark in 6 px cells.
- `decode` with `scramble` now scrambles the element's own HTML text, in its font and size, with no field: a front sweeps left to right into flickering letters of another alphabet (Han added to `SCRAMBLE_SCRIPTS`) and a trailing front sets the real letters down. `cycle` greets through a list of words, each change sweeping from the old word to the new one in the new word's alphabet, holding for `hold` ms.
- `cursorTrail` `spray`: square, hard-edged hatch patches snapped to the cells; the selection box is a hairline with a corner tag; tags are the ink's text on a translucent wash and hold before fading; `ambient` sprays patches, tags and now and then a box across the viewport on its own.
- `wordmark` `assemble` gathers from finer pieces.

- New in `asciify-engine/kit`: `navPill(nav, options)`, a soft pill behind a nav's links that slides to the hovered or focused link and fades when the pointer leaves (plain DOM; `selector`, `color`, `padding`, `duration`, `to()`).
- `ocean`: bodies lean toward a bluish grey (`tint`, default `#8a96b8` at 40%, `false` for the plain ink); brighter tiles with lighter letters set in them; shallower depth by default (`depth` 0.35), so far sharks shrink less.
- Field: `linePitch`, `lineWeight` and `sparkle` for the line marks; `textRepeat: 'row'` sets one word of a `glyphOrder: 'text'` charset a row, repeated, rows taking the words in turn. The `tick` mark's ticks are pairs of small square dots.
- `morphField` defaults to one bold stripe a 6 px cell whose width steps cell by cell, with a few twinkling specks; `ditherGradient`'s glow has a full, flat core.
- `globe`'s squares land on whole source pixels, so they read solid. `cursorTrail` spray patches vary cell by cell, so the hatching breaks into stepped segments.
- `wordmark` `assemble` moves one field cell at a time, left to right with a little jitter, by whole cells, so every frame shows crisp characters.

## 4.31: ocean, and backgrounds you play with (estuary, capillary, shockwave)

- New in `asciify-engine/kit`: `ocean(el, options)`, an ocean seen from above drawn as characters: fish, sharks, hammerheads, manta rays, jellyfish and schools of small fish, each a procedural body that swims with a travelling wave, steers, wanders and schools, in depth layers. The cursor scatters small fish and sharks turn to investigate; a press sends a ripple. Options `creatures`, `speed`, `density`, `depth`, `palette`, `background`, `interactive`, `ripples`, `edges`, `seed`, `layer`, `label`; handle `add`, `remove`, `count`. Shared GPU context, posters, still under reduced motion, paused off screen, deterministic for a seed.
- New background presets you play with, each a simulation drawn into the field's source (every mark and charset, theme ink, faint by default, still under reduced motion, no frames once settled): `estuary` (soft blotches the cursor stirs into swirls), `capillary` (a faint network of branching veins; new veins sprout toward the cursor and burst from a click, then fade) and `shockwave` (a click sends rings of characters outward, a front and two echoes; the cursor leaves gusts). Use `setPreset` for a mode switcher.
- Skill: kit.md "Ocean" and "Interactive simulations", components.md `ascii-ocean` and `stir-grow-ripple`, applying-asciify.md, scenario prompts 22 and 23.

## 4.30: event-site pieces — morphField, globe, ditherGradient, ditherImage, scramble, assemble, spray

- New in `asciify-engine/kit`: `morphField` (frames, including drawing functions and video, that morph into one another as hatched lines or any mark; `next`, `go`, `onChange`), `ditherGradient` (soft lights as a two-tone dither on the element's own background, leaning toward the pointer), `globe` (a globe of dots with land, ocean, graticule and far side, turning, draggable, with `points` and `rotateTo`; built-in Natural Earth land mask, 2.7 KB) and `ditherImage` (an image in a brand's two tones as dither, pixels, dots or engraving, developing in when visible or with scroll).
- `decode`: `scramble` flips the headline through other alphabets (`SCRAMBLE_SCRIPTS`, or your own) before landing, drawn by the field in the element's font; `trigger: 'scroll'` ties the decode to scroll position and idles while the page is still.
- `wordmark`: `assemble: 'visible' | 'scroll'` gathers the word out of scattered pieces as it comes into view.
- `cursorTrail`: `style: 'spray'` sprays patches of diagonal hatching round the path and draws a hatched box while dragging; `readout: true` adds coordinate tags.
- Field: `markAngle` sets the screen angle of the line and print marks (default -35, as before); `glyphOrder: 'text'` reads the charset in order along each row, so repeated words stay legible as text-as-art.
- Skill: kit.md "Event-site pieces" with an event-site header, hero and footer recipe; applying-asciify.md section 9b; scenario prompts 20 and 21.

## 4.29: cursorTrail's trail is the field trail

- `cursorTrail({ style: 'trail' })` now draws the same ink trail as a kit field's `hover: 'trail'` (the wordmark's), with the wordmark's glyphs, so the page cursor and a field's own trail read as one. New `trail: { strength, radius, span, cell }` sizes it to match a given field: `span` is that field's shorter side and `cell` its longer side / 128, in CSS pixels. Still idle once the last character fades. `wake`, `water` and `sparkle` are unchanged.
- `InkTrail` takes an optional `span`, the cells its brush is measured against.

## 4.28: cursorTrail, an ASCII cursor for the whole page

- New: `cursorTrail()` in `asciify-engine/kit` puts a page-wide cursor trail on any site in one call: `cursorTrail({ style: 'trail' | 'wake' | 'water' | 'sparkle', ink, charset, cellSize })`. One fixed, click-through layer on the shared GPU context, mounted on the first pointer move and drawing only while something fades. Off on touch, under reduced motion and in hidden tabs; quiet over inputs, dialogs and `[data-ascii-cursor-skip]`. Returns a handle with `update`, `clear`, `pause`, `play` and `destroy`.

## 4.27.1

- Fixed: kit components drawing an `<img>` that uses `srcset` (compare, image accordion) took only the top-left part of the file, because `naturalWidth` is density-corrected while a source rectangle is read in file pixels. `drawCover` now places the whole image, so the before/after slider lines up across the divider.
## 4.27: Smooth dot looks and steady hover

- LED (Scoreboard), Dots and Stipple draw in one instanced GPU pass, like Pointillism, instead of thousands of Canvas 2D fills per frame: Scoreboard's hover costs 5 ms instead of 12, Lookbook goes from 93 to 120 fps. Output matches within the parity tolerance; frames mixing sub-pixel dots fall back to Canvas 2D exactly.
- Hover pacing steps down only when a look's own frames are late for several frames, ignores one-off stalls, and returns to full rate within a second (it used to wait up to 16 s). A new hover starts at full rate.
- `npm run bench:looks` fails a look whose hover cost regresses past its recorded budget.
## 4.26.1

- Fixed: the pill's hover sparkle could read a character before the start of its set (progress slightly below zero) and throw.
## 4.26: Studio off the main thread, live while scrolling

- Kit fields mount while the page scrolls instead of waiting for it to rest: within two viewports ahead, scroll direction first, at most two mounts per frame inside a 4 ms budget, with glyph atlases prewarmed at idle. A poster swaps for its canvas in the same frame the first frame is drawn, so a host is never blank, and paused fields keep their last frame.
- Fixed: the kit bundled its own copy of the field's shared context, so kit fields ran a second context and frame loop and were still held to the old 12-context cap. The build now fails if a kit chunk carries its own copy.

- `mountStudio` and `mountStudioMedia` draw in workers on `OffscreenCanvas`. The page keeps the pointer and posts only input; frames come back as `ImageBitmap`s and are shown without a copy, one per display frame. No first frame or hover is a long task on the page any more (a /looks card's first live frame was a 100 ms task).
- Hover draws at the display's rate (120 Hz on ProMotion) for every look: workers take turns drawing frames (as many as the first frames' cost needs, up to three, within 6 megapixels of frames in all), each applying the same input so their hover state is identical; and Pointillism fills its dots on the GPU the way Chrome's canvas does (same polygons, same 4x multisampling). Pointillism hover: about 110 ms → 6 ms a frame. If the browser's own frames slow down under the raster load (CMYK's multiplied dots in a large frame), hover backs off to every second frame or less, so the page stays at the display's rate.
- Output is unchanged: `tests/studio-parity-browser.mjs` compares every look, at rest and along a hover path, in light and dark, against the previous release; Pointillism matches within rounding.
- The worker's script is its own chunk (`studio-worker.js`, about 47 KB gzip), fetched with the first mount's media. Without `OffscreenCanvas` 2D, or if the worker cannot start, the Studio draws on the page as before. `createStudioRenderer` is unchanged and still draws on the calling thread. Public API unchanged.

## 4.25: one shared context, bounded memory

- Every glyph field and kit surface on a page now draws through one shared WebGL2 context and one frame loop. Programs compile once, atlases are shared per glyphs/font/size, and one set of page listeners and observers serves every field. Output is pixel-identical.
- Static fields draw once. Ambient motion slows when frames are expensive, and render scale steps down (1 → 0.5) before frame rate drops. Mounts wait while the page scrolls.
- GPU memory is budgeted at 256 MB per page: off-screen kit fields fall back to posters, farthest first, and unused atlases are evicted. The shared context is released 3 s after the last field.
- Fixed: more than 12 `lazy: false` fields fought over the context budget forever, growing memory without bound. Fixed: `destroy()` left a context on user canvases. The Studio surface shader no longer blocks the page (241 ms → 5 ms), and GIF frame extraction yields between frames.

## 4.24: Lighter on the host page

- The kit is split per component: a host importing one component ships about 33 KB gzip instead of 99 KB. Existing imports are unchanged.
- Animating components draw once per frame (they drew twice), ambient motion is capped at 60 fps (30 on low-end devices or Save-Data) while interactions keep the full rate, and at most one field mounts per frame, so mounts never stack into a long task.
- Studio hover redraws at most 60 times a second and never takes more than half the main thread. Off-screen core video loops stop, zero-size fields stop, the backing store is capped at one 4K screen, and `destroy()` removes every listener.
- See `references/performance.md` in the skill for what the engine promises host apps.

## 4.23: Dialogs always render, sharper motion cues, cleaner hovers

- Kit fields inside an open modal dialog always get a WebGL context: fields covered by the dialog give theirs up and come back when it closes. A released field hands its canvas back at once (Safari counts dead contexts toward its limit), and a field whose context is lost recovers onto a fresh canvas.
- Depth is fused from focus, haze, a horizon prior, texture and saliency with an edge-aware filter; Drift finds water (including non-blue seas by reflection), sky, cloud and falling water, and holds everything else still. The classic core renderer shares the same motion code. Analysis follows grid changes and reads the ungraded photo.
- Water settles cleanly; Ripple and Emboss draw their own rings on dark or transparent ground; glyph fields take `scope`; video subjects update as the video plays; the hover catalog (`HOVER_CONTROLS`, `DEFAULT_HOVER`, `resolveHover`) is exported once. On the GPU path, Trail keeps the artwork's ground and Water moves whole cells.

## 4.22: Photo-aware motion and finish

- A new set of still-image motions read the photo's own light, form, highlights, detail and estimated depth: `relight`, `sheen` (specular sweep), `glow` (highlight bloom), `shimmer` (glints), `parallax`, `push`, `focus`, `mist`, `current` (drift) and `develop`.
- Retired motions keep working through `DEPRECATED_STUDIO_MOTIONS`: caustics → sheen, grain → shimmer, trace → relight, tidal/weave/breeze → current, reform/print/unfold → develop.
- Optical finish: bloom is a wide soft glow around highlights, and grain is fine film grain weighted to the midtones.
- Animation presets are re-paired with the new motions, plus a new Depth study.

## 4.21: Hovers that know the subject

- Six new hovers: `loupe`, `reveal`, `repel`, `tilt`, `haze` and `bleed`; `scatter`, `elastic` and `ripple` are refined, and `rake` is deprecated (it plays `silk`).
- Every hover takes `decay` (how long it lingers) and `scope: 'all' | 'subject' | 'outside'`: the subject comes from transparency, a drawn mask or an even plain ground, with a feathered edge; a busy full-bleed photo acts as `all`.
- Hovers ease in, settle when the pointer stops, follow touch drags and stay off under reduced motion.
- `mountHover` now runs on the GPU in Chrome (a reserved word in its shader forced the 2D fallback).

## 4.20: Sharper presets, 61 looks, twelve backgrounds

- Studio presets `ascii` (Signature ASCII) and `night` (Night signal) are retuned: finer 4px cells, brighter inks, lifted midtones and a faint glow.
- The woodblock print style no longer leaves pale seams between cells.
- `aurora` joins the deprecated backgrounds (closest current preset: `mesh`), leaving twelve curated presets; `halo` fits tall stages, `caustics` is calmer in small cards and `wordField` reads on small dark stages.
- The skill's `looks.md` covers 61 looks, adding Projects looks for album covers, editorial portraits, product heroes, posters, postcards, botanical plates, lookbooks, game box art, stickers and phone wallpapers, each with its export size and frame.

## 4.19: A curated set of backgrounds

- New presets `halo`, `ripple`, `mesh`, `interference`, `constellation` and `cascade`; `caustics`, `contour` and `aurora` are rebuilt on the GPU. All follow `setGlobalLook`, keep a quiet zone behind content and hold a still frame under reduced motion.
- `cursor: false` turns pointer interaction off for every preset. `mark: 'glyph' | 'dot'` draws any preset in characters or dots; `swell` keeps dots by default.
- Dated presets (`dna`, `circuit`, `fire`, `grid`, `morph`, `noise`, `pulse`, `rain`, `silk`, `stars`, `terrain`, `veil`, `void`, `wave`, `weave`, `dune`, `etch`, `facet`, `moire`, `halftone`) stay exported but are deprecated; the kit reference names the closest current preset for each.
- Switching presets no longer leaves the previous preset's poster covering the new one.
- `pageDissolve` draws its settled blocks in one masked pass and snapshots at 1x on touch devices, so the wave stays light on phones.
- The skill's `looks.md` now covers 47 artwork looks, every render style, plus composed (blur, transparent, gradient) and finished (vignette, grain, bloom, scanlines) looks.

## 4.18: 24 render styles in every live field, artwork looks, smoother components

- Glyph fields draw the Studio's tile and print styles: `mark` accepts `pixel`, `mosaic`, `lego`, `voxel`, `disco`, `dither`, `hex`, `led`, `cmyk`, `stipple`, `engraving`, `crosshatch`, `woodblock`, `risograph` and `pointillism` (see `FIELD_MARKS`), one shader branch each.
- `setGlobalLook({ style })` re-skins every opted-in kit field in any of the 24 Studio styles (`KIT_STYLES`); `charset` still works alongside.
- New background preset `swell`: a halftone dot field in slow crossing waves, quiet behind the content, swelling under the pointer.
- Reworked kit components: `blockChart` (crisp glyph columns, scrubbing, morphing ranges), `commandPalette` (gliding selection, resolving rows, AI shimmer), `toastStack` (no outlines, layered stack, swipe to dismiss), `pill` and `tabs` (glyph status dots, gliding indicator, rolling figures), `pageDissolve` (one continuous wave), `imageGenerate` (one develop curve), `accordion` (one spring per panel, hover intent), `pullRefresh` (an iOS-sized ring), `dropzone` (a quiet ring that comes alive on drag-over).
- The skill gains `references/looks.md`: 22 artwork looks with prompts and settings for wallpapers, posters and hero art.
- Studio defaults are paper and graphite instead of yellow; the default characters are Classic ASCII.

## 4.17: A thinking label that rolls

- `thinking` drops the dot bands and the dotted rule. A wave runs through the status label instead, each letter rolling up through glyphs and back in the label's own font; when the answer starts, the label rolls into `Thought for 2s`. New options `roll`, `wave` and `glyphs`; `lines` and `rule` are ignored.

## 4.16: Smooth shading in every charset, rolling streamed text

- Glyph fields gain `blend` (default `'auto'`): with nine or fewer characters, a photo or video mixes neighbouring characters in a fixed 4x4 pattern for the shades between them, so binary, dots and block sets shade like a full ramp. Drawn interface shapes stay crisp. It costs one comparison per cell and never shimmers.
- `streamText(el, { transition: 'roll' })` rolls each character up through glyphs into the crisp letter, like the odometer, with the caret on the front of the roll.

## 4.15: Every charset at the same weight, inks from your tokens

- `setGlobalLook({ charset })` measures the set's ink against classic ASCII and balances it: block and solid sets draw smaller glyphs and keep their detail, sets without light glyphs ease off, and faint sets draw larger, bolder glyphs. Tones are untouched.
- Kit inks default to `--ascii-ink-strong`, and with that unset, to the element's own text colour, so components follow the page's tokens instead of a fixed grey.
- `skeleton` reads its blocks' shapes from CSS (an image's radius; one bar per line of text, as wide as the words) and its shimmer is a continuous wave until `resolve()`.
- A hidden (`display: none`) field gives its WebGL context to fields on screen.

## 4.14: Backgrounds in the kit, site-quality components

- **`background(el, { preset })`** brings all 26 asciify.org backgrounds into the kit: drift, halftone, wordField and fluid on the GPU field, and 22 canvas presets (caustics, contour, facet, etch, moire, weave, veil, dune, wave, aurora, noise, silk, rain, stars, pulse, grid, voidWell, morph, fire, dna, terrain, circuit). Presets are separate imports, so a page pays only for the ones it uses, and each matches the /backgrounds page's rendering.
- **The site now runs on the kit.** Every component demo on asciify.org is the kit itself, so what you see is what you install. Where the kit was weaker than the hand-built demos, the kit was raised to match.
- **Performance and integration:** fields mount lazily near the viewport and release far from it, a page-wide budget keeps at most 12 WebGL contexts live, `poster` shows a still for first paint and as the no-GPU fallback, `setGlobalLook({ charset })` re-skins every glyph field at once with a short sweep, and `update({ ink, look })` merges per instance.
- **New guide:** [applying-asciify.md](skills/asciify-engine/references/applying-asciify.md) teaches agents the house design: which component or background to use, text over fields, ink, radius, motion, performance and a finishing checklist.

## 4.13: The kit, interface components in one call

`asciify-engine/kit` turns Asciify's interface components into short, customisable calls on the GPU field. Each one follows its element's size and border radius, takes ink from your CSS variables in light and dark, honours reduced motion, pauses off screen, leaves your HTML working without WebGL2, and cleans up with `destroy()`.

```ts
import { beam, buttonLoading, statusOrb } from 'asciify-engine/kit';

const b = beam(card, { palette: 'colorful', mode: 'progress' });
b.progress(0.6); b.success();

const save = buttonLoading(saveButton, { text: 'Save' });
save.start('Saving'); await request; save.succeed('Saved');
```

Thirty components ship in the kit: beam, decode, odometer, buttonLoading, statusOrb, skeleton, pill, tabs, imageGenerate, voiceOrb, commandPalette, slideToConfirm, likeBurst, blockChart, pageDissolve, swipeDeck, codeInput, toastStack, thinking, streamText, compare, accordion, dropzone, disintegrate, pullRefresh, fieldBackground, wordmark, asciiVideo, artPanel and pricingGlow. Unused components tree-shake away; each adds about 2–4 kB gzipped on top of a 3.5 kB shared core and the `/field` entry. See [kit.md](skills/asciify-engine/references/kit.md), and [components.md](skills/asciify-engine/references/components.md) for the prompt and snippet of every component.

## 4.12: Halftone fields for interfaces

`mark: 'dot'` turns the GPU field into a halftone: one circle per cell, its area following the tone, crisp at any pixel ratio. The new `drift` scene draws a few broad, slow lobes; `clear` keeps the field quiet around an element so copy stays readable; `pulse()` sends a ring through the dots when your interface wants to answer an event.

```ts
const field = mountGlyphField(canvas, {
  mark: 'dot', scene: 'drift', cellSize: 14, dotScale: 0.64,
  ink: '#9a988f', background: 'transparent',
  clear: { element: document.querySelector('#hero .copy') },
});
saveButton.addEventListener('click', () => field.pulse({ element: saveButton }));
```

Also in 4.12:

- **Even quality across styles.** Character styles stretch each image's tones to its own range and pick glyphs by measured ink, so dark or flat images keep their subject in every character set and look. Set `color.levels: 'none'` for the previous linear mapping. Adaptive resolution only steps down while frames are genuinely over budget, and returns to full detail when motion settles.
- **Faster fields.** Image sources decode off the main thread and are scaled to what the cells can show; scene maths runs once per cell; shaders compile without blocking. `ready` resolves for fields mounted off screen, and a shader link failure is reported through `onError`.
- **4.12.1:** fields size themselves from layout, so a parent's transform (a dialog scaling open) no longer stretches them.
- **31 ready-made components in the agent skill** ([components.md](skills/asciify-engine/references/components.md)): controls, feedback, AI states, transitions, data, media, text and pages, each with the prompt and the reference code. See them running at [asciify.org/components](https://asciify.org/components).

## 4.11: GPU glyph fields

`asciify-engine/field` renders an image, a video or generated motion as characters entirely on the GPU, with three cursor responses: `trail` (the Asciify Trail, the same ink field as the studio's, now on the GPU), `fluid` (an incompressible ink-in-water wake that curls into eddies) and `lantern` (a soft light with no distortion). Use it for full-bleed heroes and brand fields that must stay smooth while people move over them. Characters are drawn texel for texel from a glyph atlas, so any font and any charset work, including your own name.

```ts
import { mountGlyphField } from 'asciify-engine/field';

const field = mountGlyphField(canvas, {
  source: '/media/hero.mp4',
  charset: ' .,:-+ACME',
  color: 'ink', ink: '#f3ba32', shade: 1,
  fluid: { radius: 0.08, refraction: 0.03, glow: 0.6 },
});
// field.update({ charset: ' .:ASCIIFY' }); field.destroy();
```

It needs WebGL2 on a GPU: `isGlyphFieldSupported()` is false without it or on software WebGL, and slow devices step down to 1× pixels and then still ambient motion. Keep a poster or the `/studio` renderer as the fallback. A still field stops drawing once its wake settles. Measured in Playwright Chromium on an Apple M4 Pro at 1440 × 900 and device pixel ratio 2, a full-viewport field held 120 fps (9 ms 95th-percentile frame) under continuous pointer movement; measure your own targets. See the [field guide](skills/asciify-engine/references/glyph-field.md) and [brand field example](examples/glyph-field.ts). It is a separate entry: the root, `/core`, `/hover` and `/studio` never load it.

## 4.10: More life for still images

Three additional pointer responses—Lens wake, Smudge and Ripple rings—and four autonomous motions—Relight, Shimmer, Breeze and Unfold—bring the catalogs to 14 each, plus Off. Source images, art styles and colors remain yours. Six editable combinations in `STUDIO_ANIMATION_PRESETS` help choose a starting point without replacing your look.

```ts
import { STUDIO_ANIMATION_PRESETS } from 'asciify-engine/studio';
const preset = STUDIO_ANIMATION_PRESETS.find(p => p.id === 'quiet-light')!;
player.update({ motion: preset.motion, hover: preset.hover });
```

Use one Studio player for live rendering, settings persistence and independent animation export. See [the complete interaction guide](skills/asciify-engine/references/studio-effects.md#lively-images-410) and [living-image helper](examples/living-image.ts). CPU simulation is bounded and wakes settle; device frame rates and visual fidelity still require browser measurement. Existing defaults and saved IDs are unchanged.

## 4.9: Print and illustration

Stipple, Engraving, Crosshatch, Woodblock, Risograph and Pointillism add distinct print geometry to `/studio`. All share hover, living-image motion, masks, source shaping, saved settings and exports. Tune coverage, mark weight, angle, repeatable texture, light/dark ink polarity and two-ink registration with `print`. Use `STUDIO_PRINT_STYLES` for labels and [the print guide](skills/asciify-engine/references/print-styles.md) for a live still-image example, bounds and performance limits. ASCII remains the default.

## 4.8: Layered projects

Compose up to eight image, video, GIF or text layers with independent styles, motion, hover, placement, opacity and blend modes. `mountStudioProject` owns one playback loop and a shared cell/raster budget; hidden and unchanged layers skip work. Root/core/hover entry points remain unchanged.

```ts
import { mountStudioProject } from 'asciify-engine/studio';
const player = await mountStudioProject(canvas, { layers: [
  { id: 'photo', source: 'image', settings: { motion: { type: 'parallax' } } },
  { id: 'title', source: 'text', placement: { width: .8, height: .25 },
    settings: { ink: '#b3ed82', hover: { effect: 'elastic' } } },
] }, { image: '/your-photo.webp', text: { text: 'HELLO', font: 'Small' } });
player.updateLayer('photo', { settings: { hover: { effect: 'water' } } });
// player.destroy() on unmount
```

`exportStudioProject` owns independent export media, so it does not disturb the live preview. Save layouts with `serializeStudioProject`, retain/rebind source assets separately, and restore with `parseStudioProject`. See the [layered-project guide](skills/asciify-engine/references/layered-projects.md) and [typed live/export example](examples/layered-composition.ts) for geometry, picking, ownership, cancellation and performance limits. This is an optional local composition API, not a claim of complete competitor-style or FPS parity.

## 4.7: Ordered source shaping

Combine up to eight source transformations before ASCII, dither or any Studio style: Twirl, Pinch, Spherize, Ripple, Zigzag, Shear, Smudge, Polar and Fragment. Edit strength, position and radius, plus direction/frequency where applicable. Reorder or disable stages without losing their settings; choose extended or transparent edges. Generate controls from `STUDIO_WARPS` and `MAX_STUDIO_WARPS`.

```ts
player.update({
  warps: [{type:'sphere',amount:.3,radius:.7}, {type:'shear',amount:.15,angle:25}],
  warpEdge:'clamp',
  motion:{type:'parallax',amount:.5},
});
```

The stack is static shaping; motion and pointer hover remain independent. Coordinate maps are cached across video frames, and stills reuse shaped pixels during interaction. Empty stacks are free of additional pixel work. Defaults and root/core/hover behavior remain unchanged. Dither motion also gains alpha-correct interpolation at transparent edges. See [parameters, order, persistence/export and measured CPU tradeoffs](skills/asciify-engine/references/source-shaping.md).

## 4.6: Channel curves and source noise reduction

Studio adds editable RGB, red, green and blue curves, with up to 16 control points each, plus optional edge-preserving source noise reduction. They apply before every render style and travel with saved settings and exports. Defaults preserve existing output. Curves use small cached lookups; still images reuse filtered pixels while hover/motion run. Dense video filtering is an explicit CPU tradeoff.

```ts
player.update({color:{
  denoise:.25,
  curves:{rgb:[[0,0],[.25,.2],[.75,.8],[1,1]]},
}});
const settings = player.settings; // detached snapshot for save/export
```

See [settings, normalization, processing order and performance guidance](skills/asciify-engine/references/studio-workspace.md#channel-curves-and-source-noise-46). Curves are local source controls, not another art-style alias or AI restoration.

## 4.5: Tonal detail and blue-noise dithering

Studio adds `dither.algorithm: 'blue-noise'`: a stable precomputed dispersed pattern with no runtime generation or asset download. `noise` remains white noise. Choose the algorithm from `DITHER_ALGORITHMS`; drift and shimmer remain independently controlled.

Recover usable shadow/highlight separation before conversion with `color.gamma`, `shadows`, `highlights`, `blackPoint` and `whitePoint`. All Studio styles share these controls and retain neutral defaults. They are a bounded monotone tonal curve, not arbitrary per-channel curve editing. See [exact ranges, sampling budgets and a live-project example](skills/asciify-engine/references/studio-workspace.md#tonal-detail-and-blue-noise-45).

## 4.4: More ways to bring photos to life

Eleven pointer interactions and ten autonomous motions, plus Off. Emboss presses paired light and shadow into a fixed character grid; Elastic stores directional momentum and springs back; Rake combs the source into alternating ribbons. Parallax, Woven Flow, Print Shift and Contour Light join the still-image motions. Contour Light follows the actual source tones.

```js
import { STUDIO_HOVERS, STUDIO_MOTIONS } from 'asciify-engine/studio';
// value / label / group / description: use these to build a complete picker.
player.update({
  motion: { type: 'parallax', speed: 1, amount: .7 },
  hover: { effect: 'elastic', radius: .45, strength: .65 },
});
```

All motion choices repeat every `12 / speed` seconds. Still exports preserve the selected preview phase; animated exports include motion without pointer events. Grain, dust, glitch, animated dither and source video have separate timing. No external AI service is used. See [effect integration](skills/asciify-engine/references/studio-effects.md).

## 4.3.1: Studio correctness and performance

Stationary compositions are reused during animated finishing. Hidden dither settings and zero-strength motion no longer keep still previews awake. Ordered dithering uses cached thresholds with byte-identical output; Scatter caches its spatial noise. CMYK now responds to tonal hovers and still motion. For a selected PNG/JPEG frame after changing motion speed, pass `time: player.time` and `motionTime: player.motionTime` to `exportStudio`. See the packaged project-integration skill reference for a live component and independent image/video export.

## 4.3: More motion for still images

Studio includes six still-image motions plus Off: Caustics, Slow Current, Reveal & Reform, Sheen, Tidal Rings, and Living Grain. Sheen and Living Grain preserve the grid. Motion speed and strength are adjustable. Hover adds Magnetic Pull and Scatter alongside Trail, Water, Contour, Dissolve, Silk, and Vortex. Use `hover.effect` in Studio or `effect` in the optional `/hover` module; configure radius and strength separately. Existing defaults remain unchanged.

## 4.2: Studio detail controls

The optional `asciify-engine/studio` entry includes 24 render styles, including hex mosaic, LED matrix and CMYK print. Dither supports pixel scale, custom palettes, RGB/luminance mapping, pattern speed and direction. Use `studioGrid` to report effective density and opt into a larger `maxCells` budget for one-pixel output; defaults stay performance-bounded. Mounts expose `setAdaptive` for an explicit detail/performance choice. Still-image motion has `amount`, and finishing adds `rgbSplit` and `sharpen` (WebGL required). See the [complete controls and export guidance](skills/asciify-engine/references/studio-workspace.md#fine-detail-and-controls-42). No AI service or server upload is introduced.

## 4.1.0: Current catalogs only

This release removes `CHARSETS`, `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS`, and their key types. **Although numbered 4.1.0 at the maintainer's request, these removals are breaking changes.** Update imports before upgrading. Removed core `artStyle` shortcuts throw with migration guidance.

Use `STUDIO_STYLES` from `asciify-engine/studio` for the 15 current render styles: ASCII, Braille, Dots, Lines, Blocks, Dither, Cross, Diagonal, Diamond, Mixed, Pixel, Mosaic, Lego, Voxel and Disco. Set `settings.style` with `mountStudio` / `createStudioRenderer`; these styles are actual rendering methods, not character ramps. Core media APIs remain ASCII-first.

Use `CHARACTER_SETS.standard.chars` (or another curated entry) from root or `/core` for an ASCII ramp; custom `options.charset` and `charsetFrames` arrays remain supported. Use explicit `options.colorMode`, `renderMode`, and hover/motion settings instead of the removed combined presets. No legacy catalog has been moved to a hidden compatibility bundle.

## 4.0: Optional background templates

Procedural backgrounds no longer ship in the npm package or root exports. Download only the template you want from [the background gallery](https://asciify.org/backgrounds); its copied code and lifecycle belong to your application. Existing 3.x applications can remain pinned while migrating. `/backgrounds`, `asciiBackground`, `BACKGROUND_TYPES`, and procedural `render*Background` exports are removed; text/media background APIs remain. The default import and `/core` now expose the same media-first API. `CHARACTER_SETS` is the lightweight curated catalog shared by the hero and editor.

## 3.0: Still-image motion

Use `motion: { type: 'current', speed: 1 }` with `/studio`, `motion: 'current'` with `/hover`, or `animationStyle: 'current'` with core. Choose one motion owner. The curated set is Off (`none`), Caustics (`caustics`, fixed-grid light), Slow Current (`current`, local flow), and Reveal & Reform (`reform`, staggered dissolve). All loop every 12 / speed seconds and preserve your chosen colors. Breathe, Fire, Rainbow and other old ambient motion IDs are retired. Old Studio presets restore with motion Off; update application-owned core options explicitly. Hover effects and optical finishes are independent. See [the 3.0 migration guide](skills/asciify-engine/references/upgrading.md).

## 2.0.1: Size and export fixes

`studioGrid` exposes the effective grid and minimum cell size for a bounded preview. Dither uses `dither.scale`; other styles use `cellSize`. Pass `time` to `exportStudio` for a PNG/JPEG of the current frame. Animation exports continue to start at zero. See the Studio guide for the shared preview/export density contract.

## 2.x: Studio composition tools

The `asciify-engine/studio` entry adds a reusable composition pipeline: alternate render styles, palette dithering, crop and masks, source/blurred/gradient backdrops, combined optical effects, saved looks, text fonts, and PNG/JPG/GIF/MP4/WebM export. Existing ASCII defaults and `/core` and `/hover` imports stay unchanged. Fonts and video encoders load on demand.

```ts
import { mountStudio } from 'asciify-engine/studio';

const studio = await mountStudio(canvas, '/your-video.mp4', {
  settings: {
    style: 'ascii',
    backdrop: { mode: 'blurred', opacity: 0.4 },
  },
});
studio.update({ hover: { effect: 'water', radius: 0.35 } });
// On unmount:
studio.destroy();
```

See the [Studio API guide](skills/asciify-engine/references/studio-workspace.md) for complete settings, import/export, media ownership, browser requirements, and performance budgets.

## 1.3.0: Hero finish

Version 1.3.0 adds text-shaped charcoal cutouts (`textMask`), peripheral scanline/fringe control (`edgeEffect`), fixed accent ink, and velocity-driven Trail source flow. These additions ship in **npm 1.3.0**. Upgrade older applications before using them. See the [complete API, layering example, lifecycle, and fallback limits](skills/asciify-engine/references/hero-finish.md).

## 1.2.0: Website hovers

Since **1.2.0**, import the enhanced interactions through `asciify-engine/hover`. No extra download is needed. This optional entry leaves root and `/core` browser bundles unchanged.

```js
import { asciify } from 'asciify-engine/core';
import { mountHover } from 'asciify-engine/hover';

// <div id="art" style="position:relative;width:fit-content">
//   <canvas id="ascii" style="display:block"></canvas>
// </div>
const host = document.querySelector('#art');
const canvas = document.querySelector('#ascii');
const charset = ' .:-=+*#%@';
const stop = await asciify('/image.jpg', canvas, {
  fontSize: 7,
  options: { charset, charAspect: 0.58, hoverStrength: 0, animationStyle: 'none' },
});
const hover = mountHover(host, canvas, {
  effect: 'trail', strength: 0.55, radius: 0.2,
  fontSize: 7, charAspect: 0.58, charset,
});
// Switch: hover.update({ effect: 'water' });
// Redraw a still: hover.invalidate();
// On unmount: hover.destroy(); stop();
```

Effects: **Trail, Water, Contour, Dissolve, Silk, Vortex, Magnetic Pull, Scatter, Emboss, Elastic, Rake**, and `none`. Inspect `STUDIO_HOVERS` for typed IDs and behavior groups (4.4+). Pass `effect` to `mountHover`, rather than passing these names to the legacy engine `hoverEffect` option. Keep engine hover and animation disabled to avoid stacking two renderers. Match `fontSize`, `charAspect`, `charSpacing`, `charset`, `customText`, and dot settings to the backing canvas.

For video/GIF, set `animated: true, fps: 24` and coordinate `paused` with playback. For a still, optional `motion: 'caustics' | 'current' | 'reform'` (or the other IDs in `STUDIO_MOTIONS`) adds living-image motion; `fineDither: true` enables stationary grain. `mountStudioHover` remains an alias for the existing standalone integration. The module observes reduced motion, sleeps when idle/offscreen, and uses Canvas 2D when WebGL is unavailable (simpler spatial refraction). Call `destroy()` on unmount; use `hover.canvas` for overlay layering or snapshots.

See the [complete integration and lifecycle guide](skills/asciify-engine/references/studio-effects.md). A [standalone ES module](https://asciify.org/background-sources/studio-hover.js) remains available for projects without a bundler.

## Earlier notes

`waveField` now animates the supplied media rather than replacing it with a generated scene. For the previous procedural scene, download the Wave template from https://asciify.org/backgrounds.

