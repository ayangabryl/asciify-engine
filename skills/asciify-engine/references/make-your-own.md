# Make your own: backgrounds, hovers, interactions and characters

Read this when the request is for something the built-ins do not have: "a background like a black hole / rain on glass / our logo dissolving", "a hover that does X", "persistent ink trails or particle bursts on click", "draw it in our own symbols", or "live-code Game of Life / an audio visualizer". In **v5.4.0**, `defineHover`, `defineClick`, `defineEffect`, and 5-mode `defineBackground` work **both declaratively with zero GLSL** and with **full WebGL2 GLSL or 2D Canvas `paint()`** — across **all 25 built-in backgrounds**, **all 11 Retina & luxury optical finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), **all 23 GPU marks** (incl. true 2×4 Retina GPU `braille` & `octant`), unified `PALETTES`, **deterministic video rendering (`time`, `frame`, `fps`, `seed`, `seek()`, `renderFrameAt(sec)` / `renderFrameIndex(frame)`)**, `mountGlyphField`, and React (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`). For pure per-cell generative art, cellular automata, audio visualizers, or ASCII games, see [live.md](live.md).

Before inventing, check the built-ins: **25 presets** (7 full-color shaders `shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderGrain`, `shaderTopo`, `shaderZine` + `topographic`, `ribbon`, `zine`, `swell`, `drift`, `halo`, `caustics`, `contour`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, `wordField`, `fluid`, `estuary`, `capillary`, `shockwave`), **12 unified hovers** (`trail`, `fluid`, `lantern`, `loupe`, `reveal`, `gravity`, `ripple`, `scatter`, `liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`), **8 unified clicks** (`ring`, `surface`, `depth`, `liquid-glass`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`), **11 finishes**, **23 GPU marks** (including true 2×4 Retina GPU `braille` & `octant`), **31 canonical `CHARACTER_SETS`**, and `hoverOptions`/`clickOptions` live tuning. A built-in with `hoverOptions` / `clickOptions` is often closer to the ask than new code.

## What you can design without a new engine version

Everything below is your code, run by the installed engine. Nothing has to be added to asciify-engine first.

| Design | How | Runs without a GPU |
| --- | --- | --- |
| A background's motion | A GLSL scene (section 2) or a JavaScript simulation (section 3) | Simulation: yes. GLSL scene: no, give it a `poster` |
| A hover on any background | `defineHover` (section 1), passed as `hover` (`cursor` alias) | Falls back to a soft light |
| A hover on any kit component | The same effect in `look: { effects: [hover] }` | No |
| A kit component's own animation | `timing` (speed, ease) and `draw` (section 4b) | Yes |
| Click, press and your own events | A simulation's `press`, or an effect driven by its params (section 4) | Simulation: yes |
| Characters, symbols, typeface | `charset`, `texture`, `font` (section 5) | Yes |
| Colour, size, speed, marks, glow | Options and `look` (kit.md, glyph-field.md) | Mostly |
| Anything you can draw | A canvas you paint, shown in characters (section 6) | No |

The last row is the general case: if you can draw it on a canvas, with 2D, WebGL, three.js or a video, the engine turns it into characters every frame. Reach for it when the design is not a background at all.

## Which piece to write

| The ask | Write | With |
| --- | --- | --- |
| New motion that needs no memory (waves, rings, a shape that turns) | A scene in GLSL | `defineBackground({ scene: 'none', tune: () => ({ effects: [effect] }) })` |
| Motion that remembers and reacts (trails, growth, fluid, things that spread) | A simulation in JavaScript | `defineBackground({ simulation })` |
| A new pointer response on any background or component | A hover | `defineHover({ mode \| displace \| shade })`, then `hover: myHover` (or `look: { effects: [myHover] }` on a component) |
| Something that is not a background at all | A canvas you paint | `mountGlyphField(target, { source: canvas, live: true })`, section 6 |
| Per-cell generative art, Game of Life, audio visualizer, or ASCII game | A live cell program | `mountCellProgram()` / `evaluateCellFrame()` in `asciify-engine/live` ([live.md](live.md)) |
| Persistent hover ink trails, click particle bursts, boids, or falling sand | Stateful `paint()` + `onHover`/`onClick` | `defineBackground({ id, paint(ctx, frame) })`, section 2b |
| A response to clicks or your own events | `press` in a simulation, or `click` (`defineClick`), or `handle.field?.pulse()` | see Interaction |
| Different letters, symbols or a brand typeface | A charset and font | `charset`, `font`, `texture` |

