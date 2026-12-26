import { box, fixDiagram, table, tree, type BorderStyle } from './diagram';
import { ditherPatternCss, ditherPatternDataUri, ditherPatternSvg, type DitherPatternKind } from './kit/dither-pattern';
import { isShaderPaletteName, SHADER_PALETTES } from './kit/shader-palettes';
import { MODEL_SHAPES } from './model/shapes';
import { CHARACTER_SETS } from './studio/characters';
import { DITHER_ALGORITHMS, STUDIO_PALETTES } from './studio/model';
import { PALETTES } from './taxonomy';

/**
 * Pure, runtime-agnostic Model Context Protocol (MCP) server core for asciify-engine.
 * Runs identically in Node.js (`npx -y asciify-engine mcp` over stdio) and edge runtimes
 * (`https://asciify.org/mcp` Streamable HTTP on Cloudflare Workers), with zero external dependencies
 * and zero `node:` imports.
 */

export const MCP_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

export const MCP_FINISHES = ['plain', 'ascii', 'hybrid', 'grain', 'gradient', 'bayer', 'halftone', 'mercury', 'prism', 'foil', 'silk'] as const;
export const MCP_CURSORS = ['trail', 'fluid', 'lantern', 'loupe', 'reveal', 'gravity', 'ripple', 'scatter', 'liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold'] as const;
export const MCP_CLICKS = ['ring', 'surface', 'depth', 'liquid-glass', 'gold-bloom', 'ink-drop', 'silk-sweep', 'glyph-decode'] as const;
export const MCP_MARKS = [
  'glyph', 'dot', 'pixel', 'mosaic', 'lego', 'voxel', 'disco', 'dither', 'hex', 'led', 'cmyk',
  'stipple', 'engraving', 'crosshatch', 'woodblock', 'risograph', 'pointillism', 'inlay', 'tick', 'bayer', 'blue-noise',
  'braille', 'octant',
] as const;
/** Exact 56 Studio & GPU kit render styles supported by `setGlobalLook({ style })` (`KIT_STYLES`). */
export const MCP_KIT_STYLES = [
  'ascii', 'blocks', 'braille', 'octant', 'dots', 'lines', 'cross', 'diagonal', 'diamond', 'inlay', 'tick', 'mixed',
  'pixel', 'mosaic', 'lego', 'voxel', 'disco', 'dither', 'bayer', 'blue-noise', 'hex', 'led', 'cmyk',
  'stipple', 'engraving', 'crosshatch', 'woodblock', 'risograph', 'pointillism',
  'mercury', 'prism', 'foil', 'silk', 'foveated', 'intaglio', 'keycap', 'topography', 'flow', 'truchet',
  'schematic', 'sketch', 'neon', 'neongrid', 'lattice', 'isometric', 'thermal', 'cyanotype', 'duotone',
  'warhol', 'lofi', 'comic', 'posterize', 'mezzotint', 'pixelsort', 'anaglyph', 'glitch',
] as const;
export const MCP_DITHER_PATTERNS: readonly DitherPatternKind[] = ['bayer4', 'bayer8', 'blue-noise', 'halftone', 'lines', 'dots'] as const;
/** Exact 19 Studio/OKLab dither engines (matches `DITHER_ALGORITHMS` excluding `'none'`). */
export const MCP_DITHER_ENGINES = [
  'floyd-steinberg', 'atkinson', 'stucki', 'sierra', 'sierra-lite', 'burkes', 'jarvis', 'riemersma',
  'bayer2', 'bayer4', 'bayer8', 'bayer16', 'blue-noise', 'noise', 'halftone',
  'lines', 'vertical-lines', 'diagonal-lines', 'radial',
] as const;
export const MCP_BANNER_FONTS = [
  'Standard', 'Slant', 'Small', 'Big', 'Banner', 'Block', 'Bubble', 'Digital', 'Doom', 'Lean',
  'Mini', 'Script', 'Shadow', 'Speed', 'Star Wars', 'Stop', 'Straight', 'Thin', '3-D', 'Univers',
  'Wavy', 'ANSI Shadow', 'Colossal', 'Banner3', 'Isometric1', 'Ghost', 'Graffiti', 'Larry 3D',
  'Ogre', 'Bloody', 'Cyberlarge',
] as const;

export const MCP_DEFAULT_VERSION = '5.9.0' as const;

/** Exact 26 published tree-shaken entry points in `asciify-engine` v5.7.0 (`package.json` exports). */
export const MCP_ENTRY_POINTS = [
  'asciify-engine',
  'asciify-engine/core',
  'asciify-engine/headless',
  'asciify-engine/canvas',
  'asciify-engine/glyph-net',
  'asciify-engine/model',
  'asciify-engine/decode',
  'asciify-engine/diagram',
  'asciify-engine/mcp',
  'asciify-engine/hover',
  'asciify-engine/studio',
  'asciify-engine/field',
  'asciify-engine/backgrounds',
  'asciify-engine/components',
  'asciify-engine/kit',
  'asciify-engine/react',
  'asciify-engine/vue',
  'asciify-engine/svelte',
  'asciify-engine/angular',
  'asciify-engine/astro',
  'asciify-engine/solid',
  'asciify-engine/elements',
  'asciify-engine/elements/auto',
  'asciify-engine/video',
  'asciify-engine/terminal',
  'asciify-engine/live',
] as const;

export const MCP_BACKGROUND_FRAMEWORKS = [
  'react', 'nextjs', 'remotion', 'hyperframes', 'vanilla', 'vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'html', 'web-component', 'web-components', 'shadcn',
] as const;
export type McpBackgroundFramework = (typeof MCP_BACKGROUND_FRAMEWORKS)[number];

export const MCP_COMPONENT_FRAMEWORKS = [
  'vanilla', 'react', 'nextjs', 'shadcn', 'vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'web-components',
] as const;
export type McpComponentFramework = (typeof MCP_COMPONENT_FRAMEWORKS)[number];

/** Exact 27 shadcn registry items published in `https://asciify.org/r/registry.json` (all 25 flagship components + 2 dither utilities). */
export const MCP_SHADCN_ITEMS = [
  'ascii-hero',
  'asciify-background',
  'asciify-globe',
  'dither-gradient',
  'dither-image',
  'dither-pattern',
  'dither-studio',
  'wave-transition',
  'wrapped-field',
  'silk-veil',
  'voice-orb',
  'text-decode',
  'ascii-wordmark',
  'ascii-compare',
  'spatial-relight',
  'luxury-field',
  'glyph-odometer',
  'stream-text',
  'dual-reality',
  'variable-copy',
  'morph-hero',
  'image-accordion',
  'ascii-video',
  'ascii-dropzone',
  'ascii-disintegrate',
  'ascii-chart',
  'ai-thinking',
] as const;

