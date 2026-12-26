import { getRenderMode, watchMotionPreference, watchTheme, watchVisibility } from '../field/field-gl';
import { resolveDeterministicTime, seedOffset } from '../field/field-model';
import { CHARACTER_SETS, isWideGlyph, resolveCharset, WIDE_FONT } from '../studio/characters';
import { handle, prefersReduced, resolveColor, styleKeeper, type KitHandle, type KitOptions } from './core';
import { attachMediaAnalyser, resolveShaderPalette, SHADER_PALETTES, singleColorToFiveStops, type ShaderPaletteName } from './shader-palettes';

export type WrappedStyle = 'topographic' | 'ribbon' | 'zine' | 'arcs' | 'thermal' | 'prism';
export type WrappedFinish =
  | 'plain'
  | 'ascii'
  | 'bayer'
  | 'halftone'
  | 'hybrid'
  | 'gradient'
  | 'grain'
  | 'mercury'
  | 'prism'
  | 'foil'
  | 'silk';
export type WrappedPalette = ShaderPaletteName | string[];

export interface WrappedFieldOptions extends KitOptions {
  /** Procedural composition: `'topographic'`, `'ribbon'`, `'zine'`, `'arcs'` (mirrored thermal edge arcs), `'thermal'` (diagonal false-color heat ribbons), or `'prism'` (curved thermal spectrum bands). Default `'topographic'`. */
  style?: WrappedStyle;
  /** Surface rendering finish: `'plain'` (transparent Asciify characters on light/dark page), `'ascii'` (full-color HiDPI characters), `'bayer'` (64-level ordered dither), `'halftone'` (45° print dots), `'hybrid'` (liquid ribbons + etched characters), `'gradient'` (smooth silk shader), or `'grain'` (tactile 35mm risograph film grain). Default `'ascii'`. */
  finish?: WrappedFinish;
  /** 5-stop curated palette or custom array of 3–5 CSS hex/rgb stops (ground → midtones → highlight). Default `'wrapped-acid'`. */
  palette?: WrappedPalette;
  /** Character ramp for `'ascii'` and `'hybrid'` finishes: any named `CHARACTER_SETS` key (`'kanji'`, `'katakana'`, `'braille'`, `'blocks'`, `'geometric'`, `'math'`, `'stars'`, `'standard'`, ...) or a custom string (empty → dense). Default `' .·:-=+*#%@'`. */
  charset?: keyof typeof CHARACTER_SETS | (string & {});
  /** Character or dither cell size in CSS pixels (6–28). Default `10`. */
  cellSize?: number;
  /** Animation speed multiplier (0 holds still). Default `1`. */
  speed?: number;
  /** Synthetic musical beat pulse in BPM when no live audio stream is attached (`0` disables). Default `116`. */
  bpm?: number;
  /** Optional live audio source (`HTMLMediaElement`, `MediaStream`, or Web Audio `AnalyserNode`) driving bass/mid/treble reactivity. */
  audio?: HTMLMediaElement | MediaStream | AnalyserNode | null;
  /** Audio / beat reactivity strength (0–1). Default `0.65`. */
  reactivity?: number;
  /** Interactive pointer ripple & click shockwaves. Default `true`. */
  interactive?: boolean;
  /** Alias for pointer hover reactivity (`false` or `'none'` disables hover; any other value enables it). */
  hover?: boolean | string;
  /** Alias for click/tap shockwave reactivity (`false` or `'none'` disables clicks; any other value enables it). */
  click?: boolean | string;
  /** Optional safe quiet zone behind an overlay headline (`HTMLElement` or `true` for center vignette). Default `false`. */
  clear?: HTMLElement | boolean;
  /** Pause automatically while scrolled off screen. Default `true`. */
  lazy?: boolean;
  /** Explicit deterministic simulation time in seconds (disables rAF auto-advance and preserves drawing buffer). */
  time?: number;
  /** Explicit deterministic frame index (used with `fps` to compute `frame / fps`). */
  frame?: number;
  /** Frame rate in FPS for deterministic `frame` mode. Default `30`. */
  fps?: number;
  /** Deterministic seed offset in seconds. */
  seed?: number;
  /** Allow mounting on software WebGL2 renderers (SwiftShader, llvmpipe, Remotion Lambda). */
  allowSoftware?: boolean;
  /** Keep the WebGL drawing buffer intact for `toDataURL()` / frame capture. Automatically `true` in deterministic mode. */
  preserveDrawingBuffer?: boolean;
}

export interface WrappedFieldHandle extends KitHandle<WrappedFieldOptions> {
  /** Backing WebGL2 canvas element (when mounted). */
  readonly canvas: HTMLCanvasElement | null;
  /** Fires an expanding seismic shockwave pulse at normalized `[0..1, 0..1]` or container center. */
  pulse(x?: number, y?: number): void;
  /** Feeds external audio energy `(bass, mid, treble)` in `[0..1]` for custom audio pipelines. */
  setAudioLevels(bass: number, mid?: number, treble?: number): void;
  /** Jumps directly to `seconds`, pauses auto-advance rAF, and synchronously renders the exact frame. */
  seek(seconds: number): void;
  /** Synchronously renders the exact frame at `seconds` (pausing auto-advance rAF when `seconds` is provided). */
  renderFrame(seconds?: number): void;
  /** Synchronously renders the exact frame at `seconds`, pausing auto-advance rAF. */
  renderFrameAt(seconds: number): void;
  /** Synchronously renders deterministic frame index `frame` at `fps` (defaults to current `fps` option or `30`), pausing auto-advance rAF. */
  renderFrameIndex(frame: number, fps?: number): void;
  /** Resumes automatic rAF playback after `pause()` or `seek()`. */
  resume(): void;
}

/** Curated 5-stop Asciify editorial shader palettes (ground → shadow → mid → accent → peak). */
export const WRAPPED_PALETTES = SHADER_PALETTES;

export const WRAPPED_STYLES: readonly WrappedStyle[] = ['topographic', 'ribbon', 'zine', 'arcs', 'thermal', 'prism'];
export const WRAPPED_FINISHES: readonly WrappedFinish[] = [
  'plain', 'ascii', 'bayer', 'halftone', 'hybrid', 'gradient', 'grain', 'mercury', 'prism', 'foil', 'silk',
];

const DEFAULT_CHARSET = ' .·:-=+*#%@';