## 1. A hover or click of your own (`defineHover`, `defineClick`)

Start declaratively with **zero GLSL** — pick one of 11 hover modes (`glow`, `lens`, `magnet`, `repel`, `vortex`, `ripple`, `scramble`, `chromatic`, `relight`, `burnish`, `ink`) or 9 click modes (`ring`, `shockwave`, `bloom`, `ink`, `decode`, `ripple`, `flash`, `vortex`, `prism`), tune `radius`, `strength`, `speed`, `color` / `tint`, and fork variants with `.with()`:

```ts
import { background, defineHover, defineClick, halo } from 'asciify-engine/backgrounds';

const vortex = defineHover({ name: 'brand-vortex', mode: 'vortex', radius: 0.28, strength: 0.9, color: '#38bdf8' });
const prism = defineClick({ name: 'brand-prism', mode: 'prism', speed: 1.2, strength: 1.1, color: '#f472b6' });
const bigVortex = vortex.with({ radius: 0.42, strength: 1.3 });

background(hero, halo, { hover: bigVortex, click: prism }); // works on ALL 25 presets, mountGlyphField, & React
```

Need completely custom GPU math? Pass raw GLSL (`displace` / `shade` for hovers, `onClick` / `onDisplace` / `shade` for clicks) to the same `defineHover` and `defineClick` builders:

```ts
import { background, defineHover, defineClick, drift } from 'asciify-engine/backgrounds';

const spotlight = defineHover({
  name: 'spotlight',
  params: { radius: 0.2 },                       // live: spotlight.params.radius = 0.3 redraws without recompiling
  shade: `
    float r = length((uv - pointer) * vec2(aspect, 1.));   // round on any stage
    float k = smoothstep(params.radius, 0., r) * pointerOn;
    tone = clamp(tone + k * .5, 0., 1.);
    ink = vec3(1., .5, .2); inkAmount = k;
  `,
});

const bloom = defineClick({
  name: 'brand-bloom',
  params: { speed: 0.6 },
  onClick: `                                     // runs automatically for each active click (clickPos, clickAge, clickDist, clickDir, clickFade, clickDepth)
    float x = (clickDist - clickAge * params.speed) / 0.05;
    float w = exp(-x * x) * clickFade;
    tone = clamp(tone + w * 0.8, 0.0, 1.0);
    ink = vec3(1.0, 0.8, 0.4); inkAmount = max(inkAmount, w);
  `,
});

background(hero, drift, { hover: spotlight, click: bloom });
```