/** Verified shadcn registry lookup slugs for component codegen (`https://asciify.org/r/<slug>.json` / `@asciify/<slug>`). */
export const MCP_SHADCN_REGISTRY: Readonly<Record<string, string>> = {
  'ascii-hero': 'ascii-hero',
  'hero-background': 'asciify-background',
  'asciify-background': 'asciify-background',
  'silk-veil': 'silk-veil',
  'wave-transition': 'wave-transition',
  'wrapped-field': 'wrapped-field',
  'dither-image': 'dither-image',
  'dither-glow': 'dither-gradient',
  'dither-gradient': 'dither-gradient',
  'dither-pattern': 'dither-pattern',
  'dither-studio': 'dither-studio',
  'ascii-globe': 'asciify-globe',
  'asciify-globe': 'asciify-globe',
  'ascii-compare': 'ascii-compare',
  'image-compare': 'ascii-compare',
  'text-decode': 'text-decode',
  'glyph-odometer': 'glyph-odometer',
  wordmark: 'ascii-wordmark',
  'ascii-wordmark': 'ascii-wordmark',
  'voice-field': 'voice-orb',
  'voice-orb': 'voice-orb',
  'stream-text': 'stream-text',
  'spatial-relight': 'spatial-relight',
  'luxury-field': 'luxury-field',
  'dual-reality': 'dual-reality',
  'variable-copy': 'variable-copy',
  'morph-hero': 'morph-hero',
  'image-accordion': 'image-accordion',
  video: 'ascii-video',
  'ascii-video': 'ascii-video',
  'ascii-dropzone': 'ascii-dropzone',
  'ascii-disintegrate': 'ascii-disintegrate',
  'ascii-chart': 'ascii-chart',
  thinking: 'ai-thinking',
  'ai-thinking': 'ai-thinking',
};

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
  { id: 'shaderThermal', exportName: 'shaderThermal', name: 'Thermal Ribbons', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-lime', defaultCursor: 'ripple', summary: 'Diagonal false-color thermal ribbons across calm matte grain.' },
  { id: 'shaderPrism', exportName: 'shaderPrism', name: 'Thermal Prism', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'thermal-prism', defaultCursor: 'ripple', summary: 'Curved full-spectrum thermal crescents in analog film grain.' },
  { id: 'shaderRibbon', exportName: 'shaderRibbon', name: 'Shader Ribbon', group: 'shaders', defaultFinish: 'hybrid', defaultPalette: 'wrapped-acid', defaultCursor: 'fluid', summary: 'Liquid multi-stop ribbons etched in ASCII, Kanji, Braille, or grain.' },
  { id: 'shaderGrain', exportName: 'shaderGrain', name: 'Film Grain', group: 'shaders', defaultFinish: 'grain', defaultPalette: 'riso-vermilion', defaultCursor: 'fluid', summary: 'Tactile 35mm analog film grain over sweeping shader folds.' },
  { id: 'shaderTopo', exportName: 'shaderTopo', name: 'Shader Topo', group: 'shaders', defaultFinish: 'ascii', defaultPalette: 'wrapped-solar', defaultCursor: 'fluid', summary: 'Full-color seismic contours rendered in any Asciify character set.' },
  { id: 'shaderZine', exportName: 'shaderZine', name: 'Shader Zine', group: 'shaders', defaultFinish: 'halftone', defaultPalette: 'aurora', defaultCursor: 'ripple', summary: 'Kinetic orbital shader plates in halftone, Bayer dither, or glyphs.' },
  { id: 'topographic', exportName: 'topographic', name: 'Topographic', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Domain-warped elevation contours that bend with your cursor.' },
  { id: 'ribbon', exportName: 'ribbon', name: 'Ribbon', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Sweeping liquid folds rendered in any character set or unified finish.' },
  { id: 'zine', exportName: 'zine', name: 'Zine', group: 'editorial', defaultFinish: 'plain', defaultCursor: 'ripple', summary: '45° halftone moire orbitals in dots, Bayer, grain, or glyphs.' },
  { id: 'shockwave', exportName: 'shockwave', name: 'Shockwave', group: 'organic', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Wind streaks steered by the cursor; clicks send expanding rings.' },
  { id: 'estuary', exportName: 'estuary', name: 'Estuary', group: 'organic', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Advected currents of letters illuminated by pointer flow.' },
  { id: 'capillary', exportName: 'capillary', name: 'Capillary', group: 'organic', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Branching organic veins that light up where you touch.' },
  { id: 'fluid', exportName: 'fluid', name: 'Fluid', group: 'organic', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Navier-Stokes liquid folds behind your cursor with all 11 finishes.' },
  { id: 'swell', exportName: 'swell', name: 'Swell', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Dots or characters breathing in slow ocean swells.' },
  { id: 'drift', exportName: 'drift', name: 'Drift', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Quiet drifting field that parts cleanly around page content.' },
  { id: 'halo', exportName: 'halo', name: 'Halo', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'lantern', summary: 'Seamless 360° luminous corona framed around your headline.' },
  { id: 'caustics', exportName: 'caustics', name: 'Caustics', group: 'ambient', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Refracted light filaments rippling across moving water.' },
  { id: 'contour', exportName: 'contour', name: 'Contour', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'trail', summary: 'Architectural survey contour lines drifting across the canvas.' },
  { id: 'ripple', exportName: 'ripple', name: 'Ripple', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'ripple', summary: 'Concentric interference rings radiating from your pointer.' },
  { id: 'mesh', exportName: 'mesh', name: 'Mesh', group: 'geometric', defaultFinish: 'plain', defaultCursor: 'fluid', summary: 'Smooth multi-lobe gradient mesh in characters or any unified finish.' },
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
  { id: 'wrapped-field', exportName: 'wrappedField', entry: 'asciify-engine/backgrounds', title: 'Editorial Audio Shader Field', category: 'Shaders', summary: 'Audio-reactive full-color procedural shader plate across all 11 unified finishes (grain, hybrid, ascii, bayer, halftone, mercury, prism, foil, silk).', keyOptions: ['style', 'finish', 'palette', 'charset', 'audio', 'bpm'] },
  { id: 'ascii-compare', exportName: 'compare', entry: 'asciify-engine/components', title: 'Photo to ASCII Lens', category: 'Media', summary: 'Draggable split-lens slider comparing an original image against its live GPU ASCII conversion.', keyOptions: ['image', 'position', 'look', 'onChange'] },
  { id: 'dither-image', exportName: 'ditherImage', entry: 'asciify-engine/components', title: 'OKLab Dither Image', category: 'Media', summary: 'Dual-mode image dithering: zero-WebGL OKLab Canvas2D across all 19 dither engines when `algorithm` is set (floyd-steinberg, atkinson, riemersma, blue-noise, bayer2–16, halftone, lines, radial), OR WebGL2 `mark`/`tones`/`reveal` when `algorithm` is omitted.', keyOptions: ['src', 'algorithm', 'palette', 'colorSpace', 'linear', 'serpentine', 'scale', 'amount', 'threshold', 'mark', 'tones', 'reveal'] },
  { id: 'ascii-globe', exportName: 'globe', entry: 'asciify-engine/components', title: '3D Interactive Ripple & Country Globe', category: 'Media', summary: 'Crisp 1-bit Retina & optical 3D globe with 0.333° Natural Earth 1:50m continents, 200 selectable countries with exact border flood highlights, 3D geodesic ripple shockwaves, spring drop pins, curved radial country dial, dome/full layouts, great-circle arcs, and 8 render modes.', keyOptions: ['layout', 'dial', 'country', 'ripple', 'hover', 'mode', 'accent', 'markers', 'arcs', 'selectOnClick'] },
  { id: 'hero-background', exportName: 'background', entry: 'asciify-engine/backgrounds', title: 'Interactive Hero Canvas', category: 'Shaders', summary: 'Full-viewport GPU background from any of the 25 presets with all 11 unified finishes, 12 hovers, 8 clicks, deterministic video frame/fps support, and headline clear zones.', keyOptions: ['finish', 'palette', 'charset', 'clear', 'hover', 'click', 'mark', 'post', 'depth', 'frame', 'fps', 'seed'] },
  { id: 'morph-hero', exportName: 'morphField', entry: 'asciify-engine/components', title: 'Sculptural 3D Morph', category: 'Reveals', summary: 'Live GPU glyph morph transitions between images, portraits, or 3D renders.', keyOptions: ['sources', 'hold', 'transition', 'autoplay', 'fit', 'look'] },
  { id: 'dither-glow', exportName: 'ditherGradient', entry: 'asciify-engine/components', title: 'Bayer Dither Gradient', category: 'Shaders', summary: 'Crisp 8×8 Bayer & tick-screen dithered ambient lighting surfaces with pointer light response.', keyOptions: ['lights', 'colors', 'base', 'motion', 'follow', 'pointer', 'layer'] },
  { id: 'image-accordion', exportName: 'accordion', entry: 'asciify-engine/components', title: 'Editorial Photo Accordion', category: 'Media', summary: 'Multi-panel image accordion where closed strips render live ASCII and open panels reveal sharp photography.', keyOptions: ['images', 'open', 'duration', 'onChange', 'look'] },
  { id: 'video', exportName: 'asciiVideo', entry: 'asciify-engine/components', title: 'Live ASCII Video', category: 'Media', summary: '60fps GPU video-to-ASCII renderer with optical flowLock temporal stability, poster fallback, and play/pause transport.', keyOptions: ['src', 'autoplay', 'poster', 'flowLock', 'color', 'look'] },
  { id: 'ascii-disintegrate', exportName: 'disintegrate', entry: 'asciify-engine/components', title: 'Disintegrate to Glyphs', category: 'Reveals', summary: 'Shatters a card, row, or photo into drifting GPU characters and collapses cleanly.', keyOptions: ['duration', 'collapse', 'remove', 'host', 'look'] },
  { id: 'text-decode', exportName: 'decode', entry: 'asciify-engine/components', title: 'Kinetic Text Decode', category: 'Typography', summary: 'Editorial headline scramble decode in optical ASCII or multilingual alphabets with scroll/hover replay.', keyOptions: ['scramble', 'cycle', 'duration', 'replayOnHover', 'trigger', 'settle'] },
  { id: 'wordmark', exportName: 'wordmark', entry: 'asciify-engine/components', title: 'Reactive Footer Wordmark', category: 'Typography', summary: 'Background-respecting transparent GPU wordmark whose fluid/trail hover reacts strictly over the font letterform area.', keyOptions: ['text', 'font', 'fontWeight', 'artHeight', 'assemble', 'ink', 'look'] },
  { id: 'ascii-chart', exportName: 'blockChart', entry: 'asciify-engine/components', title: 'Character Block Chart', category: 'Typography', summary: 'Interactive bar chart drawn in whole-cell characters with pointer & keyboard scrubbing.', keyOptions: ['values', 'labels', 'max', 'onHover', 'ink', 'look'] },
  { id: 'glyph-odometer', exportName: 'odometer', entry: 'asciify-engine/components', title: 'Glyph Odometer', category: 'Typography', summary: 'Mechanical rolling counter that spins changed digits through glyph drums into tabular numerals.', keyOptions: ['value', 'format', 'face', 'duration', 'stagger', 'glyphs'] },
  { id: 'voice-field', exportName: 'voiceOrb', entry: 'asciify-engine/components', title: 'Voice & Audio Orb', category: 'AI Surfaces', summary: 'Self-contained WebGL2 3D geodesic & shader voice orb with 6 voice states and live mic / <audio> sync.', keyOptions: ['style', 'mode', 'palette', 'audio'] },
  { id: 'ascii-dropzone', exportName: 'dropzone', entry: 'asciify-engine/components', title: 'Live Photo Dropzone', category: 'Media', summary: 'Drag-and-drop photo converter supporting PNG, JPEG, WebP, and iOS HEIC with ASCII/Photo preview toggle.', keyOptions: ['onImage', 'onError', 'preview', 'develop', 'look'] },
  { id: 'stream-text', exportName: 'streamText', entry: 'asciify-engine/components', title: 'AI Token Stream', category: 'AI Surfaces', summary: 'Agent-IDE phototypeset optical exposure streaming (ink, shutter, decode) with inlineCode chips and laser beam caret.', keyOptions: ['transition', 'inlineCode', 'headColor', 'caret', 'roll', 'stagger'] },
  { id: 'thinking', exportName: 'thinking', entry: 'asciify-engine/components', title: 'AI Reasoning Pulse', category: 'AI Surfaces', summary: 'Agent-IDE reasoning surface with full-width edge-feathered HiDPI optical field (pulse/matrix/spectrum/scan), specular label shimmer, and thought whispers.', keyOptions: ['label', 'indicator', 'thought', 'style', 'shimmer', 'accent', 'labels'] },
  { id: 'spatial-relight', exportName: 'spatialRelight', entry: 'asciify-engine/components', title: '3D Spatial Relighting', category: 'Media', summary: 'On-device int8 SpatialUNetV2 3D depth, surface-normal parallax, and real-time cursor Phong/Fresnel relighting on any single photograph with zero external ML dependencies.', keyOptions: ['image', 'depthMap', 'parallax', 'light', 'rim', 'mark', 'lightColor', 'rimColor', 'breathe', 'resolution'] },
  { id: 'luxury-field', exportName: 'luxuryField', entry: 'asciify-engine/components', title: 'Luxury Optical Material Field', category: 'Shaders', summary: 'Physically-based 3D beveled optical material typography (Liquid Mercury chrome, Prismatic Glass, 24K Gold Foil deboss, Kinetic Silk) at 120fps on WebGL2.', keyOptions: ['source', 'material', 'cellSize', 'theme', 'tint', 'intensity', 'interactive'] },
  { id: 'dual-reality', exportName: 'dualRealityField', entry: 'asciify-engine/components', title: 'Dual-Reality Optical Illusion', category: 'Reveals', summary: 'Single transparent dual-polarity artwork that reveals Image A on a Light backdrop and Image B on a Dark backdrop, with interactive split curtain and standalone SVG/PNG export.', keyOptions: ['lightSource', 'darkSource', 'style', 'backdropMode', 'labels', 'lightLabel', 'darkLabel', 'polarity', 'splitView', 'interactive'] },
  { id: 'variable-copy', exportName: 'variableCopyField', entry: 'asciify-engine/components', title: 'Variable-Font Readable Manifesto', category: 'Typography', summary: 'Real selectable prose whose per-letter continuous variable-font weight (wght 120–900) and calibrated opacity sculpts any photograph at 120fps, with HTML & PNG export.', keyOptions: ['source', 'text', 'cols', 'theme', 'color', 'fontFamily', 'interactive'] },
  { id: 'ascii-hero', exportName: 'AsciiHero', entry: 'asciify-engine/react', title: 'ASCII & Shader Hero', category: 'Shaders', summary: 'Turnkey React / Next.js hero section powered by <AsciiHero>: all 25 GPU backgrounds, 11 unified finishes, 12 hovers, 8 clicks, automatic headline clear-zone protection, and deterministic Remotion frame/fps support.', keyOptions: ['preset', 'finish', 'palette', 'charset', 'hover', 'click', 'autoClear', 'mark', 'post', 'depth', 'frame', 'fps', 'seed'] },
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

const SHADER_PALETTE_COUNT = Object.keys(SHADER_PALETTES).length;
const UNIFIED_PALETTE_COUNT = Object.keys(PALETTES).length;
const STUDIO_PALETTE_COUNT = Object.keys(STUDIO_PALETTES).length;
const CHARSET_COUNT = Object.keys(CHARACTER_SETS).length;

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
      'Scale `cellSize` smoothly with viewport width (`Math.max(4, Math.min(8, host.clientWidth / 190))`) and pass a CSS colour string (`ink: "#141413"`) or CSS custom property (`ink: "--ink"` / `ink: "var(--ink, #141413)"`) so it automatically switches ink with your theme.',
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
          // Transparent canvas inherits your footer background; pass a CSS colour or custom property (e.g. '--ink'):
          ink: '#141413',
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
    title: 'Full-Color GPU Shader Background with All 11 Unified Finishes & Clear Zone',
    tags: ['background', 'shader', 'grain', 'hybrid', 'bayer', 'halftone', 'gradient', 'ascii', 'mercury', 'prism', 'foil', 'silk', 'palette', 'hero', 'audio', 'kanji', 'braille'],
    summary: `Mount any of the ${MCP_BACKGROUNDS.length} Asciify backgrounds with full-color multi-stop palettes (${SHADER_PALETTE_COUNT} SHADER_PALETTES + ${UNIFIED_PALETTE_COUNT} unified PALETTES + ${STUDIO_PALETTE_COUNT} STUDIO_PALETTES), all ${MCP_FINISHES.length} unified finishes, all ${CHARSET_COUNT} character sets, headline clear-zone legibility, and optional audio sync.`,
    notes: [
      `Every one of the ${MCP_BACKGROUNDS.length} presets supports ALL ${MCP_FINISHES.length} unified finishes (${MCP_FINISHES.join(', ')}) equally at native Retina resolution with zero coarse cell upscaling.`,
      'Use `clear: headingEl` (or `<AsciiHero autoClear>` in React) so the background automatically softens behind hero typography and tracks scroll cleanly.',
      `For single-color monochrome fields, set \`finish: "plain"\` with a hex \`palette\` (e.g. \`"#f3ba32"\` or \`{ light: "#141413", dark: "#f4f3ef" }\`). For rich multi-stop shaders, set any finish with any of the ${SHADER_PALETTE_COUNT} \`SHADER_PALETTES\`, ${UNIFIED_PALETTE_COUNT} unified \`PALETTES\`, or ${STUDIO_PALETTE_COUNT} \`STUDIO_PALETTES\`.`,
      'Pass `audio: audioEl` (any `<audio>` element) or `audio: { bpm: 124 }` to drive shader energy cleanly in sync with music or tempo.',
    ],
    code: `${imp('{ background, shaderArcs }', 'asciify-engine/backgrounds')}
// Swap shaderArcs for any preset: shaderThermal, shaderPrism, shaderRibbon, shaderGrain,
// shaderTopo, shaderZine, topographic, ribbon, zine, shockwave, estuary, capillary, fluid,
// swell, drift, halo, caustics, contour, ripple, mesh, interference, constellation, cascade, wordField.

const bg = background(heroEl, shaderArcs, {
  finish: 'hybrid',          // plain | ascii | hybrid | grain | gradient | bayer | halftone | mercury | prism | foil | silk
  palette: 'thermal-violet', // any SHADER_PALETTES / PALETTES / STUDIO_PALETTES name, 2-6 hex array, or single hex
  charset: 'braille',        // any of the ${CHARSET_COUNT} CHARACTER_SETS (standard, kanji, blocks, katakana, photo, ...)
  hover: 'fluid',            // any of the 12 unified hovers or false
  click: 'ring',             // any of the 8 unified clicks or false
  clear: heroCopyEl,         // keeps headline & CTA razor-readable (scroll-tracked automatically)
  // audio: audioElement,    // optional Web Audio reactive drive
  // audio: { bpm: 120 },    // optional synthetic tempo pulse without audio
});

// Switch finishes, palettes, or charsets live with zero remount:
bg.update({ finish: 'silk', palette: 'thermal-prism', charset: 'kanji' });

// Always clean up on unmount:
// bg.destroy();`,
  },
  {
    id: 'hybrid-hero',
    title: 'Layered Hybrid / Grain Hero Section (Accessible HTML Headline + GPU Shader)',
    tags: ['hero', 'hybrid', 'layered', 'clear', 'headline', 'landing', 'section'],
    summary: 'Production layered hero combining a full-bleed Retina hybrid, film-grain, or luxury optical Asciify background with crisp accessible HTML typography via `<AsciiHero autoClear>` and zero layout shift.',
    notes: [
      'Never bake hero headlines into canvas bitmaps — keep real `<h1>` and `<button>` elements inside `<AsciiHero autoClear>` so Asciify optically calms the field behind your text.',
      '`<AsciiHero>` sets `position: relative; overflow: hidden; isolation: isolate` automatically, cleans up cleanly under React StrictMode, and updates live without remounting WebGL.',
      'Pair `finish="hybrid"` (etching crisp ASCII/Braille/Kanji glyphs on top of smooth 35mm film grain) or `finish="grain"` / `finish="silk"` for an editorial studio look.',
    ],
    code: `'use client';
${imp('{ AsciiHero }', 'asciify-engine/react')}

export function HybridHero() {
  return (
    <AsciiHero
      preset="topographic"
      finish="hybrid"
      palette="thermal-violet"
      charset="braille"
      hover="fluid"
      click="ring"
      autoClear
      style={{
        minHeight: '86vh',
        background: '#0b0c10',
        color: '#f4f3ef',
        display: 'grid',
        placeItems: 'center',
        padding: '48px 24px',
      }}
    >
      <div style={{ maxWidth: '640px', textAlign: 'center' }}>
        <h1 style={{ fontSize: 'clamp(40px, 5vw, 68px)', letterSpacing: '-0.04em', lineHeight: 1.04, margin: 0 }}>
          Living type behind every pixel.
        </h1>
        <p style={{ marginTop: 16, opacity: 0.78 }}>Retina GPU shaders and glyphs that part cleanly around your copy.</p>
      </div>
    </AsciiHero>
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
  mode: 'dots',         // 'dots' | 'ascii' | 'braille' | 'blocks' | 'dither'
  contentAware: true,
  tint: 'auto',
  hover: 'wake',        // 'wake' | 'ripple' | 'none'
  click: 'ripple',      // 'ripple' | 'crystallize' | 'none'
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
      'Works cleanly with zero WebGL (`supported === true`) and respects `prefers-reduced-motion: reduce`.',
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
// orb.think(); orb.speak(); orb.level(0.6); orb.done(); orb.error(); orb.destroy();`,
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
  color: '#38bdf8',
  tint: 0.55,
});

// 2. Custom click wave (declarative mode — or pass \`onClick\` / \`onDisplace\` GLSL)
const brandPrism = defineClick({
  name: 'brand-prism',
  mode: 'prism',      // ring | shockwave | bloom | ink | decode | ripple | flash | vortex | prism
  speed: 1.15,
  strength: 1.1,
  color: '#f472b6',
  tint: 0.6,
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
canvas.drawRect(2, 1, 24, 7, { border: 'rounded', fg: '#38bdf8' });
canvas.drawLine(26, 4, 42, 4, { boxStyle: 'single', fg: '#94a3b8' });
canvas.drawText(5, 4, 'asciify-engine', { fg: '#f8fafc' });
canvas.checkpoint(); // enables canvas.undo() / canvas.redo()

// Multi-layer compositing & export:
const overlay = canvas.addLayer({ name: 'highlights', opacity: 0.9 });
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
    summary: 'Pure CSS/SVG tileable dither patterns and zero-WebGL OKLab Canvas2D image dithering across all 19 algorithms with zero WebGL contexts and full SSR compatibility.',
    notes: [
      'Use `ditherPatternCss()` for zero-cost CSS backgrounds, badges, dividers, and darkroom textures (0 GPU contexts, 0 animation frames).',
      'Pass `algorithm` to `ditherImage()` to engage the zero-WebGL OKLab Canvas2D path across all 19 algorithms (`atkinson`, `riemersma`, `blue-noise`, `floyd-steinberg`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis`, `bayer2`–`bayer16`, `noise`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`). Omit `algorithm` to use WebGL2 `mark`/`tones`/`reveal`.',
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

// 2. Zero-WebGL OKLab photo dithering across all 19 engines (linear-light + serpentine)
const dithered = ditherImage(photoStageEl, {
  src: '/images/portrait.webp',
  algorithm: 'atkinson', // floyd-steinberg | atkinson | riemersma | blue-noise | bayer8 | halftone | ...
  palette: ['#0b0c10', '#f4f3ef'],
  colorSpace: 'oklab',
  linear: true,
  serpentine: true,
  scale: 2,
  amount: 1,
  threshold: 0.5,
});`,
  },
  {
    id: 'react-nextjs-setup',
    title: 'React 19 & Next.js App Router Drop-In Components (`asciify-engine/react`)',
    tags: ['react', 'next', 'nextjs', 'ssr', 'use-client', 'hook', 'strictmode', 'AsciiHero', 'AsciiBackground', 'AsciiField'],
    summary: 'Zero-boilerplate `"use client"` React components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`) and hooks (`useAsciiBackground`, `useAsciiField`, `useAsciify`) with StrictMode cleanup, SSR safety, and unified `hover`/`click`/`finish` props.',
    notes: [
      '`asciify-engine/react` is pre-marked `"use client"`, only ~2.0 KB gzipped, and imports React only as an optional peer dependency.',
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
    title: 'Interactive Photo Dropzone with iOS HEIC Support & ASCII/Photo Toggle',
    tags: ['dropzone', 'upload', 'heic', 'iphone', 'photo', 'media', 'export', 'png'],
    summary: 'Drag-and-drop darkroom converter that accepts PNG, JPEG, WebP, and iOS HEIC/HEIF photos, lets users toggle between live ASCII and un-asciified photo preview, and exports crisp PNGs.',
    notes: [
      'Lazy-load `heic2any` only when a `.heic` / `.heif` file arrives so initial page bundles pay 0 KB for HEIC decoding.',
      'Pass `preview: "ascii" | "photo"` on `dropzone()` and `onImage(item)` to receive decoded dimensions and image metadata.',
    ],
    code: `${imp('{ dropzone }', 'asciify-engine/components')}

const dz = dropzone(zoneEl, {
  preview: 'ascii', // 'ascii' | 'photo'
  look: { charset: 'braille', cellSize: 6 },
  onImage(item) {
    console.log('Loaded', item.name, item.width, item.height);
  },
});

// Toggle preview mode or export PNG:
// dz.update({ preview: 'photo' });`,
  },
  {
    id: 'cli-python-server',
    title: 'CLI, GitHub README Animated SVGs, CLI Splashes, Python & Edge Headless',
    tags: ['cli', 'terminal', 'svg', 'readme', 'splash', 'python', 'pypi', 'node', 'edge', 'headless', '3d', 'octant'],
    summary: 'Convert images, GIFs, video, and 3D models to ASCII (including Unicode 16.0 Octants) from the CLI, Python (`pip install asciify-engine`), or Node/Edge (`asciify-engine/headless`).',
    notes: [
      'CLI (`npx asciify-engine`): exports plain text, ANSI, static/animated SVG (plays on GitHub READMEs!), HTML, JSON, PNG, GIF, MP4, WebM, and zero-dep CLI splash modules (`-o splash.mjs`).',
      'Supports Unicode 16.0 2×4 solid Block Octants (`mode: "octant"`) in `toBlockGrid()` and CLI `--mode octant` for ultra-crisp 8-subpixel terminal rendering.',
      'Python (5.7.0): `pip install asciify-engine` provides pure-Python shape-matching ASCII (`to_ascii_grid`), sub-cell Braille/block/Unicode 16.0 octants (`to_block_grid(mode="octant")`), 19-engine OKLab dithering (`dither_pixels`), `render_background_frame`, `dither_pattern_svg`, `encode_png`/`encode_gif`, 3×5 Unicode Kanji/Katakana shape matching (`to_unicode_shape_grid`), multi-layer `create_ascii_canvas`, terminal `.cast` export, and box/table/tree/sparkline/braille_chart diagrams (`fix_diagram`). For FIGlet text banners use the Node/CLI `--text` tool.',
      `Edge/Node: \`${imp('{ toAsciiGrid, toBlockGrid }', 'asciify-engine/headless')}\` runs with zero DOM dependencies.`,
    ],
    code: `# 1. Animated SVG for GitHub READMEs or zero-dep CLI splash screen:
npx asciify-engine logo.png --relief --tone -c standard --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o splash.mjs
npx asciify-engine loop.gif --color -o demo.svg
npx asciify-engine photo.png --mode octant --color

# 2. Python package (5.7.0 — pip install asciify-engine):
# from asciify_engine import to_ascii_grid, to_block_grid, dither_pixels, to_unicode_shape_grid, create_ascii_canvas
# ascii_grid = to_ascii_grid(pixels, columns=80, mode="shape")
# octant_grid = to_block_grid(pixels, columns=80, mode="octant", color=True)
# dithered = dither_pixels(pixels, algorithm="atkinson", palette="nord", color_space="oklab")
# kanji_grid = to_unicode_shape_grid(pixels, columns=56, preset="kanji")
# canvas = create_ascii_canvas(60, 20)

# 3. Node / Cloudflare Worker / Edge headless API:
${imp('{ toAsciiGrid, toBlockGrid }', 'asciify-engine/headless')}
const grid = toAsciiGrid({ data: rgbaBytes, width, height }, { columns: 80, mode: 'shape' });
const octantGrid = toBlockGrid({ data: rgbaBytes, width, height }, { columns: 80, mode: 'octant', color: true });`,
  },
  {
    id: 'remotion-video',
    title: 'Deterministic 60fps Remotion ASCII & Dither Composition',
    tags: ['remotion', 'video', 'deterministic', 'frame', 'fps', 'lambda', 'render', 'mp4', 'dither', 'seed'],
    summary: 'Render frame-accurate, bit-deterministic 60fps ASCII & dither compositions in Remotion (local Chromium and Remotion Lambda) with zero Frame-0 blank flash and optional pure-Node CPU rendering.',
    notes: [
      'Call `enableVideoRenderMode()` from `asciify-engine/video` once at module scope: it sets `allowSoftware: true` (SwiftShader / llvmpipe / Remotion Lambda), `preserveDrawingBuffer: true` (screenshot readback), and `disableAdaptiveDegradation: true` (locks 1.0× full resolution).',
      'Always pair `preloadBackground(preset)` with Remotion’s `delayRender()` / `continueRender()` so string preset names mount synchronously on Frame 0 with zero blank frame.',
      'Always pass `frame={frame}`, `fps={fps}`, and a fixed `seed={42}` (from `useCurrentFrame()` / `useVideoConfig()`) so parallel Remotion Lambda workers render bit-identical frames in any order.',
      'For zero-WebGL / pure-Node server rendering or image overlays, use `renderBackgroundFrame()` and `ditherPixels()` from `asciify-engine/headless`.',
    ],
    code: `// Remotion composition (deterministic 60fps, Lambda & SwiftShader safe)
${imp('{ useEffect, useState }', 'react')}
${imp('{ AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig }', 'remotion')}
${imp('{ AsciiBackground, preloadBackground }', 'asciify-engine/react')}
${imp('{ enableVideoRenderMode }', 'asciify-engine/video')}

// Enable SwiftShader/Lambda WebGL2, preserveDrawingBuffer, and disable adaptive downscaling:
enableVideoRenderMode();

export function AsciifyRemotionScene() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [readyHandle] = useState(() => delayRender('Preload Asciify shaderArcs preset'));

  useEffect(() => {
    preloadBackground('shaderArcs').then(() => continueRender(readyHandle));
  }, [readyHandle]);

  return (
    <AbsoluteFill style={{ background: '#08090c' }}>
      <AsciiBackground
        preset="shaderArcs"
        finish="hybrid"
        palette="thermal-violet"
        charset="braille"
        frame={frame}
        fps={fps}
        seed={42}
        allowSoftware
        preserveDrawingBuffer
        style={{ width: '100%', height: '100%' }}
      />
    </AbsoluteFill>
  );
}

// Pure-Node / zero-WebGL deterministic frame generation (server-side / Lambda workers):
// ${imp('{ renderBackgroundFrame, ditherPixels }', 'asciify-engine/headless')}
// const pngBytes = renderBackgroundFrame('shaderArcs', {
//   frame: 30, fps: 60, seed: 42, width: 1920, height: 1080,
//   finish: 'hybrid', palette: 'thermal-violet', ditherAlgorithm: 'atkinson', format: 'png',
// });`,
  },
  {
    id: 'hyperframes-ffmpeg-pipeline',
    title: 'Hyperframes & FFmpeg Pure-Node Headless Frame Sequence Pipeline',
    tags: ['hyperframes', 'ffmpeg', 'video', 'node', 'headless', 'png', 'rgba', 'mp4', 'cli', 'pipeline', 'dither', 'frames'],
    summary: 'Generate deterministic frame sequences for Hyperframes, Motion Canvas, or FFmpeg without a browser using pure-Node `renderBackgroundFrame()`, `ditherPixels()`, `encodePng()`, and the `asciify-engine bg` CLI.',
    notes: [
      'Pure-Node rendering via `renderBackgroundFrame()` supports all 25 presets, all 11 finishes, all 19 OKLab dither algorithms, and outputs `rgba`, `png`, `svg`, `text`, `ansi`, or `grid` with zero browser or WebGL requirement.',
      'Pipe `format: "rgba"` buffers directly into `ffmpeg -f rawvideo -pix_fmt rgba` for zero-temp-file H.264/ProRes/WebM encoding, or write numbered PNGs with `encodePng()`.',
      'For browser/Hyperframes GPU capture, pair `createVideoBackground()` with `renderVideoFrameSequence()` from `asciify-engine/video`.',
    ],
    code: `// 1. Pure-Node headless RGBA -> FFmpeg pipe (zero browser, zero WebGL)
${imp('{ spawn }', 'node:child_process')}
${imp('{ renderBackgroundFrame, ditherPixels, encodePng }', 'asciify-engine/headless')}

const width = 1280, height = 720, fps = 30, totalFrames = 150;
const ffmpeg = spawn('ffmpeg', [
  '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', \`\${width}x\${height}\`, '-r', String(fps),
  '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'out.mp4',
]);

for (let frame = 0; frame < totalFrames; frame++) {
  const rgba = renderBackgroundFrame('shaderArcs', {
    frame,
    fps,
    seed: 42,
    width,
    height,
    finish: 'hybrid',
    palette: 'thermal-violet',
    ditherAlgorithm: 'atkinson',
    ditherColorSpace: 'oklab',
    format: 'rgba',
  });
  if (!ffmpeg.stdin.write(rgba)) {
    await new Promise<void>(resolve => ffmpeg.stdin.once('drain', resolve));
  }
}
ffmpeg.stdin.end();

// 2. CLI one-liners:
// npx asciify-engine bg shaderArcs --finish hybrid --fps 30 --frames 150 -o out.mp4
// npx asciify-engine bg shaderArcs --fps 30 --frames 150 --format raw-rgba | ffmpeg -f rawvideo -pix_fmt rgba -s 1280x720 -r 30 -i - out.mp4`,
  },
  {
    id: 'threejs-live-field',
    title: 'Live Three.js / React Three Fiber Canvas Piped into GPU Glyph Field',
    tags: ['three', 'threejs', 'r3f', '3d', 'webgl', 'canvas', 'live', 'field', 'hover', 'finish', 'shader', 'video'],
    summary: 'Pipe any live Three.js or React Three Fiber `<canvas>` directly into `mountGlyphField({ source: renderer.domElement, live: true })` with unified hovers, clicks, all 11 finishes, and deterministic frame capture.',
    notes: [
      'Pass `source: renderer.domElement` with `live: true` so WebGL2 uploads the Three.js canvas as a GPU texture each frame with zero CPU `readPixels()` stalls.',
      'Keep the Three.js canvas offscreen (or `position: absolute; opacity: 0; pointer-events: none`) and render Asciify’s overlay `<canvas>` on top so every pointer hover (`liquid-glass`, `gold-burnish`, `fluid`, `silk-fold`) and click burst (`gold-bloom`, `ink-drop`) hits cleanly.',
      'For Remotion / deterministic video capture of a Three.js scene, render Three.js at `t = frame / fps`, then call `field.seek(t)` with `allowSoftware: true` and `preserveDrawingBuffer: true`.',
    ],
    code: `${imp('* as THREE', 'three')}
${imp('{ mountGlyphField }', 'asciify-engine/field')}

// 1. Create a standard Three.js renderer (can stay detached / hidden)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(960, 640);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 960 / 640, 0.1, 100);
camera.position.z = 3.6;

const knot = new THREE.Mesh(
  new THREE.TorusKnotGeometry(0.95, 0.32, 180, 32),
  new THREE.MeshStandardMaterial({ color: 0xf4f3ef, roughness: 0.25, metalness: 0.7 }),
);
scene.add(knot, new THREE.DirectionalLight(0xffffff, 2.4), new THREE.AmbientLight(0x404060, 0.8));

// 2. Pipe the live Three.js <canvas> straight into Asciify's GPU Glyph Field
const field = mountGlyphField(asciiCanvasEl, {
  source: renderer.domElement,
  live: true,
  finish: 'hybrid',
  charset: 'braille',
  cellSize: 8,
  hover: 'liquid-glass',
  click: 'gold-bloom',
  // Deterministic capture options (for Remotion / headless screenshots):
  // allowSoftware: true,
  // preserveDrawingBuffer: true,
});

let raf = 0;
const tick = (ms: number) => {
  const t = ms * 0.001;
  knot.rotation.set(t * 0.45, t * 0.7, 0);
  renderer.render(scene, camera);
  // In deterministic video mode instead of rAF: field.seek(frame / fps);
  raf = requestAnimationFrame(tick);
};
raf = requestAnimationFrame(tick);

// Cleanup: cancelAnimationFrame(raf); field.destroy(); renderer.dispose();`,
  },
  {
    id: 'live-cell-program',
    title: 'Live-Coded Per-Cell Generative Art, Cellular Automata, Audio Visualizers & ASCII Games (asciify-engine/live)',
    tags: [
      'live', 'cell', 'per-cell', 'mountCellProgram', 'evaluateCellFrame', 'game', 'game-of-life', 'conway',
      'cellular-automaton', 'automaton', 'audio', 'visualizer', 'spectrum', 'clock', 'matrix', 'rain',
      'creative-coding', 'generative', 'interactive', 'terminal', 'ansi', 'video', 'deterministic', 'step',
    ],
    summary: 'Invent ANY per-cell generative art, cellular automaton (Conway’s Game of Life), audio spectrum bar, ASCII clock, Matrix rain, or interactive canvas/terminal game using `mountCellProgram()` and `evaluateCellFrame()` from `asciify-engine/live` — with deterministic `{ time, frame, fps, pointer }` stepping and zero hand-rolled `<canvas>` boilerplate.',
    notes: [
      'Never hand-roll a raw `<canvas>` ASCII loop, DPR scaler, or pointer cell mapper — `mountCellProgram(canvas, main, options)` handles HiDPI canvas sizing, FPS throttling, `prefers-reduced-motion`, and pointer grid coordinates (`pointer.x`, `pointer.y`, `pointer.pressed`).',
      'Your `main(coord, ctx)` receives `coord = { x, y, index, u, v }` and `ctx = { cols, rows, time, frame, fps, pointer }` and returns a single character or `{ char, color, background }`.',
      'Drive deterministic video or Remotion frames via `handle.step(1 / fps)`, hot-swap code without losing state via `handle.setProgram(nextMain)`, or run headlessly in Node/Workers/terminals via `evaluateCellFrame()` + `liveFrameToText()` / `liveFrameToAnsi()` / `liveFrameToAsciiGrid()`.',
      'Five starter `LIVE_PRESETS` (`waves`, `plasma`, `spiral`, `rain`, `orbit`) ship ready to inspect or fork.',
    ],
    code: `${imp('{ mountCellProgram, evaluateCellFrame, liveFrameToAnsi, liveFrameToAsciiGrid }', 'asciify-engine/live')}

// 1. Stateful interactive Conway's Game of Life (click & drag to paint living cells)
function createGameOfLife() {
  let cols = 0, rows = 0, lastFrame = -1;
  let grid = new Uint8Array(0), next = new Uint8Array(0);

  const stepWorld = (c: number, r: number) => {
    if (c !== cols || r !== rows) {
      cols = c; rows = r;
      grid = new Uint8Array(c * r); next = new Uint8Array(c * r);
      for (let i = 0; i < grid.length; i++) grid[i] = ((i * 2654435761) >>> 29) === 0 ? 1 : 0;
      return;
    }
    for (let y = 0; y < r; y++) {
      for (let x = 0; x < c; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) n += grid[((y + dy + r) % r) * c + ((x + dx + c) % c)];
        }
        const alive = grid[y * c + x];
        next[y * c + x] = alive ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0);
      }
    }
    [grid, next] = [next, grid];
  };

  return ({ x, y, index }: { x: number; y: number; index: number }, ctx: { cols: number; rows: number; frame: number; pointer: { x: number; y: number; pressed: boolean } }) => {
    if (ctx.frame !== lastFrame) { stepWorld(ctx.cols, ctx.rows); lastFrame = ctx.frame; }
    if (ctx.pointer.pressed && Math.hypot(x - ctx.pointer.x, y - ctx.pointer.y) < 2.2) grid[index] = 1;
    return grid[index] ? { char: '█', color: '#38bdf8' } : { char: '·', color: '#1e293b' };
  };
}

const live = mountCellProgram(canvasEl, createGameOfLife(), {
  cellSize: 14,
  fps: 24,
  background: '#08090c',
});

// Deterministic single-frame advance (for video / Remotion / snapshots):
// live.pause();
// const frame0 = live.step(1 / 24);
// Hot-swap to another program without losing canvas mount:
// live.setProgram(({ u, v }, { time }) => ' .:-=+*#%@'[Math.floor((Math.sin(u * 10 + time * 2) * 0.5 + 0.5) * 9)]);

// 2. Pure headless deterministic evaluation (Node / Workers / CLI / Remotion)
const headlessFrame = evaluateCellFrame(
  ({ u, v }, { time }) => ({
    char: ' .:-=+*#%@'[Math.floor((Math.sin(u * 12 + time * 3) * Math.cos(v * 8 - time) * 0.5 + 0.5) * 9)],
    color: '#f3ba32',
  }),
  80,
  24,
  { time: 1.5, frame: 45, fps: 30 },
);
const ansi = liveFrameToAnsi(headlessFrame);
const grid = liveFrameToAsciiGrid(headlessFrame); // pass to gridToSvg() / rasterizeGrid() / encodePng()
// Cleanup: live.destroy();`,
  },
  {
    id: 'stateful-creative-paint',
    title: 'Stateful Hover & Click Art (Persistent Ink Trails, Particle Bursts, Boids & Falling Sand) on All 11 GPU Finishes',
    tags: [
      'stateful', 'persistent', 'creative', 'creative-coding', 'paint', 'custom-hover', 'custom-click',
      'hover', 'click', 'particle', 'particles', 'burst', 'trail', 'trails', 'ink', 'boids', 'flocking',
      'sand', 'falling-sand', 'physics', 'defineBackground', 'onHover', 'onClick', 'braille', 'octant', 'gpu', 'video',
    ],
    summary: 'Build stateful, persistent hover & click interactive art (permanent ink trails, click particle bursts, flocking boids, falling sand) with zero GLSL using `defineBackground({ paint(ctx, frame) })` + `onHover`/`onClick` — automatically inheriting all 11 GPU finishes (`mercury`, `hybrid`, `bayer`, `grain`, `silk`, …), all 31 charsets, all 23 GPU marks (including true 2×4 Retina GPU `braille` & `octant`), and deterministic Remotion video.',
    notes: [
      'Never hand-roll a raw `<canvas>` ASCII, dither, or shader renderer: paint your persistent particles, trails, boids, or falling sand onto standard Canvas2D inside `defineBackground({ paint(ctx, frame) })`.',
      '`paint(ctx, frame)` receives `{ width, height, time, dt, pointer: { x, y, active }, clicks: [{ x, y, age }], settings }`; pair with `onHover(({ uvX, uvY, active }) => ...)` and `onClick(({ uvX, uvY }) => ...)` on `background()` for stateful emitters.',
      'Your painted art automatically runs through Asciify’s WebGL2 pipeline with ALL 11 finishes (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), ALL 31 `CHARACTER_SETS`, ALL 23 GPU marks (including true 2×4 Retina GPU `mark: "braille"` and `mark: "octant"`), clear zones, `prefers-reduced-motion`, and deterministic `frame`/`fps`/`seed` Remotion video.',
      'Set `color: "source"` on `defineBackground` to carry your exact painted RGB hues into the GPU field, or keep default `color: "ink"` to grade luminance through any `SHADER_PALETTES` + `finish`.',
    ],
    code: `${imp('{ background, defineBackground }', 'asciify-engine/backgrounds')}

interface Spark { x: number; y: number; vx: number; vy: number; life: number; size: number }
interface InkDot { x: number; y: number; r: number; alpha: number }

const sparks: Spark[] = [];
const inkTrail: InkDot[] = [];

// 1. Define a reusable zero-GLSL stateful 2D painter background
const creativePaint = defineBackground({
  id: 'creative-particle-ink',
  name: 'Particle Ink',
  color: 'ink', // or 'source' to preserve painted RGB hues directly
  paint(ctx, { width, height, dt }) {
    // Persistent slow fade keeps ink trails glowing on the field
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, width, height);

    // Draw persistent pointer ink strokes
    for (let i = inkTrail.length - 1; i >= 0; i--) {
      const d = inkTrail[i];
      d.alpha -= dt * 0.25;
      if (d.alpha <= 0) { inkTrail.splice(i, 1); continue; }
      ctx.fillStyle = \`rgba(255, 255, 255, \${d.alpha})\`;
      ctx.beginPath();
      ctx.arc(d.x * width, d.y * height, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Integrate & draw click particle bursts with gravity
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt * 0.9;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.vy += dt * 0.45;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.fillStyle = \`rgba(255, 255, 255, \${Math.min(1, p.life)})\`;
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
  },
});

// 2. Mount on ANY of the 11 GPU finishes, 31 charsets & 23 GPU marks (incl. 2×4 GPU braille/octant)
const bg = background(stageEl, creativePaint, {
  finish: 'hybrid',          // plain | ascii | hybrid | grain | gradient | bayer | halftone | mercury | prism | foil | silk
  mark: 'octant',            // true 2×4 Retina GPU octant (or 'braille' | 'glyph' | 'bayer' | 'blue-noise' | ...)
  palette: 'thermal-violet',
  hover: 'fluid',
  click: 'gold-bloom',
  onHover({ uvX, uvY, active }) {
    if (active) inkTrail.push({ x: uvX, y: uvY, r: 9, alpha: 0.95 });
  },
  onClick({ uvX, uvY }) {
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.14;
      const speed = 0.18 + (i % 5) * 0.08;
      sparks.push({ x: uvX, y: uvY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.18, life: 1, size: 7 });
    }
  },
});

// Upgrade finish/mark live with zero remount (and works deterministically in Remotion with frame/fps/seed):
// bg.update({ finish: 'mercury', mark: 'braille', palette: 'thermal-prism' });
// Cleanup: bg.destroy();`,
  },
  {
    id: 'vue-svelte-angular-setup',
    title: 'Vue 3 / Nuxt, Svelte 4/5 / SvelteKit, Angular 16–20 & Web Components Drop-In Adapters',
    tags: [
      'vue', 'vue3', 'nuxt', 'nuxt3', 'svelte', 'svelte4', 'svelte5', 'sveltekit',
      'angular', 'angular19', 'zoneless', 'signals', 'ngzone', 'destroyref',
      'web-components', 'web-component', 'custom-elements', 'astro', 'html', 'hero', 'background', 'framework',
    ],
    summary: 'Turnkey first-class adapters across every modern frontend framework: Vue 3 / Nuxt (`asciify-engine/vue`), Svelte 3–5 / SvelteKit (`asciify-engine/svelte`), Angular 16–20 Zoneless/Signals (`asciify-engine/angular`), and zero-framework Web Components (`registerAsciifyElements()` -> `<ascii-background>`, `<ascii-hero>`, `<ascii-field>`).',
    notes: [
      'Vue 3 / Nuxt 3 (`asciify-engine/vue`): drop-in `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, plus Composition API `useAsciiBackground` / `useAsciiField` / `useAsciify` and `vAsciiBackground` / `vAsciify` directives — SSR-safe out of the box.',
      'Svelte 4/5 & SvelteKit (`asciify-engine/svelte`): zero-dependency actions `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, and `createAsciifyAction` with reactive `.update()` diffing and automatic `destroy()` cleanup.',
      'Angular 16–20 (`asciify-engine/angular`): Zoneless & Signals-ready `createAsciiBackgroundController` runs WebGL loops outside `NgZone` (`ngZone.runOutsideAngular`) and registers teardown on `DestroyRef.onDestroy` automatically.',
      'Web Components (`asciify-engine/elements` & zero-JS CDN `asciify-engine/elements/auto`): call `registerAsciifyElements()` once (also re-exported from `/angular` and `/astro`) to register `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` custom elements usable in Angular (`CUSTOM_ELEMENTS_SCHEMA`), Astro, HTMX, Rails, Laravel, Lit, or plain HTML.',
    ],
    code: `// ── 1. Vue 3 / Nuxt 3 (asciify-engine/vue) ──────────────────────────
// Hero.vue
/*
<script setup lang="ts">
${imp('{ AsciiHero }', 'asciify-engine/vue')}
</script>

<template>
  <AsciiHero
    preset="shaderArcs"
    finish="hybrid"
    palette="thermal-violet"
    hover="liquid-glass"
    click="gold-bloom"
    autoClear
    :style="{ minHeight: '80vh', display: 'grid', placeItems: 'center' }"
  >
    <h1>Living type behind every pixel.</h1>
  </AsciiHero>
</template>
*/

// ── 2. Svelte 4/5 & SvelteKit (asciify-engine/svelte) ───────────────
// Hero.svelte
/*
<script lang="ts">
  ${imp('{ asciiBackground }', 'asciify-engine/svelte')}
  let copyEl: HTMLElement | undefined;
</script>

<section
  use:asciiBackground={{
    preset: 'shaderPrism',
    finish: 'hybrid',
    palette: 'thermal-prism',
    hover: 'fluid',
    click: 'ring',
    clear: copyEl,
  }}
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  <div bind:this={copyEl} style="position:relative;z-index:2">
    <h1>Living type behind every pixel.</h1>
  </div>
</section>
*/

// ── 3. Angular 16–20 Zoneless / Signals (asciify-engine/angular) ────
${imp('{ Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild }', '@angular/core')}
${imp('{ createAsciiBackgroundController }', 'asciify-engine/angular')}

@Component({
  selector: 'app-ascii-hero',
  standalone: true,
  template: \`
    <section #host style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
      <div #copy style="position:relative;z-index:2"><h1>Living type behind every pixel.</h1></div>
    </section>
  \`,
})
export class AsciiHeroComponent {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly copy = viewChild<ElementRef<HTMLElement>>('copy');
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      createAsciiBackgroundController(
        this.host(),
        {
          preset: 'halo',
          finish: 'hybrid',
          palette: 'thermal-violet',
          hover: 'lantern',
          click: 'ring',
          clear: this.copy()?.nativeElement,
        },
        { ngZone: this.ngZone, destroyRef: this.destroyRef },
      );
    });
  }
}

// ── 4. Standalone Web Components / HTML (asciify-engine/elements) ──
// ${imp('{ registerAsciifyElements }', 'asciify-engine/elements')}
// registerAsciifyElements();
// Or zero-JS CDN: <script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>
// <ascii-background preset="halo" finish="hybrid" palette="thermal-violet" hover="lantern" click="ring"></ascii-background>
// (For SolidJS & standalone Web Components see \`solid-elements-setup\`; for Astro 4/5 & View Transitions see \`astro-setup\`.)`,
  },
  {
    id: 'astro-setup',
    title: 'Astro 4/5 & Starlight Zero-Framework Adapter (SSR Frontmatter, View Transitions & Web Components)',
    tags: [
      'astro', 'astro4', 'astro5', 'starlight', 'view-transitions', 'clientrouter', 'client-router',
      'transition-persist', 'astro-island', 'island', 'islands', 'ssr', 'frontmatter',
      'zero-js', 'zero-framework', 'web-components', 'custom-elements', 'hero', 'background', 'component',
    ],
    summary: 'First-class Astro 4/5 & Starlight adapter (`asciify-engine/astro`): zero-client-framework SSR frontmatter helpers (`astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`), automatic `<ClientRouter />` View Transitions hydration & teardown (`initAsciifyAstro`, `hydrateAsciifyAstro`, `onAstroPageLoad`), imperative View-Transitions-safe mounts for custom backgrounds and all 25 kit components (`mountAstroHero`, `mountAstroBackground`, `mountAstroField`, `mountAsciifyAstro`), and native Web Components (`registerAsciifyElements`).',
    notes: [
      'Call `astroHeroAttrs(...)`, `astroBackgroundAttrs(...)`, or `astroFieldAttrs(...)` directly inside `.astro` frontmatter (`--- ... ---`): pure SSR data attributes with zero DOM work at import time and zero React/Vue/Svelte island runtime.',
      'Call `initAsciifyAstro()` once in a `<script>` tag (layout or component): it hydrates all `[data-ascii-hero]`, `[data-ascii-background]`, and `[data-ascii-field]` nodes on initial load and `astro:page-load`, destroys handles cleanly on `astro:before-swap`, and preserves `transition:persist` elements without tearing down their WebGL context.',
      'For custom `defineBackground(...)` presets or any of the 25 kit components (`silkVeil`, `wordmark`, `voiceOrb`, `ditherImage`, etc.), pair `onAstroPageLoad(...)` with `mountAstroHero` / `mountAstroBackground` / `mountAsciifyAstro(el, componentFn, options)` so every View Transitions route swap cleans up cleanly.',
      'Prefer declarative Custom Elements in `.astro` or Starlight MDX? Call `registerAsciifyElements()` from `asciify-engine/astro` and drop `<ascii-hero preset="shaderArcs" finish="hybrid" hover="fluid">` anywhere.',
    ],
    code: `// ── 1. Zero-client-framework .astro Hero (SSR frontmatter + View Transitions) ──
// src/components/Hero.astro
---
${imp('{ astroHeroAttrs }', 'asciify-engine/astro')}

const heroAttrs = astroHeroAttrs({
  preset: 'shaderArcs',
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'fluid',
  click: 'ring',
  autoClear: true,
});
---

<section
  {...heroAttrs}
  transition:persist="asciify-hero"
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  <div class="hero-copy" style="position:relative;z-index:2">
    <slot><h1>Living type behind every pixel.</h1></slot>
  </div>
</section>

<script>
  // Idempotent: hydrates on astro:page-load, cleans up on astro:before-swap, preserves transition:persist
  ${imp('{ initAsciifyAstro }', 'asciify-engine/astro')}
  initAsciifyAstro();
</script>

// ── 2. Imperative custom defineBackground / kit component (View Transitions safe) ──
// src/components/CreativeStage.astro
/*
<section data-custom-hero style="position:relative;min-height:70vh;overflow:hidden;isolation:isolate"></section>
<div data-silk-card style="position:relative;width:100%;height:420px">
  <img src="/portrait.webp" alt="Portrait" style="width:100%;height:100%;object-fit:cover" />
</div>

<script>
  ${imp('{ mountAsciifyAstro, mountAstroHero, onAstroPageLoad }', 'asciify-engine/astro')}
  ${imp('{ defineBackground }', 'asciify-engine/backgrounds')}
  ${imp('{ silkVeil }', 'asciify-engine/components')}

  const brandWaves = defineBackground({
    id: 'astro-waves',
    name: 'Astro Waves',
    paint(ctx, { width, height, time }) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.5, 96 + Math.sin(time * 2) * 28, 0, Math.PI * 2);
      ctx.stroke();
    },
  });

  onAstroPageLoad(() => {
    const heroEl = document.querySelector<HTMLElement>('[data-custom-hero]');
    const cardEl = document.querySelector<HTMLElement>('[data-silk-card]');
    const heroCtrl = heroEl
      ? mountAstroHero(heroEl, { preset: brandWaves, finish: 'hybrid', palette: 'thermal-violet', hover: 'fluid', click: 'ring' })
      : null;
    const veilCtrl = cardEl
      ? mountAsciifyAstro(cardEl, silkVeil, { mode: 'dots', contentAware: true, tint: 'auto', hover: 'wake', click: 'ripple', state: 'done' })
      : null;
    return () => {
      heroCtrl?.destroy();
      veilCtrl?.destroy();
    };
  });
</script>
*/

// ── 3. Native Web Components in .astro or Starlight MDX ─────────────────────
/*
<ascii-hero
  preset="shaderArcs"
  finish="hybrid"
  palette="thermal-violet"
  hover="fluid"
  click="ring"
  style="position:relative;min-height:80vh;display:grid;place-items:center"
>
  <h1>Living type behind every pixel.</h1>
</ascii-hero>

<script>
  ${imp('{ registerAsciifyElements }', 'asciify-engine/astro')}
  registerAsciifyElements();
</script>
*/`,
  },
  {
    id: 'python-oklab-octants',
    title: 'Pure-Python v5.7.0: Unicode 16.0 Octants, 19-Engine OKLab Dithering, Backgrounds, AsciiCanvas & asciify-py CLI',
    tags: [
      'python', 'pypi', 'pip', 'octant', 'octants', 'unicode-16', 'oklab', 'dither', 'dithering',
      'palettes', 'shader-palettes', 'canvas', 'ascii-canvas', 'box-joining', 'cli', 'asciify-py', 'ansi', 'svg', 'cjk',
      'background', 'sparkline', 'braille-chart', 'terminal', 'cast', 'png', 'gif',
    ],
    summary: 'Zero-dependency pure-Python port (`pip install asciify-engine` v5.7.0) matching the JS engine character for character: Unicode 16.0 2×4 Octants (`to_block_grid(mode="octant")`), 19 OKLab dither engines (`dither_pixels` + `PALETTES`/`SHADER_PALETTES`), `render_background_frame`, `dither_pattern_svg`, `encode_png`/`encode_gif`, multi-layer `create_ascii_canvas` with auto-joining box lines, terminal `.cast`, sparklines/braille charts, and the `asciify-py` CLI.',
    notes: [
      'Install with `pip install asciify-engine` (zero runtime deps, Python 3.9+) or `pip install "asciify-engine[image]"` for Pillow image loading and the `asciify-py` CLI.',
      '`to_block_grid(pixels, cols=80, mode="octant", color=True)` emits Unicode 16.0 2×4 solid Block Octants (`U+1CD00..U+1CDE5`) with globally optimal OKLab DP 2-color partitioning, plus crisp vector `<path>` geometry via `grid_to_svg()`.',
      '`dither_pixels(pixels, algorithm="atkinson", palette="sky-cobalt", color_space="oklab")` supports all 19 OKLab dither engines (`DITHER_ALGORITHMS`) plus all 21 `PALETTES`, 21 `SHADER_PALETTES`, 29 `STUDIO_PALETTES`, or custom `#hex` lists.',
      '`create_ascii_canvas(48, 14)` offers multi-layer compositing, auto-joining box lines (`draw_line(..., box_style="single")`), rounded rects, CJK/emoji-safe grapheme text (`draw_text`), `.checkpoint()` undo/redo, `.clone()`, and `.to_text()` / `.to_ansi()` / `.to_svg()`.',
    ],
    code: `# pip install asciify-engine
# pip install "asciify-engine[image]"  # adds image_to_grid & asciify-py image CLI

from asciify_engine import (
    PALETTES,
    SHADER_PALETTES,
    create_ascii_canvas,
    dither_pixels,
    grid_to_ansi,
    grid_to_svg,
    to_block_grid,
)

# 1. Unicode 16.0 2×4 Block Octants (character-for-character JS parity)
octants = to_block_grid(pixels, cols=64, mode="octant", color=True)
print(grid_to_ansi(octants))
svg_markup = grid_to_svg(octants, title="Octant render")

# 2. 19-Engine perceptual OKLab dithering with PALETTES / SHADER_PALETTES
dithered = dither_pixels(
    pixels,
    algorithm="atkinson",     # floyd-steinberg | atkinson | riemersma | blue-noise | bayer8 | halftone | ...
    palette="sky-cobalt",     # any PALETTES (21), SHADER_PALETTES (21), STUDIO_PALETTES (29), or ['#000', '#fff']
    color_space="oklab",
    linear=True,
    serpentine=True,
)

# 3. Multi-layer AsciiCanvas with auto-joining box lines & CJK-safe text
canvas = create_ascii_canvas(48, 14)
canvas.draw_rect(0, 0, 48, 14, border="rounded", title="ASCIIFY 5.7", fg="#38bdf8")
canvas.draw_line(2, 6, 45, 6, box_style="single", fg="#94a3b8")
canvas.draw_line(24, 2, 24, 11, box_style="single", fg="#94a3b8")  # auto-joins to ┼
canvas.draw_text(4, 3, "Hello 世界", fg="#f8fafc")
cloned_text = canvas.clone().to_text()
print(canvas.to_ansi())

# 4. asciify-py CLI one-liners:
# asciify-py photo.jpg -w 80 --mode octant --dither atkinson --palette sky-cobalt --color
# asciify-py --fix diagram.txt`,
  },
  {
    id: 'solid-elements-setup',
    title: 'SolidJS / SolidStart & Standalone Web Components (`asciify-engine/solid`, `/elements` & CDN `/elements/auto`)',
    tags: [
      'solid', 'solidjs', 'solidstart', 'elements', 'web-components', 'web-component', 'custom-elements',
      'cdn', 'esm', 'htmx', 'rails', 'laravel', 'lit', 'html', 'zero-build', 'hero', 'background', 'framework',
    ],
    summary: 'First-class SolidJS / SolidStart adapter (`asciify-engine/solid`: `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `use:asciiHero` directives) AND standalone framework-agnostic Web Components (`asciify-engine/elements` + zero-JS CDN `https://esm.sh/asciify-engine/elements/auto`).',
    notes: [
      'SolidJS / SolidStart (`asciify-engine/solid`): fine-grained primitives (`createAsciiBackground`, `createAsciiField`, `createAsciify`), directives (`use:asciiHero`, `use:asciiBackground`, `use:asciiField`, `use:asciify`), and drop-in components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`, `preloadBackground`) — zero extra runtime deps and SSR-safe.',
      'Standalone Web Components (`asciify-engine/elements`): call `registerAsciifyElements()` once (no Angular import needed!) to define `<ascii-hero>`, `<ascii-background>`, and `<ascii-field>` Custom Elements for HTMX, Rails, Laravel, Lit, WordPress, or plain HTML.',
      'Zero-JS / No-Bundler CDN (`asciify-engine/elements/auto`): drop a single `<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>` tag and author `<ascii-hero preset="shaderArcs" finish="hybrid" hover="fluid">` directly in HTML.',
    ],
    code: `// ── 1. SolidJS / SolidStart (asciify-engine/solid) ──────────────────
${imp('{ AsciiHero, createAsciify }', 'asciify-engine/solid')}
${imp('{ silkVeil }', 'asciify-engine/components')}

export function SolidLandingHero() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ position: 'relative', 'min-height': '80vh', display: 'grid', 'place-items': 'center' }}
    >
      <h1>Living type behind every pixel.</h1>
    </AsciiHero>
  );
}

// Or mount any of the 25 kit components via createAsciify():
export function SolidSilkCard() {
  const { ref } = createAsciify(silkVeil, {
    mode: 'dots',
    contentAware: true,
    tint: 'auto',
    hover: 'wake',
    click: 'ripple',
    state: 'done',
  });
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', height: '420px' }}>
      <img src="/portrait.webp" alt="Portrait" style={{ width: '100%', height: '100%', 'object-fit': 'cover' }} />
    </div>
  );
}

// ── 2. Standalone Web Components (asciify-engine/elements) ──────────
/*
${imp('{ registerAsciifyElements }', 'asciify-engine/elements')}
registerAsciifyElements(); // registers <ascii-hero>, <ascii-background>, <ascii-field>
*/

// ── 3. Zero-JS CDN Drop-In (HTMX / Rails / Laravel / Plain HTML) ────
/*
<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>

<ascii-hero
  preset="shaderArcs"
  finish="hybrid"
  palette="thermal-violet"
  hover="fluid"
  click="ring"
  auto-clear
  style="display:grid;place-items:center;min-height:80vh"
>
  <h1>Living type behind every pixel.</h1>
</ascii-hero>
*/`,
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
    title: 'Add a full-color unified shader or hybrid ASCII background',
    description: `Guides the agent to integrate one of the ${MCP_BACKGROUNDS.length} Asciify GPU backgrounds with all ${MCP_FINISHES.length} unified finishes, palettes, character sets, and headline clear zones.`,
    arguments: [
      { name: 'preset', description: `One of the ${MCP_BACKGROUNDS.length} preset IDs (default shaderArcs).` },
      { name: 'finish', description: `One of the ${MCP_FINISHES.length} unified finishes: ${MCP_FINISHES.join(', ')}.` },
      { name: 'palette', description: `One of the ${SHADER_PALETTE_COUNT} SHADER_PALETTES, unified PALETTES, STUDIO_PALETTES, or a hex color.` },
      { name: 'charset', description: `One of the ${CHARSET_COUNT} CHARACTER_SETS (e.g. braille, kanji, standard, photo).` },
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
      { name: 'client', description: 'Target client: claude-code, cursor, codex, vscode, claude-desktop, windsurf, zed, gemini-cli, or all.' },
    ],
  },
  {
    name: 'add-dither-effect',
    title: 'Add OKLab photo dithering or zero-WebGL SVG dither textures',
    description: 'Guides the agent to choose and implement zero-WebGL SVG/CSS dither patterns, 19-engine OKLab Canvas2D photo dithering (`ditherImage` with `algorithm`), or GPU Bayer/blue-noise surfaces.',
    arguments: [
      { name: 'target', description: 'What to dither: photo, background, card-texture, or video (default photo).' },
      { name: 'algorithm', description: `One of the ${MCP_DITHER_ENGINES.length} OKLab dither engines (e.g. atkinson, riemersma, blue-noise, floyd-steinberg, bayer8, halftone).` },
      { name: 'zeroWebgl', description: 'Set "true" to guarantee zero WebGL contexts.' },
    ],
  },
  {
    name: 'add-remotion-ascii',
    title: 'Build a deterministic Remotion or Hyperframes ASCII video composition',
    description: 'Guides the agent to wire deterministic frame-accurate ASCII & dither rendering in Remotion (`frame`/`fps`/`seed`, `enableVideoRenderMode()`, `preloadBackground` + `delayRender`) or Hyperframes/FFmpeg pure-Node pipelines.',
    arguments: [
      { name: 'preset', description: `One of the ${MCP_BACKGROUNDS.length} presets (default shaderArcs).` },
      { name: 'finish', description: `One of the ${MCP_FINISHES.length} unified finishes (default hybrid).` },
      { name: 'fps', description: 'Composition FPS (e.g. 30 or 60; default 60).' },
      { name: 'pipeline', description: 'remotion (default) or hyperframes.' },
    ],
  },
  {
    name: 'build-custom-creative-ascii',
    title: 'Invent any custom ASCII, dither, shader, hover, click, or live-coded creative experience',
    description: 'Guides the agent to invent bespoke creative coding art, stateful hover/click physics, cellular automata, audio visualizers, custom shaders, or interactive ASCII games using Asciify programmable hatches — never hand-rolling raw <canvas> loops.',
    arguments: [
      { name: 'concept', description: 'What you want to invent (e.g. "particle burst on click", "Game of Life", "persistent ink trail", "audio visualizer", "custom Voronoi shader", "ASCII game").', required: true },
      { name: 'approach', description: 'Preferred creative hatch: auto (default), paint, shader, live, or canvas.' },
      { name: 'finish', description: `Optional GPU finish (${MCP_FINISHES.join(', ')}) or GPU mark (glyph, braille, octant, ...).` },
    ],
  },
  {
    name: 'add-framework-ascii',
    title: 'Add Asciify to Vue 3, Svelte 5, Angular 19, Astro, SolidJS, or Web Components',
    description: 'Guides the agent to wire the native zero-boilerplate Asciify adapter for Vue 3/Nuxt, Svelte 5/SvelteKit, Angular 19, Astro View Transitions, SolidJS/SolidStart, or standalone Web Components (/elements & CDN /elements/auto).',
    arguments: [
      { name: 'framework', description: 'Target framework: vue, svelte, angular, astro, solid, elements, or web-components.', required: true },
      { name: 'preset', description: `Optional background preset (default shaderArcs).` },
      { name: 'finish', description: `Optional unified finish (default hybrid).` },
    ],
  },
  {
    name: 'add-python-ascii',
    title: 'Use Pure-Python asciify-engine (Octants, OKLab Dither, Backgrounds, AsciiCanvas & CLI)',
    description: 'Guides the agent through `pip install asciify-engine` (v5.7.0) for Unicode 16.0 octants, 19-engine OKLab dithering, pure-Python background frames, SVG dither patterns, AsciiCanvas, terminal `.cast`, sparklines, and the `asciify-py` CLI.',
    arguments: [
      { name: 'task', description: 'Focus: octant, dither, background, canvas, diagram, terminal, cli, or image (default octant).' },
      { name: 'palette', description: 'Optional named palette (e.g. sky-cobalt, thermal-violet, dracula, nord).' },
    ],
  },
  {
    name: 'add-shadcn-component',
    title: 'Discover & install any of the 27 @asciify shadcn/ui components',
    description: `Guides the agent to install any of the ${MCP_SHADCN_ITEMS.length} Asciify shadcn/ui components via \`npx shadcn@latest add https://asciify.org/r/<slug>.json\` (or \`@asciify/<slug>\` namespace) and import cleanly from \`@/components/asciify/<slug>\`.`,
    arguments: [
      { name: 'component', description: `One of the ${MCP_SHADCN_ITEMS.length} shadcn slugs or component IDs (e.g. ascii-hero, silk-veil, dual-reality, ai-thinking).`, required: true },
      { name: 'preset', description: 'Optional preset or variant note.' },
    ],
  },
] as const;

export const MCP_ONE_PROMPT_SETUP =
  'Connect the Asciify MCP server to my workspace: add the hosted Streamable HTTP endpoint https://asciify.org/mcp (or local stdio command `npx -y asciify-engine mcp` when you also need local image, GIF, video, 3D, background frame, or FIGlet conversion), or run `npx asciify-engine init`, then install the Asciify skill with `npx skills add ayangabryl/asciify-engine`. Verify the setup by calling `asciify_catalog`.';

export type Json = Record<string, unknown>;
export interface McpTextContent { type: 'text'; text: string }
export interface McpImageContent { type: 'image'; data: string; mimeType: string }
export interface McpToolResult {
  content: (McpTextContent | McpImageContent)[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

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
  outputSchema?: Json;
  annotations?: McpToolAnnotations;
}

export interface McpResourceTemplate {
  uriTemplate: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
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
    title: 'Asciify complete v5.7.0 catalog',
    description: `Returns the structured catalog (with MCP structuredContent + outputSchema) of all ${MCP_ENTRY_POINTS.length} tree-shaken entry points (including asciify-engine/react, /vue, /svelte, /angular, /astro, /solid, /elements, /elements/auto), ${MCP_BACKGROUNDS.length} GPU backgrounds, ${MCP_FINISHES.length} unified finishes (${MCP_FINISHES.join(', ')}), ${MCP_MARKS.length} GPU marks (including true 2×4 GPU braille & octant), ${MCP_KIT_STYLES.length} kit styles (KIT_STYLES), ${SHADER_PALETTE_COUNT} SHADER_PALETTES (+ ${UNIFIED_PALETTE_COUNT} unified PALETTES & ${STUDIO_PALETTE_COUNT} STUDIO_PALETTES), ${CHARSET_COUNT} canonical character sets, ${MCP_COMPONENTS.length} flagship UI components, ${MCP_SHADCN_ITEMS.length} shadcn registry items (100% component coverage + 2 dither utilities), ${MCP_CURSORS.length} unified hovers, ${MCP_CLICKS.length} unified clicks, ${MCP_DITHER_ENGINES.length} OKLab dither engines, ${MCP_RECIPES.length} real-world & creative authoring recipes, ${MCP_PROMPTS.length} prompts, and creativeAuthoring hatches (defineBackground paint/shader/simulation, defineHover, defineClick, mountCellProgram, createAsciiCanvas). Filter with \`section\` to stay concise.`,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['all', 'backgrounds', 'components', 'palettes', 'charsets', 'finishes', 'styles', 'dither', 'recipes'],
          description: 'Catalog slice to return. Default "all" (summary) or name a specific section for full details.',
        },
        query: { type: 'string', description: 'Optional keyword filter (e.g. "footer", "shader", "hybrid", "remotion", "vue", "svelte", "angular", "astro", "solid", "elements", "python", "ai", "braille").' },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        version: { type: 'string' },
        endpoint: { type: 'string' },
        onePromptSetup: { type: 'string' },
        creativeAuthoring: { type: 'object' },
        counts: { type: 'object' },
        entryPoints: { type: 'array', items: { type: 'string' } },
        finishes: { type: ['array', 'object'] },
        hovers: { type: 'array', items: { type: 'string' } },
        clicks: { type: 'array', items: { type: 'string' } },
        marks: { type: 'array', items: { type: 'string' } },
        kitStyles: { type: 'array', items: { type: 'string' } },
        shadcnItems: { type: 'array', items: { type: 'string' } },
        backgrounds: { type: 'array' },
        components: { type: 'array' },
        palettes: { type: 'object' },
        charsets: { type: ['array', 'object'] },
        recipes: { type: 'array' },
      },
      additionalProperties: true,
    },
  },
  {
    name: 'asciify_recipe',
    title: 'Production Asciify recipe & code generator',
    description: `Returns complete, verified TypeScript/React/Vue/Svelte/Angular/Astro/Solid/Web Components/CSS/Node/Python production code and design rules for ${MCP_RECIPES.length} real-world Asciify use cases: ${MCP_RECIPES.map(r => `\`${r.id}\``).join(', ')}. Accepts an exact \`id\` or a free-text \`goal\`.`,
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
          description: 'Free-text description of what you are building (e.g. "solidjs hero background", "web components htmx cdn", "astro view transitions hero", "vue 3 nuxt hero background", "svelte 5 action hero", "angular 19 zoneless background", "python octants and oklab dithering", "deterministic 60fps remotion ascii background", or "footer wordmark").',
        },
      },
    },
  },
  {
    name: 'asciify_background_code',
    title: 'Generate & validate Asciify background code',
    description: `Validates any Asciify background configuration (all ${MCP_BACKGROUNDS.length} presets, ${MCP_FINISHES.length} unified finishes, ${SHADER_PALETTE_COUNT} SHADER_PALETTES + unified PALETTES/STUDIO_PALETTES or custom hex colors, ${CHARSET_COUNT} character sets, ${MCP_CURSORS.length} hovers, ${MCP_CLICKS.length} clicks, marks, GPU post passes, 3D depth, deterministic video frame/fps/time/seed, clear zone, and audio/BPM sync) and returns ready-to-paste code for React (<AsciiHero>/<AsciiBackground>), Next.js, Vue 3/Nuxt (asciify-engine/vue), Svelte 4/5 (asciify-engine/svelte), Angular 19 (asciify-engine/angular), Astro 4/5 & Starlight (asciify-engine/astro), SolidJS/SolidStart (asciify-engine/solid), standalone Web Components (asciify-engine/elements + zero-JS CDN /elements/auto), Remotion, Hyperframes, Vanilla TS, HTML, or shadcn (@/components/asciify/<slug>).`,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['preset'],
      properties: {
        preset: { type: 'string', description: `One of the ${MCP_BACKGROUNDS.length} presets: ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.` },
        finish: { type: 'string', enum: [...MCP_FINISHES], description: `Unified finish across all ${MCP_BACKGROUNDS.length} backgrounds: ${MCP_FINISHES.join(', ')}.` },
        palette: { type: 'string', description: `Named palette (${SHADER_PALETTE_COUNT} SHADER_PALETTES: ${Object.keys(SHADER_PALETTES).join(', ')}; plus unified PALETTES & STUDIO_PALETTES), a CSS hex color (#f3ba32), or comma-separated hex stops.` },
        charset: { type: 'string', description: `Named character set (${Object.keys(CHARACTER_SETS).join(', ')}) or custom string.` },
        hover: { type: 'string', enum: [...MCP_CURSORS, 'none', 'off'], description: 'Canonical unified pointer hover reaction. Default preset own.' },
        cursor: { type: 'string', enum: [...MCP_CURSORS, 'none', 'off'], description: 'Legacy alias for `hover`. Prefer `hover`.' },
        hoverOptions: { type: 'object', description: 'Optional numeric tuning overrides for the active hover (e.g. `{ radius: 0.28, strength: 1.2 }`).' },
        click: { type: 'string', enum: [...MCP_CLICKS, 'none', 'off'], description: 'Canonical unified click impulse. Default ring.' },
        tap: { type: 'string', enum: [...MCP_CLICKS, 'none', 'off'], description: 'Legacy alias for `click`. Prefer `click`.' },
        clickOptions: { type: 'object', description: 'Optional numeric tuning overrides for the active click (e.g. `{ speed: 1.15, strength: 1.1 }`).' },
        mark: { type: 'string', enum: [...MCP_MARKS], description: `Optional cell mark style (${MCP_MARKS.join(', ')}).` },
        post: { type: 'object', description: 'Optional GPU post-processing passes (`{ bloom, grain, scanlines, chroma, curvature, vignette, glitch, dust, tint, tintAmount }`).' },
        depth: { type: 'boolean', description: 'Enable on-device 3D depth guidance (`SpatialUNetV2`).' },
        frame: numSchema('Deterministic frame index (paired with `fps`) for Remotion / video rendering.', 0),
        fps: numSchema('Frame rate in FPS for deterministic `frame` mode (default 30 or 60).', 1, 240),
        time: numSchema('Explicit deterministic simulation time in seconds (overrides `frame / fps`).', 0),
        seed: numSchema('Deterministic PRNG / phase seed offset (e.g. 42).'),
        clear: { type: 'boolean', description: 'Include scroll-tracked clear-zone protection behind hero typography. Default true.' },
        audio: { type: 'boolean', description: 'Include Web Audio <audio> element binding.' },
        bpm: numSchema('Optional synthetic tempo pulse (40-220 BPM) via `audio: { bpm }`.', 40, 220),
        framework: { type: 'string', enum: [...MCP_BACKGROUND_FRAMEWORKS], description: 'Target output framework. Default "react".' },
      },
    },
  },
  {
    name: 'asciify_component_code',
    title: 'Generate copy-paste code for any Asciify component',
    description: `Generates verified, strictly-typed copy-paste code (zero \`as never\` casts, zero empty stubs) for all ${MCP_COMPONENTS.length} flagship Asciify UI components in Vanilla TS, React, Next.js, shadcn (\`@/components/asciify/<slug>\` + \`npx shadcn@latest add\`), Vue 3, Svelte 5, Angular 19, Astro, SolidJS, or Web Components (\`asciify-engine/elements\`). All ${MCP_SHADCN_ITEMS.length} shadcn registry items (100% component coverage + 2 dither utilities) are supported via \`https://asciify.org/r/<slug>.json\` or \`@asciify/<slug>\`.`,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['component'],
      properties: {
        component: {
          type: 'string',
          description: `Component id or export name (${MCP_COMPONENTS.map(c => c.id).join(', ')}).`,
        },
        framework: {
          type: 'string',
          enum: [...MCP_COMPONENT_FRAMEWORKS],
          description: 'Target output framework. Default "react".',
        },
      },
    },
  },
  {
    name: 'asciify_validate',
    title: 'Validate Asciify config and code',
    description: `Validates Asciify configs (preset IDs + deprecated replacements like aurora/rain/voidWell, all ${MCP_FINISHES.length} finishes, all ${MCP_CURSORS.length} hovers + deprecated rake, all ${MCP_CLICKS.length} clicks, unified palettes, all ${CHARSET_COUNT} canonical charsets, all ${MCP_DITHER_ENGINES.length} OKLab dither engines, all ${MCP_MARKS.length} GPU marks including true 2×4 braille & octant) and scans code snippets for removed APIs (ART_STYLE_PRESETS, CHARSET_SEQUENCES, LIVING_STYLE_PRESETS) or non-deterministic Remotion mistakes (missing frame/fps or allowSoftware/enableVideoRenderMode). Returns \`{ valid, errors, warnings, suggestions }\` in text and \`structuredContent\`.`,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        config: { type: 'object', description: 'Asciify configuration object to validate.' },
        code: { type: 'string', description: 'TypeScript/TSX/JS source snippet to audit for removed APIs, deprecations, or non-deterministic Remotion bugs.' },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['valid', 'errors', 'warnings', 'suggestions'],
      properties: {
        valid: { type: 'boolean' },
        errors: { type: 'array', items: { type: 'string' } },
        warnings: { type: 'array', items: { type: 'string' } },
        suggestions: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'asciify_recommend',
    title: 'Recommend the best Asciify entry, preset, component or creative authoring hatch',
    description: 'Deterministic weighted recommender that takes a goal (from turnkey presets to custom creative coding: custom hover/click physics, particle bursts, persistent trails, Game of Life, ASCII games, audio visualizers, custom shaders, 2×4 GPU braille/octant, dithering, SolidJS, standalone Web Components / HTMX / CDN, or Remotion video) and optional constraints (`zeroWebgl`, `video`, `framework`, `lightMode`, `nodeOnly`) and returns top-3 ranked Asciify choices with entry point, target API/preset/component, gzip cost note, WebGL vs zero-WebGL note, next MCP tool call, and starter snippet in both text and `structuredContent`.',
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      required: ['goal'],
      properties: {
        goal: { type: 'string', description: 'What you are building (e.g. "zero-WebGL light-mode dithered photo card", "SolidJS interactive hero", "HTMX Web Components CDN hero", "deterministic 60fps Remotion hero", "reactive footer brand wordmark").' },
        constraints: {
          type: 'object',
          properties: {
            zeroWebgl: { type: 'boolean', description: 'Require zero WebGL contexts (CSS/SVG/Canvas2D/DOM/pure Node only).' },
            video: { type: 'boolean', description: 'Target deterministic video rendering (Remotion, Hyperframes, Motion Canvas, FFmpeg).' },
            framework: { type: 'string', description: 'Target framework (react, nextjs, remotion, hyperframes, vue, nuxt, svelte, sveltekit, angular, astro, solid, elements, web-components, html, htmx, vanilla, node, python).' },
            lightMode: { type: 'boolean', description: 'Prioritize light-mode / paper editorial legibility.' },
            nodeOnly: { type: 'boolean', description: 'Must run purely in Node.js / Edge / Cloudflare Workers with zero DOM.' },
          },
        },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['goal', 'constraints', 'recommendations'],
      properties: {
        goal: { type: 'string' },
        constraints: { type: 'object' },
        recommendations: {
          type: 'array',
          items: {
            type: 'object',
            required: ['rank', 'id', 'title', 'score', 'entry', 'target', 'gzipCost', 'runtime', 'why', 'nextToolCall', 'snippet'],
            properties: {
              rank: { type: 'integer' },
              id: { type: 'string' },
              title: { type: 'string' },
              score: { type: 'number' },
              entry: { type: 'string' },
              target: { type: 'string' },
              gzipCost: { type: 'string' },
              runtime: { type: 'string' },
              why: { type: 'string' },
              nextToolCall: {
                type: 'object',
                required: ['tool', 'arguments'],
                properties: {
                  tool: { type: 'string' },
                  arguments: { type: 'object' },
                },
              },
              snippet: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    name: 'asciify_dither_svg',
    title: 'Generate zero-WebGL SVG & CSS dither pattern',
    description: 'Generates a pure, zero-WebGL tileable SVG dither pattern (bayer4, bayer8, blue-noise, halftone, lines, dots) plus ready-to-paste CSS background properties and data URI in text and `structuredContent`. Zero GPU cost, SSR-safe.',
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
    outputSchema: {
      type: 'object',
      required: ['options', 'svg', 'dataUri', 'css'],
      properties: {
        options: { type: 'object' },
        svg: { type: 'string' },
        dataUri: { type: 'string' },
        css: {
          type: 'object',
          properties: {
            backgroundImage: { type: 'string' },
            backgroundRepeat: { type: 'string' },
            backgroundSize: { type: 'string' },
            backgroundColor: { type: 'string' },
          },
          additionalProperties: true,
        },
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
    description: `Lists every valid option across asciify-engine: all ${MCP_ENTRY_POINTS.length} published entry points (incl. /react, /vue, /svelte, /angular, /astro, /solid, /elements, /elements/auto), ${MCP_BACKGROUNDS.length} backgrounds, ${MCP_FINISHES.length} unified finishes, ${MCP_MARKS.length} GPU marks (incl. true 2×4 braille & octant), ${MCP_KIT_STYLES.length} kit styles (KIT_STYLES), ${SHADER_PALETTE_COUNT} SHADER_PALETTES (+ ${UNIFIED_PALETTE_COUNT} unified PALETTES & ${STUDIO_PALETTE_COUNT} STUDIO_PALETTES), ${CHARSET_COUNT} canonical character sets, ${MCP_COMPONENTS.length} flagship components, ${MCP_SHADCN_ITEMS.length} shadcn items, ${MCP_RECIPES.length} production & creative authoring recipes, ${MCP_PROMPTS.length} prompts, ${MCP_DITHER_ENGINES.length} OKLab dither engines, ${MCP_BANNER_FONTS.length} banner fonts, live cell programming (asciify-engine/live), built-in 3D shapes, and documentation topics.`,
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

const textRes = (value: string, structuredContent?: Record<string, unknown>): McpToolResult => ({
  content: [{ type: 'text', text: value }],
  ...(structuredContent ? { structuredContent } : {}),
});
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

const DEPRECATED_PRESETS: Readonly<Record<string, string>> = {
  aurora: 'mesh (or shaderArcs with palette: "aurora")',
  rain: 'cascade',
  voidWell: 'halo',
  void: 'halo',
  facet: 'caustics',
  halftone: 'drift with mark: "dot" (or any preset with finish: "halftone")',
  noise: 'mesh',
  veil: 'mesh',
  stars: 'constellation',
  dna: 'halo',
  morph: 'mesh',
  terrain: 'contour',
  weave: 'interference',
  fire: 'mesh',
  wave: 'swell',
  dune: 'contour',
  circuit: 'constellation',
  silk: 'mesh with finish: "silk"',
  grid: 'interference',
  pulse: 'ripple',
  moire: 'interference',
  etch: 'contour',
};

const DEPRECATED_PRESET_LOWER: Readonly<Record<string, { canonical: string; replacement: string }>> = Object.fromEntries(
  Object.entries(DEPRECATED_PRESETS).map(([k, replacement]) => [k.toLowerCase(), { canonical: k, replacement }]),
);

const LEGACY_DITHER_REPLACEMENTS: Readonly<Record<string, string>> = {
  'sierra-two-row': 'sierra',
  'clustered-dot': 'halftone',
  'white-noise': 'noise',
  threshold: 'bayer2 (or lines)',
  crosshatch: 'diagonal-lines',
};

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

function closestCandidate(value: string, candidates: readonly string[], maxDist = 3): string | null {
  const target = value.toLowerCase();
  let best: string | null = null;
  let bestDist = Infinity;
  for (const cand of candidates) {
    const d = levenshtein(target, cand.toLowerCase());
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best && bestDist <= maxDist ? best : null;
}

const VALID_CSS_COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|--[\w-]+|var\(--[\w-]+(?:\s*,\s*[^)]+)?\)|(?:rgb|rgba|hsl|hsla|oklch|oklab|color)\([^)]+\)|transparent|currentColor)$/i;

function isValidCssColor(value: string): boolean {
  return VALID_CSS_COLOR_RE.test(value.trim());
}

function resolveBackgroundEntry(raw: string): McpBackgroundEntry | null {
  const trimmed = raw.trim();
  const canonicalId = BG_ALIASES[trimmed.toLowerCase()] ?? BG_ALIASES[trimmed] ?? trimmed;
  return MCP_BACKGROUNDS.find(b => b.id.toLowerCase() === canonicalId.toLowerCase()) ?? null;
}

function formatRecipeMarkdown(recipe: McpRecipe): string {
  return [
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
  ].join('\n');
}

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

function sanitizeNumberMap(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function sanitizePostMap(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const allowed = new Set(['bloom', 'bloomRadius', 'scanlines', 'grain', 'chroma', 'curvature', 'vignette', 'glitch', 'dust', 'tint', 'tintAmount', 'tintBlend']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.has(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length ? out : undefined;
}

export function generateBackgroundCode(input: Json): { ok: true; text: string } | { ok: false; error: string } {
  const rawPreset = typeof input.preset === 'string' ? input.preset.trim() : '';
  const bg = resolveBackgroundEntry(rawPreset);
  if (!bg) {
    const dep = DEPRECATED_PRESET_LOWER[rawPreset.toLowerCase()];
    const depNote = dep ? ` Note: "${dep.canonical}" is deprecated — use ${dep.replacement}.` : '';
    return { ok: false, error: `Unknown preset "${rawPreset}".${depNote} Valid presets (${MCP_BACKGROUNDS.length}): ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.` };
  }

  const finish = typeof input.finish === 'string' && (MCP_FINISHES as readonly string[]).includes(input.finish)
    ? input.finish as (typeof MCP_FINISHES)[number]
    : bg.defaultFinish;

  const rawPalette = typeof input.palette === 'string' ? input.palette.trim() : '';
  let paletteVal: string | string[] | undefined;
  if (Array.isArray(input.palette)) {
    const stops = input.palette.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map(s => s.trim()).slice(0, 6);
    if (stops.length >= 2) paletteVal = stops;
    else if (stops.length === 1) paletteVal = stops[0];
  } else if (rawPalette) {
    if (isShaderPaletteName(rawPalette)) paletteVal = rawPalette;
    else if (rawPalette.includes(',')) paletteVal = rawPalette.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);
    else paletteVal = rawPalette;
  } else if (finish !== 'plain') {
    paletteVal = bg.defaultPalette ?? 'thermal-violet';
  }

  const charset = typeof input.charset === 'string' && input.charset.trim() ? input.charset.trim() : undefined;
  const rawHover = typeof input.hover === 'string' ? input.hover : typeof input.cursor === 'string' ? input.cursor : undefined;
  const hover: (typeof MCP_CURSORS)[number] | false = rawHover !== undefined
    ? (rawHover === 'off' || rawHover === 'none' ? false : (MCP_CURSORS as readonly string[]).includes(rawHover) ? rawHover as (typeof MCP_CURSORS)[number] : bg.defaultCursor)
    : bg.defaultCursor;

  const rawClick = typeof input.click === 'string' ? input.click : typeof input.tap === 'string' ? input.tap : undefined;
  const click: (typeof MCP_CLICKS)[number] | false = rawClick === 'off' || rawClick === 'none'
    ? false
    : rawClick && (MCP_CLICKS as readonly string[]).includes(rawClick)
      ? rawClick as (typeof MCP_CLICKS)[number]
      : 'ring';

  const hoverOptions = sanitizeNumberMap(input.hoverOptions);
  const clickOptions = sanitizeNumberMap(input.clickOptions);
  const mark = typeof input.mark === 'string' && (MCP_MARKS as readonly string[]).includes(input.mark)
    ? input.mark as (typeof MCP_MARKS)[number]
    : undefined;
  const post = sanitizePostMap(input.post);
  const depth = typeof input.depth === 'boolean' ? input.depth : undefined;
  const frame = typeof input.frame === 'number' && Number.isFinite(input.frame) ? Math.max(0, Math.floor(input.frame)) : undefined;
  const fps = typeof input.fps === 'number' && Number.isFinite(input.fps) && input.fps > 0 ? Math.min(240, Math.round(input.fps)) : undefined;
  const time = typeof input.time === 'number' && Number.isFinite(input.time) ? Math.max(0, input.time) : undefined;
  const seed = typeof input.seed === 'number' && Number.isFinite(input.seed) ? input.seed : undefined;

  const clear = input.clear !== false;
  const audio = input.audio === true;
  const bpm = typeof input.bpm === 'number' && Number.isFinite(input.bpm) ? Math.max(40, Math.min(220, Math.round(input.bpm))) : undefined;
  const framework = (typeof input.framework === 'string' && (MCP_BACKGROUND_FRAMEWORKS as readonly string[]).includes(input.framework)
    ? input.framework
    : 'react') as McpBackgroundFramework;

  const optsLines: string[] = [`finish: ${JSON.stringify(finish)}`];
  if (paletteVal !== undefined) optsLines.push(`palette: ${JSON.stringify(paletteVal)}`);
  if (charset) optsLines.push(`charset: ${JSON.stringify(charset)}`);
  optsLines.push(`hover: ${JSON.stringify(hover)}`);
  optsLines.push(`click: ${JSON.stringify(click)}`);
  if (hoverOptions) optsLines.push(`hoverOptions: ${JSON.stringify(hoverOptions)}`);
  if (clickOptions) optsLines.push(`clickOptions: ${JSON.stringify(clickOptions)}`);
  if (mark) optsLines.push(`mark: ${JSON.stringify(mark)}`);
  if (post) optsLines.push(`post: ${JSON.stringify(post)}`);
  if (depth !== undefined) optsLines.push(`depth: ${depth}`);
  if (frame !== undefined) optsLines.push(`frame: ${frame}`);
  if (fps !== undefined) optsLines.push(`fps: ${fps}`);
  if (time !== undefined) optsLines.push(`time: ${time}`);
  if (seed !== undefined) optsLines.push(`seed: ${seed}`);
  if (clear) optsLines.push('clear: copyEl');
  if (audio) optsLines.push('audio: audioEl');
  else if (bpm) optsLines.push(`audio: { bpm: ${bpm} }`);

  const jsonConfig: Record<string, unknown> = {
    preset: bg.id,
    finish,
    ...(paletteVal !== undefined ? { palette: paletteVal } : {}),
    ...(charset ? { charset } : {}),
    hover,
    click,
    ...(hoverOptions ? { hoverOptions } : {}),
    ...(clickOptions ? { clickOptions } : {}),
    ...(mark ? { mark } : {}),
    ...(post ? { post } : {}),
    ...(depth !== undefined ? { depth } : {}),
    ...(frame !== undefined ? { frame } : {}),
    ...(fps !== undefined ? { fps } : {}),
    ...(time !== undefined ? { time } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(bpm && !audio ? { audio: { bpm } } : {}),
    ...(clear ? { clear: 'h1, .hero-copy', clearShape: 'text' } : {}),
  };

  const jsxProp = (key: string, val: unknown): string => {
    if (typeof val === 'string') return `${key}=${JSON.stringify(val)}`;
    if (typeof val === 'boolean') return val ? key : `${key}={false}`;
    return `${key}={${JSON.stringify(val)}}`;
  };

  const buildJsxProps = (extra: string[] = []): string[] => {
    const props: string[] = [
      jsxProp('preset', bg.id),
      jsxProp('finish', finish),
    ];
    if (paletteVal !== undefined) props.push(jsxProp('palette', paletteVal));
    if (charset) props.push(jsxProp('charset', charset));
    props.push(jsxProp('hover', hover));
    props.push(jsxProp('click', click));
    if (hoverOptions) props.push(jsxProp('hoverOptions', hoverOptions));
    if (clickOptions) props.push(jsxProp('clickOptions', clickOptions));
    if (mark) props.push(jsxProp('mark', mark));
    if (post) props.push(jsxProp('post', post));
    if (depth !== undefined) props.push(jsxProp('depth', depth));
    if (frame !== undefined) props.push(jsxProp('frame', frame));
    if (fps !== undefined) props.push(jsxProp('fps', fps));
    if (time !== undefined) props.push(jsxProp('time', time));
    if (seed !== undefined) props.push(jsxProp('seed', seed));
    if (bpm && !audio) props.push(`audio={{ bpm: ${bpm} }}`);
    props.push(...extra);
    return props;
  };

  const buildWebComponentAttrs = (): string => {
    const attrs: string[] = [
      `preset="${bg.id}"`,
      `finish="${finish}"`,
    ];
    if (typeof paletteVal === 'string') attrs.push(`palette="${paletteVal}"`);
    else if (Array.isArray(paletteVal)) attrs.push(`palette='${JSON.stringify(paletteVal)}'`);
    if (charset) attrs.push(`charset="${charset}"`);
    attrs.push(hover === false ? 'hover="false"' : `hover="${hover}"`);
    attrs.push(click === false ? 'click="false"' : `click="${click}"`);
    if (mark) attrs.push(`mark="${mark}"`);
    if (depth) attrs.push('depth="true"');
    if (frame !== undefined) attrs.push(`frame="${frame}"`);
    if (fps !== undefined) attrs.push(`fps="${fps}"`);
    if (time !== undefined) attrs.push(`time="${time}"`);
    if (seed !== undefined) attrs.push(`seed="${seed}"`);
    return attrs.join(' ');
  };

  const buildVueProps = (extra: string[] = []): string[] => {
    const vueProp = (key: string, val: unknown): string => {
      if (typeof val === 'string') return `${key}=${JSON.stringify(val)}`;
      if (typeof val === 'boolean') return val ? `:${key}="true"` : `:${key}="false"`;
      return `:${key}='${JSON.stringify(val)}'`;
    };
    const props: string[] = [
      vueProp('preset', bg.id),
      vueProp('finish', finish),
    ];
    if (paletteVal !== undefined) props.push(vueProp('palette', paletteVal));
    if (charset) props.push(vueProp('charset', charset));
    props.push(vueProp('hover', hover));
    props.push(vueProp('click', click));
    if (hoverOptions) props.push(vueProp('hoverOptions', hoverOptions));
    if (clickOptions) props.push(vueProp('clickOptions', clickOptions));
    if (mark) props.push(vueProp('mark', mark));
    if (post) props.push(vueProp('post', post));
    if (depth !== undefined) props.push(vueProp('depth', depth));
    if (frame !== undefined) props.push(vueProp('frame', frame));
    if (fps !== undefined) props.push(vueProp('fps', fps));
    if (time !== undefined) props.push(vueProp('time', time));
    if (seed !== undefined) props.push(vueProp('seed', seed));
    if (bpm && !audio) props.push(`:audio="{ bpm: ${bpm} }"`);
    props.push(...extra);
    return props;
  };

  const componentName = `${bg.name.replace(/[^a-zA-Z0-9]/g, '')}Hero`;
  let fence = 'tsx';
  let snippet: string;

  if (framework === 'remotion') {
    const remotionSeed = seed ?? 42;
    const remotionProps = [
      jsxProp('preset', bg.id),
      jsxProp('finish', finish),
      ...(paletteVal !== undefined ? [jsxProp('palette', paletteVal)] : []),
      ...(charset ? [jsxProp('charset', charset)] : []),
      ...(mark ? [jsxProp('mark', mark)] : []),
      ...(post ? [jsxProp('post', post)] : []),
      ...(depth !== undefined ? [jsxProp('depth', depth)] : []),
      'frame={frame}',
      'fps={fps}',
      `seed={${remotionSeed}}`,
      'allowSoftware',
      'preserveDrawingBuffer',
      "style={{ width: '100%', height: '100%' }}",
    ];
    snippet = `${imp('{ useEffect, useState }', 'react')}
${imp('{ AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig }', 'remotion')}
${imp('{ AsciiBackground, preloadBackground }', 'asciify-engine/react')}
${imp('{ enableVideoRenderMode }', 'asciify-engine/video')}

// Guarantee SwiftShader/Lambda WebGL2 support, screenshot readback, and 1.0x locked resolution:
enableVideoRenderMode();

export function ${componentName}Composition() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [readyHandle] = useState(() => delayRender('Preload Asciify ${bg.id}'));

  useEffect(() => {
    preloadBackground(${JSON.stringify(bg.id)}).then(() => continueRender(readyHandle));
  }, [readyHandle]);

  return (
    <AbsoluteFill style={{ background: '#08090c' }}>
      <AsciiBackground
        ${remotionProps.join('\n        ')}
      />
    </AbsoluteFill>
  );
}`;
  } else if (framework === 'hyperframes') {
    fence = 'ts';
    const targetFps = fps ?? 30;
    const targetSeed = seed ?? 42;
    snippet = `// Option A — Browser / Hyperframes deterministic WebGL2 capture
${imp('{ createVideoBackground, enableVideoRenderMode, preloadBackground, renderVideoFrameSequence }', 'asciify-engine/video')}

enableVideoRenderMode();
await preloadBackground(${JSON.stringify(bg.id)});

const videoBg = createVideoBackground(hostEl, ${JSON.stringify(bg.id)}, {
  finish: ${JSON.stringify(finish)},
  ${paletteVal !== undefined ? `palette: ${JSON.stringify(paletteVal)},\n  ` : ''}${charset ? `charset: ${JSON.stringify(charset)},\n  ` : ''}${mark ? `mark: ${JSON.stringify(mark)},\n  ` : ''}fps: ${targetFps},
  seed: ${targetSeed},
  allowSoftware: true,
  preserveDrawingBuffer: true,
});

await renderVideoFrameSequence({
  frames: ${targetFps * 5},
  fps: ${targetFps},
  target: videoBg,
  async onFrame({ frame, toDataUrl }) {
    const pngDataUrl = toDataUrl('image/png');
    await saveFrame(frame, pngDataUrl);
  },
});
videoBg.destroy();

// Option B — Pure-Node zero-WebGL frame rendering (Hyperframes / FFmpeg pipe)
${imp('{ renderBackgroundFrame }', 'asciify-engine/headless')}

const pngBytes = renderBackgroundFrame(${JSON.stringify(bg.id)}, {
  frame: ${frame ?? 0},
  fps: ${targetFps},
  seed: ${targetSeed},
  width: 1280,
  height: 720,
  finish: ${JSON.stringify(finish)},
  ${paletteVal !== undefined ? `palette: ${JSON.stringify(paletteVal)},\n  ` : ''}${charset ? `charset: ${JSON.stringify(charset)},\n  ` : ''}format: 'png',
});

// Option C — CLI direct MP4 / FFmpeg raw-RGBA stream:
// npx asciify-engine bg ${bg.id} --finish ${finish}${typeof paletteVal === 'string' ? ` --palette ${paletteVal}` : ''} --fps ${targetFps} --frames ${targetFps * 5} -o out.mp4`;
  } else if (framework === 'shadcn') {
    fence = 'tsx';
    const slug = clear ? 'ascii-hero' : 'asciify-background';
    const ShadcnComp = clear ? 'AsciiHero' : 'AsciifyBackground';
    const reactProps = buildJsxProps([
      ...(clear ? ['autoClear'] : []),
      "style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}",
    ]);
    snippet = `// 1. Install the shadcn registry component (use ascii-hero.json for hero sections, or asciify-background.json for arbitrary containers):
// npx shadcn@latest add https://asciify.org/r/ascii-hero.json
// npx shadcn@latest add https://asciify.org/r/asciify-background.json
// Or with "@asciify": "https://asciify.org/r/{name}.json" configured in components.json:
// npx shadcn@latest add @asciify/${slug}

'use client';
${imp(`{ ${ShadcnComp} }`, `@/components/asciify/${slug}`)}

export function ${componentName}() {
  return (
    <${ShadcnComp}
      ${reactProps.join('\n      ')}
    >
      <h1>Your headline</h1>
    </${ShadcnComp}>
  );
}`;
  } else if (framework === 'solid') {
    fence = 'tsx';
    const SolidTag = clear ? 'AsciiHero' : 'AsciiBackground';
    const solidProps = buildJsxProps([
      ...(clear ? ['autoClear'] : []),
      "style={{ position: 'relative', 'min-height': '80vh', display: 'grid', 'place-items': 'center' }}",
    ]);
    snippet = `// SolidJS / SolidStart (asciify-engine/solid) — also supports createAsciiBackground() and use:asciiHero directive
${imp(`{ ${SolidTag} }`, 'asciify-engine/solid')}

export function ${componentName}() {
  return (
    <${SolidTag}
      ${solidProps.join('\n      ')}
    >
      <h1>Your headline</h1>
    </${SolidTag}>
  );
}`;
  } else if (framework === 'web-components' || framework === 'web-component' || framework === 'elements') {
    fence = 'html';
    const extraOptions: Record<string, unknown> = {
      ...(hoverOptions ? { hoverOptions } : {}),
      ...(clickOptions ? { clickOptions } : {}),
      ...(post ? { post } : {}),
      ...(bpm && !audio ? { audio: { bpm } } : {}),
    };
    const hasExtraOptions = Object.keys(extraOptions).length > 0;
    snippet = `<!-- Option A — Bundler import via standalone asciify-engine/elements (zero framework deps) -->
<script type="module">
  ${imp('{ registerAsciifyElements }', 'asciify-engine/elements')}
  registerAsciifyElements();${hasExtraOptions ? `\n  const bgEl = document.querySelector('ascii-background');\n  if (bgEl) bgEl.options = ${JSON.stringify(extraOptions)};` : ''}
</script>
<!-- Option B — Zero-JS CDN auto-register (no bundler needed):
<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>
-->

<!-- Drop into HTML, HTMX, Rails, Laravel, Lit, Angular (CUSTOM_ELEMENTS_SCHEMA), Astro, Vue, Svelte, or any CMS -->
<section style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
  <ascii-background ${buildWebComponentAttrs()} style="position:absolute;inset:0;width:100%;height:100%"></ascii-background>
  <div class="hero-copy" style="position:relative;z-index:2">
    <h1>Your headline</h1>
  </div>
</section>`;
  } else if (framework === 'html') {
    fence = 'html';
    snippet = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${bg.name} — Asciify</title>
  <!-- Zero-JS CDN auto-defines <ascii-hero>, <ascii-background>, and <ascii-field> -->
  <script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>
</head>
<body style="margin:0;background:#08090c;color:#f4f3ef;font-family:system-ui,sans-serif">
  <section style="position:relative;min-height:100vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
    <ascii-background ${buildWebComponentAttrs()} style="position:absolute;inset:0;width:100%;height:100%"></ascii-background>
    <div class="hero-copy" style="position:relative;z-index:2;text-align:center">
      <h1>Your headline</h1>
    </div>
  </section>
</body>
</html>`;
  } else if (framework === 'vue') {
    fence = 'vue';
    const VueTag = clear ? 'AsciiHero' : 'AsciiBackground';
    const vueExtraProps: string[] = [];
    if (clear) vueExtraProps.push('autoClear');
    if (audio) vueExtraProps.push(':audio="audioRef ?? undefined"');
    vueExtraProps.push(`:style="{ position: 'relative', minHeight: '80vh', display: 'grid', placeItems: 'center' }"`);
    const vueProps = buildVueProps(vueExtraProps);
    snippet = `<script setup lang="ts">
${audio ? `${imp('{ ref }', 'vue')}\n` : ''}${imp(`{ ${VueTag} }`, 'asciify-engine/vue')}
${audio ? '\nconst audioRef = ref<HTMLAudioElement | null>(null);\n' : ''}</script>

<template>
  <${VueTag}
    ${vueProps.join('\n    ')}
  >
    ${audio ? '<audio ref="audioRef" src="/track.mp3" crossorigin="anonymous" />\n    ' : ''}<h1>Your headline</h1>
  </${VueTag}>
</template>`;
  } else if (framework === 'svelte') {
    fence = 'svelte';
    const svelteOpts = [
      `preset: ${JSON.stringify(bg.id)}`,
      ...optsLines.map(l => l.replace('copyEl', 'copyEl').replace('audioEl', 'audioEl')),
    ];
    snippet = `<script lang="ts">
  ${imp('{ asciiBackground }', 'asciify-engine/svelte')}
${clear ? '\n  let copyEl: HTMLElement | undefined;' : ''}${audio ? '\n  let audioEl: HTMLAudioElement | undefined;' : ''}
</script>

<section
  use:asciiBackground={{
    ${svelteOpts.join(',\n    ')},
  }}
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  ${audio ? '<audio bind:this={audioEl} src="/track.mp3" crossorigin="anonymous"></audio>\n  ' : ''}<div ${clear ? 'bind:this={copyEl} ' : ''}class="hero-copy" style="position:relative;z-index:2">
    <h1>Your headline</h1>
  </div>
</section>`;
  } else if (framework === 'angular') {
    fence = 'ts';
    const selector = `app-${bg.id.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}-hero`;
    const ngOpts = [
      `preset: ${JSON.stringify(bg.id)}`,
      ...optsLines.map(l =>
        l
          .replace('copyEl', 'this.copy()?.nativeElement')
          .replace('audioEl', 'this.audio()?.nativeElement'),
      ),
    ];
    snippet = `${imp('{ Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild }', '@angular/core')}
${imp('{ createAsciiBackgroundController }', 'asciify-engine/angular')}

@Component({
  selector: ${JSON.stringify(selector)},
  standalone: true,
  template: \`
    <section #host style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
      ${audio ? '<audio #audio src="/track.mp3" crossorigin="anonymous"></audio>\n      ' : ''}<div ${clear ? '#copy ' : ''}class="hero-copy" style="position:relative;z-index:2">
        <h1>Your headline</h1>
      </div>
    </section>
  \`,
})
export class ${componentName}Component {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  ${clear ? "private readonly copy = viewChild<ElementRef<HTMLElement>>('copy');\n  " : ''}${audio ? "private readonly audio = viewChild<ElementRef<HTMLAudioElement>>('audio');\n  " : ''}private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      createAsciiBackgroundController(
        this.host(),
        {
          ${ngOpts.join(',\n          ')},
        },
        { ngZone: this.ngZone, destroyRef: this.destroyRef },
      );
    });
  }
}`;
  } else if (framework === 'astro') {
    fence = 'astro';
    const astroHelper = clear ? 'astroHeroAttrs' : 'astroBackgroundAttrs';
    const astroOpts: string[] = [
      `preset: ${JSON.stringify(bg.id)}`,
      `finish: ${JSON.stringify(finish)}`,
    ];
    if (paletteVal !== undefined) astroOpts.push(`palette: ${JSON.stringify(paletteVal)}`);
    if (charset) astroOpts.push(`charset: ${JSON.stringify(charset)}`);
    astroOpts.push(`hover: ${JSON.stringify(hover)}`);
    astroOpts.push(`click: ${JSON.stringify(click)}`);
    if (hoverOptions) astroOpts.push(`hoverOptions: ${JSON.stringify(hoverOptions)}`);
    if (clickOptions) astroOpts.push(`clickOptions: ${JSON.stringify(clickOptions)}`);
    if (mark) astroOpts.push(`mark: ${JSON.stringify(mark)}`);
    if (post) astroOpts.push(`post: ${JSON.stringify(post)}`);
    if (depth !== undefined) astroOpts.push(`depth: ${depth}`);
    if (frame !== undefined) astroOpts.push(`frame: ${frame}`);
    if (fps !== undefined) astroOpts.push(`fps: ${fps}`);
    if (time !== undefined) astroOpts.push(`time: ${time}`);
    if (seed !== undefined) astroOpts.push(`seed: ${seed}`);
    if (clear) astroOpts.push('autoClear: true');
    if (bpm && !audio) astroOpts.push(`audio: { bpm: ${bpm} }`);

    snippet = `---
// src/components/${componentName}.astro (Astro 4/5 & Starlight — zero client framework)
${imp(`{ ${astroHelper} }`, 'asciify-engine/astro')}

const attrs = ${astroHelper}({
  ${astroOpts.join(',\n  ')},
});
---

<section
  {...attrs}
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  ${audio ? '<audio src="/track.mp3" crossorigin="anonymous"></audio>\n  ' : ''}<div class="hero-copy" style="position:relative;z-index:2">
    <slot><h1>Your headline</h1></slot>
  </div>
</section>

<script>
  // View Transitions (<ClientRouter />) safe: hydrates on astro:page-load & destroys on astro:before-swap
  ${imp('{ initAsciifyAstro }', 'asciify-engine/astro')}
  initAsciifyAstro();

  // Alternative — Native Web Components (<ascii-hero> / <ascii-background>):
  // ${imp('{ registerAsciifyElements }', 'asciify-engine/astro')}
  // registerAsciifyElements();
</script>`;
  } else if (framework === 'vanilla') {
    fence = 'ts';
    snippet = `${imp(`{ background, ${bg.exportName} }`, 'asciify-engine/backgrounds')}

const heroEl = document.querySelector<HTMLElement>('.hero')!;
${clear ? "const copyEl = heroEl.querySelector<HTMLElement>('.hero-copy') ?? undefined;\n" : ''}${audio ? "const audioEl = document.querySelector<HTMLAudioElement>('audio') ?? undefined;\n" : ''}const bg = background(heroEl, ${bg.exportName}, {
  ${optsLines.join(',\n  ')},
});

// Cleanup:
// bg.destroy();`;
  } else {
    // react | nextjs — clean v5.5 <AsciiHero> / <AsciiBackground> from asciify-engine/react
    const directive = framework === 'nextjs' ? `'use client';\n` : '';
    const Tag = clear ? 'AsciiHero' : 'AsciiBackground';
    const extraReactProps: string[] = [];
    if (clear) extraReactProps.push('autoClear');
    if (audio) extraReactProps.push('audio={audioEl}');
    extraReactProps.push("style={{ position: 'relative', minHeight: '80vh', display: 'grid', placeItems: 'center' }}");
    const reactProps = buildJsxProps(extraReactProps);

    if (audio) {
      snippet = `${directive}${imp('{ useState }', 'react')}
${imp(`{ ${Tag} }`, 'asciify-engine/react')}

export function ${componentName}() {
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  return (
    <${Tag}
      ${reactProps.join('\n      ')}
    >
      <audio ref={setAudioEl} src="/track.mp3" crossOrigin="anonymous" />
      <h1>Your headline</h1>
    </${Tag}>
  );
}`;
    } else {
      snippet = `${directive}${imp(`{ ${Tag} }`, 'asciify-engine/react')}

export function ${componentName}() {
  return (
    <${Tag}
      ${reactProps.join('\n      ')}
    >
      <h1>Your headline</h1>
    </${Tag}>
  );
}`;
    }
  }

  return {
    ok: true,
    text: [
      `# ${bg.name} (\`${bg.id}\`, group: ${bg.group})`,
      bg.summary,
      '',
      `\`\`\`${fence}`,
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

interface ComponentCodeSpec {
  id: string;
  title: string;
  exportName: string;
  entry: string;
  shadcnSlug?: string;
  defaultOptionsExpr: string;
  shadcnUsage: string;
  hostTag?: string;
  hostStyle?: string;
  hostInnerHtml?: string;
  isOneShotAction?: boolean;
  vanilla: string;
  react: string;
}

function toPascal(id: string): string {
  return id.split(/[^a-zA-Z0-9]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('');
}

function buildComponentCodeSpec(rawComponent: string): ComponentCodeSpec | null {
  const q = rawComponent.trim().toLowerCase();
  if (!q) return null;

  if (q === 'ascii-hero' || q === 'asciihero') {
    const slug = MCP_SHADCN_REGISTRY['ascii-hero'];
    return {
      id: 'ascii-hero',
      title: 'AsciiHero Drop-In Section',
      exportName: 'AsciiHero',
      entry: 'asciify-engine/react',
      shadcnSlug: slug,
      defaultOptionsExpr: `{
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'liquid-glass',
  click: 'gold-bloom',
}`,
      shadcnUsage: `${imp('{ AsciiHero }', `@/components/asciify/${slug}`)}

export function AsciifyHeroSection() {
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
      <h1>Living typography at 120fps.</h1>
    </AsciiHero>
  );
}`,
      vanilla: `${imp('{ background, shaderArcs }', 'asciify-engine/backgrounds')}

const bg = background(heroEl, shaderArcs, {
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'liquid-glass',
  click: 'gold-bloom',
  clear: heroCopyEl,
});
// Cleanup: bg.destroy();`,
      react: `${imp('{ AsciiHero }', 'asciify-engine/react')}

export function AsciifyHeroSection() {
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
      <h1>Living typography at 120fps.</h1>
    </AsciiHero>
  );
}`,
    };
  }

  const entry = MCP_COMPONENTS.find(c => c.id.toLowerCase() === q || c.exportName.toLowerCase() === q);
  if (!entry) return null;
  const shadcnSlug = MCP_SHADCN_REGISTRY[entry.id];
  const compName = `${toPascal(entry.id)}Demo`;

  const wrapUseAsciify = (
    importLine: string,
    mountExpr: string,
    optsBlock: string,
    tag = 'div',
    children = '',
    style = "{ position: 'relative', width: '100%', height: 420 }",
  ) => `${imp('{ useAsciify }', 'asciify-engine/react')}
${importLine}

export function ${compName}() {
  const [ref] = useAsciify(${mountExpr}, {
${optsBlock}
  });
  return <${tag} ref={ref} style={${style}}>${children}</${tag}>;
}`;

  switch (entry.id) {
    case 'hero-background':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  finish: 'hybrid',
  palette: 'thermal-violet',
  charset: 'braille',
  hover: 'liquid-glass',
  click: 'gold-bloom',
}`,
        shadcnUsage: `${imp('{ AsciifyBackground }', `@/components/asciify/${shadcnSlug}`)}

export function HeroBackgroundDemo() {
  return (
    <AsciifyBackground
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      charset="braille"
      hover="liquid-glass"
      click="gold-bloom"
      style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}
    >
      <h1>Your headline</h1>
    </AsciifyBackground>
  );
}`,
        vanilla: `${imp('{ background, shaderArcs }', 'asciify-engine/backgrounds')}

const bg = background(heroEl, shaderArcs, {
  finish: 'hybrid',
  palette: 'thermal-violet',
  charset: 'braille',
  hover: 'liquid-glass',
  click: 'gold-bloom',
  clear: heroCopyEl,
});
// Cleanup: bg.destroy();`,
        react: `${imp('{ AsciiHero }', 'asciify-engine/react')}

export function HeroBackgroundDemo() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      charset="braille"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}
    >
      <h1>Your headline</h1>
    </AsciiHero>
  );
}`,
      };
    case 'silk-veil':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  mode: 'dots',
  contentAware: true,
  tint: 'auto',
  hover: 'wake',
  click: 'ripple',
  state: 'done',
}`,
        hostInnerHtml: '<img src="/portrait.webp" alt="Portrait" style="width:100%;height:100%;object-fit:cover" />',
        shadcnUsage: `${imp('{ SilkVeil }', `@/components/asciify/${shadcnSlug}`)}

export function SilkVeilDemo() {
  return (
    <SilkVeil
      src="/portrait.webp"
      alt="Portrait"
      mode="dots"
      state="done"
      contentAware
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ silkVeil }', 'asciify-engine/components')}

const veil = silkVeil(stageEl, {
  mode: 'dots',
  contentAware: true,
  tint: 'auto',
  hover: 'wake',
  click: 'ripple',
  state: 'generating',
});
// When ready: veil.refreshContent(); veil.setState('done'); veil.ripple(0.5, 0.5);
// Cleanup: veil.destroy();`,
        react: wrapUseAsciify(
          imp('{ silkVeil }', 'asciify-engine/components'),
          'silkVeil',
          `    mode: 'dots',
    contentAware: true,
    tint: 'auto',
    hover: 'wake',
    click: 'ripple',
    state: 'done',`,
          'div',
          '\n      <img src="/portrait.webp" alt="Portrait" style={{ width: \'100%\', height: \'100%\', objectFit: \'cover\' }} />\n    ',
        ),
      };
    case 'wave-transition':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  direction: 'horizontal',
  palette: 'thermal-violet',
  mark: 'dot',
  duration: 720,
}`,
        hostStyle: 'position:relative;width:100%;height:360px',
        shadcnUsage: `${imp('{ useRef, useState }', 'react')}
${imp('{ WaveTransition }', `@/components/asciify/${shadcnSlug}`)}
${imp('type { WaveTransitionHandle }', 'asciify-engine/components')}

export function WaveTransitionDemo() {
  const [slide, setSlide] = useState(0);
  const waveRef = useRef<WaveTransitionHandle | null>(null);

  return (
    <WaveTransition
      ref={waveRef}
      options={{ direction: 'horizontal', palette: 'thermal-violet', mark: 'dot', duration: 720 }}
      style={{ height: 360 }}
    >
      <button onClick={() => waveRef.current?.swap(() => setSlide(s => (s + 1) % 3))}>
        Slide {slide + 1} — Next
      </button>
    </WaveTransition>
  );
}`,
        vanilla: `${imp('{ waveTransition }', 'asciify-engine/components')}

const wave = waveTransition(stageEl, {
  direction: 'horizontal',
  palette: 'thermal-violet',
  mark: 'dot',
  duration: 720,
});
// Trigger swap: await wave.swap(() => renderNextSlide());
// Cleanup: wave.destroy();`,
        react: `${imp('{ useState }', 'react')}
${imp('{ useAsciify }', 'asciify-engine/react')}
${imp('{ waveTransition }', 'asciify-engine/components')}

export function WaveTransitionDemo() {
  const [slide, setSlide] = useState(0);
  const [ref, handle] = useAsciify(waveTransition, {
    direction: 'horizontal',
    palette: 'thermal-violet',
    mark: 'dot',
    duration: 720,
  });

  return (
    <div ref={ref} style={{ position: 'relative', height: 360 }}>
      <button onClick={() => handle?.swap(() => setSlide(s => (s + 1) % 3))}>
        Slide {slide + 1} — Next
      </button>
    </div>
  );
}`,
      };
    case 'wrapped-field':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  style: 'topographic',
  finish: 'hybrid',
  palette: 'thermal-violet',
  charset: 'braille',
  bpm: 120,
}`,
        shadcnUsage: `${imp('{ WrappedField }', `@/components/asciify/${shadcnSlug}`)}

export function WrappedFieldDemo() {
  return (
    <WrappedField
      options={{
        style: 'topographic',
        finish: 'hybrid',
        palette: 'thermal-violet',
        charset: 'braille',
        bpm: 120,
      }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ wrappedField }', 'asciify-engine/backgrounds')}

const field = wrappedField(stageEl, {
  style: 'topographic',
  finish: 'hybrid',
  palette: 'thermal-violet',
  charset: 'braille',
  bpm: 120,
});
// Cleanup: field.destroy();`,
        react: wrapUseAsciify(
          imp('{ wrappedField }', 'asciify-engine/backgrounds'),
          'wrappedField',
          `    style: 'topographic',
    finish: 'hybrid',
    palette: 'thermal-violet',
    charset: 'braille',
    bpm: 120,`,
        ),
      };
    case 'ascii-compare':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  image: '/photo.webp',
  position: 50,
  look: { charset: 'braille', cellSize: 6 },
}`,
        shadcnUsage: `${imp('{ AsciiCompare }', `@/components/asciify/${shadcnSlug}`)}

export function AsciiCompareDemo() {
  return (
    <AsciiCompare
      src="/photo.webp"
      alt="Photo to ASCII comparison"
      position={50}
      options={{ look: { charset: 'braille', cellSize: 6 } }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ compare }', 'asciify-engine/components')}

const lens = compare(stageEl, {
  image: '/photo.webp',
  position: 50,
  look: { charset: 'braille', cellSize: 6 },
});
// Cleanup: lens.destroy();`,
        react: wrapUseAsciify(
          imp('{ compare }', 'asciify-engine/components'),
          'compare',
          `    image: '/photo.webp',
    position: 50,
    look: { charset: 'braille', cellSize: 6 },`,
        ),
      };
    case 'dither-image':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  src: '/photo.webp',
  algorithm: 'atkinson',
  palette: ['#0b0c10', '#f4f3ef'],
  colorSpace: 'oklab',
  linear: true,
  serpentine: true,
  scale: 2,
  amount: 1,
  threshold: 0.5,
}`,
        shadcnUsage: `${imp('{ DitherImage }', `@/components/asciify/${shadcnSlug}`)}

export function DitherImageDemo() {
  return (
    <DitherImage
      src="/photo.webp"
      alt="OKLab dithered portrait"
      algorithm="atkinson"
      palette={['#0b0c10', '#f4f3ef']}
      colorSpace="oklab"
      linear
      serpentine
      scale={2}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ ditherImage }', 'asciify-engine/components')}

// Zero-WebGL OKLab Canvas2D across all 19 dither engines (set \`algorithm\`):
const dithered = ditherImage(stageEl, {
  src: '/photo.webp',
  algorithm: 'atkinson', // floyd-steinberg | atkinson | riemersma | blue-noise | bayer8 | halftone | ...
  palette: ['#0b0c10', '#f4f3ef'],
  colorSpace: 'oklab',
  linear: true,
  serpentine: true,
  scale: 2,
  amount: 1,
  threshold: 0.5,
});

// Or omit \`algorithm\` for WebGL2 mode (\`mark: 'bayer'\`, \`tones\`, \`reveal: 'visible'\`).
// Cleanup: dithered.destroy();`,
        react: wrapUseAsciify(
          imp('{ ditherImage }', 'asciify-engine/components'),
          'ditherImage',
          `    src: '/photo.webp',
    algorithm: 'atkinson',
    palette: ['#0b0c10', '#f4f3ef'],
    colorSpace: 'oklab',
    linear: true,
    scale: 2,
    amount: 1,
    threshold: 0.5,`,
        ),
      };
    case 'ascii-globe':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  layout: 'dome',
  dial: true,
  country: 'US',
  accent: '#f26522',
  ripple: true,
  hover: 'lift',
  selectOnClick: true,
}`,
        shadcnUsage: `${imp('{ AsciifyGlobe }', `@/components/asciify/${shadcnSlug}`)}

export function AsciiGlobeDemo() {
  return (
    <AsciifyGlobe
      options={{
        layout: 'dome',
        dial: true,
        country: 'US',
        accent: '#f26522',
        ripple: true,
        hover: 'lift',
        selectOnClick: true,
      }}
      style={{ height: 480, width: '100%' }}
    />
  );
}`,
        vanilla: `${imp('{ globe }', 'asciify-engine/components')}

const g = globe(stageEl, {
  layout: 'dome',       // 'full' | 'dome'
  dial: true,           // curved A-Z country dial (wheel, click, arrows, type-to-jump)
  country: 'US',        // highlight any of 200 ISO countries with exact border flood
  accent: '#f26522',
  ripple: true,         // click anywhere or select a country for 3D geodesic shockwaves
  hover: 'lift',
  selectOnClick: true,
});
// g.selectCountry('JP'); g.ripple(35.7, 139.7); g.setMode('mercury'); g.destroy();`,
        react: wrapUseAsciify(
          imp('{ globe }', 'asciify-engine/components'),
          'globe',
          `    mode: 'dots',
    speed: 6,
    markers: [
      { lat: 37.77, lon: -122.42, label: 'San Francisco' },
      { lat: 35.68, lon: 139.65, label: 'Tokyo' },
    ],
    arcs: [{ from: { lat: 37.77, lon: -122.42 }, to: { lat: 35.68, lon: 139.65 } }],`,
        ),
      };
    case 'morph-hero':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  sources: ['/frame-1.webp', '/frame-2.webp'],
  hold: 4200,
  transition: 750,
  look: { charset: 'braille', cellSize: 6 },
}`,
        shadcnUsage: `${imp('{ MorphHero }', `@/components/asciify/${shadcnSlug}`)}

export function MorphHeroDemo() {
  return (
    <MorphHero
      sources={['/frame-1.webp', '/frame-2.webp']}
      hold={4200}
      transition={750}
      options={{ look: { charset: 'braille', cellSize: 6 } }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ morphField }', 'asciify-engine/components')}

const morph = morphField(stageEl, {
  sources: ['/frame-1.webp', '/frame-2.webp'],
  hold: 4200,
  transition: 750,
  look: { charset: 'braille', cellSize: 6 },
});
// Cleanup: morph.destroy();`,
        react: wrapUseAsciify(
          imp('{ morphField }', 'asciify-engine/components'),
          'morphField',
          `    sources: ['/frame-1.webp', '/frame-2.webp'],
    hold: 4200,
    transition: 750,
    look: { charset: 'braille', cellSize: 6 },`,
        ),
      };
    case 'dither-glow':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  lights: [{ x: 0.5, y: 1.04, radius: 0.55, strength: 1, aspect: 0.5 }],
  colors: ['#3a0f04', '#9c2f0c', '#ee5f1c', '#ffa65a', '#fff8ec'],
  base: 0.14,
  motion: 0.35,
  follow: 0.05,
  pointer: 0.4,
  layer: 'under',
}`,
        hostTag: 'section',
        hostInnerHtml: '<h2>Printed ambient glow</h2>',
        shadcnUsage: `${imp('{ DitherGradient }', `@/components/asciify/${shadcnSlug}`)}

export function DitherGlowDemo() {
  return (
    <DitherGradient
      options={{
        lights: [{ x: 0.5, y: 1.04, radius: 0.55, strength: 1, aspect: 0.5 }],
        colors: ['#3a0f04', '#9c2f0c', '#ee5f1c', '#ffa65a', '#fff8ec'],
        base: 0.14,
        motion: 0.35,
        follow: 0.05,
        pointer: 0.4,
        layer: 'under',
      }}
      style={{ width: '100%', height: 420 }}
    >
      <h2>Printed ambient glow</h2>
    </DitherGradient>
  );
}`,
        vanilla: `${imp('{ ditherGradient }', 'asciify-engine/components')}

const glow = ditherGradient(stageEl, {
  lights: [{ x: 0.5, y: 1.04, radius: 0.55, strength: 1, aspect: 0.5 }],
  colors: ['#3a0f04', '#9c2f0c', '#ee5f1c', '#ffa65a', '#fff8ec'],
  base: 0.14,
  motion: 0.35,
  follow: 0.05,
  pointer: 0.4,
  layer: 'under',
});
// Cleanup: glow.destroy();`,
        react: wrapUseAsciify(
          imp('{ ditherGradient }', 'asciify-engine/components'),
          'ditherGradient',
          `    lights: [{ x: 0.5, y: 1.04, radius: 0.55, strength: 1, aspect: 0.5 }],
    colors: ['#3a0f04', '#9c2f0c', '#ee5f1c', '#ffa65a', '#fff8ec'],
    base: 0.14,
    motion: 0.35,
    follow: 0.05,
    pointer: 0.4,
    layer: 'under',`,
          'section',
          '\n      <h2>Printed ambient glow</h2>\n    ',
        ),
      };
    case 'image-accordion':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  images: [
    { src: '/a.webp', alt: 'Studio A', title: 'Frame 01' },
    { src: '/b.webp', alt: 'Studio B', title: 'Frame 02' },
    { src: '/c.webp', alt: 'Studio C', title: 'Frame 03' },
  ],
  open: 0,
  look: { charset: 'standard', cellSize: 6 },
}`,
        shadcnUsage: `${imp('{ ImageAccordion }', `@/components/asciify/${shadcnSlug}`)}

export function ImageAccordionDemo() {
  return (
    <ImageAccordion
      images={[
        { src: '/a.webp', alt: 'Studio A', title: 'Frame 01' },
        { src: '/b.webp', alt: 'Studio B', title: 'Frame 02' },
        { src: '/c.webp', alt: 'Studio C', title: 'Frame 03' },
      ]}
      open={0}
      options={{ look: { charset: 'standard', cellSize: 6 } }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ accordion }', 'asciify-engine/components')}

const acc = accordion(stageEl, {
  images: [
    { src: '/a.webp', alt: 'Studio A', title: 'Frame 01' },
    { src: '/b.webp', alt: 'Studio B', title: 'Frame 02' },
    { src: '/c.webp', alt: 'Studio C', title: 'Frame 03' },
  ],
  open: 0,
  look: { charset: 'standard', cellSize: 6 },
});
// Cleanup: acc.destroy();`,
        react: wrapUseAsciify(
          imp('{ accordion }', 'asciify-engine/components'),
          'accordion',
          `    images: [
      { src: '/a.webp', alt: 'Studio A', title: 'Frame 01' },
      { src: '/b.webp', alt: 'Studio B', title: 'Frame 02' },
      { src: '/c.webp', alt: 'Studio C', title: 'Frame 03' },
    ],
    open: 0,
    look: { charset: 'standard', cellSize: 6 },`,
        ),
      };
    case 'video':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  src: '/reel.mp4',
  poster: '/poster.webp',
  autoplay: true,
  flowLock: true,
  color: true,
  look: { charset: 'braille', cellSize: 6 },
}`,
        shadcnUsage: `${imp('{ AsciiVideo }', `@/components/asciify/${shadcnSlug}`)}

export function VideoDemo() {
  return (
    <AsciiVideo
      src="/reel.mp4"
      poster="/poster.webp"
      autoplay
      flowLock
      color
      options={{ look: { charset: 'braille', cellSize: 6 } }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ asciiVideo }', 'asciify-engine/components')}

const vid = asciiVideo(stageEl, {
  src: '/reel.mp4',
  poster: '/poster.webp',
  autoplay: true,
  flowLock: true,
  color: true,
  look: { charset: 'braille', cellSize: 6 },
});
// Cleanup: vid.destroy();`,
        react: wrapUseAsciify(
          imp('{ asciiVideo }', 'asciify-engine/components'),
          'asciiVideo',
          `    src: '/reel.mp4',
    poster: '/poster.webp',
    autoplay: true,
    flowLock: true,
    color: true,
    look: { charset: 'braille', cellSize: 6 },`,
        ),
      };
    case 'ascii-disintegrate':
      return {
        ...entry,
        shadcnSlug,
        isOneShotAction: true,
        defaultOptionsExpr: `{
  duration: 620,
  collapse: true,
  remove: false,
  look: { charset: 'standard', cellSize: 6 },
}`,
        shadcnUsage: `${imp('{ AsciiDisintegrate }', `@/components/asciify/${shadcnSlug}`)}

export function AsciiDisintegrateDemo() {
  return (
    <AsciiDisintegrate duration={620} collapse>
      <span>Removable item</span>
    </AsciiDisintegrate>
  );
}`,
        vanilla: `${imp('{ disintegrate }', 'asciify-engine/components')}

deleteBtn.onclick = async () => {
  await disintegrate(rowEl, {
    duration: 620,
    collapse: true,
    remove: false,
    look: { charset: 'standard', cellSize: 6 },
  });
};`,
        react: `${imp('{ useRef, useState }', 'react')}
${imp('{ disintegrate }', 'asciify-engine/components')}

export function AsciiDisintegrateDemo() {
  const rowRef = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  if (gone) return null;
  return (
    <div ref={rowRef} style={{ padding: 16, border: '1px solid #2a2c34', borderRadius: 10 }}>
      <span>Removable item</span>
      <button
        onClick={async () => {
          if (rowRef.current) await disintegrate(rowRef.current, { duration: 620, collapse: true });
          setGone(true);
        }}
      >
        Remove
      </button>
    </div>
  );
}`,
      };
    case 'text-decode':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  scramble: true,
  duration: 850,
  replayOnHover: true,
  trigger: 'visible',
}`,
        hostTag: 'h2',
        hostStyle: 'font-size:36px;margin:0',
        hostInnerHtml: 'Living typography at 120fps',
        shadcnUsage: `${imp('{ TextDecode }', `@/components/asciify/${shadcnSlug}`)}

export function TextDecodeDemo() {
  return (
    <TextDecode duration={850} replayOnHover trigger="visible" style={{ fontSize: 36 }}>
      Living typography at 120fps
    </TextDecode>
  );
}`,
        vanilla: `${imp('{ decode }', 'asciify-engine/components')}

const dec = decode(headlineEl, {
  scramble: true,
  duration: 850,
  replayOnHover: true,
  trigger: 'visible',
});
// Cleanup: dec.destroy();`,
        react: wrapUseAsciify(
          imp('{ decode }', 'asciify-engine/components'),
          'decode',
          `    scramble: true,
    duration: 850,
    replayOnHover: true,
    trigger: 'visible',`,
          'h2',
          'Living typography at 120fps',
          "{ fontSize: 36, margin: 0 }",
        ),
      };
    case 'wordmark':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  text: 'asciify',
  font: '"Fraunces", Georgia, serif',
  fontWeight: 600,
  ink: '#141413',
  look: { cellSize: 6, hover: 'fluid' },
}`,
        hostStyle: 'position:relative;width:100%;aspect-ratio:1251/277;background:transparent',
        shadcnUsage: `${imp('{ AsciiWordmark }', `@/components/asciify/${shadcnSlug}`)}

export function WordmarkDemo() {
  return (
    <AsciiWordmark
      text="asciify"
      font='"Fraunces", Georgia, serif'
      fontWeight={600}
      options={{ ink: '#141413', look: { cellSize: 6, hover: 'fluid' } }}
      style={{ width: '100%', aspectRatio: '1251 / 277', background: 'transparent' }}
    />
  );
}`,
        vanilla: `${imp('{ wordmark }', 'asciify-engine/components')}

await document.fonts?.load('600 100px "Fraunces", Georgia, serif', 'asciify').catch(() => {});
const wm = wordmark(footerEl, {
  text: 'asciify',
  font: '"Fraunces", Georgia, serif',
  fontWeight: 600,
  ink: '#141413',
  look: { cellSize: 6, hover: 'fluid' },
});
// Cleanup: wm.destroy();`,
        react: wrapUseAsciify(
          imp('{ wordmark }', 'asciify-engine/components'),
          'wordmark',
          `    text: 'asciify',
    font: '"Fraunces", Georgia, serif',
    fontWeight: 600,
    ink: '#141413',
    look: { cellSize: 6, hover: 'fluid' },`,
          'div',
          '',
          "{ position: 'relative', width: '100%', aspectRatio: '1251 / 277', background: 'transparent' }",
        ),
      };
    case 'ascii-chart':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  values: [34, 58, 82, 69, 94],
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
}`,
        hostStyle: 'position:relative;width:100%;height:220px',
        shadcnUsage: `${imp('{ AsciiChart }', `@/components/asciify/${shadcnSlug}`)}

export function AsciiChartDemo() {
  return (
    <AsciiChart
      values={[34, 58, 82, 69, 94]}
      labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']}
      style={{ width: '100%', height: 220 }}
    />
  );
}`,
        vanilla: `${imp('{ blockChart }', 'asciify-engine/components')}

const chart = blockChart(stageEl, {
  values: [34, 58, 82, 69, 94],
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  onHover: (idx, value, label) => console.log(idx, label, value),
});
// Cleanup: chart.destroy();`,
        react: wrapUseAsciify(
          imp('{ blockChart }', 'asciify-engine/components'),
          'blockChart',
          `    values: [34, 58, 82, 69, 94],
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],`,
          'div',
          '',
          "{ position: 'relative', width: '100%', height: 220 }",
        ),
      };
    case 'glyph-odometer':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  value: 4820,
  face: 'text',
  duration: 380,
  stagger: 55,
}`,
        hostTag: 'span',
        hostStyle: 'font-size:44px;font-variant-numeric:tabular-nums',
        shadcnUsage: `${imp('{ GlyphOdometer }', `@/components/asciify/${shadcnSlug}`)}

