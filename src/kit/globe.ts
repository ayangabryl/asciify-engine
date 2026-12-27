import type { GlyphFieldOptions } from '../field';
import { clamp, handle, hexRgb, isDark, kitNow, mountSurface, resolveColor, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { isLand } from './land';
import {
  findGlobeCountry,
  GLOBE_COUNTRIES,
  globeAtlasGrid,
  globeCountryAt,
  globeCountryIdAt,
  isAtlasLand,
  type GlobeCountry,
} from './globe-atlas';
import {
  createGlobeDial,
  type GlobeDialCallbacks,
  type GlobeDialController,
  type GlobeDialItem,
  type GlobeDialOptions,
} from './globe-dial';
import { paintRetinaAsciiSphere, paintRetinaBrailleSphere, paintRetinaHalftoneSphere } from './globe-modes';
import { createGlobeOpticalGl, type GlobeOpticalGl, type GlobeOpticalMode } from './globe-optical-gl';

export { GLOBE_COUNTRIES, findGlobeCountry, globeCountryAt };
export type { GlobeCountry, GlobeDialItem, GlobeDialOptions };

export interface GlobePoint {
  lat: number;
  lon: number;
}

export interface GlobeMarker extends GlobePoint {
  /** Optional city or region label for accessible readouts and tooling. */
  label?: string;
  /** Optional hex accent colour for this marker's beacon and ring. */
  color?: string;
  /** Relative beacon scale (default 1). */
  size?: number;
}

export interface GlobeArc {
  from: GlobePoint;
  to: GlobePoint;
  /** Optional hex accent colour for this great-circle route and traveling comet pulse. */
  color?: string;
}

export type GlobeMode = 'dots' | 'ascii' | 'braille' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk';
export type GlobeLayout = 'full' | 'dome';
export type GlobeHover = 'lift' | 'glow' | 'ripple' | false;

export interface GlobeRippleOptions {
  /** Ripple duration in ms. Default 1350. */
  duration?: number;
  /** Wave amplitude / intensity (0.2 to 2.0). Default 1. */
  strength?: number;
  /** Optional hex colour override for this ripple wave. */
  color?: string;
  /** Angular half-width of the primary wave crest in radians. Default 0.105. */
  width?: number;
}

export interface GlobeClickEvent {
  lat: number;
  lon: number;
  /** Country at the clicked coordinates, if over land. */
  country?: GlobeCountry;
  /** Closest marker within hit radius, if clicked near a marker. */
  marker?: GlobeMarker;
}

export interface GlobeOptions extends KitOptions {
  /** Degrees a second the globe turns, eastward as the Earth does (land drifts right); negative turns it the other way, 0 holds it. Default 6. */
  speed?: number;
  /** Longitude facing the viewer at the start, in degrees. Default -30 (the Americas and the Atlantic). */
  lon?: number;
  /** Tilt toward the viewer in degrees; positive shows more of the north. Default 18. */
  tilt?: number;
  /** Where land is, as a tone from 0 to 1 (or a boolean) for a latitude and longitude in degrees. Default the built-in 0.333° Natural Earth 1:50m world atlas. */
  land?: (lat: number, lon: number) => number | boolean;
  /** Latitude and longitude lines every this many degrees; 0 for none. Default 0 (clean sculptural dot matrix; set e.g. 15 for hairline meridians). */
  graticule?: number;
  /** Places marked with a bright pinpoint beacon and expanding radar ring. */
  points?: GlobePoint[];
  /** Rich markers (superset of `points` with optional `label`, `color`, and `size`). */
  markers?: GlobeMarker[];
  /** Explicit great-circle network arcs with animated traveling pulses. When omitted, `markers`/`points` connect in order. */
  arcs?: GlobeArc[];
  /** Matte terracotta / editorial accent colour for selected countries, optional drop pin, markers, and network arcs (default `'#e45a22'`). */
  accent?: string;
  /** Atmospheric rim stroke intensity, 0 to 1. Default 0 in `dots` mode (clean dot-matrix horizon without artificial outline). */
  atmosphere?: number;
  /** High-level optical render mode: `'dots'` (crisp 1-bit Retina micro-stipple sphere), `'ascii'`, `'braille'`, `'halftone'`, `'mercury'`, `'prism'`, `'foil'`, or `'silk'`. Default `'dots'`. */
  mode?: GlobeMode;
  /** Alias for `mode` (optical surface finish). */
  finish?: GlobeMode;
  /** Alias for `mode` (`'dot'` maps to `'dots'`, `'glyph'` maps to `'ascii'`). */
  mark?: GlobeMode | 'dot' | 'glyph';
  /** Framing layout: `'full'` (centered complete sphere, default) or `'dome'` (monumental upper hemisphere rising from the bottom edge). */
  layout?: GlobeLayout;
  /** Highlight a country by ISO alpha-2 code (`'US'`, `'JP'`, `'RU'`, `'CN'`) or name (`'Japan'`), flooding its Natural Earth borders in `accent`. */
  country?: string | null;
  /** Interactive 3D geodesic physical impact-wave shockwaves on click, country selection, and `focus()`. Default true. */
  ripple?: boolean | GlobeRippleOptions;
  /** Override colour for geodesic ripple waves (defaults to `accent` or ink). */
  rippleColor?: string;
  /** Pointer hover response across the 3D sphere: `'lift'` (3D radial lift + sheen, default), `'glow'`, `'ripple'` (micro-wave wake), or `false`. */
  hover?: GlobeHover;
  /** Optional sparse ocean micro-dots. Default false (ghostly far-hemisphere land defines the 3D sphere silhouette through dark oceans). */
  oceanDots?: boolean | number;
  /** Click any country directly on the sphere to highlight its borders and trigger a 3D impact shockwave. Default true when `dial` or `country` is used. */
  selectOnClick?: boolean;
  /** Render a refined architectural drop pin on the selected country or focused point. Default false (opt in with `pin: true`). */
  pin?: boolean;
  /** Optional curved radial country / location switcher orbiting the globe rim (wheel, click, arrow keys, type-to-jump). */
  dial?: boolean | GlobeDialOptions;
  /** Called when the visitor clicks anywhere on the 3D sphere. */
  onClick?: (event: GlobeClickEvent) => void;
  /** Called when the highlighted country changes (via click, dial, or `selectCountry()`). */
  onCountrySelect?: (country: GlobeCountry | null) => void;
  /** Called as the pointer moves over or leaves the 3D sphere. */
  onHover?: (event: GlobeClickEvent | null) => void;
  /** How strongly the far side's land shows through the near side's ocean, 0 to 1. Default 0.16. */
  backside?: number;
  /** The globe's diameter as a share of the element's shorter side (or span in `dome` layout). Default 0.92. */
  size?: number;
  /** Drag to turn it (2-axis longitude + latitude tilt), with smooth momentum. Default true. */
  drag?: boolean;
  /** Read to assistive technology. Without one the globe is decoration. */
  label?: string;
  /**
   * `sphere` (default) sets the land's dots on the globe itself, in crisp latitude rows that crowd naturally toward the rim,
   * with 3D geodesic ripples and exact country borders. `field` draws the globe as tones through the field's marks (`look.mark`).
   */
  dots?: 'sphere' | 'field';
  /** For `dots: 'sphere'`: CSS pixels between neighbouring dots where the globe faces you. Default ~2.6–3.4 CSS px micro-stipple. */
  spacing?: number;
}

export interface GlobeHandle extends KitHandle<GlobeOptions> {
  /** Turns the globe until `lon` (and `lat`, when given, through the tilt) faces the viewer. */
  rotateTo(lon: number, lat?: number): void;
  /** Smoothly focuses the camera on geographic `(lat, lon)` coordinates and launches an arrival ripple when enabled. */
  focus(lat: number, lon: number): void;
  /** Fires a 3D geodesic ripple shockwave radiating from geographic `(lat, lon)`. */
  ripple(lat: number, lon: number, options?: GlobeRippleOptions): void;
  /** Ergonomic alias for `ripple(lat, lon, options)`. */
  pulse(lat: number, lon: number, options?: GlobeRippleOptions): void;
  /** Selects and highlights a country by ISO code (`'US'`, `'JP'`) or name (`'Japan'`), or clears selection with `null`. */
  selectCountry(codeOrName: string | null, options?: { focus?: boolean; ripple?: boolean }): GlobeCountry | null;
  /** Switches optical render mode live (`'dots' | 'ascii' | 'braille' | 'halftone' | 'mercury' | 'prism' | 'foil' | 'silk'`). */
  setMode(mode: GlobeMode): void;
  /** Switches framing layout live (`'full' | 'dome'`). */
  setLayout(layout: GlobeLayout): void;
  /** The longitude facing the viewer now. */
  readonly lon: number;
  /** Current vertical latitude tilt in degrees. */
  readonly tilt: number;
  /** Active optical render mode. */
  readonly mode: GlobeMode;
  /** Active framing layout (`'full' | 'dome'`). */
  readonly layout: GlobeLayout;
  /** Currently selected & highlighted country, if any. */
  readonly country: GlobeCountry | null;
}

interface ActiveRipple {
  ox: number;
  oy: number;
  oz: number;
  lat: number;
  lon: number;
  startedAt: number;
  duration: number;
  strength: number;
  width: number;
  rgb: [number, number, number];
}

interface ActivePin {
  lat: number;
  lon: number;
  droppedAt: number;
  rgb: [number, number, number];
}

interface HoverState {
  ox: number;
  oy: number;
  oz: number;
  strength: number;
  active: boolean;
  lastRippleAt: number;
  lastX: number;
  lastY: number;
}

interface AtlasDotSet {
  /** Earth-fixed unit vectors [x0, y0, z0, ...] for every land dot. */
  landXyz: Float32Array;
  /** 1-based country ID per land dot (1..200, 255 = Antarctica / other land). */
  landIds: Uint8Array;
  /** Earth-fixed unit vectors [x0, y0, z0, ...] for sparse ocean micro-dots. */
  oceanXyz: Float32Array;
}

const DEFAULTS = {
  speed: 6,
  lon: -30,
  tilt: 18,
  graticule: 0,
  backside: 0.16,
  size: 0.92,
  drag: true,
  dots: 'sphere' as 'sphere' | 'field',
  mode: 'dots' as GlobeMode,
  layout: 'full' as GlobeLayout,
  atmosphere: 0,
  ripple: true as boolean | GlobeRippleOptions,
  hover: 'lift' as GlobeHover,
  oceanDots: false as boolean | number,
  pin: false,
};

const RAD = Math.PI / 180;
const HALF_PI = Math.PI * 0.5;
const CAM_D = 3.6;
const PERSP_NORM = Math.sqrt(CAM_D * CAM_D - 1);
const FRONT_PERSP = PERSP_NORM / (CAM_D - 1);
const HORIZON_VZ = 1 / CAM_D;
const WAVE_DISP = 0.125;
const MAX_BRAILLE_SOURCE = 420;
const MAX_FIELD_SOURCE = 340;
const MAX_SPHERE = 2880;
const MAX_RIPPLES = 6;
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

const BLACK_RGBA_U32 = (() => {
  const b = new Uint8ClampedArray([0, 0, 0, 255]);
  return new Uint32Array(b.buffer)[0];
})();

// Abramowitz & Stegun 4.4.45 minimax approximation: max error < 6.8e-5 rad (< 0.004°, 85x finer than the 0.333° atlas)
function fastAsin(x: number): number {
  const ax = x < 0 ? -x : x;
  const c = ax > 1 ? 1 : ax;
  const r = HALF_PI - Math.sqrt(1 - c) * (1.5707288 + c * (-0.2121144 + c * (0.0742610 - c * 0.0187293)));
  return x < 0 ? -r : r;
}

// 3-term minimax atan2 across all 4 quadrants: max error < 6.1e-4 rad (< 0.035°, 9.5x finer than the 0.333° atlas)
function fastAtan2(y: number, x: number): number {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  if (ax >= ay) {
    const z = y / x;
    const z2 = z * z;
    let a = z * (0.995354 - z2 * (0.288679 - 0.079331 * z2));
    if (x < 0) a += y < 0 ? -Math.PI : Math.PI;
    return a;
  }
  const z = x / y;
  const z2 = z * z;
  return (y > 0 ? HALF_PI : -HALF_PI) - z * (0.995354 - z2 * (0.288679 - 0.079331 * z2));
}

interface PreparedRipple {
  ox: number;
  oy: number;
  oz: number;
  front: number;
  invW: number;
  decay: number;
  minCos: number;
  maxCos: number;
}

function latLonToUnit(latDeg: number, lonDeg: number): [number, number, number] {
  const la = latDeg * RAD;
  const lo = lonDeg * RAD;
  const cl = Math.cos(la);
  return [cl * Math.sin(lo), Math.sin(la), cl * Math.cos(lo)];
}

/** Computes sphere radius & center for `'full'` or `'dome'` layouts in any coordinate space (CSS px or device px). */
export function globeGeometry(w: number, h: number, size: number, layout: GlobeLayout = 'full', dialReserve = 0) {
  if (layout === 'dome') {
    const topRoom = dialReserve > 0 ? Math.min(h * 0.24, dialReserve) : Math.min(h * 0.08, 28);
    const R = Math.min(w * 0.56, Math.max(40, h - topRoom) * 1.18) * size;
    return { cx: w / 2, cy: topRoom + R, R };
  }
  const R = (Math.min(w, h) / 2) * size;
  return { cx: w / 2, cy: h / 2, R };
}

/** Converts a 2D pixel coordinate `(x, y)` on the perspective 3D sphere back into geographic `(lat, lon)` and Earth-fixed unit vector. */
export function globeUnproject(
  x: number,
  y: number,
  centre: number,
  tilt: number,
  w: number,
  h: number,
  size: number,
  layout: GlobeLayout = 'full',
  dialReserve = 0,
): { lat: number; lon: number; x0: number; y0: number; z0: number } | null {
  const { cx, cy, R } = globeGeometry(w, h, size, layout, dialReserve);
  if (R <= 0) return null;
  const u = (x - cx) / R;
  const v = (cy - y) / R;
  const r2 = u * u + v * v;
  if (r2 > 1) return null;
  // Exact analytical ray-sphere inverse for perspective camera at (0, 0, CAM_D) normalized to apparent radius R
  const invS = 1 / PERSP_NORM;
  const a = u * invS;
  const b = v * invS;
  const q = a * a + b * b;
  const t = (CAM_D - Math.sqrt(Math.max(0, 1 - r2))) / (1 + q);
  const vx = a * t;
  const vy = b * t;
  const vz = CAM_D - t;
  const ct = Math.cos(tilt * RAD);
  const st = Math.sin(tilt * RAD);
  const wy = vy * ct + vz * st;
  const wz = -vy * st + vz * ct;
  const c0 = centre * RAD;
  const cosC = Math.cos(c0);
  const sinC = Math.sin(c0);
  const x0 = vx * cosC + wz * sinC;
  const z0 = -vx * sinC + wz * cosC;
  const lat = Math.asin(clamp(wy, -1, 1)) / RAD;
  const lon = wrap(Math.atan2(x0, z0) / RAD);
  return { lat, lon, x0, y0: wy, z0 };
}

/** Precomputes active ripple envelopes & cosine bounds once per frame so 85%+ of dots reject in 3 multiplications. */
function prepareRipples(ripples: readonly ActiveRipple[], now: number): PreparedRipple[] {
  const out: PreparedRipple[] = [];
  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i];
    const age = (now - rip.startedAt) / rip.duration;
    if (age < 0 || age >= 1) continue;
    // Physical shockwave sweeps cleanly across the visible hemisphere (0 -> 0.85π over duration)
    const progress = Math.pow(age, 1.18);
    const front = progress * Math.PI * 0.85;
    const w0 = rip.width;
    const rise = age < 0.05 ? age / 0.05 : 1;
    const decay = rise * Math.pow(1 - age, 1.05) * rip.strength;
    const minTheta = front - w0 * 6.0;
    const maxTheta = front + w0 * 3.5;
    out.push({
      ox: rip.ox,
      oy: rip.oy,
      oz: rip.oz,
      front,
      invW: 1 / w0,
      decay,
      minCos: maxTheta >= Math.PI ? -1.01 : Math.cos(maxTheta),
      maxCos: minTheta <= 0 ? 1.01 : Math.cos(minTheta),
    });
  }
  return out;
}