const DEFAULTS = {
  style: 'topographic' as WrappedStyle,
  finish: 'ascii' as WrappedFinish,
  palette: 'wrapped-acid' as WrappedPalette,
  charset: DEFAULT_CHARSET,
  cellSize: 10,
  speed: 1,
  bpm: 116,
  audio: null as WrappedFieldOptions['audio'],
  reactivity: 0.65,
  interactive: true,
  clear: false as HTMLElement | boolean,
  lazy: true,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/**
 * Editorial procedural WebGL2 shader rendered in Asciify ASCII, Bayer 8x8, Halftone, Film Grain, or Hybrid:
 * - Style 0 (topographic): 2-pass domain-warped seismic elevation with concentric contour & index isolines
 * - Style 1 (ribbon): nested FBM liquid-ribbon fold mesh with iridescent depth sheen
 * - Style 2 (zine): overlapping kinetic orbital plates with optical-art exclusion/moiré contours
 * - Full bass/mid/treble audio & synthetic BPM beat reactivity + interactive pointer & click shockwaves
 */
const FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uAtlas;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform int uStyle;         // 0 = topographic, 1 = ribbon, 2 = zine, 3 = arcs, 4 = thermal, 5 = prism
uniform int uFinish;        // 0 = ascii, 1 = bayer, 2 = halftone, 3 = hybrid, 4 = gradient, 5 = grain, 6 = plain
uniform float uCellPx;
uniform float uGlyphCount;
uniform float uWide;        // 1.0 for CJK / full-width square characters, 0.0 for monospace ASCII
uniform float uBass;        // 0..1
uniform float uMid;         // 0..1
uniform float uTreble;      // 0..1
uniform vec2 uPointer;      // normalized 0..1 top-left
uniform float uPointerOn;   // 0..1 smooth presence
uniform vec3 uPulse;        // xy = normalized origin, z = age in seconds (< 0 inactive)
uniform vec4 uClear;        // xy = center, zw = half-size (w <= 0 inactive)
uniform vec3 uPal[5];
uniform vec3 uInk;
uniform float uHasInk;

// Cryptographic-grade PCG3D integer hash: zero periodicity, zero scanlines, zero diagonal weave at any resolution.
uint pcg(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float randU(uvec2 p, uint seed) {
  uint h = pcg(p.x ^ pcg(p.y ^ pcg(seed)));
  return float(h) * (1.0 / 4294967295.0);
}

// Tactile 35mm / risograph film grain: 2-tap triangular Gaussian distribution at native Retina pixels,
// blended with a soft micro-clump paper tooth and subtle chromatic dye split, strongest in midtones with lush velvet blacks.
vec3 wrappedFilmGrain(vec3 col, vec2 fragCoord, float timeSec, float strength) {
  uvec2 px = uvec2(fragCoord);
  uvec2 cl = px >> 1u;
  uint frame = uint(floor(timeSec * 12.0)) + 13u;
  float g1 = (randU(px, frame) + randU(px, frame + 1013u)) - 1.0;
  float g2 = (randU(cl, frame + 2027u) + randU(cl, frame + 3041u)) - 1.0;
  float chromaR = (randU(px, frame + 4057u) - 0.5) * 0.42;
  float chromaB = (randU(px, frame + 5077u) - 0.5) * 0.42;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // Emulsion response: quiet in deep shadow ink so blacks stay rich, tactile across color gradients & midtones.
  float response = 0.24 + 0.96 * pow(clamp(4.0 * lum * (1.0 - lum), 0.0, 1.0), 0.65);
  float mono = g1 * 0.78 + g2 * 0.26;
  vec3 grain = vec3(mono + chromaR * 0.34, mono, mono + chromaB * 0.34) * (strength * response);
  // Soft-light / additive hybrid keeps saturated neon stops electric instead of chalky grey.
  vec3 soft = mix(col + grain, col * (1.0 + grain * 1.45), 0.38);
  return clamp(soft, 0.0, 1.0);
}

// 24fps monochrome silver-halide film grain for false-color thermal camera scenes —
// reads crisply across both matte darkroom charcoal and glowing false-color bands at 1x and Retina DPR.
vec3 thermalFilmGrain(vec3 col, vec2 fragCoord, float dpr, float timeSec, float strength) {
  uvec2 px = uvec2(fragCoord);
  uvec2 cssPx = uvec2(fragCoord / max(1.0, dpr));
  uint frame = uint(floor(timeSec * 24.0)) + 29u;
  float fine = (randU(px, frame) + randU(px, frame + 1013u)) - 1.0;
  float tooth = (randU(cssPx, frame + 2027u) + randU(cssPx, frame + 3041u)) - 1.0;
  float mono = fine * 0.58 + tooth * 0.42;
  return clamp(col + vec3(mono * strength), 0.0, 1.0);
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02 + vec2(13.7, 27.3);
    a *= 0.5;
  }
  return v;
}

float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int v = 0;
  for (int i = 0; i < 3; i++) {
    int xb = (x >> i) & 1;
    int yb = (y >> i) & 1;
    v = (v << 2) | (((xb ^ yb) << 1) | yb);
  }
  return (float(v) + 0.5) / 64.0;
}

float ign(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

vec3 samplePalette(float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(floor(x));
  float f = fract(x);
  if (i <= 0) return mix(uPal[0], uPal[1], f);
  if (i == 1) return mix(uPal[1], uPal[2], f);
  if (i == 2) return mix(uPal[2], uPal[3], f);
  if (i == 3) return mix(uPal[3], uPal[4], f);
  return uPal[4];
}

vec3 samplePaletteQuantized(float t, float threshold) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(floor(x));
  float f = fract(x);
  int pick = f > threshold ? min(4, i + 1) : clamp(i, 0, 4);
  if (pick == 0) return uPal[0];
  if (pick == 1) return uPal[1];
  if (pick == 2) return uPal[2];
  if (pick == 3) return uPal[3];
  return uPal[4];
}

float sampleGlyph(float idx, vec2 cellUv) {
  float g = clamp(floor(idx + 0.5), 0.0, max(1.0, uGlyphCount - 1.0));
  vec2 atlasUv = vec2((g + clamp(cellUv.x, 0.03, 0.97)) / max(1.0, uGlyphCount), clamp(cellUv.y, 0.03, 0.97));
  return texture(uAtlas, atlasUv).a;
}

// One half of the mirrored diagonal thermal ribbon field (sweeping upward left-to-right across top-left & bottom-right corners).
float thermalRibbonHalf(vec2 q, float t, float bass) {
  float mask = smoothstep(0.09, 0.24, q.y);
  if (mask <= 0.001) return 0.0;
  float w1 = 0.072 * sin(q.x * 3.5 - t * 1.05) + 0.042 * cos(q.x * 6.0 + t * 0.78);
  float w2 = (vnoise(vec2(q.x * 2.2 - t * 0.36, q.y * 2.1 + 1.7)) - 0.5) * 0.088;
  float flow = w1 + w2;
  float y1 = 0.27 + flow;
  float y2 = 0.44 + flow * 0.84 + 0.038 * sin(q.x * 4.8 + t * 1.25);
  float hot1 = 0.72 + 0.38 * (0.5 + 0.5 * sin(q.x * 3.4 - t * 1.35 + 0.4));
  float hot2 = 0.66 + 0.42 * (0.5 + 0.5 * cos(q.x * 4.1 + t * 0.95));
  float r1 = exp(-pow((q.y - y1) / (0.056 + bass * 0.012), 2.0)) * hot1;
  float r2 = exp(-pow((q.y - y2) / (0.068 + bass * 0.014), 2.0)) * hot2;
  return clamp((r1 + r2 * 0.94) * mask, 0.0, 1.0);
}

