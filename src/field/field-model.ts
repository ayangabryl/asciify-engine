/** Pure option handling for the GPU glyph field, kept free of DOM and WebGL so it can be tested in Node. */
import type { ShaderHover, ShaderTap } from './pointer-looks';
import { normalizeHoverScope, type HoverScope } from '../surface/hover-guide';
import { CHARACTER_SETS, isWideGlyph, resolveCharset, type CharacterSetName } from '../studio/characters';

export type FieldColor = 'ink' | 'source';
export type FieldFit = 'cover' | 'contain';
/**
 * Generated motion used when there is no media source. The later ones are the kit's background scenes: caustic light, drifting contour lines, aurora ribbons, water rings, a halo,
 * two interfering ring grids, a gradient mesh, falling streaks in three depths, and linked points.
 */
export const FIELD_SCENES = ['none', 'flow', 'orb', 'drift', 'swell', 'caustics', 'contour', 'aurora', 'ripple', 'halo', 'interference', 'mesh', 'cascade', 'constellation', 'topographic', 'ribbon', 'zine', 'arcs', 'thermal', 'prism'] as const;
export type FieldScene = typeof FIELD_SCENES[number];
/**
 * What each cell draws. `glyph` draws characters from the atlas; `dot` draws a halftone: one circle per cell, its area
 * following the tone. The rest are the Studio's tile and print styles, drawn per cell from the cell's tone and colour:
 * tiles (`pixel`, `mosaic`, `lego`, `voxel`, `disco`, `hex`, `led`) fade with the tone in ink colour and stay solid in source
 * colour; `dither` lights whole cells through a 4x4 Bayer screen; `cmyk` separates the cell's colour into offset ink dots;
 * the print marks (`stipple`, `engraving`, `crosshatch`, `woodblock`, `risograph`, `pointillism`) carry the tone in their size.
 * `inlay` sets each character into a gapped tile whose shade follows the tone, dark letters in light tiles; faint cells keep
 * only a speck of a character and empty cells a hairline grid, so shapes read as solid inlaid bodies with frayed edges.
 * `tick` lays a smooth wash in the ink under a fine screen of short upright ticks stepped by an 8x8 Bayer screen, a printed glow.
 * `bayer` draws one gapped square a cell, empty, half or full by an 8x8 (64-level) ordered threshold (`dotScale` sets the square's share of the cell).
 * `blue-noise` draws a pattern-free 1-bit perceptual dither per cell using a 128×128 Void-and-Cluster blue noise tile with no repeating grid artifacts.
 * `braille` samples an exact 2×4 Retina sub-cell Braille dot bitmask per cell (8 anti-aliased dots per cell, `dotScale` tunes dot radius), giving 8× sub-cell spatial resolution on the GPU.
 * `octant` samples an exact 2×4 Retina sub-cell Unicode 16.0 Octant solid block bitmask per cell (8 flush sub-blocks per cell), giving 8× sub-cell block resolution with zero seams.
 * Every mark but `dot`, `braille` and `octant` leaves empty the cells the charset would leave blank.
 */
export const FIELD_MARKS = ['glyph', 'dot', 'pixel', 'mosaic', 'lego', 'voxel', 'disco', 'dither', 'hex', 'led', 'cmyk',
  'stipple', 'engraving', 'crosshatch', 'woodblock', 'risograph', 'pointillism', 'inlay', 'tick', 'bayer', 'blue-noise',
  'braille', 'octant'] as const;
export type FieldMark = typeof FIELD_MARKS[number];
/**
 * Composable GPU surface finishes for every field & background preset:
 * - `'plain'` (default): transparent ground with crisp Asciify characters or marks over any light/dark page.
 * - `'ascii'`: full-color darkroom ground with vibrant multi-stop shader characters.
 * - `'hybrid'`: silky liquid multi-stop shader surface with crisp characters etched along bright peaks & wakes.
 * - `'grain'`: tactile 35mm / risograph isotropic Gaussian film grain over multi-stop liquid shaders.
 * - `'gradient'`: smooth liquid multi-stop shader gradient with highlight bloom & filmic tone mapping.
 * - `'bayer'`: full-color 64-level ordered 8×8 Bayer print dither across the multi-stop palette.
 * - `'halftone'`: full-color 45° lithographic halftone dot screen across the multi-stop palette.
 * - `'mercury'`: molten sculpted sterling chrome capsules with dual architectural studio softboxes & laser-etched glyphs.
 * - `'prism'`: cut architectural crystal lens tiles with Cauchy spectral refraction, diamond rim glints & frosted interior glyphs.
 * - `'foil'`: blind-embossed matte cotton cardstock hot-stamped with anisotropic 24K champagne gold plates & intaglio glyphs.
 * - `'silk'`: grid-free contour-flowing woven iridescent satin ribbons interwoven with micro-typography.
 */
export const FIELD_SURFACES = ['plain', 'ascii', 'hybrid', 'grain', 'gradient', 'bayer', 'halftone', 'mercury', 'prism', 'foil', 'silk'] as const;
export type FieldSurface = typeof FIELD_SURFACES[number];
/**
 * An area the field keeps quiet, so content above it stays readable. Coordinates are fractions of the field,
 * from the top left; `feather` is the soft edge, as a fraction of the field's shorter side.
 */
/**
 * A zone the field fades out around content. `pointer` (0 to 1, default 0) is how much of the pointer's response (the wake,
 * the lantern, the trail, pulses and taps) still shows inside it: the resting field stays quiet there, the hover does not.
 */
export interface FieldClearZone { x: number; y: number; width: number; height: number; feather: number; shape: 'ellipse' | 'rect'; pointer?: number }
/**
 * How the field answers the pointer.
 * - `fluid`: an incompressible fluid that bends the image and swirls the characters. Bold, liquid.
 * - `lantern`: a soft light that glides after the pointer and lifts the characters it passes. Subtle, no distortion.
 * - `trail`: the Asciify Trail. The same ink field as the studio's Trail; the wake folds each character's tone, then settles.
 * - `loupe`: a glass loupe glides after the pointer and magnifies what it covers, easing through a soft rim. Uses `lantern` for radius, gain and follow.
 * - `reveal`: under a soft spotlight the characters take the source's own colours. Uses `lantern` settings.
 * - `gravity`, `ripple`, `scatter`, `liquid-glass`, `gold-burnish`, `studio-light`, `silk-fold`: drawn by shaders that read
 *   the picture's relief and depth and the pointer's motion, so they look the same over a photo, a video or a scene.
 * - `none`: still under the pointer.
 */
