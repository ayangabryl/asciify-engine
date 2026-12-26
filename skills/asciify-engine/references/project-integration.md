# Live project integration, then export

Use this decision guide for an application that should keep its ASCII interactive.
A downloaded PNG is one output; it is not a substitute for a live component.

| Desired result | API | Motion/hover owner |
| --- | --- | --- |
| Drop-in React / Next.js hero, background, field, or kit hook | `/react` → `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent` | StrictMode & SSR safe; owns mount/update/cleanup and deterministic `frame`/`fps`/`time`/`seed` seeking. See [frameworks.md](frameworks.md). |
| Vue 3 / Nuxt 3 components, composables, or directives | `/vue` → `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `vAsciiBackground`, `vAsciify` | SSR-safe (optional `vue` peer dep); reactive prop/option diffing and cleanup on unmount. See [frameworks.md](frameworks.md). |
| Svelte 3/4/5 & SvelteKit actions | `/svelte` → `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction` | Zero runtime dependencies; native Svelte 5 runes & SSR compatible `{ update, destroy }` actions. See [frameworks.md](frameworks.md). |
| Angular 16–20 (Standalone/Signals/Zoneless/SSR) & Web Components | `/angular` → `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController`, `registerAsciifyElements()` (`<ascii-hero>`, `<ascii-background>`, `<ascii-field>`) | Runs outside `NgZone` (`runOutsideAngular`), auto-cleans via `DestroyRef`, and exports standard Custom Elements for Angular `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel & HTML. See [frameworks.md](frameworks.md). |
| Astro (`.astro` Zero-JS & View Transitions `<ClientRouter />`) | `/astro` → `astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`, `initAsciifyAstro`, `hydrateAsciifyAstro`, `onAstroPageLoad`, `mountAstroHero`, `mountAstroBackground`, `mountAstroField`, `mountAsciifyAstro`, `registerAsciifyElements`, `preloadBackground` | Zero dependencies & 100% SSR safe; auto-tears down on `astro:before-swap` (preserving `transition:persist`), rehydrates on `astro:page-load`, and mounts all 25 kit components safely across soft navigations. See [frameworks.md](frameworks.md). |
| SolidJS & SolidStart components, primitives, or directives | `/solid` → `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `createAsciifyComponent`, `use:asciiHero`/`asciiBackground`/`asciiField`/`asciify` | Fine-grained reactivity & SSR safe; cleans up automatically on owner disposal. See [frameworks.md](frameworks.md). |
| Standalone Web Components & zero-JS CDN (HTMX, Rails, Laravel, Lit, HTML) | `/elements` → `registerAsciifyElements()` (`<ascii-hero>`, `<ascii-background>`, `<ascii-field>`) or `/elements/auto` CDN script | Zero runtime dependencies; attribute changes sync live and `disconnectedCallback` frees GPU handles. See [frameworks.md](frameworks.md). |
| Deterministic Remotion, Hyperframes, Motion Canvas, scroll scrubbing, or FFmpeg video | `/video` → `enableVideoRenderMode`, `preloadBackground`, `preloadFieldShaders`, `bindScroll`, `createVideoBackground`, `createVideoField`, `renderVideoFrameSequence` | Deterministic clock (`renderFrameIndex(frame)` / `seek(seconds)`); zero `rAF` drift and SwiftShader/Lambda safe. See [video-frameworks.md](video-frameworks.md). |
| Per-cell generative art, Game of Life, audio visualizers, clocks, or ASCII games | `/live` → `mountCellProgram`, `evaluateCellFrame`, `LIVE_PRESETS` | Pure Canvas2D or headless Node; owns `rAF`, DPR, pointer grid coords, and deterministic `.step(dt)`. See [live.md](live.md). |
| Multi-layer ASCII drawing editor, box-drawing canvas, undo/redo, or frame timeline | `/canvas` → `createAsciiCanvas`, `createAsciiTimeline`, `diffAsciiGrids` | Zero-DOM pure data model with SVG/ANSI/JSON export and minimal cell diffs. |
| Curated GPU background (25 presets) or custom 5-mode shader/paint/simulation background | `/backgrounds` → `background()`, `mountBackground()`, `<asciify-background>`, `defineBackground()`, `defineHover()`, `defineClick()` | Owns WebGL2/CPU fallback loop, clear zones, 11 finishes, 23 GPU marks, 12 hovers, 8 clicks, and cleanup on `destroy()`. |
| Flagship UI, AI, reveal, optical, or zero-WebGL OKLab dither component | `/components` (or `/kit`) → `silkVeil`, `waveTransition`, `ditherImage`, `ditherPatternSvg`, `globe`, `voiceOrb`, `streamText`, `thinking`, `wordmark`, `odometer`, … | The component owns its loop, theme ink, posters, reduced motion, and fallback; call `destroy()` on unmount. See [components.md](components.md) & [applying-asciify.md](applying-asciify.md). |
| Full-bleed GPU glyph field, custom GLSL effects, `worker: true`, or live 3D canvas | `/field` → `mountGlyphField`, `<asciify-field>`, `defineFieldEffect` | The field owns its wake, 23 GPU marks, and drift. Keep a poster or fallback when WebGL2 is unavailable; see [glyph-field.md](glyph-field.md). |
| Image/video/GIF hero with HTML titles and text cutouts | `/core` media API + optional `/hover` | Disable core hover/motion when `/hover` owns them. |
| Art-style editor (51 styles, 19 OKLab dithers), saved look, backdrop, masks, PNG/MP4/GIF/SVG/text export | `/studio` → `mountStudio`, `exportStudio`, `exportStudioText`/`Svg`/`Html`/`Ansi` | Studio owns motion, hover and finishing. Do not stack `mountHover` on it. |
| Multiple media/text layers with independent styles, placement, blends and exports | `/studio` → `mountStudioProject` | One shared loop and budget; see [layered-projects.md](layered-projects.md). |
| Application-owned render loop | `/studio` → `createStudioRenderer` | Caller passes time, pointer input, invalidation and cleanup. |
| Headless pixels → ASCII / Unicode 16.0 Octants / SVG / PNG / GIF / FIGlet in Node or Edge | `/headless` + `/decode` | Zero DOM, deterministic across runtimes; see [headless.md](headless.md). |

Choose colors, fonts and sizes from the project's design tokens before writing settings; [design-matching.md](design-matching.md) maps the user's mood words to values.

## Small live component

```ts
import { mountStudio, normalizeStudioSettings, updateStudioSettings } from 'asciify-engine/studio';

