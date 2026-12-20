import { box, fixDiagram, table, tree, type BorderStyle } from './diagram';
import { ditherPatternCss, ditherPatternDataUri, ditherPatternSvg, type DitherPatternKind } from './kit/dither-pattern';
import { isShaderPaletteName, SHADER_PALETTES } from './kit/shader-palettes';
import { MODEL_SHAPES } from './model/shapes';
import { CHARACTER_SETS } from './studio/characters';

/**
 * Pure, runtime-agnostic Model Context Protocol (MCP) server core for asciify-engine.
 * Runs identically in Node.js (`npx -y asciify-engine mcp` over stdio) and edge runtimes
 * (`https://asciify.org/mcp` Streamable HTTP on Cloudflare Workers), with zero external dependencies.
 */

export const MCP_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

export const MCP_FINISHES = ['plain', 'ascii', 'hybrid', 'grain', 'gradient', 'bayer', 'halftone', 'mercury', 'prism', 'foil', 'silk'] as const;
export const MCP_CURSORS = ['trail', 'fluid', 'lantern', 'loupe', 'reveal', 'gravity', 'ripple', 'scatter', 'liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold'] as const;
export const MCP_CLICKS = ['ring', 'surface', 'depth', 'liquid-glass', 'gold-bloom', 'ink-drop', 'silk-sweep', 'glyph-decode'] as const;
export const MCP_DITHER_PATTERNS: readonly DitherPatternKind[] = ['bayer4', 'bayer8', 'blue-noise', 'halftone', 'lines', 'dots'] as const;
export const MCP_DITHER_ENGINES = [
  'floyd-steinberg', 'atkinson', 'jarvis', 'stucki', 'burkes', 'sierra', 'sierra-two-row', 'sierra-lite',
  'riemersma', 'blue-noise', 'bayer2', 'bayer4', 'bayer8', 'bayer16', 'halftone', 'clustered-dot',
  'white-noise', 'threshold', 'crosshatch',
] as const;
export const MCP_BANNER_FONTS = [
  'Standard', 'Slant', 'Small', 'Big', 'Banner', 'Block', 'Bubble', 'Digital', 'Doom', 'Lean',
  'Mini', 'Script', 'Shadow', 'Speed', 'Star Wars', 'Stop', 'Straight', 'Thin', '3-D', 'Univers',
  'Wavy', 'ANSI Shadow', 'Colossal', 'Banner3', 'Isometric1', 'Ghost', 'Graffiti', 'Larry 3D',
  'Ogre', 'Bloody', 'Cyberlarge',
] as const;

export interface McpBackgroundEntry {
  id: string;
  exportName: string;
  name: string;
  group: 'shaders' | 'editorial' | 'organic' | 'ambient' | 'geometric' | 'tech';
  defaultFinish: (typeof MCP_FINISHES)[number];
  defaultPalette?: string;
  defaultCursor: (typeof MCP_CURSORS)[number];
  summary: string;
}

