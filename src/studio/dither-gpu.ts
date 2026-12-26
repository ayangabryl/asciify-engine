import { BLUE_NOISE_SIZE, blueNoiseRgbAt } from './blue-noise';
import { STUDIO_PALETTES, type StudioSettings } from './model';
import { rgb } from './dither';

const GPU_ALGO_IDS: Record<string, number> = {
  bayer2: 1,
  bayer4: 2,
  bayer8: 3,
  bayer16: 4,
  'blue-noise': 5,
  halftone: 6,
  lines: 7,
  'vertical-lines': 8,
  'diagonal-lines': 9,
  radial: 10,
  noise: 11,
};

/** Ordered/screen algorithms eligible for 60fps WebGL2 fragment shader acceleration. */
export function isGpuDitherAlgorithm(algorithm: string): boolean {
  return algorithm in GPU_ALGO_IDS;
}

const VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** @internal Fragment shader source kept bit-aligned with CPU `ditherPixels()` in `studio/dither.ts`. */
export const STUDIO_DITHER_GPU_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSource;
uniform sampler2D uBlueNoise;
uniform vec2 uSize;
uniform int uAlgo;
uniform int uColorSpace; // 0=rgb, 1=luminance, 2=oklab
uniform int uLinear;
uniform float uAmount;
uniform float uThreshold;
uniform vec2 uDrift;     // integer (dx, dy) matching CPU Math.round(cos/sin * shift), subtracted from px
uniform float uShift;    // continuous drift shift = time * speed * 3.0 for radial
uniform float uPhase;    // shimmer phase = sin(time * speed * 2.0) * 0.15
uniform int uPaletteCount;
uniform vec3 uPaletteSrgb[32];
uniform vec3 uPaletteSpace[32]; // rgb: palWork, luminance: (palLuma, 0, 0), oklab: palLab

const float SPREAD_SCALE = 128.0 / 255.0;
// Exact IEC 61966-2-1 linear values of the 6-level sRGB cube [0, 51, 102, 153, 204, 255] / 255
const float CUBE_LINEAR[6] = float[6](
  0.0,
  0.033104766570885055,
  0.132868321553818,
  0.31854677812509186,
  0.6038273388553378,
  1.0
);

float srgbToLinear(float c) {
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}
vec3 srgbToLinear3(vec3 c) {
  return vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
}

int nearestCubeLinear(float v) {
  int best = 0;
  float bestDist = abs(v - CUBE_LINEAR[0]);
  for (int k = 1; k < 6; k++) {
    float d = abs(v - CUBE_LINEAR[k]);
    if (d < bestDist) {
      bestDist = d;
      best = k;
    }
  }
  return best;
}

int blueNoiseCubeLinear(float v, float s) {
  if (v <= CUBE_LINEAR[0]) return 0;
  if (v >= CUBE_LINEAR[5]) return 5;
  int lo = 0;
  for (int k = 0; k < 4; k++) {
    if (CUBE_LINEAR[k + 1] <= v) lo = k + 1;
  }
  float span = CUBE_LINEAR[lo + 1] - CUBE_LINEAR[lo];
  float frac = span > 0.0 ? (v - CUBE_LINEAR[lo]) / span : 0.0;
  return frac >= s ? lo + 1 : lo;
}

vec3 linearToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  float l_ = l > 0.0 ? pow(l, 1.0 / 3.0) : 0.0;
  float m_ = m > 0.0 ? pow(m, 1.0 / 3.0) : 0.0;
  float s_ = s > 0.0 ? pow(s, 1.0 / 3.0) : 0.0;
  return vec3(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  );
}

float bayerN(ivec2 p, int bits) {
  int n = 1 << bits;
  int x = ((p.x % n) + n) % n;
  int y = ((p.y % n) + n) % n;
  int v = 0;
  for (int i = 0; i < 4; i++) {
    if (i >= bits) break;
    int xb = (x >> i) & 1;
    int yb = (y >> i) & 1;
    v = (v << 2) | (((xb ^ yb) << 1) | yb);
  }
  return (float(v) + 0.5) / float(n * n) - 0.5;
}

