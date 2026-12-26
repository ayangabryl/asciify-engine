/**
 * Zero-dependency curved radial country / location dial for `globe()`.
 *
 * Fans labels cleanly along a concentric arc above the globe (`placement: 'arc'`, ideal for
 * `layout: 'dome'`) or along its right flank (`placement: 'side'`, ideal for `layout: 'full'`).
 * Supports mouse wheel / trackpad inertia, pointer drag along the arc, click-to-select,
 * arrow keys, and type-to-jump prefix search.
 */

import { clamp, styleKeeper } from './core';
import { GLOBE_COUNTRIES, type GlobeCountry } from './globe-atlas';

export interface GlobeDialItem {
  /** Unique identifier (e.g. ISO alpha-2 country code `'US'` or hub id `'sfo'`). */
  code: string;
  /** Display label rendered on the curved dial. */
  name: string;
  lat: number;
  lon: number;
  /** Optional accent colour override when this item is selected. */
  color?: string;
}

export interface GlobeDialOptions {
  /** Custom dial items; defaults to all 200 built-in A–Z `GLOBE_COUNTRIES`. */
  items?: readonly GlobeDialItem[];
  /** `'arc'` curves over the top rim (default in `dome` layout); `'side'` fans along the right rim. */
  placement?: 'arc' | 'side';
  /** Allow mouse wheel / trackpad scrolling to spin the dial. Default true. */
  wheel?: boolean;
  /** Allow arrow keys & type-to-jump prefix search when focused. Default true. */
  keyboard?: boolean;
  /** Number of pooled visible labels fanned around the active item. Default 13. */
  visibleCount?: number;
}

export interface GlobeDialGeometry {
  cx: number;
  cy: number;
  R: number;
  w: number;
  h: number;
  layout: 'full' | 'dome';
}

export interface GlobeDialCallbacks {
  /** Called continuously while the dial turns so the globe tracks smoothly in real time. */
  onPreview: (item: GlobeDialItem, velocity: number) => void;
  /** Called once the dial settles on an item (triggers pin drop, country flood & ripple). */
  onSettle: (item: GlobeDialItem) => void;
  /** Reads whether reduced motion is active. */
  isReduced: () => boolean;
  /** Reads the current resolved accent colour (for active bracket tint if desired). */
  accentColor: () => string;
  /** Reads whether the host sits on a dark surface. */
  isDark: () => boolean;
}

export interface GlobeDialController {
  /** Re-positions all pooled labels to hug the globe rim at the current viewport geometry. */
  layout(geom: GlobeDialGeometry): void;
  /** Smoothly spins (or snaps) the dial to an item by `code` or `name` without re-triggering settle loop. */
  select(codeOrName: string | null, opts?: { silent?: boolean; immediate?: boolean }): void;
  /** Updates options live (e.g. placement or custom items). */
  update(opts: GlobeDialOptions): void;
  /** Steps spring physics; returns true while animation is still active. */
  step(dt: number, now: number): boolean;
  /** Returns the currently active item. */
  readonly active: GlobeDialItem | null;
  /** Removes DOM nodes and all event listeners cleanly. */
  destroy(): void;
}

const DEFAULT_ITEMS: readonly GlobeDialItem[] = GLOBE_COUNTRIES.map((c: GlobeCountry) => ({
  code: c.code,
  name: c.name,
  lat: c.lat,
  lon: c.lon,
}));

const mod = (n: number, m: number) => ((n % m) + m) % m;
const shortestDelta = (from: number, to: number, count: number) => {
  if (count <= 1) return 0;
  let d = mod(to - from, count);
  if (d > count / 2) d -= count;
  return d;
};

let dialStyleRefCount = 0;
let dialStyleEl: HTMLStyleElement | null = null;