const cancellation = new AbortController();
let settings = normalizeStudioSettings({
  style: 'ascii', cellSize: 6,
  ink: tokens.accent, backdrop: { mode: 'solid', color: tokens.background }, // from the project's design tokens
  hover: { effect: 'trail', radius: .45, strength: .55 },
});
const player = await mountStudio(canvas, '/portrait.jpg', {
  settings, width: 960, height: 540, maxDimension: 960,
  maxCells: 12000, signal: cancellation.signal,
});

// Add life to a still without changing the source or remounting.
settings = updateStudioSettings(settings, {motion: {type: 'sheen', speed: .7, amount: .6}});
player.update(settings);
// User controls:
player.pause(true);
player.pause(false);
// On unmount, including while setup is pending:
cancellation.abort();
player.destroy();
```

Keep the instance outside render-time state updates. React effects should abort
pending setup and destroy a late-resolving instance after unmount. Use a
ResizeObserver to call `resize`; avoid remounting on size or slider changes.
`mountStudio` owns the loaded media and its own reduced-motion/visibility handling.
Keep readable HTML content and an error state beside a decorative canvas.

## Export without disturbing live playback

Read [studio-workspace.md](studio-workspace.md#export-the-same-composition).
Snapshot settings, preview time, `player.motionTime`, `maxCells`, logical reference width
(`canvas.width / player.pixelRatio`), and aspect ratio before an asynchronous export.
Load a second `StudioMedia`, seek it for each exported frame, and always destroy it
in `finally`. PNG/JPEG accept `time` and `motionTime`; pass both from the mounted preview so speed edits do not change the exported phase. Animation exports start at time zero.
`exportStudio` returns a Blob; download it with an object URL and revoke that URL.

For a still with ambient motion, one complete cycle is `12 / motion.speed`
seconds. The 60-second export limit means a whole cycle needs speed ≥ 0.2.
Dither shimmer/drift and noise/glitch finishing have independent clocks; stacking
them with an ambient cycle does not guarantee that the combined result loops.
Source video must itself loop to produce a seamless video export.
Hover depends on live pointer input and is not baked into offline export.

A typed reusable helper, including live updates, settings import/export and PNG/
MP4 output, ships at `asciify-engine/examples/studio-composition.ts` in the package
files. Copy that source from the installed package; it is an example, not a public
JavaScript export. Choose source URLs and style settings for the host project.

## Evidence to gather

- Verify a recognizable source, small/large cells, source/accent/gray colors,
  a hover, a still motion and the requested finishing combination.
- Check pause, hidden/offscreen suspension, remount cleanup, and reduced motion.
- Use `studioGrid` for actual density. Settings may request a finer grid than the
  current budget permits; show that explicitly.
- `onFrame(time, costMs)` measures synchronous rendering cost. It does not measure
  GPU completion or displayed FPS. Measure frame pacing in a browser on the target
  device before publishing a performance claim.
- Export a selected still and an entire animation. Compare framing, density,
  colors, transparency and the loop boundary with the preview.
- If browser inspection is unavailable, report code/unit/build evidence separately
  and leave visual, GPU and device-performance claims unverified.
