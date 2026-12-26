import type { GlyphFieldOptions } from '../field';
import { handle, kitNow, mixHex, mountSurface, resolveColor, type KitHandle, type KitOptions, type Surface } from './core';

export type OrbState = 'idle' | 'loading' | 'success' | 'warning' | 'error';
type Outcome = 'success' | 'warning' | 'error';

export interface StatusOrbOptions extends KitOptions {
  /** Tint the characters with the outcome's colour. Default true. */
  colourByState?: boolean;
  /** Close the orbit into a ring around the mark; false leaves the bare mark. Default true. */
  ring?: boolean;
  /** Outcome colours: CSS colours or custom properties. Defaults read `--ascii-success`, `--ascii-warning` and `--ascii-error`. */
  colors?: Partial<Record<Outcome, string>>;
}

export interface StatusOrbHandle extends KitHandle<StatusOrbOptions> {
  idle(): void;
  loading(): void;
  success(): void;
  warning(): void;
  error(): void;
  readonly state: OrbState;
}

const DEFAULTS = { colourByState: true, ring: true };
const COLORS: Record<Outcome, [string, string, string]> = {
  success: ['--ascii-success', '#17844a', '#3ccf7e'],
  warning: ['--ascii-warning', '#9a6700', '#f5b83d'],
  error: ['--ascii-error', '#c93636', '#ff6b6b'],
};
const SIZE = 240, C = SIZE / 2, R = 82, MORPH = 280, WAVE = 520, INK_EASE = 200;
const TAIL = 3.5, TURN = Math.PI * 2, SPIN = TURN / 980, CLOSED = 0.78;
const settle = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 4;
const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};
const gray = (tone: number) => {
  const v = Math.round(Math.max(0, Math.min(1, tone)) * 255);
  return `rgb(${v} ${v} ${v})`;
};
const headAt = (t: number) => t * SPIN - Math.PI / 2;
const breathAt = (t: number) => Math.sin((t / 1500) * TURN);
const radiusAt = (t: number, k = 0) => R + breathAt(t) * 4.5 * (1 - k);

function ring(pen: CanvasRenderingContext2D, tone: number, radius = R, width = 20) {
  pen.strokeStyle = gray(tone); pen.lineWidth = width;
  pen.beginPath(); pen.arc(C, C, radius, 0, TURN); pen.stroke();
}

/**
 * Crisp sculpted spherical Fresnel shell (zero muddy shadowBlur): directional off-center specular dome +
 * sharp limb-brightened Fresnel rim so the glyph field reads genuine 3D spherical volume at every size.
 */
function sphereFresnel(pen: CanvasRenderingContext2D, radius: number, breath: number, rimTone: number, domeTone: number, keyAngle = -Math.PI * 0.72, fade = 1) {
  if (fade <= 0.01) return;
  const f = Math.max(0, Math.min(1, fade));
  // 1. Directional key-lit spherical dome with subtle breathing depth modulation.
  const shift = radius * (0.32 + 0.05 * breath);
  const kx = C + Math.cos(keyAngle) * shift, ky = C + Math.sin(keyAngle) * shift;
  const dome = pen.createRadialGradient(kx, ky, radius * 0.04, C, C, radius);
  dome.addColorStop(0, gray(domeTone * 1.45 * f));
  dome.addColorStop(0.38, gray(domeTone * 0.58 * f));
  dome.addColorStop(0.76, gray(domeTone * 0.14 * f));
  dome.addColorStop(1, 'rgb(0 0 0)');
  pen.fillStyle = dome;
  pen.beginPath(); pen.arc(C, C, radius, 0, TURN); pen.fill();

  // 2. Crisp Fresnel grazing rim: climbs sharply near the limb (0.70..0.95) and cuts cleanly at the sphere silhouette.
  const rim = pen.createRadialGradient(C, C, radius * 0.58, C, C, radius);
  rim.addColorStop(0, 'rgb(0 0 0 / 0)');
  rim.addColorStop(0.54, `rgb(255 255 255 / ${(rimTone * 0.16 * f).toFixed(3)})`);
  rim.addColorStop(0.84, `rgb(255 255 255 / ${(rimTone * 0.88 * f).toFixed(3)})`);
  rim.addColorStop(0.96, `rgb(255 255 255 / ${(rimTone * f).toFixed(3)})`);
  rim.addColorStop(1, 'rgb(0 0 0 / 0)');
  pen.fillStyle = rim;
  pen.beginPath(); pen.arc(C, C, radius, 0, TURN); pen.fill();
}