/**
 * Evaluates physical 3D impact-wave radial displacement AND analytical Earth-space normal perturbation
 * (`dWave/dTheta` along the geodesic direction from each ripple origin) for true 3D ridge/trough shading.
 */
function evaluateWaveWithSlope(
  x0: number,
  y0: number,
  z0: number,
  prepared: readonly PreparedRipple[],
  hover: HoverState | null,
  out: [number, number, number, number], // [wave, dnx, dny, dnz]
) {
  let wave = 0;
  let dnx = 0;
  let dny = 0;
  let dnz = 0;

  for (let i = 0; i < prepared.length; i++) {
    const rip = prepared[i];
    const cosTheta = x0 * rip.ox + y0 * rip.oy + z0 * rip.oz;
    if (cosTheta < rip.minCos || cosTheta > rip.maxCos) continue;
    const clampedCos = cosTheta > 1 ? 1 : cosTheta < -1 ? -1 : cosTheta;
    const theta = HALF_PI - fastAsin(clampedCos);
    const u = (theta - rip.front) * rip.invW;

    // 3-part physical elastic shockwave: crisp leading crest + deep shadow trough + gentle secondary trailing wave
    const g1 = Math.exp(-0.5 * u * u);
    const u2 = (u + 1.65) * 1.1111111; // / 0.90
    const g2 = -0.58 * Math.exp(-0.5 * u2 * u2);
    const u3 = (u + 3.20) * 0.952381;  // / 1.05
    const g3 = 0.30 * Math.exp(-0.5 * u3 * u3);

    const dec = rip.decay;
    wave += (g1 + g2 + g3) * dec;

    // Exact analytical derivative dWave/dTheta for Lambertian wave-slope normal perturbation
    const d1 = -u * g1;
    const d2 = -(u2 * 1.1111111) * g2;
    const d3 = -(u3 * 0.952381) * g3;
    const dWaveDTheta = (d1 + d2 + d3) * rip.invW * dec;
    const sinSq = 1 - clampedCos * clampedCos;
    if (sinSq > 1e-8) {
      const scale = (WAVE_DISP * dWaveDTheta) / Math.sqrt(sinSq);
      dnx -= scale * (x0 * clampedCos - rip.ox);
      dny -= scale * (y0 * clampedCos - rip.oy);
      dnz -= scale * (z0 * clampedCos - rip.oz);
    }
  }

  if (hover && hover.strength > 0.01) {
    const cosH = x0 * hover.ox + y0 * hover.oy + z0 * hover.oz;
    if (cosH > 0.96) {
      const cH = cosH > 1 ? 1 : cosH;
      const thetaH = HALF_PI - fastAsin(cH);
      const invSig2 = 1 / (0.095 * 0.095);
      const hFall = Math.exp(-0.5 * thetaH * thetaH * invSig2) * hover.strength * 0.32;
      wave += hFall;
      const sinSqH = 1 - cH * cH;
      if (sinSqH > 1e-8) {
        const dhH = -WAVE_DISP * thetaH * invSig2 * hFall;
        const scaleH = dhH / Math.sqrt(sinSqH);
        dnx -= scaleH * (x0 * cH - hover.ox);
        dny -= scaleH * (y0 * cH - hover.oy);
        dnz -= scaleH * (z0 * cH - hover.oz);
      }
    }
  }

  out[0] = clamp(wave, -0.75, 1.35);
  out[1] = dnx;
  out[2] = dny;
  out[3] = dnz;
}

/** One frame of the globe as sculpted 3D tones or full-RGB source pixels for ASCII / 2x4 Braille / Halftone / Mercury / Prism / Foil / Silk modes. Exported for tests. */
export function globeFrame(
  image: ImageData,
  centre: number,
  tilt: number,
  size: number,
  land: (lat: number, lon: number) => number,
  graticule: number,
  backside: number,
  extra?: {
    layout?: GlobeLayout;
    dialReserve?: number;
    ripples?: readonly ActiveRipple[];
    now?: number;
    hover?: HoverState | null;
    selectedCountryId?: number;
    countryFloodCos?: number;
    countryOrigin?: [number, number, number] | null;
    useAtlas?: boolean;
    useSourceRgb?: boolean;
    darkSurface?: boolean;
    inkRgb?: [number, number, number];
    accentRgb?: [number, number, number];
  },
) {
  const { width: w, height: h, data } = image;
  const { cx, cy, R } = globeGeometry(w, h, size, extra?.layout ?? 'full', extra?.dialReserve ?? 0);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const c0 = centre * RAD, cosC = Math.cos(c0), sinC = Math.sin(c0);
  const ripples = extra?.ripples ?? [];
  const now = extra?.now ?? 0;
  const hover = extra?.hover ?? null;
  const prepared = ripples.length > 0 ? prepareRipples(ripples, now) : [];
  const hasWaves = prepared.length > 0 || (hover !== null && hover.strength > 0.01);
  const selId = extra?.selectedCountryId ?? 0;
  const floodCos = extra?.countryFloodCos ?? -1.1;
  const cOrig = extra?.countryOrigin ?? null;
  const useAtlas = extra?.useAtlas ?? false;
  const waveOut: [number, number, number, number] = [0, 0, 0, 0];

  // High-craft perspective + 3D physical impact-wave + full-RGB country highlight path for live globe() rendering
  if (useAtlas) {
    const grid = globeAtlasGrid();
    const AW = 1080;
    const AH = 540;
    const useSourceRgb = extra?.useSourceRgb ?? false;
    const darkSurface = extra?.darkSurface ?? true;
    const [ir, ig, ib] = extra?.inkRgb ?? [236, 232, 223];
    const [ar, ag, ab] = extra?.accentRgb ?? [228, 90, 34];
    const invS = 1 / PERSP_NORM;
    const invFrontSpan = 1 / (1 - HORIZON_VZ);
    const invR = 1 / Math.max(1, R);
    const invPi = 1 / Math.PI;
    const halfInvPi = 0.5 * invPi;
    const dialRes = extra?.dialReserve ?? 0;
    // Allow subtle rim swell during active waves (tightly bounded when dial orbits the rim)
    const maxRimR = hasWaves ? (dialRes > 0 ? 1.018 : 1.075) : 1;
    const maxRimR2 = maxRimR * maxRimR;

    // Exact same studio key light & Blinn-Phong half-vector as dots mode
    const lx = 0.22, ly = 0.56, lz = 0.799;
    const hx = 0.122, hy = 0.311, hz = 0.943;

    // Luminous warm specular highlight target for selected terracotta wave crests (full saturated (ar, ag, ab) base — zero muddy over-normalization)
    const hiR = Math.min(255, ar * 0.22 + 216);
    const hiG = Math.min(255, ag * 0.24 + 194);
    const hiB = Math.min(255, ab * 0.24 + 174);
    const peakAR = Math.min(255, ar * 1.38);
    const peakAG = Math.min(255, ag * 1.38);
    const peakAB = Math.min(255, ab * 1.38);
    const inkMax = Math.max(ir, ig, ib, 1);
    const inkNR = (ir / inkMax) * 255;
    const inkNG = (ig / inkMax) * 255;
    const inkNB = (ib / inkMax) * 255;
    // Delicate far-hemisphere land calibrated just above GlyphField contrast floor while oceans stay 100% pure dark void
    const backFloor = backside > 0 ? (darkSurface ? 0.17 : 0.15) : 0;
    const backSpan = backside * (darkSurface ? 0.28 : 0.24);

    // Bulk-zero entire frame to opaque black [0,0,0,255] via 32-bit fill (20x faster than per-pixel byte clears)
    if ((data.byteOffset & 3) === 0) {
      new Uint32Array(data.buffer, data.byteOffset, w * h).fill(BLACK_RGBA_U32);
    } else {
      for (let i = 0, len = w * h * 4; i < len; i += 4) {
        data[i] = data[i + 1] = data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }

    const boundR = R * maxRimR;
    const minY = Math.max(0, Math.floor(cy - boundR - 1));
    const maxY = Math.min(h - 1, Math.ceil(cy + boundR + 1));
    const minX = Math.max(0, Math.floor(cx - boundR - 1));
    const maxX = Math.min(w - 1, Math.ceil(cx + boundR + 1));

    const lookupGrid = (x0: number, y0: number, z0: number) => {
      const lat = fastAsin(y0);
      const lon = fastAtan2(x0, z0);
      let py = Math.floor((0.5 - lat * invPi) * AH);
      if (py < 0) py = 0; else if (py >= AH) py = AH - 1;
      let px = Math.floor((0.5 + lon * halfInvPi) * AW);
      if (px < 0) px += AW; else if (px >= AW) px -= AW;
      return grid[py * AW + px];
    };

    for (let y = minY; y <= maxY; y++) {
      const v0 = (cy - y - 0.5) * invR;
      const v02 = v0 * v0;
      if (v02 > maxRimR2) continue;

      const spanX = Math.sqrt(maxRimR2 - v02) * R;
      const rowMinX = Math.max(minX, Math.floor(cx - spanX - 1));
      const rowMaxX = Math.min(maxX, Math.ceil(cx + spanX + 1));
      const rowOff = y * w;

      for (let x = rowMinX; x <= rowMaxX; x++) {
        const u0 = (x + 0.5 - cx) * invR;
        const r2 = u0 * u0 + v02;
        if (r2 > maxRimR2) continue;

        // First-pass perspective ray-sphere hit (clamped cleanly to unit disc for rim-swell evaluation)
        let u = u0, v = v0, rr2 = r2;
        if (rr2 > 1) {
          const invSr = 0.9995 / Math.sqrt(rr2);
          u *= invSr; v *= invSr; rr2 = 0.999;
        }
        const a0 = u * invS, b0 = v * invS, q0 = a0 * a0 + b0 * b0;
        const disc0 = Math.sqrt(Math.max(0, 1 - rr2));
        const tNear0 = (CAM_D - disc0) / (1 + q0);
        let vx = a0 * tNear0, vy = b0 * tNear0, vz = CAM_D - tNear0;
        let wy = vy * ct + vz * st, wz = -vy * st + vz * ct;
        let x0 = vx * cosC + wz * sinC, y0 = wy, z0 = -vx * sinC + wz * cosC;

        let wave = 0, dnx = 0, dny = 0, dnz = 0;
        let hitFront = r2 <= 1;

        if (hasWaves) {
          evaluateWaveWithSlope(x0, y0, z0, prepared, hover, waveOut);
          wave = waveOut[0]; dnx = waveOut[1]; dny = waveOut[2]; dnz = waveOut[3];
          if (wave !== 0) {
            const edgeDist0 = Math.max(0, vz - HORIZON_VZ);
            const et = clamp(edgeDist0 / 0.24);
            const edgeTaper = (dialRes > 0 ? 0.14 : 0.24) + (dialRes > 0 ? 0.86 : 0.76) * et * et * (3 - 2 * et);
            const dispR = 1 + WAVE_DISP * wave * edgeTaper;
            // Inverse-project screen coordinates inward by the 3D radial bulge so continents & coastlines visibly warp in 3D!
            const invDisp = 1 / dispR;
            const ud = u0 * invDisp, vd = v0 * invDisp;
            const rd2 = ud * ud + vd * vd;
            if (rd2 <= 1) {
              hitFront = true;
              const ad = ud * invS, bd = vd * invS, qd = ad * ad + bd * bd;
              const td = (CAM_D - Math.sqrt(Math.max(0, 1 - rd2))) / (1 + qd);
              vx = ad * td; vy = bd * td; vz = CAM_D - td;
              wy = vy * ct + vz * st; wz = -vy * st + vz * ct;
              x0 = vx * cosC + wz * sinC; y0 = wy; z0 = -vx * sinC + wz * cosC;
              // Re-evaluate exact wave height & analytical slope at the displaced surface coordinate
              evaluateWaveWithSlope(x0, y0, z0, prepared, hover, waveOut);
              wave = waveOut[0]; dnx = waveOut[1]; dny = waveOut[2]; dnz = waveOut[3];
            } else {
              hitFront = false;
            }
          }
        }

        if (!hitFront) continue;

        const cid = lookupGrid(x0, y0, z0);
        const k = (rowOff + x) * 4;

        if (cid === 0) {
          // Pure negative-space dark ocean + optional hairline graticule + delicate ghostly far-side land
          let bgTone = 0;
          if (graticule > 0) {
            const latDeg = fastAsin(y0) / RAD;
            const lonDeg = wrap(fastAtan2(x0, z0) / RAD);
            const tol = (0.7 / (R * Math.max(vz, 0.2))) / RAD;
            const dLat = Math.abs(latDeg - Math.round(latDeg / graticule) * graticule);
            const dLon = Math.abs(lonDeg - Math.round(lonDeg / graticule) * graticule) * Math.cos(latDeg * RAD);
            if (dLat < tol || dLon < tol) bgTone = 0.22 * (0.4 + 0.6 * vz);
          }
          if (backSpan > 0.005 && r2 <= 1) {
            // Exact far-root perspective intersection through the transparent 3D sphere
            const tFar = (CAM_D + disc0) / (1 + q0);
            const bvx = a0 * tFar, bvy = b0 * tFar, bvz = CAM_D - tFar;
            const bwy = bvy * ct + bvz * st, bwz = -bvy * st + bvz * ct;
            const bx0 = bvx * cosC + bwz * sinC, bz0 = -bvx * sinC + bwz * cosC;
            if (lookupGrid(bx0, bwy, bz0) !== 0) {
              const backDepth = clamp(1 - (HORIZON_VZ - bvz) * 0.45, 0.22, 1);
              bgTone = Math.max(bgTone, backFloor + backSpan * backDepth);
            }
          }
          if (bgTone <= 0.004) continue;
          if (useSourceRgb) {
            data[k] = Math.round(inkNR * bgTone);
            data[k + 1] = Math.round(inkNG * bgTone);
            data[k + 2] = Math.round(inkNB * bgTone);
          } else {
            const n = Math.round(clamp(bgTone) * 255);
            data[k] = data[k + 1] = data[k + 2] = n;
          }
          continue;
        }

        // Front-hemisphere continent: sculpted 3D Lambertian + analytical wave-slope specular/shadow lighting (zero Math.pow!)
        const edgeDist = Math.max(0, vz - HORIZON_VZ);
        const frontDepth = edgeDist * invFrontSpan;
        const frontPow = Math.sqrt(Math.sqrt(frontDepth));
        const sphereNdotL = clamp(vx * lx + vy * ly + vz * lz);
        const litNdotL = sphereNdotL * (0.85 + 0.15 * sphereNdotL);
        const baseTone = (0.44 + 0.56 * litNdotL) * (0.52 + 0.48 * frontPow);

        let waveShade = 1;
        let spec = 0;
        if (wave !== 0 || dnx !== 0 || dny !== 0 || dnz !== 0) {
          let nx0 = x0 + dnx * 1.4;
          let ny0 = y0 + dny * 1.4;
          let nz0 = z0 + dnz * 1.4;
          const invLen = 1 / Math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0);
          nx0 *= invLen; ny0 *= invLen; nz0 *= invLen;
          const nwx = nx0 * cosC - nz0 * sinC;
          const nwz = nx0 * sinC + nz0 * cosC;
          const nvy = ny0 * ct - nwz * st;
          const nvz = ny0 * st + nwz * ct;
          const waveNdotL = clamp(nwx * lx + nvy * ly + nvz * lz);
          const slopeDelta = waveNdotL - sphereNdotL;
          waveShade = clamp(1 + slopeDelta * 1.52 + (wave < 0 ? wave * 0.96 : wave * 0.56), 0.20, 1.78);
          const crestEnergy = Math.max(0, wave * 1.28 + Math.max(0, slopeDelta) * 0.88);
          if (crestEnergy > 0.02) {
            const ndotH = clamp(nwx * hx + nvy * hy + nvz * hz);
            const nh2 = ndotH * ndotH;
            spec = nh2 * nh2 * ndotH * clamp(crestEnergy, 0, 1.38);
          }
        }

        const isSelected = selId > 0 && cid === selId
          && (!cOrig || floodCos <= -1 || (x0 * cOrig[0] + y0 * cOrig[1] + z0 * cOrig[2]) >= floodCos);

        if (useSourceRgb) {
          if (isSelected) {
            // Selected country floods in vibrant saturated Pantone terracotta (#e45a22) with luminous [0.92..1.55] shading
            const baseC = 0.92 + 0.46 * (0.45 + 0.55 * sphereNdotL) * (0.60 + 0.40 * frontPow);
            const light = clamp(baseC * waveShade + spec * 0.78, 0.28, 1.78);
            if (light <= 1.38) {
              data[k] = Math.min(255, Math.round(ar * light));
              data[k + 1] = Math.min(255, Math.round(ag * light));
              data[k + 2] = Math.min(255, Math.round(ab * light));
            } else {
              const lift = clamp((light - 1.38) / 0.40);
              const mix = lift * (0.55 + 0.45 * lift) * 0.78;
              data[k] = Math.min(255, Math.round(peakAR + (hiR - peakAR) * mix));
              data[k + 1] = Math.min(255, Math.round(peakAG + (hiG - peakAG) * mix));
              data[k + 2] = Math.min(255, Math.round(peakAB + (hiB - peakAB) * mix));
            }
          } else {
            // Crisp silver-white continents with bright coastlines & clean headroom for gleaming sunlit wave crests
            const luma = clamp(baseTone * 0.78 * waveShade + spec * 0.56, 0.20, 1);
            data[k] = Math.round(inkNR * luma);
            data[k + 1] = Math.round(inkNG * luma);
            data[k + 2] = Math.round(inkNB * luma);
          }
        } else {
          const baseM = isSelected ? clamp(baseTone * 1.24 + 0.16) : baseTone * 0.84;
          const n = Math.round(clamp(baseM * waveShade + spec * 0.52, 0.16, 1) * 255);
          data[k] = data[k + 1] = data[k + 2] = n;
        }
      }
    }
    return;
  }

  // Legacy orthographic custom-land / direct unit-test path (preserves exact invariants for globeFrame() unit tests)
  const world = (vx: number, vy: number, vz: number) => {
    const wy = vy * ct + vz * st, wz = -vy * st + vz * ct;
    return [Math.asin(clamp(wy, -1, 1)) / RAD, wrap(Math.atan2(vx, wz) / RAD + centre), vx * cosC + wz * sinC, wy, -vx * sinC + wz * cosC];
  };
  for (let y = 0; y < h; y++) {
    const ny = (cy - y - 0.5) / R;
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - cx) / R, r2 = nx * nx + ny * ny, k = (y * w + x) * 4;
      let tone = 0;
      if (r2 <= 1) {
        const z = Math.sqrt(1 - r2);
        const [lat, lon, x0, y0, z0] = world(nx, ny, z);
        const ground = land(lat, lon);
        tone = ground > 0 ? ground * (0.5 + 0.5 * z) : 0.05 * z;
        if (graticule > 0) {
          const tol = (0.7 / (R * Math.max(z, 0.2))) / RAD;
          const dLat = Math.abs(lat - Math.round(lat / graticule) * graticule), dLon = Math.abs(lon - Math.round(lon / graticule) * graticule) * Math.cos(lat * RAD);
          if (dLat < tol || dLon < tol) tone = Math.max(tone, 0.22 * (0.4 + 0.6 * z));
        }
        if (backside > 0 && ground <= 0) {
          const [blat, blon] = world(nx, ny, -z);
          const far = land(blat, blon);
          if (far > 0) tone = Math.max(tone, far * backside * (0.35 + 0.65 * z));
        }
        if (hasWaves) {
          evaluateWaveWithSlope(x0, y0, z0, prepared, hover, waveOut);
          if (waveOut[0] !== 0) {
            tone = clamp(tone + waveOut[0] * (ground > 0 ? 0.42 : 0.26));
          }
        }
      } else if (r2 < 1.1) tone = 0.18 * (1 - (Math.sqrt(r2) - 1) / (Math.sqrt(1.1) - 1));
      const n = Math.round(clamp(tone) * 255);
      data[k] = data[k + 1] = data[k + 2] = n;
      data[k + 3] = 255;
    }
  }
}

