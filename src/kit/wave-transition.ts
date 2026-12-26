import { getRenderMode } from '../field/field-gl';
import { isWideGlyph, resolveCharset, WIDE_FONT } from '../studio/characters';
import { PALETTES } from '../taxonomy';
import { fieldSupported, handle, isDark, prefersReduced, resolveColor, styleKeeper, type KitHandle, type KitOptions } from './core';
import { resolveShaderPalette, SHADER_PALETTES } from './shader-palettes';

export type WaveDirection = 'horizontal' | 'vertical' | 'radial';
export type WavePalette =
  | 'ink'
  | 'cyanotype'
  | 'vermilion'
  | 'brass'
  | 'phosphor'
  | 'glass'
  | 'prism'
  | 'cobalt'
  | 'ember'
  | string[]
  | (string & {});
export type WaveMark = 'ascii' | 'bayer' | 'blue-noise' | 'glass' | 'glyph' | 'dot';

export interface WaveTransitionOptions extends KitOptions {
  /** Wave sweep geometry across the container. Default `'horizontal'`. */
  direction?: WaveDirection;
  /** Reverse sweep direction (right-to-left or bottom-to-top). Default `false`. */
  reverse?: boolean;
  /**
   * Ink & caustic palette along the refracting liquid crest:
   * `'ink'` (Asciify editorial carbon/silver/bone), `'cyanotype'`, `'vermilion'`, `'brass'`,
   * `'phosphor'`, `'glass'`, `'prism'`, `'cobalt'`, `'ember'`, or 2–6 CSS colours. Default `'ink'`.
   */
  palette?: WavePalette;
  /**
   * Surface finish inside the liquid wave crest:
   * `'ascii'` (HiDPI monospace ASCII glyph refraction from the live font atlas — default),
   * `'bayer'` (64-level ordered Bayer 8×8 halftone refraction),
   * `'blue-noise'` (pattern-free photonic dither grain),
   * `'glass'` (pure smooth crystal liquid lens),
   * `'glyph'` (alias for `'ascii'`), or `'dot'` (micro-halftone dot screen).
   */
  mark?: WaveMark;
  /** Custom density-ordered character ramp or named `CHARACTER_SETS` key for `'ascii'` / `'glyph'` marks. Default `' .·:-=+*#%@'`. */
  charset?: string;
  /** Character cell pitch in CSS pixels for `'ascii'` / `'glyph'` marks (7–18). Default `8.5`. */
  cellSize?: number;
  /** Total wave sweep duration in ms. Default `900`. */
  duration?: number;
  /** Width of the refractive lens swell (0.14–0.5). Default `0.26`. */
  band?: number;
  /** Curvature bow of the wavefront for horizontal/vertical sweeps (0–0.45). Default `0.24`. */
  curvature?: number;
  /** Organic liquid flow along the wavefront (0–1). Default `0.42`. */
  turbulence?: number;
  /** Snell's-law UV refraction bend strength (0–1). Default `0.78`. */
  refraction?: number;
  /** Progressive directional optical blur inside the wave swell (0–1). Default `0.58`. */
  blur?: number;
  /** Physical RGB Cauchy chromatic dispersion strength (0–1). Default `0.36`. */
  chromatic?: number;
  /** Specular Fresnel caustic highlight glow along the wave rim (0–1). Default `0.46`. */
  bloom?: number;
  /** Default origin for `'radial'` sweeps (an element or CSS pixel coordinates). */
  origin?: HTMLElement | { x: number; y: number } | null;
}

export interface WaveTransitionHandle extends KitHandle<WaveTransitionOptions> {
  /**
   * Captures the outgoing view at Retina DPR with exact DOM baseline calibration,
   * swaps to the incoming view via `render()`, and runs a continuous 60 fps HiDPI WebGL2
   * liquid-refraction shader that crystallizes into ASCII glyphs or Bayer8/blue-noise ink
   * along the curved wavefront — zero blank frames, zero layout shift.
   */
  swap(
    render: () => void | Promise<void>,
    override?: {
      direction?: WaveDirection;
      reverse?: boolean;
      origin?: HTMLElement | { x: number; y: number } | null;
      palette?: WavePalette;
      mark?: WaveMark;
      charset?: string;
    },
  ): Promise<void>;
  readonly busy: boolean;
}

/** Curated Asciify editorial & optical palettes (deep ink → mid tone → specular crest), aligned to canonical `PALETTES` / `SHADER_PALETTES`. */
export const WAVE_PALETTES = {
  ink: {
    dark: ['#262522', '#b8b3a8', '#f6f3ec'],
    light: ['#141312', '#524e47', '#f4f1ea'],
  },
  cyanotype: {
    dark: PALETTES.cyanotype,
    light: [PALETTES.cyanotype[1], PALETTES.cyanotype[2], PALETTES.cyanotype[4]],
  },
  vermilion: {
    dark: PALETTES.vermilion,
    light: [PALETTES.vermilion[1], PALETTES.vermilion[2], PALETTES.vermilion[4]],
  },
  brass: {
    dark: ['#6e522c', '#ccaa6a', '#fff6e4'],
    light: ['#594120', '#a88342', '#faf0db'],
  },
  phosphor: {
    dark: PALETTES.phosphor,
    light: [PALETTES.phosphor[1], PALETTES.phosphor[2], PALETTES.phosphor[4]],
  },
  glass: {
    dark: ['#9fb4cc', '#d8e4f2', '#ffffff'],
    light: ['#6c7a8c', '#b7c4d4', '#ffffff'],
  },
  prism: {
    dark: ['#5b46e8', '#d94899', '#ff9f4a', '#fff6dc'],
    light: ['#4f3cd9', '#cc3385', '#eb7a28', '#fff2cc'],
  },
  cobalt: {
    dark: PALETTES.cobalt,
    light: [PALETTES.cobalt[1], PALETTES.cobalt[2], PALETTES.cobalt[4]],
  },
  ember: {
    dark: SHADER_PALETTES.ember,
    light: [SHADER_PALETTES.ember[1], SHADER_PALETTES.ember[2], SHADER_PALETTES.ember[4]],
  },
} as const;