export type FieldHover = 'fluid' | 'lantern' | 'trail' | 'loupe' | 'reveal' | ShaderHover | 'none';
export const FIELD_HOVERS: readonly { value: FieldHover; label: string; description: string }[] = [
  { value: 'fluid', label: 'Fluid', description: 'An ink-in-water wake that bends the image and swirls the characters.' },
  { value: 'lantern', label: 'Lantern', description: 'A soft light follows the pointer and lifts the characters it passes, without distortion.' },
  { value: 'trail', label: 'Trail', description: 'The Asciify Trail: in the wake, sparse characters fill in and dense ones open up, then settle. No distortion.' },
  { value: 'loupe', label: 'Loupe', description: 'A glass loupe glides after the pointer and magnifies the characters it covers.' },
  { value: 'reveal', label: 'Reveal', description: 'Under a soft spotlight the characters take the source image\'s own colours. Best over a photo or video in one ink.' },
  { value: 'liquid-glass', label: 'Liquid glass', description: 'A glass lens rides the pointer and stretches with its speed: it magnifies what it covers, splits light at the rim and catches a highlight.' },
  { value: 'gold-burnish', label: 'Gold burnish', description: 'A warm light under the pointer rakes across the picture\'s relief: high points catch a brushed-gold highlight, low points fall into shadow.' },
  { value: 'studio-light', label: 'Studio light', description: 'The pointer is a softbox over the surface: forms turn toward it and fall away into shadow, with a clean highlight on near edges.' },
  { value: 'silk-fold', label: 'Silk fold', description: 'The picture folds like silk along the pointer\'s path, its creases catching a pearl sheen, and smooths out when the hand stops.' },
  { value: 'gravity', label: 'Gravity', description: 'A gravity well under the pointer: the picture bends round a dark core with a bright rim.' },
  { value: 'ripple', label: 'Ripple', description: 'Rings travel out from the pointer and fade, lifting the characters as they pass.' },
  { value: 'scatter', label: 'Scatter', description: 'Characters near the pointer shuffle to other glyphs and settle back as it moves on.' },
  { value: 'none', label: 'Off', description: 'The field stays still under the pointer.' },
];

/**
 * How a press answers. `surface`, `ring` and `depth` are the field's waves (see `GlyphFieldSettings.tap`); the rest are drawn
 * by shaders that read each press and the surface under it, on any source or scene.
 */
export type FieldTap = 'surface' | 'ring' | 'depth' | ShaderTap | 'none';
export const FIELD_TAPS: readonly { value: FieldTap; label: string; description: string }[] = [
  { value: 'surface', label: 'Surface', description: 'A wave travels over the picture, fast over smooth areas and slow on detail, wrapping round the subject. Photos and video.' },
  { value: 'depth', label: 'Depth', description: 'A shockwave rolls across the picture\'s 3D depth, wrapping over the subject before it crosses depth edges. Photos and video.' },
  { value: 'ring', label: 'Ring', description: 'A plain ring spreads from the press.' },
  { value: 'liquid-glass', label: 'Liquid glass', description: 'A glass ripple runs out from the press, bending the picture under it and catching light on its crest.' },
  { value: 'gold-bloom', label: 'Gold bloom', description: 'Warm gold light blooms from the press and flows outward over the surface\'s depth.' },
  { value: 'ink-drop', label: 'Ink drop', description: 'A drop of ultramarine ink lands where you press, feathers out along the grain and slowly lifts away.' },
  { value: 'silk-sweep', label: 'Silk sweep', description: 'A band of pearl light sweeps out over the surface\'s depth, combed into fine silk threads.' },
  { value: 'glyph-decode', label: 'Glyph decode', description: 'A ring of characters scrambles outward and decodes back into the picture behind its front.' },
  { value: 'none', label: 'Off', description: 'Presses leave the field alone.' },
];

export interface FieldLanternOptions {
  /** Light radius as a fraction of the field height. */
  radius: number;
  /** How far the light lifts characters toward denser glyphs. */
  strength: number;
  /** Seconds the light's tail takes to fade. 0 is no tail. */
  trail: number;
  /** How quickly the light catches the pointer; higher follows more tightly. */
  follow: number;
}
export const DEFAULT_FIELD_LANTERN: FieldLanternOptions = { radius: 0.13, strength: 0.5, trail: 0.45, follow: 12 };
/**
 * Finishing passes, all on the GPU and all off by default. `bloom` lights the ground around bright characters with their own
 * colour (0–2), spread over about `bloomRadius` cells; `scanlines` darkens two thin bands a text row (0–1); `grain` is film
 * grain that changes every frame (0–1); `chroma` splits red and blue toward the edges (0–1); `curvature` bows the picture as
 * a CRT tube does (0–1). From 4.40: `vignette` fades the field toward its edges (0–1); `glitch` slips bands of rows sideways
 * with a colour split, a few times a second (0–1); `dust` scatters specks and hairs of the ink that drift like film dust
 * (0–1); `tint` is a colour laid over the characters (a hex colour such as `#ff6a3d`, '' for none) at `tintAmount` (0–1), by `tintBlend`:
 * `color` keeps each character's lightness and takes the tint's hue, `multiply`, `screen` or `overlay`.
 */
export type FieldTintBlend = 'color' | 'multiply' | 'screen' | 'overlay';
export interface FieldPostOptions {
  bloom: number; bloomRadius: number; scanlines: number; grain: number; chroma: number; curvature: number;
  vignette: number; glitch: number; dust: number; tint: string; tintAmount: number; tintBlend: FieldTintBlend;
}
export const DEFAULT_FIELD_POST: FieldPostOptions = {
  bloom: 0, bloomRadius: 2, scanlines: 0, grain: 0, chroma: 0, curvature: 0, vignette: 0, glitch: 0, dust: 0, tint: '', tintAmount: 0, tintBlend: 'color',
};

/** Matches the studio's Trail hover settings, so a look moves between renderers unchanged. */
export interface FieldTrailOptions {
  /** 0–1. How far the wake folds tone. */
  strength: number;
  /** 0.1–1. Wake width. */
  radius: number;
}
export const DEFAULT_FIELD_TRAIL: FieldTrailOptions = { strength: 0.55, radius: 0.45 };

export interface FieldFluidOptions {
  /** Brush radius as a fraction of the field height. */
  radius: number;
  /** How strongly pointer speed pushes the fluid. */
  force: number;
  /** Velocity decay per second; higher settles faster. */
  dissipation: number;
  /** How far the fluid bends the sampled image, in field heights per unit of velocity. */
  refraction: number;
  /** How much a wake lifts characters toward denser glyphs and the highlight color. */
  glow: number;
  /** Longest side of the simulation grid in cells. */
  resolution: number;
  /** Vorticity: how strongly the wake curls into eddies. 0 is a straight smear. */
  curl: number;
}