uint pcg32(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

float hash21(ivec2 p) {
  uint h = pcg32(uint(p.x) ^ pcg32(uint(p.y)));
  return float(h >> 8u) * (1.0 / 16777216.0) - 0.5;
}

vec3 blueNoiseRgb(vec2 sp) {
  ivec2 ip = ivec2(floor(sp));
  int bx = ((ip.x % ${BLUE_NOISE_SIZE}) + ${BLUE_NOISE_SIZE}) % ${BLUE_NOISE_SIZE};
  int by = ((ip.y % ${BLUE_NOISE_SIZE}) + ${BLUE_NOISE_SIZE}) % ${BLUE_NOISE_SIZE};
  return texelFetch(uBlueNoise, ivec2(bx, by), 0).rgb;
}

float patternAt(vec2 px, vec2 sp) {
  ivec2 ip = ivec2(floor(sp));
  if (uAlgo == 1) return bayerN(ip, 1);
  if (uAlgo == 2) return bayerN(ip, 2);
  if (uAlgo == 3) return bayerN(ip, 3);
  if (uAlgo == 4) return bayerN(ip, 4);
  if (uAlgo == 6) {
    // Matches CPU 6x6 HALFTONE_LUT: hypot(mod(x - dx, 6) - 2.5, mod(y - dy, 6) - 2.5) / 3.54 - 0.5
    vec2 hc = mod(floor(sp), 6.0) - 2.5;
    return length(hc) / 3.54 - 0.5;
  }
  if (uAlgo == 7) return mod(floor(sp.y), 4.0) / 3.0 - 0.5;
  if (uAlgo == 8) return mod(floor(sp.x), 4.0) / 3.0 - 0.5;
  if (uAlgo == 9) return mod(floor(sp.x) + floor(sp.y), 4.0) / 3.0 - 0.5;
  if (uAlgo == 10) {
    // Matches CPU pixel-radius radial: mod(hypot(x - w*0.5, y - h*0.5) - shift, 6) / 6 - 0.5
    float d = length(px - uSize * 0.5) - uShift;
    return mod(d, 6.0) / 6.0 - 0.5;
  }
  if (uAlgo == 11) return hash21(ip);
  return 0.0;
}

void main() {
  vec4 src = texture(uSource, vec2(vUv.x, 1.0 - vUv.y));
  if (src.a < 0.002) {
    outColor = vec4(0.0);
    return;
  }
  vec2 px = floor(vec2(vUv.x, 1.0 - vUv.y) * uSize);
  vec2 sp = px - uDrift;

  // CPU parity: baseOffset = (phase + (0.5 - threshold)) * (128 / 255)
  float baseOffset = (uPhase + (0.5 - uThreshold)) * SPREAD_SCALE;
  bool isBlueNoise = (uAlgo == 5);
  float offset = isBlueNoise ? baseOffset : (patternAt(px, sp) * uAmount * SPREAD_SCALE + baseOffset);

  vec3 work = uLinear == 1 ? srgbToLinear3(src.rgb) : src.rgb;
  vec3 shifted = work + vec3(offset);
  vec3 bn = isBlueNoise ? blueNoiseRgb(sp) : vec3(0.0);

  if (uPaletteCount <= 0) {
    // Full-colour posterised dither ("original" palette) matching CPU 6-level sRGB cube & CUBE_LINEAR
    if (uLinear == 1) {
      if (isBlueNoise) {
        vec3 s3 = clamp(vec3(0.5) + (bn - vec3(0.5)) * uAmount, 0.0, 1.0);
        int ir = blueNoiseCubeLinear(shifted.r, s3.r);
        int ig = blueNoiseCubeLinear(shifted.g, s3.g);
        int ib = blueNoiseCubeLinear(shifted.b, s3.b);
        outColor = vec4(float(ir) * 0.2, float(ig) * 0.2, float(ib) * 0.2, src.a);
      } else {
        int ir = nearestCubeLinear(shifted.r);
        int ig = nearestCubeLinear(shifted.g);
        int ib = nearestCubeLinear(shifted.b);
        outColor = vec4(float(ir) * 0.2, float(ig) * 0.2, float(ib) * 0.2, src.a);
      }
    } else if (isBlueNoise) {
      vec3 s3 = clamp(vec3(0.5) + (bn - vec3(0.5)) * uAmount, 0.0, 1.0);
      vec3 q = clamp(floor(shifted * 5.0 + 1.0 - s3) * 0.2, 0.0, 1.0);
      outColor = vec4(q, src.a);
    } else {
      vec3 q = clamp(floor(shifted * 5.0 + 0.5) * 0.2, 0.0, 1.0);
      outColor = vec4(q, src.a);
    }
    return;
  }

  vec3 w = uLinear == 1 ? vec3(0.2126, 0.7152, 0.0722) : vec3(0.299, 0.587, 0.114);
  int bestIdx = 0;
  int secondIdx = 0;
  float bestDist = 1e30;
  float secondDist = 1e30;

  if (uColorSpace == 1) {
    // Luminance search against actual per-entry palLuma (handles unsorted palettes like pico8/c64/risograph)
    float tone = dot(shifted, w);
    for (int i = 0; i < 32; i++) {
      if (i >= uPaletteCount) break;
      float dt = tone - uPaletteSpace[i].x;
      float d = dt * dt;
      if (d < bestDist) {
        if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
        bestDist = d;
        bestIdx = i;
      } else if (isBlueNoise && d < secondDist) {
        secondDist = d;
        secondIdx = i;
      }
    }
    int chosen = bestIdx;
    if (isBlueNoise && uAmount > 0.0 && secondDist < 1e29) {
      float dl = uPaletteSpace[secondIdx].x - uPaletteSpace[bestIdx].x;
      float denom = dl * dl;
      float proj = (tone - uPaletteSpace[bestIdx].x) * dl;
      float mixAmt = denom > 0.0 ? clamp((proj / denom) * uAmount, 0.0, 1.0) : 0.0;
      if (bn.r < mixAmt) chosen = secondIdx;
    }
    outColor = vec4(uPaletteSrgb[chosen], src.a);
    return;
  }

  if (uColorSpace == 0) {
    // Luma-weighted RGB squared distance matching CPU wr/wg/wb
    for (int i = 0; i < 32; i++) {
      if (i >= uPaletteCount) break;
      vec3 diff = shifted - uPaletteSpace[i];
      float d = dot(diff * diff, w);
      if (d < bestDist) {
        if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
        bestDist = d;
        bestIdx = i;
      } else if (isBlueNoise && d < secondDist) {
        secondDist = d;
        secondIdx = i;
      }
    }
    int chosen = bestIdx;
    if (isBlueNoise && uAmount > 0.0 && secondDist < 1e29) {
      vec3 p0 = uPaletteSpace[bestIdx];
      vec3 d10 = uPaletteSpace[secondIdx] - p0;
      float denom = dot(d10 * d10, w);
      float proj = dot((shifted - p0) * d10, w);
      float mixAmt = denom > 0.0 ? clamp((proj / denom) * uAmount, 0.0, 1.0) : 0.0;
      if (bn.r < mixAmt) chosen = secondIdx;
    }
    outColor = vec4(uPaletteSrgb[chosen], src.a);
    return;
  }

  // uColorSpace == 2 (OKLab): match CPU linear vs sRGB-shifted linearisation
  vec3 lin = uLinear == 1 ? max(shifted, vec3(0.0)) : srgbToLinear3(clamp(shifted, 0.0, 1.0));
  vec3 target = linearToOklab(lin);
  for (int i = 0; i < 32; i++) {
    if (i >= uPaletteCount) break;
    vec3 diff = target - uPaletteSpace[i];
    float d = dot(diff, diff);
    if (d < bestDist) {
      if (isBlueNoise) { secondDist = bestDist; secondIdx = bestIdx; }
      bestDist = d;
      bestIdx = i;
    } else if (isBlueNoise && d < secondDist) {
      secondDist = d;
      secondIdx = i;
    }
  }
  int chosen = bestIdx;
  if (isBlueNoise && uAmount > 0.0 && secondDist < 1e29) {
    vec3 p0 = uPaletteSpace[bestIdx];
    vec3 d10 = uPaletteSpace[secondIdx] - p0;
    float denom = dot(d10, d10);
    float proj = dot(target - p0, d10);
    float mixAmt = denom > 0.0 ? clamp((proj / denom) * uAmount, 0.0, 1.0) : 0.0;
    if (bn.r < mixAmt) chosen = secondIdx;
  }
  outColor = vec4(uPaletteSrgb[chosen], src.a);
}`;

function srgbToLin(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));
  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

/** @internal Packed uniforms shared between the live WebGL2 renderer and parity tests. */
export interface StudioGpuDitherUniforms {
  algoId: number;
  colorSpace: number;
  linear: number;
  amount: number;
  threshold: number;
  driftX: number;
  driftY: number;
  shift: number;
  phase: number;
  paletteCount: number;
  paletteSrgb: Float32Array;
  paletteSpace: Float32Array;
}

/** @internal Builds the exact uniform values consumed by `STUDIO_DITHER_GPU_FRAG`. */
export function buildStudioGpuDitherUniforms(
  settings: StudioSettings['dither'],
  time: number,
  srgbBuf = new Float32Array(32 * 3),
  spaceBuf = new Float32Array(32 * 3),
): StudioGpuDitherUniforms {
  const algoId = GPU_ALGO_IDS[settings.algorithm] ?? 0;
  const rawPalette =
    settings.palette === 'custom'
      ? settings.colors
      : STUDIO_PALETTES[settings.palette] ?? STUDIO_PALETTES.mono;
  const count = Math.min(32, rawPalette.length);
  const cs = settings.colorSpace === 'oklab' ? 2 : settings.colorSpace === 'luminance' ? 1 : 0;
  const linear = settings.linear ? 1 : 0;
  const wr = linear ? 0.2126 : 0.299;
  const wg = linear ? 0.7152 : 0.587;
  const wb = linear ? 0.0722 : 0.114;

  for (let i = 0; i < count; i++) {
    const [r, g, b] = rgb(rawPalette[i]);
    srgbBuf[i * 3] = r / 255;
    srgbBuf[i * 3 + 1] = g / 255;
    srgbBuf[i * 3 + 2] = b / 255;
    if (cs === 2) {
      const [L, A, B] = linToOklab(srgbToLin(r), srgbToLin(g), srgbToLin(b));
      spaceBuf[i * 3] = L;
      spaceBuf[i * 3 + 1] = A;
      spaceBuf[i * 3 + 2] = B;
    } else {
      const pr = linear ? srgbToLin(r) : r / 255;
      const pg = linear ? srgbToLin(g) : g / 255;
      const pb = linear ? srgbToLin(b) : b / 255;
      if (cs === 1) {
        spaceBuf[i * 3] = pr * wr + pg * wg + pb * wb;
        spaceBuf[i * 3 + 1] = 0;
        spaceBuf[i * 3 + 2] = 0;
      } else {
        spaceBuf[i * 3] = pr;
        spaceBuf[i * 3 + 1] = pg;
        spaceBuf[i * 3 + 2] = pb;
      }
    }
  }

  const shift = settings.motion === 'drift' ? time * (settings.speed ?? 1) * 3 : 0;
  const rad = ((settings.direction ?? 45) * Math.PI) / 180;
  const driftX = Math.round(Math.cos(rad) * shift);
  const driftY = Math.round(Math.sin(rad) * shift);
  const phase = settings.motion === 'shimmer' ? Math.sin(time * (settings.speed ?? 1) * 2) * 0.15 : 0;

  return {
    algoId,
    colorSpace: cs,
    linear,
    amount: settings.amount,
    threshold: settings.threshold,
    driftX,
    driftY,
    shift,
    phase,
    paletteCount: count,
    paletteSrgb: srgbBuf,
    paletteSpace: spaceBuf,
  };
}

export type StudioGpuDitherSource =
  | HTMLCanvasElement
  | OffscreenCanvas
  | Uint8ClampedArray
  | Uint8Array;

export interface StudioGpuDither {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  render(
    source: StudioGpuDitherSource,
    cols: number,
    rows: number,
    settings: StudioSettings['dither'],
    time: number,
  ): boolean;
  destroy(): void;
}

/**
 * WebGL2 60fps ordered/blue-noise/halftone dither accelerator for Studio live video & interactive scrubbing.
 * Matches CPU `ditherPixels()` across linear-light, sRGB, luminance, and perceptual OKLab modes directly in GLSL.
 * Supports both DOM canvases and Worker `OffscreenCanvas`. Returns `null` when WebGL2 is unavailable.
 */
export function createStudioGpuDither(): StudioGpuDither | null {
  const canvas: HTMLCanvasElement | OffscreenCanvas | null =
    typeof document !== 'undefined'
      ? document.createElement('canvas')
      : typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1)
        : null;
  if (!canvas) return null;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  }) as WebGL2RenderingContext | null;
  if (!gl || typeof gl.createShader !== 'function') return null;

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
  const fs = compile(gl.FRAGMENT_SHADER, STUDIO_DITHER_GPU_FRAG);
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
  const srcTex = gl.createTexture();
  const bnTex = gl.createTexture();
  if (!vao || !srcTex || !bnTex) {
    gl.deleteProgram(prog);
    return null;
  }

  // Upload 128x128 GPU-baked Void-and-Cluster + Radial FFT 3-channel RGB Blue Noise at full float32 precision
  // (RGBA32F with NEAREST filtering is core WebGL2 with zero extension requirement and preserves all 14 bits of rank precision).
  const bnFloats = new Float32Array(BLUE_NOISE_SIZE * BLUE_NOISE_SIZE * 4);
  const rgbTmp: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < BLUE_NOISE_SIZE; y++) {
    for (let x = 0; x < BLUE_NOISE_SIZE; x++) {
      blueNoiseRgbAt(x, y, rgbTmp);
      const o = (y * BLUE_NOISE_SIZE + x) * 4;
      bnFloats[o] = rgbTmp[0];
      bnFloats[o + 1] = rgbTmp[1];
      bnFloats[o + 2] = rgbTmp[2];
      bnFloats[o + 3] = 1;
    }
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, bnTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, 0, gl.RGBA, gl.FLOAT, bnFloats);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const loc = {
    source: gl.getUniformLocation(prog, 'uSource'),
    blueNoise: gl.getUniformLocation(prog, 'uBlueNoise'),
    size: gl.getUniformLocation(prog, 'uSize'),
    algo: gl.getUniformLocation(prog, 'uAlgo'),
    colorSpace: gl.getUniformLocation(prog, 'uColorSpace'),
    linear: gl.getUniformLocation(prog, 'uLinear'),
    amount: gl.getUniformLocation(prog, 'uAmount'),
    threshold: gl.getUniformLocation(prog, 'uThreshold'),
    drift: gl.getUniformLocation(prog, 'uDrift'),
    shift: gl.getUniformLocation(prog, 'uShift'),
    phase: gl.getUniformLocation(prog, 'uPhase'),
    paletteCount: gl.getUniformLocation(prog, 'uPaletteCount'),
    paletteSrgb: gl.getUniformLocation(prog, 'uPaletteSrgb'),
    paletteSpace: gl.getUniformLocation(prog, 'uPaletteSpace'),
  };

  const srgbBuf = new Float32Array(32 * 3);
  const spaceBuf = new Float32Array(32 * 3);

  return {
    canvas,
    render(source, cols, rows, settings, time) {
      if (!isGpuDitherAlgorithm(settings.algorithm) || gl.isContextLost()) return false;
      if (canvas.width !== cols || canvas.height !== rows) {
        canvas.width = cols;
        canvas.height = rows;
      }

      const u = buildStudioGpuDitherUniforms(settings, time, srgbBuf, spaceBuf);

      gl.viewport(0, 0, cols, rows);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (source instanceof Uint8ClampedArray || source instanceof Uint8Array) {
        const bytes = source instanceof Uint8ClampedArray
          ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
          : source;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bnTex);

      gl.uniform1i(loc.source, 0);
      gl.uniform1i(loc.blueNoise, 1);
      gl.uniform2f(loc.size, cols, rows);
      gl.uniform1i(loc.algo, u.algoId);
      gl.uniform1i(loc.colorSpace, u.colorSpace);
      gl.uniform1i(loc.linear, u.linear);
      gl.uniform1f(loc.amount, u.amount);
      gl.uniform1f(loc.threshold, u.threshold);
      gl.uniform2f(loc.drift, u.driftX, u.driftY);
      gl.uniform1f(loc.shift, u.shift);
      gl.uniform1f(loc.phase, u.phase);
      gl.uniform1i(loc.paletteCount, u.paletteCount);
      if (u.paletteCount > 0) {
        gl.uniform3fv(loc.paletteSrgb, u.paletteSrgb);
        gl.uniform3fv(loc.paletteSpace, u.paletteSpace);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    destroy() {
      gl.deleteTexture(srcTex);
      gl.deleteTexture(bnTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
