import { handle, isDark, prefersReduced, resolveColor, type KitHandle, type KitOptions } from './core';

export type WaveDirection = 'horizontal' | 'vertical' | 'radial';
export type WavePalette = 'glass' | 'prism' | 'brass' | 'cobalt' | 'ember' | 'ink' | string[];
export type WaveMark = 'glass' | 'bayer' | 'blue-noise' | 'glyph' | 'dot';

export interface WaveTransitionOptions extends KitOptions {
  /** Wave sweep geometry across the container. Default `'horizontal'`. */
  direction?: WaveDirection;
  /** Reverse sweep direction (right-to-left or bottom-to-top). Default `false`. */
  reverse?: boolean;
  /**
   * Caustic tint & chromatic sheen along the refracting liquid crest:
   * `'prism'` (iridescent optical dispersion), `'glass'` (pure crystal optics), `'brass'`, `'cobalt'`,
   * `'ember'`, `'ink'`, or 2–6 CSS colours. Default `'prism'`.
   */
  palette?: WavePalette;
  /**
   * Surface finish inside the liquid wave crest:
   * `'glass'` (pure smooth liquid lens with micro-grain), `'bayer'` (sub-pixel 64-level Bayer8 caustic shimmer),
   * `'blue-noise'` (pattern-free photonic sparkle), `'glyph'` (fine luminous micro-glyph rim), or `'dot'`.
   * Default `'glass'`.
   */
  mark?: WaveMark;
  /** Total wave sweep duration in ms. Default `920`. */
  duration?: number;
  /** Width of the refractive lens swell (0.14–0.5). Default `0.28`. */
  band?: number;
  /** Curvature bow of the wavefront for horizontal/vertical sweeps (0–0.45). Default `0.24`. */
  curvature?: number;
  /** Organic liquid flow along the wavefront (0–1). Default `0.45`. */
  turbulence?: number;
  /** Snell's-law UV refraction bend strength (0–1). Default `0.8`. */
  refraction?: number;
  /** Progressive directional optical blur inside the wave swell (0–1). Default `0.7`. */
  blur?: number;
  /** Physical RGB Cauchy chromatic dispersion strength (0–1). Default `0.72`. */
  chromatic?: number;
  /** Specular Fresnel caustic highlight glow along the wave rim (0–1). Default `0.55`. */
  bloom?: number;
  /** Default origin for `'radial'` sweeps (an element or CSS pixel coordinates). */
  origin?: HTMLElement | { x: number; y: number } | null;
}

export interface WaveTransitionHandle extends KitHandle<WaveTransitionOptions> {
  /**
   * Captures the outgoing view, swaps to the incoming view via `render()`, and runs a continuous
   * 60 fps HiDPI WebGL2 liquid-refraction shader that bends, blurs, and chromatically disperses
   * the outgoing surface seamlessly into the incoming one — with zero blank frames.
   */
  swap(
    render: () => void | Promise<void>,
    override?: {
      direction?: WaveDirection;
      reverse?: boolean;
      origin?: HTMLElement | { x: number; y: number } | null;
      palette?: WavePalette;
      mark?: WaveMark;
    },
  ): Promise<void>;
  readonly busy: boolean;
}

/** Curated optical caustic sheen palettes (deep refraction glow → specular rim highlight). */
export const WAVE_PALETTES = {
  glass: {
    dark: ['#9fb4cc', '#d8e4f2', '#ffffff'],
    light: ['#6c7a8c', '#b7c4d4', '#ffffff'],
  },
  prism: {
    dark: ['#5b46e8', '#d94899', '#ff9f4a', '#fff6dc'],
    light: ['#4f3cd9', '#cc3385', '#eb7a28', '#fff2cc'],
  },
  brass: {
    dark: ['#785a32', '#c8a05d', '#f2dcb0', '#fff9ec'],
    light: ['#6b4e29', '#b88f4c', '#e6c88e', '#fff6e3'],
  },
  cobalt: {
    dark: ['#1d4ea8', '#5298f0', '#b8deff', '#f5faff'],
    light: ['#174294', '#3b82db', '#99c9fa', '#f0f7ff'],
  },
  ember: {
    dark: ['#8f2c10', '#e0672b', '#f7b87e', '#fff3e6'],
    light: ['#7d240c', '#cf561f', '#eba365', '#fff0e0'],
  },
} as const;