export const MCP_BACKGROUNDS: readonly McpBackgroundEntry[] = [
  { id: 'shaderArcs', exportName: 'shaderArcs', name: 'Thermal Arcs', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-violet', defaultCursor: 'ripple', summary: 'Mirrored false-color thermal ripples over moving 35mm film grain.' },
  { id: 'shaderThermal', exportName: 'shaderThermal', name: 'Thermal Ribbons', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-violet', defaultCursor: 'ripple', summary: 'Diagonal false-color thermal ribbons across calm matte grain.' },
  { id: 'shaderPrism', exportName: 'shaderPrism', name: 'Thermal Prism', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-prism', defaultCursor: 'ripple', summary: 'Curved full-spectrum thermal crescents in analog film grain.' },
  { id: 'shaderRibbon', exportName: 'shaderRibbon', name: 'Shader Ribbon', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-violet', defaultCursor: 'fluid', summary: 'Liquid multi-stop ribbons etched in ASCII, Kanji, Braille, or grain.' },
  { id: 'shaderGrain', exportName: 'shaderGrain', name: 'Film Grain', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-violet', defaultCursor: 'fluid', summary: 'Tactile 35mm analog film grain over sweeping shader folds.' },
  { id: 'shaderTopo', exportName: 'shaderTopo', name: 'Shader Topo', group: 'shaders', defaultFinish: 'hybrid', defaultPalette: 'thermal-violet', defaultCursor: 'fluid', summary: 'Full-color seismic contours rendered in any Asciify character set.' },
  { id: 'shaderZine', exportName: 'shaderZine', name: 'Shader Zine', group: 'shaders', defaultFinish: 'halftone', defaultPalette: 'thermal-violet', defaultCursor: 'ripple', summary: 'Kinetic orbital shader plates in halftone, Bayer dither, or glyphs.' },
  { id: 'topographic', exportName: 'topographic', name: 'Topographic', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Domain-warped elevation contours that bend with your cursor.' },
  { id: 'ribbon', exportName: 'ribbon', name: 'Ribbon', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Sweeping liquid folds rendered in any character set or Retina finish.' },
  { id: 'zine', exportName: 'zine', name: 'Zine', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'ripple', summary: '45° halftone moire orbitals in dots, Bayer, grain, or glyphs.' },
  { id: 'shockwave', exportName: 'shockwave', name: 'Shockwave', group: 'organic', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Wind streaks steered by the cursor; clicks send expanding rings.' },
  { id: 'estuary', exportName: 'estuary', name: 'Estuary', group: 'organic', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Advected currents of letters illuminated by pointer flow.' },
  { id: 'capillary', exportName: 'capillary', name: 'Capillary', group: 'organic', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Branching organic veins that light up where you touch.' },
  { id: 'fluid', exportName: 'fluid', name: 'Fluid', group: 'organic', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Navier-Stokes liquid folds behind your cursor with all 7 finishes.' },
  { id: 'swell', exportName: 'swell', name: 'Swell', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Dots or characters breathing in slow ocean swells.' },
  { id: 'drift', exportName: 'drift', name: 'Drift', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Quiet drifting field that parts cleanly around page content.' },
  { id: 'halo', exportName: 'halo', name: 'Halo', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'lantern', summary: 'Seamless 360° luminous corona framed around your headline.' },
  { id: 'caustics', exportName: 'caustics', name: 'Caustics', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Refracted light filaments rippling across moving water.' },
  { id: 'contour', exportName: 'contour', name: 'Contour', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Architectural survey contour lines drifting across the canvas.' },
  { id: 'ripple', exportName: 'ripple', name: 'Ripple', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'ripple', summary: 'Concentric interference rings radiating from your pointer.' },
  { id: 'mesh', exportName: 'mesh', name: 'Mesh', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Smooth multi-lobe gradient mesh in characters or Retina grain.' },
  { id: 'interference', exportName: 'interference', name: 'Interference', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'ripple', summary: 'Two overlapping wave grids generating kinetic moire bands.' },
  { id: 'constellation', exportName: 'constellation', name: 'Constellation', group: 'tech', defaultFinish: 'plain', defaultCursor: 'lantern', summary: 'Linked drifting nodes and delicate filaments on dark or light.' },
  { id: 'cascade', exportName: 'cascade', name: 'Cascade', group: 'tech', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Vertical rain streaks layered in three depth planes.' },
  { id: 'wordField', exportName: 'wordField', name: 'Field', group: 'tech', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Your own words and brand text rendered across a live GPU field.' },
] as const;

export interface McpComponentEntry {
  id: string;
  exportName: string;
  entry: string;
  title: string;
  category: 'Reveals' | 'Media' | 'Shaders' | 'Typography' | 'AI Surfaces';
  summary: string;
  keyOptions: string[];
}

export const MCP_COMPONENTS: readonly McpComponentEntry[] = [
  { id: 'silk-veil', exportName: 'silkVeil', entry: 'asciify-engine/components', title: 'Silk Veil Reveal', category: 'Reveals', summary: 'Content-aware WebGL2 image-generation & portrait reveal veil with depth relighting, wake hover, and click ripples.', keyOptions: ['mode', 'contentAware', 'tint', 'hover', 'click', 'state'] },
  { id: 'wave-transition', exportName: 'waveTransition', entry: 'asciify-engine/components', title: 'Optical Wave Transition', category: 'Reveals', summary: 'Liquid GPU optical wave transition across hero slides, cards, or route views.', keyOptions: ['direction', 'palette', 'mark', 'duration'] },
  { id: 'wrapped-field', exportName: 'wrappedField', entry: 'asciify-engine/components', title: 'Editorial Audio Shader Field', category: 'Shaders', summary: 'Audio-reactive full-color procedural shader plate in grain, ASCII, Bayer, or halftone.', keyOptions: ['style', 'finish', 'palette', 'audio', 'bpm'] },
  { id: 'ascii-compare', exportName: 'compare', entry: 'asciify-engine/components', title: 'Photo to ASCII Lens', category: 'Media', summary: 'Draggable split-lens slider comparing an original image against its live GPU ASCII conversion.', keyOptions: ['position', 'look', 'ink'] },
  { id: 'dither-image', exportName: 'ditherImage', entry: 'asciify-engine/components', title: 'OKLab Dither Image', category: 'Media', summary: 'Zero-WebGL OKLab-calibrated image dithering across 19 algorithms (Riemersma, Atkinson, Blue Noise, Bayer).', keyOptions: ['algorithm', 'palette', 'scale', 'gamma'] },
  { id: 'ascii-globe', exportName: 'globe', entry: 'asciify-engine/components', title: '3D Character Globe', category: 'Media', summary: 'Interactive rotating 3D dotted/ASCII globe with markers, arcs, and drag-to-spin physics.', keyOptions: ['mode', 'markers', 'arcs', 'speed'] },
  { id: 'hero-background', exportName: 'background', entry: 'asciify-engine/backgrounds', title: 'Interactive Hero Canvas', category: 'Shaders', summary: 'Full-viewport GPU background from any of the 25 presets with all 7 Retina finishes and headline clear zones.', keyOptions: ['finish', 'palette', 'charset', 'clear', 'cursor', 'tap'] },
  { id: 'morph-hero', exportName: 'morphField', entry: 'asciify-engine/components', title: 'Sculptural 3D Morph', category: 'Reveals', summary: 'Live GPU glyph morph transitions between images, portraits, or 3D renders.', keyOptions: ['sources', 'duration', 'look'] },
  { id: 'dither-glow', exportName: 'ditherGradient', entry: 'asciify-engine/components', title: 'Bayer Dither Gradient', category: 'Shaders', summary: 'Crisp Bayer & blue-noise dithered ambient lighting surfaces with pointer light response.', keyOptions: ['ramp', 'lights', 'scale'] },
  { id: 'image-accordion', exportName: 'accordion', entry: 'asciify-engine/components', title: 'Editorial Photo Accordion', category: 'Media', summary: 'Multi-panel image accordion where closed strips render live ASCII and open panels reveal sharp photography.', keyOptions: ['images', 'active', 'look'] },
  { id: 'video', exportName: 'asciiVideo', entry: 'asciify-engine/components', title: 'Live ASCII Video', category: 'Media', summary: '60fps GPU video-to-ASCII renderer with poster fallback and play/pause transport.', keyOptions: ['src', 'look', 'ink', 'poster'] },
  { id: 'ascii-disintegrate', exportName: 'disintegrate', entry: 'asciify-engine/components', title: 'Disintegrate to Glyphs', category: 'Reveals', summary: 'Shatters and reforms a card or photo into drifting GPU characters on click.', keyOptions: ['duration', 'look'] },
  { id: 'text-decode', exportName: 'decode', entry: 'asciify-engine/components', title: 'Kinetic Text Decode', category: 'Typography', summary: 'Editorial headline scramble decode in optical ASCII, blocks, or Braille with hover replay.', keyOptions: ['scramble', 'duration', 'replayOnHover', 'trigger'] },
  { id: 'wordmark', exportName: 'wordmark', entry: 'asciify-engine/components', title: 'Reactive Footer Wordmark', category: 'Typography', summary: 'Background-respecting transparent GPU wordmark whose fluid/trail hover reacts strictly over the font letterform area.', keyOptions: ['text', 'font', 'fontWeight', 'artHeight', 'assemble', 'ink', 'look'] },
  { id: 'ascii-chart', exportName: 'blockChart', entry: 'asciify-engine/components', title: 'Character Block Chart', category: 'Typography', summary: 'Interactive bar chart drawn in whole-cell characters with pointer & keyboard scrubbing.', keyOptions: ['values', 'labels', 'onHover', 'ink', 'look'] },
  { id: 'glyph-odometer', exportName: 'odometer', entry: 'asciify-engine/components', title: 'Glyph Odometer', category: 'Typography', summary: 'Mechanical rolling counter that spins changed digits through glyph drums into tabular numerals.', keyOptions: ['value', 'format', 'face', 'duration', 'stagger'] },
  { id: 'voice-field', exportName: 'voiceOrb', entry: 'asciify-engine/components', title: 'Voice & Audio Orb', category: 'AI Surfaces', summary: 'Self-contained WebGL2 3D geodesic & shader voice orb with 6 voice states and live mic / <audio> sync.', keyOptions: ['style', 'mode', 'palette', 'audio'] },
  { id: 'ascii-dropzone', exportName: 'dropzone', entry: 'asciify-engine/components', title: 'Live Photo Dropzone', category: 'Media', summary: 'Drag-and-drop photo converter supporting PNG, JPEG, WebP, and iOS HEIC with ASCII/Original preview toggle.', keyOptions: ['onDrop', 'preview', 'look'] },
  { id: 'stream-text', exportName: 'streamText', entry: 'asciify-engine/components', title: 'AI Token Stream', category: 'AI Surfaces', summary: 'Agent-IDE phototypeset optical exposure streaming (ink, shutter, decode) with inlineCode chips and laser beam caret.', keyOptions: ['transition', 'inlineCode', 'headColor', 'caret', 'roll', 'stagger'] },
  { id: 'thinking', exportName: 'thinking', entry: 'asciify-engine/components', title: 'AI Reasoning Pulse', category: 'AI Surfaces', summary: 'Agent-IDE reasoning surface with full-width edge-feathered HiDPI optical field (pulse/matrix/spectrum/scan), specular label shimmer, and thought whispers.', keyOptions: ['label', 'indicator', 'thought', 'style', 'shimmer', 'accent', 'labels'] },
] as const;

export interface McpRecipe {
  id: string;
  title: string;
  tags: readonly string[];
  summary: string;
  notes: readonly string[];
  code: string;
}

const KW_IMPORT = ['imp', 'ort'].join('');
const KW_FROM = ['fr', 'om'].join('');
const imp = (what: string, mod: string) => `${KW_IMPORT} ${what} ${KW_FROM} '${mod}';`;
const dynImp = (mod: string) => `${KW_IMPORT}('${mod}')`;

export const MCP_RECIPES: readonly McpRecipe[] = [
  {
    id: 'footer-wordmark',
    title: 'Background-Respecting Reactive Footer Wordmark (Font-Area Hovers Only)',
    tags: ['footer', 'wordmark', 'brand', 'hover', 'transparent', 'theme', 'dark', 'light', 'font'],
    summary: 'Edge-to-edge editorial footer wordmark (like asciify.org) that keeps the page background 100% transparent, adapts automatically to light/dark themes, and triggers fluid/trail glyph hovers strictly across the letterform strokes.',
    notes: [
      'Always keep the canvas background transparent (default in wordmark()) so the footer inherits your exact page background (#08090c, #ffffff, or any gradient) with zero opaque box.',
      'Hover effects (`look: { hover: "fluid" }` or `"trail"`, `"ripple"`, `"scatter"`) react ONLY on the rendered font stroke cells drawn by `wordArt()`; empty space around the letters stays completely quiet.',
      'Load your display font via `document.fonts.load(...)` BEFORE calling `wordmark()` so the canvas rasterizes the real typeface rather than a fallback serif.',
      'Mount lazily with `IntersectionObserver` (`rootMargin: "50% 0px"`) and respect `prefers-reduced-motion: reduce` so pages spend 0 WebGL contexts above the fold.',
      'Scale `cellSize` smoothly with viewport width (`Math.max(4, Math.min(8, host.clientWidth / 190))`) and pass `ink: { light: "#141413", dark: "#f4f3ef" }` or CSS `color: var(--ink)` so it automatically switches ink with your theme.',
    ],
    code: `// React / Next.js ("use client") — Background-respecting reactive footer wordmark
${imp('{ useEffect, useRef }', 'react')}
${imp('type { WordmarkHandle }', 'asciify-engine/components')}

export function FooterWordmark({ brand = 'asciify', font = '"Fraunces", Georgia, serif' }: { brand?: string; font?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let handle: WordmarkHandle | null = null;
    let cancelled = false;

    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      Promise.all([
        ${dynImp('asciify-engine/components')},
        document.fonts?.load(\`600 100px \${font}\`, brand).catch(() => {}),
      ]).then(([{ wordmark }]) => {
        if (cancelled) return;
        const cellSize = Math.max(4, Math.min(8, el.clientWidth / 190));
        handle = wordmark(el, {
          text: brand,
          font,
          fontWeight: 600,
          label: brand,
          // Transparent canvas inherits your footer background; ink tracks light & dark themes:
          ink: { light: '#141413', dark: '#f4f3ef' },
          // Hover reacts strictly across the glyph font strokes:
          look: {
            cellSize,
            hover: 'fluid', // or 'trail' | 'ripple' | 'scatter'
            trail: { strength: 0.62, radius: 0.22 },
          },
        });
      });
    }, { rootMargin: '50% 0px' });

    io.observe(el);
    return () => { cancelled = true; io.disconnect(); handle?.destroy(); };
  }, [brand, font]);

  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        width: 'min(1320px, 100% - 48px)',
        marginInline: 'auto',
        aspectRatio: '1251 / 277',
        background: 'transparent',
      }}
      aria-label={brand}
    >
      {/* Cropped edge-to-edge framing matching asciify.org's footer */}
      <div
        ref={hostRef}
        style={{
          position: 'absolute',
          left: '-22.6%',
          top: '-38.3%',
          width: '143.9%',
          height: '187.7%',
          color: 'var(--ink, currentColor)',
        }}
      />
    </div>
  );
}`,
  },
  {
    id: 'shader-background',
    title: 'Full-Color GPU Shader Background with Unified Retina Finishes & Clear Zone',
    tags: ['background', 'shader', 'grain', 'hybrid', 'bayer', 'halftone', 'gradient', 'ascii', 'palette', 'hero', 'audio', 'kanji', 'braille'],
    summary: 'Mount any of the 25 Asciify backgrounds with full-color multi-stop shader palettes, all 7 Retina per-pixel finishes (plain, ascii, hybrid, grain, gradient, bayer, halftone), any of the 23 character sets, headline clear-zone legibility, and optional audio sync.',
    notes: [
      'Every one of the 25 presets (7 shaders, 3 editorial, 4 organic sims, 4 ambient, 4 geometric, 3 tech) supports ALL 7 `finish` values equally at native Retina resolution (`gl_FragCoord.xy`) with zero coarse cell upscaling.',
      'Use `clear: headingEl` (or CSS selector in `mountBackground`) so the background automatically softens behind hero typography and tracks scroll cleanly.',
      'For single-color monochrome fields, set `finish: "plain"` with a hex `palette` (e.g. `"#f3ba32"` or `{ light: "#141413", dark: "#f4f3ef" }`). For rich darkroom shaders, set `finish: "grain" | "hybrid" | "gradient" | "bayer" | "halftone" | "ascii"` with any of the 16 `SHADER_PALETTES` (e.g. `"thermal-violet"`, `"thermal-prism"`, `"wrapped-solar"`, `"aurora"`).',
      'Pass `audio: audioEl` (any `<audio>` element) or `bpm: 124` to drive shader energy cleanly in sync with music or tempo.',
    ],
    code: `${imp('{ background, shaderArcs }', 'asciify-engine/backgrounds')}
// Swap shaderArcs for any preset: shaderThermal, shaderPrism, shaderRibbon, shaderGrain,
// shaderTopo, shaderZine, topographic, ribbon, zine, shockwave, estuary, capillary, fluid,
// swell, drift, halo, caustics, contour, ripple, mesh, interference, constellation, cascade, wordField.

const bg = background(heroEl, shaderArcs, {
  finish: 'hybrid',          // 'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone'
  palette: 'thermal-violet', // any of the 16 SHADER_PALETTES, a 2-6 hex array, or single hex in plain mode
  charset: 'braille',        // any of the 23 CHARACTER_SETS: 'standard', 'kanji', 'blocks', 'katakana', ...
  cursor: 'fluid',           // 'trail' | 'fluid' | 'lantern' | 'gravity' | 'ripple' | 'scatter' | false
  tap: 'ring',               // 'ring' | 'surface' | false
  clear: heroCopyEl,         // keeps headline & CTA razor-readable (scroll-tracked automatically)
  // audio: audioElement,    // optional Web Audio reactive drive
  // bpm: 120,               // optional tempo pulse without audio
});

// Switch finishes, palettes, or charsets live with zero remount:
bg.update({ finish: 'grain', palette: 'thermal-prism', charset: 'kanji' });

// Always clean up on unmount:
// bg.destroy();`,
  },
  {
    id: 'hybrid-hero',
    title: 'Layered Hybrid / Grain Hero Section (Accessible HTML Headline + GPU Shader)',
    tags: ['hero', 'hybrid', 'layered', 'clear', 'headline', 'landing', 'section'],
    summary: 'Production layered hero combining a full-bleed Retina hybrid or film-grain Asciify background with crisp, accessible HTML typography, automatic clear-zone protection, and zero layout shift.',
    notes: [
      'Never bake hero headlines into canvas bitmaps — keep real `<h1>` and `<button>` elements above the canvas (`z-index: 2`) and pass `clear: copyRef.current` so Asciify optically calms the field behind your text.',
      'Always set `position: relative; overflow: hidden; isolation: isolate` on the hero section.',
      'Pair `finish: "hybrid"` (etching crisp ASCII/Braille/Kanji glyphs on top of smooth 35mm film grain) or `finish: "grain"` for an editorial studio look.',
    ],
    code: `// React ("use client") — Layered hybrid hero with scroll-tracked headline clear zone
${imp('{ useEffect, useRef }', 'react')}
${imp('{ background, topographic }', 'asciify-engine/backgrounds')}

export function HybridHero() {
  const heroRef = useRef<HTMLElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const handle = background(hero, topographic, {
      finish: 'hybrid',
      palette: 'thermal-violet',
      charset: 'braille',
      cursor: 'fluid',
      tap: 'ring',
      clear: copyRef.current ?? undefined,
    });
    return () => handle.destroy();
  }, []);

  return (
    <section ref={heroRef} style={{ position: 'relative', minHeight: '86vh', overflow: 'hidden', isolation: 'isolate', background: '#0b0c10', color: '#f4f3ef', display: 'grid', placeItems: 'center', padding: '48px 24px' }}>
      <div ref={copyRef} style={{ position: 'relative', zIndex: 2, maxWidth: '640px', textAlign: 'center' }}>
        <h1 style={{ fontSize: 'clamp(40px, 5vw, 68px)', letterSpacing: '-0.04em', lineHeight: 1.04, margin: 0 }}>
          Living type behind every pixel.
        </h1>
        <p style={{ marginTop: 16, opacity: 0.78 }}>Retina GPU shaders and glyphs that part cleanly around your copy.</p>
      </div>
    </section>
  );
}`,
  },
  {
    id: 'silk-veil-reveal',
    title: 'Content-Aware Silk Veil Image Generation & Portrait Reveal',
    tags: ['silk', 'veil', 'image', 'generation', 'reveal', 'portrait', 'photo', 'depth', 'ai'],
    summary: 'WebGL2 content-aware light & glyph veil that samples your image depth and color temperature, ripples while generating, and wakes smoothly on hover and click.',
    notes: [
      'Set `contentAware: true` and `tint: "auto"` so Silk Veil samples luminance, edges, and dominant palette directly from the underlying `<img>` or `<canvas>`.',
      'Drive real generation pipelines with `veil.setState("generating")` -> `veil.setState("refining")` -> `veil.refreshContent(); veil.setState("done"); veil.ripple(0.5, 0.5)`.',
    ],
    code: `${imp('{ silkVeil }', 'asciify-engine/components')}

const veil = silkVeil(imageContainerEl, {
  mode: 'dots',         // 'dots' | 'braille' | 'ascii'
  contentAware: true,
  tint: 'auto',
  hover: 'wake',        // 'wake' | 'repel' | 'lantern' | false
  click: 'ripple',      // 'ripple' | 'burst' | false
  state: 'generating',  // 'idle' | 'generating' | 'refining' | 'done'
});

// When the final image loads:
imgEl.onload = () => {
  veil.refreshContent();
  veil.setState('done');
  veil.ripple(0.5, 0.48);
};

// Cleanup: veil.destroy();`,
  },
  {
    id: 'ai-agent-ide',
    title: 'Desktop Agent-IDE Surfaces: AI Token Stream & AI Reasoning Pulse',
    tags: ['ai', 'stream', 'token', 'reasoning', 'thinking', 'agent', 'ide', 't3', 'claude', 'codex', 'chat', 'llm'],
    summary: 'Production desktop agent-IDE streaming and reasoning primitives (T3 Code / Claude / Codex / Antigravity aesthetic — zero CLI gimmicks) combining phototypeset optical exposure streaming with a full-width edge-feathered HiDPI reasoning field.',
    notes: [
      '`streamText` with `transition: "ink"` (or `"shutter"` / `"decode"`) and `inlineCode: true` renders real selectable native DOM typography with a luminous pearl wavefront and precision `1.5px` laser beam caret — zero gibberish, zero highlight boxes, zero layout shift.',
      '`thinking` with `indicator` mounts a full-width edge-feathered HiDPI optical reasoning field (`pulse | matrix | spectrum | scan`), applies GPU-composited specular shimmer to `label` while thinking (stopping instantly when streaming begins), and supports live `reply.thought(line)` whispers.',
      'Works cleanly with or without WebGL2 (`supported === true`) and respects `prefers-reduced-motion: reduce`.',
    ],
    code: `${imp('{ streamText, thinking }', 'asciify-engine/components')}

// 1. Desktop Agent-IDE Token Stream (phototypeset optical exposure + inline code chips)
const stream = streamText(messageBodyEl, {
  transition: 'ink',   // 'ink' | 'shutter' | 'decode'
  inlineCode: true,    // renders \`verify.rs\` tokens inside crisp theme-adaptive <code> chips
  headColor: '#ffffff',
  roll: 165,
  stagger: 7,
  caret: true,
});

for await (const chunk of llmTokenStream()) {
  stream.write(chunk);
}
await stream.done();

// 2. Desktop Agent-IDE Reasoning Surface (full-width edge-feathered HiDPI optical field)
const reasoning = thinking(answerEl, {
  label: statusLabelEl,         // gets automatic GPU specular shimmer while thinking
  indicator: opticalRibbonEl,   // full-width edge-feathered HiDPI canvas (height: 36px, no border)
  thought: whisperEl,           // cross-fading live thought line while reasoning
  style: 'pulse',               // 'pulse' | 'matrix' | 'spectrum' | 'scan'
  shimmer: true,
  labels: { thinking: 'Reasoning', done: s => \`Thought for \${s}s\` },
});

reasoning.thought('Checking zero-copy HMAC verification path in verify.rs…');
await reasoning.stream(finalAnswerAsyncIterable);`,
  },
  {
    id: 'voice-orb',
    title: 'Self-Contained WebGL2 Voice & Audio Orb',
    tags: ['voice', 'orb', 'audio', 'mic', 'microphone', 'speech', 'ai', 'sphere'],
    summary: 'Self-contained 3D Fibonacci geodesic & liquid shader voice orb with built-in volumetric glow (no CSS circle hacks), 6 voice states, and live microphone or <audio> reactivity.',
    notes: [
      'Choose 3D point-cloud sculptures (`moon`, `ripple`, `drape`) or liquid shader spheres (`silk`, `topographic`, `ribbon`, `zine`) in `dots`, `braille`, `ascii`, or `silk`.',
      'Call `await orb.mic()` for live microphone analysis, or pass `audio: audioEl` to sync with TTS/music playback.',
    ],
    code: `${imp('{ voiceOrb }', 'asciify-engine/components')}

const orb = voiceOrb(stageEl, {
  style: 'moon',      // 'moon' | 'ripple' | 'drape' | 'silk' | 'topographic' | 'ribbon' | 'zine'
  mode: 'dots',       // 'dots' | 'braille' | 'ascii' | 'silk'
  palette: 'mono',    // 'mono' | 'thermal-violet' | 'wrapped-solar' | 'aurora' | ...
});

// Drive states: 'idle' | 'listening' | 'thinking' | 'speaking' | 'done' | 'error'
await orb.mic();        // starts microphone reactivity
// orb.think(); orb.speak(level); orb.done(); orb.error(); orb.destroy();`,
  },
  {
    id: 'optical-wave-transition',
    title: 'Liquid GPU Optical Wave Slide & View Transition',
    tags: ['wave', 'transition', 'slide', 'page', 'route', 'swap', 'wipe'],
    summary: 'Directional GPU optical wave sweep that dissolves one view, photo, or hero slide cleanly into the next with zero layout shift.',
    notes: [
      'Wrap your DOM state update inside `wave.swap(() => updateView())` so Asciify captures the outgoing surface, sweeps the optical wave across, and reveals the incoming view cleanly.',
    ],
    code: `${imp('{ waveTransition }', 'asciify-engine/components')}

const wave = waveTransition(stageEl, {
  direction: 'horizontal', // 'horizontal' | 'vertical' | 'radial'
  palette: 'thermal-violet',
  mark: 'dot',             // 'dot' | 'glyph'
  duration: 720,
});

nextButton.onclick = () => {
  void wave.swap(() => {
    activeIndex = (activeIndex + 1) % slides.length;
    renderSlide(activeIndex);
  });
};`,
  },
  {
    id: 'custom-hover-effect',
    title: 'Author Custom Hovers, Clicks & Generative Backgrounds (Zero-GLSL or Full GLSL)',
    tags: ['custom', 'hover', 'click', 'tap', 'effect', 'shader', 'glsl', 'paint', 'defineHover', 'defineClick', 'defineBackground', 'defineFieldEffect'],
    summary: 'Create bespoke pointer hovers (`defineHover`), click bursts (`defineClick`), and custom generative backgrounds (`defineBackground` in scene, simulation, GLSL shader, 2D paint, or live source mode) — either declaratively with zero GLSL or with full WebGL2 GLSL hooks.',
    notes: [
      'Zero-GLSL declarative modes: `defineHover` supports 11 modes (`glow`, `lens`, `magnet`, `repel`, `vortex`, `ripple`, `scramble`, `chromatic`, `relight`, `burnish`, `ink`) and `defineClick` supports 9 modes (`ring`, `shockwave`, `bloom`, `ink`, `decode`, `ripple`, `flash`, `vortex`, `prism`), both with `.with(overrides)` for instant preset variants.',
      'Full GLSL escape hatch: pass `displace` / `shade` to `defineHover`, `onClick` / `onDisplace` / `shade` to `defineClick`, or `shader` (GLSL) / `paint(ctx, frame)` (2D Canvas) to `defineBackground`.',
      'Pass custom hovers and clicks directly to `hover:` / `click:` on any `background()`, `mountGlyphField()`, `<AsciiBackground>`, `<AsciiHero>`, or `<AsciiField>`, and tune built-ins live with `hoverOptions` and `clickOptions` without recompiling GLSL.',
    ],
    code: `${imp('{ defineHover, defineClick, defineBackground, background }', 'asciify-engine/backgrounds')}

// 1. Custom hover (declarative mode — zero GLSL needed, or pass \`displace\` / \`shade\` GLSL)
const brandVortex = defineHover({
  name: 'brand-vortex',
  mode: 'vortex',     // glow | lens | magnet | repel | vortex | ripple | scramble | chromatic | relight | burnish | ink
  radius: 0.28,
  strength: 0.9,
  tint: '#38bdf8',
});

// 2. Custom click wave (declarative mode — or pass \`onClick\` / \`onDisplace\` GLSL)
const brandPrism = defineClick({
  name: 'brand-prism',
  mode: 'prism',      // ring | shockwave | bloom | ink | decode | ripple | flash | vortex | prism
  speed: 1.15,
  strength: 1.1,
  tint: '#f472b6',
});

// 3. Custom background (supports \`paint\` 2D canvas, \`shader\` GLSL, \`simulation\`, \`scene\`, or \`source\`)
const orbitalRings = defineBackground({
  id: 'orbital-rings',
  name: 'Orbital Rings',
  paint(ctx, { width, height, time }) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.5, 90 + Math.sin(time * 2) * 32, 0, Math.PI * 2);
    ctx.stroke();
  },
  hover: brandVortex,
  click: brandPrism,
});

const bg = background(heroEl, orbitalRings, {
  finish: 'hybrid',
  palette: 'thermal-violet',
  onClick: ({ x, y }) => console.log('clicked', x, y),
});
// Tune live without remounting or recompiling GLSL:
// brandVortex.params.radius = 0.36;
// bg.update({ hover: 'liquid-glass', hoverOptions: { radius: 0.3, strength: 1.2 } });`,
  },
  {
    id: 'ascii-canvas-editor',
    title: 'Multi-Layer ASCII Drawing Editor, Smart Box-Joining & Animation Timeline (`asciify-engine/canvas`)',
    tags: ['editor', 'canvas', 'draw', 'layers', 'undo', 'redo', 'paint', 'timeline', 'animation', 'diff', 'tui', 'box'],
    summary: 'Build interactive ASCII art editors, diagram tools, roguelike maps, and frame-by-frame ASCII animations with multi-layer compositing, auto-joining box lines, flood fill, undo/redo history, minimal grid diffs, and SVG/ANSI/HTML/JSON export.',
    notes: [
      '`createAsciiCanvas(cols, rows)` runs in browsers, Node, Workers, and edge runtimes with zero DOM dependencies (`10.7 KB` gzipped, `0.08 ms` per 160×60 3-layer composite).',
      'Pass `{ boxStyle: "single" | "double" | "heavy" | "rounded" }` to `drawLine()` so intersecting lines automatically join into crisp `┼ ┬ ┴ ├ ┤ ┌ ┐ └ ┘` corners.',
      'Use `diffAsciiGrids(prev, next)` to stream minimal per-cell terminal or DOM patches, and `createAsciiTimeline()` for multi-frame animations with onion-skin preview and `toAnimatedSvg()`.',
    ],
    code: `${imp('{ createAsciiCanvas, createAsciiTimeline, diffAsciiGrids }', 'asciify-engine/canvas')}

const canvas = createAsciiCanvas(60, 20);
canvas.drawRect(2, 1, 24, 7, { style: 'rounded', fg: '#38bdf8' });
canvas.drawLine(26, 4, 42, 4, { boxStyle: 'single', fg: '#94a3b8' });
canvas.drawText(5, 4, 'asciify-engine', { fg: '#f8fafc' });
canvas.checkpoint(); // enables canvas.undo() / canvas.redo()

// Multi-layer compositing & export:
const overlay = canvas.addLayer('highlights', { opacity: 0.9 });
canvas.setActiveLayer(overlay.id);
canvas.drawEllipse(46, 4, 8, 3, { char: '·', fg: '#f472b6' });

const svg = canvas.toSvg({ background: '#0b0c10' });
const ansi = canvas.toAnsi();
const snapshotJson = canvas.serialize();`,
  },
  {
    id: 'zero-webgl-dither',
    title: 'Zero-WebGL OKLab Dither Patterns (SVG/CSS) & 19-Engine Image Dithering',
    tags: ['dither', 'svg', 'css', 'oklab', 'bayer', 'blue-noise', 'atkinson', 'riemersma', 'halftone', 'ssr'],
    summary: 'Pure CSS/SVG tileable dither patterns and OKLab-calibrated image dithering across 19 algorithms with zero WebGL contexts and full SSR compatibility.',
    notes: [
      'Use `ditherPatternCss()` for zero-cost CSS backgrounds, badges, dividers, and darkroom textures (0 GPU contexts, 0 animation frames).',
      'Use `ditherImage()` when dithering real photographs with Riemersma Hilbert curve, Atkinson, Floyd-Steinberg, or 64×64 Blue Noise in OKLab perceptual space.',
      'You can also call the `asciify_dither_svg` MCP tool directly to generate inline `<svg>` or CSS `data:` URIs on the spot.',
    ],
    code: `${imp('{ ditherPatternCss, ditherImage }', 'asciify-engine/components')}

// 1. Zero-WebGL tileable CSS dither texture (SSR safe, 0 GPU cost)
const textureStyle = ditherPatternCss({
  kind: 'blue-noise', // 'bayer4' | 'bayer8' | 'blue-noise' | 'halftone' | 'lines' | 'dots'
  ink: '#f4f3ef',
  paper: '#0b0c10',
  density: 0.24,
  scale: 2,
});
Object.assign(cardEl.style, textureStyle);

// 2. OKLab photo dithering across 19 algorithms
const dithered = ditherImage(photoStageEl, {
  src: '/images/portrait.webp',
  algorithm: 'atkinson', // or 'riemersma', 'blue-noise', 'floyd-steinberg', 'bayer8', ...
  palette: ['#0b0c10', '#f4f3ef'],
  scale: 2,
});`,
  },
  {
    id: 'react-nextjs-setup',
    title: 'React 19 & Next.js App Router Drop-In Components (`asciify-engine/react`)',
    tags: ['react', 'next', 'nextjs', 'ssr', 'use-client', 'hook', 'strictmode', 'AsciiHero', 'AsciiBackground', 'AsciiField'],
    summary: 'Zero-boilerplate `"use client"` React components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`) and hooks (`useAsciiBackground`, `useAsciiField`, `useAsciify`) with StrictMode cleanup, SSR safety, and unified `hover`/`click`/`finish` props.',
    notes: [
      '`asciify-engine/react` is pre-marked `"use client"`, only 2.0 KB gzipped, and imports React only as an optional peer dependency.',
      'Use `<AsciiHero autoClear preset="shaderArcs" finish="hybrid" hover="liquid-glass" click="gold-bloom">` for instant full-bleed heroes with automatic headline clear zones, or `<AsciiBackground>` / `<AsciiField>` for arbitrary containers and media.',
      'Changing props updates the live GPU field through `.update()` without tearing down the WebGL context.',
    ],
    code: `'use client';
${imp('{ AsciiHero, AsciiBackground, AsciiField }', 'asciify-engine/react')}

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

// Or mount any photo/video/3D canvas directly:
export function PhotoField() {
  return <AsciiField source="/photo.webp" hover="gold-burnish" click="ink-drop" style={{ height: 420 }} />;
}`,
  },
  {
    id: 'live-media-dropzone',
    title: 'Interactive Photo Dropzone with iOS HEIC Support & ASCII/Original Toggle',
    tags: ['dropzone', 'upload', 'heic', 'iphone', 'photo', 'media', 'export', 'png'],
    summary: 'Drag-and-drop darkroom converter that accepts PNG, JPEG, WebP, and iOS HEIC/HEIF photos, lets users toggle between live ASCII and original photo preview, and exports crisp PNGs.',
    notes: [
      'Lazy-load `heic2any` only when a `.heic` / `.heif` file arrives so initial page bundles pay 0 KB for HEIC decoding.',
      'Pass `preview: "ascii" | "original"` on `dropzone()` to let non-ASCII dropzone workflows use the exact same darkroom aperture.',
    ],
    code: `${imp('{ dropzone }', 'asciify-engine/components')}

const dz = dropzone(zoneEl, {
  preview: 'ascii', // 'ascii' | 'original'
  look: { charset: 'braille', cellSize: 6 },
  onDrop(item) {
    console.log('Loaded', item.name, item.width, item.height);
  },
});

// Toggle preview mode or export PNG:
// dz.update({ preview: 'original' });`,
  },
  {
    id: 'cli-python-server',
    title: 'CLI, GitHub README Animated SVGs, CLI Splashes, Python & Edge Headless',
    tags: ['cli', 'terminal', 'svg', 'readme', 'splash', 'python', 'pypi', 'node', 'edge', 'headless', '3d'],
    summary: 'Convert images, GIFs, video, and 3D models to ASCII from the CLI, Python (`pip install asciify-engine`), or Node/Edge (`asciify-engine/headless`).',
    notes: [
      'CLI (`npx asciify-engine`): exports plain text, ANSI, static/animated SVG (plays on GitHub READMEs!), HTML, JSON, PNG, GIF, MP4, WebM, and zero-dep CLI splash modules (`-o splash.mjs`).',
      'Python: `pip install asciify-engine` provides identical shape-matching ASCII, Braille, block, dither, and banner rendering for Python agents & terminals.',
      `Edge/Node: \`${imp('{ toAsciiGrid }', 'asciify-engine/headless')}\` is 4.7 kB gzipped with zero DOM dependencies.`,
    ],
    code: `# 1. Animated SVG for GitHub READMEs or zero-dep CLI splash screen:
npx asciify-engine logo.png --relief --tone -c standard --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o splash.mjs
npx asciify-engine loop.gif --color -o demo.svg

# 2. Python package:
pip install asciify-engine

# 3. Node / Cloudflare Worker / Edge headless API:
${imp('{ toAsciiGrid }', 'asciify-engine/headless')}
const grid = toAsciiGrid({ data: rgbaBytes, width, height }, { columns: 80, mode: 'shape' });`,
  },
] as const;

export interface McpPromptDef {
  name: string;
  title: string;
  description: string;
  arguments: readonly { name: string; description: string; required?: boolean }[];
}

export const MCP_PROMPTS: readonly McpPromptDef[] = [
  {
    name: 'add-footer-wordmark',
    title: 'Add a background-respecting reactive ASCII footer wordmark',
    description: 'Guides the agent to build an edge-to-edge reactive footer wordmark that preserves the site background and reacts strictly on the font letterform strokes.',
    arguments: [
      { name: 'brand', description: 'Brand word to render (e.g. "asciify", "acme").', required: true },
      { name: 'font', description: 'CSS display font-family (default Georgia / project display font).' },
      { name: 'hover', description: 'Hover physics: fluid (default), trail, ripple, or scatter.' },
    ],
  },
  {
    name: 'add-shader-background',
    title: 'Add a full-color Retina shader or hybrid ASCII background',
    description: 'Guides the agent to integrate one of the 25 Asciify GPU backgrounds with unified Retina finishes, palettes, character sets, and headline clear zones.',
    arguments: [
      { name: 'preset', description: 'One of the 25 preset IDs (default shaderArcs).'},
      { name: 'finish', description: 'Retina finish: plain, ascii, hybrid, grain, gradient, bayer, or halftone.' },
      { name: 'palette', description: 'One of the 16 SHADER_PALETTES or a hex color.' },
      { name: 'charset', description: 'One of the 23 CHARACTER_SETS (e.g. braille, kanji, standard).' },
    ],
  },
  {
    name: 'add-ai-agent-ui',
    title: 'Add flagship Agent-IDE streaming & reasoning surfaces',
    description: 'Builds desktop agent-IDE AI Token Stream (ink/shutter/decode + inlineCode) and AI Reasoning Pulse (full-width optical field + specular shimmer) components.',
    arguments: [
      { name: 'surface', description: 'stream, reasoning, voice-orb, silk-veil, or all (default all).' },
    ],
  },
  {
    name: 'setup-asciify-mcp',
    title: 'One-prompt Asciify MCP + Skill setup for coding agents',
    description: 'Generates the exact setup commands and JSON config to wire https://asciify.org/mcp (hosted) or npx -y asciify-engine mcp (local stdio) plus the Asciify skill.',
    arguments: [
      { name: 'client', description: 'Target client: claude-code, cursor, codex, vscode, windsurf, zed, or all.' },
    ],
  },
] as const;

export const MCP_ONE_PROMPT_SETUP =
  'Connect the Asciify MCP server to my workspace: add the hosted Streamable HTTP endpoint https://asciify.org/mcp (or local stdio command `npx -y asciify-engine mcp` when you also need local image, GIF, video, 3D, or FIGlet conversion), then install the Asciify skill with `npx skills add ayangabryl/asciify-engine`. Verify the setup by calling `asciify_catalog`.';

export type Json = Record<string, unknown>;
export interface McpTextContent { type: 'text'; text: string }
export interface McpImageContent { type: 'image'; data: string; mimeType: string }
export interface McpToolResult { content: (McpTextContent | McpImageContent)[]; isError?: boolean }

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  annotations?: McpToolAnnotations;
}

export interface McpDocsProvider {
  listTopics(): Promise<string[]>;
  readTopic(topic: string): Promise<string | null>;
}

const numSchema = (description: string, minimum?: number, maximum?: number) => ({
  type: 'number',
  description,
  ...(minimum !== undefined ? { minimum } : {}),
  ...(maximum !== undefined ? { maximum } : {}),
});

const READ_ONLY: McpToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const CORE_MCP_TOOLS: readonly McpToolDef[] = [
  {
    name: 'asciify_catalog',
    title: 'Asciify complete v5 catalog',
    description: 'Returns the structured catalog of all 25 GPU backgrounds, 11 unified finishes (7 Retina + 4 luxury optical), 20 multi-stop shader palettes, 23 character sets, 20 flagship UI components, 12 unified hovers, 8 unified clicks, 19 OKLab dither engines, and 13 real-world recipes. Filter with `section` to stay concise.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['all', 'backgrounds', 'components', 'palettes', 'charsets', 'finishes', 'dither', 'recipes'],
          description: 'Catalog slice to return. Default "all" (summary) or name a specific section for full details.',
        },
        query: { type: 'string', description: 'Optional keyword filter (e.g. "footer", "shader", "hybrid", "ai", "braille").' },
      },
    },
  },
  {
    name: 'asciify_recipe',
    title: 'Production Asciify recipe & code generator',
    description: 'Returns complete, verified TypeScript/React/CSS production code and design rules for real-world Asciify use cases: `footer-wordmark`, `shader-background`, `hybrid-hero`, `silk-veil-reveal`, `ai-agent-ide`, `voice-orb`, `optical-wave-transition`, `custom-hover-effect` (`defineHover`/`defineClick`/`defineBackground`), `ascii-canvas-editor` (`createAsciiCanvas`), `zero-webgl-dither`, `react-nextjs-setup` (`<AsciiHero>`/`<AsciiBackground>`), `live-media-dropzone`, and `cli-python-server`. Accepts an exact `id` or a free-text `goal`.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          enum: MCP_RECIPES.map(r => r.id),
          description: 'Exact recipe id.',
        },
        goal: {
          type: 'string',
          description: 'Free-text description of what you are building (e.g. "footer wordmark that respects dark background with font hover" or "hybrid shader hero with kanji").',
        },
      },
    },
  },
  {
    name: 'asciify_background_code',
    title: 'Generate & validate Asciify background code',
    description: 'Validates any Asciify background configuration (any of the 25 presets, 11 unified finishes, 20 shader palettes or custom hex colors, 23 character sets, 12 hovers, 8 click effects, clear zone, and optional audio/BPM sync) and returns ready-to-paste Vanilla TS, React (`<AsciiHero>`/`<AsciiBackground>`), Next.js ("use client"), or Web Component code.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['preset'],
      properties: {
        preset: { type: 'string', description: `One of the 25 presets: ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.` },
        finish: { type: 'string', enum: [...MCP_FINISHES], description: 'Unified finish across all 25 backgrounds: plain, ascii, hybrid, grain, gradient, bayer, halftone, mercury, prism, foil, or silk.' },
        palette: { type: 'string', description: `One of the 20 SHADER_PALETTES (${Object.keys(SHADER_PALETTES).join(', ')}), a CSS hex color (#f3ba32), or comma-separated hex stops.` },
        charset: { type: 'string', description: `Named character set (${Object.keys(CHARACTER_SETS).join(', ')}) or custom string.` },
        hover: { type: 'string', enum: [...MCP_CURSORS, 'off'], description: 'Unified pointer hover reaction (same as `cursor`). Default preset own.' },
        cursor: { type: 'string', enum: [...MCP_CURSORS, 'off'], description: 'Alias for `hover`. Default preset own.' },
        click: { type: 'string', enum: [...MCP_CLICKS, 'off'], description: 'Unified click impulse (same as `tap`). Default ring.' },
        tap: { type: 'string', enum: [...MCP_CLICKS, 'off'], description: 'Alias for `click`. Default ring.' },
        clear: { type: 'boolean', description: 'Include scroll-tracked clear-zone protection behind hero typography. Default true.' },
        audio: { type: 'boolean', description: 'Include Web Audio <audio> element binding.' },
        bpm: numSchema('Optional tempo pulse (40-220 BPM) without microphone/audio.', 40, 220),
        framework: { type: 'string', enum: ['react', 'nextjs', 'vanilla', 'web-component'], description: 'Target output framework. Default "react".' },
      },
    },
  },
  {
    name: 'asciify_dither_svg',
    title: 'Generate zero-WebGL SVG & CSS dither pattern',
    description: 'Generates a pure, zero-WebGL tileable SVG dither pattern (bayer4, bayer8, blue-noise, halftone, lines, dots) plus ready-to-paste CSS background properties and data URI. Zero GPU cost, SSR-safe.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: [...MCP_DITHER_PATTERNS], description: 'Pattern geometry. Default "bayer8".' },
        ink: { type: 'string', description: 'Ink CSS color (e.g. "#f4f3ef", "#111110", "currentColor"). Default "#111110".' },
        paper: { type: 'string', description: 'Background CSS color or "transparent". Default "transparent".' },
        density: numSchema('Fill density 0 to 1. Default 0.35.', 0, 1),
        scale: numSchema('Pixel size in CSS px, 1 to 16. Default 2.', 1, 16),
        opacity: numSchema('Ink opacity 0 to 1. Default 1.', 0, 1),
        dotScale: numSchema('Dot radius factor for halftone/dots, 0.2 to 1.1. Default 0.85.', 0.2, 1.1),
      },
    },
  },
  {
    name: 'asciify_fix_diagram',
    title: 'Line up a box-drawing diagram',
    description: 'Lines up a box-drawing or ASCII (+--+) diagram whose edges wander, as diagrams written by language models do: rows pushed out by emoji or CJK characters (two columns each), right edges a space short or long, borders a dash off, in boxes, nested boxes, boxes side by side and tables. Text is never cut.',
    annotations: READ_ONLY,
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string', description: 'The diagram.' } } },
  },
  {
    name: 'asciify_table',
    title: 'A text table that lines up',
    description: 'Rows as a text table whose columns line up, measuring CJK and emoji by the columns they take. Borders: single, rounded, double, heavy, ascii, none, or markdown (a GitHub table).',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['rows'],
      properties: {
        rows: { type: 'array', items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } }, description: 'Rows of cells; the first is the header.' },
        header: { type: 'boolean', description: 'The first row is a header. Default true.' },
        border: { type: 'string', enum: ['single', 'rounded', 'double', 'heavy', 'ascii', 'none', 'markdown'], description: 'Default single.' },
        align: { type: 'string', enum: ['left', 'center', 'right'], description: 'For every column. Default: numbers right, the rest left.' },
        maxColumnWidth: numSchema('Wrap cells wider than this many columns.', 4, 400),
      },
    },
  },
  {
    name: 'asciify_box',
    title: 'Text in a box',
    description: 'Text in a box drawn with box-drawing characters, edges in line whatever it holds, with an optional title in its top border.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'What goes inside; newlines start new lines.' },
        title: { type: 'string' },
        border: { type: 'string', enum: ['rounded', 'single', 'double', 'heavy', 'ascii'], description: 'Default rounded.' },
        width: numSchema('Wrap the text to this many columns.', 4, 400),
        align: { type: 'string', enum: ['left', 'center', 'right'] },
      },
    },
  },
  {
    name: 'asciify_tree',
    title: 'A file tree',
    description: 'A tree drawn with ├── └──, from a list of paths (["src/a.ts", "src/b/c.ts"]) or a nested object.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        paths: { type: 'array', items: { type: 'string' }, description: 'Paths, / between folders.' },
        object: { type: 'object', description: 'A nested object instead: { "src": { "a.ts": null } }.' },
        style: { type: 'string', enum: ['unicode', 'ascii'] },
      },
    },
  },
  {
    name: 'asciify_options',
    title: 'What asciify-engine can do',
    description: 'Lists every valid option across asciify-engine: all 25 backgrounds, 7 Retina finishes, 16 shader palettes, 23 character sets, 20 components, 12 recipes, 19 dither engines, banner fonts, built-in 3D shapes, and documentation topics.',
    annotations: READ_ONLY,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'asciify_docs',
    title: 'asciify-engine documentation',
    description: 'Returns a page of the asciify-engine reference as Markdown: how to add ASCII components, footer wordmarks, shader backgrounds, GPU glyph fields, custom hovers, dithering, and heroes to a website. Start with "skill" for the map of every topic.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['topic'],
      properties: {
        topic: { type: 'string', description: 'A topic name from asciify_options, such as skill, components, kit, glyph-field, applying-asciify, design-matching, hero-finish, looks, cli, headless, or performance.' },
      },
    },
  },
];

