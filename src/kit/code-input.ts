import type { GlyphFieldOptions } from '../field';
import { clamp, handle, hash, house, kitNow, mountSurface, prefersReduced, styleKeeper, type Box, type KitHandle, type KitOptions, type Surface } from './core';

export type CodeState = 'idle' | 'error' | 'success';

export interface CodeInputOptions extends KitOptions {
  /** How many characters the code has. Default 6. */
  length?: number;
  /** `digits` keeps only 0–9; `alphanumeric` keeps letters too, upper-cased. Default `digits`. */
  accept?: 'digits' | 'alphanumeric';
  /** The cells. Missing cells are created as `span[data-cell]`. Default `[data-cell]`. */
  cells?: string;
  /** Called once every cell is filled and has resolved. Answer with `verify(ok)`. */
  onComplete?: (code: string) => void;
}

export interface CodeInputHandle extends KitHandle<CodeInputOptions> {
  /** `true`: the digits gather into the middle and a check draws in a ring. `false`: they break up, the row shakes, and it clears. */
  verify(ok: boolean): void;
  /** Empties the code and returns to idle. */
  clear(): void;
  /** Enters a whole code, as a paste or an autofill would: the characters resolve one after another. */
  fill(code: string): void;
  readonly value: string;
  readonly state: CodeState;
}

const DEFAULTS = { length: 6, accept: 'digits' as const, cells: '[data-cell]' };
const RESOLVE_MS = 290, ERROR_MS = 540, SUCCESS_MS = 740, SCALE = 2;
const grey = (t: number) => { const v = Math.round(clamp(t) * 255); return `rgb(${v} ${v} ${v})`; };
const outCubic = (t: number) => 1 - (1 - clamp(t)) ** 3;

/** Keeps only what the code accepts, up to `length`. */
export const cleanCode = (raw: string, length: number, accept: 'digits' | 'alphanumeric' = 'digits') =>
  (accept === 'digits' ? raw.replace(/\D/g, '') : raw.replace(/[^a-z\d]/gi, '').toUpperCase()).slice(0, length);

/**
 * A one-time-code field: each digit resolves out of scattered characters, the caret is a breathing column of characters,
 * a wrong code breaks up and shakes, and a right one gathers into a check in a ring.
 */
