import type { GlyphFieldOptions } from '../field';
import { clamp, handle, hash, kitNow, mountSurface, prefersReduced, styleKeeper, type Box, type KitHandle, type KitOptions, type Surface } from './core';

export type LikeMark = 'heart' | 'save';

export interface LikeBurstOptions extends KitOptions {
  /** The shape that bursts: a heart or a bookmark. Default `heart`. */
  kind?: LikeMark;
  /** The icon inside the button the burst grows from and lands back in. Default: its first `svg`. */
  icon?: string;
  /** Clicking toggles `aria-pressed`, bursting on and loosening off. `false` leaves clicks to you. Default true. */
  manage?: boolean;
  /** Nothing is drawn above this element's bottom edge, so the burst never covers the copy above the button. */
  limit?: HTMLElement | null;
  /** CSS pixels the field reaches past the button on every side. Default 40; set at mount. */
  outset?: number;
  /** `under` (default) draws between the button's background and its content, so the count and label stay crisp over the sparks; `over` draws above everything. Set at mount. */
  layer?: 'over' | 'under';
  /** Called after a click toggles the button. */
  onChange?: (pressed: boolean) => void;
}

export interface LikeBurstHandle extends KitHandle<LikeBurstOptions> {
  /** The pop: the mark springs out of the icon in characters, an outline rolls out, sparks fly, and it lands back in the icon. */
  burst(): void;
  /** The soft undo: the filled mark loosens, sinks and thins out. */
  undo(): void;
  /** Sets `aria-pressed`, bursting when it turns on and loosening when it turns off. */
  toggle(pressed?: boolean): void;
  readonly pressed: boolean;
}

const DEFAULTS = { kind: 'heart' as LikeMark, icon: 'svg', manage: true, outset: 40, layer: 'under' as 'over' | 'under' };
const BURST_MS = 580, UNDO_MS = 320;
const grey = (t: number) => { const v = Math.round(clamp(t) * 255); return `rgb(${v} ${v} ${v})`; };
const outCubic = (t: number) => 1 - (1 - clamp(t)) ** 3;
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** A damped spring's step response: overshoots by about 17% and settles at 1. */
export const springOut = (t: number) => (t >= 1 ? 1 : 1 - Math.exp(-5 * t) * Math.cos(9 * t));

function shape(pen: CanvasRenderingContext2D, kind: LikeMark, cx: number, cy: number, s: number) {
  pen.beginPath();
  if (kind === 'heart') {
    const k = s / 29;
    for (let i = 0; i <= 56; i++) {
      const t = (i / 56) * Math.PI * 2, x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      if (i === 0) pen.moveTo(cx + x * k, cy + (y - 2.5) * k); else pen.lineTo(cx + x * k, cy + (y - 2.5) * k);
    }
  } else {
    const w = s * 0.7, top = cy - s / 2, left = cx - w / 2, r = s * 0.12;
    pen.moveTo(left, top + r); pen.arcTo(left, top, left + r, top, r); pen.lineTo(left + w - r, top); pen.arcTo(left + w, top, left + w, top + r, r);
    pen.lineTo(left + w, cy + s / 2); pen.lineTo(cx, cy + s / 2 - s * 0.27); pen.lineTo(left, cy + s / 2);
  }
  pen.closePath();
}
function fillShape(pen: CanvasRenderingContext2D, kind: LikeMark, cx: number, cy: number, s: number, alpha: number) {
  // Crisp optical fill without muddy shadowBlur so the glyph field locks onto clean solid cores.
  const grad = pen.createRadialGradient(cx - s * 0.12, cy - s * 0.14, 0, cx, cy, s * 0.65);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.68, '#ededed');
  grad.addColorStop(1, '#b8b8b8');
  pen.globalAlpha = clamp(alpha);
  pen.fillStyle = grad;
  shape(pen, kind, cx, cy, s); pen.fill();
  pen.globalAlpha = 1;
}

/** Crisp faceted 4-point diamond/kite shard — never a cheap flat circle. */
function sparkShard(pen: CanvasRenderingContext2D, x: number, y: number, len: number, wid: number, angle: number, alpha: number) {
  if (alpha <= 0.02 || len <= 0.4) return;
  const c = Math.cos(angle), s = Math.sin(angle);
  const nx = -s * wid, ny = c * wid;
  const fx = c * len, fy = s * len;
  pen.globalAlpha = clamp(alpha);
  pen.beginPath();
  pen.moveTo(x + fx, y + fy);
  pen.lineTo(x + nx, y + ny);
  pen.lineTo(x - fx * 0.72, y - fy * 0.72);
  pen.lineTo(x - nx, y - ny);
  pen.closePath();
  pen.fill();
}

