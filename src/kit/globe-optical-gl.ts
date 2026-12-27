/**
 * Zero-dependency, native 2× Retina WebGL2 3D Optical Sphere Renderer for `globe()`.
 *
 * Renders the 4 physically-based luxury optical finishes directly from the 1080×540 Natural Earth
 * 1:50m atlas + a precomputed Gaussian-beveled continent heightfield in a single GPU pass (< 0.4ms):
 *   - `'mercury'` : Liquid Mercury Chrome (dual studio softboxes, dark chrome horizon seam, micro-etched stipple, anodized copper selected country)
 *   - `'prism'`   : Prismatic Optical Crystal (3-tap Cauchy spectral refraction, bevel & wave caustics, ruby-amber selected crystal)
 *   - `'foil'`    : 24K Brushed Gold Foil (micro-anisotropic Ward brushed bullion gold over matte obsidian cotton, rose-copper selected country)
 *   - `'silk'`    : Kinetic Woven Satin Silk (3D contour-aligned satin weave, dual-lobe Kajiya-Kay sheen, mother-of-pearl iridescence)
 *
 * Perspective camera (`CAM_D = 3.6`, `PERSP_NORM`, `HORIZON_VZ`), Earth rotation (`centre`, `tilt`),
 * wave-slope physics (`WAVE_DISP = 0.125`), and `1080×540` UV layout match `globe.ts` pixel-for-pixel.
 */

import { GLOBE_ATLAS_HEIGHT, GLOBE_ATLAS_WIDTH, globeAtlasGrid } from './globe-atlas';
import { createBeveledGlyphAtlasTexture, type GlyphAtlasResult } from './wave2-gl';

export type GlobeOpticalMode = 'mercury' | 'prism' | 'foil' | 'silk';

/** 36-step architectural monospace glyph ramp for 3D beveled optical globe typography. */
const OPTICAL_GLYPH_RAMP: readonly string[] = Array.from(' .·,:;i!|/()[]{}?+-=cvxzJCLQ0OXMW#%@');

export interface GlobeOpticalRipple {
  ox: number;
  oy: number;
  oz: number;
  front: number;
  invW: number;
  decay: number;
}

export interface GlobeOpticalParams {
  mode: GlobeOpticalMode;
  width: number;
  height: number;
  px: number;
  cx: number;
  cy: number;
  R: number;
  centre: number;
  tilt: number;
  dialReserve: number;
  backside: number;
  graticule: number;
  darkSurface: boolean;
  inkRgb: [number, number, number];
  accentRgb: [number, number, number];
  selectedCountryId: number;
  countryOrigin: [number, number, number] | null;
  countryFloodCos: number;
  ripples: readonly GlobeOpticalRipple[];
  hover: { ox: number; oy: number; oz: number; strength: number } | null;
  now: number;
}

export interface GlobeOpticalGl {
  readonly canvas: HTMLCanvasElement;
  render(params: GlobeOpticalParams): boolean;
  hide(): void;
  destroy(): void;
}

const RAD = Math.PI / 180;
const MAX_RIPPLES = 6;

const MODE_INDEX: Record<GlobeOpticalMode, number> = {
  mercury: 0,
  prism: 1,
  foil: 2,
  silk: 3,
};

let cachedRelief: Uint8Array | null = null;

/**
 * Computes once (~3ms) and caches a smooth Gaussian-beveled 1080×540 continent heightfield from
 * `globeAtlasGrid()`: binary land mask -> 2-pass separable `[1, 4, 6, 4, 1] / 16` horizontal
 * (wrapping X seamlessly across ±180°) & vertical blur so every coastline carries a silky
 * 2-texel anti-aliased sculptural bevel slope with zero staircase artifacts.
 */
function getBeveledReliefGrid(): Uint8Array {
  if (cachedRelief) return cachedRelief;
  const atlas = globeAtlasGrid();
  const W = GLOBE_ATLAS_WIDTH;
  const H = GLOBE_ATLAS_HEIGHT;
  const N = W * H;

  const bufA = new Float32Array(N);
  const bufB = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    bufA[i] = atlas[i] !== 0 ? 1 : 0;
  }

  // Two separable passes of [1, 4, 6, 4, 1] / 16 (variance = 2.0 texels^2)
  for (let pass = 0; pass < 2; pass++) {
    // Horizontal pass (seamless longitude wrap in X)
    for (let y = 0; y < H; y++) {
      const row = y * W;
      bufB[row] =
        (bufA[row + W - 2] + 4 * bufA[row + W - 1] + 6 * bufA[row] + 4 * bufA[row + 1] + bufA[row + 2]) * 0.0625;
      bufB[row + 1] =
        (bufA[row + W - 1] + 4 * bufA[row] + 6 * bufA[row + 1] + 4 * bufA[row + 2] + bufA[row + 3]) * 0.0625;
      for (let x = 2; x < W - 2; x++) {
        const i = row + x;
        bufB[i] = (bufA[i - 2] + 4 * bufA[i - 1] + 6 * bufA[i] + 4 * bufA[i + 1] + bufA[i + 2]) * 0.0625;
      }
      bufB[row + W - 2] =
        (bufA[row + W - 4] + 4 * bufA[row + W - 3] + 6 * bufA[row + W - 2] + 4 * bufA[row + W - 1] + bufA[row]) * 0.0625;
      bufB[row + W - 1] =
        (bufA[row + W - 3] + 4 * bufA[row + W - 2] + 6 * bufA[row + W - 1] + 4 * bufA[row] + bufA[row + 1]) * 0.0625;
    }

    // Vertical pass (clamped at poles)
    const rowLast = (H - 1) * W;
    const rowLast1 = (H - 2) * W;
    const rowLast2 = (H - 3) * W;
    const rowLast3 = (H - 4) * W;
    for (let x = 0; x < W; x++) {
      bufA[x] = (bufB[x] + 4 * bufB[x] + 6 * bufB[x] + 4 * bufB[W + x] + bufB[2 * W + x]) * 0.0625;
      bufA[W + x] = (bufB[x] + 4 * bufB[x] + 6 * bufB[W + x] + 4 * bufB[2 * W + x] + bufB[3 * W + x]) * 0.0625;
      bufA[rowLast1 + x] =
        (bufB[rowLast3 + x] + 4 * bufB[rowLast2 + x] + 6 * bufB[rowLast1 + x] + 4 * bufB[rowLast + x] + bufB[rowLast + x]) * 0.0625;
      bufA[rowLast + x] =
        (bufB[rowLast2 + x] + 4 * bufB[rowLast1 + x] + 6 * bufB[rowLast + x] + 4 * bufB[rowLast + x] + bufB[rowLast + x]) * 0.0625;
    }
    for (let y = 2; y < H - 2; y++) {
      const r0 = (y - 2) * W;
      const r1 = (y - 1) * W;
      const r2 = y * W;
      const r3 = (y + 1) * W;
      const r4 = (y + 2) * W;
      for (let x = 0; x < W; x++) {
        bufA[r2 + x] = (bufB[r0 + x] + 4 * bufB[r1 + x] + 6 * bufB[r2 + x] + 4 * bufB[r3 + x] + bufB[r4 + x]) * 0.0625;
      }
    }
  }

  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const v = Math.round(bufA[i] * 255);
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  cachedRelief = out;
  return out;
}

