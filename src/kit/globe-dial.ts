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
  /** Called immediately when the user selects a specific destination (click, arrow key, or type-to-jump) so the globe can glide straight to the final destination without whipping past intermediate alphabetical countries. */
  onTarget?: (item: GlobeDialItem) => void;
  /** Called continuously while slow-scrubbing the dial so the globe tracks smoothly in real time. */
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
const clockNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const eventTime = (e: Event) =>
  typeof e.timeStamp === 'number' && e.timeStamp > 0 ? e.timeStamp : clockNow();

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
.af-gdial-hit{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.af-gdial-hit-arc{fill:none;stroke:#000;stroke-opacity:0;stroke-linecap:round;pointer-events:stroke;cursor:grab;touch-action:none}
.af-gdial-ring{position:absolute;inset:0;pointer-events:none}
.af-gdial-item{position:absolute;top:0;left:0;margin:0;padding:3px 6px;border:0;background:none;font:400 12.5px/1.1 var(--sans,ui-sans-serif,system-ui,-apple-system,sans-serif);letter-spacing:-0.005em;white-space:nowrap;cursor:pointer;pointer-events:auto;touch-action:none;will-change:transform,opacity;color:var(--af-gdial-ink,#ece8df);transition:color 140ms cubic-bezier(0.16,1,0.3,1);transform-origin:50% 50%}
.af-gdial[data-mode="side"] .af-gdial-item{transform-origin:0% 50%}
.af-gdial[data-dragging="true"] .af-gdial-hit-arc,.af-gdial[data-dragging="true"] .af-gdial-item{cursor:grabbing}
.af-gdial-item[data-active="true"]{color:var(--af-gdial-active,#f6f4ef);font-weight:500}
.af-gdial-item:focus-visible{outline:2px solid var(--af-gdial-accent,#e45a22);outline-offset:2px;border-radius:4px}
.af-gdial-brackets{position:absolute;top:0;left:0;display:inline-flex;align-items:center;justify-content:space-between;pointer-events:none;color:var(--af-gdial-bracket,rgba(255,255,255,0.42));font:300 13.5px/1 ui-monospace,"SF Mono",Menlo,monospace;transition:width 140ms cubic-bezier(0.16,1,0.3,1),opacity 140ms cubic-bezier(0.16,1,0.3,1),transform 140ms cubic-bezier(0.16,1,0.3,1);will-change:transform,opacity,width}
.af-gdial-brackets[data-settled="false"]{opacity:0.16}
.af-gdial-brackets[data-settled="true"]{opacity:0.82}
.af-gdial-search{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);padding:3px 10px;border-radius:999px;background:rgba(16,16,18,0.84);border:1px solid rgba(255,255,255,0.14);color:#f2f0ea;font:500 12px/1.3 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:0.04em;opacity:0;pointer-events:none;transition:opacity 140ms cubic-bezier(0.16,1,0.3,1)}
.af-gdial-search[data-show="true"]{opacity:1}
.af-gdial[data-reduced="true"] .af-gdial-item,.af-gdial[data-reduced="true"] .af-gdial-brackets,.af-gdial[data-reduced="true"] .af-gdial-search{transition-duration:0ms!important}
@media (prefers-reduced-motion:reduce){.af-gdial-item,.af-gdial-brackets,.af-gdial-search{transition-duration:0ms!important}}
@media (max-width:540px){.af-gdial-item{font-size:11.5px;padding:2px 5px}}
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
  let idleSinceMove = 0;
  let pendingSettle = false;
  let silentTarget = false;
  let targetingExplicit = false;

  // Layout-read cache & style-write deduplication
  const widthCache = new Map<string, number>();
  let lastAvgStepAngle = 0.18;
  let hasLayout = false;
  let lastDark: boolean | null = null;
  let lastAccent = '';
  let lastReduced: boolean | null = null;
  let lastMode: 'arc' | 'side' | '' = '';
  let lastBracketW = -1;
  let lastBracketTransform = '';

  // Direct 1:1 pointer drag state along the curved dial rim
  let dragActive = false;
  let dragEngaged = false;
  let dragPointerId: number | null = null;
  let dragStartItemIdx = -1;
  let dragDownX = 0;
  let dragDownY = 0;
  let dragPrevX = 0;
  let dragPrevY = 0;
  let dragPrevAngle = 0;
  let dragTravel = 0;
  let dragVel = 0;
  let dragLastMoveAt = 0;
  let dragHostRect = { left: 0, top: 0, width: 400, height: 400 };
  let suppressClickUntil = -1;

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

  // Thin curved drag hit-zone along the rim (strictly outside the globe body so sphere drag/clicks stay untouched)
  let hitPath: SVGPathElement | null = null;
  if (typeof document.createElementNS === 'function') {
    const svgNS = 'http://www.w3.org/2000/svg';
    const hitSvg = document.createElementNS(svgNS, 'svg');
    hitSvg.setAttribute('class', 'af-gdial-hit');
    hitSvg.setAttribute('aria-hidden', 'true');
    hitPath = document.createElementNS(svgNS, 'path');
    hitPath.setAttribute('class', 'af-gdial-hit-arc');
    hitPath.setAttribute('data-gdial-hit', 'true');
    hitSvg.appendChild(hitPath);
    root.appendChild(hitSvg);
  }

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
      btn.dataset.gdialSlot = String(i);
      const slot = i;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (clockNow() < suppressClickUntil) {
          suppressClickUntil = -1;
          return;
        }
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

  const syncThemeVars = () => {
    const dark = cb.isDark();
    const accent = cb.accentColor();
    const reduced = cb.isReduced();
    if (dark !== lastDark) {
      lastDark = dark;
      root.style.setProperty('--af-gdial-ink', dark ? '#ece8df' : '#18181b');
      root.style.setProperty('--af-gdial-active', dark ? '#f6f4ef' : '#0f1012');
      root.style.setProperty('--af-gdial-bracket', dark ? 'rgba(246,244,239,0.48)' : 'rgba(20,20,24,0.44)');
    }
    if (accent !== lastAccent) {
      lastAccent = accent;
      root.style.setProperty('--af-gdial-accent', accent);
    }
    if (reduced !== lastReduced) {
      lastReduced = reduced;
      root.dataset.reduced = reduced ? 'true' : 'false';
    }
  };

  const updateHitArc = () => {
    if (!hitPath || geom.R <= 0) return;
    const mode = placement();
    const isNarrow = geom.w < 540;
    const arcMargin = isNarrow ? 16 : 22;
    const dialR = geom.R + arcMargin;
    if (mode === 'arc') {
      const span = 1.06;
      const sinS = Math.sin(span);
      const cosS = Math.cos(span);
      const x0 = geom.cx - sinS * dialR;
      const y0 = geom.cy - cosS * dialR;
      const x1 = geom.cx + sinS * dialR;
      const y1 = geom.cy - cosS * dialR;
      const strokeW = isNarrow ? 34 : 42;
      hitPath.setAttribute(
        'd',
        `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${dialR.toFixed(1)} ${dialR.toFixed(1)} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      );
      hitPath.setAttribute('stroke-width', String(strokeW));
    } else {
      const span = 0.88;
      const sideHitR = dialR + 42;
      const cosS = Math.cos(span);
      const sinS = Math.sin(span);
      const x0 = geom.cx + cosS * sideHitR;
      const y0 = geom.cy - sinS * sideHitR;
      const x1 = geom.cx + cosS * sideHitR;
      const y1 = geom.cy + sinS * sideHitR;
      hitPath.setAttribute(
        'd',
        `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${sideHitR.toFixed(1)} ${sideHitR.toFixed(1)} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      );
      hitPath.setAttribute('stroke-width', '88');
    }
  };

  const spinToIndex = (idx: number, silent: boolean, immediate = false) => {
    if (!items.length) return;
    const clampedIdx = mod(idx, items.length);
    const delta = shortestDelta(pos, clampedIdx, items.length);
    dragActive = false;
    dragEngaged = false;
    dragPointerId = null;
    delete root.dataset.dragging;

    if (immediate || cb.isReduced()) {
      pos = clampedIdx;
      vel = 0;
      targetPos = null;
      silentTarget = false;
      targetingExplicit = false;
      lastPreviewIdx = clampedIdx;
      settledIdx = clampedIdx;
      settled = true;
      pendingSettle = false;
      idleSinceMove = 0;
      renderPositions();
      if (!silent) cb.onSettle(items[clampedIdx]);
      kick();
      return;
    }

    silentTarget = silent;
    targetingExplicit = !silent;
    targetPos = pos + delta;
    if (Math.abs(delta) < 0.001) {
      vel = 0;
    } else if (vel * delta < 0) {
      vel = clamp(vel * 0.2, -4, 4);
    } else {
      vel = clamp(vel, -14, 14);
    }
    settled = false;
    pendingSettle = true;
    idleSinceMove = 0;
    if (!silent) {
      // Notify globe immediately of the final destination so it glides straight there without intermediate stops
      cb.onTarget?.(items[clampedIdx]);
    }
    kick();
  };

  const findSlotFromTarget = (target: EventTarget | null): number => {
    let n = target as Element | null;
    while (n && n !== root) {
      const slotAttr = (n as HTMLElement).dataset?.gdialSlot ?? n.getAttribute?.('data-gdial-slot');
      if (slotAttr !== undefined && slotAttr !== null && slotAttr !== '') {
        const parsed = Number(slotAttr);
        return Number.isInteger(parsed) ? parsed : -1;
      }
      n = n.parentElement;
    }
    return -1;
  };

  const isRimHitTarget = (target: EventTarget | null): boolean => {
    if (!target) return false;
    if (hitPath && target === hitPath) return true;
    let n = target as Element | null;
    while (n && n !== root) {
      if ((n as HTMLElement).dataset?.gdialHit === 'true' || n.getAttribute?.('data-gdial-hit') === 'true') {
        return true;
      }
      n = n.parentElement;
    }
    return false;
  };

  // Direct 1:1 pointer drag along the curved dial arc + crisp click on dial items
  const onPointerDown = (e: PointerEvent) => {
    if ((e.button !== undefined && e.button !== 0) || !items.length) return;
    const slot = findSlotFromTarget(e.target);
    const onRim = slot >= 0 || isRimHitTarget(e.target);
    if (!onRim) return;

    // Prevent globe.ts from stealing dial clicks or dial drags via host pointer capture
    e.stopPropagation();

    dragActive = true;
    dragEngaged = false;
    dragPointerId = e.pointerId ?? 1;
    dragStartItemIdx = slot >= 0 ? (slotToItemIdx[slot] ?? -1) : -1;
    dragDownX = dragPrevX = e.clientX ?? 0;
    dragDownY = dragPrevY = e.clientY ?? 0;
    dragTravel = 0;
    dragVel = 0;
    dragLastMoveAt = eventTime(e);

    const rect = host.getBoundingClientRect();
    dragHostRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    dragPrevAngle = Math.atan2(dragDownX - dragHostRect.left - geom.cx, geom.cy - (dragDownY - dragHostRect.top));

    // Catch any active spin immediately under the finger
    vel = 0;
    targetPos = null;
    targetingExplicit = false;
    silentTarget = false;
    idleSinceMove = 0;

    try {
      try {
        root.setPointerCapture?.(dragPointerId);
      } catch {
        // Ignore synthetic / non-active pointer capture errors
      }
    } catch {
      // Ignore synthetic/unsupported capture environments
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragActive || !items.length) return;
    if (dragPointerId !== null && e.pointerId !== undefined && e.pointerId !== dragPointerId) return;
    e.stopPropagation();

    const cx = e.clientX ?? dragPrevX;
    const cy = e.clientY ?? dragPrevY;
    const dx = cx - dragPrevX;
    const dy = cy - dragPrevY;
    dragTravel += Math.hypot(dx, dy);
    const totalTravel = Math.max(dragTravel, Math.hypot(cx - dragDownX, cy - dragDownY));
    const at = eventTime(e);
    const mode = placement();

    if (!dragEngaged) {
      if (totalTravel < 6) {
        dragPrevX = cx;
        dragPrevY = cy;
        if (mode === 'arc') {
          dragPrevAngle = Math.atan2(cx - dragHostRect.left - geom.cx, geom.cy - (cy - dragHostRect.top));
        }
        dragLastMoveAt = at;
        return;
      }
      dragEngaged = true;
      root.dataset.dragging = 'true';
    }

    let dAngle = 0;
    if (mode === 'arc') {
      const lx = cx - dragHostRect.left;
      const ly = cy - dragHostRect.top;
      const curAngle = Math.atan2(lx - geom.cx, geom.cy - ly);
      dAngle = curAngle - dragPrevAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      else if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      dragPrevAngle = curAngle;
    } else {
      const isNarrow = geom.w < 540;
      const dialR = Math.max(120, geom.R + (isNarrow ? 16 : 22));
      dAngle = dy / dialR;
    }

    dragPrevX = cx;
    dragPrevY = cy;

    const stepAngle = Math.max(0.06, lastAvgStepAngle);
    const dPos = -dAngle / stepAngle;
    pos = mod(pos + dPos, items.length);

    const dtSec = Math.max(0.004, Math.min(0.1, (at - dragLastMoveAt) / 1000));
    const instVel = clamp(dPos / dtSec, -36, 36);
    const alpha = 1 - Math.exp(-dtSec / 0.045);
    dragVel += (instVel - dragVel) * alpha;
    vel = dragVel;
    dragLastMoveAt = at;

    targetPos = null;
    targetingExplicit = false;
    silentTarget = false;
    settled = false;
    pendingSettle = true;
    idleSinceMove = 0;

    if (Math.abs(vel) <= 3.2) {
      const nearest = mod(Math.round(pos), items.length);
      if (nearest !== lastPreviewIdx) {
        lastPreviewIdx = nearest;
        cb.onPreview(items[nearest], Math.abs(vel));
      }
    }

    renderPositions();
    kick();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!dragActive) return;
    if (dragPointerId !== null && e.pointerId !== undefined && e.pointerId !== dragPointerId) return;
    e.stopPropagation();

    const pid = dragPointerId;
    const wasEngaged = dragEngaged;
    const startItemIdx = dragStartItemIdx;
    const endX = e.clientX ?? dragPrevX;
    const endY = e.clientY ?? dragPrevY;
    const totalTravel = Math.max(dragTravel, Math.hypot(endX - dragDownX, endY - dragDownY));

    dragActive = false;
    dragEngaged = false;
    dragPointerId = null;
    delete root.dataset.dragging;

    if (pid !== null) {
      try {
        if (root.hasPointerCapture?.(pid)) root.releasePointerCapture?.(pid);
      } catch {
        // Ignore
      }
    }

    if (e.type === 'pointercancel') {
      vel = 0;
      dragVel = 0;
      targetPos = Math.round(pos);
      targetingExplicit = false;
      silentTarget = false;
      settled = false;
      pendingSettle = true;
      idleSinceMove = 0;
      kick();
      return;
    }

    // Prevent trailing synthetic click from double-firing or triggering after a drag
    suppressClickUntil = clockNow() + 350;

    if (!wasEngaged && totalTravel < 6 && startItemIdx >= 0 && startItemIdx < items.length) {
      spinToIndex(startItemIdx, false);
      return;
    }

    const at = eventTime(e);
    const pauseMs = at - dragLastMoveAt;
    if (pauseMs > 65 || !wasEngaged) {
      vel = 0;
    } else {
      vel = clamp(dragVel, -28, 28);
    }
    dragVel = 0;

    if (Math.abs(vel) <= 0.65) {
      targetPos = Math.round(pos);
    } else {
      targetPos = null;
    }
    targetingExplicit = false;
    silentTarget = false;
    settled = false;
    pendingSettle = true;
    idleSinceMove = 0;
    kick();
  };

  // Non-hijacking mouse wheel / trackpad scroll: only intercepts horizontal swipes or vertical scroll inside the dial rim band
  const onWheel = (e: WheelEvent) => {
    if (opts.wheel === false || !items.length) return;
    const isHorizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const rawPrimary = isHorizontal ? e.deltaX : e.deltaY;
    if (Math.abs(rawPrimary) < 0.5) return;

    if (!isHorizontal) {
      const rect = host.getBoundingClientRect();
      const lx = (e.clientX ?? 0) - rect.left;
      const ly = (e.clientY ?? 0) - rect.top;
      const mode = placement();
      if (mode === 'arc') {
        const dist = Math.hypot(lx - geom.cx, ly - geom.cy);
        if (dist < geom.R - 26 || dist > geom.R + 72) return;
      } else {
        if (lx < geom.cx + geom.R - 20) return;
      }
    }

    e.preventDefault();
    const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
    const primary = rawPrimary * modeScale;
    const delta = clamp(primary * 0.0055, -2.2, 2.2);
    pos = mod(pos + delta, items.length);
    vel = clamp(vel * 0.45 + delta * 12, -26, 26);
    targetPos = null;
    targetingExplicit = false;
    silentTarget = false;
    settled = false;
    pendingSettle = true;
    idleSinceMove = 0;

    if (Math.abs(vel) <= 3.2) {
      const nearest = mod(Math.round(pos), items.length);
      if (nearest !== lastPreviewIdx) {
        lastPreviewIdx = nearest;
        cb.onPreview(items[nearest], Math.abs(vel));
      }
    }
    renderPositions();
    kick();
  };

  // Keyboard navigation + type-to-jump search
  const onKeyDown = (e: KeyboardEvent) => {
    if (opts.keyboard === false || !items.length) return;
    const base = targetPos !== null ? Math.round(targetPos) : Math.round(pos);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      spinToIndex(base + 1, false);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      spinToIndex(base - 1, false);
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
      const prefixIdx = items.findIndex((it) => it.name.toLowerCase().startsWith(q));
      const match =
        prefixIdx !== -1
          ? prefixIdx
          : items.findIndex((it) => it.code.toLowerCase() === q || it.name.toLowerCase().includes(q));
      if (match >= 0) {
        spinToIndex(match, false);
      }
    }
  };

  host.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);

  const renderPositions = () => {
    if (!items.length || !pool.length) return;
    syncThemeVars();

    const mode = placement();
    if (mode !== lastMode) {
      lastMode = mode;
      root.dataset.mode = mode;
    }

    const half = Math.floor(pool.length / 2);
    const centerIndex = Math.round(pos);
    const frac = pos - centerIndex;
    const isNarrow = geom.w < 540;

    // Arc radius hugs the globe's upper rim closely with architectural precision
    const arcMargin = isNarrow ? 16 : 22;
    const dialR = geom.R + arcMargin;
    const labelGap = isNarrow ? 16 : 24;

    // Pass 1 (DOM writes only): assign textContent and read cached widths with ZERO layout reads in steady state
    const widths: number[] = new Array(pool.length);
    const missedSlots: number[] = [];
    const missedKeys: string[] = [];
    for (let slot = 0; slot < pool.length; slot++) {
      const rel = slot - half;
      const itemIdx = mod(centerIndex + rel, items.length);
      const item = items[itemIdx];
      const btn = pool[slot];
      slotToItemIdx[slot] = itemIdx;
      if (btn.textContent !== item.name) btn.textContent = item.name;
      const key = `${isNarrow ? 'n' : 'w'}:${item.name}`;
      const cached = widthCache.get(key);
      if (cached !== undefined) {
        widths[slot] = cached;
      } else {
        missedSlots.push(slot);
        missedKeys.push(key);
      }
    }

    // Pass 2 (batched DOM reads only on cache miss): measure once per unique label name
    if (missedSlots.length > 0) {
      for (let i = 0; i < missedSlots.length; i++) {
        const slot = missedSlots[i];
        const btn = pool[slot];
        const item = items[slotToItemIdx[slot]];
        const measured = btn.offsetWidth;
        const w = Math.max(36, measured || item.name.length * (isNarrow ? 6.4 : 7.0) + 12);
        widths[slot] = w;
        if (measured > 0) {
          widthCache.set(missedKeys[i], w);
        }
      }
    }

    // Build C0/C1-continuous proportional cumulative angles outward from center slot
    const angles: number[] = new Array(pool.length).fill(0);
    const stepBetween = (a: number, b: number) =>
      mode === 'arc'
        ? (widths[a] * 0.5 + widths[b] * 0.5 + labelGap) / Math.max(160, dialR)
        : clamp(26 / Math.max(120, dialR), 0.082, 0.21);

    const moveStep =
      frac >= 0
        ? (half + 1 < pool.length ? stepBetween(half, half + 1) : 0.16)
        : (half - 1 >= 0 ? stepBetween(half - 1, half) : 0.16);
    angles[half] = -frac * moveStep;
    for (let s = half + 1; s < pool.length; s++) {
      angles[s] = angles[s - 1] + stepBetween(s - 1, s);
    }
    for (let s = half - 1; s >= 0; s--) {
      angles[s] = angles[s + 1] - stepBetween(s, s + 1);
    }

    if (pool.length > 1) {
      const spanStart = Math.max(0, half - 2);
      const spanEnd = Math.min(pool.length - 1, half + 2);
      const count = Math.max(1, spanEnd - spanStart);
      lastAvgStepAngle = clamp((angles[spanEnd] - angles[spanStart]) / count, 0.06, 0.45);
    } else {
      lastAvgStepAngle = 0.16;
    }

    let activeBtnWidth = widths[half] ?? 96;
    let activeX = mode === 'arc' ? geom.cx : geom.cx + dialR - 10;
    let activeY = mode === 'arc' ? geom.cy - dialR : geom.cy;

    for (let slot = 0; slot < pool.length; slot++) {
      const rel = slot - half;
      const offset = rel - frac;
      const absOff = Math.abs(offset);
      const btn = pool[slot];
      const angle = angles[slot];
      const isCenter = absOff < 0.45;
      const activeStr = isCenter ? 'true' : 'false';
      if (btn.dataset.active !== activeStr) {
        btn.dataset.active = activeStr;
        btn.setAttribute('aria-selected', activeStr);
      }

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
    const settledStr = settled ? 'true' : 'false';
    if (brackets.dataset.settled !== settledStr) {
      brackets.dataset.settled = settledStr;
    }
    if (bw !== lastBracketW) {
      lastBracketW = bw;
      brackets.style.width = `${bw}px`;
    }
    const bTransform =
      mode === 'arc'
        ? `translate3d(${activeX.toFixed(1)}px,${activeY.toFixed(1)}px,0) translate(-50%,-50%)`
        : `translate3d(${(activeX + bw * 0.5).toFixed(1)}px,${activeY.toFixed(1)}px,0) translate(-50%,-50%)`;
    if (bTransform !== lastBracketTransform) {
      lastBracketTransform = bTransform;
      brackets.style.transform = bTransform;
    }
  };

  return {
    layout(nextGeom) {
      const geomChanged =
        !hasLayout ||
        Math.abs(nextGeom.cx - geom.cx) > 0.05 ||
        Math.abs(nextGeom.cy - geom.cy) > 0.05 ||
        Math.abs(nextGeom.R - geom.R) > 0.05 ||
        Math.abs(nextGeom.w - geom.w) > 0.05 ||
        Math.abs(nextGeom.h - geom.h) > 0.05 ||
        nextGeom.layout !== geom.layout;
      geom = nextGeom;
      if (geomChanged) {
        hasLayout = true;
        updateHitArc();
        renderPositions();
      } else {
        syncThemeVars();
      }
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
        widthCache.clear();
        buildPool();
      }
      root.tabIndex = opts.keyboard === false ? -1 : 0;
      updateHitArc();
      renderPositions();
    },
    step(dt, _now) {
      if (!items.length) return false;
      if (dragActive) return false;

      const safeDt = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
      idleSinceMove += safeDt;
      let moving = false;

      if (targetPos !== null) {
        // Critically damped spring (k=78, d=17.6 -> zeta≈0.996): crisp, zero overshoot, zero wobble
        const subSteps = safeDt > 0.025 ? 2 : 1;
        const h = safeDt / subSteps;
        for (let i = 0; i < subSteps; i++) {
          const diff = targetPos - pos;
          vel += (diff * 78 - vel * 17.6) * h;
          pos += vel * h;
        }
        const rem = targetPos - pos;
        if (Math.abs(rem) < 0.008 && Math.abs(vel) < 0.08) {
          pos = mod(Math.round(targetPos), items.length);
          targetPos = null;
          vel = 0;
        } else {
          moving = true;
        }
      } else if (Math.abs(vel) > 0.05) {
        // Free-spin momentum decay from wheel scroll or pointer flick
        pos = mod(pos + vel * safeDt, items.length);
        vel *= Math.exp(-safeDt * 5.2);
        moving = true;
        if (Math.abs(vel) <= 0.65 && idleSinceMove >= 0.07) {
          // Snap cleanly onto the nearest country once momentum softens
          targetPos = Math.round(pos);
        }
      } else if (!settled) {
        const nearest = Math.round(pos);
        const diff = nearest - pos;
        if (Math.abs(diff) > 0.004) {
          if (idleSinceMove >= 0.07) {
            targetPos = nearest;
          }
          moving = true;
        } else {
          pos = mod(nearest, items.length);
        }
      }

      const nearestIdx = mod(Math.round(pos), items.length);
      // Only preview when slow-scrubbing; never spam during silent sync, explicit destination spring, or fast flicks
      if (!silentTarget && !targetingExplicit && Math.abs(vel) <= 3.2 && nearestIdx !== lastPreviewIdx) {
        lastPreviewIdx = nearestIdx;
        cb.onPreview(items[nearestIdx], Math.abs(vel));
      }

      const settleWait = targetingExplicit || silentTarget ? 0 : 0.11;
      if (!moving && pendingSettle && idleSinceMove >= settleWait) {
        settled = true;
        pendingSettle = false;
        settledIdx = nearestIdx;
        lastPreviewIdx = nearestIdx;
        const wasSilent = silentTarget;
        silentTarget = false;
        targetingExplicit = false;
        renderPositions();
        if (!wasSilent) {
          cb.onSettle(items[nearestIdx]);
        }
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
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerUp);
      root.removeEventListener('pointercancel', onPointerUp);
      widthCache.clear();
      root.remove();
      styles.restore();
      releaseDialStyle();
    },
  };
}
