# Update Asciify and its agent skill

Use this when a user asks for the latest package or skill, or a requested feature needs a newer release. Updating npm does not refresh a Vercel Skills CLI installation, and updating a skill does not change the application's runtime dependency.

## Package

1. In the target application, inspect its manifest and lockfile; use that project's existing package manager. Read the installed version (`npm ls asciify-engine --depth=0`, or its package-manager equivalent) and check the registry (`npm view asciify-engine@latest version`). The skill's `tested-engine` is a compatibility checkpoint, not a live registry alias.
2. When the task authorizes an upgrade, use `npm install asciify-engine@latest`, `pnpm add asciify-engine@latest`, `yarn add asciify-engine@latest`, or `bun add asciify-engine@latest` as appropriate. Preserve the project's exact-version policy and update the matching lockfile. Do not use `npm update` as a substitute when an existing range excludes latest. Never use a sibling `file:` dependency in a consumer release.
3. Verify the resolved version and installed `asciify-engine/hover` types. Run the application's relevant build/tests and exercise its ASCII media, hover, cleanup and reduced-motion path. Check release notes before crossing a major version; resolve affected integration code rather than claiming the upgrade is automatically compatible.

Version 1.3.0 adds velocity-driven Trail, character finishes (`filter`, `edgeEffect`, `edgeSoftness`), text cutouts (`textMask`) and optional boundary protection (`edgeSafe`, default false). Use `radius` from 0.1 to 1 for hover size. Existing core media APIs remain supported. Read [hero-finish.md](hero-finish.md) for complete examples and limits.

Version 1.4.0 adds the optional `/studio` composition and export API. Its settings are separate from `AsciiOptions`; existing `/core` and `/hover` integrations keep their behavior. Read [studio-workspace.md](studio-workspace.md) only when adding these tools.

## Installed agent skill

Inspect `npx skills list` for project installs or `npx skills ls -g` for global installs (`npx skills check` reports available updates). Refresh this skill in the same scope:

```sh
# Existing project installation
npx skills update asciify-engine --project --yes

# Existing global installation
npx skills update asciify-engine --global --yes
```

Use the scoped command matching the existing installation. Do not run an unqualified bulk update of every installed skill. In a project that depends on asciify-engine, `npx skills experimental_sync -y` (experimental in the Skills CLI) links the copy of this skill shipped inside the installed package, so the skill always matches the installed version. If this skill is absent, install it with `npx skills add ayangabryl/asciify-engine --skill asciify-engine` and the appropriate scope/agent flags. Preserve agent selection; do not add `--all` unless requested. Inspect `npx skills --help` if CLI flags differ in the installed version. A manually copied skill can be refreshed from the same repository or the matching npm tarball's `skills/asciify-engine` directory; preserve unrelated files.

After updating, read the installed SKILL.md and its linked references, confirm its source/version and resource links, and report both the resolved npm version and whether the installed skill was refreshed. If an offline/registry/authentication error prevents either step, report the actual partial result; do not silently fall back to an unverified version. These consumer upgrade instructions do not authorize publishing npm packages or deploying a site.

## 2.0 catalog migration

2.0.0 removes the `emoji`, `musical`, and `starfield` keys from `CHARSETS`, `ArtStyle`, and `ART_STYLE_PRESETS`. Before upgrading, search application settings and saved presets for those names. For current releases, use a custom `charset` or a current StudioStyle. The existing cosmic sequence now uses sparse marks/circles/shadows, and angular uses geometry/shards/blocks. Other core options and renderers retain their behavior. Do not pass retired keys or tell users that custom Unicode has been removed.

The curated `STUDIO_CHARACTER_SETS` export is available from `/studio` in 2.0.0. Its values contain `label` and `chars`; assign `chars` to Studio settings only for `style: 'ascii'`. The primary editor at `/editor` uses Studio; earlier webcam and classic-editor workflows remain at `/editor/classic`.

2.0.1 fixes Dither size controls and publishes `studioGrid` for budget-aware size pickers. Still-image exports accept `time` for the selected frame. Existing calls default to frame zero. No preset names change in this patch.

## 3.0 motion migration

3.0 removes the old ambient animation identifiers from the public `AnimationStyle` and Studio types and deletes their implementations. Use `none`, `caustics`, `current`, or `reform` instead. The `/hover` module also replaces `print` with `caustics`. Old saved Studio IDs normalize to `none`; do not silently substitute an effect. Review application-owned saved core options when upgrading and replace retired IDs explicitly.

These are actual new treatments, not aliases for Fire, Breathe, Rainbow, Hologram, or the old row-wave effects. Caustics moves light through a fixed grid; Current carries the image with bounded local flow; Reform disperses and reassembles cells with spatially staggered timing. Core Canvas uses the same field with simpler opacity modulation; `/hover` and `/studio` also modulate character density. Hover and optical glitch/blur finishes are separate and remain available. Optional procedural backgrounds are unchanged.

Use one motion owner: `animationStyle` for core, `motion` for `/hover`, or `motion.type` for `/studio`. Keep Off as the default for video. Each motion loops every `12 / speed` seconds. Offer pause, respect reduced motion, and avoid claiming a guaranteed FPS on every device.

## 4.0 background migration

