import { CHARACTER_SETS, type CharacterSetName } from './studio/characters';

/**
 * Engine v5 Unified Taxonomy — one canonical source of truth for Character Sets,
 * Visual Styles & Dither Engines, Hovers & Tap Physics, Palettes, and Backgrounds.
 */

export const CHARSET_GROUPS = Object.freeze({
  classic: Object.freeze(['standard', 'asciify', 'detailed', 'minimal', 'bourke', 'terminal', 'letters', 'fish', 'mixed', 'photo'] as const),
  blocks: Object.freeze(['blocks', 'braille', 'bars', 'quadrants', 'box'] as const),
  geometric: Object.freeze(['dots', 'dotsSolid', 'lines', 'cross', 'diagonal', 'diamond', 'geometric', 'circuit', 'technical', 'math', 'stars'] as const),
  scripts: Object.freeze(['kanji', 'katakana', 'matrix', 'numbers', 'binary'] as const),
});

export type CharsetGroupName = keyof typeof CHARSET_GROUPS;

/** Canonical character-set registry (aliases `CHARACTER_SETS` with grouped discovery). */
export const CHARSETS: typeof CHARACTER_SETS = CHARACTER_SETS;

export const STYLE_GROUPS = Object.freeze({
  glyphs: Object.freeze(['ascii', 'blocks', 'braille', 'octant', 'lines', 'cross', 'diagonal', 'diamond', 'inlay', 'tick', 'mixed', 'dots'] as const),
  dither: Object.freeze([
    'atkinson', 'floyd-steinberg', 'bayer2', 'bayer4', 'bayer8', 'bayer16',
    'blue-noise', 'riemersma', 'stucki', 'sierra', 'sierra-lite', 'burkes',
    'jarvis', 'halftone', 'lines', 'noise', 'radial', 'vertical-lines', 'diagonal-lines',
  ] as const),
  print: Object.freeze(['stipple', 'engraving', 'crosshatch', 'woodblock', 'risograph', 'pointillism', 'cmyk', 'dither', 'bayer'] as const),
  mosaic: Object.freeze(['pixel', 'mosaic', 'hex', 'led', 'voxel', 'lego', 'disco'] as const),
  optical: Object.freeze(['mercury', 'prism', 'foil', 'silk', 'foveated', 'intaglio'] as const),
  line: Object.freeze(['topography', 'flow', 'truchet', 'schematic', 'sketch', 'neon', 'neongrid', 'lattice'] as const),
  screen: Object.freeze(['keycap', 'isometric', 'thermal', 'cyanotype', 'duotone', 'warhol', 'lofi', 'comic', 'posterize', 'mezzotint', 'pixelsort', 'anaglyph', 'glitch'] as const),
});

export type StyleGroupName = keyof typeof STYLE_GROUPS;
export type StyleId = (typeof STYLE_GROUPS)[StyleGroupName][number];

export const STYLES: readonly StyleId[] = Object.freeze(Array.from(new Set<StyleId>([
  ...STYLE_GROUPS.glyphs,
  ...STYLE_GROUPS.dither,
  ...STYLE_GROUPS.print,
  ...STYLE_GROUPS.mosaic,
  ...STYLE_GROUPS.optical,
  ...STYLE_GROUPS.line,
  ...STYLE_GROUPS.screen,
])));

export const HOVER_GROUPS = Object.freeze({
  ink: Object.freeze(['trail', 'lantern', 'dissolve', 'contour', 'etch', 'bleed'] as const),
  physics: Object.freeze(['fluid', 'water', 'ripple', 'gravity', 'vortex', 'elastic', 'scatter', 'magnetic', 'repel', 'silk', 'silk-fold', 'smudge'] as const),
  optics: Object.freeze(['loupe', 'lens', 'reveal', 'tilt', 'haze', 'liquid-glass', 'gold-burnish', 'studio-light'] as const),
});

export type HoverGroupName = keyof typeof HOVER_GROUPS;
export type UnifiedHoverId = (typeof HOVER_GROUPS)[HoverGroupName][number];

export const HOVERS: readonly UnifiedHoverId[] = Object.freeze([
  ...HOVER_GROUPS.ink,
  ...HOVER_GROUPS.physics,
  ...HOVER_GROUPS.optics,
]);

/** The 12 interactive hover IDs supported by `mountGlyphField()` and `background()` (excluding `'none'`). */
export const FIELD_HOVER_IDS = Object.freeze([
  'fluid', 'lantern', 'trail', 'loupe', 'reveal',
  'liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold',
  'gravity', 'ripple', 'scatter',
] as const);
export type FieldHoverId = (typeof FIELD_HOVER_IDS)[number];