export function GlyphOdometerDemo() {
  return <GlyphOdometer value={4820} face="text" duration={380} stagger={55} style={{ fontSize: 44 }} />;
}`,
        vanilla: `${imp('{ odometer }', 'asciify-engine/components')}

const counter = odometer(statEl, {
  value: 4820,
  format: v => Math.round(v).toLocaleString('en'),
  face: 'text',
  duration: 380,
  stagger: 55,
});
// Update later: counter.set(5120);
// Cleanup: counter.destroy();`,
        react: wrapUseAsciify(
          imp('{ odometer }', 'asciify-engine/components'),
          'odometer',
          `    value: 4820,
    face: 'text',
    duration: 380,
    stagger: 55,`,
          'span',
          '',
          "{ fontSize: 44, fontVariantNumeric: 'tabular-nums' }",
        ),
      };
    case 'voice-field':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  style: 'moon',
  mode: 'dots',
  palette: 'thermal-violet',
}`,
        hostStyle: 'position:relative;width:280px;height:280px',
        shadcnUsage: `${imp('{ VoiceOrb }', `@/components/asciify/${shadcnSlug}`)}

export function VoiceFieldDemo() {
  return <VoiceOrb styleVariant="moon" mode="dots" palette="thermal-violet" style={{ width: 280, height: 280 }} />;
}`,
        vanilla: `${imp('{ voiceOrb }', 'asciify-engine/components')}