export interface GlyphFieldSettings {
  /** Ordered from empty to dense. Any graphemes, including words such as " .:-+ASCIIFY". */
  charset: string;
  /** Cell height in CSS pixels. */
  cellSize: number;
  /** Cell width divided by height. 1 is a square grid. */
  cellAspect: number;
  /**
   * `pixel` (default) snaps each cell to whole device pixels. `fill` fits a whole number of cells of at least `cellSize` to the
   * canvas and stretches them to fill it exactly, as asciify-engine's core renderer lays out a frame, so rows and columns keep their
   * place however fractional the cell; each glyph sits centred in its cell, texel for texel.
   */
  cellFit: 'pixel' | 'fill';
  font: string;
  fontWeight: number;
  /** Glyph height relative to the cell. */
  glyphScale: number;
  /** See `FIELD_MARKS`. Only `glyph` reads the atlas; the others keep the charset for which cells stay empty. */
  mark: FieldMark;
  /** Composable surface finish (`'plain'` transparent Asciify by default, or full-color `'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone'`). */
  surface: FieldSurface;
  /** Largest dot as a fraction of the cell, for `mark: 'dot'`. */
  dotScale: number;
  /**
   * Screen angle in degrees for the line and print marks (`engraving`, `crosshatch`, `woodblock`, `risograph`), turning clockwise
   * as CSS `rotate` does: 0 runs the cuts horizontally, 90 vertically, -45 rising to the right. Default -35, the Studio's.
   */
  markAngle: number;
  /** For `mark: 'inlay'`: the share of lit tiles, 0 to 0.3, that carry a coloured letter, a tinted tile or a white glint, picked afresh a few times a second. Default 0. */
  accents: number;
  /** For `mark: 'inlay'`: how many places, 0 to 4, a dense cell's character may step through the upper charset a few times a second, so tiles flicker through letters rather than band by tone. Default 0. */
  shuffle: number;
  /**
   * `area` (default) averages the source over each cell, so a shape's edge ramps through the charset. `point` reads the source at
   * the cell's centre, so drawn shapes land as whole cells with crisp edges, as tiled art does. `shape` reads each cell in 3 by 5
   * parts and picks, among the characters near its tone, the one whose ink lies where the picture's light does, so strokes and
   * edges follow the picture: best for type, line art and logos. It applies to glyphs read along the ramp, in cells at least 8
   * device pixels tall; elsewhere it samples as `area` does.
   */
  sample: 'area' | 'point' | 'shape';
  /** For `engraving` and `crosshatch`: the distance between lines in cell heights. Default 0.5 (two lines a cell). */
  linePitch: number;
  /** For `engraving` and `crosshatch`: multiplies how thick a line grows with the tone. Default 1. */
  lineWeight: number;
  /** For `engraving` and `crosshatch`: the share of lit cells, 0 to 0.05, that catch a small bright square, twinkling. Default 0. */
  sparkle: number;
  /**
   * With `glyphOrder: 'text'`: `flow` (default) reads the charset as one stream along the rows; `row` sets one word of it a row,
   * repeated with a space between, rows taking the words in turn (up to eight words), as a wall of repeated words.
   */
  textRepeat: 'flow' | 'row';
  /**
   * `tone` (default) picks each cell's glyph by its tone, from empty to dense. `text` reads the charset after its blank in order
   * along each row (each row a few letters on), so a word or phrase stays legible as text-as-art: every letter is there and the tone
   * sets its opacity (with the glyph mark), so the words fade out softly toward the quiet edges. `scatter` gives every cell its own fixed character
   * picked at random from the charset and lets the tone set its opacity instead, so a field of letters (say `a-zA-Z0-9`) glows and
   * fades like a lit terminal rather than changing glyph with the tone. Glyph mark only.
   */
  glyphOrder: 'tone' | 'text' | 'scatter';
  color: FieldColor;
  ink: string;
  /** Color the wake lifts characters toward. 'auto' brightens each character's own color, so the wake never turns white. */
  highlight: string;
  /** Any CSS hex color, or "transparent". */
  background: string;
  brightness: number;
  contrast: number;
  gamma: number;
  invert: boolean;
  /** Stretch the source's tonal range so the whole charset is used. */
  levels: 'auto' | 'none';
  /**
   * Shades between two characters, drawn by mixing them across neighbouring cells in a fixed 4x4 pattern, as print
   * halftones do. 'auto' turns it on for photo and video sources drawn in nine or fewer characters, whose steps are coarse;
   * drawn interface shapes stay crisp, and ramps of ten and more are left as they are. 'coarse' does the same for any
   * source, for a canvas that paints photos. The pattern is locked to the grid, so it never shimmers.
   */
  blend: 'auto' | 'coarse' | 'on' | 'off';
  /** Glyph color saturation in source color mode. */
  saturation: number;
  /**
   * A gradient map in ink colour mode: two to six `#rrggbb` stops the tone runs through, faintest light first, in place of the
   * one `ink`. The `tick` mark draws its wash in the ramp and its ticks a step up it. Empty (default) draws in `ink`.
   */
  ramp: string[];
  /** How far darker tones dim the ink, so same-density glyphs such as words still carry the image. 0 is one flat ink. */
  shade: number;
  /** Opacity of a soft, blurred copy of the source behind the characters. 0 draws characters only. */
  backdrop: number;
  fit: FieldFit;
  /** Crop focus for cover, 0–1 on each axis. */
  focus: { x: number; y: number };
  vignette: number;
  /** Slow ambient sampling drift that keeps a still image alive. 0 is still. */
  drift: number;
  scene: FieldScene;
  /** Size of generated scenes' features; higher is finer. */
  scale: number;
  clear: FieldClearZone | false;
  /** Speed of generated scenes and drift. */
  speed: number;
  /** Which pointer response runs. */
  hover: FieldHover;
  /** Settings for the fluid hover. `false` turns it off. */
  fluid: FieldFluidOptions | false;
  /** Settings for the lantern hover. */
  lantern: FieldLanternOptions;
  /** Settings for the trail hover. */
  trail: FieldTrailOptions;
  /** Finishing passes: bloom, scanlines, grain, chromatic split and CRT curvature. All off by default. */
  post: FieldPostOptions;
  /**
   * Where the pointer response acts: `all` (default) everywhere, `subject` only on the source's subject, `outside` only on
   * the ground around it. The subject is the source's alpha, or for an opaque source on a plain, even ground, its distance
   * from that ground; feathered at the edge. A busy photo and generated scenes have no subject, so every scope acts as `all`.
   */
  scope: HoverScope;
  /**
   * How a press on a photo or video source answers, and what `pulse()` sends. `surface` (default) is a wave that travels over
   * the picture: fast over water, sky and smooth areas, slow on detail, held back by strong edges and the subject's outline so
   * it wraps round the subject. `depth` sends a 3D geodesic depth-plane shockwave computed from our on-device neural depth,
   * surface normals, and subject mask (wrapping over the clicked 3D subject before crossing depth cliffs). `ring` sends the
   * plain ring; `none` leaves presses alone (`pulse()` then sends the ring). Fields without a source keep the ring. The shader
   * taps (`liquid-glass`, `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`) answer on any source or scene; see `FIELD_TAPS`.
   */
  tap: FieldTap;
  /**
   * Enable on-device 3D depth, surface-normal, and subject-mask guidance (`SpatialUNetV2`) for hovers, clicks, and custom
   * `defineFieldEffect` shaders (`depth`, `subject`, `normal`, `depthAt(uv)` in GLSL). Automatically enabled when `tap: 'depth'`
   * or any attached effect sets `depth: true`. Default `false`.
   */
  depth: boolean;
  maxPixelRatio: number;
  /** Stop ambient motion and soften the wake when the visitor prefers reduced motion. */
  respectReducedMotion: boolean;
  /** Explicit deterministic simulation time in seconds. When set (or when `frame` is set), rAF auto-advance is disabled and frames render deterministically. */
  time: number | undefined;
  /** Explicit deterministic frame index (used with `fps` to compute `frame / fps` when `time` is not set). */
  frame: number | undefined;
  /** Frame rate in frames per second used with `frame`. Default `30`. */
  fps: number;
  /** Deterministic seed offset in seconds so independent scenes produce reproducible phase variations. */
  seed: number | undefined;
  /** Allow mounting on software WebGL2 renderers (SwiftShader, llvmpipe, Remotion Lambda). Falls back to global render mode when undefined. */
  allowSoftware: boolean | undefined;
  /** Keep the WebGL drawing buffer intact for `toDataURL()` / frame capture. Automatically `true` in deterministic mode. */
  preserveDrawingBuffer: boolean | undefined;
  /** Measure rendered glyph alpha ink and reorder the ramp monotonically from empty to dense (applies in `glyphOrder: 'tone'`). Default `false`. */
  calibrateCharset: boolean;
}

