# Asciify components

Ready-made optical, photographic, shader, typography, and AI components drawn in characters on the GPU (`asciify-engine` v5.7.0). Each entry below includes the exact prompt a person pastes into Claude, Cursor, or Codex alongside the canonical v5 implementation. See every component running live at https://asciify.org/components.

Every component imports from `asciify-engine/components` or `asciify-engine/backgrounds` (with full backward-compatible re-exports on `asciify-engine/kit`) and shares canonical `hover:` / `click:` interaction options and unified `PALETTES`. See [the kit reference](kit.md) for every option and method. Each component:

- mounts its own `aria-hidden` canvas over or inside your element while keeping real HTML text, links, and controls accessible;
- follows light and dark themes automatically (`ink` accepts any CSS custom property or hex color);
- respects `prefers-reduced-motion` with a calm settled frame and pauses automatically off screen;
- falls back cleanly without WebGL2 and frees all GPU resources on `destroy()`.

Build components in the host project's own framework, tokens, and lifecycle. In React, prefer drop-in `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, or `useAsciify()` from `asciify-engine/react`, or mount inside `useEffect` and return `() => handle.destroy()`. For custom hovers, click physics, or bespoke shaders beyond these presets, see [Advanced: raw field](#advanced-raw-field) at the end of this file.

## Install via shadcn Registry (React + Tailwind — All 27 Items)

All **27** ready-to-customize React components (100% coverage of all **25** flagship catalog components + **2** dither utilities) are hosted as a standard shadcn registry (`https://asciify.org/r/registry.json`, namespace `@asciify`):

```sh
npx shadcn@latest add https://asciify.org/r/ascii-hero.json
npx shadcn@latest add https://asciify.org/r/silk-veil.json
# Or after adding "@asciify": "https://asciify.org/r/{name}.json" to components.json:
npx shadcn@latest add @asciify/dual-reality
```

Available registry items (`https://asciify.org/r/<name>.json` or `@asciify/<name>`, **27** total):