/** Land dots on a grid of `step` degrees, rows along the latitudes and columns spread so the spacing stays even on the sphere. */
const dotCache = new Map<string, Float32Array>();
export function globeDots(step: number, land: (lat: number, lon: number) => number, key = 'world') {
  const id = `${key}:${step.toFixed(3)}`;
  let dots = dotCache.get(id);
  if (dots) return dots;
  const out: number[] = [];
  for (let lat = -90 + step / 2; lat < 90; lat += step) {
    const n = Math.max(1, Math.round((360 * Math.cos(lat * RAD)) / step));
    for (let i = 0; i < n; i++) {
      const lon = -180 + (i + 0.5) * (360 / n);
      if (land(lat, lon) >= 0.5) out.push(lat * RAD, lon * RAD);
    }
  }
  dots = new Float32Array(out);
  if (dotCache.size > 8) dotCache.clear();
  dotCache.set(id, dots);
  return dots;
}

/** High-resolution precomputed Earth-fixed 3D unit vectors + country IDs + sparse ocean dots for ultra-fast 120fps rendering. */
const atlasDotCache = new Map<string, AtlasDotSet>();
function getAtlasDotSet(step: number, customLand?: (lat: number, lon: number) => number, customKey?: string): AtlasDotSet {
  const cacheKey = `${customKey ?? 'ne50m'}:${step.toFixed(3)}`;
  const hit = atlasDotCache.get(cacheKey);
  if (hit) return hit;

  const landXyz: number[] = [];
  const landIds: number[] = [];
  const oceanXyz: number[] = [];

  // Ensure atlas grid is decoded once before tight loop
  const grid = customLand ? null : globeAtlasGrid();
  const AW = 1080;
  const AH = 540;

  let rowIdx = 0;
  for (let lat = -88.5 + step / 2; lat < 89; lat += step) {
    const la = lat * RAD;
    const cl = Math.cos(la);
    const sl = Math.sin(la);
    const n = Math.max(1, Math.round((360 * cl) / step));
    const py = Math.min(AH - 1, Math.max(0, Math.floor(((90 - lat) / 180) * AH)));
    const rowOff = py * AW;
    const oceanStride = (rowIdx & 1) === 0 ? 2 : 0; // sparse clean ocean grid
    rowIdx++;

    for (let i = 0; i < n; i++) {
      const lon = -180 + (i + 0.5) * (360 / n);
      let cid = 0;
      if (customLand) {
        cid = customLand(lat, lon) >= 0.5 ? 255 : 0;
      } else if (grid) {
        const px = ((Math.floor(((lon + 180) / 360) * AW) % AW) + AW) % AW;
        cid = grid[rowOff + px];
      }
      const lo = lon * RAD;
      const x0 = cl * Math.sin(lo);
      const z0 = cl * Math.cos(lo);
      if (cid !== 0) {
        landXyz.push(x0, sl, z0);
        landIds.push(cid);
      } else if (oceanStride > 0 && (i & 1) === 0) {
        oceanXyz.push(x0, sl, z0);
      }
    }
  }

  const result: AtlasDotSet = {
    landXyz: new Float32Array(landXyz),
    landIds: new Uint8Array(landIds),
    oceanXyz: new Float32Array(oceanXyz),
  };
  if (atlasDotCache.size > 6) atlasDotCache.clear();
  atlasDotCache.set(cacheKey, result);
  return result;
}

const greys: string[] = Array.from({ length: 256 }, (_, i) => `rgb(${i},${i},${i})`);
const grey = (v: number) => greys[Math.round(clamp(v) * 255)];

function hexToRgbTuple(hex: string): [number, number, number] {
  const s = hex.trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  return [228, 90, 34];
}

interface RetinaSphereParams {
  pen: CanvasRenderingContext2D;
  w: number;
  h: number;
  px: number;
  centre: number;
  tilt: number;
  size: number;
  layout: GlobeLayout;
  dialReserve: number;
  dotSet: AtlasDotSet;
  graticule: number;
  backside: number;
  spacing: number;
  atmosphere: number;
  oceanDots: boolean | number;
  inkRgb: [number, number, number];
  accentRgb: [number, number, number];
  monochrome: boolean;
  darkSurface: boolean;
  selectedCountryId: number;
  countryOrigin: [number, number, number] | null;
  countryFloodCos: number;
  ripples: readonly ActiveRipple[];
  hover: HoverState | null;
  now: number;
}

/**
 * Ultra-dense 1-bit Retina micro-stipple 3D sphere renderer with true physical impact-wave displacement:
 *  - High-resolution Natural Earth 1:50m continents + ghostly far-hemisphere backside silhouette
 *  - Crisp pixel-snapped `fillRect` 1-bit stipple dots (4x faster than `arc()`, architectural lithograph look)
 *  - True 3D radial shockwave displacement (`r = 1 + 0.125 * wave`) with subtle perspective projection (`CAM_D = 3.6`)
 *  - Analytical wave-slope normal perturbation (`dWave/dTheta`) for dramatic crest specular gleam & sculpted trough valleys
 *  - Exact country border flood highlight in rich matte terracotta-orange (`#e45a22`, zero horizon accent bleed)
 */