const VERT_SRC = `#version 300 es
precision highp float;
void main() {
  // Single full-screen oversized triangle (zero VBO required)
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uAtlas;
uniform sampler2D uRelief;
uniform sampler2D uGlyphAtlas;
uniform float uGlyphCount;

uniform int uMode;
uniform vec2 uResolution;
uniform float uPx;
uniform vec3 uCenterR;        // (cx, cy, R) in physical canvas px (y = 0 at top)
uniform vec4 uRot;            // (cosC, sinC, ct, st)
uniform float uDialReserve;
uniform float uBackside;
uniform float uGraticule;
uniform float uDarkSurface;
uniform vec3 uInkRgb;
uniform vec3 uAccentRgb;
uniform int uSelectedCountryId;
uniform vec4 uCountryOrigin;  // (ox, oy, oz, hasOrigin)
uniform float uCountryFloodCos;
uniform int uRipCount;
uniform vec4 uRipOrigin[6];   // (ox, oy, oz, maxCos)
uniform vec4 uRipParams[6];   // (front, invW, decay, minCos)
uniform vec4 uHover;          // (ox, oy, oz, strength)
uniform float uTime;

out vec4 fragColor;

const float PI = 3.1415926535897932;
const float HALF_PI = 1.5707963267948966;
const float INV_PI = 0.3183098861837907;
const float INV_TWO_PI = 0.15915494309189535;
const float RAD_TO_DEG = 57.29577951308232;

// Exact camera & wave physics constants matching globe.ts
const float CAM_D = 3.6;
const float PERSP_NORM = 3.458323293158117; // sqrt(CAM_D^2 - 1)
const float INV_PERSP_NORM = 0.2891574746368953;
const float HORIZON_VZ = 0.2777777777777778; // 1 / CAM_D
const float INV_FRONT_SPAN = 1.3846153846153846; // 1 / (1 - HORIZON_VZ)
const float WAVE_DISP = 0.125;

const vec2 ATLAS_SIZE = vec2(1080.0, 540.0);
const vec2 INV_ATLAS_SIZE = vec2(1.0 / 1080.0, 1.0 / 540.0);

// ACES Filmic tone mapper (smooth luminous highlights, zero blown-out white blobs)
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 toSrgb(vec3 hdr) {
  return pow(aces(max(hdr, vec3(0.0))), vec3(1.0 / 2.2));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 viewToEarth(vec3 v) {
  float wy = v.y * uRot.z + v.z * uRot.w;
  float wz = -v.y * uRot.w + v.z * uRot.z;
  return vec3(
    v.x * uRot.x + wz * uRot.y,
    wy,
    -v.x * uRot.y + wz * uRot.x
  );
}

vec3 earthToView(vec3 e) {
  float wx = e.x * uRot.x - e.z * uRot.y;
  float wz = e.x * uRot.y + e.z * uRot.x;
  return vec3(
    wx,
    e.y * uRot.z - wz * uRot.w,
    e.y * uRot.w + wz * uRot.z
  );
}

vec2 earthToUv(vec3 p) {
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = (abs(p.x) + abs(p.z)) > 1e-6 ? atan(p.x, p.z) : 0.0;
  return vec2(
    fract(0.5 + lon * INV_TWO_PI),
    clamp(0.5 - lat * INV_PI, 0.0, 1.0)
  );
}

// Keep normal-mapped grazing bevels strictly in the front-facing view hemisphere (zero black limb artifacts / TIR)
vec3 safeFrontNormal(vec3 N, vec3 V) {
  float ndv = dot(N, V);
  if (ndv < 0.045) {
    return normalize(N + V * (0.045 - ndv));
  }
  return N;
}

// Exact 3-part elastic impact shockwave + analytical dWave/dTheta normal perturbation matching globe.ts
void evaluateWaveWithSlope(vec3 p, out float outWave, out vec3 outDn) {
  float wave = 0.0;
  vec3 dn = vec3(0.0);

  for (int i = 0; i < 6; i++) {
    if (i >= uRipCount) break;
    vec4 orig = uRipOrigin[i];
    vec4 rp = uRipParams[i];
    float cosT = dot(p, orig.xyz);
    if (cosT < rp.w || cosT > orig.w) continue;
    float c = clamp(cosT, -1.0, 1.0);
    float theta = acos(c);
    float u = (theta - rp.x) * rp.y;

    float g1 = exp(-0.5 * u * u);
    float u2 = (u + 1.65) * 1.1111111;
    float g2 = -0.58 * exp(-0.5 * u2 * u2);
    float u3 = (u + 3.20) * 0.952381;
    float g3 = 0.30 * exp(-0.5 * u3 * u3);

    float dec = rp.z;
    wave += (g1 + g2 + g3) * dec;

    float d1 = -u * g1;
    float d2 = -(u2 * 1.1111111) * g2;
    float d3 = -(u3 * 0.952381) * g3;
    // Smoothly taper slope at theta -> 0 so the impact center is a silky curved basin/dome (zero cone pinch)
    float originSmooth = smoothstep(0.0, 0.048, theta);
    float dWaveDTheta = (d1 + d2 + d3) * rp.y * dec * originSmooth;
    float sinSq = 1.0 - c * c;
    if (sinSq > 1e-8) {
      float sc = (WAVE_DISP * dWaveDTheta) * inversesqrt(sinSq);
      dn -= sc * (p * c - orig.xyz);
    }
  }

  if (uHover.w > 0.01) {
    float cosH = dot(p, uHover.xyz);
    if (cosH > 0.96) {
      float cH = min(1.0, cosH);
      float thetaH = acos(cH);
      const float INV_SIG2 = 110.80332409972299; // 1 / (0.095^2)
      float hFall = exp(-0.5 * thetaH * thetaH * INV_SIG2) * uHover.w * 0.32;
      wave += hFall;
      float sinSqH = 1.0 - cH * cH;
      if (sinSqH > 1e-8) {
        float dhH = -WAVE_DISP * thetaH * INV_SIG2 * hFall;
        float scH = dhH * inversesqrt(sinSqH);
        dn -= scH * (p * cH - uHover.xyz);
      }
    }
  }

  outWave = clamp(wave, -0.75, 1.35);
  outDn = dn;
}

// Anti-aliased sub-texel country match (eliminates stair-stepped inland borders AND silver coastline fringes)
float sampleSelectedMask(vec2 uv, float relief) {
  if (uSelectedCountryId <= 0) return 0.0;
  vec2 fp = uv * ATLAS_SIZE - 0.5;
  vec2 f = fract(fp);
  vec2 base = (floor(fp) + 0.5) * INV_ATLAS_SIZE;
  vec2 d = INV_ATLAS_SIZE;

  int c00 = int(floor(texture(uAtlas, base).r * 255.0 + 0.5));
  int c10 = int(floor(texture(uAtlas, base + vec2(d.x, 0.0)).r * 255.0 + 0.5));
  int c01 = int(floor(texture(uAtlas, base + vec2(0.0, d.y)).r * 255.0 + 0.5));
  int c11 = int(floor(texture(uAtlas, base + d).r * 255.0 + 0.5));

  float w00 = (1.0 - f.x) * (1.0 - f.y);
  float w10 = f.x * (1.0 - f.y);
  float w01 = (1.0 - f.x) * f.y;
  float w11 = f.x * f.y;

  float s00 = c00 == uSelectedCountryId ? 1.0 : 0.0;
  float s10 = c10 == uSelectedCountryId ? 1.0 : 0.0;
  float s01 = c01 == uSelectedCountryId ? 1.0 : 0.0;
  float s11 = c11 == uSelectedCountryId ? 1.0 : 0.0;

  float l00 = c00 != 0 ? 1.0 : 0.0;
  float l10 = c10 != 0 ? 1.0 : 0.0;
  float l01 = c01 != 0 ? 1.0 : 0.0;
  float l11 = c11 != 0 ? 1.0 : 0.0;

  float selW = s00 * w00 + s10 * w10 + s01 * w01 + s11 * w11;
  float landW = l00 * w00 + l10 * w10 + l01 * w01 + l11 * w11;

  if (landW > 0.001) {
    // Normalize by land coverage so outer coastline bevels inherit 100% of their country's color
    return smoothstep(0.18, 0.82, selW / landW);
  }

  // Outer 2-texel bevel tail outside the hard 2x2 land footprint: probe cardinal neighbors
  if (relief > 0.05) {
    vec2 step2 = d * 1.6;
    int nL = int(floor(texture(uAtlas, uv - vec2(step2.x, 0.0)).r * 255.0 + 0.5));
    int nR = int(floor(texture(uAtlas, uv + vec2(step2.x, 0.0)).r * 255.0 + 0.5));
    int nU = int(floor(texture(uAtlas, uv - vec2(0.0, step2.y)).r * 255.0 + 0.5));
    int nD = int(floor(texture(uAtlas, uv + vec2(0.0, step2.y)).r * 255.0 + 0.5));
    float sN = float(nL == uSelectedCountryId) + float(nR == uSelectedCountryId)
             + float(nU == uSelectedCountryId) + float(nD == uSelectedCountryId);
    float lN = float(nL != 0) + float(nR != 0) + float(nU != 0) + float(nD != 0);
    if (lN > 0.5) return smoothstep(0.2, 0.8, sN / lN);
  }
  return 0.0;
}

// Architectural studio chrome HDR environment reflection (deep floor + razor dark horizon band + curved softboxes)
vec3 envChrome(vec3 R, float lightMode) {
  float ry = R.y;

  // Deep obsidian studio floor below the horizon (creates real liquid metal contrast, never grey plastic)
  vec3 floorCol = mix(vec3(0.010, 0.012, 0.017), vec3(0.030, 0.033, 0.042), smoothstep(-0.92, -0.10, ry));

  // Cool titanium-blue studio cyclorama sky above the horizon
  vec3 skyHorizon = vec3(0.26, 0.30, 0.37);
  vec3 skyZenith  = vec3(0.075, 0.095, 0.145);
  vec3 skyCol = mix(skyHorizon, skyZenith, smoothstep(0.04, 0.86, ry));

  // Crisp studio horizon blend
  vec3 col = mix(floorCol, skyCol, smoothstep(-0.07, 0.05, ry));

  // Signature dark chrome horizon reflection band around R.y = -0.045 (what separates real liquid chrome from grey plastic!)
  float darkSeam = exp(-pow((ry + 0.048) / 0.046, 2.0));
  col *= (1.0 - 0.84 * darkSeam);

  // Subtle razor-thin horizon edge gleam just above the dark seam
  float horzGleam = exp(-pow((ry - 0.028) / 0.032, 2.0)) * (0.40 + 0.60 * smoothstep(0.0, 0.85, abs(R.x)));
  col += vec3(0.60, 0.66, 0.76) * horzGleam * 0.42;

  // Primary sleek curved overhead studio softbox strip (upper-right arc — never a harsh white blob over center!)
  float band1U = R.x - 0.20 * R.z - 0.24 * ry;
  float strip1 = smoothstep(0.24, 0.76, ry) * smoothstep(0.95, 0.58, ry)
               * smoothstep(0.64, 0.14, abs(band1U - 0.10));
  col += vec3(1.52, 1.56, 1.66) * strip1 * 1.12;

  // Secondary cool titanium overhead rim strip (upper-left studio reflector)
  float strip2Dot = dot(R, normalize(vec3(-0.74, 0.44, 0.51)));
  float strip2 = smoothstep(0.66, 0.96, strip2Dot);
  col += vec3(1.16, 1.26, 1.46) * strip2 * 0.92;

  // Subtle lower-right architectural bounce card so southern-hemisphere bevels stay sculpted without clipping white
  float bounceDot = dot(R, normalize(vec3(0.66, -0.36, 0.66)));
  float bounce = smoothstep(0.54, 0.95, bounceDot);
  col += vec3(0.28, 0.32, 0.40) * bounce * 0.50;

  // On light surfaces, gently deepen mid-floor reflections so chrome pops crisply off alabaster paper
  col *= mix(1.0, 0.94, lightMode);
  return col;
}

// Microfacet GGX specular lobe
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float NdotH = max(0.0, dot(N, H));
  float NdotV = max(0.001, dot(N, V));
  float NdotL = max(0.0, dot(N, L));
  float a = rough * rough;
  float a2 = a * a;
  float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.0001, PI * d * d);
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float gv = NdotV / (NdotV * (1.0 - k) + k);
  float gl = NdotL / (NdotL * (1.0 - k) + k);
  return (D * gv * gl) / max(0.02, 4.0 * NdotV * NdotL + 0.06);
}

// Anisotropic Ward-inspired brushed specular (for 24K Gold Foil)
float anisoSpec(vec3 N, vec3 T, vec3 B, vec3 V, vec3 L, float ax, float ay) {
  float NdotL = max(0.0, dot(N, L));
  float NdotV = max(0.001, dot(N, V));
  if (NdotL <= 0.0001) return 0.0;
  vec3 H = normalize(V + L);
  float NdotH = max(0.001, dot(N, H));
  float TdotH = dot(T, H);
  float BdotH = dot(B, H);
  float ex = (TdotH / ax);
  float ey = (BdotH / ay);
  float expo = -2.0 * (ex * ex + ey * ey) / (1.0 + NdotH);
  return (exp(expo) / max(0.001, 4.0 * PI * ax * ay * sqrt(NdotL * NdotV))) * NdotL;
}

// Spectral cosine palette for authentic Cauchy glass dispersion
vec3 spectralColor(float phase) {
  return 0.5 + 0.5 * cos(6.2831853 * (phase + vec3(0.0, 0.33, 0.67)));
}

// Sample 3D normal-mapped beveled glyph atlas: returns vec4(mask, bevelHeight, nx, ny)
vec4 sampleBevelGlyph(float glyphIdx, vec2 cellUv) {
  float idx = clamp(floor(glyphIdx), 0.0, max(1.0, uGlyphCount - 1.0));
  vec2 clamped = clamp(cellUv, vec2(0.025), vec2(0.975));
  vec2 uv = vec2((idx + clamped.x) / max(1.0, uGlyphCount), clamped.y);
  vec4 raw = texture(uGlyphAtlas, uv);
  return vec4(raw.r, raw.g, raw.b * 2.0 - 1.0, raw.a * 2.0 - 1.0);
}

void main() {
  float R = max(1.0, uCenterR.z);
  float invR = 1.0 / R;
  float pxR = invR; // 1 physical pixel in normalized radius units

  // Exact top-down pixel center coordinates matching globe.ts (gl_FragCoord.y is bottom-up)
  float xPx = gl_FragCoord.x;
  float yPx = uResolution.y - gl_FragCoord.y;
  float u0 = (xPx - uCenterR.x) * invR;
  float v0 = (uCenterR.y - yPx) * invR;
  float r2 = u0 * u0 + v0 * v0;

  bool hasWaves = (uRipCount > 0) || (uHover.w > 0.01);
  float maxRimR = hasWaves ? (uDialReserve > 0.0 ? 1.018 : 1.075) : 1.0;
  float outerPad = maxRimR + pxR * 1.5;
  if (r2 > outerPad * outerPad) {
    fragColor = vec4(0.0);
    return;
  }

  // First-pass perspective ray-sphere intersection matching globe.ts
  float u = u0;
  float v = v0;
  float rr2 = r2;
  if (rr2 > 0.9994) {
    float invSr = 0.9994 * inversesqrt(rr2);
    u *= invSr;
    v *= invSr;
    rr2 = 0.9988;
  }

  float a0 = u * INV_PERSP_NORM;
  float b0 = v * INV_PERSP_NORM;
  float q0 = a0 * a0 + b0 * b0;
  float disc0 = sqrt(max(0.0, 1.0 - rr2));
  float tNear0 = (CAM_D - disc0) / (1.0 + q0);
  vec3 pView = vec3(a0 * tNear0, b0 * tNear0, CAM_D - tNear0);
  vec3 pEarth = viewToEarth(pView);

  float wave = 0.0;
  vec3 waveDn = vec3(0.0);
  float rd = sqrt(r2);

  if (hasWaves) {
    evaluateWaveWithSlope(pEarth, wave, waveDn);
    if (abs(wave) > 1e-5) {
      float edgeDist0 = max(0.0, pView.z - HORIZON_VZ);
      float et = clamp(edgeDist0 / 0.24, 0.0, 1.0);
      float edgeMin = uDialReserve > 0.0 ? 0.14 : 0.24;
      float edgeTaper = edgeMin + (1.0 - edgeMin) * et * et * (3.0 - 2.0 * et);
      float dispR = 1.0 + WAVE_DISP * wave * edgeTaper;
      if (uDialReserve > 0.0) dispR = min(dispR, 1.018);

      float invDisp = 1.0 / dispR;
      float ud = u0 * invDisp;
      float vd = v0 * invDisp;
      float rd2 = ud * ud + vd * vd;
      rd = sqrt(rd2);

      if (rd > 1.0 + pxR * 0.75) {
        fragColor = vec4(0.0);
        return;
      }

      float rd2Safe = min(rd2, 0.9994);
      float clampScale = rd2 > 0.9994 ? sqrt(0.9994 / rd2) : 1.0;
      float ad = (ud * clampScale) * INV_PERSP_NORM;
      float bd = (vd * clampScale) * INV_PERSP_NORM;
      float qd = ad * ad + bd * bd;
      float td = (CAM_D - sqrt(max(0.0, 1.0 - rd2Safe))) / (1.0 + qd);
      pView = vec3(ad * td, bd * td, CAM_D - td);
      pEarth = viewToEarth(pView);
      evaluateWaveWithSlope(pEarth, wave, waveDn);
    }
  }

  // Smooth sub-pixel anti-aliased sphere outer silhouette
  float sphereEdgeAA = 1.0 - smoothstep(1.0 - pxR * 1.05, 1.0 + pxR * 0.70, rd);
  if (sphereEdgeAA <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  // Normalize Earth unit vector for exact spherical tangent frame
  pEarth = normalize(pEarth);
  vec3 V = normalize(vec3(-pView.x, -pView.y, CAM_D - pView.z));
  float frontDepth = clamp((pView.z - HORIZON_VZ) * INV_FRONT_SPAN, 0.0, 1.0);

  // Spherical coordinates & tangent basis (T_east, T_north)
  float lat = asin(clamp(pEarth.y, -1.0, 1.0));
  float lon = (abs(pEarth.x) + abs(pEarth.z)) > 1e-6 ? atan(pEarth.x, pEarth.z) : 0.0;
  float cosLat = max(0.001, sqrt(max(0.0, 1.0 - pEarth.y * pEarth.y)));
  vec2 uv = vec2(fract(0.5 + lon * INV_TWO_PI), clamp(0.5 - lat * INV_PI, 0.0, 1.0));

  float horizLen = length(vec2(pEarth.z, -pEarth.x));
  vec3 T_east = horizLen > 1e-4 ? vec3(pEarth.z, 0.0, -pEarth.x) / horizLen : vec3(1.0, 0.0, 0.0);
  vec3 T_north = cross(pEarth, T_east);

  // Sample smooth Gaussian-beveled continent heightfield + multi-scale bevel gradient
  float relief = texture(uRelief, uv).r;
  float landAlpha = smoothstep(0.18, 0.54, relief);

  float poleFade = smoothstep(0.06, 0.22, cosLat);
  float limbFade = 0.38 + 0.62 * smoothstep(0.0, 0.24, frontDepth);
  float du1 = (1.15 * INV_ATLAS_SIZE.x) / max(0.26, cosLat);
  float dv1 = 1.15 * INV_ATLAS_SIZE.y;
  float hE1 = texture(uRelief, uv + vec2(du1, 0.0)).r;
  float hW1 = texture(uRelief, uv - vec2(du1, 0.0)).r;
  float hN1 = texture(uRelief, vec2(uv.x, clamp(uv.y - dv1, 0.0, 1.0))).r;
  float hS1 = texture(uRelief, vec2(uv.x, clamp(uv.y + dv1, 0.0, 1.0))).r;

  // Secondary broader dome bevel for smooth sculptural meniscus curvature inland
  float du2 = (2.65 * INV_ATLAS_SIZE.x) / max(0.28, cosLat);
  float dv2 = 2.65 * INV_ATLAS_SIZE.y;
  float hE2 = texture(uRelief, uv + vec2(du2, 0.0)).r;
  float hW2 = texture(uRelief, uv - vec2(du2, 0.0)).r;
  float hN2 = texture(uRelief, vec2(uv.x, clamp(uv.y - dv2, 0.0, 1.0))).r;
  float hS2 = texture(uRelief, vec2(uv.x, clamp(uv.y + dv2, 0.0, 1.0))).r;

  float dHdEast  = (hE1 - hW1) * 0.68 + (hE2 - hW2) * 0.32;
  float dHdNorth = (hN1 - hS1) * 0.68 + (hN2 - hS2) * 0.32;
  vec3 gradBevelE = (-dHdEast * T_east - dHdNorth * T_north) * (poleFade * limbFade);
  float bevelMag = clamp(length(vec2(dHdEast, dHdNorth)) * 1.85, 0.0, 1.0);

  // Selected country anti-aliased mask + smooth radial border flood
  float selMask = 0.0;
  float floodFront = 0.0;
  if (uSelectedCountryId > 0 && (relief > 0.05 || uMode == 1)) {
    selMask = sampleSelectedMask(uv, relief);
    if (selMask > 0.001 && uCountryOrigin.w > 0.5 && uCountryFloodCos > -1.0) {
      float cd = dot(pEarth, uCountryOrigin.xyz);
      float gate = smoothstep(uCountryFloodCos - 0.018, uCountryFloodCos + 0.018, cd);
      floodFront = exp(-pow((cd - uCountryFloodCos) / 0.024, 2.0)) * smoothstep(1.06, 0.96, uCountryFloodCos) * selMask;
      selMask *= gate;
    }
  }

  // Linear color inputs
  vec3 inkLin = pow(max(uInkRgb, vec3(0.004)), vec3(2.2));
  vec3 accentLin = pow(max(uAccentRgb, vec3(0.004)), vec3(2.2));
  float lightMode = 1.0 - uDarkSurface;

  // Architectural studio key & rim light directions in View space (aligned with globe.ts upper-right key)
  vec3 L1 = normalize(vec3(0.28, 0.58, 0.76));
  vec3 L2 = normalize(vec3(-0.74, 0.34, 0.58));
  vec3 L3 = normalize(vec3(0.58, -0.42, 0.70));

  // Analytical screen pixel angle on sphere (for zero-Moire micro-detail attenuation without divergent fwidth!)
  float pxAngle = 1.0 / max(1.0, R * max(pView.z, 0.12));

  // ── 1. FAR-HEMISPHERE GLASS OCEAN & WHISPER-SOFT SPHERE FRESNEL RIM ──
  vec3 oceanCol = vec3(0.0);
  float oceanAlpha = 0.0;

  if (landAlpha < 0.998 || uMode == 1) {
    vec3 nOceanE = normalize(pEarth + waveDn * 0.95);
    vec3 nOceanV = earthToView(nOceanE);
    float ndvO = max(0.0, dot(nOceanV, V));
    float fresO = pow(1.0 - ndvO, 3.6);
    float fresRim = pow(1.0 - ndvO, 5.2);

    // Far-hemisphere glass depth (sample uRelief on the back of the planet via exact tFar root)
    float backVis = 0.0;
    if (uBackside > 0.004 && r2 <= 1.0 + pxR * 0.70) {
      float r2Safe = min(r2, 0.9994);
      float scB = r2 > 0.9994 ? sqrt(0.9994 / r2) : 1.0;
      float aB = (u0 * scB) * INV_PERSP_NORM;
      float bB = (v0 * scB) * INV_PERSP_NORM;
      float qB = aB * aB + bB * bB;
      float tFar = (CAM_D + sqrt(max(0.0, 1.0 - r2Safe))) / (1.0 + qB);
      vec3 bView = vec3(aB * tFar, bB * tFar, CAM_D - tFar);
      // Subtle refractive offset through the crystal sphere for Prism mode
      if (uMode == 1) {
        bView = normalize(bView - vec3(nOceanV.xy * 0.055, 0.0));
      }
      vec3 bEarth = viewToEarth(bView);
      vec2 bUv = earthToUv(bEarth);
      float bRelief = texture(uRelief, bUv).r;
      float bLand = smoothstep(0.24, 0.68, bRelief);
      float bDepth = clamp(1.0 - (HORIZON_VZ - bView.z) * 0.42, 0.28, 1.0);
      backVis = bLand * clamp(uBackside, 0.0, 1.0) * bDepth;
    }

    // Optional hairline graticule over glass ocean
    float grat = 0.0;
    if (uGraticule > 0.5) {
      float latDeg = lat * RAD_TO_DEG;
      float lonDeg = lon * RAD_TO_DEG;
      float stepD = uGraticule;
      float gLat = abs(fract(latDeg / stepD + 0.5) - 0.5) * stepD;
      float gLon = abs(fract(lonDeg / stepD + 0.5) - 0.5) * stepD * max(0.08, cosLat);
      float pxDeg = max(0.08, pxAngle * RAD_TO_DEG * 0.85);
      float lLat = 1.0 - smoothstep(pxDeg * 0.45, pxDeg * 1.40, gLat);
      float lLon = (1.0 - smoothstep(pxDeg * 0.45, pxDeg * 1.40, gLon)) * smoothstep(0.04, 0.16, cosLat);
      grat = max(lLat, lLon) * (0.32 + 0.68 * frontDepth);
    }

    // Subtle glass reflection during active waves crossing the ocean
    vec3 rOcean = reflect(-V, nOceanV);
    float waveGlint = clamp(abs(wave) * 0.95 + length(waveDn) * 0.65, 0.0, 1.0);
    float waveSpec = ggxSpec(nOceanV, V, L1, 0.22) * waveGlint * 0.35;

    if (uMode == 0) {
      // Mercury: smoked obsidian glass orb + smoky-chrome far continents + whisper silver Fresnel rim
      vec3 glassBody = mix(vec3(0.015, 0.018, 0.025), vec3(0.14, 0.16, 0.21), lightMode);
      vec3 rimTint = mix(vec3(0.58, 0.64, 0.74), vec3(0.26, 0.30, 0.38), lightMode);
      vec3 backTint = mix(vec3(0.28, 0.32, 0.39), vec3(0.18, 0.20, 0.26), lightMode);
      vec3 waveCol = toSrgb(envChrome(rOcean, lightMode) * 0.38 + vec3(0.85, 0.90, 1.0) * waveSpec);

      float rimA = fresO * 0.085 + fresRim * 0.075;
      float backA = clamp(backVis * (uDarkSurface > 0.5 ? 1.25 : 0.95), 0.0, 0.25);
      float waveA = waveGlint * 0.13;
      float gratA = grat * 0.14;
      float baseA = uDarkSurface > 0.5 ? 0.032 : 0.022;

      oceanAlpha = clamp(baseA + rimA + backA + waveA + gratA, 0.0, 0.42);
      vec3 sumCol = glassBody * baseA
                  + rimTint * (rimA * (0.62 + 0.38 * max(0.0, dot(nOceanV, L1))))
                  + backTint * backA
                  + waveCol * waveA
                  + mix(vec3(0.52, 0.56, 0.64), vec3(0.22, 0.24, 0.28), lightMode) * gratA;
      oceanCol = oceanAlpha > 0.001 ? sumCol / oceanAlpha : vec3(0.0);
    } else if (uMode == 1) {
      // Prism: deep sapphire-obsidian optical crystal orb + spectral iridescent Fresnel rim + refracted back continents
      vec3 glassBody = mix(vec3(0.020, 0.036, 0.082), vec3(0.12, 0.16, 0.28), lightMode);
      vec3 irid = spectralColor(ndvO * 1.45 + pView.x * 0.45 - pView.y * 0.35 + uTime * 0.04);
      vec3 rimTint = mix(mix(vec3(0.42, 0.58, 0.92), irid, 0.42), mix(vec3(0.20, 0.32, 0.62), irid, 0.32), lightMode);
      vec3 backTint = mix(vec3(0.22, 0.32, 0.54), vec3(0.16, 0.22, 0.38), lightMode);
      vec3 waveCol = mix(vec3(0.45, 0.68, 1.0), irid, 0.55) * (0.45 + waveSpec * 1.4);

      float rimA = fresO * 0.12 + fresRim * 0.10;
      float backA = clamp(backVis * (uDarkSurface > 0.5 ? 1.45 : 1.08), 0.0, 0.30);
      float waveA = waveGlint * 0.18;
      float gratA = grat * 0.15;
      float baseA = uDarkSurface > 0.5 ? 0.065 : 0.042;

      oceanAlpha = clamp(baseA + rimA + backA + waveA + gratA, 0.0, 0.48);
      vec3 sumCol = glassBody * baseA
                  + rimTint * (rimA * (0.65 + 0.35 * max(0.0, dot(nOceanV, L1))))
                  + backTint * backA
                  + clamp(waveCol, 0.0, 1.0) * waveA
                  + vec3(0.46, 0.60, 0.86) * gratA;
      oceanCol = oceanAlpha > 0.001 ? sumCol / oceanAlpha : vec3(0.0);
    } else if (uMode == 2) {
      // Foil: deep matte obsidian cotton-paper orb + antique bronze Fresnel edge + warm smoky back continents
      float grain = hash12(floor(vec2(xPx, yPx) / max(1.0, uPx * 0.85))) - 0.5;
      vec3 glassBody = mix(vec3(0.032, 0.028, 0.024), vec3(0.16, 0.14, 0.12), lightMode) + grain * 0.018;
      vec3 rimTint = mix(vec3(0.64, 0.50, 0.26), vec3(0.38, 0.28, 0.14), lightMode);
      vec3 backTint = mix(vec3(0.34, 0.26, 0.14), vec3(0.24, 0.18, 0.10), lightMode);
      vec3 waveCol = vec3(0.76, 0.58, 0.28) * (0.35 + waveSpec * 1.1);

      float rimA = fresO * 0.08 + fresRim * 0.07;
      float backA = clamp(backVis * (uDarkSurface > 0.5 ? 1.18 : 0.90), 0.0, 0.24);
      float waveA = waveGlint * 0.11;
      float gratA = grat * 0.14;
      float baseA = uDarkSurface > 0.5 ? 0.042 : 0.026;

      oceanAlpha = clamp(baseA + rimA + backA + waveA + gratA, 0.0, 0.40);
      vec3 sumCol = max(glassBody, vec3(0.0)) * baseA
                  + rimTint * (rimA * (0.60 + 0.40 * max(0.0, dot(nOceanV, L1))))
                  + backTint * backA
                  + clamp(waveCol, 0.0, 1.0) * waveA
                  + vec3(0.62, 0.48, 0.24) * gratA;
      oceanCol = oceanAlpha > 0.001 ? sumCol / oceanAlpha : vec3(0.0);
    } else {
      // Silk: deep midnight satin-obsidian orb + pearlescent Fresnel halo + smoky woven back continents
      vec3 glassBody = mix(vec3(0.022, 0.022, 0.032), vec3(0.16, 0.15, 0.19), lightMode);
      vec3 pearl = 0.85 + 0.15 * cos(ndvO * 4.0 + vec3(0.2, 1.1, 2.3));
      vec3 rimTint = mix(vec3(0.62, 0.60, 0.68), vec3(0.30, 0.28, 0.34), lightMode) * pearl;
      vec3 backTint = mix(vec3(0.30, 0.29, 0.35), vec3(0.20, 0.19, 0.24), lightMode);
      vec3 waveCol = vec3(0.72, 0.70, 0.78) * pearl * (0.38 + waveSpec * 1.2);

      float rimA = fresO * 0.095 + fresRim * 0.075;
      float backA = clamp(backVis * (uDarkSurface > 0.5 ? 1.22 : 0.94), 0.0, 0.25);
      float waveA = waveGlint * 0.13;
      float gratA = grat * 0.13;
      float baseA = uDarkSurface > 0.5 ? 0.038 : 0.024;

      oceanAlpha = clamp(baseA + rimA + backA + waveA + gratA, 0.0, 0.42);
      vec3 sumCol = glassBody * baseA
                  + rimTint * (rimA * (0.60 + 0.40 * max(0.0, dot(nOceanV, L1))))
                  + backTint * backA
                  + clamp(waveCol, 0.0, 1.0) * waveA
                  + vec3(0.54, 0.52, 0.60) * gratA;
      oceanCol = oceanAlpha > 0.001 ? sumCol / oceanAlpha : vec3(0.0);
    }
  }

  // Fast exit over pure ocean (except Prism where subtle outer dispersion can extend slightly past 0.18)
  if (landAlpha <= 0.001 && (uMode != 1 || relief <= 0.06)) {
    vec3 premulO = clamp(oceanCol, 0.0, 1.0) * oceanAlpha * sphereEdgeAA;
    fragColor = vec4(premulO, oceanAlpha * sphereEdgeAA);
    return;
  }

  // ── 2. PHYSICALLY-BASED 3D BEVELED OPTICAL TYPOGRAPHY (TRUE ASCIIFY LUXURY MATERIALS) ──
  vec3 Te_view = normalize(earthToView(T_east));
  vec3 Tn_view = normalize(earthToView(T_north));

  // Crisp native 2x Retina screen-space optical cell lattice (zero pole pinch, razor-sharp upright ASCII glyphs!)
  float rCss = R / max(0.5, uPx);
  float cellW = clamp(rCss * 0.0155, 5.2, 7.6) * uPx;
  float cellH = cellW * 1.44;
  vec2 cellSz = vec2(cellW, cellH);
  vec2 relPx = vec2(xPx, yPx) - uCenterR.xy;
  vec2 cellId = floor(relPx / cellSz);
  vec2 cellUv = fract(relPx / cellSz);
  vec2 pCell = cellUv * 2.0 - 1.0; // -1..1 inside cell

  // Coherent cell-center spherical dome tone so every cell displays ONE intact, crisp beveled ASCII character
  vec2 cCenterPx = (cellId + 0.5) * cellSz;
  vec2 cNorm = vec2(cCenterPx.x * invR, -cCenterPx.y * invR);
  float cR2 = min(dot(cNorm, cNorm), 0.996);
  float cA = cNorm.x * INV_PERSP_NORM;
  float cB = cNorm.y * INV_PERSP_NORM;
  float cT = (CAM_D - sqrt(max(0.0, 1.0 - cR2))) / (1.0 + cA * cA + cB * cB);
  vec3 cView = vec3(cA * cT, cB * cT, CAM_D - cT);
  float cFrontDepth = clamp((cView.z - HORIZON_VZ) * INV_FRONT_SPAN, 0.0, 1.0);
  float cNdotL = clamp(dot(normalize(cView), L1), 0.0, 1.0);
  float cellDome = pow(clamp((0.10 + 0.90 * cNdotL) * (0.16 + 0.84 * cFrontDepth), 0.0, 1.0), 1.18);
  // Subtle deterministic cell-to-cell micro-variation in Earth-ish wave cadence for organic editorial typography
  float cellJitter = (hash12(cellId + vec2(3.7, 9.1)) - 0.5) * 0.08;
  float glyphT = clamp(0.14 + 0.82 * cellDome + clamp(wave * 0.24, -0.16, 0.24) + cellJitter, 0.08, 0.99);
  float glyphIdx = mix(3.0, max(3.0, uGlyphCount - 1.0), glyphT);

  // Full-cell sculpted rounded capsule / crystal tile SDF
  vec2 capsuleBox = abs(pCell) - vec2(0.76, 0.80);
  float capsuleSdf = length(max(capsuleBox, 0.0)) + min(max(capsuleBox.x, capsuleBox.y), 0.0) - 0.14;
  float cellPillMask = 1.0 - smoothstep(-0.08, 0.06, capsuleSdf);

  // Multi-octave 3D Earth-space viscous liquid surface tension flow (rotates WITH the planet — organic molten pools, never flat!)
  vec3 fP = pEarth * 7.2 + vec3(uTime * 0.16, -uTime * 0.12, uTime * 0.09);
  vec3 fWarp = vec3(
    sin(fP.y * 1.35 + cos(fP.z * 1.15 - uTime * 0.18)),
    cos(fP.z * 1.30 - sin(fP.x * 1.20 + uTime * 0.15)),
    sin(fP.x * 1.25 + cos(fP.y * 1.10 - uTime * 0.14))
  );
  vec3 fQ = fP * 1.65 + fWarp * 1.35;
  float fluidWave = 0.58 * sin(fQ.x + cos(fQ.y * 1.25 - fQ.z * 0.9))
                  + 0.42 * cos(fQ.y * 1.4 - sin(fQ.z * 1.35 + fQ.x * 1.1));
  vec3 fluidGrad = vec3(
    cos(fQ.x + cos(fQ.y)) * 0.95 - sin(fQ.z * 1.35 + fQ.x) * 0.65,
    sin(fQ.y * 1.4) * -0.95 - sin(fQ.x + cos(fQ.y)) * 0.60,
    cos(fQ.z * 1.35 + fQ.x) * 0.85 + cos(fQ.y - fQ.z) * 0.55
  );
  vec3 nFluidE = (fluidGrad - pEarth * dot(fluidGrad, pEarth)) * 0.34;

  vec3 matCol = vec3(0.0);
  float finalLandAlpha = landAlpha;

  if (uMode == 0) {
    // ── MODE 0: LIQUID MERCURY CHROME (ORGANIC SWIRLING MOLTEN POOLS + LASER-ETCHED 3D BEVELED ASCII GLYPHS) ──
    vec4 bev = sampleBevelGlyph(glyphIdx, cellUv);
    float gMask = smoothstep(0.14, 0.66, bev.r);
    float gHeight = bev.g;
    vec2 gNorm = bev.zw;
    vec3 Nmicro = normalize(vec3(gNorm.x * 1.55, -gNorm.y * 1.55, 1.0));

    // Organic molten liquid tone driven by 3D sphere light + viscous swirling liquid waves + shockwaves (zero uniform bubble grid!)
    float liquidFlow = clamp(0.46 + 0.44 * fluidWave + clamp(wave * 0.55, -0.35, 0.55), 0.0, 1.0);
    float localTone = clamp(0.14 + 0.72 * cellDome + fluidWave * 0.16 + clamp(wave * 0.36, -0.25, 0.40), 0.06, 1.0);

    // Real liquid mercury surface tension: continuous fused swirling chrome pools across interiors,
    // breaking organically into irregular chrome droplets ONLY at grazing limbs, dark liquid troughs & coastlines!
    float poolCohesion = smoothstep(0.16, 0.58, localTone * 0.68 + liquidFlow * 0.46) * smoothstep(0.22, 0.62, relief);
    float dropRad = mix(0.42, 0.94, smoothstep(0.08, 0.55, localTone + fluidWave * 0.22));
    vec2 dp = pCell / max(0.30, dropRad);
    float dropDist = length(dp * vec2(1.0, 0.88));
    float dropMask = 1.0 - smoothstep(0.76, 1.02, dropDist);
    float moltenField = clamp(max(poolCohesion, dropMask), 0.0, 1.0);

    // Only apply subtle droplet curvature where beads actually separate at limbs/troughs — fused pools flow smoothly!
    float beadWeight = (1.0 - poolCohesion) * dropMask * 0.58;
    vec3 Nbead = normalize(vec3(dp.x * 0.82, -dp.y * 0.82, 1.0));

    // Sculpted liquid mercury normal: fuses 3D sphere + coastline bevel + shockwave slope + swirling viscous fluid waves - laser-etched ASCII glyph cavity!
    vec3 NmacroE = normalize(pEarth + gradBevelE * 0.58 + waveDn * 1.55 + nFluidE);
    vec3 NmacroV = safeFrontNormal(earthToView(NmacroE), V);
    vec3 N = safeFrontNormal(normalize(
      NmacroV
      + Nbead * beadWeight
      - vec3(gNorm.x * 1.30 * gHeight, -gNorm.y * 1.30 * gHeight, 0.0)
    ), V);

    float NdotV = max(0.001, dot(N, V));
    vec3 Rvec = reflect(-V, N);
    float fres = pow(1.0 - NdotV, 3.2);

    // High-contrast liquid chrome environment (swirling deep obsidian troughs next to mirror-silver studio bands — luxury-mercury.png DNA!)
    vec3 env = envChrome(Rvec, lightMode);
    // Sharp liquid horizon chrome bands driven by swirling reflection vector Rvec
    float chromeBand = smoothstep(0.14, 0.86, 0.5 + 0.5 * sin(Rvec.y * 7.2 + Rvec.x * 3.4 + fluidWave * 1.8));
    float darkTrough = smoothstep(0.42, 0.04, chromeBand);
    vec3 envLiquid = mix(env * 0.24, env * 1.36 + vec3(0.28, 0.32, 0.40) * chromeBand, 1.0 - darkTrough * 0.84);

    float rough = clamp(mix(0.16, 0.045, chromeBand) + bevelMag * 0.02, 0.04, 0.20);
    vec3 chromeF0 = mix(vec3(0.80, 0.84, 0.92), mix(vec3(0.86), inkLin, 0.14), 0.14);
    vec3 chromeF = mix(chromeF0, vec3(0.98, 0.99, 1.0), fres);

    float spec1 = ggxSpec(N, V, L1, rough + 0.02) * 0.85;
    float spec2 = ggxSpec(N, V, L2, rough + 0.06) * 0.40;
    float spec3 = ggxSpec(N, V, L3, rough + 0.10) * 0.16;
    float waveBoost = 1.0 + clamp(wave * 0.45, -0.34, 0.56);

    vec3 mercuryBody = envLiquid * chromeF * (0.46 + 0.78 * localTone) * waveBoost
                     + vec3(0.98, 0.99, 1.04) * spec1 * chromeF * (0.48 + 0.70 * bevelMag + max(0.0, wave) * 1.05)
                     + vec3(0.72, 0.86, 1.08) * spec2 * chromeF
                     + vec3(0.50, 0.58, 0.72) * spec3 * chromeF
                     + vec3(0.92, 0.96, 1.0) * fres * (0.36 + 0.26 * bevelMag);

    // Inverted-polarity laser-etched ASCII typography:
    // On mirror-bright liquid silver ribbons -> razor-crisp obsidian-etched glyphs (never washed out by rim glare!)
    // Inside dark obsidian reflection troughs -> luminous mirror-silver embossed glyphs!
    float bodyLuma = dot(mercuryBody, vec3(0.2126, 0.7152, 0.0722));
    float brightFactor = smoothstep(0.24, 0.68, bodyLuma);
    vec3 darkEtch = mercuryBody * 0.06 + vec3(0.010, 0.013, 0.020);
    vec3 lightEtch = vec3(1.18, 1.22, 1.32) * (0.62 + 0.55 * localTone);
    vec3 glyphEtch = mix(lightEtch, darkEtch, brightFactor);
    float etchRim = clamp(length(gNorm) * 1.65, 0.0, 1.0) * (0.45 + 0.55 * max(0.0, dot(Nmicro, L1))) * (1.0 - 0.62 * brightFactor);
    vec3 sculptedChrome = mix(mercuryBody, glyphEtch, gMask * 0.88)
                        + vec3(1.06, 1.10, 1.18) * etchRim * gMask * 0.68;

    // Deep obsidian ground in separated limb gaps with sharp engraved silver ASCII glyphs
    vec3 gapCol = mix(vec3(0.008, 0.010, 0.015), vec3(0.12, 0.13, 0.16), lightMode)
                + (vec3(0.55, 0.62, 0.74) + env * 0.55) * gMask * (0.35 + 0.65 * localTone);

    vec3 mercuryHdr = mix(gapCol, sculptedChrome, moltenField);

    // Selected country: swirling molten copper-terracotta liquid mercury + inverted-polarity laser-etched ASCII glyphs (#e45a22)!
    if (selMask > 0.001) {
      vec3 copperBase = mix(accentLin, vec3(0.80, 0.12, 0.018), 0.22);
      vec3 copperF0 = mix(copperBase * 0.96, vec3(0.98, 0.44, 0.16), 0.24);
      vec3 copperRim = vec3(1.0, 0.80, 0.62);
      vec3 copperF = mix(copperF0, copperRim, fres * 0.72);
      float ndl1 = max(0.0, dot(N, L1));
      float ndl2 = max(0.0, dot(N, L2));

      vec3 copperBody = copperBase * (0.04 + 0.22 * ndl1 + 0.08 * ndl2) * (0.42 + 0.58 * chromeBand)
                      + envLiquid * copperF * (0.54 + 0.82 * localTone) * waveBoost
                      + vec3(1.0, 0.84, 0.68) * spec1 * (0.76 + 0.80 * bevelMag + max(0.0, wave) * 1.15)
                      + vec3(1.0, 0.58, 0.36) * spec2 * 0.76
                      + copperRim * fres * (0.36 + 0.28 * bevelMag)
                      + vec3(1.0, 0.74, 0.48) * floodFront * 1.12;

      float copperLuma = dot(copperBody, vec3(0.2126, 0.7152, 0.0722));
      float cBright = smoothstep(0.24, 0.64, copperLuma);
      vec3 copperDarkEtch = copperBody * 0.06 + vec3(0.026, 0.006, 0.003);
      vec3 copperLightEtch = vec3(1.26, 0.82, 0.52) * (0.68 + 0.52 * localTone);
      vec3 copperGlyph = mix(copperLightEtch, copperDarkEtch, cBright);
      float cEtchRim = clamp(length(gNorm) * 1.65, 0.0, 1.0) * (0.45 + 0.55 * max(0.0, dot(Nmicro, L1))) * (1.0 - 0.58 * cBright);
      vec3 sculptedCopper = mix(copperBody, copperGlyph, gMask * 0.88)
                          + vec3(1.18, 0.84, 0.56) * cEtchRim * gMask * 0.76;
      vec3 copperGap = mix(vec3(0.018, 0.008, 0.005), vec3(0.16, 0.08, 0.05), lightMode)
                     + copperBase * 0.95 * gMask;
      vec3 copperHdr = mix(copperGap, sculptedCopper, moltenField);
      mercuryHdr = mix(mercuryHdr, copperHdr, selMask);
    }

    finalLandAlpha = landAlpha * (0.58 + 0.42 * max(moltenField, gMask * 0.75));
    matCol = toSrgb(mercuryHdr);
  } else if (uMode == 1) {
    // ── MODE 1: PRISMATIC OPTICAL CRYSTAL (CUT CRYSTAL LENS TILES + FROSTED 3D BEVELED ASCII GLYPHS + CAUCHY DISPERSION) ──
    vec4 bev = sampleBevelGlyph(glyphIdx, cellUv);
    float gMask = smoothstep(0.14, 0.68, bev.r);
    float gHeight = bev.g;
    vec2 gNorm = bev.zw;

    // Physical cut Swarovski/Leica beveled rectangular optical crystal tile per cell!
    vec2 prismFacet = sign(pCell) * smoothstep(0.52, 0.96, abs(pCell));
    float bevelEdge = smoothstep(0.60, 0.95, max(abs(pCell.x), abs(pCell.y)));

    vec3 nMacroE = normalize(pEarth + gradBevelE * 0.48 + waveDn * 1.48);
    vec3 NmacroV = safeFrontNormal(earthToView(nMacroE), V);
    vec3 N = safeFrontNormal(normalize(
      NmacroV * 0.72
      + vec3(prismFacet.x * 0.78 + pCell.x * 0.22 + gNorm.x * 0.65 * gHeight, -(prismFacet.y * 0.78 + pCell.y * 0.22 + gNorm.y * 0.65 * gHeight), 0.85)
    ), V);
    float NdotV = max(0.001, dot(N, V));
    float fres = 0.06 + 0.94 * pow(1.0 - NdotV, 3.4);

    // 3-channel Cauchy refractive dispersion vectors (IOR_R=1.48, IOR_G=1.54, IOR_B=1.61)
    vec3 refrR = refract(-V, N, 1.0 / 1.48);
    vec3 refrG = refract(-V, N, 1.0 / 1.54);
    vec3 refrB = refract(-V, N, 1.0 / 1.61);

    // Crisp multi-tap dispersed relief along bevel & wave slope
    float waveEnergy = clamp(abs(wave) * 0.92 + length(waveDn) * 0.80, 0.0, 1.4);
    vec2 dispDir = vec2(dHdEast, -dHdNorth) + prismFacet * 0.55 + vec2(dot(waveDn, T_east), -dot(waveDn, T_north)) * 0.55;
    float dLen = length(dispDir);
    vec2 dUnit = dLen > 0.001 ? dispDir / dLen : vec2(0.707, 0.707);
    vec2 uvDisp = dUnit * vec2(INV_ATLAS_SIZE.x / max(0.28, cosLat), INV_ATLAS_SIZE.y) * (0.62 + 1.35 * waveEnergy);

    float relR = texture(uRelief, uv + uvDisp).r;
    float relB = texture(uRelief, uv - uvDisp).r;
    float landR = smoothstep(0.18, 0.54, relR);
    float landG = landAlpha;
    float landB = smoothstep(0.18, 0.54, relB);
    float rawPrismAlpha = clamp(max(landG, 0.65 * max(landR, landB)), 0.0, 1.0);

    // Chromatic studio reflection split across R/G/B angular offsets
    vec3 envR = envChrome(reflect(-V, normalize(N + vec3(0.036, 0.014, 0.0))), lightMode);
    vec3 envG = envChrome(reflect(-V, N), lightMode);
    vec3 envB = envChrome(reflect(-V, normalize(N - vec3(0.040, 0.016, 0.0))), lightMode);
    vec3 dispRefl = vec3(envR.r, envG.g, envB.b);

    vec3 refrEnv = vec3(
      envChrome(-refrR, lightMode).r,
      envChrome(-refrG, lightMode).g,
      envChrome(-refrB, lightMode).b
    );
    vec3 crystalDepth = mix(vec3(0.014, 0.028, 0.068), vec3(0.052, 0.105, 0.235), 0.22 + 0.78 * frontDepth);
    vec3 crystalRefrTint = mix(vec3(0.16, 0.30, 0.64), vec3(0.46, 0.66, 1.00), 0.28 + 0.72 * frontDepth);
    vec3 splitMask = vec3(0.68 + 0.32 * landR, 0.68 + 0.32 * landG, 0.68 + 0.32 * landB);
    vec3 bodyHdr = (crystalDepth + refrEnv * crystalRefrTint * 0.64) * splitMask;

    // Concentrated jewel-like spectral caustics on crystal tile bevels, coastlines & wave ridges
    float causticPhase = (1.0 - NdotV) * 1.9 + bevelEdge * 0.85 + bevelMag * 0.90 + wave * 1.65 + (pView.x - pView.y) * 0.45 + uTime * 0.05;
    vec3 causticRgb = spectralColor(causticPhase);
    float edgeSplit = abs(landR - landB);
    float ridgeCaustic = clamp(bevelEdge * 0.65 + pow(bevelMag, 1.35) * 0.80 + pow(waveEnergy, 1.25) * 0.85 + edgeSplit * 1.25 + gMask * length(gNorm) * 0.45, 0.0, 1.55);

    float spec1 = ggxSpec(N, V, L1, 0.075) * 0.68;
    float spec2 = ggxSpec(N, V, L2, 0.12) * 0.36;
    float spec3 = ggxSpec(N, V, L3, 0.16) * 0.16;

    vec3 prismBase = mix(bodyHdr, dispRefl * vec3(0.76, 0.88, 1.08), clamp(fres * 0.80 + 0.22, 0.0, 0.90));
    // Frosted optical ASCII glyph etched inside the center of each crystal tile
    vec3 frostedGlyph = mix(prismBase * 1.55 + vec3(0.24, 0.30, 0.42), vec3(1.15, 1.18, 1.28), 0.44 + 0.36 * fres);
    vec3 prismTile = mix(prismBase, frostedGlyph, gMask * (0.56 + 0.36 * cellDome))
                   + causticRgb * ridgeCaustic * (0.28 + 0.52 * fres + 0.52 * max(0.0, wave))
                   + vec3(0.98, 0.99, 1.06) * spec1 * (0.58 + 0.85 * max(bevelEdge, bevelMag) + 0.45 * gMask + waveEnergy * 0.72)
                   + vec3(0.62, 0.84, 1.18) * spec2
                   + vec3(0.86, 0.68, 1.15) * spec3
                   + pow(max(oceanCol, vec3(0.0)), vec3(2.2)) * oceanAlpha * 0.26;

    // Clean dark optical mortar line between cut crystal tiles so the architectural lens grid reads crisply
    vec3 prismMortar = vec3(0.008, 0.012, 0.024) + crystalDepth * 0.28;
    vec3 prismHdr = mix(prismMortar, prismTile, cellPillMask);

    // Selected country: fire-opal ruby-amber cut crystal tiles + luminous amber-frosted ASCII glyphs!
    if (selMask > 0.001) {
      vec3 rubyCore = mix(accentLin * vec3(0.32, 0.055, 0.022), vec3(0.18, 0.012, 0.006), 0.42);
      vec3 rubyGlow = mix(accentLin * 0.78, vec3(0.90, 0.18, 0.032), 0.38);
      vec3 amberDisp = mix(vec3(0.94, 0.16, 0.04), vec3(1.0, 0.56, 0.14), causticRgb.r * 0.68 + causticRgb.g * 0.32);
      vec3 rubyBody = rubyCore * (0.45 + 0.65 * frontDepth) + refrEnv * rubyGlow * 0.46;
      vec3 rubyRefl = dispRefl * mix(rubyGlow * 0.84, vec3(1.0, 0.66, 0.40), fres * 0.70);
      vec3 rubyBase = mix(rubyBody, rubyRefl, clamp(fres * 0.68 + 0.20, 0.0, 0.86));
      vec3 rubyGlyph = mix(rubyBase * 1.5 + vec3(0.45, 0.18, 0.06), vec3(1.25, 0.82, 0.52), 0.46 + 0.34 * fres);
      vec3 rubyTile = mix(rubyBase, rubyGlyph, gMask * (0.58 + 0.34 * cellDome))
                    + amberDisp * (0.06 + ridgeCaustic * 0.62)
                    + vec3(1.0, 0.70, 0.46) * spec1 * (0.64 + 0.82 * max(bevelEdge, bevelMag) + 0.45 * gMask + waveEnergy * 0.65)
                    + vec3(1.0, 0.30, 0.14) * spec2 * 0.66
                    + vec3(1.0, 0.64, 0.30) * floodFront * 1.10;
      vec3 rubyMortar = vec3(0.022, 0.008, 0.006) + rubyCore * 0.30;
      prismHdr = mix(prismHdr, mix(rubyMortar, rubyTile, cellPillMask), selMask);
    }

    finalLandAlpha = rawPrismAlpha * (0.52 + 0.48 * cellPillMask);
    matCol = toSrgb(prismHdr);
  } else if (uMode == 2) {
    // ── MODE 2: 24K BRUSHED GOLD FOIL (HOT-STAMPED ANISOTROPIC GOLD PLATES + INTAGLIO BEVELED ASCII GLYPHS) ──
    vec4 bev = sampleBevelGlyph(glyphIdx, cellUv);
    float gMask = smoothstep(0.14, 0.68, bev.r);
    float gHeight = bev.g;
    vec2 gNorm = bev.zw;

    // Continuous ultra-fine anisotropic hairline brush tracks locked to 3D sphere tangent
    float brushFreq = clamp(floor((rCss * 2.15) / 16.0 + 0.5) * 16.0, 224.0, 640.0);
    float brushPx = (PI * R / brushFreq) * max(0.0, pView.z);
    float brushFade = smoothstep(0.65, 2.2, brushPx) * smoothstep(0.06, 0.28, frontDepth);
    float bLat = lat * brushFreq;
    float bLon = lon * cosLat * 14.0;
    float brushHair = sin(bLat * 2.1 + sin(bLon * 0.9 + bLat * 0.05) * 1.4) * 0.52
                    + sin(bLat * 4.7 - bLon * 1.3) * 0.28
                    + sin(bLat * 8.9 + bLon * 2.1) * 0.20;
    float brushVal = brushHair * brushFade;

    vec3 nEarth = normalize(pEarth + gradBevelE * 0.48 + waveDn * 1.45 + T_north * (brushVal * 0.075));
    vec3 Nbase = safeFrontNormal(earthToView(nEarth), V);
    // Debossed intaglio glyph bevel normal stamped into the 24K gold plate
    vec3 N = safeFrontNormal(normalize(Nbase + vec3(gNorm.x * 0.95 * gHeight, -gNorm.y * 0.95 * gHeight, 0.0)), V);
    vec3 tProj = Te_view - N * dot(Te_view, N);
    vec3 T = length(tProj) > 1e-4 ? normalize(tProj) : normalize(Tn_view - N * dot(Tn_view, N) + vec3(1e-4, 0.0, 0.0));
    vec3 B = normalize(cross(N, T));

    float NdotV = max(0.001, dot(N, V));
    float fres = pow(1.0 - NdotV, 3.8);
    vec3 Rvec = reflect(-V, N);
    vec3 env = envChrome(Rvec, lightMode);
    float envLuma = dot(env, vec3(0.2126, 0.7152, 0.0722));

    vec3 gDeep = vec3(0.055, 0.024, 0.003);
    vec3 gRich = vec3(0.62, 0.34, 0.042);
    vec3 gChampagne = vec3(1.0, 0.78, 0.34);

    float ndl1 = max(0.0, dot(N, L1));
    float ndl2 = max(0.0, dot(N, L2));
    float aSpec1 = anisoSpec(N, T, B, V, L1, 0.16, 0.40) * 0.72;
    float aSpec2 = anisoSpec(N, T, B, V, L2, 0.20, 0.44) * 0.38;
    float isoCatch = ggxSpec(N, V, L1, 0.15) * (0.20 + 0.48 * bevelMag + max(0.0, wave) * 0.62);

    float waveBoost = 1.0 + clamp(wave * 0.36, -0.30, 0.46);
    float tone = clamp(0.10 + 0.38 * ndl1 + 0.12 * ndl2 + envLuma * 0.46 + brushVal * 0.09, 0.0, 1.35);
    vec3 goldBody = mix(gDeep, gRich, smoothstep(0.04, 0.78, tone)) * (0.64 + 0.36 * frontDepth) * waveBoost;
    goldBody = mix(goldBody, gChampagne * 0.72, smoothstep(0.74, 1.35, tone) * 0.42);

    vec3 goldPlate = goldBody
                   + gRich * env * 0.56 * (0.93 + 0.14 * brushVal) * waveBoost
                   + gChampagne * (aSpec1 + isoCatch) * (0.68 + 0.72 * bevelMag)
                   + vec3(0.88, 0.58, 0.20) * aSpec2
                   + gChampagne * fres * (0.24 + 0.24 * bevelMag);
    goldPlate *= (0.72 + 0.28 * smoothstep(0.18, 0.72, relief));

    // Matte obsidian cotton cardstock deboss ground + bright hot-stamped 24K gold glyph strokes!
    float grain = hash12(floor(vec2(xPx, yPx) / max(1.0, uPx * 0.85))) - 0.5;
    vec3 cottonGround = mix(vec3(0.022, 0.019, 0.016), vec3(0.14, 0.12, 0.10), lightMode) + grain * 0.015;
    float foilPresence = clamp(max(gMask * 0.96, cellPillMask * smoothstep(0.32, 0.88, cellDome) * 0.34), 0.0, 1.0);
    float stampLip = clamp(length(gNorm) * 1.45, 0.0, 1.0);
    vec3 foilHdr = mix(cottonGround + goldPlate * 0.12 * cellPillMask, goldPlate * (0.92 + 0.32 * gHeight) + gChampagne * stampLip * 0.48, foilPresence);

    // Selected country: rich burnished anodized rose-copper hot-stamped foil typography
    if (selMask > 0.001) {
      vec3 rDeep = accentLin * vec3(0.14, 0.045, 0.018);
      vec3 rRich = mix(accentLin * 0.78, vec3(0.74, 0.15, 0.045), 0.32);
      vec3 rRose = vec3(1.0, 0.66, 0.44);
      vec3 roseBody = mix(rDeep, rRich, smoothstep(0.04, 0.76, tone)) * (0.66 + 0.34 * frontDepth) * waveBoost;
      vec3 rosePlate = roseBody
                     + rRich * env * 0.54 * (0.93 + 0.14 * brushVal) * waveBoost
                     + rRose * (aSpec1 + isoCatch * 1.05) * (0.72 + 0.72 * bevelMag)
                     + vec3(0.88, 0.36, 0.20) * aSpec2
                     + rRose * fres * (0.28 + 0.26 * bevelMag)
                     + vec3(1.0, 0.74, 0.48) * floodFront * 1.05;
      vec3 roseHdr = mix(cottonGround + rosePlate * 0.14 * cellPillMask, rosePlate * (0.95 + 0.32 * gHeight) + rRose * stampLip * 0.52, foilPresence);
      foilHdr = mix(foilHdr, roseHdr, selMask);
    }

    finalLandAlpha = landAlpha * (0.58 + 0.42 * foilPresence);
    matCol = toSrgb(foilHdr);
  } else {
    // ── MODE 3: KINETIC WOVEN SATIN SILK (CONTOUR SATIN WEAVE + FLOWING BEVELED MICRO-TYPOGRAPHY) ──
    vec3 contourT = cross(pEarth, gradBevelE);
    float contourLen = length(contourT);
    vec3 flowE = contourLen > 0.025
      ? normalize(mix(T_east, contourT / contourLen, smoothstep(0.025, 0.38, contourLen) * 0.65))
      : T_east;
    vec3 bitanE = normalize(cross(pEarth, flowE));

    float threadFreq = clamp(floor((rCss * 1.65) / 16.0 + 0.5) * 16.0, 176.0, 480.0);
    float threadPx = (PI * R / threadFreq) * max(0.0, pView.z);
    float threadFade = smoothstep(0.85, 2.5, threadPx) * smoothstep(0.06, 0.28, frontDepth);

    float breath = sin(lon * 3.0 + lat * 4.0 - uTime * 0.75) * 0.35;
    float uCoord = lat * threadFreq * 0.92 + relief * 3.1 + wave * 4.8 + breath;
    float vCoord = lon * cosLat * threadFreq * 0.46 - relief * 1.8 + uTime * 0.18;

    float warp = sin(uCoord + sin(vCoord * 0.25) * 1.45);
    float weft = sin(vCoord * 2.1 + warp * 0.55);
    float weave = (warp * 0.76 + weft * 0.24) * threadFade;
    float satinThread = 0.5 + 0.5 * (warp * 0.78 + weft * 0.22);

    // Gently flow-warped beveled micro-typography woven right into the kinetic silk threads!
    vec2 silkCellUv = fract((relPx + vec2(warp, weft) * (cellW * 0.14)) / cellSz);
    vec4 bev = sampleBevelGlyph(glyphIdx, silkCellUv);
    float gMask = smoothstep(0.14, 0.68, bev.r);
    float gHeight = bev.g;
    vec2 gNorm = bev.zw;

    vec3 nEarth = normalize(pEarth + gradBevelE * 0.42 + waveDn * 1.45 + bitanE * (weave * 0.16));
    vec3 Nbase = safeFrontNormal(earthToView(nEarth), V);
    vec3 N = safeFrontNormal(normalize(Nbase + vec3(gNorm.x * 0.55 * gHeight, -gNorm.y * 0.55 * gHeight, 0.0)), V);
    vec3 tRaw = earthToView(flowE);
    vec3 tsProj = tRaw - N * dot(tRaw, N);
    vec3 T_silk = length(tsProj) > 1e-4 ? normalize(tsProj) : normalize(Tn_view - N * dot(Tn_view, N) + vec3(1e-4, 0.0, 0.0));

    float NdotV = max(0.001, dot(N, V));
    float fres = pow(1.0 - NdotV, 2.9);

    vec3 H1 = normalize(V + L1);
    vec3 H2 = normalize(V + L2);
    float tdh1 = dot(T_silk, H1);
    float sinTH1 = sqrt(max(0.0, 1.0 - tdh1 * tdh1));
    float tdh2 = dot(T_silk, H2);
    float sinTH2 = sqrt(max(0.0, 1.0 - tdh2 * tdh2));

    float ndl1 = max(0.0, dot(N, L1));
    float ndl2 = max(0.0, dot(N, L2));
    float sheenBroad = pow(sinTH1, 7.2) * (0.14 + 0.86 * pow(ndl1, 1.35)) * 0.68 + pow(sinTH2, 5.6) * (0.12 + 0.88 * ndl2) * 0.24;
    float sheenTight = pow(sinTH1, 28.0) * (0.25 + 0.75 * ndl1) * 0.78 + pow(sinTH2, 20.0) * 0.26;

    float pearlPhase = NdotV * 4.4 + dot(T_silk, V) * 2.5 + wave * 1.6 + uTime * 0.08;
    vec3 pearl = 0.84 + 0.16 * cos(pearlPhase + vec3(0.18, 1.12, 2.38));

    float waveBoost = 1.0 + clamp(wave * 0.42, -0.34, 0.50);

    vec3 silkShadow = mix(vec3(0.022, 0.024, 0.036), vec3(0.036, 0.040, 0.056), lightMode);
    vec3 silkMid    = mix(vec3(0.18, 0.19, 0.24), vec3(0.13, 0.14, 0.19), lightMode) * pearl;
    float threadMod = mix(1.0, 0.68 + 0.52 * pow(satinThread, 1.4), threadFade);

    vec3 silkBody = mix(silkShadow, silkMid, clamp(0.08 + 0.68 * pow(ndl1, 1.25) + 0.18 * ndl2, 0.0, 1.0)) * threadMod * (0.58 + 0.42 * frontDepth) * waveBoost
                  + mix(silkMid * 1.45, pearl * vec3(0.72, 0.74, 0.82), 0.42) * sheenBroad * (0.85 + 0.65 * satinThread) * waveBoost
                  + mix(vec3(0.94, 0.93, 1.0), pearl, 0.52) * sheenTight * (0.52 + 0.85 * bevelMag + max(0.0, wave) * 0.95)
                  + pearl * mix(vec3(0.56, 0.58, 0.70), vec3(0.36, 0.38, 0.48), lightMode) * fres * (0.48 + 0.28 * bevelMag);
    vec3 silkGlyph = silkBody * 1.68 + pearl * vec3(0.45, 0.44, 0.52) * (0.35 + 0.65 * sheenBroad);
    vec3 silkHdr = mix(silkBody * 0.78, silkGlyph, gMask * 0.74);

    if (selMask > 0.001) {
      vec3 tSilkDeep = accentLin * vec3(0.085, 0.024, 0.012);
      vec3 tSilkMid  = mix(accentLin * 0.52, vec3(0.64, 0.10, 0.022), 0.30);
      vec3 tSilkHi   = vec3(1.0, 0.68, 0.46) * mix(vec3(1.0), pearl, 0.34);

      vec3 selBody = mix(tSilkDeep, tSilkMid, clamp(0.10 + 0.72 * pow(ndl1, 1.2) + 0.16 * ndl2, 0.0, 1.0)) * threadMod * (0.62 + 0.38 * frontDepth) * waveBoost
                   + mix(tSilkMid * 1.5, tSilkHi * 0.62, 0.35) * sheenBroad * (0.95 + 0.65 * satinThread) * waveBoost
                   + tSilkHi * sheenTight * (0.68 + 0.85 * bevelMag + max(0.0, wave) * 1.02)
                   + tSilkHi * fres * (0.34 + 0.26 * bevelMag)
                   + vec3(1.0, 0.68, 0.44) * floodFront * 1.05;
      vec3 selGlyph = selBody * 1.65 + tSilkHi * (0.38 + 0.62 * sheenBroad);
      silkHdr = mix(silkHdr, mix(selBody * 0.80, selGlyph, gMask * 0.76), selMask);
    }

    matCol = toSrgb(silkHdr);
  }

  // Exact Porter-Duff premultiplied compositing: sculpted 3D continents OVER far-hemisphere glass ocean
  vec3 oceanPremul = clamp(oceanCol, 0.0, 1.0) * oceanAlpha;
  vec3 landPremul = clamp(matCol, 0.0, 1.0) * finalLandAlpha;
  vec3 outRgb = landPremul + oceanPremul * (1.0 - finalLandAlpha);
  float outAlpha = finalLandAlpha + oceanAlpha * (1.0 - finalLandAlpha);

  fragColor = vec4(outRgb * sphereEdgeAA, outAlpha * sphereEdgeAA);
}
`;