const orb = voiceOrb(stageEl, {
  style: 'moon',
  mode: 'dots',
  palette: 'thermal-violet',
});
// await orb.mic(); // or orb.think(); orb.speak(); orb.level(0.6);
// Cleanup: orb.destroy();`,
        react: wrapUseAsciify(
          imp('{ voiceOrb }', 'asciify-engine/components'),
          'voiceOrb',
          `    style: 'moon',
    mode: 'dots',
    palette: 'thermal-violet',`,
          'div',
          '',
          "{ position: 'relative', width: 280, height: 280 }",
        ),
      };
    case 'ascii-dropzone':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  preview: 'ascii',
  look: { charset: 'braille', cellSize: 6 },
}`,
        hostStyle: 'position:relative;width:100%;height:320px;border:1px dashed currentColor;border-radius:12px',
        shadcnUsage: `${imp('{ AsciiDropzone }', `@/components/asciify/${shadcnSlug}`)}

export function AsciiDropzoneDemo() {
  return (
    <AsciiDropzone
      preview="ascii"
      options={{ look: { charset: 'braille', cellSize: 6 } }}
      style={{ width: '100%', height: 320 }}
    />
  );
}`,
        vanilla: `${imp('{ dropzone }', 'asciify-engine/components')}

const dz = dropzone(zoneEl, {
  preview: 'ascii', // 'ascii' | 'photo'
  look: { charset: 'braille', cellSize: 6 },
  onImage: item => console.log('Loaded', item.name, item.width, item.height),
});
// Cleanup: dz.destroy();`,
        react: wrapUseAsciify(
          imp('{ dropzone }', 'asciify-engine/components'),
          'dropzone',
          `    preview: 'ascii',
    look: { charset: 'braille', cellSize: 6 },`,
          'div',
          '',
          "{ position: 'relative', width: '100%', height: 320, border: '1px dashed currentColor', borderRadius: 12 }",
        ),
      };
    case 'stream-text':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  transition: 'ink',
  inlineCode: true,
  headColor: '#ffffff',
  roll: 165,
  stagger: 7,
  caret: true,
}`,
        hostStyle: 'position:relative;width:100%;min-height:80px',
        shadcnUsage: `${imp('{ useEffect, useRef }', 'react')}
