import type { GlyphFieldOptions } from '../field';
import { handle, hash, house, kitNow, mountSurface, prefersReduced, resolveColor, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { snapshot } from './paint-dom';

export interface FloodOptions extends KitOptions {
  /**
   * The colour of the wave: `'ink'` (default) draws it in the component's ink, from your tokens; `'prism'` runs a spectrum round
   * from the origin; or two to six CSS colours or tokens the wave runs through, origin first.
   */
  palette?: 'ink' | 'prism' | string[];
  /** Ms the press takes to light the origin before the wave leaves it. Default 90. */
  press?: number;
  /** Ms the wave takes to fill the element from the origin. Default 240. */
  fill?: number;
  /** Ms the new state takes to resolve out of the characters. Default 320. */
  resolve?: number;
  /** Ms the trace of characters left round the edge takes to drain. 0 for none. Default 900. */
  trace?: number;
  /** Red and blue split while the new state resolves, 0 to 1. Default 0.5. */
  split?: number;
  /** Where the wave starts: an element (the button pressed) or a point in the element's CSS pixels. Default: bottom centre. */
  origin?: HTMLElement | { x: number; y: number } | null;
}

export interface FloodHandle extends KitHandle<FloodOptions> {
  /**
   * The state change: the element's view lights up from `origin` in characters, `render` swaps its content while it is covered,
   * and the new state resolves out of the characters, leaving a trace round the edge that drains. Resolves once the HTML is crisp
   * (the trace may still be draining). Swaps queue.
   */
  swap(render: () => void | Promise<void>, origin?: FloodOptions['origin']): Promise<void>;
  readonly busy: boolean;
}

const DEFAULTS = { palette: 'ink' as FloodOptions['palette'], press: 90, fill: 240, resolve: 320, trace: 900, split: 0.5 };
const SCALE = 2;
/** Cells of the wave in source pixels: about one field cell each, so the front steps a character at a time. */
const CW = 10, CH = 16;
const HAND = 110, HAND_CSS = 'cubic-bezier(.16, 1, .3, 1)';
const k01 = (k: number) => Math.min(1, Math.max(0, k));
const inOut = (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * k01(k));
const outCubic = (k: number) => 1 - (1 - k01(k)) ** 3;
/** Resolves on the first animation frame where `ready` holds. */
const until = (ready: () => boolean) => new Promise<void>(resolve => { const check = () => (ready() ? resolve() : requestAnimationFrame(check)); check(); });
const signal = () => { let fire = () => {}; const p = new Promise<void>(resolve => { fire = resolve; }); return [p, fire] as const; };

/** Faintest first: violet in the wake, through magenta and orange, to a white-hot crest. Bright at every step, so dense
 * characters stay vivid on a dark ground and still read on a light one. */
const PRISM = ['#5b2bd6', '#b23ad8', '#ec3d86', '#ff7038', '#ffc43d', '#fff3c4'];

interface Run {
  at: { x: number; y: number }; start: number; hand: number; reach: number;
  out: HTMLCanvasElement; next: HTMLCanvasElement | null; nextAt: number;
  ring: { w: number; h: number; r: number };
  handed: () => void; landing: () => void; done: () => void; stage: 0 | 1 | 2 | 3;
}

/**
 * Asciify's state change for any card, button or panel: press, and the element floods with characters from where it was pressed,
 * its content changes under them, and the new state resolves out with a split of red and blue, leaving a trace of characters round
 * its edge that drains away. Drawn in the current look's characters and the component's ink (or a spectrum), on light and dark
 * grounds; under reduced motion the content swaps at once.
 */
export function flood(element: HTMLElement, options: FloodOptions = {}): FloodHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const view = { get current() { return { ...state.current, poster: undefined }; } };
  const hidden = styleKeeper();
  let run: Run | null = null, queue: Promise<void> = Promise.resolve(), pending = 0, surface: Surface | null = null;
  let lastSplit = -1;
  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  const scale = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : SCALE;
  const ramp = () => {
    const p = state.current.palette;
    if (p === 'prism') return PRISM;
    if (!Array.isArray(p)) return [];
    return p.map(c => resolveColor(c, element)).filter((c): c is string => !!c).slice(0, 6);
  };
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600,
    cellSize: 8, cellAspect: 0.62, glyphScale: 0.95, contrast: 1.1, shade: 0.35, color: 'ink', ramp: ramp(),
    ...state.current.look,
  });
  const finish = (r: Run) => { r.handed(); r.landing(); r.done(); };

  /** The wave over a view: cells within the front lit, the view's own tone showing through and fading as the light takes it. */
  function wash(pen: CanvasRenderingContext2D, r: Run, art: HTMLCanvasElement | null, front: number, light: number, show: number, phase: number, recede: boolean) {
    const w = r.ring.w * scale, h = r.ring.h * scale, cols = Math.ceil(w / CW), rows = Math.ceil(h / CH);
    if (light > 0) pen.globalCompositeOperation = 'lighter';
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * CW, y = row * CH, cx = x + CW / 2, cy = y + CH / 2;
        const at = (Math.hypot(cx - r.at.x, cy - r.at.y) / r.reach) * 0.82 + hash(x, y) * 0.18;
        // Leaving, the light grows outward to `front`; resolving, it drains back from the origin, so the new state appears where
        // the press was first and the far corners hold the light longest.
        const gap = recede ? at - front : front - at;
        if (gap <= 0) continue;
        // A wave, not a fill: the crest burns brightest, and the light behind it falls away the further the front has gone.
        const crest = Math.max(0, 1 - gap / 0.08);
        // Behind the crest the light thins to a low glow, so the view's own lines still read through it at the peak.
        const wake = 0.1 + 0.9 * Math.exp(-gap * 5.5);
        const grain = 0.3 + hash(y + Math.floor(phase * 40), x) * 0.4;
        const tone = (grain * wake + crest * 0.75) * light;
        if (tone < 0.04) continue;
        const v = Math.round(Math.min(1, tone) * 255);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(x, y, CW, CH);
      }
    }
    pen.globalCompositeOperation = 'source-over';
    // The view on top, its lines brighter than the glow, so the card keeps its shape all the way through.
    if (art && show > 0) { pen.globalCompositeOperation = 'lighter'; pen.globalAlpha = show; pen.drawImage(art, 0, 0); pen.globalAlpha = 1; pen.globalCompositeOperation = 'source-over'; }
  }

  /** The trace: characters round the element's rounded edge, draining from the origin's side last. */
  function trace(pen: CanvasRenderingContext2D, r: Run, k: number, phase: number) {
    if (k >= 1) return;
    const { w, h, r: rad } = r.ring, W = w * scale, H = h * scale, R = Math.min(rad * scale, W / 2, H / 2);
    const perimeter = 2 * (W + H - 4 * R) + 2 * Math.PI * R, step = CW * 0.9, n = Math.ceil(perimeter / step);
    const point = (s: number): [number, number] => {
      const seg = [W - 2 * R, Math.PI * R / 2, H - 2 * R, Math.PI * R / 2, W - 2 * R, Math.PI * R / 2, H - 2 * R, Math.PI * R / 2];
      let d = s % perimeter;
      const corners: [number, number, number][] = [[W - R, R, -Math.PI / 2], [W - R, H - R, 0], [R, H - R, Math.PI / 2], [R, R, Math.PI]];
      const lines: [number, number, number, number][] = [[R, 0, 1, 0], [W, R, 0, 1], [W - R, H, -1, 0], [0, H - R, 0, -1]];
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
    pen.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const [x, y] = point(i * step);
      // Far from the origin the trace lasts longest, so it drains round the edge toward the far side.
      const far = Math.hypot(x - r.at.x, y - r.at.y) / r.reach;
      const life = 0.35 + far * 0.65 + (hash(i, 7) - 0.5) * 0.3;
      const left = life - k;
      if (left <= 0) continue;
      const tone = Math.min(1, left * 2.2) * (0.55 + hash(i, phase * 13) * 0.45);
      for (let ring = 0; ring < 2; ring++) {
        const inset = ring * CW, fade = ring ? 0.45 : 1;
        const px = Math.min(W - CW, Math.max(0, x - CW / 2 + (x < W / 2 ? inset : -inset) * (x < R || x > W - R ? 1 : 0)));
        const py = Math.min(H - CH, Math.max(0, y - CH / 2 + (y < H / 2 ? inset : -inset) * (y < R || y > H - R ? 1 : 0)));
        if (ring && hash(i, 3) > 0.55) continue;
        const v = Math.round(Math.min(1, tone * fade) * 255);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(Math.round(px / CW) * CW, Math.round(py / CH) * CH, CW, CH);
      }
    }
    pen.globalCompositeOperation = 'source-over';
  }

  surface = mountSurface({
    host: element,
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: view,
    reducedMotion: () => state.current.reducedMotion,
    resolution: scale,
    onFail: () => { surface = null; const r = run; run = null; hidden.restore(); if (r) finish(r); },
    paint: ({ pen, width, height, now }) => {
      const r = run;
      if (!r) return false;
      const { press, fill, resolve, trace: traceMs, split } = state.current;
      const t = now - r.start, phase = t / 2400;
      pen.fillStyle = '#000'; pen.fillRect(0, 0, width, height);
      if (!r.next) {
        // Press, then the fill: the old view under the light, the light growing out from the origin. The characters fade up
        // over the HTML as it fades out, so there is no cut.
        const k = (t - press) / fill;
        const front = t < press ? 0.08 * outCubic(t / press) : 0.08 + inOut(k) * 1.08;
        const up = house(k01(t / r.hand));
        wash(pen, r, r.out, front, (t < press ? 0.75 : 1) * up, (1 - inOut(k) * 0.45) * up, phase, false);
        if (r.stage === 0 && t >= r.hand) { r.stage = 1; r.handed(); }
        return true;
      }
      const k = (now - r.nextAt) / resolve;
      // The resolved state hands back to its HTML near the end of the resolve; the trace stays, drawn over the crisp HTML.
      const tail = house(k01((now - r.nextAt - resolve * 0.78) / r.hand));
      wash(pen, r, r.next, inOut(k) * 1.12, (1 - inOut(k) * 0.35) * (1 - tail), (0.25 + inOut(k) * 0.75) * (1 - tail), phase, true);
      const kt = traceMs > 0 ? (now - r.nextAt - resolve * 0.45) / traceMs : 1;
      if (kt > 0) trace(pen, r, kt, phase);
      const s = Math.round(split * Math.sin(Math.PI * k01(k)) * 20) / 20;
      if (s !== lastSplit) { lastSplit = s; surface?.field.update({ post: { chroma: s } }); }
      if (r.stage === 1 && k >= 0.78) { r.stage = 2; r.landing(); }
      if (k >= 1 && kt >= 1) { run = null; r.done(); return false; }
      return true;
    },
  });

  const content = () => ([...element.children] as HTMLElement[]).filter(el => el.dataset.asciiKit === undefined && el.dataset.asciiPoster === undefined);
  const originOf = (origin: FloodOptions['origin'], s: Surface) => {
    if (origin && 'getBoundingClientRect' in origin) { const b = s.box(origin); return { x: (b.x + b.w / 2) * scale, y: (b.y + b.h / 2) * scale }; }
    if (origin) return { x: origin.x * scale, y: origin.y * scale };
    return { x: (element.offsetWidth / 2) * scale, y: element.offsetHeight * scale };
  };
  const picture = (s: Surface) => snapshot(element, s.box, element.offsetWidth, element.offsetHeight, scale, { skip: s.canvas });
  const fade = (on: boolean, ms: number) => {
    for (const el of content()) { hidden.set(el, 'transition', ms ? `opacity ${ms}ms ${HAND_CSS}` : 'none'); hidden.set(el, 'opacity', on ? '1' : '0'); }
  };

  const once = async (render: () => void | Promise<void>, origin: FloodOptions['origin']) => {
    const s = surface;
    if (!s || reduced() || !s.live) { await render(); return; }
    const { press, fill } = state.current, hand = Math.max(1, Math.min(HAND, (press + fill) / 2));
    const [handed, handedFn] = signal(), [landing, landingFn] = signal(), [done, doneFn] = signal();
    const at = originOf(origin ?? state.current.origin, s), w = element.offsetWidth, h = element.offsetHeight;
    const reach = Math.max(...[[0, 0], [w * scale, 0], [0, h * scale], [w * scale, h * scale]].map(([x, y]) => Math.hypot(x - at.x, y - at.y))) || 1;
    const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    const r: Run = run = { at, start: kitNow(view), hand, reach, out: picture(s), next: null, nextAt: 0, ring: { w, h, r: radius },
      handed: handedFn, landing: landingFn, done: doneFn, stage: 0 };
    element.dataset.flood = 'out';
    fade(false, hand);
    s.kick();
    await handed;
    // The view is covered once the fill is done: wait for it before swapping, so the change is never seen half made.
    await until(() => kitNow(view) - r.start >= press + fill || run !== r);
    if (run !== r) return;
    try { await render(); } catch (error) { if (run === r) { run = null; hidden.restore(); } throw error; }
    if (!surface || run !== r) return;
    if (!s.canvas.isConnected || s.canvas.parentElement !== element) element.appendChild(s.canvas);
    fade(false, 0);
    element.dataset.flood = 'in';
    r.next = picture(s);
    // The new state may be another size: the trace follows its edge.
    r.ring = { w: element.offsetWidth, h: element.offsetHeight, r: parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0 };
    r.nextAt = kitNow(view);
    r.stage = 1;
    s.kick();
    await landing;
    if (run === r) fade(true, hand);
    const landed = kitNow(view);
    await until(() => kitNow(view) - landed >= hand || run !== r);
    hidden.restore();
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
    hidden.restore();
    delete element.dataset.flood;
    if (r) finish(r);
  });
}

export const FLOOD_DEFAULTS = DEFAULTS;
