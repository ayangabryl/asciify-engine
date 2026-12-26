import type { GlyphFieldOptions } from '../field';
import { clamp, handle, hexRgb, house, isDark, kitNow, mountSurface, resolveColor, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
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
import { createGlobeDial, type GlobeDialController, type GlobeDialItem, type GlobeDialOptions } from './globe-dial';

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
  /** Ripple duration in ms. Default 1550. */
  duration?: number;
  /** Wave amplitude / intensity (0.2 to 2.0). Default 1. */
  strength?: number;
  /** Optional hex colour override for this ripple wave. */
  color?: string;
  /** Angular half-width of the primary wave crest in radians. Default 0.12. */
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
  /** Luminous accent colour for selected countries, ripple waves, drop pin, markers, and network arcs (e.g. `'#f26522'` or `'#78b7ff'`). */
  accent?: string;
  /** Atmospheric Fresnel rim glow intensity, 0 to 1. Default 0.34. */
  atmosphere?: number;
  /** High-level optical render mode: `'dots'` (crisp 1-bit Retina sphere dots), `'ascii'`, `'braille'`, `'halftone'`, `'mercury'`, `'prism'`, `'foil'`, or `'silk'`. Default `'dots'`. */
  mode?: GlobeMode;
  /** Alias for `mode` (optical surface finish). */
  finish?: GlobeMode;
  /** Alias for `mode` (`'dot'` maps to `'dots'`, `'glyph'` maps to `'ascii'`). */
  mark?: GlobeMode | 'dot' | 'glyph';
  /** Framing layout: `'full'` (centered complete sphere, default) or `'dome'` (monumental upper hemisphere rising from the bottom edge). */
  layout?: GlobeLayout;
  /** Highlight a country by ISO alpha-2 code (`'US'`, `'JP'`, `'RU'`, `'CN'`) or name (`'Japan'`), flooding its Natural Earth borders in `accent`. */
  country?: string | null;
  /** Interactive 3D geodesic ripple shockwaves on click, country selection, and `focus()`. Default true. */
  ripple?: boolean | GlobeRippleOptions;
  /** Override colour for geodesic ripple waves (defaults to `accent` or ink). */
  rippleColor?: string;
  /** Pointer hover response across the 3D sphere: `'lift'` (3D radial lift + sheen, default), `'glow'`, `'ripple'` (micro-wave wake), or `false`. */
  hover?: GlobeHover;
  /** Subtle sparse ocean micro-dots giving crisp 3D spherical volume and carrying ripples across open sea. Boolean or opacity 0..1. Default true. */
  oceanDots?: boolean | number;
  /** Click any country directly on the sphere to highlight its borders, drop a pin, and ripple. Default true when `dial` or `country` is used. */
  selectOnClick?: boolean;
  /** Render a tactile spring drop-in pin on the selected country or focused point. Default true when `country` or `dial` is set. */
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
  /** For `dots: 'sphere'`: CSS pixels between neighbouring dots where the globe faces you. Default ~1.45% of the radius, at least 3.0. */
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
  atmosphere: 0.34,
  ripple: true as boolean | GlobeRippleOptions,
  hover: 'lift' as GlobeHover,
  oceanDots: true as boolean | number,
};

const RAD = Math.PI / 180;
const MAX_SOURCE = 360;
const MAX_SPHERE = 2200;
const MAX_RIPPLES = 6;
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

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

/** Converts a 2D pixel coordinate `(x, y)` on the sphere back into geographic `(lat, lon)` and Earth-fixed unit vector. */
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
  const vx = (x - cx) / R;
  const vy = (cy - y) / R;
  const r2 = vx * vx + vy * vy;
  if (r2 > 1) return null;
  const vz = Math.sqrt(Math.max(0, 1 - r2));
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