Remove imports from `asciify-engine/backgrounds` and generator imports from the root package. Use `background(host, { preset })` from `asciify-engine/kit` (4.14 and later) with the closest curated preset; [kit.md](kit.md#backgrounds) maps each retired one. The single-file templates once downloadable from asciify.org/backgrounds (`asciiBackground` from `./wave.js`) are no longer offered; copies already in an app keep working and keep calling `destroy()` on unmount. Existing installations can stay on 3.x while migrating. Text and media rendering remain supported, including text backgrounds.

Use `CHARACTER_SETS` from root or `/core` for the same eight choices as the editor's `STUDIO_CHARACTER_SETS`. This data-only import does not load Studio. Keep custom characters available separately; do not import the removed `CHARSETS` object.


## 4.1.0 — remove legacy catalogs

This requested minor version contains breaking API removals: `CHARSETS`, `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS`, `CharsetKey`, `CharsetSequenceKey`, and `LivingStylePresetKey`. Search source, saved settings, generated snippets, and documentation before upgrading. Use `/studio`'s 15 `STUDIO_STYLES` for render styles; use `/core`'s curated `CHARACTER_SETS` for ASCII alphabets. Replace old shorthand `artStyle` names with actual Studio rendering or explicit core charset/renderMode/colorMode options. Core only accepts `artStyle: 'classic'`. Custom `charset` and `charsetFrames` remain supported. Fine-dither hover integration uses explicit `fineDither: true`, not the removed terminal preset.

## 4.2 fine dither and creative controls

Studio adds `hex`, `led` and `cmyk` render styles, directional and radial dither patterns, more palettes, luminance mapping, RGB split, sharpening and adjustable still-image motion strength. Read [studio-workspace.md](studio-workspace.md#fine-detail-and-controls-42) for exact options, density budgets and preview/export consistency. These are local Canvas/WebGL effects, not AI generation or a claim of parity with every competing catalog.

## 4.3 and 4.3.1

4.3 adds Magnetic Pull and Scatter hover (`magnetic`, `scatter`) and Sheen, Tidal Rings and Living Grain motion (`sheen`, `tidal`, `grain`). Old defaults remain. 4.3.1 fixes CMYK tonal interactions and idle-frame work, caches stationary compositions, and accelerates ordered dithering without changing its output. Read [project-integration.md](project-integration.md) for one-owner live integration and independent PNG/video export.

## 4.4

Adds Emboss, Elastic and Rake hover; Parallax, Woven Flow, Print Shift and Contour Light motion. Existing IDs, defaults, saved projects and v1 settings remain valid. `STUDIO_HOVERS` and `STUDIO_MOTIONS` are now shared public catalogs in `/studio` and `/hover`; generate selection controls from them. The four new ambient IDs are also accepted by core `animationStyle`. Keep only one owner for motion.
### 4.5 tonal controls and blue noise

Adds the `blue-noise` dither algorithm and optional Studio `color.blackPoint`, `whitePoint`, `gamma`, `shadows`, and `highlights` fields. Existing render defaults and existing dither output are unchanged. The serialized settings version remains 1; older engines will ignore these new choices, so check the installed package before using them. Refresh the agent skill separately from the npm dependency. These are Studio features, not additional core `AsciiOptions`; see [tonal detail and blue noise](studio-workspace.md#tonal-detail-and-blue-noise-45).

### 4.6 channel curves and source noise

Adds Studio `color.curves` and `color.denoise` with neutral defaults. Curves support independently editable RGB/red/green/blue control points; incremental updates merge channels, replacing only supplied point arrays. `player.settings` returns a detached current snapshot for persistence/export. Settings version remains 1; older packages ignore the new fields and do not expose the getter. Read the installed types, update the runtime dependency and refresh the agent skill together when adopting these APIs. Root/core/hover behavior is unchanged. Point limits, update semantics and the processing budget: [channel curves and source noise](studio-workspace.md#channel-curves-and-source-noise-46); do not turn noise reduction on by default.

### 4.7 ordered source warps

Adds optional Studio `warps` and `warpEdge` with an empty default stack. Nine transform types are exposed through `STUDIO_WARPS`, plus `MAX_STUDIO_WARPS` and `normalizeStudioWarps` for control builders. Updating `warps` replaces the array. Reuse `player.settings` for save/export. Static shaping does not enable motion; existing motion and hover remain independent. Dither now interpolates alpha with color during motion/hover. Settings version stays 1, root/core/hover behavior remains unchanged, and older packages ignore the new fields. See [source shaping](source-shaping.md); update the runtime and installed skill separately.

### 4.8 layered projects

Adds `mountStudioProject`, `mountStudioProjectMedia`, `createStudioProjectRenderer`, `exportStudioProject` and the typed project model in optional `/studio`. Up to eight independently styled media/text layers share a playback loop and cell/raster budgets. Existing single-source APIs/defaults remain. Layered project JSON uses a distinct `kind` and source keys; it is not interchangeable with single-source settings JSON and does not contain media. See [layered-projects.md](layered-projects.md) for ownership, pointer routing, export consistency and migration choices. Refresh this skill separately from npm; do not migrate simple heroes unnecessarily.

## 4.9 print rendering

Six additional `STUDIO_STYLES` use optional `print` settings. Existing v1 settings remain valid and ASCII defaults stay unchanged. The print group merges on partial updates. Import the shared catalog and read [print-styles.md](print-styles.md); offer print-specific controls only for those styles. Existing `print` and `riso` look IDs retain their dither behavior. Refresh the npm dependency and installed skill separately.

## 4.10 interaction expansion

Adds `lens`, `smudge`, `ripple` hover and `relight`, `shimmer`, `breeze`, `unfold` ambient motion. No IDs are removed and existing defaults remain. `STUDIO_ANIMATION_PRESETS` is exported by Studio and hover; its nested settings are shaped for `player.update`. Core accepts the new ambient IDs through `animationStyle`, with its existing simpler opacity treatment. Do not pass the new surface hover IDs to core `hoverEffect`. Update the npm dependency and refresh the agent skill separately; older packages do not implement these IDs. Apply `motion` and `hover` to an existing Studio player to keep its source and style; the pairings are not extra art styles ([lively images](studio-effects.md#lively-images)).

## Photo-aware motion and finish (after 4.21)

The still-image motions are rebuilt to read the photograph's own light, relief, highlights, detail and depth instead of laying a pattern over it. The catalog is `relight`, `sheen` (Specular sweep), `glow` (Highlight bloom, new), `shimmer` (Glints), `parallax`, `push` (Slow push, new), `focus` (Focus pull, new), `mist` (new), `current` (Drift) and `develop` (new), plus `none`. Retired IDs keep working everywhere (Studio settings, share links, `mountHover` `motion`, core `animationStyle`) and load as their closest replacement, listed in `DEPRECATED_STUDIO_MOTIONS`: `caustics` → `sheen`, `grain` → `shimmer`, `trace` → `relight`, `tidal`, `weave`, `breeze` → `current`, `reform`, `print`, `unfold` → `develop`. Normalized settings store the new ID. Depth motions now move the image through a fixed character grid instead of moving glyphs; the core renderer (`animationStyle`) draws them the same way as the Studio, sharing its motion code, and light motions change tone, colour and density there rather than only opacity. Drift moves only detected water and sky. `STUDIO_ANIMATION_PRESETS` keeps its six IDs with new pairings and adds `depth-study`; the `wallpaper` look uses Relight.

The optical finish's `bloom` is now a wide, soft-kneed halation screened over the image (no offset ghosts), and `grain` is fine triangular film grain weighted to the midtones. IDs and ranges are unchanged; existing looks render slightly softer and cleaner.

## 4.11 to 4.13: fields and the kit

`asciify-engine/field` adds `mountGlyphField`, `isGlyphFieldSupported` and `glyphFieldTier` in 4.11, and `mark`, `clear` and `pulse()` in 4.12. `asciify-engine/kit` arrives in 4.13; `background()` and its presets, `lazy`, `poster`, `setFieldBudget` and `setGlobalLook` follow in 4.14, and `halo`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, the GPU `caustics` and `contour` and the `mark` option in 4.19. Older installs do not have these entries; upgrade before using them.

## 4.33: the command line, headless, 3D models and decoding

Additive. Visual baselines are unchanged except the looks the changelog lists (the `globe`, the scene backgrounds' pointer response inside their quiet middle, `previous` no longer leaving trails, SVG spacing and proportions).

- **The `asciify-engine` command** (`npx asciify-engine photo.jpg`). Earlier releases have no command, so npx answers `could not determine executable to run`: use `npx -y asciify-engine@latest`, or upgrade the project. See [cli.md](cli.md) and [convert-attachments.md](convert-attachments.md).
- **New entries:** `/headless` (pixels to text, sub-cell art, SVG and animated SVG, `createAsciiGpu`; [headless.md](headless.md)), `/model` (glTF/GLB, OBJ, STL and PLY to ASCII, `modelSource`; [model.md](model.md)) and `/decode` (image files to pixels in any runtime). `/headless` and `/model` are experimental: output may improve in minor releases (STABILITY.md).
- **Fields:** `worker: true` (experimental), `context`, `live: true` sources, `sample: 'shape'` with `FIELD_PHOTO_CHARSET`, `post`, custom `effects` with `defineFieldEffect` (experimental), `clear.pointer`, and the `<asciify-field>` element (`defineAsciifyField()`); see [glyph-field.md](glyph-field.md). `elementSource` on `/kit` (experimental; [kit.md](kit.md#elementsource-433-experimental)).
- **Contexts:** a field of about 720p or more in device pixels now draws with a WebGL context of its own by default (`context: 'auto'`, at most two a page). Pass `context: 'shared'` to keep a field on the page's shared context, as before.

## 4.34: backgrounds as data

- **`mountBackground(element, config)`**, `parseBackgroundConfig`, `BACKGROUND_IDS` and `loadBackground` on `/kit`: a background from a JSON config, with presets fetched by id. **`<asciify-background>`** (`defineAsciifyBackground()`), **`defineBackground(spec)`** for your own preset, `clearShape: 'text'`, `font` and `fontWeight`. See [kit.md](kit.md#backgrounds-as-data-434-a-config-an-element-your-own-preset). Earlier installs have only `background(el, { preset })` with an imported preset.
- **Strict CSP:** from 4.34 the kit and `<asciify-field>` need no `'unsafe-inline'` in `style-src`. On earlier versions a page with a strict policy must allow inline style attributes, or kit canvases lose their placement.
- **No dependencies:** from 4.34 the engine installs alone; GIF, video export and figlet code ships inside it and loads on demand. The command line's `--font` covers 23 fonts; others need `npm i figlet`.
- **No GPU:** from 4.34 a background draws on a 2D canvas where there is no hardware graphics, so `bg.supported` can be true with `bg.field` null there. `cpuFallback: false` keeps the earlier behaviour (the element left plain, or its `poster`).
- **One family:** `texture: 'ramp' | 'letters'` on every background, a click now sends a ring through the scene presets by default (`tap: false` turns it off), and `defineBackground({ simulation })` for an interactive preset of your own.
- **New in the set:** `cursor: 'gravity' | 'ripple' | 'scatter'`, and `defineHover` for a hover of your own. To build something the built-ins lack, follow [make-your-own.md](make-your-own.md).
- **Kit components:** `timing: { speed, ease }` and `draw(frame, draw)` on every component retime and redraw its own animation ([make-your-own.md](make-your-own.md#4b-kit-components-their-own-animation-retimed-and-redrawn)).

## 4.35: flood and the dot grid

- **`flood(element)`** on `/kit`: `swap(render, origin)` for a confirmed state change (book, pay, publish) drawn as a crest of characters from the control pressed. Experimental. See [kit.md](kit.md#flood-435).
- **`dotMatrix(text)`** and **`pixelIcon(name)`**: figures and marks on a dot grid as SVG in `currentColor`, with no GPU.
- **Looks changed:** `skeleton` clips its characters to each block's real shape; `tabs` shows its row of characters only while the pill glides; `swipeDeck` shows the photographs at rest and draws them in characters once a card is taken. To keep the 4.34 looks, pin `4.34.1`.

## 4.36: the command's splash, and splashes for your CLI

- **`asciify-engine` on its own in a terminal** shows the Asciify mark and commands to start with, and exits 0 (it printed a usage line and exited 1). In a pipe, or with output redirected, nothing changed.
- **`-o splash.mjs`** (`.js`, `.cjs`, `.ts`, `-f module`) writes art as a module with no dependencies: `print()`, `reveal()`, `splash()`, `colorsOf()` and `art`. 48 columns by default. Experimental: `reveal()`'s timing may be tuned. See [cli.md](cli.md#a-splash-for-your-own-cli-436).
- **`--ink`** takes two or more colours as a ramp, faint to dense (across, for a banner); one `--ink` now colours ANSI and modules too. **`--relief`** lights flat art from its shape. **`-c`** takes named sets (`standard`, `detailed`, `letters`, `technical`, `minimal`, `asciify`, `blocks`, `braille`, `fish`, `kanji`). **`--skill`** prints the skill.
- **Changed:** `--help` section titles are in capitals (`USAGE`); in a terminal without `COLORFGBG`, the command asks the terminal for its background and draws for a light one as `--light` would. A script that matched `Usage` in the help should match `USAGE`, or pass `--light`/`--dark` to fix the ground.

## 4.37: more fonts, frames with their size

- **Fonts:** `--text` and the Studio's text tool gain Banner3, Isometric1, Ghost, Graffiti, Larry 3D, Ogre, Bloody and Cyberlarge (31 on the command line); the Studio also gains ANSI Shadow and Colossal.
- **`decodeImage` frames** carry `width` and `height`: `toAsciiGrid(image.frames[0])`. Code that builds `{ data, width, height }` itself keeps working.
- **Looks changed:** `ocean`'s opening composition (and its reduced-motion still) differ a little; its warm-up takes a third of the work. To keep the 4.36 opening, pin `4.36.0`.

## 4.38: truer tones, an MCP server, React, more character sets

- **Looks changed:** shape mode (the default of `toAsciiGrid`, `imageToAsciiGrid`, the GPU converter and the command line) asks
  for mid tones a little darker, so pictures read truer from a distance. To keep 4.37's tones, pass `gamma: 4 / 3`, or pin
  `4.37.0`. Tone mode is unchanged.
- **`measureGlyphs()` and `glyphs`** (`/headless`): measure the font the text is shown in, in the browser, and pass it in.
- **`asciify-engine mcp`**: the engine as MCP tools ([cli.md](cli.md#as-an-mcp-server-438)).
- **`asciify-engine/react`**: `useAsciify(kitFunction, options)` and `<Asciify mount={…}>` ([kit.md](kit.md#react-438)). React is an
  optional peer dependency of that entry only.
- **Thirteen more named character sets:** `bars`, `quadrants`, `katakana`, `matrix`, `dots`, `geometric`, `math`, `stars`,
  `circuit`, `numbers`, `binary`, `bourke`, `terminal`.
- **Fields behind a full-screen modal dialog stop drawing** (fields, kit components and CPU backgrounds keep their last frame)
  and start again when it closes. A small dialog that leaves a field in view does not stop it.
- **`<img>` sources decode off the main thread**, like URL sources: the first frame of such a field can arrive a frame later
  than before.

## 4.39: text diagrams that line up

- **`asciify-engine/diagram`** (new entry): `box`, `table`, `tree` and `fixDiagram`, plus `textWidth`, `padTo`, `wrap` and
  `graphemes` ([diagram.md](diagram.md)).
- **`--fix`** on the command line, and the MCP tools `asciify_fix_diagram`, `asciify_table`, `asciify_box`, `asciify_tree`.
- Nothing else changed: no option, output or look of 4.38 is different.

## 4.40: 21 Studio styles, four field finishes

- **`STUDIO_STYLES` has 45 entries.** A selector that lists them all (or a `Record<StudioStyle, …>`) gains the 21 of
  `STUDIO_EXTRA_STYLES`; `KIT_STYLES` keeps its 24.
- **Field `post`** takes `vignette`, `glitch`, `dust`, `tint`, `tintAmount` and `tintBlend`. Nothing changes until they are set.


## 4.41: the 4.40 styles on a light ground, Unicode 17 widths

- **Looks changed** for the 4.40 Studio styles: on a light ground (a dark ink) they no longer fade, and `comic` in one ink
  and `topography` draw differently on either ground. Pin `4.40.0` to keep the old drawing.
- **`textWidth`** and the diagram tools follow Unicode 17: a text-style symbol such as `🌡` without `U+FE0F` takes one column,
  where 4.40 gave two. A layout that relied on the old count moves by a column on lines that have one.
- An empty `charset` draws with the default characters; emoji charsets come out whole; `toBlockGrid`'s `dither: true`
  diffuses.

## 4.42: a look for every style, a pencil sketch

- **looks.md** has 21 more looks, one for each 4.40 style; a gallery that lists every look gains them.
- **Looks changed** for `sketch` only: single outlines and long hatching. Pin `4.41.0` to keep the old drawing.

## 4.43 to 5.2: OKLab dithering, optical waves, unified v5 API & 55% smaller core bundle

- **4.43–4.46**: Adds `/terminal` (DEC Mode 2026 animations + `.cast` → animated SVG/GIF) and `/live`; linear-light γ 2.2 dithering (`dither.linear`), serpentine error diffusion (`dither.serpentine`), perceptual OKLab palette matching (`dither.colorSpace: 'oklab'`), Hilbert-curve `riemersma` (**19** algorithms total), zero-WebGL SVG/CSS dither fills (`ditherPatternSvg`, `ditherPatternDataUri`, `ditherPatternCss`), `waveTransition`, and WebGL2 60 fps `createStudioGpuDither`.
- **5.0–5.1**: Adds `silkVeil`, `spatialRelight` (`SpatialUNetV2` depth/normals/subject), 4 luxury optical finishes (`mercury`, `prism`, `foil`, `silk` — **11** finishes total, **51 `STUDIO_STYLES`**, **88** curated looks in [looks.md](looks.md)), `foveatedAscii`, `livingStill`, `materialArtDirector`, `glyphLightField`, `flowLockedAscii`, `dualRealityField`, `variableCopyField`, `infiniteAsciiCanvas`, `ncaField`, `mountProceduralHero`, `autoTone` & `glyphNet` (`/glyph-net`), and shader hovers/taps (`liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`).
- **5.2**: Unifies `hover`/`cursor`, `click`/`tap`, `hoverOptions`, `clickOptions`, `finish`, `palette`, `mark`, `post`, `depth`, and `audio` across **all 25 backgrounds** and `mountGlyphField`; adds zero-GLSL & full-GLSL `defineHover`, `defineClick`, `defineEffect`, and 5-mode `defineBackground`; adds `asciify-engine/canvas` multi-layer ASCII editor & timeline; adds `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `createAsciifyComponent` on `/react`; splits 5 heavy optional GPU subsystems into on-demand chunks (`dist/field.js` **-54.6% gz**, `ditherPatternSvg` **-95% gz**); and accelerates CPU dithering (up to **3.6×**), neural models (**3×**), and `toAsciiGrid` (**4.3 ms** at 1080p).
- Note on root exports: v5 restores `CHARSETS` on root `asciify-engine` as an alias for the canonical `CHARACTER_SETS` (alongside `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`, `FIELD_HOVER_IDS`, `STUDIO_HOVER_IDS`). Legacy v3 `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, and `LIVING_STYLE_PRESETS` remain removed.

## 5.3.0: Deterministic video, pure-Node headless parity, Unicode 16.0 octants & true consistency

Additive and backward-compatible. Highlights:

- **Deterministic Programmatic Video (`asciify-engine/video`, 19th entry point)**:
  - New `asciify-engine/video` entry with zero React deps: `enableVideoRenderMode()`, `setRenderMode()` / `getRenderMode()`, `preloadBackground()`, `createVideoBackground()`, `createVideoField()`, `createDeterministicClock()`, `frameToTime()`, and `renderVideoFrameSequence()`.
  - `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `background()`, and `mountGlyphField()` now accept `frame`, `fps`, `time`, `seed`, `allowSoftware`, and `preserveDrawingBuffer`, with synchronous `seek(seconds)`, `renderFrame(seconds?)`, and `resume()` methods — enabling 3-line Remotion scenes, Hyperframes/Motion Canvas drivers, and Remotion Lambda / SwiftShader rendering with zero Frame-0 blank flashes ([video-frameworks.md](video-frameworks.md)).
- **True Consistency Across Every Surface**:
  - **31 canonical `CHARACTER_SETS`** with `resolveCharset()` working uniformly across `mountGlyphField({ charset: 'braille' })`, backgrounds, Studio, `toAsciiGrid`, and CLI, plus `calibrateCharset: true` on `GlyphField` for monotonic ink ordering in any font.
  - Custom `defineBackground({ shader })` now works across **all 11 Retina & luxury finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`) and deterministic `time`/`frame`/`fps`/`seed`.
  - OffscreenCanvas `worker: true` now statically registers all 11 GPU surface finishes and all built-in shader hovers & clicks (`liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`) plus `seek`/`renderFrame`/`resume`.
  - Unified 31-font FIGlet registry (`BANNER_FONTS` / `STUDIO_TEXT_FONTS` / `resolveFigletFont`) shared across Studio, CLI, and pure-Node `textBanner()`.
- **Pure-Node Headless Pipeline & Unicode 16.0 Octants (`asciify-engine/headless`)**:
  - Added `renderBackgroundFrame()` (all 25 presets, 11 finishes, 6 formats: `'grid' | 'rgba' | 'png' | 'svg' | 'text' | 'ansi'`), `ditherPixels()`, `rasterizeGrid()`, `encodePng()` (PNG & APNG, pure `Uint8Array`), `encodeGif()`, and `textBanner()` directly on `asciify-engine/headless`.
  - Added Unicode 16.0 **Block Octants** (`toBlockGrid({ mode: 'octant' })` and CLI `--octant` / `-m octant`) with globally optimal OKLab 2-colour partitioning, plus full SVG vectorization of Braille dots, Octants, and all 128 Box Drawing characters (`U+2500..U+257F`, including rounded corners & double lines) in `gridToSvg()`.
- **Studio CPU↔GPU Dither Parity & Zero-WebGL `ditherImage`**:
  - Bit-aligned OKLab + IEC linear-light parity between CPU `ditherPixels()` and WebGL2 `createStudioGpuDither()` across all 11 GPU-accelerated algorithms.
  - `ditherImage({ algorithm })` now runs all 19 OKLab dither engines in zero-WebGL Canvas2D mode ([dither.md](dither.md)).
- **CLI & Agent Discoverability**:
  - Added `asciify-engine bg <preset>` (deterministic MP4/WebM/GIF/PNG/SVG/frame-sequence/`-f raw-rgba` FFmpeg pipes), `asciify-engine compress <video-or-gif>`, `--octant`, `--seed`, `--time`, `--palette`, `--finish`, and all 19 `--dither` algorithms ([cli.md](cli.md)).
  - Added Official MCP Registry manifest (`server.json`), `smithery.yaml`, repo-root `AGENTS.md`, updated `context7.json`, shadcn registry docs (`https://asciify.org/r/<name>.json`), and new skill references `video-frameworks.md` and `dither.md`.

## 5.3.1: True 2×4 Retina GPU `braille`/`octant` marks, creative-freedom AEO & `live.md`

Additive and backward-compatible. Positions `asciify-engine` as the programmable creative engine where developers and coding agents can invent *anything* in ASCII, OKLab dithering, WebGL2 shaders, custom hover/click physics, live-coded cell art, and deterministic video without hand-rolling raw `<canvas>` loops:

- **23 GPU Marks (`FIELD_MARKS` 21 → 23)**: Added true 2×4 sub-cell Retina GPU **`'braille'`** and **`'octant'`** marks in `mountGlyphField` / `background()` — sampling 8 subpixels per cell natively in WebGL2 with zero font dependency ([glyph-field.md](glyph-field.md)).
- **Live-Coding Reference ([live.md](live.md), 28th skill guide)**: Complete documentation for `asciify-engine/live` (`mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS`, `liveFrameToText`/`Ansi`/`AsciiGrid`, Conway's Game of Life, audio spectrum visualizers, and deterministic `.step(dt)` frames).
- **MCP Creative Authoring Upgrade (`asciify-engine/mcp`)**:
  - Added 2 creative authoring recipes (`16 → 18`): `live-cell-program` (`asciify-engine/live`) and `stateful-creative-paint` (`defineBackground({ paint })` + `onHover`/`onClick` inheriting all 11 GPU finishes, 31 charsets, and 23 GPU marks).
  - Added `build-custom-creative-ascii` MCP prompt (`6 → 7`), exposed `creativeAuthoring` in `asciify_catalog('all')`, updated `asciify_recommend` to rank programmable hatches #1 for bespoke creative prompts, updated `MCP_MARKS` to **23** (`braille`, `octant`), and updated the shadcn registry count to **10** (including `ascii-hero`).
- **Docs & Registry Polish**: Added stateful/persistent hover & click painting, 3D `depth`/`normal`/`subject` guidance, and GSAP/Motion `.params` tweening to [make-your-own.md](make-your-own.md), added `ascii-hero` to [components.md](components.md), and refreshed `SKILL.md`, `openai.yaml`, `README.md`, `AGENTS.md`, `context7.json`, and `server.json`.

## 5.4.0: Deep consistency — unified palettes, unambiguous frame methods, CLI & Python 5.4 parity

Additive and backward-compatible consistency pass across the JS/TS engine, Studio, CLI, MCP server, Python port, and all 28 skill references:

- **Single Canonical Palette Source (`PALETTES` in `taxonomy.ts`)**: Unified colliding palette names (`asciify`, `paper`, `pastel`, `cobalt`) so `background()`, `ditherImage()`, Studio, and CLI resolve identical stops from `PALETTES` (while keeping legacy Studio palette variants explicitly available as `asciify-gold`, `riso-duo`, `paper-dark`, and `pastel-dark`).
- **Unambiguous Deterministic Frame APIs**: Added explicit `renderFrameAt(seconds)` on `GlyphField` / `BackgroundHandle` (seconds) and `renderFrameIndex(frame)` on `createVideoBackground` / `createVideoField` (0-based frame index), keeping `renderFrame(...)` and `seek(seconds)` backward-compatible. Documented the `cellAspect` convention clearly across GPU `/field` (`width / height`) vs `/headless`, `/canvas`, and CLI (`height / width`).
- **Studio, CLI & MCP Consistency**: Documented `exportStudioText`/`Ansi`/`Svg`/`Html` and `font`/`fontWeight` on `/studio`, OKLab `--palette` support and `bg` controls (`--speed`, `--cols`, `--rows`, up to `8192` px) on CLI, 3D camera options on local stdio MCP `asciify_image`, and all 13 hosted HTTP / 16 local stdio MCP tools.
- **Pure-Python Port Synced to `5.4.0` (`engine/python/`)**: Synced with all 31 `CHARACTER_SETS`, Unicode 16.0 `octant` blocks, 19 OKLab dither engines, and `AsciiCanvas`.
- **Full Skill & Example Audit**: Refreshed all 28 reference guides and `engine/examples/*.ts` to canonical `hover:` / `click:` APIs, 25 curated backgrounds, 11 finishes, 23 GPU marks, 51 Studio styles, 128×128 blue noise, and 19 package entry points.

## 5.4.1: Hardening, `canvas.md` (29th skill guide), 18 shadcn items & complete catalog parity

Patch hardening release with zero breaking changes and zero visual regressions:

- **Agent Skill Spec & Snippet Hardening**: Tightened `SKILL.md` frontmatter `description` strictly under the 1,024-character Agent Skills spec limit, updated the Remotion quickstart with `enableVideoRenderMode()`, fixed `live.md` PNG rasterization (`rasterizeGrid` + `encodePng([raster], [0], false)`), and fixed `video-frameworks.md` Three.js `renderVideoFrameSequence` (`target: vf`).
- **New `references/canvas.md` (29th skill reference guide)**: Full type-verified reference for `asciify-engine/canvas` (`createAsciiCanvas`, `canvasFromGrid`, `canvasFromText`, `deserializeAsciiCanvas`, `diffAsciiGrids`, `createAsciiTimeline`) and Pure-Python `create_ascii_canvas` parity.
- **Headless Dither & Palette Ergonomics**: Documented optional defaults and unified `PALETTES` resolution on `ditherPixels()` plus direct `palette` support on `toAsciiGrid(..., { dither, palette })` ([headless.md](headless.md)).
- **Complete Component & Registry Parity**: Added `AsciiHero`, `spatialRelight`, `luxuryField`, `dualRealityField`, and `variableCopyField` reference sections to [kit.md](kit.md) (all **25** components in [components.md](components.md) now have Options & Methods docs), updated canonical counts everywhere to **18** shadcn registry items, **21** `SHADER_PALETTES` (incl. `sky-cobalt` + 4 WCAG AAA), **21** `PALETTES`, **29** `STUDIO_PALETTES`, **56** `KIT_STYLES`, **51** `STUDIO_STYLES`, **25** components, and **29** skill guides, and added `"python"` to `context7.json`.

## 5.5.0: First-class Vue, Svelte, Angular & Web Components adapters (`22` entries, `30` skill guides, `20` MCP recipes)

Additive minor release with zero breaking changes and zero visual regressions. Highlights:

- **Three New Framework Entry Points (`19 → 22` tree-shaken entries, see [frameworks.md](frameworks.md))**:
  - **`asciify-engine/vue` (Vue 3 & Nuxt 3)**: Ships `<AsciiHero>`, `<AsciiBackground>`, and `<AsciiField>` components, `useAsciiBackground`, `useAsciiField`, and `useAsciify` composables, and `vAsciiBackground` / `vAsciify` directives. SSR-safe on import (Nuxt `<ClientOnly>` optional), with `vue` kept as an optional peer dependency of this entry only.
  - **`asciify-engine/svelte` (Svelte 3/4/5 & SvelteKit)**: Ships zero-dependency Svelte Actions `asciiBackground` (`use:asciiBackground`), `asciiHero` (`use:asciiHero`), `asciiField` (`use:asciiField`), `asciify` (`use:asciify`), and `createAsciifyAction` — native Svelte 5 runes (`$state`, `$derived`) and SvelteKit SSR compatible.
  - **`asciify-engine/angular` (Angular 16–20 & Standard Web Components)**: Ships `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, and `createAsciifyController` with `NgZone` (`runOutsideAngular`) + `DestroyRef` (`onDestroy`) for Standalone, Signals, Zoneless, and SSR apps (zero `@angular/core` runtime coupling), PLUS `registerAsciifyElements()` registering `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` Custom Elements for Angular `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel, and plain HTML.
- **30th Skill Reference Guide & 20 MCP Recipes**:
  - Added [frameworks.md](frameworks.md) (**30** reference guides; **31** MCP `SKILL_TOPICS` incl. `skill`), expanded `MCP_RECIPES` from `18 → 20`, and added a 10-task blind Agent Eval harness (`npm run test:agent-eval`).
- **Synced Pure-Python PyPI `5.5.0` Release**:
  - Bumped `engine/python/` (`pip install asciify-engine`) to `5.5.0` alongside npm `asciify-engine@5.5.0`.

## 5.6.0: First-class Astro & View Transitions adapter (`23` entries, `21` MCP recipes)

Additive minor release with zero breaking changes and zero visual regressions. Highlights:

- **New `asciify-engine/astro` Entry Point (`22 → 23` tree-shaken entries, zero dependencies, 100% SSR safe; see [frameworks.md](frameworks.md))**:
  - Server-side `.astro` frontmatter attribute helpers (`astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`) for full TypeScript autocomplete with zero client framework JS.
  - Automatic Astro View Transitions (`<ClientRouter />` / `<ViewTransitions />`) lifecycle via `initAsciifyAstro()`, `hydrateAsciifyAstro()`, and `onAstroPageLoad()` — tearing down WebGL2 instances on `astro:before-swap` while preserving `transition:persist` elements with zero flicker, and rehydrating on `astro:page-load`.
  - View-Transitions-safe imperative mounts (`mountAstroBackground`, `mountAstroHero`, `mountAstroField`, and `mountAsciifyAstro` for all **25** kit components), plus `registerAsciifyElements()` and `preloadBackground()` re-exports.
- **MCP (`21` Recipes), 11-Task Agent Eval & Pure-Python `5.6.0` Sync**:
  - Added the `astro-setup` MCP recipe (`20 → 21` recipes), expanded the blind Agent Eval harness (`10 → 11` tasks), and synced `engine/python/` (`pip install asciify-engine`) to `5.6.0`.

## 5.7.0: SolidJS & standalone Web Components (`/solid`, `/elements`, `/elements/auto`), 27 shadcn items, MCP `2025-11-25` & Pure-Python 5.7 parity (`26` entries, `22` MCP recipes, `10` prompts, `34` skill guides)

Additive minor release with zero breaking changes and zero visual regressions. Highlights:

- **Three New Entry Points (`23 → 26` tree-shaken entries, see [frameworks.md](frameworks.md))**:
  - **`asciify-engine/solid`**: First-class SolidJS & SolidStart adapter (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `createAsciifyComponent`, `use:asciiHero`/`asciiBackground`/`asciiField`/`asciify` directives, `preloadBackground`).
  - **`asciify-engine/elements` & `asciify-engine/elements/auto`**: Dedicated zero-dependency Web Components entry (`registerAsciifyElements`, `preloadBackground`, `AsciiBackgroundElement`, `AsciiHeroElement`, `AsciiFieldElement`) plus zero-JS CDN auto-define (`https://esm.sh/asciify-engine/elements/auto`) for HTMX, Rails, Laravel, Lit, WordPress, and plain HTML.
- **Headless, Canvas, Video & Diagram Additions**:
  - Added `renderBackgroundGif` & `renderBackgroundAnimatedSvg` (`asciify-engine/headless`), `deserializeAsciiTimeline` (`asciify-engine/canvas`), `preloadFieldShaders` & `bindScroll` (`asciify-engine/video`), and `sparkline` / `brailleChart` / `barChart` (`asciify-engine/diagram`).
- **100% shadcn Registry Coverage (`18 → 27` items via `@asciify/<slug>`)**:
  - Added the 9 remaining flagship components (`dual-reality`, `variable-copy`, `morph-hero`, `image-accordion`, `ascii-video`, `ascii-dropzone`, `ascii-disintegrate`, `ascii-chart`, `ai-thinking`) covering all 25 flagship catalog components + 2 dither utilities.
- **MCP `2025-11-25` Protocol Compliance & Codegen Fixes**:
  - Added `outputSchema` on all 4 structuredContent tools (`asciify_catalog`, `asciify_validate`, `asciify_recommend`, `asciify_dither_svg`), `completion/complete` autocomplete across prompt & resource template arguments, `icons`/`websiteUrl`/`description` on `initialize.serverInfo`, 3 new prompts (`7 → 10`: `add-framework-ascii`, `add-python-ascii`, `add-shadcn-component`), 22nd recipe (`solid-elements-setup`), and fixed `shadcn` + non-hero framework codegen to import `@/components/asciify/<slug>` with zero `as never` casts and zero empty `{}` stubs.
- **Skills (`30 → 34` Guides), 13-Task Agent Eval & Pure-Python `5.7.0` Parity**:
  - Tightened `SKILL.md` frontmatter description to ~356 trigger characters with `license: MIT`, added 4 concise AEO references (`python.md`, `compare.md`, `agents-mcp.md`, `backgrounds-index.md`), expanded the blind Agent Eval harness (`11 → 13` tasks), and synced `engine/python/` (`pip install asciify-engine`) to `5.7.0`.