const DEFAULTS = {
  direction: 'horizontal' as WaveDirection,
  reverse: false,
  palette: 'prism' as WavePalette,
  mark: 'glass' as WaveMark,
  duration: 920,
  band: 0.28,
  curvature: 0.24,
  turbulence: 0.45,
  refraction: 0.8,
  blur: 0.7,
  chromatic: 0.72,
  bloom: 0.55,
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
 * High-DPI optical liquid-refraction transition shader:
 * - Analytical curved SDF wavefront with smooth multi-octave liquid flow (zero jagged stepping)
 * - Snell's-law surface-normal UV bending on BOTH outgoing (uFrom) and incoming (uTo) textures
 * - 7-tap directional progressive optical blur + physical RGB Cauchy chromatic dispersion
 * - Fresnel caustic edge glow + optional sub-pixel 64-level Bayer8 / Blue-Noise / Micro-Glyph crest sheen
 */
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uRes;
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
uniform int uMark;          // 0=glass, 1=bayer, 2=blue-noise, 3=glyph, 4=dot
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform vec3 uTintC;

// Smooth 2D value noise for silky liquid wave undulation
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

// Micro-glyph optical glint pattern inside the refracted rim (for mark == 3)
float microGlyph(vec2 px, float tone) {
  vec2 cell = floor(px / 5.0);
  vec2 f = fract(px / 5.0) - 0.5;
  float h = hash21(cell);
  float crossMark = max(
    smoothstep(0.16, 0.04, abs(f.x)) * smoothstep(0.42, 0.25, abs(f.y)),
    smoothstep(0.16, 0.04, abs(f.y)) * smoothstep(0.42, 0.25, abs(f.x))
  );
  float dotMark = smoothstep(0.28, 0.1, length(f));
  float m = mix(dotMark, crossMark, step(0.45, h));
  return m * step(0.32, tone + h * 0.35);
}

// Cinematic quintic S-curve with gentle anticipation and graceful deceleration across the full duration
float waveEase(float t) {
  float x = clamp(t, 0.0, 1.0);
  // Quintic smootherstep sits centered at t=0.5 with silky zero-jerk entry and exit
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

// Signed distance from the moving curved wavefront (negative = incoming revealed, positive = outgoing ahead)
float waveSdf(vec2 uv, float travel) {
  float aspect = uRes.x / max(1.0, uRes.y);
  if (uDir == 2) {
    vec2 d = (uv - uOrigin) * vec2(aspect, 1.0);
    float dist = length(d);
    // Max possible distance to farthest corner in aspect space
    vec2 c0 = (vec2(0.0, 0.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c1 = (vec2(1.0, 0.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c2 = (vec2(0.0, 1.0) - uOrigin) * vec2(aspect, 1.0);
    vec2 c3 = (vec2(1.0, 1.0) - uOrigin) * vec2(aspect, 1.0);
    float maxR = max(max(length(c0), length(c1)), max(length(c2), length(c3)));
    float ang = atan(d.y, d.x);
    float organic = (fbm(vec2(cos(ang) * 1.4 + uTime * 0.9, sin(ang) * 1.4 - uTime * 0.7)) - 0.5) * 0.14 * uTurbulence;
    float front = -uBand * 0.9 + travel * (maxR + uBand * 2.1);
    return (dist + organic * maxR) - front;
  }

  float primary = uDir == 1 ? (uReverse > 0.5 ? 1.0 - uv.y : uv.y) : (uReverse > 0.5 ? 1.0 - uv.x : uv.x);
  float crossAxis = uDir == 1 ? uv.x : uv.y;
  // Smooth convex glass lens bow across the perpendicular axis
  float bow = uCurvature * (1.0 - 4.0 * (crossAxis - 0.5) * (crossAxis - 0.5));
  float flow = (fbm(vec2(crossAxis * 2.6, uTime * 0.85)) - 0.5) * 0.13 * uTurbulence
             + sin(crossAxis * 6.28318 + uTime * 2.4) * 0.016 * uTurbulence;
  float front = -uBand * 1.05 + travel * (1.0 + uBand * 2.35 + uCurvature * 0.55);
  return (primary - bow * 0.6 + flow) - front;
}

// Directional 7-tap progressive blur + physical RGB Cauchy dispersion
vec3 sampleDispersed(sampler2D tex, vec2 uv, vec2 dirVec, float blurAmt, float chromaAmt) {
  vec2 clampedDir = dirVec;
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  for (int i = -3; i <= 3; i++) {
    float fi = float(i) / 3.0;
    float w = exp(-fi * fi * 2.4);
    vec2 bOff = clampedDir * fi * blurAmt;
    vec2 uvR = clamp(uv + bOff + clampedDir * (chromaAmt * 1.25), 0.001, 0.999);
    vec2 uvG = clamp(uv + bOff, 0.001, 0.999);
    vec2 uvB = clamp(uv + bOff - clampedDir * (chromaAmt * 1.05), 0.001, 0.999);
    acc.r += texture(tex, uvR).r * w;
    acc.g += texture(tex, uvG).g * w;
    acc.b += texture(tex, uvB).b * w;
    wSum += w;
  }
  return acc / max(0.001, wSum);
}

void main() {
  // Flip Y so uv.y = 0 at top matches DOM/Canvas2D coordinate space
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float travel = waveEase(uProgress);

  // Smooth bell envelope so start (t=0) and end (t=1) have literally zero distortion
  float env = sin(3.14159265 * clamp(uProgress, 0.0, 1.0));
  env = pow(max(0.0, env), 0.55);

  // Dynamic band width swells gracefully in mid-flight and tightens smoothly at entry/exit
  float sigma = max(0.036, uBand * (0.58 + 0.42 * env));
  float sd = waveSdf(uv, travel);

  // Finite-difference optical surface normal of the wave front
  vec2 eps = vec2(2.0 / max(1.0, uRes.x), 2.0 / max(1.0, uRes.y));
  float sdX = waveSdf(uv + vec2(eps.x, 0.0), travel) - waveSdf(uv - vec2(eps.x, 0.0), travel);
  float sdY = waveSdf(uv + vec2(0.0, eps.y), travel) - waveSdf(uv - vec2(0.0, eps.y), travel);
  vec2 grad = vec2(sdX, sdY);
  float gLen = max(1e-5, length(grad));
  vec2 N = grad / gLen;

  // Height profile of the convex liquid glass wave lens (peaks smoothly at sd == 0)
  float normD = sd / sigma;
  float swell = exp(-normD * normD * 2.45) * env;
  // First derivative of the Gaussian hill gives the sculpted Snell refraction slope
  float slope = (-2.0 * normD * exp(-normD * normD * 2.1)) * env;

  // Sculpted transition mask: crisp liquid boundary, never muddy fog
  float mixT = smoothstep(sigma * 0.42, -sigma * 0.42, sd);

  // Snell's-law refraction offsets + convex lens pull
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 aspectFix = vec2(1.0 / max(0.5, aspect), 1.0);
  float refractMag = uRefraction * 0.068;
  vec2 bendDir = N * aspectFix;

  // Outgoing compresses and bends along the leading glass meniscus; incoming stretches cleanly into place
  vec2 uvFrom = clamp(uv - bendDir * (slope * refractMag * 1.2 + swell * refractMag * 0.48), 0.001, 0.999);
  vec2 uvTo   = clamp(uv + bendDir * (slope * refractMag * 1.02 - swell * refractMag * 0.36), 0.001, 0.999);

  // Convex lens magnification right along the crest
  vec2 centerPull = (uv - 0.5) * (-0.024 * swell * uRefraction);
  uvFrom = clamp(uvFrom + centerPull, 0.001, 0.999);
  uvTo   = clamp(uvTo + centerPull * 0.72, 0.001, 0.999);

  float blurAmt = uBlur * 0.016 * swell;
  float chromaAmt = uChromatic * 0.017 * (abs(slope) * 0.95 + swell * 0.55);

  vec3 colFrom = swell > 0.006
    ? sampleDispersed(uFrom, uvFrom, bendDir, blurAmt, chromaAmt)
    : texture(uFrom, uv).rgb;
  vec3 colTo = swell > 0.006
    ? sampleDispersed(uTo, uvTo, bendDir, blurAmt, chromaAmt)
    : texture(uTo, uv).rgb;

  vec3 col = mix(colFrom, colTo, mixT);

  // Sculpted Fresnel specular meniscus + subtle iridescent ribbon along the liquid lens slope
  float leadRim = exp(-pow((normD - 0.24) * 3.8, 2.0)) * env;
  float trailRim = exp(-pow((normD + 0.28) * 3.1, 2.0)) * env;
  float coreGlow = pow(swell, 2.1);
  float causticWave = 0.5 + 0.5 * sin((uv.x * 8.0 + uv.y * 6.5) + uTime * 2.8 + fbm(uv * 4.5) * 3.8);

  vec3 spectral = mix(uTintA, uTintB, clamp(0.5 - normD * 0.75 + causticWave * 0.18, 0.0, 1.0));
  vec3 specWhite = mix(spectral, uTintC, 0.62);

  // Clean optical glow: luminous specular sheen on dark grounds, crisp chromatic tint on light paper
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float darkBoost = mix(1.0, 0.45, smoothstep(0.35, 0.88, luma));
  vec3 sheen = spectral * (trailRim * 0.34 + coreGlow * 0.22 * (0.75 + 0.25 * causticWave))
             + specWhite * (leadRim * 0.52);
  // Subtle chromatic glaze on bright paper so the liquid ribbon stays visible over white/bone surfaces too
  vec3 lightGlaze = mix(col, mix(col, spectral, 0.22), (leadRim * 0.55 + trailRim * 0.35) * uBloom * smoothstep(0.45, 0.92, luma));
  col = lightGlaze + sheen * uBloom * darkBoost;

  // Optional ultra-fine high-DPI Asciify photonic micro-dither / micro-glyph shimmer inside the caustic crest
  float rim = max(leadRim, trailRim * 0.85);
  if (uMark > 0 && swell > 0.04) {
    vec2 px = gl_FragCoord.xy;
    float glint = 0.0;
    if (uMark == 1) {
      float b = bayer8(ivec2(floor(px / 2.0)));
      glint = step(b, rim * 0.82 + coreGlow * 0.24) * rim;
    } else if (uMark == 2) {
      float n = ign(floor(px / 1.5) + uTime * 41.0);
      glint = step(n, rim * 0.76 + coreGlow * 0.22) * rim;
    } else if (uMark == 3) {
      glint = microGlyph(px, rim * 0.92) * rim;
    } else if (uMark == 4) {
      vec2 f = fract(px / 4.0) - 0.5;
      glint = smoothstep(0.36 * rim, 0.08, length(f)) * rim;
    }
    col = mix(col, min(vec3(1.0), col + specWhite * 0.52 + vec3(0.08)), glint * 0.44);
  } else if (swell > 0.02) {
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

/**
 * Zero-dependency Retina DOM-to-Canvas compositor.
 * Paints background fills, gradients, borders, <img> (with object-fit & CSS filters),
 * live <canvas> elements, and Range-measured exact wrapped typography into a crisp texture.
 */
function captureElementToCanvas(
  root: HTMLElement,
  target: HTMLCanvasElement,
  dpr: number,
): boolean {
  const rootRect = root.getBoundingClientRect();
  const w = Math.max(1, Math.round(rootRect.width));
  const h = Math.max(1, Math.round(rootRect.height));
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

  // Inherit opaque backdrop from nearest ancestor so transparent containers never flash white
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

    // Clip overflowing children cleanly (essential for object-fit: cover media frames & rounded cards)
    const clips = el !== root && (cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowX === 'hidden' || radius > 1);
    if (clips) {
      roundedRectPath(ctx, x, y, r.width, r.height, radius);
      ctx.clip();
    }

    // 1. Element background fill
    if (isVisibleBg(cs.backgroundColor)) {
      roundedRectPath(ctx, x, y, r.width, r.height, radius);
      ctx.fillStyle = cs.backgroundColor;
      ctx.fill();
    }

    // 2. Simple linear-gradient background (supports vertical/horizontal editorial fades)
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

    // 3. Borders (top divider lines & pills)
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

    // 4. Images (preserving object-fit: cover / contain, CSS filter & mix-blend-mode)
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

    // 5. Embedded <canvas> (live WebGL2 / Studio dither canvases!)
    if (el.tagName === 'CANVAS') {
      const c = el as HTMLCanvasElement;
      if (c.width > 0 && c.height > 0) {
        try {
          ctx.drawImage(c, x, y, r.width, r.height);
        } catch {
          // Ignore tainted canvases safely
        }
      }
    }

    // 6. Child nodes in paint order (Text nodes + child Elements)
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
        ctx.textBaseline = 'top';
        const letterSpacing = cs.letterSpacing && cs.letterSpacing !== 'normal' ? cs.letterSpacing : '0px';
        if ('letterSpacing' in ctx) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = letterSpacing;
        }

        if (range) {
          // Split wrapped lines precisely by measuring character-by-character Range Y breaks
          const lines: { text: string; left: number; top: number }[] = [];
          let lineStart = 0;
          let lastTop = Number.NaN;
          let lineLeft = x;
          const len = rawText.length;

          // Collapse HTML whitespace as browser does while tracking indices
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
              lineLeft = cr.left;
              lineStart = i;
            } else if (Math.abs(cr.top - lastTop) > fontSize * 0.45) {
              const seg = rawText.slice(lineStart, i).replace(/\s+/g, ' ').trim();
              if (seg) lines.push({ text: seg, left: lineLeft - rootRect.left, top: lastTop - rootRect.top });
              lastTop = cr.top;
              lineLeft = cr.left;
              lineStart = i;
            }
          }
          if (!Number.isNaN(lastTop)) {
            const seg = rawText.slice(lineStart).replace(/\s+/g, ' ').trim();
            if (seg) lines.push({ text: seg, left: lineLeft - rootRect.left, top: lastTop - rootRect.top });
          }

          for (const ln of lines) {
            const out = applyTextTransform(ln.text, cs.textTransform);
            ctx.fillText(out, ln.left, ln.top + fontSize * 0.08);
          }
        } else {
          const out = applyTextTransform(rawText.replace(/\s+/g, ' ').trim(), cs.textTransform);
          ctx.fillText(out, x, y);
        }
      }
    }

    // 7. Replicate subtle horizontal/vertical media fade mask on `.wv-scene-media`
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
  loc: Record<string, WebGLUniformLocation | null>;
  destroy(): void;
}

function createWaveGl(): WaveGl | null {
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
    preserveDrawingBuffer: false,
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
  if (!vao || !texFrom || !texTo) {
    gl.deleteProgram(prog);
    return null;
  }

  const names = [
    'uFrom', 'uTo', 'uRes', 'uProgress', 'uTime', 'uDir', 'uReverse', 'uOrigin',
    'uBand', 'uCurvature', 'uTurbulence', 'uRefraction', 'uBlur', 'uChromatic',
    'uBloom', 'uMark', 'uTintA', 'uTintB', 'uTintC',
  ];
  const loc: Record<string, WebGLUniformLocation | null> = {};
  for (const n of names) loc[n] = gl.getUniformLocation(prog, n);

  return {
    canvas,
    gl,
    prog,
    vao,
    texFrom,
    texTo,
    loc,
    destroy() {
      gl.deleteTexture(texFrom);
      gl.deleteTexture(texTo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      canvas.remove();
    },
  };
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
  glass: 0,
  bayer: 1,
  'blue-noise': 2,
  glyph: 3,
  dot: 4,
};

/**
 * Continuous HiDPI WebGL2 optical wave transition for screens, cards, tabs, and theme switches.
 * Captures outgoing & incoming DOM views cleanly, then bends, blurs, and chromatically disperses
 * the outgoing view straight into the incoming view with zero empty frames and zero dependencies.
 */
export function waveTransition(
  element: HTMLElement,
  options: WaveTransitionOptions = {},
): WaveTransitionHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  let engine: WaveGl | null = null;
  let fromCanvas: HTMLCanvasElement | null = null;
  let toCanvas: HTMLCanvasElement | null = null;
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;
  let rafId = 0;
  let destroyed = false;

  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());

  const ensurePosition = () => {
    if (typeof getComputedStyle === 'function') {
      const pos = getComputedStyle(element).position;
      if (!pos || pos === 'static') element.style.position = 'relative';
    }
  };

  const ensureGl = (): WaveGl | null => {
    if (destroyed) return null;
    if (engine) return engine;
    engine = createWaveGl();
    if (!engine) return null;
    ensurePosition();
    element.appendChild(engine.canvas);
    fromCanvas = document.createElement('canvas');
    toCanvas = document.createElement('canvas');
    return engine;
  };

  // Eagerly attach the WebGL2 overlay canvas on supported environments so first swap is instantaneous
  if (typeof document !== 'undefined') {
    ensureGl();
  }

  const resolveTints = (
    palette: WavePalette,
    dark: boolean,
  ): [[number, number, number], [number, number, number], [number, number, number]] => {
    let stops: string[];
    if (palette === 'ink') {
      const ink = resolveColor('--ascii-ink-strong', element) ?? (dark ? '#e6e2da' : '#1b1a18');
      stops = [ink, ink, '#ffffff'];
    } else if (Array.isArray(palette) && palette.length >= 2) {
      stops = palette.map((c) => resolveColor(c, element) ?? c);
    } else {
      const preset = WAVE_PALETTES[palette as keyof typeof WAVE_PALETTES] ?? WAVE_PALETTES.prism;
      stops = [...(dark ? preset.dark : preset.light)];
    }
    const a = parseHexToVec3(stops[0] ?? '#6f42e8', [0.43, 0.26, 0.91]);
    const b = parseHexToVec3(stops[Math.floor(stops.length * 0.5)] ?? '#e86a40', [0.91, 0.42, 0.25]);
    const c = parseHexToVec3(stops[stops.length - 1] ?? '#fff6e0', [1, 0.96, 0.88]);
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
    },
  ) => {
    const g = ensureGl();
    if (!g || !fromCanvas || !toCanvas || reduced() || g.gl.isContextLost()) {
      await render();
      return;
    }

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const okFrom = captureElementToCanvas(element, fromCanvas, dpr);
    if (!okFrom) {
      await render();
      return;
    }

    const { gl, prog, vao, texFrom, texTo, loc, canvas } = g;
    const w = fromCanvas.width;
    const h = fromCanvas.height;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    // Upload uFrom and show static Frame 0 immediately so the DOM swap underneath is 100% invisible
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texFrom);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fromCanvas);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texTo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fromCanvas);

    const o = state.current;
    const dir = override?.direction ?? o.direction;
    const dirId = dir === 'vertical' ? 1 : dir === 'radial' ? 2 : 0;
    const rev = (override?.reverse ?? o.reverse) ? 1 : 0;
    const palette = override?.palette ?? o.palette;
    const mark = override?.mark ?? o.mark;
    const [ox, oy] = originNorm(override?.origin ?? o.origin);
    const [tA, tB, tC] = resolveTints(palette, isDark(element));
    const duration = Math.max(240, o.duration);

    const drawFrame = (progress: number, elapsedSec: number) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform1i(loc.uFrom, 0);
      gl.uniform1i(loc.uTo, 1);
      gl.uniform2f(loc.uRes, canvas.width, canvas.height);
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
      gl.uniform3f(loc.uTintA, tA[0], tA[1], tA[2]);
      gl.uniform3f(loc.uTintB, tB[0], tB[1], tB[2]);
      gl.uniform3f(loc.uTintC, tC[0], tC[1], tC[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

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
      delete element.dataset.wave;
      throw err;
    }

    if (destroyed) return;
    await nextPaint();
    if (destroyed) return;
    await waitImages(element, 260);
    if (destroyed) return;

    // Capture incoming view underneath the opaque Frame-0 overlay
    captureElementToCanvas(element, toCanvas, dpr);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texTo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, toCanvas);

    await new Promise<void>((resolve) => {
      const start = performance.now();
      const tick = (now: number) => {
        if (destroyed) {
          resolve();
          return;
        }
        const elapsed = now - start;
        const p = clamp01(elapsed / duration);
        drawFrame(p, elapsed / 1000);
        if (p < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          rafId = 0;
          resolve();
        }
      };
      rafId = requestAnimationFrame(tick);
    });

    if (!destroyed) {
      canvas.style.display = 'none';
      delete element.dataset.wave;
    }
  };

  const surfaceShim = { field: null, play() {}, pause() {}, destroy() {} } as unknown as Parameters<typeof handle>[0] extends () => infer R ? NonNullable<R> : never;

  return handle(
    () => (engine && !destroyed ? surfaceShim : null),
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
      engine?.destroy();
      engine = null;
      if (fromCanvas) fromCanvas.width = fromCanvas.height = 1;
      if (toCanvas) toCanvas.width = toCanvas.height = 1;
      fromCanvas = toCanvas = null;
      delete element.dataset.wave;
    },
  );
}

export const WAVE_TRANSITION_DEFAULTS = DEFAULTS;
