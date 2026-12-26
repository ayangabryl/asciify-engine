import type { GlyphFieldOptions } from '../field';
import { clamp, handle, house, kitNow, mountSurface, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';

export interface BlockChartOptions extends KitOptions {
  /** The bars, left to right. */
  values?: readonly number[];
  /** A name per bar, read by screen readers and passed to `onHover`. `set()` matches old and new bars by label, so shared bars glide into place. */
  labels?: readonly string[];
  /** The value the top of the plot stands for. Default: the largest value plus 4%. */
  max?: number;
  /** How long bars grow, glide and resize, in ms. Default 560. */
  duration?: number;
  /** Grow the bars in the first time the chart comes into view. `false` draws them in place at once, as in a view that is swapped in. Default true. */
  intro?: boolean;
  /** Ms between bars growing. Default 45 for up to 7 bars, else 12. */
  stagger?: number;
  /** Formats values for the screen reader table. Default `toLocaleString()`. */
  format?: (value: number) => string;
  /** Called as the pointer or arrow keys move onto a bar, and with `null` when they leave. */
  onHover?: (index: number | null, value: number | null, label: string | null) => void;
}

export interface BlockChartHandle extends KitHandle<BlockChartOptions> {
  /** New values (and labels); bars with a matching label glide and resize, new ones grow in, dropped ones sink away. */
  set(values: readonly number[], labels?: readonly string[]): void;
  /** Lights one bar and fades the rest, or `null` for the resting emphasis on the last bar. */
  highlight(index: number | null): void;
  readonly active: number | null;
  readonly values: readonly number[];
}

const DEFAULTS = { values: [] as readonly number[], duration: 560 };

/**
 * Ground-calibrated tones on the 0–1 ramp so every tier lands on distinct glyphs across both dark and light grounds:
 * baseline, faded (another bar lit), resting body, lit body, and crisp top-cap crowns.
 */
const TONE = {
  dark: { base: 0.16, faded: 0.26, rest: 0.52, lit: 0.84 },
  light: { base: 0.2, faded: 0.3, rest: 0.58, lit: 0.88 },
};
const CAP_LIT = 0.24, CAP_REST = 0.28, CAP_FADED = 0.1;

interface Geo { x0: number; x1: number; h: number }
interface Spring { x: number; v: number; to: number }
interface BarState { x0: Spring; x1: Spring; h: Spring; delay: number; xDelay: number }

function stepBarSpring(s: Spring, dt: number, k: number, z: number, eps: number) {
  const c = 2 * Math.sqrt(k) * z, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (-k * (s.x - s.to) - c * s.v) * h; s.x += s.v * h; }
  if (Math.abs(s.x - s.to) < eps && Math.abs(s.v) < eps * 12) { s.x = s.to; s.v = 0; return false; }
  return true;
}

/** Which bar `x` (0–1 across the plot) falls on. */
export const barAt = (x: number, n: number) => (n ? Math.min(n - 1, Math.max(0, Math.floor(x * n))) : -1);

/** Bar width, gap and left edge in whole cells: the widest bars whose gaps stay at least about half a bar, centred. */
export function barLayout(cols: number, n: number) {
  if (!n) return { bar: 0, gap: 0, left: 0 };
  const ratio = n <= 7 ? 0.5 : 0.6;
  let bar = Math.max(1, Math.floor(cols / n));
  while (bar > 1 && n * bar + (n - 1) * Math.max(1, Math.round(bar * ratio)) > cols) bar--;
  const gap = n > 1 ? Math.max(0, Math.min(Math.ceil(bar * ratio * 1.6), Math.floor((cols - n * bar) / (n - 1)))) : 0;
  return { bar, gap, left: Math.max(0, Math.floor((cols - n * bar - (n - 1) * gap) / 2)) };
}