const textRes = (value: string): McpToolResult => ({ content: [{ type: 'text', text: value }] });
const errorRes = (value: string): McpToolResult => ({ content: [{ type: 'text', text: value }], isError: true });

const BG_ALIASES: Record<string, string> = {
  field: 'wordField',
  'word-field': 'wordField',
  'shader-arcs': 'shaderArcs',
  'shader-thermal': 'shaderThermal',
  'shader-prism': 'shaderPrism',
  'shader-ribbon': 'shaderRibbon',
  'shader-topo': 'shaderTopo',
  'shader-zine': 'shaderZine',
  'shader-grain': 'shaderGrain',
};

export function findRecipe(id?: string, goal?: string): McpRecipe | null {
  if (id) {
    const exact = MCP_RECIPES.find(r => r.id === id.trim().toLowerCase());
    if (exact) return exact;
  }
  const q = (goal ?? id ?? '').trim().toLowerCase();
  if (!q) return null;
  const words = q.split(/[^a-z0-9]+/).filter(Boolean);
  let best: McpRecipe | null = null;
  let bestScore = 0;
  for (const r of MCP_RECIPES) {
    const hay = `${r.id} ${r.title} ${r.summary} ${r.tags.join(' ')}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (r.id.includes(w)) score += 5;
      if (r.tags.some(t => t === w || t.includes(w))) score += 4;
      if (hay.includes(w)) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return bestScore > 0 ? best : null;
}

export function generateBackgroundCode(input: Json): { ok: true; text: string } | { ok: false; error: string } {
  const rawPreset = typeof input.preset === 'string' ? input.preset.trim() : '';
  const canonicalId = BG_ALIASES[rawPreset] ?? rawPreset;
  const bg = MCP_BACKGROUNDS.find(b => b.id.toLowerCase() === canonicalId.toLowerCase());
  if (!bg) {
    return { ok: false, error: `Unknown preset "${rawPreset}". Valid presets (${MCP_BACKGROUNDS.length}): ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.` };
  }
  const finish = typeof input.finish === 'string' && (MCP_FINISHES as readonly string[]).includes(input.finish)
    ? input.finish as (typeof MCP_FINISHES)[number]
    : bg.defaultFinish;
  const rawPalette = typeof input.palette === 'string' ? input.palette.trim() : '';
  let paletteVal: string | string[] | undefined;
  if (rawPalette) {
    if (isShaderPaletteName(rawPalette)) paletteVal = rawPalette;
    else if (rawPalette.includes(',')) paletteVal = rawPalette.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);
    else paletteVal = rawPalette;
  } else if (finish !== 'plain') {
    paletteVal = bg.defaultPalette ?? 'thermal-violet';
  }
  const charset = typeof input.charset === 'string' && input.charset.trim() ? input.charset.trim() : undefined;
  const rawHover = typeof input.hover === 'string' ? input.hover : typeof input.cursor === 'string' ? input.cursor : undefined;
  const cursor = rawHover !== undefined
    ? (rawHover === 'off' ? false : (MCP_CURSORS as readonly string[]).includes(rawHover) ? rawHover : bg.defaultCursor)
    : bg.defaultCursor;
  const rawClick = typeof input.click === 'string' ? input.click : typeof input.tap === 'string' ? input.tap : undefined;
  const tap = rawClick === 'off'
    ? false
    : rawClick && (MCP_CLICKS as readonly string[]).includes(rawClick)
      ? rawClick
      : 'ring';
  const clear = input.clear !== false;
  const audio = input.audio === true;
  const bpm = typeof input.bpm === 'number' && Number.isFinite(input.bpm) ? Math.max(40, Math.min(220, Math.round(input.bpm))) : undefined;
  const framework = typeof input.framework === 'string' ? input.framework : 'react';

  const optsLines: string[] = [`finish: ${JSON.stringify(finish)}`];
  if (paletteVal !== undefined) optsLines.push(`palette: ${JSON.stringify(paletteVal)}`);
  if (charset) optsLines.push(`charset: ${JSON.stringify(charset)}`);
  optsLines.push(`cursor: ${JSON.stringify(cursor)}`);
  optsLines.push(`tap: ${JSON.stringify(tap)}`);
  if (clear) optsLines.push(`clear: copyEl`);
  if (audio) optsLines.push(`audio: audioEl`);
  if (bpm) optsLines.push(`bpm: ${bpm}`);

  const jsonConfig: Record<string, unknown> = {
    preset: bg.id,
    finish,
    ...(paletteVal !== undefined ? { palette: paletteVal } : {}),
    ...(charset ? { charset } : {}),
    cursor,
    tap,
    ...(clear ? { clear: 'h1, .hero-copy', clearShape: 'text' } : {}),
  };

  let snippet: string;
  if (framework === 'web-component') {
    const attrs = [
      `preset="${bg.id}"`,
      `finish="${finish}"`,
      ...(typeof paletteVal === 'string' ? [`palette="${paletteVal}"`] : []),
      ...(charset ? [`charset="${charset}"`] : []),
      ...(cursor === false ? [`cursor="false"`] : [`cursor="${cursor}"`]),
      ...(clear ? [`clear="h1, .hero-copy"`] : []),
    ].join(' ');
    snippet = `// Register once at startup:\n${imp('{ defineAsciifyBackground }', 'asciify-engine/backgrounds')}\ndefineAsciifyBackground();\n\n<!-- Use in HTML, Astro, Vue, Svelte, or CMS templates -->\n<section style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate">\n  <asciify-background ${attrs}></asciify-background>\n  <div class="hero-copy" style="position:relative;z-index:2">\n    <h1>Your headline</h1>\n  </div>\n</section>`;
  } else if (framework === 'vanilla') {
    snippet = `${imp(`{ background, ${bg.exportName} }`, 'asciify-engine/backgrounds')}\n\nconst heroEl = document.querySelector<HTMLElement>('.hero')!;\n${clear ? "const copyEl = heroEl.querySelector<HTMLElement>('.hero-copy') ?? undefined;\n" : ''}${audio ? "const audioEl = document.querySelector<HTMLAudioElement>('audio') ?? undefined;\n" : ''}const bg = background(heroEl, ${bg.exportName}, {\n  ${optsLines.join(',\n  ')},\n});\n\n// Cleanup:\n// bg.destroy();`;
  } else {
    const directive = framework === 'nextjs' ? `'use client';\n` : '';
    const refDecls = [
      `const hostRef = useRef<HTMLElement>(null);`,
      ...(clear ? [`const copyRef = useRef<HTMLDivElement>(null);`] : []),
      ...(audio ? [`const audioRef = useRef<HTMLAudioElement>(null);`] : []),
    ];
    const reactOpts = optsLines
      .map(l => l.replace('copyEl', 'copyRef.current ?? undefined').replace('audioEl', 'audioRef.current ?? undefined'));
    snippet = `${directive}${imp('{ useEffect, useRef }', 'react')}\n${imp(`{ background, ${bg.exportName} }`, 'asciify-engine/backgrounds')}\n\nexport function ${bg.name.replace(/[^a-zA-Z0-9]/g, '')}Hero() {\n  ${refDecls.join('\n  ')}\n\n  useEffect(() => {\n    const el = hostRef.current;\n    if (!el) return;\n    const handle = background(el, ${bg.exportName}, {\n      ${reactOpts.join(',\n      ')},\n    });\n    return () => handle.destroy();\n  }, []);\n\n  return (\n    <section ref={hostRef} style={{ position: 'relative', minHeight: '80vh', overflow: 'hidden', isolation: 'isolate' }}>\n      ${audio ? '<audio ref={audioRef} src="/track.mp3" crossOrigin="anonymous" />\n      ' : ''}<div ${clear ? 'ref={copyRef} ' : ''}style={{ position: 'relative', zIndex: 2 }}>\n        <h1>Your headline</h1>\n      </div>\n    </section>\n  );\n}`;
  }

  return {
    ok: true,
    text: [
      `# ${bg.name} (\`${bg.id}\`, group: ${bg.group})`,
      bg.summary,
      '',
      '```tsx',
      snippet,
      '```',
      '',
      'Validated JSON config (for `mountBackground` / CMS / `<asciify-background>`):',
      '```json',
      JSON.stringify(jsonConfig, null, 2),
      '```',
    ].join('\n'),
  };
}