/** Fast harmonic geodesic ripple evaluation across active ripples (in Earth-fixed unit vector space). */
function evaluateWaveAt(
  x0: number,
  y0: number,
  z0: number,
  ripples: readonly ActiveRipple[],
  now: number,
  hover: HoverState | null,
  out: [number, number, number, number, number], // [waveLift, glowBoost, r, g, b]
) {
  let lift = 0;
  let glow = 0;
  let cr = 0;
  let cg = 0;
  let cb = 0;
  let colorWeight = 0;

  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i];
    const age = (now - rip.startedAt) / rip.duration;
    if (age < 0 || age >= 1) continue;
    // Calibrated hemisphere travel (0 -> 0.78π rad ≈ 140°) so the concentric shockwave visibly sweeps all continents & oceans!
    const progress = 1 - Math.pow(1 - age, 1.75);
    const front = progress * Math.PI * 0.78;
    const band = rip.width * 5.2;
    const cosTheta = x0 * rip.ox + y0 * rip.oy + z0 * rip.oz;
    const minCos = front + band >= Math.PI ? -1.01 : Math.cos(front + band);
    const maxCos = front - band <= 0 ? 1.01 : Math.cos(front - band);
    if (cosTheta < minCos || cosTheta > maxCos) continue;

    const theta = Math.acos(clamp(cosTheta, -1, 1));
    const phase = (theta - front) / rip.width;
    const decay = Math.pow(1 - age, 1.12) * rip.strength;
    // Crisp tactile 3-part capillary wave: bright leading crest + deep dark trough + secondary harmonic ring
    const crest = Math.exp(-0.5 * phase * phase);
    const trough = -0.62 * Math.exp(-0.5 * ((phase + 1.45) / 0.8) ** 2);
    const harmonic = 0.52 * Math.exp(-0.5 * ((phase + 2.85) / 0.88) ** 2);
    const w = (crest + trough + harmonic) * decay;
    lift += w;
    const posW = Math.max(0, (crest + harmonic * 0.78) * decay);
    if (posW > 0.01) {
      glow += posW;
      cr += rip.rgb[0] * posW;
      cg += rip.rgb[1] * posW;
      cb += rip.rgb[2] * posW;
      colorWeight += posW;
    }
  }

  if (hover && hover.strength > 0.01) {
    const cosH = x0 * hover.ox + y0 * hover.oy + z0 * hover.oz;
    if (cosH > 0.96) {
      const thetaH = Math.acos(clamp(cosH, -1, 1));
      const hFall = Math.exp(-(thetaH * thetaH) / (2 * 0.095 * 0.095)) * hover.strength;
      lift += hFall * 0.62;
      glow += hFall * 0.48;
    }
  }

  out[0] = clamp(lift, -0.65, 1.6);
  out[1] = clamp(glow, 0, 1.5);
  if (colorWeight > 0.001) {
    out[2] = cr / colorWeight;
    out[3] = cg / colorWeight;
    out[4] = cb / colorWeight;
  } else {
    out[2] = 255;
    out[3] = 255;
    out[4] = 255;
  }
}