Inputs: `uv` (the cell, 0 to 1 from the top left), `cell` (column and row), `cellUv` (one cell in `uv`), `aspect` (width over height), `time` (seconds; stands still under reduced motion), `pointer` and `pointerOn` (0 to 1, eases in and out), `velocity` / `pointerSpeed` (the pointer's motion, `uv` per second), `pressed` (0 to 1 while held), `motion` (0 under reduced motion), `color` (in `shade`), and `hash(vec2)`, `noise(vec2)`, `fbm(vec2)`, all 0 to 1. Presses: `tapAt(i)` (`x, y, age, strength` of the last four), `tapCount`, `tapWave(i, uv, speed, width)`. The picture at any point: `source(p)`, `sourceBlur(p, blur)`.

- **On-device 3D depth, normal & subject guidance (`depth: true`)**: pass `depth: true` on `defineHover`, `defineClick`, `defineBackground`, or `mountGlyphField` and your GLSL automatically receives `depth` (monocular 3D depth from `SpatialUNetV2`), `subject` (foreground mask), `normal` (3D surface normal `vec3`), and `depthAt(p)` — with zero external ML dependencies, on photos and live video alike.
- **Zero-recompile live `.params` tweening (GSAP / Motion)**: mutating `myHover.params.radius = 0.34` or tweening `gsap.to(myHover.params, { strength: 1.4, duration: 0.5 })` updates GPU uniforms directly and triggers a redraw without recompiling GLSL.

A click of your own on any background: pass the effect as `click` (`tap` remains an alias) and it replaces the preset's ring.

```ts
const bloom = defineClick({
  name: 'brand-bloom',
  params: { speed: .6 },
  shade: `
    float k = 0.;
    for (int i = 0; i < 4; i++) k += tapWave(i, uv, params.speed, .05);
    tone = clamp(tone + k * .8, 0., 1.);
    ink = vec3(1., .8, .4); inkAmount = min(1., k);
  `,
});
background(hero, drift, { click: bloom });                 // or a ready one by name: click: 'gold-bloom'
```

More worked examples, one per common ask: [effect-recipes.md](effect-recipes.md).

Outputs: in `displace`, write `at` (the position sampled, same space as `uv`). In `shade`, write `tone` (0 to 1), `glyph` (whole steps along the charset), `ink` (vec3) with `inkAmount` (0 to 1).

Rules that keep it working:
- Multiply offsets by `pointerOn`, so the effect eases in and is gone when the pointer leaves.
- Use `(uv - pointer) * vec2(aspect, 1.)` for distances, or circles come out as ovals.
- Set `animate: true` only if it moves on its own over `time`; multiply that motion by `motion`.
- Statements only: no `void main`, no `#version`, balanced braces. Up to eight params, four effects a field.
- A snippet that fails to compile is reported through `look: { onError }` and the field draws without it. Always pass `onError` while developing and read what it says.

The three ready-made ones are the reference implementations: `gravityHover()`, `rippleHover()`, `scatterHover()` from `asciify-engine/field` (source: `src/field/hover-effects.ts` in the engine repo). Copy the closest and change it.

## 2. A background of your own — 5 creative modes (`defineBackground`)

`defineBackground` supports **5 modes**, all sharing unified `hover`, `click`, **all 11 finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), `palette`, `charset`, `mark`, `post`, `depth`, `audio`, and **deterministic `time`/`frame`/`fps`/`seed` video clocks** (works directly with Remotion `<AsciiBackground preset={sonar} frame={frame} fps={fps} />` and `createVideoBackground()`; see [video-frameworks.md](video-frameworks.md)):

1. **Custom GLSL `shader`** (runs on WebGL2 across all 11 finishes with `uv`, `aspect`, `time`, `pointer`, `pointerOn`, `tone`, `ink`, `inkAmount`):
   ```ts
   import { defineBackground, background } from 'asciify-engine/backgrounds';

   export const sonar = defineBackground({
     id: 'sonar', name: 'Sonar', description: 'Rings travelling out from the centre.',
     shader: `
       vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
       float d = length(p);
       tone = smoothstep(0.75, 1.0, sin(d * 40.0 - time * 1.5)) * smoothstep(0.7, 0.1, d);
     `,
     hover: 'liquid-glass', click: 'gold-bloom', finish: 'hybrid', palette: 'thermal-violet',
   });
   background(hero, sonar);
   ```
2. **Custom 2D Canvas `paint(ctx, frame)`** (zero GLSL — draw anything with standard Canvas 2D; Asciify converts it on the GPU every frame):
   ```ts
   export const rings2d = defineBackground({
     id: 'rings-2d', name: 'Rings 2D',
     paint(ctx, { width, height, time, pointer }) {
       ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
       ctx.strokeStyle = '#fff'; ctx.lineWidth = 10;
       ctx.beginPath(); ctx.arc(pointer.x * width, pointer.y * height, 70 + Math.sin(time * 3) * 20, 0, Math.PI * 2); ctx.stroke();
     },
     hover: 'fluid', click: 'ink-drop',
   });
   ```
3. **Custom media / live 3D `source`** (`defineBackground({ id, source: videoOrThreeCanvas, live: true })`).
4. **Built-in `scene`** (`defineBackground({ id, scene: 'halo', finish: 'hybrid', palette: 'thermal-violet' })`).
5. **Stateful JS `simulation`** (section 3 below — runs on both GPU and CPU fallback).