/** A bar chart drawn in columns of characters on a whole-cell grid: bars grow and morph with staggered spring physics, sharp top-cap crowns, and crisp contrast on dark & light grounds. */
export function blockChart(element: HTMLElement, options: BlockChartOptions = {}): BlockChartHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  let drawn = state.current.values, active: number | null = null, emph: number[] = [], then = 0, seen = false, surface: Surface | null = null;
  let t0 = state.current.intro === false ? -1e9 : kitNow(state);
  let bars: BarState[] = [], ghosts: { x0: number; x1: number; h: Spring }[] = [];
  let grid = { cols: 0, rows: 0 }, initialized = false, pendingGrow = state.current.intro !== false;
  const values = () => state.current.values ?? [];
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
    cellSize: 7, cellAspect: 1, glyphScale: 1.1, shade: 0.36, contrast: 1.12, blend: 'off', ...state.current.look,
  });
  /**
   * Square cells of whole device pixels, and the canvas trimmed to a whole number of them (and of CSS pixels), centred and
   * resting on the baseline. The field reads each cell from the source's mip levels, so with exactly 2 × 2 texels per cell
   * both levels it blends sit on the cell: every cell reads back exactly the tone painted for it, nothing bleeds from its neighbours.
   */
  const gridOf = (w: number, h: number) => {
    const { cellSize = 7, maxPixelRatio = 2 } = look();
    const ratio = Math.min(typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1, maxPixelRatio);
    const c = Math.max(2, Math.round(cellSize * ratio)), cell = c / ratio;
    const fit = (size: number) => {
      const most = Math.max(1, Math.floor((size * ratio) / c));
      for (let n = most; n > 1 && n > most - 8; n--) if (Math.abs(n * cell - Math.round(n * cell)) < 0.01) return n;
      return most;
    };
    const cols = fit(w), rows = Math.max(2, fit(h));
    return { cols, rows, cell, gw: Math.round(cols * cell), gh: Math.round(rows * cell) };
  };
  let frame = { left: 0, cell: 0 };
  /** Fits the canvas to the grid; true when it moved, so the field must measure again before the grid holds. */
  const trim = () => {
    const canvas = surface?.canvas;
    if (!canvas || !element.offsetWidth) return false;
    const { gw, gh, cell } = gridOf(element.offsetWidth, element.offsetHeight), left = Math.round((element.offsetWidth - gw) / 2);
    const box = [`${left}px`, `${element.offsetHeight - gh}px`, `${gw}px`, `${gh}px`];
    frame = { left, cell };
    let moved = false;
    (['left', 'top', 'width', 'height'] as const).forEach((key, i) => { if (canvas.style[key] !== box[i]) { canvas.style[key] = box[i]; moved = true; } });
    if (moved) surface?.field.resize();
    return moved;
  };
  const palette = (dark: boolean) => (dark ? TONE.dark : TONE.light);
  /** Emphasis tier: 0 = faded, 0.5 = rest, 1 = lit — ground-independent so theme switches update tones seamlessly. */
  const tier = (i: number, n: number) => (active === null ? (i === n - 1 ? 1 : 0.5) : i === active ? 1 : 0);
  const toneForTier = (e: number, dark: boolean) => {
    const p = palette(dark);
    if (e >= 0.5) return p.rest + (p.lit - p.rest) * ((e - 0.5) * 2);
    return p.faded + (p.rest - p.faded) * (e * 2);
  };
  const capForTier = (e: number) => (e >= 0.5 ? CAP_REST + (CAP_LIT - CAP_REST) * ((e - 0.5) * 2) : CAP_FADED + (CAP_REST - CAP_FADED) * (e * 2));
  const target = (i: number, list: readonly number[], cols: number, rows: number): Geo => {
    const { bar, gap, left } = barLayout(cols, list.length), max = state.current.max ?? Math.max(...list, 0) * 1.04;
    const v = max > 0 ? clamp(Math.max(0, list[i]) / max) * (rows - 1) : 0;
    const x0 = left + i * (bar + gap);
    return { x0, x1: x0 + bar, h: v > 0 ? Math.max(1, Math.round(v)) : 0 };
  };
  const stagger = (n: number) => state.current.stagger ?? (n <= 7 ? 45 : 12);
  const makeBar = (geo: Geo, fromZero: boolean, delay: number, xDelay = 0): BarState => ({
    x0: { x: geo.x0, v: 0, to: geo.x0 },
    x1: { x: geo.x1, v: 0, to: geo.x1 },
    h: { x: fromZero ? 0 : geo.h, v: 0, to: geo.h },
    delay,
    xDelay,
  });
  const ensureBars = (list: readonly number[], cols: number, rows: number, still: boolean) => {
    const n = list.length;
    if (!initialized || bars.length !== n) {
      const st = stagger(n), fromZero = !still && pendingGrow;
      bars = list.map((_, i) => makeBar(target(i, list, cols, rows), fromZero, fromZero ? i * st : 0));
      if (emph.length !== n) emph = list.map((_, i) => tier(i, n));
      initialized = true;
      return;
    }
    for (let i = 0; i < n; i++) {
      const to = target(i, list, cols, rows);
      bars[i].x0.to = to.x0;
      bars[i].x1.to = to.x1;
      bars[i].h.to = to.h;
    }
  };

  surface = mountSurface({
    host: element,
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    resolution: (w, h) => { const { cell } = gridOf(w, h); return [Math.max(2, Math.round(w / cell) * 2), Math.max(4, Math.round(h / cell) * 2)]; },
    onFail: () => { surface = null; },
    paint: ({ pen, width, height, now, still, dark }) => {
      const moved = trim(), cols = width / 2, rows = height / 2;
      const resized = grid.cols !== cols || grid.rows !== rows;
      grid = { cols, rows };
      const list = values(), n = list.length;
      const dtMs = then ? Math.min(48, Math.max(0, now - then)) : 16;
      const dt = dtMs / 1000;
      then = now;
      ensureBars(list, cols, rows, still);
      if (resized && !still) {
        for (let i = 0; i < n; i++) {
          const to = target(i, list, cols, rows);
          bars[i].x0.x = bars[i].x0.to = to.x0; bars[i].x0.v = 0;
          bars[i].x1.x = bars[i].x1.to = to.x1; bars[i].x1.v = 0;
        }
      }
      const pal = palette(dark);
      const tone = new Float32Array(cols * rows);
      const put = (c: number, r: number, t: number) => { const k = (rows - 1 - r) * cols + c; if (t > tone[k]) tone[k] = t; };
      for (let c = 0; c < cols; c++) put(c, 0, pal.base);
      // Paint each bar by cell coverage with a subtle vertical shading lift and a razor-crisp top-cap highlight.
      const draw = ({ x0, x1, h }: Geo, e: number) => {
        const clampedH = Math.min(rows - 1, Math.max(0, h));
        if (clampedH <= 0.01) return;
        const body = toneForTier(e, dark), capBoost = capForTier(e);
        const top = Math.min(rows - 2, Math.ceil(clampedH) - 1);
        const topFrac = clamp(clampedH - top);
        // Keep the top-cap crown prominent even on partial leading-edge coverage while rising.
        const capCov = clampedH < 0.35 ? clampedH / 0.35 : Math.min(1, Math.max(0.55, topFrac) ** 0.55);
        for (let c = Math.max(0, Math.floor(x0)); c < Math.min(cols, Math.ceil(x1)); c++) {
          const cx = clamp(Math.min(c + 1, x1) - Math.max(c, x0));
          for (let r = 0; r <= top; r++) {
            const cov = r === top ? capCov : clamp(clampedH - r);
            // Gentle vertical rise from 0.88x at the foot to 1.0x below the cap, with a crisp luminous crown on top.
            const vLift = top > 0 ? 0.88 + 0.12 * (r / top) : 1;
            const shoulder = r === top - 1 && e > 0.7 && top >= 2 ? 0.06 : 0;
            const cellTone = r === top ? Math.min(1, body + capBoost) : Math.min(0.96, body * vLift + shoulder);
            put(c, r + 1, cellTone * cx * cov);
          }
        }
      };
      const durScale = (560 / Math.max(140, state.current.duration)) ** 2;
      const kH = 310 * durScale, zH = 0.78, kX = 360 * durScale, zX = 0.9, kGhost = 380 * durScale;
      const elapsed = now - t0;
      let busy = false;
      if (still) {
        ghosts = [];
      } else {
        ghosts = ghosts.filter(g => {
          const m = stepBarSpring(g.h, dt, kGhost, 0.92, 0.02);
          if (g.h.x > 0.02) { draw({ x0: g.x0, x1: g.x1, h: g.h.x }, 0.35); busy = true; return m || g.h.x > 0.02; }
          return false;
        });
      }
      for (let i = 0; i < n; i++) {
        const b = bars[i], want = tier(i, n), e = emph[i] ?? want;
        if (still) {
          b.x0.x = b.x0.to; b.x0.v = 0; b.x1.x = b.x1.to; b.x1.v = 0; b.h.x = b.h.to; b.h.v = 0;
          emph[i] = want;
        } else {
          if (elapsed < b.xDelay) busy = true;
          else {
            busy = stepBarSpring(b.x0, dt, kX, zX, 0.015) || busy;
            busy = stepBarSpring(b.x1, dt, kX, zX, 0.015) || busy;
          }
          if (elapsed < b.delay) busy = true;
          else busy = stepBarSpring(b.h, dt, kH, zH, 0.015) || busy;
          emph[i] = e + (want - e) * (1 - Math.exp(-dtMs / 70));
          if (Math.abs(emph[i] - want) > 0.004) busy = true;
        }
        draw({ x0: b.x0.x, x1: b.x1.x, h: b.h.x }, emph[i]);
      }
      for (let k = 0; k < tone.length; k++) {
        if (tone[k] <= 0) continue;
        const v = Math.round(255 * tone[k]);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect((k % cols) * 2, Math.floor(k / cols) * 2, 2, 2);
      }
      // A still frame ends the loop, so the frame that trimmed the canvas asks for the one that fills it.
      if (moved && still) surface?.kick();
      if (still || !(busy || moved)) then = 0;
      return still ? false : (busy || moved);
    },
  });

  // Without the field the bars are plain blocks in the text colour, so the chart still reads.
  const styles = styleKeeper();
  const plain = surface ? null : document.createElement('div');
  const drawPlain = () => {
    if (!plain) return;
    const list = values(), n = list.length, max = state.current.max ?? Math.max(...list, 0) * 1.04;
    plain.replaceChildren(...list.map((v, i) => {
      const bar = document.createElement('div');
      const e = tier(i, n), opacity = 0.28 + 0.68 * e;
      bar.style.cssText = `flex:1 1 0;height:${max > 0 ? (clamp(v / max) * 100).toFixed(2) : 0}%;margin:0 ${n <= 7 ? 22 : 18}%;background:currentColor;opacity:${opacity.toFixed(3)}`;
      return bar;
    }));
  };
  if (plain) {
    if (getComputedStyle(element).position === 'static') styles.set(element, 'position', 'relative');
    plain.setAttribute('aria-hidden', 'true');
    plain.style.cssText = 'position:absolute;inset:0;display:flex;align-items:flex-end;pointer-events:none';
    element.appendChild(plain);
  }

  // A screen reader reads the numbers as a table; the bars themselves are decoration.
  const table = document.createElement('table');
  table.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0';
  const fill = () => {
    const fmt = state.current.format ?? ((v: number) => v.toLocaleString()), labels = state.current.labels ?? [];
    const body = document.createElement('tbody');
    values().forEach((v, i) => {
      const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
      // Row headers keep the page's weight: a hidden table should not add a bold weight to the page's type.
      th.setAttribute('scope', 'row'); th.style.cssText = 'font-weight:inherit'; th.textContent = labels[i] ?? String(i + 1); td.textContent = fmt(v);
      tr.appendChild(th); tr.appendChild(td); body.appendChild(tr);
    });
    table.replaceChildren(body);
  };
  fill();
  element.appendChild(table);
  const ownTab = !element.hasAttribute('tabindex'), ownRole = !element.hasAttribute('role');
  if (ownTab) element.tabIndex = 0;
  if (ownRole) element.setAttribute('role', 'group');

  const highlight = (index: number | null) => {
    const n = values().length;
    const next = index === null || !n ? null : Math.min(n - 1, Math.max(0, Math.round(index)));
    if (next === active) return;
    active = next;
    surface?.kick();
    drawPlain();
    state.current.onHover?.(active, active === null ? null : values()[active], active === null ? null : state.current.labels?.[active] ?? null);
  };
  const grow = () => {
    const list = values(), n = list.length, st = stagger(n);
    drawn = list; t0 = kitNow(state); pendingGrow = true; ghosts = [];
    if (grid.cols > 0) {
      bars = list.map((_, i) => makeBar(target(i, list, grid.cols, grid.rows), true, i * st));
      initialized = true;
    } else {
      bars = []; initialized = false;
    }
    emph = list.map((_, i) => tier(i, n));
    surface?.kick(); drawPlain();
  };
  /** Smooth staggered spring morph from current bars to `next`: matched bars glide & spring heights preserving velocity, new bars rise staggered, dropped bars sink cleanly. */
  const morph = (prev: readonly number[], prevLabels: readonly string[] | undefined) => {
    const list = values(), labels = state.current.labels, now = kitNow(state), still = !!surface?.still(), n = list.length;
    if (!grid.cols || still) {
      drawn = list; t0 = now; ghosts = []; pendingGrow = !still;
      bars = []; initialized = false;
      emph = list.map((_, i) => tier(i, n));
      surface?.kick(); drawPlain();
      return;
    }
    const before = new Map<string, number>(), key = (i: number, len: number, names?: readonly string[]) => (labels && prevLabels ? names?.[i] ?? `#${i}` : `#${len - 1 - i}`);
    prev.forEach((_, i) => before.set(key(i, prev.length, prevLabels), i));
    const used = new Set<number>(), oldBars = bars, oldEmph = emph;
    const stepDelay = n > 1 ? Math.min(28, stagger(n) * 0.62, 130 / (n - 1)) : 0;
    let wave = 0;
    bars = list.map((_, i) => {
      const to = target(i, list, grid.cols, grid.rows);
      const j = before.get(key(i, n, labels));
      const d = wave++ * stepDelay;
      if (j !== undefined && oldBars[j]) {
        used.add(j);
        const old = oldBars[j];
        return {
          x0: { x: old.x0.x, v: old.x0.v, to: to.x0 },
          x1: { x: old.x1.x, v: old.x1.v, to: to.x1 },
          h: { x: old.h.x, v: old.h.v, to: to.h },
          delay: Math.abs(old.h.x - to.h) > 0.01 ? d : 0,
          xDelay: d * 0.3,
        };
      }
      return makeBar(to, true, d, 0);
    });
    emph = list.map((_, i) => {
      const j = before.get(key(i, n, labels));
      return j !== undefined ? (oldEmph[j] ?? 0.5) : 0.5;
    });
    const dropped = oldBars.filter((_, j) => !used.has(j) && oldBars[j].h.x > 0.02).map(b => ({
      x0: b.x0.x, x1: b.x1.x, h: { x: b.h.x, v: b.h.v, to: 0 },
    }));
    ghosts = [...ghosts, ...dropped];
    initialized = true; pendingGrow = false;
    drawn = list; t0 = now;
    surface?.kick(); drawPlain();
  };
  drawPlain();
  const onMove = (event: PointerEvent) => {
    const b = element.getBoundingClientRect(), n = values().length;
    if (!b.width) return;
    const x = (event.clientX - b.left) / b.width, y = event.clientY - b.top;
    if (x < 0 || x > 1 || y < 0 || y > b.height) { highlight(null); return; }
    if (!grid.cols) { highlight(barAt(x, n)); return; }
    // The nearest bar by its centre, so the gaps and the margins scrub too.
    const { bar, gap, left } = barLayout(grid.cols, n);
    highlight(Math.round(((event.clientX - b.left - frame.left) / frame.cell - left - bar / 2) / Math.max(1, bar + gap)));
  };
  const onLeave = () => highlight(null);
  const onKey = (event: KeyboardEvent) => {
    const n = values().length;
    const next = event.key === 'ArrowRight' ? (active === null ? 0 : Math.min(n - 1, active + 1))
      : event.key === 'ArrowLeft' ? (active === null ? n - 1 : Math.max(0, active - 1))
        : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : event.key === 'Escape' ? null : undefined;
    if (next === undefined || !n) return;
    event.preventDefault();
    highlight(next);
  };
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerdown', onMove);
  element.addEventListener('pointerleave', onLeave);
  element.addEventListener('pointercancel', onLeave);
  element.addEventListener('keydown', onKey);
  element.addEventListener('blur', onLeave);
  // The bars grow the first time the chart comes into view, not off screen where nobody sees them.
  const view = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting && !seen) { seen = true; if (state.current.intro !== false) grow(); }
  }, { threshold: 0.4 }) : null;
  view?.observe(element);

  let shownLabels = state.current.labels;
  return handle(() => surface, state, next => {
    fill();
    if (next.values !== drawn) { morph(drawn, shownLabels); shownLabels = next.labels; }
    surface?.refresh();
  }, {
    set(next: readonly number[], labels?: readonly string[]) {
      const prev = drawn, prevLabels = shownLabels;
      state.current = { ...state.current, values: [...next], ...(labels ? { labels: [...labels] } : {}) };
      shownLabels = state.current.labels;
      if (active !== null && active >= next.length) highlight(null);
      fill();
      morph(prev, prevLabels);
    },
    highlight,
    get active() { return active; },
    get values() { return values(); },
  }, () => {
    view?.disconnect();
    table.remove();
    plain?.remove();
    styles.restore();
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerdown', onMove);
    element.removeEventListener('pointerleave', onLeave);
    element.removeEventListener('pointercancel', onLeave);
    element.removeEventListener('keydown', onKey);
    element.removeEventListener('blur', onLeave);
    if (ownTab) element.removeAttribute('tabindex');
    if (ownRole) element.removeAttribute('role');
  });
}

export const BLOCK_CHART_DEFAULTS = DEFAULTS;
