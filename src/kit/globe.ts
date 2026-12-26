import type { GlyphFieldOptions } from '../field';
import { clamp, handle, house, kitNow, mountSurface, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { isLand, landShare } from './land';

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

export interface GlobeOptions extends KitOptions {
  /** Degrees a second the globe turns, eastward as the Earth does (land drifts right); negative turns it the other way, 0 holds it. Default 6. */
  speed?: number;
  /** Longitude facing the viewer at the start, in degrees. Default -30 (the Americas and the Atlantic). */
  lon?: number;
  /** Tilt toward the viewer in degrees; positive shows more of the north. Default 18. */
  tilt?: number;
  /** Where land is, as a tone from 0 to 1 (or a boolean) for a latitude and longitude in degrees. Default the built-in world map. */
  land?: (lat: number, lon: number) => number | boolean;
  /** Latitude and longitude lines every this many degrees; 0 for none. Default 15. */
  graticule?: number;
  /** Places marked with a bright pinpoint beacon and expanding radar ring. */
  points?: GlobePoint[];
  /** Rich markers (superset of `points` with optional `label`, `color`, and `size`). */
  markers?: GlobeMarker[];
  /** Explicit great-circle network arcs with animated traveling pulses. When omitted, `markers`/`points` connect in order. */
  arcs?: GlobeArc[];
  /** Luminous accent colour for markers, beacons, and network arcs (e.g. `'#78b7ff'`). */
  accent?: string;
  /** Atmospheric Fresnel rim glow intensity, 0 to 1. Default 0.8. */
  atmosphere?: number;
  /** High-level optical render mode: `'dots'` (crisp sphere dots), `'ascii'`, `'braille'`, `'halftone'`, `'mercury'`, `'prism'`, `'foil'`, or `'silk'`. Default `'dots'`. */
  mode?: GlobeMode;
  /** Alias for `mode` (optical surface finish). */
  finish?: GlobeMode;
  /** Alias for `mode` (`'dot'` maps to `'dots'`, `'glyph'` maps to `'ascii'`). */
  mark?: GlobeMode | 'dot' | 'glyph';
  /** How strongly the far side's land shows through the near side's ocean, 0 to 1. Default 0.22. */
  backside?: number;
  /** The globe's diameter as a share of the element's shorter side. Default 0.92. */
  size?: number;
  /** Drag to turn it, with a little momentum. Default true. */
  drag?: boolean;
  /** Read to assistive technology. Without one the globe is decoration. */
  label?: string;
  /**
   * `sphere` (default) sets the land's dots on the globe itself, in rows along the latitudes that crowd toward the rim, each dot
   * sized by how squarely it faces you, with hairline latitude and longitude lines. `field` draws the globe as tones through the
   * field's marks (`look.mark`), on the screen's own grid.
   */
  dots?: 'sphere' | 'field';
  /** For `dots: 'sphere'`: CSS pixels between neighbouring dots where the globe faces you. Default 2% of the radius, at least 3.2. */
  spacing?: number;
}

export interface GlobeHandle extends KitHandle<GlobeOptions> {
  /** Turns the globe until `lon` (and `lat`, when given, through the tilt) faces the viewer. */
  rotateTo(lon: number, lat?: number): void;
  /** Smoothly focuses the camera on geographic `(lat, lon)` coordinates. */
  focus(lat: number, lon: number): void;
  /** Switches optical render mode live (`'dots' | 'ascii' | 'braille' | 'halftone'`). */
  setMode(mode: GlobeMode): void;
  /** The longitude facing the viewer now. */
  readonly lon: number;
  /** Active optical render mode. */
  readonly mode: GlobeMode;
}

const DEFAULTS = { speed: 6, lon: -30, tilt: 18, graticule: 15, backside: 0.22, size: 0.92, drag: true, dots: 'sphere' as 'sphere' | 'field', mode: 'dots' as GlobeMode, atmosphere: 0.8 };
const RAD = Math.PI / 180;
const MAX_SOURCE = 320, MAX_SPHERE = 1600;
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** One frame of the globe as tones, white the densest. Exported for tests. */
export function globeFrame(image: ImageData, centre: number, tilt: number, size: number, land: (lat: number, lon: number) => number, graticule: number, backside: number) {
  const { width: w, height: h, data } = image;
  const R = (Math.min(w, h) / 2) * size, cx = w / 2, cy = h / 2;
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const world = (vx: number, vy: number, vz: number) => {
    const wy = vy * ct + vz * st, wz = -vy * st + vz * ct;
    return [Math.asin(clamp(wy, -1, 1)) / RAD, wrap(Math.atan2(vx, wz) / RAD + centre)];
  };
  for (let y = 0; y < h; y++) {
    const ny = (cy - y - 0.5) / R;
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - cx) / R, r2 = nx * nx + ny * ny, k = (y * w + x) * 4;
      let tone = 0;
      if (r2 <= 1) {
        const z = Math.sqrt(1 - r2);
        const [lat, lon] = world(nx, ny, z);
        const ground = land(lat, lon);
        tone = ground > 0 ? ground * (0.5 + 0.5 * z) : 0.05 * z;
        if (graticule > 0) {
          // A line about a source pixel wide wherever it falls on the sphere: wider in degrees toward the rim.
          const tol = (0.7 / (R * Math.max(z, 0.2))) / RAD;
          const dLat = Math.abs(lat - Math.round(lat / graticule) * graticule), dLon = Math.abs(lon - Math.round(lon / graticule) * graticule) * Math.cos(lat * RAD);
          if (dLat < tol || dLon < tol) tone = Math.max(tone, 0.22 * (0.4 + 0.6 * z));
        }
        if (backside > 0 && ground <= 0) {
          const [blat, blon] = world(nx, ny, -z);
          const far = land(blat, blon);
          if (far > 0) tone = Math.max(tone, far * backside * (0.35 + 0.65 * z));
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

const greys: string[] = Array.from({ length: 256 }, (_, i) => `rgb(${i},${i},${i})`);
const grey = (v: number) => greys[Math.round(clamp(v) * 255)];

/**
 * One frame of the sphere style into `pen`, `w` x `h` source pixels, `px` source pixels a CSS pixel. The globe is lit from the
 * upper left: a faint body darkening toward the limb with a thin atmosphere round it, hairline latitude and longitude lines, the
 * far side's land as fine faint dots, then the near side's land as round dots shaded by the light, with a soft terminator, and
 * shrinking toward the rim. Dots are batched by tone, so a frame is a handful of fills. Exported for tests.
 */
export function globeSphereFrame(pen: CanvasRenderingContext2D, w: number, h: number, px: number, centre: number, tilt: number, size: number, dots: Float32Array, graticule: number, backside: number, spacing: number, atmosphere = 0.8) {
  const R = (Math.min(w, h) / 2) * size, cx = w / 2, cy = h / 2;
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD), c0 = centre * RAD;
  // The light, in view coordinates: up, left and toward the viewer.
  const lx = -0.45, ly = 0.54, lz = 0.71;
  // View coordinates of a latitude and longitude: x right, y up, z toward the viewer.
  const view = (lat: number, lon: number, out: number[]) => {
    const cl = Math.cos(lat), wx = cl * Math.sin(lon - c0), wy = Math.sin(lat), wz = cl * Math.cos(lon - c0);
    out[0] = wx; out[1] = wy * ct - wz * st; out[2] = wy * st + wz * ct;
  };
  const v = [0, 0, 0];
  // Sculpted dark obsidian spherical body with subtle Lambert sheen + whisper-thin Fresnel atmosphere rim.
  const ocean = pen.createRadialGradient(cx - R * 0.28, cy - R * 0.3, R * 0.06, cx, cy, R);
  ocean.addColorStop(0, grey(0.052));
  ocean.addColorStop(0.65, grey(0.022));
  ocean.addColorStop(0.95, grey(0.01));
  ocean.addColorStop(1, grey(0.055 * atmosphere));
  pen.fillStyle = ocean;
  pen.beginPath(); pen.arc(cx, cy, R, 0, Math.PI * 2); pen.fill();
  if (atmosphere > 0.01) {
    const air = pen.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.07);
    air.addColorStop(0, `rgba(255,255,255,${(0.14 * atmosphere).toFixed(3)})`);
    air.addColorStop(0.36, `rgba(255,255,255,${(0.045 * atmosphere).toFixed(3)})`);
    air.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = air;
    pen.beginPath(); pen.arc(cx, cy, R * 1.07, 0, Math.PI * 2); pen.arc(cx, cy, R * 0.96, 0, Math.PI * 2, true); pen.fill();
    // Hairline specular Fresnel edge
    pen.strokeStyle = `rgba(255,255,255,${(0.17 * atmosphere).toFixed(3)})`;
    pen.lineWidth = Math.max(0.7, px * 0.62);
    pen.beginPath(); pen.arc(cx, cy, R, 0, Math.PI * 2); pen.stroke();
  }
  if (graticule > 0) {
    const g = graticule * RAD, seg = 3 * RAD;
    const trace = (front: boolean, tone: number) => {
      pen.strokeStyle = grey(tone);
      pen.lineWidth = Math.max(0.55, px * 0.52);
      pen.beginPath();
      const run = (pts: (t: number) => void, from: number, to: number) => {
        let on = false;
        for (let t = from; t <= to + 1e-6; t += seg) {
          pts(t);
          if ((v[2] >= 0) === front) { const x = cx + v[0] * R, y = cy - v[1] * R; if (on) pen.lineTo(x, y); else pen.moveTo(x, y); on = true; } else on = false;
        }
      };
      for (let lat = -90 * RAD + g; lat < 90 * RAD - 1e-6; lat += g) run(t => view(lat, t, v), -Math.PI, Math.PI);
      for (let lon = -Math.PI; lon < Math.PI - 1e-6; lon += g) run(t => view(t, lon, v), -Math.PI / 2, Math.PI / 2);
      pen.stroke();
    };
    trace(false, 0.025);
    trace(true, 0.068);
  }
  const dot = Math.max(px * 0.55, spacing * px * 0.34);
  // Tone buckets: every dot of a bucket goes into one path, filled once.
  const LEVELS = 28, buckets: number[][] = Array.from({ length: LEVELS }, () => []);
  const add = (x: number, y: number, r: number, tone: number) => {
    buckets[Math.min(LEVELS - 1, Math.max(0, Math.round(tone * (LEVELS - 1))))].push(x, y, r);
  };
  if (backside > 0) {
    for (let i = 0; i < dots.length; i += 2) {
      view(dots[i], dots[i + 1], v);
      if (v[2] >= 0) continue;
      add(cx + v[0] * R, cy - v[1] * R, Math.max(px * 0.4, dot * 0.3), 0.5 * backside * (0.35 + 0.65 * -v[2]));
    }
  }
  for (let i = 0; i < dots.length; i += 2) {
    view(dots[i], dots[i + 1], v);
    const z = v[2];
    if (z < 0) continue;
    const lambert = v[0] * lx + v[1] * ly + z * lz;
    const day = 0.24 + 0.76 * Math.min(1, Math.max(0, (lambert + 0.28) / 1.08)) ** 1.15;
    add(cx + v[0] * R, cy - v[1] * R, dot * (0.48 + 0.52 * Math.sqrt(z)), day * (0.38 + 0.62 * z ** 0.55));
  }
  for (let k = 0; k < LEVELS; k++) {
    const b = buckets[k];
    if (!b.length) continue;
    pen.fillStyle = grey(k / (LEVELS - 1));
    pen.beginPath();
    for (let i = 0; i < b.length; i += 3) { pen.moveTo(b[i] + b[i + 2], b[i + 1]); pen.arc(b[i], b[i + 1], b[i + 2], 0, Math.PI * 2); }
    pen.fill();
  }
}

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
  return [255, 255, 255];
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
) {
  const R = (Math.min(w, h) / 2) * size, cx = w / 2, cy = h / 2;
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
    pen.lineWidth = Math.max(0.9, R * 0.0055);
    pen.strokeStyle = `rgba(${ar},${ag},${ab},0.34)`;
    pen.beginPath();
    let on = false;
    for (const [x, y, visible] of pts) { if (visible) { if (on) pen.lineTo(x, y); else pen.moveTo(x, y); on = true; } else on = false; }
    pen.stroke();
    if (still) continue;
    // Traveling comet pulse along the arc
    const head = ((now / 2400 + i * 0.31) % 1) * (steps + 12) - 6;
    pen.lineWidth = Math.max(1.5, R * 0.011);
    for (let k = 1; k <= steps; k++) {
      const d = head - k;
      if (d < 0 || d > 10 || !pts[k][2] || !pts[k - 1][2]) continue;
      const tail = (1 - d / 10) ** 1.3;
      pen.strokeStyle = `rgba(${Math.round(ar + (255 - ar) * 0.45)},${Math.round(ag + (255 - ag) * 0.45)},${Math.round(ab + (255 - ab) * 0.45)},${(tail * 0.96).toFixed(3)})`;
      pen.beginPath(); pen.moveTo(pts[k - 1][0], pts[k - 1][1]); pen.lineTo(pts[k][0], pts[k][1]); pen.stroke();
    }
  }

  for (const [i, point] of points.entries()) {
    const at = globeProject(point, centre, tilt, w, h, size);
    if (!at.front) continue;
    const [mr, mg, mb] = point.color ? hexToRgbTuple(point.color) : baseRgb;
    const scale = point.size ?? 1;
    const r = Math.max(1.6, R * 0.015 * scale), depth = 0.55 + 0.45 * at.depth;
    // Tight clean halo (no muddy white fog blob!)
    const halo = pen.createRadialGradient(at.x, at.y, 0, at.x, at.y, r * 2.8);
    halo.addColorStop(0, `rgba(${mr},${mg},${mb},${(0.45 * depth).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${mr},${mg},${mb},0)`);
    pen.fillStyle = halo;
    pen.beginPath(); pen.arc(at.x, at.y, r * 2.8, 0, Math.PI * 2); pen.fill();
    // Crisp bright beacon pin
    pen.fillStyle = `rgb(${Math.round(mr + (255 - mr) * 0.65)},${Math.round(mg + (255 - mg) * 0.65)},${Math.round(mb + (255 - mb) * 0.65)})`;
    pen.beginPath(); pen.arc(at.x, at.y, r, 0, Math.PI * 2); pen.fill();
    if (still) continue;
    const age = ((now + i * 537) % 2400) / 2400;
    pen.strokeStyle = `rgba(${mr},${mg},${mb},${((1 - age) ** 1.6 * 0.78 * depth).toFixed(3)})`;
    pen.lineWidth = Math.max(0.85, R * 0.006);
    pen.beginPath(); pen.arc(at.x, at.y, r + R * age * 0.09, 0, Math.PI * 2); pen.stroke();
  }
}

