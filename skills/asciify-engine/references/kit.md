# Asciify kit

`asciify-engine/kit` turns the interface components into one call each. Every function mounts a GPU glyph field over or inside your element, follows its size and border radius, inks it from your theme, pauses off screen, honours reduced motion, and cleans up on `destroy()`. Without WebGL2 it returns an inert handle and leaves your HTML as it was.

```ts
import { beam, decode, odometer, buttonLoading, statusOrb, skeleton, pill, tabs, imageGenerate } from 'asciify-engine/kit';
```

Imports are tree-shaken: one component costs about 6–8.5 KB gzip on top of `asciify-engine/field`, which the kit shares rather than bundling again.

## Shared options and handle

Every function takes these options:

| Option | Default | Meaning |
| --- | --- | --- |
| `ink` | per component | A CSS colour, a custom property (`'--brand'`) or `'var(--brand, #888)'`. Re-read when the theme changes (media query, or `class`/`data-theme` on `<html>` or `<body>`). Defaults pick light or dark ink from the element's own opaque background, else from its text colour. |
| `timing` | `{ speed: 1 }` | 4.34. `{ speed, ease }`: `speed` scales everything the component draws (0 holds it still) and changes live; `ease` replaces its easing curve (a function, `cubic-bezier(...)`, `steps(n)` or a CSS keyword). Timers of its own (`duration`, a toast's dwell) keep their values. |
| `draw` | | 4.34. `(frame, draw) => boolean`: runs instead of the component's drawing, with that drawing as `draw()`. Paint over, under or instead of it on `frame.pen` (white is dense); return true for more frames. Not on the whole-element fields or `navPill`. See [make-your-own.md](make-your-own.md#4b-kit-components-their-own-animation-retimed-and-redrawn). |
| `look` | none | Raw glyph-field settings layered over the component's look: `charset`, `cellSize`, `font` and so on. Pointer settings go here too: `hover`, `trail`, `lantern` and `scope` (`'all'` default, `'subject'`, `'outside'`), e.g. `look: { scope: 'outside' }` keeps a component's wake off a cut-out subject. |
| `reducedMotion` | the visitor's setting | `true` or `false` to override `prefers-reduced-motion`. Reduced motion draws each state settled, in one frame. |
| `lazy` | `true` | Mount the field only near the viewport and release it far from it. `false` mounts at once, wherever the element is. See Performance and integration. |
| `poster` | none | A still image under the field: shown until the first GPU frame, while the field is released, and in its place without WebGL. |
| `globalLook` | `true` | `false` keeps this field's own characters and mark when `setGlobalLook` re-skins the page. |
| `charset` | the component's own | The characters it draws: any of the **31 canonical `CHARACTER_SETS`** by name (case/kebab-insensitive via `resolveCharset()`: `standard`, `asciify`, `minimal`, `detailed`, `letters`, `technical`, `blocks`, `braille`, `fish`, `kanji`, `bars`, `quadrants`, `katakana`, `matrix`, `dots`, `dotsSolid`, `geometric`, `math`, `stars`, `circuit`, `numbers`, `binary`, `bourke`, `terminal`, `lines`, `cross`, `diagonal`, `diamond`, `mixed`, `box`, `photo`) or your own ramp, empty to dense (a leading space is added if missing). A component that draws characters keeps its mark (the ocean's tiles stay tiles) and takes the ramp balanced to the house weight; one drawn in marks (dither, dots, ticks, engraving, pixels: `ditherGradient`, `ditherImage`, `globe`, `morphField`, `cursorTrail`'s spray) switches to glyphs in cells of at least 7px. A given `charset` is kept over `setGlobalLook`; `update({ charset: undefined })` gives the component its own back. Full-width sets (`kanji`) draw in square cells, in the system Japanese faces (Hiragino Sans, Yu Gothic, Noto Sans JP), so the glyphs take their Japanese forms and are never squeezed or clipped. `navPill` draws no characters (a plain DOM pill), so it takes none. |

Every handle has `supported`, `field` (the underlying `GlyphField`, or `null` without WebGL), `update(options)`, `play()`, `pause()` and `destroy()`. `update` merges, and `look` merges key by key, so `update({ look: { cellSize: 6 } })` keeps an earlier `charset`; a look key set to `undefined` is removed, so the component's own value comes back. `update({ poster })` points the poster at a new still, such as the other theme's, without remounting. Components add their own methods, listed below.

In React, create the handle in an effect and return `destroy`:

```tsx
useEffect(() => { const b = beam(ref.current!); return () => b.destroy(); }, []);
```

## React (4.38)

`asciify-engine/react` ships first-class drop-in components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`), dedicated hooks (`useAsciiBackground`, `useAsciiField`, `useAsciify`), the design-system factory `createAsciifyComponent`, and `preloadBackground` for zero Frame-0 blank flashes. Options that change go through `update()` (and deterministic `frame`/`fps`/`time` props seek synchronously via `useLayoutEffect`); callbacks are passed as stable wrappers so a new function each render never remounts; everything destroys on unmount and is safe under StrictMode and SSR (`"use client"`).

```tsx
import { AsciiHero, Asciify, useAsciify } from 'asciify-engine/react';
import { odometer } from 'asciify-engine/components';

function Price({ value }: { value: number }) {
  const [ref] = useAsciify(odometer, { value });
  return <span ref={ref} />;
}

export const Hero = () => (
  <AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" autoClear className="hero">
    <h1>Characters that belong</h1>
  </AsciiHero>
);
```

`useAsciify`, `useAsciiBackground`, and `useAsciiField` return `[ref, handle]` (the handle is null until mounted). `<Asciify>` takes `mount`, `options`, `as` (default `div`), and `onHandle`. `<AsciiHero>` and `<AsciiBackground>` accept any of the 25 preset names (or preset objects / custom `defineBackground()`), unified `hover`, `click`, `hoverOptions`, `clickOptions`, `finish`, `mark`, `palette`, `charset`, `post`, `depth`, and deterministic Remotion `frame`/`fps`/`time`/`seed` props. Pass options that are objects or arrays as stable values (`useMemo`) when they do not change. For native **Vue 3 / Nuxt 3** (`asciify-engine/vue`), **Svelte 3/4/5 & SvelteKit** (`asciify-engine/svelte`), **Angular 16–20 & Web Components** (`asciify-engine/angular`), and **Astro** (`asciify-engine/astro`) adapters — covering all **23** package entry points — see [frameworks.md](frameworks.md).

## beam

A band of light round an element's border, as fine halftone dots or small characters inside the edge. The field covers the element exactly and is clipped to its computed corner radii (each corner its own), and dots where a corner curves through a cell are held small enough to sit inside the curve, so nothing lands past the corners.

```ts
const b = beam(card, { palette: 'colorful', mode: 'progress' });
b.progress(0.4);  // progress mode: a ring grows clockwise from the top to 40%
b.success();      // the ring closes, a flash sweeps round, a green fade settles, then back to rest
b.error();        // stops dead, flickers red twice, cracks into dim red fragments until reset() or progress()
```

Options: `palette` (`'colorful' | 'mono' | 'ocean' | 'sunset'` or your own hex stops, default `colorful`), `mode` (`'rotate'` two turning arcs, `'pulse'` a breathing border, `'progress'` all but dark at rest and a progress ring while running; default `rotate`; modes crossfade when changed), `grain` (`'dots' | 'glyphs'`), `speed` (lap multiplier, default 1), `hover` (faster and brighter on hover and visible focus, default true; pointer moves count too, so a pointer already over the element or a scripted one heats it), `depth` (glow depth in px, default 18; it also stops 2px short of the padding). Methods: `progress(0..1)` (in `rotate` and `pulse` the beam speeds up as it fills), `success()`, `error()`, `reset()`. Reduced motion draws one settled frame per state. There is no bloom outside the border.

## decode

A headline that condenses out of a drifting field, left to right. By default it draws the element's own text exactly where the browser laid it out, and keeps the real text in the DOM for selection and screen readers.

```ts
const d = decode(document.querySelector('h1')!, { duration: 800 });
d.replay();
```

Options: `text` (draw this instead, centred and as large as fits, in the element's own font weight, family and letter spacing; `\n` breaks lines), `duration` (ms, default 800, 1400 with `scramble`), `trigger` (`'visible' | 'manual' | 'scroll'`), `replayOnHover` (default true; entry is read from pointer moves too, so a scripted cursor replays it), `settle` (`'glyphs'` keeps the headline in characters, `'text'` hands back to the crisp HTML), `scramble` (4.30: `true` or your own alphabets, below). Ink defaults to the element's text colour. Method: `replay()`.

**Scramble (4.30).** `scramble: true` flips the headline through other alphabets before it lands: each flip fills every unresolved letter from one alphabet (kana, Hangul, accented Latin, Cyrillic, Greek, then digits and signs: `SCRAMBLE_SCRIPTS`), drawn in the element's own font at that letter's own place, and letters lock left to right over the last 60% of the run. Pass `scramble: ['ABCDEF…', '0123…']` for your own alphabets (one string each), or `charset: 'kanji'` (any named set or your own characters) to flip through that one alphabet. The field draws every flip, so it is characters all the way, and the real text stays in the DOM.

**Scroll (4.30).** `trigger: 'scroll'` ties the decode to scroll position: it resolves as the element rises into view (0 at the viewport's bottom edge, done half a viewport, or its own height, later) and undoes as it leaves. Scroll is the clock, so nothing draws while the page is still. With `scramble`, the flips step with scroll too.

```ts
// A headline that flips through alphabets and lands on the real words, then hands back to the HTML.
decode(h1, { scramble: true, settle: 'text' });
// Header links that scramble on hover: manual, so they rest as plain HTML.
for (const a of nav.querySelectorAll('a')) decode(a, { scramble: true, trigger: 'manual', settle: 'text', look: { cellSize: 3 } });
// A section title that resolves with scroll.
decode(sectionTitle, { trigger: 'scroll', settle: 'text' });
```

## odometer

A figure in the page's own font. Only changed digits roll through glyphs, leftmost first, then land back on the crisp digit. A visually hidden `aria-live` copy announces each value.

```ts
const o = odometer(figure, { value: 48290, format: n => `$${n.toLocaleString('en-US')}` });
o.set(49530);
```

Options: `value` (default: parsed from the element's text), `format` (default `toLocaleString()`), `duration` (ms the first column rolls, default 360), `stagger` (ms longer per column, default 60), `glyphs` (default `#%*+=-:`), `face` (`'text'`: crisp text at rest, characters only while a column rolls; `'glyph'`: the whole figure drawn in characters, at rest too; default `text`, and `update({ face })` switches it live). Methods: `set(n)`; getter `value`.

## flood (4.35)

The house state change for any card, button or panel. `swap(render, origin)` turns the pressed control to a checker of
characters, runs a crest of characters out from it that wipes the content, calls `render` once everything is covered, and
resolves the new state behind the crest with a red and blue split, leaving a dotted trace round the edge. The HTML stays crisp
ahead of and behind the crest (it is masked, not redrawn). Under reduced motion, or without the GPU, `render` runs at once.

```ts
import { flood } from 'asciify-engine/kit';

const card = flood(releaseCard, { palette: 'prism' }); // 'prism' (default), 'ink' (your token), or 2 to 6 colours
await card.swap(() => showLive(), deployButton);       // origin: the control pressed, a point, or bottom centre
```

Options: `press` 90, `fill` 260, `resolve` 360, `trace` 900 (0 for none), `split` 0.5. With React, commit inside
`flushSync` so the new state is in the DOM before the crest passes. Swaps queue; `busy` is true while one runs.

## dotMatrix and pixelIcon (4.35)

Figures and marks on a dot grid, as crisp SVG in `currentColor`: the status-display look that pairs with `flood`. No GPU.

```ts
import { dotMatrix, pixelIcon } from 'asciify-engine/kit';

total.replaceChildren(dotMatrix('$48.00', { pitch: 4.5 }));   // 5x7 dots per character, 7 dots tall
seal.replaceChildren(pixelIcon('seal', { pitch: 3.4 }));     // seal, plus, check, x, alert, up, spark, dot
```

Options: `pitch` (px between dots, default 4), `dot` (share of the pitch, 0.8), `shape` 'round' or 'square', `ghost`
(faint unlit dots, 0 to 1), `label`. `dotMatrix` draws digits, `$ % + - / . , : ·`, a space and A B C K M. `seal` is 13 dots
across with its check left unlit: set it in a status colour, never inside a filled tile. Keep icons at a pitch of 3 or more.

## buttonLoading

The label cycles through characters while the request runs, then decodes into the result. The button never shrinks between states. Use a monospaced label font for the even letter grid.

```ts
const b = buttonLoading(button, { announce: statusLine });
b.start('Deploying');
await deploy().then(() => b.succeed('Deployed'), () => b.fail('Retry'));
```

Options: `text` (idle label, default the label's text), `label` (the element holding the text, when the button also has an icon), `check` (a crisp SVG check before the success label, default true), `icon` (an icon-only button's icon, default its first `svg` when it has no text: one cell breathes through the glyphs over it while loading, and a check takes its place on success; the button's `aria-label` follows each state), `shake` (on failure, default true), `announce` (a live region to write each state to). Methods: `start(label?)`, `succeed(label?)`, `fail(label?)`, `reset(label?)`; getter `state`. Sets `aria-busy` and `data-state` on the button. Without WebGL the methods still change the label text.

## statusOrb

An orb of characters that orbits while work runs, then closes into a ring around a check, `!` or X, tinted by the outcome.

```ts
const orb = statusOrb(span, { colourByState: true, ring: true });
orb.loading();
await save().then(r => (r.warnings ? orb.warning() : orb.success()), () => orb.error());
```

Options: `colourByState` (default true), `ring` (close into a ring, or leave the bare mark; default true), `colors` (`{ success, warning, error }`; defaults read `--ascii-success`, `--ascii-warning`, `--ascii-error`). Ink defaults to `--ascii-ink-strong`. Methods: `idle()`, `loading()`, `success()`, `warning()`, `error()`; getter `state`. Give the element a size, such as 104px square.

## skeleton

Placeholder blocks drawn in characters with a shimmer, clipped to each block's real shape (its CSS radius, a true circle for an avatar, a pill per line of text, with a faint fill of the ink under the characters) so edges stay clean; on `resolve()` text comes in behind a feathered edge and images develop in characters, then fade to the photo.

```ts
const s = skeleton(card); // blocks: [data-block="text" | "photo" | "avatar"]; images default to photo
await fetchPost();
await s.resolve();
```

Options: `blocks` (selector, default `[data-block]`; `reset()` fades loaded content out under the returning skeleton), `shimmer` (ms per pass of a wave that loops without pausing until `resolve()`, default 1400), `resolve` (ms per block, default 420), `stagger` (ms between blocks unless `data-delay` is set, default 60), `develop` (ms an image develops, default 640). Block shapes come from the blocks' own CSS: an image's `border-radius`, and one bar per rendered line of text, as wide as the words and as tall as the font's x-height, so the skeleton follows the design's tokens without settings. Methods: `resolve()` (a promise for the last block), `reset()`; getter `loading`. Sets `aria-busy` on the element while loading.

## pill

Pills and badges whose characters stay inside them. The pill's own CSS draws its fill and label; the field draws one glyph before the label and is clipped to a stadium one cell row tall inside each pill, so nothing reaches an edge or crosses the text. Status pills get a dot in their tone: it breathes while live, turns as a half-filled spinner (`◐◓◑◒`) while an amber pill is live (syncing), blinks open twice when a pill turns red, and is an open ring for `neutral`. A `new` pill gets a sparkle (`✦`) that twinkles when the pointer arrives. Count pills roll their changed digits through the dot glyphs. Pass one pill to put the field under its text, or a list to share one field (one WebGL context) over their common container; then each pill's labels are lifted above the field (`position: relative; z-index: 2`, bare text wrapped in a span).

```html
<span class="pill" data-tone="green" data-live><span data-dot></span><span>Live</span></span>
<span class="pill" data-tone="new"><span data-dot></span><span>New</span></span>
<span class="pill" data-count>12</span>
```

```ts
const pills = pill(document.querySelectorAll('.pill'));
statusPill.dataset.tone = 'red'; delete statusPill.dataset.live;
pills.refresh();  // tone changes ease over 240ms; red blinks the dot
pills.count(14);  // only the changed digits roll
```

Kinds: `data-count` makes a count pill, `data-tone="new"` a sparkle pill, anything else a status pill. Options: `tone` (fallback for `data-tone`: `green | amber | red | neutral | new`, default `neutral`), `live` (fallback for `data-live`; default false), `indicator` (draw the glyph over the pill's `[data-dot]`, adding a 12px one when missing; default true), `sheen` (twinkle a `new` pill's sparkle when the pointer moves onto it, default true), `tones` (`{ light, dark }` maps of `[r, g, b]` glyph hues; the defaults are `PILL_TONES`, which also suit the pills' CSS text and fill). Methods: `sheen(pill?)` (twinkle), `count(value, pill?)`, `refresh()`. Count pills keep a visually hidden copy of the number for screen readers.

The field uses square 12px cells sampled exactly, so a glyph never leaves a ghost in its neighbours. It moves its grid under the first status dot and nudges any other pill by under half a cell (inline `translate`), so every glyph sits centred; lay pills out in a column (same width, same edge) and rows on multiples of 12px and nothing moves at all. Keep pills at least one cell from the shared container's right and bottom edge. The charset is the kit's own glyph table, so `globalLook` does not apply and `look.charset` should be left alone.

## tabs

Segmented tabs with a gliding indicator. The pill is yours, so its outline stays crisp: style any element from `--tabs-x`, `--tabs-y`, `--tabs-w` and `--tabs-h`, which the kit sets on the tablist every frame (and once at rest without WebGL). The leading end goes first and the trailing end catches up, so it stretches and settles; a new choice mid-glide leaves from where it is. The field draws a row of characters along the pill's foot that glides with it (the grid moves with the indicator, so characters never step from cell to cell), runs dense toward the leading end in flight and condenses away as it lands, so at rest the pill is clean. The kit wires clicks, arrow keys, Home and End, `aria-selected`, roving `tabindex` and the panels named by `aria-controls`.

```html
<div role="tablist" class="tabs">
  <span class="thumb"></span>
  <button role="tab" aria-controls="p1">Overview</button> …
</div>
<style>
  .tabs { position: relative; }
  .thumb { position: absolute; z-index: -2; left: var(--tabs-x); top: var(--tabs-y); width: var(--tabs-w); height: var(--tabs-h); border-radius: 999px; background: var(--surface-2); }
  [role="tab"] { position: relative; z-index: 2; padding-bottom: 6px; } /* room for the row */
</style>
```

```ts
const t = tabs(tablist, { onChange: i => track('tab', i) });
t.select(2);
```

Options: `tabs` (selector, default `[role="tab"]`), `active` (default: the tab with `aria-selected="true"`), `duration` (ms, default 440), `panels` (`'hidden'` toggles the attribute, `'attribute'` toggles `data-active`, `'none'`), `manage` (default true; false leaves events and ARIA to you), `onChange(index, tab)`. Methods: `select(i, focus?)`; getter `active`. The field sits above the tablist's own background (`z-index: -1` in its stacking context) and below the tab labels, so put the pill element at `z-index: -2`. Ink defaults to `--ascii-ink`. Under reduced motion the indicator moves at once. For a figure in the panel that rolls on change, pair it with `odometer` and `update({ value, format })`.

## imageGenerate

An image being generated: the field drifts with an elapsed clock, each streamed preview develops in a step sharper, then the final image, and the photo crossfades in. Every change (a preview, the final, a reset) develops over the same 680ms sine curve whenever it arrives, an incoming picture lays over the outgoing one so the total never jumps, a preview keeps sharpening and the ground keeps drifting faintly over it until the next update, and the photo starts in (560ms) while the characters settle on the final. A new `run()` fades the photo back out over its characters. Wrap any provider (OpenAI partial images, Replicate or fal streams, a poll loop) as an async iterable of `{ preview?, final? }`, each a Blob or URL.

```ts
const gen = imageGenerate(frame, { elapsed: clock }); // frame holds the <img> that shows the result
const state = await gen.run(() => imageStream(prompt)); // 'done' or 'failed'
```

Options: `stream` (starts at once; a function is called again by each `run()`), `image` (default the first `<img>` inside), `elapsed` (an element for the clock), `onState(state, error?)`. Methods: `run(stream?)`, `reset()`; getter `state`. Sets `data-state` (`generating`, `done`, `failed`) and `aria-busy` on the element. Give the frame `overflow: hidden` and a background; the field sits above that background and below the photo. Without WebGL2 each preview goes straight into the `<img>`, which stays hidden until it has a source.

## Your own components

`mountSurface` is the plumbing the kit is built on: give it an element, a look, an ink and a `paint(frame)` that draws white-on-black into `frame.pen` and returns true while it needs more frames.

```ts
import { mountSurface } from 'asciify-engine/kit';
const s = mountSurface({ host: el, look: () => ({ mark: 'glyph', cellSize: 6 }), ink: () => '--ascii-ink-strong', reducedMotion: () => undefined,
  paint: ({ pen, w, h, now, still }) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, (w * (now % 1000)) / 1000, h); return !still; } });
```

## elementSource (4.33, experimental)

Draws a live element (a card, a form, a whole view) as a field source, so it can be shown in characters and stay in step as it
changes: a page transition from the real view, a hover that turns a card to type, a section drawn in its own UI.

```ts
import { elementSource } from 'asciify-engine/kit';
import { mountGlyphField } from 'asciify-engine/field';

let field;
const source = elementSource(card, { onFrame: () => field?.redraw() });
field = mountGlyphField(overlay, { source: source.canvas, live: true });
// later: field.destroy(); source.destroy();
```

- **Real pixels** where the browser supports HTML-in-Canvas (Chromium behind a flag for now): put the element as the only child
  of a `<canvas layoutsubtree>`. The canvas shows the element, still interactive, and is the source. `supportsHtmlInCanvas()`
  says whether the API is there.
- **Everywhere else** a painted likeness: boxes, borders, media as blocks (never their pixels, so cross-origin images cannot
  taint it) and each word where the browser laid it out, repainted when the element's size, text, attributes or form values
  change. `source.mode` is `'native'` or `'painted'`.
- `scale` (default 1) is source pixels per CSS pixel; `mode: 'painted'` forces the likeness.

## Performance and integration

A page can hold every kit component at once. The shared core keeps the GPU cost to what is on screen:

- **Lazy mounting.** A field mounts when its element comes within half a viewport of the screen and is released, freeing its GPU memory, beyond one viewport. Mounts that cost more than about 4 ms in a frame wait for the next one, nearest the screen first. The handle survives release and remount: its methods keep working, `update()` calls made while released apply on the next mount, `pause()` holds, and the component paints its current state when it mounts again. `handle.field` stays the same object throughout. A remount draws into the same canvas (a field with a context of its own swaps in a copy, with its attributes and inline styles). `lazy: false` mounts at once, anywhere on the page, and is never released by distance.
- **One context, and a budget for the rest.** Kit fields draw through the page's one shared WebGL2 context; from 4.33 a field of about 720p or more in device pixels (a full-bleed hero or background, two at most a page) draws with a context of its own instead, straight to its canvas. `setFieldBudget(n)` (default 12) limits fields that fall back to a context of their own (a canvas in another document, or one already holding a WebGL context; browsers drop the oldest past about 16): past it the live one farthest off screen is released first. `getFieldBudget()` reads it.
- **Posters.** `poster: '/stills/hero.webp'` puts an `<img>` under the canvas (`update({ poster })` points it at another still, such as the other theme's), placed exactly where the field draws. It fades out (280 ms, none under reduced motion) when the first GPU frame lands, shows again while the field is released, and stays as the fallback without WebGL or after the field fails, until `destroy()`. `update({ poster })` swaps the still in place, for a theme change, on every component including the page helpers and `asciiVideo`. `asciiVideo` keeps its own poster.
- **Pausing.** As before, a field draws nothing while the page is hidden or its element is off screen.

```ts
import { beam, statusOrb, setFieldBudget, setGlobalLook, subscribeGlobalLook } from 'asciify-engine/kit';

setFieldBudget(10);
const orb = statusOrb(el, { poster: '/stills/orb-dark.webp' });

// A header "Characters" menu: re-skins every glyph field at once.
setGlobalLook({ charset: ' .:-=+YCIFSA#@' });
setGlobalLook({ style: 'lego' });          // any of 56 KIT_STYLES (all 51 STUDIO_STYLES + native GPU marks)
setGlobalLook(null); // each field gets its own characters back
const off = subscribeGlobalLook(look => menu.value = look?.charset ?? '');

// Per-instance tuning from a customise panel.
orb.update({ ink: '--brand', look: { cellSize: 6 } });
```

`setGlobalLook({ style })` takes any of the **56 `KIT_STYLES`** (typed `KitStyle` — covering all **51 `STUDIO_STYLES`** plus 5 native GPU marks `octant`, `inlay`, `tick`, `bayer`, `blue-noise`). Glyph-like styles (`ascii`, `blocks`, `lines`, `cross`, `diagonal`, `diamond`, `mixed`, `topography`, `flow`, `truchet`, `schematic`, `lattice`, `foveated`, `anaglyph`, `glitch`) bring their ramp, which a `charset` beside them overrides; optical styles (`mercury`, `prism`, `foil`, `silk`, `thermal`) engage GPU surface finishes; `dots` is the halftone mark; native GPU marks (`braille`, `octant`, `inlay`, `tick`, `bayer`, `blue-noise`) and tile/print styles (`pixel`, `mosaic`, `lego`, `voxel`, `disco`, `dither`, `hex`, `led`, `cmyk`, `stipple`, `engraving`, `crosshatch`, `woodblock`, `risograph`, `pointillism`, `keycap`, `intaglio`, `sketch`, `neon`, `neongrid`, `isometric`, `cyanotype`, `duotone`, `warhol`, `lofi`, `comic`, `posterize`, `mezzotint`, `pixelsort`) switch the field's `mark` and keep each field's own charset, which decides the cells left blank. Unknown styles and empty charsets are dropped. Dot fields skip the look, except backgrounds such as `swell` that are made to take characters. `setGlobalLook(null)` gives each field its own mark and characters back.

`setGlobalLook({ charset })` balances the set's weight against classic ASCII: block and solid sets draw smaller glyphs so they keep detail, sets without light glyphs (binary) ease off, and faint sets (minimal, braille, code) draw larger, bolder glyphs; tones are untouched. A look applies to every glyph field, live or released (an `inlay` field such as `ocean` keeps its tiles and takes the characters), except dot and other drawn marks (they take a component's own `charset` instead), fields whose own `charset` holds letters (a word or a brand, such as `wordmark`; the named sets, `fish` and `kanji` among them, are ramps and do take it), fields created with `globalLook: false` (use it for a locked region), and components given their own `charset`. An empty `charset` keeps each field's own. `getGlobalLook()` reads the current look, so `subscribeGlobalLook` pairs with React's `useSyncExternalStore`.

Each change sweeps: a field that has drawn its first frame holds that frame over itself and wipes it away left to right in 200ms (after a 40ms beat, `cubic-bezier(.23,1,.32,1)`), led by a 2px scan line, as the new characters land under it. The line is `--ascii-sweep` (default amber `#f3ba32`, at 35% with a soft glow); the held frame and the line are an `aria-hidden` canvas and span marked `data-ascii-sweep`, placed exactly over the field (style them alongside the field, for example with the same mask) and removed when the sweep ends. Under reduced motion (the visitor's, or `reducedMotion: true`), and for a field still on its poster, the characters change at once.

For your own `mountSurface` component, pass the component's options box as `kit` (`kit: { current: options }`), so `lazy`, `poster` and `globalLook` apply to it.

## Phase 2c: page and field helpers

Whole-element fields that draw their own scene or source: page backgrounds, a wordmark, a video, the sign-in art panel and the pricing card's glow. Each lays one canvas over or under the element (inset 0, following its border radius), inks it from the theme, honours reduced motion and restores the element on `destroy()`. Without WebGL2 they return inert handles and leave the HTML alone.

```ts
import { fieldBackground, wordmark, asciiVideo, artPanel, pricingGlow, cursorTrail } from 'asciify-engine/kit';
```

### fieldBackground

The hero's drifting ground of characters under the content, with a soft elliptical clear zone round the headline so a frosted veil over it reads clean; the same ground in the brand colour; or a 404 set large in characters that scatters and re-forms.

```ts
const bg = fieldBackground(hero, { preset: 'hero', clear: headline });
subscribe.onclick = () => bg.pulse(subscribe);   // a ring from the button; cursor ripples hold off for a beat

const lost = fieldBackground(art, { preset: 'notFound' });
home.onclick = async () => { await lost.scatter(home); location.href = '/'; };
```

Options: `preset` (`'hero' | 'brand' | 'notFound'`, default `hero`), `clear` (the element to keep clear; `hero` and `brand`), `palette` (one ink or `{ light, dark }`, winning over `ink`; `brand` defaults to `var(--brand)`), `text` (`notFound`, default `404`), `ripple` (the pointer drops a soft ring every 520ms or so, default true), `label` (`notFound` defaults to its text; the grounds are hidden as decoration). Methods: `pulse(from?, strength?)` (an element, a viewport point or the centre; default 1.4), `scatter(from?)` (a promise for the re-formed numerals; other presets just pulse). The field sits under the content (`isolation: isolate`, `z-index: -1`), so give the hero its own background. Without WebGL2 its poster lies in the same place and the kit isolates the element for it too, so the page's backgrounds never cover it.

### wordmark

A name or a word set in characters with a trail under the pointer. By default it draws the element's own text, which stays in the DOM, transparent, for selection and screen readers; pass `text` to label the canvas instead.

```ts
const mark = wordmark(box, { text: 'asciify' });
input.oninput = () => mark.setText(input.value);
```

Options: `text`, `font` (default `Georgia, "Times New Roman", serif`), `fontWeight` (default 600), `artHeight` (height of the 1800 px wide canvas the word is set on, default 520; a shorter one sets the word larger in a wide element), `label` (the canvas's accessible name when the word is not the element's own text; default the word), `assemble` (4.30: `'visible'` gathers the word out of scattered pieces once as it scrolls into view, over `duration` ms, default 1400; `'scroll'` ties the gathering to scroll position and scatters it again as it leaves; off under reduced motion; default off). Methods: `setText(text)`; getter `text`.

```ts
// A footer wordmark that assembles as the page reaches it, with the page trail drawing over it.
wordmark(footerMark, { text: 'acme', assemble: 'scroll', look: { cellSize: 7, hover: 'none' } });
```

The site footer closes on `wordmark(box, { text: 'asciify', font: '"Fraunces", Georgia, serif', fontWeight: 600, label: 'Asciify', look: { cellSize } })`, with `cellSize` the box width / 190 held between 4 and 8 and the box capped at 1320px wide, and its hero is `fieldBackground(section, { preset: 'hero', ripple: false, palette: { light: '#7d7b75', dark: '#77756f' }, look: { scale: 1.25, cellSize: 12, brightness: 0.24, contrast: 1, charset: ' .:+*#', cellAspect: 0.62, glyphScale: 0.86, clear: { element: copy, padding: -24, feather: 0.6, shape: 'ellipse' } } })` (`scale` 1.6 under 760px).

### cursorTrail

Characters that follow the pointer across the whole page, in one line. It lays a fixed, full-viewport, click-through layer on the page's shared GPU context and draws the pointer's recent path into it: densest at the cursor and stepping down the charset along a tail that thins and fades over about 0.8s. Nothing mounts until the pointer first moves, and nothing draws once the last character has faded, so a still pointer costs nothing. It takes no element.

```ts
const cursor = cursorTrail({ style: 'trail', ink: '--ink', charset: ' .:-=+*#%@', cellSize: 9 });
picker.onchange = () => (picker.value === 'off' ? cursor.destroy() : cursor.update({ style: picker.value }));
```

Options: `style` (`'trail'` a fine tapered tail, `'wake'` a softer, wider band, `'water'` rings that spread from the path, `'sparkle'` glints scattered along it, `'spray'` (4.30) patches of diagonal hatching sprayed round the path, where a drag draws a hatched selection box; default `trail`), `readout` (4.30: small monospaced coordinate tags such as `412, 168` beside the newest spray marks and at a drag box's corners, in the ink with `--ascii-readout-text`, default white, on it; decoration, `aria-hidden`; default false), `charset` (a named set or your own, default ` .:-=+*#%@`; with `spray` it sprays patches of glyphs instead of hatching), `cellSize` (CSS px, default 9), `life` (ms a point takes to fade, default 800, `water` 950), `zIndex` (default 1000; keep it under your dialogs and sticky header), `skip` (a selector to stay quiet over, on top of inputs, textareas, selects, `[contenteditable]`, dialogs and `[data-ascii-cursor-skip]`), plus the shared `ink` (default `--ascii-ink`, then the body's text colour), `look`, `reducedMotion` and `globalLook` (default `false`: the trail keeps its own ramp when `setGlobalLook` re-skins the page). Methods: `update`, `clear()`, `pause()`, `play()`, `destroy()`; getter `active` (something is fading). It is off on touch-only devices (`hover: none` and `pointer: coarse`) and for touch pointers, under reduced motion and while the tab is hidden. Mount it once per page (in React, in the app shell's effect, or a layout that persists across routes) and skip pages that have their own pointer work, such as an editor. `trail: { strength, radius, span, cell }` sizes the `trail` style to match a field's own trail (same brush, so a wordmark's hover and the page's read as one).

**One continuous trail across the page.** A field's own hover stops at its canvas edge, so a page trail that skips every canvas feels boxed in: it breaks at each hero and wordmark and restarts inside it. For one trail that flows through everything:

```ts
// Heroes, backgrounds and wordmarks: no hover of their own; the page trail draws over them.
const hero = fieldBackground(heroEl, { preset: 'hero', look: { hover: 'none' } });
const mark = wordmark(footerMark, { text: 'acme', look: { cellSize: 7, hover: 'none' } });
// One layer for the page. Skip only interactive components that keep their own hover.
const cursor = cursorTrail({ style: 'trail', ink: '--ink', zIndex: 40, skip: '.demo canvas' });
```

Match `cellSize` (and `trail.cell`) to the biggest field it crosses, such as the footer wordmark, so the glyphs don't change size at its edge. Don't put `data-ascii-cursor-skip` on those fields: that's what brings the box back.

**It's a background hover: keep it behind the content.** Give it `zIndex: -1` so cards, panels, dialogs and text cover it and it shows only on the open page and through transparent fields (heroes, wordmarks). For a negative z-index layer to show, only `html` may paint the page colour: `body`, the app root and full-page wrappers (main, footer, page shells) must have no background of their own, or they cover it. Cards keep their surface colour, which is what hides the trail inside them.

```css
html { background: var(--bg); }
body, #root, .page, footer { background: transparent; }
```

### asciiVideo

A video drawn in characters, muted and looping. `play()` and `pause()` stop the video and the field together.

```ts
const v = asciiVideo(player, { src: '/magnolia.mp4', poster: '/magnolia-ascii.webp' });
button.onclick = () => { const on = v.toggle(); button.setAttribute('aria-label', on ? 'Pause' : 'Play'); };
```

Options: `src` (a URL or a `<video>`; default the first `<video>` inside, hidden while the field draws it), `autoplay` (default true, false under reduced motion, which shows the first frame), `poster` (an image URL shown, cover-fit, until the first frame is drawn, and under reduced motion until play), `label` (default `Video, drawn in characters`). Methods: `play()`, `pause()`, `toggle()`; getter `playing`. Give the element a size and a play control. Without WebGL2 the video itself plays in the element, muted and looping, with the poster, and the methods control it.

### artPanel

The sign-in page's art: an image in characters with a trail, a ring for form events and a lit band that crosses again and again while a request runs.

```ts
const art = artPanel(panel, { image: '/wing.webp', clear: brandMark });
form.onsubmit = async () => {
  art.pulse(submitButton, 1.8);
  art.shimmer(true);
  await sendLink().finally(() => art.shimmer(false));
  art.pulse(undefined, 0.6);
};
```

Options: `image` (a URL or an `<img>`; default the first `<img>` inside, hidden while drawn), `clear` (a brand mark over the art, kept clear in a soft rectangle), `focus` (cover crop, default `{ x: 0.5, y: 0.4 }`), `label` (default the image's `alt`). Methods: `pulse(from?, strength?)` (default 1), `shimmer(on)`. Give the panel `overflow: hidden` and a background; the field sits under its content.

### pricingGlow

The recommended plan's halftone: light from the top corner, a lantern under the pointer, and the yearly saving set large in dots in the open space between the plan's copy and its price.

```ts
const glow = pricingGlow(card, { price: '.price' });
period.onchange = () => glow.saving(yearly ? '−25%' : null);  // the band sweeps the old halftone out, the new one in
cta.onclick = () => glow.pulse(cta);
```

Options: `saving` (text, default none), `price` (the element or selector the open space ends at, default `[data-price]`; the space starts below the last of the card's children before it, and must be at least 30px tall), `font` (default `"Geist", Arial, sans-serif`). Methods: `sweep()` (one band over the current halftone), `saving(text | null)`, `pulse(from?, strength?)` (default 1.6). Ink defaults read the card's own ground: lighter dots on a dark card, darker on a light one. The field sits under the card's content; the art is rebuilt when the card resizes.

Route transitions are covered by `pageDissolve`.

## Phase 2a: voice, commands, gestures and data

Interactive components that keep their text and controls in HTML and paint the moment in characters. Each one wires its own pointer, keyboard and ARIA, and keeps working as plain HTML without WebGL2: the slider still confirms, the palette still opens, the code input still takes a code.

```ts
import { voiceOrb, commandPalette, slideToConfirm, likeBurst, blockChart, pageDissolve, swipeDeck, codeInput } from 'asciify-engine/kit';
```

### voiceOrb

A circular fluid voice orb drawn in fine dots, ASCII, or Braille that swells with the voice, hums while thinking, and settles when done. The microphone is requested only when `mic()` is called.

```ts
const orb = voiceOrb(button, { palette: 'aurora', mode: 'silk' });
orb.listen();
recognizer.onvolume = v => orb.level(v);         // 0–1; fast attack, slower release
recognizer.onend = () => orb.think();
reply.then(() => orb.done());
micButton.onclick = async () => { if (!(await orb.mic())) note.textContent = 'Microphone unavailable'; };
```

Options: `palette` (`'mono' | 'aurora' | 'cobalt' | 'ember' | 'brand'` or custom hex stops, default `'aurora'`), `mode` (`'silk'` 60fps WebGL2 volumetric marbled-silk liquid glass sphere with Retina micro-lattice, `'dots'`, `'ascii'`, or `'braille'`), `level` (start, default 0), `swell` (scale up to 10% with voice level, default true; `--ascii-level` is set either way). Methods: `level(v)`, `listen()`, `think()`, `done()`, `idle()`, `mic()` (resolves whether mic permission succeeded); getters `state`, `current`. Sets `data-state`. Give the element a square size and `border-radius: 50%`.

### commandPalette

The palette condenses out of its trigger in blocks of characters and dissolves back into it. A crisp HTML highlight glides between rows; rows a search brings in (or moves) resolve out of characters left to right; and a selected AI row shimmers every few seconds, a crest crossing it that turns its letters to characters and back while the row's text is masked under the crest.

```ts
const cmd = commandPalette(panel, { trigger, onRun: (i, row) => commands[row.dataset.id!].run() });
search.oninput = () => render(filter(search.value)); // the kit re-selects row 0 on input
cmd.select(2);
```

Options: `trigger`, `input` (default `input`), `rows` (default `[role="option"]`), `open` (default: open unless the panel has `hidden`), `hotkey` (⌘K / Ctrl+K, default `'k'`, `false` for none), `manage` (arrow keys, Home, End, Enter, Escape, hover, outside clicks, `aria-selected` and `aria-activedescendant`; default true), `closeOnRun` (default true), `onRun(index, row)`, `onOpenChange(open)`, `highlight` (default true; `false` if your rows style `aria-selected` themselves), `ai` (rows that shimmer, default `[data-ai]`). Methods: `open(focus?)`, `close()`, `toggle()`, `select(i)`, `run(i?)`; getters `isOpen`, `selected`. Closed is the `hidden` attribute; `data-state` is `opening` or `closing` in flight, and closing fades the panel's surface as its clip lands so the trigger shows through. Give rows an `id`. The kit adds a `[data-ascii-cmd-highlight]` element as the panel's first child, sized to the selected row with its radius; colour it with `--ascii-cmd-highlight` (default 7% of the text colour). The panel becomes its own stacking context (`isolation: isolate`) and the field lies under the content and over the panel's fill (z-index -1, ignoring the pointer), so the characters never cover text. Rows are watched (a MutationObserver), so a framework re-rendering them after the input event is fine. Without WebGL2 the highlight, keys and the open and close clip still work.

### slideToConfirm

Characters fill the track behind the thumb as it travels; on completion the fill condenses into a disc, opens into a ring and a check draws inside it while the ink eases to the success colour.

```ts
const pay = slideToConfirm(track, { onConfirm: () => charge(), mark: track.querySelector('.done-icon') });
charge().catch(() => pay.reset());
```

The track holds a `[role="slider"]` thumb (or any first child) and an optional `[data-label]`. Options: `onConfirm`, `thumb`, `label`, `mark` (where the check lands, default the track's middle), `threshold` (default 0.9), `resetAfter` (ms, default 0: stays confirmed), `color` (default `--ascii-success`). Drag, fling, a press on the track (a nudge), arrow keys, Home, End, Enter and Space all work; only the pointer that took the thumb drags it, and a pointer that cannot be captured (a scripted one) still drags. Methods: `confirm()`, `reset()`; getter `confirmed`. Sets `data-state` (`idle`, `dragging`, `confirmed`, `resetting` while the fill fades on reset) and `data-confirmed` once the check is in, for your done text.

### likeBurst

The mark springs out of the icon to about 1.5x in characters, an outline rolls out, a few sparks fly, and it lands back in the crisp icon; undo loosens and thins it out.

```ts
const like = likeBurst(button, { limit: postBody, onChange: on => api.like(post.id, on) });
const save = likeBurst(saveButton, { kind: 'save' });
```

Options: `kind` (`'heart' | 'save'`), `icon` (default the first `svg`), `manage` (click toggles `aria-pressed`, default true), `limit` (nothing is drawn above this element's bottom), `outset` (default 40px), `layer` (`'under'`, the default, draws between the button's background and its content so the count and label stay crisp over the sparks; `'over'` draws above), `onChange(pressed)`. Point `icon` at a wrapper when the button swaps a line and a filled icon: the whole wrapper hides while the characters pop and fades up as they land. Ink defaults to `--ascii-like` (`#e5484d`, `#ff6b70` on dark) for hearts. Methods: `burst()`, `undo()`, `toggle(pressed?)`; getter `pressed`. For the count, pair it with `odometer(countEl)` and call `set()` from `onChange`.

### blockChart

A bar chart in columns of characters on a whole-cell grid: every bar is a crisp block of glyphs with one denser cap row, sitting on a dotted baseline. The bars grow in staggered when the chart first comes into view, the last ("today") is lit, and hover, touch or the arrow keys light one bar and fade the rest. `set()` morphs: bars whose label survives glide and resize into place, new ones grow in, dropped ones sink away.

```ts
const chart = blockChart(plot, { values: visits, labels: days, onHover: (i, v, day) => headline.set(i === null ? total : v!) });
range.onchange = () => chart.set(nextVisits, nextDays); // shared days glide, e.g. the last 7 of 30
```

Options: `values`, `labels` (also how `set()` matches bars; without labels they match from the right), `max` (default the largest plus 4%), `duration` (ms for growing, gliding and resizing, default 560), `stagger` (default 45ms up to 7 bars, else 12), `format` (for the screen-reader table), `intro` (grow the bars in when first seen, default true; `false` draws them in place, as in a view that is swapped in), `onHover(index, value, label)`. Methods: `set(values, labels?)`, `highlight(i | null)`; getters `active`, `values`. Cells are square (`look.cellSize`, default 7px) and the canvas is trimmed to whole cells, centred on the plot's bottom edge, so every glyph lands exactly; bars take whole cells, with gaps of about half a bar, and drop the gaps only when there are more bars than fit (about `width / 2` cells): for 30 bars in a 300px plot pass `look: { cellSize: 4.5 }`. Adds a visually hidden table of the values and makes the plot focusable; set `touch-action: pan-y` on the plot so a finger can scrub. Draw the axis labels and the readout in HTML, and roll the readout with `odometer`. Without WebGL2 the bars are plain blocks in the text colour, with the same emphasis.

### pageDissolve

One wave of characters from where the user clicked: the crisp view crossfades into its own characters and breaks up outward, the content swaps underneath once the old HTML has faded, the next view condenses in behind the same wave, and it crossfades back to crisp HTML. About 430ms end to end, never a frame with neither view on screen.

```ts
const page = pageDissolve(body);
tab.onclick = () => page.swap(() => render(tab.dataset.page), tab);
```

Options: `origin` (an element or `{ x, y }`, default top centre), `dissolve` (ms the old view takes to break up, default 300), `condense` (ms the new view takes to land, default 300; it starts about 110ms in, once the old HTML has faded). Methods: `swap(render, origin?)` (a promise; swaps queue, and `render` may be async); getter `busy`. The kit draws the view from its DOM (text in its own font, filled and bordered boxes, media as blocks), never from image pixels; another kit component inside the view, such as a `blockChart`, is drawn as its settled frame, and kit posters and screen-reader-only text are left out. Sets `data-state` (`out`, `in`). Under reduced motion, without WebGL2, or while the field waits for a WebGL context, `render` runs at once. It shows no poster: at rest it is a blank layer over the live view. Mount a `blockChart` inside the view with `lazy: false`, so it has its context as the view lands.

### swipeDeck

A deck of photo cards: at rest the photos themselves show, stacked; once the top card is taken they are drawn in characters, so drag or press the arrow keys to fling it, which breaks into rows of characters along the swipe while the next card rises.

```ts
const deck = swipeDeck(slot, { onSwipe: (dir, i) => (dir > 0 ? save(stays[i]) : pass(stays[i])) });
keep.onclick = () => deck.next(1);
pass.onclick = () => deck.next(-1);
```

Cards are `[data-card]` children stacked in the deck (absolutely, same size), each with an `<img>`. Options: `cards`, `loop` (default true), `threshold` (share of the width, default 0.4), `radius` (default the deck's border radius), `outset` (default 56px; give it the distance to your stage's edge so a fling streams across it, rows thinning before the field's edge), `leanTarget` (the element that receives `--ascii-lean`, such as the row holding your buttons; default the deck), `onSwipe(dir, index, card)`. Methods: `next(dir?)` (false at the end of a deck that does not loop); getter `index`. With the field the cards are drawn rather than shown, so put captions outside the deck; images must be same-origin or CORS-enabled to be drawn. Sets `--ascii-lean` (-1 to 1) for your buttons. Only the pointer that took the card drags it. Without WebGL2 one HTML card shows at a time and follows the drag.

### codeInput

A one-time-code field: each digit resolves out of scattered characters, the caret is a column of characters that breathes, a wrong code breaks up and shakes, and a right one gathers into a check in a ring.

```ts
const code = codeInput(row, { length: 6, onComplete: async c => code.verify(await api.check(c)) });
```

The kit uses the row's `input` (or adds a transparent one, `autocomplete="one-time-code"`) and its `[data-cell]` children (or adds them), writing each digit into a `[data-digit]` span. Options: `length` (default 6), `accept` (`'digits' | 'alphanumeric'`), `cells`, `onComplete(code)`. Methods: `verify(ok)`, `clear()`, `fill(code)` (enters a whole code as a paste or autofill would, the characters resolving one after another, for a “From Mail” button); getters `value`, `state`. Sets `data-state` (`idle`, `error`, `success`) on the row, `data-active` on the caret's cell, `data-shown` once a digit has landed, and `aria-invalid` after a wrong code. Style the cells; the field reaches 16px past the row.

## Phase 2b: feedback, streaming and media

Toasts, assistant replies and image components. Where a component has meaning without the field it keeps working as plain HTML without WebGL2: toasts still stack, `thinking` and `streamText` still write their text, the accordion and dropzone still show photos, `disintegrate` still closes the row and `pullRefresh` still refreshes. Components that build markup add their fallback styles once, as a `<style>` whose rules all sit in `:where()`, so any class of yours overrides them.

```ts
import { toastStack, thinking, streamText, compare, accordion, dropzone, disintegrate, pullRefresh } from 'asciify-engine/kit';
```

### toastStack

Toasts that gather out of scattered characters, newest in front and the rest tucked behind, fanning out while pointed at or focused. Dismissed toasts break into characters that drift up and away while the stack closes up.

```ts
const toasts = toastStack(corner); // corner: a positioned box with a width, such as fixed bottom-right, 360px wide
const id = toasts.push({ title: 'Thread archived', body: 'Q3 planning · Ana', action: { label: 'Undo', onClick: restore } });
toasts.dismiss(id);
```

A toast is `{ title, body?, icon?, action?, duration? }`; `icon` is a node (such as an inline SVG) or a short text. Options: `max` (default 3; the oldest dissolves when another arrives), `duration` (ms each toast stays, default 6000, 0 keeps them; pointing at or focusing the stack holds them), `render(toast, id)` (your own `<li>`; mark parts with `data-paint` = `strong`, `text`, `meta`, `tile`, `icon` or `none` to set how they gather), `label` (the list's name, default `Notifications`), `swipe` (default true: drag a toast sideways and it follows, fading; let go past 64px or on a flick and its characters carry on the way it was thrown). `glint` is deprecated and ignored: nothing draws round a toast at rest. Methods: `push(toast)` (returns an id), `dismiss(id)`, `clear()`; getter `toasts`. The kit adds an `<ol class="ascii-toasts">` and a `role="status"` region that announces each toast. Classes: `ascii-toast`, `-icon`, `-text`, `-title`, `-body`, `-action`, `-close`; `--ascii-toast-bg`, `--ascii-toast-ink` and `--ascii-toast-shadow` set the surface; there is no outline, and tucked-behind toasts dim a step each so the stack reads in layers. New toasts rise 14px as they gather; a dismissed toast's neighbours close up at once while its characters drift. Each toast bridges the 8px gap below it, so pointing between fanned toasts keeps the stack open. The field reaches 24px past the container and lies above every toast, so gathering and breaking characters are never hidden behind one tucked away. A toast pushed before the field is drawing (still mounting, or released off screen) simply shows. The gathering characters are inked like the page, so a toast whose fill is too close to that ink to read them on (contrast under 3:1, such as an inverted dark pill on a light page) keeps its fill and shadow clear, inline and without a transition, until its text lands, then fills in with its own transition; no CSS is needed for it.

### thinking

An assistant reply's thinking state. While the model thinks, a wave runs through the status label: each letter in turn rolls up through glyphs and lands back on itself, in the label's own font, like the odometer. When the answer starts, every letter rolls once more into `Thought for 2s`, and the answer fades in word by word.

```ts
const reply = thinking(answer, { label: status }); // status reads "Thinking…", then "Thought for 2s"
await reply.stream(await ask(question));            // or an async iterable of chunks
regenerate.onclick = () => reply.think();
```

Options: `label` (the status element; the field rolls its characters, and a visually hidden live copy announces each status), `labels` (`{ thinking, done(seconds) }`), `start` (default true; false waits for `think()`), `stagger` (ms between words, default 38), `roll` (ms one letter rolls, default 520), `wave` (ms between neighbouring letters, default 55), `glyphs` (default `#%*+=-:`; a `charset`, named or your own, rolls through its characters instead, kanji included), `onState(state, seconds)` (for a status you render yourself). `lines` and `rule` are ignored since 4.17. Methods: `think()`, `stream(text | chunks)` (resolves once the last word has faded in; a partial word is held until it is whole); getter `state` (`thinking`, `streaming`, `done`). Sets `aria-busy` while thinking. The answer element is empty while thinking: open it with the reply (for example a `grid-template-rows` transition from `0fr` to `1fr` keyed on the state) rather than holding an empty box. Ink defaults to the label's text colour.

### streamText

Streamed text with a glyph write head: each token lands as flickering character cells that resolve into letters left to right, with a block caret after the last one. The real text is in the DOM all along, for selection and screen readers.

```ts
const out = streamText(paragraph, { transition: 'roll' });
for await (const step of llm.reasoning(prompt)) out.reasoning(step); // optional: a short tail of reasoning above the reply
for await (const token of llm.stream(prompt)) out.write(token);
await out.done();
stopButton.onclick = () => out.stop();
```

Options: `transition` (set at creation: `'flicker'`, the default, or `'roll'`, where each character rolls up through glyphs in the text's own font and settles on the crisp letter like the odometer, the caret riding the front of the roll), `roll` (ms one character rolls, default 300), `glyphs` (what it rolls through, default `#%*+=-:`; a `charset`, named or your own, rolls through its characters instead, kanji included), `caret` (default true: bright while writing, dim at rest), `settle` (ms the first character of a token flickers, default 60), `stagger` (ms more per character, default 18; under `roll`, the gap between characters starting), `reasoningLines` (reasoning lines kept in view, default 2), `onState(state)`. Methods: `write(token)`, `reasoning(line)` (adds a line to a tail the kit puts just before the element, `.ascii-reasoning`: the newest lines stay in view, older ones scroll up under a fade, and it collapses once the reply is done or stopped), `done()` (resolves once the last characters land), `stop()` (lands what was written at once; stopped while only reasoning, it folds the tail away), `reset()` (clears the text and the reasoning); getters `state` (`idle`, `streaming`, `done`, `stopped`) and `text`. Sets `aria-busy` while streaming. The field covers the content box from a quarter line above to a quarter line below, in cells half a line tall and about a letter wide, so each glyph sits on its line's lowercase letters like a typed character; give the element a fixed `line-height`. New reasoning lines slide in together with the old ones. Ink defaults to the text colour.

### compare

A before and after slider: the photo left of the split and the same photo in characters, in its own colours, on the right. Drag anywhere in the frame, or use the arrow keys, Page Up and Down, Home and End on the handle.

```ts
const c = compare(frame, { image: '/kingfisher.webp', position: 58 }); // frame: a dark, 3:2 box
c.set(30, true);
```

Options: `image` (a URL, or an `<img>`; one already inside the frame is used in place), `position` (0–100 photo share, default 50), `label` (the slider's name), `onChange(position)`. Method: `set(position, glide?)`; getter `position`. The kit adds the photo, a divider and a `role="slider"` handle, or uses your own: an `<img>`, a `[role="slider"]` and a `[data-compare-line]` inside the frame are taken in place, keeping their classes and `aria-label`. It sets `--ascii-pos` on the frame, `aria-valuenow` and `aria-valuetext` on the handle, and `data-dragging` on the frame while a pointer drags. Images from another origin need CORS. Without WebGL2 the frame just shows the photo, with no slider.

### accordion

A strip of image panels: the open one shows its photo, the closed ones the same photos in characters. Pointing at, tapping or focusing a panel opens it. Each panel's width, photo and caption follow one critically damped spring, so the characters cross over to the photo with no gap or flash, and changing panels mid-move carries the motion on. A mouse sweeping fast across the strip waits about 90ms on a panel before opening it; a slow mouse, a tap or a key opens at once.

```ts
const a = accordion(strip, { images: [{ src: '/stairwell.webp', title: 'Stairwell', meta: 'Silver print · $120' }, '/shell.webp'], open: 1 });
```

Each image is a URL or `{ src, alt?, title?, meta?, focus? }`. Options: `images`, `open` (default 0), `duration` (ms the spring takes to settle, default 420), `label` (the group's name, default `Images`), `onChange(index)`. Method: `select(index, focus?)`; getter `open`. The kit adds a `<button class="ascii-acc-panel">` per image with `aria-expanded`, a roving `tabindex` and arrow, Home and End keys, and sets `--ascii-acc-open`, `--ascii-acc-photo` and `--ascii-acc-caption` (0–1) on each panel every frame for your own CSS. Give the strip a height. Closed panels draw the photo as tone (inverted on light grounds); without WebGL2 they show the photo dimmed.

### dropzone

An image dropzone whose border is a quiet ring of the lightest characters. While a file is dragged over it, the ring lifts, packets of denser characters chase round it and a halo a few cells deep leans in on the side nearest the file. A dropped image opens out from the drop point in characters, in its own colours, on a dark ground, and can be saved as a PNG.

```ts
const zone = dropzone(box, { onImage: ({ file, width, height }) => upload(file), onError: message => toast(message) });
zone.setImage('/sample.webp');
saveButton.onclick = () => zone.download();
```

Options: `onImage({ file, src, width, height })`, `onError(message, file)`, `maxBytes` (default 10 MB), `develop` (ms, default 900), `preview` (`'ascii'` default renders live GPU character art; `'photo'` runs Asciify's optical character ring & develop sweep on upload, then resolves cleanly to the sharp un-asciified original photo), `filename` (for `download()`, default `<name>-ascii.png`), `onState(state, name)`, `prepareFile(file)` (optional async pre-processor for converting iPhone `.heic`/`.heif` files to JPEG on browsers without native HEIC decoding). Methods: `setImage(url | Blob)`, `setPreview('ascii' | 'photo')`, `clear()`, `pick()` (opens the file picker accepting `image/*,.heic,.heif`), `download(filename?)` (resolves with the PNG Blob, or null); getters `state` (`empty`, `developing`, `done`) and `preview`. Elements inside with `data-dropzone="pick"`, `"clear"` or `"download"` are wired to those actions. An empty element gets a title, hint and Choose file button (`.ascii-drop-empty`, hidden once an image shows); with your own content, style it from `data-state` and `data-over` on the zone. The ring is one even row of characters on every side: the canvas is trimmed to whole cells, centred, and the ring is drawn one block per cell, so no side doubles or thins at any size. Its ink defaults to `--ascii-ink`, else mid graphite. The image develops in a soft circle from where it was dropped (the centre for `setImage()` and the picker), its wavefront lit; under reduced motion it shows at once and the drag look holds still. Give the zone a size and a background. Characters in the photo's own colours need a dark ground, so on a light zone the image is drawn on `#0b0b0a` (pass `look: { background }` for another); `download()` fills with the zone's background, or that ground.

### disintegrate

Deletes a row into characters: its text and icons become shimmering glyphs that thin out from the right and drift up and away while the row closes up. Not a handle: it returns a promise for the end.

```ts
await disintegrate(row);          // then remove the row from your data
await disintegrate(row, { remove: true });
```

Options: `duration` (ms, default 620), `collapse` (close the row's height, default true), `remove` (take the row out of the DOM at the end; default false, which leaves it hidden and collapsed for your framework to remove), `host` (the element the field is drawn over, default the row's parent, so the characters can drift past the row's box). Calling it again on the same row returns the same promise. The row stays as it is until the field can draw its first frame, so a slow mount never leaves a gap. Without WebGL2, or under reduced motion, the row closes at once.

### pullRefresh

Pull to refresh: dragging the content down at the top draws a small ring of characters round in the gap (26px, the size of iOS's indicator), closing it with a small pop at the threshold. Let go past it and the content rests 48px down while the ring opens into a spinning arc as `onRefresh` runs; then it draws a check and springs back, the ring shrinking away with the gap.

```ts
const pull = pullRefresh(screen, { onRefresh: () => loadNewPosts(), reveal: '[data-new]' });
refreshButton.onclick = () => pull.refresh();
pull.revealRows(feed.querySelectorAll('.just-arrived')); // or reveal any rows yourself
```

Options: `onRefresh` (may return a promise; the ring spins at least 600ms), `content` (the element that moves, default the first child), `threshold` (px, default 64), `messages` (`{ refreshing, done, failed }` for the live region), `reveal` (a selector for the rows `onRefresh` added: a frame after it resolves they are hidden behind the check, then resolve in from characters as the content springs back). Methods: `refresh()`, `revealRows(rows)` (each row appears as glyphs of its own text, with its photos drawn as tone rather than flat tiles, following a row that is still opening, then hands over to the HTML over about 760ms; a row is revealed once, and under reduced motion or without WebGL2 rows just show); getter `state` (`idle`, `pulling`, `refreshing`, `done`). Sets `aria-busy` while refreshing. It engages only when the element is scrolled to the top; give it `overflow: hidden` or `auto` and keep a Refresh button for keyboard users.

## Event-site pieces (4.30)

The pieces an event or launch site is built from: a hero of images that morph as hatched lines, a dithered light, a globe of dots, photos in a brand's two tones, plus `decode`'s scramble and scroll, `wordmark`'s assembly and `cursorTrail`'s spray above. All draw through the shared GPU context, take `ink`, `look`, `poster`, `lazy`, `globalLook` and `reducedMotion`, pause off screen, return inert handles without WebGL2 (the poster, or your HTML, stays) and idle when nothing moves.

```ts
import { morphField, ditherGradient, globe, ditherImage } from 'asciify-engine/kit';
```

### morphField

Frames that morph into one another as the field's marks: by default diagonal engraved lines (`mark: 'engraving'`, `markAngle: -45`) whose weight follows the tone, so one picture's stripes thin away as the next one's thicken. It holds each frame, then cross-fades; between morphs it idles unless the frame is a video or a drawing function.

```ts
const hero = morphField(heroEl, {
  sources: ['/frames/crowd.webp', '/frames/stage.webp', (pen, w, h, now) => drawCubes(pen, w, h, now)],
  ink: '#ffffff', hold: 3200, transition: 1000,
  onChange: i => (counter.textContent = `${i + 1}/3`),
});
nextButton.onclick = () => hero.next();
```

Options: `sources` (required: image URLs or elements, canvases, videos, or `(pen, w, h, now) => void` functions that draw white-on-black each frame, such as a turning 3D scene), `hold` (ms, default 3200), `transition` (ms, default 1000), `autoplay` (default true; off under reduced motion), `fit` (`'cover' | 'contain'`), `layer` (`'under'` default, below the content; `'over'`), `onChange(index)` (as each morph starts: keep a caption or counter in step), `label` (read to assistive technology; otherwise decoration). Methods: `next()`, `go(index)`; getter `index`. Change the stripes with `look`: `{ markAngle: 90 }` vertical lines, `{ mark: 'crosshatch' }`, `{ mark: 'dither' }`, `{ mark: 'glyph' }` for characters, `{ cellSize }` for their pitch.

### ditherGradient

Soft lights drawn as a printed glow (the Cloudflare hero glow): a smooth wash through a warm colour ramp under a fine screen of upright ticks, one a cell, each stepping through four strengths by a 4x4 ordered dither, so the light reads crisp in the mid tones and melts into the wash at its core. The lights drift and breathe slowly (no visible loop), the first leans toward the pointer and a soft light trails it. With `motion: 0` and the pointer away it draws once and idles; reduced motion draws one still frame.

```ts
// A sunrise on a flame panel, as on an event site's ticket CTA.
ditherGradient(panel, { colors: ['#ff7a2e', '#ff9445', '#ffb56c', '#ffd8a0', '#fff4dc'] }); // panel background #ff5a1a
// No colours: ember to cream on a dark ground, peach to flame on a light one.
ditherGradient(hero, { lights: [{ x: 0.5, y: 1.04, radius: 0.5, aspect: 0.5 }, { x: 0.06, y: -0.1, radius: 0.28, strength: 0.28 }] });
// The same light written in characters.
ditherGradient(panel, { charset: 'kanji' });
```

Options: `colors` (two to six CSS colours or tokens, faintest light first, the core last; default `DITHER_RAMPS.dark` or `.light` by the element's ground; `false` draws in `ink` alone), `lights` (`{ x, y, radius?, strength?, aspect? }` in shares of the element, radius of its longer side, `aspect` below 1 for a wide low glow; default one sunrise from just below the bottom edge), `base` (ground tone, how strongly the screen shows between the lights, default 0.14), `motion` (0 still to 1, default 0.35), `follow` (how far the first light leans to the pointer, default 0.05; 0 off), `pointer` (strength of the light that trails the pointer, default 0.4; 0 off), `layer` (`'under'` default), `charset` (draws the light in characters, in the ramp's colours). Give the element its own background: the glow is drawn over it, transparent where there is no light. Method: `setLights(lights)`. The mark is `tick` with the field's `ramp`; `look: { mark: 'dither' | 'dot' | 'bayer' }` changes it.

### globe

A 3D interactive optical globe with a built-in **0.333° Natural Earth 1:50m world & 200-country atlas** (public domain, tree-shaken when unused), **exact country border flood highlights**, **true 3D geodesic ripple shockwaves** (on click, hover wake, arrival, and imperative `ripple(lat, lon)`), **spring drop-in pins**, an optional **curved radial country/location dial** (`dial: true`, supporting wheel/trackpad inertia, click, arrow keys, and type-to-jump), **`'full'` and monumental `'dome'` layouts**, 2-axis drag momentum, great-circle network arcs with traveling comet pulses, and live switching across `dots` (crisp native-Retina 1-bit sphere dots), `mercury`, `prism`, `foil`, `silk`, `ascii`, `braille`, and `halftone` modes. Also ships `<AsciiGlobe>` and `useAsciiGlobe` in `asciify-engine/react`, plus `GLOBE_COUNTRIES`, `findGlobeCountry`, and `globeCountryAt`.

```ts
import { globe } from 'asciify-engine/components';

// Monumental dome country switcher with curved dial, pin drop & 3D geodesic ripple:
const earth = globe(stageEl, {
  layout: 'dome',
  dial: true,
  country: 'US',
  accent: '#f26522',
  ripple: true,
  hover: 'lift',
  selectOnClick: true,
  label: 'Interactive 3D country globe',
});

earth.selectCountry('JP');    // glides to Japan, drops pin, floods borders & launches shockwave
earth.ripple(35.7, 139.7);    // trigger a 3D geodesic ripple anywhere
earth.setLayout('full');      // toggle 'full' <-> 'dome' live
earth.setMode('mercury');     // switch live across all 8 optical modes
```

Options: `layout` (`'full' | 'dome'`, default `'full'`), `mode` (`'dots' | 'mercury' | 'prism' | 'foil' | 'silk' | 'ascii' | 'braille' | 'halftone'`, default `'dots'`), `country` (ISO alpha-2 code `'US'`, `'JP'`, `'RU'`, `'FR'` or name), `dial` (`boolean | { items?, placement?, wheel?, keyboard?, visibleCount? }`), `ripple` (`boolean | { duration?, strength?, color?, width? }`, default `true`), `rippleColor`, `hover` (`'lift' | 'glow' | 'ripple' | false`, default `'lift'`), `oceanDots` (`boolean | number`, default `true`), `selectOnClick`, `pin`, `accent`, `markers`, `points`, `arcs`, `speed` (default `6`), `lon` (default `-30`), `tilt` (default `18`), `atmosphere` (default `0.34`), `graticule` (default `0`), `backside` (default `0.16`), `size` (default `0.92`), `drag` (2-axis momentum, default `true`), `spacing`, `onClick`, `onCountrySelect`, `onHover`, `label`. Methods: `selectCountry(codeOrName, opts?)`, `ripple(lat, lon, opts?)`, `pulse(lat, lon, opts?)`, `focus(lat, lon)`, `rotateTo(lon, lat?)`, `setMode(mode)`, `setLayout(layout)`, `update(options)`, `play()`, `pause()`, `destroy()`; getters `lon`, `tilt`, `mode`, `layout`, `country`.

### ditherImage

Dual-mode photo dithering: **WebGL2 GPU marks** (`mark: 'bayer' | 'blue-noise' | 'dither' | 'dot' | 'engraving' | 'stipple'`) when `algorithm` is omitted, OR **zero-WebGL 19-algorithm perceptual OKLab Canvas2D** when `algorithm` is set (`floyd-steinberg`, `atkinson`, `riemersma`, `blue-noise`, `bayer2`–`bayer16`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`, `noise`) using unified `PALETTES`, `SHADER_PALETTES`, or custom hex arrays. Develops in, lightest marks first, as it scrolls into view ([dither.md](dither.md)).

```ts
// WebGL2 GPU mark mode:
ditherImage(figure, { tones: ['--navy', '--brand-blue'], mark: 'bayer', cellSize: 5 });
// Zero-WebGL 19-engine OKLab mode:
ditherImage(tile, { src: '/aerial.webp', algorithm: 'riemersma', palette: 'risograph', colorSpace: 'oklab', linear: true, serpentine: true, reveal: 'scroll' });
```

Options: `src` (a URL or `<img>`; default the first `<img>` inside, hidden while drawn), `algorithm` (any of 19 `DITHER_ALGORITHMS` for zero-WebGL Canvas2D mode), `palette` (unified `PALETTES`, `SHADER_PALETTES`, legacy Studio aliases `asciify-gold`/`riso-duo`/`paper-dark`/`pastel-dark`, `'original'`, or hex array), `colorSpace` (`'oklab'` default, `'rgb'`, `'luminance'`), `linear`, `serpentine`, `scale`, `amount`, `threshold`, `tones` (`[ground, ink]` for GPU mode; default `['transparent', '--ascii-ink-strong']`), `mark` (any of 23 `FIELD_MARKS`, default `'dither'`), `cellSize` (default 5), `reveal` (`'visible'` default, `'scroll'`, `'none'`), `duration` (ms, default 1100), `focus`, `label` (default the image's `alt`). Method: `replay()`.

### Field options these use

Two `look` settings (and `mountGlyphField` options) came with these pieces:

- `markAngle` (degrees, default -35): the screen angle of the line and print marks (`engraving`, `crosshatch`, `woodblock`, `risograph`), turning clockwise as CSS `rotate` does: 0 horizontal lines, 90 vertical, -45 rising to the right.
- `glyphOrder: 'scatter'`: every cell keeps one character picked from the charset and the tone sets its opacity, so letters (`' abc…XYZ0123456789'`) read as a lit texture rather than a ramp; the play backgrounds use it.
- `glyphOrder: 'text'`: reads the charset after its blank in order along each row (each row a few letters on), so a phrase stays legible as text-as-art; the tone decides which cells show their letter (all from a tone of 0.6, thinning toward the quiet edges). For a background of repeated words that lights up under the pointer: `background(el, { preset: wordField, look: { glyphOrder: 'text', charset: ' build connect protect ', hover: 'lantern', highlight: '#ff5b1f' } })`.

### Recipe: an event site's header, hero and footer

For "a Cloudflare Connect–style header, hero and footer", or any launch or event page with that energy, compose these pieces rather than a copy of anyone's design. Use your own brand tokens and images.

```ts
import { morphField, decode, cursorTrail, ditherGradient, globe, wordmark } from 'asciify-engine/kit';

// Header: plain HTML links that scramble on hover.
for (const a of header.querySelectorAll('nav a')) decode(a, { scramble: true, trigger: 'manual', settle: 'text', look: { cellSize: 3 } });

// Hero on a brand-coloured ground: frames morphing as hatched lines, a headline that flips through alphabets and lands.
const hero = morphField(heroEl, { sources: frames, ink: '#ffffff', look: { cellSize: 6 }, onChange: i => (tag.textContent = `${i + 1}/${frames.length}`) });
decode(heroEl.querySelector('h1')!, { scramble: true, settle: 'text' });

// The pointer sprays hatching with coordinate tags over the open page (behind cards).
cursorTrail({ style: 'spray', readout: true, ink: '--ascii-ink', zIndex: -1 });

// A globe section, and a closing call to action on a dithered glow.
globe(globeEl, { ink: '--brand', points: venues, label: 'Where we meet' });
ditherGradient(ctaEl, { ink: '--brand-light' });

// Footer: the name gathers as the page reaches it.
wordmark(footerMark, { text: 'connect', assemble: 'scroll', look: { hover: 'none' } });
```

Keep each piece to one job: the hero's morph is the key visual, the spray is ambient, the globe and glow are sections. Mount the cursor once per page, keep every headline and link real HTML, and give each piece a `poster` where it is above the fold.

## Ocean

### ocean

An ocean seen from above, drawn as characters: fish, sharks, hammerheads, manta rays, jellyfish and schools of small fish. Each creature is a procedural body (a spine with a width profile, fins and a tail) that swims with a travelling wave from snout to tail, steers, wanders and, in a school, keeps together. Depth layers make the far ones smaller, fainter and slower. The cursor scatters small fish and sharks turn to investigate it and circle; a press sends a ring through the field and scatters the fish near it. By default it sits behind the element's content, as a background.

```ts
import { ocean } from 'asciify-engine/kit';

const sea = ocean(hero, {
  creatures: [{ kind: 'shark' }, { kind: 'hammerhead', size: 0.9 }, { kind: 'school', count: 32 }, { kind: 'jellyfish', count: 2 }],
  ink: '--ascii-ink', label: 'Sharks and a school of fish swimming',
});
addButton.onclick = () => sea.add('manta');
```

Options: `creatures` (`{ kind, size?, count? }[]`, kinds `fish`, `shark`, `hammerhead`, `manta`, `jellyfish`, `school`; a school's `count` is its fish, default 28; size multiplies the kind's length, which follows the element's shorter side; default three sharks of different sizes, a hammerhead and two schools), `speed` (default 1; 0 holds and idles), `density` (multiplies every count), `depth` (0–1, default 0.7; 0 one plane), `palette` (an ink per kind, colours or tokens, drawn in source colour; kinds without one use `ink`), `background` (`'transparent'` default, or a colour or token for the water), `interactive` (default true), `ripples` (default true), `edges` (`'turn'` default, or `'wrap'`), `seed` (default 1; the same seed always gives the same ocean), `layer` (`'under'` default, `'over'`), `label`. Methods: `add(kind, { size?, count? })` returns how many were added, `remove(kind?)` removes the latest (a whole school at once), getter `count`. Default look: `mark: 'inlay'` (each character set into a tile shaded by the tone, dark letters in light tiles, specks at a body's edge, a hairline grid) with `' .\',:;-toxXS%#8@'` at `cellSize: 15`, `cellAspect: 0.66`; every mark works (`look: { mark: 'dither' }`, `'dot'`, `'pixel'`, `'engraving'`, …) and every charset (`charset: 'braille'`, `'kanji'` sets kanji into the tiles in square cells, `'fish'` is the ocean's own letters as a plain ramp). It follows `setGlobalLook`'s characters in its own tiles. Under reduced motion it draws a still composition (the creatures where a moment of swimming left them); it pauses off screen and in a hidden tab. Keep headlines over the quieter middle, or lower `density`.

## Backgrounds

All **25 curated backgrounds** on asciify.org/backgrounds (**7 shaders**, **8 atmospheric**, **5 editorial**, **5 simulation**) as one call each (`asciify-engine/backgrounds`, re-exported on `asciify-engine/kit`, or `<AsciiHero>` / `<AsciiBackground>` on `asciify-engine/react`). Every preset shares one unified API: `hover` (**12** built-in or `defineHover`), `click` (**8** built-in or `defineClick`), `hoverOptions`, `clickOptions`, `finish` (**11** Retina & luxury optical finishes), `mark` (**23** GPU marks including true 2×4 Retina GPU `braille` & `octant`), `palette` (**21** unified `PALETTES`, **21** `SHADER_PALETTES` incl. `sky-cobalt` + 4 WCAG AAA, **29** `STUDIO_PALETTES`, CSS tokens, or custom stops), `charset` (**31** canonical `CHARACTER_SETS`), `post`, `depth`, `scope`, `sample`, `glyphOrder`, `effects`, `audio`, `onClick`, `onHover`, and deterministic `time`/`frame`/`fps`/`seed`/`seek()`/`renderFrame()` (`renderFrameAt(seconds)`). They follow `setGlobalLook`, keep a quiet zone for copy, take `lazy`, `poster`, `globalLook` and the context budget, and hold one still frame under reduced motion. The canvas sits under the element's content (`isolation: isolate`, `z-index: -1`), follows the theme and pauses off screen and in hidden tabs.

```ts
import { background, shaderArcs, halo, swell } from 'asciify-engine/backgrounds';

const bg = background(hero, shaderArcs, {
  finish: 'hybrid',          // any of 11 finishes: plain | ascii | hybrid | grain | gradient | bayer | halftone | mercury | prism | foil | silk
  palette: 'thermal-violet', // 21 unified PALETTES, 21 SHADER_PALETTES, 29 STUDIO_PALETTES, CSS token, { light, dark }, or hex stops
  hover: 'liquid-glass',     // any of 12 built-in hovers, false, or defineHover()
  click: 'gold-bloom',       // any of 8 built-in clicks, false, or defineClick()
  clear: headline,
  speed: 0.8,
});
bg.update({ palette: { light: '#5b4bd1', dark: '#8f80ff' }, cellSize: 10 });
bg.setPreset(swell);         // cross-fades, keeping your options
bg.update({ hover: false }); // no pointer response, for any preset
```

Presets are separate exports, so a page pays only for the ones it imports. Each GPU preset is a small object over the shared `asciify-engine/field` build that every field component uses; `fluid` adds its solver (~3 KB). To offer a menu of several, import those you list (or lazy-load by name via `mountBackground` / `preloadBackground`).

Options: `preset` (or pass preset as 2nd arg: `background(el, preset, opts)`), `finish` / `surface` (**11** Retina & luxury finishes: `'plain'`, `'ascii'`, `'hybrid'`, `'grain'`, `'gradient'`, `'bayer'`, `'halftone'`, `'mercury'`, `'prism'`, `'foil'`, `'silk'`), `palette` (**21** unified `PALETTES`, any of **21** `SHADER_PALETTES` incl. `sky-cobalt` + 4 WCAG AAA palettes, **29** `STUDIO_PALETTES`, `{ light, dark }`, CSS token, single hex, or 2–6 colour stops; default the preset's graphite or shader palette), `color`, `speed` (0–5, default the preset's tuned pace), `cellSize` (CSS px), `charset` (any of the **31 canonical `CHARACTER_SETS`** by name — case/kebab-insensitive via `resolveCharset()` — or custom string; on a dot preset it asks for characters), `mark` (any of **23 `FIELD_MARKS`**: `'glyph'`, `'dot'`, `'pixel'`, `'mosaic'`, `'lego'`, `'voxel'`, `'disco'`, `'dither'`, `'hex'`, `'led'`, `'cmyk'`, `'stipple'`, `'engraving'`, `'crosshatch'`, `'woodblock'`, `'risograph'`, `'pointillism'`, `'inlay'`, `'tick'`, `'bayer'`, `'blue-noise'`, plus true 2×4 Retina GPU `'braille'` & `'octant'`), `hover` (`cursor` alias: `false` / `'none'` turns it off, `true` keeps the preset's own, any of **12** built-in hovers `'fluid'`, `'lantern'`, `'trail'`, `'loupe'`, `'reveal'`, `'liquid-glass'`, `'gold-burnish'`, `'studio-light'`, `'silk-fold'`, `'gravity'`, `'ripple'`, `'scatter'`, or a custom hover from `defineHover()`), `hoverOptions` (live numeric hover parameter overrides without recompiling GLSL), `click` (`tap` alias: `false` / `'none'` turns clicks off, any of **8** built-in clicks `'surface'`, `'depth'`, `'ring'`, `'liquid-glass'`, `'gold-bloom'`, `'ink-drop'`, `'silk-sweep'`, `'glyph-decode'`, or a custom click from `defineClick()`), `clickOptions` (live numeric click overrides), `post` (GPU finishing passes), `depth` (enable `SpatialUNetV2` 3D depth/normal/subject guidance), `scope`, `sample`, `glyphOrder`, `effects`, `audio` (`HTMLMediaElement`, `MediaStream`, `AnalyserNode`, or `{ bpm }`), `onHover`, `onClick`, `clear` (an element, rects in viewport CSS px, or a function returning them for a text-shaped clear map), `clearPadding` (default 8), `clearSoftness` (default 28), `clearStrength` (default 0.85), `opacity` (default 1, `fluid` 0.7, `swell` 0.6), `text` (`wordField`'s word, default `ASCIIFY`), `time` / `frame` / `fps` / `seed` / `allowSoftware` / `preserveDrawingBuffer` (deterministic video rendering; see [video-frameworks.md](video-frameworks.md)), plus `ink`, `look` (raw glyph-field overrides), and `reducedMotion`. Methods: `setPreset(preset)`, `seek(seconds)`, `renderFrame(seconds?)` (`renderFrameAt(seconds)`), `resume()`, `play()`, `pause()`, `update(opts)`, `destroy()`; getter `preset`; `field` is the preset's `GlyphField` (for `field.pulse()`).

`swell` draws halftone dots by default. `mark: 'glyph'` or a `charset` writes the same waves in characters (Geist Mono cells, 0.62 wide), and a global look does the same while it is set: a charset or glyph-like style gives it characters, a tile or print style its mark, and `setGlobalLook(null)` gives it its dots back. Every other preset draws characters by default and takes `mark: 'dot'` for a halftone.

Text-shaped clearing (4.32.2), as on asciify.org: measure the line boxes of the text that sits straight on the field, re-measuring only when something moved, and hand the engine the function.

```ts
let rects: DOMRect[] = [], dirty = true;
const range = document.createRange();
const read = () => {
  if (!dirty) return rects;
  dirty = false;
  rects = [...hero.querySelectorAll('h1, p')].flatMap(el => { range.selectNodeContents(el); return [...range.getClientRects()]; });
  rects.push(...[...hero.querySelectorAll('.btn')].map(el => el.getBoundingClientRect()));
  return rects;
};
const mark = () => { dirty = true; };
addEventListener('scroll', mark, { passive: true, capture: true });
new ResizeObserver(mark).observe(document.body);
document.fonts.addEventListener('loadingdone', mark);
background(document.querySelector('.page-bg')!, { preset: shockwave, clear: read, clearPadding: 4, clearSoftness: 24 });
```

### Backgrounds as data (4.34): a config, an element, your own preset

When the background is chosen outside the code (a CMS field, a design-token file, a feature flag, a theme picker, an A/B test) or you want markup rather than a script, describe it as JSON and let the engine load the preset by name. Only the presets a page actually shows are downloaded.

```ts
import { mountBackground } from 'asciify-engine/kit';

const bg = mountBackground(hero, {
  preset: 'halo',
  palette: { light: '#5b4bd1', dark: '#8f80ff' },   // or '--brand', or 'var(--brand, #888)'
  charset: ' .:acme', font: '"IBM Plex Mono", monospace', cellSize: 12, speed: 0.8,
  clear: 'h1, p, .btn', clearShape: 'text',          // the engine measures the text itself
});
await bg.ready;                 // true on screen, false when it cannot draw; never rejects
await bg.set(configFromCms);    // an object or a JSON string; a new preset cross-fades in
save(bg.config);                // the normalised config, to store
bg.destroy();                   // on unmount
```

`BackgroundConfig` keys: `preset` (required: one of the **25 `BACKGROUND_IDS`** — **7 shaders**: `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderTopo`, `shaderZine`, `shaderGrain`; **8 atmospheric**: `halo`, `swell`, `drift`, `caustics`, `contour`, `mesh`, `constellation`, `cascade`; **5 editorial**: `topographic`, `ribbon`, `zine`, `interference`, `wordField`; **5 simulation**: `fluid`, `ripple`, `estuary`, `capillary`, `shockwave` — or a custom preset key), `finish` (11 finishes), `palette` (**21** unified `PALETTES`, **21** `SHADER_PALETTES`, **29** `STUDIO_PALETTES`, `{ light, dark }`, hex, or stops), `accent`, `speed`, `cellSize`, `charset` (31 `CHARACTER_SETS` or custom), `font`, `fontWeight`, `hover` (`cursor` alias), `hoverOptions`, `click` (`tap` alias), `clickOptions`, `mark` (23 `FIELD_MARKS`), `post`, `depth`, `scope`, `sample`, `glyphOrder`, `texture`, `opacity`, `dither`, `text`, `time`, `frame`, `fps`, `seed`, `allowSoftware`, `clear` (a CSS selector, looked up inside the element first, then in the page; or `false`), `clearShape` (`'oval'` default, or `'text'`), `clearPadding`, `clearSoftness`, `clearStrength`, `poster`, `lazy`, `reducedMotion`, `cpuFallback` and `look` (glyph-field settings as JSON). They mean what the same `background()` options mean. `set()` replaces the whole config: keys left out return to the preset's defaults.

Configs from outside the codebase are checked before they are used. `parseBackgroundConfig(input)` takes an object or a JSON string and returns `{ config, issues }` without throwing: unknown keys and wrong types are dropped and named in `issues`, numbers are clamped to their range, text is capped at 400 characters, and functions, elements and prototype keys never come through. `mountBackground` runs it for you; `bg.issues` and the `onIssues` option report what was dropped (show them in a CMS preview). A config with no usable `preset` changes nothing. `loadBackground(id)` resolves a built-in preset (with its `name` and `description`) for a picker.

As an element, for any framework or a CMS template:

```html
<asciify-background preset="halo" palette="--brand" cell-size="12" clear="h1" clear-shape="text" style="min-height: 70vh">
  <h1>Ship faster</h1>
</asciify-background>
<script type="module">
  import { defineAsciifyBackground } from 'asciify-engine/kit';
  defineAsciifyBackground();
</script>
```

Attributes are the config keys in kebab case; `palette-light` and `palette-dark` set an ink per ground, `look` takes JSON, and `config='{"preset":…}'` takes a whole config (single attributes win over it, the `config` property wins over both). Changes are followed live. Properties: `config`, `presets`, `handle` (the `BackgroundHandle`), `issues`, `ready`; methods `play()` and `pause()`; events `ready` and `issues` (`event.detail` is the list). The element is a block whose children sit above the background; before `defineAsciifyBackground()` runs, on the server and without WebGL2 it is just that block, so render it in SSR markup freely and call `defineAsciifyBackground()` on the client (in React, inside `useEffect`; set `config` through a ref or pass attributes).

One family. Every preset takes the same choices, so only its motion is its own. `texture: 'ramp' | 'letters'` picks how the characters carry the picture: a ramp from empty to dense (the scenes' default), or scattered letters lit by the tone (the simulations' default); `background(el, halo, { texture: 'letters' })` writes the halo in letters, `background(el, shockwave, { texture: 'ramp' })` writes the wind in ` .:-=+*#`. A `charset` beside it supplies the characters either way. Every preset answers the pointer and a click: a click on the open ground sends a ring (or any of the 8 built-in clicks / `defineClick()`), and the simulations answer it in their own way (`click: 'ring' | 'surface' | 'depth' | …`). `click: false` turns clicks off and keeps the pointer response; `hover: false` turns hover off (`cursor` and `tap` remain backward-compatible aliases).

Your own preset (`defineBackground` — **5 modes**: `scene`, `simulation`, `shader`, zero-GLSL `paint`, and `source`), when the brand wants a look or an interaction of its own (all 5 modes share all 11 finishes, 23 GPU marks, 12 hovers, 8 clicks, and deterministic `time`/`frame`/`fps`/`seed`; see [make-your-own.md](make-your-own.md)):

```ts
import { background, defineBackground, mountBackground } from 'asciify-engine/backgrounds';

// Mode 1: Built-in `scene`
const brandWave = defineBackground({
  id: 'brandWave', name: 'Brand wave', description: 'Our waves, in our letters.',
  scene: 'swell', charset: ' .:acme', cellSize: 12, hover: 'lantern',
  graphite: { light: '#5b4bd1', dark: '#8f80ff' },
  tune: (settings, dark) => ({ contrast: 1.2, scale: 1.4 }),
});
// Mode 2: Custom WebGL2 `shader` (inherits all 11 finishes)
const sonar = defineBackground({
  id: 'sonar', name: 'Sonar',
  shader: `float d = length((uv - 0.5) * vec2(aspect, 1.)); tone = smoothstep(0.75, 1., sin(d * 40. - time * 1.5));`,
  finish: 'hybrid', palette: 'thermal-violet', hover: 'liquid-glass', click: 'gold-bloom',
});
// Mode 3: Zero-GLSL 2D Canvas `paint(ctx, frame)` (also great with stateful `onHover`/`onClick`)
const rings2d = defineBackground({
  id: 'rings-2d', name: 'Rings 2D',
  paint(ctx, { width, height, time, pointer }) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(pointer.x * width, pointer.y * height, 60 + Math.sin(time * 3) * 18, 0, Math.PI * 2); ctx.stroke();
  },
  finish: 'hybrid', mark: 'octant',
});
// Mode 4: Live media or 3D canvas `source` — `defineBackground({ id, source: videoOrCanvas, live: true })`
// Mode 5: Stateful JS `simulation` (below — runs on both GPU and CPU fallback)

background(hero, brandWave);                                              // as any built-in
mountBackground(hero, { preset: 'brandWave' }, { presets: { brandWave } }); // or by name, from a config
```

A preset with its own interaction design is a simulation: an object that holds state on a coarse grid and writes a tone for each cell. The engine feeds it the pointer and clicks in grid cells, draws it in characters, and stops asking for frames once `step` returns false.

```ts
const sparks = defineBackground({
  id: 'sparks',
  simulation: () => {
    let cols = 0, rows = 0, heat = new Float32Array(0);
    return {
      resize(c, r) { cols = c; rows = r; heat = new Float32Array(c * r); },
      move(x, y, dx, dy) { heat[Math.floor(y) * cols + Math.floor(x)] = 1; },   // the pointer lights a cell
      press(x, y) { for (let i = 0; i < heat.length; i++) heat[i] = Math.max(heat[i], 0.5); },   // a click floods the stage
      step(dt, speed) { let live = false; for (let i = 0; i < heat.length; i++) { heat[i] *= 1 - dt * 2; live ||= heat[i] > 0.01; } return live; },
      render(out) { out.set(heat); },   // tones 0 to 1, cols x rows
    };
  },
});
```

`detail` sets the grid (cells per CSS pixel on the long side, default 1/3, at most 240 cells), `charset` the letters, `graphite` the default ink, `feather` the fade round a `clear` element. For motion on the GPU instead, write a field effect in GLSL (`defineFieldEffect`, glyph-field.md) and pass it in a scene preset's `tune`.

`scene` is one of the field's scenes (`flow`, `orb`, `drift`, `swell`, `caustics`, `contour`, `aurora`, `ripple`, `halo`, `interference`, `mesh`, `cascade`, `constellation`), or `'none'` with your own `effects` from `defineFieldEffect` in `tune` (see glyph-field.md). `middle` sets the quiet zone kept without a `clear` (`false` for none), `mark: 'dot'` makes it a halftone by default. A defined preset takes every background option, follows the theme and `setGlobalLook`, holds still under reduced motion and pauses off screen. In `presets`, a function that returns (or resolves to) a preset is called only when a config names it, so your own presets can be code-split too (`{ brandWave: () => import('./brand-wave').then(m => m.brandWave) }`); on the element, set `el.presets`.

### Without a GPU (4.34)

Kit components refuse WebGL that is emulated on the CPU (a virtual machine, a remote desktop, hardware acceleration off), so the page stays responsive. From 4.34 a background does not go blank there: it draws the same scene or simulation as characters on a 2D canvas, twelve times a second for scenes and twenty for the simulations, at about a tenth of the main thread for a full-screen hero. It keeps `clear` (an element, rects or the preset's own quiet zone), the palette and theme, `charset`, `font`, `cellSize`, `speed`, `mark: 'dot'`, reduced motion and the off-screen pause, and every preset still answers: the simulations and `fluid` as on the GPU, the scenes with a soft light under the pointer and a ring from a click. It does not draw the named hovers (`trail`, `fluid`), `post` passes, or render styles other than characters and dots. `bg.supported` is true and `bg.field` is null while it draws this way, so guard `bg.field?.pulse()`. Pass `cpuFallback: false` to leave the element plain instead, or a `poster` to show a still in its place. Other kit components (buttons, toasts, charts) keep their HTML fallback as before.

Everything here runs under a strict Content-Security-Policy (`script-src 'self'; style-src 'self'`, plus `worker-src blob:` if you use workers) from 4.34.

`fluid` lays its cells out as the site's hero does: a whole number of 7 × 12.07 px cells (`cellSize` / 0.58 tall) stretched to fill the stage exactly, so rows keep their place down a tall page, drawn at up to 1.5 device pixels per CSS pixel. It does this through the field's `cellFit: 'fill'` (see glyph-field.md), and parts round `clear`.

| Preset (25 total) | Group | Looks like | Default hover |
| --- | --- | --- | --- |
| `shaderArcs` | Shaders (7) | Mirrored false-color thermal ripples over moving 35mm film grain | `ripple` |
| `shaderThermal` | Shaders | Diagonal false-color thermal ribbons across calm matte grain | `ripple` |
| `shaderPrism` | Shaders | Curved full-spectrum thermal crescents in analog film grain | `ripple` |
| `shaderRibbon` | Shaders | Liquid multi-stop ribbons etched in ASCII, Kanji, Braille, or grain | `fluid` |
| `shaderTopo` | Shaders | Full-color seismic contours rendered in any Asciify character set | `fluid` |
| `shaderZine` | Shaders | Kinetic orbital shader plates in halftone, Bayer dither, or glyphs | `ripple` |
| `shaderGrain` | Shaders | Tactile 35mm analog film grain over sweeping shader folds | `fluid` |
| `halo` | Atmospheric (8) | A 360° luminous corona breathing around a clear headline centre | `lantern` |
| `swell` | Atmospheric | A fine grid swelling in slow rolling waves (dots by default, or glyphs) | `trail` |
| `drift` | Atmospheric | Characters drifting slowly in broad soft lobes, clear round content | `trail` |
| `caustics` | Atmospheric | Refracted light filaments interlacing across moving water | `fluid` |
| `contour` | Atmospheric | Architectural survey contour lines drifting over shifting terrain | `trail` |
| `mesh` | Atmospheric | Four soft lights on slow paths forming a smooth gradient mesh | `fluid` |
| `constellation` | Atmospheric | Wandering nodes with close neighbours linked by delicate filaments | `lantern` |
| `cascade` | Atmospheric | Vertical rain streaks falling across three depth planes | `trail` |
| `topographic` | Editorial (5) | Domain-warped elevation contours that bend smoothly with the pointer | `fluid` |
| `ribbon` | Editorial | Sweeping liquid folds rendered in any charset or unified finish | `fluid` |
| `zine` | Editorial | 45° halftone moiré orbitals in dots, Bayer, grain, or glyphs | `ripple` |
| `interference` | Editorial | Two orbiting ring grids opening and closing kinetic moiré bands | `ripple` |
| `wordField` (`id: 'field'`) | Editorial | Your own word or brand copy (`text`) rendered across a live GPU field | `trail` |
| `fluid` | Simulation (5) | The original Navier-Stokes Asciify hero: flowing folds with a liquid wake | `fluid` |
| `ripple` | Simulation | Concentric interference rings radiating outward from pointer motion | `ripple` |
| `estuary` | Simulation | Advected currents of letters stirred and illuminated along contours | `fluid` |
| `capillary` | Simulation | Branching organic veins that light up and propagate waves on click | `trail` |
| `shockwave` | Simulation | Wind streaks steered by the pointer; clicks send expanding pressure rings | `trail` |

### Interactive simulations: estuary, capillary, shockwave

Three presets are interactive simulations the visitor plays with: each runs on a coarse grid on the CPU and draws into the field's source, rendered as a screen of scattered letters (`glyphOrder: 'scatter'`, 5 × 10 px cells) where every cell keeps one character from `a-zA-Z0-9` and tone sets brightness. Every one of the **23 GPU marks**, **11 finishes**, and **31 charsets** still works (`mark: 'dither'`, `mark: 'octant'`, `charset: 'braille'`, `'kanji'` in square cells), the ink follows the theme, and the defaults are faint enough for a headline on top. They answer the pointer and clicks (`hover: false` turns hover off, `click: false` turns clicks off), hold one still frame under reduced motion, pause off screen, and stop drawing once nothing moves: `capillary` fades its network in and then rests until the pointer wakes it; `estuary` and `shockwave` drift at any `speed` above 0 and with `speed: 0` wait for the pointer. None keeps a quiet middle by default; pass `clear: headline` for one.

A click in `shockwave` is a ring of lit letters by default (`click: 'ring'`): one pressure front drawn in the field's own letters that opens fast, eases to a stop at about 0.44 of the stage height, and fades by ~3.5 s. `estuary` and `capillary` default to a surface click (`click: 'surface'`): a damped 2D wave on the simulation's grid whose speed and damping follow the preset's own field. Any preset also accepts all **8 built-in clicks** (`click: 'ring' | 'surface' | 'depth' | 'liquid-glass' | 'gold-bloom' | 'ink-drop' | 'silk-sweep' | 'glyph-decode'`) or a custom click from `defineClick()`, and all **12 built-in hovers** (`hover: 'gold-burnish'`, `'liquid-glass'`, …) or `defineHover()` (`cursor` and `tap` remain backward-compatible aliases). Pass `click: 'surface'` to `shockwave` for a wave carried downwind that treats `clear` text line boxes as a shore, or `click: 'ring'` to the other two for a round glow. The wave costs about 1 ms a frame on a 240-cell grid and stops once it fades.

```ts
import { background, capillary, estuary, shockwave } from 'asciify-engine/kit';

const modes = { estuary, capillary, shockwave };
const bg = background(hero, { preset: estuary, clear: headline });
pills.forEach(pill => (pill.onclick = () => bg.setPreset(modes[pill.dataset.mode as keyof typeof modes])));
```

Retired presets are still exported, marked `@deprecated`, so code that imports them keeps running unchanged; they are no longer shown on the site or in these docs. Move to the closest current one: `halftone` → `drift` with `mark: 'dot'` (`cellSize: 14`), `dna` and `voidWell` → `halo`, `circuit` and `stars` → `constellation`, `aurora`, `fire`, `silk` and `veil` → `mesh`, `grid`, `weave` and `moire` → `interference`, `morph` and `noise` → `mesh`, `pulse` → `ripple`, `rain` → `cascade`, `terrain`, `dune` and `etch` → `contour`, `facet` → `caustics`, `wave` → `swell`. The retired canvas presets draw on a 2D canvas and also take `accent` and `dither`.

Your own preset is an object with `id`, `name`, `description`, `cellSize`, `speed`, `cursor` and `mount(context)`; `mountCanvas(context, draw)` runs a 2D template with the same clock and pointer as the built-ins.

## Zero-WebGL SVG/CSS dither patterns (4.45)

For subtle tactile surfaces — badges, card backplates, dividers, buttons, or static print textures — where a WebGL canvas would be overkill, generate repeatable pixel-crisp SVG tiles with zero DOM access and zero runtime JavaScript on the page:

```ts
import { ditherPatternCss, ditherPatternDataUri, ditherPatternSvg } from 'asciify-engine/kit';

const style = ditherPatternCss({
  kind: 'blue-noise', // 'bayer4' | 'bayer8' | 'blue-noise' | 'halftone' | 'lines' | 'dots'
  density: 0.35,      // 0..1 ink coverage
  ink: '#171717',
  paper: 'transparent',
  scale: 2,           // integer CSS pixels per pattern cell
  opacity: 0.14,
});
// Spread into React/inline CSS: { backgroundImage, backgroundSize, backgroundRepeat, imageRendering }
```

`ditherPatternSvg(options)` returns the raw `<svg>` markup; `ditherPatternDataUri(options)` returns a `data:image/svg+xml;charset=utf-8,...` URI safe to drop into any CSS `background-image` or Tailwind arbitrary value. All three run identically on the server (SSR/edge) and in the browser.

## waveTransition (4.48)

A continuous 60 fps HiDPI WebGL2 Asciify optical wave transition for screens, cards, tabs, and theme switches. Captures both outgoing and incoming real DOM views at 2× DPR with exact alphabetic baseline and line-width calibration (zero text/layout shift), then bends and crystallizes the outgoing surface into crisp Retina ASCII glyphs, 64-level Bayer 8×8 print dither, blue noise, halftone dots, or crystal glass along a curved Snell-refracted wavefront — zero empty frames, zero dependencies:

```ts
import { waveTransition } from 'asciify-engine/kit';

const wave = waveTransition(panel, {
  direction: 'horizontal', // 'horizontal' | 'vertical' | 'radial'
  palette: 'ink',          // 'ink' | 'cyanotype' | 'vermilion' | 'brass' | 'phosphor' | 'glass' | 'prism' | string[]
  mark: 'ascii',           // 'ascii' (default) | 'bayer' | 'blue-noise' | 'glass' | 'dot'
  charset: ' .·:-=+*#%@',
  cellSize: 8.5,
  duration: 900,
  refraction: 0.78,
  blur: 0.58,
  chromatic: 0.36,
});

await wave.swap(() => setView('studio'), { direction: 'radial', origin: button });
```

Add `data-wave-ignore` to any pinned overlay inside the container to exclude it from capture. Ahead of and behind the wave, your HTML remains real, selectable, and screen-reader accessible. Swaps queue cleanly; under `prefers-reduced-motion: reduce` or without WebGL2, `render()` runs immediately with zero flash.

## wrappedField (4.48)

An editorial 60 fps HiDPI WebGL2 procedural shader across all **6 compositions** (`topographic`, `ribbon`, `zine`, `arcs`, `thermal`, `prism`) and all **11 Retina & luxury finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`) — with all **31 canonical `CHARACTER_SETS`**, **21** unified `PALETTES` / **21 `SHADER_PALETTES`** (incl. `sky-cobalt` + 4 WCAG AAA palettes), real-time Web Audio / synthetic BPM beat reactivity, deterministic `time`/`frame`/`fps`/`seed` support, and interactive seismic shockwaves:

```ts
import { wrappedField } from 'asciify-engine/backgrounds';

const fx = wrappedField(hero, {
  style: 'topographic',    // 'topographic' | 'ribbon' | 'zine' | 'arcs' | 'thermal' | 'prism'
  finish: 'hybrid',        // any of all 11 finishes: 'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'
  charset: 'standard',     // any of 31 CHARACTER_SETS or custom string
  palette: 'wrapped-acid', // any of 21 SHADER_PALETTES, 21 unified PALETTES, 29 STUDIO_PALETTES, or string[] stops
  bpm: 116,                // musical pulse even without audio (or pass `audio: audioEl | stream | analyser`)
  clear: headlineEl,       // quiet safe zone behind real HTML typography
});

fx.pulse(0.5, 0.5);        // launch an expanding seismic ring
```

Pauses automatically when off screen (`lazy: true`), renders a crisp still frame under `prefers-reduced-motion: reduce`, and cleans up all GPU and Web Audio resources on `destroy()`.

## silkVeil (5.1)

Content-aware 3D depth-mask organza Silk Veil with synchronized volumetric travelling wave-lights, a real multi-tone blurred ambient photo bokeh backdrop, 4-edge feathered rectangular framing, and counter-parallax 3D perspective float. Designed for AI image generation, upscaling, inpainting, and interactive editorial photography reveals. Adapts seamlessly across pinpoint micro-dots, ASCII character sets, Braille, blocks, and 64-level Bayer 8×8 dither:

```ts
import { silkVeil } from 'asciify-engine/components';

const veil = silkVeil(stageEl, {
  mode: 'dots',        // 'dots' | 'ascii' | 'braille' | 'blocks' | 'dither'
  state: 'generating', // 'idle' | 'generating' | 'refining' | 'done'
  contentAware: true,  // Gaussian 3D depth-relief mask + Sobel contours + luminance
  ambientBleed: true,  // real blurred bokeh halo sampled from the image
  feather: true,       // soft 4-edge rectangular mask into ambient aura
  float: true,         // gentle 3D perspective levitation & pointer tilt
  tint: 'auto',        // 'auto' | 'pearl' | '#hex'
  hover: 'wake',       // 'wake' | 'ripple' | 'none'
  click: 'ripple',     // 'ripple' | 'crystallize' | 'none'
});

await veil.replay(2400);
veil.setMode('ascii', 'standard');
veil.setState('refining');
```

| Option | Default | Effect |
| --- | --- | --- |
| `image` | first `<img>` | Image element to analyze and drape |
| `mode` | `'dots'` | `'dots'`, `'ascii'`, `'braille'`, `'blocks'`, or `'dither'` |
| `charset` | `' .·:+*#'` | Any named set in `CHARACTER_SETS` or custom string for `'ascii'` |
| `state` | `'refining'` | `'idle'`, `'generating'`, `'refining'`, or `'done'` |
| `contentAware` | `true` | Smooth 3D depth-relief mask draping & contour salience |
| `ambientBleed` | `true` | Real blurred multi-tone bokeh halo sampled from the image |
| `feather` | `true` | Soft 4-edge rectangular mask around the floating frame |
| `float` | `true` | Counter-parallax 3D perspective breath & pointer tilt |
| `density` | responsive | Base lattice pitch in CSS px (auto-scales on mobile) |
| `audio` | `false` | Optional `HTMLMediaElement`, `MediaStream`, `AnalyserNode`, or `{ bpm }` |

Methods: `setState(next)`, `setMode(mode, charset?)`, `ripple(x?, y?)`, `replay(durationMs?)`, `refreshContent()`, `setEnergy(0..1)`, `update(patch)`, `play()`, `pause()`, `destroy()`.

## AsciiHero (5.2)

Turnkey React hero section (`asciify-engine/react`) with a full-bleed GPU ASCII or shader backdrop, automatic headline `autoClear` protection, live media/video `source` support, and deterministic Remotion `frame`/`fps`/`time`/`seed` seeking.

```tsx
import { AsciiHero } from 'asciify-engine/react';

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
```

| Prop | Default | Meaning |
| --- | --- | --- |
| `preset` | `'halo'` | Any of the **25** curated background names, a `BackgroundPreset` object, or custom `defineBackground(...)`. |
| `source` | — | Optional image URL, `<img>`, `<video>`, or `<canvas>` source rendered via `GlyphField` instead of a generated preset. |
| `autoClear` | `true` | Automatically protects children (headlines, lede, CTAs) with a feathered clear zone when `clear` is unset. |
| `finish`, `mark`, `palette`, `charset` | preset default | Any of **11** finishes, **23** GPU marks (incl. 2×4 `braille`/`octant`), **21** `PALETTES` / **21** `SHADER_PALETTES`, and **31** `CHARACTER_SETS`. |
| `hover`, `click`, `hoverOptions`, `clickOptions` | preset default | Any of **12** built-in hovers / `defineHover()` and **8** clicks / `defineClick()`. |
| `frame`, `fps`, `time`, `seed`, `allowSoftware`, `preserveDrawingBuffer` | — | Deterministic video props synced synchronously via `useLayoutEffect` (pair with `enableVideoRenderMode()` and `preloadBackground()`). |
| `as`, `clear`, `audio`, `poster`, `lazy`, `globalLook`, `reducedMotion` | `'section'` | Host element tag, explicit clear target, BPM/Web Audio reactivity, poster fallback, lazy mounting, global look opt-in, and reduced-motion override. |
| `onHandle`, `onError`, `onElementClick` | — | Receives the mounted `BackgroundHandle` (preset mode) or `GlyphField` (`source` mode) and `null` on unmount. |

Methods (via `onHandle` handle): `BackgroundHandle` (`setPreset`, `seek`, `renderFrameAt`, `resume`, `update`, `play`, `pause`, `destroy`) in preset mode, or `GlyphField` (`seek`, `renderFrameAt`, `pulse`, `redraw`, `update`, `play`, `pause`, `destroy`) in `source` mode.

## spatialRelight (5.1)

Turns any flat 2D photograph into an interactive 120 fps WebGL2 3D parallax and cursor-relightable spatial scene using Asciify's on-device `SpatialUNetV2` depth, surface-normal, and subject-segmentation network (zero server calls, automatic 2D fallback without WebGL2).

```ts
import { spatialRelight } from 'asciify-engine/components';

const scene = spatialRelight(frameEl, {
  image: photoEl,
  mark: 'dots',
  parallax: 0.58,
  light: 1.0,
  rim: 0.72,
});
scene.lookAt(0.65, 0.35);
```

| Option | Default | Meaning |
| --- | --- | --- |
| `image` / `source` | first `<img>` | Image element to analyze and relight in 3D. |
| `depthMap` | auto (`SpatialUNetV2`) | Optional external grayscale or RGB-packed depth map URL or element. |
| `parallax` | `0.55` | 3D camera parallax displacement depth (`0..1`). |
| `light` | `0.9` | Real-time 3D cursor key-light intensity (`0..1.5`). |
| `rim` | `0.65` | Grazing-angle Fresnel rim glow around the 3D subject silhouette (`0..1.5`). |
| `mark` | `'dots'` | Optical highlight lens mark: `'none' \| 'dots' \| 'ascii' \| 'engraving'`. |
| `lightColor`, `rimColor` | `'#fff5e6'`, `'#7ec4ff'` | Key light and ambient Fresnel rim hex colours. |
| `breathe` | `true` | Gentle autonomous 3D breathing while the pointer is idle. |
| `resolution` | `48` | On-device neural inference grid size (`32..64`). |

Methods: `lookAt(x, y)` (aims 3D parallax and key light to normalized `0..1` coordinates), `refresh()` (re-runs neural inference after `img.src` changes), `update(options)`, `play()`, `pause()`, `destroy()`; getter `spatial` (`SpatialField | null` with `depth`, `normalX`, `normalY`, `subjectMask`, `tangentX`, `tangentY`, `coherence`).

## luxuryField (5.1)

Physically-based 3D beveled optical material typography engine (`~0.18 ms/frame` on WebGL2) that sculpts every character from a normal-mapped beveled glyph atlas fused with real-time macro surface normals across four materials: Liquid Mercury, Prismatic Glass, 24K Gold Foil, and Kinetic Silk.

```ts
import { luxuryField } from 'asciify-engine/components';

const surface = luxuryField(stageEl, {
  source: photoOrVideo,
  material: 'mercury',
  cellSize: 9,
  intensity: 1.2,
  interactive: true,
});
surface.setMaterial('prism');
```

| Option | Default | Meaning |
| --- | --- | --- |
| `source` / `image` | — | Image URL, `HTMLImageElement`, `HTMLVideoElement`, or `HTMLCanvasElement`. |
| `material` | `'mercury'` | `'mercury'` (GGX chrome), `'prism'` (Cauchy crystal refraction), `'foil'` (24K hot-stamped deboss), or `'silk'` (contour-flowing streamlines). |
| `cellSize` | `9` | Logical glyph cell width in CSS px (`6..24`). |
| `theme` | `'dark'` | Gallery surface polarity: `'dark'` or `'light'`. |
| `tint` | material default | Optional accent/foil tint hex (e.g. `'#d8b464'` champagne gold or `'#d8dce6'` platinum). |
| `intensity` | `1.15` | Specular / refraction optical intensity (`0.2..2.0`). |
| `interactive` | `true` | Tracks pointer/touch position for the virtual 3D studio key light. |
| `fontFamily` / `font`, `charset` | built-in ramp | Custom font stack or any of **31 `CHARACTER_SETS`** for the 3D beveled glyph atlas. |

Methods: `setMaterial(material)` (switches material live with zero shader recompile), `setSource(source)`, `setLight(x, y)`, `exportPng()` (returns a crisp HiDPI PNG data URL), `update(options)`, `play()`, `pause()`, `destroy()`.

## dualRealityField (5.1)

Compiles two different photographs into one single transparent dual-polarity PNG or ASCII layer: light surfaces reveal `lightSource` while dark surfaces reveal `darkSource` with zero CSS or JavaScript required on the exported PNG.

```ts
import { dualRealityField } from 'asciify-engine/components';

const illusion = dualRealityField(stageEl, {
  lightSource: portraitUrl,
  darkSource: dancerUrl,
  style: 'optical',
  backdropMode: 'split',
});
const pngDataUrl = illusion.exportPng();
```

| Option | Default | Meaning |
| --- | --- | --- |
| `lightSource` | required | Image URL, `<img>`, or `<canvas>` revealed on a light (`#ffffff`) surface. |
| `darkSource` | required | Image URL, `<img>`, or `<canvas>` revealed on a dark (`#000000`) surface. |
| `style` | `'optical'` | `'optical'` (high-res pixel-accurate dual-polarity layer) or `'ascii'` (pure ASCII glyphs masked by exact dual-polarity optics). |
| `backdropMode` | `'split'` | Proof backdrop: `'split'` (draggable light/dark curtain), `'light'`, `'dark'`, or `'checker'` (transparency checkerboard). |
| `labels`, `lightLabel`, `darkLabel` | `true`, `'Light backdrop'`, `'Dark backdrop'` | Optional proof labels on split/full backdrops. |
| `polarity`, `splitView`, `interactive` | `0.5`, `true`, `true` | Initial backdrop polarity (`0` dark to `1` light), split curtain toggle, and pointer drag interaction. |
| `cols` / `columns`, `charset`, `fontFamily` / `font` | auto | ASCII column count, custom character set, and font family for `'ascii'` style. |

Methods: `setBackdropMode(mode)`, `setPolarity(v)`, `setSplit(v)`, `exportSvg()`, `exportPng()`, `update(options)`, `play()`, `pause()`, `destroy()`.

## variableCopyField (5.1)

Sculpts any photograph out of your own readable prose by continuously modulating per-character variable-font stroke weight (`wght 120..900`) and perceptual opacity, while keeping the copy exportable as real selectable HTML or a crisp PNG.

```ts
import { variableCopyField } from 'asciify-engine/components';

const portrait = variableCopyField(stageEl, {
  source: photoUrl,
  text: 'EVERY LETTER CARRIES WEIGHT. ',
  color: true,
  cols: 96,
});
const html = portrait.exportHtml();
```

| Option | Default | Meaning |
| --- | --- | --- |
| `source` / `image` | — | Source photograph URL, `HTMLImageElement`, or `HTMLCanvasElement`. |
| `text` | built-in manifesto | Readable brand copy, source code, or prose repeated across the portrait. |
| `cols` / `columns` | `68` | Character columns across (`28..120`). |
| `theme` | `'dark'` | Surface polarity: `'dark'` (light ink on obsidian) or `'light'` (obsidian ink on paper). |
| `color` | `true` | Tint letters with the photo's RGB colour (`true`) or crisp monochrome ink (`false`). |
| `fontFamily` / `font` | `'Inter, "Geist", system-ui, sans-serif'` | Variable font family supporting continuous `wght` (`100..900`). |
| `interactive` | `true` | Enables a reading spotlight that boosts weight and clarity under the pointer. |

Methods: `setText(text)`, `exportPng()`, `exportHtml()`, `update(options)`, `play()`, `pause()`, `destroy()`; getter `text`.
