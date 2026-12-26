# Backgrounds Index (`asciify-engine/backgrounds` v5.7.0)

Fast, focused index of all **25** curated WebGL2 backgrounds, **11** unified finishes, **23** GPU cell marks, **12** hovers, **8** clicks, **21** `SHADER_PALETTES`, custom 5-mode `defineBackground`, and one-line framework imports. For deep per-component options, see [kit.md](kit.md#backgrounds) and [make-your-own.md](make-your-own.md).

## All 25 Curated Backgrounds

Every preset runs on WebGL2 with automatic 2D CPU fallback, off-screen pausing, `prefers-reduced-motion` stills, scroll-tracked `clear` headline zones, `audio` / `{ bpm }` sync, deterministic `frame`/`fps`/`time`/`seed` video clocks, and ALL **11** unified finishes equally:

### Shaders (7)

| Preset ID | Name | Default Finish | Default Palette | Default Hover | Summary |
| --- | --- | --- | --- | --- | --- |
| `shaderArcs` | Thermal Arcs | `grain` | `thermal-violet` | `ripple` | Mirrored false-color thermal ripples over 35mm film grain. |
| `shaderThermal` | Thermal Ribbons | `grain` | `thermal-lime` | `ripple` | Diagonal false-color thermal ribbons across calm matte grain. |
| `shaderPrism` | Thermal Prism | `grain` | `thermal-prism` | `ripple` | Curved full-spectrum thermal crescents in analog film grain. |
| `shaderRibbon` | Shader Ribbon | `hybrid` | `wrapped-acid` | `fluid` | Liquid multi-stop ribbons etched in ASCII, Kanji, Braille, or grain. |
| `shaderGrain` | Film Grain | `grain` | `riso-vermilion` | `fluid` | Tactile 35mm analog film grain over sweeping shader folds. |
| `shaderTopo` | Shader Topo | `ascii` | `wrapped-solar` | `fluid` | Full-color seismic contours rendered in any Asciify character set. |
| `shaderZine` | Shader Zine | `halftone` | `aurora` | `ripple` | Kinetic orbital shader plates in halftone, Bayer dither, or glyphs. |

### Atmospheric (8)

| Preset ID | Name | Default Hover | Summary |
| --- | --- | --- | --- |
| `halo` | Halo | `lantern` | Seamless 360° luminous corona framed around your headline. |
| `swell` | Swell | `trail` | Dots or characters breathing in slow ocean swells. |
| `drift` | Drift | `trail` | Quiet drifting field that parts cleanly around page content. |
| `caustics` | Caustics | `fluid` | Refracted light filaments rippling across moving water. |
| `contour` | Contour | `trail` | Architectural survey contour lines drifting across the canvas. |
| `mesh` | Mesh | `fluid` | Smooth multi-lobe gradient mesh in characters or any unified finish. |
| `constellation` | Constellation | `lantern` | Linked drifting nodes and delicate filaments on dark or light. |
| `cascade` | Cascade | `trail` | Vertical rain streaks layered in three depth planes. |

### Editorial (5)

| Preset ID | Name | Default Hover | Summary |
| --- | --- | --- | --- |
| `topographic` | Topographic | `fluid` | Domain-warped elevation contours that bend with your cursor. |
| `ribbon` | Ribbon | `fluid` | Sweeping liquid folds rendered in any character set or unified finish. |
| `zine` | Zine | `ripple` | 45° halftone moiré orbitals in dots, Bayer, grain, or glyphs. |
| `interference` | Interference | `ripple` | Two overlapping wave grids generating kinetic moiré bands. |
| `wordField` | Field (`field`) | `trail` | Your own words and brand text rendered across a live GPU field. |

### Simulation (5)

| Preset ID | Name | Default Hover | Summary |
| --- | --- | --- | --- |
| `fluid` | Fluid | `fluid` | Navier-Stokes liquid folds behind your cursor across all 11 finishes. |
| `ripple` | Ripple | `ripple` | Concentric interference rings radiating from your pointer. |
| `estuary` | Estuary | `fluid` | Advected currents of letters illuminated by pointer flow. |
| `capillary` | Capillary | `trail` | Branching organic veins that light up where you touch. |
| `shockwave` | Shockwave | `trail` | Wind streaks steered by the cursor; clicks send expanding rings. |

## Unified Surface Finishes (11)

- **Core & Print (7)**: `plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`
- **Luxury Optical PBR (4)**: `mercury` (chrome), `prism` (refractive glass), `foil` (24K gold emboss), `silk` (anisotropic satin)

## GPU Cell Marks (23), Hovers (12) & Clicks (8)

- **23 GPU Marks (`mark:`)**: `glyph`, `dot`, `pixel`, `mosaic`, `lego`, `voxel`, `disco`, `dither`, `hex`, `led`, `cmyk`, `stipple`, `engraving`, `crosshatch`, `woodblock`, `risograph`, `pointillism`, `inlay`, `tick`, `bayer`, `blue-noise`, plus true 2×4 Retina GPU **`braille`** and **`octant`**.
- **12 Unified Hovers (`hover:`)**: `fluid`, `lantern`, `trail`, `loupe`, `reveal`, `liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter` (or `false` / `'none'`, or custom `defineHover()`).
- **8 Unified Clicks (`click:`)**: `ring`, `surface`, `depth`, `liquid-glass`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode` (or `false` / `'none'`, or custom `defineClick()`).
- **21 `SHADER_PALETTES`** (plus 21 unified `PALETTES`, 29 `STUDIO_PALETTES`, 4 WCAG AAA palettes, single hex, or 2–6 hex stop arrays) and **31 `CHARACTER_SETS`** (case/kebab-insensitive via `resolveCharset()`).

## Quickstart & Framework Imports

```ts
// Vanilla TS (asciify-engine/backgrounds)
import { background, shaderArcs } from 'asciify-engine/backgrounds';

const bg = background(heroEl, shaderArcs, {
  finish: 'hybrid',
  palette: 'thermal-violet',
  charset: 'braille',
  hover: 'liquid-glass',
  click: 'gold-bloom',
  clear: heroCopyEl,
});
// Live update without remounting WebGL:
bg.update({ finish: 'silk', palette: 'thermal-prism', mark: 'octant' });
// Cleanup: bg.destroy();
```

| Framework | Import | Usage |
| --- | --- | --- |
| **React / Next.js** | `asciify-engine/react` | `<AsciiHero preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom" autoClear />` |
| **shadcn/ui** | `@/components/asciify/ascii-hero` | `npx shadcn@latest add @asciify/ascii-hero` (or `@asciify/asciify-background`) |
| **Vue 3 / Nuxt 3** | `asciify-engine/vue` | `<AsciiHero preset="shaderArcs" finish="hybrid" autoClear />` |
| **Svelte 3–5 / SvelteKit** | `asciify-engine/svelte` | `<section use:asciiBackground={{ preset: 'shaderArcs', finish: 'hybrid' }}>` |
| **Angular 16–20** | `asciify-engine/angular` | `createAsciiBackgroundController(host, { preset: 'shaderArcs', finish: 'hybrid' }, { ngZone, destroyRef })` |
| **Astro 4/5 & Starlight** | `asciify-engine/astro` | `astroHeroAttrs({ preset: 'shaderArcs', finish: 'hybrid', autoClear: true })` + `initAsciifyAstro()` |
| **SolidJS / SolidStart** | `asciify-engine/solid` | `<AsciiHero preset="shaderArcs" finish="hybrid" autoClear />` or `use:asciiHero` |
| **Web Components / CDN** | `asciify-engine/elements` | `registerAsciifyElements()` or `<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>` → `<ascii-hero preset="shaderArcs" finish="hybrid">` |
| **Remotion / Video** | `asciify-engine/video` | `enableVideoRenderMode()` + `preloadBackground('shaderArcs')` + `frame`/`fps`/`seed` |
| **Pure Node / Edge** | `asciify-engine/headless` | `renderBackgroundFrame('shaderArcs', { frame: 12, fps: 30, format: 'png' })`, `renderBackgroundGif`, `renderBackgroundAnimatedSvg` |

## Custom Backgrounds (`defineBackground` Quickstart)

Never hand-roll `<canvas>` ASCII loops — author custom art in any of 5 modes (`paint`, `shader`, `simulation`, `source`, `scene`) and inherit all 11 GPU finishes, 23 GPU marks, 31 charsets, clear zones, and deterministic video automatically:

```ts
import { background, defineBackground, defineHover, defineClick } from 'asciify-engine/backgrounds';

const rings = defineBackground({
  id: 'orbital-rings',
  paint(ctx, { width, height, time }) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.5, 90 + Math.sin(time * 2) * 32, 0, Math.PI * 2);
    ctx.stroke();
  },
  hover: defineHover({ name: 'vortex', mode: 'vortex', radius: 0.28, color: '#38bdf8', tint: 0.55 }),
  click: defineClick({ name: 'prism', mode: 'prism', speed: 1.15, color: '#f472b6', tint: 0.6 }),
});

background(heroEl, rings, { finish: 'hybrid', mark: 'octant', palette: 'thermal-violet' });
```

See [make-your-own.md](make-your-own.md) for GLSL shaders, stateful simulations, and 3D depth hooks, and [frameworks.md](frameworks.md) for complete framework recipes.