/** Where a point falls, in source pixels, and whether it faces the viewer. Exported for tests. */
export function globeProject(point: GlobePoint, centre: number, tilt: number, w: number, h: number, size: number) {
  const R = (Math.min(w, h) / 2) * size, lat = point.lat * RAD, lon = (point.lon - centre) * RAD;
  const wx = Math.cos(lat) * Math.sin(lon), wy = Math.sin(lat), wz = Math.cos(lat) * Math.cos(lon);
  const ct = Math.cos(tilt * RAD), st = Math.sin(tilt * RAD);
  const vy = wy * ct - wz * st, vz = wy * st + wz * ct;
  return { x: w / 2 + wx * R, y: h / 2 - vy * R, front: vz > 0, depth: vz };
}

const normalizeGlobeMode = (raw: GlobeMode | 'dot' | 'glyph' | undefined): GlobeMode | undefined => {
  if (raw === 'dot') return 'dots';
  if (raw === 'glyph') return 'ascii';
  return raw;
};

/**
 * A 3D interactive optical globe drawn on Asciify's GPU field: supports Dots, ASCII, Braille, and Halftone modes,
 * draggable momentum rotation, geographic `focus(lat, lon)` / `rotateTo(lon, lat)`, custom `markers`, `arcs`, and `accent` glow.
 */