interface UniformLocations {
  uAtlas: WebGLUniformLocation | null;
  uRelief: WebGLUniformLocation | null;
  uGlyphAtlas: WebGLUniformLocation | null;
  uGlyphCount: WebGLUniformLocation | null;
  uMode: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uPx: WebGLUniformLocation | null;
  uCenterR: WebGLUniformLocation | null;
  uRot: WebGLUniformLocation | null;
  uDialReserve: WebGLUniformLocation | null;
  uBackside: WebGLUniformLocation | null;
  uGraticule: WebGLUniformLocation | null;
  uDarkSurface: WebGLUniformLocation | null;
  uInkRgb: WebGLUniformLocation | null;
  uAccentRgb: WebGLUniformLocation | null;
  uSelectedCountryId: WebGLUniformLocation | null;
  uCountryOrigin: WebGLUniformLocation | null;
  uCountryFloodCos: WebGLUniformLocation | null;
  uRipCount: WebGLUniformLocation | null;
  uRipOrigin: WebGLUniformLocation | null;
  uRipParams: WebGLUniformLocation | null;
  uHover: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  if (!vs) return null;
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!fs) {
    gl.deleteShader(vs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function uploadR8Texture(
  gl: WebGL2RenderingContext,
  data: Uint8Array,
  filter: number,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    GLOBE_ATLAS_WIDTH,
    GLOBE_ATLAS_HEIGHT,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    data,
  );
  return tex;
}

function queryUniforms(gl: WebGL2RenderingContext, prog: WebGLProgram): UniformLocations {
  return {
    uAtlas: gl.getUniformLocation(prog, 'uAtlas'),
    uRelief: gl.getUniformLocation(prog, 'uRelief'),
    uGlyphAtlas: gl.getUniformLocation(prog, 'uGlyphAtlas'),
    uGlyphCount: gl.getUniformLocation(prog, 'uGlyphCount'),
    uMode: gl.getUniformLocation(prog, 'uMode'),
    uResolution: gl.getUniformLocation(prog, 'uResolution'),
    uPx: gl.getUniformLocation(prog, 'uPx'),
    uCenterR: gl.getUniformLocation(prog, 'uCenterR'),
    uRot: gl.getUniformLocation(prog, 'uRot'),
    uDialReserve: gl.getUniformLocation(prog, 'uDialReserve'),
    uBackside: gl.getUniformLocation(prog, 'uBackside'),
    uGraticule: gl.getUniformLocation(prog, 'uGraticule'),
    uDarkSurface: gl.getUniformLocation(prog, 'uDarkSurface'),
    uInkRgb: gl.getUniformLocation(prog, 'uInkRgb'),
    uAccentRgb: gl.getUniformLocation(prog, 'uAccentRgb'),
    uSelectedCountryId: gl.getUniformLocation(prog, 'uSelectedCountryId'),
    uCountryOrigin: gl.getUniformLocation(prog, 'uCountryOrigin'),
    uCountryFloodCos: gl.getUniformLocation(prog, 'uCountryFloodCos'),
    uRipCount: gl.getUniformLocation(prog, 'uRipCount'),
    uRipOrigin: gl.getUniformLocation(prog, 'uRipOrigin'),
    uRipParams: gl.getUniformLocation(prog, 'uRipParams'),
    uHover: gl.getUniformLocation(prog, 'uHover'),
    uTime: gl.getUniformLocation(prog, 'uTime'),
  };
}

/**
 * Mounts a native 2× Retina WebGL2 3D Optical Sphere renderer canvas inside `host` (at `z-index: 1`,
 * cleanly beneath route/pin overlays and `.af-gdial`). Returns `null` if WebGL2 or shader compile
 * is unavailable so callers can fall back gracefully.
 */
export function createGlobeOpticalGl(
  host: HTMLElement,
  opts?: { preserveDrawingBuffer?: boolean },
): GlobeOpticalGl | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:1';

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: Boolean(opts?.preserveDrawingBuffer),
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }
  if (!gl) return null;

  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let atlasTex: WebGLTexture | null = null;
  let reliefTex: WebGLTexture | null = null;
  let glyphAtlas: GlyphAtlasResult | null = null;
  let locs: UniformLocations | null = null;
  let contextLost = false;
  let destroyed = false;
  let hidden = false;

  const ripOriginBuf = new Float32Array(MAX_RIPPLES * 4);
  const ripParamsBuf = new Float32Array(MAX_RIPPLES * 4);

  const releaseGpuResources = () => {
    if (!gl || contextLost) {
      program = null;
      vao = null;
      atlasTex = null;
      reliefTex = null;
      glyphAtlas = null;
      locs = null;
      return;
    }
    if (atlasTex) { gl.deleteTexture(atlasTex); atlasTex = null; }
    if (reliefTex) { gl.deleteTexture(reliefTex); reliefTex = null; }
    if (glyphAtlas) { gl.deleteTexture(glyphAtlas.texture); glyphAtlas = null; }
    if (vao) { gl.deleteVertexArray(vao); vao = null; }
    if (program) { gl.deleteProgram(program); program = null; }
    locs = null;
  };

  const initGpuResources = (): boolean => {
    if (!gl || gl.isContextLost()) return false;
    releaseGpuResources();

    program = createProgram(gl);
    if (!program) return false;

    vao = gl.createVertexArray();
    if (!vao) {
      releaseGpuResources();
      return false;
    }

    const atlasGrid = globeAtlasGrid();
    const reliefGrid = getBeveledReliefGrid();

    atlasTex = uploadR8Texture(gl, atlasGrid, gl.NEAREST);
    reliefTex = uploadR8Texture(gl, reliefGrid, gl.LINEAR);
    glyphAtlas = createBeveledGlyphAtlasTexture(gl, OPTICAL_GLYPH_RAMP);
    if (!atlasTex || !reliefTex || !glyphAtlas) {
      releaseGpuResources();
      return false;
    }

    locs = queryUniforms(gl, program);
    gl.useProgram(program);
    gl.uniform1i(locs.uAtlas, 0);
    gl.uniform1i(locs.uRelief, 1);
    gl.uniform1i(locs.uGlyphAtlas, 2);
    gl.uniform1f(locs.uGlyphCount, glyphAtlas.count);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    return true;
  };

  if (!initGpuResources()) {
    releaseGpuResources();
    return null;
  }

  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    contextLost = true;
    program = null;
    vao = null;
    atlasTex = null;
    reliefTex = null;
    glyphAtlas = null;
    locs = null;
    if (!hidden) {
      canvas.style.display = 'none';
      hidden = true;
    }
  };

  const onContextRestored = () => {
    if (destroyed) return;
    contextLost = false;
    if (!initGpuResources()) {
      contextLost = true;
    }
  };

  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  host.appendChild(canvas);

  const hide = () => {
    if (destroyed || hidden) return;
    canvas.style.display = 'none';
    hidden = true;
  };

  const render = (params: GlobeOpticalParams): boolean => {
    if (destroyed || contextLost || !gl || !program || !vao || !locs || !atlasTex || !reliefTex || !glyphAtlas) {
      return false;
    }
    if (gl.isContextLost()) {
      contextLost = true;
      hide();
      return false;
    }

    const width = Math.round(params.width);
    const height = Math.round(params.height);
    if (width < 1 || height < 1 || params.R <= 0) return false;

    if (hidden) {
      canvas.style.display = '';
      hidden = false;
    }

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.bindVertexArray(vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, reliefTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, glyphAtlas.texture);

    const c0 = params.centre * RAD;
    const t0 = params.tilt * RAD;
    const cosC = Math.cos(c0);
    const sinC = Math.sin(c0);
    const ct = Math.cos(t0);
    const st = Math.sin(t0);

    gl.uniform1i(locs.uMode, MODE_INDEX[params.mode] ?? 0);
    gl.uniform2f(locs.uResolution, width, height);
    gl.uniform1f(locs.uPx, Math.max(0.5, params.px || 1));
    gl.uniform3f(locs.uCenterR, params.cx, params.cy, params.R);
    gl.uniform4f(locs.uRot, cosC, sinC, ct, st);
    gl.uniform1f(locs.uDialReserve, Math.max(0, params.dialReserve || 0));
    gl.uniform1f(locs.uBackside, Math.max(0, Math.min(1, params.backside || 0)));
    gl.uniform1f(locs.uGraticule, Math.max(0, params.graticule || 0));
    gl.uniform1f(locs.uDarkSurface, params.darkSurface ? 1 : 0);

    const [ir, ig, ib] = params.inkRgb;
    const [ar, ag, ab] = params.accentRgb;
    gl.uniform3f(locs.uInkRgb, ir / 255, ig / 255, ib / 255);
    gl.uniform3f(locs.uAccentRgb, ar / 255, ag / 255, ab / 255);

    gl.uniform1i(locs.uSelectedCountryId, params.selectedCountryId | 0);
    if (params.countryOrigin) {
      gl.uniform4f(
        locs.uCountryOrigin,
        params.countryOrigin[0],
        params.countryOrigin[1],
        params.countryOrigin[2],
        1,
      );
    } else {
      gl.uniform4f(locs.uCountryOrigin, 0, 0, 1, 0);
    }
    gl.uniform1f(locs.uCountryFloodCos, params.countryFloodCos);

    let ripCount = 0;
    const ripples = params.ripples;
    const nRip = ripples.length;
    for (let i = 0; i < nRip && ripCount < MAX_RIPPLES; i++) {
      const rip = ripples[i];
      if (!rip || rip.decay <= 1e-4 || rip.invW <= 0) continue;
      const w0 = 1 / rip.invW;
      const minTheta = rip.front - w0 * 6.0;
      const maxTheta = rip.front + w0 * 3.5;
      const minCos = maxTheta >= Math.PI ? -1.01 : Math.cos(maxTheta);
      const maxCos = minTheta <= 0 ? 1.01 : Math.cos(minTheta);
      const off = ripCount * 4;
      ripOriginBuf[off] = rip.ox;
      ripOriginBuf[off + 1] = rip.oy;
      ripOriginBuf[off + 2] = rip.oz;
      ripOriginBuf[off + 3] = maxCos;
      ripParamsBuf[off] = rip.front;
      ripParamsBuf[off + 1] = rip.invW;
      ripParamsBuf[off + 2] = rip.decay;
      ripParamsBuf[off + 3] = minCos;
      ripCount++;
    }
    gl.uniform1i(locs.uRipCount, ripCount);
    if (ripCount > 0) {
      gl.uniform4fv(locs.uRipOrigin, ripOriginBuf);
      gl.uniform4fv(locs.uRipParams, ripParamsBuf);
    }

    if (params.hover && params.hover.strength > 0.005) {
      gl.uniform4f(locs.uHover, params.hover.ox, params.hover.oy, params.hover.oz, params.hover.strength);
    } else {
      gl.uniform4f(locs.uHover, 0, 0, 1, 0);
    }

    const timeSec = ((params.now || 0) * 0.001) % 3600;
    gl.uniform1f(locs.uTime, timeSec);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    canvas.removeEventListener('webglcontextlost', onContextLost, false);
    canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
    releaseGpuResources();
    canvas.remove();
    gl = null;
  };

  return {
    canvas,
    render,
    hide,
    destroy,
  };
}