/** A crisp bright orbital comet + counter-rotating inner Fresnel echo over a breathing 3D sphere. */
function orbit(pen: CanvasRenderingContext2D, head: number, radius: number, breath: number, close = 0, fade = 1) {
  sphereFresnel(pen, radius, breath, 0.42 + 0.34 * close, 0.24 + 0.08 * breath * (1 - close), head - Math.PI * 0.35, fade);
  if (close >= 1) { ring(pen, CLOSED * fade, radius - 4, 15); return; }
  // Subtle counter-rotating inner harmonic echo gives kinetic depth during loading.
  const echoFade = (1 - close) * fade;
  if (echoFade > 0.04) {
    const innerR = radius * 0.68, echoHead = -head * 0.58 + Math.PI * 0.4;
    pen.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const u = i / 12;
      pen.strokeStyle = gray(0.42 * (1 - u) ** 1.6 * echoFade);
      pen.lineWidth = 10 - u * 4;
      pen.beginPath(); pen.arc(C, C, innerR, echoHead - (u + 1 / 12) * 1.9, echoHead - u * 1.9); pen.stroke();
    }
  }
  // Primary equatorial comet with sharp bright leading head and smooth exponential tail.
  const length = TAIL + (TURN - TAIL) * close;
  const segs = 36;
  pen.lineCap = 'round';
  for (let i = 0; i < segs; i++) {
    const k = i / segs, tone = 0.28 + 0.72 * (1 - k) ** 1.7;
    pen.strokeStyle = gray((tone + (CLOSED - tone) * close) * fade);
    pen.lineWidth = 22 - k * 7 + (15 - (22 - k * 7)) * close;
    pen.beginPath(); pen.arc(C, C, radius - 4, head - (k + 1 / segs) * length, head - k * length); pen.stroke();
  }
  // Razor-crisp bright spark cap right at the orbiting head.
  if (close < 0.75) {
    const hx = C + Math.cos(head) * (radius - 4), hy = C + Math.sin(head) * (radius - 4);
    pen.fillStyle = gray((1 - close * 0.35) * fade);
    pen.beginPath(); pen.arc(hx, hy, 11 * (1 - close * 0.4), 0, TURN); pen.fill();
  }
}

/** The outcome's mark stroked from 0 to `k`, carved cleanly out of the sphere with a crisp dark knockout halo. */
function mark(pen: CanvasRenderingContext2D, kind: Outcome, k: number, width = 26) {
  if (k <= 0) return;
  pen.lineCap = 'round'; pen.lineJoin = 'round';
  const trace = (points: number[][], p: number) => {
    const u = Math.max(0, Math.min(1, p));
    if (u <= 0) return;
    const lengths = points.slice(1).map((pt, i) => Math.hypot(pt[0] - points[i][0], pt[1] - points[i][1]));
    let left = u * lengths.reduce((a, b) => a + b, 0);
    pen.beginPath(); pen.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length && left > 0; i++) {
      const f = Math.min(1, left / lengths[i - 1]);
      pen.lineTo(points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f);
      left -= lengths[i - 1];
    }
    pen.stroke();
  };
  const strokePair = (draw: (pass: 'cut' | 'ink') => void) => {
    // Crisp dark knockout behind the white mark guarantees 100% full-luminance legibility over the Fresnel sphere.
    pen.strokeStyle = '#000'; pen.fillStyle = '#000'; pen.lineWidth = width + 14; draw('cut');
    pen.strokeStyle = '#fff'; pen.fillStyle = '#fff'; pen.lineWidth = width; draw('ink');
  };
  if (kind === 'success') {
    strokePair(() => trace([[C - 34, C + 3], [C - 10, C + 26], [C + 36, C - 24]], k));
  } else if (kind === 'warning') {
    const stemP = Math.min(1, k / 0.68);
    const dotP = k > 0.68 ? settle((k - 0.68) / 0.32) : 0;
    strokePair(pass => {
      pen.lineWidth = (pass === 'cut' ? width + 12 : width - 3);
      trace([[C, C - 45], [C, C - 5]], stemP);
      if (dotP > 0) {
        pen.beginPath();
        pen.arc(C, C + 31, (pass === 'cut' ? width * 0.5 + 6 : width * 0.48) * dotP, 0, TURN);
        pen.fill();
      }
    });
  } else {
    // Error cross strikes in crisp staggered diagonal sequence for tactile impact.
    const s1 = settle(Math.min(1, k / 0.68));
    const s2 = settle(Math.max(0, Math.min(1, (k - 0.22) / 0.78)));
    strokePair(() => {
      trace([[C - 28, C - 28], [C + 28, C + 28]], s1);
      if (s2 > 0) trace([[C + 28, C - 28], [C - 28, C + 28]], s2);
    });
  }
}

