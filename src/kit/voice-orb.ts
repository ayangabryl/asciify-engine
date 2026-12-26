import type { GlyphFieldOptions } from '../field';
import { getRenderMode, watchMotionPreference, watchTheme } from '../field/field-gl';
import { clamp, fieldSupported, handle, house, isDark, kitNow, mountSurface, prefersReduced, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { attachMediaAnalyser, resolveShaderPalette, SHADER_PALETTES, type ShaderPaletteName } from './shader-palettes';
import { observeVisible } from './wave2-gl';

export type VoicePalette = 'mono' | 'brand' | ShaderPaletteName | readonly string[];
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'done' | 'error';
export type VoiceMode = 'silk' | 'dots' | 'ascii' | 'braille';
export type VoiceStyle = 'silk' | 'moon' | 'ripple' | 'drape' | 'topographic' | 'ribbon' | 'zine';
export type VoiceAudio = false | null | HTMLMediaElement | MediaStream | AnalyserNode;

export interface VoiceOrbOptions extends KitOptions {
  /** `mono` draws in crisp matte charcoal & luminous alabaster (coral on error); any named shader palette (`aurora`, `ember`, `cobalt`, `wrapped-acid`, `wrapped-solar`, `cyanotype`, `riso-vermilion`, `phosphor`, `editorial-ink`, `brand`) or custom hex stops tint the 3D sphere and its built-in volumetric aura glow. Default `aurora`. */
  palette?: VoicePalette;
  /** Surface mark: `'silk'` (liquid glass sphere), `'dots'` (3D floating micro-dots), `'braille'` (3D floating 2x4 Braille pins), or `'ascii'` (3D optical glyph sphere). Default `'silk'`. */
  mode?: VoiceMode;
  /** Alias for `mode`. */
  mark?: VoiceMode;
  /** Procedural 3D pattern or Fibonacci sculpture: `'silk'`, `'moon'` (3D Fibonacci crescent sphere), `'ripple'` (3D displaced standing-wave sphere), `'drape'` (3D pleated cloth dome), `'topographic'`, `'ribbon'`, or `'zine'`. Default `'silk'`. */
  style?: VoiceStyle;
  /** Optional Web Audio source (`HTMLMediaElement`, `MediaStream`, or `AnalyserNode`) synced live to the orb. */
  audio?: VoiceAudio;
  /** The starting level, 0–1. Default 0. */
  level?: number;
  /** Swell the element by up to 10% with the level (sets `scale`). It also sets `--ascii-level` either way. Default true. */
  swell?: boolean;
}

export interface VoiceOrbHandle extends KitHandle<VoiceOrbOptions> {
  /** The voice's loudness, 0–1. The orb follows it with a fast attack and a slower release. */
  level(value: number): void;
  /** Listening: the orb follows `level()` (or the microphone). */
  listen(): void;
  /** Thinking: a slow low hum while the reply is worked out. Stops the microphone. */
  think(): void;
  /** Speaking: active acoustic bloom while the assistant replies. Stops the microphone. */
  speak(): void;
  /** Done: the level falls away over 420ms. Stops the microphone. */
  done(): void;
  /** Error: shifts cleanly into a calm coral alert pulse. Stops the microphone. */
  error(): void;
  /** Back to rest. Stops the microphone. */
  idle(): void;
  /** Asks for the microphone (only now) and listens to it. Resolves false when it is unavailable or refused. */
  mic(): Promise<boolean>;
  readonly state: VoiceState;
  /** The level the orb is drawing now, after smoothing. */
  readonly current: number;
}

export const VOICE_PALETTES: Record<keyof typeof SHADER_PALETTES | 'brand', readonly string[]> = {
  ...SHADER_PALETTES,
  brand: ['#1e1608', '#d97706', '#f59e0b', '#fcd34d', '#fffbeb'],
};
const DEFAULTS = { palette: 'aurora' as VoicePalette, style: 'silk' as VoiceStyle, swell: true };
// Tone is GAIN x the painted luminance, so painted greys stay low enough to carry full colour.
const GAIN = 2.2;

function parseHex3(hex: string): [number, number, number] {
  const s = hex.trim().replace(/^#/, '');
  if (s.length === 3) {
    return [parseInt(s[0] + s[0], 16) / 255, parseInt(s[1] + s[1], 16) / 255, parseInt(s[2] + s[2], 16) / 255];
  }
  return [(parseInt(s.slice(0, 2), 16) || 0) / 255, (parseInt(s.slice(2, 4), 16) || 0) / 255, (parseInt(s.slice(4, 6), 16) || 0) / 255];
}

const SILK_VERT = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/**
 * Real-time 60fps WebGL2 volumetric marbled-silk liquid glass sphere:
 * - Ray-sphere 3D hemisphere normal with smooth analytic antialiasing (zero boxy borders or coarse dots)
 * - Domain-warped curl-FBM liquid silk ribbons curving optically across the 3D sphere interior
 * - Crisp Fresnel glass rim reflection, upper-left softbox specular, and jewel-fine Retina Asciify micro-lattice woven into luminous folds
 */
const SILK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uLevel;
uniform float uMono;
uniform float uLight;
uniform float uMode;
uniform int uStyle;
uniform float uDpr;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uC4;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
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
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

vec3 samplePal5(float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(uC0, uC1, x);
  if (x < 2.0) return mix(uC1, uC2, x - 1.0);
  if (x < 3.0) return mix(uC2, uC3, x - 2.0);
  return mix(uC3, uC4, x - 3.0);
}

vec3 sampleVolumetricOrb(vec2 pos, float R, out float outFresnel, out float outCaustic, out float outLum) {
  vec2 q = pos / R;
  float r2 = clamp(dot(q, q), 0.0, 1.0);
  float z = sqrt(max(0.0, 1.0 - r2));
  vec3 N = normalize(vec3(q, z));

  float t = uTime * (0.34 + 0.62 * uLevel);
  vec2 sp = q / (0.62 + 0.58 * z);
  float cT = cos(t * 0.24), sT = sin(t * 0.24);
  sp = mat2(cT, -sT, sT, cT) * sp;

  float field = 0.5;
  float caustic = 0.0;
  float ripple = sin(length(q) * 14.0 - uTime * 4.8) * 0.5 + 0.5;

  if (uStyle == 0) {
    // 0: Liquid Silk Marbling
    vec2 w1 = vec2(
      fbm(sp * 1.45 + vec2(t * 0.55, -t * 0.35)),
      fbm(sp * 1.45 + vec2(-t * 0.42 + 4.3, t * 0.48 + 2.1))
    );
    vec2 w2 = vec2(
      fbm(sp * 2.1 + w1 * (1.75 + 0.65 * uLevel) + vec2(t * 0.32, 1.4)),
      fbm(sp * 2.1 + w1 * (1.75 + 0.65 * uLevel) + vec2(-1.8, -t * 0.38))
    );
    field = fbm(sp * 1.7 + w2 * 1.65);
    float ribbon = 0.5 + 0.5 * sin((sp.x * 2.2 - sp.y * 1.6) + w2.x * 5.2 - t * 1.15);
    caustic = pow(smoothstep(0.38, 0.95, ribbon * 0.65 + field * 0.55), 1.9);
    field = clamp(field * 0.58 + ribbon * 0.44, 0.0, 1.0);
  } else if (uStyle == 1) {
    // 1: 3D Topographic Seismic Contours wrapped onto the sphere
    vec2 w1 = vec2(fbm(sp * 1.6 + vec2(t * 0.5, -t * 0.35)), fbm(sp * 1.6 + vec2(-t * 0.4 + 3.7, t * 0.45 + 1.8)));
    float elev = fbm(sp * 1.8 + w1 * (1.45 + 0.55 * uLevel));
    float bands = elev * (10.5 + uLevel * 3.5);
    float f = abs(fract(bands - 0.5) - 0.5) * 2.0;
    float major = abs(fract(bands * 0.25 - 0.5) - 0.5) * 2.0;
    float lines = (1.0 - smoothstep(0.08, 0.28, f)) * 0.72 + (1.0 - smoothstep(0.04, 0.14, major)) * 0.9;
    field = clamp(elev * 0.8 + lines * 0.35, 0.0, 1.0);
    caustic = clamp(lines, 0.0, 1.0);
  } else if (uStyle == 2) {
    // 2: 3D Nested Domain-Warped Hyperloop Ribbons
    vec2 w1 = vec2(fbm(sp * 1.3 + vec2(t * 0.7, t * 0.25)), fbm(sp * 1.3 + vec2(-t * 0.35 + 5.1, t * 0.65 + 1.4)));
    vec2 w2 = vec2(fbm(sp * 1.7 + w1 * (2.2 + 0.65 * uLevel)), fbm(sp * 1.7 + w1 * 2.1 + vec2(3.1, 7.2)));
    float fold = sin((sp.x * 2.5 + sp.y * 1.8) + dot(w2, vec2(4.4, -3.5)) + t * 1.3);
    field = clamp(0.5 + 0.46 * fold + (w1.x - 0.5) * 0.25, 0.0, 1.0);
    caustic = pow(max(0.0, 1.0 - abs(fold)), 3.2);
  } else {
    // 3: 3D Kinetic Zine Orbital Moiré Plates
    vec2 c1 = vec2(sin(t * 1.1) * 0.42, cos(t * 0.9) * 0.36);
    vec2 c2 = vec2(cos(t * 0.8 + 2.0) * 0.44, sin(t * 1.05 + 1.3) * 0.38);
    float m1 = sin(length(sp - c1) * (11.5 + uLevel * 4.0) - uTime * 2.4);
    float m2 = sin(length(sp - c2) * (10.0 + uLevel * 3.5) + uTime * 1.9);
    float moire = abs(m1 - m2) * 0.5;
    float plate = smoothstep(0.95, 0.12, length(sp - c1)) * 0.55 + smoothstep(0.9, 0.12, length(sp - c2)) * 0.55;
    field = clamp(mix(plate, moire, 0.54), 0.0, 1.0);
    caustic = smoothstep(0.52, 0.94, moire);
  }

  caustic = clamp(caustic + ripple * uLevel * 0.24 * smoothstep(0.15, 0.9, z), 0.0, 1.0);

  vec3 col = samplePal5(clamp(field * 0.86 + caustic * 0.24, 0.0, 1.0));
  col = mix(col, uC4, clamp(caustic * (0.48 + 0.32 * uLevel), 0.0, 0.85));

  float fresnel = pow(1.0 - z, 2.8);
  vec3 lightDir = normalize(vec3(-0.48, 0.56, 0.68));
  float spec = pow(max(dot(N, lightDir), 0.0), 18.0) * 0.36;
  float softSpec = pow(max(dot(N, normalize(vec3(-0.32, 0.45, 0.84))), 0.0), 4.5) * 0.14;
  float innerShade = 0.48 + 0.52 * pow(z, 0.52);

  col = col * innerShade + uC4 * (spec + softSpec) + mix(uC2, uC4, 0.5) * fresnel * (0.62 + 0.28 * uLevel);
  col *= 1.0 - 0.20 * smoothstep(0.72, 0.93, sqrt(r2)) * (1.0 - fresnel);
  col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);

  outFresnel = fresnel;
  outCaustic = caustic;
  outLum = clamp(dot(col, vec3(0.26, 0.56, 0.18)) * 0.95 + caustic * 0.22 + fresnel * 0.26, 0.0, 1.0);
  return col;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float aspect = uRes.x / max(uRes.y, 1.0);
  p.x *= aspect;

  // Built-in self-contained atmospheric glow bleed: R=0.51 fills 100% of host box while outer 44% renders real shader aura!
  float R = 0.51 + 0.026 * uLevel;
  float r = length(p);
  float px = 2.0 / max(min(uRes.x, uRes.y), 1.0);

  // Built-in multi-stop volumetric halo (zero external CSS aura div needed by consumers!)
  float ang = atan(p.y, p.x);
  vec3 haloCol = mix(uC1, uC2, 0.5 + 0.5 * sin(ang * 2.0 - uTime * 0.65));
  haloCol = mix(haloCol, uC3, 0.35 + 0.25 * cos(ang * 3.0 + uTime * 0.42));
  float outerDist = max(0.0, r - R * 0.82);
  float halo = exp(-outerDist * 4.8) * (0.26 + 0.24 * uLevel) * (1.0 - smoothstep(0.66, 0.90, r));
  if (uMono > 0.5) {
    float hl = dot(haloCol, vec3(0.2126, 0.7152, 0.0722));
    haloCol = mix(vec3(hl * 0.85), vec3(0.16, 0.16, 0.19), uLight);
    halo *= mix(0.65, 0.28, uLight);
  }

  float sphereMask = 1.0 - smoothstep(R - px * 1.6, R + px * 1.1, r);
  if (sphereMask <= 0.001) {
    float ha = clamp(halo, 0.0, 1.0);
    fragColor = vec4(haloCol * ha, ha);
    return;
  }

  float fresnel = 0.0, caustic = 0.0, lum = 0.0;

  if (uMode < 0.5) {
    // Silk mode: continuous ElevenLabs-grade volumetric marbled liquid glass sphere + built-in aura
    vec3 col = sampleVolumetricOrb(p, R, fresnel, caustic, lum);
    vec2 cellUv = fract(gl_FragCoord.xy / (4.2 * uDpr)) - 0.5;
    float microDot = 1.0 - smoothstep(0.14, 0.34, length(cellUv));
    col += uC4 * microDot * caustic * (0.14 + 0.12 * uLevel);
    col = clamp(col, 0.0, 1.0);
    if (uMono > 0.5) {
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 darkMono = vec3(l * 0.98, l * 0.97, l * 0.94);
      vec3 lightMono = mix(vec3(0.11, 0.11, 0.13), vec3(0.62, 0.62, 0.65), l);
      col = mix(darkMono, lightMono, uLight);
    }
    float outA = clamp(sphereMask + halo * (1.0 - sphereMask), 0.0, 1.0);
    vec3 premul = col * sphereMask + haloCol * halo * (1.0 - sphereMask);
    fragColor = vec4(clamp(premul, 0.0, 1.0), outA);
    return;
  }

  // Dots / Braille / ASCII modes: ZERO fake dark circle disk underneath!
  // The sphere silhouette is formed 100% purely by the glowing 3D dots / Braille pins / optical glyphs + built-in aura.
  float markMask = 0.0;
  vec3 markCol = vec3(0.0);

  if (uMode < 1.5) {
    // 1: Floating 3D Halftone Micro-Dots
    float stepPx = 4.4 * uDpr;
    vec2 cellCenter = (floor(gl_FragCoord.xy / stepPx) + 0.5) * stepPx;
    vec2 local = (gl_FragCoord.xy - cellCenter) / stepPx;
    vec2 pCell = (cellCenter / uRes - 0.5) * 2.0;
    pCell.x *= aspect;
    float rCell = length(pCell);
    if (rCell < R * 0.992) {
      float cF = 0.0, cC = 0.0, cL = 0.0;
      vec3 cCol = sampleVolumetricOrb(pCell, R, cF, cC, cL);
      float dotR = mix(0.14, 0.45, pow(cL, 0.78));
      float aa = 1.15 / stepPx;
      markMask = (1.0 - smoothstep(dotR - aa, dotR + aa, length(local))) * (0.28 + 0.72 * smoothstep(0.04, 0.25, cL + cF * 0.5));
      markCol = clamp(cCol * 1.18 + uC4 * (cF * 0.2 + cC * 0.14), 0.0, 1.0);
    }
  } else if (uMode < 2.5) {
    // 2: Floating 3D 2x4 Optical Braille Pin Matrix
    vec2 cellSize = vec2(5.4, 8.6) * uDpr;
    vec2 cellIdx = floor(gl_FragCoord.xy / cellSize);
    vec2 cellCenter = (cellIdx + 0.5) * cellSize;
    vec2 cellUv = fract(gl_FragCoord.xy / cellSize);
    vec2 subGrid = vec2(2.0, 4.0);
    vec2 subPos = cellUv * subGrid;
    vec2 subIdx = floor(subPos);
    vec2 subLocal = fract(subPos) - 0.5;
    vec2 pinPx = cellIdx * cellSize + (subIdx + 0.5) * (cellSize / subGrid);
    vec2 pPin = (mix(cellCenter, pinPx, 0.72) / uRes - 0.5) * 2.0;
    pPin.x *= aspect;
    if (length(pPin) < R * 0.992) {
      float cF = 0.0, cC = 0.0, cL = 0.0;
      vec3 cCol = sampleVolumetricOrb(pPin, R, cF, cC, cL);
      int ix = int(subIdx.x);
      int iy = int(subIdx.y);
      float rank = 0.05;
      if (ix == 0 && iy == 0) rank = 0.05;
      else if (ix == 1 && iy == 2) rank = 0.15;
      else if (ix == 0 && iy == 2) rank = 0.25;
      else if (ix == 1 && iy == 0) rank = 0.35;
      else if (ix == 0 && iy == 1) rank = 0.45;
      else if (ix == 1 && iy == 3) rank = 0.55;
      else if (ix == 0 && iy == 3) rank = 0.65;
      else rank = 0.75;
      float pinOn = smoothstep(rank - 0.10, rank + 0.08, cL);
      float pinR = mix(0.20, 0.32, cL);
      float aa = 1.4 / (cellSize.x * 0.5);
      markMask = (1.0 - smoothstep(pinR - aa, pinR + aa, length(subLocal))) * pinOn;
      markCol = clamp(cCol * 1.22 + uC4 * (cF * 0.22 + cC * 0.14), 0.0, 1.0);
    }
  } else {
    // 3: Floating 3D Optical Glyph Matrix (· / + / ◇ / ◎)
    float stepPx = 6.4 * uDpr;
    vec2 cellCenter = (floor(gl_FragCoord.xy / stepPx) + 0.5) * stepPx;
    vec2 local = (gl_FragCoord.xy - cellCenter) / stepPx;
    vec2 pCell = (cellCenter / uRes - 0.5) * 2.0;
    pCell.x *= aspect;
    if (length(pCell) < R * 0.992) {
      float cF = 0.0, cC = 0.0, cL = 0.0;
      vec3 cCol = sampleVolumetricOrb(pCell, R, cF, cC, cL);
      vec2 a = abs(local);
      float aa = 1.2 / stepPx;
      float g = 0.0;
      if (cL < 0.26) {
        g = 1.0 - smoothstep(0.11 - aa, 0.11 + aa, length(local));
      } else if (cL < 0.52) {
        float barH = (1.0 - smoothstep(0.07 - aa, 0.07 + aa, a.y)) * (1.0 - smoothstep(0.28 - aa, 0.28 + aa, a.x));
        float barV = (1.0 - smoothstep(0.07 - aa, 0.07 + aa, a.x)) * (1.0 - smoothstep(0.28 - aa, 0.28 + aa, a.y));
        g = max(barH, barV);
      } else if (cL < 0.76) {
        float ring = abs(length(local) - 0.27);
        g = 1.0 - smoothstep(0.07 - aa, 0.07 + aa, ring);
      } else {
        float outerR = abs(length(local) - 0.34);
        float core = 1.0 - smoothstep(0.14 - aa, 0.14 + aa, length(local));
        g = max(core, 1.0 - smoothstep(0.065 - aa, 0.065 + aa, outerR));
      }
      markMask = g * smoothstep(0.03, 0.16, cL + cF * 0.4);
      markCol = clamp(cCol * 1.24 + uC4 * (cF * 0.22 + cC * 0.14), 0.0, 1.0);
    }
  }

  if (uMono > 0.5) {
    float ml = dot(markCol, vec3(0.2126, 0.7152, 0.0722));
    vec3 darkMark = vec3(ml * 0.98, ml * 0.97, ml * 0.94);
    vec3 lightMark = mix(vec3(0.54, 0.54, 0.58), vec3(0.08, 0.08, 0.10), ml);
    markCol = mix(darkMark, lightMark, uLight);
  }

  // Subtle internal volumetric glow purely inside the halo (zero hard circle edge!)
  float innerGlow = exp(-pow(r / max(R, 0.01), 2.2) * 1.35) * (0.20 + 0.18 * uLevel);
  float glowA = clamp(max(halo, innerGlow), 0.0, 1.0);
  float finalAlpha = clamp(markMask + glowA * (1.0 - markMask), 0.0, 1.0);
  vec3 premulRgb = markCol * markMask + haloCol * glowA * (1.0 - markMask);
  fragColor = vec4(clamp(premulRgb, 0.0, 1.0), finalAlpha);
}`;

/**
 * True 3D Fibonacci Geodesic Point-Cloud Pipeline (`moon`, `ripple`, `drape`):
 * - 2,800 golden-angle 3D vertices rotated, displaced, and perspective-projected in hardware WebGL2
 * - Hardware DEPTH_TEST + clean fragment alpha discard so front dots genuinely occlude back dots with ZERO fake circle
 * - Supports all 6 conversational states (idle, listening, thinking, speaking, done, error), monochrome Braun finish,
 *   full 5-stop SHADER_PALETTES, and crisp dot / Braille / ASCII glyph point-sprites.
 */
const FIB_VERT = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;

uniform vec2 uRes;
uniform float uTime;
uniform float uLevel;
uniform float uFibStyle; // 0 = moon, 1 = ripple, 2 = drape
uniform float uState;    // 0 = idle, 1 = listening, 2 = thinking, 3 = speaking, 4 = done, 5 = error
uniform float uMode;     // 0/1 = dots, 2 = braille, 3 = ascii
uniform float uDpr;

out float vLit;
out float vDepth;
out float vFade;
out float vTone;

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float hash31(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}

void main() {
  float t = uTime;
  float lv = uLevel;
  bool isListening = (uState > 0.5 && uState < 1.5);
  bool isThinking  = (uState > 1.5 && uState < 2.5);
  bool isSpeaking  = (uState > 2.5 && uState < 3.5);
  bool isDone      = (uState > 3.5 && uState < 4.5);
  bool isError     = (uState > 4.5);

  vec3 p = aPos;
  float lit = 0.0;
  float fade = 1.0;
  float tone = 0.5;
  float h = hash31(aPos);

  if (uFibStyle < 0.5) {
    // 0: MOON — Solid 3D Fibonacci geodesic sphere with crisp sculptural crescent terminator
    float rotSpeed = isThinking ? 0.42 : isSpeaking ? 0.30 : 0.16;
    p.xz = rot2(t * rotSpeed) * p.xz;
    p.yz = rot2(0.16 + 0.04 * sin(t * 0.32)) * p.yz;

    float breathe = 1.0 + lv * 0.065
      + (isSpeaking ? 0.036 * sin(t * 6.2 + p.y * 3.5) : 0.0)
      + (isListening ? 0.025 * sin(t * 4.0 + length(p.xy) * 3.8) : 0.0);
    if (isError) p.x += sin(t * 34.0) * 0.022 * exp(-fract(t * 0.72) * 4.2);
    p *= breathe;

    // Cull back-hemisphere dots cleanly so the sphere reads as a solid tactile object (zero see-through clutter)
    if (p.z < -0.08) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLit = 0.0; vDepth = 0.0; vFade = 0.0; vTone = 0.0;
      return;
    }

    vec3 n = normalize(p);
    float ang = isThinking ? t * 1.45 : isListening ? 0.25 + sin(t * 0.7) * 0.42 : 0.34 + sin(t * 0.24) * 0.22;
    vec3 lDir = normalize(vec3(cos(ang), 0.10 * sin(t * 0.4), sin(ang) * 0.48 + 0.22));
    float ndl = dot(n, lDir);

    if (isDone) {
      // Full illuminated front hemisphere on Done
      lit = smoothstep(-0.12, 0.16, n.z);
    } else if (isError) {
      // Full warm coral face with subtle directional shading
      lit = smoothstep(-0.35, 0.35, ndl + 0.55);
    } else if (isSpeaking) {
      float pulse = 0.5 + 0.5 * sin(length(n.xy) * 8.5 - t * 4.6);
      lit = smoothstep(-0.28 - lv * 0.32, 0.18, ndl + 0.36 + pulse * 0.26);
    } else if (isListening) {
      lit = smoothstep(-0.16 - lv * 0.36, 0.18, ndl + 0.24 + lv * 0.22);
    } else {
      // Iconic razor-clean lunar crescent on Idle & Thinking
      lit = smoothstep(0.06, 0.22, ndl + (h - 0.5) * 0.03);
    }
    tone = clamp(0.08 + 0.58 * ((n.x * 0.42 + n.y * 0.58) * 0.5 + 0.5) + lit * 0.32, 0.0, 1.0);
    fade = smoothstep(-0.08, 0.12, p.z);
  } else if (uFibStyle < 1.5) {
    // 1: RIPPLE — Dense 3D geodesic sphere with travelling spherical interference waves & crisp crest stippling
    p.xz = rot2(t * (isThinking ? 0.36 : 0.14)) * p.xz;
    p.yz = rot2(0.22) * p.yz;

    vec3 dir = normalize(p);
    vec3 s1 = normalize(vec3(cos(t * 0.58), sin(t * 0.42) * 0.72, sin(t * 0.58)));
    vec3 s2 = normalize(vec3(sin(t * 0.44 + 2.1), cos(t * 0.52) * 0.78, cos(t * 0.44 + 2.1)));
    vec3 s3 = normalize(vec3(-cos(t * 0.35), -sin(t * 0.58) * 0.65, sin(t * 0.48)));

    float d1 = acos(clamp(dot(dir, s1), -1.0, 1.0));
    float d2 = acos(clamp(dot(dir, s2), -1.0, 1.0));
    float d3 = acos(clamp(dot(dir, s3), -1.0, 1.0));

    float spd = isSpeaking ? 4.4 : isListening ? 3.5 : isThinking ? 2.9 : 1.95;
    float w1 = sin(d1 * 7.5 - t * spd);
    float w2 = sin(d2 * 6.5 - t * spd * 0.76 + 1.4);
    float w3 = cos(d3 * 9.0 + t * spd * 0.62);
    float wave = w1 * 0.50 + w2 * 0.34 + w3 * 0.22;

    float amp = (isSpeaking ? 0.072 : isListening ? 0.056 : isThinking ? 0.050 : 0.032) + lv * 0.062;
    p += dir * (wave * amp);

    if (p.z < -0.08) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLit = 0.0; vDepth = 0.0; vFade = 0.0; vTone = 0.0;
      return;
    }

    // Crisp organic wave-spray illumination: dense lit islands transitioning into pinpoint stardust across shadow troughs
    float field = wave * 0.55 + 0.45;
    float bias = isDone ? 0.26 : isSpeaking ? 0.18 + lv * 0.16 : isListening ? 0.14 + lv * 0.18 : 0.0;
    float thresh = mix(0.68, 0.22, clamp(field + bias, 0.0, 1.0));
    float spray = smoothstep(thresh - 0.12, thresh + 0.12, h * 0.62 + field * 0.55);
    float crest = smoothstep(0.54 - bias * 0.5, 0.74 - bias * 0.3, field);
    lit = clamp(max(crest, spray * 0.94) * smoothstep(-0.15, 0.32, p.z), 0.0, 1.0);
    tone = clamp(0.06 + field * 0.72 + (p.y * 0.5 + 0.5) * 0.24, 0.0, 1.0);
    fade = smoothstep(-0.08, 0.12, p.z);
  } else {
    // 2: DRAPE — Sculpted 3D geodesic crown opening into a continuous fluted silk curtain skirt
    p.xz = rot2(t * (isThinking ? 0.28 : 0.11)) * p.xz;
    float az = atan(p.z, p.x);
    float skirt = smoothstep(0.10, -0.75, p.y);
    float pace = isSpeaking ? 2.1 : isListening ? 1.75 : isThinking ? 1.38 : 0.92;
    float billow = (isSpeaking ? 1.32 : isListening ? 1.24 : isThinking ? 1.10 : 0.95) + lv * 0.65;

    float pleat =
      sin(az * 6.0 + t * 0.95 * pace) * 0.095 +
      cos(az * 4.0 - t * 0.72 * pace) * 0.068 +
      sin(az * 9.0 + t * 1.35 * pace) * 0.028 * billow;

    // Gentle full-width scalloped cloth hem (sits cleanly across the lower skirt without hollowing the center)
    float hem = -0.60 + pleat * 0.58;
    if (p.y < hem) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLit = 0.0; vDepth = 0.0; vFade = 0.0; vTone = 0.0;
      return;
    }

    float radialFlare = 1.0 + skirt * (0.09 + pleat * 0.92 * billow);
    p.xz *= radialFlare;
    p.y += skirt * pleat * 0.22 * billow;
    p.yz = rot2(0.10) * p.yz;

    // Solid opaque crown on top; subtle shadowed inner cloth folds peeking at the lower scalloped hem
    float backLimit = mix(-0.06, -0.34, skirt);
    if (p.z < backLimit) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLit = 0.0; vDepth = 0.0; vFade = 0.0; vTone = 0.0;
      return;
    }

    vec3 n = normalize(vec3(
      p.x + cos(az * 6.0 + t * 0.95 * pace) * skirt * 0.52,
      p.y + 0.14,
      p.z + sin(az * 6.0 + t * 0.95 * pace) * skirt * 0.52
    ));
    vec3 key = normalize(vec3(-0.28, 0.50, 0.82));
    float diff = max(dot(n, key), 0.0);
    float foldCrest = smoothstep(-0.03, 0.11, pleat) * skirt;
    float hemRim = smoothstep(0.14, 0.0, p.y - hem) * smoothstep(-0.04, 0.25, p.z);
    float crown = smoothstep(-0.25, 0.42, p.y) * smoothstep(0.10, 0.62, diff);
    lit = clamp(crown * 0.88 + pow(diff, 0.92) * 0.48 + foldCrest * 0.44 + hemRim * 0.55 + (isDone ? 0.22 : 0.0), 0.0, 1.0);
    if (p.z < -0.02) lit *= 0.18;
    tone = clamp(0.08 + diff * 0.64 + foldCrest * 0.30, 0.0, 1.0);
    fade = smoothstep(backLimit, backLimit + 0.14, p.z) * smoothstep(0.0, 0.035, p.y - hem);
  }

  // Exact perspective projection filling ~92% of the host orb box (inside the 188% self-contained canvas)
  float camZ = 3.45;
  float persp = 1.62 / (camZ - p.z);
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 ndc = vec2((p.x * persp) / aspect, p.y * persp);
  if (uFibStyle > 1.5) ndc.y -= 0.05;

  float depth01 = clamp((p.z + 1.1) / 2.2, 0.0, 1.0);
  gl_Position = vec4(ndc, 1.0 - depth01 * 0.9, 1.0);

  // Tactile Dieter Rams / Inspora pinpoint dot sizing (larger sprite box for Braille / ASCII glyphs)
  float minSide = min(uRes.x, uRes.y);
  float basePt = clamp(minSide / 116.0, 2.25 * uDpr, 4.15 * uDpr);
  float modeScale = uMode > 2.5 ? 1.55 : uMode > 1.5 ? 1.32 : 1.0;
  gl_PointSize = basePt * modeScale * mix(0.80, 1.15, lit) * mix(0.86, 1.06, depth01);

  vLit = lit;
  vDepth = depth01;
  vFade = fade;
  vTone = tone;
}`;

const FIB_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform float uMono;
uniform float uLight;
uniform float uMode;  // 0/1 = dots, 2 = braille, 3 = ascii
uniform float uState; // 5 = error
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uC4;

in float vLit;
in float vDepth;
in float vFade;
in float vTone;
out vec4 fragColor;

vec3 samplePal5(float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(uC0, uC1, x);
  if (x < 2.0) return mix(uC1, uC2, x - 1.0);
  if (x < 3.0) return mix(uC2, uC3, x - 2.0);
  return mix(uC3, uC4, x - 3.0);
}

void main() {
  if (vFade < 0.03) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float shape = 0.0;

  if (uMode > 2.5) {
    // ASCII optical point-sprite (+ / ◇ / ·)
    vec2 a = abs(uv);
    if (vLit < 0.35) {
      shape = 1.0 - smoothstep(0.16, 0.32, length(uv));
    } else if (vLit < 0.72) {
      float h = (1.0 - smoothstep(0.08, 0.16, a.y)) * (1.0 - smoothstep(0.32, 0.44, a.x));
      float v = (1.0 - smoothstep(0.08, 0.16, a.x)) * (1.0 - smoothstep(0.32, 0.44, a.y));
      shape = max(h, v);
    } else {
      float ring = abs(length(uv) - 0.28);
      shape = 1.0 - smoothstep(0.08, 0.16, ring);
    }
  } else if (uMode > 1.5) {
    // Braille 2x2 micro-pin cluster point-sprite
    vec2 cell = fract(gl_PointCoord * 2.0) - 0.5;
    shape = 1.0 - smoothstep(0.22, 0.40, length(cell));
  } else {
    // Razor-crisp circular geodesic pinpoint dot
    shape = 1.0 - smoothstep(0.28, 0.48, length(uv));
  }

  if (shape < 0.14) discard;

  vec3 col;
  if (uState > 4.5) {
    // Error state: Dieter Rams / Inspora matte coral over charcoal-crimson shadow dots
    vec3 errDark = vec3(0.22, 0.13, 0.14);
    vec3 errBright = vec3(0.94, 0.49, 0.48);
    col = mix(errDark, errBright, pow(vLit, 0.78));
  } else if (uMono > 0.5) {
    // Matte charcoal shadow dots -> luminous alabaster lit dots (inverted cleanly on light grounds)
    vec3 shadowInk = mix(vec3(0.22, 0.22, 0.24), vec3(0.70, 0.70, 0.73), uLight);
    vec3 litInk = mix(vec3(0.95, 0.95, 0.96), vec3(0.09, 0.09, 0.11), uLight);
    col = mix(shadowInk, litInk, pow(vLit, 0.76));
  } else {
    // Full 5-stop SHADER_PALETTES chromatic spectrum across the 3D Fibonacci sculpture
    vec3 shadowInk = mix(vec3(0.12, 0.12, 0.16), uC0 * 0.75 + uC1 * 0.25, 0.65);
    vec3 palCol = samplePal5(vTone);
    vec3 brightInk = mix(palCol, uC4, smoothstep(0.75, 1.0, vLit) * 0.22);
    col = mix(shadowInk, brightInk, smoothstep(0.06, 0.66, vLit));
  }

  float alpha = clamp(shape * vFade * mix(0.76, 1.0, vLit) * mix(0.78, 1.0, vDepth), 0.0, 1.0);
  fragColor = vec4(col * alpha, alpha);
}`;

interface SilkGl {
  canvas: HTMLCanvasElement;
  render(sec: number, lv: number, stops: string[], mono: boolean, light: boolean, mode: VoiceMode, style: VoiceStyle, phase: VoiceState): void;
  destroy(): void;
}

const STYLE_INDEX: Record<VoiceStyle, number> = {
  silk: 0,
  topographic: 1,
  ribbon: 2,
  zine: 3,
  moon: 4,
  ripple: 5,
  drape: 6,
};
const STATE_INDEX: Record<VoiceState, number> = {
  idle: 0,
  listening: 1,
  thinking: 2,
  speaking: 3,
  done: 4,
  error: 5,
};
const FIB_COUNT = 3400;

function buildFibonacciSphere(count: number): Float32Array {
  const pts = new Float32Array(count * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) * 2) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * golden;
    pts[i * 3] = Math.cos(theta) * r;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = Math.sin(theta) * r;
  }
  return pts;
}

function mountSilkOrbGl(host: HTMLElement, preserveDrawingBuffer: boolean): SilkGl | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:-44%;width:188%;height:188%;pointer-events:none;display:block;';
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer });
  } catch {
    return null;
  }
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl!.createShader(type);
    if (!sh) return null;
    gl!.shaderSource(sh, src);
    gl!.compileShader(sh);
    if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) { gl!.deleteShader(sh); return null; }
    return sh;
  };
  const linkProgram = (vSrc: string, fSrc: string) => {
    const vs = compile(gl!.VERTEX_SHADER, vSrc);
    const fs = compile(gl!.FRAGMENT_SHADER, fSrc);
    if (!vs || !fs) { if (vs) gl!.deleteShader(vs); if (fs) gl!.deleteShader(fs); return null; }
    const p = gl!.createProgram();
    if (!p) return null;
    gl!.attachShader(p, vs);
    gl!.attachShader(p, fs);
    gl!.linkProgram(p);
    gl!.deleteShader(vs);
    gl!.deleteShader(fs);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) { gl!.deleteProgram(p); return null; }
    return p;
  };

  const prog = linkProgram(SILK_VERT, SILK_FRAG);
  if (!prog) return null;
  const fibProg = linkProgram(FIB_VERT, FIB_FRAG);

  const vao = gl.createVertexArray();
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uLevel = gl.getUniformLocation(prog, 'uLevel');
  const uMono = gl.getUniformLocation(prog, 'uMono');
  const uLight = gl.getUniformLocation(prog, 'uLight');
  const uMode = gl.getUniformLocation(prog, 'uMode');
  const uStyle = gl.getUniformLocation(prog, 'uStyle');
  const uDpr = gl.getUniformLocation(prog, 'uDpr');
  const uC0 = gl.getUniformLocation(prog, 'uC0');
  const uC1 = gl.getUniformLocation(prog, 'uC1');
  const uC2 = gl.getUniformLocation(prog, 'uC2');
  const uC3 = gl.getUniformLocation(prog, 'uC3');
  const uC4 = gl.getUniformLocation(prog, 'uC4');

  // Fibonacci 3D point-cloud VAO/VBO for Moon, Ripple, Drape
  let fibVao: WebGLVertexArrayObject | null = null;
  let fibVbo: WebGLBuffer | null = null;
  const fLoc = fibProg ? {
    uRes: gl.getUniformLocation(fibProg, 'uRes'),
    uTime: gl.getUniformLocation(fibProg, 'uTime'),
    uLevel: gl.getUniformLocation(fibProg, 'uLevel'),
    uFibStyle: gl.getUniformLocation(fibProg, 'uFibStyle'),
    uState: gl.getUniformLocation(fibProg, 'uState'),
    uDpr: gl.getUniformLocation(fibProg, 'uDpr'),
    uMono: gl.getUniformLocation(fibProg, 'uMono'),
    uLight: gl.getUniformLocation(fibProg, 'uLight'),
    uMode: gl.getUniformLocation(fibProg, 'uMode'),
    uC0: gl.getUniformLocation(fibProg, 'uC0'),
    uC1: gl.getUniformLocation(fibProg, 'uC1'),
    uC2: gl.getUniformLocation(fibProg, 'uC2'),
    uC3: gl.getUniformLocation(fibProg, 'uC3'),
    uC4: gl.getUniformLocation(fibProg, 'uC4'),
  } : null;

  if (fibProg) {
    fibVao = gl.createVertexArray();
    fibVbo = gl.createBuffer();
    gl.bindVertexArray(fibVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, fibVbo);
    gl.bufferData(gl.ARRAY_BUFFER, buildFibonacciSphere(FIB_COUNT), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  host.appendChild(canvas);

  const render = (sec: number, lv: number, stops: string[], mono: boolean, light: boolean, mode: VoiceMode, style: VoiceStyle, phase: VoiceState) => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const w = Math.max(2, Math.round((rect.width || (host.offsetWidth || 160) * 1.88) * dpr));
    const h = Math.max(2, Math.round((rect.height || (host.offsetHeight || 160) * 1.88) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl!.viewport(0, 0, w, h);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);

    const src = stops.length >= 2 ? stops : [...VOICE_PALETTES.aurora];
    const five = Array.from({ length: 5 }, (_, i) => src[Math.round((i / 4) * (src.length - 1))] ?? '#f4f6ff');
    const [r0, g0, b0] = parseHex3(five[0]);
    const [r1, g1, b1] = parseHex3(five[1]);
    const [r2, g2, b2] = parseHex3(five[2]);
    const [r3, g3, b3] = parseHex3(five[3]);
    const [r4, g4, b4] = parseHex3(five[4]);
    const modeNum = mode === 'silk' ? 0 : mode === 'dots' ? 1 : mode === 'braille' ? 2 : 3;

    const isFib = style === 'moon' || style === 'ripple' || style === 'drape';
    if (isFib && fibProg && fibVao && fLoc) {
      gl!.enable(gl!.DEPTH_TEST);
      gl!.depthFunc(gl!.LEQUAL);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      gl!.useProgram(fibProg);
      gl!.bindVertexArray(fibVao);
      gl!.uniform2f(fLoc.uRes, w, h);
      gl!.uniform1f(fLoc.uTime, sec);
      gl!.uniform1f(fLoc.uLevel, lv);
      gl!.uniform1f(fLoc.uFibStyle, style === 'moon' ? 0 : style === 'ripple' ? 1 : 2);
      gl!.uniform1f(fLoc.uState, STATE_INDEX[phase] ?? 0);
      gl!.uniform1f(fLoc.uDpr, dpr);
      gl!.uniform1f(fLoc.uMono, mono ? 1 : 0);
      gl!.uniform1f(fLoc.uLight, light ? 1 : 0);
      gl!.uniform1f(fLoc.uMode, modeNum);
      gl!.uniform3f(fLoc.uC0, r0, g0, b0);
      gl!.uniform3f(fLoc.uC1, r1, g1, b1);
      gl!.uniform3f(fLoc.uC2, r2, g2, b2);
      gl!.uniform3f(fLoc.uC3, r3, g3, b3);
      gl!.uniform3f(fLoc.uC4, r4, g4, b4);
      gl!.drawArrays(gl!.POINTS, 0, FIB_COUNT);
      gl!.disable(gl!.DEPTH_TEST);
      return;
    }

    gl!.disable(gl!.DEPTH_TEST);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(prog);
    gl!.bindVertexArray(vao);
    gl!.uniform2f(uRes, w, h);
    gl!.uniform1f(uTime, sec);
    gl!.uniform1f(uLevel, lv);
    gl!.uniform1f(uMono, mono ? 1 : 0);
    gl!.uniform1f(uLight, light ? 1 : 0);
    gl!.uniform1f(uMode, modeNum);
    gl!.uniform1i(uStyle, STYLE_INDEX[style] ?? 0);
    gl!.uniform1f(uDpr, dpr);
    gl!.uniform3f(uC0, r0, g0, b0);
    gl!.uniform3f(uC1, r1, g1, b1);
    gl!.uniform3f(uC2, r2, g2, b2);
    gl!.uniform3f(uC3, r3, g3, b3);
    gl!.uniform3f(uC4, r4, g4, b4);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  };

  return {
    canvas,
    render,
    destroy() {
      gl?.deleteVertexArray(vao);
      gl?.deleteProgram(prog);
      if (fibVao) gl?.deleteVertexArray(fibVao);
      if (fibVbo) gl?.deleteBuffer(fibVbo);
      if (fibProg) gl?.deleteProgram(fibProg);
      gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
      canvas.width = canvas.height = 1;
      canvas.remove();
      gl = null;
    },
  };
}

const stopsOf = (palette: VoicePalette) => (
  palette === 'mono'
    ? []
    : palette === 'brand'
      ? [...VOICE_PALETTES.brand]
      : resolveShaderPalette(palette) ?? (Array.isArray(palette) ? [...palette] : [...VOICE_PALETTES.aurora])
);
function mixStops(stops: string[], u: number) {
  if (stops.length === 1) return stops[0];
  const wrapped = ((u % 1) + 1) % 1;
  const x = wrapped * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const [a, b] = [stops[i], stops[i + 1]].map(hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) || 0));
  return `rgb(${a.map((v, c) => Math.round(v + (b[c] - v) * f)).join(' ')})`;
}

/**
 * ElevenLabs-inspired circular fluid voice orb:
 * - Mathematically symmetric circular clip with tight concentric Fresnel rim highlight
 * - 4 counter-orbiting organic caustic plasma lobes that swell smoothly with audio level
 * - Zero lumpy outside bleed; clean dark obsidian core contrast so dots/glyphs read as a jewel-like sphere
 */
export function paintOrb(pen: CanvasRenderingContext2D, w: number, h: number, sec: number, lv: number, stops: string[]) {
  const shade = (tone: number) => { const v = Math.round((clamp(tone) * 255) / GAIN); return `rgb(${v} ${v} ${v})`; };
  const cx = w / 2, cy = h / 2;
  const r = Math.min(w, h) * (0.42 + 0.03 * lv);
  const gain = 0.88 + 0.36 * lv;
  const speed = 0.55 + 0.85 * lv;

  pen.fillStyle = '#000';
  pen.fillRect(0, 0, w, h);

  // Tight, perfectly concentric atmospheric aura right outside the orb rim
  const halo = pen.createRadialGradient(cx, cy, r * 0.94, cx, cy, r * 1.13);
  halo.addColorStop(0, shade(0.24 * gain));
  halo.addColorStop(0.55, shade(0.08 * gain));
  halo.addColorStop(1, '#000');
  pen.fillStyle = halo;
  pen.beginPath();
  pen.arc(cx, cy, r * 1.13, 0, Math.PI * 2);
  pen.fill();

  pen.save();
  pen.beginPath();
  pen.arc(cx, cy, r, 0, Math.PI * 2);
  pen.clip();

  // Deep spherical glass base
  const base = pen.createRadialGradient(cx - r * 0.22, cy - r * 0.24, r * 0.05, cx, cy, r * 1.05);
  base.addColorStop(0, shade(0.32 * gain));
  base.addColorStop(0.58, shade(0.14 * gain));
  base.addColorStop(1, shade(0.06));
  pen.fillStyle = base;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Four orbiting fluid caustic lobes (smooth multi-frequency plasma motion inside the sphere)
  pen.globalCompositeOperation = 'lighter';
  const lobes = [
    { ang: sec * speed * 0.92, dist: 0.34, rad: 0.72, amp: 0.56 },
    { ang: -sec * speed * 0.68 + 2.1, dist: 0.42, rad: 0.64, amp: 0.48 },
    { ang: sec * speed * 1.24 + 4.0, dist: 0.28, rad: 0.54, amp: 0.42 },
    { ang: -sec * speed * 0.45 + 5.2, dist: 0.48, rad: 0.58, amp: 0.34 },
  ];
  for (const lobe of lobes) {
    const lx = cx + Math.cos(lobe.ang) * r * (lobe.dist + 0.06 * lv);
    const ly = cy + Math.sin(lobe.ang * 1.13) * r * (lobe.dist + 0.05 * lv);
    const lr = r * (lobe.rad + 0.12 * lv);
    const grad = pen.createRadialGradient(lx, ly, 0, lx, ly, lr);
    grad.addColorStop(0, shade(lobe.amp * gain));
    grad.addColorStop(0.45, shade(lobe.amp * 0.46 * gain));
    grad.addColorStop(1, '#000');
    pen.fillStyle = grad;
    pen.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Flowing curved interior silk band
  const bandA = sec * speed * 0.5;
  pen.strokeStyle = shade(0.22 * gain);
  pen.lineWidth = Math.max(1.5, r * (0.09 + 0.04 * lv));
  for (let k = 0; k < 2; k++) {
    const phi = bandA + k * 1.65;
    pen.beginPath();
    pen.ellipse(
      cx + Math.cos(phi) * r * 0.1,
      cy + Math.sin(phi * 0.8) * r * 0.08,
      r * (0.78 + 0.08 * Math.sin(phi)),
      r * (0.32 + 0.14 * Math.abs(Math.cos(phi))),
      phi * 0.7,
      0,
      Math.PI * 2,
    );
    pen.stroke();
  }

  // Crisp 3D Fresnel glass rim highlight so the orb reads as a mathematically clean sphere
  const rim = pen.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
  rim.addColorStop(0, '#000');
  rim.addColorStop(0.76, shade(0.14 * gain));
  rim.addColorStop(0.95, shade(0.56 * gain));
  rim.addColorStop(1, shade(0.28 * gain));
  pen.fillStyle = rim;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Subtle upper-left specular glint
  const glint = pen.createRadialGradient(cx - r * 0.36, cy - r * 0.36, 0, cx - r * 0.36, cy - r * 0.36, r * 0.38);
  glint.addColorStop(0, shade(0.48 * gain));
  glint.addColorStop(0.5, shade(0.14 * gain));
  glint.addColorStop(1, '#000');
  pen.fillStyle = glint;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  pen.restore();
  pen.globalCompositeOperation = 'source-over';
  if (!stops.length) return;

  // Iridescent dual-axis colour weave preserving exact spherical luminance
  pen.globalCompositeOperation = 'color';
  const turn = sec * 0.42;
  const shift = lv * 0.35 + sec * 0.04;
  const tint = pen.createLinearGradient(
    cx - Math.cos(turn) * r * 1.1,
    cy - Math.sin(turn) * r * 1.1,
    cx + Math.cos(turn) * r * 1.1,
    cy + Math.sin(turn) * r * 1.1,
  );
  tint.addColorStop(0, mixStops(stops, shift));
  tint.addColorStop(0.36, mixStops(stops, shift + 0.28));
  tint.addColorStop(0.7, mixStops(stops, shift + 0.56));
  tint.addColorStop(1, mixStops(stops, shift + 0.82));
  pen.fillStyle = tint;
  pen.fillRect(0, 0, w, h);
  pen.globalCompositeOperation = 'source-over';
}

/** A voice orb of characters that swells with the voice, hums while thinking and settles when done. */
export function voiceOrb(element: HTMLElement, options: VoiceOrbOptions = {}): VoiceOrbHandle {
  const initialMode = options.mode ?? options.mark;
  const state = { current: { ...DEFAULTS, ...options, ...(initialMode !== undefined ? { mode: initialMode } : {}) } };
  const styles = styleKeeper();
  let phase: VoiceState = 'idle', at = 0, raw = clamp(state.current.level ?? 0), shown = raw, from = 0, then = 0;
  let stops = stopsOf(state.current.palette), surface: Surface | null = null;
  let mic: { stream: MediaStream; context: AudioContext; read: () => number } | null = null, asking = 0;
  const look = (): GlyphFieldOptions => {
    const mode = state.current.mode;
    const base: GlyphFieldOptions = mode === 'dots'
      ? {
          mark: 'dot', charset: ' ·∙•●', cellSize: 2.8, cellAspect: 1, dotScale: 0.94, fit: 'cover',
          color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.28,
        }
      : mode === 'braille'
        ? {
            mark: 'glyph', charset: ' ⠁⠃⠇⡇⣇⣧⣷⣿', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
            cellSize: 4.2, cellAspect: 0.8, glyphScale: 0.98, fit: 'cover',
            color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.28,
          }
        : {
            mark: 'glyph', charset: ' ·∙•◦○◉●', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
            cellSize: 4.0, cellAspect: 1, glyphScale: 0.95, fit: 'cover',
            color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.3,
          };
    return { ...base, ...state.current.look };
  };
  let silkGl: SilkGl | null = null;
  let silkRaf = 0;
  let silkVisible = true;
  let silkRo: ResizeObserver | null = null;
  let stopSilkVis: (() => void) | null = null;
  let unwatchSilkTheme: (() => void) | null = null;
  let unwatchSilkMotion: (() => void) | null = null;
  let paused = false;
  let orbDestroyed = false;
  let ownedAudioCtx: AudioContext | null = null;
  let audioAnalyser: AnalyserNode | null = null;
  let audioBins: Uint8Array<ArrayBuffer> | null = null;
  let boundAudio: VoiceAudio | undefined;
  const closeOwnedAudio = () => {
    if (ownedAudioCtx) {
      void ownedAudioCtx.close().catch(() => {});
      ownedAudioCtx = null;
    }
  };
  const syncAudio = (src: VoiceAudio | undefined) => {
    if (src === boundAudio) return;
    boundAudio = src;
    audioAnalyser = null;
    audioBins = null;
    closeOwnedAudio();
    if (!src) return;
    if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
      audioAnalyser = src;
      audioBins = new Uint8Array(new ArrayBuffer(src.frequencyBinCount || 128));
      return;
    }
    if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
      const bound = attachMediaAnalyser(src, 256);
      if (bound) {
        audioAnalyser = bound.analyser;
        audioBins = new Uint8Array(new ArrayBuffer(bound.analyser.frequencyBinCount || 128));
      }
      return;
    }
    const isMediaStream =
      (typeof MediaStream !== 'undefined' && src instanceof MediaStream) ||
      (typeof src === 'object' && 'getAudioTracks' in src && typeof (src as MediaStream).getAudioTracks === 'function');
    if (isMediaStream) {
      const win = typeof window !== 'undefined' ? (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }) : undefined;
      const AC = win?.AudioContext
        ?? win?.webkitAudioContext
        ?? (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!AC) return;
      let ctx: AudioContext | null = null;
      try {
        ctx = new AC();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;
        ctx.createMediaStreamSource(src as MediaStream).connect(analyser);
        if (typeof ctx.resume === 'function') void ctx.resume().catch(() => {});
        ownedAudioCtx = ctx;
        audioAnalyser = analyser;
        audioBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount || 128));
      } catch {
        if (ctx && typeof ctx.close === 'function') void ctx.close().catch(() => {});
        audioAnalyser = null;
      }
    }
  };
  syncAudio(state.current.audio);

  const readAudio = (): number => {
    if (!audioAnalyser || !audioBins) return 0;
    audioAnalyser.getByteFrequencyData(audioBins);
    const n = Math.max(1, Math.min(28, audioBins.length));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += audioBins[i];
    return clamp((sum / (n * 255)) * 1.45);
  };

  const wantsSilkGl = (o: VoiceOrbOptions): boolean => {
    if (o.charset !== undefined || o.ink !== undefined || o.draw !== undefined) return false;
    if (o.look && Object.keys(o.look).length > 0) return false;
    return true;
  };
  const isDeterministic = () =>
    (typeof state.current.time === 'number' && Number.isFinite(state.current.time))
    || (typeof state.current.frame === 'number' && Number.isFinite(state.current.frame));
  const canvasStyle = (s: Surface) => { s.canvas.style.filter = !s.dark() && stops.length ? 'brightness(.68) saturate(1.35)' : ''; };
  const swell = (lv: number) => {
    element.style.setProperty('--ascii-level', lv.toFixed(3));
    if (state.current.swell) styles.set(element, 'scale', String(1 + lv * 0.1));
  };

  const target = (now: number) => {
    const mediaLv = readAudio();
    if (phase === 'listening') return mic ? mic.read() : Math.max(raw, mediaLv);
    if (phase === 'thinking') return Math.max(0.2 + 0.1 * Math.sin((now - at) / 120), mediaLv);
    if (phase === 'speaking') return Math.max(0.42 + 0.24 * Math.sin((now - at) / 130) + 0.14 * Math.cos((now - at) / 78), mediaLv);
    if (phase === 'error') return Math.max(0.16 + 0.08 * Math.sin((now - at) / 160), mediaLv);
    if (phase === 'done') return Math.max(from * (1 - house(clamp((now - at) / 420))), mediaLv);
    return Math.max(raw, mediaLv);
  };

  const stepLevel = (now: number, still: boolean) => {
    const dt = then ? Math.min(64, now - then) : 16;
    then = now;
    const want = clamp(target(now));
    if (still || phase === 'done') shown = want;
    else shown += (want - shown) * (1 - (1 - (want > shown ? 0.45 : 0.12)) ** (dt / 16.7));
    if (!still) swell(shown);
  };

  const stopSilkLoop = () => {
    if (silkRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(silkRaf);
      silkRaf = 0;
    }
  };
  const teardownSilkWatchers = () => {
    silkRo?.disconnect();
    silkRo = null;
    stopSilkVis?.();
    stopSilkVis = null;
    unwatchSilkTheme?.();
    unwatchSilkTheme = null;
    unwatchSilkMotion?.();
    unwatchSilkMotion = null;
    silkVisible = true;
  };
  const drawSilkNow = (now: number) => {
    if (!silkGl || orbDestroyed) return;
    const still = !!(state.current.reducedMotion ?? prefersReduced());
    const det = isDeterministic();
    stepLevel(now, still || det);
    const mode = state.current.mode ?? state.current.mark ?? 'silk';
    silkGl.render(still && !det ? 1.2 : now / 1000, shown, stops, state.current.palette === 'mono', !isDark(element), mode, state.current.style ?? 'silk', phase);
  };
  const silkTick = (now: number) => {
    silkRaf = 0;
    if (orbDestroyed || paused || !silkGl) return;
    if (state.current.lazy !== false && !silkVisible) return;
    const still = !!(state.current.reducedMotion ?? prefersReduced());
    const det = isDeterministic();
    const kt = kitNow(state);
    drawSilkNow(kt ?? now);
    if (!still && !det && typeof requestAnimationFrame === 'function') {
      silkRaf = requestAnimationFrame(silkTick);
    }
  };
  const kickSilk = () => {
    if (orbDestroyed || paused || !silkGl) return;
    const still = !!(state.current.reducedMotion ?? prefersReduced());
    if (still || isDeterministic()) {
      stopSilkLoop();
      drawSilkNow(kitNow(state));
      return;
    }
    if (state.current.lazy !== false && !silkVisible) {
      stopSilkLoop();
      return;
    }
    if (!silkRaf && typeof requestAnimationFrame === 'function') {
      silkRaf = requestAnimationFrame(silkTick);
    }
  };
  const syncSilkWatchers = () => {
    if (!silkGl || orbDestroyed) {
      teardownSilkWatchers();
      return;
    }
    if (!silkRo && typeof ResizeObserver === 'function') {
      silkRo = new ResizeObserver(() => {
        if (silkGl && !orbDestroyed) drawSilkNow(kitNow(state));
      });
      silkRo.observe(element);
    }
    if (state.current.lazy !== false) {
      if (!stopSilkVis) {
        stopSilkVis = observeVisible(element, (v) => {
          silkVisible = v;
          if (v) kickSilk();
          else stopSilkLoop();
        });
      }
    } else if (stopSilkVis) {
      stopSilkVis();
      stopSilkVis = null;
      silkVisible = true;
    }
    if (!unwatchSilkTheme) {
      unwatchSilkTheme = watchTheme(() => {
        if (silkGl && !orbDestroyed) drawSilkNow(kitNow(state));
      });
    }
    if (!unwatchSilkMotion) {
      unwatchSilkMotion = watchMotionPreference(() => {
        if (silkGl && !orbDestroyed) kickSilk();
      });
    }
  };

  const ensureGlyphSurface = () => {
    if (surface || orbDestroyed) return;
    surface = mountSurface({
      host: element,
      outset: Math.round((element.offsetWidth || 0) * 0.08),
      look,
      ink: () => state.current.ink ?? '--ascii-ink-strong',
      kit: state,
      reducedMotion: () => state.current.reducedMotion,
      onTheme: () => surface && canvasStyle(surface),
      onFail: () => { surface = null; },
      paint: ({ pen, w, h, now, still }) => {
        const det = isDeterministic();
        stepLevel(now, still || det);
        paintOrb(pen, w, h, still && !det ? 0 : now / 1000, shown, stops);
        return !det;
      },
    });
    if (surface) {
      canvasStyle(surface);
      if (paused) surface.pause();
    }
  };

  const syncRenderer = () => {
    if (orbDestroyed) return;
    const wantGl = wantsSilkGl(state.current) && fieldSupported({ allowSoftware: state.current.allowSoftware });
    if (wantGl) {
      if (!silkGl) {
        silkGl = mountSilkOrbGl(element, state.current.preserveDrawingBuffer ?? getRenderMode().preserveDrawingBuffer);
        if (silkGl) {
          if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
            styles.set(element, 'position', 'relative');
          }
          // Avoid allocating/keeping a wasted hidden GlyphField WebGL context while silkGl owns presentation!
          if (surface) {
            surface.destroy();
            surface = null;
          }
          syncSilkWatchers();
          if (!paused) kickSilk();
          return;
        }
      } else {
        syncSilkWatchers();
        if (!paused) kickSilk();
        return;
      }
    } else if (silkGl) {
      stopSilkLoop();
      teardownSilkWatchers();
      silkGl.destroy();
      silkGl = null;
    }
    const created = !surface;
    ensureGlyphSurface();
    if (surface) {
      surface.canvas.style.opacity = '1';
      if (!created) surface.refresh();
      canvasStyle(surface);
      if (paused) surface.pause();
    }
  };

  syncRenderer();

  const activeSurfaceShim = {
    get field() { return surface?.field ?? null; },
    play() {
      paused = false;
      if (silkGl) kickSilk();
      else surface?.play();
    },
    pause() {
      paused = true;
      stopSilkLoop();
      surface?.pause();
    },
    destroy() {
      stopSilkLoop();
      teardownSilkWatchers();
      silkGl?.destroy();
      silkGl = null;
      surface?.destroy();
      surface = null;
    },
  } as unknown as Surface;

  const endMic = () => {
    asking++;
    if (!mic) return;
    mic.stream.getTracks().forEach(track => track.stop());
    void mic.context.close().catch(() => {});
    mic = null;
  };
  const show = (next: VoiceState) => {
    if (next !== 'listening') endMic();
    if (next === 'done') from = shown;
    phase = next; at = kitNow(state);
    element.dataset.state = next;
    if (!surface && !silkGl) swell(next === 'listening' ? raw : 0);
    if (silkGl) kickSilk();
    else if (!paused) surface?.kick();
  };

  const orbHandle = handle(() => (surface || silkGl ? activeSurfaceShim : null), state, next => {
    stops = stopsOf(next.palette);
    if (next.level !== undefined) raw = clamp(next.level);
    syncAudio(next.audio);
    syncRenderer();
  }, {
    level(value: number) {
      raw = clamp(Number.isFinite(value) ? value : 0);
      if (!surface && !silkGl && phase === 'listening') swell(raw);
      if (silkGl) kickSilk();
      else if (!paused) surface?.kick();
    },
    listen: () => show('listening'),
    think: () => show('thinking'),
    speak: () => show('speaking'),
    done: () => show('done'),
    error: () => show('error'),
    idle: () => { raw = 0; show('idle'); },
    async mic() {
      endMic();
      const ticket = asking, media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      const win = typeof window !== 'undefined' ? (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }) : undefined;
      const Context = win?.AudioContext
        ?? win?.webkitAudioContext
        ?? (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!media?.getUserMedia || !Context) return false;
      let stream: MediaStream;
      try { stream = await media.getUserMedia({ audio: true }); } catch { return false; }
      if (ticket !== asking) { stream.getTracks().forEach(track => track.stop()); return false; }
      let context: AudioContext | null = null;
      let analyser: AnalyserNode;
      try {
        context = new Context();
        analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(analyser);
        if (typeof context.resume === 'function') void context.resume().catch(() => {});
      } catch {
        stream.getTracks().forEach(track => track.stop());
        if (context && typeof context.close === 'function') void context.close().catch(() => {});
        return false;
      }
      const samples = new Uint8Array(analyser.fftSize);
      mic = {
        stream, context,
        read() {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          return Math.sqrt(sum / samples.length) * 5;
        },
      };
      show('listening');
      return true;
    },
    get state() { return phase; },
    get current() { return shown; },
  }, () => {
    orbDestroyed = true;
    endMic();
    closeOwnedAudio();
    stopSilkLoop();
    teardownSilkWatchers();
    silkGl?.destroy();
    silkGl = null;
    styles.restore();
    element.style.removeProperty('--ascii-level');
    delete element.dataset.state;
  });
  const baseUpdate = orbHandle.update;
  orbHandle.update = (next) => {
    const patch = next.mark !== undefined && next.mode === undefined ? { ...next, mode: next.mark } : next;
    baseUpdate(patch);
  };
  return orbHandle;
}

export const VOICE_ORB_DEFAULTS = DEFAULTS;