export const DEFAULT_FIELD_FLUID: FieldFluidOptions = {
  radius: 0.075,
  force: 1,
  dissipation: 1.6,
  refraction: 0.03,
  glow: 0.55,
  resolution: 128,
  curl: 24,
};

export const DEFAULT_FIELD_SETTINGS: GlyphFieldSettings = {
  charset: ' .,:-=+*#%@',
  cellSize: 12,
  cellAspect: 1,
  cellFit: 'pixel',
  font: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  fontWeight: 500,
  glyphScale: 0.8,
  mark: 'glyph',
  surface: 'plain',
  dotScale: 0.9,
  markAngle: -35,
  accents: 0,
  shuffle: 0,
  sample: 'area',
  linePitch: 0.5,
  lineWeight: 1,
  sparkle: 0,
  textRepeat: 'flow',
  glyphOrder: 'tone',
  color: 'ink',
  ink: '#f3ba32',
  highlight: 'auto',
  background: 'transparent',
  brightness: 0,
  contrast: 1,
  gamma: 1,
  invert: false,
  levels: 'auto',
  blend: 'auto',
  saturation: 1.1,
  ramp: [],
  shade: 0.5,
  backdrop: 0,
  fit: 'cover',
  focus: { x: 0.5, y: 0.5 },
  vignette: 0,
  drift: 0,
  scene: 'flow',
  scale: 1,
  clear: false,
  speed: 1,
  hover: 'fluid',
  fluid: DEFAULT_FIELD_FLUID,
  lantern: DEFAULT_FIELD_LANTERN,
  trail: DEFAULT_FIELD_TRAIL,
  post: DEFAULT_FIELD_POST,
  scope: 'all',
  tap: 'surface',
  depth: false,
  maxPixelRatio: 2,
  respectReducedMotion: true,
  time: undefined,
  frame: undefined,
  fps: 30,
  seed: undefined,
  allowSoftware: undefined,
  preserveDrawingBuffer: undefined,
  calibrateCharset: false,
};

export type GlyphFieldInput = Partial<Omit<GlyphFieldSettings, 'charset' | 'fluid' | 'focus' | 'lantern' | 'trail' | 'clear' | 'post' | 'hover' | 'tap'>> & {
  /** Named character set (`'braille'`, `'kanji'`, `'blocks'`, `'dots'`, etc.) or custom ramp string ordered from empty to dense. */
  charset?: CharacterSetName | (string & {});
  /** Built-in hover name, `false` (`'none'`), `true` (default), or a custom hover from `defineHover()`. */
  hover?: FieldHover | boolean | { name: string; subscribe(redraw: () => void): () => void };
  /** Built-in click / tap response, `false` (`'none'`), `true` (default), or a custom click from `defineClick()`. Alias for `tap`. */
  click?: FieldTap | boolean | { name: string; subscribe(redraw: () => void): () => void };
  /** Built-in tap / click response, `false` (`'none'`), `true` (default), or a custom click from `defineClick()`. */
  tap?: FieldTap | boolean | { name: string; subscribe(redraw: () => void): () => void };
  /** Unified parameter overrides for the active hover (built-in or custom). */
  hoverOptions?: Record<string, number | undefined>;
  /** Unified parameter overrides for the active click / tap (built-in or custom). */
  clickOptions?: Record<string, number | undefined>;
  /** Alias for `surface` (`'plain' | 'ascii' | 'hybrid' | 'grain' | 'gradient' | 'bayer' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'`). */
  finish?: FieldSurface;
  post?: Partial<FieldPostOptions>;
  clear?: Partial<FieldClearZone> | false;
  trail?: Partial<FieldTrailOptions>;
  fluid?: Partial<FieldFluidOptions> | boolean;
  lantern?: Partial<FieldLanternOptions>;
  focus?: Partial<GlyphFieldSettings['focus']>;
};

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const hex = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#([\da-f]{3}|[\da-f]{6})$/i.test(value.trim()) ? value.trim().toLowerCase() : fallback;

