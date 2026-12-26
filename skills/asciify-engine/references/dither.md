# Perceptual OKLab Dithering & Halftones

`asciify-engine` ships **19 perceptual dither algorithms** with **OKLab** palette matching (`colorSpace: 'oklab'`), **IEC 61966-2-1 linear-light γ 2.2** tone preservation (`linear: true`), **serpentine** row scanning (`serpentine: true`), **Hilbert-curve Riemersma** diffusion, and a **128×128 Void-and-Cluster + Multi-Level Radial FFT Blue Noise** matrix — running consistently across pure Node, zero-WebGL Canvas2D, WebGL2 GPU (11 GPU-accelerated algorithms with bit-aligned CPU↔GPU parity), zero-WebGL SVG/CSS tiles, and the CLI.

## All 19 Dither Algorithms (`DITHER_ALGORITHMS`)

| Family | Algorithms | Best for | GPU 60 fps fast path |
| --- | --- | --- | --- |
| **Ordered Bayer** | `bayer2`, `bayer4`, `bayer8`, `bayer16` | Crisp retro pixel grids, video/animation (zero temporal flicker), print textures | Yes (`bayer2`–`bayer16`) |
| **Blue noise & stochastic** | `blue-noise`, `noise` | Organic film-like grain with zero repeating crosshatch or checkerboard patterns | Yes (`blue-noise`, `noise`) |
| **Print & geometric screens** | `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial` | Editorial zines, newspaper dots, engraving lines, radial screens | Yes (all 5) |
| **Error diffusion** | `floyd-steinberg`, `atkinson`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis` | Highest still-photo tonal fidelity (`atkinson` for crisp classic Mac high-contrast; `floyd-steinberg` / `jarvis` for smooth tonal gradients) | CPU (`3.6×` SIMD-friendly fast path) |
| **Space-filling curve** | `riemersma` | Artifact-free organic diffusion along a Hilbert curve (16-entry exponential error history, zero directional worms) | CPU |

### Colour-matching, light & unified palettes

- `colorSpace`: `'oklab'` (perceptually uniform, best colour & skin-tone fidelity), `'rgb'` (classic Euclidean), or `'luminance'` (ramp-ordered tonal mapping).
- `linear: true`: quantizes and diffuses in IEC 61966-2-1 linear light so 50% checkerboard midtones match true 50% perceived brightness instead of darkening.
- `serpentine: true`: alternates left-to-right / right-to-left scanlines on error-diffusion kernels to eliminate diagonal directional artifacts.
- **Unified `PALETTES` (v5.4.0)**: `PALETTES` in `taxonomy.ts` is the single canonical palette source across `background()`, `ditherImage()`, Studio, and CLI (eliminating colliding `asciify`, `paper`, `pastel`, and `cobalt` color stops across surfaces; legacy Studio variants remain explicitly accessible as `asciify-gold`, `riso-duo`, `paper-dark`, and `pastel-dark`).

## 1. Pure Node / Edge / Browser Pixel Buffers (`asciify-engine/headless`)

`ditherPixels()` mutates an RGBA `Uint8ClampedArray` in place with zero DOM or WebGL dependencies:

```ts
import { ditherPixels, encodePng, STUDIO_PALETTES } from 'asciify-engine/headless';
import { decodeImage } from 'asciify-engine/decode';

const img = decodeImage(pngBytes);
const frame = img.frames[0];
const rgba = new Uint8ClampedArray(frame.data);

ditherPixels(rgba, frame.width, frame.height, {
  algorithm: 'riemersma',       // any of the 19 algorithms above
  palette: 'risograph',         // any STUDIO_PALETTES key, 'original', or 'custom'
  colors: [...STUDIO_PALETTES.risograph],
  scale: 1,
  amount: 1,
  threshold: 0.5,
  motion: 'none',
  speed: 0,
  direction: 45,
  colorSpace: 'oklab',          // 'oklab' | 'rgb' | 'luminance'
  linear: true,
  serpentine: true,
});