function paintRetinaSphere(p: RetinaSphereParams) {
  const {
    pen, w, h, px, centre, tilt, size, layout, dialReserve, dotSet,
    graticule, backside, spacing, atmosphere, oceanDots, inkRgb, accentRgb,
    monochrome, darkSurface, selectedCountryId, countryOrigin, countryFloodCos,
    ripples, hover, now,
  } = p;

  const { cx, cy, R } = globeGeometry(w, h, size, layout, dialReserve);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const c0 = centre * RAD, cosC = Math.cos(c0), sinC = Math.sin(c0);
  const [ir, ig, ib] = monochrome ? [255, 255, 255] : inkRgb;
  const [ar, ag, ab] = accentRgb;

  // Architectural upper-right-front directional key light & Blinn-Phong half vector in view space
  const lx = 0.22, ly = 0.56, lz = 0.799;
  const hx = 0.122, hy = 0.311, hz = 0.943;

  // Optional atmospheric rim stroke (off by default in dots mode — only drawn when caller explicitly sets atmosphere > 0)
  if (atmosphere > 0.01) {
    const rimAlpha = (darkSurface ? 0.12 : 0.14) * atmosphere;
    pen.strokeStyle = monochrome
      ? `rgba(255,255,255,${rimAlpha.toFixed(3)})`
      : `rgba(${ir},${ig},${ib},${rimAlpha.toFixed(3)})`;
    pen.lineWidth = Math.max(0.7, px * 0.65);
    pen.beginPath();
    pen.arc(cx, cy, R, 0, Math.PI * 2);
    pen.stroke();
  }

  // Optional hairline lat/lon graticule (only drawn when graticule > 0)
  if (graticule > 0) {
    const g = graticule * RAD, seg = 3 * RAD;
    const v = [0, 0, 0];
    const viewLatLon = (lat: number, lon: number) => {
      const cl = Math.cos(lat), wx = cl * Math.sin(lon - c0), wy = Math.sin(lat), wz = cl * Math.cos(lon - c0);
      v[0] = wx; v[1] = wy * ct - wz * st; v[2] = wy * st + wz * ct;
    };
    const trace = (front: boolean, alpha: number) => {
      pen.strokeStyle = monochrome
        ? grey(alpha)
        : `rgba(${ir},${ig},${ib},${alpha.toFixed(3)})`;
      pen.lineWidth = Math.max(0.55, px * 0.5);
      pen.beginPath();
      const run = (pts: (t: number) => void, from: number, to: number) => {
        let on = false;
        for (let t = from; t <= to + 1e-6; t += seg) {
          pts(t);
          if ((v[2] >= HORIZON_VZ) === front) {
            const persp = PERSP_NORM / (CAM_D - v[2]);
            const x = cx + v[0] * persp * R, y = cy - v[1] * persp * R;
            if (on) pen.lineTo(x, y); else pen.moveTo(x, y);
            on = true;
          } else {
            on = false;
          }
        }
      };
      for (let lat = -90 * RAD + g; lat < 90 * RAD - 1e-6; lat += g) run((t) => viewLatLon(lat, t), -Math.PI, Math.PI);
      for (let lon = -Math.PI; lon < Math.PI - 1e-6; lon += g) run((t) => viewLatLon(t, lon), -Math.PI / 2, Math.PI / 2);
      pen.stroke();
    };
    trace(false, 0.03);
    trace(true, 0.085);
  }

  // Crisp 1-bit pixel-snapped micro-stipple squares below spacing 6; round dots only when spacing >= 6
  const useSquare = spacing < 6;
  const baseSide = useSquare
    ? clamp(spacing * 0.56, 1.42, 2.02) * px
    : spacing * 0.54 * px;

  const LEVELS = 24;
  const inkBuckets: number[][] = Array.from({ length: LEVELS }, () => []);
  const ACCENT_LEVELS = 28;
  const accentBuckets: number[][] = Array.from({ length: ACCENT_LEVELS }, () => []);

  const prepared = ripples.length > 0 ? prepareRipples(ripples, now) : [];
  const hasWaves = prepared.length > 0 || (hover !== null && hover.strength > 0.01);
  const waveOut: [number, number, number, number] = [0, 0, 0, 0];
  const invFrontSpan = 1 / (1 - HORIZON_VZ);

  const pushInk = (x: number, y: number, s: number, alpha: number) => {
    if (alpha <= 0.018) return;
    const idx = Math.min(LEVELS - 1, Math.max(0, Math.round(alpha * (LEVELS - 1))));
    inkBuckets[idx].push(x, y, s);
  };
  const pushAccent = (x: number, y: number, s: number, light: number) => {
    // Maps physical lighting [0.24 .. 1.78] -> bucket index [0 .. ACCENT_LEVELS-1]
    const norm = clamp((light - 0.24) / 1.54);
    const idx = Math.min(ACCENT_LEVELS - 1, Math.max(0, Math.round(norm * (ACCENT_LEVELS - 1))));
    accentBuckets[idx].push(x, y, s);
  };

  // 1. Optional sparse ocean micro-dots (OFF by default — only rendered when caller opts in with oceanDots: true / number)
  const oceanAlpha = typeof oceanDots === 'number' ? clamp(oceanDots) : oceanDots ? (darkSurface ? 0.11 : 0.09) : 0;
  if (oceanAlpha > 0.005) {
    const oXyz = dotSet.oceanXyz;
    const oBaseSide = Math.max(px * 0.7, baseSide * 0.58);
    for (let i = 0; i < oXyz.length; i += 3) {
      const x0 = oXyz[i], y0 = oXyz[i + 1], z0 = oXyz[i + 2];
      const wx = x0 * cosC - z0 * sinC;
      const wz = x0 * sinC + z0 * cosC;
      const vz = y0 * st + wz * ct;
      if (vz < HORIZON_VZ) continue;
      const vy = y0 * ct - wz * st;
      const edgeDist = vz - HORIZON_VZ;
      const frontDepth = edgeDist * invFrontSpan;
      let r = 1;
      let s = oBaseSide * (0.72 + 0.28 * Math.sqrt(frontDepth));
      let a = oceanAlpha * (0.28 + 0.72 * Math.pow(frontDepth, 0.65));

      if (hasWaves) {
        evaluateWaveWithSlope(x0, y0, z0, prepared, hover, waveOut);
        const wv = waveOut[0];
        if (wv !== 0) {
          const et = clamp(edgeDist / 0.24);
          const edgeTaper = 0.06 + 0.94 * et * et * (3 - 2 * et);
          r = 1 + WAVE_DISP * wv * edgeTaper;
          s *= clamp(1 + wv * 0.24, 0.7, 1.3);
          a = clamp(a * (1 + wv * 0.9) + Math.max(0, wv) * 0.18, 0.02, 0.55);
        }
      }
      const persp = PERSP_NORM / (CAM_D - vz * r);
      const sx = cx + wx * r * persp * R;
      const sy = cy - vy * r * persp * R;
      if (sy - s > h + 4 || sy + s < -4 || sx - s > w + 4 || sx + s < -4) continue;
      pushInk(sx, sy, s, a);
    }
  }

  // 2. High-resolution Natural Earth 1:50m land micro-stipple (ghostly backside + crisp front + physical 3D wave + country highlight)
  const lXyz = dotSet.landXyz;
  const lIds = dotSet.landIds;
  const backSide = Math.max(px * 0.75, baseSide * 0.56);
  const backGain = backside * (darkSurface ? 0.74 : 0.44);

  for (let i = 0, d = 0; i < lXyz.length; i += 3, d++) {
    const x0 = lXyz[i], y0 = lXyz[i + 1], z0 = lXyz[i + 2];
    const wx = x0 * cosC - z0 * sinC;
    const wz = x0 * sinC + z0 * cosC;
    const vz = y0 * st + wz * ct;
    const vy = y0 * ct - wz * st;

    if (vz < HORIZON_VZ) {
      if (backGain > 0.005) {
        const persp = PERSP_NORM / (CAM_D - vz);
        const sx = cx + wx * persp * R;
        const sy = cy - vy * persp * R;
        if (sy - backSide > h + 4 || sy + backSide < -4 || sx - backSide > w + 4 || sx + backSide < -4) continue;
        // Subtle ghostly far-hemisphere land defining the 3D glass sphere silhouette through dark oceans
        const backDepth = clamp(1 - (HORIZON_VZ - vz) * 0.42, 0.28, 1);
        pushInk(sx, sy, backSide, backGain * backDepth);
      }
      continue;
    }

    const edgeDist = vz - HORIZON_VZ;
    const frontDepth = edgeDist * invFrontSpan;
    const sphereNdotL = clamp(wx * lx + vy * ly + vz * lz);
    const frontPow = Math.pow(frontDepth, 0.26);

    // Calibrated architectural silver-white / charcoal base with crisp headroom for specular wave ridges
    const baseTone = (darkSurface ? 0.84 : 0.78) * (0.60 + 0.40 * Math.pow(sphereNdotL, 0.82)) * (0.62 + 0.38 * frontPow);
    let r = 1;
    let s = baseSide * (0.80 + 0.20 * frontPow);
    let waveShade = 1;
    let spec = 0;

    if (hasWaves) {
      evaluateWaveWithSlope(x0, y0, z0, prepared, hover, waveOut);
      const wv = waveOut[0];
      const dnx = waveOut[1], dny = waveOut[2], dnz = waveOut[3];
      if (wv !== 0 || dnx !== 0 || dny !== 0 || dnz !== 0) {
        // Smooth horizon taper right at the grazing rim so the dome silhouette visibly breathes without ever grazing the dial
        const et = clamp(edgeDist / 0.24);
        const edgeTaper = 0.06 + 0.94 * et * et * (3 - 2 * et);
        r = 1 + WAVE_DISP * wv * edgeTaper;
        s *= clamp(1 + wv * 0.20, 0.76, 1.24);

        // Perturb 3D surface normal by analytical wave slope and rotate into view space for true ridge/trough lighting
        let nx0 = x0 + dnx * 1.35;
        let ny0 = y0 + dny * 1.35;
        let nz0 = z0 + dnz * 1.35;
        const invLen = 1 / Math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0);
        nx0 *= invLen; ny0 *= invLen; nz0 *= invLen;
        const nwx = nx0 * cosC - nz0 * sinC;
        const nwz = nx0 * sinC + nz0 * cosC;
        const nvy = ny0 * ct - nwz * st;
        const nvz = ny0 * st + nwz * ct;

        const waveNdotL = clamp(nwx * lx + nvy * ly + nvz * lz);
        const slopeDelta = waveNdotL - sphereNdotL;
        // Sunlit front slope & elevated crest gleam bright; back slope & trough drop into sculpted shadow valley
        waveShade = clamp(1 + slopeDelta * 1.48 + (wv < 0 ? wv * 0.96 : wv * 0.56), 0.22, 1.76);
        const crestEnergy = Math.max(0, wv * 1.25 + Math.max(0, slopeDelta) * 0.85);
        if (crestEnergy > 0.02) {
          const ndotH = clamp(nwx * hx + nvy * hy + nvz * hz);
          spec = Math.pow(ndotH, 5) * clamp(crestEnergy, 0, 1.35);
        }
      }
    }

    const persp = PERSP_NORM / (CAM_D - vz * r);
    let pxN = wx * r * persp;
    let pyN = vy * r * persp;
    if (dialReserve > 0 && r > 1) {
      const sr2 = pxN * pxN + pyN * pyN;
      if (sr2 > 1) {
        const sr = Math.sqrt(sr2);
        const soft = (1 + 0.017 * Math.tanh((sr - 1) / 0.017)) / sr;
        pxN *= soft;
        pyN *= soft;
      }
    }
    const sx = cx + pxN * R;
    const sy = cy - pyN * R;
    if (sy - s > h + 4 || sy + s < -4 || sx - s > w + 4 || sx + s < -4) continue;

    // Selected country: exact Natural Earth border flood in rich matte terracotta shaded by 3D sphere + wave slope
    if (!monochrome && selectedCountryId > 0 && lIds[d] === selectedCountryId) {
      let inFlood = true;
      if (countryOrigin && countryFloodCos > -1) {
        inFlood = (x0 * countryOrigin[0] + y0 * countryOrigin[1] + z0 * countryOrigin[2]) >= countryFloodCos;
      }
      if (inFlood) {
        const baseCountry = darkSurface
          ? 0.90 + 0.16 * (0.55 + 0.45 * sphereNdotL) * (0.68 + 0.32 * frontPow)
          : 0.84 + 0.14 * (0.55 + 0.45 * sphereNdotL) * (0.68 + 0.32 * frontPow);
        const countryLight = clamp(baseCountry * waveShade + spec * (darkSurface ? 0.78 : 0.45), 0.24, 1.78);
        pushAccent(sx, sy, s * (darkSurface ? 1.07 : 1.12), countryLight);
        continue;
      }
    }

    // Non-selected land NEVER bleeds orange — pure monochrome silver-white / charcoal sculpted by wave slope & specular ridge
    const tone = clamp(baseTone * waveShade + spec * (darkSurface ? 0.58 : 0.38), 0.14, 1);
    pushInk(sx, sy, s, tone);
  }

  // Flush monochrome / ink dot buckets
  for (let k = 1; k < LEVELS; k++) {
    const b = inkBuckets[k];
    if (!b.length) continue;
    const alpha = k / (LEVELS - 1);
    pen.fillStyle = monochrome
      ? grey(alpha)
      : `rgba(${ir},${ig},${ib},${alpha.toFixed(3)})`;
    if (useSquare) {
      for (let i = 0; i < b.length; i += 3) {
        const s = b[i + 2];
        const hs = s * 0.5;
        pen.fillRect(Math.round(b[i] - hs), Math.round(b[i + 1] - hs), s, s);
      }
    } else {
      pen.beginPath();
      for (let i = 0; i < b.length; i += 3) {
        const rad = b[i + 2] * 0.5;
        pen.moveTo(b[i] + rad, b[i + 1]);
        pen.arc(b[i], b[i + 1], rad, 0, Math.PI * 2);
      }
      pen.fill();
    }
  }

  // Flush selected-country matte terracotta / accent buckets (deep rust shadow valley -> Pantone matte -> warm peach specular crest)
  if (!monochrome) {
    const hiR = Math.min(255, ar * 0.22 + 216);
    const hiG = Math.min(255, ag * 0.24 + 194);
    const hiB = Math.min(255, ab * 0.24 + 174);
    for (let k = 0; k < ACCENT_LEVELS; k++) {
      const b = accentBuckets[k];
      if (!b.length) continue;
      const light = 0.24 + (k / (ACCENT_LEVELS - 1)) * 1.54;
      let rr: number, gg: number, bb: number;
      if (light <= 1) {
        rr = Math.round(ar * light);
        gg = Math.round(ag * light * (0.88 + 0.12 * light));
        bb = Math.round(ab * light * (0.80 + 0.20 * light));
      } else {
        const lift = clamp((light - 1) / 0.78);
        const mix = Math.pow(lift, 0.85) * 0.92;
        rr = Math.min(255, Math.round(ar + (hiR - ar) * mix));
        gg = Math.min(255, Math.round(ag + (hiG - ag) * mix));
        bb = Math.min(255, Math.round(ab + (hiB - ab) * mix));
      }
      pen.fillStyle = `rgb(${rr},${gg},${bb})`;
      if (useSquare) {
        for (let i = 0; i < b.length; i += 3) {
          const s = b[i + 2];
          const hs = s * 0.5;
          pen.fillRect(Math.round(b[i] - hs), Math.round(b[i + 1] - hs), s, s);
        }
      } else {
        pen.beginPath();
        for (let i = 0; i < b.length; i += 3) {
          const rad = b[i + 2] * 0.5;
          pen.moveTo(b[i] + rad, b[i + 1]);
          pen.arc(b[i], b[i + 1], rad, 0, Math.PI * 2);
        }
        pen.fill();
      }
    }
  }
}

