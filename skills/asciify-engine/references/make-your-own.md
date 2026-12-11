# Make your own: backgrounds, hovers, interactions and characters

Read this when the request is for something the built-ins do not have: "a background like a black hole / rain on glass / our logo dissolving", "a hover that does X", "make it react when I click", "draw it in our own symbols". Everything here needs asciify-engine 4.34 or later. You write a small piece; the engine keeps the canvas, sizing, theme, clear zone, reduced motion, off-screen pause and cleanup.

Before inventing, check the built-ins: fifteen presets (`swell`, `drift`, `halo`, `caustics`, `contour`, `ripple`, `mesh`, `interference`, `constellation`, `cascade`, `wordField`, `fluid`, `estuary`, `capillary`, `shockwave`), six pointer responses (`cursor: 'trail' | 'fluid' | 'lantern' | 'gravity' | 'ripple' | 'scatter'`), and `texture`, `mark`, `charset`, `palette`. A preset with different options is usually closer to the ask than new code.

## What you can design without a new engine version

Everything below is your code, run by the installed engine. Nothing has to be added to asciify-engine first.

| Design | How | Runs without a GPU |
| --- | --- | --- |
| A background's motion | A GLSL scene (section 2) or a JavaScript simulation (section 3) | Simulation: yes. GLSL scene: no, give it a `poster` |
| A hover on any background | `defineHover` (section 1), passed as `cursor` | Falls back to a soft light |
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
| A new pointer response on any background or component | A hover | `defineHover({ displace, shade })`, then `cursor: myHover` (or `look: { effects: [myHover] }` on a component) |
| Something that is not a background at all | A canvas you paint | `mountGlyphField(target, { source: canvas, live: true })`, section 6 |
| A response to clicks or your own events | `press` in a simulation, or `tap`, or `handle.field?.pulse()` | see Interaction |
| Different letters, symbols or a brand typeface | A charset and font | `charset`, `font`, `texture` |

## 1. A hover of your own

A hover is a few lines of GLSL run for every character cell, every frame. `displace` moves what a cell shows; `shade` changes how it is drawn.

```ts
import { background, defineHover, drift } from 'asciify-engine/kit';

const spotlight = defineHover({
  name: 'spotlight',
  params: { radius: 0.2 },                       // live: spotlight.params.radius = 0.3 redraws
  shade: `
    float r = length((uv - pointer) * vec2(aspect, 1.));   // round on any stage
    float k = smoothstep(params.radius, 0., r) * pointerOn;
    tone = clamp(tone + k * .5, 0., 1.);
    ink = vec3(1., .5, .2); inkAmount = k;
  `,
});
background(hero, { preset: drift, cursor: spotlight });      // any preset: scenes, simulations and fluid
```

Inputs: `uv` (the cell, 0 to 1 from the top left), `cell` (column and row), `cellUv` (one cell in `uv`), `aspect` (width over height), `time` (seconds; stands still under reduced motion), `pointer` and `pointerOn` (0 to 1, eases in and out), `velocity` / `pointerSpeed` (the pointer's motion, `uv` per second), `pressed` (0 to 1 while held), `motion` (0 under reduced motion), `color` (in `shade`), and `hash(vec2)`, `noise(vec2)`, `fbm(vec2)`, all 0 to 1. Presses: `tapAt(i)` (`x, y, age, strength` of the last four), `tapCount`, `tapWave(i, uv, speed, width)`. The picture at any point: `source(p)`, `sourceBlur(p, blur)`. With `depth: true`: `depth`, `subject`, `normal`, `depthAt(p)`.

A click of your own on any background: pass the effect as `tap` and it replaces the preset's ring.

```ts
const bloom = defineHover({
  name: 'brand-bloom',
  params: { speed: .6 },
  shade: `
    float k = 0.;
    for (int i = 0; i < 4; i++) k += tapWave(i, uv, params.speed, .05);
    tone = clamp(tone + k * .8, 0., 1.);
    ink = vec3(1., .8, .4); inkAmount = min(1., k);
  `,
});
background(hero, { preset: drift, tap: bloom });           // or a ready one: tap: clickEffect('gold-bloom')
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

## 2. A background of your own, as a scene

For motion that depends only on position and time. Write the picture as a `shade` effect that sets `tone`, over an empty scene.

```ts
import { defineBackground } from 'asciify-engine/kit';
import { defineFieldEffect } from 'asciify-engine/field';

const rings = defineFieldEffect({
  name: 'rings', animate: true,
  shade: `
    vec2 p = (uv - .5) * vec2(aspect, 1.);
    float d = length(p);
    tone = smoothstep(.75, 1., sin(d * 40. - time * 1.5)) * smoothstep(.7, .1, d);
  `,
});
export const sonar = defineBackground({
  id: 'sonar', name: 'Sonar', description: 'Rings travelling out from the centre.',
  scene: 'none', charset: ' .:-=+*#', hover: 'lantern',
  tune: () => ({ effects: [rings] }),
});
```

Start from a built-in scene instead (`scene: 'halo'` and so on) when you only want to bend or recolour one: a `displace` effect moves the scene, a `shade` effect re-tones it.

Limits to tell the user about: a scene written as an effect has no CPU fallback (where a visitor has no GPU, the element is left plain; give it a `poster`), and effects are marked experimental in STABILITY.md.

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
- **Click**: every preset answers one. Scenes send a ring; simulations call `press`. `tap: false` turns it off.
- **A click response of your own on a scene**: give an effect params for where and when, and set them from your listener. The field redraws whenever a param changes.

  ```ts
  const burst = defineHover({
    name: 'burst', animate: true, params: { x: 0.5, y: 0.5, age: 9 },
    shade: `
      float r = length((uv - vec2(params.x, params.y)) * vec2(aspect, 1.));
      float ring = exp(-pow((r - params.age * .5) / .03, 2.)) * max(0., 1. - params.age);
      tone = clamp(tone + ring, 0., 1.);
    `,
  });
  const bg = background(hero, { preset: drift, tap: false, look: { effects: [burst] } });
  hero.addEventListener('pointerdown', event => {
    const box = hero.getBoundingClientRect(), start = performance.now();
    burst.params.x = (event.clientX - box.left) / box.width;
    burst.params.y = (event.clientY - box.top) / box.height;
    const tick = () => { burst.params.age = (performance.now() - start) / 900; if (burst.params.age < 1) requestAnimationFrame(tick); };
    tick();
  });
  ```
- **Your own events**: `const bg = background(el, { preset })`, then `bg.field?.pulse({ element: saveButton })` on a save, a message, a route change. Guard with `?.`: `field` is null on the CPU fallback.
- **Live tuning**: `bg.update({ speed, palette, cursor })`, or set an effect's `params` (tween them with GSAP or Motion).
- **Scroll or state**: drive an effect param from your own listener; the field redraws when a param changes.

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
- **Symbols**: any Unicode the font has: `' ·•●'`, `' ░▒▓█'`, `' ⠁⠃⠇⡇⣇⣧⣷⣿'`, kana, arrows, box drawing. Named sets: `blocks`, `braille`, `kanji`, `dots`, `technical` and others in `CHARACTER_SETS`.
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