/** State-specific rim accents that differentiate warning & error silhouettes even in monochrome. */
function stateRimAccent(pen: CanvasRenderingContext2D, state: Outcome, radius: number, k: number) {
  if (state === 'warning') {
    // Cardinal diamond caution notches around the Fresnel perimeter.
    pen.fillStyle = gray(0.92 * k);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, px = C + Math.cos(a) * (radius + 2), py = C + Math.sin(a) * (radius + 2);
      pen.beginPath();
      pen.moveTo(px, py - 8); pen.lineTo(px + 8, py); pen.lineTo(px, py + 8); pen.lineTo(px - 8, py);
      pen.closePath(); pen.fill();
    }
  } else if (state === 'error') {
    // Crisp 4-quadrant fault cuts cleanly notch the outer ring to communicate tension / break.
    pen.strokeStyle = '#000'; pen.lineWidth = 12 * k;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      pen.beginPath();
      pen.moveTo(C + Math.cos(a) * (radius - 16), C + Math.sin(a) * (radius - 16));
      pen.lineTo(C + Math.cos(a) * (radius + 10), C + Math.sin(a) * (radius + 10));
      pen.stroke();
    }
  }
}

/** One orb frame: `t` the clock, `e` ms since the outcome landed, `head` where the orbit's head was then. */
export function orbFrame(pen: CanvasRenderingContext2D, state: OrbState, t: number, e = MORPH + WAVE, head = 0, withRing = true) {
  const elapsed = Math.max(0, e);
  const breath = breathAt(t);
  if (state === 'idle') {
    // Calm sculpted 3D Fresnel glass orb: distinct off-center specular glint + quiet Fresnel rim + core pinpoint.
    sphereFresnel(pen, R, 0, 0.54, 0.22, -Math.PI * 0.72, 1);
    ring(pen, 0.42, R - 3, 10);
    pen.fillStyle = gray(0.45);
    pen.beginPath(); pen.arc(C - R * 0.3, C - R * 0.3, 9, 0, TURN); pen.fill();
    return;
  }
  if (state === 'loading') {
    orbit(pen, headAt(t), radiusAt(t), breath);
    return;
  }
  // The head keeps its speed and eases to a stop over MORPH, so the sweep never jumps from the loader's last frame.
  const k = smooth(Math.min(1, elapsed / MORPH)), still = Math.min(elapsed, MORPH), turn = head + SPIN * (still - (still * still) / (2 * MORPH));
  const rad = radiusAt(t, k);
  if (withRing) {
    orbit(pen, turn, rad, breath * (1 - k), k);
    stateRimAccent(pen, state, rad - 4, k);
  } else if (k < 1) {
    orbit(pen, turn, rad, breath * (1 - k), 0, 1 - k);
  }
  // Crisp expanding shockwave ripple (double-harmonic on success for celebratory settle).
  const wave = (elapsed - MORPH * 0.65) / WAVE;
  if (withRing && wave > 0 && wave < 1) {
    const wEase = 1 - (1 - wave) ** 3;
    ring(pen, 0.68 * (1 - wave) ** 1.8, R + 6 + wEase * 28, Math.max(4, 15 - wave * 10));
    if (state === 'success' && wave > 0.16) {
      const w2 = (wave - 0.16) / 0.84;
      ring(pen, 0.38 * (1 - w2) ** 2, R + 4 + (1 - (1 - w2) ** 3) * 18, Math.max(3, 9 - w2 * 6));
    }
  }
  mark(pen, state, settle(Math.min(1, Math.max(0, (elapsed - 35) / (MORPH - 20)))), withRing ? 24 : 30);
}