${imp('{ StreamText }', `@/components/asciify/${shadcnSlug}`)}
${imp('type { StreamTextHandle }', 'asciify-engine/components')}

export function StreamTextDemo({ text = 'Verified \`verify.rs\` with zero allocations.' }: { text?: string }) {
  const streamRef = useRef<StreamTextHandle | null>(null);

  useEffect(() => {
    streamRef.current?.write(text);
    void streamRef.current?.done();
  }, [text]);

  return <StreamText ref={streamRef} transition="ink" inlineCode headColor="#ffffff" caret />;
}`,
        vanilla: `${imp('{ streamText }', 'asciify-engine/components')}

const stream = streamText(bodyEl, {
  transition: 'ink', // 'ink' | 'shutter' | 'decode'
  inlineCode: true,
  headColor: '#ffffff',
  roll: 165,
  stagger: 7,
  caret: true,
});
stream.write('Verified \`verify.rs\` with zero allocations.');
await stream.done();
// Cleanup: stream.destroy();`,
        react: `${imp('{ useEffect, useRef }', 'react')}
${imp('{ streamText }', 'asciify-engine/components')}

export function StreamTextDemo({ text = 'Verified \`verify.rs\` with zero allocations.' }: { text?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handle = streamText(el, { transition: 'ink', inlineCode: true, headColor: '#ffffff', caret: true });
    handle.write(text);
    void handle.done();
    return () => handle.destroy();
  }, [text]);

  return <div ref={ref} />;
}`,
      };
    case 'thinking':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  style: 'pulse',
  shimmer: true,
  labels: { thinking: 'Reasoning', done: (s: number) => \`Thought for \${s}s\` },
}`,
        hostStyle: 'position:relative;width:100%;min-height:80px',
        shadcnUsage: `${imp('{ AiThinking }', `@/components/asciify/${shadcnSlug}`)}

export function ThinkingDemo() {
  return (
    <AiThinking
      styleVariant="pulse"
      shimmer
      labels={{ thinking: 'Reasoning', done: s => \`Thought for \${s}s\` }}
    />
  );
}`,
        vanilla: `${imp('{ thinking }', 'asciify-engine/components')}

const reasoning = thinking(answerEl, {
  label: labelEl,
  indicator: ribbonEl,
  thought: whisperEl,
  style: 'pulse', // 'pulse' | 'matrix' | 'spectrum' | 'scan'
  shimmer: true,
  labels: { thinking: 'Reasoning', done: s => \`Thought for \${s}s\` },
});
reasoning.thought('Checking zero-copy verification path…');
// Cleanup: reasoning.destroy();`,
        react: `${imp('{ useEffect, useRef }', 'react')}
${imp('{ thinking }', 'asciify-engine/components')}

export function ThinkingDemo() {
  const answerRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const thoughtRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!answerRef.current) return;
    const handle = thinking(answerRef.current, {
      label: labelRef.current ?? undefined,
      indicator: indicatorRef.current ?? undefined,
      thought: thoughtRef.current ?? undefined,
      style: 'pulse',
      shimmer: true,
    });
    handle.thought('Inspecting shader uniforms and frame timing…');
    return () => handle.destroy();
  }, []);

  return (
    <div>
      <span ref={labelRef}>Reasoning</span>
      <div ref={indicatorRef} style={{ width: '100%', height: 36 }} />
      <div ref={thoughtRef} style={{ opacity: 0.72, fontSize: 13 }} />
      <div ref={answerRef} />
    </div>
  );
}`,
      };
    case 'spatial-relight':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  parallax: 0.55,
  light: 0.9,
  rim: 0.65,
  mark: 'dots',
  lightColor: '#fff5e6',
  rimColor: '#7ec4ff',
  breathe: true,
}`,
        hostInnerHtml: '<img src="/portrait.webp" alt="Subject" style="width:100%;height:100%;object-fit:cover" />',
        shadcnUsage: `${imp('{ SpatialRelight }', `@/components/asciify/${shadcnSlug}`)}

export function SpatialRelightDemo() {
  return (
    <SpatialRelight
      src="/portrait.webp"
      alt="Subject"
      parallax={0.55}
      light={0.9}
      rim={0.65}
      mark="dots"
      options={{ lightColor: '#fff5e6', rimColor: '#7ec4ff', breathe: true }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ spatialRelight }', 'asciify-engine/components')}

// Runs on-device int8 SpatialUNetV2 3D depth + surface normals (zero external ML deps)
const scene = spatialRelight(stageEl, {
  parallax: 0.55,
  light: 0.9,
  rim: 0.65,
  mark: 'dots', // 'none' | 'dots' | 'ascii' | 'engraving'
  lightColor: '#fff5e6',
  rimColor: '#7ec4ff',
  breathe: true,
});
// Cleanup: scene.destroy();`,
        react: wrapUseAsciify(
          imp('{ spatialRelight }', 'asciify-engine/components'),
          'spatialRelight',
          `    parallax: 0.55,
    light: 0.9,
    rim: 0.65,
    mark: 'dots',
    lightColor: '#fff5e6',
    rimColor: '#7ec4ff',
    breathe: true,`,
          'div',
          '\n      <img src="/portrait.webp" alt="Subject" style={{ width: \'100%\', height: \'100%\', objectFit: \'cover\' }} />\n    ',
        ),
      };
    case 'luxury-field':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  source: '/portrait.webp',
  material: 'mercury',
  cellSize: 9,
  theme: 'dark',
  intensity: 1.15,
  interactive: true,
}`,
        shadcnUsage: `${imp('{ LuxuryField }', `@/components/asciify/${shadcnSlug}`)}

export function LuxuryFieldDemo() {
  return (
    <LuxuryField
      source="/portrait.webp"
      material="mercury"
      cellSize={9}
      intensity={1.15}
      interactive
      options={{ theme: 'dark' }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ luxuryField }', 'asciify-engine/components')}

const luxury = luxuryField(stageEl, {
  source: '/portrait.webp',
  material: 'mercury', // 'mercury' | 'prism' | 'foil' | 'silk'
  cellSize: 9,
  theme: 'dark',
  intensity: 1.15,
  interactive: true,
});
// Switch live without recompile: luxury.setMaterial('foil');
// Cleanup: luxury.destroy();`,
        react: wrapUseAsciify(
          imp('{ luxuryField }', 'asciify-engine/components'),
          'luxuryField',
          `    source: '/portrait.webp',
    material: 'mercury',
    cellSize: 9,
    theme: 'dark',
    intensity: 1.15,
    interactive: true,`,
        ),
      };
    case 'dual-reality':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  lightSource: '/light-subject.webp',
  darkSource: '/dark-subject.webp',
  style: 'optical',
  backdropMode: 'split',
  labels: true,
  lightLabel: 'Light mode',
  darkLabel: 'Dark mode',
  interactive: true,
}`,
        shadcnUsage: `${imp('{ DualReality }', `@/components/asciify/${shadcnSlug}`)}

export function DualRealityDemo() {
  return (
    <DualReality
      lightSource="/light-subject.webp"
      darkSource="/dark-subject.webp"
      styleVariant="optical"
      backdropMode="split"
      interactive
      options={{ labels: true, lightLabel: 'Light mode', darkLabel: 'Dark mode' }}
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ dualRealityField }', 'asciify-engine/components')}

const illusion = dualRealityField(stageEl, {
  lightSource: '/light-subject.webp',
  darkSource: '/dark-subject.webp',
  style: 'optical', // 'optical' | 'ascii'
  backdropMode: 'split', // 'split' | 'light' | 'dark' | 'checker'
  labels: true,
  lightLabel: 'Light mode',
  darkLabel: 'Dark mode',
  interactive: true,
});
// Export single dual-polarity artwork: illusion.exportPng() / illusion.exportSvg()
// Cleanup: illusion.destroy();`,
        react: wrapUseAsciify(
          imp('{ dualRealityField }', 'asciify-engine/components'),
          'dualRealityField',
          `    lightSource: '/light-subject.webp',
    darkSource: '/dark-subject.webp',
    style: 'optical',
    backdropMode: 'split',
    labels: true,
    lightLabel: 'Light mode',
    darkLabel: 'Dark mode',
    interactive: true,`,
        ),
      };
    case 'variable-copy':
      return {
        ...entry,
        shadcnSlug,
        defaultOptionsExpr: `{
  source: '/portrait.webp',
  text: 'ASCIIFY RENDERS LIGHT AS READABLE TYPOGRAPHY. ',
  cols: 68,
  theme: 'dark',
  color: true,
  interactive: true,
}`,
        shadcnUsage: `${imp('{ VariableCopy }', `@/components/asciify/${shadcnSlug}`)}

export function VariableCopyDemo() {
  return (
    <VariableCopy
      source="/portrait.webp"
      text="ASCIIFY RENDERS LIGHT AS READABLE TYPOGRAPHY. "
      cols={68}
      theme="dark"
      color
      interactive
      style={{ width: '100%', height: 420 }}
    />
  );
}`,
        vanilla: `${imp('{ variableCopyField }', 'asciify-engine/components')}

const manifesto = variableCopyField(stageEl, {
  source: '/portrait.webp',
  text: 'ASCIIFY RENDERS LIGHT AS READABLE TYPOGRAPHY. ',
  cols: 68,
  theme: 'dark',
  color: true,
  interactive: true,
});
// Export selectable HTML or PNG: manifesto.exportHtml() / manifesto.exportPng()
// Cleanup: manifesto.destroy();`,
        react: wrapUseAsciify(
          imp('{ variableCopyField }', 'asciify-engine/components'),
          'variableCopyField',
          `    source: '/portrait.webp',
    text: 'ASCIIFY RENDERS LIGHT AS READABLE TYPOGRAPHY. ',
    cols: 68,
    theme: 'dark',
    color: true,
    interactive: true,`,
        ),
      };
    default:
      return null;
  }
}

function indentBlock(block: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return block.split('\n').map((line, i) => (i === 0 ? line : `${pad}${line}`)).join('\n');
}

export function generateComponentCode(input: Json): { ok: true; text: string } | { ok: false; error: string } {
  const raw = typeof input.component === 'string' ? input.component.trim() : '';
  const spec = buildComponentCodeSpec(raw);
  if (!spec) {
    return {
      ok: false,
      error: `Unknown component "${raw}". Valid components (${MCP_COMPONENTS.length}): ${MCP_COMPONENTS.map(c => c.id).join(', ')}.`,
    };
  }
  const rawFw = typeof input.framework === 'string' ? input.framework.trim().toLowerCase() : 'react';
  const normalizedFw = rawFw === 'web-component' ? 'web-components' : rawFw;
  const framework = (MCP_COMPONENT_FRAMEWORKS as readonly string[]).includes(normalizedFw)
    ? normalizedFw as McpComponentFramework
    : 'react';

  const shadcnCmd = spec.shadcnSlug ? `npx shadcn@latest add https://asciify.org/r/${spec.shadcnSlug}.json` : null;
  const shadcnNsCmd = spec.shadcnSlug ? `npx shadcn@latest add @asciify/${spec.shadcnSlug}` : null;
  const parts: string[] = [
    `# ${spec.title} (\`${spec.id}\` · export \`${spec.exportName}\` from \`${spec.entry}\`)`,
  ];

  const isHeroOrBg = spec.id === 'ascii-hero' || spec.id === 'hero-background';
  const className = `${toPascal(spec.id)}Component`;
  const hostTag = spec.hostTag ?? 'div';
  const hostStyle = spec.hostStyle ?? 'position:relative;width:100%;height:420px';
  const hostInner = spec.hostInnerHtml ?? '';

  if (framework === 'shadcn') {
    if (shadcnCmd && shadcnNsCmd) {
      parts.push(
        '',
        '## Install via shadcn registry',
        '```bash',
        shadcnCmd,
        '# Or configure "@asciify": "https://asciify.org/r/{name}.json" in components.json:',
        shadcnNsCmd,
        '```',
      );
    }
    parts.push('', '## Component usage', '```tsx', `'use client';\n${spec.shadcnUsage}`, '```');
  } else if (framework === 'vue') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```vue',
        `<script setup lang="ts">
${imp('{ AsciiHero }', 'asciify-engine/vue')}
</script>

<template>
  <AsciiHero
    preset="shaderArcs"
    finish="hybrid"
    palette="thermal-violet"
    hover="liquid-glass"
    click="gold-bloom"
    autoClear
    :style="{ minHeight: '80vh', display: 'grid', placeItems: 'center' }"
  >
    <h1>Living typography at 120fps.</h1>
  </AsciiHero>
</template>`,
        '```',
      );
    } else if (spec.isOneShotAction) {
      parts.push(
        '',
        '```vue',
        `<script setup lang="ts">
${imp('{ ref }', 'vue')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

const rowRef = ref<HTMLElement | null>(null);
const gone = ref(false);

async function removeRow() {
  if (rowRef.value) await ${spec.exportName}(rowRef.value, ${indentBlock(spec.defaultOptionsExpr, 2)});
  gone.value = true;
}
</script>

<template>
  <div v-if="!gone" ref="rowRef" style="padding:16px;border:1px solid #2a2c34;border-radius:10px">
    <span>Removable item</span>
    <button @click="removeRow">Remove</button>
  </div>
</template>`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```vue',
        `<script setup lang="ts">
${imp('{ useAsciify }', 'asciify-engine/vue')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

const { target } = useAsciify(${spec.exportName}, ${spec.defaultOptionsExpr});
</script>

<template>
  <${hostTag} ref="target" style="${hostStyle}">${hostInner}</${hostTag}>
</template>`,
        '```',
      );
    }
  } else if (framework === 'svelte') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```svelte',
        `<script lang="ts">
  ${imp('{ asciiBackground }', 'asciify-engine/svelte')}
  let copyEl: HTMLElement | undefined;
