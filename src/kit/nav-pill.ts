import { clamp, prefersReduced, resolveColor, styleKeeper, type KitOptions, type KitTiming } from './core';

type NavPillTiming = { timing?: KitTiming };

export interface NavPillOptions extends Pick<KitOptions, 'reducedMotion'> {
  /** The items the pill moves between, inside the nav. Default `a`. */
  selector?: string;
  /** The pill's fill, a CSS colour or token. Default the nav's text colour at 16%. */
  color?: string;
  /** Room around an item's box, in CSS pixels: `[x, y]`. Default `[12, 6]`. */
  padding?: [number, number];
  /** Ms the pill takes to slide to the next item. Default 260. */
  duration?: number;
}

export interface NavPillHandle {
  /** Moves the pill to an item (as hovering it does), or hides it with `null`. */
  to(item: Element | null): void;
  update(next: Partial<NavPillOptions>): void;
  destroy(): void;
}

const CRIT_DAMPED = 'cubic-bezier(.22, 1, .36, 1)';
const round2 = (v: number) => Math.round(v * 100) / 100;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * A soft pill behind a nav's links that slides from one to the next under the pointer and keyboard focus, and fades when the
 * pointer leaves: plain DOM and a CSS transition, no canvas. It sits behind the links in the nav's own stacking context.
 */
