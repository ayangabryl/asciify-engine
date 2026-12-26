# GPU glyph fields (4.11)

For interface components and backgrounds, use `asciify-engine/kit` first ([applying-asciify.md](applying-asciify.md), [kit.md](kit.md)); it is built on this field and adds theme ink, posters, lazy mounting, the context budget and fallbacks. Mount the field directly only for a look the kit has no option for.

`asciify-engine/field` draws an image, a video or generated motion as characters entirely on the GPU, with a fluid wake under the cursor. Use it for full-bleed heroes, section backgrounds and brand fields where the frame must stay smooth while people move over it. It is a separate, optional entry; importing the root, `/core`, `/hover` or `/studio` never loads it.

Use `/studio` instead when you need the **51 render styles**, 19-algorithm error-diffusion dither, print styles, masks, effects or exports. The field draws GPU marks, glyph ramps, and all 11 Retina & luxury surface finishes (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`).

## Mount

```ts
import { mountGlyphField, isGlyphFieldSupported } from 'asciify-engine/field';

const canvas = document.querySelector<HTMLCanvasElement>('#hero-field')!; // sized by CSS
if (isGlyphFieldSupported()) {
  const field = mountGlyphField(canvas, {
    source: '/media/hero.mp4',          // image or video URL, or an element; omit for generated motion
    charset: ' .,:-+ACME',              // empty → dense; words work
    cellSize: 12,                       // CSS px, cell height
    color: 'ink', ink: '#f3ba32', shade: 1,
    vignette: 0.3,
    fluid: { radius: 0.08, refraction: 0.03, glow: 0.6 },
    label: 'Our studio, drawn in our name',
  });
  await field.ready;                    // first frame drawn
  // field.update({ ink: '#ffffff' }); field.pointer(x, y); field.pause(); field.destroy();
}
```

Size the canvas with CSS (for example `position:absolute; inset:0; width:100%; height:100%`). The field follows the canvas with a `ResizeObserver` and caps the device pixel ratio at `maxPixelRatio` (2).


### As an element: `<asciify-field>` (4.33)

For React 19, Vue, Svelte, Astro, Angular or plain HTML, define the element once on the client and use it like any tag:

```ts
import { defineAsciifyField } from 'asciify-engine/field';
defineAsciifyField(); // safe anywhere: returns false without a DOM, and defines once
```

```html
<asciify-field src="/media/hero.mp4" hover="fluid" cell-size="10" color="ink" ink="#f3ba32" worker
               aria-label="Our studio, drawn in our name" style="height: 70vh">
  <h1>Children are laid over the field</h1>
</asciify-field>
```

Every attribute is a field option in kebab case (`cell-size` is `cellSize`). Values are read as numbers, `true`/`false`,
JSON for objects (`lantern='{"radius":0.2}'`) or text, and a bare attribute means true. `src` is the source, `aria-label`
names it, and `worker`/`context`/`live` mount it again when changed. Options an attribute cannot hold (an element or canvas
as source, `effects`, `clear`) go in the `options` property, which is merged over the attributes. `el.field` is the mounted
`GlyphField` (`pulse()`, `pointer()`, `redraw()`), `el.ready` resolves on the first frame, and a `ready` event fires. The
element is 320 px tall until CSS sizes it. Moving it within the page keeps its field; removing it destroys it. In React,
`<asciify-field cell-size={10} ref={el => el && (el.options = { source: canvasRef.current })} />`.
## Options

| Option | Default | Notes |
| --- | --- | --- |
| `source` | none | URL (`.mp4`, `.webm`, `.mov` load as muted, looping, inline video), `HTMLImageElement`, `HTMLVideoElement`, `HTMLCanvasElement` or `ImageBitmap`. Cross-origin media needs CORS. |
| `scene` | `'flow'` | Generated motion when there is no source: `'flow'` (domain-warped noise), `'drift'` (a few broad lobes, made for halftone, 4.12), `'swell'` (three crossing sine swells rolling diagonally, made for a fine dot grid), `'orb'` (lit sphere), the kit's background scenes `'caustics'`, `'contour'`, `'aurora'`, `'ripple'`, `'halo'`, `'interference'`, `'mesh'`, `'cascade'` and `'constellation'` (`FIELD_SCENES` lists them all), or `'none'` (blank, wake only). |
| `mark`, `dotScale` | `'glyph'`, `0.9` | `'dot'` draws a halftone: one circle per cell whose area follows tone, antialiased at any pixel ratio. `dotScale` is the largest dot as a fraction of the cell; about 0.6 keeps a calm, open grid. (4.12) |
| `mark` (Studio & 2×4 GPU sub-cell marks — **23** in `FIELD_MARKS`) | | `FIELD_MARKS` holds **23** GPU cell marks drawn per cell in the composite pass (one shader branch each, no extra pass or texture). Alongside `'glyph'` and `'dot'`, tiles (`'pixel'`, `'mosaic'`, `'lego'`, `'voxel'`, `'disco'`, `'hex'`, `'led'`) fade with tone in `color: 'ink'` and stay solid in `'source'`; `'dither'` lights a 4×4 Bayer screen; `'cmyk'` separates hue into offset cyan, magenta, yellow and key dots; print marks (`'stipple'`, `'engraving'`, `'crosshatch'`, `'woodblock'`, `'risograph'`, `'pointillism'`) carry tone in stroke size; `'tick'` layers a Bayer-stepped tick screen over a wash; `'inlay'` places tone characters into shaded gapped tiles; `'bayer'` draws an 8×8 (64-level) ordered threshold tile; and `'blue-noise'` samples a 128×128 toroidal Void-and-Cluster blue-noise tile with zero grid artifacts. Since **5.3.1**, `FIELD_MARKS` also includes two true **2×4 sub-cell Retina GPU marks** that sample 8 subpixels per cell directly in WebGL2: **`'braille'`** (renders an exact 2×4 anti-aliased Retina Braille dot bitmask per cell — `dotScale` tunes dot radius — giving 8× sub-cell spatial resolution on the GPU) and **`'octant'`** (renders an exact 2×4 Retina Unicode 16.0 solid Block Octant bitmask — 8 flush sub-blocks per cell with zero seams and zero font dependency). Every mark but `'dot'`, `'braille'`, and `'octant'` leaves blank the cells the `charset` leaves blank (its first glyph), so keep a ramp that starts with a space. |
| `markAngle` | `-35` | Screen angle in degrees for the line and print marks (`engraving`, `crosshatch`, `woodblock`, `risograph`), turning clockwise as CSS `rotate` does: 0 horizontal, 90 vertical, -45 rising to the right. (4.30) |
| `glyphOrder` | `'tone'` | `'text'` reads the charset after its blank in order along each row (each row a few letters on), so a phrase stays legible as text-as-art; the tone decides which cells show their letter, every one from 0.6, thinning below it through a 4x4 screen. (4.30) `'scatter'` gives each cell a fixed character picked from the charset and lets the tone set its opacity (glyph mark only). |
| `scale` | `1` | Feature size of generated scenes; higher is finer. Use about 1.8 on phones, where the field is tall. (4.12) |
| `clear` | `false` | Keeps the field quiet around content so text stays readable: an element, `{ element, padding, feather, shape }` (followed through layout changes), or a zone in field fractions (4.12); or `{ rects, padding?, softness?, strength?, bend? }` for a text-shaped clear map: `rects` (viewport CSS px, or a function returning them, read once per drawn frame) are quiet right behind, falling off over `softness` px (default 28) past `padding` px (default 8), by `strength` (default 0.85), the field bending away from their edges by `bend` (0–1, default 0.5) (4.32.2). `pointer` (0–1, default 0; 4.33) on a zone or `{ element }` lets that share of the pointer's response (wake, lantern, trail, pulses, taps) show inside it: the resting field stays quiet, the hover does not. |
| `charset` | `' .,:-=+*#%@'` | Any of the **31 canonical `CHARACTER_SETS` keys** (`'braille'`, `'kanji'`, `'blocks'`, `'dots'`, `'photo'`, etc. — resolved automatically via `resolveCharset()`, case-insensitive & kebab-case), or any custom grapheme ramp ordered from empty to dense (up to 256 graphemes). Full-width glyphs (kanji, kana, Hangul) automatically draw in square cells (`cellAspect: 1`) in system Japanese faces (`"Hiragino Sans"`, `"Yu Gothic"`, `"Noto Sans JP"`). |
| `calibrateCharset` | `false` | (5.3) When `true`, measures rendered glyph alpha ink in the active font and reorders the `charset` ramp monotonically from empty to dense (applies in `glyphOrder: 'tone'`). |
| `ramp` | `[]` | A gradient map in ink colour mode: two to six `#rrggbb` stops the tone runs through, faintest first, in place of the one `ink`. The `tick` mark draws its wash in the ramp and its ticks a step up it (`ditherGradient`). |
| `cellSize`, `cellAspect` | `12`, `1` | Cell height in CSS px; **`width / height`** (default `1` square; monospaced ramps look best near `0.6`). Cells are whole device pixels, and glyphs are sampled texel for texel. *Convention note*: GPU `GlyphField` uses **`width / height`**, whereas `asciify-engine/headless`, `asciify-engine/canvas`, and CLI `--cell-aspect` use **`height / width`** (default `~1.93`–`2`). |
| `cellFit` | `'pixel'` | `'pixel'` snaps each cell to whole device pixels, so a fractional `cellSize` rounds and rows drift from a renderer that does not. `'fill'` fits a whole number of cells of at least `cellSize` × `cellAspect` and stretches them to fill the canvas exactly, as the core renderer lays out a frame; each glyph stays texel for texel, centred in its cell. |
| `sample` | `'area'` | How each cell reads its source. `'area'` averages the cell, so an edge ramps through the charset. `'point'` reads the cell's centre, so drawn shapes land as whole cells. `'shape'` (4.33) reads the cell in 3 by 5 parts and picks, among the characters near its tone, the one whose ink lies where the picture's light does: strokes and edges follow the picture. Best for type, logos, line art and photos with `FIELD_PHOTO_CHARSET`; glyph mark and tone order only, cells 8 device px and up (smaller cells sample as `'area'`). |
| `font`, `fontWeight`, `glyphScale` | monospace, `500`, `0.8` | Any loaded CSS font. The atlas is redrawn when the font finishes loading. |
| `color` | `'ink'` | `'ink'` uses `ink`; `'source'` takes each cell's hue from the media. |
| `ink`, `highlight` | `#f3ba32`, `'auto'` | Hex colors. The wake lifts characters toward `highlight`; `'auto'` brightens each character's own color so the wake keeps the artwork's hue. |
| `shade` | `0.5` | How much darker tones dim the ink, so same-density glyphs such as words still carry the image. |
| `saturation` | `1.1` | Source-color saturation. |
| `background` | `'transparent'` | Hex or `'transparent'`; the canvas is premultiplied. |
| `backdrop` | `0` | Opacity of a soft, blurred copy of the source under the glyphs. It is sampled from the mip chain, so it costs nothing extra. |
| `levels` | `'auto'` | Stretches the source's 2nd–98th luminance percentiles across the charset. Needs pixel access; tainted cross-origin media falls back to `'none'`. |
| `blend` | `'auto'` | Shades between two characters, mixed across neighbouring cells in a fixed 4x4 pattern, as print halftones do. `'auto'` turns it on for photo and video sources drawn in nine or fewer characters; drawn interface shapes stay crisp. `'on'`, `'off'` force it. Locked to the grid, so it never shimmers; one comparison per cell. |
| `brightness`, `contrast`, `gamma`, `invert` | `0`, `1`, `1`, `false` | Applied after levels. |
| `fit`, `focus` | `'cover'`, centre | `focus` moves the cover crop (0–1 on each axis). |
| `vignette` | `0` | Darkens toward the corners. |
| `drift`, `speed` | `0`, `1` | Slow ambient sampling drift keeps a still image alive; `speed` scales drift and generated scenes. |
| `finish` / `surface` | `'plain'` | Any of the **11 Retina & luxury GPU finishes** (`FIELD_SURFACES`): `'plain'` (transparent ground), `'ascii'`, `'hybrid'`, `'grain'`, `'gradient'`, `'bayer'`, `'halftone'`, `'mercury'`, `'prism'`, `'foil'`, `'silk'`. `finish` is the canonical alias for `surface`. |
| `hover`, `hoverOptions` | `'fluid'` | `'fluid'`: an ink-in-water wake that bends the image and swirls the characters. `'lantern'`: a soft light that follows the pointer and lifts characters with no distortion. `'trail'`: the Asciify Trail, the same ink field as the studio's Trail hover: in the wake, sparse characters fill in and dense ones open up, then settle, with no distortion. `'loupe'`: a glass loupe glides after the pointer and magnifies the characters it covers through a soft rim. `'reveal'`: under a soft spotlight the characters take the source's own colours (best over a photo in one ink). Loupe and Reveal use the `lantern` radius, strength and follow. Shader hovers `'liquid-glass'`, `'gold-burnish'`, `'studio-light'`, `'silk-fold'`, `'gravity'`, `'ripple'`, `'scatter'` (see [Shader hovers and taps](#shader-hovers-and-taps-5132)), a custom hover from `defineHover()`, or `'none'` / `false`. `FIELD_HOVERS` lists them with labels. `hoverOptions` tunes numeric hover parameters (`radius`, `strength`, `speed`, `tint`, …) without recompiling GLSL. See `scope`. |
| `click` (`tap` alias), `clickOptions` | `'surface'` | Canonical click / tap response (`tap` remains a backward-compatible alias) and what `pulse()` sends there. `'surface'`: a damped wave that travels over the picture itself, read from the source's light, depth, detail, water and sky (every frame for video): fast over water, sky and smooth areas, slow on detail, held back by strong edges and the subject's outline so it wraps round the subject; water carries it furthest with glints on the crest, sky swells softly, busy ground gives a short shudder, one front that settles behind itself with no bounce or echoes, and the front is shaded by the photo's own light so it reads as lying on the surface. `'depth'`: a 3D geodesic shockwave guided by on-device `SpatialUNetV2` depth (`depth: true`). `'ring'`: the plain expanding ring. Shader clicks `'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`, a custom click from `defineClick()`, or `'none'` / `false`. `clickOptions` tunes numeric click parameters (`speed`, `width`, `strength`, `tint`, `depthBend`, …). Skipped under reduced motion; links, buttons and inputs never trigger clicks. |
| `depth` | `false` | Enables on-device `SpatialUNetV2` 3D depth, surface-normal, and subject-mask guidance (`depth`, `subject`, `normal`, `depthAt(uv)` in custom GLSL). Auto-enabled when `click: 'depth'` or an effect sets `depth: true`. |
| `onHover`, `onClick` | none | Pointer callbacks receiving `{ x, y, uvX, uvY, active }` (`onHover`) and `{ x, y, uvX, uvY, event }` (`onClick`). |
| `scope` | `'all'` | Where the pointer response acts: `'all'`, `'subject'` (only on the source's subject) or `'outside'` (only on the ground around it). The subject is the source's alpha, or for an opaque source on a plain, even border its distance from that ground (the same detection as `/studio`), feathered at the edge; a busy photo and generated scenes act as `'all'`. Video re-reads the subject about six times a second on a 96-cell grid. Applies to every hover. |
| `trail` | `{ strength: 0.55, radius: 0.45 }` | Same meaning and defaults as the studio's Trail hover, so a look moves between renderers unchanged. |
| `lantern` | soft | `radius` (fraction of height), `strength`, `trail` (seconds its tail takes to fade), `follow` (how tightly the light catches the pointer). |
| `fluid` | on | Settings for the fluid hover; `false` turns it off. `radius` (fraction of height), `force`, `dissipation` (per second; higher settles sooner), `curl` (vorticity: how strongly the wake curls into eddies, 0 is a straight smear), `refraction` (how far the flow bends sampling), `glow` (how strongly the flow lights characters), `resolution` (simulation grid, longest side). |
| `post` | off | Finishing passes on the GPU, each 0 (off) by default: `bloom` (0–2) lights the ground around bright characters in their own colour, spread over `bloomRadius` cells (default 2), from the highlights as a lens blooms; `scanlines` (0–1) two thin dark bands a text row; `grain` (0–1) film grain, new each frame; `chroma` (0–1) splits red and blue toward the edges; `curvature` (0–1) bows the picture like a CRT tube. From 4.40: `vignette` (0–1) fades the field toward its edges, over a light page and a dark one alike; `glitch` (0–1) slips bands of rows sideways with a colour split, a few times a second; `dust` (0–1) scatters specks and hairs of the ink like film dust; `tint` (a hex colour) laid over the characters at `tintAmount` (0–1) by `tintBlend` (`color`, which keeps each character's lightness and takes the tint's hue, `multiply`, `screen` or `overlay`). Bloom adds one small render target at cell resolution; the rest cost a few operations a pixel (`chroma` and `glitch` draw some pixels three times). (4.33, 4.40) |
| `time`, `frame`, `fps`, `seed` | `undefined`, `undefined`, `30`, `undefined` | (5.3) Deterministic video clock: setting `time` (seconds) or `frame` (converted via `frame / fps`) disables `rAF` auto-advance, drives `uClock` deterministically, and automatically sets `preserveDrawingBuffer: true`. `seed` adds a reproducible phase offset in seconds. See [video-frameworks.md](video-frameworks.md). |
| `allowSoftware`, `preserveDrawingBuffer` | `undefined` | (5.3) Per-field overrides for software WebGL2 renderers (SwiftShader, llvmpipe, Remotion Lambda) and drawing-buffer preservation (`toDataURL()` / frame capture). Set globally with `setRenderMode({ allowSoftware, preserveDrawingBuffer, disableAdaptiveDegradation })` or `enableVideoRenderMode()`. |
| `respectReducedMotion` | `true` | Under reduced motion, drift and generated scenes stop and the wake bends a quarter as far. Video still plays unless you pause it. |
| `interactionTarget` | `window` | Where pointer movement is read. Use the hero element when it dispatches synthetic pointer events. |

`update(options)` merges and rebuilds only what changed (the atlas for type changes, the simulation for resolution changes). `setSource(source)` swaps media. `pointer(x, y)` moves the wake in CSS pixels relative to the canvas (`pointer(null)` lifts it), which is useful for an intro stroke. `redraw()` draws immediately, so you can copy the canvas with `drawImage` in the same task, for example to cross-fade between looks. For deterministic video capture, `seek(seconds)` pauses auto-advance, sets `uClock` to `seconds`, and synchronously renders the exact frame; `renderFrame(seconds?)` (and unambiguous v5.4.0 alias `renderFrameAt(seconds)`) paints an exact timestamp in **seconds** synchronously — whereas `createVideoBackground` / `createVideoField` in `asciify-engine/video` take a **0-based frame index** in `renderFrame(frameIndex)` / `renderFrameIndex(frameIndex)` (converted via `frame / fps + offsetSeconds`). `resume()` (alias for `play()`) resumes automatic `rAF` playback.

## Photos, video and 3D: FIELD_PHOTO_CHARSET (4.33)

For a photo, video or live 3D source, `charset: FIELD_PHOTO_CHARSET, glyphScale: 1, sample: 'shape'` keeps the most of the
picture: 24 steps of printable ASCII ordered by measured ink, each cell matched to the glyph whose strokes fit it. It is the
most faithful GPU setting measured (ahead of the studio WebGL heroes on photos, line art and type; `docs/benchmarks/`). Keep the
default charset and `sample` for calm interface fields.

```ts
import { mountGlyphField, FIELD_PHOTO_CHARSET } from 'asciify-engine/field';
mountGlyphField(canvas, { source: '/hero.mp4', charset: FIELD_PHOTO_CHARSET, glyphScale: 1, sample: 'shape' });
```

Frame cost: one source upload, one pass over the cells and one over the pixels, then a copy to the canvas. A playing video is
uploaded only when it has a new frame, and its levels and hover scope are read back from the GPU without waiting, so a field
adds well under a millisecond of main-thread work a frame. On a slow GPU the page's render scale steps down before any frame
is dropped. `node bench/perf.mjs` in the repo measures it at 1080p and 4K.

## Custom effects (4.33, experimental)

When a design needs its own hover, reveal or motion, write it as an effect instead of forking the field. An effect is a few
lines of GLSL the field runs for every cell, every frame, at the display's refresh rate, after its own hovers and before its
clear zones (so text stays readable). The field keeps the atlas, sizing, pointer, reduced motion and cleanup.

```ts
import { defineFieldEffect, mountGlyphField } from 'asciify-engine/field';

const swell = defineFieldEffect({
  name: 'brand-swell',
  params: { radius: 0.18, strength: 0.9 },
  shade: `
    float d = distance(uv * vec2(aspect, 1.), pointer * vec2(aspect, 1.));
    float k = smoothstep(params.radius, 0., d) * params.strength * pointerOn;
    tone += k * .6;
    glyph += floor(k * 2.);
    ink = vec3(1., .78, .3); inkAmount = k;
  `,
});
const field = mountGlyphField(canvas, { source: '/hero.jpg', hover: 'none', effects: [swell] });
gsap.to(swell.params, { strength: 0, duration: 0.6 }); // params are live: setting one redraws
```

- **Inputs**: `uv` (0–1 from the top left), `cell`, `cellUv` (one cell's size in `uv`), `aspect`, `time` (field motion
  seconds; still under reduced motion), `pointer` and `pointerOn` (eases in and out), `velocity` (the pointer's motion in
  `uv` per second, smoothed) and `pointerSpeed`, `pressed` (0–1, eases while the button is held), `motion` (0 under reduced
  motion), `color` (the source colour, in `shade`), and `hash`, `noise`, `fbm`.
- **Presses** (5.1.31): `tapAt(i)` is the i-th of the last four presses, newest last, as `(x, y, ageSeconds, strength)`
  (`strength` 0 for an empty slot); `tapCount` says how many; `tapWave(i, uv, speed, width)` is a ready-made travelling ring.
  Presses come from the pointer and from `field.pulse()`, on photos, video and generated scenes alike, whatever `tap` draws
  (pass `click: 'none'` to let your effect be the only answer).
- **The picture anywhere** (5.1.31): `source(p)` and `sourceBlur(p, blur)` return the source colour at any `uv` (blur in mip
  levels): chromatic splits, focus pulls, edge glows, refraction. On a generated scene they return the scene.
- **Surface** (with `depth: true`): `depth`, `subject`, `normal` and `depthAt(p)` from the on-device depth map, on stills and
  (refreshed a few times a second) on video.
- **`displace`** runs before the cell samples its source and may write `at`, the position sampled: lenses, ripples, pulls.
- **`shade`** may write `tone` (0–1), `glyph` (steps along the charset), `ink` and `inkAmount`.
- Set `animate: true` for an effect that moves over `time` on its own. Up to four effects stack in order, eight params each.
- An effect that fails to compile is reported through `onError` and the field draws without effects. Never build effect code
  from user input.
- Worked recipes for common asks (comet trail, chromatic lens, focus pull, press-and-hold charge, subject-only flash, depth
  parallax, glyph confetti, swirl, neon edges, rain ripples, smear, spotlight): [effect-recipes.md](effect-recipes.md).

### Shader hovers and taps (5.1.32)

Part of the field's own `hover` and `click` (`tap` alias) lineup, no imports or effects needed. They read the picture's relief and depth, the
pointer's speed and each press, so one name looks the same over a photo, a video or a generated scene:

```ts
import { mountGlyphField } from 'asciify-engine/field';

mountGlyphField(canvas, { source: video, hover: 'liquid-glass', click: 'gold-bloom' });
```

- `hover`: `liquid-glass` (a lens that stretches with the cursor's speed, rim dispersion, specular), `gold-burnish` (warm
  raking light over the picture's relief), `studio-light` (a softbox over the surface), `silk-fold` (folds along the cursor's
  path with a pearl sheen), `gravity`, `ripple`, `scatter`; beside `fluid`, `lantern`, `trail`, `loupe`, `reveal`.
- `click` (`tap` alias): `liquid-glass` (a refracting ripple), `gold-bloom` (gold light flowing over the surface's depth), `ink-drop` (an
  ultramarine blot that feathers and lifts), `silk-sweep` (a band of pearl light), `glyph-decode` (a scrambling ring of
  characters); beside `surface`, `depth`, `ring`. These work on any source or scene; `surface` and `depth` need a photo or video.
- `FIELD_HOVERS` / `FIELD_TAPS` list every one with labels and descriptions, for pickers.
- They run as effects ahead of your own `effects`, so each takes one of the four slots. Since **5.3.0**, all built-in shader hovers (`liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter`), all built-in shader clicks (`liquid-glass`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`), and all 11 GPU surface finishes are statically registered in the OffscreenCanvas worker, so `worker: true` runs them directly off the main thread!
- The same names work on every background preset: `background(el, { preset, hover: 'gold-burnish', click: 'ink-drop' })` (`cursor` and `tap` remain aliases).

## Live sources: 3D scenes and app canvases (4.33)

A canvas that is redrawn every frame (a three.js or React Three Fiber scene, a game, a chart) is a live source: pass
`live: true` and call `field.redraw()` right after the source renders. The field uploads it each frame at the display's rate
and measures its levels and hover scope from the GPU a few times a second without waiting on it, so it is never read back on
the CPU per frame.

```ts
const renderer = new THREE.WebGLRenderer();
renderer.setSize(480, 270, false);          // the size the field samples; it can be small
const field = mountGlyphField(canvas, { source: renderer.domElement, live: true });
function loop() { renderer.render(scene, camera); field.redraw(); requestAnimationFrame(loop); }
```

A WebGL canvas without `preserveDrawingBuffer` is only readable in the task that drew it, hence `redraw()` after `render()`.
See `examples/three-live.ts` in the package. Honour reduced motion by not animating the scene.

## Heroes and video off the main thread: `worker` and `context` (4.33)

A full-bleed hero, a playing video or a live 3D canvas is where a page spends its frames. Two options decide where the field
draws:

```ts
// The field draws in a worker of its own: the page only hands frames, the pointer and layout over.
const field = mountGlyphField(heroCanvas, { source: video, worker: true, hover: 'fluid' });
```

- `worker: true`: the canvas hands its drawing to an OffscreenCanvas in a worker running the same engine. Uploading frames,
  matching characters, all 11 surface finishes, all built-in shader hovers & clicks (`liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`), deterministic `seek`/`renderFrame`/`resume`, and every draw happen off the main thread; the page sends a video's frames as VideoFrames and
  a live canvas's as bitmaps (one at a time, as fast as the worker draws them). Measured at 1080p, the page's main thread does
  about as much as an empty page with the source playing. Use it for heroes and video. It falls back to the page, at mount,
  for user-defined custom GLSL `effects`, a `clear` zone that follows an element or reads rects from a function, an `interactionTarget` other
  than the window, and browsers without OffscreenCanvas WebGL2. `redraw()` then draws in the worker's next frame, not in the
  caller's task; `fieldWorkerSupported()` says whether this browser can.
- `context`: `'auto'` (default) draws a field of about 720p or more in device pixels with a WebGL context of its own,
  straight to its canvas (at most two such fields a page); smaller fields share the page's one context, which copies each
  frame to its canvas. `'own'` and `'shared'` force either.

## Halftone for interfaces (4.12)

Product pages, docs, pricing and SaaS heroes want a background that is calm, works in light and dark themes, and never fights the copy. Use dots, the drift scene, a clear zone around the content, and `pulse()` for interface events:

```ts
const field = mountGlyphField(heroCanvas, {
  mark: 'dot', scene: 'drift', cellSize: 14, dotScale: 0.64,
  color: 'ink', ink: tokens.textMuted, background: 'transparent',
  clear: { element: heroCopy, padding: 40, feather: 0.18 },
  hover: 'lantern',
});
saveButton.addEventListener('click', () => field.pulse({ element: saveButton }));
```

- Ink: the muted text token, not the accent. On light grounds a mid grey such as `#9a988f`; on dark about `#5f5e58`.
- Clear zone: always set one when text sits over the field. Measure contrast at the busiest frame anyway.
- Pulse: one ring per meaningful event (saved, sent, connected), not on every click. It is skipped under reduced motion.
- Over a photo or video the pulse is a surface click (see `click`); pass `click: 'ring'` for the plain ring there too.
- `pulse({ x, y })` takes CSS pixels relative to the canvas; `pulse({ element })` starts at the element's centre; no argument starts at the centre.


## Living or still

A photo with `drift: 0`, no video and a pointer that has left draws once and stops. Add `drift` (0.15–0.35) to let it breathe, use a video, or use a generated `scene` for continuous motion. Choose by the user's words and the context; [design-matching.md](design-matching.md#living-or-still) has the rules. Reduced motion stops drift and generated scenes; Lantern follows instantly and stops flickering.

## Performance and lifecycle

- One fullscreen pass draws the characters. The wake is an incompressible fluid on a 128-cell grid: splat, vorticity confinement, 20 pressure iterations and advection, about 27 tiny passes while the pointer is active and none once it settles. On dark ground any motion lights the characters; on lit ground the flow brightens one side of each eddy and opens the other into gaps. GPUs without float render targets get a single-pass wake instead. Nothing is read back to the CPU per frame.
- A still image with no drift stops drawing once the wake settles. Videos upload only new frames (`requestVideoFrameCallback` where available). Off-screen and hidden-tab fields stop.
- Measured in Playwright Chromium (Metal) on an Apple M4 Pro at 1440 × 900, device pixel ratio 2: a full-viewport photo field held 120 fps with a 9 ms 95th-percentile frame while the pointer moved continuously. Measure your own target devices; the number depends on the GPU, canvas size and cell size.
- WebGL2 on a GPU is required. `isGlyphFieldSupported()` returns false when there is no WebGL2 or when it runs in software (SwiftShader, llvmpipe), because software rendering would starve the rest of the page; pass `{ allowSoftware: true }` to opt in, and use `glyphFieldTier()` to tell the cases apart. `mountGlyphField` throws when no context is available: catch it and render a poster or the `/studio` renderer instead.
- If frames stay slower than 24 fps for about two seconds, the field drops to 1× pixels, then pauses ambient drift and generated scenes. The wake and video keep working.
- Call `destroy()` on unmount. It removes listeners and observers and frees GPU resources; it keeps the context so a framework can remount on the same canvas.
- Lost contexts restore automatically when the browser allows it.

## Accessibility

The canvas gets `role="img"` and `aria-label` from `label`. Keep real headings and text in the DOM above the field. Provide a static poster for no-JS and for the moment before `ready`.
