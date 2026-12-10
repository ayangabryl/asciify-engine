import type { GlyphFieldOptions } from '../field';
import { clamp, handle, house, kitNow, mountSurface, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';

export type VoicePalette = 'mono' | 'aurora' | 'cobalt' | 'ember' | 'brand' | readonly string[];
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'done';
export type VoiceMode = 'silk' | 'dots' | 'ascii' | 'braille';

export interface VoiceOrbOptions extends KitOptions {
  /** `mono` draws in ink; `aurora`, `cobalt`, `ember`, `brand` or your own hex stops tint the sphere. Default `aurora`. */
  palette?: VoicePalette;
  /** Render finish: `'silk'` (60fps WebGL2 volumetric marbled-silk glass sphere with fine optical micro-lattice), `'dots'`, `'ascii'`, or `'braille'`. */
  mode?: VoiceMode;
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

export const VOICE_PALETTES: Record<'aurora' | 'cobalt' | 'ember' | 'brand', readonly string[]> = {
  aurora: ['#0e1a36', '#3b82f6', '#a78bfa', '#e0f2fe'],
  cobalt: ['#0b162c', '#0284c7', '#60a5fa', '#e0f2fe'],
  ember: ['#1f0f09', '#ea580c', '#fbbf24', '#fff7ed'],
  brand: ['#1e1608', '#f59e0b', '#fcd34d', '#fffbeb'],
};
const DEFAULTS = { palette: 'aurora' as VoicePalette, swell: true };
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
uniform float uDpr;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;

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

vec3 sampleVolumetricOrb(vec2 pos, float R, out float outFresnel, out float outCaustic) {
  vec2 q = pos / R;
  float r2 = clamp(dot(q, q), 0.0, 1.0);
  float z = sqrt(max(0.0, 1.0 - r2));
  vec3 N = normalize(vec3(q, z));

  float t = uTime * (0.34 + 0.55 * uLevel);
  vec2 sp = q / (0.62 + 0.58 * z);
  float cT = cos(t * 0.28), sT = sin(t * 0.28);
  sp = mat2(cT, -sT, sT, cT) * sp;

  vec2 w1 = vec2(
    fbm(sp * 1.45 + vec2(t * 0.55, -t * 0.35)),
    fbm(sp * 1.45 + vec2(-t * 0.42 + 4.3, t * 0.48 + 2.1))
  );
  vec2 w2 = vec2(
    fbm(sp * 2.1 + w1 * (1.75 + 0.55 * uLevel) + vec2(t * 0.32, 1.4)),
    fbm(sp * 2.1 + w1 * (1.75 + 0.55 * uLevel) + vec2(-1.8, -t * 0.38))
  );

  float field = fbm(sp * 1.7 + w2 * 1.65);
  float ribbon = 0.5 + 0.5 * sin((sp.x * 2.2 - sp.y * 1.6) + w2.x * 5.2 - t * 1.15);
  float caustic = pow(smoothstep(0.40, 0.95, ribbon * 0.65 + field * 0.55), 2.0);
  float ripple = sin(length(pos) * 18.0 - uTime * 4.8) * 0.5 + 0.5;
  caustic += ripple * uLevel * 0.22 * smoothstep(0.15, 0.9, z);

  vec3 col = mix(uC0 * 0.72, uC1, smoothstep(0.18, 0.72, field));
  col = mix(col, uC2, smoothstep(0.32, 0.88, ribbon * 0.68 + w1.y * 0.4));
  col = mix(col, uC3, clamp(caustic * (0.64 + 0.34 * uLevel), 0.0, 0.92));

  float fresnel = pow(1.0 - z, 3.0);
  vec3 lightDir = normalize(vec3(-0.48, 0.56, 0.68));
  float spec = pow(max(dot(N, lightDir), 0.0), 18.0) * 0.38;
  float softSpec = pow(max(dot(N, normalize(vec3(-0.32, 0.45, 0.84))), 0.0), 4.5) * 0.15;
  float innerShade = 0.46 + 0.54 * pow(z, 0.52);

  col = col * innerShade + uC3 * (spec + softSpec) + mix(uC2, uC3, 0.48) * fresnel * (0.66 + 0.28 * uLevel);
  col *= 1.0 - 0.24 * smoothstep(0.7, 0.92, sqrt(r2)) * (1.0 - fresnel);
  col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);

  outFresnel = fresnel;
  outCaustic = caustic;
  return col;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float aspect = uRes.x / max(uRes.y, 1.0);
  p.x *= aspect;

  float R = 0.84 + 0.035 * uLevel;
  float r = length(p);
  float px = 2.0 / max(min(uRes.x, uRes.y), 1.0);

  float halo = exp(-max(0.0, r - R * 0.92) * 5.8) * (0.24 + 0.28 * uLevel);
  vec3 haloCol = mix(uC1, uC2, 0.5 + 0.5 * sin(atan(p.y, p.x) * 2.0 - uTime * 0.7));

  float sphereMask = 1.0 - smoothstep(R - px * 1.6, R + px * 1.1, r);
  if (sphereMask <= 0.001) {
    fragColor = vec4(haloCol * halo, clamp(halo, 0.0, 1.0));
    return;
  }

  float fresnel = 0.0;
  float caustic = 0.0;
  vec3 col = sampleVolumetricOrb(p, R, fresnel, caustic);

  if (uMode < 0.5) {
    // Silk mode: continuous ElevenLabs-grade liquid glass sphere with whisper-fine optical sheen
    vec2 cellUv = fract(gl_FragCoord.xy / (4.2 * uDpr)) - 0.5;
    float microDot = 1.0 - smoothstep(0.14, 0.34, length(cellUv));
    col += uC3 * microDot * caustic * (0.14 + 0.12 * uLevel);
  } else if (uMode < 1.5) {
    // Dots mode: jewel-fine 3D halftone sphere preserving full ACES sapphire/amber marbling (zero highlight blowout)
    float stepPx = 4.2 * uDpr;
    vec2 cellCenter = (floor(gl_FragCoord.xy / stepPx) + 0.5) * stepPx;
    vec2 local = (gl_FragCoord.xy - cellCenter) / stepPx;
    vec2 pCell = (cellCenter / uRes - 0.5) * 2.0;
    pCell.x *= aspect;
    float cFresnel = 0.0, cCaustic = 0.0;
    vec3 cCol = sampleVolumetricOrb(pCell, R, cFresnel, cCaustic);
    float cLum = clamp(dot(cCol, vec3(0.26, 0.56, 0.18)) * 1.05 + cCaustic * 0.16 + cFresnel * 0.22, 0.0, 1.0);
    float dotR = mix(0.14, 0.43, pow(cLum, 0.82));
    float aa = 1.15 / stepPx;
    float dotMask = (1.0 - smoothstep(dotR - aa, dotR + aa, length(local))) * step(length(pCell), R * 0.992);
    vec3 glassBase = col * 0.28 + mix(uC1, uC2, 0.5) * fresnel * 0.24;
    vec3 dotCol = clamp(cCol * 1.16 + uC3 * (cFresnel * 0.16 + cCaustic * 0.10), 0.0, 1.0);
    col = mix(glassBase, dotCol, dotMask);
  } else {
    // Braille mode: fine sculpted 2x4 optical Braille pin matrix with smooth per-pin volumetric color & zero striping
    vec2 cellSize = vec2(5.2, 8.4) * uDpr;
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

    float cFresnel = 0.0, cCaustic = 0.0;
    vec3 cCol = sampleVolumetricOrb(pPin, R, cFresnel, cCaustic);
    float cLum = clamp(dot(cCol, vec3(0.26, 0.56, 0.18)) * 1.08 + cCaustic * 0.16 + cFresnel * 0.24, 0.0, 1.0);

    // Balanced diagonal 2x4 Braille pin order so light flows smoothly across 3D contours with zero horizontal banding
    int ix = int(subIdx.x);
    int iy = int(subIdx.y);
    float rank = 0.0;
    if (ix == 0 && iy == 0) rank = 0.05;
    else if (ix == 1 && iy == 2) rank = 0.14;
    else if (ix == 0 && iy == 2) rank = 0.23;
    else if (ix == 1 && iy == 0) rank = 0.32;
    else if (ix == 0 && iy == 1) rank = 0.42;
    else if (ix == 1 && iy == 3) rank = 0.52;
    else if (ix == 0 && iy == 3) rank = 0.62;
    else rank = 0.72;

    float pinOn = smoothstep(rank - 0.12, rank + 0.08, cLum);
    float pinR = mix(0.20, 0.31, cLum);
    float aa = 1.4 / (cellSize.x * 0.5);
    float pinMask = (1.0 - smoothstep(pinR - aa, pinR + aa, length(subLocal))) * pinOn * step(length(pPin), R * 0.992);
    vec3 glassBase = col * 0.26 + mix(uC1, uC2, 0.5) * fresnel * 0.24;
    vec3 pinCol = clamp(cCol * 1.18 + uC3 * (cFresnel * 0.18 + cCaustic * 0.10), 0.0, 1.0);
    col = mix(glassBase, pinCol, pinMask);
  }

  col = clamp(col, 0.0, 1.0);
  if (uMono > 0.5) {
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = vec3(l * 0.98, l * 0.97, l * 0.94);
  }

  vec3 finalCol = mix(haloCol * halo, col, sphereMask);
  float finalAlpha = clamp(max(sphereMask, halo), 0.0, 1.0);
  fragColor = vec4(finalCol, finalAlpha);
}`;

interface SilkGl {
  canvas: HTMLCanvasElement;
  render(sec: number, lv: number, stops: string[], mono: boolean, mode: VoiceMode): void;
  destroy(): void;
}

function mountSilkOrbGl(host: HTMLElement): SilkGl | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:-10%;width:120%;height:120%;pointer-events:none;display:block;';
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
  const uDpr = gl.getUniformLocation(prog, 'uDpr');
  const uC0 = gl.getUniformLocation(prog, 'uC0');
  const uC1 = gl.getUniformLocation(prog, 'uC1');
  const uC2 = gl.getUniformLocation(prog, 'uC2');
  const uC3 = gl.getUniformLocation(prog, 'uC3');

  host.appendChild(canvas);

  const render = (sec: number, lv: number, stops: string[], mono: boolean, mode: VoiceMode) => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const w = Math.max(2, Math.round((rect.width || host.offsetWidth || 160) * dpr));
    const h = Math.max(2, Math.round((rect.height || host.offsetHeight || 160) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl!.viewport(0, 0, w, h);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.useProgram(prog);
    gl!.bindVertexArray(vao);
    const pal = stops.length >= 4 ? stops : stops.length > 0 ? [stops[0], stops[Math.min(1, stops.length - 1)], stops[Math.min(2, stops.length - 1)], '#f4f6ff'] : [...VOICE_PALETTES.aurora];
    const [r0, g0, b0] = parseHex3(pal[0]);
    const [r1, g1, b1] = parseHex3(pal[1]);
    const [r2, g2, b2] = parseHex3(pal[2]);
    const [r3, g3, b3] = parseHex3(pal[3]);
    const modeNum = mode === 'silk' ? 0 : mode === 'dots' ? 1 : 2;
    gl!.uniform2f(uRes, w, h);
    gl!.uniform1f(uTime, sec);
    gl!.uniform1f(uLevel, lv);
    gl!.uniform1f(uMono, mono ? 1 : 0);
    gl!.uniform1f(uMode, modeNum);
    gl!.uniform1f(uDpr, dpr);
    gl!.uniform3f(uC0, r0, g0, b0);
    gl!.uniform3f(uC1, r1, g1, b1);
    gl!.uniform3f(uC2, r2, g2, b2);
    gl!.uniform3f(uC3, r3, g3, b3);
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
  const syncSilkLayer = () => {
    const mode = state.current.mode;
    const wantGl = mode === 'silk' || mode === 'dots' || mode === 'braille';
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
    if (phase === 'listening') return mic ? mic.read() : raw;
    if (phase === 'thinking') return 0.2 + 0.1 * Math.sin((now - at) / 120);
    if (phase === 'done') return from * (1 - house(clamp((now - at) / 420)));
    return raw;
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
        silkGl.render(still ? 1.2 : now / 1000, shown, stops, state.current.palette === 'mono', state.current.mode ?? 'silk');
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
