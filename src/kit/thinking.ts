import type { GlyphFieldOptions } from '../field';
import { clamp, handle, hash, house, kitNow, mountSurface, prefersReduced, smoothstep, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { resolveCharset } from '../studio/characters';

export type ThinkingState = 'thinking' | 'streaming' | 'done';
export type ThinkingIndicatorStyle = 'braille' | 'lattice' | 'wave' | 'orbit';

export interface ThinkingOptions extends KitOptions {
  /** The status element: `Thinking…` while a wave of rolling characters runs through it, then `Thought for 2s`. */
  label?: HTMLElement | null;
  /** Optional host element for Asciify's HiDPI optical reasoning matrix (`braille`, `lattice`, `wave`, or `orbit`) that pulses while thinking and crystallizes cleanly when settled. */
  indicator?: HTMLElement | null;
  /** Optical style for `indicator`. Default `'braille'`. */
  style?: ThinkingIndicatorStyle;
  /** Optional luminous peak accent for `indicator` wave crests (CSS color). */
  accent?: string;
  /** The status texts. */
  labels?: { thinking?: string; done?: (seconds: number) => string };
  /** Start thinking at once. Default true; false waits for `think()`. */
  start?: boolean;
  /** Ms between one word of the answer and the next fading in. Default 38. */
  stagger?: number;
  /** Ms one character of the label takes to roll through its glyphs and back. Default 520. */
  roll?: number;
  /** Ms between neighbouring characters as the wave runs across the label. Default 55. */
  wave?: number;
  /** Glyphs the label rolls through. Default `#%*+=-:`, or the `charset`'s characters when one is given. */
  glyphs?: string;
  /** Called on each state change; `seconds` is how long it thought, once known. For a status you render yourself. */
  onState?: (state: ThinkingState, seconds: number) => void;
  /** @deprecated The dot bands were removed in 4.17; ignored. */
  lines?: number;
  /** @deprecated The dotted rule was removed in 4.17; ignored. */
  rule?: boolean;
}

export interface ThinkingHandle extends KitHandle<ThinkingOptions> {
  /** Clears the answer and thinks again, as for Regenerate. */
  think(): void;
  /** Writes the answer, word by word, as the label settles. Pass a string or an async iterable of chunks. Resolves when it has settled. */
  stream(text: string | AsyncIterable<string>): Promise<void>;
  readonly state: ThinkingState;
}

const DEFAULTS = { start: true, stagger: 38, roll: 520, wave: 55, glyphs: '#%*+=-:', style: 'braille' as ThinkingIndicatorStyle, accent: '' };
const BRAILLE_RAMP = ['⠀', '⠁', '⠃', '⠇', '⡇', '⣇', '⣧', '⣷', '⣿'];
const LATTICE_RAMP = ['·', ':', '-', '=', '+', '∗', '#'];
const WAVE_RAMP = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
const ORBIT_RAMP = ['·', ':', '+', '∗', '@'];
const rolled = new Map<string, string[]>();
/** The glyphs a roll runs through: the `charset`'s, when one is given, else `glyphs`. Split by code point, so kanji roll whole. */
const rollGlyphs = (o: { glyphs: string; charset?: string }) => {
  const key = o.charset ? resolveCharset(o.charset)!.replace(/\s/g, '') || o.glyphs : o.glyphs;
  let list = rolled.get(key);
  if (!list) rolled.set(key, (list = [...key]));
  return list;
};
const WORD_MS = 260, REST_MS = 420;
const thinkingLabel = 'Thinking…';
const doneLabel = (s: number) => `Thought for ${s}s`;

/**
 * The thinking state of an assistant reply. While the model thinks, a wave runs through the status label: each letter in
 * turn rolls up through glyphs and lands back on itself, in the label's own font. When the answer starts, every letter rolls
 * once more into `Thought for 2s`, and the answer fades in word by word.
 */
export function thinking(element: HTMLElement, options: ThinkingOptions = {}): ThinkingHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper();
  const original = [...element.childNodes];
  const host = state.current.label ?? null;
  const indicatorHost = state.current.indicator ?? null;
  const labelOriginal = host ? [...host.childNodes] : [];
  let phase: ThinkingState = 'done', took = 0, started = 0, settledAt = -1e9, run = 0, written = '';
  let surface: Surface | null = null;

  // HiDPI Retina 2D optical reasoning matrix (`braille | lattice | wave | orbit`) mounted inside `indicator`.
  let indCanvas: HTMLCanvasElement | null = null, indCtx: CanvasRenderingContext2D | null = null, indRaf = 0;
  let indSettle = state.current.start ? 0 : 1, indLast = 0;
  const paintIndicator = (now: number) => {
    if (!indCanvas || !indCtx || !indicatorHost) return false;
    const w = Math.max(24, indicatorHost.clientWidth || 56), h = Math.max(16, indicatorHost.clientHeight || 22);
    const dpr = Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1));
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (indCanvas.width !== pw || indCanvas.height !== ph) { indCanvas.width = pw; indCanvas.height = ph; }
    const dt = indLast ? Math.min(0.05, Math.max(0.004, (now - indLast) / 1000)) : 1 / 60;
    indLast = now;
    const active = phase === 'thinking' && !quiet();
    const targetSettle = active ? 0 : 1;
    indSettle += (targetSettle - indSettle) * (1 - Math.exp(-dt * (active ? 8 : 4.2)));
    if (Math.abs(targetSettle - indSettle) < 0.003) indSettle = targetSettle;

    const ctx = indCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ink = state.current.ink || (typeof getComputedStyle === 'function' ? getComputedStyle(indicatorHost).color : '') || '#d4d4d8';
    const accent = state.current.accent || '#f8f7f3';
    const t = now / 1000;
    const style = state.current.style ?? 'braille';
    const liveAmt = 1 - indSettle;

    if (style === 'braille') {
      const cols = Math.max(4, Math.min(7, Math.round(w / 9))), rows = h >= 20 ? 2 : 1;
      const cw = w / cols, ch = h / rows;
      const fs = Math.max(11, Math.min(14, ch * 1.02));
      ctx.font = `500 ${fs}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
      const fx1 = cx + Math.cos(t * 2.2) * (cols * 0.36);
      const fy1 = cy + Math.sin(t * 1.7) * (rows * 0.35);
      const fx2 = cx - Math.sin(t * 1.9 + 1.1) * (cols * 0.34);
      const fy2 = cy + Math.cos(t * 2.4) * (rows * 0.32);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const d1 = Math.hypot(c - fx1, (r - fy1) * 1.4);
          const d2 = Math.hypot(c - fx2, (r - fy2) * 1.4);
          const wave = 0.5 + 0.5 * Math.sin(c * 1.05 - t * 4.4 + Math.sin(r * 1.6 + t * 2.1));
          const focus = Math.exp(-d1 * d1 * 0.42) * 0.92 + Math.exp(-d2 * d2 * 0.48) * 0.72;
          const liveE = clamp(wave * 0.44 + focus * 0.76, 0.14, 1);
          const dc = Math.hypot((c - cx) / Math.max(1, cols * 0.38), (r - cy) * 1.2);
          const calmE = Math.exp(-dc * dc * 1.6) * 0.68 + 0.22;
          const e = liveE * liveAmt + calmE * indSettle;
          const idx = Math.min(BRAILLE_RAMP.length - 1, Math.max(1, Math.round(e * (BRAILLE_RAMP.length - 1))));
          const hot = e > 0.58;
          ctx.fillStyle = hot ? accent : ink;
          ctx.globalAlpha = clamp(0.42 + e * 0.58, 0.36, 1);
          ctx.fillText(BRAILLE_RAMP[idx], (c + 0.5) * cw, (r + 0.5) * ch + 0.5);
        }
      }
    } else if (style === 'lattice') {
      const cols = Math.max(5, Math.min(9, Math.round(w / 8.5))), rows = h >= 20 ? 2 : 1;
      const cw = w / cols, ch = h / rows;
      const fs = Math.max(9, Math.min(12.5, ch * 0.86));
      ctx.font = `500 ${fs}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const w1 = Math.sin((c - cx) * 0.95 - t * 4.2 + r * 0.8);
          const w2 = Math.cos((c - cx) * 0.65 + t * 2.8 - r * 1.1);
          const liveE = clamp(0.5 + 0.5 * (w1 * 0.58 + w2 * 0.42), 0, 1);
          const center = Math.abs(c - cx) < 0.75;
          const calmE = center ? 0.82 : 0.12;
          const e = liveE * liveAmt + calmE * indSettle;
          const idx = Math.min(LATTICE_RAMP.length - 1, Math.floor(e * LATTICE_RAMP.length));
          const chGlyph = indSettle > 0.85 && center && r === 0 ? '∗' : LATTICE_RAMP[idx];
          ctx.fillStyle = (e > 0.66 || (indSettle > 0.8 && center)) ? accent : ink;
          ctx.globalAlpha = clamp(0.24 + e * 0.76, 0.22, 1);
          ctx.fillText(chGlyph, (c + 0.5) * cw, (r + 0.5) * ch + 0.5);
        }
      }
    } else if (style === 'wave') {
      const cols = Math.max(5, Math.min(9, Math.round(w / 7.5)));
      const cw = w / cols;
      const fs = Math.max(10, Math.min(15, h * 0.76));
      ctx.font = `500 ${fs}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      const cx = (cols - 1) / 2;
      for (let c = 0; c < cols; c++) {
        const env = 1 - Math.abs(c - cx) / Math.max(1, cols * 0.62);
        const h1 = 0.5 + 0.5 * Math.sin(c * 0.85 - t * 5.2);
        const h2 = 0.5 + 0.5 * Math.sin(c * 1.45 + t * 3.1);
        const liveE = clamp((h1 * 0.6 + h2 * 0.4) * (0.45 + 0.55 * env), 0.08, 1);
        const calmE = Math.abs(c - cx) < 0.8 ? 0.28 : 0.1;
        const e = liveE * liveAmt + calmE * indSettle;
        const idx = Math.min(WAVE_RAMP.length - 1, Math.floor(e * WAVE_RAMP.length));
        ctx.fillStyle = e > 0.65 && liveAmt > 0.15 ? accent : ink;
        ctx.globalAlpha = clamp(0.32 + e * 0.68, 0.28, 1);
        ctx.fillText(WAVE_RAMP[idx], (c + 0.5) * cw, h * 0.54);
      }
    } else {
      // 'orbit': 3D projected rotating ASCII orbital knot
      const pts: { x: number; y: number; z: number }[] = [];
      const count = 14;
      const rx = w * 0.36, ry = h * 0.34;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + t * (1.8 + 0.8 * liveAmt);
        const x0 = Math.cos(a), y0 = Math.sin(a) * 0.55, z0 = Math.sin(a * 2 + t * 1.4) * 0.55 * liveAmt;
        const tilt = 0.65 * liveAmt;
        const y1 = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
        const z1 = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
        const scale = 1 / (2.2 - z1 * 0.7);
        pts.push({ x: w * 0.5 + x0 * rx * scale * 2.1, y: h * 0.5 + y1 * ry * scale * 2.2, z: z1 });
      }
      pts.sort((a, b) => a.z - b.z);
      ctx.font = `500 ${Math.max(8.5, Math.min(11.5, h * 0.52))}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      for (const p of pts) {
        const depth = clamp((p.z + 0.9) / 1.8, 0, 1);
        const idx = Math.min(ORBIT_RAMP.length - 1, Math.floor(depth * ORBIT_RAMP.length));
        ctx.fillStyle = depth > 0.68 ? accent : ink;
        ctx.globalAlpha = (0.24 + depth * 0.76) * (0.42 + 0.58 * liveAmt);
        ctx.fillText(ORBIT_RAMP[idx], p.x, p.y + 0.5);
      }
      if (indSettle > 0.2) {
        ctx.font = `600 ${Math.max(11, Math.min(14, h * 0.68))}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
        ctx.fillStyle = accent;
        ctx.globalAlpha = indSettle * 0.92;
        ctx.fillText('∗', w * 0.5, h * 0.54);
      }
    }
    ctx.globalAlpha = 1;
    return active || Math.abs(targetSettle - indSettle) > 0.004;
  };
  const kickIndicator = () => {
    if (!indCanvas || !indCtx) return;
    if (indRaf) return;
    const step = () => {
      indRaf = 0;
      const more = paintIndicator(kitNow(state));
      if (more && typeof requestAnimationFrame === 'function') indRaf = requestAnimationFrame(step);
      else indLast = 0;
    };
    if (typeof requestAnimationFrame === 'function') indRaf = requestAnimationFrame(step);
    else paintIndicator(kitNow(state));
  };
  if (indicatorHost && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    let ctx2d: CanvasRenderingContext2D | null = null;
    try { ctx2d = c.getContext('2d'); } catch { ctx2d = null; }
    if (ctx2d) {
      indCanvas = c;
      indCtx = ctx2d;
      c.setAttribute('aria-hidden', 'true');
      c.dataset.asciiKit = '';
      c.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
      indicatorHost.replaceChildren(c);
      paintIndicator(kitNow(state));
    }
  }
  // The label: a live copy for screen readers, and one span per character the field rolls.
  const live = host ? srOnly('', true) : null;
  const chars = document.createElement('span');
  let text = '', previous = '';
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', charset: ' .:-=+*#%@', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
    cellSize: 2, cellAspect: 0.66, glyphScale: 1, shade: 0.2, contrast: 1.1, ...state.current.look,
  });
  const quiet = () => state.current.reducedMotion ?? prefersReduced();
  const setLabel = (next: string, settle: boolean) => {
    previous = text; text = next;
    if (!host) return;
    if (live) live.textContent = next;
    if (!surface) { host.textContent = next; return; }
    chars.replaceChildren(...[...next].map(ch => Object.assign(document.createElement('span'), { textContent: ch })));
    settledAt = settle ? kitNow(state) : -1e9;
    surface.kick();
  };

  // When a HiDPI optical `indicator` matrix is mounted, keep `label` razor-crisp native typography (zero cellSize:2 WebGL smudge!).
  if (host && !indicatorHost) {
    surface = mountSurface({
      host,
      look,
      ink: () => state.current.ink ?? getComputedStyle(host).color,
      kit: state,
      reducedMotion: () => state.current.reducedMotion,
      resolution: 2,
      onFail: () => { surface = null; host.textContent = text; styles.restore(); },
      paint: ({ pen, now, still, box, scale }) => {
        const style = getComputedStyle(chars), size = parseFloat(style.fontSize) || 14;
        const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        pen.setTransform(scale, 0, 0, scale, 0, 0);
        pen.textAlign = 'center'; pen.textBaseline = 'alphabetic'; pen.font = font;
        const metric = pen.measureText('x'), ascent = metric.fontBoundingBoxAscent || size * 0.8, descent = metric.fontBoundingBoxDescent || size * 0.2;
        const o = state.current, cells = [...chars.children] as HTMLElement[];
        // While thinking the wave loops: it crosses the label, rests, and crosses again. Settling rolls every letter once.
        const settling = now - settledAt < o.roll + cells.length * o.wave;
        const period = cells.length * o.wave + o.roll + REST_MS;
        let moving = false;
        cells.forEach((cell, i) => {
          let p = 1;
          if (!still && settling) p = clamp((now - settledAt - i * o.wave) / o.roll);
          else if (!still && phase === 'thinking') { const local = ((now - started) % period) - i * o.wave; p = local < 0 || local > o.roll ? 1 : local / o.roll; }
          const opacity = p < 1 ? smoothstep(0.7, 1, p).toFixed(3) : '';
          if (cell.style.opacity !== opacity) cell.style.opacity = opacity;
          if (p >= 1 || !cell.textContent?.trim()) return;
          moving = true;
          const b = box(cell), mid = b.y + (b.h - ascent - descent) / 2 + ascent, x = b.x + b.w / 2;
          // Settling runs from the old letter to the new one; the wave runs from a letter back to itself.
          const from = settling ? (previous[i] ?? ' ') : cell.textContent, to = cell.textContent;
          const column = [from, ...Array.from({ length: 3 }, (_, j) => rollGlyphs(o)[Math.floor(hash(j + i * 7, Math.floor(started)) * rollGlyphs(o).length)] ?? ''), to];
          const offset = house(p) * (column.length - 1) * b.h;
          pen.save();
          pen.beginPath(); pen.rect(b.x - 2, b.y, b.w + 4, b.h); pen.clip();
          pen.globalAlpha = 1 - smoothstep(0.7, 1, p);
          column.forEach((glyph, j) => {
            const y = mid + j * b.h - offset;
            if (y < b.y - b.h || y > b.y + b.h * 2) return;
            const letter = j === 0 || j === column.length - 1;
            pen.font = letter ? font : `600 ${size * 0.86}px "Geist Mono", ui-monospace, monospace`;
            pen.fillStyle = letter ? '#fff' : '#d0d0d0';
            pen.fillText(glyph, x, y);
          });
          pen.restore();
        });
        pen.globalAlpha = 1;
        return moving || (!still && (phase === 'thinking' || settling));
      },
    });
    if (surface && live) {
      styles.set(chars, 'display', 'inline-flex');
      styles.set(chars, 'white-space', 'pre');
      chars.setAttribute('aria-hidden', 'true');
      host.replaceChildren(live, chars, surface.canvas);
    }
  }

  const words = document.createElement('span');
  const think = () => {
    run++;
    phase = 'thinking';
    started = kitNow(state);
    written = '';
    words.replaceChildren();
    element.replaceChildren(words);
    element.setAttribute('aria-busy', 'true');
    setLabel(state.current.labels?.thinking ?? thinkingLabel, false);
    state.current.onState?.('thinking', 0);
    surface?.kick();
    kickIndicator();
  };

  /** Adds whole words as spans that fade in one after another. */
  let shown = 0, firstAt = 0;
  const addWords = (chunk: string) => {
    const fade = !quiet() && !(surface?.still() ?? false);
    for (const part of chunk.match(/\s+|\S+/g) ?? []) {
      if (/^\s/.test(part)) { words.append(part); continue; }
      const span = document.createElement('span');
      span.textContent = part;
      if (fade) {
        styles.set(span, 'opacity', '0');
        const delay = Math.max(0, shown * state.current.stagger - (kitNow(state) - firstAt));
        styles.set(span, 'transition', `opacity ${WORD_MS}ms cubic-bezier(.16, 1, .3, 1) ${Math.round(delay)}ms`);
        requestAnimationFrame(() => requestAnimationFrame(() => span.style.setProperty('opacity', '1')));
      }
      shown++;
      words.appendChild(span);
    }
  };

  const stream = async (input: string | AsyncIterable<string>) => {
    if (phase !== 'thinking') think();
    const id = run;
    shown = 0;
    let pending = '';
    const begin = () => {
      if (phase !== 'thinking') return;
      phase = 'streaming';
      firstAt = kitNow(state);
      took = Math.max(1, Math.round((firstAt - started) / 1000));
      setLabel((state.current.labels?.done ?? doneLabel)(took), true);
      state.current.onState?.('streaming', took);
    };
    const feed = (chunk: string, last: boolean) => {
      pending += chunk;
      const cut = last ? pending.length : pending.search(/\s\S*$/) + 1;
      if (cut <= 0) return;
      begin();
      written += pending.slice(0, cut);
      addWords(pending.slice(0, cut));
      pending = pending.slice(cut);
    };
    if (typeof input === 'string') feed(input, true);
    else {
      for await (const chunk of input) { if (id !== run) return; feed(chunk, false); }
      if (id !== run) return;
      feed('', true);
    }
    begin();
    const left = quiet() ? 0 : Math.max(0, shown * state.current.stagger - (kitNow(state) - firstAt)) + WORD_MS;
    await new Promise(resolve => setTimeout(resolve, left));
    if (id !== run) return;
    phase = 'done';
    element.setAttribute('aria-busy', 'false');
    state.current.onState?.('done', took);
    surface?.kick();
    kickIndicator();
  };

  if (state.current.start) think();

  const result = handle(() => surface, state, () => { surface?.refresh(); kickIndicator(); }, {
    think,
    stream,
    get state() { return phase; },
  }, () => {
    run++;
    if (indRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(indRaf); indRaf = 0; }
    indCanvas?.remove(); indCanvas = null; indCtx = null;
    styles.restore();
    element.removeAttribute('aria-busy');
    if (written) element.textContent = written;
    else element.replaceChildren(...original);
    if (host) { if (text) host.textContent = text; else host.replaceChildren(...labelOriginal); }
  });
  if (indCanvas) {
    let alive = true;
    const origDestroy = result.destroy;
    Object.defineProperty(result, 'supported', { get: () => alive, enumerable: true, configurable: true });
    result.destroy = () => { alive = false; origDestroy(); };
  }
  return result;
}

export const THINKING_DEFAULTS = DEFAULTS;
