---
name: asciify-engine
description: "Asciify attached or linked images, GIFs, video and 3D models: convert them to ASCII art with the asciify-engine command (text for a reply, ANSI for a terminal, SVG or animated SVG for a README), and build ASCII components and backgrounds for websites. Use when someone says asciify or asks for ASCII, text, braille or block art of a photo, logo, file or URL, a text banner, or ASCII in a terminal; and for interface components in characters (loading, status, toasts, tabs, AI states, charts, transitions, pages), animated backgrounds and heroes inked from the site's theme, live image, video and 3D fields on the GPU, artwork looks and art styles for wallpapers, posters and prints, hover and motion, type layered over media, export, rendering performance, and ASCII on servers and at the edge."
metadata:
  tested-engine: "5.2.1"
  updated: "2026-12-21"
---

# Asciify Engine

Use the published `asciify-engine` npm package. Tested against **5.2.1**. Check the application's installed version and its public types before using newer options; a local checkout can contain unpublished changes.

- Hosted MCP (Streamable HTTP, zero install): `https://asciify.org/mcp` · Local stdio MCP (adds image/GIF/video/3D/FIGlet tools): `npx -y asciify-engine mcp`
- Agent entry: https://asciify.org/skill (redirects to this Markdown document).
- Components: https://asciify.org/components · Looks: https://asciify.org/looks · Backgrounds: https://asciify.org/backgrounds
- Playground: https://asciify.org/editor · API documentation: https://asciify.org/docs/api
- Repository: https://github.com/ayangabryl/asciify-engine

```sh
npm install asciify-engine@latest
```