function retainDialStyle() {
  if (typeof document === 'undefined') return;
  dialStyleRefCount++;
  if (dialStyleEl) return;
  const el = document.createElement('style');
  el.dataset.asciifyGlobeDial = '';
  el.textContent = `
.af-gdial{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3;user-select:none;-webkit-user-select:none;font-family:var(--sans,ui-sans-serif,system-ui,-apple-system,sans-serif)}
.af-gdial:focus-visible{outline:none}
.af-gdial-ring{position:absolute;inset:0;pointer-events:none}
.af-gdial-item{position:absolute;top:0;left:0;margin:0;padding:3px 6px;border:0;background:none;font:400 12.5px/1.1 var(--sans,ui-sans-serif,system-ui,-apple-system,sans-serif);letter-spacing:-0.005em;white-space:nowrap;cursor:pointer;pointer-events:auto;will-change:transform,opacity;color:var(--af-gdial-ink,#ece8df);transition:color 160ms ease-out;transform-origin:50% 50%}
.af-gdial-item[data-active="true"]{color:var(--af-gdial-active,#f6f4ef);font-weight:500}
.af-gdial-item:focus-visible{outline:2px solid var(--af-gdial-accent,#e45a22);outline-offset:2px;border-radius:4px}
.af-gdial-brackets{position:absolute;top:0;left:0;display:inline-flex;align-items:center;justify-content:space-between;pointer-events:none;color:var(--af-gdial-bracket,rgba(255,255,255,0.42));font:300 13.5px/1 ui-monospace,"SF Mono",Menlo,monospace;transition:opacity 180ms ease-out,width 220ms cubic-bezier(.16,1,.3,1);will-change:transform,opacity,width}
.af-gdial-brackets[data-settled="false"]{opacity:0.16}
.af-gdial-brackets[data-settled="true"]{opacity:0.82}
.af-gdial-search{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);padding:3px 10px;border-radius:999px;background:rgba(16,16,18,0.84);border:1px solid rgba(255,255,255,0.14);color:#f2f0ea;font:500 12px/1.3 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:0.04em;opacity:0;pointer-events:none;transition:opacity 160ms ease-out}
.af-gdial-search[data-show="true"]{opacity:1}
@media (max-width:520px){.af-gdial-item{font-size:11.5px;padding:2px 5px}}
`;
  (document.head ?? document.documentElement)?.appendChild(el);
  dialStyleEl = el;
}

function releaseDialStyle() {
  dialStyleRefCount = Math.max(0, dialStyleRefCount - 1);
  if (dialStyleRefCount === 0 && dialStyleEl) {
    dialStyleEl.remove();
    dialStyleEl = null;
  }
}