// Evaluates (elevation/colorIndex 0..1, contourLineMask 0..1, shockHighlight 0..1)
vec3 evalWrappedField(vec2 uv) {
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float t = uTime * 0.28;

  // Interactive pointer lens swell + C-infinity smooth decelerating liquid-silk press bloom (zero pinch, zero harsh ring)
  vec2 ptr = (uPointer - 0.5) * vec2(aspect, 1.0);
  vec2 ptrDelta = p - ptr;
  float ptrDist = length(ptrDelta);
  float ptrWave = uPointerOn * exp(-ptrDist * ptrDist * 4.2) * (0.16 + 0.05 * sin(ptrDist * 8.0 - uTime * 2.8));
  p -= ptrDelta * (uPointerOn * exp(-ptrDist * ptrDist * 5.0) * 0.14);

  float shock = 0.0;
  if (uPulse.z >= 0.0 && uPulse.z < 2.6) {
    vec2 po = (uPulse.xy - 0.5) * vec2(aspect, 1.0);
    vec2 delta = p - po;
    float d = length(delta);
    float radius = 0.78 * (1.0 - exp(-uPulse.z * 2.0));
    float warp = (vnoise(p * 3.2 + vec2(t * 0.9, -t * 0.7)) - 0.5) * 0.16;
    float wave = exp(-pow((d + warp - radius) * 3.8, 2.0)) * exp(-uPulse.z * 1.45) * smoothstep(0.0, 0.07, uPulse.z);
    float bloom = exp(-d * d * 5.5) * exp(-uPulse.z * 1.9) * smoothstep(0.0, 0.05, uPulse.z);
    // Smooth vector field (vanishes cleanly at d=0 — zero center pinch or dot artifact)
    p -= delta * (wave * 0.22) + vec2(-delta.y, delta.x) * (bloom * 0.52 + wave * 0.18);
    shock = clamp(wave * 0.22 + bloom * 0.18, 0.0, 0.30);
  }

  float bassWarp = 1.0 + uBass * 0.42;
  float midShift = uMid * 0.26;

  if (uStyle == 0) {
    // Style 0: Flowing seismic topographic contour landscape
    vec2 q = vec2(
      fbm(p * 1.55 + vec2(t * 0.7, -t * 0.45)),
      fbm(p * 1.55 + vec2(-t * 0.55 + 4.1, t * 0.65 + 1.9))
    );
    vec2 r = vec2(
      fbm(p * 1.9 + 1.45 * q * bassWarp + vec2(1.7, 9.2) + t * 0.35),
      fbm(p * 1.9 + 1.45 * q * bassWarp + vec2(8.3, 2.8) - t * 0.3)
    );
    float elev = fbm(p * 1.75 + 1.25 * r) + ptrWave * 0.35 + shock * 0.32;
    elev = clamp(elev * 1.24 - 0.12 + midShift * 0.25, 0.0, 1.0);

    // Concentric topographic isolines + heavier every-5th index contour
    float freq = 13.5 + uBass * 2.2;
    float bands = elev * freq;
    float f = abs(fract(bands - 0.5) - 0.5) * 2.0;
    float majorF = abs(fract(bands * 0.2 - 0.5) - 0.5) * 2.0;
    float minorLine = 1.0 - smoothstep(0.08, 0.24, f);
    float majorLine = 1.0 - smoothstep(0.025, 0.09, majorF);
    float contour = clamp(minorLine * 0.72 + majorLine * 0.95 + shock * 0.22, 0.0, 1.0);
    return vec3(elev, contour, clamp(majorLine * 0.58 + shock * 0.45 + uTreble * 0.22 * minorLine, 0.0, 1.0));
  }

  if (uStyle == 1) {
    // Style 1: Nested domain-warped liquid hyperloop ribbons
    vec2 q = vec2(
      fbm(p * 1.35 + vec2(t * 0.85, t * 0.35)),
      fbm(p * 1.35 + vec2(-t * 0.4 + 5.2, t * 0.75 + 1.3))
    );
    vec2 r = vec2(
      fbm(p * 1.65 + 2.35 * q * bassWarp + vec2(t * 0.5, -t * 0.4)),
      fbm(p * 1.65 + 2.35 * q * bassWarp + vec2(-t * 0.45 + 3.1, t * 0.55 + 7.4))
    );
    float fold = sin((p.x * 2.4 + p.y * 1.7) + dot(r, vec2(4.2, -3.6)) * bassWarp + t * 1.5);
    float ribbonVal = clamp(0.5 + 0.46 * fold + (q.x - 0.5) * 0.35 + ptrWave * 0.36 + shock * 0.28, 0.0, 1.0);
    float ridge = pow(max(0.0, 1.0 - abs(fold)), 4.5);
    return vec3(ribbonVal, clamp(ridge + shock * 0.25, 0.0, 1.0), clamp(ridge * 0.78 + shock * 0.42 + uTreble * 0.2, 0.0, 1.0));
  }

  if (uStyle == 2) {
    // Style 2: Sculptural domain-warped optical interference silk curtains (zero harsh blobs)
    vec2 zw = vec2(
      fbm(p * 1.25 + vec2(t * 0.55, -t * 0.42)),
      fbm(p * 1.25 + vec2(-t * 0.38 + 3.7, t * 0.52 + 2.1))
    );
    vec2 zp = p + (zw - 0.5) * 0.44 * bassWarp;
    vec2 c1 = vec2(sin(t * 1.15) * 0.44, cos(t * 0.92) * 0.30);
    vec2 c2 = vec2(cos(t * 0.82 + 2.1) * 0.46, sin(t * 1.08 + 1.4) * 0.34);
    float d1 = length(zp - c1);
    float d2 = length(zp - c2);
    float h1 = 0.5 + 0.5 * cos(d1 * (8.5 + uBass * 2.6) - uTime * 1.45);
    float h2 = 0.5 + 0.5 * cos(d2 * (7.2 + uMid * 2.2) + uTime * 1.15);
    float curtain = mix(h1 * h2 * 1.35, 0.5 + 0.5 * sin((d1 - d2) * 9.0 + zw.x * 3.8 - uTime * 0.9), 0.48);
    float aura = smoothstep(0.95, 0.12, d1) * 0.42 + smoothstep(0.92, 0.14, d2) * 0.38;
    float val = clamp(mix(aura, curtain, 0.64) + ptrWave * 0.32 + shock * 0.26, 0.0, 1.0);
    float edge = pow(clamp(abs(h1 - h2), 0.0, 1.0), 2.4) * 0.75 + shock * 0.25;
    return vec3(val, clamp(edge, 0.0, 1.0), clamp(edge * 0.65 + shock * 0.38 + uTreble * 0.24, 0.0, 1.0));
  }

  // Interactive thermal camera heat brush + click thermal bloom
  float ptrHeat = uPointerOn * exp(-ptrDist * ptrDist * 8.2) * (0.58 + 0.18 * sin(ptrDist * 13.0 - uTime * 2.8));

  if (uStyle == 3) {
    // Style 3: Thermal Arcs — mirrored false-color heat ripples framing the center from top & bottom edges
    float sy = abs(p.y);
    float de = max(0.0, 0.5 - sy);
    float sway = (vnoise(vec2(p.x * 3.4, sy * 3.8 - uTime * 0.36)) - 0.5) * 0.028;
    // Center-facing lens curvature (frames the calm charcoal headline band cleanly from top & bottom)
    float r = length(vec2(p.x * 0.72, sy + 0.06));
    float halfW = 0.085 + max(0.0, 0.36 - de) * 0.54;
    float horiz = exp(-pow(p.x / halfW, 2.0));
    float vert = exp(-pow(de / 0.25, 1.42)) * smoothstep(0.37, 0.015, de);
    float wave = pow(0.5 + 0.5 * cos(r * 86.0 + uTime * 1.85 + sway * 18.0 - uBass * 1.7), 1.32);
    float rawHeat = horiz * vert * (0.04 + 1.24 * wave) * (1.0 + uBass * 0.24);
    float heat = clamp(pow(max(0.0, rawHeat), 0.86) * 0.96 + ptrHeat + shock * 0.92, 0.0, 1.0);
    float ridge = smoothstep(0.20, 0.80, heat);
    return vec3(heat, ridge, clamp(smoothstep(0.68, 0.96, heat) * 0.6 + shock * 0.4 + uTreble * 0.18 * ridge, 0.0, 1.0));
  }

  if (uStyle == 4) {
    // Style 4: Thermal Ribbons — mirrored diagonal false-color heat streams sweeping opposite corners with calm center
    vec2 rp = mat2(0.898, 0.438, -0.438, 0.898) * p;
    float hA = thermalRibbonHalf(rp, uTime * 0.55, uBass);
    float hB = thermalRibbonHalf(-rp + vec2(0.10, 0.0), uTime * 0.55 + 1.35, uBass);
    float heat = clamp(max(hA, hB) * (1.0 + uBass * 0.20) + ptrHeat + shock * 0.92, 0.0, 1.0);
    float ridge = smoothstep(0.20, 0.80, heat);
    return vec3(heat, ridge, clamp(smoothstep(0.68, 0.96, heat) * 0.62 + shock * 0.4 + uTreble * 0.18 * ridge, 0.0, 1.0));
  }

  // Style 5: Thermal Prism — broad curved spectrum crescents floating over quiet matte charcoal
  vec2 tp = mat2(0.966, 0.259, -0.259, 0.966) * p;
  vec2 c1 = vec2(-0.08 + sin(t * 0.62) * 0.055, -0.28 + cos(t * 0.46) * 0.024);
  vec2 c2 = vec2(0.36 + cos(t * 0.54) * 0.055, 0.37 + sin(t * 0.52) * 0.024);
  float dy1 = (tp.y - c1.y) + 0.42 * pow(tp.x - c1.x, 2.0);
  float d1sq = pow((tp.x - c1.x) / 0.44, 2.0) + pow(dy1 / 0.21, 2.0);
  float env1 = exp(-d1sq * 1.75) * smoothstep(1.85, 0.42, d1sq);
  float h1 = env1 * (0.08 + 1.10 * pow(0.5 + 0.5 * cos(dy1 * 48.0 - uTime * 1.25 + uBass * 1.4), 1.32));
  float dy2 = (tp.y - c2.y) + 0.42 * pow(tp.x - c2.x, 2.0);
  float d2sq = pow((tp.x - c2.x) / 0.44, 2.0) + pow(dy2 / 0.21, 2.0);
  float env2 = exp(-d2sq * 1.75) * smoothstep(1.85, 0.42, d2sq);
  float h2 = env2 * (0.08 + 1.10 * pow(0.5 + 0.5 * cos(dy2 * 48.0 + uTime * 1.1 + uMid * 1.2), 1.32));
  float heat = clamp(max(h1, h2) * (1.0 + uBass * 0.22) + ptrHeat + shock * 0.92, 0.0, 1.0);
  float ridge = smoothstep(0.20, 0.80, heat);
  return vec3(heat, ridge, clamp(smoothstep(0.68, 0.96, heat) * 0.62 + shock * 0.4 + uTreble * 0.18 * ridge, 0.0, 1.0));
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

  // Optional subtle elliptical calm (NEVER a muddy rectangular hole over the shader!)
  float calm = 1.0;
  if (uClear.w > 0.001) {
    vec2 ed = (uv - uClear.xy) / max(vec2(0.08), uClear.zw * 2.1);
    calm = mix(0.74, 1.0, smoothstep(0.0, 1.35, length(ed)));
  }

  vec3 ground = uPal[0];
  float groundLuma = dot(ground, vec3(0.2126, 0.7152, 0.0722));
  float isLight = step(0.5, groundLuma);

  if (uFinish == 0) {
    // 0: FULL-COLOR / EDITORIAL HiDPI CHARACTER FIELD (ASCII, Kanji, Katakana, Braille, Blocks, Geometric...)
    vec2 cellDim = uWide > 0.5
      ? vec2(max(9.0, uCellPx * 1.08), max(9.0, uCellPx * 1.08))
      : vec2(max(6.0, uCellPx * 0.66), max(9.0, uCellPx * 1.12));
    vec2 fragTop = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec2 cellId = floor(fragTop / cellDim);
    vec2 cellUv = fract(fragTop / cellDim);
    vec2 cellUvNorm = clamp(((cellId + 0.5) * cellDim) / uRes, 0.001, 0.999);

    vec3 f = evalWrappedField(cellUvNorm);
    float val = f.x;
    float contour = f.y * calm;
    float accent = f.z * calm;
    bool thermalAscii = uStyle >= 3;

    float colorT = thermalAscii
      ? clamp(val * 1.10 + 0.08, 0.14, 1.0)
      : clamp(val * 0.82 + contour * 0.32 + accent * 0.2, 0.06, 1.0);
    vec3 glyphCol = mix(samplePalette(colorT), uPal[4], accent * 0.32);
    vec3 subCol = thermalAscii
      ? thermalFilmGrain(ground, gl_FragCoord.xy, uDpr, uTime, 0.044)
      : mix(ground, samplePalette(clamp(val * 0.55, 0.0, 1.0)), isLight > 0.5 ? 0.08 : 0.16);

    float density = thermalAscii
      ? clamp(val * 1.15, 0.0, 0.99)
      : clamp((uStyle == 0 ? (val * 0.54 + contour * 0.72) : (val * 0.78 + contour * 0.44)) * calm, 0.06, 0.99);
    float gIdx = density * (uGlyphCount - 1.0);
    float gAlpha = sampleGlyph(gIdx, cellUv);

    float chroma = (0.04 + uTreble * 0.08 + accent * 0.08) * (1.0 - isLight * 0.7);
    float gR = sampleGlyph(gIdx, cellUv + vec2(chroma, 0.0));
    float gB = sampleGlyph(gIdx, cellUv - vec2(chroma, 0.0));
    vec3 gMask = vec3(gR, gAlpha, gB);

    float vis = thermalAscii ? smoothstep(0.03, 0.14, val) : (0.72 + 0.28 * calm);
    vec3 col = mix(subCol, glyphCol, gMask * vis);
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  vec3 f = evalWrappedField(uv);
  float val = f.x;
  float contour = f.y * calm;
  float accent = f.z * calm;
  bool isThermal = uStyle >= 3;
  float tCol = isThermal ? clamp(val, 0.0, 1.0) : clamp(val * 0.88 + contour * 0.22 + accent * 0.12, 0.0, 1.0);

  if (uFinish == 1) {
    // 1: 64-LEVEL ORDERED BAYER 8x8 WRAPPED PRINT DITHER
    float pitch = max(1.5, uCellPx * 0.22);
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);
    float b = bayer8(ivec2(floor(px / pitch)));
    vec3 col = samplePaletteQuantized(isThermal ? tCol : tCol * mix(0.86, 1.0, calm), b);
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  if (uFinish == 2) {
    // 2: 45-DEGREE LITHOGRAPHIC HALFTONE DOT SCREEN
    float pitch = max(4.0, uCellPx * 0.62);
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);
    float c45 = 0.70710678;
    vec2 rot = mat2(c45, -c45, c45, c45) * px;
    vec2 local = fract(rot / pitch) - 0.5;
    float r = length(local);
    float rad = sqrt(clamp(isThermal ? tCol : tCol * mix(0.75, 1.0, calm), isThermal ? 0.0 : 0.02, 0.98)) * 0.54;
    float dotMask = smoothstep(rad + 0.06, rad - 0.06, r) * (isThermal ? smoothstep(0.03, 0.12, tCol) : 1.0);
    vec3 inkCol = samplePalette(clamp(tCol * 0.92 + 0.16, 0.18, 1.0));
    vec3 bgCol = isThermal ? ground : mix(ground, samplePalette(tCol * 0.45), 0.14);
    vec3 col = mix(bgCol, inkCol, dotMask);
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  if (uFinish >= 7) {
    // 7=Liquid Mercury Chrome, 8=Prismatic Crystal Glass, 9=24K Gold Foil, 10=Kinetic Silk
    vec2 cellDim = uWide > 0.5
      ? vec2(max(9.0, uCellPx * 1.08), max(9.0, uCellPx * 1.08))
      : vec2(max(6.0, uCellPx * 0.68), max(9.0, uCellPx * 1.12));
    vec2 fragTop = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec2 cellId = floor(fragTop / cellDim);
    vec2 cellUv = fract(fragTop / cellDim);
    vec2 pCell = cellUv * 2.0 - 1.0;
    vec2 cellUvNorm = clamp(((cellId + 0.5) * cellDim) / uRes, 0.001, 0.999);
    vec3 cf = evalWrappedField(cellUvNorm);
    float cVal = clamp(cf.x * 0.9 + cf.y * 0.25, 0.0, 1.0);
    float gIdx = clamp(cVal, 0.04, 0.99) * (uGlyphCount - 1.0);
    float gMask = sampleGlyph(gIdx, cellUv);

    vec2 gVal = vec2(dFdx(val), dFdy(val)) * max(4.5, uCellPx * 1.1);
    vec3 Nmacro = normalize(vec3(-gVal.x, -gVal.y, 1.0));
    vec2 capBox = abs(pCell) - vec2(0.76, 0.80);
    float pillMask = 1.0 - smoothstep(-0.08, 0.06, length(max(capBox, 0.0)) + min(max(capBox.x, capBox.y), 0.0) - 0.14);
    float domeZ = sqrt(max(0.08, 1.0 - dot(pCell * 0.72, pCell * 0.72)));
    vec3 Ndome = normalize(vec3(pCell.x * 0.85, pCell.y * 0.85, domeZ));

    vec2 orbitPos = vec2(0.5 + cos(uTime * 0.55) * 0.28, 0.36 + sin(uTime * 0.42) * 0.18);
    vec2 lightPos = mix(orbitPos, uPointer, uPointerOn);
    vec3 V = normalize(vec3((0.5 - uv.x) * 0.35, (0.5 - uv.y) * 0.35, 1.0));
    vec3 L1 = normalize(vec3((lightPos.x - uv.x) * 2.2, (lightPos.y - uv.y) * 2.2, 0.68));
    vec3 L2 = normalize(vec3(-0.72, -0.48, 0.50));
    float shaped = pow(clamp(tCol, 0.0, 1.0), 0.85);
    vec3 basePal = samplePalette(clamp(tCol, 0.0, 1.0));

    if (uFinish == 7) {
      float beadRad = mix(0.36, 0.96, smoothstep(0.04, 0.56, shaped));
      vec2 bp = pCell / max(0.25, beadRad);
      float beadM = 1.0 - smoothstep(0.86, 1.02, length(bp * vec2(1.0, 0.88)));
      float molten = clamp(max(beadM, smoothstep(0.20, 0.62, shaped) * 0.98), 0.0, 1.0);
      vec3 N = normalize(Nmacro * 0.85 + normalize(vec3(bp * 0.78 * beadM, 1.0)) * mix(0.65, 0.26, smoothstep(0.35, 0.85, shaped)));
      vec3 R = reflect(-V, N);
      float fres = pow(1.0 - max(0.02, dot(N, V)), 3.4);
      float strip1 = smoothstep(0.58, 0.94, R.y) * smoothstep(0.58, 0.08, abs(R.x - 0.16));
      float strip2 = smoothstep(0.50, 0.92, dot(normalize(R), normalize(vec3(-0.68, 0.44, 0.58))));
      float horz = exp(-abs(R.y + 0.06) * 12.0) * (0.45 + 0.55 * abs(R.x));
      vec3 chromeTint = mix(vec3(0.90, 0.93, 0.99), basePal, 0.22);
      vec3 env = (mix(vec3(0.04, 0.045, 0.058), vec3(0.20, 0.22, 0.26), clamp(R.y * 0.5 + 0.5, 0.0, 1.0)) + vec3(1.25) * strip1 * 0.95 + vec3(1.08, 1.05, 1.0) * strip2 * 0.85 + vec3(0.94, 0.97, 1.0) * horz * 0.42) * chromeTint;
      float spec1 = pow(max(0.0, dot(N, normalize(V + L1))), 42.0) * 1.55;
      float spec2 = pow(max(0.0, dot(N, normalize(V + L2))), 22.0) * 0.58;
      vec3 metal = env * (0.35 + 1.25 * shaped) + vec3(1.0) * spec1 * (0.38 + 0.85 * shaped) + vec3(0.74, 0.86, 1.0) * spec2 + vec3(0.96, 0.98, 1.0) * fres * 0.62 * shaped;
      vec3 etched = mix(metal * 0.26, vec3(1.0, 0.99, 0.98) * (0.75 + 0.50 * shaped), smoothstep(0.52, 0.92, shaped));
      vec3 body = mix(metal, etched, gMask * 0.65) + vec3(1.0) * gMask * fres * 0.35;
      vec3 bg = vec3(0.018, 0.020, 0.026) + env * 0.55 * gMask * smoothstep(0.02, 0.18, shaped);
      outColor = vec4(clamp(mix(bg, body, molten), 0.0, 1.0), 1.0);
      return;
    }
    if (uFinish == 8) {
      vec2 facet = sign(pCell) * smoothstep(0.54, 0.96, abs(pCell));
      vec3 N = normalize(Nmacro * 0.65 + vec3(facet * 0.92 + pCell * 0.28, 1.0));
      float fres = pow(1.0 - max(0.02, dot(N, V)), 3.1);
      float bevel = smoothstep(0.62, 0.94, max(abs(pCell.x), abs(pCell.y)));
      float phase = dot(facet, normalize(lightPos - uv + vec2(0.001))) * 3.14159 + (uv.x - uv.y) * 4.0 + uTime * 0.5;
      vec3 spectral = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.094, 4.188));
      vec3 core = mix(basePal, basePal * vec3(1.18, 1.02, 1.24), 0.32) * (0.28 + 1.12 * shaped);
      float dSpec = pow(max(0.0, dot(N, normalize(V + L1))), 58.0) * 1.65;
      float rSpec = pow(max(0.0, dot(N, normalize(V + L2))), 28.0) * 0.65;
      vec3 frosted = mix(core * 1.45 + vec3(0.18, 0.22, 0.28), vec3(1.0, 0.99, 1.0), 0.35 + 0.35 * fres);
      vec3 tile = mix(core, frosted, gMask * (0.45 + 0.45 * shaped)) + spectral * (bevel * 0.45 + gMask * 0.28) * (0.28 + 0.78 * shaped) + vec3(1.0) * (dSpec * (0.30 + 0.70 * bevel + 0.45 * gMask) + rSpec * 0.45);
      float pres = pillMask * smoothstep(0.02, 0.20, shaped + contour * 0.35);
      outColor = vec4(clamp(mix(vec3(0.015, 0.018, 0.028) + core * 0.14, tile, pres), 0.0, 1.0), 1.0);
      return;
    }
    if (uFinish == 9) {
      float gr = fract(sin(dot(floor(fragTop * 0.8), vec2(127.1, 311.7))) * 43758.5453) * 0.024 - 0.012;
      vec3 paper = (vec3(0.052, 0.046, 0.042) + gr) * (0.78 + 0.42 * clamp(dot(Nmacro, L1) * 0.5 + 0.5, 0.0, 1.0));
      float brush = (fract(sin(dot(vec2(floor(fragTop.y * 0.8), floor(fragTop.x * 0.16)), vec2(127.1, 311.7))) * 43758.5453) - 0.5) * 0.22;
      vec3 N = normalize(Nmacro * 0.75 + Ndome * 0.35 + vec3(brush * 0.3, brush, 0.0));
      float fres = pow(1.0 - max(0.02, dot(N, V)), 3.2);
      float specG = pow(max(0.0, dot(N, normalize(V + L1))), 36.0) * 1.25 + pow(max(0.0, dot(N, normalize(V + L2))), 18.0) * 0.45;
      vec3 gDeep = vec3(0.36, 0.24, 0.08), gRich = vec3(0.90, 0.72, 0.34), gHot = vec3(1.0, 0.95, 0.76);
      vec3 gold = mix(gDeep, gRich, clamp(0.30 + shaped * 0.68 + max(0.0, dot(N, L1)) * 0.35, 0.0, 1.0));
      gold = mix(gold, gHot, clamp(specG * 0.58 + fres * 0.35, 0.0, 1.0));
      float plateCov = pillMask * smoothstep(0.34, 0.74, shaped);
      float glyphCov = gMask * smoothstep(0.04, 0.22, shaped + contour * 0.28);
      vec3 plateInt = mix(gold, gold * 0.42 + gHot * 0.20, gMask * 0.56);
      vec3 stamped = mix(paper, plateInt, plateCov * 0.92);
      stamped = mix(stamped, gold, glyphCov * (1.0 - plateCov * 0.65));
      outColor = vec4(clamp(stamped, 0.0, 1.0), 1.0);
      return;
    }
    // 10: Kinetic Silk
    float ang = atan(gVal.y, gVal.x) + 1.5707963;
    float ca = cos(ang), sa = sin(ang);
    float wave = sin((uv.x * ca + uv.y * sa) * 92.0 + sin((uv.x * -sa + uv.y * ca) * 18.0 - uTime * 1.2) * 1.4) * 0.5 + 0.5;
    float threads = pow(wave, 1.55);
    vec3 tangV = normalize(vec3(ca, sa, 0.08));
    float tdh = dot(tangV, normalize(V + L1));
    float sinTH = sqrt(max(0.0, 1.0 - tdh * tdh));
    float sheen = pow(sinTH, 14.0) * 1.25;
    float broad = pow(sinTH, 3.2) * 0.55;
    vec3 pearl = 0.86 + 0.14 * cos(dot(Nmacro, V) * 4.0 + ang * 0.7 + uTime * 0.3 + vec3(0.2, 1.1, 2.3));
    vec3 tBase = mix(vec3(shaped), basePal, 0.72) * pearl;
    vec3 bed = tBase * (0.22 + 0.62 * threads * (0.4 + 0.6 * broad)) * smoothstep(0.03, 0.52, shaped) + pearl * sheen * threads * 0.42 * shaped;
    vec3 glCol = tBase * (0.58 + 0.78 * broad + 0.42 * max(0.0, dot(Nmacro, L1))) + mix(vec3(1.0, 0.98, 0.95), pearl, 0.4) * sheen * (0.42 + 0.62 * shaped);
    outColor = vec4(clamp(mix(vec3(0.018, 0.020, 0.028) + bed, glCol, gMask * smoothstep(0.02, 0.14, shaped + contour * 0.25)), 0.0, 1.0), 1.0);
    return;
  }

  if (uFinish == 6) {
    // 6: PLAIN ASCIIFY — transparent ground with airy Asciify characters in ink or multi-stop tint (works over light & dark pages)
    vec2 cellDim = uWide > 0.5
      ? vec2(max(9.0, uCellPx * 1.08), max(9.0, uCellPx * 1.08))
      : vec2(max(6.0, uCellPx * 0.66), max(9.0, uCellPx * 1.12));
    vec2 fragTop = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec2 cellId = floor(fragTop / cellDim);
    vec2 cellUv = fract(fragTop / cellDim);
    vec2 cellUvNorm = clamp(((cellId + 0.5) * cellDim) / uRes, 0.001, 0.999);

    vec3 pf = evalWrappedField(cellUvNorm);
    // Keep hero copy crisp & readable in Plain mode with a gentler clear fade than opaque shaders
    float pCalm = 1.0;
    if (uClear.w > 0.001 && !isThermal) {
      vec2 ed = (cellUvNorm - uClear.xy) / max(vec2(0.08), uClear.zw * 1.65);
      pCalm = smoothstep(0.32, 1.35, length(ed));
    }
    float pVal = pf.x;
    float pContour = pf.y;
    float pAccent = pf.z;
    float density = isThermal
      ? clamp(pVal * 1.05, 0.0, 0.99)
      : clamp((uStyle == 0 ? (pContour * 0.84 + pVal * 0.34) : (pVal * 0.68 + pContour * 0.52) - 0.14) * (0.28 + 0.72 * pCalm), 0.0, 0.99);
    if (density < 0.06) {
      outColor = vec4(0.0);
      return;
    }
    float gIdx = density * (uGlyphCount - 1.0);
    float gAlpha = sampleGlyph(gIdx, cellUv);
    vec3 inkCol = uHasInk > 0.5
      ? uInk
      : samplePalette(clamp(pVal * 0.75 + pContour * 0.25 + pAccent * 0.15, 0.15, 0.96));
    float alpha = clamp(gAlpha * (0.34 + 0.66 * density) * mix(0.28, 1.0, pCalm), 0.0, 1.0);
    outColor = vec4(inkCol, alpha);
    return;
  }

  if (uFinish == 4) {
    // 4: PURE SILK SHADER GRADIENT — smooth liquid audio-reactive shader gradient with whisper micro-dither
    if (isThermal) {
      vec3 thermalCol = samplePalette(clamp(val, 0.0, 1.0));
      thermalCol = thermalFilmGrain(thermalCol, gl_FragCoord.xy, uDpr, uTime, 0.010);
      outColor = vec4(thermalCol, 1.0);
      return;
    }
    vec3 gradCol = samplePalette(clamp(val * 0.88 + contour * 0.15 + accent * 0.1, 0.0, 1.0));
    gradCol = mix(gradCol, uPal[4], clamp(contour * 0.32 + accent * 0.4, 0.0, 0.76) * calm);
    gradCol = wrappedFilmGrain(gradCol, gl_FragCoord.xy, uTime, 0.022);
    gradCol = clamp((gradCol * (2.51 * gradCol + 0.03)) / (gradCol * (2.43 * gradCol + 0.59) + 0.14), 0.0, 1.0);
    outColor = vec4(gradCol, 1.0);
    return;
  }

  if (uFinish == 5) {
    // 5: 35MM FILM GRAIN — calibrated monochrome emulsion over false-color thermal camera OR sculpted risograph folds
    if (isThermal) {
      vec3 thermalBase = samplePalette(clamp(val, 0.0, 1.0));
      vec3 thermalCol = thermalFilmGrain(thermalBase, gl_FragCoord.xy, uDpr, uTime, 0.082);
      outColor = vec4(thermalCol, 1.0);
      return;
    }
    float tBase = clamp(val * 0.90 + contour * 0.16 + accent * 0.08, 0.0, 1.0);
    vec3 base = samplePalette(tBase);
    base = mix(base, uPal[4], clamp(contour * 0.30 + accent * 0.38, 0.0, 0.72) * calm);
    // Subtle organic studio halation & soft editorial corner falloff
    float vig = 1.0 - smoothstep(0.46, 1.12, length(uv - 0.5) * 1.32) * 0.20;
    base *= vig;
    // Filmic tone curve first, then physical print grain so highlights hold warm tactile tooth
    base = clamp((base * (2.51 * base + 0.03)) / (base * (2.43 * base + 0.59) + 0.14), 0.0, 1.0);
    vec3 col = wrappedFilmGrain(base, gl_FragCoord.xy, uTime, 0.135);
    outColor = vec4(col, 1.0);
    return;
  }

  // 3: HYBRID — Sculpted liquid/thermal surface + tactile 35mm film tooth + razor-sharp character etching along glowing crests!
  vec3 smoothCol = isThermal
    ? thermalFilmGrain(samplePalette(clamp(val, 0.0, 1.0)), gl_FragCoord.xy, uDpr, uTime, 0.045)
    : wrappedFilmGrain(samplePalette(clamp(val * 0.86 + 0.04, 0.0, 1.0)), gl_FragCoord.xy, uTime, 0.048);

  vec2 cellDim = uWide > 0.5
    ? vec2(max(9.0, uCellPx * 1.08), max(9.0, uCellPx * 1.08))
    : vec2(max(6.0, uCellPx * 0.66), max(9.0, uCellPx * 1.12));
  vec2 fragTop = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cellId = floor(fragTop / cellDim);
  vec2 cellUv = fract(fragTop / cellDim);
  vec2 cellUvNorm = clamp(((cellId + 0.5) * cellDim) / uRes, 0.001, 0.999);
  vec3 cf = evalWrappedField(cellUvNorm);

  float gIdx = isThermal
    ? clamp(cf.x * 1.02, 0.08, 0.99) * (uGlyphCount - 1.0)
    : clamp((cf.y * 0.78 + cf.z * 0.35 + cf.x * 0.25), 0.1, 0.98) * (uGlyphCount - 1.0);
  float gAlpha = sampleGlyph(gIdx, cellUv);
  float ridgeMask = isThermal
    ? smoothstep(0.11, 0.46, cf.x)
    : smoothstep(0.18, 0.72, cf.y + cf.z * 0.45) * calm;
  vec3 ridgeInk = isThermal
    ? mix(samplePalette(clamp(cf.x + 0.22, 0.25, 1.0)), uPal[4], smoothstep(0.45, 0.95, cf.x) * 0.65)
    : mix(uPal[3], uPal[4], clamp(cf.z + 0.35, 0.0, 1.0));
  vec3 col = mix(smoothCol, ridgeInk, gAlpha * ridgeMask * 0.88);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function parseCssColor(css: string, fallback: [number, number, number]): [number, number, number] {
  const s = css.trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return [
      parseInt(h[0] + h[0], 16) / 255,
      parseInt(h[1] + h[1], 16) / 255,
      parseInt(h[2] + h[2], 16) / 255,
    ];
  }
  const mRgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (mRgb) {
    return [Number(mRgb[1]) / 255, Number(mRgb[2]) / 255, Number(mRgb[3]) / 255];
  }
  return fallback;
}