export interface CreateMcpHandlerOptions {
  version: string;
  mode: 'stdio' | 'http';
  docs: McpDocsProvider;
  extraTools?: readonly McpToolDef[];
  onExtraToolCall?: (name: string, input: Json) => Promise<McpToolResult | null>;
}

export function createMcpHandler(options: CreateMcpHandlerOptions) {
  const allTools: McpToolDef[] = [...CORE_MCP_TOOLS, ...(options.extraTools ?? [])];

  const catalogPayload = (section = 'all', query = '') => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    if (section === 'backgrounds') {
      return { finishes: MCP_FINISHES, cursors: MCP_CURSORS, backgrounds: MCP_BACKGROUNDS.filter(b => match(`${b.id} ${b.name} ${b.group} ${b.summary}`)) };
    }
    if (section === 'components') {
      return { components: MCP_COMPONENTS.filter(c => match(`${c.id} ${c.title} ${c.category} ${c.summary} ${c.exportName}`)) };
    }
    if (section === 'palettes') {
      return { palettes: Object.fromEntries(Object.entries(SHADER_PALETTES).filter(([k]) => match(k))) };
    }
    if (section === 'charsets') {
      return { charsets: Object.fromEntries(Object.entries(CHARACTER_SETS).filter(([k, v]) => match(`${k} ${v.label}`)).map(([k, v]) => [k, { label: v.label, chars: v.chars }])) };
    }
    if (section === 'finishes') {
      return {
        finishes: {
          plain: 'Pure transparent ASCII/dot glyph field over your own page background or custom single ink.',
          ascii: 'Full-color Retina shader gradient rendered through crisp shape-matched characters.',
          hybrid: '35mm matte analog grain + etched bright glyphs over multi-stop Retina shaders.',
          grain: 'Tactile 24fps monochrome silver-halide film grain over full-color Retina shaders.',
          gradient: 'Smooth continuous darkroom shader bands at native Retina pixel resolution.',
          bayer: 'Ordered 8×8 Bayer dither matrix quantizing the live GPU shader.',
          halftone: '45° angled print halftone dots over the live GPU shader.',
          mercury: 'Physically-based liquid sterling chrome with beveled glyph speculars.',
          prism: 'Optical Cauchy RGB dispersion glass tiles with micro-glyph etching.',
          foil: 'Blind-embossed cotton rag paper with anisotropic 24K champagne gold leaf.',
          silk: 'Structure-tensor contour-flowing satin ribbons with iridescent glyphs.',
        },
        supportedAcross: 'All 25 backgrounds equally (7 shaders, 3 editorial, 4 organic sims, 4 ambient, 4 geometric, 3 tech).',
      };
    }
    if (section === 'dither') {
      return { svgPatterns: MCP_DITHER_PATTERNS, imageEngines: MCP_DITHER_ENGINES };
    }
    if (section === 'recipes') {
      return { recipes: MCP_RECIPES.filter(r => match(`${r.id} ${r.title} ${r.tags.join(' ')} ${r.summary}`)).map(({ id, title, tags, summary }) => ({ id, title, tags, summary })) };
    }
    return {
      version: options.version,
      endpoint: options.mode === 'http' ? 'https://asciify.org/mcp' : 'stdio (npx -y asciify-engine mcp)',
      onePromptSetup: MCP_ONE_PROMPT_SETUP,
      counts: {
        backgrounds: MCP_BACKGROUNDS.length,
        finishes: MCP_FINISHES.length,
        hovers: MCP_CURSORS.length,
        clicks: MCP_CLICKS.length,
        shaderPalettes: Object.keys(SHADER_PALETTES).length,
        charsets: Object.keys(CHARACTER_SETS).length,
        components: MCP_COMPONENTS.length,
        ditherEngines: MCP_DITHER_ENGINES.length,
        recipes: MCP_RECIPES.length,
      },
      finishes: MCP_FINISHES,
      cursors: MCP_CURSORS,
      clicks: MCP_CLICKS,
      shaderPalettes: Object.keys(SHADER_PALETTES),
      charsets: Object.keys(CHARACTER_SETS),
      backgrounds: MCP_BACKGROUNDS.filter(b => match(`${b.id} ${b.name} ${b.group} ${b.summary}`)).map(({ id, name, group, defaultFinish }) => ({ id, name, group, defaultFinish })),
      components: MCP_COMPONENTS.filter(c => match(`${c.id} ${c.title} ${c.category} ${c.summary}`)).map(({ id, exportName, title, category }) => ({ id, exportName, title, category })),
      recipes: MCP_RECIPES.filter(r => match(`${r.id} ${r.title} ${r.tags.join(' ')}`)).map(({ id, title }) => ({ id, title })),
    };
  };

  async function callTool(name: string, input: Json): Promise<McpToolResult> {
    if (options.onExtraToolCall) {
      const extra = await options.onExtraToolCall(name, input);
      if (extra) return extra;
    }
    switch (name) {
      case 'asciify_catalog': {
        const section = typeof input.section === 'string' ? input.section : 'all';
        const query = typeof input.query === 'string' ? input.query : '';
        return textRes(JSON.stringify(catalogPayload(section, query), null, 2));
      }
      case 'asciify_recipe': {
        const id = typeof input.id === 'string' ? input.id : undefined;
        const goal = typeof input.goal === 'string' ? input.goal : undefined;
        const recipe = findRecipe(id, goal);
        if (!recipe) {
          return errorRes(`No matching recipe. Available recipes: ${MCP_RECIPES.map(r => `${r.id} (${r.title})`).join('; ')}.`);
        }
        return textRes([
          `# ${recipe.title}`,
          recipe.summary,
          '',
          '## Key implementation rules',
          ...recipe.notes.map(n => `- ${n}`),
          '',
          '## Code',
          '```tsx',
          recipe.code,
          '```',
        ].join('\n'));
      }
      case 'asciify_background_code': {
        const out = generateBackgroundCode(input);
        return out.ok ? textRes(out.text) : errorRes(out.error);
      }
      case 'asciify_dither_svg': {
        const kind = typeof input.kind === 'string' && (MCP_DITHER_PATTERNS as readonly string[]).includes(input.kind)
          ? input.kind as DitherPatternKind
          : 'bayer8';
        const opts = {
          kind,
          ink: typeof input.ink === 'string' ? input.ink : '#111110',
          paper: typeof input.paper === 'string' ? input.paper : 'transparent',
          density: typeof input.density === 'number' ? input.density : 0.35,
          scale: typeof input.scale === 'number' ? input.scale : 2,
          opacity: typeof input.opacity === 'number' ? input.opacity : 1,
          dotScale: typeof input.dotScale === 'number' ? input.dotScale : 0.85,
        };
        const svg = ditherPatternSvg(opts);
        const dataUri = ditherPatternDataUri(opts);
        const css = ditherPatternCss(opts);
        return textRes(JSON.stringify({ options: opts, svg, dataUri, css }, null, 2));
      }
      case 'asciify_fix_diagram': {
        if (typeof input.text !== 'string') return errorRes('Give `text`, the diagram.');
        return textRes(fixDiagram(input.text).text);
      }
      case 'asciify_table': {
        if (!Array.isArray(input.rows) || !input.rows.every(Array.isArray)) return errorRes('Give `rows`, an array of rows, each an array of cells.');
        return textRes(table(input.rows as (string | number | boolean | null)[][], {
          header: input.header !== false,
          border: (input.border as BorderStyle | 'markdown') ?? 'single',
          ...(typeof input.align === 'string' ? { align: input.align as 'left' | 'center' | 'right' } : {}),
          ...(typeof input.maxColumnWidth === 'number' ? { maxColumnWidth: input.maxColumnWidth } : {}),
        }));
      }
      case 'asciify_box': {
        if (typeof input.text !== 'string') return errorRes('Give `text`, what goes inside.');
        return textRes(box(input.text, {
          border: (input.border as BorderStyle) ?? 'rounded',
          ...(typeof input.title === 'string' ? { title: input.title } : {}),
          ...(typeof input.width === 'number' ? { width: input.width } : {}),
          ...(typeof input.align === 'string' ? { align: input.align as 'left' | 'center' | 'right' } : {}),
        }));
      }
      case 'asciify_tree': {
        const source = Array.isArray(input.paths)
          ? (input.paths as string[])
          : input.object && typeof input.object === 'object'
            ? (input.object as Record<string, unknown>)
            : null;
        if (!source) return errorRes('Give `paths` (a list of paths) or `object` (a nested object).');
        return textRes(tree(source, { style: input.style === 'ascii' ? 'ascii' : 'unicode' }));
      }
      case 'asciify_options': {
        const sets = Object.entries(CHARACTER_SETS).map(([name, set]) => `${name} (${set.label}): ${JSON.stringify(set.chars)}`);
        const docTopics = await options.docs.listTopics();
        return textRes([
          `Asciify Engine v${options.version} (${options.mode === 'http' ? 'Hosted Streamable HTTP https://asciify.org/mcp — for local binary image/GIF/video/3D/FIGlet conversion run `npx -y asciify-engine mcp`' : 'Local stdio MCP'})`,
          `Backgrounds (25): ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.`,
          `Unified Finishes (11, all 25 backgrounds): ${MCP_FINISHES.join(', ')}.`,
          `Shader Palettes (${Object.keys(SHADER_PALETTES).length}): ${Object.keys(SHADER_PALETTES).join(', ')}.`,
          `Unified Hovers (12): ${MCP_CURSORS.join(', ')}.`,
          `Unified Clicks (8): ${MCP_CLICKS.join(', ')}.`,
          `Custom Authoring: defineHover(), defineClick(), defineBackground() (scene/simulation/shader/paint/source), defineEffect(), plus createAsciiCanvas() in asciify-engine/canvas.`,
          `Flagship UI Components (20): ${MCP_COMPONENTS.map(c => `${c.id} (${c.exportName})`).join(', ')}.`,
          `Production Recipes (asciify_recipe): ${MCP_RECIPES.map(r => r.id).join(', ')}.`,
          `Zero-WebGL SVG Dither Patterns (asciify_dither_svg): ${MCP_DITHER_PATTERNS.join(', ')}.`,
          `OKLab Dither Engines (19): ${MCP_DITHER_ENGINES.join(', ')}.`,
          `Character sets (${sets.length}):\n${sets.map(s => `- ${s}`).join('\n')}`,
          `Banner fonts (${MCP_BANNER_FONTS.length}): ${MCP_BANNER_FONTS.join(', ')}.`,
          `Built-in 3D shapes: ${MODEL_SHAPES.join(', ')}.`,
          `Documentation topics (asciify_docs): ${docTopics.join(', ')}.`,
        ].join('\n\n'));
      }
      case 'asciify_docs': {
        const topic = typeof input.topic === 'string' ? input.topic.trim().replace(/\.md$/, '').toLowerCase() : '';
        const known = await options.docs.listTopics();
        if (!known.includes(topic)) return errorRes(`No topic "${topic}". Topics: ${known.join(', ')}.`);
        const md = await options.docs.readTopic(topic);
        if (!md) return errorRes('The documentation is not available here. Read it at https://asciify.org/skill.');
        return textRes(md.replace(/\]\((?:references\/)?([\w-]+)\.md(#[\w-]*)?\)/g, (_, name: string) => `](asciify_docs topic "${name}")`));
      }
      default:
        throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
    }
  }

  async function listResources() {
    const docTopics = await options.docs.listTopics();
    return [
      { uri: 'asciify://skill', name: 'SKILL.md', title: 'Asciify Engine Agent Skill', description: 'Complete map of asciify-engine entries, design rules, backgrounds, components, and workflows.', mimeType: 'text/markdown' },
      { uri: 'asciify://catalog', name: 'catalog.json', title: 'Asciify v5 Structured Catalog', description: 'JSON catalog of all 25 backgrounds, 7 Retina finishes, 16 shader palettes, 23 charsets, 20 components, and 12 production recipes.', mimeType: 'application/json' },
      ...docTopics.filter(t => t !== 'skill').map(t => ({
        uri: `asciify://docs/${t}`,
        name: `${t}.md`,
        title: `Asciify reference: ${t}`,
        description: `Markdown reference guide for ${t}.`,
        mimeType: 'text/markdown',
      })),
    ];
  }

  async function readResource(uri: string) {
    if (uri === 'asciify://catalog') {
      return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(catalogPayload('all'), null, 2) }] };
    }
    if (uri === 'asciify://skill') {
      const md = await options.docs.readTopic('skill');
      if (!md) throw Object.assign(new Error('SKILL.md not available'), { code: -32002 });
      return { contents: [{ uri, mimeType: 'text/markdown', text: md }] };
    }
    const match = /^asciify:\/\/docs\/([\w-]+)$/.exec(uri);
    if (match) {
      const md = await options.docs.readTopic(match[1]);
      if (!md) throw Object.assign(new Error(`Unknown docs resource: ${uri}`), { code: -32002 });
      return { contents: [{ uri, mimeType: 'text/markdown', text: md }] };
    }
    throw Object.assign(new Error(`Unknown resource URI: ${uri}`), { code: -32002 });
  }

  function getPrompt(name: string, args: Json) {
    const def = MCP_PROMPTS.find(p => p.name === name);
    if (!def) throw Object.assign(new Error(`Unknown prompt: ${name}`), { code: -32602 });
    if (name === 'add-footer-wordmark') {
      const brand = typeof args.brand === 'string' && args.brand.trim() ? args.brand.trim() : 'asciify';
      const font = typeof args.font === 'string' && args.font.trim() ? args.font.trim() : 'our display font';
      const hover = typeof args.hover === 'string' && args.hover.trim() ? args.hover.trim() : 'fluid';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_recipe with id "footer-wordmark", then implement a reactive footer wordmark for "${brand}" using ${font}. Keep the canvas transparent so it respects our site's real light/dark background, inherit theme ink, trigger "${hover}" hover physics strictly across the font letterform area, load the font before mount, mount lazily with IntersectionObserver, and respect prefers-reduced-motion.`,
          },
        }],
      };
    }
    if (name === 'add-shader-background') {
      const preset = typeof args.preset === 'string' && args.preset.trim() ? args.preset.trim() : 'shaderArcs';
      const finish = typeof args.finish === 'string' && args.finish.trim() ? args.finish.trim() : 'hybrid';
      const palette = typeof args.palette === 'string' && args.palette.trim() ? args.palette.trim() : 'thermal-violet';
      const charset = typeof args.charset === 'string' && args.charset.trim() ? args.charset.trim() : 'braille';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_background_code with preset "${preset}", finish "${finish}", palette "${palette}", and charset "${charset}". Integrate it behind our hero section with scroll-tracked headline clear-zone protection and clean destroy() teardown.`,
          },
        }],
      };
    }
    if (name === 'add-ai-agent-ui') {
      const surface = typeof args.surface === 'string' && args.surface.trim() ? args.surface.trim() : 'all';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_recipe with id "ai-agent-ide" (and "voice-orb" / "silk-veil-reveal" if needed for "${surface}"). Build clean desktop agent-IDE surfaces (not CLI terminal chrome) using Asciify's phototypeset streamText({ transition: "ink", inlineCode: true }) and full-width edge-feathered thinking({ indicator, style: "pulse", shimmer: true }).`,
          },
        }],
      };
    }
    const client = typeof args.client === 'string' && args.client.trim() ? args.client.trim() : 'all';
    return {
      description: def.description,
      messages: [{
        role: 'user',
        content: {
          type: 'text',
          text: `Configure Asciify MCP for ${client}: ${MCP_ONE_PROMPT_SETUP}`,
        },
      }],
    };
  }

  /** Handles a single JSON-RPC 2.0 request object; returns null for notifications (no id). */
  async function handleRequest(message: Json): Promise<Json | null> {
    const { id, method } = message as { id?: string | number | null; method?: string };
    const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Json;
    const isNotification = id === undefined;
    const ok = (result: unknown): Json | null => (isNotification ? null : { jsonrpc: '2.0', id, result });
    const err = (code: number, msg: string): Json | null => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message: msg } });

    try {
      switch (method) {
        case 'initialize': {
          const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : MCP_PROTOCOLS[0];
          const negotiated = (MCP_PROTOCOLS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOLS[0];
          return ok({
            protocolVersion: negotiated,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: 'asciify-engine',
              title: 'Asciify Engine MCP',
              version: options.version,
            },
            instructions:
              'Complete Asciify Engine v5.2 server: 25 GPU backgrounds with 11 unified finishes (plain, ascii, hybrid, grain, gradient, bayer, halftone, mercury, prism, foil, silk), 12 unified hovers, 8 unified clicks, zero-GLSL or GLSL custom authoring (defineHover, defineClick, defineBackground), drop-in React (<AsciiHero>, <AsciiBackground>, <AsciiField>), multi-layer ASCII editor (asciify-engine/canvas), 20 shader palettes, 23 character sets, 20 flagship UI components (including background-respecting reactive footer wordmarks with font-area hovers, Silk Veil, Voice Orb, and desktop Agent-IDE AI Token Stream & Reasoning Pulse), zero-WebGL SVG dither generator, diagram/table/box/tree formatters, and full skill documentation. Call asciify_catalog or asciify_recipe before writing Asciify code.',
          });
        }
        case 'ping':
          return ok({});
        case 'tools/list':
          return ok({ tools: allTools });
        case 'tools/call':
          return ok(await callTool(String(params.name ?? ''), (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Json));
        case 'resources/list':
          return ok({ resources: await listResources() });
        case 'resources/read':
          return ok(await readResource(String(params.uri ?? '')));
        case 'prompts/list':
          return ok({ prompts: MCP_PROMPTS });
        case 'prompts/get':
          return ok(getPrompt(String(params.name ?? ''), (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Json));
        default:
          if (typeof method === 'string' && method.startsWith('notifications/')) return null;
          return err(-32601, `Method not found: ${String(method)}`);
      }
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      return err(typeof code === 'number' ? code : -32603, (e as Error)?.message ?? String(e));
    }
  }

  return {
    tools: allTools,
    handleRequest,
    listResources,
    readResource,
    catalogPayload,
  };
}