/** One frame of the globe as tones (white the densest) for ASCII/Braille/Halftone/Mercury/Prism/Foil/Silk modes. Exported for tests. */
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
  },
) {
  const { width: w, height: h, data } = image;
  const { cx, cy, R } = globeGeometry(w, h, size, extra?.layout ?? 'full', extra?.dialReserve ?? 0);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const c0 = centre * RAD, cosC = Math.cos(c0), sinC = Math.sin(c0);
  const ripples = extra?.ripples ?? [];
  const now = extra?.now ?? 0;
  const hover = extra?.hover ?? null;
  const hasWaves = ripples.length > 0 || (hover !== null && hover.strength > 0.01);
  const selId = extra?.selectedCountryId ?? 0;
  const floodCos = extra?.countryFloodCos ?? -1.1;
  const cOrig = extra?.countryOrigin ?? null;
  const useAtlas = extra?.useAtlas ?? false;
  const waveOut: [number, number, number, number, number] = [0, 0, 255, 255, 255];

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
        const cid = useAtlas ? globeCountryIdAt(lat, lon) : 0;
        const ground = useAtlas ? (cid !== 0 ? 1 : 0) : land(lat, lon);
        tone = ground > 0 ? ground * (0.5 + 0.5 * z) : 0.05 * z;
        if (selId > 0 && cid === selId) {
          const inFlood = !cOrig || (x0 * cOrig[0] + y0 * cOrig[1] + z0 * cOrig[2]) >= floodCos;
          if (inFlood) tone = Math.min(1, tone * 1.32 + 0.16);
        }
        if (graticule > 0) {
          const tol = (0.7 / (R * Math.max(z, 0.2))) / RAD;
          const dLat = Math.abs(lat - Math.round(lat / graticule) * graticule), dLon = Math.abs(lon - Math.round(lon / graticule) * graticule) * Math.cos(lat * RAD);
          if (dLat < tol || dLon < tol) tone = Math.max(tone, 0.22 * (0.4 + 0.6 * z));
        }
        if (backside > 0 && ground <= 0) {
          const [blat, blon] = world(nx, ny, -z);
          const far = useAtlas ? (isAtlasLand(blat, blon) ? 1 : 0) : land(blat, blon);
          if (far > 0) tone = Math.max(tone, far * backside * (0.35 + 0.65 * z));
        }
        if (hasWaves) {
          evaluateWaveAt(x0, y0, z0, ripples, now, hover, waveOut);
          if (waveOut[0] !== 0) {
            tone = clamp(tone + waveOut[0] * (ground > 0 ? 0.38 : 0.26));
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
  return [242, 101, 34];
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
 * Crisp 1-bit Retina sphere renderer with zero per-dot trig:
 *  - High-resolution Natural Earth 1:50m continents + optional subtle ocean micro-dots
 *  - Exact country border flood highlight in vivid 3D-shaded `accent`
 *  - Multi-wave 3D geodesic ripple shockwaves (radial lift + size pulse + luminous crest + trough)
 *  - Tactile pointer hover lift & sheen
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

  // Light direction in view space: slightly upper-left and front
  const lx = -0.36, ly = 0.44, lz = 0.82;

  // Optional subtle atmospheric rim (clean & restrained — never muddies dark canvas)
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
          if ((v[2] >= 0) === front) {
            const x = cx + v[0] * R, y = cy - v[1] * R;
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

  const baseDot = Math.max(px * 0.56, spacing * px * 0.32);
  const LEVELS = 22;
  const inkBuckets: number[][] = Array.from({ length: LEVELS }, () => []);
  const ACCENT_LEVELS = 10;
  const accentBuckets: number[][] = Array.from({ length: ACCENT_LEVELS }, () => []);
  const crestDots: number[] = []; // [x, y, r, strength, rCol, gCol, bCol]

  const hasWaves = ripples.length > 0 || (hover !== null && hover.strength > 0.01);
  const waveOut: [number, number, number, number, number] = [0, 0, 255, 255, 255];

  const pushInk = (x: number, y: number, r: number, alpha: number) => {
    if (alpha <= 0.015) return;
    const idx = Math.min(LEVELS - 1, Math.max(0, Math.round(alpha * (LEVELS - 1))));
    inkBuckets[idx].push(x, y, r);
  };
  const pushAccent = (x: number, y: number, r: number, shade: number) => {
    const idx = Math.min(ACCENT_LEVELS - 1, Math.max(0, Math.round(clamp(shade) * (ACCENT_LEVELS - 1))));
    accentBuckets[idx].push(x, y, r);
  };

  // 1. Subtle sparse ocean micro-dots (gives unmistakable 3D sphere volume & carries ripple rings over oceans!)
  const oceanAlpha = typeof oceanDots === 'number' ? clamp(oceanDots) : oceanDots ? (darkSurface ? 0.13 : 0.11) : 0;
  if (oceanAlpha > 0.005) {
    const oXyz = dotSet.oceanXyz;
    const oBaseR = Math.max(px * 0.42, baseDot * 0.42);
    for (let i = 0; i < oXyz.length; i += 3) {
      const x0 = oXyz[i], y0 = oXyz[i + 1], z0 = oXyz[i + 2];
      const wx = x0 * cosC - z0 * sinC;
      const wz = x0 * sinC + z0 * cosC;
      const vz = y0 * st + wz * ct;
      if (vz <= 0.02) continue;
      const vy = y0 * ct - wz * st;
      let lift = 1;
      let r = oBaseR * (0.55 + 0.45 * Math.sqrt(vz));
      let a = oceanAlpha * (0.28 + 0.72 * Math.pow(vz, 0.7));
      if (hasWaves) {
        evaluateWaveAt(x0, y0, z0, ripples, now, hover, waveOut);
        if (waveOut[0] !== 0) {
          const vzVis = Math.min(1, vz * 4.2);
          lift = 1 + waveOut[0] * 0.028 * vzVis;
          r *= clamp(1 + waveOut[0] * 0.72 * (0.35 + 0.65 * vzVis), 0.42, 2.15);
          a = clamp(a + Math.max(0, waveOut[1]) * 0.58 * vzVis + Math.min(0, waveOut[0]) * 0.14);
          if (!monochrome && waveOut[1] * vzVis > 0.18) {
            crestDots.push(cx + wx * R * lift, cy - vy * R * lift, r * 1.15, clamp(waveOut[1] * vzVis * 0.92), waveOut[2], waveOut[3], waveOut[4]);
            continue;
          }
        }
      }
      pushInk(cx + wx * R * lift, cy - vy * R * lift, r, a);
    }
  }

  // 2. High-resolution Natural Earth 1:50m land dots (far hemisphere + crisp near hemisphere + country flood + ripples)
  const lXyz = dotSet.landXyz;
  const lIds = dotSet.landIds;
  const backScale = Math.max(px * 0.4, baseDot * 0.34);

  for (let i = 0, d = 0; i < lXyz.length; i += 3, d++) {
    const x0 = lXyz[i], y0 = lXyz[i + 1], z0 = lXyz[i + 2];
    const wx = x0 * cosC - z0 * sinC;
    const wz = x0 * sinC + z0 * cosC;
    const vz = y0 * st + wz * ct;
    const vy = y0 * ct - wz * st;

    if (vz < 0) {
      if (backside > 0) {
        const ba = backside * 0.52 * (0.22 + 0.78 * -vz);
        pushInk(cx + wx * R, cy - vy * R, backScale, ba);
      }
      continue;
    }

    // Crisp 3D Lambertian + limb curvature shading
    const lambert = wx * lx + vy * ly + vz * lz;
    const day = 0.36 + 0.64 * Math.pow(clamp((lambert + 0.32) / 1.12), 1.05);
    const limb = 0.36 + 0.64 * Math.pow(vz, 0.48);
    let r = baseDot * (0.48 + 0.52 * Math.pow(vz, 0.42));
    let tone = day * limb;
    let lift = 1;
    let waveGlow = 0;
    let wr = ar, wg = ag, wb = ab;

    if (hasWaves) {
      evaluateWaveAt(x0, y0, z0, ripples, now, hover, waveOut);
      if (waveOut[0] !== 0) {
        const vzVis = Math.min(1, vz * 4.2);
        lift = 1 + waveOut[0] * 0.03 * vzVis;
        r *= clamp(1 + waveOut[0] * 0.56 * (0.35 + 0.65 * vzVis), 0.5, 1.82);
        tone = clamp(tone + waveOut[0] * 0.52 * (0.45 + 0.55 * vzVis));
        waveGlow = waveOut[1] * (0.35 + 0.65 * vzVis);
        wr = waveOut[2]; wg = waveOut[3]; wb = waveOut[4];
      }
    }

    const sx = cx + wx * R * lift;
    const sy = cy - vy * R * lift;
    // Slight viewport cull (especially saves work in dome layout where bottom ~40% is below canvas)
    if (sy - r > h + 4 || sy + r < -4 || sx - r > w + 4 || sx + r < -4) continue;

    // Selected country exact Natural Earth border flood!
    if (!monochrome && selectedCountryId > 0 && lIds[d] === selectedCountryId) {
      let inFlood = true;
      if (countryOrigin && countryFloodCos > -1) {
        inFlood = (x0 * countryOrigin[0] + y0 * countryOrigin[1] + z0 * countryOrigin[2]) >= countryFloodCos;
      }
      if (inFlood) {
        // Slightly fuller dot radius so the selected country reads as a cohesive glowing archipelago/continent
        const cShade = clamp(0.58 + 0.42 * day * (0.55 + 0.45 * Math.pow(vz, 0.35)) + waveGlow * 0.25);
        pushAccent(sx, sy, r * 1.1, cShade);
        continue;
      }
    }

    // Active geodesic wave crest chromatic glint across surrounding continents
    if (!monochrome && waveGlow > 0.2) {
      crestDots.push(sx, sy, r * 1.08, clamp(waveGlow * 0.92), wr, wg, wb);
      continue;
    }

    pushInk(sx, sy, r, tone);
  }

  // Flush monochrome / ink dot buckets (<= 22 single-path fills!)
  for (let k = 1; k < LEVELS; k++) {
    const b = inkBuckets[k];
    if (!b.length) continue;
    const alpha = k / (LEVELS - 1);
    pen.fillStyle = monochrome
      ? grey(alpha)
      : `rgba(${ir},${ig},${ib},${alpha.toFixed(3)})`;
    pen.beginPath();
    for (let i = 0; i < b.length; i += 3) {
      pen.moveTo(b[i] + b[i + 2], b[i + 1]);
      pen.arc(b[i], b[i + 1], b[i + 2], 0, Math.PI * 2);
    }
    pen.fill();
  }

  // Flush selected-country vivid accent buckets (<= 10 single-path fills!)
  if (!monochrome) {
    for (let k = 0; k < ACCENT_LEVELS; k++) {
      const b = accentBuckets[k];
      if (!b.length) continue;
      const shade = 0.52 + (k / (ACCENT_LEVELS - 1)) * 0.56;
      const rr = Math.min(255, Math.round(ar * shade + (shade > 0.96 ? (255 - ar) * 0.24 : 0)));
      const gg = Math.min(255, Math.round(ag * shade + (shade > 0.96 ? (255 - ag) * 0.24 : 0)));
      const bb = Math.min(255, Math.round(ab * shade + (shade > 0.96 ? (255 - ab) * 0.24 : 0)));
      pen.fillStyle = `rgb(${rr},${gg},${bb})`;
      pen.beginPath();
      for (let i = 0; i < b.length; i += 3) {
        pen.moveTo(b[i] + b[i + 2], b[i + 1]);
        pen.arc(b[i], b[i + 1], b[i + 2], 0, Math.PI * 2);
      }
      pen.fill();
    }

    // Flush glowing geodesic wave-crest dots (blended cleanly between ink and ripple accent)
    if (crestDots.length > 0) {
      const CREST_BINS = 5;
      const cBins: number[][] = Array.from({ length: CREST_BINS }, () => []);
      const sampleR = crestDots[4], sampleG = crestDots[5], sampleB = crestDots[6];
      for (let i = 0; i < crestDots.length; i += 7) {
        const bin = Math.min(CREST_BINS - 1, Math.max(0, Math.floor(crestDots[i + 3] * CREST_BINS)));
        cBins[bin].push(crestDots[i], crestDots[i + 1], crestDots[i + 2]);
      }
      for (let k = 0; k < CREST_BINS; k++) {
        const b = cBins[k];
        if (!b.length) continue;
        const mix = 0.28 + (k / (CREST_BINS - 1)) * 0.58;
        const rr = Math.min(255, Math.round(ir + (sampleR - ir) * mix + 32 * mix));
        const gg = Math.min(255, Math.round(ig + (sampleG - ig) * mix + 32 * mix));
        const bb = Math.min(255, Math.round(ib + (sampleB - ib) * mix + 32 * mix));
        const a = 0.62 + (k / (CREST_BINS - 1)) * 0.38;
        pen.fillStyle = `rgba(${rr},${gg},${bb},${a.toFixed(3)})`;
        pen.beginPath();
        for (let i = 0; i < b.length; i += 3) {
          pen.moveTo(b[i] + b[i + 2], b[i + 1]);
          pen.arc(b[i], b[i + 1], b[i + 2], 0, Math.PI * 2);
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
  atmosphere = 0.34,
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

/** Tactile spring drop-in pin rendered over the settled country / target point. */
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
  const dropT = clamp(elapsed / 320);
  // Crisp spring overshoot settle
  const eased = dropT >= 1 ? 1 : 1 - Math.pow(1 - dropT, 3) * Math.cos(dropT * Math.PI * 1.15);
  const [ar, ag, ab] = pin.rgb;
  const stemH = 18 * px * (0.4 + 0.6 * eased);
  const dropOffset = (1 - eased) * 24 * px;
  const headR = 4.6 * px;
  const x = at.x;
  const footY = at.y;
  const headY = footY - stemH - dropOffset;
  const alpha = clamp(dropT * 3.5);

  // Expanding touchdown impact ring right at the pin base
  if (!still && elapsed < 820) {
    const ringT = elapsed / 820;
    const ringR = (3 + ringT * 34) * px;
    pen.strokeStyle = `rgba(${ar},${ag},${ab},${((1 - ringT) ** 1.6 * 0.8).toFixed(3)})`;
    pen.lineWidth = Math.max(1.1, 1.45 * px);
    pen.beginPath();
    pen.arc(x, footY, ringR, 0, Math.PI * 2);
    pen.stroke();
  }

  // Soft dark surface shadow under pin so it pops unmistakably over bright accent country fill
  pen.fillStyle = `rgba(0,0,0,${(0.55 * alpha).toFixed(3)})`;
  pen.beginPath();
  pen.arc(x, footY, 2.8 * px, 0, Math.PI * 2);
  pen.fill();

  // Vertical pin needle with dark outer casing for high contrast over glowing accent dots
  pen.lineCap = 'round';
  pen.strokeStyle = darkSurface ? `rgba(10,10,12,${(0.75 * alpha).toFixed(3)})` : `rgba(250,249,245,${(0.78 * alpha).toFixed(3)})`;
  pen.lineWidth = Math.max(2.6, 3.4 * px);
  pen.beginPath();
  pen.moveTo(x, footY);
  pen.lineTo(x, headY + headR * 0.72);
  pen.stroke();

  pen.strokeStyle = `rgba(${ar},${ag},${ab},${(0.98 * alpha).toFixed(3)})`;
  pen.lineWidth = Math.max(1.4, 1.8 * px);
  pen.beginPath();
  pen.moveTo(x, footY);
  pen.lineTo(x, headY + headR * 0.72);
  pen.stroke();

  // High-contrast pin head: solid obsidian core + bold luminous accent ring + subtle outer shadow rim
  pen.fillStyle = darkSurface ? `rgba(10,10,13,${alpha.toFixed(3)})` : `rgba(248,247,243,${alpha.toFixed(3)})`;
  pen.beginPath();
  pen.arc(x, headY, headR + 1.2 * px, 0, Math.PI * 2);
  pen.fill();

  pen.strokeStyle = `rgba(${ar},${ag},${ab},${alpha.toFixed(3)})`;
  pen.lineWidth = Math.max(1.7, 2.2 * px);
  pen.beginPath();
  pen.arc(x, headY, headR * 0.88, 0, Math.PI * 2);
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
      const visible = q[2] >= 0 || q[0] * q[0] + q[1] * q[1] > 1;
      pts.push([cx + q[0] * R, cy - q[1] * R, visible]);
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

/** Where a point falls, in source pixels, and whether it faces the viewer. Exported for tests. */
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
  return { x: cx + wx * R, y: cy - vy * R, front: vz > 0, depth: vz };
}

const normalizeGlobeMode = (raw: GlobeMode | 'dot' | 'glyph' | undefined): GlobeMode | undefined => {
  if (raw === 'dot') return 'dots';
  if (raw === 'glyph') return 'ascii';
  return raw;
};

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
  let pendingArrivalRipple: { lat: number; lon: number; color?: string; dropPin?: boolean } | null = null;

  const targetTiltFor = (lat: number) =>
    activeLayout() === 'dome' ? clamp(lat - 28, -50, 48) : clamp(lat, -64, 64);

  let centre = initialCountry && options.lon === undefined ? initialCountry.lon : o().lon;
  let tilt = initialCountry && options.tilt === undefined
    ? ((options.layout ?? DEFAULTS.layout) === 'dome' ? clamp(initialCountry.lat - 28, -50, 48) : clamp(initialCountry.lat, -58, 58))
    : o().tilt;
  let velocity = 0;
  let tiltVelocity = 0;
  let dragging = false;
  let pointerDown = false;
  let downX = 0, downY = 0, lastX = 0, lastY = 0, dragMoved = 0, lastAt = 0, paintedAt = 0;
  let lastBoxW = 400, lastBoxH = 400;
  let image: ImageData | null = null;
  let turn: { from: number; to: number; tiltFrom: number; tiltTo: number; start: number; duration: number } | null = null;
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
  const resolveAccentHex = () => o().accent ?? '#f26522';
  const resolveRippleHex = () => o().rippleColor ?? o().accent ?? '#f26522';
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

  if (initialCountry && (o().pin !== false)) {
    activePin = { lat: initialCountry.lat, lon: initialCountry.lon, droppedAt: -10_000, rgb: hexToRgbTuple(resolveAccentHex()) };
  }

  const look = (): GlyphFieldOptions => {
    const mode = activeMode();
    const colorMode = o().accent || o().markers?.some((m) => m.color) || o().arcs?.some((a) => a.color) ? 'source' as const : 'ink' as const;
    if (sphere()) {
      return { mark: 'pixel', charset: SMOOTH_PIXEL_RAMP, cellSize: 1, cellAspect: 1, contrast: 1, sample: 'point', color: 'ink', ...o().look };
    }
    if (mode === 'mercury' || mode === 'prism' || mode === 'foil' || mode === 'silk') {
      return {
        mark: 'glyph',
        surface: mode,
        charset: ' .:-=+*#%@',
        font: '"Asciify Optical", "Geist Mono", ui-monospace, monospace',
        fontWeight: 600,
        cellSize: mode === 'prism' ? 8 : 7,
        cellAspect: 0.72,
        glyphScale: 0.96,
        contrast: 1.25,
        color: colorMode,
        ...o().look,
      };
    }
    if (mode === 'ascii') {
      return { mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500, cellSize: 6.5, cellAspect: 0.72, glyphScale: 0.94, contrast: 1.24, color: colorMode, ...o().look };
    }
    if (mode === 'braille') {
      return { mark: 'glyph', charset: ' ⠁⠃⠇⡇⣇⣧⣷⣿', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500, cellSize: 6.5, cellAspect: 0.78, glyphScale: 1.0, contrast: 1.28, color: colorMode, ...o().look };
    }
    return { mark: 'dot', charset: ' .:-=+*#%@', cellSize: 4.5, cellAspect: 1, dotScale: 0.9, contrast: 1.15, color: colorMode, ...o().look };
  };

  let overlay: HTMLCanvasElement | null = null;
  let overlayPen: CanvasRenderingContext2D | null = null;
  let dialCtrl: GlobeDialController | null = null;
  const ensureOverlay = () => {
    if (overlay || typeof document === 'undefined') return overlayPen;
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit';
    element.appendChild(c);
    overlay = c;
    overlayPen = c.getContext('2d');
    return overlayPen;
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
      duration: clamp(rOpts?.duration ?? baseOpts?.duration ?? 1550, 350, 4500),
      strength: clamp(rOpts?.strength ?? baseOpts?.strength ?? 1, 0.15, 2.2),
      width: clamp(rOpts?.width ?? baseOpts?.width ?? 0.088, 0.035, 0.32),
      rgb: hexToRgbTuple(colorHex),
    };
    ripples.push(rip);
    while (ripples.length > MAX_RIPPLES) ripples.shift();
    surface?.kick();
  };

  const rotateTo = (lon: number, lat?: number, duration = 860) => {
    if (!surface) {
      centre = wrap(lon);
      if (lat !== undefined) tilt = clamp(lat, -72, 72);
      return;
    }
    const to = centre + wrap(lon - centre);
    turn = {
      from: centre,
      to,
      tiltFrom: tilt,
      tiltTo: lat === undefined ? tilt : clamp(lat, -68, 68),
      start: kitNow(state),
      duration,
    };
    velocity = 0;
    tiltVelocity = 0;
    surface.kick();
  };

  const applyCountrySelection = (
    codeOrName: string | null,
    selOpts?: { focus?: boolean; ripple?: boolean; fromDial?: boolean; immediate?: boolean },
  ): GlobeCountry | null => {
    const found = findGlobeCountry(codeOrName);
    selectedCountry = found ?? null;
    if (!found) {
      countryOrigin = null;
      activePin = null;
      pendingArrivalRipple = null;
      o().onCountrySelect?.(null);
      surface?.kick();
      return null;
    }
    const now = kitNow(state);
    countryOrigin = latLonToUnit(found.lat, found.lon);
    const wantFocus = selOpts?.focus ?? true;
    const wantRipple = selOpts?.ripple ?? (o().ripple !== false);
    const wantPin = o().pin !== false;
    const accentRgb = hexToRgbTuple(resolveAccentHex());

    if (wantFocus) {
      const targetTilt = targetTiltFor(found.lat);
      const dist = Math.abs(wrap(found.lon - centre)) + Math.abs(targetTilt - tilt);
      if (dist > 3 && !selOpts?.immediate) {
        // Delay flood + pin drop slightly until globe glides in — just like the tactile settle!
        countrySelectedAt = now + 260;
        if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now + 380, rgb: accentRgb };
        if (wantRipple) pendingArrivalRipple = { lat: found.lat, lon: found.lon, color: resolveAccentHex(), dropPin: wantPin };
        rotateTo(found.lon, targetTilt, clamp(420 + dist * 4.2, 480, 960));
      } else {
        countrySelectedAt = now;
        if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now, rgb: accentRgb };
        if (wantRipple) spawnRipple(found.lat, found.lon, { color: resolveAccentHex(), strength: 1.05 });
      }
    } else {
      countrySelectedAt = now;
      if (wantPin) activePin = { lat: found.lat, lon: found.lon, droppedAt: now, rgb: accentRgb };
      if (wantRipple) spawnRipple(found.lat, found.lon, { color: resolveAccentHex(), strength: 1.05 });
    }

    if (!selOpts?.fromDial && dialCtrl) {
      dialCtrl.select(found.code, { silent: true, immediate: selOpts?.immediate });
    }
    o().onCountrySelect?.(found);
    surface?.kick();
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
      const maxDim = sphere() ? MAX_SPHERE : MAX_SOURCE;
      const targetW = w * (sphere() ? dpr : 1);
      const targetH = h * (sphere() ? dpr : 1);
      const k = Math.min(1, maxDim / Math.max(targetW, targetH, 1));
      return [Math.max(8, Math.round(targetW * k)), Math.max(8, Math.round(targetH * k))];
    },
    onFail: () => {
      surface = null;
      overlay?.remove(); overlay = null; overlayPen = null;
      dialCtrl?.destroy(); dialCtrl = null;
      styles.restore();
    },
    paint: ({ pen, width, height, w, h, now, still, dark }) => {
      lastBoxW = w || width;
      lastBoxH = h || height;
      const dt = paintedAt ? Math.min(0.1, Math.max(0, now - paintedAt) / 1000) : 0;
      paintedAt = now;

      // 1. Step camera rotation / 2-axis momentum / dial physics
      const dialMoving = dialCtrl ? dialCtrl.step(dt, now) : false;

      if (turn) {
        const k = still ? 1 : house(clamp((now - turn.start) / turn.duration));
        centre = turn.from + (turn.to - turn.from) * k;
        tilt = turn.tiltFrom + (turn.tiltTo - turn.tiltFrom) * k;
        if (k >= 1) {
          turn = null;
          if (pendingArrivalRipple && !still) {
            const p = pendingArrivalRipple;
            pendingArrivalRipple = null;
            spawnRipple(p.lat, p.lon, { color: p.color, strength: 1.05 });
            if (p.dropPin && activePin) activePin.droppedAt = now;
          }
        }
      } else if (!still && !dragging) {
        // Pause auto-spin while user has actively selected a country via dial unless speed explicitly driven
        const autoSpeed = dialActive() && selectedCountry ? 0 : o().speed;
        centre -= autoSpeed * dt - velocity * dt;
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
      const useColorOverlay = useDirectRetinaSphere || (luxuryMode && (Boolean(o().accent) || markers.length > 0 || (arcs?.length ?? 0) > 0 || Boolean(activePin)));

      // Sync curved radial dial geometry to match exact globe rim!
      if (dialCtrl) {
        const cssGeom = globeGeometry(lastBoxW, lastBoxH, o().size, layoutNow, dialReserveCss());
        dialCtrl.layout({ ...cssGeom, w: lastBoxW, h: lastBoxH, layout: layoutNow });
      }

      const resolvedInkHex = resolveColor(o().ink ?? '--ascii-ink-strong', element) ?? (dark ? '#ece8df' : '#18181b');
      const inkRgb = hexRgb(resolvedInkHex) as [number, number, number];
      const accentRgb = hexToRgbTuple(resolveAccentHex());

      if (sphere()) {
        const { R } = globeGeometry(width, height, o().size, layoutNow, dialResPx);
        const Rcss = R / Math.max(0.5, px);
        const spacing = o().spacing ?? clamp(Rcss * 0.0102, 2.8, 5.4);
        const step = clamp((spacing / Math.max(1, Rcss)) / RAD, 0.44, 3.8);
        const dotSet = getAtlasDotSet(step, o().land ? land : undefined, o().land ? landKey : 'ne50m');

        if (useDirectRetinaSphere) {
          // Crisp native 1×1 physical Retina rendering directly on overlay — ZERO 2×2 blockiness & ZERO texImage2D upload!
          const op = ensureOverlay();
          if (overlay && op) {
            if (overlay.width !== width || overlay.height !== height) {
              overlay.width = width;
              overlay.height = height;
            }
            op.clearRect(0, 0, width, height);
            paintRetinaSphere({
              pen: op, w: width, h: height, px, centre, tilt, size: o().size,
              layout: layoutNow, dialReserve: dialResPx, dotSet,
              graticule: o().graticule, backside: o().backside, spacing,
              atmosphere: o().atmosphere, oceanDots: o().oceanDots,
              inkRgb, accentRgb, monochrome: false, darkSurface: dark,
              selectedCountryId: selectedCountry?.id ?? 0,
              countryOrigin, countryFloodCos,
              ripples, hover: o().hover !== false ? hoverState : null, now,
            });
            globeRoutes(op, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent, layoutNow, dialResPx);
            if (activePin && o().pin !== false) {
              drawDropPin(op, activePin, centre, tilt, width, height, px, o().size, layoutNow, dialResPx, now, still, dark);
            }
          }
        } else {
          // Bare monochrome single-canvas mode (preserves 1-canvas DOM footprint & full GlyphField ink inheritance)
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
      } else {
        // ASCII / Braille / Halftone / Mercury / Prism / Gold Foil / Silk GPU field modes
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
          useAtlas: !o().land,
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
            if (activePin && o().pin !== false) {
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
        || !!turn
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
    dialCtrl = createGlobeDial(
      element,
      dialOpts,
      {
        onPreview(item, vel) {
          // Smoothly track globe longitude & latitude toward previewed dial item; faster spin = snappier tracking
          const targetTilt = targetTiltFor(item.lat);
          const dur = clamp(540 - vel * 14, 180, 540);
          pendingArrivalRipple = null;
          rotateTo(item.lon, targetTilt, dur);
        },
        onSettle(item) {
          const found = findGlobeCountry(item.code) ?? findGlobeCountry(item.name);
          if (found) {
            applyCountrySelection(found.code, { focus: true, ripple: true, fromDial: true });
          } else {
            // Custom non-country dial item (e.g. city hub)
            selectedCountry = null;
            countryOrigin = null;
            const now = kitNow(state);
            const col = item.color ?? resolveAccentHex();
            if (o().pin !== false) activePin = { lat: item.lat, lon: item.lon, droppedAt: now, rgb: hexToRgbTuple(col) };
            const targetTilt = targetTiltFor(item.lat);
            rotateTo(item.lon, targetTilt, 680);
            spawnRipple(item.lat, item.lon, { color: col, strength: 1.05 });
          }
        },
        isReduced: () => Boolean(o().reducedMotion),
        accentColor: () => resolveAccentHex(),
        isDark: () => isDark(element),
      },
      () => surface?.kick(),
    );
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

  const down = (event: PointerEvent) => {
    if ((event.button !== undefined && event.button !== 0) || !surface) return;
    pointerDown = true;
    downX = lastX = event.clientX ?? 0;
    downY = lastY = event.clientY ?? 0;
    dragMoved = 0;
    lastAt = event.timeStamp || kitNow(state);
    if (o().drag) {
      dragging = true;
      velocity = 0;
      tiltVelocity = 0;
      turn = null;
      (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
      surface.kick();
    }
  };

  const move = (event: PointerEvent) => {
    if (!surface) return;
    if (dragging && o().drag) {
      const rect = element.getBoundingClientRect();
      const { R } = globeGeometry(rect.width || 400, rect.height || 400, o().size, activeLayout(), dialReserveCss());
      const safeR = Math.max(1, R);
      const at = event.timeStamp || kitNow(state);
      const cx = event.clientX ?? lastX;
      const cy = event.clientY ?? lastY;
      const dx = cx - lastX;
      const dy = cy - lastY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      const turned = -(dx / safeR) / RAD;
      const tilted = (dy / safeR) / RAD * 0.72;
      centre += turned;
      tilt = clamp(tilt + tilted, -68, 68);
      if (at > lastAt) {
        const dtMs = Math.max(4, at - lastAt);
        velocity = clamp((turned / dtMs) * 1000, -240, 240);
        tiltVelocity = clamp((tilted / dtMs) * 1000, -140, 140);
      }
      lastX = cx;
      lastY = cy;
      lastAt = at;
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
    if (!wasDown || !surface) return;

    const endX = event?.clientX ?? lastX;
    const endY = event?.clientY ?? lastY;
    const travel = Math.max(dragMoved, Math.hypot(endX - downX, endY - downY));
    if (travel < 6 && event?.clientX !== undefined && event?.clientY !== undefined) {
      // Crisp click / tap on the sphere -> geodesic ripple + optional country selection!
      velocity = 0;
      tiltVelocity = 0;
      const hit = hitTestPointer(endX, endY);
      if (hit) {
        const shouldSelectCountry = (o().selectOnClick ?? (Boolean(o().dial) || o().country !== undefined)) && Boolean(hit.country);
        if (shouldSelectCountry && hit.country) {
          applyCountrySelection(hit.country.code, { focus: false, ripple: true });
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
      styles.set(element, 'touch-action', 'pan-y');
      styles.set(element, 'cursor', 'grab');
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
    if (next.tilt !== undefined && !turn) tilt = next.tilt;
    syncLabel(next.label);
    syncDial();
    surface?.refresh();
  }, {
    rotateTo(lon: number, lat?: number) { rotateTo(lon, lat); },
    focus(lat: number, lon: number) {
      const targetTilt = targetTiltFor(lat);
      if (o().ripple !== false) {
        pendingArrivalRipple = { lat, lon, color: resolveRippleHex(), dropPin: Boolean(o().pin) };
      }
      if (o().pin) {
        activePin = { lat, lon, droppedAt: kitNow(state) + 400, rgb: hexToRgbTuple(resolveAccentHex()) };
      }
      rotateTo(lon, targetTilt);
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
      turn = null;
      velocity = 0;
    }
    if ('drag' in patch && patch.drag !== undefined) {
      syncDragStyles(patch.drag);
    }
    baseUpdate(patch);
    if ('country' in patch && patch.country !== undefined) {
      applyCountrySelection(patch.country, { focus: true, ripple: true });
    }
  };
  return h;
}