| Registry item | Install command | Purpose |
| --- | --- | --- |
| `ascii-hero` | `npx shadcn@latest add https://asciify.org/r/ascii-hero.json` | Turnkey `<AsciiHero>` section with all 25 GPU backgrounds, 11 finishes, 23 GPU marks, 12 hovers, 8 clicks, `autoClear`, and deterministic Remotion `frame`/`fps` |
| `dither-gradient` | `npx shadcn@latest add https://asciify.org/r/dither-gradient.json` | 64-level Bayer 8×8 ambient dither glow panel |
| `dither-image` | `npx shadcn@latest add https://asciify.org/r/dither-image.json` | Dual-mode GPU mark & zero-WebGL 19-engine OKLab photo dithering |
| `dither-pattern` | `npx shadcn@latest add https://asciify.org/r/dither-pattern.json` | Zero-WebGL pure SVG/CSS tileable dither background (SSR-safe) |
| `dither-studio` | `npx shadcn@latest add https://asciify.org/r/dither-studio.json` | 19-algorithm photographic OKLab dither canvas |
| `asciify-background` | `npx shadcn@latest add https://asciify.org/r/asciify-background.json` | Full-bleed interactive WebGL2/CPU background with clear zones & deterministic Remotion `frame`/`fps` |
| `wave-transition` | `npx shadcn@latest add https://asciify.org/r/wave-transition.json` | Zero-shift optical wave view/slide transition |
| `wrapped-field` | `npx shadcn@latest add https://asciify.org/r/wrapped-field.json` | Audio/BPM-reactive editorial shader plate across all 11 finishes |
| `asciify-globe` | `npx shadcn@latest add https://asciify.org/r/asciify-globe.json` | Interactive 3D dotted/ASCII/optical globe with markers & arcs |
| `silk-veil` | `npx shadcn@latest add https://asciify.org/r/silk-veil.json` | Content-aware 3D depth-mask image generation & portrait reveal veil |
| `voice-orb` | `npx shadcn@latest add https://asciify.org/r/voice-orb.json` | Self-contained WebGL2 AI voice orb (3D geodesic sculptures & shader spheres) with mic/audio reactivity |
| `text-decode` | `npx shadcn@latest add https://asciify.org/r/text-decode.json` | Kinetic headline decode through optical glyphs or multi-script alphabets with hover/scroll triggers |
| `ascii-wordmark` | `npx shadcn@latest add https://asciify.org/r/ascii-wordmark.json` | Background-respecting reactive glyph wordmark with transparent WebGL2 canvas & stroke-area hovers |
| `ascii-compare` | `npx shadcn@latest add https://asciify.org/r/ascii-compare.json` | Draggable before/after photo-to-ASCII comparison lens with keyboard navigation |
| `spatial-relight` | `npx shadcn@latest add https://asciify.org/r/spatial-relight.json` | On-device 3D depth parallax & cursor relighting from any 2D photo via `SpatialUNetV2` |
| `luxury-field` | `npx shadcn@latest add https://asciify.org/r/luxury-field.json` | Single-pass physically-based Liquid Mercury, Prismatic Glass, 24K Gold Foil & Kinetic Silk surface |
| `glyph-odometer` | `npx shadcn@latest add https://asciify.org/r/glyph-odometer.json` | Live metric counter rolling changed digits through optical character frames into tabular numerals |
| `stream-text` | `npx shadcn@latest add https://asciify.org/r/stream-text.json` | Streaming AI token renderer with phototypeset ink/shutter/decode wavefronts & zero layout shift |
| `dual-reality` | `npx shadcn@latest add https://asciify.org/r/dual-reality.json` | Single dual-polarity optical artwork revealing different images on Light vs Dark surfaces |
| `variable-copy` | `npx shadcn@latest add https://asciify.org/r/variable-copy.json` | Selectable variable-font manifesto prose whose per-letter weight sculpts any photograph |
| `morph-hero` | `npx shadcn@latest add https://asciify.org/r/morph-hero.json` | Live GPU glyph morph transitions across images, portraits, or 3D renders |
| `image-accordion` | `npx shadcn@latest add https://asciify.org/r/image-accordion.json` | Editorial multi-panel accordion with live ASCII closed strips and sharp photography open panels |
| `ascii-video` | `npx shadcn@latest add https://asciify.org/r/ascii-video.json` | 60fps GPU video-to-ASCII player with optical flowLock stability and transport controls |
| `ascii-dropzone` | `npx shadcn@latest add https://asciify.org/r/ascii-dropzone.json` | Interactive PNG/JPEG/WebP/HEIC photo dropzone with ASCII/Photo preview toggle |
| `ascii-disintegrate` | `npx shadcn@latest add https://asciify.org/r/ascii-disintegrate.json` | Shatters a card, row, or photo into drifting GPU glyphs and collapses cleanly |
| `ascii-chart` | `npx shadcn@latest add https://asciify.org/r/ascii-chart.json` | Interactive whole-cell character bar chart with pointer & keyboard scrubbing |
| `ai-thinking` | `npx shadcn@latest add https://asciify.org/r/ai-thinking.json` | Desktop Agent-IDE reasoning surface with edge-feathered optical field, shimmer & thought whispers |

## ascii-hero: ASCII & Shader Hero (React + shadcn)
Category: Shaders

Prompt:
“Build a turnkey React / Next.js hero section with Asciify `<AsciiHero>` (or `npx shadcn@latest add https://asciify.org/r/ascii-hero.json`): any of the 25 curated GPU backgrounds across all 11 optical finishes and 23 GPU marks (including true 2×4 GPU `braille` & `octant`), automatic headline `autoClear` protection, and deterministic `frame`/`fps` support for Remotion.”

```tsx
'use client';
import { AsciiHero } from 'asciify-engine/react';

export function LandingHero() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}
    >
      <h1>Living type behind every pixel.</h1>
    </AsciiHero>
  );
}
```

## silk-veil: Silk Veil
Category: Reveals

Prompt:
“Wrap [our generated or featured image] with Asciify Silk Veil: a photo-adaptive WebGL2 3D depth relighting wave (`variant: 'lumen'`) that detects each photo's real light source, depth planes, and pixel surface normals, sweeping perspective-warped optical micro-dots, ASCII, Braille, Kanji, or Bayer 8×8 shimmer with a blurred ambient color halo, 4-edge feathering, and 3D perspective float. Include a switch to 3D organza cloth (`variant: 'cloth'`) and Replay.”