const DEFAULT_CHARSET = ' .·:-=+*#%@';

const DEFAULTS = {
  direction: 'horizontal' as WaveDirection,
  reverse: false,
  palette: 'ink' as WavePalette,
  mark: 'ascii' as WaveMark,
  charset: DEFAULT_CHARSET,
  cellSize: 8.5,
  duration: 900,
  band: 0.26,
  curvature: 0.24,
  turbulence: 0.42,
  refraction: 0.78,
  blur: 0.58,
  chromatic: 0.36,
  bloom: 0.46,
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
 * High-DPI Asciify optical liquid-refraction shader:
 * - Analytical curved SDF wavefront with smooth 3-octave FBM flow
 * - Snell's-law surface-normal UV bending on BOTH outgoing (uFrom) and incoming (uTo) textures
 * - 7-tap progressive optical blur + restrained RGB Cauchy chromatic dispersion
 * - Crisp Retina monospace ASCII font-atlas crystallization (mark == 0), 64-level Bayer8 print
 *   refraction (mark == 1), pattern-free Blue Noise (mark == 2), pure Liquid Glass (mark == 3),
 *   or angled Halftone Dot Screen (mark == 4) — all zero blank frames, zero shift.
 */
const FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform sampler2D uAtlas;
uniform vec2 uRes;
uniform float uDpr;
uniform float uProgress;    // 0.0 -> 1.0 raw time
uniform float uTime;
uniform int uDir;           // 0 = horizontal, 1 = vertical, 2 = radial
uniform float uReverse;     // 0.0 or 1.0
uniform vec2 uOrigin;       // normalized 0..1 (top-left origin)
uniform float uBand;        // lens half-width
uniform float uCurvature;
uniform float uTurbulence;
uniform float uRefraction;
uniform float uBlur;
uniform float uChromatic;
uniform float uBloom;
uniform int uMark;          // 0=ascii/glyph, 1=bayer, 2=blue-noise, 3=glass, 4=dot
uniform float uCellPx;      // physical pixels per ASCII cell
uniform float uGlyphCount;  // number of glyphs in uAtlas
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform vec3 uTintC;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.48;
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

float waveEase(float t) {
  float x = clamp(t, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float waveSdf(vec2 uv, float travel) {
  float aspect = uRes.x / max(1.0, uRes.y);
  if (uDir == 2) {
    vec2 d = (uv - uOrigin) * vec2(aspect, 1.0);
    float dist = length(d);
    vec2 c0 = (vec2(0.0, 0.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c1 = (vec2(1.0, 0.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c2 = (vec2(0.0, 1.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c3 = (vec2(1.0, 1.0) - uOrigin) * vec2(aspect, 1.0);
    float maxR = max(max(length(c0), length(c1)), max(length(c2), length(c3)));
    float ang = atan(d.y, d.x);
    float organic = (fbm(vec2(cos(ang) * 1.4 + uTime * 0.9, sin(ang) * 1.4 - uTime * 0.7)) - 0.5) * 0.13 * uTurbulence;
    float front = -uBand * 0.95 + travel * (maxR + uBand * 2.15);
    return (dist + organic * maxR) - front;
  }

  float primary = uDir == 1 ? (uReverse > 0.5 ? 1.0 - uv.y : uv.y) : (uReverse > 0.5 ? 1.0 - uv.x : uv.x);
  float crossAxis = uDir == 1 ? uv.x : uv.y;
  float bow = uCurvature * (1.0 - 4.0 * (crossAxis - 0.5) * (crossAxis - 0.5));
  float flow = (fbm(vec2(crossAxis * 2.6, uTime * 0.85)) - 0.5) * 0.12 * uTurbulence
             + sin(crossAxis * 6.28318 + uTime * 2.3) * 0.014 * uTurbulence;
  float front = -uBand * 1.05 + travel * (1.0 + uBand * 2.35 + uCurvature * 0.55);
  return (primary - bow * 0.58 + flow) - front;
}

vec3 sampleDispersed(sampler2D tex, vec2 uv, vec2 dirVec, float blurAmt, float chromaAmt) {
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  for (int i = -3; i <= 3; i++) {
    float fi = float(i) / 3.0;
    float w = exp(-fi * fi * 2.4);
    vec2 bOff = dirVec * fi * blurAmt;
    vec2 uvR = clamp(uv + bOff + dirVec * (chromaAmt * 1.2), 0.001, 0.999);
    vec2 uvG = clamp(uv + bOff, 0.001, 0.999);
    vec2 uvB = clamp(uv + bOff - dirVec * (chromaAmt * 1.05), 0.001, 0.999);
    acc.r += texture(tex, uvR).r * w;
    acc.g += texture(tex, uvG).g * w;
    acc.b += texture(tex, uvB).b * w;
    wSum += w;
  }
  return acc / max(0.001, wSum);
}

float sampleGlyph(float idx, vec2 cellUv) {
  float g = clamp(floor(idx + 0.5), 0.0, max(1.0, uGlyphCount - 1.0));
  vec2 atlasUv = vec2((g + clamp(cellUv.x, 0.02, 0.98)) / max(1.0, uGlyphCount), clamp(cellUv.y, 0.02, 0.98));
  return texture(uAtlas, atlasUv).a;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float travel = waveEase(uProgress);

  // Exact zero-distortion endpoints at t == 0 and t == 1
  if (uProgress <= 0.0005) {
    outColor = vec4(texture(uFrom, uv).rgb, 1.0);
    return;
  }
  if (uProgress >= 0.9995) {
    outColor = vec4(texture(uTo, uv).rgb, 1.0);
    return;
  }

  float env = sin(3.14159265 * clamp(uProgress, 0.0, 1.0));
  env = pow(max(0.0, env), 0.55);

  float sigma = max(0.036, uBand * (0.58 + 0.42 * env));
  float sd = waveSdf(uv, travel);

  vec2 eps = vec2(2.0 / max(1.0, uRes.x), 2.0 / max(1.0, uRes.y));
  float sdX = waveSdf(uv + vec2(eps.x, 0.0), travel) - waveSdf(uv - vec2(eps.x, 0.0), travel);
  float sdY = waveSdf(uv + vec2(0.0, eps.y), travel) - waveSdf(uv - vec2(0.0, eps.y), travel);
  vec2 grad = vec2(sdX, sdY);
  vec2 N = grad / max(1e-5, length(grad));

  float normD = sd / sigma;
  float swell = exp(-normD * normD * 2.45) * env;
  float slope = (-2.0 * normD * exp(-normD * normD * 2.1)) * env;
  float mixT = smoothstep(sigma * 0.44, -sigma * 0.44, sd);

  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 aspectFix = vec2(1.0 / max(0.5, aspect), 1.0);
  float refractMag = uRefraction * 0.064;
  vec2 bendDir = N * aspectFix;

  vec2 uvFrom = clamp(uv - bendDir * (slope * refractMag * 1.15 + swell * refractMag * 0.44), 0.001, 0.999);
  vec2 uvTo   = clamp(uv + bendDir * (slope * refractMag * 1.0 - swell * refractMag * 0.34), 0.001, 0.999);
  vec2 centerPull = (uv - 0.5) * (-0.02 * swell * uRefraction);
  uvFrom = clamp(uvFrom + centerPull, 0.001, 0.999);
  uvTo   = clamp(uvTo + centerPull * 0.72, 0.001, 0.999);

  float blurAmt = uBlur * 0.014 * swell;
  float chromaAmt = uChromatic * 0.014 * (abs(slope) * 0.95 + swell * 0.5);

  vec3 colFrom = swell > 0.005
    ? sampleDispersed(uFrom, uvFrom, bendDir, blurAmt, chromaAmt)
    : texture(uFrom, uv).rgb;
  vec3 colTo = swell > 0.005
    ? sampleDispersed(uTo, uvTo, bendDir, blurAmt, chromaAmt)
    : texture(uTo, uv).rgb;

  vec3 col = mix(colFrom, colTo, mixT);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

  float leadRim = exp(-pow((normD - 0.22) * 3.8, 2.0)) * env;
  float trailRim = exp(-pow((normD + 0.26) * 3.1, 2.0)) * env;
  float rim = max(leadRim, trailRim * 0.85);
  float coreGlow = pow(swell, 1.9);
  float causticWave = 0.5 + 0.5 * sin((uv.x * 7.5 + uv.y * 6.0) + uTime * 2.6 + fbm(uv * 4.2) * 3.4);

  vec3 spectral = mix(uTintA, uTintB, clamp(0.5 - normD * 0.72 + causticWave * 0.16, 0.0, 1.0));
  vec3 specHi = mix(spectral, uTintC, 0.62);

  if (uMark == 0 && swell > 0.015) {
    // ASCIIFY SIGNATURE: refracted liquid wavefront crystallizes into crisp Retina monospace glyphs
    // Uses smooth per-pixel refracted substrate (ZERO rectangular mosaic tiles!) with razor-sharp atlas glyphs
    vec2 cellDim = vec2(max(5.5, uCellPx * 0.62), max(7.5, uCellPx * 1.04));
    vec2 fragTop = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec2 cellId = floor(fragTop / cellDim);
    vec2 cellUv = fract(fragTop / cellDim);
    vec2 cellCenterUv = clamp(((cellId + 0.5) * cellDim) / uRes, 0.001, 0.999);

    vec2 cUvFrom = clamp(cellCenterUv - bendDir * (slope * refractMag * 1.15 + swell * refractMag * 0.44) + centerPull, 0.001, 0.999);
    vec2 cUvTo   = clamp(cellCenterUv + bendDir * (slope * refractMag * 1.0 - swell * refractMag * 0.34) + centerPull * 0.72, 0.001, 0.999);
    vec3 cCol = mix(texture(uFrom, cUvFrom).rgb, texture(uTo, cUvTo).rgb, mixT);
    float cLuma = dot(cCol, vec3(0.2126, 0.7152, 0.0722));

    vec2 texel = cellDim / uRes;
    float lumR = dot(mix(texture(uFrom, clamp(cUvFrom + vec2(texel.x, 0.0), 0.001, 0.999)).rgb,
                         texture(uTo,   clamp(cUvTo   + vec2(texel.x, 0.0), 0.001, 0.999)).rgb, mixT), vec3(0.2126, 0.7152, 0.0722));
    float lumD = dot(mix(texture(uFrom, clamp(cUvFrom + vec2(0.0, texel.y), 0.001, 0.999)).rgb,
                         texture(uTo,   clamp(cUvTo   + vec2(0.0, texel.y), 0.001, 0.999)).rgb, mixT), vec3(0.2126, 0.7152, 0.0722));
    float edgeBoost = clamp((abs(cLuma - lumR) + abs(cLuma - lumD)) * 2.1, 0.0, 0.65);

    // Smooth per-pixel ground polarity so edges never tile into hard checkerboard blocks
    float smoothLight = smoothstep(0.46, 0.72, luma);
    float tonalDensity = mix(cLuma, 1.0 - cLuma, smoothLight);
    float ripple = (hash21(cellId + floor(uTime * 11.0)) - 0.5) * 0.16 * rim;
    float glyphTone = clamp(tonalDensity * 0.78 + edgeBoost * 0.55 + swell * 0.34 + ripple, 0.12, 0.98);
    float glyphIdx = glyphTone * (uGlyphCount - 1.0);

    vec2 gShift = bendDir * (uChromatic * 0.15 * (abs(slope) + 0.32));
    float gR = sampleGlyph(glyphIdx, cellUv + gShift);
    float gG = sampleGlyph(glyphIdx, cellUv);
    float gB = sampleGlyph(glyphIdx, cellUv - gShift);
    vec3 gMask = vec3(gR, gG, gB);

    // Continuous smooth refracted substrate (never blocky cCol!) softened gently so glyphs float with gallery contrast
    vec3 darkSub = mix(col * 0.36, uTintA * 0.25, 0.42);
    vec3 lightSub = mix(col, vec3(0.962, 0.950, 0.922), 0.38);
    vec3 substrate = mix(darkSub, lightSub, smoothLight);

    // Crisp luminous editorial glyphs on dark, crisp carbon/print glyphs on bright paper
    vec3 darkGlyphInk = mix(mix(col * 1.18 + 0.16, uTintB, 0.58), uTintC, clamp(leadRim * 0.75 + edgeBoost * 0.35, 0.0, 1.0));
    vec3 lightGlyphInk = mix(uTintA, col * 0.28, 0.2);
    vec3 glyphInk = mix(darkGlyphInk, lightGlyphInk, smoothLight);

    vec3 asciiCol = substrate * (1.0 - gMask * 0.9) + glyphInk * gMask;
    float asciiWeight = smoothstep(0.05, 0.52, swell);
    col = mix(col, asciiCol, asciiWeight * 0.92);
    col += specHi * (leadRim * 0.2 * uBloom * mix(1.0, 0.2, smoothLight));
  } else if (uMark == 1 && swell > 0.015) {
    // 64-LEVEL BAYER 8x8 ORDERED PRINT REFRACTION
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);
    float b = bayer8(ivec2(floor(px / 1.5)));
    float isLight = smoothstep(0.42, 0.66, luma);
    float bit = step(b, clamp(luma * 0.94 + (leadRim * 0.14 - trailRim * 0.08), 0.02, 0.98));
    vec3 inkDark = mix(col * 0.24, uTintA * 0.45, 0.45);
    vec3 inkLight = mix(col * 1.15 + 0.08, uTintC, 0.48);
    vec3 ditherCol = mix(inkDark, inkLight, bit);
    float dWeight = smoothstep(0.06, 0.5, swell);
    col = mix(col, ditherCol, dWeight * 0.86);
    col += specHi * (leadRim * 0.26 * uBloom * mix(1.0, 0.3, isLight));
  } else if (uMark == 2 && swell > 0.015) {
    // PATTERN-FREE BLUE NOISE / IGN PHOTONIC GRAIN REFRACTION
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);
    float n = ign(floor(px * 1.25) + uTime * 37.0);
    float bit = step(n, clamp(luma + (leadRim * 0.14 - 0.05), 0.02, 0.98));
    vec3 ditherCol = mix(mix(col * 0.22, uTintA * 0.4, 0.45), mix(col * 1.12 + 0.08, uTintC, 0.45), bit);
    col = mix(col, ditherCol, smoothstep(0.06, 0.5, swell) * 0.82);
    col += specHi * (leadRim * 0.24 * uBloom * mix(1.0, 0.3, smoothstep(0.4, 0.85, luma)));
  } else if (uMark == 4 && swell > 0.015) {
    // ANGLED LITHOGRAPHIC HALFTONE DOT SCREEN REFRACTION
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);
    float c45 = 0.70710678;
    vec2 rot = mat2(c45, -c45, c45, c45) * px;
    vec2 f = fract(rot / 4.5) - 0.5;
    float r = length(f);
    float isLight = smoothstep(0.45, 0.65, luma);
    float dotRadius = mix(sqrt(clamp(luma, 0.0, 1.0)) * 0.58, sqrt(clamp(1.0 - luma, 0.0, 1.0)) * 0.58, isLight);
    float dotMask = smoothstep(dotRadius + 0.06, dotRadius - 0.06, r);
    vec3 htCol = mix(
      mix(col * 0.25, mix(col * 1.15 + 0.1, uTintC, 0.4), dotMask),
      mix(mix(col, vec3(0.96, 0.95, 0.92), 0.2), uTintA, dotMask),
      isLight
    );
    col = mix(col, htCol, smoothstep(0.06, 0.5, swell) * 0.86);
  } else if (swell > 0.01) {
    // PURE CRYSTAL LIQUID GLASS (mark == 3)
    float darkBoost = mix(1.0, 0.42, smoothstep(0.35, 0.88, luma));
    vec3 sheen = spectral * (trailRim * 0.3 + coreGlow * 0.2 * (0.75 + 0.25 * causticWave))
               + specHi * (leadRim * 0.46);
    vec3 lightGlaze = mix(col, mix(col, spectral, 0.2), (leadRim * 0.5 + trailRim * 0.3) * uBloom * smoothstep(0.45, 0.92, luma));
    col = lightGlaze + sheen * uBloom * darkBoost;
    col += (ign(gl_FragCoord.xy) - 0.5) * (1.2 / 255.0) * swell;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function parseHexToVec3(cssColor: string, fallback: [number, number, number]): [number, number, number] {
  const s = cssColor.trim();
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

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (rad <= 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function isVisibleBg(bg: string): boolean {
  if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') return false;
  const m = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/i.exec(bg);
  return !m || Number(m[1]) > 0.005;
}

function applyTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') return text.replace(/\b\w/g, (c) => c.toUpperCase());
  return text;
}

/** Builds a razor-sharp 2x Retina monospace ASCII glyph atlas canvas for the WebGL2 fragment shader. */
function buildGlyphAtlasCanvas(charset: string): { canvas: HTMLCanvasElement; count: number } {
  const resolved = resolveCharset(charset);
  const chars = Array.from(resolved && Array.from(resolved).length >= 2 ? resolved : DEFAULT_CHARSET);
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
    const normalFont = `500 ${Math.round(cell * 0.74)}px "Geist Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    const wideFont = `500 ${Math.round(cell * 0.72)}px ${WIDE_FONT}`;
    ctx.font = normalFont;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (!ch || ch === ' ') continue;
      const wide = isWideGlyph(ch);
      if (wide) ctx.font = wideFont;
      ctx.fillText(ch, i * cell + cell * 0.5, cell * 0.52);
      if (wide) ctx.font = normalFont;
    }
  }
  return { canvas, count: chars.length };
}

/**
 * Zero-dependency Retina DOM-to-Canvas compositor with exact alphabetic baseline & line-width calibration.
 * Eliminates vertical/horizontal text jumps when handing off between real DOM and the WebGL2 wave overlay.
 */
function captureElementToCanvas(
  root: HTMLElement,
  target: HTMLCanvasElement,
  dpr: number,
  fixedW?: number,
  fixedH?: number,
): boolean {
  const rootRect = root.getBoundingClientRect();
  const w = Math.max(1, Math.round(fixedW ?? rootRect.width));
  const h = Math.max(1, Math.round(fixedH ?? rootRect.height));
  const pw = Math.max(2, Math.round(w * dpr));
  const ph = Math.max(2, Math.round(h * dpr));
  if (target.width !== pw || target.height !== ph) {
    target.width = pw;
    target.height = ph;
  }
  const ctx = target.getContext('2d');
  if (!ctx) return false;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let backdrop = '#0d0d0c';
  let cur: HTMLElement | null = root;
  while (cur) {
    const bg = getComputedStyle(cur).backgroundColor;
    if (isVisibleBg(bg)) {
      backdrop = bg;
      break;
    }
    cur = cur.parentElement;
  }
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, w, h);

  const range = typeof document !== 'undefined' && document.createRange ? document.createRange() : null;

  const paintNode = (el: HTMLElement) => {
    if (el.dataset.asciiWave !== undefined || el.dataset.waveIgnore !== undefined) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const opacity = parseFloat(cs.opacity);
    if (!(opacity > 0.005)) return;

    const r = el.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5) return;
    const x = r.left - rootRect.left;
    const y = r.top - rootRect.top;
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;

    ctx.save();
    ctx.globalAlpha *= clamp01(opacity);

    const clips = el !== root && (cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowX === 'hidden' || radius > 1);
    if (clips) {
      roundedRectPath(ctx, x, y, r.width, r.height, radius);
      ctx.clip();
    }

    if (isVisibleBg(cs.backgroundColor)) {
      roundedRectPath(ctx, x, y, r.width, r.height, radius);
      ctx.fillStyle = cs.backgroundColor;
      ctx.fill();
    }

    if (cs.backgroundImage && cs.backgroundImage.startsWith('linear-gradient(')) {
      const colors = cs.backgroundImage.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/gi);
      if (colors && colors.length >= 2) {
        const horiz = /90deg|to right/i.test(cs.backgroundImage);
        const grad = horiz
          ? ctx.createLinearGradient(x, y, x + r.width, y)
          : ctx.createLinearGradient(x, y, x, y + r.height);
        colors.forEach((c, idx) => grad.addColorStop(idx / (colors.length - 1), c));
        roundedRectPath(ctx, x, y, r.width, r.height, radius);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    const bt = parseFloat(cs.borderTopWidth) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    if (bt > 0 && bl > 0 && isVisibleBg(cs.borderTopColor)) {
      roundedRectPath(ctx, x + bt * 0.5, y + bt * 0.5, r.width - bt, r.height - bt, radius);
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = bt;
      ctx.stroke();
    } else if (bt > 0 && isVisibleBg(cs.borderTopColor)) {
      ctx.fillStyle = cs.borderTopColor;
      ctx.fillRect(x, y, r.width, bt);
    }

    // Inline SVG icons (arrows, glyphs inside buttons) painted synchronously via Path2D
    if (el.tagName.toLowerCase() === 'svg' && typeof Path2D === 'function') {
      const vb = (el.getAttribute('viewBox') || '0 0 24 24').trim().split(/[\s,]+/).map(Number);
      const vbW = vb[2] || 24;
      const vbH = vb[3] || 24;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r.width / vbW, r.height / vbH);
      ctx.strokeStyle = cs.color || '#ffffff';
      ctx.fillStyle = cs.color || '#ffffff';
      ctx.lineWidth = parseFloat(el.getAttribute('stroke-width') || '1.75') || 1.75;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const pathEl of Array.from(el.querySelectorAll('path'))) {
        const d = pathEl.getAttribute('d');
        if (!d) continue;
        const p2d = new Path2D(d);
        const fillAttr = pathEl.getAttribute('fill') ?? el.getAttribute('fill');
        const strokeAttr = pathEl.getAttribute('stroke') ?? el.getAttribute('stroke');
        if (fillAttr && fillAttr !== 'none') ctx.fill(p2d);
        if (!strokeAttr || strokeAttr !== 'none') ctx.stroke(p2d);
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    if (el.tagName === 'IMG') {
      const img = el as HTMLImageElement;
      if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        ctx.save();
        if (cs.filter && cs.filter !== 'none') ctx.filter = cs.filter;
        if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') {
          ctx.globalCompositeOperation = cs.mixBlendMode as GlobalCompositeOperation;
        }
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const fit = cs.objectFit || 'fill';
        if (fit === 'cover' || fit === 'contain') {
          const scale = fit === 'cover' ? Math.max(r.width / iw, r.height / ih) : Math.min(r.width / iw, r.height / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = x + (r.width - dw) * 0.5;
          const dy = y + (r.height - dh) * 0.5;
          ctx.drawImage(img, dx, dy, dw, dh);
        } else {
          ctx.drawImage(img, x, y, r.width, r.height);
        }
        ctx.restore();
      }
    }

    if (el.tagName === 'CANVAS') {
      const c = el as HTMLCanvasElement;
      if (c.width > 0 && c.height > 0) {
        try {
          ctx.drawImage(c, x, y, r.width, r.height);
        } catch {
          // Ignore tainted canvases
        }
      }
    }

    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        paintNode(child as HTMLElement);
      } else if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim()) {
        const rawText = child.nodeValue;
        const fontSize = parseFloat(cs.fontSize) || 16;
        const fontWeight = cs.fontWeight || '400';
        const fontStyle = cs.fontStyle || 'normal';
        const fontFamily = cs.fontFamily || 'sans-serif';
        ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = cs.color || '#ffffff';
        ctx.textBaseline = 'alphabetic';

        const baseLetterSpacingPx = cs.letterSpacing && cs.letterSpacing !== 'normal'
          ? parseFloat(cs.letterSpacing) || 0
          : 0;
        const setLs = (px: number) => {
          if ('letterSpacing' in ctx) {
            (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
          }
        };
        setLs(baseLetterSpacingPx);

        if (range) {
          interface LineSeg {
            text: string;
            left: number;
            right: number;
            top: number;
            bottom: number;
          }
          const lines: LineSeg[] = [];
          let lineStart = 0;
          let lastTop = Number.NaN;
          let lineLeft = x;
          let lineRight = x;
          let lineBottom = y + fontSize;
          const len = rawText.length;

          for (let i = 0; i < len; i++) {
            const ch = rawText[i];
            if (ch === '\n' || ch === '\r') continue;
            range.setStart(child, i);
            range.setEnd(child, i + 1);
            const rects = range.getClientRects();
            if (!rects.length) continue;
            const cr = rects[0];
            if (cr.width === 0 && cr.height === 0) continue;
            if (Number.isNaN(lastTop)) {
              lastTop = cr.top;
              lineBottom = cr.bottom;
              lineLeft = cr.left;
              lineRight = cr.right;
              lineStart = i;
            } else if (Math.abs(cr.top - lastTop) > fontSize * 0.45) {
              const seg = rawText.slice(lineStart, i).replace(/\s+/g, ' ').trim();
              if (seg) {
                lines.push({
                  text: seg,
                  left: lineLeft - rootRect.left,
                  right: lineRight - rootRect.left,
                  top: lastTop - rootRect.top,
                  bottom: lineBottom - rootRect.top,
                });
              }
              lastTop = cr.top;
              lineBottom = cr.bottom;
              lineLeft = cr.left;
              lineRight = cr.right;
              lineStart = i;
            } else {
              if (cr.right > lineRight) lineRight = cr.right;
              if (cr.bottom > lineBottom) lineBottom = cr.bottom;
              if (cr.top < lastTop) lastTop = cr.top;
            }
          }
          if (!Number.isNaN(lastTop)) {
            const seg = rawText.slice(lineStart).replace(/\s+/g, ' ').trim();
            if (seg) {
              lines.push({
                text: seg,
                left: lineLeft - rootRect.left,
                right: lineRight - rootRect.left,
                top: lastTop - rootRect.top,
                bottom: lineBottom - rootRect.top,
              });
            }
          }

          for (const ln of lines) {
            const out = applyTextTransform(ln.text, cs.textTransform);
            setLs(baseLetterSpacingPx);
            const m = ctx.measureText(out);
            const domW = Math.max(0, ln.right - ln.left);
            // Match exact browser line width (compensates for kerning/sub-pixel tracking differences)
            if (domW > 4 && m.width > 4 && out.length > 1 && Math.abs(domW - m.width) > 0.5) {
              const perCharDelta = (domW - m.width) / (out.length - 1);
              if (Math.abs(perCharDelta) < fontSize * 0.25) {
                setLs(baseLetterSpacingPx + perCharDelta);
              }
            }
            // Exact CSS alphabetic baseline centered inside the browser's Range line box
            const boxH = Math.max(1, ln.bottom - ln.top);
            const asc = m.fontBoundingBoxAscent;
            const desc = m.fontBoundingBoxDescent;
            const baselineY =
              typeof asc === 'number' && typeof desc === 'number' && asc + desc > 0
                ? ln.top + (boxH - (asc + desc)) * 0.5 + asc
                : ln.top + boxH * 0.78;
            ctx.fillText(out, ln.left, baselineY);
          }
          setLs(0);
        } else {
          const out = applyTextTransform(rawText.replace(/\s+/g, ' ').trim(), cs.textTransform);
          ctx.textBaseline = 'top';
          ctx.fillText(out, x, y);
        }
      }
    }

    if (el.classList.contains('wv-scene-media')) {
      const fade = cs.getPropertyValue('--wv-fade').trim();
      if (fade) {
        const isNarrow = w <= 860;
        const grad = isNarrow
          ? ctx.createLinearGradient(x, y, x, y + r.height * 0.34)
          : ctx.createLinearGradient(x, y, x + r.width * 0.3, y);
        grad.addColorStop(0, fade);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, r.width, r.height);
      }
    }

    ctx.restore();
  };

  paintNode(root);
  ctx.restore();
  return true;
}

interface WaveGl {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  vao: WebGLVertexArrayObject;
  texFrom: WebGLTexture;
  texTo: WebGLTexture;
  texAtlas: WebGLTexture;
  glyphCount: number;
  atlasCharset: string;
  loc: Record<string, WebGLUniformLocation | null>;
  uploadAtlas(charset: string): void;
  destroy(): void;
}

function createWaveGl(initialCharset: string, preserveDrawingBuffer: boolean): WaveGl | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.dataset.asciiWave = '';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '4';
  canvas.style.display = 'none';
  canvas.style.borderRadius = 'inherit';

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer,
  });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  const vao = gl.createVertexArray();
  const makeTex = () => {
    const t = gl.createTexture();
    if (!t) return null;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const texFrom = makeTex();
  const texTo = makeTex();
  const texAtlas = makeTex();
  if (!vao || !texFrom || !texTo || !texAtlas) {
    gl.deleteProgram(prog);
    return null;
  }

  const names = [
    'uFrom', 'uTo', 'uAtlas', 'uRes', 'uDpr', 'uProgress', 'uTime', 'uDir', 'uReverse', 'uOrigin',
    'uBand', 'uCurvature', 'uTurbulence', 'uRefraction', 'uBlur', 'uChromatic',
    'uBloom', 'uMark', 'uCellPx', 'uGlyphCount', 'uTintA', 'uTintB', 'uTintC',
  ];
  const loc: Record<string, WebGLUniformLocation | null> = {};
  for (const n of names) loc[n] = gl.getUniformLocation(prog, n);

  const engine: WaveGl = {
    canvas,
    gl,
    prog,
    vao,
    texFrom,
    texTo,
    texAtlas,
    glyphCount: DEFAULT_CHARSET.length,
    atlasCharset: '',
    loc,
    uploadAtlas(charset: string) {
      const resolved = resolveCharset(charset);
      const next = resolved && Array.from(resolved).length >= 2 ? resolved : DEFAULT_CHARSET;
      if (engine.atlasCharset === next) return;
      const built = buildGlyphAtlasCanvas(next);
      engine.atlasCharset = next;
      engine.glyphCount = built.count;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texAtlas);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.canvas);
    },
    destroy() {
      gl.deleteTexture(texFrom);
      gl.deleteTexture(texTo);
      gl.deleteTexture(texAtlas);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.getExtension?.('WEBGL_lose_context')?.loseContext();
      canvas.width = canvas.height = 1;
      canvas.remove();
    },
  };

  engine.uploadAtlas(initialCharset);
  return engine;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      resolve();
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function waitImages(root: HTMLElement, maxMs = 260): Promise<void> {
  if (typeof root.querySelectorAll !== 'function') return Promise.resolve();
  const pending = Array.from(root.querySelectorAll('img')).filter(
    (img) => !(img.complete && img.naturalWidth > 0),
  );
  if (!pending.length) return Promise.resolve();
  const all = Promise.all(
    pending.map(
      (img) =>
        new Promise<void>((resolve) => {
          const done = () => resolve();
          if (typeof img.decode === 'function') {
            img.decode().then(done, done);
          } else {
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          }
        }),
    ),
  ).then(() => {});
  return Promise.race([all, new Promise<void>((r) => setTimeout(r, maxMs))]);
}

const MARK_ID: Record<WaveMark, number> = {
  ascii: 0,
  glyph: 0,
  bayer: 1,
  'blue-noise': 2,
  glass: 3,
  dot: 4,
};

/**
 * Continuous HiDPI WebGL2 Asciify optical wave transition for screens, cards, tabs, and theme switches.
 * Captures outgoing & incoming real HTML views with exact alphabetic baseline calibration (zero shift),
 * then bends and crystallizes them through a curved ASCII glyph / Bayer 8×8 / Blue-Noise / Glass wavefront.
 */
export function waveTransition(
  element: HTMLElement,
  options: WaveTransitionOptions = {},
): WaveTransitionHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper();
  let activeSwapStyles: ReturnType<typeof styleKeeper> | null = null;
  let engine: WaveGl | null = null;
  let fromCanvas: HTMLCanvasElement | null = null;
  let toCanvas: HTMLCanvasElement | null = null;
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;
  let rafId = 0;
  let paused = false;
  let resumeLoop: (() => void) | null = null;
  let destroyed = false;

  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());

  const ensurePosition = () => {
    if (typeof getComputedStyle === 'function') {
      const pos = getComputedStyle(element).position;
      if (!pos || pos === 'static') styles.set(element, 'position', 'relative');
    }
  };

  const ensureGl = (): WaveGl | null => {
    if (destroyed) return null;
    if (!fieldSupported({ allowSoftware: state.current.allowSoftware })) return null;
    if (engine && !engine.gl.isContextLost()) return engine;
    if (engine) {
      engine.destroy();
      engine = null;
    }
    engine = createWaveGl(state.current.charset, state.current.preserveDrawingBuffer ?? getRenderMode().preserveDrawingBuffer);
    if (!engine) return null;
    ensurePosition();
    element.appendChild(engine.canvas);
    fromCanvas ??= document.createElement('canvas');
    toCanvas ??= document.createElement('canvas');
    return engine;
  };

  const resolveTints = (
    palette: WavePalette,
    dark: boolean,
  ): [[number, number, number], [number, number, number], [number, number, number]] => {
    let stops: string[];
    if (palette === 'ink') {
      const ink = resolveColor('--ascii-ink-strong', element) ?? (dark ? '#f4f1ea' : '#141312');
      stops = dark ? ['#242320', '#b8b3a8', ink] : [ink, '#57534c', '#f4f1ea'];
    } else if (Array.isArray(palette) && palette.length >= 2) {
      stops = palette.map((c) => resolveColor(c, element) ?? c);
    } else if (typeof palette === 'string' && Object.prototype.hasOwnProperty.call(WAVE_PALETTES, palette)) {
      const preset = WAVE_PALETTES[palette as keyof typeof WAVE_PALETTES];
      stops = [...(dark ? preset.dark : preset.light)];
    } else {
      const resolved = resolveShaderPalette(palette);
      stops = resolved ?? [...(dark ? WAVE_PALETTES.ink.dark : WAVE_PALETTES.ink.light)];
    }
    const a = parseHexToVec3(stops[0] ?? '#141312', [0.08, 0.075, 0.07]);
    const b = parseHexToVec3(stops[Math.floor(stops.length * 0.5)] ?? '#9e998f', [0.62, 0.6, 0.56]);
    const c = parseHexToVec3(stops[stops.length - 1] ?? '#f4f1ea', [0.96, 0.95, 0.92]);
    return [a, b, c];
  };

  const originNorm = (origin: WaveTransitionOptions['origin']): [number, number] => {
    const host = element.getBoundingClientRect();
    const w = Math.max(1, host.width);
    const h = Math.max(1, host.height);
    if (origin && 'getBoundingClientRect' in origin) {
      const b = origin.getBoundingClientRect();
      return [
        clamp01((b.left + b.width * 0.5 - host.left) / w),
        clamp01((b.top + b.height * 0.5 - host.top) / h),
      ];
    }
    if (origin) {
      return [clamp01(origin.x / w), clamp01(origin.y / h)];
    }
    return [0.5, 0.5];
  };

  const runOnce = async (
    render: () => void | Promise<void>,
    override?: {
      direction?: WaveDirection;
      reverse?: boolean;
      origin?: HTMLElement | { x: number; y: number } | null;
      palette?: WavePalette;
      mark?: WaveMark;
      charset?: string;
    },
  ) => {
    const rawSpeed = state.current.timing?.speed;
    const speed = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) ? Math.min(8, Math.max(0, rawSpeed)) : 1;
    const g = ensureGl();
    if (!g || !fromCanvas || !toCanvas || reduced() || speed === 0 || g.gl.isContextLost()) {
      await render();
      return;
    }

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const startRect = element.getBoundingClientRect();
    const lockW = Math.max(1, Math.round(startRect.width));
    const lockH = Math.max(1, Math.round(startRect.height));

    const okFrom = captureElementToCanvas(element, fromCanvas, dpr, lockW, lockH);
    if (!okFrom) {
      await render();
      return;
    }

    const { gl, prog, vao, texFrom, texTo, texAtlas, loc, canvas } = g;
    const w = fromCanvas.width;
    const h = fromCanvas.height;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const o = state.current;
    const charset = override?.charset ?? o.charset;
    g.uploadAtlas(charset);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texFrom);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fromCanvas);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texTo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fromCanvas);

    const dir = override?.direction ?? o.direction;
    const dirId = dir === 'vertical' ? 1 : dir === 'radial' ? 2 : 0;
    const rev = (override?.reverse ?? o.reverse) ? 1 : 0;
    const palette = override?.palette ?? o.palette;
    const mark = override?.mark ?? o.mark;
    const [ox, oy] = originNorm(override?.origin ?? o.origin);
    const [tA, tB, tC] = resolveTints(palette, isDark(element));
    const duration = Math.max(16, Math.max(240, o.duration) / speed);
    const cellPx = clamp(o.cellSize, 7, 18) * dpr;

    const drawFrame = (progress: number, elapsedSec: number) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texFrom);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texTo);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texAtlas);

      gl.uniform1i(loc.uFrom, 0);
      gl.uniform1i(loc.uTo, 1);
      gl.uniform1i(loc.uAtlas, 2);
      gl.uniform2f(loc.uRes, canvas.width, canvas.height);
      gl.uniform1f(loc.uDpr, dpr);
      gl.uniform1f(loc.uProgress, progress);
      gl.uniform1f(loc.uTime, elapsedSec);
      gl.uniform1i(loc.uDir, dirId);
      gl.uniform1f(loc.uReverse, rev);
      gl.uniform2f(loc.uOrigin, ox, oy);
      gl.uniform1f(loc.uBand, clamp(o.band, 0.14, 0.5));
      gl.uniform1f(loc.uCurvature, clamp(o.curvature, 0, 0.45));
      gl.uniform1f(loc.uTurbulence, clamp01(o.turbulence));
      gl.uniform1f(loc.uRefraction, clamp01(o.refraction));
      gl.uniform1f(loc.uBlur, clamp01(o.blur));
      gl.uniform1f(loc.uChromatic, clamp01(o.chromatic));
      gl.uniform1f(loc.uBloom, clamp01(o.bloom));
      gl.uniform1i(loc.uMark, MARK_ID[mark] ?? 0);
      gl.uniform1f(loc.uCellPx, cellPx);
      gl.uniform1f(loc.uGlyphCount, g.glyphCount);
      gl.uniform3f(loc.uTintA, tA[0], tA[1], tA[2]);
      gl.uniform3f(loc.uTintB, tB[0], tB[1], tB[2]);
      gl.uniform3f(loc.uTintC, tC[0], tC[1], tC[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const swapStyles = styleKeeper();
    activeSwapStyles = swapStyles;
    swapStyles.set(element, 'min-height', `${lockH}px`);

    if (!canvas.isConnected || canvas.parentElement !== element) {
      element.appendChild(canvas);
    }
    drawFrame(0, 0);
    canvas.style.display = 'block';
    element.dataset.wave = 'active';

    try {
      await render();
    } catch (err) {
      canvas.style.display = 'none';
      swapStyles.restore();
      if (activeSwapStyles === swapStyles) activeSwapStyles = null;
      delete element.dataset.wave;
      throw err;
    }

    if (destroyed) {
      swapStyles.restore();
      if (activeSwapStyles === swapStyles) activeSwapStyles = null;
      return;
    }
    await nextPaint();
    if (destroyed) {
      swapStyles.restore();
      if (activeSwapStyles === swapStyles) activeSwapStyles = null;
      return;
    }
    await waitImages(element, 260);
    if (destroyed) {
      swapStyles.restore();
      if (activeSwapStyles === swapStyles) activeSwapStyles = null;
      return;
    }

    captureElementToCanvas(element, toCanvas, dpr, lockW, lockH);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texTo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, toCanvas);

    await new Promise<void>((resolve) => {
      let elapsed = 0;
      let lastNow = performance.now();
      const finish = () => {
        resumeLoop = null;
        rafId = 0;
        resolve();
      };
      const tick = (now: number) => {
        rafId = 0;
        if (destroyed) {
          finish();
          return;
        }
        if (paused) {
          lastNow = now;
          return;
        }
        elapsed += Math.max(0, now - lastNow);
        lastNow = now;
        const p = clamp01(elapsed / duration);
        drawFrame(p, elapsed / 1000);
        if (p < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          finish();
        }
      };
      resumeLoop = () => {
        if (destroyed) {
          finish();
          return;
        }
        if (!paused && !rafId) {
          lastNow = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      };
      if (!paused) {
        rafId = requestAnimationFrame(tick);
      }
    });

    if (!destroyed) {
      canvas.style.display = 'none';
      swapStyles.restore();
      if (activeSwapStyles === swapStyles) activeSwapStyles = null;
      delete element.dataset.wave;
    }
  };

  const surfaceShim = {
    field: null,
    play() {
      if (destroyed) return;
      paused = false;
      resumeLoop?.();
    },
    pause() {
      paused = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    destroy() {},
  } as unknown as Parameters<typeof handle>[0] extends () => infer R ? NonNullable<R> : never;
  const canGl = () => typeof document !== 'undefined' && fieldSupported({ allowSoftware: state.current.allowSoftware });

  return handle(
    () => (canGl() && !destroyed ? surfaceShim : null),
    state,
    () => {},
    {
      swap(
        render: () => void | Promise<void>,
        override?: {
          direction?: WaveDirection;
          reverse?: boolean;
          origin?: HTMLElement | { x: number; y: number } | null;
          palette?: WavePalette;
          mark?: WaveMark;
          charset?: string;
        },
      ) {
        pending++;
        const next = queue.then(() => runOnce(render, override)).finally(() => {
          pending--;
        });
        queue = next.catch(() => {});
        return next;
      },
      get busy() {
        return pending > 0;
      },
    },
    () => {
      destroyed = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resumeLoop?.();
      resumeLoop = null;
      engine?.destroy();
      engine = null;
      if (fromCanvas) fromCanvas.width = fromCanvas.height = 1;
      if (toCanvas) toCanvas.width = toCanvas.height = 1;
      fromCanvas = toCanvas = null;
      activeSwapStyles?.restore();
      activeSwapStyles = null;
      styles.restore();
      delete element.dataset.wave;
    },
  );
}

export const WAVE_TRANSITION_DEFAULTS = DEFAULTS;