export function codeInput(element: HTMLElement, options: CodeInputOptions = {}): CodeInputHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper(), digitStyles = styleKeeper(), made: HTMLElement[] = [];
  const reduced = () => !!(state.current.reducedMotion ?? prefersReduced());
  const length = () => Math.max(1, Math.round(state.current.length));
  let value = '', phase: CodeState = 'idle', focused = false, resolve: number[] = [], err = '', errAt = -1e9, ok = '', okAt = -1e9, okBoxes: Box[] = [];
  let timers: number[] = [], stagger = 0, surface: Surface | null = null;
  const art = new Map<string, HTMLCanvasElement>();

  if (getComputedStyle(element).position === 'static') styles.set(element, 'position', 'relative');
  let input = element.querySelector('input');
  if (!input) {
    input = document.createElement('input');
    input.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;font-size:16px;cursor:text';
    element.appendChild(input);
    made.push(input);
  }
  const field = input;
  field.setAttribute('inputmode', state.current.accept === 'digits' ? 'numeric' : 'text');
  field.setAttribute('autocomplete', 'one-time-code');
  field.setAttribute('maxlength', String(length()));
  if (state.current.accept === 'digits') field.setAttribute('pattern', '[0-9]*');
  if (!field.hasAttribute('aria-label') && !field.hasAttribute('aria-labelledby')) field.setAttribute('aria-label', `Verification code, ${length()} ${state.current.accept === 'digits' ? 'digits' : 'characters'}`);

  const cells = () => {
    const list = [...element.querySelectorAll<HTMLElement>(state.current.cells)];
    while (list.length < length()) {
      const cell = document.createElement('span');
      cell.dataset.cell = '';
      cell.setAttribute('aria-hidden', 'true');
      if (field.parentElement === element) element.insertBefore(cell, field); else element.appendChild(cell);
      made.push(cell);
      list.push(cell);
    }
    return list.slice(0, length());
  };
  const digitOf = (cell: HTMLElement) => {
    let d = cell.querySelector<HTMLElement>('[data-digit]');
    if (!d) { d = document.createElement('span'); d.dataset.digit = ''; cell.appendChild(d); made.push(d); }
    return d;
  };

  /** A character drawn once per cell size, razor-crisp white on black, for the field to resolve. */
  const glyph = (ch: string, w: number, h: number, font: string) => {
    const key = `${ch}|${Math.round(w)}x${Math.round(h)}|${font}`;
    let c = art.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(w * 2)); c.height = Math.max(2, Math.round(h * 2));
      const pen = c.getContext('2d');
      if (pen) {
        pen.scale(2, 2);
        pen.fillStyle = '#fff';
        pen.font = `700 ${Math.round(h * 0.6)}px ${font}`;
        pen.textAlign = 'center'; pen.textBaseline = 'middle';
        pen.fillText(ch, w / 2, h / 2 + 1);
      }
      art.set(key, c);
    }
    return c;
  };
  /** A character partway in: blocks converge cleanly in a scattered shutter order and lock onto center. */
  const digit = (pen: CanvasRenderingContext2D, ch: string, b: Box, k: number, step: number, index: number, font: string, alpha = 1, dx = 0, dy = 0, scale = 1, shear = 0) => {
    const c = glyph(ch, b.w, b.h, font);
    pen.globalAlpha = clamp(alpha);
    const w = b.w * scale, h = b.h * scale, ox = b.x + (b.w - w) / 2 + dx, oy = b.y + (b.h - h) / 2 + dy;
    const settle = outCubic(k), j = (1 - settle) * 3.4;
    for (let y = 0; y < b.h; y += 4) for (let x = 0; x < b.w; x += 3) {
      if (hash(x + index * 31, y) > k * 1.32 - 0.1) continue;
      const sx = shear ? (hash(y, index + 3) - 0.5) * shear : 0;
      const sy = shear ? hash(x, index + 7) * shear * 0.5 : 0;
      pen.drawImage(
        c, x * 2, y * 2, 6, 8,
        ox + x * scale + (hash(x, y + step) - 0.5) * j + sx,
        oy + y * scale + (hash(y, x + step) - 0.5) * j + sy,
        3 * scale, 4 * scale,
      );
    }
    pen.globalAlpha = 1;
  };
  /** Crisp per-cell shutter flash & perimeter pulse as a digit locks into place. */
  const shutterFlash = (pen: CanvasRenderingContext2D, b: Box, k: number) => {
    // Crisp horizontal shutter scanline sweeping top-to-bottom as shards lock in.
    if (k > 0.1 && k < 0.72) {
      const sp = (k - 0.1) / 0.62;
      const sy = b.y + 3 + (b.h - 6) * outCubic(sp);
      pen.fillStyle = grey(0.72 * Math.sin(Math.PI * sp));
      pen.fillRect(b.x + 3, sy - 1, Math.max(2, b.w - 6), 2);
    }
    // Expanding perimeter shutter pulse right at landing lock-in.
    if (k > 0.54 && k < 1) {
      const p = (k - 0.54) / 0.46;
      const pad = 4.5 * outCubic(p), tone = 0.85 * (1 - p) ** 1.65;
      pen.strokeStyle = grey(tone);
      pen.lineWidth = Math.max(1, 2.2 * (1 - p * 0.65));
      pen.beginPath();
      pen.roundRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 6 + pad * 0.4);
      pen.stroke();
    }
  };
  const check = (pen: CanvasRenderingContext2D, cx: number, cy: number, c: number) => {
    if (c <= 0) return;
    const pts = [[cx - 20, cy + 1], [cx - 7, cy + 14], [cx + 21, cy - 14]], l1 = Math.hypot(13, 13), l2 = Math.hypot(28, 28);
    let left = c * (l1 + l2);
    pen.strokeStyle = '#fff'; pen.lineWidth = 8; pen.lineCap = 'round'; pen.lineJoin = 'round';
    pen.beginPath(); pen.moveTo(pts[0][0], pts[0][1]);
    const a = Math.min(1, left / l1);
    pen.lineTo(pts[0][0] + (pts[1][0] - pts[0][0]) * a, pts[0][1] + (pts[1][1] - pts[0][1]) * a);
    left -= l1;
    if (left > 0) { const q = Math.min(1, left / l2); pen.lineTo(pts[1][0] + (pts[2][0] - pts[1][0]) * q, pts[1][1] + (pts[2][1] - pts[1][1]) * q); }
    pen.stroke();
  };
  const show = (cell: HTMLElement, on: boolean) => { cell.toggleAttribute('data-shown', on); digitStyles.set(digitOf(cell), 'opacity', on ? '1' : '0'); };
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600,
    cellSize: 4, cellAspect: 0.62, glyphScale: 0.98, blend: 'off', sample: 'point', shade: 0, contrast: 1.24, ...state.current.look,
  });

  surface = mountSurface({
    host: element,
    outset: 16,
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    resolution: SCALE,
    onFail: () => { surface = null; digitStyles.restore(); cells().forEach(c => show(c, true)); },
    paint: ({ pen, w, h, now, still, box }) => {
      pen.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      const all = cells(), step = still ? 0 : Math.floor(now / 95), font = getComputedStyle(element).fontFamily || 'sans-serif';
      const since = now - okAt;
      if (phase === 'success') {
        const t = still ? 1 : clamp(since / SUCCESS_MS), cx = w / 2, cy = h / 2;
        all.forEach(c => show(c, false));
        const count = Math.max(1, okBoxes.length);
        // Phase A + B: tactile radial completion wave sweeps left-to-right across all cells, then draws them into the center.
        if (t < 0.68) {
          okBoxes.forEach((b, i) => {
            const start = count > 1 ? (i / (count - 1)) * 0.22 : 0;
            const wt = clamp((t - start) / 0.24);
            const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
            if (wt > 0 && wt < 1) {
              const r = Math.min(b.w, b.h) * (0.28 + 0.58 * outCubic(wt));
              pen.strokeStyle = grey(0.92 * (1 - wt) ** 1.5);
              pen.lineWidth = Math.max(1, 2.6 * (1 - wt * 0.65));
              pen.beginPath(); pen.arc(bcx, bcy, r, 0, Math.PI * 2); pen.stroke();
            }
            const qt = clamp((t - (0.14 + start * 0.65)) / 0.36);
            if (qt < 1 && ok[i]) {
              const q = qt * qt * qt;
              const liftScale = 1 + (wt > 0 && wt < 1 ? 0.14 * Math.sin(Math.PI * wt) : 0) - 0.66 * q;
              digit(pen, ok[i], b, 1, step, i, font, 1 - q ** 2.6, (cx - bcx) * q, (cy - bcy) * q, Math.max(0.25, liftScale));
            }
          });
        }
        // Phase C: crisp double-harmonic radial shockwave + precision check draw-in.
        const rt = clamp((t - 0.46) / 0.54);
        if (rt > 0 && rt < 1) {
          pen.strokeStyle = grey(0.75 * (1 - rt) ** 1.5);
          pen.lineWidth = Math.max(1, 3 * (1 - rt * 0.7));
          pen.beginPath(); pen.arc(cx, cy, 16 + 44 * outCubic(rt), 0, Math.PI * 2); pen.stroke();
          const rt2 = clamp((t - 0.54) / 0.46);
          if (rt2 > 0 && rt2 < 1) {
            pen.strokeStyle = grey(0.45 * (1 - rt2) ** 1.7);
            pen.lineWidth = 1.5;
            pen.beginPath(); pen.arc(cx, cy, 10 + 26 * outCubic(rt2), 0, Math.PI * 2); pen.stroke();
          }
        }
        check(pen, cx, cy + 1, house(clamp((t - 0.44) / 0.42)));
        return !still && t < 1;
      }
      let moving = false;
      const e = now - errAt;
      all.forEach((cell, i) => {
        const b = box(cell), ch = value[i];
        if (e < ERROR_MS && err[i]) {
          show(cell, false);
          const ep = clamp(e / ERROR_MS);
          // Crisp recoil fault-line flash on impact, followed by horizontal shear fracture dissolve.
          if (e >= 0 && e < 110) {
            const fp = e / 110;
            pen.fillStyle = grey(0.85 * (1 - fp));
            pen.fillRect(b.x + 2, b.y + b.h / 2 - 1, Math.max(2, b.w - 4), 2);
          }
          digit(pen, err[i], b, 1 - ep, step, i, font, (1 - ep) ** 1.25, 0, ep * ep * 4, 1, ep * 8);
          if (!still) moving = true;
          return;
        }
        if (ch) {
          const k = still ? 1 : (now - resolve[i]) / RESOLVE_MS;
          show(cell, k >= 0.7);
          if (k >= 1) return;
          if (!still) moving = true;
          if (k > 0) {
            digit(pen, ch, b, k, step, i, font, k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
            shutterFlash(pen, b, k);
          }
          return;
        }
        show(cell, false);
        if (focused && i === value.length && e >= ERROR_MS) {
          // The caret: a crisp breathing column of characters instead of a harsh cursor blink.
          const ph = (((now / 1500) % 1) + 1) % 1;
          const breath = still ? 0.65 : Math.sin(ph * Math.PI) ** 1.6;
          pen.fillStyle = grey(0.28 + 0.52 * breath);
          pen.beginPath(); pen.roundRect(b.x + b.w / 2 - 1.5, b.y + b.h / 2 - 11, 3, 22, 1.5); pen.fill();
          if (!still) moving = true;
        }
      });
      return moving;
    },
  });

  const later = (ms: number, run: () => void) => { timers.push(setTimeout(run, ms) as unknown as number); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const sync = () => {
    element.dataset.state = phase;
    if (phase === 'error') field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
    const active = focused && phase !== 'success' ? Math.min(value.length, length() - 1) : -1;
    cells().forEach((cell, i) => {
      digitOf(cell).textContent = value[i] ?? '';
      cell.toggleAttribute('data-active', i === active);
      if (!surface) show(cell, true);
      if (phase === 'success' && surface) { styles.set(cell, 'transition', 'opacity 200ms, scale 240ms cubic-bezier(.16, 1, .3, 1)'); styles.set(cell, 'opacity', '0'); styles.set(cell, 'scale', '.86'); }
      else { cell.style.removeProperty('opacity'); cell.style.removeProperty('scale'); }
    });
    if (field.value !== value) field.value = value;
    surface?.kick();
  };

  const accept = (raw: string) => {
    clearTimers();
    if (phase !== 'idle') { phase = 'idle'; okAt = -1e9; }
    err = ''; errAt = -1e9;
    const next = cleanCode(raw, length(), state.current.accept), now = kitNow(state);
    const list = cells(), quiet = reduced();
    let n = 0;
    for (let i = 0; i < next.length; i++) {
      if (next[i] !== value[i]) {
        const delay = stagger * n++;
        resolve[i] = quiet ? -1e9 : now + delay;
        if (!quiet && surface && list[i] && typeof list[i].animate === 'function') {
          list[i].animate([{ scale: '1' }, { scale: '1.055', offset: 0.34 }, { scale: '1' }], { duration: 185, delay, easing: 'cubic-bezier(.22, 1, .36, 1)' });
        }
      }
    }
    value = next;
    sync();
    if (next.length === length()) later(quiet || !surface ? 0 : RESOLVE_MS + stagger * Math.max(0, n - 1) + 80, () => state.current.onComplete?.(next));
    stagger = 0;
  };
  const verify = (good: boolean) => {
    clearTimers();
    const now = kitNow(state);
    if (good) {
      ok = value;
      okBoxes = surface ? cells().map(cell => surface!.box(cell)) : [];
      okAt = now; phase = 'success';
      sync();
      return;
    }
    err = value; errAt = reduced() || !surface ? now - ERROR_MS : now;
    phase = 'error';
    sync();
    if (!reduced() && typeof element.animate === 'function') {
      element.animate(
        [
          { translate: '0' },
          { translate: '-8px 0', offset: 0.14 },
          { translate: '7px 0', offset: 0.3 },
          { translate: '-5px 0', offset: 0.48 },
          { translate: '3px 0', offset: 0.68 },
          { translate: '-1.5px 0', offset: 0.84 },
          { translate: '0' },
        ],
        { duration: 320, easing: 'cubic-bezier(.36, .07, .19, .97)' },
      );
    }
    const wrong = value;
    later(reduced() || !surface ? 0 : ERROR_MS, () => { if (err === wrong) { err = ''; value = ''; sync(); } });
  };
  const clear = () => { clearTimers(); err = ''; errAt = -1e9; okAt = -1e9; value = ''; phase = 'idle'; sync(); };

  const onInput = () => accept(field.value);
  const onPaste = () => { stagger = 55; };
  const onFocus = () => { focused = true; sync(); };
  const onBlur = () => { focused = false; sync(); };
  field.addEventListener('input', onInput);
  field.addEventListener('paste', onPaste);
  field.addEventListener('focus', onFocus);
  field.addEventListener('blur', onBlur);
  if (field.value) accept(field.value); else sync();

  return handle(() => surface, state, () => { field.setAttribute('maxlength', String(length())); sync(); surface?.refresh(); }, {
    verify, clear,
    fill(code: string) { stagger = 55; accept(code); },
    get value() { return value; },
    get state() { return phase; },
  }, () => {
    clearTimers();
    field.removeEventListener('input', onInput);
    field.removeEventListener('paste', onPaste);
    field.removeEventListener('focus', onFocus);
    field.removeEventListener('blur', onBlur);
    digitStyles.restore();
    styles.restore();
    for (const el of made) el.remove();
    for (const cell of element.querySelectorAll<HTMLElement>(state.current.cells)) { cell.removeAttribute('data-shown'); cell.removeAttribute('data-active'); }
    delete element.dataset.state;
  });
}

export const CODE_INPUT_DEFAULTS = DEFAULTS;