// Code points that never join a neighbour into one grapheme: Latin, Greek, Cyrillic, punctuation, symbols, box drawing,
// blocks, braille. Charsets made only of them skip the segmenter, whose first use loads ICU data for a few milliseconds.
const SINGLE_CODE_POINTS = /^[\u0020-\u007e\u00a0-\u02ff\u0370-\u0482\u048a-\u052f\u2010-\u20cf\u2100-\u2bff]*$/;
let segmenter: { segment(input: string): Iterable<{ segment: string }> } | null | undefined;
/** Splits a charset into graphemes so emoji, block elements and accented letters each take one cell. */
/**
 * A 24-step charset for photos, video and 3D scenes in a field: printable ASCII ordered by the ink each character measures in a
 * monospace font, evenly spaced from empty to dense. With `glyphScale: 1` it keeps the most of a picture, close up and at a
 * distance (see docs/benchmarks). The default charset stays the calmer one for interface fields.
 */
export const FIELD_PHOTO_CHARSET = ' _.,:;*!/<[j7Jy23A#0DRNB';

/** A charset split into its characters (grapheme clusters, up to 256, without line breaks or tabs). A new array each call. */
export function fieldGlyphs(charset: string): string[] {
  return glyphsOf(charset).slice();
}
// The split, kept for the charsets a page uses: fields read it every frame.
const glyphCache = new Map<string, readonly string[]>();
/** fieldGlyphs without the copy, for reading only. @internal */
export function glyphsOf(charset: string): readonly string[] {
  const known = glyphCache.get(charset);
  if (known) return known;
  const glyphs = splitGlyphs(charset);
  if (glyphCache.size >= 32) glyphCache.delete(glyphCache.keys().next().value!);
  glyphCache.set(charset, glyphs);
  return glyphs;
}
function splitGlyphs(charset: string): string[] {
  if (!SINGLE_CODE_POINTS.test(charset) && segmenter === undefined) {
    const Segmenter = (Intl as { Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => NonNullable<typeof segmenter> }).Segmenter;
    segmenter = Segmenter ? new Segmenter(undefined, { granularity: 'grapheme' }) : null;
  }
  const glyphs = segmenter && !SINGLE_CODE_POINTS.test(charset) ? Array.from(segmenter.segment(charset), part => part.segment) : Array.from(charset);
  return glyphs.filter(glyph => glyph !== '\n' && glyph !== '\r' && glyph !== '\t').slice(0, 256);
}

/** Most of the charset's visible glyphs are full width, so its cells are drawn square. */
export { isWideGlyph };
export function isWideCharset(charset: string) {
  const glyphs = fieldGlyphs(charset).filter(glyph => glyph.trim());
  return glyphs.length > 0 && glyphs.filter(isWideGlyph).length * 2 > glyphs.length;
}

// Full-width glyphs in a tall cell would be squeezed or clipped: glyph and inlay cells for a wide charset are at least square.
const squareCells = (mark: unknown, base: FieldMark, charset: string) => {
  const m = FIELD_MARKS.includes(mark as FieldMark) ? mark : base;
  return (m === 'glyph' || m === 'inlay') && isWideCharset(charset);
};

const rampOf = (value: unknown, fallback: string[]) => {
  if (!Array.isArray(value)) return fallback;
  const stops = value.map(stop => hex(stop, '')).filter(Boolean).slice(0, 6);
  return stops.length >= 2 ? stops : [];
};

/**
 * Maps an optional deterministic seed to a reproducible phase offset in seconds.
 * Returns `0` for `undefined` or `0` so unseeded deterministic renders start cleanly at `t = 0`.
 */
export function seedOffset(seed: number | undefined): number {
  if (typeof seed !== 'number' || !Number.isFinite(seed) || seed === 0) return 0;
  let h = Math.imul(Math.floor(seed * 2654435761) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0x100000000) * 1000;
}

/** Resolves explicit deterministic time in seconds from `time` or `frame / fps`, or `undefined` when free-running. */
export function resolveDeterministicTime(settings: Pick<GlyphFieldSettings, 'time' | 'frame' | 'fps'>): number | undefined {
  if (typeof settings.time === 'number' && Number.isFinite(settings.time)) return settings.time;
  if (typeof settings.frame === 'number' && Number.isFinite(settings.frame)) {
    const fps = typeof settings.fps === 'number' && Number.isFinite(settings.fps) && settings.fps > 0 ? settings.fps : 30;
    return settings.frame / fps;
  }
  return undefined;
}

const NAMED_CHARSET_KEYS = new Set<string>(
  Object.keys(CHARACTER_SETS).flatMap(key => [
    key.toLowerCase(),
    key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(),
  ]),
);