/** One burst frame at `t` (0–1) round the icon box `b`. */
export function burstFrame(pen: CanvasRenderingContext2D, kind: LikeMark, b: Box, t: number, seed: number) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, base = b.h, peak = base * 1.46;
  const grow = springOut(t / 0.3), land = inOut(clamp((t - 0.42) / 0.3));
  const size = land > 0 ? peak + (base - peak) * land : base * 0.66 + (peak - base * 0.66) * grow;

  // 1. Crisp bright core ignition pop on impact: 4-point star flare collapsing cleanly into the springing mark.
  const flareT = clamp(t / 0.24);
  if (flareT < 1) {
    const fEnv = Math.sin(Math.PI * flareT) * (1 - flareT * 0.35);
    const arm = base * (0.45 + 0.68 * outCubic(flareT));
    const core = base * (0.28 * (1 - flareT * 0.55));
    pen.fillStyle = '#fff';
    sparkShard(pen, cx, cy, arm, core * 0.42, 0, fEnv);
    sparkShard(pen, cx, cy, arm, core * 0.42, Math.PI / 2, fEnv);
    sparkShard(pen, cx, cy, arm * 0.64, core * 0.3, Math.PI / 4, fEnv * 0.75);
    sparkShard(pen, cx, cy, arm * 0.64, core * 0.3, -Math.PI / 4, fEnv * 0.75);
    pen.globalAlpha = 1;
  }

  // 2. Subtle concentric shockwave ring (crisp segmented glint arcs) + signature mark contour ripple.
  const st = clamp((t - 0.02) / 0.42);
  if (st > 0 && st < 1) {
    const r = base * (0.58 + 1.18 * outCubic(st));
    const segs = 12, span = (Math.PI * 2) / segs;
    pen.strokeStyle = grey(0.74 * (1 - st) ** 1.65);
    pen.lineWidth = Math.max(0.8, 2.1 * (1 - st * 0.7));
    pen.lineCap = 'round';
    for (let k = 0; k < segs; k++) {
      const a0 = k * span + st * 0.45 + (seed % 7) * 0.1;
      pen.beginPath(); pen.arc(cx, cy, r, a0, a0 + span * 0.56); pen.stroke();
    }
  }
  const rt = clamp((t - 0.05) / 0.45);
  if (rt > 0 && rt < 1) {
    pen.strokeStyle = grey(0.86 * (1 - rt) ** 1.45); pen.lineWidth = Math.max(0.8, 2.5 - 1.5 * rt); pen.lineJoin = 'round';
    shape(pen, kind, cx, cy, base * (1.16 + 0.62 * outCubic(rt))); pen.stroke();
  }

  // 3. Physical ballistic spark shards: exponential drag + subtle gravity + varied angular velocity.
  const total = 12;
  pen.fillStyle = '#fff';
  for (let i = 0; i < total; i++) {
    const primary = i < 7;
    const delay = (primary ? 0.05 : 0.11) + hash(i, seed) * 0.06;
    const life = primary ? 0.68 : 0.54;
    const u = (t - delay) / life;
    if (u <= 0 || u >= 1) continue;
    // Even perimeter distribution with slight celebratory upward bias + organic jitter.
    const slot = primary ? i / 7 : (i - 7 + 0.5) / 5;
    const a = -Math.PI / 2 + (slot - 0.5) * Math.PI * 1.88 + (hash(seed + 1, i) - 0.5) * 0.34;
    const speed = base * ((primary ? 4.1 : 3.0) + hash(i, seed + 2) * (primary ? 2.1 : 1.7));
    const drag = (primary ? 4.1 : 5.4) + hash(seed + 3, i) * 1.8;
    const grav = base * (2.6 + hash(i, seed + 4) * 1.9);
    // Exact analytical integration of dv/dt = -drag*v + g: explosive launch, smooth exponential drag, subtle gravity arc.
    const expD = Math.exp(-drag * u);
    const invD = (1 - expD) / drag;
    const vx0 = Math.cos(a) * speed * 1.12;
    const vy0 = Math.sin(a) * speed * 0.94 - base * 0.35;
    const px = cx + vx0 * invD;
    const py = cy + vy0 * invD + (grav / drag) * (u - invD);
    // Instantaneous velocity & angular spin blend: velocity-aligned streak early, tumbling diamond late.
    const vx = vx0 * expD;
    const vy = vy0 * expD + (grav / drag) * (1 - expD);
    const velAngle = Math.atan2(vy, vx);
    const omega = (hash(i, seed + 5) > 0.5 ? 1 : -1) * (6.5 + hash(seed + 6, i) * 8.5);
    const spinAngle = a + omega * u;
    const align = Math.exp(-u * 4.5);
    const angle = velAngle * align + spinAngle * (1 - align);
    const baseLen = (primary ? 3.5 : 2.3) * (1 - u * 0.58);
    const stretch = 1 + clamp(Math.hypot(vx, vy) / Math.max(1, base * 4.5), 0, 1.35);
    const len = baseLen * stretch;
    const wid = Math.max(0.85, baseLen * (0.48 / Math.sqrt(stretch)));
    sparkShard(pen, px, py, len, wid, angle, (1 - u ** 1.7) * (primary ? 1 : 0.85));
  }
  pen.globalAlpha = 1;
  fillShape(pen, kind, cx, cy, size, 1 - clamp((t - 0.72) / 0.28));
}

