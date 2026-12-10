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

const FRAG = `#version 300 es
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
uniform vec2 uDrift;
uniform float uShimmer;
uniform int uPaletteCount;
uniform vec3 uPaletteSrgb[32];
uniform vec3 uPaletteSpace[32];

float srgbToLinear(float c) {
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}
vec3 srgbToLinear3(vec3 c) {
  return vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
}

vec3 linearToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  float l_ = pow(max(0.0, l), 1.0 / 3.0);
  float m_ = pow(max(0.0, m), 1.0 / 3.0);
  float s_ = pow(max(0.0, s), 1.0 / 3.0);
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

float hash21(vec2 p) {
  float h = sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123;
  return fract(h) - 0.5;
}

vec3 blueNoise3(vec2 px) {
  vec2 sp = px + uDrift;
  vec2 bnUv = (mod(floor(sp), ${BLUE_NOISE_SIZE}.0) + 0.5) / ${BLUE_NOISE_SIZE}.0;
  vec3 bn = texture(uBlueNoise, bnUv).rgb - 0.5;
  if (uShimmer > 0.0) {
    bn = fract(bn + 0.5 + uShimmer) - 0.5;
  }
  return bn;
}

float thresholdAt(vec2 px) {
  vec2 sp = px + uDrift;
  ivec2 ip = ivec2(floor(sp));
  if (uAlgo == 1) return bayerN(ip, 1);
  if (uAlgo == 2) return bayerN(ip, 2);
  if (uAlgo == 3) return bayerN(ip, 3);
  if (uAlgo == 4) return bayerN(ip, 4);
  if (uAlgo == 5) {
    vec2 bnUv = (mod(floor(sp), ${BLUE_NOISE_SIZE}.0) + 0.5) / ${BLUE_NOISE_SIZE}.0;
    return texture(uBlueNoise, bnUv).r - 0.5;
  }
  if (uAlgo == 6) {
    vec2 cell = mod(sp, 4.0) / 4.0 - 0.5;
    return clamp(length(cell) * 1.41421356, 0.0, 1.0) - 0.5;
  }
  if (uAlgo == 7) return fract(sp.y / 4.0) - 0.5;
  if (uAlgo == 8) return fract(sp.x / 4.0) - 0.5;
  if (uAlgo == 9) return fract((sp.x + sp.y) / 6.0) - 0.5;
  if (uAlgo == 10) {
    vec2 d = (px - uSize * 0.5) / max(1.0, min(uSize.x, uSize.y));
    return fract(length(d) * 18.0 + uDrift.x * 0.05) - 0.5;
  }
  return hash21(floor(sp) + uShimmer * 17.0);
}

void main() {
  vec4 src = texture(uSource, vec2(vUv.x, 1.0 - vUv.y));
  if (src.a < 0.004) {
    outColor = vec4(0.0);
    return;
  }
  vec2 px = floor(vec2(vUv.x, 1.0 - vUv.y) * uSize);
  float th = thresholdAt(px);
  if (uShimmer > 0.0 && uAlgo != 11) {
    th = fract(th + 0.5 + uShimmer) - 0.5;
  }
  float bias = (uThreshold - 0.5) * 0.65;
  float spread = th * uAmount * 0.32;

  if (uPaletteCount <= 0) {
    // Full-colour posterised dither ("original" palette) with 3-channel decorrelated 128x128 blue noise
    vec3 c = uLinear == 1 ? srgbToLinear3(src.rgb) : src.rgb;
    vec3 sp3 = uAlgo == 5 ? blueNoise3(px) * uAmount * 0.32 : vec3(spread);
    vec3 q = clamp(floor((c + sp3 + bias) * 5.0 + 0.5) / 5.0, 0.0, 1.0);
    if (uLinear == 1) {
      q = pow(q, vec3(1.0 / 2.2));
    }
    outColor = vec4(q, src.a);
    return;
  }

  vec3 work = (uLinear == 1 || uColorSpace == 2) ? srgbToLinear3(src.rgb) : src.rgb;
  vec3 shifted = clamp(work + vec3(spread + bias), 0.0, 1.0);

  if (uColorSpace == 1) {
    // Luminance ramp mapping
    float lum = dot(shifted, vec3(0.2126, 0.7152, 0.0722));
    int idx = clamp(int(floor(lum * float(uPaletteCount - 1) + 0.5)), 0, uPaletteCount - 1);
    outColor = vec4(uPaletteSrgb[idx], src.a);
    return;
  }

  vec3 target = uColorSpace == 2 ? linearToOklab(shifted) : shifted;
  int bestIdx = 0;
  float bestDist = 1e9;
  for (int i = 0; i < 32; i++) {
    if (i >= uPaletteCount) break;
    vec3 diff = target - uPaletteSpace[i];
    float d = dot(diff, diff);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  outColor = vec4(uPaletteSrgb[bestIdx], src.a);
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

export interface StudioGpuDither {
  readonly canvas: HTMLCanvasElement;
  render(
    sourceCanvas: HTMLCanvasElement,
    cols: number,
    rows: number,
    settings: StudioSettings['dither'],
    time: number,
  ): boolean;
  destroy(): void;
}

/**
 * WebGL2 60fps ordered/blue-noise/halftone dither accelerator for Studio live video & interactive scrubbing.
 * Supports linear-light γ 2.2 and perceptual OKLab palette matching directly in GLSL.
 * Returns `null` when WebGL2 is unavailable (e.g., headless Node or software environments).
 */
export function createStudioGpuDither(): StudioGpuDither | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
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
  const srcTex = gl.createTexture();
  const bnTex = gl.createTexture();
  if (!vao || !srcTex || !bnTex) {
    gl.deleteProgram(prog);
    return null;
  }

  // Upload 128x128 GPU-baked Void-and-Cluster + Radial FFT 3-channel decorrelated RGB Blue Noise texture once
  const bnBytes = new Uint8Array(BLUE_NOISE_SIZE * BLUE_NOISE_SIZE * 3);
  const rgbTmp: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < BLUE_NOISE_SIZE; y++) {
    for (let x = 0; x < BLUE_NOISE_SIZE; x++) {
      blueNoiseRgbAt(x, y, rgbTmp);
      const o = (y * BLUE_NOISE_SIZE + x) * 3;
      bnBytes[o] = Math.min(255, Math.round(rgbTmp[0] * 255));
      bnBytes[o + 1] = Math.min(255, Math.round(rgbTmp[1] * 255));
      bnBytes[o + 2] = Math.min(255, Math.round(rgbTmp[2] * 255));
    }
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, bnTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, 0, gl.RGB, gl.UNSIGNED_BYTE, bnBytes);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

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
    shimmer: gl.getUniformLocation(prog, 'uShimmer'),
    paletteCount: gl.getUniformLocation(prog, 'uPaletteCount'),
    paletteSrgb: gl.getUniformLocation(prog, 'uPaletteSrgb'),
    paletteSpace: gl.getUniformLocation(prog, 'uPaletteSpace'),
  };

  const srgbBuf = new Float32Array(32 * 3);
  const spaceBuf = new Float32Array(32 * 3);

  return {
    canvas,
    render(sourceCanvas, cols, rows, settings, time) {
      const algoId = GPU_ALGO_IDS[settings.algorithm];
      if (!algoId || gl.isContextLost()) return false;
      if (canvas.width !== cols || canvas.height !== rows) {
        canvas.width = cols;
        canvas.height = rows;
      }

      const rawPalette =
        settings.palette === 'custom'
          ? settings.colors
          : STUDIO_PALETTES[settings.palette] ?? [];
      const count = Math.min(32, rawPalette.length);
      const cs = settings.colorSpace === 'oklab' ? 2 : settings.colorSpace === 'luminance' ? 1 : 0;
      const linear = settings.linear ? 1 : 0;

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
        } else if (linear) {
          spaceBuf[i * 3] = srgbToLin(r);
          spaceBuf[i * 3 + 1] = srgbToLin(g);
          spaceBuf[i * 3 + 2] = srgbToLin(b);
        } else {
          spaceBuf[i * 3] = r / 255;
          spaceBuf[i * 3 + 1] = g / 255;
          spaceBuf[i * 3 + 2] = b / 255;
        }
      }

      let driftX = 0;
      let driftY = 0;
      let shimmer = 0;
      if (settings.motion === 'drift') {
        const rad = ((settings.direction ?? 45) * Math.PI) / 180;
        const dist = time * (settings.speed ?? 1) * 16;
        driftX = Math.cos(rad) * dist;
        driftY = Math.sin(rad) * dist;
      } else if (settings.motion === 'shimmer') {
        shimmer = (time * (settings.speed ?? 1) * 0.65) % 1;
      }

      gl.viewport(0, 0, cols, rows);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bnTex);

      gl.uniform1i(loc.source, 0);
      gl.uniform1i(loc.blueNoise, 1);
      gl.uniform2f(loc.size, cols, rows);
      gl.uniform1i(loc.algo, algoId);
      gl.uniform1i(loc.colorSpace, cs);
      gl.uniform1i(loc.linear, linear);
      gl.uniform1f(loc.amount, settings.amount);
      gl.uniform1f(loc.threshold, settings.threshold);
      gl.uniform2f(loc.drift, driftX, driftY);
      gl.uniform1f(loc.shimmer, shimmer);
      gl.uniform1i(loc.paletteCount, count);
      if (count > 0) {
        gl.uniform3fv(loc.paletteSrgb, srgbBuf);
        gl.uniform3fv(loc.paletteSpace, spaceBuf);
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
