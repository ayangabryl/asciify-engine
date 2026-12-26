import { FIELD_VERTEX, fieldCellShader, fieldCompositeShader, fieldFluidShader, hasSurfaceShaders, registerSurfaceShaders, sceneId } from './field-shaders';
import { MAX_FIELD_EFFECTS, MAX_FX_TAPS, applyEffectOverrides, effectUniforms, isFieldEffect, type FieldEffect } from './field-effects';
import type { ClickOptions, HoverOptions } from './custom-interactions';
import { isShaderHover, isShaderTap } from './pointer-looks';
import { createStableFluid, type FieldProgram, type StableFluid } from './field-fluid';
import { createMipReader } from './field-readback';
import { createFieldMeasure, forgetFieldMeasure, type FieldMeasure } from './field-measure';
import {
  ambientFactor, cancelFieldFrame, coveredByModal, whenUncovered, fieldContext, getRenderMode, markShared, observeSize, observeView, requestFieldFrame, setRenderMode, watchDialogClose, watchFonts, watchMotionPreference, watchPointer, watchVisibility,
  type FieldClient, type PointerClient, type RenderModeConfig, type SharedAtlas,
} from './field-gl';
export { getRenderMode, setRenderMode, type RenderModeConfig };
import { FrameScale, trackGlState } from './field-gl';
import { WIDE_FONT, isWideGlyph } from '../studio/characters';
import { InkTrail } from '../surface/ink-trail';
import { buildHoverGuide, type HoverGuide } from '../surface/hover-guide';
import type { PhotoCues } from '../surface/photo-cues';

type LookEffectsMod = typeof import('./look-effects');
let cachedLookEffects: LookEffectsMod | null = null;
let loadingLookEffects: Promise<LookEffectsMod | null> | null = null;
let lookEffectsSettled = false;
const lookEffectsWaiters = new Set<() => void>();
function loadLookEffects(onReady?: () => void): LookEffectsMod | null {
  if (cachedLookEffects) return cachedLookEffects;
  if (lookEffectsSettled) return null;
  if (onReady) lookEffectsWaiters.add(onReady);
  if (!loadingLookEffects) {
    loadingLookEffects = import('./look-effects').then(m => {
      cachedLookEffects = m;
      lookEffectsSettled = true;
      for (const cb of lookEffectsWaiters) cb();
      lookEffectsWaiters.clear();
      return m;
    }, () => {
      lookEffectsSettled = true;
      for (const cb of lookEffectsWaiters) cb();
      lookEffectsWaiters.clear();
      return null;
    });
  }
  return null;
}

let loadingSurfaceShaders: Promise<boolean> | null = null;
let surfaceShadersSettled = false;
const surfaceShaderWaiters = new Set<() => void>();
function ensureSurfaceShaders(onReady?: () => void): boolean {
  if (hasSurfaceShaders()) return true;
  if (surfaceShadersSettled) return false;
  if (onReady) surfaceShaderWaiters.add(onReady);
  if (!loadingSurfaceShaders) {
    loadingSurfaceShaders = import('./field-surface-shaders').then(m => {
      registerSurfaceShaders(m.FIELD_SURFACE_DECLS, m.FIELD_SURFACE_BODY);
      surfaceShadersSettled = true;
      for (const cb of surfaceShaderWaiters) cb();
      surfaceShaderWaiters.clear();
      return true;
    }, () => {
      surfaceShadersSettled = true;
      for (const cb of surfaceShaderWaiters) cb();
      surfaceShaderWaiters.clear();
      return false;
    });
  }
  return false;
}

/**
 * Eagerly preloads both lazy GPU shader chunks (`field-surface-shaders` for surface finishes and `look-effects`
 * for shader hovers/clicks) so Remotion, Playwright, and Frame-0 captures link and paint synchronously on Frame 0.
 */
export async function preloadFieldShaders(): Promise<void> {
  loadLookEffects();
  ensureSurfaceShaders();
  await Promise.all([
    loadingLookEffects ?? Promise.resolve(null),
    loadingSurfaceShaders ?? Promise.resolve(true),
  ]);
}

type BuildPhotoCuesFn = typeof import('../surface/photo-cues')['buildPhotoCues'];
let cachedBuildPhotoCues: BuildPhotoCuesFn | null = null;
let loadingPhotoCues: Promise<BuildPhotoCuesFn | null> | null = null;
const photoCuesWaiters = new Set<() => void>();
function loadPhotoCues(onReady?: () => void): BuildPhotoCuesFn | null {
  if (cachedBuildPhotoCues) return cachedBuildPhotoCues;
  if (onReady) photoCuesWaiters.add(onReady);
  if (!loadingPhotoCues) {
    loadingPhotoCues = import('../surface/photo-cues').then(m => {
      cachedBuildPhotoCues = m.buildPhotoCues;
      for (const cb of photoCuesWaiters) cb();
      photoCuesWaiters.clear();
      return cachedBuildPhotoCues;
    }, () => { photoCuesWaiters.clear(); return null; });
  }
  return null;
}

type SpatialInferFn = typeof import('../kit/spatial-infer')['inferSpatialField'];
let cachedSpatialInfer: SpatialInferFn | null = null;
let loadingSpatialInfer: Promise<SpatialInferFn | null> | null = null;
const spatialWaiters = new Set<() => void>();
function loadSpatialInfer(onReady?: () => void): SpatialInferFn | null {
  if (cachedSpatialInfer) return cachedSpatialInfer;
  if (onReady) spatialWaiters.add(onReady);
  if (!loadingSpatialInfer) {
    loadingSpatialInfer = import('../kit/spatial-infer').then(m => {
      cachedSpatialInfer = m.inferSpatialField;
      for (const cb of spatialWaiters) cb();
      spatialWaiters.clear();
      return cachedSpatialInfer;
    }, () => {
      spatialWaiters.clear();
      return null;
    });
  }
  return null;
}
import { SurfaceTap, photoMedium, shadePhotoTaps } from '../surface/surface-tap';
import {
  FIELD_MARKS, FIELD_SURFACES, activeFieldHover, fieldWords, fieldCellLayout, fieldCellPitch, fieldClearFromRects, fieldGlyphs, fieldLevels, glyphsOf, fieldSourceRect, fieldSourceScale, normalizeFieldSettings, parseFieldColor, fieldClearGrid, rasterClearMap, resolveDeterministicTime, seedOffset,
  type FieldRect, type GlyphFieldInput, type GlyphFieldSettings,
} from './field-model';

/** Set once a page refuses to fetch an <img>'s own file again (its connect-src, say), so it is never asked twice. */
let refetchBlocked = false;

export type FieldSource = string | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap;

/** Payload passed to `onClick` on `mountGlyphField()` and `background()`. */
export interface FieldClickEvent {
  /** Click X in CSS pixels relative to the field canvas. */
  x: number;
  /** Click Y in CSS pixels relative to the field canvas. */
  y: number;
  /** Normalized click X in `[0..1]`, left to right. */
  uvX: number;
  /** Normalized click Y in `[0..1]`, top to bottom. */
  uvY: number;
  /** Underlying DOM pointer event. */
  event: PointerEvent;
}

/** Payload passed to `onHover` on `mountGlyphField()` and `background()`. */
export interface FieldHoverEvent {
  /** Pointer X in CSS pixels relative to the field canvas (NaN when inactive). */
  x: number;
  /** Pointer Y in CSS pixels relative to the field canvas (NaN when inactive). */
  y: number;
  /** Normalized pointer X in `[0..1]` (-1 when inactive). */
  uvX: number;
  /** Normalized pointer Y in `[0..1]` (-1 when inactive). */
  uvY: number;
  /** True while the pointer is over the field, false once it leaves. */
  active: boolean;
}

export interface GlyphFieldOptions extends Omit<GlyphFieldInput, 'clear'> {
  /**
   * Keep the field quiet around content: an element (followed through layout changes), an element with
   * `padding` (CSS px), `feather` (fraction of the shorter side) and `shape`, a zone in field fractions, or `false`.
   */
  clear?: GlyphFieldInput['clear'] | HTMLElement | FieldClearElement | FieldClearRects;
  /** Image or video URL, or a decoded element. Without one, `scene` draws generated motion. */
  source?: FieldSource | null;
  /** Where pointer movement is read. Defaults to the window, so overlaid text never blocks the wake. */
  interactionTarget?: HTMLElement | Window | null;
  /** Accessible name for the canvas. */
  label?: string;
  onError?: (error: Error) => void;
  /** Called whenever a visitor clicks the field (ignoring interactive child controls like buttons and links). */
  onClick?: (info: FieldClickEvent) => void;
  /** Called as the pointer moves across or leaves the field. */
  onHover?: (info: FieldHoverEvent) => void;
  /** Unified tuning parameters for the active hover (built-in or custom `defineHover`). */
  hoverOptions?: HoverOptions;
  /** Unified tuning parameters for the active click / tap (built-in or custom `defineClick`). */
  clickOptions?: ClickOptions;
  /**
   * Custom effects from `defineFieldEffect`, run in order on every cell after the field's own hovers (up to four, counting a
   * shader `hover` or `tap` such as `'gold-burnish'` or `'ink-drop'`, which run as effects ahead of these). An effect
   * that fails to compile is reported through `onError` and the field draws without effects.
   */
  effects?: readonly FieldEffect[];
  /**
   * The source changes every frame: a canvas a 3D scene or an app draws into. The field uploads it each frame it draws, at the
   * display's refresh rate, and measures its levels a few times a second rather than every frame. Call `redraw()` right after
   * the source renders to show that exact frame (a WebGL canvas without `preserveDrawingBuffer` is only readable then).
   */
  live?: boolean;
  /**
   * The WebGL context the field draws with. `'shared'`: the page's one context, which every field on the page shares (each
   * frame is copied to this canvas). `'own'`: a context of this canvas's own, drawn to directly. `'auto'` (default): its own
   * for a field of about 720p or more in device pixels when the page has fewer than two such fields, so a hero or full-page
   * background draws with no copy; the shared one for everything else, so a page of many fields holds one context.
   */
  context?: 'auto' | 'shared' | 'own';
  /**
   * Draw in a worker: the canvas hands its drawing to the worker, which uploads the source's frames, matches the characters,
   * runs the hover and draws, so the page's main thread only passes frames, the pointer and layout along (see
   * field-offscreen.ts). For a hero or a playing video. `redraw()` then draws in the worker's next frame rather than in the
   * caller's task. Custom effects, a clear zone that follows an element or reads rects from a function, and an interaction
   * target other than the window keep the field on the page, as does a browser without OffscreenCanvas WebGL2.
   */
  worker?: boolean;
}

export interface FieldClearElement { element: HTMLElement; padding?: number; feather?: number; shape?: 'ellipse' | 'rect'; pointer?: number }

/**
 * A text-shaped clear map: the field quiets right behind these rects (viewport CSS px, such as text line boxes from
 * `Range.getClientRects()`) and keeps flowing round and between them. A function is read once per drawn frame (and the field
 * wakes on scroll), so return the same array while nothing moved; a new array with the same numbers costs a compare.
 */
export interface FieldClearRects {
  rects: readonly FieldRect[] | (() => readonly FieldRect[]);
  /** CSS px kept fully quiet round each rect. Default 8. */
  padding?: number;
  /** CSS px the quiet falls off over. Default 28. */
  softness?: number;
  /** How much of the field goes, 0–1, right behind the rects. Default 0.85. */
  strength?: number;
  /** How far the field bends away from the rects at their edges, 0–1. Default 0.5. */
  bend?: number;
}

export interface GlyphField {
  readonly canvas: HTMLCanvasElement;
  /** Resolves once the first frame with the current source has been drawn. */
  readonly ready: Promise<void>;
  /** Merges settings; only the parts that changed are rebuilt. */
  update(options: GlyphFieldOptions): void;
  setSource(source: FieldSource | null): Promise<void>;
  /** Moves the wake programmatically, in CSS pixels relative to the canvas. `null` lifts the pointer. */
  pointer(x: number | null, y?: number): void;
  /**
   * Draws the current frame now, so the canvas can be read with drawImage in the same task. Before `ready`, while the shaders
   * are still compiling in parallel, it leaves the first frame to the field's own loop rather than block on the compiler.
   */
  redraw(): void;
  /**
   * Sends a ring through the field, for interface events such as a save or a message.
   * `x` and `y` are CSS pixels relative to the canvas, or pass an element to start from its centre. Ignored under reduced motion.
   */
  pulse(options?: { x?: number; y?: number; element?: Element; strength?: number }): void;
  play(): void;
  /** Alias for `play()`: resumes automatic rAF playback after `pause()` or deterministic `seek()`. */
  resume(): void;
  pause(): void;
  /** Jumps directly to `seconds`, pauses auto-advance rAF, drives `uClock` from `seconds`, and synchronously renders the exact frame. */
  seek(seconds: number): void;
  /** Synchronously paints the exact frame at `seconds` (or the current deterministic/simulation time if omitted). */
  renderFrame(seconds?: number): void;
  /** Synchronously paints the exact frame at `seconds` (alias for `renderFrame(seconds)`). */
  renderFrameAt?(seconds: number): void;
  /** Synchronously paints deterministic frame index `frame` at `fps` (defaults to current `settings.fps` or `30`). */
  renderFrameIndex?(frame: number, fps?: number): void;
  resize(): void;
  destroy(): void;
  readonly settings: GlyphFieldSettings;
}

// Shape sampling: GPU-optimized contrast-preserving tone/shape trade-off, window, and edge gate.
const SHAPE_TONE = 6, SHAPE_WINDOW = 4, SHAPE_GATE = 0.08;
const VIDEO = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
type Program = FieldProgram & { fragment: WebGLShader };
type Bitmapish = { width: number; height: number; close(): void };

let tier: 'gpu' | 'software' | 'none' | undefined;
// Ambient motion (a drift, a scene, a playing video's redraws) is slow: 60 frames a second, 30 on a low-end device or
// with Save-Data, whatever the screen's refresh rate. The wake, lantern, trail and pulses still draw every frame.
const ambientInterval = () => {
  const nav = typeof navigator === 'undefined' ? undefined : navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const low = !!nav && ((nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2) || (!!nav.deviceMemory && nav.deviceMemory <= 2) || !!nav.connection?.saveData);
  return 1000 / (low ? 30 : 60) - 2;
};
// Backing pixels per field are capped near one 4K screen: past that, a full-bleed field on a 5K or 6K display draws the
// same cells at a lower pixel ratio instead of shading tens of millions of pixels a frame.
const MAX_BACKING_PIXELS = 3840 * 2160;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
/** 'gpu', 'software' (WebGL2 emulated on the CPU, such as SwiftShader or llvmpipe) or 'none'. Probed once per page. */
export function glyphFieldTier(): 'gpu' | 'software' | 'none' {
  if (tier) return tier;
  if (typeof document === 'undefined' || typeof (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext === 'undefined') return (tier = 'none');
  try {
    // The page's shared context answers without creating (and throwing away) one of its own.
    const shared = fieldContext();
    if (shared) return (tier = SOFTWARE.test(shared.renderer) ? 'software' : 'gpu');
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return (tier = 'none');
    const info = probe.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER) ?? '');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return (tier = SOFTWARE.test(renderer) ? 'software' : 'gpu');
  } catch {
    return (tier = 'none');
  }
}