/** A like or save button that pops its mark in characters on press and loosens it on undo. */
export function likeBurst(button: HTMLElement, options: LikeBurstOptions = {}): LikeBurstHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper();
  const icon = () => button.querySelector<HTMLElement>(state.current.icon) ?? button;
  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  let pressed = button.getAttribute('aria-pressed') === 'true', effects: { kind: 'burst' | 'undo'; start: number; seed: number }[] = [];
  let timers: number[] = [], surface: Surface | null = null;
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600,
    cellSize: 4, cellAspect: 0.62, glyphScale: 0.98, blend: 'off', sample: 'point', shade: 0, contrast: 1.18, ...state.current.look,
  });

  surface = mountSurface({
    host: button,
    outset: state.current.outset,
    layer: state.current.layer,
    look,
    ink: dark => state.current.ink ?? (state.current.kind === 'heart' ? `var(--ascii-like, ${dark ? '#ff6b70' : '#e5484d'})` : '--ascii-ink-strong'),
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    onFail: () => { surface = null; },
    paint: ({ pen, w, now, still, box }) => {
      if (still) { effects = []; return false; }
      const b = box(icon()), kind = state.current.kind;
      effects = effects.filter(effect => {
        const t = (now - effect.start) / (effect.kind === 'burst' ? BURST_MS : UNDO_MS);
        if (t >= 1) return false;
        if (t < 0) return true;
        pen.save();
        if (effect.kind === 'burst') burstFrame(pen, kind, b, t, effect.seed);
        else {
          const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + 4 * outCubic(t), s = b.h * (1 + 0.1 * outCubic(t));
          fillShape(pen, kind, cx, cy, s, (1 - t) ** 1.45);
          // Directional top-to-bottom dissolve so the mark loosens cleanly under gravity.
          pen.fillStyle = '#000';
          for (let y = cy - s / 2; y < cy + s / 2; y += 3) {
            const rowBias = (y - (cy - s / 2)) / Math.max(1, s);
            for (let x = cx - s / 2; x < cx + s / 2; x += 2) {
              if (hash(x, y) * 0.72 + (1 - rowBias) * 0.28 < t * 1.18) pen.fillRect(x, y, 2, 3);
            }
          }
        }
        pen.restore();
        return true;
      });
      const limit = state.current.limit;
      if (limit && effects.length) {
        // Above the copy the field stays empty, with a short fade so nothing ends on a hard edge.
        const l = box(limit), top = l.y + l.h, fade = pen.createLinearGradient(0, top - 2, 0, top + 8);
        fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgb(0 0 0 / 0)');
        pen.fillStyle = '#000'; pen.fillRect(0, 0, w, top - 2);
        pen.fillStyle = fade; pen.fillRect(0, top - 2, w, 10);
      }
      return effects.length > 0;
    },
  });

  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const burst = () => {
    clearTimers();
    styles.restore();
    if (!surface || reduced()) return;
    const now = kitNow(state), el = icon();
    effects = effects.filter(e => e.kind !== 'undo');
    effects.push({ kind: 'burst', start: now, seed: Math.floor(now) % 97 });
    // The crisp icon hides while the characters pop, and takes over as they condense into it.
    if (el !== button) styles.set(el, 'opacity', '0');
    timers.push(setTimeout(() => {
      styles.restore();
      // It fades up as it springs from 0.7x, so the hand-over from characters to the crisp icon has no hard cut.
      if (el !== button && typeof el.animate === 'function') el.animate({ opacity: ['0', '1'], scale: ['.7', '1'] }, { duration: 220, easing: 'cubic-bezier(.34, 1.42, .64, 1)' });
    }, BURST_MS * 0.6) as unknown as number);
    surface.kick();
  };
  const undo = () => {
    clearTimers();
    styles.restore();
    if (!surface || reduced()) return;
    effects = effects.filter(e => e.kind !== 'burst');
    effects.push({ kind: 'undo', start: kitNow(state), seed: 0 });
    surface.kick();
  };
  const toggle = (next = !pressed) => {
    pressed = next;
    button.setAttribute('aria-pressed', String(pressed));
    if (pressed) burst(); else undo();
  };
  const onClick = () => {
    if (!state.current.manage) return;
    toggle();
    state.current.onChange?.(pressed);
  };
  if (!button.hasAttribute('aria-pressed') && state.current.manage) button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', onClick);

  return handle(() => surface, state, () => surface?.refresh(), {
    burst, undo, toggle,
    get pressed() { return pressed; },
  }, () => {
    clearTimers();
    styles.restore();
    button.removeEventListener('click', onClick);
  });
}

export const LIKE_BURST_DEFAULTS = DEFAULTS;