export function createGlobeDial(
  host: HTMLElement,
  initial: GlobeDialOptions,
  cb: GlobeDialCallbacks,
  kick: () => void,
): GlobeDialController {
  let opts: GlobeDialOptions = { ...initial };
  let items: readonly GlobeDialItem[] = opts.items && opts.items.length > 0 ? opts.items : DEFAULT_ITEMS;
  let poolSize = Math.max(5, Math.min(25, opts.visibleCount ?? 13));
  if (poolSize % 2 === 0) poolSize += 1;

  // Continuous index position (in item units), velocity (items/sec), and snap target
  let pos = 0;
  let vel = 0;
  let targetPos: number | null = null;
  let lastPreviewIdx = -1;
  let settledIdx = -1;
  let settled = false;
  let lastMoveAt = 0;
  let pendingSettle = false;
  let silentTarget = false;

  // Type-to-jump search buffer
  let searchBuf = '';
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  let geom: GlobeDialGeometry = { cx: 200, cy: 200, R: 160, w: 400, h: 400, layout: 'dome' };

  retainDialStyle();
  const styles = styleKeeper();
  const root = document.createElement('div');
  root.className = 'af-gdial';
  root.setAttribute('role', 'listbox');
  root.setAttribute('aria-label', 'Select location on globe');
  root.tabIndex = opts.keyboard === false ? -1 : 0;

  const ring = document.createElement('div');
  ring.className = 'af-gdial-ring';
  root.appendChild(ring);

  const brackets = document.createElement('div');
  brackets.className = 'af-gdial-brackets';
  brackets.setAttribute('aria-hidden', 'true');
  brackets.dataset.settled = 'false';
  const bLeft = document.createElement('span');
  bLeft.textContent = '[';
  const bRight = document.createElement('span');
  bRight.textContent = ']';
  brackets.appendChild(bLeft);
  brackets.appendChild(bRight);
  root.appendChild(brackets);

  const searchPill = document.createElement('span');
  searchPill.className = 'af-gdial-search';
  searchPill.setAttribute('aria-live', 'polite');
  searchPill.dataset.show = 'false';
  root.appendChild(searchPill);

  const pool: HTMLButtonElement[] = [];
  const slotToItemIdx: number[] = [];

  const buildPool = () => {
    while (pool.length > 0) pool.pop()?.remove();
    slotToItemIdx.length = 0;
    const count = Math.min(poolSize, Math.max(1, items.length));
    for (let i = 0; i < count; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'af-gdial-item';
      btn.setAttribute('role', 'option');
      btn.tabIndex = -1;
      const slot = i;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = slotToItemIdx[slot];
        if (idx === undefined || idx < 0 || idx >= items.length) return;
        spinToIndex(idx, false);
      });
      ring.appendChild(btn);
      pool.push(btn);
      slotToItemIdx.push(-1);
    }
  };
  buildPool();
  host.appendChild(root);

  const placement = (): 'arc' | 'side' => opts.placement ?? (geom.layout === 'dome' ? 'arc' : 'arc');

  const spinToIndex = (idx: number, silent: boolean, immediate = false) => {
    if (!items.length) return;
    const clampedIdx = mod(idx, items.length);
    const delta = shortestDelta(pos, clampedIdx, items.length);
    silentTarget = silent;
    if (immediate || cb.isReduced()) {
      pos = clampedIdx;
      vel = 0;
      targetPos = null;
      lastPreviewIdx = clampedIdx;
      settledIdx = clampedIdx;
      settled = true;
      pendingSettle = false;
      renderPositions();
      if (!silent) cb.onSettle(items[clampedIdx]);
      kick();
      return;
    }
    targetPos = pos + delta;
    vel = 0;
    settled = false;
    pendingSettle = true;
    lastMoveAt = performance.now();
    kick();
  };

  // Mouse wheel / trackpad spins the dial smoothly with velocity inertia
  const onWheel = (e: WheelEvent) => {
    if (opts.wheel === false || !items.length) return;
    const primary = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(primary) < 0.5) return;
    e.preventDefault();
    const step = clamp(primary * 0.0085, -3.5, 3.5);
    pos = mod(pos + step, items.length);
    vel = clamp(vel * 0.45 + step * 18, -32, 32);
    targetPos = null;
    settled = false;
    pendingSettle = true;
    silentTarget = false;
    lastMoveAt = performance.now();
    const nearest = mod(Math.round(pos), items.length);
    if (nearest !== lastPreviewIdx) {
      lastPreviewIdx = nearest;
      cb.onPreview(items[nearest], Math.abs(vel));
    }
    renderPositions();
    kick();
  };

  // Keyboard navigation + type-to-jump search
  const onKeyDown = (e: KeyboardEvent) => {
    if (opts.keyboard === false || !items.length) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      spinToIndex(Math.round(pos) + 1, false);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      spinToIndex(Math.round(pos) - 1, false);
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      spinToIndex(0, false);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      spinToIndex(items.length - 1, false);
      return;
    }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && /[a-z0-9 ]/i.test(e.key)) {
      e.preventDefault();
      searchBuf = (searchBuf + e.key).trimStart().slice(0, 24);
      searchPill.textContent = searchBuf;
      searchPill.dataset.show = 'true';
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchBuf = '';
        searchPill.dataset.show = 'false';
      }, 1100);
      const q = searchBuf.toLowerCase();
      const match =
        items.findIndex((it) => it.name.toLowerCase().startsWith(q)) !== -1
          ? items.findIndex((it) => it.name.toLowerCase().startsWith(q))
          : items.findIndex((it) => it.code.toLowerCase() === q || it.name.toLowerCase().includes(q));
      if (match >= 0) {
        spinToIndex(match, false);
      }
    }
  };

  host.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('keydown', onKeyDown);

  const renderPositions = () => {
    if (!items.length || !pool.length) return;
    const dark = cb.isDark();
    root.style.setProperty('--af-gdial-ink', dark ? '#ece8df' : '#18181b');
    root.style.setProperty('--af-gdial-active', dark ? '#f6f4ef' : '#0f1012');
    root.style.setProperty('--af-gdial-bracket', dark ? 'rgba(246,244,239,0.48)' : 'rgba(20,20,24,0.44)');
    root.style.setProperty('--af-gdial-accent', cb.accentColor());

    const mode = placement();
    const half = Math.floor(pool.length / 2);
    const centerIndex = Math.round(pos);
    const frac = pos - centerIndex;
    const isNarrow = geom.w < 540;

    // Arc radius hugs the globe's upper rim closely with architectural precision
    const arcMargin = isNarrow ? 16 : 22;
    const dialR = geom.R + arcMargin;
    const labelGap = isNarrow ? 16 : 24;

    // Measure or estimate each slot's CSS width so long names (e.g. "Saint Vincent and the Grenadines") NEVER overlap neighbors!
    const widths: number[] = new Array(pool.length);
    for (let slot = 0; slot < pool.length; slot++) {
      const rel = slot - half;
      const itemIdx = mod(centerIndex + rel, items.length);
      const item = items[itemIdx];
      const btn = pool[slot];
      slotToItemIdx[slot] = itemIdx;
      if (btn.textContent !== item.name) btn.textContent = item.name;
      widths[slot] = Math.max(36, btn.offsetWidth || item.name.length * (isNarrow ? 6.4 : 7.0) + 12);
    }

    // Build proportional cumulative angles outward from the center slot, shifted smoothly by `frac`
    const angles: number[] = new Array(pool.length).fill(0);
    const stepBetween = (a: number, b: number) =>
      mode === 'arc'
        ? (widths[a] * 0.5 + widths[b] * 0.5 + labelGap) / Math.max(160, dialR)
        : clamp(26 / Math.max(120, dialR), 0.082, 0.21);

    const centerStep = half + 1 < pool.length ? stepBetween(half, half + 1) : 0.16;
    angles[half] = -frac * centerStep;
    for (let s = half + 1; s < pool.length; s++) {
      angles[s] = angles[s - 1] + stepBetween(s - 1, s);
    }
    for (let s = half - 1; s >= 0; s--) {
      angles[s] = angles[s + 1] - stepBetween(s, s + 1);
    }

    let activeBtnWidth = widths[half] ?? 96;
    let activeX = geom.cx;
    let activeY = Math.max(20, geom.cy - dialR);

    for (let slot = 0; slot < pool.length; slot++) {
      const rel = slot - half;
      const offset = rel - frac;
      const absOff = Math.abs(offset);
      const btn = pool[slot];
      const angle = angles[slot];
      const isCenter = absOff < 0.45;
      btn.dataset.active = isCenter ? 'true' : 'false';
      btn.setAttribute('aria-selected', isCenter ? 'true' : 'false');

      // Gentle optical falloff: 0.88 active -> 0.42 -> 0.21 -> 0.09 -> 0.03 -> 0
      const stepFade = absOff >= 4.4 ? 0 : 0.88 * Math.pow(0.478, absOff);

      if (mode === 'arc') {
        const maxAngle = 1.04;
        const norm = Math.abs(angle) / maxAngle;
        const opacity = norm >= 1 ? 0 : stepFade * (1 - Math.pow(norm, 2.4));
        const x = geom.cx + Math.sin(angle) * dialR;
        const y = geom.cy - Math.cos(angle) * dialR;
        const deg = (angle * 180) / Math.PI;
        btn.style.opacity = opacity.toFixed(3);
        btn.style.pointerEvents = opacity > 0.12 ? 'auto' : 'none';
        btn.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) rotate(${deg.toFixed(2)}deg)`;
        if (isCenter) {
          activeX = geom.cx;
          activeY = geom.cy - dialR;
          activeBtnWidth = widths[slot];
        }
      } else {
        const maxAngle = 0.86;
        const norm = Math.abs(angle) / maxAngle;
        const opacity = norm >= 1 ? 0 : stepFade * (1 - Math.pow(norm, 2.2));
        const x = geom.cx + Math.cos(angle) * dialR;
        const y = geom.cy + Math.sin(angle) * dialR;
        const deg = (angle * 180) / Math.PI;
        btn.style.opacity = opacity.toFixed(3);
        btn.style.pointerEvents = opacity > 0.12 ? 'auto' : 'none';
        btn.style.transformOrigin = '0% 50%';
        btn.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(0,-50%) rotate(${deg.toFixed(2)}deg)`;
        if (isCenter) {
          activeX = geom.cx + dialR - 10;
          activeY = geom.cy;
          activeBtnWidth = widths[slot];
        }
      }
    }

    // Position the ultra-thin [ Country ] bracket frame tightly around the active label
    const bw = Math.round(activeBtnWidth + (settled ? 10 : 18));
    brackets.dataset.settled = settled ? 'true' : 'false';
    brackets.style.width = `${bw}px`;
    if (mode === 'arc') {
      brackets.style.transform = `translate3d(${activeX.toFixed(1)}px,${activeY.toFixed(1)}px,0) translate(-50%,-50%)`;
    } else {
      brackets.style.transform = `translate3d(${(activeX + bw * 0.5).toFixed(1)}px,${activeY.toFixed(1)}px,0) translate(-50%,-50%)`;
    }
  };

  return {
    layout(nextGeom) {
      geom = nextGeom;
      renderPositions();
    },
    select(codeOrName, selectOpts) {
      if (!codeOrName || !items.length) return;
      const q = codeOrName.trim().toLowerCase();
      const idx = items.findIndex((it) => it.code.toLowerCase() === q || it.name.toLowerCase() === q);
      if (idx >= 0) {
        spinToIndex(idx, selectOpts?.silent ?? false, selectOpts?.immediate ?? false);
      }
    },
    update(next) {
      opts = { ...opts, ...next };
      const nextItems = opts.items && opts.items.length > 0 ? opts.items : DEFAULT_ITEMS;
      const nextPoolSize = Math.max(5, Math.min(25, opts.visibleCount ?? 13));
      const adjustedPool = nextPoolSize % 2 === 0 ? nextPoolSize + 1 : nextPoolSize;
      if (nextItems !== items || adjustedPool !== poolSize) {
        items = nextItems;
        poolSize = adjustedPool;
        pos = items.length ? mod(pos, items.length) : 0;
        buildPool();
      }
      root.tabIndex = opts.keyboard === false ? -1 : 0;
      renderPositions();
    },
    step(dt, now) {
      if (!items.length) return false;
      let moving = false;

      if (targetPos !== null) {
        // Critically damped spring toward clicked/searched item
        const diff = targetPos - pos;
        const stiffness = 62;
        const damping = 13.5;
        vel += (diff * stiffness - vel * damping) * dt;
        pos += vel * dt;
        if (Math.abs(diff) < 0.008 && Math.abs(vel) < 0.08) {
          pos = mod(Math.round(targetPos), items.length);
          targetPos = null;
          vel = 0;
        } else {
          moving = true;
        }
      } else if (Math.abs(vel) > 0.05) {
        // Free-spin momentum decay from wheel scroll
        pos = mod(pos + vel * dt, items.length);
        vel *= Math.exp(-dt * 5.2);
        moving = true;
        if (Math.abs(vel) <= 0.65) {
          // Snap cleanly onto the nearest country once momentum softens
          targetPos = Math.round(pos);
        }
      } else if (!settled) {
        // Gently pull fractional wheel offset to nearest integer
        const nearest = Math.round(pos);
        const diff = nearest - pos;
        if (Math.abs(diff) > 0.004) {
          pos += diff * Math.min(1, dt * 16);
          moving = true;
        } else {
          pos = mod(nearest, items.length);
        }
      }

      const nearestIdx = mod(Math.round(pos), items.length);
      if (nearestIdx !== lastPreviewIdx) {
        lastPreviewIdx = nearestIdx;
        cb.onPreview(items[nearestIdx], Math.abs(vel));
      }

      if (!moving && pendingSettle && now - lastMoveAt > 110) {
        settled = true;
        pendingSettle = false;
        settledIdx = nearestIdx;
        renderPositions();
        if (!silentTarget) {
          cb.onSettle(items[nearestIdx]);
        }
        silentTarget = false;
        return false;
      }

      if (moving || pendingSettle) {
        renderPositions();
        return true;
      }
      return false;
    },
    get active() {
      if (!items.length) return null;
      return items[mod(settledIdx >= 0 ? settledIdx : Math.round(pos), items.length)] ?? null;
    },
    destroy() {
      if (searchTimer) clearTimeout(searchTimer);
      host.removeEventListener('wheel', onWheel);
      root.removeEventListener('keydown', onKeyDown);
      root.remove();
      styles.restore();
      releaseDialStyle();
    },
  };
}