export function globe(element: HTMLElement, options: GlobeOptions = {}): GlobeHandle {
  const initialMode = options.mode ?? normalizeGlobeMode(options.finish ?? options.mark) ?? DEFAULTS.mode;
  const state = { current: { ...DEFAULTS, ...options, mode: initialMode } };
  const o = () => state.current;
  const styles = styleKeeper();
  let centre = o().lon, velocity = 0, dragging = false, lastX = 0, lastAt = 0, paintedAt = 0, image: ImageData | null = null;
  let turn: { from: number; to: number; tiltFrom: number; tiltTo: number; start: number } | null = null;
  let tilt = o().tilt;
  let label: HTMLSpanElement | null = o().label ? srOnly(o().label) : null;
  const land = (lat: number, lon: number) => {
    const own = o().land;
    if (!own) return isLand(lat, lon) ? 1 : 0;
    const v = own(lat, lon);
    return typeof v === 'boolean' ? (v ? 1 : 0) : clamp(v);
  };
  const activeMode = (): GlobeMode => o().mode ?? 'dots';
  const sphere = () => o().dots !== 'field' && activeMode() === 'dots';
  const hasAccentColor = () => Boolean(o().accent || o().markers?.some(m => m.color) || o().arcs?.some(a => a.color));
  const landKey = `own${Math.random()}`;
  const SMOOTH_PIXEL_RAMP = ` ${'#'.repeat(63)}`;
  const look = (): GlyphFieldOptions => {
    const mode = activeMode();
    const colorMode = hasAccentColor() ? 'source' as const : 'ink' as const;
    if (sphere()) {
      // Sphere mode stays in crisp smooth-alpha 'ink' mode (avoiding pixel-tile 0.38 source floor); colored arcs/beacons composite cleanly over it.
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

  let surface: Surface | null = null;
  surface = mountSurface({
    host: element,
    kit: state,
    look,
    ink: () => o().ink ?? '--ascii-ink-strong',
    reducedMotion: () => o().reducedMotion,
    resolution: (w, h) => { const k = Math.min(1, (sphere() ? MAX_SPHERE : MAX_SOURCE) / Math.max(w, h)); return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))]; },
    onFail: () => { surface = null; overlay?.remove(); overlay = null; overlayPen = null; styles.restore(); },
    paint: ({ pen, width, height, w, now, still }) => {
      const dt = paintedAt ? Math.min(0.1, Math.max(0, now - paintedAt) / 1000) : 0;
      paintedAt = now;
      if (turn) {
        const k = still ? 1 : house(clamp((now - turn.start) / 900));
        centre = turn.from + (turn.to - turn.from) * k;
        tilt = turn.tiltFrom + (turn.tiltTo - turn.tiltFrom) * k;
        if (k >= 1) turn = null;
      } else if (!still && !dragging) {
        centre -= o().speed * dt - velocity * dt;
        velocity *= Math.exp(-dt * 3);
        if (Math.abs(velocity) < 0.5) velocity = 0;
      }
      centre = wrap(centre);
      const markers: readonly GlobeMarker[] = o().markers ?? o().points ?? [];
      const arcs = o().arcs;
      const modeNow = activeMode();
      const luxuryMode = modeNow === 'mercury' || modeNow === 'prism' || modeNow === 'foil' || modeNow === 'silk';
      const useColorOverlay = (sphere() || luxuryMode) && hasAccentColor();
      if (sphere()) {
        const px = width / (w || width), R = (Math.min(width, height) / 2) * o().size / px;
        const spacing = o().spacing ?? Math.max(3.2, R * 0.02);
        const step = (spacing / Math.max(1, R)) / RAD;
        globeSphereFrame(pen, width, height, px, centre, tilt, o().size, globeDots(step, o().land ? land : landShare, o().land ? landKey : 'world'), o().graticule, o().backside, spacing, o().atmosphere);
      } else {
        if (!image || image.width !== width || image.height !== height) image = pen.createImageData(width, height);
        globeFrame(image, centre, tilt, o().size, land, o().graticule, o().backside);
        pen.putImageData(image, 0, 0);
      }
      if (useColorOverlay) {
        const op = ensureOverlay();
        if (overlay && op) {
          if (overlay.width !== width || overlay.height !== height) { overlay.width = width; overlay.height = height; }
          op.clearRect(0, 0, width, height);
          const atmo = o().atmosphere;
          if (atmo > 0.01 && o().accent) {
            const [ar, ag, ab] = hexToRgbTuple(o().accent!);
            const R = (Math.min(width, height) / 2) * o().size, cx = width / 2, cy = height / 2;
            const tint = op.createRadialGradient(cx - R * 0.14, cy - R * 0.16, R * 0.9, cx, cy, R * 1.07);
            tint.addColorStop(0, `rgba(${ar},${ag},${ab},0)`);
            tint.addColorStop(0.55, `rgba(${ar},${ag},${ab},${(0.14 * atmo).toFixed(3)})`);
            tint.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
            op.fillStyle = tint;
            op.beginPath(); op.arc(cx, cy, R * 1.07, 0, Math.PI * 2); op.arc(cx, cy, R * 0.94, 0, Math.PI * 2, true); op.fill();
          }
          globeRoutes(op, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent);
        }
      } else {
        clearOverlay();
        globeRoutes(pen, markers, centre, tilt, width, height, o().size, now, still, arcs, o().accent);
      }
      return !still && (o().speed !== 0 || markers.length > 0 || (arcs?.length ?? 0) > 0 || dragging || velocity !== 0 || !!turn);
    },
  });

  const down = (event: PointerEvent) => {
    if (!o().drag || event.button !== 0 || !surface) return;
    dragging = true; velocity = 0; turn = null;
    lastX = event.clientX; lastAt = event.timeStamp || kitNow(state);
    (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
    surface.kick();
  };
  const move = (event: PointerEvent) => {
    if (!dragging || !surface) return;
    const rect = element.getBoundingClientRect();
    const R = (Math.min(rect.width, rect.height) / 2) * o().size || 1;
    const at = event.timeStamp || kitNow(state);
    const turned = -((event.clientX - lastX) / R) / RAD;
    centre += turned;
    velocity = at > lastAt ? clamp((turned / (at - lastAt)) * 1000, -240, 240) : velocity;
    lastX = event.clientX; lastAt = at;
    surface.kick();
  };
  const up = () => { if (!dragging) return; dragging = false; surface?.kick(); };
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
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
  }

  const rotateTo = (lon: number, lat?: number) => {
    if (!surface) { centre = wrap(lon); return; }
    const to = centre + wrap(lon - centre);
    turn = { from: centre, to, tiltFrom: tilt, tiltTo: lat === undefined ? tilt : clamp(lat, -80, 80), start: kitNow(state) };
    velocity = 0;
    surface.kick();
  };

  const h = handle(() => surface, state, next => {
    if (next.tilt !== undefined && !turn) tilt = next.tilt;
    syncLabel(next.label);
    surface?.refresh();
  }, {
    rotateTo,
    focus(lat: number, lon: number) { rotateTo(lon, lat); },
    setMode(mode: GlobeMode) {
      if (state.current.mode === mode) return;
      state.current = { ...state.current, mode };
      surface?.refresh();
    },
    get lon() { return wrap(centre); },
    get mode() { return activeMode(); },
  }, () => {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', up);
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
  };
  return h;
}
