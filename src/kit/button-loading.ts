import type { GlyphFieldOptions } from '../field';
import { isGlyphFieldSupported } from '../field';
import { handle, hash, kitNow, mountSurface, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';

export interface ButtonLoadingOptions extends KitOptions {
  /** The idle label. Default: the label element's text. */
  text?: string;
  /** The element holding the label text. Default: the button itself. Pass it when the button also holds an icon. */
  label?: HTMLElement;
  /** Put a check (a crisp SVG) before the success label. Default true. */
  check?: boolean;
  /** Shake the button on failure (skipped under reduced motion). Default true. */
  shake?: boolean;
  /** A live region to announce each state in. Optional. */
  announce?: HTMLElement;
  /** An icon-only button's icon. Default: the first `svg` when the button has no text. One breathing cell stands in for it while loading, and a check while it shows success. */
  icon?: Element | null;
}

export type ButtonState = 'idle' | 'loading' | 'success' | 'error';

export interface ButtonLoadingHandle extends KitHandle<ButtonLoadingOptions> {
  /** Busy: the label decodes in, then a wave cycles each letter through glyphs until the next call. */
  start(label?: string): void;
  /** Decodes in the success label (with a check). */
  succeed(label?: string): void;
  /** Decodes in the failure label, with a short shake. */
  fail(label?: string): void;
  /** Back to the idle label. */
  reset(label?: string): void;
  readonly state: ButtonState;
}

const DEFAULTS = { check: true, shake: true };
const CHARSET = ' .:-=+*#%@', RAMP = 9;
const STAGGER = 22, SCRAMBLE = 160, PERIOD = 1040, CREST = 0.38;
const ICON_SUCCESS_MS = 210, ICON_ERROR_MS = 180;

/**
 * Cell geometry for a label: whole device pixels, 2:3 cells, and the device height a multiple of three, so a source of
 * two by three texels per cell lands every cell on its own texels.
 */
export function letterCells(fontSize: number, ratio: number) {
  const height = Math.max(3, 3 * Math.round((fontSize * ratio) / 3)), width = (height / 3) * 2;
  return { cw: width / ratio, ch: height / ratio, cellSize: height / ratio };
}

/** The glyph index (0 is none) for letter `i` at `k` ms into a state whose label decodes in, then waves while loading. */
export function letterGlyph(i: number, k: number, length: number, loading: boolean, still: boolean, seed = 0) {
  if (still) return 0;
  const decodeEnd = length * STAGGER + SCRAMBLE;
  if (k < decodeEnd) {
    const u = (k - i * STAGGER) / SCRAMBLE;
    if (u < 0) return 1 + Math.floor(hash(i + seed, Math.floor(k / 34)) * 3);
    if (u < 0.72) return 2 + Math.floor(hash(i + seed, Math.floor(k / 32)) * (RAMP - 1));
    if (u < 1) return 1 + Math.round((1 - (u - 0.72) / 0.28) * 5);
    return 0;
  }
  if (!loading) return 0;
  const p = ((((k - decodeEnd) / PERIOD - i * 0.085) % 1) + 1) % 1;
  if (p >= CREST) return 0;
  // Asymmetric energetic crest: rises briskly and tapers cleanly back into the crisp letter.
  const q = p / CREST;
  return 1 + Math.round((RAMP - 1) * Math.sin(Math.PI * q ** 0.82) ** 0.78);
}

const EASE = 'cubic-bezier(.16, 1, .3, 1)';
const SHAKE_EASE = 'cubic-bezier(.36, .07, .19, .97)';
const CHECK = '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/**
 * A button whose label cycles through characters while its request runs, then decodes into the result.
 * The width never changes: it grows to the widest label it has shown and holds there until `destroy()`.
 * An icon-only button keeps its icon: while loading one cell over it breathes through the glyphs, and success swaps in a check.
 */
export function buttonLoading(button: HTMLElement, options: ButtonLoadingOptions = {}): ButtonLoadingHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper();
  const label = state.current.label ?? button;
  const idle = state.current.text ?? (label.textContent ?? '').trim();
  const original = [...label.childNodes];
  const icon = state.current.icon !== undefined ? state.current.icon : idle ? null : (button.querySelector('svg') as Element | null);
  const named = button.getAttribute('aria-label');
  let phase: ButtonState = 'idle', text = idle, at = -1e9, widest = 0, surface: Surface | null = null;
  let cell = { cw: 9, ch: 15, cellSize: 15 };
  let ringAnim: Animation | null = null, checkAnim: Animation | null = null, shakeAnim: Animation | null = null;
  const spoken = srOnly(idle);
  const letters = document.createElement('span');
  // A crisp check: before the success label, or in place of the icon.
  const check = document.createElement('span');
  check.setAttribute('aria-hidden', 'true');
  check.dataset.asciiCheck = '';
  check.innerHTML = CHECK;
  // Tactile radial completion shockwave hugging the button's own border-radius in currentColor.
  const ring = document.createElement('span');
  ring.setAttribute('aria-hidden', 'true');
  ring.dataset.asciiRing = '';
  ring.style.cssText = 'position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;box-sizing:border-box;border:1.5px solid currentColor';

  const measure = () => {
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    cell = letterCells(parseFloat(getComputedStyle(label).fontSize) || 15, ratio);
  };
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: CHARSET, font: '"Geist Mono", ui-monospace, monospace', fontWeight: 600,
    cellSize: cell.cellSize, cellAspect: 2 / 3, glyphScale: 0.98, blend: 'off', sample: 'point', shade: 0, contrast: 1.08,
    ...state.current.look,
  });
  const showCheck = (on: boolean, quiet: boolean) => {
    checkAnim?.cancel?.(); checkAnim = null;
    const fade = quiet ? 'none' : `opacity 160ms ${EASE} ${on ? 100 : 0}ms, scale 260ms ${EASE} ${on ? 100 : 0}ms`;
    check.style.transition = fade;
    check.style.opacity = on ? '1' : '0';
    check.style.scale = on ? '1' : '.5';
    if (!icon) { check.style.width = on ? '1.1em' : '0'; check.style.marginRight = on ? '.45em' : '0'; }
    if (on && !quiet && typeof check.animate === 'function') {
      checkAnim = check.animate(
        [{ opacity: '0', scale: '0.42' }, { opacity: '1', scale: '1.14', offset: 0.56 }, { opacity: '1', scale: '0.96', offset: 0.82 }, { opacity: '1', scale: '1' }],
        { duration: 340, easing: EASE },
      ) ?? null;
    }
    if (icon && 'style' in icon) {
      const away = phase !== 'idle' && phase !== 'error';
      styles.set(icon as HTMLElement, 'transition', fade.replace(/ 100ms/g, ''));
      styles.set(icon as HTMLElement, 'opacity', away ? (quiet && phase === 'loading' ? '.4' : '0') : '1');
      styles.set(icon as HTMLElement, 'scale', away && !quiet ? '.6' : '1');
    }
  };
  const layout = () => {
    if (icon) {
      letters.replaceChildren();
      if (surface) letters.appendChild(surface.canvas);
      letters.style.width = `${cell.cw}px`;
      letters.style.height = `${cell.ch}px`;
      return;
    }
    const shown = [...text];
    // The canvas stays where it is; only the letter spans are swapped, so the field never leaves the page.
    for (const old of [...letters.children]) if (old.tagName === 'SPAN') old.remove();
    const canvas = surface && surface.canvas.parentElement === letters ? surface.canvas : null;
    for (const [i, ch] of shown.entries()) {
      const span = document.createElement('span');
      span.textContent = ch;
      span.style.cssText = `position:absolute;top:0;left:${i * cell.cw}px;width:${cell.cw}px;height:${cell.ch}px;line-height:${cell.ch}px;text-align:center`;
      if (canvas) letters.insertBefore(span, canvas); else letters.appendChild(span);
    }
    if (surface && !canvas) letters.appendChild(surface.canvas);
    letters.style.width = `${shown.length * cell.cw}px`;
    letters.style.height = `${cell.ch}px`;
    spoken.textContent = text;
    // Hold the widest width seen so far, so the button never shrinks between states.
    widest = Math.max(widest, button.offsetWidth);
    if (widest) styles.set(button, 'min-width', `${widest}px`);
  };

  const supported = typeof document !== 'undefined' && isGlyphFieldSupported();
  if (supported) {
    measure();
    letters.setAttribute('aria-hidden', 'true');
    const centred = 'position:absolute;left:50%;top:50%;translate:-50% -50%;pointer-events:none';
    if (getComputedStyle(button).position === 'static') styles.set(button, 'position', 'relative');
    if (icon) {
      letters.style.cssText = centred;
      check.style.cssText = `${centred};display:grid;place-items:center;opacity:0;scale:.5`;
      button.appendChild(ring); button.appendChild(letters); button.appendChild(check);
    } else {
      letters.style.cssText = 'display:inline-block;vertical-align:middle;position:relative;white-space:pre';
      check.style.cssText = 'display:inline-grid;place-items:center;vertical-align:middle;overflow:hidden;width:0;opacity:0;scale:.5';
      label.replaceChildren(spoken, check, letters);
      button.appendChild(ring);
    }
    layout();
  }
  surface = !supported ? null : mountSurface({
    host: letters,
    look,
    ink: () => state.current.ink ?? getComputedStyle(label).color,
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    // Two by three texels per cell, so the cell centre samples only its own texels.
    resolution: (w, h) => [Math.max(2, Math.round(w / cell.cw) * 2), Math.max(3, Math.round(h / cell.ch) * 3)],
    onFail: () => {
      surface = null; letters.remove(); check.remove(); ring.remove(); styles.restore();
      if (!icon) { label.replaceChildren(...original); label.textContent = text; }
    },
    paint: ({ pen, now, still }) => {
      const k = Math.max(0, now - at);
      if (icon) {
        if (still) return false;
        if (phase === 'loading') {
          // Crisp dual-harmonic active cell pulse: energetic rise, luminous peak hold, clean recoil trough.
          const ph = ((k / 660) % 1 + 1) % 1;
          const wave = Math.sin(Math.PI * ph ** 0.78) ** 1.15;
          const g = 2 + Math.round((RAMP - 2) * wave);
          const v = Math.round((g / RAMP) * 255);
          pen.fillStyle = `rgb(${v} ${v} ${v})`;
          pen.fillRect(0, 0, 2, 3);
          return true;
        }
        if (phase === 'success' && k < ICON_SUCCESS_MS) {
          // Tactile radial flash settle handing off into the SVG check.
          const u = k / ICON_SUCCESS_MS;
          const g = Math.max(1, Math.round(RAMP * (1 - u) ** 1.4));
          const v = Math.round((g / RAMP) * 255);
          pen.fillStyle = `rgb(${v} ${v} ${v})`;
          pen.fillRect(0, 0, 2, 3);
          return true;
        }
        if (phase === 'error' && k < ICON_ERROR_MS) {
          // Crisp mechanical recoil burst before restoring the icon.
          const u = k / ICON_ERROR_MS;
          const g = Math.max(1, Math.round(RAMP * (1 - u) ** 1.7));
          const v = Math.round((g / RAMP) * 255);
          pen.fillStyle = `rgb(${v} ${v} ${v})`;
          pen.fillRect(0, 0, 2, 3);
          return true;
        }
        return false;
      }
      // Only the letters: the field's own canvas sits in the same box and must never be hidden with them.
      const spans = [...letters.children].filter(el => el.tagName === 'SPAN') as HTMLElement[];
      if (still) {
        for (let i = 0; i < spans.length; i++) spans[i].style.visibility = '';
        return false;
      }
      const n = spans.length;
      let busy = phase === 'loading';
      if (phase === 'success') {
        // Directional completion flash wave sweeping left-to-right from the landed check across every letter.
        const waveEnd = n * 24 + 210;
        if (k < waveEnd) busy = true;
        for (let i = 0; i < n; i++) {
          const blank = text[i] === ' ';
          const u = (k - i * 24) / 210;
          let g = 0;
          if (!blank && u < 1) {
            if (u < 0) g = 1 + Math.floor(hash(i + 7, Math.floor(k / 36)) * 2);
            else if (u < 0.45) g = Math.min(RAMP, 6 + Math.round(3 * Math.sin(Math.PI * (u / 0.45))));
            else g = Math.max(0, Math.round((RAMP - 2) * (1 - (u - 0.45) / 0.55) ** 1.5));
          }
          spans[i].style.visibility = g && !blank ? 'hidden' : '';
          if (!g || blank) continue;
          const v = Math.round((g / RAMP) * 255);
          pen.fillStyle = `rgb(${v} ${v} ${v})`;
          pen.fillRect(i * 2, 0, 2, 3);
        }
        return busy;
      }
      const decodeEnd = n * STAGGER + SCRAMBLE;
      if (k < decodeEnd) busy = true;
      for (let i = 0; i < n; i++) {
        const blank = text[i] === ' ';
        let g = letterGlyph(i, k, n, phase === 'loading', false, text.length);
        // Crisp high-energy recoil impulse right on error impact before snapping into the retry label.
        if (phase === 'error' && !blank && k < 95) g = Math.max(g, RAMP - Math.floor((k / 95) * 3));
        spans[i].style.visibility = g && !blank ? 'hidden' : '';
        if (!g || blank) continue;
        const v = Math.round((g / RAMP) * 255);
        pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(i * 2, 0, 2, 3);
      }
      return busy;
    },
  });

  if (supported && !surface) { letters.remove(); check.remove(); ring.remove(); if (!icon) label.replaceChildren(...original); styles.restore(); }

  const show = (next: ButtonState, value: string) => {
    phase = next;
    text = icon ? '' : value;
    button.dataset.state = next;
    if (next === 'loading') button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
    if (icon && named !== null) button.setAttribute('aria-label', next === 'idle' ? named : value);
    if (state.current.announce) state.current.announce.textContent = next === 'idle' ? '' : value;
    if (!surface) { if (!icon) label.textContent = value; return; }
    at = kitNow(state);
    const quiet = surface.still();
    ringAnim?.cancel?.(); ringAnim = null;
    shakeAnim?.cancel?.(); shakeAnim = null;
    showCheck(next === 'success' && (!!icon || !!state.current.check), quiet);
    layout();
    surface.kick();
    if (next === 'success' && !quiet && typeof ring.animate === 'function') {
      ringAnim = ring.animate(
        [{ opacity: '0.58', scale: '0.97' }, { opacity: '0.24', scale: '1.035', offset: 0.45 }, { opacity: '0', scale: '1.08' }],
        { duration: 420, easing: EASE },
      ) ?? null;
    }
    if (next === 'error' && state.current.shake && !quiet && typeof button.animate === 'function') {
      shakeAnim = button.animate(
        [
          { translate: '0', scale: '1' },
          { translate: '-6px 0', scale: '0.985', offset: 0.14 },
          { translate: '5px 0', scale: '0.995', offset: 0.34 },
          { translate: '-3.5px 0', scale: '1', offset: 0.56 },
          { translate: '1.5px 0', offset: 0.78 },
          { translate: '0', scale: '1' },
        ],
        { duration: 300, easing: SHAKE_EASE },
      ) ?? null;
    }
  };

  return handle(() => surface, state, () => { if (!surface) return; measure(); layout(); surface.refresh(); }, {
    start(value = icon ? named ?? '' : `${idle}…`) { show('loading', value); },
    succeed(value = 'Done') { show('success', value); },
    fail(value = 'Retry') { show('error', value); },
    reset(value = icon ? named ?? '' : idle) { show('idle', value); },
    get state() { return phase; },
  }, () => {
    ringAnim?.cancel?.(); checkAnim?.cancel?.(); shakeAnim?.cancel?.();
    if (surface) {
      letters.remove(); check.remove(); ring.remove();
      if (!icon) label.replaceChildren(...original);
    }
    if (icon && named !== null) button.setAttribute('aria-label', named);
    delete button.dataset.state;
    button.removeAttribute('aria-busy');
    styles.restore();
  });
}

export const BUTTON_LOADING_DEFAULTS = DEFAULTS;