Limits to tell the user about: a GLSL `shader` background has no CPU fallback (where a visitor has no GPU, give it a `poster`).

## 2b. Stateful / Persistent Hover & Click Effects (Trails, Particles, Boids, Falling Sand)

Pure GLSL fragment shaders are stateless between frames. When you want **persistent trails, click particle bursts, flocking boids, falling sand, or physics with memory** — and still want Asciify's **11 GPU finishes**, **31 charsets**, **23 GPU marks** (including true 2×4 Retina GPU `braille` & `octant`), clear zones, and deterministic video — combine `defineBackground({ paint(ctx, frame) })` with `onHover` and `onClick`:

```ts
import { background, defineBackground } from 'asciify-engine/backgrounds';

const trail: { x: number; y: number; alpha: number }[] = [];
const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];

export const particleInk = defineBackground({
  id: 'particle-ink',
  name: 'Particle Ink',
  color: 'ink', // or 'source' to preserve your painted RGB hues verbatim
  paint(ctx, { width, height, dt }) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)'; // soft persistence decay instead of hard clear
    ctx.fillRect(0, 0, width, height);

    for (let i = trail.length - 1; i >= 0; i--) {
      const p = trail[i];
      p.alpha -= dt * 0.3;
      if (p.alpha <= 0) { trail.splice(i, 1); continue; }
      ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
      ctx.beginPath(); ctx.arc(p.x * width, p.y * height, 8, 0, Math.PI * 2); ctx.fill();
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt * 0.9;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.vy += dt * 0.45; s.x += s.vx * dt; s.y += s.vy * dt;
      ctx.fillStyle = `rgba(255, 255, 255, ${s.life})`;
      ctx.beginPath(); ctx.arc(s.x * width, s.y * height, 7 * s.life, 0, Math.PI * 2); ctx.fill();
    }
  },
});

const bg = background(hero, particleInk, {
  finish: 'hybrid',          // swap live across all 11 finishes (mercury, grain, bayer, silk, ...)
  mark: 'octant',            // true 2×4 Retina GPU octant (or 'braille' | 'glyph' | 'bayer' | ...)
  palette: 'thermal-violet',
  hover: 'fluid',
  click: 'gold-bloom',
  onHover({ uvX, uvY, active }) { if (active) trail.push({ x: uvX, y: uvY, alpha: 0.95 }); },
  onClick({ uvX, uvY }) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      sparks.push({ x: uvX, y: uvY, vx: Math.cos(a) * 0.28, vy: Math.sin(a) * 0.28 - 0.15, life: 1 });
    }
  },
});
```

`onHover` receives `{ x, y, uvX, uvY, active }` and `onClick` receives `{ x, y, uvX, uvY, event }`. Because `defineBackground({ paint })` also handles `time`/`frame`/`fps`, the exact same stateful scene can step deterministically in Remotion or Playwright frame capture.

## 3. A background of your own, as a simulation

For anything with memory: the pointer leaves a trail, a click spreads, things grow or settle. Plain JavaScript on a coarse grid; it runs on the GPU path and the CPU fallback alike.

```ts
import { defineBackground } from 'asciify-engine/kit';

export const embers = defineBackground({
  id: 'embers', name: 'Embers', description: 'The pointer leaves heat that rises and cools.',
  simulation: () => {
    let cols = 0, rows = 0, heat = new Float32Array(0), next = new Float32Array(0);
    return {
      resize(c, r) { cols = c; rows = r; heat = new Float32Array(c * r); next = new Float32Array(c * r); },
      move(x, y) {                                      // the pointer heats a small round brush
        for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
          const cx = Math.floor(x) + i, cy = Math.floor(y) + j;
          if (cx >= 0 && cx < cols && cy >= 0 && cy < rows && i * i + j * j <= 16) heat[cy * cols + cx] = 1;
        }
      },
      press(x, y) { for (let i = 0; i < heat.length; i++) heat[i] = Math.max(heat[i], 0.35); },
      step(dt, speed) {
        let live = false;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const below = y + 1 < rows ? heat[(y + 1) * cols + x] : 0;         // heat rises from the row below
          const v = (heat[y * cols + x] * 0.6 + below * 0.4) * (1 - dt * 0.8 * speed);
          next[y * cols + x] = v; if (v > 0.01) live = true;
        }
        [heat, next] = [next, heat];
        return live;                                    // false = nothing moving: the engine stops drawing
      },
      render(out) { out.set(heat); },                   // tones 0 to 1, cols x rows
      leave() {},
    };
  },
});
```