</script>

<section
  use:asciiBackground={{
    preset: 'shaderArcs',
    finish: 'hybrid',
    palette: 'thermal-violet',
    hover: 'liquid-glass',
    click: 'gold-bloom',
    clear: copyEl,
  }}
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  <div bind:this={copyEl} style="position:relative;z-index:2">
    <h1>Living typography at 120fps.</h1>
  </div>
</section>`,
        '```',
      );
    } else if (spec.isOneShotAction) {
      parts.push(
        '',
        '```svelte',
        `<script lang="ts">
  ${imp(`{ ${spec.exportName} }`, spec.entry)}

  let rowEl: HTMLElement | undefined;
  let gone = $state(false);

  async function removeRow() {
    if (rowEl) await ${spec.exportName}(rowEl, ${indentBlock(spec.defaultOptionsExpr, 4)});
    gone = true;
  }
</script>

{#if !gone}
  <div bind:this={rowEl} style="padding:16px;border:1px solid #2a2c34;border-radius:10px">
    <span>Removable item</span>
    <button onclick={removeRow}>Remove</button>
  </div>
{/if}`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```svelte',
        `<script lang="ts">
  ${imp('{ asciify }', 'asciify-engine/svelte')}
  ${imp(`{ ${spec.exportName} }`, spec.entry)}
</script>

<${hostTag}
  use:asciify={{
    mount: ${spec.exportName},
    options: ${indentBlock(spec.defaultOptionsExpr, 4)},
  }}
  style="${hostStyle}"
>${hostInner}</${hostTag}>`,
        '```',
      );
    }
  } else if (framework === 'angular') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```ts',
        `${imp('{ Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild }', '@angular/core')}
${imp('{ createAsciiBackgroundController }', 'asciify-engine/angular')}

@Component({
  selector: 'app-ascii-hero',
  standalone: true,
  template: \`
    <section #host style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
      <div #copy style="position:relative;z-index:2"><h1>Living typography at 120fps.</h1></div>
    </section>
  \`,
})
export class ${className} {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly copy = viewChild<ElementRef<HTMLElement>>('copy');
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      createAsciiBackgroundController(
        this.host(),
        {
          preset: 'shaderArcs',
          finish: 'hybrid',
          palette: 'thermal-violet',
          hover: 'liquid-glass',
          click: 'gold-bloom',
          clear: this.copy()?.nativeElement,
        },
        { ngZone: this.ngZone, destroyRef: this.destroyRef },
      );
    });
  }
}`,
        '```',
      );
    } else if (spec.isOneShotAction) {
      parts.push(
        '',
        '```ts',
        `${imp('{ Component, ElementRef, signal, viewChild }', '@angular/core')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

@Component({
  selector: 'app-${spec.id}',
  standalone: true,
  template: \`
    @if (!gone()) {
      <div #host style="padding:16px;border:1px solid #2a2c34;border-radius:10px">
        <span>Removable item</span>
        <button (click)="removeRow()">Remove</button>
      </div>
    }
  \`,
})
export class ${className} {
  private readonly host = viewChild<ElementRef<HTMLElement>>('host');
  readonly gone = signal(false);

  async removeRow() {
    const el = this.host()?.nativeElement;
    if (el) await ${spec.exportName}(el, ${indentBlock(spec.defaultOptionsExpr, 4)});
    this.gone.set(true);
  }
}`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```ts',
        `${imp('{ Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild }', '@angular/core')}
${imp('{ createAsciifyController }', 'asciify-engine/angular')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

@Component({
  selector: 'app-${spec.id}',
  standalone: true,
  template: \`<${hostTag} #host style="${hostStyle}">${hostInner}</${hostTag}>\`,
})
export class ${className} {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      createAsciifyController(
        ${spec.exportName},
        this.host(),
        ${indentBlock(spec.defaultOptionsExpr, 8)},
        { ngZone: this.ngZone, destroyRef: this.destroyRef },
      );
    });
  }
}`,
        '```',
      );
    }
  } else if (framework === 'astro') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```astro',
        `---
// src/components/${toPascal(spec.id)}.astro (Astro 4/5 & Starlight — zero client framework)
${imp('{ astroHeroAttrs }', 'asciify-engine/astro')}

const heroAttrs = astroHeroAttrs({
  preset: 'shaderArcs',
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'liquid-glass',
  click: 'gold-bloom',
  autoClear: true,
});
---

<section
  {...heroAttrs}
  style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center"
>
  <div class="hero-copy" style="position:relative;z-index:2">
    <slot><h1>Living typography at 120fps.</h1></slot>
  </div>
</section>

<script>
  // View Transitions (<ClientRouter />) safe: hydrates on astro:page-load & destroys on astro:before-swap
  ${imp('{ initAsciifyAstro }', 'asciify-engine/astro')}
  initAsciifyAstro();
</script>`,
        '```',
      );
    } else if (spec.isOneShotAction) {
      parts.push(
        '',
        '```astro',
        `---
// src/components/${toPascal(spec.id)}.astro (Astro 4/5 & View Transitions safe)
---

<div data-asciify-component="${spec.id}" style="padding:16px;border:1px solid #2a2c34;border-radius:10px">
  <span>Removable item</span>
  <button data-asciify-remove type="button">Remove</button>
</div>

<script>
  ${imp('{ onAstroPageLoad }', 'asciify-engine/astro')}
  ${imp(`{ ${spec.exportName} }`, spec.entry)}

  onAstroPageLoad(() => {
    const row = document.querySelector<HTMLElement>('[data-asciify-component="${spec.id}"]');
    const btn = row?.querySelector<HTMLButtonElement>('[data-asciify-remove]');
    if (!row || !btn) return;
    const onClick = async () => {
      await ${spec.exportName}(row, ${indentBlock(spec.defaultOptionsExpr, 6)});
      row.remove();
    };
    btn.addEventListener('click', onClick);
    return () => btn.removeEventListener('click', onClick);
  });
</script>`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```astro',
        `---
// src/components/${toPascal(spec.id)}.astro (Astro 4/5 & View Transitions safe)
---

<${hostTag} data-asciify-component="${spec.id}" style="${hostStyle}">${hostInner}</${hostTag}>

<script>
  ${imp('{ mountAsciifyAstro, onAstroPageLoad }', 'asciify-engine/astro')}
  ${imp(`{ ${spec.exportName} }`, spec.entry)}

  // Re-mounts on astro:page-load and automatically destroys on astro:before-swap
  onAstroPageLoad(() => {
    const host = document.querySelector<HTMLElement>('[data-asciify-component="${spec.id}"]');
    if (!host) return;
    const ctrl = mountAsciifyAstro(host, ${spec.exportName}, ${indentBlock(spec.defaultOptionsExpr, 4)});
    return () => ctrl.destroy();
  });
</script>`,
        '```',
      );
    }
  } else if (framework === 'solid') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```tsx',
        `// SolidJS / SolidStart (asciify-engine/solid) — also supports createAsciiBackground() and use:asciiHero
${imp('{ AsciiHero }', 'asciify-engine/solid')}

export function ${toPascal(spec.id)}Solid() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ position: 'relative', 'min-height': '80vh', display: 'grid', 'place-items': 'center' }}
    >
      <h1>Living typography at 120fps.</h1>
    </AsciiHero>
  );
}`,
        '```',
      );
    } else if (spec.isOneShotAction) {
      parts.push(
        '',
        '```tsx',
        `${imp('{ createSignal, Show }', 'solid-js')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

export function ${toPascal(spec.id)}Solid() {
  const [gone, setGone] = createSignal(false);
  let rowEl: HTMLDivElement | undefined;

  async function removeRow() {
    if (rowEl) await ${spec.exportName}(rowEl, ${indentBlock(spec.defaultOptionsExpr, 4)});
    setGone(true);
  }

  return (
    <Show when={!gone()}>
      <div ref={rowEl} style="padding:16px;border:1px solid #2a2c34;border-radius:10px">
        <span>Removable item</span>
        <button onClick={removeRow}>Remove</button>
      </div>
    </Show>
  );
}`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```tsx',
        `${imp('{ createAsciify }', 'asciify-engine/solid')}
${imp(`{ ${spec.exportName} }`, spec.entry)}

export function ${toPascal(spec.id)}Solid() {
  const { ref } = createAsciify(${spec.exportName}, ${indentBlock(spec.defaultOptionsExpr, 2)});

  return (
    <${hostTag} ref={ref} style="${hostStyle}">${hostInner}</${hostTag}>
  );
}`,
        '```',
      );
    }
  } else if (framework === 'web-components' || framework === 'elements') {
    if (isHeroOrBg) {
      parts.push(
        '',
        '```html',
        `<!-- Option A — Standalone asciify-engine/elements (zero framework deps) -->
<script type="module">
  ${imp('{ registerAsciifyElements }', 'asciify-engine/elements')}
  registerAsciifyElements();
</script>
<!-- Option B — Zero-JS CDN auto-define:
<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>
-->

<section style="position:relative;min-height:80vh;overflow:hidden;isolation:isolate;display:grid;place-items:center">
  <ascii-background preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" style="position:absolute;inset:0;width:100%;height:100%"></ascii-background>
  <div style="position:relative;z-index:2"><h1>Living typography at 120fps.</h1></div>
</section>`,
        '```',
      );
    } else {
      parts.push(
        '',
        '```ts',
        `// For backgrounds/heroes/fields, register built-in <ascii-background>, <ascii-hero>, <ascii-field>:
// ${imp('{ registerAsciifyElements }', 'asciify-engine/elements')}
// registerAsciifyElements();
// Or zero-JS CDN: <script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>

// Or wrap \`${spec.exportName}\` as a standard Custom Element:
${spec.vanilla}`,
        '```',
      );
    }
  } else if (framework === 'vanilla') {
    parts.push('', '```ts', spec.vanilla, '```');
    if (shadcnCmd) parts.push('', `shadcn CLI (for React/Next.js projects): \`${shadcnCmd}\` (or \`${shadcnNsCmd}\`)`);
  } else {
    const code = framework === 'nextjs' ? `'use client';\n${spec.react}` : spec.react;
    parts.push('', '```tsx', code, '```');
    if (shadcnCmd) parts.push('', `Optional shadcn registry install: \`${shadcnCmd}\` (or \`${shadcnNsCmd}\`)`);
  }

  return { ok: true, text: parts.join('\n') };
}

export interface AsciifyValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  suggestions: string[];
}