/** Mount options may carry an element-based clear zone; normalizing ignores it, since only a mounted field can measure it. */
type ClearElementLike = { element: unknown } | { nodeType: number } | { rects: unknown };
export function normalizeFieldSettings(input: Omit<GlyphFieldInput, 'clear'> & { clear?: GlyphFieldInput['clear'] | ClearElementLike } = {}, base: GlyphFieldSettings = DEFAULT_FIELD_SETTINGS): GlyphFieldSettings {
  const rawCharset = typeof input.charset === 'string'
    ? (NAMED_CHARSET_KEYS.has(input.charset.toLowerCase()) ? resolveCharset(input.charset) : input.charset)
    : undefined;
  const charset = typeof rawCharset === 'string' && fieldGlyphs(rawCharset).length >= 2 ? rawCharset : base.charset;
  const hOpts = input.hoverOptions;
  const fluidBase = base.fluid || DEFAULT_FIELD_FLUID;
  const fluidInput = input.fluid === undefined ? base.fluid : input.fluid;
  const fluid: FieldFluidOptions | false = fluidInput === false ? false : (() => {
    const next = fluidInput === true || !fluidInput ? fluidBase : { ...fluidBase, ...fluidInput };
    return {
      radius: clamp(next.radius ?? hOpts?.radius, 0.005, 0.5, DEFAULT_FIELD_FLUID.radius),
      force: clamp(next.force ?? hOpts?.force ?? (typeof hOpts?.strength === 'number' ? hOpts.strength : undefined), 0, 8, DEFAULT_FIELD_FLUID.force),
      dissipation: clamp(next.dissipation ?? hOpts?.dissipation, 0.05, 20, DEFAULT_FIELD_FLUID.dissipation),
      refraction: clamp(next.refraction ?? hOpts?.refraction, 0, 0.5, DEFAULT_FIELD_FLUID.refraction),
      glow: clamp(next.glow ?? hOpts?.glow, 0, 2, DEFAULT_FIELD_FLUID.glow),
      resolution: Math.round(clamp(next.resolution ?? hOpts?.resolution, 16, 512, DEFAULT_FIELD_FLUID.resolution)),
      curl: clamp(next.curl ?? hOpts?.curl, 0, 80, DEFAULT_FIELD_FLUID.curl),
    };
  })();
  // Apply `hoverOptions` when explicit `fluid` overrides weren't set on the same keys.
  if (fluid && hOpts) {
    if (typeof hOpts.radius === 'number' && (typeof input.fluid !== 'object' || input.fluid?.radius === undefined)) fluid.radius = clamp(hOpts.radius, 0.005, 0.5, fluid.radius);
    if (typeof hOpts.force === 'number' && (typeof input.fluid !== 'object' || input.fluid?.force === undefined)) fluid.force = clamp(hOpts.force, 0, 8, fluid.force);
    else if (typeof hOpts.strength === 'number' && (typeof input.fluid !== 'object' || input.fluid?.force === undefined)) fluid.force = clamp(hOpts.strength, 0, 8, fluid.force);
    if (typeof hOpts.dissipation === 'number' && (typeof input.fluid !== 'object' || input.fluid?.dissipation === undefined)) fluid.dissipation = clamp(hOpts.dissipation, 0.05, 20, fluid.dissipation);
    if (typeof hOpts.refraction === 'number' && (typeof input.fluid !== 'object' || input.fluid?.refraction === undefined)) fluid.refraction = clamp(hOpts.refraction, 0, 0.5, fluid.refraction);
    if (typeof hOpts.glow === 'number' && (typeof input.fluid !== 'object' || input.fluid?.glow === undefined)) fluid.glow = clamp(hOpts.glow, 0, 2, fluid.glow);
    if (typeof hOpts.resolution === 'number' && (typeof input.fluid !== 'object' || input.fluid?.resolution === undefined)) fluid.resolution = Math.round(clamp(hOpts.resolution, 16, 512, fluid.resolution));
    if (typeof hOpts.curl === 'number' && (typeof input.fluid !== 'object' || input.fluid?.curl === undefined)) fluid.curl = clamp(hOpts.curl, 0, 80, fluid.curl);
  }
  const rawHover = input.hover;
  const resolvedHover: FieldHover = rawHover === false || (rawHover && typeof rawHover === 'object')
    ? 'none'
    : rawHover === true ? base.hover : (FIELD_HOVERS.some(h => h.value === rawHover) ? rawHover as FieldHover : base.hover);
  const rawTap = input.click !== undefined ? input.click : input.tap;
  const resolvedTap: FieldTap = rawTap === false || (rawTap && typeof rawTap === 'object')
    ? 'none'
    : rawTap === true ? base.tap : (FIELD_TAPS.some(t => t.value === rawTap) ? rawTap as FieldTap : base.tap);
  const rawSurface = input.surface ?? input.finish;
  const scene = FIELD_SCENES.includes(input.scene as FieldScene) ? input.scene as FieldScene : base.scene;
  const elementLike = !!input.clear && typeof input.clear === 'object' && ('element' in input.clear || 'nodeType' in input.clear || 'rects' in input.clear);
  const clearInput = input.clear === undefined || elementLike ? base.clear : input.clear as Partial<FieldClearZone> | false;
  const clear: FieldClearZone | false = !clearInput ? false : {
    x: clamp(clearInput.x, -0.5, 1.5, 0.25),
    y: clamp(clearInput.y, -0.5, 1.5, 0.3),
    width: clamp(clearInput.width, 0, 2, 0.5),
    height: clamp(clearInput.height, 0, 2, 0.4),
    feather: clamp(clearInput.feather, 0.005, 1, 0.12),
    shape: clearInput.shape === 'rect' ? 'rect' : 'ellipse',
    pointer: clamp(clearInput.pointer, 0, 1, 0),
  };
  return {
    charset,
    cellSize: clamp(input.cellSize, 1, 96, base.cellSize),
    cellAspect: squareCells(input.mark, base.mark, charset) ? Math.max(1, clamp(input.cellAspect, 0.3, 2, base.cellAspect)) : clamp(input.cellAspect, 0.3, 2, base.cellAspect),
    cellFit: input.cellFit === 'fill' || input.cellFit === 'pixel' ? input.cellFit : base.cellFit,
    font: typeof input.font === 'string' && input.font.trim() ? input.font : base.font,
    fontWeight: Math.round(clamp(input.fontWeight, 100, 900, base.fontWeight)),
    glyphScale: clamp(input.glyphScale, 0.3, 1.6, base.glyphScale),
    mark: FIELD_MARKS.includes(input.mark as FieldMark) ? input.mark as FieldMark : base.mark,
    surface: FIELD_SURFACES.includes(rawSurface as FieldSurface) ? rawSurface as FieldSurface : base.surface,
    dotScale: clamp(input.dotScale, 0.1, 1.4, base.dotScale),
    markAngle: clamp(input.markAngle, -360, 360, base.markAngle),
    accents: clamp(input.accents, 0, 0.3, base.accents),
    shuffle: clamp(input.shuffle, 0, 4, base.shuffle),
    sample: input.sample === 'point' || input.sample === 'area' || input.sample === 'shape' ? input.sample : base.sample,
    linePitch: clamp(input.linePitch, 0.2, 4, base.linePitch),
    lineWeight: clamp(input.lineWeight, 0.2, 3, base.lineWeight),
    sparkle: clamp(input.sparkle, 0, 0.05, base.sparkle),
    textRepeat: input.textRepeat === 'row' || input.textRepeat === 'flow' ? input.textRepeat : base.textRepeat,
    glyphOrder: input.glyphOrder === 'text' || input.glyphOrder === 'tone' || input.glyphOrder === 'scatter' ? input.glyphOrder : base.glyphOrder,
    color: input.color === 'source' || input.color === 'ink' ? input.color : base.color,
    ink: hex(input.ink, base.ink),
    highlight: input.highlight === 'auto' ? 'auto' : hex(input.highlight, base.highlight),
    ramp: rampOf(input.ramp, base.ramp),
    background: input.background === 'transparent' ? 'transparent' : hex(input.background, base.background),
    brightness: clamp(input.brightness, -1, 1, base.brightness),
    contrast: clamp(input.contrast, 0, 4, base.contrast),
    gamma: clamp(input.gamma, 0.2, 5, base.gamma),
    invert: typeof input.invert === 'boolean' ? input.invert : base.invert,
    levels: input.levels === 'none' || input.levels === 'auto' ? input.levels : base.levels,
    blend: input.blend === 'auto' || input.blend === 'coarse' || input.blend === 'on' || input.blend === 'off' ? input.blend : base.blend,
    saturation: clamp(input.saturation, 0, 3, base.saturation),
    shade: clamp(input.shade, 0, 1, base.shade),
    backdrop: clamp(input.backdrop, 0, 1, base.backdrop),
    fit: input.fit === 'contain' || input.fit === 'cover' ? input.fit : base.fit,
    focus: {
      x: clamp(input.focus?.x, 0, 1, base.focus.x),
      y: clamp(input.focus?.y, 0, 1, base.focus.y),
    },
    vignette: clamp(input.vignette, 0, 1, base.vignette),
    drift: clamp(input.drift, 0, 2, base.drift),
    scene,
    scale: clamp(input.scale, 0.2, 6, base.scale),
    clear,
    speed: clamp(input.speed, 0, 5, base.speed),
    hover: resolvedHover,
    fluid,
    lantern: {
      radius: clamp(input.lantern?.radius ?? hOpts?.radius, 0.02, 0.6, base.lantern.radius),
      strength: clamp(input.lantern?.strength ?? hOpts?.strength, 0, 1.5, base.lantern.strength),
      trail: clamp(input.lantern?.trail ?? hOpts?.trail, 0, 3, base.lantern.trail),
      follow: clamp(input.lantern?.follow ?? hOpts?.follow, 1, 60, base.lantern.follow),
    },
    trail: {
      strength: clamp(input.trail?.strength ?? hOpts?.strength, 0, 1, base.trail.strength),
      radius: clamp(input.trail?.radius ?? hOpts?.radius, 0.1, 1, base.trail.radius),
    },
    post: {
      bloom: clamp(input.post?.bloom, 0, 2, base.post.bloom),
      bloomRadius: clamp(input.post?.bloomRadius, 0.5, 8, base.post.bloomRadius),
      scanlines: clamp(input.post?.scanlines, 0, 1, base.post.scanlines),
      grain: clamp(input.post?.grain, 0, 1, base.post.grain),
      chroma: clamp(input.post?.chroma, 0, 1, base.post.chroma),
      curvature: clamp(input.post?.curvature, 0, 1, base.post.curvature),
      vignette: clamp(input.post?.vignette, 0, 1, base.post.vignette),
      glitch: clamp(input.post?.glitch, 0, 1, base.post.glitch),
      dust: clamp(input.post?.dust, 0, 1, base.post.dust),
      tint: typeof input.post?.tint === 'string' ? input.post.tint.trim() : base.post.tint,
      tintAmount: clamp(input.post?.tintAmount, 0, 1, base.post.tintAmount),
      tintBlend: input.post?.tintBlend === 'multiply' || input.post?.tintBlend === 'screen' || input.post?.tintBlend === 'overlay' || input.post?.tintBlend === 'color' ? input.post.tintBlend : base.post.tintBlend,
    },
    scope: input.scope === undefined ? base.scope : normalizeHoverScope(input.scope),
    tap: resolvedTap,
    depth: typeof input.depth === 'boolean' ? input.depth : base.depth,
    maxPixelRatio: clamp(input.maxPixelRatio, 0.5, 4, base.maxPixelRatio),
    respectReducedMotion: typeof input.respectReducedMotion === 'boolean' ? input.respectReducedMotion : base.respectReducedMotion,
    time: 'time' in input
      ? (typeof input.time === 'number' && Number.isFinite(input.time) ? input.time : input.time === undefined ? undefined : base.time)
      : ('frame' in input && typeof input.frame === 'number' && Number.isFinite(input.frame) ? undefined : base.time),
    frame: 'frame' in input
      ? (typeof input.frame === 'number' && Number.isFinite(input.frame) ? input.frame : input.frame === undefined ? undefined : base.frame)
      : ('time' in input && typeof input.time === 'number' && Number.isFinite(input.time) ? undefined : base.frame),
    fps: clamp(input.fps, 1, 240, base.fps),
    seed: 'seed' in input
      ? (typeof input.seed === 'number' && Number.isFinite(input.seed) ? input.seed : input.seed === undefined ? undefined : base.seed)
      : base.seed,
    allowSoftware: 'allowSoftware' in input
      ? (typeof input.allowSoftware === 'boolean' ? input.allowSoftware : undefined)
      : base.allowSoftware,
    preserveDrawingBuffer: 'preserveDrawingBuffer' in input
      ? (typeof input.preserveDrawingBuffer === 'boolean' ? input.preserveDrawingBuffer : undefined)
      : base.preserveDrawingBuffer,
    calibrateCharset: typeof input.calibrateCharset === 'boolean' ? input.calibrateCharset : base.calibrateCharset,
  };
}