The contract: `resize(cols, rows)` rebuild your grids; `step(dt, speed)` advance, and return whether anything still changes; `render(out)` write a tone per cell; `move(x, y, dx, dy)`, `press(x, y)`, `leave()` are the pointer in grid cells. Keep `step` cheap (the grid is at most 240 cells on its long side; aim under 2 ms). `detail` sets the grid's fineness, `charset` the letters, `graphite` the default ink.

## 4. Interaction design

- **Pointer**: a hover (section 1) or a simulation's `move`.
- **Click**: every preset answers one. Scenes send a ring; simulations call `press`. `click: false` (`tap: false` alias) turns it off.
- **A click response of your own on a scene**: prefer `defineClick()` (section 1), or give an effect params for where and when and set them from your listener. The field redraws whenever a param changes.

  ```ts
  const burst = defineEffect({
    name: 'burst', animate: true, params: { x: 0.5, y: 0.5, age: 9 },
    shade: `
      float r = length((uv - vec2(params.x, params.y)) * vec2(aspect, 1.));
      float ring = exp(-pow((r - params.age * .5) / .03, 2.)) * max(0., 1. - params.age);
      tone = clamp(tone + ring, 0., 1.);
    `,
  });
  const bg = background(hero, drift, { click: false, effects: [burst] });
  hero.addEventListener('pointerdown', event => {
    const box = hero.getBoundingClientRect(), start = performance.now();
    burst.params.x = (event.clientX - box.left) / box.width;
    burst.params.y = (event.clientY - box.top) / box.height;
    const tick = () => { burst.params.age = (performance.now() - start) / 900; if (burst.params.age < 1) requestAnimationFrame(tick); };
    tick();
  });
  ```
- **Your own events**: `const bg = background(el, preset)`, then `bg.field?.pulse({ element: saveButton })` on a save, a message, a route change. Guard with `?.`: `field` is null on the CPU fallback.
- **Live tuning**: `bg.update({ speed, palette, hover, click, hoverOptions, clickOptions })`, or set an effect's `params` (tween them with GSAP or Motion).
- **Scroll, video frames, and conventions**: drive an effect param from your listener, or render exact timestamps with `bg.seek(seconds)` / `bg.renderFrameAt(seconds)` (seconds on `BackgroundHandle` / `GlyphField`) vs `videoBg.renderFrameIndex(frame)` / `videoBg.renderFrame(frame)` (0-based frame index on `asciify-engine/video` handles). Note also that GPU `GlyphField` uses `cellAspect = width / height` (default `1`, monospace `~0.6`), while `asciify-engine/headless`, `/canvas`, and CLI `--cell-aspect` use `height / width` (default `~1.93`–`2`).

## 4b. Kit components: their own animation, retimed and redrawn

Every kit component (buttons, toasts, tabs, thinking, charts, transitions and the rest) takes the same three options:

```ts
toastStack(el, {
  timing: { speed: 0.6, ease: 'cubic-bezier(.34, 1.56, .64, 1)' },   // slower, with an overshoot
  draw: (frame, draw) => {
    const more = draw();                                              // the component's own frame first
    frame.pen.fillStyle = '#fff';                                     // then yours: white is dense, in characters
    frame.pen.fillRect(0, frame.height - 4, frame.width * ((frame.now / 2000) % 1), 4);
    return more || true;                                              // true keeps frames coming
  },
  look: { effects: [myHover] },                                       // a hover or shading of your own on top
});
```

