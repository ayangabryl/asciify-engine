import type { GlyphFieldOptions } from '../field';
import { handle, hash, isDark, kitNow, mountSurface, prefersReduced, resolveColor, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';

export interface FloodOptions extends KitOptions {
  /**
   * The colour of the wave: `'prism'` (default) runs a spectrum across its crest, deeper on a light ground; `'ink'` draws it in the
   * component's ink, from your tokens; or two to six CSS colours or tokens, faintest first.
   */
  palette?: 'ink' | 'prism' | string[];
  /** Ms the pressed element holds a checker of characters before the wave leaves it. Default 90. */
  press?: number;
  /** Ms the wave's crest takes to cross the element from the origin. Default 260. */
  fill?: number;
  /** Ms the new state takes to resolve out from the origin behind the crest. Default 360. */
  resolve?: number;
  /** Ms the dotted trace left round the edge takes to drain. 0 for none. Default 900. */
  trace?: number;
  /** Red and blue split on the new state while it resolves, 0 to 1. Default 0.5. */
  split?: number;
  /** Where the wave starts: an element (the button pressed) or a point in the element's CSS pixels. Default: bottom centre. */
  origin?: HTMLElement | { x: number; y: number } | null;
}

export interface FloodHandle extends KitHandle<FloodOptions> {
  /**
   * The state change: a crest of characters runs out from `origin` and wipes the element's content, `render` swaps the content
   * once it is all covered, and the new state resolves out from the origin behind the crest with a red and blue split, leaving a
   * dotted trace round the edge that drains. Resolves once the HTML is whole again (the trace may still be draining). Swaps queue.
   */
  swap(render: () => void | Promise<void>, origin?: FloodOptions['origin']): Promise<void>;
  readonly busy: boolean;
}

const DEFAULTS = { palette: 'prism' as FloodOptions['palette'], press: 90, fill: 260, resolve: 360, trace: 900, split: 0.5 };
const SCALE = 2;
/** Cells of the wave in CSS pixels: one field cell each (8px at a 0.62 aspect), so the crest steps a character at a time. */
const CELL_W = 5, CELL_H = 8;
/** The crest's depth, as a fraction of the distance from the origin to the farthest corner. */
const BAND = 0.44;
/** Where the crest's leading edge has passed every corner: the content is all wiped, so it can change. */
const EDGE = 1.06;
/** The soft edge of the content's mask, in CSS pixels. */
const SOFT = 18;
const k01 = (k: number) => Math.min(1, Math.max(0, k));
const inOut = (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * k01(k));
const outCubic = (k: number) => 1 - (1 - k01(k)) ** 3;
const outQuad = (k: number) => 1 - (1 - k01(k)) ** 2;
/** Resolves on the first animation frame where `ready` holds. */
const until = (ready: () => boolean) => new Promise<void>(resolve => { const check = () => (ready() ? resolve() : requestAnimationFrame(check)); check(); });
const signal = () => { let fire = () => {}; const p = new Promise<void>(resolve => { fire = resolve; }); return [p, fire] as const; };

/** Faintest first: violet in the wake, through magenta and orange, to a gold leading edge. A light ground takes the deeper set. */
const PRISM_DARK = ['#4b2bc9', '#9b35e0', '#e8398d', '#ff6a3d', '#ffb938', '#fff0b8'];
const PRISM_LIGHT = ['#5a3fe0', '#9b2fd0', '#d8246f', '#e8501c', '#e08a00', '#b86a00'];

interface Run {
  at: { x: number; y: number }; start: number; reach: number; seed: number;
  /** The wake behind the crest: full on a dark ground, thinner on a light one, where dense colour reads as a stain. */
  wake: number;
  /** The pressed element's box, in source pixels, for the checker; and how far the wave must reach to cover it. */
  key: { x: number; y: number; w: number; h: number } | null; keyReach: number;
  swapped: boolean; whole: boolean; nextAt: number;
  ring: { w: number; h: number; r: number };
  covered: () => void; landed: () => void; done: () => void;
}

/**
 * Asciify's state change for any card, button or panel. The pressed control turns to a checker of characters; a crest of
 * characters in a spectrum runs out from it and wipes the content; the content changes under it; the new state resolves out from
 * the press behind the crest with a red and blue split; and a dotted trace round the edge drains away. Ahead of the crest and
 * behind it the HTML stays crisp: only the crest is drawn. In the current look's characters, on light and dark grounds; under
 * reduced motion the content swaps at once. Experimental: its timings and the `prism` palette may be tuned in a minor release.
 */
export function flood(element: HTMLElement, options: FloodOptions = {}): FloodHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const view = { get current() { return { ...state.current, poster: undefined }; } };
  const masks = styleKeeper();
  let run: Run | null = null, queue: Promise<void> = Promise.resolve(), pending = 0, surface: Surface | null = null;
  let lastSplit = -1;
  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  const scale = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : SCALE;
  // In source pixels, so a touch screen's 1x source keeps the cells the size of the field's characters.
  const CW = CELL_W * scale, CH = CELL_H * scale;
  const ramp = () => {
    const p = state.current.palette;
    if (p === 'prism') return isDark(element) ? PRISM_DARK : PRISM_LIGHT;
    if (!Array.isArray(p)) return [];
    return p.map(c => resolveColor(c, element)).filter((c): c is string => !!c).slice(0, 6);
  };
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600,
    cellSize: 8, cellAspect: 0.62, glyphScale: 0.95, contrast: 1.15, shade: 0.3, color: 'ink', ramp: ramp(),
    ...state.current.look,
  });
  const finish = (r: Run) => { r.covered(); r.landed(); r.done(); };
  const content = () => ([...element.children] as HTMLElement[]).filter(el => el.dataset.asciiKit === undefined && el.dataset.asciiPoster === undefined);

  /**
   * The HTML follows the crest through a mask on each child: before the swap it is wiped from the origin out to the crest's
   * leading edge; after it, the new state shows from the origin out to `show`. Radii are in CSS pixels; null clears the masks.
   */
  function mask(r: Run, hide: number | null, show: number | null) {
    if (hide === null && show === null) { masks.restore(); return; }
    const host = element.getBoundingClientRect(), s = host.width / (element.offsetWidth || host.width || 1) || 1;
    const ox = r.at.x / scale, oy = r.at.y / scale;
    for (const child of content()) {
      const b = child.getBoundingClientRect(), x = ox - (b.left - host.left) / s, y = oy - (b.top - host.top) / s;
      const image = show === null
        ? `radial-gradient(circle at ${x}px ${y}px, transparent ${Math.max(0, hide! - SOFT)}px, #000 ${hide}px)`
        : `radial-gradient(circle at ${x}px ${y}px, #000 ${Math.max(0, show - SOFT)}px, transparent ${show}px)`;
      masks.set(child, '-webkit-mask-image', image);
      masks.set(child, 'mask-image', image);
    }
  }

  /** A crest from `back` to `front` (fractions of the reach): brightest at its leading edge, thinning to a dim wake behind it. */
  function crest(pen: CanvasRenderingContext2D, r: Run, back: number, front: number, light: number, wake: number, phase: number) {
    const w = r.ring.w * scale, h = r.ring.h * scale, cols = Math.ceil(w / CW), rows = Math.ceil(h / CH);
    const depth = Math.max(1e-3, front - back);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * CW, y = row * CH, cx = x + CW / 2, cy = y + CH / 2;
        const at = Math.hypot(cx - r.at.x, cy - r.at.y) / r.reach + (hash(col + r.seed, row) - 0.5) * 0.05;
        if (at > front) continue;
        let tone: number;
        if (at >= back) {
          // Across the crest the tone climbs to its leading edge, so the spectrum runs violet at the back to gold at the front.
          const u = (at - back) / depth;
          tone = (0.16 + 0.84 * u * u) * light;
          // A ragged leading edge: the last cells flicker, so the front reads as a wave, not a ring.
          if (u > 0.9 && hash(col, row + Math.floor(phase * 60)) > 0.7) tone *= 0.55;
        } else {
          // Behind the crest a sparse dither of the faintest characters, fading out toward the origin.
          const fall = Math.max(0, 1 - (back - at) / 0.7);
          tone = (0.1 + 0.32 * fall * fall) * (hash(col * 3 + r.seed, row * 7) > 0.35 ? 1 : 0.45) * wake;
        }
        if (tone < 0.03) continue;
        const v = Math.round(Math.min(1, tone) * 255);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(x, y, CW, CH);
      }
    }
  }

  /** The pressed control as a checker of characters at full tone, the reference's pressed state. */
  function checker(pen: CanvasRenderingContext2D, r: Run, k: number) {
    const key = r.key;
    if (!key || k <= 0) return;
    const v = Math.round(255 * k01(k));
    pen.fillStyle = `rgb(${v} ${v} ${v})`;
    for (let y = Math.floor(key.y / CH) * CH; y < key.y + key.h; y += CH) {
      for (let x = Math.floor(key.x / CW) * CW; x < key.x + key.w; x += CW) {
        if (((x / CW) + (y / CH)) % 2 === 0) pen.fillRect(x, y, CW, CH);
      }
    }
  }

  /** The trace: a dotted line of characters round the element's rounded edge, a spectrum along it, draining away from the origin. */
  function trace(pen: CanvasRenderingContext2D, r: Run, k: number, phase: number) {
    if (k >= 1) return;
    const { w, h, r: rad } = r.ring, W = w * scale, H = h * scale, R = Math.min(rad * scale, W / 2, H / 2);
    const perimeter = 2 * (W + H - 4 * R) + 2 * Math.PI * R, step = CW, n = Math.ceil(perimeter / step);
    const seg = [W - 2 * R, Math.PI * R / 2, H - 2 * R, Math.PI * R / 2, W - 2 * R, Math.PI * R / 2, H - 2 * R, Math.PI * R / 2];
    const corners: [number, number, number][] = [[W - R, R, -Math.PI / 2], [W - R, H - R, 0], [R, H - R, Math.PI / 2], [R, R, Math.PI]];
    const lines: [number, number, number, number][] = [[R, 0, 1, 0], [W, R, 0, 1], [W - R, H, -1, 0], [0, H - R, 0, -1]];
    const point = (s: number): [number, number] => {
      let d = s % perimeter;
      for (let i = 0; i < 8; i++) {
        if (d <= seg[i]) {
          if (i % 2 === 0) { const [x, y, dx, dy] = lines[i / 2]; return [x + dx * d, y + dy * d]; }
          const [cx, cy, a0] = corners[(i - 1) / 2], a = a0 + d / R;
          return [cx + Math.cos(a) * R, cy + Math.sin(a) * R];
        }
        d -= seg[i];
      }
      return [0, 0];
    };
    for (let i = 0; i < n; i++) {
      // Every other cell, so it reads as a dotted line.
      if (i % 2) continue;
      const [x, y] = point(i * step);
      const far = Math.hypot(x - r.at.x, y - r.at.y) / r.reach;
      // The side nearest the press drains first; the far side holds the trace longest.
      const left = 0.3 + far * 0.7 + (hash(i, 7) - 0.5) * 0.2 - k;
      if (left <= 0) continue;
      // The spectrum runs along the edge and drifts, so the trace shimmers as it drains.
      const hue = 0.5 + 0.5 * Math.sin((i / n) * Math.PI * 4 + phase * 9);
      const tone = Math.min(1, left * 2.5) * (0.4 + 0.6 * hue);
      const v = Math.round(Math.min(1, tone) * 255);
      pen.fillStyle = `rgb(${v} ${v} ${v})`;
      pen.fillRect(Math.min(W - CW, Math.max(0, Math.round((x - CW / 2) / CW) * CW)), Math.min(H - CH, Math.max(0, Math.round((y - CH / 2) / CH) * CH)), CW, CH);
    }
  }

  const splitText = (amount: number, opacity: number) => {
    for (const child of content()) {
      masks.set(child, 'text-shadow', amount > 0.05 ? `${-amount}px 0 rgb(255 40 90 / .75), ${amount}px 0 rgb(40 150 255 / .75)` : 'none');
      masks.set(child, 'opacity', String(Math.round(opacity * 100) / 100));
    }
  };

  surface = mountSurface({
    host: element,
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: view,
    reducedMotion: () => state.current.reducedMotion,
    resolution: scale,
    onFail: () => { surface = null; const r = run; run = null; masks.restore(); if (r) finish(r); },
    paint: ({ pen, width, height, now }) => {
      const r = run;
      if (!r) return false;
      const { press, fill, resolve, trace: traceMs, split } = state.current;
      const t = now - r.start, phase = t / 2400, reachCss = r.reach / scale;
      pen.fillStyle = '#000'; pen.fillRect(0, 0, width, height);
      if (!r.swapped) {
        // The press: the control turns to a checker as the wave gathers over it; then the crest runs out to the far corner.
        const k = (t - press) / fill;
        const front = t < press ? r.keyReach * outCubic(t / press) : r.keyReach + (EDGE - r.keyReach) * outQuad(k);
        crest(pen, r, Math.max(0, front - BAND), front, 1, r.wake, phase);
        checker(pen, r, t < press ? 1 : 1 - k01(k * 2.5));
        mask(r, front * reachCss, null);
        if (t >= press + fill) r.covered();
        return true;
      }
      const k = (now - r.nextAt) / resolve;
      // The crest runs on off the far edge, dimming; the new state shows behind it from the origin out, fading up as it splits.
      const front = EDGE + inOut(k) * (BAND + 0.06), back = front - BAND;
      crest(pen, r, back, front, 1 - inOut(k) * 0.6, 0, phase);
      const kt = traceMs > 0 ? (now - r.nextAt - resolve * 0.35) / traceMs : 1;
      if (kt > 0) trace(pen, r, kt, phase);
      const s = Math.round(split * Math.sin(Math.PI * k01(k)) * 20) / 20;
      if (s !== lastSplit) { lastSplit = s; surface?.field.update({ post: { chroma: s } }); }
      if (k < 1) { mask(r, null, back * reachCss); splitText(split * 3 * (1 - k01(k)), Math.min(1, k / 0.4)); }
      else if (!r.whole) { r.whole = true; masks.restore(); r.landed(); }
      if (k >= 1 && kt >= 1) { run = null; r.done(); return false; }
      return true;
    },
  });

  const originOf = (origin: FloodOptions['origin'], s: Surface) => {
    if (origin && 'getBoundingClientRect' in origin) { const b = s.box(origin); return { at: { x: (b.x + b.w / 2) * scale, y: (b.y + b.h / 2) * scale }, key: { x: b.x * scale, y: b.y * scale, w: b.w * scale, h: b.h * scale } }; }
    if (origin) return { at: { x: origin.x * scale, y: origin.y * scale }, key: null };
    return { at: { x: (element.offsetWidth / 2) * scale, y: element.offsetHeight * scale }, key: null };
  };

  const once = async (render: () => void | Promise<void>, origin: FloodOptions['origin']) => {
    const s = surface;
    if (!s || reduced() || !s.live) { await render(); return; }
    const [covered, coveredFn] = signal(), [landed, landedFn] = signal(), [done, doneFn] = signal();
    const { at, key } = originOf(origin ?? state.current.origin, s), w = element.offsetWidth, h = element.offsetHeight;
    const reach = Math.max(...[[0, 0], [w * scale, 0], [0, h * scale], [w * scale, h * scale]].map(([x, y]) => Math.hypot(x - at.x, y - at.y))) || 1;
    const keyReach = key ? Math.hypot(key.w, key.h) / 2 / reach + 0.02 : 0.06;
    const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    const r: Run = run = { at, start: kitNow(view), reach, wake: isDark(element) ? 1 : 0.4, seed: Math.floor(Math.random() * 1000), key, keyReach, swapped: false, whole: false, nextAt: 0,
      ring: { w, h, r: radius }, covered: coveredFn, landed: landedFn, done: doneFn };
    element.dataset.flood = 'out';
    mask(r, 0, null);
    s.kick();
    await covered;
    if (run !== r) return;
    try { await render(); } catch (error) { if (run === r) { run = null; masks.restore(); } throw error; }
    if (!surface || run !== r) return;
    if (!s.canvas.isConnected || s.canvas.parentElement !== element) element.appendChild(s.canvas);
    mask(r, null, 0);
    element.dataset.flood = 'in';
    // The new state may be another size: the trace follows its edge.
    r.ring = { w: element.offsetWidth, h: element.offsetHeight, r: parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0 };
    r.nextAt = kitNow(view);
    r.swapped = true;
    s.kick();
    await landed;
    delete element.dataset.flood;
    void done.then(() => { lastSplit = -1; surface?.field.update({ post: { chroma: 0 } }); });
  };

  return handle(() => surface, state, () => surface?.refresh(), {
    swap(render: () => void | Promise<void>, origin?: FloodOptions['origin']) {
      pending++;
      const next = queue.then(() => once(render, origin)).finally(() => { pending--; });
      queue = next.catch(() => {});
      return next;
    },
    get busy() { return pending > 0; },
  }, () => {
    const r = run;
    run = null;
    masks.restore();
    delete element.dataset.flood;
    if (r) finish(r);
  });
}

export const FLOOD_DEFAULTS = DEFAULTS;