/** Maps field UV (0–1, top left) to source UV as `source = uv * scale + offset`. */
export function fieldSourceRect(fieldWidth: number, fieldHeight: number, sourceWidth: number, sourceHeight: number, fit: FieldFit, focus = { x: 0.5, y: 0.5 }) {
  if (!(fieldWidth > 0 && fieldHeight > 0 && sourceWidth > 0 && sourceHeight > 0)) return { scale: [1, 1] as [number, number], offset: [0, 0] as [number, number] };
  const field = fieldWidth / fieldHeight, source = sourceWidth / sourceHeight;
  const wider = source > field;
  const scale: [number, number] = fit === 'cover'
    ? (wider ? [field / source, 1] : [1, source / field])
    : (wider ? [1, source / field] : [field / source, 1]);
  const offset: [number, number] = fit === 'cover'
    ? [(1 - scale[0]) * focus.x, (1 - scale[1]) * focus.y]
    : [(1 - scale[0]) * 0.5, (1 - scale[1]) * 0.5];
  return { scale, offset };
}

/**
 * The share of an image's resolution worth uploading to a field `width` × `height` device pixels with `cellHeight`-pixel
 * cells: at least `texelsPerCell` source texels per cell, in halving steps so the texture's mip levels sit on the
 * original's and the sampled cells stay the same. 1 keeps the image as it is, as does an unknown field size.
 */
export function fieldSourceScale(naturalWidth: number, naturalHeight: number, width: number, height: number, cellHeight: number, fit: FieldFit, texelsPerCell = 8) {
  if (!(width >= 16 && height >= 16 && naturalWidth > 0 && naturalHeight > 0 && cellHeight > 0)) return 1;
  const density = fit === 'cover' ? Math.min(naturalWidth / width, naturalHeight / height) : Math.max(naturalWidth / width, naturalHeight / height);
  const needed = texelsPerCell / cellHeight / density;
  return needed > 0.5 ? 1 : 2 ** -Math.floor(Math.log2(1 / needed));
}