function buildAtlas(charset: string): { canvas: HTMLCanvasElement; count: number; wide: boolean } {
  const resolved = resolveCharset(charset) ?? DEFAULT_CHARSET;
  const chars = Array.from(resolved.length >= 2 ? resolved : DEFAULT_CHARSET);
  const wide = chars.some(isWideGlyph);
  const cell = 64;
  const canvas = document.createElement('canvas');
  canvas.width = cell * chars.length;
  canvas.height = cell;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = wide
      ? `600 ${Math.round(cell * 0.72)}px ${WIDE_FONT}`
      : `600 ${Math.round(cell * 0.74)}px "Geist Mono", "JetBrains Mono", "Apple Symbols", ui-monospace, SFMono-Regular, Menlo, monospace`;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], i * cell + cell * 0.5, cell * 0.52);
    }
  }
  return { canvas, count: chars.length, wide };
}

const STYLE_ID: Record<WrappedStyle, number> = {
  topographic: 0,
  ribbon: 1,
  zine: 2,
  arcs: 3,
  thermal: 4,
  prism: 5,
};

const FINISH_ID: Record<WrappedFinish, number> = {
  ascii: 0,
  bayer: 1,
  halftone: 2,
  hybrid: 3,
  gradient: 4,
  grain: 5,
  plain: 6,
  mercury: 7,
  prism: 8,
  foil: 9,
  silk: 10,
};

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function resolveFiveStops(palette: WrappedPalette, el: HTMLElement): [number, number, number][] {
  const raw = Array.isArray(palette) && palette.length >= 2
    ? palette.map((c) => resolveColor(c, el) ?? c)
    : [...(resolveShaderPalette(palette) ?? WRAPPED_PALETTES['wrapped-acid'])];

  const out: [number, number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const idx = Math.round((i / 4) * (raw.length - 1));
    out.push(parseCssColor(raw[idx] ?? '#1ed760', [0.12, 0.84, 0.38]));
  }
  return out;
}