/**
 * Legacy-compatible sphere frame painter exported for unit tests and external callers.
 */
export function globeSphereFrame(
  pen: CanvasRenderingContext2D,
  w: number,
  h: number,
  px: number,
  centre: number,
  tilt: number,
  size: number,
  dots: Float32Array,
  graticule: number,
  backside: number,
  spacing: number,
  atmosphere = 0,
) {
  const landXyz = new Float32Array((dots.length / 2) * 3);
  const landIds = new Uint8Array(dots.length / 2);
  for (let i = 0, j = 0, d = 0; i < dots.length; i += 2, j += 3, d++) {
    const la = dots[i], lo = dots[i + 1], cl = Math.cos(la);
    landXyz[j] = cl * Math.sin(lo);
    landXyz[j + 1] = Math.sin(la);
    landXyz[j + 2] = cl * Math.cos(lo);
    landIds[d] = 255;
  }
  paintRetinaSphere({
    pen, w, h, px, centre, tilt, size,
    layout: 'full', dialReserve: 0,
    dotSet: { landXyz, landIds, oceanXyz: new Float32Array(0) },
    graticule, backside, spacing, atmosphere,
    oceanDots: false,
    inkRgb: [255, 255, 255],
    accentRgb: [255, 255, 255],
    monochrome: true,
    darkSurface: true,
    selectedCountryId: 0,
    countryOrigin: null,
    countryFloodCos: -1.1,
    ripples: [],
    hover: null,
    now: 0,
  });
}

/** Whisper-thin architectural drop pin rendered ONLY when the caller explicitly sets `pin: true`. */
function drawDropPin(
  pen: CanvasRenderingContext2D,
  pin: ActivePin,
  centre: number,
  tilt: number,
  w: number,
  h: number,
  px: number,
  size: number,
  layout: GlobeLayout,
  dialReserve: number,
  now: number,
  still: boolean,
  darkSurface: boolean,
) {
  const at = globeProject(pin, centre, tilt, w, h, size, layout, dialReserve);
  if (!at.front) return;
  const elapsed = still ? 1000 : Math.max(0, now - pin.droppedAt);
  const dropT = clamp(elapsed / 280);
  const eased = dropT >= 1 ? 1 : 1 - Math.pow(1 - dropT, 3) * Math.cos(dropT * Math.PI * 0.95);
  const [ar, ag, ab] = pin.rgb;
  const stemH = 13 * px * (0.45 + 0.55 * eased);
  const dropOffset = (1 - eased) * 14 * px;
  const headR = 3.2 * px;
  const x = at.x;
  const footY = at.y;
  const headY = footY - stemH - dropOffset;
  const alpha = clamp(dropT * 4);

  // Whisper-thin 1px architectural stem
  pen.lineCap = 'round';
  pen.strokeStyle = `rgba(${ar},${ag},${ab},${(0.95 * alpha).toFixed(3)})`;
  pen.lineWidth = Math.max(1, 1.0 * px);
  pen.beginPath();
  pen.moveTo(x, footY);
  pen.lineTo(x, headY + headR);
  pen.stroke();

  // Crisp 3.2px matte dark disc with 1.3px accent ring
  pen.fillStyle = darkSurface ? `rgba(11,11,13,${alpha.toFixed(3)})` : `rgba(248,247,243,${alpha.toFixed(3)})`;
  pen.beginPath();
  pen.arc(x, headY, headR, 0, Math.PI * 2);
  pen.fill();

  pen.strokeStyle = `rgba(${ar},${ag},${ab},${alpha.toFixed(3)})`;
  pen.lineWidth = Math.max(1.1, 1.3 * px);
  pen.beginPath();
  pen.arc(x, headY, headR, 0, Math.PI * 2);
  pen.stroke();
}

/**
 * The places and the routes between them: each place a razor-sharp beacon pin with a clean expanding radar ring, and each route
 * drawn as an elevated great-circle arc with a tapered luminous comet pulse travelling along it. Exported for tests.
 */
export function globeRoutes(
  pen: CanvasRenderingContext2D,
  points: readonly GlobeMarker[],
  centre: number,
  tilt: number,
  w: number,
  h: number,
  size: number,
  now: number,
  still: boolean,
  arcs?: readonly GlobeArc[],
  accent?: string,
  layout: GlobeLayout = 'full',
  dialReserve = 0,
) {
  const { cx, cy, R } = globeGeometry(w, h, size, layout, dialReserve);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD), c0 = centre * RAD;
  const unit = (p: GlobePoint) => { const la = p.lat * RAD, lo = p.lon * RAD - c0; return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]; };
  const toView = (q: number[]) => [q[0], q[1] * ct - q[2] * st, q[1] * st + q[2] * ct];
  const baseRgb = accent ? hexToRgbTuple(accent) : [255, 255, 255] as [number, number, number];
  const routeList: GlobeArc[] = arcs && arcs.length > 0
    ? [...arcs]
    : points.slice(0, -1).map((from, i) => ({ from, to: points[i + 1] }));

  // Routes first, under the markers.
  for (let i = 0; i < routeList.length; i++) {
    const route = routeList[i];
    const [ar, ag, ab] = route.color ? hexToRgbTuple(route.color) : baseRgb;
    const a = unit(route.from), b = unit(route.to);
    const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    if (angle < 1e-3) continue;
    const steps = 56, lift = 0.08 + 0.24 * angle / Math.PI, pts: [number, number, boolean][] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, s0 = Math.sin((1 - t) * angle) / Math.sin(angle), s1 = Math.sin(t * angle) / Math.sin(angle);
      const r = 1 + lift * Math.sin(Math.PI * t);
      const q = toView([(a[0] * s0 + b[0] * s1) * r, (a[1] * s0 + b[1] * s1) * r, (a[2] * s0 + b[2] * s1) * r]);
      const persp = PERSP_NORM / (CAM_D - q[2]);
      const pxN = q[0] * persp, pyN = q[1] * persp;
      const visible = q[2] >= HORIZON_VZ || pxN * pxN + pyN * pyN > 1;
      pts.push([cx + pxN * R, cy - pyN * R, visible]);
    }
    pen.lineWidth = Math.max(0.9, R * 0.0052);
    pen.strokeStyle = `rgba(${ar},${ag},${ab},0.34)`;
    pen.beginPath();
    let on = false;
    for (const [x, y, visible] of pts) { if (visible) { if (on) pen.lineTo(x, y); else pen.moveTo(x, y); on = true; } else on = false; }
    pen.stroke();
    if (still) continue;
    const head = ((now / 2400 + i * 0.31) % 1) * (steps + 12) - 6;
    pen.lineWidth = Math.max(1.5, R * 0.0105);
    for (let k = 1; k <= steps; k++) {
      const d = head - k;
      if (d < 0 || d > 10 || !pts[k][2] || !pts[k - 1][2]) continue;
      const tail = (1 - d / 10) ** 1.3;
      pen.strokeStyle = `rgba(${Math.round(ar + (255 - ar) * 0.45)},${Math.round(ag + (255 - ag) * 0.45)},${Math.round(ab + (255 - ab) * 0.45)},${(tail * 0.96).toFixed(3)})`;
      pen.beginPath(); pen.moveTo(pts[k - 1][0], pts[k - 1][1]); pen.lineTo(pts[k][0], pts[k][1]); pen.stroke();
    }
  }

  for (const [i, point] of points.entries()) {
    const at = globeProject(point, centre, tilt, w, h, size, layout, dialReserve);
    if (!at.front) continue;
    const [mr, mg, mb] = point.color ? hexToRgbTuple(point.color) : baseRgb;
    const scale = point.size ?? 1;
    const r = Math.max(1.8, R * 0.014 * scale), depth = 0.55 + 0.45 * at.depth;
    const halo = pen.createRadialGradient(at.x, at.y, 0, at.x, at.y, r * 2.8);
    halo.addColorStop(0, `rgba(${mr},${mg},${mb},${(0.45 * depth).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${mr},${mg},${mb},0)`);
    pen.fillStyle = halo;
    pen.beginPath(); pen.arc(at.x, at.y, r * 2.8, 0, Math.PI * 2); pen.fill();
    pen.fillStyle = `rgb(${Math.round(mr + (255 - mr) * 0.65)},${Math.round(mg + (255 - mg) * 0.65)},${Math.round(mb + (255 - mb) * 0.65)})`;
    pen.beginPath(); pen.arc(at.x, at.y, r, 0, Math.PI * 2); pen.fill();
    if (still) continue;
    const age = ((now + i * 537) % 2400) / 2400;
    pen.strokeStyle = `rgba(${mr},${mg},${mb},${((1 - age) ** 1.6 * 0.78 * depth).toFixed(3)})`;
    pen.lineWidth = Math.max(0.85, R * 0.0058);
    pen.beginPath(); pen.arc(at.x, at.y, r + R * age * 0.085, 0, Math.PI * 2); pen.stroke();
  }
}

/** Where a point falls, in source pixels, under perspective projection, and whether it faces the viewer. Exported for tests. */
export function globeProject(
  point: GlobePoint,
  centre: number,
  tilt: number,
  w: number,
  h: number,
  size: number,
  layout: GlobeLayout = 'full',
  dialReserve = 0,
) {
  const { cx, cy, R } = globeGeometry(w, h, size, layout, dialReserve);
  const lat = point.lat * RAD, lon = (point.lon - centre) * RAD;
  const wx = Math.cos(lat) * Math.sin(lon), wy = Math.sin(lat), wz = Math.cos(lat) * Math.cos(lon);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const vy = wy * ct - wz * st, vz = wy * st + wz * ct;
  const persp = PERSP_NORM / (CAM_D - vz);
  return { x: cx + wx * persp * R, y: cy - vy * persp * R, front: vz > HORIZON_VZ, depth: vz };
}

const normalizeGlobeMode = (raw: GlobeMode | 'dot' | 'glyph' | undefined): GlobeMode | undefined => {
  if (raw === 'dot') return 'dots';
  if (raw === 'glyph') return 'ascii';
  return raw;
};

const CUSTOM_FIELD_LOOK_KEYS = [
  'charset', 'cellSize', 'cellAspect', 'cellFit', 'font', 'fontWeight', 'glyphScale',
  'mark', 'surface', 'finish', 'dotScale', 'markAngle', 'accents', 'shuffle',
  'sample', 'linePitch', 'lineWeight', 'sparkle', 'textRepeat', 'glyphOrder',
  'color', 'background', 'brightness', 'contrast', 'gamma', 'invert', 'levels',
  'blend', 'saturation', 'ramp', 'shade', 'backdrop', 'post', 'calibrateCharset',
] as const;

/**
 * True only when `look` carries an explicit visual GlyphField override — NOT host/interaction
 * plumbing keys like `tap: 'none'` (touch devices), `context: 'shared'`, `hover`, or `undefined` keys.
 */
function hasCustomFieldLook(look: GlyphFieldOptions | undefined): boolean {
  if (!look) return false;
  const rec = look as Record<string, unknown>;
  for (let i = 0; i < CUSTOM_FIELD_LOOK_KEYS.length; i++) {
    if (rec[CUSTOM_FIELD_LOOK_KEYS[i]] !== undefined) return true;
  }
  return false;
}

/**
 * A 3D interactive optical globe with 0.333° Natural Earth 1:50m continents, 200 selectable countries with exact border
 * flood highlights, true 3D geodesic ripple shockwaves (click, hover, arrival & imperative `ripple()`), spring drop-in pins,
 * optional curved radial country dial, full & dome layouts, great-circle arcs, and 8 render modes (Dots, ASCII, Braille,
 * Halftone, Liquid Mercury, Prismatic Glass, 24K Gold Foil, Kinetic Silk).
 */