/** The grid pitch in device pixels: the atlas cell for `pixel`, or a whole number of cells stretched across the canvas for `fill`. */
export function fieldCellPitch(cellFit: 'pixel' | 'fill', cellSize: number, cellAspect: number, pixelRatio: number, width: number, height: number, cell: { width: number; height: number }): [number, number] {
  if (cellFit !== 'fill' || !(width > 0 && height > 0)) return [cell.width, cell.height];
  const h = cellSize * pixelRatio, w = h * cellAspect;
  return [width / Math.max(1, Math.floor(width / w + 1e-6)), height / Math.max(1, Math.floor(height / h + 1e-6))];
}

/** Device-pixel cell and atlas layout. Cells are whole pixels so glyphs are sampled texel for texel. */
export function fieldCellLayout(cellSize: number, cellAspect: number, pixelRatio: number, glyphCount: number) {
  const height = Math.max(2, Math.round(cellSize * pixelRatio));
  const width = Math.max(2, Math.round(height * cellAspect));
  const columns = Math.min(16, Math.max(1, glyphCount));
  const rows = Math.ceil(glyphCount / columns);
  return { width, height, columns, rows, atlasWidth: columns * width, atlasHeight: rows * height };
}

export function parseFieldColor(color: string): [number, number, number] {
  const value = color.replace('#', '');
  const full = value.length === 3 ? value.split('').map(part => part + part).join('') : value;
  const number = Number.parseInt(full, 16);
  return Number.isFinite(number) && full.length === 6
    ? [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255]
    : [0, 0, 0];
}

/** 2nd and 98th luminance percentiles of RGBA pixels, used to stretch a source across the charset. */
export function fieldLevels(pixels: Uint8ClampedArray | Uint8Array): [number, number] {
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 8) continue;
    histogram[Math.round(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2])]++;
    count++;
  }
  if (!count) return [0, 1];
  const at = (fraction: number) => {
    let seen = 0;
    for (let value = 0; value < 256; value++) {
      seen += histogram[value];
      if (seen >= count * fraction) return value / 255;
    }
    return 1;
  };
  const low = at(0.02), high = at(0.98);
  return high - low < 0.08 ? [0, 1] : [low, high];
}

/** The hover that actually runs: fluid needs its settings, and anything is off without a pointer response. */
export const activeFieldHover = (settings: GlyphFieldSettings): FieldHover =>
  settings.hover === 'fluid' && !settings.fluid ? 'none' : settings.hover;

/** The clear zone around an element, in field fractions; `padding` is CSS pixels added on every side. */
export function fieldClearFromRects(field: { left: number; top: number; width: number; height: number }, element: { left: number; top: number; width: number; height: number }, padding = 24, feather = 0.12, shape: FieldClearZone['shape'] = 'ellipse'): FieldClearZone | false {
  if (!(field.width > 0 && field.height > 0)) return false;
  return {
    x: (element.left - padding - field.left) / field.width,
    y: (element.top - padding - field.top) / field.height,
    width: (element.width + padding * 2) / field.width,
    height: (element.height + padding * 2) / field.height,
    feather, shape,
  };
}

/** Each word of a charset (runs of non-blank glyphs) as [first glyph index, length], up to eight, for `textRepeat: 'row'`. */
export function fieldWords(charset: string): number[] {
  const glyphs = fieldGlyphs(charset), out: number[] = [];
  for (let i = 0; i < glyphs.length && out.length < 16;) {
    if (!glyphs[i].trim()) { i++; continue; }
    const start = i;
    while (i < glyphs.length && glyphs[i].trim()) i++;
    out.push(start, i - start);
  }
  return out;
}

export interface FieldRect { left: number; top: number; width: number; height: number }

/** Mask texels per CSS pixel for a text-shaped clear map, capped so the long side stays at most `max` texels. */
export function fieldClearGrid(width: number, height: number, max = 256): [number, number] {
  const k = Math.min(1 / 6, max / Math.max(1, width, height));
  return [Math.max(2, Math.round(width * k)), Math.max(2, Math.round(height * k))];
}

/**
 * A soft keep-clear map from content rects (CSS px, the same space as `box`), `cols × rows` bytes, bottom row first like the
 * field's uv. Each rect, grown by `padding`, is fully quiet; outside it the quiet falls off over about `softness` pixels
 * (three box blurs, close to a Gaussian), so lines a little apart run together and the gaps between blocks stay open.
 */
export function rasterClearMap(rects: readonly FieldRect[], box: FieldRect, cols: number, rows: number, padding = 8, softness = 28, out = new Uint8Array(cols * rows)): Uint8Array {
  const n = cols * rows;
  if (out.length !== n) out = new Uint8Array(n);
  out.fill(0);
  if (!(box.width > 0 && box.height > 0) || !rects.length) return out;
  const sx = cols / box.width, sy = rows / box.height;
  const radius = Math.max(0, Math.round(softness / 2.56 * sx));
  const grow = padding + softness * 0.5;
  for (const rect of rects) {
    if (!(rect.width > 0 && rect.height > 0)) continue;
    const x0 = Math.max(0, Math.round((rect.left - grow - box.left) * sx)), x1 = Math.min(cols, Math.round((rect.left + rect.width + grow - box.left) * sx));
    const y0 = Math.max(0, Math.round((rect.top - grow - box.top) * sy)), y1 = Math.min(rows, Math.round((rect.top + rect.height + grow - box.top) * sy));
    for (let y = y0; y < y1; y++) out.fill(255, (rows - 1 - y) * cols + x0, (rows - 1 - y) * cols + Math.max(x0, x1));
  }
  if (!radius) return out;
  const line = new Float32Array(Math.max(cols, rows)), sum = new Float32Array(Math.max(cols, rows) + 1);
  const blur = (count: number, stride: number, start: number) => {
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < count; i++) line[i] = out[start + i * stride];
      sum[0] = 0;
      for (let i = 0; i < count; i++) sum[i + 1] = sum[i] + line[i];
      for (let i = 0; i < count; i++) {
        const a = Math.max(0, i - radius), b = Math.min(count, i + radius + 1);
        out[start + i * stride] = Math.round((sum[b] - sum[a]) / (b - a));
      }
    }
  };
  for (let y = 0; y < rows; y++) blur(cols, 1, y * cols);
  for (let x = 0; x < cols; x++) blur(rows, cols, x);
  return out;
}