```ts
import { silkVeil } from 'asciify-engine/components';

const veil = silkVeil(stageEl, {
  variant: 'lumen',    // 'lumen' (WebGL2 depth relighting wave) | 'cloth' (3D organza folds)
  mode: 'dots',        // 'dots' | 'ascii' | 'braille' | 'blocks' | 'dither'
  charset: 'kanji',    // optional: any CHARACTER_SETS key or custom string for 'ascii' mode
  state: 'generating',
  contentAware: true,
  ambientBleed: true,
  feather: true,
  float: true,
  hover: 'wake',
  click: 'ripple',
});

replayButton.onclick = () => veil.replay(2400).then(() => veil.setState('refining'));
```

## wave-transition: Optical Wave Transition
Category: Reveals

Prompt:
“Add an Asciify Optical Wave Transition between [our two views or slides]: on click, sweep a continuous WebGL2 Snell-refracted wave across the real DOM, crystallizing the boundary into Retina ASCII glyphs, Bayer 8x8 dither, or halftone dots with zero layout shift.”

```ts
import { waveTransition } from 'asciify-engine/components';

const wave = waveTransition(panelEl, {
  direction: 'horizontal',
  mark: 'ascii',
  palette: 'ink',
  cellSize: 8,
  duration: 920,
  refraction: 0.82,
});

triggerButton.onclick = () => wave.swap(() => toggleSlide(), { direction: 'radial', origin: triggerButton });
```

## wrapped-field: Editorial Audio Shaders
Category: Shaders

Prompt:
“Mount an Asciify editorial shader behind [our hero or audio card]: switch between Topographic, Ribbon, and Zine compositions in smooth Gradient, 35mm Risograph Film Grain, Hybrid, Bayer 8x8, Halftone, full-color Chars, or transparent Plain Asciify across any character set (`standard`, `kanji`, `katakana`, `braille`, `blocks`, `geometric`), with multi-stop editorial shader palettes (`wrapped-hyper`, `wrapped-sunset`, `wrapped-cyan`, `wrapped-aura`, `wrapped-acid`, `wrapped-solar`, `aurora`, `cyanotype`, `riso-vermilion`, `phosphor`) synced live to an `<audio>` track's Web Audio FFT.”

```ts
import { wrappedField } from 'asciify-engine/backgrounds';

const fx = wrappedField(stageEl, {
  style: 'ribbon',
  finish: 'mercury',     // 'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'
  charset: 'kanji',      // any of 31 CHARACTER_SETS or custom string
  palette: 'wrapped-hyper',
  audio: audioEl,
  reactivity: 0.9,
});

stageEl.onclick = () => fx.pulse(0.5, 0.5);
```

## ascii-compare: Photo to ASCII Lens
Category: Media

Prompt:
“Add an interactive Asciify photo-to-ASCII comparison lens on [this image]: a draggable vertical split comparing the original photograph on the left with shape-matched GPU ASCII characters on the right, with keyboard arrow support.”

```ts
import { compare } from 'asciify-engine/components';

const cmp = compare(frameEl, {
  image: photoEl,
  position: 54,
  onChange: pct => { splitLabel.textContent = `${Math.round(pct)}%`; },
});
```

## dither-image: Editorial Print Dither
Category: Media