/**
 * Editorial procedural WebGL2 shader rendered in Asciify ASCII glyphs,
 * 64-level Bayer 8×8 dither, 45° halftone dots, or liquid-contour hybrid — with real-time
 * Web Audio / synthetic BPM beat reactivity and interactive seismic shockwaves.
 */
export function wrappedField(
  element: HTMLElement,
  options: WrappedFieldOptions = {},
): WrappedFieldHandle {
  let explicitPalette = options.palette !== undefined;
  const state = { current: { ...DEFAULTS, ...options } as WrappedFieldOptions & typeof DEFAULTS };
  const styles = styleKeeper();
  let destroyed = false;
  let paused = false;
  let visible = true;
  let rafId = 0;
  let manualSeek = false;
  const detTimeOf = (o: WrappedFieldOptions) => resolveDeterministicTime({ time: o.time, frame: o.frame, fps: o.fps ?? 30 });
  const isDeterministic = () => manualSeek || detTimeOf(state.current) !== undefined;
  const initialDet = detTimeOf(state.current);
  let simTime = initialDet !== undefined ? initialDet + seedOffset(state.current.seed) : 0;
  let lastNow = 0;

  let ptrX = 0.5;
  let ptrY = 0.5;
  let ptrTargetOn = 0;
  let ptrOn = 0;

  let pulseX = 0.5;
  let pulseY = 0.5;
  let pulseAge = -1;

  let extBass = 0;
  let extMid = 0;
  let extTreble = 0;
  let hasExternalLevels = false;

  let analyser: AnalyserNode | null = null;
  let audioCtx: AudioContext | null = null;
  let ownedCtx = false;
  let freqBuf: Uint8Array<ArrayBuffer> | null = null;
  let boundAudio: WrappedFieldOptions['audio'] = null;

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let texAtlas: WebGLTexture | null = null;
  let glyphCount = DEFAULT_CHARSET.length;
  let atlasWide = false;
  let atlasCharset = '';
  const loc: Record<string, WebGLUniformLocation | null> = {};

  let ro: ResizeObserver | null = null;
  let io: IntersectionObserver | null = null;
  let unwatchTheme: (() => void) | null = null;
  let unwatchMotion: (() => void) | null = null;
  let unwatchVisibility: (() => void) | null = null;

  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  const hoverEnabled = () => (state.current.hover !== undefined
    ? state.current.hover !== false && state.current.hover !== 'none'
    : state.current.interactive);
  const clickEnabled = () => (state.current.click !== undefined
    ? state.current.click !== false && state.current.click !== 'none'
    : state.current.interactive);

  const uploadAtlas = (charset: string) => {
    if (!gl || !texAtlas) return;
    const next = resolveCharset(charset) ?? DEFAULT_CHARSET;
    if (atlasCharset === next) return;
    const built = buildAtlas(next);
    atlasCharset = next;
    glyphCount = built.count;
    atlasWide = built.wide;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texAtlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.canvas);
  };

  const syncAudioSource = (src: WrappedFieldOptions['audio']) => {
    if (src === boundAudio) return;
    boundAudio = src;
    if (ownedCtx && audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      ownedCtx = false;
    }
    analyser = null;
    freqBuf = null;
    if (!src || typeof window === 'undefined') return;
    if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
      analyser = src;
      freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      return;
    }
    if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
      const bound = attachMediaAnalyser(src, 256);
      if (bound) {
        audioCtx = bound.ctx;
        ownedCtx = false;
        analyser = bound.analyser;
        freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }
      return;
    }
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AC();
      const nextAnalyser = ctx.createAnalyser();
      nextAnalyser.fftSize = 256;
      nextAnalyser.smoothingTimeConstant = 0.78;
      if (typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
        const node = ctx.createMediaStreamSource(src);
        node.connect(nextAnalyser);
      }
      if (typeof ctx.resume === 'function') void ctx.resume().catch(() => {});
      audioCtx = ctx;
      ownedCtx = true;
      analyser = nextAnalyser;
      freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      if (ctx && typeof ctx.close === 'function') void ctx.close().catch(() => {});
      audioCtx = null;
      ownedCtx = false;
      analyser = null;
      freqBuf = null;
    }
  };

  const syncSize = () => {
    if (!canvas) return;
    const rect = element.getBoundingClientRect();
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const pw = Math.max(2, Math.round(rect.width * dpr));
    const ph = Math.max(2, Math.round(rect.height * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
  };

  const readClearRect = (): [number, number, number, number] => {
    const clr = state.current.clear;
    if (!clr) return [0.5, 0.5, 0, 0];
    if (clr === true) return [0.5, 0.5, 0.34, 0.24];
    const host = element.getBoundingClientRect();
    const b = clr.getBoundingClientRect();
    if (host.width < 1 || host.height < 1 || b.width < 1 || b.height < 1) return [0.5, 0.5, 0, 0];
    return [
      (b.left + b.width * 0.5 - host.left) / host.width,
      (b.top + b.height * 0.5 - host.top) / host.height,
      (b.width * 0.5) / host.width,
      (b.height * 0.5) / host.height,
    ];
  };

  const renderFrame = (dtSec: number) => {
    if (!gl || !prog || !vao || !canvas || !texAtlas || gl.isContextLost()) return;
    const o = state.current;
    uploadAtlas(o.charset);

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const react = clamp01(o.reactivity);

    let bass = 0;
    let mid = 0;
    let treble = 0;

    if (analyser && freqBuf) {
      analyser.getByteFrequencyData(freqBuf);
      const n = freqBuf.length;
      let bSum = 0;
      let mSum = 0;
      let tSum = 0;
      const bEnd = Math.max(1, Math.floor(n * 0.12));
      const mEnd = Math.max(bEnd + 1, Math.floor(n * 0.45));
      for (let i = 0; i < bEnd; i++) bSum += freqBuf[i];
      for (let i = bEnd; i < mEnd; i++) mSum += freqBuf[i];
      for (let i = mEnd; i < n; i++) tSum += freqBuf[i];
      bass = (bSum / (bEnd * 255)) * react;
      mid = (mSum / ((mEnd - bEnd) * 255)) * react;
      treble = (tSum / (Math.max(1, n - mEnd) * 255)) * react;
    } else if (hasExternalLevels) {
      bass = clamp01(extBass) * react;
      mid = clamp01(extMid) * react;
      treble = clamp01(extTreble) * react;
    } else if (o.bpm > 0 && !reduced()) {
      const beatPhase = (simTime * (o.bpm / 60)) % 1;
      const kick = Math.exp(-beatPhase * 6.8);
      const groove = 0.5 + 0.5 * Math.sin(simTime * (o.bpm / 60) * Math.PI);
      const hat = Math.exp(-(((beatPhase * 2) % 1) * 9.0));
      bass = kick * 0.85 * react;
      mid = groove * 0.55 * react;
      treble = hat * 0.5 * react;
    }

    ptrOn += (ptrTargetOn - ptrOn) * Math.min(1, dtSec * 8);
    if (pulseAge >= 0) {
      pulseAge += dtSec;
      if (pulseAge > 2.3) pulseAge = -1;
    }

    const resolvedInkHex = o.ink ? resolveColor(o.ink, element) : null;
    const inkPalette = !explicitPalette && resolvedInkHex ? singleColorToFiveStops(resolvedInkHex) : null;
    const stops = resolveFiveStops(inkPalette ?? o.palette, element);
    const clr = readClearRect();

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texAtlas);

    gl.uniform1i(loc.uAtlas, 0);
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform1f(loc.uDpr, dpr);
    gl.uniform1f(loc.uTime, simTime);
    gl.uniform1i(loc.uStyle, STYLE_ID[o.style] ?? 0);
    gl.uniform1i(loc.uFinish, FINISH_ID[o.finish] ?? 0);
    gl.uniform1f(loc.uCellPx, clamp(o.cellSize, 6, 28) * dpr);
    gl.uniform1f(loc.uGlyphCount, glyphCount);
    gl.uniform1f(loc.uWide, atlasWide ? 1 : 0);
    gl.uniform1f(loc.uBass, bass);
    gl.uniform1f(loc.uMid, mid);
    gl.uniform1f(loc.uTreble, treble);
    gl.uniform2f(loc.uPointer, ptrX, ptrY);
    gl.uniform1f(loc.uPointerOn, hoverEnabled() ? ptrOn : 0);
    gl.uniform3f(loc.uPulse, pulseX, pulseY, pulseAge);
    gl.uniform4f(loc.uClear, clr[0], clr[1], clr[2], clr[3]);
    const inkRgb = resolvedInkHex ? parseCssColor(resolvedInkHex, [0.9, 0.9, 0.9]) : [0.9, 0.9, 0.9];
    gl.uniform3f(loc.uInk, inkRgb[0], inkRgb[1], inkRgb[2]);
    gl.uniform1f(loc.uHasInk, resolvedInkHex ? 1 : 0);
    const flat = new Float32Array(15);
    for (let i = 0; i < 5; i++) {
      flat[i * 3] = stops[i][0];
      flat[i * 3 + 1] = stops[i][1];
      flat[i * 3 + 2] = stops[i][2];
    }
    gl.uniform3fv(loc.uPal, flat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const loop = (now: number) => {
    if (destroyed || paused || !visible || isDeterministic() || (typeof document !== 'undefined' && document.hidden)) {
      rafId = 0;
      return;
    }
    const dt = lastNow ? Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)) : 0.016;
    lastNow = now;
    if (!reduced()) {
      simTime += dt * Math.max(0, state.current.speed);
    }
    renderFrame(dt);
    if (!reduced() && (state.current.speed > 0 || pulseAge >= 0 || ptrOn > 0.01)) {
      rafId = requestAnimationFrame(loop);
    } else {
      rafId = 0;
    }
  };

  const kickLoop = () => {
    if (destroyed || paused || !gl) return;
    if (isDeterministic()) {
      renderFrame(0);
      return;
    }
    if (!visible || (typeof document !== 'undefined' && document.hidden)) return;
    if (reduced()) {
      renderFrame(0);
      return;
    }
    if (!rafId && typeof requestAnimationFrame === 'function') {
      lastNow = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!hoverEnabled()) return;
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      ptrTargetOn = 0;
      return;
    }
    ptrX = clamp01((e.clientX - r.left) / r.width);
    ptrY = clamp01((e.clientY - r.top) / r.height);
    ptrTargetOn = 1;
    kickLoop();
  };

  const onPointerLeave = () => {
    ptrTargetOn = 0;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!clickEnabled()) return;
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    pulseX = clamp01((e.clientX - r.left) / r.width);
    pulseY = clamp01((e.clientY - r.top) / r.height);
    pulseAge = 0;
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    kickLoop();
  };

  const mountGl = () => {
    if (typeof document === 'undefined') return false;
    const c = document.createElement('canvas');
    c.dataset.asciiWrapped = '';
    c.setAttribute('aria-hidden', 'true');
    c.style.position = 'absolute';
    c.style.inset = '0';
    c.style.width = '100%';
    c.style.height = '100%';
    c.style.pointerEvents = 'none';
    c.style.zIndex = '0';
    c.style.borderRadius = 'inherit';

    const preserveBuffer = state.current.preserveDrawingBuffer ?? (getRenderMode().preserveDrawingBuffer || isDeterministic());
    const ctx = c.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: preserveBuffer,
    });
    if (!ctx) return false;

    const allowSoftware = state.current.allowSoftware ?? (getRenderMode().allowSoftware || isDeterministic());
    if (!allowSoftware) {
      try {
        const info = ctx.getExtension?.('WEBGL_debug_renderer_info');
        const renderer = String(ctx.getParameter?.(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER) ?? '');
        if (SOFTWARE_RENDERER.test(renderer)) {
          ctx.getExtension?.('WEBGL_lose_context')?.loseContext();
          return false;
        }
      } catch {
        // Ignore renderer query failures.
      }
    }

    const compile = (type: number, src: string) => {
      const sh = ctx.createShader(type);
      if (!sh) return null;
      ctx.shaderSource(sh, src);
      ctx.compileShader(sh);
      if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) {
        ctx.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(ctx.VERTEX_SHADER, VERT);
    const fs = compile(ctx.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      if (vs) ctx.deleteShader(vs);
      if (fs) ctx.deleteShader(fs);
      return false;
    }
    const p = ctx.createProgram();
    if (!p) return false;
    ctx.attachShader(p, vs);
    ctx.attachShader(p, fs);
    ctx.linkProgram(p);
    ctx.deleteShader(vs);
    ctx.deleteShader(fs);
    if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) {
      ctx.deleteProgram(p);
      return false;
    }

    const v = ctx.createVertexArray();
    const ta = ctx.createTexture();
    if (!v || !ta) {
      ctx.deleteProgram(p);
      return false;
    }
    ctx.bindTexture(ctx.TEXTURE_2D, ta);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);

    const names = [
      'uAtlas', 'uRes', 'uDpr', 'uTime', 'uStyle', 'uFinish', 'uCellPx', 'uGlyphCount', 'uWide',
      'uBass', 'uMid', 'uTreble', 'uPointer', 'uPointerOn', 'uPulse', 'uClear', 'uPal', 'uInk', 'uHasInk',
    ];
    for (const n of names) loc[n] = ctx.getUniformLocation(p, n);

    canvas = c;
    gl = ctx;
    prog = p;
    vao = v;
    texAtlas = ta;

    if (typeof getComputedStyle === 'function') {
      const pos = getComputedStyle(element).position;
      if (!pos || pos === 'static') styles.set(element, 'position', 'relative');
    }
    element.insertBefore(c, element.firstChild);
    syncSize();
    uploadAtlas(state.current.charset);
    syncAudioSource(state.current.audio);

    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        syncSize();
        renderFrame(0);
      });
      ro.observe(element);
    }
    if (state.current.lazy && !isDeterministic() && typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(
        (entries) => {
          visible = entries.some((en) => en.isIntersecting);
          if (visible) kickLoop();
          else if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        },
        { rootMargin: '120px' },
      );
      io.observe(element);
    }

    unwatchTheme = watchTheme(() => {
      if (!destroyed && gl) renderFrame(0);
    });
    unwatchMotion = watchMotionPreference(() => {
      if (destroyed || !gl) return;
      if (reduced()) {
        if (rafId && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = 0; }
        renderFrame(0);
      } else {
        kickLoop();
      }
    });
    unwatchVisibility = watchVisibility(() => {
      if (destroyed || !gl) return;
      if (typeof document !== 'undefined' && document.hidden) {
        if (rafId && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = 0; }
      } else {
        kickLoop();
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      document.addEventListener('pointerleave', onPointerLeave, { passive: true });
    }

    renderFrame(0);
    if (!isDeterministic()) kickLoop();
    return true;
  };

  if (typeof document !== 'undefined') {
    mountGl();
  }

  const resumeLive = () => {
    paused = false;
    manualSeek = false;
    state.current = { ...state.current, time: undefined, frame: undefined };
    kickLoop();
  };

  const surfaceShim = {
    field: null,
    play: resumeLive,
    pause() {
      paused = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    destroy() {},
  } as unknown as Parameters<typeof handle>[0] extends () => infer R ? NonNullable<R> : never;

  const h = handle(
    () => (gl && !destroyed ? surfaceShim : null),
    state,
    () => {
      syncAudioSource(state.current.audio);
      const det = detTimeOf(state.current);
      if (det !== undefined) {
        if (rafId && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = 0; }
        simTime = det + seedOffset(state.current.seed);
        renderFrame(0);
      } else {
        renderFrame(0);
        if (!manualSeek) kickLoop();
      }
    },
    {
      get canvas() { return destroyed ? null : canvas; },
      pulse(x = 0.5, y = 0.5) {
        pulseX = clamp01(x);
        pulseY = clamp01(y);
        pulseAge = 0;
        kickLoop();
      },
      setAudioLevels(bass: number, mid = bass * 0.7, treble = bass * 0.5) {
        hasExternalLevels = true;
        extBass = bass;
        extMid = mid;
        extTreble = treble;
        kickLoop();
      },
      seek(seconds: number) {
        if (destroyed || typeof seconds !== 'number' || !Number.isFinite(seconds)) return;
        manualSeek = true;
        if (rafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        simTime = seconds + seedOffset(state.current.seed);
        renderFrame(0);
      },
      renderFrame(seconds?: number) {
        if (destroyed) return;
        if (typeof seconds === 'number' && Number.isFinite(seconds)) {
          manualSeek = true;
          if (rafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          simTime = seconds + seedOffset(state.current.seed);
        } else {
          const det = detTimeOf(state.current);
          if (det !== undefined) simTime = det + seedOffset(state.current.seed);
        }
        renderFrame(0);
      },
      renderFrameAt(seconds: number) {
        if (destroyed || typeof seconds !== 'number' || !Number.isFinite(seconds)) return;
        manualSeek = true;
        if (rafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        simTime = seconds + seedOffset(state.current.seed);
        renderFrame(0);
      },
      renderFrameIndex(frameIndex: number, fps?: number) {
        if (destroyed || typeof frameIndex !== 'number' || !Number.isFinite(frameIndex)) return;
        const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0
          ? fps
          : (typeof state.current.fps === 'number' && Number.isFinite(state.current.fps) && state.current.fps > 0 ? state.current.fps : 30);
        manualSeek = true;
        if (rafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        simTime = frameIndex / rate + seedOffset(state.current.seed);
        renderFrame(0);
      },
      resume: resumeLive,
    },
    () => {
      destroyed = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ro?.disconnect();
      io?.disconnect();
      unwatchTheme?.();
      unwatchTheme = null;
      unwatchMotion?.();
      unwatchMotion = null;
      unwatchVisibility?.();
      unwatchVisibility = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        document.removeEventListener('pointerleave', onPointerLeave);
      }
      if (ownedCtx && audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      if (gl) {
        if (texAtlas) gl.deleteTexture(texAtlas);
        if (vao) gl.deleteVertexArray(vao);
        if (prog) gl.deleteProgram(prog);
        gl.getExtension?.('WEBGL_lose_context')?.loseContext();
      }
      if (canvas) {
        canvas.width = canvas.height = 1;
        canvas.remove();
      }
      canvas = null;
      gl = null;
      styles.restore();
    },
  );
  const baseUpdate = h.update;
  h.update = (next) => {
    if ('palette' in next) explicitPalette = next.palette !== undefined;
    baseUpdate(next);
  };
  return h;
}

export const WRAPPED_FIELD_DEFAULTS = DEFAULTS;