export function globe(element: HTMLElement, options: GlobeOptions = {}): GlobeHandle {
  const initialMode = options.mode ?? normalizeGlobeMode(options.finish ?? options.mark) ?? DEFAULTS.mode;
  const state = { current: { ...DEFAULTS, ...options, mode: initialMode } };
  const o = () => state.current;
  const styles = styleKeeper();

  const initialCountry = findGlobeCountry(o().country);
  let selectedCountry: GlobeCountry | null = initialCountry ?? null;
  let countrySelectedAt = initialCountry ? -10_000 : 0; // pre-selected country starts already highlighted
  let countryOrigin: [number, number, number] | null = initialCountry ? latLonToUnit(initialCountry.lat, initialCountry.lon) : null;
  let activePin: ActivePin | null = null;
  let arrivalOrigin: { lat: number; lon: number; color?: string; dropPin?: boolean } | null = null;

  const targetTiltFor = (lat: number) =>
    activeLayout() === 'dome' ? clamp(lat - 28, -50, 48) : clamp(lat, -64, 64);

  let centre = initialCountry && options.lon === undefined ? initialCountry.lon : o().lon;
  let tilt = initialCountry && options.tilt === undefined
    ? ((options.layout ?? DEFAULTS.layout) === 'dome' ? clamp(initialCountry.lat - 28, -50, 48) : clamp(initialCountry.lat, -58, 58))
    : o().tilt;
  let velocity = 0;
  let tiltVelocity = 0;
  let targetLon: number | null = null;
  let targetTilt: number | null = null;
  let springLonVel = 0;
  let springTiltVel = 0;
  let dragging = false;
  let pointerDown = false;
  let downX = 0, downY = 0, lastX = 0, lastY = 0, dragMoved = 0, lastAt = 0, lastMoveNow = 0, paintedAt = 0;
  let releasedAt = -10_000;
  let lastTargetedCustomCode: string | null = null;
  let lastBoxW = 400, lastBoxH = 400;
  let image: ImageData | null = null;
  let label: HTMLSpanElement | null = o().label ? srOnly(o().label) : null;
  const ripples: ActiveRipple[] = [];
  const hoverState: HoverState = { ox: 0, oy: 0, oz: 1, strength: 0, active: false, lastRippleAt: 0, lastX: 0, lastY: 0 };

  const land = (lat: number, lon: number) => {
    const own = o().land;
    if (!own) return isLand(lat, lon) ? 1 : 0;
    const v = own(lat, lon);
    return typeof v === 'boolean' ? (v ? 1 : 0) : clamp(v);
  };
  const activeMode = (): GlobeMode => o().mode ?? 'dots';
  const activeLayout = (): GlobeLayout => o().layout ?? 'full';
  const sphere = () => o().dots !== 'field' && activeMode() === 'dots' && !o().charset;
  const dialActive = () => Boolean(o().dial);
  const dialReserveCss = () => (activeLayout() === 'dome' && dialActive() ? 66 : 0);
  const resolveAccentHex = () => o().accent ?? '#e45a22';
  const resolveRippleHex = () => o().rippleColor ?? o().accent ?? '#e45a22';
  const hasRichOverlay = () => Boolean(
    o().accent
    || o().rippleColor
    || o().country
    || selectedCountry
    || o().dial
    || o().pin
    || activePin
    || o().markers?.some((m) => m.color)
    || o().arcs?.some((a) => a.color)
    || (o().layout === 'dome')
  );
  const landKey = `own${Math.random()}`;
  const SMOOTH_PIXEL_RAMP = ` ${'#'.repeat(63)}`;

  if (initialCountry && o().pin) {
    activePin = { lat: initialCountry.lat, lon: initialCountry.lon, droppedAt: -10_000, rgb: hexToRgbTuple(resolveAccentHex()) };
  }

  const wantSourceColor = () => Boolean(
    o().accent
    || o().country
    || selectedCountry
    || o().dial
    || o().markers?.some((m) => m.color)
    || o().arcs?.some((a) => a.color)
  );
  let lastSourceColorMode = false;

  const look = (): GlyphFieldOptions => {
    const mode = activeMode();
    const useSourceRgb = wantSourceColor() && isDark(element);
    lastSourceColorMode = useSourceRgb;
    const colorMode = useSourceRgb ? 'source' as const : 'ink' as const;
    if (sphere()) {
      return { mark: 'pixel', surface: 'plain', charset: SMOOTH_PIXEL_RAMP, cellSize: 1, cellAspect: 1, contrast: 1, sample: 'point', color: 'ink', ...o().look };
    }
    if (mode === 'mercury' || mode === 'prism' || mode === 'foil' || mode === 'silk') {
      return {
        mark: 'glyph',
        surface: mode,
        charset: ' .·:-=+*#%@',
        font: '"Asciify Optical", "Geist Mono", ui-monospace, monospace',
        fontWeight: 600,
        cellSize: mode === 'prism' ? 7 : 6.5,
        cellAspect: 0.68,
        glyphScale: 0.96,
        contrast: 1.26,
        sample: 'point',
        color: colorMode,
        ...o().look,
      };
    }
    if (mode === 'ascii') {
      return {
        mark: 'glyph',
        surface: 'plain',
        charset: ' .·:-=+*#%@',
        font: '"Geist Mono", ui-monospace, monospace',
        fontWeight: 600,
        cellSize: 5.8,
        cellAspect: 0.65,
        glyphScale: 0.96,
        contrast: 1.26,
        shade: 0,
        sample: 'point',
        color: colorMode,
        ...o().look,
      };
    }
    if (mode === 'braille') {
      return {
        mark: 'braille',
        surface: 'plain',
        cellSize: 6.2,
        cellAspect: 0.56,
        dotScale: 1.02,
        contrast: 1.24,
        shade: 0,
        sample: 'point',
        color: colorMode,
        ...o().look,
      };
    }
    return {
      mark: 'dot',
      surface: 'plain',
      charset: ' .·:-=+*#%@',
      cellSize: 4.5,
      cellAspect: 1,
      dotScale: 0.92,
      contrast: 1.24,
      shade: 0,
      sample: 'point',
      color: colorMode,
      ...o().look,
    };
  };

  let overlay: HTMLCanvasElement | null = null;
  let overlayPen: CanvasRenderingContext2D | null = null;
  let opticalGl: GlobeOpticalGl | null = null;
  let opticalGlTried = false;
  let dialCtrl: GlobeDialController | null = null;
  const ensureOverlay = () => {
    if (overlay || typeof document === 'undefined') return overlayPen;
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:2';
    element.appendChild(c);
    overlay = c;
    overlayPen = c.getContext('2d');
    return overlayPen;
  };
  const ensureOpticalGl = () => {
    if (opticalGl || opticalGlTried || typeof document === 'undefined') return opticalGl;
    opticalGlTried = true;
    const preserve = Boolean(o().preserveDrawingBuffer || o().look?.preserveDrawingBuffer);
    opticalGl = createGlobeOpticalGl(element, { preserveDrawingBuffer: preserve });
    return opticalGl;
  };
  const clearOverlay = () => {
    if (overlay && overlayPen) overlayPen.clearRect(0, 0, overlay.width, overlay.height);
  };

  const spawnRipple = (lat: number, lon: number, rOpts?: GlobeRippleOptions) => {
    const rawRipple = o().ripple;
    if (rawRipple === false && !rOpts) return;
    const baseOpts = typeof rawRipple === 'object' && rawRipple !== null ? rawRipple : undefined;
    const [ox, oy, oz] = latLonToUnit(lat, lon);
    const now = kitNow(state);
    const colorHex = rOpts?.color ?? baseOpts?.color ?? resolveRippleHex();
    const rip: ActiveRipple = {
      ox, oy, oz, lat, lon,
      startedAt: now,
      duration: clamp(rOpts?.duration ?? baseOpts?.duration ?? 1350, 350, 4500),
      strength: clamp(rOpts?.strength ?? baseOpts?.strength ?? 1, 0.15, 2.2),
      width: clamp(rOpts?.width ?? baseOpts?.width ?? 0.105, 0.035, 0.32),
      rgb: hexToRgbTuple(colorHex),
    };
    ripples.push(rip);
    while (ripples.length > MAX_RIPPLES) ripples.shift();
    surface?.kick();
  };

  const rotateTo = (lon: number, lat?: number) => {
    const nextLon = wrap(lon);
    const nextTilt = lat === undefined ? tilt : clamp(lat, -68, 68);
    if (!surface) {
      centre = nextLon;
      tilt = nextTilt;
      return;
    }
    // Preserve live angular velocity across mid-glide or mid-drag interruptions for zero discontinuity
    springLonVel = velocity;
    springTiltVel = tiltVelocity;
    targetLon = nextLon;
    targetTilt = nextTilt;
    surface.kick();
  };

  const applyCountrySelection = (
    codeOrName: string | null,
    selOpts?: { focus?: boolean; ripple?: boolean; fromDial?: boolean; immediate?: boolean; origin?: GlobePoint },
  ): GlobeCountry | null => {
    const found = findGlobeCountry(codeOrName);
    selectedCountry = found ?? null;
    lastTargetedCustomCode = null;
    if (!found) {
      countryOrigin = null;
      activePin = null;
      arrivalOrigin = null;
      o().onCountrySelect?.(null);
      surface?.kick();
      return null;
    }
    const now = kitNow(state);
    const waveLat = selOpts?.origin?.lat ?? found.lat;
    const waveLon = selOpts?.origin?.lon ?? found.lon;
    countryOrigin = latLonToUnit(waveLat, waveLon);
    const wantFocus = selOpts?.focus ?? true;
    const wantRipple = selOpts?.ripple ?? (o().ripple !== false);
    const wantPin = Boolean(o().pin);
    const accentRgb = hexToRgbTuple(resolveAccentHex());

    if (wantFocus) {
      const targetTiltVal = targetTiltFor(found.lat);
      const dLon = Math.abs(wrap(found.lon - centre));
      const dTilt = Math.abs(targetTiltVal - tilt);
      const dist = dLon + dTilt;
      if (selOpts?.immediate) {
        centre = wrap(found.lon);
        tilt = targetTiltVal;
        targetLon = null;
        targetTilt = null;
        springLonVel = 0;
        springTiltVel = 0;
        velocity = 0;
        tiltVelocity = 0;
        arrivalOrigin = null;
        countrySelectedAt = now;
        if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now, rgb: accentRgb };
        if (wantRipple) spawnRipple(waveLat, waveLon, { color: resolveAccentHex(), strength: 1.05 });
      } else if (dist > 3) {
        // Flood illuminates as country glides into view; arrival shockwave blooms right as it locks in (< 8° lon, < 6° tilt)
        countrySelectedAt = now + 220;
        if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now + 380, rgb: accentRgb };
        if (wantRipple) arrivalOrigin = { lat: waveLat, lon: waveLon, color: resolveAccentHex(), dropPin: wantPin };
        rotateTo(found.lon, targetTiltVal);
      } else {
        arrivalOrigin = null;
        countrySelectedAt = now;
        if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now, rgb: accentRgb };
        if (dist > 0.06) rotateTo(found.lon, targetTiltVal);
        if (wantRipple) spawnRipple(waveLat, waveLon, { color: resolveAccentHex(), strength: 1.05 });
      }
    } else {
      arrivalOrigin = null;
      countrySelectedAt = now;
      if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now, rgb: accentRgb };
      if (wantRipple) spawnRipple(waveLat, waveLon, { color: resolveAccentHex(), strength: 1.05 });
    }

    if (!selOpts?.fromDial && dialCtrl) {
      dialCtrl.select(found.code, { silent: true, immediate: selOpts?.immediate });
    }
    o().onCountrySelect?.(found);
    if (!sphere() && (wantSourceColor() && isDark(element)) !== lastSourceColorMode) {
      surface?.refresh();
    } else {
      surface?.kick();
    }
    return found;
  };

  let surface: Surface | null = null;
  surface = mountSurface({
    host: element,
    kit: state,
    look,
    ink: () => o().ink ?? '--ascii-ink-strong',
    reducedMotion: () => o().reducedMotion,
    resolution: (w, h) => {
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const isSphere = sphere();
      const customField = Boolean(o().land || o().charset || o().dots === 'field' || hasCustomFieldLook(o().look));
      // Direct native-Retina overlay/WebGL modes draw on their own 2x Retina canvas, avoiding wasted 10 MB blank texImage2D uploads
      if (!customField && (hasRichOverlay() || !isSphere)) {
        return [64, Math.max(8, Math.round(64 * (h / Math.max(1, w))))];
      }
      const maxDim = isSphere
        ? MAX_SPHERE
        : activeMode() === 'braille'
          ? MAX_BRAILLE_SOURCE
          : MAX_FIELD_SOURCE;
      const targetW = w * (isSphere ? dpr : 1);
      const targetH = h * (isSphere ? dpr : 1);
      const k = Math.min(1, maxDim / Math.max(targetW, targetH, 1));
      return [Math.max(8, Math.round(targetW * k)), Math.max(8, Math.round(targetH * k))];
    },
    onFail: () => {
      surface = null;
      opticalGl?.destroy(); opticalGl = null;
      overlay?.remove(); overlay = null; overlayPen = null;
      dialCtrl?.destroy(); dialCtrl = null;
      styles.restore();
    },
    paint: ({ pen, width, height, w, h, now, still, dark }) => {
      lastBoxW = w || width;
      lastBoxH = h || height;
      const dt = paintedAt ? Math.min(0.1, Math.max(0, now - paintedAt) / 1000) : 0;
      paintedAt = now;

      // 1. Step camera rotation: 2nd-order critically-damped spring / 2-axis momentum / dial physics
      const dialMoving = dialCtrl ? dialCtrl.step(dt, now) : false;

      if (targetLon !== null && targetTilt !== null) {
        if (still) {
          centre = wrap(targetLon);
          tilt = clamp(targetTilt, -68, 68);
          targetLon = null;
          targetTilt = null;
          springLonVel = 0;
          springTiltVel = 0;
          velocity = 0;
          tiltVelocity = 0;
          arrivalOrigin = null;
        } else {
          // Critically damped 2nd-order spring (zeta = 1 -> zero overshoot, crisp ~550–1000ms glide, velocity-preserving)
          const stiffness = 68;
          const damping = 2 * Math.sqrt(stiffness);
          const springDt = Math.min(0.05, dt);
          const subDt = springDt * 0.5;
          for (let s = 0; s < 2; s++) {
            const dLonStep = wrap(targetLon - centre);
            const dTiltStep = targetTilt - tilt;
            // Guard exact +/-180° antipode branch cut so opposing carry velocity never flips sign
            if (Math.abs(dLonStep) > 168 && springLonVel * dLonStep < 0) springLonVel *= 0.25;
            const aLon = dLonStep * stiffness - springLonVel * damping;
            const aTilt = dTiltStep * stiffness - springTiltVel * damping;
            springLonVel += aLon * subDt;
            springTiltVel += aTilt * subDt;
            centre = wrap(centre + springLonVel * subDt);
            tilt = clamp(tilt + springTiltVel * subDt, -68, 68);
          }
          velocity = springLonVel;
          tiltVelocity = springTiltVel;

          const dLon = wrap(targetLon - centre);
          const dTilt = targetTilt - tilt;

          // Trigger arrival shockwave organically as the destination locks into view
          if (arrivalOrigin && Math.abs(dLon) < 8 && Math.abs(dTilt) < 6) {
            const p = arrivalOrigin;
            arrivalOrigin = null;
            spawnRipple(p.lat, p.lon, { color: p.color, strength: 1.05 });
            if (selectedCountry && countrySelectedAt > now) countrySelectedAt = now;
            if (p.dropPin && activePin) activePin.droppedAt = now;
          }

          if (
            Math.abs(dLon) < 0.06
            && Math.abs(dTilt) < 0.06
            && Math.abs(springLonVel) < 0.25
            && Math.abs(springTiltVel) < 0.25
          ) {
            centre = wrap(targetLon);
            tilt = clamp(targetTilt, -68, 68);
            targetLon = null;
            targetTilt = null;
            springLonVel = 0;
            springTiltVel = 0;
            velocity = 0;
            tiltVelocity = 0;
            releasedAt = now;
            if (arrivalOrigin) {
              const p = arrivalOrigin;
              arrivalOrigin = null;
              spawnRipple(p.lat, p.lon, { color: p.color, strength: 1.05 });
              if (selectedCountry && countrySelectedAt > now) countrySelectedAt = now;
              if (p.dropPin && activePin) activePin.droppedAt = now;
            }
          }
        }
      } else if (!still && !dragging) {
        // Pause auto-spin while user has actively selected a country via dial; blend auto-spin smoothly back in after release
        const autoSpeed = dialActive() && selectedCountry ? 0 : o().speed;
        const spinBlend = clamp((now - releasedAt) / 700);
        centre -= autoSpeed * spinBlend * dt - velocity * dt;
        tilt = clamp(tilt + tiltVelocity * dt, -68, 68);
        velocity *= Math.exp(-dt * 3.4);
        tiltVelocity *= Math.exp(-dt * 5.2);
        if (Math.abs(velocity) < 0.4) velocity = 0;
        if (Math.abs(tiltVelocity) < 0.25) tiltVelocity = 0;
      }
      centre = wrap(centre);

      // 2. Prune finished ripples & decay hover strength smoothly
      for (let i = ripples.length - 1; i >= 0; i--) {
        if (now - ripples[i].startedAt >= ripples[i].duration) ripples.splice(i, 1);
      }
      if (hoverState.active) {
        hoverState.strength = Math.min(1, hoverState.strength + dt * 9);
      } else if (hoverState.strength > 0) {
        hoverState.strength = Math.max(0, hoverState.strength - dt * 5.5);
      }

      // 3. Compute country flood wave radius (0 -> π over 560ms after countrySelectedAt)
      let countryFloodCos = -1.1;
      let flooding = false;
      if (selectedCountry && !still) {
        const elapsed = now - countrySelectedAt;
        if (elapsed < 0) {
          countryFloodCos = 1.1; // hasn't started yet (waiting for glide)
          flooding = true;
        } else if (elapsed < 580) {
          const ft = 1 - Math.pow(1 - elapsed / 580, 3);
          countryFloodCos = Math.cos(ft * Math.PI * 0.95);
          flooding = true;
        }
      }
      const pinAnimating = Boolean(activePin && !still && now - activePin.droppedAt < 820);

      const markers: readonly GlobeMarker[] = o().markers ?? o().points ?? [];
      const arcs = o().arcs;
      const modeNow = activeMode();
      const layoutNow = activeLayout();
      const px = width / Math.max(1, lastBoxW);
      const dialResPx = dialReserveCss() * px;
      const luxuryMode = modeNow === 'mercury' || modeNow === 'prism' || modeNow === 'foil' || modeNow === 'silk';
      const richOverlay = hasRichOverlay() || ripples.length > 0;
      const useDirectRetinaSphere = sphere() && richOverlay;
      const hasVectorOverlay = markers.length > 0 || (arcs?.length ?? 0) > 0 || (Boolean(activePin) && Boolean(o().pin));
      const useColorOverlay = useDirectRetinaSphere || (hasVectorOverlay && (luxuryMode || Boolean(o().accent) || Boolean(o().pin)));

      // Sync curved radial dial geometry to match exact globe rim!
      if (dialCtrl) {
        const cssGeom = globeGeometry(lastBoxW, lastBoxH, o().size, layoutNow, dialReserveCss());
        dialCtrl.layout({ ...cssGeom, w: lastBoxW, h: lastBoxH, layout: layoutNow });
      }

      const resolvedInkHex = resolveColor(o().ink ?? '--ascii-ink-strong', element) ?? (dark ? '#ece8df' : '#18181b');
      const inkRgb = hexRgb(resolvedInkHex) as [number, number, number];
      const accentRgb = hexToRgbTuple(resolveAccentHex());
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const retScale = Math.min(1, MAX_SPHERE / Math.max(lastBoxW * dpr, lastBoxH * dpr, 1));
      const retW = Math.max(8, Math.round(lastBoxW * dpr * retScale));
      const retH = Math.max(8, Math.round(lastBoxH * dpr * retScale));
      const retPx = retW / Math.max(1, lastBoxW);
      const dialResRet = dialReserveCss() * retPx;
      const customField = Boolean(o().land || o().charset || o().dots === 'field' || hasCustomFieldLook(o().look));

      if (sphere()) {
        opticalGl?.hide();
        if (useDirectRetinaSphere) {
          const { R } = globeGeometry(retW, retH, o().size, layoutNow, dialResRet);
          const Rcss = R / Math.max(0.5, retPx);
          const spacing = o().spacing ?? clamp(Rcss * 0.0052, 2.6, 3.4);
          const step = clamp((spacing / (Math.max(1, Rcss) * 1.18)) / RAD, 0.34, 3.4);
          const dotSet = getAtlasDotSet(step, o().land ? land : undefined, o().land ? landKey : 'ne50m');
          // Crisp native 1x1 physical Retina rendering directly on overlay — ZERO 2x2 blockiness & ZERO 10 MB blank texImage2D upload!
          pen.clearRect(0, 0, width, height);
          const op = ensureOverlay();
          if (overlay && op) {
            if (overlay.width !== retW || overlay.height !== retH) {
              overlay.width = retW;
              overlay.height = retH;
            }
            op.clearRect(0, 0, retW, retH);
            paintRetinaSphere({
              pen: op, w: retW, h: retH, px: retPx, centre, tilt, size: o().size,
              layout: layoutNow, dialReserve: dialResRet, dotSet,
              graticule: o().graticule, backside: o().backside, spacing,
              atmosphere: o().atmosphere, oceanDots: o().oceanDots,
              inkRgb, accentRgb, monochrome: false, darkSurface: dark,
              selectedCountryId: selectedCountry?.id ?? 0,
              countryOrigin, countryFloodCos,
              ripples, hover: o().hover !== false ? hoverState : null, now,
            });
            globeRoutes(op, markers, centre, tilt, retW, retH, o().size, now, still, arcs, o().accent, layoutNow, dialResRet);
            if (activePin && o().pin) {
              drawDropPin(op, activePin, centre, tilt, retW, retH, retPx, o().size, layoutNow, dialResRet, now, still, dark);
            }
          }
        } else {
          // Bare monochrome single-canvas mode (preserves 1-canvas DOM footprint & full GlyphField ink inheritance)
          const { R } = globeGeometry(width, height, o().size, layoutNow, dialResPx);
          const Rcss = R / Math.max(0.5, px);
          const spacing = o().spacing ?? clamp(Rcss * 0.0052, 2.6, 3.4);
          const step = clamp((spacing / (Math.max(1, Rcss) * 1.18)) / RAD, 0.34, 3.4);
          const dotSet = getAtlasDotSet(step, o().land ? land : undefined, o().land ? landKey : 'ne50m');
          clearOverlay();
          paintRetinaSphere({
            pen, w: width, h: height, px, centre, tilt, size: o().size,
            layout: layoutNow, dialReserve: dialResPx, dotSet,
            graticule: o().graticule, backside: o().backside, spacing,
            atmosphere: o().atmosphere, oceanDots: o().oceanDots,
            inkRgb: [255, 255, 255], accentRgb: [255, 255, 255], monochrome: true, darkSurface: dark,
            selectedCountryId: 0, countryOrigin: null, countryFloodCos: -1.1,
            ripples, hover: o().hover !== false ? hoverState : null, now,
          });
          globeRoutes(pen, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent, layoutNow, dialResPx);
        }
      } else if (!customField && luxuryMode) {
        // Native 2x Retina WebGL2 3D PBR Optical Sphere (Liquid Mercury, Prismatic Crystal, 24K Gold Foil, Kinetic Silk)
        const glRenderer = ensureOpticalGl();
        const { cx, cy, R } = globeGeometry(retW, retH, o().size, layoutNow, dialResRet);
        const prepared = ripples.length > 0 ? prepareRipples(ripples, now) : [];
        const renderedGl = Boolean(glRenderer && glRenderer.render({
          mode: modeNow as GlobeOpticalMode,
          width: retW,
          height: retH,
          px: retPx,
          cx,
          cy,
          R,
          centre,
          tilt,
          dialReserve: dialResRet,
          backside: o().backside,
          graticule: o().graticule,
          darkSurface: dark,
          inkRgb,
          accentRgb,
          selectedCountryId: selectedCountry?.id ?? 0,
          countryOrigin,
          countryFloodCos,
          ripples: prepared,
          hover: o().hover !== false && hoverState.strength > 0.01 ? hoverState : null,
          now,
        }));

        if (renderedGl) {
          pen.clearRect(0, 0, width, height);
          if (hasVectorOverlay) {
            const op = ensureOverlay();
            if (overlay && op) {
              if (overlay.width !== retW || overlay.height !== retH) {
                overlay.width = retW;
                overlay.height = retH;
              }
              op.clearRect(0, 0, retW, retH);
              globeRoutes(op, markers, centre, tilt, retW, retH, o().size, now, still, arcs, o().accent, layoutNow, dialResRet);
              if (activePin && o().pin) {
                drawDropPin(op, activePin, centre, tilt, retW, retH, retPx, o().size, layoutNow, dialResRet, now, still, dark);
              }
            }
          } else {
            clearOverlay();
          }
        } else {
          // Graceful fallback when WebGL2 is unavailable (e.g., headless unit tests)
          if (!image || image.width !== width || image.height !== height) image = pen.createImageData(width, height);
          globeFrame(image, centre, tilt, o().size, land, o().graticule, o().backside, {
            layout: layoutNow,
            dialReserve: dialResPx,
            ripples,
            now,
            hover: o().hover !== false ? hoverState : null,
            selectedCountryId: selectedCountry?.id ?? 0,
            countryFloodCos,
            countryOrigin,
            useAtlas: true,
            useSourceRgb: wantSourceColor() && dark,
            darkSurface: dark,
            inkRgb,
            accentRgb,
          });
          pen.putImageData(image, 0, 0);
          clearOverlay();
          globeRoutes(pen, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent, layoutNow, dialResPx);
        }
      } else if (!customField && (modeNow === 'braille' || modeNow === 'ascii' || modeNow === 'halftone')) {
        // Native 2x Retina 8x8 Bayer Dithered 2x4 Braille, Editorial Swiss Letterpress ASCII, and 45° Print Halftone
        opticalGl?.hide();
        pen.clearRect(0, 0, width, height);
        const op = ensureOverlay();
        if (overlay && op) {
          if (overlay.width !== retW || overlay.height !== retH) {
            overlay.width = retW;
            overlay.height = retH;
          }
          op.clearRect(0, 0, retW, retH);
          const { cx, cy, R } = globeGeometry(retW, retH, o().size, layoutNow, dialResRet);
          const prepared = ripples.length > 0 ? prepareRipples(ripples, now) : [];
          const modeParams = {
            pen: op,
            w: retW,
            h: retH,
            px: retPx,
            cx,
            cy,
            R,
            centre,
            tilt,
            dialReserve: dialResRet,
            backside: o().backside,
            graticule: o().graticule,
            darkSurface: dark,
            inkRgb,
            accentRgb,
            selectedCountryId: selectedCountry?.id ?? 0,
            countryOrigin,
            countryFloodCos,
            ripples: prepared,
            hover: o().hover !== false && hoverState.strength > 0.01 ? hoverState : null,
          };
          if (modeNow === 'braille') paintRetinaBrailleSphere(modeParams);
          else if (modeNow === 'ascii') paintRetinaAsciiSphere(modeParams);
          else paintRetinaHalftoneSphere(modeParams);
          globeRoutes(op, markers, centre, tilt, retW, retH, o().size, now, still, arcs, o().accent, layoutNow, dialResRet);
          if (activePin && o().pin) {
            drawDropPin(op, activePin, centre, tilt, retW, retH, retPx, o().size, layoutNow, dialResRet, now, still, dark);
          }
        }
      } else {
        // Custom `land` / `charset` / `dots: 'field'` / `look` override GPU GlyphField path
        opticalGl?.hide();
        if (!image || image.width !== width || image.height !== height) image = pen.createImageData(width, height);
        const useSourceRgb = wantSourceColor() && dark;
        globeFrame(image, centre, tilt, o().size, land, o().graticule, o().backside, {
          layout: layoutNow,
          dialReserve: dialResPx,
          ripples,
          now,
          hover: o().hover !== false ? hoverState : null,
          selectedCountryId: selectedCountry?.id ?? 0,
          countryFloodCos,
          countryOrigin,
          useAtlas: !o().land,
          useSourceRgb,
          darkSurface: dark,
          inkRgb,
          accentRgb,
        });
        pen.putImageData(image, 0, 0);

        if (useColorOverlay) {
          const op = ensureOverlay();
          if (overlay && op) {
            if (overlay.width !== width || overlay.height !== height) {
              overlay.width = width;
              overlay.height = height;
            }
            op.clearRect(0, 0, width, height);
            globeRoutes(op, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent, layoutNow, dialResPx);
            if (activePin && o().pin) {
              drawDropPin(op, activePin, centre, tilt, width, height, px, o().size, layoutNow, dialResPx, now, still, dark);
            }
          }
        } else {
          clearOverlay();
          globeRoutes(pen, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent, layoutNow, dialResPx);
        }
      }

      const autoSpinning = (dialActive() && selectedCountry ? 0 : o().speed) !== 0;
      return !still && (
        autoSpinning
        || markers.length > 0
        || (arcs?.length ?? 0) > 0
        || dragging
        || velocity !== 0
        || tiltVelocity !== 0
        || targetLon !== null
        || targetTilt !== null
        || ripples.length > 0
        || hoverState.strength > 0.01
        || flooding
        || pinAnimating
        || dialMoving
      );
    },
  });

  const syncDial = () => {
    if (!surface || typeof document === 'undefined') return;
    const raw = o().dial;
    if (!raw) {
      dialCtrl?.destroy();
      dialCtrl = null;
      return;
    }
    const dialOpts: GlobeDialOptions = typeof raw === 'object' ? raw : {};
    if (dialCtrl) {
      dialCtrl.update(dialOpts);
      return;
    }
    const dialCallbacks: GlobeDialCallbacks = {
      onTarget(item) {
        const found = findGlobeCountry(item.code) ?? findGlobeCountry(item.name);
        if (found) {
          applyCountrySelection(found.code, { focus: true, ripple: true, fromDial: true });
        } else {
          selectedCountry = null;
          countryOrigin = null;
          lastTargetedCustomCode = item.code;
          const now = kitNow(state);
          const col = item.color ?? resolveAccentHex();
          const targetTiltVal = targetTiltFor(item.lat);
          const dist = Math.abs(wrap(item.lon - centre)) + Math.abs(targetTiltVal - tilt);
          if (o().pin) {
            activePin = { lat: item.lat, lon: item.lon, droppedAt: now + (dist > 3 ? 380 : 0), rgb: hexToRgbTuple(col) };
          }
          if (dist > 3) {
            if (o().ripple !== false) {
              arrivalOrigin = { lat: item.lat, lon: item.lon, color: col, dropPin: Boolean(o().pin) };
            }
            rotateTo(item.lon, targetTiltVal);
          } else {
            arrivalOrigin = null;
            if (dist > 0.06) rotateTo(item.lon, targetTiltVal);
            if (o().ripple !== false) spawnRipple(item.lat, item.lon, { color: col, strength: 1.05 });
          }
        }
      },
      onPreview(item) {
        // Gently steer spring camera during slow manual scrubbing without firing premature ripples
        lastTargetedCustomCode = null;
        arrivalOrigin = null;
        rotateTo(item.lon, targetTiltFor(item.lat));
      },
      onSettle(item) {
        const found = findGlobeCountry(item.code) ?? findGlobeCountry(item.name);
        if (found) {
          if (selectedCountry?.code === found.code) {
            // Avoid double-triggering flood/ripple when onTarget() already started focusing this country
            if (targetLon === null && Math.abs(wrap(found.lon - centre)) > 4) {
              rotateTo(found.lon, targetTiltFor(found.lat));
            }
            return;
          }
          applyCountrySelection(found.code, { focus: true, ripple: true, fromDial: true });
        } else {
          if (selectedCountry === null && lastTargetedCustomCode === item.code) {
            lastTargetedCustomCode = null;
            return;
          }
          lastTargetedCustomCode = null;
          selectedCountry = null;
          countryOrigin = null;
          const now = kitNow(state);
          const col = item.color ?? resolveAccentHex();
          const targetTiltVal = targetTiltFor(item.lat);
          const dist = Math.abs(wrap(item.lon - centre)) + Math.abs(targetTiltVal - tilt);
          if (o().pin) activePin = { lat: item.lat, lon: item.lon, droppedAt: now + (dist > 3 ? 380 : 0), rgb: hexToRgbTuple(col) };
          if (dist > 3) {
            if (o().ripple !== false) {
              arrivalOrigin = { lat: item.lat, lon: item.lon, color: col, dropPin: Boolean(o().pin) };
            }
            rotateTo(item.lon, targetTiltVal);
          } else {
            arrivalOrigin = null;
            if (dist > 0.06) rotateTo(item.lon, targetTiltVal);
            if (o().ripple !== false) spawnRipple(item.lat, item.lon, { color: col, strength: 1.05 });
          }
        }
      },
      isReduced: () => Boolean(o().reducedMotion),
      accentColor: () => resolveAccentHex(),
      isDark: () => isDark(element),
    };
    dialCtrl = createGlobeDial(element, dialOpts, dialCallbacks, () => surface?.kick());
    if (selectedCountry) {
      dialCtrl.select(selectedCountry.code, { silent: true, immediate: true });
    }
  };

  const hitTestPointer = (clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const w = rect.width || lastBoxW || 400;
    const h = rect.height || lastBoxH || 400;
    const hit = globeUnproject(x, y, centre, tilt, w, h, o().size, activeLayout(), dialReserveCss());
    if (!hit) return null;
    const country = o().land ? undefined : globeCountryAt(hit.lat, hit.lon);
    let marker: GlobeMarker | undefined;
    const markers = o().markers ?? o().points;
    if (markers && markers.length > 0) {
      let bestDist = 20 * 20;
      for (const m of markers) {
        const p = globeProject(m, centre, tilt, w, h, o().size, activeLayout(), dialReserveCss());
        if (!p.front) continue;
        const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d2 < bestDist) {
          bestDist = d2;
          marker = m;
        }
      }
    }
    return { ...hit, country, marker };
  };

  const eventTime = (ev?: PointerEvent) =>
    ev && typeof ev.timeStamp === 'number' && ev.timeStamp > 0 ? ev.timeStamp : kitNow(state);

  const down = (event: PointerEvent) => {
    if ((event.button !== undefined && event.button !== 0) || !surface) return;
    // Never steal pointer interactions from the curved radial country dial
    if ((event.target as Element | null)?.closest?.('.af-gdial')) return;
    pointerDown = true;
    downX = lastX = event.clientX ?? 0;
    downY = lastY = event.clientY ?? 0;
    dragMoved = 0;
    const at = eventTime(event);
    lastAt = at;
    lastMoveNow = at;
    if (o().drag) {
      dragging = true;
      velocity = 0;
      tiltVelocity = 0;
      springLonVel = 0;
      springTiltVel = 0;
      targetLon = null;
      targetTilt = null;
      arrivalOrigin = null;
      styles.set(element, 'cursor', 'grabbing');
      try {
        (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore synthetic / non-active pointer capture errors
      }
      surface.kick();
    }
  };

  const move = (event: PointerEvent) => {
    if (!surface) return;
    if (dragging && o().drag) {
      const rect = element.getBoundingClientRect();
      const { R } = globeGeometry(rect.width || 400, rect.height || 400, o().size, activeLayout(), dialReserveCss());
      const effR = Math.max(1, R) * FRONT_PERSP;
      const latCos = clamp(Math.cos(tilt * RAD), 0.42, 1);
      const at = eventTime(event);
      const cx = event.clientX ?? lastX;
      const cy = event.clientY ?? lastY;
      const dx = cx - lastX;
      const dy = cy - lastY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      const turned = -(dx / effR) / RAD / latCos;
      const tilted = (dy / effR) / RAD;
      centre += turned;
      tilt = clamp(tilt + tilted, -68, 68);
      if (at > lastAt) {
        const dtMs = Math.max(4, at - lastAt);
        const instLonVel = clamp((turned / dtMs) * 1000, -240, 240);
        const instTiltVel = clamp((tilted / dtMs) * 1000, -140, 140);
        const a = 1 - Math.exp(-dtMs / 28);
        velocity = velocity * (1 - a) + instLonVel * a;
        tiltVelocity = tiltVelocity * (1 - a) + instTiltVel * a;
      }
      lastX = cx;
      lastY = cy;
      lastAt = at;
      lastMoveNow = at;
      surface.kick();
      return;
    }

    // Hover geodesic wake & country/marker hover callback
    if (o().hover !== false || o().onHover) {
      if (event.clientX === undefined || event.clientY === undefined) return;
      const hit = hitTestPointer(event.clientX, event.clientY);
      if (hit) {
        hoverState.ox = hit.x0;
        hoverState.oy = hit.y0;
        hoverState.oz = hit.z0;
        hoverState.active = true;
        if (o().hover === 'ripple' && o().ripple !== false) {
          const now = kitNow(state);
          const dist = Math.hypot(event.clientX - hoverState.lastX, event.clientY - hoverState.lastY);
          if (dist > 34 && now - hoverState.lastRippleAt > 260) {
            hoverState.lastRippleAt = now;
            hoverState.lastX = event.clientX;
            hoverState.lastY = event.clientY;
            spawnRipple(hit.lat, hit.lon, { strength: 0.45, duration: 1050, width: 0.095 });
          }
        }
        o().onHover?.({ lat: hit.lat, lon: hit.lon, country: hit.country, marker: hit.marker });
        surface.kick();
      } else if (hoverState.active) {
        hoverState.active = false;
        o().onHover?.(null);
        surface.kick();
      }
    }
  };

  const up = (event: PointerEvent) => {
    const wasDown = pointerDown;
    pointerDown = false;
    const wasDragging = dragging;
    dragging = false;
    if (wasDragging && o().drag) {
      styles.set(element, 'cursor', 'grab');
    }
    if (!wasDown || !surface) return;

    const upNow = eventTime(event);
    if (wasDragging) {
      releasedAt = kitNow(state);
      // Dead-stop guard: if pointer paused > 65ms before lifting, zero momentum so releasing never flings accidentally
      if (upNow - lastMoveNow > 65) {
        velocity = 0;
        tiltVelocity = 0;
      }
    }

    const endX = event?.clientX ?? lastX;
    const endY = event?.clientY ?? lastY;
    const travel = Math.max(dragMoved, Math.hypot(endX - downX, endY - downY));
    if (travel < 6 && event?.clientX !== undefined && event?.clientY !== undefined) {
      // Crisp click / tap on the sphere -> rock-steady highlight + geodesic shockwave right from clicked (hit.lat, hit.lon)
      velocity = 0;
      tiltVelocity = 0;
      const hit = hitTestPointer(endX, endY);
      if (hit) {
        const shouldSelectCountry = (o().selectOnClick ?? (Boolean(o().dial) || o().country !== undefined)) && Boolean(hit.country);
        if (shouldSelectCountry && hit.country) {
          applyCountrySelection(hit.country.code, {
            focus: false,
            ripple: true,
            origin: { lat: hit.lat, lon: hit.lon },
          });
        } else if (o().ripple !== false) {
          spawnRipple(hit.lat, hit.lon, {
            color: hit.marker?.color ?? resolveRippleHex(),
            strength: hit.marker ? 1.15 : 0.95,
          });
        }
        o().onClick?.({ lat: hit.lat, lon: hit.lon, country: hit.country, marker: hit.marker });
      }
    }
    if (wasDragging || travel < 6) surface.kick();
  };

  const leave = () => {
    if (hoverState.active) {
      hoverState.active = false;
      o().onHover?.(null);
      surface?.kick();
    }
  };

  const syncDragStyles = (enabled: boolean) => {
    if (!surface) return;
    if (enabled) {
      styles.set(element, 'touch-action', 'none');
      styles.set(element, 'cursor', dragging ? 'grabbing' : 'grab');
    } else {
      dragging = false;
      styles.set(element, 'touch-action', '');
      styles.set(element, 'cursor', '');
    }
  };

  const syncLabel = (text: string | undefined) => {
    if (text) {
      if (!label && surface) {
        label = srOnly(text);
        element.appendChild(label);
      } else if (label) {
        label.textContent = text;
      }
    } else if (label) {
      label.textContent = '';
    }
  };

  if (surface) {
    if (label) element.appendChild(label);
    if (o().drag) syncDragStyles(true);
    syncDial();
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('pointerleave', leave);
  }

  const h = handle(() => surface, state, (next) => {
    if (next.tilt !== undefined && targetTilt === null) tilt = next.tilt;
    syncLabel(next.label);
    syncDial();
    surface?.refresh();
  }, {
    rotateTo(lon: number, lat?: number) { rotateTo(lon, lat); },
    focus(lat: number, lon: number) {
      const targetTiltVal = targetTiltFor(lat);
      if (o().ripple !== false) {
        arrivalOrigin = { lat, lon, color: resolveRippleHex(), dropPin: Boolean(o().pin) };
      }
      if (o().pin) {
        activePin = { lat, lon, droppedAt: kitNow(state) + 400, rgb: hexToRgbTuple(resolveAccentHex()) };
      }
      rotateTo(lon, targetTiltVal);
    },
    ripple(lat: number, lon: number, rOpts?: GlobeRippleOptions) {
      spawnRipple(lat, lon, rOpts);
    },
    pulse(lat: number, lon: number, rOpts?: GlobeRippleOptions) {
      spawnRipple(lat, lon, rOpts);
    },
    selectCountry(codeOrName: string | null, selOpts?: { focus?: boolean; ripple?: boolean }) {
      return applyCountrySelection(codeOrName, selOpts);
    },
    setMode(mode: GlobeMode) {
      if (state.current.mode === mode) return;
      state.current = { ...state.current, mode };
      surface?.refresh();
    },
    setLayout(layout: GlobeLayout) {
      if (state.current.layout === layout) return;
      state.current = { ...state.current, layout };
      surface?.refresh();
    },
    get lon() { return wrap(centre); },
    get tilt() { return tilt; },
    get mode() { return activeMode(); },
    get layout() { return activeLayout(); },
    get country() { return selectedCountry; },
  }, () => {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', up);
    element.removeEventListener('pointerleave', leave);
    dialCtrl?.destroy();
    dialCtrl = null;
    opticalGl?.destroy();
    opticalGl = null;
    overlay?.remove();
    overlay = null;
    overlayPen = null;
    label?.remove();
    styles.restore();
  });

  const baseUpdate = h.update;
  h.update = (next) => {
    const normalizedMode = next.mode ?? normalizeGlobeMode(next.finish ?? next.mark);
    const patch = normalizedMode !== undefined && next.mode === undefined ? { ...next, mode: normalizedMode } : next;
    if ('lon' in patch && patch.lon !== undefined && Number.isFinite(patch.lon)) {
      centre = wrap(patch.lon);
      targetLon = null;
      targetTilt = null;
      arrivalOrigin = null;
      springLonVel = 0;
      springTiltVel = 0;
      velocity = 0;
      tiltVelocity = 0;
    }
    if ('drag' in patch && patch.drag !== undefined) {
      syncDragStyles(patch.drag);
    }
    baseUpdate(patch);
    if ('pin' in patch) {
      if (!patch.pin) {
        activePin = null;
      } else if (selectedCountry) {
        activePin = { lat: selectedCountry.lat, lon: selectedCountry.lon, droppedAt: kitNow(state), rgb: hexToRgbTuple(resolveAccentHex()) };
      }
      surface?.kick();
    }
    if ('country' in patch && patch.country !== undefined) {
      applyCountrySelection(patch.country, { focus: true, ripple: true });
    }
  };
  return h;
}