export function validateAsciify(input: Json): AsciifyValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const suggestions: string[] = [];

  const config = input.config && typeof input.config === 'object' && !Array.isArray(input.config)
    ? (input.config as Record<string, unknown>)
    : null;
  const code = typeof input.code === 'string' ? input.code : null;

  if (!config && code === null) {
    return {
      valid: false,
      errors: ['Provide `config` (object) and/or `code` (string) to validate.'],
      warnings,
      suggestions: ['Example: `{ "config": { "preset": "shaderArcs", "finish": "hybrid", "hover": "liquid-glass" } }`.'],
    };
  }

  if (config) {
    // 1. Preset
    if (config.preset !== undefined) {
      if (typeof config.preset !== 'string' || !config.preset.trim()) {
        errors.push('`preset` must be a non-empty string preset ID.');
      } else {
        const raw = config.preset.trim();
        const dep = DEPRECATED_PRESET_LOWER[raw.toLowerCase()];
        if (dep) {
          warnings.push(`Preset "${raw}" is deprecated.`);
          suggestions.push(`Replace deprecated preset "${raw}" with ${dep.replacement}.`);
        } else {
          const hit = resolveBackgroundEntry(raw);
          if (!hit) {
            const near = closestCandidate(raw, MCP_BACKGROUNDS.map(b => b.id));
            errors.push(`Unknown preset "${raw}". Valid presets (${MCP_BACKGROUNDS.length}): ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.`);
            if (near) suggestions.push(`Did you mean preset "${near}"?`);
          } else if (hit.id !== raw) {
            suggestions.push(`Prefer canonical preset ID "${hit.id}" instead of "${raw}".`);
          }
        }
      }
    }

    // 2. Finish / surface
    const rawFinish = config.finish !== undefined ? config.finish : config.surface;
    if (config.surface !== undefined && config.finish === undefined) {
      suggestions.push('Prefer canonical `finish` over legacy alias `surface`.');
    }
    if (rawFinish !== undefined) {
      if (typeof rawFinish !== 'string' || !(MCP_FINISHES as readonly string[]).includes(rawFinish)) {
        errors.push(`Invalid finish ${JSON.stringify(rawFinish)}. Valid finishes (${MCP_FINISHES.length}): ${MCP_FINISHES.join(', ')}.`);
        const near = typeof rawFinish === 'string' ? closestCandidate(rawFinish, MCP_FINISHES) : null;
        if (near) suggestions.push(`Did you mean finish "${near}"?`);
      }
    }

    // 3. Hover / cursor
    const rawHover = config.hover !== undefined ? config.hover : config.cursor;
    if (config.cursor !== undefined && config.hover === undefined) {
      suggestions.push('Prefer canonical `hover` over legacy alias `cursor` (v5.2+).');
    }
    if (rawHover !== undefined && typeof rawHover !== 'boolean') {
      if (typeof rawHover !== 'string') {
        errors.push(`Invalid hover ${JSON.stringify(rawHover)}. Expected one of ${MCP_CURSORS.join(', ')}, "none", or false.`);
      } else if (rawHover.toLowerCase() === 'rake') {
        warnings.push('Hover "rake" is deprecated.');
        suggestions.push('Replace deprecated hover "rake" with "silk-fold" (for backgrounds/fields) or "silk" (for Studio).');
      } else if (rawHover === 'off') {
        warnings.push('Hover value "off" is CLI/MCP shorthand; use "none" or `false` in runtime API configs.');
        suggestions.push('Set `hover: false` or `hover: "none"` in runtime configs.');
      } else if (rawHover !== 'none' && !(MCP_CURSORS as readonly string[]).includes(rawHover)) {
        errors.push(`Unknown hover "${rawHover}". Valid field/background hovers (${MCP_CURSORS.length}): ${MCP_CURSORS.join(', ')}, plus "none" or false.`);
        const near = closestCandidate(rawHover, MCP_CURSORS);
        if (near) suggestions.push(`Did you mean hover "${near}"?`);
      }
    }

    // 4. Click / tap
    const rawClick = config.click !== undefined ? config.click : config.tap;
    if (config.tap !== undefined && config.click === undefined) {
      suggestions.push('Prefer canonical `click` over legacy alias `tap` (v5.2+).');
    }
    if (rawClick !== undefined && typeof rawClick !== 'boolean') {
      if (typeof rawClick !== 'string') {
        errors.push(`Invalid click ${JSON.stringify(rawClick)}. Expected one of ${MCP_CLICKS.join(', ')}, "none", or false.`);
      } else if (rawClick === 'off') {
        warnings.push('Click value "off" is CLI/MCP shorthand; use "none" or `false` in runtime API configs.');
        suggestions.push('Set `click: false` or `click: "none"` in runtime configs.');
      } else if (rawClick !== 'none' && !(MCP_CLICKS as readonly string[]).includes(rawClick)) {
        errors.push(`Unknown click "${rawClick}". Valid clicks (${MCP_CLICKS.length}): ${MCP_CLICKS.join(', ')}, plus "none" or false.`);
        const near = closestCandidate(rawClick, MCP_CLICKS);
        if (near) suggestions.push(`Did you mean click "${near}"?`);
      }
    }

    // 5. Palette
    if (config.palette !== undefined) {
      const pal = config.palette;
      if (typeof pal === 'string') {
        const trimmed = pal.trim();
        if (!trimmed) {
          errors.push('`palette` cannot be an empty string.');
        } else if (!isShaderPaletteName(trimmed) && !isValidCssColor(trimmed)) {
          const stops = trimmed.includes(',') ? trimmed.split(',').map(s => s.trim()).filter(Boolean) : [];
          if (!(stops.length >= 2 && stops.length <= 6 && stops.every(isValidCssColor))) {
            const allPaletteNames = [...new Set([...Object.keys(SHADER_PALETTES), ...Object.keys(PALETTES), ...Object.keys(STUDIO_PALETTES)])];
            errors.push(`Unknown palette "${trimmed}". Pass a named palette (e.g. ${Object.keys(SHADER_PALETTES).slice(0, 8).join(', ')}, ...), a CSS color (#hex / var(--token)), or 2–6 hex stops.`);
            const near = closestCandidate(trimmed, allPaletteNames);
            if (near) suggestions.push(`Did you mean palette "${near}"?`);
          }
        }
      } else if (Array.isArray(pal)) {
        if (pal.length < 2 || pal.length > 6) {
          errors.push(`Palette array must contain 2 to 6 color stops (got ${pal.length}).`);
        } else if (!pal.every(c => typeof c === 'string' && isValidCssColor(c))) {
          errors.push('Every entry in a `palette` array must be a valid CSS color string (hex, rgb/hsl/oklch, or CSS var).');
        }
      } else if (pal && typeof pal === 'object') {
        const obj = pal as Record<string, unknown>;
        if (obj.light === undefined && obj.dark === undefined) {
          errors.push('Object `palette` must specify `light` and/or `dark` color strings.');
        } else {
          for (const key of ['light', 'dark'] as const) {
            if (obj[key] !== undefined && (typeof obj[key] !== 'string' || !isValidCssColor(obj[key] as string))) {
              errors.push(`\`palette.${key}\` must be a valid CSS color string.`);
            }
          }
        }
      } else {
        errors.push('`palette` must be a named palette string, CSS color, 2–6 color stop array, or `{ light, dark }` object.');
      }
    }

    // 6. Charset
    if (config.charset !== undefined) {
      if (typeof config.charset !== 'string' || config.charset.length === 0) {
        errors.push('`charset` must be a named CHARACTER_SETS key or a custom ramp string (at least 2 characters).');
      } else {
        const cs = config.charset;
        const keys = Object.keys(CHARACTER_SETS);
        const exactMatch = keys.find(k => k.toLowerCase() === cs.toLowerCase() || k.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() === cs.toLowerCase());
        if (!exactMatch) {
          if (cs.length < 2) {
            errors.push(`Custom \`charset\` "${cs}" must contain at least 2 characters.`);
          } else if (/^[a-zA-Z-]+$/.test(cs)) {
            const near = closestCandidate(cs, keys, 2);
            if (near) {
              warnings.push(`Charset "${cs}" is not a built-in name and will be treated as a literal character ramp.`);
              suggestions.push(`Did you mean named charset "${near}"?`);
            }
          }
        } else if (exactMatch !== cs) {
          suggestions.push(`Prefer canonical charset key "${exactMatch}" instead of "${cs}".`);
        }
      }
    }

    // 7. Dither algorithm (`ditherAlgorithm` or `algorithm`)
    const rawDither = config.ditherAlgorithm !== undefined ? config.ditherAlgorithm : config.algorithm;
    if (rawDither !== undefined) {
      if (typeof rawDither !== 'string' || !(DITHER_ALGORITHMS as readonly string[]).includes(rawDither)) {
        const legacy = typeof rawDither === 'string' ? LEGACY_DITHER_REPLACEMENTS[rawDither.toLowerCase()] : undefined;
        errors.push(`Invalid ditherAlgorithm ${JSON.stringify(rawDither)}. Valid engines (${MCP_DITHER_ENGINES.length} + "none"): ${MCP_DITHER_ENGINES.join(', ')}.`);
        if (legacy) {
          suggestions.push(`Replace "${String(rawDither)}" with "${legacy}".`);
        } else if (typeof rawDither === 'string') {
          const near = closestCandidate(rawDither, MCP_DITHER_ENGINES);
          if (near) suggestions.push(`Did you mean ditherAlgorithm "${near}"?`);
        }
      }
    }

    // 8. Mark
    if (config.mark !== undefined) {
      if (typeof config.mark !== 'string' || !(MCP_MARKS as readonly string[]).includes(config.mark)) {
        errors.push(`Invalid mark ${JSON.stringify(config.mark)}. Valid marks (${MCP_MARKS.length}): ${MCP_MARKS.join(', ')}.`);
      }
    }

    // 9. Numeric bounds
    if (config.fps !== undefined && (typeof config.fps !== 'number' || !Number.isFinite(config.fps) || config.fps <= 0)) {
      errors.push('`fps` must be a positive number (e.g. 24, 30, or 60).');
    }
    if (config.cellSize !== undefined && (typeof config.cellSize !== 'number' || !Number.isFinite(config.cellSize) || config.cellSize < 2 || config.cellSize > 96)) {
      warnings.push('`cellSize` should normally be between 3 and 96 CSS px.');
    }
    if (config.bpm !== undefined && config.audio === undefined && config.preset !== undefined) {
      warnings.push('`background()` takes `audio: { bpm: 120 }` rather than a top-level `bpm` key.');
      suggestions.push(`Use \`audio: { bpm: ${String(config.bpm)} }\` on background() / <AsciiBackground>.`);
    }
  }

  if (code !== null) {
    // 1. Removed v5 APIs
    if (/\bART_STYLE_PRESETS\b/.test(code)) {
      errors.push('`ART_STYLE_PRESETS` was removed in asciify-engine v5.');
      suggestions.push('Use `STYLES` / `STYLE_GROUPS` from `asciify-engine` or `StudioSettings.style`.');
    }
    if (/\bCHARSET_SEQUENCES\b/.test(code)) {
      errors.push('`CHARSET_SEQUENCES` was removed in asciify-engine v5.');
      suggestions.push('Use `CHARACTER_SETS` / `CHARSETS` from `asciify-engine/studio` or `asciify-engine`.');
    }
    if (/\bLIVING_STYLE_PRESETS\b/.test(code)) {
      errors.push('`LIVING_STYLE_PRESETS` was removed in asciify-engine v5.');
      suggestions.push('Use `livingStill` from `asciify-engine/components` or `background()` with unified `finish`.');
    }
    if (/\bsetEffectParams\b/.test(code)) {
      errors.push('`setEffectParams` was removed in v5.2.');
      suggestions.push('Mutate `customHover.params` directly or pass `hoverOptions` / `clickOptions` to `.update()`.');
    }

    // 2. Deprecated presets in code (preset="aurora", preset: 'rain', background(el, voidWell, ...))
    for (const [depName, replacement] of Object.entries(DEPRECATED_PRESETS)) {
      const propRe = new RegExp(`\\bpreset\\s*(?:=|:)\\s*['"]${depName}['"]`, 'g');
      const callRe = new RegExp(`\\bbackground\\s*\\([^,]+,\\s*${depName}\\b`, 'g');
      const importRe = new RegExp(`\\{[^}]*\\b${depName}\\b[^}]*\\}\\s*fr` + `om\\s*['"]asciify-engine`, 'g');
      if (propRe.test(code) || callRe.test(code) || importRe.test(code)) {
        warnings.push(`Deprecated preset "${depName}" detected in code.`);
        suggestions.push(`Replace "${depName}" with ${replacement}.`);
      }
    }

    // 3. Deprecated hover 'rake' in code
    if (/\b(?:hover|cursor|effect)\s*(?:=|:)\s*['"]rake['"]/.test(code)) {
      warnings.push('Deprecated hover "rake" detected in code.');
      suggestions.push('Replace "rake" with "silk-fold" (backgrounds/fields) or "silk" (Studio).');
    }

    // 4. Non-deterministic Remotion mistakes
    const usesRemotion = /['"]remotion['"]/.test(code) || /\buseCurrentFrame\s*\(/.test(code);
    const usesVisualMount = /<(?:AsciiBackground|AsciiHero|AsciiField)\b/.test(code) || /\b(?:background|mountGlyphField)\s*\(/.test(code);
    if (usesRemotion && usesVisualMount) {
      const hasDeterministicClock = /\b(?:frame|time)\s*(?:=|:)/.test(code) || /\.seek\s*\(/.test(code);
      if (!hasDeterministicClock) {
        errors.push('Non-deterministic Remotion render: Asciify component/mount is missing `frame={frame}` (or `time`) prop.');
        suggestions.push('Drive Asciify from `const frame = useCurrentFrame(); const { fps } = useVideoConfig();` and pass `frame={frame} fps={fps} seed={42}`.');
      } else if (!/\bfps\s*(?:=|:)/.test(code) && /\bframe\s*(?:=|:)/.test(code)) {
        warnings.push('Remotion snippet passes `frame` without `fps`; defaults to 30fps which may mismatch your composition.');
        suggestions.push('Pass `fps={fps}` from `useVideoConfig()`.');
      }

      const hasSoftwareAllowance = /\ballowSoftware\b/.test(code) || /\benableVideoRenderMode\s*\(/.test(code);
      if (!hasSoftwareAllowance) {
        warnings.push('Remotion render is missing `allowSoftware` or `enableVideoRenderMode()` — headless Chromium / Remotion Lambda SwiftShader will skip WebGL2.');
        suggestions.push('Call `enableVideoRenderMode()` from `asciify-engine/video` and pass `allowSoftware preserveDrawingBuffer`.');
      }

      if (/<(?:AsciiBackground|AsciiHero)\b[^>]*\bpreset\s*=\s*['"][^'"]+['"]/.test(code) && !/\bpreloadBackground\b/.test(code)) {
        suggestions.push('Pair string `preset="..."` with `preloadBackground()` + Remotion `delayRender()` / `continueRender()` to eliminate Frame-0 blank flash.');
      }
    }

    // 5. Legacy cursor/tap props in code
    if (/\b(?:cursor|tap)\s*(?:=|:)/.test(code) && /asciify-engine/.test(code) && !/\bhover\s*(?:=|:)/.test(code)) {
      suggestions.push('Prefer canonical `hover` and `click` props over legacy `cursor` / `tap` aliases.');
    }

    // 6. Common API signature mistakes in custom interactions, canvas, and headless PNG encoding
    const extractCallArgLists = (source: string, fnRegex: RegExp): string[][] => {
      const results: string[][] = [];
      let m: RegExpExecArray | null;
      while ((m = fnRegex.exec(source)) !== null) {
        let i = m.index + m[0].length;
        let depthParen = 1;
        let depthBrace = 0;
        let depthBracket = 0;
        let quote: string | null = null;
        let escaped = false;
        let argStart = i;
        const args: string[] = [];
        for (; i < source.length && depthParen > 0; i++) {
          const ch = source[i];
          if (quote) {
            if (escaped) { escaped = false; continue; }
            if (ch === '\\') { escaped = true; continue; }
            if (ch === quote) quote = null;
            continue;
          }
          if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
          if (ch === '(') depthParen++;
          else if (ch === ')') {
            depthParen--;
            if (depthParen === 0) {
              const tail = source.slice(argStart, i).trim();
              if (tail || args.length > 0) args.push(tail);
              break;
            }
          } else if (ch === '{') depthBrace++;
          else if (ch === '}') depthBrace = Math.max(0, depthBrace - 1);
          else if (ch === '[') depthBracket++;
          else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
          else if (ch === ',' && depthParen === 1 && depthBrace === 0 && depthBracket === 0) {
            args.push(source.slice(argStart, i).trim());
            argStart = i + 1;
          }
        }
        if (depthParen === 0) results.push(args);
      }
      return results;
    };

    for (const args of extractCallArgLists(code, /\bdefine(?:Hover|Click)\s*\(/g)) {
      const specArg = args[0] ?? '';
      if (/\btint\s*:\s*['"]#/.test(specArg)) {
        errors.push('`defineHover()` / `defineClick()` expects `color` (CSS hex string) and numeric `tint` (0..1) — do not pass a `#hex` string to `tint`.');
        suggestions.push("Pass `color: '#38bdf8', tint: 0.55` (numeric mix strength) inside `defineHover()` / `defineClick()`.");
        break;
      }
    }

    for (const args of extractCallArgLists(code, /\bdrawRect\s*\(/g)) {
      const optsArg = args[4] ?? args[args.length - 1] ?? '';
      if (/\bstyle\s*:/.test(optsArg)) {
        errors.push("`drawRect()` expects the `border` option ('single' | 'rounded' | 'double' | 'heavy' | 'ascii' | 'none'), not `style`.");
        suggestions.push("Use `{ border: 'rounded' }` in `drawRect()` instead of `style`.");
        break;
      }
    }

    for (const args of extractCallArgLists(code, /\baddLayer\s*\(/g)) {
      const firstArg = args[0] ?? '';
      if (/^['"`]/.test(firstArg) || args.length >= 2) {
        errors.push('`addLayer()` takes a single options object `{ name, opacity, ... }`, not positional `(name, options)` arguments.');
        suggestions.push("Call `addLayer({ name: 'highlights', opacity: 0.9 })` with one options object.");
        break;
      }
    }

    for (const args of extractCallArgLists(code, /\bencodePng\s*\(/g)) {
      const firstArg = args[0] ?? '';
      if (args.length === 1 || (args.length >= 1 && /^(?:rasterizeGrid|rasterize)\s*\(/.test(firstArg))) {
        errors.push('`encodePng(frames, delays, loop)` requires an array of `Raster` frames, per-frame delays, and a loop boolean — not a single `Raster` argument.');
        suggestions.push('Call `encodePng([raster], [0], false)` instead of passing a single `Raster`.');
        break;
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    suggestions,
  };
}

export interface RecommendConstraints {
  zeroWebgl?: boolean;
  video?: boolean;
  framework?: string;
  lightMode?: boolean;
  nodeOnly?: boolean;
}

export interface AsciifyRecommendation {
  rank: number;
  id: string;
  title: string;
  score: number;
  entry: string;
  target: string;
  gzipCost: string;
  runtime: 'zero-webgl' | 'webgl2-with-cpu-fallback' | 'webgl2' | 'node-and-edge';
  why: string;
  nextToolCall: { tool: string; arguments: Record<string, unknown> };
  snippet: string;
}

interface RecommendCandidate {
  id: string;
  title: string;
  entry: string;
  target: string;
  gzipCost: string;
  runtime: AsciifyRecommendation['runtime'];
  zeroWebgl: boolean;
  nodeCompatible: boolean;
  videoCapable: boolean;
  lightFriendly: boolean;
  keywords: readonly string[];
  why: string;
  nextTool: (constraints: RecommendConstraints) => { tool: string; arguments: Record<string, unknown> };
  snippet: (constraints: RecommendConstraints) => string;
}

const RECOMMEND_CANDIDATES: readonly RecommendCandidate[] = [
  {
    id: 'hero-shader-background',
    title: 'Interactive GPU Hero & Shader Background (`<AsciiHero>` / `background()`)',
    entry: 'asciify-engine/react',
    target: 'shaderArcs / topographic / halo + 11 unified finishes',
    gzipCost: '~2.0 KB gz React wrapper + tree-shaken preset',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['hero', 'background', 'shader', 'landing', 'banner', 'grain', 'hybrid', 'fluid', 'topographic', 'halo', 'hover', 'click', 'clear', 'headline', 'audio', 'bpm', 'gradient', 'mercury', 'silk', 'prism', 'foil'],
    why: 'Full-bleed 120fps GPU background across all 25 presets, 11 unified finishes, 12 hovers, 8 clicks, automatic CPU 2D fallback, and scroll-tracked headline clear zones.',
    nextTool: c => ({
      tool: 'asciify_background_code',
      arguments: {
        preset: c.lightMode ? 'topographic' : 'shaderArcs',
        finish: c.lightMode ? 'plain' : 'hybrid',
        palette: c.lightMode ? 'editorial-ink' : 'thermal-violet',
        framework: c.framework && (MCP_BACKGROUND_FRAMEWORKS as readonly string[]).includes(c.framework) ? c.framework : 'react',
      },
    }),
    snippet: c => c.lightMode
      ? `<AsciiHero preset="topographic" finish="plain" palette="editorial-ink" hover="fluid" click="ring" autoClear><h1>Headline</h1></AsciiHero>`
      : `<AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" autoClear><h1>Headline</h1></AsciiHero>`,
  },
  {
    id: 'remotion-video-background',
    title: 'Deterministic Remotion ASCII & Dither Composition',
    entry: 'asciify-engine/video',
    target: 'enableVideoRenderMode() + preloadBackground() + <AsciiBackground frame fps seed />',
    gzipCost: '~1.6 KB gz video helpers + React component',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['remotion', 'video', 'render', 'deterministic', 'frame', 'fps', 'lambda', 'mp4', 'composition', 'motion', 'animation', 'export', 'timeline', 'seed'],
    why: 'Frame-accurate deterministic rendering driven by `useCurrentFrame()` and `useVideoConfig()`, with `enableVideoRenderMode()` for SwiftShader/Lambda and `preloadBackground()` + `delayRender()` for zero Frame-0 flash.',
    nextTool: () => ({
      tool: 'asciify_background_code',
      arguments: { preset: 'shaderArcs', finish: 'hybrid', palette: 'thermal-violet', framework: 'remotion', seed: 42 },
    }),
    snippet: () => `enableVideoRenderMode();\n<AsciiBackground preset="shaderArcs" finish="hybrid" frame={frame} fps={fps} seed={42} allowSoftware preserveDrawingBuffer />`,
  },
  {
    id: 'pure-node-video-pipeline',
    title: 'Pure-Node Headless Frame Renderer & Hyperframes / FFmpeg Pipeline',
    entry: 'asciify-engine/headless',
    target: 'renderBackgroundFrame() + ditherPixels() + encodePng()',
    gzipCost: '~12 KB gz pure-Node / zero-DOM',
    runtime: 'node-and-edge',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['hyperframes', 'ffmpeg', 'video', 'node', 'headless', 'server', 'worker', 'cli', 'mp4', 'png', 'rgba', 'frames', 'deterministic', 'batch', 'ci', 'background', 'render'],
    why: 'Renders all 25 backgrounds, 11 finishes, and 19 OKLab dither engines deterministically in pure Node.js with zero browser, zero DOM, and zero WebGL — ready to pipe raw RGBA straight into FFmpeg.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'hyperframes-ffmpeg-pipeline' } }),
    snippet: () => `const png = renderBackgroundFrame('shaderArcs', { frame: 0, fps: 30, seed: 42, width: 1280, height: 720, finish: 'hybrid', ditherAlgorithm: 'atkinson', format: 'png' });`,
  },
  {
    id: 'zero-webgl-dither-pattern',
    title: 'Zero-WebGL Tileable SVG/CSS Dither Pattern',
    entry: 'asciify-engine/components',
    target: 'ditherPatternCss() / ditherPatternSvg() (bayer4, bayer8, blue-noise, halftone, lines, dots)',
    gzipCost: '~1.2 KB gz (0 GPU contexts, SSR-safe)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['dither', 'svg', 'css', 'pattern', 'texture', 'tile', 'bayer', 'blue-noise', 'halftone', 'card', 'badge', 'divider', 'ssr', 'light', 'lightweight', 'static', 'zero', 'background'],
    why: 'Generates pure inline SVG and CSS `backgroundImage` data URIs with zero WebGL contexts, zero animation frames, and instant SSR rendering on both light and dark themes.',
    nextTool: c => ({
      tool: 'asciify_dither_svg',
      arguments: { kind: 'blue-noise', ink: c.lightMode ? '#141413' : '#f4f3ef', paper: 'transparent', density: 0.25, scale: 2 },
    }),
    snippet: c => `const style = ditherPatternCss({ kind: 'blue-noise', ink: '${c.lightMode ? '#141413' : '#f4f3ef'}', paper: 'transparent', density: 0.25, scale: 2 });`,
  },
  {
    id: 'zero-webgl-oklab-dither-image',
    title: 'Zero-WebGL 19-Engine OKLab Photo Dithering (`ditherImage`)',
    entry: 'asciify-engine/components',
    target: 'ditherImage() with algorithm: atkinson | riemersma | blue-noise | floyd-steinberg | bayer8 | ...',
    gzipCost: '~4.5 KB gz (Canvas2D, 0 WebGL contexts)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['dither', 'photo', 'image', 'picture', 'portrait', 'oklab', 'atkinson', 'riemersma', 'floyd', 'steinberg', 'bayer', 'blue-noise', 'halftone', 'retro', 'print', 'newspaper', 'card'],
    why: 'Setting `algorithm` on `ditherImage()` runs perceptual OKLab linear-light dithering across all 19 studio engines on pure Canvas2D with zero WebGL contexts.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'dither-image', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: c => `ditherImage(el, { src: '/photo.webp', algorithm: 'atkinson', palette: ${c.lightMode ? "['#f5f2eb', '#141413']" : "['#0b0c10', '#f4f3ef']"}, colorSpace: 'oklab', linear: true, scale: 2 });`,
  },
  {
    id: 'footer-wordmark',
    title: 'Background-Respecting Reactive Footer Wordmark (`wordmark`)',
    entry: 'asciify-engine/components',
    target: 'wordmark() with transparent background & font-area fluid hover',
    gzipCost: '~6 KB gz + shared field',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['footer', 'wordmark', 'logo', 'brand', 'title', 'typography', 'hover', 'transparent', 'font', 'letter', 'editorial'],
    why: 'Inherits your real page background with zero opaque box, tracks light/dark ink tokens, and triggers fluid/trail glyph physics strictly inside the rendered letterform strokes.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'footer-wordmark' } }),
    snippet: () => `wordmark(el, { text: 'asciify', font: '"Fraunces", Georgia, serif', ink: '#141413', look: { cellSize: 6, hover: 'fluid' } });`,
  },
  {
    id: 'ai-agent-ide-surfaces',
    title: 'Desktop Agent-IDE AI Token Stream & Reasoning Pulse (`streamText` + `thinking`)',
    entry: 'asciify-engine/components',
    target: 'streamText({ transition: "ink", inlineCode: true }) + thinking({ style: "pulse", shimmer: true })',
    gzipCost: '~3.2 KB gz (zero WebGL, native DOM + HiDPI 2D)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['ai', 'agent', 'llm', 'chat', 'stream', 'token', 'reasoning', 'thinking', 'pulse', 'shimmer', 'ide', 'assistant', 'copilot', 'typing', 'response', 'prompt'],
    why: 'Zero-WebGL native selectable typography with phototypeset optical exposure streaming, inline code chips, and an edge-feathered HiDPI reasoning indicator.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'ai-agent-ide' } }),
    snippet: () => `const s = streamText(el, { transition: 'ink', inlineCode: true, caret: true }); s.write(chunk);`,
  },
  {
    id: 'headless-ascii-and-octants',
    title: 'Pure-Node / Edge Image-to-ASCII & Unicode 16.0 Octants (`asciify-engine/headless`)',
    entry: 'asciify-engine/headless',
    target: 'toAsciiGrid() / toBlockGrid({ mode: "octant" }) / gridToSvg() / gridToAnsi()',
    gzipCost: '~4.7 KB gz (zero DOM, Node / Bun / Deno / Workers)',
    runtime: 'node-and-edge',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['headless', 'node', 'edge', 'worker', 'cloudflare', 'cli', 'terminal', 'ansi', 'octant', 'braille', 'sextant', 'svg', 'readme', 'email', 'og', 'server', 'convert', 'image', 'ascii'],
    why: 'Zero-DOM shape-matching ASCII and 2×4 Unicode 16.0 Octants / Braille / Sextants that run identically in Node, Cloudflare Workers, Deno, and Bun.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'cli-python-server' } }),
    snippet: () => `const grid = toBlockGrid({ data: rgba, width, height }, { columns: 80, mode: 'octant', color: true });`,
  },
  {
    id: 'ascii-canvas-editor',
    title: 'Multi-Layer ASCII Canvas Editor & Animation Timeline (`asciify-engine/canvas`)',
    entry: 'asciify-engine/canvas',
    target: 'createAsciiCanvas() + createAsciiTimeline() + diffAsciiGrids()',
    gzipCost: '~10.7 KB gz (zero DOM, zero WebGL, browser & Node)',
    runtime: 'node-and-edge',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['canvas', 'editor', 'draw', 'drawing', 'paint', 'layers', 'undo', 'redo', 'box', 'diagram', 'tui', 'roguelike', 'map', 'timeline', 'animation', 'diff', 'grid'],
    why: 'Headless multi-layer ASCII canvas with auto-joining box-drawing lines, flood fill, undo/redo checkpoints, minimal cell diffs, and animated SVG/ANSI export.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'ascii-canvas-editor' } }),
    snippet: () => `const c = createAsciiCanvas(60, 20); c.drawRect(2, 1, 24, 7, { border: 'rounded' }); const svg = c.toSvg();`,
  },
  {
    id: 'threejs-live-field',
    title: 'Live Three.js / R3F Canvas to GPU ASCII Field (`mountGlyphField`)',
    entry: 'asciify-engine/field',
    target: 'mountGlyphField({ source: renderer.domElement, live: true })',
    gzipCost: '~14 KB gz WebGL2 field',
    runtime: 'webgl2',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: ['three', 'threejs', 'r3f', '3d', 'mesh', 'glb', 'gltf', 'webgl', 'live', 'canvas', 'camera', 'scene', 'shader', 'video', 'postprocessing'],
    why: 'Streams a live Three.js or R3F WebGL canvas straight into Asciify on the GPU with zero CPU readback stalls, full unified hover/click physics, and deterministic `seek()` capture.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'threejs-live-field' } }),
    snippet: () => `mountGlyphField(canvasEl, { source: renderer.domElement, live: true, finish: 'hybrid', hover: 'liquid-glass' });`,
  },
  {
    id: 'silk-veil-and-spatial',
    title: 'Content-Aware Image Reveal (`silkVeil`) & On-Device 3D Relighting (`spatialRelight`)',
    entry: 'asciify-engine/components',
    target: 'silkVeil() / spatialRelight() (on-device int8 SpatialUNetV2)',
    gzipCost: '~11 KB gz (+ 24 KB lazy int8 spatial weights)',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['silk', 'veil', 'reveal', 'generate', 'generation', 'loading', 'image', 'portrait', '3d', 'depth', 'parallax', 'relight', 'lighting', 'normal', 'photo', 'ai'],
    why: 'Turns any single photograph into a depth-aware reveal veil or 120fps 3D parallax relighting surface with zero external ML dependencies.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'spatial-relight', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: () => `spatialRelight(el, { parallax: 0.55, light: 0.9, rim: 0.65, mark: 'dots' });`,
  },
  {
    id: 'luxury-optical-field',
    title: 'Luxury 3D Beveled Optical Material Typography (`luxuryField`)',
    entry: 'asciify-engine/components',
    target: 'luxuryField({ material: "mercury" | "prism" | "foil" | "silk" })',
    gzipCost: '~10 KB gz WebGL2 PBR beveled glyph atlas',
    runtime: 'webgl2',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['luxury', 'mercury', 'chrome', 'metal', 'prism', 'glass', 'crystal', 'foil', 'gold', 'emboss', 'paper', 'silk', 'satin', 'fashion', 'editorial', 'material', 'bevel', '3d'],
    why: 'Physically-based Cook-Torrance chrome, Cauchy refractive glass, debossed 24K gold foil on cotton rag paper, and contour-flowing satin silk typography.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'luxury-field', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: c => `luxuryField(el, { source: '/portrait.webp', material: '${c.lightMode ? 'foil' : 'mercury'}', theme: '${c.lightMode ? 'light' : 'dark'}' });`,
  },
  {
    id: 'dual-reality-and-variable-copy',
    title: 'Dual-Reality Light/Dark Illusion (`dualRealityField`) & Readable Manifesto (`variableCopyField`)',
    entry: 'asciify-engine/components',
    target: 'dualRealityField() / toDualRealityGrid() / variableCopyField()',
    gzipCost: '~5.5 KB gz (zero WebGL Canvas2D + SVG/PNG/HTML export)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['dual', 'reality', 'illusion', 'light', 'dark', 'theme', 'toggle', 'split', 'variable', 'font', 'manifesto', 'prose', 'readable', 'copy', 'editorial', 'typography', 'photo'],
    why: 'Zero-WebGL Canvas2D breakthroughs: a single transparent PNG/SVG that reveals two completely different images across light & dark modes, or readable variable-font prose sculpting any photo.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'dual-reality', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: () => `dualRealityField(el, { lightSource: '/day.webp', darkSource: '/night.webp', backdropMode: 'split' });`,
  },
  {
    id: 'voice-orb-and-transitions',
    title: '3D Voice & Audio Orb (`voiceOrb`) & Optical Wave Transitions (`waveTransition`)',
    entry: 'asciify-engine/components',
    target: 'voiceOrb() / waveTransition()',
    gzipCost: '~9 KB gz WebGL2',
    runtime: 'webgl2',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['voice', 'orb', 'audio', 'mic', 'microphone', 'speech', 'assistant', 'sphere', 'wave', 'transition', 'slide', 'route', 'page', 'wipe', 'swap'],
    why: 'Self-contained 3D geodesic/shader voice orb with 6 states + live mic analysis, and zero-shift optical wave transitions between views or slides.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'voice-field', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: () => `const orb = voiceOrb(el, { style: 'moon', mode: 'dots', palette: 'thermal-violet' }); await orb.mic();`,
  },
  {
    id: 'stateful-creative-paint',
    title: 'Stateful Creative Paint & Hover/Click Physics (`defineBackground({ paint })` + `onHover`/`onClick`)',
    entry: 'asciify-engine/backgrounds',
    target: 'defineBackground({ paint(ctx, frame) }) + onHover/onClick + 11 GPU finishes & 23 marks (incl. 2×4 GPU braille & octant)',
    gzipCost: '~8 KB gz WebGL2 field + zero-GLSL Canvas2D painter',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'stateful', 'persistent', 'paint', 'creative', 'coding', 'custom', 'hover', 'click', 'particle', 'particles',
      'burst', 'trail', 'trails', 'ink', 'boids', 'flocking', 'sand', 'falling', 'physics', 'anything', 'invent',
      'bespoke', 'braille', 'octant', 'gpu', 'mark', '2x4', 'generative', 'interactive', 'draw', 'brush', 'canvas',
    ],
    why: 'Never hand-roll a raw `<canvas>` ASCII/dither loop — paint persistent trails, click particle bursts, boids, or falling sand on Canvas2D and inherit all 11 GPU finishes, 31 charsets, 23 GPU marks (incl. true 2×4 GPU `braille` & `octant`), clear zones, and deterministic Remotion video automatically.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'stateful-creative-paint' } }),
    snippet: () => `const art = defineBackground({ id: 'ink', paint(ctx, { width, height, pointer }) { /* persistent 2D art */ } });\nbackground(el, art, { finish: 'hybrid', mark: 'octant', onHover, onClick });`,
  },
  {
    id: 'custom-hover-effect',
    title: 'Custom Hovers, Clicks & GLSL Shaders (`defineHover`, `defineClick`, `defineBackground({ shader })`)',
    entry: 'asciify-engine/backgrounds',
    target: 'defineHover() (11 zero-GLSL modes or GLSL) + defineClick() (9 modes or GLSL) + defineBackground({ shader })',
    gzipCost: '~6 KB gz declarative or raw WebGL2 GLSL + 3D depth',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'custom', 'hover', 'click', 'tap', 'shader', 'glsl', 'effect', 'bespoke', 'creative', 'coding',
      'vortex', 'magnet', 'repel', 'lens', 'chromatic', 'burnish', 'relight', 'prism', 'shockwave',
      'definehover', 'defineclick', 'definebackground', 'depth', 'braille', 'octant', 'gpu', 'mark', 'interactive',
    ],
    why: 'Author custom pointer hovers, click waves, and bespoke WebGL2 shaders declaratively (zero GLSL) or with raw GLSL + on-device 3D `depth`/`normal`/`subject`, across all 25 backgrounds, 11 GPU finishes, and 23 marks (incl. true 2×4 GPU `braille` & `octant`).',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'custom-hover-effect' } }),
    snippet: () => `const hx = defineHover({ name: 'vortex', mode: 'vortex', radius: 0.28, color: '#38bdf8', tint: 0.55 });\nconst cx = defineClick({ name: 'prism', mode: 'prism', speed: 1.2, color: '#f472b6', tint: 0.6 });\nbackground(el, shaderArcs, { hover: hx, click: cx, mark: 'braille' });`,
  },
  {
    id: 'live-cell-program',
    title: 'Live-Coded Per-Cell Generative Art, Cellular Automata & ASCII Games (`asciify-engine/live`)',
    entry: 'asciify-engine/live',
    target: 'mountCellProgram() + evaluateCellFrame() + LIVE_PRESETS (deterministic time/frame/fps/pointer)',
    gzipCost: '~2.4 KB gz (zero WebGL, Canvas2D + Node/Workers)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'live', 'cell', 'per', 'program', 'game', 'life', 'conway', 'cellular', 'automaton', 'automata',
      'audio', 'visualizer', 'spectrum', 'bars', 'clock', 'matrix', 'rain', 'creative', 'coding',
      'generative', 'ascii', 'interactive', 'terminal', 'ansi', 'step', 'deterministic', 'code', 'procedural',
    ],
    why: 'Write one `main(coord, ctx)` function returning a char or `{ char, color, background }` for Conway’s Game of Life, audio visualizers, ASCII clocks, Matrix rain, or interactive games — with automatic HiDPI canvas mounting, pointer cell coords, `.step(dt)` deterministic frames, and headless ANSI/SVG export.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'live-cell-program' } }),
    snippet: () => `const live = mountCellProgram(canvasEl, ({ u, v }, { time, pointer }) => ({ char: ' .:-=+*#%@'[Math.floor((Math.sin(u * 10 + time) * 0.5 + 0.5) * 9)], color: '#38bdf8' }), { fps: 30 });`,
  },
  {
    id: 'vue-svelte-angular-setup',
    title: 'Native Vue 3 / Nuxt, Svelte 4/5 / SvelteKit, Angular 16–20 & Web Components Adapters',
    entry: 'asciify-engine/vue',
    target: 'asciify-engine/vue (<AsciiHero>), asciify-engine/svelte (use:asciiBackground), asciify-engine/angular (createAsciiBackgroundController & registerAsciifyElements)',
    gzipCost: '~1.5–2.8 KB gz per framework adapter (zero extra deps)',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'vue', 'vue3', 'nuxt', 'nuxt3', 'svelte', 'svelte4', 'svelte5', 'sveltekit',
      'angular', 'angular19', 'zoneless', 'ngzone', 'destroyref', 'signals',
      'web', 'component', 'components', 'custom', 'element', 'elements', 'hero', 'background',
    ],
    why: 'First-class tree-shaken adapters for Vue 3/Nuxt (`asciify-engine/vue`), Svelte 3–5/SvelteKit (`asciify-engine/svelte`), Angular 16–20 Zoneless/Signals (`asciify-engine/angular`), and Web Components (`registerAsciifyElements()` -> `<ascii-background>`).',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'vue-svelte-angular-setup' } }),
    snippet: () => `<AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" autoClear><h1>Headline</h1></AsciiHero>`,
  },
  {
    id: 'astro-setup',
    title: 'Astro 4/5 & Starlight Zero-Framework Adapter (`asciify-engine/astro`)',
    entry: 'asciify-engine/astro',
    target: 'astroHeroAttrs() / astroBackgroundAttrs() + initAsciifyAstro() + onAstroPageLoad() + mountAsciifyAstro() + registerAsciifyElements()',
    gzipCost: '~2.1 KB gz zero-client-framework Astro adapter (SSR + View Transitions safe)',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'astro', 'astro4', 'astro5', 'starlight', 'view', 'transitions', 'view-transitions',
      'clientrouter', 'client-router', 'island', 'islands', 'frontmatter', 'ssr',
      'transition', 'persist', 'hero', 'background', 'web-components',
    ],
    why: 'First-class zero-client-framework Astro 4/5 & Starlight adapter: SSR-safe frontmatter attribute helpers (`astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`), leak-free `<ClientRouter />` View Transitions hydration (`initAsciifyAstro`, `onAstroPageLoad`, `transition:persist`), imperative mounts for all 25 kit components (`mountAsciifyAstro`), and native Web Components (`registerAsciifyElements`).',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'astro-setup' } }),
    snippet: () => `const attrs = astroHeroAttrs({ preset: 'shaderArcs', finish: 'hybrid', hover: 'fluid', click: 'ring', autoClear: true });\n// <section {...attrs}><slot /></section> + <script>initAsciifyAstro();</script>`,
  },
  {
    id: 'solid-setup',
    title: 'SolidJS & SolidStart Fine-Grained Adapter (`asciify-engine/solid`)',
    entry: 'asciify-engine/solid',
    target: '<AsciiHero> / <AsciiBackground> / <AsciiField> + createAsciiBackground / createAsciiField / createAsciify + use:asciiHero directives',
    gzipCost: '~1.8 KB gz fine-grained Solid adapter (SSR safe)',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'solid', 'solidjs', 'solidstart', 'solid-js', 'directive', 'signals', 'fine-grained',
      'hero', 'background', 'component', 'framework',
    ],
    why: 'First-class SolidJS / SolidStart adapter with fine-grained reactive primitives (`createAsciiBackground`, `createAsciiField`, `createAsciify`), directives (`use:asciiHero`, `use:asciiBackground`, `use:asciiField`, `use:asciify`), and drop-in `<AsciiHero>` / `<AsciiBackground>` / `<AsciiField>` components.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'solid-elements-setup' } }),
    snippet: () => `<AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" autoClear><h1>Headline</h1></AsciiHero>`,
  },
  {
    id: 'elements-setup',
    title: 'Standalone Web Components & Zero-JS CDN (`asciify-engine/elements` & `/elements/auto`)',
    entry: 'asciify-engine/elements',
    target: 'registerAsciifyElements() -> <ascii-hero>, <ascii-background>, <ascii-field> (or zero-JS CDN https://esm.sh/asciify-engine/elements/auto)',
    gzipCost: '~2.0 KB gz standalone Custom Elements (zero framework deps)',
    runtime: 'webgl2-with-cpu-fallback',
    zeroWebgl: false,
    nodeCompatible: false,
    videoCapable: true,
    lightFriendly: true,
    keywords: [
      'elements', 'web-components', 'web-component', 'custom-elements', 'custom-element',
      'htmx', 'rails', 'laravel', 'lit', 'wordpress', 'cdn', 'esm', 'html', 'zero-build', 'script', 'hero', 'background',
    ],
    why: 'Framework-agnostic Custom Elements (`<ascii-hero>`, `<ascii-background>`, `<ascii-field>`) in a dedicated `asciify-engine/elements` entry (plus one-tag CDN auto-define `https://esm.sh/asciify-engine/elements/auto`) for HTMX, Rails, Laravel, Lit, WordPress, or plain HTML.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'solid-elements-setup' } }),
    snippet: () => `<!-- Zero-JS CDN: <script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script> -->\n<ascii-hero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="fluid" click="ring"></ascii-hero>`,
  },
  {
    id: 'python-oklab-octants',
    title: 'Pure-Python v5.7.0: Unicode 16.0 Octants, 19-Engine OKLab Dithering, Backgrounds & AsciiCanvas',
    entry: 'asciify_engine (pip install asciify-engine)',
    target: 'to_block_grid(mode="octant") + dither_pixels(palette="sky-cobalt") + render_background_frame() + create_ascii_canvas() + asciify-py CLI',
    gzipCost: '0 runtime dependencies (Python 3.9+, optional Pillow)',
    runtime: 'node-and-edge',
    zeroWebgl: true,
    nodeCompatible: true,
    videoCapable: false,
    lightFriendly: true,
    keywords: [
      'python', 'pypi', 'pip', 'asciify-py', 'octant', 'octants', 'oklab', 'dither',
      'canvas', 'box', 'terminal', 'ansi', 'svg', 'cli', 'cjk', 'palette', 'palettes', 'sparkline', 'braille-chart', 'cast',
    ],
    why: 'Pure-Python port with character-for-character JS engine parity: Unicode 16.0 2×4 Octants, all 19 OKLab dither engines with PALETTES/SHADER_PALETTES, pure-Python background frames, SVG dither patterns, PNG/GIF encoding, multi-layer AsciiCanvas, terminal .cast, sparklines, and asciify-py CLI.',
    nextTool: () => ({ tool: 'asciify_recipe', arguments: { id: 'python-oklab-octants' } }),
    snippet: () => `from asciify_engine import to_block_grid, dither_pixels, create_ascii_canvas\ngrid = to_block_grid(pixels, cols=64, mode="octant", color=True)`,
  },
  {
    id: 'kinetic-typography-primitives',
    title: 'Zero-WebGL Kinetic Typography (`decode`, `odometer`, `blockChart`)',
    entry: 'asciify-engine/components',
    target: 'decode({ scramble: true }) / odometer() / blockChart()',
    gzipCost: '~3.5 KB gz (DOM / minimal surface)',
    runtime: 'zero-webgl',
    zeroWebgl: true,
    nodeCompatible: false,
    videoCapable: false,
    lightFriendly: true,
    keywords: ['decode', 'scramble', 'headline', 'text', 'odometer', 'counter', 'number', 'metric', 'kpi', 'stat', 'chart', 'bar', 'data', 'dashboard', 'typography'],
    why: 'Crisp accessible headline scramble decodes, rolling glyph odometers, and interactive character bar charts with minimal bundle footprint.',
    nextTool: c => ({
      tool: 'asciify_component_code',
      arguments: { component: 'text-decode', framework: c.framework === 'nextjs' ? 'nextjs' : c.framework === 'vanilla' ? 'vanilla' : 'react' },
    }),
    snippet: () => `decode(h1El, { scramble: true, duration: 850, replayOnHover: true });`,
  },
];