- `timing.speed` scales everything the component draws (0 holds it still, 2 is twice as fast) and can change live with `update({ timing })`.
- `timing.ease` replaces the curve it eases with: a function of 0 to 1, a CSS `cubic-bezier(...)`, `steps(n)` or `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`.
- `draw(frame, draw)` runs instead of the component's own drawing, with that drawing as `draw`. Call `draw()` to paint it, `draw({ ...frame, now: frame.now * 0.5 })` to paint it at another moment, paint over or under it on `frame.pen`, or do not call it to replace it. `frame` has `pen`, `width`, `height` (the source), `w`, `h` (CSS px), `now`, `still`, `dark` and `box(element)` (an element's place in the source).

What stays the component's own: timers that are options of their own (a toast's dwell, a `duration`, a `stagger`) keep their values, so set those as well; and the HTML the component writes (labels, buttons, ARIA). The six whole-element fields (`artPanel`, `asciiVideo`, `ditherImage`, `fieldBackground`, `pricingGlow`, `wordmark`) and `navPill` take `timing` but not `draw`: their motion is the field's own, so use `look.effects` there.

## 5. Characters of your own

- **A ramp**: `charset: ' .:acme'`, from empty to dense. The first character should be a space. A denser glyph is a brighter spot.
- **Letters as texture**: `texture: 'letters'` with `charset: ' ACME2026'`: each cell keeps one character and the tone sets how brightly it shows.
- **Words**: `look: { glyphOrder: 'text', charset: ' build ship repeat ' }` reads the phrase along the rows.
- **Symbols**: any Unicode the font has: `' ·•●'`, `' ░▒▓█'`, `' ⠁⠃⠇⡇⣇⣧⣷⣿'`, kana, arrows, box drawing. All **31 canonical named sets** (`standard`, `blocks`, `braille`, `kanji`, `katakana`, `dots`, `technical`, `box`, `photo`, …) in `CHARACTER_SETS` resolve directly by name on backgrounds, `mountGlyphField`, and `toAsciiGrid`.
- **Typeface**: `font: '"IBM Plex Mono", monospace'` and `fontWeight`. Load the font on the page first (`document.fonts.load`), or the first frame draws in the fallback.
- **Your own drawn symbols**: put them in an icon font (or a font with private-use glyphs), load it, and use those characters in `charset` with that `font`. The engine draws whatever the font draws.

## 6. Anything you can draw

When the design is not one of the above (a logo that assembles, a chart, a game, a 3D scene, generative art), paint it on a canvas of your own and hand that canvas to a field. White is dense, black is empty; in `color: 'source'` your colours carry through.

```ts
import { mountGlyphField } from 'asciify-engine/field';

const art = document.createElement('canvas');
art.width = 480; art.height = 270;
const pen = art.getContext('2d')!;
const field = mountGlyphField(target, { source: art, live: true, charset: ' .:-=+*#%@', cellSize: 10, hover: 'lantern', background: 'transparent' });
const frame = (now: number) => {
  pen.fillStyle = '#000'; pen.fillRect(0, 0, 480, 270);
  pen.fillStyle = '#fff'; pen.beginPath(); pen.arc(240 + Math.cos(now / 700) * 120, 135, 50, 0, 7); pen.fill();
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
// On unmount: field.destroy()
```

`target` is a `<canvas>` on the page, sized with CSS. A small source is enough (the field reads one sample a cell), so keep it a few hundred pixels wide. Effects, hovers, charsets and marks all apply on top. You own this loop: stop it when the element is off screen and under `prefers-reduced-motion`.

## 7. Ship it

- Use it like a built-in: `background(el, { preset: sonar })`, `bg.setPreset(sonar)`, or by name from data: `mountBackground(el, { preset: 'sonar' }, { presets: { sonar } })` and `el.presets = { sonar }` on `<asciify-background>`.
- Check it: no console errors and nothing from `onError`; it reads in light and dark; text over it is legible (`clear`); `prefers-reduced-motion` holds a still frame; it stops drawing off screen (it does by default); and `bg.destroy()` runs on unmount.
- Keep it quiet by default. A background is behind content: low contrast at rest, the response where the pointer is.
