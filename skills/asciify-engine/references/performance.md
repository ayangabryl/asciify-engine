# Performance guarantees

What `asciify-engine` promises a host page, measured budgets, and reproducible benchmark numbers. Verified by `npm run bench` (`scripts/benchmark-all.mjs`), `scripts/bundle-cost.mjs`, `tests/host-cost-browser.mjs`, and unit tests in the engine repository.

## Import and bundle (v5.4.0 verified)

- **No work at import.** Every one of the **19** entries (`asciify-engine`, `/backgrounds`, `/components`, `/react`, `/video`, `/canvas`, `/field`, `/core`, `/hover`, `/studio`, `/kit`, `/headless`, `/glyph-net`, `/model`, `/decode`, `/diagram`, `/terminal`, `/live`, `/mcp`) only defines code: no DOM, canvas, WebGL, observer, timer, frame or global is touched until you call something. Safe under SSR (Next.js, Remix, Astro) without a `window` guard on the import.
- **`sideEffects: false`, tree-shaken per component, and 5 heavy optional subsystems split on demand.** Five optional ESM chunks download only when a page actually activates them: `spatial-infer.js` (36.4 kB gz, depth/subject neural net), `blue-noise.js` (29.1 kB gz, 128×128 Void-and-Cluster + Radial FFT tile), `field-surface-shaders.js` (7.1 kB gz, Retina/luxury composite finishes), `photo-cues.js` (5.4 kB gz), and `look-effects.js` (4.0 kB gz, shader hovers/clicks).
- **Measured tree-shaken costs (Rollup + Terser):**
  - `dist/field.js`: **181.3 kB minified (62.0 kB gzip)** — down from 293.8 kB (136.7 kB gzip) in 5.1.36 (**-54.6% gzip**).
  - `fieldBackground` alone: **178.0 kB minified (64.3 kB gzip)** — down from 143.0 kB gzip (**-55.0%**).
  - `buttonLoading` / `odometer` / `statusOrb` alone: **65.5–65.9 kB gzip** — down from 144.3–144.7 kB gzip (**-54.5%**).
  - `ditherPatternSvg` alone (zero-WebGL): **2.8 kB minified (1.5 kB gzip)** — down from ~46 kB raw (**-95%**).
  - `dist/canvas.js` (multi-layer ASCII editor engine): **28.3 kB minified (10.7 kB gzip)**.
  - `dist/react.js` (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciify`): **4.8 kB minified (2.0 kB gzip)**.
  - `dist/mcp.js` (zero-dep MCP core): **75.1 kB minified (27.8 kB gzip)**.

## CPU, neural & editor throughput (`npm run bench`, Apple M4 Pro / Node 25)

- **Headless 1080p conversion**: `toAsciiGrid` shape mode runs in **4.31 ms** (232 FPS, 481 MP/s); tone mode in **3.00 ms** (334 FPS, 692 MP/s); 2-color sextant `toBlockGrid` in **16.70 ms** (60 FPS); `gridToAnsi` / `gridToSvg` / `gridToHtml` in **0.50 / 0.79 / 0.87 ms** (1,144–2,017 FPS).
- **ASCII editor engine (`/canvas`)**: `createAsciiCanvas(160, 60)` 3-layer composite takes **0.08 ms** (12,786 FPS); `diffAsciiGrids` minimal cell diff takes **0.15 ms** (6,536 FPS).
- **On-device neural models**: `autoTone` at 1080p takes **3.51 ms** (**3.2×** faster than 5.1.36); `inferSpatialField` (`64×64` SpatialUNetV2) takes **8.39 ms** (**2.95×** faster, 119 FPS); `glyphNet` (`640×360`, 100 cols) takes **73.50 ms** (**3.1×** faster); `toFoveatedAscii` takes **2.46 ms** (407 FPS).
- **OKLab & RGB dithering (`960×540`)**: Floyd-Steinberg RGB **20.97 ms** (**3.6×** faster), Jarvis RGB **34.26 ms** (**3.5×** faster), Bayer 8×8 RGB **12.47 ms** (80 FPS, **2.2×** faster), Floyd-Steinberg OKLab **35.19 ms** (**2.7×** faster).
- **Silk Veil content analysis (`160×100`)**: **19.10 ms** (**1.63×** faster via O(w·h) sliding-window box blur and `EXP_LUT` joint bilateral filter).

## Main thread

- **Mounting is spread out.** Kit fields mount when they come within half a viewport of the screen, at most one per frame however many a host starts in one task (a route change, a long list). Shader programs link with `KHR_parallel_shader_compile` where the browser has it.
- **Nothing runs when nothing changes.** A still field stops its frame loop. Fields off screen, in a hidden tab, in a `display: none` host or with zero size do not draw. Reduced motion settles every component on a still.
- **Ambient motion is capped.** Drift, scenes and self-animating components draw at most 60 frames a second on any screen (30 with two cores or less, 2 GB of memory or less, or Save-Data). The pointer's wake, lantern, trail, pulses and anything under the pointer keep the screen's full rate.
- **Live parameter updates never recompile GLSL.** Updating `hoverOptions`, `clickOptions`, or effect `.params` updates uniforms in place with zero shader recompilation.
- **Studio draws off the main thread.** `mountStudio` and `mountStudioMedia` draw in a dedicated worker on `OffscreenCanvas`; the page only posts pointer input and shows each finished frame (an `ImageBitmap`, no copy), so a first frame or a hover never blocks the page. A hover draws at the screen's full rate: workers take turns drawing frames (up to three for a small artwork, within 6 megapixels of frames in all), and Pointillism's dots are filled on the GPU. Output is pixel-identical to drawing on the page; Pointillism's GPU dots match within rounding. Where `OffscreenCanvas` 2D is missing, or a worker cannot start, the same renderer draws on the page at most 60 times a second, never taking more than half the main thread. `destroy()` terminates the workers.
- **A playing source never waits on the GPU.** A video uploads only when it has a new frame (`requestVideoFrameCallback`); a `live` canvas once a frame. Their levels and hover scope are read from the source's own mip chain on the GPU through a pixel buffer, a frame or two later, once a fence says the copy is done, so measuring never stalls the page. The hover's cost does not grow with its size: the fluid runs on a fixed grid and every cell reads it once. `node bench/perf.mjs` times frames at 1080p and 4K with 12, 4 and 1 px cells and the hover running.
- **Listeners are passive** where the event allows, and every listener, observer, frame, timer, object URL and context is released by `destroy()`, including after a hundred quick mount and destroy cycles.
- **No global CSS but scoped fallbacks.** The few components that inject styles use one `<style id="ascii-kit-…">` each, with every rule inside `:where()` (zero specificity). No console output in normal use.

## GPU and memory

- **One shared context, and at most two of a field's own.** Glyph fields on the page (kit components, page helpers and `mountGlyphField`) draw through one shared WebGL2 context and one frame loop, and each field's canvas receives its frame with a 2D copy. Programs compile once for the page and glyph atlases are shared per charset, font and size, so mounting a field creates no context and compiles nothing; 150 components on one page hold one context. From 4.33 (`context: 'auto'`, the default), a field of about 720p or more in device pixels, such as a hero or a full-page background, draws with a context of its own straight to its canvas, so it copies nothing a frame; at most two fields on a page do, and `context: 'shared'` or `'own'` decides it for a field. A field mounted with `worker: true` draws in a worker on an OffscreenCanvas of its own. A context the browser takes back is replaced, and every field draws again. The shared context is let go three seconds after the page's last field.
- **GPU memory budget: 256 MB per page.** The shared context counts what every field holds on the GPU: its render targets, its source texture with mipmaps, its wake and trail buffers, its canvas, the shared atlases and the shared drawing buffer. Past 256 MB, kit fields off screen are released to their posters, farthest first, and fields waiting to mount keep their posters until there is room; a field on screen is never released for memory. Atlases are shared per charset, font and size; up to eight that no field uses are kept for a remount and evicted oldest first (all of them while over budget). The shared drawing buffer shrinks when the largest field leaves. Fields mounted directly with `mountGlyphField` count toward the total but are never released by it: destroy them yourself.
- **Context budget.** `setFieldBudget(n)` (default 12) still limits fields that fall back to a context of their own: a canvas from another document, or one that already holds a WebGL context. Past it the field farthest off screen is released to its `poster`.
- **Page listeners don't grow.** One pointer listener (capture, on the window), one visibility, motion, colour-scheme and font listener, and one ResizeObserver serve every field, so mounting and releasing fields while scrolling adds and removes none.
- **Backing store capped.** Pixel ratio is at most 2 by default (`look.maxPixelRatio`), and one field's backing store at most about one 4K screen (8.3 million pixels): a full-bleed field on a 5K or 6K display keeps its cells and draws them at a lower ratio.
- **Slow frames degrade, not stall.** The shared context times its own frames on the GPU (`EXT_disjoint_timer_query_webgl2`, or the frame loop's gaps where it is missing) and lowers the render scale in steps, down to one device pixel per CSS pixel, before any frame is given up; it climbs back once there is headroom. Past that, about a second of frames slower than 24 fps stops a field's ambient motion; the pointer response keeps working.
- **Software WebGL counts as unsupported.** SwiftShader and llvmpipe report `isGlyphFieldSupported() === false` (pass `allowSoftware` to override), so components keep their HTML and poster instead of drawing every pixel on the CPU. Without WebGL2 the same fallback applies.

## What a host should still do

- Give heavy components a `poster`, so a released or unsupported field still shows its still.
- Call `destroy()` on unmount. In React, prefer `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, or `useAsciify` from `asciify-engine/react`, which handle StrictMode double-mounts and cleanup automatically.
- Keep `lazy` on (the default) for anything below the fold. `lazy: false` mounts at once wherever the element is.
