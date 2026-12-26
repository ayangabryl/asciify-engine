import type { GlyphFieldOptions } from '../field';
import { watchTheme } from '../field/field-gl';
import { clamp, handle, hash, house, isDark, kitNow, mountSurface, pickInk, prefersReduced, smoothstep, srOnly, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';
import { injectStyle } from './capture';
import { resolveCharset } from '../studio/characters';
import { observeVisible } from './wave2-gl';

export type ThinkingState = 'thinking' | 'streaming' | 'done';
export type ThinkingIndicatorStyle = 'pulse' | 'matrix' | 'spectrum' | 'scan' | 'braille' | 'lattice' | 'wave' | 'orbit';

export interface ThinkingOptions extends KitOptions {
  /** The status element: `Thinking…` while reasoning (with optical specular shimmer when `indicator` is mounted), then `Thought for 2s`. */
  label?: HTMLElement | null;
  /** Optional host element for Asciify's HiDPI optical reasoning field (`pulse`, `matrix`, `spectrum`, `scan`, plus legacy aliases `braille`, `lattice`, `wave`, `orbit`) — adapts seamlessly from inline badges to full-width edge-feathered darkroom ribbons. */
  indicator?: HTMLElement | null;
  /** Optional host element for live rolling chain-of-thought whispers pushed via `handle.thought(line)`. */
  thought?: HTMLElement | null;
  /** Optical style for `indicator`. Default `'pulse'`. */
  style?: ThinkingIndicatorStyle;
  /** Optional luminous peak accent for `indicator` wave crests (CSS color). */
  accent?: string;
  /** Specular light sweep across `label` while thinking (used when `indicator` is mounted). Default true. */
  shimmer?: boolean;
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
  /** Updates the live rolling thought whisper inside `thought` while reasoning. */
  thought(line: string): void;
  /** Writes the answer, word by word, as the label settles. Pass a string or an async iterable of chunks. Resolves when it has settled. */
  stream(text: string | AsyncIterable<string>): Promise<void>;
  readonly state: ThinkingState;
}

const DEFAULTS = { start: true, stagger: 38, roll: 520, wave: 55, glyphs: '#%*+=-:', style: 'pulse' as ThinkingIndicatorStyle, accent: '', shimmer: true };
const BRAILLE_RAMP = ['⠀', '⠁', '⠃', '⠇', '⡇', '⣇', '⣧', '⣷', '⣿'];
const SHIMMER_CSS = `
:where([data-ascii-thinking="true"]){background:linear-gradient(105deg,var(--ascii-think-base,rgb(164 166 176 / 0.58)) 28%,var(--ascii-think-shine,currentColor) 50%,var(--ascii-think-base,rgb(164 166 176 / 0.58)) 72%);background-size:240% 100%;-webkit-background-clip:text;background-clip:text;color:transparent !important;animation:ascii-think-shimmer 2.1s linear infinite}
@keyframes ascii-think-shimmer{from{background-position:120% 0}to{background-position:-120% 0}}
:where([data-ascii-thought]){transition:opacity 110ms cubic-bezier(.2,0,.2,1)}
:where([data-ascii-thought="swap"]){opacity:0}
@media (prefers-reduced-motion: reduce){:where([data-ascii-thinking="true"]){animation:none;background:none;-webkit-background-clip:border-box;background-clip:border-box;color:inherit !important}:where([data-ascii-thought]){transition:none}}
`;
const rolled = new Map<string, string[]>();
/** The glyphs a roll runs through: the `charset`'s, when one is given, else `glyphs`. Split by code point, so kanji roll whole. */
const rollGlyphs = (o: { glyphs: string; charset?: string }) => {
  const resolved = o.charset ? resolveCharset(o.charset) : undefined;
  const key = resolved ? resolved.replace(/\s/g, '') || o.glyphs : o.glyphs;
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
  const thoughtHost = state.current.thought ?? null;
  const labelOriginal = host ? [...host.childNodes] : [];
  const thoughtOriginal = thoughtHost ? [...thoughtHost.childNodes] : [];
  let phase: ThinkingState = 'done', took = 0, started = 0, settledAt = -1e9, run = 0, written = '';
  let surface: Surface | null = null;
  let thoughtTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  let paused = false;
  let indVisible = true;
  const wordRafs = new Set<number>();
  const cancelWordRafs = () => {
    if (typeof cancelAnimationFrame === 'function') {
      for (const id of wordRafs) cancelAnimationFrame(id);
    }
    wordRafs.clear();
  };

  if ((indicatorHost || thoughtHost) && typeof document !== 'undefined') {
    injectStyle('ascii-kit-thinking-shimmer', SHIMMER_CSS);
  }

  const syncShimmer = () => {
    if (!host || !indicatorHost) return;
    const darkHost = isDark(host);
    host.style.setProperty('--ascii-think-shine', state.current.accent || (darkHost ? '#f8f8fb' : '#141413'));
    host.style.setProperty('--ascii-think-base', darkHost ? 'rgb(164 166 176 / 0.58)' : 'rgb(82 82 91 / 0.52)');
    if (phase === 'thinking' && state.current.shimmer !== false && !quiet()) host.setAttribute('data-ascii-thinking', 'true');
    else host.removeAttribute('data-ascii-thinking');
  };

  // HiDPI Retina 2D optical reasoning field (`pulse | matrix | spectrum | scan`) mounted inside `indicator`.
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
    indSettle += (targetSettle - indSettle) * (1 - Math.exp(-dt * (active ? 7.5 : 4.2)));
    if (Math.abs(targetSettle - indSettle) < 0.003) indSettle = targetSettle;

    const ctx = indCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const darkInd = isDark(indicatorHost);
    const ink = pickInk(state.current.ink, darkInd) || (typeof getComputedStyle === 'function' ? getComputedStyle(indicatorHost).color : '') || (darkInd ? '#a1a1aa' : '#52525b');
    const accent = state.current.accent || (darkInd ? '#f8f8fb' : '#141413');
    const t = now / 1000;
    const rawStyle = state.current.style ?? 'pulse';
    const style = rawStyle === 'braille' ? 'pulse' : rawStyle === 'lattice' ? 'matrix' : rawStyle === 'wave' ? 'spectrum' : rawStyle === 'orbit' ? 'scan' : rawStyle;
    const liveAmt = 1 - indSettle;
    const wide = w >= 100;
    const feather = (u: number) => (wide ? smoothstep(0, 0.14, u) * smoothstep(1, 0.86, u) : 1);

    if (style === 'pulse') {
      const pitch = wide ? 9.5 : 8.5;
      const cols = Math.max(4, Math.min(48, Math.floor(w / pitch)));
      const rows = h >= 34 ? 3 : h >= 20 ? 2 : 1;
      const cw = w / cols, ch = h / rows;
      const fs = Math.max(10.5, Math.min(13.5, ch * 0.98));
      ctx.font = `500 ${fs}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
      const sweep1 = 0.5 + 0.36 * Math.sin(t * 1.45);
      const sweep2 = 0.5 - 0.32 * Math.cos(t * 1.05 + 0.7);
      for (let r = 0; r < rows; r++) {
        const midRow = Math.abs(r - cy) < 0.6;
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const edge = feather(u);
          const d1 = (u - sweep1) / 0.19;
          const d2 = (u - sweep2) / 0.24;
          const ripple = 0.5 + 0.5 * Math.sin(u * 14.5 - t * 3.8 + r * 1.15);
          const harmonic = 0.5 + 0.5 * Math.cos(u * 8.5 + t * 2.2 - r * 0.85);
          const packet = Math.exp(-d1 * d1) * 0.92 + Math.exp(-d2 * d2) * 0.52;
          const liveE = clamp((ripple * 0.32 + harmonic * 0.18 + packet * 0.72) * (0.35 + 0.65 * edge), 0.04, 1);
          const dc = Math.abs(u - 0.5) / 0.32;
          const calmE = midRow ? (Math.exp(-dc * dc) * 0.36 + 0.1) * edge : 0;
          const e = liveE * liveAmt + calmE * indSettle;
          if (e < 0.06) continue;
          const idx = Math.min(BRAILLE_RAMP.length - 1, Math.max(1, Math.round(e * (BRAILLE_RAMP.length - 1))));
          const hot = e > 0.68 && liveAmt > 0.12;
          ctx.fillStyle = hot ? accent : ink;
          ctx.globalAlpha = clamp((0.14 + e * 0.86) * edge, 0, 1);
          if (hot) {
            ctx.shadowColor = accent;
            ctx.shadowBlur = 7 * (e - 0.62);
          } else if (ctx.shadowBlur) {
            ctx.shadowBlur = 0;
          }
          ctx.fillText(BRAILLE_RAMP[idx], (c + 0.5) * cw, (r + 0.5) * ch + 0.5);
        }
      }
      ctx.shadowBlur = 0;
    } else if (style === 'matrix') {
      const pitchX = wide ? 8.2 : 7;
      const pitchY = wide ? 7.6 : 6.8;
      const cols = Math.max(5, Math.min(52, Math.floor(w / pitchX)));
      const rows = Math.max(2, Math.min(5, Math.floor((h - 4) / pitchY)));
      const padX = (w - (cols - 1) * pitchX) / 2;
      const padY = (h - (rows - 1) * pitchY) / 2;
      const cy = (rows - 1) / 2;
      const beamX = 0.5 + 0.38 * Math.sin(t * 1.6);
      const beamY = cy + Math.sin(t * 2.1) * Math.max(0.4, cy * 0.65);
      for (let r = 0; r < rows; r++) {
        const midRow = Math.abs(r - cy) < 0.55;
        for (let c = 0; c < cols; c++) {
          const u = cols > 1 ? c / (cols - 1) : 0.5;
          const edge = feather(u);
          const dx = (u - beamX) / 0.16;
          const dy = (r - beamY) / Math.max(1, rows * 0.45);
          const focus = Math.exp(-(dx * dx + dy * dy * 0.7));
          const wave = 0.5 + 0.5 * Math.sin(u * 12 - t * 4.2 + r * 0.7);
          const liveE = clamp((focus * 0.92 + wave * 0.34) * edge, 0.08, 1);
          const dc = Math.abs(u - 0.5) / 0.36;
          const calmE = midRow ? (0.18 + 0.28 * Math.exp(-dc * dc)) * edge : 0.05 * edge;
          const e = liveE * liveAmt + calmE * indSettle;
          if (e < 0.05) continue;
          const rad = (0.65 + e * 1.35) * (wide ? 1 : 0.88);
          const hot = e > 0.56 && liveAmt > 0.12;
          ctx.fillStyle = hot ? accent : ink;
          ctx.globalAlpha = clamp((0.2 + e * 0.8) * edge, 0, 1);
          if (hot) {
            ctx.shadowColor = accent;
            ctx.shadowBlur = 6 * (e - 0.55);
          } else if (ctx.shadowBlur) {
            ctx.shadowBlur = 0;
          }
          ctx.beginPath();
          ctx.arc(padX + c * pitchX, padY + r * pitchY, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.shadowBlur = 0;
    } else if (style === 'spectrum') {
      const pitch = wide ? 5.6 : 4.8;
      const cols = Math.max(7, Math.min(68, Math.floor(w / pitch)));
      const padX = (w - (cols - 1) * pitch) / 2;
      const barW = wide ? 1.6 : 1.4;
      const maxH = h * 0.74;
      const crest = 0.5 + 0.35 * Math.sin(t * 1.55);
      for (let c = 0; c < cols; c++) {
        const u = cols > 1 ? c / (cols - 1) : 0.5;
        const edge = feather(u);
        const bell = Math.exp(-Math.pow((u - 0.5) / 0.38, 2));
        const dCrest = (u - crest) / 0.18;
        const h1 = 0.5 + 0.5 * Math.sin(u * 18 - t * 4.8);
        const h2 = 0.5 + 0.5 * Math.sin(u * 29 + t * 2.9);
        const h3 = 0.5 + 0.5 * Math.cos(u * 11 - t * 2.1);
        const liveE = clamp((h1 * 0.44 + h2 * 0.3 + h3 * 0.26) * (0.28 + 0.72 * bell) + Math.exp(-dCrest * dCrest) * 0.42 * edge, 0.08, 1);
        const calmE = (0.06 + 0.08 * bell) * edge;
        const e = liveE * liveAmt + calmE * indSettle;
        const bh = Math.max(1.5, e * maxH);
        const hot = e > 0.66 && liveAmt > 0.15;
        ctx.fillStyle = hot ? accent : ink;
        ctx.globalAlpha = clamp((0.18 + e * 0.82) * edge, 0, 1);
        if (hot) {
          ctx.shadowColor = accent;
          ctx.shadowBlur = 6 * (e - 0.6);
        } else if (ctx.shadowBlur) {
          ctx.shadowBlur = 0;
        }
        const x = padX + c * pitch - barW / 2;
        const y = (h - bh) / 2;
        ctx.fillRect(x, y, barW, bh);
      }
      ctx.shadowBlur = 0;
    } else {
      // 'scan' / 'orbit': anisotropic bidirectional phosphor beam over calibrated precision lattice
      const pitch = wide ? 10 : 8;
      const cols = Math.max(5, Math.min(44, Math.floor(w / pitch)));
      const rows = h >= 32 ? 3 : h >= 20 ? 2 : 1;
      const cw = w / cols, ch = h / rows;
      const fs = Math.max(9.5, Math.min(12.5, ch * 0.85));
      ctx.font = `500 ${fs}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
      const cy = (rows - 1) / 2;
      const phaseAngle = t * 1.75;
      const beamU = 0.5 + 0.39 * Math.sin(phaseAngle);
      const dir = Math.cos(phaseAngle) >= 0 ? 1 : -1;
      const centerCol = Math.floor(cols / 2);
      for (let r = 0; r < rows; r++) {
        const midRow = Math.abs(r - cy) < 0.6;
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const edge = feather(u);
          const signed = (u - beamU) * dir;
          // Crisp leading front, graceful phosphor persistence trail behind the beam
          const spread = signed > 0 ? 0.055 : 0.2;
          const rowAtten = 1 - Math.abs(r - cy) * 0.28;
          const beamE = Math.exp(-Math.pow(signed / spread, 2)) * rowAtten;
          const liveE = clamp(0.14 + beamE * 0.9, 0.08, 1);
          const isCenter = c === centerCol && midRow;
          const calmE = midRow ? (isCenter ? 0.94 : 0.16 * edge) : 0;
          const e = liveE * liveAmt + calmE * indSettle;
          if (e < 0.08) continue;
          const chGlyph = (e > 0.78 || (indSettle > 0.72 && isCenter)) ? '∗' : e > 0.44 ? '+' : '·';
          const hot = e > 0.62 || (indSettle > 0.72 && isCenter);
          ctx.fillStyle = hot ? accent : ink;
          ctx.globalAlpha = clamp((0.18 + e * 0.82) * edge, 0, 1);
          if (hot && liveAmt > 0.12) {
            ctx.shadowColor = accent;
            ctx.shadowBlur = 7;
          } else if (ctx.shadowBlur) {
            ctx.shadowBlur = 0;
          }
          ctx.fillText(chGlyph, (c + 0.5) * cw, (r + 0.5) * ch + 0.5);
        }
      }
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    return active || Math.abs(targetSettle - indSettle) > 0.004;
  };
  const stopIndicator = () => {
    if (indRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(indRaf);
      indRaf = 0;
    }
    indLast = 0;
  };
  const kickIndicator = () => {
    if (destroyed || paused || !indVisible || !indCanvas || !indCtx) return;
    if (indRaf) return;
    const step = () => {
      indRaf = 0;
      if (destroyed || paused || !indVisible) { indLast = 0; return; }
      const more = paintIndicator(kitNow(state));
      if (more && !destroyed && !paused && indVisible && typeof requestAnimationFrame === 'function') indRaf = requestAnimationFrame(step);
      else indLast = 0;
    };
    if (typeof requestAnimationFrame === 'function') indRaf = requestAnimationFrame(step);
    else paintIndicator(kitNow(state));
  };
  let indRo: ResizeObserver | null = null;
  let stopIndVis: (() => void) | null = null;
  let unwatchIndTheme: (() => void) | null = null;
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
      if (typeof ResizeObserver === 'function') {
        indRo = new ResizeObserver(() => {
          if (!destroyed) paintIndicator(kitNow(state));
        });
        indRo.observe(indicatorHost);
      }
      if (state.current.lazy !== false) {
        stopIndVis = observeVisible(indicatorHost, (v) => {
          indVisible = v;
          if (v) kickIndicator();
          else stopIndicator();
        });
      }
      unwatchIndTheme = watchTheme(() => {
        if (destroyed) return;
        syncShimmer();
        paintIndicator(kitNow(state));
      });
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
  const setThought = (line: string) => {
    if (!thoughtHost) return;
    if (thoughtTimer) { clearTimeout(thoughtTimer); thoughtTimer = null; }
    if (!line) {
      thoughtHost.removeAttribute('data-ascii-thought');
      thoughtHost.textContent = '';
      return;
    }
    if (quiet() || !thoughtHost.textContent) {
      thoughtHost.setAttribute('data-ascii-thought', 'live');
      thoughtHost.textContent = line;
      return;
    }
    thoughtHost.setAttribute('data-ascii-thought', 'swap');
    thoughtTimer = setTimeout(() => {
      thoughtTimer = null;
      if (!thoughtHost) return;
      thoughtHost.textContent = line;
      thoughtHost.setAttribute('data-ascii-thought', 'live');
    }, 95);
  };
  const think = () => {
    run++;
    cancelWordRafs();
    phase = 'thinking';
    started = kitNow(state);
    written = '';
    words.replaceChildren();
    element.replaceChildren(words);
    element.setAttribute('aria-busy', 'true');
    setLabel(state.current.labels?.thinking ?? thinkingLabel, false);
    syncShimmer();
    state.current.onState?.('thinking', 0);
    surface?.kick();
    kickIndicator();
  };

  /** Adds whole words as spans that fade in one after another. */
  let shown = 0, firstAt = 0;
  const addWords = (chunk: string, id: number) => {
    const fade = !quiet() && !(surface?.still() ?? false);
    for (const part of chunk.match(/\s+|\S+/g) ?? []) {
      if (/^\s/.test(part)) { words.append(part); continue; }
      const span = document.createElement('span');
      span.textContent = part;
      if (fade) {
        styles.set(span, 'opacity', '0');
        const delay = Math.max(0, shown * state.current.stagger - (kitNow(state) - firstAt));
        styles.set(span, 'transition', `opacity ${WORD_MS}ms cubic-bezier(.16, 1, .3, 1) ${Math.round(delay)}ms`);
        if (typeof requestAnimationFrame === 'function') {
          const r1 = requestAnimationFrame(() => {
            wordRafs.delete(r1);
            if (destroyed || id !== run) return;
            const r2 = requestAnimationFrame(() => {
              wordRafs.delete(r2);
              if (destroyed || id !== run) return;
              span.style.setProperty('opacity', '1');
            });
            wordRafs.add(r2);
          });
          wordRafs.add(r1);
        } else {
          span.style.setProperty('opacity', '1');
        }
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
      syncShimmer();
      setThought('');
      state.current.onState?.('streaming', took);
      kickIndicator();
    };
    const feed = (chunk: string, last: boolean) => {
      pending += chunk;
      const cut = last ? pending.length : pending.search(/\s\S*$/) + 1;
      if (cut <= 0) return;
      begin();
      written += pending.slice(0, cut);
      addWords(pending.slice(0, cut), id);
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
    syncShimmer();
    state.current.onState?.('done', took);
    surface?.kick();
    kickIndicator();
  };

  if (state.current.start) think();

  const result = handle(() => surface, state, () => { syncShimmer(); surface?.refresh(); kickIndicator(); }, {
    think,
    thought: setThought,
    stream,
    get state() { return phase; },
  }, () => {
    destroyed = true;
    run++;
    cancelWordRafs();
    if (thoughtTimer) { clearTimeout(thoughtTimer); thoughtTimer = null; }
    stopIndicator();
    indRo?.disconnect(); indRo = null;
    stopIndVis?.(); stopIndVis = null;
    unwatchIndTheme?.(); unwatchIndTheme = null;
    indCanvas?.remove(); indCanvas = null; indCtx = null;
    styles.restore();
    element.removeAttribute('aria-busy');
    if (written) element.textContent = written;
    else element.replaceChildren(...original);
    if (host) {
      host.removeAttribute('data-ascii-thinking');
      host.style.removeProperty('--ascii-think-shine');
      host.style.removeProperty('--ascii-think-base');
      if (text) host.textContent = text; else host.replaceChildren(...labelOriginal);
    }
    if (thoughtHost) {
      thoughtHost.removeAttribute('data-ascii-thought');
      thoughtHost.replaceChildren(...thoughtOriginal);
    }
  });
  const origPause = result.pause;
  const origPlay = result.play;
  result.pause = () => {
    paused = true;
    stopIndicator();
    origPause();
  };
  result.play = () => {
    if (destroyed) return;
    paused = false;
    origPlay();
    kickIndicator();
  };
  if (indCanvas) {
    let alive = true;
    const origDestroy = result.destroy;
    Object.defineProperty(result, 'supported', { get: () => alive, enumerable: true, configurable: true });
    result.destroy = () => { alive = false; origDestroy(); };
  }
  return result;
}

export const THINKING_DEFAULTS = DEFAULTS;