const outPng = encodePng([{ data: new Uint8Array(rgba.buffer), width: frame.width, height: frame.height }], [0], false);
```

You can also apply any of the 19 dither engines directly inside `renderBackgroundFrame()` via `ditherAlgorithm: 'atkinson'` and `ditherColorSpace: 'oklab'` ([headless.md](headless.md)).

## 2. Web & React Image Component (`ditherImage`)

`ditherImage` from `asciify-engine/components` supports two modes:

- **Zero-WebGL OKLab Canvas2D (`algorithm` set)**: runs all **19 OKLab dither algorithms** (`floyd-steinberg`, `atkinson`, `riemersma`, `blue-noise`, `bayer8`, etc.) with zero WebGL contexts, cover-crop focus, palette resolution (`STUDIO_PALETTES`, `SHADER_PALETTES`, `PALETTES`, `'original'`, or custom hex stops), and scroll/visible develop reveals.
- **WebGL2 GPU Field (default when `algorithm` is omitted)**: uses GPU `mark: 'bayer' | 'dither' | 'blue-noise' | 'dot' | 'engraving' | 'stipple'` on the shared WebGL2 context.

```ts
import { ditherImage } from 'asciify-engine/components';

// Zero-WebGL 19-algorithm OKLab dithering (Atkinson, Riemersma, Floyd-Steinberg, Blue Noise, Bayer...)
const print = ditherImage(figureEl, {
  src: '/photos/portrait.jpg',
  algorithm: 'atkinson',
  palette: 'cyanotype',         // or ['#0b0c10', '#f3eee4'], or 'original'
  colorSpace: 'oklab',
  linear: true,
  serpentine: true,
  scale: 2,                     // pixel block scale in CSS px
  reveal: 'visible',
});

// Switch algorithm live:
print.update({ algorithm: 'riemersma', palette: 'risograph' });
```

### shadcn Registry Copy-Paste Installs

```sh
npx shadcn@latest add https://asciify.org/r/dither-image.json
npx shadcn@latest add https://asciify.org/r/dither-studio.json
npx shadcn@latest add https://asciify.org/r/dither-pattern.json
npx shadcn@latest add https://asciify.org/r/dither-gradient.json
```

## 3. Zero-WebGL Tileable SVG / CSS Dither Patterns (1.5 KB gz)

For buttons, badges, cards, dividers, and SSR HTML with **zero WebGL contexts and zero animation frames**, use `ditherPatternSvg`, `ditherPatternDataUri`, or `ditherPatternCss` from `asciify-engine/components` (or `/kit`):

```ts
import { ditherPatternCss, ditherPatternSvg } from 'asciify-engine/components';

// Kinds: 'bayer4' | 'bayer8' | 'blue-noise' | 'halftone' | 'lines' | 'dots'
const style = ditherPatternCss({
  kind: 'blue-noise',
  ink: '#111110',
  paper: 'transparent',
  density: 0.35,
  scale: 2,
  opacity: 0.6,
});
Object.assign(cardEl.style, style);

// Or inline/SSR SVG string:
const svg = ditherPatternSvg({ kind: 'bayer8', ink: 'currentColor', density: 0.25, scale: 2 });
```

## 4. GPU Field Marks, Backgrounds & Studio CPU↔GPU Parity

- **On any of the 25 backgrounds or `mountGlyphField`**:
  - Use `finish: 'bayer'` (full-color 64-level Bayer 8×8) or `finish: 'halftone'` (45° lithographic dots) or `finish: 'grain'` (35mm isotropic film grain).
  - Or set `mark: 'bayer' | 'blue-noise' | 'dither' | 'dot' | 'tick' | 'stipple' | 'engraving' | 'crosshatch' | 'risograph' | 'cmyk'` on transparent `'plain'` surfaces.
- **In `asciify-engine/studio`**:
  - `style: 'dither'` runs all 19 algorithms on CPU (`ditherPixels`) and automatically accelerates the **11 ordered/screen algorithms** (`bayer2`, `bayer4`, `bayer8`, `bayer16`, `blue-noise`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`, `noise`) at 60 fps on WebGL2 via `createStudioGpuDither` (`isGpuDitherAlgorithm`) with bit-aligned OKLab + IEC linear-light CPU↔GPU parity across live preview and PNG/GIF/MP4 export.

## 5. CLI Dithering

Pass any of the 19 algorithms (or `diffuse` / `ordered` / `none`) to `--dither`:

```bash
npx asciify-engine photo.jpg --dither floyd-steinberg -o photo-fs.png
npx asciify-engine photo.jpg --dither atkinson -o photo-atkinson.png
npx asciify-engine photo.jpg --dither riemersma -o photo-riemersma.png
npx asciify-engine photo.jpg --dither blue-noise -o photo-bluenoise.png
npx asciify-engine photo.jpg --dither bayer8 -o photo-bayer8.png
```
