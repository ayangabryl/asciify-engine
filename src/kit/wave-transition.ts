import type { FieldMark, GlyphFieldOptions } from '../field';
import {
  handle,
  hash,
  isDark,
  kitNow,
  mountSurface,
  prefersReduced,
  resolveColor,
  styleKeeper,
  type KitHandle,
  type KitOptions,
  type Surface,
} from './core';

export type WaveDirection = 'horizontal' | 'vertical' | 'radial';
export type WavePalette = 'prism' | 'brass' | 'cobalt' | 'ember' | 'ink' | string[];
export type WaveMark = 'bayer' | 'blue-noise' | 'glyph' | 'dot';

export interface WaveTransitionOptions extends KitOptions {
  /** Wave geometry across the element. Default `'horizontal'`. */
  direction?: WaveDirection;
  /** Sweep in reverse (right-to-left or bottom-to-top). Default `false`. */
  reverse?: boolean;
  /**
   * Optical colour ramp along the wave crest, faintest wake to brightest edge:
   * `'prism'` (chromatic dispersion), `'brass'` (champagne-bronze), `'cobalt'` (indigo-cyan-ivory),
   * `'ember'` (terracotta-warm ivory), `'ink'` (theme monochrome), or 2–6 CSS colours. Default `'prism'`.
   */
  palette?: WavePalette;
  /** Render mark inside the refractive wave band. Default `'bayer'`. */
  mark?: WaveMark;
  /** Total wave sweep duration in ms. Default `760`. */
  duration?: number;
  /** Width of the illuminated optical crest as a fraction of travel (0.18–0.65). Default `0.36`. */
  band?: number;
  /** Curvature bow of the wavefront for horizontal/vertical sweeps (0–0.45). Default `0.22`. */
  curvature?: number;
  /** Organic fluid ripple along the crest edge (0–1). Default `0.55`. */
  turbulence?: number;
  /** Optical chromatic aberration & specular dispersion strength (0–1). Default `0.65`. */
  chromatic?: number;
  /** Subtle GPU bloom along the leading edge (0–1). Default `0.42`. */
  bloom?: number;
  /** Default origin for `'radial'` sweeps (an element or CSS pixel coordinates). */
  origin?: HTMLElement | { x: number; y: number } | null;
}

export interface WaveTransitionHandle extends KitHandle<WaveTransitionOptions> {
  /**
   * Sweeps an optical dither/glyph wave across the element, calls `render()` at peak crest coverage,
   * and reveals the new state behind the curved refractive wave with spring-damped motion.
   * Swaps queue cleanly; under `prefers-reduced-motion` or without WebGL2, `render()` runs immediately.
   */
  swap(
    render: () => void | Promise<void>,
    override?: {
      direction?: WaveDirection;
      reverse?: boolean;
      origin?: HTMLElement | { x: number; y: number } | null;
      palette?: WavePalette;
    },
  ): Promise<void>;
  readonly busy: boolean;
}

/** Curated optical wave palettes (faint wake → saturated mid-crest → specular highlight). */
export const WAVE_PALETTES = {
  prism: {
    dark: ['#2e1f6e', '#6f32c9', '#d63f8c', '#f5763b', '#ffca6b', '#fff7e0'],
    light: ['#3b2a99', '#7d2cc4', '#c92a76', '#e05324', '#d98a1c', '#f7e5b7'],
  },
  brass: {
    dark: ['#1d1914', '#4d3e2a', '#8c6d41', '#c7a267', '#e8cfa0', '#faf3e3'],
    light: ['#3b2f21', '#6e5637', '#a6824e', '#cfa96e', '#e5cba0', '#f7efe0'],
  },
  cobalt: {
    dark: ['#0b162e', '#1a3870', '#2d68b8', '#5fa2e6', '#b8dcff', '#f2f8ff'],
    light: ['#10254a', '#1d498f', '#2f72c4', '#63a1e3', '#b3d4f5', '#edf5fc'],
  },
  ember: {
    dark: ['#260d07', '#6b220e', '#b8421b', '#e6783c', '#f5bd89', '#fdf3e7'],
    light: ['#4a170b', '#8c2b12', '#c9481f', '#e3773d', '#f0b684', '#fbf0e2'],
  },
} as const;

const DEFAULTS = {
  direction: 'horizontal' as WaveDirection,
  reverse: false,
  palette: 'prism' as WavePalette,
  mark: 'bayer' as WaveMark,
  duration: 760,
  band: 0.36,
  curvature: 0.22,
  turbulence: 0.55,
  chromatic: 0.65,
  bloom: 0.42,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Quintic ease-in-out for velvety acceleration into the midpoint and spring-smooth settle. */
const easeWave = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
};

const signal = () => {
  let fire = () => {};
  const p = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return [p, fire] as const;
};