/* ---------------- Uniforms sent only when they change ---------------- */
// The values each uniform location was last given. A location belongs to one program, so this stays right however many fields
// draw with that program (a field whose value differs sends it), and a rebuilt program brings new locations.
type Loc = WebGLUniformLocation | null | undefined;
const sent = new WeakMap<WebGLUniformLocation, Float64Array>();
function changed(loc: WebGLUniformLocation, values: ArrayLike<number>) {
  let last = sent.get(loc);
  if (!last || last.length !== values.length) { sent.set(loc, last = new Float64Array(values.length).fill(NaN)); }
  let differs = false;
  for (let i = 0; i < values.length; i++) if (last[i] !== values[i]) { differs = true; last[i] = values[i]; }
  return differs;
}
const scratch = [new Float64Array(1), new Float64Array(2), new Float64Array(3), new Float64Array(4)];
const pack = (a: number, b?: number, c?: number, d?: number) => {
  const n = d !== undefined ? 4 : c !== undefined ? 3 : b !== undefined ? 2 : 1, out = scratch[n - 1];
  out[0] = a; if (n > 1) out[1] = b!; if (n > 2) out[2] = c!; if (n > 3) out[3] = d!;
  return out;
};
const u1f = (gl: WebGL2RenderingContext, loc: Loc, x: number) => { if (loc && changed(loc, pack(x))) gl.uniform1f(loc, x); };
const u1i = (gl: WebGL2RenderingContext, loc: Loc, x: number) => { if (loc && changed(loc, pack(x))) gl.uniform1i(loc, x); };
const u2f = (gl: WebGL2RenderingContext, loc: Loc, a: number, b: number) => { if (loc && changed(loc, pack(a, b))) gl.uniform2f(loc, a, b); };
const u3f = (gl: WebGL2RenderingContext, loc: Loc, a: number, b: number, c: number) => { if (loc && changed(loc, pack(a, b, c))) gl.uniform3f(loc, a, b, c); };
const u4f = (gl: WebGL2RenderingContext, loc: Loc, a: number, b: number, c: number, d: number) => { if (loc && changed(loc, pack(a, b, c, d))) gl.uniform4f(loc, a, b, c, d); };
const u2fv = (gl: WebGL2RenderingContext, loc: Loc, v: Float32List) => { if (loc && changed(loc, v)) gl.uniform2fv(loc, v); };
const u3fv = (gl: WebGL2RenderingContext, loc: Loc, v: Float32List) => { if (loc && changed(loc, v)) gl.uniform3fv(loc, v); };
const u4fv = (gl: WebGL2RenderingContext, loc: Loc, v: Float32List) => { if (loc && changed(loc, v)) gl.uniform4fv(loc, v); };

type CellLayout = ReturnType<typeof fieldCellLayout>;
/** Fields drawing with a context of their own; 'auto' gives one to at most OWN_CONTEXTS of them at a time. */
let ownContexts = 0;
const OWN_CONTEXTS = 2, OWN_PIXELS = 1280 * 720;
const OWN_ATTRIBUTES: WebGLContextAttributes = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' };
// 16-byte 4x4 Bayer fallback matrix tiled to 128x128 at runtime so `blue-noise` never binds `sourceTexture` on frame 0.
const BAYER4_FALLBACK = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
let cachedBlueNoiseFallback: { size: number; data: Uint8Array } | null = null;
function getBlueNoiseFallback(): { size: number; data: Uint8Array } {
  if (cachedBlueNoiseFallback) return cachedBlueNoiseFallback;
  const size = 128;
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    const row = (y & 3) << 2;
    const base = y * size;
    for (let x = 0; x < size; x++) {
      data[base + x] = Math.round(((BAYER4_FALLBACK[row | (x & 3)] + 0.5) / 16) * 255);
    }
  }
  return (cachedBlueNoiseFallback = { size, data });
}
const atlasFont = (settings: GlyphFieldSettings, layout: CellLayout) => `${settings.fontWeight} ${Math.max(1, layout.height * settings.glyphScale)}px ${settings.font}`;
const atlasKeyOf = (settings: GlyphFieldSettings, layout: CellLayout) => `${glyphsOf(settings.charset).join('')}\u0000${atlasFont(settings, layout)}\u0000${layout.width}x${layout.height}x${layout.columns}\u0000${settings.calibrateCharset && settings.glyphOrder === 'tone' ? 1 : 0}`;

/**
 * Reorders `glyphs` monotonically by measured alpha `inks` (ascending), pinning a leading whitespace glyph at index 0
 * so empty cells remain blank and breaking ties by original order.
 */
export function calibrateGlyphOrder(glyphs: readonly string[], inks: readonly number[]): string[] {
  if (glyphs.length <= 2 || inks.length !== glyphs.length) return glyphs.slice();
  let anyInk = false;
  for (let i = 0; i < inks.length; i++) if (inks[i] > 0) { anyInk = true; break; }
  if (!anyInk) return glyphs.slice();
  const pinLeadingBlank = !glyphs[0].trim();
  const start = pinLeadingBlank ? 1 : 0;
  const tail = glyphs.slice(start).map((glyph, offset) => ({ glyph, ink: inks[start + offset] ?? 0, index: offset }));
  tail.sort((a, b) => (a.ink !== b.ink ? a.ink - b.ink : a.index - b.index));
  return pinLeadingBlank ? [glyphs[0], ...tail.map(item => item.glyph)] : tail.map(item => item.glyph);
}
/** A field's pixel ratio for a canvas of this CSS size: the display's, capped by the field and the backing-pixel limit, then the page's render scale. */
function fieldPixelRatio(settings: GlyphFieldSettings, width: number, height: number, scale: number) {
  const full = Math.min(globalThis.devicePixelRatio || 1, settings.maxPixelRatio, Math.sqrt(MAX_BACKING_PIXELS / Math.max(1, width * height)));
  // A GPU that falls behind draws fewer pixels per cell first, down to one per CSS pixel, before any frame is given up.
  return scale < 1 && full > 1 ? Math.max(1, full * scale) : full;
}
/**
 * Where a field gets its glyph atlas and glyph shapes. On a page it paints them itself; a field in a worker, which cannot see
 * the page's web fonts, has its page paint them (field-worker.ts). @internal
 */
export const fieldGlyphPainter: {
  atlas: (settings: GlyphFieldSettings, layout: CellLayout, shared: boolean) => { image: TexImageSource; final: boolean };
  shapes: (settings: GlyphFieldSettings) => Uint8Array;
  blueNoise: (onReady?: () => void) => { size: number; data: Uint8Array } | null;
} = { atlas: (settings, layout, shared) => paintGlyphAtlas(settings, layout, shared), shapes: settings => measureGlyphShapes(settings), blueNoise: () => null };
/** The key an atlas is known by: its glyphs, font and cell size. @internal */
export const fieldAtlasKey = (settings: GlyphFieldSettings, layout: CellLayout) => atlasKeyOf(settings, layout);

/** Paints the glyph atlas: one cell per glyph, white on transparent. `final` is false while the font is still loading. @internal */
export function paintGlyphAtlas(settings: GlyphFieldSettings, layout: CellLayout, shared: boolean) {
  const glyphs = fieldGlyphs(settings.charset);
  const paint = document.createElement('canvas');
  paint.width = layout.atlasWidth; paint.height = layout.atlasHeight;
  const context = paint.getContext('2d')!;
  context.fillStyle = '#fff';
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  const font = atlasFont(settings, layout), size = Math.max(1, layout.height * settings.glyphScale);
  const wideFont = `${settings.fontWeight} ${size}px ${WIDE_FONT}, ${settings.font}`;
  context.font = font;
  const capital = context.measureText('M');
  const ascent = capital.actualBoundingBoxAscent || layout.height * settings.glyphScale * 0.7;
  const descent = capital.actualBoundingBoxDescent || 0;
  const baseline = (layout.height + ascent - descent) / 2;
  const drawGlyphs = (list: readonly string[]) => {
    context.clearRect(0, 0, paint.width, paint.height);
    context.fillStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.font = font;
    list.forEach((glyph, index) => {
      const x = (index % layout.columns) * layout.width + layout.width / 2;
      const y = Math.floor(index / layout.columns) * layout.height + baseline;
      const wide = isWideGlyph(glyph);
      context.save();
      context.beginPath();
      context.rect(x - layout.width / 2, y - baseline, layout.width, layout.height);
      context.clip();
      if (wide) {
        // A full-width glyph is set in the Japanese stack, centred on its own box and scaled evenly to fit the cell, never squeezed.
        context.font = wideFont;
        const m = context.measureText(glyph);
        const gw = Math.max(m.width, (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0));
        const gh = (m.actualBoundingBoxAscent || size * 0.88) + (m.actualBoundingBoxDescent || size * 0.12);
        const fit = Math.min(1, (layout.width * 0.94) / Math.max(1, gw), (layout.height * 0.94) / Math.max(1, gh));
        context.translate(x, Math.floor(index / layout.columns) * layout.height + layout.height / 2);
        context.scale(fit, fit);
        context.translate(((m.actualBoundingBoxLeft || 0) - (m.actualBoundingBoxRight || 0)) / 2, ((m.actualBoundingBoxAscent || size * 0.88) - (m.actualBoundingBoxDescent || size * 0.12)) / 2);
        context.fillText(glyph, 0, 0);
        context.font = font;
      } else {
        const measured = context.measureText(glyph).width;
        context.translate(x, y);
        if (measured > layout.width * 0.96) context.scale((layout.width * 0.96) / measured, 1);
        context.fillText(glyph, 0, 0);
      }
      context.restore();
    });
  };
  drawGlyphs(glyphs);
  // Optional per-glyph rendered alpha ink calibration for monotonic tonal ramps (only in tone mode).
  if (settings.calibrateCharset && settings.glyphOrder === 'tone' && glyphs.length > 2 && typeof context.getImageData === 'function') {
    try {
      const pixels = context.getImageData(0, 0, paint.width, paint.height).data;
      const stride = paint.width;
      const inks = glyphs.map((_, index) => {
        const x0 = (index % layout.columns) * layout.width;
        const y0 = Math.floor(index / layout.columns) * layout.height;
        let sum = 0;
        for (let py = 0; py < layout.height; py++) {
          const rowBase = (y0 + py) * stride + x0;
          for (let px = 0; px < layout.width; px++) sum += pixels[(rowBase + px) * 4 + 3];
        }
        return sum;
      });
      const calibrated = calibrateGlyphOrder(glyphs, inks);
      if (calibrated.some((g, i) => g !== glyphs[i])) drawGlyphs(calibrated);
    } catch { /* unreadable 2D context: keep original order */ }
  }
  // Painted with the font still loading, the atlas is painted again when it arrives.
  let final = true;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  try { final = fonts?.check ? fonts.check(font, glyphs.join('')) : true; } catch { /* an unparsable font: as it is */ }
  if (shared) queueMicrotask(() => { paint.width = paint.height = 1; });
  return { image: paint as TexImageSource, final };
}
/**
 * Each glyph's ink in a 3 by 5 grid of parts of its cell (row by row from the top), and in the whole cell at index 15: 16 bytes a
 * glyph, 255 for a part fully inked. Measured once per charset and font from the atlas painted large, for shape sampling.
 */
export function measureGlyphShapes(settings: GlyphFieldSettings): Uint8Array {
  const glyphs = fieldGlyphs(settings.charset), out = new Uint8Array(glyphs.length * 16);
  const layout = fieldCellLayout(60, settings.cellAspect, 1, glyphs.length);
  try {
    const { image } = paintGlyphAtlas(settings, layout, false);
    const canvas = image as HTMLCanvasElement, stride = canvas.width;
    const data = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data;
    canvas.width = canvas.height = 1;
    glyphs.forEach((_, g) => {
      const x0 = (g % layout.columns) * layout.width, y0 = Math.floor(g / layout.columns) * layout.height;
      const parts = new Float64Array(15), area = new Float64Array(15);
      let total = 0;
      for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
        const a = data[((y0 + y) * stride + x0 + x) * 4 + 3] / 255;
        const k = Math.min(4, Math.floor(y * 5 / layout.height)) * 3 + Math.min(2, Math.floor(x * 3 / layout.width));
        parts[k] += a; area[k]++; total += a;
      }
      let peak = 0;
      for (let k = 0; k < 15; k++) { const v = parts[k] / Math.max(1, area[k]); if (v > peak) peak = v; out[g * 16 + k] = Math.round(255 * v); }
      out[g * 16 + 15] = Math.round(255 * Math.max(peak, total / (layout.width * layout.height)));
    });
  } catch { /* no 2D canvas: shape sampling falls back to the cell's tone */ }
  return out;
}
const noAtlasUser = () => {};
/**
 * Builds the glyph atlas a field with these options would build on `canvas` (laid out, in this document), in the page's shared
 * context, and keeps it as a spare, so mounting the field later takes it as it is. Returns false where nothing was built
 * (no shared context, a canvas without a size, an atlas the page already has).
 */
export function prewarmGlyphAtlas(canvas: HTMLCanvasElement, options: GlyphFieldOptions = {}): boolean {
  if (typeof document === 'undefined' || (canvas as { ownerDocument?: Document }).ownerDocument !== document) return false;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return false;
  const host = fieldContext();
  if (!host || host.lost) return false;
  const { clear: _clear, source: _source, interactionTarget: _target, onError: _error, label: _label, ...rest } = options;
  const settings = normalizeFieldSettings(rest as GlyphFieldInput);
  const layout = fieldCellLayout(settings.cellSize, settings.cellAspect, fieldPixelRatio(settings, width, height, host.scale), fieldGlyphs(settings.charset).length);
  const key = atlasKeyOf(settings, layout);
  if (host.hasAtlas(key)) return false;
  try {
    host.releaseAtlas(host.atlas(key, () => paintGlyphAtlas(settings, layout, true), noAtlasUser), noAtlasUser);
  } catch { return false; }
  return true;
}

/**
 * True when WebGL2 runs on a GPU. Software WebGL draws every pixel on the CPU and would starve the rest of the page,
 * so it reports false unless `allowSoftware` is set. Mounting can still fail on a blocked GPU, so handle errors.
 */
export function isGlyphFieldSupported(options: { allowSoftware?: boolean } = {}) {
  const found = glyphFieldTier();
  return found === 'gpu' || (found === 'software' && !!(options.allowSoftware ?? getRenderMode().allowSoftware));
}

const sameEffects = (a: readonly FieldEffect[], b: readonly FieldEffect[]) => a.length === b.length && a.every((effect, i) => effect === b[i]);
const sameEffectProgram = (a: readonly FieldEffect[], b: readonly FieldEffect[]) => a.length === b.length && a.every((effect, i) => {
  const other = b[i];
  if (effect === other) return true;
  if (effect.name !== other.name || effect.displace !== other.displace || effect.shade !== other.shade || effect.depth !== other.depth) return false;
  const ka = Object.keys(effect.params), kb = Object.keys(other.params);
  return ka.length === kb.length && ka.every((k, j) => k === kb[j]);
});

/**
 * A GPU character field: every cell samples the source once and draws its glyph texel for texel,
 * while a small advected fluid bends the sampling and lifts characters under the cursor.
 * Idle fields stop drawing until the pointer, a video frame or generated motion needs a new frame.
 * Each frame shades one fragment per cell, then draws the glyphs per pixel, so the cost of the scene does not grow with pixel density.
 */