export function recommendAsciify(input: Json): { goal: string; constraints: RecommendConstraints; recommendations: AsciifyRecommendation[] } {
  const goal = typeof input.goal === 'string' ? input.goal.trim() : '';
  const rawC = input.constraints && typeof input.constraints === 'object' && !Array.isArray(input.constraints)
    ? (input.constraints as Record<string, unknown>)
    : {};
  const constraints: RecommendConstraints = {
    ...(rawC.zeroWebgl === true ? { zeroWebgl: true } : {}),
    ...(rawC.video === true ? { video: true } : {}),
    ...(typeof rawC.framework === 'string' && rawC.framework.trim() ? { framework: rawC.framework.trim().toLowerCase() } : {}),
    ...(rawC.lightMode === true ? { lightMode: true } : {}),
    ...(rawC.nodeOnly === true ? { nodeOnly: true } : {}),
  };

  const goalLower = goal.toLowerCase();
  const words = goalLower.split(/[^a-z0-9]+/).filter(Boolean);
  const fw = constraints.framework ?? '';

  // Creative-intent phrase detection so agents building bespoke effects never miss Asciify's programmable hatches
  const wantsLiveCell = /\b(game of life|cellular automat|ascii game|per[- ]cell|live[- ]cod|audio visualiz|spectrum bar|ascii clock|matrix rain|mountcellprogram)\b/.test(goalLower);
  const wantsStatefulPaint = /\b(particle|burst on click|persistent|ink trail|falling sand|boids|flocking|paint anything|stateful|draw anything)\b/.test(goalLower);
  const wantsCustomHoverClick = /\b(custom hover|custom click|custom tap|definehover|defineclick|bespoke hover|bespoke click)\b/.test(goalLower);
  const wantsCustomShader = /\b(custom shader|custom glsl|creative coding|generative shader|write.*shader|braille gpu|octant gpu|gpu braille|gpu octant)\b/.test(goalLower);

  // Native framework adapter & Python detection
  const wantsVue = fw === 'vue' || fw === 'nuxt' || /\b(vue|vue3|nuxt|nuxt3)\b/.test(goalLower);
  const wantsSvelte = fw === 'svelte' || fw === 'sveltekit' || /\b(svelte|svelte4|svelte5|sveltekit)\b/.test(goalLower);
  const wantsAngular = fw === 'angular' || /\b(angular|ngzone|destroyref|zoneless)\b/.test(goalLower);
  const wantsSolid = fw === 'solid' || fw === 'solidjs' || fw === 'solidstart' || /\b(solid|solidjs|solidstart|solid-js)\b/.test(goalLower);
  const wantsAstro = fw === 'astro' || fw === 'starlight'
    || /\b(astro|astro4|astro5|starlight|clientrouter|client[- ]?router|astro[- ]?islands?|astro:page-load|astro:before-swap)\b/.test(goalLower)
    || /\bview[- ]?transitions?\b/.test(goalLower);
  const wantsElements = fw === 'elements' || fw === 'web-components' || fw === 'web-component' || fw === 'html' || fw === 'htmx' || fw === 'lit' || fw === 'rails' || fw === 'laravel'
    || /\b(web[- ]?components?|custom[- ]?elements?|htmx|rails|laravel|lit|cdn|esm\.sh|zero[- ]?build|no[- ]?bundler|script tag)\b/.test(goalLower)
    || /<ascii-(?:background|hero|field)\b/.test(goalLower);
  const wantsNonReactAdapter = wantsVue || wantsSvelte || wantsAngular;
  const wantsPython = fw === 'python' || /\b(python|pypi|pip|asciify-py|to_block_grid|dither_pixels|create_ascii_canvas)\b/.test(goalLower);

  // Strict constraint filtering first
  let pool = [...RECOMMEND_CANDIDATES];
  if (constraints.nodeOnly) {
    pool = pool.filter(c => c.nodeCompatible);
  }
  if (constraints.zeroWebgl) {
    pool = pool.filter(c => c.zeroWebgl);
  }
  if (pool.length === 0) pool = [...RECOMMEND_CANDIDATES];

  const scored = pool.map((cand, idx) => {
    let score = 0;
    const hay = `${cand.id} ${cand.title} ${cand.target} ${cand.why}`.toLowerCase();
    for (const w of words) {
      if (cand.keywords.includes(w)) score += 6;
      else if (cand.keywords.some(k => k.includes(w) || w.includes(k))) score += 3;
      if (hay.includes(w)) score += 1;
    }

    if (wantsLiveCell && cand.id === 'live-cell-program') score += 28;
    if (wantsStatefulPaint && cand.id === 'stateful-creative-paint') score += 28;
    if (wantsStatefulPaint && cand.id === 'custom-hover-effect') score += 12;
    if (wantsCustomHoverClick && cand.id === 'custom-hover-effect') score += 26;
    if (wantsCustomHoverClick && cand.id === 'stateful-creative-paint') score += 18;
    if (wantsCustomShader && cand.id === 'custom-hover-effect') score += 22;
    if (wantsCustomShader && cand.id === 'stateful-creative-paint') score += 18;
    if (wantsCustomShader && cand.id === 'live-cell-program') score += 14;
    if (wantsAstro && cand.id === 'astro-setup') score += 42;
    if (wantsSolid && cand.id === 'solid-setup') score += 42;
    if (wantsElements && !wantsAstro && !wantsNonReactAdapter && !wantsSolid && cand.id === 'elements-setup') score += 42;
    if (wantsNonReactAdapter && !wantsAstro && !wantsSolid && cand.id === 'vue-svelte-angular-setup') score += 36;
    if (wantsPython && cand.id === 'python-oklab-octants') score += 32;

    if (constraints.video) {
      score += cand.videoCapable ? 10 : -4;
    }
    if (constraints.zeroWebgl && cand.zeroWebgl) {
      score += 4;
    }
    if (constraints.nodeOnly && cand.nodeCompatible) {
      score += 6;
    }
    if (constraints.lightMode && cand.lightFriendly) {
      score += 2;
      if (cand.id === 'dual-reality-and-variable-copy' || cand.id === 'zero-webgl-dither-pattern' || cand.id === 'zero-webgl-oklab-dither-image') {
        score += 2;
      }
    }
    if (fw === 'remotion' && cand.id === 'remotion-video-background') score += 16;
    if ((fw === 'hyperframes' || fw === 'node') && cand.id === 'pure-node-video-pipeline') score += 14;
    if (fw === 'node' && cand.nodeCompatible) score += 8;
    if ((fw === 'react' || fw === 'nextjs') && cand.entry === 'asciify-engine/react') score += 3;

    return { cand, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const specializeFrameworkAdapter = (cand: RecommendCandidate): { entry: string; title: string; target: string; snippet: string } => {
    if (cand.id !== 'vue-svelte-angular-setup') {
      return { entry: cand.entry, title: cand.title, target: cand.target, snippet: cand.snippet(constraints) };
    }
    if (wantsSvelte && !wantsVue && !wantsAngular && !wantsAstro) {
      return {
        entry: 'asciify-engine/svelte',
        title: 'Svelte 4/5 & SvelteKit Native Action Adapter (`use:asciiBackground`)',
        target: 'asciiBackground / asciiHero / asciiField / asciify actions (`asciify-engine/svelte`)',
        snippet: `<section use:asciiBackground={{ preset: 'shaderPrism', finish: 'hybrid', palette: 'thermal-prism', hover: 'fluid', click: 'ring' }}><h1>Headline</h1></section>`,
      };
    }
    if (wantsAngular && !wantsVue && !wantsSvelte) {
      return {
        entry: 'asciify-engine/angular',
        title: 'Angular 16–20 Zoneless & Signals Controller (`createAsciiBackgroundController`)',
        target: 'createAsciiBackgroundController(host, options, { ngZone, destroyRef }) & registerAsciifyElements() (`asciify-engine/angular`)',
        snippet: `createAsciiBackgroundController(this.host(), { preset: 'halo', finish: 'hybrid', hover: 'lantern', click: 'ring' }, { ngZone: this.ngZone, destroyRef: this.destroyRef });`,
      };
    }
    return {
      entry: 'asciify-engine/vue',
      title: 'Vue 3 & Nuxt 3 Native Adapter (`<AsciiHero>`, `<AsciiBackground>`, `useAsciiBackground`)',
      target: '<AsciiHero> / <AsciiBackground> / <AsciiField> / useAsciiBackground (`asciify-engine/vue`)',
      snippet: `<AsciiHero preset="shaderArcs" finish="hybrid" palette="thermal-violet" hover="liquid-glass" click="gold-bloom" autoClear><h1>Headline</h1></AsciiHero>`,
    };
  };

  const recommendations: AsciifyRecommendation[] = scored.slice(0, 3).map(({ cand, score }, i) => {
    const spec = specializeFrameworkAdapter(cand);
    return {
      rank: i + 1,
      id: cand.id,
      title: spec.title,
      score,
      entry: spec.entry,
      target: spec.target,
      gzipCost: cand.gzipCost,
      runtime: cand.runtime,
      why: constraints.lightMode
        ? `${cand.why} Light-mode tip: pair with palette "editorial-ink" / "wcag-paper" or \`ink: '#141413'\`.`
        : cand.why,
      nextToolCall: cand.nextTool(constraints),
      snippet: spec.snippet,
    };
  });

  return { goal, constraints, recommendations };
}

export interface CreateMcpHandlerOptions {
  version?: string;
  mode: 'stdio' | 'http';
  docs: McpDocsProvider;
  extraTools?: readonly McpToolDef[];
  onExtraToolCall?: (name: string, input: Json) => Promise<McpToolResult | null>;
}

export function createMcpHandler(options: CreateMcpHandlerOptions) {
  const serverVersion = options.version ?? MCP_DEFAULT_VERSION;
  const allTools: McpToolDef[] = [...CORE_MCP_TOOLS, ...(options.extraTools ?? [])];

  const catalogPayload = (section = 'all', query = ''): Record<string, unknown> => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    if (section === 'backgrounds') {
      return {
        finishes: MCP_FINISHES,
        hovers: MCP_CURSORS,
        cursors: MCP_CURSORS,
        clicks: MCP_CLICKS,
        backgrounds: MCP_BACKGROUNDS.filter(b => match(`${b.id} ${b.name} ${b.group} ${b.summary}`)),
      };
    }
    if (section === 'components') {
      return {
        components: MCP_COMPONENTS.filter(c => match(`${c.id} ${c.title} ${c.category} ${c.summary} ${c.exportName}`)).map(c => ({
          ...c,
          ...(MCP_SHADCN_REGISTRY[c.id] ? { shadcn: `npx shadcn@latest add https://asciify.org/r/${MCP_SHADCN_REGISTRY[c.id]}.json` } : {}),
        })),
      };
    }
    if (section === 'palettes') {
      return {
        palettes: Object.fromEntries(Object.entries(SHADER_PALETTES).filter(([k]) => match(k))),
        shaderPalettes: Object.fromEntries(Object.entries(SHADER_PALETTES).filter(([k]) => match(k))),
        unifiedPalettes: Object.fromEntries(Object.entries(PALETTES).filter(([k]) => match(k))),
        studioPalettes: Object.fromEntries(Object.entries(STUDIO_PALETTES).filter(([k]) => match(k))),
      };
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
        supportedAcross: `All ${MCP_BACKGROUNDS.length} backgrounds equally (7 shaders, 3 editorial, 4 organic sims, 4 ambient, 4 geometric, 3 tech).`,
      };
    }
    if (section === 'styles') {
      return {
        kitStyles: MCP_KIT_STYLES.filter(match),
      };
    }
    if (section === 'dither') {
      return { svgPatterns: MCP_DITHER_PATTERNS, imageEngines: MCP_DITHER_ENGINES };
    }
    if (section === 'recipes') {
      return { recipes: MCP_RECIPES.filter(r => match(`${r.id} ${r.title} ${r.tags.join(' ')} ${r.summary}`)).map(({ id, title, tags, summary }) => ({ id, title, tags, summary })) };
    }
    return {
      version: serverVersion,
      endpoint: options.mode === 'http' ? 'https://asciify.org/mcp' : 'stdio (npx -y asciify-engine mcp)',
      onePromptSetup: MCP_ONE_PROMPT_SETUP,
      creativeAuthoring: {
        rule: 'Never hand-code a raw <canvas> ASCII, dither, or shader loop — use presets for instant craft, OR invent anything you imagine with Asciify programmable authoring hatches.',
        hatches: {
          paint2d: 'defineBackground({ id, paint(ctx, frame) }) + onHover/onClick (zero-GLSL Canvas2D stateful art automatically upgraded to all 11 GPU finishes, 31 charsets, 23 GPU marks incl. true 2×4 GPU braille & octant, and deterministic video)',
          customShader: 'defineBackground({ id, shader, displace, params }) + defineHover() + defineClick() (11 hover + 9 click zero-GLSL modes, or raw WebGL2 GLSL with on-device 3D depth/normal/subject)',
          statefulSimulation: 'defineBackground({ id, simulation }) (CPU+GPU grid memory for trails, waves, growth, embers, or sand)',
          liveCellProgram: 'mountCellProgram() & evaluateCellFrame() in asciify-engine/live (per-cell generative art, Conway’s Game of Life, audio visualizers, clocks, Matrix rain, interactive ASCII games)',
          multiLayerEditor: 'createAsciiCanvas() & createAsciiTimeline() in asciify-engine/canvas (multi-layer drawing, auto-joining box lines, flood fill, undo/redo, minimal grid diffs)',
          liveSource: 'mountGlyphField({ source, live: true }) or defineBackground({ id, source, live: true }) (Three.js, R3F, video, or any custom canvas piped straight into GPU ASCII/dither)',
        },
        recipes: ['stateful-creative-paint', 'custom-hover-effect', 'live-cell-program', 'ascii-canvas-editor', 'threejs-live-field'],
      },
      counts: {
        entryPoints: MCP_ENTRY_POINTS.length,
        backgrounds: MCP_BACKGROUNDS.length,
        finishes: MCP_FINISHES.length,
        hovers: MCP_CURSORS.length,
        clicks: MCP_CLICKS.length,
        marks: MCP_MARKS.length,
        kitStyles: MCP_KIT_STYLES.length,
        shaderPalettes: SHADER_PALETTE_COUNT,
        unifiedPalettes: UNIFIED_PALETTE_COUNT,
        studioPalettes: STUDIO_PALETTE_COUNT,
        charsets: CHARSET_COUNT,
        components: MCP_COMPONENTS.length,
        shadcnItems: MCP_SHADCN_ITEMS.length,
        ditherEngines: MCP_DITHER_ENGINES.length,
        recipes: MCP_RECIPES.length,
        prompts: MCP_PROMPTS.length,
      },
      entryPoints: MCP_ENTRY_POINTS,
      finishes: MCP_FINISHES,
      hovers: MCP_CURSORS,
      cursors: MCP_CURSORS,
      clicks: MCP_CLICKS,
      marks: MCP_MARKS,
      kitStyles: MCP_KIT_STYLES,
      shadcnItems: MCP_SHADCN_ITEMS,
      shaderPalettes: Object.keys(SHADER_PALETTES),
      unifiedPalettes: Object.keys(PALETTES),
      studioPalettes: Object.keys(STUDIO_PALETTES),
      charsets: Object.keys(CHARACTER_SETS),
      ditherEngines: MCP_DITHER_ENGINES,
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
        const payload = catalogPayload(section, query);
        return textRes(JSON.stringify(payload, null, 2), payload);
      }
      case 'asciify_recipe': {
        const id = typeof input.id === 'string' ? input.id : undefined;
        const goal = typeof input.goal === 'string' ? input.goal : undefined;
        const recipe = findRecipe(id, goal);
        if (!recipe) {
          return errorRes(`No matching recipe. Available recipes: ${MCP_RECIPES.map(r => `${r.id} (${r.title})`).join('; ')}.`);
        }
        return textRes(formatRecipeMarkdown(recipe));
      }
      case 'asciify_background_code': {
        const out = generateBackgroundCode(input);
        return out.ok ? textRes(out.text) : errorRes(out.error);
      }
      case 'asciify_component_code': {
        const out = generateComponentCode(input);
        return out.ok ? textRes(out.text) : errorRes(out.error);
      }
      case 'asciify_validate': {
        const result = validateAsciify(input);
        return textRes(JSON.stringify(result, null, 2), result as unknown as Record<string, unknown>);
      }
      case 'asciify_recommend': {
        if (typeof input.goal !== 'string' || !input.goal.trim()) {
          return errorRes('Give `goal`, a short description of what you want to build.');
        }
        const rec = recommendAsciify(input);
        const markdown = [
          `# Top 3 Asciify Recommendations for: ${rec.goal}`,
          ...rec.recommendations.flatMap(r => [
            '',
            `## ${r.rank}. ${r.title}`,
            `- **Entry**: \`${r.entry}\` · **Target**: \`${r.target}\``,
            `- **Footprint**: ${r.gzipCost} · **Runtime**: \`${r.runtime}\``,
            `- **Why**: ${r.why}`,
            `- **Next MCP call**: \`${r.nextToolCall.tool}(${JSON.stringify(r.nextToolCall.arguments)})\``,
            '```tsx',
            r.snippet,
            '```',
          ]),
        ].join('\n');
        return textRes(markdown, rec as unknown as Record<string, unknown>);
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
        const payload = { options: opts, svg, dataUri, css };
        return textRes(JSON.stringify(payload, null, 2), payload);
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
          `Asciify Engine v${serverVersion} (${options.mode === 'http' ? 'Hosted Streamable HTTP https://asciify.org/mcp — for local binary image/GIF/video/3D/background-frame/FIGlet conversion run `npx -y asciify-engine mcp`' : 'Local stdio MCP'})`,
          `Entry Points (${MCP_ENTRY_POINTS.length}): ${MCP_ENTRY_POINTS.join(', ')}.`,
          `Backgrounds (${MCP_BACKGROUNDS.length}): ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.`,
          `Unified Finishes (${MCP_FINISHES.length}, all ${MCP_BACKGROUNDS.length} backgrounds): ${MCP_FINISHES.join(', ')}.`,
          `Shader Palettes (${SHADER_PALETTE_COUNT}): ${Object.keys(SHADER_PALETTES).join(', ')}.`,
          `Unified Palettes (${UNIFIED_PALETTE_COUNT}): ${Object.keys(PALETTES).join(', ')}.`,
          `Studio Palettes (${STUDIO_PALETTE_COUNT}): ${Object.keys(STUDIO_PALETTES).join(', ')}.`,
          `Unified Hovers (${MCP_CURSORS.length}): ${MCP_CURSORS.join(', ')}.`,
          `Unified Clicks (${MCP_CLICKS.length}): ${MCP_CLICKS.join(', ')}.`,
          `Field Marks (${MCP_MARKS.length}, incl. true 2×4 GPU braille & octant): ${MCP_MARKS.join(', ')}.`,
          `Kit Styles (${MCP_KIT_STYLES.length}, setGlobalLook): ${MCP_KIT_STYLES.join(', ')}.`,
          `Custom Creative Authoring (never hand-roll <canvas> loops): defineBackground({ paint | shader | simulation | source }), defineHover(), defineClick(), defineEffect(), mountCellProgram() & evaluateCellFrame() in asciify-engine/live, createAsciiCanvas() in asciify-engine/canvas, and deterministic video helpers in asciify-engine/video.`,
          `Flagship UI Components (${MCP_COMPONENTS.length}): ${MCP_COMPONENTS.map(c => `${c.id} (${c.exportName})`).join(', ')}.`,
          `shadcn Registry Items (${MCP_SHADCN_ITEMS.length}, https://asciify.org/r/<name>.json): ${MCP_SHADCN_ITEMS.join(', ')}.`,
          `Production & Creative Recipes (${MCP_RECIPES.length}, asciify_recipe): ${MCP_RECIPES.map(r => r.id).join(', ')}.`,
          `Built-in Prompts (${MCP_PROMPTS.length}): ${MCP_PROMPTS.map(p => p.name).join(', ')}.`,
          `Zero-WebGL SVG Dither Patterns (asciify_dither_svg): ${MCP_DITHER_PATTERNS.join(', ')}.`,
          `OKLab Dither Engines (${MCP_DITHER_ENGINES.length}): ${MCP_DITHER_ENGINES.join(', ')}.`,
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

  function listResourceTemplates(): McpResourceTemplate[] {
    return [
      {
        uriTemplate: 'asciify://docs/{topic}',
        name: 'docs',
        title: 'Asciify Reference Guide',
        description: 'Read any Asciify Engine Markdown reference topic by name (e.g. components, frameworks, backgrounds-index, python, compare, agents-mcp, glyph-field, kit, hero-finish, cli, headless, performance).',
        mimeType: 'text/markdown',
      },
      {
        uriTemplate: 'asciify://recipe/{id}',
        name: 'recipe',
        title: 'Asciify Production & Creative Recipe',
        description: `Read any of the ${MCP_RECIPES.length} verified Asciify production & creative authoring recipes as Markdown (e.g. solid-elements-setup, astro-setup, vue-svelte-angular-setup, python-oklab-octants, stateful-creative-paint, live-cell-program, custom-hover-effect, footer-wordmark, shader-background, remotion-video, hyperframes-ffmpeg-pipeline, threejs-live-field).`,
        mimeType: 'text/markdown',
      },
      {
        uriTemplate: 'asciify://preset/{id}',
        name: 'preset',
        title: 'Asciify Background Preset Spec',
        description: `Read metadata, defaults, and starter config for any of the ${MCP_BACKGROUNDS.length} GPU background presets (e.g. shaderArcs, topographic, fluid, halo).`,
        mimeType: 'application/json',
      },
    ];
  }

  async function listResources() {
    const docTopics = await options.docs.listTopics();
    return [
      { uri: 'asciify://skill', name: 'SKILL.md', title: 'Asciify Engine Agent Skill', description: 'Complete map of asciify-engine entries, design rules, backgrounds, components, video pipelines, and workflows.', mimeType: 'text/markdown' },
      { uri: 'asciify://catalog', name: 'catalog.json', title: `Asciify v${serverVersion} Structured Catalog`, description: `JSON catalog of all ${MCP_ENTRY_POINTS.length} published entry points (incl. /react, /vue, /svelte, /angular, /astro, /solid, /elements, /elements/auto), ${MCP_BACKGROUNDS.length} backgrounds, ${MCP_FINISHES.length} unified finishes, ${MCP_MARKS.length} GPU marks (incl. 2×4 braille & octant), ${MCP_KIT_STYLES.length} kit styles, ${SHADER_PALETTE_COUNT} SHADER_PALETTES (+ unified PALETTES & STUDIO_PALETTES), ${CHARSET_COUNT} canonical charsets, ${MCP_COMPONENTS.length} flagship components, ${MCP_SHADCN_ITEMS.length} shadcn items, creativeAuthoring hatches, and ${MCP_RECIPES.length} production recipes.`, mimeType: 'application/json' },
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
    const docsMatch = /^asciify:\/\/docs\/([\w-]+)$/.exec(uri);
    if (docsMatch) {
      const md = await options.docs.readTopic(docsMatch[1]);
      if (!md) throw Object.assign(new Error(`Unknown docs resource: ${uri}`), { code: -32002 });
      return { contents: [{ uri, mimeType: 'text/markdown', text: md }] };
    }
    const recipeMatch = /^asciify:\/\/recipe\/([\w-]+)$/.exec(uri);
    if (recipeMatch) {
      const recipe = MCP_RECIPES.find(r => r.id.toLowerCase() === recipeMatch[1].toLowerCase());
      if (!recipe) throw Object.assign(new Error(`Unknown recipe resource: ${uri}. Available: ${MCP_RECIPES.map(r => r.id).join(', ')}.`), { code: -32002 });
      return { contents: [{ uri, mimeType: 'text/markdown', text: formatRecipeMarkdown(recipe) }] };
    }
    const presetMatch = /^asciify:\/\/preset\/([\w-]+)$/.exec(uri);
    if (presetMatch) {
      const bg = resolveBackgroundEntry(presetMatch[1]);
      if (!bg) throw Object.assign(new Error(`Unknown preset resource: ${uri}. Available: ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.`), { code: -32002 });
      const spec = {
        ...bg,
        defaultHover: bg.defaultCursor,
        supportedFinishes: MCP_FINISHES,
        supportedHovers: MCP_CURSORS,
        supportedClicks: MCP_CLICKS,
        starterConfig: {
          preset: bg.id,
          finish: bg.defaultFinish,
          ...(bg.defaultPalette ? { palette: bg.defaultPalette } : {}),
          hover: bg.defaultCursor,
          click: 'ring',
          clear: 'h1, .hero-copy',
        },
        shadcn: 'npx shadcn@latest add https://asciify.org/r/asciify-background.json',
        shadcnHero: 'npx shadcn@latest add https://asciify.org/r/ascii-hero.json',
      };
      return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(spec, null, 2) }] };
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
            text: `Call asciify_background_code with preset "${preset}", finish "${finish}", palette "${palette}", and charset "${charset}". Validate the final snippet with asciify_validate, integrate it behind our hero section with scroll-tracked headline clear-zone protection, and verify clean unmount teardown.`,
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
    if (name === 'add-dither-effect') {
      const target = typeof args.target === 'string' && args.target.trim() ? args.target.trim() : 'photo';
      const algorithm = typeof args.algorithm === 'string' && args.algorithm.trim() ? args.algorithm.trim() : 'atkinson';
      const zeroWebgl = String(args.zeroWebgl ?? 'true').toLowerCase() !== 'false';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_recommend with goal "dither ${target} with ${algorithm}" and constraints { zeroWebgl: ${zeroWebgl} }. For tileable CSS/SVG textures call asciify_dither_svg; for zero-WebGL OKLab photo dithering call asciify_component_code for "dither-image" using algorithm "${algorithm}", colorSpace: "oklab", and linear: true.`,
          },
        }],
      };
    }
    if (name === 'add-remotion-ascii') {
      const preset = typeof args.preset === 'string' && args.preset.trim() ? args.preset.trim() : 'shaderArcs';
      const finish = typeof args.finish === 'string' && args.finish.trim() ? args.finish.trim() : 'hybrid';
      const fps = typeof args.fps === 'string' && args.fps.trim() ? args.fps.trim() : '60';
      const pipeline = typeof args.pipeline === 'string' && args.pipeline.trim() ? args.pipeline.trim() : 'remotion';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_background_code with preset "${preset}", finish "${finish}", framework "${pipeline}", fps ${fps}, and seed 42 (plus asciify_recipe with id "${pipeline === 'hyperframes' ? 'hyperframes-ffmpeg-pipeline' : 'remotion-video'}"). Ensure deterministic frame/fps control, enableVideoRenderMode(), preloadBackground() + delayRender(), and validate the final composition with asciify_validate.`,
          },
        }],
      };
    }
    if (name === 'build-custom-creative-ascii') {
      const concept = typeof args.concept === 'string' && args.concept.trim() ? args.concept.trim() : 'interactive generative ASCII art';
      const approach = typeof args.approach === 'string' && args.approach.trim() ? args.approach.trim() : 'auto';
      const finish = typeof args.finish === 'string' && args.finish.trim() ? args.finish.trim() : 'hybrid';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Never hand-code a raw <canvas> ASCII, dither, or shader loop. Call asciify_recommend with goal "${concept}", then read the matching creative recipe via asciify_recipe ("stateful-creative-paint" for persistent trails/particles/boids/sand on GPU finishes, "custom-hover-effect" for defineHover/defineClick/defineBackground GLSL shaders + 3D depth, "live-cell-program" for per-cell Game of Life/audio visualizers/clocks/games in asciify-engine/live, or "ascii-canvas-editor" for multi-layer drawing in asciify-engine/canvas). Preferred approach: "${approach}"; target GPU finish/mark: "${finish}" (all 11 finishes & 23 GPU marks incl. true 2×4 braille & octant supported). Validate the final code with asciify_validate.`,
          },
        }],
      };
    }
    if (name === 'add-framework-ascii') {
      const framework = typeof args.framework === 'string' && args.framework.trim() ? args.framework.trim().toLowerCase() : 'vue';
      const preset = typeof args.preset === 'string' && args.preset.trim() ? args.preset.trim() : 'shaderArcs';
      const finish = typeof args.finish === 'string' && args.finish.trim() ? args.finish.trim() : 'hybrid';
      const recipeId = framework === 'astro'
        ? 'astro-setup'
        : (framework === 'solid' || framework === 'elements' || framework === 'web-components' || framework === 'web-component')
          ? 'solid-elements-setup'
          : 'vue-svelte-angular-setup';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_background_code with preset "${preset}", finish "${finish}", and framework "${framework}", plus asciify_recipe with id "${recipeId}" (or asciify_component_code for any of the 25 components in "${framework}"). Use the dedicated tree-shaken adapter (asciify-engine/vue, /svelte, /angular, /astro, /solid, or standalone /elements + zero-JS CDN /elements/auto), keep canonical hover/click props, and validate with asciify_validate.`,
          },
        }],
      };
    }
    if (name === 'add-python-ascii') {
      const task = typeof args.task === 'string' && args.task.trim() ? args.task.trim() : 'octant';
      const palette = typeof args.palette === 'string' && args.palette.trim() ? args.palette.trim() : 'sky-cobalt';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_recipe with id "python-oklab-octants" and asciify_docs with topic "python". Implement the "${task}" workflow with \`pip install asciify-engine\` (v5.7.0) using palette "${palette}" — covering Unicode 16.0 octants (\`to_block_grid(mode="octant")\`), 19-engine OKLab dithering (\`dither_pixels\`), pure-Python backgrounds (\`render_background_frame\`), zero-WebGL SVG dither patterns (\`dither_pattern_svg\`), PNG/GIF export (\`encode_png\`/\`encode_gif\`), multi-layer \`create_ascii_canvas\`, terminal \`.cast\`, sparklines/braille charts, or the \`asciify-py\` CLI.`,
          },
        }],
      };
    }
    if (name === 'add-shadcn-component') {
      const component = typeof args.component === 'string' && args.component.trim() ? args.component.trim() : 'ascii-hero';
      const preset = typeof args.preset === 'string' && args.preset.trim() ? ` (preset/variant: "${args.preset.trim()}")` : '';
      return {
        description: def.description,
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Call asciify_component_code with component "${component}" and framework "shadcn"${preset}. Install via \`npx shadcn@latest add https://asciify.org/r/<slug>.json\` (or \`npx shadcn@latest add @asciify/<slug>\` using the \`@asciify\` namespace across all ${MCP_SHADCN_ITEMS.length} registry items), then import the generated component directly from \`@/components/asciify/<slug>\` (never raw \`useAsciify\`).`,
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

  async function complete(params: Json) {
    const ref = params.ref && typeof params.ref === 'object' && !Array.isArray(params.ref)
      ? (params.ref as Record<string, unknown>)
      : null;
    const arg = params.argument && typeof params.argument === 'object' && !Array.isArray(params.argument)
      ? (params.argument as Record<string, unknown>)
      : null;
    if (!ref || !arg || typeof arg.name !== 'string') {
      throw Object.assign(new Error('Invalid completion/complete params: expected `ref` and `argument`.'), { code: -32602 });
    }
    const refType = typeof ref.type === 'string' ? ref.type : '';
    const argName = arg.name.trim();
    const rawValue = typeof arg.value === 'string' ? arg.value.trim().toLowerCase() : '';

    let candidates: string[] = [];
    if (refType === 'ref/prompt') {
      switch (argName) {
        case 'preset':
          candidates = MCP_BACKGROUNDS.map(b => b.id);
          break;
        case 'finish':
          candidates = [...MCP_FINISHES];
          break;
        case 'palette':
          candidates = [...new Set([...Object.keys(SHADER_PALETTES), ...Object.keys(PALETTES), ...Object.keys(STUDIO_PALETTES)])];
          break;
        case 'charset':
          candidates = Object.keys(CHARACTER_SETS);
          break;
        case 'algorithm':
          candidates = [...MCP_DITHER_ENGINES];
          break;
        case 'framework':
          candidates = [...MCP_BACKGROUND_FRAMEWORKS];
          break;
        case 'component':
          candidates = [...new Set([...MCP_SHADCN_ITEMS, ...MCP_COMPONENTS.map(c => c.id)])];
          break;
        case 'client':
          candidates = ['claude-code', 'cursor', 'codex', 'vscode', 'claude-desktop', 'windsurf', 'zed', 'gemini-cli', 'all'];
          break;
        case 'hover':
          candidates = [...MCP_CURSORS];
          break;
        case 'surface':
          candidates = ['stream', 'reasoning', 'voice-orb', 'silk-veil', 'all'];
          break;
        case 'target':
          candidates = ['photo', 'background', 'card-texture', 'video'];
          break;
        case 'pipeline':
          candidates = ['remotion', 'hyperframes'];
          break;
        case 'approach':
          candidates = ['auto', 'paint', 'shader', 'live', 'canvas'];
          break;
        case 'task':
          candidates = ['octant', 'dither', 'background', 'canvas', 'diagram', 'terminal', 'cli', 'image'];
          break;
        default:
          candidates = [];
      }
    } else if (refType === 'ref/resource') {
      const uri = typeof ref.uri === 'string' ? ref.uri : '';
      if (uri === 'asciify://docs/{topic}' && argName === 'topic') {
        candidates = await options.docs.listTopics();
      } else if (uri === 'asciify://recipe/{id}' && argName === 'id') {
        candidates = MCP_RECIPES.map(r => r.id);
      } else if (uri === 'asciify://preset/{id}' && argName === 'id') {
        candidates = MCP_BACKGROUNDS.map(b => b.id);
      }
    } else {
      throw Object.assign(new Error(`Unsupported completion ref type: "${refType}".`), { code: -32602 });
    }

    const prefixMatches = rawValue
      ? candidates.filter(c => c.toLowerCase().startsWith(rawValue))
      : candidates;
    const substringMatches = rawValue
      ? candidates.filter(c => !c.toLowerCase().startsWith(rawValue) && c.toLowerCase().includes(rawValue))
      : [];
    const matched = [...prefixMatches, ...substringMatches];
    const MAX_COMPLETIONS = 100;
    return {
      completion: {
        values: matched.slice(0, MAX_COMPLETIONS),
        total: matched.length,
        hasMore: matched.length > MAX_COMPLETIONS,
      },
    };
  }

  /** Handles a single JSON-RPC 2.0 request object; returns null for notifications (no id). */
  async function handleRequest(message: unknown): Promise<Json | null> {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const msg = message as Json;
    const { id, method } = msg as { id?: string | number | null; method?: string };
    const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Json;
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
              completions: {},
            },
            serverInfo: {
              name: 'asciify-engine',
              title: 'Asciify Engine MCP',
              version: serverVersion,
              description: `Programmable zero-dependency creative engine (${MCP_ENTRY_POINTS.length} entries): ASCII art, 19-engine OKLab dithering, 25 WebGL2 shader backgrounds, video, Python & multi-framework adapters.`,
              websiteUrl: 'https://asciify.org',
              icons: [
                {
                  src: 'https://asciify.org/brand/ascii-v1/icon-192.png',
                  mimeType: 'image/png',
                  sizes: ['192x192'],
                },
              ],
            },
            instructions:
              `Never hand-code a raw <canvas> ASCII, dither, or shader loop — use presets for instant craft, OR invent anything you imagine with defineBackground({ paint | shader | simulation | source }), defineHover(), defineClick(), mountCellProgram() (asciify-engine/live), and createAsciiCanvas() (asciify-engine/canvas). Complete Asciify Engine v${serverVersion} programmable creative server (${MCP_ENTRY_POINTS.length} published entry points incl. asciify-engine/react, asciify-engine/vue, asciify-engine/svelte, asciify-engine/angular, asciify-engine/astro, asciify-engine/solid, asciify-engine/elements, asciify-engine/elements/auto): ${MCP_BACKGROUNDS.length} GPU backgrounds with ${MCP_FINISHES.length} unified finishes (${MCP_FINISHES.join(', ')}), ${MCP_MARKS.length} GPU marks (including true 2×4 GPU braille & octant), ${MCP_KIT_STYLES.length} kit styles (KIT_STYLES), ${MCP_CURSORS.length} unified hovers, ${MCP_CLICKS.length} unified clicks, drop-in React (<AsciiHero>, <AsciiBackground>, <AsciiField>), Vue 3/Nuxt, Svelte 4/5, Angular 16–20, Astro 4/5 & Starlight (asciify-engine/astro), SolidJS/SolidStart (asciify-engine/solid), and standalone Web Components (asciify-engine/elements + zero-JS CDN /elements/auto), ${MCP_SHADCN_ITEMS.length} shadcn registry items (100% coverage of all 25 flagship components + 2 dither utilities via @asciify/<slug>), deterministic Remotion/Hyperframes video pipelines (asciify-engine/video & pure-Node renderBackgroundFrame/renderBackgroundGif/renderBackgroundAnimatedSvg), Pure-Python v5.7.0 port (octants, 19 OKLab dithers, backgrounds, AsciiCanvas, terminal .cast, sparklines), ${SHADER_PALETTE_COUNT} SHADER_PALETTES (+ ${UNIFIED_PALETTE_COUNT} unified PALETTES & ${STUDIO_PALETTE_COUNT} STUDIO_PALETTES), ${CHARSET_COUNT} canonical character sets, ${MCP_DITHER_ENGINES.length} OKLab dither engines, ${MCP_COMPONENTS.length} flagship UI components (including background-respecting reactive footer wordmarks, Silk Veil, Spatial Relighting, Luxury Optical Materials, Dual-Reality Illusion, Variable-Font Manifesto, Voice Orb, and desktop Agent-IDE AI Token Stream & Reasoning Pulse), ${MCP_RECIPES.length} production & creative authoring recipes, ${MCP_PROMPTS.length} prompts, completion/complete autocomplete, zero-WebGL SVG dither generator, config/code validator (asciify_validate), weighted recommender (asciify_recommend), component/shadcn codegen (asciify_component_code), diagram/table/box/tree/sparkline formatters, and full skill documentation. Call asciify_recommend, asciify_catalog, or asciify_recipe before writing Asciify code, and validate with asciify_validate.`,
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
        case 'resources/templates/list':
          return ok({ resourceTemplates: listResourceTemplates() });
        case 'resources/read':
          return ok(await readResource(String(params.uri ?? '')));
        case 'prompts/list':
          return ok({ prompts: MCP_PROMPTS });
        case 'prompts/get':
          return ok(getPrompt(String(params.name ?? ''), (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Json));
        case 'completion/complete':
          return ok(await complete(params));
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
    listResourceTemplates,
    readResource,
    catalogPayload,
  };
}