Prompt:
“Render [this editorial portrait] with Asciify ditherImage: crisp two-tone archival ink supporting live switching across GPU marks (Bayer 8×8, Void-and-Cluster blue noise, halftone dots, 45° engraving) OR zero-WebGL 19-algorithm perceptual OKLab dithering (`floyd-steinberg`, `atkinson`, `riemersma`, `blue-noise`, `bayer2`–`bayer16`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`, `noise`).”

```ts
import { ditherImage } from 'asciify-engine/components';

// 1. Default WebGL2 GPU mark mode (shared context, 60fps reveals)
const print = ditherImage(figureEl, {
  mark: 'bayer',         // 'bayer' | 'blue-noise' | 'dither' | 'dot' | 'engraving' | 'stipple'
  cellSize: 4,
  tones: ['#0b0c10', '#f3eee4'],
  focus: { x: 0.5, y: 0.34 },
});

// 2. Zero-WebGL 19-algorithm perceptual OKLab Canvas2D mode (set `algorithm`)
const okPrint = ditherImage(figureEl, {
  algorithm: 'atkinson', // any of all 19 DITHER_ALGORITHMS (floyd-steinberg, atkinson, riemersma, blue-noise, bayer2-16...)
  palette: 'risograph',  // unified PALETTES (single source of truth), SHADER_PALETTES, legacy Studio aliases (`asciify-gold`, `riso-duo`, `paper-dark`, `pastel-dark`), 'original', or custom hex array
  colorSpace: 'oklab',   // 'oklab' (default) | 'rgb' | 'luminance'
  linear: true,          // IEC 61966-2-1 linear light
  serpentine: true,      // alternating scan direction for error diffusion
  scale: 2,              // CSS px per dither pixel
  amount: 1,
  threshold: 0.5,
});

modePicker.onchange = () => { okPrint.update({ algorithm: modePicker.value as 'atkinson' | 'floyd-steinberg' | 'riemersma' | 'blue-noise' | 'bayer8' }); okPrint.replay(); };
```

See [dither.md](dither.md) for all 19 OKLab dither engines, Studio CPU↔GPU parity, and zero-WebGL SVG/CSS tiles (`ditherPatternSvg`).

## ascii-globe: 3D Interactive Ripple & Country Globe
Category: Media

Prompt:
“Add an interactive Asciify 3D globe with 0.333° Natural Earth 1:50m continents, 200 selectable countries with exact border flood highlights, 3D geodesic ripple shockwaves on click/hover/arrival, spring drop-in pins, optional curved country dial (`layout: 'dome'`, `dial: true`), 2-axis drag momentum, great-circle arcs, and live mode switching across 1-bit Dots, Liquid Mercury, Prismatic Glass, 24K Gold Foil, Kinetic Silk, ASCII, and Braille.”

```ts
import { globe } from 'asciify-engine/components';

// 1. Monumental Dome Country Switcher with curved radial dial, exact border highlight & 3D geodesic ripple
const switcher = globe(stageEl, {
  layout: 'dome',        // 'full' | 'dome'
  dial: true,            // 200 A-Z countries on a curved rim dial (wheel, click, arrows, type-to-jump)
  country: 'US',         // highlight any ISO alpha-2 code or country name
  accent: '#f26522',     // country border flood, drop pin & shockwave crest colour
  ripple: true,          // click anywhere or focus to launch 3D geodesic dot shockwaves
  hover: 'lift',         // 'lift' | 'glow' | 'ripple' | false
  selectOnClick: true,   // click any country directly on the globe
  label: 'Interactive 3D country globe',
});

// 2. Global Network / Optical Modes (Dots, Mercury, Prism, Foil, Silk, ASCII, Braille)
const network = globe(networkEl, {
  mode: 'dots',          // 'dots' | 'mercury' | 'prism' | 'foil' | 'silk' | 'ascii' | 'braille' | 'halftone'
  accent: '#78b7ff',
  markers: [
    { lat: 37.8, lon: -122.4, label: 'San Francisco' },
    { lat: 51.5, lon: -0.1, label: 'London' },
    { lat: 35.7, lon: 139.7, label: 'Tokyo' },
  ],
  arcs: [
    { from: { lat: 37.8, lon: -122.4 }, to: { lat: 51.5, lon: -0.1 } },
    { from: { lat: 51.5, lon: -0.1 }, to: { lat: 35.7, lon: 139.7 } },
  ],
});

switcher.selectCountry('JP');        // glides to Japan, drops pin, floods borders & ripples planet
network.ripple(35.7, 139.7);         // imperative 3D geodesic shockwave at any (lat, lon)
network.setMode('mercury');          // switch live across all 8 render modes
```

## spatial-relight: Photo 3D Relight
Category: Media

Prompt:
“Turn [any flat 2D photograph] into a live 3D relightable spatial scene using Asciify spatialRelight: our 3.1 KB on-device depth, surface normal, and subject-segmentation network (distilled from Depth Anything V2 + SAM 2.1) runs in ~2 ms with zero server calls, adding cursor/gyroscope 3D parallax, directional key lighting, and optional ASCII or Braille depth finishes.”

```ts
import { spatialRelight } from 'asciify-engine/components';

const scene = spatialRelight(frameEl, {
  image: photoEl,
  mark: 'dots',        // 'none' | 'dots' | 'ascii' | 'engraving'
  parallax: 0.58,
  light: 1.0,
  rim: 0.72,
});
```

## luxury-field: Luxury Optical Field
Category: Shaders

Prompt:
“Render [any custom photo or live video] through Asciify’s single-pass 0.2 ms physically-based optical typography shaders: switch live between Liquid Mercury chrome, Prismatic Crystal Glass with Cauchy dispersion, 24K Gold Foil letterpress, and Kinetic Silk contour streamlines.”

```ts
import { luxuryField } from 'asciify-engine/components';

const surface = luxuryField(stageEl, {
  source: photoOrVideo,
  material: 'mercury', // 'mercury' | 'prism' | 'foil' | 'silk'
  cellSize: 9,
  intensity: 1.2,
  interactive: true,
});
```

## dual-reality: Dual-Reality Light/Dark PNG
Category: Media

Prompt:
“Compile two completely different images into ONE single transparent PNG using Asciify dualRealityField: light surfaces reveal Image A while dark surfaces reveal Image B (with zero CSS or JS required on the exported PNG — works on GitHub READMEs, Slack, Discord, and light/dark themes), with live Split, Light, Dark, and Transparent PNG checkerboard proof modes.”

```ts
import { dualRealityField } from 'asciify-engine/components';

const illusion = dualRealityField(stageEl, {
  lightSource: portraitUrl,
  darkSource: dancerUrl,
  style: 'optical',       // 'optical' | 'ascii'
  backdropMode: 'split',  // 'split' | 'light' | 'dark' | 'checker'
});

const dataUrl = illusion.exportPng();
```

## variable-copy: Readable Copy Portrait
Category: Typography

Prompt:
“Sculpt [any portrait or product photograph] out of our own readable brand copy using Asciify variableCopyField: every character modulates variable-font stroke weight (200–900) to form the image while staying real selectable text, with one-click standalone HTML and PNG export.”

```ts
import { variableCopyField } from 'asciify-engine/components';

const portrait = variableCopyField(stageEl, {
  source: photoUrl,
  text: 'EVERY LETTER CARRIES WEIGHT. REAL SELECTABLE TYPOGRAPHY SCULPTED INTO FORM. ',
  color: true,
  cols: 108,
});

const standaloneHtml = portrait.exportHtml();
```

## hero-background: Interactive Hero Canvas
Category: Shaders

Prompt:
“Put a live Asciify WebGL2 background behind [our hero section] using any of the 25 curated presets (`shaderArcs`, `topographic`, `ribbon`, `zine`, `halo`, `caustics`, …) with unified `finish`, `hover`, `click`, and `palette`. Keep a clear zone around the headline, answer pointer movement, and fire a shockwave on button click.”

```ts
import { background, topographic } from 'asciify-engine/backgrounds';

const bg = background(heroSection, topographic, {
  finish: 'hybrid',      // any of 11 finishes: plain | ascii | hybrid | grain | gradient | bayer | halftone | mercury | prism | foil | silk
  palette: 'cobalt',     // 21 unified PALETTES, 21 SHADER_PALETTES (incl. sky-cobalt + 4 WCAG AAA), 29 STUDIO_PALETTES, CSS token, or custom stops
  hover: 'liquid-glass', // any of 12 built-in hovers or defineHover()
  click: 'gold-bloom',   // any of 8 built-in clicks or defineClick()
  clear: heroText,
});

ctaButton.onclick = () => bg.field?.pulse({ element: ctaButton, strength: 1.4 });
```

In React, use `<AsciiHero preset="topographic" finish="hybrid" palette="cobalt" hover="liquid-glass" click="gold-bloom" autoClear>` or `<AsciiBackground>` from `asciify-engine/react`.

## morph-hero: Sculptural 3D Morph
Category: Shaders

Prompt:
“Build a sculptural Asciify hero that continuously morphs ray-marched 3D geometric forms (Lattice, Armillary, Menger) in fine hatched GPU lines behind clean architectural typography with a scene dock.”

```ts
import { morphField } from 'asciify-engine/components';

const hero = morphField(heroEl, {
  sources: [latticeScene, armillaryScene, mengerScene],
  ink: '#edeae2',
  hold: 3400,
  look: { cellSize: 4.5, lineWeight: 0.92, contrast: 1.48 },
});

sceneButtons.forEach((btn, i) => { btn.onclick = () => hero.go(i); });
```

## dither-glow: Bayer Dither Gradient
Category: Shaders

Prompt:
“Create an atmospheric Asciify 64-level Bayer 8x8 dithered gradient panel behind [our launch card] with dual radial light sources that follow the cursor smoothly and adapt cleanly to light and dark themes.”

```ts
import { ditherGradient, DITHER_RAMPS } from 'asciify-engine/components';

const glow = ditherGradient(panelEl, {
  colors: [...DITHER_RAMPS.dark],
  lights: [
    { x: 0.5, y: 1.04, radius: 0.52, aspect: 0.5 },
    { x: 0.08, y: -0.08, radius: 0.3, strength: 0.3 },
  ],
});
```

## image-accordion: Editorial Photo Accordion
Category: Media

Prompt:
“Build an Asciify editorial photo accordion: vertical gallery panels rendered in shape-matched ASCII when collapsed that expand cleanly into full-color photography on hover or click.”

```ts
import { accordion } from 'asciify-engine/components';

const gallery = accordion(containerEl, {
  images: [
    { src: '/images/panel-1.webp', alt: 'Architectural arch' },
    { src: '/images/panel-2.webp', alt: 'Botanical study' },
    { src: '/images/panel-3.webp', alt: 'Sculpted marble' },
  ],
});
```

## video: Live ASCII Video
Category: Media

Prompt:
“Play [our hero video clip] live in high-contrast GPU ASCII characters on an obsidian cinema frame with a minimal play/pause bar and automatic off-screen pause.”

```ts
import { asciiVideo } from 'asciify-engine/components';

const player = asciiVideo(stageEl, {
  src: '/videos/clip.mp4',
  ink: '#f3efe6',
  label: 'Opening film loop rendered in characters',
  look: { cellSize: 4, contrast: 1.32 },
});

toggleButton.onclick = () => player.toggle();
```

## ascii-dropzone: Live Photo Dropzone
Category: Media

Prompt:
“Add a drag-and-drop Asciify photo dropzone supporting PNG, JPG, WebP, and iPhone HEIC photos: animate Asciify's character ring and radial develop reveal on upload, and let the user toggle between live GPU ASCII output (with PNG export) or a clean un-asciified Original photo preview.”

```ts
import { dropzone } from 'asciify-engine/components';

const dz = dropzone(zoneEl, {
  preview: 'ascii', // or 'photo' for sharp un-asciified original image previews
  prepareFile: normalizeHeicIfNeeded,
  onState: (state, file) => { statusEl.textContent = state === 'done' ? file : 'Drop PNG, JPG, WebP, or HEIC'; },
});

modeToggle.onclick = () => dz.setPreview(dz.preview === 'ascii' ? 'photo' : 'ascii');
downloadButton.onclick = () => dz.download();
```

## ascii-disintegrate: Disintegrate to Glyphs
Category: Reveals

Prompt:
“Make [this gallery card] disintegrate into velocity-drifting ASCII characters when clicked, then restore smoothly on demand without shifting surrounding layout.”

```ts
import { disintegrate } from 'asciify-engine/components';

dismissButton.onclick = async () => {
  await disintegrate(cardEl, { duration: 1050, collapse: false });
};
```

## text-decode: Kinetic Text Decode
Category: Typography

Prompt:
“Animate [our hero display headline] with Asciify text decode: characters sweep left-to-right through razor-sharp monospace optical glyphs before locking into crisp display typography, with hover replay.”

```ts
import { decode } from 'asciify-engine/components';

const title = decode(headlineEl, {
  scramble: ['01·:+*#%', '░▒▓█▄▀', '⠁⠃⠇⡇⣇⣧⣷⣿'],
  duration: 920,
  replayOnHover: true,
});

replayButton.onclick = () => title.replay();
```

## wordmark: Reactive Wordmark
Category: Typography

Prompt:
“Render [our monumental brand wordmark] as a background-respecting reactive footer or hero glyph wordmark whose canvas stays 100% transparent over our light or dark page surface while fluid or trail hovers react strictly inside the letterform font strokes.”

```ts
import { wordmark } from 'asciify-engine/components';

await document.fonts?.load('600 100px "Fraunces", Georgia, serif', 'asciify');
const mark = wordmark(footerMarkEl, {
  text: 'asciify',
  font: '"Fraunces", Georgia, serif',
  fontWeight: 600,
  // Transparent WebGL2 canvas respects your footer background; ink tracks light & dark themes:
  ink: { light: '#141413', dark: '#f4f3ef' },
  // Hover disturbs ONLY the rendered font glyph area, leaving empty footer space untouched:
  look: { cellSize: 6, hover: 'fluid' },
});
```

## ascii-chart: Character Block Chart
Category: Typography

Prompt:
“Build an editorial Asciify block chart displaying [our weekly metrics] in hairline vertical character columns with interactive column hover readouts and a 7d/30d range toggle.”

```ts
import { blockChart } from 'asciify-engine/components';

const chart = blockChart(plotEl, {
  values: [34, 42, 38, 56, 49, 64, 58, 72, 68, 84, 79, 92],
  labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12'],
  onHover: idx => { readoutEl.textContent = idx === null ? '92 peak' : `W${idx + 1}`; },
});
```

## glyph-odometer: Glyph Odometer
Category: Typography

Prompt:
“Display [our live counter or launch metric] with an Asciify glyph odometer that rolls each digit through character frames before locking cleanly into tabular numerals.”

```ts
import { odometer } from 'asciify-engine/components';

const counter = odometer(metricEl, { value: 4820 });
stepButton.onclick = () => counter.set(counter.value + 145);
```

## voice-field: Voice & Audio Orb
Category: AI Surfaces

Prompt:
“Add a self-contained Asciify WebGL2 voice orb for [our AI assistant]: choose between 3D Fibonacci geodesic point-cloud sculptures (`moon`, `ripple`, `drape`) and liquid shader spheres (`silk`, `topographic`, `ribbon`, `zine`) in Dots, Braille, ASCII, or Silk with Monochrome or multi-stop shader palettes, full 6-state voice feedback (`idle`, `listening`, `thinking`, `speaking`, `done`, `error`), and live microphone or `<audio>` reactivity.”

```ts
import { voiceOrb } from 'asciify-engine/components';

const orb = voiceOrb(stageEl, {
  style: 'moon',      // 'moon' | 'ripple' | 'drape' | 'silk' | 'topographic' | 'ribbon' | 'zine'
  mode: 'dots',       // 'dots' | 'braille' | 'ascii' | 'silk'
  palette: 'mono',    // 'mono' | 'aurora' | 'wrapped-solar' | 'wrapped-acid' | 'ember' | ...
});

micButton.onclick = async () => { await orb.mic(); };
```

## stream-text: AI Token Stream
Category: AI Surfaces

Prompt:
“Render [our agent editor streaming output] with Asciify streamText using `transition: 'ink'` (or `'shutter'` / `'decode'`) and `inlineCode: true` so incoming tokens materialize natively through a luminous phototypeset optical wavefront and precision laser beam caret with zero gibberish or layout shift.”

```ts
import { streamText } from 'asciify-engine/components';

const stream = streamText(outputEl, {
  transition: 'ink', // 'ink' | 'shutter' | 'decode'
  inlineCode: true,
  headColor: '#ffffff',
  caret: true,
});
for await (const token of tokenStream()) stream.write(token);
await stream.done();
```

## thinking: AI Reasoning Pulse
Category: AI Surfaces

Prompt:
“Add an Asciify agent-IDE reasoning surface using `thinking()` with a full-width edge-feathered HiDPI optical reasoning field (`indicator`, style: `'pulse' | 'matrix' | 'spectrum' | 'scan'`), native specular shimmer on the status label, and live cross-fading thought whispers (`thought`) before streaming the final answer.”

```ts
import { thinking } from 'asciify-engine/components';

const reply = thinking(answerEl, {
  label: statusLabelEl,
  indicator: opticalFieldEl,
  thought: whisperEl,
  style: 'pulse', // 'pulse' | 'matrix' | 'spectrum' | 'scan'
  shimmer: true,
  labels: { thinking: 'Reasoning', done: s => `Thought for ${s}s` },
});

reply.thought('Checking zero-copy HMAC verification path in verify.rs…');
await reply.stream('Switched verification to ring::hmac. Edge latency dropped to 0.38 ms.');
```

## Advanced: raw field

When you want a bespoke hover, custom click ripple, or procedural shader beyond the built-in components, compose `mountGlyphField` and `defineFieldEffect` from `asciify-engine/field` or `defineBackground` from `asciify-engine/backgrounds`:

```ts
import { defineFieldEffect, mountGlyphField } from 'asciify-engine/field';

const silkShear = defineFieldEffect({
  name: 'silkShear',
  animate: true,
  params: { vx: 0, vy: 0, speed: 0 },
  displace: 'vec2 d = normalize(vec2(params.vx, params.vy)); at -= d * params.speed * .028;',
});

const field = mountGlyphField(canvas, {
  source: '/images/subject.webp',
  sample: 'shape',
  cellSize: 5,
  effects: [silkShear],
});
```

Every `defineFieldEffect` runs inside Asciify's shared WebGL2 pipeline with automatic HiDPI sizing, shape-matched character atlases, and clean disposal via `field.destroy()`.