export function mountGlyphField(canvas: HTMLCanvasElement, options: GlyphFieldOptions = {}): GlyphField {
  const isElement = (value: unknown): value is HTMLElement => typeof HTMLElement !== 'undefined' && value instanceof HTMLElement;
  const splitClear = (input: GlyphFieldOptions): { element: FieldClearElement | null; rest: GlyphFieldInput } => {
    const clear = input.clear as unknown;
    if (isRects(clear)) return { element: null, rest: { ...input, clear: false } as GlyphFieldInput };
    if (isElement(clear)) return { element: { element: clear }, rest: { ...input, clear: undefined } as GlyphFieldInput };
    if (clear && typeof clear === 'object' && isElement((clear as FieldClearElement).element)) return { element: clear as FieldClearElement, rest: { ...input, clear: undefined } as GlyphFieldInput };
    return { element: null, rest: input as GlyphFieldInput };
  };
  const isRects = (value: unknown): value is FieldClearRects => !!value && typeof value === 'object' && 'rects' in value;
  let clearElement = splitClear(options).element;
  let clearRects: FieldClearRects | null = isRects(options.clear) ? options.clear : null;
  let settings = normalizeFieldSettings(splitClear(options).rest);
  let onError = options.onError;
  // Through the page's shared context the frame is drawn there and a 2D blit shows it here; with a context of its own the
  // field draws straight to this canvas. A hero-sized field gets its own (see `context`), as does a canvas from another
  // document or one that already holds a WebGL context; if a context of its own cannot be had, the shared one draws.
  const ownerDocument = (canvas as { ownerDocument?: Document }).ownerDocument;
  const sameDocument = !ownerDocument || typeof document === 'undefined' || ownerDocument === document;
  const choice = options.context ?? 'auto';
  const devicePixels = () => {
    const w = canvas.clientWidth || 0, h = canvas.clientHeight || 0, ratio = Math.min(globalThis.devicePixelRatio || 1, settings.maxPixelRatio);
    return w * h * ratio * ratio;
  };
  const initialDet = resolveDeterministicTime(settings);
  const preserveBuffer = settings.preserveDrawingBuffer ?? (getRenderMode().preserveDrawingBuffer || initialDet !== undefined);
  const ownAttributes: WebGLContextAttributes = preserveBuffer ? { ...OWN_ATTRIBUTES, preserveDrawingBuffer: true } : OWN_ATTRIBUTES;
  const wantsOwn = !sameDocument || choice === 'own' || (choice === 'auto' && ownContexts < OWN_CONTEXTS && devicePixels() >= OWN_PIXELS);
  const ownGl = wantsOwn ? canvas.getContext('webgl2', ownAttributes) as WebGL2RenderingContext | null : null;
  const host = !ownGl && sameDocument ? fieldContext() : null;
  const view = host ? canvas.getContext('2d', { alpha: true }) : null;
  const shared = !!(host && view);
  const maybeGl = shared ? host!.gl : ownGl ?? canvas.getContext('webgl2', ownAttributes) as WebGL2RenderingContext | null;
  if (!maybeGl) throw new Error('WebGL2 is not available for the glyph field.');
  let gl: WebGL2RenderingContext = maybeGl;
  if (!shared) ownContexts++;
  // Binds that change nothing are skipped (the shared context does the same for its fields).
  const forgetState = trackGlState(gl);
  // A context this field asked for (its exact attributes) is given back when it goes; one the page made before is left alone.
  const attributes = !shared ? gl.getContextAttributes() : null;
  const madeHere = !!attributes && (Object.keys(ownAttributes) as (keyof WebGLContextAttributes)[]).every(key => attributes[key] === ownAttributes[key]);
  // A field with a context of its own steps its render scale down under load as the shared context does for its fields.
  const ownFrames = shared ? null : new FrameScale(gl, () => { if (measure()) wake(); });
  const frames = () => (shared ? host!.frames : ownFrames!);
  if (shared) markShared(canvas, true);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', options.label ?? 'ASCII artwork');
  canvas.dataset.renderer = 'glyph-field';

  let packed = false;
  const parallel = shared ? null : gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  let cellProgram: Program | null = null, pixelProgram: Program | null = null, fluidProgram: Program | null = null;
  let atlasTexture: WebGLTexture, sourceTexture: WebGLTexture, atlasEntry: SharedAtlas | null = null;
  let cells: { ink: WebGLTexture; under: WebGLTexture; glow: WebGLTexture | null; buffer: WebGLFramebuffer; columns: number; rows: number } | null = null;
  let fluidTextures: WebGLTexture[] = [], fluidBuffers: WebGLFramebuffer[] = [];
  // The incompressible solver curls and lingers like ink in water; the single-pass wake is its fallback.
  let stable: StableFluid | null = null, stableOn = false;
  let vertexArray: WebGLVertexArrayObject | null = null;
  let vertexShader: WebGLShader | null = null;
  const shaders: WebGLShader[] = [];

  let width = 0, height = 0, pixelRatio = 1, atlasRatio = 0;
  let layout = fieldCellLayout(settings.cellSize, settings.cellAspect, 1, 2), glyphCount = 2;
  let simWidth = 0, simHeight = 0, read = 0;
  let source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null = null;
  // A photo or video source; drawn interface states (canvases, bitmaps) stay crisp under blend 'auto'.
  let photographic = false;
  let ownedVideo: HTMLVideoElement | null = null, sourceWidth = 0, sourceHeight = 0, sourceToken = 0;
  // An image the field decoded itself, and the height it was uploaded at.
  let ownedBitmap: Bitmapish | null = null, textureHeight = 0;
  let sourceBytes = 0;
  let videoFrames = 0;
  let videoFresh = true, videoCallback = 0, levels: [number, number] = [0, 1], levelsAt = -Infinity;
  let drawnAt = -Infinity, empty = false;
  const ambientMs = ambientInterval();
  const wordData = new Float32Array(16);
  let raf = false, last = 0, time = initialDet !== undefined ? initialDet + seedOffset(settings.seed) : 0, manualSeek = false, dirty = true, destroyed = false, lost = false, failed = false, paused = false, visible = true;
  const isDeterministic = () => manualSeek || resolveDeterministicTime(settings) !== undefined;
  // Custom effects, the pointer they read (eased in and out), and whether the source is a live canvas uploaded every frame.
  // The shader hover and tap run first, as effects of the field's own; then the caller's.
  let ownEffects: readonly FieldEffect[] = options.effects ?? [];
  let customHover: FieldEffect | null = isFieldEffect(options.hover) ? options.hover : null;
  const rawInitialClick = options.click !== undefined ? options.click : options.tap;
  let customClick: FieldEffect | null = isFieldEffect(rawInitialClick) ? rawInitialClick : null;
  let hoverOpts: HoverOptions | undefined = options.hoverOptions;
  let clickOpts: ClickOptions | undefined = options.clickOptions;
  let onClickCb = options.onClick;
  let onHoverCb = options.onHover;
  let pendingLookLoad = false;
  let pendingSurfaceLoad = false;
  const onLooksReady = () => {
    pendingLookLoad = false;
    if (destroyed || lost) return;
    const next = composeEffects();
    if (!sameEffects(next, effects)) {
      const recompile = !sameEffectProgram(next, effects);
      setEffects(next);
      if (recompile) { buildPrograms(); measureDepth(); }
      dirty = true;
      if (isDeterministic()) renderSync();
      else wake();
    } else if (readyPending) {
      dirty = true;
      if (isDeterministic()) renderSync();
      else wake();
    }
  };
  const composeEffects = () => {
    const needLook = (!customHover && isShaderHover(settings.hover)) || (!customClick && isShaderTap(settings.tap));
    const looks = needLook ? loadLookEffects(onLooksReady) : null;
    pendingLookLoad = needLook && !looks && !lookEffectsSettled;
    return [
      ...(customHover ? [applyEffectOverrides(customHover, hoverOpts)] : looks && isShaderHover(settings.hover) ? [looks.hoverLook(settings.hover, hoverOpts)] : []),
      ...(customClick ? [applyEffectOverrides(customClick, clickOpts)] : looks && isShaderTap(settings.tap) ? [looks.tapLook(settings.tap, clickOpts)] : []),
      ...ownEffects,
    ].slice(0, MAX_FIELD_EFFECTS);
  };
  let effects: readonly FieldEffect[] = composeEffects();
  let live = !!options.live;
  let unsubscribeEffects: (() => void)[] = [];
  const fx = {
    target: null as [number, number] | null, at: [-1, -1] as [number, number], presence: 0, data: new Float32Array(MAX_FIELD_EFFECTS * 8),
    vel: [0, 0] as [number, number], down: false, pressed: 0,
    taps: [] as { x: number; y: number; born: number; strength: number }[], tapData: new Float32Array(MAX_FX_TAPS * 4),
  };
  /** How long a press stays readable to effects, in ms. */
  const FX_TAP_LIFE = 4000;
  // Presses as effects read them (`tapAt`): from the pointer and from pulse(), whatever the field's own `tap` draws.
  function recordTap(x: number, y: number, strength: number) {
    if (!effects.length || destroyed || paused) return;
    const now = performance.now(), prev = fx.taps[fx.taps.length - 1];
    if (prev && now - prev.born < 60 && Math.abs(prev.x - x) + Math.abs(prev.y - y) < 0.02) return;
    fx.taps = [...fx.taps, { x, y, born: now, strength }].slice(-MAX_FX_TAPS);
    wake();
  }
  let previous: [number, number] | null = null, pending: { from: [number, number]; to: [number, number] } | null = null;
  // Slow frames for about a second drop the field to 1x pixels, then to no ambient motion; the wake keeps working.
  let frameCost = 1 / 60, slowFrames = 0, degraded = 0;
  // Pulses live about 2.4 seconds; four at a time is plenty for interface events.
  let pulses: { x: number; y: number; born: number; strength: number }[] = [];
  const pulseUniform = new Float32Array(16);
  const measureClear = () => {
    if (!clearElement) return;
    const { element, padding = 32, feather = 0.16, shape = 'rect', pointer = 0 } = clearElement;
    const found = fieldClearFromRects(canvas.getBoundingClientRect(), element.getBoundingClientRect(), padding, feather, shape);
    const zone = found && pointer > 0 ? { ...found, pointer: Math.min(1, Math.max(0, pointer)) } : found;
    const previous = settings.clear;
    if (JSON.stringify(previous) === JSON.stringify(zone)) return;
    settings = { ...settings, clear: zone };
    dirty = true;
  };
  // The text-shaped clear map: rasterised on the CPU only when the rects or the canvas change, uploaded as one byte per texel.
  let clearTexture: WebGLTexture | null = null, clearMap = new Uint8Array(0), clearCols = 0, clearRows = 0, clearOn = false;
  let clearSeen: readonly FieldRect[] | null = null, clearKey = new Float64Array(0), clearStale = true;
  const pollClear = () => {
    if (!clearRects) { if (clearOn) { clearOn = false; dirty = true; } return; }
    const input = clearRects.rects, rects = typeof input === 'function' ? input() : input;
    if (rects === clearSeen && !clearStale) return;
    clearSeen = rects;
    const box = canvas.getBoundingClientRect();
    const [cols, rows] = fieldClearGrid(box.width, box.height);
    const key = new Float64Array(rects.length * 4 + 6);
    key[0] = box.left; key[1] = box.top; key[2] = box.width; key[3] = box.height;
    key[4] = clearRects.padding ?? 8; key[5] = clearRects.softness ?? 28;
    rects.forEach((r, i) => { key[6 + i * 4] = r.left; key[7 + i * 4] = r.top; key[8 + i * 4] = r.width; key[9 + i * 4] = r.height; });
    const same = !clearStale && key.length === clearKey.length && key.every((v, i) => v === clearKey[i]);
    clearStale = false;
    if (same && clearOn) return;
    clearKey = key;
    clearMap = rasterClearMap(rects, box, cols, rows, key[4], key[5], clearMap);
    if (lost) return;
    clearTexture ??= texture(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, clearTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (cols !== clearCols || rows !== clearRows) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, clearMap);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RED, gl.UNSIGNED_BYTE, clearMap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    clearCols = cols; clearRows = rows; clearOn = true;
    dirty = true;
  };
  const onScrollClear = () => { if (clearElement) measureClear(); dirty = true; wake(); };
  // A clear map read from a function or a clear element over a fixed canvas follows the page's scrolling.
  let scrolling = false;
  const syncScroll = () => {
    const want = (!!clearElement || (!!clearRects && typeof clearRects.rects === 'function')) && typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (want === scrolling) return;
    scrolling = want;
    if (want) window.addEventListener('scroll', onScrollClear, { passive: true, capture: true });
    else window.removeEventListener('scroll', onScrollClear, { capture: true });
  };
  // Lantern: the light glides toward the pointer, and its recent positions fade as a short tail.
  // Loupe and Reveal ride the lantern's glide and fade; only the shader response differs.
  const lanternLike = (hover: string) => hover === 'lantern' || hover === 'loupe' || hover === 'reveal';
  const lantern = { target: null as [number, number] | null, at: null as [number, number] | null, strength: 0, trail: [] as { x: number; y: number; born: number }[] };
  const trailUniform = new Float32Array(36);
  // Trail: the studio's own ink field, stepped on the CPU at 128 cells and uploaded as a small texture.
  let inkTrail: InkTrail | null = null, trailTexture: WebGLTexture | null = null, trailUploaded = false;
  const ensureTrail = () => {
    if (!width || !height) return null;
    const aspect = width / height;
    const columns = Math.round(aspect >= 1 ? 128 : 128 * aspect), rows = Math.round(aspect >= 1 ? 128 / aspect : 128);
    if (!inkTrail || inkTrail.width !== columns || inkTrail.height !== rows) {
      inkTrail = new InkTrail(columns, rows);
      if (!trailTexture) trailTexture = texture(gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, trailTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, inkTrail.pixels);
      trailUploaded = true;
    }
    return inkTrail;
  };
  const stepTrail = (dt: number) => {
    const trail = ensureTrail();
    if (!trail || !trail.active) return false;
    trail.step(dt);
    gl.bindTexture(gl.TEXTURE_2D, trailTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, trail.width, trail.height, gl.RGBA, gl.UNSIGNED_BYTE, trail.pixels);
    trailUploaded = true;
    return true;
  };
  // Surface tap: waves stepped on the CPU over the photo's own medium (read from the source, every frame for video) and
  // uploaded as a small texture of tone lift and glint. Each press runs its own wave with its own pace and fade, added in the
  // shading, so a fresh press joins the ripples still running instead of restarting them.
  let waves: SurfaceTap[] = [], tapTexture: WebGLTexture | null = null, tapPixels = new Uint8Array(0), tapOn = false;
  let tapCues: PhotoCues | null = null, tapContext: CanvasRenderingContext2D | null = null, tapRead = -1;
  const tapLight: [number, number] = [-0.5, -0.8], tapGrid: [number, number] = [0, 0];
  /** At most this many waves at once; presses closer together than `TAP_MERGE` seconds share the newest one. */
  const TAP_WAVES = 6, TAP_MERGE = 0.12;
  const readTapMedium = () => {
    const first = waves[0];
    if (!first || !source) return;
    try {
      tapContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!tapContext) return;
      // A video re-reads its medium every frame, so it reads it on half the grid (about 1 ms rather than 6).
      const half = source instanceof HTMLVideoElement, cols = half ? first.cols >> 1 : first.cols, rows = half ? first.rows >> 1 : first.rows;
      const probe = tapContext.canvas;
      if (probe.width !== cols || probe.height !== rows) { probe.width = cols; probe.height = rows; } else tapContext.clearRect(0, 0, cols, rows);
      const sw = sourceWidth || 1, sh = sourceHeight || 1;
      tapContext.drawImage(source as CanvasImageSource, map.offset[0] * sw, map.offset[1] * sh, map.scale[0] * sw, map.scale[1] * sh, 0, 0, cols, rows);
      const buildCues = loadPhotoCues(() => { if (!destroyed && !lost && waves.length) { readTapMedium(); dirty = true; wake(); } });
      if (!buildCues) return;
      tapCues = buildCues(tapContext.getImageData(0, 0, cols, rows).data, cols, rows, tapCues);
      tapGrid[0] = cols; tapGrid[1] = rows;
      photoMedium(first, tapCues, tapLight, cols, rows);
      for (let k = 1; k < waves.length; k++) shareMedium(first, waves[k]);
    } catch { /* A tainted source keeps the last medium (an even one at first). */ }
  };
  const shareMedium = (from: SurfaceTap, to: SurfaceTap) => { to.speed.set(from.speed); to.damp.set(from.damp); to.wall.set(from.wall); };
  const startTap = (x: number, y: number, strength: number) => {
    if (!width || !height) return;
    const aspect = width / height;
    const cols = Math.round(aspect >= 1 ? 128 : 128 * aspect), rows = Math.round(aspect >= 1 ? 128 / aspect : 128);
    if (waves.length && (waves[0].cols !== cols || waves[0].rows !== rows)) { waves = []; tapCues = null; }
    if (tapPixels.length !== cols * rows * 4) {
      tapPixels = new Uint8Array(cols * rows * 4);
      tapTexture ??= texture(gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, tapTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const newest = waves[waves.length - 1];
    let wave = newest;
    if (!newest || (newest.age >= TAP_MERGE && waves.length < TAP_WAVES)) {
      wave = new SurfaceTap(cols, rows);
      // No pull back to rest and a strong calm behind the front: one front that settles, never a bounce.
      wave.base = Math.min(cols, rows) * 1.1; wave.mass = 0; wave.calm = 7; wave.fade = 1.6;
      waves.push(wave);
      if (waves.length === 1) { readTapMedium(); tapRead = videoFrames; } else shareMedium(waves[0], wave);
    }
    wave.drop(x * (cols - 1), y * (rows - 1), strength, 2.2);
    wake();
  };
  const tapFade = (wave: SurfaceTap) => Math.min(1, Math.exp(-(wave.age - 0.9) / 0.5));
  const stepTap = (dt: number) => {
    if (!waves.length || !tapTexture) { if (tapOn) { tapOn = false; return true; } return false; }
    // A moving picture moves its water and its subject: the medium follows each new frame.
    if (source instanceof HTMLVideoElement && tapRead !== videoFrames) { readTapMedium(); tapRead = videoFrames; }
    for (const wave of waves) wave.step(dt, 0.45 + 0.55 * Math.exp(-wave.age / 0.7));
    waves = waves.filter(wave => wave.live && tapFade(wave) >= 0.02);
    if (!waves.length) { tapOn = false; return true; }
    shadePhotoTaps(waves, waves.map(tapFade), tapCues ?? new Float32Array(0), tapLight, tapPixels, tapGrid[0], tapGrid[1]);
    gl.bindTexture(gl.TEXTURE_2D, tapTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, waves[0].cols, waves[0].rows, gl.RGBA, gl.UNSIGNED_BYTE, tapPixels);
    tapOn = true;
    return true;
  };
  const stepLantern = (dt: number, now: number) => {
    const options = settings.lantern;
    const target = lantern.target;
    if (target) {
      const at = lantern.at;
      if (!at) lantern.at = [target[0], target[1]];
      else if (reduced()) { at[0] = target[0]; at[1] = target[1]; }
      else {
        const k = 1 - Math.exp(-options.follow * dt);
        at[0] += (target[0] - at[0]) * k; at[1] += (target[1] - at[1]) * k;
      }
      const point = lantern.at!, lastPoint = lantern.trail[lantern.trail.length - 1];
      if (options.trail > 0 && (!lastPoint || (now - lastPoint.born > 28 && Math.hypot(point[0] - lastPoint.x, point[1] - lastPoint.y) > 0.004))) {
        lantern.trail.push({ x: point[0], y: point[1], born: now });
        if (lantern.trail.length > 12) lantern.trail.shift();
      }
    }
    lantern.strength += ((target ? 1 : 0) - lantern.strength) * (1 - Math.exp(-dt * (target ? 9 : 5)));
    const trail = lantern.trail;
    for (let i = trail.length - 1; i >= 0; i--) if (!(options.trail > 0 && now - trail[i].born < options.trail * 4000)) trail.splice(i, 1);
    trailUniform.fill(0);
    for (let i = 0; i < trail.length; i++) {
      const point = trail[i];
      trailUniform[i * 3] = point.x; trailUniform[i * 3 + 1] = point.y;
      trailUniform[i * 3 + 2] = 0.55 * Math.exp(-(now - point.born) / 1000 / Math.max(0.01, options.trail));
    }
    return lantern.strength > 0.003 || trail.length > 0;
  };
  let activeUntil = 0;
  const reducedQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  // Read once and kept current by the preference listener below, not asked of the media query every frame.
  let reducedMotion = !!reducedQuery?.matches;
  const reduced = () => settings.respectReducedMotion && reducedMotion;

  let resolveReady!: () => void;
  const ready = new Promise<void>(resolve => { resolveReady = resolve; });
  let readyPending = true;
  const report = (error: unknown) => onError?.(error instanceof Error ? error : new Error(String(error)));

  const compile = (type: number, code: string) => {
    const shader = gl.createShader(type)!;
    shaders.push(shader);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    return shader;
  };
  // Linking starts here and finishes in the browser's compiler; `linked` collects it without waiting where that is supported.
  // Through the shared context, each program is linked once for the page and never deleted by a field.
  const link = (fragment: string): Program => {
    if (shared) return host!.program(fragment);
    vertexShader ??= compile(gl.VERTEX_SHADER, FIELD_VERTEX);
    const program = gl.createProgram()!;
    const shader = compile(gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, shader);
    gl.linkProgram(program);
    return { program, locations: null, fragment: shader };
  };
  const linked = (entry: FieldProgram, wait = false): boolean => {
    if (entry.locations) return true;
    if (shared) return host!.linked(entry as Program, wait);
    const { program, fragment } = entry as Program;
    if (!wait && parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return false;
      throw new Error(gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(program) || 'Glyph field program failed to link.');
    }
    // Uniforms the compiler removed are absent; WebGL ignores a missing location.
    const locations: Record<string, WebGLUniformLocation | null> = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '');
      locations[name] = gl.getUniformLocation(program, name);
    }
    entry.locations = locations;
    return true;
  };
  const programsReady = (wait = false): boolean => {
    if (!cellProgram || !pixelProgram) return false;
    try {
      if (!linked(cellProgram, wait)) return false;
    } catch (error) {
      // A custom effect that does not compile must not take the field down: report it and draw without effects.
      if (!effects.length) throw error;
      const names = effects.map(effect => effect.name).join(', ');
      setEffects([]);
      buildPrograms();
      report(new Error(`Field effects (${names}) did not compile, so the field draws without them. ${error instanceof Error ? error.message : String(error)}`));
      return false;
    }
    return linked(pixelProgram, wait);
  };
  const texture = (filter: number) => {
    const handle = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return handle;
  };

  /** One texel per cell: the cell pass writes ink with glyph index (or dot tone), and what lies under the glyph. */
  const releaseCells = () => {
    if (!cells) return;
    gl.deleteTexture(cells.ink); gl.deleteTexture(cells.under); gl.deleteFramebuffer(cells.buffer);
    if (cells.glow) gl.deleteTexture(cells.glow);
    cells = null;
  };
  const pitch = () => fieldCellPitch(settings.cellFit, settings.cellSize, settings.cellAspect, pixelRatio, width, height, layout);
  const ensureCells = () => {
    const [pitchX, pitchY] = pitch();
    const columns = Math.ceil(width / pitchX - 1e-4), rows = Math.ceil(height / pitchY - 1e-4);
    const glowing = settings.post.bloom > 0;
    if (cells && cells.columns === columns && cells.rows === rows && !!cells.glow === glowing) return cells;
    releaseCells();
    // Half floats keep the dot tone smooth; 8 bits where float targets are missing.
    const target = () => { const handle = texture(gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, packed ? gl.RGBA8 : gl.RGBA16F, columns, rows); return handle; };
    const ink = target(), under = target(), buffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ink, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, under, 0);
    // Bloom: each cell's light, with its mip chain, so the pixel pass can blur it at any radius for a few reads.
    let glow: WebGLTexture | null = null;
    if (glowing) {
      glow = texture(gl.LINEAR_MIPMAP_LINEAR);
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(columns, rows))) + 1, gl.RGBA8, columns, rows);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, glow, 0);
    }
    gl.drawBuffers(glow ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2] : [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    return (cells = { ink, under, glow, buffer, columns, rows });
  };

  const wantsFluid = () => !!settings.fluid && activeFieldHover(settings) === 'fluid';
  const releaseFluid = () => {
    stable?.release();
    stableOn = false;
    fluidTextures.forEach(handle => gl.deleteTexture(handle));
    fluidBuffers.forEach(handle => gl.deleteFramebuffer(handle));
    fluidTextures = []; fluidBuffers = [];
  };
  // The wake's programs are only built for fields whose hover is fluid.
  function buildFluid() {
    if (fluidProgram && !shared) gl.deleteProgram(fluidProgram.program);
    fluidProgram = link(fieldFluidShader(packed));
    if (shared) stable?.release(); else stable?.dispose();
    stable = packed ? null : createStableFluid(gl, link, entry => linked(entry));
  }
  const resizeFluid = () => {
    releaseFluid();
    const fluid = settings.fluid;
    if (!fluid || !wantsFluid() || !width || !height) return;
    if (!fluidProgram) buildFluid();
    const resolution = fluid.resolution, aspect = width / height;
    simWidth = aspect >= 1 ? resolution : Math.max(8, Math.round(resolution * aspect));
    simHeight = aspect >= 1 ? Math.max(8, Math.round(resolution / aspect)) : resolution;
    stableOn = !!stable && stable.resize(simWidth, simHeight);
    if (stableOn) { read = 0; return; }
    const allocate = () => {
      releaseFluid();
      for (let i = 0; i < 2; i++) {
        const handle = texture(gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, packed ? gl.RGBA8 : gl.RGBA16F, simWidth, simHeight, 0, gl.RGBA, packed ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT, null);
        const buffer = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle, 0);
        fluidTextures.push(handle); fluidBuffers.push(buffer);
      }
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    };
    if (!allocate()) {
      if (packed) throw new Error('The glyph field could not allocate its fluid buffers.');
      packed = true;
      buildPrograms();
      buildFluid();
      allocate();
    }
    for (const buffer of fluidBuffers) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.viewport(0, 0, simWidth, simHeight);
      gl.clearColor(packed ? 0.5 : 0, packed ? 0.5 : 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    read = 0;
  };

  let pixelMark = -1, pixelPost = false, pixelSurface = -1;
  const postOn = (s: GlyphFieldSettings) => s.post.bloom > 0 || s.post.scanlines > 0 || s.post.grain > 0 || s.post.chroma > 0 || s.post.curvature > 0
    || s.post.vignette > 0 || s.post.glitch > 0 || s.post.dust > 0 || (s.post.tintAmount > 0 && !!s.post.tint);
  const linkPixelPass = () => {
    if (pixelProgram && !shared) gl.deleteProgram(pixelProgram.program);
    pixelMark = FIELD_MARKS.indexOf(settings.mark);
    pixelPost = postOn(settings);
    const wantedSurface = FIELD_SURFACES.indexOf(settings.surface);
    const readySurf = wantedSurface > 0 && ensureSurfaceShaders(() => {
      pendingSurfaceLoad = false;
      if (destroyed || lost) return;
      if (FIELD_SURFACES.indexOf(settings.surface) > 0 && pixelSurface === 0) {
        linkPixelPass();
        dirty = true;
        if (isDeterministic()) renderSync();
        else wake();
      } else if (readyPending) {
        dirty = true;
        if (isDeterministic()) renderSync();
        else wake();
      }
    });
    pendingSurfaceLoad = wantedSurface > 0 && !readySurf && !surfaceShadersSettled;
    pixelSurface = wantedSurface > 0 && readySurf ? wantedSurface : 0;
    pixelProgram = link(fieldCompositeShader(pixelMark, pixelPost, pixelSurface));
  };
  function buildPrograms() {
    if (cellProgram && !shared) gl.deleteProgram(cellProgram.program);
    releaseCells();
    cellProgram = link(fieldCellShader(packed, effects));
    linkPixelPass();
    // Without parallel compilation the check blocks either way, so a broken driver still throws from mount.
    if (shared ? !host!.canCompileInParallel : !parallel) programsReady(true);
  }

  const fontString = () => atlasFont(settings, layout);
  const onAtlas = () => { dirty = true; wake(); };
  const atlasKey = () => atlasKeyOf(settings, layout);
  const buildAtlas = () => {
    const glyphs = fieldGlyphs(settings.charset);
    glyphCount = glyphs.length;
    layout = fieldCellLayout(settings.cellSize, settings.cellAspect, pixelRatio, glyphCount);
    atlasRatio = pixelRatio;
    if (shared) {
      // Every field drawing these glyphs at this size shares one atlas.
      const key = atlasKey();
      if (atlasEntry?.key !== key) {
        const previous = atlasEntry;
        atlasEntry = host!.atlas(key, paintAtlas, onAtlas);
        host!.releaseAtlas(previous, onAtlas);
        atlasTexture = atlasEntry.texture;
      }
      dirty = true;
      return;
    }
    const { image } = paintAtlas();
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    // A canvas painted for it gives its memory back at once; a bitmap handed in stays its owner's.
    if (typeof (image as { getContext?: unknown }).getContext === 'function') (image as HTMLCanvasElement).width = (image as HTMLCanvasElement).height = 1;
    dirty = true;
  };
  function paintAtlas() { return fieldGlyphPainter.atlas(settings, layout, shared); }
  const fonts = typeof document === 'undefined' ? undefined : (document as Document & { fonts?: FontFaceSet }).fonts;
  const awaitFont = () => {
    if (!fonts?.load) return;
    const font = fontString();
    void fonts.load(font, fieldGlyphs(settings.charset).join('')).then(() => {
      if (destroyed || lost || fontString() !== font) return;
      shapesFont++;
      if (!shared) { buildAtlas(); wake(); return; }
      if (atlasEntry && !atlasEntry.final && atlasEntry.key === atlasKey()) host!.paintAtlas(atlasEntry, paintAtlas);
    }, () => {});
  };
  // A stylesheet that declares the font after mounting (loaded without blocking render) is picked up when a face arrives.
  const unquote = (family: string) => family.trim().replace(/^["']|["']$/g, '').toLowerCase();
  const onFontsLoaded = (event: Event) => {
    const faces = (event as Event & { fontfaces?: readonly FontFace[] }).fontfaces ?? [];
    const wanted = settings.font.split(',').map(unquote);
    if (faces.some(face => wanted.includes(unquote(face.family)))) awaitFont();
  };

  const measureLevels = () => {
    levels = [0, 1];
    levelsOnGpu = false;
    if (!source || settings.levels === 'none') return;
    try {
      const probe = document.createElement('canvas');
      probe.width = probe.height = 64;
      const context = probe.getContext('2d', { willReadFrequently: true })!;
      // An image element is sampled from a decode at this size; averaging the field's own bitmap the same way keeps levels unchanged.
      if (source === ownedBitmap) context.imageSmoothingQuality = 'medium';
      context.drawImage(source as CanvasImageSource, 0, 0, 64, 64);
      levels = fieldLevels(context.getImageData(0, 0, 64, 64).data);
    } catch {
      levels = [0, 1];
    }
  };
  // Hover scope: the source's subject on a small grid, rebuilt with a still and a few times a second for video.
  let scopeTexture: WebGLTexture | null = null, scopeGuide: HoverGuide | null = null, scopeOn = false, scopeAt = -Infinity;
  let scopePixels = new Uint8Array(0), scopeContext: CanvasRenderingContext2D | null = null;
  // On-device 3D depth/normal/subject map (SpatialUNetV2) for depth-aware hovers, clicks & custom defineFieldEffect shaders.
  let depthTexture: WebGLTexture | null = null, depthOn = false, depthSource: unknown = null;
  let depthPixels = new Uint8Array(0), depthContext: CanvasRenderingContext2D | null = null; let depthAt = -Infinity;
  const wantsDepth = () => settings.depth || settings.tap === 'depth' || effects.some(e => e.depth);
  const measureDepth = () => {
    if (!source || !wantsDepth()) { depthOn = false; depthSource = null; return; }
    if (depthOn && depthSource === source && !(source instanceof HTMLVideoElement) && !live) return;
    const infer = loadSpatialInfer(() => {
      if (!destroyed && !lost && source && wantsDepth()) { measureDepth(); dirty = true; wake(); }
    });
    if (!infer) return;
    const sw = sourceWidth || 1, sh = sourceHeight || 1;
    const w = Math.max(16, Math.round(sw >= sh ? 64 : 64 * sw / sh)), h = Math.max(16, Math.round(sh >= sw ? 64 : 64 * sh / sw));
    try {
      depthContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!depthContext) return;
      const probe = depthContext.canvas;
      if (probe.width !== w || probe.height !== h) { probe.width = w; probe.height = h; } else depthContext.clearRect(0, 0, w, h);
      depthContext.drawImage(source as CanvasImageSource, 0, 0, w, h);
      const rgba = depthContext.getImageData(0, 0, w, h).data;
      const sp = infer(rgba, w, h);
      if (depthPixels.length !== w * h * 4) depthPixels = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const k = i * 4;
        depthPixels[k] = Math.max(0, Math.min(255, Math.round(sp.depth[i] * 255)));
        depthPixels[k + 1] = Math.max(0, Math.min(255, Math.round((sp.normalX[i] * 0.5 + 0.5) * 255)));
        depthPixels[k + 2] = Math.max(0, Math.min(255, Math.round((sp.normalY[i] * 0.5 + 0.5) * 255)));
        depthPixels[k + 3] = Math.max(0, Math.min(255, Math.round(sp.subjectMask[i] * 255)));
      }
      depthTexture ??= texture(gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, depthTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, depthPixels);
      depthOn = true;
      depthSource = source;
    } catch { depthOn = false; }
  };
  const measureScope = () => {
    scopeOn = false;
    scopeOnGpu = false;
    if (!source || settings.scope === 'all') return;
    const sw = sourceWidth || 1, sh = sourceHeight || 1;
    const w = Math.max(8, Math.round(sw >= sh ? 96 : 96 * sw / sh)), h = Math.max(8, Math.round(sh >= sw ? 96 : 96 * sh / sw));
    try {
      scopeContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!scopeContext) return;
      const probe = scopeContext.canvas;
      if (probe.width !== w || probe.height !== h) { probe.width = w; probe.height = h; } else scopeContext.clearRect(0, 0, w, h);
      scopeContext.drawImage(source as CanvasImageSource, 0, 0, w, h);
      applyScope(scopeContext.getImageData(0, 0, w, h).data, w, h);
    } catch { return; }
  };
  const applyScope = (rgba: ArrayLike<number>, w: number, h: number) => {
    scopeOn = false;
    scopeOnGpu = false;
    if (!source || settings.scope === 'all') return;
    scopeGuide = buildHoverGuide(rgba, w, h, null, scopeGuide);
    if (scopeGuide.key === 'none' && w >= 24 && h >= 24) {
      // Real opaque photograph with busy ground: fall back to our on-device neural subject mask so scope: 'subject' / 'outside' works everywhere!
      const infer = loadSpatialInfer(() => {
        if (!destroyed && !lost && source && settings.scope !== 'all') { measureScope(); dirty = true; wake(); }
      });
      if (infer) {
        const sp = infer(rgba instanceof Uint8ClampedArray ? rgba : Uint8ClampedArray.from(rgba), w, h);
        scopeGuide.subject.set(sp.subjectMask);
        scopeGuide.depth.set(sp.depth);
        scopeGuide.key = 'ground';
      }
    }
    if (scopeGuide.key === 'none') return;
    if (scopePixels.length !== w * h * 4) scopePixels = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) scopePixels[i * 4 + 3] = Math.round(scopeGuide.subject[i] * 255);
    scopeTexture ??= texture(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, scopeTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, scopePixels);
    scopeOn = true;
  };
  // A playing video or live canvas is measured from its own mip chain on the GPU, read back a frame or two later, so measuring
  // never waits on the GPU. Levels and scope share one read; each takes it only when it asked for it.
  let shapesTexture: WebGLTexture | null = null, shapesFor = '', shapesFont = 0;
  let blueNoiseTexture: WebGLTexture | null = null, blueNoiseLoaded = false;
  let shapesKey = '', shapesKeyFor: GlyphFieldSettings | null = null, shapesKeyLayout: CellLayout | null = null, shapesKeyFont = -1;
  let mipsStale = false, reader: ReturnType<typeof createMipReader> | null = null, readFor = { levels: false, scope: false }, uploads = 0, readAtUpload = -Infinity;
  // Where float targets allow, a moving source's levels and scope are measured on the GPU and stay there: nothing is read
  // back, and the shader samples them. Otherwise a mip is read back as above.
  let gpuMeasure: FieldMeasure | null | undefined, levelsOnGpu = false, scopeOnGpu = false;
  const takeRead = () => {
    const got = reader?.poll();
    if (!got) return;
    if (readFor.levels && settings.levels !== 'none') levels = fieldLevels(got.data);
    if (readFor.scope) applyScope(got.data, got.width, got.height);
    if (readFor.levels || readFor.scope) dirty = true;
  };
  let uploadedTexture: WebGLTexture | null = null, uploadedWidth = 0, uploadedHeight = 0;
  const uploadSource = () => {
    if (!source) return;
    const now = performance.now();
    // A video or live canvas changes every frame; reading its pixels back on the CPU would stall the GPU, so after a first
    // measure its levels and hover scope are read from the GPU without waiting, a few times a second.
    const moving = source instanceof HTMLVideoElement || live;
    if (moving && gpuMeasure === undefined) gpuMeasure = createFieldMeasure(gl);
    const onGpu = moving && !!gpuMeasure;
    if (moving && !onGpu) takeRead();
    // Reads are a few times a second and at least 8 frames apart, so a slow device does not read every frame; the scope only
    // shapes the hover, so a field without one never reads it.
    uploads++;
    const spaced = uploads - readAtUpload >= 8;
    const levelsDue = !moving || levelsAt === -Infinity ? 'now' : now - levelsAt > 1500 && spaced && settings.levels !== 'none' ? 'later' : null;
    const scopeDue = !moving || scopeAt === -Infinity ? 'now' : now - scopeAt > 160 && spaced && settings.scope !== 'all' && settings.hover !== 'none' ? 'later' : null;
    // On the GPU even the first measure waits for this frame's upload; on the CPU it reads the source now.
    if (!onGpu && levelsDue === 'now') { measureLevels(); levelsAt = now; }
    if (!onGpu && scopeDue === 'now') { measureScope(); scopeAt = now; }
    // A still is read once; a playing video or live canvas a few times a second (~4 ms a read at 64 px), so depth follows the shot.
    if (wantsDepth() && (!moving || now - depthAt > 350)) { measureDepth(); depthAt = now; }
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      const s = source as { videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number; width: number; height: number };
      const tw = s.videoWidth || s.naturalWidth || s.width, th = s.videoHeight || s.naturalHeight || s.height;
      // A frame the size of the last one is copied into the texture's storage as it is; a new size specifies it afresh. (Specifying
      // it every frame made the browser allocate it again each time, and drop its mip chain: at 1080p half the upload's cost.)
      if (uploadedTexture === sourceTexture && uploadedWidth === tw && uploadedHeight === th && tw && th) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
      else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
        uploadedTexture = sourceTexture; uploadedWidth = tw; uploadedHeight = th;
      }
      // A still builds its smaller levels now; a moving source when a draw or a read next needs them, which a field whose cells
      // are about a texel each never does.
      if (moving) mipsStale = true; else { gl.generateMipmap(gl.TEXTURE_2D); mipsStale = false; }
      // With its mip chain, a third more.
      sourceBytes = tw * th * 4 * 4 / 3;
      if (onGpu) {
        const wantLevels = !!levelsDue && settings.levels !== 'none', wantScope = !!scopeDue && settings.scope !== 'all' && settings.hover !== 'none';
        if (wantLevels || wantScope) {
          if (mipsStale) { gl.generateMipmap(gl.TEXTURE_2D); mipsStale = false; }
          if (wantLevels) { gpuMeasure!.measureLevels(sourceTexture, tw, th); levelsOnGpu = true; }
          if (wantScope) { gpuMeasure!.measureScope(sourceTexture, tw, th); scopeOnGpu = true; scopeOn = true; }
          readAtUpload = uploads;
          dirty = true;
        }
        if (levelsDue) levelsAt = now;
        if (scopeDue) scopeAt = now;
        return;
      }
      const wantLevels = levelsDue === 'later', wantScope = scopeDue === 'later';
      if ((wantLevels || wantScope) && !reader?.pending) {
        reader ??= createMipReader(gl);
        if (mipsStale) { gl.generateMipmap(gl.TEXTURE_2D); mipsStale = false; }
        if (reader.request(sourceTexture, tw, th, 128)) {
          readFor = { levels: wantLevels, scope: wantScope };
          readAtUpload = uploads;
          if (wantLevels) levelsAt = now;
          if (wantScope) scopeAt = now;
        } else {
          // A browser that cannot read the mip back measures on the CPU, as before.
          if (wantLevels) { measureLevels(); levelsAt = now; }
          if (wantScope) { measureScope(); scopeAt = now; }
        }
      }
    } catch (error) {
      report(error);
    }
  };

  const init = () => {
    reader = null;
    shapesTexture = null; shapesFor = '';
    blueNoiseTexture = null; blueNoiseLoaded = false;
    packed = !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float');
    buildPrograms();
    vertexArray = shared ? host!.vertexArray() : gl.createVertexArray();
    if (!shared) atlasTexture = texture(gl.NEAREST);
    sourceTexture = texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    // Measuring from zero builds the atlas for this pixel ratio and the wake's buffers.
    width = height = 0; atlasRatio = 0;
    measure();
    awaitFont();
    if (source) uploadSource();
  };

  function measure() {
    // Layout size, not getBoundingClientRect: a transform (a dialog scaling open) must not bake a stretched size in.
    const rect = canvas.clientWidth || canvas.clientHeight ? { width: canvas.clientWidth, height: canvas.clientHeight } : canvas.getBoundingClientRect();
    // A zero-size canvas (a collapsed panel, an element not laid out yet) draws nothing until it has a size.
    empty = !rect.width || !rect.height;
    const renderScale = isDeterministic() || getRenderMode().disableAdaptiveDegradation ? 1 : frames().scale;
    const ratio = fieldPixelRatio(settings, rect.width, rect.height, renderScale);
    const nextWidth = Math.max(1, Math.round(rect.width * ratio)), nextHeight = Math.max(1, Math.round(rect.height * ratio));
    if (nextWidth === width && nextHeight === height && ratio === pixelRatio) return false;
    const aspectChanged = !width || Math.abs(nextWidth / nextHeight - width / height) > 0.01;
    pixelRatio = ratio; width = nextWidth; height = nextHeight;
    canvas.width = width; canvas.height = height;
    if (atlasRatio !== pixelRatio) buildAtlas();
    if (aspectChanged || (wantsFluid() && !fluidTextures.length && !stableOn)) resizeFluid();
    dirty = true;
    return true;
  }

  const animated = () => {
    if (paused || isDeterministic()) return false;
    if (degraded >= 2 && !getRenderMode().disableAdaptiveDegradation && !(source instanceof HTMLVideoElement)) return false;
    const playingVideo = source instanceof HTMLVideoElement && !source.paused && !source.ended;
    if (playingVideo) return true;
    if (reduced()) return false;
    return (!source && settings.scene !== 'none') || settings.drift > 0 || settings.surface === 'grain' || settings.post.grain > 0 || settings.post.glitch > 0 || settings.post.dust > 0 || effects.some(effect => effect.animate);
  };

  const stepFluid = (dt: number, now: number) => {
    const fluid = settings.fluid;
    if (!fluid || (!fluidBuffers.length && !stableOn)) return;
    // Still compiling: keep the stroke and apply it once the wake can run.
    if (stableOn ? !stable?.ready() : !fluidProgram || !linked(fluidProgram)) return;
    const aspect = width / height;
    const splat = pending;
    pending = null;
    if (stableOn && stable) {
      // Pointer travel in field UV becomes velocity in simulation texels per second.
      const push = 5200 * fluid.force * (reduced() ? 0.35 : 1);
      if (splat) activeUntil = now + Math.min(9, 6 / Math.max(0.3, fluid.dissipation)) * 1000;
      stable.step(splat ? { from: splat.from, to: splat.to, force: [(splat.to[0] - splat.from[0]) * push, (splat.to[1] - splat.from[1]) * push] } : null,
        { dt: Math.min(dt, 1 / 60), radius: fluid.radius * 1.1, curl: fluid.curl, dissipation: fluid.dissipation, aspect });
      return;
    }
    let forceX = 0, forceY = 0;
    if (splat) {
      const scale = (reduced() ? 1 : 3) * fluid.force;
      forceX = (splat.to[0] - splat.from[0]) * aspect * scale * 4; forceY = (splat.to[1] - splat.from[1]) * scale * 4;
      activeUntil = now + (7 / Math.min(fluid.dissipation, fluid.dissipation * 1.1)) * 1000;
    }
    const at = fluidProgram!.locations!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fluidBuffers[1 - read]);
    gl.viewport(0, 0, simWidth, simHeight);
    gl.useProgram(fluidProgram!.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fluidTextures[read]);
    u1i(gl, at.uPrevious, 0);
    u2f(gl, at.uSize, simWidth, simHeight);
    u1f(gl, at.uAspect, aspect);
    u1f(gl, at.uDt, dt);
    u1f(gl, at.uDecay, fluid.dissipation);
    u1f(gl, at.uEnergyDecay, fluid.dissipation * 1.1);
    u1f(gl, at.uRadius, fluid.radius);
    u1f(gl, at.uSplat, splat ? 1 : 0);
    u2f(gl, at.uFrom, splat?.from[0] ?? 0, splat?.from[1] ?? 0);
    u2f(gl, at.uTo, splat?.to[0] ?? 0, splat?.to[1] ?? 0);
    u2f(gl, at.uForce, forceX, forceY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    read = 1 - read;
  };

  // Values derived from settings and the source, recomputed only when those change.
  let derivedFor: GlyphFieldSettings | null = null;
  const rampData = new Float32Array(18);
  let inkColor: [number, number, number] = [0, 0, 0], highlightColor: [number, number, number] = [1, 1, 1], backgroundColor = [0, 0, 0, 0];
  let map = fieldSourceRect(1, 1, 1, 1, 'cover'), mapFor: GlyphFieldSettings | null = null, mapWidth = 0, mapHeight = 0, mapSourceWidth = 0, mapSourceHeight = 0;
  const derive = () => {
    if (derivedFor !== settings) {
      derivedFor = settings;
      inkColor = parseFieldColor(settings.ink);
      highlightColor = parseFieldColor(settings.highlight === 'auto' ? '#ffffff' : settings.highlight);
      backgroundColor = settings.background === 'transparent' ? [0, 0, 0, 0] : [...parseFieldColor(settings.background), 1];
      rampData.fill(0);
      settings.ramp.forEach((stop, i) => rampData.set(parseFieldColor(stop), i * 3));
    }
    if (mapFor !== settings || mapWidth !== width || mapHeight !== height || mapSourceWidth !== sourceWidth || mapSourceHeight !== sourceHeight) {
      mapFor = settings; mapWidth = width; mapHeight = height; mapSourceWidth = sourceWidth; mapSourceHeight = sourceHeight;
      map = fieldSourceRect(width, height, sourceWidth || 1, sourceHeight || 1, settings.fit, settings.focus);
    }
  };

  // Pointer state tracked for Retina luxury material key lighting (mercury / prism / foil / silk).
  const surfPointer = { target: null as [number, number] | null, at: [0.5, 0.36] as [number, number], presence: 0 };

  const draw = () => {
    derive();
    if (shared) host!.begin(width, height); else ownFrames!.begin();
    const fluid = settings.fluid;
    const texelsPerCell = source && textureHeight ? (layout.height / height) * textureHeight * map.scale[1] : 1;
    const lod = settings.sample === 'point' ? 0 : Math.max(0, Math.log2(Math.max(1, texelsPerCell)) - 0.5);
    if (mipsStale && source && (lod > 0 || settings.backdrop > 0)) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sourceTexture); gl.generateMipmap(gl.TEXTURE_2D);
      mipsStale = false;
    }
    const target = ensureCells();
    const u = cellProgram!.locations!, p = pixelProgram!.locations!;
    const hover = activeFieldHover(settings);
    const motion = !reduced();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.viewport(0, 0, target.columns, target.rows);
    gl.useProgram(cellProgram!.program);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sourceTexture); u1i(gl, u.uSource, 0);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, (stableOn ? stable?.velocity : fluidTextures[read]) ?? sourceTexture); u1i(gl, u.uFluid, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, trailTexture ?? sourceTexture); u1i(gl, u.uTrailMap, 3);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, (scopeOnGpu ? gpuMeasure?.scope : scopeTexture) ?? sourceTexture); u1i(gl, u.uScope, 6);
    const levelMap = levelsOnGpu && source && settings.levels === 'auto' ? gpuMeasure?.levels ?? null : null;
    gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, levelMap ?? sourceTexture); u1i(gl, u.uLevelMap, 11);
    u1f(gl, u.uLevelsFromMap, levelMap ? 1 : 0);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tapTexture ?? sourceTexture); u1i(gl, u.uTapMap, 7);
    u1f(gl, u.uTapOn, tapOn && source && photographic ? 1 : 0);
    gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, depthTexture ?? sourceTexture); u1i(gl, u.uDepthMap, 12);
    u1f(gl, u.uDepthOn, depthOn && wantsDepth() && source ? 1 : 0);
    u1f(gl, u.uScopeMode, scopeOn && settings.scope !== 'all' ? (settings.scope === 'subject' ? 1 : 2) : 0);
    u1f(gl, u.uFluidMode, stableOn ? 1 : 0);
    u1i(gl, u.uHoverMode, hover === 'fluid' ? 1 : hover === 'lantern' ? 2 : hover === 'trail' && trailUploaded ? 3 : hover === 'loupe' ? 4 : hover === 'reveal' ? 5 : 0);
    u1f(gl, u.uTrailAmount, settings.trail.strength);
    u3f(gl, u.uLight, lantern.at?.[0] ?? -1, lantern.at?.[1] ?? -1, lanternLike(hover) ? lantern.strength : 0);
    u3fv(gl, u.uTrail, trailUniform);
    u1f(gl, u.uLightRadius, settings.lantern.radius);
    u1f(gl, u.uLightGain, settings.lantern.strength);
    u1f(gl, u.uClock, isDeterministic() ? time : performance.now() / 1000);
    u1f(gl, u.uFlicker, motion ? 1 : 0);
    u2f(gl, u.uFluidTexel, 1 / Math.max(1, simWidth), 1 / Math.max(1, simHeight));
    u2f(gl, u.uResolution, width, height);
    const [pitchX, pitchY] = pitch();
    u2f(gl, u.uCell, pitchX, pitchY);
    u1f(gl, u.uCount, glyphCount);
    u1f(gl, u.uBlend, settings.blend === 'on' || (glyphCount <= 9 && (settings.blend === 'coarse' || (settings.blend === 'auto' && photographic))) ? 1 : 0);
    u4f(gl, u.uSourceMap, map.scale[0], map.scale[1], map.offset[0], map.offset[1]);
    u1i(gl, u.uScene, source ? 0 : sceneId(settings.scene));
    u1i(gl, u.uMark, FIELD_MARKS.indexOf(settings.mark));
    u1f(gl, u.uOrder, settings.glyphOrder === 'text' ? 1 : settings.glyphOrder === 'scatter' && settings.mark === 'glyph' ? 2 : 0);
    // Shape sampling needs a picture, glyphs read along the ramp, and cells big enough for their parts to differ.
    const shapeOn = settings.sample === 'shape' && !!source && settings.mark === 'glyph' && settings.glyphOrder !== 'text' && settings.glyphOrder !== 'scatter' && layout.height >= 8;
    if (shapeOn) {
      // The key is built again only when the settings, layout or font change, not every frame.
      if (shapesKeyFor !== settings || shapesKeyLayout !== layout || shapesKeyFont !== shapesFont) { shapesKeyFor = settings; shapesKeyLayout = layout; shapesKeyFont = shapesFont; shapesKey = `${atlasKey()}|${shapesFont}`; }
      const key = shapesKey;
      if (shapesFor !== key || !shapesTexture) {
        shapesFor = key;
        const shapes = fieldGlyphPainter.shapes(settings);
        gl.activeTexture(gl.TEXTURE9);
        shapesTexture ??= texture(gl.NEAREST);
        gl.bindTexture(gl.TEXTURE_2D, shapesTexture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 16, Math.max(1, shapes.length / 16), 0, gl.RED, gl.UNSIGNED_BYTE, shapes);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      }
    }
    gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, (shapeOn && shapesTexture) || sourceTexture); u1i(gl, u.uShapes, 9);
    u1f(gl, u.uShapeOn, shapeOn ? 1 : 0);
    // A part is a fifth of the cell's height, so it reads a level about log2(5) finer than the cell.
    u1f(gl, u.uShapeLod, Math.max(0, Math.log2(Math.max(1, texelsPerCell / 5)) - 0.5));
    u1f(gl, u.uShapeTone, SHAPE_TONE);
    u1f(gl, u.uShapeWindow, SHAPE_WINDOW);
    u1f(gl, u.uShapeGate, SHAPE_GATE);
    const words = settings.glyphOrder === 'text' && settings.textRepeat === 'row' ? fieldWords(settings.charset) : [];
    wordData.fill(0); wordData.set(words);
    u2fv(gl, u.uWords, wordData);
    u1f(gl, u.uWordCount, words.length / 2);
    u1f(gl, u.uScale, settings.scale);
    const zone = settings.clear;
    u4f(gl, u.uClear, zone ? zone.x : 0, zone ? zone.y : 0, zone ? zone.width : 0, zone ? zone.height : 0);
    u1f(gl, u.uClearFeather, zone ? zone.feather : 0.1);
    u1f(gl, u.uClearShape, zone && zone.shape === 'rect' ? 1 : 0);
    u1f(gl, u.uClearPointer, zone ? zone.pointer ?? 0 : 0);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, clearTexture ?? sourceTexture); u1i(gl, u.uClearMap, 8);
    const mapOn = clearOn && !!clearRects && !!clearTexture;
    u1f(gl, u.uClearMapOn, mapOn ? Math.min(1, Math.max(0, clearRects!.strength ?? 0.85)) : 0);
    u1f(gl, u.uClearBend, mapOn ? Math.min(1, Math.max(0, clearRects!.bend ?? 0.5)) * 0.035 : 0);
    u2f(gl, u.uClearTexel, 1 / Math.max(1, clearCols), 1 / Math.max(1, clearRows));
    u1f(gl, u.uStoreTone, pixelSurface > 0 ? 1 : 0);
    const nowMs = performance.now();
    pulseUniform.fill(0);
    for (let i = 0; i < pulses.length; i++) {
      const pulse = pulses[i], offset = i * 4;
      pulseUniform[offset] = pulse.x; pulseUniform[offset + 1] = pulse.y;
      pulseUniform[offset + 2] = (nowMs - pulse.born) / 1000; pulseUniform[offset + 3] = pulse.strength;
    }
    u4fv(gl, u.uPulse, pulseUniform);
    u3fv(gl, u.uInk, inkColor);
    u3fv(gl, u.uRamp, rampData);
    u1f(gl, u.uRampCount, settings.color === 'source' ? 0 : settings.ramp.length);
    u3fv(gl, u.uHighlight, highlightColor);
    u1f(gl, u.uHighlightAuto, settings.highlight === 'auto' ? 1 : 0);
    u4fv(gl, u.uBackground, backgroundColor);
    u1f(gl, u.uBrightness, settings.brightness);
    u1f(gl, u.uContrast, settings.contrast);
    u1f(gl, u.uGamma, settings.gamma);
    u1f(gl, u.uInvert, settings.invert ? 1 : 0);
    u1f(gl, u.uVignette, settings.vignette);
    u1f(gl, u.uSourceColor, settings.color === 'source' ? 1 : 0);
    u1f(gl, u.uRefraction, fluid ? fluid.refraction * (motion ? 1 : 0.25) : 0);
    u1f(gl, u.uGlow, fluid ? fluid.glow : 0);
    u1f(gl, u.uTime, time);
    u1f(gl, u.uDrift, motion ? settings.drift : 0);
    u1f(gl, u.uFluidOn, fluid && hover === 'fluid' && (fluidTextures.length || stableOn) ? 1 : 0);
    u1f(gl, u.uLod, lod);
    u1f(gl, u.uSaturation, settings.saturation);
    u1f(gl, u.uShade, settings.shade);
    u1f(gl, u.uBackdrop, source ? settings.backdrop : 0);
    u2f(gl, u.uLevels, source && settings.levels === 'auto' ? levels[0] : 0, source && settings.levels === 'auto' ? levels[1] : 1);
    if (effects.length) setEffectUniforms(cellProgram!.locations!);
    gl.bindVertexArray(vertexArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (target.glow) { gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, target.glow); gl.generateMipmap(gl.TEXTURE_2D); }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(pixelProgram!.program);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlasTexture); u1i(gl, p.uAtlas, 1);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, target.ink); u1i(gl, p.uCells, 4);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, target.under); u1i(gl, p.uUnder, 5);
    u2f(gl, p.uResolution, width, height);
    u2f(gl, p.uCell, layout.width, layout.height);
    u2f(gl, p.uPitch, pitchX, pitchY);
    u1f(gl, p.uColumns, layout.columns);
    u1f(gl, p.uDotScale, settings.dotScale);
    u2f(gl, p.uDir, Math.cos((settings.markAngle * Math.PI) / 180), Math.sin((settings.markAngle * Math.PI) / 180));
    u1i(gl, p.uMark, FIELD_MARKS.indexOf(settings.mark));
    u1i(gl, p.uSurface, pixelSurface);
    u2f(gl, p.uSurfaceInfo, time, pixelRatio);
    u4f(gl, p.uLine, settings.linePitch, settings.lineWeight, settings.sparkle, 0);
    u4f(gl, p.uInlay, settings.accents, settings.shuffle, Math.floor(time * 7), glyphsOf(settings.charset).length);
    u1f(gl, p.uSourceColor, settings.color === 'source' ? 1 : 0);
    u3fv(gl, p.uRamp, rampData);
    u1f(gl, p.uRampCount, settings.color === 'source' ? 0 : settings.ramp.length);
    u4f(gl, p.uFade, inkColor[0], inkColor[1], inkColor[2], settings.mark === 'inlay' || (settings.glyphOrder !== 'tone' && settings.mark === 'glyph') ? 1 : 0);
    const post = settings.post;
    gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, target.glow ?? sourceTexture); u1i(gl, p.uGlow, 10);
    if (settings.mark === 'blue-noise' && !blueNoiseLoaded) {
      const bn = fieldGlyphPainter.blueNoise(() => { if (!destroyed) { dirty = true; wake(); } });
      if (bn) {
        blueNoiseTexture ??= texture(gl.NEAREST);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, blueNoiseTexture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, bn.size, bn.size, 0, gl.RED, gl.UNSIGNED_BYTE, bn.data);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        blueNoiseLoaded = true;
      } else if (!blueNoiseTexture) {
        // Bind a deterministic 4x4 Bayer fallback tiled across 128x128 while async Void-and-Cluster blue noise loads — never `sourceTexture`.
        const fallback = getBlueNoiseFallback();
        blueNoiseTexture = texture(gl.NEAREST);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, blueNoiseTexture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, fallback.size, fallback.size, 0, gl.RED, gl.UNSIGNED_BYTE, fallback.data);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      }
    }
    if (blueNoiseTexture) {
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, blueNoiseTexture); u1i(gl, p.uBlueNoise, 3);
    }
    u4f(gl, p.uPost, target.glow ? post.bloom : 0, post.bloomRadius, post.scanlines, post.grain);
    u4f(gl, p.uPost2, post.chroma, post.curvature, time, 2);
    const tint = post.tint ? parseFieldColor(post.tint) : null;
    u4f(gl, p.uPost3, post.vignette, post.glitch, post.dust, tint ? post.tintAmount : 0);
    u4f(gl, p.uTint, tint?.[0] ?? 0, tint?.[1] ?? 0, tint?.[2] ?? 0, ['color', 'multiply', 'screen', 'overlay'].indexOf(post.tintBlend));
    if (pixelSurface > 0) {
      const sp = p;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sourceTexture); u1i(gl, sp.uSurfSource, 0);
      u4f(gl, sp.uSurfSourceMap, map.scale[0], map.scale[1], map.offset[0], map.offset[1]);
      u1i(gl, sp.uSurfScene, source ? 0 : sceneId(settings.scene));
      u1f(gl, sp.uSurfScale, settings.scale);
      u4f(gl, sp.uSurfClear, zone ? zone.x : 0, zone ? zone.y : 0, zone ? zone.width : 0, zone ? zone.height : 0);
      u4f(gl, sp.uSurfClearInfo, zone ? zone.feather : 0.1, zone && zone.shape === 'rect' ? 1 : 0, zone ? zone.pointer ?? 0 : 0, 0);
      u4fv(gl, sp.uSurfPulse, pulseUniform);
      gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, clearTexture ?? sourceTexture); u1i(gl, sp.uSurfClearMap, 8);
      u1f(gl, sp.uSurfClearMapOn, mapOn ? Math.min(1, Math.max(0, clearRects!.strength ?? 0.85)) : 0);
      u4f(gl, sp.uSurfTone, settings.brightness, settings.contrast, settings.gamma, settings.invert ? 1 : 0);
      u3f(gl, sp.uSurfPointer, surfPointer.at[0], surfPointer.at[1], surfPointer.presence);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (shared) host!.present(view!, width, height);
  };

  // The first frame draws even off screen, so a field mounted ahead of the viewport is ready when it scrolls in.
  // The page's visibility as the visibility listener last saw it, not read from the document every frame.
  let pageHidden = typeof document !== 'undefined' && document.hidden;
  // Behind a full-screen modal a field keeps its last frame and stops; the dialog's close wakes it.
  const drawable = () => !destroyed && !lost && !failed && !empty && ((visible && !coveredByModal(canvas)) || readyPending) && !pageHidden;
  function setEffects(next: readonly FieldEffect[]) {
    unsubscribeEffects.forEach(stop => stop());
    effects = next.slice(0, MAX_FIELD_EFFECTS);
    const redrawForParams = () => { dirty = true; wake(); };
    unsubscribeEffects = effects.map(effect => effect.subscribe(redrawForParams));
    if (!effects.length) { fx.target = null; fx.presence = 0; fx.taps = []; fx.vel = [0, 0]; fx.down = false; fx.pressed = 0; }
  }
  // The pointer effects read: it follows the real one closely and fades in and out over about 150 ms. True while it moves.
  function stepEffectPointer(dt: number) {
    const goal = fx.target && !paused ? 1 : 0;
    let moving = false;
    if (fx.target) {
      if (fx.presence === 0) fx.at = [...fx.target];
      const k = 1 - Math.exp(-dt / 0.035);
      const dx = fx.target[0] - fx.at[0], dy = fx.target[1] - fx.at[1];
      if (Math.abs(dx) + Math.abs(dy) > 1e-4) { fx.at = [fx.at[0] + dx * k, fx.at[1] + dy * k]; moving = true; }
      // The pointer's velocity in uv per second, smoothed over ~80 ms so it reads as a hand's motion, not the event rate.
      const kv = 1 - Math.exp(-dt / 0.08);
      fx.vel = [fx.vel[0] + (dx * k / dt - fx.vel[0]) * kv, fx.vel[1] + (dy * k / dt - fx.vel[1]) * kv];
    } else { const kv = Math.exp(-dt / 0.12); fx.vel = [fx.vel[0] * kv, fx.vel[1] * kv]; }
    if (Math.abs(fx.vel[0]) + Math.abs(fx.vel[1]) > 2e-3) moving = true; else fx.vel = [0, 0];
    const press = fx.down ? 1 : 0;
    if (fx.pressed !== press) {
      const step = dt / 0.12;
      fx.pressed = press > fx.pressed ? Math.min(1, fx.pressed + step) : Math.max(0, fx.pressed - step);
      moving = true;
    }
    if (fx.taps.length) {
      const now = performance.now();
      fx.taps = fx.taps.filter(t => now - t.born < FX_TAP_LIFE);
      if (fx.taps.length) moving = true;
    }
    if (fx.presence !== goal) {
      const step = dt / 0.15;
      fx.presence = goal > fx.presence ? Math.min(goal, fx.presence + step) : Math.max(goal, fx.presence - step);
      moving = true;
    }
    return moving;
  }
  function setEffectUniforms(at: Record<string, WebGLUniformLocation | null>) {
    u4fv(gl, at.uFx, effectUniforms(effects, fx.data));
    u4f(gl, at.uFxPointer, fx.at[0], fx.at[1], fx.presence, reduced() ? 0 : 1);
    u1f(gl, at.uFxTime, time);
    const now = performance.now(), data = fx.tapData;
    data.fill(0);
    fx.taps.forEach((t, i) => { data[i * 4] = t.x; data[i * 4 + 1] = t.y; data[i * 4 + 2] = (now - t.born) / 1000; data[i * 4 + 3] = t.strength; });
    u4fv(gl, at.uFxTaps, data);
    u4f(gl, at.uFxMotion, fx.vel[0], fx.vel[1], fx.pressed, fx.taps.length);
  }
  setEffects(effects);
  const resumeUncovered = () => { dirty = true; wake(); };
  const frame = (now: number) => {
    raf = false;
    if (!drawable()) { if (visible && !readyPending && !destroyed && coveredByModal(canvas)) whenUncovered(canvas, resumeUncovered); return; }
    const frameBegan = performance.now();
    const elapsed = (now - last) / 1000;
    const dt = Math.min(1 / 30, Math.max(1 / 480, elapsed));
    last = now;
    frameCost = frameCost * 0.9 + Math.min(elapsed, 0.25) * 0.1;
    slowFrames = frameCost > 1 / 24 ? slowFrames + 1 : 0;
    try {
      // Through the shared context, the page's render scale gives way first; a field stops its ambient motion only past that.
      // At the lowest scale and still over budget, ambient motion stops at once rather than after another second of slow frames.
      // Disabled in deterministic mode or when `disableAdaptiveDegradation` is active so video frames always render at 1.0x.
      if (!isDeterministic() && !getRenderMode().disableAdaptiveDegradation) {
        if (frames().overloaded && degraded < 2 && slowFrames > 10) degraded = 2;
        if (slowFrames > 45 && degraded < 2 && frames().atMinimum) {
          slowFrames = 0;
          degraded++;
          if (degraded === 1 && pixelRatio > 1) { settings = { ...settings, maxPixelRatio: 1 }; measure(); }
          else degraded = 2;
        }
      }
      const compiled = programsReady();
      const moving = animated();
      if (moving) time += dt * settings.speed;
      // A live canvas is new every frame it is drawn: it uploads and redraws at the display's rate, like a playing video.
      if (live && source && !(source instanceof HTMLVideoElement) && !paused) { uploadSource(); dirty = true; }
      if (source instanceof HTMLVideoElement && source.readyState >= 2 && videoFresh) {
        if (!('requestVideoFrameCallback' in source)) videoFresh = true; else videoFresh = false;
        uploadSource();
        videoFrames++;
        dirty = true;
      }
      const hover = activeFieldHover(settings);
      let simulating = hover === 'fluid' && (pending !== null || now < activeUntil);
      if (simulating) stepFluid(dt, now);
      else pending = null;
      if (lanternLike(hover)) simulating = stepLantern(dt, now) || simulating;
      // Draw once more after the wake settles, so the last frame is clean.
      if (hover === 'trail') { const wasActive = !!inkTrail?.active; simulating = stepTrail(dt) || simulating; if (wasActive && !inkTrail?.active) dirty = true; }
      if (waves.length || tapOn) { simulating = stepTap(dt) || simulating; if (!tapOn) dirty = true; }
      if (effects.length && stepEffectPointer(dt)) simulating = true;
      // Smoothly ease pointer presence & position for luxury material key lighting (mercury / prism / foil / silk).
      if (surfPointer.target || surfPointer.presence > 0) {
        const goal = surfPointer.target && !paused ? 1 : 0;
        if (surfPointer.target) {
          const k = 1 - Math.exp(-dt / 0.045);
          surfPointer.at = [surfPointer.at[0] + (surfPointer.target[0] - surfPointer.at[0]) * k, surfPointer.at[1] + (surfPointer.target[1] - surfPointer.at[1]) * k];
        }
        const kp = 1 - Math.exp(-dt / (goal ? 0.06 : 0.18));
        surfPointer.presence += (goal - surfPointer.presence) * kp;
        if (Math.abs(goal - surfPointer.presence) < 1e-3) surfPointer.presence = goal;
        if (settings.surface === 'mercury' || settings.surface === 'prism' || settings.surface === 'foil' || settings.surface === 'silk') simulating = true;
      }
      if (pulses.length) {
        for (let i = pulses.length - 1; i >= 0; i--) if (now - pulses[i].born >= 2400) pulses.splice(i, 1);
        simulating = true;
        if (!pulses.length) dirty = true;
      }
      if (clearRects) pollClear();
      if (compiled && (simulating || dirty || (moving && now - drawnAt >= ambientMs * ambientFactor()))) {
        draw();
        drawnAt = now;
        dirty = false;
        if (readyPending && !pendingSurfaceLoad && !pendingLookLoad && (!sourceToken || source)) { readyPending = false; resolveReady(); }
      }
      if (moving || simulating || pending || !compiled || (live && source && !paused)) { raf = true; requestFieldFrame(frame); }
      if (ownFrames && !lost) ownFrames.end(now, performance.now() - frameBegan);
    } catch (error) {
      failed = true;
      report(error);
    }
  };
  function renderSync() {
    if (destroyed || lost || failed) return;
    if (empty) measure();
    if (empty || !width) return;
    try {
      if (programsReady(true)) {
        if (live && source && !(source instanceof HTMLVideoElement)) uploadSource();
        if (clearRects) pollClear();
        draw();
        dirty = false;
        if (readyPending && !pendingSurfaceLoad && !pendingLookLoad && (!sourceToken || source)) { readyPending = false; resolveReady(); }
      }
    } catch (error) {
      failed = true;
      report(error);
    }
  }
  function wake() {
    if (isDeterministic()) {
      if (dirty) renderSync();
      return;
    }
    if (raf || !drawable()) return;
    last = performance.now();
    raf = true;
    requestFieldFrame(frame);
  }

  const toField = (clientX: number, clientY: number): [number, number] | null => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (clientX - rect.left) / rect.width, y = (clientY - rect.top) / rect.height;
    if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) return null;
    return [x, 1 - y];
  };
  const moveTo = (point: [number, number] | null) => {
    if (onHoverCb) {
      if (point && point[0] >= 0 && point[0] <= 1 && point[1] >= 0 && point[1] <= 1) {
        const rect = canvas.getBoundingClientRect();
        const uvX = point[0], uvY = 1 - point[1];
        onHoverCb({ x: uvX * rect.width, y: uvY * rect.height, uvX, uvY, active: true });
      } else {
        onHoverCb({ x: NaN, y: NaN, uvX: -1, uvY: -1, active: false });
      }
    }
    if (point && !paused) {
      surfPointer.target = [point[0], 1 - point[1]];
      if (surfPointer.presence === 0) surfPointer.at = [point[0], 1 - point[1]];
      if (settings.surface === 'mercury' || settings.surface === 'prism' || settings.surface === 'foil' || settings.surface === 'silk') wake();
    } else {
      surfPointer.target = null;
      if (surfPointer.presence > 0 && (settings.surface === 'mercury' || settings.surface === 'prism' || settings.surface === 'foil' || settings.surface === 'silk')) wake();
    }
    if (effects.length && !paused) { fx.target = point ? [point[0], 1 - point[1]] : null; wake(); }
    const hover = activeFieldHover(settings);
    if (hover === 'none' || isShaderHover(hover) || paused) { previous = null; lantern.target = null; return; }
    if (lanternLike(hover)) {
      lantern.target = point ? [point[0], 1 - point[1]] : null;
      previous = null;
      wake();
      return;
    }
    if (hover === 'trail') {
      const trail = ensureTrail();
      if (!trail) return;
      if (point) trail.move(point[0], 1 - point[1], settings.trail.radius, performance.now());
      else trail.leave();
      previous = null;
      wake();
      return;
    }
    if (!point) { previous = null; return; }
    if (previous) pending = pending ? { from: pending.from, to: point } : { from: previous, to: point };
    previous = point;
    wake();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.type === 'pointerdown') onPointerDown(event);
    const point = toField(event.clientX, event.clientY);
    if (target === window) pointerClient.inside = !!point;
    moveTo(point);
  };
  const onPointerLeave = () => {
    previous = null;
    inkTrail?.leave();
    if (onHoverCb) onHoverCb({ x: NaN, y: NaN, uvX: -1, uvY: -1, active: false });
    if (fx.target) { fx.target = null; wake(); }
    if (lantern.target) { lantern.target = null; wake(); }
  };
  let target: HTMLElement | Window = options.interactionTarget ?? window;
  // The page's one pointer listener serves every field (an element in a shadow root or another document is listened to directly).
  // A field scrolled out of reach skips moves elsewhere on the page, once the pointer has left it.
  let pointerClient: PointerClient = { target, move: onPointerMove, leave: onPointerLeave, near: () => visible };
  let unwatchPointer = watchPointer(pointerClient);
  const unwatch: (() => void)[] = [() => unwatchPointer()];
  // A press on a photo or video sends a tap through it; presses arrive through the page's one pointer listener.
  function onPointerDown(press: PointerEvent) {
    if (press.button !== 0 || destroyed) return;
    if (typeof Element !== 'undefined' && press.target instanceof Element && press.target.closest('button, a, input, select, summary, textarea, label')) return;
    const point = toField(press.clientX, press.clientY);
    if (!point || point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1) return;
    const uvX = point[0], uvY = 1 - point[1];
    if (onClickCb) {
      const rect = canvas.getBoundingClientRect();
      onClickCb({ x: uvX * rect.width, y: uvY * rect.height, uvX, uvY, event: press });
    }
    const clickStrength = typeof clickOpts?.strength === 'number' && Number.isFinite(clickOpts.strength) ? Math.max(0, clickOpts.strength) : 1;
    if (effects.length && !paused) { fx.down = true; recordTap(uvX, uvY, clickStrength); }
    if (customClick || settings.tap === 'none' || isShaderTap(settings.tap) || paused || reduced()) return;
    if (!source || !photographic) {
      // Allow explicit `tap: 'ring'` / `click: 'ring'` AND default `tap: 'surface'` on scene-only fields (no media source).
      if (settings.tap === 'ring' || (!source && settings.tap === 'surface')) { pulses = [...pulses, { x: uvX, y: uvY, born: performance.now(), strength: clickStrength }].slice(-4); dirty = true; wake(); }
      return;
    }
    if (settings.tap === 'surface') startTap(uvX, uvY, clickStrength);
    else { pulses = [...pulses, { x: uvX, y: uvY, born: performance.now(), strength: clickStrength }].slice(-4); dirty = true; wake(); }
  }

  const onResize = () => { const resized = measure(); measureClear(); if (clearRects) { clearStale = true; dirty = true; } if (resized || dirty) wake(); };
  let unobserveClear = clearElement ? observeSize(clearElement.element, onResize) : () => {};
  unwatch.push(observeSize(canvas, onResize), () => unobserveClear());
  const release = () => { if (fx.down) { fx.down = false; wake(); } };
  if (typeof addEventListener === 'function') {
    addEventListener('pointerup', release, { passive: true }); addEventListener('pointercancel', release, { passive: true });
    unwatch.push(() => { removeEventListener('pointerup', release); removeEventListener('pointercancel', release); });
  }
  // Paused only well off screen: a field scrolling in is already drawing, and a paused one keeps its last frame on its canvas.
  unwatch.push(observeView(canvas, '25% 0px', entry => { visible = entry.isIntersecting; if (visible) { dirty = true; wake(); } }));
  unwatch.push(watchVisibility(() => { pageHidden = document.hidden; if (!pageHidden) { dirty = true; wake(); } }));
  unwatch.push(watchMotionPreference(() => { reducedMotion = !!reducedQuery?.matches; dirty = true; wake(); }));
  unwatch.push(watchFonts(onFontsLoaded));
  unwatch.push(watchDialogClose(() => { if (visible) { dirty = true; wake(); } }));
  syncScroll();
  unwatch.push(() => { clearElement = null; clearRects = null; syncScroll(); });

  const onLost = (event?: Event) => { event?.preventDefault(); lost = true; if (!shared) forgetState(); if (raf) cancelFieldFrame(frame); raf = false; };
  const onRestored = () => {
    lost = false;
    if (shared) gl = host!.gl; else forgetState();
    ownFrames?.reset();
    shaders.length = 0; vertexShader = null; atlasEntry = null;
    cellProgram = pixelProgram = fluidProgram = null; cells = null;
    fluidTextures = []; fluidBuffers = []; stable = null; stableOn = false; trailTexture = null; inkTrail = null; trailUploaded = false; scopeTexture = null; scopeOn = false; depthTexture = null; depthOn = false; depthSource = null; tapTexture = null; waves = []; tapPixels = new Uint8Array(0); tapOn = false;
    forgetFieldMeasure(gl); gpuMeasure = undefined; levelsOnGpu = scopeOnGpu = false;
    clearTexture = null; clearOn = false; clearCols = clearRows = 0; clearStale = true;
    try { init(); dirty = true; wake(); } catch (error) { report(error); }
  };
  const client: FieldClient = {
    lost: () => onLost(), restored: onRestored, rescale: () => { if (measure()) wake(); },
    size: () => [width, height],
    bytes: () => {
      const texel = packed ? 4 : 8;
      return width * height * 4 + sourceBytes + (cells ? cells.columns * cells.rows * (texel * 2 + (cells.glow ? 16 / 3 : 0)) : 0)
        + simWidth * simHeight * texel * (stableOn ? 6 : fluidTextures.length) + (inkTrail ? inkTrail.width * inkTrail.height * 4 : 0);
    },
  };
  if (shared) host!.join(client);
  else {
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
  }

  const dropVideo = () => {
    if (ownedVideo) {
      ownedVideo.pause();
      ownedVideo.removeAttribute('src');
      ownedVideo.load();
      ownedVideo = null;
    }
    if (videoCallback && source instanceof HTMLVideoElement && 'cancelVideoFrameCallback' in source) (source as HTMLVideoElement & { cancelVideoFrameCallback(id: number): void }).cancelVideoFrameCallback(videoCallback);
    videoCallback = 0;
  };
  const dropBitmap = () => {
    ownedBitmap?.close();
    ownedBitmap = null;
  };
  const watchVideo = (video: HTMLVideoElement) => {
    const withFrames = video as HTMLVideoElement & { requestVideoFrameCallback?(callback: () => void): number };
    if (!withFrames.requestVideoFrameCallback) return;
    const next = () => {
      if (destroyed || source !== video) return;
      videoFresh = true;
      wake();
      videoCallback = withFrames.requestVideoFrameCallback!(next);
    };
    videoCallback = withFrames.requestVideoFrameCallback(next);
  };
  type Loaded = { element: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap; owned: boolean; natural?: [number, number] };
  // Decoding and scaling run off the main thread; only the small result is uploaded.
  const decodeBlob = async (blob: Blob | HTMLImageElement, keepSize = false): Promise<Loaded> => {
    const full = await createImageBitmap(blob, { premultiplyAlpha: 'none' });
    const natural: [number, number] = [full.width, full.height];
    // An <img> keeps its full size, as it did when the element itself was drawn: only its decoding moves off the thread.
    if (keepSize) return { element: full, owned: true, natural };
    // Larger images are scaled down to what the cells can show; the field samples a mip level near one texel per cell.
    const scale = fieldSourceScale(full.width, full.height, width, height, layout.height, settings.fit);
    if (scale === 1) return { element: full, owned: true, natural };
    try {
      const small = await createImageBitmap(full, {
        resizeWidth: Math.max(1, Math.round(full.width * scale)), resizeHeight: Math.max(1, Math.round(full.height * scale)), resizeQuality: 'medium', premultiplyAlpha: 'none',
      });
      return { element: small, owned: true, natural };
    } finally {
      full.close();
    }
  };
  const loadImage = (url: string) => new Promise<Loaded>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve({ element: image, owned: false });
    image.onerror = () => reject(new Error('The glyph field could not load this image.'));
    image.src = url;
  });
  const load = async (input: FieldSource): Promise<Loaded> => {
    if (typeof input !== 'string') {
      if (input instanceof HTMLImageElement) {
        // An <img> that has never been painted (hidden while the field draws it, below the fold) would be decoded on first
        // use: in the upload, on the main thread. decode() and a bitmap do it off the thread.
        if (!input.complete) await input.decode();
        // Its file again, from the HTTP cache, decodes on a worker thread; a bitmap made from the element itself is copied on
        // this one. Only from the page's own origin, which a Content-Security-Policy of 'self' lets it read: another origin's
        // image would need CORS and connect-src, so it is read from the element.
        const url = input.currentSrc || input.src;
        const own = (() => { try { return typeof location !== 'undefined' && new URL(url, location.href).origin === location.origin; } catch { return false; } })();
        if (url && own && !refetchBlocked && typeof fetch === 'function' && typeof createImageBitmap === 'function' && !/\.svgz?(\?|#|$)/i.test(url)) {
          let blob: Blob | null = null;
          // A policy or the network refusing it: read from the element, here and from now on.
          try { const response = await fetch(url); if (response.ok) blob = await response.blob(); } catch { refetchBlocked = true; }
          if (blob?.size && !/svg/i.test(blob.type)) {
            try { return await decodeBlob(blob, true); } catch { /* A format only an image element draws. */ }
          }
        }
        await input.decode().catch(() => {});
        if (typeof createImageBitmap === 'function' && input.naturalWidth) {
          try { return await decodeBlob(input, true); } catch { /* An SVG or a format only an image element draws. */ }
        }
        return { element: input, owned: false };
      }
      if (input instanceof HTMLVideoElement && input.readyState < 2) return new Promise((resolve, reject) => {
        input.addEventListener('loadeddata', () => resolve({ element: input, owned: false }), { once: true });
        input.addEventListener('error', () => reject(new Error('The glyph field could not load this video.')), { once: true });
      });
      return { element: input, owned: false };
    }
    if (VIDEO.test(input)) return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous'; video.muted = true; video.loop = true; video.playsInline = true; video.preload = 'auto';
      video.addEventListener('loadeddata', () => { void video.play().catch(() => {}); resolve({ element: video, owned: true }); }, { once: true });
      video.addEventListener('error', () => reject(new Error('The glyph field could not load this video.')), { once: true });
      video.src = input;
    });
    if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') return loadImage(input);
    let blob: Blob;
    try {
      blob = await (await fetch(input).then(response => {
        if (!response.ok) throw new Error('The glyph field could not load this image.');
        return response;
      })).blob();
    } catch (error) {
      // A policy that blocks fetch can still allow images; a missing file fails the same way either way.
      if (error instanceof Error && error.message.startsWith('The glyph field')) throw error;
      return loadImage(input);
    }
    if (!/svg/i.test(blob.type)) {
      try { return await decodeBlob(blob); } catch { /* A format this browser decodes only in an image element. */ }
    }
    const local = URL.createObjectURL(blob);
    try { return await loadImage(local); } finally { URL.revokeObjectURL(local); }
  };
  const apply = (loaded: Loaded, input: FieldSource, token: number) => {
    const { element, owned } = loaded;
    if (destroyed || token !== sourceToken) {
      if (owned && element instanceof HTMLVideoElement) { element.pause(); element.removeAttribute('src'); element.load(); }
      else if (owned) (element as ImageBitmap).close();
      return;
    }
    if (element !== source) { dropVideo(); dropBitmap(); }
    ownedVideo = owned && element instanceof HTMLVideoElement ? element : null;
    if (owned && !(element instanceof HTMLVideoElement)) ownedBitmap = element as ImageBitmap;
    const fresh = element !== source;
    source = element;
    photographic = typeof input === 'string' || input instanceof HTMLImageElement || input instanceof HTMLVideoElement;
    textureHeight = element instanceof HTMLVideoElement ? element.videoHeight : element instanceof HTMLImageElement ? element.naturalHeight : element.height;
    sourceWidth = loaded.natural?.[0] ?? (element instanceof HTMLVideoElement ? element.videoWidth : element instanceof HTMLImageElement ? element.naturalWidth : element.width);
    sourceHeight = loaded.natural?.[1] ?? textureHeight;
    videoFresh = true;
    if (fresh) levelsAt = scopeAt = -Infinity;
    if (element instanceof HTMLVideoElement && fresh) watchVideo(element);
    if (!lost) uploadSource();
    dirty = true;
    wake();
  };
  const fail = (token: number, error: unknown) => {
    if (readyPending && token === sourceToken) { readyPending = false; resolveReady(); }
    report(error);
  };
  // An already decoded source (a canvas a component paints each frame, a bitmap, a loaded video) is taken at once,
  // so a redraw in the same task draws it.
  const decoded = (input: FieldSource) => typeof input !== 'string'
    && !(typeof HTMLImageElement !== 'undefined' && input instanceof HTMLImageElement) && !(input instanceof HTMLVideoElement && input.readyState < 2);
  const setSource = (input: FieldSource | null): Promise<void> => {
    const token = ++sourceToken;
    if (!input) {
      dropVideo(); dropBitmap();
      source = null; sourceWidth = sourceHeight = textureHeight = sourceBytes = 0;
      photographic = false;
      dirty = true; wake();
      return Promise.resolve();
    }
    if (decoded(input)) {
      try { apply({ element: input as Loaded['element'], owned: false }, input, token); } catch (error) { fail(token, error); }
      return Promise.resolve();
    }
    return load(input).then(loaded => apply(loaded, input, token), error => fail(token, error));
  };

  init();
  measureClear();
  const initialSource = options.source ?? null;
  if (initialSource) { sourceToken = 1; void setSource(initialSource); } else wake();

  return {
    canvas,
    ready,
    get settings() { return settings; },
    update(next: GlyphFieldOptions) {
      const before = settings;
      const { element, rest } = splitClear(next);
      if ('clear' in next && clearElement?.element !== element?.element) {
        unobserveClear();
        clearElement = element;
        unobserveClear = element ? observeSize(element.element, onResize) : () => {};
        syncScroll();
      } else if ('clear' in next) { clearElement = element; syncScroll(); }
      if ('clear' in next) {
        const rects = isRects(next.clear) ? next.clear : null;
        if (rects !== clearRects) { clearRects = rects; clearStale = true; dirty = true; syncScroll(); wake(); }
      }
      settings = normalizeFieldSettings(element ? { ...rest, clear: settings.clear } : rest, settings);
      measureClear();
      if (next.label !== undefined) canvas.setAttribute('aria-label', next.label);
      if ('onError' in next) onError = next.onError;
      if ('interactionTarget' in next) {
        const nextTarget: HTMLElement | Window = next.interactionTarget ?? window;
        if (nextTarget !== target) {
          unwatchPointer();
          target = nextTarget;
          pointerClient = { target, move: onPointerMove, leave: onPointerLeave, near: () => visible };
          unwatchPointer = watchPointer(pointerClient);
        }
      }
      if (settings.maxPixelRatio !== before.maxPixelRatio) measure();
      if (settings.charset !== before.charset || settings.cellSize !== before.cellSize || settings.cellAspect !== before.cellAspect
        || settings.font !== before.font || settings.fontWeight !== before.fontWeight || settings.glyphScale !== before.glyphScale
        || settings.calibrateCharset !== before.calibrateCharset || (settings.calibrateCharset && settings.glyphOrder !== before.glyphOrder)) {
        buildAtlas();
        awaitFont();
      }
      if (settings.levels !== before.levels) { measureLevels(); }
      if (settings.scope !== before.scope && !lost) { measureScope(); scopeAt = performance.now(); }
      if ((settings.depth !== before.depth || settings.tap !== before.tap) && !lost) { measureDepth(); }
      const wasFluid = !!before.fluid && activeFieldHover(before) === 'fluid';
      const fluidChanged = wasFluid !== wantsFluid() || (settings.fluid && before.fluid && settings.fluid.resolution !== before.fluid.resolution);
      if (fluidChanged) resizeFluid();
      if ('source' in next) void setSource(next.source ?? null);
      if ('live' in next) live = !!next.live;
      if ('effects' in next) ownEffects = next.effects ?? [];
      if ('hover' in next) customHover = isFieldEffect(next.hover) ? next.hover : null;
      if ('click' in next) customClick = isFieldEffect(next.click) ? next.click : null;
      else if ('tap' in next) customClick = isFieldEffect(next.tap) ? next.tap : null;
      if ('hoverOptions' in next) hoverOpts = next.hoverOptions;
      if ('clickOptions' in next) clickOpts = next.clickOptions;
      if ('onClick' in next) onClickCb = next.onClick;
      if ('onHover' in next) onHoverCb = next.onHover;
      const composed = composeEffects();
      let rebuilt = false;
      if (!sameEffects(composed, effects)) {
        const recompile = !sameEffectProgram(composed, effects);
        setEffects(composed);
        if (recompile && !lost) { buildPrograms(); measureDepth(); rebuilt = true; }
      }
      // The pixel pass is built for its mark and surface finish: another mark or surface builds (or finds) that one's.
      if (!rebuilt && (settings.mark !== before.mark || settings.surface !== before.surface || postOn(settings) !== pixelPost) && !lost) {
        linkPixelPass();
      }
      const nextDet = resolveDeterministicTime(settings);
      if (nextDet !== undefined) {
        if (raf) { cancelFieldFrame(frame); raf = false; }
        time = nextDet + seedOffset(settings.seed);
      } else if (('time' in next || 'frame' in next) && resolveDeterministicTime(before) !== undefined) {
        manualSeek = false;
      }
      dirty = true;
      wake();
    },
    setSource,
    pointer(x: number | null, y = 0) {
      if (x === null) { moveTo(null); return; }
      const rect = canvas.getBoundingClientRect();
      moveTo(toField(rect.left + x, rect.top + y));
    },
    redraw() {
      if (destroyed || lost || failed || !width) return;
      if (!readyPending && coveredByModal(canvas)) { dirty = true; whenUncovered(canvas, resumeUncovered); return; }
      try {
        // This frame is now on the canvas: the frame loop need not draw it again (a kit surface redraws each frame it paints).
        // Before the first frame, programs still compiling in parallel are not waited for: the loop draws as soon as they link.
        if (programsReady(!(readyPending && (shared ? host!.canCompileInParallel : !!parallel)))) {
          // A live source is read now, in the task that rendered it.
          if (live && source && !(source instanceof HTMLVideoElement)) uploadSource();
          draw();
          if (!readyPending) dirty = false;
        }
      } catch (error) {
        failed = true;
        report(error);
      }
    },
    pulse(options: { x?: number; y?: number; element?: Element; strength?: number } = {}) {
      if (destroyed || reduced()) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      let x = options.x ?? rect.width / 2, y = options.y ?? rect.height / 2;
      if (options.element) {
        const box = options.element.getBoundingClientRect();
        x = box.left + box.width / 2 - rect.left; y = box.top + box.height / 2 - rect.top;
      }
      const strength = Math.max(0, Math.min(2, options.strength ?? 1));
      recordTap(x / rect.width, y / rect.height, strength);
      if (isShaderTap(settings.tap)) return;
      if (settings.tap === 'surface' && source && photographic) { startTap(x / rect.width, y / rect.height, strength); return; }
      pulses = [...pulses, { x: x / rect.width, y: y / rect.height, born: performance.now(), strength }].slice(-4);
      dirty = true;
      wake();
    },
    play() {
      paused = false;
      manualSeek = false;
      if (resolveDeterministicTime(settings) !== undefined) {
        settings = { ...settings, time: undefined, frame: undefined };
      }
      if (source instanceof HTMLVideoElement) void source.play().catch(() => {});
      dirty = true; wake();
    },
    resume() {
      paused = false;
      manualSeek = false;
      if (resolveDeterministicTime(settings) !== undefined) {
        settings = { ...settings, time: undefined, frame: undefined };
      }
      if (source instanceof HTMLVideoElement) void source.play().catch(() => {});
      dirty = true; wake();
    },
    pause() {
      paused = true;
      if (source instanceof HTMLVideoElement) source.pause();
    },
    seek(seconds: number) {
      if (destroyed || typeof seconds !== 'number' || !Number.isFinite(seconds)) return;
      manualSeek = true;
      if (raf) { cancelFieldFrame(frame); raf = false; }
      time = seconds + seedOffset(settings.seed);
      dirty = true;
      renderSync();
    },
    renderFrame(seconds?: number) {
      if (destroyed) return;
      if (typeof seconds === 'number' && Number.isFinite(seconds)) {
        manualSeek = true;
        if (raf) { cancelFieldFrame(frame); raf = false; }
        time = seconds + seedOffset(settings.seed);
      } else {
        const det = resolveDeterministicTime(settings);
        if (det !== undefined) time = det + seedOffset(settings.seed);
      }
      dirty = true;
      renderSync();
    },
    renderFrameAt(seconds: number) {
      if (destroyed || typeof seconds !== 'number' || !Number.isFinite(seconds)) return;
      manualSeek = true;
      if (raf) { cancelFieldFrame(frame); raf = false; }
      time = seconds + seedOffset(settings.seed);
      dirty = true;
      renderSync();
    },
    renderFrameIndex(frameIndex: number, fps?: number) {
      if (destroyed || typeof frameIndex !== 'number' || !Number.isFinite(frameIndex)) return;
      const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : (settings.fps || 30);
      manualSeek = true;
      if (raf) { cancelFieldFrame(frame); raf = false; }
      time = frameIndex / rate + seedOffset(settings.seed);
      dirty = true;
      renderSync();
    },
    resize() { if (measure()) wake(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (!shared) ownContexts--;
      if (raf) cancelFieldFrame(frame);
      raf = false;
      unwatch.forEach(stop => stop());
      unsubscribeEffects.forEach(stop => stop());
      if (shared) host!.leave(client);
      else {
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
      }
      dropVideo();
      dropBitmap();
      source = null;
      if (!lost) {
        releaseFluid();
        releaseCells();
        gl.deleteTexture(sourceTexture);
        if (trailTexture) gl.deleteTexture(trailTexture);
        if (scopeTexture) gl.deleteTexture(scopeTexture);
        if (depthTexture) gl.deleteTexture(depthTexture);
        reader?.dispose();
        gpuMeasure?.dispose();
        if (shapesTexture) gl.deleteTexture(shapesTexture);
        if (blueNoiseTexture) gl.deleteTexture(blueNoiseTexture);
        if (clearTexture) gl.deleteTexture(clearTexture);
        if (shared) {
          host!.releaseAtlas(atlasEntry, onAtlas);
          stable?.release();
        } else {
          gl.deleteTexture(atlasTexture);
          for (const entry of [cellProgram, pixelProgram, fluidProgram]) if (entry) gl.deleteProgram(entry.program);
          stable?.dispose();
          shaders.forEach(shader => gl.deleteShader(shader));
          if (vertexArray) gl.deleteVertexArray(vertexArray);
          if (madeHere) (gl.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
        }
      }
      atlasEntry = null;
    },
  };
}