interface ActiveWave {
  direction: WaveDirection;
  reverse: boolean;
  palette: WavePalette;
  at: { x: number; y: number };
  reach: number;
  start: number;
  seed: number;
  dark: boolean;
  swapped: boolean;
  finished: boolean;
  onMidpoint: () => void;
  onDone: () => void;
}

/**
 * Optical dither & glyph wave transition for screens, panels, tabs, and theme switches.
 * Sweeps a curved, turbulent refractive wave across real HTML while keeping both outgoing
 * and incoming interfaces crisp ahead of and behind the crest.
 */
export function waveTransition(
  element: HTMLElement,
  options: WaveTransitionOptions = {},
): WaveTransitionHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const view = {
    get current() {
      return { ...state.current, poster: undefined };
    },
  };
  const styles = styleKeeper();
  let run: ActiveWave | null = null;
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;
  let surface: Surface | null = null;
  let lastChroma = -1;
  let lastBloom = -1;

  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  const scale = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : 2;
  const CELL = 4 * scale;

  const resolveRamp = (palette: WavePalette, dark: boolean): string[] => {
    if (palette === 'ink') return [];
    if (Array.isArray(palette)) {
      return palette
        .map((c) => resolveColor(c, element))
        .filter((c): c is string => !!c)
        .slice(0, 6);
    }
    const preset = WAVE_PALETTES[palette] ?? WAVE_PALETTES.prism;
    return [...(dark ? preset.dark : preset.light)];
  };

  const look = (): GlyphFieldOptions => {
    const o = state.current;
    const mark: FieldMark = o.mark;
    const isGlyph = mark === 'glyph';
    return {
      mark,
      charset: ' .:-=+*#%@',
      font: '"Geist Mono", ui-monospace, monospace',
      fontWeight: 600,
      cellSize: isGlyph ? 7 : mark === 'blue-noise' ? 3 : 4,
      cellAspect: isGlyph ? 0.62 : 1,
      dotScale: 0.9,
      glyphScale: 0.96,
      contrast: 1.18,
      shade: isGlyph ? 0.35 : 0,
      color: 'ink',
      ramp: resolveRamp(run?.palette ?? o.palette, run ? run.dark : isDark(element)),
      ...o.look,
    };
  };

  const content = () =>
    ([...element.children] as HTMLElement[]).filter(
      (el) => el.dataset.asciiKit === undefined && el.dataset.asciiPoster === undefined,
    );

  const finish = (r: ActiveWave) => {
    r.onMidpoint();
    r.onDone();
  };

  /**
   * Keeps real HTML crisp ahead of and behind the moving crest using a single soft mask gradient.
   * `progress` runs 0..1 across the container; before midpoint it wipes outgoing HTML, after midpoint it reveals incoming HTML.
   */
  function applyMask(r: ActiveWave, progress: number, chromaPeak: number) {
    const kids = content();
    if (!kids.length) return;
    const host = element.getBoundingClientRect();
    const w = Math.max(1, element.offsetWidth || host.width);
    const h = Math.max(1, element.offsetHeight || host.height);
    const softPx = Math.max(18, Math.round(Math.min(w, h) * 0.06));
    const chroma = clamp01(state.current.chromatic) * chromaPeak;
    const splitPx = Number((chroma * 2.6).toFixed(2));
    const settleScale = r.swapped ? Number((0.992 + 0.008 * clamp01((progress - 0.5) * 2)).toFixed(4)) : 1;

    for (const child of kids) {
      let maskImage: string;
      if (r.direction === 'radial') {
        const b = child.getBoundingClientRect();
        const s = host.width / (element.offsetWidth || host.width || 1) || 1;
        const ox = r.at.x / scale - (b.left - host.left) / s;
        const oy = r.at.y / scale - (b.top - host.top) / s;
        const radius = progress * (r.reach / scale);
        maskImage = !r.swapped
          ? `radial-gradient(circle at ${ox.toFixed(1)}px ${oy.toFixed(1)}px, transparent ${Math.max(0, radius - softPx).toFixed(1)}px, #000 ${radius.toFixed(1)}px)`
          : `radial-gradient(circle at ${ox.toFixed(1)}px ${oy.toFixed(1)}px, #000 ${Math.max(0, radius - softPx).toFixed(1)}px, transparent ${radius.toFixed(1)}px)`;
      } else {
        const vertical = r.direction === 'vertical';
        const angle = vertical ? (r.reverse ? '0deg' : '180deg') : r.reverse ? '270deg' : '90deg';
        const edgePct = progress * 100;
        const feather = 7;
        maskImage = !r.swapped
          ? `linear-gradient(${angle}, transparent ${Math.max(0, edgePct - feather).toFixed(1)}%, #000 ${Math.min(100, edgePct + feather).toFixed(1)}%)`
          : `linear-gradient(${angle}, #000 ${Math.max(0, edgePct - feather).toFixed(1)}%, transparent ${Math.min(100, edgePct + feather).toFixed(1)}%)`;
      }
      styles.set(child, '-webkit-mask-image', maskImage);
      styles.set(child, 'mask-image', maskImage);
      styles.set(
        child,
        'text-shadow',
        splitPx > 0.12
          ? `${-splitPx}px 0 rgb(255 68 112 / 0.58), ${splitPx}px 0 rgb(62 162 255 / 0.58)`
          : 'none',
      );
      if (r.swapped && settleScale < 0.9999) {
        styles.set(child, 'transform', `scale(${settleScale})`);
      } else {
        styles.set(child, 'transform', '');
      }
    }
  }

  /** Paints the curved, fluidly rippled optical crest into the offscreen tone canvas consumed by WebGL2. */
  function paintCrest(
    pen: CanvasRenderingContext2D,
    r: ActiveWave,
    width: number,
    height: number,
    eased: number,
    phase: number,
  ) {
    const band = clamp(state.current.band, 0.18, 0.65);
    const curvature = clamp(state.current.curvature, 0, 0.45);
    const turb = clamp01(state.current.turbulence);
    // Sweep front from -band/2 to 1 + band so the crest cleanly enters and exits both edges.
    const center = -band * 0.4 + eased * (1 + band * 1.15);
    const halfBand = band * 0.5;
    const cols = Math.ceil(width / CELL);
    const rows = Math.ceil(height / CELL);
    const wakeGain = r.dark ? 1 : 0.72;
    // Envelope smoothly fades intensity at the extreme start/end so entry and exit feel weightless.
    const env = Math.sin(Math.PI * clamp01(eased)) ** 0.42;

    pen.fillStyle = '#000';
    pen.fillRect(0, 0, width, height);
    if (env < 0.01) return;

    for (let row = 0; row < rows; row++) {
      const y = row * CELL;
      const ny = (y + CELL * 0.5) / Math.max(1, height);
      for (let col = 0; col < cols; col++) {
        const x = col * CELL;
        const nx = (x + CELL * 0.5) / Math.max(1, width);
        let coord: number;
        if (r.direction === 'radial') {
          const dist = Math.hypot(x + CELL * 0.5 - r.at.x, y + CELL * 0.5 - r.at.y) / r.reach;
          const angle = Math.atan2(y + CELL * 0.5 - r.at.y, x + CELL * 0.5 - r.at.x);
          const ripple = turb * 0.045 * (Math.sin(angle * 4 + phase * 5.2) + 0.5 * Math.cos(angle * 7 - phase * 3.8));
          coord = dist + ripple;
        } else {
          const primary = r.direction === 'vertical' ? (r.reverse ? 1 - ny : ny) : r.reverse ? 1 - nx : nx;
          const cross = r.direction === 'vertical' ? nx : ny;
          // Parabolic optical bow + multi-harmonic liquid sine wave along the crest
          const bow = curvature * (1 - 4 * (cross - 0.5) * (cross - 0.5));
          const wave =
            turb *
            0.055 *
            (Math.sin(cross * Math.PI * 3.0 + phase * 6.5) +
              0.52 * Math.sin(cross * Math.PI * 6.4 - phase * 4.3 + r.seed));
          coord = primary - bow * 0.55 + wave;
        }

        const delta = coord - center;
        if (delta > halfBand || delta < -halfBand * 1.65) continue;

        let tone: number;
        if (delta >= -halfBand) {
          // Asymmetric optical profile: bright specular leading edge, lush chromatic core, silky wake.
          const u = 1 - Math.abs(delta) / halfBand; // 1 at crest peak, 0 at band boundaries
          const leadBoost = delta > 0 ? 1.15 - (delta / halfBand) * 0.35 : 0.92;
          const shimmer = 0.88 + 0.12 * hash(col + r.seed, row + Math.floor(phase * 48));
          tone = (u * u * 0.82 + Math.pow(u, 0.5) * 0.22) * leadBoost * shimmer * env * wakeGain;
        } else {
          // Trailing micro-dither mist behind the main wave
          const wakeU = clamp01(1 - (-delta - halfBand) / (halfBand * 0.65));
          const speck = hash(col * 5 + r.seed, row * 3);
          tone = wakeU * wakeU * (speck > 0.42 ? 0.34 : 0.12) * env * wakeGain;
        }

        if (tone < 0.025) continue;
        const v = Math.round(clamp01(tone) * 255);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(x, y, CELL, CELL);
      }
    }
  }

  surface = mountSurface({
    host: element,
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: view,
    reducedMotion: () => state.current.reducedMotion,
    resolution: scale,
    onFail: () => {
      surface = null;
      const r = run;
      run = null;
      styles.restore();
      if (r) finish(r);
    },
    paint: ({ pen, width, height, now }) => {
      const r = run;
      if (!r) return false;
      const duration = Math.max(180, state.current.duration);
      const raw = clamp01((now - r.start) / duration);
      const eased = easeWave(raw);
      const phase = (now - r.start) / 1000;
      const peak = Math.sin(Math.PI * raw);

      paintCrest(pen, r, width, height, eased, phase);

      const chromaVal = Number((clamp01(state.current.chromatic) * peak * 0.9).toFixed(2));
      const bloomVal = Number((clamp01(state.current.bloom) * peak).toFixed(2));
      if (chromaVal !== lastChroma || bloomVal !== lastBloom) {
        lastChroma = chromaVal;
        lastBloom = bloomVal;
        surface?.field.update({
          post: { chroma: chromaVal, bloom: bloomVal, bloomRadius: 1.6 },
        });
      }

      if (!r.swapped && raw >= 0.48) {
        r.onMidpoint();
      }

      // Map wave position smoothly onto HTML mask: outgoing wipes 0→1 in first half, incoming reveals 0→1 in second half.
      const maskProgress = !r.swapped ? clamp01(eased * 2.08) : clamp01((eased - 0.44) * 1.85);
      if (raw < 1) {
        applyMask(r, maskProgress, peak);
        return true;
      }

      if (!r.finished) {
        r.finished = true;
        styles.restore();
        lastChroma = 0;
        lastBloom = 0;
        surface?.field.update({ post: { chroma: 0, bloom: 0 } });
        run = null;
        r.onDone();
      }
      return false;
    },
  });

  const originOf = (origin: WaveTransitionOptions['origin'], s: Surface) => {
    if (origin && 'getBoundingClientRect' in origin) {
      const b = s.box(origin);
      return { x: (b.x + b.w / 2) * scale, y: (b.y + b.h / 2) * scale };
    }
    if (origin) return { x: origin.x * scale, y: origin.y * scale };
    return { x: (element.offsetWidth / 2) * scale, y: (element.offsetHeight / 2) * scale };
  };

  const once = async (
    render: () => void | Promise<void>,
    override?: {
      direction?: WaveDirection;
      reverse?: boolean;
      origin?: HTMLElement | { x: number; y: number } | null;
      palette?: WavePalette;
    },
  ) => {
    const s = surface;
    if (!s || reduced() || !s.live) {
      await render();
      return;
    }

    const [midPromise, onMidpoint] = signal();
    const [donePromise, onDone] = signal();
    const direction = override?.direction ?? state.current.direction;
    const reverse = override?.reverse ?? state.current.reverse;
    const palette = override?.palette ?? state.current.palette;
    const dark = isDark(element);
    const at = originOf(override?.origin ?? state.current.origin, s);
    const w = Math.max(1, element.offsetWidth);
    const h = Math.max(1, element.offsetHeight);
    const reach =
      Math.max(
        ...[
          [0, 0],
          [w * scale, 0],
          [0, h * scale],
          [w * scale, h * scale],
        ].map(([x, y]) => Math.hypot(x - at.x, y - at.y)),
      ) || 1;

    const r: ActiveWave = (run = {
      direction,
      reverse,
      palette,
      at,
      reach,
      start: kitNow(view),
      seed: Math.floor(Math.random() * 997),
      dark,
      swapped: false,
      finished: false,
      onMidpoint,
      onDone,
    });

    s.field.update({ ramp: resolveRamp(palette, dark) });
    element.dataset.wave = 'out';
    s.kick();
    await midPromise;
    if (run !== r) return;

    try {
      await render();
    } catch (err) {
      if (run === r) {
        run = null;
        styles.restore();
        delete element.dataset.wave;
      }
      throw err;
    }

    if (!surface || run !== r) return;
    if (!s.canvas.isConnected || s.canvas.parentElement !== element) {
      element.appendChild(s.canvas);
    }
    r.swapped = true;
    r.dark = isDark(element);
    element.dataset.wave = 'in';
    s.kick();
    await donePromise;
    delete element.dataset.wave;
  };

  return handle(
    () => surface,
    state,
    () => surface?.refresh(),
    {
      swap(
        render: () => void | Promise<void>,
        override?: {
          direction?: WaveDirection;
          reverse?: boolean;
          origin?: HTMLElement | { x: number; y: number } | null;
          palette?: WavePalette;
        },
      ) {
        pending++;
        const next = queue.then(() => once(render, override)).finally(() => {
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
      const r = run;
      run = null;
      styles.restore();
      delete element.dataset.wave;
      if (r) finish(r);
    },
  );
}

export const WAVE_TRANSITION_DEFAULTS = DEFAULTS;