/** An orb of characters: it orbits while work runs, then closes into a ring around a check, '!' or X, tinted by the outcome. */
export function statusOrb(element: HTMLElement, options: StatusOrbOptions = {}): StatusOrbHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  let phase: OrbState = 'idle', at = 0, head = 0, inkFrom = '', inkTo = '', inkAt = -1e9, inkShown = '', surface: Surface | null = null;
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', fit: 'contain', charset: ' .:-=+*#%@', cellSize: 5, cellAspect: 0.62, glyphScale: 0.98,
    font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600, blend: 'off', sample: 'point', contrast: 1.18, shade: 0, ...state.current.look,
  });
  const neutral = (dark: boolean) => resolveColor(state.current.ink ?? '--ascii-ink-strong', element, dark ? '#d8d6cf' : '#1d1d1b')!;
  const target = (dark: boolean) => {
    if (!state.current.colourByState || phase === 'idle' || phase === 'loading') return neutral(dark);
    const [token, light, night] = COLORS[phase];
    return resolveColor(state.current.colors?.[phase] ?? token, element, dark ? night : light)!;
  };

  surface = mountSurface({
    host: element,
    look,
    ink: dark => target(dark),
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    resolution: () => [SIZE, SIZE],
    onFail: () => { surface = null; },
    onTheme: () => { inkAt = -1e9; inkShown = ''; },
    paint: ({ pen, now, still, dark }) => {
      const e = now - at;
      orbFrame(pen, phase, still ? 380 : now, still ? MORPH + WAVE : e, head, state.current.ring);
      // The ink eases to the outcome's colour over INK_EASE ms.
      const to = target(dark);
      if (to !== inkTo) { inkFrom = inkTo || to; inkTo = to; inkAt = now; }
      const k = still ? 1 : settle(Math.min(1, (now - inkAt) / INK_EASE));
      const ink = k < 1 ? mixHex(inkFrom, inkTo, k) : inkTo;
      if (ink !== inkShown) { inkShown = ink; surface?.field.update({ ink }); }
      return !still && (phase === 'loading' || e < MORPH + WAVE || k < 1);
    },
  });

  const show = (next: OrbState) => {
    const now = kitNow(state);
    if (phase === 'loading' && next !== 'loading') head = headAt(now);
    phase = next; at = now;
    element.dataset.state = next;
    if (next === 'error' && surface && !surface.still() && typeof element.animate === 'function') {
      element.animate(
        [
          { translate: '0' },
          { translate: '-6px 0', offset: 0.16 },
          { translate: '5px 0', offset: 0.36 },
          { translate: '-3px 0', offset: 0.58 },
          { translate: '1.5px 0', offset: 0.8 },
          { translate: '0' },
        ],
        { duration: 280, easing: 'cubic-bezier(.36, .07, .19, .97)' },
      );
    }
    surface?.kick();
  };

  return handle(() => surface, state, () => surface?.refresh(), {
    idle: () => show('idle'),
    loading: () => show('loading'),
    success: () => show('success'),
    warning: () => show('warning'),
    error: () => show('error'),
    get state() { return phase; },
  }, () => { delete element.dataset.state; });
}

export const STATUS_ORB_DEFAULTS = DEFAULTS;
