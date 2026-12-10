import type { GlyphFieldOptions } from '../field';
import { clamp, handle, house, kitNow, mountSurface, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { attachMediaAnalyser, SHADER_PALETTES, type ShaderPaletteName } from './shader-palettes';

export type VoicePalette = 'mono' | 'brand' | ShaderPaletteName | readonly string[];
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'done';
export type VoiceMode = 'silk' | 'dots' | 'ascii' | 'braille';
export type VoiceStyle = 'silk' | 'topographic' | 'ribbon' | 'zine';
export type VoiceAudio = false | null | HTMLMediaElement | MediaStream | AnalyserNode;

export interface VoiceOrbOptions extends KitOptions {
  /** `mono` draws in ink; any named shader palette (`aurora`, `ember`, `cobalt`, `wrapped-acid`, `wrapped-solar`, `cyanotype`, `riso-vermilion`, `phosphor`, `editorial-ink`, `brand`) or custom hex stops tint the 3D sphere and its built-in volumetric aura glow. Default `aurora`. */
  palette?: VoicePalette;
  /** Surface mark: `'silk'` (liquid glass sphere), `'dots'` (3D floating micro-dots), `'braille'` (3D floating 2x4 Braille pins), or `'ascii'` (3D optical glyph sphere). Default `'silk'`. */
  mode?: VoiceMode;
  /** Procedural 3D shader pattern flowing across the sphere: `'silk'` (curl-FBM liquid marbling), `'topographic'` (seismic contour rings), `'ribbon'` (hyperloop folds), or `'zine'` (orbital moiré). Default `'silk'`. */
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
  /** Done: the level falls away over 420ms. Stops the microphone. */
  done(): void;
  /** Back to rest. Stops the microphone. */
  idle(): void;
  /** Asks for the microphone (only now) and listens to it. Resolves false when it is unavailable or refused. */
  mic(): Promise<boolean>;
  readonly state: VoiceState;
  /** The level the orb is drawing now, after smoothing. */
  readonly current: number;
}

export const VOICE_PALETTES: Record<ShaderPaletteName | 'brand', readonly string[]> = {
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
  float halo = exp(-outerDist * 4.6) * (0.28 + 0.26 * uLevel) * (1.0 - smoothstep(0.76, 0.99, r));
  if (uMono > 0.5) {
    float hl = dot(haloCol, vec3(0.2126, 0.7152, 0.0722));
    haloCol = vec3(hl * 0.85);
    halo *= 0.65;
  }

  float sphereMask = 1.0 - smoothstep(R - px * 1.6, R + px * 1.1, r);
  if (sphereMask <= 0.001) {
    fragColor = vec4(haloCol, clamp(halo, 0.0, 1.0));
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
      col = vec3(l * 0.98, l * 0.97, l * 0.94);
    }
    vec3 outCol = mix(haloCol, col, sphereMask);
    float outA = clamp(max(sphereMask, halo), 0.0, 1.0);
    fragColor = vec4(outCol, outA);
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
    markCol = vec3(ml * 0.98, ml * 0.97, ml * 0.94);
  }

  // Subtle internal volumetric glow purely inside the halo (zero hard circle edge!)
  float innerGlow = exp(-pow(r / max(R, 0.01), 2.2) * 1.35) * (0.20 + 0.18 * uLevel);
  float glowA = clamp(max(halo, innerGlow), 0.0, 1.0);
  float finalAlpha = clamp(markMask + glowA * (1.0 - markMask), 0.0, 1.0);
  vec3 finalRgb = finalAlpha > 0.001
    ? (markCol * markMask + haloCol * glowA * (1.0 - markMask)) / finalAlpha
    : vec3(0.0);
  fragColor = vec4(clamp(finalRgb, 0.0, 1.0), finalAlpha);
}`;

interface SilkGl {
  canvas: HTMLCanvasElement;
  render(sec: number, lv: number, stops: string[], mono: boolean, mode: VoiceMode, style: VoiceStyle): void;
  destroy(): void;
}

const STYLE_INDEX: Record<VoiceStyle, number> = { silk: 0, topographic: 1, ribbon: 2, zine: 3 };

function mountSilkOrbGl(host: HTMLElement): SilkGl | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:-44%;width:188%;height:188%;pointer-events:none;display:block;';
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false });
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
  const vs = compile(gl.VERTEX_SHADER, SILK_VERT);
  const fs = compile(gl.FRAGMENT_SHADER, SILK_FRAG);
  if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return null; }
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return null; }

  const vao = gl.createVertexArray();
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uLevel = gl.getUniformLocation(prog, 'uLevel');
  const uMono = gl.getUniformLocation(prog, 'uMono');
  const uMode = gl.getUniformLocation(prog, 'uMode');
  const uStyle = gl.getUniformLocation(prog, 'uStyle');
  const uDpr = gl.getUniformLocation(prog, 'uDpr');
  const uC0 = gl.getUniformLocation(prog, 'uC0');
  const uC1 = gl.getUniformLocation(prog, 'uC1');
  const uC2 = gl.getUniformLocation(prog, 'uC2');
  const uC3 = gl.getUniformLocation(prog, 'uC3');
  const uC4 = gl.getUniformLocation(prog, 'uC4');

  host.appendChild(canvas);

  const render = (sec: number, lv: number, stops: string[], mono: boolean, mode: VoiceMode, style: VoiceStyle) => {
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
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.useProgram(prog);
    gl!.bindVertexArray(vao);
    const src = stops.length >= 2 ? stops : [...VOICE_PALETTES.aurora];
    const five = Array.from({ length: 5 }, (_, i) => src[Math.round((i / 4) * (src.length - 1))] ?? '#f4f6ff');
    const [r0, g0, b0] = parseHex3(five[0]);
    const [r1, g1, b1] = parseHex3(five[1]);
    const [r2, g2, b2] = parseHex3(five[2]);
    const [r3, g3, b3] = parseHex3(five[3]);
    const [r4, g4, b4] = parseHex3(five[4]);
    const modeNum = mode === 'silk' ? 0 : mode === 'dots' ? 1 : mode === 'braille' ? 2 : 3;
    gl!.uniform2f(uRes, w, h);
    gl!.uniform1f(uTime, sec);
    gl!.uniform1f(uLevel, lv);
    gl!.uniform1f(uMono, mono ? 1 : 0);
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
      canvas.remove();
    },
  };
}

const stopsOf = (palette: VoicePalette) => (palette === 'mono' ? [] : typeof palette === 'string' ? [...(VOICE_PALETTES[palette as keyof typeof VOICE_PALETTES] ?? VOICE_PALETTES.aurora)] : [...palette]);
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
  const state = { current: { ...DEFAULTS, ...options } };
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
  let audioAnalyser: AnalyserNode | null = null;
  let audioBins: Uint8Array<ArrayBuffer> | null = null;
  let boundAudio: VoiceAudio | undefined;
  const syncAudio = (src: VoiceAudio | undefined) => {
    if (src === boundAudio) return;
    boundAudio = src;
    audioAnalyser = null;
    audioBins = null;
    if (!src || typeof window === 'undefined') return;
    if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
      audioAnalyser = src;
      audioBins = new Uint8Array(new ArrayBuffer(src.frequencyBinCount));
      return;
    }
    if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
      const bound = attachMediaAnalyser(src, 256);
      if (bound) {
        audioAnalyser = bound.analyser;
        audioBins = new Uint8Array(new ArrayBuffer(bound.analyser.frequencyBinCount));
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

  const syncSilkLayer = () => {
    const mode = state.current.mode;
    const wantGl = mode === undefined || mode === 'silk' || mode === 'dots' || mode === 'braille' || mode === 'ascii';
    if (wantGl && !silkGl && surface) {
      silkGl = mountSilkOrbGl(element);
    } else if (!wantGl && silkGl) {
      silkGl.destroy();
      silkGl = null;
    }
    if (surface) {
      surface.canvas.style.opacity = silkGl ? '0' : '1';
    }
  };
  const canvasStyle = (s: Surface) => { s.canvas.style.filter = !s.dark() && stops.length ? 'brightness(.68) saturate(1.35)' : ''; };
  const swell = (lv: number) => {
    element.style.setProperty('--ascii-level', lv.toFixed(3));
    if (state.current.swell) styles.set(element, 'scale', String(1 + lv * 0.1));
  };

  const target = (now: number) => {
    const mediaLv = readAudio();
    if (phase === 'listening') return mic ? mic.read() : Math.max(raw, mediaLv);
    if (phase === 'thinking') return Math.max(0.2 + 0.1 * Math.sin((now - at) / 120), mediaLv);
    if (phase === 'done') return Math.max(from * (1 - house(clamp((now - at) / 420))), mediaLv);
    return Math.max(raw, mediaLv);
  };

  surface = mountSurface({
    host: element,
    outset: Math.round((element.offsetWidth || 0) * 0.08),
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    onTheme: () => surface && canvasStyle(surface),
    onFail: () => { surface = null; silkGl?.destroy(); silkGl = null; },
    paint: ({ pen, w, h, now, still }) => {
      const dt = then ? Math.min(64, now - then) : 16;
      then = now;
      const want = clamp(target(now));
      if (still || phase === 'done') shown = want;
      else shown += (want - shown) * (1 - (1 - (want > shown ? 0.45 : 0.12)) ** (dt / 16.7));
      if (!still) swell(shown);
      if (silkGl) {
        silkGl.render(still ? 1.2 : now / 1000, shown, stops, state.current.palette === 'mono', state.current.mode ?? 'silk', state.current.style ?? 'silk');
      } else {
        paintOrb(pen, w, h, still ? 0 : now / 1000, shown, stops);
      }
      return true;
    },
  });
  if (surface) {
    canvasStyle(surface);
    syncSilkLayer();
  }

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
    if (!surface) swell(next === 'listening' ? raw : 0);
    surface?.kick();
  };

  return handle(() => surface, state, next => {
    stops = stopsOf(next.palette);
    if (next.level !== undefined) raw = clamp(next.level);
    syncAudio(next.audio);
    syncSilkLayer();
    surface?.refresh();
    if (surface) canvasStyle(surface);
  }, {
    level(value: number) { raw = clamp(Number.isFinite(value) ? value : 0); if (!surface && phase === 'listening') swell(raw); surface?.kick(); },
    listen: () => show('listening'),
    think: () => show('thinking'),
    done: () => show('done'),
    idle: () => { raw = 0; show('idle'); },
    async mic() {
      endMic();
      const ticket = asking, media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      const Context = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!media?.getUserMedia || !Context) return false;
      let stream: MediaStream;
      try { stream = await media.getUserMedia({ audio: true }); } catch { return false; }
      if (ticket !== asking) { stream.getTracks().forEach(track => track.stop()); return false; }
      const context = new Context(), analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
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
    endMic();
    silkGl?.destroy();
    silkGl = null;
    styles.restore();
    element.style.removeProperty('--ascii-level');
    delete element.dataset.state;
  });
}

export const VOICE_ORB_DEFAULTS = DEFAULTS;