/** The 19 interactive hover IDs supported by Studio and `mountHover()` (excluding `'none'`). */
export const STUDIO_HOVER_IDS = Object.freeze([
  'trail', 'dissolve', 'contour', 'etch', 'ripple', 'bleed',
  'water', 'silk', 'vortex', 'magnetic', 'scatter', 'elastic', 'lens', 'smudge',
  'loupe', 'reveal', 'repel', 'tilt', 'haze',
] as const);
export type StudioHoverId = (typeof STUDIO_HOVER_IDS)[number];

export const BACKGROUND_GROUPS = Object.freeze({
  shaders: Object.freeze(['shaderArcs', 'shaderThermal', 'shaderPrism', 'shaderRibbon', 'shaderTopo', 'shaderZine', 'shaderGrain'] as const),
  atmospheric: Object.freeze(['halo', 'swell', 'drift', 'caustics', 'contour', 'mesh', 'constellation', 'cascade'] as const),
  editorial: Object.freeze(['topographic', 'ribbon', 'zine', 'interference', 'wordField'] as const),
  simulation: Object.freeze(['fluid', 'ripple', 'estuary', 'capillary', 'shockwave'] as const),
});

export type BackgroundGroupName = keyof typeof BACKGROUND_GROUPS;
export type CuratedBackgroundId = (typeof BACKGROUND_GROUPS)[BackgroundGroupName][number];

export const PALETTE_GROUPS = Object.freeze({
  editorial: Object.freeze({
    paper: ['#fbfbfa', '#e6e4de', '#9c9990', '#44423d', '#111110'] as const,
    obsidian: ['#0b0b0a', '#1d1d1b', '#575752', '#b8b8b0', '#f4f3ef'] as const,
    gelatin: ['#0b0b0d', '#2b2d34', '#727684', '#c5c9d4', '#f6f7fa'] as const,
    cyanotype: ['#061124', '#10346e', '#2d76d6', '#8ec7fa', '#f0f7ff'] as const,
    risograph: ['#140907', '#7a190e', '#e8481e', '#f5ac6e', '#fcf3e8'] as const,
    vermilion: ['#120908', '#6b1912', '#d9381e', '#f48c6b', '#fff4ef'] as const,
    amber: ['#110c06', '#5e3c0e', '#c97b18', '#f2bd5c', '#fff7e6'] as const,
    sepia: ['#17120d', '#4d3c2c', '#8c7258', '#cbb49a', '#f7efe4'] as const,
  }),
  graphic: Object.freeze({
    asciify: ['#0b0b0a', '#2b2166', '#5b4bd1', '#9d8cff', '#f4f3ff'] as const,
    solar: ['#0b090a', '#4c1dff', '#ff4f17', '#ffcb2e', '#fff8e6'] as const,
    acid: ['#07080a', '#1638f5', '#f02997', '#1ed760', '#f4f7ec'] as const,
    cobalt: ['#040a18', '#0d2b6b', '#1c56c4', '#69abff', '#eef6ff'] as const,
    phosphor: ['#040906', '#0b381e', '#17a354', '#69ff9f', '#e8fff0'] as const,
    cyberpunk: ['#090612', '#3d1066', '#d62898', '#00e5ff', '#f5fbff'] as const,
    pastel: ['#f7f4f9', '#dcd1eb', '#b7c7f0', '#a9dfd3', '#363342'] as const,
  }),
  editor: Object.freeze({
    nord: ['#2e3440', '#3b4252', '#5e81ac', '#88c0d0', '#eceff4'] as const,
    dracula: ['#282a36', '#44475a', '#6272a4', '#bd93f9', '#f8f8f2'] as const,
    catppuccin: ['#1e1e2e', '#313244', '#89b4fa', '#cba6f7', '#cdd6f4'] as const,
    monokai: ['#272822', '#49483e', '#a6e22e', '#f92672', '#f8f8f2'] as const,
    gruvbox: ['#282828', '#504945', '#d79921', '#fe8019', '#ebdbb2'] as const,
    solarized: ['#002b36', '#073642', '#268bd2', '#2aa198', '#fdf6e3'] as const,
  }),
});

export type PaletteGroupName = keyof typeof PALETTE_GROUPS;

export const PALETTES = Object.freeze({
  ...PALETTE_GROUPS.editorial,
  ...PALETTE_GROUPS.graphic,
  ...PALETTE_GROUPS.editor,
});

export type UnifiedPaletteName = keyof typeof PALETTES;