export function navPill(nav: HTMLElement, options: NavPillOptions = {}): NavPillHandle {
  let o = { selector: 'a', padding: [12, 6] as [number, number], duration: 260, ...options };
  const styles = styleKeeper();
  if (getComputedStyle(nav).position === 'static') styles.set(nav, 'position', 'relative');
  styles.set(nav, 'isolation', 'isolate');
  const pill = document.createElement('span');
  pill.setAttribute('aria-hidden', 'true');
  // Directional optical sheen sweeping along the active pill's edge on travel.
  const sheen = document.createElement('span');
  sheen.setAttribute('aria-hidden', 'true');
  sheen.style.cssText = 'position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0';
  pill.appendChild(sheen);
  nav.prepend(pill);

  let shown = false;
  let activeItem: Element | null = null;
  let lastBox: { x: number; y: number; w: number; h: number } | null = null;
  let lastMoveAt = -1e9;
  let stretchAnim: Animation | null = null;
  let sheenAnim: Animation | null = null;

  const fill = () => o.color ? resolveColor(o.color, nav) ?? o.color : 'color-mix(in srgb, currentColor 16%, transparent)';
  const reduced = () => !!(o.reducedMotion ?? prefersReduced());
  const edge = 'box-shadow:inset 0 1px 0 color-mix(in srgb, currentColor 20%, transparent),inset 0 0 0 0.5px color-mix(in srgb, currentColor 10%, transparent);overflow:hidden;';
  const base = () => `position:absolute;left:0;top:0;z-index:-1;pointer-events:none;border-radius:999px;background:${fill()};${edge}`;
  pill.style.cssText = `${base()}opacity:0`;

  const cancelFx = () => {
    stretchAnim?.cancel?.(); stretchAnim = null;
    sheenAnim?.cancel?.(); sheenAnim = null;
  };

  const to = (item: Element | null) => {
    if (!item) {
      cancelFx();
      pill.style.opacity = '0';
      shown = false;
      activeItem = null;
      lastBox = null;
      return;
    }
    const a = nav.getBoundingClientRect(), b = item.getBoundingClientRect(), [px, py] = o.padding;
    const x = round2(b.left - a.left - px + (nav.scrollLeft || 0)), y = round2(b.top - a.top - py);
    const w = round2(b.width + px * 2), h = round2(b.height + py * 2);
    // Zero jitter on rapid pointerover bubbling across children of the already-active item.
    if (shown && item === activeItem && lastBox
      && Math.abs(lastBox.x - x) < 0.25 && Math.abs(lastBox.y - y) < 0.25
      && Math.abs(lastBox.w - w) < 0.25 && Math.abs(lastBox.h - h) < 0.25) {
      return;
    }
    const prev = lastBox, wasShown = shown, quiet = reduced(), now = nowMs();
    // The first show lands in place and fades in; after that the pill slides between items.
    // `timing` reaches the CSS transition: its speed divides the duration, a CSS easing (keyword, cubic-bezier or steps) is used as is.
    const t = (o as NavPillTiming).timing, speed = typeof t?.speed === 'number' && t.speed > 0 ? Math.min(8, t.speed) : 1;
    const ms = Math.round(o.duration / speed);
    const curve = typeof t?.ease === 'string' && /^(linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([-\d.,\s]+\)|steps\(\d+\))$/.test(t.ease.trim()) ? t.ease.trim() : CRIT_DAMPED;
    const move = wasShown && !quiet ? `transform ${ms}ms ${curve},width ${ms}ms ${curve},height ${ms}ms ${curve},` : '';
    pill.style.cssText = `${base()}transform:translate(${x}px,${y}px);width:${w}px;height:${h}px;opacity:1;transition:${move}opacity ${quiet ? 0 : 160}ms ${CRIT_DAMPED}`;

    cancelFx();
    if (!quiet) {
      if (wasShown && prev) {
        const dx = (x + w / 2) - (prev.x + prev.w / 2);
        const dy = (y + h / 2) - (prev.y + prev.h / 2);
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          const dt = Math.max(24, now - lastMoveAt);
          const velocityBoost = clamp(180 / dt, 0.85, 1.55);
          const stretch = clamp((dist / 170) * 0.055 * velocityBoost, 0.018, 0.085);
          const horizontal = Math.abs(dx) >= Math.abs(dy);
          const sx = horizontal ? 1 + stretch : 1 - stretch * 0.45;
          const sy = horizontal ? 1 - stretch * 0.45 : 1 + stretch;
          // Independent CSS `scale` preserves `transform: translate(...)` while adding velocity stretch/compression.
          if (typeof pill.animate === 'function') {
            stretchAnim = pill.animate(
              [
                { scale: '1 1' },
                { scale: `${sx.toFixed(4)} ${sy.toFixed(4)}`, offset: 0.28 },
                { scale: `${(horizontal ? 1 - stretch * 0.12 : 1 + stretch * 0.06).toFixed(4)} ${(horizontal ? 1 + stretch * 0.06 : 1 - stretch * 0.12).toFixed(4)}`, offset: 0.74 },
                { scale: '1 1' },
              ],
              { duration: Math.max(150, Math.round(ms * 1.04)), easing: CRIT_DAMPED },
            ) ?? null;
          }
          // Crisp optical sheen gliding along the travel direction across the pill edge.
          if (typeof sheen.animate === 'function') {
            const angle = horizontal ? (dx >= 0 ? '90deg' : '270deg') : (dy >= 0 ? '180deg' : '0deg');
            sheen.style.background = `linear-gradient(${angle}, transparent 10%, color-mix(in srgb, currentColor 24%, transparent) 52%, transparent 90%)`;
            const fromT = horizontal ? (dx >= 0 ? '-65% 0' : '65% 0') : (dy >= 0 ? '0 -65%' : '0 65%');
            const toT = horizontal ? (dx >= 0 ? '65% 0' : '-65% 0') : (dy >= 0 ? '0 65%' : '0 -65%');
            sheenAnim = sheen.animate(
              [{ opacity: '0', translate: fromT }, { opacity: '0.85', offset: 0.32 }, { opacity: '0', translate: toT }],
              { duration: Math.max(170, Math.round(ms * 1.05)), easing: CRIT_DAMPED },
            ) ?? null;
          }
        }
      } else if (typeof pill.animate === 'function') {
        stretchAnim = pill.animate([{ scale: '0.95' }, { scale: '1' }], { duration: 180, easing: CRIT_DAMPED }) ?? null;
      }
    }

    shown = true;
    activeItem = item;
    lastBox = { x, y, w, h };
    lastMoveAt = now;
  };
  const item = (target: EventTarget | null) => (target as Element | null)?.closest?.(o.selector) ?? null;
  const over = (event: Event) => { const el = item(event.target); if (el && nav.contains(el)) to(el); };
  const leave = () => to(null);
  const focus = (event: FocusEvent) => { const el = item(event.target); if (el) to(el); };
  const blur = (event: FocusEvent) => { if (!nav.contains(event.relatedTarget as Node | null)) to(null); };
  nav.addEventListener('pointerover', over);
  nav.addEventListener('pointerleave', leave);
  nav.addEventListener('focusin', focus);
  nav.addEventListener('focusout', blur);
  return {
    to,
    update(next) { o = { ...o, ...next }; pill.style.background = fill(); },
    destroy() {
      cancelFx();
      nav.removeEventListener('pointerover', over);
      nav.removeEventListener('pointerleave', leave);
      nav.removeEventListener('focusin', focus);
      nav.removeEventListener('focusout', blur);
      pill.remove();
      styles.restore();
    },
  };
}