Entries (18 total, all tree-shaken with zero runtime dependencies): `asciify-engine` (root quickstart + unified `CHARSETS`, `STYLES`, `HOVERS`, `PALETTES`, `BACKGROUND_GROUPS`); `/backgrounds` for all **25 curated generative backgrounds** (7 full-color GPU shaders + 8 atmospheric/geometric + 5 editorial + 5 simulations) + 4 distilled Neural Cellular Automata physics fields (`ncaInk`, `ncaFerrofluid`, `ncaCaustics`, `ncaSilk`) + APF1 zero-bandwidth procedural video heroes (`mountProceduralHero`) + declarative & GLSL authoring (`defineHover`, `defineClick`, `defineTap`, `defineEffect`, 5-mode `defineBackground`) — all 25 backgrounds share identical `hover`/`cursor`, `click`/`tap`, `hoverOptions`, `clickOptions`, `finish` (11 values: `plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), 20 `SHADER_PALETTES` (including 4 WCAG AAA colorblind-verified palettes), 23 `CHARACTER_SETS`, `mark` (21 values), `post`, `depth`, `scope`, `onClick`/`onHover`, and optional `audio`/`bpm`; `/components` for drop-in UI primitives, physically-based 3D-beveled optical materials `luxuryField`, single-context 1,000-board infinite GPU canvas `infiniteAsciiCanvas`, photo-adaptive WebGL2 depth-relighting `silkVeil`, 3D single-photo relighting `spatialRelight`, DINOv2-distilled multi-scale foveated Quadtree ASCII `foveatedAscii`, living cinemagraphs `livingStill`, 5-material semantic art direction `materialArtDirector`, 3D character light-fields `glyphLightField`, flow-locked video ASCII `flowLockedAscii`, dual-reality Light/Dark illusions `dualRealityField`, variable-font readable photo typography `variableCopyField`, 3D contour typography `contourField`, semantic optimal-transport `semanticMorph`, neural voice prosody `createProsodyAnalyzer`, WCAG 2.2 guardrails, `waveTransition`, and zero-WebGL SVG dither; `/canvas` for building interactive ASCII art editors & animations (`createAsciiCanvas`, multi-layer compositing, smart box-joining `drawLine`, `drawRect`, `drawEllipse`, `floodFill`, `undo`/`redo`, `diffAsciiGrids`, `createAsciiTimeline`, JSON serialize); `/react` for drop-in `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent`; `/studio` for 51 art styles, 19 OKLab dither engines, looks, and export; `/terminal` for CLI/TUI bindings; plus `/kit`, `/core`, `/field`, `/hover`, `/headless`, `/glyph-net`, `/model`, `/decode`, `/diagram`, `/live`, `/mcp`. Heavy optional GPU subsystems (`spatial-infer`, `blue-noise`, `field-surface-shaders`, `photo-cues`, `look-effects`) load strictly on demand.

## Asciify an attachment

When someone says asciify (or "turn this into ASCII", "make this ASCII art") and attaches or names an image, GIF, video, 3D model or URL, convert it now with the command and hand back the result; ask nothing about flags first. Per-media defaults, their words mapped to flags, READMEs and failures: [convert-attachments.md](references/convert-attachments.md).

1. **Find the file.** A path in the message (Claude Code pastes dropped files as paths); `/mnt/user-data/uploads/` in Claude apps, which expect what you hand back in `/mnt/user-data/outputs/`; the workspace in Cursor and Codex. Pass image, GIF and model URLs straight in; download a video first. A picture pasted with no file behind it: look where this environment keeps uploads, and if there is no file, say in one line that you need the file or its path. Never draw a stand-in by hand.
2. **Check the command.** `npx -y asciify-engine@latest --version` must print 4.33.0 or later (Node 18 or later); a project that depends on 4.33 or later can run its own `npx asciify-engine`. `could not determine executable to run` means npm has no 4.33 yet: say so.
3. **Convert for where it goes.** Text for your reply (`-f text`, and `--still` for a GIF, video or model so nothing plays), and a file worth keeping:

   ```sh
   npx -y asciify-engine@latest photo.jpg -f text -w 80 --cell-aspect 2.4     # the reply (leave out --cell-aspect in a terminal)
   npx -y asciify-engine@latest photo.jpg -o photo.svg --background '#000000'  # the file: in colour, sharp at any size
   npx -y asciify-engine@latest loop.gif -o loop.svg                           # a GIF or video (ffmpeg): an animated SVG
   npx -y asciify-engine@latest helmet.glb --spin -o turn.svg                  # a 3D model: one full turn
   ```

   Logo, line art or a scan, dark on white: add `--light`. A README: `--ink '#24292f' --dark-ink '#e6edf3' --title "…"`. A terminal: ANSI (`-o art.ans`). To post or send it: a picture, `-o art.png`, `.gif` or `.mp4`. Several files: `-o 'ascii/{name}.svg'`. Playback and the 3D viewer run only in the user's own terminal: give them the line, such as `npx asciify-engine helmet.glb`.
4. **Hand it back.** Read the text first; if the subject does not read, try `--light`, `--invert`, a crop or more columns. Then the text in a code block fenced with four backticks, the file and where it is, one line on what you chose, and one alternative (braille, colour blocks, the classic ramp, a wider file), not a menu.
5. **Live on their website instead?** A hero, background, component or turning model on a page is the kit, a field or `modelSource`, not the command: read on.

## For a website: kit first

Most web requests are a feeling ("make the loading state feel alive", "a calm background behind pricing", "like asciify.org") rather than an API. Work in this order:

1. **Is it a UI component or a background?** Almost always, yes. Read [applying-asciify.md](references/applying-asciify.md) (the house design: when characters earn a place, ink, the clear zone and veil, density, radii, motion, performance, accessibility, which background suits which surface), then take the call from [components.md](references/components.md) and its options from [kit.md](references/kit.md). Stop there unless the kit has no option for the look.
2. **Read the request.** Subject (their media, a word, or nothing), placement (hero, card, control, background behind text), mood words, interaction, any reference site.
3. **Read the design.** Open the project's tokens: ground and surface colours, text colours, the one accent, mono and display fonts, radii, light and dark themes, motion durations and easing, reduced-motion handling. Map the kit's ink tokens (`--ascii-ink`, `--ascii-ink-strong`, `--ascii-success`, `--ascii-warning`, `--ascii-error`) onto them; never add a brand colour.
4. **Decide living or still.** Follow the user's words; keep art behind text, in grids and in data views still; reduced motion always gets a still. See [living or still](references/design-matching.md#living-or-still).
5. **Say what you chose in one line** and offer one alternative. Ask only when the media is missing or motion would be new to a site that has none.

[design-matching.md](references/design-matching.md) maps mood words to settings for the lower-level APIs and media looks.

| The user wants | Use |
| --- | --- |
| A content-aware 3D-warped micro-dot, ASCII, Braille, or Bayer dither Silk Veil for AI image generation (`generating -> refining -> done`), inpainting/upscaling, progressive image reveals, or interactive photo hover | `silkVeil` from `asciify-engine/components` (5.0) |
| Any of the **25 curated generative backgrounds** (7 full-color shaders `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderGrain`, `shaderTopo`, `shaderZine` + `topographic`, `ribbon`, `zine`, `halo`, `swell`, `drift`, `caustics`, `contour`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, `wordField`, `fluid`, `estuary`, `capillary`, `shockwave`), all supporting identical `hover`, `click`, `hoverOptions`, `clickOptions`, 11 `finish`es, `palette`, `charset`, `audio`/`bpm` | `background` + preset from `asciify-engine/backgrounds` (5.2) |
| An interactive ASCII art editor, roguelike map canvas, diagram painter, or frame-by-frame ASCII animation engine (multi-layer compositing, smart box-joining lines, flood fill, undo/redo, grid diff, animated SVG export) | `createAsciiCanvas`, `createAsciiTimeline`, `diffAsciiGrids` from `asciify-engine/canvas` (5.2) |
| Drop-in React / Next.js hero, background, or live media ASCII field with zero manual `useEffect` / `useRef` boilerplate | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `useAsciify` from `asciify-engine/react` (5.2) |
| Custom hovers, custom click waves, or custom backgrounds (declarative zero-GLSL modes, 2D Canvas `paint()`, JS `simulation`, GLSL `shader`, or live `source`) | `defineHover`, `defineClick`, `defineBackground`, `defineEffect` from `asciify-engine/backgrounds` or `/field` ([make-your-own.md](references/make-your-own.md), 5.2) |
| A zero-shift HiDPI WebGL2 ASCII/dither optical wave transition between views, themes, tabs or screens (Retina ASCII glyph atlas, 64-level Bayer 8×8, Blue Noise, Halftone, or Liquid Glass; horizontal, vertical or radial) | `waveTransition` from `asciify-engine/components` (5.0) |
| A zero-WebGL SVG or CSS dither texture fill for buttons, badges, cards or static backgrounds (`bayer4`, `bayer8`, `blue-noise`, `halftone`, `lines`, `dots`) | `ditherPatternSvg`, `ditherPatternDataUri`, `ditherPatternCss` from `asciify-engine/kit` (4.45) |
| A UI component in characters: button loading, status, toasts, tabs, pills, odometer, chart, AI thinking and streaming, transitions, sign-in, pricing, 404; event-site pieces (scrambling headers and headlines, morphing hatched heroes, dithered glows, a dotted globe, two-tone photos, assembling wordmarks, a spray cursor); an ASCII ocean of swimming creatures; interactive backgrounds visitors stir, grow and ripple | `asciify-engine/kit` ([applying-asciify.md](references/applying-asciify.md), [components.md](references/components.md), [kit.md](references/kit.md)) |
| Any of the above in a React or Next.js app | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciify(kitFunction, options)` or `<Asciify mount={…}>` from `asciify-engine/react` ([kit.md](references/kit.md#react-438)), 5.2 |
| A background behind a hero, pricing, docs or a section, light or dark | Kit `fieldBackground(el, { preset: 'hero', clear })` (asciify.org's hero) or `background(el, { preset, clear })` with one of the curated presets below |
| Their word or brand in characters | Kit `wordmark`, or `background()` with `wordField` |
| Their video in characters on the page | Kit `asciiVideo` |
| Their photo, video or GIF converted, optionally answering the cursor | Advanced: `asciify` / `asciifyVideo` / `asciifyGif`, plus `mountHover` from `/hover` |
| Something the built-ins do not have: a new background, a new hover, a new click or pointer interaction, their own characters or symbols | Write it: `defineBackground` (a GLSL scene or a JavaScript simulation), `defineHover`, a `charset` and `font`. Follow [make-your-own.md](references/make-your-own.md), 4.34 |
| A full-bleed field with a look the kit has no option for | Advanced: `mountGlyphField` from `/field` ([glyph-field.md](references/glyph-field.md)) |
| A hover, reveal or motion in the brand's own design, beyond the built-in ones | `defineFieldEffect` with `mountGlyphField` ([glyph-field.md](references/glyph-field.md#custom-effects-433-experimental)); recipes in [effect-recipes.md](references/effect-recipes.md) |
| A ready-made hover or click on any photo, video or background (liquid glass, gold burnish, studio light, silk fold; gold bloom, ink drop, silk sweep, glyph decode) | `hover:` / `tap:` by name on `mountGlyphField`, or `cursor:` / `tap:` on a background ([glyph-field.md](references/glyph-field.md#shader-hovers-and-taps-5132)) |
| A three.js / React Three Fiber scene, game or app canvas drawn live as characters | `mountGlyphField(canvas, { source: renderer.domElement, live: true })` ([glyph-field.md](references/glyph-field.md#live-sources-3d-scenes-and-app-canvases-433)) |
| Their own UI (a card, a form, a view) drawn in characters, live, for a transition or a hover | `elementSource` from `/kit` as a `live` field source ([kit.md](references/kit.md#elementsource-433-experimental)) |
| ASCII on a server, at the edge or in a terminal: OG images, emails, CLI banners, READMEs, bots | `toAsciiGrid` from `asciify-engine/headless` ([headless.md](references/headless.md)) |
| A picture, GIF, video or 3D model someone attached or linked, as text for a reply, ANSI for a terminal, SVG, or an animated SVG for a README | The `asciify-engine` command ([convert-attachments.md](references/convert-attachments.md), [cli.md](references/cli.md)) |
| A text diagram, table, box or file tree for a reply, a README or a terminal, or lining up a diagram whose edges wander | `asciify-engine/diagram` (`fixDiagram`, `table`, `box`, `tree`), `npx asciify-engine --fix`, or the MCP tools ([diagram.md](references/diagram.md)), 4.39 |
| ASCII art tools for an agent or IDE (Claude, Cursor, VS Code) without writing code | `npx asciify-engine mcp`, an MCP server ([cli.md](references/cli.md#as-an-mcp-server-438)), 4.38 |
| Text art whose tones must hold in a particular font, size or screen | `measureGlyphs()` then `glyphs` on `/headless` ([headless.md](references/headless.md#the-font-the-text-is-shown-in-measureglyphs-438)), 4.38 |
| The best photo-to-text for a still, or crisp line art and type | `autoTone(pixels)` spread into the options, or `matcher: glyphNet`, from `asciify-engine/glyph-net` ([headless.md](references/headless.md#tone-for-the-picture-and-a-learned-matcher-asciify-engineglyph-net-5135)), 5.1.35 |
| A 3D model (glTF/GLB, OBJ, STL, PLY) as ASCII in code, or a live hero on a page | `asciify-engine/model`, `modelSource` ([model.md](references/model.md)) |
| Image files (PNG, JPEG, GIF, BMP, PNM, QOI) to pixels with no dependencies, at the edge or in Node | `decodeImage` from `asciify-engine/decode` ([headless.md](references/headless.md#getting-pixels)) |
| A playing video or 3D canvas as text (a string per frame, not drawn on screen) | `createAsciiGpu()` from `asciify-engine/headless` ([headless.md](references/headless.md#on-the-gpu-createasciigpu)) |
| Their photo or video as finished artwork in a named look: a wallpaper, poster, cover, print or hero artwork ("newsprint", "riso", "phosphor", "engraving", "Lego") | `mountStudio` / `exportStudio` from `/studio` with a look from [looks.md](references/looks.md) |
| Art styles, saved looks, masks, effects, PNG/MP4/GIF export | Advanced: `mountStudio` from `/studio` ([studio-workspace.md](references/studio-workspace.md)) |
| Several media and text layers in one artwork | Advanced: `mountStudioProject` from `/studio` ([layered-projects.md](references/layered-projects.md)) |
| A text banner or lettering | In a terminal, a reply or a README: `npx asciify-engine --text "Hi" --font Slant` ([cli.md](references/cli.md)); on a page: `asciifyText` / `renderTextToCanvas` |
| A splash or banner for a command-line tool someone is building (its logo or name in characters when it starts) | `npx asciify-engine logo.png --relief --tone -c standard --ink '#hex,#hex' -o splash.mjs`, then `print()` or `reveal()` from the module; a name: `--text "name" --font "ANSI Shadow" --ink '#hex,#hex' -o splash.mjs` ([cli.md](references/cli.md#a-splash-for-your-own-cli-436)) |
| Headline text visible through media art | Advanced: layered HTML ([layered-hero.md](references/layered-hero.md)) |

## The kit in one paragraph

Each kit function mounts an `aria-hidden` field over or inside your element, follows its size and border radius, inks it from your theme in light and dark, pauses off screen, honours reduced motion, falls back without WebGL2 to an inert handle that leaves your HTML working, and cleans up on `destroy()`. components.md has every component as a short snippet with the prompt a person gives, in categories Components, AI, Text, Transitions, Media, Pages and Backgrounds. In React, create the handle in an effect and return its `destroy`.

```ts
import { beam } from 'asciify-engine/kit';
const b = beam(card, { palette: 'mono', mode: 'pulse' });
// On unmount: b.destroy();
```

`background()`, its presets, `lazy`, `poster`, `setFieldBudget` and `setGlobalLook` are new in 4.14.0; `halo`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, the GPU `caustics` and `contour`, and the `mark` option are new in 4.19.0. Check that the installed `asciify-engine/kit` exports them; if not, upgrade ([upgrading.md](references/upgrading.md)).

From 4.34.0 a background can also be data: `mountBackground(el, { preset: 'halo', palette: '--brand', clear: 'h1', clearShape: 'text' })` takes a JSON config (from a CMS, a token file or a theme picker) and fetches the preset by id; `<asciify-background preset="halo">` is the same as an element for any framework; `defineBackground(spec)` makes a brand's own preset; and the kit runs under a strict Content-Security-Policy. Use these when the background is chosen outside the code, must be markup, or the site forbids inline styles; otherwise `background(el, { preset })` is the shortest path. See [kit.md](references/kit.md#backgrounds-as-data-434-a-config-an-element-your-own-preset).

## Backgrounds

`background(element, { preset })` draws every background on asciify.org/backgrounds as a scene of the GPU glyph field, in the site's graphite inks and following the global look. Import presets by name; a page pays only for those it imports. `cursor: false` turns the pointer response off for any of them. Which one suits which surface, and how to keep it calm, is in [applying-asciify.md](references/applying-asciify.md#9-backgrounds).

```ts
import { background, swell } from 'asciify-engine/kit';
const bg = background(pricing, { preset: swell, clear: pricingCopy });
```

The **25 curated presets**, as export → `id` (name), all running on the unified GPU glyph field with identical `hover`, `click`, `hoverOptions`, `clickOptions`, 11 `finish`es, 21 `mark`s, `palette`, `charset`, `clear`, `audio`/`bpm`, and `onClick`/`onHover`:
- **7 GPU shaders**: `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderGrain`, `shaderTopo`, `shaderZine`
- **3 editorial plates**: `topographic`, `ribbon`, `zine`
- **4 organic simulations**: `shockwave`, `estuary`, `capillary`, `fluid`
- **4 ambient**: `swell`, `drift`, `halo`, `caustics`
- **4 geometric**: `contour`, `ripple`, `mesh`, `interference`
- **3 technical**: `constellation`, `cascade`, `wordField` → `field`

The retired presets (`aurora`, `halftone`, `dna`, `circuit`, `fire`, `grid`, `morph`, `noise`, `pulse`, `rain`, `silk`, `stars`, `terrain`, `veil`, `voidWell`, `wave`, `weave`, `dune`, `etch`, `facet`, `moire`) are still exported and marked `@deprecated` so old code runs; do not reach for them in new work. [kit.md](references/kit.md#backgrounds) maps each to its replacement. `fieldBackground` is separate: its `hero`, `brand` and `notFound` presets are the asciify.org hero ground, the same ground in the brand colour, and the 404.

Templates already downloaded from asciify.org/backgrounds (`asciiBackground` from a local `./wave.js`) keep working in apps that ship them, but the site no longer offers them; move those apps to `background()` with the closest preset (kit.md maps each).

## Install the agent skill

```sh
npx skills add ayangabryl/asciify-engine --skill asciify-engine
```

This uses the Vercel Skills CLI to install the repository skill and its linked resources. The npm dependency and an installed agent skill update separately. When asked to update Asciify or when an integration needs newer options, follow [references/upgrading.md](references/upgrading.md): check npm's current `latest`, update with the project's package manager, then refresh only this skill in its installed scope. Do not treat this document's tested version as permanently latest, or upgrade unrelated skills/dependencies.

## Verify before handing off

Run the checklist at the end of [applying-asciify.md](references/applying-asciify.md#10-checklist-before-you-finish) for kit work. For any integration, check the real page: readable subject and text in both themes, no stretching or unintended margins, working pointer and keyboard controls, mobile crop, reduced motion, autoplay failure, WebGL off, and cleanup after navigation. Observe several seconds of motion and a loop boundary. State the measured device and settings with any FPS figure; screenshots alone do not establish performance. What the engine guarantees a host page, and its default budgets, are in [performance.md](references/performance.md).

Do not import nonexistent helpers such as `createRecorder` or `recordAndDownload`.

# Advanced: the lower-level APIs

Use these when the request is media converted on a page, art styles or export, or a field look the kit cannot give. They do not handle theme ink, posters, the context budget or fallbacks for you; the rules in applying-asciify.md still apply to the result.

## Choose the integration

For a live project component, start with [project-integration.md](references/project-integration.md): it maps each use case to one rendering pipeline, covers instance ownership, and keeps PNG/video export independent of live playback. Use `/studio` for a new composition with art styles, masks, backdrops and saved settings. It already owns hover/motion; do not add another `/hover` instance on top.

- Static image: `asciify(source, canvas, config)` returns `Promise<() => void>`. Call the cleanup on unmount, including for a still image.
- Video: `asciifyVideo(source, canvas, config)` returns `Promise<() => void>`. Call that function on unmount. Use `fitTo` and `objectFit: 'cover'` for full-bleed heroes; `contain` for a whole-subject preview.
- GIF: `asciifyGif(source, canvas, config)` returns a cleanup function asynchronously.
- Dense custom rendering: use `imageToAsciiTextFrame` and `renderTextFrameToCanvas`; keep the same options when converting and rendering. Use object frames when per-cell mutation is required.

For a hero with HTML layered through the ASCII, read [references/layered-hero.md](references/layered-hero.md) and use the accompanying [HTML](examples/layered-hero.html), [CSS](examples/layered-hero.css), and [JavaScript](examples/layered-hero.js). These are ordinary Vite/bundler inputs, not another npm dependency. Supply your own media.

For crop, scroll, React lifecycle, and low-level API details, read [references/media-api.md](references/media-api.md).

## Start with a readable source

Use ordinary images or footage, then convert them with Asciify. Do not ask an image/video generator to pre-render ASCII. A dark subject with thin highlights tends to become an outline; changing to full color cannot recover missing midtones. Prefer recognizable subjects, broad illuminated surfaces, controlled highlights, and stable framing.

Choose color intentionally:

- `fullcolor`: preserve source colors; do not grayscale source pixels first.
- `grayscale`: gray characters.
- `accent`: a single brand color via `accentColor`.
- `matrix`: green treatment.

Start around `fontSize: 7`, `fps: 24` or `30`, and `maxRenderDimension: 960`. These are a starting budget, not an FPS guarantee. Increase detail only after checking the actual viewport and target hardware. Use `normalize: true` for flat sources when helpful; compare it against `false` on already graded video because frame-by-frame normalization may change the look.

```js
import { asciifyVideo } from 'asciify-engine';
const stop = await asciifyVideo('/hero.mp4', canvas, {
  fitTo: hero,
  objectFit: 'cover',
  objectPosition: 'center',
  fontSize: 7,
  fps: 24,
  maxRenderDimension: 960,
  options: {
    charset: ' .:-=+*#%@',
    colorMode: 'fullcolor',
    normalize: false,
    animationStyle: 'none',
    hoverStrength: 0,
  },
});
// On unmount: stop();
```

## Custom letters

`options.charset` is the density ramp. `customText` repeats a string and is a different feature. To incorporate a brand's letters while retaining shading symbols, build a ramp such as:

```js
const letters = [...new Set('ASCIIFY'.toUpperCase().replace(/[^A-Z]/g, ''))].join('');
const charset = ` .:-=+${letters}#%@`;
```

Preview it: letter glyph densities differ, so arbitrary words are not automatically an evenly ordered ramp. When the user wants the artwork drawn in their name, the kit's `wordmark` or `wordField` background does it; on raw `/field`, put the word after a quiet ramp (`' .,:-+' + word`), use one ink with `shade: 1`, and let brightness carry the image (see [design-matching.md](references/design-matching.md)). Keep the leading space and the light/dense symbols. Use the curated `CHARACTER_SETS.standard.chars`, `detailed.chars`, `blocks.chars`, or `braille.chars` from `/core` when appropriate.

## Engine effects versus studio effects

The core `HoverEffect` IDs are `spotlight`, `magnify`, `repel`, `glow`, `colorShift`, `attract`, `shatter`, `trail`, and `glitchText`. Those remain valid APIs, but they are **not identical to the current website's enhanced interactions**.

The website offers **Trail, Dissolve, Contour, Emboss, Ripple rings, Ink bleed, Water, Silk, Vortex, Magnetic Pull, Scatter, Elastic, Lens wake, Smudge, Loupe, Reveal, Repel, Tilt, Heat haze, and Off** through an optional studio surface module, each with `scope: 'all' | 'subject' | 'outside'` to keep it on a cut-out subject or around it (`rake` is retired and plays Silk). Its ten photo-aware still-image motions—Relight, Specular sweep, Highlight bloom, Glints, Parallax, Slow push, Focus pull, Mist, Drift, Develop—read the image's own light and depth (retired IDs such as `caustics` load as their closest replacement), and they and the fine-dither treatments ship in the same `asciify-engine/hover` module. Use its typed options rather than converting display names into engine `hoverEffect` or `animationStyle` values.

To reproduce those interactions, read [references/studio-effects.md](references/studio-effects.md). Import `mountHover` from `asciify-engine/hover`; no separate download is needed. Keep engine `hoverStrength: 0` and `animationStyle: 'none'` when using it, to avoid applying two effects. Trail is the site's default. Prefer a stationary-grid effect such as Trail or Dissolve when the user wants a wake without spatial displacement.

For built-in hover alone, use a supported `options.hoverEffect` and a restrained nonzero `hoverStrength`; validate its behavior instead of promising that it matches the website.

## Text layering over media art

For interface grounds, text sits on a clear zone and a frosted veil ([applying-asciify.md](references/applying-asciify.md#3-text-over-a-field-clear-zone-plus-frosted-veil)). For a media hero where the headline should read through the artwork, use real HTML and a single isolated hero stacking context:

1. Headline at `z-index: 0`.
2. Transparent ASCII canvas/stage at `z-index: 1`.
3. Description, CTA, and motion controls at `z-index: 2` or above.

Keep these as sibling layers. A transformed or isolated content wrapper can trap all its descendants below the canvas. Set decorative artwork to `pointer-events: none`; attach optional hover input to the positioned hero host. Keep controls clickable, focusable, and visually unobscured. Leave canvas background transparent; an opaque canvas or stage hides the headline beneath it. Choose artwork behind all text when it reads better.

## Performance and lifecycle

- Reduce processing dimensions and cell count before dropping source playback FPS. Do not default to 60 fps on a 24 fps video.
- Start video at 24–30 fps with a 720–960px processing cap. More processing pixels do not create detail absent from the source.
- When the user asks for a smooth, high-frame-rate hero, prefer the kit or `/field` over a canvas pipeline, and keep the canvas pipeline as its fallback.
- Keep stable canvas dimensions; resize on layout changes, not on every animation frame.
- Avoid remounting the renderer on pointer movement or each React render.
- Pause media offscreen and when the document is hidden. Reduced-motion users should get a still; do not merely hide a playing video with CSS.
- Guard asynchronous setup: if a component unmounts before an API resolves, immediately call its returned cleanup. Handle loading failures without removing the HTML content or CTA.
- Compress media at a resolution appropriate to ASCII sampling, remove unused audio, use fast-start MP4, and provide a small poster. Immutable caching requires a content-hashed URL; keep this skill's URL revalidatable.
- Fine dithering can add texture but can shimmer on moving footage. Compare a still and a loop, and offer a non-dithered rendering.
- YouTube page URLs and iframe players are not direct canvas video sources. Use permitted direct media files with suitable CORS; see https://asciify.org/docs/youtube.
- For deterministic composition export, use `/studio`. To record an existing interactive canvas, use a browser `MediaRecorder` with a supported `canvas.captureStream()` format and clean up its tracks; for snapshots, inspect the published `captureSnapshot` / `snapshotAndDownload` types.

## Hero finish

`/hover` supports text-shaped charcoal cutouts (`textMask`), peripheral scanline/fringe control (`edgeEffect`), fixed accent ink, Prism edge softness (`edgeSoftness`), and fixed-grid fluid Trail. See the [complete API, layering example, lifecycle, and fallback limits](references/hero-finish.md).

## Studio composition and export

For a finished artwork in a ready look (wallpaper, poster, cover, print), start from [references/looks.md](references/looks.md): 22 looks, each with the prompt, exact settings, and wallpaper/poster/loop export sizes. For optional wallpaper/backdrops, alternate renderers, palettes, masks, saved looks, text fonts, or deterministic MP4/GIF export, read [references/studio-workspace.md](references/studio-workspace.md). `/studio` is separate from `/hover` and `AsciiOptions`; do not replace an existing hero pipeline just to add a backdrop. Print and illustration styles (stipple, engraving, crosshatch, woodblock, risograph, pointillism): [print-styles.md](references/print-styles.md); source warps: [source-shaping.md](references/source-shaping.md).

## GPU glyph fields

The kit is built on `mountGlyphField` from `asciify-engine/field`. Use it directly only for a look the kit has no option for, and read [references/glyph-field.md](references/glyph-field.md) and the raw-field helper at the end of [components.md](references/components.md#advanced-raw-field). It draws glyph ramps (including words and braille) from images, video or generated motion on WebGL2 with a fluid wake. It does not replace `/studio` for the render styles, dither, print styles, effects or export. Check `isGlyphFieldSupported()`, provide a poster and a fallback, honour reduced motion, and call `destroy()` on unmount. To build your own component with the kit's plumbing instead, use `mountSurface` ([kit.md](references/kit.md#your-own-components)).

## Current catalogs

For multiple media/text layers in one live component, use 4.8+ `mountStudioProject` and read [layered-projects.md](references/layered-projects.md). It shares one playback loop and rendering budgets across up to eight independently styled layers. Persist source keys separately from media, and use `exportStudioProject` for independent exports. Do not create one mounted Studio instance per layer or rasterize accessible interface text.

Legacy `CHARSETS`, `ART_STYLE_PRESETS`, `CHARSET_SEQUENCES`, `LIVING_STYLE_PRESETS` and their key types are removed. Do not import them or generate old preset names such as Waves or Smoke (4.38's `katakana` and `binary` are `CHARACTER_SETS` entries, not the old presets). Use the 45 `STUDIO_STYLES` for render-style selectors and `/studio` rendering. For ASCII-only character ramps use `CHARACTER_SETS` from `/core` or `STUDIO_CHARACTER_SETS` from `/studio`; custom Unicode and user-provided frame arrays remain supported. Core `artStyle` only accepts `classic`; use explicit options instead of preset shortcuts. Despite the requested 4.1.0 version number, migrating these removed APIs is a breaking change.

## Version notes

What each release added, from 4.2 to 5.2, and what to check in an older install: [upgrading.md](references/upgrading.md). Check that the installed version exports an API before using it.

5.2.0 unifies `hover`/`cursor`, `click`/`tap`, `hoverOptions`, `clickOptions`, `finish`/`surface`, `onClick`/`onHover`, and all 11 finishes & 21 marks across **all 25 backgrounds** (including the 7 GPU shader presets) and `mountGlyphField`; adds zero-GLSL declarative & full-GLSL `defineHover()`, `defineClick()`/`defineTap()`, `defineEffect()`, and 5-mode `defineBackground()` (`scene`, `simulation`, `shader`, `paint`, `source`); adds the `asciify-engine/canvas` multi-layer ASCII drawing & animation engine (`createAsciiCanvas`, `createAsciiTimeline`, `diffAsciiGrids`); adds drop-in React components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `createAsciifyComponent`); splits 5 heavy optional subsystems into on-demand chunks cutting `dist/field.js` gzip by **-54.6%** (`62.0 KB` gz) and `ditherPatternSvg` by **-95%** (`1.5 KB` gz); and accelerates CPU dithering (up to **3.6×**), `autoTone` (**3.2–3.5×**), `glyphNet` (**3.1×**), `SpatialUNetV2` (**2.95×**), and `toAsciiGrid` (**1.4–1.5×**, 4.3 ms at 1080p) with bit-exact golden output.

4.46 adds `waveTransition` (`WAVE_PALETTES`) to `/kit` for curved, chromatic dither/glyph wave transitions across real HTML views (horizontal, vertical, radial) and a WebGL2 60fps video dither fast-path (`createStudioGpuDither`) with OKLab + linear γ 2.2 in GLSL inside `/studio`. 4.45 adds perceptual OKLab palette matching (`dither.colorSpace: 'oklab'`) and Hilbert-curve Riemersma dithering (`algorithm: 'riemersma'`, 19 algorithms total) to `/studio`, plus zero-WebGL SVG/CSS dither fills (`ditherPatternSvg`, `ditherPatternDataUri`, `ditherPatternCss`) in `/kit`. 4.44 adds linear-light γ 2.2 dithering (`dither.linear`), serpentine error diffusion (`dither.serpentine`), editorial palettes (`paper`, `cyanotype`, `vermilion`), GPU `blue-noise` mark, and 64-level `bayer8` in WebGL2. 4.43 adds `/terminal` (DEC Mode 2026 animations + `.cast` → animated SVG/GIF) and `/live` (per-cell live-coding API).

4.40 adds 21 Studio styles (topography, flow, truchet, schematic, sketch, neon, keycap, isometric, thermal, cyanotype, duotone, pop art, comic, pixel sort, anaglyph, glitch and more; [print-styles.md](references/print-styles.md#line-colour-and-screen-styles-440)) and four finishing passes on the GPU field: `post.vignette`, `glitch`, `dust` and a `tint` ([glyph-field.md](references/glyph-field.md)). 4.41 makes them read on a light ground and counts text widths by Unicode 17. 4.42 gives each of them a look in [looks.md](references/looks.md) and draws `sketch` as a pencil does.

4.39 adds `asciify-engine/diagram`: boxes, tables and trees that line up with CJK and emoji in them, and `fixDiagram` (also `--fix` and the MCP tool `asciify_fix_diagram`), which lines up box-drawing diagrams whose edges wander. Run a diagram through it before showing it ([diagram.md](references/diagram.md)).

4.38 measures the display font (`measureGlyphs`, then `glyphs` on `/headless`) so shape mode's tones stay true, darkens shape mode's mid tones a little (looks changed), adds `asciify-engine mcp` (the engine as MCP tools) and `asciify-engine/react` (`useAsciify`, `<Asciify>`), thirteen named character sets, and stops fields behind a full-screen modal dialog.

4.37 adds eight FIGlet fonts (31 in all), gives every decoded frame its `width` and `height` so `toAsciiGrid(image.frames[0])` works, and opens the ocean with a third of the work.

4.36 gives the `asciify-engine` command a splash when it runs on its own in a terminal, a help set in columns, and `--skill`; `-o splash.mjs` writes art as a module with no dependencies for another command line to `print()` or `reveal()` when it starts; `--ink` takes a ramp of colours, `--relief` lights flat logos from their own shape, and `-c` takes named sets such as `standard` ([cli.md](references/cli.md#a-splash-for-your-own-cli-436)).

4.35 adds `flood` (a confirmed state change drawn as a crest of characters from the control pressed) and `dotMatrix` and `pixelIcon` (figures and marks on a dot grid as crisp SVG) to `/kit`; `skeleton`, `tabs` and `swipeDeck` rest as clean interface and show characters only while they change.

4.34 makes it yours: a background as a JSON config (`mountBackground`) or an element (`<asciify-background>`), backgrounds that draw on the CPU where there is no GPU, `texture` and a click answer on every background, the `gravity`, `ripple` and `scatter` hovers, `defineHover` and `defineBackground` (scenes or simulations of your own), `timing` and `draw` on every kit component, no runtime dependencies and a strict-CSP-safe kit. To build what the built-ins lack, read [make-your-own.md](references/make-your-own.md).

4.33 adds the `asciify-engine` command ([cli.md](references/cli.md)); `/headless` (pixels to text with no DOM, sub-cell art, animated SVG, and `createAsciiGpu` for live video in the browser); `/model` for 3D models; and `/decode` for image files in any runtime. `/field` gains `worker: true`, `context`, `live: true` sources, `sample: 'shape'` with `FIELD_PHOTO_CHARSET`, `post`, custom effects (`defineFieldEffect`) and `<asciify-field>`; `/kit` gains `elementSource`. `/headless`, `/model`, `worker`, custom effects and `elementSource` are experimental for now (STABILITY.md in the package).

## Scenario prompts

Use [scenario-prompts.md](references/scenario-prompts.md) for copyable briefs covering images, heroes, characters, all styles, dither, backgrounds, video/GIF, scroll, layers, text, export, frameworks, procedural trails, reference matching, troubleshooting, upgrades, saved looks and accessibility. Adapt the prompt to the user's intent; do not add unrelated features. Use the published renderer's native Trail; do not add a separate tonal ribbon overlay.
